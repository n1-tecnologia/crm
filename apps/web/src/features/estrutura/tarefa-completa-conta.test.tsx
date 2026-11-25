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
import { CP, guestFieldWriter, setTaskFieldValue } from "@n1/dominio/operations";
import { effectiveListConfig } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useRun } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { camposDaContaAPagar, TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { ContaDrawer, MOTIVO_DA_CONTA_NA_LIXEIRA } from "@/features/estrutura/financeiro/conta-drawer";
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

  it("arquivada, a página mantém a faixa, com o motivo do arquivamento (U-177)", async () => {
    conta.lifecycle = "arquivado";
    await abrirAPagina(CONTA);
    const faixa = await screen.findByRole("group", { name: "Ação da conta" });
    expect(within(faixa).getByRole("button", { name: "Marcar como paga" }).getAttribute("aria-disabled")).toBe("true");
    expect(faixa.querySelector("[data-motivo-da-acao]")?.textContent).toBe(MOTIVO_DA_CONTA_ARQUIVADA);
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
