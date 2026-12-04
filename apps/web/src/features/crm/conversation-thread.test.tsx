// @vitest-environment jsdom
/**
 * O fio da Conversa pelo CRM novo (15-20, 3.4.2): ele recebe IDS (`conversaId`,
 * `contatoId`, `canalPreferidoId`) e lê o Contato, os Canais, as Conversas e as
 * Mensagens pela api; responder grava UMA linha em `plataforma.mensagens`
 * (`POST /mensagens`) e não manda operação nenhuma para `/operacoes/`.
 *
 * Mantém o que o fio provou na Fase 8 (D-13, D-14, D-15): uma aba por Canal, a
 * aba que abre no Canal da última recebida, o "Responder por" só com Canais
 * conectados que alcançam o Contato e o envio pelo Canal da aba — agora com dois
 * WhatsApps vindos de `GET /canais`, não do estado.
 *
 * `StoreProvider` de verdade com o seed (Listas, Membros e Tarefas ainda moram no
 * estado); a api é um `fetch` roteado por URL e a sessão é falsa. Nenhuma rede.
 */

import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig, useSWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ContatoDetalhado, IdentificadorDeContato } from "@n1/dominio/crm/contatos";
import type { ConsentimentoDoContato } from "@n1/dominio/crm/consentimentos";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import type { Mensagem } from "@n1/dominio/crm/mensagens";
import type { ModeloNaLista } from "@n1/dominio/crm/modelos";
import type { DataState } from "@n1/dominio/state";
import { POS_VENDA_LIST_ID } from "@n1/dominio/seed-pos-venda";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useConversas } from "@/dados/crm/conversas";
import { StoreProvider } from "@/dados/store";
import { transporteEmMemoria } from "@/dados/transporte";
import { ATALHO_DO_COMPOSITOR, CHANNEL_ICON, ConversationThread, TECLAS_DO_COMPOSITOR } from "@/features/crm/conversation-thread";
import { esquecerRascunhos } from "@/features/crm/rascunhos-do-fio";
import { chaveDaConversa } from "@/dados/crm/conversas";
import { FRASE_SO_RESPONDE } from "@n1/dominio/crm/mensagens";

// 14-16: o botão "Criar Tarefa" de uma Lista conversacional chama a rota da api; a rede é falsa.
const { criarTarefa, rehidratar, obterSessao, revalidador, enviarBytes } = vi.hoisted(() => ({
  criarTarefa: vi.fn(),
  // 16-11: o envio dos bytes ao bucket (XHR) é falso; os testes dizem se ele chegou ou não.
  enviarBytes: vi.fn(),
  rehidratar: vi.fn(async () => undefined),
  obterSessao: vi.fn(),
  // O `mutate` do SWRConfig do teste: o global não alcança o cache isolado, este sim.
  revalidador: { revalidar: undefined as undefined | ((prefixo: string) => Promise<unknown>) },
}));
vi.mock("@/dados/crm/tarefas-conversacionais", () => ({ criarTarefaConversacional: criarTarefa }));
vi.mock("@/dados/envio-ao-bucket", async (original) => ({
  ...(await original<typeof import("@/dados/envio-ao-bucket")>()),
  enviarBytesAoBucket: enviarBytes,
}));
vi.mock("@/dados/store", async (original) => ({
  ...(await original<typeof import("@/dados/store")>()),
  useRehidratar: () => rehidratar,
}));
// `invalidarCrm` real usa o `mutate` global; aqui ele repassa o prefixo ao `mutate` do cache isolado do teste.
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async (prefixo: string) => revalidador.revalidar?.(prefixo)) };
});
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

const CONTATO_ID = "ctt_ana";

let estado: DataState;
let canaisDaApi: Canal[];
let conversasDaApi: ConversaNaLista[];
let mensagensDaApi: Record<string, Mensagem[]>;
let identificadoresDaApi: IdentificadorDeContato[];
let fetchMock: ReturnType<typeof vi.fn>;

type Rota = (url: string, init?: RequestInit) => Promise<Response>;
/** A rota padrão da api falsa; os testes que mudam uma resposta delegam o resto a ela. */
let rotaPadrao: Rota;
/** O que `POST /mensagens` responde; os testes trocam para segurar ou recusar. */
let gravarMensagem: (corpo: { conversaId: string; direcao: string; conteudo: string }) => Promise<Response>;
/** O que `POST /contatos/:id/notas` responde (15-25). */
let gravarNota: (corpo: { conteudo: string }) => Promise<Response>;
/** O que `GET /contatos/:id/consentimentos` responde (15-25). */
let consentimentosDaApi: ConsentimentoDoContato[];
/** Os modelos de mensagem de cada Canal (`GET /canais/:id/modelos`, 7.3); vazio por padrão. */
let modelosDaApi: Record<string, ModeloNaLista[]>;
/** O que `POST /conversas` responde. */
let abrirNaApi: (corpo: { canalId: string; contatoId: string; mensagem: { conteudo: string } }) => Promise<Response>;

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

function novoCanal(id: string, nome: string, provedor: Canal["provedor"], conexao: Canal["conexao"], criadoEm: string, extras: Partial<Canal> = {}): Canal {
  const tipo = provedor === "instagram-graph" ? "instagram" : provedor === "email-imap-smtp" ? "email" : "whatsapp";
  return {
    id,
    nome,
    tipo,
    provedor,
    identificadorExterno: `+5511${id.length}${nome.length}0000000`,
    conexao,
    conexaoSimulada: false,
    conectadaEm: null,
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_thiago",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: false,
    criadoPor: "mem_thiago",
    criadoEm,
    atualizadoEm: criadoEm,
    ...extras,
  };
}

function novaConversa(id: string, canalId: string, extras: Partial<ConversaNaLista> = {}): ConversaNaLista {
  return {
    id,
    canalId,
    contatoId: CONTATO_ID,
    titulo: `Conversa ${id}`,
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
    contatoNome: "Ana Souza",
    estrela: false,
    naoLidas: 0,
    ultimaRecebidaEm: null,
    ...extras,
  };
}

function novaMensagem(conversaId: string, canalId: string, seq: number, direcao: Mensagem["direcao"], criadoEm: string, conteudo?: string): Mensagem {
  return {
    id: `${conversaId}_m${seq}`,
    conversaId,
    canalId,
    seq,
    direcao,
    ator: direcao === "recebida" ? { tipo: "system", id: "sys" } : { tipo: "member", id: "mem_thiago" },
    delegante: null,
    remetenteParticipanteId: null,
    identificadorId: null,
    remetenteExterno: null,
    conteudo: conteudo ?? `${conversaId} mensagem ${seq}`,
    anexos: [],
    assunto: null,
    enderecosAdicionais: [],
    emRespostaAId: null,
    modeloUsado: null,
    idExterno: null,
    statusEntrega: direcao === "recebida" ? null : "enviada",
    statusEntregaEm: null,
    motivoFalha: null,
    leiturasInternas: [],
    reacoes: [],
    marcacaoExclusao: null,
    edicoesExternas: [],
    anonimizada: false,
    criadoEm,
    registradoEm: criadoEm,
  };
}

function identificador(tipo: IdentificadorDeContato["tipo"]): IdentificadorDeContato {
  return {
    id: `ident_${tipo}`,
    contatoId: CONTATO_ID,
    tipo,
    valor: tipo === "email" ? "ana@exemplo.com" : "5511999990000",
    valorExibido: null,
    rotuloCanal: null,
    verificado: false,
    principal: true,
    criadoEm: "2026-01-01T00:00:00.000Z",
  };
}

function contatoDaApi(): ContatoDetalhado {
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
      qualificacao: null,
      modoCriacao: "manual",
      estado: "ativo",
      mescladoEmId: null,
      mescladoEm: null,
      proprietarioId: "mem_thiago",
      criadoPor: "mem_thiago",
      criadoEm: "2026-01-01T00:00:00.000Z",
      atualizadoEm: "2026-01-01T00:00:00.000Z",
    },
    identificadores: identificadoresDaApi,
    vinculos: [],
  } as ContatoDetalhado;
}

/** Aplica à lista falsa os mesmos filtros que a api aplica, para o teste ler o efeito, não só a URL. */
function filtrarConversas(url: URL): ConversaNaLista[] {
  const p = url.searchParams;
  return conversasDaApi.filter(
    (c) =>
      (p.get("contatoId") === null || c.contatoId === p.get("contatoId")) &&
      (p.get("canalId") === null || c.canalId === p.get("canalId")) &&
      (p.get("estado") === null || c.estado === p.get("estado")),
  );
}

beforeEach(() => {
  estado = buildSeed();
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });

  // Só o WhatsApp: o Canal de e-mail e os demais não alcançam este Contato.
  identificadoresDaApi = [identificador("whatsapp")];
  canaisDaApi = [
    novoCanal("chn_wpp", "Comercial SP", "whatsapp-cloud", "conectada", "2026-01-01T08:00:00.000Z"),
    novoCanal("chn_comercial", "Comercial", "whatsapp-cloud", "conectada", "2026-01-01T09:00:00.000Z"),
    novoCanal("chn_suporte", "Suporte", "whatsapp-nao-oficial", "conectada", "2026-01-02T09:00:00.000Z", { conexaoSimulada: true }),
    novoCanal("chn_desligado", "Desligado", "whatsapp-nao-oficial", "desconectada", "2026-01-03T09:00:00.000Z"),
    novoCanal("chn_mail", "contato@institutoigoralves.com.br", "email-imap-smtp", "conectada", "2026-01-04T09:00:00.000Z"),
  ];
  // A Mensagem recebida mais recente de todas está em "Suporte".
  conversasDaApi = [
    novaConversa("cnv_wpp", "chn_wpp", { ultimaRecebidaEm: "2026-10-09T10:00:00.000Z", atualizadoEm: "2026-10-12T08:00:00.000Z" }),
    novaConversa("cnv_comercial", "chn_comercial", { ultimaRecebidaEm: "2026-10-10T10:00:00.000Z", atualizadoEm: "2026-10-10T10:00:00.000Z" }),
    novaConversa("cnv_suporte", "chn_suporte", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z", atualizadoEm: "2026-10-11T09:00:00.000Z" }),
  ];
  mensagensDaApi = {
    cnv_wpp: [novaMensagem("cnv_wpp", "chn_wpp", 1, "recebida", "2026-10-09T10:00:00.000Z"), novaMensagem("cnv_wpp", "chn_wpp", 2, "enviada", "2026-10-12T08:00:00.000Z")],
    cnv_comercial: [novaMensagem("cnv_comercial", "chn_comercial", 1, "recebida", "2026-10-10T10:00:00.000Z")],
    cnv_suporte: [
      novaMensagem("cnv_suporte", "chn_suporte", 1, "recebida", "2026-10-11T08:00:00.000Z"),
      novaMensagem("cnv_suporte", "chn_suporte", 2, "recebida", "2026-10-11T09:00:00.000Z"),
    ],
  };

  gravarMensagem = async (corpo) => {
    const lista = mensagensDaApi[corpo.conversaId] ?? [];
    const canalId = conversasDaApi.find((c) => c.id === corpo.conversaId)?.canalId ?? "";
    const nova = novaMensagem(corpo.conversaId, canalId, lista.length + 1, corpo.direcao as Mensagem["direcao"], new Date().toISOString(), corpo.conteudo);
    mensagensDaApi[corpo.conversaId] = [...lista, nova];
    return resposta(201, { ok: true, dados: nova });
  };
  gravarNota = async (corpo) =>
    resposta(201, {
      ok: true,
      dados: { id: "nota_1", contatoId: CONTATO_ID, conteudo: corpo.conteudo, autorId: "mem_thiago", criadoEm: new Date().toISOString() },
    });
  consentimentosDaApi = [];
  modelosDaApi = {};
  abrirNaApi = async (corpo) => {
    const id = `cnv_nova_${conversasDaApi.length}`;
    const conversa = novaConversa(id, corpo.canalId, { atualizadoEm: new Date().toISOString() });
    conversasDaApi = [conversa, ...conversasDaApi];
    const primeira = novaMensagem(id, corpo.canalId, 1, "enviada", new Date().toISOString(), corpo.mensagem.conteudo);
    mensagensDaApi[id] = [primeira];
    const canal = canaisDaApi.find((c) => c.id === corpo.canalId);
    return resposta(201, { ok: true, dados: { conversa, canal, primeiraMensagem: primeira } });
  };
  rotaPadrao = async (url, init) => {
    const alvo = new URL(url);
    const metodo = init?.method ?? "GET";
    if (metodo === "GET" && alvo.pathname === `/contatos/${CONTATO_ID}`) return resposta(200, { ok: true, dados: contatoDaApi() });
    if (metodo === "GET" && alvo.pathname === "/canais") return resposta(200, { ok: true, itens: canaisDaApi, total: canaisDaApi.length });
    if (metodo === "GET" && alvo.pathname === "/conversas") {
      const itens = filtrarConversas(alvo);
      return resposta(200, { ok: true, itens, total: itens.length });
    }
    const daConversa = /^\/conversas\/([^/]+)$/.exec(alvo.pathname);
    if (metodo === "GET" && daConversa) {
      const conversa = conversasDaApi.find((c) => c.id === daConversa[1]);
      if (!conversa) return resposta(404, { ok: false, error: "Conversa não encontrada." });
      return resposta(200, { ok: true, dados: { conversa, canal: canaisDaApi.find((c) => c.id === conversa.canalId) } });
    }
    if (metodo === "GET" && alvo.pathname === "/mensagens") {
      const itens = mensagensDaApi[alvo.searchParams.get("conversaId") ?? ""] ?? [];
      return resposta(200, { ok: true, itens, total: itens.length });
    }
    if (metodo === "GET" && alvo.pathname === "/negocios") return resposta(200, { ok: true, itens: [], total: 0 });
    const modelosDoCanal = /^\/canais\/([^/]+)\/modelos$/.exec(alvo.pathname);
    if (metodo === "GET" && modelosDoCanal) {
      const itens = modelosDaApi[modelosDoCanal[1] ?? ""] ?? [];
      return resposta(200, { ok: true, itens, total: itens.length });
    }
    if (metodo === "GET" && alvo.pathname === `/contatos/${CONTATO_ID}/consentimentos`) {
      return resposta(200, { ok: true, itens: consentimentosDaApi, total: consentimentosDaApi.length });
    }
    if (metodo === "POST" && alvo.pathname === `/contatos/${CONTATO_ID}/notas`) return gravarNota(JSON.parse(String(init?.body)) as { conteudo: string });
    if (metodo === "POST" && alvo.pathname === "/mensagens") return gravarMensagem(JSON.parse(String(init?.body)) as Parameters<typeof gravarMensagem>[0]);
    if (metodo === "POST" && alvo.pathname === "/conversas") return abrirNaApi(JSON.parse(String(init?.body)) as Parameters<typeof abrirNaApi>[0]);
    return resposta(404, { ok: false, error: "sem rota" });
  };
  fetchMock = vi.fn((url: string, init?: RequestInit) => rotaPadrao(url, init));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  esquecerRascunhos();
  criarTarefa.mockReset();
  rehidratar.mockClear();
  enviarBytes.mockReset();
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

type PropsDoFio = Partial<Parameters<typeof ConversationThread>[0]>;

/**
 * A árvore do fio. `junto`: o que mora no MESMO cache do fio (a lista da Caixa, por exemplo), para ler o efeito dele. O
 * `rerender` com outra árvore destas guarda o cache e o store (os dois nascem uma vez, na montagem): é a tela mudando as
 * props do mesmo fio.
 */
function arvoreDoFio(props: PropsDoFio = {}, junto?: ReactNode) {
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <RegistrarRevalidacao />
      <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporteEmMemoria()}>
        {junto}
        <ConversationThread contatoId={CONTATO_ID} {...props} />
      </StoreProvider>
    </SWRConfig>
  );
}

function montar(props: PropsDoFio = {}, junto?: ReactNode) {
  return render(arvoreDoFio(props, junto));
}

/** Chamadas à api que gravam (tudo que não é GET). */
function gravacoes(): Array<{ caminho: string; metodo: string; corpo: unknown }> {
  return fetchMock.mock.calls
    .map((c) => ({ caminho: new URL(String(c[0])).pathname, metodo: (c[1] as RequestInit | undefined)?.method ?? "GET", corpo: (c[1] as RequestInit | undefined)?.body }))
    .filter((c) => c.metodo !== "GET")
    .map((c) => ({ ...c, corpo: c.corpo === undefined ? undefined : JSON.parse(String(c.corpo)) }));
}

/*
  A barra de Canais (pedido do dono, 2026-12-03): um seletor por tipo (WhatsApp, Instagram, E-mail), cada um um botão
  de menu com os Canais do tipo. O nome do seletor do Canal aberto diz o tipo, o Canal, o número e a conexão.
*/
type TipoNaBarra = "WhatsApp" | "Instagram" | "E-mail";
const seletorDe = (tipo: TipoNaBarra) => screen.getByRole("button", { name: new RegExp(`^${tipo}:`) });
const tiposNaBarra = () =>
  [...document.querySelectorAll<HTMLElement>("[data-barra-de-canais] [data-seletor-de-canal]")].map((s) => s.getAttribute("data-seletor-de-canal"));
const canalAberto = () =>
  document.querySelector('[data-seletor-de-canal][data-ativo="true"] button[aria-haspopup="menu"]')?.getAttribute("aria-label") ?? "";
/** Abre o menu do tipo (se fechado) e devolve os itens: um por Canal do tipo, na ordem da plataforma. */
const canaisNoMenu = (tipo: TipoNaBarra) => {
  const seletor = seletorDe(tipo);
  if (seletor.getAttribute("aria-expanded") !== "true") fireEvent.click(seletor);
  return screen.getAllByRole("menuitemradio");
};
const nomeDoItem = (item: HTMLElement) => item.querySelector(".item-menu-rotulo")?.textContent ?? "";
const itemDoCanal = (tipo: TipoNaBarra, nome: string) => {
  const item = canaisNoMenu(tipo).find((i) => nomeDoItem(i) === nome);
  if (!item) throw new Error(`sem o Canal “${nome}” no menu de ${tipo}`);
  return item;
};
const escolherCanal = (tipo: TipoNaBarra, nome: string) => fireEvent.click(itemDoCanal(tipo, nome));
const respondePor = () => screen.getByRole("combobox", { name: "Responder por" });
const compositor = () => screen.getByRole("textbox", { name: /Escrever para|Primeira Mensagem/ });

/** O fio só desenha depois que Contato, Canais, Conversas e Mensagens chegaram. */
async function fioPronto(trecho = "mensagem 0"): Promise<void> {
  await waitFor(() => expect(screen.getAllByText(new RegExp(trecho)).length).toBeGreaterThan(0));
}

