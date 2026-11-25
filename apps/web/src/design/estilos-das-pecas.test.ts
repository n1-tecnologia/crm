/**
 * WP1, peças 2 a 8: o CSS e os tokens das peças novas, lidos dos arquivos de
 * verdade: o ⋯ sem lift (A1), a Dica, o link com cara de botão, o botão de
 * ícone pequeno, os tokens novos, a coluna do quadro e o texto que corta.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ler = (...partes: string[]) => readFileSync(join(import.meta.dirname, ...partes), "utf8");

const semComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, " "));

interface Regra {
  readonly seletor: string;
  readonly corpo: string;
  readonly profundidade: number;
  readonly posicao: number;
}

function regras(css: string): Regra[] {
  const texto = semComentarios(css);
  const pilha: { seletor: string; inicio: number }[] = [];
  const saida: Regra[] = [];
  let inicioDoSeletor = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "{") {
      pilha.push({ seletor: texto.slice(inicioDoSeletor, i).trim(), inicio: i + 1 });
      inicioDoSeletor = i + 1;
    } else if (c === "}") {
      const aberta = pilha.pop();
      if (aberta) saida.push({ seletor: aberta.seletor, corpo: texto.slice(aberta.inicio, i), profundidade: pilha.length, posicao: aberta.inicio });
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

const fonteDosControles = ler("..", "estilos", "controles.css");
const controles = regras(fonteDosControles);
const tipografia = regras(ler("..", "estilos", "tipografia.css"));
const tokens = ler("..", "estilos", "tokens.css");
const tokensDaRaiz = tokens.slice(0, tokens.indexOf("@media"));

const regra = (lista: readonly Regra[], seletor: string) => lista.find((r) => r.seletor === seletor);
const valorNaRaiz = (nome: string) => new RegExp(`${nome}:\\s*([^;]+);`).exec(tokensDaRaiz)?.[1]?.trim();

describe("o ⋯ padrão e os botões de ícone", () => {
  it("E1. o hover do .btn-icone-nu tem a especificidade do .btn-icone e tira o lift e a sombra (A1)", () => {
    const hover = regra(controles, '.btn-icone-nu:hover:not(:disabled):not([aria-disabled="true"])');
    expect(hover, "o seletor novo").toBeDefined();
    const d = declaracoes(hover?.corpo ?? "");
    expect(d.get("transform")).toBe("none");
    expect(d.get("box-shadow")).toBe("none");
    expect(semComentarios(fonteDosControles)).not.toMatch(/\.btn-icone-nu:hover:not\(:disabled\)\s*\{/);
    // Declarado DEPOIS do hover do .btn-icone, que ele precisa vencer.
    const doIcone = regra(controles, '.btn-icone:hover:not(:disabled):not([aria-disabled="true"])');
    expect(doIcone).toBeDefined();
    expect((hover?.posicao ?? 0) > (doIcone?.posicao ?? Infinity)).toBe(true);
  });

  it("E4. .btn-icone-xs usa --botao-icone-xs, definido na raiz (1.5rem) e nos três degraus", () => {
    const xs = declaracoes(regra(controles, ".btn-icone-xs")?.corpo ?? "");
    expect(xs.get("width")).toBe("var(--botao-icone-xs)");
    expect(xs.get("height")).toBe("var(--botao-icone-xs)");
    expect(tokens.match(/--botao-icone-xs:/g) ?? []).toHaveLength(4);
    expect(valorNaRaiz("--botao-icone-xs")).toBe("1.5rem");
  });

  it("o desligado sem disabled nativo e o perigo solto", () => {
    const desligado = declaracoes(regra(controles, '.btn-icone:where([aria-disabled="true"])')?.corpo ?? "");
    expect(desligado.get("opacity")).toBe("0.4");
    expect(desligado.get("cursor")).toBe("not-allowed");
    expect(declaracoes(regra(controles, '.btn-icone[data-perigo="true"]')?.corpo ?? "").get("color")).toBe("var(--erro)");
  });

  it("E8. o desligado genérico não passa por cima da regra própria de cada peça: :where() deixa a especificidade em (0,1,0)", () => {
    // Nenhuma regra (0,2,0) de .btn-icone com aria-disabled: ela venceria a
    // .caixa-do-assistente-enviar[aria-disabled="true"] (0,35), que componentes.css declara antes.
    expect(controles.some((r) => r.seletor === '.btn-icone[aria-disabled="true"]')).toBe(false);
    // O de enviar desligado sem disabled nativo tem o mesmo apagado do :disabled dele.
    const enviar = declaracoes(regra(controles, '.btn-icone-enviar[aria-disabled="true"]')?.corpo ?? "");
    expect(enviar.get("opacity")).toBe(declaracoes(regra(controles, ".btn-icone-enviar:disabled")?.corpo ?? "").get("opacity"));
    expect(enviar.get("opacity")).toBe("0.35");
    const assistente = declaracoes(regra(regras(ler("..", "estilos", "componentes.css")), '.caixa-do-assistente-enviar[aria-disabled="true"]')?.corpo ?? "");
    expect(assistente.get("opacity")).toBe("0.35");
  });
});

describe("a Dica", () => {
  const comDica = controles.filter((r) => /\.dica(?![\w-])/.test(r.seletor));

  it("E2. nenhuma regra da .dica declara display; a ponte usa a folga; o texto, a largura; a caixa, o z e a entrada aparecer", () => {
    expect(comDica.length).toBeGreaterThan(0);
    expect(comDica.filter((r) => declaracoes(r.corpo).has("display")).map((r) => r.seletor)).toEqual([]);
    expect(declaracoes(regra(controles, ".dica::before")?.corpo ?? "").get("height")).toBe("var(--flutuante-folga)");
    expect(declaracoes(regra(controles, ".dica-conteudo")?.corpo ?? "").get("max-width")).toBe("var(--dica-max-w)");
    const dica = declaracoes(regra(controles, ".dica")?.corpo ?? "");
    expect(dica.get("z-index")).toBe("var(--z-dica)");
    expect(dica.get("animation")).toMatch(/^aparecer\b/);
  });
});

describe("o link com cara de botão", () => {
  it("E3. .btn.btn-link vem depois de .acoes-de-tela .btn e zera a altura e o respiro", () => {
    const link = regra(controles, ".btn.btn-link");
    const barra = regra(controles, ".acoes-de-tela .btn");
    expect(link).toBeDefined();
    expect(barra).toBeDefined();
    expect((link?.posicao ?? 0) > (barra?.posicao ?? Infinity)).toBe(true);
    const d = declaracoes(link?.corpo ?? "");
    expect(d.get("height")).toBe("auto");
    expect(d.get("padding")).toBe("0");
    expect(d.has("transform")).toBe(false);
    // O sublinhado À VISTA em repouso (WCAG 1.4.1: o acento contra o texto
    // vizinho fica abaixo de 3:1, então a cor sozinha não separa o link), por
    // token; no hover, na cor do texto.
    expect(d.get("text-decoration-line")).toBe("underline");
    expect(d.get("text-decoration-color")).toBe("var(--linha-acento-forte)");
    expect(d.get("text-decoration-color")).not.toBe("transparent");
    const hover = declaracoes(regra(controles, '.btn.btn-link:hover:not(:disabled):not([aria-disabled="true"])')?.corpo ?? "");
    expect(hover.get("text-decoration-color")).toBe("currentColor");
  });
});

describe("os tokens novos", () => {
  it("E5. antes do primeiro @media: a Dica e as larguras de coluna", () => {
    expect(valorNaRaiz("--dur-dica")).toMatch(/^\d+ms$/);
    expect(valorNaRaiz("--z-dica")).toBeDefined();
    expect(valorNaRaiz("--dica-max-w")).toBeDefined();
    expect(valorNaRaiz("--caixa-lista-w")).toBe("24rem");
    expect(valorNaRaiz("--coluna-lateral-w")).toBe("22rem");
    expect(valorNaRaiz("--coluna-quadro-w")).toBe("19.2rem");
  });

  it("E6. a coluna do quadro e a do esqueleto dele têm a mesma largura, pelo token", () => {
    const quadro = ler("..", "features", "shell", "quadro.tsx");
    const esqueletos = ler("esqueletos.tsx");
    for (const [nome, fonte] of [
      ["quadro.tsx", quadro],
      ["esqueletos.tsx", esqueletos],
    ] as const) {
      expect(fonte, nome).toContain("var(--coluna-quadro-w)");
      expect(fonte, nome).not.toContain("19.2rem");
      expect(fonte, nome).not.toContain("17.5rem");
    }
  });
});

describe("o texto que corta", () => {
  it("E7. .texto-truncado define --linhas, e o corte em N linhas usa -webkit-line-clamp: var(--linhas)", () => {
    expect(declaracoes(regra(tipografia, ".texto-truncado")?.corpo ?? "").get("--linhas")).toBe("1");
    const emLinhas = declaracoes(regra(tipografia, ".texto-truncado[data-linhas]")?.corpo ?? "");
    expect(emLinhas.get("-webkit-line-clamp")).toBe("var(--linhas)");
    expect(emLinhas.get("white-space")).toBe("normal");
  });
});

/* ── Segunda passada · G5: as regras de peça do bloco do grupo, no fim de tokens.css ──────────────── */

