/**
 * `run()` híbrido (D-05/D-06, Fase 12 D-13/D-14/D-16) contra um `Transporte`
 * falso — sem `fetch`, sem `apps/api` no ar. Prova: recusa do domínio é
 * síncrona e não grava; o sucesso aparece em `data` na hora e o
 * `confirmado` só muda quando o diff volta; recusa e falha do servidor tiram
 * a mudança e mostram o erro; os pedidos saem um de cada vez; revisão
 * defasada e conflito re-hidratam; ids da cópia batem com os de um segundo
 * processo (a UoW do `apps/api` sincroniza do mesmo jeito).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { addTaskComment, changeTaskStatus, CP, createChatSession, createDoc, createForm, createList, createTask, resetIdSequence, sendChatMessage, syncIdSequence, updateContainer, updateDoc, updateTask } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";
import { DIFERENCA_VAZIA, type Diferenca, type Ordens } from "@n1/dominio";
import { JANELA_DA_GRAVACAO_INCERTA_MS, type LeituraDaRevisao, type PedidoDeGravacao, type RespostaDeGravacao, type Transporte } from "./transporte";
import { CRIACAO_DESCARTADA, criarStore, deveAvisarAoSair, idsNaoConfirmados } from "./store";

function achar(estado: DataState, id: Id): Task {
  const t = estado.tasks.find((x) => x.id === id);
  if (!t) throw new Error(`sem ${id}`);
  return t;
}

/** `ordem = índice` — o mesmo que `GET /estado` devolveria para um Espaço recém-hidratado. */
function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) {
        porId[(registro as { readonly id: string }).id] = indice;
      }
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

interface TransporteFalso extends Transporte {
  readonly gravarMock: ReturnType<typeof vi.fn<Transporte["gravar"]>>;
  readonly hidratarMock: ReturnType<typeof vi.fn<Transporte["hidratar"]>>;
}

function transporteFalso(): TransporteFalso {
  const gravarMock = vi.fn<Transporte["gravar"]>();
  const hidratarMock = vi.fn<Transporte["hidratar"]>();
  // Default hermético: um teste que não configura o mock explicitamente não
  // deixa uma promise nunca resolvida nem uma rejeição sem captura.
  gravarMock.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  hidratarMock.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  return { gravar: gravarMock, hidratar: hidratarMock, gravarMock, hidratarMock };
}

let state: DataState;
let ordens: Ordens;
let transporte: TransporteFalso;
let store: ReturnType<typeof criarStore>;

beforeEach(() => {
  state = buildSeed();
  ordens = ordensDeTodasAsColecoes(state);
  transporte = transporteFalso();
  store = criarStore({ sessao: { memberId: "mem_maryane" }, estadoInicial: { data: state, revisao: 7, ordens }, transporte });
});

describe("run() — recusa do domínio (D-05)", () => {
  it("(a) recusa é instantânea: sem POST, dado real inalterado", () => {
    const antes = structuredClone(store.getState().data);
    const konq = achar(state, "tsk_cp_konq"); // em autorização — pular direto para pago é recusado (RN-CP-04)

    const resultado = store.getState().run((d, m) => changeTaskStatus(d, m, konq.id, CP.status.pago));

    expect(resultado.ok).toBe(false);
    expect(transporte.gravarMock).not.toHaveBeenCalled();
    expect(store.getState().data).toStrictEqual(antes);
    expect(store.getState().lastResult?.ok).toBe(false);
  });
});

describe("run() — sucesso otimista (D-05)", () => {
  it("(b) roda síncrono; antes do POST resolver, a mudança já está em `data` e ainda não em `confirmado` (D-13)", () => {
    transporte.gravarMock.mockImplementationOnce(() => new Promise<RespostaDeGravacao>(() => {})); // nunca resolve neste teste
    const trafego = achar(state, "tsk_cp_trafego");

    const resultado = store.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));

    expect(resultado.ok).toBe(true);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    const pedido = transporte.gravarMock.mock.calls[0]?.[0] as PedidoDeGravacao;
    expect(pedido.chamadas).toEqual([{ nome: "addTaskComment", args: [trafego.id, { content: "x" }] }]);
    expect(pedido.revisao).toBe(7);

    // D-13: a cópia aceita é o que a tela mostra; o que o servidor confirmou não mudou.
    expect(achar(store.getState().data, trafego.id).comments.some((c) => c.content === "x")).toBe(true);
    expect(achar(store.getState().confirmado, trafego.id).comments.some((c) => c.content === "x")).toBe(false);
    expect(store.getState().pendentes).toBe(1);
  });

  it("(c) depois do diff: Tarefa ganha o comentário, activity[0] é o registro novo, revisaoDoServidor avança", async () => {
    const trafego = achar(state, "tsk_cp_trafego");

    // O "servidor": a mesma operação, rodada numa cópia independente — o
    // diff que ele devolveria de verdade.
    const estadoServidor = structuredClone(state);
    const resultadoNoServidor = addTaskComment(estadoServidor, "mem_maryane", trafego.id, { content: "x" });
    if (!resultadoNoServidor.ok) throw new Error(`setup inválido: ${resultadoNoServidor.error}`);
    const tarefaGravada = estadoServidor.tasks.find((t) => t.id === trafego.id);
    if (!tarefaGravada) throw new Error("setup inválido: tarefa sumiu");
    const atividadeGravada = estadoServidor.activity[0];
    if (!atividadeGravada) throw new Error("setup inválido: sem activity");

    transporte.gravarMock.mockResolvedValueOnce({
      tipo: "diferenca",
      resultado: { ok: true, value: resultadoNoServidor.value },
      diferenca: {
        gravados: [
          { colecao: "tasks", id: tarefaGravada.id, dados: tarefaGravada, ordem: ordens.tasks?.[trafego.id] ?? 0 },
          { colecao: "activity", id: atividadeGravada.id, dados: atividadeGravada, ordem: -1 },
        ],
        removidos: [],
      },
      revisao: 8,
      revisaoAnterior: 7,
    });

    store.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));

    await vi.waitFor(() => expect(store.getState().pendentes).toBe(0));
    expect(store.getState().revisaoDoServidor).toBe(8);
    const contaDepois = achar(store.getState().data, trafego.id);
    expect(contaDepois.comments.some((c) => c.content === "x")).toBe(true);
    expect(store.getState().data.activity[0]?.id).toBe(atividadeGravada.id);
  });
});

/** Um transporte que não responde até o teste soltar: cada `gravar` deixa a sua resposta esperando em `soltar`. */
type Soltar = (resposta: RespostaDeGravacao | readonly RespostaDeGravacao[]) => void;
function segurarGravacoes(): Soltar[] {
  const soltar: Soltar[] = [];
  transporte.gravarMock.mockImplementation(() => new Promise((resolve) => soltar.push(resolve)));
  return soltar;
}

const ESPACO = "spc_com";
const NOVA_LISTA = "Lista de teste do D-13";
const DONO = "mem_thiago";

function criarComoDono(): ReturnType<typeof criarStore> {
  return criarStore({ sessao: { memberId: DONO }, estadoInicial: { data: state, revisao: 7, ordens }, transporte });
}

function listasChamadas(estado: DataState, nome: string) {
  return estado.lists.filter((l) => l.name === nome);
}

const RECUSA_DO_SERVIDOR: RespostaDeGravacao = {
  tipo: "diferenca",
  resultado: { ok: false, error: "Já existe uma Lista com este nome aqui." },
  diferenca: DIFERENCA_VAZIA,
  revisao: 7,
  revisaoAnterior: 7,
};

describe("D-13 — a mudança aparece na hora", () => {
  it("a Lista criada já está em `data` antes de o transporte responder, e ainda não em `confirmado`", () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();

    const resultado = store.getState().run((d, m) => createList(d, m, { name: NOVA_LISTA, parentType: "space", parentId: ESPACO }));

    expect(resultado.ok).toBe(true);
    expect(soltar).toHaveLength(1);
    expect(listasChamadas(store.getState().data, NOVA_LISTA)).toHaveLength(1);
    expect(listasChamadas(store.getState().confirmado, NOVA_LISTA)).toHaveLength(0);
    expect(store.getState().pendentes).toBe(1);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
  });

  it("a recusa do servidor (`ok: false`) tira a Lista de `data` e `lastResult.error` traz a mensagem dele (D-14)", async () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();
    const { confirmado } = store.getState().runConfirmado((d, m) => createList(d, m, { name: NOVA_LISTA, parentType: "space", parentId: ESPACO }));
    expect(listasChamadas(store.getState().data, NOVA_LISTA)).toHaveLength(1);

    soltar[0]?.(RECUSA_DO_SERVIDOR);

    expect(await confirmado).toEqual({ ok: false, error: "Já existe uma Lista com este nome aqui." });
    expect(listasChamadas(store.getState().data, NOVA_LISTA)).toHaveLength(0);
    expect(store.getState().data).toBe(store.getState().confirmado);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Já existe uma Lista com este nome aqui.");
    expect(store.getState().pendentes).toBe(0);
  });

  it("a falha de transporte tira a Lista de `data` e `lastResult.error` traz a frase da falha (D-14)", async () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();
    const { confirmado } = store.getState().runConfirmado((d, m) => createList(d, m, { name: NOVA_LISTA, parentType: "space", parentId: ESPACO }));

    soltar[0]?.({ tipo: "falha", erro: "Sem conexão com o servidor." });

    expect(await confirmado).toEqual({ ok: false, error: "Sem conexão com o servidor." });
    expect(listasChamadas(store.getState().data, NOVA_LISTA)).toHaveLength(0);
    expect(store.getState().data).toBe(store.getState().confirmado);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Sem conexão com o servidor.");
  });

  it("a confirmação do servidor põe a Lista que ele gravou em `confirmado`, e `data` é o mesmo objeto", async () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();
    const { confirmado } = store.getState().runConfirmado((d, m) => createList(d, m, { name: NOVA_LISTA, parentType: "space", parentId: ESPACO }));

    const estadoServidor = structuredClone(state);
    const noServidor = createList(estadoServidor, DONO, { name: NOVA_LISTA, parentType: "space", parentId: ESPACO });
    if (!noServidor.ok) throw new Error(`setup inválido: ${noServidor.error}`);
    soltar[0]?.({
      tipo: "diferenca",
      resultado: noServidor,
      diferenca: { gravados: [{ colecao: "lists", id: noServidor.value.id, dados: noServidor.value, ordem: 9999 }], removidos: [] },
      revisao: 8,
      revisaoAnterior: 7,
    });

    expect(await confirmado).toMatchObject({ ok: true });
    expect(listasChamadas(store.getState().confirmado, NOVA_LISTA)).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().revisaoDoServidor).toBe(8);
    expect(store.getState().pendentes).toBe(0);
  });

  it("sem pendente otimista, `data` e `confirmado` são o mesmo objeto (copy-on-write)", () => {
    expect(store.getState().data).toBe(store.getState().confirmado);
  });

  it("um `run` que a cópia aceita sem registrar nenhuma chamada não muda `data` e resolve com a falha de hoje", async () => {
    const dataAntes = store.getState().data;
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Esta ação não passa por uma operação do domínio e não foi gravada." });

    const { local, confirmado } = store.getState().runConfirmado(() => ({ ok: true, value: "nada" }));

    expect(local.ok).toBe(true);
    expect(store.getState().data).toBe(dataAntes);
    expect(await confirmado).toEqual({ ok: false, error: "Esta ação não passa por uma operação do domínio e não foi gravada." });
    expect(store.getState().data).toBe(dataAntes);
  });
});

