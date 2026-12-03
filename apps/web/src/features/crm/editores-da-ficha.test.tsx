// @vitest-environment jsdom
/**
 * U-121 (segunda passada): os editores de Endereços e de Campos adicionais. O Tipo do endereço nasce pelo dono
 * (Comercial na Empresa), "Adicionar" leva o foco ao primeiro campo de texto da linha nova, a linha nova diz que
 * ainda não foi salva e sai por "Cancelar", e remover ou cancelar devolve o foco ao "Adicionar".
 */

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { CamposAdicionais, Endereco } from "@n1/dominio/crm/comum";
import { EditorDeCamposAdicionais } from "./editor-de-campos-adicionais";
import { EditorDeEnderecos } from "./editor-de-enderecos";

afterEach(() => {
  cleanup();
});

/** O editor com o rascunho guardado, como a ficha faz. */
function Enderecos({ inicial, tipoPadrao }: { readonly inicial: readonly Endereco[]; readonly tipoPadrao?: "comercial" | "residencial" }) {
  const [lista, setLista] = useState<readonly Endereco[]>(inicial);
  return <EditorDeEnderecos valor={lista} onChange={setLista} {...(tipoPadrao ? { tipoPadrao } : {})} />;
}

function Campos({ inicial, onChange }: { readonly inicial: CamposAdicionais; readonly onChange?: (campos: CamposAdicionais) => void }) {
  const [campos, setCampos] = useState<CamposAdicionais>(inicial);
  return (
    <EditorDeCamposAdicionais
      valor={campos}
      onChange={(proximos) => {
        setCampos(proximos);
        onChange?.(proximos);
      }}
    />
  );
}

describe("EditorDeEnderecos (U-121)", () => {
  it("na Empresa o endereço novo nasce Comercial, com o foco no Logradouro, e sai por Cancelar devolvendo o foco", () => {
    render(<Enderecos inicial={[]} tipoPadrao="comercial" />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar endereço" }));

    expect(screen.getByRole("combobox", { name: "Tipo de endereço" }).textContent).toContain("Comercial");
    expect(document.activeElement).toBe(screen.getByLabelText("Logradouro"));
    expect(screen.getByText("Novo, ainda não salvo")).toBeTruthy();
    // A linha nova não tem "Remover endereço 1": a saída dela é Cancelar.
    expect(screen.queryByRole("button", { name: "Remover endereço 1" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar o endereço 1" }));
    expect(screen.queryByLabelText("Logradouro")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar endereço" }));
  });

  it("no Contato o padrão continua Residencial; remover um endereço salvo devolve o foco ao Adicionar endereço", () => {
    render(<Enderecos inicial={[{ rotulo: "comercial", principal: true, logradouro: "Rua A" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar endereço" }));
    const tipos = screen.getAllByRole("combobox", { name: "Tipo de endereço" });
    expect(tipos[1]?.textContent).toContain("Residencial");

    const salvo = screen.getByRole("button", { name: "Remover endereço 1" });
    salvo.focus();
    fireEvent.click(salvo);
    expect(screen.getAllByLabelText("Logradouro")).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar endereço" }));
    // Sobrou só a linha nova, que segue nova (o Cancelar é dela).
    const nova = screen.getByText("Novo, ainda não salvo").closest("[data-linha-nova]") as HTMLElement;
    expect(within(nova).getByRole("button", { name: "Cancelar o endereço 1" })).toBeTruthy();
  });
});

describe("O Cancelar da linha nova diz qual linha (revisão da segunda passada, a regra do U-185)", () => {
  it("duas linhas novas de endereço não são \"Cancelar, Cancelar\": cada uma diz a posição, e o Cancelar segue à vista", () => {
    render(<Enderecos inicial={[{ rotulo: "comercial", principal: true, logradouro: "Rua A" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar endereço" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar endereço" }));
    const segunda = screen.getByRole("button", { name: "Cancelar o endereço 2" });
    const terceira = screen.getByRole("button", { name: "Cancelar o endereço 3" });
    // O texto à vista continua "Cancelar"; o complemento é só do leitor de tela.
    expect(segunda.querySelector(".sr-only")?.textContent).toBe("o endereço 2");
    expect(terceira.textContent).toBe("Cancelar o endereço 3");
    expect(screen.getByRole("button", { name: "Remover endereço 1" })).toBeTruthy();
  });

  it("duas linhas novas de campo também: \"Cancelar o campo 1\" e \"Cancelar o campo 2\"", () => {
    render(<Campos inicial={{}} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar campo" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar campo" }));
    expect(screen.getByRole("button", { name: "Cancelar o campo 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar o campo 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancelar" })).toBeNull();
  });
});

describe("EditorDeCamposAdicionais (U-121)", () => {
  it("Adicionar campo leva o foco ao Nome do campo, a linha nova sai por Cancelar e o foco volta ao Adicionar campo", () => {
    const onChange = vi.fn();
    render(<Campos inicial={{ signo: "leão" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar campo" }));
    const nomes = screen.getAllByLabelText("Nome do campo");
    expect(document.activeElement).toBe(nomes[1]);
    expect(screen.getByRole("button", { name: "Remover campo 1" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remover campo 2" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar o campo 2" }));
    expect(screen.getAllByLabelText("Nome do campo")).toHaveLength(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar campo" }));
    expect(onChange).toHaveBeenLastCalledWith({ signo: "leão" });
  });
});
