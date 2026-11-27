/**
 * Fase 18 (D-18-01, Risco 1 da pesquisa): o store convivendo com um `DataState` PARCIAL, sem rede real.
 *
 * O servidor falso guarda o Espaço INTEIRO (o seed) e responde como o `apps/api` responderia: a estrutura, a fatia de
 * uma Lista, a de uma Tarefa e as pedidas por id, pelas mesmas funções do domínio (`estruturaDoEstado`, `fatiaDaLista`,
 * `fatiaDaTarefa`, `fatiaPorIds`), e as gravações rodam a operação sobre o estado inteiro e devolvem a diferença por uma
 * comparação canônica simples. Assim cada caso prova o contrato sobre a mesma regra que a api aplica.
 *
 * Os casos de nome (i) a (vi) são os seis do contrato do `DataState` parcial (pesquisa, Validation Architecture).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { addDependency, addTaskComment, createTask, maiorIdDe, syncIdSequence } from "@n1/dominio/operations";
import { OPERACOES } from "@n1/dominio/operations/registro";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista, fatiaDaTarefa, fatiaPorIds, ordensDaFatia, semInativos, type FatiaDeColecoes } from "@n1/dominio/fatias-do-estado";
import type { Diferenca, Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";
import type { PedidoDeGravacao, RespostaDeFatiaDeTarefas, RespostaDeGravacao, Transporte } from "./transporte";
import { transporteHttp } from "./transporte";
import { criarStore } from "./store";

const MEMBRO = "mem_maryane";
/** Listas do seed que a Maryane vê, com Dependências habilitadas (dão `addDependency` entre elas). */
const ATIVACAO = "lst_ativacao";
const PROPOSTAS = "lst_propostas";
const PROSPECCAO = "lst_prospeccao";
const CONTAS_A_PAGAR = "lst_contas_a_pagar";

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

/** As ordens do servidor só dos ids que o `estado` traz. */
function ordensCom(ordens: Ordens, estado: DataState): Ordens {
  const saida: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor) || !ordens[colecao]) continue;
    const porId: Record<string, number> = {};
    for (const registro of valor) {
      const id = (registro as { readonly id?: string }).id;
      const ordem = id === undefined ? undefined : ordens[colecao]?.[id];
      if (id !== undefined && ordem !== undefined) porId[id] = ordem;
    }
    saida[colecao] = porId;
  }
  return saida;
}

/** A diferença canônica entre dois estados: tudo que mudou ou nasceu (com a posição nova) e tudo que sumiu. */
function diferencaEntre(antes: DataState, depois: DataState): Diferenca {
  const gravados: Array<{ colecao: string; id: string; dados: unknown; ordem: number }> = [];
  const removidos: Array<{ colecao: string; id: string }> = [];
  for (const [colecao, valor] of Object.entries(depois)) {
    if (!Array.isArray(valor)) continue;
    const anteriores = new Map<string, string>();
    for (const registro of ((antes as unknown as Record<string, unknown>)[colecao] as Array<{ readonly id?: string }> | undefined) ?? []) {
      if (registro.id !== undefined) anteriores.set(registro.id, JSON.stringify(registro));
    }
    valor.forEach((registro: { readonly id?: string }, indice: number) => {
      if (registro.id === undefined) return;
      if (anteriores.get(registro.id) !== JSON.stringify(registro)) gravados.push({ colecao, id: registro.id, dados: structuredClone(registro), ordem: indice });
      anteriores.delete(registro.id);
    });
    for (const id of anteriores.keys()) removidos.push({ colecao, id });
  }
  return { gravados, removidos };
}

function achar(estado: DataState, id: Id): Task {
  const t = estado.tasks.find((x) => x.id === id);
  if (!t) throw new Error(`sem ${id}`);
  return t;
}

function idsDasTarefas(estado: DataState): string[] {
  return estado.tasks.map((t) => t.id);
}

interface ServidorFalso {
  /** O Espaço inteiro, no servidor. */
  estado: DataState;
  revisao: number;
  readonly transporte: Transporte;
  readonly hidratar: ReturnType<typeof vi.fn<Transporte["hidratar"]>>;
  readonly estrutura: ReturnType<typeof vi.fn<NonNullable<Transporte["estrutura"]>>>;
  readonly fatiaDaLista: ReturnType<typeof vi.fn<NonNullable<Transporte["fatiaDaLista"]>>>;
  readonly tarefa: ReturnType<typeof vi.fn<NonNullable<Transporte["tarefa"]>>>;
  readonly tarefasPorIds: ReturnType<typeof vi.fn<NonNullable<Transporte["tarefasPorIds"]>>>;
  readonly gravar: ReturnType<typeof vi.fn<Transporte["gravar"]>>;
  readonly revisaoAtual: ReturnType<typeof vi.fn<NonNullable<Transporte["revisaoAtual"]>>>;
  /** O que o Membro vê, sem os inativos. */
  ativo: () => DataState;
  /** O que o Membro vê, com os inativos. */
  visivel: () => DataState;
  /** A estrutura que `GET /estado/estrutura` devolve agora (cópia: a tela muta o que recebe). */
  corpoDaEstrutura: () => { data: DataState; ordens: Ordens; revisao: number; sequencia: number; memberId: Id; fatiado: true };
}

