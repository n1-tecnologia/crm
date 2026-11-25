// @vitest-environment jsdom
/**
 * Fechamento · Frente D4 (U-064), revisão — "Nova Tarefa a partir de um modelo" mostra o conteúdo do modelo sem o
 * plural de máquina. Todo modelo de Tarefa salvo pela ficha nasce com o `body` "N Checklist(s), M Subtarefa(s)"
 * (`saveTaskAsTemplate`, no domínio), e o diálogo o lia cru em dois lugares: no detalhe da opção e no parágrafo do
 * modelo escolhido. Agora os dois dizem "1 Checklist, 0 Subtarefas" (só 1 é singular; o zero vai no plural).
 *
 * Molde de `move-task-dialog-redacao.test.tsx`: `buildSeed()`, `StoreProvider` de verdade, zero rede. O modelo é salvo
 * pela operação do domínio, a mesma que o "Salvar como modelo" da ficha chama.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { saveTaskAsTemplate } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { NewTaskFromTemplateDialog } from "@/features/estrutura/template-dialogs";
import TemplatesPage from "@/app/(shell)/configuracoes/templates/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const LISTA = "lst_prospeccao";
const NOME_DO_MODELO = "Modelo com um Checklist";
const PLURAL_DE_MAQUINA = /\((?:s|es|is|ns|ões|ais)\)/;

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

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido) => ({
      tipo: "estado" as const,
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

/** Uma Tarefa raiz da Lista, sem Subtarefa, com um Checklist só, salva como modelo pela operação da ficha. */
function salvarModeloComUmChecklist(): void {
  const tarefa = state.tasks.find(
    (t) =>
      t.listId === LISTA &&
      t.parentTaskId === undefined &&
      t.lifecycle === "ativo" &&
      !state.tasks.some((filha) => filha.parentTaskId === t.id && filha.lifecycle === "ativo"),
  );
  if (!tarefa) throw new Error("o seed mudou: falta uma Tarefa raiz sem Subtarefa na Prospecção");
  tarefa.checklists = [
    {
      id: "chk_u064_modelo",
      name: "Roteiro",
      order: 0,
      items: [{ id: "chi_u064_modelo", text: "Ligar para o cliente", order: 0, done: false }],
      createdBy: { kind: "member", id: dono },
      createdAt: tarefa.createdAt,
    },
  ];
  // O seed põe em `templates` a MESMA lista a cada `buildSeed()` (`TEMPLATES`, no domínio): sem a cópia, o modelo
  // salvo num caso ficaria para o seguinte ("Já existe um Template de Tarefa …").
  state.templates = [...state.templates];
  const salvo = saveTaskAsTemplate(state, dono, tarefa.id, { name: NOME_DO_MODELO });
  if (!salvo.ok) throw new Error(salvo.error);
  // O domínio ainda escreve o plural de máquina: sem ele aqui, o teste não provaria a limpeza da tela.
  expect(salvo.value.body).toBe("1 Checklist(s), 0 Subtarefa(s)");
}

describe("Nova Tarefa a partir de um modelo: o conteúdo do modelo sem o plural de máquina (U-064)", () => {
  it("o detalhe da opção e o parágrafo do modelo escolhido dizem «1 Checklist, 0 Subtarefas», nunca «(s)»", async () => {
    salvarModeloComUmChecklist();

    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <NewTaskFromTemplateDialog listId={LISTA} open onClose={() => {}} onCreated={() => {}} report={() => {}} />
        </StoreProvider>,
      );
    });

    const dialogo = screen.getByRole("dialog", { name: "Nova Tarefa a partir de um modelo" });
    fireEvent.click(within(dialogo).getByRole("combobox", { name: "Modelo" }));
    const opcao = screen.getAllByRole("option").find((o) => o.querySelector("span.truncate")?.textContent === NOME_DO_MODELO);
    if (!opcao) throw new Error("o modelo salvo não aparece entre as opções");
    expect(opcao.textContent).toContain("1 Checklist, 0 Subtarefas");
    expect(opcao.textContent ?? "").not.toMatch(PLURAL_DE_MAQUINA);

    fireEvent.click(opcao);
    expect(within(dialogo).getByText("1 Checklist, 0 Subtarefas")).toBeTruthy();
    expect(dialogo.textContent ?? "").not.toMatch(PLURAL_DE_MAQUINA);
  });

  it("Fechamento · Frente D (portão): a lista de Configurações › Templates mostra o mesmo conteúdo, sem «(s)»", async () => {
    salvarModeloComUmChecklist();

    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <TemplatesPage />
        </StoreProvider>,
      );
    });

    const doModelo = screen.getByText(NOME_DO_MODELO).closest("li") ?? document.body;
    expect(within(doModelo as HTMLElement).getByText("1 Checklist, 0 Subtarefas")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(PLURAL_DE_MAQUINA);
  });
});