describe("D-13 — as operações da lista de exceções esperam o servidor", () => {
  const LISTA_DO_FORMULARIO = "lst_prospeccao";
  const NOME_DO_FORMULARIO = "Formulário de teste do D-13";
  const perguntas = [{ label: "Assunto", required: true, target: { kind: "title" as const } }];
  const formulariosChamados = (estado: DataState) => estado.forms.filter((f) => f.name === NOME_DO_FORMULARIO);

  it("`createForm` não põe o Formulário em `data` antes da resposta; depois dela, `data` tem o segredo que o SERVIDOR gerou (T-12-17)", async () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();
    const dataAntes = store.getState().data;

    const { local, confirmado } = store.getState().runConfirmado((d, m) => createForm(d, m, LISTA_DO_FORMULARIO, { name: NOME_DO_FORMULARIO, questions: perguntas }));

    // O domínio aceitou na cópia e o pedido saiu, mas a tela não mostra nada que o servidor ainda não gravou.
    expect(local.ok).toBe(true);
    expect(soltar).toHaveLength(1);
    expect(formulariosChamados(store.getState().data)).toHaveLength(0);
    expect(store.getState().data).toBe(dataAntes);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().pendentes).toBe(1);

    // O "servidor": a mesma operação numa cópia independente, que gera o SEU segredo.
    const estadoServidor = structuredClone(state);
    const noServidor = createForm(estadoServidor, DONO, LISTA_DO_FORMULARIO, { name: NOME_DO_FORMULARIO, questions: perguntas });
    if (!noServidor.ok) throw new Error(`setup inválido: ${noServidor.error}`);
    if (!local.ok) throw new Error("esperava a cópia aceitar");
    expect(noServidor.value.secret).not.toBe(local.value.secret);

    soltar[0]?.({
      tipo: "diferenca",
      resultado: noServidor,
      diferenca: { gravados: [{ colecao: "forms", id: noServidor.value.id, dados: noServidor.value, ordem: 9999 }], removidos: [] },
      revisao: 8,
      revisaoAnterior: 7,
    });

    expect(await confirmado).toMatchObject({ ok: true });
    const formularios = formulariosChamados(store.getState().data);
    expect(formularios).toHaveLength(1);
    expect(formularios[0]?.secret).toBe(noServidor.value.secret);
    expect(formularios[0]?.secret).not.toBe(local.value.secret);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().pendentes).toBe(0);
  });

  it("um gesto que mistura `createList` e `createForm` espera inteiro: a Lista também não aparece antes da resposta", () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();

    const resultado = store.getState().run((d, m) => {
      const lista = createList(d, m, { name: NOVA_LISTA, parentType: "space", parentId: ESPACO });
      if (!lista.ok) return lista;
      return createForm(d, m, lista.value.id, { name: NOME_DO_FORMULARIO, questions: perguntas });
    });

    expect(resultado.ok).toBe(true);
    expect(soltar).toHaveLength(1);
    const pedido = transporte.gravarMock.mock.calls[0]?.[0] as PedidoDeGravacao;
    expect(pedido.chamadas.map((c) => c.nome)).toEqual(["createList", "createForm"]);
    expect(listasChamadas(store.getState().data, NOVA_LISTA)).toHaveLength(0);
    expect(formulariosChamados(store.getState().data)).toHaveLength(0);
    expect(store.getState().data).toBe(store.getState().confirmado);
  });

  it("a recusa do servidor a uma operação da lista não deixa nada em `data` e `lastResult.error` traz a mensagem (D-14)", async () => {
    const soltar = segurarGravacoes();
    store = criarComoDono();
    const { confirmado } = store.getState().runConfirmado((d, m) => createForm(d, m, LISTA_DO_FORMULARIO, { name: NOME_DO_FORMULARIO, questions: perguntas }));

    soltar[0]?.(RECUSA_DO_SERVIDOR);

    expect(await confirmado).toEqual({ ok: false, error: "Já existe uma Lista com este nome aqui." });
    expect(formulariosChamados(store.getState().data)).toHaveLength(0);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Já existe uma Lista com este nome aqui.");
  });
});

describe("D-16 — um pedido por vez", () => {
  const NOME_A = "Lista A do D-16";
  const NOME_B = "Lista B do D-16";
  const NOME_C = "Lista C do D-16";

  const criar = (nome: string) => (d: DataState, m: Id) => createList(d, m, { name: nome, parentType: "space", parentId: ESPACO });
  const ordemDoPedido = () => transporte.gravarMock.mock.calls.map((c) => (c[0].chamadas[0]?.args[0] as { name?: string } | undefined)?.name);

  /**
   * A resposta que o servidor daria para criar `nome` quando a revisão dele é `de`: roda a operação numa cópia
   * independente do estado de partida e devolve a Lista que ele gravou.
   */
  function respostaDeCriar(nome: string, de: number, base: DataState = state): RespostaDeGravacao {
    const noServidor = createList(structuredClone(base), DONO, { name: nome, parentType: "space", parentId: ESPACO });
    if (!noServidor.ok) throw new Error(`setup inválido: ${noServidor.error}`);
    return {
      tipo: "diferenca",
      resultado: noServidor,
      diferenca: { gravados: [{ colecao: "lists", id: noServidor.value.id, dados: noServidor.value, ordem: 9000 + de }], removidos: [] },
      revisao: de + 1,
      revisaoAnterior: de,
    };
  }

  beforeEach(() => {
    store = criarComoDono();
  });

  it("dois `run` seguidos: o segundo pedido só sai depois da resposta do primeiro, e as duas respostas entram na revisão sem re-hidratar", async () => {
    const soltar = segurarGravacoes();
    const a = store.getState().runConfirmado(criar(NOME_A));
    const b = store.getState().runConfirmado(criar(NOME_B));

    // As duas mudanças já estão na tela, mas só o primeiro pedido saiu.
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(1);
    expect(listasChamadas(store.getState().data, NOME_B)).toHaveLength(1);
    expect(store.getState().pendentes).toBe(2);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);

    soltar[0]?.(respostaDeCriar(NOME_A, 7));
    await a.confirmado;

    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
    expect(ordemDoPedido()).toEqual([NOME_A, NOME_B]);
    // O segundo pedido sai com a revisão que o primeiro devolveu.
    expect((transporte.gravarMock.mock.calls[1]?.[0] as PedidoDeGravacao).revisao).toBe(8);
    expect(store.getState().pendentes).toBe(1);
    // Enquanto o segundo espera, a tela mostra as duas (A confirmada, B refeita por cima).
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(1);
    expect(listasChamadas(store.getState().data, NOME_B)).toHaveLength(1);

    // O servidor roda B depois de A: `state` (o `confirmado` de partida, mutado em lugar) já tem A.
    soltar[1]?.(respostaDeCriar(NOME_B, 8));
    await b.confirmado;

    expect(store.getState().revisaoDoServidor).toBe(9);
    expect(transporte.hidratarMock).not.toHaveBeenCalled();
    expect(store.getState().pendentes).toBe(0);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(1);
    expect(listasChamadas(store.getState().data, NOME_B)).toHaveLength(1);
  });

  it("três `run` seguidos: `transporte.gravar` recebe os pedidos na ordem do clique, um de cada vez", async () => {
    const soltar = segurarGravacoes();
    const envios = [NOME_A, NOME_B, NOME_C].map((nome) => store.getState().runConfirmado(criar(nome)));

    expect(ordemDoPedido()).toEqual([NOME_A]);
    soltar[0]?.(respostaDeCriar(NOME_A, 7));
    await envios[0]?.confirmado;
    expect(ordemDoPedido()).toEqual([NOME_A, NOME_B]);
    soltar[1]?.(respostaDeCriar(NOME_B, 8));
    await envios[1]?.confirmado;
    expect(ordemDoPedido()).toEqual([NOME_A, NOME_B, NOME_C]);
    soltar[2]?.(respostaDeCriar(NOME_C, 9));
    await envios[2]?.confirmado;

    expect(store.getState().revisaoDoServidor).toBe(10);
    expect(transporte.hidratarMock).not.toHaveBeenCalled();
    expect(store.getState().pendentes).toBe(0);
  });

  it("o primeiro é recusado e o segundo é independente: continua em `data`, é enviado e é confirmado", async () => {
    const soltar = segurarGravacoes();
    const a = store.getState().runConfirmado(criar(NOME_A));
    const b = store.getState().runConfirmado(criar(NOME_B));

    soltar[0]?.(RECUSA_DO_SERVIDOR);
    expect(await a.confirmado).toEqual({ ok: false, error: "Já existe uma Lista com este nome aqui." });

    // A some; B, refeita por cima de `confirmado`, fica e segue para o servidor.
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(0);
    expect(listasChamadas(store.getState().data, NOME_B)).toHaveLength(1);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
    expect(ordemDoPedido()).toEqual([NOME_A, NOME_B]);

    soltar[1]?.(respostaDeCriar(NOME_B, 7));
    expect(await b.confirmado).toMatchObject({ ok: true });
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(0);
    expect(listasChamadas(store.getState().data, NOME_B)).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().pendentes).toBe(0);
  });

  it("criar uma Lista e renomeá-la pelo id dela: se a criação é recusada, a renomeação falha ao ser refeita, some com o erro e NUNCA vai ao servidor (T-12-16)", async () => {
    const soltar = segurarGravacoes();
    const criada = store.getState().runConfirmado(criar(NOME_A));
    if (!criada.local.ok) throw new Error(`setup inválido: ${criada.local.error}`);
    const idLocal = criada.local.value.id;
    const renomeada = store.getState().runConfirmado((d, m) => updateContainer(d, m, "list", idLocal, { name: "Nome novo do D-16" }));
    expect(renomeada.local.ok).toBe(true);
    expect(store.getState().pendentes).toBe(2);

    soltar[0]?.(RECUSA_DO_SERVIDOR);
    await criada.confirmado;
    const segundo = await renomeada.confirmado;

    expect(segundo.ok).toBe(false);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().data.lists.some((l) => l.id === idLocal)).toBe(false);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().pendentes).toBe(0);
    // A causa (a recusa do servidor) continua no canal de erro; o erro da renomeação refeita não a encobre.
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Já existe uma Lista com este nome aqui.");
  });

  it("conflito no primeiro: re-hidrata uma vez, o primeiro some com a frase do conflito e o segundo é refeito sobre o estado re-hidratado e enviado", async () => {
    const soltar = segurarGravacoes();
    const reidratado = structuredClone(state);
    transporte.hidratarMock.mockResolvedValueOnce({ data: reidratado, revisao: 9, ordens: ordensDeTodasAsColecoes(reidratado), memberId: DONO });
    const a = store.getState().runConfirmado(criar(NOME_A));
    const b = store.getState().runConfirmado(criar(NOME_B));

    soltar[0]?.({ tipo: "conflito", erro: "Outra alteração entrou antes desta." });

    expect(await a.confirmado).toEqual({ ok: false, error: "Outra alteração entrou antes desta." });
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().revisaoDoServidor).toBe(9);
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(0);
    expect(listasChamadas(store.getState().data, NOME_B)).toHaveLength(1);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
    expect((transporte.gravarMock.mock.calls[1]?.[0] as PedidoDeGravacao).revisao).toBe(9);

    soltar[1]?.(respostaDeCriar(NOME_B, 9, reidratado));
    expect(await b.confirmado).toMatchObject({ ok: true });
    expect(store.getState().revisaoDoServidor).toBe(10);
    expect(store.getState().pendentes).toBe(0);
  });

  it("`rehidratar()` de fora com um pedido em voo espera a resposta: a Lista que o pedido criou aparece uma vez só (Pitfall 3)", async () => {
    const soltar = segurarGravacoes();
    const criada = store.getState().runConfirmado(criar(NOME_A));
    const resposta = respostaDeCriar(NOME_A, 7);
    // O `GET /estado` que vem depois do commit já traz a Lista que o pedido em voo gravou.
    const doServidor = structuredClone(state);
    const gravada = (resposta as Extract<RespostaDeGravacao, { tipo: "diferenca" }>).diferenca.gravados[0];
    if (!gravada) throw new Error("setup inválido");
    doServidor.lists.push(gravada.dados as DataState["lists"][number]);
    transporte.hidratarMock.mockResolvedValueOnce({ data: doServidor, revisao: 8, ordens: ordensDeTodasAsColecoes(doServidor), memberId: DONO });

    const fora = store.getState().rehidratar();

    expect(transporte.hidratarMock).not.toHaveBeenCalled();
    soltar[0]?.(resposta);
    await criada.confirmado;
    await fora;

    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(listasChamadas(store.getState().data, NOME_A)).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().revisaoDoServidor).toBe(8);
  });

  it("fila vazia: `data` é o mesmo objeto que `confirmado` e `rehidratar()` busca na hora", async () => {
    expect(store.getState().data).toBe(store.getState().confirmado);
    const doServidor = structuredClone(state);
    transporte.hidratarMock.mockResolvedValueOnce({ data: doServidor, revisao: 8, ordens: ordensDeTodasAsColecoes(doServidor), memberId: DONO });

    const promessa = store.getState().rehidratar();

    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1); // síncrono: ninguém em voo
    await promessa;
    expect(store.getState().data).toBe(doServidor);
    expect(store.getState().confirmado).toBe(doServidor);
  });

  it("`verificarRevisao()` com uma gravação na fila não pergunta a revisão", async () => {
    const soltar = segurarGravacoes();
    const revisaoAtual = vi.fn(async () => 99);
    const comPergunta: Transporte = { gravar: transporte.gravar, hidratar: transporte.hidratar, revisaoAtual };
    const s = criarStore({ sessao: { memberId: DONO }, estadoInicial: { data: state, revisao: 7, ordens }, transporte: comPergunta });
    s.getState().run(criar(NOME_A));
    s.getState().run(criar(NOME_B));
    expect(s.getState().pendentes).toBe(2);

    expect(await s.getState().verificarRevisao()).toBe(false);

    expect(revisaoAtual).not.toHaveBeenCalled();
    soltar[0]?.({ tipo: "falha", erro: "fim do teste" });
  });
});

