// @vitest-environment jsdom
/**
 * 15-12 Task 3 (3.4.3) — a página da Fila e as Configurações da Caixa contam e
 * listam pelo CRM novo, só por HTTP:
 *
 *   - a Fila F pede `GET /conversas?filaId=F…`; a lista mostra as Conversas com
 *     `contatoNome` e o contador é o `total` da resposta (37), não o tamanho da
 *     página (2);
 *   - a carga de cada Membro elegível pede `GET /conversas?atribuidoId=<membro>&situacao=aberta&limite=1`
 *     (junto com a Fila) e mostra o `total`;
 *   - nas Configurações da Caixa, cada Fila conta por `filaId=<fila>&limite=1` e os
 *     Canais vêm de `GET /canais` (ativos e arquivados);
 *   - Fila e Caixa continuam configuração do Espaço (store): uma Fila que o store
 *     não conhece é "Fila não encontrada." e não pede nenhuma Conversa.
 *
 * Nenhuma rede: um `fetch` falso que registra as URLs pedidas, sessão falsa e
 * `StoreProvider` de verdade com o seed. Molde de `ficha-do-canal.test.tsx`.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { Canal } from "@n1/dominio/crm/canais";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { makeFormatters } from "@/features/shell/format";
import ConfiguracoesDaCaixaPage from "@/app/(shell)/crm/caixa-de-entrada/configuracoes/page";
import FilaPage from "@/app/(shell)/crm/caixa-de-entrada/configuracoes/filas/[fila]/page";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/caixa-de-entrada/configuracoes",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

function canal(sobre: Partial<Canal>): Canal {
  return {
    id: "c1",
    nome: "Suporte do Zap",
    tipo: "whatsapp",
    provedor: "whatsapp-nao-oficial",
    identificadorExterno: "+5511977770001",
    conexao: "conectada",
    conexaoSimulada: false,
    conectadaEm: null,
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_rafael",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: false,
    criadoPor: "mem_rafael",
    criadoEm: "2026-11-01T00:00:00.000Z",
    atualizadoEm: "2026-11-01T00:00:00.000Z",
    ...sobre,
  };
}

function conversa(id: string, contatoNome: string, atribuidoId: string | null) {
  return {
    id,
    canalId: "c1",
    contatoId: `ct_${id}`,
    titulo: `Conversa de ${contatoNome}`,
    tituloEditado: false,
    situacao: "aberta",
    estado: "ativo",
    naLixeiraEm: null,
    filaId: "fila_com",
    atribuido: atribuidoId ? { tipo: "membro", id: atribuidoId } : null,
    adiadaAte: null,
    adiamentoMotivo: null,
    participantes: [],
    resolvidaEm: null,
    reabertaEm: null,
    reaberturas: 0,
    criadoPor: { tipo: "membro", id: "mem_rafael" },
    criadoEm: "2026-11-01T00:00:00.000Z",
    atualizadoEm: "2026-11-02T00:00:00.000Z",
    contatoNome,
    estrela: false,
    naoLidas: 0,
    ultimaRecebidaEm: null,
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
/** O que responder a cada `GET /conversas`, decidido pela query string. */
let aoPedirConversas: (parametros: URLSearchParams) => Response;
let canaisAtivos: Canal[];
let canaisArquivados: Canal[];

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  canaisAtivos = [];
  canaisArquivados = [];
  aoPedirConversas = () => resposta(200, { ok: true, itens: [], total: 0 });
  fetchMock = vi.fn(async (url: string) => {
    const alvo = new URL(String(url));
    if (alvo.pathname === "/conversas") return aoPedirConversas(alvo.searchParams);
    if (alvo.pathname === "/canais") {
      const itens = alvo.searchParams.get("estado") === "arquivado" ? canaisArquivados : canaisAtivos;
      return resposta(200, { ok: true, itens, total: itens.length });
    }
    return resposta(404, { ok: false, error: "Rota não prevista no teste.", codigo: "NAO_ENCONTRADO" });
  });
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => cleanup());

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function montar(pagina: React.ReactNode) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: "mem_rafael" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          <Suspense fallback="carregando">{pagina}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** As URLs pedidas à api, já em `URL`. */
function pedidos(caminho: string): URL[] {
  return (fetchMock.mock.calls as Array<[string]>)
    .map(([url]) => new URL(String(url)))
    .filter((url) => url.pathname === caminho);
}

