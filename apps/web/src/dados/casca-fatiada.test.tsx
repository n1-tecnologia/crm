// @vitest-environment jsdom
/**
 * Fase 18 (D-18-01, D-18-02, D-18-03), plano 18-12: a casca que sobe sem esperar o estado.
 *
 * Prova, sobre o `SessaoProvider` e a página da Lista de verdade (com um servidor falso que responde pelas mesmas
 * funções do domínio que a api usa):
 *   - o provider mostra o esqueleto enquanto a promessa da estrutura está pendente e monta o store em modo fatiado
 *     quando ela resolve; os ramos `semAcesso`, `indisponivel` e `semSessao` continuam, agora dentro dele;
 *   - `carregarEstadoInicial` lê `GET /estado/estrutura` com o Bearer e `cache: "no-store"`;
 *   - a página da Lista mostra título e abas na hora e o esqueleto no lugar das linhas até a fatia chegar.
 */

import { Component, Suspense, useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, type RenderResult } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista, fatiaDaTarefa, fatiaPorIds, ordensDaFatia, semInativos, type FatiaDeColecoes } from "@n1/dominio/fatias-do-estado";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import type { Id } from "@n1/dominio/types";
import type { RespostaDeFatiaDeTarefas, Transporte } from "@/dados/transporte";
import { consumirPreCarga, preCarregarListaDoEndereco, reiniciarPreCargaDaLista } from "@/dados/pre-carga-da-lista";
import type { EstadoInicial } from "@/dados/estado-inicial";

const MEMBRO = "mem_maryane";
const ATIVACAO = "lst_ativacao";
const PROPOSTAS = "lst_propostas";
const REVISAO = 7;

const ambiente = vi.hoisted(() => ({
  redirect: vi.fn((destino: string) => {
    throw new Error(`NEXT_REDIRECT:${destino}`);
  }),
  transporte: undefined as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: ambiente.redirect,
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/estrutura/listas/lst_ativacao",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "token-do-navegador" } } }) } }),
}));
vi.mock("@/autenticacao/cliente-servidor", () => ({
  clienteDoServidor: async () => ({ auth: { getSession: async () => ({ data: { session: { access_token: "token-do-cookie" } } }) } }),
}));
vi.mock("@/features/convite/aceite-do-convite", () => ({
  AceiteDoConvite: () => <div>aceite-do-convite</div>,
}));
// O provider monta o transporte HTTP; o teste o troca pelo servidor falso.
vi.mock("@/dados/transporte", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/dados/transporte")>();
  return { ...original, transporteHttp: () => ambiente.transporte as Transporte };
});

import { SessaoProvider } from "@/dados/sessao-provider";
import { carregarEstadoInicial } from "@/dados/estado-inicial";
import { useFatiasCarregadas, useRehidratar } from "@/dados/store";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

const servidorDoEstado = buildSeed();
const ativoDoServidor = (): DataState => semInativos(visibilidadePara(servidorDoEstado, MEMBRO).estado).estado;
const visivelDoServidor = (): DataState => visibilidadePara(servidorDoEstado, MEMBRO).estado;
const tarefasDaLista = (listId: Id) => ativoDoServidor().tasks.filter((t) => t.listId === listId && t.parentTaskId === undefined);
const nomeDaLista = (listId: Id): string => ativoDoServidor().lists.find((l) => l.id === listId)!.name;

/** A revisão do Espaço no servidor falso: um teste a sobe para fingir que outro Membro gravou. */
let revisaoDoServidor = REVISAO;

function fatiaDe(colecoes: FatiaDeColecoes): RespostaDeFatiaDeTarefas {
  return {
    tipo: "fatia",
    revisao: revisaoDoServidor,
    sequencia: maiorIdDe(servidorDoEstado),
    fatia: structuredClone({ colecoes, ordens: ordensDaFatia(ordensDeTodasAsColecoes(servidorDoEstado), colecoes) }),
  };
}

function corpoDaEstrutura() {
  const data = structuredClone(estruturaDoEstado(ativoDoServidor(), MEMBRO));
  return { data, ordens: {} as Ordens, revisao: revisaoDoServidor, sequencia: maiorIdDe(servidorDoEstado), memberId: MEMBRO, fatiado: true as const };
}

const estruturaMock = vi.fn<NonNullable<Transporte["estrutura"]>>();
const fatiaDaListaMock = vi.fn<NonNullable<Transporte["fatiaDaLista"]>>();
const hidratarMock = vi.fn<Transporte["hidratar"]>();

