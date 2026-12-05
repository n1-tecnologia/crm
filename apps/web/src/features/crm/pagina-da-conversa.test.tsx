// @vitest-environment jsdom
/**
 * A página de uma Conversa pelo CRM novo (15-24, 3.4.1 segunda parte, UCR-05):
 * ela lê `useConversa(id)` e cada gesto do cabeçalho (resolver, reabrir, atribuir,
 * mover, lixeira) é uma rota REST de `/conversas/:id/*` — nenhum chega a
 * `POST /operacoes/` nem ao transporte do store, então `plataforma.registros`
 * (`colecao = 'conversations'`) não muda.
 *
 * O ramo do Grupo (F14-D-05) continua pelo store: um id que a api não conhece
 * (404) e que é Conversa de grupo em `state.conversations` abre a Conversa do
 * Grupo; qualquer outro 404 diz "Conversa não encontrada.".
 *
 * O fio é trocado por um marcador (ele tem teste próprio, 15-20); a rede é um
 * `fetch` roteado por URL, a sessão é falsa e o `StoreProvider` é o de verdade
 * com o seed. O teste mora em `features/crm/` porque `app/` só guarda convenção
 * de arquivo do Next.
 *
 * WP3 do pente fino: o Atribuído no cabeçalho, o ⋯ com Criar Negócio…, Criar
 * Tarefa…, Resolver/Reabrir, Mover… e, depois do separador, Enviar à lixeira; uma
 * linha de detalhes; o Novo Negócio aberto aqui com o Contato; a troca de Canal que
 * navega até a Conversa daquele Canal; e o painel sem as Capacidades nem a "Nota".
 * Revisão: a lista no layout da Caixa (não remonta), o Canal da Conversa que nunca
 * navega, o aviso que atravessa a navegação, uma regra só para a Tarefa na lixeira,
 * a Tarefa avulsa, o Atribuído que não é mais opção e o "Conversas" do cabeçalho.
 */

import { Suspense, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig, useSWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ConversaDetalhada } from "@n1/dominio/crm/conversas";
import type { Mensagem } from "@n1/dominio/crm/mensagens";
import type { DataState } from "@n1/dominio/state";
import type { ConversaDeGrupo } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ConversaPage from "@/app/(shell)/crm/caixa-de-entrada/[conversa]/page";
import LayoutDaCaixaDeEntrada from "@/app/(shell)/crm/caixa-de-entrada/layout";
import { empresaDoContato } from "@/features/crm/empresa-do-contato";
import { memberReachesContainer } from "@n1/dominio/derive";
import { listaConversacional } from "@n1/dominio/derive-conversacional";
import type { VinculoDoContato } from "@n1/dominio/crm/contatos";

const { obterSessao, revalidador, trocarRota, irPara, navegacao } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  // O `mutate` do SWRConfig do teste: o global não alcança o cache isolado, este sim.
  revalidador: { revalidar: undefined as undefined | ((prefixo: string) => Promise<unknown>) },
  trocarRota: vi.fn(),
  // `router.push`: a página navega até a Conversa de outro Canal (WP3).
  irPara: vi.fn(),
  // A query string da URL: o diálogo de mover abre por `?mover-conversa=` e `router.replace` a muda.
  navegacao: { busca: "", ouvintes: new Set<() => void>() },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async (prefixo: string) => revalidador.revalidar?.(prefixo)) };
});
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const assinar = (ouvinte: () => void) => {
    navegacao.ouvintes.add(ouvinte);
    return () => void navegacao.ouvintes.delete(ouvinte);
  };
  return {
    usePathname: () => "/crm/caixa-de-entrada/cnv_1",
    useRouter: () => ({ replace: trocarRota, push: irPara }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(assinar, () => navegacao.busca, () => navegacao.busca)),
  };
});
// A lista da Caixa tem teste próprio (15-11); aqui só importa o que a página põe dentro dela.
vi.mock("@/features/crm/inbox-columns", () => ({
  InboxColumns: ({ children }: { children?: React.ReactNode }) => <div data-testid="caixa">{children}</div>,
}));
// O fio tem teste próprio (15-20); aqui basta saber com que ids a página o monta e o que ela faz com os avisos dele.
// O falso faz o que o fio faz com o pedido de foco da tela: põe o foco no campo de escrever.
vi.mock("@/features/crm/conversation-thread", async () => {
  const { useEffect } = await import("react");
  function FioFalso(props: {
    conversaId?: string;
    contatoId: string;
    canalPreferidoId?: string;
    canalSelecionado?: string | null;
    onCanalChange?: (canalId: string) => void;
    onConversaAberta?: (conversaId: string, primeiraMensagemId: string) => void;
    aoCriarTarefa?: () => void;
    motivoSemTarefa?: string;
    pedidoDeFoco?: number;
    avisoAoAbrir?: { readonly texto: string; readonly mensagemId: string };
  }) {
    const pedido = props.pedidoDeFoco ?? 0;
    useEffect(() => {
      if (pedido > 0) document.getElementById("compositor-ficha")?.focus();
    }, [pedido]);
    return (
    <div
      data-testid="fio"
      data-conversa={props.conversaId}
      data-contato={props.contatoId}
      data-canal={props.canalPreferidoId}
      data-canal-selecionado={props.canalSelecionado ?? ""}
      data-pedido-de-foco={pedido}
      data-motivo-sem-tarefa={props.motivoSemTarefa ?? ""}
      data-aviso-ao-abrir={props.avisoAoAbrir ? `${props.avisoAoAbrir.texto}|${props.avisoAoAbrir.mensagemId}` : ""}
    >
      <textarea id="compositor-ficha" aria-label="fio: campo de escrever" />
      <button type="button" onClick={() => props.onCanalChange?.("chn_wpp")}>
        fio: trocar para o WhatsApp
      </button>
      <button type="button" onClick={() => props.onCanalChange?.("chn_ig")}>
        fio: trocar para o Instagram
      </button>
      <button type="button" onClick={() => props.onCanalChange?.("chn_mail")}>
        fio: trocar para o e-mail
      </button>
      <button type="button" onClick={() => props.onConversaAberta?.("cnv_nova", "msg_nova")}>
        fio: abriu uma Conversa
      </button>
      <button type="button" onClick={() => props.aoCriarTarefa?.()}>
        fio: Nova Tarefa
      </button>
    </div>
    );
  }
  return { ConversationThread: FioFalso, CHANNEL_ICON: {} };
});

const CONTATO_ID = "ctt_ana";
const CONVERSA_ID = "cnv_1";

let estado: DataState;
let conversaDaApi: ConversaDetalhada | null;
let fetchMock: ReturnType<typeof vi.fn>;
let transporte: Transporte;

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

function conversaDeTeste(sobre: Partial<ConversaDetalhada["conversa"]> = {}): ConversaDetalhada {
  return {
    conversa: {
      id: CONVERSA_ID,
      canalId: "chn_wpp",
      contatoId: CONTATO_ID,
      grupoId: null,
      titulo: "Ana Souza",
      tituloEditado: false,
      situacao: "aberta",
      estado: "ativo",
      naLixeiraEm: null,
      filaId: null,
      atribuido: null,
      adiadaAte: null,
      adiamentoMotivo: null,
      participantes: [],
      resolvidaEm: null,
      reabertaEm: null,
      reaberturas: 0,
      criadoPor: { tipo: "member", id: "mem_thiago" },
      criadoEm: "2026-10-01T10:00:00.000Z",
      atualizadoEm: "2026-10-01T10:00:00.000Z",
      ...sobre,
    },
    canal: { id: "chn_wpp", nome: "Comercial SP", tipo: "whatsapp", provedor: "whatsapp-cloud", conexao: "conectada", conexaoSimulada: false },
  };
}

/** O Contato que a api devolve; os testes da coluna trocam vínculos e qualificação. */
let contatoAtual: { qualificacao: string | null; vinculos: VinculoDoContato[] };

function contatoDaApi() {
  return {
    contato: {
      id: CONTATO_ID,
      nome: "Ana",
      sobrenome: "Souza",
      dataNascimento: null,
      idioma: null,
      fusoHorario: null,
      fotoUrl: null,
      descricao: null,
      enderecos: [],
      camposAdicionais: {},
      origem: null,
      qualificacao: contatoAtual.qualificacao,
      modoCriacao: "manual",
      estado: "ativo",
      mescladoEmId: null,
      mescladoEm: null,
      proprietarioId: "mem_julia",
      criadoPor: "mem_thiago",
      criadoEm: "2026-01-01T00:00:00.000Z",
      atualizadoEm: "2026-01-01T00:00:00.000Z",
    },
    identificadores: [
      { id: "ident_wpp", contatoId: CONTATO_ID, tipo: "whatsapp", valor: "5511999990000", valorExibido: null, rotuloCanal: null, verificado: false, principal: true, criadoEm: "2026-01-01T00:00:00.000Z" },
    ],
    vinculos: contatoAtual.vinculos,
  };
}

/** Os Contatos que a busca `GET /contatos?q=` devolve, e o que `POST /conversas/:id/mover` responde. */
let contatosDaBusca: Array<{ id: string; nomeDeExibicao: string }>;
let moverNaApi: (corpo: { contatoId: string; resolverExistente?: boolean }) => Response;

