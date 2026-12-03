// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-239, a parte (3)) — o arrasto no Quadro de uma Lista COMUM avisa para onde a Tarefa foi, no
 * pé do corpo. O código já avisava (`quadro-de-tarefas.tsx`, `mudarStatus`, e a página desenha o aviso em
 * `AvisosFlutuantes`); faltava o teste, que só existia para o Quadro conversacional e para a lente. A r2 registrou os dois
 * arrastos num passo só, provavelmente depois de o aviso de 6 s expirar.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { effectiveListConfig, isTerminalCategory } from "@n1/dominio/derive";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

const LISTA = "lst_prospeccao";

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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => ({
      tipo: "estado",
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

describe("o Quadro de uma Lista comum avisa o arrasto (U-239)", () => {
  it("arrastar um cartão para outra coluna diz «“X” foi para Y.» na camada flutuante, filha do corpo", async () => {
    const tarefa = state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    const definicoes = effectiveListConfig(state, LISTA)!.statusSet.definitions;
    const destino = definicoes.find((d) => d.id !== tarefa.statusId && !isTerminalCategory(d.category))!;
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <Suspense fallback="carregando">
            <ListaPage params={Promise.resolve({ lista: LISTA })} />
          </Suspense>
        </StoreProvider>,
      );
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });

    const cartao = screen.getAllByText(tarefa.title)[0]!.closest("button, a") as HTMLElement;
    const coluna = screen.getByRole("heading", { name: new RegExp(`^${destino.name}, \\d+$`) }).closest("div.trilho") as HTMLElement;
    fireEvent.dragStart(cartao);
    fireEvent.drop(coluna);
    const aviso = await screen.findByText(`“${tarefa.title}” foi para ${destino.name}.`);
    expect(aviso.closest("[role=status]")).not.toBeNull();
    expect(aviso.closest(".avisos-flutuantes")?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  });
});
