/**
 * Fase 19, plano 01 (D-19-03, T-19-02) — o corpo do Doc nunca viaja nas cargas do Membro, nem como id nas ordens.
 * Sem banco: um `PoolClient` falso devolve as linhas que `sqlDeHidratar` devolveria para um estado montado aqui.
 */

import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { COLECOES, SINGULARES } from "@n1/dominio/colecoes";
import { memberReachesContainer } from "@n1/dominio/derive";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio";
import { cacheDoEspaco } from "./cache-do-espaco";
import { lerEspacoParaMembro } from "./leitura-do-espaco";
import { ordensComoObjeto, type LinhaDoEspaco } from "./repositorio";

const AT = "2026-11-27T12:00:00.000Z";

/** O estado do seed com dois Docs: um num Espaço que o Membro alcança e outro no Espaço de Gestão, que ele não alcança. */
function cenario(): { estado: DataState; membro: string; docVisivel: string; docOculto: string; espacoVisivel: string; espacoOculto: string } {
  const estado = buildSeed();
  // O Proprietário alcança tudo: o Membro de teste é outro, que não alcança algum Espaço.
  const outro = estado.members.find((m) => m.state === "ativo" && estado.spaces.some((s) => !memberReachesContainer(estado, m.id, "space", s.id)));
  if (!outro) throw new Error("o seed precisa de um Membro ativo que não alcance algum Espaço");
  const espacoVisivel = estado.spaces.find((s) => memberReachesContainer(estado, outro.id, "space", s.id))!.id;
  const espacoOculto = estado.spaces.find((s) => !memberReachesContainer(estado, outro.id, "space", s.id))!.id;
  const doc = (id: string, paiId: string, ordem: number) =>
    estado.docs.push({
      id,
      workspaceId: estado.workspace.id,
      createdBy: { kind: "member", id: "mem_thiago" },
      createdAt: AT,
      lifecycle: "ativo",
      title: `Doc ${id}`,
      parentType: "space",
      parentId: paiId,
      order: ordem,
      updatedAt: AT,
      updatedByMemberId: "mem_thiago",
    });
  doc("dcm_visive", espacoVisivel, 1);
  doc("dcm_oculto", espacoOculto, 2);
  estado.corposDeDoc.push({ id: "dcm_visive", text: "corpo-visivel-19" }, { id: "dcm_oculto", text: "corpo-oculto-19" });
  return { estado, membro: outro.id, docVisivel: "dcm_visive", docOculto: "dcm_oculto", espacoVisivel, espacoOculto };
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

function clienteFalso(linhas: LinhaDoEspaco[]): PoolClient {
  return {
    query: async () => ({ rowCount: linhas.length, rows: linhas }),
    release: () => undefined,
  } as unknown as PoolClient;
}

describe("lerEspacoParaMembro: o corpo do Doc fica fora das cargas e das ordens (D-19-03)", () => {
  it("`ordens` e `ativo.ordens` não têm a chave corposDeDoc; `ativo` leva o Doc sem o corpo; `visivel` leva o corpo do Doc alcançado", async () => {
    const { estado, membro, docVisivel, docOculto } = cenario();
    const leitura = await lerEspacoParaMembro(clienteFalso(linhasDe(estado)), estado.workspace.id, membro, { CACHE_DO_ESPACO: "off" });

    expect(Object.keys(leitura.ordens)).not.toContain("corposDeDoc");
    expect(Object.keys(leitura.ativo.ordens)).not.toContain("corposDeDoc");
    expect(leitura.ordens["docs"]).toEqual({ [docVisivel]: expect.any(Number) });
    expect(leitura.ativo.ordens["docs"]).toEqual({ [docVisivel]: expect.any(Number) });

    expect(leitura.ativo.estado.corposDeDoc).toEqual([]);
    expect(leitura.ativo.estado.docs.map((d) => d.id)).toEqual([docVisivel]);
    expect(JSON.stringify(leitura.ativo.estado)).not.toContain("corpo-visivel-19");

    expect(leitura.visivel.corposDeDoc).toEqual([{ id: docVisivel, text: "corpo-visivel-19" }]);
    expect(leitura.visivel.docs.some((d) => d.id === docOculto)).toBe(false);
    expect(JSON.stringify(leitura.visivel)).not.toContain("corpo-oculto-19");
  });

  it("o corte é na cópia do recorte: a entrada guardada no cache ainda tem as ordens de corposDeDoc", async () => {
    const { estado, membro } = cenario();
    const espaco = `${estado.workspace.id}_cache19`;
    const leitura = await lerEspacoParaMembro(clienteFalso(linhasDe(estado)), espaco, membro, { CACHE_DO_ESPACO: "on" });
    try {
      expect(leitura.entrada).toBeDefined();
      expect(Object.keys(ordensComoObjeto(leitura.entrada!.estado.ordem))).toContain("corposDeDoc");
      expect(Object.keys(leitura.ordens)).not.toContain("corposDeDoc");
      expect(Object.keys(leitura.ativo.ordens)).not.toContain("corposDeDoc");
      expect(leitura.inteiro.corposDeDoc).toHaveLength(2);
    } finally {
      cacheDoEspaco().invalidar(espaco);
    }
  });
});
