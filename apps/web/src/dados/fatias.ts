/**
 * O estado PARCIAL do store (Fase 18, Degrau 2, D-18-01): funções puras, sem React e sem rede.
 *
 * No modo `fatiado` o `DataState` do store tem a estrutura do Espaço (sem Tarefas além das compartilhadas) mais as
 * Tarefas das Listas que a Mary abriu (as "fatias") e as Tarefas avulsas que uma tela pediu por id. O servidor segue
 * operando sobre o Espaço inteiro, então o risco é só a cópia local. O contrato tem três peças:
 *
 *   - H1: quem oferece uma Tarefa por id garante antes do gesto (`garantirTarefa`), senão a cópia recusa por "não encontrada";
 *   - H2: o servidor é a autoridade — ele aceita ou recusa, e a recusa reverte o que a cópia aceitou;
 *   - H3: a diferença que o servidor devolve passa por `diferencaDasFatias` antes de `aplicarDiferenca`, para nunca criar
 *     uma Lista "meio carregada" (uma Tarefa de Lista que a tela não tem).
 *
 * O teto de memória (D-18-03) é o que impede o `structuredClone` de cada `run()` de voltar a custar o Espaço inteiro:
 * 94 ms no Node para as 6,5 mil Tarefas do relato, três a quatro vezes isso no navegador.
 */

import type { Diferenca, Ordens, RegistroGravado, RegistroRemovido } from "@n1/dominio";
import type { FatiaDoEstado } from "@n1/dominio/fatias-do-estado";
import type { DataState } from "@n1/dominio/state";
import type { ActivityRecord, Id, Task } from "@n1/dominio/types";

/**
 * Além da Lista aberta, quantas Listas o store guarda para a Mary voltar a elas sem rede. O clone do `run()` cresce com
 * o que está guardado: com as quatro Listas do relato guardadas o estado volta a ser quase o Espaço inteiro.
 */
export const LISTAS_GUARDADAS_ALEM_DA_ABERTA = 2;

/** O teto de Tarefas das Listas guardadas fora da aberta: passou disso, a menos usada sai mesmo com só duas guardadas. */
export const TETO_DE_TAREFAS_GUARDADAS = 4_000;

/** O teto de Tarefas avulsas (pedidas por id fora de qualquer Lista carregada); as que vieram com a estrutura não contam. */
export const TETO_DE_AVULSAS = 500;

/** `carregando` e `erro` não têm dados; `pronta` está atualizada; `obsoleta` tem dados de antes de uma revisão nova. */
export type SituacaoDaLista = "pronta" | "obsoleta" | "carregando" | "erro";

export interface FatiaDaLista {
  /** A revisão do Espaço em que a fatia foi lida. */
  readonly revisao: number;
  /** Um contador crescente (não um relógio): a Lista de maior valor é a mais recentemente usada. */
  readonly ultimoUso: number;
  readonly situacao: SituacaoDaLista;
  /** A frase do erro, quando `situacao === "erro"`. */
  readonly erro?: string;
}

export interface FatiasCarregadas {
  /** `inteiro`: o `DataState` é o do Espaço todo (o de hoje, e o das rotas públicas). `fatiado`: estrutura + fatias. */
  readonly modo: "inteiro" | "fatiado";
  readonly listas: ReadonlyMap<Id, FatiaDaLista>;
  /** Tarefas que estão no estado sem que a Lista delas esteja carregada: as da estrutura e as pedidas por id. */
  readonly avulsas: ReadonlySet<Id>;
  /** As avulsas que vieram com a estrutura (as "compartilhadas comigo"): a barra lateral as mostra, então o teto não as tira. */
  readonly compartilhadas: ReadonlySet<Id>;
  /** A Lista que a tela mostra agora: nunca é descartada. */
  readonly aberta?: Id | undefined;
  /** Uma fatia mais nova que a estrutura chegou: a estrutura é relida na próxima pergunta da revisão. */
  readonly estruturaObsoleta: boolean;
}

const SEM_IDS: ReadonlySet<Id> = new Set<Id>();