describe("run() — revisão defasada e conflito (D-06)", () => {
  it("(d) revisaoAnterior diferente da local aciona rehidratar() e substitui o data", async () => {
    const estadoFake = { marcador: "veio-do-rehidratar" } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: estadoFake, revisao: 10, ordens: {}, memberId: "mem_maryane" });
    transporte.gravarMock.mockResolvedValueOnce({
      tipo: "diferenca",
      resultado: { ok: true, value: undefined },
      diferenca: DIFERENCA_VAZIA,
      revisao: 10,
      revisaoAnterior: 9, // !== revisaoDoServidor local (7)
    });
    const trafego = achar(state, "tsk_cp_trafego");

    store.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));

    await vi.waitFor(() => expect(transporte.hidratarMock).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(store.getState().data).toBe(estadoFake));
    expect(store.getState().revisaoDoServidor).toBe(10);
  });

  it("(e) tipo: conflito aciona rehidratar() e marca lastResult com o erro", async () => {
    transporte.hidratarMock.mockResolvedValueOnce({ data: state, revisao: 11, ordens, memberId: "mem_maryane" });
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "conflito", erro: "Outra alteração entrou antes desta." });
    const trafego = achar(state, "tsk_cp_trafego");

    store.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));

    await vi.waitFor(() => expect(transporte.hidratarMock).toHaveBeenCalledTimes(1));
    await vi.waitFor(() => expect(store.getState().lastResult?.ok).toBe(false));
  });
});

describe("run() — falha de transporte", () => {
  it("(f) tipo: falha marca lastResult.error sem mexer em data", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Sem conexão com o servidor." });
    const dataAntes = store.getState().data;
    const trafego = achar(state, "tsk_cp_trafego");

    store.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));

    await vi.waitFor(() => expect(store.getState().lastResult?.ok).toBe(false));
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Sem conexão com o servidor.");
    expect(store.getState().data).toBe(dataAntes);
  });
});

describe("run() — ids determinísticos (a cópia gera o que o servidor geraria)", () => {
  it("(g) syncIdSequence evita colisão mesmo com o contador de módulo desalinhado", () => {
    const trafego = achar(state, "tsk_cp_trafego");

    const estadoReferencia = structuredClone(state);
    syncIdSequence(estadoReferencia);
    const referencia = addTaskComment(estadoReferencia, "mem_maryane", trafego.id, { content: "referência" });
    if (!referencia.ok) throw new Error(`setup inválido: ${referencia.error}`);

    // Simula um contador de módulo desalinhado — ex.: outro teste avançou.
    // `run()` precisa corrigir via `syncIdSequence(copia)` antes de gerar o
    // próximo id, senão colidiria com um registro já existente.
    resetIdSequence(0);

    const resultado = store.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));
    if (!resultado.ok) throw new Error(`recusa inesperada: ${resultado.error}`);

    expect(resultado.value.id).toBe(referencia.value.id);
  });
});