/** O que `PATCH /contatos/:id` responde; os testes trocam para recusar. */
let editarContatoNaApi: (corpo: { qualificacao?: string }) => Response;

/** Gestos que a api falsa já aceita: mudam a Conversa em memória e devolvem o detalhe. */
let responderGesto: (acao: string, corpo: unknown) => Response;

/** As Conversas do Contato em cada Canal (`GET /conversas?contatoId=`): a troca de Canal navega até a do Canal escolhido. */
let conversasDoContato: Array<{ id: string; canalId: string; situacao: string; estado: string }>;
/** Os Negócios abertos do Contato (`GET /negocios`) e o que `POST /negocios` responde. */
let negociosDoContato: unknown[];
let criarNegocioNaApi: (corpo: unknown) => Response;
/** Os Canais de `GET /canais`: as ações rápidas do painel do Contato os leem. */
let canaisDaApi: Canal[];

function canalDoCrm(id: string, nome: string): Canal {
  return {
    id,
    nome,
    tipo: "whatsapp",
    provedor: "whatsapp-cloud",
    identificadorExterno: "+5511977770001",
    conexao: "conectada",
    conexaoSimulada: false,
    conectadaEm: "2026-10-01T10:00:00.000Z",
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_thiago",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: false,
    criadoPor: "mem_thiago",
    criadoEm: "2026-10-01T10:00:00.000Z",
    atualizadoEm: "2026-10-01T10:00:00.000Z",
  };
}

beforeEach(() => {
  estado = buildSeed();
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  navegacao.busca = "";
  irPara.mockReset();
  conversasDoContato = [{ id: CONVERSA_ID, canalId: "chn_wpp", situacao: "aberta", estado: "ativo" }];
  negociosDoContato = [];
  canaisDaApi = [];
  criarNegocioNaApi = () => resposta(201, { ok: true, dados: { negocio: { id: "neg_9", titulo: "Matrícula da Ana" } } });
  trocarRota.mockReset();
  trocarRota.mockImplementation((url: string) => {
    navegacao.busca = url.includes("?") ? (url.split("?")[1] ?? "") : "";
    for (const ouvinte of navegacao.ouvintes) ouvinte();
  });
  conversaDaApi = conversaDeTeste();
  contatoAtual = { qualificacao: null, vinculos: [] };
  transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  contatosDaBusca = [
    { id: CONTATO_ID, nomeDeExibicao: "Ana Souza" },
    { id: "ctt_lima", nomeDeExibicao: "Ana Lima" },
  ];
  moverNaApi = (corpo) => {
    if (!conversaDaApi) return resposta(404, { ok: false, error: "Conversa não encontrada." });
    conversaDaApi = { ...conversaDaApi, conversa: { ...conversaDaApi.conversa, contatoId: corpo.contatoId } };
    return resposta(200, { ok: true, dados: conversaDaApi });
  };
  editarContatoNaApi = (corpo) => {
    if (corpo.qualificacao !== undefined) contatoAtual = { ...contatoAtual, qualificacao: corpo.qualificacao };
    return resposta(200, { ok: true, dados: contatoDaApi() });
  };
  responderGesto = (acao, corpo) => {
    if (!conversaDaApi) return resposta(404, { ok: false, error: "Conversa não encontrada." });
    const c = conversaDaApi.conversa;
    if (acao === "resolver") conversaDaApi = { ...conversaDaApi, conversa: { ...c, situacao: "resolvida" } };
    if (acao === "reabrir") conversaDaApi = { ...conversaDaApi, conversa: { ...c, situacao: "aberta" } };
    if (acao === "lixeira") conversaDaApi = { ...conversaDaApi, conversa: { ...c, estado: "na_lixeira" } };
    if (acao === "atribuir") conversaDaApi = { ...conversaDaApi, conversa: { ...c, atribuido: (corpo as { atribuido: ConversaDetalhada["conversa"]["atribuido"] }).atribuido } };
    return resposta(200, { ok: true, dados: conversaDaApi });
  };
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const alvo = new URL(url);
    const metodo = init.method ?? "GET";
    const corpo = init.body === undefined ? undefined : JSON.parse(String(init.body));
    const porId = /^\/conversas\/([^/]+)$/.exec(alvo.pathname);
    if (metodo === "GET" && porId) {
      return conversaDaApi && conversaDaApi.conversa.id === porId[1]
        ? resposta(200, { ok: true, dados: conversaDaApi })
        : resposta(404, { ok: false, error: "Conversa não encontrada." });
    }
    const gesto = /^\/conversas\/([^/]+)\/(resolver|reabrir|atribuir|lixeira|mover)$/.exec(alvo.pathname);
    if (metodo === "POST" && gesto && gesto[2] === "mover") return moverNaApi(corpo as { contatoId: string; resolverExistente?: boolean });
    if (metodo === "POST" && gesto) return responderGesto(gesto[2] as string, corpo);
    if (metodo === "GET" && alvo.pathname === "/contatos") {
      const itens = contatosDaBusca.map((c) => ({ ...c, estado: "ativo", proprietarioId: "mem_julia", emailPrincipal: null, telefonePrincipal: null, atualizadoEm: "2026-10-01T10:00:00.000Z" }));
      return resposta(200, { ok: true, itens, total: itens.length });
    }
    if (metodo === "GET" && alvo.pathname === `/contatos/${CONTATO_ID}`) return resposta(200, { ok: true, dados: contatoDaApi() });
    if (metodo === "PATCH" && alvo.pathname === `/contatos/${CONTATO_ID}`) return editarContatoNaApi(corpo as { qualificacao?: string });
    if (metodo === "GET" && alvo.pathname === "/negocios") return resposta(200, { ok: true, itens: negociosDoContato, total: negociosDoContato.length });
    if (metodo === "POST" && alvo.pathname === "/negocios") return criarNegocioNaApi(corpo);
    if (metodo === "GET" && alvo.pathname === "/canais") return resposta(200, { ok: true, itens: canaisDaApi, total: canaisDaApi.length });
    if (metodo === "GET" && alvo.pathname === "/conversas") return resposta(200, { ok: true, itens: conversasDoContato, total: conversasDoContato.length });
    // O Novo Negócio lê os Funis ativos e as Etapas do padrão.
    if (metodo === "GET" && alvo.pathname === "/funis") {
      const funil = { id: "f1", nome: "Vendas", padrao: true, estado: "ativo", exigeMotivoPerda: false, exigeValorGanho: false };
      return resposta(200, { ok: true, itens: [{ funil, totalEtapas: 1, negociosAbertos: 0 }], total: 1 });
    }
    if (metodo === "GET" && alvo.pathname === "/funis/f1") {
      const funil = { id: "f1", nome: "Vendas", padrao: true, estado: "ativo", exigeMotivoPerda: false, exigeValorGanho: false };
      const etapa = { id: "e1", funilId: "f1", nome: "Prospecção", ordem: 1, probabilidadePadrao: 10, cor: null, descricao: null, criadoEm: "2026-10-01T10:00:00.000Z" };
      return resposta(200, { ok: true, dados: { funil, etapas: [etapa] } });
    }
    return resposta(404, { ok: false, error: "Conversa não encontrada." });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function RegistrarRevalidacao() {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    revalidador.revalidar = (prefixo) => mutate((chave) => typeof chave === "string" && chave.startsWith(prefixo));
    return () => {
      revalidador.revalidar = undefined;
    };
  }, [mutate]);
  return null;
}

async function montarPagina(id: string = CONVERSA_ID) {
  const params = Promise.resolve({ conversa: id });
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <RegistrarRevalidacao />
        <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
          <Suspense fallback="carregando">
            <ConversaPage params={params} />
          </Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** O cabeçalho só desenha a Conversa depois que a leitura chegou. */
async function paginaPronta() {
  await waitFor(() => expect(screen.getByRole("button", { name: "Ações da Conversa" })).toBeTruthy());
}

/** As chamadas que gravam (tudo que não é GET). */
function gravacoes(): Array<{ caminho: string; metodo: string; corpo: unknown }> {
  return fetchMock.mock.calls
    .map((c) => ({ caminho: new URL(String(c[0])).pathname, metodo: (c[1] as RequestInit | undefined)?.method ?? "GET", corpo: (c[1] as RequestInit | undefined)?.body }))
    .filter((c) => c.metodo !== "GET")
    .map((c) => ({ ...c, corpo: c.corpo === undefined ? undefined : JSON.parse(String(c.corpo)) }));
}

function escolherNoMenu(item: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name: "Ações da Conversa" }));
  fireEvent.click(screen.getByRole("menuitem", { name: item }));
}

async function abrirDadosDoContato() {
  fireEvent.click(screen.getByRole("button", { name: "Dados do Contato" }));
}

/** O Contato chegou da api: o rosto do cabeçalho tem as iniciais dele (antes, o título da Conversa não as dá). */
async function contatoLido() {
  await waitFor(() => expect(within(screen.getByRole("banner")).getAllByText("AS").length).toBeGreaterThan(0));
}

