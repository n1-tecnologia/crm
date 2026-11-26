/**
 * Segunda passada (G2, U-246) — a conta das larguras da tabela das Listas, sem DOM (o jsdom não mede):
 *  - no menor contêiner de cada degrau, as colunas à vista deixam ao título pelo menos 16rem, nas três variantes
 *    (comum, conversacional e Solicitações de pagamento). Na primeira versão (layout fixo), a conversacional em 1366
 *    (contêiner de ~65rem, `@5xl`) somava 72,5rem de colunas e o título ficava com 0 px;
 *  - a classe de largura (`w-*`, a escala do tema) diz o mesmo número que a conta, e a de visibilidade o mesmo degrau:
 *    o Tailwind só gera a classe escrita por extenso, e uma divergência entre as duas passaria sem aviso.
 *
 * A medida no navegador (Chrome 158, as fontes do app, os quatro degraus da letra) está registrada no
 * `apps/web/CONTEXT.md`, na seção da segunda passada do G2.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  COLUNAS_DA_TABELA,
  CONTEINER_MINIMO_DA_TABELA,
  PASSO_DA_ESCALA_EM_REM,
  TITULO_MINIMO_DA_TABELA,
  degrausDaTabela,
  sobraDoTitulo,
  type VarianteDaTabela,
} from "./tabela-de-tarefas";

const VARIANTES: readonly VarianteDaTabela[] = ["comum", "conversacional", "solicitacoes"];

/** Os degraus de contêiner do Tailwind, em rem. */
const DEGRAU_DO_TAILWIND: Record<string, number> = { "3xl": 48, "4xl": 56, "5xl": 64, "6xl": 72, "7xl": 80 };

/**
 * Terceira passada · P3-4 (r2-fin-3-01): a largura que é um token (`w-[var(--coluna-status-w)]`) vale, na conta, o valor
 * de BASE dele em `estilos/tokens.css` (o que fica fora dos `@media`: a conta é a do degrau de base da letra).
 */
