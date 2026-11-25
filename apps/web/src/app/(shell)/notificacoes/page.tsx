"use client";

/**
 * T51 — Notificações.
 *
 * There is no Notificação entity in the ontology: what the Member has to answer
 * is derived from records that already exist — Approvals addressed to them,
 * Conversations assigned to them, overdue Tasks, blocked Tasks. Registered in
 * PENDENCIAS-FRONTEND as an interface concept without an ontological base.
 *
 * WP2 (a auditoria achou 88 avisos, 86 deles Tarefas vencidas, numa coluna de
 * 6.380 px): as vencidas vêm da mais atrasada para a mais recente (vinham pela
 * ordem do código) e a seção mostra as `VENCIDAS_A_VISTA` mais atrasadas, com
 * o caminho para todas em Minhas Tarefas › Vencidas; quem comentou é dito pelo
 * nome de qualquer Ator (Membro, Agente, Automação, Integração), não "Alguém";
 * a contagem diz "88 avisos", não "88 item(ns)"; o texto cortado tem o inteiro
 * no `title`. O número do sino não muda: é o mesmo da barra e do painel (T51).
 */

import Link from "next/link";
import { useState } from "react";
import { useData } from "@/dados/store";
import { actorLabel } from "@n1/dominio/derive";
import type { Task } from "@n1/dominio/types";
import { plural } from "@/features/shell/assuntos-do-trilho";
import { useNotificacoesDoMembro } from "@/features/shell/use-notificacoes";
import { useFormat } from "@/features/shell/use-format";
import { BotaoLink, ConditionMarker, CorpoDeTela, EmptyState, PageHeader, Section, TextoTruncado } from "@/features/shell/ui";
import { ICONE_DE_OBJETO, Selo, SeloDaTarefa } from "@/features/estrutura/icone-de-tipo";

/** Quantas Tarefas vencidas a seção mostra; o resto está a um clique, em Minhas Tarefas › Vencidas. */
const VENCIDAS_A_VISTA = 10;

/** Da mais atrasada para a mais recente (a mesma ordem do Início e de Minhas Tarefas); sem data, no fim. */
function pelaMaisAtrasada(tarefas: readonly Task[]): Task[] {
  const chave = (task: Task): string => String(task.dueDate?.value ?? "9999");
  return [...tarefas].sort((a, b) => chave(a).localeCompare(chave(b)));
}

