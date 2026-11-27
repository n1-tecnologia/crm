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

import type { Ordens } from "./diferenca";
import type { DataState } from "./state";
import type { Folder, Id, Lifecycle, List, Space, Task } from "./types";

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
