// @vitest-environment jsdom
/**
 * Fase 18 (D-18-05, D-18-10): o grupo "Tarefas" da Busca vem de `GET /tarefas?q=`, não de `state.tasks`.
 *
 * O hook: o termo só vira pedido 250 ms depois da última tecla (UMA requisição por pausa), com 2 caracteres no mínimo,
 * e a resposta de um termo antigo nunca aparece no lugar do termo atual. A página: o grupo mostra os `itens` da rota
 * com o `total`, a opção se chama "Incluir arquivadas" e nenhum grupo pede a lixeira. Na página a pausa é do CAMPO (uma só,
 * provada em `app/(shell)/buscar/digitacao.test.tsx`) e o hook vai com `semPausa`: aberta por link, a Busca pede na hora.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { Task } from "@n1/dominio/types";

const { obterSessao, parametros } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  parametros: { atual: new URLSearchParams() },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/buscar",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => parametros.atual,
}));

import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import BuscarPage from "@/app/(shell)/buscar/page";
import { ATRASO_DA_BUSCA_MS, chaveDaBuscaDeTarefas, useBuscaDeTarefas, type OpcoesDaBuscaDeTarefas } from "./busca";

const THIAGO = "mem_thiago";

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

const tarefa = (id: string, title: string): Task => ({ id, title }) as unknown as Task;

function paginaDeTarefas(itens: readonly Task[], total = itens.length): Response {
  return resposta(200, { ok: true, revisao: 1, itens, total });
}

let fetchMock: ReturnType<typeof vi.fn>;

/** As chamadas a `/tarefas`, como URLs. */
const chamadasDeTarefas = (): URL[] =>
  fetchMock.mock.calls.map((c) => new URL(c[0] as string)).filter((url) => url.pathname === "/tarefas");

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
  parametros.atual = new URLSearchParams();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function raiz({ children }: { readonly children: ReactNode }) {
  return <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{children}</SWRConfig>;
}