function servidorFalso(): ServidorFalso {
  const servidor: ServidorFalso = {
    estado: buildSeed(),
    revisao: 7,
    ativo: () => semInativos(visibilidadePara(servidor.estado, MEMBRO).estado).estado,
    visivel: () => visibilidadePara(servidor.estado, MEMBRO).estado,
    corpoDaEstrutura: () => {
      const data = structuredClone(estruturaDoEstado(servidor.ativo(), MEMBRO));
      return { data, ordens: ordensCom(ordensDeTodasAsColecoes(servidor.estado), data), revisao: servidor.revisao, sequencia: maiorIdDe(servidor.estado), memberId: MEMBRO, fatiado: true };
    },
  } as ServidorFalso;

  const fatiaDe = (colecoes: FatiaDeColecoes): RespostaDeFatiaDeTarefas => ({
    tipo: "fatia",
    revisao: servidor.revisao,
    sequencia: maiorIdDe(servidor.estado),
    fatia: structuredClone({ colecoes, ordens: ordensDaFatia(ordensDeTodasAsColecoes(servidor.estado), colecoes) }),
  });

  const hidratar = vi.fn<Transporte["hidratar"]>(async () => {
    const data = structuredClone(servidor.ativo());
    return { data, ordens: ordensCom(ordensDeTodasAsColecoes(servidor.estado), data), revisao: servidor.revisao, memberId: MEMBRO, sequencia: maiorIdDe(servidor.estado) };
  });
  const estrutura = vi.fn<NonNullable<Transporte["estrutura"]>>(async () => servidor.corpoDaEstrutura());
  const fatiaDaListaMock = vi.fn<NonNullable<Transporte["fatiaDaLista"]>>(async (listId) => {
    if (!servidor.visivel().lists.some((l) => l.id === listId)) return { tipo: "naoEncontrado" };
    return fatiaDe(fatiaDaLista(servidor.ativo(), listId));
  });
  const tarefa = vi.fn<NonNullable<Transporte["tarefa"]>>(async (taskId) => {
    const colecoes = fatiaDaTarefa(servidor.visivel(), taskId);
    return colecoes ? fatiaDe(colecoes) : { tipo: "naoEncontrado" };
  });
  const tarefasPorIds = vi.fn<NonNullable<Transporte["tarefasPorIds"]>>(async (ids) => fatiaDe(fatiaPorIds(servidor.visivel(), ids)));
  const gravar = vi.fn<Transporte["gravar"]>(async (pedido: PedidoDeGravacao): Promise<RespostaDeGravacao[]> => {
    const respostas: RespostaDeGravacao[] = [];
    for (const chamada of pedido.chamadas) {
      const antes = structuredClone(servidor.estado);
      const revisaoAnterior = servidor.revisao;
      syncIdSequence(servidor.estado);
      const operacao = OPERACOES[chamada.nome] as (state: DataState, membro: Id, ...args: unknown[]) => { ok: boolean; error?: string; value?: unknown };
      const resultado = operacao(servidor.estado, MEMBRO, ...chamada.args);
      if (resultado.ok) servidor.revisao += 1;
      respostas.push({
        tipo: "diferenca",
        resultado: resultado.ok ? { ok: true, value: resultado.value } : { ok: false, error: resultado.error ?? "recusada" },
        diferenca: resultado.ok ? diferencaEntre(antes, servidor.estado) : { gravados: [], removidos: [] },
        revisao: servidor.revisao,
        revisaoAnterior,
        sequencia: maiorIdDe(servidor.estado),
      });
      if (!resultado.ok) break;
    }
    return respostas;
  });
  const revisaoAtual = vi.fn<NonNullable<Transporte["revisaoAtual"]>>(async () => servidor.revisao);

  Object.assign(servidor, {
    hidratar,
    estrutura,
    fatiaDaLista: fatiaDaListaMock,
    tarefa,
    tarefasPorIds,
    gravar,
    revisaoAtual,
    transporte: { gravar, hidratar, estrutura, fatiaDaLista: fatiaDaListaMock, tarefa, tarefasPorIds, revisaoAtual } satisfies Transporte,
  });
  return servidor;
}

let servidor: ServidorFalso;
let store: ReturnType<typeof criarStore>;

/** Um store em modo fatiado, nascido da estrutura que o servidor devolve (a revisão e a `sequencia` dela). */
function criarStoreFatiado(): ReturnType<typeof criarStore> {
  const e = servidor.corpoDaEstrutura();
  return criarStore({
    sessao: { memberId: MEMBRO },
    estadoInicial: { data: e.data, revisao: e.revisao, ordens: e.ordens, sequencia: e.sequencia, fatiado: true },
    transporte: servidor.transporte,
  });
}

