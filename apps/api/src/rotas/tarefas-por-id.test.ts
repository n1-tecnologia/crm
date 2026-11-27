/**
 * `GET /tarefas/:taskId` e `POST /tarefas/por-ids` (Fase 18, 18-09, D-18-08 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`): abrir uma Tarefa por link chega sozinha, pelo id, com descendentes,
 * ancestrais, Atividade completa e relacionadas; a Tarefa oculta e a inexistente respondem o MESMO 404 (corpo idêntico,
 * T-18-26); a leitura por ids devolve só as visíveis e a resposta não muda com os ids que faltam (T-18-27). O segredo do
 * link público chega como `recortarRegistro` daria (T-18-28). Roda com o cache desligado e ligado.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id } from "@n1/dominio";
import { recortarRegistro, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { opcoesDoLogger } from "../observabilidade/log";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import {
  appDoEspaco,
  limparEspacoDeVazamento,
  montarEspacoDeVazamento,
  semearEspacoDeVazamento,
  TOKENS_DE_VAZAMENTO,
  type EspacoDeVazamento,
} from "../testes/espaco-de-vazamento";

type Registro = { id: Id; listId?: Id; objectType?: string; objectId?: Id; action?: string; publicShare?: { secret: string }; [chave: string]: unknown };
interface CorpoDaFatia {
  ok: true;
  revisao: number;
  sequencia: number;
  fatia: { colecoes: { tasks?: Registro[]; activity?: Registro[] }; ordens: Record<string, Record<string, number>> };
}

const ids = (registros: ReadonlyArray<{ readonly id: Id }> | undefined): Id[] => (registros ?? []).map((r) => r.id).sort();
const NAO_ENCONTRADA = { ok: false, error: "Tarefa não encontrada.", codigo: "NAO_ENCONTRADO" };

describeComBanco("GET /tarefas/:taskId e POST /tarefas/por-ids — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  /** Mãe → filha → neta numa Lista, com uma dependência da filha para uma Tarefa de OUTRA Lista. */
  let mae: Id;
  let filha: Id;
  let neta: Id;
  let deOutraLista: Id;
  let arquivada: Id;
  /** Tarefas que B não vê e uma que ele vê. */
  let ocultaParaB: Id;
  let tresVisiveis: Id[];

  const headers = (token: string) => ({ authorization: `Bearer ${token}` });
  const get = (url: string, token?: string) =>
    appDoEspaco(espaco).inject({ method: "GET", url, ...(token ? { headers: headers(token) } : {}) });
  const post = (url: string, payload: unknown, token?: string) =>
    appDoEspaco(espaco).inject({ method: "POST", url, payload: payload as object, ...(token ? { headers: headers(token) } : {}) });
  const tarefaDe = async (taskId: Id, token: string) => {
    const r = await get(`/tarefas/${taskId}`, token);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDaFatia;
  };
  const porIds = async (lista: readonly string[], token: string) => {
    const r = await post("/tarefas/por-ids", { ids: lista }, token);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r;
  };

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("por-id");
    const e = espaco.estado;
    const ativas = (listId: Id) => e.tasks.filter((t) => t.listId === listId && t.lifecycle === "ativo" && t.parentTaskId === undefined);
    const [a, b, c] = ativas("lst_prospeccao");
    const [d, f] = ativas("lst_indicadores");
    if (!a || !b || !c || !d || !f) throw new Error("o seed precisa de três Tarefas ativas em lst_prospeccao e duas em lst_indicadores");
    // mãe → filha → neta (rootTaskId = a mãe), e a filha depende de uma Tarefa de outra Lista.
    b.parentTaskId = a.id;
    b.rootTaskId = a.id;
    c.parentTaskId = b.id;
    c.rootTaskId = a.id;
    b.dependencies = [{ id: "dep_por_id", kind: "eBloqueadaPor", taskId: d.id }];
    mae = a.id;
    filha = b.id;
    neta = c.id;
    deOutraLista = d.id;
    f.lifecycle = "arquivado";
    arquivada = f.id;

    const visiveisParaB = new Set(visibilidadePara(e, espaco.membros.b.id).estado.tasks.map((t) => t.id));
    const oculta = e.tasks.find((t) => !visiveisParaB.has(t.id));
    if (!oculta) throw new Error("o seed precisa de uma Tarefa que B não vê");
    ocultaParaB = oculta.id;
    // três Tarefas sem parentesco nem dependência que o Proprietário (e B) veem
    tresVisiveis = e.tasks
      .filter((t) => visiveisParaB.has(t.id) && t.parentTaskId === undefined && t.rootTaskId === undefined && t.dependencies.length === 0 && t.lifecycle === "ativo")
      .slice(0, 3)
      .map((t) => t.id);
    if (tresVisiveis.length < 3) throw new Error("o seed precisa de três Tarefas simples visíveis para B");
    await semearEspacoDeVazamento(espaco);
  });

  afterAll(async () => {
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

      it("a Tarefa traz descendentes, ancestrais, relacionadas e a Atividade COMPLETA da Tarefa e das descendentes", async () => {
        const daMae = await tarefaDe(mae, TOKENS_DE_VAZAMENTO.proprietario);
        // a mãe leva a filha e a neta (descendentes) e a Tarefa de outra Lista que a filha cita
        expect(ids(daMae.fatia.colecoes.tasks)).toEqual([mae, filha, neta, deOutraLista].sort());
        const nucleo = new Set([mae, filha, neta]);
        const esperadas = espaco.estado.activity.filter((a) => a.objectType === "task" && nucleo.has(a.objectId)).map((a) => a.id).sort();
        expect(ids(daMae.fatia.colecoes.activity)).toEqual(esperadas);
        // a filha leva a mãe (ancestral), a neta (descendente) e a dependência
        const daFilha = await tarefaDe(filha, TOKENS_DE_VAZAMENTO.proprietario);
        expect(ids(daFilha.fatia.colecoes.tasks)).toEqual([mae, filha, neta, deOutraLista].sort());
        // a neta leva a cadeia até a raiz
        const daNeta = await tarefaDe(neta, TOKENS_DE_VAZAMENTO.proprietario);
        expect(ids(daNeta.fatia.colecoes.tasks)).toEqual(expect.arrayContaining([mae, filha, neta]));
        // as ordens só trazem ids da fatia
        const presentes = new Set(ids(daMae.fatia.colecoes.tasks));
        for (const id of Object.keys(daMae.fatia.ordens.tasks ?? {})) expect(presentes.has(id), `ordens ${id}`).toBe(true);
        expect(daMae.revisao).toBeGreaterThan(0);
        expect(typeof daMae.sequencia).toBe("number");
      });

      it("uma Tarefa arquivada que o Membro vê abre (200)", async () => {
        const corpo = await tarefaDe(arquivada, TOKENS_DE_VAZAMENTO.proprietario);
        expect(ids(corpo.fatia.colecoes.tasks)).toContain(arquivada);
      });

      it("Tarefa oculta para B e Tarefa que não existe respondem 404 com o mesmo corpo e o mesmo status", async () => {
        const oculta = await get(`/tarefas/${ocultaParaB}`, TOKENS_DE_VAZAMENTO.b);
        const inexistente = await get("/tarefas/tsk_nao_existe", TOKENS_DE_VAZAMENTO.b);
        expect(oculta.statusCode).toBe(404);
        expect(inexistente.statusCode).toBe(404);
        expect(JSON.stringify(oculta.json())).toBe(JSON.stringify(inexistente.json()));
        expect(oculta.json()).toEqual(NAO_ENCONTRADA);
        // e quem vê a Tarefa não toma 404
        expect((await get(`/tarefas/${ocultaParaB}`, TOKENS_DE_VAZAMENTO.proprietario)).statusCode).toBe(200);
      });

      it("o segredo do link público chega com valor ao Proprietário e vazio a B, como recortarRegistro daria", async () => {
        const alvo = espaco.estado.tasks.find((t) => t.id === espaco.segredos.tarefaComLink)!;
        const doDono = (await tarefaDe(alvo.id, TOKENS_DE_VAZAMENTO.proprietario)).fatia.colecoes.tasks!.find((t) => t.id === alvo.id)!;
        const deB = (await tarefaDe(alvo.id, TOKENS_DE_VAZAMENTO.b)).fatia.colecoes.tasks!.find((t) => t.id === alvo.id)!;
        expect(doDono.publicShare?.secret).toBe(espaco.segredos.link);
        expect(deB.publicShare?.secret).toBe("");
        expect(deB.publicShare?.secret).toBe(recortarRegistro("tasks", alvo, espaco.estado, espaco.membros.b.id).publicShare?.secret);
        expect(JSON.stringify(deB)).not.toContain(espaco.segredos.link);
      });

      it("por-ids: 3 visíveis + 1 oculta + 1 inexistente devolvem as 3, e a resposta é a mesma de pedir só as 3 (sem dizer quem faltou)", async () => {
        const completa = await porIds([...tresVisiveis, ocultaParaB, "tsk_nao_existe"], TOKENS_DE_VAZAMENTO.b);
        const so3 = await porIds(tresVisiveis, TOKENS_DE_VAZAMENTO.b);
        expect(completa.body).toBe(so3.body);
        const corpo = completa.json() as CorpoDaFatia;
        expect(Object.keys(corpo)).toEqual(["ok", "revisao", "sequencia", "fatia"]);
        expect(Object.keys(corpo.fatia.colecoes)).toEqual(["tasks"]);
        expect(ids(corpo.fatia.colecoes.tasks)).toEqual([...tresVisiveis].sort());
        expect(JSON.stringify(corpo)).not.toContain(ocultaParaB);
        expect(JSON.stringify(corpo)).not.toContain("tsk_nao_existe");
        // para quem vê tudo, a oculta de B vem
        const dono = (await (await porIds([ocultaParaB], TOKENS_DE_VAZAMENTO.proprietario)).json()) as CorpoDaFatia;
        expect(ids(dono.fatia.colecoes.tasks)).toContain(ocultaParaB);
      });

      it("por-ids: repetir um id não repete a Tarefa, e a relacionada de fora viaja uma vez só", async () => {
        const corpo = (await (await porIds([filha, filha, mae], TOKENS_DE_VAZAMENTO.proprietario)).json()) as CorpoDaFatia;
        const lista = (corpo.fatia.colecoes.tasks ?? []).map((t) => t.id);
        expect(new Set(lista).size).toBe(lista.length);
        expect(lista).toEqual(expect.arrayContaining([mae, filha, deOutraLista]));
      });

      it("por-ids: `ids` vazio, mais de 200, corpo com chave extra, id longo demais e `ids` que não é lista são 400", async () => {
        const invalidos: unknown[] = [
          { ids: [] },
          { ids: Array.from({ length: 201 }, (_, i) => `tsk_${i}`) },
          { ids: ["tsk_a"], membro: "mem_x" },
          { ids: ["x".repeat(65)] },
          { ids: [""] },
          { ids: "tsk_a" },
          {},
        ];
        for (const corpo of invalidos) {
          const r = await post("/tarefas/por-ids", corpo, TOKENS_DE_VAZAMENTO.proprietario);
          expect(r.statusCode, JSON.stringify(corpo).slice(0, 80)).toBe(400);
        }
        // e 200 ids ainda passa
        const limite = await post("/tarefas/por-ids", { ids: Array.from({ length: 200 }, (_, i) => `tsk_${i}`) }, TOKENS_DE_VAZAMENTO.proprietario);
        expect(limite.statusCode).toBe(200);
      });

      it("querystring em GET /tarefas/:taskId é 400, `taskId` longo demais também; sem token é 401; suspenso é 403", async () => {
        expect((await get(`/tarefas/${mae}?x=1`, TOKENS_DE_VAZAMENTO.proprietario)).statusCode).toBe(400);
        expect((await get(`/tarefas/${"x".repeat(65)}`, TOKENS_DE_VAZAMENTO.proprietario)).statusCode).toBe(400);
        expect((await get(`/tarefas/${mae}`)).statusCode).toBe(401);
        expect((await post("/tarefas/por-ids", { ids: [mae] })).statusCode).toBe(401);
        expect((await get(`/tarefas/${mae}`, TOKENS_DE_VAZAMENTO.suspenso)).statusCode).toBe(403);
        expect((await post("/tarefas/por-ids", { ids: [mae] }, TOKENS_DE_VAZAMENTO.suspenso)).statusCode).toBe(403);
      });
    });
  }

  it("cada rota escreve UMA linha \"leitura medida\" com a rota dela", async () => {
    vi.stubEnv("CACHE_DO_ESPACO", "on");
    cacheDoEspaco().invalidar(espaco.workspaceId);
    const linhas: string[] = [];
    const app = appDoEspaco(espaco, { logger: opcoesDoLogger({ LOG_LEVEL: "info" }, { write: (linha: string) => void linhas.push(linha) }) });
    const h = headers(TOKENS_DE_VAZAMENTO.proprietario);
    const umaTarefa = await app.inject({ method: "GET", url: `/tarefas/${mae}`, headers: h });
    const varias = await app.inject({ method: "POST", url: "/tarefas/por-ids", headers: h, payload: { ids: [mae, filha] } });
    expect(umaTarefa.statusCode).toBe(200);
    expect(varias.statusCode).toBe(200);
    const medidas = linhas
      .map((linha) => JSON.parse(linha) as { msg?: string; rota?: string; medicao?: Record<string, unknown> })
      .filter((l) => l.msg === "leitura medida");
    expect(medidas.map((m) => m.rota)).toEqual(["GET /tarefas/:taskId", "POST /tarefas/por-ids"]);
    expect(medidas[0]!.medicao!.bytes).toBe(Buffer.byteLength(umaTarefa.body));
    expect(medidas[1]!.medicao!.bytes).toBe(Buffer.byteLength(varias.body));
    expect(umaTarefa.body).not.toContain("medicao");
    await app.close();
  });
});
