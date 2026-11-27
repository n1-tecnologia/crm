/**
 * O Documento de Espaço e Pasta (Fase 19): as regras que valem IGUAIS na tela e no servidor.
 *
 * Decisões que este arquivo implementa (19-CONTEXT.md):
 *  - D-19-01: sete operações (`createDoc`, `updateDoc`, `moveDoc`, `reorderDocs`, `archiveDoc`, `trashDoc`, `restoreDoc`).
 *  - D-19-02: título aparado, não vazio, até 120 caracteres, único entre os Docs do mesmo pai fora da lixeira (sem
 *    diferença de caixa, pt-BR); o pai é só Espaço ou Pasta (inclusive Subpasta); o id é `dcm_` + 6 caracteres, porque o
 *    prefixo `doc` já é do Documento de Conhecimento (`KnowledgeDocument`).
 *  - D-19-04: o corpo aceita 100.000 caracteres (contados por `.length`, unidades UTF-16) e recusa mais, sem efeito.
 *  - D-19-07: `updateDoc` com `body` exige `baseUpdatedAt` e recusa SEM EFEITO quando ele difere do `updatedAt` do Doc.
 *    É a primeira operação do domínio que recebe uma versão-base: a trava do Espaço em `executar()` serializa as gravações,
 *    e é esta conferência que impede a segunda de sobrescrever em silêncio a primeira.
 *  - D-19-08: toda escrita exige `mayBuild` no pai (Membro ativo, não Convidado, que alcança o pai). Doc que o ator não
 *    alcança responde "Documento não encontrado.", a mesma frase de inexistente (RN-ESP-15).
 *  - D-19-10: a ordem do Doc é o terceiro grupo de irmãos de um pai (depois de Pastas e Listas).
 *  - D-19-11: a lixeira do Espaço e da Pasta leva os Docs junto com a mesma marca (ver `structure.ts`).
 *  - D-19-13: a Atividade registra só os seis gestos (criar, renomear, mover, arquivar, lixeira, restaurar); salvar o corpo
 *    e reordenar não registram nada.
 *
 * Decisões do planejador, travadas aqui e trocáveis pelo dono:
 *  - A1: `trashDoc` e `restoreDoc` exigem `mayBuild` no pai (quem constrói no pai manda o Doc à lixeira), não `excluir`
 *    como o contêiner.
 *  - A2: `restoreDoc` também desarquiva (não existe `unarchiveDoc`).
 *  - A3: `updatedAt` e `updatedByMemberId` são o carimbo só do CORPO: renomear, mover e arquivar não os mudam.
 *
 * Nenhuma operação devolve o corpo em `value`: o texto nunca viaja pela resposta de `POST /operacoes/:nome`.
 */

import { docsOrdenados, effectiveLifecycleOfContainer, effectiveLifecycleOfDoc, memberReachesContainer, memberReachesDoc } from "../derive";
import { fail, ok, type DataState, type OperationResult } from "../state";
import type { Doc, Id } from "../types";
import { memberActor, nextId, recordActivity } from "./activity";
import { mayBuild, nameTaken, proximaOrdem } from "./structure";

export const LIMITE_DO_TITULO_DO_DOC = 120;
export const LIMITE_DO_CORPO_DO_DOC = 100_000;
/** D-19-07 — texto exato; a tela o mostra como veio. */
export const FRASE_DE_CONFLITO_DO_DOC = "Este Documento foi alterado por outra pessoa. Recarregue para continuar.";

const NAO_ENCONTRADO = "Documento não encontrado.";

export interface CreateDocInput {
  readonly title: string;
  readonly parentType: "space" | "folder";
  readonly parentId: Id;
}

export interface UpdateDocInput {
  readonly title?: string;
  readonly body?: string;
  /** O `updatedAt` do Doc que a pessoa estava editando; obrigatório com `body` (D-19-07). */
  readonly baseUpdatedAt?: string;
}

const now = (): string => new Date().toISOString();

/** O nome do pai para a Atividade; o id quando ele já não existe. */
function nomeDoPai(state: DataState, type: "space" | "folder", id: Id): string {
  const pai = type === "space" ? state.spaces.find((s) => s.id === id) : state.folders.find((f) => f.id === id);
  return pai?.name ?? id;
}

