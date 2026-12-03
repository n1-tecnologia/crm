/**
 * O gate local do Degrau 2 da Fase 18, lado do CLIENTE (18-20, D-18-12): o custo das funções que a página da Lista roda
 * sobre a fatia de Contas a pagar contra o custo das MESMAS funções sobre o estado inteiro (o que a web de antes guardava),
 * na escala do relato (2.861 Tarefas em Contas a pagar e 3.643 em outras Listas, ~6 Atividades por Tarefa).
 *
 * Promove o script 03 da pesquisa (`18-RESEARCH-medidas/03-cliente-pagina-da-lista-cp.ts`), que lia um dump real, para um
 * teste sem rede e sem dado de produção. A afirmação é por RAZÃO (a fatia custa menos de 60 % do estado inteiro, mediana de
 * 5), nunca por milissegundo absoluto: o tempo de um Chrome real é o do dono. Os tempos saem como linhas
 * `MEDIDA <nome> <valor>` na saída, para `18-PROVAS.md`.
 *
 * As Tarefas novas entram INTERCALADAS entre as Listas, como num Espaço real (nascem na ordem em que alguém as cria): se
 * as 2.861 de Contas a pagar ficassem coladas no começo de `tasks`, o `find` de `effectiveLifecycleOfTask` as acharia tão
 * cedo no estado inteiro quanto na fatia, e a razão mediria a ordem do array, não o tamanho do estado.
 */

import { describe, expect, it, vi } from "vitest";
import type { Ordens } from "@n1/dominio";
import { effectiveListConfig, effectiveLifecycleOfTask } from "@n1/dominio/derive";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista, ordensDaFatia, semInativos } from "@n1/dominio/fatias-do-estado";
import { applyView, CP } from "@n1/dominio/operations";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";
import { applyFinanceFilters, FILTROS_INICIAIS, financeProfileOf, pagoEm, PAGAR_PROFILE, quitacoesDaLista } from "@/features/estrutura/financeiro/lens";
import type { RespostaDeFatiaDeTarefas, Transporte } from "./transporte";
import { criarStore } from "./store";

const EM_CONTAS_A_PAGAR = 2861;
const EM_OUTRAS_LISTAS = 3643;
const ATIVIDADES_POR_TAREFA = 6;
const REPETICOES = 5;
const LIMITE_DA_RAZAO = 0.6;
const AGORA = new Date("2026-11-15T12:00:00-03:00");

const medida = (nome: string, valor: number | string): void => {
  console.log(`MEDIDA ${nome} ${valor}`);
};

