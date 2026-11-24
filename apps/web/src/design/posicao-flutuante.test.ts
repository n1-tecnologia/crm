/**
 * WP1, peça 1: a conta da posição do flutuante (`calcularPosicao`) e o
 * `garantirVisivel`, puros, em node. Os números foram conferidos à mão contra o
 * algoritmo do desenho (janela 1366×768, margem 8, folga 4, altura mínima 160,
 * natural 192×200, âncora 32×32, lado "baixo" e borda "fim", salvo onde dito).
 */

import { describe, expect, it } from "vitest";
import { calcularPosicao, garantirVisivel, type PedidoDePosicao } from "./posicao-flutuante";

const ancora = (top: number, left: number, width = 32, height = 32) => ({ top, left, width, height });

const BASE: PedidoDePosicao = {
  ancora: ancora(100, 200),
  natural: { width: 192, height: 200 },
  janela: { top: 0, left: 0, width: 1366, height: 768 },
  margem: 8,
  folga: 4,
  alturaMinima: 160,
  lado: "baixo",
  alinhar: "fim",
};

const pedir = (mudancas: Partial<PedidoDePosicao>) => calcularPosicao({ ...BASE, ...mudancas });

describe("calcularPosicao, vertical", () => {
  it("1. cabe embaixo: encosta no gatilho com a folga, sem teto", () => {
    expect(pedir({ ancora: ancora(100, 200) })).toEqual({ top: 136, left: 40, lado: "baixo", alinhado: "fim", alturaMaxima: undefined });
  });

  it("2. sem espaço embaixo e com espaço em cima: vira para cima", () => {
    const pos = pedir({ ancora: ancora(600, 200) });
    expect(pos.lado).toBe("cima");
    expect(pos.top).toBe(396);
    expect(pos.alturaMaxima).toBeUndefined();
  });

  it("3. 'cima' preferido e cabe: fica em cima", () => {
    const pos = pedir({ lado: "cima", ancora: ancora(400, 200) });
    expect(pos.lado).toBe("cima");
    expect(pos.top).toBe(196);
  });

  it("4. 'cima' preferido sem espaço: vira para baixo", () => {
    const pos = pedir({ lado: "cima", ancora: ancora(40, 200) });
    expect(pos.lado).toBe("baixo");
    expect(pos.top).toBe(76);
  });

  it("5. nenhum lado cabe: o maior, com alturaMaxima (rola por dentro)", () => {
    const natural = { width: 192, height: 900 };
    expect(pedir({ natural, ancora: ancora(300, 200) })).toMatchObject({ lado: "baixo", top: 336, alturaMaxima: 424 });
    expect(pedir({ natural, ancora: ancora(500, 200) })).toMatchObject({ lado: "cima", top: 8, alturaMaxima: 488 });
  });

  it("6. empate: fica no lado pedido", () => {
    expect(pedir({ natural: { width: 192, height: 900 }, ancora: ancora(368, 200) })).toMatchObject({ lado: "baixo", top: 404, alturaMaxima: 356 });
  });

  it("7. último recurso (menos que a altura mínima dos dois lados): cobre o gatilho, inteiro na janela", () => {
    const pos = pedir({
      janela: { top: 0, left: 0, width: 408, height: 300 },
      natural: { width: 192, height: 400 },
      ancora: ancora(130, 100),
      alinhar: "inicio",
    });
    expect(pos).toMatchObject({ top: 8, alturaMaxima: 284, left: 100 });
  });

  it("8. pequeno que não cabe em nenhum lado: cobre o gatilho, sem teto (cabe na janela)", () => {
    const pos = pedir({ janela: { top: 0, left: 0, width: 1366, height: 200 }, natural: { width: 192, height: 120 }, ancora: ancora(80, 200) });
    expect(pos.top).toBe(72);
    expect(pos.alturaMaxima).toBeUndefined();
  });
});

describe("calcularPosicao, horizontal", () => {
  it("9. 'inicio' estourando à direita: vira para 'fim'", () => {
    expect(pedir({ alinhar: "inicio", ancora: ancora(100, 1300) })).toMatchObject({ alinhado: "fim", left: 1140 });
  });

  it("10. 'fim' estourando à esquerda: vira para 'inicio'", () => {
    expect(pedir({ alinhar: "fim", ancora: ancora(100, 20) })).toMatchObject({ alinhado: "inicio", left: 20 });
  });

  it("11. nem virando cabe: fica na borda pedida e limita à margem", () => {
    const pos = pedir({
      janela: { top: 0, left: 0, width: 308, height: 768 },
      natural: { width: 250, height: 200 },
      alinhar: "inicio",
      ancora: ancora(100, 100),
    });
    expect(pos).toMatchObject({ alinhado: "inicio", left: 50 });
  });

  it("12. mais largo que a janela: encolhe à janela menos as margens e encosta na margem", () => {
    const pos = pedir({ janela: { top: 0, left: 0, width: 308, height: 768 }, natural: { width: 400, height: 200 }, ancora: ancora(100, 100) });
    expect(pos.left).toBe(8);
  });

  it("13. 'centro' centra no gatilho e não vira", () => {
    const pos = pedir({ alinhar: "centro", natural: { width: 200, height: 200 }, ancora: ancora(100, 600) });
    expect(pos).toMatchObject({ alinhado: "centro", left: 516 });
  });

  it("14. visualViewport deslocada (teclado virtual, zoom): a área visível manda", () => {
    const pos = pedir({ janela: { top: 100, left: 50, width: 800, height: 400 }, alinhar: "inicio", ancora: ancora(440, 300) });
    expect(pos).toMatchObject({ lado: "cima", top: 236, left: 300 });
  });

  it("15. frações viram inteiros", () => {
    const pos = pedir({ ancora: { top: 100.4, left: 200.6, width: 32.3, height: 32.2 } });
    expect(pos.top).toBe(137);
    expect(pos.left).toBe(41);
  });
});

describe("garantirVisivel, rola só a lista", () => {
  const lista = (scrollTop: number, clientHeight = 100) => ({ scrollTop, clientHeight }) as unknown as HTMLElement;
  const item = (offsetTop: number, offsetHeight = 20) => ({ offsetTop, offsetHeight }) as unknown as HTMLElement;

  it("16a. item acima do que se vê: o topo dele vira o topo da lista", () => {
    const l = lista(100);
    garantirVisivel(l, item(40));
    expect(l.scrollTop).toBe(40);
  });

  it("16b. item abaixo do que se vê: a base dele encosta na base da lista", () => {
    const l = lista(0);
    garantirVisivel(l, item(150, 20));
    expect(l.scrollTop).toBe(70);
  });

  it("16c. item à vista: não mexe", () => {
    const l = lista(50);
    garantirVisivel(l, item(60, 20));
    expect(l.scrollTop).toBe(50);
  });

  it("16d. nulos não lançam", () => {
    expect(() => garantirVisivel(null, null)).not.toThrow();
    expect(() => garantirVisivel(lista(0), null)).not.toThrow();
    expect(() => garantirVisivel(null, item(0))).not.toThrow();
  });
});
