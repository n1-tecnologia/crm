/**
 * A leitura das Tarefas por recurso (Fase 18, 18-09, Degrau 2 — D-18-01/06/07/08): a estrutura do Espaço, as Tarefas de
 * uma Lista, uma Tarefa por id, as Tarefas por ids e as contagens por Lista.
 *
 * Um caminho só, sem duas verdades: toda leitura parte de `lerEspacoParaMembro` (o MESMO cache por revisão de
 * `GET /estado`, sem SQL por Lista no caminho quente) e a regra de acesso fica onde sempre esteve. A fatia sai do que o
 * Membro já alcança (`visibilidadePara` sobre o estado INTEIRO, feito por `lerEspacoParaMembro`) e só depois é fatiada,
 * pelas funções de `@n1/dominio/fatias-do-estado`. Nunca se aplica `visibilidadePara` a um estado parcial (T-18-23), e
 * este serviço não recorta nada por conta própria.
 *
 * Tarefa oculta e Tarefa inexistente respondem o MESMO 404 (a resposta não é um oráculo de existência, T-18-26); a
 * leitura por ids devolve só as visíveis, sem dizer quais faltaram (T-18-27). Sem SQL aqui: só o cliente que a leitura
 * do Espaço pede ao pool.
 */

import type { PoolClient } from "pg";
import type { DataState } from "@n1/dominio";
import {
  contagensPorLista,
  estruturaDoEstado,
  fatiaDaLista,
  fatiaDaTarefa,
  fatiaPorIds,
  ordensDaFatia,
  type ContagemDaLista,
  type FatiaDeColecoes,
  type FatiaDoEstado,
} from "@n1/dominio/fatias-do-estado";
import type { Ordens } from "@n1/dominio/diferenca";
import { pool } from "../../persistencia/conexao";
import { cacheDoEspaco } from "../../persistencia/cache-do-espaco";
import { lerEspacoParaMembro, type LeituraDoMembro, type MedicaoDaLeitura } from "../../persistencia/leitura-do-espaco";
import { recusa, sucesso, type ResultadoCrm } from "../crm/resultado";

/** Quem lê: o Membro da sessão (o Espaço e o id vêm de `request.membro`, nunca do pedido). */
export interface MembroQueLe {
  readonly id: string;
  readonly workspaceId: string;
}

/** O corpo que a rota envia e a medição que ela escreve no log (nunca no corpo). */
export interface LeituraMedida<C> {
  readonly corpo: C;
  readonly medicao: MedicaoDaLeitura;
}

export interface CorpoDaEstrutura {
  readonly data: DataState;
  readonly revisao: number;
  readonly ordens: Ordens;
  readonly sequencia: number;
  readonly sessao: { readonly memberId: string };
  readonly fatiado: true;
}

export interface CorpoDeFatia {
  readonly ok: true;
  readonly revisao: number;
  readonly sequencia: number;
  readonly fatia: FatiaDoEstado;
}

export interface CorpoDeContagens {
  readonly ok: true;
  readonly revisao: number;
  readonly contagens: Readonly<Record<string, ContagemDaLista>>;
}

export interface DependenciasDaLeitura {
  /** Padrão: um cliente do pool. Testes sem banco injetam um falso. */
  readonly conectar: () => Promise<PoolClient>;
}

const SEPARADOR = "\u0000";

/** Só as coleções que são lista de registros (o `DataState` também tem `workspace` e `inbox`, que não são coleção). */
function colecoesDe(estado: DataState): FatiaDeColecoes {
  const colecoes: Record<string, unknown> = {};
  for (const [nome, valor] of Object.entries(estado)) if (Array.isArray(valor)) colecoes[nome] = valor;
  return colecoes as FatiaDeColecoes;
}

