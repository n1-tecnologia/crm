// @vitest-environment jsdom
/**
 * Segunda passada do pente fino (G1) — a ficha de uma CONTA (a lente financeira), no popup e na página cheia:
 *  - U-169: "Rastrear tempo" não aparece numa conta (ninguém conta horas numa conta a pagar);
 *  - U-204: a seção Campos mostra o que se preenche agora (o dado da forma de pagamento escolhida, o documento do
 *    tipo escolhido, o que algum Status pede), some com o vazio de outra forma de pagamento e recolhe os outros vazios
 *    em "Mostrar N campos vazios"; a Integração manual e, para a Pessoa da conta (Convidado), o Anexo e a Data de
 *    Emissão nunca recolhem;
 *  - U-205: a página cheia tem a ação principal do popup ("Marcar como paga", "Autorizar pagamento"), com o motivo à
 *    vista quando desligada; numa Tarefa comum, não; na lixeira, a faixa não aparece e o popup diz a lixeira.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP, createTask, guestFieldWriter, setTaskFieldValue } from "@n1/dominio/operations";
import { effectiveListConfig } from "@n1/dominio/derive";
import { CAMPOS_SOLICITACAO_DE_PAGAMENTO } from "@n1/dominio/solicitacao-de-pagamento";
import { evoluirConfiguracaoDeSolicitacoes, LISTA_ID as LISTA_SOLICITACOES } from "@n1/dominio/solicitacao-de-pagamento-evolver";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useRun } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { camposDaContaAPagar, TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { ContaDrawer, MOTIVO_DA_CONTA_NA_LIXEIRA } from "@/features/estrutura/financeiro/conta-drawer";
import { MOTIVO_DA_CONTA_NA_LIXEIRA as MOTIVO_NA_LIXEIRA_DO_MODULO } from "@/features/estrutura/financeiro/motivos-da-conta";
import { MOTIVO_DA_CONTA_ARQUIVADA } from "@/features/estrutura/financeiro/lens";
import TarefaPage from "@/app/(shell)/estrutura/tarefas/[tarefa]/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const CONTA = "tsk_cp_thiago_out";
/** A Pessoa da conta (Papel Convidado): vê a própria conta e preenche só Anexo e Data de Emissão. */
const PESSOA_DA_CONTA = "mem_thiago_pereira";

let state: DataState;
let dono: string;
let conta: Task;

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
  conta = state.tasks.find((t) => t.id === CONTA)!;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => ({
      tipo: "estado",
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

async function montar(no: React.ReactNode, memberId = dono) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        {no}
      </StoreProvider>,
    );
  });
}

/**
 * Desmarca a Integração manual pelo `run()` do store: o gesto da jornada do Financeiro (`desmarcarEscolha`), que a tela
 * não oferece (o seletor não tem opção vazia, e a jornada troca o valor por nulo no caminho).
 */
function Desmarcador() {
  const run = useRun();
  return (
    <button type="button" onClick={() => run((data, eu) => setTaskFieldValue(data, eu, CONTA, CP.fields.integracaoManual, null))}>
      desmarcar-integracao-manual
    </button>
  );
}

/** Os Campos da conta: só os do teste preenchidos. */
function comCampos(valores: Readonly<Record<string, unknown>>) {
  conta.fieldValues = Object.entries(valores).map(([definitionId, value]) => ({ definitionId, value, state: "ativo" })) as Task["fieldValues"];
}

const linha = (rotulo: string) => screen.queryByRole("button", { name: new RegExp(`^${rotulo} `) });

describe("Rastrear tempo numa conta (U-169)", () => {
  it("não aparece no popup da conta, mesmo com o registro de tempo ligado na Lista", async () => {
    expect(effectiveListConfig(state, conta.listId)?.features.registroDeTempo).toBe(true);
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(screen.queryByText("Rastrear tempo")).toBeNull();
    expect(screen.queryByRole("button", { name: "Começar a contar tempo" })).toBeNull();
  });
});

