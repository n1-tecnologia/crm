/**
 * `GET /estado/estrutura` e `GET /listas/:listId/tarefas` (Fase 18, 18-09, D-18-01/D-18-07 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`): a estrutura leva o `DataState` ativo SEM Tarefas (só as compartilhadas com o
 * Membro) e sem Atividade de Tarefa; a rota da Lista leva as Tarefas dela. Para cada um dos sete perfis, a união das
 * Tarefas da estrutura, das Listas e de `GET /estado/inativos?parte=tudo` é exatamente o que `visibilidadePara` entrega,
 * cada uma como `recortarRegistro` daria. Roda com o cache desligado e ligado: o corpo não pode depender dele.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COLECOES, type DataState, type Id, type Member } from "@n1/dominio";
import { isTerminalCategory, memberReachesContainer, statusCategory } from "@n1/dominio/derive";
import { recortarRegistro, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { semInativos, tarefasCompartilhadasCom } from "@n1/dominio/fatias-do-estado";
import { archiveContainer, CP, maiorIdDe } from "@n1/dominio/operations";
import { setTaskFieldValue } from "@n1/dominio/operations/tasks";
import { buildApp } from "../app";
import { opcoesDoLogger } from "../observabilidade/log";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import {
  limparEspacoDeVazamento,
  montarEspacoDeVazamento,
  semearEspacoDeVazamento,
  TOKENS_DE_VAZAMENTO,
  type EspacoDeVazamento,
} from "../testes/espaco-de-vazamento";

type Perfil = "proprietario" | "administrador" | "a" | "b" | "convidado" | "concedido" | "nomeado";
const PERFIS: readonly Perfil[] = ["proprietario", "administrador", "a", "b", "convidado", "concedido", "nomeado"];
/** Os dois perfis extras nascem aqui (não entram em `TOKENS_DE_VAZAMENTO`, que outros suítes iteram). */
const TOKENS: Record<Perfil, string> = { ...TOKENS_DE_VAZAMENTO, concedido: "token-concedido", nomeado: "token-nomeado" };

type Ordens = Record<string, Record<string, number>>;
type Registro = { id: Id; objectType?: string; [chave: string]: unknown };
interface CorpoDaEstrutura {
  data: Record<string, Registro[] | unknown>;
  revisao: number;
  ordens: Ordens;
  sequencia: number;
  sessao: { memberId: string };
  fatiado: boolean;
}
interface CorpoDaFatia {
  ok: true;
  revisao: number;
  sequencia: number;
  fatia: { colecoes: { tasks?: Registro[]; activity?: Registro[] }; ordens: Ordens };
}

const ids = (registros: ReadonlyArray<{ readonly id: Id }> | undefined): Id[] => (registros ?? []).map((r) => r.id).sort();
const lista = (colecao: unknown): Registro[] => (Array.isArray(colecao) ? (colecao as Registro[]) : []);

