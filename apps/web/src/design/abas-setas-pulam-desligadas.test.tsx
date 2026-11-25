// @vitest-environment jsdom
/**
 * Fechamento · Frente C (U-004): `Abas` com `setasPulamDesligadas`. As setas, Home e End pulam a aba desligada, em
 * círculo, e o Tab nunca cai numa (sem a ativa na fileira, vai à primeira ligada); o motivo dela continua na descrição.
 * Sem a prop, o contrato do WP1 (a desligada é navegável, `abas-novas.test.tsx`, AN1) não muda.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Abas, type Aba } from "./basicos";

afterEach(() => cleanup());

const MOTIVO = "Este Contato não tem E-mail.";
const ABAS: readonly Aba[] = [
  { chave: "a", rotulo: "Alfa", desligadoPor: MOTIVO },
  { chave: "b", rotulo: "Beta" },
  { chave: "c", rotulo: "Gama", desligadoPor: MOTIVO },
  { chave: "d", rotulo: "Delta" },
  { chave: "e", rotulo: "Épsilon", desligadoPor: MOTIVO },
];

const aba = (nome: string) => screen.getByRole("tab", { name: nome });

describe("Abas com setasPulamDesligadas", () => {
  it("as setas andam só pelas ligadas, em círculo; Home e End vão às pontas ligadas", () => {
    const aoTrocar = vi.fn();
    render(<Abas abas={ABAS} ativa="b" aoTrocar={aoTrocar} ativacao="manual" setasPulamDesligadas />);
    act(() => aba("Beta").focus());

    fireEvent.keyDown(aba("Beta"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(aba("Delta"));
    // Depois de Delta vem Épsilon (desligada): a seta volta ao começo e pula Alfa (desligada).
    fireEvent.keyDown(aba("Delta"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(aba("Beta"));
    fireEvent.keyDown(aba("Beta"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(aba("Delta"));

    fireEvent.keyDown(aba("Delta"), { key: "Home" });
    expect(document.activeElement).toBe(aba("Beta"));
    fireEvent.keyDown(aba("Beta"), { key: "End" });
    expect(document.activeElement).toBe(aba("Delta"));
    // Na ativação manual as setas só movem o foco.
    expect(aoTrocar).not.toHaveBeenCalled();

    // A desligada continua na fileira, com o motivo na descrição (e na Dica, no ponteiro).
    const alfa = aba("Alfa");
    expect(alfa.getAttribute("aria-disabled")).toBe("true");
    expect(alfa.tabIndex).toBe(-1);
    expect(document.getElementById(alfa.getAttribute("aria-describedby") ?? "")?.textContent).toBe(MOTIVO);
  });

  it("sem a ativa na fileira, o Tab cai na primeira LIGADA, não na primeira aba", () => {
    render(<Abas abas={ABAS} ativa="z" aoTrocar={() => {}} setasPulamDesligadas />);
    expect(screen.getAllByRole("tab").filter((t) => t.tabIndex === 0)).toEqual([aba("Beta")]);
  });

  it("a ativa desligada continua com o Tab (é a aba da vez), e a seta sai dela para uma ligada", () => {
    render(<Abas abas={ABAS} ativa="c" aoTrocar={() => {}} ativacao="manual" setasPulamDesligadas />);
    expect(aba("Gama").tabIndex).toBe(0);
    act(() => aba("Gama").focus());
    fireEvent.keyDown(aba("Gama"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(aba("Delta"));
  });

  it("sem a prop, nada muda: a seta para na desligada (o contrato do WP1)", () => {
    render(<Abas abas={ABAS} ativa="b" aoTrocar={() => {}} ativacao="manual" />);
    act(() => aba("Beta").focus());
    fireEvent.keyDown(aba("Beta"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(aba("Gama"));
    fireEvent.keyDown(aba("Gama"), { key: "Home" });
    expect(document.activeElement).toBe(aba("Alfa"));
  });
});
