// @vitest-environment jsdom
/**
 * WP4 do pente fino — a Tarefa completa (página e popup):
 *  - a lixeira tem volta na própria Tarefa: "Desfazer" no aviso de envio, e a faixa "Esta Tarefa está
 *    na lixeira" com "Restaurar" (escritor-A-24);
 *  - "Usar fluxo manual" só aparece onde o Campo do pipeline financeiro vale (escritor-A-32);
 *  - uma seção vazia mostra só a régua e o "+" (Checklists, Subtarefas);
 *  - a linha de propriedade se chama pelo rótulo e pelo valor (e "obrigatório"), o vazio vai apagado e se
 *    diz "Vazio" (escritor-A-30, trabalho-52), e abrir leva o foco ao seletor, nunca ao "Remover" de um chip;
 *  - o diálogo do popup se chama pelo título da Tarefa, e o topo visível é o Tipo dela (trabalho-53; era "Tarefa" até a
 *    terceira passada, r2-fin-2-05);
 *  - "Abrir em página cheia" só no ⋯ do popup da Lista (o da Conta já o tem no rodapé);
 *  - quem não escreve na Tarefa vê os dois "Restaurar" desligados, com o motivo (§10, §11);
 *  - a frase do "Enviar à lixeira" desligado nomeia quem está na lixeira (a Tarefa-mãe, a Pasta…).
 *
 * Uma Tarefa OPERACIONAL do seed (Lista de Prospecção): nenhuma chamada ao CRM.
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { createTask } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useData } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { TaskPanel } from "@/features/estrutura/task-panel";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const LISTA = "lst_prospeccao";

let state: DataState;
let dono: string;
let tarefa: Task;
/** O estado que a tela vê, a cada render (para conferir o que a gravação fez). */
let visto: DataState | null;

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
  tarefa = state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
  visto = null;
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

/** Fora do componente: o lint do React Compiler não deixa o render reatribuir variável de fora. */
function registrar(data: DataState) {
  visto = data;
}

function Espiao() {
  const data = useData((d) => d);
  useEffect(() => registrar(data));
  return null;
}

async function montar(modo: "pagina" | "popup" = "pagina", opcoes: { readonly paginaCheiaNoMenu?: boolean; readonly quem?: string; readonly taskId?: string } = {}) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: opcoes.quem ?? dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        <Espiao />
        <TarefaCompleta taskId={opcoes.taskId ?? tarefa.id} modo={modo} {...(opcoes.paginaCheiaNoMenu ? { paginaCheiaNoMenu: true } : {})} />
      </StoreProvider>,
    );
  });
}

/** Põe a Tarefa na lixeira pelo estado próprio, como o domínio deixaria. */
function naLixeira(task: Task) {
  task.lifecycle = "naLixeira";
  (task as { lifecycleBeforeTrash?: string }).lifecycleBeforeTrash = "ativo";
  (task as { trashedAt?: string }).trashedAt = "2026-11-20T10:00:00.000Z";
}

const lifecycleVisto = () => visto?.tasks.find((t) => t.id === tarefa.id)?.lifecycle;
const abrirAcoes = () => fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);

