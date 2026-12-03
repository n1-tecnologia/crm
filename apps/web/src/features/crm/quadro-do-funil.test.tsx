// @vitest-environment jsdom
/**
 * 07-10 Task 2 — o quadro de Negócios lê e grava só pela api (D-04, D-05): uma
 * coluna por Etapa do Funil (inclusive vazias), cartões `aberto` na Etapa
 * deles, `ganho`/`perdido` na faixa "Negócios encerrados"; soltar um cartão
 * noutra coluna move NA HORA e chama `POST /negocios/:id/mover`, e uma recusa
 * devolve o cartão (T-07-32); Ganhar/Perder abrem o diálogo com as Regras do
 * Funil; Reabrir de `ganho` é de quem administra (D-14); Novo Negócio cria por
 * `POST /negocios` com Empresa OU Contato. O teste mora em `features/crm/`
 * porque `app/` só guarda convenção de arquivo do Next. Nenhuma rede: `fetch`
 * roteado por URL, sessão falsa, `StoreProvider` de verdade com o seed.
 *
 * O arrastar é simulado com `fireEvent.dragStart`/`fireEvent.drop`; a espera da
 * busca (300 ms) usa o relógio de verdade, porque o `waitFor` do Testing
 * Library não anda com `vi.useFakeTimers`.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";
import type { Transporte } from "@/dados/transporte";
import { makeFormatters } from "@/features/shell/format";
import NegociosPage from "@/app/(shell)/crm/negocios/page";
import { DialogoNovoNegocio } from "./formulario-de-negocio";

const { obterSessao, navegacao } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  navegacao: { busca: "", push: vi.fn(), replace: vi.fn() },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/negocios",
  useRouter: () => ({ replace: navegacao.replace, push: navegacao.push }),
  useSearchParams: () => new URLSearchParams(navegacao.busca),
}));

import { invalidarCrm } from "@/dados/crm/cliente-crm";

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

const FUNIL_PADRAO = { id: "f2", nome: "Vendas", padrao: true, estado: "ativo", exigeMotivoPerda: false, exigeValorGanho: false };
const FUNIL_OUTRO = { id: "f1", nome: "Parcerias", padrao: false, estado: "ativo", exigeMotivoPerda: false, exigeValorGanho: false };

const FUNIS_ATIVOS = {
  ok: true,
  total: 2,
  itens: [
    { funil: FUNIL_OUTRO, totalEtapas: 1, negociosAbertos: 0 },
    { funil: FUNIL_PADRAO, totalEtapas: 3, negociosAbertos: 3 },
  ],
};

function etapa(id: string, nome: string, ordem: number, probabilidadePadrao: number) {
  return { id, funilId: "f2", nome, ordem, probabilidadePadrao, cor: null, descricao: null, criadoEm: "2026-10-01T10:00:00.000Z" };
}

function funilDetalhado(regras: { exigeMotivoPerda?: boolean; exigeValorGanho?: boolean } = {}) {
  return {
    ok: true,
    dados: {
      funil: { ...FUNIL_PADRAO, ...regras },
      etapas: [etapa("e3", "Fechamento", 3, 80), etapa("e1", "Prospecção", 1, 10), etapa("e2", "Proposta", 2, 50)],
    },
  };
}

function negocio(id: string, titulo: string, etapaId: string, valor: string | null, probabilidadeEfetiva: number, situacao = "aberto") {
  return {
    id,
    titulo,
    valor,
    moeda: "BRL",
    probabilidadeEfetiva,
    situacao,
    estado: "ativo",
    funilId: "f2",
    etapaId,
    empresa: id === "n3" ? { id: "emp1", nome: "Alfa Comércio" } : null,
    contato: id === "n3" ? null : { id: "c1", nome: "Ana Souza" },
    proprietarioId: "mem_julia",
    dataPrevistaFechamento: id === "n1" ? "2026-11-30" : null,
    encerradoEm: situacao === "aberto" ? null : "2026-10-05T10:00:00.000Z",
    atualizadoEm: "2026-10-01T10:00:00.000Z",
  };
}

const NEGOCIOS = [
  negocio("n1", "Contrato Ana", "e1", "1000.00", 10),
  negocio("n2", "Renovação Beta", "e1", "2000.00", 10),
  negocio("n3", "Proposta Alfa", "e2", "500.50", 50),
  negocio("n4", "Fechado Gama", "e3", "3000.00", 100, "ganho"),
  negocio("n5", "Perdido Delta", "e2", null, 0, "perdido"),
];

const CHAVE_DA_LISTA = "GET /negocios?estado=ativo&funilId=f2&limite=200&deslocamento=0";

const CONTATOS_DA_BUSCA = {
  ok: true,
  total: 1,
  itens: [{ id: "c9", nomeDeExibicao: "Carla Dias", estado: "ativo", proprietarioId: "mem_julia", emailPrincipal: "carla@x.com", telefonePrincipal: null, atualizadoEm: "2026-10-01T10:00:00.000Z" }],
};

let fetchMock: ReturnType<typeof vi.fn>;
let rotas: Record<string, (init: RequestInit) => Response | Promise<Response>>;

function rotear(regras: { exigeMotivoPerda?: boolean; exigeValorGanho?: boolean; negocios?: unknown[] } = {}) {
  rotas["GET /funis?estado=ativo&limite=200&deslocamento=0"] = () => resposta(200, FUNIS_ATIVOS);
  rotas["GET /funis/f2"] = () => resposta(200, funilDetalhado(regras));
  rotas[CHAVE_DA_LISTA] = () => resposta(200, { ok: true, itens: regras.negocios ?? NEGOCIOS, total: (regras.negocios ?? NEGOCIOS).length });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  // U-258: o último Funil escolhido mora no localStorage; cada teste começa sem lembrança.
  window.localStorage.clear();
  navegacao.busca = "";
  navegacao.push.mockReset();
  navegacao.replace.mockReset();
  vi.mocked(invalidarCrm).mockClear();
  rotas = {};
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const caminho = url.replace("http://api", "");
    if (caminho.startsWith("/contatos?")) return resposta(200, CONTATOS_DA_BUSCA);
    const rota = rotas[`${init.method ?? "GET"} ${caminho}`];
    return rota ? rota(init) : resposta(404, { ok: false, error: "não roteado", codigo: "NAO_ROTEADO" });
  });
  vi.stubGlobal("fetch", fetchMock);
  // O jsdom não tem `ResizeObserver`; a `RolagemNoTopo` do quadro o usa para medir a largura. Aqui nada é medido.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

function provedores(filhos: ReactNode, memberId = "mem_julia") {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        {filhos}
      </StoreProvider>
    </SWRConfig>
  );
}

function gravacoes(): string[] {
  return (fetchMock.mock.calls as Array<[string, RequestInit | undefined]>)
    .filter(([, init]) => init?.method !== undefined && init.method !== "GET")
    .map(([url, init]) => `${init?.method} ${url.replace("http://api", "")}`);
}

function corpoDa(rotulo: string): unknown {
  const chamada = (fetchMock.mock.calls as Array<[string, RequestInit | undefined]>).find(
    ([url, init]) => `${init?.method} ${url.replace("http://api", "")}` === rotulo,
  );
  return chamada?.[1]?.body === undefined ? undefined : JSON.parse(chamada[1].body as string);
}

async function abrirQuadro(memberId = "mem_julia", regras: Parameters<typeof rotear>[0] = {}) {
  rotear(regras);
  render(provedores(<NegociosPage />, memberId));
  await screen.findByText("Contrato Ana", undefined, { timeout: 3000 });
}

function coluna(nome: string): HTMLElement {
  const titulo = screen.getByRole("heading", { name: new RegExp(nome) });
  const trilho = titulo.closest("div.trilho");
  expect(trilho, `a coluna "${nome}" está no quadro`).not.toBeNull();
  return trilho as HTMLElement;
}

function cartao(titulo: string): HTMLElement {
  const link = screen.getByText(titulo).closest("a");
  expect(link, `o cartão "${titulo}" está no quadro`).not.toBeNull();
  return link as HTMLElement;
}

function abrirMenu(titulo: string) {
  fireEvent.click(screen.getByRole("button", { name: `Ações de ${titulo}` }));
}

function botao(nome: string): HTMLElement {
  const encontrado = screen.queryByRole("button", { name: nome });
  expect(encontrado, `o botão "${nome}" está na tela`).not.toBeNull();
  return encontrado as HTMLElement;
}

describe("QuadroDoFunil — as colunas e os cartões", () => {
  it("(a) abre no Funil padrão, com uma coluna por Etapa na ordem (inclusive a vazia) e os cartões abertos na Etapa deles; os encerrados ficam na faixa", async () => {
    await abrirQuadro();
    expect((screen.getByRole("combobox", { name: "Funil" }) as HTMLElement).textContent).toContain("Vendas");

    const nomes = screen.getAllByRole("heading", { level: 2 }).map((titulo) => titulo.textContent ?? "");
    const ordem = ["Prospecção", "Proposta", "Fechamento"].map((nome) => nomes.findIndex((texto) => texto.includes(nome)));
    expect(ordem.every((posicao) => posicao >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);

    expect(within(coluna("Prospecção")).getByText("Contrato Ana")).toBeTruthy();
    expect(within(coluna("Prospecção")).getByText("Renovação Beta")).toBeTruthy();
    expect(within(coluna("Proposta")).getByText("Proposta Alfa")).toBeTruthy();
    expect(within(coluna("Fechamento")).getByText("Nenhum Negócio nesta Etapa.")).toBeTruthy();
    expect(within(coluna("Prospecção")).getByText("10% padrão · R$ 3.000,00".replace("R$ ", "R$ "), { exact: false })).toBeTruthy();

    // ganho e perdido não são colunas (B58): só aparecem na faixa, recolhida
    expect(screen.queryByText("Fechado Gama")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar encerrados" }));
    expect(screen.getByText("Fechado Gama")).toBeTruthy();
    expect(screen.getByText("Perdido Delta")).toBeTruthy();
    expect(screen.getByText("Ganho")).toBeTruthy();
    expect(screen.getByText("Perdido")).toBeTruthy();
    expect(within(screen.getByText("Fechado Gama").closest("li") as HTMLElement).getByText(/Última Etapa: Fechamento/)).toBeTruthy();
  });

  it("(c) o cabeçalho soma o valor declarado dos abertos e o ponderado pela probabilidade", async () => {
    await abrirQuadro();
    const fmt = makeFormatters(buildSeed().workspace.locale);
    // "R$" tem `$` e "3.500,50" tem `.`: escapados, senão o `$` vira âncora e nada casa; o espaço do Intl é inquebrável.
    const literal = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s/g, "\\s");
    const declarado = fmt.money({ amount: 3500.5, currency: "BRL" });
    const ponderado = fmt.money({ amount: 550.25, currency: "BRL" });
    expect(screen.getByText(new RegExp(`${literal(declarado)}.*declarado`))).toBeTruthy();
    expect(screen.getByText(new RegExp(`${literal(ponderado)}.*ponderado`))).toBeTruthy();
    expect(screen.getByText("3 abertos")).toBeTruthy();
  });

  it("(d) sem Funil ativo, o estado vazio leva a /crm/funis", async () => {
    rotas["GET /funis?estado=ativo&limite=200&deslocamento=0"] = () => resposta(200, { ok: true, itens: [], total: 0 });
    render(provedores(<NegociosPage />));
    expect(await screen.findByText("Nenhum Funil ativo.", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir para Funis" }).getAttribute("href")).toBe("/crm/funis");
  });
});

describe("QuadroDoFunil — arrastar é mover (D-05, T-07-32)", () => {
  it("(b) soltar na coluna move o cartão na hora e chama POST /negocios/n1/mover com a Etapa", async () => {
    await abrirQuadro();
    let concluir: () => void = () => undefined;
    rotas["POST /negocios/n1/mover"] = () =>
      new Promise<Response>((resolver) => {
        concluir = () => resolver(resposta(200, { ok: true, dados: {} }));
      });
    fireEvent.dragStart(cartao("Contrato Ana"));
    fireEvent.drop(coluna("Proposta"));

    // antes da resposta da api o cartão já está na coluna nova
    await waitFor(() => expect(within(coluna("Proposta")).getByText("Contrato Ana")).toBeTruthy());
    expect(within(coluna("Prospecção")).queryByText("Contrato Ana")).toBeNull();
    expect(corpoDa("POST /negocios/n1/mover")).toEqual({ etapaId: "e2" });
    // Terceira passada · P3-7 (U-239): o aviso só vem quando o servidor aceita.
    expect(screen.queryByText(/foi para/)).toBeNull();

    concluir();
    await waitFor(() => expect(invalidarCrm).toHaveBeenCalledWith("/negocios"));
    expect(within(coluna("Proposta")).getByText("Contrato Ana")).toBeTruthy();
    // U-239: mover avisa, como o Quadro de Tarefas (antes calava: "o cartão mudar de coluna já é o feedback"), e o aviso
    // flutua sobre o quadro, sem empurrá-lo.
    const aviso = await screen.findByText("“Contrato Ana” foi para Proposta.");
    expect(aviso.closest(".avisos-flutuantes")).not.toBeNull();
    expect(aviso.closest("[role=status]")).not.toBeNull();
  });

  it("(b) a recusa 409 devolve o cartão à coluna de origem e mostra a frase", async () => {
    await abrirQuadro();
    const frase = "Um Funil arquivado ou na lixeira não recebe Negócios (RN-FUN-14).";
    rotas["POST /negocios/n1/mover"] = () => resposta(409, { ok: false, error: frase, codigo: "FUNIL_INATIVO" });
    fireEvent.dragStart(cartao("Contrato Ana"));
    fireEvent.drop(coluna("Proposta"));

    // A recusa da api aparece sem o código da regra (segunda passada).
    expect(await screen.findByText(semCodigoDeRegra(frase))).toBeTruthy();
    await waitFor(() => expect(within(coluna("Prospecção")).getByText("Contrato Ana")).toBeTruthy());
    expect(within(coluna("Proposta")).queryByText("Contrato Ana")).toBeNull();
    // Terceira passada · P3-7 (U-239): a recusa não diz que foi.
    expect(screen.queryByText(/foi para/)).toBeNull();
  });

  it("(b) soltar na própria coluna não chama a api", async () => {
    await abrirQuadro();
    fireEvent.dragStart(cartao("Contrato Ana"));
    fireEvent.drop(coluna("Prospecção"));
    expect(gravacoes()).toEqual([]);
  });

  it("(b) o menu do cartão tem Abrir, Ganhar, um Mover para cada outra Etapa (a alternativa a arrastar) e, no fim, Perder; Mover chama o mesmo POST", async () => {
    await abrirQuadro();
    abrirMenu("Contrato Ana");
    const itens = screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
    // escritor-C-10, crm-47: a destrutiva vem por último, separada, e não no meio da lista.
    expect(itens).toEqual(["Abrir", "Ganhar", "Mover para Proposta", "Mover para Fechamento", "Perder"]);
    expect(screen.getByRole("menuitem", { name: "Perder" }).getAttribute("data-destrutivo")).toBe("true");
    expect(within(screen.getByRole("menu")).getByRole("separator")).toBeTruthy();
    rotas["POST /negocios/n1/mover"] = () => resposta(200, { ok: true, dados: {} });
    fireEvent.click(screen.getByRole("menuitem", { name: "Mover para Fechamento" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /negocios/n1/mover"]));
    expect(corpoDa("POST /negocios/n1/mover")).toEqual({ etapaId: "e3" });
    // Terceira passada · P3-7 (U-239): o "Mover para" do ⋯ avisa como o arrasto.
    expect((await screen.findByText("“Contrato Ana” foi para Fechamento.")).closest(".avisos-flutuantes")).not.toBeNull();
  });

  it("(b) Abrir leva à ficha do Negócio", async () => {
    await abrirQuadro();
    expect(cartao("Contrato Ana").getAttribute("href")).toBe("/crm/negocios/n1");
    abrirMenu("Contrato Ana");
    fireEvent.click(screen.getByRole("menuitem", { name: "Abrir" }));
    expect(navegacao.push).toHaveBeenCalledWith("/crm/negocios/n1");
  });

  it("(b) um Convidado só abre: arrastar não move e o menu só tem Abrir (D-14)", async () => {
    await abrirQuadro("mem_beatriz");
    fireEvent.dragStart(cartao("Contrato Ana"));
    fireEvent.drop(coluna("Proposta"));
    expect(gravacoes()).toEqual([]);
    abrirMenu("Contrato Ana");
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Abrir"]);
  });
});

describe("QuadroDoFunil — encerrar e reabrir (D-05, D-14)", () => {
  it("(b) Perder abre o diálogo com a Regra do Funil: sem motivo Confirmar fica desligado; com motivo envia POST …/perder e avisa", async () => {
    await abrirQuadro("mem_julia", { exigeMotivoPerda: true });
    abrirMenu("Contrato Ana");
    fireEvent.click(screen.getByRole("menuitem", { name: "Perder" }));
    const confirmar = screen.getByRole("button", { name: "Marcar como perdido" });
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    rotas["POST /negocios/n1/perder"] = () => resposta(200, { ok: true, dados: {} });
    fireEvent.change(screen.getByLabelText(/^Motivo da perda/), { target: { value: "Preço" } });
    fireEvent.click(screen.getByRole("button", { name: "Marcar como perdido" }));
    await waitFor(() => expect(screen.getByText("Negócio marcado como perdido.")).toBeTruthy());
    expect(corpoDa("POST /negocios/n1/perder")).toEqual({ motivoPerda: "Preço" });
    expect(screen.queryByRole("button", { name: "Marcar como perdido" })).toBeNull();
  });

  it("(b) a faixa de encerrados reabre um perdido (qualquer Membro) e desliga o ganho para quem não administra", async () => {
    await abrirQuadro("mem_julia");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar encerrados" }));
    const linhaDoGanho = screen.getByText("Fechado Gama").closest("li") as HTMLElement;
    const reabrirGanho = within(linhaDoGanho).getByRole("button", { name: "Reabrir" });
    expect(reabrirGanho.getAttribute("aria-disabled")).toBe("true");
    expect(reabrirGanho.getAttribute("title")).toBe("Só Administrador ou Proprietário reabre um Negócio ganho.");

    rotas["POST /negocios/n5/reabrir"] = () => resposta(200, { ok: true, dados: {} });
    const linhaDoPerdido = screen.getByText("Perdido Delta").closest("li") as HTMLElement;
    fireEvent.click(within(linhaDoPerdido).getByRole("button", { name: "Reabrir" }));
    fireEvent.click(screen.getByRole("button", { name: "Reabrir Negócio" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /negocios/n5/reabrir"]));
    await waitFor(() => expect(screen.getByText("Negócio reaberto.")).toBeTruthy());
  });

  it("(b) Administrador reabre o ganho", async () => {
    await abrirQuadro("mem_rafael");
    fireEvent.click(screen.getByRole("button", { name: "Mostrar encerrados" }));
    const linhaDoGanho = screen.getByText("Fechado Gama").closest("li") as HTMLElement;
    expect(within(linhaDoGanho).getByRole("button", { name: "Reabrir" }).getAttribute("aria-disabled")).not.toBe("true");
  });
});

describe("filtro \"Meus\" — \"Meus negócios\" é o quadro do Funil com os Negócios do Membro da sessão (F14-D-06, UCR-06)", () => {
  const CHAVE_DOS_MEUS = "GET /negocios?estado=ativo&funilId=f2&proprietarioId=mem_julia&limite=200&deslocamento=0";

  /** As leituras de lista de Negócios que a tela fez, na ordem, sem repetir o que já se pediu. */
  function listasLidas(): string[] {
    const lidas = (fetchMock.mock.calls as Array<[string, RequestInit | undefined]>)
      .filter(([url, init]) => (init?.method ?? "GET") === "GET" && url.replace("http://api", "").startsWith("/negocios?"))
      .map(([url]) => `GET ${url.replace("http://api", "")}`);
    return [...new Set(lidas)];
  }

  function rotearOsMeus() {
    rotas[CHAVE_DOS_MEUS] = () =>
      resposta(200, {
        ok: true,
        itens: NEGOCIOS.filter((item) => item.id === "n1" || item.id === "n4").map((item) => ({ ...item, proprietarioId: "mem_julia" })),
        total: 2,
      });
  }

  it("(f) com ?meus=1 a lista sai pedida com proprietarioId do Membro da sessão e o quadro só mostra os Negócios dele", async () => {
    rotearOsMeus();
    navegacao.busca = "meus=1";
    await abrirQuadro("mem_julia");
    expect(listasLidas()).toEqual([CHAVE_DOS_MEUS]);
    expect(screen.getByText("Contrato Ana")).toBeTruthy();
    expect(screen.queryByText("Renovação Beta")).toBeNull();
    expect(screen.queryByText("Proposta Alfa")).toBeNull();
    expect(screen.getByRole("button", { name: "Meus" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("(f) sem ?meus=1 o parâmetro não vai à api e o botão \"Meus\" aparece desligado", async () => {
    await abrirQuadro("mem_julia");
    expect(listasLidas()).toEqual([CHAVE_DA_LISTA]);
    expect(screen.getByRole("button", { name: "Meus" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("(f) ligar e desligar mexe só na URL (?meus=1), preservando os outros parâmetros da tela", async () => {
    await abrirQuadro("mem_julia");
    fireEvent.click(screen.getByRole("button", { name: "Meus" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/negocios?meus=1", { scroll: false });

    navegacao.busca = "meus=1&origem=menu";
    cleanup();
    rotearOsMeus();
    render(provedores(<NegociosPage />, "mem_julia"));
    await screen.findByText("Contrato Ana", undefined, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Meus" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/negocios?origem=menu", { scroll: false });
  });

  it("(f) borda UCR-06: ligado e desligado duas vezes volta ao mesmo quadro — só duas chaves de SWR existem, a com e a sem o filtro", async () => {
    rotear();
    rotearOsMeus();
    const { rerender } = render(provedores(<NegociosPage />, "mem_julia"));
    await screen.findByText("Contrato Ana", undefined, { timeout: 3000 });
    expect(screen.getByText("Renovação Beta")).toBeTruthy();

    for (let volta = 0; volta < 2; volta += 1) {
      navegacao.busca = "meus=1";
      rerender(provedores(<NegociosPage />, "mem_julia"));
      await waitFor(() => expect(screen.queryByText("Renovação Beta")).toBeNull(), { timeout: 3000 });
      expect(screen.getByText("Contrato Ana")).toBeTruthy();

      navegacao.busca = "";
      rerender(provedores(<NegociosPage />, "mem_julia"));
      await waitFor(() => expect(screen.getByText("Renovação Beta")).toBeTruthy(), { timeout: 3000 });
    }

    expect(listasLidas()).toEqual([CHAVE_DA_LISTA, CHAVE_DOS_MEUS]);
  });

  it("(f) o filtro só restringe: a recusa da api continua sendo a da api (o quadro mostra o erro, não esconde)", async () => {
    rotas[CHAVE_DOS_MEUS] = () => resposta(403, { ok: false, error: "Sem permissão para ler Negócios.", codigo: "PERMISSAO" });
    rotas["GET /funis?estado=ativo&limite=200&deslocamento=0"] = () => resposta(200, FUNIS_ATIVOS);
    rotas["GET /funis/f2"] = () => resposta(200, funilDetalhado());
    navegacao.busca = "meus=1";
    render(provedores(<NegociosPage />, "mem_julia"));
    expect(await screen.findByText("Não foi possível carregar o quadro.", undefined, { timeout: 3000 })).toBeTruthy();
  });
});

describe("DialogoNovoNegocio — Empresa OU Contato, Funil e Etapa padrão (D-11)", () => {
  function montarDialogo(valorInicial?: { funilId?: string }) {
    rotear();
    const onCriado = vi.fn();
    const onClose = vi.fn();
    render(provedores(<DialogoNovoNegocio open onClose={onClose} onCriado={onCriado} {...(valorInicial ? { valorInicial } : {})} />));
    return { onCriado, onClose };
  }

  it("(e) sem título ou sem Empresa/Contato, Criar Negócio fica desligado; com tudo, envia { titulo, contatoId, funilId, etapaId } e o quadro revalida", async () => {
    const { onCriado } = montarDialogo();
    const criar = () => botao("Criar Negócio");
    expect(criar().getAttribute("aria-disabled")).toBe("true");

    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Projeto Carla" } });
    expect(criar().getAttribute("aria-disabled")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Contato" }));
    fireEvent.change(screen.getByLabelText("Buscar Contato"), { target: { value: "carla" } });
    fireEvent.click(await screen.findByRole("option", { name: /Carla Dias/ }, { timeout: 3000 }));

    // o Funil padrão e a Etapa inicial chegam da api
    await waitFor(() => expect(criar().getAttribute("aria-disabled")).not.toBe("true"), { timeout: 3000 });
    expect(screen.getByRole("combobox", { name: "Funil" }).textContent).toContain("Vendas");
    expect(screen.getByRole("combobox", { name: "Etapa" }).textContent).toContain("Prospecção");

    const criado = { ok: true, dados: { negocio: { id: "n9", titulo: "Projeto Carla" } } };
    rotas["POST /negocios"] = () => resposta(201, criado);
    fireEvent.click(criar());
    await waitFor(() => expect(onCriado).toHaveBeenCalledTimes(1));
    expect(corpoDa("POST /negocios")).toEqual({ titulo: "Projeto Carla", contatoId: "c9", funilId: "f2", etapaId: "e1" });
    expect(invalidarCrm).toHaveBeenCalledWith("/negocios");
  });

  it("(e) o valor é digitado à brasileira e vai como texto decimal; um valor ilegível trava o envio no campo", async () => {
    const { onCriado } = montarDialogo();
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Projeto Carla" } });
    fireEvent.click(screen.getByRole("button", { name: "Contato" }));
    fireEvent.change(screen.getByLabelText("Buscar Contato"), { target: { value: "carla" } });
    fireEvent.click(await screen.findByRole("option", { name: /Carla Dias/ }, { timeout: 3000 }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Etapa" }).textContent).toContain("Prospecção"), { timeout: 3000 });

    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "abc" } });
    expect(screen.getByRole("button", { name: "Criar Negócio" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/valor/i);

    rotas["POST /negocios"] = () => resposta(201, { ok: true, dados: { negocio: { id: "n9" } } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "1.234,56" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar Negócio" }));
    await waitFor(() => expect(onCriado).toHaveBeenCalledTimes(1));
    expect(corpoDa("POST /negocios")).toMatchObject({ valor: "1234.56", moeda: "BRL" });
  });

  it("(e) a recusa SEM_FUNIL_PADRAO da api aparece com o link para Funis e o diálogo continua aberto", async () => {
    const { onCriado } = montarDialogo();
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: "Projeto Carla" } });
    fireEvent.click(screen.getByRole("button", { name: "Contato" }));
    fireEvent.change(screen.getByLabelText("Buscar Contato"), { target: { value: "carla" } });
    fireEvent.click(await screen.findByRole("option", { name: /Carla Dias/ }, { timeout: 3000 }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Etapa" }).textContent).toContain("Prospecção"), { timeout: 3000 });

    const frase = "Este Espaço de Trabalho não tem Funil padrão.";
    rotas["POST /negocios"] = () => resposta(409, { ok: false, error: frase, codigo: "SEM_FUNIL_PADRAO" });
    fireEvent.click(screen.getByRole("button", { name: "Criar Negócio" }));
    expect(await screen.findByText(frase)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir para Funis" }).getAttribute("href")).toBe("/crm/funis");
    expect(onCriado).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/^Título/) as HTMLInputElement).value).toBe("Projeto Carla");
  });
});

describe("Negócios — pente fino (WP5)", () => {
  it("crm-46: o \"+\" de cada coluna se chama \"Novo Negócio em {Etapa}\" e abre o Novo Negócio já na Etapa dela", async () => {
    await abrirQuadro();
    // A coluna vazia só diz que está vazia (§14); o "+" é o do cabeçalho, com o nome da ação.
    expect(within(coluna("Fechamento")).queryByRole("button", { name: "Nenhum Negócio nesta Etapa." })).toBeNull();
    expect(within(coluna("Prospecção")).getByRole("button", { name: "Novo Negócio em Prospecção" })).toBeTruthy();
    fireEvent.click(within(coluna("Fechamento")).getByRole("button", { name: "Novo Negócio em Fechamento" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/negocios?criar=negocio&etapa=e3", { scroll: false });
  });

  it("crm-46: com ?criar=negocio&etapa=e3 o diálogo abre na Etapa da coluna, não na inicial", async () => {
    navegacao.busca = "criar=negocio&etapa=e3";
    await abrirQuadro();
    const dialogo = await screen.findByRole("dialog", { name: "Novo Negócio" });
    await waitFor(() => expect(within(dialogo).getByRole("combobox", { name: "Etapa" }).textContent).toContain("Fechamento"), { timeout: 3000 });
    // Sem travessão no texto do diálogo.
    expect(dialogo.textContent).not.toContain("—");
  });

  it("escritor-C-11: escolher outro Funil vai para a URL (?funil=), preservando os outros parâmetros", async () => {
    navegacao.busca = "meus=1";
    rotas["GET /negocios?estado=ativo&funilId=f2&proprietarioId=mem_julia&limite=200&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: NEGOCIOS, total: NEGOCIOS.length });
    await abrirQuadro();
    fireEvent.click(screen.getByRole("combobox", { name: "Funil" }));
    fireEvent.click(screen.getByRole("option", { name: /Parcerias/ }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/negocios?meus=1&funil=f1", { scroll: false });
  });

  it("crm-47: com Meus ligado, o botão tem a marca, a faixa diz o filtro e \"Mostrar todos\" desliga", async () => {
    navegacao.busca = "meus=1";
    rotas["GET /negocios?estado=ativo&funilId=f2&proprietarioId=mem_julia&limite=200&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: NEGOCIOS, total: NEGOCIOS.length });
    rotear();
    const { rerender } = render(provedores(<NegociosPage />, "mem_julia"));
    await screen.findByText("Contrato Ana", undefined, { timeout: 3000 });
    const meus = screen.getByRole("button", { name: "Meus" });
    expect(meus.getAttribute("aria-pressed")).toBe("true");
    expect(meus.querySelector("svg")).not.toBeNull();
    expect(screen.getByText("Mostrando só os Negócios em que você é o Proprietário.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar todos" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/negocios", { scroll: false });
    // Terceira passada · P3-3 (r2-crm-2-03): a faixa some com o "Mostrar todos" focado; o foco vai ao Meus, que fica.
    expect(document.activeElement).toBe(meus);
    // O endereço muda (o roteador de verdade): a faixa sai e o foco continua no Meus, agora desligado.
    navegacao.busca = "";
    rerender(provedores(<NegociosPage />, "mem_julia"));
    await waitFor(() => expect(screen.queryByText("Mostrando só os Negócios em que você é o Proprietário.")).toBeNull());
    expect(document.activeElement).toBe(meus);
    expect(meus.getAttribute("aria-pressed")).toBe("false");
  });

  it("escritor-C-09: o título do cartão quebra em até duas linhas (e ganha o title só quando corta)", async () => {
    await abrirQuadro();
    const titulo = within(cartao("Contrato Ana")).getByText("Contrato Ana");
    expect(titulo.getAttribute("data-linhas")).toBe("2");
  });

  it("escritor-C-15: a aba Lixeira lista os Negócios do Funil, com Restaurar e Excluir permanentemente no ⋯, e o diálogo fora da tabela (Lei 2)", async () => {
    navegacao.busca = "estado=na_lixeira";
    rotear();
    rotas["GET /negocios?estado=na_lixeira&funilId=f2&limite=50&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: [{ ...negocio("n1", "Contrato Ana", "e1", "1000.00", 10), estado: "na_lixeira" }], total: 1 });
    render(provedores(<NegociosPage />));

    expect(await screen.findByText("Contrato Ana", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Lixeira" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Contrato Ana" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.closest("tr")).toBeNull();
    expect(dialogo.closest('[class~="@container"]')).toBeNull();
    expect(dialogo.textContent).toContain("Contrato Ana será apagado de vez");

    rotas["DELETE /negocios/n1/permanente"] = () => resposta(200, { ok: true, dados: { id: "n1" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Excluir permanentemente" }));
    await waitFor(() => expect(gravacoes()).toEqual(["DELETE /negocios/n1/permanente"]));
    expect(await screen.findByText("Contrato Ana excluído permanentemente.")).toBeTruthy();
    // C7: sem linha vizinha, o foco vai à aba da lista (o ⋯ que abriu o diálogo saiu com a linha).
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Lixeira" })));
  });
});

describe("Negócios — revisão do WP5", () => {
  const LIXEIRA = "GET /negocios?estado=na_lixeira&funilId=f2&limite=50&deslocamento=0";
  const naLixeira = (id: string, titulo: string) => ({ ...negocio(id, titulo, "e1", "1000.00", 10), estado: "na_lixeira" });

  it("o \"+\" da coluna mora FORA do título (que corta): o nome da coluna não inclui \"Novo Negócio em…\" e o \"+\" fica inteiro", async () => {
    await abrirQuadro();
    const mais = within(coluna("Prospecção")).getByRole("button", { name: "Novo Negócio em Prospecção" });
    expect(mais.closest("h2")).toBeNull();
    const titulo = screen.getByRole("heading", { name: /Prospecção/ });
    expect(titulo.textContent).not.toContain("Novo Negócio");
    // O nome da Etapa corta com reticências (o `title` com o nome inteiro só quando corta).
    expect(within(titulo).getByText("Prospecção").className).toContain("texto-truncado");
  });

  it("§15: a Lixeira diz o total no cabeçalho e pede mais ao servidor enquanto houver; sem a coluna Situação; o título corta", async () => {
    navegacao.busca = "estado=na_lixeira";
    rotear();
    const primeiraPagina = Array.from({ length: 50 }, (_, i) => naLixeira(`l${i}`, `Negócio ${i}`));
    rotas[LIXEIRA] = () => resposta(200, { ok: true, itens: primeiraPagina, total: 120 });
    rotas["GET /negocios?estado=na_lixeira&funilId=f2&limite=100&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: [...primeiraPagina, ...Array.from({ length: 50 }, (_, i) => naLixeira(`m${i}`, `Outro ${i}`))], total: 120 });
    render(provedores(<NegociosPage />));

    expect(await screen.findByText("Negócio 0", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText("120 na Lixeira")).toBeTruthy();
    // Na Lixeira não há Situação: "na Lixeira" e "Aberto" juntos se contradiziam.
    expect(screen.queryByRole("columnheader", { name: "Situação" })).toBeNull();
    expect(screen.queryByText("Aberto")).toBeNull();
    expect(screen.getByText("Negócio 0").className).toContain("texto-truncado");

    // O "Mostrar mais" do servidor (o da lista local é outro, de 25 em 25): pede as próximas 50.
    const botoes = screen.getAllByRole("button", { name: "Mostrar mais" });
    fireEvent.click(botoes[botoes.length - 1]!);
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url) === "http://api/negocios?estado=na_lixeira&funilId=f2&limite=100&deslocamento=0")).toBe(true),
    );
  });

  it("Arquivados: a Situação continua (um arquivado pode estar aberto, ganho ou perdido) e o cabeçalho diz \"1 arquivado\"", async () => {
    navegacao.busca = "estado=arquivado";
    rotear();
    rotas["GET /negocios?estado=arquivado&funilId=f2&limite=50&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: [{ ...negocio("n1", "Contrato Ana", "e1", "1000.00", 10, "ganho"), estado: "arquivado" }], total: 1 });
    render(provedores(<NegociosPage />));
    expect(await screen.findByText("Contrato Ana", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText("1 arquivado")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Situação" })).toBeTruthy();
    expect(screen.getByText("Ganho")).toBeTruthy();
  });

  it("entre uma aba e outra, a lista do filtro anterior não aparece: o esqueleto fica até a resposta da aba nova", async () => {
    navegacao.busca = "estado=arquivado";
    rotear();
    rotas["GET /negocios?estado=arquivado&funilId=f2&limite=50&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: [{ ...negocio("n1", "Contrato Ana", "e1", "1000.00", 10), estado: "arquivado" }], total: 1 });
    let responderALixeira: () => void = () => undefined;
    rotas[LIXEIRA] = () =>
      new Promise<Response>((resolver) => {
        responderALixeira = () => resolver(resposta(200, { ok: true, itens: [], total: 0 }));
      });
    const { rerender } = render(provedores(<NegociosPage />));
    expect(await screen.findByText("Contrato Ana", undefined, { timeout: 3000 })).toBeTruthy();

    navegacao.busca = "estado=na_lixeira";
    rerender(provedores(<NegociosPage />));
    // A aba nova ainda sem resposta: nem a lista dos arquivados, nem o vazio falso da Lixeira.
    await waitFor(() => expect(screen.queryByText("Contrato Ana")).toBeNull());
    expect(screen.queryByText("Nenhum Negócio na Lixeira neste Funil.")).toBeNull();
    expect(document.querySelector(".esqueleto")).not.toBeNull();

    responderALixeira();
    expect(await screen.findByText("Nenhum Negócio na Lixeira neste Funil.")).toBeTruthy();
  });

  it("C7: excluir de vez pela linha leva o foco ao ⋯ da linha seguinte (a do diálogo saiu da tela)", async () => {
    navegacao.busca = "estado=na_lixeira";
    rotear();
    rotas[LIXEIRA] = () => resposta(200, { ok: true, itens: [naLixeira("n1", "Contrato Ana"), naLixeira("n2", "Renovação Beta")], total: 2 });
    rotas["DELETE /negocios/n1/permanente"] = () => resposta(200, { ok: true, dados: { id: "n1" } });
    render(provedores(<NegociosPage />));
    expect(await screen.findByText("Contrato Ana", undefined, { timeout: 3000 })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ações de Contrato Ana" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Excluir permanentemente" }));
    await waitFor(() => expect(gravacoes()).toEqual(["DELETE /negocios/n1/permanente"]));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Renovação Beta" })));
  });
});

describe("Negócios — segunda passada (U-258)", () => {
  const CHAVE = "n1:crm:funil-do-quadro:mem_julia";

  it("escolher um Funil o lembra para o Membro; entrar sem ?funil= abre no lembrado, e um lembrado fora do ativo cai no padrão", async () => {
    await abrirQuadro();
    fireEvent.click(screen.getByRole("combobox", { name: "Funil" }));
    fireEvent.click(screen.getByRole("option", { name: /Parcerias/ }));
    expect(window.localStorage.getItem(CHAVE)).toBe("f1");
    cleanup();

    // De volta pelo menu (sem ?funil=): o quadro abre em Parcerias, não no padrão.
    rotas["GET /negocios?estado=ativo&funilId=f1&limite=200&deslocamento=0"] = () => resposta(200, { ok: true, itens: [], total: 0 });
    rotas["GET /funis/f1"] = () => resposta(200, { ok: true, dados: { funil: FUNIL_OUTRO, etapas: [etapa("e9", "Contato inicial", 1, 10)] } });
    rotear();
    render(provedores(<NegociosPage />));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Funil" }).textContent).toContain("Parcerias"), { timeout: 3000 });
    cleanup();

    // O lembrado de outro Membro não vale aqui; e um lembrado que não está entre os ativos cai no padrão.
    window.localStorage.setItem(CHAVE, "f-arquivado");
    await abrirQuadro();
    expect(screen.getByRole("combobox", { name: "Funil" }).textContent).toContain("Vendas");
  });
});

describe("Negócios, Fechamento · Frente D2 (U-064): a redação do quadro", () => {
  it("(D2-1) o cartão diz 'Valor do Negócio' e, com um Proprietário que o estado não conhece, 'Membro não encontrado' no lugar do travessão", async () => {
    await abrirQuadro("mem_julia", {
      negocios: [{ ...negocio("n1", "Contrato Ana", "e1", "1000.00", 10), proprietarioId: "mem_que_nao_existe" }],
    });
    const doCartao = cartao("Contrato Ana").parentElement as HTMLElement;
    expect(within(doCartao).getByText("Valor do Negócio")).toBeTruthy();
    expect(within(doCartao).getByText("Membro não encontrado")).toBeTruthy();
    expect(doCartao.textContent).not.toContain("—");
    expect(doCartao.textContent).not.toContain("indisponível");
  });

  it("(D-portão) sem valor nem previsão, o cartão abre o vazio com maiúscula, como o cartão de Tarefa (a mesma peça)", async () => {
    // O quadro espera "Contrato Ana" para abrir: o mesmo título, sem valor e sem previsão.
    await abrirQuadro("mem_julia", {
      negocios: [{ ...negocio("n1", "Contrato Ana", "e1", null, 10), dataPrevistaFechamento: null }],
    });
    const doCartao = cartao("Contrato Ana").parentElement as HTMLElement;
    expect(within(doCartao).getByText("Sem valor declarado")).toBeTruthy();
    expect(within(doCartao).getByText("Sem data")).toBeTruthy();
    expect(doCartao.textContent).not.toContain("sem valor declarado");
  });

  it("(D2-2) a Lixeira com 1.234 Negócios diz o milhar no cabeçalho", async () => {
    navegacao.busca = "estado=na_lixeira";
    rotear();
    rotas["GET /negocios?estado=na_lixeira&funilId=f2&limite=50&deslocamento=0"] = () =>
      resposta(200, { ok: true, itens: [{ ...negocio("l1", "Negócio na lixeira", "e1", "1000.00", 10), estado: "na_lixeira" }], total: 1234 });
    render(provedores(<NegociosPage />));
    expect(await screen.findByText("Negócio na lixeira", undefined, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByText("1.234 na Lixeira")).toBeTruthy();
    expect(screen.queryByText("1234 na Lixeira")).toBeNull();
  });
});

describe("Negócios, Fechamento · Frente D2 (U-064): o cabeçalho dos abertos", () => {
  it("(D2-3) um Negócio aberto fica no singular ('1 aberto'), nunca '1 abertos'", async () => {
    await abrirQuadro("mem_julia", { negocios: [negocio("n1", "Contrato Ana", "e1", "1000.00", 10)] });
    expect(screen.getByText("1 aberto")).toBeTruthy();
    expect(screen.queryByText("1 abertos")).toBeNull();
  });
});
