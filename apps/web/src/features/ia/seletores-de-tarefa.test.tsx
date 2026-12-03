// @vitest-environment jsdom
/**
 * Fase 18 (D-18-05, H1, T-18-45): a Âncora do chat e o ensaio do Agente procuram a Tarefa NO SERVIDOR (`GET /tarefas?q=`)
 * e a garantem no store (`GET /tarefas/:id`) antes de o gesto habilitar. O store destes casos nasce `fatiado`, só com a
 * estrutura: a Tarefa escolhida NÃO está nele, então se a tela filtrasse `state.tasks` ela nunca apareceria na lista, e se
 * rodasse a operação sem garantir, a cópia local recusaria a Âncora.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { versaoCorrenteDoAgente } from "@n1/dominio/derive-ia";
import { recusaDeGovernarAgente } from "@n1/dominio/operations";
import { MEMBRO, criarServidorDeTarefas } from "@/dados/tarefas/servidor-de-tarefas-de-teste";
import { useDialogoDeAncora, type EscolhaDeAncora } from "./ancora-do-chat";
import { EnsaiarDialog } from "./agentes/ensaiar-dialog";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/agentes",
  useSearchParams: () => new URLSearchParams(),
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

/** Uma Tarefa ativa que o navegador NÃO tem (o store só traz a estrutura). */
function tarefaSoDoServidor() {
  const noNavegador = new Set(mundo.estruturaDoNavegador().tasks.map((t) => t.id));
  const tarefa = mundo.servidor.tasks.find((t) => !noNavegador.has(t.id));
  expect(tarefa).toBeDefined();
  return tarefa!;
}

