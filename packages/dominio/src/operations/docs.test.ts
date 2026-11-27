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
import {
  archiveDoc,
  createDoc,
  FRASE_DE_CONFLITO_DO_DOC,
  LIMITE_DO_CORPO_DO_DOC,
  LIMITE_DO_TITULO_DO_DOC,
  moveDoc,
  recusaDeEditarDoc,
  recusaDeMoverDoc,
  recusaDeReordenarDocs,
  recusaDoCicloDoDoc,
  reorderDocs,
  restoreDoc,
  trashDoc,
  updateDoc,
} from "./docs";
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

const ids = (docs: readonly Doc[]): string[] => docs.map((d) => d.id);
const ordemDe = (pai: { type: "space" | "folder"; id: string }): string[] =>
  state.docs
    .filter((d) => d.parentType === pai.type && d.parentId === pai.id)
    .sort((a, b) => a.order - b.order)
    .map((d) => d.title);

describe("moveDoc — mover para outro Espaço, Pasta ou Subpasta (D-19-01, D-19-08)", () => {
  it("move para o fim do destino, registra antes/depois com o nome dos pais e não muda updatedAt", () => {
    const doc = novo("Ata");
    novo("Já no destino", { parentType: "space", parentId: "spc_ops" });
    const carimbo = doc.updatedAt;
    const r = moveDoc(state, THIAGO, doc.id, { parentType: "space", parentId: "spc_ops" });
    expect(r.ok).toBe(true);
    expect(doc.parentId).toBe("spc_ops");
    expect(doc.order).toBe(1);
    expect(doc.updatedAt).toBe(carimbo);
    const registro = state.activity.find((a) => a.objectId === doc.id && a.action === "Documento movido");
    expect(registro?.before).toBe("Comercial");
    expect(registro?.after).toBe("Entrega");
    expect(registro?.objectType).toBe("doc");
  });

  it("move para Pasta e para Subpasta", () => {
    const doc = novo("Ata");
    expect(moveDoc(state, THIAGO, doc.id, { parentType: "folder", parentId: PASTA }).ok).toBe(true);
    expect(doc.parentType).toBe("folder");
    expect(moveDoc(state, THIAGO, doc.id, { parentType: "folder", parentId: SUBPASTA }).ok).toBe(true);
    expect(doc.parentId).toBe(SUBPASTA);
  });

  it("recusa o mesmo pai, o destino inexistente e o que o ator não alcança com a MESMA frase", () => {
    const doc = novo("Ata");
    expect(moveDoc(state, THIAGO, doc.id, doEspaco)).toEqual({ ok: false, error: "Já está aqui." });
    const inexistente = moveDoc(state, SEM_ALCANCE, doc.id, { parentType: "space", parentId: "spc_nao_existe" });
    const escondido = moveDoc(state, SEM_ALCANCE, doc.id, { parentType: "space", parentId: "spc_gestao" });
    expect(inexistente).toEqual({ ok: false, error: "Destino não encontrado." });
    expect(escondido).toEqual(inexistente);
    expect(doc.parentId).toBe(ESPACO);
  });

  it("recusa destino efetivamente inativo e título já usado no destino", () => {
    const doc = novo("Ata");
    novo("Ata", { parentType: "space", parentId: "spc_ops" });
    const colide = moveDoc(state, THIAGO, doc.id, { parentType: "space", parentId: "spc_ops" });
    expect(colide).toEqual({ ok: false, error: "Já existe um Documento chamado “Ata” no destino. Renomeie-o antes de mover." });

    expect(archiveContainer(state, THIAGO, "space", "spc_mkt").ok).toBe(true);
    expect(moveDoc(state, THIAGO, doc.id, { parentType: "space", parentId: "spc_mkt" }).ok).toBe(false);
    expect(doc.parentId).toBe(ESPACO);
  });

  it("recusa Doc que não pode ser editado e quem não constrói no pai", () => {
    const doc = novo("Ata");
    expect(moveDoc(state, CONVIDADO, doc.id, { parentType: "space", parentId: "spc_ops" }).ok).toBe(false);
    expect(recusaDeMoverDoc(state, CONVIDADO, doc.id, { parentType: "space", parentId: "spc_ops" })).toBeDefined();
    doc.lifecycle = "arquivado";
    expect(moveDoc(state, THIAGO, doc.id, { parentType: "space", parentId: "spc_ops" }).ok).toBe(false);
    expect(recusaDeMoverDoc(state, THIAGO, "dcm_zzzzzz", { parentType: "space", parentId: "spc_ops" })).toBe("Documento não encontrado.");
  });

  it("não constrói no destino: Membro sem papel de construir recusa", () => {
    const doc = novo("Ata");
    const privado = createSpace(state, THIAGO, { name: "Só nós", isPrivate: true });
    if (!privado.ok) throw new Error(privado.error);
    // Júlia alcança Comercial (origem) mas não o privado: o destino some para ela
    expect(moveDoc(state, SEM_ALCANCE, doc.id, { parentType: "space", parentId: privado.value.id })).toEqual({ ok: false, error: "Destino não encontrado." });
  });
});