/** Um instante para as leituras que já responderam chegarem à tela. */
async function assentar() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe("página da Conversa pelo CRM novo — gestos por REST (3.4.1, UCR-05)", () => {
  it("(1) lê a Conversa da api e monta o fio com os ids dela", async () => {
    await montarPagina();
    await paginaPronta();
    const fio = screen.getByTestId("fio");
    expect(fio.getAttribute("data-conversa")).toBe(CONVERSA_ID);
    expect(fio.getAttribute("data-contato")).toBe(CONTATO_ID);
    expect(fio.getAttribute("data-canal")).toBe("chn_wpp");
    await waitFor(() => expect(screen.getAllByText("Ana Souza").length).toBeGreaterThan(0));
  });

  it("(2) resolver chama POST /conversas/:id/resolver e nada vai a /operacoes nem ao transporte", async () => {
    await montarPagina();
    await paginaPronta();
    // Terceira passada · P3-3 (U-107): Resolver mora no cabeçalho, à vista (era um item no meio do ⋯).
    fireEvent.click(screen.getByRole("button", { name: "Resolver" }));
    await waitFor(() => expect(screen.getByText("Conversa resolvida.")).toBeTruthy());
    expect(gravacoes()).toEqual([{ caminho: `/conversas/${CONVERSA_ID}/resolver`, metodo: "POST", corpo: undefined }]);
    expect(transporte.gravar).not.toHaveBeenCalled();
    // A leitura foi revalidada: o cabeçalho agora oferece Reabrir.
    await waitFor(() => expect(screen.getByRole("button", { name: "Reabrir" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Resolver" })).toBeNull();
  });

  it("(3) reabrir e enviar à lixeira chamam as rotas próprias", async () => {
    conversaDaApi = conversaDeTeste({ situacao: "resolvida", resolvidaEm: "2026-10-02T10:00:00.000Z" });
    await montarPagina();
    await paginaPronta();
    fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    await waitFor(() => expect(screen.getByText("Conversa reaberta.")).toBeTruthy());
    expect(gravacoes().map((g) => g.caminho)).toEqual([`/conversas/${CONVERSA_ID}/reabrir`]);

    // De volta a resolvida: a lixeira pede confirmação e depois chama a rota.
    conversaDaApi = conversaDeTeste({ situacao: "resolvida", resolvidaEm: "2026-10-02T10:00:00.000Z" });
    await act(async () => {
      await revalidador.revalidar?.("/conversas");
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Reabrir" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Ações da Conversa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar à lixeira" }));
    await waitFor(() => expect(screen.getByText("Conversa enviada à lixeira.")).toBeTruthy());
    expect(gravacoes().map((g) => g.caminho)).toEqual([`/conversas/${CONVERSA_ID}/reabrir`, `/conversas/${CONVERSA_ID}/lixeira`]);
    expect(transporte.gravar).not.toHaveBeenCalled();
  });

  it("(4) atribuir a um Membro manda { atribuido: { tipo: 'membro', id } }; 'Ninguém atribuído' manda null", async () => {
    await montarPagina();
    await paginaPronta();
    // WP3: o Atribuído mora no cabeçalho, à vista sem abrir o painel do Contato.
    expect(screen.getByRole("complementary", { hidden: true }).hasAttribute("hidden")).toBe(true);
    const julia = estado.members.find((m) => m.id === "mem_julia")!;
    fireEvent.click(screen.getByRole("combobox", { name: "Atribuído" }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes(julia.displayName)) as HTMLElement);
    await waitFor(() => expect(screen.getByText("Conversa atribuída.")).toBeTruthy());
    expect(gravacoes()).toEqual([{ caminho: `/conversas/${CONVERSA_ID}/atribuir`, metodo: "POST", corpo: { atribuido: { tipo: "membro", id: "mem_julia" } } }]);

    await waitFor(() => expect(screen.getByRole("combobox", { name: "Atribuído" }).textContent).toContain(julia.displayName));
    fireEvent.click(screen.getByRole("combobox", { name: "Atribuído" }));
    // U-064: a opção sem Atribuído é "Ninguém atribuído", a frase da ficha da Tarefa; "Sem Atribuído" saiu.
    expect(screen.getAllByRole("option").some((o) => o.textContent?.includes("Sem Atribuído"))).toBe(false);
    fireEvent.click(screen.getByRole("option", { name: "Ninguém atribuído" }));
    await waitFor(() => expect(screen.getByText("Atribuição removida.")).toBeTruthy());
    expect(gravacoes()[1]).toEqual({ caminho: `/conversas/${CONVERSA_ID}/atribuir`, metodo: "POST", corpo: { atribuido: null } });
    expect(transporte.gravar).not.toHaveBeenCalled();
  });

  it("(5) borda UCR-05: resolver uma Conversa que outra aba já resolveu mostra a recusa e a página fica coerente", async () => {
    await montarPagina();
    await paginaPronta();
    // Outra aba resolveu primeiro: a página ainda acha que está aberta.
    conversaDaApi = conversaDeTeste({ situacao: "resolvida", resolvidaEm: "2026-10-02T10:00:00.000Z" });
    responderGesto = () => resposta(409, { ok: false, error: "A Conversa já está resolvida.", codigo: "TRANSICAO_INVALIDA" });
    fireEvent.click(screen.getByRole("button", { name: "Resolver" }));
    await waitFor(() => expect(screen.getByText("A Conversa já está resolvida.")).toBeTruthy());
    expect(screen.queryByText("Conversa resolvida.")).toBeNull();
    // Depois da revalidação o cabeçalho mostra o estado real.
    await waitFor(() => expect(screen.getByRole("button", { name: "Reabrir" })).toBeTruthy());
    expect(gravacoes()).toHaveLength(1);
    expect(transporte.gravar).not.toHaveBeenCalled();
  });
});

/** Uma Mensagem recebida num grupo: quem escreveu vem só pelo número (`remetenteExterno`). */
function recebidaNoGrupo(conversaId: string, canalId: string, conteudo: string): Mensagem {
  return {
    id: "msg_grupo_1",
    conversaId,
    canalId,
    seq: 1,
    direcao: "recebida",
    ator: { tipo: "integration", id: canalId },
    delegante: null,
    remetenteParticipanteId: null,
    identificadorId: null,
    remetenteExterno: "+5511900000001",
    conteudo,
    anexos: [],
    assunto: null,
    enderecosAdicionais: [],
    emRespostaAId: null,
    modeloUsado: null,
    idExterno: "ext_1",
    statusEntrega: null,
    statusEntregaEm: null,
    motivoFalha: null,
    leiturasInternas: [],
    reacoes: [],
    marcacaoExclusao: null,
    edicoesExternas: [],
    anonimizada: false,
    criadoEm: "2026-10-02T10:00:00.000Z",
    registradoEm: "2026-10-02T10:00:00.000Z",
  } as Mensagem;
}

describe("página da Conversa — a Conversa de Grupo e o id que a api não conhece (Sessão 6)", () => {
  it("(6) a api devolve uma Conversa com grupoId: a página abre a Conversa do Grupo, com o histórico da tabela", async () => {
    const grupo = estado.grupos.find((g) => g.id === "grp_turma_02")!;
    const canalId = grupo.canalId ?? "chn_wpp";
    conversaDaApi = conversaDeTeste({ contatoId: null, grupoId: grupo.id, canalId, titulo: "Nome de quando nasceu" });
    const mensagens = [recebidaNoGrupo(CONVERSA_ID, canalId, "Turma #02, sejam bem-vindos!")];
    const padrao = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) =>
      new URL(url).pathname === "/mensagens" ? resposta(200, { ok: true, itens: mensagens, total: mensagens.length }) : padrao(url, init),
    );
    await montarPagina();

    await waitFor(() => expect(screen.getByText("Turma #02, sejam bem-vindos!")).toBeTruthy());
    expect(screen.getAllByText(grupo.nome).length).toBeGreaterThan(0);
    expect(screen.getByText(/Conversa de grupo/)).toBeTruthy();
    // Quem escreveu e não é Contato da plataforma aparece pelo número.
    expect(screen.getByText(/\+5511900000001/)).toBeTruthy();
    // Sem Contato, nada do fio do Contato (nem Negócio, nem Mover).
    expect(screen.queryByTestId("fio")).toBeNull();
    expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname.startsWith("/contatos/"))).toBe(false);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/operacoes/"))).toBe(false);
  });

  it("(6b) Resolver a Conversa de Grupo vai pela rota da Conversa, como a de qualquer Contato", async () => {
    const grupo = estado.grupos.find((g) => g.id === "grp_turma_02")!;
    conversaDaApi = conversaDeTeste({ contatoId: null, grupoId: grupo.id, canalId: grupo.canalId ?? "chn_wpp" });
    await montarPagina();
    await paginaPronta();

    fireEvent.click(screen.getByRole("button", { name: "Resolver" }));
    await waitFor(() => expect(screen.getByText("Conversa resolvida.")).toBeTruthy());
    expect(gravacoes()).toEqual([{ caminho: `/conversas/${CONVERSA_ID}/resolver`, metodo: "POST", corpo: undefined }]);
  });

  it("(7) 404 e Conversa 1:1 do modelo antigo mostra 'Conversa não encontrada.' (sem ponte de id)", async () => {
    // O seed não cria mais Conversa 1:1 (15-31): a do modelo antigo que o caso usa é posta aqui.
    const antiga = {
      id: "cnv_5",
      workspaceId: estado.workspace.id,
      createdBy: { kind: "system", id: "sistema" },
      createdAt: "2026-10-01T09:00:00.000Z",
      lifecycle: "ativo",
      channelId: "chn_wpp",
      contactId: "cnt_5",
      state: "aberta",
      title: "Conversa do modelo antigo",
      titleEdited: false,
      drafts: [],
      starredBy: [],
      tagIds: [],
      fieldValues: [],
      participants: [],
      messages: [],
      reopenCount: 0,
    } as unknown as ConversaDeGrupo;
    estado.conversations.push(antiga);
    await montarPagina(antiga.id);
    await waitFor(() => expect(screen.getAllByText("Conversa não encontrada.").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("fio")).toBeNull();
  });

  it("(8) 404 e id que não existe em lugar nenhum mostra 'Conversa não encontrada.'", async () => {
    await montarPagina("cnv_que_nao_existe");
    await waitFor(() => expect(screen.getAllByText("Conversa não encontrada.").length).toBeGreaterThan(0));
  });
});

