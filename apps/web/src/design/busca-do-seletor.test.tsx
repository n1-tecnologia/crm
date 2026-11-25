// @vitest-environment jsdom
/**
 * WP4 do pente fino — a busca do `Select` e do `MultiSelect` pelo teclado (escritor-A-26) e o
 * campo inteiro do `MultiSelect` (escritor-A-30):
 *  - as setas e o Enter do campo de busca andam e escolhem na lista, e o campo diz ao leitor de
 *    tela qual opção está ativa (`aria-activedescendant`, `aria-controls`);
 *  - a busca que filtra devolve o destaque à primeira opção (ele não aponta para uma que sumiu);
 *  - escolher com o foco no painel devolve o foco ao gatilho (não ao <body>);
 *  - um clique no corpo do `MultiSelect` abre a lista; o "Remover" de um chip continua sendo do chip.
 *
 * O jsdom não tem `showPopover`: é o desenho da reserva (`absolute`), o mesmo caminho da suíte.
 */

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MultiSelect, Select, type Option } from "./components";

const OPCOES: readonly Option[] = [
  { value: "a", label: "Alfa" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gama" },
];

afterEach(() => cleanup());

function SelectComBusca({ aoMudar }: { readonly aoMudar: (valor: string) => void }) {
  const [valor, setValor] = useState("");
  return (
    <Select
      value={valor}
      options={OPCOES}
      searchable
      onChange={(v) => {
        setValor(v);
        aoMudar(v);
      }}
    />
  );
}

const busca = () => screen.getByRole("textbox", { name: "Buscar opção" });

describe("Select com busca — o teclado no campo de busca", () => {
  it("seta para baixo e Enter escolhem a opção, e o foco volta ao gatilho", () => {
    const aoMudar = vi.fn();
    render(<SelectComBusca aoMudar={aoMudar} />);
    const gatilho = screen.getByRole("combobox");
    fireEvent.click(gatilho);
    expect(document.activeElement).toBe(busca());

    fireEvent.keyDown(busca(), { key: "ArrowDown" });
    fireEvent.keyDown(busca(), { key: "Enter" });

    expect(aoMudar).toHaveBeenCalledWith("b");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
  });

  it("o campo de busca aponta a lista e a opção ativa, que acompanha as setas", () => {
    render(<SelectComBusca aoMudar={() => {}} />);
    fireEvent.click(screen.getByRole("combobox"));
    const lista = screen.getByRole("listbox");
    expect(busca().getAttribute("aria-controls")).toBe(lista.id);

    const ativaAntes = busca().getAttribute("aria-activedescendant");
    expect(document.getElementById(ativaAntes ?? "")?.textContent).toContain("Alfa");
    fireEvent.keyDown(busca(), { key: "ArrowDown" });
    const ativaDepois = busca().getAttribute("aria-activedescendant");
    expect(document.getElementById(ativaDepois ?? "")?.textContent).toContain("Beta");
  });

  it("filtrar devolve o destaque à primeira opção que sobrou: o Enter escolhe ela", () => {
    const aoMudar = vi.fn();
    render(<SelectComBusca aoMudar={aoMudar} />);
    fireEvent.click(screen.getByRole("combobox"));
    // O destaque desce até a terceira (Gama); a busca deixa só Beta.
    fireEvent.keyDown(busca(), { key: "ArrowDown" });
    fireEvent.keyDown(busca(), { key: "ArrowDown" });
    fireEvent.change(busca(), { target: { value: "Be" } });
    expect(document.getElementById(busca().getAttribute("aria-activedescendant") ?? "")?.textContent).toContain("Beta");

    fireEvent.keyDown(busca(), { key: "Enter" });
    expect(aoMudar).toHaveBeenCalledWith("b");
  });

  it("uma busca sem resultado não aponta opção ativa nenhuma", () => {
    render(<SelectComBusca aoMudar={() => {}} />);
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.change(busca(), { target: { value: "zzz" } });
    expect(busca().hasAttribute("aria-activedescendant")).toBe(false);
  });
});

function MultiComEstado({ aoMudar }: { readonly aoMudar?: (valores: readonly string[]) => void }) {
  const [valores, setValores] = useState<readonly string[]>(["a"]);
  return (
    <MultiSelect
      values={valores}
      options={OPCOES}
      onChange={(v) => {
        setValores(v);
        aoMudar?.(v);
      }}
    />
  );
}

describe("MultiSelect — o campo inteiro abre a lista", () => {
  it("um clique no corpo do campo (no nome de um chip) abre a lista, com o foco na busca", () => {
    render(<MultiComEstado />);
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.click(screen.getByText("Alfa"));
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(document.activeElement).toBe(busca());
  });

  it("o «Remover» de um chip tira o valor e não abre a lista", () => {
    const aoMudar = vi.fn();
    render(<MultiComEstado aoMudar={aoMudar} />);
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(aoMudar).toHaveBeenCalledWith([]);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("na busca do MultiSelect, a seta e o Enter marcam a opção, e a lista continua aberta", () => {
    const aoMudar = vi.fn();
    render(<MultiComEstado aoMudar={aoMudar} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Abrir opções" }));
    fireEvent.keyDown(busca(), { key: "ArrowDown" });
    fireEvent.keyDown(busca(), { key: "Enter" });
    expect(aoMudar).toHaveBeenCalledWith(["a", "b"]);
    expect(screen.getByRole("listbox")).toBeTruthy();
  });
});
