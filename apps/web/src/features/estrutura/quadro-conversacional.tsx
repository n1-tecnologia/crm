"use client";

/**
 * O Quadro das Listas conversacionais (C35), no quadro padrão
 * (`features/shell/quadro.tsx`): colunas em trilho com selo de contagem. Cada
 * Tarefa vira o card do que ela carrega: a que nasce de um Contato é o cartão
 * conversacional (rosto, Canal, última Mensagem); a que não tem Contato, o
 * cartão de Tarefa. Arrastar muda o Status da Tarefa. O "+" do cabeçalho da
 * coluna é o único gatilho de criação: a coluna vazia só diz que está vazia
 * (como no quadro de Negócios, WP5) e continua sendo o alvo do arraste.
 *
 * 15-40 (F14-D-06): este arquivo era `quadro-negocios.tsx` e também desenhava o
 * card de Negócio da Lista espelho de «Meus negócios» (subtotal em dinheiro
 * incluído). O espelho saiu; o Negócio vive em `/crm/negocios`, no quadro do Funil.
 *
 * Segunda passada (G2, U-049): o ⋯ de cada cartão, fora do botão dele, com
 * "Mover para outra Lista…" e a seção "Mudar Status": pelo teclado o cartão não
 * tinha como mudar de coluna. O Status escolhido ali pede a confirmação da
 * tabela, e o foco segue o cartão até a coluna nova (`useMudarStatusNoQuadro`,
 * o mesmo do Quadro das Listas); fechar o compositor devolve o foco ao "+".
 */

