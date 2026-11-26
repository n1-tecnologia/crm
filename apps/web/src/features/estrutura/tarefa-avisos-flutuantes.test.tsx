// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-239, a parte da ficha da Tarefa) — os avisos da ficha flutuam no pé do corpo, como nas fichas
 * do CRM, na Lista, na Pasta e no Espaço: dentro de `.avisos-flutuantes`, filho direto do `.corpo-de-tela`. No fluxo, o
 * aviso grudava no topo da ficha e empurrava a linha Datas uns 58 px enquanto se digitava a data, e o X tinha 14 por
 * 20 px (o alvo de 24 px só vale dentro da camada). Texto, expiração e ações (o "Desfazer") não mudam. Na página e no
 * popup; o erro também.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { TaskPanel } from "@/features/estrutura/task-panel";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;
let tarefa: Task;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  tarefa = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => ({
      tipo: "estado",
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

async function montar(modo: "pagina" | "popup") {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        {modo === "popup" ? <TaskPanel taskId={tarefa.id} onClose={() => {}} /> : <TarefaCompleta taskId={tarefa.id} modo="pagina" />}
      </StoreProvider>,
    );
  });
}

/** A camada dos avisos: filha direta do corpo da ficha. */
function camadaDoAviso(texto: string | RegExp): HTMLElement {
  const aviso = screen.getByText(texto).closest(".aviso") as HTMLElement;
  expect(aviso, "o aviso está na tela").not.toBeNull();
  const camada = aviso.closest(".avisos-flutuantes") as HTMLElement;
  expect(camada, "o aviso mora na camada flutuante").not.toBeNull();
  expect(camada.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  return camada;
}

async function enviarALixeira() {
  fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
  fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira" }));
  await act(async () => {
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Enviar à lixeira" }));
  });
}

describe("os avisos da ficha da Tarefa flutuam (U-239)", () => {
  for (const modo of ["pagina", "popup"] as const) {
    it(`${modo === "pagina" ? "na página" : "no popup"}: o aviso de enviar à lixeira, com «Desfazer», mora na camada flutuante`, async () => {
      await montar(modo);
      await enviarALixeira();
      const camada = camadaDoAviso(/^Tarefa enviada à lixeira\./);
      expect(within(camada).getByRole("button", { name: "Desfazer" })).toBeTruthy();
      expect(within(camada).getByRole("button", { name: "Dispensar aviso" })).toBeTruthy();
    });
  }

  it("na linha Datas (a que o aviso empurrava): o «Vencimento alterado.» e o erro do início depois do vencimento moram na camada", async () => {
    tarefa.dueDate = { form: "civilDay", value: "2099-12-04" };
    delete (tarefa as { startDate?: Task["startDate"] }).startDate;
    await montar("pagina");
    fireEvent.click(screen.getByRole("button", { name: /^Datas\b/ }));

    const vencimento = screen.getByLabelText("Data de vencimento") as HTMLInputElement;
    act(() => vencimento.focus());
    fireEvent.change(vencimento, { target: { value: "2099-12-10" } });
    fireEvent.keyDown(vencimento, { key: "Enter" });
    camadaDoAviso("Vencimento alterado.");

    // O domínio recusa o início depois do vencimento: o erro também flutua, e a linha Datas não anda.
    const inicio = screen.getByLabelText("Data de início") as HTMLInputElement;
    act(() => inicio.focus());
    fireEvent.change(inicio, { target: { value: "2099-12-31" } });
    fireEvent.keyDown(inicio, { key: "Enter" });
    const camada = camadaDoAviso(/O início não pode ficar depois do vencimento/);
    expect(within(camada).getByRole("alert")).toBeTruthy();
    // Nenhum aviso no fluxo do corpo, fora da camada.
    expect(document.querySelectorAll(".corpo-de-tela > .aviso")).toHaveLength(0);
  });
});
