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
        // A largura: `w-44` (desde sempre) e `@5xl:w-26` (a partir do degrau).
        const pelaClasse = coluna.largura
          .split(/\s+/)
          .filter(Boolean)
          .map((classe): readonly [number, number] => {
            const m = /^(?:(@[^:]+):)?w-(\d+(?:\.\d+)?)$/.exec(classe);
            if (!m) throw new Error(`${onde}: classe de largura inesperada "${classe}"`);
            return [m[1] ? degrauDoPrefixo(m[1]) : 0, Number(m[2]) * PASSO_DA_ESCALA_EM_REM];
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
});
