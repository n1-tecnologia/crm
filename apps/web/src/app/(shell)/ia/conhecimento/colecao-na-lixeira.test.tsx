// @vitest-environment jsdom
/**
 * Segunda passada · G5 (U-228) — na Coleção, o Documento na lixeira ficava na
 * lista enquanto o cabeçalho e a aba diziam "0 Documentos". Agora a lista e as
 * contagens são dos Documentos fora da lixeira; os da lixeira vão numa seção à
 * parte, contada à parte, com o caminho de volta (o ⋯ e a Lixeira do Espaço).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import { transporteEmMemoria } from "@/dados/transporte";
import { ColecaoCompleta } from "@/features/ia/conhecimento/colecao-completa";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({ clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/conhecimento/col_comercial",
  useSearchParams: () => new URLSearchParams(),
}));

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "sem api neste teste" }) }) as Response));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function montar(estado: DataState) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporteEmMemoria()}>
          <ColecaoCompleta colecaoId="col_comercial" />
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

describe("Coleção › o Documento na lixeira, à parte (U-228)", () => {
  it("todos na lixeira: o cabeçalho e a aba dizem 0, a lista diz que não há, e a seção da lixeira conta à parte", async () => {
    const estado = buildSeed();
    const daColecao = estado.documents.filter((d) => d.collectionId === "col_comercial");
    expect(daColecao.length).toBeGreaterThan(0);
    for (const d of daColecao) {
      d.lifecycleBeforeTrash = "ativo";
      d.lifecycle = "naLixeira";
      d.trashedAt = "2026-11-20T10:00:00.000Z";
    }
    await montar(estado);

    expect(screen.getByText(`0 Documentos · ${daColecao.length} na lixeira`)).toBeTruthy();
    expect(screen.getByText("Nenhum Documento.")).toBeTruthy();
    const secao = screen.getByRole("region", { name: "Documentos na lixeira" });
    for (const d of daColecao) expect(within(secao).getByText(d.title)).toBeTruthy();
    expect(within(secao).getByRole("link", { name: "Lixeira do Espaço" }).getAttribute("href")).toBe("/configuracoes/lixeira?familia=Documento");
  });

  it("um na lixeira: some da lista principal, e a contagem é a do que ficou", async () => {
    const estado = buildSeed();
    const daColecao = estado.documents.filter((d) => d.collectionId === "col_comercial" && d.lifecycle !== "naLixeira");
    const descartado = daColecao[0]!;
    descartado.lifecycleBeforeTrash = "ativo";
    descartado.lifecycle = "naLixeira";
    descartado.trashedAt = "2026-11-20T10:00:00.000Z";
    await montar(estado);

    const ficaram = daColecao.length - 1;
    expect(screen.getByText(`${ficaram} Documento${ficaram === 1 ? "" : "s"} · 1 na lixeira`)).toBeTruthy();
    const secao = screen.getByRole("region", { name: "Documentos na lixeira" });
    expect(within(secao).getByText(descartado.title)).toBeTruthy();
    // Na lista principal ele não aparece mais.
    const principal = document.querySelector("ul.pilha-solta.cascata") as HTMLElement;
    expect(within(principal).queryByText(descartado.title)).toBeNull();
  });
});