/** Deixa o que está pendente (promessas e o temporizador do SWR) correr, sem mexer no relógio. */
async function correr(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("chaveDaBuscaDeTarefas", () => {
  it("monta /tarefas na ordem q, incluirArquivadas, responsavelId, tipoId, abertas, limite", () => {
    expect(
      chaveDaBuscaDeTarefas({ limite: 10, abertas: true, tipoId: "tpo_1", responsavelId: "mem_1", incluirArquivadas: true, q: "con trato" }),
    ).toBe("/tarefas?q=con+trato&incluirArquivadas=1&responsavelId=mem_1&tipoId=tpo_1&abertas=1&limite=10");
  });

  it("sem q, sem arquivadas e sem o resto fica só o limite", () => {
    expect(chaveDaBuscaDeTarefas({ limite: 10 })).toBe("/tarefas?limite=10");
    expect(chaveDaBuscaDeTarefas({ q: "  ", incluirArquivadas: false, limite: 5 })).toBe("/tarefas?limite=5");
  });
});

describe("useBuscaDeTarefas (D-18-05)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  function montar(termoInicial: string, opcoes: OpcoesDaBuscaDeTarefas = {}) {
    return renderHook(({ termo, o }) => useBuscaDeTarefas(termo, o), {
      wrapper: raiz,
      initialProps: { termo: termoInicial, o: opcoes },
    });
  }

  it("não pede nada antes de 250 ms e digitar 'c', 'co', 'con' a cada 100 ms faz UMA requisição, para q=con", async () => {
    expect(ATRASO_DA_BUSCA_MS).toBe(250);
    fetchMock.mockResolvedValue(paginaDeTarefas([tarefa("t1", "Contrato")]));
    const { rerender, result } = montar("c");

    await correr(100);
    rerender({ termo: "co", o: {} });
    await correr(100);
    rerender({ termo: "con", o: {} });
    await correr(ATRASO_DA_BUSCA_MS - 1);
    expect(fetchMock).not.toHaveBeenCalled();

    await correr(1);
    await correr(0);
    expect(chamadasDeTarefas()).toHaveLength(1);
    expect(chamadasDeTarefas()[0]!.searchParams.get("q")).toBe("con");
    expect(chamadasDeTarefas()[0]!.searchParams.get("limite")).toBe("10");
    expect(fetchMock.mock.calls[0]![1]).toMatchObject({ headers: { authorization: "Bearer tok" } });
    expect(result.current.data?.itens.map((t) => t.id)).toEqual(["t1"]);
    expect(result.current.data?.total).toBe(1);
  });

  it("um caractere só não pede nada, nem depois da pausa; um termo vazio sem filtro também não", async () => {
    const { rerender } = montar("c");
    await correr(ATRASO_DA_BUSCA_MS * 2);
    rerender({ termo: "   ", o: {} });
    await correr(ATRASO_DA_BUSCA_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("apagar até um caractere tira o resultado na hora, sem esperar a pausa", async () => {
    fetchMock.mockResolvedValue(paginaDeTarefas([tarefa("t1", "Contrato")]));
    const { rerender, result } = montar("con");
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect(result.current.data?.itens).toHaveLength(1);

    rerender({ termo: "c", o: {} });
    expect(result.current.data).toBeUndefined();
  });

  it("a resposta de q=co chegando depois da de q=con não aparece quando o termo atual é con", async () => {
    const pendentes = new Map<string, (r: Response) => void>();
    fetchMock.mockImplementation(
      (url: string) =>
        new Promise<Response>((resolve) => {
          pendentes.set(new URL(url).searchParams.get("q") ?? "", resolve);
        }),
    );
    const { rerender, result } = montar("co");
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect([...pendentes.keys()]).toEqual(["co"]);

    rerender({ termo: "con", o: {} });
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect([...pendentes.keys()]).toEqual(["co", "con"]);

    await act(async () => {
      pendentes.get("con")!(paginaDeTarefas([tarefa("t_con", "Contrato")]));
    });
    await correr(0);
    expect(result.current.data?.itens.map((t) => t.id)).toEqual(["t_con"]);

    await act(async () => {
      pendentes.get("co")!(paginaDeTarefas([tarefa("t_co", "Coisa")]));
    });
    await correr(0);
    expect(result.current.data?.itens.map((t) => t.id)).toEqual(["t_con"]);
  });

  it("com o termo já em con e a resposta de co ainda por vir, o resultado de co não ocupa o lugar do de con", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const q = new URL(url).searchParams.get("q");
      return paginaDeTarefas([tarefa(`t_${q}`, `Resultado ${q}`)]);
    });
    const { rerender, result } = montar("co");
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect(result.current.data?.itens.map((t) => t.id)).toEqual(["t_co"]);

    // O termo mudou; a chave nova ainda está na pausa: o resultado antigo não é o do termo atual.
    rerender({ termo: "con", o: {} });
    expect(result.current.data).toBeUndefined();
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect(result.current.data?.itens.map((t) => t.id)).toEqual(["t_con"]);
  });

  it("com responsavelId ou tipoId o termo vazio também consulta, sem q e sem esperar a pausa", async () => {
    fetchMock.mockResolvedValue(paginaDeTarefas([tarefa("t_reuniao", "Reunião com a Acme")]));
    const { result } = montar("", { responsavelId: "mem_ana", tipoId: "tpo_reuniao", abertas: true, limite: 5 });
    await correr(0);

    expect(chamadasDeTarefas()).toHaveLength(1);
    const url = chamadasDeTarefas()[0]!;
    expect(url.searchParams.has("q")).toBe(false);
    expect(url.searchParams.get("responsavelId")).toBe("mem_ana");
    expect(url.searchParams.get("tipoId")).toBe("tpo_reuniao");
    expect(url.searchParams.get("abertas")).toBe("1");
    expect(url.searchParams.get("limite")).toBe("5");
    expect(result.current.data?.itens.map((t) => t.id)).toEqual(["t_reuniao"]);
  });

  it("incluirArquivadas: true põe incluirArquivadas=1 na chave; sem ele a chave não o traz", async () => {
    fetchMock.mockResolvedValue(paginaDeTarefas([]));
    const { rerender } = montar("con", { incluirArquivadas: true });
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect(chamadasDeTarefas()[0]!.searchParams.get("incluirArquivadas")).toBe("1");

    rerender({ termo: "con", o: { incluirArquivadas: false } });
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    expect(chamadasDeTarefas()[1]!.searchParams.has("incluirArquivadas")).toBe(false);
  });

  it("com semPausa o termo vira pedido na hora, um por termo: quem chama já esperou a pausa", async () => {
    fetchMock.mockResolvedValue(paginaDeTarefas([tarefa("t1", "Contrato")]));
    const { rerender } = montar("con", { semPausa: true });
    await correr(0);
    expect(chamadasDeTarefas().map((url) => url.searchParams.get("q"))).toEqual(["con"]);

    rerender({ termo: "cont", o: { semPausa: true } });
    await correr(0);
    expect(chamadasDeTarefas().map((url) => url.searchParams.get("q"))).toEqual(["con", "cont"]);
  });

  it("pausado não pede nada", async () => {
    montar("contrato", { pausado: true });
    await correr(ATRASO_DA_BUSCA_MS * 2);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uma recusa da api sobe como erro e não deixa dado", async () => {
    fetchMock.mockResolvedValue(resposta(400, { ok: false, error: "O termo da busca precisa de ao menos 2 caracteres." }));
    const { result } = montar("con");
    await correr(ATRASO_DA_BUSCA_MS);
    await correr(0);
    await correr(0);
    expect(result.current.data).toBeUndefined();
    expect(result.current.error?.message).toContain("ao menos 2 caracteres");
  });
});

