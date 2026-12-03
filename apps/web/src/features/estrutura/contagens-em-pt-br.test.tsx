// @vitest-environment jsdom
/**
 * Fechamento · Frente D4 (U-064, a varredura final de redação) — as contagens dos cabeçalhos da Estrutura em pt-BR:
 * o número com o ponto de milhar ("1.234 Tarefas", nunca "1234 Tarefas") e a palavra que concorda com ele (só 1 é
 * singular; o zero vai no plural: "0 Pastas"). Antes, a Lista e o Espaço escreviam `${n}` cru, e a Visão geral dizia
 * "O limite de 1 Espaços".
 *
 * Molde de `pagina-do-espaco.test.tsx` e de `pagina-da-lista-wp4.test.tsx`: `buildSeed()`, `StoreProvider` de verdade,
 * zero rede. A Lista abre na Tabela (`?visao=tabela`), que desenha uma página de 50 linhas: as 1.234 Tarefas não viram
 * 1.234 linhas no jsdom.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { effectiveListConfig } from "@n1/dominio/derive";
import { createList, createSpace } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import EspacoPage from "@/app/(shell)/estrutura/espacos/[espaco]/page";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";
import EspacosPage from "@/app/(shell)/estrutura/page";

const endereco = vi.hoisted(() => ({ busca: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => endereco.busca,
}));

/** Os Canais das tabelas: nenhum (as Listas daqui são comuns e não perguntam). */
vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

const THIAGO = "mem_thiago";

let state: DataState;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  endereco.busca = new URLSearchParams();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido) => ({
      tipo: "estado" as const,
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

async function montar(no: React.ReactNode) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        <Suspense fallback="carregando">{no}</Suspense>
      </StoreProvider>,
    );
  });
}

/** Um Espaço novo com uma Lista só, direto nele, e nenhuma Pasta. */
function espacoComUmaLista(): { readonly espacoId: string; readonly listaId: string } {
  const espaco = createSpace(state, THIAGO, { name: "Contagens" });
  if (!espaco.ok) throw new Error(espaco.error);
  const lista = createList(state, THIAGO, { name: "Lista das contagens", parentType: "space", parentId: espaco.value.id });
  if (!lista.ok) throw new Error(lista.error);
  return { espacoId: espaco.value.id, listaId: lista.value.id };
}

/** `quantas` Tarefas abertas, raiz, na Lista: cópias de uma Tarefa do seed, com id e título próprios. */
function encherALista(listaId: string, quantas: number): void {
  const molde = state.tasks.find((t) => t.parentTaskId === undefined && t.lifecycle === "ativo")!;
  const lista = state.lists.find((l) => l.id === listaId)!;
  // Um Status da própria Lista, que não seja de conclusão: a Tarefa conta como aberta.
  const statusAberto = effectiveListConfig(state, listaId)!.statusSet.definitions.find((d) => d.category === "naoIniciado" || d.category === "emAndamento")!;
  const novas: Task[] = Array.from({ length: quantas }, (_, i) => ({
    ...molde,
    id: `tsk_contagem_${i}`,
    readableId: undefined,
    title: `Contagem ${i + 1}`,
    listId: lista.id,
    statusId: statusAberto.id,
    parentTaskId: undefined,
    lifecycle: "ativo",
    assignees: [],
    comments: [],
    checklists: [],
    attachments: [],
    timeEntries: [],
    dependencies: [],
    dueDate: undefined,
    startDate: undefined,
  }));
  (state as { tasks: Task[] }).tasks = [...state.tasks.filter((t) => t.listId !== listaId), ...novas];
}

describe("As contagens dos cabeçalhos da Estrutura em pt-BR (U-064)", () => {
  it("a Lista conta as Tarefas com o ponto de milhar: «1.234 Tarefas», nunca «1234 Tarefas»", async () => {
    const lista = state.lists.find((l) => l.id === "lst_prospeccao")!;
    const molde = state.tasks.find((t) => t.listId === lista.id && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    const novas: Task[] = Array.from({ length: 1234 }, (_, i) => ({ ...molde, id: `tsk_milhar_${i}`, title: `Milhar ${i + 1}`, readableId: undefined }));
    (state as { tasks: Task[] }).tasks = [...state.tasks.filter((t) => t.listId !== lista.id), ...novas];
    endereco.busca = new URLSearchParams("visao=tabela");

    await montar(<ListaPage params={Promise.resolve({ lista: lista.id })} />);

    expect(screen.getByText("1.234 Tarefas")).toBeTruthy();
    expect(document.body.textContent).not.toContain("1234 Tarefas");
  });

  it("a Lista com uma Tarefa diz «1 Tarefa», e a vazia diz «0 Tarefas» (o zero vai no plural)", async () => {
    const { listaId } = espacoComUmaLista();
    encherALista(listaId, 1);
    endereco.busca = new URLSearchParams("visao=tabela");
    await montar(<ListaPage params={Promise.resolve({ lista: listaId })} />);
    expect(screen.getByText("1 Tarefa")).toBeTruthy();
    cleanup();

    encherALista(listaId, 0);
    await montar(<ListaPage params={Promise.resolve({ lista: listaId })} />);
    expect(screen.getByText("0 Tarefas")).toBeTruthy();
  });

  it("o Espaço concorda cada parte com o número dela («1 Lista · 0 Pastas») e conta as abertas da Lista com o milhar", async () => {
    const { espacoId, listaId } = espacoComUmaLista();
    encherALista(listaId, 1234);

    await montar(<EspacoPage params={Promise.resolve({ espaco: espacoId })} />);

    expect(screen.getByText("1 Lista · 0 Pastas")).toBeTruthy();
    expect(screen.getByText("1.234 abertas")).toBeTruthy();
    expect(document.body.textContent).not.toContain("1234 abertas");
  });

  it("a Visão geral diz o limite de Espaços com a palavra que concorda: «O limite de 1 Espaço…», não «1 Espaços»", async () => {
    // `limits` é `readonly` no tipo; o seed é do teste, e o domínio o lê como dado.
    (state.workspace as { limits: typeof state.workspace.limits }).limits = { ...state.workspace.limits, spaces: 1 };
    await montar(<EspacosPage />);
    expect(document.body.textContent).toContain("O limite de 1 Espaço do Espaço de Trabalho foi atingido.");
    expect(document.body.textContent).not.toContain("1 Espaços");
  });
});
