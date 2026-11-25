// @vitest-environment jsdom
/**
 * Fechamento · Frente D4 (U-064) — o "Mover" da Tarefa diz a categoria do Status por extenso, como o "Mover" da Pasta e
 * da Lista (`mover-conteiner-dialog.tsx`): "Categoria de origem: Não iniciado", nunca a chave do domínio
 * ("categoria de origem: naoIniciado", "de naoIniciado para concluido"), e a opção do Status de destino traz o mesmo
 * nome por extenso no detalhe. A dica da mudança de categoria concorda os dois verbos com o número ("1 Tarefa passa …
 * e gera o evento de conclusão", não "e geram").
 *
 * Molde de `mover-conteiner-dialog.test.tsx`: `buildSeed()`, `StoreProvider` de verdade, zero rede; o destino é
 * qualquer Lista ativa de outro Conjunto de Status, achada no seed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { effectiveListConfig, memberReachesContainer, statusCategory } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { MoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import { categoriaPorExtenso } from "@/features/estrutura/mover-conteiner-dialog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";
const CHAVES_DA_CATEGORIA = /\b(naoIniciado|emAndamento|concluido|fechado)\b/;

let state: DataState;

beforeEach(() => {
  state = buildSeed();
});

afterEach(() => cleanup());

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

describe("Mover a Tarefa: a categoria do Status por extenso (U-064)", () => {
  it("a dica e o detalhe das opções dizem a categoria como se lê, nunca a chave do domínio", async () => {
    const tarefa = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    const origem = effectiveListConfig(state, tarefa.listId)!;
    const nomes = new Map<string, number>();
    for (const lista of state.lists) nomes.set(lista.name, (nomes.get(lista.name) ?? 0) + 1);
    // Um destino com outro Conjunto de Status, que quem move alcança e que se acha pelo nome (único).
    const destino = state.lists.find((lista) => {
      const config = effectiveListConfig(state, lista.id);
      return (
        lista.id !== tarefa.listId &&
        lista.lifecycle === "ativo" &&
        nomes.get(lista.name) === 1 &&
        config !== null &&
        config.statusSet.id !== origem.statusSet.id &&
        memberReachesContainer(state, THIAGO, "list", lista.id)
      );
    })!;
    expect(destino).toBeTruthy();

    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <MoveTaskDialog taskId={tarefa.id} onClose={() => {}} onDone={() => {}} />
        </StoreProvider>,
      );
    });

    fireEvent.click(screen.getByRole("combobox", { name: /Lista de destino/ }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.querySelector("span.truncate")?.textContent === destino.name)!);

    const dialogo = screen.getByRole("dialog");
    const categoria = statusCategory(state, tarefa)!;
    expect(within(dialogo).getByText(`Categoria de origem: ${categoriaPorExtenso(categoria)}`)).toBeTruthy();
    expect(dialogo.textContent ?? "").not.toMatch(CHAVES_DA_CATEGORIA);

    // As opções do Status de destino trazem a categoria por extenso no detalhe.
    fireEvent.click(within(dialogo).getByRole("combobox", { name: /→ destino$/ }));
    const detalhes = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(detalhes.length).toBeGreaterThan(0);
    for (const texto of detalhes) expect(texto).not.toMatch(CHAVES_DA_CATEGORIA);
  });

  it("com uma Tarefa no Status de origem e o destino em «Concluído», os dois verbos concordam: «1 Tarefa passa … e gera o evento de conclusão.»", async () => {
    // Uma Tarefa raiz sem Subtarefa (o Status em uso tem 1 Tarefa), fora da categoria de conclusão.
    const tarefa = state.tasks.find(
      (t) =>
        t.listId === "lst_prospeccao" &&
        t.parentTaskId === undefined &&
        t.lifecycle === "ativo" &&
        statusCategory(state, t) !== "concluido" &&
        !state.tasks.some((filha) => filha.parentTaskId === t.id),
    );
    if (!tarefa) throw new Error("o seed mudou: falta uma Tarefa raiz aberta e sem Subtarefa na Prospecção");
    const origem = effectiveListConfig(state, tarefa.listId)!;
    const nomes = new Map<string, number>();
    for (const lista of state.lists) nomes.set(lista.name, (nomes.get(lista.name) ?? 0) + 1);
    // O Status de conclusão que se acha pelo nome: o único com esse nome no Conjunto da Lista.
    const statusDeConclusao = (listaId: string) => {
      const definicoes = effectiveListConfig(state, listaId)?.statusSet.definitions ?? [];
      return definicoes.find((d) => d.category === "concluido" && definicoes.filter((outra) => outra.name === d.name).length === 1);
    };
    const destino = state.lists.find((lista) => {
      const config = effectiveListConfig(state, lista.id);
      return (
        lista.id !== tarefa.listId &&
        lista.lifecycle === "ativo" &&
        nomes.get(lista.name) === 1 &&
        config !== null &&
        config.statusSet.id !== origem.statusSet.id &&
        memberReachesContainer(state, THIAGO, "list", lista.id) &&
        statusDeConclusao(lista.id) !== undefined
      );
    });
    if (!destino) throw new Error("o seed mudou: falta uma Lista de destino com outro Conjunto e um Status de conclusão");
    const concluido = statusDeConclusao(destino.id)!;

    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <MoveTaskDialog taskId={tarefa.id} onClose={() => {}} onDone={() => {}} />
        </StoreProvider>,
      );
    });

    fireEvent.click(screen.getByRole("combobox", { name: /Lista de destino/ }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.querySelector("span.truncate")?.textContent === destino.name)!);
    const dialogo = screen.getByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("combobox", { name: /· 1 Tarefa → destino$/ }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.querySelector("span.truncate")?.textContent === concluido.name)!);

    const categoriaDeOrigem = categoriaPorExtenso(statusCategory(state, tarefa)!);
    expect(within(dialogo).getByText(`1 Tarefa passa de ${categoriaDeOrigem} para Concluído e gera o evento de conclusão.`)).toBeTruthy();
    expect(dialogo.textContent ?? "").not.toContain("e geram o evento");
  });
});
