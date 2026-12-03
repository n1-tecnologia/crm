// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-266) — a aba Status das Configurações: o título da confirmação de voltar a herdar fala como
 * o aviso ("Voltar a herdar os Status de cima?", sem "Conjunto"), e o foco não cai no `<body>` quando o gesto tira da
 * tela o nó que o tinha: depois de Sobrescrever, o ⋯ do primeiro Status; depois de Remover, o ⋯ do vizinho (o
 * seguinte, ou o anterior se era o último); depois de Voltar a herdar, o "Sobrescrever aqui".
 *
 * Arquivo próprio para não cruzar com `container-settings.test.tsx` (do P3-6). A ordem do Status novo (no fim, depois
 * de Cancelado) é do domínio (`addStatus`) e fica de fora.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { ContainerSettings } from "./container-settings";

const navegacao = vi.hoisted(() => ({ params: new URLSearchParams({ aba: "status" }) }));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao/configuracoes",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => navegacao.params,
}));

/** O servidor aceita: a gravação volta pela leitura. */
const ACEITA: Transporte = {
  gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

let estado: DataState;

beforeEach(() => {
  navegacao.params = new URLSearchParams({ aba: "status" });
  estado = buildSeed();
});

afterEach(() => cleanup());

async function montar() {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={ACEITA}>
        <ContainerSettings kind="list" id="lst_prospeccao" />
      </StoreProvider>,
    );
  });
}

/** Clica com o foco no controle, como quem usa o teclado. */
async function clicar(botao: HTMLElement) {
  act(() => botao.focus());
  await act(async () => {
    fireEvent.click(botao);
  });
}

const painelDeStatus = () => document.getElementById(screen.getByRole("tab", { name: "Status" }).getAttribute("aria-controls") ?? "") ?? document.body;
/** Os ⋯ dos Status, na ordem da lista. */
const menusDosStatus = () => [...document.querySelectorAll<HTMLElement>('[data-menu-do-item] button[aria-haspopup="menu"]')];

async function sobrescrever() {
  await clicar(screen.getByRole("button", { name: "Sobrescrever aqui" }));
  await clicar(within(screen.getByRole("alertdialog", { name: "Ter Status próprios aqui?" })).getByRole("button", { name: "Sobrescrever" }));
}

async function novoStatus(nome: string) {
  fireEvent.change(screen.getByLabelText("Novo Status"), { target: { value: nome } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
  });
}

async function remover(nome: string) {
  await clicar(screen.getByRole("button", { name: `Ações de ${nome}` }));
  await clicar(screen.getByRole("menuitem", { name: "Remover" }));
  await clicar(within(screen.getByRole("alertdialog", { name: `Remover o Status “${nome}”?` })).getByRole("button", { name: "Remover" }));
}

describe("a aba Status: o título e o foco (U-266)", () => {
  it("o título da confirmação de voltar a herdar é «Voltar a herdar os Status de cima?»", async () => {
    await montar();
    await sobrescrever();
    await clicar(screen.getByRole("button", { name: "Voltar a herdar" }));
    expect(screen.getByRole("alertdialog", { name: "Voltar a herdar os Status de cima?" })).toBeTruthy();
    expect(screen.queryByText(/Conjunto de Status\?/)).toBeNull();
  });

  it("depois de Sobrescrever, o foco vai ao ⋯ do primeiro Status", async () => {
    await montar();
    expect(painelDeStatus()).toBeTruthy();
    await sobrescrever();
    expect(menusDosStatus().length).toBeGreaterThan(1);
    expect(document.activeElement).toBe(menusDosStatus()[0]);
  });

  it("depois de Remover, o foco vai ao ⋯ do vizinho: o seguinte, ou o anterior quando era o último", async () => {
    await montar();
    await sobrescrever();
    await novoStatus("Status A do teste");
    await novoStatus("Status B do teste");
    const antesDeA = menusDosStatus().length;

    // A é do meio (B vem depois dele): o foco vai ao ⋯ de B.
    await remover("Status A do teste");
    expect(menusDosStatus()).toHaveLength(antesDeA - 1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Status B do teste" }));

    // B é o último: o foco vai ao ⋯ do anterior, o último que sobra.
    await remover("Status B do teste");
    expect(document.activeElement).toBe(menusDosStatus().at(-1));
  });

  it("depois de Voltar a herdar, o foco vai ao «Sobrescrever aqui»", async () => {
    await montar();
    await sobrescrever();
    await clicar(screen.getByRole("button", { name: "Voltar a herdar" }));
    await clicar(within(screen.getByRole("alertdialog", { name: "Voltar a herdar os Status de cima?" })).getByRole("button", { name: "Voltar a herdar" }));
    expect(screen.getByText("Voltou a herdar os Status de cima.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Sobrescrever aqui" }));
  });
});
