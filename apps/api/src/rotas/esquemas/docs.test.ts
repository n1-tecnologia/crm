/**
 * `esquemas/docs.ts` — testes puros, sem banco, sem `buildApp`: só a FORMA dos argumentos, nunca regra de negócio.
 * Provam (1) a cobertura das chaves de docs.ts, (2) as formas LITERAIS que a tela manda, passadas por JSON como na
 * rede, e (3) que chave a mais e tipo errado caem. O teto do corpo e do título é regra do domínio, não do esquema.
 */

import { describe, expect, it } from "vitest";
import { DOCS } from "./docs";

const viaJson = (args: unknown[]): unknown[] => JSON.parse(JSON.stringify(args)) as unknown[];

describe("esquemas/docs — a forma dos args de docs.ts", () => {
  it("(a) cobertura — as chaves de docs.ts em registro.ts", () => {
    expect(Object.keys(DOCS).sort()).toEqual(["createDoc", "updateDoc", "moveDoc", "reorderDocs", "archiveDoc", "trashDoc", "restoreDoc"].sort());
  });

  it("(b) formas literais do web passam", () => {
    expect(DOCS.createDoc.safeParse(viaJson([{ title: "Ata", parentType: "space", parentId: "spc_com" }])).success).toBe(true);
    expect(DOCS.createDoc.safeParse(viaJson([{ title: "Ata", parentType: "folder", parentId: "fld_clientes" }])).success).toBe(true);
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", { title: "Nova" }])).success).toBe(true);
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", { body: "# texto", baseUpdatedAt: "2026-11-27T12:00:00.000Z" }])).success).toBe(true);
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", { title: "Nova", body: "x", baseUpdatedAt: "2026-11-27T12:00:00.000Z" }])).success).toBe(true);
  });

  it("(b) formas literais de mover, ordenar, arquivar, lixeira e restaurar passam", () => {
    expect(DOCS.moveDoc.safeParse(viaJson(["dcm_000001", { parentType: "folder", parentId: "fld_clientes" }])).success).toBe(true);
    expect(DOCS.reorderDocs.safeParse(viaJson([{ type: "space", id: "spc_com" }, ["dcm_000002", "dcm_000001"]])).success).toBe(true);
    expect(DOCS.reorderDocs.safeParse(viaJson([{ type: "folder", id: "fld_clientes" }, []])).success).toBe(true);
    for (const nome of ["archiveDoc", "trashDoc", "restoreDoc"] as const) {
      expect(DOCS[nome].safeParse(viaJson(["dcm_000001"])).success).toBe(true);
    }
  });

  it("(b) o teto do corpo e do título é do domínio: 100.001 caracteres passam o esquema", () => {
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", { body: "a".repeat(100_001), baseUpdatedAt: "x" }])).success).toBe(true);
    expect(DOCS.createDoc.safeParse(viaJson([{ title: "x".repeat(500), parentType: "space", parentId: "spc_com" }])).success).toBe(true);
  });

  it("(c) chave a mais, tipo errado e aridade errada caem", () => {
    for (const extra of [{ order: 1 }, { lifecycle: "ativo" }, { workspaceId: "w" }, { updatedByMemberId: "mem_x" }]) {
      expect(DOCS.createDoc.safeParse(viaJson([{ title: "Ata", parentType: "space", parentId: "spc_com", ...extra }])).success).toBe(false);
      expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", { title: "Nova", ...extra }])).success).toBe(false);
    }
    expect(DOCS.createDoc.safeParse(viaJson([{ title: "Ata", parentType: "list", parentId: "lst_1" }])).success).toBe(false);
    expect(DOCS.createDoc.safeParse(viaJson([{ title: 1, parentType: "space", parentId: "spc_com" }])).success).toBe(false);
    expect(DOCS.createDoc.safeParse(viaJson([{ parentType: "space", parentId: "spc_com" }])).success).toBe(false);
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", { body: 5 }])).success).toBe(false);
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001"])).success).toBe(false);
    expect(DOCS.updateDoc.safeParse(viaJson(["dcm_000001", {}, "sobra"])).success).toBe(false);

    expect(DOCS.moveDoc.safeParse(viaJson(["dcm_000001", { parentType: "folder", parentId: "f", order: 0 }])).success).toBe(false);
    expect(DOCS.moveDoc.safeParse(viaJson(["dcm_000001", { parentType: "list", parentId: "l" }])).success).toBe(false);
    expect(DOCS.moveDoc.safeParse(viaJson(["dcm_000001"])).success).toBe(false);
    expect(DOCS.reorderDocs.safeParse(viaJson([{ type: "space", id: "s", extra: 1 }, []])).success).toBe(false);
    expect(DOCS.reorderDocs.safeParse(viaJson([{ type: "list", id: "l" }, []])).success).toBe(false);
    expect(DOCS.reorderDocs.safeParse(viaJson([null, []])).success).toBe(false);
    expect(DOCS.reorderDocs.safeParse(viaJson([{ type: "space", id: "s" }, [1]])).success).toBe(false);
    for (const nome of ["archiveDoc", "trashDoc", "restoreDoc"] as const) {
      expect(DOCS[nome].safeParse(viaJson([])).success).toBe(false);
      expect(DOCS[nome].safeParse(viaJson(["dcm_000001", "sobra"])).success).toBe(false);
      expect(DOCS[nome].safeParse(viaJson([5])).success).toBe(false);
    }
  });
});
