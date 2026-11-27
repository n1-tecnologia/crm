// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { blocosDoMarkdown } from "./markdown";
import { LeituraDoMarkdown } from "./leitura-do-markdown";

afterEach(cleanup);

describe("blocosDoMarkdown — os blocos que o corpo do Documento tem", () => {
  it("títulos, parágrafo, lista e lista numerada, na ordem", () => {
    const blocos = blocosDoMarkdown("# Um\n## Dois\n### Três\ntexto\n\n- a\n- b\n\n1. x\n2. y");
    expect(blocos.map((b) => b.tipo)).toEqual(["titulo", "titulo", "titulo", "paragrafo", "lista", "lista"]);
    expect(blocos.filter((b) => b.tipo === "titulo").map((b) => (b.tipo === "titulo" ? b.nivel : 0))).toEqual([1, 2, 3]);
    const [, , , , naoOrdenada, ordenada] = blocos;
    expect(naoOrdenada).toMatchObject({ tipo: "lista", ordenada: false });
    expect(naoOrdenada?.tipo === "lista" && naoOrdenada.itens).toHaveLength(2);
    expect(ordenada).toMatchObject({ tipo: "lista", ordenada: true });
    expect(ordenada?.tipo === "lista" && ordenada.itens).toHaveLength(2);
  });

  it("`*` também é item de lista", () => {
    const [bloco] = blocosDoMarkdown("* a\n* b");
    expect(bloco).toMatchObject({ tipo: "lista", ordenada: false });
  });
});

describe("LeituraDoMarkdown — o que a pessoa vê", () => {
  it("um link seguro vira <a> com href validado, rel e target", () => {
    const { container } = render(<LeituraDoMarkdown texto="veja [site](https://exemplo.com) agora" />);
    const a = container.querySelector("a");
    expect(a).not.toBeNull();
    expect(a?.getAttribute("href")).toBe("https://exemplo.com/");
    expect(a?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(a?.getAttribute("target")).toBe("_blank");
    expect(a?.textContent).toBe("site");
  });

  it("um link perigoso não vira <a> e aparece inteiro como texto", () => {
    const { container } = render(<LeituraDoMarkdown texto="[x](javascript:alert(1))" />);
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toBe("[x](javascript:alert(1))");
  });

  it("títulos viram h2/h3/h4, listas ul/ol com li, dentro de .rico", () => {
    const { container } = render(<LeituraDoMarkdown texto={"# Um\n## Dois\n### Três\n\n- a\n- b\n\n1. x\n2. y"} />);
    const raiz = container.firstElementChild as HTMLElement;
    expect(raiz.classList.contains("rico")).toBe(true);
    expect(raiz.querySelector("h2")?.textContent).toBe("Um");
    expect(raiz.querySelector("h3")?.textContent).toBe("Dois");
    expect(raiz.querySelector("h4")?.textContent).toBe("Três");
    expect(raiz.querySelectorAll("ul > li")).toHaveLength(2);
    expect(raiz.querySelectorAll("ol > li")).toHaveLength(2);
  });

  it("negrito e itálico viram strong e em", () => {
    const { container } = render(<LeituraDoMarkdown texto="**forte** e _suave_" />);
    expect(container.querySelector("strong")?.textContent).toBe("forte");
    expect(container.querySelector("em")?.textContent).toBe("suave");
  });
});
