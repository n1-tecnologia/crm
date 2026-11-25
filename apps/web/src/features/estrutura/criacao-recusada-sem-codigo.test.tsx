// @vitest-environment jsdom
/**
 * Fechamento · Frente D (portão, U-064): a página da Lista lê a recusa de criar Tarefa DIRETO do domínio
 * (`listWriteRefusal`, fora do store), e ela vai ao motivo dos controles desligados (o "Selecionar várias", as ações do
 * cabeçalho e os "+" das tabelas). Ela sai pelo sanitizador da Frente D, sem o código de regra. Hoje o domínio não
 * escreve código nessa frase; o dublê escreve, para o teste provar a limpeza.
 *
 * Molde de `features/estrutura/financeiro/lente-filtros-e-acoes.test.tsx`: o `StoreProvider` de verdade com o seed, a
 * página da Lista e `next/navigation` mockado.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

const COM_CODIGO = "Um Convidado não cria Tarefa nesta Lista (RN-TSK-02).";

vi.mock("@n1/dominio/operations", async (original) => {
  const real = await original<typeof import("@n1/dominio/operations")>();
  return { ...real, listWriteRefusal: () => COM_CODIGO };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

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

const transporte: Transporte = {
  gravar: vi.fn(),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
};

describe("a recusa de criar Tarefa, lida direto do domínio, sai sem o código de regra", () => {
  it("o motivo dos controles desligados diz a frase limpa", async () => {
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
          <Suspense fallback="carregando">
            <ListaPage params={Promise.resolve({ lista: "lst_prospeccao" })} />
          </Suspense>
        </StoreProvider>,
      );
    });
    const texto = document.body.textContent ?? "";
    expect(texto).toContain("Um Convidado não cria Tarefa nesta Lista.");
    expect(texto).not.toContain("RN-TSK-02");
  });
});
