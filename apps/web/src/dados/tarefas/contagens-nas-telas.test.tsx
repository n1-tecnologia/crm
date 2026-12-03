// @vitest-environment jsdom
/**
 * Fase 18 (D-18-06, T-18-43): a Pasta, o Painel de Sprint, o diálogo de mover Lista e as configurações da Lista leem a
 * contagem de Tarefas do servidor (`GET /listas/contagens`) e nunca de `state.tasks`.
 *
 * O store é o FATIADO de verdade (só a estrutura do Espaço, nenhuma Tarefa) e o `fetch` é falso: se alguma tela ainda
 * contasse em `state.tasks`, veria zero Tarefas e o teste acusaria. Antes da resposta nenhuma tela afirma um número
 * (nunca um 0 inventado), e o interruptor do modelo de Tarefa fica desabilitado até a contagem chegar.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { enableSprints } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, semInativos, type ContagemDaLista } from "@n1/dominio/fatias-do-estado";
import type { DataState } from "@n1/dominio/state";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
const navegacao = vi.hoisted(() => ({ params: new URLSearchParams() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => navegacao.params,
}));

import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import PastaPage from "@/app/(shell)/estrutura/pastas/[pasta]/page";
import { ContainerSettings } from "@/features/estrutura/container-settings";
import { MoverConteinerDialog } from "@/features/estrutura/mover-conteiner-dialog";

const PASTA = "fld_propostas";
const LISTA = "lst_propostas";

let servidor: DataState;
let dono: string;
let fetchMock: ReturnType<typeof vi.fn>;

function contagens(porLista: Record<string, Partial<ContagemDaLista>>): Response {
  const corpo: Record<string, ContagemDaLista> = {};
  for (const [id, c] of Object.entries(porLista)) corpo[id] = { total: 0, abertas: 0, todas: 0, ativas: 0, foraDaLixeira: 0, ...c };
  return { ok: true, status: 200, json: async () => ({ ok: true, revisao: 1, contagens: corpo }) } as Response;
}

/** Segura a resposta de `GET /listas/contagens` até o teste soltá-la (o `fetch` sai depois de a sessão ser lida). */
function segurarContagens(): (r: Response) => Promise<void> {
  let responder: (r: Response) => void = () => undefined;
  fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));
  return async (r) => {
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => responder(r));
  };
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  servidor = buildSeed();
  dono = servidor.workspace.ownerMemberId;
  // A Pasta de Propostas ganha sprints: a Lista dela passa a ser uma sprint, e o Painel de Sprint a mostra.
  const habilitou = enableSprints(servidor, dono, PASTA, 14);
  expect(habilitou.ok).toBe(true);
  navegacao.params = new URLSearchParams();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
};

function Raiz({ children }: { readonly children: ReactNode }) {
  const data = structuredClone(estruturaDoEstado(semInativos(visibilidadePara(servidor, dono).estado).estado, dono));
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, errorRetryInterval: 10 }}>
      <StoreProvider
        sessao={{ memberId: dono }}
        estadoInicial={{ data, revisao: 1, ordens: {}, sequencia: maiorIdDe(servidor), fatiado: true }}
        transporte={transporte}
      >
        {children}
      </StoreProvider>
    </SWRConfig>
  );
}

const linhaDaLista = (): HTMLElement => document.querySelector<HTMLElement>(`a[href="/estrutura/listas/${LISTA}"]`)!;

