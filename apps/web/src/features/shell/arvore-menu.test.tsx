// @vitest-environment jsdom
/**
 * Fase 10, 2.3.3 (D-08, D-09, D-10, EST-06) — «Subir»/«Descer» no menu de linha
 * da árvore, a ordem gravada na árvore e na página da Pasta, e o «Mais ações» da
 * Pasta. A casca de verdade (`AppShell`) sobre o `StoreProvider` de verdade e um
 * transporte falso que confirma. D-13 (Fase 12): a ordem nova aparece na árvore
 * na hora, a partir da cópia que o domínio aceitou, enquanto a árvore fica
 * `aria-busy` até a resposta; se o servidor recusa, o lugar antigo volta com o
 * erro (D-14).
 *
 * Molde de `mover-conteiner-dialog.test.tsx`.
 */

import { Suspense, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { Ordens } from "@n1/dominio";
import { containerAdminRefusal } from "@n1/dominio/derive";
import {
  archiveDoc,
  createDoc,
  createFolder,
  createList,
  recusaDeEditarDoc,
  recusaDeReordenar,
  recusaDeReordenarDocs,
  recusaDoCicloDoDoc,
} from "@n1/dominio/operations";
import { inativosDe, ordensDaFatia, semInativos } from "@n1/dominio/fatias-do-estado";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { AppShell } from "@/features/shell/app-shell";
import { MoverConteinerDialog } from "@/features/estrutura/mover-conteiner-dialog";
import PastaPage from "@/app/(shell)/estrutura/pastas/[pasta]/page";

/** A Pasta que ainda se chama «Meus negócios» nos Espaços de teste: uma Pasta comum (15-41, D-15-14); a constante do domínio saiu no 15-43. */
const MEUS_NEGOCIOS_ID = "fld_meus_negocios";

// O robô flutuante mede a tela com APIs que o jsdom não tem, e o Guia do Financeiro não é o assunto aqui.
vi.mock("@/features/shell/robo-flutuante", () => ({ RoboFlutuante: () => null }));
vi.mock("@/features/financeiro/guia/guia-do-financeiro-dialogo", () => ({
  GuiaDoFinanceiro: () => null,
  abrirGuiaDoFinanceiro: () => undefined,
}));

vi.mock("next/navigation", async () => {
  const React = await import("react");
  let atuais = new URLSearchParams();
  const ouvintes = new Set<() => void>();
  const definir = (proximos: URLSearchParams) => {
    atuais = proximos;
    for (const ouvinte of ouvintes) ouvinte();
  };
  const assinar = (ouvinte: () => void) => {
    ouvintes.add(ouvinte);
    return () => {
      ouvintes.delete(ouvinte);
    };
  };
  // Um só `push` para todos os roteadores: o teste do «Configurações» da linha confere para onde ele leva.
  const push = vi.fn();
  return {
    usePathname: () => "/estrutura/espacos/spc_com",
    useRouter: () => ({
      replace: (url: string) => definir(new URLSearchParams(url.split("?")[1] ?? "")),
      push,
      prefetch: vi.fn(),
    }),
    useSearchParams: () => React.useSyncExternalStore(assinar, () => atuais, () => atuais),
    __params: () => atuais,
    __definir: definir,
    __push: push,
  };
});

async function enderecoAtual(): Promise<URLSearchParams> {
  const nav = (await import("next/navigation")) as unknown as { __params: () => URLSearchParams };
  return nav.__params();
}

async function navegacoes(): Promise<string[]> {
  const nav = (await import("next/navigation")) as unknown as { __push: { mock: { calls: unknown[][] } } };
  return nav.__push.mock.calls.map((chamada) => String(chamada[0]));
}

async function limparEndereco() {
  const nav = (await import("next/navigation")) as unknown as { __definir: (p: URLSearchParams) => void };
  nav.__definir(new URLSearchParams());
}

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) {
        porId[(registro as { readonly id: string }).id] = indice;
      }
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

/** O que o servidor responde a cada gravação: confirma pondo a cópia como estado, ou recusa com a frase pedida. */
interface Servidor {
  readonly transporte: Transporte;
  readonly gravar: ReturnType<typeof vi.fn>;
  recusarCom: (frase: string | null) => void;
  segurar: () => () => void;
}

function servidorFalso(): Servidor {
  let recusa: string | null = null;
  let seguranca: Promise<void> | null = null;
  const gravar = vi.fn(async (pedido: { readonly copia: DataState; readonly revisao: number; readonly resultado: unknown }): Promise<RespostaDeGravacao> => {
    if (seguranca) await seguranca;
    if (recusa !== null) return { tipo: "falha", erro: recusa };
    return {
      tipo: "estado",
      resultado: pedido.resultado as never,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: ordensDeTodasAsColecoes(pedido.copia), memberId: "" },
    };
  });
  return {
    transporte: {
      gravar: gravar as unknown as Transporte["gravar"],
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    },
    gravar,
    recusarCom: (frase) => {
      recusa = frase;
    },
    segurar: () => {
      let soltar: () => void = () => undefined;
      seguranca = new Promise<void>((resolver) => {
        soltar = resolver;
      });
      return () => {
        soltar();
        seguranca = null;
      };
    },
  };
}

let state: DataState;

/**
 * A Pasta «Meus negócios», agora comum (15-41, D-15-14), com uma Lista de Funil dentro. O seed não as cria mais (15-31,
 * D-15-13): os casos que as usam as montam no próprio arranjo, onde ficavam (Comercial, ordem 3) — é o que ainda existe
 * nos Espaços de teste com Tarefas espelho.
 */
function montarMeusNegocios(): void {
  const origem = { kind: "member", id: "mem_julia" } as const;
  state.folders.push({
    id: MEUS_NEGOCIOS_ID,
    workspaceId: state.workspace.id,
    createdBy: origem,
    createdAt: "2026-01-01T00:00:00.000Z",
    lifecycle: "ativo",
    name: "Meus negócios",
    order: 3,
    isPrivate: false,
    modes: {},
    blocks: {},
    parentType: "space",
    parentId: "spc_com",
  });
  state.lists.push({
    id: "lst_funil_closer",
    workspaceId: state.workspace.id,
    createdBy: origem,
    createdAt: "2026-01-01T00:00:00.000Z",
    lifecycle: "ativo",
    name: "Closer",
    order: 0,
    isPrivate: false,
    modeloDeTarefa: "operacional",
    modes: {},
    parentType: "folder",
    parentId: MEUS_NEGOCIOS_ID,
  });
}
let servidor: Servidor;

const THIAGO = "mem_thiago"; // Proprietário
const JULIA = "mem_julia"; // Papel de vendas: não administra
const BEATRIZ = "mem_beatriz"; // Convidada

function montar(ui: ReactElement, memberId = THIAGO) {
  return render(
    <StoreProvider
      sessao={{ memberId }}
      estadoInicial={{ data: state, revisao: 1, ordens: ordensDeTodasAsColecoes(state) }}
      transporte={servidor.transporte}
    >
      {ui}
    </StoreProvider>,
  );
}

const pasta = (nome: string, parentId = "spc_com", parentType: "space" | "folder" = "space"): string => {
  const r = createFolder(state, THIAGO, { name: nome, parentType, parentId });
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
};

const lista = (nome: string, parentId: string, parentType: "space" | "folder" = "folder"): string => {
  const r = createList(state, THIAGO, { name: nome, parentType, parentId });
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
};

/** A linha da árvore pelo id do contêiner: o link `arvore-no-{id}` e a linha que o contém. */
function linha(id: string): HTMLElement {
  const link = document.getElementById(`arvore-no-${id}`);
  if (!link) throw new Error(`Sem linha da árvore para ${id}`);
  return link.parentElement as HTMLElement;
}

const temLinha = (id: string): boolean => document.getElementById(`arvore-no-${id}`) !== null;

/** Os ids dos filhos diretos de uma linha (Pasta ou Espaço), na ordem em que a árvore os desenha. */
function filhosDe(id: string): string[] {
  const itens = linha(id).closest("li")?.querySelectorAll(":scope > ul > li > div > a[id^='arvore-no-']") ?? [];
  return [...itens].map((a) => a.id.replace("arvore-no-", ""));
}

