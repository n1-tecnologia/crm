// @vitest-environment jsdom
/**
 * Pente fino de 2026-11-24 (U-166, S1) — Contas a pagar com milhares de contas.
 *
 * A Lista desenhava as 3.034 contas de uma vez (158 mil nós; cada clique levava
 * mais de 8 s). Agora: um grupo de HISTÓRICO grande nasce recolhido, nenhum
 * grupo desenha mais que uma página (`PAGINA_DE_CONTAS`) e "Mostrar mais"
 * acrescenta a seguinte, com o nome do grupo e o foco na primeira conta que
 * chegou; a ordem vem antes do corte (o histórico do pagamento mais recente
 * para o mais antigo); a conta criada, a solta numa coluna e a aberta no popup
 * ficam à vista mesmo além da página; a conta arquivada fica no grupo
 * "Arquivadas", recolhido. E, de quebra: as ações rápidas dizem de que conta são,
 * com o vencimento (U-185), os cartões do topo seguem o filtro de Empresa
 * (U-174) e, ao fechar o popup, o foco volta à conta que estava aberta (U-206).
 *
 * Molde de `conta-salvando.test.tsx`: `buildSeed()` com contas a mais, o
 * `StoreProvider` de verdade, a página da Lista e `next/navigation` mockado.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import { effectiveListConfig } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";
import { financeProfileOf, MOTIVO_DA_CONTA_ARQUIVADA, PAGINA_DE_CONTAS } from "./lens";

const navegacao = vi.hoisted(() => ({ params: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_contas_a_pagar",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => navegacao.params,
}));

/**
 * Revisão do P3-4 (U-166, parte 4): cada pergunta da tela ao domínio sobre se uma conta pode ir a um Status, pela conta
 * e pelo Status de destino. É o `statusOptionRefusal` de verdade, contado (o molde do espião do `clienteDe` em
 * `pagina-da-lista-todas.test.tsx`); o resto do módulo segue o original.
 */
const espiao = vi.hoisted(() => ({ perguntas: [] as Array<readonly [conta: string, status: string]> }));
vi.mock("@n1/dominio/operations", async (importOriginal) => {
  const original = await importOriginal<typeof import("@n1/dominio/operations")>();
  return {
    ...original,
    statusOptionRefusal: (...args: Parameters<typeof original.statusOptionRefusal>) => {
      espiao.perguntas.push([args[2].id, args[3]]);
      return original.statusOptionRefusal(...args);
    },
  };
});

const PAGAS = 60;
const A_PAGAR = 55;
const DA_EMPRESA = 10;
const EMPRESA = "Empresa do Volume";

let state: DataState;
let dono: string;