beforeEach(() => {
  servidor = servidorFalso();
  store = criarStoreFatiado();
});

describe("modo fatiado — carregar a estrutura e uma Lista (D-18-01)", () => {
  it("começa sem nenhuma Lista carregada e sem Tarefas além das compartilhadas", () => {
    const { fatias, data } = store.getState();
    expect(fatias.modo).toBe("fatiado");
    expect(fatias.listas.size).toBe(0);
    expect(data.tasks).toHaveLength(0);
    expect(data.lists.length).toBeGreaterThan(5);
  });

  it("`carregarLista` busca pelo transporte, mescla e marca a Lista `pronta` com a revisão da fatia", async () => {
    await store.getState().carregarLista(CONTAS_A_PAGAR);

    const esperadas = fatiaDaLista(servidor.ativo(), CONTAS_A_PAGAR).tasks?.map((t) => t.id) ?? [];
    expect(esperadas.length).toBeGreaterThanOrEqual(15);
    expect(idsDasTarefas(store.getState().data)).toEqual(esperadas);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().fatias.listas.get(CONTAS_A_PAGAR)).toMatchObject({ situacao: "pronta", revisao: 7 });
    expect(servidor.fatiaDaLista).toHaveBeenCalledWith(CONTAS_A_PAGAR);
    expect(servidor.hidratar).not.toHaveBeenCalled();
  });

  it("uma Lista `pronta` não pede de novo, e dois pedidos da mesma Lista esperam o mesmo", async () => {
    const [a, b] = [store.getState().carregarLista(CONTAS_A_PAGAR), store.getState().carregarLista(CONTAS_A_PAGAR)];
    await Promise.all([a, b]);
    await store.getState().carregarLista(CONTAS_A_PAGAR);
    expect(servidor.fatiaDaLista).toHaveBeenCalledTimes(1);
  });

  it("uma Lista que o servidor não conhece (404) fica em `erro` e rejeita com a frase", async () => {
    await expect(store.getState().carregarLista("lst_nao_existe")).rejects.toThrow("Lista não encontrada.");
    expect(store.getState().fatias.listas.get("lst_nao_existe")?.situacao).toBe("erro");
  });

  it("duas Listas carregadas somam exatamente as Tarefas delas, na ordem do servidor (e sem repetir relacionadas)", async () => {
    await store.getState().carregarLista(ATIVACAO);
    await store.getState().carregarLista(PROPOSTAS);

    const noServidor = servidor.ativo().tasks.filter((t) => t.listId === ATIVACAO || t.listId === PROPOSTAS).map((t) => t.id);
    const noStore = idsDasTarefas(store.getState().confirmado);
    expect([...noStore].sort()).toEqual([...noServidor].sort());
    expect(new Set(noStore).size).toBe(noStore.length);
    const posicao = (id: Id) => servidor.ativo().tasks.findIndex((t) => t.id === id);
    expect(noStore.map(posicao)).toEqual([...noStore.map(posicao)].sort((x, y) => x - y));
  });
});

describe("(ii) H3 — a diferença só entra no que o store tem (T-18-36)", () => {
  it("Tarefa de Lista NÃO carregada não entra, a Atividade dela também não, e um registro de `lists` entra", async () => {
    await store.getState().carregarLista(CONTAS_A_PAGAR);
    const deOutraLista = { ...achar(servidor.estado, "tsk_seed_3"), title: "Gravada em Lista que a tela não tem" };
    const lista = { ...servidor.estado.lists.find((l) => l.id === ATIVACAO)!, name: "Ativação (renomeada)" };
    const atividade = servidor.estado.activity.find((a) => a.objectType === "task" && a.objectId === "tsk_seed_3") ?? { ...servidor.estado.activity[0]!, id: "act_sintetica", objectType: "task", objectId: "tsk_seed_3" };
    const daConta = achar(servidor.estado, "tsk_cp_trafego");
    servidor.gravar.mockImplementationOnce(async () => [
      {
        tipo: "diferenca",
        resultado: { ok: true, value: undefined },
        diferenca: {
          gravados: [
            { colecao: "tasks", id: deOutraLista.id, dados: deOutraLista, ordem: 99 },
            { colecao: "activity", id: atividade.id, dados: atividade, ordem: 99 },
            { colecao: "lists", id: lista.id, dados: lista, ordem: 0 },
            { colecao: "tasks", id: daConta.id, dados: { ...daConta, title: "Da Lista carregada" }, ordem: 0 },
          ],
          removidos: [],
        },
        revisao: 8,
        revisaoAnterior: 7,
      },
    ]);

    store.getState().run((d, m) => addTaskComment(d, m, daConta.id, { content: "x" }));
    await vi.waitFor(() => expect(store.getState().pendentes).toBe(0));

    const { confirmado } = store.getState();
    expect(confirmado.tasks.some((t) => t.id === "tsk_seed_3")).toBe(false);
    expect(confirmado.activity.some((a) => a.id === atividade.id)).toBe(false);
    expect(confirmado.lists.find((l) => l.id === ATIVACAO)?.name).toBe("Ativação (renomeada)");
    expect(achar(confirmado, daConta.id).title).toBe("Da Lista carregada");
    expect(store.getState().revisaoDoServidor).toBe(8);
  });

  it("no modo inteiro a diferença entra como veio (`store.test.ts` segue sem edição)", async () => {
    const inteiro = criarStore({
      sessao: { memberId: MEMBRO },
      estadoInicial: { data: servidor.ativo(), revisao: 7, ordens: ordensDeTodasAsColecoes(servidor.ativo()) },
      transporte: servidor.transporte,
    });
    expect(inteiro.getState().fatias.modo).toBe("inteiro");
    const nova = { ...achar(servidor.estado, "tsk_seed_3"), title: "Qualquer Lista" };
    servidor.gravar.mockImplementationOnce(async () => [
      { tipo: "diferenca", resultado: { ok: true, value: undefined }, diferenca: { gravados: [{ colecao: "tasks", id: nova.id, dados: nova, ordem: 0 }], removidos: [] }, revisao: 8, revisaoAnterior: 7 },
    ]);
    inteiro.getState().run((d, m) => addTaskComment(d, m, "tsk_cp_trafego", { content: "x" }));
    await vi.waitFor(() => expect(inteiro.getState().pendentes).toBe(0));
    expect(achar(inteiro.getState().confirmado, "tsk_seed_3").title).toBe("Qualquer Lista");
  });
});

