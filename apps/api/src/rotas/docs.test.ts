/**
 * Fase 19, plano 04 (D-19-03, D-19-09) — `GET /docs/:docId/corpo`. Sem banco: o app é montado por `buildApp` com os
 * stubs de autenticação e a leitura recebe um `PoolClient` falso que devolve as linhas do estado montado aqui.
 */

import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLECOES, SINGULARES } from "@n1/dominio/colecoes";
import { memberReachesContainer } from "@n1/dominio/derive";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState, Member } from "@n1/dominio";
import { buildApp } from "../app";
import type { LinhaDoEspaco } from "../persistencia/repositorio";
import { criarLeituraDeDocs } from "../servicos/docs/leitura";

const AT = "2026-11-27T12:00:00.000Z";
const TOKEN = "token-do-membro";
const TEXTO = "# Ata\n- item";

interface Cenario {
  readonly estado: DataState;
  readonly membro: Member;
  readonly visivel: string;
  readonly semCorpo: string;
  readonly oculto: string;
}

/** O seed com três Docs: dois num Espaço que o Membro alcança (um sem corpo gravado) e um no Espaço que ele não alcança. */
function cenario(): Cenario {
  const estado = buildSeed();
  const base = estado.members.find((m) => m.state === "ativo" && estado.spaces.some((s) => !memberReachesContainer(estado, m.id, "space", s.id)));
  if (!base) throw new Error("o seed precisa de um Membro ativo que não alcance algum Espaço");
  const membro: Member = { ...base, userId: "usuario-de-docs", state: "ativo" };
  const espacoVisivel = estado.spaces.find((s) => memberReachesContainer(estado, base.id, "space", s.id))!.id;
  const espacoOculto = estado.spaces.find((s) => !memberReachesContainer(estado, base.id, "space", s.id))!.id;
  const doc = (id: string, paiId: string, ordem: number) =>
    estado.docs.push({
      id,
      workspaceId: estado.workspace.id,
      createdBy: { kind: "member", id: "mem_thiago" },
      createdAt: AT,
      lifecycle: "ativo",
      title: `Titulo-${id}`,
      parentType: "space",
      parentId: paiId,
      order: ordem,
      updatedAt: AT,
      updatedByMemberId: "mem_thiago",
    });
  doc("dcm_visive", espacoVisivel, 1);
  doc("dcm_semcor", espacoVisivel, 2);
  doc("dcm_oculto", espacoOculto, 3);
  estado.corposDeDoc.push({ id: "dcm_visive", text: TEXTO }, { id: "dcm_oculto", text: "corpo-oculto-19-04" });
  return { estado, membro, visivel: "dcm_visive", semCorpo: "dcm_semcor", oculto: "dcm_oculto" };
}

/** As linhas de `plataforma.registros` (mais a revisão) do estado, no formato que `estadoDasLinhas` lê. */
function linhasDe(estado: DataState): LinhaDoEspaco[] {
  const linhas: LinhaDoEspaco[] = [];
  const bruto = estado as unknown as Record<string, unknown>;
  for (const colecao of COLECOES) {
    (bruto[colecao] as Array<{ id: string }>).forEach((registro, i) => linhas.push({ colecao, id: registro.id, dados: registro, ordem: i, revisao: "7" }));
  }
  for (const colecao of SINGULARES) {
    const dados = bruto[colecao] as { id?: string };
    linhas.push({ colecao, id: dados.id ?? colecao, dados, ordem: 0, revisao: "7" });
  }
  return linhas;
}

function clienteFalso(estado: DataState): PoolClient {
  const linhas = linhasDe(estado);
  return { query: async () => ({ rowCount: linhas.length, rows: linhas }), release: () => undefined } as unknown as PoolClient;
}

function montar(c: Cenario) {
  return buildApp({
    logger: false,
    workspaceId: c.estado.workspace.id,
    verificarToken: async (token) => (token === TOKEN ? { sub: "usuario-de-docs" } : null),
    resolverMembro: async () => c.membro,
    resolverCredencial: async () => undefined,
    docs: { leitura: criarLeituraDeDocs({ conectar: async () => clienteFalso(c.estado) }) },
  });
}

