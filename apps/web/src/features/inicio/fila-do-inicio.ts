/**
 * Esqueleto do RED (18-17): a fila de "Suas Tarefas" do Início, ainda sem ordem.
 */

import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";

export interface ItemDaFila {
  readonly task: Task;
  readonly vencida: boolean;
}

export function filaDoInicio(_state: DataState, _abertas: readonly Task[], _agora: Date): ItemDaFila[] {
  return [];
}
