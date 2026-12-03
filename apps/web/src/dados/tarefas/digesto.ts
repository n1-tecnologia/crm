"use client";

/**
 * Fase 18 (18-17, D-18-01): o que olha as Tarefas do Membro em TODAS as Listas, lido do servidor.
 *
 * O selo do trilho, o sino e a barra global, a página de Notificações, o panorama do robô, o Início e Minhas Tarefas
 * contavam as Tarefas do Membro sobre `state.tasks`. No store fatiado essas Tarefas não estão na memória, e o recorte de
 * D-18-01 zeraria o selo em toda tela. Os números e as primeiras linhas vêm de três rotas que o servidor calcula com as
 * MESMAS funções do domínio (`@n1/dominio/digesto-do-membro`, 18-08/18-10), sobre o estado que o Membro alcança:
 *   - `useDigestoDoMembro`: `GET /tarefas/digesto` (abertas, vencidas, Notificações sem as Conversas, agenda de hoje);
 *   - `useMinhasTarefas`: `GET /tarefas/minhas` (uma página de um dos seis recortes e as seis contagens exatas);
 *   - `useConcluidasDoPeriodo`: `GET /tarefas/estatisticas` (os instantes concluídos das duas janelas do período).
 *
 * Regras que as telas seguem (as mesmas de `contagens.ts`):
 *   - enquanto a resposta não chega o hook devolve `undefined` e a tela NÃO mostra número (nunca um 0 inventado);
 *   - a chave do SWR é uma tupla com a revisão do servidor: o digesto é relido a cada revisão nova (uma gravação, um
 *     aviso do tempo real) e a revisão fica fora da URL, porque as rotas são `.strict()`;
 *   - `keepPreviousData`: a releitura não apaga o que a tela já tinha. Só vale para o MESMO pedido: a resposta de outro
 *     recorte, página ou período nunca é mostrada no lugar da que se pediu;
 *   - o Membro vem só da sessão: nenhum hook manda `memberId` (T-18-51).
 *
 * No modo `inteiro` (rotas públicas em memória e a api de antes do corte) o estado já tem todas as Tarefas: os hooks
 * calculam com as mesmas funções do domínio sobre ele, sem rede.
 */

import { useState } from "react";
import useSWR from "swr";
import { janelaDoResumo, tarefasConcluidasDoMembro, type PeriodoDoResumo } from "@n1/dominio/derive-resumo";
import { digestoDoMembro, minhasTarefas, type DigestoDoMembro, type RecorteDasMinhas } from "@n1/dominio/digesto-do-membro";
import type { Task } from "@n1/dominio/types";
import { chamarCrm, ErroDeApi } from "../crm/cliente-crm";
import { useData, useFatiasCarregadas, useRevisaoDoServidor, useSession } from "../store";

const CAMINHO_DO_DIGESTO = "/tarefas/digesto";
const CAMINHO_DAS_MINHAS = "/tarefas/minhas";
const CAMINHO_DAS_ESTATISTICAS = "/tarefas/estatisticas";

/** Recusa 4xx não melhora ao repetir: só rede e 5xx tentam de novo. */
function valeRepetir(erro: Error): boolean {
  return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500;
}

interface RespostaDoDigesto {
  readonly ok: true;
  readonly revisao: number;
  readonly digesto: DigestoDoMembro;
}

/** Uma página de um recorte de Minhas Tarefas, com o tamanho dele e as seis abas. */
export interface PaginaDasMinhas {
  readonly itens: readonly Task[];
  readonly total: number;
  readonly contagens: Readonly<Record<RecorteDasMinhas, number>>;
}

interface RespostaDasMinhas extends PaginaDasMinhas {
  readonly ok: true;
  readonly revisao: number;
}

interface RespostaDasEstatisticas {
  readonly ok: true;
  readonly revisao: number;
  readonly concluidas: readonly number[];
}

/**
 * O digesto do Membro da sessão: `undefined` até a primeira resposta (ou se o servidor recusa). Em modo inteiro é
 * `digestoDoMembro` sobre o store. Hooks no topo do componente, como qualquer hook.
 *
 * `agoraDaTela` (passada de UI, "um relógio só para a tela"): o relógio que a tela já usa para dizer "hoje" e "vencida";
 * a contagem do digesto acompanha a virada do dia dela. Sem ele, "hoje" é fixado na montagem, como era no selo: as
 * contagens não mudam sozinhas à meia-noite (nem precisam). Só vale em modo inteiro: o servidor conta pelo relógio dele.
 */
