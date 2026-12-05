// @vitest-environment jsdom
/**
 * U-095 (segunda passada): os links da Caixa marcam a navegação (`marcarSeMuda` no `onNavigate`), como os da casca:
 * a barra de rota acende e o item clicado diz que carrega enquanto a próxima tela não chega. Abrir um Canal pelas
 * Configurações da Caixa deixava a tela anterior parada, sem retorno nenhum.
 *
 * O `Link` do Next só chama `onNavigate` dentro do App Router; aqui um dublê faz o que ele faz no clique (chama o
 * `onNavigate` e não navega), e o teste lê o alvo pendente pela mesma `useAlvo` que a barra de rota usa.
 *
 * Revisão da segunda passada: o cartão de Canal era o único provado. Agora também os cartões de Fila, os cartões da
 * lista de Conversas (`inbox-columns.tsx`), o atalho "Abrir ficha" e o link da Empresa no painel do Contato
 * (`coluna-do-contato.tsx`).
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ContatoDetalhado } from "@n1/dominio/crm/contatos";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ConfiguracoesDaCaixaPage from "@/app/(shell)/crm/caixa-de-entrada/configuracoes/page";
import { ColunaDoContato } from "@/features/crm/coluna-do-contato";
import { InboxColumns } from "@/features/crm/inbox-columns";
import { limpar, useAlvo } from "@/features/shell/navegacao";

const { obterSessao, navegacao } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  navegacao: { caminho: "/crm/caixa-de-entrada/configuracoes", busca: "" },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navegacao.caminho,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navegacao.busca),
}));

// O dublê do `Link`: o clique chama o `onNavigate` (como o do App Router) e não navega.
vi.mock("next/link", () => ({
  default: ({ href, onNavigate, children, ...resto }: { href: string; onNavigate?: (evento: { preventDefault: () => void }) => void; children: ReactNode }) => (
    <a
      href={href}
      {...resto}
      onClick={(evento) => {
        evento.preventDefault();
        onNavigate?.({ preventDefault: () => undefined });
      }}
    >
      {children}
    </a>
  ),
}));

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

const CANAL: Canal = {
  id: "c1",
  nome: "Suporte do Zap",
  tipo: "whatsapp",
  provedor: "whatsapp-nao-oficial",
  identificadorExterno: "+5511977770001",
  conexao: "com_erro",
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
};

const CONVERSA: ConversaNaLista = {
  id: "cnv_ana",
  canalId: "c1",
  contatoId: "ct_ana",
  grupoId: null,
  titulo: "Ana Souza",
  tituloEditado: false,
  situacao: "aberta",
  estado: "ativo",
  naLixeiraEm: null,
  filaId: null,
  atribuido: { tipo: "membro", id: "mem_rafael" },
  adiadaAte: null,
  adiamentoMotivo: null,
  participantes: [],
  resolvidaEm: null,
  reabertaEm: null,
  reaberturas: 0,
  criadoPor: { tipo: "member", id: "mem_rafael" },
  criadoEm: "2026-11-01T00:00:00.000Z",
  atualizadoEm: "2026-11-02T00:00:00.000Z",
  contatoNome: "Ana Souza",
  grupoNome: null,
  estrela: false,
  naoLidas: 0,
  ultimaRecebidaEm: null,
} as ConversaNaLista;

const CONTATO: ContatoDetalhado = {
  contato: {
    id: "ct_ana",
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
    proprietarioId: "mem_rafael",
    criadoPor: "mem_rafael",
    criadoEm: "2026-10-01T10:00:00.000Z",
    atualizadoEm: "2026-10-01T10:00:00.000Z",
  },
  identificadores: [],
  vinculos: [{ id: "v1", empresaId: "emp_alfa", empresaNome: "Alfa Comércio", cargo: "Compras", admin: true, inicio: "2025-01-10", fim: null }],
} as ContatoDetalhado;

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

function AlvoPendente() {
  return <output aria-label="Alvo da navegação">{useAlvo() ?? ""}</output>;
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  navegacao.caminho = "/crm/caixa-de-entrada/configuracoes";
  navegacao.busca = "";
  window.history.replaceState(null, "", "/crm/caixa-de-entrada/configuracoes");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const alvo = new URL(String(url));
      if (alvo.pathname === "/canais") {
        const itens = alvo.searchParams.get("estado") === "arquivado" ? [] : [CANAL];
        return resposta(200, { ok: true, itens, total: itens.length });
      }
      if (alvo.pathname === "/conversas") {
        // As contagens das abas (limite=1) e a lista: a mesma Conversa.
        return resposta(200, { ok: true, itens: [CONVERSA], total: 1 });
      }
      if (alvo.pathname === "/contatos/ct_ana") return resposta(200, { ok: true, dados: CONTATO });
      return resposta(200, { ok: true, itens: [], total: 0 });
    }),
  );
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  act(() => limpar());
  cleanup();
  window.history.replaceState(null, "", "/");
});

async function montar(filho: ReactNode) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: "mem_rafael" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          <AlvoPendente />
          <Suspense fallback="carregando">{filho}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const alvo = () => screen.getByLabelText("Alvo da navegação").textContent;

function clicar(link: HTMLElement) {
  act(() => {
    fireEvent.click(link);
  });
}

describe("Configurações da Caixa: os cartões marcam a navegação (U-095)", () => {
  it("abrir um Canal acende o alvo pendente da barra de rota, com o endereço da ficha; a cor do erro é a de erro (U-108)", async () => {
    await montar(<ConfiguracoesDaCaixaPage />);
    const cartao = (await screen.findByText("Suporte do Zap")).closest("a") as HTMLElement;
    expect(alvo()).toBe("");
    expect((screen.getByText("com erro") as HTMLElement).style.color).toBe("var(--erro)");
    clicar(cartao);
    expect(alvo()).toBe("/crm/caixa-de-entrada/configuracoes/canais/c1");
  });

  it("abrir uma Fila também acende o alvo, com o endereço da página da Fila", async () => {
    await montar(<ConfiguracoesDaCaixaPage />);
    const seed = buildSeed();
    const fila = seed.queues.find((q) => q.lifecycle === "ativo");
    if (!fila) throw new Error("o seed precisa de uma Fila ativa");
    const cartao = (await screen.findByText(fila.name, { selector: "span" })).closest("a") as HTMLElement;
    expect(cartao.getAttribute("href")).toBe(`/crm/caixa-de-entrada/configuracoes/filas/${fila.id}`);
    clicar(cartao);
    expect(alvo()).toBe(`/crm/caixa-de-entrada/configuracoes/filas/${fila.id}`);
  });
});

describe("A lista de Conversas marca a navegação (U-095, revisão)", () => {
  it("abrir uma Conversa pela lista acende o alvo, com o endereço da Conversa e o recorte", async () => {
    navegacao.caminho = "/crm/caixa-de-entrada";
    navegacao.busca = "aba=todos";
    window.history.replaceState(null, "", "/crm/caixa-de-entrada?aba=todos");
    await montar(<InboxColumns>{null}</InboxColumns>);
    const cartao = (await screen.findAllByText("Ana Souza")).map((no) => no.closest("a")).find((link) => link !== null) as HTMLElement;
    expect(cartao.getAttribute("href")).toBe("/crm/caixa-de-entrada/cnv_ana?aba=todos");
    expect(alvo()).toBe("");
    clicar(cartao);
    expect(alvo()).toBe("/crm/caixa-de-entrada/cnv_ana?aba=todos");
  });
});

describe("O painel do Contato na Caixa marca a navegação (U-095, revisão)", () => {
  it("\"Abrir ficha\" acende o alvo com a ficha do Contato, e o link da Empresa com a ficha da Empresa", async () => {
    navegacao.caminho = "/crm/caixa-de-entrada/cnv_ana";
    window.history.replaceState(null, "", "/crm/caixa-de-entrada/cnv_ana");
    await montar(<ColunaDoContato contatoId="ct_ana" />);

    const ficha = (await screen.findByText("Abrir ficha")).closest("a") as HTMLElement;
    expect(ficha.getAttribute("href")).toBe("/crm/contatos/ct_ana");
    clicar(ficha);
    expect(alvo()).toBe("/crm/contatos/ct_ana");

    act(() => limpar());
    const empresa = screen.getByText("Alfa Comércio").closest("a") as HTMLElement;
    expect(empresa.getAttribute("href")).toBe("/crm/empresas/emp_alfa");
    clicar(empresa);
    expect(alvo()).toBe("/crm/empresas/emp_alfa");
  });
});

describe("Terceira passada · P3-3 (r2-crm-1-05): as ações rápidas do painel ocupam a coluna inteira", () => {
  it("cada ação enche a coluna dela e o rótulo quebra no espaço, centrado, sem o truncate que nunca cortava; o vão é de 8 px", async () => {
    navegacao.caminho = "/crm/caixa-de-entrada/cnv_ana";
    window.history.replaceState(null, "", "/crm/caixa-de-entrada/cnv_ana");
    await montar(<ColunaDoContato contatoId="ct_ana" />);
    const rotulo = await screen.findByText("Abrir ficha");
    const ficha = rotulo.closest("a") as HTMLElement;
    const lista = ficha.closest("ul") as HTMLElement;
    expect(lista.className).toContain("gap-x-2");
    // A peça da linha encolhe com a coluna (o link, não o conteúdo, dá a largura) e não centra o link no meio dela.
    const item = ficha.closest("li") as HTMLElement;
    expect(item.className).toContain("min-w-0");
    expect(item.className).not.toContain("justify-items-center");
    expect(ficha.className).toContain("w-full");
    expect(ficha.className).toContain("min-w-0");
    expect(rotulo.className).not.toContain("truncate");
    expect(rotulo.className).toContain("text-center");
    // As cinco têm o mesmo desenho, inclusive a indisponível (um span) e a que troca de Canal (um botão).
    for (const peca of Array.from(lista.querySelectorAll<HTMLElement>(":scope > li > *"))) {
      expect(peca.className).toContain("w-full");
    }
  });
});

describe("Terceira passada · P3-3 (U-095): a engrenagem da Caixa marca a navegação", () => {
  it("a engrenagem \"Configurações da Caixa de Entrada\" acende o alvo com o endereço das Configurações", async () => {
    navegacao.caminho = "/crm/caixa-de-entrada";
    navegacao.busca = "aba=todos";
    window.history.replaceState(null, "", "/crm/caixa-de-entrada?aba=todos");
    await montar(<InboxColumns>{null}</InboxColumns>);
    const engrenagem = screen.getByRole("link", { name: "Configurações da Caixa de Entrada" });
    expect(engrenagem.getAttribute("href")).toBe("/crm/caixa-de-entrada/configuracoes");
    expect(alvo()).toBe("");
    clicar(engrenagem);
    // Era o único link da Caixa sem retorno nenhum: a tela trocava 4,8 s depois do clique, sem barra nem carregador.
    expect(alvo()).toBe("/crm/caixa-de-entrada/configuracoes");
  });
});
