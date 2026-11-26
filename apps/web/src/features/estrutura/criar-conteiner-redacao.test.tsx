// @vitest-environment jsdom
/**
 * Terceira passada · P3-5 (U-030) — o que os diálogos de criar dizem sobre o Conjunto de Status:
 *  - o Criar Espaço só fala dele no subtítulo ("Define os Status que tudo dentro dele usa."): saíram a linha Status com
 *    cara de opção dentro da caixa ("Conjunto próprio, criado com o Espaço") e a nota do rodapé ("Um Espaço sempre define
 *    o próprio Conjunto de Status…");
 *  - no Criar Pasta e no Criar Lista, o Status é uma linha de leitura (a `RecordRow` do sistema, um `dt` e um `dd`) antes
 *    da caixa, dizendo de onde ele vem, e o rodapé "A herança é por aspecto…" saiu;
 *  - a caixa "Configurações" tem só o que ela oferece: o interruptor "Tornar privado".
 * O `CreateContainerDialog` de verdade, sobre o seed, com o `StoreProvider` e zero rede (a lista de Canais fica pausada).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { CreateContainerDialog, type ContainerKind } from "./create-container-dialog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;

beforeEach(() => {
  state = buildSeed();
});

afterEach(() => cleanup());

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function abrir(kind: ContainerKind, parentType?: "space" | "folder", parentId?: string) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <CreateContainerDialog
          target={{ kind, ...(parentType ? { parentType } : {}), ...(parentId ? { parentId } : {}) }}
          onClose={() => undefined}
          onDone={() => undefined}
        />
      </StoreProvider>,
    );
  });
}

/** O grupo "Configurações": o rótulo, a linha do Status (na Pasta e na Lista) e a caixa. A nota do rodapé morava nele. */
function grupoDasConfiguracoes(dialogo: HTMLElement): HTMLElement {
  return within(dialogo).getByText("Configurações", { selector: ".rotulo" }).parentElement as HTMLElement;
}

/** A caixa "Configurações": o `.painel` logo depois do rótulo dela. */
function caixaDasConfiguracoes(dialogo: HTMLElement): HTMLElement {
  const rotulo = within(dialogo).getByText("Configurações", { selector: ".rotulo" });
  const painel = rotulo.parentElement?.querySelector(".painel");
  expect(painel).not.toBeNull();
  return painel as HTMLElement;
}

describe("o Criar Espaço fala do Conjunto de Status uma vez só (U-030)", () => {
  it("o subtítulo diz o que o Espaço define; sem a linha Status, sem a nota do rodapé e sem o jargão", async () => {
    await abrir("espaco");
    const dialogo = screen.getByRole("dialog", { name: "Criar Espaço" });
    const texto = dialogo.textContent ?? "";
    expect(texto).toContain("Define os Status que tudo dentro dele usa.");
    for (const repetido of ["Conjunto próprio, criado com o Espaço", "Conjunto de Status", "A herança é por aspecto", "sempre define o próprio"]) {
      expect(texto, repetido).not.toContain(repetido);
    }
    expect(dialogo.querySelector("[data-origem-do-status]")).toBeNull();
    expect(grupoDasConfiguracoes(dialogo).querySelector("p.ajuda")).toBeNull();
  });

  it("a caixa Configurações tem um interruptor só, o Tornar privado", async () => {
    await abrir("espaco");
    const caixa = caixaDasConfiguracoes(screen.getByRole("dialog", { name: "Criar Espaço" }));
    const interruptores = within(caixa).getAllByRole("switch");
    expect(interruptores).toHaveLength(1);
    expect(within(caixa).getByText("Tornar privado")).toBeTruthy();
    expect(within(caixa).queryByText("Status")).toBeNull();
  });
});

describe("no Criar Pasta e no Criar Lista, o Status é uma linha de leitura, fora da caixa (U-030)", () => {
  it("a Pasta diz de onde herda o Status num dt/dd, antes da caixa, sem o rodapé de herança", async () => {
    const espaco = state.spaces.find((s) => s.id === "spc_com")!;
    await abrir("pasta", "space", espaco.id);
    const dialogo = screen.getByRole("dialog", { name: "Criar Pasta" });
    const origem = dialogo.querySelector("[data-origem-do-status]") as HTMLElement;
    expect(origem.tagName).toBe("DL");
    expect(within(origem).getByText("Status").tagName).toBe("DT");
    expect(within(origem).getByText(`Herdado de Espaço ${espaco.name}`).tagName).toBe("DD");
    const caixa = caixaDasConfiguracoes(dialogo);
    expect(caixa.contains(origem)).toBe(false);
    expect(origem.compareDocumentPosition(caixa) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(dialogo.textContent).not.toContain("A herança é por aspecto");
    expect(grupoDasConfiguracoes(dialogo).querySelector("p.ajuda")).toBeNull();
    expect(within(caixa).getAllByRole("switch")).toHaveLength(1);
  });

  it("a Lista dentro de uma Pasta diz a origem do Status do mesmo jeito", async () => {
    const pasta = state.folders.find((f) => f.lifecycle === "ativo" && f.parentType === "space")!;
    await abrir("lista", "folder", pasta.id);
    const dialogo = screen.getByRole("dialog", { name: "Criar Lista" });
    const origem = dialogo.querySelector("[data-origem-do-status]") as HTMLElement;
    expect(within(origem).getByText("Status").tagName).toBe("DT");
    expect(within(origem).getByText(/^Herdado de /).tagName).toBe("DD");
    expect(caixaDasConfiguracoes(dialogo).contains(origem)).toBe(false);
    expect(dialogo.textContent).not.toContain("A herança é por aspecto");
  });
});
