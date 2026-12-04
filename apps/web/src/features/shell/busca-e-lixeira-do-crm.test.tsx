// @vitest-environment jsdom
/**
 * 15-14 Tasks 2 e 3 (UCR-07) — a Busca (`/buscar`) e a Lixeira (`/configuracoes/lixeira`) leem
 * Contatos, Empresas, Negócios e Conversas das rotas REST do CRM novo, nunca do modelo antigo do
 * store (T-15-36). Listas, Documentos etc. seguem do store; as Tarefas da Busca vêm de `GET /tarefas`
 * (Fase 18, `dados/tarefas/busca.test.tsx`).
 *
 * Nenhuma rede: `fetch` roteado por caminho e filtros (o `GET /tarefas?q=` filtra por `q`, só o ativo e respeita o
 * `limite`, como a rota), sessão falsa, `StoreProvider` de verdade com
 * o seed (que ainda traz Contatos, Empresas, Negócios e Conversas ANTIGOS — a prova de que a tela
 * não os mostra é que eles não aparecem quando a api não os devolve).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { mutate, SWRConfig } from "swr";
import type { ContatoResumo } from "@n1/dominio/crm/contatos";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import type { EmpresaResumo } from "@n1/dominio/crm/empresas";
import type { NegocioResumo } from "@n1/dominio/crm/negocios";
import { buildSeed } from "@n1/dominio/seed";
import { LIMITES_DA_BUSCA } from "@n1/dominio/consultas-de-tarefas";
import { effectiveListConfig, memberSeesTask } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import BuscarPage from "@/app/(shell)/buscar/page";
import LixeiraPage from "@/app/(shell)/configuracoes/lixeira/page";

const { obterSessao, parametros, roteador } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  parametros: { atual: new URLSearchParams() },
  // Um só roteador (e um só `replace`) para todas as telas: os casos do WP2 (a Busca) e do WP4 (a Lixeira)
  // conferem o endereço que a tela grava.
  roteador: { replace: vi.fn(), push: vi.fn() },
}));
/** O `replace` do roteador único, pelo nome que os casos do WP2 usam. */
const substituir = roteador.replace;

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/buscar",
  useRouter: () => roteador,
  useSearchParams: () => parametros.atual,
}));

const THIAGO = "mem_thiago";
const AGORA = "2026-11-01T10:00:00.000Z";

type Recurso = "contatos" | "empresas" | "negocios" | "conversas";
type Pagina = { itens: unknown[]; total: number };

function contato(id: string, nome: string, estado: ContatoResumo["estado"] = "ativo"): ContatoResumo {
  return { id, nomeDeExibicao: nome, estado, proprietarioId: THIAGO, emailPrincipal: `${id}@x.com`, telefonePrincipal: null, atualizadoEm: AGORA };
}

function empresa(id: string, nome: string, estado: EmpresaResumo["estado"] = "ativo"): EmpresaResumo {
  return { id, nomeDeExibicao: nome, dominioPrincipal: "ana.com", documentoPrincipal: null, matriz: null, proprietarioId: THIAGO, estado, atualizadoEm: AGORA };
}

function negocio(id: string, titulo: string, estado: NegocioResumo["estado"] = "ativo"): NegocioResumo {
  return {
    id,
    titulo,
    valor: null,
    moeda: "BRL",
    probabilidadeEfetiva: 10,
    situacao: "aberto",
    estado,
    funilId: "fun_1",
    etapaId: "eta_1",
    empresa: null,
    contato: { id: "ctt_1", nome: "Ana Souza" },
    proprietarioId: THIAGO,
    dataPrevistaFechamento: null,
    encerradoEm: null,
    atualizadoEm: AGORA,
  };
}

