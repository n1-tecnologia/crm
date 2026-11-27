/**
 * O cache do Espaço por revisão em `GET /estado` e `GET /anexos/:fileId/url` (Fase 18, 18-03, D-18-11).
 *
 * Com Postgres local (`describeComBanco`): a leitura condicional (`where w.revisao <> <guardada>`) devolve 0 linhas
 * quando nada mudou e a api usa o `EstadoHidratado` guardado; o corpo é byte a byte o mesmo com o cache ligado e
 * desligado; dois Espaços e dois Membros nunca recebem o recorte um do outro.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CP } from "@n1/dominio/operations";
import { membroVeArquivo } from "@n1/dominio/derive-visibilidade";
import type { WorkspaceFile } from "@n1/dominio";
import { buildApp } from "../app";
import { opcoesDoLogger } from "../observabilidade/log";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { pool } from "../persistencia/conexao";
import { lerEspaco, sqlDeHidratarSeMudou } from "../persistencia/leitura-do-espaco";
import { sqlDeHidratar } from "../persistencia/repositorio";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import {
  appDoEspaco,
  limparEspacoDeVazamento,
  limparSegundoEspaco,
  montarEspacoDeVazamento,
  montarSegundoEspaco,
  semearEspacoDeVazamento,
  semearSegundoEspaco,
  TOKENS_DE_VAZAMENTO,
  type EspacoDeVazamento,
  type SegundoEspaco,
} from "../testes/espaco-de-vazamento";

describe("sqlDeHidratarSeMudou — sem banco", () => {
  it("sem revisão em cache é exatamente a consulta de hidratar()", () => {
    expect(sqlDeHidratarSeMudou("$1", null)).toBe(sqlDeHidratar("$1"));
  });

  it("com revisão em cache acrescenta `and w.revisao <> N` ao where, só com o número inteiro", () => {
    const sql = sqlDeHidratarSeMudou("$1", 7.9);
    expect(sql).toContain("where w.workspace_id = $1 and w.revisao <> 7");
    expect(sql.indexOf("w.revisao <> 7")).toBeLessThan(sql.indexOf("order by"));
  });
});

const ARQUIVO_DE_GESTAO = "wf_cache_gestao";

describeComBanco("GET /estado pelo cache por revisão — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  let segundo: SegundoEspaco;
  let quemVe: keyof typeof TOKENS_DE_VAZAMENTO;
  let quemNaoVe: keyof typeof TOKENS_DE_VAZAMENTO;

  const estado = (app: ReturnType<typeof appDoEspaco>, token: string) =>
    app.inject({ method: "GET", url: "/estado", headers: { authorization: `Bearer ${token}` } });

  beforeAll(async () => {
    vi.stubEnv("CACHE_DO_ESPACO", "on");
    vi.stubEnv("CACHE_DO_ESPACO_CONGELAR", "1");
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("cache");
    // Um Arquivo anexado a uma conta de Gestão (como em estado.test.ts): baixa quem vê a conta. `legado/` não toca o Storage.
    const tarefa = espaco.estado.tasks.find((t) => t.listId === CP.listId);
    if (!tarefa) throw new Error("o seed precisa de uma Tarefa de Contas a pagar");
    const arquivo: WorkspaceFile = {
      id: ARQUIVO_DE_GESTAO,
      workspaceId: espaco.estado.workspace.id,
      name: "boleto.pdf",
      mediaType: "document",
      sizeBytes: 10,
      createdBy: { kind: "member", id: espaco.membros.proprietario.id },
      createdAt: new Date().toISOString(),
      objectKey: "legado/wf_cache_gestao",
      state: "enviado",
    };
    espaco.estado.files.push(arquivo);
    tarefa.attachments.push({ fileId: arquivo.id, order: tarefa.attachments.length, mediaType: "document", displayName: "boleto.pdf" });
    const candidatos = (["a", "b", "proprietario", "administrador", "convidado"] as const).map((chave) => ({
      chave,
      ve: membroVeArquivo(espaco.estado, espaco.membros[chave].id, ARQUIVO_DE_GESTAO),
    }));
    const ve = candidatos.find((c) => c.ve);
    const naoVe = candidatos.find((c) => !c.ve);
    if (!ve || !naoVe) throw new Error("a fábrica precisa de um Membro que vê a conta de Gestão e de um que não vê");
    quemVe = ve.chave;
    quemNaoVe = naoVe.chave;
    await semearEspacoDeVazamento(espaco);
    segundo = montarSegundoEspaco("cache2");
    await semearSegundoEspaco(segundo);
  });

  beforeEach(() => {
    cacheDoEspaco().invalidar(espaco.workspaceId);
    cacheDoEspaco().invalidar(segundo.workspaceId);
  });

  afterAll(async () => {
    await limparEspacoDeVazamento(espaco);
    await limparSegundoEspaco(segundo);
    vi.unstubAllEnvs();
  });

  async function ler(workspaceId: string) {
    const cliente = await pool().connect();
    try {
      return await lerEspaco(cliente, workspaceId);
    } finally {
      cliente.release();
    }
  }

  it("miss na primeira leitura, hit na segunda (0 linhas, o mesmo objeto) e miss de novo depois de a revisão subir", async () => {
    const primeira = await ler(espaco.workspaceId);
    expect(primeira.medicao.cache).toBe("miss");
    expect(primeira.medicao.idasEVoltas).toBe(1);
    expect(primeira.medicao.linhasLidas).toBeGreaterThan(0);

    const segunda = await ler(espaco.workspaceId);
    expect(segunda.medicao.cache).toBe("hit");
    expect(segunda.medicao.linhasLidas).toBe(0);
    expect(segunda.estado).toBe(primeira.estado);

    await pool().query("update plataforma.workspaces set revisao = revisao + 1 where workspace_id = $1", [espaco.workspaceId]);
    const terceira = await ler(espaco.workspaceId);
    expect(terceira.medicao.cache).toBe("miss");
    expect(terceira.estado).not.toBe(primeira.estado);
    expect(terceira.estado.revisao).toBe(primeira.estado.revisao + 1);
    expect(terceira.medicao.linhasLidas).toBeGreaterThan(0);
  });

  it("o corpo de GET /estado é o mesmo, byte a byte, com o cache ligado (miss e hit) e desligado — Proprietário e B", async () => {
    const app = appDoEspaco(espaco);
    for (const token of [TOKENS_DE_VAZAMENTO.proprietario, TOKENS_DE_VAZAMENTO.b, TOKENS_DE_VAZAMENTO.a]) {
      vi.stubEnv("CACHE_DO_ESPACO", "off");
      const desligado = await estado(app, token);
      vi.stubEnv("CACHE_DO_ESPACO", "on");
      cacheDoEspaco().invalidar(espaco.workspaceId);
      const miss = await estado(app, token);
      const hit = await estado(app, token);
      expect(desligado.statusCode).toBe(200);
      expect(miss.body).toBe(desligado.body);
      expect(hit.body).toBe(desligado.body);
    }
    await app.close();
  });

  it("B nunca recebe o que só A vê, mesmo com A tendo lido antes do mesmo estado em cache", async () => {
    const app = appDoEspaco(espaco);
    const deA = await estado(app, TOKENS_DE_VAZAMENTO.a);
    expect(deA.statusCode).toBe(200);
    for (const frase of espaco.frases.a) expect(deA.body).toContain(frase);
    const deB = await estado(app, TOKENS_DE_VAZAMENTO.b);
    expect(deB.statusCode).toBe(200);
    for (const frase of espaco.frases.a) expect(deB.body).not.toContain(frase);
    for (const frase of espaco.frases.b) expect(deB.body).toContain(frase);
    // E na ordem inversa, com tudo já guardado.
    const deA2 = await estado(app, TOKENS_DE_VAZAMENTO.a);
    for (const frase of espaco.frases.b) expect(deA2.body).not.toContain(frase);
    await app.close();
  });

  it("dois Espaços lidos alternadamente não trocam estado", async () => {
    const appUm = appDoEspaco(espaco);
    const dono = segundo.estado.members.find((m) => m.userId === segundo.usuarioSoDoSegundo)!;
    const appDois = buildApp({
      logger: false,
      workspaceId: segundo.workspaceId,
      verificarToken: async (token) => (token === "token-dois" ? { sub: segundo.usuarioSoDoSegundo } : null),
      resolverMembro: async () => dono,
    });
    for (let i = 0; i < 2; i += 1) {
      const um = await estado(appUm, TOKENS_DE_VAZAMENTO.proprietario);
      const dois = await estado(appDois as ReturnType<typeof appDoEspaco>, "token-dois");
      expect(um.statusCode).toBe(200);
      expect(dois.statusCode).toBe(200);
      for (const frase of segundo.frases) {
        expect(um.body).not.toContain(frase);
        expect(dois.body).toContain(frase);
      }
      for (const frase of espaco.frases.a) expect(dois.body).not.toContain(frase);
    }
    await appUm.close();
    await appDois.close();
  });

  it("GET /anexos/:fileId/url passa pelo cache e segue com 404 para quem não vê a Tarefa", async () => {
    const app = appDoEspaco(espaco);
    for (let i = 0; i < 2; i += 1) {
      const escondido = await app.inject({ method: "GET", url: `/anexos/${ARQUIVO_DE_GESTAO}/url`, headers: { authorization: `Bearer ${TOKENS_DE_VAZAMENTO[quemNaoVe]}` } });
      expect(escondido.statusCode).toBe(404);
      // Passou da autorização; o anexo é de protótipo (`legado/`): 409, sem tocar o Storage.
      const visto = await app.inject({ method: "GET", url: `/anexos/${ARQUIVO_DE_GESTAO}/url`, headers: { authorization: `Bearer ${TOKENS_DE_VAZAMENTO[quemVe]}` } });
      expect(visto.statusCode).toBe(409);
    }
    expect(cacheDoEspaco().consultar(espaco.workspaceId).entrada).toBeDefined();
    await app.close();
  });

  describe("a linha \"leitura medida\" (D-18-13)", () => {
    const CHAVES = ["cache", "idasEVoltas", "sqlMs", "hidratarMs", "visibilidadeMs", "serializarMs", "bytes", "linhasLidas", "totalMs"];

    /** Um app com o log capturado num array, como `operacoes-medicao.test.ts`. */
    function appComLog() {
      const linhas: string[] = [];
      const app = appDoEspaco(espaco, { logger: opcoesDoLogger({ LOG_LEVEL: "info" }, { write: (linha: string) => void linhas.push(linha) }) });
      const medidas = () =>
        linhas
          .map((linha) => JSON.parse(linha) as { msg?: string; rota?: string; medicao?: Record<string, unknown> })
          .filter((l) => l.msg === "leitura medida");
      return { app, linhas, medidas };
    }

    it("cada GET /estado escreve UMA linha com a rota e as nove medidas, e bytes é o tamanho do corpo enviado", async () => {
      const { app, medidas } = appComLog();
      const resposta = await estado(app, TOKENS_DE_VAZAMENTO.proprietario);
      expect(resposta.statusCode).toBe(200);
      const achadas = medidas();
      expect(achadas).toHaveLength(1);
      expect(achadas[0]!.rota).toBe("GET /estado");
      expect(Object.keys(achadas[0]!.medicao!).sort()).toEqual([...CHAVES].sort());
      for (const chave of CHAVES.filter((c) => c !== "cache")) expect(typeof achadas[0]!.medicao![chave], chave).toBe("number");
      expect(achadas[0]!.medicao!.cache).toBe("miss");
      expect(achadas[0]!.medicao!.bytes).toBe(Buffer.byteLength(resposta.body));
      await app.close();
    });

    it("no 2º GET /estado sem gravação: cache hit, 0 linhas lidas e visibilidadeMs 0", async () => {
      const { app, medidas } = appComLog();
      await estado(app, TOKENS_DE_VAZAMENTO.proprietario);
      await estado(app, TOKENS_DE_VAZAMENTO.proprietario);
      const [primeira, segunda] = medidas();
      expect(primeira!.medicao!.cache).toBe("miss");
      expect(segunda!.medicao).toMatchObject({ cache: "hit", linhasLidas: 0, visibilidadeMs: 0, idasEVoltas: 1 });
      await app.close();
    });

    it("nem o corpo nem os cabeçalhos da resposta carregam a medição, o Server-Timing ou o motivo do cache", async () => {
      const { app } = appComLog();
      for (let i = 0; i < 2; i += 1) {
        const resposta = await estado(app, TOKENS_DE_VAZAMENTO.proprietario);
        expect(Object.keys(resposta.json())).toEqual(["data", "revisao", "ordens", "sequencia", "sessao"]);
        expect(resposta.body).not.toContain("medicao");
        expect(resposta.body).not.toContain("idasEVoltas");
        expect(resposta.headers["server-timing"]).toBeUndefined();
        expect(Object.keys(resposta.headers).filter((h) => /medi|timing|cache/i.test(h))).toEqual([]);
        expect(resposta.headers["content-type"]).toBe("application/json; charset=utf-8");
      }
      await app.close();
    });

    it("a linha não tem título, nome, e-mail nem valor: só números, a rota e o motivo do cache", async () => {
      const { app, linhas, medidas } = appComLog();
      await estado(app, TOKENS_DE_VAZAMENTO.a);
      const [medida] = medidas();
      expect(medida, "a linha existe").toBeDefined();
      const json = JSON.stringify(medida);
      for (const tarefa of espaco.estado.tasks.slice(0, 20)) expect(json).not.toContain(tarefa.title);
      for (const membro of espaco.estado.members.slice(0, 20)) expect(json).not.toContain(membro.displayName);
      for (const frase of espaco.frases.a) expect(linhas.join("\n")).not.toContain(frase);
      await app.close();
    });
  });
});
