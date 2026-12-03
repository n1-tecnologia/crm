// @vitest-environment jsdom
/**
 * Fase 12, D-15 (GRV-05) — a Conta recém-criada na lente financeira aparece na
 * hora, mas "Abrir em página cheia" (o antigo "Editar conta (página completa)") faz `router.push` direto para
 * `/estrutura/tarefas/<id>`: um caminho que a guarda de âncoras não alcança.
 * Enquanto o servidor não confirma o id, o item fica desligado com o motivo
 * "Salvando…"; depois da confirmação, navega como sempre.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP, createTask } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useRun } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";
import { contasPorExtenso, textoDoCampo } from "./lens";

const roteador = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_contas_a_pagar",
  useRouter: () => roteador,
  useSearchParams: () => new URLSearchParams(),
}));

const TITULO = "Conta recém-criada";

let state: DataState;
let dono: string;
let soltar: () => void;
let seguranca: Promise<void> | null;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  roteador.replace.mockClear();
  roteador.push.mockClear();
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
  seguranca = new Promise<void>((resolver) => {
    soltar = resolver;
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      if (seguranca) await seguranca;
      return {
        tipo: "estado",
        resultado: pedido.resultado,
        estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
      };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

function Criador() {
  const run = useRun();
  return (
    <button type="button" onClick={() => run((estado, quem) => createTask(estado, quem, { listId: CP.listId, title: TITULO }))}>
      criar-conta
    </button>
  );
}

async function montar() {
  const params = Promise.resolve({ lista: CP.listId });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        <Criador />
        <Suspense fallback="carregando">
          <ListaPage params={params} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

/** "Mais opções de {título}" e, quando a conta tem vencimento, ", vence {data}" (U-185). */
const nomeDoMenu = (titulo: string) => new RegExp(`^Mais opções de ${titulo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(, vence .+)?$`);

const abrirMenuDaConta = (titulo: string) => {
  const tabela = document.querySelector("table") as HTMLElement;
  fireEvent.click(within(tabela).getAllByRole("button", { name: nomeDoMenu(titulo) })[0] as HTMLElement);
};

describe("a Conta nova na lente financeira — 'Abrir em página cheia' espera o servidor (D-15, GRV-05)", () => {
  it("segurando o transporte: o item está desligado com 'Salvando…' e não navega; depois de confirmada, navega para a página", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "criar-conta" }));
    });
    await waitFor(() => expect(within(document.querySelector("table") as HTMLElement).getAllByRole("button", { name: nomeDoMenu(TITULO) }).length).toBeGreaterThan(0));

    abrirMenuDaConta(TITULO);
    const editar = screen.getByRole("menuitem", { name: /Abrir em página cheia/ });
    expect(editar.getAttribute("aria-disabled")).toBe("true");
    expect(editar.textContent).toContain("Salvando…");
    fireEvent.click(editar);
    expect(roteador.push).not.toHaveBeenCalled();

    await act(async () => {
      soltar();
    });
    // Confirmada, o item volta a navegar. O menu se fechou ao clicar: abre de novo.
    await waitFor(() => {
      abrirMenuDaConta(TITULO);
      const item = screen.getByRole("menuitem", { name: /Abrir em página cheia/ });
      if (item.getAttribute("aria-disabled") === "true") throw new Error("ainda salvando");
    });
    fireEvent.click(screen.getByRole("menuitem", { name: /Abrir em página cheia/ }));
    expect(roteador.push).toHaveBeenCalledTimes(1);
    expect(String(roteador.push.mock.calls[0]?.[0])).toMatch(/^\/estrutura\/tarefas\/tsk_/);
  });

  it("uma Conta de antes (já confirmada) navega como sempre", async () => {
    await montar();
    const existente = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo");
    if (!existente) throw new Error("o seed não tem Conta ativa em Contas a pagar");
    abrirMenuDaConta(existente.title);
    const editar = screen.getByRole("menuitem", { name: /Abrir em página cheia/ });
    expect(editar.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(editar);
    // O seed repete títulos de Conta (um por mês): o primeiro menu achado pode ser o de outra, então vale o caminho da página.
    expect(roteador.push).toHaveBeenCalledTimes(1);
    expect(String(roteador.push.mock.calls[0]?.[0])).toMatch(/^\/estrutura\/tarefas\/tsk_/);
  });
});

describe("segunda passada · o topo da lente (U-174, U-194) e a criação da conta (U-191)", () => {
  const cabecalho = () => screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;

  it("o cabeçalho conta sem as arquivadas e segue o filtro; os cartões rolam com a lista e escolher um não zera os outros", async () => {
    const contas = state.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo");
    const arquivada = contas[0]!;
    arquivada.lifecycle = "arquivado";
    const ativas = contas.filter((t) => t.lifecycle === "ativo");
    const empresa = ativas.map((t) => textoDoCampo(t, CP.fields.empresa)).find((e) => e !== "")!;
    const daEmpresa = ativas.filter((t) => textoDoCampo(t, CP.fields.empresa) === empresa).length;
    await montar();

    // U-177: a arquivada não conta no cabeçalho.
    expect(cabecalho().textContent).toContain(contasPorExtenso(ativas.length));
    fireEvent.click(screen.getByRole("combobox", { name: "Empresa" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: empresa }));
    });
    expect(cabecalho().textContent).toContain(`${daEmpresa} de ${contasPorExtenso(ativas.length)}`);

    // U-194: os cartões moram no corpo (rolam com a lista). U-174: escolher um cartão não zera os outros.
    const cartaoAPagar = () => screen.getByRole("button", { name: /^A pagar: [\d.]+ contas?/ });
    expect(cartaoAPagar().closest(".corpo-de-tela")).not.toBeNull();
    const antes = cartaoAPagar().getAttribute("aria-label");
    fireEvent.click(screen.getByRole("button", { name: /^Pagas: / }));
    expect(screen.getByRole("button", { name: /^Pagas: / }).getAttribute("aria-pressed")).toBe("true");
    expect(cartaoAPagar().getAttribute("aria-label")).toBe(antes);
  });

  it("«+ Nova conta» leva o foco ao campo e o Esc o devolve ao botão; o «Criar» vazio fala em conta, na barra e no grupo", async () => {
    await montar();
    const nova = screen.getByRole("button", { name: "+ Nova conta" });
    nova.focus();
    await act(async () => {
      fireEvent.click(nova);
    });
    const campo = document.getElementById("nova-tarefa") as HTMLInputElement;
    expect(document.activeElement).toBe(campo);
    expect(within(campo.closest(".barra-de-filtros") as HTMLElement).getByRole("button", { name: "Criar" }).getAttribute("title")).toBe("Escreva o nome da conta.");
    await act(async () => {
      fireEvent.keyDown(campo, { key: "Escape" });
    });
    expect(document.getElementById("nova-tarefa")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "+ Nova conta" }));

    const grupo = within(document.querySelector("table") as HTMLElement).getByRole("button", { name: "A pagar" }).closest("tbody") as HTMLElement;
    fireEvent.click(within(grupo).getByRole("button", { name: "Nova conta em “A pagar”" }));
    expect(within(grupo).getByRole("button", { name: "Criar" }).getAttribute("title")).toBe("Escreva o nome da conta.");
  });
});