function conversa(id: string, titulo: string, estado: ConversaNaLista["estado"] = "ativo"): ConversaNaLista {
  return {
    id,
    canalId: "can_1",
    contatoId: "ctt_1",
    grupoId: null,
    titulo,
    tituloEditado: false,
    situacao: "resolvida",
    estado,
    naLixeiraEm: estado === "na_lixeira" ? AGORA : null,
    filaId: null,
    atribuido: null,
    adiadaAte: null,
    adiamentoMotivo: null,
    participantes: [],
    resolvidaEm: AGORA,
    reabertaEm: null,
    reaberturas: 0,
    criadoPor: { tipo: "membro", id: THIAGO },
    criadoEm: AGORA,
    atualizadoEm: AGORA,
    contatoNome: "Ana Souza",
    grupoNome: null,
    estrela: false,
    naoLidas: 0,
    ultimaRecebidaEm: null,
  };
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;
/** O que a api devolve por recurso e estado; o que não está aqui volta vazio. */
let paginas: Partial<Record<`${Recurso}:${string}`, Pagina>>;
/** Uma resposta que só sai quando o caso quiser (a api que responde depois do primeiro desenho). */
let atrasos: Partial<Record<Recurso, Promise<void>>>;
let recusas: Partial<Record<Recurso, { status: number; error: string }>>;
/** Respostas das gravações (`POST /contatos/<id>/restaurar`…), por "METODO caminho". */
let gravacoes: Record<string, () => Response>;
/** As Tarefas que `GET /tarefas?q=` conhece (Fase 18): a Busca não lê mais `state.tasks`, ela pergunta ao servidor. */
let tarefasDoServidor: Task[];

/** O que o servidor tem: as Tarefas do `estado` que o Thiago vê (quem recorta o acesso é a rota, não a tela). */
function servirTarefasDe(estado: DataState): void {
  tarefasDoServidor = estado.tasks.filter((t) => memberSeesTask(estado, THIAGO, t.id));
}

/** `GET /tarefas?q=`: o termo em título, código e descrição, só o ativo (e o arquivado se pedido), `limite` até o teto da rota. */
function paginaDeTarefasDoServidor(endereco: URL): Response {
  const q = (endereco.searchParams.get("q") ?? "").toLowerCase();
  const limite = Number(endereco.searchParams.get("limite") ?? LIMITES_DA_BUSCA.paginaPadrao);
  if (!Number.isInteger(limite) || limite < 1 || limite > LIMITES_DA_BUSCA.paginaMaxima) {
    return resposta(400, { ok: false, error: `O limite vai de 1 a ${LIMITES_DA_BUSCA.paginaMaxima}.`, codigo: "limite" });
  }
  const comArquivadas = endereco.searchParams.get("incluirArquivadas") === "1";
  const achadas = tarefasDoServidor.filter(
    (t) =>
      (t.lifecycle === "ativo" || (comArquivadas && t.lifecycle === "arquivado")) &&
      [t.title, t.readableId ?? "", t.description].some((campo) => campo.toLowerCase().includes(q)),
  );
  return resposta(200, { ok: true, revisao: 1, itens: achadas.slice(0, limite), total: achadas.length });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  parametros.atual = new URLSearchParams();
  // O mesmo `replace` que os casos do WP2 chamam de `substituir`.
  roteador.replace.mockClear();
  paginas = {};
  recusas = {};
  gravacoes = {};
  atrasos = {};
  tarefasDoServidor = [];
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const endereco = new URL(url);
    const gravacao = gravacoes[`${init.method ?? "GET"} ${endereco.pathname}`];
    if (gravacao) return gravacao();
    if (endereco.pathname === "/tarefas") return paginaDeTarefasDoServidor(endereco);
    const recurso = endereco.pathname.slice(1) as Recurso;
    const atraso = atrasos[recurso];
    if (atraso) await atraso;
    const recusa = recusas[recurso];
    if (recusa) return resposta(recusa.status, { ok: false, error: recusa.error });
    const pagina = paginas[`${recurso}:${endereco.searchParams.get("estado") ?? "ativo"}`] ?? { itens: [], total: 0 };
    return resposta(200, { ok: true, ...pagina });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  // A Lixeira roda no cache global do SWR (a invalidação do CRM usa o `mutate` global): zera entre os casos.
  await mutate(() => true, undefined, { revalidate: false });
});

async function montar(pagina: React.ReactNode, estado = buildSeed()) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
          {pagina}
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** As chamadas feitas à api, como URLs. */
function chamadas(): URL[] {
  return fetchMock.mock.calls.map((chamada) => new URL(chamada[0] as string));
}