describe("(iii) H3 — mover uma Tarefa carregada para uma Lista que a tela não tem", () => {
  it("a diferença traz a Tarefa com o `listId` novo: ela sai de `confirmado.tasks`, com a Atividade", async () => {
    await store.getState().carregarLista(ATIVACAO);
    const alvo = achar(store.getState().confirmado, "tsk_seed_4");
    expect(alvo.listId).toBe(ATIVACAO);
    servidor.gravar.mockImplementationOnce(async () => [
      {
        tipo: "diferenca",
        resultado: { ok: true, value: undefined },
        diferenca: { gravados: [{ colecao: "tasks", id: alvo.id, dados: { ...alvo, listId: PROSPECCAO }, ordem: 1 }], removidos: [] },
        revisao: 8,
        revisaoAnterior: 7,
      },
    ]);

    store.getState().run((d, m) => addTaskComment(d, m, alvo.id, { content: "x" }));
    await vi.waitFor(() => expect(store.getState().pendentes).toBe(0));

    const { confirmado } = store.getState();
    expect(confirmado.tasks.some((t) => t.id === alvo.id)).toBe(false);
    expect(confirmado.activity.some((a) => a.objectId === alvo.id)).toBe(false);
    expect(confirmado.tasks.some((t) => t.listId === ATIVACAO)).toBe(true);
    expect(store.getState().data.tasks.some((t) => t.id === alvo.id)).toBe(false);
  });
});

describe("(iv) `sequencia` — o piso de ids do Espaço inteiro vale com o estado parcial", () => {
  it("`createTask` na cópia gera o mesmo id que o servidor, com Listas que a tela não tem no meio", async () => {
    // O servidor já criou Tarefas em outra Lista: o maior id do Espaço inteiro passa o de qualquer coisa que a tela tem.
    syncIdSequence(servidor.estado);
    for (let i = 0; i < 6; i += 1) {
      const criada = createTask(servidor.estado, MEMBRO, { listId: ATIVACAO, title: `Já existente ${i}` });
      expect(criada.ok).toBe(true);
    }
    servidor.revisao += 6;
    store = criarStoreFatiado();
    expect(store.getState().sequenciaDoServidor).toBe(maiorIdDe(servidor.estado));
    await store.getState().carregarLista(CONTAS_A_PAGAR);

    const { local, confirmado } = store.getState().runConfirmado((d, m) => createTask(d, m, { listId: CONTAS_A_PAGAR, title: "Conta nova" }));
    const doServidor = await confirmado;

    expect(local.ok && doServidor.ok).toBe(true);
    if (!local.ok || !doServidor.ok) return;
    expect(local.value.id).toBe((doServidor.value as Task).id);
    expect(achar(store.getState().confirmado, local.value.id).title).toBe("Conta nova");
  });
});

/** Abre, carrega e fecha uma Lista, como a tela faz ao entrar nela e sair. */
async function visitar(listId: Id): Promise<void> {
  store.getState().abrirLista(listId);
  await store.getState().carregarLista(listId);
  store.getState().fecharLista(listId);
}