export default function NotificacoesPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const [now] = useState(() => new Date());

  // O mesmo hook que alimenta o sino da barra global e o painel: os números nunca discordam.
  const {
    aprovacoes: approvals,
    mencoes: mentions,
    observadas: watched,
    conversas: conversations,
    conversasTotal: conversationsTotal,
    vencidas: overdue,
    bloqueadas: blocked,
    execucoesFalhas: failedExecutions,
    total,
    carregando,
  } = useNotificacoesDoMembro();
  const vencidasEmOrdem = pelaMaisAtrasada(overdue);
  const vencidasAVista = vencidasEmOrdem.slice(0, VENCIDAS_A_VISTA);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Notificações" meta={total > 0 ? plural(total, "aviso", "avisos") : undefined} />

      <CorpoDeTela>
        {total === 0 && !carregando ? (
          <EmptyState
            title="Nada aguarda você."
            hint="Aparecem aqui Aprovações para você decidir, menções a você em Comentários e nas descrições, Comentários em Tarefas que você acompanha, Conversas atribuídas, Tarefas vencidas ou bloqueadas e Execuções que falharam."
          />
        ) : null}

        {approvals.length > 0 ? (
          <Section title="Aprovações para decidir" count={approvals.length}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {approvals.map((approval) => (
                <li key={approval.id}>
                  <Link href="/ia/aprovacoes" className="item-solto py-3">
                    <Selo icone={ICONE_DE_OBJETO.aprovacao} cor="var(--aviso)" lavado="var(--aviso-lavado)" />
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base text-[var(--texto)]">
                        {state.tools.find((t) => t.id === approval.object.toolId)?.name ?? approval.object.toolId}
                      </TextoTruncado>
                      <TextoTruncado className="app-sm text-[var(--texto-3)]">
                        {`motivo ${approval.reason}${
                          approval.origin.kind === "agentExecution" ? ` · vence ${fmt.relative(approval.origin.deadline, now.getTime())}` : ""
                        }`}
                      </TextoTruncado>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {mentions.length > 0 ? (
          <Section title="Menções a você" count={mentions.length}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {mentions.map((mencao) => {
                const { task } = mencao;
                if (mencao.tipo === "descricao") {
                  return (
                    <li key={`descricao-${task.id}`}>
                      <Link href={`/estrutura/tarefas/${task.id}`} className="item-solto py-3">
                        <SeloDaTarefa state={state} task={task} />
                        <span className="min-w-0 flex-1">
                          <TextoTruncado className="app-base text-[var(--texto)]">{`Menção a você na descrição de “${task.title}”`}</TextoTruncado>
                          <TextoTruncado className="app-sm text-[var(--texto-3)]">{mencao.trecho}</TextoTruncado>
                        </span>
                      </Link>
                    </li>
                  );
                }
                const { comment } = mencao;
                return (
                  <li key={comment.id}>
                    <Link href={`/estrutura/tarefas/${task.id}#comentario-${comment.id}`} className="item-solto py-3">
                      {/* A menção é sobre uma Tarefa: o selo é o do Tipo dela. */}
                      <SeloDaTarefa state={state} task={task} />
                      <span className="min-w-0 flex-1">
                        <TextoTruncado className="app-base text-[var(--texto)]">
                          {`${actorLabel(state, comment.author)} mencionou você em “${task.title}”`}
                        </TextoTruncado>
                        <TextoTruncado className="app-sm text-[var(--texto-3)]">{`${fmt.relative(comment.createdAt)} · ${comment.content}`}</TextoTruncado>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="app-meta px-1 pt-2">
              Uma menção em Comentário sai daqui quando a conversa é resolvida; uma menção na descrição sai quando o nome é tirado dela ou a Tarefa fecha.
            </p>
          </Section>
        ) : null}

        {watched.length > 0 ? (
          <Section title="Em Tarefas que você acompanha" count={watched.length}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {watched.map(({ task, comment }) => (
                <li key={comment.id}>
                  <Link href={`/estrutura/tarefas/${task.id}#comentario-${comment.id}`} className="item-solto py-3">
                    <SeloDaTarefa state={state} task={task} />
                    <span className="min-w-0 flex-1">
                      {/* O nome de quem comentou, de qualquer Ator (era "Alguém" para Automação e Integração). */}
                      <TextoTruncado className="app-base text-[var(--texto)]">{`${actorLabel(state, comment.author)} comentou em “${task.title}”`}</TextoTruncado>
                      <TextoTruncado className="app-sm text-[var(--texto-3)]">{`${fmt.relative(comment.createdAt)} · ${comment.content}`}</TextoTruncado>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="app-meta px-1 pt-2">
              Você acompanha estas Tarefas como observador. O aviso sai quando a conversa é resolvida, ou quando você deixa de acompanhar.
            </p>
          </Section>
        ) : null}

        {conversations.length > 0 ? (
          <Section title="Conversas atribuídas a você" count={conversationsTotal}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {conversations.map((conversation) => (
                <li key={conversation.id}>
                  <Link href={`/crm/caixa-de-entrada/${conversation.id}`} className="item-solto py-3">
                    <Selo icone={ICONE_DE_OBJETO.conversa} cor="var(--info)" lavado="var(--info-lavado)" />
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base text-[var(--texto)]">{conversation.contatoNome ?? "Contato não resolvido"}</TextoTruncado>
                      <TextoTruncado className="app-sm text-[var(--texto-3)]">{`${conversation.situacao} · ${conversation.titulo}`}</TextoTruncado>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {conversationsTotal > conversations.length ? (
              <p className="app-meta app-numero px-1 pt-2">
                Mostrando {conversations.length} de {conversationsTotal}. As demais estão na Caixa de Entrada.
              </p>
            ) : null}
          </Section>
        ) : null}

        {overdue.length > 0 ? (
          <Section title="Tarefas vencidas" count={overdue.length}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {vencidasAVista.map((task) => (
                <li key={task.id}>
                  <Link href={`/estrutura/tarefas/${task.id}`} className="item-solto py-3">
                    <SeloDaTarefa state={state} task={task} tom="erro" />
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base text-[var(--texto)]">{task.title}</TextoTruncado>
                      <TextoTruncado className="app-sm text-[var(--texto-3)]">
                        {[
                          state.taskTypes.find((t) => t.id === task.taskTypeId)?.name ?? "Tarefa",
                          task.readableId,
                          task.dueDate ? `vence ${fmt.taskDate(task.dueDate)}` : undefined,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </TextoTruncado>
                    </span>
                    <ConditionMarker tone="danger">Vencida</ConditionMarker>
                  </Link>
                </li>
              ))}
            </ul>
            {overdue.length > vencidasAVista.length ? (
              <div className="flex flex-wrap items-center gap-3 px-1 pt-2">
                <p className="app-meta app-numero">
                  As {vencidasAVista.length} mais atrasadas de {overdue.length}.
                </p>
                <BotaoLink href="/estrutura/tarefas?recorte=vencidas" size="sm" variant="ghost">
                  {`Ver as ${overdue.length} em Minhas Tarefas`}
                </BotaoLink>
              </div>
            ) : null}
          </Section>
        ) : null}

        {blocked.length > 0 ? (
          <Section title="Tarefas bloqueadas" count={blocked.length}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {blocked.map((task) => (
                <li key={task.id}>
                  <Link href={`/estrutura/tarefas/${task.id}`} className="item-solto py-3">
                    <SeloDaTarefa state={state} task={task} tom="aviso" />
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base text-[var(--texto)]">{task.title}</TextoTruncado>
                      <TextoTruncado className="app-sm text-[var(--texto-3)]">
                        {[state.taskTypes.find((t) => t.id === task.taskTypeId)?.name ?? "Tarefa", task.readableId].filter(Boolean).join(" · ")}
                      </TextoTruncado>
                    </span>
                    <ConditionMarker tone="warning">Bloqueada por Dependência</ConditionMarker>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        {failedExecutions.length > 0 ? (
          <Section title="Execuções que falharam" count={failedExecutions.length}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {failedExecutions.map((execution) => (
                <li key={execution.id}>
                  <Link href={`/ia/execucoes/${execution.id}`} className="item-solto py-3">
                    <Selo icone={ICONE_DE_OBJETO.execucao} cor="var(--erro)" lavado="var(--erro-lavado)" />
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base text-[var(--texto)]">
                        {state.agents.find((a) => a.id === execution.agentId)?.name ?? "Agente"}
                      </TextoTruncado>
                      <TextoTruncado className="app-sm text-[var(--texto-3)]">
                        {`${execution.terminationReason ?? "sem motivo registrado"} · ${fmt.relative(execution.startedAt, now.getTime())}`}
                      </TextoTruncado>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
      </CorpoDeTela>
    </div>
  );
}