/** O Doc que o ator alcança. Ausente OU pai que ele não alcança: a mesma frase (RN-ESP-15, T-19-12). */
function acharDoc(state: DataState, actingMemberId: Id, docId: Id): Doc | string {
  const doc = state.docs.find((d) => d.id === docId);
  if (!doc || !memberReachesDoc(state, actingMemberId, docId)) return NAO_ENCONTRADO;
  return doc;
}

/** Os irmãos entre os quais o título é único (D-19-02), sem o próprio, no formato que `nameTaken` lê. */
function titulosDosIrmaos(state: DataState, pai: { readonly type: "space" | "folder"; readonly id: Id }, semId?: Id): Array<{ name: string; lifecycle: string }> {
  return docsOrdenados(state, pai)
    .filter((d) => d.id !== semId)
    .map((d) => ({ name: d.title, lifecycle: d.lifecycle }));
}

/** O título aparado, ou a frase da recusa. `semId` exclui o próprio Doc da conferência de repetição. */
function validarTitulo(state: DataState, bruto: string, pai: { readonly type: "space" | "folder"; readonly id: Id }, semId?: Id): { readonly titulo: string } | { readonly erro: string } {
  const titulo = bruto.trim();
  if (!titulo) return { erro: "Dê um título ao Documento." };
  if (titulo.length > LIMITE_DO_TITULO_DO_DOC) return { erro: `O título do Documento passa de ${LIMITE_DO_TITULO_DO_DOC} caracteres.` };
  if (nameTaken(titulosDosIrmaos(state, pai, semId), titulo)) return { erro: `Já existe um Documento chamado “${titulo}” aqui.` };
  return { titulo };
}

/**
 * D-19-08 (A1) — a recusa do ciclo de vida do Doc (arquivar, lixeira, restaurar): achar o Doc e `mayBuild` no pai.
 * Exportada para a tela desligar o item com a mesma frase.
 */
export function recusaDoCicloDoDoc(state: DataState, actingMemberId: Id, docId: Id): string | undefined {
  const doc = acharDoc(state, actingMemberId, docId);
  if (typeof doc === "string") return doc;
  return mayBuild(state, actingMemberId, { type: doc.parentType, id: doc.parentId });
}

/**
 * A recusa de editar (renomear, salvar o corpo, mover a origem): a do ciclo mais "o Doc precisa estar efetivamente ativo".
 * Exportada para a tela desligar o editor e os itens com a mesma frase.
 */
export function recusaDeEditarDoc(state: DataState, actingMemberId: Id, docId: Id): string | undefined {
  const doc = acharDoc(state, actingMemberId, docId);
  if (typeof doc === "string") return doc;
  const recusa = mayBuild(state, actingMemberId, { type: doc.parentType, id: doc.parentId });
  if (recusa) return recusa;
  if (effectiveLifecycleOfDoc(state, docId) !== "ativo") return "Este Documento está arquivado ou na lixeira: restaure-o antes de editar.";
  return undefined;
}

/**
 * D-19-01/02 — cria o Doc no fim do grupo de Docs do pai. O corpo NÃO nasce aqui: o registro em `corposDeDoc` aparece na
 * primeira gravação, e a leitura devolve texto vazio enquanto isso. O pai precisa estar EFETIVAMENTE ativo (mais estrito
 * que `createList`, que olha só o ciclo próprio).
 */
export function createDoc(state: DataState, actingMemberId: Id, input: CreateDocInput): OperationResult<Doc> {
  const pai = { type: input.parentType, id: input.parentId } as const;
  const recusa = mayBuild(state, actingMemberId, pai);
  if (recusa) return fail(recusa);

  const existe = input.parentType === "space" ? state.spaces.some((s) => s.id === input.parentId) : state.folders.some((f) => f.id === input.parentId);
  if (!existe) return fail(input.parentType === "space" ? "Espaço não encontrado." : "Pasta não encontrada.");
  if (effectiveLifecycleOfContainer(state, pai.type, pai.id) !== "ativo") {
    return fail(input.parentType === "space" ? "Este Espaço não está ativo." : "Esta Pasta não está ativa.");
  }

  const titulo = validarTitulo(state, input.title, pai);
  if ("erro" in titulo) return fail(titulo.erro, "titulo");

  const at = now();
  const doc: Doc = {
    id: nextId("dcm"),
    workspaceId: state.workspace.id,
    createdBy: memberActor(actingMemberId),
    createdAt: at,
    lifecycle: "ativo",
    title: titulo.titulo,
    parentType: input.parentType,
    parentId: input.parentId,
    order: proximaOrdem(docsOrdenados(state, pai)),
    updatedAt: at,
    updatedByMemberId: actingMemberId,
  };
  state.docs.push(doc);

  recordActivity(state, {
    actor: memberActor(actingMemberId),
    action: "Documento criado",
    objectType: "doc",
    objectId: doc.id,
    objectName: doc.title,
    detail: nomeDoPai(state, input.parentType, input.parentId),
    at,
  });
  return ok(doc, doc.id);
}