describe("a página Buscar (D-18-05, D-18-10)", () => {
  const seed = buildSeed();
  const doStore = seed.tasks[0]!;
  // Uma Tarefa que o store NÃO tem: só chega à tela se vier da rota.
  const daLista: Task = { ...doStore, id: "tsk_so_do_servidor", title: "Tarefa que só o servidor conhece" };
  const nomeDaLista = seed.lists.find((l) => l.id === doStore.listId)!.name;
  // A primeira página do servidor: dez Tarefas (a primeira é a `daLista`), de um total de 14.
  const outrasDoServidor = (de: number, ate: number): Task[] =>
    Array.from({ length: ate - de }, (_, i) => ({ ...doStore, id: `tsk_so_do_servidor_${de + i}`, title: `Outra Tarefa do servidor ${de + i}` }));
  const primeiraPagina: Task[] = [daLista, ...outrasDoServidor(1, 10)];

  async function montarPagina(inativos?: Transporte["inativos"]) {
    const transporte: Transporte = {
      gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
      ...(inativos ? { inativos } : {}),
    };
    await act(async () => {
      render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
            <BuscarPage />
          </StoreProvider>
        </SWRConfig>,
      );
    });
  }

  const todasAsChamadas = (): URL[] => fetchMock.mock.calls.map((c) => new URL(c[0] as string));

  beforeEach(() => {
    fetchMock.mockImplementation(async (url: string) => {
      const endereco = new URL(url);
      if (endereco.pathname === "/tarefas") return paginaDeTarefas(primeiraPagina, 14);
      return resposta(200, { ok: true, itens: [], total: 0 });
    });
  });

  it("o grupo Tarefas mostra os itens da rota com o total, e a Busca aberta por link pede sem esperar a pausa (a pausa é do campo)", async () => {
    parametros.atual = new URLSearchParams("q=Contrato");
    await montarPagina();

    await waitFor(() => expect(screen.getByText(daLista.title)).toBeTruthy());
    expect(chamadasDeTarefas()).toHaveLength(1);
    const url = chamadasDeTarefas()[0]!;
    expect(url.searchParams.get("q")).toBe("Contrato");
    expect(url.searchParams.get("limite")).toBe("10");
    expect(url.searchParams.has("incluirArquivadas")).toBe(false);
    const link = screen.getByText(daLista.title).closest("a");
    expect(link?.getAttribute("href")).toBe(`/estrutura/tarefas/${daLista.id}`);
    // O detalhe do cartão é "identificador · Lista · Status" (WP2): o nome da Lista está nele.
    expect(link?.textContent).toContain(nomeDaLista);
    expect(screen.getByText("Mostrando 10 de 14.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ver mais 4" })).toBeTruthy();
  });

  it("«Ver mais» pede ao servidor uma página maior do MESMO termo, e as Tarefas já vistas não somem enquanto ela não chega", async () => {
    parametros.atual = new URLSearchParams("q=Contrato");
    let soltar: () => void = () => undefined;
    const segundaPagina = new Promise<void>((pronto) => {
      soltar = pronto;
    });
    const outra: Task = { ...doStore, id: "tsk_segunda_pagina", title: "Tarefa da segunda página" };
    const segunda: Task[] = [...primeiraPagina, outra, ...outrasDoServidor(11, 14)];
    fetchMock.mockImplementation(async (url: string) => {
      const endereco = new URL(url);
      if (endereco.pathname !== "/tarefas") return resposta(200, { ok: true, itens: [], total: 0 });
      if (endereco.searchParams.get("limite") === "30") {
        await segundaPagina;
        return paginaDeTarefas(segunda, 14);
      }
      return paginaDeTarefas(primeiraPagina, 14);
    });
    await montarPagina();
    await waitFor(() => expect(screen.getByText(daLista.title)).toBeTruthy());

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ver mais 4" }));
    });
    await waitFor(() => expect(chamadasDeTarefas().some((u) => u.searchParams.get("limite") === "30")).toBe(true));
    // A página maior ainda não chegou: a Tarefa que já estava à vista continua lá (o hook sozinho a perderia).
    expect(chamadasDeTarefas().every((u) => u.searchParams.get("q") === "Contrato")).toBe(true);
    expect(screen.getByText(daLista.title)).toBeTruthy();

    await act(async () => {
      soltar();
    });
    await waitFor(() => expect(screen.getByText(outra.title)).toBeTruthy());
    expect(screen.getByText(daLista.title)).toBeTruthy();
  });

  it("o «Ver mais» das Tarefas vai até o teto da rota (50) e nunca pede mais", async () => {
    parametros.atual = new URLSearchParams("q=Contrato");
    fetchMock.mockImplementation(async (url: string) => {
      const endereco = new URL(url);
      if (endereco.pathname !== "/tarefas") return resposta(200, { ok: true, itens: [], total: 0 });
      const limite = Number(endereco.searchParams.get("limite"));
      const itens = Array.from({ length: limite }, (_, i) => ({ ...doStore, id: `tsk_${i}`, title: `Contrato ${String(i).padStart(2, "0")}` }));
      return paginaDeTarefas(itens, 300);
    });
    await montarPagina();
    await waitFor(() => expect(screen.getByText("Mostrando 10 de 300.")).toBeTruthy());
    const rotulos: string[] = [];
    for (let vez = 0; vez < 10 && screen.queryByRole("button", { name: /^Ver mais/ }); vez += 1) {
      const botao = screen.getByRole("button", { name: /^Ver mais/ });
      rotulos.push(botao.textContent ?? "");
      await act(async () => {
        fireEvent.click(botao);
      });
      await waitFor(() => expect(chamadasDeTarefas().length).toBeGreaterThan(vez + 1));
    }
    // 10 → 30 → 50: dois lotes de 20, e depois o botão cede ao "Refine o termo".
    expect(rotulos).toEqual(["Ver mais 20", "Ver mais 20"]);
    await waitFor(() => expect(screen.getByText("Mostrando 50 de 300.")).toBeTruthy());
    expect(screen.getByText("Refine o termo para ver o restante.")).toBeTruthy();
    expect(chamadasDeTarefas().map((u) => Number(u.searchParams.get("limite")))).toEqual([10, 30, 50]);
  });

  it("um termo que é o código da Tarefa («n1 6578», «N16578») vai à rota no formato gravado («N1-6578»)", async () => {
    const prefixo = buildSeed().workspace.taskReadableId.prefix;
    for (const digitado of [`${prefixo.toLowerCase()} 6578`, `${prefixo}6578`]) {
      cleanup();
      fetchMock.mockClear();
      parametros.atual = new URLSearchParams({ q: digitado });
      await montarPagina();
      await waitFor(() => expect(chamadasDeTarefas().length).toBeGreaterThan(0));
      expect(chamadasDeTarefas().map((u) => u.searchParams.get("q"))).toEqual([`${prefixo}-6578`]);
    }
  });

  it("com menos de 2 caracteres não pede Tarefa ao servidor", async () => {
    parametros.atual = new URLSearchParams("q=C");
    await montarPagina();
    await new Promise((resolve) => setTimeout(resolve, ATRASO_DA_BUSCA_MS + 100));
    expect(chamadasDeTarefas()).toHaveLength(0);
    expect(screen.getByText("Escreva ao menos duas letras.")).toBeTruthy();
  });

  it("a caixa se chama 'Incluir arquivadas' e marcada pede só o arquivado, em todos os grupos, sem nunca pedir a lixeira", async () => {
    parametros.atual = new URLSearchParams("q=Contrato");
    const inativos = vi.fn<NonNullable<Transporte["inativos"]>>(async () => ({ tipo: "semRota" }));
    await montarPagina(inativos);
    expect(screen.queryByLabelText("Incluir arquivados e na lixeira")).toBeNull();
    await waitFor(() => expect(screen.getByText(daLista.title)).toBeTruthy());
    expect(inativos).not.toHaveBeenCalled();
    expect(chamadasDeTarefas()[0]!.searchParams.has("incluirArquivadas")).toBe(false);

    await act(async () => {
      fireEvent.click(screen.getByLabelText("Incluir arquivadas"));
    });

    await waitFor(() => expect(chamadasDeTarefas().some((u) => u.searchParams.get("incluirArquivadas") === "1")).toBe(true));
    await waitFor(() => expect(inativos).toHaveBeenCalledWith("conteineres", undefined));
    const estados = todasAsChamadas().map((u) => `${u.pathname}:${u.searchParams.get("estado")}`);
    expect(estados).toContain("/contatos:arquivado");
    expect(estados).toContain("/empresas:arquivado");
    expect(estados).toContain("/negocios:arquivado");
    // Conversa não tem `arquivado`, e a lixeira não é pedida por nenhum grupo.
    expect(estados.some((e) => e.endsWith(":na_lixeira"))).toBe(false);
    expect(estados).not.toContain("/conversas:arquivado");
  });
});