describe("15-12 — a página da Fila pelo CRM novo", () => {
  it("(1) lista as Conversas de filaId=F com contatoNome e o contador é o total da resposta, não a página", async () => {
    aoPedirConversas = (p) =>
      p.get("situacao") === "aberta"
        ? resposta(200, { ok: true, itens: [], total: 0 })
        : resposta(200, {
            ok: true,
            itens: [conversa("v1", "Ana Souza", "mem_julia"), conversa("v2", "Bruno Lima", null)],
            total: 37,
          });
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_com" })} />);

    expect(await screen.findByText("Ana Souza")).toBeTruthy();
    expect(screen.getByText("Bruno Lima")).toBeTruthy();
    // O contador do cabeçalho e o rodapé da lista usam o total (37), nunca as 2 linhas da página: "2 de 37".
    // Segunda passada: o número concorda com a palavra, sem o "Conversa(s) ativa(s)" de máquina.
    expect(screen.getByText(/37 Conversas ativas/)).toBeTruthy();
    expect(screen.getByText(/Mostrando 2 de 37/)).toBeTruthy();
    // O Atribuído vem do store (Membro) e a ausência dele é dita: "Ninguém atribuído" (U-064), nunca "sem Atribuído".
    expect(screen.getByText("Ninguém atribuído")).toBeTruthy();
    expect(screen.queryByText("sem Atribuído")).toBeNull();

    const daLista = pedidos("/conversas").filter((u) => u.searchParams.get("situacao") === null);
    expect(daLista.length).toBeGreaterThan(0);
    expect(daLista[0]!.searchParams.get("filaId")).toBe("fila_com");
    expect(daLista[0]!.searchParams.get("limite")).toBe("20");
  });

  it("(2) a carga de cada Membro elegível pede atribuidoId, situacao=aberta e limite=1 e mostra o total", async () => {
    aoPedirConversas = (p) => {
      if (p.get("situacao") !== "aberta") return resposta(200, { ok: true, itens: [], total: 0 });
      const total = p.get("atribuidoId") === "mem_julia" ? 5 : 0;
      return resposta(200, { ok: true, itens: [], total });
    };
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_com" })} />);

    expect(await screen.findByText("5 de 15 Conversas")).toBeTruthy();
    expect(screen.getByText("0 de 15 Conversas")).toBeTruthy();

    const cargas = pedidos("/conversas").filter((u) => u.searchParams.get("atribuidoId") !== null);
    expect(cargas.map((u) => u.searchParams.get("atribuidoId")).sort()).toEqual(["mem_julia", "mem_rafael"]);
    for (const url of cargas) {
      expect(url.searchParams.get("situacao")).toBe("aberta");
      expect(url.searchParams.get("limite")).toBe("1");
      expect(url.searchParams.get("filaId")).toBe("fila_com");
    }
  });

  it("(2b) revisão da segunda passada: a carga do Membro que falha diz que falhou, nunca um \"carregando\" para sempre", async () => {
    aoPedirConversas = (p) =>
      p.get("situacao") === "aberta" ? resposta(500, { ok: false, error: "O banco não respondeu." }) : resposta(200, { ok: true, itens: [], total: 0 });
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_com" })} />);

    await waitFor(() => expect(screen.getAllByText("Conversas indisponíveis agora").length).toBe(2));
    expect(screen.queryByText("carregando as Conversas")).toBeNull();
  });

  it("(3) os Canais que entram aqui vêm de /canais e só os da Fila padrão aparecem", async () => {
    canaisAtivos = [canal({ id: "c1", nome: "Suporte do Zap", filaPadraoId: "fila_com" }), canal({ id: "c2", nome: "Outro Zap", filaPadraoId: null })];
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_com" })} />);

    const link = await screen.findByRole("link", { name: /Suporte do Zap/ });
    expect(link.getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes/canais/c1");
    expect(screen.queryByText("Outro Zap")).toBeNull();
  });

  it("(4) uma Fila que o store não conhece é \"Fila não encontrada.\" e não pede nenhuma Conversa", async () => {
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_que_nao_existe" })} />);

    expect(await screen.findByText("Fila não encontrada.")).toBeTruthy();
    expect(pedidos("/conversas")).toHaveLength(0);
    // Terceira passada · P3-3 (U-019): a trilha da ficha (Caixa de Entrada › Configurações) e a saída, como o Canal.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fila não encontrada");
    expect(screen.getByRole("link", { name: "Caixa de Entrada" }).getAttribute("href")).toBe("/crm/caixa-de-entrada");
    expect(screen.getByRole("link", { name: "Configurações" }).getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes");
    expect(screen.getByRole("link", { name: "Voltar para Configurações" }).getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes");
  });
});

describe("15-12 — as Configurações da Caixa pelo CRM novo", () => {
  it("(5) cada Fila conta por filaId=<fila>&limite=1 e mostra o total da api", async () => {
    aoPedirConversas = (p) => resposta(200, { ok: true, itens: [], total: p.get("filaId") === "fila_com" ? 12 : 3 });
    await montar(<ConfiguracoesDaCaixaPage />);

    // Segunda passada: o número concorda com a palavra ("12 Conversas"), sem o "Conversa(s)" de máquina.
    expect(await screen.findByText(/12 Conversas/)).toBeTruthy();
    expect(screen.getByText(/ 3 Conversas/)).toBeTruthy();
    const porFila = pedidos("/conversas");
    expect(porFila.map((u) => u.searchParams.get("filaId")).sort()).toEqual(["fila_com", "fila_sup"]);
    for (const url of porFila) expect(url.searchParams.get("limite")).toBe("1");
  });

  it("(5b) revisão da segunda passada: a contagem da Fila que falha diz que falhou, nunca um \"carregando\" para sempre", async () => {
    aoPedirConversas = () => resposta(500, { ok: false, error: "O banco não respondeu." });
    await montar(<ConfiguracoesDaCaixaPage />);

    await waitFor(() => expect(screen.getAllByText(/Conversas indisponíveis agora/).length).toBe(2));
    expect(screen.queryByText(/carregando as Conversas/)).toBeNull();
  });

  it("(6) os Canais vêm de GET /canais, ativos e arquivados, com a Fila padrão pelo filaPadraoId", async () => {
    canaisAtivos = [canal({ id: "c1", nome: "Suporte do Zap", filaPadraoId: "fila_com" })];
    canaisArquivados = [canal({ id: "c9", nome: "Zap antigo", estado: "arquivado", conexao: "desconectada" })];
    await montar(<ConfiguracoesDaCaixaPage />);

    expect(await screen.findByText("Suporte do Zap")).toBeTruthy();
    expect(await screen.findByText("Zap antigo")).toBeTruthy();
    expect(screen.getByText(/Fila Comercial/)).toBeTruthy();
    expect(screen.getByText(/2 Canais/)).toBeTruthy();
    // U-108: o arquivado mora na seção recolhida do fim, não na grade dos ativos; nenhum cartão tem o selo "cadastrado"; o
    // cartão diz a conta, no formato de exibição.
    expect(screen.getByText("Zap antigo").closest("details")).not.toBeNull();
    expect(screen.getByText("Suporte do Zap").closest("details")).toBeNull();
    expect(screen.getByText("Canais arquivados (1)")).toBeTruthy();
    expect(screen.queryByText("cadastrado")).toBeNull();
    expect(screen.getAllByText("+55 11 97777-0001").length).toBe(2);
    const estados = pedidos("/canais").map((u) => u.searchParams.get("estado"));
    expect(estados).toContain("ativo");
    expect(estados).toContain("arquivado");
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Suporte do Zap/ })[0]!.getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes/canais/c1"));
  });
});

describe("Fechamento · Frente D2 (U-064): a redação da Fila e das Configurações da Caixa", () => {
  it("(D2-1) a Fila conta no pt-BR: o milhar no cabeçalho, no rodapé da lista e na carga do Membro, e 'Ninguém atribuído'", async () => {
    aoPedirConversas = (p) => {
      if (p.get("situacao") === "aberta") return resposta(200, { ok: true, itens: [], total: p.get("atribuidoId") === "mem_julia" ? 1234 : 1 });
      return resposta(200, { ok: true, itens: [conversa("v1", "Ana Souza", "mem_julia"), conversa("v2", "Bruno Lima", null)], total: 33835 });
    };
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_com" })} />);

    expect(await screen.findByText("33.835 Conversas ativas")).toBeTruthy();
    expect(screen.getByText(/Mostrando 2 de 33\.835\./)).toBeTruthy();
    expect(await screen.findByText("1.234 de 15 Conversas")).toBeTruthy();
    expect(screen.getByText("Ninguém atribuído")).toBeTruthy();
    expect(screen.getByText("Limite por Atendente")).toBeTruthy();
    expect(screen.queryByText(/33835|1234 de/)).toBeNull();
    expect(screen.queryByText(/sem Atribuído|Sem Atribuído/)).toBeNull();
  });

  it("(D2-2) o Atribuído que o estado não conhece é 'Membro não encontrado' ou 'Agente não encontrado', nunca 'Ninguém atribuído' nem 'indisponível'", async () => {
    aoPedirConversas = (p) =>
      p.get("situacao") === "aberta"
        ? resposta(200, { ok: true, itens: [], total: 0 })
        : resposta(200, {
            ok: true,
            itens: [conversa("v1", "Ana Souza", "mem_que_nao_existe"), { ...conversa("v2", "Bruno Lima", null), atribuido: { tipo: "agente", id: "agt_que_nao_existe" } }],
            total: 2,
          });
    await montar(<FilaPage params={Promise.resolve({ fila: "fila_com" })} />);

    // A frase do CRM inteiro; "indisponível" é a Disponibilidade de atendimento, que esta página mostra ao lado dos elegíveis.
    const daAna = (await screen.findByText("Membro não encontrado")).closest("a") as HTMLElement;
    expect(daAna.textContent).toContain("Ana Souza");
    expect(daAna.textContent).not.toContain("indisponível");
    const doBruno = screen.getByText("Agente não encontrado").closest("a") as HTMLElement;
    expect(doBruno.textContent).toContain("Bruno Lima");
    expect(doBruno.textContent).not.toContain("indisponível");
    expect(screen.queryByText("Ninguém atribuído")).toBeNull();
  });

  it("(D2-3) as Configurações da Caixa contam cada Fila com o milhar e dizem 'sem Fila' no Canal sem Fila padrão", async () => {
    aoPedirConversas = (p) => resposta(200, { ok: true, itens: [], total: p.get("filaId") === "fila_com" ? 33835 : 1 });
    canaisAtivos = [
      canal({ id: "c1", nome: "Suporte do Zap", filaPadraoId: null }),
      canal({ id: "c2", nome: "Comercial oficial", provedor: "whatsapp-cloud", identificadorExterno: "+5511977770002", filaPadraoId: "fila_com" }),
    ];
    await montar(<ConfiguracoesDaCaixaPage />);

    expect(await screen.findByText(/33\.835 Conversas/)).toBeTruthy();
    expect(screen.getByText(/ 1 Conversa$/)).toBeTruthy();
    expect(await screen.findByText(/· sem Fila/)).toBeTruthy();
    // A janela no molde da ficha do Canal ("sem janela"), sem dois-pontos no meio da linha que o "·" separa.
    expect(screen.getByText("sem janela de resposta · sem Fila")).toBeTruthy();
    expect(screen.getByText("janela de 24 h · Fila Comercial")).toBeTruthy();
    expect(screen.queryByText(/33835|fila nenhuma|resposta: nenhuma/)).toBeNull();
  });
});

describe("Terceira passada · P3-3 (U-108): os arquivados se distinguem, e o laranja é só da conexão", () => {
  it("dois arquivados de mesmo nome e conta dizem quando foram arquivados, sem o selo 'arquivado' nem 'desconectada'; o 'não oficial' é neutro", async () => {
    canaisAtivos = [canal({ id: "c1", nome: "Suporte do Zap", conexao: "desconectada" })];
    const ensaio = { nome: "Instagram ensaio", tipo: "instagram", provedor: "instagram-graph", identificadorExterno: "crm.testea", estado: "arquivado", conexao: "desconectada" } as const;
    canaisArquivados = [
      canal({ ...ensaio, id: "c8", arquivadoEm: "2026-11-10T13:05:00.000Z" }),
      canal({ ...ensaio, id: "c9", arquivadoEm: "2026-11-12T19:55:00.000Z" }),
      // Sem a data guardada: só "arquivado", nunca uma data inventada.
      canal({ ...ensaio, id: "c7", arquivadoEm: null }),
    ];
    await montar(<ConfiguracoesDaCaixaPage />);
    const secao = (await screen.findByText("Canais arquivados (3)")).closest("details") as HTMLElement;
    const cartoes = Array.from(secao.querySelectorAll<HTMLElement>("a"));
    expect(cartoes).toHaveLength(3);
    const fmt = makeFormatters(buildSeed().workspace.locale);
    expect(cartoes[0]?.textContent).toContain(`arquivado em ${fmt.instant("2026-11-10T13:05:00.000Z")}`);
    expect(cartoes[1]?.textContent).toContain(`arquivado em ${fmt.instant("2026-11-12T19:55:00.000Z")}`);
    expect(cartoes[0]?.textContent).not.toBe(cartoes[1]?.textContent);
    expect(cartoes[2]?.textContent).toContain("· arquivado");
    expect(cartoes[2]?.textContent).not.toContain("arquivado em");
    for (const cartao of cartoes) {
      // A seção "Canais arquivados" já diz o estado e a conexão: o cartão não os repete.
      expect(within(cartao).queryByText("desconectada")).toBeNull();
      expect(cartao.querySelector(".selo")).toBeNull();
    }
    // O ativo fica como estava: "desconectada" em aviso.
    const ativo = (await screen.findByText("Suporte do Zap")).closest("a") as HTMLElement;
    expect((within(ativo).getByText("desconectada") as HTMLElement).style.color).toBe("var(--aviso)");
    // "não oficial" é atributo do provedor, não estado: o tom neutro, não o laranja de aviso.
    expect((within(ativo).getByText("não oficial") as HTMLElement).style.color).toBe("var(--texto-3)");
  });
});