/** O nome da linha que vem depois de `id` na árvore e não mora dentro dela (os filhos saem junto com ela). */
function alvoDepoisDe(id: string): HTMLElement | undefined {
  const item = linha(id).closest("li") as HTMLElement;
  const alvos = [...document.querySelectorAll<HTMLElement>("[data-alvo-da-linha]")];
  const daLinha = document.getElementById(`arvore-no-${id}`) as HTMLElement;
  return alvos.slice(alvos.indexOf(daLinha) + 1).find((alvo) => !item.contains(alvo));
}

/** Os ids dos Espaços, na ordem da árvore. */
function espacosNaArvore(): string[] {
  return [...document.querySelectorAll("a[id^='arvore-no-spc_']")].map((a) => a.id.replace("arvore-no-", ""));
}

function abrirMenuDaLinha(id: string): HTMLElement[] {
  fireEvent.click(within(linha(id)).getByRole("button", { name: /^Ações de / }));
  return screen.queryAllByRole("menuitem");
}

const nomes = (itens: HTMLElement[]): string[] => itens.map((i) => i.querySelector("span.block")?.textContent ?? "");

function item(nome: string): HTMLElement {
  return screen.getByRole("menuitem", { name: nome });
}

const desligado = (el: HTMLElement): boolean => el.getAttribute("aria-disabled") === "true";

/** Três Listas numa Pasta nova, em `order` 0, 1, 2. */
function pastaComTresListas(): { pasta: string; alfa: string; beta: string; gama: string } {
  const p = pasta("Origem A");
  return { pasta: p, alfa: lista("Alfa", p), beta: lista("Beta", p), gama: lista("Gama", p) };
}

async function abrirArvore(memberId = THIAGO) {
  montar(<AppShell>{null}</AppShell>, memberId);
  await screen.findByRole("complementary", { name: "Navegação" });
}

