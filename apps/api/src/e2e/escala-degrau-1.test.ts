/**
 * O gate local do Degrau 1 da Fase 18 (18-07, D-18-11/D-18-12/D-18-13): o cache por revisão e o corte de inativos
 * funcionando JUNTOS na escala do relato (~6.500 Tarefas ativas, 400 inativas, uma Lista arquivada), num Postgres local.
 *
 * O que se afirma é só contagem e razão (acerto do cache, `linhasLidas`, `idasEVoltas`, o que entra e o que não entra
 * em cada corpo, bytes do corte < bytes sem o corte). Nenhum milissegundo absoluto é afirmado: os tempos saem como
 * linhas `MEDIDA <nome> <valor>` na saída, para `18-PROVAS.md`. O Degrau 1 sozinho não promete tempo de tela (Risco 3).
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataState, Id, Member } from "@n1/dominio";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { CP } from "@n1/dominio/operations/financeiro-base";
import { buildApp } from "../app";
import { opcoesDoLogger } from "../observabilidade/log";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, novoEspacoDeTeste, prepararBancoCrm } from "../testes/banco-crm";
import { limparEspacoGrande, montarEspacoGrande, semearEspacoGrande } from "../testes/espaco-grande";

const ARQUIVADAS = 300;
const NA_LIXEIRA = 100;
const TOKEN = "token-proprietario-escala";

interface Medida {
  readonly cache: string;
  readonly idasEVoltas: number;
  readonly sqlMs: number;
  readonly hidratarMs: number;
  readonly visibilidadeMs: number;
  readonly serializarMs: number;
  readonly bytes: number;
  readonly linhasLidas: number;
  readonly totalMs: number;
}
interface LinhaDeLog {
  readonly msg?: string;
  readonly rota?: string;
  readonly operacao?: string;
  readonly medicao?: Medida & Record<string, unknown>;
}

const medida = (nome: string, valor: number | string): void => {
  // eslint-disable-next-line no-console
  console.log(`MEDIDA ${nome} ${valor}`);
};

describeComBanco("Degrau 1 na escala do relato — cache + corte de inativos, contra o banco local", () => {
  const workspaceId = novoEspacoDeTeste("escala1");
  const linhas: string[] = [];
  let estado: DataState;
  let proprietario: Member;
  let app: ReturnType<typeof buildApp>;
  let inativas: Set<Id>;
  let idsDaListaArquivada: Set<Id>;
  let tarefaDeContas: Id;

  const logs = (): LinhaDeLog[] => linhas.map((l) => JSON.parse(l) as LinhaDeLog);
  const leituras = (rota: string) => logs().filter((l) => l.msg === "leitura medida" && l.rota === rota);
  const gravacoes = () => logs().filter((l) => l.msg === "gravacao medida");
  const pedir = (url: string) => app.inject({ method: "GET", url, headers: { authorization: `Bearer ${TOKEN}` } });

  beforeAll(async () => {
    vi.stubEnv("CACHE_DO_ESPACO", "on");
    await prepararBancoCrm();
    estado = montarEspacoGrande({ arquivadas: ARQUIVADAS, naLixeira: NA_LIXEIRA, listaArquivada: true });
    const dono = estado.members.find((m) => m.id === estado.workspace.ownerMemberId);
    if (!dono?.userId) throw new Error("o seed precisa de um Proprietário com usuário");
    proprietario = dono;
    inativas = new Set(estado.tasks.filter((t) => t.lifecycle !== "ativo").map((t) => t.id));
    const listaArquivada = estado.lists.find((l) => l.lifecycle === "arquivado");
    if (!listaArquivada) throw new Error("o Espaço grande precisa da Lista arquivada");
    idsDaListaArquivada = new Set(estado.tasks.filter((t) => t.listId === listaArquivada.id).map((t) => t.id));
    const sintetica = estado.tasks.find((t) => t.listId === CP.listId && t.title.startsWith("Sintética"));
    if (!sintetica) throw new Error("o Espaço grande precisa de uma Tarefa sintética em Contas a pagar");
    tarefaDeContas = sintetica.id;

    const antes = performance.now();
    const registros = await semearEspacoGrande(workspaceId, estado);
    medida("semear.ms", Math.round(performance.now() - antes));
    medida("semear.registros", registros);

    cacheDoEspaco().invalidar(workspaceId);
    app = buildApp({
      logger: opcoesDoLogger({ LOG_LEVEL: "info" }, { write: (linha: string) => void linhas.push(linha) }),
      workspaceId,
      verificarToken: async (token) => (token === TOKEN ? { sub: dono.userId as string } : null),
      resolverMembro: async () => proprietario,
    });
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    cacheDoEspaco().invalidar(workspaceId);
    await limparEspacoGrande(workspaceId);
    vi.unstubAllEnvs();
  }, 180_000);

  it("o 1º GET /estado erra o cache; o 2º acerta (0 linhas, visibilidadeMs 0, 1 ida); nada das inativas no corpo", async () => {
    const primeiro = await pedir("/estado");
    expect(primeiro.statusCode, primeiro.body.slice(0, 200)).toBe(200);
    const segundo = await pedir("/estado");
    expect(segundo.statusCode).toBe(200);

    const [miss, hit] = leituras("GET /estado");
    expect(miss?.medicao).toMatchObject({ cache: "miss", idasEVoltas: 1 });
    expect(miss!.medicao!.linhasLidas).toBeGreaterThan(0);
    expect(hit?.medicao).toMatchObject({ cache: "hit", linhasLidas: 0, visibilidadeMs: 0, idasEVoltas: 1 });
    expect(segundo.body).toBe(primeiro.body);

    const corpo = primeiro.json() as { data: DataState };
    const ids = new Set(corpo.data.tasks.map((t) => t.id));
    for (const id of inativas) expect(ids.has(id), `inativa ${id} na carga normal`).toBe(false);
    for (const id of idsDaListaArquivada) expect(ids.has(id), `Tarefa da Lista arquivada ${id} na carga normal`).toBe(false);
    expect(corpo.data.tasks.length).toBeGreaterThan(6504);

    medida("estado.miss.totalMs", miss!.medicao!.totalMs);
    medida("estado.miss.sqlMs", miss!.medicao!.sqlMs);
    medida("estado.miss.hidratarMs", miss!.medicao!.hidratarMs);
    medida("estado.miss.visibilidadeMs", miss!.medicao!.visibilidadeMs);
    medida("estado.miss.serializarMs", miss!.medicao!.serializarMs);
    medida("estado.miss.linhasLidas", miss!.medicao!.linhasLidas);
    medida("estado.hit.totalMs", hit!.medicao!.totalMs);
    medida("estado.hit.serializarMs", hit!.medicao!.serializarMs);
    medida("estado.hit.visibilidadeMs", hit!.medicao!.visibilidadeMs);
    medida("estado.hit.linhasLidas", hit!.medicao!.linhasLidas);
    medida("estado.bytes.comCorte", Buffer.byteLength(primeiro.body));
  });

  it("GET /estado/inativos?parte=tudo traz todas as inativas, e os bytes do corte são menores que os do estado inteiro", async () => {
    const resposta = await pedir("/estado/inativos?parte=tudo");
    expect(resposta.statusCode, resposta.body.slice(0, 200)).toBe(200);
    const corpo = resposta.json() as { fatia: { colecoes: { tasks?: Array<{ id: Id }> } } };
    const trazidas = new Set((corpo.fatia.colecoes.tasks ?? []).map((t) => t.id));
    for (const id of inativas) expect(trazidas.has(id), `inativa ${id} fora de /estado/inativos`).toBe(true);
    for (const id of idsDaListaArquivada) expect(trazidas.has(id), `Tarefa da Lista arquivada ${id} fora de /estado/inativos`).toBe(true);
    // O seed já traz algumas inativas próprias; as 400 sintéticas (arquivadas + lixeira) são as que o cenário acrescenta.
    expect(estado.tasks.filter((t) => t.lifecycle !== "ativo" && t.title.startsWith("Sintética")).length).toBe(ARQUIVADAS + NA_LIXEIRA);

    const [inativos] = leituras("GET /estado/inativos");
    expect(inativos?.medicao).toMatchObject({ cache: "hit", linhasLidas: 0, idasEVoltas: 1 });
    const [, hit] = leituras("GET /estado");
    const comCorte = hit!.medicao!.bytes;

    // O corpo que `GET /estado` teria sem o corte: o Espaço que o Proprietário alcança, inativos incluídos, no mesmo envelope.
    const inicio = performance.now();
    const visivel = visibilidadePara(estado, proprietario.id).estado;
    const visibilidadeMs = Math.round((performance.now() - inicio) * 10) / 10;
    const semCorte = Buffer.byteLength(JSON.stringify({ data: visivel, revisao: 0, ordens: {}, sequencia: 0, sessao: { memberId: proprietario.id } }));
    expect(comCorte).toBeLessThan(semCorte);

    medida("estado.bytes.semCorte", semCorte);
    medida("estado.bytes.cortados", semCorte - comCorte);
    medida("estado.bytes.razao", Math.round((comCorte / semCorte) * 1000) / 1000);
    medida("visibilidadePara.estadoInteiro.ms", visibilidadeMs);
    medida("inativos.tudo.bytes", inativos!.medicao!.bytes);
    medida("inativos.tudo.totalMs", inativos!.medicao!.totalMs);
    medida("inativos.tudo.serializarMs", inativos!.medicao!.serializarMs);
  });

  it("uma gravação com acerto mede 2 idas e `cache: hit`; o 3º GET /estado acerta de novo e traz a mudança", async () => {
    const titulo = "Sintética gravada pelo gate do Degrau 1";
    const inicio = performance.now();
    const resposta = await app.inject({
      method: "POST",
      url: "/operacoes/updateTask",
      headers: { authorization: `Bearer ${TOKEN}` },
      payload: { args: [tarefaDeContas, { title: titulo }] },
    });
    const gravarMs = Math.round((performance.now() - inicio) * 10) / 10;
    expect(resposta.statusCode, resposta.body.slice(0, 300)).toBe(200);
    expect(resposta.json()).toMatchObject({ ok: true });

    const gravadas = gravacoes();
    expect(gravadas).toHaveLength(1);
    expect(gravadas[0]?.operacao).toBe("updateTask");
    expect(gravadas[0]?.medicao).toMatchObject({ cache: "hit", idasEVoltas: 2 });

    const antes = leituras("GET /estado").length;
    const terceiro = await pedir("/estado");
    expect(terceiro.statusCode).toBe(200);
    const todas = leituras("GET /estado");
    expect(todas).toHaveLength(antes + 1);
    expect(todas.at(-1)?.medicao).toMatchObject({ cache: "hit", linhasLidas: 0, idasEVoltas: 1 });
    const corpo = terceiro.json() as { data: DataState };
    expect(corpo.data.tasks.find((t) => t.id === tarefaDeContas)?.title).toBe(titulo);

    medida("gravar.updateTask.ms", gravarMs);
    for (const [chave, valor] of Object.entries(gravadas[0]!.medicao!)) {
      if (typeof valor === "number") medida(`gravar.${chave}`, valor);
    }
    medida("gravar.cache", String(gravadas[0]!.medicao!.cache));
    medida("estado.depoisDaGravacao.totalMs", todas.at(-1)!.medicao!.totalMs);
  });
});