describe("segunda passada · G5: as peças no fim de tokens.css", () => {
  // Do comentário que abre o bloco até o fim do arquivo (o bloco é acrescentado no fim).
  const doBloco = regras(tokens.slice(tokens.lastIndexOf("/*", tokens.indexOf("Segunda passada · G5"))));
  const daRegra = (seletor: string) => declaracoes(regra(doBloco, seletor)?.corpo ?? "");

  it("G5-1. todas fora de camada (vencem @layer components de controles.css) e nenhuma com transform", () => {
    expect(doBloco.length).toBeGreaterThan(0);
    for (const r of doBloco) {
      expect(r.seletor.startsWith("@layer"), r.seletor).toBe(false);
      expect(declaracoes(r.corpo).has("transform"), r.seletor).toBe(false);
    }
  });

  it("G5-2. U-264: o vermelho cheio usa o perigo e a tinta escura auditada em tokens.test.ts", () => {
    const forte = daRegra(".btn-perigo-forte");
    expect(forte.get("background")).toBe("var(--cor-perigo)");
    expect(forte.get("color")).toBe("var(--cor-perigo-texto-contraste)");
    expect(daRegra('.btn-perigo-forte:hover:not(:disabled):not([aria-disabled="true"])').get("background")).toBe("var(--cor-perigo-forte)");
  });

  it("G5-3. U-213: o × do Chip tem o quadrado de 24 px do sistema, sem crescer a pílula", () => {
    const remover = daRegra(".chip-remover");
    expect(remover.get("inline-size")).toBe("var(--botao-icone-xs)");
    expect(remover.get("block-size")).toBe("var(--botao-icone-xs)");
    expect(remover.get("margin-block")).toBe("calc((var(--pilula-h) - var(--botao-icone-xs)) / 2)");
  });

  it("G5-4. U-271: o rótulo do item de menu não quebra até o teto, e o item ganha respiro vertical", () => {
    const rotulo = daRegra('[role="menu"]:not([class*=" w-"]) .item-menu-rotulo');
    expect(rotulo.get("width")).toBe("max-content");
    expect(rotulo.get("max-width")).toBe("var(--item-de-menu-max-w)");
    expect(daRegra('[role="menu"] .item-menu').get("padding-block")).toBe("var(--e-1)");
    expect(tokens).toMatch(/--item-de-menu-max-w:\s*16rem;/);
    // O componente marca o rótulo com a classe que a regra procura.
    expect(ler("components.tsx")).toContain('className="item-menu-rotulo block"');
  });

  it("G5-5. U-215: a tinta da pílula de dado sai da cor do dado (--pilula-cor), nos dois caminhos", () => {
    const tintas = doBloco.filter((r) => r.seletor === ".pilula[data-tinta-do-dado]").map((r) => declaracoes(r.corpo).get("color") ?? "");
    expect(tintas).toHaveLength(2);
    expect(tintas[0]).toBe("color-mix(in oklab, var(--pilula-cor) 35%, var(--texto))");
    expect(tintas[1]).toBe("oklch(from var(--pilula-cor) max(l, 0.78) c h)");
  });
});