describe("ConversationThread — responder numa Conversa aberta grava em plataforma.mensagens", () => {
  it("(1) mostra as duas Mensagens da Conversa em ordem e envia UMA vez por POST /mensagens, sem /operacoes", async () => {
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(screen.getByText("cnv_suporte mensagem 1")).toBeTruthy());
    const textos = screen.getAllByText(/cnv_suporte mensagem/).map((n) => n.textContent);
    expect(textos).toEqual(["cnv_suporte mensagem 1", "cnv_suporte mensagem 2"]);

    fireEvent.change(compositor(), { target: { value: "olá, pelo Suporte" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(screen.getByText("olá, pelo Suporte")).toBeTruthy());
    expect(gravacoes()).toEqual([
      { caminho: "/mensagens", metodo: "POST", corpo: { conversaId: "cnv_suporte", direcao: "enviada", conteudo: "olá, pelo Suporte" } },
    ]);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/operacoes/"))).toBe(false);
    // O campo esvaziou e o aviso diz o que aconteceu.
    expect((compositor() as HTMLTextAreaElement).value).toBe("");
    expect(screen.getByRole("status").textContent).toContain("Mensagem enviada.");
  });

  it("(2) borda UCR-05: clicar em Enviar duas vezes seguidas manda uma Mensagem só", async () => {
    let solta: (() => void) | undefined;
    const segurada = new Promise<void>((resolve) => {
      solta = resolve;
    });
    const original = gravarMensagem;
    gravarMensagem = async (corpo) => {
      await segurada;
      return original(corpo);
    };
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.change(compositor(), { target: { value: "uma só" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar" });
    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    await act(async () => {
      solta?.();
      await segurada;
    });
    await waitFor(() => expect(screen.getByText("uma só")).toBeTruthy());
    expect(gravacoes().filter((g) => g.caminho === "/mensagens")).toHaveLength(1);
  });

  it("(3) borda UCR-05: a recusa 409 da api aparece no fio com a frase dela e o texto digitado continua no campo", async () => {
    gravarMensagem = async () =>
      resposta(409, { ok: false, error: "A janela de resposta deste Canal expirou. Só é possível enviar uma Mensagem de modelo aprovada.", codigo: "JANELA_EXPIRADA" });
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.change(compositor(), { target: { value: "fora da hora" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("A janela de resposta deste Canal expirou."));
    expect((compositor() as HTMLTextAreaElement).value).toBe("fora da hora");
    // Nada foi gravado: o fio não ganhou a Mensagem.
    expect(within(document.querySelector("[data-fio='mensagens']") as HTMLElement).queryByText("fora da hora")).toBeNull();
  });

  it("(4) o fio não tem Rascunho nem botão de descartar (D-15-11)", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    expect(screen.queryByRole("button", { name: /Descartar/ })).toBeNull();
    expect(screen.queryByText(/Rascunho/)).toBeNull();
  });

  it("(5) T-15-50: o texto de uma Mensagem recebida é texto, nunca HTML", async () => {
    mensagensDaApi.cnv_suporte = [novaMensagem("cnv_suporte", "chn_suporte", 1, "recebida", "2026-10-11T09:00:00.000Z", "<script>alert(1)</script><img src=x onerror=alert(2)>")];
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(screen.getByText("<script>alert(1)</script><img src=x onerror=alert(2)>")).toBeTruthy());
    expect(document.querySelector("[data-fio='mensagens'] script")).toBeNull();
    expect(document.querySelector("[data-fio='mensagens'] img")).toBeNull();
  });

  it("(5b) 4.4.2: a Mensagem que a pessoa digitou no celular (enviada pelo Canal como Integração) sai à direita e o avatar diz Celular, não Sistema", async () => {
    const doCelular: Mensagem = { ...novaMensagem("cnv_suporte", "chn_suporte", 1, "enviada", "2026-10-11T09:00:00.000Z", "respondi pelo celular"), ator: { tipo: "integration", id: "chn_suporte" }, idExterno: "3EB0A1" };
    mensagensDaApi.cnv_suporte = [novaMensagem("cnv_suporte", "chn_suporte", 2, "recebida", "2026-10-11T08:59:00.000Z", "oi"), doCelular];
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(screen.getByText("respondi pelo celular")).toBeTruthy());
    expect(screen.getByTitle("Celular · Integração")).toBeTruthy();
    expect(screen.queryByTitle(/^Sistema/)).toBeNull();
    expect(screen.getByText("respondi pelo celular").closest(".justify-end")).not.toBeNull();
    expect(screen.getByText("oi").closest(".justify-start")).not.toBeNull();
  });

  describe("o que o provedor muda numa Mensagem do fio (4.4.5) e a citação (4.4.2, 4.4.4)", () => {
    const base = (seq: number, direcao: Mensagem["direcao"], conteudo: string, extras: Partial<Mensagem> = {}): Mensagem => ({
      ...novaMensagem("cnv_suporte", "chn_suporte", seq, direcao, `2026-10-11T08:0${seq}:00.000Z`, conteudo),
      idExterno: `wamid.${seq}`,
      ...extras,
    });

    it("(5c) a Mensagem apagada no provedor mostra o marcador e NUNCA o conteúdo nem os anexos, e não oferece Responder", async () => {
      mensagensDaApi.cnv_suporte = [
        base(1, "recebida", "segredo que o Contato apagou", { marcacaoExclusao: { porQuem: "remetente_externo", em: "2026-10-11T08:05:00.000Z" } }),
        base(2, "enviada", "apaguei no celular", {
          marcacaoExclusao: { porQuem: "celular_do_canal", em: "2026-10-11T08:06:00.000Z" },
          anexos: [{ tipoDeMidia: "image/png", nome: "foto.png", baixado: true, objectKey: "k" }],
        }),
      ];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("Mensagem apagada pelo Contato")).toBeTruthy());
      expect(screen.getByText("Mensagem apagada no celular")).toBeTruthy();
      expect(screen.queryByText("segredo que o Contato apagou")).toBeNull();
      expect(screen.queryByText("apaguei no celular")).toBeNull();
      // O anexo da apagada nem é pedido à api: a tela não monta o player.
      expect(document.querySelector("img[alt='foto.png']")).toBeNull();
      expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/mensagens/cnv_suporte_m2/anexos/"))).toBe(false);
      expect(screen.queryByRole("button", { name: "Responder a esta Mensagem" })).toBeNull();
    });

    it("(5d) a reação vigente aparece embaixo da Mensagem, uma por autor, e a removida some", async () => {
      mensagensDaApi.cnv_suporte = [
        base(1, "enviada", "te mando o orçamento", {
          reacoes: [
            { autor: "contato", emoji: "👍", em: "2026-10-11T08:02:00.000Z" },
            { autor: "contato", emoji: "❤️", em: "2026-10-11T08:03:00.000Z" },
            { autor: "canal", emoji: "🙏", em: "2026-10-11T08:03:00.000Z" },
            { autor: "canal", emoji: "", em: "2026-10-11T08:04:00.000Z" },
          ],
        }),
      ];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("te mando o orçamento")).toBeTruthy());
      expect(screen.getByRole("img", { name: "O Contato reagiu com ❤️" })).toBeTruthy();
      expect(screen.queryByText("👍")).toBeNull();
      expect(screen.queryByText("🙏")).toBeNull();
    });

    it("(5e) a Mensagem que o Contato editou mostra o texto novo e a marca editada, com o de antes no title", async () => {
      mensagensDaApi.cnv_suporte = [
        base(1, "recebida", "chego às 15h", { edicoesExternas: [{ conteudoAnterior: "chego às 14h", em: "2026-10-11T08:02:00.000Z" }] }),
      ];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("chego às 15h")).toBeTruthy());
      expect(screen.queryByText("chego às 14h")).toBeNull();
      expect(screen.getByText("editada").getAttribute("title")).toBe("Antes: chego às 14h");
    });

    it("(5f) a Mensagem que responde a outra mostra o trecho dela; a citada que não está no fio vira “Mensagem anterior”, e a apagada nunca vaza", async () => {
      mensagensDaApi.cnv_suporte = [
        base(1, "enviada", "Qual o prazo?"),
        base(2, "recebida", "Cinco dias", { emRespostaAId: "cnv_suporte_m1" }),
        base(3, "recebida", "E o frete?", { emRespostaAId: "cnv_suporte_m9" }),
        base(4, "recebida", "Era sobre aquilo", { emRespostaAId: "cnv_suporte_m5" }),
        base(5, "recebida", "texto que sumiu", { marcacaoExclusao: { porQuem: "remetente_externo", em: "2026-10-11T08:07:00.000Z" } }),
      ];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("Cinco dias")).toBeTruthy());
      const citacoes = Array.from(document.querySelectorAll("[data-citacao]")).map((c) => c.textContent);
      expect(citacoes).toEqual(["AtendimentoQual o prazo?", "Mensagem anterior", "Ana SouzaMensagem apagada"]);
      expect(screen.queryByText("texto que sumiu")).toBeNull();
    });

    it("(5g) Responder (WhatsApp não oficial) põe a barra Respondendo a, e o envio leva emRespostaAId; Cancelar tira a citação", async () => {
      mensagensDaApi.cnv_suporte = [base(1, "recebida", "posso ligar amanhã?")];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("posso ligar amanhã?")).toBeTruthy());

      fireEvent.click(screen.getByRole("button", { name: "Responder a esta Mensagem" }));
      const barra = document.querySelector("[data-respondendo-a]") as HTMLElement;
      expect(barra.textContent).toContain("Respondendo a posso ligar amanhã?");
      fireEvent.click(screen.getByRole("button", { name: "Cancelar a citação" }));
      expect(document.querySelector("[data-respondendo-a]")).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Responder a esta Mensagem" }));
      fireEvent.change(compositor(), { target: { value: "pode, às 10h" } });
      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
      const dialogo = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
      await waitFor(() => expect(screen.getByText("pode, às 10h")).toBeTruthy());
      expect(gravacoes()).toEqual([
        { caminho: "/mensagens", metodo: "POST", corpo: { conversaId: "cnv_suporte", direcao: "enviada", conteudo: "pode, às 10h", emRespostaAId: "cnv_suporte_m1" } },
      ]);
      // A citação vale para UMA resposta: depois de enviar a barra some.
      expect(document.querySelector("[data-respondendo-a]")).toBeNull();
    });

    it("(5i) o WhatsApp desconectado aparece no fio, com o caminho para reconectar, e o envio é bloqueado dizendo por quê", async () => {
      canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_suporte" ? { ...c, conexao: "desconectada" as const } : c));
      mensagensDaApi.cnv_suporte = [base(1, "recebida", "oi, tudo bem?")];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("oi, tudo bem?")).toBeTruthy());
      const faixa = document.querySelector("[data-regra-do-canal]") as HTMLElement;
      expect(faixa.textContent).toContain("WhatsApp desconectado");
      expect(faixa.querySelector("[data-reconectar-canal]")?.getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes/canais/chn_suporte");

      fireEvent.change(compositor(), { target: { value: "alguém aí?" } });
      expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).toBe("true");
      expect(gravacoes()).toEqual([]);
    });

    it("(5j) o Canal que cai com a tela aberta passa a aparecer desconectado quando a lista de Canais é relida, e volta ao normal quando reconecta", async () => {
      mensagensDaApi.cnv_suporte = [base(1, "recebida", "oi")];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("oi")).toBeTruthy());
      expect(document.querySelector("[data-canal-desconectado]")).toBeNull();
      expect(document.querySelector("[data-reconectar-canal]")).toBeNull();

      // O que o `canal.mudou` do tempo real faz: revalida as chaves `/canais`.
      canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_suporte" ? { ...c, conexao: "desconectada" as const } : c));
      await act(async () => {
        await revalidador.revalidar?.("/canais");
      });
      await waitFor(() => expect(document.querySelector("[data-canal-desconectado]")).not.toBeNull());

      canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_suporte" ? { ...c, conexao: "conectada" as const } : c));
      await act(async () => {
        await revalidador.revalidar?.("/canais");
      });
      await waitFor(() => expect(document.querySelector("[data-canal-desconectado]")).toBeNull());
      expect(document.querySelector("[data-reconectar-canal]")).toBeNull();
    });

    it("(5h) a Mensagem sem id do provedor (ainda enviando) e as de Canais que não citam não oferecem Responder", async () => {
      mensagensDaApi.cnv_suporte = [base(1, "enviada", "ainda sem id", { idExterno: null, statusEntrega: "pendente" })];
      montar({ conversaId: "cnv_suporte" });
      await waitFor(() => expect(screen.getByText("ainda sem id")).toBeTruthy());
      expect(screen.queryByRole("button", { name: "Responder a esta Mensagem" })).toBeNull();

      cleanup();
      mensagensDaApi.cnv_comercial = [{ ...novaMensagem("cnv_comercial", "chn_comercial", 1, "recebida", "2026-10-10T10:00:00.000Z", "no oficial"), idExterno: "wamid.o" }];
      montar({ conversaId: "cnv_comercial" });
      await waitFor(() => expect(screen.getByText("no oficial")).toBeTruthy());
      expect(screen.queryByRole("button", { name: "Responder a esta Mensagem" })).toBeNull();
    });
  });

  it("(6) a Conversa que o fio segue vem de GET /conversas/:id: o Canal dela decide a aba mesmo sem a lista", async () => {
    // A Conversa pedida não está na lista do Contato (por exemplo, é de um Canal que o Contato não alcança agora).
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial").concat(novaConversa("cnv_so_por_id", "chn_comercial", { estado: "ativo" }));
    mensagensDaApi.cnv_so_por_id = [novaMensagem("cnv_so_por_id", "chn_comercial", 1, "recebida", "2026-10-13T10:00:00.000Z")];
    montar({ conversaId: "cnv_so_por_id" });
    await waitFor(() => expect(screen.getByText("cnv_so_por_id mensagem 1")).toBeTruthy());
    expect(canalAberto()).toContain("Comercial · WhatsApp oficial");
  });
});

