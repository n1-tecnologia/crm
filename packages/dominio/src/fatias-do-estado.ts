/**
 * O que viaja em cada carga recortada: regra única para a api e a tela (Fase 18, D-18-09).
 *
 * A carga normal de um Espaço deixa de levar o que ninguém abre ao entrar: o que está arquivado ou na lixeira
 * pelo ciclo de vida EFETIVO (B36: o mais restritivo entre o próprio e os ancestrais, então uma Lista ativa
 * dentro de Pasta arquivada e uma Subtarefa de Tarefa na lixeira também ficam de fora). `semInativos` devolve
 * o que fica; `inativosDe` devolve o que saiu, em partes que a tela pede quando abre a Lixeira, o Arquivo ou
 * uma Lista com arquivadas. As duas partes somam o Espaço visível inteiro, sem repetir nenhum registro.
 *
 * O contrato que a api e a tela repetem: estas funções recebem SEMPRE um estado já recortado por
 * `visibilidadePara`. O corte de ciclo de vida nunca substitui o de acesso: aplicado ao estado inteiro,
 * devolveria registros que o Membro não pode ler (T-18-05).
 *
 * Nada aqui muta o estado de entrada, nada é gravado e o formato do `DataState` não muda (D-DEC-06): são
 * leituras derivadas, como as de `derive.ts`, e a regra de "efetivo" é a mesma delas (`effectiveLifecycleOf*`),
 * provada por teste de paridade registro a registro.
 */

import { isTerminalCategory, memberReachesContainer, memberSeesTaskRecord, statusCategory } from "./derive";
import type { Ordens } from "./diferenca";
import type { DataState } from "./state";
import type { ActivityRecord, Folder, Id, Lifecycle, List, Space, StatusCategory, Task } from "./types";

/** Qual parte do que saiu da carga normal: Espaços, Pastas e Listas; as Tarefas de uma Lista; ou tudo (sem Atividade). */
export type ParteInativa = "conteineres" | "lista" | "tudo";

/** As coleções que o corte por ciclo de vida toca. */
export type ColecaoDeFatia = "spaces" | "folders" | "lists" | "tasks" | "activity";

/** Algumas das coleções do estado, no formato que o estado tem. */
export type FatiaDeColecoes = { readonly [C in ColecaoDeFatia]?: DataState[C] };

/** Uma fatia: as coleções que viajam e as ordens dos ids que estão nelas. */
export interface FatiaDoEstado {
  readonly colecoes: FatiaDeColecoes;
  readonly ordens: Ordens;
}

/** O ciclo de vida efetivo de cada registro, lido de índices montados uma vez. */
export interface CicloDeVidaIndexado {
  /** Igual a `effectiveLifecycleOfTask`: Tarefa ausente vale `naLixeira`. */
  daTarefa(id: Id): Lifecycle;
  /** Igual a `effectiveLifecycleOfList`: Lista ausente vale `naLixeira`. */
  daLista(id: Id): Lifecycle;
  /** Igual a `effectiveLifecycleOfContainer`: contêiner ausente vale `naLixeira`. */
  doConteiner(tipo: "space" | "folder" | "list", id: Id): Lifecycle;
}

const RESTRICAO: Record<Lifecycle, number> = { ativo: 0, arquivado: 1, naLixeira: 2 };

// A mesma regra de `mostRestrictive` de `derive.ts`: no empate, fica o primeiro.
const maisRestritivo = (a: Lifecycle, b: Lifecycle): Lifecycle => (RESTRICAO[a] >= RESTRICAO[b] ? a : b);

const porId = <T extends { readonly id: Id }>(registros: readonly T[]): Map<Id, T> => {
  const mapa = new Map<Id, T>();
  for (const r of registros) if (!mapa.has(r.id)) mapa.set(r.id, r);
  return mapa;
};

