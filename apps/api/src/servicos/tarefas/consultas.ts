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
  atividadeDeTarefas,
  buscarTarefas,
  usosDaConfiguracao,
  validarFiltroDaBusca,
  validarFiltroDeAtividadeDeTarefas,
  type FiltroDaBusca,
  type FiltroDeAtividadeDeTarefas,
  type UsosDaConfiguracao,
} from "@n1/dominio/consultas-de-tarefas";
import { janelaDoResumo, type PeriodoDoResumo, tarefasConcluidasDoMembro } from "@n1/dominio/derive-resumo";
import {
  digestoDoMembro,
  minhasTarefas,
  validarPaginaDasMinhas,
  type DigestoDoMembro,
  type RecorteDasMinhas,
} from "@n1/dominio/digesto-do-membro";
import type { ActivityRecord, Task } from "@n1/dominio";
import { previewSuccession, type SuccessionPreview } from "@n1/dominio/operations/members";
import { pool } from "../../persistencia/conexao";
import { cacheDoEspaco } from "../../persistencia/cache-do-espaco";
import { lerEspacoParaMembro, type LeituraDoMembro } from "../../persistencia/leitura-do-espaco";
import { relogioDoSistema, type Relogio } from "../../testes/relogio";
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

export interface CorpoDoDigesto {
  readonly ok: true;
  readonly revisao: number;
  readonly digesto: DigestoDoMembro;
}

export interface CorpoDasMinhas {
  readonly ok: true;
  readonly revisao: number;
  readonly itens: Task[];
  readonly total: number;
  readonly contagens: Readonly<Record<RecorteDasMinhas, number>>;
}

export interface CorpoDasEstatisticas {
  readonly ok: true;
  readonly revisao: number;
  /** Os instantes (ms) das Tarefas concluídas do Membro de `anteriorInicio` até `agora`: as duas janelas do período. */
  readonly concluidas: number[];
}

export interface CorpoDosUsos {
  readonly ok: true;
  readonly revisao: number;
  readonly usos: UsosDaConfiguracao;
}

export interface CorpoDaSucessao {
  readonly ok: true;
  readonly revisao: number;
  readonly previa: SuccessionPreview;
}

export interface CorpoDaAtividade {
  readonly ok: true;
  readonly revisao: number;
  readonly itens: ActivityRecord[];
}

const SEPARADOR = "\u0000";
const UM_MINUTO = 60_000;

const valorInvalido = (error: string, campo: string) => recusa<never>(400, error, { codigo: "VALOR_INVALIDO", campo });

