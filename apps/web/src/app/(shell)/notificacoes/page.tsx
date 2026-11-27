"use client";

/**
 * T51 — Notificações.
 *
 * There is no Notificação entity in the ontology: what the Member has to answer
 * is derived from records that already exist — Approvals addressed to them,
 * Conversations assigned to them, overdue Tasks, blocked Tasks. Registered in
 * PENDENCIAS-FRONTEND as an interface concept without an ontological base.
 *
 * 18-17 (D-18-01): as Tarefas, Aprovações e menções vêm do digesto do servidor, cortadas em 50 por grupo; a contagem
 * de cada seção é o total exato (`totais`) e, cortada, a seção diz "Mostrando N de M.". Clicar numa Tarefa abre a
 * ficha por id (`/estrutura/tarefas/<id>`), sem carregar a Lista dela.
 */

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { useData } from "@/dados/store";
import { useNotificacoesDoMembro } from "@/features/shell/use-notificacoes";
import { useFormat } from "@/features/shell/use-format";
import { ConditionMarker, CorpoDeTela, EmptyState, PageHeader, Section } from "@/features/shell/ui";
import { ICONE_DE_OBJETO, Selo, SeloDaTarefa } from "@/features/estrutura/icone-de-tipo";

/** O que foi cortado, dito: "Mostrando 50 de 63." (PADROES §15). A seção inteira não diz nada. */
function Corte({ mostrando, total }: { readonly mostrando: number; readonly total: number }) {
  if (total <= mostrando) return null;
  return (
    <p className="app-meta app-numero px-1 pt-2">
      Mostrando {mostrando} de {total}.
    </p>
  );
}

