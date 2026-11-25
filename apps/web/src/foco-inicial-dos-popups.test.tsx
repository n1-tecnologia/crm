// @vitest-environment jsdom
/**
 * Fechamento · Frente D5 (U-188, o resto): o popup da Tarefa e o da conta abrem com o foco no primeiro controle da
 * ficha, o ⋯ "Ações" do alto, e não na raiz do diálogo nem no título. O título da conta não abre com cara de campo
 * selecionado: o foco não está nele, e ele não tem fundo de campo no foco nem no hover (G1).
 *
 * As fichas de verdade (`TaskPanel` e `ContaDrawer`) sobre o seed, com o `StoreProvider` e zero rede; o `SidePanel` é o
 * do sistema (`design/components.tsx`), com o modo "controle" do `useModal`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { TaskPanel } from "@/features/estrutura/task-panel";
import { ContaDrawer } from "@/features/estrutura/financeiro/conta-drawer";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/** Uma Tarefa operacional do seed (Prospecção) e uma conta a pagar. */
const TAREFA = "tsk_seed_26";
const CONTA = "tsk_cp_thiago_out";

let state: DataState;
let dono: string;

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
  dono = state.workspace.ownerMemberId;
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

async function montar(no: React.ReactNode) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        {no}
      </StoreProvider>,
    );
  });
}

/** O foco ao abrir: o ⋯ "Ações" da ficha, nem a raiz, nem o título, nem o cabeçalho do popup. */
function confereOFocoInicial(dialogo: HTMLElement) {
  const titulo = within(dialogo).getByRole("heading", { level: 1 });
  const botaoDoTitulo = within(titulo).getByRole("button");
  expect(document.activeElement).not.toBe(dialogo);
  expect(document.activeElement).not.toBe(botaoDoTitulo);
  expect(document.activeElement).not.toBe(within(dialogo).getByRole("button", { name: "Ampliar" }));
  expect(document.activeElement).not.toBe(within(dialogo).getByRole("button", { name: "Fechar" }));
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Ações");
  expect(dialogo.contains(document.activeElement)).toBe(true);
  // O título não ganha fundo de campo no foco nem no hover (o que o fazia parecer selecionado ao abrir).
  expect(botaoDoTitulo.className).not.toMatch(/(^|\s)(focus|focus-visible|hover):bg-/);
}

describe("o foco inicial dos popups de registro (U-188)", () => {
  it("o popup da Tarefa abre no ⋯ «Ações» da ficha", async () => {
    const titulo = state.tasks.find((t) => t.id === TAREFA)!.title;
    await montar(<TaskPanel taskId={TAREFA} onClose={() => undefined} />);
    confereOFocoInicial(screen.getByRole("dialog", { name: titulo }));
  });

  it("o popup da conta abre no ⋯ «Ações» da ficha, e o título dela não está em foco", async () => {
    await montar(<ContaDrawer taskId={CONTA} onClose={() => undefined} report={() => undefined} />);
    confereOFocoInicial(screen.getByRole("dialog"));
  });
});
