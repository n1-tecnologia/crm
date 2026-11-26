// @vitest-environment jsdom
/**
 * Terceira passada · P3-2 (U-034, só o indicador de rolagem) — a faixa de cima da `RolagemNoTopo` com um indicador à
 * vista quando o conteúdo transborda: o trilho e o polegar por token, desenhados pela própria RolagemNoTopo.
 *
 * A r2 mediu a barra da faixa em 0 porque o harness lança o Chrome pelo Playwright em headless, e o Playwright passa
 * `--hide-scrollbars`: com essa flag o Chrome não cria barra nenhuma, nem a nativa nem a do `::-webkit-scrollbar`. No
 * Chrome do Windows sem a flag, a faixa mostrava a barra nativa fina, de 10 px, que não é de sobreposição. O indicador
 * desenhado não depende da barra do navegador. O jsdom não desenha nada: aqui se provam o contrato da faixa (que não
 * muda), o polegar que segue o corpo, e as regras e os tokens de verdade, lidos dos arquivos. A medida num Chrome de
 * verdade, com e sem `--hide-scrollbars`, está no CONTEXT.md (Terceira passada · P3-2).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { RolagemNoTopo } from "./tela";

const ler = (arquivo: string) => readFileSync(join(import.meta.dirname, "..", "estilos", arquivo), "utf8");
const semComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, " "));

/** Cada regra com o seletor, as declarações e a cadeia de blocos em volta (`@layer …`, `@supports …`). */
interface Regra {
  readonly seletor: string;
  readonly corpo: string;
  readonly dentroDe: readonly string[];
}
function regras(css: string): Regra[] {
  const texto = semComentarios(css);
  const pilha: { seletor: string; inicio: number }[] = [];
  const saida: Regra[] = [];
  let inicioDoSeletor = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "{") {
      pilha.push({ seletor: texto.slice(inicioDoSeletor, i).replace(/\s+/g, " ").trim(), inicio: i + 1 });
      inicioDoSeletor = i + 1;
    } else if (c === "}") {
      const aberta = pilha.pop();
      if (aberta) saida.push({ seletor: aberta.seletor, corpo: texto.slice(aberta.inicio, i), dentroDe: pilha.map((p) => p.seletor) });
      inicioDoSeletor = i + 1;
    } else if (c === ";") {
      inicioDoSeletor = i + 1;
    }
  }
  return saida;
}
function declaracoes(corpo: string): Map<string, string> {
  const saida = new Map<string, string>();
  for (const parte of corpo.split(";")) {
    const i = parte.indexOf(":");
    if (i < 0) continue;
    saida.set(parte.slice(0, i).trim(), parte.slice(i + 1).trim().replace(/\s+/g, " "));
  }
  return saida;
}

const FAIXA = ".rolagem-no-topo > .rolagem-no-topo-barra";
const INDICADOR = ".rolagem-no-topo > .rolagem-no-topo-indicador";
const POLEGAR = ".rolagem-no-topo-indicador > .rolagem-no-topo-polegar";

/** O Quadro da r2: 1.923 px de colunas em 1.054 px. */
const COLUNAS = 1923;
const VISIVEL = 1054;

/** As medidas de layout que o jsdom não tem (todas 0), dubladas no protótipo e mudáveis no meio do caso. */
const medidas = { scrollWidth: COLUNAS, clientWidth: VISIVEL };
function dublarMedidas(): () => void {
  const originais = (["scrollWidth", "clientWidth"] as const).map((nome) => [nome, Object.getOwnPropertyDescriptor(HTMLElement.prototype, nome)] as const);
  for (const [nome] of originais) Object.defineProperty(HTMLElement.prototype, nome, { configurable: true, get: () => medidas[nome] });
  return () => {
    for (const [nome, original] of originais) {
      if (original) Object.defineProperty(HTMLElement.prototype, nome, original);
      else Reflect.deleteProperty(HTMLElement.prototype, nome);
    }
  };
}