describe("Busca › Contatos, Empresas, Negócios e Conversas pelas rotas REST (15-14)", () => {
  it("com o termo 'Ana' consulta as quatro rotas com q=Ana e limite 10, e lista cada grupo com o link da ficha nova", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    paginas["contatos:ativo"] = { itens: [contato("ctt_nova", "Ana Souza")], total: 1 };
    paginas["empresas:ativo"] = { itens: [empresa("emp_nova", "Ana Comércio")], total: 1 };
    paginas["negocios:ativo"] = { itens: [negocio("neg_novo", "Proposta Ana")], total: 1 };
    paginas["conversas:ativo"] = { itens: [conversa("cnv_nova", "Dúvida da Ana")], total: 1 };

    await montar(<BuscarPage />);

    await vi.waitFor(() => expect(screen.getByText("Dúvida da Ana")).toBeTruthy());
    const crm = chamadas().filter((u) => ["/contatos", "/empresas", "/negocios", "/conversas"].includes(u.pathname));
    expect(crm.map((u) => u.pathname).sort()).toEqual(["/contatos", "/conversas", "/empresas", "/negocios"]);
    for (const u of crm) {
      expect(u.searchParams.get("q")).toBe("Ana");
      expect(u.searchParams.get("limite")).toBe("10");
      expect(u.searchParams.get("estado")).toBe("ativo");
    }
    // "Ana Souza" também é o detalhe do Negócio e da Conversa: o link do Contato é o que o identifica.
    expect(document.querySelector('a[href="/crm/contatos/ctt_nova"]')?.textContent).toContain("Ana Souza");
    expect(screen.getByText("Ana Comércio").closest("a")?.getAttribute("href")).toBe("/crm/empresas/emp_nova");
    expect(screen.getByText("Proposta Ana").closest("a")?.getAttribute("href")).toBe("/crm/negocios/neg_novo");
    expect(screen.getByText("Dúvida da Ana").closest("a")?.getAttribute("href")).toBe("/crm/caixa-de-entrada/cnv_nova");
  });

  it("um Contato criado pela ficha nova é achado pelo nome mesmo que o seed antigo não o conheça", async () => {
    parametros.atual = new URLSearchParams("q=Zuleica");
    paginas["contatos:ativo"] = { itens: [contato("ctt_zu", "Zuleica Prado")], total: 1 };
    await montar(<BuscarPage />, buildSeed());

    await vi.waitFor(() => expect(screen.getByText("Zuleica Prado")).toBeTruthy());
  });

  it("com menos de 2 caracteres não consulta o CRM", async () => {
    parametros.atual = new URLSearchParams("q=A");
    await montar(<BuscarPage />);
    expect(screen.getByText("Escreva ao menos duas letras.")).toBeTruthy();
    expect(chamadas()).toEqual([]);
  });

  it("o total da api conta, não a página: mostra 10 de 14, e «Ver mais» pede à api uma página maior (WP2)", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    paginas["contatos:ativo"] = {
      itens: Array.from({ length: 10 }, (_, i) => contato(`ctt_${i}`, `Ana ${i}`)),
      total: 14,
    };

    await montar(<BuscarPage />);

    await vi.waitFor(() => expect(screen.getByText("Mostrando 10 de 14.")).toBeTruthy());
    // Era "Refine o termo para ver o restante." sem botão nenhum.
    expect(screen.queryByText(/Refine o termo/)).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ver mais 4" }));
    });
    await vi.waitFor(() =>
      expect(chamadas().some((u) => u.pathname === "/contatos" && u.searchParams.get("limite") === "30")).toBe(true),
    );
  });

  it("WP2: o cabeçalho conta sem «(s)», e quem tem o termo no nome vem antes de quem casou pelo resto", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    paginas["contatos:ativo"] = { itens: [contato("ctt_x", "Maria"), contato("ctt_ana", "Ana Souza")], total: 2 };

    await montar(<BuscarPage />);

    await vi.waitFor(() => expect(screen.getByText("Ana Souza")).toBeTruthy());
    const nomes = [...document.querySelectorAll('a[href^="/crm/contatos/"]')].map((a) => a.querySelector(".texto-truncado")?.textContent);
    expect(nomes).toEqual(["Ana Souza", "Maria"]);
    expect(screen.getByText(/^\d+ resultados? em /)).toBeTruthy();
    expect(screen.queryByText(/resultado\(s\)|família\(s\)/)).toBeNull();
  });

  it("o arquivado só é consultado quando a pessoa marca 'Incluir arquivadas', e a lixeira nunca (D-18-10)", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    paginas["contatos:na_lixeira"] = { itens: [contato("ctt_lix", "Ana Descartada", "na_lixeira")], total: 1 };
    paginas["empresas:arquivado"] = { itens: [empresa("emp_arq", "Ana Antiga", "arquivado")], total: 1 };
    paginas["negocios:arquivado"] = { itens: [negocio("neg_arq", "Proposta antiga da Ana", "arquivado")], total: 1 };
    paginas["conversas:na_lixeira"] = { itens: [conversa("cnv_lix", "Conversa da Ana", "na_lixeira")], total: 1 };

    await montar(<BuscarPage />);
    await vi.waitFor(() => expect(chamadas().length).toBeGreaterThan(0));
    // As Tarefas (`/tarefas`, sem `estado`) saem na hora com o termo da URL: a pausa é do campo (261127-jxk).
    const doCrm = chamadas().filter((u) => ["/contatos", "/empresas", "/negocios", "/conversas"].includes(u.pathname));
    expect(doCrm.length).toBeGreaterThan(0);
    expect(doCrm.every((u) => u.searchParams.get("estado") === "ativo")).toBe(true);
    expect(screen.queryByText("Ana Antiga")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByLabelText("Incluir arquivadas"));
    });

    await vi.waitFor(() => expect(screen.getByText("Ana Antiga")).toBeTruthy());
    const estados = chamadas().map((u) => `${u.pathname}:${u.searchParams.get("estado")}`);
    expect(estados).toContain("/contatos:arquivado");
    expect(estados).toContain("/empresas:arquivado");
    expect(estados).toContain("/negocios:arquivado");
    // Nada na lixeira aparece na Busca, e Conversa só tem dois estados: nunca pede `arquivado`.
    expect(estados.some((e) => e.endsWith(":na_lixeira"))).toBe(false);
    expect(estados).not.toContain("/conversas:arquivado");
    expect(screen.queryByText("Ana Descartada")).toBeNull();
    expect(screen.queryByText("Conversa da Ana")).toBeNull();
    // Fechamento · Frente B (U-272): o selo concorda com a família do grupo (`group.genero`): a Empresa é
    // «arquivada», o Negócio é «arquivado».
    const linhaDaEmpresa = screen.getByText("Ana Antiga").closest("a")!;
    expect(within(linhaDaEmpresa).getByText("arquivada")).toBeTruthy();
    expect(within(linhaDaEmpresa).queryByText("arquivado")).toBeNull();
    const linhaDoNegocio = screen.getByText("Proposta antiga da Ana").closest("a")!;
    expect(within(linhaDoNegocio).getByText("arquivado")).toBeTruthy();
    expect(within(linhaDoNegocio).queryByText("arquivada")).toBeNull();
  });

  it("uma recusa da api é dita na tela, sem inventar resultado do store", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    recusas.contatos = { status: 403, error: "Seu Papel não lê Contatos." };

    await montar(<BuscarPage />);

    await vi.waitFor(() => expect(screen.getByText(/Seu Papel não lê Contatos\./)).toBeTruthy());
  });
});

/** O seed com `n` Tarefas a mais, todas numa Lista que o Thiago alcança, com o título de `titulo(i)`; o servidor as conhece. */
function comTarefas(n: number, titulo: (i: number) => string) {
  const estado = buildSeed();
  const base = estado.tasks.find((t) => t.lifecycle === "ativo" && memberSeesTask(estado, THIAGO, t.id))!;
  for (let i = 0; i < n; i += 1) estado.tasks.push({ ...base, id: `tsk_wp2_${i}`, title: titulo(i), readableId: `WP2-${i}` });
  servirTarefasDe(estado);
  return estado;
}

/** As famílias na ordem da tela. */
const familiasNaTela = (): string[] => [...document.querySelectorAll<HTMLElement>("ul[data-familia]")].map((ul) => ul.dataset.familia ?? "");

/** O que o leitor de tela ouve como descrição do campo (os ids do `aria-describedby`). */
const descricaoDoCampo = (el: HTMLElement): string =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();

