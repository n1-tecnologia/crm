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
import { atividadeDeTarefas, usosDaConfiguracao, type UsosDaConfiguracao } from "@n1/dominio/consultas-de-tarefas";
import { previewSuccession, type SuccessionPreview } from "@n1/dominio/operations";
import type { ActivityRecord } from "@n1/dominio/types/primitives";
import { chamarCrm, ErroDeApi } from "../crm/cliente-crm";
import { useData, useFatiasCarregadas, useRevisaoDoServidor } from "../store";

const CAMINHO_DOS_USOS = "/tarefas/usos";
const CAMINHO_DA_ATIVIDADE = "/tarefas/atividade";
const CAMINHO_DA_SUCESSAO = "/tarefas/sucessao";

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

// ─────────────────────────────────── Atividade de Tarefa ───────────────────────────────────

export interface FiltroDaAtividadeDeTarefas {
  /** De 1 a 200. Quem quer saber se há mais pede `limite + 1`: a rota devolve só o array. */
  readonly limite: number;
  /** O cursor composto da última linha recebida: `ate` sozinho é exclusivo, `ate` + `ateId` não repete nem pula o mesmo instante. */
  readonly ate?: string;
  readonly ateId?: string;
  /** Só a Atividade deste ator (a ficha do Membro). */
  readonly ator?: string;
  /** Só a Atividade desta Tarefa. */
  readonly objetoId?: string;
  /** Não lê nada (a tela ainda não sabe o que pedir). */
  readonly pausado?: boolean;
}

interface RespostaDaAtividade {
  readonly ok: true;
  readonly revisao: number;
  readonly itens: ActivityRecord[];
}

interface AtividadeDoPedido {
  readonly consulta: string;
  readonly itens: readonly ActivityRecord[];
}

/** A query da rota (`.strict()`): só o que o pedido tem, na mesma ordem sempre. */
function consultaDaAtividade(filtro: FiltroDaAtividadeDeTarefas): string {
  const parametros = new URLSearchParams({ limite: String(filtro.limite) });
  if (filtro.ate !== undefined) parametros.set("ate", filtro.ate);
  if (filtro.ateId !== undefined) parametros.set("ateId", filtro.ateId);
  if (filtro.ator !== undefined) parametros.set("ator", filtro.ator);
  if (filtro.objetoId !== undefined) parametros.set("objetoId", filtro.objetoId);
  return parametros.toString();
}

/**
 * Uma página da Atividade de Tarefa visível, do instante mais novo para o mais velho: `itens` é `undefined` enquanto a
 * página PEDIDA não chega (a de outro cursor nunca aparece no lugar dela). `erro` diz que a rota recusou ou não
 * respondeu. Em modo inteiro é `atividadeDeTarefas` sobre o store.
 */
export function useAtividadeDeTarefas(filtro: FiltroDaAtividadeDeTarefas): {
  readonly itens: readonly ActivityRecord[] | undefined;
  readonly erro: Error | undefined;
} {
  const pausado = filtro.pausado === true;
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  const consulta = consultaDaAtividade(filtro);
  const doEstado = useData((data) =>
    fatiado || pausado
      ? undefined
      : atividadeDeTarefas(data, {
          limite: filtro.limite,
          ...(filtro.ate !== undefined ? { ate: filtro.ate } : {}),
          ...(filtro.ateId !== undefined ? { ateId: filtro.ateId } : {}),
          ...(filtro.ator !== undefined ? { ator: filtro.ator } : {}),
          ...(filtro.objetoId !== undefined ? { objetoId: filtro.objetoId } : {}),
        }),
  );
  const { data, error } = useSWR<AtividadeDoPedido, Error, readonly [string, number, string] | null>(
    fatiado && !pausado ? [CAMINHO_DA_ATIVIDADE, revisao, consulta] : null,
    async ([caminho, , daConsulta]) => {
      const resposta = await chamarCrm<RespostaDaAtividade>(`${caminho}?${daConsulta}`);
      return { consulta: daConsulta, itens: resposta.itens };
    },
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  if (pausado) return { itens: undefined, erro: undefined };
  if (!fatiado) return { itens: doEstado, erro: undefined };
  return { itens: data !== undefined && data.consulta === consulta ? data.itens : undefined, erro: error };
}

// ─────────────────────────────────── Sucessão de Membro ───────────────────────────────────

interface RespostaDaSucessao {
  readonly ok: true;
  readonly revisao: number;
  readonly previa: SuccessionPreview;
}

interface SucessaoDoPedido {
  readonly membroId: string;
  readonly previa: SuccessionPreview;
}

/**
 * A prévia da remoção de um Membro (o que passa ao Sucessor e o que fica sem Responsável) sobre o estado que quem
 * pergunta alcança (T-18-34): `previa` é `undefined` até a resposta daquele Membro chegar, e quem remove só habilita o
 * gesto com ela (T-18-55). `erro` traz a recusa da rota (404 para um Membro que o estado de quem pergunta não tem).
 * `undefined` não lê nada. Em modo inteiro é `previewSuccession` sobre o store.
 */
export function useSucessaoNasTarefas(membroId: string | undefined): {
  readonly previa: SuccessionPreview | undefined;
  readonly erro: Error | undefined;
} {
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const revisao = useRevisaoDoServidor();
  const doEstado = useData((data) => (fatiado || membroId === undefined ? undefined : previewSuccession(data, membroId)));
  const { data, error } = useSWR<SucessaoDoPedido, Error, readonly [string, number, string] | null>(
    fatiado && membroId !== undefined ? [CAMINHO_DA_SUCESSAO, revisao, membroId] : null,
    async ([caminho, , doMembro]) => {
      const resposta = await chamarCrm<RespostaDaSucessao>(`${caminho}?${new URLSearchParams({ membroId: doMembro }).toString()}`);
      return { membroId: doMembro, previa: resposta.previa };
    },
    { keepPreviousData: true, shouldRetryOnError: valeRepetir },
  );
  if (membroId === undefined) return { previa: undefined, erro: undefined };
  if (!fatiado) return { previa: doEstado, erro: undefined };
  return { previa: data !== undefined && data.membroId === membroId ? data.previa : undefined, erro: error };
}
