/**
 * `GET /listas/contagens` (Fase 18, 18-09, D-18-06 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`): as páginas de Espaço, Pasta e Sprint leem "N abertas" sem baixar Tarefa. O
 * corpo é exatamente `contagensPorLista(visibilidadePara(...))` e, Lista a Lista, a conta literal de `abertasEm` das
 * páginas; Lista que o Membro não alcança não aparece. Gravar uma Tarefa muda a conta e a revisão na leitura seguinte,
 * com o cache desligado e ligado (a memória por Membro não pode servir a conta velha).
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataState, Id } from "@n1/dominio";
import { isTerminalCategory, statusCategory } from "@n1/dominio/derive";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { contagensPorLista } from "@n1/dominio/fatias-do-estado";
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

type Perfil = "proprietario" | "administrador" | "a" | "b" | "convidado";
const PERFIS: readonly Perfil[] = ["proprietario", "administrador", "a", "b", "convidado"];

interface Contagem {
  total: number;
  abertas: number;
  todas: number;
}
interface CorpoDeContagens {
  ok: true;
  revisao: number;
  contagens: Record<Id, Contagem>;
}

/** `abertasEm` das páginas de Espaço, Pasta e Sprint, literalmente. */
const abertasEmLiteral = (state: DataState, listId: Id): number =>
  state.tasks.filter((t) => t.listId === listId && !t.parentTaskId && t.lifecycle === "ativo" && !isTerminalCategory(statusCategory(state, t))).length;

