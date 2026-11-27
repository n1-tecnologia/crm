// @vitest-environment jsdom
/**
 * Relato do time de 23/11, Bug 3 — a barra lateral tinha largura fixa e 28 dos
 * 43 nomes apareciam cortados. A alça na borda direita do painel (`role="separator"`)
 * alarga e estreita a barra entre 192 e 480 px, por ponteiro, teclado e duplo
 * clique, e a escolha fica em `localStorage` (`n1:largura-do-menu`).
 *
 * A largura NÃO é estado do React: vira `--painel-nav-w` no `style` do `<html>`,
 * o mesmo token que o `<aside>` da casca e o esqueleto (`EsqueletoDaCasca`) leem.
 * O módulo guarda a escolha em memória (molde de `use-sidebar.ts`), por isso cada
 * caso que depende dela recarrega os módulos com `vi.resetModules()`.
 */

import { type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup as limparEstatico, render as renderEstatico, screen as telaEstatica } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { AppShell } from "@/features/shell/app-shell";
import { EsqueletoDaCasca } from "@/design/esqueletos";

// O robô flutuante mede a tela com APIs que o jsdom não tem, e o Guia do Financeiro não é o assunto aqui.
vi.mock("@/features/shell/robo-flutuante", () => ({ RoboFlutuante: () => null }));
vi.mock("@/features/financeiro/guia/guia-do-financeiro-dialogo", () => ({
  GuiaDoFinanceiro: () => null,
  abrirGuiaDoFinanceiro: () => undefined,
}));

vi.mock("next/navigation", async () => {
  const React = await import("react");
  const atuais = new URLSearchParams();
  return {
    usePathname: () => "/estrutura/espacos/spc_com",
    useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
    useSearchParams: () => React.useSyncExternalStore(() => () => undefined, () => atuais, () => atuais),
  };
});

const CHAVE = "n1:largura-do-menu";
const PROPRIEDADE = "--painel-nav-w";

type Rtl = typeof import("@testing-library/react");

/** Recarrega os módulos (memória da sessão limpa) e devolve tudo que o caso usa, do MESMO React. */
async function carregar() {
  vi.resetModules();
  const rtl = await import("@testing-library/react");
  const { AlcaDoPainel } = await import("./alca-do-painel");
  const modulo = await import("./largura-do-painel");
  atual = rtl;
  return { rtl, AlcaDoPainel, modulo };
}

let atual: Rtl | null = null;

function noHtml(): string {
  return document.documentElement.style.getPropertyValue(PROPRIEDADE);
}

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.style.removeProperty(PROPRIEDADE);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  atual?.cleanup();
  atual = null;
  limparEstatico();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.style.removeProperty(PROPRIEDADE);
  window.localStorage.clear();
});

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) {
        porId[(registro as { readonly id: string }).id] = indice;
      }
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

describe("a alça — arrastar a borda do painel (a)", () => {
  async function montarAlca() {
    const c = await carregar();
    const { render, screen } = c.rtl;
    render(
      <aside id="painel-teste">
        <c.AlcaDoPainel controla="painel-teste" />
      </aside>,
    );
    return { ...c, alca: screen.getByRole("separator", { name: "Largura do menu" }) };
  }

  it("nasce com os limites, o aria-controls e a largura medida; nada é escrito no <html>", async () => {
    const { alca } = await montarAlca();
    expect(alca.getAttribute("aria-orientation")).toBe("vertical");
    expect(alca.getAttribute("aria-controls")).toBe("painel-teste");
    expect(alca.getAttribute("aria-valuemin")).toBe("192");
    expect(alca.getAttribute("aria-valuemax")).toBe("480");
    expect(alca.getAttribute("aria-valuenow")).toBe("232");
    expect(noHtml()).toBe("");
  });

  it("arrastar muda --painel-nav-w e aria-valuenow, sem gravar até soltar", async () => {
    const { rtl, alca } = await montarAlca();
    rtl.fireEvent.pointerDown(alca, { clientX: 300, pointerId: 1, button: 0 });
    rtl.fireEvent.pointerMove(alca, { clientX: 388, pointerId: 1 });
    expect(noHtml()).toBe("320px");
    expect(alca.getAttribute("aria-valuenow")).toBe("320");
    expect(window.localStorage.getItem(CHAVE)).toBeNull();
  });

  it("prende entre 192 e 480 e grava ao soltar", async () => {
    const { rtl, alca } = await montarAlca();
    rtl.fireEvent.pointerDown(alca, { clientX: 300, pointerId: 1, button: 0 });
    rtl.fireEvent.pointerMove(alca, { clientX: 5000, pointerId: 1 });
    expect(noHtml()).toBe("480px");
    rtl.fireEvent.pointerMove(alca, { clientX: -5000, pointerId: 1 });
    expect(noHtml()).toBe("192px");
    rtl.fireEvent.pointerUp(alca, { clientX: -5000, pointerId: 1 });
    expect(window.localStorage.getItem(CHAVE)).toBe("192");
  });

  it("mover sem apertar não muda nada; apertar e soltar sem mover não grava", async () => {
    const { rtl, alca } = await montarAlca();
    rtl.fireEvent.pointerMove(alca, { clientX: 900, pointerId: 1 });
    expect(noHtml()).toBe("");
    rtl.fireEvent.pointerDown(alca, { clientX: 300, pointerId: 1, button: 0 });
    rtl.fireEvent.pointerUp(alca, { clientX: 300, pointerId: 1 });
    expect(window.localStorage.getItem(CHAVE)).toBeNull();
    expect(noHtml()).toBe("");
  });
});

describe("a casca de verdade e o esqueleto leem o mesmo token (e)", () => {
  it("o <aside> traz a alça ligada a ele e a mesma largura do esqueleto", async () => {
    const state = buildSeed();
    const transporte: Transporte = {
      gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })) as unknown as Transporte["gravar"],
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    const ui: ReactElement = (
      <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: state, revisao: 1, ordens: ordensDeTodasAsColecoes(state) }} transporte={transporte}>
        <AppShell>{null}</AppShell>
      </StoreProvider>
    );
    renderEstatico(ui);
    const aside = await telaEstatica.findByRole("complementary", { name: "Navegação" });
    const alca = [...aside.querySelectorAll<HTMLElement>("[role='separator']")].find((el) => el.getAttribute("aria-label") === "Largura do menu");
    expect(alca).toBeDefined();
    expect(aside.id).not.toBe("");
    expect(alca?.getAttribute("aria-controls")).toBe(aside.id);
    expect(aside.style.width).toBe("var(--painel-nav-w)");

    const esqueleto = document.createElement("div");
    esqueleto.innerHTML = renderToStaticMarkup(<EsqueletoDaCasca />);
    const painelDoEsqueleto = esqueleto.querySelector<HTMLElement>("[style*='--painel-nav-w']");
    expect(painelDoEsqueleto).not.toBeNull();
    expect(painelDoEsqueleto?.style.width).toBe(aside.style.width);
  });
});