describe("GET /docs/:docId/corpo — o traçador", () => {
  beforeEach(() => {
    vi.stubEnv("CACHE_DO_ESPACO", "off");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("devolve o texto do Documento que o Membro alcança, com os metadados e a revisão", async () => {
    const c = cenario();
    const app = montar(c);
    try {
      const r = await app.inject({ method: "GET", url: `/docs/${c.visivel}/corpo`, headers: { authorization: `Bearer ${TOKEN}` } });
      expect(r.statusCode, r.body).toBe(200);
      const doc = c.estado.docs.find((d) => d.id === c.visivel)!;
      const corpo = r.json() as { ok: boolean; revisao: unknown; doc: unknown; texto: string };
      expect(corpo.ok).toBe(true);
      expect(corpo.texto).toBe(TEXTO);
      expect(corpo.doc).toEqual({ id: doc.id, updatedAt: doc.updatedAt, updatedByMemberId: doc.updatedByMemberId });
      expect(typeof corpo.revisao).toBe("number");
    } finally {
      await app.close();
    }
  });

  it("um Documento sem corpo gravado responde 200 com texto vazio", async () => {
    const c = cenario();
    const app = montar(c);
    try {
      const r = await app.inject({ method: "GET", url: `/docs/${c.semCorpo}/corpo`, headers: { authorization: `Bearer ${TOKEN}` } });
      expect(r.statusCode, r.body).toBe(200);
      expect((r.json() as { texto: string }).texto).toBe("");
    } finally {
      await app.close();
    }
  });

  it("sem Authorization responde 401", async () => {
    const c = cenario();
    const app = montar(c);
    try {
      const r = await app.inject({ method: "GET", url: `/docs/${c.visivel}/corpo` });
      expect(r.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });
});

describe("GET /docs/:docId/corpo — o 404 uniforme e o que não vaza", () => {
  beforeEach(() => {
    vi.stubEnv("CACHE_DO_ESPACO", "off");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const pedir = (app: ReturnType<typeof montar>, url: string) => app.inject({ method: "GET", url, headers: { authorization: `Bearer ${TOKEN}` } });

  it("o 404 do Documento oculto é idêntico ao do inexistente e não leva título nem texto dele", async () => {
    const c = cenario();
    const app = montar(c);
    try {
      const oculto = await pedir(app, `/docs/${c.oculto}/corpo`);
      const inexistente = await pedir(app, "/docs/dcm_que_nao_existe/corpo");
      expect(oculto.statusCode).toBe(404);
      expect(inexistente.statusCode).toBe(404);
      expect(oculto.json()).toEqual({ ok: false, error: "Documento não encontrado.", codigo: "NAO_ENCONTRADO" });
      expect(oculto.json()).toEqual(inexistente.json());
      for (const r of [oculto, inexistente]) {
        expect(r.body).not.toContain("corpo-oculto-19-04");
        expect(r.body).not.toContain(`Titulo-${c.oculto}`);
      }
    } finally {
      await app.close();
    }
  });

  it("WR-04: a 200 e a 404 mandam Cache-Control: no-store", async () => {
    const c = cenario();
    const app = montar(c);
    try {
      const ok = await pedir(app, `/docs/${c.visivel}/corpo`);
      const oculto = await pedir(app, `/docs/${c.oculto}/corpo`);
      expect(ok.statusCode).toBe(200);
      expect(oculto.statusCode).toBe(404);
      expect(ok.headers["cache-control"]).toBe("no-store");
      expect(oculto.headers["cache-control"]).toBe("no-store");
    } finally {
      await app.close();
    }
  });

  it("docId de 65 caracteres e querystring extra respondem 400", async () => {
    const c = cenario();
    const app = montar(c);
    try {
      expect((await pedir(app, `/docs/${"d".repeat(65)}/corpo`)).statusCode).toBe(400);
      expect((await pedir(app, `/docs/${c.visivel}/corpo?workspaceId=outro`)).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
