"use client";

/**
 * Fase 18 (18-17, D-18-01): o digesto do Membro, Minhas Tarefas e as concluídas do período, lidos do servidor.
 *
 * Esqueleto do RED: os hooks ainda não leem nada.
 */

import type { DigestoDoMembro, RecorteDasMinhas } from "@n1/dominio/digesto-do-membro";
import type { PeriodoDoResumo } from "@n1/dominio/derive-resumo";
import type { Task } from "@n1/dominio/types";

export interface PaginaDasMinhas {
  readonly itens: readonly Task[];
  readonly total: number;
  readonly contagens: Readonly<Record<RecorteDasMinhas, number>>;
}

export function useDigestoDoMembro(): DigestoDoMembro | undefined {
  return undefined;
}

export function useMinhasTarefas(_recorte: RecorteDasMinhas, _limite: number, _deslocamento: number): PaginaDasMinhas | undefined {
  return undefined;
}

export function useConcluidasDoPeriodo(_periodo: PeriodoDoResumo, _agora?: Date): readonly number[] | undefined {
  return undefined;
}
