// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BarraDoEditor } from "./barra-do-editor";

afterEach(cleanup);

const ROTULOS = ["Título", "Negrito", "Itálico", "Lista", "Lista numerada", "Link"];
const FORMATOS = ["titulo", "negrito", "italico", "lista", "listaNumerada", "link"];

describe("BarraDoEditor", () => {
  it("desenha seis botões type=button, na ordem, com aria-label e title", () => {
    render(<BarraDoEditor onFormatar={() => {}} />);
    expect(screen.getByRole("toolbar", { name: "Formatação" })).not.toBeNull();
    const botoes = screen.getAllByRole("button");
    expect(botoes.map((b) => b.getAttribute("aria-label"))).toEqual(ROTULOS);
    expect(botoes.map((b) => b.getAttribute("title"))).toEqual(ROTULOS);
    for (const b of botoes) expect(b.getAttribute("type")).toBe("button");
  });

  it("clicar chama onFormatar com o formato do botão", () => {
    const onFormatar = vi.fn();
    render(<BarraDoEditor onFormatar={onFormatar} />);
    for (const b of screen.getAllByRole("button")) fireEvent.click(b);
    expect(onFormatar.mock.calls.map((c) => c[0])).toEqual(FORMATOS);
  });

  it("mousedown no botão tem preventDefault: o campo não perde foco nem seleção", () => {
    render(<BarraDoEditor onFormatar={() => {}} />);
    for (const b of screen.getAllByRole("button")) {
      const evento = createEvent.mouseDown(b);
      fireEvent(b, evento);
      expect(evento.defaultPrevented).toBe(true);
    }
  });

  it("desabilitada: nenhum botão age", () => {
    const onFormatar = vi.fn();
    render(<BarraDoEditor onFormatar={onFormatar} desabilitada />);
    for (const b of screen.getAllByRole("button")) {
      expect((b as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(onFormatar).not.toHaveBeenCalled();
  });
});
