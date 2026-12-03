// @vitest-environment jsdom
/**
 * Fechamento · Frente D3 (U-064, a varredura final de redação) nos Painéis: o cabeçalho conta pela Base ("1 Painel",
 * "1.001 Painéis"), o Widget é o termo do glossário, com maiúscula ("1 Widget", "3 Widgets", "Sem Widgets."), e o
 * ladrilho sem número diz por quê, em palavras, no lugar do travessão.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Panel, Widget } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import PaineisPage from "./page";
import PainelPage from "./[painel]/page";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/paineis",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";
let state: DataState;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) }) as Response),
  );
  // O jsdom não tem `matchMedia`; a lanterna das peças o consulta.
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() })),
  );
  state = buildSeed();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function montar(filho: ReactNode) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
          <Suspense fallback="carregando">{filho}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** O Painel do seed com os Widgets trocados, o mesmo id. */
function painelCom(widgets: readonly Widget[]): Panel {
  const base = state.panels[0];
  if (!base) throw new Error("o seed mudou: nenhum Painel");
  return { ...base, id: "pnl_u064", widgets: [...widgets], layout: [] };
}

/** Um Widget a partir do primeiro do seed, com o que o caso pede. */
function widget(id: string, extra: Partial<Widget>): Widget {
  const base = state.panels.flatMap((p) => p.widgets)[0];
  if (!base) throw new Error("o seed mudou: nenhum Widget");
  return { ...base, id, title: `Widget ${id}`, dimensions: [], fixedFilters: [], ...extra };
}

describe("a lista de Painéis conta pela Base", () => {
  it("um Painel é \"1 Painel\", com \"Sem Widgets.\" e \"0 Widgets\" na peça", async () => {
    state.panels = [painelCom([])];
    await montar(<PaineisPage />);
    expect(screen.getByText("1 Painel")).toBeTruthy();
    expect(screen.getByText("Sem Widgets.")).toBeTruthy();
    expect(screen.getByText("0 Widgets")).toBeTruthy();
  });

  it("um Widget é \"1 Widget\"; cinco são \"5 Widgets\" e o resto vira \"+1 Widget\"", async () => {
    const um = painelCom([widget("w1", {})]);
    const cinco = { ...painelCom(["a", "b", "c", "d", "e"].map((id) => widget(id, {}))), id: "pnl_u064_cinco" };
    state.panels = [um, cinco];
    await montar(<PaineisPage />);
    expect(screen.getByText("2 Painéis")).toBeTruthy();
    expect(screen.getByText("1 Widget")).toBeTruthy();
    expect(screen.getByText("5 Widgets")).toBeTruthy();
    expect(screen.getByText("+1 Widget")).toBeTruthy();
  });

  it("o milhar tem ponto: \"1.001 Painéis\"", { timeout: 20_000 }, async () => {
    const base = painelCom([]);
    state.panels = Array.from({ length: 1001 }, (_, i) => ({ ...base, id: `pnl_u064_${i}` }));
    await montar(<PaineisPage />);
    expect(screen.getByText("1.001 Painéis")).toBeTruthy();
  });

  it("o Proprietário que falta é palavra, não travessão, e não vira avatar de uma pessoa", async () => {
    state.panels = [{ ...painelCom([]), ownerMemberId: "mem_que_nao_existe" }];
    await montar(<PaineisPage />);
    // A frase aparece uma vez só: nem o avatar ("PN", "… · Membro") nem o texto do leitor de tela a repetem. O
    // Proprietário é obrigatório: o que o estado não conhece "não foi encontrado" (Frente D, portão), não "não informado".
    expect(screen.getAllByText("Proprietário não encontrado")).toHaveLength(1);
    expect(screen.queryByText("PN")).toBeNull();
    expect(document.querySelector('[title$="· Membro"]')).toBeNull();
    expect(document.body.textContent ?? "").not.toContain("Proprietário não encontrado, Membro");
    expect(document.body.textContent ?? "").not.toContain("não informado");
    expect(document.body.textContent ?? "").not.toContain("—");
  });

  it("com o Proprietário no Espaço, a peça tem o avatar dele e o nome", async () => {
    const dono = state.members.find((m) => m.id === THIAGO);
    if (!dono) throw new Error("o seed mudou: falta o Thiago");
    state.panels = [{ ...painelCom([]), ownerMemberId: THIAGO }];
    await montar(<PaineisPage />);
    expect(document.querySelector(`[title="${dono.displayName} · Membro"]`)).not.toBeNull();
    expect(screen.queryByText("Proprietário não encontrado")).toBeNull();
  });
});

describe("o Painel: o cabeçalho conta os Widgets e o ladrilho sem número diz por quê", () => {
  it("\"2 Widgets\" no cabeçalho; a soma em dinheiro sem registro diz \"Sem valor\" e o Widget sem Fonte diz a frase", async () => {
    const semFonte = widget("sem_fonte", { viewType: "numero", metrics: [] });
    Reflect.deleteProperty(semFonte, "dataSource");
    const somaVazia = widget("soma", {
      viewType: "numero",
      dataSource: { target: "task", scopeType: "workspace", scopeIds: [state.workspace.id], includeSubtasks: false, includeArchived: false, includeRehearsals: false },
      metrics: [{ aggregation: "soma", attribute: "value", label: "Valor das Tarefas" }],
    });
    state.panels = [painelCom([semFonte, somaVazia])];
    await montar(<PainelPage params={Promise.resolve({ painel: "pnl_u064" })} />);
    expect(screen.getByText("2 Widgets")).toBeTruthy();
    expect(screen.getByText("Sem valor")).toBeTruthy();
    expect(screen.getByText("Widget sem Fonte de dados.")).toBeTruthy();
    expect(screen.getByText(/^Proprietário: /).textContent).not.toContain("—");
    expect(document.body.textContent ?? "").not.toContain("—");
  });

  it("um Widget só é \"1 Widget\"", async () => {
    state.panels = [painelCom([widget("w1", {})])];
    await montar(<PainelPage params={Promise.resolve({ painel: "pnl_u064" })} />);
    expect(screen.getByText("1 Widget")).toBeTruthy();
  });

  it("Fechamento · Frente D (portão): o Proprietário que o estado não conhece diz «Membro não encontrado» no cabeçalho", async () => {
    state.panels = [{ ...painelCom([]), ownerMemberId: "mem_que_nao_existe" }];
    await montar(<PainelPage params={Promise.resolve({ painel: "pnl_u064" })} />);
    expect(screen.getByText(/^Proprietário: /).textContent).toBe("Proprietário: Membro não encontrado");
  });
});