describe("run() — mais de uma chamada no mesmo run()", () => {
  it("(h) as duas chamadas viajam juntas, na ordem", () => {
    transporte.gravarMock.mockResolvedValueOnce({
      tipo: "diferenca",
      resultado: { ok: true, value: { id: "chat_x" } },
      diferenca: DIFERENCA_VAZIA,
      revisao: 8,
      revisaoAnterior: 7,
    });

    const resultado = store.getState().run((d, m) => {
      const sessao = createChatSession(d, m, { title: "Pergunta" });
      if (!sessao.ok) return sessao;
      sendChatMessage(d, m, sessao.value.id, "Pergunta");
      return sessao;
    });

    expect(resultado.ok).toBe(true);
    const pedido = transporte.gravarMock.mock.calls[0]?.[0] as PedidoDeGravacao;
    expect(pedido.chamadas.map((c) => c.nome)).toEqual(["createChatSession", "sendChatMessage"]);
  });

  /** Um registro de `chatSessions` por diferença: basta para ver cada uma aplicada, na ordem, sem montar o chat inteiro. */
  function diferencaDoRegistro(id: string): Diferenca {
    return { gravados: [{ colecao: "chatSessions", id, dados: { id }, ordem: 500 + (id === "chat_a" ? 0 : 1) }], removidos: [] };
  }

  function dividirEmDuasChamadas() {
    return store.getState().runConfirmado((d, m) => {
      const sessao = createChatSession(d, m, { title: "Pergunta" });
      if (!sessao.ok) return sessao;
      sendChatMessage(d, m, sessao.value.id, "Pergunta");
      return sessao;
    });
  }

  function registroEm(id: string): unknown {
    return (store.getState().data.chatSessions as ReadonlyArray<{ readonly id: string }>).find((r) => r.id === id);
  }

  it("(s) duas chamadas, duas diferenças encadeadas (7→8, 8→9): aplica as duas, termina na revisão 9 e não hidrata (GRV-04)", async () => {
    transporte.gravarMock.mockResolvedValueOnce([
      { tipo: "diferenca", resultado: { ok: true, value: { id: "chat_a" } }, diferenca: diferencaDoRegistro("chat_a"), revisao: 8, revisaoAnterior: 7 },
      { tipo: "diferenca", resultado: { ok: true, value: undefined }, diferenca: diferencaDoRegistro("chat_b"), revisao: 9, revisaoAnterior: 8 },
    ]);

    const { confirmado } = dividirEmDuasChamadas();
    const servidor = await confirmado;

    expect(servidor).toEqual({ ok: true, value: undefined }); // a última resposta processada
    expect(registroEm("chat_a")).toEqual({ id: "chat_a" });
    expect(registroEm("chat_b")).toEqual({ id: "chat_b" });
    expect(store.getState().revisaoDoServidor).toBe(9);
    expect(transporte.hidratarMock).not.toHaveBeenCalled();
    expect(store.getState().pendentes).toBe(0);
  });

  it("(t) a segunda resposta não encaixa (revisaoAnterior 10): aplica a primeira, re-hidrata UMA vez e o estado final é o do GET /estado (D-12, T-12-13)", async () => {
    const doServidor = { marcador: "estado do GET /estado", chatSessions: [] } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: doServidor, revisao: 11, ordens: {}, memberId: "mem_maryane" });
    const aplicada = vi.fn();
    transporte.gravarMock.mockImplementationOnce(async () => {
      aplicada(registroEm("chat_a"));
      return [
        { tipo: "diferenca", resultado: { ok: true, value: { id: "chat_a" } }, diferenca: diferencaDoRegistro("chat_a"), revisao: 8, revisaoAnterior: 7 },
        { tipo: "diferenca", resultado: { ok: true, value: undefined }, diferenca: diferencaDoRegistro("chat_b"), revisao: 11, revisaoAnterior: 10 },
      ];
    });
    const revisoes: number[] = [];
    store.subscribe((estado) => revisoes.push(estado.revisaoDoServidor));

    const { confirmado } = dividirEmDuasChamadas();
    await confirmado;

    expect(aplicada).toHaveBeenCalledWith(undefined); // antes da resposta, a primeira ainda não estava na tela
    expect(revisoes).toContain(8); // a primeira encaixou e foi aplicada
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().data).toBe(doServidor);
    expect(store.getState().revisaoDoServidor).toBe(11);
    expect(store.getState().pendentes).toBe(0);
  });

  it("(u) [diferença 7→8, conflito]: aplica a primeira, re-hidrata uma vez e `confirmado` resolve com a frase do conflito", async () => {
    const doServidor = { marcador: "depois do conflito" } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: doServidor, revisao: 9, ordens: {}, memberId: "mem_maryane" });
    const revisoes: number[] = [];
    store.subscribe((estado) => revisoes.push(estado.revisaoDoServidor));
    transporte.gravarMock.mockResolvedValueOnce([
      { tipo: "diferenca", resultado: { ok: true, value: { id: "chat_a" } }, diferenca: diferencaDoRegistro("chat_a"), revisao: 8, revisaoAnterior: 7 },
      { tipo: "conflito", erro: "Outra alteração entrou antes desta." },
    ]);

    const { confirmado } = dividirEmDuasChamadas();

    expect(await confirmado).toEqual({ ok: false, error: "Outra alteração entrou antes desta." });
    expect(revisoes).toContain(8);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Outra alteração entrou antes desta.");
    expect(store.getState().data).toBe(doServidor);
  });

  it("(v) [diferença 7→8, falha]: aplica a primeira, NÃO re-hidrata e mostra a frase da falha", async () => {
    transporte.gravarMock.mockResolvedValueOnce([
      { tipo: "diferenca", resultado: { ok: true, value: { id: "chat_a" } }, diferenca: diferencaDoRegistro("chat_a"), revisao: 8, revisaoAnterior: 7 },
      { tipo: "falha", erro: "Sem conexão com o servidor." },
    ]);

    const { confirmado } = dividirEmDuasChamadas();

    expect(await confirmado).toEqual({ ok: false, error: "Sem conexão com o servidor." });
    expect(registroEm("chat_a")).toEqual({ id: "chat_a" });
    expect(registroEm("chat_b")).toBeUndefined();
    expect(store.getState().revisaoDoServidor).toBe(8);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(0);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Sem conexão com o servidor.");
  });

  it("(w) [ok, recusa do servidor na segunda]: aplica as duas (a segunda com diferença vazia) e lastResult traz a recusa", async () => {
    transporte.gravarMock.mockResolvedValueOnce([
      { tipo: "diferenca", resultado: { ok: true, value: { id: "chat_a" } }, diferenca: diferencaDoRegistro("chat_a"), revisao: 8, revisaoAnterior: 7 },
      { tipo: "diferenca", resultado: { ok: false, error: "O prazo virou entre o clique e a resposta." }, diferenca: DIFERENCA_VAZIA, revisao: 9, revisaoAnterior: 8 },
    ]);

    const { confirmado } = dividirEmDuasChamadas();

    expect(await confirmado).toEqual({ ok: false, error: "O prazo virou entre o clique e a resposta." });
    expect(registroEm("chat_a")).toEqual({ id: "chat_a" });
    expect(store.getState().revisaoDoServidor).toBe(9);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(0);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("O prazo virou entre o clique e a resposta.");
  });

  it("(x) [recusa do servidor na primeira, ok na segunda]: a recusa encerra o gesto — `confirmado` resolve com ela, a segunda não é aplicada e lastResult a mantém (WR-07)", async () => {
    transporte.gravarMock.mockResolvedValueOnce([
      { tipo: "diferenca", resultado: { ok: false, error: "A sessão não aceita mensagem." }, diferenca: DIFERENCA_VAZIA, revisao: 7, revisaoAnterior: 7 },
      { tipo: "diferenca", resultado: { ok: true, value: undefined }, diferenca: diferencaDoRegistro("chat_b"), revisao: 8, revisaoAnterior: 7 },
    ]);

    const { confirmado } = dividirEmDuasChamadas();

    expect(await confirmado).toEqual({ ok: false, error: "A sessão não aceita mensagem." });
    expect(registroEm("chat_b")).toBeUndefined();
    expect(store.getState().revisaoDoServidor).toBe(7);
    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("A sessão não aceita mensagem.");
  });
});

describe("rehidratar()", () => {
  it("(i) hidratar() falho marca lastResult.error", async () => {
    transporte.hidratarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Sem conexão com o servidor." });

    await store.getState().rehidratar();

    const lastResult = store.getState().lastResult;
    if (lastResult?.ok !== false) throw new Error("esperava recusa");
    expect(lastResult.error).toBe("Sem conexão com o servidor.");
  });
});

describe("runConfirmado() — o id que vale é o do servidor (checklist E1)", () => {
  it("(j) a ponte gravou no meio: a cópia calcula um id, o servidor dá outro, e `confirmado` traz o do servidor", async () => {
    const estadoDoServidor = { marcador: "rehidratado" } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: estadoDoServidor, revisao: 9, ordens: {}, memberId: "mem_maryane" });
    transporte.gravarMock.mockImplementationOnce(async (pedido: PedidoDeGravacao) => {
      const local = pedido.resultado as { readonly ok: true; readonly value: Task };
      return {
        tipo: "diferenca",
        resultado: { ok: true, value: { ...local.value, id: "tsk_do_servidor" } },
        diferenca: DIFERENCA_VAZIA,
        revisao: 9,
        revisaoAnterior: 8, // a ponte gravou a revisão 8 depois da nossa hidratação (7)
      };
    });

    const { local, confirmado } = store
      .getState()
      .runConfirmado((d, m) => createTask(d, m, { listId: CP.listId, title: "Conta — TESTE AUTOMATIZADO E1" }));

    expect(local.ok).toBe(true);
    const servidor = await confirmado;
    expect(servidor).toMatchObject({ ok: true, value: { id: "tsk_do_servidor", title: "Conta — TESTE AUTOMATIZADO E1" } });
    expect(local.ok && local.value.id).not.toBe("tsk_do_servidor");
    expect(store.getState().data).toBe(estadoDoServidor);
  });

  it("(k) recusa do domínio: `confirmado` resolve com a mesma recusa, sem POST", async () => {
    const { local, confirmado } = store.getState().runConfirmado((d, m) => createTask(d, m, { listId: "lst_nao_existe", title: "Conta — TESTE AUTOMATIZADO E1" }));
    expect(local.ok).toBe(false);
    expect(await confirmado).toEqual(local);
    expect(transporte.gravarMock).not.toHaveBeenCalled();
  });

  it("(l) conflito e falha de transporte resolvem como recusa, com a frase do transporte", async () => {
    transporte.hidratarMock.mockResolvedValueOnce({ data: state, revisao: 11, ordens, memberId: "mem_maryane" });
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "conflito", erro: "Outra alteração entrou antes desta." });
    const a = store.getState().runConfirmado((d, m) => createTask(d, m, { listId: CP.listId, title: "Conta A — TESTE AUTOMATIZADO E1" }));
    expect(await a.confirmado).toEqual({ ok: false, error: "Outra alteração entrou antes desta." });

    transporte.gravarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Sem conexão com o servidor." });
    const b = store.getState().runConfirmado((d, m) => createTask(d, m, { listId: CP.listId, title: "Conta B — TESTE AUTOMATIZADO E1" }));
    expect(await b.confirmado).toEqual({ ok: false, error: "Sem conexão com o servidor." });
  });
});

describe("verificarRevisao() — a tela vê o que outro processo gravou (checklist E2)", () => {
  function comRevisao(revisoes: Array<number | undefined>) {
    const revisaoAtual = vi.fn(async () => revisoes.shift());
    const comPergunta: Transporte = { gravar: transporte.gravar, hidratar: transporte.hidratar, revisaoAtual };
    return { revisaoAtual, store: criarStore({ sessao: { memberId: "mem_maryane" }, estadoInicial: { data: state, revisao: 7, ordens }, transporte: comPergunta }) };
  }

  it("(m) o servidor à frente: re-hidrata e passa a valer a revisão dele", async () => {
    const outro = { marcador: "a ponte gravou" } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: outro, revisao: 9, ordens: {}, memberId: "mem_maryane" });
    const { store: s } = comRevisao([9]);
    expect(await s.getState().verificarRevisao()).toBe(true);
    expect(s.getState().data).toBe(outro);
    expect(s.getState().revisaoDoServidor).toBe(9);
  });

  it("(n) mesma revisão, ou sem resposta: nada é recarregado", async () => {
    const { store: s } = comRevisao([7, undefined]);
    expect(await s.getState().verificarRevisao()).toBe(false);
    expect(await s.getState().verificarRevisao()).toBe(false);
    expect(transporte.hidratarMock).not.toHaveBeenCalled();
  });

  it("(o) com uma gravação desta tela a caminho, nem pergunta: o diff dela traz a revisão", async () => {
    let soltar: (r: RespostaDeGravacao) => void = () => {};
    transporte.gravarMock.mockImplementationOnce(() => new Promise<RespostaDeGravacao>((resolve) => (soltar = resolve)));
    const { store: s, revisaoAtual } = comRevisao([99]);
    const trafego = achar(state, "tsk_cp_trafego");
    s.getState().run((d, m) => addTaskComment(d, m, trafego.id, { content: "x" }));
    expect(s.getState().pendentes).toBe(1);
    expect(await s.getState().verificarRevisao()).toBe(false);
    expect(revisaoAtual).not.toHaveBeenCalled();
    soltar({ tipo: "falha", erro: "fim do teste" });
  });

  it("(p) sem servidor (rotas públicas): nunca pergunta", async () => {
    expect(await store.getState().verificarRevisao()).toBe(false);
  });

  it("(p2) um pedido que chega com a pergunta em voo não se perde: ela repete uma vez e vê a revisão nova (5.1.6)", async () => {
    // A 1ª pergunta ainda vê a revisão 7; quando o 2º pedido chega, o servidor já está na 9.
    let responder: (revisao: number) => void = () => {};
    const respostas: Array<Promise<number>> = [new Promise<number>((resolve) => (responder = resolve)), Promise.resolve(9)];
    const revisaoAtual = vi.fn(async () => respostas.shift());
    const outro = { marcador: "a Tarefa que o servidor criou" } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: outro, revisao: 9, ordens: {}, memberId: "mem_maryane" });
    const s = criarStore({
      sessao: { memberId: "mem_maryane" },
      estadoInicial: { data: state, revisao: 7, ordens },
      transporte: { gravar: transporte.gravar, hidratar: transporte.hidratar, revisaoAtual },
    });

    const primeira = s.getState().verificarRevisao();
    expect(await s.getState().verificarRevisao()).toBe(false);
    expect(revisaoAtual).toHaveBeenCalledTimes(1);
    responder(7);
    expect(await primeira).toBe(false);
    await vi.waitFor(() => expect(s.getState().revisaoDoServidor).toBe(9));
    expect(revisaoAtual).toHaveBeenCalledTimes(2);
    expect(s.getState().data).toBe(outro);
  });
});

