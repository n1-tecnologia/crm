// @vitest-environment jsdom
/**
 * Fase 18 (18-18, D-18-07): as telas raras que olham Tarefas de várias Listas pedem ao servidor só quando abrem.
 *
 * Prova, com o `StoreProvider` de verdade em modo fatiado (a casca autenticada) e `fetch` falso:
 *   - `useUsosDaConfiguracao` chama `GET /tarefas/usos` só quando a tela monta, com a revisão do servidor na chave do
 *     SWR e fora da URL (a rota é `.strict()`), e em modo inteiro calcula pelo domínio sem rede;
 *   - Tags e Campos mostram o uso do servidor, e antes da resposta mostram esqueleto, nunca um 0 inventado.
 */

import { Suspense, useEffect, type ReactNode } from "react";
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
import { previewSuccession } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { ActivityRecord } from "@n1/dominio/types/primitives";

const { obterSessao, parametros } = vi.hoisted(() => ({ obterSessao: vi.fn(), parametros: { atual: new URLSearchParams() } }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => parametros.atual,
}));
// `AcessoDoMembro` importa a Server Action de reenviar o convite, que importa `server-only`: fora do Next o vitest não a transforma.
vi.mock("@/features/convite/acoes", () => ({
  aceitarOConvite: vi.fn(),
  reenviarOConvite: vi.fn(async () => ({ ok: true as const })),
}));

import { StoreProvider, useRehidratar } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import TagsPage from "@/app/(shell)/configuracoes/tags/page";
import CamposPage from "@/app/(shell)/configuracoes/campos/page";
import AuditoriaPage from "@/app/(shell)/configuracoes/auditoria/page";
import MembroPage from "@/app/(shell)/configuracoes/membros/[membro]/page";
import MembrosPage from "@/app/(shell)/configuracoes/membros/page";
import { AgenteCompleto } from "@/features/ia/agentes/agente-completo";
import { FieldDefinitionsEditor, StatusSetEditor, TaskTypesEditor } from "@/features/estrutura/configuration-editors";
import { tarefasCompartilhadasCom } from "@/features/shell/compartilhadas-comigo";
import { useAtividadeDeTarefas, useSucessaoNasTarefas, useUsosDaConfiguracao } from "./consultas-raras";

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
  parametros.atual = new URLSearchParams();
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

// ─────────────────────────── Task 3: Atividade de Tarefa e sucessão ───────────────────────────

function LeitorDeAtividade({ filtro }: { readonly filtro: Parameters<typeof useAtividadeDeTarefas>[0] }) {
  const { itens, erro } = useAtividadeDeTarefas(filtro);
  return <div data-testid="atividade">{erro ? "erro" : itens === undefined ? "sem-dado" : itens.map((i) => i.id).join(",")}</div>;
}

function LeitorDeSucessao({ membroId }: { readonly membroId: string | undefined }) {
  const { previa, erro } = useSucessaoNasTarefas(membroId);
  return <div data-testid="sucessao">{erro ? `erro:${(erro as { status?: number }).status}` : previa === undefined ? "sem-dado" : `${previa.releases.length}/${previa.transfers.length}`}</div>;
}

/** `act_zulu_<n>`: uma linha de Atividade de Tarefa por minuto para trás, para a ordem do servidor (`at` desc). */
function atividadeDeTarefa(n: number, extras: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id: `act_zulu_${String(n).padStart(3, "0")}`,
    workspaceId: "ws_n1",
    actor: { kind: "member", id: "mem_maryane" },
    action: `Zulu ${n}`,
    objectType: "task",
    objectId: "tsk_zulu",
    objectName: "Tarefa Zulu",
    at: new Date(Date.UTC(2026, 10, 1, 12, 0, 0) - n * 60_000).toISOString(),
    result: "ok",
    ...extras,
  };
}

const tarefasDa = (url: string): URL => new URL(url);

