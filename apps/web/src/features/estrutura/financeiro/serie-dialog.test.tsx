// @vitest-environment jsdom
/**
 * Fase 15, 3.4.10 (UCR-08) — o diálogo "Nova série de parcelas" escolhe o cliente entre os Contatos
 * do CRM novo (busca na api), não do store: o estado não guarda Contato.
 * A chamada que vai ao servidor leva o id do Contato escolhido (o `clientes` junto serve só à
 * execução local, e o servidor o descarta).
 *
 * Segunda passada (U-214): o cliente se escolhe num campo só (o `SeletorDeRegistro` do CRM, que busca na
 * api), e os valores são digitados à brasileira, como o Valor do Negócio (U-014): "1.500" é mil e
 * quinhentos, com a prévia em reais embaixo, e o que a regra recusa é erro do campo.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { MENSAGEM_DO_VALOR_EM_REAIS, SerieDeParcelasDialog, valorEmReais } from "./serie-dialog";

const crm = vi.hoisted(() => ({ buscas: [] as string[], itens: [] as unknown[], fichas: [] as Array<string | undefined> }));

// A busca do seletor é `GET /contatos?q=…` pelo cliente do CRM: a api é falsa, o seletor é o de verdade.
vi.mock("@/dados/crm/cliente-crm", async (original) => ({
  ...(await original<typeof import("@/dados/crm/cliente-crm")>()),
  chamarCrm: vi.fn(async (caminho: string) => {
    crm.buscas.push(caminho);
    return { ok: true, itens: crm.itens, total: crm.itens.length };
  }),
}));

// A ficha do escolhido dá o dono e o estado que a execução local precisa.
vi.mock("@/dados/crm/contatos", () => ({
  useContato: (id: string | undefined) => {
    crm.fichas.push(id);
    return id === undefined
      ? { data: undefined, error: undefined }
      : { data: { contato: { id, nome: "Ana", sobrenome: "Lima", estado: "ativo", proprietarioId: "mem_rafael" }, identificadores: [], vinculos: [] }, error: undefined };
  },
}));

const CONTATO = "11111111-1111-4111-8111-111111111111";

let state: DataState;
let gravados: PedidoDeGravacao[];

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
  gravados = [];
  crm.buscas = [];
  crm.fichas = [];
  crm.itens = [
    { id: CONTATO, nomeDeExibicao: "Ana Lima", estado: "ativo", proprietarioId: "mem_rafael", emailPrincipal: "ana@exemplo.com", telefonePrincipal: null, atualizadoEm: "2026-11-01T00:00:00.000Z" },
  ];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      gravados.push(pedido);
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

const daqui = (dias: number) => {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

async function montar(aoCriar = vi.fn()) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: CP.financeiroId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        <SerieDeParcelasDialog open onClose={() => undefined} onCreated={aoCriar} />
      </StoreProvider>,
    );
  });
  return aoCriar;
}

/** Digita no campo Cliente e escolhe a Ana na lista que a api devolve (depois da espera de 300 ms). */
async function escolherAAna() {
  fireEvent.change(screen.getByRole("combobox", { name: "Cliente" }), { target: { value: "ana" } });
  const opcao = await screen.findByRole("option", { name: /Ana Lima/ }, { timeout: 2000 });
  await act(async () => {
    fireEvent.click(opcao);
  });
}

const desligado = (botao: HTMLElement) => botao.getAttribute("aria-disabled") === "true";