/**
 * `effectiveLifecycleOf*` sem o `find` por chamada: mapas por id de Espaço, Pasta, Lista e Tarefa construídos
 * uma vez, e cada resposta memoizada. A subida pelas Pastas e pelo `parentTaskId` tem a mesma regra e o mesmo
 * conjunto de vistos das originais (um ciclo A→B→A para; pai ausente interrompe a subida).
 */
export function cicloDeVidaIndexado(state: DataState): CicloDeVidaIndexado {
  const espacos = porId<Space>(state.spaces);
  const pastas = porId<Folder>(state.folders);
  const listas = porId<List>(state.lists);
  const tarefas = porId<Task>(state.tasks);

  const dasPastas = new Map<Id, Lifecycle>();
  const dasListas = new Map<Id, Lifecycle>();
  const dasTarefas = new Map<Id, Lifecycle>();

  /** Sobe de um pai (Pasta ou Espaço) até o Espaço, somando o ciclo de cada nó ao `efetivo`. */
  const subir = (efetivo: Lifecycle, tipoDoPai: "space" | "folder", idDoPai: Id): Lifecycle => {
    let atual = efetivo;
    let tipo = tipoDoPai;
    let id = idDoPai;
    const vistas = new Set<Id>();
    while (tipo === "folder") {
      const pasta = pastas.get(id);
      if (!pasta || vistas.has(pasta.id)) break;
      vistas.add(pasta.id);
      atual = maisRestritivo(atual, pasta.lifecycle);
      tipo = pasta.parentType;
      id = pasta.parentId;
    }
    const espaco = espacos.get(id);
    return espaco ? maisRestritivo(atual, espaco.lifecycle) : atual;
  };

  const daLista = (id: Id): Lifecycle => {
    const memo = dasListas.get(id);
    if (memo !== undefined) return memo;
    const lista = listas.get(id);
    const efetivo: Lifecycle = lista ? subir(lista.lifecycle, lista.parentType, lista.parentId) : "naLixeira";
    dasListas.set(id, efetivo);
    return efetivo;
  };

  const daPasta = (id: Id): Lifecycle => {
    const memo = dasPastas.get(id);
    if (memo !== undefined) return memo;
    const pasta = pastas.get(id);
    const efetivo: Lifecycle = pasta ? subir(pasta.lifecycle, pasta.parentType, pasta.parentId) : "naLixeira";
    dasPastas.set(id, efetivo);
    return efetivo;
  };

  const daTarefa = (id: Id): Lifecycle => {
    const memo = dasTarefas.get(id);
    if (memo !== undefined) return memo;
    const tarefa = tarefas.get(id);
    if (!tarefa) {
      dasTarefas.set(id, "naLixeira");
      return "naLixeira";
    }
    let efetivo = maisRestritivo(tarefa.lifecycle, daLista(tarefa.listId));
    let paiId = tarefa.parentTaskId;
    const vistas = new Set<Id>([tarefa.id]);
    while (paiId && !vistas.has(paiId)) {
      vistas.add(paiId);
      const pai = tarefas.get(paiId);
      if (!pai) break;
      efetivo = maisRestritivo(efetivo, pai.lifecycle);
      paiId = pai.parentTaskId;
    }
    dasTarefas.set(id, efetivo);
    return efetivo;
  };

  const doConteiner = (tipo: "space" | "folder" | "list", id: Id): Lifecycle => {
    if (tipo === "list") return daLista(id);
    if (tipo === "folder") return daPasta(id);
    const espaco = espacos.get(id);
    return espaco ? espaco.lifecycle : "naLixeira";
  };

  return { daTarefa, daLista, doConteiner };
}

/**
 * A carga normal: o estado sem Espaço, Pasta, Lista e Tarefa de ciclo de vida efetivo diferente de `ativo`, e
 * sem a Atividade desses objetos. `fora` são os ids que saíram (Espaço, Pasta, Lista e Tarefa). Todas as outras
 * coleções saem com os mesmos registros, e `estado` nunca é o mesmo objeto da entrada, que não é mutada.
 *
 * Recebe SEMPRE um estado já recortado por `visibilidadePara`: o corte de ciclo de vida nunca substitui o de acesso.
 */