/**
 * D-19-04/07/13 — renomeia e/ou salva o corpo. TODA conferência vem antes de qualquer mutação, então uma recusa deixa o
 * estado idêntico ao de antes (é o que o teste de retrato prova). O corpo só muda `updatedAt` e `updatedByMemberId`
 * (A3) e não registra Atividade; o título registra "Documento renomeado" e não toca o carimbo. Devolve o `Doc`, nunca o
 * texto.
 */
export function updateDoc(state: DataState, actingMemberId: Id, docId: Id, input: UpdateDocInput): OperationResult<Doc> {
  const recusa = recusaDeEditarDoc(state, actingMemberId, docId);
  if (recusa) return fail(recusa);
  const doc = state.docs.find((d) => d.id === docId) as Doc;

  if (input.title === undefined && input.body === undefined) return fail("Nada a alterar no Documento.");

  if (input.body !== undefined) {
    if (input.baseUpdatedAt === undefined) return fail("Envie a versão do Documento que você está editando.", "corpo");
    if (input.baseUpdatedAt !== doc.updatedAt) return fail(FRASE_DE_CONFLITO_DO_DOC, "corpo");
    if (input.body.length > LIMITE_DO_CORPO_DO_DOC) return fail("O Documento passa de 100.000 caracteres.", "corpo");
  }

  let novoTitulo: string | undefined;
  if (input.title !== undefined) {
    const titulo = validarTitulo(state, input.title, { type: doc.parentType, id: doc.parentId }, doc.id);
    if ("erro" in titulo) return fail(titulo.erro, "titulo");
    if (titulo.titulo !== doc.title) novoTitulo = titulo.titulo;
  }

  const corpo = state.corposDeDoc.find((c) => c.id === doc.id);
  const textoAtual = corpo?.text ?? "";
  const corpoMudou = input.body !== undefined && input.body !== textoAtual;

  if (novoTitulo !== undefined) {
    const antes = doc.title;
    doc.title = novoTitulo;
    recordActivity(state, {
      actor: memberActor(actingMemberId),
      action: "Documento renomeado",
      objectType: "doc",
      objectId: doc.id,
      objectName: doc.title,
      before: antes,
      after: novoTitulo,
    });
  }

  if (corpoMudou && input.body !== undefined) {
    if (corpo) corpo.text = input.body;
    else state.corposDeDoc.push({ id: doc.id, text: input.body });
    // O carimbo é a versão que a próxima gravação tem de trazer: nunca igual à anterior, nem no mesmo milissegundo.
    const agora = now();
    doc.updatedAt = agora > doc.updatedAt ? agora : new Date(Date.parse(doc.updatedAt) + 1).toISOString();
    doc.updatedByMemberId = actingMemberId;
  }
  return ok(doc);
}

/** Para onde um Doc se move: um Espaço, uma Pasta ou uma Subpasta. */
export interface DestinoDoDoc {
  readonly parentType: "space" | "folder";
  readonly parentId: Id;
}

/**
 * A recusa de mover (molde `recusarMover` de `structure.ts`, sem as regras de Subpasta nem de estrutura fixa): a origem
 * por `recusaDeEditarDoc`; o destino precisa existir E ser alcançado pelo ator, com a MESMA frase para os dois casos
 * (RN-ESP-15, T-19-12), estar efetivamente ativo e aceitar o ator em `mayBuild`; o título não pode repetir no destino.
 * Exportada para a tela desligar "Mover para…" com a mesma frase.
 */
