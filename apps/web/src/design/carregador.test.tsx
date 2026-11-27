// @vitest-environment jsdom
/**
 * O carregador é só o monograma da marca: sem aro, sem ícones trocando e sem
 * texto à vista. O rótulo continua no `role=status` para o leitor de tela.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Carregador } from "./carregador";
import { MONOGRAMA } from "./marca";

afterEach(cleanup);

const css = readFileSync(join(import.meta.dirname, "..", "estilos", "componentes.css"), "utf8");

describe("Carregador: o monograma discreto", () => {
  it("desenha o monograma da marca e nada mais à vista", () => {
    const { container } = render(<Carregador />);
    const status = screen.getByRole("status");
    const svg = status.querySelector("svg.carregador-marca");
    expect(svg).not.toBeNull();
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect([...(svg?.querySelectorAll("path") ?? [])].map((p) => p.getAttribute("d"))).toEqual([...MONOGRAMA]);
    // Um SVG só: os ícones que se revezavam e o aro saíram.
    expect(container.querySelectorAll("svg")).toHaveLength(1);
    expect(container.querySelector(".carregador-aro, .carregador-icone")).toBeNull();
  });

  it("o rótulo fica só para o leitor de tela", () => {
    render(<Carregador rotulo="Carregando a tela…" />);
    const rotulo = screen.getByText("Carregando a tela…");
    expect(rotulo.className).toContain("sr-only");
    expect(screen.getByRole("status").textContent).toBe("Carregando a tela…");
  });

  it("tardio espera a carência antes de aparecer", () => {
    render(<Carregador tardio />);
    expect(screen.getByRole("status").getAttribute("data-tardio")).toBe("true");
  });

  it("o CSS cobre a área da tela no cinza da página e deixa a marca inteira, sem transparência", () => {
    const caixa = css.match(/\.carregador \{([^}]*)\}/)?.[1] ?? "";
    expect(caixa).toContain("background: var(--page)");
    expect(caixa).toContain("z-index: var(--z-carregador)");
    expect(caixa).not.toContain("pointer-events: none");
    const marca = css.match(/\.carregador-marca \{([^}]*)\}/)?.[1] ?? "";
    expect(marca).toContain("color: var(--acento)");
    expect(marca).toContain("animation: carregador-respira");
    expect(marca).not.toContain("opacity");
    const respira = css.match(/@keyframes carregador-respira \{([\s\S]*?)\n  \}/)?.[1] ?? "";
    expect(respira).toContain("scale(");
    expect(respira).not.toContain("opacity");
    expect(css).toMatch(/:root\[data-movimento="minimo"\] \.carregador-marca \{\s*animation: none;/);
    expect(css).not.toContain("ciclo-icone");
  });
});