const daqui = (dias: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** A conta do seed em "para pagar" como molde: as contas a mais só mudam id, título, Status, vencimento e Empresa. */
function maisContas(estado: DataState): void {
  const molde = estado.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.statusId === CP.status.paraPagar);
  if (!molde) throw new Error("o seed não tem conta em para pagar");
  const empresa = estado.fieldDefinitions.find((d) => d.id === CP.fields.empresa);
  if (empresa) estado.fieldDefinitions[estado.fieldDefinitions.indexOf(empresa)] = { ...empresa, options: [...(empresa.options ?? []), EMPRESA] };
  const conta = (id: string, title: string, statusId: string, dias: number, extra: Partial<Task> = {}): Task => {
    const { readableId: _semCodigo, ...semCodigo } = molde;
    void _semCodigo;
    return {
      ...semCodigo,
      id,
      title,
      statusId,
      dueDate: { form: "civilDay", value: daqui(dias) },
      fieldValues: molde.fieldValues.filter((v) => v.definitionId !== CP.fields.empresa),
      ...extra,
    } as Task;
  };
  for (let i = 1; i <= PAGAS; i += 1) estado.tasks.push(conta(`tsk_vol_pg_${i}`, `Conta paga ${i}`, CP.status.pago, -30));
  for (let i = 1; i <= A_PAGAR; i += 1) {
    estado.tasks.push(
      conta(`tsk_vol_ap_${i}`, `Conta a pagar ${i}`, CP.status.paraPagar, 20, i <= DA_EMPRESA
        ? { fieldValues: [...molde.fieldValues.filter((v) => v.definitionId !== CP.fields.empresa), { definitionId: CP.fields.empresa, value: EMPRESA, state: "ativo" } as Task["fieldValues"][number]] }
        : {}),
    );
  }
  estado.tasks.push(conta("tsk_vol_arq", "Conta arquivada do volume", CP.status.paraPagar, 20, { lifecycle: "arquivado" }));
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  navegacao.params = new URLSearchParams();
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
  maisContas(state);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** `confirma`: o servidor devolve a cópia gravada (a conta criada fica); sem ele, nada é gravado. */
function transporte(confirma = false): Transporte {
  return {
    gravar: confirma
      ? vi.fn(async (pedido): Promise<RespostaDeGravacao> => ({
          tipo: "estado",
          resultado: pedido.resultado,
          estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
        }))
      : vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

function pagina(confirma = false) {
  return (
    <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte(confirma)}>
      <Suspense fallback="carregando">
        <ListaPage params={Promise.resolve({ lista: CP.listId })} />
      </Suspense>
    </StoreProvider>
  );
}

async function montar(confirma = false) {
  let resultado: ReturnType<typeof render> | undefined;
  await act(async () => {
    resultado = render(pagina(confirma));
  });
  return resultado!;
}

const tabela = () => document.querySelector("table") as HTMLElement;
const linhasDe = (prefixo: string) => within(tabela()).queryAllByRole("button", { name: new RegExp(`^${prefixo} \\d+$`) });
const grupoDe = (rotulo: string) => within(tabela()).getByRole("button", { name: rotulo }).closest("tbody") as HTMLElement;
/** A data de um vencimento como a tela a escreve (dd/mm/aaaa), para os nomes das ações. */
const DATA = "\\d{2}/\\d{2}/\\d{4}";
/**
 * O popup da conta pelo nome: o topo diz "Conta", e o leitor de tela ouve QUAL, com o vencimento, o mesmo nome das ações
 * da linha (os títulos se repetem todo mês, U-185), como o popup da Tarefa se chama pelo título dela.
 */
const popupDaConta = (titulo: string) => screen.getByRole("dialog", { name: new RegExp(`^${titulo}, vence ${DATA}$`) });

/** Um registro de "pago" na Atividade, no instante dado. */
function pagaEm(id: string, instante: number): void {
  const nomeDoPago = effectiveListConfig(state, CP.listId)!.statusSet.definitions.find((d) => d.id === CP.status.pago)!.name;
  state.activity.push({
    ...state.activity[0]!,
    id: `act_vol_${id}`,
    action: "Status alterado",
    objectType: "task",
    objectId: id,
    objectName: id,
    at: new Date(instante).toISOString(),
    result: "ok",
    after: nomeDoPago,
  });
}
const pagaHa = (id: string, horas: number) => pagaEm(id, Date.now() - horas * 3_600_000);
/** Depois de toda Atividade do seed: a conta paga "agora", mais recente que as pagas de lá. */
const depoisDeTudo = () => Math.max(Date.now(), ...state.activity.map((a) => Date.parse(a.at)).filter((t) => !Number.isNaN(t))) + 60_000;

/* A página inteira da Lista, com mais de cem contas, leva alguns segundos no jsdom: folga de tempo por bloco. */
const FOLGA = { timeout: 30_000 };

describe("Contas a pagar com milhares de contas (U-166)", FOLGA, () => {
  it("o histórico grande nasce recolhido: o grupo Pagas mostra a contagem e nenhuma linha", async () => {
    await montar();
    const pagas = within(tabela()).getByRole("button", { name: "Pagas" });
    expect(pagas.getAttribute("aria-expanded")).toBe("false");
    expect(linhasDe("Conta paga")).toHaveLength(0);
  });

  it("um grupo desenha uma página, e 'Mostrar mais', com o nome do grupo, traz a seguinte e leva o foco à primeira que chegou", async () => {
    await montar();
    expect(linhasDe("Conta a pagar").length).toBeLessThan(A_PAGAR);
    const aviso = within(tabela()).getByText(new RegExp(`Mostrando ${PAGINA_DE_CONTAS} de \\d+`));
    expect(aviso).toBeTruthy();
    const grupo = grupoDe("A pagar");
    fireEvent.click(within(grupo).getByRole("button", { name: /^Mostrar mais \d+ em A pagar$/ }));
    expect(linhasDe("Conta a pagar")).toHaveLength(A_PAGAR);
    expect(within(tabela()).queryByText(/Mostrando \d+ de \d+/)).toBeNull();
    // O botão sumiu com a última página: o foco foi para a primeira conta nova, não para o <body>.
    const focado = document.activeElement as HTMLElement;
    expect(focado).not.toBe(document.body);
    expect(grupo.contains(focado)).toBe(true);
    expect(focado.closest("tr")?.querySelector("td:nth-child(2) button")).toBe(focado);
  });

  it("abrir o histórico desenha só a primeira página dele", async () => {
    await montar();
    const pagas = within(tabela()).getByRole("button", { name: "Pagas" });
    fireEvent.click(pagas);
    expect(pagas.getAttribute("aria-expanded")).toBe("true");
    expect(linhasDe("Conta paga").length).toBeGreaterThan(0);
    expect(linhasDe("Conta paga").length).toBeLessThanOrEqual(PAGINA_DE_CONTAS);
    const grupoDasPagas = pagas.closest("tbody") as HTMLElement;
    expect(within(grupoDasPagas).getByText(new RegExp(`Mostrando ${PAGINA_DE_CONTAS} de`))).toBeTruthy();
    expect(within(grupoDasPagas).getByRole("button", { name: /^Mostrar mais \d+ em Pagas$/ })).toBeTruthy();
  });

  it("o histórico vem do pagamento mais recente para o mais antigo: a ordem antes do corte (PADRÕES §15)", async () => {
    pagaHa("tsk_vol_pg_7", 30);
    pagaHa("tsk_vol_pg_3", 2);
    await montar();
    fireEvent.click(within(tabela()).getByRole("button", { name: "Pagas" }));
    const nomes = linhasDe("Conta paga").map((b) => b.textContent);
    expect(nomes.indexOf("Conta paga 3")).toBeGreaterThanOrEqual(0);
    expect(nomes.indexOf("Conta paga 3")).toBeLessThan(nomes.indexOf("Conta paga 7"));
    expect(nomes.indexOf("Conta paga 7")).toBeLessThan(nomes.indexOf("Conta paga 1"));
  });

  it("a conta criada pelo + de um grupo com mais de uma página nasce no topo dele e fica lá, focável, depois que o realce apaga (PADRÕES §20)", async () => {
    await montar(true);
    const grupo = grupoDe("A pagar");
    fireEvent.click(within(grupo).getByRole("button", { name: "Nova conta em “A pagar”" }));
    fireEvent.change(within(grupo).getByRole("textbox", { name: /em “A pagar”/ }), { target: { value: "Conta nova do volume" } });
    await act(async () => {
      fireEvent.click(within(grupo).getByRole("button", { name: "Criar" }));
    });
    // O realce (`useRecente`) apaga sozinho: no jsdom, sem os tokens de tempo, na hora. A conta fica.
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 0));
    });
    const titulo = within(grupoDe("A pagar")).getByRole("button", { name: "Conta nova do volume" });
    const linha = titulo.closest("tr") as HTMLElement;
    // Sem vencimento, ela viveria depois do corte; à vista, sobe para a primeira linha do grupo.
    expect(grupoDe("A pagar").querySelector("tr:not([data-faixa])")).toBe(linha);
    titulo.focus();
    expect(document.activeElement).toBe(titulo);
  });

  /** Fase 18 (D-18-09): a conta arquivada fica fora da carga normal; "Mostrar arquivadas" a traz para o grupo Arquivadas. */
  const mostrarArquivadas = async () => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivadas" }));
    });
  };

  it("a conta arquivada fica em Arquivadas, recolhida, e se diz arquivada na linha (U-177)", async () => {
    await montar();
    await mostrarArquivadas();
    const arquivadas = within(tabela()).getByRole("button", { name: "Arquivadas" });
    expect(arquivadas.getAttribute("aria-expanded")).toBe("false");
    expect(within(tabela()).queryByRole("button", { name: "Conta arquivada do volume" })).toBeNull();
    fireEvent.click(arquivadas);
    const linha = within(tabela()).getByRole("button", { name: "Conta arquivada do volume" }).closest("tr") as HTMLElement;
    // Fechamento · Frente B (U-272): o selo concorda com a conta.
    expect(within(linha).getByText("arquivada")).toBeTruthy();
    expect(within(linha).queryByText("arquivado")).toBeNull();
    // A ação rápida diz o motivo certo: arquivada, não um Campo que falta.
    const pagar = within(linha).getByRole("button", { name: new RegExp(`^Marcar Conta arquivada do volume, vence ${DATA}, como paga$`) });
    expect(pagar.getAttribute("aria-disabled")).toBe("true");
  });

  it("as ações rápidas dizem de que conta são, com o vencimento: títulos se repetem todo mês (U-185)", async () => {
    await montar();
    const linha = within(tabela()).getByRole("button", { name: "Conta a pagar 1" }).closest("tr") as HTMLElement;
    expect(within(linha).getByRole("button", { name: new RegExp(`^Abrir detalhes de Conta a pagar 1, vence ${DATA}$`) })).toBeTruthy();
    expect(within(linha).getByRole("button", { name: new RegExp(`^Autorizar o pagamento de Conta a pagar 1, vence ${DATA}$`) })).toBeTruthy();
    expect(within(linha).getByRole("button", { name: new RegExp(`^Marcar Conta a pagar 1, vence ${DATA}, como paga$`) })).toBeTruthy();
    expect(within(linha).getByRole("button", { name: new RegExp(`^Mais opções de Conta a pagar 1, vence ${DATA}$`) })).toBeTruthy();
    // O ⋯ leva à página da conta pelo mesmo nome do popup: um destino, um nome.
    fireEvent.click(within(linha).getByRole("button", { name: /^Mais opções de Conta a pagar 1/ }));
    expect(screen.getByRole("menuitem", { name: "Abrir em página cheia" })).toBeTruthy();
  });

  it("o ⋯ muda o Status como a tabela das Listas: a seção «Mudar Status», só com o nome, e a pergunta diz de onde e para onde", async () => {
    await montar();
    const linha = within(tabela()).getByRole("button", { name: "Conta a pagar 1" }).closest("tr") as HTMLElement;
    fireEvent.click(within(linha).getByRole("button", { name: /^Mais opções de Conta a pagar 1/ }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Mudar Status")).toBeTruthy();
    const nomeDoItem = (item: HTMLElement) => item.querySelector("span.block")?.textContent ?? "";
    // Nenhum item de Status repete o verbo "Mover para": mover é mudar de LUGAR (a regra do WP4 na tabela das Listas).
    expect(within(menu).getAllByRole("menuitem").map(nomeDoItem).filter((n) => n.startsWith("Mover para “"))).toHaveLength(0);
    const nomes = new Set(effectiveListConfig(state, CP.listId)!.statusSet.definitions.map((d) => d.name));
    const doStatus = within(menu).getAllByRole("menuitem").filter((item) => nomes.has(nomeDoItem(item)));
    expect(doStatus.length).toBeGreaterThan(0);
    // O motivo de um Status recusado vai na dica e na descrição, não em bloco embaixo do rótulo.
    for (const item of doStatus) expect(item.querySelector(".app-meta")).toBeNull();

    const livre = doStatus.find((item) => item.getAttribute("aria-disabled") !== "true");
    expect(livre).toBeDefined();
    const destino = nomeDoItem(livre!);
    fireEvent.click(livre!);
    const pergunta = screen.getByRole("alertdialog");
    expect(within(pergunta).getByRole("heading", { name: `Mudar o Status de “Conta a pagar 1” para “${destino}”?` })).toBeTruthy();
    expect(within(pergunta).getByRole("button", { name: `Mudar para “${destino}”` })).toBeTruthy();
  });

  it("numa conta arquivada, o ⋯ não repete o motivo embaixo de cada Status: ele vai na dica (U-177)", async () => {
    await montar();
    await mostrarArquivadas();
    fireEvent.click(within(tabela()).getByRole("button", { name: "Arquivadas" }));
    const linha = within(tabela()).getByRole("button", { name: "Conta arquivada do volume" }).closest("tr") as HTMLElement;
    fireEvent.click(within(linha).getByRole("button", { name: /^Mais opções de Conta arquivada do volume/ }));
    const menu = screen.getByRole("menu");
    const nomes = new Set(effectiveListConfig(state, CP.listId)!.statusSet.definitions.map((d) => d.name));
    const doStatus = within(menu)
      .getAllByRole("menuitem")
      .filter((item) => nomes.has(item.querySelector("span.block")?.textContent ?? ""));
    expect(doStatus.length).toBeGreaterThan(0);
    for (const item of doStatus) {
      expect(item.getAttribute("aria-disabled")).toBe("true");
      expect(item.getAttribute("title")).toBe(MOTIVO_DA_CONTA_ARQUIVADA);
    }
    // À vista, a frase do arquivamento aparece só nas duas ações rápidas do topo do menu, não uma vez por Status.
    const blocos = Array.from(menu.querySelectorAll(".app-meta")).filter((no) => no.textContent === MOTIVO_DA_CONTA_ARQUIVADA);
    expect(blocos.length).toBeLessThanOrEqual(2);
  });

  it("os cartões do topo seguem o filtro de Empresa da barra (U-174)", async () => {
    await montar();
    const cartaoAPagar = () => screen.getByRole("button", { name: /^A pagar: [\d.]+ contas?/ });
    expect(cartaoAPagar().getAttribute("aria-label")).not.toContain(`: ${DA_EMPRESA} contas`);
    fireEvent.click(screen.getByRole("combobox", { name: "Empresa" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: EMPRESA }));
    });
    expect(cartaoAPagar().getAttribute("aria-label")).toContain(`: ${DA_EMPRESA} contas`);
    // "Todas as Empresas" é uma opção de verdade (U-179): volta ao total sem "limpar".
    fireEvent.click(screen.getByRole("combobox", { name: "Empresa" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: "Todas as Empresas" }));
    });
    expect(cartaoAPagar().getAttribute("aria-label")).not.toContain(`: ${DA_EMPRESA} contas`);
  });

  it("ao fechar o popup, o foco volta à conta que estava aberta (U-206)", async () => {
    navegacao.params = new URLSearchParams({ tarefa: "tsk_vol_ap_1" });
    const { rerender } = await montar();
    // O diálogo se chama pela conta, e o topo à vista continua "Conta".
    expect(within(popupDaConta("Conta a pagar 1")).getByRole("heading", { level: 2, name: "Conta" })).toBeTruthy();
    navegacao.params = new URLSearchParams();
    await act(async () => {
      rerender(pagina());
    });
    expect(document.activeElement).toBe(within(tabela()).getByRole("button", { name: "Conta a pagar 1" }));
  });

  it("a conta aberta além da página fica à vista, e fechar o popup devolve o foco à linha dela (U-206)", async () => {
    navegacao.params = new URLSearchParams({ tarefa: `tsk_vol_ap_${A_PAGAR}` });
    const { rerender } = await montar();
    navegacao.params = new URLSearchParams();
    await act(async () => {
      rerender(pagina());
    });
    expect(document.activeElement).toBe(within(tabela()).getByRole("button", { name: `Conta a pagar ${A_PAGAR}` }));
  });
});

