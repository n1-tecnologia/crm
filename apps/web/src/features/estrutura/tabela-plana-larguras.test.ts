/**
 * Terceira passada · P3-4 (r2-trabalho-2-1-02) — a conta das larguras das colunas da conta na Tabela das Listas
 * financeiras (`COLUNAS_DA_TABELA_DA_CONTA`), no molde de `tabela-de-tarefas-larguras.test.ts`, sem DOM:
 *  - no menor contêiner de cada degrau, e em 42rem, as colunas à vista deixam ao título pelo menos 16rem. Antes, em 1366
 *    (contêiner de 1.078 px), elas somavam 1.147 px: a Empresa cortava a seco na borda e o corpo rolava de lado;
 *  - a classe de largura diz o mesmo número que a conta, e a de visibilidade o mesmo degrau.
 *
 * A Tabela das outras Listas (Título, Status, Categoria, Prioridade, Vencimento, Responsáveis) não mudou: a r2 achou o
 * corte só na Tabela das contas.
 */

import { describe, expect, it } from "vitest";
import { CONTEINER_MINIMO_DA_TABELA, PASSO_DA_ESCALA_EM_REM, TITULO_MINIMO_DA_TABELA, degrausDasColunas, sobraDoTituloNasColunas } from "./tabela-de-tarefas";
import { COLUNAS_DA_TABELA_DA_CONTA } from "./tabela-plana";

const DEGRAU_DO_TAILWIND: Record<string, number> = { "3xl": 48, "4xl": 56, "5xl": 64, "6xl": 72, "7xl": 80 };

function degrauDoPrefixo(prefixo: string): number {
  const arbitrario = /^@min-\[(\d+(?:\.\d+)?)rem\]$/.exec(prefixo);
  if (arbitrario) return Number(arbitrario[1]);
  const nomeado = DEGRAU_DO_TAILWIND[prefixo.slice(1)];
  if (nomeado === undefined) throw new Error(`degrau desconhecido: ${prefixo}`);
  return nomeado;
}

describe("a Tabela das contas: a conta das larguras (r2-trabalho-2-1-02)", () => {
  it("no menor contêiner de cada degrau, e em 42rem, o título fica com 16rem ou mais", () => {
    const degraus = degrausDasColunas(COLUNAS_DA_TABELA_DA_CONTA);
    expect(degraus[0]).toBe(CONTEINER_MINIMO_DA_TABELA);
    for (const degrau of degraus) {
      expect(sobraDoTituloNasColunas(COLUNAS_DA_TABELA_DA_CONTA, degrau), `${degrau}rem`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
  });

  it("o caso medido pela r2: 1366 com o menu aberto (1.078 px), e as telas maiores", () => {
    for (const px of [1078, 1184, 1304, 1568]) {
      expect(sobraDoTituloNasColunas(COLUNAS_DA_TABELA_DA_CONTA, px / 16), `${px} px`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
    // Em 1366 a Empresa continua à vista (a partir de @5xl); a Prioridade e os Responsáveis, que já ficavam de fora, também.
    const em1366 = 1078 / 16;
    const visiveis = Object.entries(COLUNAS_DA_TABELA_DA_CONTA).filter(([, coluna]) => coluna.desde <= em1366).map(([chave]) => chave);
    expect(visiveis.sort()).toEqual(["contraparte", "empresa", "status", "valor", "vencimento"]);
  });

  it("revisão do P3-4: em 1280 com o menu aberto (uns 60 a 62rem), o Status já tem os 12rem do nome inteiro, e o título fica com 16rem ou mais", () => {
    for (const rem of [56, 60, 61, 62, 63.9]) {
      const status = COLUNAS_DA_TABELA_DA_CONTA.status.larguras.filter(([degrau]) => degrau <= rem).at(-1)?.[1];
      expect(status, `${rem}rem`).toBe(12);
      expect(sobraDoTituloNasColunas(COLUNAS_DA_TABELA_DA_CONTA, rem), `${rem}rem`).toBeGreaterThanOrEqual(TITULO_MINIMO_DA_TABELA);
    }
  });

  it("a classe de largura diz o mesmo número da conta, e a de visibilidade o mesmo degrau", () => {
    for (const [chave, coluna] of Object.entries(COLUNAS_DA_TABELA_DA_CONTA)) {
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
});
