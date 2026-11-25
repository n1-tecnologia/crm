// @vitest-environment jsdom
/**
 * Segunda passada do pente fino (U-025) — os três diálogos que a ficha do Agente abre (Permitir uma Ferramenta, Dar
 * acesso a uma Coleção, Conceder uma Habilidade): o lado que vem fixo (o Agente da ficha) é TEXTO, não um seletor
 * desligado com a mesma borda e a mesma seta dos que se escolhem; e, sem Habilidade escolhida, o porquê de a Versão
 * estar desligada é a ajuda à vista do campo, não só a dica do ponteiro.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { agentesGovernaveisPor } from "@n1/dominio/derive-ia";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { PermitirFerramentaDialog } from "./permitir-ferramenta-dialog";
import { ConcederColecaoDialog } from "../conhecimento/conceder-colecao-dialog";
import { ConcederHabilidadeDialog } from "../habilidades/conceder-habilidade-dialog";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/personalizar/agentes/x",
  useSearchParams: () => new URLSearchParams(),
}));

/** Quem administra o Espaço no seed: governa os Agentes. */
const MEMBRO = "mem_thiago";

let state: DataState;
let agente: DataState["agents"][number];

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
  const governavel = agentesGovernaveisPor(state, MEMBRO)[0];
  if (!governavel) throw new Error("o seed não tem Agente que o administrador governe");
  agente = governavel;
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

async function montar(filho: ReactNode) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: MEMBRO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          {filho}
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** O lado fixo do diálogo: o rótulo e o nome, como texto. */
function ladoFixo(rotulo: string): HTMLElement {
  const lado = [...document.querySelectorAll<HTMLElement>("[data-lado-fixo]")].find((dl) => dl.querySelector("dt")?.textContent === rotulo);
  if (!lado) throw new Error(`sem o lado fixo “${rotulo}”`);
  return lado;
}

describe("O Agente da ficha é texto nos três diálogos (U-025)", () => {
  it("Permitir uma Ferramenta: o Agente é texto, e só a Ferramenta se escolhe", async () => {
    await montar(<PermitirFerramentaDialog agentId={agente.id} open onClose={() => undefined} onDone={() => undefined} />);
    expect(ladoFixo("Agente").textContent).toContain(agente.name);
    expect(screen.queryByRole("combobox", { name: /^Agente/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: /^Ferramenta/ })).toBeTruthy();
    expect(screen.queryByText("O Agente é o desta ficha.")).toBeNull();
  });

  it("Dar acesso a uma Coleção: o Agente é texto, e a Coleção se escolhe", async () => {
    await montar(<ConcederColecaoDialog agentId={agente.id} open onClose={() => undefined} onDone={() => undefined} />);
    expect(ladoFixo("Agente").textContent).toContain(agente.name);
    expect(screen.queryByRole("combobox", { name: /^Agente/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: /^Coleção/ })).toBeTruthy();
  });

  it("da ficha da Coleção, é a Coleção que vem fixa, como texto", async () => {
    await montar(<ConcederColecaoDialog colecaoId="col_comercial" open onClose={() => undefined} onDone={() => undefined} />);
    expect(ladoFixo("Coleção").textContent).toContain("Material comercial");
    expect(screen.queryByRole("combobox", { name: /^Coleção/ })).toBeNull();
    expect(screen.getByRole("combobox", { name: /^Agente/ })).toBeTruthy();
  });

  it("Conceder uma Habilidade: o Agente é texto, e sem Habilidade a Versão diz por que está desligada, à vista", async () => {
    await montar(<ConcederHabilidadeDialog agentId={agente.id} open onClose={() => undefined} onDone={() => undefined} />);
    expect(ladoFixo("Agente").textContent).toContain(agente.name);
    expect(screen.queryByRole("combobox", { name: /^Agente/ })).toBeNull();
    expect(screen.getByText("Escolha a Habilidade antes: as Versões são as dela.")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: /^Habilidade/ })).toBeTruthy();
  });
});
