// @vitest-environment jsdom
/**
 * 07-06 Task 3 — a ficha nova de Contato lê o `ContatoDetalhado` da api,
 * edita por `PATCH`, mostra a recusa D-09 com os links de `bloqueios` e deixa
 * o Contato `ativo` na tela, esconde a edição quando ele está na lixeira, e não
 * mostra nada do que a 007 não guarda (D-02). Nenhuma rede: `fetch` roteado por
 * URL, sessão falsa, `StoreProvider` de verdade com o seed.
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig, useSWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { mesclarContatoNoEspaco } from "@n1/dominio/operations";
import { podeNoCrm } from "@n1/dominio/crm/permissoes";
import type { ConsentimentoDoContato } from "@n1/dominio/crm/consentimentos";
import { fraseDeContatoBloqueado, validarContato, type ContatoDetalhado, type ContatoResumo } from "@n1/dominio/crm/contatos";
import type { NotaDoContato } from "@n1/dominio/crm/notas";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { invalidarCrm } from "@/dados/crm/cliente-crm";
import { useContato } from "@/dados/crm/contatos";
import { FRASE_DO_CONTATO_QUE_ABSORVEU } from "./conferencia-de-exclusao";
import { FichaDeContato, NADA_PARA_SALVAR_NO_CONTATO } from "./ficha-de-contato";

const { obterSessao, trocarRota, revalidador, navegacao, papel } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  trocarRota: vi.fn(),
  // O `mutate` do SWRConfig do teste: o global não alcança o cache isolado, este sim.
  revalidador: { revalidar: undefined as undefined | ((prefixo: string) => Promise<unknown>) },
  // A query da URL da ficha (o `?mesclado=` de quem chegou pelo endereço de um absorvido).
  navegacao: { busca: "" },
  // P3-8 (U-235 b): a frase de um Papel que edita Contato mas não Empresa. Nenhum Papel de hoje é assim (a matriz trata os
  // dois igual), então o teste a injeta só onde a pede; no resto do arquivo, a resposta é a de `podeNoCrm`.
  papel: { semEditarEmpresa: undefined as string | undefined },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("@/dados/crm/sessao", async (original) => {
  const real = await original<typeof import("@/dados/crm/sessao")>();
  return {
    ...real,
    // O hook de verdade roda sempre (a mesma ordem de hooks); só a resposta de "editar Empresa" pode ser trocada.
    usePodeNoCrm: (...argumentos: Parameters<typeof real.usePodeNoCrm>) => {
      const resposta = real.usePodeNoCrm(...argumentos);
      const [acao, recurso] = argumentos;
      return acao === "editar" && recurso === "empresa" && papel.semEditarEmpresa !== undefined ? papel.semEditarEmpresa : resposta;
    },
  };
});

// `invalidarCrm` é espiado: o `mutate` global do SWR não alcança o cache isolado do `SWRConfig` do teste.
// Aqui se prova que a gravação a invalida; quem a faz valer no cache do teste é `RegistrarRevalidacao`, que
// repassa o prefixo ao `mutate` do próprio `SWRConfig` (é assim que a nota nova, depois do POST, aparece na lista).
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async (prefixo: string) => revalidador.revalidar?.(prefixo)) };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/contatos/c1",
  useRouter: () => ({ replace: trocarRota, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navegacao.busca),
}));

function detalhado(sobre: Partial<ContatoDetalhado["contato"]> = {}): ContatoDetalhado {
  return {
    contato: {
      id: "c1",
      nome: "Ana",
      sobrenome: "Souza",
      dataNascimento: null,
      idioma: "pt-BR",
      fusoHorario: null,
      fotoUrl: null,
      descricao: null,
      enderecos: [],
      camposAdicionais: {},
      origem: null,
      qualificacao: null,
      modoCriacao: "manual",
      estado: "ativo",
      mescladoEmId: null,
      mescladoEm: null,
      proprietarioId: "mem_julia",
      criadoPor: "mem_julia",
      criadoEm: "2026-10-01T10:00:00.000Z",
      atualizadoEm: "2026-10-01T10:00:00.000Z",
      ...sobre,
    },
    identificadores: [
      { id: "i1", contatoId: "c1", tipo: "email", valor: "ana@x.com", valorExibido: null, rotuloCanal: null, verificado: false, principal: true, criadoEm: "2026-10-01T10:00:00.000Z" },
      { id: "i2", contatoId: "c1", tipo: "email", valor: "ana2@x.com", valorExibido: null, rotuloCanal: null, verificado: true, principal: false, criadoEm: "2026-10-01T10:00:01.000Z" },
      { id: "i3", contatoId: "c1", tipo: "telefone", valor: "+5511987654321", valorExibido: "(11) 98765-4321", rotuloCanal: null, verificado: false, principal: true, criadoEm: "2026-10-01T10:00:02.000Z" },
    ],
    vinculos: [
      { id: "v1", empresaId: "e1", empresaNome: "Alfa", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null },
      { id: "v2", empresaId: "e2", empresaNome: "Beta", cargo: null, admin: false, inicio: "2024-01-01", fim: "2024-12-31" },
    ],
  };
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.mocked(invalidarCrm).mockClear();
  trocarRota.mockClear();
  navegacao.busca = "";
  papel.semEditarEmpresa = undefined;
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

/** A página de verdade: `useContato` lê a ficha e `FichaDeContato` a desenha, então uma gravação revalida. */
function Pagina() {
  const { data } = useContato("c1");
  return data ? <FichaDeContato contatoId="c1" detalhado={data} /> : null;
}

function RegistrarRevalidacao() {
  const { mutate } = useSWRConfig();
  useEffect(() => {
    revalidador.revalidar = (prefixo) => mutate((chave) => typeof chave === "string" && chave.startsWith(prefixo));
    return () => {
      revalidador.revalidar = undefined;
    };
  }, [mutate]);
  return null;
}

function montar(memberId = "mem_julia", estado: DataState = buildSeed()) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        <RegistrarRevalidacao />
        <Pagina />
      </StoreProvider>
    </SWRConfig>,
  );
}

interface Servidor {
  detalhado: ContatoDetalhado;
  notas: NotaDoContato[];
  consentimentos: ConsentimentoDoContato[];
  /** Resposta fixa do POST de notas (uma recusa); ausente: a nota é gravada. */
  postDeNotas?: Response;
  postDeConsentimentos?: Response;
  /** O que a busca do seletor (`GET /contatos?q=…`) devolve. */
  contatosDaBusca: ContatoResumo[];
  /** Resposta fixa de `POST /contatos/c1/mesclar` ou de `.../transferir` (uma recusa); ausente: o gesto vale. */
  postDeMesclagem?: Response;
  postDeTransferencia?: Response;
}

/** A api falsa do Contato `c1`: ficha, notas e consentimentos com estado, e Negócios vazios. O POST grava e o GET seguinte devolve. */
function servir(sobre: Partial<Servidor> = {}): Servidor {
  const servidor: Servidor = { detalhado: detalhado(), notas: [], consentimentos: [], contatosDaBusca: [], ...sobre };
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    const caminho = url.replace("http://api", "");
    if (caminho === "/contatos/c1/notas") {
      if (init.method === "POST") {
        if (servidor.postDeNotas) return servidor.postDeNotas;
        const { conteudo } = JSON.parse(init.body as string) as { conteudo: string };
        const nota: NotaDoContato = { id: `n${servidor.notas.length + 1}`, contatoId: "c1", conteudo, autorId: "mem_julia", criadoEm: "2026-11-01T12:00:00.000Z" };
        servidor.notas = [nota, ...servidor.notas];
        return resposta(201, { ok: true, dados: nota });
      }
      return resposta(200, { ok: true, itens: servidor.notas, total: servidor.notas.length });
    }
    if (caminho === "/contatos/c1/consentimentos") {
      if (init.method === "POST") {
        if (servidor.postDeConsentimentos) return servidor.postDeConsentimentos;
        const entrada = JSON.parse(init.body as string) as Omit<ConsentimentoDoContato, "id" | "contatoId" | "em" | "evidenciaMensagemId" | "registradoPor" | "registradoEm">;
        const registro: ConsentimentoDoContato = {
          ...entrada,
          id: `k${servidor.consentimentos.length + 1}`,
          contatoId: "c1",
          em: "2026-11-01T12:00:00.000Z",
          evidenciaMensagemId: null,
          registradoPor: "mem_julia",
          registradoEm: "2026-11-01T12:00:00.000Z",
        };
        servidor.consentimentos = [registro, ...servidor.consentimentos];
        return resposta(201, { ok: true, dados: registro });
      }
      return resposta(200, { ok: true, itens: servidor.consentimentos, total: servidor.consentimentos.length });
    }
    if (caminho.startsWith("/negocios")) return resposta(200, { ok: true, itens: [], total: 0 });
    if (caminho.startsWith("/contatos?")) return resposta(200, { ok: true, itens: servidor.contatosDaBusca, total: servidor.contatosDaBusca.length });
    if (caminho === "/contatos/c1/mesclar" && init.method === "POST") {
      if (servidor.postDeMesclagem) return servidor.postDeMesclagem;
      // O sobrevivente recebe o Identificador do absorvido: a leitura seguinte já o traz.
      const absorvido = (JSON.parse(init.body as string) as { absorvidoId: string }).absorvidoId;
      servidor.detalhado = {
        ...servidor.detalhado,
        identificadores: [
          ...servidor.detalhado.identificadores,
          { id: "i9", contatoId: "c1", tipo: "email", valor: `${absorvido}@x.com`, valorExibido: null, rotuloCanal: null, verificado: false, principal: false, criadoEm: "2026-10-02T10:00:00.000Z" },
        ],
      };
      return resposta(200, { ok: true, dados: servidor.detalhado });
    }
    if (caminho.startsWith("/contatos/c1/identificadores/") && caminho.endsWith("/transferir") && init.method === "POST") {
      if (servidor.postDeTransferencia) return servidor.postDeTransferencia;
      const identificadorId = caminho.split("/")[4];
      servidor.detalhado = { ...servidor.detalhado, identificadores: servidor.detalhado.identificadores.filter((i) => i.id !== identificadorId) };
      return resposta(200, { ok: true, dados: servidor.detalhado });
    }
    return resposta(200, { ok: true, dados: servidor.detalhado });
  });
  return servidor;
}

