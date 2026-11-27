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

describe("LeituraDoMarkdown — entrada hostil", () => {
  it("HTML bruto aparece como texto: nenhum script, img nem b no DOM", () => {
    const texto = "<script>alert(1)</script>\n<img src=x onerror=alert(1)>\n<b>x</b>";
    const { container } = render(<LeituraDoMarkdown texto={texto} />);
    expect(container.textContent).toContain("<script>alert(1)</script>");
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.textContent).toContain("<b>x</b>");
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("b")).toBeNull();
  });

  it.each([
    ["javascript:alert(1)"],
    ["JaVaScRiPt:alert(1)"],
    ["data:text/html;base64,PHNjcmlwdD4="],
    ["vbscript:msgbox(1)"],
    ["//evil.com"],
    ["/relativo"],
    ["&#106;avascript:alert(1)"],
    ["java\tscript:alert(1)"],
    ["http://a.com\" onmouseover=\"alert(1)"],
  ])("o esquema recusado %j nunca vira link perigoso", (url) => {
    const { container } = render(<LeituraDoMarkdown texto={`[x](${url})`} />);
    for (const a of Array.from(container.querySelectorAll("a"))) {
      expect(a.getAttribute("href")).toMatch(/^(https?:|mailto:|tel:)/);
      expect(a.hasAttribute("onmouseover")).toBe(false);
    }
    expect(container.querySelector("[onmouseover]")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("o esquema com aspas e onmouseover não vira atributo", () => {
    const { container } = render(<LeituraDoMarkdown texto={'[x](http://a.com" onmouseover="alert(1))'} />);
    expect(container.querySelector("[onmouseover]")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
  });

  it("mailto e tel viram link, com o href validado", () => {
    const { container } = render(<LeituraDoMarkdown texto="[e](mailto:a@b.com) [t](tel:+5511999999999)" />);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["mailto:a@b.com", "tel:+5511999999999"]);
  });

  it("imagem nunca carrega nada remoto: vira texto", () => {
    const { container } = render(<LeituraDoMarkdown texto="![x](https://a.com/i.png)" />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toBe("![x](https://a.com/i.png)");
  });

  it("ênfase malformada não lança e o código com sublinhado fica inteiro", () => {
    for (const texto of ["**_a_**", "**a**b**", "**sem fechar", "_sem fechar", "FORNECEDOR_NAO_RESOLVIDO"]) {
      const { container, unmount } = render(<LeituraDoMarkdown texto={texto} />);
      expect(container.textContent?.length).toBeGreaterThan(0);
      unmount();
    }
    const { container } = render(<LeituraDoMarkdown texto="FORNECEDOR_NAO_RESOLVIDO" />);
    expect(container.textContent).toBe("FORNECEDOR_NAO_RESOLVIDO");
    expect(container.querySelector("em")).toBeNull();
  });

  it("rótulo de 501 caracteres e URL de 2.001 caracteres ficam como texto", () => {
    const rotulo = `[${"a".repeat(501)}](https://a.com)`;
    const longa = `[x](https://a.com/${"u".repeat(2001 - "https://a.com/".length)})`;
    const comRotulo = render(<LeituraDoMarkdown texto={rotulo} />);
    expect(comRotulo.container.querySelector("a")).toBeNull();
    expect(comRotulo.container.textContent).toBe(rotulo);
    comRotulo.unmount();
    const comUrl = render(<LeituraDoMarkdown texto={longa} />);
    expect(comUrl.container.querySelector("a")).toBeNull();
    expect(comUrl.container.textContent).toBe(longa);
  });

  it("um [ novo descarta o anterior: o rótulo não atravessa [", () => {
    const { container } = render(<LeituraDoMarkdown texto="[a [b](https://a.com)" />);
    const a = container.querySelector("a");
    expect(a?.textContent).toBe("b");
    expect(container.textContent).toBe("[a b");
  });
});

describe("blocosDoMarkdown — tempo linear sobre 100.000 caracteres hostis", () => {
  // Teto de regressão de complexidade, não meta de desempenho: a regex ingênua de link levou 14.628 ms na medida da
  // pesquisa (Pitfall 7); o parser linear fica em poucos milissegundos.
  const TETO_EM_MS = 200;
  const TAMANHO = 100_000;
  const cheia = (unidade: string) => unidade.repeat(Math.ceil(TAMANHO / unidade.length)).slice(0, TAMANHO);

  it.each([
    ["só [", "["],
    ["[a]( repetido", "[a]("],
    ["só **", "**"],
    ["só _", "_"],
    ["\\n- repetido", "\n- "],
    ["\\n# repetido", "\n#"],
  ])("%s", (_nome, unidade) => {
    const entrada = cheia(unidade);
    expect(entrada.length).toBe(TAMANHO);
    const inicio = performance.now();
    expect(() => blocosDoMarkdown(entrada)).not.toThrow();
    expect(performance.now() - inicio).toBeLessThan(TETO_EM_MS);
  });
});
