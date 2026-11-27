"use client";

/**
 * Fase 18 (18-18, D-18-07): as telas de uso raro que olhavam as Tarefas de várias Listas, lidas do servidor quando abrem.
 *
 * Tags, Campos, os editores de Conjunto de Status, Campo e Tipo e o Agente liam `state.tasks` só para CONTAR quantas
 * Tarefas usam cada configuração; a Auditoria e a ficha do Membro liam a Atividade de Tarefa de `state.activity`; a ficha
 * e a lista de Membros liam `previewSuccession(state, …)`. No store fatiado essas Tarefas não estão na memória, então a
 * conta sairia errada. Cada leitura vem de uma rota que o servidor calcula com as MESMAS funções do domínio (18-08/18-10)
 * sobre o estado que o Membro alcança (T-18-53: a tela não calcula acesso):
 *   - `useUsosDaConfiguracao`: `GET /tarefas/usos` (Tags, Campos, Tipos, Status por Lista, Agentes);
 *   - `useAtividadeDeTarefas`: `GET /tarefas/atividade` (a Atividade de Tarefa visível, com cursor composto `(at, id)`);
 *   - `useSucessaoNasTarefas`: `GET /tarefas/sucessao` (a prévia da remoção de um Membro).
 *
 * Regras que as telas seguem (as mesmas de `contagens.ts` e `digesto.ts`):
 *   - enquanto a resposta não chega o hook devolve `undefined` e a tela NÃO mostra número (nunca um 0 inventado), e o
 *     gesto que depende do número fica desligado com "Conferindo o uso…" (o servidor recusa de qualquer jeito, H2);
 *   - a chave do SWR é uma tupla com a revisão do servidor (a leitura é refeita a cada gravação) e a revisão fica fora da
 *     URL, porque as rotas são `.strict()`;
 *   - `keepPreviousData` só vale para o MESMO pedido: a resposta de outra página ou de outro Membro nunca aparece no lugar
 *     da que se pediu.
 *
 * No modo `inteiro` (rotas públicas em memória e a api de antes do corte) o estado já tem todas as Tarefas: os hooks
 * calculam com as mesmas funções do domínio sobre ele, sem rede.
 */

import useSWR from "swr";
import { usosDaConfiguracao, type UsosDaConfiguracao } from "@n1/dominio/consultas-de-tarefas";
import { chamarCrm, ErroDeApi } from "../crm/cliente-crm";
import { useData, useFatiasCarregadas, useRevisaoDoServidor } from "../store";

const CAMINHO_DOS_USOS = "/tarefas/usos";

/** Recusa 4xx não melhora ao repetir: só rede e 5xx tentam de novo. */
function valeRepetir(erro: Error): boolean {
  return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500;
}

interface RespostaDosUsos {
  readonly ok: true;
  readonly revisao: number;
  readonly usos: UsosDaConfiguracao;
}

export interface OpcoesDosUsos {
  /** Não lê nada (a tela só precisa dos usos quando um diálogo abre). */
  readonly pausado?: boolean;
}

/**
 * Quantas Tarefas usam cada Tag, Campo, Tipo, Status (por Lista) e Agente; `undefined` enquanto a primeira resposta não
 * chega (ou se ela falhou). Uma chave que a resposta não traz é uma configuração que nenhuma Tarefa usa: a tela lê
 * `usos.tags[id] ?? 0` DEPOIS de os usos chegarem, nunca antes.
 */
export function useUsosDaConfiguracao(opcoes: OpcoesDosUsos = {}): UsosDaConfiguracao | undefined {
  const pausado = opcoes.pausado === true;
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  // Modo inteiro: a conta do domínio sobre o estado que a tela já tem (uma passada só).
  const doEstado = useData((data) => (fatiado || pausado ? undefined : usosDaConfiguracao(data)));
  const { data } = useSWR<RespostaDosUsos, Error, readonly [string, number] | null>(
    fatiado && !pausado ? [CAMINHO_DOS_USOS, revisao] : null,
    ([caminho]) => chamarCrm<RespostaDosUsos>(caminho),
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  return pausado ? undefined : fatiado ? data?.usos : doEstado;
}
