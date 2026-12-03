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
 * leitor de tela ouvia só "Tarefa"), mas o topo visível não repete o título: ele
 * já é o `<h1>` da ficha logo abaixo, e repeti-lo no topo, cortado, era o mesmo
 * texto duas vezes (o topo diz o Tipo, abaixo). "Abrir em página cheia" saiu do rodapé para o ⋯ da
 * ficha (`paginaCheiaNoMenu`): o rodapé gastava uma faixa inteira com um link,
 * e na Tarefa não encontrada levava ao mesmo erro.
 *
 * Terceira passada · P3-5:
 *  - r2-fin-2-05: o topo diz o nome do TIPO da Tarefa, o mesmo da pílula logo
 *    abaixo ("Conta" na Solicitação de pagamento, "Bug", "Reunião"), e "Tarefa"
 *    sem Tipo. Era sempre "Tarefa", em cima do selo "Conta". O nome acessível
 *    continua o título;
 *  - U-019: a Tarefa que quem olha não vê (ou que não existe) abre a confirmação
 *    compacta, que só informa, com o foco no "Fechar": era o popup inteiro, sem
 *    nenhum focável, com o "Ampliar" à vista, para uma linha só.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { effectiveListConfig, memberSeesTask } from "@n1/dominio/derive";
import { useData, useIdsNaoConfirmados, useSession } from "@/dados/store";
import { useTarefaCompleta } from "@/dados/tarefas/fatias";
import { ConfirmDialog, SidePanel } from "@/features/shell/ui";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { fraseDeNaoEncontrado, tituloDeNaoEncontrado } from "@/features/estrutura/nao-encontrado";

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
  // Fase 18 (D-18-08): no estado fatiado a Tarefa pode ainda não estar na memória quando o popup abre (link, Busca,
  // Notificação). "Não encontrada" só vale depois de o servidor responder; enquanto carrega (ou se a leitura falhou) a
  // ficha mostra o carregamento e o erro dela, como antes de o título entrar no diálogo.
  const { situacao } = useTarefaCompleta(taskId ?? undefined);
  // B38a — o nome e o Tipo só vão ao diálogo de quem vê a Tarefa. A mesma conta que a ficha faz para dizer "não
  // encontrada" (a Tarefa no estado, vista por quem olha, numa Lista com configuração).
  const task = useData((data) => {
    if (taskId === null || !memberSeesTask(data, memberId, taskId)) return undefined;
    const achada = data.tasks.find((t) => t.id === taskId);
    return achada && effectiveListConfig(data, achada.listId) ? achada : undefined;
  });
  const nomeDoTipo = useData((data) => (task ? data.taskTypes.find((t) => t.id === task.taskTypeId)?.name : undefined));
  if (taskId === null) return null;
  if (!task && (situacao === "carregando" || situacao === "erro")) {
    return (
      <SidePanel title="Tarefa" open onClose={onClose} semRespiro>
        <TarefaCompleta taskId={taskId} modo="popup" paginaCheiaNoMenu />
      </SidePanel>
    );
  }
  if (!task) {
    // U-019 — só informa: a largura de uma confirmação, um botão ("Fechar", que recebe o foco) e a frase do não
    // encontrado da Estrutura, sem "Ampliar" nem "Abrir em página cheia" (que levaria ao mesmo erro).
    return (
      <ConfirmDialog
        open
        modo="informativo"
        semConfirmar
        cancelLabel="Fechar"
        title={tituloDeNaoEncontrado("Tarefa")}
        description={fraseDeNaoEncontrado("Tarefa")}
        onConfirm={onClose}
        onCancel={onClose}
      />
    );
  }
  return (
    <SidePanel title={nomeDoTipo ?? "Tarefa"} nomeAcessivel={task.title} open onClose={onClose} semRespiro>
      <TarefaCompleta taskId={taskId} modo="popup" paginaCheiaNoMenu />
    </SidePanel>
  );
}
