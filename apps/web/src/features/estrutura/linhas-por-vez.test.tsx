// @vitest-environment jsdom
/**
 * Fase 18, plano 19 (D-18-12, OQ-1) — o desenho das tabelas grandes por partes.
 *
 * O dono escolheu o teto de 200 linhas por grupo com "Mostrar mais": só o
 * DESENHO corta; os totais, o agrupamento e a seleção em lote continuam sobre
 * todas as Tarefas filtradas (T-18-56).
 *
 * A tabela e os cartões das CONTAS (Contas a pagar, Contas a receber) desenham por página própria, de
 * `PAGINA_DE_CONTAS` (50, passada de UI do WP6b, U-166): "Mostrar mais N em <Grupo>", e 50 cabe no teto de 200. A tabela de
 * Tarefas comum segue com `useLinhasPorVez` (200).
 */

import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations/financeiro";
import { effectiveListConfig } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { PAGAR_PROFILE, PAGINA_DE_CONTAS } from "@/features/estrutura/financeiro/lens";
import { TabelaDeTarefas } from "@/features/estrutura/tabela-de-tarefas";
import { FinanceCards, FinanceTable } from "@/features/estrutura/financeiro/contas-view";
import { LINHAS_POR_VEZ, useLinhasPorVez } from "@/features/estrutura/linhas-por-vez";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;
let dono: string;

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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const transporte: Transporte = {
  gravar: vi.fn(async (pedido) => ({
    tipo: "estado" as const,
    resultado: pedido.resultado,
    estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
  })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
};

/** Clona uma Tarefa do seed `n` vezes (ids novos); todas caem no mesmo grupo e no mesmo Status. */
function clones(modelo: Task, n: number): Task[] {
  return Array.from({ length: n }, (_, i) => ({ ...modelo, id: `${modelo.id}_x${i}`, title: `${modelo.title} #${i}` }));
}

function moldeDaLista(listId: string): Task {
  const t = state.tasks.find((x) => x.listId === listId && x.parentTaskId === undefined && x.lifecycle === "ativo");
  if (!t) throw new Error(`o seed não tem Tarefa ativa em ${listId}`);
  return t;
}

const linhas = (): number => document.querySelectorAll("tbody tr:not([data-faixa])").length;
/** Milhares de linhas no jsdom: com a suíte inteira em paralelo o teto padrão de 5 s não basta. */
const TEMPO = 30_000;
const botaoMais = () => screen.queryByRole("button", { name: /^Mostrar mais/ });
/** O grupo de histórico grande (as contas clonadas caem num) nasce recolhido (U-166): abre os que estão fechados. */
const abrirOHistorico = (): void => {
  for (const botao of document.querySelectorAll<HTMLElement>('tbody [aria-expanded="false"]')) fireEvent.click(botao);
};

describe("useLinhasPorVez", () => {
  it("o teto é 200 e a primeira parte mostra no máximo 200", () => {
    expect(LINHAS_POR_VEZ).toBe(200);
    const { result } = renderHook(() => useLinhasPorVez(2900, "a"));
    expect(result.current.visiveis).toBe(200);
    expect(result.current.restantes).toBe(2700);
  }, TEMPO);

  it("mostrarMais soma mais 200; no fim não passa do total", () => {
    const { result } = renderHook(() => useLinhasPorVez(450, "a"));
    act(() => result.current.mostrarMais());
    expect(result.current.visiveis).toBe(400);
    expect(result.current.restantes).toBe(50);
    act(() => result.current.mostrarMais());
    expect(result.current.visiveis).toBe(450);
    expect(result.current.restantes).toBe(0);
  });

  it("um total pequeno mostra tudo, sem restantes", () => {
    const { result } = renderHook(() => useLinhasPorVez(50, "a"));
    expect(result.current.visiveis).toBe(50);
    expect(result.current.restantes).toBe(0);
  });

  it("mudar a chave volta a 200", () => {
    const { result, rerender } = renderHook(({ chave }) => useLinhasPorVez(900, chave), { initialProps: { chave: "a" } });
    act(() => result.current.mostrarMais());
    expect(result.current.visiveis).toBe(400);
    rerender({ chave: "b" });
    expect(result.current.visiveis).toBe(200);
  });
});

describe("FinanceTable — Contas a pagar desenha por partes", () => {
  function montar(tasks: readonly Task[], extra: { selecionando?: boolean; onToggleMany?: (ids: readonly string[], on: boolean) => void } = {}) {
    const definitions = [...(effectiveListConfig(state, CP.listId)?.statusSet.definitions ?? [])].sort((a, b) => a.order - b.order);
    const ui = (lista: readonly Task[]) => (
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <FinanceTable
          state={state}
          profile={PAGAR_PROFILE}
          tasks={lista}
          nomes={new Map()}
          definitions={definitions}
          selected={new Set()}
          onToggle={() => {}}
          onToggleMany={extra.onToggleMany ?? (() => {})}
          selecionando={extra.selecionando ?? false}
          grupoFiltrado=""
          openTask={() => {}}
          report={() => {}}
        />
      </StoreProvider>
    );
    const r = render(ui(tasks));
    return { ...r, de: (lista: readonly Task[]) => r.rerender(ui(lista)) };
  }

  it("2.900 Contas num grupo: desenha uma página e 'Mostrar mais N em <Grupo>'; um clique desenha outra; o total do grupo soma as 2.900", () => {
    const todas = clones(moldeDaLista(CP.listId), 2900);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    montar(todas);
    // O histórico grande nasce recolhido, mas a faixa já conta as 2.900 (não as desenhadas).
    expect(document.querySelector("tbody tr[data-faixa] .app-numero")?.textContent).toBe("2.900");
    abrirOHistorico();
    expect(linhas()).toBe(PAGINA_DE_CONTAS);
    expect(botaoMais()?.textContent).toMatch(new RegExp(`^Mostrar mais ${PAGINA_DE_CONTAS} em `));
    fireEvent.click(botaoMais() as HTMLElement);
    expect(linhas()).toBe(2 * PAGINA_DE_CONTAS);
  }, TEMPO);

  it("filtrar para menos que uma página desenha só elas e nenhum botão", () => {
    const todas = clones(moldeDaLista(CP.listId), 2900);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    const { de } = montar(todas);
    abrirOHistorico();
    expect(linhas()).toBe(PAGINA_DE_CONTAS);
    de(todas.slice(0, PAGINA_DE_CONTAS - 10));
    expect(linhas()).toBe(PAGINA_DE_CONTAS - 10);
    expect(botaoMais()).toBeNull();
  }, TEMPO);

  it("'todas do grupo' marca as 2.900, não só as desenhadas", () => {
    const todas = clones(moldeDaLista(CP.listId), 2900);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    const marcar = vi.fn();
    montar(todas, { selecionando: true, onToggleMany: marcar });
    fireEvent.click(screen.getByRole("checkbox", { name: /todas do grupo/i }));
    expect(marcar).toHaveBeenCalledTimes(1);
    expect(marcar.mock.calls[0]?.[0]).toHaveLength(2900);
  }, TEMPO);
});

describe("TabelaDeTarefas — o mesmo teto", () => {
  function montar(tasks: readonly Task[], onToggleMany: (ids: readonly string[], on: boolean) => void = () => {}) {
    // Usa o Conjunto de Status da Lista de Contas a pagar: o desenho da tabela só precisa de um Status existente.
    const definitions = [...(effectiveListConfig(state, CP.listId)?.statusSet.definitions ?? [])].sort((a, b) => a.order - b.order);
    return render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <TabelaDeTarefas
          state={state}
          tasks={tasks}
          definitions={definitions}
          filters={{}}
          openTask={() => {}}
          report={() => {}}
          selected={new Set()}
          onToggle={() => {}}
          onToggleMany={onToggleMany}
          selecionando
        />
      </StoreProvider>,
    );
  }

  it("1.700 Tarefas num grupo: desenha 200 e 'Mostrar mais (1500 restantes)'; a seleção do grupo continua com as 1.700", () => {
    const todas = clones(moldeDaLista(CP.listId), 1700);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    const marcar = vi.fn();
    montar(todas, marcar);
    expect(linhas()).toBe(200);
    expect(botaoMais()?.textContent).toBe("Mostrar mais (1500 restantes)");
    fireEvent.click(screen.getByRole("checkbox", { name: /todas do grupo/i }));
    expect(marcar.mock.calls[0]?.[0]).toHaveLength(1700);
    fireEvent.click(botaoMais() as HTMLElement);
    expect(linhas()).toBe(400);
  }, TEMPO);

  it("até 200 Tarefas: tudo desenhado, sem botão", () => {
    const todas = clones(moldeDaLista(CP.listId), 120);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    montar(todas);
    expect(linhas()).toBe(120);
    expect(botaoMais()).toBeNull();
  });
});