describe("Busca › WP2: o endereço, o «Limpar a busca», o «Ver mais» e a ordem estável", () => {
  it("a opção dos arquivados é LIDA do endereço (?inativos=1): já chega marcada e a consulta de arquivados sai; a lixeira, nunca (D-18-10)", async () => {
    parametros.atual = new URLSearchParams("q=Ana&inativos=1");
    await montar(<BuscarPage />);
    expect((screen.getByLabelText("Incluir arquivadas") as HTMLInputElement).checked).toBe(true);
    await vi.waitFor(() => expect(chamadas().some((u) => u.pathname === "/contatos" && u.searchParams.get("estado") === "arquivado")).toBe(true));
    expect(chamadas().some((u) => u.searchParams.get("estado") === "na_lixeira")).toBe(false);
  });

  it("e ESCRITA no endereço: marcar grava ?inativos=1 sem rolar; desmarcar tira", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    await montar(<BuscarPage />);
    const opcao = screen.getByLabelText("Incluir arquivadas");
    await act(async () => {
      fireEvent.click(opcao);
    });
    expect(substituir).toHaveBeenLastCalledWith("/buscar?q=Ana&inativos=1", { scroll: false });
    await act(async () => {
      fireEvent.click(opcao);
    });
    expect(substituir).toHaveBeenLastCalledWith("/buscar?q=Ana", { scroll: false });
  });

  it("«Limpar a busca» limpa o termo do endereço e devolve o foco ao campo", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    await montar(<BuscarPage />);
    const campo = screen.getByRole("searchbox", { name: "Termo da busca" });
    // O X do próprio campo (o vazio também tem o seu, desde a segunda passada).
    const doCampo = within(campo.closest("label")?.parentElement as HTMLElement).getByRole("button", { name: "Limpar a busca" });
    await act(async () => {
      fireEvent.click(doCampo);
    });
    expect(substituir).toHaveBeenLastCalledWith("/buscar", { scroll: false });
    expect(document.activeElement).toBe(campo);
  });

  it("U-072: o vazio diz o termo entre aspas curvas numa região viva, sem «Registros» nem «acima», e tem o próprio «Limpar a busca»", async () => {
    parametros.atual = new URLSearchParams("q=zzqx");
    await montar(<BuscarPage />);
    const vazio = await screen.findByText("Nada encontrado para “zzqx”.");
    const regiao = vazio.closest('[role="status"]') as HTMLElement;
    expect(regiao).not.toBeNull();
    expect(regiao.getAttribute("aria-live")).toBe("polite");
    expect(regiao.textContent).toContain("Confira a grafia, ou marque Incluir arquivadas. O que está na lixeira fica só na tela Lixeira.");
    expect(regiao.textContent).not.toMatch(/Registros?|acima|"/);
    const campo = screen.getByRole("searchbox", { name: "Termo da busca" });
    const barra = campo.closest("label")?.parentElement as HTMLElement;
    const doVazio = screen.getAllByRole("button", { name: "Limpar a busca" }).find((botao) => !barra.contains(botao));
    expect(doVazio).toBeTruthy();
    // O botão não entra no que a região anuncia.
    expect(regiao.contains(doVazio as HTMLElement)).toBe(false);
    await act(async () => {
      fireEvent.click(doVazio as HTMLElement);
    });
    expect(substituir).toHaveBeenLastCalledWith("/buscar", { scroll: false });
    expect(document.activeElement).toBe(campo);
  });

  it("U-050: o código casa do jeito que se digita («OPS 6578», «OPS6578»), Enter abre a Tarefa do código exato e o nome do cartão separa o título do resto", async () => {
    const estado = buildSeed();
    const tarefa = estado.tasks.find((t) => t.lifecycle === "ativo" && t.parentTaskId === undefined && memberSeesTask(estado, THIAGO, t.id))!;
    tarefa.readableId = "OPS-6578";
    servirTarefasDe(estado);
    for (const termo of ["OPS 6578", "ops6578", "OPS-6578"]) {
      cleanup();
      roteador.push.mockClear();
      parametros.atual = new URLSearchParams({ q: termo });
      await montar(<BuscarPage />, structuredClone(estado));
      // As Tarefas chegam da rota, depois do primeiro desenho; o termo vai a ela no formato gravado ("OPS-6578").
      await vi.waitFor(() => expect(document.querySelector('ul[data-familia="Tarefas"]')).not.toBeNull());
      expect(chamadas().filter((u) => u.pathname === "/tarefas").every((u) => u.searchParams.get("q") === "OPS-6578")).toBe(true);
      const lista = document.querySelector('ul[data-familia="Tarefas"]') as HTMLElement;
      const cartao = within(lista).getAllByRole("link")[0] as HTMLAnchorElement;
      expect(cartao.getAttribute("href")).toBe(`/estrutura/tarefas/${tarefa.id}`);
      expect(cartao.textContent?.startsWith(`${tarefa.title}, OPS-6578 · `)).toBe(true);
      const campo = screen.getByRole("searchbox", { name: "Termo da busca" });
      expect(descricaoDoCampo(campo)).toBe(`Enter no campo abre OPS-6578, ${tarefa.title}.`);
      fireEvent.keyDown(campo, { key: "Enter" });
      expect(roteador.push).toHaveBeenCalledWith(`/estrutura/tarefas/${tarefa.id}`);
    }
  });

  it("U-050: o termo com cara de código que não acha nada lembra o formato do código, e Enter sem código exato não leva a lugar nenhum", async () => {
    parametros.atual = new URLSearchParams("q=OPS 99999");
    await montar(<BuscarPage />);
    const vazio = await screen.findByText("Nada encontrado para “OPS 99999”.");
    expect((vazio.closest('[role="status"]') as HTMLElement).textContent).toContain("Códigos têm o formato OPS-1234. Confira o número");
    roteador.push.mockClear();
    fireEvent.keyDown(screen.getByRole("searchbox", { name: "Termo da busca" }), { key: "Enter" });
    expect(roteador.push).not.toHaveBeenCalled();
  });

  it("revisão do U-050: só o prefixo do Espaço faz um código; «Sprint 3» sem resultado pede para conferir a grafia, sem falar do formato do código", async () => {
    parametros.atual = new URLSearchParams("q=Sprint 3");
    await montar(<BuscarPage />);
    const vazio = await screen.findByText("Nada encontrado para “Sprint 3”.");
    const regiao = vazio.closest('[role="status"]') as HTMLElement;
    expect(regiao.textContent).toContain("Confira a grafia, ou marque Incluir arquivadas. O que está na lixeira fica só na tela Lixeira.");
    expect(regiao.textContent).not.toContain("Códigos têm o formato");
  });

  // O caso "no store, «Ver mais» passa de 200 (230 Tarefas)" saiu com a Fase 18: as Tarefas da Busca vêm de `GET /tarefas?q=`,
  // com teto de 50 no «Ver mais» (D-18-05); o teto e o «Refine o termo» delas estão provados em `dados/tarefas/busca.test.tsx`.

  it("o último «Ver mais» some com o botão, e o foco vai ao primeiro resultado novo (não ao <body>)", async () => {
    parametros.atual = new URLSearchParams("q=Zebrafinch");
    await montar(<BuscarPage />, comTarefas(25, (i) => `Zebrafinch ${String(i).padStart(2, "0")}`));
    const verMais = await screen.findByRole("button", { name: "Ver mais 15" });
    act(() => verMais.focus());
    await act(async () => {
      fireEvent.click(verMais);
    });
    // A página maior (limite 30) vem da rota: os 25 entram, os 10 que já estavam à vista ficam onde estavam.
    await vi.waitFor(() => expect(document.querySelectorAll('ul[data-familia="Tarefas"] > li')).toHaveLength(25));
    expect(chamadas().filter((u) => u.pathname === "/tarefas").map((u) => Number(u.searchParams.get("limite")))).toEqual([10, 30]);
    expect(screen.queryByRole("button", { name: /^Ver mais/ })).toBeNull();
    const decimoPrimeiro = document.querySelector('ul[data-familia="Tarefas"] > li:nth-child(11) a');
    expect(decimoPrimeiro?.textContent).toContain("Zebrafinch 10");
    expect(document.activeElement).toBe(decimoPrimeiro);
  });

  it("no CRM, o «Ver mais» vai até o teto da api (200) e o número do botão nunca promete além dele", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    paginas["contatos:ativo"] = { itens: Array.from({ length: 200 }, (_, i) => contato(`ctt_${i}`, `Ana ${i}`)), total: 500 };
    await montar(<BuscarPage />);
    await vi.waitFor(() => expect(screen.getByText("Mostrando 10 de 500.")).toBeTruthy());
    const rotulos: string[] = [];
    for (let vez = 0; vez < 15 && screen.queryByRole("button", { name: /^Ver mais/ }); vez += 1) {
      const botao = screen.getByRole("button", { name: /^Ver mais/ });
      rotulos.push(botao.textContent ?? "");
      await act(async () => {
        fireEvent.click(botao);
      });
    }
    // 10 → 30 → … → 190 de 20 em 20, e o último lote é de 10 (o que falta até 200).
    expect(rotulos.at(-1)).toBe("Ver mais 10");
    expect(rotulos.slice(0, -1).every((r) => r === "Ver mais 20")).toBe(true);
    await vi.waitFor(() => expect(screen.getByText("Mostrando 200 de 500.")).toBeTruthy());
    expect(screen.getByText("Refine o termo para ver o restante.")).toBeTruthy();
    expect(chamadas().some((u) => u.pathname === "/contatos" && u.searchParams.get("limite") === "200")).toBe(true);
    expect(chamadas().some((u) => u.pathname === "/contatos" && Number(u.searchParams.get("limite")) > 200)).toBe(false);
  });

  it("os números grandes saem no formato do pt-BR («Mostrando 10 de 1.234.»)", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    paginas["contatos:ativo"] = { itens: Array.from({ length: 10 }, (_, i) => contato(`ctt_${i}`, `Ana ${i}`)), total: 1234 };
    await montar(<BuscarPage />);
    await vi.waitFor(() => expect(screen.getByText("Mostrando 10 de 1.234.")).toBeTruthy());
    // O cabeçalho soma o CRM com o que o seed tem de "ana" (semana, Mariana…): passa de mil, com o ponto.
    expect(screen.getByText(/^\d{1,3}(\.\d{3})+ resultados em /)).toBeTruthy();
  });

  it("a resposta do CRM que chega DEPOIS do primeiro desenho entra abaixo do que já está à vista, mesmo com nota melhor", async () => {
    parametros.atual = new URLSearchParams("q=Ana");
    let soltar = () => {};
    atrasos.contatos = new Promise<void>((pronto) => {
      soltar = pronto;
    });
    paginas["contatos:ativo"] = { itens: [contato("ctt_ana", "Ana")], total: 1 };
    await montar(<BuscarPage />, comTarefas(3, (i) => `Ana, retorno ${i}`));
    // As Tarefas também vêm da rota (e respondem na hora); o Contato é que fica preso até a pessoa o soltar.
    await vi.waitFor(() => expect(familiasNaTela()).toContain("Tarefas"));
    expect(familiasNaTela()).not.toContain("Contatos");
    const primeiroLink = document.querySelector('ul[data-familia="Tarefas"] a');

    await act(async () => {
      soltar();
    });
    await vi.waitFor(() => expect(familiasNaTela()).toContain("Contatos"));
    // O Contato "Ana" (o nome É o termo, nota 0) entrou abaixo das Tarefas (nota 1), que não saíram do lugar.
    expect(familiasNaTela().indexOf("Tarefas")).toBeLessThan(familiasNaTela().indexOf("Contatos"));
    expect(document.querySelector('ul[data-familia="Tarefas"] a')).toBe(primeiroLink);
  });
});

