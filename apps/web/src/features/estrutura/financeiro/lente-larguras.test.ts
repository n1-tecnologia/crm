/**
 * Terceira passada · P3-4 (U-007) — a conta das larguras da tabela da lente financeira (`COLUNAS_DA_LENTE`), no molde de
 * `tabela-de-tarefas-larguras.test.ts`, sem DOM (o jsdom não mede):
 *  - no menor contêiner de cada degrau, e em 42rem (a tela de trabalho mais estreita), as colunas à vista deixam ao
 *    título pelo menos 16rem. Antes, em 1366 (contêiner de 1054 px) elas somavam 1083 px, e em 1536 (1184 px, com a
 *    Empresa) 1368 px: o ⋯ de cada conta ficava fora da janela;
 *  - a classe de largura (`w-*`, a escala do tema) diz o mesmo número que a conta, e a de visibilidade o mesmo degrau.
 *
 * A medida no navegador fica para a r3 (os degraus maiores da letra alargam umas colunas alguns pixels).
 */

import { describe, expect, it } from "vitest";
import { CONTEINER_MINIMO_DA_TABELA, PASSO_DA_ESCALA_EM_REM, TITULO_MINIMO_DA_TABELA, degrausDasColunas, sobraDoTituloNasColunas } from "../tabela-de-tarefas";
import { COLUNAS_DA_LENTE } from "./contas-view";

/** Os degraus de contêiner do Tailwind, em rem. */
const DEGRAU_DO_TAILWIND: Record<string, number> = { "3xl": 48, "4xl": 56, "5xl": 64, "6xl": 72, "7xl": 80 };

/** O degrau (rem) de um prefixo de contêiner: `@5xl` ou `@min-[82rem]`. */
function degrauDoPrefixo(prefixo: string): number {
  const arbitrario = /^@min-\[(\d+(?:\.\d+)?)rem\]$/.exec(prefixo);
  if (arbitrario) return Number(arbitrario[1]);
  const nomeado = DEGRAU_DO_TAILWIND[prefixo.slice(1)];
  if (nomeado === undefined) throw new Error(`degrau desconhecido: ${prefixo}`);
  return nomeado;
}

describe("a tabela da lente: a conta das larguras (U-007)", () => {
  it("no menor contêiner de cada degrau, e em 42rem, o título fica com 16rem ou mais", () => {
    const degraus = degrausDasColunas(COLUNAS_DA_LENTE);
    expect(degraus[0]).toBe(CONTEINER_MINIMO_DA_TABELA);
    for (const degrau of degraus) {
      expect(sobraDoTituloNasColunas(COLUNAS_DA_LENTE, degrau), `${degrau}rem`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
  });

  it("os casos medidos pela r2: 1366 (1054 px) e 1536 (1184 px) com o menu aberto, e 1366 com ele fechado", () => {
    for (const px of [1054, 1184, 1304, 1568]) {
      expect(sobraDoTituloNasColunas(COLUNAS_DA_LENTE, px / 16), `${px} px`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
    // Em 1366 a tabela cabe com as ações rápidas e o Status inteiro (12rem): só o Responsável, a Empresa e a Prioridade saem.
    const em1366 = 1054 / 16;
    const visiveis = Object.entries(COLUNAS_DA_LENTE).filter(([, coluna]) => coluna.desde <= em1366).map(([chave]) => chave);
    expect(visiveis.sort()).toEqual(["acoes", "contraparte", "selecao", "status", "valor", "vencimento"]);
  });

  it("revisão do P3-4: em 1280 com o menu aberto (uns 60 a 62rem), o Fornecedor e o Status inteiro (12rem) cabem juntos, com o título em 16rem ou mais", () => {
    // O teto do Status sai em 58rem: dali, o Fornecedor (11rem) e o Status inteiro deixam 16,25rem ao título. Abaixo, em
    // 56rem, os dois juntos deixariam 14,25rem (por isso o Status segue com teto de 56 a 58rem).
    for (const rem of [58, 60, 61, 62, 63.9]) {
      const status = COLUNAS_DA_LENTE.status.larguras.filter(([degrau]) => degrau <= rem).at(-1)?.[1];
      expect(status, `${rem}rem`).toBe(12);
      expect(COLUNAS_DA_LENTE.contraparte.desde, `${rem}rem`).toBeLessThanOrEqual(rem);
      expect(sobraDoTituloNasColunas(COLUNAS_DA_LENTE, rem), `${rem}rem`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
  });

  it("a classe de largura diz o mesmo número da conta, e a de visibilidade o mesmo degrau", () => {
    for (const [chave, coluna] of Object.entries(COLUNAS_DA_LENTE)) {
      const pelaClasse = coluna.largura
        .split(/\s+/)
        .filter(Boolean)
        .map((classe): readonly [number, number] => {
          const m = /^(?:(@[^:]+):)?w-(\d+(?:\.\d+)?)$/.exec(classe);
          if (!m) throw new Error(`${chave}: classe de largura inesperada "${classe}"`);
          return [m[1] ? degrauDoPrefixo(m[1]) : 0, Number(m[2]) * PASSO_DA_ESCALA_EM_REM];
        });
      expect(pelaClasse, chave).toEqual(coluna.larguras.map(([degrau, rem]) => [degrau, rem]));
      if (coluna.desde === 0) {
        expect(coluna.visivel, chave).toBe("");
      } else {
        const m = /^hidden (@[^:]+):table-cell$/.exec(coluna.visivel);
        expect(m, `${chave}: "${coluna.visivel}"`).not.toBeNull();
        expect(degrauDoPrefixo(m![1]!), chave).toBe(coluna.desde);
      }
    }
  });

  it("as colunas da lente: a seleção, o fornecedor (ou o cliente), a Empresa, o vencimento, o valor, a Prioridade, o Responsável, o Status e as ações", () => {
    expect(Object.keys(COLUNAS_DA_LENTE).sort()).toEqual(
      ["acoes", "contraparte", "empresa", "prioridade", "responsavel", "selecao", "status", "valor", "vencimento"].sort(),
    );
  });
});
