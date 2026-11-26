// @vitest-environment jsdom
/**
 * Terceira passada · P3-1 (r2-trabalho-1-2-01): o `EmptyState` que É a página (o link público que não abre mais) tem o
 * título como cabeçalho, pela prop `nivelDoTitulo`. Sem a prop, o título continua o `<p>` de sempre: todo vazio dentro
 * de uma tela que já tem o seu `h1` fica como era.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { EmptyState } from "./components";

afterEach(() => cleanup());

describe("EmptyState: o nível do título", () => {
  it("EV1. sem a prop, o título é um parágrafo, e não há cabeçalho", () => {
    render(<EmptyState title="Nenhuma Tarefa nesta Lista." hint="Crie a primeira pelo botão acima." />);
    expect(screen.getByText("Nenhuma Tarefa nesta Lista.").tagName).toBe("P");
    expect(screen.queryByRole("heading")).toBeNull();
  });

  it("EV2. com `nivelDoTitulo`, o título é o cabeçalho daquele nível, com as mesmas classes do parágrafo", () => {
    for (const nivel of [1, 2, 3] as const) {
      const { unmount } = render(<EmptyState title="Link indisponível" hint="Peça um novo a quem o enviou." nivelDoTitulo={nivel} />);
      const titulo = screen.getByRole("heading", { level: nivel, name: "Link indisponível" });
      expect(titulo.tagName).toBe(`H${nivel}`);
      expect(titulo.className).toBe("app-md");
      // A dica continua parágrafo.
      expect(screen.getByText("Peça um novo a quem o enviou.").tagName).toBe("P");
      unmount();
    }
    render(<EmptyState compact title="Sem Documentos." nivelDoTitulo={2} />);
    expect(screen.getByRole("heading", { level: 2, name: "Sem Documentos." }).className).toBe("app-base");
  });
});