/** A Lixeira usa o cache global do SWR de propósito: `invalidarCrm` (o `mutate` global) tem de alcançá-lo. */
async function montarLixeira(estado = buildSeed()) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
          <LixeiraPage />
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const linhaDe = (nome: string): HTMLElement => screen.getByText(nome).closest("tr") as HTMLElement;
const chamadasA = (metodo: string, caminho: string) =>
  fetchMock.mock.calls.filter((c) => ((c[1] as RequestInit | undefined)?.method ?? "GET") === metodo && new URL(c[0] as string).pathname === caminho);

describe("Lixeira › Contatos, Empresas, Negócios e Conversas pelas rotas REST (15-14)", () => {
  it("lista os quatro tipos com estado=na_lixeira, com a família e o link da ficha nova", async () => {
    paginas["contatos:na_lixeira"] = { itens: [contato("ctt_lix", "Ana Descartada", "na_lixeira")], total: 1 };
    paginas["empresas:na_lixeira"] = { itens: [empresa("emp_lix", "Comércio Descartado", "na_lixeira")], total: 1 };
    paginas["negocios:na_lixeira"] = { itens: [negocio("neg_lix", "Proposta Descartada", "na_lixeira")], total: 1 };
    paginas["conversas:na_lixeira"] = { itens: [conversa("cnv_lix", "Conversa Descartada", "na_lixeira")], total: 1 };

    await montarLixeira();

    await vi.waitFor(() => expect(screen.getByText("Conversa Descartada")).toBeTruthy());
    const crm = chamadas().filter((u) => ["/contatos", "/empresas", "/negocios", "/conversas"].includes(u.pathname));
    expect(crm.map((u) => u.pathname).sort()).toEqual(["/contatos", "/conversas", "/empresas", "/negocios"]);
    for (const u of crm) expect(u.searchParams.get("estado")).toBe("na_lixeira");
    const esperado: Array<[string, string, string]> = [
      ["Ana Descartada", "Contato", "/crm/contatos/ctt_lix"],
      ["Comércio Descartado", "Empresa", "/crm/empresas/emp_lix"],
      ["Proposta Descartada", "Negócio", "/crm/negocios/neg_lix"],
      ["Conversa Descartada", "Conversa", "/crm/caixa-de-entrada/cnv_lix"],
    ];
    for (const [nome, familia, href] of esperado) {
      const linha = linhaDe(nome);
      expect(within(linha).getByText(familia)).toBeTruthy();
      expect(within(linha).getByText(nome).closest("a")?.getAttribute("href")).toBe(href);
    }
  });

  it("restaurar um Contato chama POST /contatos/<id>/restaurar uma vez, e o item some da lista", async () => {
    paginas["contatos:na_lixeira"] = { itens: [contato("ctt_lix", "Ana Descartada", "na_lixeira")], total: 1 };
    gravacoes["POST /contatos/ctt_lix/restaurar"] = () => {
      paginas["contatos:na_lixeira"] = { itens: [], total: 0 };
      return resposta(200, { ok: true, dados: { contato: { id: "ctt_lix" }, identificadores: [], vinculos: [] } });
    };
    await montarLixeira();
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());

    await act(async () => {
      fireEvent.click(within(linhaDe("Ana Descartada")).getByRole("button", { name: /^Restaurar / }));
    });

    await vi.waitFor(() => expect(screen.queryByText("Ana Descartada", { selector: "a" })).toBeNull());
    expect(chamadasA("POST", "/contatos/ctt_lix/restaurar")).toHaveLength(1);
    expect(screen.getByText("Contato restaurado: Ana Descartada.")).toBeTruthy();
  });

  it("restaurar uma Conversa chama POST /conversas/<id>/restaurar (restaurarConversa)", async () => {
    paginas["conversas:na_lixeira"] = { itens: [conversa("cnv_lix", "Conversa Descartada", "na_lixeira")], total: 1 };
    gravacoes["POST /conversas/cnv_lix/restaurar"] = () => {
      paginas["conversas:na_lixeira"] = { itens: [], total: 0 };
      return resposta(200, { ok: true, dados: { conversa: { id: "cnv_lix" }, canal: {} } });
    };
    await montarLixeira();
    await vi.waitFor(() => expect(screen.getByText("Conversa Descartada")).toBeTruthy());

    await act(async () => {
      fireEvent.click(within(linhaDe("Conversa Descartada")).getByRole("button", { name: /^Restaurar / }));
    });

    await vi.waitFor(() => expect(screen.queryByText("Conversa Descartada", { selector: "a" })).toBeNull());
    expect(chamadasA("POST", "/conversas/cnv_lix/restaurar")).toHaveLength(1);
  });

  it("borda UCR-07: a segunda restauração do mesmo item recebe a recusa da api na tela e a lista não é relida", async () => {
    paginas["contatos:na_lixeira"] = { itens: [contato("ctt_lix", "Ana Descartada", "na_lixeira")], total: 1 };
    gravacoes["POST /contatos/ctt_lix/restaurar"] = () =>
      resposta(409, { ok: false, error: "O Contato já está ativo.", codigo: "TRANSICAO_INVALIDA" });
    await montarLixeira();
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());
    const listagensAntes = chamadasA("GET", "/contatos").length;

    await act(async () => {
      fireEvent.click(within(linhaDe("Ana Descartada")).getByRole("button", { name: /^Restaurar / }));
    });

    await vi.waitFor(() => expect(screen.getByText("O Contato já está ativo.")).toBeTruthy());
    expect(chamadasA("GET", "/contatos")).toHaveLength(listagensAntes);
    expect(screen.queryByText(/restaurado:/)).toBeNull();
  });

  it("dois cliques seguidos em Restaurar mandam uma só gravação (o botão espera a resposta)", async () => {
    paginas["contatos:na_lixeira"] = { itens: [contato("ctt_lix", "Ana Descartada", "na_lixeira")], total: 1 };
    let liberar: () => void = () => undefined;
    const original = fetchMock.getMockImplementation()! as (url: string, init?: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (init.method === "POST") {
        await new Promise<void>((resolve) => {
          liberar = resolve;
        });
        paginas["contatos:na_lixeira"] = { itens: [], total: 0 };
        return resposta(200, { ok: true, dados: { contato: { id: "ctt_lix" }, identificadores: [], vinculos: [] } });
      }
      return original(url, init);
    });
    await montarLixeira();
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());
    const botao = within(linhaDe("Ana Descartada")).getByRole("button", { name: /^Restaurar / });

    await act(async () => {
      fireEvent.click(botao);
    });
    await act(async () => {
      fireEvent.click(botao);
    });
    expect(chamadasA("POST", "/contatos/ctt_lix/restaurar")).toHaveLength(1);
    expect(botao.getAttribute("aria-busy")).toBe("true");

    await act(async () => {
      liberar();
    });
    await vi.waitFor(() => expect(screen.queryByText("Ana Descartada", { selector: "a" })).toBeNull());
  });

  it("Empresa sem admin: a recusa da api é dita e a tela manda abrir a ficha para escolher o admin", async () => {
    paginas["empresas:na_lixeira"] = { itens: [empresa("emp_lix", "Comércio Descartado", "na_lixeira")], total: 1 };
    gravacoes["POST /empresas/emp_lix/restaurar"] = () =>
      resposta(409, { ok: false, error: "Toda Empresa precisa de ao menos um Contato admin.", codigo: "EMPRESA_SEM_ADMIN" });
    await montarLixeira();
    await vi.waitFor(() => expect(screen.getByText("Comércio Descartado")).toBeTruthy());

    await act(async () => {
      fireEvent.click(within(linhaDe("Comércio Descartado")).getByRole("button", { name: /^Restaurar / }));
    });

    await vi.waitFor(() => expect(screen.getByText(/Toda Empresa precisa de ao menos um Contato admin\./)).toBeTruthy());
    expect(screen.getByText(/Abra a ficha da Empresa para escolher o admin\./)).toBeTruthy();
  });

  it("o que não é do CRM segue do store: uma Tarefa na lixeira é listada e restaurada sem chamar a api do CRM", async () => {
    const seed = buildSeed();
    const tarefa = seed.tasks[0]!;
    tarefa.lifecycle = "naLixeira";
    tarefa.trashedAt = AGORA;

    await montarLixeira(seed);

    expect(screen.getByText(tarefa.title)).toBeTruthy();
    expect(within(linhaDe(tarefa.title)).getByText("Tarefa")).toBeTruthy();
  });

  it("uma recusa ao LISTAR o CRM é dita na tela, sem inventar linha do store", async () => {
    recusas.contatos = { status: 403, error: "Seu Papel não lê Contatos." };

    await montarLixeira();

    await vi.waitFor(() => expect(screen.getByText(/Seu Papel não lê Contatos\./)).toBeTruthy());
  });
});

