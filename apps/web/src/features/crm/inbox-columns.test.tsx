// @vitest-environment jsdom
/**
 * A lista de Conversas da Caixa de Entrada vem do CRM novo (`GET /conversas`,
 * `plataforma.conversas`): cada Conversa diz por qual CANAL entrou (D-16), a
 * janela de resposta só existe no provedor oficial (D-02), os escopos e as abas
 * viram filtros da api, a estrela grava por `PUT /conversas/:id/marcacao` e a
 * Conversa de Grupo — que segue no estado antigo (F14-D-05) — continua na lista.
 *
 * `StoreProvider` de verdade com o seed e o transporte em memória; a api é um
 * `fetch` roteado por URL e a sessão é falsa. Nenhuma rede.
 *
 * WP3 do pente fino: o cartão diz o Canal uma vez, a janela fechada é "janela
 * expirada" (com a regra explicada), a situação só aparece fora de "aberta", sem a
 * aba "Recentes" e sem as caixas de seleção (a linha diz "Mostrando N de M"),
 * Ordenar é um menu de verdade, os Filtros valem ao Aplicar e o vazio oferece
 * "Limpar filtros".
 */

import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig, useSWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import type { DataState } from "@n1/dominio/state";
import type { ConversaDeGrupo } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import { transporteEmMemoria } from "@/dados/transporte";
import CaixaDeEntradaPage from "@/app/(shell)/crm/caixa-de-entrada/page";
import LayoutDaCaixaDeEntrada from "@/app/(shell)/crm/caixa-de-entrada/layout";
import { useConversas, useMarcarComoLida } from "@/dados/crm/conversas";
import {
  abaDoEndereco,
  agruparPorContato,
  conferirEco,
  filtroDoEscopo,
  filtrosDaLinha,
  foraDaJanela,
  InboxColumns,
  MOTIVO_SEM_PRAZO,
} from "@/features/crm/inbox-columns";

const { navegacao, obterSessao, revalidador } = vi.hoisted(() => ({
  // `replace` é o do roteador: os testes leem o endereço que a tela pediu.
  // `ouvintes`: quem lê o endereço (useSearchParams) e re-renderiza quando o teste troca a aba (`irParaOEndereco`).
  navegacao: { busca: "", replace: (() => undefined) as (url: string, opcoes?: unknown) => void, ouvintes: new Set<() => void>() },
  obterSessao: vi.fn(),
  // O `mutate` do SWRConfig do teste: o global não alcança o cache isolado, este sim.
  revalidador: { revalidar: undefined as undefined | ((prefixo: string) => Promise<unknown>) },
}));

// `invalidarCrm` real usa o `mutate` global; aqui ele repassa o prefixo ao `mutate` do cache isolado do teste.
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async (prefixo: string) => revalidador.revalidar?.(prefixo)) };
});

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const assinar = (ouvinte: () => void) => {
    navegacao.ouvintes.add(ouvinte);
    return () => void navegacao.ouvintes.delete(ouvinte);
  };
  return {
    usePathname: () => "/crm/caixa-de-entrada",
    useRouter: () => ({ replace: (url: string, opcoes?: unknown) => navegacao.replace(url, opcoes), push: vi.fn() }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(assinar, () => navegacao.busca, () => navegacao.busca)),
  };
});

/** Troca o endereço como o roteador faria: quem lê `useSearchParams` re-renderiza com a aba e o recorte novos. */
function irParaOEndereco(busca: string) {
  act(() => {
    navegacao.busca = busca;
    for (const ouvinte of navegacao.ouvintes) ouvinte();
  });
}

let estado: DataState;

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

const horasAtras = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();

function canalDoCrm(extras: Partial<Canal> = {}): Canal {
  return {
    id: "k_comercial",
    nome: "Comercial",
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
    ...extras,
  };
}

function conversaDoCrm(id: string, extras: Partial<ConversaNaLista> = {}): ConversaNaLista {
  return {
    id,
    canalId: "k_comercial",
    contatoId: `c_${id}`,
    titulo: `Conversa ${id}`,
    tituloEditado: false,
    situacao: "aberta",
    estado: "ativo",
    naLixeiraEm: null,
    filaId: null,
    atribuido: { tipo: "membro", id: "mem_thiago" },
    adiadaAte: null,
    adiamentoMotivo: null,
    participantes: [],
    resolvidaEm: null,
    reabertaEm: null,
    reaberturas: 0,
    criadoPor: { tipo: "member", id: "mem_thiago" },
    criadoEm: "2026-10-01T10:00:00.000Z",
    atualizadoEm: horasAtras(1),
    contatoNome: `Contato ${id}`,
    estrela: false,
    naoLidas: 0,
    ultimaRecebidaEm: null,
    ...extras,
  };
}

/** Uma Conversa de Grupo do estado antigo (F14-D-05): não tem tabela, só `groupIdentifier`. */
function conversaDeGrupo(id: string, nome: string): ConversaDeGrupo {
  const modelo = estado.conversations[0] ?? buildSeed().conversations.find((c) => c.messages.length > 0);
  if (!modelo) throw new Error("o seed precisa de uma Conversa com Mensagem");
  const base = structuredClone(modelo);
  delete base.contactId;
  return {
    ...base,
    id,
    channelId: "k_comercial",
    lifecycle: "ativo",
    state: "aberta",
    title: nome,
    groupIdentifier: { externalId: `g_${id}`, name: nome },
    assignee: undefined,
    queueId: undefined,
    snooze: undefined,
    starredBy: [],
    drafts: [],
    messages: [],
  } as ConversaDeGrupo;
}

type Rota = (url: string, init?: RequestInit) => Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn>;
/** O `router.replace` da tela: o endereço que ela pediu. */
let trocarRota: ReturnType<typeof vi.fn>;
/** A rota padrão da api falsa; os testes que mudam uma resposta delegam o resto a ela. */
let rotaPadrao: Rota;
let conversasDaApi: ConversaNaLista[];
let canaisDaApi: Canal[];
/** O que o PUT da marcação responde; os testes trocam para segurar ou recusar. */
let gravarMarcacao: (id: string, corpo: { estrela?: boolean }) => Promise<Response>;

/** Aplica à lista falsa os mesmos filtros que a api aplica, para o teste ler o efeito, não só a URL. */
function filtrar(url: URL): ConversaNaLista[] {
  const p = url.searchParams;
  return conversasDaApi.filter(
    (c) =>
      (p.get("atribuidoId") === null || c.atribuido?.id === p.get("atribuidoId")) &&
      (p.get("canalId") === null || c.canalId === p.get("canalId")) &&
      (p.get("filaId") === null || c.filaId === p.get("filaId")) &&
      (p.get("situacao") === null || c.situacao === p.get("situacao")) &&
      (p.get("naoLidas") !== "true" || c.naoLidas > 0) &&
      (p.get("comEstrela") !== "true" || c.estrela),
  );
}

beforeEach(() => {
  navegacao.busca = "aba=todos";
  trocarRota = vi.fn();
  navegacao.replace = trocarRota as (url: string, opcoes?: unknown) => void;
  estado = buildSeed();
  // O estado antigo só tem o que o teste pôr (Grupo): a lista do seed não entra na conta.
  estado.conversations = [];
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  canaisDaApi = [canalDoCrm()];
  conversasDaApi = [];
  gravarMarcacao = async (id, corpo) => {
    const alvo = conversasDaApi.find((c) => c.id === id);
    if (alvo && corpo.estrela !== undefined) conversasDaApi = conversasDaApi.map((c) => (c.id === id ? { ...c, estrela: corpo.estrela! } : c));
    return resposta(200, { ok: true, dados: { estrela: corpo.estrela ?? false, lidaAte: null } });
  };
  rotaPadrao = async (url, init) => {
    const alvo = new URL(url);
    if (init?.method === "PUT" && /^\/conversas\/[^/]+\/marcacao$/.test(alvo.pathname)) {
      const id = alvo.pathname.split("/")[2]!;
      return gravarMarcacao(id, JSON.parse(String(init.body)) as { estrela?: boolean });
    }
    if (alvo.pathname === "/conversas") {
      const itens = filtrar(alvo);
      // `limite=1` é a consulta de contagem das abas: só o total interessa.
      return resposta(200, { ok: true, itens: itens.slice(0, Number(alvo.searchParams.get("limite") ?? 50)), total: itens.length });
    }
    if (alvo.pathname === "/canais") return resposta(200, { ok: true, itens: canaisDaApi, total: canaisDaApi.length });
    return resposta(404, { ok: false, error: "sem rota" });
  };
  fetchMock = vi.fn((url: string, init?: RequestInit) => rotaPadrao(url, init));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function chamadas(): URL[] {
  return fetchMock.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method !== "PUT").map((c) => new URL(String(c[0])));
}

/** As consultas de lista (não as de contagem, `limite=1`) que a tela fez. */
function listasPedidas(): URL[] {
  return chamadas().filter((u) => u.pathname === "/conversas" && u.searchParams.get("limite") !== "1");
}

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

/** `pagina`: a página sem Conversa aberta dentro do layout da Caixa (a lista vem dele). `junto`: algo no MESMO cache. */
function montar(pagina = false, junto?: ReactNode) {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <RegistrarRevalidacao />
      <StoreProvider
        sessao={{ memberId: "mem_thiago" }}
        estadoInicial={{ data: estado, revisao: 1, ordens: {} }}
        transporte={transporteEmMemoria()}
      >
        {junto}
        {pagina ? (
          <LayoutDaCaixaDeEntrada>
            <CaixaDeEntradaPage />
          </LayoutDaCaixaDeEntrada>
        ) : (
          <InboxColumns>{null}</InboxColumns>
        )}
      </StoreProvider>
    </SWRConfig>,
  );
}

