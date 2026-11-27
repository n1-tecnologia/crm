// @vitest-environment jsdom
/**
 * Fase 18 (18-18, D-18-07): as telas raras que olham Tarefas de várias Listas pedem ao servidor só quando abrem.
 *
 * Prova, com o `StoreProvider` de verdade em modo fatiado (a casca autenticada) e `fetch` falso:
 *   - `useUsosDaConfiguracao` chama `GET /tarefas/usos` só quando a tela monta, com a revisão do servidor na chave do
 *     SWR e fora da URL (a rota é `.strict()`), e em modo inteiro calcula pelo domínio sem rede;
 *   - Tags e Campos mostram o uso do servidor, e antes da resposta mostram esqueleto, nunca um 0 inventado.
 */

import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, semInativos, tarefasCompartilhadasCom as compartilhadasDoDominio } from "@n1/dominio/fatias-do-estado";
import { effectiveListConfig } from "@n1/dominio/derive";
import { usosDaConfiguracao, type UsosDaConfiguracao } from "@n1/dominio/consultas-de-tarefas";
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
import TagsPage from "@/app/(shell)/configuracoes/tags/page";
import CamposPage from "@/app/(shell)/configuracoes/campos/page";
import { AgenteCompleto } from "@/features/ia/agentes/agente-completo";
import { FieldDefinitionsEditor, StatusSetEditor, TaskTypesEditor } from "@/features/estrutura/configuration-editors";
import { tarefasCompartilhadasCom } from "@/features/shell/compartilhadas-comigo";
import { useUsosDaConfiguracao } from "./consultas-raras";

const MEMBRO = "mem_thiago";
const REVISAO = 7;

const servidorDoEstado = buildSeed();
const ativoDoServidor = (): DataState => semInativos(visibilidadePara(servidorDoEstado, MEMBRO).estado).estado;

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

const vazios: UsosDaConfiguracao = { tags: {}, campos: {}, tipos: {}, statusPorLista: {}, agentes: {} };