describe("SerieDeParcelasDialog — o cliente vem dos Contatos do CRM novo, num campo só (U-214)", () => {
  it("um campo de cliente (não “Buscar cliente” e um seletor): a busca vai à api pelo que se digita, e a série sai com o id escolhido", async () => {
    const aoCriar = await montar();
    expect(screen.queryByLabelText("Buscar cliente")).toBeNull();
    expect(screen.queryByLabelText("Cliente (Contato do CRM)")).toBeNull();

    await escolherAAna();
    expect(crm.buscas.some((caminho) => caminho.startsWith("/contatos?") && caminho.includes("q=ana"))).toBe(true);
    expect(within(screen.getByRole("group", { name: "Cliente" })).getByText("Ana Lima")).toBeTruthy();
    expect(crm.fichas).toContain(CONTATO);

    fireEvent.click(screen.getByLabelText("Centro de Custo"));
    fireEvent.click(screen.getAllByRole("option")[0] as HTMLElement);
    fireEvent.change(screen.getByLabelText("Valor de cada parcela (R$)"), { target: { value: "500" } });
    fireEvent.change(screen.getByLabelText("Vencimento da 1ª parcela"), { target: { value: daqui(10) } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Criar 1 parcela/ }));
    });

    expect(aoCriar).toHaveBeenCalledTimes(1);
    const [contas, nome] = aoCriar.mock.calls[0] as [Array<{ title: string }>, string];
    expect(nome).toBe("Ana Lima");
    expect(contas.map((c) => c.title)).toEqual(["1ª Parcela – Ana Lima"]);
    const chamada = gravados[0]?.chamadas[0];
    expect(chamada?.nome).toBe("createReceivableSeries");
    expect((chamada?.args[0] as { contactId: string }).contactId).toBe(CONTATO);
  });

  it("sem cliente escolhido, criar fica desligado dizendo o que falta", async () => {
    await montar();
    const criar = screen.getByRole("button", { name: /Criar 1 parcela/ });
    expect(desligado(criar)).toBe(true);
    expect(criar.getAttribute("title")).toBe("Escolha o cliente.");
  });
});

describe("SerieDeParcelasDialog — os valores à brasileira (U-214, a regra do U-014)", () => {
  it("“1.500” é mil e quinhentos: a prévia diz R$ 1.500,00 e a parcela vai como 1500", async () => {
    await montar();
    await escolherAAna();
    fireEvent.click(screen.getByLabelText("Centro de Custo"));
    fireEvent.click(screen.getAllByRole("option")[0] as HTMLElement);
    const campo = screen.getByLabelText("Valor de cada parcela (R$)") as HTMLInputElement;
    expect(campo.type).toBe("text");
    expect(campo.getAttribute("inputmode")).toBe("decimal");
    fireEvent.change(campo, { target: { value: "1.500" } });
    const previa = document.getElementById(campo.getAttribute("aria-describedby") ?? "");
    expect(previa?.textContent).toMatch(/^R\$\s1\.500,00$/);
    fireEvent.change(screen.getByLabelText("Vencimento da 1ª parcela"), { target: { value: daqui(10) } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Criar 1 parcela/ }));
    });
    expect((gravados[0]?.chamadas[0]?.args[0] as { valorParcela: number }).valorParcela).toBe(1500);
  });

  it("o que a regra recusa é erro do campo, sem prévia, e criar desliga com o mesmo motivo", async () => {
    await montar();
    await escolherAAna();
    fireEvent.click(screen.getByLabelText("Centro de Custo"));
    fireEvent.click(screen.getAllByRole("option")[0] as HTMLElement);
    const campo = screen.getByLabelText("Valor de cada parcela (R$)");
    fireEvent.change(campo, { target: { value: "1,5,0" } });
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe(MENSAGEM_DO_VALOR_EM_REAIS);
    expect(document.querySelector("[data-previa-do-valor]")).toBeNull();
    const criar = screen.getByRole("button", { name: /Criar 1 parcela/ });
    expect(desligado(criar)).toBe(true);
    expect(criar.getAttribute("title")).toBe(`Valor de cada parcela: ${MENSAGEM_DO_VALOR_EM_REAIS}`);
  });

  it("valorEmReais: a regra do Novo Negócio, com o vazio à parte", () => {
    expect(valorEmReais("")).toBeUndefined();
    expect(valorEmReais("1.500")).toBe(1500);
    expect(valorEmReais("1.234,50")).toBe(1234.5);
    expect(valorEmReais("1234.50")).toBe(1234.5);
    expect(valorEmReais("R$ 2.500")).toBe(2500);
    expect(valorEmReais("abc")).toBeNull();
    expect(valorEmReais("1,234")).toBeNull();
  });
});

/* ── Fechamento · Frente B (U-124, U-214): a série é um formulário, não um alerta ─────────────────────────── */

describe("SerieDeParcelasDialog — o papel do diálogo (U-124)", () => {
  it("é um dialog com o nome do título, e não um alertdialog: preencher a série não é responder a um aviso", async () => {
    await montar();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const dialogo = screen.getByRole("dialog", { name: "Nova série de parcelas" });
    expect(dialogo.getAttribute("aria-modal")).toBe("true");
    expect(within(dialogo).getByRole("combobox", { name: "Cliente" })).toBeTruthy();
  });
});
