// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-274) — o mesmo gesto tem um nome só: "Link público" no ⋯ da ficha da Tarefa, antes e depois
 * de gerar o link (eram dois, "Compartilhar por link" antes e "Link público" depois). Arquivo próprio para não cruzar com
 * os testes da ficha que o P3-5 edita; o título do diálogo e o "Link revogado" estão em `link-publico.test.tsx`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

let state: DataState;
let tarefa: Task;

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
  tarefa = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function itensDoMenu(): Promise<string[]> {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <TarefaCompleta taskId={tarefa.id} modo="pagina" />
      </StoreProvider>,
    );
  });
  fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
  return screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
}

describe("o ⋯ da ficha da Tarefa: «Link público» antes e depois de gerar (U-274)", () => {
  it("sem link ativo, o item se chama «Link público»", async () => {
    delete (tarefa as { publicShare?: Task["publicShare"] }).publicShare;
    const itens = await itensDoMenu();
    expect(itens).toContain("Link público");
    expect(itens.some((item) => item.includes("Compartilhar por link"))).toBe(false);
  });

  it("com link ativo, continua «Link público»", async () => {
    tarefa.publicShare = { secret: "abc", active: true, createdBy: state.workspace.ownerMemberId, createdAt: tarefa.createdAt, showsComments: false, showsAttachments: true };
    const itens = await itensDoMenu();
    expect(itens).toContain("Link público");
    expect(itens.some((item) => item.includes("Compartilhar por link"))).toBe(false);
  });
});
