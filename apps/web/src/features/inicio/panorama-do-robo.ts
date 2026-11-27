"use client";

/**
 * O PANORAMA DO ROBÔ — o que ele sabe do Membro, lido do armazém NA HORA da
 * pergunta (não na renderização: a tela do Início nasce igual no servidor e no
 * navegador, e "vencida" depende de agora). Alimenta `responderEmTexto`.
 * Desde o 15-23 o CRM vem de `GET /crm/inicio/panorama`, não do store.
 */

import { useCallback } from "react";
import type { PanoramaDoCrm } from "@n1/dominio/crm/inicio";
import type { DigestoDoMembro } from "@n1/dominio/digesto-do-membro";
import type { DataState } from "@n1/dominio/state";
import { usePanoramaDoCrm } from "@/dados/crm/inicio";
import { useData, useSession } from "@/dados/store";
import { useDigestoDoMembro } from "@/dados/tarefas/digesto";
import type { Formatters } from "@/features/shell/format";
import { useNotificacoesDoMembro, type TotaisDasNotificacoes } from "@/features/shell/use-notificacoes";
import { useFormat } from "@/features/shell/use-format";
import { responderEmTexto, type Panorama } from "./respostas-do-robo";

/** Quantos títulos e nomes o robô cita. */
const CITADOS = 3;

/** O que `useNotificacoesDoMembro` diz e o robô conta: o total do selo e o tamanho inteiro de cada lista. */
export interface NotificacoesDoPanorama {
  readonly total: number;
  readonly conversasTotal: number;
  readonly totais: TotaisDasNotificacoes;
}

/**
 * O que o robô sabe. As Tarefas saem do digesto do servidor (`useDigestoDoMembro`, 18-17: o store fatiado não as tem),
 * por `digesto`; Contatos, Negócios e Conversas abertas saem do que o servidor somou
 * (`GET /crm/inicio/panorama`, 15-18), que chega por `panorama`: sem eles (carregando, recusado) ou com o bloco
 * `null` (Papel sem `ler`), o número é zero e o valor ponderado some, nunca um palpite.
 */
export function montarPanorama(
  state: DataState,
  memberId: string | undefined,
  formato: Formatters,
  agora: Date,
  notificacoes: NotificacoesDoPanorama | null,
  panorama: PanoramaDoCrm | undefined,
  digesto?: DigestoDoMembro,
): Panorama {
  const membro = state.members.find((m) => m.id === memberId);
  const abertos = panorama?.negociosAbertos ?? null;
  const valorPonderado =
    abertos && abertos.valorPonderado !== null && abertos.moeda !== null
      ? formato.money({ amount: abertos.valorPonderado, currency: abertos.moeda })
      : null;
  return {
    nome: membro?.displayName.trim().split(/\s+/)[0] ?? "",
    tarefas: {
      abertas: memberId ? (digesto?.abertas.total ?? 0) : 0,
      vencidas: memberId ? (digesto?.grupos.vencidas ?? 0) : 0,
      // As vencidas do digesto vêm na ordem do estado, como `tarefasAbertasDoMembro` dava.
      urgentes: memberId ? (digesto?.notificacoes.vencidas ?? []).slice(0, CITADOS).map((tarefa) => tarefa.title) : [],
    },
    notificacoes: {
      total: notificacoes?.total ?? 0,
      mencoes: notificacoes?.totais.mencoes ?? 0,
      aprovacoes: notificacoes?.totais.aprovacoes ?? 0,
      conversas: notificacoes?.conversasTotal ?? 0,
      vencidas: notificacoes?.totais.vencidas ?? 0,
    },
    contatos: {
      total: panorama?.contatosTotal ?? 0,
      recentes: (panorama?.contatosRecentes ?? []).slice(0, CITADOS).map((contato) => contato.nome),
    },
    negocios: { abertos: abertos?.quantidade ?? 0, valorPonderado },
    conversas: { abertas: panorama?.conversasAbertas ?? 0, minhas: notificacoes?.conversasTotal ?? 0 },
  };
}

/** A resposta em texto do robô a uma pergunta, com o panorama do instante. */
export function useRespostaDoRobo(): (pergunta: string | null) => string {
  // O grafo é mutado no lugar: a referência não muda, e a leitura na hora da
  // pergunta vê o estado de agora sem re-renderizar a tela a cada operação.
  const dados = useData((estado) => estado);
  const { memberId } = useSession();
  const formato = useFormat();
  // As notificações (com as Conversas atribuídas da api) vêm do mesmo hook do selo e da página,
  // e as Tarefas abertas e vencidas do mesmo digesto do selo (o SWR compartilha a chamada).
  const notificacoes = useNotificacoesDoMembro();
  const digesto = useDigestoDoMembro();
  // O resto do CRM (Contatos, Negócios, Conversas abertas) é o que o servidor somou.
  const { panorama } = usePanoramaDoCrm();
  return useCallback(
    (pergunta) => responderEmTexto(pergunta, montarPanorama(dados, memberId, formato, new Date(), memberId ? notificacoes : null, panorama, digesto)),
    [dados, memberId, formato, notificacoes, panorama, digesto],
  );
}
