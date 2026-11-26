// @vitest-environment jsdom
/**
 * WP1, peça 3: `TextoTruncado` põe o `title` com o texto inteiro só quando o
 * texto corta de fato. O jsdom não tem layout: as medidas vêm de getters no
 * protótipo, e o ResizeObserver é um dublê que guarda o callback.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { estaCortado, TextoTruncado } from "./texto-truncado";

const MEDIDAS = ["scrollWidth", "clientWidth", "scrollHeight", "clientHeight"] as const;
type Medida = (typeof MEDIDAS)[number];

let medidas: Record<Medida, number>;

function dublarMedidas() {
  for (const nome of MEDIDAS) {
    Object.defineProperty(HTMLElement.prototype, nome, { configurable: true, get: () => medidas[nome] });
  }
}

function soltarMedidas() {
  for (const nome of MEDIDAS) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[nome];
}

class ObservadorDeTamanho {
  static instancias: ObservadorDeTamanho[] = [];
  desligado = false;
  constructor(readonly callback: () => void) {
    ObservadorDeTamanho.instancias.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    this.desligado = true;
  }
}

const TEXTO = "Implantar o programa de fidelidade na Alfa Comércio";

afterEach(() => {
  cleanup();
  soltarMedidas();
  vi.unstubAllGlobals();
});

describe("TextoTruncado", () => {
  it("TT1. no jsdom puro (tudo 0, sem ResizeObserver): sem title", () => {
    render(<TextoTruncado>{TEXTO}</TextoTruncado>);
    const texto = screen.getByText(TEXTO);
    expect(texto.hasAttribute("title")).toBe(false);
    expect(texto.classList.contains("texto-truncado")).toBe(true);
    expect(texto.tagName.toLowerCase()).toBe("span");
  });

  describe("com medidas", () => {
    beforeEach(() => {
      medidas = { scrollWidth: 300, clientWidth: 100, scrollHeight: 20, clientHeight: 20 };
      dublarMedidas();
      ObservadorDeTamanho.instancias = [];
      vi.stubGlobal("ResizeObserver", ObservadorDeTamanho);
    });

    it("TT2. corta (300 > 100): o title com o texto já depois do render", () => {
      render(<TextoTruncado>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).getAttribute("title")).toBe(TEXTO);
    });

    it("TT3. com titulo, o title é o titulo", () => {
      render(<TextoTruncado titulo={`${TEXTO} · arquivada`}>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).getAttribute("title")).toBe(`${TEXTO} · arquivada`);
    });

    it("TT4. passa a caber e o ResizeObserver avisa: o title some", () => {
      render(<TextoTruncado>{TEXTO}</TextoTruncado>);
      const texto = screen.getByText(TEXTO);
      expect(texto.getAttribute("title")).toBe(TEXTO);
      medidas = { ...medidas, clientWidth: 400 };
      act(() => {
        for (const ro of ObservadorDeTamanho.instancias) ro.callback();
      });
      expect(texto.hasAttribute("title")).toBe(false);
    });

    it("TT5. linhas={2}: data-linhas, --linhas no style, e o corte é pela altura, não pela largura", () => {
      medidas = { scrollWidth: 300, clientWidth: 100, scrollHeight: 40, clientHeight: 40 };
      const { unmount } = render(<TextoTruncado linhas={2}>{TEXTO}</TextoTruncado>);
      const texto = screen.getByText(TEXTO);
      expect(texto.getAttribute("data-linhas")).toBe("2");
      expect(texto.style.getPropertyValue("--linhas")).toBe("2");
      expect(texto.hasAttribute("title")).toBe(false);
      unmount();

      medidas = { scrollWidth: 100, clientWidth: 100, scrollHeight: 60, clientHeight: 40 };
      render(<TextoTruncado linhas={2}>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).getAttribute("title")).toBe(TEXTO);
    });

    it("TT6. desmontar desliga o ResizeObserver", () => {
      const { unmount } = render(<TextoTruncado>{TEXTO}</TextoTruncado>);
      expect(ObservadorDeTamanho.instancias).toHaveLength(1);
      unmount();
      expect(ObservadorDeTamanho.instancias.every((ro) => ro.desligado)).toBe(true);
    });
  });

  describe("o empate nos inteiros, desempatado em frações", () => {
    // O jsdom não tem `getBoundingClientRect` no Range: entra o dublê.
    let larguraDoTexto = 0;
    let larguraDaCaixa = 0;
    const caixa = (largura: number) => ({ x: 0, y: 0, top: 0, left: 0, bottom: 20, right: largura, width: largura, height: 20, toJSON: () => ({}) }) as DOMRect;

    beforeEach(() => {
      // Os inteiros empatam: 170 e 170.
      medidas = { scrollWidth: 170, clientWidth: 170, scrollHeight: 20, clientHeight: 20 };
      dublarMedidas();
      Object.defineProperty(Range.prototype, "getBoundingClientRect", { configurable: true, value: () => caixa(larguraDoTexto) });
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() => caixa(larguraDaCaixa));
    });

    afterEach(() => {
      delete (Range.prototype as unknown as Record<string, unknown>).getBoundingClientRect;
      vi.restoreAllMocks();
    });

    it("TT7. o texto passa da caixa por 0,05 px (as reticências aparecem): title; cabe por 0,09 px: sem title", () => {
      larguraDoTexto = 169.641;
      larguraDaCaixa = 169.591;
      const { unmount } = render(<TextoTruncado>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).getAttribute("title")).toBe(TEXTO);
      unmount();

      larguraDoTexto = 169.5;
      render(<TextoTruncado>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).hasAttribute("title")).toBe(false);
    });

    it("TT8. a caixa de conteúdo desconta o respiro: 181,591 com 6 px de cada lado é 169,591", () => {
      larguraDoTexto = 169.641;
      larguraDaCaixa = 181.591;
      const { unmount } = render(<TextoTruncado style={{ paddingLeft: "6px", paddingRight: "6px" }}>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).getAttribute("title")).toBe(TEXTO);
      unmount();

      larguraDoTexto = 169.5;
      render(<TextoTruncado style={{ paddingLeft: "6px", paddingRight: "6px" }}>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).hasAttribute("title")).toBe(false);
    });

    it("TT9. sem medida em frações (tudo 0) o empate é 'cabe'", () => {
      larguraDoTexto = 0;
      larguraDaCaixa = 0;
      render(<TextoTruncado>{TEXTO}</TextoTruncado>);
      expect(screen.getByText(TEXTO).hasAttribute("title")).toBe(false);
    });
  });
});

describe("estaCortado", () => {
  const no = (m: Partial<Record<Medida, number>>) => ({ scrollWidth: 0, clientWidth: 0, scrollHeight: 0, clientHeight: 0, ...m }) as unknown as HTMLElement;

  it("numa linha, mede a largura; em N linhas, a altura; sem tolerância", () => {
    expect(estaCortado(no({ scrollWidth: 101, clientWidth: 100 }), 1)).toBe(true);
    // O empate num nó sem medida em frações: cabe.
    expect(estaCortado(no({ scrollWidth: 100, clientWidth: 100 }), 1)).toBe(false);
    expect(estaCortado(no({ scrollWidth: 500, clientWidth: 100, scrollHeight: 40, clientHeight: 40 }), 2)).toBe(false);
    expect(estaCortado(no({ scrollHeight: 41, clientHeight: 40 }), 3)).toBe(true);
  });
});

/* ── Terceira passada · P3-5 ─────────────────────────────────────────────────────────────────────────────────── */

