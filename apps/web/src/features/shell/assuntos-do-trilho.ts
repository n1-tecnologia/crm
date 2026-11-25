/**
 * Fase 9, D-03 — quais assuntos do trilho cada Membro vê. O item some, nunca
 * aparece desativado (o mesmo mecanismo do Financeiro, `vePastaFinanceiro`).
 * Quem decide de verdade é o servidor, que não manda as coleções de IA ao
 * Convidado (D-02, 09-02); esconder o assunto aqui é só a consequência visual.
 */

import { memberSeesTask } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { ApprovalRequest, Id } from "@n1/dominio/types";
import { contagem, formatarNumero } from "./contagem";

/** Papel base `convidado` — a mesma leitura de `isGuest` em `app-shell.tsx`. */
export function ehConvidado(estado: DataState, memberId: Id | null | undefined): boolean {
  if (!memberId) return false;
  const membro = estado.members.find((m) => m.id === memberId);
  return estado.roles.find((r) => r.id === membro?.roleId)?.base === "convidado";
}

/** Falso só para o Convidado. Sem Membro resolvido (antes da sessão) nada some à toa. */
export function veAssuntoIa(estado: DataState, memberId: Id | null | undefined): boolean {
  return !ehConvidado(estado, memberId);
}

/**
 * A Aprovação está na fila deste Membro? A Conferência do Resumo de uma conta
 * só existe para quem vê a conta (`memberSeesTask`); as outras origens, para
 * todos. A regra mora AQUI, uma vez: a tela de Aprovações (pendentes e
 * decididas), o selo do trilho e o item do painel a leem, e não podem divergir.
 */
export function alcancaAAprovacao(estado: DataState, memberId: Id, aprovacao: ApprovalRequest): boolean {
  return (
    aprovacao.origin.kind !== "processTask" ||
    aprovacao.origin.processStep !== "resumo" ||
    memberSeesTask(estado, memberId, aprovacao.origin.taskId)
  );
}

/**
 * WP2 — as Aprovações pendentes que o Membro ALCANÇA (`alcancaAAprovacao`): o
 * "N pendentes" do cabeçalho de `/ia/aprovacoes`, o selo do assunto IA no
 * trilho e o número do item "Aprovações" do painel. Contar todas as pendentes
 * do Espaço (o selo de antes) punha no trilho um número que a tela não
 * mostrava.
 */
export function aprovacoesPendentes(estado: DataState, memberId: Id | null | undefined): ApprovalRequest[] {
  if (!memberId) return [];
  return estado.approvals.filter((aprovacao) => aprovacao.decision === undefined && alcancaAAprovacao(estado, memberId, aprovacao));
}

/**
 * "1 aviso", "3 avisos", "1.234 avisos": o número e a palavra que concorda com ele. Fechamento · Frente D5 (U-064):
 * é a contagem da base (`contagem.ts`), com a mesma regra do singular em toda a interface; o nome fica pelos chamadores.
 */
export function plural(n: number, um: string, varios: string): string {
  return contagem(n, um, varios);
}

/**
 * O que o número de Minhas Tarefas (barra global) conta, dito por extenso: o
 * selo mostra as VENCIDAS, e o detalhe diz de quantas abertas ("86 das 135
 * Tarefas abertas estão vencidas"). É o texto da Dica e do leitor de tela,
 * nunca só a cor do selo. Curto de propósito: a Dica cabe numa linha.
 */
export function detalheDeMinhasTarefas(abertas: number, vencidas: number): string {
  const n = (valor: number): string => formatarNumero(valor);
  if (abertas === 0) return "Nenhuma Tarefa aberta atribuída a você.";
  if (abertas === 1) return vencidas > 0 ? "Sua única Tarefa aberta está vencida." : "Sua única Tarefa aberta está em dia.";
  if (vencidas === 0) return `${n(abertas)} Tarefas abertas, nenhuma vencida.`;
  if (vencidas === abertas) return `Todas as ${n(abertas)} Tarefas abertas estão vencidas.`;
  return `${n(vencidas)} das ${n(abertas)} Tarefas abertas ${vencidas === 1 ? "está vencida" : "estão vencidas"}.`;
}
