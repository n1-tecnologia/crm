"use client";

/**
 * Fase 18 (D-18-06): quantas Tarefas cada Lista tem, sem baixar Tarefa.
 *
 * As páginas de Espaço e de Pasta, o Painel de Sprint e os diálogos de contêiner só precisavam de UM número por Lista
 * ("N abertas", "quantas Tarefas mudam de lugar", "a Lista já tem Tarefas?"), e o liam de `state.tasks`. No store
 * fatiado essas Tarefas não estão todas na memória; o número vem de `GET /listas/contagens`, que conta só as Listas que
 * o Membro alcança (T-18-42: a tela não calcula acesso).
 *
 * Regras que a tela segue:
 *   - enquanto a contagem não chega, o hook devolve `undefined` e a tela NÃO mostra número (nunca um 0 inventado);
 *   - uma Lista que a resposta não traz também é `undefined`;
 *   - a chave do SWR é a tupla `["/listas/contagens", revisaoDoServidor]`: a revisão faz a contagem ser relida a cada
 *     gravação (criar uma Tarefa muda o número sem recarregar a página) e fica fora da URL, porque a rota é `.strict()`;
 *   - `keepPreviousData`: a releitura não apaga o número que a tela já tinha.
 *
 * No modo `inteiro` (rotas públicas em memória e a api de antes do corte) o estado já tem todas as Tarefas: a conta é a
 * do domínio (`contagensPorLista`) sobre ele, sem rede.
 */

import useSWR from "swr";
import { contagensPorLista, type ContagemDaLista } from "@n1/dominio/fatias-do-estado";
import type { Id } from "@n1/dominio/types";
import { chamarCrm, ErroDeApi } from "../crm/cliente-crm";
import { useData, useFatiasCarregadas, useRevisaoDoServidor } from "../store";

const CAMINHO = "/listas/contagens";

type ContagensPorLista = Readonly<Record<Id, ContagemDaLista>>;

interface RespostaDasContagens {
  readonly ok: true;
  readonly revisao: number;
  readonly contagens: ContagensPorLista;
}

export interface OpcoesDasContagens {
  /** Não lê nada (a tela só precisa da contagem em certos casos: as Configurações de uma Lista, não as de um Espaço). */
  readonly pausado?: boolean;
}

/** Recusa 4xx não melhora ao repetir: só rede e 5xx tentam de novo. */
function valeRepetir(erro: Error): boolean {
  return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500;
}

/**
 * As contagens de todas as Listas que o Membro alcança, por id da Lista; `undefined` enquanto a primeira resposta não
 * chega (ou se ela falhou). Hooks no topo do componente, como qualquer hook.
 */
export function useContagensDasListas(opcoes: OpcoesDasContagens = {}): ContagensPorLista | undefined {
  const pausado = opcoes.pausado === true;
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  // Modo inteiro: a conta do domínio sobre o estado que a tela já tem (uma passada, não uma por Lista).
  const doEstado = useData((data) => (fatiado || pausado ? undefined : contagensPorLista(data)));
  const { data } = useSWR<RespostaDasContagens, Error, readonly [string, number] | null>(
    fatiado && !pausado ? [CAMINHO, revisao] : null,
    ([caminho]) => chamarCrm<RespostaDasContagens>(caminho),
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  return pausado ? undefined : fatiado ? data?.contagens : doEstado;
}

/** A contagem de UMA Lista, ou `undefined` enquanto não se sabe (ou se o servidor não a conta para este Membro). */
export function useContagemDaLista(listId: Id, opcoes: OpcoesDasContagens = {}): ContagemDaLista | undefined {
  return useContagensDasListas(opcoes)?.[listId];
}