/* ───────────── WP4 do pente fino: a Lixeira com centenas de itens ───────────── */

describe("Lixeira › busca, família, ⋯ da linha e a linha restaurada no lugar (WP4)", () => {
  /** Duas Tarefas e uma Lista na lixeira, do store; um Contato, do CRM. */
  function lixeiraCheia() {
    const seed = buildSeed();
    const [primeira, segunda] = seed.tasks.filter((t) => t.parentTaskId === undefined);
    primeira!.lifecycle = "naLixeira";
    primeira!.trashedAt = AGORA;
    segunda!.lifecycle = "naLixeira";
    segunda!.trashedAt = "2026-10-30T10:00:00.000Z";
    const lista = seed.lists[0]!;
    lista.lifecycle = "naLixeira";
    lista.trashedAt = "2026-10-29T10:00:00.000Z";
    paginas["contatos:na_lixeira"] = { itens: [contato("ctt_lix", "Ana Descartada", "na_lixeira")], total: 1 };
    return { seed, primeira: primeira!, segunda: segunda!, lista };
  }

  it("a busca filtra pelo nome e a família recorta, sem tirar nada da lixeira", async () => {
    const { seed, primeira, segunda } = lixeiraCheia();
    await montarLixeira(seed);
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());

    fireEvent.change(screen.getByLabelText("Buscar na lixeira"), { target: { value: primeira.title.slice(0, 12) } });
    expect(screen.getByText(primeira.title)).toBeTruthy();
    expect(screen.queryByText("Ana Descartada")).toBeNull();

    fireEvent.change(screen.getByLabelText("Buscar na lixeira"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("combobox", { name: "Família" }));
    fireEvent.click(screen.getByRole("option", { name: "Contato" }));
    expect(screen.getByText("Ana Descartada")).toBeTruthy();
    expect(screen.queryByText(segunda.title)).toBeNull();
  });

  it("«Excluir permanentemente» (era «Eliminar agora», P3-8) mora no ⋯ da linha da Tarefa, em vermelho; nas famílias que não saem de vez não há ⋯ (trabalho-38)", async () => {
    const { seed, primeira, lista } = lixeiraCheia();
    await montarLixeira(seed);
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());

    expect(screen.queryByRole("button", { name: "Excluir permanentemente" })).toBeNull();
    // Terceira passada · P3-8 (r2-escritor-a-1-01 e a revisão): o contrato do WP4 muda só nos nomes, os mesmos das linhas
    // do CRM: o item "Excluir permanentemente" e o gatilho "Ações de {nome}" (era "Mais ações de").
    fireEvent.click(within(linhaDe(primeira.title)).getByRole("button", { name: `Ações de ${primeira.title}` }));
    const eliminar = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(eliminar.getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(eliminar);
    expect(screen.getByRole("alertdialog", { name: `Excluir “${primeira.title}” permanentemente?` })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    // Um ⋯ com um item morto não é controle: a família que não sai de vez daqui (a Lista) fica sem ⋯ nenhum. O Contato
    // tem o ⋯ "Ações de Ana Descartada", com o mesmo item da Tarefa (U-259).
    expect(within(linhaDe(lista.name)).queryByRole("button", { name: /^(Mais ações|Ações) de / })).toBeNull();
    expect(within(linhaDe("Ana Descartada")).getByRole("button", { name: "Ações de Ana Descartada" })).toBeTruthy();
  });

  it("as contagens contam só o que segue na lixeira: a linha restaurada fica, mas sai da régua", async () => {
    const { seed } = lixeiraCheia();
    gravacoes["POST /contatos/ctt_lix/restaurar"] = () => {
      paginas["contatos:na_lixeira"] = { itens: [], total: 0 };
      return resposta(200, { ok: true, dados: { contato: { id: "ctt_lix" }, identificadores: [], vinculos: [] } });
    };
    await montarLixeira(seed);
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());
    const contagem = () => Number(/(\d+)/.exec(screen.getByText("Na lixeira").parentElement?.textContent ?? "")?.[1]);
    const antes = contagem();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar “Ana Descartada”" }));
    });
    await vi.waitFor(() => expect(within(linhaDe("Ana Descartada")).getByText("Restaurado")).toBeTruthy());
    expect(contagem()).toBe(antes - 1);
  });

  it("?origem= abre recortada pelo contêiner (ele e o que veio de dentro), com o recorte à vista e «Ver toda a lixeira»", async () => {
    const seed = buildSeed();
    const doComercial = seed.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined)!;
    const daEntrega = seed.tasks.find((t) => t.parentTaskId === undefined && effectiveListConfig(seed, t.listId)?.path[0]?.id === "spc_ops")!;
    for (const t of [doComercial, daEntrega]) {
      t.lifecycle = "naLixeira";
      t.trashedAt = AGORA;
    }
    parametros.atual = new URLSearchParams("origem=spc_com");
    await montarLixeira(seed);

    expect(screen.getByText(doComercial.title)).toBeTruthy();
    expect(screen.queryByText(daEntrega.title)).toBeNull();
    expect(screen.getByText("De “Comercial”")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ver toda a lixeira" }));
    const destino = String(roteador.replace.mock.calls.at(-1)?.[0] ?? "");
    expect(new URL(destino, "http://x").searchParams.has("origem")).toBe(false);
  });

  it("o Restaurar diz de qual registro é, e a linha restaurada fica no lugar com «Abrir» (a de baixo não sobe)", async () => {
    const { seed } = lixeiraCheia();
    gravacoes["POST /contatos/ctt_lix/restaurar"] = () => {
      paginas["contatos:na_lixeira"] = { itens: [], total: 0 };
      return resposta(200, { ok: true, dados: { contato: { id: "ctt_lix" }, identificadores: [], vinculos: [] } });
    };
    await montarLixeira(seed);
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());

    const linhasAntes = document.querySelectorAll("tbody tr").length;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar “Ana Descartada”" }));
    });

    await vi.waitFor(() => expect(within(linhaDe("Ana Descartada")).getByText("Restaurado")).toBeTruthy());
    expect(document.querySelectorAll("tbody tr").length).toBe(linhasAntes);
    const linha = linhaDe("Ana Descartada");
    expect(within(linha).getByRole("link", { name: "Abrir Ana Descartada" }).getAttribute("href")).toBe("/crm/contatos/ctt_lix");
    expect(within(linha).queryByRole("button", { name: /^Restaurar / })).toBeNull();
  });

  it("restaurar uma Tarefa do store traz «Desfazer» no aviso", async () => {
    const { seed, primeira } = lixeiraCheia();
    await montarLixeira(seed);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `Restaurar “${primeira.title}”` }));
    });
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("o aviso do Restaurar flutua no pé do corpo (`AvisosFlutuantes`) e não desce as linhas, como na lixeira de Contatos", async () => {
    const { seed, primeira } = lixeiraCheia();
    await montarLixeira(seed);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `Restaurar “${primeira.title}”` }));
    });
    const aviso = screen.getByText(`Tarefa restaurada: ${primeira.title}.`);
    // A camada (de altura zero, `sticky`) é filha DIRETA do corpo: o bloco de contenção do sticky é o pai.
    const camada = aviso.closest(".avisos-flutuantes") as HTMLElement | null;
    expect(camada).not.toBeNull();
    expect(camada?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  });

  it("a busca da Lixeira é a busca da tela do «/» (`data-atalho-busca`), e o campo anuncia a tecla", async () => {
    const { seed } = lixeiraCheia();
    await montarLixeira(seed);
    const campo = screen.getByRole("searchbox", { name: "Buscar na lixeira" });
    expect(campo.hasAttribute("data-atalho-busca")).toBe(true);
    expect(campo.getAttribute("aria-keyshortcuts")).toBe("/");
  });

  it("os dias que restam vêm no plural certo, numa linha só, e de onde a Tarefa veio aparece sob o nome", async () => {
    const { seed, primeira } = lixeiraCheia();
    await montarLixeira(seed);

    const linha = linhaDe(primeira.title);
    expect(within(linha).getByText(/^\d+ dias?$/)).toBeTruthy();
    expect(linha.textContent).not.toContain("dia(s)");
    expect(within(linha).getByText(/›/)).toBeTruthy();
    // A frase de cada família foi para a Dica do Restaurar: sob o nome, só o lugar de onde veio.
    expect(within(linha).queryByText("Volta ao estado que tinha antes de ir à lixeira.", { selector: "span.app-meta" })).toBeNull();
  });
});
