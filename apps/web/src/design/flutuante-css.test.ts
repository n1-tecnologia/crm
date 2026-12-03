/**
 * WP1, peça 1: o CSS da camada do topo, lido dos arquivos de verdade (como o
 * `tokens.test.ts`): um seletor trocado ou uma regra movida para dentro de uma
 * camada falha aqui, e não só no navegador.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ler = (...partes: string[]) => readFileSync(join(import.meta.dirname, ...partes), "utf8");

const semComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, " "));

interface Regra {
  readonly seletor: string;
  readonly corpo: string;
  /** Quantas chaves abertas em volta (0 = fora de qualquer camada ou @media). */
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

const controles = regras(ler("..", "estilos", "controles.css"));
const tokens = ler("..", "estilos", "tokens.css");

describe("o CSS do flutuante na camada do topo", () => {
  it("C1. .flutuante-ancorado desfaz a folha do navegador para [popover]", () => {
    const regra = controles.find((r) => r.seletor === ".flutuante-ancorado");
    expect(regra, "a regra .flutuante-ancorado").toBeDefined();
    const d = declaracoes(regra?.corpo ?? "");
    expect(d.get("position")).toBe("fixed");
    expect(d.get("inset")).toBe("auto");
    expect(d.get("margin")).toBe("0");
    expect(d.get("padding")).toBe("0");
    expect(d.get("color")).toBe("inherit");
  });

  it("C2. display num .flutuante-ancorado só com :popover-open (o display do autor vence o none do popover fechado)", () => {
    const comDisplay = controles.filter(
      (r) => r.seletor.includes(".flutuante-ancorado") && !r.seletor.includes(":popover-open") && declaracoes(r.corpo).has("display"),
    );
    expect(comDisplay.map((r) => r.seletor)).toEqual([]);
    expect(controles.some((r) => r.seletor.includes(".flutuante-ancorado:popover-open") && declaracoes(r.corpo).has("display"))).toBe(true);
  });

  it("C3. as duas regras :has([data-flutuante=\"menu\"]) ficam fora de camada, e a primeira tira o transform da transição", () => {
    const comMenu = controles.filter((r) => r.seletor.includes(':has([data-flutuante="menu"])'));
    expect(comMenu).toHaveLength(2);
    for (const r of comMenu) expect(r.profundidade, r.seletor).toBe(0);
    const [primeira, segunda] = comMenu;
    const transicao = declaracoes(primeira?.corpo ?? "").get("transition-property") ?? "";
    expect(transicao).not.toBe("");
    expect(transicao).not.toContain("transform");
    expect(declaracoes(primeira?.corpo ?? "").get("transform")).toBe("none");
    expect(declaracoes(segunda?.corpo ?? "").get("opacity")).toBe("1");
    expect(declaracoes(segunda?.corpo ?? "").get("visibility")).toBe("visible");
  });

  it("C4. tokens.css define os três --flutuante-* antes do primeiro @media, sem calc() (o JS só lê px e rem)", () => {
    const antesDoDegrau = tokens.slice(0, tokens.indexOf("@media"));
    for (const nome of ["--flutuante-folga", "--flutuante-margem", "--flutuante-altura-min"]) {
      const valor = new RegExp(`${nome}:\\s*([^;]+);`).exec(antesDoDegrau)?.[1];
      expect(valor, nome).toBeDefined();
      expect(valor, nome).not.toContain("calc(");
    }
  });

  it("C4b. o menu na camada do topo tem a largura intrínseca da reserva (min-content), dentro da camada", () => {
    const menu = controles.find((r) => r.seletor === '.flutuante-ancorado[role="menu"]');
    expect(menu, "a regra do menu").toBeDefined();
    expect(declaracoes(menu?.corpo ?? "").get("width")).toBe("min-content");
    // Em components: o w-72 de quem chama (utilities) continua vencendo.
    expect(menu?.profundidade).toBe(1);
    // Depois da .flutuante-ancorado, que zera o resto da folha do navegador.
    const base = controles.find((r) => r.seletor === ".flutuante-ancorado");
    expect((menu?.posicao ?? 0) > (base?.posicao ?? Infinity)).toBe(true);
  });

  it("C4c. o gatilho de popup aberto não sobe: fora de camada, transform none e o transform fora da transição", () => {
    const aberto = controles.find((r) => r.seletor === ':is(.btn-icone, .btn)[aria-expanded="true"]');
    expect(aberto, "a regra do gatilho aberto").toBeDefined();
    expect(aberto?.profundidade).toBe(0);
    const d = declaracoes(aberto?.corpo ?? "");
    expect(d.get("transform")).toBe("none");
    expect(d.get("transition-property") ?? "").not.toBe("");
    expect(d.get("transition-property")).not.toContain("transform");
  });

  it("C5. components.tsx não usa autoFocus e tem exatamente quatro data-flutuante=\"menu\"", () => {
    const fonte = ler("components.tsx");
    expect(fonte).not.toContain("autoFocus");
    expect(fonte.match(/data-flutuante="menu"/g) ?? []).toHaveLength(4);
  });

  it("C6. Terceira passada · P3-1 (r2-ia-2-01): aberta para cima, a coluna inverte (a busca junto do gatilho), sem display; o hairline da busca troca de lado", () => {
    const coluna = controles.find((r) => r.seletor === '.flutuante-ancorado:popover-open:has(> [role="listbox"])');
    const paraCima = controles.find((r) => r.seletor === '.flutuante-ancorado:popover-open[data-lado="cima"]:has(> [role="listbox"])');
    expect(paraCima, "a regra da lista aberta para cima").toBeDefined();
    const d = declaracoes(paraCima?.corpo ?? "");
    expect(d.get("flex-direction")).toBe("column-reverse");
    // O display mora na regra da coluna, com :popover-open (C2); esta só inverte a ordem.
    expect(d.has("display")).toBe(false);
    // Na mesma camada da regra da coluna, e depois dela (vence pela ordem, com a mesma camada).
    expect(paraCima?.profundidade).toBe(coluna?.profundidade);
    expect((paraCima?.posicao ?? 0) > (coluna?.posicao ?? Infinity)).toBe(true);

    const busca = declaracoes(controles.find((r) => r.seletor === ".busca-de-opcoes")?.corpo ?? "");
    expect(busca.get("border-bottom")).toBe("1px solid var(--linha)");
    const buscaEmCima = declaracoes(controles.find((r) => r.seletor === '.flutuante-ancorado[data-lado="cima"] > .busca-de-opcoes')?.corpo ?? "");
    expect(buscaEmCima.get("border-bottom")).toBe("0");
    expect(buscaEmCima.get("border-top")).toBe("1px solid var(--linha)");
    // O hairline saiu do `style` do componente para a classe (o `style` venceria a troca de lado).
    expect(ler("components.tsx")).toContain('className="busca-de-opcoes relative"');
  });
});
