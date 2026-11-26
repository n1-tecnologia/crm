// @vitest-environment jsdom
/**
 * Fechamento · Frente B (U-272, revisão): a Coleção e a Fonte são femininas também fora do selo.
 *
 * O selo da Coleção já dizia "arquivada", mas as palavras de estado que a tela escreve à mão saíam do `LIFECYCLE_LABEL`
 * da casca, que só tem a forma masculina: "Coleção arquivado: não consultável" no Conhecimento acessível do Agente, o
 * detalhe "ativo" da Coleção no diálogo de dar acesso, "A Fonte “X” está pausado" no aviso do Documento e a pílula
 * "ativo"/"pausado" da Fonte. Agora vêm de `estadoDaColecao` (a mesma palavra do selo, `rotuloDoSelo` no feminino) e de
 * `SOURCE_STATE_LABEL`, em `rotulos.ts`.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { AgenteCompleto } from "../agentes/agente-completo";
import { ColecaoCompleta } from "./colecao-completa";
import { ConcederColecaoDialog } from "./conceder-colecao-dialog";
import { estadoDaColecao, motivoSemVersaoNova, SOURCE_STATE_LABEL } from "./rotulos";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia",
  useSearchParams: () => new URLSearchParams(),
}));

/** O Proprietário do Espaço no seed: administra as Coleções e governa os Agentes. */
const PROPRIETARIO = "mem_thiago";

