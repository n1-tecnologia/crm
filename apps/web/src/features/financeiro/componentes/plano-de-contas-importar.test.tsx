// @vitest-environment jsdom
/**
 * Terceira passada · P3-6 (U-179): o "Importar CSV" do Plano de contas desligado diz POR QUÊ na própria dica, como
 * segunda linha (o `detalhe`, que o sistema guarda para o motivo de um controle desligado), e não só no title nativo do
 * `Button`. Antes, no hover, o balão mostrava só a nota do .csv e o motivo ficava escondido no title.
 *
 * Reserva (sem `showPopover`, o jsdom puro): a dica põe no title a nota e o motivo em duas linhas. Camada do topo: os
 * mesmos dublês de `design/dica.test.tsx` (o `showPopover`, a medida, os observadores e a espera de `--dur-dica` em
 * 500 ms). Nos dois, o leitor de tela ouve o motivo uma vez só, junto da nota.
 *
 * A loja é a de verdade sobre o seed, como em `redacao-u064.test.tsx`, e as Server Actions são falsas.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render as renderizar, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";

const { parametros } = vi.hoisted(() => ({ parametros: { atual: new URLSearchParams() } }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/financeiro/plano-contas",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => parametros.atual,
}));
// As Server Actions importam o cliente do servidor (`server-only`); estes testes não gravam nada.
vi.mock("@/features/financeiro/dados/acoes", () => ({
  importarPlanoDeContas: vi.fn(),
  removerLinhaDoPlanoDeContas: vi.fn(),
}));
// A espera da dica, como em `design/dica.test.tsx`: 500 ms, lida do token.
vi.mock("@/design/movimento", async (original) => ({
  ...(await original<typeof import("@/design/movimento")>()),
  lerDuracao: (token: string) => (token === "--dur-dica" ? 500 : 0),
}));

import { TabelaDoPlanoDeContas } from "./tabela-do-plano-de-contas";

const NOTA = "Importa um arquivo .csv; planilha .xlsx ainda não é aceita";
const MOTIVO = "Escolha a Empresa e o Tipo antes de importar.";

function render(no: ReactNode) {
  const estado = buildSeed();
  const transporte: Transporte = {
    gravar: vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return renderizar(
    <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
      {no}
    </StoreProvider>,
  );
}

const importar = () => screen.getByRole("button", { name: "Importar CSV" });

/** O que o leitor de tela ouve como descrição: o texto de cada id do `aria-describedby`, na ordem. */
const descricaoDe = (botao: HTMLElement): string =>
  (botao.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

const vezes = (texto: string, trecho: string): number => texto.split(trecho).length - 1;

beforeEach(() => {
  parametros.atual = new URLSearchParams();
});

afterEach(() => {
  cleanup();
});

describe("Importar CSV, reserva (sem camada do topo)", () => {
  it("sem Empresa nem Tipo: desligado, com a nota e o motivo no title, em duas linhas, e o motivo ouvido uma vez só", () => {
    render(<TabelaDoPlanoDeContas linhas={null} lidoEm={null} />);
    const botao = importar();
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    // Antes, o title era só o motivo, posto pelo `disabledReason` do Button (e a dica não o mostrava).
    expect(botao.getAttribute("title")).toBe(`${NOTA}\n${MOTIVO}`);
    const descricao = descricaoDe(botao);
    expect(vezes(descricao, NOTA)).toBe(1);
    expect(vezes(descricao, MOTIVO)).toBe(1);
  });

  it("com Empresa e Tipo: ligado, e a dica diz só a nota", () => {
    parametros.atual = new URLSearchParams("empresa=tria&tipo=pagar");
    render(<TabelaDoPlanoDeContas linhas={[]} lidoEm={null} />);
    const botao = importar();
    expect(botao.getAttribute("aria-disabled")).toBe("false");
    expect(botao.getAttribute("title")).toBe(NOTA);
    const descricao = descricaoDe(botao);
    expect(descricao).toContain(NOTA);
    expect(descricao).not.toContain(MOTIVO);
  });
});

/* ──────────────────────────────────────────────────────── camada do topo */

const mostrar = vi.fn();
const esconder = vi.fn();

class ObservadorQuieto {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function retangulo(this: Element): DOMRect {
  const r = this.hasAttribute("data-flutuante") ? { top: 0, left: 0, width: 240, height: 40 } : { top: 300, left: 400, width: 120, height: 32 };
  return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
}

const balao = () => document.querySelector<HTMLElement>('[data-flutuante="dica"]');
const esperar = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

describe("Importar CSV, camada do topo (com dublês)", () => {
  beforeEach(() => {
    mostrar.mockReset();
    esconder.mockReset();
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: mostrar });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: esconder });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
    vi.stubGlobal("ResizeObserver", ObservadorQuieto);
    vi.stubGlobal("IntersectionObserver", ObservadorQuieto);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    vi.advanceTimersByTime(1_000_000);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  });

  it("desligado, o balão do hover traz o motivo como segunda linha, e o botão fica sem o title nativo por cima", () => {
    render(<TabelaDoPlanoDeContas linhas={null} lidoEm={null} />);
    const botao = importar();
    expect(botao.hasAttribute("title")).toBe(false);
    fireEvent.pointerEnter(botao, { pointerType: "mouse" });
    esperar(500);
    const d = balao();
    expect(d).not.toBeNull();
    expect(d?.textContent).toContain(NOTA);
    expect(d?.querySelector(".dica-detalhe")?.textContent).toBe(MOTIVO);
    expect(botao.hasAttribute("title")).toBe(false);
  });

  it("ligado, o balão diz só a nota", () => {
    parametros.atual = new URLSearchParams("empresa=tria&tipo=pagar");
    render(<TabelaDoPlanoDeContas linhas={[]} lidoEm={null} />);
    fireEvent.pointerEnter(importar(), { pointerType: "mouse" });
    esperar(500);
    const d = balao();
    expect(d?.textContent).toBe(NOTA);
    expect(d?.querySelector(".dica-detalhe")).toBeNull();
  });
});