describe("reorderDocs — terceiro grupo de ordem do pai (D-19-10, D-19-13)", () => {
  const pai = { type: "space", id: ESPACO } as const;

  it("reordena só os Docs do pai, renumera de 0 a n-1, devolve a sequência e não registra Atividade", () => {
    const a = novo("A");
    const b = novo("B");
    const c = novo("C");
    const antes = state.activity.length;
    const r = reorderDocs(state, THIAGO, pai, [c.id, a.id, b.id]);
    expect(r).toEqual({ ok: true, value: [c.id, a.id, b.id] });
    expect(ordemDe(pai)).toEqual(["C", "A", "B"]);
    expect(state.docs.map((d) => d.order).sort()).toEqual([0, 1, 2]);
    expect(state.activity).toHaveLength(antes);
  });

  it("os não citados ficam na vaga; o grupo de Docs de outro pai não muda", () => {
    const a = novo("A");
    novo("B");
    const c = novo("C");
    const fora = novo("Fora", { parentType: "folder", parentId: PASTA });
    const ordemDeFora = fora.order;
    const r = reorderDocs(state, THIAGO, pai, [c.id, a.id]);
    expect(r.ok).toBe(true);
    expect(ordemDe(pai)).toEqual(["C", "B", "A"]);
    expect(fora.order).toBe(ordemDeFora);
  });

  it("renumera um grupo com ordem repetida (dado antigo)", () => {
    const a = novo("A");
    const b = novo("B");
    a.order = 5;
    b.order = 5;
    expect(reorderDocs(state, THIAGO, pai, [b.id, a.id]).ok).toBe(true);
    expect(state.docs.map((d) => d.order).sort()).toEqual([0, 1]);
  });

  it("recusa vazio, id repetido, id inexistente e id de outro pai", () => {
    const a = novo("A");
    const fora = novo("Fora", { parentType: "folder", parentId: PASTA });
    expect(reorderDocs(state, THIAGO, pai, [])).toEqual({ ok: false, error: "Nada a reordenar." });
    expect(reorderDocs(state, THIAGO, pai, [a.id, a.id]).ok).toBe(false);
    expect(reorderDocs(state, THIAGO, pai, ["dcm_zzzzzz"])).toEqual({ ok: false, error: "Documento não encontrado." });
    expect(reorderDocs(state, THIAGO, pai, [fora.id])).toEqual({ ok: false, error: "Fora não pertence a este grupo." });
  });

  it("recusaDeReordenarDocs: pai inexistente ou não alcançado, pai inativo, Convidado", () => {
    expect(recusaDeReordenarDocs(state, THIAGO, pai)).toBeUndefined();
    const inexistente = recusaDeReordenarDocs(state, SEM_ALCANCE, { type: "space", id: "spc_nao_existe" });
    expect(inexistente).toBe("Espaço não encontrado.");
    expect(recusaDeReordenarDocs(state, SEM_ALCANCE, { type: "space", id: "spc_gestao" })).toBe(inexistente);
    expect(recusaDeReordenarDocs(state, CONVIDADO, pai)).toBeDefined();
    expect(archiveContainer(state, THIAGO, "folder", PASTA).ok).toBe(true);
    expect(recusaDeReordenarDocs(state, THIAGO, { type: "folder", id: SUBPASTA })).toBe("Esta Pasta não está ativa.");
    const a = novo("A");
    expect(reorderDocs(state, THIAGO, { type: "folder", id: PASTA }, [a.id]).ok).toBe(false);
  });
});