/** Roteia o `fetch` falso por caminho; o que não tem rota responde uma lista vazia (as Conversas, o CRM). */
function rotear(rotas: Record<string, (url: URL) => Response | Promise<Response>>): void {
  fetchMock.mockImplementation(async (url: string) => {
    const endereco = new URL(url);
    const tratador = rotas[endereco.pathname];
    return tratador ? tratador(endereco) : resposta(200, { ok: true, itens: [], total: 0 });
  });
}

const chamadasA = (caminho: string): URL[] =>
  fetchMock.mock.calls.map(([u]) => tarefasDa(String(u))).filter((u) => u.pathname === caminho);

describe("useAtividadeDeTarefas e useSucessaoNasTarefas (D-18-07)", () => {
  it("a Atividade chama GET /tarefas/atividade com o cursor composto e o filtro, sem a revisão na URL", async () => {
    rotear({ "/tarefas/atividade": () => resposta(200, { ok: true, revisao: REVISAO, itens: [atividadeDeTarefa(1), atividadeDeTarefa(2)] }) });
    render(
      <Raiz>
        <LeitorDeAtividade filtro={{ limite: 51, ate: "2026-11-01T12:00:00.000Z", ateId: "act_zulu_000", ator: "mem_maryane", objetoId: "tsk_zulu" }} />
      </Raiz>,
    );
    expect(texto("atividade")).toBe("sem-dado");
    await waitFor(() => expect(texto("atividade")).toBe("act_zulu_001,act_zulu_002"));
    const [chamada] = chamadasA("/tarefas/atividade");
    expect(Object.fromEntries(chamada!.searchParams)).toEqual({
      limite: "51",
      ate: "2026-11-01T12:00:00.000Z",
      ateId: "act_zulu_000",
      ator: "mem_maryane",
      objetoId: "tsk_zulu",
    });
  });

  it("a página de outro cursor nunca aparece no lugar da pedida, e pausado não chama a rede", async () => {
    let liberar: (r: Response) => void = () => undefined;
    rotear({ "/tarefas/atividade": (url) => (url.searchParams.has("ate") ? new Promise<Response>((r) => (liberar = r)) : resposta(200, { ok: true, revisao: REVISAO, itens: [atividadeDeTarefa(1)] })) });
    const { rerender } = render(
      <Raiz>
        <LeitorDeAtividade filtro={{ limite: 51 }} />
      </Raiz>,
    );
    await waitFor(() => expect(texto("atividade")).toBe("act_zulu_001"));
    rerender(
      <Raiz>
        <LeitorDeAtividade filtro={{ limite: 51, ate: "2026-11-01T11:59:00.000Z", ateId: "act_zulu_001" }} />
      </Raiz>,
    );
    await waitFor(() => expect(chamadasA("/tarefas/atividade")).toHaveLength(2));
    expect(texto("atividade")).toBe("sem-dado");
    await act(async () => {
      liberar(resposta(200, { ok: true, revisao: REVISAO, itens: [atividadeDeTarefa(2)] }));
    });
    await waitFor(() => expect(texto("atividade")).toBe("act_zulu_002"));

    cleanup();
    fetchMock.mockClear();
    render(
      <Raiz>
        <LeitorDeAtividade filtro={{ limite: 51, pausado: true }} />
      </Raiz>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(texto("atividade")).toBe("sem-dado");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("em modo inteiro a Atividade vem do domínio, sem rede, só de Tarefa, mais nova primeiro", () => {
    render(
      <Raiz fatiado={false}>
        <LeitorDeAtividade filtro={{ limite: 5 }} />
      </Raiz>,
    );
    const ids = texto("atividade")!.split(",");
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThanOrEqual(5);
    const porId = new Map(ativoDoServidor().activity.map((a) => [a.id, a]));
    for (const id of ids) expect(porId.get(id)?.objectType).toBe("task");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a sucessão chama GET /tarefas/sucessao?membroId=, e o 404 chega como erro sem número", async () => {
    const previa = { transfers: [{ type: "agent", id: "agt_x", name: "X" }], releases: [{ type: "task", id: "tsk_1", name: "Um" }, { type: "task", id: "tsk_2", name: "Dois" }], pendingApprovals: 0, privateContainerGrants: 0, chatSessions: 0 };
    rotear({ "/tarefas/sucessao": (url) => (url.searchParams.get("membroId") === "mem_maryane" ? resposta(200, { ok: true, revisao: REVISAO, previa }) : resposta(404, { ok: false, error: "Membro não encontrado." })) });
    render(
      <Raiz>
        <LeitorDeSucessao membroId="mem_maryane" />
        <LeitorDeSucessao membroId="mem_que_nao_existe" />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getAllByTestId("sucessao").map((e) => e.textContent)).toEqual(["2/1", "erro:404"]));
    expect(chamadasA("/tarefas/sucessao").map((u) => u.searchParams.get("membroId")).sort()).toEqual(["mem_maryane", "mem_que_nao_existe"]);
  });

  it("em modo inteiro a sucessão vem de previewSuccession sobre o estado, sem rede", () => {
    const esperado = previewSuccession(ativoDoServidor(), "mem_maryane");
    render(
      <Raiz fatiado={false}>
        <LeitorDeSucessao membroId="mem_maryane" />
      </Raiz>,
    );
    expect(texto("sucessao")).toBe(`${esperado.releases.length}/${esperado.transfers.length}`);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("a Auditoria junta a estrutura, a Atividade de Tarefa e a do CRM (D-18-07)", () => {
  it("pede a Atividade de Tarefa com limite+1, mostra o que chega e o \"Mostrar mais\" avança o cursor composto", async () => {
    const primeiraPagina = Array.from({ length: 51 }, (_, i) => atividadeDeTarefa(i + 1));
    const segundaPagina = [atividadeDeTarefa(52), atividadeDeTarefa(53), atividadeDeTarefa(54)];
    rotear({
      "/tarefas/atividade": (url) => resposta(200, { ok: true, revisao: REVISAO, itens: url.searchParams.has("ate") ? segundaPagina : primeiraPagina }),
    });
    render(
      <Raiz>
        <AuditoriaPage />
      </Raiz>,
    );
    fireEvent.change(screen.getByLabelText("Buscar na ação ou no objeto"), { target: { value: "Zulu" } });
    const linhas = () => document.querySelectorAll("tbody tr").length;
    expect(linhas()).toBe(0);

    // A primeira página pede 51 (o 51º só diz que há mais) e mostra 50.
    await waitFor(() => expect(linhas()).toBe(50));
    const [primeira] = chamadasA("/tarefas/atividade");
    expect(primeira!.searchParams.get("limite")).toBe("51");
    expect(primeira!.searchParams.has("ate")).toBe(false);
    expect(document.body.textContent).toMatch(/Mostrando 50 de 50/);

    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));
    // O cursor é o da ÚLTIMA linha mostrada (a 50ª), não o do 51º que só serviu de aviso.
    await waitFor(() => expect(chamadasA("/tarefas/atividade")).toHaveLength(2));
    const segunda = chamadasA("/tarefas/atividade")[1]!;
    expect(segunda.searchParams.get("ate")).toBe(primeiraPagina[49]!.at);
    expect(segunda.searchParams.get("ateId")).toBe(primeiraPagina[49]!.id);
    await waitFor(() => expect(linhas()).toBe(53));
    expect(document.body.textContent).toMatch(/Mostrando 53 de 53/);
    // Fim da fonte: uma página curta não oferece mais nada.
    expect(screen.queryByRole("button", { name: "Mostrar mais" })).toBeNull();
  });
});

describe("a ficha do Membro com a prévia e a Atividade sob demanda (D-18-07)", () => {
  const previa = {
    transfers: [{ type: "agent", id: "agt_x", name: "Agente X" }],
    releases: [
      { type: "task", id: "tsk_1", name: "Um" },
      { type: "task", id: "tsk_2", name: "Dois" },
      { type: "checklistItem", id: "chk_3", name: "Três" },
    ],
    pendingApprovals: 0,
    privateContainerGrants: 0,
    chatSessions: 0,
  };

  it("antes da resposta não afirma número de atribuições; depois mostra o do servidor, e a Atividade do Membro soma a de Tarefa", async () => {
    let liberarPrevia: (r: Response) => void = () => undefined;
    rotear({
      "/tarefas/sucessao": () => new Promise<Response>((r) => (liberarPrevia = r)),
      "/tarefas/atividade": () => resposta(200, { ok: true, revisao: REVISAO, itens: [atividadeDeTarefa(1, { action: "Comentou na Tarefa" })] }),
    });
    const params = Promise.resolve({ membro: "mem_maryane" });
    await act(async () => {
      render(
        <Raiz>
          <Suspense fallback="carregando">
            <MembroPage params={params} />
          </Suspense>
        </Raiz>,
      );
    });

    await waitFor(() => expect(chamadasA("/tarefas/sucessao")).toHaveLength(1));
    expect(chamadasA("/tarefas/sucessao")[0]!.searchParams.get("membroId")).toBe("mem_maryane");
    expect(document.body.textContent).not.toMatch(/\d+ atribuição\(ões\)/);

    await act(async () => {
      liberarPrevia(resposta(200, { ok: true, revisao: REVISAO, previa }));
    });
    await waitFor(() => expect(document.body.textContent).toMatch(/3 atribuição\(ões\) sem Responsável/));
    expect(document.body.textContent).toMatch(/Agentes/);

    // A Atividade do Membro pede só as dele (`ator`) e uma linha a mais que as 15 mostradas.
    await waitFor(() => expect(document.body.textContent).toMatch(/Comentou na Tarefa/));
    const [pedido] = chamadasA("/tarefas/atividade");
    expect(pedido!.searchParams.get("ator")).toBe("mem_maryane");
    expect(pedido!.searchParams.get("limite")).toBe("16");
  });
});

describe("o diálogo de remover Membro só abre com a prévia carregada (T-18-55)", () => {
  it("não abre antes de GET /tarefas/sucessao responder, e depois conta as atribuições que ficam sem Responsável", async () => {
    parametros.atual = new URLSearchParams({ "remover-membro": "mem_maryane" });
    let liberarPrevia: (r: Response) => void = () => undefined;
    rotear({
      "/tarefas/sucessao": () => new Promise<Response>((r) => (liberarPrevia = r)),
      "/membros/mem_maryane/sucessao-no-crm": () => resposta(200, { ok: true, dados: { contatos: 0, empresas: 0, negocios: 0, conversasPassadas: 0 } }),
    });
    render(
      <Raiz>
        <MembrosPage />
      </Raiz>,
    );
    await waitFor(() => expect(chamadasA("/tarefas/sucessao")).toHaveLength(1));
    expect(screen.queryByRole("alertdialog")).toBeNull();

    await act(async () => {
      liberarPrevia(
        resposta(200, {
          ok: true,
          revisao: REVISAO,
          previa: { transfers: [], releases: [{ type: "task", id: "tsk_1", name: "Tarefa que fica sem Responsável" }], pendingApprovals: 2, privateContainerGrants: 0, chatSessions: 0 },
        }),
      );
    });
    await waitFor(() => expect(screen.getByRole("alertdialog")).toBeTruthy());
    expect(screen.getByRole("alertdialog").textContent).toMatch(/Fica sem Responsável \(1\)/);
    expect(screen.getByRole("alertdialog").textContent).toMatch(/Tarefa que fica sem Responsável/);
    expect(screen.getByRole("alertdialog").textContent).toMatch(/2 Solicitação\(ões\) de Aprovação/);
  });
});
