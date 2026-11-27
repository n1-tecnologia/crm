// @vitest-environment jsdom
/**
 * Fase 18 (D-18-09) — a página da Lista e as Tarefas arquivadas sob demanda.
 *
 * A carga normal do Espaço não traz mais o que está arquivado. O interruptor "Mostrar arquivadas"
 * (desligado por padrão) as pede por `GET /estado/inativos?parte=lista&lista=<id>`; a lixeira nunca aparece;
 * uma Lista que é ela mesma arquivada, aberta pelo endereço, pede sozinha os contêineres e as Tarefas dela.
 *
 * Molde de `pagina-da-lista-visualizacoes.test.tsx`: `buildSeed()`, `StoreProvider` de verdade, zero rede;
 * o transporte falso responde `inativos` pelo mesmo domínio que a api usa (`semInativos`/`inativosDe`).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { inativosDe, ordensDaFatia, semInativos } from "@n1/dominio/fatias-do-estado";
import type { DataState } from "@n1/dominio/state";
import type { Ordens } from "@n1/dominio";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeInativos, Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const LISTA = "lst_prospeccao";
const ARQUIVADA = "tsk_arq_18_06";
const NA_LIXEIRA = "tsk_lix_18_06";
const TITULO_ARQUIVADA = "Tarefa arquivada da Fase 18";
const TITULO_NA_LIXEIRA = "Tarefa na lixeira da Fase 18";

let servidor: DataState;
let pedidos: Array<readonly [string, string | undefined]>;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  servidor = buildSeed();
  pedidos = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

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

/** Duas Tarefas na Lista, uma arquivada e uma na lixeira, copiando uma Tarefa que já existe no seed. */
function semearTarefasInativas() {
  const modelo = servidor.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined);
  if (!modelo) throw new Error("setup inválido: a Lista do seed não tem Tarefa");
  servidor.tasks.push({ ...structuredClone(modelo), id: ARQUIVADA, title: TITULO_ARQUIVADA, lifecycle: "arquivado" });
  servidor.tasks.push({ ...structuredClone(modelo), id: NA_LIXEIRA, title: TITULO_NA_LIXEIRA, lifecycle: "naLixeira", lifecycleBeforeTrash: "ativo", trashedAt: new Date("2026-11-01T00:00:00.000Z").toISOString() });
}

async function montar() {
  const { estado: carga } = semInativos(servidor);
  const ordens = ordensDeTodasAsColecoes(servidor);
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    inativos: vi.fn(async (parte, lista): Promise<RespostaDeInativos> => {
      pedidos.push([parte, lista]);
      const colecoes = inativosDe(servidor, parte, lista);
      return { tipo: "fatia", revisao: 1, sequencia: 0, fatia: { colecoes, ordens: ordensDaFatia(ordens, colecoes) } };
    }),
  };
  const params = Promise.resolve({ lista: LISTA });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: servidor.workspace.ownerMemberId }} estadoInicial={{ data: carga, revisao: 1, ordens: {} }} transporte={transporte}>
        <Suspense fallback="carregando">
          <ListaPage params={params} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

describe("Página da Lista — Tarefas arquivadas sob demanda (D-18-09)", () => {
  it("por padrão o interruptor está desligado e a Lista não pede nem mostra arquivadas", async () => {
    semearTarefasInativas();
    await montar();

    const interruptor = screen.getByRole("button", { name: "Mostrar arquivadas" });
    expect(interruptor.getAttribute("aria-pressed")).toBe("false");
    expect(pedidos).toEqual([]);
    expect(screen.queryByText(TITULO_ARQUIVADA)).toBeNull();
  });

  it("ligar o interruptor pede a parte da Lista e mostra a arquivada; a da lixeira nunca aparece; desligar esconde de novo", async () => {
    semearTarefasInativas();
    await montar();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivadas" }));
    });

    expect(pedidos).toEqual([["lista", LISTA]]);
    expect(screen.getByRole("button", { name: "Mostrar arquivadas" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByText(TITULO_ARQUIVADA).length).toBeGreaterThan(0);
    expect(screen.queryByText(TITULO_NA_LIXEIRA)).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivadas" }));
    });

    expect(screen.getByRole("button", { name: "Mostrar arquivadas" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText(TITULO_ARQUIVADA)).toBeNull();
  });

  it("uma Lista arquivada, aberta pelo endereço, pede os contêineres e as Tarefas dela sozinha, sem o interruptor", async () => {
    semearTarefasInativas();
    const lista = servidor.lists.find((l) => l.id === LISTA);
    if (!lista) throw new Error("setup inválido: sem a Lista");
    lista.lifecycle = "arquivado";
    await montar();

    // A Lista não veio na carga normal: a página a achou pelos contêineres inativos e pediu a parte dela.
    expect(pedidos.map(([parte]) => parte)).toEqual(expect.arrayContaining(["conteineres", "lista"]));
    expect(screen.queryByText("Lista não encontrada.")).toBeNull();
    expect(screen.getAllByText(lista.name).length).toBeGreaterThan(0);
    // Todas as Tarefas dela são efetivamente arquivadas, e a página sempre as mostrou.
    expect(screen.getAllByText(TITULO_ARQUIVADA).length).toBeGreaterThan(0);
  });

  it("uma Lista que não existe segue dizendo que não foi encontrada, depois de procurar nos contêineres inativos", async () => {
    servidor.lists = servidor.lists.filter((l) => l.id !== LISTA);
    await montar();

    expect(screen.getByText("Lista não encontrada.")).toBeTruthy();
    expect(pedidos.map(([parte]) => parte)).toEqual(["conteineres"]);
  });
});