function usos(parcial: Partial<UsosDaConfiguracao>, revisao = REVISAO): Response {
  return resposta(200, { ok: true, revisao, usos: { ...vazios, ...parcial } });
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

const texto = (id: string): string | null | undefined => screen.getByTestId(id).textContent;

function LeitorDeUsos({ pausado = false }: { readonly pausado?: boolean }) {
  const u = useUsosDaConfiguracao({ pausado });
  return (
    <div>
      <div data-testid="tag">{u === undefined ? "sem-dado" : String(u.tags.tag_urgente ?? "ausente")}</div>
      <div data-testid="campo">{u === undefined ? "sem-dado" : JSON.stringify(u.campos.fd_turma ?? "ausente")}</div>
    </div>
  );
}

describe("useUsosDaConfiguracao (D-18-07)", () => {
  it("em modo fatiado chama GET /tarefas/usos com o Bearer, sem a revisão na query, e não devolve nada antes da resposta", async () => {
    let responder: (r: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));

    render(
      <Raiz>
        <LeitorDeUsos />
      </Raiz>,
    );
    expect(texto("tag")).toBe("sem-dado");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/tarefas/usos");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");

    await act(async () => {
      responder(usos({ tags: { tag_urgente: 4 }, campos: { fd_turma: { filled: 3, archived: 1 } } }));
    });
    await waitFor(() => expect(texto("tag")).toBe("4"));
    expect(texto("campo")).toBe(JSON.stringify({ filled: 3, archived: 1 }));
  });

  it("subir a revisão do servidor relê os usos, e o número que já tinha fica enquanto o novo não chega", async () => {
    fetchMock.mockResolvedValueOnce(usos({ tags: { tag_urgente: 4 } }));
    render(
      <Raiz>
        <LeitorDeUsos />
      </Raiz>,
    );
    await waitFor(() => expect(texto("tag")).toBe("4"));

    fetchMock.mockImplementationOnce(() => new Promise<Response>(() => undefined));
    revisaoDoServidor = REVISAO + 1;
    await act(async () => {
      await sonda.rehidratar?.();
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(texto("tag")).toBe("4");
    const [url] = fetchMock.mock.calls[1] as [string];
    expect(url).toBe("http://api/tarefas/usos");
  });

  it("pausado não chama a rede e não devolve nada", async () => {
    render(
      <Raiz>
        <LeitorDeUsos pausado />
      </Raiz>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(texto("tag")).toBe("sem-dado");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("em modo inteiro não chama a rede e devolve a conta do domínio sobre o estado que já tem", async () => {
    const esperado = usosDaConfiguracao(ativoDoServidor());
    expect(esperado.tags.tag_urgente).toBeGreaterThan(0);
    render(
      <Raiz fatiado={false}>
        <LeitorDeUsos />
      </Raiz>,
    );
    expect(texto("tag")).toBe(String(esperado.tags.tag_urgente));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Tags e Campos em Configurações com os usos do servidor (D-18-07)", () => {
  const linhaDa = (nome: string): HTMLElement => screen.getByText(nome).closest("tr")!;

  it("Tags: antes da resposta a coluna Em uso tem esqueleto e nenhum número; depois mostra o do servidor", async () => {
    let responder: (r: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));
    render(
      <Raiz>
        <TagsPage />
      </Raiz>,
    );

    const antes = linhaDa("conta tria");
    expect(antes.querySelector(".esqueleto")).not.toBeNull();
    expect(antes.textContent).not.toMatch(/\d+ Tarefas/);
    expect(antes.textContent).not.toMatch(/em nenhuma Tarefa/);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => {
      responder(usos({ tags: { tag_cp_1: 7 } }));
    });
    await waitFor(() => expect(linhaDa("conta tria").textContent).toMatch(/7 Tarefas/));
    expect(linhaDa("conta tria").querySelector(".esqueleto")).toBeNull();
    // Chegou a resposta e a Tag não está nela: nenhuma Tarefa usa (0 verdadeiro, não inventado).
    expect(linhaDa("conta konq").textContent).toMatch(/em nenhuma Tarefa/);
  });

  it("Campos: o Campo de Tarefa mostra o `filled` e o `archived` do servidor, e sem resposta mostra esqueleto", async () => {
    let responder: (r: Response) => void = () => undefined;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));
    render(
      <Raiz>
        <CamposPage />
      </Raiz>,
    );

    const linhaDoCampo = (nome: string): HTMLElement => {
      const celula = screen.getAllByText(nome).find((el) => el.closest("tbody") !== null);
      return celula!.closest("tr")!;
    };
    expect(linhaDoCampo("Turma").querySelector(".esqueleto")).not.toBeNull();
    expect(linhaDoCampo("Turma").textContent).not.toMatch(/registro\(s\)/);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await act(async () => {
      responder(usos({ campos: { fd_turma: { filled: 3, archived: 2 } } }));
    });
    await waitFor(() => expect(linhaDoCampo("Turma").textContent).toMatch(/3 registro\(s\)/));
    expect(linhaDoCampo("Turma").textContent).toMatch(/2 valor\(es\) arquivado\(s\) fora do alcance/);
    // Campo que a resposta não traz: nenhuma Tarefa o preencheu.
    expect(linhaDoCampo("Horas previstas").textContent).toMatch(/0 registro\(s\)/);
  });
});

/** Prepara uma resposta de `GET /tarefas/usos` que o teste libera quando quiser (o fetch só acontece depois do `getSession`). */
async function segurarOsUsos(): Promise<(r: Response) => void> {
  let responder: (r: Response) => void = () => undefined;
  fetchMock.mockImplementationOnce(() => new Promise<Response>((resolve) => (responder = resolve)));
  return (r) => responder(r);
}

async function aguardarOPedido(): Promise<void> {
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
}

describe("os editores de Conjunto de Status, Campo e Tipo com os usos do servidor (D-18-07)", () => {
  const relatorio = vi.fn();

  it("Status: cada linha mostra as Tarefas da soma de `statusPorLista` das Listas que consomem o Conjunto", async () => {
    const estado = ativoDoServidor();
    const lista = estado.lists.find((l) => l.id === "lst_prospeccao")!;
    const conjunto = effectiveListConfig(estado, lista.id)!.statusSet;
    const [primeiro, segundo] = [...conjunto.definitions].sort((a, b) => a.order - b.order);
    const listasDoConjunto = estado.lists.filter((l) => effectiveListConfig(estado, l.id)?.statusSet.id === conjunto.id);
    expect(listasDoConjunto.length).toBeGreaterThan(1);
    const [daLista, daOutra] = listasDoConjunto;
    const liberar = await segurarOsUsos();
    render(
      <Raiz>
        <StatusSetEditor containerType="list" containerId={lista.id} own set={conjunto} definedAtName="Lista" report={relatorio} />
      </Raiz>,
    );
    expect(document.body.textContent).not.toMatch(/\d+ Tarefa\(s\)/);
    await aguardarOPedido();
    await act(async () => {
      liberar(
        usos({
          statusPorLista: {
            [daLista!.id]: { [primeiro!.id]: 3, [segundo!.id]: 1 },
            [daOutra!.id]: { [primeiro!.id]: 2 },
            // Uma Lista que não consome este Conjunto não entra na soma.
            lst_que_nao_consome: { [primeiro!.id]: 99 },
          },
        }),
      );
    });
    await waitFor(() => expect(document.body.textContent).toMatch(/5 Tarefa\(s\)/));
    expect(document.body.textContent).toMatch(/1 Tarefa\(s\)/);
    expect(document.body.textContent).not.toMatch(/99 Tarefa/);
  });

  it("Tipo: o número vem do servidor, e remover fica desligado com \"Conferindo o uso…\" até ele chegar", async () => {
    const liberar = await segurarOsUsos();
    render(
      <Raiz>
        <TaskTypesEditor containerType="space" containerId="spc_com" report={relatorio} />
      </Raiz>,
    );
    const linhaDo = (nome: string): HTMLElement => screen.getByText(nome).closest("li")!;
    expect(linhaDo("Marco").textContent).not.toMatch(/Tarefa\(s\)/);
    fireEvent.click(screen.getByRole("button", { name: "Ações de Marco" }));
    const remover = screen.getByRole("menuitem", { name: "Remover" });
    expect(remover.getAttribute("aria-disabled")).toBe("true");
    expect(remover.getAttribute("title")).toBe("Conferindo o uso…");

    await aguardarOPedido();
    await act(async () => {
      liberar(usos({ tipos: { tt_reuniao_com: 12, tt_marco_com: 0 } }));
    });
    await waitFor(() => expect(linhaDo("Reunião").textContent).toMatch(/12 Tarefa\(s\)/));
    expect(linhaDo("Marco").textContent).toMatch(/0 Tarefa\(s\)/);
  });

  it("Campo: o diálogo de arquivar diz o número do servidor, e só confirma depois de ele chegar", async () => {
    const liberar = await segurarOsUsos();
    render(
      <Raiz>
        <FieldDefinitionsEditor containerType="space" containerId="spc_com" report={relatorio} />
      </Raiz>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ações de Cliente" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Arquivar" }));
    const dialogo = screen.getByRole("alertdialog");
    expect(dialogo.textContent).toMatch(/Conferindo o uso…/);
    expect(dialogo.textContent).not.toMatch(/preservam o valor/);
    const confirmar = within(dialogo).getByRole("button", { name: "Arquivar" });
    expect(confirmar.hasAttribute("disabled") || confirmar.getAttribute("aria-disabled") === "true").toBe(true);

    await aguardarOPedido();
    await act(async () => {
      liberar(usos({ campos: { fd_cliente: { filled: 4, archived: 2 } } }));
    });
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toMatch(/6 Tarefa\(s\) preservam o valor gravado/));
  });
});