import { useState, type ReactNode } from "react";
import { statusOptionRefusal } from "@n1/dominio/operations";
import { effectiveLifecycleOfTask, taskWriteRefusal } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import { useIdsNaoConfirmados, useSession } from "@/dados/store";
import type { StatusDefinition, Task } from "@n1/dominio/types";
import { CartaoConversacional, dadosDoCartaoConversacional } from "@/features/estrutura/cartao-conversacional";
import { CartaoDeTarefa, nomeDoCartaoDeTarefa } from "@/features/estrutura/cartao-de-tarefa";
import { useMoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import { useMudarStatusNoQuadro } from "@/features/estrutura/quadro-de-tarefas";
import { STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { ColunaDeQuadro, VazioDaColuna } from "@/features/shell/quadro";
import { ActionMenu, limparMotivoDoDominio, RolagemNoTopo, type ItemDeMenu } from "@/features/shell/ui";
import { BotaoDeMais, CompositorNoGrupo } from "@/features/estrutura/novo-no-grupo";
import { useRecente } from "@/features/shell/recente";

export function QuadroConversacional({
  state,
  tasks,
  definitions,
  onError,
  openTask,
  onCreateInGroup,
  seletorDeTipo,
  criacaoRecusada,
  onMais,
  report,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly definitions: readonly StatusDefinition[];
  readonly onError: (message: string | null) => void;
  /** O aviso do arraste que gravou (WP4, escritor-A-22): a Tarefa e para onde foi. A recusa segue por `onError`. */
  readonly report?: (result: { ok: boolean; error?: string }, message: string) => void;
  readonly openTask: (taskId: string) => void;
  /** O "+" do cabeçalho da coluna: a Tarefa nasce naquele Status. */
  readonly onCreateInGroup?: (title: string, statusId: string, taskTypeId?: string) => boolean;
  /** O seletor de Tipo do compositor de grupo (o estado é do compositor); `undefined` quando não há escolha. */
  readonly seletorDeTipo?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
  readonly criacaoRecusada?: string;
  /** O "+" da coluna faz OUTRA coisa (iniciar uma conversa naquela Etapa) em vez de abrir o compositor. */
  readonly onMais?: (statusId: string) => void;
}) {
  // O cartão que acabou de nascer ou mudar de coluna (o drop já devolve o id).
  const recente = useRecente();
  const [dragging, setDragging] = useState<string | null>(null);
  const [criandoEm, setCriandoEm] = useState<string | null>(null);
  const motivoDoMais = onMais ? undefined : onCreateInGroup ? criacaoRecusada : (criacaoRecusada ?? "Esta Lista não recebe Tarefas novas.");

  const { memberId } = useSession();
  // D-15: a Tarefa que o servidor ainda não confirmou não muda de Status nem de Lista pelo ⋯.
  const naoConfirmados = useIdsNaoConfirmados();
  const { openMove } = useMoveTaskDialog();
  // O arraste grava na hora; o ⋯ pergunta antes e leva o foco ao cartão na coluna nova (U-049).
  const { trilho, dialogo, mudarStatus, pedirConfirmacao, focarMaisDaColuna } = useMudarStatusNoQuadro({ tasks, definitions, report, onError });

  const drop = (statusId: string) => {
    if (!dragging) return;
    const arrastada = tasks.find((task) => task.id === dragging);
    setDragging(null);
    // Soltar na própria coluna não muda nada: nada a gravar, nada a avisar.
    if (arrastada) mudarStatus(arrastada, statusId, false);
  };

  /** O ⋯ do cartão (U-049): o caminho do teclado para o que o arraste faz, e mudar de Lista. */
  const menuDoCartao = (task: Task, nome: string) => {
    const recusa = naoConfirmados.has(task.id)
      ? "Salvando…"
      : taskWriteRefusal(state, memberId, task.id) !== undefined
        ? "Você não altera esta Tarefa."
        : effectiveLifecycleOfTask(state, task.id) !== "ativo"
          ? "Uma Tarefa arquivada ou na lixeira é somente leitura."
          : undefined;
    const itens: ItemDeMenu[] = [
      { label: "Mover para outra Lista…", onSelect: () => openMove(task.id), ...(recusa ? { disabledReason: recusa } : {}) },
      ...[...definitions]
        .filter((d) => d.id !== task.statusId)
        .sort((a, b) => a.order - b.order)
        .map((d, i): ItemDeMenu => {
          // A recusa do domínio, lida direto aqui: sem código de regra nem plural de máquina (U-064).
          const motivo = recusa ?? limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, d.id));
          return {
            label: d.name,
            chave: `status-${d.id}`,
            onSelect: () => pedirConfirmacao(task, d.id),
            motivoNaDica: true,
            ...(i === 0 ? { secao: "Mudar Status" } : {}),
            ...(motivo ? { disabledReason: motivo } : {}),
          };
        }),
    ];
    return <ActionMenu label={`Mais opções de ${nome}`} menuClassName="w-72" items={itens} />;
  };

  return (
    <>
      {/* A pergunta do ⋯ mora fora da `RolagemNoTopo`, que rola de lado (Lei 2). */}
      {dialogo}
    <RolagemNoTopo>
      <div ref={trilho} className="flex gap-4">
        {definitions.map((definition) => {
          const column = tasks.filter((task) => task.statusId === definition.id);
          return (
            <ColunaDeQuadro
              key={definition.id}
              contagem={column.length}
              nome={definition.name}
              cor={definition.color}
              onDrop={() => drop(definition.id)}
              mais={
                <BotaoDeMais
                  rotulo={definition.name}
                  aberto={criandoEm === definition.id}
                  onClick={() => (onMais ? onMais(definition.id) : setCriandoEm((atual) => (atual === definition.id ? null : definition.id)))}
                  {...(motivoDoMais ? { motivo: motivoDoMais } : {})}
                />
              }
              subtitulo={STATUS_CATEGORY_LABEL[definition.category] ?? definition.category}
            >
              {criandoEm === definition.id && onCreateInGroup ? (
                <CompositorNoGrupo
                  placeholder={`Nova Tarefa em “${definition.name}”`}
                  onCreate={(title, taskTypeId) => onCreateInGroup(title, definition.id, taskTypeId)}
                  seletor={seletorDeTipo}
                  onCancel={() => {
                    // Desistir (ou criar) devolve o foco ao "+" da coluna, não ao <body> (U-191).
                    focarMaisDaColuna(definition.id);
                    setCriandoEm(null);
                  }}
                />
              ) : null}
              {column.length === 0 ? (
                <VazioDaColuna texto={`Nenhuma Tarefa em “${definition.name}”.`} />
              ) : (
                column.map((task) => {
                  // O Contato decide: com ele, o cartão conversacional.
                  const conversacional = dadosDoCartaoConversacional(state, task);
                  const arraste = { onDragStart: () => setDragging(task.id), onDragEnd: () => setDragging(null) };
                  return conversacional ? (
                    <CartaoConversacional
                      key={task.id}
                      recente={task.id === recente}
                      data={conversacional}
                      onOpen={() => openTask(task.id)}
                      menu={menuDoCartao(task, task.title)}
                      {...arraste}
                    />
                  ) : (
                    <CartaoDeTarefa
                      key={task.id}
                      recente={task.id === recente}
                      state={state}
                      task={task}
                      onOpen={() => openTask(task.id)}
                      menu={menuDoCartao(task, nomeDoCartaoDeTarefa(task))}
                      {...arraste}
                    />
                  );
                })
              )}
            </ColunaDeQuadro>
          );
        })}
      </div>
    </RolagemNoTopo>
    </>
  );
}
