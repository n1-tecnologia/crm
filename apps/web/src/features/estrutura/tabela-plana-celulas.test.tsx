// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 — as células da Tabela que viram editor.
 *
 *  - r2-escritor-a-2-03: a célula vazia de Prioridade e de Vencimento era um botão de 8 por 4 px (só o texto escondido
 *    do leitor de tela). O botão ocupa a célula inteira (`w-full`, alvo de 24 px com `min-h-6`) e, vazio, mostra o "+"
 *    no hover e no foco; em repouso continua sem marca nenhuma (a política do vazio da Frente D, sem travessão).
 *  - U-246: abrir um editor alargava a coluna (o campo de data num `w-44`, a Prioridade num `w-40`, o seletor de Status
 *    no lugar da pílula), e as colunas andavam. O editor mora no teto da coluna (`w-0 min-w-full`), com o conteúdo de
 *    repouso invisível segurando a largura, e as colunas que editam pedem a largura do editor (tokens).
 *  - Revisão do P3-7 (U-246): na Tabela das contas, a Prioridade é a última coluna à vista entre 72rem e 82rem, e o
 *    editor dela, aberto para a direita, saía da tabela (o corpo rolava de lado). Ele abre para a esquerda (`flex
 *    justify-end`), por cima da Empresa; os outros editores continuam abrindo para a direita. O filho que transborda é
 *    opaco (`--card`): o `.campo` é translúcido, e o texto da vizinha aparecia através dele.
 *
 * O jsdom não mede: a posição dos cabeçalhos com e sem editor é da r3. Aqui, as classes e os tokens.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { PAGAR_PROFILE } from "@/features/estrutura/financeiro/lens";
import { LARGURA_DAS_COLUNAS_QUE_EDITAM, TabelaPlana } from "./tabela-plana";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