export function useDigestoDoMembro(agoraDaTela?: Date): DigestoDoMembro | undefined {
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  const { memberId } = useSession();
  const [montagem] = useState(() => new Date());
  const agora = agoraDaTela ?? montagem;
  const doEstado = useData((data) => (fatiado ? undefined : digestoDoMembro(data, memberId, agora)));
  const { data } = useSWR<RespostaDoDigesto, Error, readonly [string, number] | null>(
    fatiado ? [CAMINHO_DO_DIGESTO, revisao] : null,
    ([caminho]) => chamarCrm<RespostaDoDigesto>(caminho),
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  return fatiado ? data?.digesto : doEstado;
}

interface MinhasDoPedido {
  readonly recorte: RecorteDasMinhas;
  readonly limite: number;
  readonly deslocamento: number;
  readonly resposta: RespostaDasMinhas;
}

/**
 * Uma página de Minhas Tarefas: `itens` é a fatia `[deslocamento, deslocamento + limite)` do recorte na ordem em que a
 * tela o mostra, `total` o tamanho do recorte e `contagens` as seis abas, todos exatos. `undefined` enquanto a página
 * pedida não chega. Em modo inteiro é `minhasTarefas` sobre o store.
 */
export function useMinhasTarefas(recorte: RecorteDasMinhas, limite: number, deslocamento: number, agoraDaTela?: Date): PaginaDasMinhas | undefined {
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  const { memberId } = useSession();
  const [montagem] = useState(() => new Date());
  // `agoraDaTela` (passada de UI): o relógio que a tela usa para "hoje" e "vencida"; só vale em modo inteiro (o servidor conta pelo dele).
  const agora = agoraDaTela ?? montagem;
  const doEstado = useData((data) => (fatiado ? undefined : minhasTarefas(data, memberId, agora, recorte, limite, deslocamento)));
  const { data } = useSWR<MinhasDoPedido, Error, readonly [string, number, RecorteDasMinhas, number, number] | null>(
    fatiado ? [CAMINHO_DAS_MINHAS, revisao, recorte, limite, deslocamento] : null,
    async ([caminho, , doRecorte, queLimite, queDeslocamento]) => {
      const consulta = new URLSearchParams({ recorte: doRecorte, limite: String(queLimite), deslocamento: String(queDeslocamento) });
      const resposta = await chamarCrm<RespostaDasMinhas>(`${caminho}?${consulta.toString()}`);
      return { recorte: doRecorte, limite: queLimite, deslocamento: queDeslocamento, resposta };
    },
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  if (!fatiado) return doEstado;
  // `keepPreviousData` devolveria a página de OUTRO recorte enquanto a pedida não chega: só vale a do mesmo pedido.
  const doPedido = data !== undefined && data.recorte === recorte && data.limite === limite && data.deslocamento === deslocamento;
  return doPedido ? data.resposta : undefined;
}

interface ConcluidasDoPedido {
  readonly periodo: PeriodoDoResumo;
  readonly concluidas: readonly number[];
}

/**
 * Os instantes (ms) das Tarefas que o Membro concluiu nas DUAS janelas do período (a atual e a anterior, de mesma
 * duração), para `estatisticasComConcluidas`. `undefined` enquanto não chegam. `agora` só vale em modo inteiro (a
 * janela do servidor sai do relógio dele).
 */
export function useConcluidasDoPeriodo(periodo: PeriodoDoResumo, agora?: Date): readonly number[] | undefined {
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  const { memberId } = useSession();
  const [montagem] = useState(() => new Date());
  const doEstado = useData((data) => {
    if (fatiado) return undefined;
    const janela = janelaDoResumo(periodo, agora ?? montagem, data.workspace.locale.timezone);
    return tarefasConcluidasDoMembro(data, memberId, janela.anteriorInicio.getTime(), janela.fim.getTime());
  });
  const { data } = useSWR<ConcluidasDoPedido, Error, readonly [string, number, PeriodoDoResumo] | null>(
    fatiado ? [CAMINHO_DAS_ESTATISTICAS, revisao, periodo] : null,
    async ([caminho, , doPeriodo]) => {
      const resposta = await chamarCrm<RespostaDasEstatisticas>(`${caminho}?${new URLSearchParams({ periodo: doPeriodo }).toString()}`);
      return { periodo: doPeriodo, concluidas: resposta.concluidas };
    },
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  if (!fatiado) return doEstado;
  return data !== undefined && data.periodo === periodo ? data.concluidas : undefined;
}