/** Um ResizeObserver de mentira: guarda quem avisar, e o caso avisa à mão. */
class ObservadorDeTamanho {
  static instancias: ObservadorDeTamanho[] = [];
  constructor(readonly avisar: () => void) {
    ObservadorDeTamanho.instancias.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

function montar() {
  const { container } = render(
    <RolagemNoTopo>
      <div style={{ width: COLUNAS }}>colunas</div>
    </RolagemNoTopo>,
  );
  const no = (seletor: string) => {
    const achado = container.querySelector<HTMLElement>(seletor);
    if (!achado) throw new Error(`sem ${seletor}`);
    return achado;
  };
  return {
    faixa: no(".rolagem-no-topo-barra"),
    indicador: no(".rolagem-no-topo-indicador"),
    polegar: no(".rolagem-no-topo-polegar"),
    corpo: no(".rolagem-no-topo-corpo"),
  };
}

const porcento = (valor: string) => Number.parseFloat(valor);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a faixa de cima da RolagemNoTopo (U-034)", () => {
  describe("com o Quadro da r2 transbordando", () => {
    let soltar: () => void = () => undefined;
    beforeEach(() => {
      medidas.scrollWidth = COLUNAS;
      medidas.clientWidth = VISIVEL;
      soltar = dublarMedidas();
    });
    afterEach(() => soltar());

    it("o contrato da faixa não muda: à vista, fora da leitura e do Tab, filha direta do invólucro, e o corpo com a barra dele", () => {
      const { faixa, corpo } = montar();
      expect(faixa.hidden).toBe(false);
      expect(faixa.getAttribute("aria-hidden")).toBe("true");
      expect(faixa.tabIndex).toBe(-1);
      expect(faixa.parentElement?.classList.contains("rolagem-no-topo")).toBe(true);
      // O corpo continua com a barra dele (sem `sem-barra`).
      expect(corpo.classList.contains("sem-barra")).toBe(false);
    });

    it("o indicador desenhado aparece junto, fora da leitura e sem nada focável, logo ANTES da faixa (ela pinta por cima e recebe o ponteiro)", () => {
      const { faixa, indicador, polegar } = montar();
      expect(indicador.hidden).toBe(false);
      expect(indicador.getAttribute("aria-hidden")).toBe("true");
      expect(indicador.nextElementSibling).toBe(faixa);
      expect(polegar.parentElement).toBe(indicador);
      expect(indicador.querySelector("[tabindex], a, button")).toBeNull();
      expect(indicador.textContent).toBe("");
    });

    it("o polegar tem o tamanho da fração à vista e começa no deslocamento do corpo", () => {
      const { polegar } = montar();
      expect(porcento(polegar.style.width)).toBeCloseTo((VISIVEL / COLUNAS) * 100, 6);
      expect(porcento(polegar.style.marginLeft)).toBe(0);
    });

    it("o polegar segue o corpo, rolado por ele ou pela faixa, e a faixa e o corpo continuam juntos", () => {
      const { faixa, corpo, polegar } = montar();
      // O corpo rolado até o fim: o polegar encosta na direita (o começo mais o tamanho dão 100%).
      corpo.scrollLeft = COLUNAS - VISIVEL;
      fireEvent.scroll(corpo);
      expect(faixa.scrollLeft).toBe(COLUNAS - VISIVEL);
      expect(porcento(polegar.style.marginLeft) + porcento(polegar.style.width)).toBeCloseTo(100, 6);
      // A faixa arrastada de volta: o corpo vem junto, e o polegar com ele.
      faixa.scrollLeft = 400;
      fireEvent.scroll(faixa);
      expect(corpo.scrollLeft).toBe(400);
      expect(porcento(polegar.style.marginLeft)).toBeCloseTo((400 / COLUNAS) * 100, 6);
    });

    it("o conteúdo que muda de largura (o ResizeObserver avisa) muda o tamanho do polegar, e o que passa a caber esconde os dois", () => {
      ObservadorDeTamanho.instancias = [];
      vi.stubGlobal("ResizeObserver", ObservadorDeTamanho);
      const { faixa, indicador, polegar } = montar();
      medidas.scrollWidth = 3000;
      act(() => {
        for (const observador of ObservadorDeTamanho.instancias) observador.avisar();
      });
      expect(porcento(polegar.style.width)).toBeCloseTo((VISIVEL / 3000) * 100, 6);
      medidas.scrollWidth = VISIVEL;
      act(() => {
        for (const observador of ObservadorDeTamanho.instancias) observador.avisar();
      });
      expect(faixa.hidden).toBe(true);
      expect(indicador.hidden).toBe(true);
    });
  });

  it("sem transbordar (o jsdom mede tudo 0), a faixa e o indicador ficam escondidos: nada acima do quadro", () => {
    const { container } = render(
      <RolagemNoTopo>
        <div>cabe</div>
      </RolagemNoTopo>,
    );
    expect(container.querySelector<HTMLElement>(".rolagem-no-topo-barra")?.hidden).toBe(true);
    expect(container.querySelector<HTMLElement>(".rolagem-no-topo-indicador")?.hidden).toBe(true);
  });
});

