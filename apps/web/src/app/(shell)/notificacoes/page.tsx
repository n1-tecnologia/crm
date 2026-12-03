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
 *
 * Segunda passada (U-052): duas abas, "Novidades" (Aprovações, menções,
 * comentários, Conversas, bloqueadas e Execuções) e "Vencidas" (o resumo, as 10
 * mais atrasadas e o caminho para todas), cada uma com a contagem. A aba vai ao
 * endereço (`?aba=vencidas`). Antes as 86 vencidas empilhavam no meio das
 * novidades, e o comentário novo sumia entre elas. Marcar como lida e dispensar
 * pedem uma entidade de Notificação que o domínio não tem (backend).
 *
 * 18-17 (D-18-01): as Tarefas, Aprovações e menções vêm do digesto do servidor, cortadas em 50 por grupo; a contagem
 * de cada seção, das abas e do resumo é o total exato (`totais`) e, cortada, a seção diz "Mostrando N de M.". Clicar
 * numa Tarefa abre a ficha por id (`/estrutura/tarefas/<id>`), sem carregar a Lista dela. Sem o digesto, a tela mostra
 * a forma das seções (esqueleto) e nenhum número: nem o 0 da aba Vencidas nem o "Nenhuma Tarefa vencida".
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type CSSProperties } from "react";
import { useData } from "@/dados/store";
import { actorLabel } from "@n1/dominio/derive";
import type { Task } from "@n1/dominio/types";
import { APPROVAL_REASON_LABEL } from "@/features/shell/format";
import { useNotificacoesDoMembro } from "@/features/shell/use-notificacoes";
import { useFormat } from "@/features/shell/use-format";
import {
  Abas,
  BotaoLink,
  Button,
  ConditionMarker,
  CorpoDeTela,
  EmptyState,
  PageHeader,
  Section,
  TextoTruncado,
  ehSingular,
  idDaAba,
  idDoPainel,
  limparTextoDoDominio,
} from "@/features/shell/ui";
import { ICONE_DE_OBJETO, Selo, SeloDaTarefa } from "@/features/estrutura/icone-de-tipo";