describe("Os Campos de uma conta a pagar (U-204)", () => {
  it("com a Chave Pix escolhida: a chave à vista, os dados das outras formas fora, e os outros vazios recolhidos", async () => {
    comCampos({ [CP.fields.centroDeCusto]: "TRIA", [CP.fields.forma]: "Chave Pix", [CP.fields.valor]: 100 });
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);

    // O que se preenche agora: o dado da forma escolhida, o que o Status pede e a Empresa.
    for (const rotulo of ["Chave pix", "Categoria de pagamento", "Fornecedor", "Nome do fornecedor", "Empresa", "Centro de Custo", "Forma de pagamento", "Valor"]) {
      expect(linha(rotulo), rotulo).not.toBeNull();
    }
    // O vazio de outra forma de pagamento não se aplica: nem recolhido.
    const deOutraForma = ["Código de barras", "Boleto", "Pix copia e cola", "QR Code"];
    for (const rotulo of deOutraForma) expect(linha(rotulo), rotulo).toBeNull();
    // Os outros vazios recolhem.
    expect(linha("BU")).toBeNull();
    expect(linha("WhatsApp")).toBeNull();
    const mostrar = screen.getByRole("button", { name: /^Mostrar \d+ Campos vazios$/ });
    expect(mostrar.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(mostrar);
    expect(linha("BU")).not.toBeNull();
    expect(linha("WhatsApp")).not.toBeNull();
    for (const rotulo of deOutraForma) expect(linha(rotulo), rotulo).toBeNull();
    const esconder = screen.getByRole("button", { name: "Esconder os Campos vazios" });
    expect(esconder.getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(esconder.getAttribute("aria-controls") ?? "")).not.toBeNull();
  });

  it("a Pessoa da conta (Convidado) vê à vista o Anexo e a Data de Emissão que ela preenche, sem expandir nada", async () => {
    expect(guestFieldWriter(state, PESSOA_DA_CONTA, CONTA)).toEqual([CP.fields.anexo, CP.fields.dataEmissao]);
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />, PESSOA_DA_CONTA);
    // A faixa promete os dois; a seção Campos os mostra, vazios e editáveis, sem "Mostrar N campos vazios".
    expect(screen.getByText(/Você pode preencher Anexo e Data de Emissão e comentar\./)).toBeTruthy();
    for (const rotulo of ["Anexo", "Data de Emissão"]) {
      const botao = linha(rotulo);
      expect(botao, rotulo).not.toBeNull();
      expect(botao?.getAttribute("aria-disabled"), rotulo).not.toBe("true");
    }
    // Os vazios que ela não edita continuam recolhidos.
    expect(linha("WhatsApp")).toBeNull();
    expect(screen.getByRole("button", { name: /^Mostrar (1 Campo vazio|\d+ Campos vazios)$/ })).toBeTruthy();
  });

  it("para o Financeiro, o Anexo e a Data de Emissão vazios recolhem (a regra é de quem os preenche como Convidado)", async () => {
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(linha("Anexo")).toBeNull();
    expect(linha("Data de Emissão")).toBeNull();
  });

  it("a Integração manual fica à vista vazia, sem expandir nada, e continua à vista depois de esvaziada", async () => {
    comCampos({ [CP.fields.centroDeCusto]: "TRIA", [CP.fields.forma]: "Chave Pix", [CP.fields.valor]: 100 });
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(linha("Integração manual")?.textContent).toContain("Vazio");
    cleanup();

    // O mesmo gesto da jornada do Financeiro: marcar "Manual" e depois desmarcar (o valor volta a nulo).
    comCampos({ [CP.fields.centroDeCusto]: "TRIA", [CP.fields.forma]: "Chave Pix", [CP.fields.valor]: 100, [CP.fields.integracaoManual]: "Manual" });
    await montar(
      <>
        <Desmarcador />
        <TarefaCompleta taskId={CONTA} modo="popup" />
      </>,
    );
    expect(linha("Integração manual")?.textContent).toContain("Manual");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "desmarcar-integracao-manual" }));
    });
    // Esvaziada, a linha continua lá (é por ela que a jornada confere que o valor saiu), agora "Vazio".
    expect(linha("Integração manual")?.textContent).toContain("Vazio");
  });

  it("um Campo preenchido nunca some, nem o de outra forma de pagamento", async () => {
    comCampos({ [CP.fields.centroDeCusto]: "TRIA", [CP.fields.forma]: "Chave Pix", [CP.fields.codigoBarras]: "34191.79001 01043.510047 91020.150008 1 96610000012345" });
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(linha("Código de barras")).not.toBeNull();
  });

  it("camposDaContaAPagar: o requisito com condição põe à vista só o Campo da escolha feita", () => {
    const status = effectiveListConfig(state, conta.listId)!.statusSet.definitions;
    const definicoes = effectiveListConfig(state, conta.listId)!.fieldDefinitionIds.map((id) => state.fieldDefinitions.find((d) => d.id === id)!);
    const nomes = (lista: readonly { readonly name: string }[]) => lista.map((d) => d.name);

    comCampos({ [CP.fields.forma]: "Boleto", [CP.fields.fornecedor]: "CNPJ" });
    const comBoleto = camposDaContaAPagar(status, conta, definicoes);
    expect(nomes(comBoleto.visiveis)).toEqual(expect.arrayContaining(["Código de barras", "Boleto", "CNPJ"]));
    expect(nomes(comBoleto.naoSeAplicam)).toEqual(expect.arrayContaining(["Chave pix", "Pix copia e cola", "QR Code", "CPF"]));

    comCampos({});
    const semForma = camposDaContaAPagar(status, conta, definicoes);
    // Sem forma escolhida, nenhum dado de pagamento se aplica ainda: recolhem, não somem.
    expect(nomes(semForma.vazios)).toEqual(expect.arrayContaining(["Chave pix", "Código de barras", "Boleto", "Pix copia e cola", "QR Code"]));
    expect(semForma.naoSeAplicam).toEqual([]);
    // A ordem é a da Lista, nas três partes juntas.
    const todos = [...semForma.visiveis, ...semForma.vazios, ...semForma.naoSeAplicam];
    expect(todos).toHaveLength(definicoes.length);
    // Vazias, a Empresa e a Integração manual ficam à vista; o Anexo e a Data de Emissão recolhem para quem não os
    // preenche como Convidado, e ficam à vista para quem os preenche.
    expect(nomes(semForma.visiveis)).toEqual(expect.arrayContaining(["Empresa", "Integração manual"]));
    expect(nomes(semForma.vazios)).toEqual(expect.arrayContaining(["Anexo", "Data de Emissão"]));
    const doConvidado = camposDaContaAPagar(status, conta, definicoes, [CP.fields.anexo, CP.fields.dataEmissao]);
    expect(nomes(doConvidado.visiveis)).toEqual(expect.arrayContaining(["Anexo", "Data de Emissão"]));
    expect(nomes(doConvidado.vazios)).not.toContain("Anexo");
  });

  it("o Campo de moeda lê «1.500» como mil e quinhentos (a regra do Valor do Negócio), e o que ela recusa não grava", async () => {
    comCampos({ [CP.fields.centroDeCusto]: "TRIA" });
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    fireEvent.click(linha("Valor") as HTMLElement);
    const campo = screen.getByRole("textbox", { name: "Valor" }) as HTMLInputElement;
    expect(campo.getAttribute("inputmode")).toBe("decimal");
    fireEvent.change(campo, { target: { value: "1.500" } });
    await act(async () => {
      fireEvent.keyDown(campo, { key: "Enter" });
      campo.blur();
    });
    // O editor remonta com o valor GRAVADO, à brasileira: 1500 (era 1,5 no campo numérico do navegador).
    expect(screen.getByRole("textbox", { name: "Valor" })).toHaveProperty("value", "1.500,00");

    const deNovo = screen.getByRole("textbox", { name: "Valor" });
    fireEvent.change(deNovo, { target: { value: "1,5,0" } });
    await act(async () => {
      fireEvent.blur(deNovo);
    });
    expect(screen.getByText(/“Valor”: informe um valor em reais com até 2 casas decimais/)).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Valor" })).toHaveProperty("value", "1.500,00");
  });

  it("o Campo de moeda aceita o sinal: «-1.500,00» grava menos mil e quinhentos (um Desconto, um Estorno)", async () => {
    comCampos({ [CP.fields.centroDeCusto]: "TRIA" });
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    fireEvent.click(linha("Valor") as HTMLElement);
    const campo = screen.getByRole("textbox", { name: "Valor" });
    fireEvent.change(campo, { target: { value: "-1.500,00" } });
    await act(async () => {
      fireEvent.blur(campo);
    });
    // Gravado como número negativo e mostrado à brasileira, com o sinal.
    expect(screen.getByRole("textbox", { name: "Valor" })).toHaveProperty("value", "-1.500,00");
    expect(screen.queryByText(/informe um valor em reais/)).toBeNull();

    // "R$ -150" também vale; "--150" a regra recusa, e o campo volta ao gravado.
    const deNovo = screen.getByRole("textbox", { name: "Valor" });
    fireEvent.change(deNovo, { target: { value: "R$ -150" } });
    await act(async () => {
      fireEvent.blur(deNovo);
    });
    expect(screen.getByRole("textbox", { name: "Valor" })).toHaveProperty("value", "-150,00");
    const terceiro = screen.getByRole("textbox", { name: "Valor" });
    fireEvent.change(terceiro, { target: { value: "--150" } });
    await act(async () => {
      fireEvent.blur(terceiro);
    });
    expect(screen.getByText(/“Valor”: informe um valor em reais com até 2 casas decimais/)).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Valor" })).toHaveProperty("value", "-150,00");
  });

  it("numa Tarefa comum, os Campos não recolhem (a regra é da conta a pagar)", async () => {
    const comum = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    comum.fieldValues = [];
    await montar(<TarefaCompleta taskId={comum.id} modo="popup" />);
    expect(screen.queryByRole("button", { name: /campos vazios/i })).toBeNull();
  });
});

