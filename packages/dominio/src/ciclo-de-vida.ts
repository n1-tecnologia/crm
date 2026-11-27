/**
 * O ciclo de vida EFETIVO de Tarefa, Lista, Pasta, Espaço e Documento, lido de mapas por id (Fase 18, D-18-09 e D-18-11).
 *
 * Mora aqui, e não em `fatias-do-estado.ts`, porque `derive.ts` (menções, observadas, Tarefas abertas) também
 * precisa dele para não procurar a Tarefa no array a cada Tarefa, e `fatias-do-estado.ts` importa de `derive.ts`:
 * dois arquivos que se importam mutuamente. `fatias-do-estado.ts` o reexporta, e quem já importava de lá segue igual.
 * Só tipos como dependência: nada aqui conhece `derive.ts`.
 */

import type { DataState } from "./state";
import type { Doc, Folder, Id, Lifecycle, List, Space, Task } from "./types";

/** O ciclo de vida efetivo de cada registro, lido de índices montados uma vez. */
export interface CicloDeVidaIndexado {
  /** Igual a `effectiveLifecycleOfTask`: Tarefa ausente vale `naLixeira`. */
  daTarefa(id: Id): Lifecycle;
  /** Igual a `effectiveLifecycleOfList`: Lista ausente vale `naLixeira`. */
  daLista(id: Id): Lifecycle;
  /** Igual a `effectiveLifecycleOfContainer`: contêiner ausente vale `naLixeira`. */
  doConteiner(tipo: "space" | "folder" | "list", id: Id): Lifecycle;
  /** Igual a `effectiveLifecycleOfDoc`: Doc ausente vale `naLixeira`. */
  doDoc(id: Id): Lifecycle;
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
 * `effectiveLifecycleOf*` sem o `find` por chamada: mapas por id de Espaço, Pasta, Lista, Tarefa e Documento construídos
 * uma vez, e cada resposta memoizada. A subida pelas Pastas e pelo `parentTaskId` tem a mesma regra e o mesmo
 * conjunto de vistos das originais (um ciclo A→B→A para; pai ausente interrompe a subida).
 */
export function cicloDeVidaIndexado(state: DataState): CicloDeVidaIndexado {
  const espacos = porId<Space>(state.spaces);
  const pastas = porId<Folder>(state.folders);
  const listas = porId<List>(state.lists);
  const tarefas = porId<Task>(state.tasks);
  const docs = porId<Doc>(state.docs ?? []);

  const dasPastas = new Map<Id, Lifecycle>();
  const dasListas = new Map<Id, Lifecycle>();
  const dasTarefas = new Map<Id, Lifecycle>();
  const dosDocs = new Map<Id, Lifecycle>();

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

  const doDoc = (id: Id): Lifecycle => {
    const memo = dosDocs.get(id);
    if (memo !== undefined) return memo;
    const doc = docs.get(id);
    // Pai ausente (nem Espaço nem Pasta com esse id): `effectiveLifecycleOfContainer` dá `naLixeira` para o caminho vazio.
    const paiExiste = doc !== undefined && (doc.parentType === "folder" ? pastas.has(doc.parentId) : espacos.has(doc.parentId));
    const efetivo: Lifecycle = doc && paiExiste ? subir(doc.lifecycle, doc.parentType, doc.parentId) : "naLixeira";
    dosDocs.set(id, efetivo);
    return efetivo;
  };

  return { daTarefa, daLista, doConteiner, doDoc };
}