/** O link do item da lista de uma Conversa — onde o Canal e os marcadores moram. */
function itemDe(conversaId: string): HTMLElement {
  const link = screen
    .getAllByRole("link")
    .find((a) => a.getAttribute("href")?.startsWith(`/crm/caixa-de-entrada/${conversaId}`));
  if (!link) throw new Error(`sem item para a Conversa ${conversaId}`);
  return link;
}

async function itemApareceu(conversaId: string): Promise<HTMLElement> {
  await waitFor(() => expect(itemDe(conversaId)).toBeTruthy());
  return itemDe(conversaId);
}

/*
  Pedido do dono (2026-12-04): a mesma pessoa que escreve por WhatsApp e por e-mail não pode virar dois cartões. O
  cartão é da pessoa; embaixo do nome, um ícone por Canal em que ela falou, cada um com o número de não lidas e na cor
  do Canal quando há Mensagem nova.
*/
describe("InboxColumns — um cartão por pessoa, um ícone por Canal", () => {
  beforeEach(() => {
    canaisDaApi = [
      canalDoCrm({ id: "k_comercial", nome: "Comercial" }),
      canalDoCrm({ id: "k_email", nome: "Atendimento", tipo: "email", provedor: "email-imap-smtp", identificadorExterno: "atendimento@example.com" }),
      canalDoCrm({ id: "k_insta", nome: "Loja", tipo: "instagram", provedor: "instagram-graph", identificadorExterno: "loja" }),
    ];
  });

  it("(M1) agruparPorContato junta por Contato na ordem da lista; sem Contato, cada Conversa fica sozinha", () => {
    const itens = [
      { id: "a", contatoId: "c1", naoLidas: 0, ultimaRecebidaEm: "2026-12-01T10:00:00.000Z" },
      { id: "g1", contatoId: null, naoLidas: 3, ultimaRecebidaEm: null },
      { id: "b", contatoId: "c1", naoLidas: 2, ultimaRecebidaEm: "2026-12-01T09:00:00.000Z" },
      { id: "c", contatoId: "c1", naoLidas: 1, ultimaRecebidaEm: "2026-12-01T11:00:00.000Z" },
      { id: "g2", contatoId: null, naoLidas: 0, ultimaRecebidaEm: null },
      { id: "d", contatoId: "c2", naoLidas: 0, ultimaRecebidaEm: null },
    ];
    const cartoes = agruparPorContato(itens);
    expect(cartoes.map((c) => c.conversas.map((x) => x.id))).toEqual([["a", "b", "c"], ["g1"], ["g2"], ["d"]]);
    // O cartão abre a Conversa que recebeu a não lida mais nova; sem não lida, a primeira da lista.
    expect(cartoes.map((c) => c.principal.id)).toEqual(["c", "g1", "g2", "d"]);
    expect(new Set(cartoes.map((c) => c.chave)).size).toBe(4);
  });

  it("(M2) a mesma pessoa no WhatsApp, no Instagram e no E-mail é UM cartão, com um ícone por Canal e o número de cada um", async () => {
    conversasDaApi = [
      conversaDoCrm("m_wpp", { canalId: "k_comercial", contatoId: "c_mariana", contatoNome: "Mariana", naoLidas: 2, ultimaRecebidaEm: horasAtras(3) }),
      conversaDoCrm("m_email", { canalId: "k_email", contatoId: "c_mariana", contatoNome: "Mariana", naoLidas: 1, ultimaRecebidaEm: horasAtras(1) }),
      conversaDoCrm("m_ig", { canalId: "k_insta", contatoId: "c_mariana", contatoNome: "Mariana", ultimaRecebidaEm: horasAtras(30) }),
      conversaDoCrm("outra", { canalId: "k_comercial" }),
    ];
    montar();
    // O cartão abre a Conversa da não lida mais recente (o E-mail); as outras duas da Mariana não têm cartão próprio.
    const cartao = await itemApareceu("m_email");
    expect(() => itemDe("m_wpp")).toThrow();
    expect(() => itemDe("m_ig")).toThrow();
    expect(within(cartao).getAllByText("Mariana")).toHaveLength(1);
    await itemApareceu("outra");
    // A linha de cima conta as Conversas e as pessoas: 4 Conversas viraram 2 cartões.
    expect(screen.getByText("4 Conversas de 2 pessoas")).toBeTruthy();

    const chips = Array.from(cartao.querySelectorAll<HTMLElement>("[data-canal-do-cartao]"));
    // Na ordem da plataforma: WhatsApp, Instagram, E-mail.
    expect(chips.map((c) => c.dataset.canalDoCartao)).toEqual(["whatsapp", "instagram", "email"]);
    const [wpp, ig, email] = chips as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(wpp).getByText("2")).toBeTruthy();
    expect(within(email).getByText("1")).toBeTruthy();
    expect(ig.textContent).not.toMatch(/\d/);
    // Acende na cor do Canal só com Mensagem nova; sem nada novo, o ícone fica no cinza do texto.
    expect(wpp.classList.contains("canal-do-cartao")).toBe(true);
    expect(wpp.style.getPropertyValue("--canal-cor")).toBe("var(--canal-whatsapp)");
    expect(wpp.querySelector(".canal-do-cartao-numero")?.textContent).toBe("2 não lidas");
    expect(ig.querySelector(".canal-do-cartao-numero")).toBeNull();
    expect(wpp.dataset.naoLidas).toBe("true");
    expect(ig.dataset.naoLidas).toBeUndefined();
    expect(wpp.querySelector("svg")?.getAttribute("style")).toContain("var(--canal-whatsapp)");
    expect(email.querySelector("svg")?.getAttribute("style")).toContain("var(--canal-email)");
    expect(ig.querySelector("svg")?.getAttribute("style") ?? "").not.toContain("--canal-instagram");
    // Com vários Canais o nome não vem escrito (não cabe): vai na dica e no texto do leitor de tela, com o número.
    expect(wpp.getAttribute("title")).toBe("Comercial · WhatsApp oficial");
    expect(wpp.textContent).toBe(" Comercial, WhatsApp oficial2 não lidas");
    expect(email.textContent).toContain("1 não lida");
    expect(email.textContent).not.toContain("não lidas");
  });

  it("(M3) o total de não lidas do cartão é a soma dos Canais: o nome fica em negrito e o cartão destacado", async () => {
    conversasDaApi = [
      conversaDoCrm("m_wpp", { canalId: "k_comercial", contatoId: "c_mariana", contatoNome: "Mariana", naoLidas: 2, ultimaRecebidaEm: horasAtras(3) }),
      conversaDoCrm("m_email", { canalId: "k_email", contatoId: "c_mariana", contatoNome: "Mariana", ultimaRecebidaEm: horasAtras(1) }),
    ];
    montar();
    // Sem não lida no E-mail, o cartão abre o WhatsApp, onde está a Mensagem nova.
    const cartao = await itemApareceu("m_wpp");
    expect(cartao.closest("li")?.getAttribute("data-destacado")).toBe("true");
    expect(within(cartao).getByText("Mariana").className).toContain("font-semibold");
  });
});

