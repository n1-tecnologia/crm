// @vitest-environment jsdom
/**
 * Fechamento · Frente B (revisão): o "não encontrado" não promete uma eliminação que o domínio não faz.
 *
 * O domínio nunca tira do estado uma Automação, Habilidade, Coleção, Documento, Agente, Flow, Grupo, Comunidade, Painel
 * nem Sessão de Chat: nenhuma operação os remove (a lixeira só elimina Tarefas, `purgeExpiredTasks`). Mesmo assim, o
 * "não encontrado" dessas telas dizia "pode ter sido eliminada". Quem chega aqui chegou por um endereço errado (ou velho)
 * ou não tem permissão para ver o registro, então a frase segue o molde de `fraseDeNaoEncontrado` da Estrutura: "O
 * endereço pode estar errado, ou você não tem permissão para vê-la" ("vê-lo" no masculino). A Tarefa (e a Reunião, que é
 * uma Tarefa) segue falando em eliminação, porque essa o domínio elimina.
 *
 * Cada tela é montada de verdade, com um id que não existe no seed.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import PainelPage from "@/app/(shell)/paineis/[painel]/page";
import SessaoPage from "@/app/(shell)/ia/chat/[sessao]/page";
import { AgenteCompleto } from "@/features/ia/agentes/agente-completo";
import { EditorDeAutomacao } from "@/features/ia/automacoes/editor-de-automacao";
import { ColecaoCompleta } from "@/features/ia/conhecimento/colecao-completa";
import { DocumentoCompleto } from "@/features/ia/conhecimento/documento-completo";
import { HabilidadeCompleta } from "@/features/ia/habilidades/habilidade-completa";
import { ComunidadeCompleta } from "@/features/ferramentas/comunidade-popup";
import { FlowBuilder } from "@/features/ferramentas/flow-builder";
import { FlowCompleto } from "@/features/ferramentas/flow-popup";
import { GrupoCompleto } from "@/features/ferramentas/grupo-popup";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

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
  // Nada aqui precisa da api: qualquer pedido é um 404 da api falsa.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) }) as Response),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function montar(filho: ReactNode) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          <Suspense fallback="carregando">{filho}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const NAO_EXISTE = "id_que_nao_existe";
const FEMININO = "O endereço pode estar errado, ou você não tem permissão para vê-la.";
const MASCULINO = "O endereço pode estar errado, ou você não tem permissão para vê-lo.";

/** A tela, o título do vazio e a frase esperada. */
const TELAS: ReadonlyArray<readonly [string, () => ReactNode, string, string]> = [
  ["a Automação", () => <EditorDeAutomacao automationId={NAO_EXISTE} />, "Automação não encontrada.", FEMININO],
  ["a Habilidade", () => <HabilidadeCompleta skillId={NAO_EXISTE} />, "Habilidade não encontrada.", FEMININO],
  ["a Coleção", () => <ColecaoCompleta colecaoId={NAO_EXISTE} />, "Coleção não encontrada.", FEMININO],
  ["o Documento", () => <DocumentoCompleto documentId={NAO_EXISTE} />, "Documento não encontrado.", MASCULINO],
  ["o Agente", () => <AgenteCompleto agentId={NAO_EXISTE} />, "Agente não encontrado.", MASCULINO],
  ["o Flow (popup)", () => <FlowCompleto flowId={NAO_EXISTE} onAbrirConstrutor={() => undefined} />, "Flow não encontrado.", MASCULINO],
  ["o Flow (construtor)", () => <FlowBuilder flowId={NAO_EXISTE} />, "Flow não encontrado.", MASCULINO],
  ["o Grupo", () => <GrupoCompleto grupoId={NAO_EXISTE} modo="pagina" />, "Grupo não encontrado.", MASCULINO],
  ["a Comunidade", () => <ComunidadeCompleta comunidadeId={NAO_EXISTE} modo="pagina" />, "Comunidade não encontrada.", FEMININO],
  ["o Painel", () => <PainelPage params={Promise.resolve({ painel: NAO_EXISTE })} />, "Painel não encontrado.", MASCULINO],
  ["a Sessão de Chat", () => <SessaoPage params={Promise.resolve({ sessao: NAO_EXISTE })} />, "Sessão não encontrada.", FEMININO],
];

describe("o não encontrado das famílias que o domínio nunca elimina", () => {
  it.each(TELAS)("%s fala do endereço e da permissão, sem prometer eliminação", async (_nome, tela, titulo, frase) => {
    await montar(tela());
    expect(await screen.findByText(titulo)).toBeTruthy();
    expect(screen.getByText(frase)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/pode ter sido eliminad/);
  });
});

// Terceira passada · P3-2 (U-019): a Sessão de Chat não encontrada não tinha saída nenhuma.
describe("a Sessão de Chat não encontrada tem saída (Terceira passada · P3-2, U-019)", () => {
  it("«Ir para o Chat» leva à home do Chat e «Buscar», à busca: o mesmo par do não encontrado da Estrutura", async () => {
    await montar(<SessaoPage params={Promise.resolve({ sessao: NAO_EXISTE })} />);
    expect(await screen.findByText("Sessão não encontrada.")).toBeTruthy();
    const chat = screen.getByRole("link", { name: "Ir para o Chat" });
    expect(chat.getAttribute("href")).toBe("/ia/chat");
    const buscar = screen.getByRole("link", { name: "Buscar" });
    expect(buscar.getAttribute("href")).toBe("/buscar");
    // A busca é a saída secundária, o botão sutil (`variant="ghost"`), como na Estrutura.
    expect(buscar.className).toContain("btn-sutil");
  });
});