describe("archiveDoc, trashDoc e restoreDoc — ciclo de vida do Documento (D-19-13, A1, A2)", () => {
  it("arquiva: ativo vira arquivado com archivedAt, registra e não toca o carimbo do corpo", () => {
    const doc = novo("Ata");
    const carimbo = doc.updatedAt;
    expect(archiveDoc(state, "mem_rafael", doc.id).ok).toBe(true);
    expect(doc.lifecycle).toBe("arquivado");
    expect(doc.archivedAt).toBeDefined();
    expect(doc.updatedAt).toBe(carimbo);
    expect(state.activity[0]).toMatchObject({ action: "Documento arquivado", objectType: "doc", objectId: doc.id });

    const n = state.activity.length;
    expect(archiveDoc(state, THIAGO, doc.id).ok).toBe(true);
    expect(state.activity).toHaveLength(n);
  });

  it("arquivar Doc na lixeira recusa", () => {
    const doc = novo("Ata");
    trashDoc(state, THIAGO, doc.id);
    expect(archiveDoc(state, THIAGO, doc.id)).toEqual({ ok: false, error: "Documento na lixeira: restaure antes de arquivar." });
  });

  it("lixeira: guarda o ciclo anterior e a marca, registra, e repetir não faz nada", () => {
    const doc = novo("Ata");
    expect(trashDoc(state, THIAGO, doc.id).ok).toBe(true);
    expect(doc.lifecycle).toBe("naLixeira");
    expect(doc.lifecycleBeforeTrash).toBe("ativo");
    expect(doc.trashedAt).toBeDefined();
    expect(state.activity[0]?.action).toBe("Documento enviado à lixeira");
    const n = state.activity.length;
    expect(trashDoc(state, THIAGO, doc.id).ok).toBe(true);
    expect(state.activity).toHaveLength(n);

    const arquivado = novo("Outro");
    archiveDoc(state, THIAGO, arquivado.id);
    trashDoc(state, THIAGO, arquivado.id);
    expect(arquivado.lifecycleBeforeTrash).toBe("arquivado");
  });

  it("restaura da lixeira ao ciclo que tinha e do arquivado a ativo (A2), registrando 'Documento restaurado'", () => {
    const doc = novo("Ata");
    archiveDoc(state, THIAGO, doc.id);
    expect(restoreDoc(state, THIAGO, doc.id).ok).toBe(true);
    expect(doc.lifecycle).toBe("ativo");
    expect(doc.archivedAt).toBeUndefined();
    expect(state.activity[0]).toMatchObject({ action: "Documento restaurado", after: "ativo" });

    archiveDoc(state, THIAGO, doc.id);
    trashDoc(state, THIAGO, doc.id);
    expect(restoreDoc(state, THIAGO, doc.id).ok).toBe(true);
    expect(doc.lifecycle).toBe("arquivado");
    expect(doc.lifecycleBeforeTrash).toBeUndefined();
    expect(doc.trashedAt).toBeUndefined();
    expect(state.activity[0]).toMatchObject({ action: "Documento restaurado", after: "arquivado" });

    const n = state.activity.length;
    const ativo = novo("Vivo");
    const m = state.activity.length;
    expect(restoreDoc(state, THIAGO, ativo.id).ok).toBe(true);
    expect(state.activity).toHaveLength(m);
    expect(m).toBe(n + 1);
  });

  it("restaurar recusa quando o pai está na lixeira por estado próprio ou o título colide com um irmão vivo", () => {
    const doc = novo("Ata");
    trashDoc(state, THIAGO, doc.id);
    novo("ata");
    expect(restoreDoc(state, THIAGO, doc.id)).toEqual({ ok: false, error: "Já existe um Documento chamado “Ata” aqui. Renomeie-o antes de restaurar.", field: "titulo" });
    expect(doc.lifecycle).toBe("naLixeira");

    const preso = novo("Preso", { parentType: "space", parentId: "spc_ops" });
    trashDoc(state, THIAGO, preso.id);
    expect(trashContainer(state, THIAGO, "space", "spc_ops").ok).toBe(true);
    expect(restoreDoc(state, THIAGO, preso.id)).toEqual({ ok: false, error: "Entrega está na lixeira. Restaure o contêiner antes." });
  });

  it("os três exigem mayBuild no pai: Convidado recusa, quem não alcança o pai recebe 'não encontrado'", () => {
    const doc = novo("Ata");
    for (const operacao of [archiveDoc, trashDoc, restoreDoc]) {
      expect(operacao(state, CONVIDADO, doc.id).ok).toBe(false);
    }
    const gestao = createDoc(state, THIAGO, { title: "Sigiloso", parentType: "space", parentId: "spc_gestao" });
    if (!gestao.ok) throw new Error(gestao.error);
    for (const operacao of [archiveDoc, trashDoc, restoreDoc]) {
      expect(operacao(state, SEM_ALCANCE, gestao.value.id)).toEqual({ ok: false, error: "Documento não encontrado." });
      expect(operacao(state, SEM_ALCANCE, "dcm_zzzzzz")).toEqual({ ok: false, error: "Documento não encontrado." });
    }
    expect(recusaDoCicloDoDoc(state, THIAGO, doc.id)).toBeUndefined();
    expect(recusaDoCicloDoDoc(state, CONVIDADO, doc.id)).toBeDefined();
    expect(gestao.value.lifecycle).toBe("ativo");
  });

  it("um Doc arquivado ainda se restaura mesmo sob pai arquivado (a recusa de ciclo não pede efetivo ativo)", () => {
    const doc = novo("Ata");
    archiveDoc(state, THIAGO, doc.id);
    expect(archiveContainer(state, THIAGO, "space", ESPACO).ok).toBe(true);
    expect(recusaDoCicloDoDoc(state, THIAGO, doc.id)).toBeUndefined();
    expect(restoreDoc(state, THIAGO, doc.id).ok).toBe(true);
    expect(ids(state.docs)).toEqual([doc.id]);
  });
});
