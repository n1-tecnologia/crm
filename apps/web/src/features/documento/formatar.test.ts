import { describe, expect, it } from "vitest";
import { aplicarFormato } from "./formatar";
import { blocosDoMarkdown } from "./markdown";

describe("aplicarFormato — negrito e itálico", () => {
  it("negrito cerca a seleção e a seleção anda junto", () => {
    expect(aplicarFormato("abc", 0, 3, "negrito")).toEqual({ texto: "**abc**", inicio: 2, fim: 5 });
  });

  it("negrito sem seleção abre e fecha em volta do cursor", () => {
    expect(aplicarFormato("abc", 1, 1, "negrito")).toEqual({ texto: "a****bc", inicio: 3, fim: 3 });
  });

  it("itálico faz o mesmo com _", () => {
    expect(aplicarFormato("abc", 0, 3, "italico")).toEqual({ texto: "_abc_", inicio: 1, fim: 4 });
    expect(aplicarFormato("abc", 1, 1, "italico")).toEqual({ texto: "a__bc", inicio: 2, fim: 2 });
  });
});

describe("aplicarFormato — título", () => {
  it("põe # no começo da linha do cursor", () => {
    expect(aplicarFormato("abc", 1, 1, "titulo")).toEqual({ texto: "# abc", inicio: 3, fim: 3 });
    expect(aplicarFormato("um\ndois", 5, 5, "titulo")).toEqual({ texto: "um\n# dois", inicio: 7, fim: 7 });
  });

  it("tira o # quando a linha já começa por ele", () => {
    expect(aplicarFormato("# abc", 3, 3, "titulo")).toEqual({ texto: "abc", inicio: 1, fim: 1 });
  });

  it("o cursor dentro do prefixo cai no começo da linha ao tirar", () => {
    expect(aplicarFormato("# abc", 1, 1, "titulo")).toEqual({ texto: "abc", inicio: 0, fim: 0 });
  });

  it("a seleção anda junto", () => {
    expect(aplicarFormato("abc", 0, 3, "titulo")).toEqual({ texto: "# abc", inicio: 2, fim: 5 });
  });
});

describe("aplicarFormato — listas", () => {
  it("lista põe - em cada linha tocada pela seleção", () => {
    expect(aplicarFormato("a\nb\nc", 0, 3, "lista")).toEqual({ texto: "- a\n- b\nc", inicio: 2, fim: 7 });
  });

  it("lista tira quando todas as linhas já têm", () => {
    expect(aplicarFormato("- a\n- b", 0, 7, "lista")).toEqual({ texto: "a\nb", inicio: 0, fim: 3 });
  });

  it("lista não duplica o marcador de quem já tem", () => {
    expect(aplicarFormato("- a\nb", 0, 5, "lista").texto).toBe("- a\n- b");
  });

  it("uma seleção que termina logo depois da quebra não toca a linha de baixo", () => {
    expect(aplicarFormato("a\nb", 0, 2, "lista").texto).toBe("- a\nb");
  });

  it("lista numerada põe 1. 2. ... e tira quando todas já têm", () => {
    const posta = aplicarFormato("a\nb\nc", 0, 5, "listaNumerada");
    expect(posta.texto).toBe("1. a\n2. b\n3. c");
    const tirada = aplicarFormato(posta.texto, 0, posta.texto.length, "listaNumerada");
    expect(tirada.texto).toBe("a\nb\nc");
  });
});

describe("aplicarFormato — link", () => {
  it("com seleção, o endereço fica selecionado", () => {
    const r = aplicarFormato("abc", 0, 3, "link");
    expect(r.texto).toBe("[abc](https://)");
    expect(r.texto.slice(r.inicio, r.fim)).toBe("https://");
  });

  it("sem seleção, insere [texto](https://) com texto selecionado", () => {
    const r = aplicarFormato("ab", 1, 1, "link");
    expect(r.texto).toBe("a[texto](https://)b");
    expect(r.texto.slice(r.inicio, r.fim)).toBe("texto");
  });
});

describe("aplicarFormato — o que escreve é o que a leitura entende", () => {
  it("título, lista, lista numerada e link voltam como o bloco esperado", () => {
    expect(blocosDoMarkdown(aplicarFormato("abc", 0, 3, "titulo").texto)[0]).toMatchObject({ tipo: "titulo", nivel: 1 });
    expect(blocosDoMarkdown(aplicarFormato("a\nb", 0, 3, "lista").texto)[0]).toMatchObject({ tipo: "lista", ordenada: false });
    expect(blocosDoMarkdown(aplicarFormato("a\nb", 0, 3, "listaNumerada").texto)[0]).toMatchObject({ tipo: "lista", ordenada: true });
    const link = aplicarFormato("abc", 0, 3, "link").texto.replace("https://", "https://exemplo.com");
    const [bloco] = blocosDoMarkdown(link);
    expect(bloco?.tipo === "paragrafo" && bloco.linhas[0]?.[0]).toMatchObject({ tipo: "link", texto: "abc", href: "https://exemplo.com/" });
  });

  it("o negrito e o itálico voltam como negrito e itálico", () => {
    const [b] = blocosDoMarkdown(aplicarFormato("abc", 0, 3, "negrito").texto);
    expect(b?.tipo === "paragrafo" && b.linhas[0]).toEqual([{ tipo: "negrito", texto: "abc" }]);
    const [i] = blocosDoMarkdown(aplicarFormato("abc", 0, 3, "italico").texto);
    expect(i?.tipo === "paragrafo" && i.linhas[0]).toEqual([{ tipo: "italico", texto: "abc" }]);
  });
});