describe("revisão de código — corridas e falhas do envio", () => {
  it("(q) uma re-hidratação que chega depois com revisão MENOR não sobrescreve o estado mais novo", async () => {
    const novo = { marcador: "revisão 12" } as unknown as DataState;
    const velho = { marcador: "revisão 9" } as unknown as DataState;
    transporte.hidratarMock.mockResolvedValueOnce({ data: novo, revisao: 12, ordens: {}, memberId: "mem_maryane" });
    await store.getState().rehidratar();
    transporte.hidratarMock.mockResolvedValueOnce({ data: velho, revisao: 9, ordens: {}, memberId: "mem_maryane" });
    await store.getState().rehidratar();
    expect(store.getState().data).toBe(novo);
    expect(store.getState().revisaoDoServidor).toBe(12);
  });

  it("(r) um envio que quebra (corpo estranho) resolve `confirmado` como recusa — a tela nunca fica esperando", async () => {
    transporte.gravarMock.mockRejectedValueOnce(new SyntaxError("Unexpected token < in JSON"));
    const { confirmado } = store.getState().runConfirmado((d, m) => createTask(d, m, { listId: CP.listId, title: "Conta — TESTE AUTOMATIZADO revisão" }));
    const r = await confirmado;
    expect(r.ok).toBe(false);
    expect(store.getState().pendentes).toBe(0);
    expect(store.getState().lastResult?.ok).toBe(false);
  });
});

describe("revisão de código — a fila e o `confirmado` não perdem uma gravação já confirmada (WR-01 a WR-05)", () => {
  const NOME_A = "Lista A da revisão";
  const NOME_B = "Lista B da revisão";
  const criar = (nome: string) => (d: DataState, m: Id) => createList(d, m, { name: nome, parentType: "space", parentId: ESPACO });

  /** A resposta do servidor para criar `nome` na revisão `de`; `id` força o id que ele deu (por padrão, o que a cópia calculou). */
  function respostaDeCriar(nome: string, de: number, id?: string): RespostaDeGravacao {
    const noServidor = createList(structuredClone(state), DONO, { name: nome, parentType: "space", parentId: ESPACO });
    if (!noServidor.ok) throw new Error(`setup inválido: ${noServidor.error}`);
    const registro = id === undefined ? noServidor.value : { ...noServidor.value, id };
    return {
      tipo: "diferenca",
      resultado: { ok: true, value: registro },
      diferenca: { gravados: [{ colecao: "lists", id: registro.id, dados: registro, ordem: 9000 + de }], removidos: [] },
      revisao: de + 1,
      revisaoAnterior: de,
    };
  }

  beforeEach(() => {
    store = criarComoDono();
  });

  it("WR-01: um envio que quebra depois de o servidor responder re-hidrata antes de avisar, para o `confirmado` não ficar meio aplicado", async () => {
    const doServidor = structuredClone(state);
    transporte.hidratarMock.mockResolvedValueOnce({ data: doServidor, revisao: 8, ordens: ordensDeTodasAsColecoes(doServidor), memberId: DONO });
    transporte.gravarMock.mockRejectedValueOnce(new SyntaxError("Unexpected token < in JSON"));

    const r = await store.getState().runConfirmado(criar(NOME_A)).confirmado;

    expect(r.ok).toBe(false);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().revisaoDoServidor).toBe(8);
    expect(store.getState().confirmado).toBe(doServidor);
  });

  it("WR-02: revisão defasada e a re-hidratação não alcança a revisão do servidor (falhou duas vezes): `confirmado` resolve como recusa, em vez de apagar a gravação da tela em silêncio", async () => {
    // hidratar() devolve a falha de rede padrão do transporte falso nas duas tentativas.
    transporte.gravarMock.mockResolvedValueOnce(respostaDeCriar(NOME_A, 9));

    const r = await store.getState().runConfirmado(criar(NOME_A)).confirmado;

    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("esperava recusa");
    expect(r.error).toMatch(/gravada, mas a tela não conseguiu atualizar/);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(2);
    expect(store.getState().pendentes).toBe(0);
    expect(store.getState().lastResult?.ok).toBe(false);
  });

  it("WR-02: a primeira re-hidratação vem com revisão menor que a do servidor e a segunda alcança: a gravação é confirmada", async () => {
    const velho = structuredClone(state);
    const novo = structuredClone(state);
    transporte.hidratarMock
      .mockResolvedValueOnce({ data: velho, revisao: 8, ordens: ordensDeTodasAsColecoes(velho), memberId: DONO })
      .mockResolvedValueOnce({ data: novo, revisao: 10, ordens: ordensDeTodasAsColecoes(novo), memberId: DONO });
    transporte.gravarMock.mockResolvedValueOnce(respostaDeCriar(NOME_A, 9));

    const r = await store.getState().runConfirmado(criar(NOME_A)).confirmado;

    expect(r.ok).toBe(true);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(2);
    expect(store.getState().revisaoDoServidor).toBe(10);
    expect(store.getState().confirmado).toBe(novo);
  });

  it("WR-03: uma gravação `incerta` (o prazo estourou) re-hidrata, porque o servidor pode ter gravado antes de a resposta se perder", async () => {
    const doServidor = structuredClone(state);
    transporte.hidratarMock.mockResolvedValueOnce({ data: doServidor, revisao: 8, ordens: ordensDeTodasAsColecoes(doServidor), memberId: DONO });
    // Fechamento · Frente A (U-226): a incerta é um desfecho próprio do transporte, não mais uma `falha` marcada.
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: "O servidor demorou demais para responder." });

    const r = await store.getState().runConfirmado(criar(NOME_A)).confirmado;

    expect(r).toEqual({ ok: false, error: "O servidor demorou demais para responder." });
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().confirmado).toBe(doServidor);
    // Fora da criação de Tarefa, a incerta sai da tela com a marca própria: a tela não diz que ela "foi desfeita".
    expect(store.getState().lastResult).toMatchObject({ ok: false, doServidor: "incerta" });
    expect(store.getState().naoConfirmadas).toEqual([]);
  });

  it("WR-03: uma falha comum (sem conexão) não re-hidrata", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Sem conexão com o servidor." });

    await store.getState().runConfirmado(criar(NOME_A)).confirmado;

    expect(transporte.hidratarMock).not.toHaveBeenCalled();
  });

  it("WR-04: se a reconstrução lança depois de a primeira pendente responder, as duas promessas resolvem e a segunda ainda é enviada", async () => {
    const soltar = segurarGravacoes();
    const a = store.getState().runConfirmado(criar(NOME_A));
    const b = store.getState().runConfirmado(criar(NOME_B));
    let armado = true;
    // O ouvinte lança quando `pendentes` muda — o que só acontece na reconstrução de `terminar()`.
    const parar = store.subscribe((estado, anterior) => {
      if (armado && estado.pendentes !== anterior.pendentes) {
        armado = false;
        throw new Error("ouvinte quebrado");
      }
    });

    soltar[0]?.(respostaDeCriar(NOME_A, 7));
    await a.confirmado;
    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);

    soltar[1]?.(respostaDeCriar(NOME_B, 8));
    await b.confirmado;
    parar();

    expect(store.getState().pendentes).toBe(0);
    expect(store.getState().revisaoDoServidor).toBe(9);
  });

  it("WR-05: o servidor dá outro id à Lista criada: a renomeação já enfileirada sobre o id local NÃO é enviada e sai com o erro", async () => {
    const soltar = segurarGravacoes();
    const criada = store.getState().runConfirmado(criar(NOME_A));
    if (!criada.local.ok) throw new Error(`setup inválido: ${criada.local.error}`);
    const idLocal = criada.local.value.id;
    const renomeada = store.getState().runConfirmado((d, m) => updateContainer(d, m, "list", idLocal, { name: "Nome novo da revisão" }));
    expect(store.getState().pendentes).toBe(2);

    soltar[0]?.(respostaDeCriar(NOME_A, 7, "lst_do_servidor"));
    await criada.confirmado;
    const segundo = await renomeada.confirmado;

    expect(segundo.ok).toBe(false);
    if (segundo.ok) throw new Error("esperava recusa");
    expect(segundo.error).toMatch(/outro identificador/);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().pendentes).toBe(0);
    // A Lista do servidor fica; nenhuma renomeação foi aplicada a ela.
    expect(store.getState().data.lists.find((l) => l.id === "lst_do_servidor")?.name).toBe(NOME_A);
    expect(store.getState().lastResult?.ok).toBe(false);
  });

  it("WR-05: o servidor dá o MESMO id (o caso de sempre): a renomeação enfileirada segue e é enviada", async () => {
    const soltar = segurarGravacoes();
    const criada = store.getState().runConfirmado(criar(NOME_A));
    if (!criada.local.ok) throw new Error(`setup inválido: ${criada.local.error}`);
    const idLocal = criada.local.value.id;
    store.getState().runConfirmado((d, m) => updateContainer(d, m, "list", idLocal, { name: "Nome novo da revisão" }));

    soltar[0]?.(respostaDeCriar(NOME_A, 7, idLocal));
    await criada.confirmado;

    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
    expect(store.getState().pendentes).toBe(1);
  });
});

/* ── Fechamento · Frente A (U-226): a criação de Tarefa cuja gravação ficou sem resposta ─────────────────── */