describe("Tarefa completa — a lixeira tem volta (WP4, escritor-A-24)", () => {
  it("enviar à lixeira mostra o aviso com «Desfazer», que traz a Tarefa de volta", async () => {
    await montar();
    abrirAcoes();
    fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Enviar à lixeira" }));
    });
    expect(lifecycleVisto()).toBe("naLixeira");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    });
    expect(lifecycleVisto()).toBe("ativo");
  });

  it("uma Tarefa na lixeira tem a faixa com «Restaurar», e o ⋯ troca «Enviar à lixeira» por «Restaurar da lixeira»", async () => {
    naLixeira(tarefa);
    await montar();

    expect(screen.getByText(/Esta Tarefa está na lixeira e é só leitura/)).toBeTruthy();
    // O comentário diz por que não se comenta.
    expect(screen.getByText("Esta Tarefa está na lixeira: restaure-a para comentar.")).toBeTruthy();
    abrirAcoes();
    expect(screen.queryByRole("menuitem", { name: "Enviar à lixeira" })).toBeNull();
    expect(screen.getByRole("menuitem", { name: "Restaurar da lixeira" })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    });
    expect(lifecycleVisto()).toBe("ativo");
  });

  it("quem não escreve na Tarefa vê os dois «Restaurar» desligados, com o motivo, e o clique não grava", async () => {
    naLixeira(tarefa);
    // mem_tiago foi removido do Espaço de Trabalho: ainda vê a Tarefa, mas não altera.
    await montar("pagina", { quem: "mem_tiago" });

    const faixa = screen.getByRole("button", { name: "Restaurar" });
    expect(faixa.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(faixa);
    expect(lifecycleVisto()).toBe("naLixeira");
    abrirAcoes();
    const item = screen.getByRole("menuitem", { name: "Restaurar da lixeira" });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.getAttribute("title")).toBe("Só um Membro ativo altera Tarefa.");
  });

  it("a Subtarefa cuja mãe está na lixeira diz que é por causa da Tarefa-mãe, não da Lista", async () => {
    const filha = createTask(state, dono, { listId: LISTA, title: "Ligar de volta", parentTaskId: tarefa.id });
    if (!filha.ok) throw new Error(filha.error);
    naLixeira(tarefa);
    await montar("pagina", { taskId: filha.value.id });

    expect(screen.getByText((_, no) => no?.tagName === "P" && (no.textContent ?? "").startsWith(`Na lixeira porque a Tarefa-mãe ${tarefa.title} está na lixeira.`))).toBeTruthy();
    abrirAcoes();
    expect(screen.getByRole("menuitem", { name: "Enviar à lixeira" }).getAttribute("title")).toBe("Está na lixeira porque a Tarefa-mãe está.");
  });

  it("a Tarefa de uma Lista cuja Pasta está na lixeira nomeia a Pasta, com o link para ela", async () => {
    state.folders.find((f) => f.id === "fld_propostas")!.lifecycle = "naLixeira";
    const daPasta = state.tasks.find((t) => t.listId === "lst_propostas" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    await montar("pagina", { taskId: daPasta.id });

    // O da faixa (a trilha do cabeçalho também tem um link "Propostas").
    const pasta = screen.getAllByRole("link", { name: "Propostas" }).find((a) => a.closest("p") !== null)!;
    expect(pasta.getAttribute("href")).toBe("/estrutura/pastas/fld_propostas");
    expect(pasta.closest("p")?.textContent).toMatch(/^Na lixeira porque a Pasta Propostas está na lixeira\./);
    expect(screen.getByRole("link", { name: "Restaurar na Lixeira" }).getAttribute("href")).toBe("/configuracoes/lixeira?origem=fld_propostas");
    abrirAcoes();
    expect(screen.getByRole("menuitem", { name: "Enviar à lixeira" }).getAttribute("title")).toBe("Está na lixeira porque a Pasta dela está.");
  });
});

describe("Tarefa completa — o ⋯ e o que é de outro lugar (WP4, escritor-A-32)", () => {
  it("numa Lista comum o ⋯ não oferece «Usar fluxo manual», que é do pipeline do Financeiro", async () => {
    await montar();
    abrirAcoes();
    const nomes = screen.getAllByRole("menuitem").map((i) => i.querySelector("span.block")?.textContent ?? "");
    expect(nomes).not.toContain("Usar fluxo manual");
    // A destrutiva continua no fim.
    expect(nomes.at(-1)).toBe("Enviar à lixeira");
  });

  it("no popup da Lista, «Abrir em página cheia» mora no ⋯ (o rodapé do popup saiu)", async () => {
    await montar("popup", { paginaCheiaNoMenu: true });
    abrirAcoes();
    expect(screen.getAllByRole("menuitem")[0]?.textContent).toContain("Abrir em página cheia");
  });

  it("no popup de outro hospedeiro (a Conta, que tem o link no rodapé), o ⋯ não repete «Abrir em página cheia»", async () => {
    await montar("popup");
    abrirAcoes();
    expect(screen.queryByRole("menuitem", { name: "Abrir em página cheia" })).toBeNull();
  });

  it("todo item do ⋯ tem ícone (os rótulos alinham), e «Enviar à lixeira» leva a lixeira", async () => {
    await montar("popup", { paginaCheiaNoMenu: true });
    abrirAcoes();
    for (const item of screen.getAllByRole("menuitem")) expect(item.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("menuitem", { name: "Enviar à lixeira" }).querySelector("svg")?.getAttribute("class")).toContain("trash");
  });
});

describe("Tarefa completa — seções vazias só com a régua e o «+» (WP4)", () => {
  it("sem Checklist, a seção mostra o «+»; clicar nele abre o campo do novo Checklist", async () => {
    tarefa.checklists = [];
    await montar();

    expect(screen.queryByPlaceholderText("Nome do novo Checklist")).toBeNull();
    expect(screen.queryByText("Nenhum Checklist.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar Checklist" }));
    expect(screen.getByPlaceholderText("Nome do novo Checklist")).toBeTruthy();
  });

  it("sem Subtarefa, o «+» abre o compositor da Subtarefa", async () => {
    for (const t of state.tasks) if (t.parentTaskId === tarefa.id) t.parentTaskId = undefined;
    await montar();

    expect(screen.queryByPlaceholderText("Título da nova Subtarefa")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Acrescentar Subtarefa" }));
    expect(screen.getByPlaceholderText("Título da nova Subtarefa")).toBeTruthy();
  });
});

