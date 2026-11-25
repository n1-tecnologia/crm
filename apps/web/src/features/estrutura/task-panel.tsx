"use client";

/**
 * T12 como POPUP, aberto de uma Lista ou de um Quadro por `?tarefa=<id>`.
 *
 * É a Tarefa completa — a mesma da página `/estrutura/tarefas/[tarefa]`: a
 * ficha editável no centro (título, descrição, propriedades, Campos,
 * Checklists, Subtarefas…) e os Comentários e a Atividade à direita. Nada
 * de "olhada rápida" com um botão de editar: o que a página faz, o popup faz,
 * sem custar sair da coleção.
 *
 * WP4 (trabalho-53, trabalho-54): o diálogo se chama pelo título da Tarefa (o
 * leitor de tela ouvia só "Tarefa"), mas o topo visível continua "Tarefa": o
 * título já é o `<h1>` da ficha logo abaixo, e repeti-lo no topo, cortado, era
 * o mesmo texto duas vezes. "Abrir em página cheia" saiu do rodapé para o ⋯ da
 * ficha (`paginaCheiaNoMenu`): o rodapé gastava uma faixa inteira com um link,
 * e na Tarefa não encontrada levava ao mesmo erro.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { memberSeesTask } from "@n1/dominio/derive";
import { useData, useIdsNaoConfirmados, useSession } from "@/dados/store";
import { SidePanel } from "@/features/shell/ui";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";

/** The query key that opens the panel; exported so callers cannot misspell it. */
export const TASK_PANEL_PARAM = "tarefa";

export function useTaskPanel(): {
  readonly openTaskId: string | null;
  readonly openTask: (taskId: string) => void;
  readonly closeTask: () => void;
} {
  const router = useRouter();
  const query = useSearchParams();
  // Do roteador, não de `window.location`: na primeira renderização após uma
  // navegação no cliente a URL ainda é a da página anterior.
  const pathname = usePathname();
  const naoConfirmados = useIdsNaoConfirmados();

  const openTask = (taskId: string) => {
    // D-15: este é o ponto único por onde as lentes da Lista (Lista, Tabela,
    // Quadro, Calendário, Financeiro) abrem uma Tarefa. Um id que o servidor
    // ainda não confirmou pode não ser o verdadeiro: não abre o painel dele.
    if (naoConfirmados.has(taskId)) return;
    const next = new URLSearchParams(query.toString());
    next.set(TASK_PANEL_PARAM, taskId);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const closeTask = () => {
    const next = new URLSearchParams(query.toString());
    next.delete(TASK_PANEL_PARAM);
    router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  return { openTaskId: query.get(TASK_PANEL_PARAM), openTask, closeTask };
}

export function TaskPanel({
  taskId,
  onClose,
}: {
  readonly taskId: string | null;
  readonly onClose: () => void;
}) {
  const { memberId } = useSession();
  // B38a — o nome só vai ao diálogo de quem vê a Tarefa; para os outros, a ficha diz "não encontrada".
  const titulo = useData((data) => (taskId !== null && memberSeesTask(data, memberId, taskId) ? data.tasks.find((t) => t.id === taskId)?.title : undefined));
  if (taskId === null) return null;
  return (
    <SidePanel title="Tarefa" {...(titulo ? { nomeAcessivel: titulo } : {})} open onClose={onClose} semRespiro>
      <TarefaCompleta taskId={taskId} modo="popup" paginaCheiaNoMenu />
    </SidePanel>
  );
}
