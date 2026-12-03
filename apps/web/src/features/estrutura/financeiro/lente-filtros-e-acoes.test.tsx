// @vitest-environment jsdom
/**
 * Fechamento · Frente C: a lente financeira alinhada ao que a segunda passada (G2) deu à tabela e à barra das
 * Visualizações:
 *  - o «Filtros» da barra da lente (`FinanceToolbar`) é o da `view-bar`: aberto, diz «Ocultar filtros» e
 *    `aria-expanded`, aponta o painel (`aria-controls`), e o Esc em camadas (primeiro a lista de um seletor aberto, depois
 *    o painel) o fecha e devolve o foco a ele;
 *  - U-195: a ação rápida que levaria a conta ao Status em que ela JÁ está ("Já está paga.") não ocupa a linha nem o Tab,
 *    e o ⋯ não a repete desligada. Na conta em Status final (paga, recebida), a que não se aplica a ela também some
 *    ("Autorizar" na paga, "Iniciar cobrança" na recebida): a linha fica com «Abrir detalhes» e o ⋯. Na conta ainda em
 *    aberto, a que não se aplica continua à vista, desligada e dizendo por quê.
 *
 * Molde de `contas-volume.test.tsx`: o `StoreProvider` de verdade com o seed, a página da Lista e `next/navigation`
 * mockado.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP, CR, archiveContainer, saveView } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";
import { StatusBadge } from "./contas-view";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_contas_a_pagar",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;
let dono: string;

beforeEach(() => {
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
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const transporte: Transporte = {
  gravar: vi.fn(),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
};

async function montar(lista: string = CP.listId) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <Suspense fallback="carregando">
          <ListaPage params={Promise.resolve({ lista })} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

/** A barra da lente: a da busca das contas. */
const barraDaLente = () => within(document.getElementById("busca-contas")?.closest(".barra-de-filtros") as HTMLElement);
const painel = () => screen.queryByRole("group", { name: "Filtros" });
/** Uma conta do seed no Status pedido, com um título só dela (os do seed se repetem todo mês). Antes de montar. */
const umaConta = (statusId: string, titulo: string, lista: string = CP.listId): Task => {
  const indice = state.tasks.findIndex((t) => t.listId === lista && t.parentTaskId === undefined && t.lifecycle === "ativo" && t.statusId === statusId);
  if (indice < 0) throw new Error(`o seed precisa de uma conta em ${statusId}`);
  const conta = { ...state.tasks[indice]!, title: titulo };
  state.tasks[indice] = conta;
  return conta;
};
const linhaDe = (conta: Task) => within(document.querySelector("table") as HTMLElement).getByRole("button", { name: conta.title }).closest("tr") as HTMLElement;

describe("Fechamento · Frente C: o «Filtros» da lente é o da barra das Visualizações", () => {
  it("aberto, diz «Ocultar filtros» e o estado (aria-expanded), e aponta o painel que abriu", async () => {
    await montar();
    const filtros = barraDaLente().getByRole("button", { name: /^Filtros/ });
    expect(filtros.getAttribute("aria-expanded")).toBe("false");
    expect(painel()).toBeNull();

    fireEvent.click(filtros);
    const aberto = barraDaLente().getByRole("button", { name: "Ocultar filtros" });
    expect(aberto).toBe(filtros);
    expect(aberto.getAttribute("aria-expanded")).toBe("true");
    expect(aberto.getAttribute("aria-controls")).toBe(painel()?.id);

    // O clique no próprio botão alterna: fecha, e o nome volta a ser «Filtros».
    fireEvent.click(aberto);
    expect(painel()).toBeNull();
    expect(barraDaLente().getByRole("button", { name: /^Filtros/ }).getAttribute("aria-expanded")).toBe("false");
  });

  it("o Esc com o foco no botão fecha o painel e o foco fica nele, de novo «Filtros»", async () => {
    await montar();
    const filtros = barraDaLente().getByRole("button", { name: /^Filtros/ });
    filtros.focus();
    fireEvent.click(filtros);
    expect(painel()).not.toBeNull();
    fireEvent.keyDown(filtros, { key: "Escape" });
    expect(painel()).toBeNull();
    expect(document.activeElement).toBe(filtros);
    expect(filtros.textContent).toMatch(/^Filtros/);
  });

  it("o Esc é em camadas: com a lista de um seletor do painel aberta, fecha só ela; o seguinte fecha o painel e devolve o foco ao botão", async () => {
    await montar();
    const filtros = barraDaLente().getByRole("button", { name: /^Filtros/ });
    fireEvent.click(filtros);
    const categoria = within(painel() as HTMLElement).getByLabelText("Categoria");
    fireEvent.click(categoria);
    expect(categoria.getAttribute("aria-expanded")).toBe("true");

    fireEvent.keyDown(document.activeElement ?? categoria, { key: "Escape" });
    expect(categoria.getAttribute("aria-expanded")).toBe("false");
    expect(painel()).not.toBeNull();

    fireEvent.keyDown(document.activeElement ?? categoria, { key: "Escape" });
    expect(painel()).toBeNull();
    expect(document.activeElement).toBe(filtros);
  });
});