export function fatiasIniciais(modo: "inteiro" | "fatiado", compartilhadas: Iterable<Id> = []): FatiasCarregadas {
  const ids = new Set<Id>(compartilhadas);
  return { modo, listas: new Map(), avulsas: ids, compartilhadas: new Set(ids), estruturaObsoleta: false };
}

/** A Lista tem Tarefas no estado: `pronta` ou `obsoleta`. */
export function listaTemDados(fatia: FatiaDaLista): boolean {
  return fatia.situacao === "pronta" || fatia.situacao === "obsoleta";
}

/** As Listas cujas Tarefas estão no estado. */
export function listasComDados(fatias: FatiasCarregadas): Set<Id> {
  const ids = new Set<Id>();
  for (const [id, fatia] of fatias.listas) if (listaTemDados(fatia)) ids.add(id);
  return ids;
}

function ehAtividadeDeTarefa(registro: unknown): registro is ActivityRecord {
  return registro !== null && typeof registro === "object" && (registro as { objectType?: unknown }).objectType === "task";
}

/**
 * D-19-03 — o corpo do Documento nunca entra no estado confirmado da tela: ele só existe na cópia otimista de quem está
 * digitando, e quem o lê é `GET /docs/:docId/corpo`. O servidor já o corta da resposta de gravação (19-04); esta é a defesa
 * do lado da tela, para uma api que não corte e para os dois modos do store. Tira de `gravados` e de `removidos` os registros de
 * `corposDeDoc`, não muta a entrada e devolve o MESMO objeto quando não há nada a tirar.
 */
export function semCorposDeDoc(diferenca: Diferenca): Diferenca {
  const sobra = (r: { readonly colecao: string }): boolean => r.colecao !== "corposDeDoc";
  if (diferenca.gravados.every(sobra) && diferenca.removidos.every(sobra)) return diferenca;
  return { gravados: diferenca.gravados.filter(sobra), removidos: diferenca.removidos.filter(sobra) };
}

/**
 * H3 — a diferença do servidor, recortada pelo que o store tem:
 *   - Tarefa gravada só entra se a Lista dela está carregada ou se ela é avulsa;
 *   - Tarefa que o estado já tem, gravada com `listId` de Lista não carregada (e não avulsa), SAI do estado (vira
 *     remoção local, com a Atividade dela): foi movida para uma Lista que a tela não tem;
 *   - Atividade de Tarefa só entra se a Tarefa está no estado;
 *   - o resto entra sempre, e as remoções também.
 * O corpo do Documento (`corposDeDoc`) nunca passa (D-19-03). Não muta a entrada; no modo `inteiro` devolve a diferença como veio
 * (sem o corpo).
 */
export function diferencaDasFatias(entrada: Diferenca, fatias: FatiasCarregadas, confirmado: DataState): Diferenca {
  const diferenca = semCorposDeDoc(entrada);
  if (fatias.modo === "inteiro") return diferenca;
  const mexeEmTarefa = diferenca.gravados.some((g) => g.colecao === "tasks" || g.colecao === "activity");
  if (!mexeEmTarefa) return diferenca;

  const carregadas = listasComDados(fatias);
  const presentes = new Set<Id>();
  for (const t of confirmado.tasks) presentes.add(t.id);

  const aceitas = new Set<Id>();
  const movidas = new Set<Id>();
  const gravados: RegistroGravado[] = [];
  const atividades: RegistroGravado[] = [];
  const removidos: RegistroRemovido[] = [...diferenca.removidos];

  for (const gravado of diferenca.gravados) {
    if (gravado.colecao === "tasks") {
      const listId = (gravado.dados as Task).listId;
      if (carregadas.has(listId) || fatias.avulsas.has(gravado.id)) {
        gravados.push(gravado);
        aceitas.add(gravado.id);
      } else if (presentes.has(gravado.id)) {
        removidos.push({ colecao: "tasks", id: gravado.id });
        movidas.add(gravado.id);
      }
      continue;
    }
    if (gravado.colecao === "activity" && ehAtividadeDeTarefa(gravado.dados)) {
      atividades.push(gravado);
      continue;
    }
    gravados.push(gravado);
  }

  for (const gravado of atividades) {
    const objetoId = (gravado.dados as ActivityRecord).objectId;
    if (aceitas.has(objetoId) || (presentes.has(objetoId) && !movidas.has(objetoId))) gravados.push(gravado);
  }
  if (movidas.size > 0) {
    for (const a of confirmado.activity) {
      if (a.objectType === "task" && movidas.has(a.objectId)) removidos.push({ colecao: "activity", id: a.id });
    }
  }
  return { gravados, removidos };
}