const transporteFalso: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  hidratar: hidratarMock,
  revisaoAtual: async () => revisaoDoServidor,
  estrutura: estruturaMock,
  fatiaDaLista: fatiaDaListaMock,
  tarefa: vi.fn(async (taskId) => {
    const colecoes = fatiaDaTarefa(visivelDoServidor(), taskId);
    return colecoes ? fatiaDe(colecoes) : { tipo: "naoEncontrado" as const };
  }),
  tarefasPorIds: vi.fn(async (ids) => fatiaDe(fatiaPorIds(visivelDoServidor(), ids))),
};

beforeEach(() => {
  revisaoDoServidor = REVISAO;
  reiniciarPreCargaDaLista();
  ambiente.transporte = transporteFalso;
  ambiente.redirect.mockClear();
  estruturaMock.mockReset().mockImplementation(async () => corpoDaEstrutura());
  fatiaDaListaMock.mockReset().mockImplementation(async (listId) => fatiaDe(fatiaDaLista(ativoDoServidor(), listId)));
  hidratarMock.mockReset().mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.pushState({}, "", "/");
});

/** Captura o que a árvore lança (o `redirect` de verdade lança) para o teste poder olhar. */
class Fronteira extends Component<{ readonly children: ReactNode }, { erro: Error | null }> {
  override state: { erro: Error | null } = { erro: null };
  static getDerivedStateFromError(erro: Error): { erro: Error } {
    return { erro };
  }
  override render(): ReactNode {
    return this.state.erro ? <div data-testid="lancou">{this.state.erro.message}</div> : this.props.children;
  }
}

function estadoOk(): EstadoInicial {
  const e = corpoDaEstrutura();
  return { tipo: "ok", estado: { data: e.data, revisao: e.revisao, ordens: e.ordens, memberId: MEMBRO, sequencia: e.sequencia, fatiado: true } };
}

/** O que um teste lê do store de dentro da árvore. */
const sonda: { rehidratar: (() => Promise<void>) | undefined } = { rehidratar: undefined };

function Espia(): null {
  const rehidratar = useRehidratar();
  useEffect(() => {
    sonda.rehidratar = rehidratar;
  });
  return null;
}

function ModoDoStore() {
  const { modo } = useFatiasCarregadas();
  return <div data-testid="modo">{modo}</div>;
}

/**
 * `use()` suspende numa promessa nativa e só retoma quando o React a vê resolvida: dentro de `act` assíncrono o
 * teste espera esse retorno em vez de adivinhar o tempo.
 */
async function montar(ui: ReactNode): Promise<RenderResult> {
  let resultado: RenderResult | undefined;
  await act(async () => {
    resultado = render(ui);
  });
  return resultado!;
}

function montarProvider(inicialPromise: Promise<EstadoInicial>, filhos: ReactNode = <ModoDoStore />) {
  return montar(
    <Fronteira>
      <Suspense fallback={<div data-testid="esqueleto">ESQUELETO</div>}>
        <SessaoProvider userId="usr_1" inicialPromise={inicialPromise}>
          {filhos}
        </SessaoProvider>
      </Suspense>
    </Fronteira>,
  );
}

describe("SessaoProvider com a promessa da estrutura (D-18-01)", () => {
  it("com a promessa pendente mostra o fallback do Suspense, e com ela resolvida monta o store em modo fatiado", async () => {
    let resolver: (valor: EstadoInicial) => void = () => undefined;
    const pendente = new Promise<EstadoInicial>((resolve) => {
      resolver = resolve;
    });
    await montarProvider(pendente);
    expect(screen.getByTestId("esqueleto").textContent).toBe("ESQUELETO");
    expect(screen.queryByTestId("modo")).toBeNull();

    await act(async () => {
      resolver(estadoOk());
    });
    await waitFor(() => expect(screen.getByTestId("modo").textContent).toBe("fatiado"));
    expect(screen.queryByTestId("esqueleto")).toBeNull();
  });

  it("`semAcesso` com CONVITE_PENDENTE mostra o aceite do convite", async () => {
    await montarProvider(Promise.resolve({ tipo: "semAcesso", motivo: "Convite pendente.", codigo: "CONVITE_PENDENTE" }));
    await screen.findByText("aceite-do-convite");
  });

  it("`semAcesso` sem código mostra a frase da api e o botão Sair", async () => {
    await montarProvider(Promise.resolve({ tipo: "semAcesso", motivo: "Seu acesso foi suspenso." }));
    await screen.findByText("Sem acesso");
    expect(screen.getByText("Seu acesso foi suspenso.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sair" })).toBeTruthy();
  });

  it("`indisponivel` mostra \"Servidor indisponível\", \"Tentar de novo\" como ação principal e \"Sair da conta\" discreto", async () => {
    await montarProvider(Promise.resolve({ tipo: "indisponivel", erro: "rede" }));
    await screen.findByText("Servidor indisponível");
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sair da conta" })).toBeTruthy();
  });

  it("`semSessao` redireciona para /entrar", async () => {
    await montarProvider(Promise.resolve({ tipo: "semSessao" }));
    await screen.findByTestId("lancou");
    expect(ambiente.redirect).toHaveBeenCalledWith("/entrar");
  });
});

