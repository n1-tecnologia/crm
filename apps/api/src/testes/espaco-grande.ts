/**
 * O Espaço de Trabalho SINTÉTICO GRANDE da Fase 18 (Wave 0): o tamanho do `ws_n1` de produção (~6.500 Tarefas ativas, três
 * Listas do Financeiro com milhares delas, ~6 Atividades por Tarefa) montado sem rede e sem aleatório, para os gates de
 * escala dos planos 18-07 e 18-20 e para o teste de `espaco:tamanho`.
 *
 * Veio dos scripts da pesquisa (`18-RESEARCH-medidas/01..05`), que clonavam Tarefas reais de `~/n1-ensaio`. Esta versão não
 * precisa do dump: parte de `buildSeed()`, clona uma Tarefa-molde do seed da MESMA Lista e preenche a descrição com texto
 * determinístico até o tamanho médio medido. A distribuição por Lista (2.861 / 1.700 / 1.500 / resto) é a HIPÓTESE da
 * pesquisa (A2) até o dono rodar `npm run espaco:tamanho` em produção.
 *
 * Determinístico: nenhum sorteio, nenhum relógio. Todo id novo segue `prefixo_xxxxxx` (base 36, seis caracteres) e
 * fica acima do maior id do seed (`maiorIdDe(buildSeed())`), como o servidor gera, então `maiorIdDe` do estado montado é
 * o do último id novo. A única exceção é o id da Lista Solicitações de pagamento, que é fixo (`estruturas-fixas`) porque o
 * código a endereça por ele.
 *
 * SÓ TESTES. `semearEspacoGrande` recusa tudo que não for Postgres local (`hostEhLocal`): nada é semeado no Supabase do `.env`.
 */

import type { ActivityRecord, DataState, Id, List, Task } from "@n1/dominio";
import { LISTA_CONTAS_A_RECEBER_ID, LISTA_SOLICITACOES_DE_PAGAMENTO_ID } from "@n1/dominio/estruturas-fixas";
import { maiorIdDe } from "@n1/dominio/operations";
import { CP } from "@n1/dominio/operations/financeiro-base";
import { buildSeed } from "@n1/dominio/seed";
import { pool } from "../persistencia/conexao";
import { hostEhLocal } from "../persistencia/host-local";
import { semear } from "../persistencia/repositorio";
import { limparEspaco } from "./banco-crm";

/** Os números da pesquisa (Fase 18): Tarefas por Lista, Atividades por Tarefa e bytes por Tarefa (JSON). */
export const ESPACO_GRANDE_PADRAO = {
  contasAPagar: 2861,
  solicitacoes: 1700,
  contasAReceber: 1500,
  comum: 443,
  atividadesPorTarefa: 6,
  bytesPorTarefa: 1500,
} as const;

export interface OpcoesEspacoGrande extends Partial<Record<keyof typeof ESPACO_GRANDE_PADRAO, number>> {
  /** Tarefas arquivadas a mais, na Lista comum. */
  readonly arquivadas?: number;
  /** Tarefas na lixeira a mais, na Lista comum. */
  readonly naLixeira?: number;
  /** Acrescenta uma Lista arquivada (com Tarefas ativas dentro dela) ao lado da Lista comum. */
  readonly listaArquivada?: boolean;
}

/** Tarefas da Lista arquivada pedida por `listaArquivada`. */
const TAREFAS_DA_LISTA_ARQUIVADA = 30;

/** O instante fixo de onde a Atividade e a criação sintéticas partem (nunca o relógio). */
const INSTANTE_BASE_MS = Date.UTC(2026, 0, 1, 9, 0, 0);

/** A descrição é só ASCII, para que caracteres e bytes sejam a mesma conta. */
const ENCHIMENTO = "Texto sintetico deterministico do Espaco grande da Fase 18 para dar peso a Tarefa. ";

const bytesDe = (valor: unknown): number => Buffer.byteLength(JSON.stringify(valor));

const instante = (indice: number): string => new Date(INSTANTE_BASE_MS + indice * 1000).toISOString();

