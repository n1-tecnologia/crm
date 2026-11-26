// @vitest-environment jsdom
/**
 * Terceira passada · P3-8 (U-236): as notas internas da Conversa no painel "Dados do Contato". O painel lê as MESMAS
 * páginas do fio (a chave de `useMensagens` com o limite de 200, e a última página quando o fio passa disso), mostra as
 * três notas mais recentes com quem escreveu e quando, diz quantas ficaram no fio, deixa de fora a apagada no provedor e,
 * sem nota, não desenha nada.
 *
 * Nenhuma rede: `fetch` falso roteado pelo deslocamento, sessão falsa, `StoreProvider` de verdade com o seed (os nomes
 * dos Membros e dos Agentes vêm dele).
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type { AtorDaMensagem, Mensagem } from "@n1/dominio/crm/mensagens";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { chaveDasMensagens } from "@/dados/crm/mensagens";
import { NotasInternasDaConversa, notasInternas } from "./notas-internas-da-conversa";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

const CONVERSA = "cnv_1";
const JULIA: AtorDaMensagem = { tipo: "member", id: "mem_julia" };

function mensagem(sobre: Partial<Mensagem> & Pick<Mensagem, "id" | "seq">): Mensagem {
  return {
    conversaId: CONVERSA,
    canalId: "chn_wpp",
    direcao: "recebida",
    ator: { tipo: "integration", id: "chn_wpp" },
    delegante: null,
    remetenteParticipanteId: null,
    identificadorId: null,
    remetenteExterno: null,
    conteudo: "Oi, tudo bem?",
    anexos: [],
    assunto: null,
    enderecosAdicionais: [],
    emRespostaAId: null,
    modeloUsado: null,
    idExterno: null,
    statusEntrega: null,
    statusEntregaEm: null,
    motivoFalha: null,
    leiturasInternas: [],
    reacoes: [],
    marcacaoExclusao: null,
    edicoesExternas: [],
    anonimizada: false,
    criadoEm: "2026-11-20T10:00:00.000Z",
    registradoEm: "2026-11-20T10:00:00.000Z",
    ...sobre,
  };
}

/** Uma nota interna: a Mensagem `interna` que o compositor grava no modo "Nota interna". */
function nota(id: string, seq: number, conteudo: string, minuto: number, ator: AtorDaMensagem = JULIA): Mensagem {
  const criadoEm = `2026-11-20T10:${String(minuto).padStart(2, "0")}:00.000Z`;
  return mensagem({ id, seq, direcao: "interna", ator, conteudo, criadoEm, registradoEm: criadoEm });
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

/** As páginas do fio, pelo deslocamento: `{ itens, total }` como `GET /mensagens` devolve. */
let paginas: Record<number, { readonly itens: readonly Mensagem[]; readonly total: number }>;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  paginas = {};
  fetchMock = vi.fn(async (url: string) => {
    const endereco = new URL(url);
    if (endereco.pathname !== "/mensagens") return resposta(404, { ok: false, error: "não roteado" });
    const pagina = paginas[Number(endereco.searchParams.get("deslocamento") ?? "0")] ?? { itens: [], total: 0 };
    return resposta(200, { ok: true, ...pagina });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(filhos: ReactNode) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        {filhos}
      </StoreProvider>
    </SWRConfig>,
  );
}

/** Os endereços que o painel pediu (sem a origem da api). */
const pedidos = (): string[] => fetchMock.mock.calls.map(([url]) => String(url).replace("http://api", ""));

/** Um instante para as leituras que já responderam chegarem à tela. */
async function assentar() {
  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe("NotasInternasDaConversa (P3-8, U-236)", () => {
  it("sem nota interna, não desenha nada (como os Participantes)", async () => {
    paginas[0] = {
      itens: [mensagem({ id: "m1", seq: 1 }), mensagem({ id: "m2", seq: 2, direcao: "enviada", ator: JULIA, conteudo: "Tudo, e você?" })],
      total: 2,
    };
    const { container } = montar(<NotasInternasDaConversa conversaId={CONVERSA} />);
    await assentar();
    expect(container.textContent).toBe("");
    expect(screen.queryByText("Notas internas")).toBeNull();
  });

  it("mostra as três mais recentes com o texto, quem escreveu e quando, e diz quantas ficaram no fio", async () => {
    paginas[0] = {
      itens: [
        mensagem({ id: "m1", seq: 1 }),
        nota("n1", 2, "Primeira nota", 1),
        nota("n2", 3, "Segunda nota", 2),
        mensagem({ id: "m2", seq: 4, direcao: "enviada", ator: JULIA, conteudo: "Já te respondo." }),
        nota("n3", 5, "Terceira nota", 3, { tipo: "agent", id: "agt_padrao" }),
        nota("n4", 6, "Quarta nota", 4),
        nota("n5", 7, "Quinta nota", 5, { tipo: "member", id: "mem_rafael" }),
      ],
      total: 7,
    };
    montar(<NotasInternasDaConversa conversaId={CONVERSA} />);
    const titulo = await screen.findByText("Notas internas");
    // O número do painel conta todas as notas da página do fio, não só as à vista.
    expect(titulo.closest("button")?.textContent).toContain("5");
    const itens = screen.getAllByRole("listitem");
    expect(itens.map((item) => item.querySelector(".texto-truncado")?.textContent)).toEqual(["Quinta nota", "Quarta nota", "Terceira nota"]);
    // Quem escreveu, com o nome do fio (o Membro e o Agente do seed), e quando.
    expect(within(itens[0]!).getByText(/^Rafael Nunes · /)).toBeTruthy();
    expect(within(itens[1]!).getByText(/^Júlia Prado · /)).toBeTruthy();
    expect(within(itens[2]!).getByText(/^Assistente padrão · /)).toBeTruthy();
    // O texto corta em três linhas (o inteiro fica no DOM; o `title`, só quando corta).
    expect(itens[0]!.querySelector(".texto-truncado")?.getAttribute("data-linhas")).toBe("3");
    expect(screen.getByText("e mais 2 notas no fio")).toBeTruthy();
    expect(screen.queryByText("Primeira nota")).toBeNull();
  });

  it("a nota apagada no provedor fica de fora, e com uma nota a mais que as três o resto concorda no singular", async () => {
    paginas[0] = {
      itens: [
        nota("n1", 1, "Nota um", 1),
        nota("n2", 2, "Nota dois", 2),
        nota("n3", 3, "Nota apagada", 3),
        nota("n4", 4, "Nota quatro", 4),
        nota("n5", 5, "Nota cinco", 5),
      ].map((item) => (item.id === "n3" ? { ...item, marcacaoExclusao: { porQuem: "remetente_externo" as const, em: "2026-11-20T11:00:00.000Z" } } : item)),
      total: 5,
    };
    montar(<NotasInternasDaConversa conversaId={CONVERSA} />);
    await screen.findByText("Notas internas");
    expect(screen.queryByText("Nota apagada")).toBeNull();
    expect(screen.getAllByRole("listitem").map((item) => item.querySelector(".texto-truncado")?.textContent)).toEqual(["Nota cinco", "Nota quatro", "Nota dois"]);
    expect(screen.getByText("e mais 1 nota no fio")).toBeTruthy();
  });

  it("acima de 200 Mensagens, lê a última página pela MESMA chave do fio, e as notas são as dela", async () => {
    const total = LIMITES_CRM.paginaMaxima + 50;
    const fio = Array.from({ length: total }, (_, indice) => mensagem({ id: `m${indice}`, seq: indice + 1 }));
    // Uma nota antiga (fora da última página, como no fio) e uma recente (dentro dela).
    fio[10] = nota("n_antiga", 11, "Nota antiga", 1);
    fio[total - 3] = nota("n_recente", total - 2, "Nota recente", 59);
    paginas[0] = { itens: fio.slice(0, LIMITES_CRM.paginaMaxima), total };
    paginas[50] = { itens: fio.slice(50), total };
    montar(<NotasInternasDaConversa conversaId={CONVERSA} />);

    expect(await screen.findByText("Nota recente")).toBeTruthy();
    expect(screen.queryByText("Nota antiga")).toBeNull();
    // As duas chaves são as do fio (`conversation-thread.tsx` pede as mesmas): nenhum pedido próprio do painel.
    expect(pedidos()).toContain(chaveDasMensagens(CONVERSA, { limite: LIMITES_CRM.paginaMaxima, deslocamento: 0 }));
    expect(pedidos()).toContain(chaveDasMensagens(CONVERSA, { limite: LIMITES_CRM.paginaMaxima, deslocamento: 50 }));
    expect(new Set(pedidos()).size).toBe(2);
  });

  it("notasInternas: só as internas à vista, a mais recente primeiro (no mesmo instante, a de seq maior)", () => {
    const mesmaHora = "2026-11-20T10:05:00.000Z";
    const lista = [
      mensagem({ id: "r", seq: 1 }),
      nota("a", 2, "A", 1),
      { ...nota("b", 3, "B", 5), criadoEm: mesmaHora },
      { ...nota("c", 4, "C", 5), criadoEm: mesmaHora },
      { ...nota("x", 5, "X", 9), marcacaoExclusao: { porQuem: "remetente_externo" as const, em: mesmaHora } },
    ];
    expect(notasInternas(lista).map((item) => item.id)).toEqual(["c", "b", "a"]);
  });
});