export function recusaDeMoverDoc(state: DataState, actingMemberId: Id, docId: Id, destino: DestinoDoDoc): string | undefined {
  const origem = recusaDeEditarDoc(state, actingMemberId, docId);
  if (origem) return origem;
  const doc = state.docs.find((d) => d.id === docId) as Doc;

  const existe = destino.parentType === "space" ? state.spaces.some((s) => s.id === destino.parentId) : state.folders.some((f) => f.id === destino.parentId);
  if (!existe || !memberReachesContainer(state, actingMemberId, destino.parentType, destino.parentId)) return "Destino não encontrado.";
  if (doc.parentType === destino.parentType && doc.parentId === destino.parentId) return "Já está aqui.";
  if (effectiveLifecycleOfContainer(state, destino.parentType, destino.parentId) !== "ativo") return "O destino não está ativo.";
  const alvo = { type: destino.parentType, id: destino.parentId } as const;
  const construir = mayBuild(state, actingMemberId, alvo);
  if (construir) return construir;
  if (nameTaken(titulosDosIrmaos(state, alvo, doc.id), doc.title)) {
    return `Já existe um Documento chamado “${doc.title}” no destino. Renomeie-o antes de mover.`;
  }
  return undefined;
}

/**
 * Move o Doc para o fim do grupo de Docs do destino (a origem não é renumerada: buracos não importam, `proximaOrdem` usa
 * o maior mais um e `reorderDocs` renumera). Registra "Documento movido" com o nome do pai antes e depois; não muda o
 * carimbo do corpo (A3).
 */
export function moveDoc(state: DataState, actingMemberId: Id, docId: Id, destino: DestinoDoDoc): OperationResult<Doc> {
  const recusa = recusaDeMoverDoc(state, actingMemberId, docId, destino);
  if (recusa) return fail(recusa);
  const doc = state.docs.find((d) => d.id === docId) as Doc;

  const antes = nomeDoPai(state, doc.parentType, doc.parentId);
  const ordem = proximaOrdem(docsOrdenados(state, { type: destino.parentType, id: destino.parentId }));
  doc.parentType = destino.parentType;
  doc.parentId = destino.parentId;
  doc.order = ordem;
  recordActivity(state, {
    actor: memberActor(actingMemberId),
    action: "Documento movido",
    objectType: "doc",
    objectId: doc.id,
    objectName: doc.title,
    before: antes,
    after: nomeDoPai(state, destino.parentType, destino.parentId),
  });
  return ok(doc, doc.id);
}

/**
 * A recusa de reordenar os Docs de um pai (molde `recusaDeReordenar`): o pai existe e o ator o alcança (a mesma frase
 * para os dois), está efetivamente ativo, e o ator constrói nele. É a frase que desliga Subir/Descer na tela.
 */
export function recusaDeReordenarDocs(state: DataState, actingMemberId: Id, pai: { readonly type: "space" | "folder"; readonly id: Id }): string | undefined {
  const existe = pai.type === "space" ? state.spaces.some((s) => s.id === pai.id) : state.folders.some((f) => f.id === pai.id);
  if (!existe || !memberReachesContainer(state, actingMemberId, pai.type, pai.id)) return pai.type === "space" ? "Espaço não encontrado." : "Pasta não encontrada.";
  if (effectiveLifecycleOfContainer(state, pai.type, pai.id) !== "ativo") return pai.type === "space" ? "Este Espaço não está ativo." : "Esta Pasta não está ativa.";
  return mayBuild(state, actingMemberId, pai);
}

/**
 * D-19-10 — reordena o grupo de Docs de UM pai (o terceiro grupo, depois de Pastas e Listas). Como em
 * `reorderContainers` (A3 do 10): o estado de um Membro é um recorte e a operação roda na cópia dele antes de rodar no
 * Espaço inteiro, então recebe os ids que o Membro VÊ, reocupa as vagas deles na sequência recebida e deixa os não
 * citados onde estavam; o grupo inteiro é regravado de 0 a n-1. Sem Atividade (D-19-13). Devolve a sequência nova só com
 * os ids que o ator alcança (T-19-13).
 */
export function reorderDocs(state: DataState, actingMemberId: Id, pai: { readonly type: "space" | "folder"; readonly id: Id }, ids: readonly Id[]): OperationResult<readonly Id[]> {
  const recusa = recusaDeReordenarDocs(state, actingMemberId, pai);
  if (recusa) return fail(recusa);
  if (ids.length === 0) return fail("Nada a reordenar.");
  if (new Set(ids).size !== ids.length) return fail("Um Documento aparece duas vezes na ordem.");

  const grupo = docsOrdenados(state, pai);
  const noGrupo = new Set(grupo.map((d) => d.id));
  for (const id of ids) {
    const doc = state.docs.find((d) => d.id === id);
    if (!doc || !memberReachesDoc(state, actingMemberId, id)) return fail(NAO_ENCONTRADO);
    if (!noGrupo.has(id)) return fail(`${doc.title} não pertence a este grupo.`);
  }

  const citados = new Set(ids);
  const vagas = grupo.flatMap((d, i) => (citados.has(d.id) ? [i] : []));
  const nova: Doc[] = [...grupo];
  vagas.forEach((vaga, i) => {
    nova[vaga] = grupo.find((d) => d.id === ids[i]) as Doc;
  });
  nova.forEach((d, i) => {
    d.order = i;
  });
  return ok(nova.filter((d) => memberReachesDoc(state, actingMemberId, d.id)).map((d) => d.id));
}

