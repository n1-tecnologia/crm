// @vitest-environment jsdom
/**
 * 07-09 Task 2 — a ficha de Empresa lê o `EmpresaDetalhada` da api e gerencia
 * os vínculos com o admin sempre indicado (D-08): vigentes com cargo e selo
 * "admin", encerrados recolhidos; rebaixar ou encerrar o último admin é
 * recusado pelo domínio SEM ir à api e oferece "Trocar admin"; Excluir avisa
 * dos vínculos e mostra os links de RN-EMP-09; restaurar da lixeira pede o
 * Contato admin; nada do que a 007 não guarda aparece (D-02). Nenhuma rede:
 * `fetch` roteado por método e URL, sessão falsa, `StoreProvider` com o seed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { fraseDeEmpresaBloqueada, validarRetiradaDeAdmin, type EmpresaDetalhada, type VinculoDaEmpresa } from "@n1/dominio/crm/empresas";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { useEmpresa } from "@/dados/crm/empresas";
import { SidePanel } from "@/features/shell/ui";
import { FichaDeEmpresa, NADA_PARA_SALVAR_NA_EMPRESA } from "./ficha-de-empresa";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

// `invalidarCrm` é espiado: o `mutate` global do SWR não alcança o cache isolado do `SWRConfig` do teste.
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/empresas/e1",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function vinculo(sobre: Partial<VinculoDaEmpresa> & Pick<VinculoDaEmpresa, "id" | "contatoId" | "contatoNome">): VinculoDaEmpresa {
  return { contatoEstado: "ativo", cargo: null, admin: false, inicio: "2025-01-10", fim: null, ...sobre };
}

const VIGENTES: VinculoDaEmpresa[] = [
  vinculo({ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", cargo: "Diretora", admin: true }),
  vinculo({ id: "v2", contatoId: "c2", contatoNome: "Beto Lima", cargo: "CFO" }),
  vinculo({ id: "v3", contatoId: "c3", contatoNome: "Caio Dias", admin: true, inicio: "2024-01-01", fim: "2025-06-30" }),
];

function detalhado(
  sobre: Partial<EmpresaDetalhada["empresa"]> = {},
  vinculos: readonly VinculoDaEmpresa[] = VIGENTES,
  resto: Partial<Omit<EmpresaDetalhada, "empresa" | "vinculos">> = {},
): EmpresaDetalhada {
  return {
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
      ...sobre,
    },
    identificadores: [
      { id: "i1", empresaId: "e1", tipo: "dominio", valor: "alfa.com", pais: null, verificado: false, principal: true, criadoEm: "2026-10-01T10:00:00.000Z" },
      { id: "i2", empresaId: "e1", tipo: "documento_fiscal", valor: "12345678000190", pais: "BR", verificado: true, principal: true, criadoEm: "2026-10-01T10:00:01.000Z" },
    ],
    vinculos,
    matriz: null,
    filiais: [],
    ...resto,
  };
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

type Rota = (init: RequestInit) => Response | Promise<Response>;

let fetchMock: ReturnType<typeof vi.fn>;
let rotas: Record<string, Rota>;

const CONTATOS_DA_BUSCA = {
  ok: true,
  total: 3,
  itens: [
    { id: "c1", nomeDeExibicao: "Ana Souza", estado: "ativo", proprietarioId: "mem_julia", emailPrincipal: "ana@x.com", telefonePrincipal: null, atualizadoEm: "2026-10-01T10:00:00.000Z" },
    { id: "c2", nomeDeExibicao: "Beto Lima", estado: "ativo", proprietarioId: "mem_julia", emailPrincipal: "beto@x.com", telefonePrincipal: null, atualizadoEm: "2026-10-01T10:00:00.000Z" },
    { id: "c4", nomeDeExibicao: "Dora Reis", estado: "ativo", proprietarioId: "mem_julia", emailPrincipal: "dora@x.com", telefonePrincipal: null, atualizadoEm: "2026-10-01T10:00:00.000Z" },
  ],
};

const EMPRESAS_DA_BUSCA = {
  ok: true,
  total: 1,
  itens: [
    { id: "e0", nomeDeExibicao: "Grupo Alfa", dominioPrincipal: null, documentoPrincipal: null, matriz: null, proprietarioId: "mem_julia", estado: "ativo", atualizadoEm: "2026-10-01T10:00:00.000Z" },
  ],
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  rotas = {};
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const caminho = url.replace("http://api", "");
    if (caminho.startsWith("/contatos?")) return resposta(200, CONTATOS_DA_BUSCA);
    if (caminho.startsWith("/empresas?")) return resposta(200, EMPRESAS_DA_BUSCA);
    const rota = rotas[`${init.method ?? "GET"} ${caminho}`];
    if (rota) return rota(init);
    return resposta(404, { ok: false, error: "não roteado", codigo: "NAO_ROTEADO" });
  });
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

/** A página de verdade: `useEmpresa` lê a ficha e `FichaDeEmpresa` a desenha. */
function Pagina({ modo = "pagina" }: { readonly modo?: "pagina" | "popup" }) {
  const { data } = useEmpresa("e1");
  return data ? <FichaDeEmpresa empresaId="e1" detalhado={data} modo={modo} /> : null;
}