function vinculo(id: string, empresaNome: string, sobre: Partial<VinculoDoContato> = {}): VinculoDoContato {
  return { id, empresaId: `emp_${id}`, empresaNome, cargo: null, admin: false, inicio: null, fim: null, ...sobre };
}

describe("a Empresa do cartão do Contato (D-15-05, mesma regra do 15-05)", () => {
  it("(9) é o vínculo vigente admin mais antigo; sem admin, o vigente mais antigo; encerrado nunca", () => {
    const vinculos = [
      vinculo("v1", "Beta", { inicio: "2020-01-01" }),
      vinculo("v2", "Alfa", { admin: true, inicio: "2021-01-01" }),
      vinculo("v3", "Gama", { admin: true, inicio: "2019-01-01" }),
      vinculo("v4", "Antiga", { admin: true, inicio: "2010-01-01", fim: "2015-01-01" }),
    ];
    expect(empresaDoContato(vinculos)?.empresaNome).toBe("Gama");
    expect(empresaDoContato(vinculos.filter((v) => !v.admin))?.empresaNome).toBe("Beta");
    expect(empresaDoContato([vinculo("v4", "Antiga", { fim: "2015-01-01" })])).toBeUndefined();
    expect(empresaDoContato([])).toBeUndefined();
  });
});