describe("A ação principal da conta na página cheia (U-205)", () => {
  /** A página de verdade: o `use(params)` precisa de um Suspense em volta. */
  async function abrirAPagina(tarefa: string) {
    await montar(
      <Suspense fallback={null}>
        <TarefaPage params={Promise.resolve({ tarefa })} />
      </Suspense>,
    );
  }

  it("a página da conta tem a ação do rodapé do popup, com o motivo à vista quando desligada", async () => {
    await abrirAPagina(CONTA);
    const faixa = await screen.findByRole("group", { name: "Ação da conta" });
    const acao = within(faixa).getByRole("button", { name: "Marcar como paga" });
    expect(acao.getAttribute("aria-disabled")).toBe("true");
    const motivo = (acao.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ")
      .trim();
    expect(motivo).not.toBe("");
    // À vista, ao lado do botão: o mesmo texto da descrição.
    expect(faixa.querySelector("[data-motivo-da-acao]")?.textContent).toBe(motivo);
  });

  it("a conta em autorização bancária oferece «Autorizar pagamento» (a primeira ação rápida que se aplica), como o popup", async () => {
    conta.statusId = CP.status.emAutorizacao;
    await abrirAPagina(CONTA);
    const faixa = await screen.findByRole("group", { name: "Ação da conta" });
    expect(within(faixa).getByRole("button", { name: "Autorizar pagamento" })).toBeTruthy();
    expect(within(faixa).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
  });

  it("confirmar na página muda o Status da conta, como no popup: a faixa passa à ação seguinte", async () => {
    conta.statusId = CP.status.emAutorizacao;
    await abrirAPagina(CONTA);
    const faixa = await screen.findByRole("group", { name: "Ação da conta" });
    const autorizar = within(faixa).getByRole("button", { name: "Autorizar pagamento" });
    expect(autorizar.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(autorizar);
    const confirmacao = screen.getByRole("alertdialog");
    expect(within(confirmacao).getByText(`Autorizar pagamento: “${conta.title}”?`)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(confirmacao).getByRole("button", { name: "Autorizar pagamento" }));
    });
    expect(within(screen.getByRole("group", { name: "Ação da conta" })).getByRole("button", { name: "Marcar como paga" })).toBeTruthy();
  });

  it("na lixeira, a página não tem a faixa da conta: a da lixeira já diz que é só leitura e tem o Restaurar", async () => {
    conta.lifecycle = "naLixeira";
    await abrirAPagina(CONTA);
    await screen.findAllByRole("heading", { level: 1 });
    expect(screen.getByText(/^Esta Tarefa está na lixeira e é só leitura\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restaurar" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Ação da conta" })).toBeNull();
    // A mesma tela não diz "arquivada" de uma conta que está na lixeira.
    expect(screen.queryByText(MOTIVO_DA_CONTA_ARQUIVADA)).toBeNull();
    expect(document.querySelector("[data-motivo-da-acao]")).toBeNull();
  });

  it("arquivada, a página mantém a faixa, com o motivo do arquivamento e sem o botão desligado (U-177)", async () => {
    conta.lifecycle = "arquivado";
    await abrirAPagina(CONTA);
    const faixa = await screen.findByRole("group", { name: "Ação da conta" });
    // Terceira passada · P3-5 (U-177): nenhum Status tira a conta do arquivamento; a faixa diz só o motivo, à vista e lido.
    expect(within(faixa).queryByRole("button")).toBeNull();
    const motivo = faixa.querySelector("[data-motivo-da-acao]") as HTMLElement;
    expect(motivo.textContent).toBe(MOTIVO_DA_CONTA_ARQUIVADA);
    expect(motivo.getAttribute("aria-hidden")).toBeNull();
  });

  it("no popup, a conta na lixeira diz a lixeira no motivo da ação, não o arquivamento", async () => {
    conta.lifecycle = "naLixeira";
    await montar(<ContaDrawer taskId={CONTA} onClose={() => undefined} report={() => undefined} />);
    const dialogo = screen.getByRole("dialog");
    const acao = within(dialogo).getByRole("button", { name: "Marcar como paga" });
    expect(acao.getAttribute("aria-disabled")).toBe("true");
    expect(dialogo.querySelector("footer [data-motivo-da-acao]")?.textContent).toBe(MOTIVO_DA_CONTA_NA_LIXEIRA);
    expect(within(dialogo).queryByText(MOTIVO_DA_CONTA_ARQUIVADA)).toBeNull();
  });

  it("numa Tarefa comum a página não tem a faixa da conta", async () => {
    const comum = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    await abrirAPagina(comum.id);
    await screen.findAllByRole("heading", { level: 1 });
    expect(screen.queryByRole("group", { name: "Ação da conta" })).toBeNull();
  });

  it("o popup da conta usa a mesma peça no rodapé, com o motivo à vista", async () => {
    await montar(<ContaDrawer taskId={CONTA} onClose={() => undefined} report={() => undefined} />);
    const dialogo = screen.getByRole("dialog");
    const acao = within(dialogo).getByRole("button", { name: "Marcar como paga" });
    expect(acao.getAttribute("aria-disabled")).toBe("true");
    expect(dialogo.querySelector("footer [data-motivo-da-acao]")?.textContent).not.toBe("");
    // A faixa da página não aparece no popup: lá a ação mora no rodapé.
    expect(within(dialogo).queryByRole("group", { name: "Ação da conta" })).toBeNull();
  });
});

