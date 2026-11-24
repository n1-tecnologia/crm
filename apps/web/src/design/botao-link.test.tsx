// @vitest-environment jsdom
/**
 * WP1, peça 5: o botão com cara de link (`Button variant="link"`), o `ref` do
 * `Button` e o link com cara de botão (`BotaoLink`).
 */

import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BotaoLink, Button } from "./components";

afterEach(() => cleanup());

describe("Button variant=\"link\"", () => {
  it("BL1. veste .btn e .btn-link, sem o alvo de toque; desligado segue o contrato de sempre", () => {
    const aoClicar = vi.fn();
    render(
      <>
        <Button variant="link" onClick={aoClicar}>
          Limpar filtros
        </Button>
        <Button variant="link" onClick={aoClicar} disabled disabledReason="Nenhum filtro ligado.">
          Criar Negócio
        </Button>
      </>,
    );
    const ativo = screen.getByRole("button", { name: "Limpar filtros" });
    expect(ativo.classList.contains("btn")).toBe(true);
    expect(ativo.classList.contains("btn-link")).toBe(true);
    expect(ativo.classList.contains("alvo-toque")).toBe(false);
    fireEvent.click(ativo);
    expect(aoClicar).toHaveBeenCalledTimes(1);

    const desligado = screen.getByRole("button", { name: "Criar Negócio" });
    expect(desligado.getAttribute("aria-disabled")).toBe("true");
    const motivo = document.getElementById(desligado.getAttribute("aria-describedby") ?? "");
    expect(motivo?.textContent).toBe("Nenhum filtro ligado.");
    fireEvent.click(desligado);
    expect(aoClicar).toHaveBeenCalledTimes(1);
  });

  it("as outras variantes continuam com o alvo de toque", () => {
    render(<Button variant="primary">Salvar</Button>);
    const salvar = screen.getByRole("button", { name: "Salvar" });
    expect(salvar.className).toBe("btn alvo-toque btn-solido");
  });

  it("BL2. o ref chega ao <button>", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Confirmar</Button>);
    expect(ref.current).toBe(screen.getByRole("button", { name: "Confirmar" }));
  });
});

describe("BotaoLink", () => {
  it("BL3. interno é um <a href> com a classe do botão; externo abre noutra aba", () => {
    render(
      <>
        <BotaoLink href="/crm/negocios" size="sm" variant="primary">
          Abrir Negócios
        </BotaoLink>
        <BotaoLink href="/f/segredo" externo>
          Abrir formulário
        </BotaoLink>
      </>,
    );
    const interno = screen.getByRole("link", { name: "Abrir Negócios" });
    expect(interno.getAttribute("href")).toBe("/crm/negocios");
    expect(interno.classList.contains("btn")).toBe(true);
    expect(interno.classList.contains("btn-solido")).toBe(true);
    expect(interno.classList.contains("btn-sm")).toBe(true);
    expect(interno.hasAttribute("target")).toBe(false);

    const externo = screen.getByRole("link", { name: "Abrir formulário" });
    expect(externo.getAttribute("target")).toBe("_blank");
    expect(externo.getAttribute("rel")).toBe("noreferrer");
    expect(externo.classList.contains("btn-fantasma")).toBe(true);
    expect(externo.classList.contains("btn-sm")).toBe(false);
  });

  it("variant=\"link\" num BotaoLink também dispensa o alvo de toque", () => {
    render(
      <BotaoLink href="/crm/contatos" variant="link">
        Ver Contatos
      </BotaoLink>,
    );
    const link = screen.getByRole("link", { name: "Ver Contatos" });
    expect(link.classList.contains("btn-link")).toBe(true);
    expect(link.classList.contains("alvo-toque")).toBe(false);
  });
});