describe("o corte em N linhas que não deixa as linhas cortadas na rolagem (U-006, U-011)", () => {
  // O Chrome da auditoria: COM o `-webkit-line-clamp`, a altura do conteúdo é a da caixa (40 e 40); sem ele, o texto
  // inteiro tem 60. O dublê lê o `style` do próprio nó, como o navegador.
  const semCorte = (no: HTMLElement) => no.style.getPropertyValue("-webkit-line-clamp") === "none";
  let alturaDoTextoInteiro = 60;
  let alturaDaCaixa = 40;

  beforeEach(() => {
    alturaDoTextoInteiro = 60;
    alturaDaCaixa = 40;
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return semCorte(this) ? alturaDoTextoInteiro : alturaDaCaixa;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => alturaDaCaixa });
  });

  it("TT10. com as duas alturas iguais, mede de novo sem o corte: o texto passa da caixa, e o title aparece", () => {
    render(<TextoTruncado linhas={2}>{TEXTO}</TextoTruncado>);
    expect(screen.getByText(TEXTO).getAttribute("title")).toBe(TEXTO);
  });

  it("TT11. o style do nó volta como estava: sem o corte solto, com o --linhas", () => {
    render(<TextoTruncado linhas={3}>{TEXTO}</TextoTruncado>);
    const texto = screen.getByText(TEXTO);
    expect(texto.style.getPropertyValue("-webkit-line-clamp")).toBe("");
    expect(texto.style.getPropertyValue("--linhas")).toBe("3");
    // Um corte escrito no próprio style (com a prioridade) também volta como era.
    texto.style.setProperty("-webkit-line-clamp", "4", "important");
    estaCortado(texto, 4);
    expect(texto.style.getPropertyValue("-webkit-line-clamp")).toBe("4");
    expect(texto.style.getPropertyPriority("-webkit-line-clamp")).toBe("important");
  });

  it("TT12. o texto que cabe nas N linhas, medido sem o corte, continua sem title", () => {
    alturaDoTextoInteiro = 40;
    render(<TextoTruncado linhas={2}>{TEXTO}</TextoTruncado>);
    expect(screen.getByText(TEXTO).hasAttribute("title")).toBe(false);
  });

  it("TT13. sem medida (a caixa com 0 de altura, como no jsdom): cabe, e o style nem é tocado", () => {
    alturaDaCaixa = 0;
    render(<TextoTruncado linhas={2}>{TEXTO}</TextoTruncado>);
    const texto = screen.getByText(TEXTO);
    expect(texto.hasAttribute("title")).toBe(false);
    expect(texto.getAttribute("style")).not.toContain("line-clamp");
  });
});

describe("a quebra do texto em N linhas (r2-trabalho-2-1-01)", () => {
  /** O corpo da regra `.texto-truncado[data-linhas]` de `estilos/tipografia.css`, sem os comentários. */
  function regraDasLinhas(): string {
    const css = readFileSync(join(import.meta.dirname, "..", "estilos", "tipografia.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const inicio = css.indexOf(".texto-truncado[data-linhas]");
    expect(inicio).toBeGreaterThan(-1);
    return css.slice(css.indexOf("{", inicio) + 1, css.indexOf("}", inicio));
  }

  it("TT14. só parte a palavra que não cabe sozinha (break-word) e hifeniza em pt-BR; nunca parte em qualquer letra", () => {
    const corpo = regraDasLinhas();
    expect(corpo).toMatch(/overflow-wrap:\s*break-word\s*;/);
    expect(corpo).toMatch(/(^|[\s;])hyphens:\s*auto\s*;/);
    expect(corpo).not.toMatch(/anywhere/);
  });
});