describe("Tarefa completa — a linha de propriedade (WP4, escritor-A-30, trabalho-52)", () => {
  it("o botão do valor se chama pelo rótulo e pelo valor, e o vazio vai apagado", async () => {
    tarefa.assignees = [];
    await montar();

    const responsaveis = screen.getByRole("button", { name: "Responsáveis Vazio" });
    expect(responsaveis.getAttribute("style")).toContain("var(--texto-4)");
  });

  it("abrir a linha leva o foco ao editor; «Pronto» devolve o foco à linha", async () => {
    await montar();
    const linha = screen.getByRole("button", { name: /^Prioridade / });
    fireEvent.click(linha);
    const editor = screen.getByRole("combobox", { name: "Prioridade" });
    expect(document.activeElement).toBe(editor);

    fireEvent.click(screen.getByRole("button", { name: "Pronto: Prioridade" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Prioridade / }));
  });

  it("com Responsável, abrir a linha leva o foco ao seletor, não ao «Remover» do chip (o Enter seguinte tiraria o Responsável)", async () => {
    tarefa.assignees = [{ kind: "member", id: dono }];
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /^Responsáveis / }));

    // A linha aberta: o chip (com o "Remover") vem ANTES do seletor no DOM.
    const linha = screen.getByRole("button", { name: "Pronto: Responsáveis" }).parentElement as HTMLElement;
    const remover = within(linha).getByRole("button", { name: "Remover" });
    const seletor = within(linha).getByRole("combobox", { name: "Abrir opções" });
    expect(remover.compareDocumentPosition(seletor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).toBe(seletor);
  });

  it("o Rastrear tempo abre com o foco no campo de minutos, não no «Iniciar cronômetro»", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /^Rastrear tempo / }));
    expect(document.activeElement).toBe(screen.getByRole("spinbutton", { name: "Minutos" }));
  });

  it("o Campo vazio se chama «<Campo> Vazio», e o obrigatório diz isso no nome da linha", async () => {
    tarefa.fieldValues = tarefa.fieldValues.filter((v) => v.definitionId !== "fd_centro");
    // A Definição é `readonly` no tipo; o seed é do teste, e o domínio a lê como dado.
    (state.fieldDefinitions.find((d) => d.id === "fd_centro") as { required?: boolean }).required = true;
    await montar();
    const linha = screen.getByRole("button", { name: "Centro de custo Vazio obrigatório", hidden: true });
    expect(linha.textContent).not.toContain("—");
  });

  it("o Progresso sem Checklist diz «Sem Checklist», sem travessão, e é texto: não se edita ali (U-025)", async () => {
    tarefa.checklists = [];
    await montar();
    const progresso = screen.getByText(/^Sem Checklist/);
    expect(progresso.textContent).not.toContain("—");
    // Segunda passada: sem editor, o valor não é um botão desligado nem parada de Tab.
    expect(progresso.closest("button")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Progresso / })).toBeNull();
  });
});

describe("O popup da Tarefa (WP4, trabalho-53)", () => {
  it("o diálogo se chama pelo título da Tarefa, o topo visível é o Tipo dela (o título é o h1 da ficha) e não há rodapé", async () => {
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <TaskPanel taskId={tarefa.id} onClose={() => {}} />
        </StoreProvider>,
      );
    });
    const dialogo = screen.getByRole("dialog", { name: tarefa.title });
    expect(dialogo.querySelector("footer")).toBeNull();
    // Terceira passada · P3-5 (r2-fin-2-05): o topo diz o Tipo da Tarefa, o mesmo da pílula da ficha (era sempre
    // "Tarefa", também em cima do selo "Conta" da Solicitação); sem Tipo, "Tarefa".
    const tipo = state.taskTypes.find((t) => t.id === tarefa.taskTypeId)?.name ?? "Tarefa";
    expect(dialogo.querySelector(":scope > header h2")?.textContent).toBe(tipo);
    expect(within(dialogo).getByRole("heading", { level: 1 }).textContent).toBe(tarefa.title);
    // O popup da Lista pede a página cheia no ⋯.
    fireEvent.click(within(dialogo).getAllByRole("button", { name: "Ações" })[0]!);
    expect(screen.getByRole("menuitem", { name: "Abrir em página cheia" })).toBeTruthy();
  });
});
