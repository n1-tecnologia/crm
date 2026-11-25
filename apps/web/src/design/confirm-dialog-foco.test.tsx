// @vitest-environment jsdom
/**
 * WP1, peça 7: onde o foco entra quando o `ConfirmDialog` abre. O padrão é o
 * de sempre (o 1º campo; sem campo, o Cancelar); `focoInicial="confirmar"` põe
 * o foco no confirmar para Enter confirmar, menos quando ele está desligado.
 */

import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ConfirmDialog } from "./components";

afterEach(() => cleanup());

function Dialogo(props: { readonly focoInicial?: "campo" | "confirmar"; readonly motivo?: string; readonly comCampo?: boolean }) {
  const [texto, setTexto] = useState("");
  return (
    <ConfirmDialog
      open
      title="Enviar a Mensagem"
      description="A Mensagem sai pelo Canal escolhido."
      confirmLabel="Enviar"
      onConfirm={() => {}}
      onCancel={() => {}}
      {...(props.focoInicial ? { focoInicial: props.focoInicial } : {})}
      {...(props.motivo ? { confirmDisabledReason: props.motivo } : {})}
    >
      {props.comCampo ? <input aria-label="Assunto" value={texto} onChange={(evento) => setTexto(evento.target.value)} /> : null}
    </ConfirmDialog>
  );
}

describe("ConfirmDialog, foco inicial", () => {
  it("CF1. padrão, sem campo: o foco vai ao Cancelar (o de hoje)", () => {
    render(<Dialogo />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
  });

  it("CF2. focoInicial=\"confirmar\": o foco vai ao botão de confirmar", () => {
    render(<Dialogo focoInicial="confirmar" />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Enviar" }));
  });

  it("CF3. focoInicial=\"confirmar\" com o confirmar desligado: vale o padrão", () => {
    render(<Dialogo focoInicial="confirmar" motivo="Escreva a Mensagem." />);
    expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
  });

  it("CF4. com um campo e o padrão: o foco vai ao campo", () => {
    render(<Dialogo comCampo />);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Assunto" }));
  });
});

describe("ConfirmDialog, o destrutivo sem volta (segunda passada, U-264)", () => {
  it("CF5. `irreversivel` confirma com o vermelho cheio; o `destructive` sozinho continua o contornado", () => {
    const { unmount } = render(<ConfirmDialog open title="Eliminar de vez?" description="Não tem volta." confirmLabel="Eliminar para sempre" destructive irreversivel onConfirm={() => {}} onCancel={() => {}} />);
    const forte = screen.getByRole("button", { name: "Eliminar para sempre" });
    expect(forte.classList.contains("btn-perigo-forte")).toBe(true);
    expect(forte.classList.contains("btn-perigo")).toBe(false);
    unmount();
    render(<ConfirmDialog open title="Enviar à lixeira?" description="Dá para restaurar." confirmLabel="Enviar à lixeira" destructive onConfirm={() => {}} onCancel={() => {}} />);
    const contornado = screen.getByRole("button", { name: "Enviar à lixeira" });
    expect(contornado.classList.contains("btn-perigo")).toBe(true);
    expect(contornado.classList.contains("btn-perigo-forte")).toBe(false);
  });
});