describe("InboxColumns — a lista por Canal", () => {
  beforeEach(() => {
    canaisDaApi = [canalDoCrm({ id: "k_comercial", nome: "Comercial" }), canalDoCrm({ id: "k_suporte", nome: "Suporte", provedor: "whatsapp-nao-oficial", conexaoSimulada: true })];
    // Recebida às 08h e uma resposta 30 h depois: passou da janela de 24 h do WhatsApp oficial.
    const recebida = horasAtras(30);
    conversasDaApi = [
      conversaDoCrm("cnv_comercial", { canalId: "k_comercial", ultimaRecebidaEm: recebida }),
      conversaDoCrm("cnv_suporte", { canalId: "k_suporte", ultimaRecebidaEm: recebida }),
    ];
  });

  it("(1) sem filtro, cada Conversa diz o nome do seu Canal UMA vez, com o provedor no title e para o leitor de tela", async () => {
    montar();
    expect(within(await itemApareceu("cnv_comercial")).getByText("Comercial")).toBeTruthy();
    expect(within(await itemApareceu("cnv_suporte")).getByText("Suporte")).toBeTruthy();
    // WP3 (crm-05): o Canal aparece uma vez, na linha de baixo; o provedor vai no `title` e ao leitor de tela.
    const suporte = itemDe("cnv_suporte");
    expect(within(suporte).getAllByText("Suporte")).toHaveLength(1);
    expect(within(suporte).getByTitle("Suporte · WhatsApp não oficial")).toBeTruthy();
    expect(suporte.textContent).toContain(", WhatsApp não oficial");
    // O ícone do Canal é um só por cartão, no traço do sistema (o disco no rosto saiu, crm-04).
    const icones = Array.from(suporte.querySelectorAll("svg"));
    expect(icones).toHaveLength(1);
    expect(icones[0]?.getAttribute("stroke-width")).toBe("1.5");
  });

  it("(2) com ?canal=<Suporte>, a api é pedida com canalId e só a Conversa de Suporte aparece", async () => {
    navegacao.busca = "aba=todos&canal=k_suporte";
    montar();
    await itemApareceu("cnv_suporte");
    expect(() => itemDe("cnv_comercial")).toThrow();
    expect(listasPedidas().some((u) => u.searchParams.get("canalId") === "k_suporte")).toBe(true);
  });

  it("(3) o filtro Canal nomeia cada Canal com o rótulo do provedor, lido de useCanais", async () => {
    montar();
    await itemApareceu("cnv_comercial");
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Canal" }));
    expect(screen.getByRole("option", { name: "Suporte · WhatsApp não oficial" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Comercial · WhatsApp oficial" })).toBeTruthy();
  });

  it("(4) a janela expirada só aparece no Canal oficial, com a regra explicada: o não oficial não tem janela", async () => {
    montar();
    // WP3 (crm-27): é a janela de 24 h do Canal, não o Prazo de atendimento.
    const marcador = within(await itemApareceu("cnv_comercial")).getByText("janela expirada");
    expect(marcador.getAttribute("title")).toBe("Passaram 24 h desde a última Mensagem do Contato: só sai Mensagem de modelo aprovada.");
    // A explicação também chega ao leitor de tela, como descrição do link da Conversa.
    const descricao = document.getElementById(itemDe("cnv_comercial").getAttribute("aria-describedby") ?? "");
    expect(descricao?.textContent).toContain("só sai Mensagem de modelo aprovada");
    expect(screen.queryByText("fora do Prazo")).toBeNull();
    expect(within(itemDe("cnv_suporte")).queryByText("janela expirada")).toBeNull();
  });

  it("(5) o cabeçalho leva às Configurações da Caixa de Entrada, onde moram Canais e Filas", () => {
    montar();
    const atalho = screen.getByRole("link", { name: "Configurações da Caixa de Entrada" });
    expect(atalho.getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes");
  });
});

describe("InboxColumns — o escopo Minhas pelo CRM novo", () => {
  it("(6) Minhas lista as Conversas de atribuidoId=<Membro> com nome, avatar e não lidas da api, e a janela de resposta aberta só na recente", async () => {
    navegacao.busca = "aba=todos&escopo=minhas";
    conversasDaApi = [
      conversaDoCrm("v1", { contatoNome: "Ana Souza", naoLidas: 3, ultimaRecebidaEm: horasAtras(2) }),
      conversaDoCrm("v2", { contatoNome: "Beto Lima", naoLidas: 0, ultimaRecebidaEm: horasAtras(30) }),
    ];
    montar();

    const primeira = await itemApareceu("v1");
    expect(listasPedidas().some((u) => u.searchParams.get("atribuidoId") === "mem_thiago")).toBe(true);
    // Nome do Contato vindo da api, avatar com as iniciais e a contagem de não lidas.
    expect(within(primeira).getAllByText("Ana Souza").length).toBeGreaterThan(0);
    expect(within(primeira).getByText("AS")).toBeTruthy();
    expect(within(primeira).getByText("3")).toBeTruthy();
    expect(within(itemDe("v2")).getAllByText("Beto Lima").length).toBeGreaterThan(0);
    // Canal pelo nome; janela de 24 h do WhatsApp oficial: aberta na de 2 h, fechada na de 30 h.
    expect(within(primeira).getByText("Comercial")).toBeTruthy();
    expect(within(primeira).queryByText("janela expirada")).toBeNull();
    expect(within(itemDe("v2")).getByText("janela expirada")).toBeTruthy();
  });

  it("(7) o Canal não oficial não tem janela: nunca marca janela expirada", async () => {
    navegacao.busca = "aba=todos&escopo=minhas";
    canaisDaApi = [canalDoCrm({ provedor: "whatsapp-nao-oficial" })];
    conversasDaApi = [conversaDoCrm("v3", { contatoNome: "Carla", ultimaRecebidaEm: horasAtras(90) })];
    montar();

    expect(within(await itemApareceu("v3")).queryByText("janela expirada")).toBeNull();
  });

  it("(8) o texto vindo da api é texto, não HTML (T-15-32)", async () => {
    navegacao.busca = "aba=todos&escopo=minhas";
    conversasDaApi = [conversaDoCrm("v4", { contatoNome: "<img src=x onerror=alert(1)>" })];
    const { container } = montar();

    await itemApareceu("v4");
    expect(container.querySelector("img")).toBeNull();
    expect(within(itemDe("v4")).getAllByText("<img src=x onerror=alert(1)>").length).toBeGreaterThan(0);
  });
});

describe("InboxColumns — os escopos, as abas e os filtros viram filtros da api", () => {
  it("(9) filtroDoEscopo: Minhas é o Membro da sessão; os outros escopos não filtram por atribuição", () => {
    expect(filtroDoEscopo("minhas", "mem_thiago")).toEqual({ atribuidoId: "mem_thiago" });
    expect(filtroDoEscopo("todas", "mem_thiago")).toEqual({});
  });

  it("(10) a aba Não lidos pede naoLidas=true, Marcados pede comEstrela=true, e o estado e a Fila vão como situacao e filaId", async () => {
    conversasDaApi = [conversaDoCrm("a1", { naoLidas: 2, estrela: true, situacao: "pendente", filaId: "fila_com" })];
    navegacao.busca = "aba=naoLidos&estado=pendente&fila=fila_com";
    montar();
    await itemApareceu("a1");
    const naoLidos = listasPedidas().find((u) => u.searchParams.get("naoLidas") === "true");
    expect(naoLidos?.searchParams.get("situacao")).toBe("pendente");
    expect(naoLidos?.searchParams.get("filaId")).toBe("fila_com");

    cleanup();
    fetchMock.mockClear();
    navegacao.busca = "aba=marcados";
    montar();
    await itemApareceu("a1");
    expect(listasPedidas().some((u) => u.searchParams.get("comEstrela") === "true")).toBe(true);
  });

  it("(11) Sem Atribuído filtra no cliente, sobre a página inteira: só a Conversa sem Atribuído aparece", async () => {
    navegacao.busca = "aba=todos&escopo=semAtribuido";
    conversasDaApi = [conversaDoCrm("s1", { atribuido: null }), conversaDoCrm("s2")];
    montar();
    await itemApareceu("s1");
    expect(() => itemDe("s2")).toThrow();
    expect(listasPedidas().some((u) => u.searchParams.get("limite") === "200")).toBe(true);
  });

  it("(12) Adiadas e Sem Fila também: a api não tem esses filtros, a tela recorta a página", async () => {
    navegacao.busca = "aba=todos&escopo=adiadas";
    conversasDaApi = [conversaDoCrm("d1", { adiadaAte: horasAtras(-5) }), conversaDoCrm("d2"), conversaDoCrm("d3", { filaId: "fila_com" })];
    montar();
    await itemApareceu("d1");
    expect(() => itemDe("d2")).toThrow();
    cleanup();

    navegacao.busca = "aba=todos&fila=semFila";
    montar();
    await itemApareceu("d1");
    expect(() => itemDe("d3")).toThrow();
  });

  it("(13) a linha da lista mostra o total da api, não o tamanho da página, e os contadores das abas também", async () => {
    // Duas Conversas na página, 57 no total (a api pagina): o texto diz "Mostrando 2 de 57".
    conversasDaApi = [conversaDoCrm("t1"), conversaDoCrm("t2")];
    const total = 57;
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas" && init?.method !== "PUT") {
        const naoLidas = alvo.searchParams.get("naoLidas") === "true";
        const estrela = alvo.searchParams.get("comEstrela") === "true";
        return resposta(200, { ok: true, itens: naoLidas || estrela ? [] : conversasDaApi, total: naoLidas ? 7 : estrela ? 4 : total });
      }
      return original(url, init);
    };
    montar();
    await waitFor(() => expect(screen.getByText("Mostrando 2 de 57")).toBeTruthy());
    await waitFor(() => expect(screen.getByRole("tab", { name: /Não lidos/ }).textContent).toContain("7"));
    expect(screen.getByRole("tab", { name: /Marcados/ }).textContent).toContain("4");
  });
});

describe("InboxColumns — a estrela vai pela api (UCR-05)", () => {
  it("(14) clicar na estrela faz PUT /conversas/<id>/marcacao com { estrela: true } e nenhuma operação antiga", async () => {
    conversasDaApi = [conversaDoCrm("e1")];
    montar();
    await itemApareceu("e1");
    fireEvent.click(screen.getByRole("button", { name: "Marcar a Conversa com Contato e1" }));

    await waitFor(() => {
      const put = fetchMock.mock.calls.find((c) => (c[1] as RequestInit | undefined)?.method === "PUT");
      expect(put).toBeTruthy();
      expect(String(put![0])).toBe("http://api/conversas/e1/marcacao");
      expect(JSON.parse(String((put![1] as RequestInit).body))).toEqual({ estrela: true });
    });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/operacoes/"))).toBe(false);
    // A lista recarrega no sucesso e a estrela fica acesa.
    await waitFor(() => expect(screen.getByRole("button", { name: "Marcar a Conversa com Contato e1" }).getAttribute("aria-pressed")).toBe("true"));
  });

  it("(15) dois cliques seguidos: a 2ª gravação só sai depois da 1ª e parte do valor dela; o valor final é o certo", async () => {
    conversasDaApi = [conversaDoCrm("e2")];
    let liberarPrimeira!: () => void;
    const primeira = new Promise<void>((resolve) => (liberarPrimeira = resolve));
    const corpos: boolean[] = [];
    const padrao = gravarMarcacao;
    gravarMarcacao = async (id, corpo) => {
      corpos.push(corpo.estrela!);
      if (corpos.length === 1) await primeira;
      return padrao(id, corpo);
    };
    montar();
    await itemApareceu("e2");

    const estrela = () => screen.getByRole("button", { name: "Marcar a Conversa com Contato e2" });
    fireEvent.click(estrela());
    // Antes de a api responder, a tela já mostra a marcação; o 2º clique desmarca.
    await waitFor(() => expect(estrela().getAttribute("aria-pressed")).toBe("true"));
    fireEvent.click(estrela());
    await act(async () => {});
    expect(corpos).toEqual([true]);

    await act(async () => liberarPrimeira());
    await waitFor(() => expect(corpos).toEqual([true, false]));
    await waitFor(() => expect(estrela().getAttribute("aria-pressed")).toBe("false"));
    expect(conversasDaApi[0]?.estrela).toBe(false);
  });

  it("(16) a recusa da api desfaz a marcação mostrada: a estrela não fica acesa sem ter sido gravada", async () => {
    conversasDaApi = [conversaDoCrm("e3")];
    gravarMarcacao = async () => resposta(403, { ok: false, error: "Sem permissão." });
    montar();
    await itemApareceu("e3");
    fireEvent.click(screen.getByRole("button", { name: "Marcar a Conversa com Contato e3" }));

    await waitFor(() => expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === "PUT")).toBe(true));
    await waitFor(() => expect(screen.getByRole("button", { name: "Marcar a Conversa com Contato e3" }).getAttribute("aria-pressed")).toBe("false"));
  });
});

