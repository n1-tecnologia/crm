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
import { isOverdue, memberReachesContainer, tarefasAbertasDoMembro, type NotificacoesDoMembro } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { usePanoramaDoCrm } from "@/dados/crm/inicio";
import { useData, useSession } from "@/dados/store";
import type { Formatters } from "@/features/shell/format";
import { useAgoraDaTela } from "@/features/shell/ui";
import { useNotificacoesDoMembro } from "@/features/shell/use-notificacoes";
import { useFormat } from "@/features/shell/use-format";
import { responderComLigacoes, type Panorama, type RespostaComLigacoes } from "./respostas-do-robo";

/** Quantos títulos e nomes o robô cita. */
const CITADOS = 3;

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
 * O que o robô sabe. As Tarefas saem do store; Contatos, Negócios e Conversas
 * abertas saem do que o servidor somou (`GET /crm/inicio/panorama`, 15-18), que
 * chega por `panorama`: sem ele (carregando, recusado) ou com o bloco `null` (Papel
 * sem `ler`), o número é zero e o valor ponderado some, nunca um palpite.
 */
export function montarPanorama(
  state: DataState,
  memberId: string | undefined,
  formato: Formatters,
  agora: Date,
  notificacoes: NotificacoesDoMembro | null,
  panorama: PanoramaDoCrm | undefined,
): Panorama {
  const membro = state.members.find((m) => m.id === memberId);
  const minhas = memberId ? tarefasAbertasDoMembro(state, memberId) : [];
  const vencidas = minhas.filter((tarefa) => isOverdue(state, tarefa, agora));
  const abertos = panorama?.negociosAbertos ?? null;
  const valorPonderado =
    abertos && abertos.valorPonderado !== null && abertos.moeda !== null
      ? formato.money({ amount: abertos.valorPonderado, currency: abertos.moeda })
      : null;
  return {
    nome: membro?.displayName.trim().split(/\s+/)[0] ?? "",
    tarefas: {
      abertas: minhas.length,
      vencidas: vencidas.length,
      urgentes: vencidas.slice(0, CITADOS).map((tarefa) => ({ titulo: tarefa.title, href: destinoDaTarefaCitada(state, memberId, tarefa) })),
    },
    notificacoes: {
      total: notificacoes?.total ?? 0,
      mencoes: notificacoes?.mencoes.length ?? 0,
      aprovacoes: notificacoes?.aprovacoes.length ?? 0,
      conversas: notificacoes?.conversasTotal ?? 0,
      vencidas: notificacoes?.vencidas.length ?? 0,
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
  // As notificações (com as Conversas atribuídas da api) vêm do mesmo hook do selo e da página.
  const notificacoes = useNotificacoesDoMembro();
  // O resto do CRM (Contatos, Negócios, Conversas abertas) é o que o servidor somou.
  const { panorama } = usePanoramaDoCrm();
  // O relógio da tela: as Tarefas vencidas e as notificações contam no mesmo instante (Terceira passada · P3-2).
  const agora = useAgoraDaTela();
  return useCallback(
    (pergunta) => responderComLigacoes(pergunta, montarPanorama(dados, memberId, formato, agora, memberId ? notificacoes : null, panorama)),
    [dados, memberId, formato, agora, notificacoes, panorama],
  );
}