/**
 * Quem é avulsa depois de aplicar `diferenca` (já filtrada): sai a que foi removida e a que entrou numa Lista carregada
 * (agora é da Lista, não avulsa). Devolve o MESMO conjunto quando nada mudou.
 */
export function avulsasAposDiferenca(fatias: FatiasCarregadas, diferenca: Diferenca): ReadonlySet<Id> {
  if (fatias.avulsas.size === 0) return fatias.avulsas;
  const carregadas = listasComDados(fatias);
  let proximas: Set<Id> | undefined;
  const tirar = (id: Id): void => {
    proximas ??= new Set(fatias.avulsas);
    proximas.delete(id);
  };
  for (const removido of diferenca.removidos) if (removido.colecao === "tasks" && fatias.avulsas.has(removido.id)) tirar(removido.id);
  for (const gravado of diferenca.gravados) {
    if (gravado.colecao === "tasks" && fatias.avulsas.has(gravado.id) && carregadas.has((gravado.dados as Task).listId)) tirar(gravado.id);
  }
  return proximas ?? fatias.avulsas;
}

/* ───────────────────────────── mesclar fatias em `confirmado` (mutação em lugar) ───────────────────────────── */

function ordemDe(ordens: Record<string, number>, id: Id): number {
  return ordens[id] ?? Number.MAX_SAFE_INTEGER;
}

/**
 * Troca, em lugar, parte de uma coleção: sai o que `remover` aponta e o que tem o id de um registro novo; entram os
 * novos, na posição da `ordem` (o que a fatia deu; sem ela, ao fim). Os registros que ficam mantêm a ordem relativa.
 * Uma passada sobre o array, sem `findIndex` por registro: a Lista de 6 mil Tarefas não pode custar O(N²).
 */
function substituirNaColecao<T extends { readonly id: Id }>(
  colecao: T[],
  ordens: Record<string, number>,
  remover: (registro: T) => boolean,
  novos: readonly T[],
  ordensNovas: Record<string, number> | undefined,
): void {
  const idsNovos = new Set<Id>(novos.map((n) => n.id));
  const mantidos: T[] = [];
  for (const registro of colecao) {
    if (idsNovos.has(registro.id)) continue;
    if (remover(registro)) {
      delete ordens[registro.id];
      continue;
    }
    mantidos.push(registro);
  }
  const ordenados = novos.map((registro) => ({ registro, ordem: ordensNovas?.[registro.id] ?? Number.MAX_SAFE_INTEGER })).sort((a, b) => a.ordem - b.ordem);

  const saida: T[] = [];
  let i = 0;
  for (const novo of ordenados) {
    while (i < mantidos.length) {
      const vizinho = mantidos[i];
      if (vizinho === undefined || ordemDe(ordens, vizinho.id) > novo.ordem) break;
      saida.push(vizinho);
      i += 1;
    }
    ordens[novo.registro.id] = novo.ordem;
    saida.push(novo.registro);
  }
  while (i < mantidos.length) {
    const resto = mantidos[i];
    if (resto !== undefined) saida.push(resto);
    i += 1;
  }
  colecao.length = 0;
  for (const registro of saida) colecao.push(registro);
}

function ordensDaColecao(ordens: Ordens, colecao: string): Record<string, number> {
  return (ordens[colecao] ??= {});
}

