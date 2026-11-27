/**
 * Fase 19, plano 01 — o traçador: um Doc com corpo atravessa o estado e chega à estrutura do Membro SEM o corpo.
 * Os Docs entram por registro literal (as operações nascem no plano 19-03).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { memberReachesContainer } from "./derive";
import { estadoVisivelPara, visibilidadePara } from "./derive-visibilidade";
import { estruturaDoEstado, semInativos } from "./fatias-do-estado";
import { memberActor } from "./operations/activity";
import { createList } from "./operations/structure";
import { CP } from "./operations/financeiro-base";
import { buildSeed } from "./seed";
import type { DataState } from "./state";
import type { Doc } from "./types";

let state: DataState;
beforeEach(() => {
  state = buildSeed();
});

const AT = "2026-11-27T12:00:00.000Z";

/** Empurra um Doc ativo e o corpo dele no estado; o id é `dcm_` + 6 caracteres `[0-9a-z]`. */
function novoDoc(id: string, pai: { type: "space" | "folder"; id: string }, texto = "# Título"): Doc {
  const doc: Doc = {
    id,
    workspaceId: state.workspace.id,
    createdBy: memberActor("mem_thiago"),
    createdAt: AT,
    lifecycle: "ativo",
    title: `Doc ${id}`,
    parentType: pai.type,
    parentId: pai.id,
    order: state.docs.length + 1,
    updatedAt: AT,
    updatedByMemberId: "mem_thiago",
  };
  state.docs.push(doc);
  state.corposDeDoc.push({ id, text: texto });
  return doc;
}

/** Um Membro ativo que não alcança o Espaço dado (sem concessão e sem Tarefa que o nomeie). */
function semAcessoA(spaceId: string): string {
  const m = state.members.find((x) => x.state === "ativo" && !memberReachesContainer(state, x.id, "space", spaceId));
  if (!m) throw new Error("o seed precisa de um Membro ativo que não alcance o Espaço");
  return m.id;
}

describe("Doc no estado (Fase 19, D-19-01..03, D-19-09)", () => {
  it("o seed nasce sem Documento (D-15-13)", () => {
    expect(buildSeed().docs).toEqual([]);
    expect(buildSeed().corposDeDoc).toEqual([]);
  });

  it("quem alcança o Espaço recebe o Doc e o corpo em `visibilidadePara`", () => {
    const espaco = state.spaces[0]!;
    const doc = novoDoc("dcm_aaaaaa", { type: "space", id: espaco.id });
    const { estado } = visibilidadePara(state, "mem_thiago");
    expect(estado.docs.map((d) => d.id)).toEqual([doc.id]);
    expect(estado.corposDeDoc).toEqual([{ id: doc.id, text: "# Título" }]);
  });

  it("`semInativos` e `estruturaDoEstado` levam o Doc e nunca o corpo", () => {
    const espaco = state.spaces[0]!;
    const doc = novoDoc("dcm_aaaaaa", { type: "space", id: espaco.id });
    const visivel = estadoVisivelPara(state, "mem_thiago");
    const ativo = semInativos(visivel).estado;
    expect(ativo.docs.map((d) => d.id)).toEqual([doc.id]);
    expect(ativo.corposDeDoc).toEqual([]);
    const estrutura = estruturaDoEstado(ativo, "mem_thiago");
    expect(estrutura.docs.map((d) => d.id)).toEqual([doc.id]);
    expect(estrutura.corposDeDoc).toEqual([]);
  });

  it("o JSON da estrutura tem o mesmo tamanho com o corpo vazio e com o corpo de 100.000 caracteres", () => {
    const espaco = state.spaces[0]!;
    const doc = novoDoc("dcm_aaaaaa", { type: "space", id: espaco.id }, "");
    const tamanho = (): number => JSON.stringify(estruturaDoEstado(semInativos(estadoVisivelPara(state, "mem_thiago")).estado, "mem_thiago")).length;
    const vazio = tamanho();
    state.corposDeDoc.find((c) => c.id === doc.id)!.text = "x".repeat(100_000);
    expect(tamanho()).toBe(vazio);
  });

  it("o Doc de um Espaço que o Membro não alcança não sai: nem Doc, nem corpo, nem Atividade", () => {
    const membro = semAcessoA(CP.spaceId);
    const doc = novoDoc("dcm_bbbbbb", { type: "space", id: CP.spaceId }, "segredo-de-gestao");
    state.activity.push({
      id: "act_doc_teste",
      workspaceId: state.workspace.id,
      actor: memberActor("mem_thiago"),
      action: "Doc criado",
      objectType: "doc",
      objectId: doc.id,
      objectName: doc.title,
      at: AT,
      result: "ok",
    });
    const { estado, ocultos } = visibilidadePara(state, membro);
    expect(estado.docs.some((d) => d.id === doc.id)).toBe(false);
    expect(estado.corposDeDoc.some((c) => c.id === doc.id)).toBe(false);
    expect(JSON.stringify(estado)).not.toContain("segredo-de-gestao");
    expect(ocultos.has(doc.id)).toBe(true);
    expect(estado.activity.some((a) => a.objectId === doc.id)).toBe(false);
    // Quem alcança Gestão continua recebendo.
    expect(visibilidadePara(state, CP.financeiroId).estado.docs.some((d) => d.id === doc.id)).toBe(true);
  });

  it("o Doc pendurado no Espaço privado que o Membro vê só pelo caminho de uma Lista compartilhada NÃO sai (RN-ESP-15)", () => {
    const membro = semAcessoA(CP.spaceId);
    const nova = createList(state, CP.financeiroId, { name: "Compartilhada", parentType: "space", parentId: CP.spaceId });
    if (!nova.ok) throw new Error(nova.error);
    state.grants.push({
      id: "gr_teste_doc_compartilhada",
      workspaceId: state.workspace.id,
      subjectKind: "member",
      subjectId: membro,
      action: "ver",
      resourceType: "list",
      resourceId: nova.value.id,
      scope: "subarvore",
      origin: "compartilhamento",
      grantedBy: CP.financeiroId,
      grantedAt: AT,
    });
    const doc = novoDoc("dcm_cccccc", { type: "space", id: CP.spaceId });
    const { estado, ocultos } = visibilidadePara(state, membro);
    expect(estado.spaces.some((s) => s.id === CP.spaceId)).toBe(true);
    expect(estado.docs.some((d) => d.id === doc.id)).toBe(false);
    expect(estado.corposDeDoc.some((c) => c.id === doc.id)).toBe(false);
    expect(ocultos.has(doc.id)).toBe(true);
  });
});