export function semInativos(estado: DataState): { readonly estado: DataState; readonly fora: ReadonlySet<Id> } {
  const ciclo = cicloDeVidaIndexado(estado);
  const fora = new Set<Id>();
  const ativo = (efetivo: Lifecycle, id: Id): boolean => efetivo === "ativo" || !fora.add(id);
  const spaces = estado.spaces.filter((s) => ativo(ciclo.doConteiner("space", s.id), s.id));
  const folders = estado.folders.filter((f) => ativo(ciclo.doConteiner("folder", f.id), f.id));
  const lists = estado.lists.filter((l) => ativo(ciclo.daLista(l.id), l.id));
  const tasks = estado.tasks.filter((t) => ativo(ciclo.daTarefa(t.id), t.id));
  const activity = estado.activity.filter((a) => !fora.has(a.objectId));
  return { estado: { ...estado, spaces, folders, lists, tasks, activity }, fora };
}

/**
 * O que `semInativos` tirou, na parte pedida:
 *   - `"conteineres"`: só Espaços, Pastas e Listas não ativos (o que a árvore da Lixeira e do Arquivo precisa);
 *   - `"lista"`: só as Tarefas não ativas da Lista `listaId` e a Atividade delas (abrir uma Lista com arquivadas);
 *   - `"tudo"`: Espaços, Pastas, Listas e Tarefas não ativos, sem Atividade.
 *
 * Recebe SEMPRE um estado já recortado por `visibilidadePara`. `"lista"` sem `listaId` lança `Error`.
 */
export function inativosDe(estado: DataState, parte: ParteInativa, listaId?: Id): FatiaDeColecoes {
  if (parte === "lista" && listaId === undefined) throw new Error('inativosDe("lista") exige o id da Lista.');
  const ciclo = cicloDeVidaIndexado(estado);
  const conteineres = () => ({
    spaces: estado.spaces.filter((s) => ciclo.doConteiner("space", s.id) !== "ativo"),
    folders: estado.folders.filter((f) => ciclo.doConteiner("folder", f.id) !== "ativo"),
    lists: estado.lists.filter((l) => ciclo.daLista(l.id) !== "ativo"),
  });
  if (parte === "conteineres") return conteineres();
  if (parte === "tudo") return { ...conteineres(), tasks: estado.tasks.filter((t) => ciclo.daTarefa(t.id) !== "ativo") };
  const tasks = estado.tasks.filter((t) => t.listId === listaId && ciclo.daTarefa(t.id) !== "ativo");
  const ids = new Set(tasks.map((t) => t.id));
  return { tasks, activity: estado.activity.filter((a) => ids.has(a.objectId)) };
}

/**
 * As ordens (coleção → id → ordem) só dos ids que estão na fatia, coleção a coleção: uma coleção que a fatia não
 * traz fica de fora, e dentro das que ela traz, só os ids presentes. Não muta a entrada.
 */
export function ordensDaFatia(ordens: Ordens, colecoes: FatiaDeColecoes): Ordens {
  const saida: Ordens = {};
  for (const [colecao, registros] of Object.entries(colecoes) as Array<[string, ReadonlyArray<{ readonly id: Id }> | undefined]>) {
    const daColecao = ordens[colecao];
    if (!registros || !daColecao) continue;
    const filtrado: Record<string, number> = {};
    for (const { id } of registros) {
      const ordem = daColecao[id];
      if (ordem !== undefined) filtrado[id] = ordem;
    }
    saida[colecao] = filtrado;
  }
  return saida;
}

/* ───────────────────────── As cargas do Degrau 2 (D-18-01, D-18-06, D-18-07, D-18-08) ───────────────────────── */

