// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP, CR } from "@n1/dominio/operations/financeiro";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { abrirGuiaDoFinanceiro, GuiaDoFinanceiro } from "./guia-do-financeiro-dialogo";
import { chaveDaEntrada, chaveDoProgresso, passosPara } from "./guia-do-financeiro";

const push = vi.fn();
// WP2: o guia só abre sozinho na área do Financeiro; os casos de sempre rodam numa tela dela.
const { rota } = vi.hoisted(() => ({ rota: { atual: "/financeiro" } }));
vi.mock("next/navigation", () => ({
  usePathname: () => rota.atual,
  useRouter: () => ({ replace: vi.fn(), push }),
  useSearchParams: () => new URLSearchParams(),
}));

function ordens(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
};

const estadoDoTeste = buildSeed();

/** O guia como na casca: a tela aberta (um `<main>` com o título) ao lado dele. */
function arvore(memberId: string) {
  return (
    <StoreProvider sessao={{ memberId }} estadoInicial={{ data: estadoDoTeste, revisao: 1, ordens: ordens(estadoDoTeste) }} transporte={transporte}>
      <main>
        <h1>Tela aberta</h1>
      </main>
      <GuiaDoFinanceiro />
    </StoreProvider>
  );
}

function montar(memberId: string) {
  return render(arvore(memberId));
}

const MARI = CP.financeiroId;
const progresso = () => JSON.parse(window.localStorage.getItem(chaveDoProgresso(MARI)) ?? "null");
/** Uma entrada nova: o navegador fechou e abriu (o `sessionStorage` some). */
const novaEntrada = () => {
  cleanup();
  window.sessionStorage.clear();
};

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  push.mockClear();
  rota.atual = "/financeiro";
});
afterEach(() => cleanup());

describe("GuiaDoFinanceiro — WP2: só abre sozinho na área do Financeiro", () => {
  it.each(["/", "/crm/caixa-de-entrada", "/ia/agentes", "/estrutura/espacos/spc_com"])("em %s não abre sozinho e não conta a vez", (caminho) => {
    rota.atual = caminho;
    montar(MARI);
    expect(screen.queryByText("Como funciona o Financeiro")).toBeNull();
    expect(window.localStorage.getItem(chaveDoProgresso(MARI))).toBeNull();
    expect(window.sessionStorage.getItem(chaveDaEntrada(MARI))).toBeNull();
  });

  it("fora da área não abre; ao chegar ao Financeiro na mesma sessão, abre e conta a vez", async () => {
    rota.atual = "/crm/caixa-de-entrada";
    const tela = montar(MARI);
    expect(screen.queryByText("Como funciona o Financeiro")).toBeNull();

    rota.atual = `/estrutura/listas/${CP.listId}`;
    tela.rerender(arvore(MARI));
    expect(await screen.findByText("Como funciona o Financeiro")).toBeTruthy();
    expect(progresso()).toEqual({ vezes: 1, dispensado: false });
  });

  it("o foco entra em «Ver o passo a passo», nunca em «Não mostrar mais»", () => {
    montar(MARI);
    expect(document.activeElement?.textContent).toBe("Ver o passo a passo");
  });

  it("o vídeo tem nome acessível", () => {
    montar(MARI);
    expect(document.querySelector("video")?.getAttribute("aria-label")).toBe("Vídeo: como funciona o Financeiro");
  });

  it("fechado pelo «Fechar» o guia que abriu sozinho, o foco vai ao título da tela, não ao <body>", async () => {
    montar(MARI);
    // O «Fechar» do rodapé (o do canto é o X, com o mesmo nome).
    fireEvent.click(screen.getAllByRole("button", { name: "Fechar" }).at(-1)!);
    const titulo = screen.getByRole("heading", { name: "Tela aberta", hidden: true });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
    expect(titulo.getAttribute("tabindex")).toBe("-1");
  });

  it("fechado pelo Esc, idem", async () => {
    montar(MARI);
    fireEvent.keyDown(document, { key: "Escape" });
    const titulo = screen.getByRole("heading", { name: "Tela aberta", hidden: true });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
  });
});

