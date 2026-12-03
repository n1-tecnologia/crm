"use client";

/**
 * O que a pessoa tem de responder, num só lugar (T51, 15-14): o selo do trilho, o sino da
 * barra global, a página de Notificações e o panorama do robô leem DAQUI, então os números
 * nunca discordam.
 *
 * Duas fontes, cada uma com o seu número exato:
 *  - Aprovações, Tarefas vencidas e bloqueadas, menções, comentários observados e Execuções
 *    que falharam vêm do digesto do servidor (`useDigestoDoMembro`, 18-17, D-18-01): o
 *    store fatiado não tem as Tarefas de todas as Listas, então ninguém as soma no
 *    navegador. As listas chegam cortadas em 50 por grupo; `totais` traz o tamanho inteiro
 *    de cada uma e é ele (não o comprimento da lista) que a tela mostra como contagem.
 *  - As Conversas atribuídas vêm do CRM novo, por HTTP: duas consultas a `GET /conversas`
 *    (`situacao=aberta` e `situacao=pendente`, as duas "não resolvidas"), do Membro da
 *    sessão. O `total` da api é o que entra na soma — `limite: 20` só dá a página que a
 *    tela lista, e o selo não pode parar em 20.
 *
 * `total` = `digesto.notificacoes.total` (sem Conversas) + o `total` das Conversas: o mesmo
 * número que `notificacoesDoMembro` dava com o estado inteiro.
 *
 * "Hoje" é o relógio da tela (`useAgoraDaTela`, Terceira passada · P3-2): o mesmo instante da barra,
 * do Início e do robô, renovado na virada do minuto, na volta à aba e no foco da janela. Antes ele era
 * fixado na montagem, e o sino e o painel (casca, que nunca remonta) ficavam no dia anterior numa aba
 * aberta de um dia para o outro, enquanto a página de Notificações, montada depois, já contava o novo.
 * O relógio vai ao digesto (`useDigestoDoMembro(agora)`): em modo inteiro é com ele que o domínio conta;
 * em modo fatiado a conta é do servidor.
 *
 * Sem o digesto (carregando, ou recusa) o `total` é 0 e `carregando` é verdadeiro: o selo não
 * inventa número, nem somando só as Conversas. `digestoPronto` diz se as seções de Tarefas já
 * podem ser desenhadas. O SWR reaproveita as mesmas chaves entre o painel, a barra e a página.
 */

import type { NotificacoesDoMembro } from "@n1/dominio/derive";
import type { DigestoDoMembro } from "@n1/dominio/digesto-do-membro";
import { useConversas } from "@/dados/crm/conversas";
import { useSession } from "@/dados/store";
import { useDigestoDoMembro } from "@/dados/tarefas/digesto";
import { useAgoraDaTela } from "./agora-da-tela";

/** Quantas Conversas a página de Notificações lista; o selo usa o `total` da api, não este número. */
const CONVERSAS_NA_PAGINA = 20;

export type TotaisDasNotificacoes = DigestoDoMembro["notificacoes"]["totais"];

const SEM_TOTAIS: TotaisDasNotificacoes = { aprovacoes: 0, mencoes: 0, observadas: 0, vencidas: 0, bloqueadas: 0, execucoesFalhas: 0 };

export function useNotificacoesDoMembro(): NotificacoesDoMembro & {
  readonly carregando: boolean;
  /** O digesto já chegou: as seções de Tarefas, Aprovações e menções têm o que mostrar. */
  readonly digestoPronto: boolean;
  /** O tamanho inteiro de cada lista (as listas vêm cortadas em 50). */
  readonly totais: TotaisDasNotificacoes;
} {
  const { memberId } = useSession();
  const agora = useAgoraDaTela();
  const digesto = useDigestoDoMembro(agora);
  const abertas = useConversas({ atribuidoId: memberId, situacao: "aberta", limite: CONVERSAS_NA_PAGINA });
  const pendentes = useConversas({ atribuidoId: memberId, situacao: "pendente", limite: CONVERSAS_NA_PAGINA });

  const conversas = [...(abertas.data?.itens ?? []), ...(pendentes.data?.itens ?? [])].sort((a, b) =>
    b.atualizadoEm.localeCompare(a.atualizadoEm),
  );
  const conversasTotal = (abertas.data?.total ?? 0) + (pendentes.data?.total ?? 0);
  const n = digesto?.notificacoes;

  return {
    aprovacoes: n?.aprovacoes ?? [],
    mencoes: n?.mencoes ?? [],
    observadas: n?.observadas ?? [],
    conversas,
    conversasTotal,
    vencidas: n?.vencidas ?? [],
    bloqueadas: n?.bloqueadas ?? [],
    execucoesFalhas: n?.execucoesFalhas ?? [],
    totais: n?.totais ?? SEM_TOTAIS,
    total: n ? n.total + conversasTotal : 0,
    carregando: digesto === undefined || abertas.isLoading || pendentes.isLoading,
    digestoPronto: digesto !== undefined,
  };
}