beforeEach(async () => {
  // A casca mede o robô flutuante e a barra com observadores que o jsdom não traz.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  servidor = servidorFalso();
  await limparEndereco();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Subir e Descer — o traçador: «Descer» na primeira Lista da Pasta reordena (EST-06)", () => {
  it("a árvore mostra as Listas, as Pastas e os Espaços na ordem de `order` (inverter `order` inverte a tela)", async () => {
    const { pasta: P, alfa, beta, gama } = pastaComTresListas();
    state.lists.find((l) => l.id === alfa)!.order = 2;
    state.lists.find((l) => l.id === gama)!.order = 0;
    // Pastas do Espaço Comercial: Clientes (0) e Propostas (1) trocam de lugar.
    state.folders.find((f) => f.id === "fld_clientes")!.order = 5;
    // Os Espaços: Comercial (0) passa para depois de Entrega (1).
    state.spaces.find((s) => s.id === "spc_com")!.order = 3;
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    expect(filhosDe(P)).toEqual([gama, beta, alfa]);
    const pastasDoEspaco = filhosDe("spc_com");
    expect(pastasDoEspaco.indexOf("fld_propostas")).toBeLessThan(pastasDoEspaco.indexOf("fld_clientes"));
    const espacos = espacosNaArvore();
    expect(espacos.indexOf("spc_ops")).toBeLessThan(espacos.indexOf("spc_com"));
  });

  it("«Descer» na primeira Lista grava `reorderContainers` com os ids visíveis do grupo e a árvore mostra a ordem nova, sem Toast", async () => {
    const { pasta: P, alfa, beta, gama } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    expect(filhosDe(P)).toEqual([alfa, beta, gama]);

    abrirMenuDaLinha(alfa);
    fireEvent.click(item("Descer"));

    await waitFor(() => expect(filhosDe(P)).toEqual([beta, alfa, gama]));
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("reorderContainers");
    expect(chamada?.args).toEqual(["list", { type: "folder", id: P }, [beta, alfa, gama]]);
    // Sem Toast no sucesso: a linha mudar de lugar é o aviso.
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("«Subir» na primeira Lista está desligado com «Já está no topo.», e «Descer» na última com «Já está no fim.»", async () => {
    const { alfa, beta, gama } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    abrirMenuDaLinha(alfa);
    expect(desligado(item("Subir"))).toBe(true);
    expect(item("Subir").getAttribute("title")).toBe("Já está no topo.");
    expect(desligado(item("Descer"))).toBe(false);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    cleanup();

    await abrirArvore();
    abrirMenuDaLinha(gama);
    expect(desligado(item("Descer"))).toBe(true);
    expect(item("Descer").getAttribute("title")).toBe("Já está no fim.");
    expect(desligado(item("Subir"))).toBe(false);
    cleanup();

    // No meio, os dois valem.
    await abrirArvore();
    abrirMenuDaLinha(beta);
    expect(desligado(item("Subir"))).toBe(false);
    expect(desligado(item("Descer"))).toBe(false);
  });

  it("o único irmão tem os dois desligados, cada um com o motivo", async () => {
    // «Propostas em curso» é a única Lista da Pasta «Propostas».
    await abrirArvore();
    await waitFor(() => expect(temLinha("lst_propostas")).toBe(true));

    abrirMenuDaLinha("lst_propostas");

    expect(desligado(item("Subir"))).toBe(true);
    expect(item("Subir").getAttribute("title")).toBe("Já está no topo.");
    expect(desligado(item("Descer"))).toBe(true);
    expect(item("Descer").getAttribute("title")).toBe("Já está no fim.");
  });

  it("WP2 e U-043: o ⋯ do Espaço tem «Configurações», «Acessos», «Copiar link», «Arquivar», a ordem e, no fim, «Enviar à lixeira»; o de Pasta, Subpasta e Lista ganha «Mover para…» depois do link", async () => {
    // Segunda passada (U-043): o ⋯ do Espaço tinha só «Configurações», «Subir» e «Descer».
    const { pasta: P, alfa } = pastaComTresListas();
    const sub = pasta("Sub A", P, "folder");
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    expect(nomes(abrirMenuDaLinha("spc_com"))).toEqual(["Configurações", "Acessos", "Copiar link", "Arquivar", "Subir", "Descer", "Enviar à lixeira"]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    cleanup();
    const comMover = ["Configurações", "Acessos", "Copiar link", "Mover para…", "Arquivar", "Subir", "Descer", "Enviar à lixeira"];
    await abrirArvore();
    expect(nomes(abrirMenuDaLinha(P))).toEqual(comMover);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    cleanup();
    await abrirArvore();
    expect(nomes(abrirMenuDaLinha(sub))).toEqual(comMover);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    cleanup();
    await abrirArvore();
    expect(nomes(abrirMenuDaLinha(alfa))).toEqual(comMover);
    // A destrutiva no fim, depois de um separador, em vermelho; todo item tem ícone.
    const lixeira = item("Enviar à lixeira");
    expect(lixeira.getAttribute("data-destrutivo")).toBe("true");
    expect(lixeira.closest("li")?.previousElementSibling?.getAttribute("role")).toBe("separator");
    for (const opcao of screen.getAllByRole("menuitem")) expect(opcao.querySelector("svg")).not.toBeNull();
  });

  it("WP2: «Configurações» da linha leva às configurações do contêiner; a ordem vem depois de um separador", async () => {
    const { pasta: P, alfa } = pastaComTresListas();
    const nav = (await import("next/navigation")) as unknown as { __push: ReturnType<typeof vi.fn> };
    nav.__push.mockClear();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    abrirMenuDaLinha(alfa);
    // O separador é um hairline antes de «Subir» (a ordem é outro grupo).
    expect(item("Subir").closest("li")?.previousElementSibling?.getAttribute("role")).toBe("separator");
    fireEvent.click(item("Configurações"));
    expect(nav.__push).toHaveBeenCalledWith(`/estrutura/listas/${alfa}/configuracoes`);
    expect(screen.queryByRole("menu")).toBeNull();

    abrirMenuDaLinha(P);
    fireEvent.click(item("Configurações"));
    expect(nav.__push).toHaveBeenCalledWith(`/estrutura/pastas/${P}/configuracoes`);
  });

  it("«Descer» no Espaço Comercial manda os Espaços que o Membro alcança, com `pai: null`, e a árvore mostra a ordem nova", async () => {
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    const antes = espacosNaArvore();
    expect(antes.slice(0, 2)).toEqual(["spc_com", "spc_ops"]);

    abrirMenuDaLinha("spc_com");
    fireEvent.click(item("Descer"));

    await waitFor(() => expect(espacosNaArvore().slice(0, 2)).toEqual(["spc_ops", "spc_com"]));
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("reorderContainers");
    expect(chamada?.args[0]).toBe("space");
    expect(chamada?.args[1]).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("Subir e Descer — a fatia visível, a falha e a gravação (EST-06, T-10-50, T-10-51)", () => {
  it("o que a árvore esconde fica no lugar: uma Lista na lixeira entre duas visíveis não entra no pedido nem sai do lugar", async () => {
    // «Ativação» (order 0) e «Piloto de onboarding» (order 1, na lixeira) já moram em fld_ativacao.
    const nova = lista("Nova", "fld_ativacao");
    await abrirArvore();
    await waitFor(() => expect(temLinha("lst_ativacao")).toBe(true));
    expect(temLinha("lst_piloto")).toBe(false);
    expect(filhosDe("fld_ativacao")).toEqual(["lst_ativacao", nova]);

    abrirMenuDaLinha("lst_ativacao");
    fireEvent.click(item("Descer"));

    await waitFor(() => expect(filhosDe("fld_ativacao")).toEqual([nova, "lst_ativacao"]));
    const pedido = servidor.gravar.mock.calls[0]?.[0];
    expect(pedido?.chamadas[0]?.args[2]).toEqual([nova, "lst_ativacao"]);
    // O escondido continua na vaga do meio.
    const grupo = (pedido.copia as DataState).lists.filter((l) => l.parentId === "fld_ativacao").sort((a, b) => a.order - b.order);
    expect(grupo.map((l) => l.id)).toEqual([nova, "lst_piloto", "lst_ativacao"]);
  });

  it("a recusa do servidor vai ao Toast de erro com a frase, e a árvore fica como estava", async () => {
    const { pasta: P, alfa, beta, gama } = pastaComTresListas();
    servidor.recusarCom("Outra pessoa mexeu na ordem desta Pasta.");
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    abrirMenuDaLinha(alfa);
    fireEvent.click(item("Descer"));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Outra pessoa mexeu na ordem desta Pasta.");
    expect(filhosDe(P)).toEqual([alfa, beta, gama]);
  });

  it("durante a gravação a árvore fica aria-busy e os itens de ordem e de mover não permitem um segundo comando", async () => {
    const { pasta: P, alfa, beta, gama } = pastaComTresListas();
    const soltar = servidor.segurar();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    const raiz = linha("spc_com").closest("ul") as HTMLElement;
    expect(raiz.getAttribute("aria-busy")).toBeNull();

    abrirMenuDaLinha(alfa);
    fireEvent.click(item("Descer"));

    await waitFor(() => expect(raiz.getAttribute("aria-busy")).toBe("true"));
    // D-13: a ordem nova já está na tela, antes de o servidor responder; a árvore só fica ocupada.
    expect(filhosDe(P)).toEqual([beta, alfa, gama]);
    abrirMenuDaLinha(beta);
    for (const nome of ["Mover para…", "Subir", "Descer"]) {
      expect(desligado(item(nome))).toBe(true);
      fireEvent.click(item(nome));
    }
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {
      soltar();
    });
    await waitFor(() => expect(raiz.getAttribute("aria-busy")).toBeNull());
    expect(filhosDe(P)).toEqual([beta, alfa, gama]);
  });

  it("«Mostrar arquivados» pede os contêineres inativos ao servidor (Fase 18, D-18-09); «Ocultar arquivados» não pede de novo", async () => {
    const inativos = vi.fn<NonNullable<Transporte["inativos"]>>(async () => ({ tipo: "semRota" }));
    servidor.transporte.inativos = inativos;
    await abrirArvore();
    expect(inativos).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    });
    expect(inativos).toHaveBeenCalledTimes(1);
    expect(inativos).toHaveBeenCalledWith("conteineres", undefined);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ocultar arquivados" }));
    });
    expect(inativos).toHaveBeenCalledTimes(1);
  });

  it("com a Pasta arquivada (aberta por «Mostrar arquivados»), «Subir» e «Descer» ficam desligados com a frase de `recusaDeReordenar`", async () => {
    const { pasta: P, alfa } = pastaComTresListas();
    state.folders.find((f) => f.id === P)!.lifecycle = "arquivado";
    const frase = recusaDeReordenar(state, THIAGO, "list", { type: "folder", id: P });
    expect(frase).toBeTruthy();
    await abrirArvore();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    // Fechamento · Frente B (U-272): a linha da Pasta arquivada diz «arquivada» (era «arquivado» para toda linha).
    const linhaDaPasta = document.getElementById(`arvore-no-${P}`)?.closest("[data-linha-da-arvore]") as HTMLElement;
    expect(within(linhaDaPasta).getByText("arquivada")).toBeTruthy();
    expect(within(linhaDaPasta).queryByText("arquivado")).toBeNull();

    abrirMenuDaLinha(alfa);

    for (const nome of ["Subir", "Descer"]) {
      expect(desligado(item(nome))).toBe(true);
      expect(item(nome).getAttribute("title")).toBe(frase);
    }
  });

  it("o Membro que não administra os Espaços vê «Subir» e «Descer» do Espaço desligados com a frase do domínio (T-10-50)", async () => {
    const frase = recusaDeReordenar(state, JULIA, "space", null);
    expect(frase).toBeTruthy();
    await abrirArvore(JULIA);
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));

    abrirMenuDaLinha("spc_com");

    for (const nome of ["Subir", "Descer"]) {
      expect(desligado(item(nome))).toBe(true);
      expect(item(nome).getAttribute("title")).toBe(frase);
    }
    fireEvent.click(item("Descer"));
    expect(servidor.gravar).not.toHaveBeenCalled();
  });

  it("a Pasta Meus negócios e as Listas dela ganham «⋯» como qualquer outra, com «Subir», «Descer» e «Mover para…» (15-41)", async () => {
    montarMeusNegocios();
    await abrirArvore();
    await waitFor(() => expect(temLinha(MEUS_NEGOCIOS_ID)).toBe(true));

    expect(within(linha(MEUS_NEGOCIOS_ID)).queryByRole("button", { name: /^Ações de / })).not.toBeNull();
    const dela = state.lists.filter((l) => l.parentId === MEUS_NEGOCIOS_ID && temLinha(l.id));
    expect(dela.length).toBeGreaterThan(0);
    for (const l of dela) expect(within(linha(l.id)).queryByRole("button", { name: /^Ações de / })).not.toBeNull();

    expect(nomes(abrirMenuDaLinha(MEUS_NEGOCIOS_ID))).toEqual(expect.arrayContaining(["Subir", "Descer", "Mover para…"]));
  });

  it("o Convidado vê a árvore inerte como hoje: nenhuma linha tem «⋯»", async () => {
    const ALFA = lista("Alfa", pasta("Origem A"));
    for (const [resourceType, resourceId] of [["space", "spc_com"], ["list", ALFA]] as const) {
      state.grants.push({
        id: `gr_teste_${resourceId}`,
        workspaceId: state.workspace.id,
        subjectKind: "member",
        subjectId: BEATRIZ,
        action: "ver",
        resourceType,
        resourceId,
        scope: "subarvore",
        origin: "compartilhamento",
        grantedBy: THIAGO,
        grantedAt: new Date().toISOString(),
      });
    }
    montar(<AppShell>{null}</AppShell>, BEATRIZ);
    const painel = await screen.findByRole("complementary", { name: "Navegação" });
    await waitFor(() => expect(within(painel).getByText("Alfa")).toBeTruthy());

    expect(within(painel).queryAllByRole("button", { name: /^Ações de / })).toHaveLength(0);
  });
});

describe("A árvore em telas sem hover (A7)", () => {
  it("o «+» e o «⋯» de cada linha ficam sempre visíveis sob `(hover: none)`", async () => {
    const { pasta: P, alfa } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    // WP2: o «+» da Lista cria UMA coisa (a Tarefa): é um botão direto, não um menu de uma linha.
    const mais = within(linha(alfa)).getByRole("button", { name: "Criar Tarefa em Alfa" }).closest("span.shrink-0");
    const acoes = within(linha(alfa)).getByRole("button", { name: "Ações de Alfa" }).closest("span.shrink-0");
    // A Pasta cria Lista ou Subpasta: segue sendo menu.
    const maisDaPasta = within(linha(P)).getByRole("button", { name: "Criar dentro de Origem A" }).closest("span.shrink-0");
    for (const envoltorio of [mais, acoes, maisDaPasta]) {
      expect(envoltorio?.className).toContain("[@media(hover:none)]:opacity-100");
      // Continua escondido sem hover nem foco quando há ponteiro.
      expect(envoltorio?.className).toContain("opacity-0");
      // WP2: e sem largura em repouso (`.arvore-acao`): o nome usa a linha toda.
      expect(envoltorio?.className).toContain("arvore-acao");
    }
  });
});