describe("o CSS do indicador e da faixa (U-034)", () => {
  const componentes = regras(ler("componentes.css"));
  const controles = regras(ler("controles.css"));
  const daFaixa = componentes.filter((r) => r.seletor.startsWith(".rolagem-no-topo >") || r.seletor.startsWith(".rolagem-no-topo-indicador"));
  const regra = (seletor: string, dentroDe: readonly string[] = []) => {
    const achada = daFaixa.find((r) => r.seletor === seletor && r.dentroDe.join("|") === dentroDe.join("|"));
    if (!achada) throw new Error(`sem a regra ${seletor}`);
    return declaracoes(achada.corpo);
  };

  it("a regra de base segue em controles.css, fora de camada, com o `thin` da barra nativa fina", () => {
    const base = controles.find((r) => r.seletor === ".rolagem-no-topo-barra");
    expect(base?.dentroDe).toEqual([]);
    expect(declaracoes(base?.corpo ?? "").get("scrollbar-width")).toBe("thin");
  });

  it("o indicador desenha o trilho na altura da faixa, leva a faixa para cima dele e não recebe o ponteiro", () => {
    const indicador = regra(INDICADOR);
    expect(indicador.get("height")).toBe("var(--rolagem-faixa-h)");
    expect(indicador.get("margin-bottom")).toBe("calc(-1 * var(--rolagem-faixa-h))");
    expect(indicador.get("background")).toBe("var(--rolagem-trilho)");
    expect(indicador.get("border-radius")).toBe("var(--r-pilula)");
    expect(indicador.get("pointer-events")).toBe("none");
  });

  it("o polegar desenhado é o token, com a ponta redonda, na altura do trilho", () => {
    const polegar = regra(POLEGAR);
    expect(polegar.get("background")).toBe("var(--rolagem-polegar)");
    expect(polegar.get("height")).toBe("100%");
    expect(polegar.get("border-radius")).toBe("var(--r-pilula)");
  });

  it("onde o navegador desenha a barra da faixa, ela tem a altura e o polegar do indicador, sem trilho próprio (o do indicador aparece por baixo)", () => {
    const faixa = regra(FAIXA);
    // `auto`, e não o `thin` da base: com o `thin`, o Chrome usa a barra nativa e larga o `::-webkit-scrollbar`.
    expect(faixa.get("scrollbar-width")).toBe("auto");
    expect(faixa.get("height")).toBe("var(--rolagem-faixa-h)");
    // Um fundo na faixa somaria outra camada da cor translúcida do trilho por cima da do indicador.
    expect(faixa.has("background")).toBe(false);
    expect(regra(`${FAIXA}::-webkit-scrollbar`).get("height")).toBe("var(--rolagem-faixa-h)");
    expect(regra(`${FAIXA}::-webkit-scrollbar-thumb`).get("background")).toBe("var(--rolagem-polegar)");
    expect(regra(`${FAIXA}::-webkit-scrollbar-thumb:hover`).get("background")).toBe("var(--rolagem-polegar-hover)");
    // O Firefox, sem `::-webkit-scrollbar`: o mesmo polegar e o trilho transparente.
    const firefox = regra(FAIXA, ["@supports not selector(::-webkit-scrollbar)"]);
    expect(firefox.get("scrollbar-width")).toBe("thin");
    expect(firefox.get("scrollbar-color")).toBe("var(--rolagem-polegar) transparent");
    // E o trilho da barra desenhada é transparente para toda barra (tokens.css).
    const doSistema = regras(ler("tokens.css")).find((r) => r.seletor === "::-webkit-scrollbar-track" && r.dentroDe.length === 0);
    expect(declaracoes(doSistema?.corpo ?? "").get("background")).toBe("transparent");
  });

  it("nenhuma regra do indicador e da faixa mora numa camada, e nenhuma mexe em transform (Lei 2), em overflow nem em posição", () => {
    expect(daFaixa.length).toBeGreaterThanOrEqual(7);
    for (const r of daFaixa) {
      expect(r.dentroDe.some((bloco) => bloco.startsWith("@layer")), r.seletor).toBe(false);
      const chaves = [...declaracoes(r.corpo).keys()];
      expect(chaves.includes("transform"), r.seletor).toBe(false);
      expect(chaves.some((chave) => chave.startsWith("overflow")), r.seletor).toBe(false);
      // Sem posição: o indicador e o polegar pintam na ordem da árvore, por baixo da faixa que vem depois.
      expect(chaves.includes("position"), r.seletor).toBe(false);
    }
  });
});

