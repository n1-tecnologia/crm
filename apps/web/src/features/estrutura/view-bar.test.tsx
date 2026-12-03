// @vitest-environment jsdom
/**
 * Fase 10, 2.6.2 (D-06, T-10-26) — a barra de Visualizações salvas só lista as
 * de tipo que a Lista mostra. Esconder não é apagar: a salva volta junto com o
 * tipo, e o estado nunca perde nenhuma. Se a salva ATIVA some, a seleção limpa
 * sem aviso.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { saveView, setDefaultView } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import type { View } from "@n1/dominio/types";
import { FILTRO_VAZIO, useBarraDeVisualizacoes, ViewBar } from "./view-bar";
import type { TipoDeAba } from "./tipo-de-visualizacao";

afterEach(() => cleanup());

const LISTA = "lst_prospeccao";
const TODAS: readonly TipoDeAba[] = ["lista", "quadro", "calendario", "tabela", "linha"];
const SEM_CALENDARIO: readonly TipoDeAba[] = ["lista", "quadro", "tabela", "linha"];

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

function comTresSalvas(): { readonly estado: DataState; readonly salvas: Record<"lista" | "calendario" | "quadro", View> } {
  const estado = buildSeed();
  const dono = estado.workspace.ownerMemberId;
  const salvar = (name: string, kind: View["kind"]): View => {
    const resultado = saveView(estado, dono, { listId: LISTA, name, kind, filters: {}, shared: true });
    if (!resultado.ok) throw new Error(resultado.error);
    return resultado.value;
  };
  return {
    estado,
    salvas: { lista: salvar("Minha lista", "lista"), calendario: salvar("Meu calendário", "calendario"), quadro: salvar("Meu quadro", "quadro") },
  };
}

function barra(estado: DataState, abas: readonly TipoDeAba[], extras: Partial<Parameters<typeof ViewBar>[0]> = {}) {
  const props = {
    listId: LISTA,
    filters: FILTRO_VAZIO,
    sortBy: undefined,
    kind: "lista" as const,
    abas,
    onFilters: vi.fn(),
    onSort: vi.fn(),
    activeViewId: null,
    onOpenView: vi.fn(),
    report: vi.fn(),
    ...extras,
  };
  const arvore = (proximas: readonly TipoDeAba[]) => (
    <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
      <ViewBar {...props} abas={proximas} />
    </StoreProvider>
  );
  return { props, arvore };
}

const chip = (nome: string) => screen.queryByRole("button", { name: new RegExp(`^${nome}`) });

describe("ViewBar — as salvas de tipo indisponível somem e voltam (D-06)", () => {
  it("some e volta: sem o Calendário nas abas a salva dele sai da barra, e com ele de volta reaparece", () => {
    const { estado, salvas } = comTresSalvas();
    const { arvore } = barra(estado, SEM_CALENDARIO);

    const { rerender } = render(arvore(SEM_CALENDARIO));
    expect(chip("Minha lista")).toBeTruthy();
    expect(chip("Meu quadro")).toBeTruthy();
    expect(chip("Meu calendário")).toBeNull();
    // T-10-26: o filtro é só de leitura — a salva continua guardada no estado.
    expect(estado.views.some((v) => v.id === salvas.calendario.id)).toBe(true);

    rerender(arvore(TODAS));
    expect(chip("Meu calendário")).toBeTruthy();
    expect(chip("Minha lista")).toBeTruthy();
    expect(chip("Meu quadro")).toBeTruthy();
    expect(estado.views.filter((v) => v.listId === LISTA)).toHaveLength(3);
  });

  it("«Salvar Visualização» continua à mostra com um filtro mudado, mesmo com salvas escondidas", () => {
    const { estado } = comTresSalvas();
    render(barra(estado, ["lista"], { filters: { priority: "alta" } }).arvore(["lista"]));

    expect(screen.getByRole("button", { name: "Salvar Visualização" })).toBeTruthy();
    expect(chip("Meu quadro")).toBeNull();
    expect(chip("Meu calendário")).toBeNull();
  });

  it("a salva ativa cujo tipo sumiu limpa a seleção (filtros vazios), sem Toast", () => {
    const { estado, salvas } = comTresSalvas();
    const { props, arvore } = barra(estado, SEM_CALENDARIO, { activeViewId: salvas.calendario.id });

    render(arvore(SEM_CALENDARIO));

    expect(props.onOpenView).toHaveBeenCalledWith(null);
    expect(props.onFilters).toHaveBeenCalledWith(FILTRO_VAZIO);
    expect(props.onSort).toHaveBeenCalledWith(undefined);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(props.report).not.toHaveBeenCalled();
  });

  it("a salva ativa cujo tipo continua à mostra não é tocada", () => {
    const { estado, salvas } = comTresSalvas();
    const { props, arvore } = barra(estado, SEM_CALENDARIO, { activeViewId: salvas.quadro.id });

    render(arvore(SEM_CALENDARIO));

    expect(props.onOpenView).not.toHaveBeenCalled();
    expect(props.onFilters).not.toHaveBeenCalled();
    expect(chip("Meu quadro")?.getAttribute("aria-pressed")).toBe("true");
  });

  it("a salva padrão de um tipo escondido continua `isDefault` no estado: some da barra e volta marcada como padrão", () => {
    const { estado, salvas } = comTresSalvas();
    const dono = estado.workspace.ownerMemberId;
    const padrao = setDefaultView(estado, dono, salvas.calendario.id, true);
    expect(padrao.ok).toBe(true);
    const { arvore } = barra(estado, SEM_CALENDARIO);

    const { rerender } = render(arvore(SEM_CALENDARIO));
    expect(chip("Meu calendário")).toBeNull();
    expect(estado.views.find((v) => v.id === salvas.calendario.id)?.isDefault).toBe(true);

    rerender(arvore(TODAS));
    expect(chip("Meu calendário")?.textContent).toContain("padrão");
  });
});

describe("ViewBar — segunda passada (U-193, U-246, U-263)", () => {
  it("o chip mostra só o nome (e «padrão»); o tipo e de quem ela é ficam na dica e no leitor de tela", () => {
    const { estado, salvas } = comTresSalvas();
    expect(setDefaultView(estado, estado.workspace.ownerMemberId, salvas.quadro.id, true).ok).toBe(true);
    render(barra(estado, TODAS).arvore(TODAS));
    const lista = chip("Minha lista")!;
    expect(lista.querySelector(".app-meta")).toBeNull();
    expect(lista.getAttribute("title")).toBe("Lista · da Lista");
    expect(lista.textContent).toContain(", Lista, da Lista");
    const quadro = chip("Meu quadro")!;
    expect(quadro.querySelector(".app-meta")?.textContent).toBe("· padrão");
  });

  it("«Salvar Visualização» só aparece quando o filtro ou a ordem mudaram, e nunca fora do ativo", () => {
    const { estado } = comTresSalvas();
    const { rerender } = render(barra(estado, TODAS).arvore(TODAS));
    expect(screen.queryByRole("button", { name: "Salvar Visualização" })).toBeNull();
    rerender(barra(estado, TODAS, { sortBy: { by: "title", direction: "asc" } }).arvore(TODAS));
    expect(screen.getByRole("button", { name: "Salvar Visualização" })).toBeTruthy();
    rerender(barra(estado, TODAS, { sortBy: { by: "title", direction: "asc" }, podeSalvar: false }).arvore(TODAS));
    expect(screen.queryByRole("button", { name: "Salvar Visualização" })).toBeNull();
  });

  it("com o painel da lente financeira, não há a segunda busca nem o «Só vencidas» (é o cartão), e o Esc pede para fechar", () => {
    const { estado } = comTresSalvas();
    const aoFecharPainel = vi.fn();
    const aoFocarFiltros = vi.fn();
    render(barra(estado, TODAS, { panelOpen: true, aoFecharPainel, aoFocarFiltros }).arvore(TODAS));
    const painel = screen.getByRole("group", { name: "Filtros" });
    expect(within(painel).queryByLabelText("Buscar")).toBeNull();
    expect(within(painel).queryByText("Só vencidas")).toBeNull();
    expect(within(painel).getByLabelText("Status")).toBeTruthy();
    fireEvent.keyDown(within(painel).getByLabelText("Status"), { key: "Escape" });
    expect(aoFecharPainel).toHaveBeenCalledTimes(1);
    expect(aoFocarFiltros).toHaveBeenCalledTimes(1);
  });

  it("na lente, «Só vencidas» e «Buscar» voltam ao painel quando o filtro deles está ligado (uma Visualização salva antes), e desligá-los não os tira de baixo do foco", () => {
    const { estado } = comTresSalvas();
    const { props, arvore } = barra(estado, TODAS, { panelOpen: true, filters: { overdue: true, text: "aluguel" } });
    const { rerender } = render(arvore(TODAS));
    const painel = () => screen.getByRole("group", { name: "Filtros" });
    const vencidas = within(painel()).getByRole("checkbox", { name: "Só vencidas" }) as HTMLInputElement;
    expect(vencidas.checked).toBe(true);
    expect((within(painel()).getByLabelText("Buscar") as HTMLInputElement).value).toBe("aluguel");
    fireEvent.click(vencidas);
    expect(props.onFilters).toHaveBeenCalledWith({ text: "aluguel", overdue: undefined });
    // A tela desliga o filtro: o controle fica à vista até o painel fechar.
    rerender(barra(estado, TODAS, { panelOpen: true, filters: { text: "aluguel" } }).arvore(TODAS));
    expect((within(painel()).getByRole("checkbox", { name: "Só vencidas" }) as HTMLInputElement).checked).toBe(false);
    // Fechado e reaberto sem os filtros, o painel da lente volta ao desenho dela (sem os dois).
    rerender(barra(estado, TODAS, { panelOpen: false, filters: {} }).arvore(TODAS));
    rerender(barra(estado, TODAS, { panelOpen: true, filters: {} }).arvore(TODAS));
    expect(within(painel()).queryByRole("checkbox", { name: "Só vencidas" })).toBeNull();
    expect(within(painel()).queryByLabelText("Buscar")).toBeNull();
  });

  it("o painel que flutua (a página da Lista) é sólido; o da barra em fluxo continua o painel comum", () => {
    const { estado } = comTresSalvas();
    const { rerender } = render(barra(estado, TODAS, { panelOpen: true, painelFlutuante: true }).arvore(TODAS));
    expect(screen.getByRole("group", { name: "Filtros" }).querySelector(".painel-solido")).not.toBeNull();
    rerender(barra(estado, TODAS, { panelOpen: true }).arvore(TODAS));
    expect(screen.getByRole("group", { name: "Filtros" }).querySelector(".painel-solido")).toBeNull();
    expect(screen.getByRole("group", { name: "Filtros" }).querySelector(".painel")).not.toBeNull();
  });

  it("o Esc com o foco no «Filtros» fecha o painel; com um diálogo aberto por cima, o Esc é do diálogo", () => {
    const { estado } = comTresSalvas();
    render(barra(estado, TODAS, { filters: { priority: "alta" } }).arvore(TODAS));
    const filtros = screen.getByRole("button", { name: /^Filtros/ });
    filtros.focus();
    fireEvent.click(filtros);
    // Um diálogo por cima (o de salvar): o Esc que o fecha não fecha o painel junto.
    fireEvent.click(screen.getByRole("button", { name: "Salvar Visualização" }));
    fireEvent.keyDown(screen.getByLabelText("Nome"), { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Salvar Visualização" })).toBeNull();
    expect(screen.getByRole("group", { name: "Filtros" })).toBeTruthy();
    // Com o foco de volta no "Filtros", o Esc fecha o painel e o foco fica nele.
    screen.getByRole("button", { name: "Ocultar filtros" }).focus();
    fireEvent.keyDown(screen.getByRole("button", { name: "Ocultar filtros" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Filtros" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Filtros/ }));
  });

  it("o painel flutua sobre a tabela: um clique fora dele o fecha", () => {
    const { estado } = comTresSalvas();
    render(barra(estado, TODAS).arvore(TODAS));
    fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
    expect(screen.getByRole("group", { name: "Filtros" })).toBeTruthy();
    // O "Filtros" aponta para o painel e o alterna sozinho; um clique noutro lugar fecha.
    expect(screen.getByRole("button", { name: "Ocultar filtros" }).getAttribute("aria-controls")).toBe(screen.getByRole("group", { name: "Filtros" }).id);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("group", { name: "Filtros" })).toBeNull();
  });
});

/* ── Terceira passada · P3-4 ─────────────────────────────────────────────────────────────────────────────── */