let state: DataState;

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
  state = buildSeed();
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
        <StoreProvider sessao={{ memberId: PROPRIETARIO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          {filho}
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

function colecao(id: string) {
  const achada = state.collections.find((c) => c.id === id);
  if (!achada) throw new Error(`o seed mudou: falta ${id}`);
  return achada;
}

/** A Fonte por URL da Coleção "Playbooks do comercial": no seed, com erro, e um Documento vem dela. */
function fonteDaUrl() {
  const fonte = colecao("col_clinico").sources.find((s) => s.id === "src_col_clinico_url");
  if (!fonte) throw new Error("o seed mudou: falta a Fonte por URL de col_clinico");
  return fonte;
}

describe("as palavras de estado da Coleção e da Fonte", () => {
  it("a Coleção no feminino, a mesma do selo; a Fonte também", () => {
    expect(estadoDaColecao("ativo")).toBe("ativa");
    expect(estadoDaColecao("arquivado")).toBe("arquivada");
    expect(estadoDaColecao("naLixeira")).toBe("na lixeira");
    expect(SOURCE_STATE_LABEL).toEqual({ ativo: "ativa", pausado: "pausada", comErro: "com erro" });
  });
});

describe("na tela", () => {
  it("o Conhecimento acessível do Agente diz «Coleção arquivada: não consultável» (era «Coleção arquivado»)", async () => {
    colecao("col_comercial").lifecycle = "arquivado";
    await montar(<AgenteCompleto agentId="agt_sdr" />);
    expect(screen.getByText("Coleção arquivada: não consultável")).toBeTruthy();
    expect(screen.queryByText(/Coleção arquivado\b/)).toBeNull();
  });

  it("dar acesso pela ficha da Coleção: o lado fixo diz «ativa»", async () => {
    await montar(<ConcederColecaoDialog colecaoId="col_comercial" open onClose={() => undefined} onDone={() => undefined} />);
    const lado = [...document.querySelectorAll<HTMLElement>("[data-lado-fixo]")].find((dl) => dl.querySelector("dt")?.textContent === "Coleção");
    if (!lado) throw new Error("sem o lado fixo da Coleção");
    expect(lado.querySelector("dd.app-meta")?.textContent).toBe("ativa");
  });

  it("dar acesso pela ficha do Agente: a opção da Coleção arquivada diz «arquivada», e a ativa, «ativa»", async () => {
    colecao("col_clinico").lifecycle = "arquivado";
    await montar(<ConcederColecaoDialog agentId="agt_sdr" open onClose={() => undefined} onDone={() => undefined} />);
    fireEvent.click(screen.getByRole("combobox", { name: /^Coleção/ }));
    expect(within(screen.getByRole("option", { name: /Playbooks do comercial/ })).getByText("arquivada")).toBeTruthy();
    expect(within(screen.getByRole("option", { name: /Material comercial/ })).getByText("ativa")).toBeTruthy();
    expect(screen.queryAllByRole("option").some((opcao) => /\b(ativo|arquivado)\b/.test(opcao.textContent ?? ""))).toBe(false);
  });

  it("na Coleção, o aviso do Documento diz «A Fonte … está pausada» e a pílula da Fonte, «pausada» (e «ativa» no Envio manual)", async () => {
    fonteDaUrl().state = "pausado";
    await montar(<ColecaoCompleta colecaoId="col_clinico" />);
    const aviso = screen.getByText("desatualizado").closest("[title]");
    expect(aviso?.getAttribute("title")).toBe("A Fonte “Documentação da API de Mensagens” está pausada: o Documento não atualiza.");

    fireEvent.click(screen.getByRole("tab", { name: /^Fontes/ }));
    const linhaDaUrl = screen.getByText("Documentação da API de Mensagens").closest("tr") as HTMLElement;
    expect(within(linhaDaUrl).getByText("pausada")).toBeTruthy();
    const linhaDoManual = screen.getByText("Envio manual").closest("tr") as HTMLElement;
    expect(within(linhaDoManual).getByText("ativa")).toBeTruthy();
  });
});

describe("Terceira passada · P3-9 (r2-escritor-a-2-01): por que o Documento não recebe Versão nova, pelo estado efetivo", () => {
  const NA_LIXEIRA = "Restaure o Documento da lixeira antes de criar uma Versão.";
  const COLECAO_NA_LIXEIRA = "Restaure a Coleção da lixeira antes de criar uma Versão.";
  const ARQUIVADO = "Um Documento arquivado não recebe Versão nova.";

  it("a frase de cada estado (B36: vale o mais restritivo entre o Documento e a Coleção)", () => {
    expect(motivoSemVersaoNova({ lifecycle: "naLixeira" }, { lifecycle: "ativo" })).toBe(NA_LIXEIRA);
    expect(motivoSemVersaoNova({ lifecycle: "naLixeira" }, { lifecycle: "arquivado" })).toBe(NA_LIXEIRA);
    expect(motivoSemVersaoNova({ lifecycle: "ativo" }, { lifecycle: "naLixeira" })).toBe(COLECAO_NA_LIXEIRA);
    expect(motivoSemVersaoNova({ lifecycle: "arquivado" }, { lifecycle: "naLixeira" })).toBe(COLECAO_NA_LIXEIRA);
    // Os dois na lixeira: a Coleção antes, porque o Documento só sai da lixeira depois dela.
    expect(motivoSemVersaoNova({ lifecycle: "naLixeira" }, { lifecycle: "naLixeira" })).toBe(COLECAO_NA_LIXEIRA);
    expect(motivoSemVersaoNova({ lifecycle: "arquivado" }, { lifecycle: "ativo" })).toBe(ARQUIVADO);
    expect(motivoSemVersaoNova({ lifecycle: "ativo" }, { lifecycle: "arquivado" })).toBe(ARQUIVADO);
    expect(motivoSemVersaoNova({ lifecycle: "ativo" }, { lifecycle: "ativo" })).toBeUndefined();
  });

  it("na lista da Coleção, o “Nova Versão” do ⋯ de um Documento da lixeira diz para restaurar; o arquivado, a frase de sempre", async () => {
    const documentos = state.documents.filter((d) => d.collectionId === "col_comercial");
    const [naLixeira, arquivado] = documentos;
    if (!naLixeira || !arquivado) throw new Error("o seed mudou: col_comercial com menos de dois Documentos");
    naLixeira.lifecycle = "naLixeira";
    arquivado.lifecycle = "arquivado";
    await montar(<ColecaoCompleta colecaoId="col_comercial" />);

    fireEvent.click(screen.getByRole("button", { name: `Ações de ${naLixeira.title}` }));
    expect(screen.getByRole("menuitem", { name: /^Nova Versão/ }).getAttribute("title")).toBe(NA_LIXEIRA);
    fireEvent.click(screen.getByRole("button", { name: `Ações de ${naLixeira.title}` }));

    fireEvent.click(screen.getByRole("button", { name: `Ações de ${arquivado.title}` }));
    expect(screen.getByRole("menuitem", { name: /^Nova Versão/ }).getAttribute("title")).toBe(ARQUIVADO);
  });

  it("com a Coleção na lixeira, o “Nova Versão” de cada Documento diz para restaurar a Coleção", async () => {
    colecao("col_comercial").lifecycle = "naLixeira";
    const documento = state.documents.find((d) => d.collectionId === "col_comercial");
    if (!documento) throw new Error("o seed mudou: col_comercial sem Documento");
    await montar(<ColecaoCompleta colecaoId="col_comercial" />);
    fireEvent.click(screen.getByRole("button", { name: `Ações de ${documento.title}` }));
    expect(screen.getByRole("menuitem", { name: /^Nova Versão/ }).getAttribute("title")).toBe(COLECAO_NA_LIXEIRA);
  });
});