/** O nome acessível da opção da Tarefa: o título, seguido do código e da Lista que a opção traz (U-135). */
const opcaoDaTarefa = (titulo: string): RegExp => new RegExp(`^${titulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);

const chamadasDeTarefas = () => mundo.fetchFalso.mock.calls.map((c) => new URL(c[0] as string)).filter((u) => u.pathname === "/tarefas");

function Dialogo({ aoEscolher }: { readonly aoEscolher: (e: EscolhaDeAncora) => void }) {
  const { dialogo, abrir } = useDialogoDeAncora(aoEscolher);
  return (
    <>
      <button type="button" onClick={() => abrir()}>
        Abrir a Âncora
      </button>
      {dialogo}
    </>
  );
}

describe("Âncora do chat: a Tarefa vem do servidor e é garantida antes do botão habilitar", () => {
  it("busca no servidor, escolher chama GET /tarefas/:id e só então 'Usar esta Âncora' entrega a escolha", async () => {
    const alvo = tarefaSoDoServidor();
    mundo.achadas.itens = [alvo];
    mundo.segurarTarefas();
    const aoEscolher = vi.fn();
    await act(async () => {
      render(
        <mundo.Raiz>
          <Dialogo aoEscolher={aoEscolher} />
        </mundo.Raiz>,
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Abrir a Âncora" }));
    fireEvent.click(screen.getByLabelText("Ancorar em"));
    fireEvent.click(screen.getByRole("option", { name: "Tarefa" }));
    // Sem termo, nada vai ao servidor.
    expect(chamadasDeTarefas()).toHaveLength(0);

    await act(async () => {
      fireEvent.change(screen.getByLabelText("Buscar registro"), { target: { value: alvo.title.slice(0, 4) } });
    });
    await waitFor(() => expect(chamadasDeTarefas()).toHaveLength(1), COM_ATRASO);
    expect(chamadasDeTarefas()[0]!.searchParams.get("q")).toBe(alvo.title.slice(0, 4));

    fireEvent.click(screen.getByLabelText("Registro"));
    await waitFor(() => expect(screen.getByRole("option", { name: opcaoDaTarefa(alvo.title) })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: opcaoDaTarefa(alvo.title) }));

    // A Tarefa ainda não chegou: o botão não habilita e diz por quê.
    await waitFor(() => expect(mundo.eventos).toContain(`tarefa:${alvo.id}`));
    const botao = screen.getByRole("button", { name: "Usar esta Âncora" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(botao);
    expect(aoEscolher).not.toHaveBeenCalled();

    await act(async () => {
      mundo.liberarTarefas();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Usar esta Âncora" }).getAttribute("aria-disabled")).toBe("false"));
    fireEvent.click(screen.getByRole("button", { name: "Usar esta Âncora" }));
    expect(aoEscolher).toHaveBeenCalledWith({ type: "task", id: alvo.id });
  });

  it("uma Tarefa que o servidor não devolve (404) deixa o botão desabilitado: 'não foi encontrada'", async () => {
    const alvo = { ...tarefaSoDoServidor(), id: "tsk_que_nao_existe" };
    mundo.achadas.itens = [alvo];
    await act(async () => {
      render(
        <mundo.Raiz>
          <Dialogo aoEscolher={vi.fn()} />
        </mundo.Raiz>,
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Abrir a Âncora" }));
    fireEvent.click(screen.getByLabelText("Ancorar em"));
    fireEvent.click(screen.getByRole("option", { name: "Tarefa" }));
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Buscar registro"), { target: { value: "ab" } });
    });
    fireEvent.click(screen.getByLabelText("Registro"));
    await waitFor(() => expect(screen.getByRole("option", { name: opcaoDaTarefa(alvo.title) })).toBeTruthy(), COM_ATRASO);
    fireEvent.click(screen.getByRole("option", { name: opcaoDaTarefa(alvo.title) }));

    await waitFor(() => expect(mundo.eventos).toContain("tarefa:tsk_que_nao_existe"));
    await waitFor(() => expect(screen.getByText("A Tarefa não foi encontrada: escolha outra.")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Usar esta Âncora" }).getAttribute("aria-disabled")).toBe("true");
  });
});

describe("Ensaio do Agente: a Tarefa vem do servidor e é garantida antes de ensaiar", () => {
  function agenteEnsaiavel(): string {
    const agente = mundo.servidor.agents.find(
      (a) =>
        a.lifecycle === "ativo" &&
        (versaoCorrenteDoAgente(a)?.instructions ?? "").trim() !== "" &&
        recusaDeGovernarAgente(mundo.servidor, MEMBRO, a, "editar") === undefined,
    );
    expect(agente).toBeDefined();
    return agente!.id;
  }

  it("escolher → garantir → ensaiar: a operação só sai depois de GET /tarefas/:id", async () => {
    const alvo = tarefaSoDoServidor();
    mundo.achadas.itens = [alvo];
    mundo.segurarTarefas();
    await act(async () => {
      render(
        <mundo.Raiz>
          <EnsaiarDialog agentId={agenteEnsaiavel()} open onClose={() => undefined} />
        </mundo.Raiz>,
      );
    });
    fireEvent.change(screen.getByLabelText(/^Pedido/), { target: { value: "Resuma a Tarefa" } });

    // Com menos de 2 letras a Tarefa não é oferecida.
    expect(chamadasDeTarefas()).toHaveLength(0);
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Buscar registro"), { target: { value: alvo.title.slice(0, 4) } });
    });
    await waitFor(() => expect(chamadasDeTarefas()).toHaveLength(1), COM_ATRASO);

    fireEvent.click(screen.getByLabelText("Âncora"));
    await waitFor(() => expect(screen.getByRole("option", { name: new RegExp(alvo.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: new RegExp(alvo.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }));

    await waitFor(() => expect(mundo.eventos).toContain(`tarefa:${alvo.id}`));
    const ensaiar = screen.getByRole("button", { name: "Ensaiar" });
    expect(ensaiar.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(ensaiar);
    expect(mundo.eventos.some((e) => e.startsWith("gravar:"))).toBe(false);

    await act(async () => {
      mundo.liberarTarefas();
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Ensaiar" }).getAttribute("aria-disabled")).toBe("false"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ensaiar" }));
    });
    await waitFor(() => expect(mundo.eventos.some((e) => e === "gravar:ensaiarAgente")).toBe(true));
    expect(mundo.eventos.indexOf(`tarefa:${alvo.id}`)).toBeLessThan(mundo.eventos.indexOf("gravar:ensaiarAgente"));
    const chamada = mundo.gravados[0]?.chamadas[0];
    expect(chamada?.args[1]).toEqual({ texto: "Resuma a Tarefa", anchor: { type: "task", id: alvo.id } });
  });
});
