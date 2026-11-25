/** Fechamento · Frente A (revisão) — a frase do transporte depois de dois-pontos, numa regra só. */

import { describe, expect, it } from "vitest";
import { comoContinuacao } from "./como-continuacao";

describe("comoContinuacao", () => {
  it("baixa a inicial e tira o ponto final, para seguir os dois-pontos", () => {
    expect(comoContinuacao("O servidor demorou demais para responder.")).toBe("o servidor demorou demais para responder");
    expect(comoContinuacao("A conexão com o servidor caiu antes da resposta.")).toBe("a conexão com o servidor caiu antes da resposta");
    expect(comoContinuacao("  Ética da equipe!  ")).toBe("ética da equipe");
  });

  it("a sigla no começo continua maiúscula; o texto sem ponto e o vazio passam", () => {
    expect(comoContinuacao("API fora do ar.")).toBe("API fora do ar");
    expect(comoContinuacao("sem ponto")).toBe("sem ponto");
    expect(comoContinuacao("")).toBe("");
  });
});