describeComBanco("GET /listas/contagens — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  let listaOcultaParaB: Id;

  const pedir = (url: string, token?: string) =>
    appDoEspaco(espaco).inject({ method: "GET", url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) });
  const contagensDe = async (perfil: Perfil) => {
    const r = await pedir("/listas/contagens", TOKENS_DE_VAZAMENTO[perfil]);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDeContagens;
  };

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("contagens");
    const visivelParaB = new Set(visibilidadePara(espaco.estado, espaco.membros.b.id).estado.lists.map((l) => l.id));
    const oculta = espaco.estado.lists.find((l) => !visivelParaB.has(l.id));
    if (!oculta) throw new Error("o seed precisa de uma Lista que B não alcança");
    listaOcultaParaB = oculta.id;
    await semearEspacoDeVazamento(espaco);
  });

  afterAll(async () => {
    await limparEspacoDeVazamento(espaco);
    vi.unstubAllEnvs();
  });

  const doModo = (modo: "off" | "on") => () => {
    vi.stubEnv("CACHE_DO_ESPACO", modo);
    if (modo === "on") vi.stubEnv("CACHE_DO_ESPACO_CONGELAR", "1");
    cacheDoEspaco().invalidar(espaco.workspaceId);
  };

  // As leituras de paridade comparam com o estado semeado: rodam ANTES de qualquer gravação deste arquivo.
  for (const modo of ["off", "on"] as const) {
    describe(`com o cache ${modo === "on" ? "ligado" : "desligado"}`, () => {
      beforeEach(doModo(modo));

      for (const perfil of PERFIS) {
        it(`${perfil}: as contagens são contagensPorLista do estado que o Membro alcança, e a conta literal de abertasEm`, async () => {
          const visivel = visibilidadePara(espaco.estado, espaco.membros[perfil].id).estado;
          const corpo = await contagensDe(perfil);
          expect(Object.keys(corpo).sort()).toEqual(["contagens", "ok", "revisao"]);
          expect(corpo.contagens).toEqual(JSON.parse(JSON.stringify(contagensPorLista(visivel))));
          // uma entrada por Lista que o Membro alcança, e nenhuma além delas
          expect(Object.keys(corpo.contagens).sort()).toEqual(visivel.lists.map((l) => l.id).sort());
          for (const l of visivel.lists) expect(corpo.contagens[l.id]!.abertas, `abertas de ${l.id}`).toBe(abertasEmLiteral(visivel, l.id));
          // a contagem usa o estado do Membro, não o inteiro: a conta de quem não vê tudo pode ser menor
          expect(corpo.revisao).toBeGreaterThan(0);
        });
      }

      it("B não recebe chave de Lista oculta, e o Proprietário recebe", async () => {
        const deB = await contagensDe("b");
        const doDono = await contagensDe("proprietario");
        expect(Object.keys(deB.contagens)).not.toContain(listaOcultaParaB);
        expect(JSON.stringify(deB)).not.toContain(listaOcultaParaB);
        expect(Object.keys(doDono.contagens)).toContain(listaOcultaParaB);
      });

      it("a mesma leitura duas vezes devolve o mesmo corpo (a memória por Membro não muda a resposta)", async () => {
        const primeira = await pedir("/listas/contagens", TOKENS_DE_VAZAMENTO.a);
        const segunda = await pedir("/listas/contagens", TOKENS_DE_VAZAMENTO.a);
        expect(segunda.body).toBe(primeira.body);
      });

      it("querystring estrita é 400, sem token é 401, suspenso é 403", async () => {
        expect((await pedir("/listas/contagens?x=1", TOKENS_DE_VAZAMENTO.proprietario)).statusCode).toBe(400);
        expect((await pedir("/listas/contagens")).statusCode).toBe(401);
        expect((await pedir("/listas/contagens", TOKENS_DE_VAZAMENTO.suspenso)).statusCode).toBe(403);
      });
    });
  }

  it("a rota `/listas/contagens` não colide com `/listas/:listId/tarefas`: uma Lista chamada `contagens` é só uma Lista que não existe", async () => {
    const r = await pedir("/listas/contagens/tarefas", TOKENS_DE_VAZAMENTO.proprietario);
    expect(r.statusCode).toBe(404);
    expect(r.json()).toEqual({ ok: false, error: "Lista não encontrada.", codigo: "NAO_ENCONTRADO" });
  });

  it("cada leitura escreve UMA linha \"leitura medida\" com a rota dela", async () => {
    doModo("on")();
    const linhas: string[] = [];
    const app = appDoEspaco(espaco, { logger: opcoesDoLogger({ LOG_LEVEL: "info" }, { write: (linha: string) => void linhas.push(linha) }) });
    const resposta = await app.inject({ method: "GET", url: "/listas/contagens", headers: { authorization: `Bearer ${TOKENS_DE_VAZAMENTO.proprietario}` } });
    expect(resposta.statusCode).toBe(200);
    const medidas = linhas
      .map((linha) => JSON.parse(linha) as { msg?: string; rota?: string; medicao?: Record<string, unknown> })
      .filter((l) => l.msg === "leitura medida");
    expect(medidas).toHaveLength(1);
    expect(medidas[0]!.rota).toBe("GET /listas/contagens");
    expect(medidas[0]!.medicao!.bytes).toBe(Buffer.byteLength(resposta.body));
    expect(resposta.body).not.toContain("medicao");
    await app.close();
  });

  // Daqui em diante o banco muda: o que vale é a diferença para a leitura anterior, nunca o estado semeado.
  for (const modo of ["off", "on"] as const) {
    describe(`depois de gravar, com o cache ${modo === "on" ? "ligado" : "desligado"}`, () => {
      beforeEach(doModo(modo));

      it("POST /operacoes/createTask numa Lista soma uma `aberta` e uma `todas` nela, e a revisão muda; as outras Listas ficam iguais", async () => {
        const antes = await contagensDe("proprietario");
        // outra leitura, para o cache ligado ter a memória por Membro cheia antes da gravação
        await contagensDe("proprietario");
        const listId = "lst_prospeccao";
        const criar = await appDoEspaco(espaco).inject({
          method: "POST",
          url: "/operacoes/createTask",
          headers: { authorization: `Bearer ${TOKENS_DE_VAZAMENTO.proprietario}` },
          payload: { args: [{ listId, title: `Tarefa de contagem ${modo}` }] },
        });
        expect(criar.statusCode, criar.body.slice(0, 200)).toBe(200);
        expect(criar.json()).toMatchObject({ ok: true });
        const depois = await contagensDe("proprietario");
        expect(depois.revisao).toBeGreaterThan(antes.revisao);
        expect(depois.contagens[listId]!.abertas).toBe(antes.contagens[listId]!.abertas + 1);
        expect(depois.contagens[listId]!.todas).toBe(antes.contagens[listId]!.todas + 1);
        expect(depois.contagens[listId]!.total).toBe(antes.contagens[listId]!.total + 1);
        for (const [id, contagem] of Object.entries(antes.contagens)) if (id !== listId) expect(depois.contagens[id], id).toEqual(contagem);
      });
    });
  }
});
