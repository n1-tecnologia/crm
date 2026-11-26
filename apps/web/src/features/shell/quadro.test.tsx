// @vitest-environment jsdom
/**
 * Terceira passada · P3-5 (U-006) — o cartão do quadro padrão (`CartaoDeQuadro`): o valor do rodapé e o do destaque que
 * são TEXTO cortam com o texto inteiro no `title` (o `TextoTruncado`), e só quando cortam; o valor que já vem como nó
 * fica como veio. Antes eram `truncate` mudos: "Sem Responsá…" em 1920, sem dica.
 *
 * O jsdom não tem layout: a largura do texto é um dublê (10 px por letra) contra uma caixa de 100 px.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CalendarClock, User } from "lucide-react";
import { CartaoDeQuadro } from "./quadro";

const acoes = { onOpen: () => undefined, onDragStart: () => undefined, onDragEnd: () => undefined };

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return (this.textContent ?? "").length * 10;
    },
  });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 100 });
});

afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
});

describe("o texto que corta no cartão do quadro padrão (U-006)", () => {
  it("o valor do rodapé que corta leva o title com o texto inteiro; o que cabe, não", () => {
    render(
      <CartaoDeQuadro
        {...acoes}
        titulo="Fase 4"
        rodape={[
          { icone: User, rotulo: "Responsável", valor: "Sem Responsável", vazio: true },
          { icone: CalendarClock, rotulo: "Prazo", valor: "Hoje" },
        ]}
      />,
    );
    const cortado = screen.getByText("Sem Responsável");
    expect(cortado.classList.contains("texto-truncado")).toBe(true);
    expect(cortado.getAttribute("title")).toBe("Sem Responsável");
    expect(screen.getByText("Hoje").hasAttribute("title")).toBe(false);
  });

  it("o valor do destaque que é texto também corta com o title", () => {
    render(<CartaoDeQuadro {...acoes} titulo="Fase 4" destaque={{ icone: CalendarClock, rotulo: "Prazo", valor: "24/04/2026 a 30/04/2026" }} />);
    expect(screen.getByText("24/04/2026 a 30/04/2026").getAttribute("title")).toBe("24/04/2026 a 30/04/2026");
  });

  it("o valor que já vem como nó fica como veio: nenhum TextoTruncado por cima do do chamador", () => {
    render(
      <CartaoDeQuadro
        {...acoes}
        titulo="Fase 4"
        rodape={[
          { icone: User, rotulo: "Responsável", valor: <strong data-testid="valor-no">Ana Paula</strong> },
          { icone: CalendarClock, rotulo: "Prazo", valor: "Hoje" },
        ]}
      />,
    );
    const embrulho = screen.getByTestId("valor-no").parentElement as HTMLElement;
    expect(embrulho.classList.contains("texto-truncado")).toBe(false);
    expect(embrulho.classList.contains("truncate")).toBe(true);
  });
});
