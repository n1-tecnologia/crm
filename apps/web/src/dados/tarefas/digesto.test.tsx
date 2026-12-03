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

const { obterSessao, parametrosDaUrl } = vi.hoisted(() => ({ obterSessao: vi.fn(), parametrosDaUrl: { atual: new URLSearchParams() } }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => parametrosDaUrl.atual,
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
  parametrosDaUrl.atual = new URLSearchParams();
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
    // Passada de UI: o detalhe do item é a dica dele ("12 das 21 Tarefas abertas estão vencidas."), com o número de vencidas à vista.
    expect(minhas.getAttribute("title")).toContain("12 das 21 Tarefas abertas estão vencidas.");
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

/* ───────────────────────────── 18-17 Task 2: Notificações, panorama do robô e Início ───────────────────────────── */

import { diaCivilNoFuso } from "@n1/dominio/recortes-de-tarefas";
import type { Task } from "@n1/dominio/types";
import { makeFormatters } from "@/features/shell/format";
import { montarPanorama } from "@/features/inicio/panorama-do-robo";
import { ResumoDoInicio } from "@/features/inicio/resumo-do-inicio";
import NotificacoesPage from "@/app/(shell)/notificacoes/page";

const SEM_ESTATISTICAS_DO_CRM = {
  desde: "2026-10-30T03:00:00.000Z",
  ate: "2026-11-06T23:59:59.999Z",
  fuso: "America/Sao_Paulo",
  mensagensEnviadas: [],
  conversasResolvidas: [],
  negociosGanhos: [],
};

/** Três Tarefas do seed, no lugar das que o servidor cortou em 50: o resto só existe no total. */
const tarefasDoSeed = (n: number, desde = 0): Task[] => structuredClone(servidorDoEstado.tasks.slice(desde, desde + n));

describe("a página de Notificações com o digesto do servidor (D-18-01)", () => {
  it("cada seção mostra o total exato do digesto e, cortada, diz \"Mostrando N de M\"; a Tarefa abre pelo id", async () => {
    const vencidas = tarefasDoSeed(3);
    digestoDoServidor = {
      ...digestoFalso(),
      notificacoes: {
        ...digestoFalso().notificacoes,
        vencidas,
        bloqueadas: tarefasDoSeed(2, 3),
        totais: { aprovacoes: 0, mencoes: 0, observadas: 0, vencidas: 60, bloqueadas: 2, execucoesFalhas: 0 },
        total: 62,
      },
    };
    // Passada de UI (U-052): as vencidas moram na aba "Vencidas" (`?aba=vencidas`), com o resumo e o caminho para todas.
    parametrosDaUrl.atual = new URLSearchParams({ aba: "vencidas" });
    render(
      <Raiz>
        <NotificacoesPage />
      </Raiz>,
    );
    // A lista do servidor veio cortada: o resumo diz o total exato (60) e que as à vista são só algumas delas.
    await waitFor(() => expect(screen.getByText("Você tem 60 Tarefas vencidas. Aqui estão 3 delas.")).toBeTruthy());
    expect(screen.getByText("Tarefas vencidas").closest("section")?.textContent).toContain("60");
    expect(screen.getByText("Ver as 60 em Minhas Tarefas")).toBeTruthy();
    const primeira = screen.getByText(vencidas[0]!.title, { selector: "span" }).closest("a");
    expect(primeira?.getAttribute("href")).toBe(`/estrutura/tarefas/${vencidas[0]!.id}`);
  });

  it("enquanto o digesto não chega a página não diz que nada aguarda o Membro", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/tarefas/digesto") return new Promise<Response>(() => undefined);
      return resposta(200, { ok: true, itens: [], total: 0 });
    });
    render(
      <Raiz>
        <NotificacoesPage />
      </Raiz>,
    );
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(0));
    expect(screen.queryByText("Nada aguarda você.")).toBeNull();
  });
});

