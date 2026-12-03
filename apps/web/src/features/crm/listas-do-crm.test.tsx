// @vitest-environment jsdom
/**
 * U-122 e U-123 (segunda passada): as listas de Contatos, Empresas e Funis. Cada aba diz o total dela, o número do
 * cabeçalho diz o recorte ("1 Empresa", "0 na Lixeira", "0 de 1 na busca"; dizia "0 Funis" na Lixeira), a Lixeira
 * vazia tem a frase única do CRM, a busca sem resultado tem "Limpar a busca" e a aba vazia não mostra a busca.
 * Nenhuma rede: `fetch` roteado por URL, sessão falsa, `StoreProvider` de verdade com o seed.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { mesclarContatoNoEspaco } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ContatosPage from "@/app/(shell)/crm/contatos/page";
import EmpresasPage from "@/app/(shell)/crm/empresas/page";
import FunisPage from "@/app/(shell)/crm/funis/page";
import { FRASE_DA_LIXEIRA_DO_CRM } from "./ciclo-de-vida";
import { FRASE_DO_CONTATO_QUE_ABSORVEU } from "./conferencia-de-exclusao";

const { obterSessao, navegacao } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  // `ouvintes`: quem lê o endereço (useSearchParams) e re-renderiza quando a tela troca a aba (o `replace` do roteador).
  navegacao: { busca: "", caminho: "/crm/empresas", ouvintes: new Set<() => void>() },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  const assinar = (ouvinte: () => void) => {
    navegacao.ouvintes.add(ouvinte);
    return () => void navegacao.ouvintes.delete(ouvinte);
  };
  // O `replace` troca o endereço como o roteador faria: quem lê `useSearchParams` desenha a aba nova.
  const replace = (url: string) => {
    navegacao.busca = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
    for (const ouvinte of navegacao.ouvintes) ouvinte();
  };
  return {
    usePathname: () => navegacao.caminho,
    useRouter: () => ({ replace, push: vi.fn() }),
    useSearchParams: () => new URLSearchParams(useSyncExternalStore(assinar, () => navegacao.busca, () => navegacao.busca)),
  };
});

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

const EMPRESA = {
  id: "e1",
  nomeDeExibicao: "Alfa",
  dominioPrincipal: "alfa.com",
  documentoPrincipal: null,
  matriz: null,
  proprietarioId: "mem_julia",
  estado: "ativo",
  atualizadoEm: "2026-10-01T10:00:00.000Z",
};

const CONTATO = {
  id: "c1",
  nomeDeExibicao: "Ana Souza",
  estado: "ativo",
  proprietarioId: "mem_julia",
  emailPrincipal: "ana@x.com",
  telefonePrincipal: null,
  atualizadoEm: "2026-10-01T10:00:00.000Z",
};

const FUNIL = { funil: { id: "f1", nome: "Vendas", padrao: true, privado: false, estado: "ativo" }, totalEtapas: 3, negociosAbertos: 2 };

let rotas: Record<string, () => Response>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  navegacao.busca = "";
  rotas = {};
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const rota = rotas[url.replace("http://api", "")];
      return rota ? rota() : resposta(404, { ok: false, error: "não roteado", codigo: "NAO_ROTEADO" });
    }),
  );
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

function provedores(filhos: ReactNode, estado: DataState = buildSeed()) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        {filhos}
      </StoreProvider>
    </SWRConfig>
  );
}

/** As três contagens de uma lista (`limite=1` por aba) e a lista da aba à vista. */
function servir(recurso: "empresas" | "contatos" | "funis", totais: { ativo: number; arquivado: number; na_lixeira: number }, item: unknown) {
  for (const [estado, total] of Object.entries(totais)) {
    rotas[`/${recurso}?estado=${estado}&limite=1&deslocamento=0`] = () => resposta(200, { ok: true, itens: total > 0 ? [item] : [], total });
    rotas[`/${recurso}?estado=${estado}&limite=50&deslocamento=0`] = () => resposta(200, { ok: true, itens: total > 0 ? [item] : [], total });
  }
}

const textoDaAba = (nome: RegExp) => screen.getByRole("tab", { name: nome }).textContent;

