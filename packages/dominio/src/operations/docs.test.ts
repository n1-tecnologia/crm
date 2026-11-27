/**
 * Fase 19, plano 03 — as regras do Documento (D-19-01..13), afirmadas pelo RESULTADO da operação e pelo estado que ela
 * deixou, nunca por uma chamada. As recusas por versão e por teto provam o "sem efeito" com o retrato do estado inteiro
 * (`structuredClone`) tirado antes e comparado depois.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { effectiveLifecycleOfDoc } from "../derive";
import { buildSeed } from "../seed";
import type { DataState } from "../state";
import type { Doc } from "../types";
import { createDoc, FRASE_DE_CONFLITO_DO_DOC, LIMITE_DO_CORPO_DO_DOC, LIMITE_DO_TITULO_DO_DOC, recusaDeEditarDoc, updateDoc } from "./docs";
import { archiveContainer, createSpace, trashContainer } from "./structure";

const THIAGO = "mem_thiago";
const CONVIDADO = "mem_beatriz";
/** Membro ativo, não Convidado, que não alcança os Espaços privados (Marketing e Gestão). */
const SEM_ALCANCE = "mem_julia";
const ESPACO = "spc_com";
const PASTA = "fld_clientes";
const SUBPASTA = "fld_ativacao";

let state: DataState;
beforeEach(() => {
  state = buildSeed();
});

const doEspaco = { parentType: "space", parentId: ESPACO } as const;

/** Cria um Doc que precisa dar certo e devolve o registro vivo do estado. */
function novo(title: string, pai: { parentType: "space" | "folder"; parentId: string } = doEspaco): Doc {
  const r = createDoc(state, THIAGO, { title, ...pai });
  if (!r.ok) throw new Error(`createDoc: ${r.error}`);
  return r.value;
}

