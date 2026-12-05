// @vitest-environment jsdom
/**
 * Fase 15, 3.4.8 (UCR-08) — as Ferramentas (Grupos, Comunidades e Flows) escolhem e mostram Canais e
 * Contatos do CRM novo, não do store.
 *
 * O traçador (15-22, Task 1): criar um Grupo com dois Contatos da ficha nova. As coleções do CRM
 * antigo no seed (Contatos, Canais) ficam VAZIAS aqui, então tudo o que a tela mostra vem da api
 * falsa (`fetch` falso): `GET /canais`, `GET /contatos?comIdentificador=whatsapp` e `POST /crm/nomes`.
 *
 * Sessão 6 (6.4.1): criar, importar e adicionar participante não passam mais por `run()`: vão às rotas
 * `/ferramentas/…` da api (que fala com o WhatsApp), e nada sai por `POST /operacoes`. Os Pedidos de
 * Entrada e a criação de Comunidade saíram da tela (6.1.2, opção A).
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { Canal } from "@n1/dominio/crm/canais";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { conversaAntigaDeTeste } from "@/testes/crm-antigo-de-teste";
import { AbaComunidades } from "./aba-comunidades";
import { AbaFlows } from "./aba-flows";
import { AbaGrupos } from "./aba-grupos";
import { ConversaDoGrupo } from "./conversa-do-grupo";
import { ComunidadeCompleta } from "./comunidade-popup";
import { CriarFlowDialog } from "./criar-flow-dialog";
import { CriarGrupoDialog } from "./criar-grupo-dialog";
import { EnviarFlowDialog, FlowCompleto } from "./flow-popup";
import { GrupoCompleto } from "./grupo-popup";
import { ImportarGruposDialog } from "./importar-grupos-dialog";
import { CriarLinkDialog } from "./links-de-captacao";
import { SecaoDeParticipacoes } from "./participacoes";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ferramentas/grupos",
  useSearchParams: () => new URLSearchParams(),
}));

const CANAL = "55555555-5555-4555-8555-555555555555";
/** O Canal do seed (`chn_wpp`) como a tabela o devolve: os Grupos do seed apontam para ele. */
const CANAL_DO_SEED = "chn_wpp";
/** O WhatsApp oficial: só ele publica Flows (6.2.1). */
const CANAL_OFICIAL = "66666666-6666-4666-8666-666666666666";
const CONTATO_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CONTATO_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
/** Um Contato sem Identificador de WhatsApp: a api só o devolve quando o filtro `comIdentificador` não vem. */
const CONTATO_SEM_WHATSAPP = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

let state: DataState;
let gravados: PedidoDeGravacao[];
let fetchMock: ReturnType<typeof vi.fn>;
let canaisDaApi: Canal[];
/** Os Contatos que a api falsa devolve quando o filtro de WhatsApp vem; o terceiro só sem filtro. */
let nomesDaApi: Record<string, string | undefined>;

function canal(parcial: Partial<Canal> & Pick<Canal, "id" | "nome">): Canal {
  return {
    tipo: "whatsapp",
    provedor: "whatsapp-nao-oficial",
    identificadorExterno: "5511999990001",
    conexao: "conectada",
    conexaoSimulada: false,
    conectadaEm: "2026-11-01T10:00:00.000Z",
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_x",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: true,
    criadoPor: "mem_x",
    criadoEm: "2026-11-01T10:00:00.000Z",
    atualizadoEm: "2026-11-01T10:00:00.000Z",
    ...parcial,
  };
}

function resumo(id: string, nomeDeExibicao: string, telefonePrincipal: string | null) {
  return { id, nomeDeExibicao, estado: "ativo", proprietarioId: "mem_x", emailPrincipal: null, telefonePrincipal, atualizadoEm: "2026-11-01T10:00:00.000Z" };
}

