// @vitest-environment jsdom
/**
 * Pente fino de 2026-11-24 (U-166, PADRÕES §20) — as contas que a página não
 * esconde: a recém-criada ou recém-mudada (o realce de `useRecente` apaga em
 * 1,5 s, a conta não pode sumir junto), a não confirmada e a aberta no popup.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { Task } from "@n1/dominio/types";

const controle = vi.hoisted(() => ({
  recente: null as string | null,
  naoConfirmados: new Set<string>() as ReadonlySet<string>,
  params: new URLSearchParams(),
}));
vi.mock("@/features/shell/recente", () => ({ useRecente: () => controle.recente }));
vi.mock("@/dados/store", () => ({ useIdsNaoConfirmados: () => controle.naoConfirmados }));
vi.mock("next/navigation", () => ({ useSearchParams: () => controle.params }));

import { useContasAVista } from "./use-contas-a-vista";

afterEach(() => {
  cleanup();
  controle.recente = null;
  controle.naoConfirmados = new Set();
  controle.params = new URLSearchParams();
});

const contas = ["tsk_a", "tsk_b", "tsk_c"].map((id) => ({ id }) as Task);

function Sonda({ ligado = true }: { readonly ligado?: boolean }) {
  const aVista = useContasAVista(contas, ligado);
  return <p data-testid="a-vista">{[...aVista].sort().join(",")}</p>;
}

const lidas = () => screen.getByTestId("a-vista").textContent;

describe("useContasAVista", () => {
  it("a conta recente fica à vista depois que o realce apaga", () => {
    controle.recente = "tsk_b";
    const { rerender } = render(<Sonda />);
    expect(lidas()).toBe("tsk_b");
    controle.recente = null;
    rerender(<Sonda />);
    expect(lidas()).toBe("tsk_b");
  });

  it("a aberta no popup e a não confirmada entram; um id que não é conta desta lista, não", () => {
    controle.params = new URLSearchParams({ tarefa: "tsk_c" });
    controle.naoConfirmados = new Set(["tsk_a", "act_registro_novo"]);
    render(<Sonda />);
    expect(lidas()).toBe("tsk_a,tsk_c");
  });

  it("desligado (o Quadro de uma Lista que não é financeira), nenhuma", () => {
    controle.recente = "tsk_b";
    render(<Sonda ligado={false} />);
    expect(lidas()).toBe("");
  });
});
