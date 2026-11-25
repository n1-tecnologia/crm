// @vitest-environment jsdom
/**
 * Revisão da segunda passada: a opção vazia de um campo de escolha opcional da Automação diz o que o vazio QUER DIZER
 * naquele campo. O travessão virou "Nenhum" em todos os campos, e o sentido mudou onde o vazio não é nenhum: na
 * Autonomia máxima o vazio é a autonomia toda do Agente (sem teto), e "Nenhum" se lia como "sem autonomia"; no Canal,
 * a ajuda logo abaixo dizia "Vazio = o Canal do Grupo" e a opção dizia "Nenhum".
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { specDaAcao } from "./automacao-spec";
import { BlocoForm } from "./bloco-form";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/automacoes/aut_x",
  useSearchParams: () => new URLSearchParams(),
}));

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

const seed = buildSeed();

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const caminho = String(url).replace("http://api", "");
      const corpo = caminho.startsWith("/canais")
        ? { ok: true, itens: [{ id: "k_vendas", nome: "WhatsApp Vendas", conexao: "conectada", estado: "ativo" }], total: 1 }
        : { ok: false, error: "sem rota neste teste" };
      return { ok: corpo.ok, status: corpo.ok ? 200 : 404, json: async () => corpo } as Response;
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function montar(filho: ReactNode) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: seed, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          {filho}
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** Abre o campo e devolve o texto das opções, na ordem. */
function opcoesDe(rotulo: string): string[] {
  fireEvent.click(screen.getByRole("combobox", { name: rotulo }));
  return screen.getAllByRole("option").map((opcao) => opcao.textContent ?? "");
}

describe("BlocoForm: a opção vazia diz o que o vazio quer dizer", () => {
  it("na Autonomia máxima o vazio é \"Sem teto\" (vale a autonomia do Agente), nunca \"Nenhum\"", async () => {
    await montar(<BlocoForm spec={specDaAcao(seed, { kind: "controle", controlKind: "invocarAgente" })} valor={{}} onChange={vi.fn()} scopeType="list" scopeId="lst_x" />);
    // Fechado, o campo vazio já diz o que vale.
    expect(screen.getByRole("combobox", { name: "Autonomia máxima" }).textContent).toContain("Sem teto");
    const opcoes = opcoesDe("Autonomia máxima");
    expect(opcoes[0]).toContain("Sem teto");
    expect(opcoes[0]).toContain("vale a autonomia do Agente");
    expect(opcoes.some((texto) => /Nenhum/.test(texto))).toBe(false);
  });

  it("no Canal da Mensagem o vazio é \"Automático\" (o Canal do Grupo), como a ajuda diz; escolher um Canal grava o id dele", async () => {
    const onChange = vi.fn();
    await montar(<BlocoForm spec={specDaAcao(seed, { kind: "escrita", toolId: "mensagem.enviarAoContato" })} valor={{}} onChange={onChange} scopeType="grupo" scopeId="grp_x" />);
    expect(screen.getByRole("combobox", { name: "Canal" }).textContent).toContain("Automático");
    await waitFor(() => expect(opcoesDe("Canal").some((texto) => texto.includes("WhatsApp Vendas"))).toBe(true));
    const opcoes = screen.getAllByRole("option").map((opcao) => opcao.textContent ?? "");
    expect(opcoes[0]).toContain("Automático");
    expect(opcoes[0]).toContain("o Canal do Grupo ou o primeiro WhatsApp conectado");
    expect(opcoes.some((texto) => /Nenhum/.test(texto))).toBe(false);
    fireEvent.click(screen.getByRole("option", { name: /WhatsApp Vendas/ }));
    expect(onChange).toHaveBeenLastCalledWith({ channelId: "k_vendas" });
  });

  it("onde o vazio é mesmo nenhum, a opção concorda com o campo: \"Ninguém\" no Mencionar e \"Nenhum Campo\" no Campo", async () => {
    await montar(<BlocoForm spec={specDaAcao(seed, { kind: "escrita", toolId: "tarefa.comentar" })} valor={{}} onChange={vi.fn()} scopeType="list" scopeId="lst_x" />);
    expect(opcoesDe("Mencionar")[0]).toBe("Ninguém");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(opcoesDe("Mencionar quem estiver no Campo")[0]).toBe("Nenhum Campo");
  });
});