describe("WP2 — a linha da árvore", () => {
  it("o nome é TextoTruncado (o título inteiro quando corta), o ícone mora numa caixa fixa e o cadeado diz «privada» ao leitor de tela", async () => {
    const { alfa } = pastaComTresListas();
    // Privada, com a concessão direta de quem olha (B38a: sem ela a Lista nem aparece).
    state.lists.find((l) => l.id === alfa)!.isPrivate = true;
    state.grants.push({
      id: "gr_teste_privada",
      workspaceId: state.workspace.id,
      subjectKind: "member",
      subjectId: THIAGO,
      action: "ver",
      resourceType: "list",
      resourceId: alfa,
      scope: "subarvore",
      origin: "compartilhamento",
      grantedBy: THIAGO,
      grantedAt: new Date().toISOString(),
    });
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    const link = document.getElementById(`arvore-no-${alfa}`)!;
    expect(link.querySelector(".texto-truncado")?.textContent).toBe("Alfa");
    expect(link.textContent).toContain(", Lista privada");
    // O desenho do ícone vem pelo `Icone` (traço 1,5), dentro de uma caixa que não encolhe.
    const caixa = link.firstElementChild as HTMLElement;
    expect(caixa.className).toContain("shrink-0");
    expect(caixa.querySelector("svg")?.getAttribute("stroke-width")).toBe("1.5");
  });

  it("o «+» direto da Lista leva à nova Tarefa da própria Lista", async () => {
    const { alfa } = pastaComTresListas();
    const nav = (await import("next/navigation")) as unknown as { __push: ReturnType<typeof vi.fn> };
    nav.__push.mockClear();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));

    fireEvent.click(within(linha(alfa)).getByRole("button", { name: "Criar Tarefa em Alfa" }));
    expect(nav.__push).toHaveBeenCalledWith(`/estrutura/listas/${alfa}?nova-tarefa=1`);
  });

  it("o Espaço aberto é a página atual na árvore (aria-current; WP2: antes nenhuma linha da árvore o tinha)", async () => {
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    expect(document.getElementById("arvore-no-spc_com")?.getAttribute("aria-current")).toBe("page");
    expect(document.getElementById("arvore-no-spc_ops")?.getAttribute("aria-current")).toBeNull();
  });
});