let state: DataState;
let vazia: Task;
let cheia: Task;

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
  const tarefas = state.tasks.filter((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo");
  vazia = tarefas[0]!;
  vazia.title = "Tarefa sem prioridade nem vencimento";
  vazia.priority = "semPrioridade";
  delete (vazia as { dueDate?: Task["dueDate"] }).dueDate;
  cheia = tarefas[1]!;
  cheia.title = "Tarefa com prioridade e vencimento";
  cheia.priority = "alta";
  cheia.dueDate = { form: "civilDay", value: "2099-12-04" };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function montar() {
  const tarefas = state.tasks.filter((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo");
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <TabelaPlana state={state} tasks={tarefas} editavel report={() => {}} openTask={() => {}} />
      </StoreProvider>,
    );
  });
}

const classes = (el: Element) => (el.getAttribute("class") ?? "").split(/\s+/);

/** O invólucro do editor aberto na célula (o `EmEdicao`). */
const involucro = (controle: Element) => controle.closest("[data-editor-da-celula]") as HTMLElement;

/** Fecha o editor aberto: o Esc da lista do seletor fecha a lista primeiro; um segundo Esc fecha o editor. */
function fecharOEditor(controle: Element) {
  fireEvent.keyDown(controle, { key: "Escape" });
  if (document.querySelector("[data-editor-da-celula]")) fireEvent.keyDown(document.querySelector("[data-editor-da-celula] [role=combobox], [data-editor-da-celula] input")!, { key: "Escape" });
}

describe("a célula vazia é um alvo de verdade (r2-escritor-a-2-03)", () => {
  it("sem Prioridade e sem Vencimento, o botão ocupa a célula (w-full, min-h-6), com o texto escondido e o «+» só no hover e no foco", async () => {
    await montar();
    for (const nome of [`Prioridade de ${vazia.title}: sem prioridade`, `Vencimento de ${vazia.title}: sem vencimento`]) {
      const botao = screen.getByRole("button", { name: nome });
      expect(classes(botao)).toEqual(expect.arrayContaining(["w-full", "min-h-6", "flex", "group/celula"]));
      expect(botao.querySelector(".sr-only")?.textContent).toMatch(/^Sem /);
      const mais = botao.querySelector("[data-mais-da-celula]");
      expect(mais, nome).not.toBeNull();
      expect(mais?.getAttribute("aria-hidden")).toBe("true");
      expect(classes(mais!)).toEqual(
        expect.arrayContaining(["opacity-0", "group-hover/celula:opacity-100", "group-focus-visible/celula:opacity-100", "[@media(hover:none)]:opacity-100"]),
      );
      // Nada à vista em repouso: só o texto escondido e o ícone apagado.
      expect((botao.textContent ?? "").replace(botao.querySelector(".sr-only")?.textContent ?? "", "").trim()).toBe("");
    }
  });

  it("com valor, o texto fica à vista e não há «+»; nenhum travessão na Tabela", async () => {
    await montar();
    const prioridade = screen.getByRole("button", { name: `Prioridade de ${cheia.title}: Alta` });
    expect(prioridade.textContent).toContain("Alta");
    expect(prioridade.querySelector("[data-mais-da-celula]")).toBeNull();
    const vencimento = screen.getByRole("button", { name: new RegExp(`^Vencimento de ${cheia.title}: 04/12/2099`) });
    expect(vencimento.textContent).toContain("04/12/2099");
    expect(vencimento.querySelector("[data-mais-da-celula]")).toBeNull();
    expect(classes(vencimento)).toEqual(expect.arrayContaining(["w-full", "min-h-6"]));
    expect(document.querySelector("table")?.textContent).not.toContain("—");
  });
});

describe("o editor aberto não move as colunas (U-246)", () => {
  it("cada editor (Status, Prioridade, Vencimento) mora no teto da coluna, sem w-40 nem w-44, com o repouso invisível segurando a largura", async () => {
    await montar();
    const casos: ReadonlyArray<readonly [string, () => Element]> = [
      [`Status de ${cheia.title}: `, () => screen.getByRole("combobox", { name: /Mudar o Status/ }) as Element],
      [`Prioridade de ${cheia.title}: `, () => screen.getByLabelText(`Prioridade de ${cheia.title}`)],
      [`Vencimento de ${cheia.title}: `, () => screen.getByLabelText(`Vencimento de ${cheia.title}`)],
    ];
    for (const [nome, controle] of casos) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${nome}`) }));
      const editor = involucro(controle());
      expect(editor, nome).not.toBeNull();
      expect(classes(editor)).toEqual(expect.arrayContaining(["w-0", "min-w-full", "block", "relative"]));
      // Nas Listas comuns, todo editor abre para a direita: ali sempre há uma vizinha à direita (os Responsáveis).
      expect(classes(editor), nome).not.toContain("justify-end");
      const celula = editor.closest("td") as HTMLElement;
      expect(celula.innerHTML).not.toMatch(/\bw-4[04]\b/);
      // O conteúdo de repouso fica lá, invisível e fora da leitura, no mesmo lugar da grade.
      const repouso = celula.querySelector("[data-repouso-da-celula]") as HTMLElement;
      expect(repouso.getAttribute("aria-hidden")).toBe("true");
      expect(classes(repouso)).toEqual(expect.arrayContaining(["invisible", "col-start-1", "row-start-1"]));
      expect(classes(editor)).toEqual(expect.arrayContaining(["col-start-1", "row-start-1"]));
      fecharOEditor(controle());
      expect(document.querySelector("[data-editor-da-celula]"), nome).toBeNull();
    }
  });

  it("o editor de data e o de Prioridade têm o mínimo do token: não cortam o texto numa coluna estreita (a Tabela das contas)", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Vencimento de ${cheia.title}: `) }));
    const data = screen.getByLabelText(`Vencimento de ${cheia.title}`);
    const minimoDaData = data.closest(".min-w-\\[var\\(--editor-de-data-w\\)\\]");
    expect(minimoDaData).not.toBeNull();
    // Revisão do P3-7: o filho que transborda é opaco (o `.campo` é translúcido e a vizinha aparecia através dele).
    expect(classes(minimoDaData!)).toEqual(expect.arrayContaining(["bg-[var(--card)]", "rounded-[var(--r-controle)]"]));
    fireEvent.keyDown(data, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Prioridade de ${cheia.title}: `) }));
    const prioridade = screen.getByLabelText(`Prioridade de ${cheia.title}`);
    const minimoDaPrioridade = prioridade.closest(".min-w-\\[var\\(--editor-de-prioridade-w\\)\\]");
    expect(minimoDaPrioridade).not.toBeNull();
    expect(classes(minimoDaPrioridade!)).toEqual(expect.arrayContaining(["bg-[var(--card)]", "rounded-[var(--r-controle)]"]));
  });

  it("as colunas que editam têm a largura mínima do editor (o cabeçalho com a classe do token)", async () => {
    await montar();
    const cabecalho = (rotulo: string) => screen.getByRole("columnheader", { name: new RegExp(`^${rotulo}`) });
    expect(classes(cabecalho("Status"))).toContain(LARGURA_DAS_COLUNAS_QUE_EDITAM.status);
    expect(classes(cabecalho("Prioridade"))).toContain(LARGURA_DAS_COLUNAS_QUE_EDITAM.prioridade);
    expect(classes(cabecalho("Vencimento"))).toContain(LARGURA_DAS_COLUNAS_QUE_EDITAM.vencimento);
    // O título continua sem largura: fica com o que sobra.
    expect(cabecalho("Título").className).not.toMatch(/\bw-/);
    expect(within(cabecalho("Status")).getByRole("button")).toBeTruthy();
  });
});

describe("na Tabela das contas, a Prioridade abre para a esquerda (revisão do P3-7, U-246)", () => {
  /** Uma conta aberta das Contas a pagar, com um título só dela (os títulos se repetem todo mês). */
  async function montarAConta() {
    const conta = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo" && t.statusId === CP.status.paraPagar)!;
    conta.title = "Conta aberta do teste do editor";
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          <TabelaPlana state={state} tasks={[conta]} editavel report={() => {}} openTask={() => {}} financeiro={PAGAR_PROFILE} nomes={new Map()} />
        </StoreProvider>,
      );
    });
    return conta;
  }

  it("o editor da Prioridade encosta no fim da coluna (flex, justify-end): o mínimo dele transborda por cima da Empresa, e não para fora da tabela", async () => {
    const conta = await montarAConta();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Prioridade de ${conta.title}: `) }));
    const controle = screen.getByLabelText(`Prioridade de ${conta.title}`);
    const editor = involucro(controle);
    expect(classes(editor)).toEqual(expect.arrayContaining(["flex", "justify-end", "w-0", "min-w-full", "relative", "col-start-1", "row-start-1"]));
    // `flex` no lugar do `block` do teto: as duas no mesmo nó brigariam pelo `display`.
    expect(classes(editor)).not.toContain("block");
    // Quem transborda é o filho com o mínimo do editor, filho direto do invólucro (o item do `flex`), e ele é opaco: o
    // texto da Empresa não aparece através do seletor.
    const minimo = controle.closest(".min-w-\\[var\\(--editor-de-prioridade-w\\)\\]") as HTMLElement;
    expect(minimo.parentElement).toBe(editor);
    expect(classes(minimo)).toEqual(expect.arrayContaining(["bg-[var(--card)]", "rounded-[var(--r-controle)]"]));
    fecharOEditor(controle);
    expect(document.querySelector("[data-editor-da-celula]")).toBeNull();
  });

  it("o Vencimento e o Status da conta continuam abrindo para a direita (o Valor e o Vencimento estão sempre à vista depois deles)", async () => {
    const conta = await montarAConta();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Vencimento de ${conta.title}: `) }));
    const vencimento = involucro(screen.getByLabelText(`Vencimento de ${conta.title}`));
    expect(classes(vencimento)).toEqual(expect.arrayContaining(["block", "w-0", "min-w-full", "relative"]));
    expect(classes(vencimento)).not.toContain("justify-end");
    fecharOEditor(screen.getByLabelText(`Vencimento de ${conta.title}`));

    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Status de ${conta.title}: `) }));
    const status = involucro(screen.getByRole("combobox", { name: /Mudar o Status/ }));
    expect(classes(status)).toContain("block");
    expect(classes(status)).not.toContain("justify-end");
  });
});