/**
 * A Atividade de Tarefa que viaja com a fatia da Lista: só esta ação, porque a Lente do Financeiro lê o `pagoEm`
 * por ela (`lens.ts`). A Atividade completa de uma Tarefa viaja com a fatia DA Tarefa, e a estrutura não leva nenhuma.
 */
export const ACAO_DA_FATIA_DA_LISTA = "Status alterado";

/**
 * "Compartilhadas comigo": as Tarefas que o Membro vê, de ciclo de vida efetivo `ativo`, fora de categoria
 * terminal, cuja Lista ele NÃO alcança pela árvore — o que a barra lateral mostra e a estrutura leva (D-18-07).
 * Vencida/próxima primeiro; sem data vai ao fim, e o empate fica na ordem do estado (`sort` é estável).
 *
 * Mesma regra e mesma ordem de antes (`features/shell/compartilhadas-comigo.tsx`), sem o `find` por Tarefa:
 * o ciclo de vida sai de mapas por id e o alcance de cada Lista é lido uma vez. Recebe SEMPRE o estado já
 * recortado por `visibilidadePara`.
 */
export function tarefasCompartilhadasCom(state: DataState, memberId: Id): readonly Task[] {
  const ciclo = cicloDeVidaIndexado(state);
  const alcance = new Map<Id, boolean>();
  const alcancaLista = (listId: Id): boolean => {
    let alcanca = alcance.get(listId);
    if (alcanca === undefined) {
      alcanca = memberReachesContainer(state, memberId, "list", listId);
      alcance.set(listId, alcanca);
    }
    return alcanca;
  };
  const tarefas: Task[] = [];
  for (const task of state.tasks) {
    if (ciclo.daTarefa(task.id) !== "ativo") continue;
    if (alcancaLista(task.listId)) continue;
    if (!memberSeesTaskRecord(state, memberId, task, alcance)) continue;
    if (isTerminalCategory(statusCategory(state, task))) continue;
    tarefas.push(task);
  }
  const chave = (task: Task): string => String(task.dueDate?.value ?? "9999");
  return tarefas.sort((a, b) => chave(a).localeCompare(chave(b)));
}

/**
 * A estrutura do Espaço (D-18-01): o `DataState` ativo SEM Tarefas — fica só o que a barra lateral mostra, as
 * compartilhadas com o Membro — e sem a Atividade de Tarefa (`objectType === "task"`, T-18-24: a Atividade
 * carrega conteúdo de Tarefa). Todas as outras coleções saem com os mesmos registros.
 *
 * `ativo` é o estado já recortado por `visibilidadePara` e sem inativos (`semInativos`): nunca o inteiro (T-18-23).
 * Com `fatiaDaLista` de cada Lista da estrutura, recompõe as Tarefas de `ativo`.
 */
export function estruturaDoEstado(ativo: DataState, memberId: Id): DataState {
  return {
    ...ativo,
    tasks: [...tarefasCompartilhadasCom(ativo, memberId)],
    activity: ativo.activity.filter((a) => a.objectType !== "task"),
  };
}

/** Um índice de Tarefas por id, sem `find` por consulta (o primeiro registro de um id vence, como em `cicloDeVidaIndexado`). */
function tarefasPorId(tasks: readonly Task[]): Map<Id, Task> {
  const mapa = new Map<Id, Task>();
  for (const t of tasks) if (!mapa.has(t.id)) mapa.set(t.id, t);
  return mapa;
}

/**
 * As Tarefas de uma Lista (raízes e Subtarefas, na ordem do estado) e as relacionadas de fora dela que as
 * telas leem junto: o que `dependencies[].taskId`, `parentTaskId` e `rootTaskId` citam, para `isBlocked` e
 * `subtaskProgress` darem em `estrutura + fatia` o que dariam em `ativo`. A relacionada só entra se existe em
 * `ativo`, e uma vez só.
 */