describe("a página da Pasta e o Painel de Sprint (D-18-06)", () => {
  async function montarPasta() {
    const params = Promise.resolve({ pasta: PASTA });
    await act(async () => {
      render(
        <Raiz>
          <Suspense fallback="carregando">
            <PastaPage params={params} />
          </Suspense>
        </Raiz>,
      );
    });
  }

  it("antes da resposta nenhum número aparece; depois a Pasta e a sprint mostram o `abertas` do servidor, e a Lista não some", async () => {
    const soltar = segurarContagens();
    await montarPasta();
    expect(linhaDaLista()).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/\d+ abertas?\b/);
    expect(document.body.textContent).not.toMatch(/\d+ aberta\(s\)/);

    await soltar(contagens({ [LISTA]: { abertas: 5, total: 6, todas: 8 } }));
    // A sprint é uma linha da régua "Sprints" (só o nome é link): o "N abertas" mora na linha, no `li`.
    await waitFor(() => expect(linhaDaLista().closest("li")?.textContent).toMatch(/5 abertas/));
  });

  it("fechar a sprint diz quantas Tarefas abertas vão para a próxima, e sem a contagem não inventa o número", async () => {
    const soltar = segurarContagens();
    await montarPasta();
    // A sprint é a Lista da Pasta; o "Fechar sprint…" mora no ⋯ da linha dela, e só existe com ela ativa.
    fireEvent.click(screen.getByRole("button", { name: /^Ações da sprint / }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fechar sprint…" }));
    expect(screen.getByText(/^As Tarefas abertas vão para/)).toBeTruthy();

    await soltar(contagens({ [LISTA]: { abertas: 4, total: 5, todas: 5 } }));
    await waitFor(() => expect(screen.getByText(/^4 Tarefas abertas vão para/)).toBeTruthy());
  });
});

describe("o diálogo de mover Lista (D-18-06)", () => {
  function montarMover() {
    navegacao.params = new URLSearchParams({ mover: LISTA });
    render(
      <Raiz>
        <MoverConteinerDialog />
      </Raiz>,
    );
  }

  it("sem a contagem diz a frase genérica; com ela, os três casos de hoje (0, 1 e N) pelo `todas`", async () => {
    const soltar = segurarContagens();
    montarMover();
    expect(screen.getByText("A Lista e as Tarefas dela mudam de lugar juntas.")).toBeTruthy();

    await soltar(contagens({ [LISTA]: { abertas: 1, total: 2, todas: 3 } }));
    await waitFor(() => expect(screen.getByText("A Lista e as suas 3 Tarefas mudam de lugar juntas.")).toBeTruthy());
  });

  it("uma Tarefa no singular e nenhuma Tarefa", async () => {
    fetchMock.mockResolvedValueOnce(contagens({ [LISTA]: { todas: 1 } }));
    montarMover();
    await waitFor(() => expect(screen.getByText("A Lista e a sua Tarefa mudam de lugar juntas.")).toBeTruthy());
    cleanup();

    fetchMock.mockResolvedValueOnce(contagens({ [LISTA]: { todas: 0 } }));
    montarMover();
    await waitFor(() => expect(screen.getByText("A Lista muda de lugar.")).toBeTruthy());
  });

  it("mover uma Pasta não pede a contagem (a frase da Pasta não a usa)", async () => {
    navegacao.params = new URLSearchParams({ mover: PASTA });
    render(
      <Raiz>
        <MoverConteinerDialog />
      </Raiz>,
    );
    expect(screen.getByText("A Pasta, as Listas e as Tarefas dela mudam de lugar juntas.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("as configurações da Lista (D-18-06, T-18-43)", () => {
  function montarConfiguracoes(kind: "list" | "space", id: string) {
    navegacao.params = new URLSearchParams({ aba: "modelo-e-canais" });
    render(
      <Raiz>
        <ContainerSettings kind={kind} id={id} />
      </Raiz>,
    );
  }

  const interruptor = (): HTMLElement => screen.getByRole("switch", { name: /Tarefas conversacionais/ });

  it("enquanto a contagem não chega o interruptor do modelo fica desabilitado com a frase de espera, nunca liberado por falta de dado", async () => {
    const soltar = segurarContagens();
    montarConfiguracoes("list", LISTA);
    expect(screen.getByText("Conferindo se a Lista tem Tarefas…")).toBeTruthy();
    expect(interruptor().hasAttribute("disabled") || interruptor().getAttribute("aria-disabled") === "true").toBe(true);

    await soltar(contagens({ [LISTA]: { todas: 0 } }));
    await waitFor(() => expect(screen.queryByText("Conferindo se a Lista tem Tarefas…")).toBeNull());
    expect(interruptor().hasAttribute("disabled") || interruptor().getAttribute("aria-disabled") === "true").toBe(false);
  });

  it("`todas > 0` (a lixeira conta) trava o modelo com a frase de sempre, mesmo sem nenhuma `aberta`", async () => {
    fetchMock.mockResolvedValueOnce(contagens({ [LISTA]: { abertas: 0, total: 0, todas: 2 } }));
    montarConfiguracoes("list", LISTA);
    await waitFor(() => expect(screen.getByText("O modelo de Tarefa não muda numa Lista que já tem Tarefas.")).toBeTruthy());
    expect(interruptor().hasAttribute("disabled") || interruptor().getAttribute("aria-disabled") === "true").toBe(true);
  });

  it("as configurações de um Espaço não pedem a contagem", async () => {
    navegacao.params = new URLSearchParams();
    render(
      <Raiz>
        <ContainerSettings kind="space" id="spc_com" />
      </Raiz>,
    );
    expect(within(document.body).getAllByRole("tab").length).toBeGreaterThan(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