describe("U-226 — a criação de Tarefa que fica INCERTA não volta ao confirmado: fica na tela e é conferida", () => {
  const LISTA = "lst_prospeccao";
  const TITULO = "Tarefa 06";
  const SEM_RESPOSTA = "O servidor demorou demais para responder.";
  const T0 = new Date("2026-11-25T12:00:00.000Z").getTime();

  const criarTarefa = (titulo: string) => (d: DataState, m: Id) => createTask(d, m, { listId: LISTA, title: titulo });
  const tarefasChamadas = (estado: DataState, titulo: string) => estado.tasks.filter((t) => t.title === titulo);

  /**
   * O "servidor" depois de gravar: a mesma operação numa cópia do `confirmado` de agora (o `state`, que o store
   * muta em lugar), com o contador sincronizado como na Unidade de Trabalho. `antes`, o que outra pessoa gravou
   * no meio (consome ids: o servidor dá à Tarefa um id que a cópia não previu).
   */
  function gravadaNoServidor(titulo: string, antes?: (estado: DataState) => void): { readonly estado: DataState; readonly tarefa: Task } {
    const estado = structuredClone(state);
    syncIdSequence(estado);
    antes?.(estado);
    const r = createTask(estado, DONO, { listId: LISTA, title: titulo });
    if (!r.ok) throw new Error(`setup inválido: ${r.error}`);
    return { estado, tarefa: r.value };
  }

  /** O `GET /estado` que devolve `estado` na revisão `revisao`. */
  function lido(estado: DataState, revisao: number) {
    return { data: estado, revisao, ordens: ordensDeTodasAsColecoes(estado), memberId: DONO };
  }

  /** A resposta que o servidor daria a `createTask(titulo)` sobre `base`, na revisão `de`. */
  function respostaDeCriarTarefa(titulo: string, de: number, base: DataState = state): RespostaDeGravacao {
    const estado = structuredClone(base);
    syncIdSequence(estado);
    const r = createTask(estado, DONO, { listId: LISTA, title: titulo });
    if (!r.ok) throw new Error(`setup inválido: ${r.error}`);
    return {
      tipo: "diferenca",
      resultado: r,
      diferenca: { gravados: [{ colecao: "tasks", id: r.value.id, dados: r.value, ordem: 90_000 + de }], removidos: [] },
      revisao: de + 1,
      revisaoAnterior: de,
    };
  }

  /** Acompanha a promessa de `runConfirmado` sem esperá-la: o teste vê se ela já resolveu. */
  function acompanhar<T>(promessa: Promise<T>): { readonly resolvida: () => boolean; readonly valor: () => T | undefined } {
    let resolvida = false;
    let valor: T | undefined;
    void promessa.then((v) => {
      resolvida = true;
      valor = v;
    });
    return { resolvida: () => resolvida, valor: () => valor };
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(T0);
    store = criarComoDono();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("a releitura acha a Tarefa que o servidor gravou: ela vira confirmada SEM sair de novo, uma vez só na tela, e `runConfirmado` resolve com ela", async () => {
    const servidor = gravadaNoServidor(TITULO);
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    transporte.hidratarMock.mockResolvedValueOnce(lido(servidor.estado, 8));

    const { local, confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    const r = await confirmado;

    expect(local.ok && local.value.id).toBe(servidor.tarefa.id);
    expect(r).toMatchObject({ ok: true, value: { id: servidor.tarefa.id, title: TITULO } });
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(store.getState().pendentes).toBe(0);
    // Não é uma recusa: nada vai ao canal de erro.
    expect(store.getState().lastResult?.ok).toBe(true);
  });

  it("o servidor deu OUTRO id (alguém gravou no meio): a releitura acha a Tarefa pelo conteúdo, e o id que vale é o do servidor", async () => {
    const servidor = gravadaNoServidor(TITULO, (estado) => {
      const outra = createTask(estado, "mem_maryane", { listId: CP.listId, title: "Conta de outra pessoa" });
      if (!outra.ok) throw new Error(`setup inválido: ${outra.error}`);
    });
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    transporte.hidratarMock.mockResolvedValueOnce(lido(servidor.estado, 9));

    const { local, confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    const r = await confirmado;

    expect(local.ok && local.value.id).not.toBe(servidor.tarefa.id);
    expect(r).toMatchObject({ ok: true, value: { id: servidor.tarefa.id } });
    expect(tarefasChamadas(store.getState().data, TITULO).map((t) => t.id)).toEqual([servidor.tarefa.id]);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    expect(store.getState().naoConfirmadas).toEqual([]);
  });

  it("sem a Tarefa na releitura, ela segue na tela como não confirmada e NUNCA sai de novo sozinha; depois da janela, 'naoGravada'", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    // A releitura logo depois da falha vem sem a Tarefa (a gravação ainda pode estar a caminho no servidor).
    transporte.hidratarMock.mockResolvedValue(lido(structuredClone(state), 7));

    const { local, confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    const promessa = acompanhar(confirmado);
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo"));

    const [criacao] = store.getState().naoConfirmadas;
    expect(criacao).toMatchObject({ listaId: LISTA, titulo: TITULO, causa: SEM_RESPOSTA, reenviando: false, id: local.ok ? local.value.id : "" });
    // Na tela (em `data`), nunca em `confirmado`; fora da fila: a pergunta da revisão segue livre.
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
    expect(tarefasChamadas(store.getState().confirmado, TITULO)).toHaveLength(0);
    expect(store.getState().pendentes).toBe(0);
    expect(promessa.resolvida()).toBe(false);
    // "Tentar de novo" só existe para a "naoGravada": antes disso, reenviar poderia duplicar.
    expect(await store.getState().tentarNaoConfirmadaDeNovo(criacao!.chave)).toBe(false);

    // Outra releitura ainda dentro da janela: segue conferindo.
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS - 1_000);
    await store.getState().tentarSincronizar();
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo");

    // Uma releitura que SAI depois da janela e não traz a Tarefa prova que ela não foi gravada.
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    await store.getState().tentarSincronizar();
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("naoGravada");
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    expect(promessa.resolvida()).toBe(false);
  });

  it("'Tentar de novo' da 'naoGravada' relê ANTES; ainda ausente, a MESMA entrada sai de novo e a promessa de `runConfirmado` resolve com a confirmação", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    transporte.hidratarMock.mockResolvedValue(lido(structuredClone(state), 7));
    const { confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo"));
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    await store.getState().tentarSincronizar();
    const chave = store.getState().naoConfirmadas[0]?.chave ?? "";
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("naoGravada");
    const releiturasAntes = transporte.hidratarMock.mock.calls.length;

    transporte.gravarMock.mockResolvedValueOnce(respostaDeCriarTarefa(TITULO, 7));
    expect(await store.getState().tentarNaoConfirmadaDeNovo(chave)).toBe(true);
    const r = await confirmado;

    expect(transporte.hidratarMock.mock.calls.length).toBe(releiturasAntes + 1);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
    const [primeiro, segundo] = transporte.gravarMock.mock.calls.map((c) => (c[0] as PedidoDeGravacao).chamadas);
    expect(segundo).toEqual(primeiro);
    expect(r).toMatchObject({ ok: true, value: { title: TITULO } });
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
  });

  it("'Tentar de novo' cuja releitura acha a Tarefa (ela confirmou tarde): vira confirmada e NÃO sai de novo", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    transporte.hidratarMock.mockResolvedValue(lido(structuredClone(state), 7));
    const { confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo"));
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    await store.getState().tentarSincronizar();
    const chave = store.getState().naoConfirmadas[0]?.chave ?? "";

    const servidor = gravadaNoServidor(TITULO);
    transporte.hidratarMock.mockResolvedValue(lido(servidor.estado, 8));
    expect(await store.getState().tentarNaoConfirmadaDeNovo(chave)).toBe(true);

    expect(await confirmado).toMatchObject({ ok: true, value: { id: servidor.tarefa.id } });
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
  });

  it("'Tentar de novo' cuja releitura não vem: nada sai, e ela segue 'naoGravada' para outra tentativa", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    transporte.hidratarMock.mockResolvedValue(lido(structuredClone(state), 7));
    store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo"));
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    await store.getState().tentarSincronizar();
    const chave = store.getState().naoConfirmadas[0]?.chave ?? "";

    transporte.hidratarMock.mockResolvedValue({ tipo: "falha", erro: "Sem conexão com o servidor." });
    expect(await store.getState().tentarNaoConfirmadaDeNovo(chave)).toBe(false);

    expect(store.getState().naoConfirmadas[0]).toMatchObject({ situacao: "naoGravada", reenviando: false });
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
  });

  it("'Descartar' tira da tela e resolve `runConfirmado` com CRIACAO_DESCARTADA; se o servidor a gravou, ela volta uma vez só, pela releitura", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    // A releitura logo depois falha (o padrão do transporte falso): ninguém sabe ainda.
    const { confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("semResposta"));
    expect(store.getState().falhasDeLeitura).toBe(1);

    store.getState().descartarNaoConfirmada(store.getState().naoConfirmadas[0]?.chave ?? "");

    expect(await confirmado).toEqual({ ok: false, error: CRIACAO_DESCARTADA });
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(0);
    expect(store.getState().data).toBe(store.getState().confirmado);

    const servidor = gravadaNoServidor(TITULO);
    transporte.hidratarMock.mockResolvedValueOnce(lido(servidor.estado, 8));
    await store.getState().rehidratar();
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
  });

  it("a pergunta da revisão que acha o servidor na MESMA revisão vale como releitura: dentro da janela 'conferindo', depois 'naoGravada'", async () => {
    const leituras: LeituraDaRevisao[] = [];
    const comRevisao: Transporte = { gravar: transporte.gravar, hidratar: transporte.hidratar, lerRevisao: async () => leituras.shift() ?? { tipo: "falha" } };
    store = criarStore({ sessao: { memberId: DONO }, estadoInicial: { data: state, revisao: 7, ordens }, transporte: comRevisao });
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("semResposta"));

    leituras.push({ tipo: "revisao", revisao: 7 });
    await store.getState().verificarRevisao();
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo");

    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    leituras.push({ tipo: "revisao", revisao: 7 });
    await store.getState().verificarRevisao();
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("naoGravada");
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
  });

  it("duas criações com o MESMO título, só a segunda gravada (com o id que a primeira previu): a primeira não toma a Tarefa da segunda", async () => {
    const soltar = segurarGravacoes();
    transporte.hidratarMock.mockResolvedValue(lido(structuredClone(state), 7));
    const primeira = store.getState().runConfirmado(criarTarefa(TITULO));
    const segunda = store.getState().runConfirmado(criarTarefa(TITULO));
    if (!primeira.local.ok) throw new Error("setup inválido");

    soltar[0]?.({ tipo: "incerta", erro: SEM_RESPOSTA });
    await vi.waitFor(() => expect(soltar).toHaveLength(2));
    // O servidor não tem a primeira: grava a segunda com o id que a cópia tinha previsto para a primeira.
    const daSegunda = respostaDeCriarTarefa(TITULO, 7);
    expect(daSegunda.tipo === "diferenca" && daSegunda.resultado.ok && (daSegunda.resultado.value as Task).id).toBe(primeira.local.value.id);
    soltar[1]?.(daSegunda);
    expect(await segunda.confirmado).toMatchObject({ ok: true, value: { id: primeira.local.value.id } });

    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    const comASegunda = structuredClone(store.getState().confirmado);
    transporte.hidratarMock.mockResolvedValue(lido(comASegunda, 8));
    await store.getState().tentarSincronizar();

    expect(store.getState().naoConfirmadas).toHaveLength(1);
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("naoGravada");
    expect(tarefasChamadas(store.getState().confirmado, TITULO)).toHaveLength(1);
    // Na tela, as duas: a confirmada e a que não foi gravada (com outro id).
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(2);
    expect(store.getState().naoConfirmadas[0]?.id).not.toBe(primeira.local.value.id);
  });

  it("a gravação da fila que cita o id da criação incerta NÃO sai (o servidor pode ter dado outro id) e resolve com o motivo", async () => {
    const soltar = segurarGravacoes();
    const criada = store.getState().runConfirmado(criarTarefa(TITULO));
    if (!criada.local.ok) throw new Error("setup inválido");
    const renomeada = store.getState().runConfirmado((d, m) => updateTask(d, m, criada.local.ok ? criada.local.value.id : "", { title: "Outro título" }));
    expect(store.getState().pendentes).toBe(2);

    soltar[0]?.({ tipo: "incerta", erro: SEM_RESPOSTA });
    const segundo = await renomeada.confirmado;

    expect(segundo.ok).toBe(false);
    if (segundo.ok) throw new Error("esperava recusa");
    // Revisão do fechamento: a frase não flexiona pelo título (o Tipo pode ser masculino).
    expect(segundo.error).toMatch(/ainda não se sabe se o servidor gravou a criação/);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
    // A renomeação sai antes da releitura logo depois da falha; a criação entra no retrato quando ela volta (aqui, sem resposta).
    await vi.waitFor(() => expect(store.getState().naoConfirmadas).toHaveLength(1));
    expect(store.getState().naoConfirmadas[0]?.situacao).toBe("semResposta");
  });

  it("a releitura que vem no meio do envio de OUTRA gravação (D-06) não refaz a tela por cima dela: a conferência espera o envio terminar", async () => {
    const soltar = segurarGravacoes();
    const NOME = "Lista do meio do envio";
    const tarefa = store.getState().runConfirmado(criarTarefa(TITULO));
    // A releitura logo depois da incerta falha (o padrão do transporte falso): ela fica "semResposta".
    soltar[0]?.({ tipo: "incerta", erro: SEM_RESPOSTA });
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("semResposta"));

    const lista = store.getState().runConfirmado((d, m) => createList(d, m, { name: NOME, parentType: "space", parentId: ESPACO }));
    await vi.waitFor(() => expect(soltar).toHaveLength(2));
    // O servidor tem as duas: a Tarefa (que gravou sem responder) e a Lista, numa revisão que não encaixa (D-06).
    const servidor = gravadaNoServidor(TITULO);
    const daLista = createList(servidor.estado, DONO, { name: NOME, parentType: "space", parentId: ESPACO });
    if (!daLista.ok) throw new Error(`setup inválido: ${daLista.error}`);
    transporte.hidratarMock.mockResolvedValueOnce(lido(servidor.estado, 9));
    soltar[1]?.({
      tipo: "diferenca",
      resultado: daLista,
      diferenca: { gravados: [{ colecao: "lists", id: daLista.value.id, dados: daLista.value, ordem: 9_999 }], removidos: [] },
      revisao: 9,
      revisaoAnterior: 8,
    });

    // Refeita por cima do estado que já a tinha, a Lista seria recusada ("Já existe…") e a promessa dela, falsa.
    expect(await lista.confirmado).toMatchObject({ ok: true, value: { name: NOME } });
    expect(await tarefa.confirmado).toMatchObject({ ok: true, value: { id: servidor.tarefa.id } });
    expect(listasChamadas(store.getState().data, NOME)).toHaveLength(1);
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
  });

  it("o caso da auditoria: a 06 fica sem resposta, a 07 confirma por D-06 e a releitura traz as duas; nenhum estado publicado mostra a 06 duas vezes", async () => {
    const soltar = segurarGravacoes();
    const seis = store.getState().runConfirmado(criarTarefa("Tarefa 06"));
    const sete = store.getState().runConfirmado(criarTarefa("Tarefa 07"));
    let maximo = 0;
    const parar = store.subscribe((estado) => {
      maximo = Math.max(maximo, tarefasChamadas(estado.data, "Tarefa 06").length);
    });

    soltar[0]?.({ tipo: "incerta", erro: SEM_RESPOSTA });
    await vi.waitFor(() => expect(soltar).toHaveLength(2));
    // O servidor gravou as duas (a 06 sem conseguir responder): a resposta da 07 não encaixa na revisão desta tela.
    const servidor = gravadaNoServidor("Tarefa 06");
    const daSete = createTask(servidor.estado, DONO, { listId: LISTA, title: "Tarefa 07" });
    if (!daSete.ok) throw new Error(`setup inválido: ${daSete.error}`);
    transporte.hidratarMock.mockResolvedValueOnce(lido(servidor.estado, 9));
    soltar[1]?.({
      tipo: "diferenca",
      resultado: daSete,
      diferenca: { gravados: [{ colecao: "tasks", id: daSete.value.id, dados: daSete.value, ordem: 9_999 }], removidos: [] },
      revisao: 9,
      revisaoAnterior: 8,
    });

    expect(await sete.confirmado).toMatchObject({ ok: true, value: { id: daSete.value.id } });
    expect(await seis.confirmado).toMatchObject({ ok: true, value: { id: servidor.tarefa.id } });
    parar();
    expect(maximo).toBe(1);
    expect(tarefasChamadas(store.getState().data, "Tarefa 06")).toHaveLength(1);
    expect(tarefasChamadas(store.getState().data, "Tarefa 07")).toHaveLength(1);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(2);
  });

  it("a RECUSA continua D-14: a criação que o servidor recusou sai da tela, o erro vem com a marca 'recusa' e nada fica não confirmado", async () => {
    transporte.gravarMock.mockResolvedValueOnce({
      tipo: "diferenca",
      resultado: { ok: false, error: "Limite de Tarefas por Lista atingido." },
      diferenca: DIFERENCA_VAZIA,
      revisao: 7,
      revisaoAnterior: 7,
    });

    const r = await store.getState().runConfirmado(criarTarefa(TITULO)).confirmado;

    expect(r).toEqual({ ok: false, error: "Limite de Tarefas por Lista atingido." });
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(0);
    expect(store.getState().data).toBe(store.getState().confirmado);
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(store.getState().lastResult).toMatchObject({ ok: false, doServidor: "recusa" });
    expect(transporte.hidratarMock).not.toHaveBeenCalled();
  });

  it("a falha DEFINITIVA (a sessão, um 4xx, um 500: nada foi gravado) também continua D-14, sem conferência", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });

    const r = await store.getState().runConfirmado(criarTarefa(TITULO)).confirmado;

    expect(r).toEqual({ ok: false, error: "Sua sessão expirou. Entre de novo." });
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(0);
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(store.getState().lastResult).toMatchObject({ ok: false, doServidor: "falha" });
    expect(transporte.hidratarMock).not.toHaveBeenCalled();
  });

  /* ── Revisão do fechamento ─────────────────────────────────────────────────────────────────────────────── */

  it("a releitura logo depois da falha vem SEM a Tarefa e com OUTRO registro no id previsto: a tela é refeita por cima do servidor, e a linha incerta continua não confirmada, com outro id", async () => {
    // O servidor não tem a Tarefa 06, e outra pessoa gravou no meio uma conta que ficou com o id que a cópia previu para ela.
    const servidor = structuredClone(state);
    syncIdSequence(servidor);
    const daOutra = createTask(servidor, "mem_maryane", { listId: CP.listId, title: "Conta de outra pessoa" });
    if (!daOutra.ok) throw new Error(`setup inválido: ${daOutra.error}`);
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    transporte.hidratarMock.mockResolvedValueOnce(lido(servidor, 8));

    const { local } = store.getState().runConfirmado(criarTarefa(TITULO));
    if (!local.ok) throw new Error(`setup inválido: ${local.error}`);
    expect(local.value.id).toBe(daOutra.value.id);
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("conferindo"));

    const { data, confirmado, naoConfirmadas } = store.getState();
    // O que a outra pessoa gravou aparece na tela (o `data` não ficou calculado sobre o `confirmado` velho).
    expect(data.tasks.find((t) => t.id === daOutra.value.id)?.title).toBe("Conta de outra pessoa");
    // A Tarefa 06 segue na tela, uma vez só, com OUTRO id, e esse id não é confirmado: nada abre nem grava nele (D-15).
    const [seis, ...outras] = tarefasChamadas(data, TITULO);
    expect(outras).toHaveLength(0);
    expect(seis?.id).not.toBe(daOutra.value.id);
    expect(naoConfirmadas[0]?.id).toBe(seis?.id);
    const pendentes = idsNaoConfirmados(data, confirmado);
    expect(pendentes.has(seis?.id ?? "")).toBe(true);
    expect(pendentes.has(daOutra.value.id)).toBe(false);
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
  });

  it("durante a releitura logo depois da falha a criação segue «Salvando…» (fora do retrato, em `pendentes`); a releitura que a acha a confirma sem que nenhum estado publicado a mostre como não confirmada", async () => {
    const servidor = gravadaNoServidor(TITULO);
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    let soltarReleitura: (lida: Awaited<ReturnType<Transporte["hidratar"]>>) => void = () => undefined;
    transporte.hidratarMock.mockImplementationOnce(
      () =>
        new Promise((resolver) => {
          soltarReleitura = resolver;
        }),
    );
    let apareceu = false;
    const parar = store.subscribe((estado) => {
      if (estado.naoConfirmadas.length > 0) apareceu = true;
    });

    const { confirmado } = store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(transporte.hidratarMock).toHaveBeenCalledTimes(1));
    // A releitura está a caminho: a criação ainda espera o servidor (o aviso ao fechar a aba continua valendo).
    expect(store.getState().naoConfirmadas).toEqual([]);
    expect(store.getState().pendentes).toBe(1);
    expect(tarefasChamadas(store.getState().data, TITULO)).toHaveLength(1);

    soltarReleitura(lido(servidor.estado, 8));
    expect(await confirmado).toMatchObject({ ok: true, value: { id: servidor.tarefa.id } });
    parar();
    expect(apareceu).toBe(false);
    expect(store.getState().pendentes).toBe(0);
    expect(store.getState().lastResult?.ok).toBe(true);
  });

  it("a tentativa à mão cuja releitura não vem guarda a hora: a conferência na «semResposta» e o «Tentar de novo» na «naoGravada» (que não sai); a situação que muda apaga a hora", async () => {
    transporte.gravarMock.mockResolvedValueOnce({ tipo: "incerta", erro: SEM_RESPOSTA });
    // A releitura logo depois falha (o padrão do transporte falso).
    store.getState().runConfirmado(criarTarefa(TITULO));
    await vi.waitFor(() => expect(store.getState().naoConfirmadas[0]?.situacao).toBe("semResposta"));
    expect(store.getState().naoConfirmadas[0]?.tentativaSemRespostaEm).toBeUndefined();

    // "Conferir agora" (a mesma releitura da faixa) também fica sem resposta: a criação guarda a hora dela.
    vi.setSystemTime(T0 + 20_000);
    expect(await store.getState().tentarSincronizar()).toBe(false);
    expect(store.getState().naoConfirmadas[0]).toMatchObject({ situacao: "semResposta", tentativaSemRespostaEm: T0 + 20_000 });

    // O servidor volta sem ela, dentro da janela: outra situação, e a hora de antes sai.
    transporte.hidratarMock.mockResolvedValue(lido(structuredClone(state), 7));
    vi.setSystemTime(T0 + 30_000);
    expect(await store.getState().tentarSincronizar()).toBe(true);
    expect(store.getState().naoConfirmadas[0]).toMatchObject({ situacao: "conferindo", tentativaSemRespostaEm: undefined });
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    await store.getState().tentarSincronizar();
    const chave = store.getState().naoConfirmadas[0]?.chave ?? "";
    expect(store.getState().naoConfirmadas[0]).toMatchObject({ situacao: "naoGravada", tentativaSemRespostaEm: undefined });

    // "Tentar de novo" cuja releitura não vem: nada sai, e a hora desta tentativa vai ao retrato.
    transporte.hidratarMock.mockResolvedValue({ tipo: "falha", erro: "Sem conexão com o servidor." });
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 60_000);
    expect(await store.getState().tentarNaoConfirmadaDeNovo(chave)).toBe(false);
    expect(store.getState().naoConfirmadas[0]).toMatchObject({
      situacao: "naoGravada",
      reenviando: false,
      tentativaSemRespostaEm: T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 60_000,
    });
    expect(transporte.gravarMock).toHaveBeenCalledTimes(1);
  });
});

