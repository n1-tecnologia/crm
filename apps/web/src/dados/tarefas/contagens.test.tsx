// @vitest-environment jsdom
/**
 * Fase 18 (D-18-06): as contagens por Lista vêm do servidor, não de `state.tasks`.
 *
 * Prova, com o `StoreProvider` de verdade e `fetch` falso: em modo fatiado `useContagensDasListas` chama
 * `GET /listas/contagens` com a revisão do servidor na chave do SWR (subir a revisão relê, e a revisão nunca vai na
 * query: a rota é `.strict()`); em modo inteiro não chama a rede e devolve a conta do domínio; e a página do Espaço
 * mostra "N abertas" com o número da resposta, sem nada enquanto ela não chega (nunca um 0 inventado).
 */

import { Suspense, useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { contagensPorLista, estruturaDoEstado, semInativos, type ContagemDaLista } from "@n1/dominio/fatias-do-estado";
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
import EspacoPage from "@/app/(shell)/estrutura/espacos/[espaco]/page";
import { useContagemDaLista, useContagensDasListas } from "./contagens";

const MEMBRO = "mem_thiago";
const COMERCIAL = "spc_com";
const PROSPECCAO = "lst_prospeccao";
const INDICADORES = "lst_indicadores";
const POS_VENDA = "lst_pos_venda";
const REVISAO = 7;

const servidorDoEstado = buildSeed();
const ativoDoServidor = (): DataState => semInativos(visibilidadePara(servidorDoEstado, MEMBRO).estado).estado;

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

function contagens(abertas: Record<string, number>, revisao = REVISAO): Response {
  const porLista: Record<string, ContagemDaLista> = {};
  for (const [id, n] of Object.entries(abertas)) porLista[id] = { total: n + 2, abertas: n, todas: n + 3, ativas: n + 2, foraDaLixeira: n + 3 };
  return resposta(200, { ok: true, revisao, contagens: porLista });
}

let fetchMock: ReturnType<typeof vi.fn>;
let revisaoDoServidor: number;
const estrutura = vi.fn<NonNullable<Transporte["estrutura"]>>();

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  estrutura,
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  fetchMock = vi.fn();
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

function Leitor() {
  const todas = useContagensDasListas();
  const uma = useContagemDaLista(PROSPECCAO);
  const outra = useContagemDaLista("lst_que_nao_existe");
  return (
    <div>
      <div data-testid="todas">{todas === undefined ? "sem-dado" : JSON.stringify(todas[PROSPECCAO])}</div>
      <div data-testid="uma">{uma === undefined ? "sem-dado" : `${uma.abertas}/${uma.total}/${uma.todas}`}</div>
      <div data-testid="outra">{outra === undefined ? "sem-dado" : "tem"}</div>
    </div>
  );
}

const texto = (id: string): string | null | undefined => screen.getByTestId(id).textContent;

describe("useContagensDasListas (D-18-06)", () => {
  it("em modo fatiado chama GET /listas/contagens com o Bearer, sem a revisão na query, e não mostra nada antes da resposta", async () => {
    let responder: (r: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));

    render(
      <Raiz>
        <Leitor />
      </Raiz>,
    );
    expect(texto("uma")).toBe("sem-dado");
    expect(texto("todas")).toBe("sem-dado");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/listas/contagens");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");

    await act(async () => {
      responder(contagens({ [PROSPECCAO]: 7 }));
    });
    await waitFor(() => expect(texto("uma")).toBe("7/9/10"));
    expect(texto("todas")).toBe(JSON.stringify({ total: 9, abertas: 7, todas: 10, ativas: 9, foraDaLixeira: 10 }));
    // Lista que a resposta não traz (o servidor só conta as que o Membro alcança): sem dado, nunca um 0.
    expect(texto("outra")).toBe("sem-dado");
  });

  it("subir a revisão do servidor no store faz uma nova chamada e o número novo entra sem recarregar", async () => {
    fetchMock.mockResolvedValueOnce(contagens({ [PROSPECCAO]: 7 }));
    render(
      <Raiz>
        <Leitor />
      </Raiz>,
    );
    await waitFor(() => expect(texto("uma")).toBe("7/9/10"));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValueOnce(contagens({ [PROSPECCAO]: 8 }, REVISAO + 1));
    revisaoDoServidor = REVISAO + 1;
    await act(async () => {
      await sonda.rehidratar?.();
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(texto("uma")).toBe("8/10/11"));
    const [url] = fetchMock.mock.calls[1] as [string];
    expect(url).toBe("http://api/listas/contagens");
  });

  it("enquanto a contagem nova não chega, o número que já tinha continua na tela (sem piscar)", async () => {
    fetchMock.mockResolvedValueOnce(contagens({ [PROSPECCAO]: 7 }));
    render(
      <Raiz>
        <Leitor />
      </Raiz>,
    );
    await waitFor(() => expect(texto("uma")).toBe("7/9/10"));

    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    revisaoDoServidor = REVISAO + 1;
    await act(async () => {
      await sonda.rehidratar?.();
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(texto("uma")).toBe("7/9/10");
  });

  it("em modo inteiro não chama a rede e devolve a conta do domínio sobre o estado que já tem", async () => {
    const esperado = contagensPorLista(ativoDoServidor())[PROSPECCAO]!;
    expect(esperado.todas).toBeGreaterThan(0);
    render(
      <Raiz fatiado={false}>
        <Leitor />
      </Raiz>,
    );
    expect(texto("uma")).toBe(`${esperado.abertas}/${esperado.total}/${esperado.todas}`);
    expect(texto("outra")).toBe("sem-dado");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a página do Espaço com as contagens do servidor (D-18-06)", () => {
  async function montar() {
    const params = Promise.resolve({ espaco: COMERCIAL });
    await act(async () => {
      render(
        <Raiz>
          <Suspense fallback="carregando">
            <EspacoPage params={params} />
          </Suspense>
        </Raiz>,
      );
    });
  }

  const linhaDe = (listId: string): HTMLElement => document.querySelector<HTMLElement>(`a[href="/estrutura/listas/${listId}"]`)!;

  it("antes da resposta a linha da Lista não tem o rótulo de contagem; depois mostra o `abertas` do servidor", async () => {
    let responder: (r: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));
    await montar();

    expect(linhaDe(PROSPECCAO)).not.toBeNull();
    expect(linhaDe(PROSPECCAO).textContent).not.toMatch(/abertas?/);
    expect(document.body.textContent).not.toMatch(/\d+ abertas?/);

    await act(async () => {
      responder(contagens({ [PROSPECCAO]: 7, [INDICADORES]: 1, [POS_VENDA]: 0 }));
    });
    await waitFor(() => expect(linhaDe(PROSPECCAO).textContent).toMatch(/7 abertas/));
    expect(linhaDe(INDICADORES).textContent).toMatch(/1 aberta(?!s)/);
    expect(linhaDe(POS_VENDA).textContent).toMatch(/0 abertas/);
  });

  it("a Lista que a resposta não traz fica sem número, nunca com um 0 inventado", async () => {
    fetchMock.mockResolvedValueOnce(contagens({ [PROSPECCAO]: 4 }));
    await montar();
    await waitFor(() => expect(linhaDe(PROSPECCAO).textContent).toMatch(/4 abertas/));
    expect(linhaDe(INDICADORES).textContent).not.toMatch(/abertas?/);
  });
});