describe("o panorama do robô com o digesto (D-18-01)", () => {
  it("as Tarefas abertas e vencidas vêm do digesto, as urgentes são as 3 primeiras vencidas e os totais de Notificações são os exatos", () => {
    const dados = buildSeed();
    const formato = makeFormatters(dados.workspace.locale);
    const vencidas = tarefasDoSeed(4);
    const digesto: DigestoDoMembro = {
      ...digestoFalso(),
      notificacoes: { ...digestoFalso().notificacoes, vencidas },
    };
    const panorama = montarPanorama(
      dados,
      MEMBRO,
      formato,
      new Date(),
      { total: 22, conversasTotal: 5, totais: digesto.notificacoes.totais },
      undefined,
      digesto,
    );
    expect(panorama.tarefas.abertas).toBe(21);
    expect(panorama.tarefas.vencidas).toBe(12);
    expect(panorama.tarefas.urgentes.map((u) => (typeof u === "string" ? u : u.titulo))).toEqual(vencidas.slice(0, 3).map((t) => t.title));
    expect(panorama.notificacoes).toEqual({ total: 22, mencoes: 2, aprovacoes: 0, conversas: 5, vencidas: 12 });
  });

  it("sem o digesto o robô não inventa número de Tarefa", () => {
    const dados = buildSeed();
    const panorama = montarPanorama(dados, MEMBRO, makeFormatters(dados.workspace.locale), new Date(), null, undefined, undefined);
    expect(panorama.tarefas).toEqual({ abertas: 0, vencidas: 0, urgentes: [] });
  });
});

