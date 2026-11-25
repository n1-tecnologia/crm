"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRun } from "@/dados/store";
import { changeTaskStatus } from "@n1/dominio/operations";
import type { effectiveListConfig } from "@n1/dominio/derive";
import { STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { useRecente } from "@/features/shell/recente";
import { ColunaDeQuadro, VazioDaColuna } from "@/features/shell/quadro";
import { Button, RolagemNoTopo } from "@/features/shell/ui";
import { BotaoDeMais, CompositorNoGrupo } from "@/features/estrutura/novo-no-grupo";
import { CartaoDeTarefa } from "@/features/estrutura/cartao-de-tarefa";
import { quitacoesDaLista, statusDeHistorico, valorDaConta, type FinanceProfile } from "@/features/estrutura/financeiro/lens";
import { fatiaDaPagina, naOrdemDoEstado, ordenarContas, primeiraDaProxima } from "@/features/estrutura/financeiro/pagina-de-contas";
import { useContasAVista } from "@/features/estrutura/financeiro/use-contas-a-vista";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";

type Definition = NonNullable<
  ReturnType<typeof effectiveListConfig>
>["statusSet"]["definitions"][number];

/**
 * Quantos cartões uma coluna de uma Lista FINANCEIRA desenha por vez. Contas a
 * pagar tem 2.902 contas em "pago": montar todas travava a página (U-166). A
 * coluna mostra a primeira página e diz quantas faltam; "Mostrar mais"
 * acrescenta outra.
 *
 * WP6b (pente fino): só a Lista financeira pagina, ordena e guarda as contas à
 * vista; o Quadro das outras Listas operacionais segue como era (todos os
 * cartões, na ordem que chegam). Este arquivo é do pacote da Estrutura: a
 * paginação de todo Quadro fica como pendência dele.
 */
export const CARTOES_POR_COLUNA = 30;

/**
 * O Quadro das Listas operacionais — e das Contas (Financeiro) — no quadro
 * padrão (`features/shell/quadro.tsx`): a mesma coluna e a mesma anatomia de
 * cartão do quadro de Negócios (fim de 2026-09-23: "tudo que for quadro, a
 * visualização deve ser igual à da segunda imagem"). Numa Lista financeira a
 * coluna soma o valor das Contas e o cartão destaca o valor. O "+" do cabeçalho
 * da coluna é o único gatilho de criação: a coluna vazia só diz que está vazia
 * (como no quadro de Negócios, WP5) e continua sendo o alvo do arraste.
 */
export function QuadroDeTarefas({
  state,
  tasks,
  definitions,
  onError,
  openTask,
  financeiro,
  onCreateInGroup,
  seletorDeTipo,
  criacaoRecusada,
  report,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly definitions: readonly Definition[];
  readonly onError: (message: string | null) => void;
  readonly openTask: (taskId: string) => void;
  /** A lente financeira da Lista: a coluna soma e o cartão destaca o valor. */
  readonly financeiro?: FinanceProfile;
  /** O "+" da coluna: a Tarefa nasce naquele Status. */
  readonly onCreateInGroup?: (title: string, statusId: string, taskTypeId?: string) => boolean;
  readonly seletorDeTipo?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
  readonly criacaoRecusada?: string;
  /** O aviso do arraste que gravou (WP4, escritor-A-22): a Tarefa e para onde foi. A recusa segue por `onError`. */
  readonly report?: (result: { ok: boolean; error?: string }, message: string) => void;
}) {
  const run = useRun();
  const fmt = useFormat();
  const [dragging, setDragging] = useState<string | null>(null);
  const recente = useRecente();
  const [criandoEm, setCriandoEm] = useState<string | null>(null);
  /** Quantos cartões cada coluna desenha; sem entrada, uma página. Só na Lista financeira. */
  const [limites, setLimites] = useState<ReadonlyMap<string, number>>(new Map());
  /** A conta recém-criada, a solta numa coluna, a não confirmada e a aberta: à vista mesmo além da página, no topo da coluna. */
  const aVista = useContasAVista(tasks, financeiro !== undefined);
  /** O cartão que o "Mostrar mais" acabou de trazer: o foco vai para ele (na última página, o botão some). */
  const focarDepois = useRef<{ readonly coluna: HTMLElement; readonly indice: number } | null>(null);
  /** O rodapé de cada coluna: dele se acha a coluna na hora do clique. */
  const rodapes = useRef(new Map<string, HTMLSpanElement>());
  useEffect(() => {
    const alvo = focarDepois.current;
    if (alvo === null) return;
    focarDepois.current = null;
    alvo.coluna.querySelectorAll<HTMLElement>(".card-negocio")[alvo.indice]?.focus();
  });
  const motivoDoMais = onCreateInGroup ? criacaoRecusada : (criacaoRecusada ?? "Esta Lista não recebe Tarefas novas.");
  const nomeDoItem = financeiro ? "conta" : "Tarefa";
  /*
   * A ordem antes do corte (PADRÕES §15), só na Lista financeira: a da
   * Visualização, quando ela ordena; senão, as colunas abertas por vencimento e
   * as de histórico (pago, negado; recebido, descartado) do mais recente para o
   * mais antigo. O índice das quitações sai uma vez por render.
   */
  const ordemDaVisualizacao = financeiro === undefined || !naOrdemDoEstado(state, tasks);
  const quitacoes = financeiro && !ordemDaVisualizacao ? quitacoesDaLista(state, financeiro.listId) : undefined;
  const mostrarMais = (statusId: string, ordenados: readonly Task[], limite: number) => {
    const coluna = rodapes.current.get(statusId)?.closest<HTMLElement>(".trilho");
    const proximo = primeiraDaProxima(ordenados, limite, aVista, CARTOES_POR_COLUNA);
    const depois = fatiaDaPagina(ordenados, limite + CARTOES_POR_COLUNA, aVista, CARTOES_POR_COLUNA).visiveis;
    focarDepois.current = coluna && proximo ? { coluna, indice: depois.indexOf(proximo) } : null;
    setLimites((atual) => new Map(atual).set(statusId, limite + CARTOES_POR_COLUNA));
  };

  const drop = (statusId: string) => {
    if (!dragging) return;
    const arrastada = tasks.find((task) => task.id === dragging);
    const destino = definitions.find((definition) => definition.id === statusId);
    setDragging(null);
    // Soltar na própria coluna não muda nada: nada a gravar, nada a avisar.
    if (!arrastada || arrastada.statusId === statusId) return;
    const result = run((data, memberId) =>
      changeTaskStatus(data, memberId, dragging, statusId),
    );
    if (result.ok && report) report(result, `“${arrastada.title}” foi para ${destino?.name ?? "outro Status"}.`);
    else onError(result.ok ? null : result.error);
  };

  return (
    <RolagemNoTopo>
      <div className="flex gap-4">
        {definitions.map((definition) => {
          const group = tasks.filter((task) => task.statusId === definition.id);
          const soma = financeiro ? group.reduce((total, task) => total + valorDaConta(task), 0) : 0;
          const limite = limites.get(definition.id) ?? CARTOES_POR_COLUNA;
          const ordenados =
            financeiro && !ordemDaVisualizacao && group.length > 1
              ? ordenarContas(state, group, statusDeHistorico(financeiro, definition.id), quitacoes)
              : group;
          const fatia = financeiro ? fatiaDaPagina(ordenados, limite, aVista, CARTOES_POR_COLUNA) : undefined;
          const visiveis = fatia?.visiveis ?? group;
          return (
            <ColunaDeQuadro
              key={definition.id}
              contagem={group.length}
              nome={definition.name}
              cor={definition.color}
              onDrop={() => drop(definition.id)}
              mais={
                <BotaoDeMais
                  rotulo={definition.name}
                  aberto={criandoEm === definition.id}
                  onClick={() => setCriandoEm((atual) => (atual === definition.id ? null : definition.id))}
                  {...(motivoDoMais ? { motivo: motivoDoMais } : {})}
                />
              }
              subtitulo={`${STATUS_CATEGORY_LABEL[definition.category] ?? definition.category}${financeiro ? ` · ${fmt.money({ amount: soma, currency: "BRL" })}` : ""}`}
              {...(fatia && fatia.faltam > 0
                ? {
                    rodape: (
                      <span
                        ref={(no) => {
                          if (no) rodapes.current.set(definition.id, no);
                          else rodapes.current.delete(definition.id);
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="app-numero">
                          Mostrando {fmt.number(visiveis.length)} de {fmt.number(group.length)}
                        </span>
                        {/* O botão diz de que coluna é: o mesmo nome em toda coluna não dizia. */}
                        <Button size="sm" variant="ghost" onClick={() => mostrarMais(definition.id, ordenados, limite)}>
                          {`Mostrar mais ${fmt.number(fatia.proximas || Math.min(CARTOES_POR_COLUNA, fatia.faltam))} `}
                          <span className="sr-only">{`em ${definition.name}`}</span>
                        </Button>
                      </span>
                    ),
                  }
                : {})}
            >
              {criandoEm === definition.id && onCreateInGroup ? (
                <CompositorNoGrupo
                  placeholder={`Nova em ${definition.name}`}
                  onCreate={(title, taskTypeId) => onCreateInGroup(title, definition.id, taskTypeId)}
                  seletor={seletorDeTipo}
                  onCancel={() => setCriandoEm(null)}
                />
              ) : null}
              {group.length === 0 ? (
                <VazioDaColuna texto={`Nenhuma ${nomeDoItem} em “${definition.name}”.`} />
              ) : (
                visiveis.map((task) => (
                  <CartaoDeTarefa
                    key={task.id}
                    state={state}
                    task={task}
                    {...(financeiro ? { financeiro } : {})}
                    onOpen={() => openTask(task.id)}
                    onDragStart={() => setDragging(task.id)}
                    onDragEnd={() => setDragging(null)}
                    recente={task.id === recente}
                  />
                ))
              )}
            </ColunaDeQuadro>
          );
        })}
      </div>
    </RolagemNoTopo>
  );
}
