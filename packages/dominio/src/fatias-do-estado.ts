/**
 * O que viaja em cada carga recortada: regra única para a api e a tela (Fase 18, D-18-09).
 * (esqueleto do ciclo RED: as funções ainda não fazem o que o nome diz)
 */

import type { Ordens } from "./diferenca";
import type { DataState } from "./state";
import type { Id, Lifecycle } from "./types";

export type ParteInativa = "conteineres" | "lista" | "tudo";
export type ColecaoDeFatia = "spaces" | "folders" | "lists" | "tasks" | "activity";
export type FatiaDeColecoes = { readonly [C in ColecaoDeFatia]?: DataState[C] };
export interface FatiaDoEstado {
  readonly colecoes: FatiaDeColecoes;
  readonly ordens: Ordens;
}

export interface CicloDeVidaIndexado {
  daTarefa(id: Id): Lifecycle;
  daLista(id: Id): Lifecycle;
  doConteiner(tipo: "space" | "folder" | "list", id: Id): Lifecycle;
}

export function cicloDeVidaIndexado(_state: DataState): CicloDeVidaIndexado {
  return { daTarefa: () => "ativo", daLista: () => "ativo", doConteiner: () => "ativo" };
}

export function semInativos(estado: DataState): { readonly estado: DataState; readonly fora: ReadonlySet<Id> } {
  return { estado, fora: new Set() };
}

export function inativosDe(_estado: DataState, _parte: ParteInativa, _listaId?: Id): FatiaDeColecoes {
  return {};
}

export function ordensDaFatia(ordens: Ordens, _colecoes: FatiaDeColecoes): Ordens {
  return ordens;
}