describe("(i) H1 — garantir a Tarefa antes do gesto (T-18-37)", () => {
  it("`addDependency` para uma Tarefa de Lista não carregada: sem `garantirTarefa` a cópia recusa e nada vai à rede; depois dela, aceita e grava", async () => {
    store.getState().abrirLista(ATIVACAO);
    await store.getState().carregarLista(ATIVACAO);

    const recusada = store.getState().run((d, m) => addDependency(d, m, "tsk_seed_3", "bloqueia", "tsk_seed_5"));
    expect(recusada.ok).toBe(false);
    expect(servidor.gravar).not.toHaveBeenCalled();

    expect(await store.getState().garantirTarefa("tsk_seed_5")).toBe("pronta");
    expect(servidor.tarefa).toHaveBeenCalledWith("tsk_seed_5");
    expect(store.getState().fatias.avulsas.has("tsk_seed_5")).toBe(true);

    const aceita = store.getState().run((d, m) => addDependency(d, m, "tsk_seed_3", "bloqueia", "tsk_seed_5"));
    expect(aceita.ok).toBe(true);
    await vi.waitFor(() => expect(store.getState().pendentes).toBe(0));
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    // O servidor gravou as DUAS Tarefas: a de Lista carregada e a avulsa entram; a Lista de `tsk_seed_5` continua não carregada.
    expect(achar(store.getState().confirmado, "tsk_seed_3").dependencies.some((d) => d.taskId === "tsk_seed_5")).toBe(true);
    expect(achar(store.getState().confirmado, "tsk_seed_5").dependencies.some((d) => d.taskId === "tsk_seed_3")).toBe(true);
    expect(store.getState().fatias.listas.has(PROPOSTAS)).toBe(false);
  });

  it("`garantirTarefa` de id já carregado não chama o transporte", async () => {
    await store.getState().carregarLista(ATIVACAO);
    expect(await store.getState().garantirTarefa("tsk_seed_3")).toBe("pronta");
    expect(servidor.tarefa).not.toHaveBeenCalled();
    expect(servidor.tarefasPorIds).not.toHaveBeenCalled();
  });

  it("`garantirTarefas` pede só os que faltam, num único POST /tarefas/por-ids", async () => {
    await store.getState().carregarLista(ATIVACAO);
    expect(await store.getState().garantirTarefas(["tsk_seed_3", "tsk_seed_5", "tsk_seed_5", "tsk_reuniao_1"])).toBe("pronta");
    expect(servidor.tarefasPorIds).toHaveBeenCalledTimes(1);
    expect(servidor.tarefasPorIds).toHaveBeenCalledWith(["tsk_seed_5", "tsk_reuniao_1"]);
    expect(servidor.tarefa).not.toHaveBeenCalled();
    expect(store.getState().data.tasks.some((t) => t.id === "tsk_seed_5")).toBe(true);
  });

  it("uma Tarefa que o servidor não devolve (404) é `naoEncontrada`; sem rede é `falha`", async () => {
    expect(await store.getState().garantirTarefa("tsk_nao_existe")).toBe("naoEncontrada");
    expect(await store.getState().garantirTarefas(["tsk_nao_existe", "tsk_seed_5"])).toBe("naoEncontrada");
    expect(store.getState().data.tasks.some((t) => t.id === "tsk_seed_5")).toBe(true);

    servidor.tarefa.mockResolvedValueOnce({ tipo: "falha", erro: "Sem conexão com o servidor." });
    expect(await store.getState().garantirTarefa("tsk_seed_1")).toBe("falha");
  });

  it("dois pedidos do mesmo id seguidos buscam uma vez só (o segundo já o encontra)", async () => {
    const [a, b] = await Promise.all([store.getState().garantirTarefa("tsk_seed_5"), store.getState().garantirTarefa("tsk_seed_5")]);
    expect([a, b]).toEqual(["pronta", "pronta"]);
    expect(servidor.tarefa).toHaveBeenCalledTimes(1);
  });

  it("H2: o servidor é a autoridade — a recusa dele reverte o que a cópia aceitou e mostra o erro", async () => {
    await store.getState().carregarLista(ATIVACAO);
    await store.getState().garantirTarefa("tsk_seed_5");
    servidor.gravar.mockImplementationOnce(async () => [
      { tipo: "diferenca", resultado: { ok: false, error: "O servidor recusou a Dependência." }, diferenca: { gravados: [], removidos: [] }, revisao: 7, revisaoAnterior: 7 },
    ]);

    const { local, confirmado } = store.getState().runConfirmado((d, m) => addDependency(d, m, "tsk_seed_3", "bloqueia", "tsk_seed_5"));

    expect(local.ok).toBe(true);
    expect(achar(store.getState().data, "tsk_seed_3").dependencies.some((d) => d.taskId === "tsk_seed_5")).toBe(true);
    expect((await confirmado).ok).toBe(false);
    expect(achar(store.getState().data, "tsk_seed_3").dependencies.some((d) => d.taskId === "tsk_seed_5")).toBe(false);
    expect(store.getState().lastResult).toMatchObject({ ok: false, error: "O servidor recusou a Dependência." });
  });
});