describe("os tokens do indicador (U-034)", () => {
  /** Os tokens de `:root` fora dos `@media`, com o último valor de cada um (como no navegador). */
  function tokensDaRaiz(): Map<string, string> {
    let css = semComentarios(ler("tokens.css"));
    for (;;) {
      const inicio = css.indexOf("@media");
      if (inicio < 0) break;
      let profundidade = 0;
      let j = css.indexOf("{", inicio);
      for (; j < css.length; j++) {
        if (css[j] === "{") profundidade += 1;
        else if (css[j] === "}" && --profundidade === 0) break;
      }
      css = css.slice(0, inicio) + css.slice(j + 1);
    }
    const saida = new Map<string, string>();
    for (const m of css.matchAll(/(--[\w-]+):\s*([^;]+);/g)) if (m[1] && m[2]) saida.set(m[1], m[2].trim());
    return saida;
  }
  const tokens = tokensDaRaiz();
  const resolver = (nome: string, profundidade = 0): string => {
    const valor = tokens.get(nome) ?? "";
    const apelido = /^var\((--[\w-]+)\)$/.exec(valor);
    return apelido?.[1] && profundidade < 8 ? resolver(apelido[1], profundidade + 1) : valor;
  };
  /** [r, g, b, alfa] de um hex (#rrggbb) ou de um `rgb(r g b / a)`. */
  const cor = (valor: string): [number, number, number, number] => {
    const hex = /^#([0-9a-f]{6})$/i.exec(valor);
    if (hex?.[1]) return [0, 2, 4].map((i) => Number.parseInt(hex[1]!.slice(i, i + 2), 16)).concat(1) as [number, number, number, number];
    const rgb = /^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/.exec(valor);
    if (!rgb) throw new Error(`cor que o teste não lê: ${valor}`);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), rgb[4] === undefined ? 1 : Number(rgb[4])];
  };
  const sobre = (de: [number, number, number, number], fundo: [number, number, number, number]): [number, number, number, number] => [
    fundo[0] + (de[0] - fundo[0]) * de[3],
    fundo[1] + (de[1] - fundo[1]) * de[3],
    fundo[2] + (de[2] - fundo[2]) * de[3],
    1,
  ];
  const luminancia = ([r, g, b]: [number, number, number, number]) =>
    [r, g, b]
      .map((canal) => canal / 255)
      .map((s) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4))
      .reduce((soma, canal, i) => soma + canal * [0.2126, 0.7152, 0.0722][i]!, 0);
  const contraste = (a: [number, number, number, number], b: [number, number, number, number]) => {
    const [alta, baixa] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
    return (alta! + 0.05) / (baixa! + 0.05);
  };

  it("a altura é a da barra nativa fina que a faixa mostrava (10 px), não a do sistema (8 px), e as cores apontam para a rampa", () => {
    expect(tokens.get("--rolagem-faixa-h")).toBe("0.625rem");
    expect(tokens.get("--barra-rolagem-w")).toBe("0.5rem");
    for (const nome of ["--rolagem-trilho", "--rolagem-polegar", "--rolagem-polegar-hover"]) expect(tokens.get(nome), nome).toMatch(/^var\(--[\w-]+\)$/);
  });

  it("o polegar passa de 3:1 contra o trilho sobre a página (e o do hover, mais ainda)", () => {
    const pagina = cor(resolver("--page"));
    const trilho = sobre(cor(resolver("--rolagem-trilho")), pagina);
    const polegar = cor(resolver("--rolagem-polegar"));
    const hover = cor(resolver("--rolagem-polegar-hover"));
    expect(contraste(polegar, trilho)).toBeGreaterThanOrEqual(3);
    expect(contraste(hover, trilho)).toBeGreaterThan(contraste(polegar, trilho));
    // O polegar de antes (`--linha`, o do `::-webkit-scrollbar` do sistema) não chegava perto disso.
    expect(contraste(sobre(cor(resolver("--linha")), trilho), trilho)).toBeLessThan(1.5);
  });
});