function montar(servidor: EmpresaDetalhada, memberId = "mem_julia", modo: "pagina" | "popup" = "pagina") {
  rotas["GET /empresas/e1"] = () => resposta(200, { ok: true, dados: servidor });
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        <Pagina modo={modo} />
      </StoreProvider>
    </SWRConfig>,
  );
}

function gravacoes(): string[] {
  return (fetchMock.mock.calls as Array<[string, RequestInit | undefined]>)
    .filter(([, init]) => init?.method !== undefined && init.method !== "GET")
    .map(([url, init]) => `${init?.method} ${url.replace("http://api", "")}`);
}

function corpoDaGravacao(rotulo: string): unknown {
  const chamada = (fetchMock.mock.calls as Array<[string, RequestInit | undefined]>).find(
    ([url, init]) => `${init?.method} ${url.replace("http://api", "")}` === rotulo,
  );
  return chamada?.[1]?.body === undefined ? undefined : JSON.parse(chamada[1].body as string);
}

function linhaDoContato(nome: string): HTMLElement {
  return screen.getByRole("link", { name: nome }).closest("li") as HTMLElement;
}

async function abrirFicha(servidor: EmpresaDetalhada = detalhado(), memberId = "mem_julia") {
  montar(servidor, memberId);
  // `vi.waitFor` (e não o do Testing Library): a falha é a asserção, sem o dump do DOM.
  await vi.waitFor(() => expect(document.body.textContent).toContain("Alfa Comércio Ltda"), { timeout: 3000 });
}

const FRASE_ULTIMO_ADMIN = "Indique o novo admin antes de retirar o último.";