describe("FinanceCards — o mesmo teto na versão estreita", () => {
  function montar(tasks: readonly Task[]) {
    const ui = (lista: readonly Task[]) => (
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <FinanceCards state={state} profile={PAGAR_PROFILE} tasks={lista} nomes={new Map()} openTask={() => {}} />
      </StoreProvider>
    );
    const r = render(ui(tasks));
    return { ...r, de: (lista: readonly Task[]) => r.rerender(ui(lista)) };
  }
  const cartoes = (): number => document.querySelectorAll("ul > li:not([data-faixa])").length;

  it("2.900 Contas: desenha uma página de cartões e 'Mostrar mais N em <Grupo>'; um clique desenha outra", () => {
    const todas = clones(moldeDaLista(CP.listId), 2900);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    montar(todas);
    expect(cartoes()).toBe(PAGINA_DE_CONTAS);
    expect(botaoMais()?.textContent).toMatch(new RegExp(`^Mostrar mais ${PAGINA_DE_CONTAS} (em|do) `));
    fireEvent.click(botaoMais() as HTMLElement);
    expect(cartoes()).toBe(2 * PAGINA_DE_CONTAS);
  }, TEMPO);

  it("até uma página de Contas: tudo desenhado, sem botão", () => {
    const todas = clones(moldeDaLista(CP.listId), PAGINA_DE_CONTAS - 10);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    montar(todas);
    expect(cartoes()).toBe(PAGINA_DE_CONTAS - 10);
    expect(botaoMais()).toBeNull();
  });

  it("filtrar para menos que uma página volta a só elas e tira o botão", () => {
    const todas = clones(moldeDaLista(CP.listId), 900);
    state = { ...state, tasks: [...state.tasks, ...todas] };
    const { de } = montar(todas);
    fireEvent.click(botaoMais() as HTMLElement);
    expect(cartoes()).toBe(2 * PAGINA_DE_CONTAS);
    de(todas.slice(0, 30));
    expect(cartoes()).toBe(30);
    expect(botaoMais()).toBeNull();
  }, TEMPO);

  it("sem Contas: mostra o estado vazio, sem botão", () => {
    montar([]);
    expect(screen.getByText("Nenhuma conta passa pelos filtros.")).toBeTruthy();
    expect(botaoMais()).toBeNull();
  });
});
