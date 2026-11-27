// @vitest-environment jsdom
/**
 * Fase 18 (18-17, D-18-01): o selo, o sino, a barra global, as Notificações, o Início e Minhas Tarefas leem do digesto
 * do servidor, não de `state.tasks`.
 *
 * Prova, com o `StoreProvider` de verdade e `fetch` falso: em modo fatiado `useDigestoDoMembro` chama
 * `GET /tarefas/digesto` com a revisão do servidor na chave do SWR (subir a revisão relê; a revisão nunca vai na query);
 * em modo inteiro devolve `digestoDoMembro` sobre o store, sem rede; o sino soma o digesto com o `total` das Conversas
 * (12 vencidas + 3 bloqueadas + 2 menções + 5 Conversas = 22); sem o digesto o selo não inventa número.
 */

import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, semInativos } from "@n1/dominio/fatias-do-estado";
import { digestoDoMembro, type DigestoDoMembro } from "@n1/dominio/digesto-do-membro";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { StoreProvider, useRehidratar } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { BarraGlobal } from "@/features/shell/barra-global";
import { useNotificacoesDoMembro } from "@/features/shell/use-notificacoes";
import { useDigestoDoMembro } from "./digesto";

const MEMBRO = "mem_thiago";
const REVISAO = 7;

const servidorDoEstado = buildSeed();
const ativoDoServidor = (): DataState => semInativos(visibilidadePara(servidorDoEstado, MEMBRO).estado).estado;

