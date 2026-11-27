"use client";

/** Esqueleto do RED (18-13): os hooks existem mas ainda não leem nada. */

import type { ContagemDaLista } from "@n1/dominio/fatias-do-estado";
import type { Id } from "@n1/dominio/types";

export function useContagensDasListas(): Readonly<Record<Id, ContagemDaLista>> | undefined {
  return undefined;
}

export function useContagemDaLista(listId: Id): ContagemDaLista | undefined {
  void listId;
  return undefined;
}
