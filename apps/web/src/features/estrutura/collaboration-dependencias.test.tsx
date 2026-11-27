// @vitest-environment jsdom
/**
 * Fase 18 (D-18-05, H1, T-18-46): as candidatas a Dependência se procuram no servidor (`GET /tarefas?q=`) e a outra Tarefa
 * é garantida no store (`GET /tarefas/:id`) ANTES de "Adicionar" habilitar. O store destes casos nasce `fatiado`, só com a
 * estrutura: a outra Tarefa NÃO está nele, então se a tela filtrasse `state.tasks` ela não apareceria, e se rodasse
 * `addDependency` sem garanti-la, a cópia local recusaria com uma falsa "não encontrada".
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { effectiveListConfig } from "@n1/dominio/derive";
import type { Task } from "@n1/dominio/types";
import { useData } from "@/dados/store";
import { criarServidorDeTarefas } from "@/dados/tarefas/servidor-de-tarefas-de-teste";
import { useGarantirTarefa } from "@/dados/tarefas/fatias";
import { TaskDependencies } from "./collaboration-editors";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

const COM_ATRASO = { timeout: 3000 };

let mundo: ReturnType<typeof criarServidorDeTarefas>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  mundo = criarServidorDeTarefas();
  vi.stubGlobal("fetch", mundo.fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Duas Tarefas ativas, fora da estrutura do navegador, em Listas que usam Dependências, sem relação entre si. */
function parDeTarefas(): { readonly aberta: Task; readonly outra: Task } {
  const noNavegador = new Set(mundo.estruturaDoNavegador().tasks.map((t) => t.id));
  const candidatas = mundo.servidor.tasks.filter(
    (t) => !noNavegador.has(t.id) && t.parentTaskId === undefined && t.dependencies.length === 0 && effectiveListConfig(mundo.servidor, t.listId)?.features.dependencias === true,
  );
  expect(candidatas.length).toBeGreaterThanOrEqual(2);
  const [aberta, outra] = candidatas;
  return { aberta: aberta!, outra: outra! };
}

/** A ficha da Tarefa, no que importa aqui: ela é garantida no store e só então mostra as Dependências. */
function Ficha({ id, report }: { readonly id: string; readonly report: (r: unknown, m: string) => void }) {
  useGarantirTarefa(id);
  const task = useData((d) => d.tasks.find((t) => t.id === id));
  if (!task) return <p>Carregando a Tarefa…</p>;
  return <TaskDependencies task={task} report={report} readOnly={false} />;
}

async function abrirEBuscar(aberta: Task, outra: Task, report: (r: unknown, m: string) => void) {
  await act(async () => {
    render(
      <mundo.Raiz>
        <Ficha id={aberta.id} report={report} />
      </mundo.Raiz>,
    );
  });
  await screen.findByLabelText("Buscar a outra Tarefa", {}, COM_ATRASO);
  // O botão de adicionar só vive no formulário; a busca por 4 letras do título é o que o servidor recebe.
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Buscar a outra Tarefa"), { target: { value: outra.title.slice(0, 4) } });
  });
  await waitFor(() => expect(mundo.fetchFalso.mock.calls.some((c) => new URL(c[0] as string).pathname === "/tarefas")).toBe(true), COM_ATRASO);
}

async function escolher(outra: Task) {
  fireEvent.click(screen.getByLabelText("Outra Tarefa"));
  await waitFor(() => expect(screen.getByRole("option", { name: new RegExp(outra.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })).toBeTruthy(), COM_ATRASO);
  fireEvent.click(screen.getByRole("option", { name: new RegExp(outra.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }));
}

describe("Dependências: a outra Tarefa vem do servidor e é garantida antes do gesto", () => {
  it("busca no servidor, escolher chama GET /tarefas/:id e só então 'Adicionar' grava addDependency", async () => {
    const { aberta, outra } = parDeTarefas();
    mundo.achadas.itens = [outra];
    const report = vi.fn();
    await abrirEBuscar(aberta, outra, report);
    expect(mundo.eventos).not.toContain(`tarefa:${outra.id}`);

    mundo.segurarTarefas();
    await escolher(outra);

    // A outra Tarefa ainda não chegou: "Adicionar" não habilita e o clique não grava nada.
    await waitFor(() => expect(mundo.eventos).toContain(`tarefa:${outra.id}`));
    const adicionar = screen.getByRole("button", { name: "Adicionar" });
    expect(adicionar.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(adicionar);
    expect(mundo.eventos.some((e) => e.startsWith("gravar:"))).toBe(false);

    await act(async () => {
      mundo.liberarTarefas();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Adicionar" }).getAttribute("aria-disabled")).toBe("false"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    });

    await waitFor(() => expect(mundo.eventos).toContain("gravar:addDependency"));
    expect(mundo.eventos.indexOf(`tarefa:${outra.id}`)).toBeLessThan(mundo.eventos.indexOf("gravar:addDependency"));
    expect(mundo.gravados[0]?.chamadas[0]?.args).toEqual([aberta.id, "eBloqueadaPor", outra.id]);
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ ok: true }), "Dependência adicionada.");
  });

  it("a Tarefa que o servidor já não devolve (404) não vira falsa recusa: a frase de recusa de sempre aparece e nada é gravado", async () => {
    const { aberta, outra } = parDeTarefas();
    const sumida: Task = { ...outra, id: "tsk_que_sumiu" };
    mundo.achadas.itens = [sumida];
    const report = vi.fn();
    await abrirEBuscar(aberta, sumida, report);
    await escolher(sumida);

    await waitFor(() => expect(mundo.eventos).toContain("tarefa:tsk_que_sumiu"));
    await waitFor(() => expect(screen.getByRole("button", { name: "Adicionar" }).getAttribute("aria-disabled")).toBe("false"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    });

    expect(report).toHaveBeenCalledTimes(1);
    const [resultado] = report.mock.calls[0] as [{ ok: boolean; error?: string }];
    expect(resultado.ok).toBe(false);
    expect(resultado.error).toMatch(/^A outra Tarefa:/);
    expect(mundo.eventos.some((e) => e.startsWith("gravar:"))).toBe(false);
  });

  it("a própria Tarefa não é oferecida como candidata a Dependência dela mesma", async () => {
    const { aberta, outra } = parDeTarefas();
    mundo.achadas.itens = [{ ...outra, id: aberta.id, title: "A própria Tarefa" }];
    await abrirEBuscar(aberta, outra, vi.fn());
    fireEvent.click(screen.getByLabelText("Outra Tarefa"));
    expect(screen.queryByRole("option", { name: /A própria Tarefa/ })).toBeNull();
  });
});