/** As seções de Tarefas ainda não chegaram: a forma delas, sem número nenhum. */
function EsqueletoDasSecoes() {
  return (
    <div role="status" aria-label="Carregando as notificações" className="pilha-solta">
      {[0, 1, 2].map((k) => (
        <span key={k} aria-hidden="true" className="esqueleto block" style={{ width: "100%", height: "var(--linha-altura)", "--i": k } as CSSProperties} />
      ))}
    </div>
  );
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
    totais,
    total,
    carregando,
    digestoPronto,
  } = useNotificacoesDoMembro();

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Notificações" meta={total > 0 ? `${total} item(ns)` : undefined} />

      <CorpoDeTela>
        {total === 0 && !carregando ? (
          <EmptyState
            title="Nada aguarda você."
            hint="Aparecem aqui Aprovações para você decidir, menções a você em Comentários e nas descrições, Comentários em Tarefas que você acompanha, Conversas atribuídas, Tarefas vencidas ou bloqueadas e Execuções que falharam."
          />
        ) : null}

        {!digestoPronto ? <EsqueletoDasSecoes /> : null}

        {approvals.length > 0 ? (
          <Section title="Aprovações para decidir" count={totais.aprovacoes}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {approvals.map((approval) => (
                <li key={approval.id}>
                  <Link href="/ia/aprovacoes" className="item-solto py-3">
                    <Selo icone={ICONE_DE_OBJETO.aprovacao} cor="var(--aviso)" lavado="var(--aviso-lavado)" />
                    <span className="min-w-0 flex-1">
                      <span className="app-base block truncate text-[var(--texto)]">
                        {state.tools.find((t) => t.id === approval.object.toolId)?.name ??
                          approval.object.toolId}
                      </span>
                      <span className="app-sm block truncate text-[var(--texto-3)]">
                        motivo {approval.reason}
                        {approval.origin.kind === "agentExecution"
                          ? ` · vence ${fmt.relative(approval.origin.deadline, now.getTime())}`
                          : ""}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Corte mostrando={approvals.length} total={totais.aprovacoes} />
          </Section>
        ) : null}

        {mentions.length > 0 ? (
          <Section title="Menções a você" count={totais.mencoes}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {mentions.map((mencao) => {
                const { task } = mencao;
                if (mencao.tipo === "descricao") {
                  return (
                    <li key={`descricao-${task.id}`}>
                      <Link href={`/estrutura/tarefas/${task.id}`} className="item-solto py-3">
                        <SeloDaTarefa state={state} task={task} />
                        <span className="min-w-0 flex-1">
                          <span className="app-base block truncate text-[var(--texto)]">
                            Menção a você na descrição de “{task.title}”
                          </span>
                          <span className="app-sm block truncate text-[var(--texto-3)]">{mencao.trecho}</span>
                        </span>
                      </Link>
                    </li>
                  );
                }
                const { comment } = mencao;
                const author =
                  comment.author.kind === "member"
                    ? state.members.find((m) => m.id === comment.author.id)?.displayName
                    : state.agents.find((a) => a.id === comment.author.id)?.name;
                return (
                  <li key={comment.id}>
                    <Link href={`/estrutura/tarefas/${task.id}#comentario-${comment.id}`} className="item-solto py-3">
                      {/* A menção é sobre uma Tarefa: o selo é o do Tipo dela. */}
                      <SeloDaTarefa state={state} task={task} />
                      <span className="min-w-0 flex-1">
                        <span className="app-base block truncate text-[var(--texto)]">
                          {author ?? "Alguém"} mencionou você em “{task.title}”
                        </span>
                        <span className="app-sm block truncate text-[var(--texto-3)]">
                          {fmt.relative(comment.createdAt)} · {comment.content}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="app-meta px-1 pt-2">
              Uma menção em Comentário sai daqui quando a conversa é resolvida; uma menção na descrição sai quando o nome é tirado dela ou a Tarefa fecha.
            </p>
            <Corte mostrando={mentions.length} total={totais.mencoes} />
          </Section>
        ) : null}

        {watched.length > 0 ? (
          <Section title="Em Tarefas que você acompanha" count={totais.observadas}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {watched.map(({ task, comment }) => {
                const author =
                  comment.author.kind === "member"
                    ? state.members.find((m) => m.id === comment.author.id)?.displayName
                    : state.agents.find((a) => a.id === comment.author.id)?.name;
                return (
                  <li key={comment.id}>
                    <Link href={`/estrutura/tarefas/${task.id}#comentario-${comment.id}`} className="item-solto py-3">
                      <SeloDaTarefa state={state} task={task} />
                      <span className="min-w-0 flex-1">
                        <span className="app-base block truncate text-[var(--texto)]">
                          {author ?? "Alguém"} comentou em “{task.title}”
                        </span>
                        <span className="app-sm block truncate text-[var(--texto-3)]">
                          {fmt.relative(comment.createdAt)} · {comment.content}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <p className="app-meta px-1 pt-2">
              Você acompanha estas Tarefas como observador. O aviso sai quando a conversa é resolvida, ou quando você deixa de acompanhar.
            </p>
            <Corte mostrando={watched.length} total={totais.observadas} />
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
                      <span className="app-base block truncate text-[var(--texto)]">
                        {conversation.contatoNome ?? "Contato não resolvido"}
                      </span>
                      <span className="app-sm block truncate text-[var(--texto-3)]">
                        {conversation.situacao} · {conversation.titulo}
                      </span>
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
          <Section title="Tarefas vencidas" count={totais.vencidas}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {overdue.map((task) => (
                <li key={task.id}>
                  <Link href={`/estrutura/tarefas/${task.id}`} className="item-solto py-3">
                    <SeloDaTarefa state={state} task={task} tom="erro" />
                    <span className="min-w-0 flex-1">
                      <span className="app-base block truncate text-[var(--texto)]">{task.title}</span>
                      <span className="app-sm block truncate text-[var(--texto-3)]">
                        {state.taskTypes.find((t) => t.id === task.taskTypeId)?.name ?? "Tarefa"}
                        {task.readableId ? ` · ${task.readableId}` : ""}
                        {task.dueDate ? ` · vence ${fmt.taskDate(task.dueDate)}` : ""}
                      </span>
                    </span>
                    <ConditionMarker tone="danger">Vencida</ConditionMarker>
                  </Link>
                </li>
              ))}
            </ul>
            <Corte mostrando={overdue.length} total={totais.vencidas} />
          </Section>
        ) : null}

        {blocked.length > 0 ? (
          <Section title="Tarefas bloqueadas" count={totais.bloqueadas}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {blocked.map((task) => (
                <li key={task.id}>
                  <Link href={`/estrutura/tarefas/${task.id}`} className="item-solto py-3">
                    <SeloDaTarefa state={state} task={task} tom="aviso" />
                    <span className="min-w-0 flex-1">
                      <span className="app-base block truncate text-[var(--texto)]">{task.title}</span>
                      <span className="app-sm block truncate text-[var(--texto-3)]">
                        {state.taskTypes.find((t) => t.id === task.taskTypeId)?.name ?? "Tarefa"}
                        {task.readableId ? ` · ${task.readableId}` : ""}
                      </span>
                    </span>
                    <ConditionMarker tone="warning">Bloqueada por Dependência</ConditionMarker>
                  </Link>
                </li>
              ))}
            </ul>
            <Corte mostrando={blocked.length} total={totais.bloqueadas} />
          </Section>
        ) : null}

        {failedExecutions.length > 0 ? (
          <Section title="Execuções que falharam" count={totais.execucoesFalhas}>
            <ul className="cascata pilha-solta" data-chegada="foco">
              {failedExecutions.map((execution) => (
                <li key={execution.id}>
                  <Link href={`/ia/execucoes/${execution.id}`} className="item-solto py-3">
                    <Selo icone={ICONE_DE_OBJETO.execucao} cor="var(--erro)" lavado="var(--erro-lavado)" />
                    <span className="min-w-0 flex-1">
                      <span className="app-base block truncate text-[var(--texto)]">
                        {state.agents.find((a) => a.id === execution.agentId)?.name ?? "Agente"}
                      </span>
                      <span className="app-sm block truncate text-[var(--texto-3)]">
                        {execution.terminationReason ?? "sem motivo registrado"} ·{" "}
                        {fmt.relative(execution.startedAt, now.getTime())}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Corte mostrando={failedExecutions.length} total={totais.execucoesFalhas} />
          </Section>
        ) : null}
      </CorpoDeTela>
    </div>
  );
}