describe("createDoc — criar um Documento (D-19-01, D-19-02)", () => {
  it("apara o título, dá id dcm_, ordem do fim e carimbo do corpo igual à criação; não cria o corpo", () => {
    const r = createDoc(state, THIAGO, { title: "  Ata  ", ...doEspaco });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const doc = r.value;
    expect(doc.title).toBe("Ata");
    expect(doc.id).toMatch(/^dcm_[0-9a-z]{6}$/);
    expect(doc.order).toBe(0);
    expect(doc.lifecycle).toBe("ativo");
    expect(doc.updatedAt).toBe(doc.createdAt);
    expect(doc.updatedByMemberId).toBe(THIAGO);
    expect(doc.parentType).toBe("space");
    expect(doc.parentId).toBe(ESPACO);
    expect(state.docs).toEqual([doc]);
    expect(state.corposDeDoc).toEqual([]);
    expect(r.id).toBe(doc.id);

    expect(novo("Segundo").order).toBe(1);
  });

  it("registra 'Documento criado' com objectType doc", () => {
    const doc = novo("Ata");
    const registro = state.activity.find((a) => a.objectId === doc.id);
    expect(registro?.action).toBe("Documento criado");
    expect(registro?.objectType).toBe("doc");
    expect(registro?.objectName).toBe("Ata");
  });

  it("cria em Pasta e em Subpasta", () => {
    expect(novo("Na pasta", { parentType: "folder", parentId: PASTA }).parentId).toBe(PASTA);
    expect(novo("Na subpasta", { parentType: "folder", parentId: SUBPASTA }).parentId).toBe(SUBPASTA);
  });

  it("recusa título vazio, só espaços e de 121 caracteres; aceita 120", () => {
    expect(createDoc(state, THIAGO, { title: "", ...doEspaco })).toMatchObject({ ok: false, error: "Dê um título ao Documento." });
    expect(createDoc(state, THIAGO, { title: "   ", ...doEspaco }).ok).toBe(false);
    const longo = createDoc(state, THIAGO, { title: "x".repeat(LIMITE_DO_TITULO_DO_DOC + 1), ...doEspaco });
    expect(longo).toMatchObject({ ok: false, error: "O título do Documento passa de 120 caracteres." });
    expect(createDoc(state, THIAGO, { title: "x".repeat(LIMITE_DO_TITULO_DO_DOC), ...doEspaco }).ok).toBe(true);
    expect(state.docs).toHaveLength(1);
  });

  it("recusa título repetido no mesmo pai (caixa e espaços), mas aceita em outro pai", () => {
    novo("Ata");
    const repetido = createDoc(state, THIAGO, { title: "  ATA ", ...doEspaco });
    expect(repetido.ok).toBe(false);
    if (!repetido.ok) expect(repetido.error).toBe("Já existe um Documento chamado “ATA” aqui.");
    expect(createDoc(state, THIAGO, { title: "Ata", parentType: "folder", parentId: PASTA }).ok).toBe(true);
  });

  it("título de Documento na lixeira não conta", () => {
    const doc = novo("Ata");
    doc.lifecycle = "naLixeira";
    expect(createDoc(state, THIAGO, { title: "Ata", ...doEspaco }).ok).toBe(true);
  });

  it("recusa pai inexistente e pai efetivamente arquivado ou na lixeira", () => {
    expect(createDoc(state, THIAGO, { title: "x", parentType: "space", parentId: "spc_nao_existe" }).ok).toBe(false);
    expect(createDoc(state, THIAGO, { title: "x", parentType: "folder", parentId: "fld_nao_existe" }).ok).toBe(false);

    expect(archiveContainer(state, THIAGO, "folder", PASTA).ok).toBe(true);
    // a Subpasta está sob uma Pasta arquivada: efetivamente arquivada
    expect(createDoc(state, THIAGO, { title: "x", parentType: "folder", parentId: SUBPASTA }).ok).toBe(false);
    expect(createDoc(state, THIAGO, { title: "x", parentType: "folder", parentId: PASTA }).ok).toBe(false);

    expect(trashContainer(state, THIAGO, "space", "spc_ops").ok).toBe(true);
    expect(createDoc(state, THIAGO, { title: "x", parentType: "space", parentId: "spc_ops" }).ok).toBe(false);
    expect(state.docs).toEqual([]);
  });

  it("recusa Convidado, Membro que não está ativo e Membro que não alcança o pai", () => {
    const convidado = createDoc(state, CONVIDADO, { title: "x", ...doEspaco });
    expect(convidado.ok).toBe(false);

    const suspenso = state.members.find((m) => m.id === "mem_walter");
    if (!suspenso) throw new Error("sem mem_walter");
    suspenso.state = "suspenso";
    expect(createDoc(state, "mem_walter", { title: "x", ...doEspaco }).ok).toBe(false);

    expect(createDoc(state, SEM_ALCANCE, { title: "x", parentType: "space", parentId: "spc_gestao" }).ok).toBe(false);
    expect(createDoc(state, SEM_ALCANCE, { title: "x", ...doEspaco }).ok).toBe(true);
  });
});