describe("carregarEstadoInicial (D-18-01)", () => {
  function respostaJson(corpo: unknown, status = 200): Response {
    return new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
  }

  it("lê GET /estado/estrutura com o Bearer do cookie e cache no-store, e devolve o estado fatiado", async () => {
    vi.stubEnv("API_URL", "http://api.teste");
    const e = corpoDaEstrutura();
    const fetchMock = vi.fn(async () => respostaJson({ data: e.data, revisao: e.revisao, ordens: e.ordens, sequencia: e.sequencia, sessao: { memberId: MEMBRO }, fatiado: true }));
    vi.stubGlobal("fetch", fetchMock);

    const inicial = await carregarEstadoInicial();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opcoes] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://api.teste/estado/estrutura");
    expect(opcoes.cache).toBe("no-store");
    expect((opcoes.headers as Record<string, string>).authorization).toBe("Bearer token-do-cookie");
    expect(inicial.tipo).toBe("ok");
    if (inicial.tipo === "ok") {
      expect(inicial.estado.fatiado).toBe(true);
      expect(inicial.estado.memberId).toBe(MEMBRO);
      expect(inicial.estado.revisao).toBe(REVISAO);
    }
    vi.unstubAllEnvs();
  });

  it("a api de antes do corte (404 na estrutura) cai para GET /estado e o estado nasce inteiro", async () => {
    vi.stubEnv("API_URL", "http://api.teste");
    const inteiro = ativoDoServidor();
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/estado/estrutura")
        ? respostaJson({ error: "Não encontrado." }, 404)
        : respostaJson({ data: inteiro, revisao: REVISAO, ordens: ordensDeTodasAsColecoes(inteiro), sessao: { memberId: MEMBRO } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const inicial = await carregarEstadoInicial();

    expect(fetchMock.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(["http://api.teste/estado/estrutura", "http://api.teste/estado"]);
    expect(inicial.tipo).toBe("ok");
    if (inicial.tipo === "ok") expect(inicial.estado.fatiado).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it("401 na estrutura é `semSessao`, 403 é `semAcesso` com a frase e o código, e a rede fora é `indisponivel`", async () => {
    vi.stubEnv("API_URL", "http://api.teste");
    vi.stubGlobal("fetch", vi.fn(async () => respostaJson({}, 401)));
    expect((await carregarEstadoInicial()).tipo).toBe("semSessao");

    vi.stubGlobal("fetch", vi.fn(async () => respostaJson({ error: "Convite pendente.", codigo: "CONVITE_PENDENTE" }, 403)));
    expect(await carregarEstadoInicial()).toEqual({ tipo: "semAcesso", motivo: "Convite pendente.", codigo: "CONVITE_PENDENTE" });

    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("sem rede"))));
    expect(await carregarEstadoInicial()).toEqual({ tipo: "indisponivel", erro: "sem rede" });
    vi.unstubAllEnvs();
  });
});

/** A promessa é UMA por teste, como a do layout: `use()` de uma promessa nova a cada render suspenderia de novo. */
function arvore(lista: Id, inicial: Promise<EstadoInicial>) {
  return (
    <Fronteira>
      <Suspense fallback={<div data-testid="esqueleto-da-casca">CASCA</div>}>
        <SessaoProvider userId="usr_1" inicialPromise={inicial}>
          <Espia />
          <Suspense fallback={<div data-testid="esqueleto-da-pagina">PAGINA</div>}>
            <ListaPage key={lista} params={Promise.resolve({ lista })} />
          </Suspense>
        </SessaoProvider>
      </Suspense>
    </Fronteira>
  );
}

describe("a página da Lista com o store fatiado (D-18-02)", () => {
  it("mostra o título e as abas na hora e o esqueleto no lugar das linhas; a fatia chegando, entram as linhas e o esqueleto sai", async () => {
    let soltar: () => void = () => undefined;
    const segura = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    fatiaDaListaMock.mockImplementationOnce(async (listId) => {
      await segura;
      return fatiaDe(fatiaDaLista(ativoDoServidor(), listId));
    });

    await montar(arvore(ATIVACAO, Promise.resolve(estadoOk())));

    // A estrutura trouxe a Lista: o título e as abas aparecem sem esperar as Tarefas.
    await screen.findByRole("heading", { name: nomeDaLista(ATIVACAO) });
    expect(screen.getByRole("tablist", { name: "Visualizações" })).toBeTruthy();
    expect(screen.getByText("Carregando a tela…")).toBeTruthy();
    const primeira = tarefasDaLista(ATIVACAO)[0]!.title;
    expect(screen.queryByText(primeira)).toBeNull();
    // Enquanto a fatia não chega a página não afirma que a Lista está vazia.
    expect(screen.queryByText("Nenhuma Tarefa nesta Lista ainda.")).toBeNull();

    soltar();
    await waitFor(() => expect(screen.getAllByText(primeira).length).toBeGreaterThan(0));
    expect(screen.queryByText("Carregando a tela…")).toBeNull();
  });

  it("voltar a uma Lista guardada mostra as Tarefas na hora, sem esqueleto, e não pede de novo se ela está pronta", async () => {
    const inicial = Promise.resolve(estadoOk());
    const primeira = tarefasDaLista(ATIVACAO)[0]!.title;
    const { rerender } = await montar(arvore(ATIVACAO, inicial));
    await waitFor(() => expect(screen.getAllByText(primeira).length).toBeGreaterThan(0));

    await act(async () => rerender(arvore(PROPOSTAS, inicial)));
    await screen.findByRole("heading", { name: nomeDaLista(PROPOSTAS) });
    await waitFor(() => expect(screen.queryByText("Carregando a tela…")).toBeNull());
    fatiaDaListaMock.mockClear();

    await act(async () => rerender(arvore(ATIVACAO, inicial)));
    await screen.findByRole("heading", { name: nomeDaLista(ATIVACAO) });
    // Guardada e pronta: as linhas estão lá e nenhum esqueleto foi desenhado, nem pedido ao servidor.
    expect(screen.getAllByText(primeira).length).toBeGreaterThan(0);
    expect(screen.queryByText("Carregando a tela…")).toBeNull();
    expect(fatiaDaListaMock).not.toHaveBeenCalled();
  });

  it("uma Lista que o servidor recusa mostra o aviso de erro e \"Tentar de novo\" pede a fatia outra vez", async () => {
    fatiaDaListaMock.mockResolvedValueOnce({ tipo: "falha", erro: "O servidor respondeu 500." });
    await montar(arvore(ATIVACAO, Promise.resolve(estadoOk())));
    await screen.findByText("O servidor respondeu 500.");
    const primeira = tarefasDaLista(ATIVACAO)[0]!.title;

    screen.getByRole("button", { name: "Tentar de novo" }).click();
    await waitFor(() => expect(screen.getAllByText(primeira).length).toBeGreaterThan(0));
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(2);
  });
});

describe("a Lista do endereço pedida junto com a estrutura (D-18-01)", () => {
  it("preCarregarListaDoEndereco pede a fatia da Lista do caminho UMA vez; consumirPreCarga a entrega e a esquece", async () => {
    preCarregarListaDoEndereco(transporteFalso, "/estrutura/listas/lst_ativacao");
    preCarregarListaDoEndereco(transporteFalso, "/estrutura/listas/lst_ativacao");
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(1);
    expect(fatiaDaListaMock).toHaveBeenCalledWith(ATIVACAO);

    const pedida = consumirPreCarga(ATIVACAO);
    expect(pedida).toBeDefined();
    expect((await pedida)?.tipo).toBe("fatia");
    expect(consumirPreCarga(ATIVACAO)).toBeUndefined();
  });

  it("fora de uma Lista (ou na página de configurações dela) nada é pedido", () => {
    preCarregarListaDoEndereco(transporteFalso, "/crm/caixa-de-entrada");
    preCarregarListaDoEndereco(transporteFalso, "/estrutura/espacos/esp_x");
    expect(fatiaDaListaMock).not.toHaveBeenCalled();
    expect(consumirPreCarga(ATIVACAO)).toBeUndefined();
  });

  it("abrir o CRM direto numa Lista pede a fatia ANTES de a estrutura resolver, e a página consome a pré-carga sem pedir de novo", async () => {
    window.history.pushState({}, "", `/estrutura/listas/${ATIVACAO}`);
    let resolver: (valor: EstadoInicial) => void = () => undefined;
    const pendente = new Promise<EstadoInicial>((resolve) => {
      resolver = resolve;
    });
    await montar(arvore(ATIVACAO, pendente));
    // A estrutura ainda não chegou e a Lista já foi pedida.
    expect(screen.getByTestId("esqueleto-da-casca")).toBeTruthy();
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(1);
    expect(fatiaDaListaMock).toHaveBeenCalledWith(ATIVACAO);

    await act(async () => {
      resolver(estadoOk());
    });
    const primeira = tarefasDaLista(ATIVACAO)[0]!.title;
    await waitFor(() => expect(screen.getAllByText(primeira).length).toBeGreaterThan(0));
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(1);
  });

  it("uma pré-carga que falhou não impede a página: a Lista é pedida de novo", async () => {
    window.history.pushState({}, "", `/estrutura/listas/${ATIVACAO}`);
    fatiaDaListaMock.mockResolvedValueOnce({ tipo: "falha", erro: "O servidor respondeu 500." });
    await montar(arvore(ATIVACAO, Promise.resolve(estadoOk())));
    const primeira = tarefasDaLista(ATIVACAO)[0]!.title;
    await waitFor(() => expect(screen.getAllByText(primeira).length).toBeGreaterThan(0));
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(2);
  });
});

describe("a Lista guardada e a mudança de outro Membro (D-18-03, D-18-04)", () => {
  it("voltar a uma Lista obsoleta mostra as linhas na hora, sem esqueleto, e a releitura em silêncio acontece", async () => {
    const inicial = Promise.resolve(estadoOk());
    const primeira = tarefasDaLista(ATIVACAO)[0]!.title;
    const { rerender } = await montar(arvore(ATIVACAO, inicial));
    await waitFor(() => expect(screen.getAllByText(primeira).length).toBeGreaterThan(0));
    await act(async () => rerender(arvore(PROPOSTAS, inicial)));
    await waitFor(() => expect(screen.queryByText("Carregando a tela…")).toBeNull());
    await screen.findByRole("heading", { name: nomeDaLista(PROPOSTAS) });

    // O servidor sobe a revisão: a Lista guardada (ATIVACAO) fica obsoleta, com as Tarefas dela.
    revisaoDoServidor += 1;
    await act(async () => {
      await sonda.rehidratar?.();
    });
    expect(hidratarMock).not.toHaveBeenCalled();
    fatiaDaListaMock.mockClear();

    let soltar: () => void = () => undefined;
    const segura = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    fatiaDaListaMock.mockImplementationOnce(async (listId) => {
      await segura;
      return fatiaDe(fatiaDaLista(ativoDoServidor(), listId));
    });
    await act(async () => rerender(arvore(ATIVACAO, inicial)));
    await screen.findByRole("heading", { name: nomeDaLista(ATIVACAO) });
    // As linhas que a Lista tinha continuam à vista enquanto a releitura não responde.
    expect(screen.getAllByText(primeira).length).toBeGreaterThan(0);
    expect(screen.queryByText("Carregando a tela…")).toBeNull();
    await waitFor(() => expect(fatiaDaListaMock).toHaveBeenCalledTimes(1));
    await act(async () => soltar());
    expect(screen.queryByText("Carregando a tela…")).toBeNull();
  });

  it("outro Membro gravando: a Lista aberta muda sozinha na próxima pergunta da revisão, sem recarregar o Espaço", async () => {
    const tarefa = servidorDoEstado.tasks.find((t) => t.listId === ATIVACAO && t.parentTaskId === undefined)!;
    const tituloAntigo = tarefa.title;
    try {
      await montar(arvore(ATIVACAO, Promise.resolve(estadoOk())));
      await waitFor(() => expect(screen.getAllByText(tituloAntigo).length).toBeGreaterThan(0));
      estruturaMock.mockClear();

      // O outro Membro renomeou a Tarefa: a revisão do servidor subiu.
      tarefa.title = "Renomeada por outro Membro";
      revisaoDoServidor += 1;
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });

      await waitFor(() => expect(screen.getAllByText("Renomeada por outro Membro").length).toBeGreaterThan(0));
      expect(screen.queryByText(tituloAntigo)).toBeNull();
      expect(hidratarMock).not.toHaveBeenCalled();
      expect(estruturaMock).toHaveBeenCalledTimes(1);
    } finally {
      tarefa.title = tituloAntigo;
    }
  });
});