describe("ViewBar — terceira passada · P3-4 (U-033): a busca da Lista fica à vista na barra", () => {
  it("sem o painel aberto, «Buscar nesta Lista» está nos controles, e digitar nele filtra pelo texto (o mesmo `filters.text`)", () => {
    const { estado } = comTresSalvas();
    const { props, arvore } = barra(estado, TODAS);
    render(arvore(TODAS));
    expect(screen.queryByRole("group", { name: "Filtros" })).toBeNull();
    const busca = screen.getByRole("searchbox", { name: "Buscar nesta Lista" });
    // Revisão do P3-4 (WCAG 2.5.3): o texto à vista está no nome, e quem usa comando de voz acha o campo pelo que vê.
    expect(busca.getAttribute("placeholder")).toBe("Buscar nesta Lista");
    fireEvent.change(busca, { target: { value: "aluguel" } });
    expect(props.onFilters).toHaveBeenCalledWith({ text: "aluguel" });
  });

  it("o painel aberto não repete a busca, e o «Filtros (N)» não conta o texto; «Limpar» e «Salvar Visualização» continuam valendo", () => {
    const { estado } = comTresSalvas();
    const comTexto = barra(estado, TODAS, { filters: { text: "aluguel" } });
    const { rerender } = render(comTexto.arvore(TODAS));
    expect(screen.getByRole("button", { name: /^Filtros/ }).textContent).toBe("Filtros");
    expect(screen.getByRole("button", { name: "Limpar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Salvar Visualização" })).toBeTruthy();
    const busca = screen.getByRole("searchbox", { name: "Buscar nesta Lista" }) as HTMLInputElement;
    expect(busca.value).toBe("aluguel");
    // Apagar devolve o filtro ao vazio (sem `text: ""`, que contaria como filtro ligado).
    fireEvent.change(busca, { target: { value: "" } });
    expect(comTexto.props.onFilters).toHaveBeenLastCalledWith({ text: undefined });
    // Com um filtro do painel a mais, o número conta só ele.
    rerender(barra(estado, TODAS, { filters: { text: "aluguel", priority: "alta" } }).arvore(TODAS));
    expect(screen.getByRole("button", { name: /^Filtros/ }).textContent).toBe("Filtros (1)");
    fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
    const painel = screen.getByRole("group", { name: "Filtros" });
    expect(within(painel).queryByLabelText("Buscar")).toBeNull();
    expect(within(painel).queryByRole("searchbox")).toBeNull();
  });

  it("na lente (painel controlado por fora), a busca não vai à barra: a da lente é a dela", () => {
    const { estado } = comTresSalvas();
    render(barra(estado, TODAS, { panelOpen: false }).arvore(TODAS));
    expect(screen.queryByRole("searchbox", { name: "Buscar nesta Lista" })).toBeNull();
  });
});

