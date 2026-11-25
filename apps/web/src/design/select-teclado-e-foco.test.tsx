// @vitest-environment jsdom
/**
 * WP6a (U-131, U-143, U-139, U-162), por cima do contrato do WP4 em
 * `busca-do-seletor.test.tsx` (setas e Enter na busca, o destaque que volta à
 * primeira ao filtrar, o foco de volta ao escolher pelo teclado), que este
 * arquivo não repete:
 *  - Home e End ficam com o texto da busca, nunca andam na lista (o contrato do WP4);
 *  - o Esc e o ponteiro também devolvem o foco ao seletor, não ao <body>;
 *  - fechar pelo próprio gatilho (ou pela seta do MultiSelect) também esquece a busca (fusão do WP6);
 *  - a lista sem opção nenhuma não finge uma busca vazia (“”), e o gatilho não aponta opção nenhuma;
 *  - a opção obrigatória de um MultiSelect não tem o × nem sai pela lista.
 *
 * O jsdom não tem `showPopover`: roda o caminho de reserva (o painel `absolute`
 * logo depois do gatilho), o mesmo que a suíte inteira roda.
 */

import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MultiSelect, Select, type Option } from "./components";

afterEach(() => cleanup());

const OPCOES: readonly Option[] = [
  { value: "a", label: "Alfa" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gama" },
];

function SeletorComBusca({ opcoes = OPCOES, semOpcoes }: { readonly opcoes?: readonly Option[]; readonly semOpcoes?: string }) {
  const [valor, setValor] = useState("");
  return (
    <>
      <label htmlFor="sel">Coleção</label>
      <Select id="sel" value={valor} onChange={setValor} options={opcoes} searchable {...(semOpcoes ? { semOpcoes } : {})} />
      <output data-testid="valor">{valor}</output>
    </>
  );
}

const abrir = () => {
  fireEvent.click(screen.getByRole("combobox", { name: "Coleção" }));
  return screen.getByRole("textbox", { name: "Buscar opção" });
};

const destacada = () => document.querySelector('[role="option"][data-highlighted]')?.textContent;

describe("Select com busca — o foco não se perde (U-131, U-143)", () => {
  it("Home e End ficam com o texto da busca: o destaque não anda", () => {
    render(<SeletorComBusca />);
    const busca = abrir();
    fireEvent.keyDown(busca, { key: "ArrowDown" });
    expect(destacada()).toBe("Beta");
    fireEvent.keyDown(busca, { key: "End" });
    expect(destacada()).toBe("Beta");
    fireEvent.keyDown(busca, { key: "Home" });
    expect(destacada()).toBe("Beta");
  });

  it("Esc fecha a lista e o foco volta ao seletor, não ao <body>", () => {
    render(<SeletorComBusca />);
    const busca = abrir();
    busca.focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Coleção" }));
  });

  it("o Esc esquece a busca: reabrir mostra a lista inteira", () => {
    render(<SeletorComBusca />);
    const busca = abrir();
    fireEvent.change(busca, { target: { value: "gam" } });
    fireEvent.keyDown(busca, { key: "Escape" });
    const deNovo = abrir();
    expect((deNovo as HTMLInputElement).value).toBe("");
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("fechar pelo gatilho esquece a busca: reabrir mostra a lista inteira", () => {
    render(<SeletorComBusca />);
    const busca = abrir();
    fireEvent.change(busca, { target: { value: "gam" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.click(screen.getByRole("combobox", { name: "Coleção" }));
    expect(screen.queryByRole("listbox")).toBeNull();
    // O foco que estava na busca volta ao gatilho, não ao <body>.
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Coleção" }));
    const deNovo = abrir();
    expect((deNovo as HTMLInputElement).value).toBe("");
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("escolher com o ponteiro também devolve o foco ao seletor", () => {
    render(<SeletorComBusca />);
    abrir();
    const gama = screen.getByRole("option", { name: "Gama" });
    gama.focus();
    fireEvent.click(gama);
    expect(screen.getByTestId("valor").textContent).toBe("c");
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Coleção" }));
  });
});

describe("Select — lista vazia não é busca vazia (U-139)", () => {
  it("sem opção nenhuma, diz que não há opção, sem as aspas vazias", () => {
    render(<SeletorComBusca opcoes={[]} />);
    abrir();
    expect(screen.getByText("Nenhuma opção disponível.")).toBeTruthy();
    expect(screen.queryByText(/corresponde a “”/)).toBeNull();
  });

  it("sem opção nenhuma e com `semOpcoes`, diz o que quem chama sabe", () => {
    render(<SeletorComBusca opcoes={[]} semOpcoes="A plataforma ainda não tem Habilidades para copiar." />);
    abrir();
    expect(screen.getByText("A plataforma ainda não tem Habilidades para copiar.")).toBeTruthy();
  });

  it("com opções e busca sem resultado, diz o termo buscado", () => {
    render(<SeletorComBusca />);
    const busca = abrir();
    fireEvent.change(busca, { target: { value: "zeta" } });
    expect(screen.getByText("Nenhuma opção corresponde a “zeta”.")).toBeTruthy();
  });

  it("sem busca e sem opção, o gatilho aberto não aponta opção nenhuma (o foco fica nele)", () => {
    render(
      <>
        <label htmlFor="qualificacao">Qualificação</label>
        <Select id="qualificacao" value="" onChange={() => {}} options={[]} semOpcoes="O Catálogo ainda não tem Qualificação." />
      </>,
    );
    const gatilho = screen.getByRole("combobox", { name: "Qualificação" });
    fireEvent.click(gatilho);
    expect(gatilho.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("O Catálogo ainda não tem Qualificação.")).toBeTruthy();
    expect(gatilho.hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("sem busca e com opção, o gatilho aberto aponta a opção ativa, que existe", () => {
    render(
      <>
        <label htmlFor="qualificacao">Qualificação</label>
        <Select id="qualificacao" value="" onChange={() => {}} options={OPCOES} />
      </>,
    );
    const gatilho = screen.getByRole("combobox", { name: "Qualificação" });
    fireEvent.click(gatilho);
    expect(document.getElementById(gatilho.getAttribute("aria-activedescendant") ?? "")?.textContent).toContain("Alfa");
  });
});

describe("Select — o detalhe não esconde o nome", () => {
  it("o detalhe longo é quem corta (até 45 % da linha), com o texto inteiro à mão", () => {
    render(<SeletorComBusca opcoes={[{ value: "h", label: "Triagem de mensagem recebida", detail: "v1 · escrita irreversível · da plataforma" }]} />);
    abrir();
    const detalhe = screen.getByText("v1 · escrita irreversível · da plataforma");
    expect(detalhe.className).toContain("max-w-[45%]");
    expect(detalhe.className).toContain("truncate");
    expect(detalhe.className).not.toContain("shrink-0");
    expect(screen.getByText("Triagem de mensagem recebida").className).toContain("flex-1");
  });
});

function AcoesDaConcessao() {
  const [valores, setValores] = useState<readonly string[]>(["ver"]);
  return (
    <>
      <label htmlFor="acoes">Ações</label>
      <MultiSelect
        id="acoes"
        values={valores}
        onChange={setValores}
        options={[
          { value: "ver", label: "ver", disabledReason: "Obrigatória: sem ela não há consulta." },
          { value: "criar", label: "criar" },
          { value: "editar", label: "editar" },
        ]}
      />
      <output data-testid="acoes">{valores.join(",")}</output>
    </>
  );
}

describe("MultiSelect — a opção obrigatória fica, e o foco não se perde (U-162, U-131)", () => {
  it("o chip da obrigatória não tem o ×, e a lista não a tira", () => {
    render(<AcoesDaConcessao />);
    expect(screen.queryAllByRole("button", { name: "Remover" })).toHaveLength(0);
    fireEvent.click(screen.getByRole("combobox"));
    const ver = screen.getByRole("option", { name: "ver" });
    expect(ver.getAttribute("aria-disabled")).toBe("true");
    expect(ver.getAttribute("title")).toBe("Obrigatória: sem ela não há consulta.");
    fireEvent.click(ver);
    expect(screen.getByTestId("acoes").textContent).toBe("ver");
  });

  it("o Enter na obrigatória destacada não a desmarca; na seguinte, marca", () => {
    render(<AcoesDaConcessao />);
    fireEvent.click(screen.getByRole("combobox"));
    const busca = screen.getByRole("textbox", { name: "Buscar opção" });
    fireEvent.keyDown(busca, { key: "Enter" });
    expect(screen.getByTestId("acoes").textContent).toBe("ver");
    fireEvent.keyDown(busca, { key: "ArrowDown" });
    fireEvent.keyDown(busca, { key: "Enter" });
    expect(screen.getByTestId("acoes").textContent).toBe("ver,criar");
  });

  it("Esc na busca fecha a lista e devolve o foco ao campo, não ao <body>", () => {
    render(<AcoesDaConcessao />);
    fireEvent.click(screen.getByRole("combobox"));
    const busca = screen.getByRole("textbox", { name: "Buscar opção" });
    busca.focus();
    fireEvent.keyDown(busca, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });

  it("tirar uma ação pelo × devolve o foco ao campo", () => {
    render(<AcoesDaConcessao />);
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "editar" }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    const remover = screen.getByRole("button", { name: "Remover" });
    remover.focus();
    fireEvent.click(remover);
    expect(screen.getByTestId("acoes").textContent).toBe("ver");
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
  });

  it("sem opção nenhuma, diz o que quem chama sabe (`semOpcoes`), e a seta não aponta opção nenhuma", () => {
    render(<MultiSelect values={[]} onChange={() => {}} options={[]} semOpcoes="Nenhuma Ferramenta conectada." />);
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.getByText("Nenhuma Ferramenta conectada.")).toBeTruthy();
    expect(screen.getByRole("combobox").hasAttribute("aria-activedescendant")).toBe(false);
  });

  it("fechar pela seta esquece a busca: reabrir mostra a lista inteira", () => {
    render(<AcoesDaConcessao />);
    const seta = screen.getByRole("combobox");
    fireEvent.click(seta);
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar opção" }), { target: { value: "edi" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.click(seta);
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(seta);
    fireEvent.click(seta);
    expect((screen.getByRole("textbox", { name: "Buscar opção" }) as HTMLInputElement).value).toBe("");
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });
});
