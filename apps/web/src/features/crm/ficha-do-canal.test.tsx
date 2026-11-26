// @vitest-environment jsdom
/**
 * 08-09 Task 2 + 15-12 Task 2 — a ficha do Canal (`/crm/caixa-de-entrada/configuracoes/canais/[canal]`)
 * lê e grava o Canal só pela api (D-11), sem o caminho do Canal do seed:
 *
 *   - o Canal vem de `GET /canais/:id` (`useCanal`); 404 mostra "Canal não encontrado.";
 *   - o Administrador vê "Simular conexão" num Canal `desconectada`; o clique faz
 *     `POST /canais/:id/simular-conexao` sem corpo e sem `content-type` e
 *     re-hidrata o store (D-08);
 *   - o Membro não vê o botão (T-08-37: a tela só esconde, o servidor barra);
 *   - a conexão simulada nunca aparece sem a marca e o aviso de que nenhuma
 *     Mensagem sai da plataforma (T-08-36);
 *   - "Arquivar" pede confirmação e depois faz `POST …/arquivar`;
 *   - Setor/Origem gravam por `PATCH /canais/:id`, nunca pela operação antiga;
 *   - as Conversas do Canal vêm de `GET /conversas?canalId=…&limite=20` e o número
 *     mostrado é o `total` da resposta.
 *
 * O teste mora em `features/crm/` porque `app/` só guarda convenção de arquivo
 * do Next. Nenhuma rede: `fetch` roteado, sessão falsa, `StoreProvider` de
 * verdade com o seed e um `Transporte` cujo `hidratar` e `gravar` são espiões.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { FRASE_DO_CANAL_REAL, type CanalNaFicha } from "@n1/dominio/crm/canais";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import CanalPage from "@/app/(shell)/crm/caixa-de-entrada/configuracoes/canais/[canal]/page";

const { obterSessao, router, parametros } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  router: { push: vi.fn(), replace: vi.fn() },
  parametros: { atual: new URLSearchParams() },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

const { irParaForaDoApp } = vi.hoisted(() => ({ irParaForaDoApp: vi.fn() }));
vi.mock("@/features/crm/ir-para-fora", () => ({ irParaForaDoApp }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/caixa-de-entrada/configuracoes/canais/uuid-1",
  useRouter: () => router,
  useSearchParams: () => parametros.atual,
}));

const AVISO_DA_SIMULACAO = "Conexão simulada: o Canal aparece conectado para testar as Conversas, mas nenhuma Mensagem sai da plataforma.";

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

/** O Canal da 008 como a api o devolve em `GET /canais/:id` (com o fato da ligação ao provedor, CR-01). */
function canalRelacional(sobre: Partial<CanalNaFicha> = {}): CanalNaFicha {
  return {
    id: "uuid-1",
    nome: "Suporte do Zap",
    tipo: "whatsapp",
    provedor: "whatsapp-nao-oficial",
    identificadorExterno: "+5511977770001",
    conexao: "desconectada",
    conexaoSimulada: false,
    conectadaEm: null,
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_rafael",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: false,
    ligadoAoProvedor: false,
    // Os testes de 08-09 simulam a conexão: o servidor deles permite (PERMITIR_CONEXAO_SIMULADA, 4.3.4).
    simulacaoPermitida: true,
    criadoPor: "mem_rafael",
    criadoEm: "2026-11-01T00:00:00.000Z",
    atualizadoEm: "2026-11-01T00:00:00.000Z",
    ...sobre,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
let hidratar: ReturnType<typeof vi.fn>;
let gravar: ReturnType<typeof vi.fn>;
let rotas: Record<string, () => Response>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  router.push.mockReset();
  router.replace.mockReset();
  parametros.atual = new URLSearchParams();
  rotas = {};
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const rota = rotas[`${init.method ?? "GET"} ${String(url).replace("http://api", "")}`];
    return rota ? rota() : resposta(404, { ok: false, error: "Rota não prevista no teste.", codigo: "NAO_ENCONTRADO" });
  });
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  hidratar = vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." }));
  gravar = vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." }));
});

afterEach(() => {
  cleanup();
});