describe("InboxColumns — o Grupo segue na lista (F14-D-05)", () => {
  it("(17) a Conversa de Grupo do estado antigo aparece junto das Conversas da api, e uma Conversa antiga sem Grupo não", async () => {
    conversasDaApi = [conversaDoCrm("g0")];
    const antiga = conversaDeGrupo("cnv_antiga", "Conversa antiga");
    const semGrupo = structuredClone(antiga);
    delete semGrupo.groupIdentifier;
    estado.conversations = [conversaDeGrupo("cnv_grupo", "Grupo Vendas"), semGrupo];
    montar();

    await itemApareceu("g0");
    expect(within(await itemApareceu("cnv_grupo")).getAllByText("Grupo Vendas").length).toBeGreaterThan(0);
    expect(() => itemDe("cnv_antiga")).toThrow();
  });

  it("(18) o filtro do escopo vale para o Grupo também: em Minhas, o Grupo sem Atribuído não entra", async () => {
    navegacao.busca = "aba=todos&escopo=minhas";
    conversasDaApi = [conversaDoCrm("g1")];
    estado.conversations = [conversaDeGrupo("cnv_grupo", "Grupo Vendas")];
    montar();

    await itemApareceu("g1");
    expect(() => itemDe("cnv_grupo")).toThrow();
  });

  it("(19) a estrela do Grupo segue pela operação antiga: o Grupo não tem Conversa nas tabelas", async () => {
    estado.conversations = [conversaDeGrupo("cnv_grupo", "Grupo Vendas")];
    montar();
    await itemApareceu("cnv_grupo");
    fireEvent.click(screen.getByRole("button", { name: "Marcar a Conversa com Grupo Vendas" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Marcar a Conversa com Grupo Vendas" }).getAttribute("aria-pressed")).toBe("true"));
    expect(fetchMock.mock.calls.some((c) => (c[1] as RequestInit | undefined)?.method === "PUT")).toBe(false);
  });
});

describe("foraDaJanela", () => {
  const agora = Date.parse("2026-11-06T12:00:00.000Z");
  const oficial = { tipo: "whatsapp", provedor: "whatsapp-cloud" } as const;

  it("(20) o WhatsApp oficial fecha 24 h depois da última recebida; sem recebida, sem Canal ou sem janela, nunca", () => {
    expect(foraDaJanela(oficial, "2026-11-05T13:00:00.000Z", agora)).toBe(false);
    expect(foraDaJanela(oficial, "2026-11-05T11:00:00.000Z", agora)).toBe(true);
    expect(foraDaJanela(oficial, null, agora)).toBe(false);
    expect(foraDaJanela(undefined, "2026-10-01T00:00:00.000Z", agora)).toBe(false);
    expect(foraDaJanela({ tipo: "whatsapp", provedor: "whatsapp-nao-oficial" }, "2026-10-01T00:00:00.000Z", agora)).toBe(false);
  });
});

describe("Caixa de entrada sem Conversa aberta — a contagem do topo", () => {
  it("(21) conta as aguardando resposta pelo total da api (abertas e pendentes), não por state.conversations", async () => {
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas") {
        const situacao = alvo.searchParams.get("situacao");
        return resposta(200, { ok: true, itens: [], total: situacao === "aberta" ? 5 : situacao === "pendente" ? 2 : 0 });
      }
      return original(url, init);
    };
    montar(true);

    // WP3 (crm-53): o plural pelo número, nunca "Conversa(s)".
    await waitFor(() => expect(screen.getByText("Caixa de Entrada da equipe: 7 Conversas aguardando resposta.")).toBeTruthy());
    // Um título principal por tela (PADRÕES §21), mesmo sem cabeçalho à vista.
    expect(screen.getByRole("heading", { level: 1, name: "Caixa de Entrada" })).toBeTruthy();
    expect(chamadas().some((u) => u.pathname === "/conversas" && u.searchParams.get("situacao") === "aberta" && u.searchParams.get("limite") === "1")).toBe(true);
  });

  it("(22) as Conversas de Grupo do estado antigo entram na contagem", async () => {
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas") return resposta(200, { ok: true, itens: [], total: alvo.searchParams.get("situacao") === "aberta" ? 1 : 0 });
      return original(url, init);
    };
    estado.conversations = [conversaDeGrupo("cnv_grupo", "Grupo Vendas")];
    montar(true);

    await waitFor(() => expect(screen.getByText("Caixa de Entrada da equipe: 2 Conversas aguardando resposta.")).toBeTruthy());
  });

  it("(22b) uma Conversa só fica no singular; com a contagem em erro, o título não afirma número nenhum", async () => {
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas") return resposta(200, { ok: true, itens: [], total: alvo.searchParams.get("situacao") === "aberta" ? 1 : 0 });
      return original(url, init);
    };
    montar(true);
    await waitFor(() => expect(screen.getByText("Caixa de Entrada da equipe: 1 Conversa aguardando resposta.")).toBeTruthy());

    cleanup();
    rotaPadrao = async (url, init) => (new URL(url).pathname === "/conversas" ? resposta(500, { ok: false, error: "fora do ar" }) : original(url, init));
    montar(true);
    await waitFor(() => expect(screen.getByText("Não conseguimos carregar as Conversas agora.")).toBeTruthy());
    expect(screen.getAllByText("Caixa de Entrada da equipe").length).toBeGreaterThan(1);
    expect(screen.queryByText(/aguardando resposta/)).toBeNull();
  });

  it("(22c) Terceira passada · P3-3 (U-099): a lista em erro com as contagens do painel respondendo: o painel não afirma número, diz só o recorte", async () => {
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas") {
        // As contagens de uma linha (abas e painel) respondem; a página da lista cai (o `?estado=` que a api recusa).
        if (alvo.searchParams.get("limite") === "1") {
          return resposta(200, { ok: true, itens: [], total: alvo.searchParams.get("situacao") === "aberta" ? 21 : 0 });
        }
        return resposta(500, { ok: false, error: "fora do ar" });
      }
      return original(url, init);
    };
    montar(true, <SondaDasContagens />);
    await waitFor(() => expect(screen.getByText("Não conseguimos carregar as Conversas agora.")).toBeTruthy());
    // As duas contagens do painel chegaram (o mesmo cache): sem a regra, o título diria "21 Conversas aguardando resposta".
    await waitFor(() => expect(screen.getByTestId("sonda-das-contagens").textContent).toBe("21+0"));
    expect(screen.queryByText(/aguardando resposta/)).toBeNull();
    expect(screen.getAllByText("Caixa de Entrada da equipe").length).toBeGreaterThan(1);
  });
});

/** As duas contagens do painel (abertas e pendentes, uma linha cada), lidas no MESMO cache: a prova de que chegaram. */
function SondaDasContagens() {
  const abertas = useConversas({ situacao: "aberta", limite: 1 });
  const pendentes = useConversas({ situacao: "pendente", limite: 1 });
  return <output data-testid="sonda-das-contagens">{abertas.data && pendentes.data ? `${abertas.data.total}+${pendentes.data.total}` : ""}</output>;
}