/** O seed mais as Tarefas do relato, em ordem de criação intercalada, cada uma com suas Atividades. */
function montarEstadoGrande(): DataState {
  const estado = buildSeed() as { -readonly [K in keyof DataState]: DataState[K] };
  const tarefas = estado.tasks as Task[];
  const atividade = estado.activity as DataState["activity"][number][];

  const raizes = (listId: Id): Task[] => tarefas.filter((t) => t.listId === listId && t.parentTaskId === undefined && t.lifecycle === "ativo");
  const moldesDeContas = raizes(CP.listId);
  const listasComMolde = estado.lists.filter((l) => l.id !== CP.listId && l.lifecycle === "ativo" && raizes(l.id).length > 0);
  const moldesDasOutras = listasComMolde.flatMap((l) => raizes(l.id));
  if (moldesDeContas.length === 0 || moldesDasOutras.length === 0) throw new Error("o seed precisa de moldes em Contas a pagar e em outras Listas");

  const total = EM_CONTAS_A_PAGAR + EM_OUTRAS_LISTAS;
  const nomeDoPago =
    effectiveListConfig(estado, CP.listId)?.statusSet.definitions.find((d) => d.id === PAGAR_PROFILE.settledStatusId)?.name ?? "Pago";
  let acumulado = 0;
  let deContas = 0;
  let deOutras = 0;
  for (let i = 0; i < total; i += 1) {
    // Bresenham: reparte as duas origens de modo uniforme ao longo do array.
    acumulado += EM_CONTAS_A_PAGAR;
    const ehContas = acumulado >= total;
    if (ehContas) acumulado -= total;
    const molde = ehContas ? (moldesDeContas[deContas++ % moldesDeContas.length] as Task) : (moldesDasOutras[deOutras++ % moldesDasOutras.length] as Task);
    const nova = structuredClone(molde) as Task;
    const n = i.toString(36).padStart(5, "0");
    const id = `tsk_gx${n}`;
    (nova as { id: Id }).id = id;
    (nova as { title: string }).title = `Sintética ${i}`;
    (nova as { dependencies: unknown[] }).dependencies = [];
    delete (nova as { publicShare?: unknown }).publicShare;
    // Um terço das contas está paga: é nelas que a Lente do Financeiro lê a Atividade `Status alterado` (`pagoEm`).
    const paga = ehContas && i % 3 === 0;
    if (paga) (nova as { statusId: string }).statusId = PAGAR_PROFILE.settledStatusId;
    tarefas.push(nova);
    for (let a = 0; a < ATIVIDADES_POR_TAREFA; a += 1) {
      const statusAlterado = a % 2 === 1;
      atividade.push({
        id: `act_gx${n}${a}`,
        workspaceId: nova.workspaceId,
        actor: nova.createdBy,
        action: statusAlterado ? "Status alterado" : "Tarefa criada",
        objectType: "task",
        objectId: id,
        objectName: nova.title,
        at: new Date(Date.UTC(2026, 0, 1) + (i * ATIVIDADES_POR_TAREFA + a) * 1000).toISOString(),
        result: "ok",
        ...(statusAlterado && paga ? { after: nomeDoPago } : {}),
      });
    }
  }
  return estado as DataState;
}

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

/**
 * O que a página da Lista roda sobre as Tarefas da Lista, sem a tela: o filtro de Tarefas-raiz com o ciclo EFETIVO, a
 * Visualização, a lente financeira e o `pagoEm` de cada conta paga, com o índice das quitações montado uma vez, como a
 * página faz (a Atividade é varrida uma vez por render, não uma por conta).
 */
function pipelineDaPagina(estado: DataState, listId: Id): { readonly doFiltro: number; readonly filtradas: number; readonly pagas: number } {
  const todas = estado.tasks.filter((t) => t.listId === listId && t.parentTaskId === undefined).filter((t) => effectiveLifecycleOfTask(estado, t.id) === "ativo");
  const vistas = applyView(estado, todas, { filters: {} }, AGORA);
  const filtradas = applyFinanceFilters(estado, vistas, FILTROS_INICIAIS, AGORA);
  // Como a página: o índice das quitações sai UMA vez por render (U-166) e vai a `pagoEm`; sem ele, cada conta paga
  // montaria o próprio (uma passada pela Atividade inteira por conta).
  const quitacoes = quitacoesDaLista(estado, listId);
  let pagas = 0;
  for (const t of filtradas) if (financeProfileOf(t.listId) && pagoEm(estado, t, quitacoes) !== undefined) pagas += 1;
  return { doFiltro: todas.length, filtradas: filtradas.length, pagas };
}

const mediana = (valores: readonly number[]): number => [...valores].sort((a, b) => a - b)[Math.floor(valores.length / 2)] as number;
function medir(estado: DataState, listId: Id): { readonly mediana: number; readonly resultado: ReturnType<typeof pipelineDaPagina> } {
  let resultado = pipelineDaPagina(estado, listId); // aquece
  const tempos: number[] = [];
  for (let i = 0; i < REPETICOES; i += 1) {
    const inicio = performance.now();
    resultado = pipelineDaPagina(estado, listId);
    tempos.push(performance.now() - inicio);
  }
  return { mediana: mediana(tempos), resultado };
}

