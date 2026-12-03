// @vitest-environment jsdom
/**
 * Terceira passada · P3-4 (U-166): o trabalho que a página da Lista faz a cada desenho.
 *
 * - As Tarefas da página (`todas`) sem a busca linear por Tarefa. A página filtrava as Tarefas raiz por
 *   `effectiveLifecycleOfTask(state, task.id) !== "naLixeira"`, e a derivação começa com um `state.tasks.find`: O(N²) nas
 *   3.034 contas, a cada desenho. Para uma Tarefa RAIZ ela é o mais restritivo entre o estado da Tarefa e o da Lista (o
 *   laço dos pais não roda), e a página já tem o da Lista. Este arquivo confere a conta repetida contra a derivação do
 *   domínio: a contagem do cabeçalho (que é `todas.length`) e as linhas, em cada estado da Tarefa, da Lista, da Pasta e
 *   do Espaço.
 * - Os nomes dos clientes só em Contas a receber: a página passava as contas de Contas a pagar ao `useNomesDosClientes`,
 *   que rodava `clienteDe` (uma busca inteira em `state.links`) para cada uma, a cada desenho, para nada (conta a pagar não
 *   tem cliente).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { CP, CR } from "@n1/dominio/operations/financeiro";
import { effectiveLifecycleOfList, effectiveLifecycleOfTask } from "@n1/dominio/derive";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Lifecycle, Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

/** Quantas vezes a tela pergunta o cliente de uma conta: o `clienteDe` de verdade, contado. */
const espiao = vi.hoisted(() => ({ clienteDe: { chamadas: 0 } }));
vi.mock("@n1/dominio/operations/financeiro", async (importOriginal) => {
  const original = await importOriginal<typeof import("@n1/dominio/operations/financeiro")>();
  return {
    ...original,
    clienteDe: (...args: Parameters<typeof original.clienteDe>) => {
      espiao.clienteDe.chamadas += 1;
      return original.clienteDe(...args);
    },
  };
});

const LISTA = "lst_prospeccao";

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
  gravar: vi.fn(),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
};

async function montar(lista: string = LISTA) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <Suspense fallback="carregando">
          <ListaPage params={Promise.resolve({ lista })} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

/**
 * O que o domínio diz: as Tarefas raiz da Lista cujo estado efetivo não é a lixeira. Fase 18 (D-18-09): a Tarefa ARQUIVADA
 * de uma Lista ativa fica fora da carga normal e só entra com "Mostrar arquivadas"; numa Lista inativa todas entram.
 */
const peloDominio = (): Task[] => {
  const listaAtiva = effectiveLifecycleOfList(state, LISTA) === "ativo";
  return state.tasks.filter((t) => {
    if (t.listId !== LISTA || t.parentTaskId !== undefined) return false;
    const efetivo = effectiveLifecycleOfTask(state, t.id);
    return efetivo !== "naLixeira" && !(listaAtiva && efetivo === "arquivado");
  });
};

/** A contagem do cabeçalho ("12 Tarefas"): é `todas.length`, na Lista comum. */
const contagemDoCabecalho = (): number => {
  const cabecalho = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
  const m = /(\d+) Tarefas?/.exec(cabecalho.textContent ?? "");
  if (!m) throw new Error(`o cabeçalho não conta Tarefas: ${cabecalho.textContent ?? ""}`);
  return Number(m[1]);
};

/** Muda o estado PRÓPRIO de uma Tarefa raiz da Lista e devolve ela (com um título só dela, para achar a linha). */
function tarefaEm(lifecycle: Lifecycle, titulo: string): Task {
  const indice = state.tasks.findIndex((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo");
  const tarefa = { ...state.tasks[indice]!, lifecycle, title: titulo };
  state.tasks[indice] = tarefa;
  return tarefa;
}

/** Uma Subtarefa a mais, de uma Tarefa raiz da Lista: nunca entra em `todas`. */
function umaSubtarefa(): void {
  const mae = state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
  state.tasks.push({ ...mae, id: "tsk_sub_do_teste_todas", title: "Subtarefa do teste", parentTaskId: mae.id, readableId: undefined } as Task);
}

const lista = () => state.lists.find((l) => l.id === LISTA)!;
/** O Espaço da Lista, subindo pelas Pastas. */
const espacoDaLista = () => {
  let tipo = lista().parentType;
  let id = lista().parentId;
  while (tipo === "folder") {
    const pasta = state.folders.find((f) => f.id === id)!;
    tipo = pasta.parentType;
    id = pasta.parentId;
  }
  return state.spaces.find((s) => s.id === id)!;
};

describe("a página da Lista conta as Tarefas como o domínio (U-166)", () => {
  it.each([
    ["tudo ativo", () => undefined],
    ["a Lista arquivada", () => void (lista().lifecycle = "arquivado")],
    ["a Lista na lixeira", () => void (lista().lifecycle = "naLixeira")],
    [
      "a Pasta (ou o Espaço) da Lista na lixeira",
      () => {
        const pai = lista();
        if (pai.parentType === "folder") state.folders.find((f) => f.id === pai.parentId)!.lifecycle = "naLixeira";
        else espacoDaLista().lifecycle = "naLixeira";
      },
    ],
    ["o Espaço da Lista arquivado", () => void (espacoDaLista().lifecycle = "arquivado")],
  ])("%s: com uma Tarefa arquivada, uma na lixeira e uma Subtarefa, o cabeçalho conta o mesmo que o domínio", async (_caso, preparar) => {
    const arquivada = tarefaEm("arquivado", "Tarefa arquivada do teste");
    const naLixeira = tarefaEm("naLixeira", "Tarefa na lixeira do teste");
    umaSubtarefa();
    preparar();
    const esperadas = peloDominio();
    await montar();

    expect(contagemDoCabecalho()).toBe(esperadas.length);
    // As linhas: a arquivada aparece (o estado efetivo dela não é a lixeira) quando o domínio a conta; a da lixeira, nunca.
    const temLinha = (titulo: string) => screen.queryAllByRole("button", { name: titulo }).length > 0;
    expect(temLinha(arquivada.title)).toBe(esperadas.some((t) => t.id === arquivada.id));
    expect(temLinha(naLixeira.title)).toBe(false);
    expect(temLinha("Subtarefa do teste")).toBe(false);
  });
});

describe("os nomes dos clientes só em Contas a receber (U-166)", () => {
  it("em Contas a pagar, a página não pergunta o cliente de conta nenhuma (o `counterpart` dela não usa os nomes)", async () => {
    espiao.clienteDe.chamadas = 0;
    await montar(CP.listId);
    expect(document.querySelector("table")).not.toBeNull();
    expect(espiao.clienteDe.chamadas).toBe(0);
  });

  it("em Contas a receber, pergunta: o nome do cliente vem da api, pelo Vínculo de cada conta", async () => {
    espiao.clienteDe.chamadas = 0;
    await montar(CR.listId);
    expect(espiao.clienteDe.chamadas).toBeGreaterThan(0);
  });
});
