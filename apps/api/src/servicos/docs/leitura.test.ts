/**
 * Fase 19, plano 04 (D-19-09, T-19-16) — a leitura do corpo do Documento: quem não alcança o lugar dele não descobre nem que
 * ele existe (o MESMO 404 do inexistente), e quem alcança abre também o Doc arquivado e o da lixeira. Sem banco: um
 * `PoolClient` falso devolve as linhas do estado montado aqui, e o cache fica desligado (cada leitura relê as linhas).
 */

import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLECOES, SINGULARES } from "@n1/dominio/colecoes";
import { memberReachesContainer } from "@n1/dominio/derive";
import { createList } from "@n1/dominio/operations/structure";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState, Lifecycle } from "@n1/dominio";
import type { LinhaDoEspaco } from "../../persistencia/repositorio";
import { criarLeituraDeDocs } from "./leitura";

const AT = "2026-11-27T12:00:00.000Z";
const NAO_ENCONTRADO = { ok: false, status: 404, error: "Documento não encontrado.", codigo: "NAO_ENCONTRADO" };

interface Cenario {
  readonly estado: DataState;
  readonly membroId: string;
  readonly espacoVisivel: string;
  readonly espacoOculto: string;
}

function cenario(): Cenario {
  const estado = buildSeed();
  const membro = estado.members.find((m) => m.state === "ativo" && estado.spaces.some((s) => !memberReachesContainer(estado, m.id, "space", s.id)));
  if (!membro) throw new Error("o seed precisa de um Membro ativo que não alcance algum Espaço");
  const espacoVisivel = estado.spaces.find((s) => memberReachesContainer(estado, membro.id, "space", s.id))!.id;
  const espacoOculto = estado.spaces.find((s) => !memberReachesContainer(estado, membro.id, "space", s.id))!.id;
  return { estado, membroId: membro.id, espacoVisivel, espacoOculto };
}

function incluirDoc(estado: DataState, id: string, paiId: string, texto: string, lifecycle: Lifecycle = "ativo"): void {
  estado.docs.push({
    id,
    workspaceId: estado.workspace.id,
    createdBy: { kind: "member", id: "mem_thiago" },
    createdAt: AT,
    lifecycle,
    title: `Titulo-secreto-${id}`,
    parentType: "space",
    parentId: paiId,
    order: estado.docs.length + 1,
    updatedAt: AT,
    updatedByMemberId: "mem_thiago",
  });
  estado.corposDeDoc.push({ id, text: texto });
}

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

/** O cliente falso conta os `release`; com `falhar`, a consulta lança (o banco caiu no meio da leitura). */
function clienteFalso(estado: DataState, falhar = false) {
  const linhas = linhasDe(estado);
  const contagem = { release: 0 };
  const cliente = {
    query: async () => {
      if (falhar) throw new Error("banco indisponível");
      return { rowCount: linhas.length, rows: linhas };
    },
    release: () => {
      contagem.release += 1;
    },
  } as unknown as PoolClient;
  return { cliente, contagem };
}

describe("criarLeituraDeDocs().corpo", () => {
  beforeEach(() => {
    vi.stubEnv("CACHE_DO_ESPACO", "off");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("Doc de um Espaço que o Membro não alcança e id inexistente: o MESMO 404, e o cliente é solto nos dois", async () => {
    const c = cenario();
    incluirDoc(c.estado, "dcm_oculto", c.espacoOculto, "corpo-oculto-19-04");
    const { cliente, contagem } = clienteFalso(c.estado);
    const leitura = criarLeituraDeDocs({ conectar: async () => cliente });
    const membro = { id: c.membroId, workspaceId: c.estado.workspace.id };

    const oculto = await leitura.corpo(membro, "dcm_oculto");
    const inexistente = await leitura.corpo(membro, "dcm_que_nao_existe");

    expect(oculto).toEqual(NAO_ENCONTRADO);
    expect(inexistente).toEqual(NAO_ENCONTRADO);
    expect(oculto).toEqual(inexistente);
    expect(contagem.release).toBe(2);
    const texto = JSON.stringify([oculto, inexistente]);
    expect(texto).not.toContain("Titulo-secreto-dcm_oculto");
    expect(texto).not.toContain("corpo-oculto-19-04");
  });

  it("solta o cliente também quando a leitura do Espaço lança", async () => {
    const c = cenario();
    const { cliente, contagem } = clienteFalso(c.estado, true);
    const leitura = criarLeituraDeDocs({ conectar: async () => cliente });
    await expect(leitura.corpo({ id: c.membroId, workspaceId: c.estado.workspace.id }, "dcm_qualquer")).rejects.toThrow("banco indisponível");
    expect(contagem.release).toBe(1);
  });

  it("o Espaço privado exposto só pelo caminho de uma Lista compartilhada (RN-ESP-15) não expõe o Doc dele: 404 igual ao inexistente", async () => {
    const c = cenario();
    incluirDoc(c.estado, "dcm_oculto", c.espacoOculto, "corpo-oculto-19-04");
    const nova = createList(c.estado, c.estado.workspace.ownerMemberId, { name: "Compartilhada", parentType: "space", parentId: c.espacoOculto });
    if (!nova.ok) throw new Error(nova.error);
    c.estado.grants.push({
      id: "gr_doc_compartilhada",
      workspaceId: c.estado.workspace.id,
      subjectKind: "member",
      subjectId: c.membroId,
      action: "ver",
      resourceType: "list",
      resourceId: nova.value.id,
      scope: "subarvore",
      origin: "compartilhamento",
      grantedBy: c.estado.workspace.ownerMemberId,
      grantedAt: AT,
    });
    // O pré-requisito do caso: o Espaço aparece para o Membro (só pelo nome), e ele ainda não o alcança.
    const { estado: dele } = visibilidadePara(c.estado, c.membroId);
    expect(dele.spaces.some((s) => s.id === c.espacoOculto)).toBe(true);
    expect(memberReachesContainer(c.estado, c.membroId, "space", c.espacoOculto)).toBe(false);

    const { cliente } = clienteFalso(c.estado);
    const leitura = criarLeituraDeDocs({ conectar: async () => cliente });
    const membro = { id: c.membroId, workspaceId: c.estado.workspace.id };
    const exposto = await leitura.corpo(membro, "dcm_oculto");
    expect(exposto).toEqual(NAO_ENCONTRADO);
    expect(exposto).toEqual(await leitura.corpo(membro, "dcm_que_nao_existe"));
  });

  it("o Doc arquivado e o da lixeira que o Membro alcança abrem com o texto (abrir pela Lixeira)", async () => {
    const c = cenario();
    incluirDoc(c.estado, "dcm_arquivado", c.espacoVisivel, "texto-do-arquivado", "arquivado");
    incluirDoc(c.estado, "dcm_lixeira", c.espacoVisivel, "texto-da-lixeira", "naLixeira");
    const { cliente } = clienteFalso(c.estado);
    const leitura = criarLeituraDeDocs({ conectar: async () => cliente });
    const membro = { id: c.membroId, workspaceId: c.estado.workspace.id };

    const arquivado = await leitura.corpo(membro, "dcm_arquivado");
    const lixeira = await leitura.corpo(membro, "dcm_lixeira");
    expect(arquivado.ok && arquivado.valor.corpo.texto).toBe("texto-do-arquivado");
    expect(lixeira.ok && lixeira.valor.corpo.texto).toBe("texto-da-lixeira");
  });
});
