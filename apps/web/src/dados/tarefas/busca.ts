"use client";

/** Esqueleto do RED (18-14): a implementação entra no commit seguinte. */

import type { Task } from "@n1/dominio/types";

export const ATRASO_DA_BUSCA_MS = 250;

export interface FiltroDaBuscaDeTarefas {
  readonly q?: string;
  readonly incluirArquivadas?: boolean;
  readonly responsavelId?: string;
  readonly tipoId?: string;
  readonly abertas?: boolean;
  readonly limite?: number;
}

export interface OpcoesDaBuscaDeTarefas {
  readonly incluirArquivadas?: boolean;
  readonly responsavelId?: string;
  readonly tipoId?: string;
  readonly abertas?: boolean;
  readonly limite?: number;
  readonly pausado?: boolean;
}

export interface ResultadoDaBuscaDeTarefas {
  readonly data: { readonly itens: readonly Task[]; readonly total: number } | undefined;
  readonly isLoading: boolean;
  readonly error: Error | undefined;
}

export function chaveDaBuscaDeTarefas(_filtro: FiltroDaBuscaDeTarefas): string {
  return "/tarefas";
}

export function useBuscaDeTarefas(_termo: string, _opcoes: OpcoesDaBuscaDeTarefas = {}): ResultadoDaBuscaDeTarefas {
  return { data: undefined, isLoading: false, error: undefined };
}