/** O que foi cortado, dito: "Mostrando 50 de 63." (PADROES §15). A seção inteira não diz nada. */
function Corte({ mostrando, total }: { readonly mostrando: number; readonly total: number }) {
  if (total <= mostrando) return null;
  return (
    <p className="app-meta app-numero px-1 pt-2">
      {`Mostrando ${mostrando} de ${total}.`}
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

/** Quantas Tarefas vencidas a seção mostra; o resto está a um clique, em Minhas Tarefas › Vencidas. */
const VENCIDAS_A_VISTA = 10;

/** U-052 — as abas da tela, e a do endereço (`?aba=`): só as conhecidas valem; o resto abre em Novidades. */
type AbaDasNotificacoes = "novidades" | "vencidas";
const ID_DAS_ABAS = "notificacoes";
function abaDasNotificacoes(valor: string | null): AbaDasNotificacoes {
  return valor === "vencidas" ? "vencidas" : "novidades";
}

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
    totais,
    total,
    carregando,
    digestoPronto,
  } = useNotificacoesDoMembro();
  const vencidasEmOrdem = pelaMaisAtrasada(overdue);
  const vencidasAVista = vencidasEmOrdem.slice(0, VENCIDAS_A_VISTA);
  // U-052: o que é novidade é tudo menos as vencidas (o sino continua contando tudo, T51). A lista de vencidas vem
  // cortada em 50 (18-17): quem conta é o total exato do digesto, não o comprimento dela.
  const vencidasTotal = totais.vencidas;
  const novidades = total - vencidasTotal;

  // A aba do endereço manda; trocar grava o `?aba=` e troca na hora (o ajuste é no render, sem efeito).
  const parametros = useSearchParams();
  const roteador = useRouter();
  const doEndereco = abaDasNotificacoes(parametros.get("aba"));
  const [aba, setAba] = useState<AbaDasNotificacoes>(doEndereco);
  const [vista, setVista] = useState<AbaDasNotificacoes>(doEndereco);
  if (vista !== doEndereco) {
    setVista(doEndereco);
    setAba(doEndereco);
  }
  const trocarDeAba = (chave: string) => {
    const proxima = abaDasNotificacoes(chave);
    setAba(proxima);
    const busca = new URLSearchParams(parametros.toString());
    if (proxima === "novidades") busca.delete("aba");
    else busca.set("aba", proxima);
    roteador.replace(busca.size > 0 ? `/notificacoes?${busca}` : "/notificacoes", { scroll: false });
  };
  /*
    Revisão do U-052: o "Ver as vencidas" do vazio sai da tela com o painel de Novidades no mesmo gesto, e o foco
    caía no <body>. Ele vai à aba Vencidas, que já está na fileira (fora do Tab até ser a ativa, mas focável): dali,
    o Tab seguinte entra no painel dela.
  */
  const verAsVencidas = () => {
    trocarDeAba("vencidas");
    document.getElementById(idDaAba(ID_DAS_ABAS, "vencidas"))?.focus();
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Notificações" meta={total > 0 ? fmt.contagem(total, "aviso", "avisos") : undefined} />

      {total > 0 || carregando ? (
        <Abas
          abas={[
            { chave: "novidades", rotulo: "Novidades", ...(digestoPronto ? { contador: novidades } : {}) },
            { chave: "vencidas", rotulo: "Vencidas", ...(digestoPronto ? { contador: vencidasTotal } : {}) },
          ]}
          ativa={aba}
          aoTrocar={trocarDeAba}
          rotulo="Notificações"
          idBase={ID_DAS_ABAS}
        />
      ) : null}

      <CorpoDeTela>
        {total === 0 && !carregando ? (
          <EmptyState
            title="Nada aguarda você."
            hint="Aparecem aqui Aprovações para você decidir, menções a você em Comentários e nas descrições, Comentários em Tarefas que você acompanha, Conversas atribuídas, Tarefas vencidas ou bloqueadas e Execuções que falharam."
          />
        ) : (
          <div role="tabpanel" id={idDoPainel(ID_DAS_ABAS, aba)} aria-labelledby={idDaAba(ID_DAS_ABAS, aba)}>
            {aba === "novidades" && novidades === 0 && !carregando ? (
              <EmptyState
                title="Nenhuma novidade."
                hint={
                  // Fechamento · Frente D5 (U-064): com uma só, a frase concorda ("A Tarefa vencida está…", nunca "As 1 … estão").
                  vencidasTotal > 0
                    ? ehSingular(vencidasTotal)
                      ? "A Tarefa vencida está na aba Vencidas."
                      : `As ${fmt.contagem(vencidasTotal, "Tarefa vencida", "Tarefas vencidas")} estão na aba Vencidas.`
                    : "Aparecem aqui Aprovações para você decidir, menções a você, Comentários em Tarefas que você acompanha, Conversas atribuídas, Tarefas bloqueadas e Execuções que falharam."
                }
                {...(vencidasTotal > 0
                  ? {
                      action: (
                        <Button size="sm" onClick={verAsVencidas}>
                          Ver as vencidas
                        </Button>
                      ),
                    }
                  : {})}
              />
            ) : null}

            {!digestoPronto ? <EsqueletoDasSecoes /> : null}

            {aba === "novidades" && approvals.length > 0 ? (
              <Section title="Aprovações para decidir" count={totais.aprovacoes}>
                <ul className="cascata pilha-solta" data-chegada="foco">
                  {approvals.map((approval) => (
                    <li key={approval.id}>
                      <Link href="/ia/aprovacoes" className="item-solto py-3">
                        <Selo icone={ICONE_DE_OBJETO.aprovacao} cor="var(--aviso)" lavado="var(--aviso-lavado)" />
                        <span className="min-w-0 flex-1">
                          <TextoTruncado className="app-base text-[var(--texto)]">
                            {state.tools.find((t) => t.id === approval.object.toolId)?.name ?? approval.object.toolId}
                          </TextoTruncado>
                          {/* Fechamento · Frente D5 (U-064): o motivo em palavras, como na tela de Aprovações (era a chave crua: "motivo permissao"). */}
                          <TextoTruncado className="app-sm text-[var(--texto-3)]">
                            {`motivo: ${APPROVAL_REASON_LABEL[approval.reason] ?? approval.reason}${
                              approval.origin.kind === "agentExecution" ? ` · vence ${fmt.relative(approval.origin.deadline, now.getTime())}` : ""
                            }`}
                          </TextoTruncado>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Corte mostrando={approvals.length} total={totais.aprovacoes} />
              </Section>
            ) : null}

            {aba === "novidades" && mentions.length > 0 ? (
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
                <Corte mostrando={mentions.length} total={totais.mencoes} />
              </Section>
            ) : null}

            {aba === "novidades" && watched.length > 0 ? (
              <Section title="Em Tarefas que você acompanha" count={totais.observadas}>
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
                  Você acompanha estas Tarefas como Observador. O aviso sai quando a conversa é resolvida, ou quando você deixa de acompanhar.
                </p>
                <Corte mostrando={watched.length} total={totais.observadas} />
              </Section>
            ) : null}

            {aba === "novidades" && conversations.length > 0 ? (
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
                    {`Mostrando ${fmt.number(conversations.length)} de ${fmt.number(conversationsTotal)}. As demais estão na Caixa de Entrada.`}
                  </p>
                ) : null}
              </Section>
            ) : null}

            {aba === "vencidas" && digestoPronto && vencidasTotal === 0 ? (
              <EmptyState title="Nenhuma Tarefa vencida." hint="As Tarefas atribuídas a você que passam do vencimento aparecem aqui." />
            ) : null}

            {aba === "vencidas" && vencidasTotal > 0 ? (
              <Section title="Tarefas vencidas" count={vencidasTotal}>
                {/* U-052: o resumo primeiro; a lista completa mora em Minhas Tarefas › Vencidas. */}
                <p className="app-base px-1 pb-2" style={{ color: "var(--texto-2)" }}>
                  {vencidasTotal > vencidasAVista.length
                    ? // A lista do digesto vem cortada em 50 e na ordem do servidor: só com ela inteira (`overdue` = total) as 10 são as
                      // mais atrasadas de todas; cortada, a frase não promete isso.
                      `Você tem ${fmt.contagem(vencidasTotal, "Tarefa vencida", "Tarefas vencidas")}. Aqui estão ${
                        overdue.length < vencidasTotal ? `${fmt.number(vencidasAVista.length)} delas` : `as ${fmt.number(vencidasAVista.length)} mais atrasadas`
                      }.`
                    : `Você tem ${fmt.contagem(vencidasTotal, "Tarefa vencida", "Tarefas vencidas")}, da mais atrasada à mais recente.`}
                </p>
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
                {vencidasTotal > vencidasAVista.length ? (
                  <div className="flex flex-wrap items-center gap-3 px-1 pt-2">
                    <BotaoLink href="/estrutura/tarefas?recorte=vencidas" size="sm" variant="ghost">
                      {`Ver as ${fmt.number(vencidasTotal)} em Minhas Tarefas`}
                    </BotaoLink>
                  </div>
                ) : null}
              </Section>
            ) : null}

            {aba === "novidades" && blocked.length > 0 ? (
              <Section title="Tarefas bloqueadas" count={totais.bloqueadas}>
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
                <Corte mostrando={blocked.length} total={totais.bloqueadas} />
              </Section>
            ) : null}

            {aba === "novidades" && failedExecutions.length > 0 ? (
              <Section title="Execuções que falharam" count={totais.execucoesFalhas}>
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
                            {/* O motivo é a frase do domínio, lida direto: sem o código de regra nem o plural de máquina (U-064). */}
                            {`${execution.terminationReason ? limparTextoDoDominio(execution.terminationReason) : "sem motivo registrado"} · ${fmt.relative(execution.startedAt, now.getTime())}`}
                          </TextoTruncado>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Corte mostrando={failedExecutions.length} total={totais.execucoesFalhas} />
              </Section>
            ) : null}
          </div>
        )}
      </CorpoDeTela>
    </div>
  );
}
