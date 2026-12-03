// @vitest-environment jsdom
/**
 * Fase 10, 2.6.2 (EST-08) — a página da Lista consome as Visualizações padrão
 * herdadas: as abas vêm de `config.views.disponiveis` (filtradas pela lente) e a
 * Lista abre na inicial do Espaço, a menos que ela tenha uma salva padrão de um
 * tipo que continua à mostra.
 *
 * Molde de `pagina-do-espaco.test.tsx`: `buildSeed()`, `StoreProvider` de
 * verdade, zero rede; o estado é preparado pelas operações do domínio ANTES de
 * montar a página.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { setContainerDefaultViews } from "@n1/dominio/operations/configuration";
import { saveView, setDefaultView } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { List } from "@n1/dominio/types";
import type { Canal } from "@n1/dominio/crm/canais";
import { StoreProvider, useRun } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

/** O caminho que o `usePathname` devolve; um teste de 15-40 o põe sob `/crm/` (onde o espelho vivia). */
let caminho = "/estrutura/listas/x";

/** 15-40: os Canais das tabelas (`GET /canais`) que a página da Lista lê; o teste escolhe quais. */
let canaisDasTabelas: Canal[] = [];
vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: canaisDasTabelas, total: canaisDasTabelas.length } }),
}));

/** O roteador da página: a terceira passada (P3-4) confere o `?visao=` que a seleção regrava. */
const roteador = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => caminho,
  useRouter: () => roteador,
  useSearchParams: () => new URLSearchParams(),
}));

const ESPACO = "spc_com";
const LISTA = "lst_prospeccao";

let state: DataState;
let dono: string;

