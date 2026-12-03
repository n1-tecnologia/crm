"use client";

/**
 * O PANORAMA DO ROBÔ — o que ele sabe do Membro, lido do armazém NA HORA da
 * pergunta (não na renderização: a tela do Início nasce igual no servidor e no
 * navegador, e "vencida" depende de agora). Alimenta `responderComLigacoes`.
 * Desde o 15-23 o CRM vem de `GET /crm/inicio/panorama`, não do store.
 *
 * Terceira passada · P3-2 (r2-trabalho-1-1-01): o "agora" da conta é o relógio da
 * tela (`useAgoraDaTela`), o mesmo das notificações que a outra resposta cita, do
 * card Vencidas e do selo da barra. Antes ele contava as Tarefas com `new Date()`
 * e as notificações com o instante da montagem: "quantas Tarefas vencidas?" e "O
 * que espera por mim?" davam dois números numa aba aberta de um dia para o outro.
 * Um prazo com hora que vence no meio do minuto entra na conta na virada seguinte,
 * junto com o card.
 */

import { useCallback } from "react";
import type { PanoramaDoCrm } from "@n1/dominio/crm/inicio";
import { memberReachesContainer } from "@n1/dominio/derive";
import type { DigestoDoMembro } from "@n1/dominio/digesto-do-membro";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { usePanoramaDoCrm } from "@/dados/crm/inicio";
import { useData, useSession } from "@/dados/store";
import { useDigestoDoMembro } from "@/dados/tarefas/digesto";
import type { Formatters } from "@/features/shell/format";
import { useAgoraDaTela } from "@/features/shell/ui";
import { useNotificacoesDoMembro, type TotaisDasNotificacoes } from "@/features/shell/use-notificacoes";
import { useFormat } from "@/features/shell/use-format";
import { responderComLigacoes, type Panorama, type RespostaComLigacoes } from "./respostas-do-robo";

/** Quantos títulos e nomes o robô cita. */
const CITADOS = 3;

/** O que `useNotificacoesDoMembro` diz e o robô conta: o total do selo e o tamanho inteiro de cada lista. */
export interface NotificacoesDoPanorama {
  readonly total: number;
  readonly conversasTotal: number;
  readonly totais: TotaisDasNotificacoes;
}

/**
 * Onde a Tarefa citada pelo robô abre (U-047): no popup da Lista dela, como nas
 * Listas, quando o Membro alcança a Lista. Revisão: o robô cita as Tarefas em
 * que ele é Responsável, e ele pode vê-las sem alcançar a Lista (um Campo que o
 * nomeia, um compartilhamento da Tarefa); aí a página da Lista diz "Lista não
 * encontrada" e o popup não abre. Nesse caso, a página da Tarefa, que confere
 * quem a vê (a mesma da linha da Tarefa no Início).
 */
function destinoDaTarefaCitada(state: DataState, memberId: string | undefined, tarefa: Task): string {
  return memberId !== undefined && memberReachesContainer(state, memberId, "list", tarefa.listId)
    ? `/estrutura/listas/${tarefa.listId}?tarefa=${tarefa.id}`
    : `/estrutura/tarefas/${tarefa.id}`;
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
      urgentes: memberId
        ? (digesto?.notificacoes.vencidas ?? []).slice(0, CITADOS).map((tarefa) => ({ titulo: tarefa.title, href: destinoDaTarefaCitada(state, memberId, tarefa) }))
        : [],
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

/** A resposta do robô a uma pergunta, com o panorama do instante: o texto corrido, os links e as perguntas sugeridas (U-047). */
export function useRespostaDoRobo(): (pergunta: string | null) => RespostaComLigacoes {
  // O grafo é mutado no lugar: a referência não muda, e a leitura na hora da
  // pergunta vê o estado de agora sem re-renderizar a tela a cada operação.
  const dados = useData((estado) => estado);
  const { memberId } = useSession();
  const formato = useFormat();
  // O relógio da tela: as Tarefas vencidas e as notificações contam no mesmo instante (Terceira passada · P3-2).
  const agora = useAgoraDaTela();
  // As notificações (com as Conversas atribuídas da api) vêm do mesmo hook do selo e da página,
  // e as Tarefas abertas e vencidas do mesmo digesto do selo (o SWR compartilha a chamada).
  const notificacoes = useNotificacoesDoMembro();
  const digesto = useDigestoDoMembro(agora);
  // O resto do CRM (Contatos, Negócios, Conversas abertas) é o que o servidor somou.
  const { panorama } = usePanoramaDoCrm();
  return useCallback(
    (pergunta) => responderComLigacoes(pergunta, montarPanorama(dados, memberId, formato, agora, memberId ? notificacoes : null, panorama, digesto)),
    [dados, memberId, formato, agora, notificacoes, panorama, digesto],
  );
}