describe("D-18-03 — o teto das Listas guardadas", () => {
  it("Listas A, B, C abertas e fechadas nessa ordem: C entra e A (a menos usada) sai, com as Tarefas e a Atividade dela", async () => {
    await visitar(ATIVACAO);
    await visitar(PROPOSTAS);
    expect(store.getState().fatias.listas.has(ATIVACAO)).toBe(true);
    await visitar(PROSPECCAO);

    const { fatias, confirmado } = store.getState();
    expect([...fatias.listas.keys()].sort()).toEqual([PROPOSTAS, PROSPECCAO].sort());
    expect(confirmado.tasks.some((t) => t.listId === ATIVACAO)).toBe(false);
    expect(confirmado.tasks.some((t) => t.listId === PROPOSTAS)).toBe(true);
    expect(confirmado.tasks.some((t) => t.listId === PROSPECCAO)).toBe(true);
    const idsDeA = new Set(servidor.ativo().tasks.filter((t) => t.listId === ATIVACAO).map((t) => t.id));
    expect(confirmado.activity.some((a) => a.objectType === "task" && idsDeA.has(a.objectId))).toBe(false);
    expect(store.getState().data).toBe(confirmado);
  });

  it("a Lista aberta nunca sai, mesmo a menos usada", async () => {
    store.getState().abrirLista(ATIVACAO);
    await store.getState().carregarLista(ATIVACAO);
    // Só uma Lista está aberta por vez: as outras são carregadas sem abrir (um prefetch), e cada uma passa pelo teto.
    await store.getState().carregarLista(PROPOSTAS);
    await store.getState().carregarLista(PROSPECCAO);
    await store.getState().carregarLista("lst_renovacao");

    const { fatias, confirmado } = store.getState();
    expect(fatias.aberta).toBe(ATIVACAO);
    expect(fatias.listas.has(ATIVACAO)).toBe(true);
    expect(confirmado.tasks.some((t) => t.listId === ATIVACAO)).toBe(true);
    expect(fatias.listas.size).toBe(3); // a aberta + as duas mais recentes
    expect(fatias.listas.has(PROPOSTAS)).toBe(false);
  });

  it("uma Lista com Tarefa citada por gravação na fila nunca sai: sai a seguinte", async () => {
    await visitar(ATIVACAO);
    await visitar(PROPOSTAS);
    store.getState().abrirLista(PROSPECCAO);
    await store.getState().carregarLista(PROSPECCAO);
    servidor.gravar.mockImplementationOnce(() => new Promise<RespostaDeGravacao[]>(() => {})); // a gravação fica em voo
    store.getState().run((d, m) => addTaskComment(d, m, "tsk_seed_3", { content: "em voo" }));
    expect(store.getState().pendentes).toBe(1);

    store.getState().fecharLista(PROSPECCAO);

    const { fatias, confirmado } = store.getState();
    expect(fatias.listas.has(ATIVACAO)).toBe(true);
    expect(fatias.listas.has(PROPOSTAS)).toBe(false);
    expect(confirmado.tasks.some((t) => t.listId === ATIVACAO)).toBe(true);
    expect(confirmado.tasks.some((t) => t.listId === PROPOSTAS)).toBe(false);
    expect(achar(store.getState().data, "tsk_seed_3").comments.some((c) => c.content === "em voo")).toBe(true);
  });

  it("uma Lista guardada `pronta` volta na hora, sem chamar o transporte", async () => {
    await visitar(ATIVACAO);
    servidor.fatiaDaLista.mockClear();
    store.getState().abrirLista(ATIVACAO);
    await store.getState().carregarLista(ATIVACAO);
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
    expect(store.getState().fatias.listas.get(ATIVACAO)?.situacao).toBe("pronta");
  });
});

