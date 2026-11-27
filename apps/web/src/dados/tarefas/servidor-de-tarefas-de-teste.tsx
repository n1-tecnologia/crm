/**
 * Fase 18 (18-14): um servidor falso de Tarefas para testar os seletores que procuram no servidor e garantem a escolhida.
 *
 * O store nasce em modo `fatiado` (só a estrutura do Espaço), exatamente como a casca autenticada, e o Transporte
 * responde `GET /tarefas/:id` pelas mesmas funções do domínio que a api usa (`fatiaDaTarefa`). `eventos` guarda, na ordem
 * em que aconteceram, o que o servidor viu (`tarefa:<id>`, `gravar:<operação>`): é o que prova "garantir antes de gravar".
 * `fetch` responde `GET /tarefas?q=` com as Tarefas que o teste manda e vazio para o resto.
 *
 * Só para teste (importa `vitest`).
 */

import type { ReactNode } from "react";
import { vi } from "vitest";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista as fatiaDaListaDoDominio, fatiaDaTarefa, fatiaPorIds, ordensDaFatia, semInativos } from "@n1/dominio/fatias-do-estado";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";

export const MEMBRO = "mem_maryane";
const REVISAO = 7;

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

export function criarServidorDeTarefas() {
  const servidor = buildSeed();
  const visivel = visibilidadePara(servidor, MEMBRO).estado;
  const ativo = semInativos(visivel).estado;
  const ordensDoServidor = ordensDeTodasAsColecoes(servidor);
  const eventos: string[] = [];
  const gravados: PedidoDeGravacao[] = [];
  /** `GET /tarefas?q=` devolve isto. */
  const achadas: { itens: Task[] } = { itens: [] };
  /** Enquanto `segura.ligado`, `GET /tarefas/:id` só responde depois de `segura.liberar()`. */
  const segura: { ligado: boolean; liberar: () => void; porta: Promise<void> } = { ligado: false, liberar: () => undefined, porta: Promise.resolve() };

  const tarefa = vi.fn<NonNullable<Transporte["tarefa"]>>(async (taskId) => {
    eventos.push(`tarefa:${taskId}`);
    if (segura.ligado) await segura.porta;
    const colecoes = fatiaDaTarefa(visivel, taskId);
    if (!colecoes) return { tipo: "naoEncontrado" };
    return {
      tipo: "fatia",
      revisao: REVISAO,
      sequencia: maiorIdDe(servidor),
      fatia: structuredClone({ colecoes, ordens: ordensDaFatia(ordensDoServidor, colecoes) }),
    };
  });

  // 18-15: a fatia da Lista (só a Atividade "Status alterado" das Tarefas dela), como `GET /listas/:id/tarefas` responde.
  const fatiaDaLista = vi.fn<NonNullable<Transporte["fatiaDaLista"]>>(async (listId) => {
    eventos.push(`lista:${listId}`);
    if (!ativo.lists.some((l) => l.id === listId)) return { tipo: "naoEncontrado" };
    const colecoes = fatiaDaListaDoDominio(ativo, listId);
    return {
      tipo: "fatia",
      revisao: REVISAO,
      sequencia: maiorIdDe(servidor),
      fatia: structuredClone({ colecoes, ordens: ordensDaFatia(ordensDoServidor, colecoes) }),
    };
  });

  const transporte: Transporte = {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      for (const chamada of pedido.chamadas) eventos.push(`gravar:${chamada.nome}`);
      gravados.push(pedido);
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    estrutura: vi.fn(async () => {
      const data = structuredClone(estruturaDoEstado(ativo, MEMBRO));
      return { data, ordens: {} as Ordens, revisao: REVISAO, sequencia: maiorIdDe(servidor), memberId: MEMBRO, fatiado: true as const };
    }),
    tarefa,
    fatiaDaLista,
    tarefasPorIds: vi.fn<NonNullable<Transporte["tarefasPorIds"]>>(async (ids) => {
      for (const id of ids) eventos.push(`tarefa:${id}`);
      if (segura.ligado) await segura.porta;
      const colecoes = fatiaPorIds(visivel, ids);
      return {
        tipo: "fatia",
        revisao: REVISAO,
        sequencia: maiorIdDe(servidor),
        fatia: structuredClone({ colecoes, ordens: ordensDaFatia(ordensDoServidor, colecoes) }),
      };
    }),
  };

  const fetchFalso = vi.fn(async (url: string) => {
    const endereco = new URL(url);
    const itens = endereco.pathname === "/tarefas" ? achadas.itens : [];
    return { ok: true, status: 200, json: async () => ({ ok: true, revisao: REVISAO, itens, total: itens.length }) } as Response;
  });

  /** Segura as respostas de `GET /tarefas/:id` até `segura.liberar()`. */
  function segurarTarefas(): void {
    segura.ligado = true;
    segura.porta = new Promise<void>((resolve) => {
      segura.liberar = resolve;
    });
  }

  function Raiz({ children }: { readonly children: ReactNode }) {
    const data = structuredClone(estruturaDoEstado(ativo, MEMBRO));
    return (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider
          sessao={{ memberId: MEMBRO }}
          estadoInicial={{ data, revisao: REVISAO, ordens: {}, sequencia: maiorIdDe(servidor), fatiado: true }}
          transporte={transporte}
        >
          {children}
        </StoreProvider>
      </SWRConfig>
    );
  }

  return {
    servidor: ativo,
    estruturaDoNavegador: () => estruturaDoEstado(ativo, MEMBRO),
    eventos,
    gravados,
    achadas,
    tarefa,
    fatiaDaLista,
    transporte,
    fetchFalso,
    segurarTarefas,
    liberarTarefas: () => segura.liberar(),
    Raiz,
  };
}
