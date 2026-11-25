/**
 * WP2 — a Dica AO LADO do gatilho (`lado` "direita" ou "esquerda"), a do
 * trilho: embaixo, o balão começava no topo do quadrado seguinte (o `gap-1` e
 * a `--flutuante-folga` medem os dois 4 px) e cobria o vizinho. A conta é a de
 * `calcularPosicao`, pura, em node: janela 1366×768, margem 8, folga 4, balão
 * 80×26, quadrados de 36 px a 4 px um do outro (o trilho de 56 px).
 */

import { describe, expect, it } from "vitest";
import { calcularPosicao, type Caixa, type PedidoDePosicao } from "./posicao-flutuante";

const quadrado = (indice: number): Caixa => ({ top: 56 + indice * 40, left: 10, width: 36, height: 36 });

const BASE: PedidoDePosicao = {
  ancora: quadrado(0),
  natural: { width: 80, height: 26 },
  janela: { top: 0, left: 0, width: 1366, height: 768 },
  margem: 8,
  folga: 4,
  alturaMinima: 160,
  lado: "direita",
  alinhar: "centro",
};

const pedir = (mudancas: Partial<PedidoDePosicao>) => calcularPosicao({ ...BASE, ...mudancas });

const cruza = (a: Caixa, b: Caixa): boolean =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

describe("calcularPosicao, ao lado", () => {
  it("1. 'direita' cabe: encosta no gatilho com a folga, centrado na vertical", () => {
    expect(pedir({})).toEqual({ top: 61, left: 50, lado: "direita", alinhado: "centro", alturaMaxima: undefined });
  });

  it("2. o balão de um quadrado do trilho nunca cruza o quadrado de baixo nem o de cima (era o defeito: embaixo, cobria 26 px do vizinho)", () => {
    for (const altura of [26, 44]) {
      for (let i = 1; i < 6; i += 1) {
        const pos = pedir({ ancora: quadrado(i), natural: { width: 160, height: altura } });
        const balao = { top: pos.top, left: pos.left, width: 160, height: altura };
        expect(cruza(balao, quadrado(i + 1))).toBe(false);
        expect(cruza(balao, quadrado(i - 1))).toBe(false);
        expect(cruza(balao, quadrado(i))).toBe(false);
      }
    }
    // O lado de baixo, para comparar: cobre o vizinho.
    const embaixo = pedir({ lado: "baixo", alinhar: "inicio", ancora: quadrado(1) });
    expect(cruza({ top: embaixo.top, left: embaixo.left, width: 80, height: 26 }, quadrado(2))).toBe(true);
  });

  it("3. sem espaço à direita e com espaço à esquerda: vira", () => {
    const pos = pedir({ ancora: { top: 300, left: 1300, width: 36, height: 36 } });
    expect(pos).toMatchObject({ lado: "esquerda", left: 1216 });
  });

  it("4. 'esquerda' cabe: encosta pela direita do balão", () => {
    const pos = pedir({ lado: "esquerda", ancora: { top: 300, left: 600, width: 32, height: 32 } });
    expect(pos).toMatchObject({ lado: "esquerda", left: 516, top: 303 });
  });

  it("5. 'esquerda' sem espaço: vira para a direita", () => {
    expect(pedir({ lado: "esquerda", ancora: quadrado(0) })).toMatchObject({ lado: "direita", left: 50 });
  });

  it("6. no alto da janela, o balão mais alto que o gatilho fica inteiro na janela (limita à margem)", () => {
    const pos = pedir({ ancora: { top: 4, left: 1000, width: 32, height: 32 }, natural: { width: 200, height: 44 }, lado: "esquerda" });
    expect(pos).toMatchObject({ lado: "esquerda", top: 8, left: 796 });
  });

  it("7. 'inicio' apoia no topo e 'fim' na base; estourando, viram", () => {
    expect(pedir({ alinhar: "inicio", ancora: quadrado(2) })).toMatchObject({ alinhado: "inicio", top: 136 });
    expect(pedir({ alinhar: "fim", ancora: quadrado(2) })).toMatchObject({ alinhado: "fim", top: 146 });
    expect(pedir({ alinhar: "inicio", ancora: { top: 740, left: 10, width: 36, height: 20 } })).toMatchObject({ alinhado: "fim", top: 734 });
    expect(pedir({ alinhar: "fim", ancora: { top: 0, left: 10, width: 36, height: 10 } })).toMatchObject({ alinhado: "inicio", top: 8 });
  });

  it("8. nenhum lado cabe: fica no maior e limita à janela (cobre o gatilho, último recurso)", () => {
    const pos = pedir({ janela: { top: 0, left: 0, width: 200, height: 768 }, natural: { width: 150, height: 26 }, ancora: { top: 100, left: 100, width: 36, height: 36 } });
    expect(pos.lado).toBe("esquerda");
    expect(pos.left).toBe(8);
  });

  it("9. mais alto que a janela: ganha a altura máxima", () => {
    const pos = pedir({ janela: { top: 0, left: 0, width: 1366, height: 100 }, natural: { width: 80, height: 300 } });
    expect(pos).toMatchObject({ top: 8, alturaMaxima: 84 });
  });
});