describe("(v) D-18-04 — a re-hidratação recortada", () => {
  it("`rehidratar()` lê a estrutura, a Lista aberta e as avulsas, NUNCA `GET /estado`, e deixa as outras guardadas `obsoleta` com os dados", async () => {
    await visitar(PROPOSTAS);
    store.getState().abrirLista(ATIVACAO);
    await store.getState().carregarLista(ATIVACAO);
    await store.getState().garantirTarefa("tsk_reuniao_1");
    servidor.estrutura.mockClear();
    servidor.fatiaDaLista.mockClear();
    servidor.tarefasPorIds.mockClear();
    servidor.revisao = 9;

    await store.getState().rehidratar();

    expect(servidor.hidratar).not.toHaveBeenCalled();
    expect(servidor.estrutura).toHaveBeenCalledTimes(1);
    expect(servidor.fatiaDaLista).toHaveBeenCalledTimes(1);
    expect(servidor.fatiaDaLista).toHaveBeenCalledWith(ATIVACAO);
    expect(servidor.tarefasPorIds).toHaveBeenCalledWith(["tsk_reuniao_1"]);
    const { fatias, confirmado, revisaoDoServidor } = store.getState();
    expect(revisaoDoServidor).toBe(9);
    expect(fatias.listas.get(ATIVACAO)).toMatchObject({ situacao: "pronta", revisao: 9 });
    expect(fatias.listas.get(PROPOSTAS)).toMatchObject({ situacao: "obsoleta", revisao: 7 });
    expect(confirmado.tasks.some((t) => t.listId === PROPOSTAS)).toBe(true);
    expect(confirmado.tasks.some((t) => t.id === "tsk_reuniao_1")).toBe(true);
    expect(fatias.estruturaObsoleta).toBe(false);
  });

  it("uma avulsa que o servidor já não devolve sai do estado na releitura", async () => {
    await store.getState().garantirTarefa("tsk_seed_5");
    servidor.estado.tasks = servidor.estado.tasks.filter((t) => t.id !== "tsk_seed_5");
    servidor.revisao = 8;

    await store.getState().rehidratar();

    expect(store.getState().data.tasks.some((t) => t.id === "tsk_seed_5")).toBe(false);
    expect(store.getState().fatias.avulsas.has("tsk_seed_5")).toBe(false);
  });

  it("uma Lista que a estrutura já não traz sai com as Tarefas dela, menos a aberta", async () => {
    await visitar(PROPOSTAS);
    store.getState().abrirLista(ATIVACAO);
    await store.getState().carregarLista(ATIVACAO);
    servidor.estado.lists = servidor.estado.lists.filter((l) => l.id !== PROPOSTAS);
    servidor.revisao = 8;

    await store.getState().rehidratar();

    expect(store.getState().fatias.listas.has(PROPOSTAS)).toBe(false);
    expect(store.getState().confirmado.tasks.some((t) => t.listId === PROPOSTAS)).toBe(false);
    expect(store.getState().confirmado.tasks.some((t) => t.listId === ATIVACAO)).toBe(true);
  });

  it("sem a rota da estrutura (a api de antes) o modo fatiado cai para o inteiro por `GET /estado`", async () => {
    const semEstrutura: Transporte = { ...servidor.transporte };
    delete (semEstrutura as { estrutura?: unknown }).estrutura;
    const e = servidor.corpoDaEstrutura();
    const antigo = criarStore({ sessao: { memberId: MEMBRO }, estadoInicial: { data: e.data, revisao: e.revisao, ordens: e.ordens, sequencia: e.sequencia, fatiado: true }, transporte: semEstrutura });

    await antigo.getState().rehidratar();

    expect(servidor.hidratar).toHaveBeenCalledTimes(1);
    expect(antigo.getState().fatias.modo).toBe("inteiro");
    expect(idsDasTarefas(antigo.getState().confirmado)).toEqual(idsDasTarefas(servidor.ativo()));
  });

  it("`verificarRevisao` com o servidor à frente relê só o recorte (a estrutura e a aberta)", async () => {
    store.getState().abrirLista(ATIVACAO);
    await store.getState().carregarLista(ATIVACAO);
    servidor.revisao = 12;

    expect(await store.getState().verificarRevisao()).toBe(true);

    expect(servidor.hidratar).not.toHaveBeenCalled();
    expect(store.getState().revisaoDoServidor).toBe(12);
  });
});