function chamadas(): string[] {
  return (fetchMock.mock.calls as Array<[string, RequestInit]>).map(([url, init]) => `${init.method} ${url.replace("http://api", "")}`);
}

/** A descrição de um diálogo: o texto que o `aria-describedby` dele aponta (o leitor de tela a ouve com o título). */
function descricaoDo(dialogo: HTMLElement): string | undefined {
  return document.getElementById(dialogo.getAttribute("aria-describedby") ?? "")?.textContent ?? undefined;
}

/** O ⋯ do cabeçalho (WP5): o ciclo de vida e o Mesclar moram nele, "Ações de {nome}". */
async function abrirAcoesDoContato(nome = "Ana Souza"): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: `Ações de ${nome}` }));
}

/** O ⋯ da linha de um Identificador (WP5): Tornar principal, Marcar como verificado, Transferir… e Remover. */
async function abrirAcoesDoIdentificador(valor: string): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: `Ações de ${valor}` }));
}

describe("FichaDeContato — leitura", () => {
  it("(a) mostra nome, Proprietário, Identificadores com rótulo e selo, e Empresas vinculadas", async () => {
    servir();
    const { container } = montar();

    await vi.waitFor(() => expect(container.textContent).toContain("ana@x.com"));
    expect(container.textContent).toContain("Ana Souza");
    expect(container.textContent).toContain("Proprietário: Júlia Prado");
    // "E-mail" também é coluna do quadro de Consentimentos: aqui só contam as linhas de Identificador.
    expect(screen.getAllByText("E-mail").filter((rotulo) => rotulo.closest("li") !== null).length).toBe(2);
    expect(screen.getByText("Telefone")).toBeTruthy();
    expect(screen.getByText("(11) 98765-4321")).toBeTruthy();
    expect(screen.getAllByText("principal").length).toBe(2);
    expect(screen.getByText("verificado")).toBeTruthy();

    const alfa = screen.getByRole("link", { name: "Alfa" });
    expect(alfa.getAttribute("href")).toBe("/crm/empresas/e1");
    expect(screen.getByText("Diretora")).toBeTruthy();
    expect(screen.getByText("admin")).toBeTruthy();
    expect(container.textContent).toMatch(/desde .*2025/);
    expect(container.textContent).toMatch(/encerrado em .*2024/);
  });

  it("(e) não mostra Tags, Comentários, Anexos, Conversas nem Temperatura (Notas, Consentimentos e Mesclar agora existem)", async () => {
    servir();
    const { container } = montar();
    await screen.findByText("ana@x.com");
    for (const proibido of ["Tags", "Comentários", "Anexos", "Conversas", "Temperatura"]) {
      expect(container.textContent).not.toContain(proibido);
    }
  });
});