/**
 * Mescla a fatia de UMA Lista em `confirmado`: purga as Tarefas com aquele `listId` e a Atividade de Tarefa delas e
 * insere o que veio. As que a fatia traz com outro `listId` são as relacionadas (dependências, pai e raiz): ficam no
 * estado, e `deOutraLista` as devolve para o store decidir se são avulsas. Muta `confirmado` e `ordens` em lugar.
 *
 * `completas` (18-15) são as Tarefas que uma ficha aberta mantém "completas" (com a Atividade inteira, que veio pela
 * Tarefa por id): a fatia da Lista leva só "Status alterado", então a Atividade delas NÃO é purgada.
 */
export function mesclarFatiaDaLista(
  confirmado: DataState,
  ordens: Ordens,
  listId: Id,
  fatia: FatiaDoEstado,
  completas: ReadonlySet<Id> = SEM_IDS,
): { readonly daLista: readonly Id[]; readonly deOutraLista: readonly Id[] } {
  const tarefas = fatia.colecoes.tasks ?? [];
  const antes = new Set<Id>();
  for (const t of confirmado.tasks) if (t.listId === listId) antes.add(t.id);

  substituirNaColecao(confirmado.tasks as Task[], ordensDaColecao(ordens, "tasks"), (t) => t.listId === listId, tarefas, fatia.ordens.tasks);
  substituirNaColecao(
    confirmado.activity as ActivityRecord[],
    ordensDaColecao(ordens, "activity"),
    (a) => a.objectType === "task" && antes.has(a.objectId) && !completas.has(a.objectId),
    fatia.colecoes.activity ?? [],
    fatia.ordens.activity,
  );

  const daLista: Id[] = [];
  const deOutraLista: Id[] = [];
  for (const t of tarefas) (t.listId === listId ? daLista : deOutraLista).push(t.id);
  return { daLista, deOutraLista };
}

/**
 * Mescla a fatia de uma ou mais Tarefas pedidas por id (`GET /tarefas/:id`, `POST /tarefas/por-ids`). Nada é purgado,
 * a não ser a Atividade das Tarefas cuja Atividade a fatia traz (a ficha completa). Devolve os ids que ficam avulsos:
 * as Tarefas cuja Lista não está em `carregadas`.
 */
export function mesclarAvulsas(confirmado: DataState, ordens: Ordens, fatia: FatiaDoEstado, carregadas: ReadonlySet<Id> = SEM_IDS): readonly Id[] {
  const tarefas = fatia.colecoes.tasks ?? [];
  substituirNaColecao(confirmado.tasks as Task[], ordensDaColecao(ordens, "tasks"), () => false, tarefas, fatia.ordens.tasks);
  const atividade = fatia.colecoes.activity;
  if (atividade && atividade.length > 0) {
    const objetos = new Set<Id>(atividade.map((a) => a.objectId));
    substituirNaColecao(
      confirmado.activity as ActivityRecord[],
      ordensDaColecao(ordens, "activity"),
      (a) => a.objectType === "task" && objetos.has(a.objectId),
      atividade,
      fatia.ordens.activity,
    );
  }
  return tarefas.filter((t) => !carregadas.has(t.listId)).map((t) => t.id);
}

/**
 * O que uma ficha aberta precisa no estado além dela: os ancestrais (o caminho), as descendentes (as Subtarefas) e a
 * própria Tarefa. O teto de memória não tira nenhuma delas enquanto a ficha está aberta (18-15). `completas` vazio
 * devolve um conjunto vazio sem varrer o estado.
 */
export function tarefasDaFicha(confirmado: DataState, completas: ReadonlySet<Id>): Set<Id> {
  const protegidas = new Set<Id>();
  if (completas.size === 0) return protegidas;
  const porId = new Map<Id, Task>();
  const filhosDe = new Map<Id, Id[]>();
  for (const t of confirmado.tasks) {
    porId.set(t.id, t);
    if (t.parentTaskId === undefined) continue;
    const irmaos = filhosDe.get(t.parentTaskId);
    if (irmaos) irmaos.push(t.id);
    else filhosDe.set(t.parentTaskId, [t.id]);
  }
  for (const id of completas) {
    if (!porId.has(id)) continue;
    const pilha: Id[] = [id];
    for (let atual = pilha.pop(); atual !== undefined; atual = pilha.pop()) {
      if (protegidas.has(atual)) continue;
      protegidas.add(atual);
      for (const filho of filhosDe.get(atual) ?? []) pilha.push(filho);
    }
    for (let pai = porId.get(id)?.parentTaskId; pai !== undefined && !protegidas.has(pai); pai = porId.get(pai)?.parentTaskId) protegidas.add(pai);
  }
  return protegidas;
}