describe("A página da Pasta e da Subpasta (D-10, A8-bis, F2)", () => {
  async function montarPagina(pastaId: string, memberId = THIAGO) {
    const params = Promise.resolve({ pasta: pastaId });
    await act(async () => {
      render(
        <StoreProvider
          sessao={{ memberId }}
          estadoInicial={{ data: state, revisao: 1, ordens: ordensDeTodasAsColecoes(state) }}
          transporte={servidor.transporte}
        >
          <Suspense fallback="carregando">
            <PastaPage params={params} />
          </Suspense>
          <MoverConteinerDialog />
        </StoreProvider>,
      );
    });
  }

  const idsDeListas = (): string[] =>
    screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href") ?? "")
      .filter((h) => h.startsWith("/estrutura/listas/"))
      .map((h) => h.replace("/estrutura/listas/", ""));

  const idsDePastas = (): string[] =>
    screen
      .getAllByRole("link")
      .map((a) => a.getAttribute("href") ?? "")
      .filter((h) => h.startsWith("/estrutura/pastas/") && !h.endsWith("/configuracoes"))
      .map((h) => h.replace("/estrutura/pastas/", ""));

  it("mostra as Listas e as Subpastas na ordem gravada (inverter `order` inverte a página)", async () => {
    const { pasta: P, alfa, beta, gama } = pastaComTresListas();
    const s1 = pasta("Sub 1", P, "folder");
    const s2 = pasta("Sub 2", P, "folder");
    state.lists.find((l) => l.id === alfa)!.order = 2;
    state.lists.find((l) => l.id === gama)!.order = 0;
    state.folders.find((f) => f.id === s1)!.order = 1;
    state.folders.find((f) => f.id === s2)!.order = 0;

    await montarPagina(P);

    expect(idsDeListas()).toEqual([gama, beta, alfa]);
    expect(idsDePastas()).toEqual([s2, s1]);
  });

  // WP4 — o ⋯ do cabeçalho é o "Ações" do `AcoesDoCabecalho`: Acessos, Mover para…, as sprints e o ciclo
  // de vida, com Enviar à lixeira no fim (era «Mais ações», só com «Mover para…»).
  const ITENS_DO_CABECALHO_DA_PASTA = ["Acessos", "Mover para…", "Habilitar sprints…", "Arquivar", "Enviar à lixeira"];

  it("«Ações» vem depois de «Configurações» e de «Criar» e «Mover para…» abre o diálogo da Pasta", async () => {
    const { pasta: P } = pastaComTresListas();
    await montarPagina(P);

    const configuracoes = screen.getByRole("link", { name: /Configurações/ });
    const criar = screen.getByRole("button", { name: "Criar nesta Pasta" });
    const mais = screen.getByRole("button", { name: "Ações" });
    expect(configuracoes.compareDocumentPosition(criar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(criar.compareDocumentPosition(mais) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(mais.className).toContain("btn-icone");

    fireEvent.click(mais);
    expect(nomes(screen.getAllByRole("menuitem"))).toEqual(ITENS_DO_CABECALHO_DA_PASTA);
    // A destrutiva vem no fim, separada e em vermelho.
    expect(item("Enviar à lixeira").getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(item("Mover para…"));

    expect(await screen.findByRole("dialog", { name: "Mover “Origem A”" })).toBeTruthy();
    expect((await enderecoAtual()).get("mover")).toBe(P);
  });

  it("a Subpasta também tem «Ações»", async () => {
    const { pasta: P } = pastaComTresListas();
    const sub = pasta("Sub A", P, "folder");
    await montarPagina(sub);

    fireEvent.click(screen.getByRole("button", { name: "Ações" }));

    expect(nomes(screen.getAllByRole("menuitem"))).toEqual(ITENS_DO_CABECALHO_DA_PASTA);
  });

  it("o Membro que não administra vê «Mover para…» desligado com a frase de `containerAdminRefusal`", async () => {
    const { pasta: P } = pastaComTresListas();
    const frase = containerAdminRefusal(state, JULIA, "folder", P);
    expect(frase).toBeTruthy();
    await montarPagina(P, JULIA);

    fireEvent.click(screen.getByRole("button", { name: "Ações" }));

    expect(desligado(item("Mover para…"))).toBe(true);
    expect(item("Mover para…").getAttribute("title")).toBe(frase);
    fireEvent.click(item("Mover para…"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a Pasta Meus negócios tem «Ações» como qualquer Pasta (15-41)", async () => {
    montarMeusNegocios();
    await montarPagina(MEUS_NEGOCIOS_ID);

    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    expect(nomes(screen.getAllByRole("menuitem"))).toEqual(ITENS_DO_CABECALHO_DA_PASTA);
    expect(screen.getByRole("button", { name: "Criar nesta Pasta" })).toBeTruthy();
  });

  it("EST-06: «Descer» na primeira Lista troca a ordem na árvore e na página da Pasta, no mesmo estado", async () => {
    const { pasta: P, alfa, beta, gama } = pastaComTresListas();
    const params = Promise.resolve({ pasta: P });
    await act(async () => {
      montar(
        <>
          <AppShell>{null}</AppShell>
          <div data-testid="pagina">
            <Suspense fallback="carregando">
              <PastaPage params={params} />
            </Suspense>
          </div>
        </>,
      );
    });
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    const pagina = screen.getByTestId("pagina");
    const naPagina = (): string[] =>
      within(pagina)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href") ?? "")
        .filter((h) => h.startsWith("/estrutura/listas/"))
        .map((h) => h.replace("/estrutura/listas/", ""));
    expect(filhosDe(P)).toEqual([alfa, beta, gama]);
    expect(naPagina()).toEqual([alfa, beta, gama]);

    abrirMenuDaLinha(alfa);
    fireEvent.click(item("Descer"));

    await waitFor(() => expect(filhosDe(P)).toEqual([beta, alfa, gama]));
    expect(naPagina()).toEqual([beta, alfa, gama]);
  });
});

/** Um Documento no estado de teste, sob o pai dado, na ordem de criação. */
const documento = (titulo: string, parentId: string, parentType: "space" | "folder" = "space"): string => {
  const r = createDoc(state, THIAGO, { title: titulo, parentType, parentId });
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
};

/** O «+» da linha: abre o menu «Criar dentro de …» e devolve os itens. */
function abrirMais(id: string): HTMLElement[] {
  fireEvent.click(within(linha(id)).getByRole("button", { name: /^Criar dentro de / }));
  return screen.queryAllByRole("menuitem");
}

describe("Documento na árvore (19-06, D-19-10, D-19-12) — o traçador", () => {
  it("o «+» do Espaço oferece Lista, Pasta e Documento; «Documento» abre o diálogo de um só campo", async () => {
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));

    expect(nomes(abrirMais("spc_com"))).toEqual(["Lista", "Pasta", "Documento"]);
    fireEvent.click(item("Documento"));

    expect((await enderecoAtual()).get("criar")).toBe("documento:space:spc_com");
    // O diálogo de um campo no corpo declara `modo="formulario"` (passada de UI, MD7): papel `dialog`, não `alertdialog`.
    await screen.findByRole("dialog", { name: "Novo Documento" });
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.getByLabelText(/^Título/).getAttribute("maxlength")).toBe("120");
    // O diálogo de contêiner não abre para `documento`.
    expect(screen.queryByRole("dialog", { name: /^Criar / })).toBeNull();
  });

  it("confirmar grava `createDoc`, põe o Documento na árvore depois das Pastas e das Listas e vai para o endereço dele", async () => {
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    abrirMais("spc_com");
    fireEvent.click(item("Documento"));
    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Ata da reunião" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await screen.findByText("Documento criado: Ata da reunião.");
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("createDoc");
    expect(chamada?.args).toEqual([{ title: "Ata da reunião", parentType: "space", parentId: "spc_com" }]);

    const links = [...document.querySelectorAll<HTMLAnchorElement>("a[href^='/estrutura/documentos/']")];
    expect(links).toHaveLength(1);
    const link = links[0]!;
    expect(link.getAttribute("title")).toBe("Ata da reunião");
    expect(link.textContent).toContain("Ata da reunião");
    const id = link.id.replace("arvore-no-", "");
    expect(link.getAttribute("href")).toBe(`/estrutura/documentos/${id}`);

    // Pastas, depois Listas, depois Documentos.
    const filhos = filhosDe("spc_com");
    expect(filhos.at(-1)).toBe(id);
    expect(filhos.indexOf("fld_propostas")).toBeLessThan(filhos.indexOf(id));
    expect(filhos.indexOf("lst_prospeccao")).toBeLessThan(filhos.indexOf(id));

    await waitFor(async () => expect(await navegacoes()).toContain(`/estrutura/documentos/${id}`));
  });

  it("título vazio: a recusa do domínio fica no diálogo e nada é gravado", async () => {
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    abrirMais("spc_com");
    fireEvent.click(item("Documento"));
    await screen.findByLabelText(/^Título/);
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Dê um título ao Documento.");
    expect(servidor.gravar).not.toHaveBeenCalled();
  });

  it("enquanto o servidor não confirma, a linha do Documento é «Salvando…», sem link; depois ganha o link", async () => {
    const soltar = servidor.segurar();
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    abrirMais("spc_com");
    fireEvent.click(item("Documento"));
    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Ata da reunião" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(servidor.gravar).toHaveBeenCalledTimes(1));
    const salvando = await waitFor(() => {
      const achado = [...document.querySelectorAll<HTMLElement>("[aria-busy='true']")].find((el) => el.textContent?.includes("Ata da reunião"));
      if (!achado) throw new Error("a linha «Salvando…» ainda não está na árvore");
      return achado;
    });
    expect(salvando.getAttribute("title")).toBe("Salvando…");
    expect(document.querySelector("a[href^='/estrutura/documentos/']")).toBeNull();

    soltar();
    await waitFor(() => expect(document.querySelector("a[href^='/estrutura/documentos/']")).not.toBeNull());
  });

  it("os Documentos saem na ordem gravada, e um estado sem a coleção `docs` não quebra a árvore (A9)", async () => {
    const segundo = documento("Segundo", "spc_com");
    const primeiro = documento("Primeiro", "spc_com");
    state.docs.find((d) => d.id === segundo)!.order = 5;
    state.docs.find((d) => d.id === primeiro)!.order = 1;
    await abrirArvore();
    await waitFor(() => expect(temLinha(primeiro)).toBe(true));
    expect(filhosDe("spc_com").slice(-2)).toEqual([primeiro, segundo]);
    cleanup();

    // Uma api sem a coleção: a web nova lê `data.docs ?? []`.
    delete (state as { docs?: unknown }).docs;
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    expect(document.querySelector("a[href^='/estrutura/documentos/']")).toBeNull();
  });
});

describe("Documento na Pasta e na Subpasta — árvore e páginas (19-06, D-19-10, D-19-12)", () => {
  async function montarPagina(pastaId: string) {
    const params = Promise.resolve({ pasta: pastaId });
    await act(async () => {
      render(
        <StoreProvider
          sessao={{ memberId: THIAGO }}
          estadoInicial={{ data: state, revisao: 1, ordens: ordensDeTodasAsColecoes(state) }}
          transporte={servidor.transporte}
        >
          <Suspense fallback="carregando">
            <PastaPage params={params} />
          </Suspense>
        </StoreProvider>,
      );
    });
  }

  const linksDeDocumentos = (): string[] =>
    [...document.querySelectorAll<HTMLAnchorElement>("a[href^='/estrutura/documentos/']")].map((a) => a.getAttribute("href")!.replace("/estrutura/documentos/", ""));

  it("o «+» da Pasta tem Lista, Subpasta e Documento; o da Subpasta, Lista e Documento", async () => {
    await abrirArvore();
    await waitFor(() => expect(temLinha("fld_clientes")).toBe(true));

    expect(nomes(abrirMais("fld_clientes"))).toEqual(["Lista", "Subpasta", "Documento"]);
    fireEvent.click(item("Documento"));
    expect((await enderecoAtual()).get("criar")).toBe("documento:folder:fld_clientes");
    cleanup();
    await limparEndereco();

    await abrirArvore();
    await waitFor(() => expect(temLinha("fld_ativacao")).toBe(true));
    expect(nomes(abrirMais("fld_ativacao"))).toEqual(["Lista", "Documento"]);
    fireEvent.click(item("Documento"));
    expect((await enderecoAtual()).get("criar")).toBe("documento:folder:fld_ativacao");
  });

  it("os Documentos de uma Pasta e de uma Subpasta vêm depois das Subpastas e das Listas, na ordem gravada", async () => {
    const p = pasta("Origem A");
    const sub = pasta("Sub A", p, "folder");
    const l = lista("Lista A", p);
    const d2 = documento("Segundo", p, "folder");
    const d1 = documento("Primeiro", p, "folder");
    state.docs.find((d) => d.id === d2)!.order = 7;
    state.docs.find((d) => d.id === d1)!.order = 3;
    const ds = documento("Da subpasta", sub, "folder");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d1)).toBe(true));

    expect(filhosDe(p)).toEqual([sub, l, d1, d2]);
    expect(filhosDe(sub)).toEqual([ds]);
  });

  it("a árvore inerte do Convidado não tem «+» em nenhuma linha", async () => {
    const p = pasta("Origem A");
    documento("Visto", p, "folder");
    for (const [resourceType, resourceId] of [["space", "spc_com"], ["folder", p]] as const) {
      state.grants.push({
        id: `gr_teste_${resourceId}`,
        workspaceId: state.workspace.id,
        subjectKind: "member",
        subjectId: BEATRIZ,
        action: "ver",
        resourceType,
        resourceId,
        scope: "subarvore",
        origin: "compartilhamento",
        grantedBy: THIAGO,
        grantedAt: new Date().toISOString(),
      });
    }
    montar(<AppShell>{null}</AppShell>, BEATRIZ);
    const painel = await screen.findByRole("complementary", { name: "Navegação" });
    await waitFor(() => expect(within(painel).getByText("Visto")).toBeTruthy());
    expect(within(painel).queryAllByRole("button", { name: /^Criar dentro de / })).toHaveLength(0);
  });

  it("página da Pasta: «Criar nesta Pasta» tem Lista, Subpasta e Documento, e a seção «Documentos» vem depois das Subpastas", async () => {
    const p = pasta("Origem A");
    lista("Lista A", p);
    const d = documento("Ata", p, "folder");
    await montarPagina(p);

    fireEvent.click(screen.getByRole("button", { name: "Criar nesta Pasta" }));
    expect(nomes(screen.getAllByRole("menuitem"))).toEqual(["Lista", "Subpasta", "Documento"]);
    fireEvent.click(item("Documento"));
    expect((await enderecoAtual()).get("criar")).toBe(`documento:folder:${p}`);

    expect(linksDeDocumentos()).toEqual([d]);
    const subpastas = screen.getByText("Subpastas");
    const documentos = screen.getByText("Documentos");
    expect(subpastas.compareDocumentPosition(documentos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("página da Subpasta: o botão «Nova Lista» do cabeçalho virou o menu «Criar nesta Subpasta», e a seção «Documentos» vem depois das Listas", async () => {
    const p = pasta("Origem A");
    const sub = pasta("Sub A", p, "folder");
    lista("Lista da sub", sub);
    const d = documento("Ata da sub", sub, "folder");
    await montarPagina(sub);

    expect(screen.queryByRole("button", { name: "Nova Lista" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Criar nesta Subpasta" }));
    expect(nomes(screen.getAllByRole("menuitem"))).toEqual(["Lista", "Documento"]);
    fireEvent.click(item("Documento"));
    expect((await enderecoAtual()).get("criar")).toBe(`documento:folder:${sub}`);

    expect(linksDeDocumentos()).toEqual([d]);
    const listas = screen.getByText("Listas");
    const documentos = screen.getByText("Documentos");
    expect(listas.compareDocumentPosition(documentos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a Subpasta vazia diz «Crie uma Lista para começar.» e a seção «Documentos» «Nenhum Documento aqui.»", async () => {
    const p = pasta("Origem A");
    const sub = pasta("Sub A", p, "folder");
    await montarPagina(sub);
    // Depois da fusão com a passada de textos: o vazio da Subpasta é o do colaborador («Crie uma Lista para começar.»; o da
    // Fase 19 dizia «Crie uma Lista ou um Documento pelo botão Criar.»). O Documento segue oferecido pelo «Criar» e pela seção.
    expect(screen.getByText("Crie uma Lista para começar.")).toBeTruthy();
    expect(screen.getByText("Nenhum Documento aqui.")).toBeTruthy();
  });
});

describe("O menu da linha do Documento (19-07, D-19-12) — o traçador: «Enviar à Lixeira»", () => {
  it("«Enviar à Lixeira» grava `trashDoc` com o id, a linha some da árvore e o aviso de sucesso aparece", async () => {
    const d = documento("Ata da reunião", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d)).toBe(true));

    abrirMenuDaLinha(d);
    fireEvent.click(item("Enviar à Lixeira"));

    await screen.findByText("Documento enviado à Lixeira.");
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("trashDoc");
    expect(chamada?.args).toEqual([d]);
    await waitFor(() => expect(temLinha(d)).toBe(false));
  });

  it("a recusa do servidor vai ao Toast de erro e a linha volta", async () => {
    const d = documento("Ata da reunião", "spc_com");
    servidor.recusarCom("Outra pessoa mexeu neste Documento.");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d)).toBe(true));

    abrirMenuDaLinha(d);
    fireEvent.click(item("Enviar à Lixeira"));

    expect((await screen.findByRole("alert")).textContent).toContain("Outra pessoa mexeu neste Documento.");
    await waitFor(() => expect(temLinha(d)).toBe(true));
  });
});

describe("O menu da linha do Documento — completo (19-07, D-19-10, D-19-11, D-19-12)", () => {
  it("o Documento ativo tem, nesta ordem, Renomear, Mover para…, Subir, Descer, Arquivar e Enviar à Lixeira", async () => {
    const d = documento("Ata", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d)).toBe(true));
    expect(nomes(abrirMenuDaLinha(d))).toEqual(["Renomear", "Mover para…", "Subir", "Descer", "Arquivar", "Enviar à Lixeira"]);
  });

  it("«Renomear» e «Mover para…» gravam o parâmetro de URL de cada diálogo", async () => {
    const d = documento("Ata", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d)).toBe(true));

    abrirMenuDaLinha(d);
    fireEvent.click(item("Renomear"));
    expect((await enderecoAtual()).get("renomear-documento")).toBe(d);
    await limparEndereco();

    abrirMenuDaLinha(d);
    fireEvent.click(item("Mover para…"));
    expect((await enderecoAtual()).get("mover-documento")).toBe(d);
    expect(servidor.gravar).not.toHaveBeenCalled();
  });

  it("«Descer» no primeiro de três Documentos grava `reorderDocs` com o pai e a sequência, e a árvore mostra B, A, C", async () => {
    const a = documento("A", "spc_com");
    const b = documento("B", "spc_com");
    const c = documento("C", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(a)).toBe(true));
    expect(filhosDe("spc_com").slice(-3)).toEqual([a, b, c]);

    abrirMenuDaLinha(a);
    fireEvent.click(item("Descer"));

    await waitFor(() => expect(filhosDe("spc_com").slice(-3)).toEqual([b, a, c]));
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("reorderDocs");
    expect(chamada?.args).toEqual([{ type: "space", id: "spc_com" }, [b, a, c]]);
  });

  it("«Subir» no topo e «Descer» no fim vêm desligados com «Já está no topo.» e «Já está no fim.»", async () => {
    const a = documento("A", "spc_com");
    const b = documento("B", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(a)).toBe(true));

    abrirMenuDaLinha(a);
    expect(item("Subir").getAttribute("title")).toBe("Já está no topo.");
    expect(desligado(item("Subir"))).toBe(true);
    expect(desligado(item("Descer"))).toBe(false);
    // O menu aberto fica aberto ao abrir outro: recomeça a árvore para olhar o do último.
    cleanup();
    await abrirArvore();
    await waitFor(() => expect(temLinha(b)).toBe(true));
    abrirMenuDaLinha(b);
    expect(item("Descer").getAttribute("title")).toBe("Já está no fim.");
    expect(desligado(item("Descer"))).toBe(true);
    expect(servidor.gravar).not.toHaveBeenCalled();
  });

  it("durante a gravação os itens de comando do Documento ficam desligados com «Gravando a ordem…»", async () => {
    const a = documento("A", "spc_com");
    documento("B", "spc_com");
    documento("C", "spc_com");
    const soltar = servidor.segurar();
    await abrirArvore();
    await waitFor(() => expect(temLinha(a)).toBe(true));

    abrirMenuDaLinha(a);
    fireEvent.click(item("Descer"));
    await waitFor(() => expect(linha("spc_com").closest("ul")?.getAttribute("aria-busy")).toBe("true"));

    // A está agora no meio (B, A, C): nem o topo nem o fim falam mais alto que a gravação.
    abrirMenuDaLinha(a);
    for (const nome of ["Renomear", "Mover para…", "Subir", "Descer", "Arquivar", "Enviar à Lixeira"]) {
      expect(item(nome).getAttribute("title")).toBe("Gravando a ordem…");
      fireEvent.click(item(nome));
    }
    expect(servidor.gravar).toHaveBeenCalledTimes(1);
    await act(async () => {
      soltar();
    });
  });

  it("«Arquivar» grava `archiveDoc`: com «Mostrar arquivados» desligado a linha some", async () => {
    const d = documento("Ata", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d)).toBe(true));

    abrirMenuDaLinha(d);
    fireEvent.click(item("Arquivar"));

    await screen.findByText("Documento arquivado.");
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("archiveDoc");
    expect(chamada?.args).toEqual([d]);
    await waitFor(() => expect(temLinha(d)).toBe(false));
  });

  it("«Mostrar arquivados» traz o Documento arquivado com o selo e o menu de arquivado; «Restaurar» o devolve ao normal", async () => {
    const d = documento("Ata", "spc_com");
    const arquivado = archiveDoc(state, THIAGO, d);
    if (!arquivado.ok) throw new Error(arquivado.error);
    // A carga normal não traz o arquivado: ele chega pela fatia de `GET /estado/inativos`.
    const completo = state;
    const colecoes = inativosDe(completo, "conteineres");
    const fatia = { colecoes, ordens: ordensDaFatia(ordensDeTodasAsColecoes(completo), colecoes) };
    state = semInativos(completo).estado;
    servidor.transporte.inativos = vi.fn(async () => ({ tipo: "fatia" as const, revisao: 1, sequencia: 0, fatia }));
    await abrirArvore();
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    expect(temLinha(d)).toBe(false);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    });
    await waitFor(() => expect(temLinha(d)).toBe(true));
    expect(linha(d).textContent).toContain("arquivado");
    expect(nomes(abrirMenuDaLinha(d))).toEqual(["Restaurar", "Enviar à Lixeira"]);

    fireEvent.click(item("Restaurar"));
    await screen.findByText("Documento restaurado.");
    const chamada = servidor.gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("restoreDoc");
    expect(chamada?.args).toEqual([d]);
    await waitFor(() => expect(linha(d).textContent).not.toContain("arquivado"));
    expect(nomes(abrirMenuDaLinha(d))).toContain("Arquivar");
  });

  it("o Documento sob a Pasta arquivada (aberta por «Mostrar arquivados») tem cada item desligado com a frase do domínio, e nada é gravado", async () => {
    // Quem não constrói (o Convidado) tem a árvore inerte; o que desliga os itens aqui é o pai fora de uso, que o domínio recusa.
    const p = pasta("Origem A");
    const a = documento("A", p, "folder");
    documento("B", p, "folder");
    state.folders.find((f) => f.id === p)!.lifecycle = "arquivado";
    const edicao = recusaDeEditarDoc(state, THIAGO, a);
    const ordem = recusaDeReordenarDocs(state, THIAGO, { type: "folder", id: p });
    expect(edicao).toBe("Este Documento está arquivado ou na lixeira: restaure-o antes de editar.");
    expect(ordem).toBe("Esta Pasta não está ativa.");
    await abrirArvore();
    fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    await waitFor(() => expect(temLinha(a)).toBe(true));

    abrirMenuDaLinha(a);
    expect(item("Renomear").getAttribute("title")).toBe(edicao);
    expect(item("Mover para…").getAttribute("title")).toBe(edicao);
    expect(item("Subir").getAttribute("title")).toBe(ordem);
    expect(item("Descer").getAttribute("title")).toBe(ordem);
    // Arquivar e lixeira seguem o ciclo do próprio Documento, que o domínio aceita sob pai arquivado.
    expect(recusaDoCicloDoDoc(state, THIAGO, a)).toBeUndefined();
    expect(desligado(item("Arquivar"))).toBe(false);
    fireEvent.click(item("Renomear"));
    expect(servidor.gravar).not.toHaveBeenCalled();
  });

  it("a árvore inerte do Convidado não tem menu na linha do Documento", async () => {
    const d = documento("Visto", "spc_com");
    state.grants.push({
      id: "gr_teste_doc",
      workspaceId: state.workspace.id,
      subjectKind: "member",
      subjectId: BEATRIZ,
      action: "ver",
      resourceType: "space",
      resourceId: "spc_com",
      scope: "subarvore",
      origin: "compartilhamento",
      grantedBy: THIAGO,
      grantedAt: new Date().toISOString(),
    });
    montar(<AppShell>{null}</AppShell>, BEATRIZ);
    const painel = await screen.findByRole("complementary", { name: "Navegação" });
    await waitFor(() => expect(within(painel).getByText("Visto")).toBeTruthy());
    expect(within(linha(d)).queryByRole("button", { name: /^Ações de / })).toBeNull();
  });

  it("os diálogos de renomear e mover abrem pela casca, fora do painel, com o título atual", async () => {
    const d = documento("Ata", "spc_com");
    await abrirArvore();
    await waitFor(() => expect(temLinha(d)).toBe(true));

    abrirMenuDaLinha(d);
    fireEvent.click(item("Renomear"));
    const campo = (await screen.findByLabelText(/^Título/)) as HTMLInputElement;
    expect(campo.value).toBe("Ata");
    fireEvent.change(campo, { target: { value: "Ata final" } });
    fireEvent.click(screen.getByRole("button", { name: "Renomear" }));
    await screen.findByText("Documento renomeado: Ata final.");
    await waitFor(() => expect(linha(d).textContent).toContain("Ata final"));
    expect(servidor.gravar.mock.calls[0]?.[0]?.chamadas[0]?.nome).toBe("updateDoc");
  });
});