describe("terceira passada · P3-4: os cartões do topo (r2-fin-2-03, r2-fin-1-03)", FOLGA, () => {
  const cartao = (rotulo: string) => screen.getByRole("button", { name: new RegExp(`^${rotulo}: `) });

  it("a conta em autorização bancária vencida conta em «Aguardando autorização», com «1 vencida», e sai de Vencidas", async () => {
    const atrasada = state.tasks.find((t) => t.id === "tsk_vol_ap_2")!;
    atrasada.statusId = CP.status.emAutorizacao;
    atrasada.dueDate = { form: "civilDay", value: daqui(-5) };
    atrasada.title = "Autorização atrasada do volume";
    await montar();
    const autorizacao = cartao("Aguardando autorização");
    expect(autorizacao.getAttribute("aria-label")).toMatch(/, 1 vencida$/);
    // Na tabela, a conta mora no grupo da autorização (onde o Aprovador procura), e não em Vencidas.
    const titulo = within(tabela()).getByRole("button", { name: "Autorização atrasada do volume" });
    expect(grupoDe("Aguardando autorização").contains(titulo)).toBe(true);
    const vencidas = within(tabela()).queryByRole("button", { name: "Vencidas" })?.closest("tbody");
    expect(vencidas?.contains(titulo) ?? false).toBe(false);
    // A data da linha continua vermelha (a conta passou do vencimento).
    const data = titulo.closest("tr")!.querySelectorAll("td")[4] as HTMLElement;
    expect(data.style.color).toBe("var(--erro)");
  });

  it("a nota do cartão mora em linha própria, embaixo do valor, inteira: sem reticências nem `title` (valor em reais não corta)", async () => {
    await montar();
    const pagas = cartao("Pagas");
    const nota = [...pagas.querySelectorAll("span")].find((no) => /neste mês$/.test(no.textContent ?? "") && no.children.length === 0)!;
    expect(nota).toBeDefined();
    expect(nota.classList.contains("truncate")).toBe(false);
    expect(nota.getAttribute("title")).toBeNull();
    expect(nota.classList.contains("block")).toBe(true);
    // Não divide a linha com o valor: é filha do cartão, e o valor mora noutra.
    expect(nota.parentElement).toBe(pagas);
    const valor = pagas.querySelector(".ed-subtitulo") as HTMLElement;
    expect(valor.parentElement).not.toBe(nota.parentElement);
    // O nome do cartão continua com a nota.
    expect(pagas.getAttribute("aria-label")).toMatch(/neste mês$/);
  });
});