/** As peças do gancho, cada uma no seu lugar: a barra de quem chama, o painel e os diálogos. */
function PecasDaBarra(props: Parameters<typeof ViewBar>[0]) {
  const pecas = useBarraDeVisualizacoes(props);
  return (
    <>
      {pecas.dialogos}
      <div data-testid="barra-de-quem-chama">{pecas.controles}</div>
      {pecas.painel}
      <output data-testid="tem-controles">{String(pecas.temControles)}</output>
    </>
  );
}

describe("ViewBar — terceira passada · P3-4 (r2-fin-2-01): `controlesNoPainel` (a lente) põe as Visualizações dentro do painel", () => {
  function montarPecas(estado: DataState, extras: Partial<Parameters<typeof ViewBar>[0]>) {
    const props = {
      listId: LISTA,
      filters: FILTRO_VAZIO,
      sortBy: undefined,
      kind: "lista" as const,
      abas: TODAS,
      onFilters: vi.fn(),
      onSort: vi.fn(),
      activeViewId: null,
      onOpenView: vi.fn(),
      report: vi.fn(),
      ...extras,
    };
    render(
      <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <PecasDaBarra {...props} />
      </StoreProvider>,
    );
    return props;
  }

  it("os chips ficam no topo do grupo «Filtros», os controles da barra são nulos, e «Salvar Visualização» e «Limpar» moram no fim do painel", () => {
    const { estado } = comTresSalvas();
    const props = montarPecas(estado, { panelOpen: true, controlesNoPainel: true, filters: { priority: "alta" } });
    expect(screen.getByTestId("barra-de-quem-chama").childElementCount).toBe(0);
    expect(screen.getByTestId("tem-controles").textContent).toBe("false");
    const painel = screen.getByRole("group", { name: "Filtros" });
    const chip = within(painel).getByRole("button", { name: /^Minha lista/ });
    const categoria = within(painel).getByLabelText("Categoria");
    const salvar = within(painel).getByRole("button", { name: "Salvar Visualização" });
    const limpar = within(painel).getByRole("button", { name: "Limpar" });
    const depois = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(depois(chip, categoria) && depois(categoria, salvar) && depois(salvar, limpar)).toBe(true);
    // Abrir uma Visualização pelo chip do painel é o gesto de sempre.
    fireEvent.click(chip);
    expect(props.onOpenView).toHaveBeenCalledWith(expect.objectContaining({ name: "Minha lista" }));
  });

  it("fechado, nada das Visualizações aparece fora do painel; sem a prop, a lente continua como era (os chips na barra)", () => {
    const { estado } = comTresSalvas();
    montarPecas(estado, { panelOpen: false, controlesNoPainel: true });
    expect(screen.queryByRole("button", { name: /^Minha lista/ })).toBeNull();
    cleanup();
    montarPecas(estado, { panelOpen: false });
    expect(within(screen.getByTestId("barra-de-quem-chama")).getByRole("button", { name: /^Minha lista/ })).toBeTruthy();
  });
});

describe("ViewBar — o «Limpar» não deixa o foco cair no <body> (WP4, trabalho-40)", () => {
  it("com o Filtros daqui, o foco vai a ele", () => {
    const { estado } = comTresSalvas();
    render(barra(estado, TODAS, { filters: { priority: "alta" } }).arvore(TODAS));
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Filtros/ }));
  });

  it("com o painel controlado por fora (a lente financeira), o foco vai ao Filtros que a tela aponta", () => {
    const { estado } = comTresSalvas();
    const aoFocarFiltros = vi.fn();
    render(barra(estado, TODAS, { filters: { priority: "alta" }, panelOpen: true, aoFocarFiltros }).arvore(TODAS));
    // O Filtros não mora aqui: a barra financeira controla o painel.
    expect(screen.queryByRole("button", { name: /^Filtros/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Limpar" }));
    expect(aoFocarFiltros).toHaveBeenCalledTimes(1);
  });
});