describe("Empresas (U-122, U-123)", () => {
  it("cada aba diz o total dela e o cabeçalho diz o recorte", async () => {
    navegacao.caminho = "/crm/empresas";
    servir("empresas", { ativo: 1, arquivado: 0, na_lixeira: 3 }, EMPRESA);
    render(provedores(<EmpresasPage />));
    expect(await screen.findByText("1 Empresa", undefined, { timeout: 3000 })).toBeTruthy();
    await waitFor(() => expect(textoDaAba(/^Lixeira/)).toBe("Lixeira3"));
    expect(textoDaAba(/^Ativas/)).toBe("Ativas1");
    expect(textoDaAba(/^Arquivadas/)).toBe("Arquivadas0");
  });

  it("na Lixeira vazia: \"0 na Lixeira\", a frase única do CRM e nada de busca sobre a lista vazia", async () => {
    navegacao.caminho = "/crm/empresas";
    navegacao.busca = "estado=na_lixeira";
    servir("empresas", { ativo: 1, arquivado: 0, na_lixeira: 0 }, EMPRESA);
    render(provedores(<EmpresasPage />));
    expect(await screen.findByText("0 na Lixeira", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText(FRASE_DA_LIXEIRA_DO_CRM)).toBeTruthy();
    expect(document.body.textContent).not.toContain("Contato admin");
    expect(screen.queryByLabelText("Buscar Empresa")).toBeNull();
  });

  it("a busca sem resultado diz \"0 de 1 na busca\" e tem Limpar a busca, que esvazia o campo e devolve o foco a ele", async () => {
    navegacao.caminho = "/crm/empresas";
    servir("empresas", { ativo: 1, arquivado: 0, na_lixeira: 0 }, EMPRESA);
    rotas["/empresas?estado=ativo&q=zzqx&limite=50&deslocamento=0"] = () => resposta(200, { ok: true, itens: [], total: 0 });
    render(provedores(<EmpresasPage />));
    const campo = (await screen.findByLabelText("Buscar Empresa", undefined, { timeout: 3000 })) as HTMLInputElement;
    // A busca da tela é a do "/" (a regra do WP2): o campo declara os dois atributos.
    expect(campo.hasAttribute("data-atalho-busca")).toBe(true);
    expect(campo.getAttribute("aria-keyshortcuts")).toBe("/");
    fireEvent.change(campo, { target: { value: "zzqx" } });
    expect(await screen.findByText("0 de 1 na busca", undefined, { timeout: 3000 })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar a busca" }));
    expect(campo.value).toBe("");
    expect(document.activeElement).toBe(campo);
    expect(await screen.findByText("1 Empresa", undefined, { timeout: 3000 })).toBeTruthy();
  });
});

describe("Limpar a busca numa aba vazia (revisão da segunda passada)", () => {
  /** Busca em Ativas, passa à Lixeira vazia com o termo ainda no campo, e limpa: a barra some no mesmo gesto. */
  async function limparNaLixeiraVazia(recurso: "contatos" | "empresas" | "funis", rotuloDaBusca: string, nomeDaLixeira: RegExp) {
    rotas[`/${recurso}?estado=ativo&q=zz&limite=50&deslocamento=0`] = () => resposta(200, { ok: true, itens: [], total: 0 });
    rotas[`/${recurso}?estado=na_lixeira&q=zz&limite=50&deslocamento=0`] = () => resposta(200, { ok: true, itens: [], total: 0 });
    const campo = (await screen.findByLabelText(rotuloDaBusca, undefined, { timeout: 3000 })) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "zz" } });
    await screen.findByText("0 de 1 na busca", undefined, { timeout: 3000 });
    fireEvent.click(screen.getByRole("tab", { name: nomeDaLixeira }));
    await waitFor(() => expect(screen.getByRole("tab", { name: nomeDaLixeira }).getAttribute("aria-selected")).toBe("true"));
    // Na Lixeira vazia, com o termo ainda digitado: a lista diz que não achou e oferece limpar.
    fireEvent.click(await screen.findByRole("button", { name: "Limpar a busca" }, { timeout: 3000 }));
    // A barra some com o termo (a aba vazia não tem o que buscar): o foco vai à aba ativa, não ao <body>.
    await waitFor(() => expect(screen.queryByLabelText(rotuloDaBusca)).toBeNull());
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: nomeDaLixeira }));
  }

  it("Contatos: o foco vai à aba Lixeira, não ao campo que sumiu", async () => {
    navegacao.caminho = "/crm/contatos";
    servir("contatos", { ativo: 1, arquivado: 0, na_lixeira: 0 }, CONTATO);
    render(provedores(<ContatosPage />));
    await limparNaLixeiraVazia("contatos", "Buscar Contato", /^Lixeira/);
  });

  it("Empresas: o foco vai à aba Lixeira, não ao campo que sumiu", async () => {
    navegacao.caminho = "/crm/empresas";
    servir("empresas", { ativo: 1, arquivado: 0, na_lixeira: 0 }, EMPRESA);
    render(provedores(<EmpresasPage />));
    await limparNaLixeiraVazia("empresas", "Buscar Empresa", /^Lixeira/);
  });

  it("Funis (pedido do dono: a busca chegou aos Funis): o foco vai à aba Lixeira, não ao campo que sumiu", async () => {
    navegacao.caminho = "/crm/funis";
    servir("funis", { ativo: 1, arquivado: 0, na_lixeira: 0 }, FUNIL);
    render(provedores(<FunisPage />));
    await limparNaLixeiraVazia("funis", "Buscar Funil", /^Lixeira/);
  });
});