/* ── Terceira passada · P3-5 ─────────────────────────────────────────────────────────────────────────────────── */

/** A página de verdade da Tarefa (o `use(params)` pede um Suspense em volta). */
async function abrirAPaginaDa(tarefa: string) {
  await montar(
    <Suspense fallback={null}>
      <TarefaPage params={Promise.resolve({ tarefa })} />
    </Suspense>,
  );
  await screen.findAllByRole("heading", { level: 1 });
}

/** Um Campo de data "Data Vencimento" (o nome que a importação do ClickUp traz) com este dia na Tarefa. */
function comDataVencimento(tarefa: Task, dia: string, nome = "Data Vencimento") {
  state.fieldDefinitions.push({ ...state.fieldDefinitions.find((d) => d.id === CP.fields.dataEmissao)!, id: "fd_teste_data_vencimento", name: nome, type: "date" });
  tarefa.fieldValues = [...tarefa.fieldValues, { definitionId: "fd_teste_data_vencimento", value: dia, state: "ativo" }] as Task["fieldValues"];
}

describe("Terceira passada · P3-5 — o Resumo da conta na página cheia (U-167, U-169)", () => {
  it("a página cheia da conta tem o «Resumo da conta» fora do que rola, com Valor, Vencimento, quem recebe, a forma e a Empresa", async () => {
    comCampos({ [CP.fields.valor]: 49451.93, [CP.fields.nomeFornecedor]: "Distribuição Roberth", [CP.fields.forma]: "Chave Pix", [CP.fields.chavePix]: "pix@roberth.exemplo", [CP.fields.empresa]: "Tria Company" });
    await abrirAPaginaDa(CONTA);
    const resumo = screen.getByRole("region", { name: "Resumo da conta" });
    // Fora de diálogo (a jornada acha o POPUP pelo diálogo que contém esta região) e fora do corpo que rola.
    expect(resumo.closest("[role='dialog']")).toBeNull();
    expect(resumo.closest(".corpo-de-tela")).toBeNull();
    for (const rotulo of ["Valor", "Vencimento", "Quem recebe", "Forma de pagamento", "Empresa"]) expect(within(resumo).getByText(rotulo), rotulo).toBeTruthy();
    expect(resumo.textContent).toMatch(/R\$\s?49\.451,93/);
    expect(within(resumo).getByText("Distribuição Roberth")).toBeTruthy();
    expect(within(resumo).getByText("Chave Pix: pix@roberth.exemplo")).toBeTruthy();
    // Logo depois da faixa da ação, as duas fora do corpo.
    const faixa = screen.getByRole("group", { name: "Ação da conta" });
    expect(faixa.compareDocumentPosition(resumo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("o Resumo da página diz o vencimento que diverge do Campo «Data Vencimento» (era só o popup)", async () => {
    comDataVencimento(conta, "2026-10-05");
    await abrirAPaginaDa(CONTA);
    const resumo = screen.getByRole("region", { name: "Resumo da conta" });
    const nota = within(resumo).getByRole("note");
    // O vencimento da seed anda com o dia de hoje: a data esperada sai da própria conta (era fixa e caía na virada do dia).
    const [ano, mes, dia] = String(conta.dueDate?.value ?? "").slice(0, 10).split("-");
    expect(nota.textContent).toBe(`O Campo “Data Vencimento” diz 05/10/2026, mas o vencimento desta conta é ${dia}/${mes}/${ano}: é este que a Lista usa nos grupos e nos avisos.`);
    // Uma vez só: a ficha não repete o aviso fora do Resumo numa conta.
    expect(screen.getAllByRole("note")).toHaveLength(1);
  });

  it("numa Tarefa comum a página não tem o Resumo da conta", async () => {
    const comum = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    await abrirAPaginaDa(comum.id);
    expect(screen.queryByRole("region", { name: "Resumo da conta" })).toBeNull();
  });
});

describe("Terceira passada · P3-5 — o que recolhe numa conta (U-167)", () => {
  /** Liga Checklists e Subtarefas na Lista da conta (as Funcionalidades se somam pelo caminho). */
  function comChecklistsESubtarefas() {
    const lista = state.lists.find((l) => l.id === conta.listId)!;
    lista.features = { ...lista.features, checklists: true, subtarefas: true };
  }
  const maisSecoes = () => document.querySelector("[data-mais-secoes]") as HTMLDetailsElement | null;
  const regua = (rotulo: string) => screen.getByText(rotulo, { selector: ".app-coluna" });

  it("sem «Estimativa de tempo» nem o Progresso vazio; as seções vazias moram em «Mais seções», fechada, e Recorrência e Anexos ficam à vista", async () => {
    comChecklistsESubtarefas();
    expect(effectiveListConfig(state, conta.listId)?.features.estimativa).toBe(true);
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(screen.queryByText("Estimativa de tempo")).toBeNull();
    expect(screen.queryByText("Progresso")).toBeNull();
    const reserva = maisSecoes();
    expect(reserva).not.toBeNull();
    expect(reserva?.open).toBe(false);
    // Só as seções que a Lista usa: as Dependências estão desligadas nela, e não aparecem nem no resumo.
    expect(reserva?.querySelector("summary")?.textContent).toBe("Mais seções Checklists, Subtarefas e Vínculos");
    for (const rotulo of ["Checklists", "Subtarefas", "Vínculos"]) expect(reserva?.contains(regua(rotulo)), rotulo).toBe(true);
    for (const rotulo of ["Recorrência", "Anexos"]) expect(reserva?.contains(regua(rotulo)), rotulo).toBe(false);
    // Aberta, cada seção tem o "+" dela.
    reserva!.open = true;
    expect(reserva?.contains(screen.getByRole("button", { name: "Acrescentar Checklist" }))).toBe(true);
    expect(reserva?.contains(screen.getByRole("button", { name: "Acrescentar Subtarefa" }))).toBe(true);
  });

  it("a Lista da conta como no seed (Checklists, Subtarefas e Dependências desligadas): nenhuma das três aparece, nem em «Mais seções»", async () => {
    const funcionalidades = effectiveListConfig(state, conta.listId)!.features;
    expect([funcionalidades.checklists, funcionalidades.subtarefas, funcionalidades.dependencias]).toEqual([false, false, false]);
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(maisSecoes()?.querySelector("summary")?.textContent).toBe("Mais seções Vínculos");
    for (const rotulo of ["Checklists", "Subtarefas", "Dependências"]) expect(screen.queryByText(rotulo, { selector: ".app-coluna" }), rotulo).toBeNull();
    expect(screen.queryByText("Esta Lista não usa Dependências.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Acrescentar Dependência" })).toBeNull();
  });

  it("com as Dependências ligadas na Lista, a seção vazia volta a «Mais seções», com o «+» dela", async () => {
    const lista = state.lists.find((l) => l.id === conta.listId)!;
    lista.features = { ...lista.features, dependencias: true };
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    const reserva = maisSecoes();
    expect(reserva?.querySelector("summary")?.textContent).toBe("Mais seções Dependências e Vínculos");
    expect(reserva?.contains(regua("Dependências"))).toBe(true);
    reserva!.open = true;
    expect(reserva?.contains(screen.getByRole("button", { name: "Acrescentar Dependência" }))).toBe(true);
  });

  it("o «+» de dentro de «Mais seções» abre o compositor ali mesmo, e o que nasce por ele continua lá", async () => {
    comChecklistsESubtarefas();
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar Checklist" }));
    const campo = screen.getByPlaceholderText("Nome do novo Checklist");
    expect(maisSecoes()?.contains(campo)).toBe(true);
    fireEvent.change(campo, { target: { value: "Documentos" } });
    await act(async () => {
      fireEvent.submit(campo.closest("form") as HTMLFormElement);
    });
    expect(maisSecoes()?.contains(screen.getByText("Documentos", { selector: ".app-coluna" }))).toBe(true);
  });

  it("com Checklist, o Progresso volta à grade e a seção sai de «Mais seções»", async () => {
    comChecklistsESubtarefas();
    conta.checklists = [{ id: "chk_1", name: "Documentos", items: [{ id: "itm_1", text: "Nota fiscal", done: false }] }] as Task["checklists"];
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(screen.getByText("Progresso")).toBeTruthy();
    expect(maisSecoes()?.contains(regua("Checklists"))).toBe(false);
    expect(maisSecoes()?.contains(regua("Subtarefas"))).toBe(true);
  });

  it("numa Tarefa comum nada recolhe, e a Estimativa de tempo continua", async () => {
    const comum = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    await montar(<TarefaCompleta taskId={comum.id} modo="popup" />);
    expect(maisSecoes()).toBeNull();
    if (effectiveListConfig(state, comum.listId)?.features.estimativa) expect(screen.getByText("Estimativa de tempo")).toBeTruthy();
  });
});

describe("Terceira passada · P3-5 — o vencimento divergente e os Campos da Solicitação (U-169)", () => {
  const campo = (rotulo: string) => CAMPOS_SOLICITACAO_DE_PAGAMENTO.find((c) => c.rotulo === rotulo)!.id;

  /** A Lista das Solicitações (o evolver do Financeiro) e uma Solicitação com o que o formulário preenche. */
  function umaSolicitacao(): Task {
    const evoluida = evoluirConfiguracaoDeSolicitacoes(state, CP.financeiroId);
    if (!evoluida.ok) throw new Error(evoluida.error);
    const criada = createTask(state, CP.financeiroId, { listId: LISTA_SOLICITACOES, title: "Reembolso Uber da Volta" });
    if (!criada.ok) throw new Error(criada.error);
    const solicitacao = state.tasks.find((t) => t.id === criada.value.id)!;
    delete (solicitacao as { dueDate?: unknown }).dueDate;
    solicitacao.fieldValues = [
      { definitionId: campo("Data Vencimento"), value: "2026-02-06", state: "ativo" },
      { definitionId: campo("Valor"), value: 87.4, state: "ativo" },
      { definitionId: campo("Nome do fornecedor"), value: "Uber do Brasil", state: "ativo" },
      { definitionId: campo("Forma de pagamento"), value: "Chave Pix", state: "ativo" },
      { definitionId: campo("Chave pix"), value: "financeiro@uber.exemplo", state: "ativo" },
    ] as Task["fieldValues"];
    return solicitacao;
  }

  it("na Solicitação sem vencimento, a ficha avisa que o Campo «Data Vencimento» não é o vencimento dela", async () => {
    const solicitacao = umaSolicitacao();
    await montar(<TarefaCompleta taskId={solicitacao.id} modo="popup" />, CP.financeiroId);
    expect(screen.getByRole("note").textContent).toBe(
      "O Campo “Data Vencimento” diz 06/02/2026, mas esta solicitação não tem vencimento: a Lista usa só o vencimento dela na coluna Vencimento e nos avisos.",
    );
  });

  it("os Campos da Solicitação dividem como os da conta a pagar: o preenchido, o obrigatório, a Empresa e a Integração manual à vista; os outros vazios recolhem", async () => {
    const solicitacao = umaSolicitacao();
    await montar(<TarefaCompleta taskId={solicitacao.id} modo="popup" />, CP.financeiroId);
    for (const rotulo of ["Centro de Custo", "Empresa", "Integração manual", "Data Vencimento", "Valor", "Nome do fornecedor", "Forma de pagamento", "Chave pix"]) {
      expect(linha(rotulo), rotulo).not.toBeNull();
    }
    for (const rotulo of ["BU", "WhatsApp", "Código de barras", "Boleto"]) expect(linha(rotulo), rotulo).toBeNull();
    const mostrar = screen.getByRole("button", { name: /^Mostrar \d+ Campos vazios$/ });
    fireEvent.click(mostrar);
    for (const rotulo of ["BU", "WhatsApp"]) expect(linha(rotulo), rotulo).not.toBeNull();
  });

  it("fora da lente, a Tarefa comum com o Campo diz «desta Tarefa», com o vencimento dela", async () => {
    const comum = state.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    comum.dueDate = { form: "civilDay", value: "2026-11-25" };
    comDataVencimento(comum, "2026-10-05", "Data de Vencimento");
    await montar(<TarefaCompleta taskId={comum.id} modo="popup" />);
    expect(screen.getByRole("note").textContent).toBe(
      "O Campo “Data de Vencimento” diz 05/10/2026, mas o vencimento desta Tarefa é 25/11/2026: é este que a Lista usa na coluna Vencimento e nos avisos.",
    );
  });

  it("numa conta, o aviso mora no Resumo do popup, e a ficha não o repete", async () => {
    comDataVencimento(conta, "2026-10-05");
    await montar(<ContaDrawer taskId={CONTA} onClose={() => undefined} report={() => undefined} />);
    expect(screen.getAllByRole("note")).toHaveLength(1);
    expect(within(screen.getByRole("region", { name: "Resumo da conta" })).getByRole("note")).toBeTruthy();
  });
});

describe("Terceira passada · P3-5 — a conta arquivada (U-177)", () => {
  it("o popup da conta arquivada tem no rodapé só a frase do motivo, à vista e lida, e o «Abrir em página cheia»", async () => {
    conta.lifecycle = "arquivado";
    await montar(<ContaDrawer taskId={CONTA} onClose={() => undefined} report={() => undefined} />);
    const dialogo = screen.getByRole("dialog");
    const rodape = dialogo.querySelector("footer") as HTMLElement;
    expect(within(rodape).queryByRole("button", { name: "Marcar como paga" })).toBeNull();
    expect(within(rodape).queryByRole("button", { name: "Autorizar pagamento" })).toBeNull();
    const motivo = rodape.querySelector("[data-motivo-da-acao]") as HTMLElement;
    expect(motivo.textContent).toBe(MOTIVO_DA_CONTA_ARQUIVADA);
    expect(motivo.getAttribute("aria-hidden")).toBeNull();
    expect(within(rodape).getByRole("link", { name: "Abrir em página cheia" })).toBeTruthy();
  });

  it("o corpo da conta arquivada não diz «Para sair de…», e o seletor de Status diz o motivo da conta", async () => {
    // Sem os Campos que "para pagar" pede para sair: ativa, a ficha diria "Para sair de…" (o caso de baixo).
    comCampos({});
    conta.lifecycle = "arquivado";
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(screen.queryByText(/^Para sair de/)).toBeNull();
    const status = within(screen.getByText("Status").parentElement as HTMLElement).getByRole("combobox");
    expect(status.getAttribute("aria-disabled")).toBe("true");
    expect(status.getAttribute("title")).toBe(MOTIVO_DA_CONTA_ARQUIVADA);
  });

  it("na lixeira, o seletor de Status da conta diz a lixeira (o motivo que agora mora em motivos-da-conta.ts)", async () => {
    conta.lifecycle = "naLixeira";
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    const status = within(screen.getByText("Status").parentElement as HTMLElement).getByRole("combobox");
    expect(status.getAttribute("title")).toBe(MOTIVO_DA_CONTA_NA_LIXEIRA);
    expect(MOTIVO_DA_CONTA_NA_LIXEIRA).toBe(MOTIVO_NA_LIXEIRA_DO_MODULO);
  });

  it("ativa, a conta ainda diz no corpo o que falta para sair do Status", async () => {
    comCampos({});
    await montar(<TarefaCompleta taskId={CONTA} modo="popup" />);
    expect(screen.getByText(/^Para sair de/)).toBeTruthy();
  });
});

describe("Terceira passada · P3-5 — a reserva do robô na Timeline da conta (U-184)", () => {
  it("a página cheia da conta tem a reserva no fim da coluna da Timeline; o popup não", async () => {
    await abrirAPaginaDa(CONTA);
    const reserva = document.querySelector("[data-reserva-fixa]") as HTMLElement;
    expect(reserva).not.toBeNull();
    expect(reserva.closest("aside")).not.toBeNull();
    expect(reserva.parentElement?.lastElementChild).toBe(reserva);
    cleanup();

    await montar(<ContaDrawer taskId={CONTA} onClose={() => undefined} report={() => undefined} />);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(document.querySelector("[data-reserva-fixa]")).toBeNull();
  });
});
