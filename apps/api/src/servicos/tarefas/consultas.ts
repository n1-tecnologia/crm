/**
 * As consultas de Tarefa de VÁRIAS Listas (Fase 18, 18-10, Degrau 2 — D-18-05, D-18-07, D-18-10): a Busca, o digesto do
 * Membro (selo, barra, Notificações e Início), Minhas Tarefas paginadas, as concluídas do Início e as telas raras sob
 * demanda (usos de configuração, prévia de sucessão, Atividade de Tarefa).
 *
 * Um caminho só, como `leitura.ts`: toda consulta parte de `lerEspacoParaMembro` (o MESMO cache por revisão de
 * `GET /estado`), e as contas são as funções do domínio (`@n1/dominio/consultas-de-tarefas`, `digesto-do-membro`), que
 * recebem o estado JÁ recortado por `visibilidadePara`. Este serviço não recorta nada por conta própria e não tem SQL.
 * O Membro e o Espaço vêm só de `request.membro` (T-18-33): não existe parâmetro de Membro nas consultas do próprio
 * Membro. O instante vem de um `Relogio` injetado (o servidor roda com `TZ=America/Sao_Paulo`).
 */

import type { PoolClient } from "pg";
import {
  buscarTarefas,
  validarFiltroDaBusca,
  type FiltroDaBusca,
} from "@n1/dominio/consultas-de-tarefas";
import type { Task } from "@n1/dominio";
import { pool } from "../../persistencia/conexao";
import { lerEspacoParaMembro, type LeituraDoMembro } from "../../persistencia/leitura-do-espaco";
import type { Relogio } from "../../testes/relogio";
import { recusa, sucesso, type ResultadoCrm } from "../crm/resultado";
import type { LeituraMedida, MembroQueLe } from "./leitura";

export interface DependenciasDasConsultas {
  /** Padrão: um cliente do pool. Testes sem banco injetam um falso. */
  readonly conectar?: () => Promise<PoolClient>;
  /** Padrão: o relógio do sistema. É dele o `agora` do digesto, de Minhas Tarefas e das estatísticas. */
  readonly relogio?: Relogio;
}

/** O pedido da Busca, já validado em forma pela rota (`zod`); a regra de tamanho e de "o que procurar" é daqui. */
export interface PedidoDeBusca {
  readonly q?: string;
  readonly incluirArquivadas: boolean;
  readonly responsavelId?: string;
  readonly tipoId?: string;
  readonly abertas?: boolean;
  readonly limite: number;
}

export interface CorpoDaBusca {
  readonly ok: true;
  readonly revisao: number;
  readonly itens: Task[];
  readonly total: number;
}

const valorInvalido = (error: string, campo: string) => recusa<never>(400, error, { codigo: "VALOR_INVALIDO", campo });

export function criarConsultasDeTarefas(deps: DependenciasDasConsultas = {}) {
  const conectar = deps.conectar ?? (() => pool().connect());

  /** Uma leitura do Espaço para o Membro, com o cliente solto no fim (uma ida ao banco, ou nenhuma com o cache em dia). */
  async function ler(membro: MembroQueLe): Promise<LeituraDoMembro> {
    const cliente = await conectar();
    try {
      return await lerEspacoParaMembro(cliente, membro.workspaceId, membro.id);
    } finally {
      cliente.release();
    }
  }

  return {
    /**
     * D-18-05/D-18-10: a Busca de Tarefas no servidor. Sem `incluirArquivadas`, procura no estado ATIVO do Membro; com ele,
     * no visível COM os inativos (o domínio ainda tira o que está na lixeira, que só sai por `GET /estado/inativos`).
     */
    async buscar(membro: MembroQueLe, pedido: PedidoDeBusca): Promise<ResultadoCrm<LeituraMedida<CorpoDaBusca>>> {
      if (pedido.q === undefined && pedido.responsavelId === undefined && pedido.tipoId === undefined) {
        return valorInvalido("Informe o que procurar: um termo, um Responsável ou um Tipo.", "q");
      }
      const filtro: FiltroDaBusca = {
        incluirArquivadas: pedido.incluirArquivadas,
        limite: pedido.limite,
        ...(pedido.q !== undefined ? { q: pedido.q } : {}),
        ...(pedido.responsavelId !== undefined ? { responsavelId: pedido.responsavelId } : {}),
        ...(pedido.tipoId !== undefined ? { tipoId: pedido.tipoId } : {}),
        ...(pedido.abertas !== undefined ? { abertas: pedido.abertas } : {}),
      };
      const valido = validarFiltroDaBusca(filtro);
      if (!valido.ok) return valorInvalido(valido.error, valido.field ?? "q");
      const leitura = await ler(membro);
      const { itens, total } = buscarTarefas(pedido.incluirArquivadas ? leitura.visivel : leitura.ativo.estado, filtro);
      return sucesso({ corpo: { ok: true, revisao: leitura.revisao, itens, total }, medicao: leitura.medicao });
    },
  };
}

export type ConsultasDeTarefas = ReturnType<typeof criarConsultasDeTarefas>;
