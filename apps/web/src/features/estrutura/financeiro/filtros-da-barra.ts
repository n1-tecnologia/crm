/**
 * OS FILTROS DA BARRA, para os cartões do topo (U-174).
 *
 * Os cartões de indicadores (`FinanceIndicators`) recebem da página a Lista
 * INTEIRA, sem os filtros financeiros: com a Empresa "Tria Company" escolhida,
 * o grupo "A pagar" mostrava 23 contas e o cartão de cima seguia com o total de
 * todas as empresas. Quem guarda os filtros é a página, e ela os entrega só à
 * barra (`FinanceToolbar`). A barra os publica aqui, por Lista, e os cartões os
 * leem: o número do cartão volta a ser o subtotal do grupo na tabela.
 *
 * É um ponto de encontro de duas peças da mesma lente, não um estado novo: a
 * fonte continua sendo a página. Quando a página passar aos cartões as contas
 * já filtradas, este módulo sai.
 */

import { useSyncExternalStore } from "react";
import type { FinanceFilters } from "./lens";

export interface FiltrosDaBarra {
  readonly filtros: FinanceFilters;
  /** Quantos filtros do painel "Filtros" (Status, Responsável…) estão ligados: esses os cartões não aplicam. */
  readonly filtrosAvancados: number;
}

const porLista = new Map<string, FiltrosDaBarra>();
const ouvintes = new Set<() => void>();

function avisar(): void {
  for (const ouvinte of ouvintes) ouvinte();
}

function iguais(a: FiltrosDaBarra, b: FiltrosDaBarra): boolean {
  return (
    a.filtrosAvancados === b.filtrosAvancados &&
    a.filtros.texto === b.filtros.texto &&
    a.filtros.empresa === b.filtros.empresa &&
    a.filtros.periodo === b.filtros.periodo &&
    a.filtros.grupo === b.filtros.grupo
  );
}

/** A barra diz o que está filtrando. Repetir o mesmo valor não acorda ninguém. */
export function publicarFiltrosDaBarra(listId: string, valor: FiltrosDaBarra): void {
  const atual = porLista.get(listId);
  if (atual && iguais(atual, valor)) return;
  porLista.set(listId, valor);
  avisar();
}

/** A barra saiu da tela: os cartões voltam a somar a Lista inteira. */
export function retirarFiltrosDaBarra(listId: string): void {
  if (porLista.delete(listId)) avisar();
}

function assinar(ouvinte: () => void): () => void {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/** O que a barra desta Lista está filtrando; `undefined` sem barra (ou no servidor). */
export function useFiltrosDaBarra(listId: string): FiltrosDaBarra | undefined {
  return useSyncExternalStore(
    assinar,
    () => porLista.get(listId),
    () => undefined,
  );
}