describe("ConversationThread — o fio por Canal", () => {
  it("(7) um seletor por tipo: o WhatsApp junta os quatro WhatsApps no menu, e o do Canal aberto fica verde com o número embaixo", async () => {
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_suporte" ? { ...c, identificadorExterno: "+5511987654321" } : c));
    montar();
    await fioPronto("cnv_suporte mensagem");
    // Pedido do dono (2026-12-03): um seletor por TIPO, não uma aba por Canal; o Espaço tem WhatsApp e E-mail.
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(tiposNaBarra()).toEqual(["whatsapp", "email"]);
    // O WhatsApp é o do Canal aberto (o Suporte, conectado): verde, com o número embaixo, já no desenho de leitura.
    const whatsapp = seletorDe("WhatsApp");
    expect(whatsapp.getAttribute("aria-label")).toBe("WhatsApp: Suporte · WhatsApp não oficial, +55 11 98765-4321, conectado");
    expect(whatsapp.closest("[data-seletor-de-canal]")?.getAttribute("data-conectado")).toBe("true");
    expect(whatsapp.className).toContain("bg-[var(--sucesso-lavado)]");
    expect(whatsapp.textContent).toBe("WhatsApp+55 11 98765-4321");
    // O ícone do tipo no traço 1,5 do sistema (icone-do-canal.tsx).
    expect(whatsapp.querySelector("svg")?.getAttribute("stroke-width")).toBe("1.5");
    // O menu: os quatro WhatsApps do Espaço, na ordem da plataforma, com oficial ou não, e o aberto marcado.
    const itens = canaisNoMenu("WhatsApp");
    expect(itens.map(nomeDoItem)).toEqual(["Comercial SP", "Comercial", "Suporte", "Desligado"]);
    expect(itens.map((i) => i.getAttribute("aria-checked"))).toEqual(["false", "false", "true", "false"]);
    expect(itemDoCanal("WhatsApp", "Suporte").textContent).toContain("+55 11 98765-4321 · não oficial");
    expect(itemDoCanal("WhatsApp", "Comercial").textContent).toContain("· oficial");
    // O Desligado (sem Conversa, fora do ar) fica no menu, desligado, dizendo o que falta.
    const desligado = itemDoCanal("WhatsApp", "Desligado");
    expect(desligado.textContent).toContain("desconectado");
    expect(desligado.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(desligado.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Canal desconectado: reconecte para começar uma Conversa por ele.",
    );
  });

  it("(7b) o Canal de uma Conversa que o Contato não alcança mais fica no menu, desligado, dizendo o que falta; o seletor do tipo fica apagado", async () => {
    conversasDaApi = [...conversasDaApi, novaConversa("cnv_mail", "chn_mail", { ultimaRecebidaEm: "2026-10-01T10:00:00.000Z" })];
    montar();
    await fioPronto("cnv_suporte mensagem");
    const email = seletorDe("E-mail");
    expect(email.getAttribute("aria-label")).toBe("E-mail: escolher o Canal");
    expect(email.getAttribute("title")).toBe("Este Contato não tem E-mail.");
    expect(email.className).toContain("text-[var(--texto-4)]");
    const doEmail = itemDoCanal("E-mail", "contato@institutoigoralves.com.br");
    expect(doEmail.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(doEmail.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Este Contato não tem E-mail.");
    // Escolher o desligado não troca nada.
    fireEvent.click(doEmail);
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");

    cleanup();
    // O Canal escolhido no "Responder por" sem Conversa nenhuma vira o Canal aberto da barra.
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial" && c.id !== "cnv_mail");
    montar();
    await fioPronto("cnv_suporte mensagem");
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp oficial") as HTMLElement);
    await waitFor(() => expect(canalAberto()).toContain("Comercial · WhatsApp oficial"));
  });

  it("(7d) o Canal aberto com erro de conexão não fica verde: o número sai na cor de aviso, e o menu diz a conexão", async () => {
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_suporte" ? { ...c, conexao: "com_erro" as const } : c));
    // Sem pedido, o fio abriria noutro WhatsApp: a Conversa do Suporte é aberta pelo id, como a Caixa faz.
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    const whatsapp = seletorDe("WhatsApp");
    expect(whatsapp.getAttribute("aria-label")).toContain("com erro de conexão");
    expect(whatsapp.closest("[data-seletor-de-canal]")?.getAttribute("data-conectado")).toBe("false");
    expect(whatsapp.className).not.toContain("sucesso");
    const numero = [...whatsapp.querySelectorAll<HTMLElement>("span")].find((s) => s.className.includes("app-numero"));
    expect(numero?.style.color).toBe("var(--aviso)");
    // Com Conversa, o Canal caído continua escolhível (o histórico é dele): o menu só diz a conexão.
    const suporte = itemDoCanal("WhatsApp", "Suporte");
    expect(suporte.textContent).toContain("com erro de conexão");
    expect(suporte.getAttribute("aria-disabled")).toBeNull();
  });

  it("(7c) escolher outro WhatsApp no menu troca de Canal e de Conversa, sem gravar nada", async () => {
    const aoTrocar = vi.fn();
    montar({ onCanalChange: aoTrocar });
    await fioPronto("cnv_suporte mensagem");
    escolherCanal("WhatsApp", "Comercial");
    expect(aoTrocar).toHaveBeenCalledWith("chn_comercial");
    await waitFor(() => expect(canalAberto()).toContain("Comercial · WhatsApp oficial"));
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
    // O menu fecha na escolha.
    expect(screen.queryByRole("menu")).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it("(7e) as não lidas dos OUTROS Canais do Contato aparecem no seletor do tipo, na cor do Canal, e no menu; a aberta não conta", async () => {
    // Pedido do dono (2026-12-04): a pessoa escreveu no Comercial enquanto a Conversa do Suporte está aberta.
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, naoLidas: 3 } : c.id === "cnv_suporte" ? { ...c, naoLidas: 2 } : c));
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    const whatsapp = seletorDe("WhatsApp");
    expect(whatsapp.getAttribute("aria-label")).toMatch(/, 3 não lidas$/);
    expect(whatsapp.closest("[data-seletor-de-canal]")?.getAttribute("data-nao-lidas")).toBe("3");
    expect(whatsapp.querySelector("svg")?.getAttribute("style")).toContain("var(--canal-whatsapp)");
    const numero = [...whatsapp.querySelectorAll<HTMLElement>("span")].find((s) => s.textContent === "3");
    expect(numero?.style.color).toBe("var(--canal-whatsapp)");
    // No menu, o Comercial diz quantas faltam ler; o Suporte (aberto, que se lê ao abrir) não diz nada.
    expect(itemDoCanal("WhatsApp", "Comercial").textContent).toContain("3 não lidas");
    expect(itemDoCanal("WhatsApp", "Suporte").textContent).not.toContain("não lida");
    // O tipo sem Mensagem nova fica como era.
    expect(seletorDe("E-mail").closest("[data-seletor-de-canal]")?.hasAttribute("data-nao-lidas")).toBe(false);
  });

  it("(8) abre no Canal da última recebida; a linha de regra diz só a regra (a conexão simulada), sem repetir o Canal da barra", async () => {
    montar();
    await fioPronto("cnv_suporte mensagem");
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");
    const barra = document.querySelector<HTMLElement>("[data-regra-do-canal]");
    expect(barra).not.toBeNull();
    const dentro = within(barra as HTMLElement);
    expect(dentro.getByText("conexão simulada")).toBeTruthy();
    // O nome e o provedor já estão na barra de Canais (crm-16: o selo solto não dizia a que se referia).
    expect(dentro.queryByText("Suporte")).toBeNull();
    expect(dentro.queryByText("não oficial")).toBeNull();
    // A Conversa da aba é a do Canal da aba, não a de outro WhatsApp.
    expect(screen.queryByText("cnv_comercial mensagem 1")).toBeNull();
  });

  it("(8b) a linha de regra só existe quando há regra: um Canal conectado, sem janela e sem simulação não a tem", async () => {
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_suporte" ? { ...c, conexaoSimulada: false } : c));
    montar();
    await fioPronto("cnv_suporte mensagem");
    expect(document.querySelector("[data-regra-do-canal]")).toBeNull();
  });

  it("(9) o “Responder por” vale o Canal da última recebida e só oferece Canais conectados que alcançam o Contato", async () => {
    montar();
    await fioPronto("cnv_suporte mensagem");
    expect(respondePor().textContent).toContain("Suporte · WhatsApp não oficial");
    fireEvent.click(respondePor());
    const opcoes = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(opcoes.some((o) => o.includes("Comercial · WhatsApp oficial"))).toBe(true);
    expect(opcoes.some((o) => o.includes("Comercial SP · WhatsApp oficial"))).toBe(true);
    expect(opcoes.some((o) => o.includes("Suporte · WhatsApp não oficial"))).toBe(true);
    // Desconectado, de outro tipo ou sem Identificador do Contato: não é opção.
    expect(opcoes.some((o) => o.includes("Desligado"))).toBe(false);
    expect(opcoes.some((o) => o.includes("E-mail"))).toBe(false);
    expect(opcoes).toHaveLength(3);
    // O "Responder por" é compacto, numa linha, com o rótulo ao lado (crm-18).
    expect(respondePor().closest("[data-responder-por]")).not.toBeNull();
  });

  it("(10) trocar o “Responder por” muda a aba para a Conversa que já existe no outro Canal, sem gravar nada", async () => {
    montar();
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(respondePor());
    const opcao = screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp oficial");
    expect(opcao).toBeTruthy();
    fireEvent.click(opcao as HTMLElement);

    await waitFor(() => expect(canalAberto()).toContain("Comercial · WhatsApp oficial"));
    expect(screen.getByRole("status").textContent).toContain("Respondendo por Comercial · WhatsApp oficial.");
    // O fio passou a mostrar a Conversa de “Comercial”.
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
    // INV-CXE-04: trocar de aba não move nem cria Conversa.
    expect(gravacoes()).toEqual([]);
  });

  it("(11) numa aba por Canal a sequência é de um Canal só: nenhum separador “via …” no fio", async () => {
    montar();
    await fioPronto("cnv_suporte mensagem");
    const separadoresVia = screen.queryAllByRole("separator").filter((s) => s.textContent?.startsWith("via "));
    expect(separadoresVia).toHaveLength(0);
  });

  it("(12) a Mensagem sai pela Conversa do Canal da aba, não pela de outro WhatsApp", async () => {
    montar({ canalPreferidoId: "chn_comercial" });
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
    // Canal oficial e recebida há mais de 24 h: a janela fechou e só Mensagem de modelo sairia.
    // A regra é dita UMA vez (crm-16, crm-26): o aviso acima do campo diz o que falta; a linha de regra fica só com o
    // horário da janela, sem o tom de alerta e sem repetir o "só Mensagem de modelo".
    await waitFor(() => expect(document.querySelector("[data-aviso-do-compositor]")?.textContent).toContain("A janela de resposta expirou e este Canal não tem Mensagem de modelo aprovada"));
    // Terceira passada · P3-3 (U-083): sem modelo para enviar, o campo se desliga (aceitava a resposta inteira que não ia sair).
    expect(compositor().hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).toBe("true");
    expect(document.querySelector("[data-regra-do-canal]")?.textContent).toContain("Janela expirada");
    expect(document.querySelector("[data-regra-do-canal]")?.textContent).not.toContain("modelo");
    expect(document.querySelector("[data-regra-do-canal]")?.getAttribute("data-em-alerta")).toBeNull();

    // No Suporte (não oficial) não há janela: a Mensagem sai pela Conversa dele.
    escolherCanal("WhatsApp", "Suporte");
    await waitFor(() => expect(screen.getByText("cnv_suporte mensagem 1")).toBeTruthy());
    fireEvent.change(compositor(), { target: { value: "olá, pelo Suporte" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    // O diálogo de confirmação diz por qual Canal a Mensagem sai.
    expect(dialogo.textContent).toContain("Suporte · WhatsApp não oficial");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(gravacoes()[0]?.corpo).toMatchObject({ conversaId: "cnv_suporte", conteudo: "olá, pelo Suporte" });
  });

  it("(13) o Contato que nenhum Canal do Espaço alcança vê a frase do que falta", async () => {
    identificadoresDaApi = [identificador("telefone")];
    montar();
    await waitFor(() => expect(screen.getByText("Nenhum Canal deste Espaço alcança este Contato.")).toBeTruthy());
  });

  it("(14) um Contato que a api não conhece (404) não abre fio", async () => {
    rotaPadrao = async () => resposta(404, { ok: false, error: "Contato não encontrado." });
    montar();
    await waitFor(() => expect(screen.getByText("Contato não encontrado.")).toBeTruthy());
  });
});

/**
 * 5.2.1 — o fio da ficha da Tarefa fica PRESO à Conversa da Tarefa (`conversaFixaId`): a aba é a do Canal dela, a resposta
 * sai por ela, o "Responder por" só oferece os Canais da Lista e escolher outro Canal pede à ficha que troque o Canal DA
 * TAREFA (callback), em vez de só mudar a aba. Sem `conversaFixaId` nada disso vale (os casos (1) a (18) acima).
 */
describe("ConversationThread — preso à Conversa da Tarefa (5.2.1)", () => {
  const CANAIS_DA_LISTA = ["chn_suporte", "chn_comercial"];

  /** Os Canais que a barra oferece: com a Conversa da Tarefa, só o dela (o seletor do tipo, com ele só no menu). */
  const canaisDaBarra = () => {
    const nomes = canaisNoMenu("WhatsApp").map(nomeDoItem);
    fireEvent.click(seletorDe("WhatsApp"));
    return { tipos: tiposNaBarra(), nomes };
  };

  function montarDaTarefa(props: PropsDoFio = {}) {
    const aoTrocarCanalDaTarefa = vi.fn();
    montar({ conversaFixaId: "cnv_suporte", canaisDaListaIds: CANAIS_DA_LISTA, aoTrocarCanalDaTarefa, ...props });
    return aoTrocarCanalDaTarefa;
  }

  it("(19) a Mensagem sai pela Conversa da Tarefa, mesmo quando a tela pede outro Canal por fora", async () => {
    // A ficha ainda manda o Canal do resumo e uma preferência de outro Canal: a Conversa da Tarefa manda mais.
    montarDaTarefa({ canalSelecionado: "chn_comercial", canalPreferidoId: "chn_comercial" });
    await waitFor(() => expect(screen.getByText("cnv_suporte mensagem 1")).toBeTruthy());
    expect(screen.queryByText("cnv_comercial mensagem 1")).toBeNull();

    fireEvent.change(compositor(), { target: { value: "pela Conversa da Tarefa" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.textContent).toContain("Suporte · WhatsApp não oficial");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(gravacoes()[0]).toMatchObject({ caminho: "/mensagens", metodo: "POST", corpo: { conversaId: "cnv_suporte", conteudo: "pela Conversa da Tarefa" } });
  });

  it("(20) a barra tem só o Canal da Tarefa, e o “Responder por” só os Canais da Lista, com o da Tarefa marcado", async () => {
    montarDaTarefa();
    await fioPronto("cnv_suporte mensagem");
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");
    expect(canaisDaBarra()).toEqual({ tipos: ["whatsapp"], nomes: ["Suporte"] });

    expect(respondePor().textContent).toContain("Suporte · WhatsApp não oficial");
    fireEvent.click(respondePor());
    const opcoes = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    // “Comercial SP” é um WhatsApp conectado que alcança o Contato, mas não está na Lista.
    expect(opcoes.sort()).toEqual(["Comercial · WhatsApp oficial", "Suporte · WhatsApp não oficial"]);
  });

  it("(21) escolher outro Canal da Lista chama o callback da ficha e não muda de Canal nem grava nada", async () => {
    const aoTrocarCanalDaTarefa = montarDaTarefa();
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp oficial") as HTMLElement);

    expect(aoTrocarCanalDaTarefa).toHaveBeenCalledTimes(1);
    expect(aoTrocarCanalDaTarefa).toHaveBeenCalledWith("chn_comercial");
    // O fio segue na Conversa da Tarefa até a ficha trocar o Vínculo; nada foi enviado nem aberto.
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");
    expect(canaisDaBarra()).toEqual({ tipos: ["whatsapp"], nomes: ["Suporte"] });
    expect(screen.getByText("cnv_suporte mensagem 1")).toBeTruthy();
    expect(screen.queryByText(/Respondendo por/)).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it("(22) sem o callback da ficha não há o que escolher: o seletor teria só o Canal que a Tarefa já usa, e some (WP3, crm-18)", async () => {
    montar({ conversaFixaId: "cnv_suporte", canaisDaListaIds: CANAIS_DA_LISTA });
    await fioPronto("cnv_suporte mensagem");
    expect(screen.queryByRole("combobox", { name: "Responder por" })).toBeNull();
    // O fio continua preso à Conversa da Tarefa, com o Canal dela na barra.
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");
    expect(canaisDaBarra()).toEqual({ tipos: ["whatsapp"], nomes: ["Suporte"] });
  });

  it("(23) a Conversa da Tarefa que a api não acha (404) cai no fio comum: a barra inteira e o seletor de sempre", async () => {
    const aoTrocarCanalDaTarefa = montarDaTarefa({ conversaFixaId: "cnv_que_nao_existe" });
    // A barra do fio comum: os dois tipos do Espaço, e os quatro WhatsApps no menu.
    await waitFor(() => expect(tiposNaBarra()).toEqual(["whatsapp", "email"]));
    expect(canaisDaBarra().nomes).toHaveLength(4);
    fireEvent.click(respondePor());
    expect(screen.getAllByRole("option")).toHaveLength(3);
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp oficial") as HTMLElement);
    // Sem Conversa fixa, escolher o Canal é só trocar a aba (INV-CXE-04): o callback da Tarefa não é chamado.
    await waitFor(() => expect(canalAberto()).toContain("Comercial · WhatsApp oficial"));
    expect(aoTrocarCanalDaTarefa).not.toHaveBeenCalled();
  });
});

describe("ConversationThread — abrir a Conversa pelo fio com a primeira Mensagem (F14-D-07)", () => {
  /**
   * O Contato nunca falou em "Comercial": o Canal alcança, mas não há Conversa nele. Aqui o Canal é o NÃO oficial: no WhatsApp
   * oficial a empresa só abre a conversa com modelo aprovado (7.2.6), e esse caminho tem os testes dele mais abaixo.
   */
  function semConversaEmComercial() {
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial");
    delete mensagensDaApi.cnv_comercial;
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_comercial" ? { ...c, provedor: "whatsapp-nao-oficial" as const } : c));
  }

  async function irParaComercial(rotulo = "Comercial · WhatsApp oficial") {
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Responder por" })).toBeTruthy());
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === rotulo) as HTMLElement);
    await waitFor(() => expect(canalAberto()).toContain(rotulo));
  }

  async function enviarPeloFio(texto: string) {
    fireEvent.change(compositor(), { target: { value: texto } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
  }

  it("(17) sem Conversa no Canal escolhido o fio pede a “Primeira Mensagem”; Enviar chama POST /conversas e passa a mostrar a Conversa criada", async () => {
    semConversaEmComercial();
    const aberta = vi.fn();
    montar({ onConversaAberta: aberta });
    await irParaComercial("Comercial · WhatsApp não oficial");
    expect(screen.getByRole("textbox", { name: "Primeira Mensagem" })).toBeTruthy();
    expect(screen.getByText("Nenhuma Conversa em Comercial · WhatsApp não oficial.")).toBeTruthy();

    await enviarPeloFio("oi, aqui é do Comercial");

    await waitFor(() => expect(screen.getByText("oi, aqui é do Comercial")).toBeTruthy());
    expect(gravacoes()).toEqual([
      { caminho: "/conversas", metodo: "POST", corpo: { canalId: "chn_comercial", contatoId: CONTATO_ID, mensagem: { conteudo: "oi, aqui é do Comercial" } } },
    ]);
    expect(aberta).toHaveBeenCalledTimes(1);
    expect(aberta.mock.calls[0]?.[0]).toMatch(/^cnv_nova_/);
    // Depois da primeira, o campo volta a ser o de responder.
    expect(screen.getByRole("textbox", { name: /Escrever para/ })).toBeTruthy();
  });

  it("(18) com Conversa já aberta no par o fio a reaproveita: a Mensagem vai por POST /mensagens e nenhuma Conversa nasce", async () => {
    // A recebida de há uma hora: a janela de 24 h do Comercial (oficial) está aberta.
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: new Date(Date.now() - 3_600_000).toISOString() } : c));
    montar();
    await irParaComercial();
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
    expect(screen.queryByRole("textbox", { name: "Primeira Mensagem" })).toBeNull();
    expect(screen.queryByText(/Nenhuma Conversa em/)).toBeNull();

    await enviarPeloFio("na Conversa que já existe");

    await waitFor(() => expect(screen.getByText("na Conversa que já existe")).toBeTruthy());
    expect(gravacoes()).toEqual([
      { caminho: "/mensagens", metodo: "POST", corpo: { conversaId: "cnv_comercial", direcao: "enviada", conteudo: "na Conversa que já existe" } },
    ]);
  });

  it("(19) borda UCR-05: duas vezes Enviar na primeira Mensagem abre uma Conversa só", async () => {
    semConversaEmComercial();
    let solta: (() => void) | undefined;
    const segurada = new Promise<void>((resolve) => {
      solta = resolve;
    });
    const original = abrirNaApi;
    abrirNaApi = async (corpo) => {
      await segurada;
      return original(corpo);
    };
    montar();
    await irParaComercial("Comercial · WhatsApp não oficial");
    fireEvent.change(compositor(), { target: { value: "uma só" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar" });
    fireEvent.click(confirmar);
    fireEvent.click(confirmar);
    await act(async () => {
      solta?.();
      await segurada;
    });
    await waitFor(() => expect(screen.getByText("uma só")).toBeTruthy());
    expect(gravacoes().filter((g) => g.caminho === "/conversas")).toHaveLength(1);
  });

  it("(20) a recusa da api ao abrir a Conversa aparece no fio, o texto fica no campo e nenhuma Conversa passa a existir", async () => {
    semConversaEmComercial();
    abrirNaApi = async () => resposta(409, { ok: false, error: "Já existe uma Conversa aberta deste Contato neste Canal.", codigo: "CONVERSA_ABERTA_NO_PAR" });
    const aberta = vi.fn();
    montar({ onConversaAberta: aberta });
    await irParaComercial("Comercial · WhatsApp não oficial");
    await enviarPeloFio("tentativa");

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Já existe uma Conversa aberta deste Contato neste Canal."));
    expect((screen.getByRole("textbox", { name: "Primeira Mensagem" }) as HTMLTextAreaElement).value).toBe("tentativa");
    expect(aberta).not.toHaveBeenCalled();
    expect(screen.getByText("Nenhuma Conversa em Comercial · WhatsApp não oficial.")).toBeTruthy();
  });
});

describe("ConversationThread — Criar Tarefa numa Lista conversacional (14-16)", () => {
  async function criarPeloFio() {
    montar({ canalSelecionado: "chn_wpp" });
    // WP3: a Tarefa não é Canal: é um botão ao lado das abas, que abre o formulário no lugar do fio.
    await waitFor(() => expect(screen.getByRole("button", { name: "Nova Tarefa" })).toBeTruthy());
    expect(screen.queryByRole("tab", { name: "Tarefa" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nova Tarefa" }));
    expect(screen.getByRole("button", { name: "Nova Tarefa" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.change(screen.getByLabelText("Título da Tarefa"), { target: { value: "Retomar a matrícula" } });
    fireEvent.click(document.getElementById("lista-da-tarefa") as HTMLElement);
    fireEvent.click(screen.getByRole("option", { name: /Pós-venda/ }));
    fireEvent.click(screen.getByRole("button", { name: "Criar Tarefa" }));
  }

  it("(15) chama a rota com o Contato e o Canal da aba, sem Mensagem, e re-hidrata depois", async () => {
    criarTarefa.mockResolvedValue({ task: { id: "t_9", title: "Retomar a matrícula" }, conversa: { id: "cv_9", aberta: false } });
    await criarPeloFio();
    await waitFor(() => expect(screen.getByText("Tarefa criada com o Contato e atribuída a você.")).toBeTruthy());
    expect(criarTarefa).toHaveBeenCalledTimes(1);
    // O Tipo da Tarefa vem do seletor (o padrão da Lista); a Mensagem não vai: a Conversa do fio já está aberta.
    expect(criarTarefa.mock.calls[0]?.[0]).toMatchObject({
      listId: POS_VENDA_LIST_ID,
      contatoId: CONTATO_ID,
      canalId: "chn_wpp",
      title: "Retomar a matrícula",
    });
    expect(criarTarefa.mock.calls[0]?.[0]).not.toHaveProperty("mensagem");
    expect(rehidratar).toHaveBeenCalledTimes(1);
  });

  it("(16) a recusa da api (por exemplo, pedir a primeira Mensagem) aparece no fio e nada é re-hidratado", async () => {
    criarTarefa.mockRejectedValue(new ErroDeApi(400, "Escreva a primeira Mensagem.", { codigo: "VALOR_INVALIDO", campo: "mensagem" }));
    await criarPeloFio();
    await waitFor(() => expect(screen.getByText("Escreva a primeira Mensagem.")).toBeTruthy());
    expect(rehidratar).not.toHaveBeenCalled();
  });

  it("(16b) com o diálogo completo da tela (a Caixa), o botão Nova Tarefa o abre e o formulário curto não aparece (crm-55)", async () => {
    const aoCriarTarefa = vi.fn();
    montar({ canalSelecionado: "chn_wpp", aoCriarTarefa });
    await waitFor(() => expect(screen.getByRole("button", { name: "Criar Tarefa" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "Criar Tarefa" }).querySelector("svg")?.getAttribute("class") ?? "").toContain("lucide-list-plus");
    fireEvent.click(screen.getByRole("button", { name: "Criar Tarefa" }));
    expect(aoCriarTarefa).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Título da Tarefa")).toBeNull();
    expect(document.querySelector("[data-fio='mensagens']")).not.toBeNull();
  });

  it("(16c) a Reunião é um botão só quando o Contato tem uma: sem Reunião, nada de 'Meet' desligado na fileira", async () => {
    montar({ canalSelecionado: "chn_wpp" });
    await fioPronto("cnv_wpp mensagem");
    expect(screen.queryByRole("button", { name: /Reuni/ })).toBeNull();
    expect(screen.queryByText("Meet")).toBeNull();

    cleanup();
    // A call do seed (`tsk_call_ref`, em andamento) está ligada ao Negócio `deal_sdr_1`: com ele do Contato, a Reunião aparece.
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) =>
      new URL(url).pathname === "/negocios"
        ? resposta(200, { ok: true, itens: [{ id: "deal_sdr_1", titulo: "Full Face", valor: null, moeda: "BRL" }], total: 1 })
        : padrao(url, init);
    montar({ canalSelecionado: "chn_wpp" });
    const reuniao = await screen.findByRole("button", { name: "Reunião" });
    // O ponto "ao vivo" mora no canto do ícone, DENTRO do botão (solto ao lado parecia outro controle), e o estado vai
    // ao leitor de tela pela descrição da Dica.
    expect(reuniao.getAttribute("data-ao-vivo")).toBe("true");
    expect(reuniao.querySelector(".ponto-ao-vivo")).not.toBeNull();
    expect(document.getElementById(reuniao.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Em andamento");
    fireEvent.click(reuniao);
    expect(reuniao.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByText("Call do Full Face com Iallas").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /Participar agora/ }).getAttribute("href")).toBe("/crm/reunioes/tsk_call_ref");
  });
});

/**
 * WP3 — a nota interna é um MODO do compositor ("Mensagem" | "Nota interna") e grava uma Mensagem `interna` da Conversa
 * (`POST /mensagens`, `direcao: "interna"`), que aparece no fio para a equipe. A api só põe a `enviada` na fila de envio
 * (`servicos/crm/mensagens.ts`): a interna nunca sai da plataforma, por isso não pede confirmação. A nota do Contato
 * (`POST /contatos/:id/notas`) continua na ficha do Contato; o fio não a grava mais.
 */
describe("ConversationThread — Nota interna é Mensagem interna da Conversa, no fio (WP3)", () => {
  async function abrirNota() {
    montar({ canalSelecionado: "chn_wpp" });
    await fioPronto("cnv_wpp mensagem");
    expect(screen.queryByRole("tab", { name: "Nota interna" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
  }
  const campoDaNota = () => screen.getByLabelText("Nota interna") as HTMLTextAreaElement;
  const registrar = () => screen.getByRole("button", { name: "Registrar nota" });

  it("(21) registrar a nota grava POST /mensagens { direcao: 'interna' } uma vez, sem confirmação, e ela aparece no fio", async () => {
    await abrirNota();
    expect(screen.getByRole("button", { name: "Nota interna" }).getAttribute("aria-pressed")).toBe("true");
    // O fio continua à vista enquanto se escreve a nota (escritor-C-17).
    expect(document.querySelector("[data-fio='mensagens']")).not.toBeNull();
    fireEvent.change(campoDaNota(), { target: { value: "  Pediu retorno na sexta.  " } });
    fireEvent.click(registrar());

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Nota interna registrada no fio: só a equipe a vê."));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // O texto sai aparado; nada vai para as notas do Contato nem para o store.
    expect(gravacoes()).toEqual([{ caminho: "/mensagens", metodo: "POST", corpo: { conversaId: "cnv_wpp", direcao: "interna", conteudo: "Pediu retorno na sexta." } }]);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/notas"))).toBe(false);
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/operacoes/"))).toBe(false);
    expect(campoDaNota().value).toBe("");
    // A nota está no fio, no desenho de nota, do lado de quem atende.
    const fio = document.querySelector("[data-fio='mensagens']") as HTMLElement;
    await waitFor(() => expect(within(fio).getByText("Pediu retorno na sexta.")).toBeTruthy());
    const bolha = within(fio).getByText("Pediu retorno na sexta.").closest("[data-interna]") as HTMLElement;
    expect(bolha.textContent).toContain("Nota interna: só a equipe vê");
    expect(bolha.closest(".justify-end")).not.toBeNull();
  });

  it("(22) borda UCR-05: duplo clique em Registrar nota grava uma nota só", async () => {
    let solta: (() => void) | undefined;
    const segurada = new Promise<void>((resolve) => {
      solta = resolve;
    });
    const original = gravarMensagem;
    gravarMensagem = async (corpo) => {
      await segurada;
      return original(corpo);
    };
    await abrirNota();
    fireEvent.change(campoDaNota(), { target: { value: "uma só" } });
    const botao = registrar();
    fireEvent.click(botao);
    fireEvent.click(botao);
    fireEvent.submit(botao.closest("form") as HTMLFormElement);
    await act(async () => {
      solta?.();
      await segurada;
    });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Nota interna registrada"));
    expect(gravacoes().filter((g) => g.caminho === "/mensagens")).toHaveLength(1);
  });

  it("(23) borda UCR-05: nota só com espaços não chega à api e diz o que falta", async () => {
    await abrirNota();
    fireEvent.change(campoDaNota(), { target: { value: "   \n  " } });
    // O botão já vem desligado; o envio do formulário (Enter num leitor de tela, por exemplo) cai na mesma regra.
    expect(registrar().getAttribute("aria-disabled")).toBe("true");
    fireEvent.submit(registrar().closest("form") as HTMLFormElement);

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Escreva a nota antes de registrar."));
    expect(gravacoes()).toEqual([]);
  });

  it("(24) a recusa da api aparece no compositor, a nota continua no campo e nada é dado por registrado", async () => {
    gravarMensagem = async () => resposta(409, { ok: false, error: "Uma Conversa na lixeira não recebe Mensagem. Restaure-a antes.", codigo: "CONVERSA_NA_LIXEIRA" });
    await abrirNota();
    fireEvent.change(campoDaNota(), { target: { value: "vai ser recusada" } });
    fireEvent.click(registrar());

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Uma Conversa na lixeira não recebe Mensagem."));
    expect(campoDaNota().value).toBe("vai ser recusada");
    expect(screen.queryByText(/Nota interna registrada/)).toBeNull();
  });

  it("(24b) cada texto no seu lugar: a resposta digitada volta ao trocar para a nota e voltar, e a nota não vira título da Tarefa (crm-13, crm-14)", async () => {
    await abrirNota();
    fireEvent.change(campoDaNota(), { target: { value: "rascunho da nota" } });
    fireEvent.click(screen.getByRole("button", { name: "Mensagem" }));
    fireEvent.change(compositor(), { target: { value: "resposta pela metade" } });
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    expect(campoDaNota().value).toBe("rascunho da nota");
    fireEvent.click(screen.getByRole("button", { name: "Mensagem" }));
    expect((compositor() as HTMLTextAreaElement).value).toBe("resposta pela metade");

    fireEvent.click(screen.getByRole("button", { name: "Nova Tarefa" }));
    expect((screen.getByLabelText("Título da Tarefa") as HTMLInputElement).value).toBe("");
    expect(gravacoes()).toEqual([]);
  });

  it("(24c) na nota, as regras do Canal (janela, consentimento) e o Responder por não aparecem; sem Conversa não há nota", async () => {
    // O Comercial (oficial) com a janela fechada: a linha de regra aparece no modo Mensagem.
    montar({ canalPreferidoId: "chn_comercial" });
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
    expect(document.querySelector("[data-regra-do-canal]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    expect(document.querySelector("[data-regra-do-canal]")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Responder por" })).toBeNull();
    expect(document.querySelector("[data-modo-do-compositor='nota']")).not.toBeNull();

    cleanup();
    // Sem Conversa no Canal da aba, o compositor só escreve a primeira Mensagem: a nota é da Conversa.
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial");
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_comercial" ? { ...c, provedor: "whatsapp-nao-oficial" as const } : c));
    montar({ canalSelecionado: "chn_comercial" });
    await waitFor(() => expect(screen.getByText("Nenhuma Conversa em Comercial · WhatsApp não oficial.")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Nota interna" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Primeira Mensagem" })).toBeTruthy();
  });
});

describe("ConversationThread — o aviso de consentimento de marketing pela regra do CRM novo (15-25, 3.4.2)", () => {
  const AVISO = /não tem consentimento vigente para marketing neste Canal/;
  const MARKETING_ID = "cat_fin_mkt";

  function consentimento(extras: Partial<ConsentimentoDoContato>): ConsentimentoDoContato {
    return {
      id: `cns_${Math.random().toString(36).slice(2, 8)}`,
      contatoId: CONTATO_ID,
      finalidadeId: MARKETING_ID,
      tipoDeCanal: "whatsapp",
      decisao: "concedido",
      em: "2026-09-01T10:00:00.000Z",
      origem: "formulario",
      evidenciaMensagemId: null,
      registradoPor: "mem_thiago",
      registradoEm: "2026-09-01T10:00:00.000Z",
      ...extras,
    };
  }

  /**
   * WP3: o aviso só existe no Canal que TEM Mensagem de modelo (o WhatsApp oficial): é a regra do modelo de marketing.
   * O fio na aba do Comercial (oficial), com a janela aberta (recebida há uma hora), pronto e com os consentimentos lidos.
   */
  /** Um modelo de marketing aprovado e enviável no Canal oficial: é ele que o consentimento guarda. */
  const MODELO_DE_MARKETING: ModeloNaLista = {
    id: "m_mkt",
    canalId: "chn_comercial",
    idNoProvedor: "meta_m_mkt",
    nome: "promocao",
    idioma: "pt_BR",
    categoria: "marketing",
    estado: "aprovado",
    motivoDeRejeicao: null,
    componentes: [{ type: "BODY", text: "Olá {{1}}, temos novidades." }],
    quantidadeDeVariaveis: 1,
    sincronizadoEm: "2026-11-13T12:00:00.000Z",
    enviavel: true,
    motivoDeNaoEnviavel: null,
  };

  async function fioDoOficial(comModelo = true) {
    if (comModelo) modelosDaApi.chn_comercial = [MODELO_DE_MARKETING];
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: new Date(Date.now() - 3_600_000).toISOString() } : c));
    montar({ canalSelecionado: "chn_comercial" });
    await fioPronto("cnv_comercial mensagem");
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/consentimentos"))).toBe(true));
  }

  it("(25) consentimento de marketing revogado no tipo do Canal da aba: o aviso aparece, lido de GET /contatos/:id/consentimentos", async () => {
    consentimentosDaApi = [
      consentimento({ decisao: "concedido", em: "2026-08-01T10:00:00.000Z" }),
      consentimento({ decisao: "revogado", em: "2026-09-15T10:00:00.000Z", registradoEm: "2026-09-15T10:00:00.000Z" }),
    ];
    await fioDoOficial();
    await waitFor(() => expect(screen.getByText(AVISO)).toBeTruthy());
    // É aviso, não bloqueio: o texto livre dentro da janela continua saindo (marketing é só o modelo).
    fireEvent.change(compositor(), { target: { value: "oi" } });
    expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("(25c) no Canal oficial SEM modelo enviável o aviso também não aparece: não há modelo de marketing para guardar", async () => {
    consentimentosDaApi = [];
    await fioDoOficial(false);
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/canais/chn_comercial/modelos")).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it("(25b) no Canal sem Mensagem de modelo (o não oficial) o aviso nunca aparece, nem sem consentimento nenhum", async () => {
    consentimentosDaApi = [];
    montar({ canalSelecionado: "chn_suporte" });
    await fioPronto("cnv_suporte mensagem");
    await waitFor(() => expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/consentimentos"))).toBe(true));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it("(26) consentimento concedido (do tipo do Canal ou de “todos”): o aviso não aparece", async () => {
    consentimentosDaApi = [consentimento({ tipoDeCanal: "todos", decisao: "concedido" })];
    await fioDoOficial();
    // Dá um instante para o aviso aparecer, se fosse aparecer, depois de a leitura chegar.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it("(27) sem registro nenhum vale a regra de antes: sem consentimento vigente, o aviso aparece", async () => {
    consentimentosDaApi = [];
    await fioDoOficial();
    await waitFor(() => expect(screen.getByText(AVISO)).toBeTruthy());
  });

  it("(28) a revogação de OUTRO tipo de Canal não pesa neste: concedido no WhatsApp, revogado no Instagram, sem aviso na aba do WhatsApp", async () => {
    consentimentosDaApi = [
      consentimento({ tipoDeCanal: "whatsapp", decisao: "concedido", em: "2026-08-01T10:00:00.000Z" }),
      consentimento({ tipoDeCanal: "instagram", decisao: "revogado", em: "2026-09-15T10:00:00.000Z" }),
    ];
    await fioDoOficial();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it("(29) enquanto a leitura dos consentimentos não chegou (ou falhou) o fio não inventa aviso", async () => {
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if (new URL(url).pathname.endsWith("/consentimentos")) return resposta(500, { ok: false, error: "falhou" });
      return padrao(url, init);
    };
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: new Date(Date.now() - 3_600_000).toISOString() } : c));
    montar({ canalSelecionado: "chn_comercial" });
    await fioPronto("cnv_comercial mensagem");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(screen.queryByText(AVISO)).toBeNull();
  });
});

describe("ConversationThread — o estado de entrega de cada Mensagem enviada (16-11, 3.7.3)", () => {
  it("(30) a Mensagem enviada mostra o estado em palavras de produto, e a recebida e a interna não mostram nenhum", async () => {
    const [recebida, enviada] = mensagensDaApi.cnv_wpp as [Mensagem, Mensagem];
    mensagensDaApi.cnv_wpp = [recebida, { ...enviada, statusEntrega: "lida" }, { ...novaMensagem("cnv_wpp", "chn_wpp", 3, "interna", "2026-10-12T09:00:00.000Z"), statusEntrega: null }];
    montar({ conversaId: "cnv_wpp" });
    await fioPronto("cnv_wpp mensagem");
    const fio = within(document.querySelector("[data-fio='mensagens']") as HTMLElement);
    expect(fio.getAllByText("Lida")).toHaveLength(1);
    expect(fio.queryByText(/· lida/)).toBeNull();
  });

  it("(31) a que falhou mostra o motivo; Tentar de novo chama POST /mensagens/:id/reenviar e o fio passa a dizer Enviando…", async () => {
    const [recebida, enviada] = mensagensDaApi.cnv_wpp as [Mensagem, Mensagem];
    mensagensDaApi.cnv_wpp = [recebida, { ...enviada, statusEntrega: "falhou", motivoFalha: "Este número não tem WhatsApp." }];
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if ((init?.method ?? "GET") === "POST" && new URL(url).pathname === `/mensagens/${enviada.id}/reenviar`) {
        mensagensDaApi.cnv_wpp = [recebida, { ...enviada, statusEntrega: "pendente", motivoFalha: null }];
        return resposta(200, { ok: true, dados: { ...enviada, statusEntrega: "pendente", motivoFalha: null } });
      }
      return padrao(url, init);
    };
    montar({ conversaId: "cnv_wpp" });
    await fioPronto("cnv_wpp mensagem");
    expect(screen.getByText("Não enviada")).toBeTruthy();
    expect(screen.getByText("Este número não tem WhatsApp.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));

    await waitFor(() => expect(screen.queryByText("Não enviada")).toBeNull());
    expect(gravacoes()).toEqual([{ caminho: `/mensagens/${enviada.id}/reenviar`, metodo: "POST", corpo: undefined }]);
    expect(screen.getByText("Enviando…")).toBeTruthy();
  });
});

describe("ConversationThread — os anexos no fio (16-11, 3.9.5)", () => {
  const anexoDeVoz = { tipoDeMidia: "audio/ogg", nome: "voz.ogg", objectKey: "workspace/ws/voz.ogg", tamanhoBytes: 2048, baixado: true } as const;

  function comAnexos(anexos: Mensagem["anexos"], conteudo: string | null) {
    const [recebida] = mensagensDaApi.cnv_suporte as [Mensagem];
    mensagensDaApi.cnv_suporte = [{ ...recebida, anexos, conteudo }];
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if (/^\/mensagens\/[^/]+\/anexos\/\d+$/.test(new URL(url).pathname)) {
        return resposta(200, { ok: true, dados: { url: "https://armazem.test/voz?assinatura=1", expiraEm: "2026-11-09T20:05:00.000Z" } });
      }
      return padrao(url, init);
    };
  }

  it("(32) a Mensagem recebida com áudio mostra o player com a URL de GET /mensagens/:id/anexos/0, e a legenda como texto", async () => {
    comAnexos([anexoDeVoz], "ouça isto");
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(document.querySelector("[data-fio='mensagens'] audio")).not.toBeNull());
    const audio = document.querySelector("[data-fio='mensagens'] audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe("https://armazem.test/voz?assinatura=1");
    expect(screen.getByText("ouça isto")).toBeTruthy();
    expect(fetchMock.mock.calls.some((c) => String(c[0]) === `http://api/mensagens/cnv_suporte_m1/anexos/0`)).toBe(true);
  });

  it("(33) anexo que o provedor não entregou aparece como indisponível, sem sumir da Mensagem", async () => {
    comAnexos([{ tipoDeMidia: "image/jpeg", nome: "foto.jpg", referenciaExterna: "wamid-1", baixado: false }], null);
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(screen.getByText("Arquivo indisponível: o provedor não entregou este arquivo.")).toBeTruthy());
    expect(fetchMock.mock.calls.some((c) => /\/anexos\/\d+$/.test(String(c[0])))).toBe(false);
  });
});

describe("ConversationThread — o compositor anexa um arquivo de verdade (16-11, 3.9.5 / D-16-10)", () => {
  /** Um arquivo com o tamanho que o teste quiser, sem alocar os bytes. */
  function arquivo(nome: string, tipo: string, tamanho: number): File {
    const f = new File(["x"], nome, { type: tipo });
    Object.defineProperty(f, "size", { value: tamanho });
    return f;
  }

  const abrirAnexos = () => fireEvent.click(screen.getByRole("button", { name: "Anexar" }));
  const escolher = (categoria: string, f: File) => fireEvent.change(screen.getByLabelText(`Escolher ${categoria}`), { target: { files: [f] } });
  const confirmarEnvio = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
  };

  beforeEach(() => {
    enviarBytes.mockImplementation(async () => true);
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if ((init?.method ?? "GET") === "POST" && new URL(url).pathname === "/mensagens/anexos") {
        return resposta(200, { ok: true, dados: { submissionId: "sub_1", objectId: "obj_1", uploadUrl: "https://armazem.test/upload/obj_1" } });
      }
      return padrao(url, init);
    };
  });

  it("(34) WhatsApp: a barra oferece Imagem, Áudio, Vídeo e Documento, cada um com o accept dos tipos da categoria; Localização, Figurinha, Formulário e visualização única não aparecem", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    for (const nome of ["Imagem", "Áudio", "Vídeo", "Documento"]) expect(screen.getByRole("button", { name: new RegExp(`^${nome}`) })).toBeTruthy();
    for (const nome of [/Local/, /Figurinha/, /Formulário/, /Flow/, /Visualização única/]) expect(screen.queryByRole("button", { name: nome })).toBeNull();
    expect(screen.getByLabelText("Escolher imagem").getAttribute("accept")).toBe("image/jpeg,image/png,image/webp");
    expect(screen.getByLabelText("Escolher áudio").getAttribute("accept")).toBe("audio/ogg,audio/mpeg,audio/mp4,audio/aac");
    expect(screen.getByLabelText("Escolher documento").getAttribute("accept")).toContain("application/pdf");
    expect(screen.getByLabelText("Escolher documento").getAttribute("accept")).not.toContain("image/");
  });

  it("(35) foto.png sem texto: ticket, bytes ao bucket e POST /mensagens com anexos e conteudo vazio, nessa ordem; o arquivo sai do compositor", async () => {
    let vistoAntesDosBytes: string[] = [];
    enviarBytes.mockImplementation(async () => {
      vistoAntesDosBytes = gravacoes().map((g) => g.caminho);
      return true;
    });
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    escolher("imagem", arquivo("foto.png", "image/png", 2048));
    expect(screen.getByText("foto.png")).toBeTruthy();
    await confirmarEnvio();

    await waitFor(() => expect(gravacoes().map((g) => g.caminho)).toEqual(["/mensagens/anexos", "/mensagens"]));
    expect(vistoAntesDosBytes).toEqual(["/mensagens/anexos"]);
    expect(enviarBytes.mock.calls[0]?.[0]).toBe("https://armazem.test/upload/obj_1");
    expect(gravacoes()[0]?.corpo).toEqual({ conversaId: "cnv_suporte", nome: "foto.png", tipoDeMidia: "image/png", tamanhoBytes: 2048 });
    expect(gravacoes()[1]?.corpo).toEqual({ conversaId: "cnv_suporte", direcao: "enviada", conteudo: "", anexos: [{ submissionId: "sub_1", objectId: "obj_1" }] });
    await waitFor(() => expect(screen.queryByText("foto.png")).toBeNull());
    expect((compositor() as HTMLTextAreaElement).value).toBe("");
  });

  it("(36) o texto digitado vira a legenda do arquivo", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.change(compositor(), { target: { value: "o contrato" } });
    abrirAnexos();
    escolher("documento", arquivo("contrato.pdf", "application/pdf", 4096));
    await confirmarEnvio();
    await waitFor(() => expect(gravacoes().map((g) => g.caminho)).toEqual(["/mensagens/anexos", "/mensagens"]));
    expect(gravacoes()[1]?.corpo).toMatchObject({ conteudo: "o contrato", anexos: [{ submissionId: "sub_1", objectId: "obj_1" }] });
  });

  it("(37) áudio de 17 MB: “O arquivo passa de 16 MB.” e nenhum pedido à api", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    escolher("áudio", arquivo("longo.ogg", "audio/ogg", 17 * 1024 * 1024));
    expect(screen.getByRole("alert").textContent).toContain("O arquivo passa de 16 MB.");
    expect(screen.queryByText("longo.ogg")).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it("(38) documento de 26 MB passa de 25 MB, e um tipo que o Canal não envia é recusado antes de qualquer pedido", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    escolher("documento", arquivo("grande.pdf", "application/pdf", 26 * 1024 * 1024));
    expect(screen.getByRole("alert").textContent).toContain("O arquivo passa de 25 MB.");
    escolher("documento", arquivo("programa.exe", "application/x-msdownload", 1024));
    expect(screen.getByRole("alert").textContent).toContain("Este Canal não envia este tipo de arquivo.");
    expect(gravacoes()).toEqual([]);
  });

  it("(39) falha no envio ao bucket: mensagem de erro, nenhuma Mensagem gravada e o arquivo continua escolhido para tentar de novo", async () => {
    enviarBytes.mockImplementation(async () => false);
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    escolher("imagem", arquivo("foto.png", "image/png", 2048));
    await confirmarEnvio();

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("O arquivo não chegou ao armazenamento."));
    expect(gravacoes().map((g) => g.caminho)).toEqual(["/mensagens/anexos"]);
    expect(screen.getByText("foto.png")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("(40) a recusa da api ao pedir o ticket (422) aparece com a frase dela e o arquivo continua escolhido", async () => {
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if ((init?.method ?? "GET") === "POST" && new URL(url).pathname === "/mensagens/anexos") {
        return resposta(422, { ok: false, error: "Este Canal não envia este tipo de arquivo.", codigo: "TIPO_NAO_ENVIADO_PELO_CANAL" });
      }
      return padrao(url, init);
    };
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    escolher("imagem", arquivo("foto.png", "image/png", 2048));
    await confirmarEnvio();
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Este Canal não envia este tipo de arquivo."));
    expect(enviarBytes).not.toHaveBeenCalled();
    expect(screen.getByText("foto.png")).toBeTruthy();
  });

  it("(41) Remover tira o arquivo escolhido e o botão de enviar volta a pedir texto", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    escolher("imagem", arquivo("foto.png", "image/png", 2048));
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(screen.queryByText("foto.png")).toBeNull();
    expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("(42) nada no compositor pede o microfone: sem botão de gravar e getUserMedia nunca é chamado", async () => {
    const getUserMedia = vi.fn();
    vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    expect(screen.queryByRole("button", { name: /Gravar/ })).toBeNull();
    for (const botao of screen.getAllByRole("button")) {
      if (!(botao as HTMLButtonElement).disabled) expect(botao.getAttribute("title") ?? "").not.toMatch(/microfone|Gravar/i);
    }
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});

/**
 * 7.3.5 — a Mensagem de modelo no WhatsApp oficial. Fora da janela de 24 h e antes da primeira mensagem do Contato a empresa só
 * escreve com modelo aprovado: o compositor troca o texto livre pelo `SeletorDeModelo` (os modelos ENVIÁVEIS do Canal, a prévia e
 * um campo por variável, com `{{1}}` já com o primeiro nome) e o envio leva `modeloId` e `variaveis`, com o `conteudo` vazio.
 * Sem modelo enviável o compositor mantém o texto e se desliga dizendo que falta sincronizar ou aprovar modelos na Meta.
 */
describe("ConversationThread — Mensagem de modelo no WhatsApp oficial (7.3.5)", () => {
  function modelo(id: string, nome: string, extras: Partial<ModeloNaLista> = {}): ModeloNaLista {
    return {
      id,
      canalId: "chn_comercial",
      idNoProvedor: `meta_${id}`,
      nome,
      idioma: "pt_BR",
      categoria: "utilidade",
      estado: "aprovado",
      motivoDeRejeicao: null,
      componentes: [{ type: "BODY", text: "Olá {{1}}, seu pedido {{2}} saiu." }],
      quantidadeDeVariaveis: 2,
      sincronizadoEm: "2026-11-13T12:00:00.000Z",
      enviavel: true,
      motivoDeNaoEnviavel: null,
      ...extras,
    };
  }

  const seletor = () => document.querySelector("[data-seletor-de-modelo]");
  const botaoEnviar = () => screen.getByRole("button", { name: "Enviar" });
  const campoDaVariavel = (n: number) => screen.getByLabelText(new RegExp(`Variável \\{\\{${n}\\}\\}`)) as HTMLInputElement;

  async function escolherOModelo(nome: string) {
    fireEvent.click(screen.getByRole("combobox", { name: /Mensagem de modelo/ }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes(nome)) as HTMLElement);
  }

  /** A janela do Comercial (oficial) fechou: a recebida é de 2026-10-10, bem além das 24 h (o seed do teste). */
  async function noComercialComJanelaFechada() {
    montar({ canalPreferidoId: "chn_comercial" });
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
  }

  it("(1) janela fechada com modelo enviável: o seletor entra no lugar do texto livre, com {{1}} no primeiro nome do Contato e a prévia", async () => {
    modelosDaApi.chn_comercial = [modelo("m1", "pedido_saiu")];
    await noComercialComJanelaFechada();
    await waitFor(() => expect(seletor()).not.toBeNull());
    expect(screen.queryByRole("textbox", { name: /Escrever para/ })).toBeNull();
    // Sem escolher nada o envio está desligado e diz o que falta.
    expect(botaoEnviar().getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Escolha a Mensagem de modelo.");

    await escolherOModelo("pedido_saiu");
    expect(campoDaVariavel(1).value).toBe("Ana");
    expect(campoDaVariavel(2).value).toBe("");
    expect(document.querySelector("[data-previa-do-modelo]")?.textContent).toBe("Olá Ana, seu pedido {{2}} saiu.");
    // A variável vazia segura o envio e diz QUAL é.
    expect(botaoEnviar().getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Preencha a variável {{2}} do modelo.");

    fireEvent.change(campoDaVariavel(2), { target: { value: "1234" } });
    expect(document.querySelector("[data-previa-do-modelo]")?.textContent).toBe("Olá Ana, seu pedido 1234 saiu.");
    expect(botaoEnviar().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("(2) Enviar confirma com a prévia e grava POST /mensagens com modeloId e variaveis, o conteúdo vazio; depois o seletor volta ao começo", async () => {
    modelosDaApi.chn_comercial = [modelo("m1", "pedido_saiu")];
    await noComercialComJanelaFechada();
    await waitFor(() => expect(seletor()).not.toBeNull());
    await escolherOModelo("pedido_saiu");
    fireEvent.change(campoDaVariavel(2), { target: { value: "  1234 " } });

    fireEvent.click(botaoEnviar());
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.textContent).toContain("Olá Ana, seu pedido 1234 saiu.");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(gravacoes()[0]).toEqual({
      caminho: "/mensagens",
      metodo: "POST",
      corpo: { conversaId: "cnv_comercial", direcao: "enviada", conteudo: "", modeloId: "m1", variaveis: ["Ana", "1234"] },
    });
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Mensagem enviada."));
    // Reiniciado: nada escolhido de novo.
    expect(screen.getByRole("combobox", { name: /Mensagem de modelo/ }).textContent).toContain("Escolher o modelo");
  });

  it("(3) só os modelos ENVIÁVEIS aparecem para escolher: o que o CRM ainda não sabe preencher fica de fora (e só na ficha do Canal)", async () => {
    modelosDaApi.chn_comercial = [
      modelo("m1", "pedido_saiu"),
      modelo("m2", "com_imagem", { enviavel: false, motivoDeNaoEnviavel: "Modelo com cabeçalho de imagem." }),
      modelo("m3", "em_analise", { estado: "pendente", enviavel: false }),
    ];
    await noComercialComJanelaFechada();
    await waitFor(() => expect(seletor()).not.toBeNull());
    fireEvent.click(screen.getByRole("combobox", { name: /Mensagem de modelo/ }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("pedido_saiu")]);
  });

  it("(4) janela fechada SEM modelo enviável: o campo fica (desligado), o envio se desliga e diz que falta sincronizar ou aprovar modelos na Meta", async () => {
    modelosDaApi.chn_comercial = [modelo("m2", "com_imagem", { enviavel: false })];
    await noComercialComJanelaFechada();
    await waitFor(() => expect(document.body.textContent).toContain("Sincronize os modelos na ficha do Canal ou aprove um na Meta."));
    expect(seletor()).toBeNull();
    // Terceira passada · P3-3 (U-083): o campo continua no lugar (não vira o seletor), mas desligado: o texto não sairia.
    expect(compositor().hasAttribute("disabled")).toBe(true);
    expect(compositor().getAttribute("placeholder")).toBe("Sem Mensagem de modelo aprovada para enviar");
    expect(botaoEnviar().getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("A janela de resposta expirou e este Canal não tem Mensagem de modelo aprovada");
  });

  it("(5) janela ABERTA: o texto livre segue livre, mesmo com modelos no Canal", async () => {
    modelosDaApi.chn_comercial = [modelo("m1", "pedido_saiu")];
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: new Date(Date.now() - 3_600_000).toISOString() } : c));
    await noComercialComJanelaFechada();
    expect(compositor()).toBeTruthy();
    expect(seletor()).toBeNull();
    fireEvent.change(compositor(), { target: { value: "texto livre" } });
    expect(botaoEnviar().getAttribute("aria-disabled")).not.toBe("true");
  });

  it("(6) sem nenhuma Conversa no Canal oficial (antes da primeira mensagem do Contato): o seletor abre a Conversa com POST /conversas e o modelo", async () => {
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial");
    delete mensagensDaApi.cnv_comercial;
    modelosDaApi.chn_comercial = [modelo("m1", "pedido_saiu")];
    const aberta = vi.fn();
    montar({ onConversaAberta: aberta });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Responder por" })).toBeTruthy());
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp oficial") as HTMLElement);
    await waitFor(() => expect(seletor()).not.toBeNull());
    expect(screen.queryByRole("textbox", { name: "Primeira Mensagem" })).toBeNull();

    await escolherOModelo("pedido_saiu");
    fireEvent.change(campoDaVariavel(2), { target: { value: "99" } });
    fireEvent.click(botaoEnviar());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(aberta).toHaveBeenCalledTimes(1));
    expect(gravacoes()).toEqual([
      { caminho: "/conversas", metodo: "POST", corpo: { canalId: "chn_comercial", contatoId: CONTATO_ID, mensagem: { conteudo: "", modeloId: "m1", variaveis: ["Ana", "99"] } } },
    ]);
  });

  it("(7) antes da primeira Mensagem do Contato e sem modelo enviável: não dá para começar a Conversa, e diz como resolver", async () => {
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial");
    delete mensagensDaApi.cnv_comercial;
    montar();
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Responder por" })).toBeTruthy());
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp oficial") as HTMLElement);
    // U-064: Mensagem e Conversa com maiúscula, como no glossário.
    await waitFor(() => expect(document.body.textContent).toContain("O Contato ainda não mandou Mensagem por este Canal e ele não tem Mensagem de modelo aprovada: não dá para começar a Conversa."));
    expect(document.body.textContent).toContain("Sincronize os modelos na ficha do Canal ou aprove um na Meta.");
    expect(seletor()).toBeNull();
  });

  it("(8) a recusa de variável da api (400, campo variaveis) aparece junto do campo, e o que foi preenchido fica", async () => {
    modelosDaApi.chn_comercial = [modelo("m1", "pedido_saiu")];
    gravarMensagem = async () => resposta(400, { ok: false, error: "A variável {{2}} não pode ter quebra de linha nem tabulação.", codigo: "VALOR_INVALIDO", campo: "variaveis" });
    await noComercialComJanelaFechada();
    await waitFor(() => expect(seletor()).not.toBeNull());
    await escolherOModelo("pedido_saiu");
    fireEvent.change(campoDaVariavel(2), { target: { value: "1234" } });
    fireEvent.click(botaoEnviar());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(seletor()?.textContent).toContain("não pode ter quebra de linha nem tabulação"));
    expect(campoDaVariavel(2).value).toBe("1234");
    expect(campoDaVariavel(1).value).toBe("Ana");
  });

  it("(9) a recusa JANELA_EXPIRADA da api traz os modelos: o seletor aparece mesmo quando a leitura deles falhou e o fio achava a janela aberta", async () => {
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: new Date(Date.now() - 3_600_000).toISOString() } : c));
    const antes = rotaPadrao;
    // A leitura dos modelos cai (500): o fio não sabe de nenhum modelo.
    rotaPadrao = async (url, init) => (/\/modelos$/.test(new URL(url).pathname) ? resposta(500, { ok: false, error: "fora do ar" }) : antes(url, init));
    gravarMensagem = async () =>
      resposta(409, {
        ok: false,
        error: "A janela de resposta deste Canal expirou. Só é possível enviar uma Mensagem de modelo aprovada.",
        codigo: "JANELA_EXPIRADA",
        campo: "modelo",
        modelos: [modelo("m1", "pedido_saiu")],
      });
    await noComercialComJanelaFechada();
    fireEvent.change(compositor(), { target: { value: "oi" } });
    fireEvent.click(botaoEnviar());
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(seletor()).not.toBeNull());
    expect(screen.getByRole("alert").textContent).toContain("A janela de resposta deste Canal expirou.");
    await escolherOModelo("pedido_saiu");
    expect(campoDaVariavel(1).value).toBe("Ana");
  });

  it("(10) o Canal NÃO oficial nunca mostra o seletor nem pede modelos à api", async () => {
    modelosDaApi.chn_suporte = [modelo("m9", "nao_deveria_aparecer", { canalId: "chn_suporte" })];
    montar({ canalPreferidoId: "chn_suporte" });
    await waitFor(() => expect(screen.getByText("cnv_suporte mensagem 1")).toBeTruthy());
    expect(compositor()).toBeTruthy();
    expect(seletor()).toBeNull();
    const pediuModelosDoSuporte = fetchMock.mock.calls.some((c) => new URL(String(c[0])).pathname === "/canais/chn_suporte/modelos");
    expect(pediuModelosDoSuporte).toBe(false);
  });
});

describe("ConversationThread — o e-mail leva assunto, cópia e cópia oculta ao servidor (17-15, D-17-19)", () => {
  const confirmarEnvio = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
  };

  beforeEach(() => {
    // Só o e-mail alcança este Contato: o fio abre direto na Conversa de e-mail.
    identificadoresDaApi = [identificador("email")];
    conversasDaApi = [novaConversa("cnv_mail", "chn_mail", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = {
      cnv_mail: [
        { ...novaMensagem("cnv_mail", "chn_mail", 1, "recebida", "2026-10-11T09:00:00.000Z", "Preciso do pedido."), assunto: "Pedido 42" },
      ],
    };
  });

  it("(43) mostra Assunto já preenchido com “Re: Pedido 42”; Para, Cópia e Cópia oculta ficam montados atrás do Cc/Cco", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    expect((screen.getByLabelText("Assunto") as HTMLInputElement).value).toBe("Re: Pedido 42");
    for (const nome of ["Para", "Cópia", "Cópia oculta"]) expect(screen.getByLabelText(nome)).toBeTruthy();
    // WP3 (crm-29): os três são raros e ficam escondidos até o Cc/Cco; o Assunto fica à vista.
    const ccCco = screen.getByRole("button", { name: "Cc/Cco" });
    expect(ccCco.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("textbox", { name: "Cópia" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Assunto" })).toBeTruthy();
    fireEvent.click(ccCco);
    expect(ccCco.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("textbox", { name: "Cópia" })).toBeTruthy();
    // Só o e-mail: sem outro Canal que alcance o Contato, o "Responder por" não tem o que escolher e some.
    expect(screen.queryByRole("combobox", { name: "Responder por" })).toBeNull();
  });

  it("(44) o envio leva assunto e enderecosAdicionais ao POST /mensagens; o sucesso limpa texto e cópias e mantém o assunto", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    fireEvent.change(compositor(), { target: { value: "Segue." } });
    fireEvent.change(screen.getByLabelText("Cópia"), { target: { value: "socio@empresa.com" } });
    fireEvent.change(screen.getByLabelText("Cópia oculta"), { target: { value: "diretoria@empresa.com" } });
    await confirmarEnvio();

    await waitFor(() => expect(gravacoes().map((g) => g.caminho)).toEqual(["/mensagens"]));
    expect(gravacoes()[0]?.corpo).toEqual({
      conversaId: "cnv_mail",
      direcao: "enviada",
      conteudo: "Segue.",
      assunto: "Re: Pedido 42",
      enderecosAdicionais: [
        { tipo: "copia", endereco: "socio@empresa.com" },
        { tipo: "copiaOculta", endereco: "diretoria@empresa.com" },
      ],
    });
    await waitFor(() => expect((compositor() as HTMLTextAreaElement).value).toBe(""));
    expect((screen.getByLabelText("Cópia") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Cópia oculta") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Assunto") as HTMLInputElement).value).toBe("Re: Pedido 42");
  });

  it("(45) cada campo aceita vários endereços separados por vírgula ou ponto e vírgula, e o assunto editado é o que sai", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    fireEvent.change(compositor(), { target: { value: "Segue." } });
    fireEvent.change(screen.getByLabelText("Assunto"), { target: { value: "Outro assunto" } });
    fireEvent.change(screen.getByLabelText("Para"), { target: { value: "a@empresa.com; b@empresa.com" } });
    fireEvent.change(screen.getByLabelText("Cópia"), { target: { value: "C@Empresa.com, d@empresa.com," } });
    await confirmarEnvio();

    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    expect(gravacoes()[0]?.corpo).toMatchObject({
      assunto: "Outro assunto",
      enderecosAdicionais: [
        { tipo: "para", endereco: "a@empresa.com" },
        { tipo: "para", endereco: "b@empresa.com" },
        { tipo: "copia", endereco: "c@empresa.com" },
        { tipo: "copia", endereco: "d@empresa.com" },
      ],
    });
  });

  it("(46) endereço inválido em Cópia: “Confira o endereço: x@” ao lado do campo e nada é enviado", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    fireEvent.change(compositor(), { target: { value: "Segue." } });
    fireEvent.change(screen.getByLabelText("Cópia"), { target: { value: "socio@empresa.com, x@" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(screen.getByText("Confira o endereço: x@")).toBeTruthy());
    expect(screen.getByLabelText("Cópia").getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(gravacoes()).toEqual([]);
    // Corrigir o campo tira o aviso e libera o envio.
    fireEvent.change(screen.getByLabelText("Cópia"), { target: { value: "socio@empresa.com" } });
    expect(screen.queryByText("Confira o endereço: x@")).toBeNull();
    await confirmarEnvio();
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
  });

  it("(47) no WhatsApp nenhum dos quatro campos aparece", async () => {
    identificadoresDaApi = [identificador("whatsapp")];
    conversasDaApi = [novaConversa("cnv_suporte", "chn_suporte", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_suporte: [novaMensagem("cnv_suporte", "chn_suporte", 1, "recebida", "2026-10-11T09:00:00.000Z")] };
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    for (const nome of ["Assunto", "Para", "Cópia", "Cópia oculta"]) expect(screen.queryByLabelText(nome)).toBeNull();
  });
});

describe("ConversationThread — o e-mail leva até 10 arquivos e 20 MB; os outros Canais, um (17-15, D-17-18)", () => {
  /** Um arquivo com o tamanho que o teste quiser, sem alocar os bytes. */
  function arquivo(nome: string, tipo: string, tamanho: number): File {
    const f = new File(["x"], nome, { type: tipo });
    Object.defineProperty(f, "size", { value: tamanho });
    return f;
  }
  const MB = 1024 * 1024;
  const PDF = "application/pdf";
  const abrirAnexos = () => fireEvent.click(screen.getByRole("button", { name: "Anexar" }));
  const escolher = (categoria: string, ...fs: File[]) => fireEvent.change(screen.getByLabelText(`Escolher ${categoria}`), { target: { files: fs } });
  const confirmarEnvio = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar" }));
  };
  const FRASE_20_MB = "O e-mail passa de 20 MB: muitos servidores recusam.";

  beforeEach(() => {
    identificadoresDaApi = [identificador("email")];
    conversasDaApi = [novaConversa("cnv_mail", "chn_mail", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_mail: [{ ...novaMensagem("cnv_mail", "chn_mail", 1, "recebida", "2026-10-11T09:00:00.000Z", "Preciso do pedido."), assunto: "Pedido 42" }] };
    enviarBytes.mockImplementation(async () => true);
    let proximo = 0;
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if ((init?.method ?? "GET") === "POST" && new URL(url).pathname === "/mensagens/anexos") {
        proximo += 1;
        return resposta(200, { ok: true, dados: { submissionId: `sub_${proximo}`, objectId: `obj_${proximo}`, uploadUrl: `https://armazem.test/upload/obj_${proximo}` } });
      }
      return padrao(url, init);
    };
  });

  it("(48) três arquivos (PDF, CSV e PNG): os três na barra, cada um removível; o envio sobe um por um e manda `anexos` de três itens", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    fireEvent.change(compositor(), { target: { value: "Segue." } });
    abrirAnexos();
    expect(screen.getByLabelText("Escolher documento").hasAttribute("multiple")).toBe(true);
    escolher("documento", arquivo("contrato.pdf", PDF, 2048), arquivo("dados.csv", "text/csv", 1024));
    escolher("imagem", arquivo("foto.png", "image/png", 4096));
    for (const nome of ["contrato.pdf", "dados.csv", "foto.png"]) expect(screen.getByText(nome)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Remover / })).toHaveLength(3);

    // Tirar um e voltar a pôr: a lista é editável antes do envio.
    fireEvent.click(screen.getByRole("button", { name: "Remover dados.csv" }));
    expect(screen.queryByText("dados.csv")).toBeNull();
    escolher("documento", arquivo("dados.csv", "text/csv", 1024));
    await confirmarEnvio();

    await waitFor(() => expect(gravacoes().map((g) => g.caminho)).toEqual(["/mensagens/anexos", "/mensagens/anexos", "/mensagens/anexos", "/mensagens"]));
    expect(enviarBytes).toHaveBeenCalledTimes(3);
    expect(enviarBytes.mock.calls.map((c) => c[0])).toEqual(["https://armazem.test/upload/obj_1", "https://armazem.test/upload/obj_2", "https://armazem.test/upload/obj_3"]);
    expect(gravacoes().slice(0, 3).map((g) => (g.corpo as { nome: string }).nome)).toEqual(["contrato.pdf", "foto.png", "dados.csv"]);
    expect(gravacoes()[3]?.corpo).toMatchObject({
      conversaId: "cnv_mail",
      conteudo: "Segue.",
      anexos: [
        { submissionId: "sub_1", objectId: "obj_1" },
        { submissionId: "sub_2", objectId: "obj_2" },
        { submissionId: "sub_3", objectId: "obj_3" },
      ],
    });
    await waitFor(() => expect(screen.queryByText("contrato.pdf")).toBeNull());
  });

  it("(49) arquivos que somam 21 MB: a frase do teto aparece e nenhum pedido sai; o que cabe continua escolhido", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    abrirAnexos();
    escolher("documento", arquivo("a.pdf", PDF, 11 * MB), arquivo("b.pdf", PDF, 10 * MB));
    expect(screen.getByRole("alert").textContent).toContain(FRASE_20_MB);
    expect(screen.getByText("a.pdf")).toBeTruthy();
    expect(screen.queryByText("b.pdf")).toBeNull();
    expect(gravacoes()).toEqual([]);
    expect(enviarBytes).not.toHaveBeenCalled();
  });

  it("(50) o 11º arquivo: “Um e-mail leva até 10 arquivos.”", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    abrirAnexos();
    escolher("documento", ...Array.from({ length: 10 }, (_, i) => arquivo(`doc${i + 1}.pdf`, PDF, 1024)));
    expect(screen.getAllByRole("button", { name: /^Remover / })).toHaveLength(10);
    escolher("documento", arquivo("doc11.pdf", PDF, 1024));
    expect(screen.getByRole("alert").textContent).toContain("Um e-mail leva até 10 arquivos.");
    expect(screen.queryByText("doc11.pdf")).toBeNull();
    expect(gravacoes()).toEqual([]);
  });

  it("(51) falha no bucket no segundo arquivo: nada é gravado, a lista inteira continua para tentar de novo e o envio seguinte sobe tudo", async () => {
    let chamadas = 0;
    enviarBytes.mockImplementation(async () => {
      chamadas += 1;
      return chamadas !== 2;
    });
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    fireEvent.change(compositor(), { target: { value: "Segue." } });
    abrirAnexos();
    escolher("documento", arquivo("a.pdf", PDF, 1024), arquivo("b.pdf", PDF, 1024), arquivo("c.pdf", PDF, 1024));
    await confirmarEnvio();

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("O arquivo não chegou ao armazenamento."));
    expect(gravacoes().map((g) => g.caminho)).not.toContain("/mensagens");
    for (const nome of ["a.pdf", "b.pdf", "c.pdf"]) expect(screen.getByText(nome)).toBeTruthy();

    await confirmarEnvio();
    await waitFor(() => expect(gravacoes().map((g) => g.caminho)).toContain("/mensagens"));
    expect(gravacoes().at(-1)?.corpo).toMatchObject({ anexos: [{ objectId: expect.any(String) }, { objectId: expect.any(String) }, { objectId: expect.any(String) }] });
  });

  it("(52) 20 MB exatos passam; um byte a mais já é recusado, sem nenhum pedido à api", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    abrirAnexos();
    escolher("documento", arquivo("a.pdf", PDF, 10 * MB), arquivo("b.pdf", PDF, 10 * MB));
    expect(screen.queryByRole("alert")).toBeNull();
    // 20 MB exatos passam; um byte a mais não.
    escolher("documento", arquivo("c.pdf", PDF, 1));
    expect(screen.getByRole("alert").textContent).toContain(FRASE_20_MB);
    expect(gravacoes()).toEqual([]);
  });

  it("(53) WhatsApp: o seletor continua com um arquivo (sem `multiple`) e o segundo substitui o primeiro", async () => {
    identificadoresDaApi = [identificador("whatsapp")];
    conversasDaApi = [novaConversa("cnv_suporte", "chn_suporte", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_suporte: [novaMensagem("cnv_suporte", "chn_suporte", 1, "recebida", "2026-10-11T09:00:00.000Z")] };
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    abrirAnexos();
    expect(screen.getByLabelText("Escolher imagem").hasAttribute("multiple")).toBe(false);
    escolher("imagem", arquivo("um.png", "image/png", 1024));
    escolher("imagem", arquivo("dois.png", "image/png", 1024));
    expect(screen.queryByText("um.png")).toBeNull();
    expect(screen.getByText("dois.png")).toBeTruthy();
    // No WhatsApp o botão segue chamado só “Remover” (o fluxo de hoje não muda).
    expect(screen.getByRole("button", { name: "Remover" })).toBeTruthy();
  });
});

describe("ConversationThread — o fio do e-mail mostra assunto, cópias, quem escreveu e o e-mail formatado numa moldura isolada (17-15, D-17-13)", () => {
  const fio = () => document.querySelector("[data-fio='mensagens']") as HTMLElement;
  const doEmail = (seq: number, direcao: Mensagem["direcao"], extras: Partial<Mensagem> = {}): Mensagem => ({
    ...novaMensagem("cnv_mail", "chn_mail", seq, direcao, `2026-10-11T0${seq}:00:00.000Z`, `texto do e-mail ${seq}`),
    ...extras,
  });
  const quadros = () => fio().querySelectorAll("iframe");
  const pediuCorpoHtml = () => fetchMock.mock.calls.some((c) => /\/corpo-html$/.test(String(c[0])));

  beforeEach(() => {
    identificadoresDaApi = [identificador("email")];
    conversasDaApi = [novaConversa("cnv_mail", "chn_mail", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_mail: [doEmail(1, "recebida", { assunto: "Pedido 42", enderecosAdicionais: [{ tipo: "copia", endereco: "socio@empresa.com" }] })] };
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      const html = /^\/mensagens\/([^/]+)\/corpo-html$/.exec(alvo.pathname);
      if ((init?.method ?? "GET") === "GET" && html) return resposta(200, { ok: true, dados: { html: "<p>Veja <b>oi</b></p>" } });
      return padrao(url, init);
    };
  });

  it("(54) a recebida mostra “Assunto: …” e “Cópia: …” acima do texto; a enviada mostra também a cópia oculta e “Para”", async () => {
    mensagensDaApi.cnv_mail = [
      doEmail(1, "recebida", { assunto: "Pedido 42", enderecosAdicionais: [{ tipo: "copia", endereco: "socio@empresa.com" }] }),
      doEmail(2, "enviada", {
        assunto: "Re: Pedido 42",
        enderecosAdicionais: [
          { tipo: "para", endereco: "financeiro@empresa.com" },
          { tipo: "copiaOculta", endereco: "diretoria@empresa.com" },
        ],
      }),
    ];
    montar({ conversaId: "cnv_mail" });
    await fioPronto("texto do e-mail 1");
    expect(within(fio()).getByText("Assunto: Pedido 42")).toBeTruthy();
    expect(within(fio()).getByText("Cópia: socio@empresa.com")).toBeTruthy();
    expect(within(fio()).getByText("Assunto: Re: Pedido 42")).toBeTruthy();
    expect(within(fio()).getByText("Para: financeiro@empresa.com")).toBeTruthy();
    expect(within(fio()).getByText("Cópia oculta: diretoria@empresa.com")).toBeTruthy();
    // O assunto vem ANTES do texto na bolha.
    const bolha = within(fio()).getByText("Assunto: Pedido 42").closest(".app-base") as HTMLElement;
    expect(bolha.textContent?.indexOf("Assunto: Pedido 42")).toBeLessThan(bolha.textContent?.indexOf("texto do e-mail 1") ?? -1);
  });

  it("(55) a Mensagem com corpoHtml tem “Ver e-mail formatado”; clicar pede o HTML e abre a moldura isolada, e o <b> não entra no DOM da aplicação", async () => {
    mensagensDaApi.cnv_mail = [doEmail(1, "recebida", { corpoHtml: { objectKey: "workspace/ws/entrada/m1.html", tamanhoBytes: 40 } })];
    montar({ conversaId: "cnv_mail" });
    await fioPronto("texto do e-mail 1");
    expect(pediuCorpoHtml()).toBe(false);
    fireEvent.click(within(fio()).getByRole("button", { name: "Ver e-mail formatado" }));

    await waitFor(() => expect(quadros()).toHaveLength(1));
    expect(fetchMock.mock.calls.some((c) => String(c[0]) === "http://api/mensagens/cnv_mail_m1/corpo-html")).toBe(true);
    const quadro = quadros()[0] as HTMLIFrameElement;
    expect(quadro.getAttribute("sandbox")).toBe("");
    expect(quadro.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(quadro.getAttribute("title")).toBe("E-mail formatado");
    expect(quadro.getAttribute("srcdoc")?.startsWith('<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'">')).toBe(true);
    expect(quadro.getAttribute("srcdoc")).toContain("<b>oi</b>");
    expect(document.querySelector("b")).toBeNull();
  });

  it("(56) sem corpoHtml o botão não aparece e nada é pedido", async () => {
    montar({ conversaId: "cnv_mail" });
    await fioPronto("texto do e-mail 1");
    expect(screen.queryByRole("button", { name: "Ver e-mail formatado" })).toBeNull();
    expect(pediuCorpoHtml()).toBe(false);
  });

  it("(57) quem escreveu que não é o Contato da Conversa aparece como “De: …”; o próprio Contato não", async () => {
    mensagensDaApi.cnv_mail = [
      doEmail(1, "recebida", { remetenteExterno: "Ana@Exemplo.com" }),
      doEmail(2, "recebida", { remetenteExterno: "colega@empresa.com" }),
    ];
    montar({ conversaId: "cnv_mail" });
    await fioPronto("texto do e-mail 1");
    expect(within(fio()).getByText("De: colega@empresa.com")).toBeTruthy();
    expect(within(fio()).queryByText(/^De: ana@exemplo\.com$/i)).toBeNull();
    expect(within(fio()).getAllByText(/^De: /)).toHaveLength(1);
  });

  it("(58) no WhatsApp nada disso aparece: nem assunto, nem “De:”, nem e-mail formatado", async () => {
    identificadoresDaApi = [identificador("whatsapp")];
    conversasDaApi = [novaConversa("cnv_suporte", "chn_suporte", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = {
      cnv_suporte: [
        { ...novaMensagem("cnv_suporte", "chn_suporte", 1, "recebida", "2026-10-11T09:00:00.000Z"), remetenteExterno: "5511888880000", corpoHtml: { objectKey: "workspace/ws/entrada/x.html", tamanhoBytes: 1 } },
      ],
    };
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    expect(within(fio()).queryByText(/^Assunto:/)).toBeNull();
    expect(within(fio()).queryByText(/^De:/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Ver e-mail formatado" })).toBeNull();
  });
});

/** As não lidas da Caixa, lidas no MESMO cache do fio: o que a lista mostraria ao lado. */
function NaoLidasNaLista() {
  const lista = useConversas({ naoLidas: true });
  const item = lista.data?.itens.find((c) => c.id === "cnv_suporte");
  return <output data-testid="na-lista">{item ? String(item.naoLidas) : "-"}</output>;
}

describe("ConversationThread — ler, enviar e o desenho do WP3", () => {
  /** As vezes que a lista da Caixa (a do probe) foi pedida à api. */
  const pedidosDaListaDeNaoLidas = () =>
    fetchMock.mock.calls.filter((c) => {
      const alvo = new URL(String(c[0]));
      return (((c[1] as RequestInit | undefined)?.method ?? "GET") === "GET" && alvo.pathname === "/conversas" && alvo.searchParams.get("naoLidas") === "true");
    }).length;

  it("(59) abrir o fio marca a Conversa como lida até a última recebida, uma vez, e zera o contador da lista em cache sem relê-la", async () => {
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_suporte" ? { ...c, naoLidas: 2 } : c));
    const marcacoes: unknown[] = [];
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      if ((init?.method ?? "GET") === "PUT" && alvo.pathname === "/conversas/cnv_suporte/marcacao") {
        marcacoes.push(JSON.parse(String(init?.body)));
        return resposta(200, { ok: true, dados: { estrela: false, lidaAte: "2026-10-11T09:00:00.000Z" } });
      }
      return padrao(url, init);
    };
    montar({ conversaId: "cnv_suporte" }, <NaoLidasNaLista />);
    await waitFor(() => expect(screen.getByTestId("na-lista").textContent).toBe("2"));
    await fioPronto("cnv_suporte mensagem");

    // Até a recebida MAIS RECENTE do fio (a das 09:00), nunca o relógio do navegador.
    await waitFor(() => expect(marcacoes).toEqual([{ lidaAte: "2026-10-11T09:00:00.000Z" }]));
    const pedidosAntes = pedidosDaListaDeNaoLidas();
    // O contador da lista zera na hora, sem uma ida nova à api para a lista.
    await waitFor(() => expect(screen.getByTestId("na-lista").textContent).toBe("0"));
    expect(pedidosDaListaDeNaoLidas()).toBe(pedidosAntes);

    // Re-renderizar não marca de novo; uma recebida nova, sim, até ela.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(marcacoes).toHaveLength(1);
    mensagensDaApi.cnv_suporte = [...(mensagensDaApi.cnv_suporte ?? []), novaMensagem("cnv_suporte", "chn_suporte", 3, "recebida", "2026-10-11T10:00:00.000Z")];
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_suporte" ? { ...c, naoLidas: 1, ultimaRecebidaEm: "2026-10-11T10:00:00.000Z" } : c));
    await act(async () => {
      await revalidador.revalidar?.("/mensagens");
      await revalidador.revalidar?.("/conversas");
    });
    await waitFor(() => expect(marcacoes).toEqual([{ lidaAte: "2026-10-11T09:00:00.000Z" }, { lidaAte: "2026-10-11T10:00:00.000Z" }]));
  });

  it("(59b) numa Conversa de mais de 200 Mensagens, só a ÚLTIMA página marca: a primeira, ainda à vista enquanto a outra carrega, não leva o lidaAte para trás", async () => {
    const instante = (n: number) => new Date(Date.parse("2026-10-01T00:00:00.000Z") + n * 60_000).toISOString();
    mensagensDaApi.cnv_suporte = Array.from({ length: 250 }, (_, i) => novaMensagem("cnv_suporte", "chn_suporte", i + 1, i % 2 === 0 ? "recebida" : "enviada", instante(i + 1)));
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_suporte" ? { ...c, naoLidas: 3 } : c));
    const marcacoes: Array<{ lidaAte: string }> = [];
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      const alvo = new URL(url);
      const metodo = init?.method ?? "GET";
      if (metodo === "PUT" && alvo.pathname === "/conversas/cnv_suporte/marcacao") {
        marcacoes.push(JSON.parse(String(init?.body)) as { lidaAte: string });
        return resposta(200, { ok: true, dados: { estrela: false, lidaAte: null } });
      }
      // A api pagina de verdade: `limite` e `deslocamento` recortam o fio.
      if (metodo === "GET" && alvo.pathname === "/mensagens" && alvo.searchParams.get("conversaId") === "cnv_suporte") {
        const todas = mensagensDaApi.cnv_suporte ?? [];
        const de = Number(alvo.searchParams.get("deslocamento") ?? 0);
        const ate = de + Number(alvo.searchParams.get("limite") ?? 50);
        return resposta(200, { ok: true, itens: todas.slice(de, ate), total: todas.length });
      }
      return padrao(url, init);
    };
    montar({ conversaId: "cnv_suporte" });
    // A última recebida é a 249ª (as ímpares de índice par são recebidas).
    await waitFor(() => expect(marcacoes).toEqual([{ lidaAte: instante(249) }]));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(marcacoes).toEqual([{ lidaAte: instante(249) }]);
  });

  it("(60) a Conversa sem não lidas para o Membro não grava nada ao abrir", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(gravacoes()).toEqual([]);
  });

  it("(61) com a aba do navegador escondida nada é lido; ao voltar à vista, a Conversa é marcada", async () => {
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_suporte" ? { ...c, naoLidas: 1 } : c));
    const visibilidade = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    try {
      montar({ conversaId: "cnv_suporte" });
      await fioPronto("cnv_suporte mensagem");
      await act(async () => {
        await new Promise((r) => setTimeout(r, 30));
      });
      expect(gravacoes().filter((g) => g.metodo === "PUT")).toEqual([]);
      visibilidade.mockReturnValue("visible");
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await waitFor(() => expect(gravacoes().filter((g) => g.metodo === "PUT").map((g) => g.caminho)).toEqual(["/conversas/cnv_suporte/marcacao"]));
    } finally {
      visibilidade.mockRestore();
    }
  });

  it("(62) Enter pede a confirmação com o foco no Enviar: o segundo Enter envia (a confirmação de §12 continua)", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.change(compositor(), { target: { value: "rápido" } });
    fireEvent.keyDown(compositor(), { key: "Enter" });
    const dialogo = await screen.findByRole("alertdialog");
    const enviar = within(dialogo).getByRole("button", { name: "Enviar" });
    await waitFor(() => expect(document.activeElement).toBe(enviar));
    // Enter num botão focado é o clique dele.
    fireEvent.click(enviar);
    await waitFor(() => expect(gravacoes()).toEqual([{ caminho: "/mensagens", metodo: "POST", corpo: { conversaId: "cnv_suporte", direcao: "enviada", conteudo: "rápido" } }]));
  });

  it("(63) a bolha encolhe e quebra a URL longa do e-mail em vez de atravessar a tela (crm-28)", async () => {
    const url = `https://exemplo.com/novidades?utm_campaign=digest_email&utm_medium=${"a".repeat(240)}`;
    mensagensDaApi.cnv_suporte = [novaMensagem("cnv_suporte", "chn_suporte", 1, "recebida", "2026-10-11T09:00:00.000Z", url)];
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(screen.getByText(url)).toBeTruthy());
    const bolha = screen.getByText(url).closest(".app-base") as HTMLElement;
    expect(bolha.className).toContain("min-w-0");
    expect(bolha.className).toContain("[overflow-wrap:anywhere]");
  });

  it("(64) Instagram com a janela fechada: a regra aparece acima do campo ANTES de digitar, o Enviar diz o mesmo e a nota continua possível", async () => {
    identificadoresDaApi = [identificador("instagram")];
    canaisDaApi = [novoCanal("chn_ig", "Loja", "instagram-graph", "conectada", "2026-01-05T09:00:00.000Z")];
    conversasDaApi = [novaConversa("cnv_ig", "chn_ig", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_ig: [novaMensagem("cnv_ig", "chn_ig", 1, "recebida", "2026-10-11T09:00:00.000Z", "oi pelo direct")] };
    montar({ conversaId: "cnv_ig" });
    await waitFor(() => expect(screen.getByText("oi pelo direct")).toBeTruthy());
    const frase = "Passaram 24 h desde a última mensagem do Contato: só ele pode reabrir a conversa.";
    // escritor-C-19: dito antes de a pessoa escrever a resposta inteira, não só no title do botão depois.
    expect(document.querySelector("[data-aviso-do-compositor]")?.textContent).toBe(frase);
    const enviar = screen.getByRole("button", { name: "Enviar" });
    expect(enviar.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(enviar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(frase);
    // Terceira passada · P3-3 (U-083): o campo também se desliga (aceitava texto livre que não ia sair), descrito pelo
    // aviso, e diz por dentro o que falta; a tecla do compositor não o alcança nem é anunciada nele.
    const campo = compositor();
    expect(campo.hasAttribute("disabled")).toBe(true);
    // Sem o verbo "reabrir": na Conversa resolvida, o "Reabrir" do cabeçalho (U-107) reabre o atendimento e fica ligado.
    expect(campo.getAttribute("placeholder")).toBe("Aguardando o Contato escrever");
    expect(campo.getAttribute("placeholder")).not.toMatch(/reabr/i);
    expect(document.getElementById(campo.getAttribute("aria-describedby") ?? "")?.textContent).toBe(frase);
    expect(campo.hasAttribute("aria-keyshortcuts")).toBe(false);
    // crm-16: a linha da janela não fala de modelo, que o Instagram não tem; e o aviso de consentimento não existe aqui.
    const regra = document.querySelector("[data-regra-do-canal]")?.textContent ?? "";
    expect(regra).toContain("Janela expirada");
    expect(regra).not.toContain("modelo");
    expect(document.querySelector("[data-aviso='consentimento-de-marketing']")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    expect(screen.getByLabelText("Nota interna")).toBeTruthy();
    expect(document.querySelector("[data-aviso-do-compositor]")).toBeNull();
  });

  it("(64b) Terceira passada · P3-3 (U-083): no WhatsApp oficial com a janela fechada e sem modelo, numa Conversa que já existe, o campo se desliga e guarda o rascunho", async () => {
    // Com a janela aberta (a recebida de há uma hora), a pessoa começa a resposta e sai da Conversa.
    const recente = new Date(Date.now() - 3_600_000).toISOString();
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: recente } : c));
    montar({ conversaId: "cnv_comercial" });
    await fioPronto("cnv_comercial mensagem");
    expect(compositor().hasAttribute("disabled")).toBe(false);
    fireEvent.change(compositor(), { target: { value: "resposta pela metade" } });
    cleanup();

    // Ao voltar, a janela fechou (a recebida é de outubro) e o Canal não tem Mensagem de modelo aprovada.
    conversasDaApi = conversasDaApi.map((c) => (c.id === "cnv_comercial" ? { ...c, ultimaRecebidaEm: "2026-10-10T10:00:00.000Z" } : c));
    montar({ conversaId: "cnv_comercial" });
    await fioPronto("cnv_comercial mensagem");
    await waitFor(() => expect(document.querySelector("[data-aviso-do-compositor]")?.textContent).toContain("A janela de resposta expirou e este Canal não tem Mensagem de modelo aprovada"));
    const campo = compositor() as HTMLTextAreaElement;
    expect(campo.hasAttribute("disabled")).toBe(true);
    expect(campo.getAttribute("placeholder")).toBe("Sem Mensagem de modelo aprovada para enviar");
    expect(document.getElementById(campo.getAttribute("aria-describedby") ?? "")?.hasAttribute("data-aviso-do-compositor")).toBe(true);
    expect(campo.hasAttribute("aria-keyshortcuts")).toBe(false);
    // O que se escreveu não se perde: fica no campo desligado e volta a valer quando o Contato escrever.
    expect(campo.value).toBe("resposta pela metade");
    expect(screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("(64c) Terceira passada · P3-3 (U-083): onde só sai Mensagem de modelo, o campo fica desligado enquanto os modelos carregam, e não se desliga depois com o foco dentro", async () => {
    let soltarModelos: (() => void) | undefined;
    const modelosSegurados = new Promise<void>((resolve) => {
      soltarModelos = resolve;
    });
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) => {
      if (/\/canais\/chn_comercial\/modelos$/.test(new URL(url).pathname)) await modelosSegurados;
      return padrao(url, init);
    };
    montar({ conversaId: "cnv_comercial" });
    await fioPronto("cnv_comercial mensagem");
    // A janela do oficial fechou e os modelos ainda não chegaram: o texto livre não sairia de jeito nenhum.
    expect(compositor().hasAttribute("disabled")).toBe(true);
    expect(compositor().getAttribute("placeholder")).toBe("Carregando as Mensagens de modelo…");
    expect(document.querySelector("[data-aviso-do-compositor]")).toBeNull();

    // Sem modelo enviável: continua desligado, agora com o porquê.
    await act(async () => {
      soltarModelos?.();
      await modelosSegurados;
    });
    await waitFor(() => expect(compositor().getAttribute("placeholder")).toBe("Sem Mensagem de modelo aprovada para enviar"));
    expect(compositor().hasAttribute("disabled")).toBe(true);
  });

  it("(65) CHANNEL_ICON continua exportado do fio: um desenho por tipo de Canal, no traço 1,5 do sistema", () => {
    expect(Object.keys(CHANNEL_ICON).sort()).toEqual(["chatDoSite", "email", "instagram", "linkedin", "whatsapp"]);
    const { container } = render(
      <>
        {(["whatsapp", "email", "instagram", "chatDoSite"] as const).map((tipo) => {
          const IconeDoTipo = CHANNEL_ICON[tipo];
          return <IconeDoTipo key={tipo} className="size-[var(--icone-xs)]" />;
        })}
      </>,
    );
    const desenhos = Array.from(container.querySelectorAll("svg"));
    expect(desenhos).toHaveLength(4);
    for (const svg of desenhos) {
      expect(svg.getAttribute("stroke-width")).toBe("1.5");
      expect(svg.getAttribute("aria-hidden")).toBe("true");
      // A medida é a da classe de quem chama: o token do `<Icone>` não passa por cima.
      expect(svg.getAttribute("class")).toContain("size-[var(--icone-xs)]");
      expect((svg as unknown as HTMLElement).style.width).toBe("");
    }
  });
});

/** O cache SWR do fio, lido por fora (por efeito: a sonda nunca escreve no render). */
const sondaDoCache: { cache?: { get(chave: string): { readonly data?: unknown } | undefined } } = {};
function LerOCache() {
  const { cache } = useSWRConfig();
  useEffect(() => {
    sondaDoCache.cache = cache;
  }, [cache]);
  return null;
}

/** Um Contato que fala por WhatsApp e tem Instagram, mas nunca escreveu pelo Instagram: lá não há Conversa. */
function instagramSemConversa() {
  identificadoresDaApi = [identificador("whatsapp"), identificador("instagram")];
  canaisDaApi = [...canaisDaApi, novoCanal("chn_ig", "Loja", "instagram-graph", "conectada", "2026-01-05T09:00:00.000Z")];
}

describe("ConversationThread — a revisão do WP3", () => {
  it("(66) a resposta e a nota escritas voltam quando o fio remonta (na Caixa, trocar de aba navega); enviar apaga a resposta", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.change(compositor(), { target: { value: "resposta pela metade" } });
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    fireEvent.change(screen.getByLabelText("Nota interna"), { target: { value: "nota pela metade" } });

    // A tela navegou e voltou: outro fio, a mesma Conversa (o C7, texto digitado perdido, era isto).
    cleanup();
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    expect((compositor() as HTMLTextAreaElement).value).toBe("resposta pela metade");
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    expect((screen.getByLabelText("Nota interna") as HTMLTextAreaElement).value).toBe("nota pela metade");
    fireEvent.click(screen.getByRole("button", { name: "Mensagem" }));

    // Enviada, a resposta sai também do guardado: a próxima montagem começa vazia.
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    cleanup();
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    expect((compositor() as HTMLTextAreaElement).value).toBe("");
  });

  it("(67) no e-mail, o Assunto editado e a Cópia voltam quando o fio remonta (o Cc/Cco abre sozinho); o envio limpa a cópia e fica o assunto", async () => {
    identificadoresDaApi = [identificador("email")];
    conversasDaApi = [novaConversa("cnv_mail", "chn_mail", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_mail: [{ ...novaMensagem("cnv_mail", "chn_mail", 1, "recebida", "2026-10-11T09:00:00.000Z", "Preciso do pedido."), assunto: "Pedido 42" }] };
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    fireEvent.change(screen.getByLabelText("Assunto"), { target: { value: "Pedido 42 (urgente)" } });
    fireEvent.change(screen.getByLabelText("Cópia"), { target: { value: "financeiro@exemplo.com" } });

    cleanup();
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    expect((screen.getByLabelText("Assunto") as HTMLInputElement).value).toBe("Pedido 42 (urgente)");
    expect((screen.getByLabelText("Cópia") as HTMLInputElement).value).toBe("financeiro@exemplo.com");
    expect(screen.getByRole("button", { name: /Cc\/Cco/ }).getAttribute("aria-expanded")).toBe("true");

    fireEvent.change(compositor(), { target: { value: "segue o pedido" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(gravacoes()).toHaveLength(1));
    cleanup();
    montar({ conversaId: "cnv_mail" });
    await fioPronto("Preciso do pedido");
    expect((screen.getByLabelText("Cópia") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Assunto") as HTMLInputElement).value).toBe("Pedido 42 (urgente)");
  });

  it("(68) o Canal escolhido pelo teclado no menu da barra devolve o foco ao seletor do tipo quando a tela navega e o fio remonta", async () => {
    const aoTrocar = vi.fn();
    montar({ canalSelecionado: "chn_suporte", onCanalChange: aoTrocar });
    await fioPronto("cnv_suporte mensagem");
    const whatsapp = seletorDe("WhatsApp");
    act(() => whatsapp.focus());
    // A seta para baixo abre o menu com o foco no primeiro Canal; mais uma, o Comercial; Enter é o clique nativo do item.
    fireEvent.keyDown(whatsapp, { key: "ArrowDown" });
    await waitFor(() => expect(nomeDoItem(document.activeElement as HTMLElement)).toBe("Comercial SP"));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });
    expect(nomeDoItem(document.activeElement as HTMLElement)).toBe("Comercial");
    fireEvent.click(document.activeElement as HTMLElement);
    expect(aoTrocar).toHaveBeenCalledWith("chn_comercial");

    // A tela navegou até a Conversa daquele Canal: o fio de antes some, o novo monta e devolve o foco ao seletor.
    cleanup();
    montar({ canalSelecionado: "chn_comercial", onCanalChange: aoTrocar });
    await waitFor(() => expect(screen.getByText("cnv_comercial mensagem 1")).toBeTruthy());
    await waitFor(() => expect(document.activeElement).toBe(seletorDe("WhatsApp")));
    expect(canalAberto()).toContain("Comercial · WhatsApp oficial");
  });

  it("(69) escolher no 'Responder por' leva o foco ao campo de escrever do Canal escolhido", async () => {
    // Terceira passada · P3-3 (U-083): o Comercial é o não oficial aqui. No oficial com a janela fechada e sem modelo o
    // campo se desliga (a tecla e o foco o pulam), e o caso provaria o foco num campo que não recebe texto.
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_comercial" ? { ...c, provedor: "whatsapp-nao-oficial" as const } : c));
    montar();
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp não oficial") as HTMLElement);
    await waitFor(() => expect(canalAberto()).toContain("Comercial · WhatsApp não oficial"));
    await waitFor(() => expect(document.activeElement).toBe(compositor()));
    expect(compositor().hasAttribute("disabled")).toBe(false);
  });

  it("(70) o pedido de foco da tela (a ação rápida do Canal atual) volta da nota a Mensagem, fecha a Reunião e põe o foco no campo", async () => {
    // A call do seed (em andamento) ligada a um Negócio do Contato: a Reunião existe.
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) =>
      new URL(url).pathname === "/negocios" ? resposta(200, { ok: true, itens: [{ id: "deal_sdr_1", titulo: "Full Face", valor: null, moeda: "BRL" }], total: 1 }) : padrao(url, init);
    const { rerender } = montar({ conversaId: "cnv_suporte", pedidoDeFoco: 0 });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    expect(screen.queryByRole("textbox", { name: /Escrever para/ })).toBeNull();

    rerender(arvoreDoFio({ conversaId: "cnv_suporte", pedidoDeFoco: 1 }));
    await waitFor(() => expect(document.activeElement).toBe(compositor()));
    expect(screen.getByRole("button", { name: "Mensagem" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(await screen.findByRole("button", { name: "Reunião" }));
    expect(document.querySelector("[data-fio='mensagens']")).toBeNull();
    rerender(arvoreDoFio({ conversaId: "cnv_suporte", pedidoDeFoco: 2 }));
    await waitFor(() => expect(document.activeElement).toBe(compositor()));
    expect(document.querySelector("[data-fio='mensagens']")).not.toBeNull();
  });

  it("(71) no Instagram sem Conversa o vazio não promete o envio: só o Contato começa, o campo fica desligado e o '+' diz por quê", async () => {
    instagramSemConversa();
    montar({ canalSelecionado: "chn_ig" });
    await waitFor(() => expect(screen.getByText(/^Nenhuma Conversa em Loja/)).toBeTruthy());
    // Uma instrução só na tela: o vazio e o aviso acima do campo dizem a mesma regra.
    expect(screen.getByText("A Conversa nasce quando o Contato escrever por este Canal.")).toBeTruthy();
    expect(screen.queryByText(/com a sua primeira Mensagem/)).toBeNull();
    expect(document.querySelector("[data-aviso-do-compositor]")?.textContent).toBe(FRASE_SO_RESPONDE);
    const campo = screen.getByRole("textbox", { name: "Primeira Mensagem" });
    expect(campo.hasAttribute("disabled")).toBe(true);
    expect(document.getElementById(campo.getAttribute("aria-describedby") ?? "")?.textContent).toBe(FRASE_SO_RESPONDE);
    // §10: o "+" fica focável e diz por quê, em vez do `disabled` mudo com "Anexar" no balão.
    const anexar = screen.getByRole("button", { name: "Anexar" });
    expect(anexar.getAttribute("aria-disabled")).toBe("true");
    expect(anexar.hasAttribute("disabled")).toBe(false);
    expect(document.getElementById(anexar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Abra a Conversa com uma Mensagem antes de anexar um arquivo.",
    );
    fireEvent.click(anexar);
    expect(screen.queryByRole("button", { name: /^Imagem/ })).toBeNull();
  });

  it("(72) no 'Responder por', o Instagram em que o Contato nunca escreveu fica desligado com a frase do domínio", async () => {
    instagramSemConversa();
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(respondePor());
    const doInstagram = screen.getAllByRole("option").find((o) => o.textContent?.startsWith("Loja")) as HTMLElement;
    expect(doInstagram.getAttribute("aria-disabled")).toBe("true");
    expect(doInstagram.getAttribute("title")).toBe(FRASE_SO_RESPONDE);
    fireEvent.click(doInstagram);
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");
  });

  it("(73) no Instagram com a janela fechada o '+' também se desliga, com a frase do aviso: o arquivo não teria como sair", async () => {
    identificadoresDaApi = [identificador("instagram")];
    canaisDaApi = [novoCanal("chn_ig", "Loja", "instagram-graph", "conectada", "2026-01-05T09:00:00.000Z")];
    conversasDaApi = [novaConversa("cnv_ig", "chn_ig", { ultimaRecebidaEm: "2026-10-11T09:00:00.000Z" })];
    mensagensDaApi = { cnv_ig: [novaMensagem("cnv_ig", "chn_ig", 1, "recebida", "2026-10-11T09:00:00.000Z", "oi pelo direct")] };
    montar({ conversaId: "cnv_ig" });
    await waitFor(() => expect(screen.getByText("oi pelo direct")).toBeTruthy());
    const anexar = screen.getByRole("button", { name: "Anexar" });
    expect(anexar.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(anexar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Passaram 24 h desde a última mensagem do Contato: só ele pode reabrir a conversa.",
    );
    // A linha de regra fica com o horário, neutra: o aviso acima do campo já diz a regra.
    const regra = document.querySelector("[data-regra-do-canal]") as HTMLElement;
    expect(regra.textContent).toContain("Janela expirada");
    expect(regra.getAttribute("data-em-alerta")).toBeNull();

    // O Canal fora do ar continua em alerta: aí a faixa é o único lugar que o diz.
    cleanup();
    canaisDaApi = [novoCanal("chn_ig", "Loja", "instagram-graph", "desconectada", "2026-01-05T09:00:00.000Z")];
    montar({ conversaId: "cnv_ig" });
    await waitFor(() => expect(screen.getByText("oi pelo direct")).toBeTruthy());
    expect(document.querySelector("[data-regra-do-canal]")?.getAttribute("data-em-alerta")).toBe("true");
  });

  it("(74) a Conversa que a primeira Mensagem abre já está no cache quando a tela fica sabendo, com o id da Mensagem", async () => {
    // Comercial vira não oficial, sem Conversa: a empresa pode começar a conversa por ele.
    conversasDaApi = conversasDaApi.filter((c) => c.id !== "cnv_comercial");
    delete mensagensDaApi.cnv_comercial;
    canaisDaApi = canaisDaApi.map((c) => (c.id === "chn_comercial" ? { ...c, provedor: "whatsapp-nao-oficial" as const } : c));
    const noCache: unknown[] = [];
    const aberta = vi.fn((id: string) => {
      noCache.push((sondaDoCache.cache?.get(chaveDaConversa(id))?.data as { conversa?: { id: string } } | undefined)?.conversa?.id);
    });
    montar({ onConversaAberta: aberta }, <LerOCache />);
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Responder por" })).toBeTruthy());
    fireEvent.click(respondePor());
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent === "Comercial · WhatsApp não oficial") as HTMLElement);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Primeira Mensagem" })).toBeTruthy());
    fireEvent.change(compositor(), { target: { value: "oi, aqui é do Comercial" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" }));

    await waitFor(() => expect(aberta).toHaveBeenCalledTimes(1));
    const [id, primeiraMensagemId] = aberta.mock.calls[0] as unknown as [string, string];
    expect(primeiraMensagemId).toBe(`${id}_m1`);
    // Antes de a tela navegar até ela, a Conversa nova já está no cache: a página não passa pelo "Carregando".
    expect(noCache).toEqual([id]);
  });

  it("(75) com o aviso que a tela trouxe da navegação, o fio nasce dizendo que a Conversa abriu e acende a primeira Mensagem", async () => {
    montar({ conversaId: "cnv_suporte", avisoAoAbrir: { texto: "Conversa aberta e Mensagem enviada.", mensagemId: "cnv_suporte_m2" } });
    await fioPronto("cnv_suporte mensagem");
    expect(screen.getByRole("status").textContent).toContain("Conversa aberta e Mensagem enviada.");
    expect(screen.getByText("cnv_suporte mensagem 2").closest(".surgir")).not.toBeNull();
    expect(screen.getByText("cnv_suporte mensagem 1").closest(".surgir")).toBeNull();
  });

  it("(76) com a confirmação aberta pelo Enter, a repetição da tecla ainda apertada não envia: só um Enter novo", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.change(compositor(), { target: { value: "segurei o Enter" } });
    fireEvent.keyDown(compositor(), { key: "Enter" });
    const dialogo = await screen.findByRole("alertdialog");
    const enviar = within(dialogo).getByRole("button", { name: "Enviar" });
    await waitFor(() => expect(document.activeElement).toBe(enviar));
    // A repetição do sistema (a tecla segurada) é cancelada antes de ativar o botão focado (§12: um segundo Enter deliberado).
    expect(fireEvent.keyDown(enviar, { key: "Enter", repeat: true })).toBe(false);
    // Um Enter novo segue o caminho de sempre: o clique nativo do botão focado.
    expect(fireEvent.keyDown(enviar, { key: "Enter" })).toBe(true);
    expect(gravacoes()).toEqual([]);
  });

  it("(77) com o motivo da tela (a Conversa na lixeira), o Criar Tarefa fica desligado dizendo por quê, e o diálogo não abre", async () => {
    const aoCriarTarefa = vi.fn();
    montar({ conversaId: "cnv_suporte", aoCriarTarefa, motivoSemTarefa: "Esta Conversa está na lixeira." });
    await fioPronto("cnv_suporte mensagem");
    const botao = screen.getByRole("button", { name: "Criar Tarefa" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(botao.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Esta Conversa está na lixeira.");
    fireEvent.click(botao);
    expect(aoCriarTarefa).not.toHaveBeenCalled();
  });
});

/* ── Fechamento · Frente C ───────────────────────────────────────────────────────────────────────────────── */

/** A tecla do compositor como o navegador a entrega: `key` é o que ela escreveria ("C" no Windows, "Ç" no Mac). */
const teclaDoCompositor = (alvo: Element, key = "C") => fireEvent.keyDown(alvo, { key, code: "KeyC", altKey: true, shiftKey: true });

/** A camada do topo (os dublês da `Dica`): sem ela, a Dica não se desenha no jsdom. Devolve quem os tira. */
function ligarCamadaDoTopo(): () => void {
  const quieto = class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  };
  Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: vi.fn() });
  vi.stubGlobal("IntersectionObserver", quieto);
  vi.stubGlobal("ResizeObserver", quieto);
  return () => {
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  };
}

/**
 * Passa da espera da Dica (`--dur-dica`, que no jsdom lê 0: um `setTimeout` zero) com folga, para afirmar que ela NÃO
 * abriu. O temporizador da Dica, posto antes, vence sempre o desta espera.
 */
const passarDaEsperaDaDica = () =>
  act(async () => {
    await new Promise((resolver) => setTimeout(resolver, 100));
  });

describe("ConversationThread, Fechamento · Frente C: a barra de Canais e a tecla do compositor (U-004)", () => {
  it("(F1) cada tipo é um botão de menu: as setas andam pelos Canais dele, o desligado fica na navegação dizendo o que falta, e andar não troca de Canal", async () => {
    // O e-mail entra como o Canal de uma Conversa que o Contato não alcança mais: no menu do E-mail, desligado.
    conversasDaApi = [...conversasDaApi, novaConversa("cnv_mail", "chn_mail", { ultimaRecebidaEm: "2026-10-01T10:00:00.000Z" })];
    montar();
    await fioPronto("cnv_suporte mensagem");
    // Um ponto de Tab por tipo, e nenhuma aba.
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    const whatsapp = seletorDe("WhatsApp");
    expect(whatsapp.getAttribute("aria-haspopup")).toBe("menu");

    act(() => whatsapp.focus());
    fireEvent.keyDown(whatsapp, { key: "ArrowDown" });
    await waitFor(() => expect(nomeDoItem(document.activeElement as HTMLElement)).toBe("Comercial SP"));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "End" });
    // O último é o Desligado: fica na navegação (aria-disabled), com o porquê na descrição.
    const desligado = document.activeElement as HTMLElement;
    expect(nomeDoItem(desligado)).toBe("Desligado");
    expect(desligado.getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(desligado, { key: "ArrowUp" });
    expect(nomeDoItem(document.activeElement as HTMLElement)).toBe("Suporte");
    // Andar pelo menu não troca de Canal; escolher o desligado também não.
    fireEvent.click(desligado);
    expect(canalAberto()).toContain("Suporte · WhatsApp não oficial");

    // No E-mail, o Canal que o Contato não alcança diz o que falta.
    const doEmail = itemDoCanal("E-mail", "contato@institutoigoralves.com.br");
    expect(doEmail.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(doEmail.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Este Contato não tem E-mail.");
    expect(gravacoes()).toEqual([]);
  });

  it("(F2) Alt+Shift+C leva o foco ao campo de escrever de qualquer lugar; o campo anuncia a tecla; outras combinações, não", async () => {
    montar({ conversaId: "cnv_suporte" }, <input aria-label="Outro campo da tela" />);
    await fioPronto("cnv_suporte mensagem");
    expect(compositor().getAttribute("aria-keyshortcuts")).toBe(TECLAS_DO_COMPOSITOR);
    expect(TECLAS_DO_COMPOSITOR).toBe("Alt+Shift+C");

    // Do seletor de Canal da barra (fora do campo).
    const suporte = seletorDe("WhatsApp");
    act(() => suporte.focus());
    teclaDoCompositor(suporte);
    expect(document.activeElement).toBe(compositor());

    // Sem o Shift, com Ctrl ou com outra letra, nada.
    act(() => suporte.focus());
    fireEvent.keyDown(suporte, { key: "c", code: "KeyC", altKey: true });
    fireEvent.keyDown(suporte, { key: "C", code: "KeyC", altKey: true, shiftKey: true, ctrlKey: true });
    fireEvent.keyDown(suporte, { key: "D", code: "KeyD", altKey: true, shiftKey: true });
    expect(document.activeElement).toBe(suporte);

    // Num campo, no Mac, a combinação escreve "Ç": a tecla é do campo. No Windows ela não escreve nada e vale ali também.
    const outro = screen.getByRole("textbox", { name: "Outro campo da tela" });
    act(() => outro.focus());
    teclaDoCompositor(outro, "Ç");
    expect(document.activeElement).toBe(outro);
    teclaDoCompositor(outro, "C");
    expect(document.activeElement).toBe(compositor());
  });

  it("(F3) no modo Nota interna a tecla vai ao campo da nota, que também a anuncia", async () => {
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(screen.getByRole("button", { name: "Nota interna" }));
    const nota = screen.getByRole("textbox", { name: "Nota interna" });
    expect(nota.getAttribute("aria-keyshortcuts")).toBe(TECLAS_DO_COMPOSITOR);
    teclaDoCompositor(document.body);
    expect(document.activeElement).toBe(nota);
    // O modo fica: a tecla não troca a nota pela Mensagem.
    expect(screen.getByRole("button", { name: "Nota interna" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("(F4) com a Reunião por cima do fio, a tecla fecha o painel e leva o foco ao campo; com um diálogo por cima, não faz nada", async () => {
    // A call do seed (em andamento) ligada a um Negócio do Contato: a Reunião existe.
    const padrao = rotaPadrao;
    rotaPadrao = async (url, init) =>
      new URL(url).pathname === "/negocios" ? resposta(200, { ok: true, itens: [{ id: "deal_sdr_1", titulo: "Full Face", valor: null, moeda: "BRL" }], total: 1 }) : padrao(url, init);
    montar({ conversaId: "cnv_suporte" });
    await fioPronto("cnv_suporte mensagem");
    fireEvent.click(await screen.findByRole("button", { name: "Reunião" }));
    expect(document.querySelector("[data-fio='mensagens']")).toBeNull();
    teclaDoCompositor(document.body);
    await waitFor(() => expect(document.activeElement).toBe(compositor()));
    expect(document.querySelector("[data-fio='mensagens']")).not.toBeNull();

    // A confirmação do envio (um diálogo por cima do fio): a tecla não tira o foco dela.
    fireEvent.change(compositor(), { target: { value: "olá" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    const enviar = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" });
    await waitFor(() => expect(document.activeElement).toBe(enviar));
    teclaDoCompositor(enviar);
    expect(document.activeElement).toBe(enviar);
    expect(gravacoes()).toEqual([]);
  });

  it("(F5) a Dica do campo mostra a tecla, e fecha quando a pessoa digita", async () => {
    // A camada do topo (os dublês da `Dica`): sem ela, a Dica não se desenha no jsdom.
    const quieto = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    };
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: vi.fn() });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: vi.fn() });
    vi.stubGlobal("IntersectionObserver", quieto);
    vi.stubGlobal("ResizeObserver", quieto);
    try {
      montar({ conversaId: "cnv_suporte" });
      await fioPronto("cnv_suporte mensagem");
      const balao = () => document.querySelector<HTMLElement>('[data-flutuante="dica"]');
      // O foco que não veio de clique (a própria tecla) abre a Dica do campo, com o nome dele e a tecla.
      teclaDoCompositor(document.body);
      expect(document.activeElement).toBe(compositor());
      // A espera da Dica é um `setTimeout`: com a máquina carregada (a suíte inteira), ele pode tardar.
      await waitFor(() => expect(balao()?.querySelector("kbd")?.textContent).toBe(ATALHO_DO_COMPOSITOR), { timeout: 5000 });
      expect(balao()?.textContent).toContain("Escrever para Ana Souza");
      // Digitar fecha a Dica: o balão cobriria o que fica acima do campo durante toda a escrita.
      fireEvent.input(compositor(), { target: { value: "o" } });
      expect(balao()).toBeNull();
    } finally {
      delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
      delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
    }
  });

  it("(F6) a Dica do campo não reabre no foco que a confirmação do envio devolve, nem no hover; o Tab que chega ao campo a abre", async () => {
    const desligarCamada = ligarCamadaDoTopo();
    try {
      montar({ conversaId: "cnv_suporte" });
      await fioPronto("cnv_suporte mensagem");
      const balao = () => document.querySelector<HTMLElement>('[data-flutuante="dica"]');
      // A pessoa clica no campo, escreve, envia com Enter e confirma (todo envio pede a confirmação).
      fireEvent.pointerDown(compositor(), { pointerType: "mouse" });
      act(() => compositor().focus());
      fireEvent.input(compositor(), { target: { value: "olá, pelo Suporte" } });
      fireEvent.keyDown(compositor(), { key: "Enter" });
      const enviar = within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Enviar" });
      await waitFor(() => expect(document.activeElement).toBe(enviar));
      fireEvent.click(enviar);
      await waitFor(() => expect(gravacoes()).toHaveLength(1));
      // O diálogo devolve o foco ao campo; a Dica (o nome e a tecla) não abre por cima da Mensagem que acabou de sair.
      await waitFor(() => expect(document.activeElement).toBe(compositor()));
      await passarDaEsperaDaDica();
      expect(balao()).toBeNull();
      // O ponteiro sobre o campo também não a abre.
      fireEvent.pointerEnter(compositor(), { pointerType: "mouse" });
      await passarDaEsperaDaDica();
      expect(balao()).toBeNull();
      fireEvent.pointerLeave(compositor(), { pointerType: "mouse" });

      // O Tab que chega ao campo, sim (a própria tecla, no F5): o `keydown` e, na ação padrão dele, o foco no campo.
      const suporte = seletorDe("WhatsApp");
      act(() => suporte.focus());
      fireEvent.keyDown(suporte, { key: "Tab" });
      act(() => compositor().focus());
      await waitFor(() => expect(balao()?.querySelector("kbd")?.textContent).toBe(ATALHO_DO_COMPOSITOR), { timeout: 5000 });
    } finally {
      desligarCamada();
    }
  });

  it("(F7) o campo desligado (só o Contato começa a Conversa) não anuncia a tecla, que não o alcança", async () => {
    instagramSemConversa();
    montar({ canalSelecionado: "chn_ig" });
    await waitFor(() => expect(screen.getByText(/^Nenhuma Conversa em Loja/)).toBeTruthy());
    const campo = screen.getByRole("textbox", { name: "Primeira Mensagem" });
    expect(campo.hasAttribute("disabled")).toBe(true);
    expect(campo.hasAttribute("aria-keyshortcuts")).toBe(false);
    teclaDoCompositor(document.body);
    expect(document.activeElement).not.toBe(campo);
  });
});

describe("ConversationThread, Fechamento · Frente D2 (U-064): Mensagem e Conversa com maiúscula", () => {
  it("(D2-1) numa Conversa aberta, o campo pede 'Digite uma Mensagem' e o Enviar vazio diz 'Escreva a Mensagem antes de enviar.'", async () => {
    montar({ conversaId: "cnv_suporte" });
    await waitFor(() => expect(screen.getByText("cnv_suporte mensagem 1")).toBeTruthy());
    expect(compositor().getAttribute("placeholder")).toBe("Digite uma Mensagem");
    const enviar = screen.getByRole("button", { name: "Enviar" });
    expect(enviar.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(enviar.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Escreva a Mensagem antes de enviar.");
    expect(document.body.textContent).not.toMatch(/Digite uma mensagem|Escreva a mensagem/);
  });
});