/** Uma Lista de destino: o id, quantas Tarefas, o ciclo de vida das Tarefas e de onde vem o molde. */
interface Destino {
  readonly listaId: Id;
  readonly quantidade: number;
  readonly lifecycle: "ativo" | "arquivado" | "naLixeira";
  readonly moldeDaLista: Id;
}

/** Leva a Tarefa clonada ao tamanho pedido: tira o que pesa do molde, se passar, e completa a descrição, se faltar. */
function ajustarAoTamanho(tarefa: Task, alvo: number): Task {
  const t = tarefa as unknown as Record<string, unknown>;
  t.description = "";
  for (const campo of ["comments", "timeEntries", "checklists"] as const) {
    if (bytesDe(t) <= alvo) break;
    if (Array.isArray(t[campo])) t[campo] = [];
  }
  const falta = alvo - bytesDe(t);
  if (falta > 0) t.description = ENCHIMENTO.repeat(Math.ceil(falta / ENCHIMENTO.length)).slice(0, falta);
  return tarefa;
}

/**
 * O Espaço grande, sem rede e sem aleatório. Duas chamadas com as mesmas opções devolvem o mesmo JSON.
 * Sem opções: o seed mais 6.504 Tarefas ativas (2.861 / 1.700 / 1.500 / 443) e ~6 Atividades por Tarefa nova.
 */