describe("(vi) a revisão por fatia (T-18-38)", () => {
  it("uma fatia mais nova sobe `revisaoDoServidor` e marca as outras fatias (e a estrutura) como obsoletas", async () => {
    await visitar(ATIVACAO);
    servidor.revisao = 10;

    await store.getState().carregarLista(PROPOSTAS);

    const { fatias, revisaoDoServidor } = store.getState();
    expect(revisaoDoServidor).toBe(10);
    expect(fatias.listas.get(PROPOSTAS)).toMatchObject({ situacao: "pronta", revisao: 10 });
    expect(fatias.listas.get(ATIVACAO)?.situacao).toBe("obsoleta");
    expect(fatias.estruturaObsoleta).toBe(true);
  });

  it("com a estrutura obsoleta, `verificarRevisao` relê mesmo com a revisão igual, e depois não relê mais", async () => {
    await visitar(ATIVACAO);
    servidor.revisao = 10;
    await store.getState().carregarLista(PROPOSTAS);

    expect(await store.getState().verificarRevisao()).toBe(true);
    expect(store.getState().fatias.estruturaObsoleta).toBe(false);
    expect(await store.getState().verificarRevisao()).toBe(false);
  });

  it("uma fatia com revisão menor é pedida de novo uma vez e descartada se continuar menor", async () => {
    servidor.revisao = 7;
    servidor.fatiaDaLista.mockResolvedValue({ tipo: "fatia", revisao: 5, sequencia: 0, fatia: { colecoes: { tasks: [achar(servidor.estado, "tsk_seed_3")] }, ordens: {} } });

    await expect(store.getState().carregarLista(ATIVACAO)).rejects.toThrow();

    expect(servidor.fatiaDaLista).toHaveBeenCalledTimes(2);
    expect(store.getState().confirmado.tasks).toHaveLength(0);
    expect(store.getState().revisaoDoServidor).toBe(7);
    expect(store.getState().fatias.listas.get(ATIVACAO)?.situacao).toBe("erro");
  });

  it("a segunda tentativa que chega na revisão certa entra", async () => {
    const certa = (await servidor.fatiaDaLista(ATIVACAO)) as Extract<RespostaDeFatiaDeTarefas, { tipo: "fatia" }>;
    servidor.fatiaDaLista.mockClear();
    servidor.fatiaDaLista.mockResolvedValueOnce({ ...certa, revisao: 5 });
    servidor.fatiaDaLista.mockResolvedValueOnce(certa);

    await store.getState().carregarLista(ATIVACAO);

    expect(servidor.fatiaDaLista).toHaveBeenCalledTimes(2);
    expect(store.getState().fatias.listas.get(ATIVACAO)?.situacao).toBe("pronta");
  });

  it("uma diferença aplicada sem salto atualiza a revisão de toda Lista `pronta`", async () => {
    await visitar(ATIVACAO);
    await visitar(PROPOSTAS);

    store.getState().run((d, m) => addTaskComment(d, m, "tsk_seed_3", { content: "x" }));
    await vi.waitFor(() => expect(store.getState().pendentes).toBe(0));

    expect(store.getState().revisaoDoServidor).toBe(8);
    expect(store.getState().fatias.listas.get(ATIVACAO)?.revisao).toBe(8);
    expect(store.getState().fatias.listas.get(PROPOSTAS)?.revisao).toBe(8);
  });

  it("a fatia da Lista entra pela fila: espera a gravação em voo responder", async () => {
    await visitar(ATIVACAO);
    let soltar: (r: RespostaDeGravacao[]) => void = () => undefined;
    servidor.gravar.mockImplementationOnce(() => new Promise<RespostaDeGravacao[]>((resolve) => { soltar = resolve; }));
    store.getState().run((d, m) => addTaskComment(d, m, "tsk_seed_3", { content: "x" }));
    servidor.fatiaDaLista.mockClear();

    const carregando = store.getState().carregarLista(PROPOSTAS);
    await Promise.resolve();
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();

    servidor.revisao = 8;
    soltar([{ tipo: "diferenca", resultado: { ok: true, value: undefined }, diferenca: { gravados: [], removidos: [] }, revisao: 8, revisaoAnterior: 7 }]);
    await carregando;
    expect(servidor.fatiaDaLista).toHaveBeenCalledTimes(1);
  });
});

describe("transporteHttp — as rotas do estado parcial", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const resposta = (status: number, corpo: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => corpo }) as Response;
  const http = () => transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
  const fatia = { colecoes: { tasks: [] }, ordens: {} };

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("`estrutura` chama GET /estado/estrutura com o Bearer e devolve o estado marcado como fatiado", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { data: { tasks: [] }, revisao: 9, ordens: {}, sequencia: 40, sessao: { memberId: MEMBRO }, fatiado: true }));
    const r = await http().estrutura?.();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://api/estado/estrutura");
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).headers).toEqual({ authorization: "Bearer tok" });
    expect(r).toMatchObject({ revisao: 9, sequencia: 40, memberId: MEMBRO, fatiado: true });
  });

  it("`fatiaDaLista` chama GET /listas/:id/tarefas; 404 é `naoEncontrado`; um 400 sem `codigo` é falha com a frase da api", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true, revisao: 9, sequencia: 40, fatia }));
    expect(await http().fatiaDaLista?.("lst_a")).toEqual({ tipo: "fatia", revisao: 9, sequencia: 40, fatia });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://api/listas/lst_a/tarefas");

    fetchMock.mockResolvedValueOnce(resposta(404, { ok: false }));
    expect(await http().fatiaDaLista?.("lst_b")).toEqual({ tipo: "naoEncontrado" });

    fetchMock.mockResolvedValueOnce(resposta(400, { error: "Consulta inválida." }));
    expect(await http().fatiaDaLista?.("lst_c")).toEqual({ tipo: "falha", erro: "Consulta inválida." });
  });

  it("`tarefa` chama GET /tarefas/:id e `tarefasPorIds` chama POST /tarefas/por-ids com `{ ids }`", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true, revisao: 9, sequencia: 40, fatia }));
    await http().tarefa?.("tsk_a b");
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://api/tarefas/tsk_a%20b");

    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true, revisao: 9, sequencia: 40, fatia }));
    await http().tarefasPorIds?.(["tsk_1", "tsk_2"]);
    const [url, opcoes] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("http://api/tarefas/por-ids");
    expect(opcoes.method).toBe("POST");
    expect(JSON.parse(opcoes.body as string)).toEqual({ ids: ["tsk_1", "tsk_2"] });
    expect(opcoes.headers).toEqual({ "content-type": "application/json", authorization: "Bearer tok" });
  });
});