function resposta(corpo: unknown): Response {
  return { ok: true, status: 200, json: async () => corpo } as Response;
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  // Sem as coleções do CRM antigo: tudo o que a tela mostra de Canal e Contato vem da api.
  Object.assign(state, { contacts: [], channels: [] });
  gravados = [];
  canaisDaApi = [
    canal({ id: CANAL, nome: "WhatsApp Vendas" }),
    canal({ id: CANAL_DO_SEED, nome: "Canal do CRM novo", identificadorExterno: "+5511987654321" }),
    canal({ id: CANAL_OFICIAL, nome: "WhatsApp Oficial", provedor: "whatsapp-cloud", identificadorExterno: "+5511900000009" }),
  ];
  nomesDaApi = { [CONTATO_A]: "Ana Lima", [CONTATO_B]: "Bruno Reis" };
  fetchMock = vi.fn(async (url: string, init?: { body?: string; method?: string }) => {
    const caminho = String(url).replace("http://api", "");
    const parametros = new URL(`http://x${caminho}`).searchParams;
    if (caminho.startsWith("/crm/nomes")) {
      const { alvos } = JSON.parse(init?.body ?? "{}") as { alvos: Array<{ tipo: string; id: string }> };
      const itens = alvos.map((a) => ({ ...a, nome: nomesDaApi[a.id] ?? null }));
      return resposta({ ok: true, itens, total: itens.length });
    }
    if (caminho.startsWith("/canais")) {
      const itens = parametros.get("estado") === "arquivado" ? [] : canaisDaApi;
      return resposta({ ok: true, itens, total: itens.length });
    }
    // As rotas de Grupo da Sessão 6: a api falsa responde o caminho feliz.
    if (caminho === "/ferramentas/grupos" && init?.method === "POST") {
      return resposta({ ok: true, dados: { ok: true, value: { grupo: { id: "grp_novo" }, naoAdicionados: [] }, avisos: [], naoAdicionados: [] } });
    }
    if (/^\/ferramentas\/canais\/[^/]+\/grupos-no-whatsapp$/.test(caminho)) {
      return resposta({
        ok: true,
        dados: {
          grupos: [
            { identificadorExterno: "120363309999999991@g.us", nome: "Fornecedores Full Face", participantes: 3, papelDoCanal: "administrador" },
            { identificadorExterno: "120363309999999992@g.us", nome: "Turma antiga", participantes: 8, papelDoCanal: "participante", grupoId: "grp_turma_01" },
          ],
        },
      });
    }
    if (/^\/ferramentas\/canais\/[^/]+\/importar-grupos$/.test(caminho)) {
      return resposta({ ok: true, dados: { ok: true, value: { importados: [{ id: "grp_importado" }], jaExistiam: 0 }, avisos: [] } });
    }
    if (/^\/ferramentas\/grupos\/[^/]+\/participantes$/.test(caminho)) {
      return resposta({
        ok: true,
        dados: { ok: true, value: { adicionados: [{ id: "ptc_x" }], jaEstavam: 0, naoAdicionados: [{ contactId: CONTATO_B, motivo: "A privacidade da pessoa só aceita entrar por convite." }] }, avisos: [] },
      });
    }
    if (caminho.startsWith("/contatos")) {
      const q = (parametros.get("q") ?? "").toLowerCase();
      const comWhatsApp = [resumo(CONTATO_A, "Ana Lima", "5511988880001"), resumo(CONTATO_B, "Bruno Reis", null)];
      const todos = parametros.get("comIdentificador") === "whatsapp" ? comWhatsApp : [...comWhatsApp, resumo(CONTATO_SEM_WHATSAPP, "Carla Sem Zap", null)];
      const itens = todos.filter((c) => q === "" || c.nomeDeExibicao.toLowerCase().includes(q));
      return resposta({ ok: true, itens, total: itens.length });
    }
    return { ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      gravados.push(pedido);
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

function Tela({ children }: { readonly children: ReactNode }) {
  const membro = state.members.find((m) => m.state === "ativo");
  return (
    <SWRConfig value={{ provider: () => new Map() }}>
      <StoreProvider sessao={{ memberId: membro?.id ?? "" }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        {children}
      </StoreProvider>
    </SWRConfig>
  );
}

async function montar(filho: ReactNode) {
  await act(async () => {
    render(<Tela>{filho}</Tela>);
  });
}

const chamadasA = (caminho: RegExp) => fetchMock.mock.calls.filter(([url]) => caminho.test(String(url)));
/** O corpo JSON do pedido `n` (0 = o primeiro) que foi a `caminho`. */
const corpoDe = (caminho: RegExp, n = 0) => JSON.parse(String((chamadasA(caminho)[n]?.[1] as { body?: string } | undefined)?.body ?? "null")) as Record<string, unknown> | null;

// ── Task 1 (traçador): criar Grupo com dois Contatos da ficha nova ────────────────────────────────

describe("Criar Grupo no CRM novo (15-22, traçador)", () => {
  async function abrirEPreencher() {
    const aoCriar = vi.fn();
    await montar(<CriarGrupoDialog open onClose={() => undefined} onCreated={aoCriar} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Turma Full Face" } });
    // O Canal vem de GET /canais (o store está vazio).
    fireEvent.click(screen.getByLabelText(/Número que cria o grupo/));
    await waitFor(() => expect(screen.getByRole("option", { name: /WhatsApp Vendas/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: /WhatsApp Vendas/ }));
    return aoCriar;
  }

  async function escolherParticipantes(...nomes: string[]) {
    fireEvent.click(abrirParticipantes());
    for (const nome of nomes) {
      await waitFor(() => expect(screen.getByRole("option", { name: new RegExp(nome) })).toBeTruthy());
      fireEvent.click(screen.getByRole("option", { name: new RegExp(nome) }));
    }
  }

  /** O botão que abre a lista de "Participantes adicionados" (o `Field` aponta o rótulo para ele). */
  function abrirParticipantes(): HTMLElement {
    return screen.getByLabelText(/Participantes adicionados/);
  }

  it("(a) o seletor de Contatos pede à api só os Contatos com WhatsApp (comIdentificador)", async () => {
    await montar(<CriarGrupoDialog open onClose={() => undefined} onCreated={() => undefined} />);
    await waitFor(() => expect(chamadasA(/\/contatos\?/).length).toBeGreaterThan(0));
    expect(chamadasA(/\/contatos\?/).every(([url]) => /comIdentificador=whatsapp/.test(String(url)))).toBe(true);
  });

  it("(b) escolher o número K e os Contatos A e B cria o Grupo pela api (POST /ferramentas/grupos), nunca por POST /operacoes", async () => {
    const aoCriar = await abrirEPreencher();
    await escolherParticipantes("Ana Lima", "Bruno Reis");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar Grupo" }));
    });

    await waitFor(() => expect(aoCriar).toHaveBeenCalledWith("grp_novo"));
    expect(corpoDe(/\/ferramentas\/grupos$/)).toMatchObject({ canalId: CANAL, nome: "Turma Full Face", participantesIniciaisContactIds: [CONTATO_A, CONTATO_B] });
    // A Comunidade e a aprovação de entrada não viajam: a Evolution não as tem (6.1.2).
    const corpo = corpoDe(/\/ferramentas\/grupos$/);
    expect(corpo).not.toHaveProperty("comunidadeId");
    expect(corpo?.configuracoes).not.toHaveProperty("administradoresAprovamEntrada");
    expect(gravados).toHaveLength(0);
  });

  it("(c) borda UCR-08: um Contato sem WhatsApp não aparece no seletor, e escolher o mesmo Contato duas vezes não o repete no pedido", async () => {
    await abrirEPreencher();
    fireEvent.click(abrirParticipantes());
    await waitFor(() => expect(screen.getByRole("option", { name: /Ana Lima/ })).toBeTruthy());
    expect(screen.queryByRole("option", { name: /Carla Sem Zap/ })).toBeNull();

    // Ana entra, sai e entra de novo.
    fireEvent.click(screen.getByRole("option", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("option", { name: /Ana Lima/ }));
    fireEvent.click(screen.getByRole("option", { name: /Ana Lima/ }));

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar Grupo" }));
    });
    await waitFor(() => expect(chamadasA(/\/ferramentas\/grupos$/)).toHaveLength(1));
    expect(corpoDe(/\/ferramentas\/grupos$/)).toMatchObject({ participantesIniciaisContactIds: [CONTATO_A] });
  });
});

// ── Task 2: Grupos — importar, aba, Participações e a Conversa do Grupo ───────────────────────────────

const grupoDoSeed = (id: string) => {
  const g = state.grupos.find((x) => x.id === id);
  expect(g).toBeDefined();
  return g as NonNullable<typeof g>;
};
const nomesPedidos = () => chamadasA(/\/crm\/nomes/).map(([, init]) => JSON.parse((init as { body: string }).body) as { alvos: Array<{ tipo: string; id: string }> });

describe("Grupos no CRM novo (15-22)", () => {
  it("(d) as Participações mostram o nome pelo POST /crm/nomes (um lote por Grupo) e o Canal pelo GET /canais", async () => {
    nomesDaApi = { cnt_16: "Ana Lima", cnt_17: "Bruno Reis" };
    const grupo = grupoDoSeed("grp_turma_03");
    await montar(<SecaoDeParticipacoes grupo={grupo} report={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Ana Lima")).toBeTruthy());
    expect(screen.getByText("Bruno Reis")).toBeTruthy();
    // O Canal que participa vem de GET /canais (o store está sem Canais).
    expect(screen.getByText("Canal do CRM novo")).toBeTruthy();
    // Um lote só, com os Contatos das Participações (o Canal não é Contato).
    const lotes = nomesPedidos();
    expect(lotes).toHaveLength(1);
    expect(lotes[0]?.alvos.map((a) => a.id).sort()).toEqual(["cnt_16", "cnt_17", "cnt_18", "cnt_19"]);
    expect(lotes[0]?.alvos.every((a) => a.tipo === "contact")).toBe(true);
    // T-15-54: o Contato que a api não nomeou aparece pelo número da própria Participação, sem link para a ficha.
    const semNome = grupo.participacoes.find((p) => p.contactId === "cnt_18");
    expect(screen.getByText(semNome?.identificadorExternoDoParticipante ?? "?")).toBeTruthy();
  });

  it("(g) importar lista os grupos do número pela api e importa só os escolhidos (POST …/importar-grupos)", async () => {
    const report = vi.fn();
    await montar(<ImportarGruposDialog open onClose={() => undefined} report={report} />);
    fireEvent.click(screen.getByLabelText(/^Número/));
    await waitFor(() => expect(screen.getByRole("option", { name: /Canal do CRM novo/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: /Canal do CRM novo/ }));
    await waitFor(() => expect(screen.getByText("Fornecedores Full Face")).toBeTruthy());
    expect(chamadasA(new RegExp(`/ferramentas/canais/${CANAL_DO_SEED}/grupos-no-whatsapp$`)).length).toBeGreaterThan(0);
    // O que já está na plataforma vem marcado e desligado; nada entra sem ser escolhido.
    const jaAqui = screen.getByRole("checkbox", { name: /Turma antiga/ }) as HTMLInputElement;
    expect(jaAqui.disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Importar" }) as HTMLButtonElement).getAttribute("aria-disabled") === "true" || (screen.getByRole("button", { name: "Importar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Fornecedores Full Face/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^Importar 1/ }));
    });
    await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(corpoDe(/\/importar-grupos$/)).toEqual({ grupos: ["120363309999999991@g.us"] });
    expect((report.mock.calls[0]?.[0] as { ok: boolean }).ok).toBe(true);
    expect(gravados).toHaveLength(0);
  });

  it("(j) adicionar participante lista só Contatos com WhatsApp da api, vai à api e diz quem o WhatsApp recusou", async () => {
    const grupo = grupoDoSeed("grp_turma_03");
    const report = vi.fn();
    await montar(<SecaoDeParticipacoes grupo={grupo} report={report} />);
    await waitFor(() => expect((screen.getByRole("button", { name: "Adicionar participante" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar participante" }));
    fireEvent.click(screen.getByLabelText(/^Contatos/));
    await waitFor(() => expect(screen.getByRole("option", { name: /Ana Lima/ })).toBeTruthy());
    expect(screen.queryByRole("option", { name: /Carla Sem Zap/ })).toBeNull();
    expect(chamadasA(/\/contatos\?/).every(([url]) => /comIdentificador=whatsapp/.test(String(url)))).toBe(true);
    fireEvent.click(screen.getByRole("option", { name: /Ana Lima/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    });
    await waitFor(() => expect(report).toHaveBeenCalledTimes(1));
    expect(corpoDe(/\/ferramentas\/grupos\/grp_turma_03\/participantes$/)).toEqual({ contactIds: [CONTATO_A], comoAdministrador: false });
    const [resultado, frase] = report.mock.calls[0] as [{ ok: boolean }, string];
    expect(resultado.ok).toBe(true);
    expect(frase).toMatch(/1 adicionado/);
    expect(frase).toMatch(/privacidade da pessoa só aceita entrar por convite/);
    expect(gravados).toHaveLength(0);
  });

  it("(h) a aba lista o Canal de cada Grupo pelo GET /canais", async () => {
    await montar(<AbaGrupos report={vi.fn()} />);
    await waitFor(() => expect(screen.getAllByText("Canal do CRM novo").length).toBeGreaterThan(0));
  });

  it("(i) a Conversa do Grupo vem de GET /conversas?grupoId= e GET /mensagens, e enviar vai por POST /ferramentas/grupos/:id/mensagens", async () => {
    // Sessão 6 (6.6.5): a Conversa de grupo mora em `plataforma.conversas`; o estado antigo não tem mais nenhuma.
    const conversa = { id: "cnv_turma_02", canalId: CANAL_DO_SEED, contatoId: null, grupoId: "grp_turma_02", situacao: "aberta", naoLidas: 0 };
    const mensagem = {
      id: "msg_1",
      conversaId: conversa.id,
      canalId: CANAL_DO_SEED,
      direcao: "recebida",
      ator: { tipo: "integration", id: CANAL_DO_SEED },
      remetenteExterno: "+5511900000001",
      conteudo: "Turma #02, sejam bem-vindos!",
      anexos: [],
      marcacaoExclusao: null,
      criadoEm: "2026-10-02T10:00:00.000Z",
    };
    const corpos: unknown[] = [];
    const padrao = fetchMock.getMockImplementation() as (url: string, init?: { body?: string; method?: string }) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init?: { body?: string; method?: string }) => {
      const alvo = new URL(String(url));
      if (alvo.pathname === "/conversas") return resposta({ ok: true, itens: alvo.searchParams.get("grupoId") === "grp_turma_02" ? [conversa] : [], total: 1 });
      if (alvo.pathname === "/mensagens") return resposta({ ok: true, itens: alvo.searchParams.get("conversaId") === conversa.id ? [mensagem] : [], total: 1 });
      if (alvo.pathname === "/ferramentas/grupos/grp_turma_02/mensagens" && init?.method === "POST") {
        corpos.push(JSON.parse(init.body ?? "{}"));
        return resposta({ ok: true, dados: { conversa, mensagem: { ...mensagem, id: "msg_2", direcao: "enviada" } } });
      }
      return padrao(url, init);
    });
    const report = vi.fn();
    await montar(<ConversaDoGrupo grupoId="grp_turma_02" report={report} />);

    await waitFor(() => expect(screen.getByText("Turma #02, sejam bem-vindos!")).toBeTruthy());
    expect(chamadasA(/\/conversas\?.*grupoId=grp_turma_02/).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Abrir na Caixa de Entrada" }).getAttribute("href")).toBe("/crm/caixa-de-entrada/cnv_turma_02");

    const caixa = screen.getByLabelText("Mensagem ao Grupo") as HTMLTextAreaElement;
    // Enquanto os Canais não chegam a recusa fica quieta; depois disso o Canal da api (`chn_wpp`) libera a caixa.
    await waitFor(() => expect(chamadasA(/\/canais\?/).length).toBeGreaterThan(0));
    await act(async () => undefined);
    expect(caixa.readOnly).toBe(false);
    fireEvent.change(caixa, { target: { value: "Aula amanhã às 9h." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    });
    await waitFor(() => expect(report).toHaveBeenCalledWith({ ok: true }, "Mensagem enviada ao Grupo."));
    expect(corpos).toEqual([{ conteudo: "Aula amanhã às 9h." }]);
    expect(gravados).toHaveLength(0);
  });
});

// ── Task 3: Comunidades e Flows ───────────────────────────────────────────────────────────────────

describe("Comunidades e Flows no CRM novo (15-22)", () => {
  it("(l) a aba de Comunidades mostra o Canal de cada uma pelo GET /canais", async () => {
    await montar(<AbaComunidades />);
    await waitFor(() => expect(screen.getAllByText("Canal do CRM novo").length).toBeGreaterThan(0));
  });

  it("(m) a ficha da Comunidade mostra o Canal administrador pelo GET /canais", async () => {
    await montar(<ComunidadeCompleta comunidadeId="com_alunos_ff" modo="pagina" />);
    await waitFor(() => expect(screen.getAllByText("Canal do CRM novo").length).toBeGreaterThan(0));
  });

  it("(n) criar Flow lista o Canal publicador da api e manda `criarFlow` com o `crm`", async () => {
    const aoCriar = vi.fn();
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={aoCriar} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Agendamento" } });
    fireEvent.click(screen.getByLabelText(/^Canal publicador/));
    await waitFor(() => expect(screen.getByRole("option", { name: /WhatsApp Oficial/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("option", { name: /WhatsApp Oficial/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });
    const chamada = gravados[0]?.chamadas[0];
    expect(chamada?.nome).toBe("criarFlow");
    expect(chamada?.args[0]).toMatchObject({ nome: "Agendamento", canalId: CANAL_OFICIAL });
    expect((chamada?.args[1] as { canais: Array<{ id: string }> }).canais.map((c) => c.id)).toContain(CANAL_OFICIAL);
    expect(aoCriar).toHaveBeenCalledTimes(1);
  });

  it("(o) a aba de Flows mostra o Canal publicador pela api e só avisa \"sem Canal publicador\" quando ele não existe lá", async () => {
    await montar(<AbaFlows onAbrirConstrutor={() => undefined} />);
    await waitFor(() => expect(screen.getAllByText("Canal do CRM novo").length).toBeGreaterThan(0));
    expect(screen.queryByText("sem Canal publicador")).toBeNull();
  });

  it("(p) enviar o Flow a um Contato continua escolhendo a Conversa de state.conversations, com o nome do Contato pelo POST /crm/nomes (F14-D-05)", async () => {
    nomesDaApi = { cnt_2: "Marina Alves" };
    // O seed não cria mais Conversa 1:1 (15-31): a do Contato `cnt_2`, que o diálogo oferece, é posta aqui.
    state.conversations.push(conversaAntigaDeTeste({ id: "cnv_1", contactId: "cnt_2", atribuidaA: "mem_julia" }));
    const flow = state.flows.find((f) => f.id === "flw_triagem");
    expect(flow).toBeDefined();
    await montar(<EnviarFlowDialog flow={flow as NonNullable<typeof flow>} onClose={() => undefined} report={vi.fn()} />);
    await waitFor(() => expect(nomesPedidos().length).toBeGreaterThan(0));
    fireEvent.click(screen.getByLabelText(/^Conversa/));
    await waitFor(() => expect(screen.getByRole("option", { name: /Marina Alves/ })).toBeTruthy());
  });
});

// ── Sessão 6 (6.7.2): nenhuma tela das Ferramentas mostra código de regra ─────────────────────────────

describe("Ferramentas sem código de regra (6.7.2)", () => {
  /** O código interno da regra: "RN-FLW-01", "INV-COM-02", "DO-FLW-03". */
  const CODIGO = /\b(RN|INV|DO)-[A-Z]+-[0-9]+/;
  /** O texto da tela, mais o que só aparece no `title` (o motivo de um controle desligado), no leitor de tela e no campo vazio. */
  const textoDaTela = () =>
    [
      document.body.textContent ?? "",
      ...[...document.querySelectorAll("[title],[aria-label],[placeholder]")].flatMap((el) => ["title", "aria-label", "placeholder"].map((a) => el.getAttribute(a) ?? "")),
    ].join("\n");

  const fichaDoGrupo = (id: string): [string, () => ReactNode] => [`a ficha do Grupo ${id}`, () => <GrupoCompleto grupoId={id} modo="pagina" />];
  const telas: Array<[string, () => ReactNode]> = [
    ["a aba Grupos", () => <AbaGrupos report={vi.fn()} />],
    ["a aba Comunidades", () => <AbaComunidades />],
    ["a aba Flows", () => <AbaFlows onAbrirConstrutor={() => undefined} />],
    ...["grp_turma_01", "grp_turma_02", "grp_turma_03", "grp_avisos_ff", "grp_parceiros"].map(fichaDoGrupo),
    ["a ficha da Comunidade", () => <ComunidadeCompleta comunidadeId="com_alunos_ff" modo="pagina" />],
    ["a ficha do Flow", () => <FlowCompleto flowId="flw_triagem" onAbrirConstrutor={() => undefined} />],
    ["o Novo Grupo", () => <CriarGrupoDialog open onClose={() => undefined} onCreated={() => undefined} />],
    ["o Importar grupos", () => <ImportarGruposDialog open onClose={() => undefined} report={vi.fn()} />],
    ["o Novo Link de Captação", () => <CriarLinkDialog open onClose={() => undefined} report={vi.fn()} />],
    ["o Novo Flow", () => <CriarFlowDialog open onClose={() => undefined} onCreated={() => undefined} />],
  ];

  it.each(telas)("%s não mostra RN-, INV- nem DO-", async (_nome, tela) => {
    await montar(tela());
    // Os Canais e os nomes do CRM chegam depois do primeiro quadro (a api falsa responde na hora): as recusas que
    // dependem deles também. Três voltas bastam para as leituras encadeadas (Canais, depois os nomes).
    for (let volta = 0; volta < 3; volta++) {
      await act(async () => {
        await new Promise((pronto) => setTimeout(pronto, 0));
      });
    }
    expect(document.body.textContent?.length ?? 0).toBeGreaterThan(0);
    expect(textoDaTela()).not.toMatch(CODIGO);
  });
});
