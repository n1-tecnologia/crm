/**
 * WP1, peça 6: a conta do transbordo das Abas, pura, em node. Quatro abas de
 * 100 e o "Mais" de 60, salvo onde dito.
 */

import { describe, expect, it } from "vitest";
import { abasQueCabem } from "./transbordo-de-abas";

const QUATRO = [100, 100, 100, 100];

describe("abasQueCabem", () => {
  it("AB1. tudo cabe sem o Mais: todas à vista", () => {
    expect(abasQueCabem({ larguras: QUATRO, larguraDoMais: 60, disponivel: 450, indiceAtiva: 0 })).toEqual({ visiveis: [0, 1, 2, 3], escondidas: [] });
  });

  it("AB2. não cabe: reserva o Mais e junta na ordem", () => {
    expect(abasQueCabem({ larguras: QUATRO, larguraDoMais: 60, disponivel: 350, indiceAtiva: 0 })).toEqual({ visiveis: [0, 1], escondidas: [2, 3] });
  });

  it("AB3. a ativa no fim fica à vista, e o resto cabe na ordem", () => {
    expect(abasQueCabem({ larguras: QUATRO, larguraDoMais: 60, disponivel: 350, indiceAtiva: 3 })).toEqual({ visiveis: [0, 3], escondidas: [1, 2] });
  });

  it("AB4. sem espaço nem para uma: a ativa entra assim mesmo", () => {
    expect(abasQueCabem({ larguras: QUATRO, larguraDoMais: 60, disponivel: 100, indiceAtiva: 2 })).toEqual({ visiveis: [2], escondidas: [0, 1, 3] });
  });

  it("AB5. sem ativa (-1): só o prefixo que cabe", () => {
    expect(abasQueCabem({ larguras: QUATRO, larguraDoMais: 60, disponivel: 350, indiceAtiva: -1 })).toEqual({ visiveis: [0, 1], escondidas: [2, 3] });
  });

  it("AB6. lista vazia: nada", () => {
    expect(abasQueCabem({ larguras: [], larguraDoMais: 60, disponivel: 350, indiceAtiva: -1 })).toEqual({ visiveis: [], escondidas: [] });
  });

  it("AB7. a primeira que não cabe para a junção (prefixo contíguo)", () => {
    expect(abasQueCabem({ larguras: [100, 200, 50, 50], larguraDoMais: 60, disponivel: 300, indiceAtiva: 0 })).toEqual({ visiveis: [0], escondidas: [1, 2, 3] });
  });
});