describe("FichaDeContato — Identificadores e ciclo de vida", () => {
  it("(b) Tornar principal manda PATCH com principal: true e invalida a ficha para revalidar", async () => {
    const depois = detalhado();
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (init.method === "PATCH") return resposta(200, { ok: true, dados: depois });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    // WP5: as ações da linha moram no ⋯ dela.
    await abrirAcoesDoIdentificador("ana2@x.com");
    fireEvent.click(screen.getByRole("menuitem", { name: "Tornar principal" }));

    await waitFor(() => expect(chamadas()).toContain("PATCH /contatos/c1/identificadores/i2"));
    const patch = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([, init]) => init.method === "PATCH");
    expect(patch?.[1].body).toBe(JSON.stringify({ principal: true }));
    await waitFor(() => expect(invalidarCrm).toHaveBeenCalledWith("/contatos"));
  });

  it("(b) WP5: cada Identificador tem UM ⋯ com as ações, e Remover vem no fim, separado e em vermelho", async () => {
    servir();
    montar();
    await abrirAcoesDoIdentificador("ana2@x.com");
    const menu = screen.getByRole("menu", { name: "Ações de ana2@x.com" });
    const itens = within(menu).getAllByRole("menuitem");
    // ana2 já é verificado: não oferece "Marcar como verificado".
    expect(itens.map((item) => item.textContent)).toEqual(["Tornar principal", "Transferir…", "Remover"]);
    expect(itens[2]?.getAttribute("data-destrutivo")).toBe("true");
    expect(within(menu).getByRole("separator")).toBeTruthy();
    // Nenhum botão solto de ação na linha.
    expect(screen.queryByRole("button", { name: "Remover" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Transferir" })).toBeNull();
  });

  it("(b) escritor-C-05 (S1): Remover pede confirmação; cancelar não apaga, confirmar manda o DELETE", async () => {
    servir();
    montar();
    await abrirAcoesDoIdentificador("ana2@x.com");
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Remover ana2@x.com?")).toBeTruthy();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(chamadas().some((chamada) => chamada.startsWith("DELETE"))).toBe(false);

    await abrirAcoesDoIdentificador("ana2@x.com");
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remover Identificador" }));
    await waitFor(() => expect(chamadas()).toContain("DELETE /contatos/c1/identificadores/i2"));
    // O aviso flutua sobre o corpo (escritor-C-16): não empurra a linha seguinte para baixo do ponteiro.
    const aviso = await screen.findByText("ana2@x.com removido.");
    expect(aviso.closest(".avisos-flutuantes")).not.toBeNull();
  });

  it("(c) Excluir → confirmar → 409 CONTATO_BLOQUEADO (corrida): a recusa fica DENTRO do diálogo, com o link da Empresa", async () => {
    const frase = "Este Contato não pode ir para a lixeira: é o único admin da Empresa Alfa. Antes, nomeie outro admin.";
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (init.method === "DELETE") {
        return resposta(409, {
          ok: false,
          error: frase,
          codigo: "CONTATO_BLOQUEADO",
          bloqueios: { empresas: [{ id: "e1", nome: "Alfa" }] },
        });
      }
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    // A conferência não achou impedimento (a leitura da Empresa veio sem admins): o botão liga.
    await waitFor(() => expect(confirmar.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(confirmar);

    // A frase também é o motivo do confirmar (no nó escondido dele): a caixa da recusa é o `alert` do diálogo.
    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText(frase)).toBeTruthy();
    expect(within(caixa).getByRole("link", { name: "Alfa" }).getAttribute("href")).toBe("/crm/empresas/e1");
    // O diálogo continua aberto, onde a pessoa decidiu, e repetir não adianta: o confirmar trava com a frase.
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }).getAttribute("title")).toBe(frase);
    expect(screen.queryByText("na lixeira")).toBeNull();
    expect(chamadas()).toContain("DELETE /contatos/c1");
    // Terceira passada · P3-8 (U-235 a): travado, a descrição não promete mais a Lixeira que a caixa logo abaixo nega.
    expect(descricaoDo(dialogo)).toBe("Não dá para enviar Ana Souza para a Lixeira.");
  });

  it("(c) escritor-C-13: a conferência acha o único admin ANTES do clique, mostra a frase e o link, e não manda o DELETE", async () => {
    const empresaAlfa = {
      empresa: { id: "e1", nomeFantasia: "Alfa", razaoSocial: null, estado: "ativo" },
      identificadores: [],
      vinculos: [{ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", contatoEstado: "ativo", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null }],
      matriz: null,
      filiais: [],
    };
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith("/empresas/e1")) return resposta(200, { ok: true, dados: empresaAlfa });
      if (url.includes("/negocios?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    const frase = fraseDeContatoBloqueado({ empresas: [{ id: "e1", nome: "Alfa" }] });
    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText(frase)).toBeTruthy();
    expect(within(caixa).getByRole("link", { name: "Alfa" }).getAttribute("href")).toBe("/crm/empresas/e1");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    expect(confirmar.getAttribute("title")).toBe(frase);
    fireEvent.click(confirmar);
    expect(chamadas().some((chamada) => chamada.startsWith("DELETE"))).toBe(false);

    // Terceira passada · P3-8 (U-235 a): a descrição diz que não dá, em vez de "Ana Souza vai para a Lixeira. Dá para restaurar depois".
    expect(descricaoDo(dialogo)).toBe("Não dá para enviar Ana Souza para a Lixeira.");
    expect(descricaoDo(dialogo)).not.toContain("vai para a Lixeira");
    // U-235 (b): a saída mora na caixa da recusa: "Trocar o admin de Alfa" fecha a exclusão e abre o diálogo da ficha da
    // Empresa aqui mesmo, sem sair do Contato.
    fireEvent.click(within(caixa).getByRole("button", { name: "Trocar o admin de Alfa" }));
    // Enquanto a Empresa chega, o diálogo de espera tem o mesmo título; depois, o diálogo da ficha da Empresa.
    expect((await screen.findByRole("dialog", { name: "Trocar o admin de Alfa" })).textContent).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const busca = await screen.findByLabelText("Buscar novo admin");
    const troca = busca.closest<HTMLElement>('[role="dialog"]') as HTMLElement;
    expect(troca).toBe(screen.getByRole("dialog", { name: "Trocar o admin de Alfa" }));
    expect(within(troca).getByRole("button", { name: "Trocar admin" }).getAttribute("aria-disabled")).toBe("true");
    // Cancelar fecha a troca, e a ficha continua onde estava.
    fireEvent.click(within(troca).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Trocar o admin de Alfa" })).toBeNull());
    expect(chamadas().some((chamada) => chamada.startsWith("POST /empresas/e1/trocar-admin"))).toBe(false);
  });

  it("(c) P3-8 (U-235 b): com o Papel que não edita Empresa, o «Trocar o admin de Alfa» da recusa fica desligado com a frase", async () => {
    const semEmpresa = "Seu Papel não edita Empresas.";
    papel.semEditarEmpresa = semEmpresa;
    const empresaAlfa = {
      empresa: { id: "e1", nomeFantasia: "Alfa", razaoSocial: null, estado: "ativo" },
      identificadores: [],
      vinculos: [{ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", contatoEstado: "ativo", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null }],
      matriz: null,
      filiais: [],
    };
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith("/empresas/e1")) return resposta(200, { ok: true, dados: empresaAlfa });
      if (url.includes("/negocios?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const caixa = await within(await screen.findByRole("alertdialog")).findByRole("alert");
    const trocar = within(caixa).getByRole("button", { name: "Trocar o admin de Alfa" });
    expect(trocar.getAttribute("aria-disabled")).toBe("true");
    expect(trocar.getAttribute("title")).toBe(semEmpresa);
    fireEvent.click(trocar);
    // O clique é engolido: a exclusão continua aberta e a troca não abre.
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Trocar o admin de Alfa" })).toBeNull();
  });

  it("(c) P3-8 (revisão do U-235 b): com a Empresa arquivada, a troca não desenha o formulário; diz o estado, leva à ficha dela e o confirmar fica desligado com a frase", async () => {
    // A arquivada também bloqueia (a conferência e a api só deixam de fora a da lixeira), mas a api não troca o admin
    // dela (EMPRESA_INATIVA, "Restaure a Empresa antes de editar."): preencher e só então ser recusado era o caminho de antes.
    const empresaAlfa = {
      empresa: { id: "e1", nomeFantasia: "Alfa", razaoSocial: null, estado: "arquivado" },
      identificadores: [],
      vinculos: [{ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", contatoEstado: "ativo", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null }],
      matriz: null,
      filiais: [],
    };
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith("/empresas/e1")) return resposta(200, { ok: true, dados: empresaAlfa });
      if (url.includes("/negocios?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const caixa = await within(await screen.findByRole("alertdialog")).findByRole("alert");
    expect(within(caixa).getByText(fraseDeContatoBloqueado({ empresas: [{ id: "e1", nome: "Alfa" }] }))).toBeTruthy();
    fireEvent.click(within(caixa).getByRole("button", { name: "Trocar o admin de Alfa" }));

    // A espera dá lugar ao diálogo da Empresa arquivada (outro diálogo, com o foco de novo dentro dele): procurado a
    // cada volta, porque o de espera sai da página.
    const frase = "Restaure a Empresa antes de trocar o admin.";
    const troca = () => screen.getByRole("dialog", { name: "Trocar o admin de Alfa" });
    await waitFor(() => expect(descricaoDo(troca())).toBe(`Alfa está arquivada. ${frase}`));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // Nenhum formulário para preencher e depois ser recusado: nem a busca do novo admin, nem o cargo.
    expect(within(troca()).queryByLabelText("Buscar novo admin")).toBeNull();
    expect(within(troca()).queryByLabelText("Cargo do novo admin")).toBeNull();
    const confirmar = within(troca()).getByRole("button", { name: "Trocar admin" });
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    expect(confirmar.getAttribute("title")).toBe(frase);
    // O caminho: a ficha da Empresa, onde ela se restaura. É nele que o foco entra (a espera o deixava no Cancelar).
    const caminho = within(troca()).getByRole("link", { name: "Abrir a ficha de Alfa" });
    expect(caminho.getAttribute("href")).toBe("/crm/empresas/e1");
    await waitFor(() => expect(document.activeElement).toBe(caminho));
    fireEvent.click(confirmar);
    expect(chamadas().some((chamada) => chamada.startsWith("POST /empresas/e1/trocar-admin"))).toBe(false);
    // Cancelar fecha, e a ficha continua onde estava.
    fireEvent.click(within(troca()).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Trocar o admin de Alfa" })).toBeNull());
  });

  it("(c) P3-8 (revisão do U-235 b): a Empresa que foi para a lixeira depois da recusa da api também não abre o formulário, e a frase diz onde ela está", async () => {
    const recusa = "Este Contato não pode ir para a lixeira: é o único admin da Empresa Alfa. Antes, nomeie outro admin.";
    const empresaAlfa = {
      empresa: { id: "e1", nomeFantasia: "Alfa", razaoSocial: null, estado: "na_lixeira" },
      identificadores: [],
      vinculos: [{ id: "v1", contatoId: "c1", contatoNome: "Ana Souza", contatoEstado: "ativo", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null }],
      matriz: null,
      filiais: [],
    };
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (init.method === "DELETE") {
        return resposta(409, { ok: false, error: recusa, codigo: "CONTATO_BLOQUEADO", bloqueios: { empresas: [{ id: "e1", nome: "Alfa" }] } });
      }
      if (url.endsWith("/empresas/e1")) return resposta(200, { ok: true, dados: empresaAlfa });
      if (url.includes("/negocios?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    // A conferência não conta a Empresa da lixeira (como a api): o confirmar liga, e a recusa vem da api (a corrida).
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    await waitFor(() => expect(confirmar.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(confirmar);
    const caixa = await within(dialogo).findByRole("alert");
    fireEvent.click(within(caixa).getByRole("button", { name: "Trocar o admin de Alfa" }));

    const troca = () => screen.getByRole("dialog", { name: "Trocar o admin de Alfa" });
    await waitFor(() => expect(descricaoDo(troca())).toBe("Alfa está na lixeira. Restaure a Empresa antes de trocar o admin."));
    expect(within(troca()).queryByLabelText("Buscar novo admin")).toBeNull();
    expect(within(troca()).getByRole("button", { name: "Trocar admin" }).getAttribute("title")).toBe("Restaure a Empresa antes de trocar o admin.");
    expect(within(troca()).getByRole("link", { name: "Abrir a ficha de Alfa" }).getAttribute("href")).toBe("/crm/empresas/e1");
  });

  it("(c) P3-8 (U-235 b): o vínculo que não é de admin deste Contato não ganha saída (só a Empresa do bloqueio em que ele é o admin)", async () => {
    const frase = "Este Contato não pode ir para a lixeira: é o único admin da Empresa Beta. Antes, nomeie outro admin.";
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (init.method === "DELETE") {
        return resposta(409, { ok: false, error: frase, codigo: "CONTATO_BLOQUEADO", bloqueios: { empresas: [{ id: "e2", nome: "Beta" }] } });
      }
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();
    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    const confirmar = within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" });
    await waitFor(() => expect(confirmar.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(confirmar);
    const caixa = await within(dialogo).findByRole("alert");
    // Na ficha, o vínculo com a Beta está encerrado: a recusa mostra o link, mas não oferece trocar o admin daqui.
    expect(within(caixa).getByRole("link", { name: "Beta" })).toBeTruthy();
    expect(within(caixa).queryByRole("button", { name: /^Trocar o admin/ })).toBeNull();
  });

  it("(d) Contato na lixeira mostra Restaurar à vista e Excluir permanentemente no ⋯, e esconde Editar", async () => {
    fetchMock.mockResolvedValue(resposta(200, { ok: true, dados: detalhado({ estado: "na_lixeira" }) }));
    montar();

    await screen.findByText("ana@x.com");
    expect(screen.getByText("na lixeira")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    // Somente leitura: a linha do Identificador não tem ⋯.
    expect(screen.queryByRole("button", { name: "Ações de ana2@x.com" })).toBeNull();

    await abrirAcoesDoContato();
    const excluir = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(excluir.getAttribute("data-destrutivo")).toBe("true");
    expect(screen.queryByRole("menuitem", { name: "Arquivar" })).toBeNull();
  });

  it("(d) escritor-C-14: excluir de vez diz o que se apaga do Contato; sem mesclagem, nenhuma nota sobre ela (P3-8, U-235 c)", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("/negocios?") || url.includes("/conversas?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado({ estado: "na_lixeira" }) });
    });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.textContent).toContain("Ana Souza, os Identificadores, os Endereços e os vínculos com Empresas serão apagados de vez.");
    // A nota genérica ("Um Contato que absorveu outros numa mesclagem também…") saiu: ela aparecia para todo Contato,
    // e o "também" não se referia a nada. Quem não absorveu ninguém não ouve falar de mesclagem.
    await waitFor(() => expect(within(dialogo).getByRole("button", { name: "Excluir permanentemente" }).getAttribute("aria-disabled")).not.toBe("true"));
    expect(dialogo.textContent).not.toMatch(/mesclagem|absorveu/);
  });

  it("(d) P3-8 (U-235 c e d): o Contato que absorveu outro numa mesclagem tem o «Excluir permanentemente» desligado com a frase, antes do clique", async () => {
    // A mesclagem pelo próprio domínio: o Registro do sobrevivente é o que a tela lê (se o domínio trocar a frase, cai aqui).
    const estado = buildSeed();
    const mesclagem = mesclarContatoNoEspaco(estado, "mem_julia", { sobrevivente: { id: "c1", nome: "Ana Souza" }, absorvido: { id: "c9", nome: "Bruno Dias" } });
    expect(mesclagem.ok).toBe(true);
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("/negocios?") || url.includes("/conversas?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado({ estado: "na_lixeira" }) });
    });
    montar("mem_julia", estado);

    await abrirAcoesDoContato();
    const excluir = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(excluir.getAttribute("aria-disabled")).toBe("true");
    expect(excluir.getAttribute("title")).toBe(FRASE_DO_CONTATO_QUE_ABSORVEU);
    fireEvent.click(excluir);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // O Restaurar não muda: o sobrevivente pode sair da Lixeira.
    expect(screen.getByRole("button", { name: "Restaurar" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("(f) um Convidado vê as ações desligadas com a frase do Papel", async () => {
    fetchMock.mockResolvedValue(resposta(200, { ok: true, dados: detalhado() }));
    montar("mem_beatriz");

    await abrirAcoesDoContato();
    const excluir = screen.getByRole("menuitem", { name: "Excluir" });
    expect(excluir.getAttribute("aria-disabled")).toBe("true");
    expect(excluir.getAttribute("title")).toBe(podeNoCrm("convidado", "ativo", "enviar_para_lixeira", "contato"));
    fireEvent.click(excluir);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("FichaDeContato — pente fino (WP5)", () => {
  it("escritor-C-22: o Proprietário aparece uma vez (no cabeçalho), não de novo em Dados", async () => {
    servir();
    const { container } = montar();
    await screen.findByText("ana@x.com");
    expect(container.textContent).toContain("Proprietário: Júlia Prado");
    expect(screen.getAllByText(/^Proprietário/).length).toBe(1);
  });

  it("crm-42: Endereços sem mudança não tem botão Salvar; com mudança, Salvar e Descartar", async () => {
    servir();
    montar();
    await screen.findByText("ana@x.com");
    expect(screen.queryByRole("button", { name: "Salvar endereços" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar campos adicionais" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Adicionar endereço" }));
    expect(screen.getByRole("button", { name: "Salvar endereços" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.queryByRole("button", { name: "Salvar endereços" })).toBeNull();
  });

  it("escritor-C-06: quem chega pelo endereço do absorvido (?mesclado=) vê quem foi mesclado aqui", async () => {
    navegacao.busca = "mesclado=c9";
    const absorvido = detalhado({ id: "c9", nome: "Bruno", sobrenome: "Dias", estado: "mesclado", mescladoEmId: "c1", mescladoEm: "2026-11-20T15:00:00.000Z" });
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith("/contatos/c9")) return resposta(200, { ok: true, dados: { ...absorvido, identificadores: [], vinculos: [] } });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();
    expect(await screen.findByText(/^Bruno Dias foi mesclado em Ana Souza em .*\. O endereço antigo leva para cá\.$/)).toBeTruthy();
  });

  it("escritor-C-07: Vincular a uma Empresa escolhe a Empresa e manda POST /empresas/:id/contatos com o Contato", async () => {
    const empresas = [{ id: "e5", nomeDeExibicao: "Gama Ltda", estado: "ativo", proprietarioId: "mem_julia", dominioPrincipal: "gama.com", documentoPrincipal: null, matriz: null, atualizadoEm: "2026-10-01T10:00:00.000Z" }];
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (url.includes("/empresas?")) return resposta(200, { ok: true, itens: empresas, total: 1 });
      if (url.endsWith("/empresas/e5/contatos") && init.method === "POST") return resposta(201, { ok: true, dados: {} });
      if (url.includes("/negocios?")) return resposta(200, { ok: true, itens: [], total: 0 });
      return resposta(200, { ok: true, dados: detalhado() });
    });
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Vincular a uma Empresa" }));
    const dialogo = await screen.findByRole("dialog", { name: "Vincular a uma Empresa" });
    expect(within(dialogo).getByRole("button", { name: "Vincular" }).getAttribute("title")).toBe("Escolha a Empresa.");
    await buscarEscolher(dialogo, "Empresa", "gam", "Gama Ltda");
    // O escolhido mostra o desempate (escritor-C-21) e o foco vai ao Trocar.
    expect(within(dialogo).getByText("gama.com")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Trocar");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Vincular" }));

    await waitFor(() => expect(chamadas()).toContain("POST /empresas/e5/contatos"));
    const post = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([url]) => url.endsWith("/empresas/e5/contatos"));
    expect(JSON.parse(post?.[1].body as string)).toEqual({ contatoId: "c1", admin: false });
    expect(await screen.findByText("Ana Souza vinculado a Gama Ltda.")).toBeTruthy();
  });
});

describe("FichaDeContato — edição e Identificadores novos", () => {
  it("(g) Editar abre o formulário sem os Identificadores e Salvar alterações manda PATCH com o Proprietário", async () => {
    fetchMock.mockImplementation(async () => resposta(200, { ok: true, dados: detalhado() }));
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    expect(screen.getByRole("dialog", { name: "Editar Contato" })).toBeTruthy();
    expect(screen.queryByLabelText("E-mail")).toBeNull();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana Maria" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    await waitFor(() => expect(chamadas()).toContain("PATCH /contatos/c1"));
    const patch = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([, init]) => init.method === "PATCH");
    const corpo = JSON.parse(patch?.[1].body as string) as { nome: string; proprietarioId: string };
    expect(corpo.nome).toBe("Ana Maria");
    expect(corpo.proprietarioId).toBe("mem_julia");
  });

  it("(h) crm-43: o formulário do Identificador abre com o foco no valor, Adicionar desligado sem valor, e Cancelar devolve o foco", async () => {
    fetchMock.mockImplementation(async () => resposta(200, { ok: true, dados: detalhado() }));
    montar();

    const abrir = await screen.findByRole("button", { name: "Adicionar Identificador" });
    fireEvent.click(abrir);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Valor do Identificador")));
    const adicionar = screen.getByRole("button", { name: "Adicionar" });
    expect(adicionar.getAttribute("aria-disabled")).toBe("true");
    expect(adicionar.getAttribute("title")).toBe("Digite o valor do Identificador.");
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Valor do Identificador")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar Identificador" }));
  });

  it("(h) Adicionar Identificador valida no domínio e só então manda POST /identificadores", async () => {
    fetchMock.mockImplementation(async () => resposta(200, { ok: true, dados: detalhado() }));
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Adicionar Identificador" }));
    fireEvent.change(screen.getByLabelText("Valor do Identificador"), { target: { value: "isto-nao-e-email" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(chamadas().some((c) => c.startsWith("POST"))).toBe(false);

    fireEvent.change(screen.getByLabelText("Valor do Identificador"), { target: { value: "ana3@x.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));
    await waitFor(() => expect(chamadas()).toContain("POST /contatos/c1/identificadores"));
    const post = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([, init]) => init.method === "POST");
    expect(post?.[1].body).toBe(JSON.stringify({ tipo: "email", valor: "ana3@x.com" }));
  });
});

const NOTA_ANTIGA: NotaDoContato = { id: "n1", contatoId: "c1", conteudo: "Pediu retorno na segunda.", autorId: "mem_beatriz", criadoEm: "2026-10-01T10:00:00.000Z" };
const NOTA_NOVA: NotaDoContato = { id: "n2", contatoId: "c1", conteudo: "Fechou o contrato.", autorId: "mem_julia", criadoEm: "2026-10-20T10:00:00.000Z" };

function registro(sobre: Partial<ConsentimentoDoContato>): ConsentimentoDoContato {
  return {
    id: "k1",
    contatoId: "c1",
    finalidadeId: "cat_fin_mkt",
    tipoDeCanal: "whatsapp",
    decisao: "concedido",
    em: "2026-10-01T10:00:00.000Z",
    origem: "verbal",
    evidenciaMensagemId: null,
    registradoPor: "mem_julia",
    registradoEm: "2026-10-01T10:00:00.000Z",
    ...sobre,
  };
}

/** Abre o `Select` do rótulo e escolhe a opção pelo texto exato. */
function escolher(rotulo: string, opcao: string) {
  fireEvent.click(screen.getByRole("combobox", { name: rotulo }));
  fireEvent.click(screen.getByRole("option", { name: opcao }));
}

describe("FichaDeContato — Notas (14-06, 3.2.7)", () => {
  it("(l) mostra as notas da api, a mais recente primeiro, com o autor pelo nome do Membro e a data", async () => {
    servir({ notas: [NOTA_ANTIGA, NOTA_NOVA] });
    const { container } = montar();

    await screen.findByText("Fechou o contrato.");
    const texto = container.textContent ?? "";
    expect(texto.indexOf("Fechou o contrato.")).toBeLessThan(texto.indexOf("Pediu retorno na segunda."));
    expect(texto).toContain("Júlia Prado · ");
    expect(texto).toContain("Beatriz Sales · ");
    expect(texto).toMatch(/2026/);
  });

  it("(m) escrever e salvar manda POST /contatos/c1/notas e a nota aparece na lista", async () => {
    servir({ notas: [NOTA_ANTIGA] });
    montar();
    await screen.findByText("Pediu retorno na segunda.");

    fireEvent.change(screen.getByLabelText("Nova nota"), { target: { value: "  Ligar amanhã.  " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

    await waitFor(() => expect(chamadas()).toContain("POST /contatos/c1/notas"));
    const post = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([url, init]) => init.method === "POST" && url.endsWith("/notas"));
    expect(post?.[1].body).toBe(JSON.stringify({ conteudo: "Ligar amanhã." }));
    expect(await screen.findByText("Ligar amanhã.")).toBeTruthy();
    expect(screen.getByText("Nota salva.")).toBeTruthy();
    expect((screen.getByLabelText("Nova nota") as HTMLTextAreaElement).value).toBe("");
    await waitFor(() => expect(invalidarCrm).toHaveBeenCalledWith("/contatos/c1/notas"));
  });

  it("(n) nota vazia: o botão fica desligado com o motivo e nada é enviado", async () => {
    servir();
    montar();

    const salvar = await screen.findByRole("button", { name: "Salvar nota" });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");
    expect(salvar.getAttribute("title")).toBe("Escreva a nota antes de salvar.");
    fireEvent.change(screen.getByLabelText("Nova nota"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));
    expect(chamadas().some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("(n) um 400 da api marca o campo com a frase dela, sem aviso de sucesso", async () => {
    const frase = "A nota vai até 5000 caracteres.";
    servir({ postDeNotas: resposta(400, { ok: false, error: frase, codigo: "VALOR_INVALIDO", campo: "conteudo" }) });
    montar();
    await screen.findByRole("button", { name: "Salvar nota" });

    fireEvent.change(screen.getByLabelText("Nova nota"), { target: { value: "texto" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

    expect(await screen.findByText(frase)).toBeTruthy();
    expect(screen.queryByText("Nota salva.")).toBeNull();
    expect((screen.getByLabelText("Nova nota") as HTMLTextAreaElement).value).toBe("texto");
  });

  it("(o) um 409 da api aparece por MensagemDeRecusa, com a frase literal", async () => {
    const frase = "Um Contato mesclado é somente leitura. Escreva a nota no Contato que ficou.";
    servir({ postDeNotas: resposta(409, { ok: false, error: frase, codigo: "NOTA_RECUSADA" }) });
    montar();
    await screen.findByRole("button", { name: "Salvar nota" });

    fireEvent.change(screen.getByLabelText("Nova nota"), { target: { value: "texto" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar nota" }));

    const aviso = await screen.findByText(frase);
    expect(aviso.closest('[role="alert"]')).toBeTruthy();
  });

  it("(p) um Convidado lê as notas, mas o botão fica desligado com a frase do Papel", async () => {
    servir({ notas: [NOTA_NOVA] });
    montar("mem_beatriz");

    await screen.findByText("Fechou o contrato.");
    const salvar = screen.getByRole("button", { name: "Salvar nota" });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");
    expect(salvar.getAttribute("title")).toBe(podeNoCrm("convidado", "ativo", "editar", "contato"));
  });

  it("(p) Contato na lixeira: escrever nota fica desligado com a frase do domínio", async () => {
    servir({ detalhado: detalhado({ estado: "na_lixeira" }) });
    montar();

    const salvar = await screen.findByRole("button", { name: "Salvar nota" });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");
    expect(salvar.getAttribute("title")).toBe("Este Contato está na lixeira. Restaure-o antes de escrever a nota.");
  });
});

describe("FichaDeContato — Consentimentos (14-08, 3.2.4)", () => {
  it("(q) mostra o histórico (finalidade, tipo de Canal, decisão, origem) e o vigente calculado pelo domínio", async () => {
    servir({
      consentimentos: [
        registro({ id: "k2", decisao: "revogado", em: "2026-10-10T10:00:00.000Z", origem: "mensagem" }),
        registro({ id: "k1", decisao: "concedido", em: "2026-10-01T10:00:00.000Z", origem: "verbal" }),
        registro({ id: "k3", finalidadeId: "cat_fin_atend", tipoDeCanal: "todos", decisao: "concedido", origem: "formulario" }),
      ],
    });
    const { container } = montar();

    const historico = await screen.findByRole("list", { name: "Histórico de consentimento" });
    expect(within(historico).getAllByRole("listitem").length).toBe(3);
    expect(historico.textContent).toContain("Marketing");
    expect(historico.textContent).toContain("WhatsApp");
    expect(historico.textContent).toContain("Revogado");
    expect(historico.textContent).toContain("Formulário");

    // Marketing no WhatsApp: o mais recente é o revogado. No e-mail nunca houve decisão. Atendimento vale para todos.
    expect(container.querySelector('[data-vigente="cat_fin_mkt:whatsapp"]')?.textContent).toBe("Revogado");
    expect(container.querySelector('[data-vigente="cat_fin_mkt:email"]')?.textContent).toBe("Sem registro");
    expect(container.querySelector('[data-vigente="cat_fin_atend:instagram"]')?.textContent).toBe("Concedido");
  });

  it("(r) Registrar consentimento abre o formulário e manda POST com finalidade, tipo de Canal, decisão e origem", async () => {
    const servidor = servir();
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar consentimento" }));

    const registrar = screen.getByRole("button", { name: "Registrar" });
    expect(registrar.getAttribute("aria-disabled")).toBe("true");
    expect(registrar.getAttribute("title")).toBe("Escolha a finalidade.");

    escolher("Finalidade", "Marketing");
    escolher("Tipo de Canal", "E-mail");
    escolher("Decisão", "Concedido");
    escolher("Origem", "Verbal");
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    await waitFor(() => expect(chamadas()).toContain("POST /contatos/c1/consentimentos"));
    const post = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([url, init]) => init.method === "POST" && url.endsWith("/consentimentos"));
    expect(JSON.parse(post?.[1].body as string)).toEqual({ finalidadeId: "cat_fin_mkt", tipoDeCanal: "email", decisao: "concedido", origem: "verbal" });
    expect(await screen.findByText("Consentimento registrado.")).toBeTruthy();
    expect(servidor.consentimentos.length).toBe(1);
    await waitFor(() => expect(screen.getByRole("list", { name: "Histórico de consentimento" })).toBeTruthy());
    await waitFor(() => expect(invalidarCrm).toHaveBeenCalledWith("/contatos/c1/consentimentos"));
  });

  it("(s) um 409 ao registrar aparece por MensagemDeRecusa e o formulário continua aberto", async () => {
    const frase = "Este Contato está na lixeira. Restaure-o antes de registrar o consentimento.";
    servir({ postDeConsentimentos: resposta(409, { ok: false, error: frase, codigo: "CONSENTIMENTO_RECUSADO" }) });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Registrar consentimento" }));
    escolher("Finalidade", "Marketing");
    escolher("Tipo de Canal", "WhatsApp");
    escolher("Decisão", "Revogado");
    escolher("Origem", "Verbal");
    fireEvent.click(screen.getByRole("button", { name: "Registrar" }));

    const aviso = await screen.findByText(frase);
    expect(aviso.closest('[role="alert"]')).toBeTruthy();
    expect(screen.getByRole("button", { name: "Registrar" })).toBeTruthy();
  });

  it("(t) crm-43: o formulário tem Cancelar antes da ação principal, e cancelar devolve o foco a quem o abriu", async () => {
    servir();
    montar();
    const abrir = await screen.findByRole("button", { name: "Registrar consentimento" });
    fireEvent.click(abrir);
    // Terceira passada · P3-3 (U-112): o formulário abre com o foco no primeiro campo, a Finalidade (como o do Identificador).
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Finalidade" }));
    const cancelar = screen.getByRole("button", { name: "Cancelar" });
    const registrar = screen.getByRole("button", { name: "Registrar" });
    expect(cancelar.compareDocumentPosition(registrar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(cancelar);
    expect(screen.queryByRole("button", { name: "Registrar" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Registrar consentimento" }));
  });

  it("(t) um Convidado lê o histórico, mas Registrar consentimento fica desligado com a frase do Papel", async () => {
    servir({ consentimentos: [registro({})] });
    montar("mem_beatriz");

    await screen.findByRole("list", { name: "Histórico de consentimento" });
    const botao = screen.getByRole("button", { name: "Registrar consentimento" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe(podeNoCrm("convidado", "ativo", "editar", "contato"));
    fireEvent.click(botao);
    expect(screen.queryByRole("button", { name: "Registrar" })).toBeNull();
  });
});

function resumo(id: string, nome: string, sobre: Partial<ContatoResumo> = {}): ContatoResumo {
  return { id, nomeDeExibicao: nome, estado: "ativo", proprietarioId: "mem_julia", emailPrincipal: `${id}@y.com`, telefonePrincipal: null, atualizadoEm: "2026-10-01T10:00:00.000Z", ...sobre };
}

const BUSCA = [resumo("c1", "Ana Souza"), resumo("c9", "Bruno Dias")];

/** Digita no seletor do diálogo e escolhe o resultado pelo nome (a busca espera 300 ms). */
async function buscarEscolher(dialogo: HTMLElement, rotulo: string, digitado: string, nome: string) {
  fireEvent.change(within(dialogo).getByLabelText(rotulo), { target: { value: digitado } });
  const lista = await within(dialogo).findByRole("listbox", undefined, { timeout: 2000 });
  fireEvent.click(await within(lista).findByText(nome, undefined, { timeout: 2000 }));
}

/** D-15-10: a mesclagem é irreversível, então o botão só liga com o nome do absorvido digitado. */
function digitarONomeDoAbsorvido(dialogo: HTMLElement, nome: string) {
  fireEvent.change(within(dialogo).getByLabelText("Digite o nome do Contato que será absorvido"), { target: { value: nome } });
}

describe("FichaDeContato — Mesclar com… (14-09, 3.2.2)", () => {
  it("(u) o diálogo não oferece o próprio Contato; confirmar chama POST /contatos/c1/mesclar com o absorvido e a ficha mostra o resultado", async () => {
    servir({ contatosDaBusca: BUSCA });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Mesclar com…" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText(/Não dá para desfazer/)).toBeTruthy();
    const confirmar = within(dialogo).getByRole("button", { name: "Mesclar" });
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    expect(confirmar.getAttribute("title")).toBe("Escolha o Contato a mesclar.");

    // crm-41: o campo vazio não abre lista nenhuma por cima do aviso (antes, "Digite para buscar." o cobria).
    fireEvent.focus(within(dialogo).getByLabelText("Mesclar com"));
    expect(within(dialogo).queryByRole("listbox")).toBeNull();
    // E o aviso de irreversível vem ANTES da busca.
    const aviso = within(dialogo).getByText(/Não dá para desfazer/);
    expect(aviso.compareDocumentPosition(within(dialogo).getByLabelText("Mesclar com")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(within(dialogo).getByLabelText("Mesclar com"), { target: { value: "a" } });
    const lista = await within(dialogo).findByRole("listbox", undefined, { timeout: 2000 });
    expect(await within(lista).findByText("Bruno Dias", undefined, { timeout: 2000 })).toBeTruthy();
    expect(within(lista).queryByText("Ana Souza")).toBeNull();
    fireEvent.click(within(lista).getByText("Bruno Dias"));
    digitarONomeDoAbsorvido(dialogo, "Bruno Dias");

    fireEvent.click(within(dialogo).getByRole("button", { name: "Mesclar" }));

    await waitFor(() => expect(chamadas()).toContain("POST /contatos/c1/mesclar"));
    const post = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([url]) => url.endsWith("/mesclar"));
    expect(post?.[1].body).toBe(JSON.stringify({ absorvidoId: "c9" }));
    // escritor-C-06: o aviso nomeia quem foi absorvido e onde tudo ficou.
    expect(await screen.findByText("Bruno Dias foi mesclado em Ana Souza. Tudo de Bruno Dias agora está aqui, e o endereço dele leva para cá.")).toBeTruthy();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // A ficha mostra o sobrevivente já com o que o absorvido trouxe.
    expect(await screen.findByText("c9@x.com")).toBeTruthy();
    await waitFor(() => expect(invalidarCrm).toHaveBeenCalledWith("/contatos"));
  });

  it("(v) um 409 da api aparece no diálogo com a frase, e o diálogo continua aberto", async () => {
    const frase = "Só é possível mesclar Contatos ativos ou arquivados.";
    servir({ contatosDaBusca: BUSCA, postDeMesclagem: resposta(409, { ok: false, error: frase, codigo: "MESCLAGEM_RECUSADA", campo: "absorvidoId" }) });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Mesclar com…" }));
    const dialogo = await screen.findByRole("alertdialog");
    await buscarEscolher(dialogo, "Mesclar com", "bru", "Bruno Dias");
    digitarONomeDoAbsorvido(dialogo, "Bruno Dias");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Mesclar" }));

    const aviso = await within(dialogo).findByText(frase);
    expect(aviso.getAttribute("role")).toBe("alert");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.queryByText(/foi mesclado em/)).toBeNull();
  });

  it("(w) D-15-10: o botão só liga com o nome do absorvido digitado (sem diferença de maiúsculas e de espaços nas pontas)", async () => {
    servir({ contatosDaBusca: BUSCA });
    montar();

    await abrirAcoesDoContato();
    fireEvent.click(screen.getByRole("menuitem", { name: "Mesclar com…" }));
    const dialogo = await screen.findByRole("alertdialog");
    await buscarEscolher(dialogo, "Mesclar com", "bru", "Bruno Dias");
    const confirmar = within(dialogo).getByRole("button", { name: "Mesclar" });

    // Escolheu o Contato, mas ainda não digitou o nome: o botão diz o que falta e o clique não chama a api.
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    expect(confirmar.getAttribute("title")).toBe("Digite o nome do Contato para confirmar.");
    fireEvent.click(confirmar);
    expect(chamadas()).not.toContain("POST /contatos/c1/mesclar");

    // Nome errado ou incompleto continua desligado.
    digitarONomeDoAbsorvido(dialogo, "Bruno");
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");

    // O nome do sobrevivente (o da ficha) não serve: é o do absorvido que se confirma.
    digitarONomeDoAbsorvido(dialogo, "Ana Souza");
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");

    // Caixa e espaços nas pontas não contam.
    digitarONomeDoAbsorvido(dialogo, "  bruno dias ");
    expect(confirmar.getAttribute("aria-disabled")).not.toBe("true");
  });

  it("(x) um Convidado vê Mesclar com… desligado com a frase do Papel, e o diálogo não abre", async () => {
    servir();
    montar("mem_beatriz");

    await abrirAcoesDoContato();
    const botao = screen.getByRole("menuitem", { name: "Mesclar com…" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe(podeNoCrm("convidado", "ativo", "editar", "contato"));
    fireEvent.click(botao);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("(y) Contato na lixeira: Mesclar com… fica desligado com a frase do domínio", async () => {
    servir({ detalhado: detalhado({ estado: "na_lixeira" }) });
    montar();

    await abrirAcoesDoContato();
    const botao = screen.getByRole("menuitem", { name: "Mesclar com…" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe("Só é possível mesclar Contatos ativos ou arquivados.");
  });
});

describe("FichaDeContato — Transferir Identificador (14-06, 3.2.3)", () => {
  function linhaDoIdentificador(valor: string): HTMLElement {
    return screen.getByText(valor).closest("li") as HTMLElement;
  }

  it("(w) Transferir na linha abre o diálogo; escolher o destino chama o POST e a linha some da ficha", async () => {
    servir({ contatosDaBusca: BUSCA });
    montar();
    await screen.findByText("ana2@x.com");

    fireEvent.click(within(linhaDoIdentificador("ana2@x.com")).getByRole("button", { name: "Ações de ana2@x.com" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Transferir…" }));
    const dialogo = await screen.findByRole("dialog", { name: "Transferir ana2@x.com" });
    // escritor-C-12: em palavras de quem atende, sem "resolução" nem "passa a resolver".
    expect(within(dialogo).getByText(/vão para o Contato escolhido/)).toBeTruthy();
    expect(dialogo.textContent).not.toMatch(/resolu|resolver/);
    const confirmar = within(dialogo).getByRole("button", { name: "Transferir" });
    expect(confirmar.getAttribute("title")).toBe("Escolha o Contato de destino.");

    await buscarEscolher(dialogo, "Contato de destino", "bru", "Bruno Dias");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Transferir" }));

    await waitFor(() => expect(chamadas()).toContain("POST /contatos/c1/identificadores/i2/transferir"));
    const post = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([url]) => url.endsWith("/transferir"));
    expect(post?.[1].body).toBe(JSON.stringify({ paraContatoId: "c9" }));
    expect(await screen.findByText("Identificador ana2@x.com transferido para Bruno Dias.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByText("ana2@x.com")).toBeNull());
    expect(screen.getByText("ana@x.com")).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Transferir ana2@x.com" })).toBeNull();
  });

  it("(w) um 409 da api aparece no diálogo com a frase, e a linha continua na ficha", async () => {
    const frase = "Um Contato tem no máximo 20 Identificadores.";
    servir({ contatosDaBusca: BUSCA, postDeTransferencia: resposta(409, { ok: false, error: frase, codigo: "TRANSFERENCIA_RECUSADA", campo: "paraContatoId" }) });
    montar();
    await screen.findByText("ana2@x.com");

    fireEvent.click(within(linhaDoIdentificador("ana2@x.com")).getByRole("button", { name: "Ações de ana2@x.com" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Transferir…" }));
    const dialogo = await screen.findByRole("dialog", { name: "Transferir ana2@x.com" });
    await buscarEscolher(dialogo, "Contato de destino", "bru", "Bruno Dias");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Transferir" }));

    expect((await within(dialogo).findByText(frase)).getAttribute("role")).toBe("alert");
    expect(screen.getByRole("dialog", { name: "Transferir ana2@x.com" })).toBeTruthy();
    expect(screen.getAllByText("ana2@x.com").length).toBeGreaterThan(0);
  });

  it("(x) um Convidado vê Transferir desligado com a frase do Papel", async () => {
    servir();
    montar("mem_beatriz");
    await screen.findByText("ana2@x.com");

    fireEvent.click(within(linhaDoIdentificador("ana2@x.com")).getByRole("button", { name: "Ações de ana2@x.com" }));
    const botao = await screen.findByRole("menuitem", { name: "Transferir…" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe(podeNoCrm("convidado", "ativo", "editar", "contato"));
    fireEvent.click(botao);
    expect(screen.queryByRole("dialog", { name: "Transferir ana2@x.com" })).toBeNull();
  });
});

describe("FichaDeContato — revisão do WP5", () => {
  /** O ⋯ da LINHA do Identificador (sem Nome, o cabeçalho tem o mesmo nome: "Ações de" o valor principal). */
  function acoesDaLinha(valor: string): HTMLElement {
    const botoes = screen.getAllByRole("button", { name: `Ações de ${valor}` });
    const daLinha = botoes.find((botao) => botao.closest("li") !== null);
    expect(daLinha, `o ⋯ da linha de ${valor}`).toBeTruthy();
    return daLinha as HTMLElement;
  }

  it("INV-CON-01 (§10): sem Nome, o último Identificador não sai nem é transferido; Remover e Transferir… dizem por quê", async () => {
    const sozinho: ContatoDetalhado = { ...detalhado({ nome: null, sobrenome: null }), identificadores: [detalhado().identificadores[0]!] };
    servir({ detalhado: sozinho });
    montar();
    await screen.findAllByText("ana@x.com");

    fireEvent.click(acoesDaLinha("ana@x.com"));
    const regra = validarContato({ nome: null, identificadores: [] });
    const frase = regra.ok ? "" : regra.error;
    for (const nome of ["Transferir…", "Remover"]) {
      const item = screen.getByRole("menuitem", { name: nome });
      expect(item.getAttribute("aria-disabled"), nome).toBe("true");
      expect(item.getAttribute("title"), nome).toBe(frase);
    }
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(chamadas().some((chamada) => chamada.startsWith("DELETE"))).toBe(false);
  });

  it("a recusa do Remover fica DENTRO do diálogo (e não no aviso atrás do véu); um 409 trava o confirmar com a frase", async () => {
    servir();
    const padrao = fetchMock.getMockImplementation() as (url: string, init: RequestInit) => Promise<Response>;
    let recusaDe404 = true;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      if (init.method === "DELETE" && url.endsWith("/contatos/c1/identificadores/i2")) {
        return recusaDe404
          ? resposta(404, { ok: false, error: "Identificador não encontrado.", codigo: "IDENTIFICADOR_NAO_ENCONTRADO" })
          : resposta(409, { ok: false, error: "Este Identificador não pode sair agora.", codigo: "CONTATO_SEM_NOME_NEM_IDENTIFICADOR" });
      }
      return padrao(url, init);
    });
    montar();

    await abrirAcoesDoIdentificador("ana2@x.com");
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover Identificador" }));

    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText("Identificador não encontrado.")).toBeTruthy();
    // O aviso da ficha não recebeu a recusa: ela fica onde a pessoa decidiu.
    expect(document.querySelector(".avisos-flutuantes")?.textContent ?? "").not.toContain("Identificador não encontrado.");
    // Um 404 deixa tentar de novo; o 409 trava o confirmar com a frase.
    const confirmar = within(dialogo).getByRole("button", { name: "Remover Identificador" });
    expect(confirmar.getAttribute("aria-disabled")).not.toBe("true");
    recusaDe404 = false;
    fireEvent.click(confirmar);
    await waitFor(() =>
      expect(within(dialogo).getByRole("button", { name: "Remover Identificador" }).getAttribute("title")).toBe("Este Identificador não pode sair agora."),
    );
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("C7: depois de remover, o foco vai ao Adicionar Identificador (a linha some com o ⋯ que abriu o diálogo)", async () => {
    servir();
    montar();
    await abrirAcoesDoIdentificador("ana2@x.com");
    fireEvent.click(screen.getByRole("menuitem", { name: "Remover" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Remover Identificador" }));
    await waitFor(() => expect(chamadas()).toContain("DELETE /contatos/c1/identificadores/i2"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar Identificador" })));
    expect(await screen.findByText("ana2@x.com removido.")).toBeTruthy();
  });

  it("o Adicionar Identificador abre o formulário e não o fecha: diz que está aberto e, aberto, fica desligado com o motivo", async () => {
    servir();
    montar();
    const abrir = await screen.findByRole("button", { name: "Adicionar Identificador" });
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(abrir);
    fireEvent.change(await screen.findByLabelText("Valor do Identificador"), { target: { value: "ana3@x.com" } });
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    expect(abrir.getAttribute("aria-disabled")).toBe("true");
    expect(abrir.getAttribute("title")).toBe("O formulário já está aberto.");
    // Clicar de novo não fecha nem descarta o que foi digitado (o mesmo rótulo fazia o contrário).
    fireEvent.click(abrir);
    expect((screen.getByLabelText("Valor do Identificador") as HTMLInputElement).value).toBe("ana3@x.com");
  });

  it("crm-42: o Descartar dos Campos adicionais volta ao valor salvo, e o próximo Salvar não leva o valor descartado", async () => {
    servir({ detalhado: detalhado({ camposAdicionais: { Setor: "TI", Porte: "Médio" } }) });
    montar();
    await screen.findByText("ana@x.com");
    const valores = () => (screen.getAllByLabelText("Valor") as HTMLInputElement[]).map((campo) => campo.value);
    expect(valores()).toEqual(["TI", "Médio"]);

    fireEvent.change(screen.getAllByLabelText("Valor")[0]!, { target: { value: "RH" } });
    expect(screen.getByRole("button", { name: "Salvar campos adicionais" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect(screen.queryByRole("button", { name: "Salvar campos adicionais" })).toBeNull();
    // O campo volta ao salvo (antes, a barra sumia e o campo continuava mostrando "RH").
    expect(valores()).toEqual(["TI", "Médio"]);

    // A próxima edição não devolve o valor descartado ao rascunho.
    fireEvent.change(screen.getAllByLabelText("Valor")[1]!, { target: { value: "Grande" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar campos adicionais" }));
    await waitFor(() => expect(chamadas()).toContain("PATCH /contatos/c1"));
    const patch = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([, init]) => init.method === "PATCH");
    expect(JSON.parse(patch?.[1].body as string)).toEqual({ camposAdicionais: { Setor: "TI", Porte: "Grande" } });
  });

  it("no Editar Contato, mexer num campo só tira o erro DELE", async () => {
    // Sem Identificador, apagar o Nome dá o erro de INV-CON-01 no Nome; mexer em outro campo não o tira.
    servir({ detalhado: { ...detalhado(), identificadores: [] } });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    expect(screen.getByLabelText("Nome").getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(screen.getByLabelText("Origem"), { target: { value: "Feira" } });
    expect(screen.getByLabelText("Nome").getAttribute("aria-invalid")).toBe("true");
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Ana" } });
    expect(screen.getByLabelText("Nome").getAttribute("aria-invalid")).toBe("false");
  });

  it("a dica das Empresas diz o que se edita aqui (U-257: o cargo e o vínculo) e que o admin se troca na ficha da Empresa", async () => {
    servir({ detalhado: { ...detalhado(), vinculos: [] } });
    montar();
    expect(
      await screen.findByText("Vincule com “Vincular a uma Empresa”. O cargo e o vínculo se editam aqui; o admin se troca na ficha da Empresa."),
    ).toBeTruthy();
  });
});

describe("FichaDeContato — segunda passada (U-257, U-111)", () => {
  /** A Empresa e1 como a api a devolve: Ana (c1) admin pelo vínculo v1 e, se pedido, um segundo admin. */
  function empresaE1(outroAdmin: boolean) {
    return {
      empresa: { id: "e1", nomeFantasia: "Alfa", razaoSocial: null, descricao: null, matrizId: null, enderecos: [], camposAdicionais: {}, origem: null, estado: "ativo", proprietarioId: "mem_julia", criadoPor: "mem_julia", criadoEm: "2026-10-01T10:00:00.000Z", atualizadoEm: "2026-10-01T10:00:00.000Z" },
      identificadores: [],
      vinculos: [
        { id: "v1", contatoId: "c1", contatoNome: "Ana Souza", contatoEstado: "ativo", cargo: "Diretora", admin: true, inicio: "2025-01-10", fim: null },
        ...(outroAdmin ? [{ id: "v9", contatoId: "c9", contatoNome: "Caio Dias", contatoEstado: "ativo", cargo: null, admin: true, inicio: "2025-01-10", fim: null }] : []),
      ],
      matriz: null,
      filiais: [],
    };
  }

  /** A api da ficha com a Empresa e1 roteada (a confirmação de um vínculo de admin a lê). */
  function servirComEmpresa(outroAdmin: boolean) {
    const servidor = servir();
    const base = fetchMock.getMockImplementation() as (url: string, init: RequestInit) => Promise<Response>;
    fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
      const caminho = url.replace("http://api", "");
      if (caminho === "/empresas/e1" && (init.method ?? "GET") === "GET") return resposta(200, { ok: true, dados: empresaE1(outroAdmin) });
      if (caminho === "/empresas/e1/contatos/v1/encerrar") return resposta(200, { ok: true, dados: empresaE1(outroAdmin) });
      if (caminho === "/empresas/e1/contatos/v1") return resposta(200, { ok: true, dados: empresaE1(outroAdmin) });
      return base(url, init);
    });
    return servidor;
  }

  it("U-257: a Empresa vigente tem um ⋯ com Editar cargo… e Encerrar vínculo; a encerrada, nenhum", async () => {
    servirComEmpresa(true);
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Ações de Alfa" }));
    const menu = screen.getByRole("menu", { name: "Ações de Alfa" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Editar cargo…", "Encerrar vínculo"]);
    expect(within(menu).getByRole("menuitem", { name: "Encerrar vínculo" }).getAttribute("data-destrutivo")).toBe("true");
    expect(screen.queryByRole("button", { name: "Ações de Beta" })).toBeNull();

    // Editar cargo… é o mesmo diálogo da ficha da Empresa, com o PATCH do vínculo.
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Editar cargo…" }));
    const dialogo = await screen.findByRole("dialog", { name: "Cargo em Alfa" });
    fireEvent.change(within(dialogo).getByLabelText("Cargo"), { target: { value: "CEO" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar cargo" }));
    await waitFor(() => expect(chamadas()).toContain("PATCH /empresas/e1/contatos/v1"));
    expect(await screen.findByText("Cargo salvo.")).toBeTruthy();
  });

  it("U-257: encerrar o vínculo do único admin trava antes do clique, com a frase do domínio e o caminho da Empresa", async () => {
    servirComEmpresa(false);
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Ações de Alfa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Encerrar vínculo" }));
    const dialogo = await screen.findByRole("alertdialog", { name: "Encerrar o vínculo com Alfa?" });
    const link = await within(dialogo).findByRole("link", { name: "Trocar o admin em Alfa" });
    expect(link.getAttribute("href")).toBe("/crm/empresas/e1");
    const confirmar = within(dialogo).getByRole("button", { name: "Encerrar vínculo" });
    expect(confirmar.getAttribute("aria-disabled")).toBe("true");
    expect(confirmar.getAttribute("title")).toBe("Indique o novo admin antes de retirar o último.");
    fireEvent.click(confirmar);
    expect(chamadas().some((chamada) => chamada.endsWith("/encerrar"))).toBe(false);
  });

  it("U-257: com outro admin, encerrar vai à api, avisa e leva o foco ao Vincular a uma Empresa", async () => {
    servirComEmpresa(true);
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Ações de Alfa" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Encerrar vínculo" }));
    const dialogo = await screen.findByRole("alertdialog", { name: "Encerrar o vínculo com Alfa?" });
    const confirmar = within(dialogo).getByRole("button", { name: "Encerrar vínculo" });
    await waitFor(() => expect(confirmar.getAttribute("aria-disabled")).not.toBe("true"));
    fireEvent.click(confirmar);
    await waitFor(() => expect(chamadas()).toContain("POST /empresas/e1/contatos/v1/encerrar"));
    expect(await screen.findByText("Vínculo com Alfa encerrado.")).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Vincular a uma Empresa" })));
  });

  it("U-088 (revisão): com alteração, o Esc e o X do Editar Contato perguntam; Continuar editando volta ao campo e Descartar fecha e devolve o foco ao Editar", async () => {
    servir();
    montar();
    const editarBotao = await screen.findByRole("button", { name: "Editar" });
    // O clique do navegador foca o botão (o do jsdom, não): é a ele que o foco volta.
    editarBotao.focus();
    fireEvent.click(editarBotao);
    const dialogo = await screen.findByRole("dialog", { name: "Editar Contato" });
    const nome = within(dialogo).getByLabelText("Nome") as HTMLInputElement;
    fireEvent.change(nome, { target: { value: "Ana Maria" } });
    nome.focus();

    // O Esc pergunta (o que foi digitado não some), e "Continuar editando" devolve o foco ao campo.
    fireEvent.keyDown(nome, { key: "Escape" });
    const pergunta = await screen.findByRole("alertdialog", { name: "Descartar as alterações?" });
    fireEvent.click(within(pergunta).getByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Descartar as alterações?" })).toBeNull());
    expect(nome.value).toBe("Ana Maria");
    await waitFor(() => expect(document.activeElement).toBe(nome));

    // O X também pergunta; "Descartar alterações" fecha os dois e o foco volta ao Editar, sem gravar nada.
    fireEvent.click(within(dialogo).getByRole("button", { name: "Fechar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog", { name: "Descartar as alterações?" })).getByRole("button", { name: "Descartar alterações" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(screen.queryByRole("dialog", { name: "Editar Contato" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Editar" })));
    expect(chamadas().some((chamada) => chamada.startsWith("PATCH"))).toBe(false);
  });

  it("U-111: a ficha mostra o idioma e o fuso pelo nome, e o Editar abre a data como se digita", async () => {
    servir({ detalhado: { ...detalhado({ dataNascimento: "1990-03-15", fusoHorario: "America/Sao_Paulo" }) } });
    montar();
    expect(await screen.findByText("Português (Brasil)")).toBeTruthy();
    expect(screen.getByText("Brasília (UTC-3)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Editar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Editar Contato" });
    expect((within(dialogo).getByLabelText("Data de nascimento") as HTMLInputElement).value).toBe("15/03/1990");
    expect(within(dialogo).getByRole("combobox", { name: "Idioma" }).textContent).toContain("Português (Brasil)");
  });
});

/* ── Fechamento · Frente B (U-124, revisão): o Editar Contato não salva o que não mudou, como o Editar Empresa ───── */

describe("FichaDeContato — o Editar Contato (U-124)", () => {
  /** O corpo do PATCH do Contato, ou `undefined` se ele não saiu. */
  const corpoDoPatch = (): Record<string, unknown> | undefined => {
    const patch = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(([url, init]) => init.method === "PATCH" && url.endsWith("/contatos/c1"));
    return patch ? (JSON.parse(patch[1].body as string) as Record<string, unknown>) : undefined;
  };

  it("o Salvar alterações fica desligado com «Nada para salvar.» enquanto nada mudou; um espaço no fim não é mudança", async () => {
    servir({ detalhado: { ...detalhado({ dataNascimento: "1990-03-15" }) } });
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Editar Contato" });
    const salvar = within(dialogo).getByRole("button", { name: "Salvar alterações" });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");
    expect(salvar.getAttribute("title")).toBe(NADA_PARA_SALVAR_NO_CONTATO);
    expect(NADA_PARA_SALVAR_NO_CONTATO).toBe("Nada para salvar.");
    // O clique no desligado não grava (era um PATCH inútil com "Alterações salvas.").
    fireEvent.click(salvar);
    expect(corpoDoPatch()).toBeUndefined();

    // Um espaço no fim não é mudança: o que se gravaria é o mesmo.
    const sobrenome = within(dialogo).getByLabelText("Sobrenome") as HTMLInputElement;
    fireEvent.change(sobrenome, { target: { value: "Souza " } });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");

    // Mudou: liga. Voltou ao que era: desliga de novo.
    fireEvent.change(sobrenome, { target: { value: "Souza Lima" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("false");
    fireEvent.change(sobrenome, { target: { value: "Souza" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");

    // A data que não vale como data é mudança: o Salvar liga e quem diz o erro é o campo.
    const data = within(dialogo).getByLabelText("Data de nascimento") as HTMLInputElement;
    fireEvent.change(data, { target: { value: "31/02/1990" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("false");
    fireEvent.change(data, { target: { value: "15/03/1990" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("true");

    fireEvent.change(within(dialogo).getByLabelText("Origem"), { target: { value: "Indicação" } });
    expect(salvar.getAttribute("aria-disabled")).toBe("false");
    fireEvent.click(salvar);
    await waitFor(() => expect(corpoDoPatch()).toMatchObject({ origem: "Indicação", sobrenome: "Souza", dataNascimento: "1990-03-15" }));
  });

  it("só um espaço a mais não pede para descartar: o Esc fecha na hora, sem gravar", async () => {
    servir();
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    const dialogo = await screen.findByRole("dialog", { name: "Editar Contato" });
    const nome = within(dialogo).getByLabelText("Nome") as HTMLInputElement;
    fireEvent.change(nome, { target: { value: "Ana " } });
    fireEvent.keyDown(nome, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Editar Contato" })).toBeNull());
    expect(screen.queryByRole("alertdialog", { name: "Descartar as alterações?" })).toBeNull();
    expect(corpoDoPatch()).toBeUndefined();
  });
});

/* ── Fechamento · Frente C ───────────────────────────────────────────────────────────────────────────────── */

describe("FichaDeContato, Fechamento · Frente C: Editar primeiro, o raro e o destrutivo no fim do ⋯ (U-004)", () => {
  it("o cabeçalho começa por Editar, antes do ⋯; no ⋯, Arquivar e Excluir são os últimos; a régua Dados não repete o Editar", async () => {
    servir();
    const { container } = montar();
    await vi.waitFor(() => expect(container.textContent).toContain("ana@x.com"));
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
    const nomes = within(cabecalho)
      .getAllByRole("button")
      .map((botao) => botao.getAttribute("aria-label") ?? botao.textContent);
    expect(nomes).toEqual(["Editar", "Ações de Ana Souza"]);
    const dados = screen.getByText("Dados").closest("section") as HTMLElement;
    expect(within(dados).queryByRole("button", { name: "Editar" })).toBeNull();
    // O Editar do cabeçalho abre o mesmo formulário de antes.
    fireEvent.click(within(cabecalho).getByRole("button", { name: "Editar" }));
    expect(await screen.findByRole("dialog", { name: "Editar Contato" })).toBeTruthy();
  });

  it("no ⋯ do cabeçalho, Mesclar vem antes, e Arquivar e Excluir fecham a lista (Excluir depois do separador)", async () => {
    servir();
    const { container } = montar();
    await vi.waitFor(() => expect(container.textContent).toContain("ana@x.com"));
    await abrirAcoesDoContato();
    const itens = screen.getAllByRole("menuitem").map((item) => item.querySelector(".item-menu-rotulo")?.textContent);
    expect(itens).toEqual(["Mesclar com…", "Arquivar", "Excluir"]);
  });
});

describe("FichaDeContato, Terceira passada · P3-3 (U-004, parte b)", () => {
  it("o cabeçalho tem a trilha 'Contatos' de volta à lista, no molde do Negócio", async () => {
    servir();
    const { container } = montar();
    await vi.waitFor(() => expect(container.textContent).toContain("ana@x.com"));
    const trilha = screen.getByRole("link", { name: "Contatos" });
    expect(trilha.getAttribute("href")).toBe("/crm/contatos");
    expect(trilha.closest(".cabecalho-de-tela")).not.toBeNull();
  });

  it("r2-crm-2-01: para o Convidado, a frase do Papel aparece à vista uma vez no ⋯, sob o Excluir; Mesclar com… e Arquivar a guardam na dica", async () => {
    servir();
    montar("mem_beatriz");
    await abrirAcoesDoContato();
    const menu = screen.getByRole("menu", { name: "Ações de Ana Souza" });
    const frase = podeNoCrm("convidado", "ativo", "editar", "contato") ?? "";
    const itens = ["Mesclar com…", "Arquivar", "Excluir"].map((nome) => within(menu).getByRole("menuitem", { name: nome }));
    for (const item of itens) {
      expect(item.getAttribute("aria-disabled"), item.textContent ?? "").toBe("true");
      expect(item.getAttribute("title")).toBe(frase);
      // O leitor de tela ouve o porquê em cada item.
      expect(document.getElementById(item.getAttribute("aria-describedby") ?? "")?.textContent).toBe(frase);
    }
    const aVista = within(menu)
      .getAllByText(frase)
      .filter((no) => !no.hasAttribute("hidden"));
    expect(aVista).toHaveLength(1);
    expect(itens.at(-1)?.contains(aVista[0] ?? null)).toBe(true);
  });
});