describe("os tokens das colunas que editam (U-246)", () => {
  const tokens = readFileSync(join(__dirname, "..", "..", "estilos", "tokens.css"), "utf8");
  /** O valor de um token no bloco do P3-7 (sem @media próprio: cresce pela conta). */
  const valor = (nome: string) => new RegExp(`${nome.replace(/[-]/g, "\\-")}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim();

  it("a coluna é o editor mais as duas margens da célula; o editor cresce com a letra do degrau", () => {
    expect(valor("--coluna-data-w")).toBe("calc(var(--editor-de-data-w) + 2 * var(--celula-x))");
    expect(valor("--coluna-prioridade-w")).toBe("calc(var(--editor-de-prioridade-w) + 2 * var(--celula-x))");
    for (const editor of ["--editor-de-data-w", "--editor-de-data-e-hora-w", "--editor-de-prioridade-w"]) {
      expect(valor(editor), editor).toMatch(/^calc\(var\(--app-base\) \* [\d.]+ \+ 2 \* var\(--e-3\) \+ [\d.]+rem\)$/);
    }
  });

  it("a conta cabe o que o Chrome mediu, com a Inter, nos quatro degraus da letra", () => {
    // [letra, data, data e hora, "Sem prioridade"], em px (Chrome 158, o `.campo` com largura automática).
    const medidas = [
      [13, 144, 188, 139.4],
      [14, 153, 199, 146.6],
      [15, 161, 211, 153.75],
      [16, 169, 222, 160.94],
    ] as const;
    const conta = (nome: string, letra: number) => {
      const m = /^calc\(var\(--app-base\) \* ([\d.]+) \+ 2 \* var\(--e-3\) \+ ([\d.]+)rem\)$/.exec(valor(nome) ?? "");
      // O `--e-3` do campo é 0,75rem em todo degrau.
      return Number(m?.[1]) * letra + 2 * 12 + Number(m?.[2]) * 16;
    };
    for (const [letra, data, dataEHora, prioridade] of medidas) {
      expect(conta("--editor-de-data-w", letra), `data ${letra}px`).toBeGreaterThanOrEqual(data);
      expect(conta("--editor-de-data-e-hora-w", letra), `data e hora ${letra}px`).toBeGreaterThanOrEqual(dataEHora);
      expect(conta("--editor-de-prioridade-w", letra), `prioridade ${letra}px`).toBeGreaterThanOrEqual(prioridade);
    }
  });
});
