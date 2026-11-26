// @vitest-environment jsdom
/**
 * Terceira passada · P3-2 (U-017, decisão do dono) — Minhas Tarefas › "Atribuídas a mim" com as abertas primeiro e as
 * fechadas depois, da que venceu por último para a mais antiga.
 *
 * A r2 abriu a aba com 1.678 Tarefas numa ordem só, por vencimento: as contas "recebido · fechado" de 01/01/2024 vinham
 * antes de qualquer Tarefa aberta. A aba continua dizendo tudo o que é da pessoa (as mesmas Tarefas, a mesma contagem;
 * o domínio não muda); só a ordem muda, e as fechadas seguem depois das abertas também em Prioridade e em Título.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { effectiveLifecycleOfTask, isTerminalCategory, memberSeesTask, statusCategory } from "@n1/dominio/derive";
import { recortesDeTarefas } from "@n1/dominio/recortes-de-tarefas";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import TarefasPage from "./page";

const navegacao = vi.hoisted(() => ({ params: new URLSearchParams("recorte=minhas"), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas",
  useRouter: () => ({ replace: navegacao.replace, push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => navegacao.params,
}));

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

let state: DataState;
let membro: string;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  navegacao.params = new URLSearchParams("recorte=minhas");
  state = buildSeed();
  membro = state.workspace.ownerMemberId;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Só estas cinco Tarefas são do Membro: duas abertas e três fechadas (uma delas sem vencimento). */
function soEstasCinco(): void {
  for (const t of state.tasks) t.assignees = t.assignees.filter((a) => !(a.kind === "member" && a.id === membro));
  const vivas = state.tasks.filter((t) => t.parentTaskId === undefined && effectiveLifecycleOfTask(state, t.id) === "ativo" && memberSeesTask(state, membro, t.id));
  const abertas = vivas.filter((t) => !isTerminalCategory(statusCategory(state, t))).slice(0, 2);
  const fechadas = vivas.filter((t) => isTerminalCategory(statusCategory(state, t))).slice(0, 3);
  if (abertas.length < 2 || fechadas.length < 3) throw new Error("o seed precisa de duas Tarefas abertas e três fechadas que o dono veja");
  const marcar = (tarefa: Task, titulo: string, vence: string | undefined, prioridade: Task["priority"]) => {
    tarefa.title = titulo;
    tarefa.assignees = [{ kind: "member", id: membro }];
    tarefa.priority = prioridade;
    if (vence === undefined) delete (tarefa as { dueDate?: unknown }).dueDate;
    else tarefa.dueDate = { form: "civilDay", value: vence };
  };
  marcar(abertas[0]!, "Aberta de dezembro, dia 20", "2026-12-20", "baixa");
  marcar(abertas[1]!, "Aberta de dezembro, dia 10", "2026-12-10", "normal");
  // As fechadas com as prioridades mais altas: em "Prioridade" elas iriam para o topo se a ordem as misturasse.
  marcar(fechadas[0]!, "Fechada de 2024", "2024-01-01", "urgente");
  marcar(fechadas[1]!, "Fechada de 2025", "2025-06-01", "alta");
  marcar(fechadas[2]!, "Fechada sem vencimento", undefined, "urgente");
}

async function montar() {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: membro }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <Suspense fallback="carregando">
          <TarefasPage />
        </Suspense>
      </StoreProvider>,
    );
  });
}

const linhas = () => [...document.querySelectorAll("tbody tr td:first-child a")].map((link) => link.textContent);

describe("Minhas Tarefas › Atribuídas a mim (U-017)", () => {
  it("as abertas vêm primeiro, por vencimento; as fechadas depois, da que venceu por último para a mais antiga, as sem vencimento no fim", async () => {
    soEstasCinco();
    await montar();
    expect(screen.getByRole("tab", { name: /^Atribuídas a mim/ }).getAttribute("aria-selected")).toBe("true");
    expect(linhas()).toEqual([
      "Aberta de dezembro, dia 10",
      "Aberta de dezembro, dia 20",
      "Fechada de 2025",
      "Fechada de 2024",
      "Fechada sem vencimento",
    ]);
  });

  it("a contagem da aba não muda: as mesmas Tarefas do recorte do domínio", async () => {
    soEstasCinco();
    const doDominio = recortesDeTarefas(state, membro, new Date()).minhas;
    await montar();
    expect(doDominio).toHaveLength(5);
    expect(screen.getByRole("tab", { name: /^Atribuídas a mim/ }).textContent).toContain("5");
    expect(new Set(linhas())).toEqual(new Set(doDominio.map((t) => t.title)));
  });

  it("em «Prioridade», as fechadas continuam depois das abertas (cada grupo na prioridade dele)", async () => {
    soEstasCinco();
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("combobox", { name: "Ordenar por" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: "Prioridade" }));
    });
    expect(linhas()).toEqual([
      "Aberta de dezembro, dia 10",
      "Aberta de dezembro, dia 20",
      "Fechada de 2024",
      "Fechada sem vencimento",
      "Fechada de 2025",
    ]);
  });

  it("os outros recortes não mudam: «Abertas» é só a das abertas, na ordem do domínio", async () => {
    soEstasCinco();
    navegacao.params = new URLSearchParams("recorte=abertas");
    await montar();
    expect(linhas()).toEqual(["Aberta de dezembro, dia 10", "Aberta de dezembro, dia 20"]);
  });
});

describe("Minhas Tarefas no relógio da tela (Terceira passada · P3-2, r2-trabalho-1-1-01)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a aba Vencidas acompanha a virada do dia sem remontar, no mesmo relógio do selo da barra que traz a pessoa até aqui", async () => {
    // Antes o "agora" da tela era o da chegada: aberta antes da meia-noite, ela só concordava com o selo naquele instante.
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(new Date(2026, 10, 26, 23, 59, 30));
    soEstasCinco();
    const deHoje = state.tasks.find((t) => t.title === "Aberta de dezembro, dia 10");
    if (!deHoje) throw new Error("sem a Tarefa do caso");
    deHoje.title = "Vence hoje, sem hora";
    deHoje.dueDate = { form: "civilDay", value: "2026-11-26" };
    navegacao.params = new URLSearchParams("recorte=vencidas");
    await montar();
    expect(linhas()).toEqual([]);
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(linhas()).toEqual(["Vence hoje, sem hora"]);
  });
});