/** As ações rápidas da linha (todas dizem de que conta são, U-185): o que a linha mostra antes do ⋯. */
const ACAO_RAPIDA = /^(Autorizar o pagamento de |Marcar .* como paga$|Iniciar a cobrança de |Marcar .* como recebida$)/;
const acoesRapidasDe = (linha: HTMLElement) => within(linha).queryAllByRole("button", { name: ACAO_RAPIDA });
/** Os itens do ⋯ da linha, abertos. */
const itensDoMenuDe = (linha: HTMLElement, conta: Task) => {
  fireEvent.click(within(linha).getByRole("button", { name: new RegExp(`^Mais opções de ${conta.title}`) }));
  return screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
};

describe("Fechamento · Frente C, U-195 na lente: a ação rápida que não serve à conta não ocupa a linha", () => {
  it("na conta paga (Status final), a linha fica só com «Abrir detalhes» e o ⋯: «Marcar como paga» (já está) e «Autorizar» (não se aplica) saem da linha e do ⋯", async () => {
    const paga = umaConta(CP.status.pago, "Conta paga do fechamento");
    await montar();
    const linha = linhaDe(paga);
    expect(acoesRapidasDe(linha)).toEqual([]);
    expect(within(linha).getByRole("button", { name: new RegExp(`^Abrir detalhes de ${paga.title}`) })).toBeTruthy();

    const itens = itensDoMenuDe(linha, paga);
    expect(itens.some((texto) => texto.startsWith("Marcar como paga"))).toBe(false);
    expect(itens.some((texto) => texto.startsWith("Autorizar pagamento"))).toBe(false);
    // O caminho para mudar o Status continua no ⋯ (a seção "Mudar Status", um item por Status).
    expect(itens.some((texto) => texto.startsWith("Abrir detalhes"))).toBe(true);
    expect(itens.some((texto) => texto.startsWith("para pagar"))).toBe(true);
  });

  it("na conta recebida (Status final), a linha também fica só com «Abrir detalhes» e o ⋯: sem «Iniciar cobrança» nem «Marcar como recebida»", async () => {
    const recebida = umaConta(CR.status.recebido, "Conta recebida do fechamento", CR.listId);
    await montar(CR.listId);
    const linha = linhaDe(recebida);
    expect(acoesRapidasDe(linha)).toEqual([]);
    expect(within(linha).getByRole("button", { name: new RegExp(`^Abrir detalhes de ${recebida.title}`) })).toBeTruthy();

    const itens = itensDoMenuDe(linha, recebida);
    expect(itens.some((texto) => texto.startsWith("Iniciar cobrança"))).toBe(false);
    expect(itens.some((texto) => texto.startsWith("Marcar como recebida"))).toBe(false);
  });

  it("na conta ainda por pagar, as duas ações continuam na linha e no ⋯; «Autorizar», que não se aplica a ela, desligada e dizendo por quê", async () => {
    const aPagar = umaConta(CP.status.paraPagar, "Conta por pagar do fechamento");
    await montar();
    const linha = linhaDe(aPagar);
    expect(within(linha).getByRole("button", { name: new RegExp(`^Marcar ${aPagar.title}.* como paga$`) })).toBeTruthy();
    const autorizar = within(linha).getByRole("button", { name: new RegExp(`^Autorizar o pagamento de ${aPagar.title}`) });
    expect(autorizar.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(autorizar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Só uma conta em autorização bancária se autoriza.",
    );

    const itens = itensDoMenuDe(linha, aPagar);
    expect(itens.some((texto) => texto.startsWith("Marcar como paga"))).toBe(true);
    expect(itens.some((texto) => texto.startsWith("Autorizar pagamento"))).toBe(true);
  });
});

/*
 * Fechamento · Frente D (portão, U-064): a lente devolve o texto VAZIO para a conta sem outra ponta (era o travessão,
 * marca interna que cada tela comparava). A célula Cliente fica vazia para os olhos e diz "Sem cliente" ao leitor de tela.
 */
describe("Fechamento · Frente D (portão): a conta a receber sem cliente", () => {
  it("a célula Cliente fica vazia à vista, com «Sem cliente» para o leitor de tela, e a tabela não tem travessão", async () => {
    const solta = umaConta(CR.status.paraReceber, "Conta a receber sem cliente", CR.listId);
    state.links = state.links.filter((l) => l.fromId !== solta.id);
    solta.fieldValues = solta.fieldValues.filter((v) => v.definitionId !== CR.fields.tipo);
    await montar(CR.listId);
    const linha = linhaDe(solta);
    const semCliente = within(linha).getByText("Sem cliente");
    expect(semCliente.classList.contains("sr-only")).toBe(true);
    expect(document.querySelector("table")?.textContent ?? "").not.toContain("—");
  });

  it("a pílula de um Status que a Lista não conhece diz «Sem Status», com a maiúscula do valor sozinho", () => {
    render(<StatusBadge definition={undefined} grupo="aPagar" />);
    expect(screen.getByText("Sem Status")).toBeTruthy();
    expect(screen.queryByText("sem Status")).toBeNull();
  });

  it("no modo de seleção, o marcador do grupo diz «Todas do grupo», como na tabela das Listas", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /^Selecionar várias/ }));
    expect(screen.getAllByText("Todas do grupo").length).toBeGreaterThan(0);
    expect(screen.queryByText("todas do grupo")).toBeNull();
  });
});

