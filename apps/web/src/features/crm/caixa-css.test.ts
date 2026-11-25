/**
 * WP3 — o CSS da Caixa de Entrada, lido dos arquivos de verdade (o jsdom não
 * avalia hover, `:has()` nem `@media`): a estrela que só aparece no hover, no
 * foco, marcada e no toque; o alternador aceso; a lista que recolhe abaixo de
 * 96rem com o painel do Contato aberto, só por `display` (Lei 2); e a largura da
 * lista, que cresce nos três degraus sem mudar o valor da raiz.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ler = (...partes: string[]) => readFileSync(join(import.meta.dirname, "..", "..", ...partes), "utf8");

const semComentarios = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, " "));

interface Regra {
  readonly seletor: string;
  readonly corpo: string;
  /** Os seletores dos blocos que a envolvem (`@layer`, `@media`), de fora para dentro. */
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
      pilha.push({ seletor: texto.slice(inicioDoSeletor, i).trim(), inicio: i + 1 });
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
    if (i < 0 || parte.includes("{")) continue;
    saida.set(parte.slice(0, i).trim(), parte.slice(i + 1).trim().replace(/\s+/g, " "));
  }
  return saida;
}

const controles = regras(ler("estilos", "controles.css"));
const doWp3 = controles.filter((r) => /estrela-da-conversa|caixa-de-entrada|acoes-do-fio|lista-da-caixa|painel-do-contato-na-caixa/.test(r.seletor));
const tokens = ler("estilos", "tokens.css");

describe("o CSS da Caixa de Entrada (WP3)", () => {
  it("a estrela some em repouso e aparece no hover do cartão, no foco dentro dele, marcada e, sem hover, sempre", () => {
    const repouso = controles.find((r) => r.seletor === ".estrela-da-conversa" && r.dentroDe.length === 0);
    expect(declaracoes(repouso?.corpo ?? "").get("opacity")).toBe("0");
    const aparece = controles.find((r) => r.seletor.includes(".item-solto:hover .estrela-da-conversa"));
    expect(aparece?.seletor).toContain(".item-solto:focus-within .estrela-da-conversa");
    expect(aparece?.seletor).toContain('.estrela-da-conversa:has([aria-pressed="true"])');
    expect(declaracoes(aparece?.corpo ?? "").get("opacity")).toBe("1");
    const noToque = controles.find((r) => r.seletor === ".estrela-da-conversa" && r.dentroDe.includes("@media (hover: none)"));
    expect(declaracoes(noToque?.corpo ?? "").get("opacity")).toBe("1");
  });

  it("as regras ficam fora de camada (vencem o :hover do .btn-icone) e nenhuma usa transform", () => {
    expect(doWp3.length).toBeGreaterThanOrEqual(6);
    for (const r of doWp3) {
      expect(r.dentroDe.some((fora) => fora.startsWith("@layer")), r.seletor).toBe(false);
      expect(declaracoes(r.corpo).has("transform"), r.seletor).toBe(false);
    }
  });

  it("abaixo de 96rem, com o painel do Contato aberto, a lista recolhe só por display (Lei 2: nada de overflow nem transform)", () => {
    const recolhe = controles.find((r) => r.seletor.includes(".lista-da-caixa"));
    expect(recolhe?.dentroDe).toEqual(["@media (width < 96rem)"]);
    expect(recolhe?.seletor).toBe(".caixa-de-entrada:has(.painel-do-contato-na-caixa:not([hidden])) .lista-da-caixa");
    expect([...declaracoes(recolhe?.corpo ?? "").entries()]).toEqual([["display", "none"]]);
  });

  it("a largura da lista cresce nos três degraus e a raiz continua em 24rem; os seletores novos têm token", () => {
    const raiz = tokens.slice(0, tokens.indexOf("@media"));
    expect(/--caixa-lista-w:\s*24rem;/.test(raiz)).toBe(true);
    const doBloco = tokens.slice(tokens.indexOf("WP3 · Caixa de Entrada"));
    expect(doBloco.match(/--caixa-lista-w:/g) ?? []).toHaveLength(3);
    for (const nome of ["--caixa-atribuido-w", "--caixa-responder-por-w", "--caixa-atribuido-lista-w"]) {
      expect(doBloco.match(new RegExp(`${nome}:`, "g")) ?? []).toHaveLength(4);
    }
    for (const degrau of ["1440px", "1760px", "2200px"]) expect(doBloco).toContain(`@media (min-width: ${degrau})`);
  });

  it("(revisão) o 'Conversas' só aparece onde a lista recolhe, só por display; o Ordenar aceso e o ponto ao vivo, sem transform", () => {
    const repouso = controles.find((r) => r.seletor === ".voltar-as-conversas" && r.dentroDe.length === 0);
    expect([...declaracoes(repouso?.corpo ?? "").entries()]).toEqual([["display", "none"]]);
    const aparece = controles.find((r) => r.seletor.includes(".voltar-as-conversas") && r.dentroDe.length > 0);
    expect(aparece?.dentroDe).toEqual(["@media (width < 96rem)"]);
    expect(aparece?.seletor).toBe(".caixa-de-entrada:has(.painel-do-contato-na-caixa:not([hidden])) .voltar-as-conversas");
    expect([...declaracoes(aparece?.corpo ?? "").entries()]).toEqual([["display", "contents"]]);
    const ordem = controles.find((r) => r.seletor.includes(".ordem-escolhida"));
    expect(declaracoes(ordem?.corpo ?? "").get("background")).toBe("var(--acento-lavado)");
    expect(declaracoes(ordem?.corpo ?? "").get("color")).toBe("var(--acento)");
    const ponto = controles.find((r) => r.seletor.includes(".ponto-ao-vivo"));
    expect(declaracoes(ponto?.corpo ?? "").get("position")).toBe("absolute");
    for (const r of [repouso, aparece, ordem, ponto]) {
      expect(r?.dentroDe.some((fora) => fora.startsWith("@layer"))).toBe(false);
      expect(declaracoes(r?.corpo ?? "").has("transform")).toBe(false);
    }
  });
});