/** Tira Tarefas do estado (e a Atividade delas), em lugar. */
export function removerTarefas(confirmado: DataState, ordens: Ordens, ids: ReadonlySet<Id>): void {
  if (ids.size === 0) return;
  substituirNaColecao(confirmado.tasks as Task[], ordensDaColecao(ordens, "tasks"), (t) => ids.has(t.id), [], undefined);
  substituirNaColecao(confirmado.activity as ActivityRecord[], ordensDaColecao(ordens, "activity"), (a) => a.objectType === "task" && ids.has(a.objectId), [], undefined);
}

/**
 * A estrutura nova que o servidor devolveu, com o que o store já tinha de Tarefa: as das Listas com dados e as avulsas
 * que a estrutura não traz (as compartilhadas vêm nela), e a Atividade delas. `estrutura` e `ordensDaEstrutura` não são
 * mutados; as Tarefas de `anterior` entram na posição da `ordem` que o store já tinha.
 */
export function enxertarFatias(
  estrutura: DataState,
  ordensDaEstrutura: Ordens,
  anterior: DataState,
  ordensAnteriores: Ordens,
  fatias: FatiasCarregadas,
): { readonly data: DataState; readonly ordens: Ordens } {
  const carregadas = listasComDados(fatias);
  const daEstrutura = new Set<Id>(estrutura.tasks.map((t) => t.id));
  const guardadas = anterior.tasks.filter((t) => !daEstrutura.has(t.id) && (carregadas.has(t.listId) || fatias.avulsas.has(t.id)));
  const idsFinais = new Set<Id>([...daEstrutura, ...guardadas.map((t) => t.id)]);
  const atividadeGuardada = anterior.activity.filter((a) => a.objectType === "task" && idsFinais.has(a.objectId));

  const ordens: Ordens = { ...ordensDaEstrutura };
  const ordensDeTarefas: Record<string, number> = { ...(ordensDaEstrutura.tasks ?? {}) };
  const ordensDeAtividade: Record<string, number> = { ...(ordensDaEstrutura.activity ?? {}) };
  ordens.tasks = ordensDeTarefas;
  ordens.activity = ordensDeAtividade;

  const tasks = [...estrutura.tasks];
  const activity = [...estrutura.activity];
  substituirNaColecao(tasks, ordensDeTarefas, () => false, guardadas, subconjunto(ordensAnteriores.tasks, guardadas));
  substituirNaColecao(activity, ordensDeAtividade, () => false, atividadeGuardada, subconjunto(ordensAnteriores.activity, atividadeGuardada));
  return { data: { ...estrutura, tasks, activity }, ordens };
}

function subconjunto(ordens: Record<string, number> | undefined, registros: ReadonlyArray<{ readonly id: Id }>): Record<string, number> | undefined {
  if (!ordens) return undefined;
  const saida: Record<string, number> = {};
  for (const { id } of registros) {
    const ordem = ordens[id];
    if (ordem !== undefined) saida[id] = ordem;
  }
  return saida;
}

/* ───────────────────────────── o teto (D-18-03) ───────────────────────────── */

/**
 * As Listas a descartar para caber no teto: além da aberta, no máximo `LISTAS_GUARDADAS_ALEM_DA_ABERTA` Listas e
 * `TETO_DE_TAREFAS_GUARDADAS` Tarefas (a menos usada sai primeiro). Nunca descarta a aberta nem uma Lista citada por
 * gravação na fila (`idsCitadosNaFila`, ids de Lista); se só sobram protegidas, o teto fica excedido de propósito.
 */