/* ── Segunda passada · G4 ─────────────────────────────────────────────────── */

/**
 * Os casos da segunda passada montam a casca inteira e fazem vários gestos: com a máquina carregada (a suíte
 * inteira, outros processos), passam dos 5 s padrão. O prazo é só deles (a nota do WP2 sobre a casca já previa
 * um prazo por arquivo se a lentidão voltasse).
 */
const PRAZO_DA_CASCA = { timeout: 20_000 } as const;

describe("U-043 — o ⋯ da linha faz o que o cabeçalho faz: Acessos, Copiar link e o ciclo de vida, com os diálogos fora da árvore", PRAZO_DA_CASCA, () => {
  it("«Acessos» abre o diálogo de Acessos do contêiner, fora do painel que rola", async () => {
    const { alfa } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    abrirMenuDaLinha(alfa);
    fireEvent.click(item("Acessos"));
    const dialogo = await screen.findByRole("dialog", { name: "Acessos · Lista Alfa" });
    // Lei 2: o diálogo não mora dentro do painel da árvore (que rola).
    expect(screen.getByRole("complementary", { name: "Navegação" }).contains(dialogo)).toBe(false);
  });

  it("«Arquivar» numa Lista vazia arquiva no clique, avisa e a linha sai da árvore, com o foco na vizinha", async () => {
    const { alfa, beta } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    abrirMenuDaLinha(alfa);
    await act(async () => {
      fireEvent.click(item("Arquivar"));
    });
    await waitFor(() => expect(screen.getByText("Lista arquivada.")).toBeTruthy());
    // Arquivada e sem "Mostrar arquivados", a linha sai da árvore.
    await waitFor(() => expect(temLinha(alfa)).toBe(false));
    // Revisão do U-043: o ⋯ que tinha o foco saiu com a linha; o foco vai à linha seguinte, não ao <body>.
    expect(document.activeElement).toBe(document.getElementById(`arvore-no-${beta}`));
  });

  it("«Arquivar» numa Pasta com Listas confirma antes, dizendo quanto vai junto; «Enviar à lixeira» também confirma; o foco vai à vizinha à vista", async () => {
    const { pasta: P } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(P)).toBe(true));
    // A vizinha da Pasta é a linha depois dela que não mora dentro dela: as Listas da Pasta saem junto.
    const depoisDaPasta = alvoDepoisDe(P);
    expect(depoisDaPasta).toBeTruthy();
    abrirMenuDaLinha(P);
    fireEvent.click(item("Arquivar"));
    const confirmacao = await screen.findByRole("alertdialog", { name: "Arquivar a Pasta “Origem A”?" });
    expect(confirmacao.textContent).toContain("3 Listas");
    await act(async () => {
      fireEvent.click(within(confirmacao).getByRole("button", { name: "Arquivar" }));
    });
    await waitFor(() => expect(screen.getByText("Pasta arquivada. 3 Listas ficaram arquivadas.")).toBeTruthy());
    await waitFor(() => expect(temLinha(P)).toBe(false));
    expect(document.activeElement).toBe(depoisDaPasta);

    cleanup();
    state = buildSeed();
    const { alfa, beta } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    abrirMenuDaLinha(alfa);
    fireEvent.click(item("Enviar à lixeira"));
    const lixeira = await screen.findByRole("alertdialog", { name: "Enviar a Lista “Alfa” à lixeira?" });
    await act(async () => {
      fireEvent.click(within(lixeira).getByRole("button", { name: "Enviar à lixeira" }));
    });
    await waitFor(() => expect(screen.getByText("Lista enviada à lixeira.")).toBeTruthy());
    await waitFor(() => expect(temLinha(alfa)).toBe(false));
    expect(document.activeElement).toBe(document.getElementById(`arvore-no-${beta}`));
  });

  it("revisão do U-043: sem linha depois, o foco vai à anterior; a linha que fica à vista («Mostrar arquivados») guarda o foco no ⋯ dela", async () => {
    const { beta } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(beta)).toBe(true));
    // A última linha da árvore não tem vizinha depois: o foco vai à de cima.
    const alvos = [...document.querySelectorAll<HTMLElement>("[data-alvo-da-linha]")];
    const ultima = alvos.at(-1) as HTMLElement;
    const deCima = alvos.at(-2) as HTMLElement;
    const id = ultima.id.replace("arvore-no-", "");
    abrirMenuDaLinha(id);
    await act(async () => {
      fireEvent.click(item("Arquivar"));
    });
    // Com Tarefas dentro, Arquivar confirma antes.
    const confirmacao = screen.queryByRole("alertdialog");
    if (confirmacao) {
      await act(async () => {
        fireEvent.click(within(confirmacao).getByRole("button", { name: "Arquivar" }));
      });
    }
    await waitFor(() => expect(temLinha(id)).toBe(false));
    expect(document.activeElement).toBe(deCima);

    // Com "Mostrar arquivados", a linha arquivada fica à vista: o foco fica no ⋯ dela, onde o menu o devolveu.
    fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    await waitFor(() => expect(temLinha(id)).toBe(true));
    const acoesDeBeta = within(linha(beta)).getByRole("button", { name: "Ações de Beta" });
    fireEvent.click(acoesDeBeta);
    await act(async () => {
      fireEvent.click(item("Arquivar"));
    });
    await waitFor(() => expect(screen.getAllByText("Lista arquivada.").length).toBeGreaterThan(0));
    expect(temLinha(beta)).toBe(true);
    expect(document.activeElement).toBe(acoesDeBeta);
  });

  it("quem não administra vê «Arquivar» e «Enviar à lixeira» desligados com a frase do domínio", async () => {
    await abrirArvore(JULIA);
    await waitFor(() => expect(temLinha("spc_com")).toBe(true));
    abrirMenuDaLinha("spc_com");
    expect(desligado(item("Arquivar"))).toBe(true);
    expect(item("Arquivar").getAttribute("title")).toBe(containerAdminRefusal(state, JULIA, "space", "spc_com"));
    expect(desligado(item("Enviar à lixeira"))).toBe(true);
  });

  it("«Copiar link» copia o endereço inteiro da página do contêiner e avisa", async () => {
    const escrever = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    try {
      const { alfa } = pastaComTresListas();
      await abrirArvore();
      await waitFor(() => expect(temLinha(alfa)).toBe(true));
      abrirMenuDaLinha(alfa);
      await act(async () => {
        fireEvent.click(item("Copiar link"));
      });
      expect(escrever).toHaveBeenCalledWith(`${window.location.origin}/estrutura/listas/${alfa}`);
      await waitFor(() => expect(screen.getByText("Link copiado.")).toBeTruthy());
    } finally {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});

describe("U-004 — a árvore tem um ponto de Tab só, e as setas andam nela", PRAZO_DA_CASCA, () => {
  const links = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("[data-alvo-da-linha]")];
  const naOrdemDoTab = (): HTMLElement[] => links().filter((el) => el.tabIndex === 0);

  it("só a linha da página aberta entra no Tab, com o «+» e o «⋯» dela; as setas de recolher saem do Tab", async () => {
    const { alfa } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    await waitFor(() => expect(naOrdemDoTab()).toHaveLength(1));
    expect(naOrdemDoTab()[0]?.id).toBe("arvore-no-spc_com");
    expect(within(linha("spc_com")).getByRole("button", { name: "Ações de Comercial" }).tabIndex).toBe(0);
    expect(within(linha(alfa)).getByRole("button", { name: "Ações de Alfa" }).tabIndex).toBe(-1);
    expect(within(linha(alfa)).getByRole("button", { name: "Criar Tarefa em Alfa" }).tabIndex).toBe(-1);
    for (const seta of document.querySelectorAll<HTMLElement>("[data-seta-da-linha]")) expect(seta.tabIndex).toBe(-1);
  });

  it("para baixo e para cima andam entre as linhas, e a da vez passa a ser a que tem o foco", async () => {
    const { alfa } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    const comercial = document.getElementById("arvore-no-spc_com") as HTMLElement;
    comercial.focus();
    const seguinte = links()[links().indexOf(comercial) + 1] as HTMLElement;
    fireEvent.keyDown(comercial, { key: "ArrowDown" });
    expect(document.activeElement).toBe(seguinte);
    await waitFor(() => expect(naOrdemDoTab()).toEqual([seguinte]));
    fireEvent.keyDown(seguinte, { key: "ArrowUp" });
    expect(document.activeElement).toBe(comercial);
    fireEvent.keyDown(comercial, { key: "End" });
    expect(document.activeElement).toBe(links().at(-1));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Home" });
    expect(document.activeElement).toBe(links()[0]);
  });

  it("a seta para a esquerda recolhe a linha aberta e, recolhida, sobe ao pai; a para a direita abre e desce ao primeiro filho", async () => {
    const { pasta: P, alfa } = pastaComTresListas();
    await abrirArvore();
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    const daPasta = document.getElementById(`arvore-no-${P}`) as HTMLElement;
    daPasta.focus();
    fireEvent.keyDown(daPasta, { key: "ArrowLeft" });
    await waitFor(() => expect(temLinha(alfa)).toBe(false));
    expect(document.activeElement).toBe(daPasta);
    fireEvent.keyDown(daPasta, { key: "ArrowRight" });
    await waitFor(() => expect(temLinha(alfa)).toBe(true));
    fireEvent.keyDown(daPasta, { key: "ArrowRight" });
    expect(document.activeElement).toBe(document.getElementById(`arvore-no-${filhosDe(P)[0]}`));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(daPasta);
  });

  it("revisão: o Convidado recolhe e abre Espaço e Pasta pelo teclado; sem link, a seta é o alvo da linha no Tab e nas setas", async () => {
    const P = pasta("Origem A");
    const ALFA = lista("Alfa", P);
    for (const [resourceType, resourceId] of [["space", "spc_com"], ["list", ALFA]] as const) {
      state.grants.push({
        id: `gr_teste_${resourceId}`,
        workspaceId: state.workspace.id,
        subjectKind: "member",
        subjectId: BEATRIZ,
        action: "ver",
        resourceType,
        resourceId,
        scope: "subarvore",
        origin: "compartilhamento",
        grantedBy: THIAGO,
        grantedAt: new Date().toISOString(),
      });
    }
    montar(<AppShell>{null}</AppShell>, BEATRIZ);
    const painel = within(await screen.findByRole("complementary", { name: "Navegação" }));
    await waitFor(() => expect(painel.getByText("Alfa")).toBeTruthy());
    // Para o Convidado, o Espaço e a Pasta não têm link: a seta é a única peça deles.
    expect(document.getElementById(`arvore-no-${P}`)).toBeNull();
    const daPasta = painel.getByRole("button", { name: "Recolher Origem A" });

    // Um ponto de Tab só na árvore, num alvo de linha (o nome com link ou a seta).
    const paradas = () => [...document.querySelectorAll<HTMLElement>("[data-alvo-da-linha], [data-seta-da-linha]")].filter((el) => el.tabIndex === 0);
    await waitFor(() => expect(paradas()).toHaveLength(1));
    daPasta.focus();
    await waitFor(() => expect(paradas()).toEqual([daPasta]));

    // A esquerda recolhe, e o foco fica na seta; a direita abre e, aberta, desce ao primeiro filho.
    fireEvent.keyDown(daPasta, { key: "ArrowLeft" });
    await waitFor(() => expect(painel.queryByText("Alfa")).toBeNull());
    expect(daPasta.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(daPasta);
    fireEvent.keyDown(daPasta, { key: "ArrowRight" });
    await waitFor(() => expect(painel.getByText("Alfa")).toBeTruthy());
    expect(daPasta.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(daPasta, { key: "ArrowRight" });
    expect(document.activeElement).toBe(document.getElementById(`arvore-no-${ALFA}`));
    // Da Lista, a esquerda sobe ao pai: a seta da Pasta, que é o alvo dela.
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(daPasta);
    // E para cima anda até a linha de cima, como no nome.
    fireEvent.keyDown(daPasta, { key: "ArrowUp" });
    expect(document.activeElement).not.toBe(daPasta);
    expect((document.activeElement as HTMLElement).closest("[data-linha-da-arvore]")).not.toBeNull();
  });
});

describe("U-041 — o aviso de criar concorda com o tipo", PRAZO_DA_CASCA, () => {
  it("criar um Espaço avisa «Espaço criado: …» (era «Espaço criada»)", async () => {
    await abrirArvore();
    fireEvent.click(screen.getByRole("button", { name: "Novo Espaço" }));
    const dialogo = await screen.findByRole("dialog", { name: "Criar Espaço" });
    fireEvent.change(within(dialogo).getByRole("textbox", { name: /Nome/ }), { target: { value: "Operações" } });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Criar" }));
    });
    await waitFor(() => expect(screen.getByText("Espaço criado: Operações.")).toBeTruthy());
  });
});