describe("FichaDeEmpresa — vínculos e admin (D-08)", () => {
  it("(a) mostra os vigentes com cargo e o selo admin, e os encerrados recolhidos com a data de fim", async () => {
    await abrirFicha();
    const ana = within(linhaDoContato("Ana Souza"));
    expect(ana.getByText("Diretora")).toBeTruthy();
    expect(ana.getByText("admin")).toBeTruthy();
    // crm-44: UM ⋯ por linha, no lugar do campo de cargo, da chave Admin, do Trocar admin e do Encerrar à vista.
    expect(ana.getAllByRole("button").map((botao) => botao.getAttribute("aria-label"))).toEqual(["Ações de Ana Souza"]);
    expect(ana.queryByRole("switch")).toBeNull();
    expect(ana.queryByRole("textbox")).toBeNull();
    const beto = within(linhaDoContato("Beto Lima"));
    expect(beto.queryByText("admin")).toBeNull();

    // O encerrado fica na lista recolhida, com `fim`; Caio não está entre os vigentes.
    const resumo = screen.getByText(/Vínculos encerrados \(1\)/);
    const recolhido = resumo.closest("details") as HTMLElement;
    expect(within(recolhido).getByText("Caio Dias")).toBeTruthy();
    expect(within(recolhido).getByText(/encerrado em/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ana Souza" }).getAttribute("href")).toBe("/crm/contatos/c1");
  });

  it("(b) deixar o único admin fica desligado com a frase do domínio, ao lado do Trocar admin…, que troca em POST /trocar-admin", async () => {
    await abrirFicha();
    const chamadasAntes = fetchMock.mock.calls.length;
    fireEvent.click(within(linhaDoContato("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));

    // §10: o motivo é conhecido antes do clique, então o item nasce desligado com ele.
    const esperada = validarRetiradaDeAdmin(VIGENTES, "v1");
    expect(esperada.ok).toBe(false);
    const deixar = screen.getByRole("menuitem", { name: "Deixar de ser admin" });
    expect(deixar.getAttribute("aria-disabled")).toBe("true");
    expect(deixar.getAttribute("title")).toBe(FRASE_ULTIMO_ADMIN);
    fireEvent.click(deixar);
    expect(gravacoes()).toEqual([]);
    expect(fetchMock.mock.calls.length).toBe(chamadasAntes);

    fireEvent.click(screen.getByRole("menuitem", { name: "Trocar admin…" }));
    const dialogo = await screen.findByRole("dialog", { name: "Trocar o admin de Alfa" });
    expect(within(dialogo).getByText(/Uma Empresa nunca fica sem Contato admin/)).toBeTruthy();
    fireEvent.change(within(dialogo).getByLabelText("Buscar novo admin"), { target: { value: "beto" } });
    fireEvent.click(await within(dialogo).findByText("Beto Lima", undefined, { timeout: 2000 }));

    rotas["POST /empresas/e1/trocar-admin"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Trocar admin" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /empresas/e1/trocar-admin"]));
    expect(corpoDaGravacao("POST /empresas/e1/trocar-admin")).toEqual({ vinculoAtualId: "v1", novoAdmin: { contatoId: "c2" } });
  });

  it("(b) encerrar o único admin fica desligado do mesmo jeito; encerrar quem não é admin pede confirmação e vai à api", async () => {
    await abrirFicha();
    fireEvent.click(within(linhaDoContato("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));
    const encerrarAna = screen.getByRole("menuitem", { name: "Encerrar vínculo" });
    expect(encerrarAna.getAttribute("aria-disabled")).toBe("true");
    expect(encerrarAna.getAttribute("title")).toBe(FRASE_ULTIMO_ADMIN);
    expect(encerrarAna.getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(encerrarAna);
    expect(gravacoes()).toEqual([]);

    rotas["POST /empresas/e1/contatos/v2/encerrar"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(linhaDoContato("Beto Lima")).getByRole("button", { name: "Ações de Beto Lima" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Ações de Beto Lima" })).getByRole("menuitem", { name: "Encerrar vínculo" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Encerrar o vínculo com Beto Lima?")).toBeTruthy();
    expect(gravacoes()).toEqual([]);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Encerrar vínculo" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /empresas/e1/contatos/v2/encerrar"]));
  });

  it("(b) crm-44: Editar cargo… abre o diálogo e manda PATCH só com o cargo", async () => {
    await abrirFicha();
    fireEvent.click(within(linhaDoContato("Beto Lima")).getByRole("button", { name: "Ações de Beto Lima" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar cargo…" }));
    const dialogo = await screen.findByRole("dialog", { name: "Cargo de Beto Lima" });
    expect(within(dialogo).getByRole("button", { name: "Salvar cargo" }).getAttribute("title")).toBe("Nada para salvar.");
    fireEvent.change(within(dialogo).getByLabelText("Cargo"), { target: { value: "Diretor financeiro" } });

    rotas["PATCH /empresas/e1/contatos/v2"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar cargo" }));
    await waitFor(() => expect(gravacoes()).toEqual(["PATCH /empresas/e1/contatos/v2"]));
    expect(corpoDaGravacao("PATCH /empresas/e1/contatos/v2")).toEqual({ cargo: "Diretor financeiro" });
  });

  it("(b) o ULTIMO_ADMIN da api (a tela estava velha) mostra a frase e também oferece Trocar admin", async () => {
    const doisAdmins = [
      vinculo({ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", admin: true }),
      vinculo({ id: "v2", contatoId: "c2", contatoNome: "Beto Lima", admin: true }),
    ];
    await abrirFicha(detalhado({}, doisAdmins));
    rotas["POST /empresas/e1/contatos/v1/encerrar"] = () =>
      resposta(409, { ok: false, error: FRASE_ULTIMO_ADMIN, codigo: "ULTIMO_ADMIN", campo: "admin" });
    fireEvent.click(within(linhaDoContato("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Encerrar vínculo" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Encerrar vínculo" }));
    expect(await screen.findByText(FRASE_ULTIMO_ADMIN)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Trocar admin" }).length).toBeGreaterThanOrEqual(1);
  });

  it("(c) Excluir (no ⋯) avisa que os vínculos vigentes serão encerrados; o 409 EMPRESA_BLOQUEADA fica no diálogo, com Negócios e filiais em link", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Alfa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText(/Os vínculos vigentes serão encerrados e os Contatos continuam existindo/)).toBeTruthy();

    rotas["DELETE /empresas/e1"] = () =>
      resposta(409, {
        ok: false,
        error: "Esta Empresa não pode ir para a lixeira: tem 1 Negócio aberto e tem a filial Filial Sul.",
        codigo: "EMPRESA_BLOQUEADA",
        bloqueios: { negocios: { total: 1, itens: [{ id: "n1", titulo: "Proposta anual" }] }, filiais: [{ id: "e2", nome: "Filial Sul" }] },
      });
    // A conferência não conseguiu ler (rota não servida): quem decide é a api, e o confirmar liga.
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    await waitFor(() => expect(confirmar.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(confirmar);

    const caixa = await within(dialogo).findByRole("alert");
    expect(caixa.textContent).toMatch(/não pode ir para a lixeira/);
    expect(within(caixa).getByRole("link", { name: "Proposta anual" }).getAttribute("href")).toBe("/crm/negocios/n1");
    expect(within(caixa).getByRole("link", { name: "Filial Sul" }).getAttribute("href")).toBe("/crm/empresas/e2");
    // A Empresa continua ativa na tela.
    expect(screen.queryByText("na lixeira")).toBeNull();
  });

  it("(c) escritor-C-13: a conferência acha o Negócio aberto e a filial ANTES do clique e trava o confirmar com a frase do domínio", async () => {
    rotas["GET /negocios?estado=ativo&situacao=aberto&empresaId=e1&limite=5&deslocamento=0"] = () =>
      resposta(200, { ok: true, total: 1, itens: [{ id: "n1", titulo: "Proposta anual", situacao: "aberto", estado: "ativo" }] });
    rotas["GET /negocios?estado=arquivado&situacao=aberto&empresaId=e1&limite=5&deslocamento=0"] = () => resposta(200, { ok: true, total: 0, itens: [] });
    await abrirFicha(detalhado({}, VIGENTES, { filiais: [{ id: "e2", nome: "Filial Sul", estado: "ativo" }] }));
    fireEvent.click(screen.getByRole("button", { name: "Ações de Alfa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");

    const frase = fraseDeEmpresaBloqueada({ negocios: { total: 1, itens: [{ id: "n1", titulo: "Proposta anual" }] }, filiais: [{ id: "e2", nome: "Filial Sul" }] });
    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText(frase)).toBeTruthy();
    expect(within(caixa).getByRole("link", { name: "Proposta anual" }).getAttribute("href")).toBe("/crm/negocios/n1");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    expect(confirmar.getAttribute("title")).toBe(frase);
    fireEvent.click(confirmar);
    expect(gravacoes()).toEqual([]);
  });

  it("(d) Restaurar da lixeira pede o Contato admin, pré-preenchido com o último admin encerrado, e manda { admin: { contatoId } }", async () => {
    const encerrados = [
      vinculo({ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", admin: true, fim: "2026-10-01" }),
      vinculo({ id: "v2", contatoId: "c2", contatoNome: "Beto Lima", fim: "2026-10-01" }),
    ];
    await abrirFicha(detalhado({ estado: "na_lixeira" }, encerrados));
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Restaurar Alfa" });
    expect(within(dialogo).getByText(/Uma Empresa precisa de ao menos um Contato admin/)).toBeTruthy();
    expect(within(dialogo).getByText("Ana Souza")).toBeTruthy();

    rotas["POST /empresas/e1/restaurar"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Restaurar Empresa" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /empresas/e1/restaurar"]));
    expect(corpoDaGravacao("POST /empresas/e1/restaurar")).toEqual({ admin: { contatoId: "c1" } });
  });

  it("(d) Restaurar de uma Empresa arquivada não pede admin: vai direto, sem corpo", async () => {
    await abrirFicha(detalhado({ estado: "arquivado" }));
    rotas["POST /empresas/e1/restaurar"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /empresas/e1/restaurar"]));
    expect(corpoDaGravacao("POST /empresas/e1/restaurar")).toBeUndefined();
    expect(screen.queryByRole("dialog", { name: "Restaurar Alfa" })).toBeNull();
  });

  it("(e) Adicionar Contato (sem os já vinculados) com cargo e admin manda POST /empresas/e1/contatos; VINCULO_JA_EXISTE mostra a frase", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Contato" }));
    fireEvent.change(await screen.findByLabelText("Buscar Contato a vincular"), { target: { value: "a" } });
    // Ana e Beto já estão vinculados: só Dora aparece entre os resultados.
    const lista = await screen.findByRole("listbox");
    const dora = await within(lista).findByText("Dora Reis", undefined, { timeout: 2000 });
    expect(within(lista).queryByText("Ana Souza")).toBeNull();
    expect(within(lista).queryByText("Beto Lima")).toBeNull();
    fireEvent.click(dora);
    fireEvent.change(screen.getByLabelText("Cargo do novo vínculo"), { target: { value: "Analista" } });

    rotas["POST /empresas/e1/contatos"] = () =>
      resposta(409, { ok: false, error: "Este Contato já tem um vínculo vigente com a Empresa.", codigo: "VINCULO_JA_EXISTE" });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));

    expect(await screen.findByText("Este Contato já tem um vínculo vigente com a Empresa.")).toBeTruthy();
    expect(corpoDaGravacao("POST /empresas/e1/contatos")).toEqual({ contatoId: "c4", cargo: "Analista", admin: false });
    // O Contato escolhido continua na tela.
    expect(screen.getByText("Dora Reis")).toBeTruthy();
  });

  it("(f) não mostra Tags, Comentários, Anexos, Mesclar nem Sugestões de Vínculo (D-02) e mostra o que a 007 guarda", async () => {
    await abrirFicha(detalhado({}, VIGENTES, { matriz: { id: "e0", nome: "Grupo Alfa", estado: "ativo" }, filiais: [{ id: "e2", nome: "Filial Sul", estado: "ativo" }] }));
    const texto = document.body.textContent ?? "";
    for (const proibido of ["Tags", "Comentários", "Anexos", "Mesclar", "Sugestões"]) expect(texto).not.toContain(proibido);
    for (const presente of ["Dados", "Identificadores", "Endereços", "Campos adicionais", "Contatos", "Matriz e filiais"]) {
      expect(screen.getAllByText(presente).length).toBeGreaterThan(0);
    }
    expect(screen.getByRole("link", { name: "Grupo Alfa" }).getAttribute("href")).toBe("/crm/empresas/e0");
    expect(screen.getByRole("link", { name: "Filial Sul" }).getAttribute("href")).toBe("/crm/empresas/e2");
    expect(screen.getByText("alfa.com")).toBeTruthy();
  });

  it("(g) um Convidado vê tudo e nada grava: os botões de escrita ficam desligados com o motivo (D-14)", async () => {
    await abrirFicha(detalhado(), "mem_beatriz");
    for (const nome of ["Editar", "Adicionar Contato", "Adicionar Identificador"]) {
      expect(screen.getByRole("button", { name: nome }).getAttribute("aria-disabled")).toBe("true");
    }
    // O ciclo de vida mora no ⋯ do cabeçalho: desligado com o motivo, nunca escondido.
    fireEvent.click(screen.getByRole("button", { name: "Ações de Alfa" }));
    for (const nome of ["Arquivar", "Excluir"]) {
      expect(screen.getByRole("menuitem", { name: nome }).getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("(h) crm-44: no popup a ficha é o único título, e o cabeçalho leva à página cheia e fecha", async () => {
    montar(detalhado(), "mem_julia", "popup");
    const link = await screen.findByRole("link", { name: "Abrir página cheia" }, { timeout: 3000 });
    expect(link.getAttribute("href")).toBe("/crm/empresas/e1");
    // Um título só: o do registro. Sem o "Empresa" da barra do popup e sem o segundo jeito de ampliar.
    expect(screen.getByRole("dialog", { name: "Alfa" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Empresa" })).toBeNull();
    // Fechamento · Frente B: o ícone que só amplia um popup se chama "Ampliar" ("Restaurar o tamanho" depois de
    // ampliado, U-217). Procurar o nome velho, "Tela cheia", passava sempre.
    expect(screen.queryByRole("button", { name: "Ampliar" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Restaurar o tamanho" })).toBeNull();
    expect(screen.getByRole("button", { name: "Fechar" })).toBeTruthy();

    // O controle: num popup com a barra do sistema, os mesmos nomes acham o botão. Se ele sumir ou mudar de nome, o
    // teste cai aqui, em vez de voltar a passar sempre lá em cima.
    cleanup();
    render(
      <SidePanel open title="Empresa" onClose={() => {}}>
        <p>Ficha</p>
      </SidePanel>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ampliar" }));
    expect(screen.getByRole("button", { name: "Restaurar o tamanho" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ampliar" })).toBeNull();
  });

  it("(h) crm-42: cada Identificador tem um ⋯ e Remover pede confirmação antes do DELETE", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Ações de alfa.com" }));
    const remover = screen.getByRole("menuitem", { name: "Remover" });
    expect(remover.getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(remover);
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Remover alfa.com?")).toBeTruthy();
    expect(gravacoes()).toEqual([]);

    rotas["DELETE /empresas/e1/identificadores/i1"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover Identificador" }));
    await waitFor(() => expect(gravacoes()).toEqual(["DELETE /empresas/e1/identificadores/i1"]));
  });
});

describe("FichaDeEmpresa — Identificadores e Dados", () => {
  it("(i) adicionar um domínio vai a POST /identificadores; domínio de provedor público é recusado antes da api", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Identificador" }));
    fireEvent.change(screen.getByLabelText("Valor do Identificador"), { target: { value: "gmail.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    const alertas = await screen.findAllByRole("alert");
    expect(alertas.some((a) => /provedor|público|publico/i.test(a.textContent ?? ""))).toBe(true);
    expect(gravacoes()).toEqual([]);

    rotas["POST /empresas/e1/identificadores"] = () => resposta(201, { ok: true, dados: detalhado() });
    fireEvent.change(screen.getByLabelText("Valor do Identificador"), { target: { value: "alfa.com.br" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /empresas/e1/identificadores"]));
    expect(corpoDaGravacao("POST /empresas/e1/identificadores")).toEqual({ tipo: "dominio", valor: "alfa.com.br" });
  });

  it("(j) editar a matriz: MATRIZ_INVALIDA da api aparece no campo Matriz e o diálogo continua aberto", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Editar Empresa" });
    fireEvent.change(within(dialogo).getByLabelText("Empresa matriz"), { target: { value: "grupo" } });
    fireEvent.click(await within(dialogo).findByText("Grupo Alfa", undefined, { timeout: 2000 }));

    rotas["PATCH /empresas/e1"] = () =>
      resposta(409, { ok: false, error: "Esta matriz já é filial desta Empresa; a hierarquia não pode fazer um ciclo (INV-EMP-05).", codigo: "MATRIZ_INVALIDA", campo: "matrizId" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar alterações" }));

    const erro = await within(dialogo).findByText(/a hierarquia não pode fazer um ciclo/);
    expect(erro.closest("[role='alert']")).toBeTruthy();
    expect(corpoDaGravacao("PATCH /empresas/e1")).toMatchObject({ matrizId: "e0" });
    expect(screen.getByRole("dialog", { name: "Editar Empresa" })).toBeTruthy();
  });
});

describe("FichaDeEmpresa — revisão do WP5", () => {
  it("no popup, o Fechar é o ÚLTIMO controle do cabeçalho, no canto (depois do ⋯), como em todo popup", async () => {
    montar(detalhado(), "mem_julia", "popup");
    await screen.findByRole("link", { name: "Abrir página cheia" }, { timeout: 3000 });
    const dialogo = screen.getByRole("dialog", { name: "Alfa" });
    // O popup `bare` não tem barra própria: o único "Fechar" é o do cabeçalho da ficha.
    const fechar = within(dialogo).getByRole("button", { name: "Fechar" });
    const acoes = within(dialogo).getByRole("button", { name: "Ações de Alfa" });
    const pagina = within(dialogo).getByRole("link", { name: "Abrir página cheia" });
    expect(pagina.compareDocumentPosition(acoes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(acoes.compareDocumentPosition(fechar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a recusa do Remover Identificador fica DENTRO do diálogo; o sucesso avisa e leva o foco ao Adicionar Identificador", async () => {
    await abrirFicha();
    rotas["DELETE /empresas/e1/identificadores/i1"] = () => resposta(403, { ok: false, error: "Seu Papel não permite editar Empresas.", codigo: "SEM_PERMISSAO" });
    fireEvent.click(screen.getByRole("button", { name: "Ações de alfa.com" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover Identificador" }));
    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText("Seu Papel não permite editar Empresas.")).toBeTruthy();
    expect(screen.getByRole("alertdialog")).toBeTruthy();

    rotas["DELETE /empresas/e1/identificadores/i1"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover Identificador" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(await screen.findByText("alfa.com removido.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar Identificador" })));
  });

  it("a recusa do Editar cargo… fica DENTRO do diálogo dele (no aviso da ficha ela ficava atrás do véu); um 409 trava o salvar", async () => {
    await abrirFicha();
    rotas["PATCH /empresas/e1/contatos/v2"] = () => resposta(409, { ok: false, error: "Restaure a Empresa antes de editar.", codigo: "EMPRESA_INATIVA" });
    fireEvent.click(within(linhaDoContato("Beto Lima")).getByRole("button", { name: "Ações de Beto Lima" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar cargo…" }));
    const dialogo = await screen.findByRole("dialog", { name: "Cargo de Beto Lima" });
    fireEvent.change(within(dialogo).getByLabelText("Cargo"), { target: { value: "Diretor financeiro" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar cargo" }));

    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText("Restaure a Empresa antes de editar.")).toBeTruthy();
    expect(within(dialogo).getByRole("button", { name: "Salvar cargo" }).getAttribute("title")).toBe("Restaure a Empresa antes de editar.");
    expect(document.querySelector(".avisos-flutuantes")?.textContent ?? "").not.toContain("Restaure a Empresa antes de editar.");
  });

  it("escritor-C-16: a recusa da seção Contatos vai para o aviso da ficha (flutua e não empurra as linhas), com o Trocar admin", async () => {
    const doisAdmins = [
      vinculo({ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", admin: true }),
      vinculo({ id: "v2", contatoId: "c2", contatoNome: "Beto Lima", admin: true }),
    ];
    await abrirFicha(detalhado({}, doisAdmins));
    rotas["POST /empresas/e1/contatos/v1/encerrar"] = () => resposta(409, { ok: false, error: FRASE_ULTIMO_ADMIN, codigo: "ULTIMO_ADMIN", campo: "admin" });
    fireEvent.click(within(linhaDoContato("Ana Souza")).getByRole("button", { name: "Ações de Ana Souza" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Encerrar vínculo" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Encerrar vínculo" }));
    const frase = await screen.findByText(FRASE_ULTIMO_ADMIN);
    const camada = frase.closest(".avisos-flutuantes") as HTMLElement | null;
    expect(camada).not.toBeNull();
    expect(camada?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
    fireEvent.click(within(camada as HTMLElement).getByRole("button", { name: "Trocar admin" }));
    expect(await screen.findByRole("dialog", { name: "Trocar o admin de Alfa" })).toBeTruthy();
  });

  it("C7: encerrar um vínculo leva o foco ao Adicionar Contato (a linha sai da lista com o ⋯ que o tinha)", async () => {
    await abrirFicha();
    rotas["POST /empresas/e1/contatos/v2/encerrar"] = () => resposta(200, { ok: true, dados: detalhado() });
    fireEvent.click(within(linhaDoContato("Beto Lima")).getByRole("button", { name: "Ações de Beto Lima" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Ações de Beto Lima" })).getByRole("menuitem", { name: "Encerrar vínculo" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Encerrar vínculo" }));
    await waitFor(() => expect(gravacoes()).toEqual(["POST /empresas/e1/contatos/v2/encerrar"]));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar Contato" })));
  });

  it("o Adicionar Contato abre o formulário com o foco na busca, não o fecha (diz que está aberto) e o Cancelar devolve o foco", async () => {
    await abrirFicha();
    const abrir = screen.getByRole("button", { name: "Adicionar Contato" });
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(abrir);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Buscar Contato a vincular")));
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    expect(abrir.getAttribute("title")).toBe("O formulário já está aberto.");
    fireEvent.change(screen.getByLabelText("Cargo do novo vínculo"), { target: { value: "Analista" } });
    fireEvent.click(abrir);
    expect((screen.getByLabelText("Cargo do novo vínculo") as HTMLInputElement).value).toBe("Analista");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Cargo do novo vínculo")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar Contato" }));
  });
});

describe("FichaDeEmpresa — segunda passada (U-088)", () => {
  /** O diálogo do formulário (U-124: um `dialog`; a pergunta de descarte, quando há, é o `alertdialog` depois dele). */
  const editar = () => screen.getByRole("dialog", { name: "Editar Empresa" });
  const esc = (alvo: Element) => fireEvent.keyDown(alvo, { key: "Escape" });

  it("o Esc na Empresa matriz fecha a lista, depois apaga a busca, e só então pergunta antes de descartar o que foi digitado", async () => {
    await abrirFicha();
    // O clique do navegador foca o botão (o do jsdom, não): é a ele que o foco volta.
    screen.getByRole("button", { name: "Editar" }).focus();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    await screen.findByRole("dialog", { name: "Editar Empresa" });
    fireEvent.change(within(editar()).getByLabelText("Razão social"), { target: { value: "Rascunho de teste" } });
    const matriz = within(editar()).getByLabelText("Empresa matriz") as HTMLInputElement;
    matriz.focus();
    fireEvent.change(matriz, { target: { value: "gr" } });
    expect(await within(editar()).findByRole("listbox")).toBeTruthy();

    // 1º Esc: só a lista fecha; o diálogo e o texto ficam.
    esc(matriz);
    expect(within(editar()).queryByRole("listbox")).toBeNull();
    expect(matriz.value).toBe("gr");
    expect(editar()).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // 2º Esc: sai o texto da busca; o diálogo continua.
    esc(matriz);
    expect(matriz.value).toBe("");
    expect(editar()).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // 3º Esc: chega ao diálogo, que pergunta (a Razão social mudou).
    esc(matriz);
    const pergunta = await screen.findByRole("alertdialog", { name: "Descartar as alterações?" });
    expect(within(pergunta).getByRole("button", { name: "Continuar editando" })).toBeTruthy();

    // Continuar editando volta ao formulário, com o que foi digitado.
    fireEvent.click(within(pergunta).getByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Descartar as alterações?" })).toBeNull());
    expect((within(editar()).getByLabelText("Razão social") as HTMLInputElement).value).toBe("Rascunho de teste");

    // O X também pergunta; Descartar fecha os dois e o foco volta ao Editar.
    fireEvent.click(within(editar()).getByRole("button", { name: "Fechar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Descartar as alterações?" })).getByRole("button", { name: "Descartar alterações" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.queryByRole("dialog", { name: "Editar Empresa" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Editar" })));
    expect(gravacoes()).toEqual([]);
  });

  it("sem nada mudado, o Esc fecha o Editar Empresa na hora, sem perguntar", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    await screen.findByRole("dialog", { name: "Editar Empresa" });
    esc(within(editar()).getByLabelText("Nome fantasia"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar Empresa" })).toBeNull());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

/* ── Fechamento · Frente B (U-124): o Editar Empresa é formulário e não salva o que não mudou ─────────────── */

describe("FichaDeEmpresa — o Editar Empresa (U-124)", () => {
  it("é um formulário (dialog, não alerta), e o Salvar alterações fica desligado com «Nada para salvar.» enquanto nada mudou", async () => {
    await abrirFicha();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Editar Empresa" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const salvar = within(dialogo).getByRole("button", { name: "Salvar alterações" });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");
    expect(salvar.getAttribute("title")).toBe(NADA_PARA_SALVAR_NA_EMPRESA);
    expect(NADA_PARA_SALVAR_NA_EMPRESA).toBe("Nada para salvar.");
    // O clique no desligado não grava.
    fireEvent.click(salvar);
    expect(gravacoes()).toEqual([]);

    // Um espaço no fim não é mudança: o que se gravaria é o mesmo.
    const razao = within(dialogo).getByLabelText("Razão social") as HTMLInputElement;
    fireEvent.change(razao, { target: { value: "Alfa Comércio Ltda " } });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");

    // Mudou: liga. Voltou ao que era: desliga de novo.
    fireEvent.change(razao, { target: { value: "Alfa Comércio e Serviços Ltda" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("false");
    fireEvent.change(razao, { target: { value: "Alfa Comércio Ltda" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");

    fireEvent.change(within(dialogo).getByLabelText("Origem"), { target: { value: "Indicação" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("false");
    rotas["PATCH /empresas/e1"] = () => resposta(200, { ok: true, dados: detalhado({ origem: "Indicação" }) });
    fireEvent.click(salvar);
    await waitFor(() => expect(gravacoes()).toEqual(["PATCH /empresas/e1"]));
    expect(corpoDaGravacao("PATCH /empresas/e1")).toMatchObject({ origem: "Indicação", razaoSocial: "Alfa Comércio Ltda" });
  });
});

/* ── Fechamento · Frente D2 (U-064): o estado do Contato no vínculo, com a palavra do selo ─────────────────────── */

describe("FichaDeEmpresa — Fechamento · Frente D2 (U-064)", () => {
  it("(D2-1) o Contato fora do ativo leva a pílula com a palavra do selo: 'na lixeira' em minúscula, como 'está na lixeira' em toda a interface", async () => {
    await abrirFicha(
      detalhado({}, [
        vinculo({ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", cargo: "Diretora", admin: true }),
        vinculo({ id: "v2", contatoId: "c2", contatoNome: "Beto Lima", contatoEstado: "na_lixeira" }),
        vinculo({ id: "v4", contatoId: "c4", contatoNome: "Dora Reis", contatoEstado: "arquivado" }),
      ]),
    );
    expect(within(linhaDoContato("Beto Lima")).getByText("na lixeira")).toBeTruthy();
    expect(within(linhaDoContato("Dora Reis")).getByText("arquivado")).toBeTruthy();
    expect(within(linhaDoContato("Ana Souza")).queryByText(/arquivado|na lixeira/)).toBeNull();
    expect(screen.queryByText("na Lixeira")).toBeNull();
  });
});
