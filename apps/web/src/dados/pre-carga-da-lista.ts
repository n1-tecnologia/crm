/**
 * Fase 18 (D-18-01): a pré-carga da Lista do endereço — a Lista que o endereço já nomeia é pedida junto com a
 * estrutura do Espaço, não depois dela.
 */

import type { Id } from "@n1/dominio/types";
import type { RespostaDeFatiaDeTarefas, Transporte } from "./transporte";

export function preCarregarListaDoEndereco(_transporte: Transporte, _caminho?: string): void {
  // Ainda sem corpo: o teste vermelho vem antes.
}

export function consumirPreCarga(_listId: Id): Promise<RespostaDeFatiaDeTarefas | undefined> | undefined {
  return undefined;
}

export function reiniciarPreCargaDaLista(): void {
  // Ainda sem corpo.
}