describe("segunda passada · a Tabela e a Linha do tempo da lente não montam tudo (U-166, U-022)", FOLGA, () => {
  it("a Tabela desenha uma página, nas colunas da conta, sem abrir nas pagas; a Linha do tempo, no máximo uma página de linhas", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Tabela" }));
    });
    const linhas = document.querySelectorAll("table tbody tr");
    expect(linhas.length).toBe(PAGINA_DE_CONTAS);
    expect(screen.getByRole("button", { name: /^Mostrar mais \d+ contas$/ })).toBeTruthy();
    expect(linhas[0]?.textContent).not.toMatch(/Conta paga/);
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual(expect.arrayContaining(["Valor", "Fornecedor", "Empresa"]));

    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Linha do tempo" }));
    });
    expect(screen.queryAllByRole("slider").length).toBeLessThanOrEqual(50);
  });

  it("terceira passada · P3-4 (r2-trabalho-2-1-02): a Tabela das contas segue a conta das larguras: o título no teto e as colunas com o mínimo do tema", async () => {
    // Vencida e em autorização bancária: o grupo dela abre a Tabela (a ordem da lente), então ela cai na primeira página.
    const vencida = state.tasks.find((t) => t.id === "tsk_vol_ap_1")!;
    vencida.statusId = CP.status.emAutorizacao;
    vencida.dueDate = { form: "civilDay", value: daqui(-3) };
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Tabela" }));
    });
    const cabecalho = (rotulo: string) => [...document.querySelectorAll<HTMLElement>("table thead th")].find((th) => th.textContent?.startsWith(rotulo))!;
    expect([...cabecalho("Conta").classList].some((classe) => /(^|:)w-/.test(classe))).toBe(false);
    expect(cabecalho("Empresa").className).toContain("w-32");
    expect(cabecalho("Empresa").className).toContain("hidden @5xl:table-cell");
    expect(cabecalho("Responsáveis").className).toContain("hidden @min-[82rem]:table-cell");
    const titulo = screen.getByRole("button", { name: "Conta a pagar 1" });
    expect([...(titulo.parentElement as HTMLElement).classList]).toEqual(expect.arrayContaining(["block", "w-0", "min-w-full"]));
    const linha = titulo.closest("tr") as HTMLElement;
    // Revisão do P3-4: o Status tem teto só abaixo de `@4xl` (era `@5xl`); dali, 12rem e a coluna cresce com o nome. Em
    // 1280 com o menu aberto (uns 60 a 62rem), "em autorização bancária" cortava em toda linha.
    expect(cabecalho("Status").className).toContain("w-36 @4xl:w-48");
    const status = within(linha).getByRole("button", { name: /^Status de Conta a pagar 1: / });
    expect([...(status.parentElement as HTMLElement).classList]).toEqual(expect.arrayContaining(["w-0", "min-w-full", "@4xl:w-auto"]));
    // A marca de vencida é o ícone (a pílula alargava a coluna), como na tabela das Listas. O leitor de tela a ouve pelo
    // NOME da célula: a conta se edita, a célula é um botão, e o `aria-label` dele substitui o conteúdo (o "Vencida"
    // escondido de dentro não chegava a ser lido). Revisão do P3-4.
    expect(within(linha).getByRole("button", { name: new RegExp(`^Vencimento de Conta a pagar 1: ${DATA}, vencida$`) })).toBeTruthy();
    expect(linha.querySelector('[title="Vencida"] svg')).not.toBeNull();
  });

  it("revisão do P3-4: a conta em dia não diz «vencida» no nome da célula do Vencimento", async () => {
    // Em autorização bancária e em dia: o grupo dela abre a Tabela, então ela cai na primeira página.
    const emDia = state.tasks.find((t) => t.id === "tsk_vol_ap_1")!;
    emDia.statusId = CP.status.emAutorizacao;
    emDia.dueDate = { form: "civilDay", value: daqui(5) };
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Tabela" }));
    });
    const linha = screen.getByRole("button", { name: "Conta a pagar 1" }).closest("tr") as HTMLElement;
    expect(within(linha).getByRole("button", { name: new RegExp(`^Vencimento de Conta a pagar 1: ${DATA}$`) })).toBeTruthy();
    expect(linha.querySelector('[title="Vencida"]')).toBeNull();
  });
});