/** Seed + `GET /canais/<id>` devolvendo o Canal; `memberId` decide o Papel (Rafael administra, Júlia é Membro). */
async function montar(id: string, canal: CanalNaFicha | null, memberId = "mem_rafael", totalDeConversas = 3) {
  if (canal) rotas[`GET /canais/${id}`] = () => resposta(200, { ok: true, dados: canal });
  else rotas[`GET /canais/${id}`] = () => resposta(404, { ok: false, error: "Canal não encontrado.", codigo: "NAO_ENCONTRADO" });
  rotas[`GET /conversas?estado=ativo&canalId=${id}&limite=20&deslocamento=0`] = () =>
    resposta(200, { ok: true, itens: [], total: totalDeConversas });
  const transporte: Transporte = {
    gravar: gravar as unknown as Transporte["gravar"],
    hidratar: hidratar as unknown as Transporte["hidratar"],
  };
  const params = Promise.resolve({ canal: id });
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
          <Suspense fallback="carregando">
            <CanalPage params={params} />
          </Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

function chamadasRest() {
  return fetchMock.mock.calls as Array<[string, RequestInit | undefined]>;
}

/** U-092: Desconectar e Arquivar moram no ⋯ "Ações de {Canal}" do cabeçalho (eram botões soltos na seção Conexão). */
async function itemDoMenu(nome: string, canal = "Suporte do Zap"): Promise<HTMLElement> {
  fireEvent.click(await screen.findByRole("button", { name: `Ações de ${canal}` }));
  return screen.getByRole("menuitem", { name: nome });
}

/** Os itens do ⋯ do cabeçalho, na ordem (abre e fecha o menu). */
async function itensDoMenu(canal = "Suporte do Zap"): Promise<string[]> {
  const gatilho = await screen.findByRole("button", { name: `Ações de ${canal}` });
  fireEvent.click(gatilho);
  const itens = screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
  fireEvent.keyDown(document, { key: "Escape" });
  return itens;
}

describe("08-09 — a ficha do Canal relacional", () => {
  it("(1) Administrador: mostra provedor, origem e Simular conexão; o clique faz POST sem corpo e re-hidrata", async () => {
    rotas["POST /canais/uuid-1/simular-conexao"] = () => resposta(200, { ok: true, dados: { id: "uuid-1", conexao: "conectada" } });
    await montar("uuid-1", canalRelacional());

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    // Terceira passada · P3-1 (r2-crm-1-01): o provedor é dito UMA vez, na linha Provedor ("WhatsApp não oficial"). O
    // selo saiu da faixa do cabeçalho e, aqui, também da linha: "não oficial" só repetiria o rótulo. U-128: o selo
    // "cadastrado" saiu.
    expect(screen.getAllByText("WhatsApp não oficial", { selector: "span" })).toHaveLength(1);
    expect(screen.queryAllByText("não oficial")).toHaveLength(0);
    expect(screen.queryByText("cadastrado")).toBeNull();
    const botao = screen.getByRole("button", { name: "Simular conexão" });
    expect(screen.queryByRole("button", { name: "Desconectar" })).toBeNull();
    // U-092: desconectado, o ⋯ só tem o Arquivar (Desconectar não se aplica).
    expect(await itensDoMenu()).toEqual(["Arquivar"]);

    fireEvent.click(botao);

    await waitFor(() => expect(hidratar).toHaveBeenCalled());
    const posts = chamadasRest().filter(([url]) => url === "http://api/canais/uuid-1/simular-conexao");
    expect(posts).toHaveLength(1);
    const [, init] = posts[0]!;
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeUndefined();
    const cabecalhos = init?.headers as Record<string, string>;
    expect(cabecalhos["authorization"]).toBe("Bearer tok");
    expect(Object.keys(cabecalhos).map((k) => k.toLowerCase())).not.toContain("content-type");
    expect(await screen.findByText("Conexão simulada.")).toBeTruthy();
  });

  it("(2) Membro: o botão Simular conexão não existe (e nenhuma ação de Canal é oferecida)", async () => {
    await montar("uuid-1", canalRelacional(), "mem_julia");

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Desconectar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Arquivar" })).toBeNull();
    // Sem item para o Membro, o ⋯ nem existe.
    expect(screen.queryByRole("button", { name: "Ações de Suporte do Zap" })).toBeNull();
  });

  it("(3) Canal conectado por simulação: marca, aviso fixo e o botão Desconectar", async () => {
    rotas["POST /canais/uuid-1/desconectar"] = () => resposta(200, { ok: true, dados: { id: "uuid-1", conexao: "desconectada" } });
    await montar("uuid-1", canalRelacional({ conexao: "conectada", conexaoSimulada: true }));

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.getAllByText("conexão simulada").length).toBeGreaterThan(0);
    expect(screen.getByText(AVISO_DA_SIMULACAO)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();

    fireEvent.click(await itemDoMenu("Desconectar"));

    await waitFor(() => expect(chamadasRest().some(([url]) => url === "http://api/canais/uuid-1/desconectar")).toBe(true));
    await waitFor(() => expect(hidratar).toHaveBeenCalled());
    expect(await screen.findByText("Canal desconectado.")).toBeTruthy();
  });

  it("CR-01 (16-17) + U-092: o Canal ligado a um provedor e conectado não simula e diz só que está conectado (sem a frase de simulação)", async () => {
    // Revisão da segunda passada: a frase do CR-01 ("não volta a ser simulado… ligue-o de novo ao provedor") aparecia no
    // Canal real CONECTADO, falando de uma simulação que em produção nem existe e de uma reconexão sem botão.
    await montar("uuid-1", canalRelacional({ ligadoAoProvedor: true, conexao: "conectada" }));

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(screen.queryByText(FRASE_DO_CANAL_REAL)).toBeNull();
    expect(screen.getByText("Canal conectado.")).toBeTruthy();
    expect(await itemDoMenu("Arquivar")).toBeTruthy();
  });

  it("U-092 (revisão): quem não pode conectar lê \"Quem administra…\"; o Canal arquivado diz que não se conecta, para todos", async () => {
    await montar("uuid-1", canalRelacional({ ligadoAoProvedor: true, conexao: "desconectada" }), "mem_julia");
    expect(await screen.findByText("Quem administra o Espaço de Trabalho conecta este Canal.")).toBeTruthy();
    expect(screen.queryByText(FRASE_DO_CANAL_REAL)).toBeNull();
    cleanup();

    // O arquivado: nem quem administra o conecta, e a frase não manda ninguém procurar quem conecta.
    await montar("uuid-1", canalRelacional({ estado: "arquivado", conexao: "desconectada", ligadoAoProvedor: true }));
    expect(await screen.findByText("Um Canal arquivado não se conecta: a conta pode ser conectada de novo num Canal novo.")).toBeTruthy();
    expect(screen.queryByText("Quem administra o Espaço de Trabalho conecta este Canal.")).toBeNull();
    expect(screen.queryByText(FRASE_DO_CANAL_REAL)).toBeNull();
  });

  it("CR-01 + Sessão 4: o não oficial ligado e desconectado não simula, e reconectar é o botão Conectar (QR code), não a frase antiga", async () => {
    await montar("uuid-1", canalRelacional({ ligadoAoProvedor: true, conexao: "desconectada" }));

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByText(FRASE_DO_CANAL_REAL)).toBeNull();
  });

  it("CR-01 (16-17): Canal ligado a um provedor e conectado: Desconectar aparece e Simular conexão não", async () => {
    await montar("uuid-1", canalRelacional({ ligadoAoProvedor: true, conexao: "conectada" }));

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    // U-092: o Arquivar vem no fim, depois do separador, em vermelho.
    expect(await itensDoMenu()).toEqual(["Desconectar", "Arquivar"]);
    expect((await itemDoMenu("Arquivar")).getAttribute("data-destrutivo")).toBe("true");
  });

  it("(4) Arquivar pede confirmação e só então faz POST …/arquivar", async () => {
    rotas["POST /canais/uuid-1/arquivar"] = () => resposta(200, { ok: true, dados: { id: "uuid-1", estado: "arquivado" } });
    await montar("uuid-1", canalRelacional());

    fireEvent.click(await itemDoMenu("Arquivar"));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Arquivar o Canal?")).toBeTruthy();
    expect(
      within(dialogo).getByText(
        "Ele é desconectado e sai das listas de Canais ativos. As Conversas ficam como histórico; o número pode ser conectado de novo num Canal novo.",
      ),
    ).toBeTruthy();
    expect(chamadasRest().some(([url]) => String(url).endsWith("/arquivar"))).toBe(false);

    fireEvent.click(within(dialogo).getByRole("button", { name: "Arquivar" }));

    await waitFor(() => expect(chamadasRest().some(([url]) => url === "http://api/canais/uuid-1/arquivar")).toBe(true));
    await waitFor(() => expect(hidratar).toHaveBeenCalled());
    expect(await screen.findByText("Canal arquivado.")).toBeTruthy();
  });

  it("(5) Setor do Canal relacional grava por PATCH /canais/:id e re-hidrata, sem a operação antiga", async () => {
    rotas["PATCH /canais/uuid-1"] = () => resposta(200, { ok: true, dados: { id: "uuid-1", filaPadraoId: "fila_com" } });
    await montar("uuid-1", canalRelacional());

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    // Terceira passada · P3-1 (U-080): o seletor se acha pelo nome do rótulo da linha, não pela posição.
    fireEvent.click(screen.getByRole("combobox", { name: "Setor (Fila padrão)" }));
    fireEvent.click(await screen.findByRole("option", { name: "Comercial" }));

    // O mesmo endereço também é o GET da ficha: o PATCH é a chamada com método próprio.
    const patch = () => chamadasRest().find(([url, init]) => url === "http://api/canais/uuid-1" && init?.method === "PATCH");
    await waitFor(() => expect(patch()).toBeTruthy());
    const [, init] = patch()!;
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init?.body as string)).toEqual({ filaPadraoId: "fila_com" });
    expect((init?.headers as Record<string, string>)["content-type"]).toBe("application/json");
    await waitFor(() => expect(hidratar).toHaveBeenCalled());
    expect(gravar).not.toHaveBeenCalled();
  });

  it("(6) Canal que a api não conhece (404): \"Canal não encontrado.\", sem gravar nada", async () => {
    await montar("chn_wpp", null);

    expect(await screen.findByText("Canal não encontrado.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(gravar).not.toHaveBeenCalled();
    // Nenhuma Conversa é pedida para um Canal que não existe.
    expect(chamadasRest().some(([url]) => String(url).includes("/conversas"))).toBe(false);
  });

  it("(7) as Conversas do Canal vêm de /conversas?canalId=…&limite=20 e o número é o total da resposta", async () => {
    await montar("uuid-1", canalRelacional(), "mem_rafael", 37);

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    // Segunda passada: "37 Conversas", sem o "Conversa(s)" de máquina.
    expect(await screen.findByText(/37 Conversas/)).toBeTruthy();
    const pedido = chamadasRest().find(([url]) => String(url).includes("/conversas"));
    expect(pedido).toBeTruthy();
    const url = new URL(String(pedido![0]));
    expect(url.searchParams.get("canalId")).toBe("uuid-1");
    expect(url.searchParams.get("limite")).toBe("20");
  });

  it("(8) a ficha mostra o Setor, o identificador e quem configurou a partir do Canal da api", async () => {
    await montar("uuid-1", canalRelacional({ filaPadraoId: "fila_com", configuradoPor: "mem_rafael" }));

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    // U-128: a conta uma vez, no formato de exibição; o identificador canônico fica nos "Detalhes técnicos", recolhidos.
    expect(screen.getByText("+55 11 97777-0001")).toBeTruthy();
    expect(screen.getByText("+5511977770001").closest("details")).not.toBeNull();
    expect(screen.getByText("Detalhes técnicos")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ver a Fila" }).getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes/filas/fila_com");
    const seed = buildSeed();
    expect(screen.getByText(seed.members.find((m) => m.id === "mem_rafael")!.displayName)).toBeTruthy();
  });
});