function tarefasDaListaComRelacionadas(ativo: DataState, listId: Id): Task[] {
  const porId = tarefasPorId(ativo.tasks);
  const daLista: Task[] = [];
  for (const t of ativo.tasks) if (t.listId === listId) daLista.push(t);
  const presentes = new Set<Id>(daLista.map((t) => t.id));
  const saida = [...daLista];
  const puxar = (id: Id | undefined): void => {
    if (id === undefined || presentes.has(id)) return;
    const relacionada = porId.get(id);
    if (!relacionada) return;
    presentes.add(id);
    saida.push(relacionada);
  };
  for (const t of daLista) {
    for (const d of t.dependencies) puxar(d.taskId);
    puxar(t.parentTaskId);
    puxar(t.rootTaskId);
  }
  return saida;
}

/**
 * A fatia de uma Lista (D-18-01): as Tarefas dela, as relacionadas de fora (`tarefasDaListaComRelacionadas`) e a
 * Atividade `ACAO_DA_FATIA_DA_LISTA` das Tarefas DA Lista. Recebe SEMPRE o estado já recortado por `visibilidadePara`
 * e sem inativos. Uma passada sobre as Tarefas, sem `find` por Tarefa.
 */
export function fatiaDaLista(ativo: DataState, listId: Id): FatiaDeColecoes {
  const tasks = tarefasDaListaComRelacionadas(ativo, listId);
  const daLista = new Set<Id>();
  for (const t of tasks) if (t.listId === listId) daLista.add(t.id);
  const activity: ActivityRecord[] = [];
  for (const a of ativo.activity) if (a.objectType === "task" && a.action === ACAO_DA_FATIA_DA_LISTA && daLista.has(a.objectId)) activity.push(a);
  return { tasks, activity };
}

/** O que as páginas de Espaço, Pasta e Sprint contam de uma Lista. */
export interface ContagemDaLista {
  /** Raízes (sem `parentTaskId`) de `lifecycle` próprio `ativo`. */
  readonly total: number;
  /** As de `total` fora de categoria terminal: a conta literal de `abertasEm` das páginas. */
  readonly abertas: number;
  /** Toda Tarefa com aquele `listId`, em qualquer ciclo de vida e nível (a conta do diálogo de mover e das configurações). */
  readonly todas: number;
}

/**
 * As contagens de cada Lista numa passada só (D-18-06), sobre o estado visível ao Membro COM os inativos (`todas`
 * conta a lixeira, como `container-settings` conta). `statusCategory` é lido uma vez por (Lista, Status).
 * Toda Lista de `visivel.lists` tem entrada, mesmo vazia.
 */
export function contagensPorLista(visivel: DataState): Readonly<Record<Id, ContagemDaLista>> {
  const contas = new Map<Id, { total: number; abertas: number; todas: number }>();
  for (const l of visivel.lists) contas.set(l.id, { total: 0, abertas: 0, todas: 0 });
  const categorias = new Map<string, StatusCategory | undefined>();
  const categoriaDe = (t: Task): StatusCategory | undefined => {
    const chave = `${t.listId}\u0000${t.statusId}`;
    if (!categorias.has(chave)) categorias.set(chave, statusCategory(visivel, t));
    return categorias.get(chave);
  };
  for (const t of visivel.tasks) {
    let c = contas.get(t.listId);
    if (!c) {
      c = { total: 0, abertas: 0, todas: 0 };
      contas.set(t.listId, c);
    }
    c.todas++;
    if (t.parentTaskId || t.lifecycle !== "ativo") continue;
    c.total++;
    if (!isTerminalCategory(categoriaDe(t))) c.abertas++;
  }
  return Object.fromEntries(contas);
}

/**
 * Quem a Tarefa cita e a tela lê junto: o que `dependencies[].taskId`, `parentTaskId` e `rootTaskId` apontam.
 * Só entra o que existe em `porId`, e `acrescentar` decide o que fazer com cada achado.
 */