/* ── Terceira passada · P3-4 ─────────────────────────────────────────────────────────────────────────────── */

describe("terceira passada · P3-4 (U-007): as ações rápidas da linha saem do Tab, e o ⋯ tem as mesmas", () => {
  it("«Abrir detalhes» e as duas ações seguem na linha com o nome e o motivo, mas fora do Tab; a conta custa duas paradas (o título e o ⋯)", async () => {
    const aPagar = umaConta(CP.status.paraPagar, "Conta por pagar do Tab");
    await montar();
    const linha = linhaDe(aPagar);
    const abrir = within(linha).getByRole("button", { name: new RegExp(`^Abrir detalhes de ${aPagar.title}`) });
    const pagar = within(linha).getByRole("button", { name: new RegExp(`^Marcar ${aPagar.title}.* como paga$`) });
    const autorizar = within(linha).getByRole("button", { name: new RegExp(`^Autorizar o pagamento de ${aPagar.title}`) });
    for (const botao of [abrir, pagar, autorizar]) expect(botao.tabIndex, botao.getAttribute("aria-label") ?? "").toBe(-1);
    // O motivo do desligado continua na descrição (o leitor de tela e a Dica o dizem).
    expect(document.getElementById(autorizar.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
      "Só uma conta em autorização bancária se autoriza.",
    );
    // As paradas de Tab da linha: o título e o ⋯ (eram cinco).
    const paradas = [...linha.querySelectorAll<HTMLElement>("button, a[href], input")].filter((no) => no.tabIndex >= 0);
    expect(paradas.map((no) => no.getAttribute("aria-label") ?? no.textContent)).toEqual([aPagar.title, expect.stringMatching(/^Mais opções de /)]);

    // O ⋯, que é o caminho do teclado, tem as mesmas ações.
    const itens = itensDoMenuDe(linha, aPagar);
    expect(itens.some((texto) => texto.startsWith("Abrir detalhes"))).toBe(true);
    expect(itens.some((texto) => texto.startsWith("Marcar como paga"))).toBe(true);
    expect(itens.some((texto) => texto.startsWith("Autorizar pagamento"))).toBe(true);
  });
});

describe("terceira passada · P3-4 (U-007, r2-fin-2-06): as colunas da lente e a Prioridade", () => {
  it("o título mora no teto (`block w-0 min-w-full`, com o inteiro no `title`), e as colunas têm a largura mínima da conta", async () => {
    const aPagar = umaConta(CP.status.paraPagar, "Conta com um título bem comprido que não cabe na coluna");
    await montar();
    const titulo = within(document.querySelector("table") as HTMLElement).getByRole("button", { name: aPagar.title });
    const teto = titulo.closest("td")!.firstElementChild as HTMLElement;
    expect([...teto.classList]).toEqual(expect.arrayContaining(["block", "w-0", "min-w-full"]));
    expect(titulo.getAttribute("title")).toContain(aPagar.title);
    const cabecalhos = [...document.querySelectorAll<HTMLElement>("table thead th")];
    const conta = cabecalhos.find((th) => th.textContent === "Conta")!;
    expect([...conta.classList].some((classe) => /(^|:)w-/.test(classe))).toBe(false);
    expect(cabecalhos.find((th) => th.textContent === "Vencimento")!.className).toContain("w-26");
    expect(cabecalhos.find((th) => th.textContent === "Responsável")!.className).toContain("@min-[82rem]:table-cell");
    // O Status tem teto abaixo de 58rem (o nome longo corta, com a dica) e, dali, a coluna cresce com o nome. Era `@5xl`, e
    // em 1280 com o menu aberto o nome cortava em toda linha (revisão do P3-4).
    const indiceDoStatus = cabecalhos.findIndex((th) => th.textContent === "Status");
    expect(cabecalhos[indiceDoStatus]!.className).toContain("w-28 @min-[58rem]:w-48");
    const celulaDoStatus = titulo.closest("tr")!.querySelectorAll("td")[indiceDoStatus] as HTMLElement;
    expect([...(celulaDoStatus.firstElementChild as HTMLElement).classList]).toEqual(expect.arrayContaining(["w-0", "min-w-full", "@min-[58rem]:w-auto"]));
    expect(celulaDoStatus.querySelector(".texto-truncado")).not.toBeNull();
  });

  it("a peça da Prioridade é bloco (`flex`), não `inline-flex`: em linha ela assumia a base do ícone e «Normal» subia uns 3 px", async () => {
    const aPagar = umaConta(CP.status.paraPagar, "Conta de prioridade normal");
    aPagar.priority = "normal";
    await montar();
    const peca = within(linhaDe(aPagar)).getByText("Normal");
    expect(peca.classList.contains("inline-flex")).toBe(false);
    expect(peca.classList.contains("flex")).toBe(true);
  });
});

describe("terceira passada · P3-4 (U-036): a lente com o cabeçalho das outras Listas", () => {
  it("«Configurações» é o atalho de ícone, o ⋯ «Ações» vem logo depois e «Acessos» mora nele", async () => {
    await montar();
    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.textContent).toBe("");
    const acoes = screen.getAllByRole("button", { name: "Ações" })[0]!;
    expect(configuracoes.compareDocumentPosition(acoes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Acessos" })).toBeNull();
    fireEvent.click(acoes);
    expect(screen.getByRole("menuitem", { name: "Acessos" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Guia do Financeiro" })).toBeTruthy();
  });
});

describe("terceira passada · P3-4 (r2-fin-2-01): na lente, as Visualizações moram no painel dos Filtros", () => {
  function comUmaVisualizacao(): void {
    const salva = saveView(state, dono, { listId: CP.listId, name: "Só Konq", kind: "lista", filters: { tagId: state.tags[0]!.id }, shared: true });
    if (!salva.ok) throw new Error(salva.error);
  }

  it("abrir «Filtros» não põe chip na barra da lente: o chip mora no topo do painel, e «Salvar Visualização» e «Limpar» no fim dele", async () => {
    comUmaVisualizacao();
    await montar();
    expect(screen.queryByRole("button", { name: /^Só Konq/ })).toBeNull();
    fireEvent.click(barraDaLente().getByRole("button", { name: /^Filtros/ }));
    const grupo = painel() as HTMLElement;
    expect(barraDaLente().queryByRole("button", { name: /^Só Konq/ })).toBeNull();
    const chip = within(grupo).getByRole("button", { name: /^Só Konq/ });
    // O chip vem antes dos campos do painel.
    expect(chip.compareDocumentPosition(within(grupo).getByLabelText("Status")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Abrir a Visualização pelo chip do painel aplica o filtro: "Limpar" aparece no fim do painel, e a barra não muda.
    fireEvent.click(chip);
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    const limpar = within(grupo).getByRole("button", { name: "Limpar" });
    expect(within(grupo).getByLabelText("Status").compareDocumentPosition(limpar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(barraDaLente().queryByRole("button", { name: "Limpar" })).toBeNull();
    // Fechado, só o "Filtros (N)" da barra diz que há filtro.
    fireEvent.click(barraDaLente().getByRole("button", { name: "Ocultar filtros" }));
    expect(painel()).toBeNull();
    expect(barraDaLente().getByRole("button", { name: /^Filtros/ }).textContent).toBe("Filtros (1)");
  });

  it("com o painel aberto, um clique em «Todo o período» fecha o painel e abre a lista do seletor (ele não sai de baixo do ponteiro)", async () => {
    comUmaVisualizacao();
    await montar();
    fireEvent.click(barraDaLente().getByRole("button", { name: /^Filtros/ }));
    expect(painel()).not.toBeNull();
    const periodo = screen.getByRole("combobox", { name: "Período" });
    fireEvent.pointerDown(periodo);
    expect(painel()).toBeNull();
    // A barra é a mesma: o seletor que recebeu o ponteiro continua lá e abre no clique.
    expect(periodo.isConnected).toBe(true);
    fireEvent.click(periodo);
    expect(periodo.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("option", { name: "Este mês" })).toBeTruthy();
  });
});

/*
 * Revisão do P3-4 (r2-fin-2-01): fora do ativo a lente não tem a barra dela (a `FinanceToolbar` mora na barra de criação,
 * que só existe com a Lista ativa), então o "Filtros (N)" e o painel não existem. As Visualizações voltam à barra de
 * reserva quando há filtro ligado, como antes da passada: sem isso, a Lista arquivada abria filtrada pela Visualização
 * padrão sem dizer qual nem como desfazer.
 */
describe("revisão do P3-4 (r2-fin-2-01): a lente fora do ativo, com a Visualização padrão aplicada", () => {
  it("Contas a pagar arquivada abre filtrada pela padrão: a barra mostra o chip dela, ligado, e o «Limpar», que desfaz o filtro", async () => {
    const padrao = state.views.find((v) => v.listId === CP.listId && v.ownerKind === "container" && v.filters.statusId !== undefined);
    if (!padrao) throw new Error("o seed precisa de uma Visualização compartilhada de Contas a pagar que filtre o Status");
    padrao.isDefault = true;
    expect(archiveContainer(state, dono, "list", CP.listId).ok).toBe(true);
    await montar();

    // Sem a barra da lente: nem a busca das contas nem o "Filtros" existem fora do ativo.
    expect(document.getElementById("busca-contas")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Filtros/ })).toBeNull();
    // O cabeçalho conta o recorte ("N de M contas"), e a barra diz qual Visualização o faz.
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
    expect(cabecalho.textContent).toMatch(/[\d.]+ de [\d.]+ contas?/);
    const chip = screen.getByRole("button", { name: new RegExp(`^${padrao.name}`) });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    // Nem com filtro se salva Visualização numa Lista fora do ativo (U-263).
    expect(screen.queryByRole("button", { name: "Salvar Visualização" })).toBeNull();

    const limpar = screen.getByRole("button", { name: "Limpar" });
    limpar.focus();
    fireEvent.click(limpar);
    expect(cabecalho.textContent).not.toMatch(/[\d.]+ de [\d.]+ contas?/);
    // Sem filtro, a barra de reserva sai, como antes desta passada.
    expect(screen.queryByRole("button", { name: new RegExp(`^${padrao.name}`) })).toBeNull();
    expect(screen.queryByRole("button", { name: "Limpar" })).toBeNull();
    // O "Limpar" sumiu com a barra, e não há "Filtros" da lente para receber o foco: ele vai à aba da Visualização aberta,
    // logo acima, e não ao `<body>`.
    const abaAberta = within(screen.getByRole("tablist", { name: "Visualizações" }))
      .getAllByRole("tab")
      .find((aba) => aba.getAttribute("aria-selected") === "true");
    expect(abaAberta).toBeDefined();
    expect(document.activeElement).toBe(abaAberta);
  });

  it("na lente ativa, a mesma Visualização padrão continua só no painel: fechado, quem diz que há filtro é o «Filtros (N)»", async () => {
    const padrao = state.views.find((v) => v.listId === CP.listId && v.ownerKind === "container" && v.filters.statusId !== undefined);
    if (!padrao) throw new Error("o seed precisa de uma Visualização compartilhada de Contas a pagar que filtre o Status");
    padrao.isDefault = true;
    await montar();
    expect(screen.queryByRole("button", { name: new RegExp(`^${padrao.name}`) })).toBeNull();
    expect(screen.queryByRole("button", { name: "Limpar" })).toBeNull();
    expect(barraDaLente().getByRole("button", { name: /^Filtros/ }).textContent).toMatch(/^Filtros \(\d+\)$/);
  });
});