describe("GuiaDoFinanceiro — abre na entrada, até 3 vezes", () => {
  it("na primeira entrada abre com o vídeo e conta a vez", async () => {
    montar(MARI);
    expect(await screen.findByText("Como funciona o Financeiro")).toBeTruthy();
    const video = document.querySelector("video");
    expect(video?.getAttribute("src")).toMatch(/\/storage\/v1\/object\/public\/guias\/financeiro\.mp4$/);
    expect(video?.muted).toBe(true);
    expect(progresso()).toEqual({ vezes: 1, dispensado: false });
    expect(window.sessionStorage.getItem(chaveDaEntrada(MARI))).not.toBeNull();
  });

  it("na mesma entrada não abre de novo (recarregar não conta)", () => {
    montar(MARI);
    cleanup();
    montar(MARI);
    expect(screen.queryByText("Como funciona o Financeiro")).toBeNull();
    expect(progresso().vezes).toBe(1);
  });

  it("abre nas três primeiras entradas e não na quarta", () => {
    for (let vez = 1; vez <= 3; vez += 1) {
      novaEntrada();
      montar(MARI);
      expect(screen.getByText("Como funciona o Financeiro")).toBeTruthy();
    }
    novaEntrada();
    montar(MARI);
    expect(screen.queryByText("Como funciona o Financeiro")).toBeNull();
    expect(progresso().vezes).toBe(3);
  });

  it("“Não mostrar mais” fecha e o guia não abre nas próximas entradas", () => {
    montar(MARI);
    fireEvent.click(screen.getByRole("button", { name: "Não mostrar mais" }));
    expect(progresso()).toEqual({ vezes: 1, dispensado: true });
    novaEntrada();
    montar(MARI);
    expect(screen.queryByText("Como funciona o Financeiro")).toBeNull();
  });

  it("quem não alcança o Financeiro nunca vê o guia", () => {
    montar(CR.comercialId);
    expect(screen.queryByText("Como funciona o Financeiro")).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });

  it("o menu reabre o guia mesmo depois de “Não mostrar mais”", async () => {
    montar(MARI);
    fireEvent.click(screen.getByRole("button", { name: "Não mostrar mais" }));
    // O diálogo do sistema sai com animação: desmonta um instante depois.
    await waitFor(() => expect(screen.queryByText("Como funciona o Financeiro")).toBeNull());
    act(() => abrirGuiaDoFinanceiro());
    expect(screen.getByText("Como funciona o Financeiro")).toBeTruthy();
  });
});

describe("GuiaDoFinanceiro — do vídeo ao passo a passo", () => {
  it("“Ver o passo a passo” anda pelos passos; “Ir para lá” navega e encolhe o guia", () => {
    montar(MARI);
    fireEvent.click(screen.getByRole("button", { name: "Ver o passo a passo" }));
    expect(screen.getByText(/Guia do Financeiro · passo 1 de \d/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    expect(screen.getByText(/Guia do Financeiro · passo 2 de \d/)).toBeTruthy();

    const segundo = passosPara(buildSeed(), MARI)[1]!;
    fireEvent.click(screen.getByRole("button", { name: segundo.destino!.rotulo }));
    expect(push).toHaveBeenCalledWith(segundo.destino!.href);
    expect(screen.getByRole("region", { name: "Guia do Financeiro" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText(/Guia do Financeiro · passo 2 de \d/)).toBeTruthy();
  });

  it("WP2: fechado pelo «Fechar o guia» do aviso encolhido (o botão só de ícone do sistema), o foco vai ao título da tela, não ao <body>", async () => {
    montar(MARI);
    fireEvent.click(screen.getByRole("button", { name: "Ver o passo a passo" }));
    fireEvent.click(screen.getByRole("button", { name: "Próximo" }));
    const segundo = passosPara(buildSeed(), MARI)[1]!;
    fireEvent.click(screen.getByRole("button", { name: segundo.destino!.rotulo }));
    const aviso = screen.getByRole("region", { name: "Guia do Financeiro" });
    const fechar = within(aviso).getByRole("button", { name: "Fechar o guia" });
    // O `BotaoDeIcone`: o quadrado do sistema, sem `title` (a Dica faz o papel).
    expect(fechar.className).toContain("btn-icone");
    act(() => fechar.focus());
    fireEvent.click(fechar);
    expect(screen.queryByRole("region", { name: "Guia do Financeiro" })).toBeNull();
    const titulo = screen.getByRole("heading", { name: "Tela aberta" });
    await waitFor(() => expect(document.activeElement).toBe(titulo));
  });
});

/* ── Fechamento · Frente B (U-124): o guia se lê, não é um alerta ──────────────────────────────────────── */

describe("GuiaDoFinanceiro — o papel do diálogo (U-124)", () => {
  it("o vídeo e os passos são dialog (modo informativo), não alertdialog", () => {
    montar(MARI);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Como funciona o Financeiro" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ver o passo a passo" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("dialog").getAttribute("aria-describedby")).toBeTruthy();
  });
});