function relacionadasDe(tarefa: Task, porId: ReadonlyMap<Id, Task>, acrescentar: (id: Id) => void): void {
  for (const d of tarefa.dependencies) if (porId.has(d.taskId)) acrescentar(d.taskId);
  if (tarefa.parentTaskId !== undefined && porId.has(tarefa.parentTaskId)) acrescentar(tarefa.parentTaskId);
  if (tarefa.rootTaskId !== undefined && porId.has(tarefa.rootTaskId)) acrescentar(tarefa.rootTaskId);
}

/**
 * A fatia de UMA Tarefa (D-18-08): ela, as descendentes por `parentTaskId` em qualquer nível, os ancestrais, as
 * relacionadas (dependências, pai e raiz) delas e a Atividade COMPLETA (qualquer ação) da Tarefa e das
 * descendentes. Na ordem do estado. `undefined` se a Tarefa não está em `visivel`: a rota responde 404, igual
 * para "não existe" e "não pode ver".
 *
 * `visivel` é o estado já recortado por `visibilidadePara`, com os inativos: abrir uma Tarefa arquivada ou na
 * lixeira também é uma leitura permitida ao Membro que a vê.
 */
export function fatiaDaTarefa(visivel: DataState, taskId: Id): FatiaDeColecoes | undefined {
  const porId = tarefasPorId(visivel.tasks);
  const alvo = porId.get(taskId);
  if (!alvo) return undefined;

  const filhosDe = new Map<Id, Task[]>();
  for (const t of visivel.tasks) {
    if (t.parentTaskId === undefined) continue;
    const irmaos = filhosDe.get(t.parentTaskId);
    if (irmaos) irmaos.push(t);
    else filhosDe.set(t.parentTaskId, [t]);
  }
  const nucleo = new Set<Id>([taskId]);
  const pilha: Id[] = [taskId];
  for (let id = pilha.pop(); id !== undefined; id = pilha.pop()) {
    for (const filho of filhosDe.get(id) ?? []) {
      if (nucleo.has(filho.id)) continue;
      nucleo.add(filho.id);
      pilha.push(filho.id);
    }
  }

  const incluidas = new Set<Id>(nucleo);
  const vistos = new Set<Id>([taskId]);
  for (let paiId = alvo.parentTaskId; paiId !== undefined && !vistos.has(paiId); ) {
    vistos.add(paiId);
    const pai = porId.get(paiId);
    if (!pai) break;
    incluidas.add(pai.id);
    paiId = pai.parentTaskId;
  }
  for (const id of nucleo) {
    const t = porId.get(id);
    if (t) relacionadasDe(t, porId, (rel) => incluidas.add(rel));
  }

  const tasks: Task[] = [];
  for (const t of visivel.tasks) if (incluidas.has(t.id)) tasks.push(t);
  const activity: ActivityRecord[] = [];
  for (const a of visivel.activity) if (a.objectType === "task" && nucleo.has(a.objectId)) activity.push(a);
  return { tasks, activity };
}

/**
 * As Tarefas pedidas por id que existem em `visivel` (sem repetir e sem acusar as que não), mais as relacionadas
 * delas, na ordem do estado, e nenhuma Atividade (D-18-08). É o que o Início, os Painéis e os Campos de relação
 * leem quando precisam de poucas Tarefas de Listas que a tela ainda não abriu.
 */
export function fatiaPorIds(visivel: DataState, ids: readonly Id[]): FatiaDeColecoes {
  const porId = tarefasPorId(visivel.tasks);
  const incluidas = new Set<Id>();
  for (const id of ids) {
    const t = porId.get(id);
    if (!t) continue;
    incluidas.add(id);
    relacionadasDe(t, porId, (rel) => incluidas.add(rel));
  }
  const tasks: Task[] = [];
  for (const t of visivel.tasks) if (incluidas.has(t.id)) tasks.push(t);
  return { tasks };
}
