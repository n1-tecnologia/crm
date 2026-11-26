// @vitest-environment jsdom
/**
 * Terceira passada · P3-2 (U-063, a parte 2) — o `<h1>` do cabeçalho de tela tem só o título; o selo é irmão dele.
 *
 * O `CabecalhoDeTela` desenhava o selo DENTRO do `<h1>`, e o nome do título virava "Assistente padrão v1 Assistente
 * padrão" na ficha do Agente e "Etapa de teste Aberto" na do Negócio: o leitor de tela lia o estado como parte do nome.
 * Vale para toda tela com `seal` (o `PageHeader` o repassa; o caso dele mora em
 * `features/shell/trilha-do-cabecalho.test.tsx`, porque o `design/` não importa de `features/`). O grupo do título e
 * do selo é um `div`: com um `span`, todo cabeçalho de tela saía com um `h1` dentro de conteúdo de frase.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CabecalhoDeTela } from "./tela";

afterEach(() => cleanup());

describe("CabecalhoDeTela — o h1 só com o título (U-063)", () => {
  it("o nome do h1 é só o título, e o selo é o irmão seguinte dele, no mesmo grupo do cabeçalho", () => {
    render(
      <CabecalhoDeTela
        titulo="Assistente padrão"
        selo={
          <>
            <span className="pilula">v1</span>
            <span className="selo">Assistente padrão</span>
          </>
        }
        contagem={3}
      />,
    );
    const titulo = screen.getByRole("heading", { level: 1, name: "Assistente padrão" });
    expect(titulo.textContent).toBe("Assistente padrão");
    expect(titulo.querySelector(".pilula, .selo")).toBeNull();
    const versao = screen.getByText("v1");
    expect(titulo.contains(versao)).toBe(false);
    expect(titulo.nextElementSibling).toBe(versao);
    // O grupo do título e do selo leva a letra que o h1 levava (o selo herda como herdava). É um `div`: um `h1`
    // dentro de `span` é HTML fora da norma (o `span` só aceita conteúdo de frase), e o React não avisa.
    const grupo = titulo.parentElement as HTMLElement;
    expect(grupo.tagName).toBe("DIV");
    expect(grupo.parentElement?.tagName).toBe("HEADER");
    expect(grupo.classList.contains("app-md")).toBe(true);
    expect(grupo.style.fontWeight).toBe("600");
    // O h1 corta o título com reticências; a contagem segue fora do grupo, no cabeçalho.
    expect(titulo.classList.contains("truncate")).toBe(true);
    const cabecalho = titulo.closest("header") as HTMLElement;
    expect(cabecalho.contains(screen.getByText("3"))).toBe(true);
    expect(grupo.contains(screen.getByText("3"))).toBe(false);
  });

  it("sem selo, o h1 continua com o título e o grupo não ganha nada a mais", () => {
    render(<CabecalhoDeTela titulo="Minhas Tarefas" />);
    const titulo = screen.getByRole("heading", { level: 1, name: "Minhas Tarefas" });
    expect(titulo.parentElement?.children).toHaveLength(1);
  });

  it("nenhum h1 dentro de um elemento que só aceita conteúdo de frase (o HTML do cabeçalho segue a norma)", () => {
    const { container } = render(<CabecalhoDeTela antes={<span>Trilha</span>} titulo="Etapa de teste" selo={<span className="selo">Aberto</span>} />);
    const titulo = screen.getByRole("heading", { level: 1, name: "Etapa de teste" });
    const deFrase = new Set(["SPAN", "B", "EM", "STRONG", "SMALL", "LABEL", "BUTTON", "P"]);
    for (let no = titulo.parentElement; no && no !== container; no = no.parentElement) expect(deFrase.has(no.tagName), no.tagName).toBe(false);
  });
});