export function montarEspacoGrande(opcoes: OpcoesEspacoGrande = {}): DataState {
  const cfg = { ...ESPACO_GRANDE_PADRAO, ...opcoes };
  const estado = buildSeed() as { -readonly [K in keyof DataState]: DataState[K] };
  const tarefas = estado.tasks as Task[];
  const listas = estado.lists as List[];
  const atividade = estado.activity as ActivityRecord[];

  let contador = maiorIdDe(estado);
  const novoId = (prefixo: string): Id => {
    contador += 1;
    if (contador >= 36 ** 6) throw new Error("O Espaço grande esgotou os ids de seis caracteres em base 36.");
    return `${prefixo}_${contador.toString(36).padStart(6, "0")}`;
  };

  // Contas a pagar fica na Pasta do Financeiro; a Lista comum é a de mais Tarefas FORA dela.
  const listaCp = listas.find((l) => l.id === CP.listId);
  if (!listaCp) throw new Error("O seed não tem a Lista Contas a pagar.");
  const quantasPor = new Map<Id, number>();
  for (const t of tarefas) quantasPor.set(t.listId, (quantasPor.get(t.listId) ?? 0) + 1);
  const candidatas = listas.filter((l) => l.lifecycle === "ativo" && l.parentId !== listaCp.parentId && (quantasPor.get(l.id) ?? 0) > 0);
  const listaComum = candidatas.reduce((melhor, l) => ((quantasPor.get(l.id) ?? 0) > (quantasPor.get(melhor.id) ?? 0) ? l : melhor));

  // O seed não tem a Lista Solicitações de pagamento (nasce por `solicitacoes:configurar`): clona a de Contas a pagar.
  if (!listas.some((l) => l.id === LISTA_SOLICITACOES_DE_PAGAMENTO_ID)) {
    listas.push({ ...structuredClone(listaCp), id: LISTA_SOLICITACOES_DE_PAGAMENTO_ID, name: "Solicitações de pagamento", order: listaCp.order + 1 });
  }

  const destinos: Destino[] = [
    { listaId: CP.listId, quantidade: cfg.contasAPagar, lifecycle: "ativo", moldeDaLista: CP.listId },
    { listaId: LISTA_SOLICITACOES_DE_PAGAMENTO_ID, quantidade: cfg.solicitacoes, lifecycle: "ativo", moldeDaLista: CP.listId },
    { listaId: LISTA_CONTAS_A_RECEBER_ID, quantidade: cfg.contasAReceber, lifecycle: "ativo", moldeDaLista: LISTA_CONTAS_A_RECEBER_ID },
    { listaId: listaComum.id, quantidade: cfg.comum, lifecycle: "ativo", moldeDaLista: listaComum.id },
  ];
  if (opcoes.arquivadas) destinos.push({ listaId: listaComum.id, quantidade: opcoes.arquivadas, lifecycle: "arquivado", moldeDaLista: listaComum.id });
  if (opcoes.naLixeira) destinos.push({ listaId: listaComum.id, quantidade: opcoes.naLixeira, lifecycle: "naLixeira", moldeDaLista: listaComum.id });
  if (opcoes.listaArquivada) {
    const id = novoId("lst");
    listas.push({
      ...structuredClone(listaComum),
      id,
      name: "Lista arquivada sintética",
      order: listaComum.order + 1,
      lifecycle: "arquivado",
      archivedAt: instante(0),
    });
    destinos.push({ listaId: id, quantidade: TAREFAS_DA_LISTA_ARQUIVADA, lifecycle: "ativo", moldeDaLista: listaComum.id });
  }

  // Os moldes são as Tarefas RAIZ ATIVAS do seed, por Lista (lidos antes de empurrar qualquer Tarefa nova).
  const moldesDe = (listaId: Id): Task[] => tarefas.filter((t) => t.listId === listaId && t.parentTaskId === undefined && t.lifecycle === "ativo");

  let numero = 0;
  let relogio = 1;
  const proximaOrdem = new Map<Id, number>();
  for (const destino of destinos) {
    const moldes = moldesDe(destino.moldeDaLista);
    if (moldes.length === 0) throw new Error(`O seed não tem Tarefa-molde na Lista ${destino.moldeDaLista}.`);
    for (let i = 0; i < destino.quantidade; i += 1) {
      numero += 1;
      const molde = moldes[i % moldes.length] as Task;
      const nova = structuredClone(molde) as unknown as Record<string, unknown>;
      const id = novoId("tsk");
      nova.id = id;
      nova.listId = destino.listaId;
      nova.title = `Sintética ${numero}`;
      nova.readableId = `SIN-${numero}`;
      nova.createdAt = instante(relogio);
      nova.updatedAt = instante(relogio);
      nova.siblingOrder = proximaOrdem.get(destino.listaId) ?? 0;
      proximaOrdem.set(destino.listaId, (proximaOrdem.get(destino.listaId) ?? 0) + 1);
      nova.lifecycle = destino.lifecycle;
      delete nova.publicShare;
      delete nova.lifecycleBeforeTrash;
      delete nova.archivedAt;
      delete nova.trashedAt;
      if (destino.lifecycle === "arquivado") nova.archivedAt = instante(relogio);
      if (destino.lifecycle === "naLixeira") {
        nova.lifecycleBeforeTrash = "ativo";
        nova.trashedAt = instante(relogio);
      }
      if (Array.isArray(nova.dependencies)) nova.dependencies = [];
      const tarefa = ajustarAoTamanho(nova as unknown as Task, cfg.bytesPorTarefa);
      tarefas.push(tarefa);

      // 5, 6 ou 7 registros por Tarefa (média = `atividadesPorTarefa`), a ação alternando criação e mudança de status.
      const quantasAtividades = cfg.atividadesPorTarefa + ((numero % 3) - 1);
      for (let a = 0; a < quantasAtividades; a += 1) {
        relogio += 1;
        atividade.push({
          id: novoId("act"),
          workspaceId: tarefa.workspaceId,
          actor: tarefa.createdBy,
          action: a % 2 === 0 ? "Tarefa criada" : "Status alterado",
          objectType: "task",
          objectId: id,
          objectName: tarefa.title,
          at: instante(relogio),
          result: "ok",
        });
      }
    }
  }
  return estado as DataState;
}

/** Grava o Espaço grande no Postgres LOCAL de `workspaceId`. Lança em qualquer outro banco (nunca o Supabase do `.env`). */
export async function semearEspacoGrande(workspaceId: string, estado: DataState): Promise<number> {
  if (!hostEhLocal(process.env.DATABASE_URL)) {
    throw new Error("O Espaço grande só é semeado em Postgres local (localhost/127.0.0.1); recusado.");
  }
  const cliente = await pool().connect();
  try {
    return await semear(cliente, workspaceId, estado);
  } finally {
    cliente.release();
  }
}

/** Apaga o Espaço grande (e o que mais o Espaço de teste tiver criado). */
export async function limparEspacoGrande(workspaceId: string): Promise<void> {
  await limparEspaco(workspaceId);
}