describe("o cliente na escala do relato — a fatia de Contas a pagar contra o estado inteiro (18-20, D-18-12)", () => {
  it("o filtro da página custa menos de 60 % na fatia, e o store fatiado só tem a Lista aberta mais as relacionadas", async () => {
    const espaco = montarEstadoGrande();
    const dono = espaco.workspace.ownerMemberId;
    expect(espaco.tasks.filter((t) => t.listId === CP.listId).length).toBeGreaterThanOrEqual(EM_CONTAS_A_PAGAR);
    expect(espaco.tasks.length).toBeGreaterThan(EM_CONTAS_A_PAGAR + EM_OUTRAS_LISTAS);

    // O estado inteiro que a web de antes guardava (`GET /estado` do Proprietário, sem os inativos).
    const ativo = semInativos(visibilidadePara(espaco, dono).estado).estado;
    const ordens = ordensDeTodasAsColecoes(ativo);
    const compartilhadas = estruturaDoEstado(ativo, dono).tasks;

    // O store fatiado de verdade, nascido da estrutura e com Contas a pagar aberta, sobre um transporte falso que responde
    // pelas mesmas funções do domínio que a api usa.
    const estrutura = estruturaDoEstado(ativo, dono);
    const fatia = vi.fn<NonNullable<Transporte["fatiaDaLista"]>>(async (listId): Promise<RespostaDeFatiaDeTarefas> => {
      const colecoes = fatiaDaLista(ativo, listId);
      return { tipo: "fatia", revisao: 7, sequencia: 0, fatia: { colecoes, ordens: ordensDaFatia(ordens, colecoes) } };
    });
    const hidratar = vi.fn<Transporte["hidratar"]>(async () => ({ tipo: "falha", erro: "o modo fatiado nunca pede o Espaço inteiro" }));
    const gravar = vi.fn<Transporte["gravar"]>(async (): Promise<never[]> => []);
    const store = criarStore({
      sessao: { memberId: dono },
      estadoInicial: { data: estrutura, revisao: 7, ordens, sequencia: 0, fatiado: true },
      transporte: { hidratar, gravar, fatiaDaLista: fatia },
    });
    expect(store.getState().data.tasks).toHaveLength(compartilhadas.length);
    await store.getState().carregarLista(CP.listId);
    expect(fatia).toHaveBeenCalledTimes(1);
    expect(hidratar).not.toHaveBeenCalled();

    const fatiado = store.getState().data;
    const daFatia = fatiaDaLista(ativo, CP.listId).tasks ?? [];
    // Só a Lista aberta, as relacionadas dela e as compartilhadas: nenhuma das 3.643 Tarefas das outras Listas.
    expect(fatiado.tasks.length).toBe(new Set([...daFatia.map((t) => t.id), ...compartilhadas.map((t) => t.id)]).size);
    const deOutrasListas = fatiado.tasks.filter((t) => t.listId !== CP.listId);
    expect(deOutrasListas.length).toBeLessThan(50);
    expect(ativo.tasks.filter((t) => t.listId !== CP.listId).length).toBeGreaterThanOrEqual(EM_OUTRAS_LISTAS);
    // A Atividade que a fatia traz é só a `Status alterado`: o suficiente para o `pagoEm`.
    expect(fatiado.activity.filter((a) => a.objectType === "task").every((a) => a.action === "Status alterado")).toBe(true);

    const noInteiro = medir(ativo, CP.listId);
    const naFatia = medir(fatiado, CP.listId);

    // A fatia responde O MESMO que o estado inteiro: quantas Tarefas a Lista mostra e quantas contas pagas ela reconhece.
    expect(naFatia.resultado).toEqual(noInteiro.resultado);
    expect(noInteiro.resultado.pagas).toBeGreaterThan(0);

    const razao = naFatia.mediana / noInteiro.mediana;
    medida("cliente.tarefasNoEstadoInteiro", ativo.tasks.length);
    medida("cliente.atividadesNoEstadoInteiro", ativo.activity.length);
    medida("cliente.tarefasNaFatia", fatiado.tasks.length);
    medida("cliente.atividadesNaFatia", fatiado.activity.length);
    medida("cliente.filtroDaPagina.estadoInteiro.ms", Math.round(noInteiro.mediana * 10) / 10);
    medida("cliente.filtroDaPagina.fatia.ms", Math.round(naFatia.mediana * 10) / 10);
    medida("cliente.filtroDaPagina.razao", Math.round(razao * 1000) / 1000);
    medida("cliente.contasPagas", noInteiro.resultado.pagas);
    expect(razao).toBeLessThan(LIMITE_DA_RAZAO);
  }, 120_000);
});
