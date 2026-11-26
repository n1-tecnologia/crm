// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (r2-escritor-a-2-04) — a ficha da Tarefa não larga o foco no `<body>`:
 *  - Restaurar pela faixa da lixeira (ou pelo "Desfazer" do aviso de lixeira) tira da tela o botão clicado: o foco vai ao
 *    título (o botão do `h1`). Restaurar pelo ⋯ deixa o foco no ⋯, que fica;
 *  - o "+" "Definir Recorrência" e o "+" "Acrescentar Dependência" saem da régua no mesmo clique: o foco vai ao "Repetir"
 *    e ao seletor "Esta Tarefa" do formulário da Dependência.
 *
 * Arquivo próprio para não cruzar com os testes da ficha que o P3-5 edita.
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

const LISTA = "lst_prospeccao";

let state: DataState;
let dono: string;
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
  dono = state.workspace.ownerMemberId;
  tarefa = state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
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

async function montar(modo: "pagina" | "popup" = "pagina") {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        {modo === "popup" ? <TaskPanel taskId={tarefa.id} onClose={() => {}} /> : <TarefaCompleta taskId={tarefa.id} modo="pagina" />}
      </StoreProvider>,
    );
  });
}

/** Põe a Tarefa na lixeira pelo estado próprio, como o domínio deixaria. */
function naLixeira(task: Task) {
  task.lifecycle = "naLixeira";
  (task as { lifecycleBeforeTrash?: string }).lifecycleBeforeTrash = "ativo";
  (task as { trashedAt?: string }).trashedAt = "2026-11-20T10:00:00.000Z";
}

/** Clica com o foco no botão, como quem usa o teclado. */
async function clicar(botao: HTMLElement) {
  act(() => botao.focus());
  await act(async () => {
    fireEvent.click(botao);
  });
}

/** O botão do título da ficha (o `h1` com o botão que edita dentro; na página, o cabeçalho tem outro `h1`). */
const botaoDoTitulo = () =>
  screen
    .getAllByRole("heading", { level: 1 })
    .map((titulo) => titulo.querySelector("button"))
    .find((botao): botao is HTMLButtonElement => botao !== null);

describe("restaurar leva o foco ao título (r2-escritor-a-2-04)", () => {
  it("Restaurar pela faixa da lixeira leva o foco ao título (a faixa sai com o botão)", async () => {
    naLixeira(tarefa);
    await montar();
    const faixa = screen.getByText(/Esta Tarefa está na lixeira e é só leitura/).closest("[role=status]") as HTMLElement;
    await clicar(within(faixa).getByRole("button", { name: "Restaurar" }));
    expect(screen.queryByText(/Esta Tarefa está na lixeira e é só leitura/)).toBeNull();
    expect(document.activeElement).toBe(botaoDoTitulo());
  });

  it("no popup também: o foco fica dentro do diálogo, no título", async () => {
    naLixeira(tarefa);
    await montar("popup");
    const dialogo = screen.getByRole("dialog", { name: tarefa.title });
    const faixa = within(dialogo).getByText(/Esta Tarefa está na lixeira e é só leitura/).closest("[role=status]") as HTMLElement;
    await clicar(within(faixa).getByRole("button", { name: "Restaurar" }));
    expect(document.activeElement).toBe(botaoDoTitulo());
    expect(dialogo.contains(document.activeElement)).toBe(true);
  });

  it("o «Desfazer» do aviso de lixeira também leva o foco ao título", async () => {
    await montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Enviar à lixeira" }));
    });
    await clicar(screen.getByRole("button", { name: "Desfazer" }));
    expect(screen.queryByText(/Esta Tarefa está na lixeira e é só leitura/)).toBeNull();
    expect(document.activeElement).toBe(botaoDoTitulo());
  });

  it("Restaurar pelo ⋯ deixa o foco no ⋯ (ele fica na tela)", async () => {
    naLixeira(tarefa);
    await montar();
    const acoes = screen.getAllByRole("button", { name: "Ações" })[0]!;
    act(() => acoes.focus());
    fireEvent.click(acoes);
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Restaurar da lixeira" }));
    });
    expect(screen.queryByText(/Esta Tarefa está na lixeira e é só leitura/)).toBeNull();
    expect(document.activeElement).toBe(acoes);
  });
});

describe("o «+» da régua leva o foco ao que ele abriu (r2-escritor-a-2-04)", () => {
  it("o «+» «Definir Recorrência» leva o foco ao «Repetir»", async () => {
    tarefa.dueDate = { form: "civilDay", value: "2099-12-04" };
    delete (tarefa as { recurrence?: Task["recurrence"] }).recurrence;
    state.lists = state.lists.map((l) => (l.id === LISTA ? { ...l, features: { ...(l.features ?? {}), recorrencia: true } } : l));
    await montar();
    await clicar(screen.getByRole("button", { name: "Definir Recorrência" }));
    expect(screen.queryByRole("button", { name: "Definir Recorrência" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Repetir" }));
  });

  it("o «+» «Acrescentar Dependência» leva o foco ao seletor «Esta Tarefa»", async () => {
    tarefa.dependencies = [];
    state.lists = state.lists.map((l) => (l.id === LISTA ? { ...l, features: { ...(l.features ?? {}), dependencias: true } } : l));
    await montar();
    await clicar(screen.getByRole("button", { name: "Acrescentar Dependência" }));
    expect(screen.queryByRole("button", { name: "Acrescentar Dependência" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Esta Tarefa" }));
  });
});