export function criarLeituraDeTarefas(deps: DependenciasDaLeitura = { conectar: () => pool().connect() }) {
  /** Uma leitura do Espaço para o Membro, com o cliente solto no fim (uma ida ao banco, ou nenhuma com o cache em dia). */
  async function ler(membro: MembroQueLe): Promise<LeituraDoMembro> {
    const cliente = await deps.conectar();
    try {
      return await lerEspacoParaMembro(cliente, membro.workspaceId, membro.id);
    } finally {
      cliente.release();
    }
  }

  /** O resultado de um cálculo por Membro, lembrado com a entrada do cache (some quando a revisão sobe). */
  function lembrado<T>(leitura: LeituraDoMembro, membro: MembroQueLe, nome: string, calcular: () => T): T {
    return leitura.entrada ? cacheDoEspaco().memoDoMembro(leitura.entrada, membro.id + SEPARADOR + nome, calcular) : calcular();
  }

  function fatia(colecoes: FatiaDeColecoes, ordens: Ordens): FatiaDoEstado {
    return { colecoes, ordens: ordensDaFatia(ordens, colecoes) };
  }

  return {
    /**
     * D-18-01/D-18-07: o `DataState` ativo do Membro sem Tarefas (além das compartilhadas) e sem Atividade de Tarefa, com
     * o `sequencia` do Espaço INTEIRO e as `ordens` só dos registros que vieram.
     */
    async estrutura(membro: MembroQueLe): Promise<LeituraMedida<CorpoDaEstrutura>> {
      const leitura = await ler(membro);
      const { data, ordens } = lembrado(leitura, membro, "estrutura", () => {
        const estrutura = estruturaDoEstado(leitura.ativo.estado, membro.id);
        return { data: estrutura, ordens: ordensDaFatia(leitura.ativo.ordens, colecoesDe(estrutura)) };
      });
      return {
        corpo: { data, revisao: leitura.revisao, ordens, sequencia: leitura.sequencia, sessao: { memberId: membro.id }, fatiado: true },
        medicao: leitura.medicao,
      };
    },

    /**
     * D-18-01: as Tarefas ativas de uma Lista (e as relacionadas) com a Atividade `Status alterado` delas. Lista que o
     * Membro não alcança e Lista inexistente: o mesmo 404. Lista visível e inativa: 200 sem Tarefas ativas.
     */
    async daLista(membro: MembroQueLe, listId: string): Promise<ResultadoCrm<LeituraMedida<CorpoDeFatia>>> {
      const leitura = await ler(membro);
      if (!leitura.visivel.lists.some((l) => l.id === listId)) return recusa(404, "Lista não encontrada.", { codigo: "NAO_ENCONTRADO" });
      return sucesso({
        corpo: {
          ok: true,
          revisao: leitura.revisao,
          sequencia: leitura.sequencia,
          fatia: fatia(fatiaDaLista(leitura.ativo.estado, listId), leitura.ativo.ordens),
        },
        medicao: leitura.medicao,
      });
    },

    /**
     * D-18-06: as contagens de cada Lista que o Membro alcança (`total`, `abertas` — a conta de `abertasEm` das páginas —
     * e `todas`), sobre o estado visível COM os inativos. Memoizada por Membro com a entrada do cache.
     */
    async contagens(membro: MembroQueLe): Promise<LeituraMedida<CorpoDeContagens>> {
      const leitura = await ler(membro);
      const contagens = lembrado(leitura, membro, "contagens", () => contagensPorLista(leitura.visivel));
      return { corpo: { ok: true, revisao: leitura.revisao, contagens }, medicao: leitura.medicao };
    },

    /**
     * D-18-08: a Tarefa com descendentes, ancestrais, Atividade completa e relacionadas. Parte do estado visível COM os
     * inativos (abrir uma Tarefa arquivada ou na lixeira é permitido a quem a vê). Oculta e inexistente: o mesmo 404.
     */
    async tarefa(membro: MembroQueLe, taskId: string): Promise<ResultadoCrm<LeituraMedida<CorpoDeFatia>>> {
      const leitura = await ler(membro);
      const colecoes = fatiaDaTarefa(leitura.visivel, taskId);
      if (colecoes === undefined) return recusa(404, "Tarefa não encontrada.", { codigo: "NAO_ENCONTRADO" });
      return sucesso({
        corpo: { ok: true, revisao: leitura.revisao, sequencia: leitura.sequencia, fatia: fatia(colecoes, leitura.ordens) },
        medicao: leitura.medicao,
      });
    },

    /** D-18-08: só as Tarefas pedidas que o Membro vê, mais as relacionadas; nunca diz quais faltaram (T-18-27). */
    async porIds(membro: MembroQueLe, ids: readonly string[]): Promise<LeituraMedida<CorpoDeFatia>> {
      const leitura = await ler(membro);
      return {
        corpo: {
          ok: true,
          revisao: leitura.revisao,
          sequencia: leitura.sequencia,
          fatia: fatia(fatiaPorIds(leitura.visivel, ids), leitura.ordens),
        },
        medicao: leitura.medicao,
      };
    },
  };
}

export type LeituraDeTarefas = ReturnType<typeof criarLeituraDeTarefas>;