const TOKENS = readFileSync(join(import.meta.dirname, "..", "..", "estilos", "tokens.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
function semMedia(css: string): string {
  let saida = "";
  let i = 0;
  while (i < css.length) {
    const inicio = css.indexOf("@media", i);
    if (inicio < 0) return saida + css.slice(i);
    saida += css.slice(i, inicio);
    let profundidade = 0;
    let j = css.indexOf("{", inicio);
    for (; j < css.length; j++) {
      if (css[j] === "{") profundidade += 1;
      else if (css[j] === "}" && --profundidade === 0) break;
    }
    i = j + 1;
  }
  return saida;
}
function baseDoToken(nome: string): number {
  const valores = [...semMedia(TOKENS).matchAll(new RegExp(`${nome}:\\s*([\\d.]+)rem;`, "g"))].map((m) => Number(m[1]));
  if (valores.length === 0) throw new Error(`o token ${nome} não tem valor de base em rem`);
  // Vale a última declaração, como no navegador.
  return valores.at(-1)!;
}

/** A largura em rem de uma classe de largura: `w-44`, ou a do token (`w-[var(--coluna-status-w)]`), pela base dele. */
function larguraDaClasse(valor: string): number {
  const token = /^\[var\((--[\w-]+)\)\]$/.exec(valor);
  return token ? baseDoToken(token[1]!) : Number(valor) * PASSO_DA_ESCALA_EM_REM;
}

/** O degrau (rem) de um prefixo de contêiner: `@5xl` ou `@min-[96rem]`. */
function degrauDoPrefixo(prefixo: string): number {
  const arbitrario = /^@min-\[(\d+(?:\.\d+)?)rem\]$/.exec(prefixo);
  if (arbitrario) return Number(arbitrario[1]);
  const nomeado = DEGRAU_DO_TAILWIND[prefixo.slice(1)];
  if (nomeado === undefined) throw new Error(`degrau desconhecido: ${prefixo}`);
  return nomeado;
}

describe("Tabela das Listas: a conta das larguras (U-246)", () => {
  it.each(VARIANTES)("%s: no menor contêiner de cada degrau, o título fica com 16rem ou mais", (variante) => {
    const degraus = degrausDaTabela(variante);
    expect(degraus[0]).toBe(CONTEINER_MINIMO_DA_TABELA);
    for (const degrau of degraus) {
      expect(sobraDoTitulo(variante, degrau), `${variante} em ${degrau}rem`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
  });

  it("os casos medidos da primeira versão: a conversacional e as Solicitações em 1366 (contêiner de ~65rem) e em ~1280 de tela", () => {
    // 1366 com o menu aberto: 1044 px de contêiner (65,25rem); com o menu fechado, 1304 px (81,5rem).
    for (const variante of VARIANTES) {
      expect(sobraDoTitulo(variante, 65.25)).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
      expect(sobraDoTitulo(variante, 81.5)).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
      // ~1280 de tela: contêiner de 768 a 983 px.
      for (const px of [768, 840, 900, 983]) expect(sobraDoTitulo(variante, px / 16)).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
  });

  it("a classe de largura diz o mesmo número da conta, e a de visibilidade o mesmo degrau", () => {
    for (const variante of VARIANTES) {
      for (const [chave, coluna] of Object.entries(COLUNAS_DA_TABELA[variante])) {
        const onde = `${variante}.${chave}`;
        // A largura: `w-44` (desde sempre), `@5xl:w-26` (a partir do degrau) e, desde a terceira passada, a do token
        // (`w-[var(--coluna-status-w)]`), que vale a base dele.
        const pelaClasse = coluna.largura
          .split(/\s+/)
          .filter(Boolean)
          .map((classe): readonly [number, number] => {
            const m = /^(?:(@[^:]+):)?w-(\d+(?:\.\d+)?|\[var\(--[\w-]+\)\])$/.exec(classe);
            if (!m) throw new Error(`${onde}: classe de largura inesperada "${classe}"`);
            return [m[1] ? degrauDoPrefixo(m[1]) : 0, larguraDaClasse(m[2]!)];
          });
        expect(pelaClasse, onde).toEqual(coluna.larguras.map(([degrau, rem]) => [degrau, rem]));
        // A visibilidade: nada (sempre) ou `hidden @Xxl:table-cell`.
        if (coluna.desde === 0) {
          expect(coluna.visivel, onde).toBe("");
        } else {
          const m = /^hidden (@[^:]+):table-cell$/.exec(coluna.visivel);
          expect(m, `${onde}: "${coluna.visivel}"`).not.toBeNull();
          expect(degrauDoPrefixo(m![1]!), onde).toBe(coluna.desde);
        }
      }
    }
  });

  it("cada variante tem as colunas que desenha: a comum, a conversacional (Contato e Canal) e as Solicitações (Valor e Quem recebe)", () => {
    const comuns = ["selecao", "responsavel", "vencimento", "prioridade", "tipo", "status", "acoes"];
    expect(Object.keys(COLUNAS_DA_TABELA.comum).sort()).toEqual([...comuns].sort());
    expect(Object.keys(COLUNAS_DA_TABELA.conversacional).sort()).toEqual([...comuns, "contato", "canal"].sort());
    expect(Object.keys(COLUNAS_DA_TABELA.solicitacoes).sort()).toEqual([...comuns, "valor", "quemRecebe"].sort());
  });

  it("terceira passada · P3-4 (r2-fin-3-01): o Status das três variantes tem a largura do token, que vale na base os 9rem da conta", () => {
    for (const variante of VARIANTES) {
      const status = COLUNAS_DA_TABELA[variante].status!;
      // O `w-36` fixo cortava "não aprovado" a partir de 1760: a letra crescia e a coluna não.
      expect(status.largura, variante).toBe("w-[var(--coluna-status-w)]");
      expect(status.larguras, variante).toEqual([[0, baseDoToken("--coluna-status-w")]]);
    }
    expect(baseDoToken("--coluna-status-w")).toBe(9);
  });
});