describe("a ficha do Agente com os usos do servidor (D-18-07)", () => {
  it("o diálogo de arquivar diz quantas Tarefas ficam sem o Agente pelo servidor, e só pede os usos quando abre", async () => {
    // A ficha também pede as Conversas do Agente (`GET /conversas`); o teste só controla a rota das Tarefas.
    fetchMock.mockImplementation(async (url: string) =>
      url.includes("/tarefas/usos") ? usos({ agentes: { agt_sdr: 6 } }) : resposta(200, { ok: true, itens: [], total: 3 }),
    );
    render(
      <Raiz>
        <AgenteCompleto agentId="agt_sdr" />
      </Raiz>,
    );
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/conversas"))).toBe(true));
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes("/tarefas/usos"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Arquivar" }));
    await waitFor(() => expect(screen.getByRole("alertdialog").textContent).toMatch(/6 Tarefa\(s\) e 3 Conversa\(s\) ficam sem este Responsável/));
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes("/tarefas/usos"))).toHaveLength(1);
  });
});

describe("Compartilhadas comigo usa a regra única do domínio (D-18-07)", () => {
  it("`tarefasCompartilhadasCom` do arquivo é a do domínio, sem cópia própria", () => {
    expect(tarefasCompartilhadasCom).toBe(compartilhadasDoDominio);
  });
});