describe("Sessão 8 — a ficha do Canal do Instagram conecta de verdade", () => {
  const instagram = (sobre: Partial<CanalNaFicha> = {}) =>
    canalRelacional({ nome: "Instagram da loja", tipo: "instagram", provedor: "instagram-graph", identificadorExterno: "loja.n1", ...sobre });

  it("Administrador: \"Conectar com o Instagram\" no lugar de Simular; o clique pede a URL e leva o navegador para lá", async () => {
    irParaForaDoApp.mockReset();
    rotas["POST /canais/uuid-1/instagram/autorizar"] = () =>
      resposta(200, { ok: true, dados: { url: "https://www.instagram.com/oauth/authorize?state=abc" } });
    await montar("uuid-1", instagram());

    expect(await screen.findByRole("heading", { name: /Instagram da loja/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(screen.getByText(/entre com a conta @loja\.n1/)).toBeTruthy();
    // U-064: Conversa com maiúscula, como no glossário.
    expect(screen.getByText("só o Contato reabre a Conversa")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Conectar com o Instagram" }));

    await waitFor(() => expect(irParaForaDoApp).toHaveBeenCalledWith("https://www.instagram.com/oauth/authorize?state=abc"));
    const posts = chamadasRest().filter(([url]) => url === "http://api/canais/uuid-1/instagram/autorizar");
    expect(posts).toHaveLength(1);
    expect(posts[0]![1]?.method).toBe("POST");
  });

  it("a recusa da api (integração não configurada) aparece na ficha e não sai do app", async () => {
    irParaForaDoApp.mockReset();
    rotas["POST /canais/uuid-1/instagram/autorizar"] = () =>
      resposta(503, { ok: false, error: "A integração com o Instagram não está configurada neste ambiente.", codigo: "INSTAGRAM_NAO_CONFIGURADO" });
    await montar("uuid-1", instagram());

    fireEvent.click(await screen.findByRole("button", { name: "Conectar com o Instagram" }));

    expect(await screen.findByText("A integração com o Instagram não está configurada neste ambiente.")).toBeTruthy();
    expect(irParaForaDoApp).not.toHaveBeenCalled();
  });

  it("conectado de verdade: mostra a conta lida da Meta, sem marca de simulação nem botão de conectar", async () => {
    rotas["GET /canais/uuid-1/instagram/conta"] = () =>
      resposta(200, { ok: true, dados: { usuario: "loja.n1", nome: "Loja N1", fotoUrl: "https://cdn.exemplo/loja.jpg" } });
    await montar("uuid-1", instagram({ conexao: "conectada", conexaoSimulada: false, conectadaEm: "2026-11-09T12:00:00.000Z" }));

    expect(await screen.findByText("Loja N1")).toBeTruthy();
    expect(screen.getByText("Conectado como")).toBeTruthy();
    expect(screen.queryByText(AVISO_DA_SIMULACAO)).toBeNull();
    expect(screen.queryByRole("button", { name: "Conectar com o Instagram" })).toBeNull();
    expect(await itemDoMenu("Desconectar", "Instagram da loja")).toBeTruthy();
    // U-092: o texto do login só mora junto do botão, que não existe com o Canal conectado.
    expect(screen.queryByText(/O botão abre o login do Instagram/)).toBeNull();
  });

  it("Membro não vê o botão de conectar", async () => {
    await montar("uuid-1", instagram(), "mem_julia");
    expect(await screen.findByRole("heading", { name: /Instagram da loja/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar com o Instagram" })).toBeNull();
  });
});

describe("Sessão 4 — a ficha do WhatsApp não oficial conecta lendo um QR code", () => {
  const QR = {
    ok: true,
    dados: { situacao: "qrcode", qrcode: { imagem: "data:image/png;base64,iVBORw0KGgo=", codigoDePareamento: "WXYZ1234" } },
  };
  const semSimulacao = (sobre: Partial<CanalNaFicha> = {}) => canalRelacional({ simulacaoPermitida: false, ...sobre });

  it("produção (sem simulação): Conectar é o botão de conexão e Simular conexão não existe", async () => {
    await montar("uuid-1", semSimulacao());

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(screen.getByText(/leia\. Desconectar tira o aparelho da lista/)).toBeTruthy();
  });

  it("onde a simulação é permitida (desenvolvimento): Conectar e Simular conexão convivem", async () => {
    await montar("uuid-1", canalRelacional());

    expect(await screen.findByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simular conexão" })).toBeTruthy();
  });

  it("Canal com erro: o botão serve de Reconectar", async () => {
    await montar("uuid-1", semSimulacao({ conexao: "com_erro", ligadoAoProvedor: true }));

    expect(await screen.findByRole("button", { name: "Reconectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(await itemDoMenu("Desconectar")).toBeTruthy();
  });

  it("Canal conectado de verdade: sem Conectar, com Desconectar", async () => {
    await montar("uuid-1", semSimulacao({ conexao: "conectada", ligadoAoProvedor: true }));

    expect(await itemDoMenu("Desconectar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reconectar" })).toBeNull();
  });

  it("Membro não vê Conectar (a tela só esconde; quem barra é o servidor)", async () => {
    await montar("uuid-1", semSimulacao(), "mem_julia");

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
  });

  it("outros provedores não ganham o Conectar do QR code: o Instagram tem o login dele; o e-mail tem o painel dele (Fase 17), sem simulação em produção", async () => {
    await montar("uuid-1", semSimulacao({ tipo: "instagram", provedor: "instagram-graph", identificadorExterno: "loja.n1" }));
    expect(await screen.findByRole("button", { name: "Conectar com o Instagram" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    cleanup();

    await montar("uuid-1", semSimulacao({ tipo: "email", provedor: "email-imap-smtp" }));
    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
  });

  it("o clique em Conectar abre o painel: POST …/conectar sem corpo, o QR code, o código de pareamento e só o final do número", async () => {
    rotas["POST /canais/uuid-1/conectar"] = () => resposta(200, QR);
    await montar("uuid-1", semSimulacao());

    fireEvent.click(await screen.findByRole("button", { name: "Conectar" }));

    const dialogo = await screen.findByRole("dialog", { name: "Conectar o WhatsApp" });
    expect(within(dialogo).getByText("Conectar o WhatsApp")).toBeTruthy();
    expect(within(dialogo).getByText(/final 0001/)).toBeTruthy();
    const imagem = await within(dialogo).findByAltText("QR code para conectar o WhatsApp deste Canal");
    expect(imagem.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(within(dialogo).getByText("WXYZ1234")).toBeTruthy();
    // O número inteiro nunca aparece no painel.
    expect(dialogo.textContent).not.toContain("5511977770001");

    const posts = chamadasRest().filter(([url, init]) => url === "http://api/canais/uuid-1/conectar" && init?.method === "POST");
    expect(posts).toHaveLength(1);
    const [, init] = posts[0]!;
    expect(init?.body).toBeUndefined();
    const cabecalhos = init?.headers as Record<string, string>;
    expect(cabecalhos["authorization"]).toBe("Bearer tok");
    expect(Object.keys(cabecalhos).map((k) => k.toLowerCase())).not.toContain("content-type");

    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("?conectar=1 (depois de criar o Canal): abre o painel sozinho, uma vez, e limpa o endereço", async () => {
    rotas["POST /canais/uuid-1/conectar"] = () => resposta(200, QR);
    parametros.atual = new URLSearchParams("conectar=1");
    await montar("uuid-1", semSimulacao());

    expect(await screen.findByRole("dialog", { name: "Conectar o WhatsApp" })).toBeTruthy();
    expect(await screen.findByAltText("QR code para conectar o WhatsApp deste Canal")).toBeTruthy();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/crm/caixa-de-entrada/configuracoes/canais/uuid-1"));
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(chamadasRest().filter(([url, init]) => url === "http://api/canais/uuid-1/conectar" && init?.method === "POST")).toHaveLength(1);
  });

  it("sem ?conectar=1, o painel não abre e o endereço não é tocado", async () => {
    await montar("uuid-1", semSimulacao());

    expect(await screen.findByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();
    expect(chamadasRest().some(([url]) => String(url).endsWith("/conectar"))).toBe(false);
  });

  it("?conectar=1 para quem não pode conectar, ou num Canal que não conecta por QR: não abre, mas limpa o endereço", async () => {
    parametros.atual = new URLSearchParams("conectar=1");
    await montar("uuid-1", semSimulacao(), "mem_julia");
    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    router.replace.mockReset();

    await montar("uuid-1", semSimulacao({ tipo: "instagram", provedor: "instagram-graph", identificadorExterno: "loja.n1" }));
    expect(await screen.findByRole("button", { name: "Conectar com o Instagram" })).toBeTruthy();
    await waitFor(() => expect(router.replace).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(chamadasRest().some(([url]) => String(url).endsWith("/conectar"))).toBe(false);
  });
});

describe("Sessão 7 — a ficha do WhatsApp oficial conecta colando o token", () => {
  const TOKEN = "EAAG-token-permanente-de-teste-1234567890";
  const oficial = (sobre: Partial<CanalNaFicha> = {}) =>
    canalRelacional({ provedor: "whatsapp-cloud", simulacaoPermitida: false, ...sobre });
  const NUMERO = { ok: true, dados: { phoneNumberId: "1098765432100", wabaId: "100200300400500", numeroExibido: "+55 11 97777-0001" } };
  const posts = (caminho: string) => chamadasRest().filter(([url, init]) => url === `http://api${caminho}` && init?.method === "POST");

  it("produção (sem simulação): Conectar é o botão de conexão, Simular conexão não existe, e o texto fala do token", async () => {
    await montar("uuid-1", oficial());

    expect(await screen.findByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simular conexão" })).toBeNull();
    expect(screen.getByText(/O botão pede o ID do número, o ID da conta do WhatsApp Business e o token/)).toBeTruthy();
  });

  it("onde a simulação é permitida (desenvolvimento): Conectar e Simular conexão convivem", async () => {
    await montar("uuid-1", oficial({ simulacaoPermitida: true }));

    expect(await screen.findByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Simular conexão" })).toBeTruthy();
  });

  it("Canal com erro: o botão serve de Reconectar", async () => {
    await montar("uuid-1", oficial({ conexao: "com_erro", ligadoAoProvedor: true }));

    expect(await screen.findByRole("button", { name: "Reconectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
  });

  it("Canal conectado de verdade: sem Conectar, com Desconectar, e a ficha mostra o número e os dois IDs lidos da api (nunca o token)", async () => {
    rotas["GET /canais/uuid-1/whatsapp-oficial/numero"] = () => resposta(200, NUMERO);
    await montar("uuid-1", oficial({ conexao: "conectada", ligadoAoProvedor: true }));

    expect(await itemDoMenu("Desconectar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    // U-128: o número uma vez (o da Meta), e os dois IDs nos "Detalhes técnicos", recolhidos.
    expect(await screen.findByText("+55 11 97777-0001")).toBeTruthy();
    expect(screen.getAllByText("+55 11 97777-0001")).toHaveLength(1);
    expect(screen.getByText("1098765432100").closest("details")).not.toBeNull();
    expect(screen.getByText("100200300400500").closest("details")).not.toBeNull();
    // U-092: o texto do token só mora junto do botão, que não existe com o Canal conectado.
    expect(screen.queryByText(/O botão pede o ID do número/)).toBeNull();
    expect(document.body.textContent).not.toContain("token-permanente");
  });

  it("U-128 (revisão): o número da Meta vai no formato dos cartões, e o Canal chamado pelo próprio número não o repete na linha da conta", async () => {
    // A Meta devolve "+1 555-203-6473"; os cartões e o valor de antes da resposta dizem "+1 555 203-6473".
    const DA_META = { ok: true, dados: { phoneNumberId: "1098765432100", wabaId: "100200300400500", numeroExibido: "+1 555-203-6473" } };
    rotas["GET /canais/uuid-1/whatsapp-oficial/numero"] = () => resposta(200, DA_META);
    await montar("uuid-1", oficial({ nome: "Vendas EUA", identificadorExterno: "+15552036473", conexao: "conectada", ligadoAoProvedor: true }));
    await waitFor(() => expect(chamadasRest().some(([url]) => String(url).endsWith("/whatsapp-oficial/numero"))).toBe(true));
    expect(await screen.findByText("+1 555 203-6473")).toBeTruthy();
    expect(screen.queryByText("+1 555-203-6473")).toBeNull();
    cleanup();

    // O caso auditado: o Canal se chama "+1 555 203-6473". O título já diz o número: a linha da conta não o repete.
    rotas["GET /canais/uuid-1/whatsapp-oficial/numero"] = () => resposta(200, DA_META);
    await montar("uuid-1", oficial({ nome: "+1 555 203-6473", identificadorExterno: "+15552036473", conexao: "conectada", ligadoAoProvedor: true }));
    expect(await screen.findByRole("heading", { name: /\+1 555 203-6473/ })).toBeTruthy();
    await waitFor(() => expect(screen.getByText("1098765432100")).toBeTruthy());
    expect(screen.queryByText("Número")).toBeNull();
    expect(screen.queryByText("+1 555-203-6473")).toBeNull();
    // O identificador canônico continua nos "Detalhes técnicos", recolhidos.
    expect(screen.getByText("+15552036473").closest("details")).not.toBeNull();
  });

  it("Canal que ainda não está conectado de verdade não lê o número (nenhuma chamada a /whatsapp-oficial/numero)", async () => {
    await montar("uuid-1", oficial());

    expect(await screen.findByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(chamadasRest().some(([url]) => String(url).endsWith("/whatsapp-oficial/numero"))).toBe(false);
  });

  it("Membro não vê Conectar (a tela só esconde; quem barra é o servidor)", async () => {
    await montar("uuid-1", oficial(), "mem_julia");

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
  });

  it("Conectar abre o painel do TOKEN (não o do QR code): nenhuma chamada à api até enviar; enviar faz POST com os três valores aparados, fecha e avisa", async () => {
    rotas["POST /canais/uuid-1/whatsapp-oficial/conectar"] = () => resposta(200, { ok: true, dados: oficial({ conexao: "conectada", ligadoAoProvedor: true }) });
    await montar("uuid-1", oficial());

    fireEvent.click(await screen.findByRole("button", { name: "Conectar" }));

    const dialogo = await screen.findByRole("dialog", { name: "Conectar o WhatsApp oficial" });
    expect(within(dialogo).getByText("Conectar o WhatsApp oficial")).toBeTruthy();
    expect(within(dialogo).getByText(/final 0001/)).toBeTruthy();
    expect(within(dialogo).queryByAltText("QR code para conectar o WhatsApp deste Canal")).toBeNull();
    // Abrir o painel não chama a api: nem a rota do QR code nem a do token.
    expect(posts("/canais/uuid-1/conectar")).toHaveLength(0);
    expect(posts("/canais/uuid-1/whatsapp-oficial/conectar")).toHaveLength(0);

    fireEvent.change(within(dialogo).getByLabelText(/^ID do número de telefone/), { target: { value: " 1098765432100 " } });
    fireEvent.change(within(dialogo).getByLabelText(/^ID da conta do WhatsApp Business/), { target: { value: "100200300400500\n" } });
    fireEvent.change(within(dialogo).getByLabelText(/^Token de acesso/), { target: { value: ` ${TOKEN}\n` } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Conectar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const enviados = posts("/canais/uuid-1/whatsapp-oficial/conectar");
    expect(enviados).toHaveLength(1);
    expect(JSON.parse(enviados[0]![1]!.body as string)).toEqual({ phoneNumberId: "1098765432100", wabaId: "100200300400500", token: TOKEN });
    expect(await screen.findByText("WhatsApp oficial conectado.")).toBeTruthy();
    // O token só foi no corpo do POST: nunca na URL de nenhuma chamada.
    expect(chamadasRest().some(([url]) => String(url).includes(TOKEN))).toBe(false);
  });

  it("?conectar=1 (depois de criar o Canal oficial): abre o painel do token sozinho, uma vez, e limpa o endereço", async () => {
    parametros.atual = new URLSearchParams("conectar=1");
    await montar("uuid-1", oficial());

    const dialogo = await screen.findByRole("dialog", { name: "Conectar o WhatsApp oficial" });
    expect(within(dialogo).getByText("Conectar o WhatsApp oficial")).toBeTruthy();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/crm/caixa-de-entrada/configuracoes/canais/uuid-1"));
    expect(router.replace).toHaveBeenCalledTimes(1);
  });

  it("o não oficial segue abrindo o painel do QR code, não o do token", async () => {
    rotas["POST /canais/uuid-1/conectar"] = () =>
      resposta(200, { ok: true, dados: { situacao: "qrcode", qrcode: { imagem: "data:image/png;base64,iVBORw0KGgo=" } } });
    await montar("uuid-1", canalRelacional({ simulacaoPermitida: false }));

    fireEvent.click(await screen.findByRole("button", { name: "Conectar" }));

    const dialogo = await screen.findByRole("dialog", { name: "Conectar o WhatsApp" });
    expect(within(dialogo).getByText("Conectar o WhatsApp")).toBeTruthy();
    expect(within(dialogo).queryByText("Conectar o WhatsApp oficial")).toBeNull();
    expect(within(dialogo).queryByLabelText(/^Token de acesso/)).toBeNull();
    expect(await within(dialogo).findByAltText("QR code para conectar o WhatsApp deste Canal")).toBeTruthy();
  });
});

/**
 * 7.3.5 — a seção "Mensagens de modelo" da ficha do WhatsApp oficial lista os modelos que a Meta aprovou para o Canal
 * (`GET /canais/:id/modelos`, todos os estados), com o motivo da rejeição e o que o CRM ainda não envia, e "Sincronizar com a
 * Meta" (`POST …/modelos/sincronizar`) só para quem pode conectar o Canal e só com o número conectado de verdade.
 */
describe("Sessão 7 — as Mensagens de modelo na ficha do WhatsApp oficial (7.3.5)", () => {
  const oficial = (sobre: Partial<CanalNaFicha> = {}) =>
    canalRelacional({ provedor: "whatsapp-cloud", simulacaoPermitida: false, conexao: "conectada", ligadoAoProvedor: true, ...sobre });
  const modelo = (id: string, nome: string, extras: Record<string, unknown> = {}) => ({
    id,
    canalId: "uuid-1",
    idNoProvedor: `meta_${id}`,
    nome,
    idioma: "pt_BR",
    categoria: "utilidade",
    estado: "aprovado",
    motivoDeRejeicao: null,
    componentes: [{ type: "BODY", text: "Olá {{1}}" }],
    quantidadeDeVariaveis: 1,
    sincronizadoEm: "2026-11-13T12:00:00.000Z",
    enviavel: true,
    motivoDeNaoEnviavel: null,
    ...extras,
  });
  const lista = (itens: unknown[]) => () => resposta(200, { ok: true, itens, total: itens.length });
  const pedidosDeModelos = () => chamadasRest().filter(([url]) => String(url).includes("/modelos"));
  const linha = (nome: string) => document.querySelector(`[data-modelo="${nome}"]`) as HTMLElement;

  it("(1) lista cada modelo com idioma, categoria, estado e variáveis; o rejeitado traz o motivo da Meta; o aprovado que o CRM não envia diz por quê", async () => {
    rotas["GET /canais/uuid-1/modelos"] = lista([
      modelo("m1", "pedido_saiu", { quantidadeDeVariaveis: 2 }),
      modelo("m2", "promocao", { estado: "rejeitado", categoria: "marketing", motivoDeRejeicao: "INVALID_FORMAT", enviavel: false }),
      modelo("m3", "com_imagem", { enviavel: false, motivoDeNaoEnviavel: "Modelo com cabeçalho de imagem, vídeo ou documento: o CRM ainda não envia a mídia do cabeçalho." }),
      modelo("m4", "em_analise", { estado: "pendente", enviavel: false }),
    ]);
    await montar("uuid-1", oficial());

    await waitFor(() => expect(linha("pedido_saiu")).toBeTruthy());
    expect(within(linha("pedido_saiu")).getByText("Aprovado")).toBeTruthy();
    expect(linha("pedido_saiu").textContent).toContain("pt_BR · Utilidade · 2 variáveis");
    expect(within(linha("promocao")).getByText("Rejeitado")).toBeTruthy();
    expect(linha("promocao").textContent).toContain("Marketing");
    expect(linha("promocao").textContent).toContain("Motivo da Meta: INVALID_FORMAT");
    // U-119: o aprovado que o CRM não envia não leva o selo verde: "Não enviável pelo CRM", com o motivo na dica e na linha.
    expect(within(linha("com_imagem")).queryByText("Aprovado")).toBeNull();
    const selo = within(linha("com_imagem")).getByText("Não enviável pelo CRM");
    expect(selo.getAttribute("title")).toContain("Modelo com cabeçalho de imagem");
    expect(linha("com_imagem").textContent).toContain("Aprovado na Meta, mas o CRM não envia: Modelo com cabeçalho de imagem");
    expect(within(linha("em_analise")).getByText("Em análise")).toBeTruthy();
    // O topo diz quantos saem pelo CRM, e os enviáveis vêm primeiro; o pé diz a última leitura da Meta.
    expect(screen.getByText("1 de 4 enviáveis pelo CRM.")).toBeTruthy();
    const ordem = Array.from(document.querySelectorAll("[data-modelo]")).map((no) => no.getAttribute("data-modelo"));
    expect(ordem[0]).toBe("pedido_saiu");
    expect(screen.getByText(/Última sincronização:/)).toBeTruthy();
  });

  it("(2) Administrador com o número conectado: “Sincronizar com a Meta” faz POST sem corpo e diz quantos vieram, mudaram e saíram", async () => {
    rotas["GET /canais/uuid-1/modelos"] = lista([modelo("m1", "pedido_saiu")]);
    rotas["POST /canais/uuid-1/modelos/sincronizar"] = () => resposta(200, { ok: true, dados: { criados: 1, atualizados: 2, removidos: 0, ignorados: 3 } });
    await montar("uuid-1", oficial());

    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar com a Meta" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Modelos sincronizados com a Meta: 1 novo, 2 atualizados, 0 removidos."));
    expect(screen.getByRole("status").textContent).toContain("3 de um tipo que o CRM ainda não conhece ficaram de fora.");
    const post = chamadasRest().find(([url, init]) => url === "http://api/canais/uuid-1/modelos/sincronizar" && init?.method === "POST");
    expect(post?.[1]?.body).toBeUndefined();
    expect((post?.[1]?.headers as Record<string, string>)["content-type"]).toBeUndefined();
  });

  it("(3) a recusa da api (token vencido, Meta fora do ar…) aparece na seção com a frase dela", async () => {
    rotas["GET /canais/uuid-1/modelos"] = lista([]);
    rotas["POST /canais/uuid-1/modelos/sincronizar"] = () =>
      resposta(409, { ok: false, error: "A Meta recusou o token: ele é inválido, venceu ou não tem acesso a este número. Gere um token novo e tente de novo.", codigo: "TOKEN_RECUSADO" });
    await montar("uuid-1", oficial());

    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar com a Meta" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("A Meta recusou o token"));
  });

  it("(4) Membro lê a lista mas não vê o botão (a tela só esconde; quem barra é o servidor)", async () => {
    rotas["GET /canais/uuid-1/modelos"] = lista([modelo("m1", "pedido_saiu")]);
    await montar("uuid-1", oficial(), "mem_julia");

    await waitFor(() => expect(linha("pedido_saiu")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Sincronizar com a Meta" })).toBeNull();
  });

  it("(5) Canal que não está conectado de verdade (desconectado, ou só simulado) não tem o botão; a lista vazia diz para conectar o número", async () => {
    rotas["GET /canais/uuid-1/modelos"] = lista([]);
    await montar("uuid-1", oficial({ conexao: "desconectada", ligadoAoProvedor: false }));

    expect(await screen.findByText("Conecte o número para trazer os modelos da conta.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sincronizar com a Meta" })).toBeNull();
  });

  it("(6) conectado e sem nenhum modelo: diz como trazê-los (criar na Meta e sincronizar) e por que isso importa", async () => {
    rotas["GET /canais/uuid-1/modelos"] = lista([]);
    await montar("uuid-1", oficial());

    expect(await screen.findByText("Nenhuma Mensagem de modelo sincronizada.")).toBeTruthy();
    expect(screen.getByText(/Crie o modelo no Gerenciador do WhatsApp, na Meta, e use “Sincronizar com a Meta”\./)).toBeTruthy();
  });

  it("(7) a leitura que falha mostra a frase da api, sem derrubar a ficha", async () => {
    rotas["GET /canais/uuid-1/modelos"] = () => resposta(403, { ok: false, error: "Você não pode ver os modelos deste Canal.", codigo: "PERMISSAO" });
    await montar("uuid-1", oficial());

    expect(await screen.findByText("Não foi possível carregar as Mensagens de modelo.")).toBeTruthy();
    expect(screen.getByText("Você não pode ver os modelos deste Canal.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
  });

  it("(8) U-092: o Canal NÃO oficial não tem a seção de modelos (ocupava a coluna larga para dizer que não havia) e nem pede modelos à api", async () => {
    await montar("uuid-1", canalRelacional({ simulacaoPermitida: false }));

    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByText("Mensagens de modelo")).toBeNull();
    expect(screen.queryByText("Nenhuma Mensagem de modelo sincronizada.")).toBeNull();
    // A regra do tipo continua dita nas capacidades.
    expect(screen.getByText("envio livre")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sincronizar com a Meta" })).toBeNull();
    expect(pedidosDeModelos()).toHaveLength(0);
  });
});

describe("Fase 17 — a ficha do Canal de e-mail conecta a caixa e mostra a conta", () => {
  const SENHA = "senha-de-teste-Zx9!";
  const email = (sobre: Partial<CanalNaFicha> = {}) =>
    canalRelacional({
      tipo: "email",
      provedor: "email-imap-smtp",
      identificadorExterno: "vendas@empresa.com.br",
      simulacaoPermitida: false,
      ...sobre,
    });
  const SEM_CONTA = { ok: true, dados: { conta: null, servicosDisponiveis: { google: false, microsoft: false } } };
  const contaDaCaixa = (sobre: Record<string, unknown> = {}) => ({
    ok: true,
    dados: {
      conta: {
        endereco: "vendas@empresa.com.br",
        tipoDeLogin: "senha",
        imap: { host: "imap.empresa.com.br", porta: 993 },
        smtp: { host: "smtp.empresa.com.br", porta: 465 },
        conectadaEm: "2026-11-18T10:00:00.000Z",
        motivoDaQueda: null,
        caiuEm: null,
        ...sobre,
      },
      servicosDisponiveis: { google: false, microsoft: false },
    },
  });
  const posts = (caminho: string) => chamadasRest().filter(([url, init]) => url === `http://api${caminho}` && init?.method === "POST");

  it("Conectar abre o painel do e-mail; 'Outro servidor' com a senha certa conecta, fecha, re-hidrata e avisa", async () => {
    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, SEM_CONTA);
    rotas["POST /canais/uuid-1/email/conectar"] = () => resposta(200, { ok: true, dados: email({ conexao: "conectada", ligadoAoProvedor: true }) });
    await montar("uuid-1", email());

    fireEvent.click(await screen.findByRole("button", { name: "Conectar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Conectar a caixa de e-mail" });
    expect(within(dialogo).getByText("Conectar a caixa de e-mail")).toBeTruthy();
    // O QR code e o token não são deste Canal; sem Google e Microsoft no servidor, só "Outro servidor".
    expect(within(dialogo).queryByRole("button", { name: "Entrar com o Google" })).toBeNull();
    expect(posts("/canais/uuid-1/email/conectar")).toHaveLength(0);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Outro servidor" }));

    fireEvent.change(within(dialogo).getByLabelText(/^Senha ou senha de app/), { target: { value: SENHA } });
    fireEvent.change(within(dialogo).getByLabelText(/^Servidor IMAP/), { target: { value: "imap.empresa.com.br" } });
    fireEvent.change(within(dialogo).getByLabelText(/^Servidor SMTP/), { target: { value: "smtp.empresa.com.br" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Conectar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const enviados = posts("/canais/uuid-1/email/conectar");
    expect(enviados).toHaveLength(1);
    expect(JSON.parse(enviados[0]![1]!.body as string)).toEqual({
      usuario: "vendas@empresa.com.br",
      senha: SENHA,
      imap: { host: "imap.empresa.com.br", porta: 993 },
      smtp: { host: "smtp.empresa.com.br", porta: 465 },
    });
    expect(await screen.findByText("Caixa de e-mail conectada.")).toBeTruthy();
    expect(hidratar).toHaveBeenCalled();
    expect(chamadasRest().some(([url]) => String(url).includes(SENHA))).toBe(false);
  });

  it("Membro não vê Conectar (a tela só esconde; quem barra é o servidor)", async () => {
    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, SEM_CONTA);
    await montar("uuid-1", email(), "mem_julia");
    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
  });

  it("o texto da ficha explica os caminhos e a senha, sem a frase antiga do 'quando a integração chegar'", async () => {
    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, SEM_CONTA);
    await montar("uuid-1", email());
    expect(await screen.findByText(/O botão abre os caminhos para entrar na caixa/)).toBeTruthy();
    expect(screen.queryByText(FRASE_DO_CANAL_REAL)).toBeNull();
  });

  it("conectada com senha: 'Conectada: endereço (senha)' e os servidores; nenhum campo de senha nem de usuário", async () => {
    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, contaDaCaixa());
    await montar("uuid-1", email({ conexao: "conectada", ligadoAoProvedor: true }));

    const linha = await screen.findByText(/^Conectada:/);
    expect(linha.textContent).toBe("Conectada: vendas@empresa.com.br (senha)");
    expect(screen.getByText("imap.empresa.com.br:993")).toBeTruthy();
    expect(screen.getByText("smtp.empresa.com.br:465")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Entrar de novo" })).toBeNull();
    expect(document.querySelector("input[type=password]")).toBeNull();
    expect(screen.queryByLabelText(/^Usuário/)).toBeNull();
  });

  it("conectada pelo Google e pela Microsoft: o jeito de entrar aparece", async () => {
    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, contaDaCaixa({ tipoDeLogin: "microsoft" }));
    await montar("uuid-1", email({ conexao: "conectada", ligadoAoProvedor: true }));
    expect((await screen.findByText(/^Conectada:/)).textContent).toBe("Conectada: vendas@empresa.com.br (Microsoft)");
    cleanup();

    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, contaDaCaixa({ tipoDeLogin: "google" }));
    await montar("uuid-1", email({ conexao: "conectada", ligadoAoProvedor: true }));
    expect((await screen.findByText(/^Conectada:/)).textContent).toBe("Conectada: vendas@empresa.com.br (Google)");
  });

  it("caída: 'Desconectada' com o motivo como TEXTO e 'Entrar de novo', que abre o painel; não repete o Conectar do topo", async () => {
    const motivo = "O servidor IMAP recusou o usuário ou a senha: conecte a caixa de novo. <b>x</b>";
    rotas["GET /canais/uuid-1/email/conta"] = () =>
      resposta(200, contaDaCaixa({ motivoDaQueda: motivo, caiuEm: "2026-11-18T12:00:00.000Z" }));
    await montar("uuid-1", email({ conexao: "desconectada", ligadoAoProvedor: true }));

    expect(await screen.findByText(motivo)).toBeTruthy();
    // O HTML do motivo é texto: nenhum elemento `b` nasce.
    expect(document.querySelector("b")).toBeNull();
    expect(screen.getByText("Desconectada")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Conectar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Entrar de novo" }));
    const dialogo = await screen.findByRole("dialog", { name: "Conectar a caixa de e-mail" });
    expect(within(dialogo).getByText("Conectar a caixa de e-mail")).toBeTruthy();
  });

  it("desconectada sem conta: só Conectar, sem 'Entrar de novo'", async () => {
    rotas["GET /canais/uuid-1/email/conta"] = () => resposta(200, SEM_CONTA);
    await montar("uuid-1", email());
    expect(await screen.findByRole("button", { name: "Conectar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Entrar de novo" })).toBeNull();
    expect(screen.queryByText("Desconectada")).toBeNull();
  });

  it("os outros provedores não leem a conta do e-mail", async () => {
    await montar("uuid-1", canalRelacional());
    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(chamadasRest().some(([url]) => String(url).includes("/email/"))).toBe(false);
  });
});

describe("Fechamento · Frente D2 (U-064): a redação da ficha do Canal", () => {
  const oficial = (sobre: Partial<CanalNaFicha> = {}) =>
    canalRelacional({ provedor: "whatsapp-cloud", simulacaoPermitida: false, conexao: "conectada", ligadoAoProvedor: true, ...sobre });
  const umModelo = {
    id: "m1",
    canalId: "uuid-1",
    idNoProvedor: "meta_m1",
    nome: "pedido_saiu",
    idioma: "pt_BR",
    categoria: "utilidade",
    estado: "aprovado",
    motivoDeRejeicao: null,
    componentes: [{ type: "BODY", text: "Olá {{1}}" }],
    quantidadeDeVariaveis: 1,
    sincronizadoEm: "2026-11-13T12:00:00.000Z",
    enviavel: true,
    motivoDeNaoEnviavel: null,
  };

  it("(D2-1) o cabeçalho conta as Conversas com o milhar, e quem configurou sem estar no estado é 'Membro não encontrado'", async () => {
    await montar("uuid-1", canalRelacional({ configuradoPor: "mem_que_nao_existe" }), "mem_rafael", 1234);

    expect(await screen.findByText(/1\.234 Conversas/)).toBeTruthy();
    // A frase do CRM inteiro (a das Integrações, "Configurada por"): nem o "não encontrado" solto de antes, nem "indisponível".
    expect(screen.getByText("Membro não encontrado")).toBeTruthy();
    expect(screen.queryByText("não encontrado")).toBeNull();
    expect(screen.queryByText(/\b1234\b|indisponível/)).toBeNull();
  });

  it("(D2-2) a sincronização dos modelos põe o milhar e concorda o verbo com o número ('1 … ficou de fora')", async () => {
    rotas["GET /canais/uuid-1/modelos"] = () => resposta(200, { ok: true, itens: [umModelo], total: 1 });
    rotas["POST /canais/uuid-1/modelos/sincronizar"] = () => resposta(200, { ok: true, dados: { criados: 1234, atualizados: 1, removidos: 0, ignorados: 1 } });
    await montar("uuid-1", oficial());

    fireEvent.click(await screen.findByRole("button", { name: "Sincronizar com a Meta" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Modelos sincronizados com a Meta: 1.234 novos, 1 atualizado, 0 removidos."));
    expect(screen.getByRole("status").textContent).toContain("1 de um tipo que o CRM ainda não conhece ficou de fora.");
    expect(screen.getByText("1 de 1 enviável pelo CRM.")).toBeTruthy();
    expect(within(document.querySelector("[data-modelo=\"pedido_saiu\"]") as HTMLElement).getByText(/1 variável$/)).toBeTruthy();
  });
});

/**
 * Terceira passada · P3-1 (r2-crm-1-01, U-080, U-019): a faixa do cabeçalho só com o que pede atenção, o selo do
 * provedor só na linha Provedor e só quando acrescenta ao rótulo, os seletores da Configuração com o nome do rótulo
 * da linha e o Canal não encontrado com a trilha e a volta às Configurações da Caixa.
 */
describe("Terceira passada · P3-1: o cabeçalho, os seletores e o não encontrado da ficha do Canal", () => {
  /** A faixa de baixo do cabeçalho (os `details` do PageHeader): o que vem logo depois do `<header>` da tela. */
  const faixa = (): HTMLElement | null => (document.querySelector("header.cabecalho-de-tela")?.nextElementSibling as HTMLElement | null) ?? null;
  /** O valor da linha Provedor do painel Configuração. */
  const linhaDoProvedor = (): HTMLElement => screen.getByText("Provedor", { selector: "dt" }).nextElementSibling as HTMLElement;

  it("(r2-crm-1-01) o Canal ativo e conectado de verdade não tem a faixa; o selo do provedor mora só na linha Provedor, e só quando acrescenta ao rótulo", async () => {
    // WhatsApp não oficial: o rótulo já diz o selo, e nada o repete.
    await montar("uuid-1", canalRelacional({ conexao: "conectada", ligadoAoProvedor: true }));
    expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
    expect(faixa()).toBeNull();
    expect(linhaDoProvedor().textContent).toBe("WhatsApp não oficial");
    expect(screen.queryAllByText("não oficial")).toHaveLength(0);
    cleanup();

    // Instagram: "oficial" acrescenta ao rótulo e aparece uma vez, na linha Provedor.
    await montar(
      "uuid-1",
      canalRelacional({ nome: "Instagram da loja", tipo: "instagram", provedor: "instagram-graph", identificadorExterno: "loja.n1", conexao: "conectada", ligadoAoProvedor: true }),
    );
    expect(await screen.findByRole("heading", { name: /Instagram da loja/ })).toBeTruthy();
    expect(faixa()).toBeNull();
    expect(within(linhaDoProvedor()).getByText("oficial")).toBeTruthy();
    expect(screen.getAllByText("oficial")).toHaveLength(1);
    cleanup();

    // E-mail: "IMAP/SMTP" acrescenta e aparece uma vez, na linha Provedor.
    await montar(
      "uuid-1",
      canalRelacional({ nome: "Caixa do suporte", tipo: "email", provedor: "email-imap-smtp", identificadorExterno: "suporte@empresa.com.br", conexao: "conectada", ligadoAoProvedor: true }),
    );
    expect(await screen.findByRole("heading", { name: /Caixa do suporte/ })).toBeTruthy();
    expect(faixa()).toBeNull();
    expect(within(linhaDoProvedor()).getByText("IMAP/SMTP")).toBeTruthy();
    expect(screen.getAllByText("IMAP/SMTP")).toHaveLength(1);
  });

  it("(r2-crm-1-01) com erro, desconectado, simulado ou arquivado, a faixa existe e traz só o estado, nunca o selo do provedor", async () => {
    const casos: ReadonlyArray<readonly [Partial<CanalNaFicha>, readonly string[]]> = [
      [{ conexao: "com_erro", ligadoAoProvedor: true }, ["com erro"]],
      [{ conexao: "desconectada" }, ["desconectada"]],
      [{ conexao: "conectada", conexaoSimulada: true }, ["conexão simulada"]],
      [{ estado: "arquivado", conexao: "desconectada" }, ["arquivado", "desconectada"]],
    ];
    for (const [sobre, esperado] of casos) {
      await montar("uuid-1", canalRelacional(sobre));
      expect(await screen.findByRole("heading", { name: /Suporte do Zap/ })).toBeTruthy();
      const daFaixa = faixa();
      expect(daFaixa, JSON.stringify(sobre)).not.toBeNull();
      for (const texto of esperado) expect(within(daFaixa as HTMLElement).getByText(texto)).toBeTruthy();
      expect(within(daFaixa as HTMLElement).queryByText("não oficial")).toBeNull();
      cleanup();
    }
  });

  it("(U-080) Setor e Origem se chamam pelo rótulo da linha, também desligados para o Membro", async () => {
    await montar("uuid-1", canalRelacional());
    expect(await screen.findByRole("combobox", { name: "Setor (Fila padrão)" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Origem padrão" })).toBeTruthy();
    cleanup();

    await montar("uuid-1", canalRelacional(), "mem_julia");
    const setor = await screen.findByRole("combobox", { name: "Setor (Fila padrão)" });
    const origem = screen.getByRole("combobox", { name: "Origem padrão" });
    for (const seletor of [setor, origem]) {
      expect(seletor.getAttribute("aria-disabled")).toBe("true");
      // O motivo do desligado continua no `title`; o nome é o rótulo, não o valor nem o motivo.
      expect(seletor.getAttribute("title")).toBeTruthy();
    }
  });

  it("(U-019) o Canal não encontrado tem a trilha da ficha e volta às Configurações da Caixa", async () => {
    await montar("chn_inexistente", null);
    expect(await screen.findByText("Canal não encontrado.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Canal não encontrado" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Caixa de Entrada" }).getAttribute("href")).toBe("/crm/caixa-de-entrada");
    expect(screen.getByRole("link", { name: "Configurações" }).getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes");
    expect(screen.getByRole("link", { name: "Voltar para Configurações" }).getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes");
  });
});