beforeEach(() => {
  // `CorpoDeTela` mede o corpo com `ResizeObserver`, que o jsdom não traz.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
  caminho = "/estrutura/listas/x";
  canaisDasTabelas = [];
  roteador.replace.mockClear();
  roteador.push.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** O que outro Membro faria no meio da sessão: muda as Visualizações padrão do Espaço com a Lista aberta. */
const mudanca: { valor: Parameters<typeof setContainerDefaultViews>[4] } = { valor: null };
function ControleDoEspaco() {
  const run = useRun();
  return (
    <button type="button" data-testid="muda-o-espaco" onClick={() => run((data, me) => setContainerDefaultViews(data, me, "space", ESPACO, mudanca.valor))}>
      outro Membro muda o Espaço
    </button>
  );
}

function mudarOEspaco(valor: Parameters<typeof setContainerDefaultViews>[4]) {
  mudanca.valor = valor;
  fireEvent.click(screen.getByTestId("muda-o-espaco"));
}

async function montar(listaId: string = LISTA) {
  const transporte: Transporte = {
    gravar: vi.fn(async (pedido) => ({
      tipo: "estado" as const,
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  const params = Promise.resolve({ lista: listaId });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <ControleDoEspaco />
        <Suspense fallback="carregando">
          <ListaPage params={params} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

const nomesDasAbas = (): string[] =>
  screen.queryAllByRole("tab", { name: /^(Lista|Quadro|Calendário|Tabela|Linha do tempo)$/ }).map((aba) => aba.textContent ?? "");
const abaAtiva = (): string => screen.getAllByRole("tab", { selected: true })[0]?.textContent ?? "";

function definirNoEspaco(valor: Parameters<typeof setContainerDefaultViews>[4]) {
  const resultado = setContainerDefaultViews(state, dono, "space", ESPACO, valor);
  if (!resultado.ok) throw new Error(resultado.error);
}

describe("Página da Lista — as abas vêm das Visualizações padrão (EST-08)", () => {
  it("sem definição no Espaço, mostra as cinco abas e abre na Lista", async () => {
    await montar();

    expect(nomesDasAbas()).toEqual(["Lista", "Quadro", "Calendário", "Tabela", "Linha do tempo"]);
    expect(abaAtiva()).toBe("Lista");
  });

  it("o Espaço tira o Calendário e escolhe o Quadro como inicial: a aba some e a Lista sem padrão própria abre no Quadro", async () => {
    definirNoEspaco({ disponiveis: ["lista", "quadro", "tabela", "linhaDoTempo"], inicial: "quadro" });

    await montar();

    expect(nomesDasAbas()).not.toContain("Calendário");
    expect(nomesDasAbas()).toEqual(["Lista", "Quadro", "Tabela", "Linha do tempo"]);
    expect(abaAtiva()).toBe("Quadro");
  });

  it("a Lista com salva padrão própria cujo tipo continua à mostra abre nela, não na inicial do Espaço", async () => {
    definirNoEspaco({ disponiveis: ["lista", "quadro", "tabela"], inicial: "quadro" });
    const salva = saveView(state, dono, { listId: LISTA, name: "Minha tabela", kind: "tabela", filters: {}, shared: true });
    if (!salva.ok) throw new Error(salva.error);
    const padrao = setDefaultView(state, dono, salva.value.id, true);
    if (!padrao.ok) throw new Error(padrao.error);

    await montar();

    expect(abaAtiva()).toBe("Tabela");
  });

  it("a salva padrão de um tipo que o Espaço tirou fica guardada e não abre: a Lista abre na inicial", async () => {
    const salva = saveView(state, dono, { listId: LISTA, name: "Meu calendário", kind: "calendario", filters: {}, shared: true });
    if (!salva.ok) throw new Error(salva.error);
    const padrao = setDefaultView(state, dono, salva.value.id, true);
    if (!padrao.ok) throw new Error(padrao.error);
    definirNoEspaco({ disponiveis: ["lista", "quadro", "tabela"], inicial: "quadro" });

    await montar();

    expect(abaAtiva()).toBe("Quadro");
    // Nada foi apagado: a salva continua no estado.
    expect(state.views.some((v) => v.id === salva.value.id)).toBe(true);
  });

  it("o Espaço só liberou a Linha do tempo e a Lista é conversacional: sobra só a aba Lista", async () => {
    definirNoEspaco({ disponiveis: ["linhaDoTempo"], inicial: "linhaDoTempo" });

    await montar("lst_pos_venda");

    // Com uma única aba a barra de Abas nem é desenhada (Task 2); aqui basta a Lista ser a única.
    expect(nomesDasAbas().filter((nome) => nome !== "Lista")).toEqual([]);
  });

  it("a Lista conversacional não ganha a Linha do tempo mesmo com o Espaço liberando todas", async () => {
    await montar("lst_pos_venda");

    expect(nomesDasAbas()).toEqual(["Lista", "Quadro", "Calendário", "Tabela"]);
  });
});

describe("Página da Lista — uma só aba, sem a aba Lista e a aba que some (A18, A19)", () => {
  it("com uma só aba mostrada a barra de Abas não é desenhada e o resto da página segue", async () => {
    definirNoEspaco({ disponiveis: ["quadro"], inicial: "quadro" });

    await montar();

    expect(screen.queryByRole("tablist", { name: "Visualizações" })).toBeNull();
    // U-246: as Visualizações moram na barra da criação; "Salvar Visualização" só aparece com filtro ou ordem mudados.
    expect(screen.getByRole("button", { name: /^Filtros/ })).toBeTruthy();
  });

  it("com todas as abas a barra de Abas existe", async () => {
    await montar();
    expect(screen.getByRole("tablist", { name: "Visualizações" })).toBeTruthy();
  });

  it("sem a aba Lista, «Selecionar na Lista» fica desligado com o motivo", async () => {
    definirNoEspaco({ disponiveis: ["quadro", "tabela"], inicial: "quadro" });

    await montar();

    // Terceira passada · P3-4 (r2-trabalho-2-1-04): fora da Visualização Lista, o botão diz para onde leva.
    const botao = screen.getByRole("button", { name: /Selecionar na Lista/ });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe("A seleção em lote só existe na Visualização Lista.");
    expect(screen.queryByRole("button", { name: /Selecionar várias/ })).toBeNull();
  });

  it("com a aba Lista, «Selecionar várias» está ligado", async () => {
    await montar();
    expect(screen.getByRole("button", { name: /Selecionar várias/ }).getAttribute("aria-disabled")).toBe("false");
  });

  it("terceira passada · P3-4 (r2-trabalho-2-1-04): no Calendário o botão diz «Selecionar na Lista», leva à Lista, e «Sair da seleção» volta ao Calendário (?visao=calendario)", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Calendário" }));
    });
    expect(abaAtiva()).toBe("Calendário");
    roteador.replace.mockClear();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Selecionar na Lista" }));
    });
    expect(abaAtiva()).toBe("Lista");
    const visaoDe = (chamada: unknown[] | undefined) => new URL(String(chamada?.[0] ?? ""), "http://x").searchParams.get("visao");
    expect(visaoDe(roteador.replace.mock.calls.at(-1))).toBe("lista");
    // Na Lista, ligada, o botão é o de sempre.
    const sair = screen.getByRole("button", { name: "Sair da seleção" });

    await act(async () => {
      fireEvent.click(sair);
    });
    expect(abaAtiva()).toBe("Calendário");
    expect(visaoDe(roteador.replace.mock.calls.at(-1))).toBe("calendario");
    expect(screen.getByRole("button", { name: "Selecionar na Lista" })).toBeTruthy();
  });

  it("na Lista, sair da seleção fica na Lista (não havia de onde voltar)", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Selecionar várias" }));
    });
    roteador.replace.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sair da seleção" }));
    });
    expect(abaAtiva()).toBe("Lista");
    expect(roteador.replace).not.toHaveBeenCalled();
  });

  it("a aba aberta deixa de existir com a Lista aberta: a página volta à inicial", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Calendário" }));
    });
    expect(abaAtiva()).toBe("Calendário");

    await act(async () => {
      mudarOEspaco({ disponiveis: ["lista", "quadro", "tabela"], inicial: "quadro" });
    });

    expect(nomesDasAbas()).not.toContain("Calendário");
    expect(abaAtiva()).toBe("Quadro");
  });
});

