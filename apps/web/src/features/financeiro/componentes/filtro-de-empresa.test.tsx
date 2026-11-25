// @vitest-environment jsdom
/**
 * U-179 — o filtro de Empresa do Plano de contas fala com os nomes do N1 (os
 * mesmos do Campo Empresa de Contas a pagar) e não oferece "Todas", que nesta
 * tela não serve. O valor técnico continua o que a api aceita.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const roteador = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => roteador,
  useSearchParams: () => new URLSearchParams(),
}));

import { EMPRESAS, FiltroDeEmpresa, rotuloDaEmpresa } from "./filtro-de-empresa";

afterEach(() => {
  cleanup();
  roteador.replace.mockClear();
});

describe("FiltroDeEmpresa", () => {
  it("os rótulos são os nomes da Empresa no N1, achados pelo banco de categorias", () => {
    expect(rotuloDaEmpresa("tria")).toBe("Tria Company");
    expect(rotuloDaEmpresa("finq")).toBe("Konq Intermediações");
    expect(rotuloDaEmpresa("pf")).toBe("Marcos Paulo");
    expect(EMPRESAS.map((e) => e.value)).toEqual(["tria", "finq", "pf", "exo_loteamentos", "exo_participacoes", "oliveira_participacoes"]);
  });

  it("sem 'Todas as Empresas': o placeholder pede a escolha, e escolher põe o valor técnico na URL", () => {
    render(
      <>
        <label htmlFor="empresa">Empresa</label>
        <FiltroDeEmpresa id="empresa" />
      </>,
    );
    const filtro = screen.getByRole("combobox", { name: "Empresa" });
    expect(filtro.textContent).toContain("Escolher a Empresa");
    fireEvent.click(filtro);
    expect(screen.queryByRole("option", { name: "Todas as Empresas" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Tria Company" }));
    expect(roteador.replace).toHaveBeenCalledWith("?empresa=tria", { scroll: false });
  });
});
