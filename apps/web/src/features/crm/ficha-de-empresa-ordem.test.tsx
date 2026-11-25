// @vitest-environment jsdom
/**
 * Fechamento · Frente C (U-004): na ficha da Empresa, Editar é a primeira ação do cabeçalho, antes do ⋯, que guarda o
 * raro e o destrutivo (Arquivar e, depois do separador, Excluir). Morava na régua "Dados", depois do ⋯ na ordem do Tab.
 * No popup, o atalho da página cheia vem antes e o Fechar continua o último controle, no canto.
 *
 * Arquivo próprio (e não `ficha-de-empresa.test.tsx`, de outro grupo nesta rodada): o molde é o mesmo, a ficha de
 * verdade sobre `useEmpresa`, `fetch` roteado e a sessão falsa.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { EmpresaDetalhada } from "@n1/dominio/crm/empresas";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { useEmpresa } from "@/dados/crm/empresas";
import { FichaDeEmpresa } from "./ficha-de-empresa";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/empresas/e1",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const DETALHADA: EmpresaDetalhada = {
  empresa: {
    id: "e1",
    nomeFantasia: "Alfa",
    razaoSocial: "Alfa Comércio Ltda",
    descricao: null,
    matrizId: null,
    enderecos: [],
    camposAdicionais: {},
    origem: null,
    estado: "ativo",
    proprietarioId: "mem_julia",
    criadoPor: "mem_julia",
    criadoEm: "2026-10-01T10:00:00.000Z",
    atualizadoEm: "2026-10-01T10:00:00.000Z",
  },
  identificadores: [],
  vinculos: [{ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", contatoEstado: "ativo", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null }],
  matriz: null,
  filiais: [],
};

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const caminho = url.replace("http://api", "");
      if (caminho === "/empresas/e1") return resposta(200, { ok: true, dados: DETALHADA });
      return resposta(200, { ok: true, itens: [], total: 0 });
    }),
  );
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Pagina({ modo }: { readonly modo: "pagina" | "popup" }) {
  const { data } = useEmpresa("e1");
  return data ? <FichaDeEmpresa empresaId="e1" detalhado={data} modo={modo} onFechar={() => undefined} /> : null;
}

async function abrir(modo: "pagina" | "popup" = "pagina") {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        <Pagina modo={modo} />
      </StoreProvider>
    </SWRConfig>,
  );
  await vi.waitFor(() => expect(document.body.textContent).toContain("Alfa Comércio Ltda"), { timeout: 3000 });
}

/** Os controles do cabeçalho, na ordem do Tab: o nome de cada um. */
function controlesDoCabecalho(): Array<string | null> {
  const cabecalho = screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
  return [...cabecalho.querySelectorAll<HTMLElement>("a[href], button")].map((el) => el.getAttribute("aria-label") ?? el.textContent);
}

describe("FichaDeEmpresa, Fechamento · Frente C: Editar primeiro, o raro e o destrutivo no fim do ⋯ (U-004)", () => {
  it("na página: Editar e depois o ⋯; a régua Dados não repete o Editar; no ⋯, Arquivar e Excluir", async () => {
    await abrir();
    expect(controlesDoCabecalho()).toEqual(["Editar", "Ações de Alfa"]);
    const dados = screen.getByText("Dados").closest("section") as HTMLElement;
    expect(within(dados).queryByRole("button", { name: "Editar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Alfa" }));
    const itens = screen.getAllByRole("menuitem").map((item) => item.querySelector(".item-menu-rotulo")?.textContent);
    expect(itens).toEqual(["Arquivar", "Excluir"]);
    // O Editar do cabeçalho abre o mesmo formulário de antes.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(await screen.findByRole("alertdialog", { name: "Editar Empresa" })).toBeTruthy();
  });

  it("no popup: a página cheia, Editar, o ⋯ e o Fechar no canto, nessa ordem", async () => {
    await abrir("popup");
    expect(controlesDoCabecalho()).toEqual(["Abrir página cheia", "Editar", "Ações de Alfa", "Fechar"]);
  });
});