/* ── Fechamento · Frente A (resto do U-005): o 403 e o token atrasado não são queda do servidor ─────────── */

describe("Fechamento · Frente A — a leitura de fundo que recebe 403, ou fica sem o token a tempo, não conta como queda", () => {
  function comLeituras(leituras: LeituraDaRevisao[], hidratar: Transporte["hidratar"] = transporte.hidratar) {
    const comPergunta: Transporte = { gravar: transporte.gravar, hidratar, lerRevisao: async () => leituras.shift() ?? { tipo: "falha" } };
    return criarStore({ sessao: { memberId: "mem_maryane" }, estadoInicial: { data: state, revisao: 7, ordens }, transporte: comPergunta });
  }

  it("o 403 liga `semAcesso` com a frase da api, sem contar falha; a leitura boa desliga, e a que falha por outro motivo conta e desliga", async () => {
    const s = comLeituras([
      { tipo: "semAcesso", motivo: "Seu acesso foi suspenso." },
      { tipo: "semAcesso", motivo: "Seu acesso foi suspenso." },
      { tipo: "revisao", revisao: 7 },
      { tipo: "semAcesso", motivo: "Sua participação neste Espaço de Trabalho foi encerrada." },
      { tipo: "falha" },
    ]);
    for (let vez = 0; vez < 2; vez += 1) {
      expect(await s.getState().verificarRevisao()).toBe(false);
      expect(s.getState().semAcesso).toBe("Seu acesso foi suspenso.");
      expect(s.getState().falhasDeLeitura).toBe(0);
    }
    await s.getState().verificarRevisao();
    expect(s.getState().semAcesso).toBeNull();
    await s.getState().verificarRevisao();
    expect(s.getState().semAcesso).toBe("Sua participação neste Espaço de Trabalho foi encerrada.");
    await s.getState().verificarRevisao();
    expect(s.getState().semAcesso).toBeNull();
    expect(s.getState().falhasDeLeitura).toBe(1);
  });

  it("o token que não chega a tempo liga `sessaoLenta`, sem contar falha, e publica a hora da última leitura boa de verdade", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-11-25T12:00:00.000Z"));
      const s = comLeituras([{ tipo: "revisao", revisao: 7 }, { tipo: "sessaoLenta" }, { tipo: "semSessao" }, { tipo: "revisao", revisao: 7 }]);
      const carga = s.getState().ultimaLeituraBoaEm;
      vi.setSystemTime(new Date("2026-11-25T12:30:00.000Z"));
      await s.getState().verificarRevisao();
      // Com tudo em dia a hora não é regravada (nenhum aviso aos assinantes a cada 5 s)...
      expect(s.getState().ultimaLeituraBoaEm).toBe(carga);
      vi.setSystemTime(new Date("2026-11-25T12:31:00.000Z"));
      await s.getState().verificarRevisao();
      expect(s.getState().sessaoLenta).toBe(true);
      expect(s.getState().falhasDeLeitura).toBe(0);
      // ...mas a faixa da sessão lenta mostra a da última boa (12:30), não a da carga.
      expect(s.getState().ultimaLeituraBoaEm).toBe(new Date("2026-11-25T12:30:00.000Z").getTime());
      // Cada leitura deixa ligado só o motivo dela.
      await s.getState().verificarRevisao();
      expect(s.getState().sessaoLenta).toBe(false);
      expect(s.getState().sessaoExpirada).toBe(true);
      await s.getState().verificarRevisao();
      expect(s.getState().sessaoExpirada).toBe(false);
      expect(s.getState().sessaoLenta).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a re-hidratação com 403 ou sem o token a tempo: `tentarSincronizar` dá false e liga o motivo certo, sem contar falha", async () => {
    transporte.hidratarMock.mockResolvedValueOnce({ tipo: "falha", erro: "Seu acesso foi suspenso.", semAcesso: true });
    const s = comLeituras([]);
    expect(await s.getState().tentarSincronizar()).toBe(false);
    expect(s.getState().semAcesso).toBe("Seu acesso foi suspenso.");
    expect(s.getState().falhasDeLeitura).toBe(0);
    expect(s.getState().lastResult).toBeNull();

    transporte.hidratarMock.mockResolvedValueOnce({ tipo: "falha", erro: "A sessão demorou demais para responder. Tente de novo.", sessaoLenta: true });
    expect(await s.getState().tentarSincronizar()).toBe(false);
    expect(s.getState().semAcesso).toBeNull();
    expect(s.getState().sessaoLenta).toBe(true);
    expect(s.getState().falhasDeLeitura).toBe(0);

    transporte.hidratarMock.mockResolvedValueOnce({ data: state, revisao: 8, ordens, memberId: "mem_maryane" });
    expect(await s.getState().tentarSincronizar()).toBe(true);
    expect(s.getState().sessaoLenta).toBe(false);
  });
});