describe("updateDoc — salvar o corpo e renomear (D-19-04, D-19-07, D-19-13)", () => {
  it("grava o corpo com o mesmo id, muda updatedAt e updatedByMemberId, não registra Atividade e não devolve o texto", () => {
    const doc = novo("Ata");
    const antes = state.activity.length;
    const baseAntes = doc.updatedAt;
    const r = updateDoc(state, "mem_rafael", doc.id, { body: "# Pauta\n\nSegredo da reunião", baseUpdatedAt: doc.updatedAt });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(state.corposDeDoc).toEqual([{ id: doc.id, text: "# Pauta\n\nSegredo da reunião" }]);
    expect(doc.updatedAt > baseAntes).toBe(true);
    expect(doc.updatedByMemberId).toBe("mem_rafael");
    expect(state.activity).toHaveLength(antes);
    expect(JSON.stringify(r.value)).not.toContain("Segredo");
    expect(r.value).toBe(doc);
  });

  it("um segundo salvamento troca o texto no mesmo registro de corpo (sem duplicar)", () => {
    const doc = novo("Ata");
    updateDoc(state, THIAGO, doc.id, { body: "um", baseUpdatedAt: doc.updatedAt });
    const r = updateDoc(state, THIAGO, doc.id, { body: "dois", baseUpdatedAt: doc.updatedAt });
    expect(r.ok).toBe(true);
    expect(state.corposDeDoc).toEqual([{ id: doc.id, text: "dois" }]);
  });

  it("versão-base diferente recusa com a frase exata, campo corpo, SEM efeito", () => {
    const doc = novo("Ata");
    expect(updateDoc(state, THIAGO, doc.id, { body: "primeiro", baseUpdatedAt: doc.updatedAt }).ok).toBe(true);
    const retrato = structuredClone(state);
    const r = updateDoc(state, "mem_rafael", doc.id, { body: "do outro lado", baseUpdatedAt: "2020-01-01T00:00:00.000Z" });
    expect(r).toEqual({ ok: false, error: "Este Documento foi alterado por outra pessoa. Recarregue para continuar.", field: "corpo" });
    expect(FRASE_DE_CONFLITO_DO_DOC).toBe("Este Documento foi alterado por outra pessoa. Recarregue para continuar.");
    expect(state).toEqual(retrato);
  });

  it("a base de antes do salvamento de outra pessoa é a velha: conflito mesmo no mesmo milissegundo", () => {
    const doc = novo("Ata");
    const velha = doc.updatedAt;
    expect(updateDoc(state, THIAGO, doc.id, { body: "a", baseUpdatedAt: velha }).ok).toBe(true);
    const r = updateDoc(state, "mem_rafael", doc.id, { body: "b", baseUpdatedAt: velha });
    expect(r.ok).toBe(false);
    expect(state.corposDeDoc[0]?.text).toBe("a");
  });

  it("body sem baseUpdatedAt também recusa sem efeito", () => {
    const doc = novo("Ata");
    const retrato = structuredClone(state);
    const r = updateDoc(state, THIAGO, doc.id, { body: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.field).toBe("corpo");
    expect(state).toEqual(retrato);
  });

  it("aceita 100.000 caracteres e recusa 100.001 sem efeito", () => {
    const doc = novo("Ata");
    const cheio = updateDoc(state, THIAGO, doc.id, { body: "a".repeat(LIMITE_DO_CORPO_DO_DOC), baseUpdatedAt: doc.updatedAt });
    expect(cheio.ok).toBe(true);
    const retrato = structuredClone(state);
    const r = updateDoc(state, THIAGO, doc.id, { body: "a".repeat(LIMITE_DO_CORPO_DO_DOC + 1), baseUpdatedAt: doc.updatedAt });
    expect(r).toEqual({ ok: false, error: "O Documento passa de 100.000 caracteres.", field: "corpo" });
    expect(state).toEqual(retrato);
  });

  it("{ title } renomeia com as regras do título, registra antes/depois e NÃO muda updatedAt", () => {
    const doc = novo("Ata");
    const outro = novo("Pauta");
    const carimbo = doc.updatedAt;
    const r = updateDoc(state, "mem_rafael", doc.id, { title: "  Ata de março " });
    expect(r.ok).toBe(true);
    expect(doc.title).toBe("Ata de março");
    expect(doc.updatedAt).toBe(carimbo);
    expect(doc.updatedByMemberId).toBe(THIAGO);
    const registro = state.activity.find((a) => a.objectId === doc.id && a.action === "Documento renomeado");
    expect(registro?.before).toBe("Ata");
    expect(registro?.after).toBe("Ata de março");
    expect(registro?.objectType).toBe("doc");

    expect(updateDoc(state, THIAGO, doc.id, { title: "  " }).ok).toBe(false);
    expect(updateDoc(state, THIAGO, doc.id, { title: "x".repeat(121) }).ok).toBe(false);
    const colide = updateDoc(state, THIAGO, doc.id, { title: "PAUTA" });
    expect(colide.ok).toBe(false);
    if (!colide.ok) expect(colide.error).toBe("Já existe um Documento chamado “PAUTA” aqui.");
    expect(outro.title).toBe("Pauta");
    // o próprio título, com outra caixa, não colide consigo mesmo
    expect(updateDoc(state, THIAGO, doc.id, { title: "ata de março" }).ok).toBe(true);
  });

  it("renomear e salvar juntos: o título e o corpo valem, só o corpo muda updatedAt", () => {
    const doc = novo("Ata");
    const r = updateDoc(state, THIAGO, doc.id, { title: "Nova", body: "texto", baseUpdatedAt: doc.updatedAt });
    expect(r.ok).toBe(true);
    expect(doc.title).toBe("Nova");
    expect(state.corposDeDoc[0]?.text).toBe("texto");
    expect(state.activity.filter((a) => a.objectId === doc.id).map((a) => a.action)).toEqual(["Documento renomeado", "Documento criado"]);
  });

  it("uma recusa do título não deixa o corpo gravado (toda conferência antes de qualquer mutação)", () => {
    const doc = novo("Ata");
    novo("Pauta");
    const retrato = structuredClone(state);
    const r = updateDoc(state, THIAGO, doc.id, { title: "Pauta", body: "texto", baseUpdatedAt: doc.updatedAt });
    expect(r.ok).toBe(false);
    expect(state).toEqual(retrato);
  });

  it("corpo igual ao atual: ok sem mudar updatedAt", () => {
    const doc = novo("Ata");
    expect(updateDoc(state, THIAGO, doc.id, { body: "texto", baseUpdatedAt: doc.updatedAt }).ok).toBe(true);
    const carimbo = doc.updatedAt;
    const r = updateDoc(state, THIAGO, doc.id, { body: "texto", baseUpdatedAt: carimbo });
    expect(r.ok).toBe(true);
    expect(doc.updatedAt).toBe(carimbo);
  });

  it("corpo vazio num Doc sem corpo não cria registro nem muda updatedAt", () => {
    const doc = novo("Ata");
    const carimbo = doc.updatedAt;
    expect(updateDoc(state, THIAGO, doc.id, { body: "", baseUpdatedAt: carimbo }).ok).toBe(true);
    expect(state.corposDeDoc).toEqual([]);
    expect(doc.updatedAt).toBe(carimbo);
  });

  it("nada a alterar recusa", () => {
    const doc = novo("Ata");
    expect(updateDoc(state, THIAGO, doc.id, {})).toMatchObject({ ok: false, error: "Nada a alterar no Documento." });
  });

  it("Doc inexistente e Doc de pai que o ator não alcança: a mesma frase", () => {
    const gestao = createDoc(state, THIAGO, { title: "Sigiloso", parentType: "space", parentId: "spc_gestao" });
    if (!gestao.ok) throw new Error(gestao.error);
    const inexistente = updateDoc(state, SEM_ALCANCE, "dcm_zzzzzz", { title: "x" });
    const escondido = updateDoc(state, SEM_ALCANCE, gestao.value.id, { title: "x" });
    expect(inexistente).toEqual({ ok: false, error: "Documento não encontrado." });
    expect(escondido).toEqual(inexistente);
  });

  it("Doc arquivado, na lixeira ou sob pai inativo recusa editar", () => {
    const doc = novo("Ata");
    doc.lifecycle = "arquivado";
    expect(updateDoc(state, THIAGO, doc.id, { title: "x" })).toMatchObject({ ok: false, error: "Este Documento está arquivado ou na lixeira: restaure-o antes de editar." });
    doc.lifecycle = "naLixeira";
    expect(updateDoc(state, THIAGO, doc.id, { title: "x" }).ok).toBe(false);

    doc.lifecycle = "ativo";
    expect(effectiveLifecycleOfDoc(state, doc.id)).toBe("ativo");
    expect(archiveContainer(state, THIAGO, "space", ESPACO).ok).toBe(true);
    expect(recusaDeEditarDoc(state, THIAGO, doc.id)).toBe("Este Documento está arquivado ou na lixeira: restaure-o antes de editar.");
  });

  it("recusaDeEditarDoc: Convidado e Membro sem alcance ao pai recusam; quem constrói passa", () => {
    const doc = novo("Ata");
    expect(recusaDeEditarDoc(state, THIAGO, doc.id)).toBeUndefined();
    expect(recusaDeEditarDoc(state, CONVIDADO, doc.id)).toBeDefined();
    const privado = createSpace(state, THIAGO, { name: "Só nós", isPrivate: true });
    if (!privado.ok) throw new Error(privado.error);
    const noPrivado = novo("Reservado", { parentType: "space", parentId: privado.value.id });
    expect(recusaDeEditarDoc(state, SEM_ALCANCE, noPrivado.id)).toBe("Documento não encontrado.");
    expect(updateDoc(state, CONVIDADO, doc.id, { title: "x" }).ok).toBe(false);
  });
});