/** Um digesto de um Membro com 12 vencidas, 3 bloqueadas e 2 menções (17 sem as Conversas); 21 abertas. */
function digestoFalso(): DigestoDoMembro {
  return {
    abertas: { total: 21, itens: [] },
    contagens: { minhas: 25, abertas: 21, vencidas: 12, hoje: 1, semana: 3, todas: 40 },
    grupos: { vencidas: 12, emAndamento: 2, proximas: 3, depois: 4 },
    hoje: [],
    notificacoes: {
      aprovacoes: [],
      mencoes: [],
      observadas: [],
      vencidas: [],
      bloqueadas: [],
      execucoesFalhas: [],
      totais: { aprovacoes: 0, mencoes: 2, observadas: 0, vencidas: 12, bloqueadas: 3, execucoesFalhas: 0 },
      total: 17,
    },
  };
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;
let revisaoDoServidor: number;
let digestoDoServidor: DigestoDoMembro;
let conversasAbertas: number;
const estrutura = vi.fn<NonNullable<Transporte["estrutura"]>>();

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  estrutura,
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  digestoDoServidor = digestoFalso();
  conversasAbertas = 5;
  fetchMock = vi.fn(async (url: string) => {
    const alvo = new URL(url);
    if (alvo.pathname === "/tarefas/digesto") return resposta(200, { ok: true, revisao: revisaoDoServidor, digesto: digestoDoServidor });
    if (alvo.pathname === "/conversas") {
      const total = alvo.searchParams.get("situacao") === "aberta" ? conversasAbertas : 0;
      return resposta(200, { ok: true, itens: [], total });
    }
    return resposta(200, { ok: true, itens: [], total: 0 });
  });
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
  revisaoDoServidor = REVISAO;
  estrutura.mockReset().mockImplementation(async () => ({
    data: structuredClone(estruturaDoEstado(ativoDoServidor(), MEMBRO)),
    ordens: {} as Ordens,
    revisao: revisaoDoServidor,
    sequencia: maiorIdDe(servidorDoEstado),
    memberId: MEMBRO,
    fatiado: true as const,
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const sonda: { rehidratar: (() => Promise<void>) | undefined } = { rehidratar: undefined };

function Espia(): null {
  const rehidratar = useRehidratar();
  useEffect(() => {
    sonda.rehidratar = rehidratar;
  });
  return null;
}

function Raiz({ fatiado = true, children }: { readonly fatiado?: boolean; readonly children: ReactNode }) {
  const data = fatiado ? structuredClone(estruturaDoEstado(ativoDoServidor(), MEMBRO)) : ativoDoServidor();
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, errorRetryInterval: 10 }}>
      <StoreProvider
        sessao={{ memberId: MEMBRO }}
        estadoInicial={{ data, revisao: REVISAO, ordens: {}, sequencia: maiorIdDe(servidorDoEstado), ...(fatiado ? { fatiado: true } : {}) }}
        transporte={transporte}
      >
        <Espia />
        {children}
      </StoreProvider>
    </SWRConfig>
  );
}

const chamadasAoDigesto = (): URL[] => fetchMock.mock.calls.map((c) => new URL(c[0] as string)).filter((u) => u.pathname === "/tarefas/digesto");

describe("useDigestoDoMembro (D-18-01)", () => {
  it("em modo fatiado chama GET /tarefas/digesto com o Bearer, sem a revisão na query, e não devolve nada antes da resposta", async () => {
    let responder: (r: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));
    const { result } = renderHook(() => useDigestoDoMembro(), { wrapper: ({ children }) => <Raiz>{children}</Raiz> });
    expect(result.current).toBeUndefined();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/tarefas/digesto");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");

    await act(async () => {
      responder(resposta(200, { ok: true, revisao: REVISAO, digesto: digestoDoServidor }));
    });
    await waitFor(() => expect(result.current?.abertas.total).toBe(21));
    expect(result.current?.notificacoes.total).toBe(17);
  });

  it("subir a revisão do servidor no store faz uma nova chamada e o número novo entra sem recarregar", async () => {
    const { result } = renderHook(() => useDigestoDoMembro(), { wrapper: ({ children }) => <Raiz>{children}</Raiz> });
    await waitFor(() => expect(result.current?.abertas.total).toBe(21));
    expect(chamadasAoDigesto()).toHaveLength(1);

    digestoDoServidor = { ...digestoFalso(), abertas: { total: 22, itens: [] } };
    revisaoDoServidor = REVISAO + 1;
    await act(async () => {
      await sonda.rehidratar?.();
    });
    await waitFor(() => expect(chamadasAoDigesto()).toHaveLength(2));
    await waitFor(() => expect(result.current?.abertas.total).toBe(22));
  });

  it("em modo inteiro não chama a rede e devolve o digesto do domínio sobre o estado que já tem", async () => {
    const esperado = digestoDoMembro(ativoDoServidor(), MEMBRO, new Date());
    const { result } = renderHook(() => useDigestoDoMembro(), { wrapper: ({ children }) => <Raiz fatiado={false}>{children}</Raiz> });
    expect(result.current?.abertas.total).toBe(esperado.abertas.total);
    expect(result.current?.contagens).toEqual(esperado.contagens);
    expect(result.current?.notificacoes.total).toBe(esperado.notificacoes.total);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("useNotificacoesDoMembro com o digesto do servidor (D-18-01)", () => {
  it("soma o digesto (12 vencidas, 3 bloqueadas, 2 menções) com as 5 Conversas: o sino mostra 22", async () => {
    const { result } = renderHook(() => useNotificacoesDoMembro(), { wrapper: ({ children }) => <Raiz>{children}</Raiz> });
    await waitFor(() => expect(result.current.total).toBe(22));
    expect(result.current.carregando).toBe(false);
    expect(result.current.totais).toEqual({ aprovacoes: 0, mencoes: 2, observadas: 0, vencidas: 12, bloqueadas: 3, execucoesFalhas: 0 });
    expect(result.current.conversasTotal).toBe(5);
  });

  it("sem o digesto o selo não inventa número: carregando e total 0, mesmo com as Conversas já respondidas", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/tarefas/digesto") return new Promise<Response>(() => undefined);
      return resposta(200, { ok: true, itens: [], total: alvo.searchParams.get("situacao") === "aberta" ? 5 : 0 });
    });
    const { result } = renderHook(() => useNotificacoesDoMembro(), { wrapper: ({ children }) => <Raiz>{children}</Raiz> });
    await waitFor(() => expect(fetchMock.mock.calls.filter((c) => new URL(c[0] as string).pathname === "/conversas")).toHaveLength(2));
    expect(result.current.carregando).toBe(true);
    expect(result.current.total).toBe(0);
  });

  it("em modo inteiro o total é o de notificacoesDoMembro sobre o store mais o das Conversas, sem pedir o digesto", async () => {
    const dados = ativoDoServidor();
    const semConversas = digestoDoMembro(dados, MEMBRO, new Date()).notificacoes.total;
    const { result } = renderHook(() => useNotificacoesDoMembro(), { wrapper: ({ children }) => <Raiz fatiado={false}>{children}</Raiz> });
    await waitFor(() => expect(result.current.total).toBe(semConversas + 5));
    expect(chamadasAoDigesto()).toHaveLength(0);
  });
});

describe("a barra global com o digesto do servidor (D-18-01)", () => {
  it("o número de Minhas Tarefas é o de vencidas do digesto, o detalhe diz as abertas, e o sino mostra 22", async () => {
    render(
      <Raiz>
        <BarraGlobal />
      </Raiz>,
    );
    const minhas = await screen.findByRole("link", { name: /Minhas Tarefas/ });
    await waitFor(() => expect(minhas.textContent).toContain("12"));
    expect(minhas.textContent).toContain("21 atribuídas, 12 vencidas");
    const sino = screen.getByRole("link", { name: /Notificações/ });
    await waitFor(() => expect(sino.textContent).toContain("22"));
  });

  it("antes do digesto a barra não mostra número em lugar nenhum", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/tarefas/digesto") return new Promise<Response>(() => undefined);
      return resposta(200, { ok: true, itens: [], total: 0 });
    });
    render(
      <Raiz>
        <BarraGlobal />
      </Raiz>,
    );
    const minhas = await screen.findByRole("link", { name: /Minhas Tarefas/ });
    expect(minhas.textContent).not.toMatch(/\d/);
    expect(screen.getByRole("link", { name: /Notificações/ }).textContent).not.toMatch(/\d/);
  });
});