export function aplicarTeto(fatias: FatiasCarregadas, contagemPorLista: ReadonlyMap<Id, number>, idsCitadosNaFila: ReadonlySet<Id> = SEM_IDS): Id[] {
  const candidatas = [...fatias.listas.entries()]
    .filter(([id, fatia]) => id !== fatias.aberta && listaTemDados(fatia))
    .sort((a, b) => a[1].ultimoUso - b[1].ultimoUso)
    .map(([id]) => id);
  const descartar: Id[] = [];
  let restantes = candidatas;
  const total = (): number => restantes.reduce((soma, id) => soma + (contagemPorLista.get(id) ?? 0), 0);
  while (restantes.length > LISTAS_GUARDADAS_ALEM_DA_ABERTA || total() > TETO_DE_TAREFAS_GUARDADAS) {
    const vitima = restantes.find((id) => !idsCitadosNaFila.has(id));
    if (vitima === undefined) break;
    descartar.push(vitima);
    restantes = restantes.filter((id) => id !== vitima);
  }
  return descartar;
}

/**
 * As avulsas a tirar para caber em `TETO_DE_AVULSAS` (as mais antigas primeiro). As compartilhadas e as `protegidas`
 * (citadas por gravação na fila ou pedidas agora) ficam.
 */
export function aplicarTetoDeAvulsas(fatias: FatiasCarregadas, protegidas: ReadonlySet<Id> = SEM_IDS): Id[] {
  const pedidas = [...fatias.avulsas].filter((id) => !fatias.compartilhadas.has(id));
  const tirar: Id[] = [];
  let sobram = pedidas.length;
  for (const id of pedidas) {
    if (sobram <= TETO_DE_AVULSAS) break;
    if (protegidas.has(id)) continue;
    tirar.push(id);
    sobram -= 1;
  }
  return tirar;
}

/** Quantas Tarefas há no estado por Lista (as das Listas com dados). */
export function contagemPorLista(confirmado: DataState): Map<Id, number> {
  const contagem = new Map<Id, number>();
  for (const t of confirmado.tasks) contagem.set(t.listId, (contagem.get(t.listId) ?? 0) + 1);
  return contagem;
}

/* ───────────────────────────── transições de `FatiasCarregadas` (puras) ───────────────────────────── */

/** As fatias com a Lista posta (ou trocada). */
export function comLista(fatias: FatiasCarregadas, listId: Id, fatia: FatiaDaLista): FatiasCarregadas {
  const listas = new Map(fatias.listas);
  listas.set(listId, fatia);
  return { ...fatias, listas };
}

/** As fatias sem a Lista. */
export function semLista(fatias: FatiasCarregadas, listId: Id): FatiasCarregadas {
  if (!fatias.listas.has(listId)) return fatias;
  const listas = new Map(fatias.listas);
  listas.delete(listId);
  return { ...fatias, listas };
}

/** Toda Lista `pronta` (menos `exceto`) vira `obsoleta`: tem os dados de antes de uma revisão nova do servidor. */
export function obsoletasExceto(fatias: FatiasCarregadas, exceto?: Id): FatiasCarregadas {
  let mudou = false;
  const listas = new Map<Id, FatiaDaLista>();
  for (const [id, fatia] of fatias.listas) {
    if (id !== exceto && fatia.situacao === "pronta") {
      listas.set(id, { ...fatia, situacao: "obsoleta" });
      mudou = true;
    } else listas.set(id, fatia);
  }
  return mudou ? { ...fatias, listas } : fatias;
}

/** Uma diferença aplicada sem salto de revisão deixa toda Lista `pronta` na revisão nova. */
export function comRevisaoNasProntas(fatias: FatiasCarregadas, revisao: number): FatiasCarregadas {
  let mudou = false;
  const listas = new Map<Id, FatiaDaLista>();
  for (const [id, fatia] of fatias.listas) {
    if (fatia.situacao === "pronta" && fatia.revisao !== revisao) {
      listas.set(id, { ...fatia, revisao });
      mudou = true;
    } else listas.set(id, fatia);
  }
  return mudou ? { ...fatias, listas } : fatias;
}