/** `ativo` → `arquivado` no estado próprio (molde `archiveContainer`). Vale sob pai arquivado; na lixeira, recusa. */
export function archiveDoc(state: DataState, actingMemberId: Id, docId: Id): OperationResult<Doc> {
  const recusa = recusaDoCicloDoDoc(state, actingMemberId, docId);
  if (recusa) return fail(recusa);
  const doc = state.docs.find((d) => d.id === docId) as Doc;
  if (doc.lifecycle === "naLixeira") return fail("Documento na lixeira: restaure antes de arquivar.");
  if (doc.lifecycle === "arquivado") return ok(doc);

  const at = now();
  doc.lifecycle = "arquivado";
  doc.archivedAt = at;
  recordActivity(state, { actor: memberActor(actingMemberId), action: "Documento arquivado", objectType: "doc", objectId: doc.id, objectName: doc.title, at });
  return ok(doc, doc.id);
}

/**
 * Manda o Doc à lixeira guardando o ciclo anterior e a marca `trashedAt` (B43). A cascata do Espaço e da Pasta usa a
 * mesma marca (D-19-11); aqui é o gesto do próprio Doc. Já na lixeira: `ok` sem nada.
 */
export function trashDoc(state: DataState, actingMemberId: Id, docId: Id): OperationResult<Doc> {
  const recusa = recusaDoCicloDoDoc(state, actingMemberId, docId);
  if (recusa) return fail(recusa);
  const doc = state.docs.find((d) => d.id === docId) as Doc;
  if (doc.lifecycle === "naLixeira") return ok(doc);

  const at = now();
  doc.lifecycleBeforeTrash = doc.lifecycle === "arquivado" ? "arquivado" : "ativo";
  doc.lifecycle = "naLixeira";
  doc.trashedAt = at;
  recordActivity(state, { actor: memberActor(actingMemberId), action: "Documento enviado à lixeira", objectType: "doc", objectId: doc.id, objectName: doc.title, at });
  return ok(doc, doc.id);
}

/**
 * Restaura (A2: também desarquiva, não há `unarchiveDoc`). Da lixeira volta ao ciclo que tinha (nunca força `ativo`);
 * recusa se o pai está na lixeira por estado próprio (restaure o contêiner antes) ou se o título colide com um irmão
 * vivo. `ativo`: `ok` sem nada.
 */
export function restoreDoc(state: DataState, actingMemberId: Id, docId: Id): OperationResult<Doc> {
  const recusa = recusaDoCicloDoDoc(state, actingMemberId, docId);
  if (recusa) return fail(recusa);
  const doc = state.docs.find((d) => d.id === docId) as Doc;
  if (doc.lifecycle === "ativo") return ok(doc);

  if (doc.lifecycle === "arquivado") {
    doc.lifecycle = "ativo";
    delete doc.archivedAt;
  } else {
    const pai = doc.parentType === "space" ? state.spaces.find((s) => s.id === doc.parentId) : state.folders.find((f) => f.id === doc.parentId);
    if (!pai) return fail("O contêiner que o continha já não existe.");
    if (pai.lifecycle === "naLixeira") return fail(`${pai.name} está na lixeira. Restaure o contêiner antes.`);
    if (nameTaken(titulosDosIrmaos(state, { type: doc.parentType, id: doc.parentId }, doc.id), doc.title)) {
      return fail(`Já existe um Documento chamado “${doc.title}” aqui. Renomeie-o antes de restaurar.`, "titulo");
    }
    doc.lifecycle = doc.lifecycleBeforeTrash ?? "ativo";
    delete doc.lifecycleBeforeTrash;
    delete doc.trashedAt;
  }
  recordActivity(state, { actor: memberActor(actingMemberId), action: "Documento restaurado", objectType: "doc", objectId: doc.id, objectName: doc.title, after: doc.lifecycle });
  return ok(doc, doc.id);
}