describe("InboxColumns — a lista enxuta do WP3", () => {
  it("(23) sem a aba Recentes: ?aba=recentes abre Todos, que não filtra por não lidas nem por estrela", async () => {
    expect(abaDoEndereco("recentes")).toBe("todos");
    expect(abaDoEndereco(null)).toBe("naoLidos");
    expect(abaDoEndereco("qualquer")).toBe("naoLidos");
    navegacao.busca = "aba=recentes";
    conversasDaApi = [conversaDoCrm("r1")];
    montar();
    await itemApareceu("r1");
    expect(screen.queryByRole("tab", { name: /Recentes/ })).toBeNull();
    expect(screen.getAllByRole("tab").map((a) => a.textContent?.replace(/\d+/g, "").trim())).toEqual(["Não lidos", "Todos", "Marcados"]);
    expect(screen.getByRole("tab", { name: /Todos/ }).getAttribute("aria-selected")).toBe("true");
    const lista = listasPedidas().at(-1);
    expect(lista?.searchParams.get("naoLidas")).toBeNull();
    expect(lista?.searchParams.get("comEstrela")).toBeNull();
  });

  it("(24) sem as caixas de seleção que não faziam nada; com tudo à vista, a linha só conta (no plural certo)", async () => {
    conversasDaApi = [conversaDoCrm("s1"), conversaDoCrm("s2")];
    montar();
    await itemApareceu("s1");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByText(/Selecionar tudo/)).toBeNull();
    expect(screen.queryByText(/selecionada/)).toBeNull();
    await waitFor(() => expect(screen.getByText("2 Conversas")).toBeTruthy());
  });

  it("(25) Ordenar é um menu de verdade: opções de escolha marcadas, Esc fecha e devolve o foco, e o Prazo desligado diz por quê", async () => {
    conversasDaApi = [conversaDoCrm("o1")];
    montar();
    await itemApareceu("o1");
    const ordenar = screen.getByRole("button", { name: "Ordenar" });
    expect(ordenar.getAttribute("aria-haspopup")).toBe("menu");
    fireEvent.click(ordenar);
    const menu = screen.getByRole("menu", { name: "Ordenar" });
    const opcoes = within(menu).getAllByRole("menuitemradio");
    expect(opcoes.map((o) => o.textContent)).toEqual(["Mais recentes", "Mais antigas", "Mais não lidas primeiro", `Maior atraso do prazo${MOTIVO_SEM_PRAZO}`]);
    expect(opcoes[0]?.getAttribute("aria-checked")).toBe("true");
    expect(opcoes[3]?.getAttribute("aria-disabled")).toBe("true");
    // O desligado não grava nada; o Esc fecha.
    fireEvent.click(opcoes[3] as HTMLElement);
    expect(trocarRota).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu", { name: "Ordenar" })).toBeNull());
    expect(ordenar.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(ordenar);
    fireEvent.click(within(screen.getByRole("menu", { name: "Ordenar" })).getByRole("menuitemradio", { name: "Mais antigas" }));
    expect(trocarRota).toHaveBeenCalledWith("/crm/caixa-de-entrada?aba=todos&ordem=antigos", { scroll: false });
  });

  it("(26) o vazio diz o porquê: com filtro, 'Limpar filtros' tira os quatro do endereço; em Marcados sem filtro, fala da estrela", async () => {
    navegacao.busca = "aba=todos&escopo=minhas&canal=k_comercial";
    conversasDaApi = [];
    montar();
    await waitFor(() => expect(screen.getByText("Nenhuma Conversa com estes filtros.")).toBeTruthy());
    expect(screen.queryByText(/na coluna ao lado/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(trocarRota).toHaveBeenCalledWith("/crm/caixa-de-entrada?aba=todos", { scroll: false });
    // O botão some com o recorte: o foco vai ao Filtros, que fica (e onde o recorte se refaz), não ao <body>.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filtros" }));

    cleanup();
    navegacao.busca = "aba=marcados";
    montar();
    await waitFor(() => expect(screen.getByText("Nenhuma Conversa marcada.")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Limpar filtros" })).toBeNull();
  });

  it("(27) o filtro escolhido no diálogo só vale ao Aplicar: Cancelar descarta, Aplicar grava no endereço", async () => {
    conversasDaApi = [conversaDoCrm("f1")];
    montar();
    await itemApareceu("f1");
    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Escopo" }));
    fireEvent.click(screen.getByRole("option", { name: "Minhas" }));
    // Escolher não muda a lista ao fundo (crm-07).
    expect(trocarRota).not.toHaveBeenCalled();
    expect(screen.getByRole("combobox", { name: "Escopo" }).textContent).toContain("Minhas");
    fireEvent.click(within(screen.getByRole("dialog", { name: "Filtros" })).getByRole("button", { name: "Cancelar" }));
    expect(trocarRota).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    // Reabrir parte do endereço, não do rascunho descartado.
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Escopo" }).textContent).toContain("Todas"));
    fireEvent.click(screen.getByRole("combobox", { name: "Escopo" }));
    fireEvent.click(screen.getByRole("option", { name: "Minhas" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Filtros" })).getByRole("button", { name: "Aplicar" }));
    expect(trocarRota).toHaveBeenCalledTimes(1);
    expect(trocarRota).toHaveBeenCalledWith("/crm/caixa-de-entrada?aba=todos&escopo=minhas", { scroll: false });
  });

  it("(28) a lista que não carrega diz o que houve, oferece Tentar de novo e não mostra contador nenhum", async () => {
    let falhar = true;
    conversasDaApi = [conversaDoCrm("x1", { naoLidas: 2 })];
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => (falhar && new URL(url).pathname === "/conversas" ? resposta(500, { ok: false, error: "fora do ar" }) : original(url, init));
    montar();
    await waitFor(() => expect(screen.getByText("Não conseguimos carregar as Conversas agora.")).toBeTruthy());
    expect(screen.queryByText(/Confira a conexão/)).toBeNull();
    expect(screen.queryByText(/Mostrando|Conversas$/)).toBeNull();
    expect(screen.getByRole("tab", { name: /Não lidos/ }).textContent).toBe("Não lidos");

    falhar = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await itemApareceu("x1");
  });

  it("(29) a situação só aparece fora de 'aberta', e a janela expirada some da Conversa resolvida", async () => {
    conversasDaApi = [
      conversaDoCrm("p1", { situacao: "pendente" }),
      conversaDoCrm("a1", { situacao: "aberta" }),
      conversaDoCrm("z1", { situacao: "resolvida", ultimaRecebidaEm: horasAtras(30) }),
    ];
    montar();
    expect(within(await itemApareceu("p1")).getByText("pendente")).toBeTruthy();
    expect(within(itemDe("a1")).queryByText("aberta")).toBeNull();
    expect(within(itemDe("z1")).getByText("resolvida")).toBeTruthy();
    expect(within(itemDe("z1")).queryByText("janela expirada")).toBeNull();
  });

  it("(30) Filtros e Configurações são botões de ícone com nome; Filtros acende com recorte; a estrela mora na peça que aparece no hover", async () => {
    navegacao.busca = "aba=todos&estado=pendente";
    conversasDaApi = [conversaDoCrm("b1", { situacao: "pendente" }), conversaDoCrm("b2", { situacao: "pendente", estrela: true })];
    montar();
    await itemApareceu("b1");
    expect(screen.getByRole("button", { name: "Filtros" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: "Configurações da Caixa de Entrada" }).getAttribute("aria-label")).toBe("Configurações da Caixa de Entrada");
    // A estrela não marcada fica na peça que só aparece no hover, no foco e no toque (controles.css).
    // É um alternador: o nome é fixo e diz de qual Conversa; o estado vai só no aria-pressed ("Desmarcar, pressionado" era um sinal duplo).
    const marcar = screen.getByRole("button", { name: "Marcar a Conversa com Contato b1" });
    expect(marcar.closest(".estrela-da-conversa")).not.toBeNull();
    expect(marcar.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Marcar a Conversa com Contato b2" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("button", { name: /^Desmarcar/ })).toBeNull();
  });
});

/** Abre a Conversa como o fio abre: `marcarComoLida` no MESMO cache da lista. */
function LerConversa({ id }: { readonly id: string }) {
  const marcarComoLida = useMarcarComoLida();
  return (
    <button type="button" onClick={() => void marcarComoLida(id, "2026-11-06T10:00:00.000Z")}>
      {`ler ${id}`}
    </button>
  );
}

describe("InboxColumns — a revisão do WP3", () => {
  const faixaDeFalha = () => screen.queryByText("Não foi possível atualizar a lista agora.");
  const linhaDoResumo = () => document.querySelector<HTMLElement>("[data-resumo-da-lista]");

  it("(31) a aba trocada para uma leitura que falha mostra o erro, nunca as Conversas da aba de antes (keepPreviousData)", async () => {
    conversasDaApi = [conversaDoCrm("k1"), conversaDoCrm("k2", { naoLidas: 1 })];
    const original = rotaPadrao;
    // A lista de Não lidos (a página, não a contagem de uma linha) cai.
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas" && alvo.searchParams.get("naoLidas") === "true" && alvo.searchParams.get("limite") !== "1") {
        return resposta(500, { ok: false, error: "fora do ar" });
      }
      return original(url, init);
    };
    montar();
    await itemApareceu("k1");

    irParaOEndereco("aba=naoLidos");
    await waitFor(() => expect(screen.getByText("Não conseguimos carregar as Conversas agora.")).toBeTruthy());
    // A Conversa de "Todos" que não é não lida nunca aparece sob "Não lidos", nem com a faixa de "não atualizada".
    expect(() => itemDe("k1")).toThrow();
    expect(faixaDeFalha()).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar de novo" })).toBeTruthy();
    expect(linhaDoResumo()).toBeNull();
  });

  it("(32) a releitura que falha NA MESMA chave deixa a lista à vista, avisa numa faixa e Tentar de novo relê", async () => {
    conversasDaApi = [conversaDoCrm("m1")];
    let falhar = false;
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => (falhar && new URL(url).pathname === "/conversas" ? resposta(500, { ok: false, error: "fora do ar" }) : original(url, init));
    montar();
    await itemApareceu("m1");

    falhar = true;
    await act(async () => {
      await Promise.resolve(revalidador.revalidar?.("/conversas")).catch(() => undefined);
    });
    await waitFor(() => expect(faixaDeFalha()).not.toBeNull());
    // A lista desta chave continua à vista, dita como não atualizada; o estado de erro (sem lista) não aparece.
    expect(itemDe("m1")).toBeTruthy();
    expect(screen.queryByText("Não conseguimos carregar as Conversas agora.")).toBeNull();

    falhar = false;
    const faixa = faixaDeFalha()?.closest("p") as HTMLElement;
    fireEvent.click(within(faixa).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(faixaDeFalha()).toBeNull());
    expect(itemDe("m1")).toBeTruthy();
  });

  it("(33) com recorte e Conversas à vista, o 'Limpar filtros' da linha do resumo tira os quatro do endereço e devolve o foco ao Filtros", async () => {
    navegacao.busca = "aba=todos&escopo=minhas";
    conversasDaApi = [conversaDoCrm("l1")];
    montar();
    await itemApareceu("l1");
    await waitFor(() => expect(linhaDoResumo()).not.toBeNull());
    fireEvent.click(within(linhaDoResumo() as HTMLElement).getByRole("button", { name: "Limpar filtros" }));
    expect(trocarRota).toHaveBeenCalledWith("/crm/caixa-de-entrada?aba=todos", { scroll: false });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filtros" }));
  });

  it("(34) com uma ordem que não é a padrão, o Ordenar acende, a dica e a linha do resumo dizem qual ordem vale", async () => {
    navegacao.busca = "aba=todos&ordem=antigos";
    conversasDaApi = [conversaDoCrm("o1"), conversaDoCrm("o2")];
    montar();
    await itemApareceu("o1");
    const ordenar = screen.getByRole("button", { name: "Ordenar" });
    expect(ordenar.className).toContain("ordem-escolhida");
    expect(ordenar.getAttribute("title")).toBe("Ordenar: Mais antigas");
    await waitFor(() => expect(linhaDoResumo()?.textContent).toBe("2 Conversas · mais antigas primeiro"));

    cleanup();
    navegacao.busca = "aba=todos";
    montar();
    await itemApareceu("o1");
    expect(screen.getByRole("button", { name: "Ordenar" }).className).not.toContain("ordem-escolhida");
    await waitFor(() => expect(linhaDoResumo()?.textContent).toBe("2 Conversas"));
  });

  it("(35) abrir uma Conversa não lida: a aba Não lidos e a linha dizem o mesmo número, e o cartão lido fica na lista sem contar", async () => {
    navegacao.busca = "aba=naoLidos";
    conversasDaApi = [conversaDoCrm("u1", { naoLidas: 2 }), conversaDoCrm("u2", { naoLidas: 1 }), conversaDoCrm("u3", { naoLidas: 4 })];
    // O servidor lê de verdade: a Conversa marcada sai das não lidas na próxima consulta.
    gravarMarcacao = async (id, corpo) => {
      if ("lidaAte" in corpo) conversasDaApi = conversasDaApi.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c));
      return resposta(200, { ok: true, dados: { estrela: false, lidaAte: "2026-11-06T10:00:00.000Z" } });
    };
    montar(false, <LerConversa id="u1" />);
    await itemApareceu("u1");
    await waitFor(() => expect(screen.getByRole("tab", { name: /Não lidos/ }).textContent).toBe("Não lidos3"));
    await waitFor(() => expect(linhaDoResumo()?.textContent).toBe("3 Conversas"));

    fireEvent.click(screen.getByRole("button", { name: "ler u1" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: /Não lidos/ }).textContent).toBe("Não lidos2"));
    await waitFor(() => expect(linhaDoResumo()?.textContent).toBe("2 Conversas"));
    // O cartão aberto continua sob o cursor, já sem o selo de não lidas.
    expect(within(itemDe("u1")).queryByText("2")).toBeNull();
    expect(within(itemDe("u3")).getByText("4")).toBeTruthy();
  });

  it("(36) num escopo que a tela recorta (Sem Atribuído), abrir a Conversa não lida também baixa o contador da aba Não lidos", async () => {
    navegacao.busca = "aba=todos&escopo=semAtribuido";
    conversasDaApi = [conversaDoCrm("s1", { atribuido: null, naoLidas: 2 }), conversaDoCrm("s2", { atribuido: null, naoLidas: 1 })];
    montar(false, <LerConversa id="s1" />);
    await itemApareceu("s1");
    await waitFor(() => expect(screen.getByRole("tab", { name: /Não lidos/ }).textContent).toBe("Não lidos2"));

    fireEvent.click(screen.getByRole("button", { name: "ler s1" }));
    await waitFor(() => expect(screen.getByRole("tab", { name: /Não lidos/ }).textContent).toBe("Não lidos1"));
  });

  it("(37) a linha do Canal e a hora do cartão ficam em --texto-3: no cartão destacado o meta caía abaixo de 4,5:1", async () => {
    conversasDaApi = [conversaDoCrm("c1", { naoLidas: 1 })];
    montar();
    const item = await itemApareceu("c1");
    const linhaDoCanal = within(item).getByText("Comercial").closest(".app-meta") as HTMLElement;
    expect(linhaDoCanal.style.color).toBe("var(--texto-3)");
    const hora = Array.from(item.querySelectorAll<HTMLElement>(".app-numero")).find((no) => no.className.includes("app-meta"));
    expect(hora?.style.color).toBe("var(--texto-3)");
  });
});

describe("InboxColumns — segunda passada (U-102, U-095)", () => {
  beforeEach(() => {
    conversasDaApi = [conversaDoCrm("ana", { titulo: "Ana Souza", contatoNome: "Ana Souza" }), conversaDoCrm("beto", { titulo: "Beto Lima", contatoNome: "Beto Lima" })];
    const base = rotaPadrao;
    // A api falsa busca no título, como `GET /conversas?q=` (a de verdade olha só o título).
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      const q = alvo.searchParams.get("q");
      if (alvo.pathname === "/conversas" && q !== null) {
        const itens = filtrar(alvo).filter((c) => c.titulo.toLowerCase().includes(q.toLowerCase()));
        return resposta(200, { ok: true, itens: itens.slice(0, Number(alvo.searchParams.get("limite") ?? 50)), total: itens.length });
      }
      return base(url, init);
    };
  });

  it("U-102: o campo de busca é a busca da tela do \"/\", e o termo vai ao endereço (?q=) mantendo a aba e o recorte", async () => {
    navegacao.busca = "aba=todos&canal=k_comercial";
    montar();
    await itemApareceu("ana");
    const campo = screen.getByLabelText("Buscar Conversa") as HTMLInputElement;
    expect(campo.hasAttribute("data-atalho-busca")).toBe(true);
    expect(campo.getAttribute("aria-keyshortcuts")).toBe("/");

    fireEvent.change(campo, { target: { value: "ana " } });
    // Uma ida por pausa, não por letra: o endereço muda depois da espera, com o termo aparado.
    expect(trocarRota).not.toHaveBeenCalled();
    await waitFor(() => expect(trocarRota).toHaveBeenCalledWith("/crm/caixa-de-entrada?aba=todos&canal=k_comercial&q=ana", { scroll: false }));
    // O espaço que a pessoa acabou de digitar fica no campo (ela vai continuar escrevendo).
    expect(campo.value).toBe("ana ");
  });

  it("U-102: com ?q= no endereço, a lista e os contadores pedem a api com q, e só a Conversa que casa aparece", async () => {
    navegacao.busca = "aba=todos&q=ana";
    montar();
    await itemApareceu("ana");
    expect(() => itemDe("beto")).toThrow();
    expect(listasPedidas().every((u) => u.searchParams.get("q") === "ana")).toBe(true);
    const contagens = chamadas().filter((u) => u.pathname === "/conversas" && u.searchParams.get("limite") === "1");
    expect(contagens.length).toBeGreaterThan(0);
    expect(contagens.every((u) => u.searchParams.get("q") === "ana")).toBe(true);
    expect((screen.getByLabelText("Buscar Conversa") as HTMLInputElement).value).toBe("ana");
  });

  it("U-102: a busca sem resultado diz o termo e tem Limpar a busca, que tira o ?q= e devolve o foco ao campo", async () => {
    navegacao.busca = "aba=todos&q=zzqx";
    montar();
    expect(await screen.findByText("Nenhuma Conversa com “zzqx” neste recorte.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar a busca" }));
    expect(trocarRota).toHaveBeenLastCalledWith("/crm/caixa-de-entrada?aba=todos", { scroll: false });
    const campo = screen.getByLabelText("Buscar Conversa") as HTMLInputElement;
    expect(campo.value).toBe("");
    expect(document.activeElement).toBe(campo);
  });
});

describe("InboxColumns: a busca com o roteador que confirma depois (U-102, revisão da segunda passada)", () => {
  /** Os endereços pedidos, na ordem. O roteador de verdade só os confirma depois da ida ao servidor: o teste confirma quando quer. */
  let pedidos: string[];

  beforeEach(() => {
    conversasDaApi = [conversaDoCrm("ana", { titulo: "Ana Souza", contatoNome: "Ana Souza" }), conversaDoCrm("beto", { titulo: "Beto Lima", contatoNome: "Beto Lima" })];
    pedidos = [];
    navegacao.replace = (url) => {
      pedidos.push(url);
    };
    const base = rotaPadrao;
    // A api falsa busca no título, como `GET /conversas?q=`.
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      const q = alvo.searchParams.get("q");
      if (alvo.pathname === "/conversas" && q !== null) {
        const itens = filtrar(alvo).filter((c) => c.titulo.toLowerCase().includes(q.toLowerCase()));
        return resposta(200, { ok: true, itens: itens.slice(0, Number(alvo.searchParams.get("limite") ?? 50)), total: itens.length });
      }
      return base(url, init);
    };
  });

  it("conferirEco: o eco tira da fila o pedido e os anteriores (o roteador descarta a navegação alcançada); o resto vem de fora", () => {
    expect(conferirEco(["aba=todos&q=an"], "aba=todos&q=an")).toEqual({ eco: true, pedidos: [] });
    expect(conferirEco(["a", "b", "c"], "b")).toEqual({ eco: true, pedidos: ["c"] });
    // Com o mesmo endereço pedido duas vezes, só o mais novo chega a ser confirmado: a fila esvazia.
    expect(conferirEco(["q=an", "q=a", "q=an"], "q=an")).toEqual({ eco: true, pedidos: [] });
    expect(conferirEco(["a", "b"], "z")).toEqual({ eco: false, pedidos: [] });
    expect(conferirEco([], "a")).toEqual({ eco: false, pedidos: [] });
  });

  it("o eco da própria gravação não apaga o que se digitou na espera; o que muda por fora (Voltar) reconduz o campo", async () => {
    navegacao.busca = "aba=todos";
    montar();
    await itemApareceu("ana");
    const campo = screen.getByLabelText("Buscar Conversa") as HTMLInputElement;

    fireEvent.change(campo, { target: { value: "an" } });
    await waitFor(() => expect(pedidos).toEqual(["/crm/caixa-de-entrada?aba=todos&q=an"]));
    // Antes de o roteador confirmar, a pessoa digita mais uma letra.
    fireEvent.change(campo, { target: { value: "ana" } });
    // Chega o eco do "an": o campo continua com o que ela digitou depois.
    irParaOEndereco("aba=todos&q=an");
    expect(campo.value).toBe("ana");
    // Ela segue digitando antes do segundo eco: nenhuma letra se perde.
    fireEvent.change(campo, { target: { value: "anab" } });
    await waitFor(() => expect(pedidos.at(-1)).toBe("/crm/caixa-de-entrada?aba=todos&q=anab"));
    irParaOEndereco("aba=todos&q=anab");
    expect(campo.value).toBe("anab");

    // O endereço que muda por fora (Voltar, um link) reconduz o campo.
    irParaOEndereco("aba=todos&q=beto");
    expect(campo.value).toBe("beto");
  });

  it("a aba trocada na espera da busca não volta atrás, a busca vence a espera sobre a aba pedida e a Conversa aberta leva o recorte pedido", async () => {
    navegacao.busca = "aba=todos";
    montar();
    await itemApareceu("ana");
    const campo = screen.getByLabelText("Buscar Conversa") as HTMLInputElement;

    fireEvent.change(campo, { target: { value: "an" } });
    // Na espera da busca, a pessoa troca de aba: o roteador ainda não confirmou nada.
    fireEvent.click(screen.getByRole("tab", { name: /^Marcados/ }));
    expect(pedidos).toEqual(["/crm/caixa-de-entrada?aba=marcados"]);
    // A busca vence a espera partindo da aba PEDIDA (antes partia da confirmada e desfazia a troca).
    await waitFor(() => expect(pedidos.at(-1)).toBe("/crm/caixa-de-entrada?aba=marcados&q=an"));
    // A Conversa aberta agora leva o recorte que a pessoa acabou de pedir, não o de antes.
    expect(itemDe("ana").getAttribute("href")).toBe("/crm/caixa-de-entrada/ana?aba=marcados&q=an");
    // E a aba trocada na espera do roteador parte da busca pedida.
    fireEvent.click(screen.getByRole("tab", { name: /^Todos/ }));
    expect(pedidos.at(-1)).toBe("/crm/caixa-de-entrada?aba=todos&q=an");

    // O roteador confirma (ele descarta a navegação que uma mais nova alcançou): o campo fica como está.
    irParaOEndereco("aba=todos&q=an");
    expect(campo.value).toBe("an");
    expect(pedidos).toHaveLength(3);
  });

  it("com a busca e o recorte ao mesmo tempo, o vazio e a linha do resumo oferecem Limpar a busca e Limpar filtros", async () => {
    navegacao.busca = "aba=todos&escopo=minhas&q=zzqx";
    montar();
    expect(await screen.findByText("Nenhuma Conversa com “zzqx” neste recorte.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Limpar a busca" })).toBeTruthy();
    // "Limpar filtros" tira só o recorte: a busca fica.
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    expect(pedidos.at(-1)).toBe("/crm/caixa-de-entrada?aba=todos&q=zzqx");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Filtros" }));

    cleanup();
    navegacao.busca = "aba=todos&escopo=minhas&q=ana";
    montar();
    await itemApareceu("ana");
    await waitFor(() => expect(document.querySelector("[data-resumo-da-lista]")).not.toBeNull());
    const linha = document.querySelector<HTMLElement>("[data-resumo-da-lista]") as HTMLElement;
    expect(within(linha).getByRole("button", { name: "Limpar a busca" })).toBeTruthy();
    expect(within(linha).getByRole("button", { name: "Limpar filtros" })).toBeTruthy();
  });
});