describeComBanco("GET /estado/estrutura e GET /listas/:listId/tarefas — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  const extras = {} as { concedido: Member; nomeado: Member };
  let tarefaDaConcessao: Id;
  let tarefaDoCampo: Id;
  let listaOcultaParaB: Id;

  const membro = (perfil: Perfil): Member => (perfil === "concedido" || perfil === "nomeado" ? extras[perfil] : espaco.membros[perfil]);

  function appDoTeste(logger?: ReturnType<typeof opcoesDoLogger>) {
    const usuarios = new Map<string, string | undefined>([
      ...PERFIS.map((p): [string, string | undefined] => [TOKENS[p], membro(p).userId]),
      [TOKENS_DE_VAZAMENTO.suspenso, espaco.membros.suspenso.userId],
    ]);
    return buildApp({
      logger: logger ?? false,
      workspaceId: espaco.workspaceId,
      verificarToken: async (token) => {
        const sub = usuarios.get(token);
        return sub ? { sub } : null;
      },
      resolverMembro: async (_workspaceId, userId) => espaco.estado.members.find((m) => m.userId === userId),
    });
  }
  let app: ReturnType<typeof appDoTeste>;

  const pedir = (url: string, token?: string) =>
    app.inject({ method: "GET", url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) });
  const estruturaDe = async (perfil: Perfil) => {
    const r = await pedir("/estado/estrutura", TOKENS[perfil]);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDaEstrutura;
  };
  const listaDe = async (perfil: Perfil, listId: Id) => {
    const r = await pedir(`/listas/${listId}/tarefas`, TOKENS[perfil]);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDaFatia;
  };
  const inativosDe = async (perfil: Perfil) => {
    const r = await pedir("/estado/inativos?parte=tudo", TOKENS[perfil]);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDaFatia;
  };
  /** A referência: o que a regra de acesso entrega ao Membro, e o que sobra dela sem os inativos. */
  const esperadoDe = (perfil: Perfil) => {
    const visivel = visibilidadePara(espaco.estado, membro(perfil).id).estado;
    return { visivel, ativo: semInativos(visivel).estado };
  };

  /** Um Membro de Papel base `membro` que não alcança a Tarefa escolhida (a Lista dela fica fora do alcance). */
  const novoMembro = (base: Member, rotulo: string): Member => ({
    ...structuredClone(base),
    id: `mem_estrutura_${rotulo}`,
    userId: `usr_estrutura_${rotulo}`,
    displayName: `Membro ${rotulo}`,
    userMemory: { enabled: true, items: [] },
  });

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("estrutura");
    const e: DataState = espaco.estado;
    const dono = espaco.membros.proprietario.id;
    const confere = (resultado: { ok: boolean }, o: string) => {
      if (!resultado.ok) throw new Error(`o seed do teste não conseguiu ${o}`);
    };
    // Pasta arquivada com Lista ATIVA dentro: Lista visível e inativa (as Tarefas dela saem pelos inativos).
    confere(archiveContainer(e, dono, "folder", "fld_propostas"), "arquivar fld_propostas");

    // Concessão direta numa Tarefa de Lista que o Membro não alcança.
    extras.concedido = novoMembro(espaco.membros.a, "concedido");
    extras.nomeado = novoMembro(espaco.membros.a, "nomeado");
    e.members.push(extras.concedido, extras.nomeado);
    const abertaFora = (m: Member) =>
      e.tasks.filter(
        (t) => t.lifecycle === "ativo" && t.parentTaskId === undefined && !isTerminalCategory(statusCategory(e, t)) && !memberReachesContainer(e, m.id, "list", t.listId),
      );
    const daConcessao = abertaFora(extras.concedido).find((t) => t.listId !== CP.listId) ?? abertaFora(extras.concedido)[0];
    if (!daConcessao) throw new Error("o seed precisa de uma Tarefa aberta numa Lista que o Membro extra não alcança");
    tarefaDaConcessao = daConcessao.id;
    e.grants.push({
      id: "gr_estrutura_concessao",
      workspaceId: e.workspace.id,
      subjectKind: "member",
      subjectId: extras.concedido.id,
      action: "ver",
      resourceType: "task",
      resourceId: daConcessao.id,
      scope: "subarvore",
      origin: "concessaoDireta",
      grantedBy: dono,
      grantedAt: new Date().toISOString(),
    });

    // Nomeado só por Campo `person` (a Lista de Contas a pagar declara o Campo em `sharedWithDefinitionIds`).
    const doCampo = e.tasks.find(
      (t) => t.listId === CP.listId && t.lifecycle === "ativo" && t.parentTaskId === undefined && !isTerminalCategory(statusCategory(e, t)) && t.id !== daConcessao.id,
    );
    if (!doCampo) throw new Error("o seed precisa de uma conta a pagar aberta");
    confere(setTaskFieldValue(e, dono, doCampo.id, CP.fields.pessoa, extras.nomeado.id), "nomear o Membro no Campo Pessoa");
    tarefaDoCampo = doCampo.id;

    const visivelParaB = new Set(visibilidadePara(e, espaco.membros.b.id).estado.lists.map((l) => l.id));
    const oculta = e.lists.find((l) => !visivelParaB.has(l.id));
    if (!oculta) throw new Error("o seed precisa de uma Lista que B não alcança");
    listaOcultaParaB = oculta.id;

    await semearEspacoDeVazamento(espaco);
    app = appDoTeste();
  });

  afterAll(async () => {
    await app.close();
    await limparEspacoDeVazamento(espaco);
    vi.unstubAllEnvs();
  });

  for (const modo of ["off", "on"] as const) {
    describe(`com o cache ${modo === "on" ? "ligado" : "desligado"}`, () => {
      beforeEach(() => {
        vi.stubEnv("CACHE_DO_ESPACO", modo);
        if (modo === "on") vi.stubEnv("CACHE_DO_ESPACO_CONGELAR", "1");
        cacheDoEspaco().invalidar(espaco.workspaceId);
      });

      it("o seed do teste tem o que a paridade precisa: concessão direta e Campo Pessoa dão Tarefa fora do alcance da Lista", () => {
        const concedido = esperadoDe("concedido").visivel;
        expect(concedido.tasks.some((t) => t.id === tarefaDaConcessao)).toBe(true);
        expect(memberReachesContainer(espaco.estado, extras.concedido.id, "list", espaco.estado.tasks.find((t) => t.id === tarefaDaConcessao)!.listId)).toBe(false);
        const nomeado = esperadoDe("nomeado").visivel;
        expect(nomeado.tasks.some((t) => t.id === tarefaDoCampo)).toBe(true);
        expect(memberReachesContainer(espaco.estado, extras.nomeado.id, "list", CP.listId)).toBe(false);
        // e elas chegam à estrutura como "compartilhadas"
        expect(ids(tarefasCompartilhadasCom(esperadoDe("concedido").ativo, extras.concedido.id))).toContain(tarefaDaConcessao);
        expect(ids(tarefasCompartilhadasCom(esperadoDe("nomeado").ativo, extras.nomeado.id))).toContain(tarefaDoCampo);
      });

      for (const perfil of PERFIS) {
        it(`${perfil}: a estrutura não leva Tarefa (além das compartilhadas) nem Atividade de Tarefa, e o resto é o estado ativo`, async () => {
          const corpo = await estruturaDe(perfil);
          const { ativo } = esperadoDe(perfil);
          // as mesmas chaves de `GET /estado`, mais `fatiado`
          expect(Object.keys(corpo)).toEqual(["data", "revisao", "ordens", "sequencia", "sessao", "fatiado"]);
          expect(corpo.fatiado).toBe(true);
          expect(corpo.sessao).toEqual({ memberId: membro(perfil).id });
          expect(corpo.sequencia).toBe(maiorIdDe(espaco.estado));
          // toda coleção do estado continua presente, como lista
          for (const colecao of COLECOES) expect(Array.isArray(corpo.data[colecao]), colecao).toBe(true);
          // só as compartilhadas
          expect(ids(lista(corpo.data.tasks))).toEqual(ids(tarefasCompartilhadasCom(ativo, membro(perfil).id)));
          for (const a of lista(corpo.data.activity)) expect(a.objectType, `Atividade ${a.id}`).not.toBe("task");
          expect(ids(lista(corpo.data.activity))).toEqual(ids(ativo.activity.filter((a) => a.objectType !== "task")));
          // todas as outras coleções: exatamente o ativo do Membro (Aprovação e Execução de Tarefa oculta ficam de fora)
          for (const colecao of COLECOES) {
            if (colecao === "tasks" || colecao === "activity") continue;
            expect(ids(lista(corpo.data[colecao])), colecao).toEqual(ids(ativo[colecao] as ReadonlyArray<{ id: Id }>));
          }
          // `ordens` só traz id de registro que veio, e só de coleção que veio
          for (const [colecao, porId] of Object.entries(corpo.ordens)) {
            const presentes = new Set(ids(lista(corpo.data[colecao])));
            for (const id of Object.keys(porId)) expect(presentes.has(id), `ordens.${colecao} ${id}`).toBe(true);
          }
        });

        it(`${perfil}: a união da estrutura, das Listas e dos inativos é exatamente o que visibilidadePara entrega, cada Tarefa como recortarRegistro daria`, async () => {
          const { visivel } = esperadoDe(perfil);
          const estrutura = await estruturaDe(perfil);
          const ocorrencias = new Map<Id, Registro[]>();
          const somar = (tarefas: Registro[]) => {
            for (const t of tarefas) ocorrencias.set(t.id, [...(ocorrencias.get(t.id) ?? []), t]);
          };
          somar(lista(estrutura.data.tasks));
          for (const l of lista(estrutura.data.lists)) {
            const corpo = await listaDe(perfil, l.id);
            expect(corpo.ok).toBe(true);
            expect(corpo.revisao).toBe(estrutura.revisao);
            expect(corpo.sequencia).toBe(estrutura.sequencia);
            somar(corpo.fatia.colecoes.tasks ?? []);
            // as ordens da fatia só trazem ids da fatia
            const daFatia = new Set(ids(corpo.fatia.colecoes.tasks));
            for (const id of Object.keys(corpo.fatia.ordens.tasks ?? {})) expect(daFatia.has(id), `ordens da Lista ${l.id} ${id}`).toBe(true);
          }
          somar((await inativosDe(perfil)).fatia.colecoes.tasks ?? []);

          expect([...ocorrencias.keys()].sort()).toEqual(ids(visivel.tasks));
          for (const [id, copias] of ocorrencias) {
            const original = espaco.estado.tasks.find((t) => t.id === id)!;
            const recortada = recortarRegistro("tasks", original, espaco.estado, membro(perfil).id);
            for (const copia of copias) expect(copia, `Tarefa ${id}`).toEqual(JSON.parse(JSON.stringify(recortada)));
          }
          // o segredo do link público só chega a quem administra a Lista
          for (const [id, copias] of ocorrencias) {
            const original = espaco.estado.tasks.find((t) => t.id === id)!;
            if (original.publicShare === undefined) continue;
            const esperadoSecret = recortarRegistro("tasks", original, espaco.estado, membro(perfil).id).publicShare?.secret;
            for (const copia of copias) expect((copia.publicShare as { secret: string }).secret, `segredo de ${id}`).toBe(esperadoSecret);
          }
        });
      }

      it("o Proprietário recebe o segredo do link público na fatia da Lista; B recebe vazio", async () => {
        const alvo = espaco.estado.tasks.find((t) => t.id === espaco.segredos.tarefaComLink)!;
        const doDono = (await listaDe("proprietario", alvo.listId)).fatia.colecoes.tasks!.find((t) => t.id === alvo.id)!;
        const deB = (await listaDe("b", alvo.listId)).fatia.colecoes.tasks!.find((t) => t.id === alvo.id)!;
        expect((doDono.publicShare as { secret: string }).secret).toBe(espaco.segredos.link);
        expect((deB.publicShare as { secret: string }).secret).toBe("");
        expect(JSON.stringify(deB)).not.toContain(espaco.segredos.link);
      });

      it("Lista oculta para B e Lista que não existe respondem 404 com o mesmo corpo (sem oráculo de existência)", async () => {
        const oculta = await pedir(`/listas/${listaOcultaParaB}/tarefas`, TOKENS.b);
        const inexistente = await pedir("/listas/lst_nao_existe/tarefas", TOKENS.b);
        expect(oculta.statusCode).toBe(404);
        expect(inexistente.statusCode).toBe(404);
        expect(JSON.stringify(oculta.json())).toBe(JSON.stringify(inexistente.json()));
        expect(oculta.json()).toEqual({ ok: false, error: "Lista não encontrada.", codigo: "NAO_ENCONTRADO" });
        const dono = await pedir(`/listas/${listaOcultaParaB}/tarefas`, TOKENS.proprietario);
        expect(dono.statusCode).toBe(200);
      });

      it("Lista visível e inativa responde 200, com a fatia sem Tarefas ativas", async () => {
        // lst_propostas está ativa, mas dentro de Pasta arquivada: o Proprietário a vê e nenhuma Tarefa dela é ativa.
        const corpo = await listaDe("proprietario", "lst_propostas");
        expect(corpo.fatia.colecoes.tasks ?? []).toEqual([]);
        expect(corpo.fatia.colecoes.activity ?? []).toEqual([]);
        expect(espaco.estado.tasks.some((t) => t.listId === "lst_propostas")).toBe(true);
      });

      it("a Lista de uma Tarefa citada de fora (dependência, pai, raiz) leva a relacionada junto, e a Atividade é só `Status alterado`", async () => {
        const corpo = await listaDe("proprietario", CP.listId);
        for (const a of corpo.fatia.colecoes.activity ?? []) {
          expect(a.objectType).toBe("task");
          expect(a.action).toBe("Status alterado");
        }
        const daLista = new Set(ids((corpo.fatia.colecoes.tasks ?? []).filter((t) => t.listId === CP.listId)));
        expect(daLista.size).toBe(espaco.estado.tasks.filter((t) => t.listId === CP.listId && t.lifecycle === "ativo").length);
      });

      it("querystring estrita: chave desconhecida é 400 antes do serviço, e `listId` longo demais também", async () => {
        for (const url of ["/estado/estrutura?x=1", "/listas/lst_prospeccao/tarefas?x=1", `/listas/${"x".repeat(65)}/tarefas`]) {
          const r = await pedir(url, TOKENS.proprietario);
          expect(r.statusCode, url).toBe(400);
        }
      });

      it("sem token é 401, e o Membro suspenso é 403 (12.1.5 B)", async () => {
        for (const url of ["/estado/estrutura", "/listas/lst_prospeccao/tarefas"]) {
          expect((await pedir(url)).statusCode, url).toBe(401);
          expect((await pedir(url, TOKENS_DE_VAZAMENTO.suspenso)).statusCode, url).toBe(403);
        }
      });
    });
  }

  describe("a linha \"leitura medida\" (D-18-13)", () => {
    const CHAVES = ["cache", "idasEVoltas", "sqlMs", "hidratarMs", "visibilidadeMs", "serializarMs", "bytes", "linhasLidas", "totalMs"];

    it("cada rota nova escreve UMA linha com a rota dela e as nove medidas", async () => {
      vi.stubEnv("CACHE_DO_ESPACO", "on");
      cacheDoEspaco().invalidar(espaco.workspaceId);
      const linhas: string[] = [];
      const comLog = appDoTeste(opcoesDoLogger({ LOG_LEVEL: "info" }, { write: (linha: string) => void linhas.push(linha) }));
      const lidas = () =>
        linhas
          .map((linha) => JSON.parse(linha) as { msg?: string; rota?: string; medicao?: Record<string, unknown> })
          .filter((l) => l.msg === "leitura medida");
      const headers = { authorization: `Bearer ${TOKENS.proprietario}` };
      const estrutura = await comLog.inject({ method: "GET", url: "/estado/estrutura", headers });
      const daLista = await comLog.inject({ method: "GET", url: "/listas/lst_prospeccao/tarefas", headers });
      expect(estrutura.statusCode).toBe(200);
      expect(daLista.statusCode).toBe(200);
      const achadas = lidas();
      expect(achadas.map((a) => a.rota)).toEqual(["GET /estado/estrutura", "GET /listas/:listId/tarefas"]);
      for (const linha of achadas) expect(Object.keys(linha.medicao!).sort()).toEqual([...CHAVES].sort());
      expect(achadas[0]!.medicao!.bytes).toBe(Buffer.byteLength(estrutura.body));
      expect(achadas[1]!.medicao!.bytes).toBe(Buffer.byteLength(daLista.body));
      // a medição nunca vai ao corpo nem a cabeçalho
      expect(estrutura.body).not.toContain("medicao");
      expect(Object.keys(estrutura.headers).join(",")).not.toMatch(/medic|server-timing/i);
      await comLog.close();
    });
  });
});
