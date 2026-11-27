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

// O layout raiz importa `next/font/google` e o CSS global: os dois ficam de fora do teste (caso f).
vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-sans" }),
  JetBrains_Mono: () => ({ variable: "--font-mono" }),
}));
vi.mock("@/app/globals.css", () => ({}));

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

describe("teclado e duplo clique (b)", () => {
  async function montarAlca() {
    const c = await carregar();
    c.rtl.render(
      <aside id="painel-teste">
        <c.AlcaDoPainel controla="painel-teste" />
      </aside>,
    );
    return { ...c, alca: c.rtl.screen.getByRole("separator", { name: "Largura do menu" }) };
  }

  it("a alça entra na ordem do Tab", async () => {
    const { alca } = await montarAlca();
    expect(alca.getAttribute("tabindex")).toBe("0");
  });

  it("setas somam e subtraem 16, End vai ao máximo, Home ao mínimo, e gravam", async () => {
    const { rtl, alca } = await montarAlca();
    rtl.fireEvent.keyDown(alca, { key: "ArrowRight" });
    expect(noHtml()).toBe("248px");
    expect(alca.getAttribute("aria-valuenow")).toBe("248");
    expect(window.localStorage.getItem(CHAVE)).toBe("248");
    rtl.fireEvent.keyDown(alca, { key: "ArrowLeft" });
    rtl.fireEvent.keyDown(alca, { key: "ArrowLeft" });
    expect(noHtml()).toBe("216px");
    rtl.fireEvent.keyDown(alca, { key: "End" });
    expect(noHtml()).toBe("480px");
    expect(alca.getAttribute("aria-valuenow")).toBe("480");
    rtl.fireEvent.keyDown(alca, { key: "Home" });
    expect(noHtml()).toBe("192px");
    expect(window.localStorage.getItem(CHAVE)).toBe("192");
  });

  it("outra tecla passa sem mudar nada", async () => {
    const { rtl, alca } = await montarAlca();
    const livre = rtl.fireEvent.keyDown(alca, { key: "a" });
    expect(livre).toBe(true);
    expect(noHtml()).toBe("");
    expect(window.localStorage.getItem(CHAVE)).toBeNull();
  });

  it("duplo clique volta ao padrão do token: tira a propriedade, apaga a chave e devolve a largura medida", async () => {
    const { rtl, alca } = await montarAlca();
    rtl.fireEvent.keyDown(alca, { key: "End" });
    expect(noHtml()).toBe("480px");
    rtl.fireEvent.doubleClick(alca);
    expect(noHtml()).toBe("");
    expect(window.localStorage.getItem(CHAVE)).toBeNull();
    expect(alca.getAttribute("aria-valuenow")).toBe("232");
  });
});

describe("a largura guardada antes da primeira pintura (c)", () => {
  function executarOScript(texto: string) {
    new Function(texto)();
  }

  it("reabrir: o script deixa o <html> em 320px antes de qualquer render e a alça mostra 320", async () => {
    window.localStorage.setItem(CHAVE, "320");
    const { rtl, modulo, AlcaDoPainel } = await carregar();
    expect(noHtml()).toBe("");
    executarOScript(modulo.SCRIPT_DA_LARGURA_DO_PAINEL);
    expect(noHtml()).toBe("320px");
    rtl.render(
      <aside id="painel-teste">
        <AlcaDoPainel controla="painel-teste" />
      </aside>,
    );
    expect(rtl.screen.getByRole("separator", { name: "Largura do menu" }).getAttribute("aria-valuenow")).toBe("320");
  });

  it("Strict Mode: com o <html> limpo, montar a alça reaplica a largura guardada", async () => {
    window.localStorage.setItem(CHAVE, "320");
    const { rtl, AlcaDoPainel } = await carregar();
    expect(noHtml()).toBe("");
    rtl.render(
      <aside id="painel-teste">
        <AlcaDoPainel controla="painel-teste" />
      </aside>,
    );
    expect(noHtml()).toBe("320px");
  });

  it("paridade: o script lê igual a larguraGuardadaDe, inclusive para lixo", async () => {
    const { modulo } = await carregar();
    const casos: ReadonlyArray<[string | null, string]> = [
      ["320", "320px"],
      ["9999", "480px"],
      ["10", "192px"],
      ["300.7", "300px"],
      ["320px", "320px"],
      ["abc", ""],
      ["", ""],
      [null, ""],
    ];
    for (const [guardado, esperado] of casos) {
      document.documentElement.style.removeProperty(PROPRIEDADE);
      window.localStorage.clear();
      if (guardado !== null) window.localStorage.setItem(CHAVE, guardado);
      executarOScript(modulo.SCRIPT_DA_LARGURA_DO_PAINEL);
      const lido = modulo.larguraGuardadaDe(guardado);
      expect(noHtml(), `script para ${JSON.stringify(guardado)}`).toBe(esperado);
      expect(lido === null ? "" : `${lido}px`, `larguraGuardadaDe para ${JSON.stringify(guardado)}`).toBe(esperado);
    }
  });
});

describe("com o localStorage lançando (d)", () => {
  it("o script não lança, a alça monta e responde nesta sessão", async () => {
    const lancar = () => {
      throw new Error("armazenamento bloqueado");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(lancar);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(lancar);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(lancar);
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const { rtl, modulo, AlcaDoPainel } = await carregar();
    expect(() => new Function(modulo.SCRIPT_DA_LARGURA_DO_PAINEL)()).not.toThrow();
    rtl.render(
      <aside id="painel-teste">
        <AlcaDoPainel controla="painel-teste" />
      </aside>,
    );
    const alca = rtl.screen.getByRole("separator", { name: "Largura do menu" });
    expect(() => rtl.fireEvent.keyDown(alca, { key: "ArrowRight" })).not.toThrow();
    expect(noHtml()).toBe("248px");
    expect(alca.getAttribute("aria-valuenow")).toBe("248");
    expect(aviso).toHaveBeenCalled();
  });
});

describe("o layout raiz traz o script no <head> (f)", () => {
  it("há um <script> no <head> cujo texto é exatamente a constante, e o <html> aceita a diferença na hidratação", async () => {
    vi.resetModules();
    const { default: RootLayout } = await import("@/app/layout");
    const { SCRIPT_DA_LARGURA_DO_PAINEL } = await import("./largura-do-painel");
    const html = renderToStaticMarkup(
      <RootLayout>
        <p>corpo</p>
      </RootLayout>,
    );
    const documento = new DOMParser().parseFromString(html, "text/html");
    const scripts = [...documento.head.querySelectorAll("script")];
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.textContent).toBe(SCRIPT_DA_LARGURA_DO_PAINEL);
    expect(documento.body.textContent).toContain("corpo");
  });
});