describe("a coluna do Contato da Caixa — modelo novo (3.4.4 item 3, UCR-06)", () => {
  it("(10) mostra nome, Identificador, Empresa, Proprietário e qualificação do Contato novo, sem temperatura", async () => {
    contatoAtual = {
      qualificacao: "cat_qual_qualificado",
      vinculos: [vinculo("v1", "Beta", { inicio: "2020-01-01" }), vinculo("v3", "Gama", { admin: true, inicio: "2019-01-01" })],
    };
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary");
    await waitFor(() => expect(within(coluna).getByText("Gama")).toBeTruthy());
    expect(within(coluna).queryByText("Beta")).toBeNull();
    expect(within(coluna).getAllByText("Ana Souza").length).toBeGreaterThan(0);
    expect(within(coluna).getByText("5511999990000")).toBeTruthy();
    expect(within(coluna).getByText(estado.members.find((m) => m.id === "mem_julia")!.displayName)).toBeTruthy();
    await waitFor(() => expect(within(coluna).getByRole("combobox", { name: "Qualificação" }).textContent).toContain("Qualificado"));
    expect(within(coluna).queryByText(/Temperatura/)).toBeNull();
    // A coluna não lê o Contato antigo: o seed tem um Contato com este nome, mas não este id.
    expect(within(coluna).getByRole("link", { name: /Abrir ficha/ }).getAttribute("href")).toBe(`/crm/contatos/${CONTATO_ID}`);
  });

  it("(11) trocar a qualificação chama PATCH /contatos/:id com { qualificacao } e a recusa da api aparece na coluna", async () => {
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary");
    await waitFor(() => expect(within(coluna).getByRole("combobox", { name: "Qualificação" })).toBeTruthy());
    fireEvent.click(within(coluna).getByRole("combobox", { name: "Qualificação" }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Cliente") as HTMLElement);
    await waitFor(() => expect(gravacoes()).toEqual([{ caminho: `/contatos/${CONTATO_ID}`, metodo: "PATCH", corpo: { qualificacao: "cat_qual_cli" } }]));
    await waitFor(() => expect(within(coluna).getByRole("combobox", { name: "Qualificação" }).textContent).toContain("Cliente"));
    expect(transporte.gravar).not.toHaveBeenCalled();

    editarContatoNaApi = () => resposta(403, { ok: false, error: "Só um Membro ativo altera o CRM." });
    fireEvent.click(within(coluna).getByRole("combobox", { name: "Qualificação" }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Lead") as HTMLElement);
    await waitFor(() => expect(within(coluna).getByRole("alert").textContent).toContain("Só um Membro ativo altera o CRM."));
    // O valor que ficou é o do servidor, não o que a pessoa tentou.
    expect(within(coluna).getByRole("combobox", { name: "Qualificação" }).textContent).toContain("Cliente");
  });

  it("(12) 'Tarefas' do Contato lista as Tarefas conversacionais com Vínculo para o id do Contato novo", async () => {
    const tarefa = estado.tasks.find((t) => t.lifecycle === "ativo" && listaConversacional(estado, t.listId))!;
    estado.links.push({
      id: "lnk_teste_24",
      fromType: "task",
      fromId: tarefa.id,
      toType: "contact",
      toId: CONTATO_ID,
      createdBy: { kind: "member", id: "mem_thiago" },
      createdAt: "2026-10-29T09:00:00.000Z",
    } as DataState["links"][number]);
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary");
    expect(within(coluna).getByText(tarefa.title)).toBeTruthy();
    expect(within(coluna).getByRole("button", { name: "Criar Tarefa" })).toBeTruthy();
  });

  it("(13) Conversa na lixeira deixa a qualificação só leitura", async () => {
    conversaDaApi = conversaDeTeste({ estado: "na_lixeira", naLixeiraEm: "2026-10-03T10:00:00.000Z", situacao: "resolvida" });
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary");
    await waitFor(() => expect(within(coluna).getByRole("combobox", { name: "Qualificação" })).toBeTruthy());
    const seletor = within(coluna).getByRole("combobox", { name: "Qualificação" });
    expect(seletor.hasAttribute("disabled") || seletor.getAttribute("aria-disabled") === "true").toBe(true);
  });
});

describe("mover a Conversa para outro Contato (3.2.5)", () => {
  async function abrirMover() {
    // WP3: "Mover…", com "Para outro Contato" embaixo (o rótulo longo quebrava o menu em duas linhas, crm-31).
    escolherNoMenu(/^Mover…/);
    return screen.findByRole("dialog", { name: "Mover Conversa para outro Contato" });
  }

  async function buscarEEscolher(dialogo: HTMLElement, busca: string, nome: string) {
    fireEvent.change(within(dialogo).getByRole("combobox", { name: "Contato de destino" }), { target: { value: busca } });
    const opcao = await within(dialogo).findByRole("option", { name: new RegExp(nome) });
    fireEvent.click(opcao);
  }

  it("(14) a busca lista os Contatos de GET /contatos?q= sem o atual; confirmar chama POST /conversas/:id/mover", async () => {
    await montarPagina();
    await paginaPronta();
    const dialogo = await abrirMover();
    expect(within(dialogo).getByText("Mover Conversa para outro Contato")).toBeTruthy();
    fireEvent.change(within(dialogo).getByRole("combobox", { name: "Contato de destino" }), { target: { value: "Ana" } });
    await within(dialogo).findByRole("option", { name: /Ana Lima/ });
    expect(within(dialogo).queryByRole("option", { name: /Ana Souza/ })).toBeNull();
    const busca = fetchMock.mock.calls.map((c) => new URL(String(c[0]))).find((u) => u.pathname === "/contatos" && u.searchParams.get("q") === "Ana");
    expect(busca).toBeTruthy();

    fireEvent.click(within(dialogo).getByRole("option", { name: /Ana Lima/ }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(screen.getByText("Conversa movida para Ana Lima.")).toBeTruthy());
    expect(gravacoes()).toEqual([{ caminho: `/conversas/${CONVERSA_ID}/mover`, metodo: "POST", corpo: { contatoId: "ctt_lima" } }]);
    // O diálogo fecha e a Conversa passa a ser do destino.
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Mover Conversa para outro Contato" })).toBeNull());
    expect(transporte.gravar).not.toHaveBeenCalled();
  });

  it("(15) a recusa da api (destino mesclado) aparece no diálogo e nada é gravado de outro jeito", async () => {
    moverNaApi = () => resposta(409, { ok: false, error: "Escolha um Contato ativo.", codigo: "MOVER_INVALIDO", campo: "contatoId" });
    await montarPagina();
    await paginaPronta();
    const dialogo = await abrirMover();
    await buscarEEscolher(dialogo, "Ana", "Ana Lima");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(within(dialogo).getByRole("alert").textContent).toContain("Escolha um Contato ativo."));
    expect(screen.queryByText(/Conversa movida/)).toBeNull();
    expect(transporte.gravar).not.toHaveBeenCalled();
  });

  it("(16) Conversa já aberta no destino: o diálogo nomeia a que colide e só repete com 'resolver no mesmo ato'", async () => {
    moverNaApi = (corpo) =>
      corpo.resolverExistente === true
        ? resposta(200, { ok: true, dados: conversaDaApi })
        : resposta(409, {
            ok: false,
            error: "Este Contato já tem uma Conversa aberta neste Canal.",
            codigo: "CONVERSA_JA_ABERTA",
            bloqueios: { conversas: { total: 1, itens: [{ id: "cnv_lima", titulo: "Ana Lima no WhatsApp" }] } },
          });
    await montarPagina();
    await paginaPronta();
    const dialogo = await abrirMover();
    await buscarEEscolher(dialogo, "Ana", "Ana Lima");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(within(dialogo).getAllByText("Ana Lima no WhatsApp")).toHaveLength(2));
    // O Canal é nomeado na descrição do diálogo e no aviso da colisão.
    expect(within(dialogo).getAllByText(/Comercial SP/).length).toBeGreaterThanOrEqual(2);
    // Sem marcar, Mover fica desligado: a saída é uma escolha explícita.
    const mover = within(dialogo).getByRole("button", { name: "Mover" });
    expect(mover.hasAttribute("disabled") || mover.getAttribute("aria-disabled") === "true").toBe(true);
    fireEvent.click(within(dialogo).getByRole("checkbox"));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mover" }));
    await waitFor(() => expect(screen.getByText(/A Conversa que colidia foi resolvida\./)).toBeTruthy());
    expect(gravacoes().map((g) => g.corpo)).toEqual([{ contatoId: "ctt_lima" }, { contatoId: "ctt_lima", resolverExistente: true }]);
  });
});

describe("WP3 — o cabeçalho da Conversa, o ⋯ e a linha de detalhes", () => {
  it("(17) o ⋯ 'Ações da Conversa' traz Criar Negócio…, Criar Tarefa…, Mover… e, depois do separador, Enviar à lixeira em vermelho", async () => {
    await montarPagina();
    await paginaPronta();
    fireEvent.click(screen.getByRole("button", { name: "Ações da Conversa" }));
    const menu = screen.getByRole("menu", { name: "Ações da Conversa" });
    const itens = within(menu).getAllByRole("menuitem");
    // Terceira passada · P3-3 (U-107): Resolver saiu do ⋯ para o cabeçalho.
    expect(itens.map((item) => item.querySelector("span > span")?.textContent)).toEqual([
      "Criar Negócio…",
      "Criar Tarefa…",
      "Criar Tarefa avulsa…",
      "Mover…",
      "Enviar à lixeira",
    ]);
    // As duas Tarefas dizem qual é qual; o Mover diz para onde; o separador vem antes da destrutiva, que é a última e fica
    // desligada com o motivo.
    expect(itens[1]?.textContent).toContain("Com o Contato e o Canal");
    expect(itens[2]?.textContent).toContain("Numa Lista operacional");
    expect(itens[3]?.textContent).toContain("Para outro Contato");
    const separadores = within(menu).getAllByRole("separator");
    expect(separadores).toHaveLength(1);
    expect(separadores[0]?.nextElementSibling?.textContent).toContain("Enviar à lixeira");
    expect(itens[4]?.getAttribute("data-destrutivo")).toBe("true");
    expect(itens[4]?.getAttribute("aria-disabled")).toBe("true");
    expect(itens[4]?.textContent).toContain("Só uma Conversa resolvida pode ir para a lixeira.");
    // U-107: o ⋯ tem a largura do Ordenar da lista (era 192 px, e o motivo da lixeira quebrava em várias linhas).
    expect(menu.className).toContain("min-w-60");
  });

  it("(17b) Terceira passada · P3-3 (U-107): Resolver é a secundária do cabeçalho, entre Dados do Contato e o ⋯; na lixeira, desligado dizendo por quê", async () => {
    await montarPagina();
    await paginaPronta();
    const atribuido = screen.getByRole("combobox", { name: "Atribuído" });
    const dados = screen.getByRole("button", { name: "Dados do Contato" });
    const resolver = screen.getByRole("button", { name: "Resolver" });
    const menu = screen.getByRole("button", { name: "Ações da Conversa" });
    const antes = (a: HTMLElement, b: HTMLElement) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(antes(atribuido, dados) && antes(dados, resolver) && antes(resolver, menu)).toBe(true);
    expect(resolver.closest("header")).not.toBeNull();
    // Secundária, não primária: o sólido da tela é o Enviar do compositor.
    expect(resolver.className).toContain("btn-fantasma");
    expect(resolver.className).not.toContain("btn-solido");
    cleanup();

    conversaDaApi = conversaDeTeste({ estado: "na_lixeira", situacao: "resolvida", resolvidaEm: "2026-10-02T10:00:00.000Z" });
    await montarPagina();
    await paginaPronta();
    const reabrir = screen.getByRole("button", { name: "Reabrir" });
    expect(reabrir.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(reabrir.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Esta Conversa está na lixeira.");
    fireEvent.click(reabrir);
    expect(gravacoes()).toEqual([]);
  });

  it("(17c) Terceira passada · P3-3 (U-107): resolver pelo teclado deixa o foco no botão, que passa a dizer Reabrir (o mesmo botão)", async () => {
    await montarPagina();
    await paginaPronta();
    const resolver = screen.getByRole("button", { name: "Resolver" });
    act(() => resolver.focus());
    fireEvent.click(resolver);
    await waitFor(() => expect(screen.getByRole("button", { name: "Reabrir" })).toBeTruthy());
    // A leitura nova trocou o rótulo no mesmo botão: o foco não caiu no <body>.
    expect(screen.getByRole("button", { name: "Reabrir" })).toBe(resolver);
    expect(document.activeElement).toBe(resolver);
  });

  it("(18) o cabeçalho tem a barra de 44 px: o rosto pequeno, o atalho Dados do Contato como alternador e a situação só fora de 'aberta'", async () => {
    conversaDaApi = conversaDeTeste({ situacao: "pendente" });
    await montarPagina();
    await paginaPronta();
    // O rosto do cabeçalho é o pequeno (o grande, de 64 px, levava a barra a 65 px, crm-30).
    await waitFor(() => expect(screen.getAllByText("AS").length).toBeGreaterThan(0));
    const rosto = screen.getAllByTitle("Ana Souza").find((r) => r.closest("header"));
    expect(rosto?.className).toContain("size-7");
    expect(within(screen.getByRole("banner")).getByText("pendente")).toBeTruthy();
    const dados = screen.getByRole("button", { name: "Dados do Contato" });
    expect(dados.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(dados);
    expect(dados.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("complementary", { name: "Dados do Contato" })).toBeTruthy();
  });

  it("(19) a linha de detalhes diz 'Sem Negócio aberto · Criar Negócio'; com Negócio, o título (com link) e o valor, numa linha só", async () => {
    await montarPagina();
    await paginaPronta();
    const linha = await waitFor(() => {
      const achada = document.querySelector("[data-detalhes-da-conversa]") as HTMLElement | null;
      expect(achada?.textContent).toContain("Sem Negócio aberto");
      return achada as HTMLElement;
    });
    expect(within(linha).getByRole("button", { name: "Criar Negócio" })).toBeTruthy();
    // Ninguém sai da Conversa para criar: o atalho não é mais um link para /crm/negocios.
    expect(within(linha).queryByRole("link")).toBeNull();

    cleanup();
    negociosDoContato = [
      {
        id: "neg_1",
        titulo: "Matrícula 2027",
        valor: "1500.00",
        moeda: "BRL",
        probabilidadeEfetiva: 50,
        situacao: "aberto",
        estado: "ativo",
        funilId: "f1",
        etapaId: "e1",
        empresa: null,
        contato: { id: CONTATO_ID, nome: "Ana Souza" },
        proprietarioId: "mem_julia",
        dataPrevistaFechamento: null,
        encerradoEm: null,
        atualizadoEm: "2026-10-01T10:00:00.000Z",
      },
    ];
    await montarPagina();
    await paginaPronta();
    const comNegocio = await waitFor(() => {
      const achada = document.querySelector("[data-detalhes-da-conversa]") as HTMLElement | null;
      expect(achada?.textContent).toContain("Matrícula 2027");
      return achada as HTMLElement;
    });
    expect(within(comNegocio).getByRole("link", { name: "Matrícula 2027" }).getAttribute("href")).toBe("/crm/negocios/neg_1");
    expect(comNegocio.textContent).toMatch(/R\$\s?1\.500,00/);
    // Produto, Proprietário e Origem moram na ficha do Negócio, não no cabeçalho.
    expect(screen.queryByText("Proprietário")).toBeNull();
    expect(screen.queryByText("Origem")).toBeNull();
  });

  it("(20) Criar Negócio abre o diálogo AQUI, com o Contato preenchido; ao criar, o aviso leva ao Negócio e a página fica na Conversa", async () => {
    await montarPagina();
    await paginaPronta();
    // O diálogo guarda o dono ao montar: ele só liga quando o Contato chegou da api.
    await contatoLido();
    escolherNoMenu("Criar Negócio…");
    const dialogo = await screen.findByRole("dialog", { name: "Novo Negócio" });
    expect(within(dialogo).getByText("Novo Negócio")).toBeTruthy();
    // O dono é o Contato da Conversa, já escolhido.
    expect(within(dialogo).getByRole("group", { name: "Buscar Contato" }).textContent).toContain("Ana Souza");
    fireEvent.change(within(dialogo).getByLabelText(/^Título/), { target: { value: "Matrícula da Ana" } });
    await waitFor(() => expect(within(dialogo).getByRole("button", { name: "Criar Negócio" }).getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Criar Negócio" }));

    await waitFor(() => expect(screen.getByText("Negócio “Matrícula da Ana” criado com Ana Souza.")).toBeTruthy());
    expect(gravacoes()).toEqual([
      { caminho: "/negocios", metodo: "POST", corpo: { titulo: "Matrícula da Ana", contatoId: CONTATO_ID, funilId: "f1", etapaId: "e1" } },
    ]);
    expect(screen.getByRole("link", { name: "Abrir Negócio" }).getAttribute("href")).toBe("/crm/negocios/neg_9");
    // O foco vai ao "Abrir Negócio": o "Criar Negócio" que abriu o diálogo some quando a linha passa a mostrar o Negócio.
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("link", { name: "Abrir Negócio" })));
    // Nada mudou de rota: a pessoa continua na Conversa.
    expect(irPara).not.toHaveBeenCalled();
    expect(trocarRota).not.toHaveBeenCalled();
    expect(screen.getByTestId("fio").getAttribute("data-conversa")).toBe(CONVERSA_ID);
  });

  it("(21) trocar para um Canal em que o Contato já conversa NAVEGA até aquela Conversa, levando o recorte da lista", async () => {
    navegacao.busca = "aba=todos&escopo=minhas";
    conversasDoContato = [
      { id: CONVERSA_ID, canalId: "chn_wpp", situacao: "aberta", estado: "ativo" },
      { id: "cnv_ig_velha", canalId: "chn_ig", situacao: "resolvida", estado: "ativo" },
      { id: "cnv_ig", canalId: "chn_ig", situacao: "aberta", estado: "ativo" },
    ];
    await montarPagina();
    await paginaPronta();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/conversas")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "fio: trocar para o Instagram" }));
    // A aberta do par ganha da resolvida; a URL, o cabeçalho e o ⋯ vão com ela.
    await waitFor(() => expect(irPara).toHaveBeenCalledWith("/crm/caixa-de-entrada/cnv_ig?aba=todos&escopo=minhas"));
    expect(screen.getByTestId("fio").getAttribute("data-canal-selecionado")).toBe("chn_wpp");
    expect(gravacoes()).toEqual([]);
  });

  it("(22) num Canal sem Conversa a página fica e entrega o Canal ao fio (que pede a primeira Mensagem); a Conversa que nasce leva a URL junto", async () => {
    await montarPagina();
    await paginaPronta();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/conversas")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "fio: trocar para o e-mail" }));
    await waitFor(() => expect(screen.getByTestId("fio").getAttribute("data-canal-selecionado")).toBe("chn_mail"));
    expect(irPara).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "fio: abriu uma Conversa" }));
    expect(irPara).toHaveBeenCalledWith("/crm/caixa-de-entrada/cnv_nova");

    // A página da Conversa nova lê o aviso UMA vez: o fio dela nasce dizendo o que aconteceu e acendendo a Mensagem.
    cleanup();
    conversaDaApi = conversaDeTeste({ id: "cnv_nova", canalId: "chn_mail" });
    await montarPagina("cnv_nova");
    await paginaPronta();
    expect(screen.getByTestId("fio").getAttribute("data-aviso-ao-abrir")).toBe("Conversa aberta e Mensagem enviada.|msg_nova");
    cleanup();
    await montarPagina("cnv_nova");
    await paginaPronta();
    expect(screen.getByTestId("fio").getAttribute("data-aviso-ao-abrir")).toBe("");
  });

  it("(22b) o Canal em que o fio já está não navega nem troca nada: só põe o foco no campo de escrever (a ação rápida que 'não fazia nada')", async () => {
    // Mesmo com outra Conversa aberta no mesmo Canal, voltar ao Canal atual não leva a ela.
    canaisDaApi = [canalDoCrm("chn_wpp", "Comercial SP")];
    conversasDoContato = [
      { id: "cnv_outra_wpp", canalId: "chn_wpp", situacao: "aberta", estado: "ativo" },
      { id: CONVERSA_ID, canalId: "chn_wpp", situacao: "resolvida", estado: "ativo" },
    ];
    await montarPagina();
    await paginaPronta();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/conversas")).toBe(true));
    // A aba do Canal atual (o fio) não pede foco: é a aba que fica com ele.
    fireEvent.click(screen.getByRole("button", { name: "fio: trocar para o WhatsApp" }));
    expect(screen.getByTestId("fio").getAttribute("data-pedido-de-foco")).toBe("0");
    expect(irPara).not.toHaveBeenCalled();
    // A ação rápida do painel no Canal atual pede ao fio o foco no campo de escrever.
    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary", { name: "Dados do Contato" });
    await waitFor(() => expect(within(coluna).getByRole("button", { name: "WhatsApp" })).toBeTruthy());
    fireEvent.click(within(coluna).getByRole("button", { name: "WhatsApp" }));
    await waitFor(() => expect(screen.getByTestId("fio").getAttribute("data-pedido-de-foco")).toBe("1"));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "fio: campo de escrever" }));
    expect(irPara).not.toHaveBeenCalled();
    expect(screen.getByTestId("fio").getAttribute("data-canal-selecionado")).toBe("chn_wpp");
  });

  it("(23) a Nova Tarefa do fio e o 'Criar Tarefa…' do ⋯ abrem o MESMO diálogo, com o Contato e o Canal da Conversa (crm-55)", async () => {
    await montarPagina();
    await paginaPronta();
    fireEvent.click(screen.getByRole("button", { name: "fio: Nova Tarefa" }));
    const dialogo = await screen.findByRole("dialog", { name: "Nova Tarefa" });
    expect(within(dialogo).getByText("Nova Tarefa")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Nova Tarefa" })).toBeNull());

    escolherNoMenu(/^Criar Tarefa…/);
    expect(within(await screen.findByRole("dialog", { name: "Nova Tarefa" })).getByText("Nova Tarefa")).toBeTruthy();
  });

  it("(24) o painel do Contato não tem mais as Capacidades do Canal, a ação rápida 'Nota' nem 'Participantes 1'; a Fila sem valor é 'Sem Fila'", async () => {
    conversaDaApi = conversaDeTeste({
      participantes: [
        { id: "p1", sujeito: { tipo: "contato", id: CONTATO_ID }, papel: "contato", principal: true, entrouEm: "2026-10-01T10:00:00.000Z", saiuEm: null },
      ],
    });
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary", { name: "Dados do Contato" });
    await waitFor(() => expect(within(coluna).getByRole("link", { name: /Abrir ficha/ })).toBeTruthy());
    expect(within(coluna).queryByText("Capacidades do Canal")).toBeNull();
    expect(within(coluna).queryByText("Identidade anônima")).toBeNull();
    expect(within(coluna).queryByRole("link", { name: /^Nota$/ })).toBeNull();
    expect(within(coluna).queryByText("Participantes")).toBeNull();
    expect(within(coluna).queryByText(/Ser Atribuído não concede/)).toBeNull();
    expect(within(coluna).getByText("Sem Fila")).toBeTruthy();
    // O Atribuído e a Situação saíram do painel: o Atribuído está no cabeçalho, a situação no selo.
    expect(within(coluna).queryByRole("combobox", { name: "Atribuído" })).toBeNull();
    expect(within(coluna).queryByText("Situação")).toBeNull();
  });
});

describe("WP3 (revisão) — a página e o fio concordam, e o que se faz dá retorno", () => {
  it("(25) voltar ao Canal da Conversa depois de um desvio por um Canal sem Conversa nunca navega, mesmo com outra aberta no mesmo Canal", async () => {
    // A da URL (cnv_1) está resolvida; a do mesmo Contato no mesmo WhatsApp (cnv_b), aberta: a conta do par preferiria a B.
    conversaDaApi = conversaDeTeste({ situacao: "resolvida", resolvidaEm: "2026-10-02T10:00:00.000Z" });
    conversasDoContato = [
      { id: "cnv_b", canalId: "chn_wpp", situacao: "aberta", estado: "ativo" },
      { id: CONVERSA_ID, canalId: "chn_wpp", situacao: "resolvida", estado: "ativo" },
    ];
    await montarPagina();
    await paginaPronta();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/conversas")).toBe(true));
    await assentar();
    fireEvent.click(screen.getByRole("button", { name: "fio: trocar para o e-mail" }));
    await waitFor(() => expect(screen.getByTestId("fio").getAttribute("data-canal-selecionado")).toBe("chn_mail"));
    fireEvent.click(screen.getByRole("button", { name: "fio: trocar para o WhatsApp" }));
    await waitFor(() => expect(screen.getByTestId("fio").getAttribute("data-canal-selecionado")).toBe("chn_wpp"));
    expect(irPara).not.toHaveBeenCalled();
    // O fio segue a Conversa da URL, e a página também: os dois mostram a A.
    expect(screen.getByTestId("fio").getAttribute("data-conversa")).toBe(CONVERSA_ID);
  });

  it("(26) na lixeira, a Tarefa da Conversa fica desligada com o MESMO motivo nos três gatilhos do mesmo diálogo (o ⋯, o fio e o painel)", async () => {
    conversaDaApi = conversaDeTeste({ estado: "na_lixeira", naLixeiraEm: "2026-10-03T10:00:00.000Z", situacao: "resolvida" });
    await montarPagina();
    await paginaPronta();
    fireEvent.click(screen.getByRole("button", { name: "Ações da Conversa" }));
    const item = screen.getByRole("menuitem", { name: /^Criar Tarefa…/ });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.textContent).toContain("Esta Conversa está na lixeira.");
    fireEvent.click(screen.getByRole("button", { name: "Ações da Conversa" }));
    expect(screen.getByTestId("fio").getAttribute("data-motivo-sem-tarefa")).toBe("Esta Conversa está na lixeira.");

    await abrirDadosDoContato();
    const coluna = await screen.findByRole("complementary", { name: "Dados do Contato" });
    const doPainel = within(coluna).getByRole("button", { name: "Criar Tarefa" });
    expect(doPainel.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(doPainel.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Esta Conversa está na lixeira.");
    fireEvent.click(doPainel);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("(27) 'Criar Tarefa avulsa…' abre a Nova Tarefa de Lista operacional (sem as conversacionais), e a Tarefa nasce com quem cria", async () => {
    const operacional = estado.lists.find(
      (l) => l.lifecycle === "ativo" && l.modeloDeTarefa !== "conversacional" && memberReachesContainer(estado, "mem_thiago", "list", l.id),
    );
    const conversacional = estado.lists.find((l) => l.lifecycle === "ativo" && l.modeloDeTarefa === "conversacional");
    expect(operacional).toBeTruthy();
    expect(conversacional).toBeTruthy();
    await montarPagina();
    await paginaPronta();
    escolherNoMenu(/^Criar Tarefa avulsa…/);
    const dialogo = await screen.findByRole("dialog", { name: "Nova Tarefa avulsa" });
    expect(within(dialogo).getByText("Nova Tarefa avulsa")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("combobox", { name: /^Lista/ }));
    const rotulos = screen.getAllByRole("option").map((o) => o.querySelector(".texto-truncado")?.textContent);
    expect(rotulos).toContain(operacional?.name);
    expect(rotulos).not.toContain(conversacional?.name);
    fireEvent.click(screen.getAllByRole("option").find((o) => o.querySelector(".texto-truncado")?.textContent === operacional?.name) as HTMLElement);
    fireEvent.change(within(dialogo).getByLabelText(/^Título/), { target: { value: "Conferir o contrato" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Criar" }));
    await waitFor(() => expect(screen.getByText("Tarefa “Conferir o contrato” criada e atribuída a você.")).toBeTruthy());
    // Pela operação de sempre (o transporte do store), nunca pela rota da Tarefa conversacional.
    expect(transporte.gravar).toHaveBeenCalled();
    expect(gravacoes().some((g) => g.caminho.startsWith("/tarefas-conversacionais"))).toBe(false);
  });

  it("(28) a lista mora no layout da Caixa: a página não a desenha, e trocar de Conversa não a remonta", async () => {
    const sessao = { memberId: "mem_thiago" };
    const inicial = { data: estado, revisao: 1, ordens: {} };
    const swr = { provider: () => new Map(), dedupingInterval: 0 };
    const arvore = (id: string) => (
      <SWRConfig value={swr}>
        <StoreProvider sessao={sessao} estadoInicial={inicial} transporte={transporte}>
          <LayoutDaCaixaDeEntrada>
            <Suspense fallback="carregando">
              <ConversaPage key={id} params={Promise.resolve({ conversa: id })} />
            </Suspense>
          </LayoutDaCaixaDeEntrada>
        </StoreProvider>
      </SWRConfig>
    );
    let montada: ReturnType<typeof render> | undefined;
    await act(async () => {
      montada = render(arvore(CONVERSA_ID));
    });
    await paginaPronta();
    const lista = screen.getByTestId("caixa");
    expect(screen.getAllByTestId("caixa")).toHaveLength(1);

    await act(async () => {
      montada?.rerender(arvore("cnv_que_nao_existe"));
    });
    await waitFor(() => expect(screen.getAllByText("Conversa não encontrada.").length).toBeGreaterThan(0));
    // O mesmo nó: a rolagem, o "Mostrar mais" e a estrela em voo ficam.
    expect(screen.getByTestId("caixa")).toBe(lista);
    expect(screen.getAllByTestId("caixa")).toHaveLength(1);
  });

  it("(29) o Atribuído: o Agente leva a marca em ícone (a palavra só para o leitor de tela), e quem não é mais opção continua à vista, desligado", async () => {
    const agente = estado.agents.find((a) => a.lifecycle === "ativo");
    expect(agente).toBeTruthy();
    await montarPagina();
    await paginaPronta();
    fireEvent.click(screen.getByRole("combobox", { name: "Atribuído" }));
    const doAgente = screen.getAllByRole("option").find((o) => o.querySelector(".texto-truncado")?.textContent === agente?.name) as HTMLElement;
    expect(doAgente.textContent).toBe(`${agente?.name}, Agente`);
    expect(doAgente.querySelector(".sr-only")?.textContent).toBe(", Agente");
    expect(doAgente.querySelector("svg")).not.toBeNull();
    // A lista abre mais larga que o gatilho pequeno do cabeçalho (o token do WP3).
    expect(screen.getByRole("listbox").parentElement?.getAttribute("style") ?? "").toContain("--caixa-atribuido-lista-w");
    cleanup();

    // A Julia foi suspensa com a Conversa atribuída a ela: o gatilho diz quem atende, e a opção dela fica desligada.
    const julia = estado.members.find((m) => m.id === "mem_julia");
    Object.assign(julia as object, { state: "suspenso" });
    conversaDaApi = conversaDeTeste({ atribuido: { tipo: "membro", id: "mem_julia" } });
    await montarPagina();
    await paginaPronta();
    const gatilho = screen.getByRole("combobox", { name: "Atribuído" });
    expect(gatilho.textContent).toContain(julia?.displayName ?? "?");
    fireEvent.click(gatilho);
    const daJulia = screen.getAllByRole("option").find((o) => o.querySelector(".texto-truncado")?.textContent === julia?.displayName) as HTMLElement;
    expect(daJulia.getAttribute("aria-disabled")).toBe("true");
    expect(daJulia.textContent).toContain("suspenso");
    expect(daJulia.getAttribute("title")).toContain("não recebe Conversa nova");
  });

  it("(30) a linha de detalhes: o '·' depois da Empresa só existe quando algo vem depois, e a leitura dos Negócios que falha diz que estão indisponíveis", async () => {
    contatoAtual = { qualificacao: null, vinculos: [vinculo("v1", "Gama", { admin: true, inicio: "2019-01-01" })] };
    const padrao = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    // Enquanto os Negócios não chegam, a linha é só a Empresa: nada de "Gama ·" com o separador solto.
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      new URL(url).pathname === "/negocios" ? new Promise<Response>(() => undefined) : padrao(url, init),
    );
    await montarPagina();
    await paginaPronta();
    const linha = () => document.querySelector("[data-detalhes-da-conversa]") as HTMLElement;
    await waitFor(() => expect(linha().textContent).toContain("Gama"));
    expect(linha().textContent).not.toContain("·");
    cleanup();

    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      new URL(url).pathname === "/negocios" ? Promise.resolve(resposta(500, { ok: false, error: "fora do ar" })) : padrao(url, init),
    );
    await montarPagina();
    await paginaPronta();
    await waitFor(() => expect(linha().textContent).toContain("Negócios indisponíveis agora"));
    expect(linha().textContent).toBe("Gama·Negócios indisponíveis agora");
  });

  it("(31) sem o Contato lido, Criar Negócio fica desligado dizendo por quê: o diálogo guardaria o dono errado", async () => {
    const padrao = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation((url: string, init?: RequestInit) =>
      new URL(url).pathname === `/contatos/${CONTATO_ID}` ? Promise.resolve(resposta(500, { ok: false, error: "fora do ar" })) : padrao(url, init),
    );
    await montarPagina();
    await paginaPronta();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === `/contatos/${CONTATO_ID}`)).toBe(true));
    await assentar();
    fireEvent.click(screen.getByRole("button", { name: "Ações da Conversa" }));
    const item = screen.getByRole("menuitem", { name: /^Criar Negócio…/ });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.textContent).toContain("Não foi possível ler o Contato desta Conversa.");
    fireEvent.click(item);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("(32) o 'Conversas' do cabeçalho fecha os Dados do Contato: onde a lista recolheu, é ele que a traz de volta", async () => {
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    expect(screen.getByRole("complementary", { name: "Dados do Contato" }).hasAttribute("hidden")).toBe(false);
    const voltar = screen.getByRole("button", { name: "Conversas" });
    // Só aparece onde a lista recolhe (controles.css, pela mesma regra :has() do painel).
    expect(voltar.closest(".voltar-as-conversas")).not.toBeNull();
    fireEvent.click(voltar);
    // Escondido, o painel sai da árvore de acessibilidade (e perde o nome): achado pelo papel, com `hidden`.
    expect(screen.getByRole("complementary", { hidden: true }).hasAttribute("hidden")).toBe(true);
    expect(screen.getByRole("button", { name: "Dados do Contato" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("(33) os ícones dizem a ação: Dados do Contato é o rosto de Contato, não o de abrir painel", async () => {
    await montarPagina();
    await paginaPronta();
    const dados = screen.getByRole("button", { name: "Dados do Contato" });
    expect(dados.querySelector("svg")?.getAttribute("class") ?? "").toContain("lucide-contact-round");
  });
});

describe("Fechamento · Frente D2 (U-064): a redação da Conversa", () => {
  it("(D2-1) a Conversa de Grupo diz 'Ninguém atribuído' e 'Sem Fila' como a Conversa 1:1, e o milhar nas Reaberturas", async () => {
    // Sessão 6: a Conversa de Grupo vem da api, como a 1:1.
    const grupo = estado.grupos.find((g) => g.id === "grp_turma_02")!;
    conversaDaApi = conversaDeTeste({ contatoId: null, grupoId: grupo.id, canalId: grupo.canalId ?? "chn_wpp", filaId: null, atribuido: null, reaberturas: 1234 });
    await montarPagina();
    await paginaPronta();
    fireEvent.click(screen.getByRole("button", { name: "Dados do Grupo" }));
    expect(screen.getByRole("combobox", { name: "Atribuído" }).textContent).toContain("Ninguém atribuído");
    expect(screen.getByText("Sem Fila")).toBeTruthy();
    expect(screen.getByText("1.234×")).toBeTruthy();
    expect(screen.queryByText(/Sem Atribuído|sem Fila/)).toBeNull();
  });

  it("(D2-2) a linha de detalhes conta os outros Negócios abertos no plural certo: '+1 aberto', '+2 abertos'", async () => {
    const negocio = (id: string, titulo: string) => ({
      id,
      titulo,
      valor: null,
      moeda: "BRL",
      probabilidadeEfetiva: 50,
      situacao: "aberto" as const,
      estado: "ativo" as const,
      funilId: "f1",
      etapaId: "e1",
      empresa: null,
      contato: { id: CONTATO_ID, nome: "Ana Souza" },
      proprietarioId: "mem_julia",
      dataPrevistaFechamento: null,
      encerradoEm: null,
      atualizadoEm: "2026-10-01T10:00:00.000Z",
    });
    const linhaDeDetalhes = () =>
      waitFor(() => {
        const achada = document.querySelector("[data-detalhes-da-conversa]") as HTMLElement | null;
        expect(achada?.textContent).toContain("Primeiro");
        return achada as HTMLElement;
      });

    negociosDoContato = [negocio("neg_1", "Primeiro"), negocio("neg_2", "Segundo")];
    await montarPagina();
    await paginaPronta();
    expect((await linhaDeDetalhes()).textContent).toContain("+1 aberto");

    cleanup();
    negociosDoContato = [negocio("neg_1", "Primeiro"), negocio("neg_2", "Segundo"), negocio("neg_3", "Terceiro")];
    await montarPagina();
    await paginaPronta();
    const linha = await linhaDeDetalhes();
    expect(linha.textContent).toContain("+2 abertos");
    expect(linha.textContent).not.toMatch(/\(s\)/);
  });

  it("(D2-3) o Atribuído que o estado não conhece é 'Membro não encontrado' ou 'Agente não encontrado', desligado, sem detalhe e nunca 'indisponível'", async () => {
    conversaDaApi = conversaDeTeste({ atribuido: { tipo: "membro", id: "mem_que_nao_existe" } });
    await montarPagina();
    await paginaPronta();
    const gatilho = screen.getByRole("combobox", { name: "Atribuído" });
    expect(gatilho.textContent).toContain("Membro não encontrado");
    fireEvent.click(gatilho);
    const doMembro = screen.getAllByRole("option").find((o) => o.querySelector(".texto-truncado")?.textContent === "Membro não encontrado") as HTMLElement;
    expect(doMembro.getAttribute("aria-disabled")).toBe("true");
    expect(doMembro.getAttribute("title")).toBe("Membro não encontrado: não recebe Conversa nova. Esta continua com ele até outra atribuição.");
    // Sem o detalhe, que só repetiria o rótulo; "indisponível" é a Disponibilidade de atendimento (o glossário).
    expect(doMembro.textContent).toBe("Membro não encontrado");
    cleanup();

    conversaDaApi = conversaDeTeste({ atribuido: { tipo: "agente", id: "agt_que_nao_existe" } });
    await montarPagina();
    await paginaPronta();
    const doGatilho = screen.getByRole("combobox", { name: "Atribuído" });
    expect(doGatilho.textContent).toContain("Agente não encontrado");
    fireEvent.click(doGatilho);
    const doAgente = screen.getAllByRole("option").find((o) => o.querySelector(".texto-truncado")?.textContent === "Agente não encontrado") as HTMLElement;
    expect(doAgente.getAttribute("aria-disabled")).toBe("true");
    expect(doAgente.getAttribute("title")).toBe("Agente não encontrado: não recebe Conversa nova. Esta continua com ele até outra atribuição.");
    expect(doAgente.textContent).toBe("Agente não encontrado, Agente");
    expect(document.body.textContent).not.toContain("indisponível");
  });
});

/* ───────────── Terceira passada · P3-8 (U-236): as notas internas no painel da Conversa ───────────── */

describe("Terceira passada · P3-8 (U-236): o painel «Dados do Contato» mostra as notas internas da Conversa", () => {
  /** Uma Mensagem do fio, só com o que o painel lê (o resto do contrato tem teste próprio). */
  function mensagemDoFio(id: string, seq: number, direcao: "recebida" | "interna", conteudo: string) {
    const criadoEm = `2026-10-01T10:${String(seq).padStart(2, "0")}:00.000Z`;
    return {
      id,
      conversaId: CONVERSA_ID,
      canalId: "chn_wpp",
      seq,
      direcao,
      ator: direcao === "interna" ? { tipo: "member", id: "mem_thiago" } : { tipo: "integration", id: "chn_wpp" },
      conteudo,
      anexos: [],
      marcacaoExclusao: null,
      edicoesExternas: [],
      criadoEm,
      registradoEm: criadoEm,
    };
  }

  it("com uma nota no fio, o painel «Notas internas» a mostra; registrar outra (POST /mensagens) a põe no painel, sem recarregar", async () => {
    const fio = [mensagemDoFio("msg_1", 1, "recebida", "Bom dia, tudo certo?"), mensagemDoFio("msg_2", 2, "interna", "Cliente pediu desconto à vista.")];
    const original = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/mensagens" && (init.method ?? "GET") === "GET") {
        return resposta(200, { ok: true, itens: fio.filter((m) => m.conversaId === alvo.searchParams.get("conversaId")), total: fio.length });
      }
      if (alvo.pathname === "/mensagens" && init.method === "POST") {
        const corpo = JSON.parse(String(init.body)) as { conteudo: string };
        const nova = mensagemDoFio("msg_3", 3, "interna", corpo.conteudo);
        fio.push(nova);
        return resposta(201, { ok: true, dados: nova });
      }
      return original(url, init);
    });
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();

    const painel = within(screen.getByRole("complementary", { name: "Dados do Contato" }));
    const titulo = await painel.findByText("Notas internas");
    expect(painel.getByText("Cliente pediu desconto à vista.")).toBeTruthy();
    expect(painel.getByText(/^Thiago Nascimento · /)).toBeTruthy();
    // A nota é da Conversa: o painel mora depois do "Conversa" (Canal, Fila), não dentro da coluna do Contato.
    const conversa = painel.getByText("Conversa", { selector: "span" }).closest("section") as HTMLElement;
    const notas = titulo.closest("section") as HTMLElement;
    expect(conversa.compareDocumentPosition(notas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A mensagem do Contato não entra.
    expect(painel.queryByText("Bom dia, tudo certo?")).toBeNull();

    // Registrar uma nota como o compositor do fio faz: a mesma rota e a mesma invalidação de "/mensagens".
    const { enviarMensagem } = await import("@/dados/crm/mensagens");
    await act(async () => {
      await enviarMensagem({ conversaId: CONVERSA_ID, direcao: "interna", conteudo: "Retornar na sexta." });
    });
    expect(await painel.findByText("Retornar na sexta.")).toBeTruthy();
    expect(titulo.closest("button")?.textContent).toContain("2");
  });

  it("sem nota no fio, o painel não tem «Notas internas»", async () => {
    const original = fetchMock.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/mensagens") return resposta(200, { ok: true, itens: [mensagemDoFio("msg_1", 1, "recebida", "Oi")], total: 1 });
      return original(url, init);
    });
    await montarPagina();
    await paginaPronta();
    await abrirDadosDoContato();
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/mensagens")).toBe(true));
    await assentar();
    expect(within(screen.getByRole("complementary", { name: "Dados do Contato" })).queryByText("Notas internas")).toBeNull();
  });
});