/** Um Canal das tabelas novas, `ativo` (o que `GET /canais` devolve por padrão). */
const canalDasTabelas = (id: string, nome: string): Canal =>
  ({ id, nome, tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "5511999990000", conexao: "conectada", estado: "ativo" }) as unknown as Canal;

describe("Página da Lista — os Canais da Lista conversacional vêm das tabelas (15-40, 3.4.5)", () => {
  it("sem Canal ativo nas tabelas para a Lista, mostra o aviso e a criação fica recusada", async () => {
    await montar("lst_pos_venda");

    // O aviso aparece no cabeçalho e de novo como motivo do botão desligado.
    expect(screen.getAllByText(/ainda não tem canais de atendimento/).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Configurar os canais" })).toBeTruthy();
    expect(screen.queryByText("Atende por")).toBeNull();
    // O botão da barra (os "+" dos grupos se chamam "Nova Tarefa em “X”", U-049).
    expect(screen.getByRole("button", { name: "Nova Tarefa" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("com um Canal ativo das tabelas entre os da Lista, nomeia o Canal e não mostra o aviso (o Canal antigo do estado não conta)", async () => {
    const lista = state.lists.find((l) => l.id === "lst_pos_venda");
    if (!lista) throw new Error("o seed não tem a Lista de pós-venda");
    // Um id que o estado antigo não conhece: só as tabelas o enxergam.
    (lista as { canaisDeAtendimento?: string[] }).canaisDeAtendimento = ["cnl_das_tabelas"];
    canaisDasTabelas = [canalDasTabelas("cnl_das_tabelas", "WhatsApp das tabelas")];

    await montar("lst_pos_venda");

    expect(screen.getByText("Atende por")).toBeTruthy();
    expect(screen.getByText("WhatsApp das tabelas")).toBeTruthy();
    expect(screen.queryByText(/ainda não tem canais de atendimento/)).toBeNull();
    expect(screen.getByRole("button", { name: "Nova Tarefa" }).getAttribute("aria-disabled")).toBe("false");
  });
});

describe("Página da Lista — o espelho de Meus negócios saiu (15-40, F14-D-06)", () => {
  it("a Lista espelho sob /crm/ é uma Lista como as outras: sem «Iniciar conversa», sem «valor declarado» e sem o caminho do CRM", async () => {
    // O seed não cria mais as Listas espelho dos Funis (15-31): a que o caso usa é montada aqui, como era (Comercial).
    const espelho: List = {
      id: "lst_funil_closer",
      workspaceId: state.workspace.id,
      createdBy: { kind: "member", id: "mem_julia" },
      createdAt: "2026-01-01T00:00:00.000Z",
      lifecycle: "ativo",
      name: "Closer",
      order: 0,
      isPrivate: false,
      modeloDeTarefa: "conversacional",
      canaisDeAtendimento: ["chn_wpp"],
      modes: {},
      parentType: "space",
      parentId: "spc_com",
    };
    state.lists.push(espelho);
    caminho = `/crm/lista/${espelho.id}`;
    canaisDasTabelas = [canalDasTabelas("chn_wpp", "WhatsApp")];

    await montar(espelho.id);

    expect(screen.queryByRole("button", { name: /Iniciar conversa/ })).toBeNull();
    expect(screen.queryByText(/valor declarado/)).toBeNull();
    // O caminho é o da Estrutura (a Pasta), não o «Negócios › Meus negócios» do CRM.
    expect(document.querySelector('a[href^="/crm/negocios"]')).toBeNull();
  });
});

describe("Página da Lista — a Pasta Meus negócios é uma Pasta comum (15-43, WINDOWS #69)", () => {
  it("a Lista dentro da Pasta que ainda se chama Meus negócios mostra as Tarefas com proveniência de Negócio, como qualquer Lista", async () => {
    const origem = { kind: "member", id: "mem_julia" } as const;
    state.folders.push({
      id: "fld_meus_negocios",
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
      parentId: "fld_meus_negocios",
    });
    // Uma Tarefa de uma Lista comum do Comercial vira a Tarefa nascida de um Negócio, dentro da Lista da Pasta.
    const modelo = state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo");
    if (!modelo) throw new Error("o seed não tem uma Tarefa ativa em Prospecção");
    state.tasks.push({
      ...modelo,
      id: "tsk_nascida_de_negocio",
      listId: "lst_funil_closer",
      title: "Call de fechamento do Negócio",
      provenance: { kind: "deal", sourceId: "deal_x", sourceName: "Negócio X", at: "2026-01-01T00:00:00.000Z" },
    });

    await montar("lst_funil_closer");

    expect(screen.getAllByText("Call de fechamento do Negócio").length).toBeGreaterThan(0);
  });
});