describe("Fechamento · Frente D2 (U-064): a redação da Caixa", () => {
  it("(D2-1) os números grandes levam o ponto do milhar: o título da Caixa, a linha da lista e o selo de não lidas", async () => {
    conversasDaApi = [conversaDoCrm("m1", { naoLidas: 1234 }), conversaDoCrm("m2")];
    const original = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas" && init?.method !== "PUT") {
        const p = alvo.searchParams;
        // As contagens das abas ficam pequenas: o contador das Abas é do design, não desta tela.
        if (p.get("naoLidas") === "true") return resposta(200, { ok: true, itens: [], total: 1 });
        if (p.get("comEstrela") === "true") return resposta(200, { ok: true, itens: [], total: 0 });
        if (p.get("situacao") === "aberta") return resposta(200, { ok: true, itens: [], total: 1234 });
        if (p.get("situacao") === "pendente") return resposta(200, { ok: true, itens: [], total: 0 });
        return resposta(200, { ok: true, itens: conversasDaApi, total: 33835 });
      }
      return original(url, init);
    };
    montar(true);

    await waitFor(() => expect(screen.getByText("Caixa de Entrada da equipe: 1.234 Conversas aguardando resposta.")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Mostrando 2 de 33.835")).toBeTruthy());
    expect(within(itemDe("m1")).getByText("1.234")).toBeTruthy();
    // Nenhum dos três números aparece cru.
    expect(screen.queryByText(/\b(33835|1234)\b/)).toBeNull();
  });

  it("(D2-2) a Conversa sem Atribuído é 'Ninguém atribuído' no Escopo e 'sem ninguém atribuído' no título, nunca 'Sem Atribuído'", async () => {
    navegacao.busca = "aba=todos&escopo=semAtribuido";
    conversasDaApi = [conversaDoCrm("n1", { atribuido: null })];
    montar(true);
    await itemApareceu("n1");
    await waitFor(() => expect(screen.getByText("Conversas sem ninguém atribuído: 1 Conversa aguardando resposta.")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("combobox", { name: "Escopo" }).textContent).toContain("Ninguém atribuído");
    fireEvent.click(screen.getByRole("combobox", { name: "Escopo" }));
    expect(screen.getByRole("option", { name: "Ninguém atribuído" })).toBeTruthy();
    expect(screen.queryByText(/Sem Atribuído|sem Atribuído/)).toBeNull();
  });

  it("(D2-3) a ordem desligada e a explicação da janela: 'prazo' e 'Conversa' na caixa do glossário", async () => {
    conversasDaApi = [conversaDoCrm("p1", { ultimaRecebidaEm: horasAtras(30) })];
    canaisDaApi = [canalDoCrm({ provedor: "instagram-graph", tipo: "instagram", identificadorExterno: "loja" })];
    montar();
    const marcador = within(await itemApareceu("p1")).getByText("janela expirada");
    expect(marcador.getAttribute("title")).toBe("Passaram 24 h desde a última Mensagem do Contato: só o Contato reabre a Conversa, escrevendo de novo.");
    fireEvent.click(screen.getByRole("button", { name: "Ordenar" }));
    const prazo = within(screen.getByRole("menu", { name: "Ordenar" })).getAllByRole("menuitemradio").at(-1) as HTMLElement;
    expect(prazo.textContent).toBe("Maior atraso do prazoEsta Caixa ainda não tem prazo de resposta.");
    expect(screen.queryByText(/do Prazo|Prazo de resposta/)).toBeNull();
  });
});

/** O nome acessível do link do cartão de uma Conversa, como o leitor de tela o calcula. */
function nomeDoLinkDoCartao(conversaId: string): string {
  let nome = "";
  screen.queryAllByRole("link", {
    name: (calculado, elemento) => {
      if (elemento.getAttribute("href")?.startsWith(`/crm/caixa-de-entrada/${conversaId}`)) nome = calculado;
      return false;
    },
  });
  return nome;
}

describe("InboxColumns, Terceira passada · P3-3 (U-098, U-125)", () => {
  const linhaDoResumo = () => document.querySelector<HTMLElement>("[data-resumo-da-lista]");

  it("U-098: com o Estado, o Canal e a Fila no endereço, a linha do resumo os diz pelo nome, em pílulas antes do Limpar filtros; o vazio também", async () => {
    canaisDaApi = [canalDoCrm({ id: "k_comercial", nome: "Comercial" }), canalDoCrm({ id: "k_suporte", nome: "Suporte", provedor: "whatsapp-nao-oficial" })];
    navegacao.busca = "aba=todos&estado=pendente&canal=k_suporte&fila=fila_com";
    conversasDaApi = [conversaDoCrm("f1", { canalId: "k_suporte", filaId: "fila_com", situacao: "pendente" })];
    montar();
    await itemApareceu("f1");
    await waitFor(() => expect(document.querySelector("[data-filtros-da-lista]")).not.toBeNull());
    const linha = linhaDoResumo() as HTMLElement;
    expect(Array.from(linha.querySelectorAll(".pilula")).map((pilula) => pilula.textContent)).toEqual(["Estado: Pendente", "Canal: Suporte", "Fila: Comercial"]);
    // O Canal leva o rótulo inteiro e o provedor no title, como no cartão; nenhuma pílula tem ×: as saídas são o Limpar
    // filtros e o diálogo.
    expect(within(linha).getByText("Canal: Suporte").closest(".pilula")?.getAttribute("title")).toBe("Canal: Suporte · WhatsApp não oficial");
    expect(linha.querySelectorAll(".pilula button")).toHaveLength(0);
    const limpar = within(linha).getByRole("button", { name: "Limpar filtros" });
    expect(within(linha).getByText("Fila: Comercial").compareDocumentPosition(limpar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // O vazio com filtro diz quais, numa frase; a Fila vazia é "Sem Fila".
    cleanup();
    navegacao.busca = "aba=todos&canal=k_suporte&fila=semFila";
    conversasDaApi = [];
    montar();
    await waitFor(() => expect(screen.getByText("Nenhuma Conversa com estes filtros.")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Filtros: Canal Suporte · Sem Fila")).toBeTruthy());
  });

  it("U-098: sem filtro (ou só com a ordem) nenhuma pílula, e a linha diz o de antes; o Canal fora da lista dos ativos é 'Canal não encontrado'", async () => {
    navegacao.busca = "aba=todos&ordem=antigos";
    conversasDaApi = [conversaDoCrm("o1"), conversaDoCrm("o2")];
    montar();
    await itemApareceu("o1");
    await waitFor(() => expect(linhaDoResumo()?.textContent).toBe("2 Conversas · mais antigas primeiro"));
    expect(document.querySelector("[data-filtros-da-lista]")).toBeNull();

    cleanup();
    navegacao.busca = "aba=todos&canal=k_antigo";
    conversasDaApi = [conversaDoCrm("x1", { canalId: "k_antigo" })];
    montar();
    await itemApareceu("x1");
    await waitFor(() => expect(within(linhaDoResumo() as HTMLElement).getByText("Canal não encontrado")).toBeTruthy());
  });

  it("U-098: filtrosDaLinha sem o nome à mão: o Canal com a lista a caminho e com a lista que falhou, e a Fila que o Espaço não tem", () => {
    const filas = [{ id: "fila_com", name: "Comercial" }];
    const atuais = { estado: "todos", canal: "k_suporte", fila: "fila_apagada" };
    // A lista dos Canais ainda a caminho: o filtro aparece sem inventar nome, e a frase do vazio diz só "Canal".
    expect(filtrosDaLinha(atuais, { itens: undefined, falhou: false }, filas)).toEqual([
      { chave: "canal", rotulo: "Canal: carregando…", naFrase: "Canal" },
      { chave: "fila", rotulo: "Fila não encontrada", naFrase: "Fila não encontrada" },
    ]);
    // A lista que falhou diz que não deu para ler, não que o Canal não existe.
    expect(filtrosDaLinha(atuais, { itens: undefined, falhou: true }, filas)).toEqual([
      { chave: "canal", rotulo: "Canal: não foi possível ler agora", naFrase: "Canal" },
      { chave: "fila", rotulo: "Fila não encontrada", naFrase: "Fila não encontrada" },
    ]);
    // Com a lista e a Fila à mão, os nomes; o Estado pelo rótulo; o Canal com o rótulo inteiro e o provedor na dica.
    const suporte = canalDoCrm({ id: "k_suporte", nome: "Suporte", provedor: "whatsapp-nao-oficial" });
    expect(filtrosDaLinha({ estado: "resolvida", canal: "k_suporte", fila: "fila_com" }, { itens: [suporte], falhou: false }, filas)).toEqual([
      { chave: "estado", rotulo: "Estado: Resolvida", naFrase: "Estado Resolvida" },
      { chave: "canal", rotulo: "Canal: Suporte", naFrase: "Canal Suporte", titulo: "Canal: Suporte · WhatsApp não oficial" },
      { chave: "fila", rotulo: "Fila: Comercial", naFrase: "Fila Comercial" },
    ]);
  });

  it("U-098: com a lista dos Canais ainda a caminho, o vazio com filtro diz 'Canal' sem nome, e o nome entra quando ela chega", async () => {
    let soltarCanais: (() => void) | undefined;
    const canaisSegurados = new Promise<void>((resolve) => {
      soltarCanais = resolve;
    });
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if (new URL(url).pathname === "/canais") await canaisSegurados;
      return padrao(url, init);
    };
    canaisDaApi = [canalDoCrm({ id: "k_suporte", nome: "Suporte", provedor: "whatsapp-nao-oficial" })];
    navegacao.busca = "aba=todos&canal=k_suporte&fila=semFila";
    conversasDaApi = [];
    montar();
    await waitFor(() => expect(screen.getByText("Nenhuma Conversa com estes filtros.")).toBeTruthy());
    expect(screen.getByText("Filtros: Canal · Sem Fila")).toBeTruthy();

    await act(async () => {
      soltarCanais?.();
      await canaisSegurados;
    });
    await waitFor(() => expect(screen.getByText("Filtros: Canal Suporte · Sem Fila")).toBeTruthy());
  });

  it("U-098: o nome longo do Canal e da Fila corta na pílula, sem passar da linha, com o rótulo inteiro na dica (e o provedor, no Canal)", async () => {
    // O domínio aceita nome de até 200 caracteres; a coluna da lista tem 24rem.
    const nomeLongo = (inicio: string) => `${inicio} ${"da região metropolitana ".repeat(7)}`.trim();
    const canalLongo = nomeLongo("Atendimento");
    const filaLonga = nomeLongo("Pós-venda");
    canaisDaApi = [canalDoCrm({ id: "k_longo", nome: canalLongo, provedor: "whatsapp-nao-oficial" })];
    estado.queues = estado.queues.map((fila) => (fila.id === "fila_com" ? { ...fila, name: filaLonga } : fila));
    navegacao.busca = "aba=todos&canal=k_longo&fila=fila_com";
    conversasDaApi = [conversaDoCrm("l1", { canalId: "k_longo", filaId: "fila_com" })];
    // O jsdom não mede: na fileira dos filtros, o texto passa da caixa (600 > 300), como o nome longo no navegador.
    const naFileira = (no: HTMLElement) => no.closest("[data-filtros-da-lista]") !== null;
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return naFileira(this) ? 600 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return naFileira(this) ? 300 : 0;
      },
    });
    try {
      montar();
      await itemApareceu("l1");
      await waitFor(() => expect(within(linhaDoResumo() as HTMLElement).getByText(`Canal: ${canalLongo}`)).toBeTruthy());
      const fileira = document.querySelector<HTMLElement>("[data-filtros-da-lista]") as HTMLElement;
      // A fileira e cada pílula encolhem até a largura da linha: sem isso, o nome inteiro passava da coluna.
      expect(fileira.classList.contains("min-w-0")).toBe(true);
      const pilulas = Array.from(fileira.querySelectorAll<HTMLElement>(".pilula"));
      expect(pilulas.map((pilula) => pilula.textContent)).toEqual([`Canal: ${canalLongo}`, `Fila: ${filaLonga}`]);
      for (const pilula of pilulas) {
        expect(pilula.classList.contains("min-w-0")).toBe(true);
        expect(pilula.classList.contains("max-w-full")).toBe(true);
        // O rótulo mora no texto que corta com reticências, não solto na pílula.
        expect(pilula.querySelector(".texto-truncado")?.textContent).toBe(pilula.textContent);
      }
      const [canal, fila] = pilulas.map((pilula) => pilula.querySelector(".texto-truncado"));
      // Cortado, o nome leva o rótulo inteiro na dica; o do Canal, também o provedor.
      expect(canal?.getAttribute("title")).toBe(`Canal: ${canalLongo} · WhatsApp não oficial`);
      expect(fila?.getAttribute("title")).toBe(`Fila: ${filaLonga}`);
    } finally {
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollWidth;
      delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    }
  });

  it("U-125: o rosto do cartão é decorativo: o link da Conversa diz o nome do Contato uma vez só", async () => {
    conversasDaApi = [conversaDoCrm("a1")];
    montar();
    await itemApareceu("a1");
    const nome = nomeDoLinkDoCartao("a1");
    // No jsdom (sem CSS) os pedaços inline do cartão se juntam sem espaço: conta-se o nome, não a separação.
    expect(nome.startsWith("Contato a1")).toBe(true);
    expect(nome.split("Contato a1").length - 1).toBe(1);
    const rosto = itemDe("a1").firstElementChild?.firstElementChild as HTMLElement;
    expect(rosto.textContent).toBe("CA");
    expect(rosto.getAttribute("aria-hidden")).toBe("true");
    expect(rosto.hasAttribute("title")).toBe(false);
  });
});
