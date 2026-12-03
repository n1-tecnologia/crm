// @vitest-environment jsdom
/**
 * U-181 (segunda passada): em IA › Personalizar › Integrações, o cartão fora do ar (desconectada ou com erro) tem o
 * "Conectar <nome>" (ou "Reconectar <nome>") à vista, que abre a MESMA confirmação de `useIntegracoesMenu`, a de
 * Configurações › Integrações. O menu de um item só escondia a ação do estado em que a Integração está. A conectada
 * não tem botão à vista: o "Desconectar…" mora no ⋯.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { PersonalizarShell } from "./personalizar-shell";
import { ConectoresCatalogo } from "./secoes-catalogo";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/personalizar/conectores",
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;
let gravados: PedidoDeGravacao[];

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "sem api neste teste" }) }) as Response),
  );
  state = buildSeed();
  gravados = [];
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

async function montar(filho: ReactNode, memberId = "mem_thiago") {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <Suspense fallback="carregando">{filho}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const cartaoDe = (nome: string): HTMLElement => screen.getByText(nome).closest("li") as HTMLElement;
const chamadas = (): string[] => gravados.flatMap((p) => p.chamadas.map((c) => c.nome));

describe("Personalizar › Integrações: o Conectar à vista (U-181)", () => {
  it("o cartão fora do ar tem \"Conectar <nome>\" à vista, que pede a mesma confirmação; a conectada não tem botão à vista", async () => {
    const foraDoAr = state.integrations.find((i) => i.state !== "conectada");
    const conectada = state.integrations.find((i) => i.state === "conectada");
    expect(foraDoAr, "o seed tem uma Integração fora do ar").toBeTruthy();
    expect(conectada, "o seed tem uma Integração conectada").toBeTruthy();
    await montar(
      <PersonalizarShell secao="conectores">
        <ConectoresCatalogo />
      </PersonalizarShell>,
    );

    const verbo = foraDoAr!.state === "comErro" ? "Reconectar" : "Conectar";
    const botao = within(cartaoDe(foraDoAr!.name)).getByRole("button", { name: `${verbo} ${foraDoAr!.name}` });
    expect(within(cartaoDe(conectada!.name)).queryByRole("button", { name: new RegExp(`^(Conectar|Reconectar) `) })).toBeNull();

    await act(async () => {
      fireEvent.click(botao);
    });
    const dialogo = screen.getByRole("alertdialog", { name: `${verbo} “${foraDoAr!.name}”?` });
    expect(within(dialogo).getByText(/A conta e a credencial do outro sistema não mudam por aqui/)).toBeTruthy();
    expect(chamadas()).not.toContain("conectarIntegracao");
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: verbo }));
    });
    expect(chamadas()).toContain("conectarIntegracao");
  });

  it("quem não administra vê o Conectar à vista desligado, com o motivo sem o código da regra", async () => {
    const foraDoAr = state.integrations.find((i) => i.state !== "conectada")!;
    await montar(
      <PersonalizarShell secao="conectores">
        <ConectoresCatalogo />
      </PersonalizarShell>,
      "mem_julia",
    );
    const verbo = foraDoAr.state === "comErro" ? "Reconectar" : "Conectar";
    const botao = within(cartaoDe(foraDoAr.name)).getByRole("button", { name: `${verbo} ${foraDoAr.name}` });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title") ?? "").not.toMatch(/\((?:RN|INV|DO)-|\(B\d/);
    expect((botao.getAttribute("title") ?? "").length).toBeGreaterThan(0);
  });
});