/**
 * Terceira passada · P3-4 (U-166): a página monta só a peça que a largura pede (`useConsultaDeMidia`). O jsdom não tem
 * `matchMedia` (a tela é larga, como no servidor); a tela estreita é este dublê, que diz não ao `(min-width: 40rem)`.
 */
function telaEstreita(): void {
  vi.stubGlobal("matchMedia", (consulta: string) => ({
    matches: false,
    media: consulta,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
}

describe("no celular, a ação primeiro e o histórico recolhido (U-166)", FOLGA, () => {
  it("as contas em aberto vêm primeiro e o histórico grande fica atrás de 'Mostrar o histórico'", async () => {
    telaEstreita();
    await montar();
    // Na tela estreita, só a pilha do celular monta: a tabela nem está no DOM.
    expect(document.querySelector("table")).toBeNull();
    const celular = document.querySelector(".sm\\:hidden") as HTMLElement;
    expect(within(celular).getAllByRole("listitem")[0]?.textContent).not.toMatch(/Conta paga/);
    expect(within(celular).queryAllByText(/^Conta paga \d+$/)).toHaveLength(0);
    const historico = within(celular).getByRole("button", { name: /^Mostrar o histórico \(\d+\)$/ });
    expect(historico.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(historico);
    expect(within(celular).getAllByText(/^Conta paga \d+$/).length).toBeGreaterThan(0);
    expect(within(celular).getByRole("button", { name: /^Recolher o histórico/ }).getAttribute("aria-expanded")).toBe("true");
    // O "Mostrar mais" do celular também diz de que pilha é.
    expect(within(celular).getByRole("button", { name: /^Mostrar mais \d+ em aberto$/ })).toBeTruthy();
  });

  it("terceira passada · P3-4: na tela larga só a tabela monta, sem a pilha do celular escondida no DOM", async () => {
    await montar();
    expect(document.querySelector("table")).not.toBeNull();
    const celular = document.querySelector(".sm\\:hidden") as HTMLElement;
    // O invólucro fica (o HTML do servidor nunca mostra a peça errada), vazio: era a pilha inteira, escondida pelo CSS.
    expect(celular).not.toBeNull();
    expect(celular.childElementCount).toBe(0);
    expect(screen.queryByRole("button", { name: /^Mostrar o histórico/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Mostrar mais \d+ em aberto$/ })).toBeNull();
  });
});

describe("o Quadro também não monta milhares de cartões (U-166)", FOLGA, () => {
  it("cada coluna desenha uma página de cartões e 'Mostrar mais', com o nome da coluna, traz a seguinte; a coluna vazia fala em conta (U-216)", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const colunaPaga = screen.getByRole("heading", { name: /^pago,/ }).closest(".trilho") as HTMLElement;
    const cartoes = () => colunaPaga.querySelectorAll<HTMLElement>(".card-negocio");
    // Terceira passada · P3-4 (U-034): a coluna de histórico nasce recolhida; aberta, desenha uma página.
    expect(cartoes()).toHaveLength(0);
    fireEvent.click(within(colunaPaga).getByRole("button", { name: /^Mostrar \d+ contas em “pago”$/ }));
    expect(cartoes()).toHaveLength(30);
    fireEvent.click(within(colunaPaga).getByRole("button", { name: "Mostrar mais 30 em pago" }));
    expect(cartoes()).toHaveLength(60);
    // O foco vai ao primeiro cartão que chegou.
    expect(document.activeElement).toBe(cartoes()[30]);
    expect(screen.getAllByText(/^Nenhuma conta em “/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Nenhuma Tarefa em “/)).toBeNull();
  });

  it("a coluna de histórico vem do pagamento mais recente: a conta paga por último abre a coluna", async () => {
    pagaEm(`tsk_vol_pg_${PAGAS}`, depoisDeTudo());
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const colunaPaga = screen.getByRole("heading", { name: /^pago,/ }).closest(".trilho") as HTMLElement;
    fireEvent.click(within(colunaPaga).getByRole("button", { name: /^Mostrar \d+ contas em “pago”$/ }));
    expect(colunaPaga.querySelector(".card-negocio")?.textContent).toContain(`Conta paga ${PAGAS}`);
  });

  it("terceira passada · P3-4 (U-034): na lente recolhem as colunas de histórico (pago, negado); «aprovado», de categoria concluída, ainda espera o «pago» e fica aberta", async () => {
    const umaAPagar = state.tasks.find((t) => t.id === "tsk_vol_ap_1")!;
    umaAPagar.statusId = CP.status.aprovado;
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const colunaPaga = screen.getByRole("heading", { name: /^pago,/ }).closest(".trilho") as HTMLElement;
    expect(colunaPaga.querySelectorAll(".card-negocio")).toHaveLength(0);
    expect(within(colunaPaga).getByText(/^[\d.]+ contas recolhidas$/)).toBeTruthy();
    const colunaAprovada = screen.getByRole("heading", { name: /^aprovado,/ }).closest(".trilho") as HTMLElement;
    expect(colunaAprovada.querySelectorAll(".card-negocio")).toHaveLength(1);
    expect(within(colunaAprovada).queryByRole("button", { name: /^(Mostrar|Recolher) / })).toBeNull();
  });
});

/*
 * Revisão do P3-4 (U-166, parte 4): o ⋯ da linha da lente e o do cartão do Quadro passam os itens como FUNÇÃO, que o
 * `ActionMenu` só chama aberto. A seção "Mudar Status" pergunta ao domínio por Status (`statusOptionRefusal`, que resolve
 * a configuração da Lista), e cada linha à vista fazia isso a cada desenho. Se um dos dois voltar a passar a lista, o tipo
 * continua aceito (a segunda assinatura) e o menu funciona igual: só estes casos caem.
 */
describe("revisão do P3-4 (U-166, parte 4): o ⋯ fechado não pergunta os Status ao domínio", FOLGA, () => {
  it("na lente, cada linha à vista só pergunta as ações rápidas dela (no máximo duas); abrir o ⋯ de uma conta pergunta a seção «Mudar Status» só dela", async () => {
    espiao.perguntas = [];
    await montar();
    const rapidas = new Set(financeProfileOf(CP.listId)!.quickActions.map((acao) => acao.statusId));
    const linhasAVista = tabela().querySelectorAll("tbody tr:not([data-faixa])").length;
    expect(linhasAVista).toBeGreaterThan(0);
    // Com os ⋯ fechados: nenhum Status fora das ações rápidas, e no máximo duas perguntas distintas por conta à vista.
    expect(espiao.perguntas.length).toBeGreaterThan(0);
    expect(espiao.perguntas.filter(([, status]) => !rapidas.has(status))).toEqual([]);
    const porConta = new Map<string, Set<string>>();
    for (const [conta, status] of espiao.perguntas) porConta.set(conta, (porConta.get(conta) ?? new Set()).add(status));
    expect(porConta.size).toBeLessThanOrEqual(linhasAVista);
    for (const [conta, status] of porConta) expect(status.size, conta).toBeLessThanOrEqual(2);

    // Aberto o ⋯ de uma conta, as perguntas novas são as da seção "Mudar Status" dela, e só dela.
    const linha = within(tabela()).getByRole("button", { name: "Conta a pagar 1" }).closest("tr") as HTMLElement;
    const antes = espiao.perguntas.length;
    fireEvent.click(within(linha).getByRole("button", { name: /^Mais opções de Conta a pagar 1/ }));
    expect(within(screen.getByRole("menu")).getByText("Mudar Status")).toBeTruthy();
    const novas = espiao.perguntas.slice(antes).filter(([, status]) => !rapidas.has(status));
    expect(novas.length).toBeGreaterThan(0);
    expect(new Set(novas.map(([conta]) => conta))).toEqual(new Set(["tsk_vol_ap_1"]));
  });

  it("no Quadro, nenhum cartão pergunta com o ⋯ fechado; abrir o ⋯ de um cartão pergunta os Status dele, e só dele", async () => {
    // Direto no Quadro (`?visao=quadro`): a tabela da lente nunca monta, e as perguntas são só dos cartões.
    navegacao.params = new URLSearchParams({ visao: "quadro" });
    espiao.perguntas = [];
    await montar();
    const cartoes = document.querySelectorAll<HTMLElement>("[data-cartao]");
    expect(cartoes.length).toBeGreaterThan(0);
    expect(espiao.perguntas).toEqual([]);

    // Um cartão de conta ativa: o ⋯ da arquivada já sabe o motivo e não pergunta nada ao domínio.
    const cartao = [...cartoes].find((no) => state.tasks.find((t) => t.id === no.dataset.cartao)?.lifecycle === "ativo");
    if (!cartao) throw new Error("o Quadro precisa de um cartão de conta ativa à vista");
    fireEvent.click(within(cartao.parentElement as HTMLElement).getByRole("button", { name: /^Mais opções de / }));
    expect(within(screen.getByRole("menu")).getByText("Mudar Status")).toBeTruthy();
    expect(espiao.perguntas.length).toBeGreaterThan(0);
    expect(new Set(espiao.perguntas.map(([conta]) => conta))).toEqual(new Set([cartao.dataset.cartao]));
  });
});

describe("o popup da conta (U-167, U-168, U-177)", FOLGA, () => {
  it("abre com o resumo à vista: valor, quem recebe com o documento e a forma com o dado dela", async () => {
    const conta = state.tasks.find((t) => t.id === "tsk_vol_ap_2")!;
    state.tasks[state.tasks.indexOf(conta)] = {
      ...conta,
      fieldValues: [
        ...conta.fieldValues.filter(
          (v) => !([CP.fields.forma, CP.fields.chavePix, CP.fields.nomeFornecedor, CP.fields.cnpj, CP.fields.pessoa, CP.fields.fornecedor] as readonly string[]).includes(v.definitionId),
        ),
        { definitionId: CP.fields.forma, value: "Chave Pix", state: "ativo" },
        { definitionId: CP.fields.chavePix, value: "pix@globaltel.exemplo", state: "ativo" },
        { definitionId: CP.fields.nomeFornecedor, value: "Globaltel Internet", state: "ativo" },
        { definitionId: CP.fields.fornecedor, value: "CNPJ", state: "ativo" },
        { definitionId: CP.fields.cnpj, value: "30.831.075/0001-85", state: "ativo" },
      ] as Task["fieldValues"],
    };
    navegacao.params = new URLSearchParams({ tarefa: "tsk_vol_ap_2" });
    await montar();
    const resumo = within(popupDaConta("Conta a pagar 2")).getByRole("region", { name: "Resumo da conta" });
    expect(within(resumo).getByText("Valor")).toBeTruthy();
    // "Quem recebe", não "Fornecedor": o Campo "Fornecedor" da ficha guarda o tipo do documento.
    expect(within(resumo).getByText("Quem recebe")).toBeTruthy();
    expect(within(resumo).queryByText("Fornecedor")).toBeNull();
    expect(within(resumo).getByText("Globaltel Internet")).toBeTruthy();
    expect(within(resumo).getByText("CNPJ 30.831.075/0001-85")).toBeTruthy();
    expect(within(resumo).getByText("Chave Pix")).toBeTruthy();
    expect(within(resumo).getByText("Chave Pix: pix@globaltel.exemplo")).toBeTruthy();
  });

  it("sem Valor, o resumo diz 'não informado' (não R$ 0,00); com a Chave Pix escolhida e vazia, diz que a chave falta", async () => {
    const conta = state.tasks.find((t) => t.id === "tsk_vol_ap_3")!;
    state.tasks[state.tasks.indexOf(conta)] = {
      ...conta,
      fieldValues: [
        ...conta.fieldValues.filter((v) => !([CP.fields.valor, CP.fields.forma, CP.fields.chavePix] as readonly string[]).includes(v.definitionId)),
        { definitionId: CP.fields.forma, value: "Chave Pix", state: "ativo" },
      ] as Task["fieldValues"],
    };
    navegacao.params = new URLSearchParams({ tarefa: "tsk_vol_ap_3" });
    await montar();
    const resumo = within(popupDaConta("Conta a pagar 3")).getByRole("region", { name: "Resumo da conta" });
    const valor = within(resumo).getByText("Valor").parentElement as HTMLElement;
    expect(within(valor).getByText("não informado")).toBeTruthy();
    expect(within(valor).queryByText(/R\$/)).toBeNull();
    expect(within(resumo).getByText("Chave Pix: não informada")).toBeTruthy();
  });

  it("numa conta arquivada, o popup diz que ela está arquivada, e a ação do rodapé nunca fica ligada (U-177)", async () => {
    navegacao.params = new URLSearchParams({ tarefa: "tsk_vol_arq" });
    await montar();
    const popup = popupDaConta("Conta arquivada do volume");
    // Terceira passada · P3-4: afrouxado para valer antes e depois da fusão com o P3-5, cujo U-177 tira o botão do rodapé
    // da conta arquivada. O popup diz "arquivada"; "Marcar como paga" está ausente ou desligado (com o motivo do
    // arquivamento, sem apontar um caminho para desarquivar), nunca ligado; e "Abrir em página cheia" continua.
    expect(popup.textContent ?? "").toMatch(/arquivada/);
    const acao = within(popup).queryByRole("button", { name: "Marcar como paga" });
    if (acao) {
      expect(acao.getAttribute("aria-disabled")).toBe("true");
      const motivo = (acao.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");
      expect(motivo).toMatch(/arquivada/);
      expect(motivo).not.toMatch(/desarquiv/i);
    }
    expect(within(popup).getByRole("link", { name: "Abrir em página cheia" })).toBeTruthy();
  });
});