describe("Contatos (U-122, U-123)", () => {
  it("as abas contam, o cabeçalho diz o recorte e a Lixeira vazia tem a frase única", async () => {
    navegacao.caminho = "/crm/contatos";
    navegacao.busca = "estado=na_lixeira";
    servir("contatos", { ativo: 2, arquivado: 1, na_lixeira: 0 }, CONTATO);
    render(provedores(<ContatosPage />));
    expect(await screen.findByText("0 na Lixeira", undefined, { timeout: 3000 })).toBeTruthy();
    await waitFor(() => expect(textoDaAba(/^Ativos/)).toBe("Ativos2"));
    expect(textoDaAba(/^Arquivados/)).toBe("Arquivados1");
    expect(screen.getByText(FRASE_DA_LIXEIRA_DO_CRM)).toBeTruthy();
    expect(screen.queryByLabelText("Buscar Contato")).toBeNull();
  });

  it("Terceira passada · P3-8 (U-235 d): na Lixeira, o Contato que absorveu outro tem o «Excluir permanentemente» desligado com a frase; o vizinho, não", async () => {
    navegacao.caminho = "/crm/contatos";
    navegacao.busca = "estado=na_lixeira";
    const ana = { ...CONTATO, estado: "na_lixeira" };
    const bia = { ...CONTATO, id: "c2", nomeDeExibicao: "Bia Lima", estado: "na_lixeira" };
    servir("contatos", { ativo: 0, arquivado: 0, na_lixeira: 2 }, ana);
    rotas["/contatos?estado=na_lixeira&limite=50&deslocamento=0"] = () => resposta(200, { ok: true, itens: [ana, bia], total: 2 });
    // A Ana absorveu o Bruno pela mesclagem do domínio: o Registro do sobrevivente é o que a lista lê.
    const estado = buildSeed();
    expect(mesclarContatoNoEspaco(estado, "mem_julia", { sobrevivente: { id: "c1", nome: "Ana Souza" }, absorvido: { id: "c9", nome: "Bruno Dias" } }).ok).toBe(true);
    render(provedores(<ContatosPage />, estado));

    const linhaDa = async (nome: string) => (await screen.findByText(nome, undefined, { timeout: 3000 })).closest("tr") as HTMLElement;
    fireEvent.click(within(await linhaDa("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));
    const daAna = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(daAna.getAttribute("aria-disabled")).toBe("true");
    expect(daAna.getAttribute("title")).toBe(FRASE_DO_CONTATO_QUE_ABSORVEU);
    fireEvent.click(daAna);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // O Restaurar da linha continua ligado: o sobrevivente sai da Lixeira restaurado.
    expect(within(await linhaDa("Ana Souza")).getByRole("button", { name: "Restaurar" }).getAttribute("aria-disabled")).not.toBe("true");

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(within(await linhaDa("Bia Lima")).getByRole("button", { name: "Ações de Bia Lima" }));
    const daBia = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(daBia.getAttribute("aria-disabled")).not.toBe("true");
  });
});

describe("Funis (U-122, U-123)", () => {
  it("na Lixeira o cabeçalho diz \"0 na Lixeira\" (não \"0 Funis\") e as abas dizem onde estão os Funis", async () => {
    navegacao.caminho = "/crm/funis";
    navegacao.busca = "estado=na_lixeira";
    servir("funis", { ativo: 2, arquivado: 1, na_lixeira: 0 }, FUNIL);
    render(provedores(<FunisPage />));
    expect(await screen.findByText("0 na Lixeira", undefined, { timeout: 3000 })).toBeTruthy();
    expect(document.body.textContent).not.toContain("0 Funis");
    await waitFor(() => expect(textoDaAba(/^Ativos/)).toBe("Ativos2"));
    expect(textoDaAba(/^Arquivados/)).toBe("Arquivados1");
    expect(screen.getByText(FRASE_DA_LIXEIRA_DO_CRM)).toBeTruthy();
    // A Lixeira vazia não tem o que buscar: o campo não aparece sobre a lista vazia.
    expect(screen.queryByLabelText("Buscar Funil")).toBeNull();
  });

  it("pedido do dono: a busca pelo nome do Funil vai à api com q, diz \"0 de 1 na busca\" sem resultado e tem Limpar a busca", async () => {
    navegacao.caminho = "/crm/funis";
    navegacao.busca = "";
    servir("funis", { ativo: 1, arquivado: 0, na_lixeira: 0 }, FUNIL);
    rotas["/funis?estado=ativo&q=zzqx&limite=50&deslocamento=0"] = () => resposta(200, { ok: true, itens: [], total: 0 });
    render(provedores(<FunisPage />));
    const campo = (await screen.findByLabelText("Buscar Funil", undefined, { timeout: 3000 })) as HTMLInputElement;
    // A busca da tela é a do "/" (a regra do WP2): o campo declara os dois atributos, como em Contatos e Empresas.
    expect(campo.hasAttribute("data-atalho-busca")).toBe(true);
    expect(campo.getAttribute("aria-keyshortcuts")).toBe("/");
    fireEvent.change(campo, { target: { value: "zzqx" } });
    expect(await screen.findByText("0 de 1 na busca", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText("Nenhum Funil encontrado.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar a busca" }));
    expect(campo.value).toBe("");
    expect(document.activeElement).toBe(campo);
    expect(await screen.findByText("Vendas", undefined, { timeout: 3000 })).toBeTruthy();
  });
});