export function criarConsultasDeTarefas(deps: DependenciasDasConsultas = {}) {
  const conectar = deps.conectar ?? (() => pool().connect());
  const relogio = deps.relogio ?? relogioDoSistema;

  /** Uma leitura do Espaço para o Membro, com o cliente solto no fim (uma ida ao banco, ou nenhuma com o cache em dia). */
  async function ler(membro: MembroQueLe): Promise<LeituraDoMembro> {
    const cliente = await conectar();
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

    /**
     * D-18-06: o que o selo, a barra global, o sino e o Início leem sobre as Tarefas do Membro, calculado sobre o estado
     * que ele alcança (com os inativos: as contas do domínio já descartam o que está na lixeira). O `agora` é o do
     * servidor e o resultado é lembrado por Membro, revisão e minuto: a regra de "vencida" muda de minuto a minuto, e
     * o selo de cada aba não paga a conta de novo.
     */
    async digesto(membro: MembroQueLe): Promise<LeituraMedida<CorpoDoDigesto>> {
      const leitura = await ler(membro);
      const agora = relogio.agora();
      const minuto = Math.floor(agora.getTime() / UM_MINUTO);
      const digesto = lembrado(leitura, membro, `digesto${SEPARADOR}${minuto}`, () => digestoDoMembro(leitura.visivel, membro.id, agora));
      return { corpo: { ok: true, revisao: leitura.revisao, digesto }, medicao: leitura.medicao };
    },

    /** D-18-06: uma página de um recorte de Minhas Tarefas (inclusive "Todas que eu vejo"), com as seis contagens exatas. */
    async minhas(
      membro: MembroQueLe,
      recorte: RecorteDasMinhas,
      limite: number,
      deslocamento: number,
    ): Promise<ResultadoCrm<LeituraMedida<CorpoDasMinhas>>> {
      const pagina = validarPaginaDasMinhas(limite, deslocamento);
      if (!pagina.ok) return valorInvalido(pagina.error, pagina.field ?? "limite");
      const leitura = await ler(membro);
      const { itens, total, contagens } = minhasTarefas(leitura.visivel, membro.id, relogio.agora(), recorte, limite, deslocamento);
      return sucesso({ corpo: { ok: true, revisao: leitura.revisao, itens, total, contagens }, medicao: leitura.medicao });
    },

    /**
     * D-18-06: os instantes das Tarefas concluídas do Membro nas DUAS janelas do período (a atual e a anterior, de mesma
     * duração): a tela monta as quatro métricas com `estatisticasComConcluidas` sem baixar as Tarefas.
     */
    async estatisticas(membro: MembroQueLe, periodo: PeriodoDoResumo): Promise<LeituraMedida<CorpoDasEstatisticas>> {
      const leitura = await ler(membro);
      const janela = janelaDoResumo(periodo, relogio.agora(), leitura.visivel.workspace.locale.timezone);
      const concluidas = tarefasConcluidasDoMembro(leitura.visivel, membro.id, janela.anteriorInicio.getTime(), janela.fim.getTime());
      return { corpo: { ok: true, revisao: leitura.revisao, concluidas }, medicao: leitura.medicao };
    },

    /**
     * D-18-07/D-18-10: quantas Tarefas usam cada Tag, Campo, Tipo, Status (por Lista) e Agente, em qualquer ciclo de vida,
     * contando só as que o Membro vê (nenhum uso de Tarefa oculta). Lembrada por Membro com a entrada do cache.
     */
    async usos(membro: MembroQueLe): Promise<LeituraMedida<CorpoDosUsos>> {
      const leitura = await ler(membro);
      const usos = lembrado(leitura, membro, "usos", () => usosDaConfiguracao(leitura.visivel));
      return { corpo: { ok: true, revisao: leitura.revisao, usos }, medicao: leitura.medicao };
    },

    /**
     * D-18-07: a prévia da remoção de um Membro, calculada sobre o estado recortado de QUEM pergunta, para o nome de uma
     * Tarefa oculta nunca sair (T-18-34). Membro que não está no estado que quem pergunta alcança: 404, o mesmo corpo.
     */
    async sucessao(membro: MembroQueLe, membroId: string): Promise<ResultadoCrm<LeituraMedida<CorpoDaSucessao>>> {
      const leitura = await ler(membro);
      if (!leitura.visivel.members.some((m) => m.id === membroId)) return recusa(404, "Membro não encontrado.", { codigo: "NAO_ENCONTRADO" });
      const previa = previewSuccession(leitura.visivel, membroId);
      return sucesso({ corpo: { ok: true, revisao: leitura.revisao, previa }, medicao: leitura.medicao });
    },

    /**
     * D-18-07: a Atividade de Tarefa de Tarefas visíveis (a Auditoria e a ficha do Membro), do instante mais novo para o
     * mais velho, até `limite` linhas depois do cursor composto `(at, id)`. Só o array: quem quer saber se há mais pede
     * `limite + 1`.
     */
    async atividade(membro: MembroQueLe, filtro: FiltroDeAtividadeDeTarefas): Promise<ResultadoCrm<LeituraMedida<CorpoDaAtividade>>> {
      const valido = validarFiltroDeAtividadeDeTarefas(filtro);
      if (!valido.ok) return valorInvalido(valido.error, valido.field ?? "limite");
      const leitura = await ler(membro);
      const itens = atividadeDeTarefas(leitura.visivel, filtro);
      return sucesso({ corpo: { ok: true, revisao: leitura.revisao, itens }, medicao: leitura.medicao });
    },
  };
}

export type ConsultasDeTarefas = ReturnType<typeof criarConsultasDeTarefas>;