describe("deveAvisarAoSair — fechar a aba com gravação pendente pede confirmação (T-12-20)", () => {
  it("sem gravação pendente, a aba fecha sem perguntar", () => {
    expect(deveAvisarAoSair(0)).toBe(false);
  });

  it("com uma ou mais gravações pendentes, pergunta", () => {
    expect(deveAvisarAoSair(1)).toBe(true);
    expect(deveAvisarAoSair(3)).toBe(true);
  });
});

describe("o corpo do Documento fora do confirmado e dos pendentes (D-19-03, Pitfall 3 e 4)", () => {
  const ATOR = "mem_thiago";
  const ESPACO = "spc_com";

  function umDocNoEstado() {
    const base = buildSeed();
    const criado = createDoc(base, ATOR, { title: "Ata", parentType: "space", parentId: ESPACO });
    if (!criado.ok) throw new Error(criado.error);
    return { base, doc: criado.value };
  }

  it("idsNaoConfirmados: o corpo só existente na cópia otimista não faz o Documento virar pendente", () => {
    const { base, doc } = umDocNoEstado();
    const confirmado = structuredClone(base);
    const data = structuredClone(base);
    data.corposDeDoc.push({ id: doc.id, text: "texto digitado" });

    expect(idsNaoConfirmados(data, confirmado).has(doc.id)).toBe(false);
  });

  it("idsNaoConfirmados: um Documento NOVO em `docs` que o confirmado não tem continua pendente", () => {
    const { base, doc } = umDocNoEstado();
    const confirmado = structuredClone(base);
    confirmado.docs = [];
    const data = structuredClone(base);
    data.corposDeDoc.push({ id: doc.id, text: "texto" });

    expect(idsNaoConfirmados(data, confirmado).has(doc.id)).toBe(true);
  });

  it.each([{ fatiado: false }, { fatiado: true }])(
    "salvar o corpo (fatiado=$fatiado): sem \"Salvando…\" fantasma e o `confirmado.corposDeDoc` fica vazio depois da resposta que trazia o corpo",
    async ({ fatiado }) => {
      const { base, doc } = umDocNoEstado();
      const armazem = criarStore({
        sessao: { memberId: ATOR },
        estadoInicial: { data: base, revisao: 7, ordens: ordensDeTodasAsColecoes(base), ...(fatiado ? { fatiado: true } : {}) },
        transporte,
      });
      let soltar: (r: RespostaDeGravacao) => void = () => undefined;
      transporte.gravarMock.mockImplementationOnce(
        () => new Promise<RespostaDeGravacao>((resolver) => { soltar = resolver; }),
      );

      const { local, confirmado } = armazem.getState().runConfirmado((d, m) => updateDoc(d, m, doc.id, { body: "texto novo", baseUpdatedAt: doc.updatedAt }));
      expect(local.ok).toBe(true);
      // Em voo: a cópia otimista tem o corpo, o confirmado não, e a tela NÃO trata o Documento como não confirmado.
      expect(armazem.getState().data.corposDeDoc.find((c) => c.id === doc.id)?.text).toBe("texto novo");
      expect(idsNaoConfirmados(armazem.getState().data, armazem.getState().confirmado).has(doc.id)).toBe(false);

      const doServidor = { ...doc, updatedAt: new Date(Date.parse(doc.updatedAt) + 1000).toISOString() };
      soltar({
        tipo: "diferenca",
        resultado: { ok: true, value: doServidor },
        diferenca: {
          gravados: [
            { colecao: "docs", id: doc.id, dados: doServidor, ordem: 0 },
            { colecao: "corposDeDoc", id: doc.id, dados: { id: doc.id, text: "texto novo" }, ordem: 0 },
          ],
          removidos: [],
        },
        revisao: 8,
        revisaoAnterior: 7,
      });
      const resposta = await confirmado;

      expect(resposta.ok).toBe(true);
      expect(armazem.getState().confirmado.corposDeDoc).toEqual([]);
      expect(armazem.getState().data.corposDeDoc).toEqual([]);
      // O registro do Doc entrou: a versão nova é a do servidor.
      expect(armazem.getState().confirmado.docs.find((d) => d.id === doc.id)?.updatedAt).toBe(doServidor.updatedAt);
      expect(armazem.getState().revisaoDoServidor).toBe(8);
    },
  );
});