describe("o Início com o digesto do servidor (D-18-01)", () => {
  function roteadorDoInicio(): void {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/tarefas/digesto") return resposta(200, { ok: true, revisao: REVISAO, digesto: digestoDoServidor });
      if (alvo.pathname === "/tarefas/estatisticas") {
        const agora = Date.now();
        return resposta(200, { ok: true, revisao: REVISAO, concluidas: [agora - 3_600_000, agora - 7_200_000, agora - 10_800_000, agora - 14_400_000] });
      }
      if (alvo.pathname === "/crm/inicio/estatisticas") return resposta(200, { ok: true, dados: SEM_ESTATISTICAS_DO_CRM });
      return resposta(200, { ok: true, itens: [], total: 0 });
    });
  }

  const atalho = (rotulo: string): HTMLElement => {
    const elo = screen.getByText(rotulo, { selector: "span" }).closest("a");
    if (!elo) throw new Error(`atalho ${rotulo} sem link`);
    return elo;
  };

  it("os atalhos de Tarefas e a vencida mais antiga são os do digesto, e cada um leva ao recorte de mesmo número", async () => {
    digestoDoServidor = {
      ...digestoFalso(),
      vencidaMaisAntiga: { form: "civilDay", value: "2026-11-20" },
    };
    roteadorDoInicio();
    render(
      <Raiz>
        <ResumoDoInicio />
      </Raiz>,
    );
    await waitFor(() => expect(atalho("Tarefas abertas").textContent).toContain("21"));
    expect(atalho("Tarefas abertas").textContent).toContain("2 em andamento");
    expect(atalho("Tarefas abertas").getAttribute("href")).toBe("/estrutura/tarefas?recorte=abertas");
    expect(atalho("Vencidas").textContent).toContain("12");
    expect(atalho("Vencidas").textContent).toMatch(/a mais antiga venceu em 20\/11\/2026/);
    expect(atalho("Para hoje").textContent).toContain("1");
    expect(atalho("Para hoje").getAttribute("href")).toBe("/estrutura/tarefas?recorte=hoje");
  });

  it("enquanto o digesto não chega os atalhos de Tarefas não mostram número", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/tarefas/digesto") return new Promise<Response>(() => undefined);
      if (alvo.pathname === "/crm/inicio/estatisticas") return resposta(200, { ok: true, dados: SEM_ESTATISTICAS_DO_CRM });
      return resposta(200, { ok: true, itens: [], total: 0 });
    });
    render(
      <Raiz>
        <ResumoDoInicio />
      </Raiz>,
    );
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(c[0] as string).pathname === "/tarefas/digesto")).toBe(true));
    for (const rotulo of ["Tarefas abertas", "Vencidas", "Para hoje"]) expect(atalho(rotulo).textContent).not.toMatch(/\d/);
  });

  it("as Tarefas concluídas das Estatísticas vêm de GET /tarefas/estatisticas?periodo=, sem baixar as Tarefas", async () => {
    roteadorDoInicio();
    render(
      <Raiz>
        <ResumoDoInicio />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: /Tarefas concluídas/ }).textContent).toContain("4"));
    const pedido = fetchMock.mock.calls.map((c) => new URL(c[0] as string)).find((u) => u.pathname === "/tarefas/estatisticas");
    expect(pedido?.searchParams.get("periodo")).toBe("semana");
    expect(pedido?.searchParams.has("membroId")).toBe(false);
    expect(diaCivilNoFuso(new Date(), "America/Sao_Paulo")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

/* ───────────────────────────── 18-17 Task 3: Minhas Tarefas paginada pelo servidor ───────────────────────────── */

import { fireEvent, within } from "@testing-library/react";
import type { RecorteDasMinhas } from "@n1/dominio/digesto-do-membro";
import TarefasPage from "@/app/(shell)/estrutura/tarefas/page";

describe("Minhas Tarefas paginada pelo servidor (D-18-01)", () => {
  const CONTAGENS: Record<RecorteDasMinhas, number> = { minhas: 130, abertas: 120, vencidas: 7, hoje: 2, semana: 9, todas: 400 };

  /** `n` Tarefas do seed clonadas com id e título próprios, na Lista da primeira Tarefa do seed (que a estrutura traz). */
  function tarefasDeTeste(prefixo: string, n: number): Task[] {
    const base = servidorDoEstado.tasks[0]!;
    return Array.from({ length: n }, (_, i) => ({ ...structuredClone(base), id: `tsk_${prefixo}_${i}`, title: `${prefixo} ${i}` }));
  }

  let doRecorte: Record<RecorteDasMinhas, Task[]>;

  function roteadorDasMinhas(): void {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname !== "/tarefas/minhas") return resposta(200, { ok: true, itens: [], total: 0 });
      const recorte = (alvo.searchParams.get("recorte") ?? "minhas") as RecorteDasMinhas;
      const limite = Number(alvo.searchParams.get("limite"));
      const deslocamento = Number(alvo.searchParams.get("deslocamento"));
      return resposta(200, {
        ok: true,
        revisao: REVISAO,
        itens: doRecorte[recorte].slice(deslocamento, deslocamento + limite),
        total: CONTAGENS[recorte],
        contagens: CONTAGENS,
      });
    });
  }

  const pedidosDasMinhas = (): URL[] => fetchMock.mock.calls.map((c) => new URL(c[0] as string)).filter((u) => u.pathname === "/tarefas/minhas");
  const titulosNaTela = (prefixo: string): number => screen.queryAllByText(new RegExp(`^${prefixo} \\d+$`)).length;

  beforeEach(() => {
    // Passada de UI: a aba inicial de Minhas Tarefas é "Abertas" (as fechadas de anos atrás não abrem mais a tela); estes
    // casos medem a paginação da aba "Atribuídas a mim", que o endereço escolhe.
    parametrosDaUrl.atual = new URLSearchParams({ recorte: "minhas" });
    doRecorte = {
      minhas: tarefasDeTeste("minha", 130),
      abertas: tarefasDeTeste("aberta", 120),
      vencidas: tarefasDeTeste("vencida", 7),
      hoje: tarefasDeTeste("hoje", 2),
      semana: tarefasDeTeste("semana", 9),
      todas: tarefasDeTeste("todas", 400),
    };
    roteadorDasMinhas();
  });

  it("a primeira página são as 50 primeiras do recorte, o contador de cada aba é o total do servidor e o cabeçalho diz \"N de M\"", async () => {
    render(
      <Raiz>
        <TarefasPage />
      </Raiz>,
    );
    await waitFor(() => expect(titulosNaTela("minha")).toBe(50));
    const [primeiro] = pedidosDasMinhas();
    expect(primeiro?.searchParams.get("recorte")).toBe("minhas");
    expect(primeiro?.searchParams.get("limite")).toBe("50");
    expect(primeiro?.searchParams.get("deslocamento")).toBe("0");
    expect(primeiro?.searchParams.has("membroId")).toBe(false);
    for (const [aba, total] of [["Atribuídas a mim", 130], ["Abertas", 120], ["Vencidas", 7], ["Hoje", 2], ["Esta semana", 9], ["Todas que eu vejo", 400]] as const) {
      expect(within(screen.getByRole("tab", { name: new RegExp(aba) })).getByText(String(total))).toBeTruthy();
    }
    // Passada de UI: o cabeçalho conta o recorte aberto ("130 Tarefas"); o total de cada recorte já está no contador da aba.
    expect(screen.getByText("130 Tarefas")).toBeTruthy();
    expect(screen.getByText("Mostrando 50 de 130")).toBeTruthy();
  });

  it("\"Mostrar mais\" pede o deslocamento seguinte e acrescenta; ao fim das Tarefas o botão some", async () => {
    render(
      <Raiz>
        <TarefasPage />
      </Raiz>,
    );
    await waitFor(() => expect(titulosNaTela("minha")).toBe(50));
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));
    await waitFor(() => expect(titulosNaTela("minha")).toBe(100));
    expect(pedidosDasMinhas().map((u) => u.searchParams.get("deslocamento"))).toEqual(expect.arrayContaining(["0", "50"]));
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));
    await waitFor(() => expect(titulosNaTela("minha")).toBe(130));
    expect(screen.queryByRole("button", { name: "Mostrar mais" })).toBeNull();
    expect(screen.getByText("Mostrando 130 de 130")).toBeTruthy();
  });

  it("enquanto a próxima página não chega o botão fica desabilitado e as Tarefas que já estavam continuam à vista", async () => {
    render(
      <Raiz>
        <TarefasPage />
      </Raiz>,
    );
    await waitFor(() => expect(titulosNaTela("minha")).toBe(50));
    const resposta0 = fetchMock.getMockImplementation() as (url: string) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string) => {
      if (new URL(url).searchParams.get("deslocamento") === "50") return new Promise<Response>(() => undefined);
      return resposta0(url);
    });
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Mostrar mais/ }).getAttribute("aria-disabled")).toBe("true"));
    expect(titulosNaTela("minha")).toBe(50);
  });

  it("trocar de aba volta ao começo do recorte novo e o contador não perde o que já tinha", async () => {
    render(
      <Raiz>
        <TarefasPage />
      </Raiz>,
    );
    await waitFor(() => expect(titulosNaTela("minha")).toBe(50));
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));
    await waitFor(() => expect(titulosNaTela("minha")).toBe(100));
    fireEvent.click(screen.getByRole("tab", { name: /Vencidas/ }));
    await waitFor(() => expect(titulosNaTela("vencida")).toBe(7));
    expect(titulosNaTela("minha")).toBe(0);
    const ultimo = pedidosDasMinhas().at(-1);
    expect(ultimo?.searchParams.get("recorte")).toBe("vencidas");
    expect(ultimo?.searchParams.get("deslocamento")).toBe("0");
    expect(screen.getByText("7 Tarefas")).toBeTruthy();
  });

  it("?recorte= da URL continua escolhendo a aba inicial", async () => {
    parametrosDaUrl.atual = new URLSearchParams({ recorte: "semana" });
    render(
      <Raiz>
        <TarefasPage />
      </Raiz>,
    );
    await waitFor(() => expect(titulosNaTela("semana")).toBe(9));
    expect(pedidosDasMinhas()[0]?.searchParams.get("recorte")).toBe("semana");
    expect(screen.getByRole("tab", { name: /Esta semana/ }).getAttribute("aria-selected")).toBe("true");
  });

  it("antes da primeira página as abas não têm número e o cabeçalho não diz quantas Tarefas há", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
    render(
      <Raiz>
        <TarefasPage />
      </Raiz>,
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(within(screen.getByRole("tab", { name: /Todas que eu vejo/ })).queryByText(/\d/)).toBeNull();
    expect(screen.queryByText(/Tarefas ativas/)).toBeNull();
  });
});
