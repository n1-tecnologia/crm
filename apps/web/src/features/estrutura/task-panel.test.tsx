// @vitest-environment jsdom
/**
 * Terceira passada · P3-5 (r2-fin-2-05) — o topo do popup da Tarefa (`TaskPanel`) diz o nome do TIPO da Tarefa, o
 * mesmo da pílula logo abaixo: a Solicitação de pagamento (Tipo "Conta") dizia "Tarefa" em cima do selo "Conta", e a
 * mesma conta aberta em Contas a pagar se chamava "Conta". Sem Tipo, "Tarefa". O nome acessível continua o título.
 *
 * O `TaskPanel` de verdade sobre o seed, com o `StoreProvider` e zero rede.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP, createTask } from "@n1/dominio/operations";
import { evoluirConfiguracaoDeSolicitacoes, LISTA_ID as LISTA_SOLICITACOES } from "@n1/dominio/solicitacao-de-pagamento-evolver";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { TaskPanel } from "@/features/estrutura/task-panel";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;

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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function abrir(taskId: string, memberId = state.workspace.ownerMemberId) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <TaskPanel taskId={taskId} onClose={() => undefined} />
      </StoreProvider>,
    );
  });
}

/** O título visível do popup: o `h2` do cabeçalho do `SidePanel`. */
const topo = (dialogo: HTMLElement) => dialogo.querySelector(":scope > header h2")?.textContent;

describe("o topo do popup da Tarefa diz o Tipo dela (r2-fin-2-05)", () => {
  it("a Solicitação de pagamento, de Tipo «Conta», diz «Conta» no topo, o mesmo da pílula; o diálogo se chama pelo título", async () => {
    const evoluida = evoluirConfiguracaoDeSolicitacoes(state, CP.financeiroId);
    if (!evoluida.ok) throw new Error(evoluida.error);
    const criada = createTask(state, CP.financeiroId, { listId: LISTA_SOLICITACOES, title: "Reembolso Uber da Volta" });
    if (!criada.ok) throw new Error(criada.error);
    expect(state.taskTypes.find((t) => t.id === criada.value.taskTypeId)?.name).toBe("Conta");
    await abrir(criada.value.id, CP.financeiroId);
    const dialogo = screen.getByRole("dialog", { name: "Reembolso Uber da Volta" });
    expect(topo(dialogo)).toBe("Conta");
    expect(topo(dialogo)).not.toBe("Tarefa");
  });

  it("a Tarefa do Tipo padrão diz «Tarefa», e a de outro Tipo diz o nome dele", async () => {
    const tarefa = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    tarefa.taskTypeId = "tt_tarefa_com";
    const primeira = await (async () => {
      await abrir(tarefa.id);
      return topo(screen.getByRole("dialog", { name: tarefa.title }));
    })();
    expect(primeira).toBe("Tarefa");
    cleanup();

    tarefa.taskTypeId = "tt_marco_com";
    await abrir(tarefa.id);
    const dialogo = screen.getByRole("dialog", { name: tarefa.title });
    expect(topo(dialogo)).toBe("Marco");
    // O mesmo nome da pílula do Tipo, logo abaixo, dentro da ficha.
    expect(within(dialogo).getAllByText("Marco").length).toBeGreaterThan(1);
  });

  it("um Tipo que o estado não conhece cai em «Tarefa»", async () => {
    const tarefa = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    tarefa.taskTypeId = "tt_que_nao_existe";
    await abrir(tarefa.id);
    expect(topo(screen.getByRole("dialog", { name: tarefa.title }))).toBe("Tarefa");
  });
});
