// @vitest-environment jsdom
/**
 * WP4 do pente fino — as telas da Estrutura que não são a Lista:
 *  - Minhas Tarefas abre em "Abertas", grava o recorte no endereço, e "Hoje" mostra a Tarefa que
 *    vence hoje mesmo sem hora (trabalho-27, trabalho-28, trabalho-29);
 *  - a Visão geral se chama como o menu e só mostra "Estado" quando algum Espaço não está ativo
 *    (trabalho-26);
 *  - o Calendário escreve "Novembro de 2026", tem um grupo por dia (sem papéis de grade quebrados) e
 *    o título da Tarefa no title, sem travessão (trabalho-45, trabalho-46);
 *  - a Linha do tempo tem "Hoje" e põe o nome da barra curta ao lado dela (trabalho-48, escritor-A-29).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { diaCivilNoFuso } from "@n1/dominio/recortes-de-tarefas";
import { archiveContainer } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import TarefasPage from "@/app/(shell)/estrutura/tarefas/page";
import EspacosPage from "@/app/(shell)/estrutura/page";
import { CalendarioMensal } from "@/features/estrutura/calendario-mensal";
import { LinhaDoTempo } from "@/features/estrutura/planning-views";

const navegacao = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas",
  useRouter: () => ({ replace: navegacao.replace, push: navegacao.push }),
  useSearchParams: () => navegacao.params,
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
  navegacao.params = new URLSearchParams();
  navegacao.replace.mockReset();
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function montar(no: React.ReactNode) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <Suspense fallback="carregando">{no}</Suspense>
      </StoreProvider>,
    );
  });
}

/** Uma Tarefa aberta de quem olha, que vence HOJE como dia civil (sem hora). */
function tarefaQueVenceHoje(): Task {
  const hoje = diaCivilNoFuso(new Date(), state.workspace.locale.timezone);
  const tarefa = state.tasks.find((t) => t.parentTaskId === undefined && t.lifecycle === "ativo" && t.listId === "lst_prospeccao")!;
  tarefa.assignees = [{ kind: "member", id: dono }];
  tarefa.dueDate = { form: "civilDay", value: hoje };
  return tarefa;
}

describe("Minhas Tarefas (WP4)", () => {
  it("abre em «Abertas», não em «Atribuídas a mim» (que mistura o concluído)", async () => {
    await montar(<TarefasPage />);
    expect(screen.getByRole("tab", { selected: true }).textContent).toMatch(/^Abertas/);
  });

  it("se chama «Minhas Tarefas», como o menu, e conta o recorte aberto (com a busca, quantas passam dela)", async () => {
    const tarefa = tarefaQueVenceHoje();
    await montar(<TarefasPage />);
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo.textContent).toContain("Minhas Tarefas");
    const cabecalho = titulo.closest(".cabecalho-de-tela") as HTMLElement;
    expect(cabecalho.textContent).toMatch(/\d+ Tarefas?/);
    expect(cabecalho.textContent).not.toMatch(/ativas/);

    fireEvent.change(screen.getByLabelText("Buscar no recorte"), { target: { value: tarefa.title } });
    expect(cabecalho.textContent).toMatch(/\d+ de \d+ neste recorte/);
  });

  it("trocar de recorte grava ?recorte= no endereço", async () => {
    await montar(<TarefasPage />);
    fireEvent.click(screen.getByRole("tab", { name: /^Vencidas/ }));
    const url = String(navegacao.replace.mock.calls.at(-1)?.[0] ?? "");
    expect(new URL(url, "http://x").searchParams.get("recorte")).toBe("vencidas");
  });

  it("com um ?recorte= já no endereço, a aba troca na hora, antes de o endereço chegar (o ajuste do WP2, na fusão)", async () => {
    navegacao.params = new URLSearchParams({ recorte: "hoje" });
    await montar(<TarefasPage />);
    fireEvent.click(screen.getByRole("tab", { name: /^Vencidas/ }));
    // O `replace` deste teste não muda o endereço (no Next ele chega depois, numa transição): a aba escolhida vale até lá.
    expect(screen.getByRole("tab", { selected: true }).textContent).toMatch(/^Vencidas/);
    const url = String(navegacao.replace.mock.calls.at(-1)?.[0] ?? "");
    expect(new URL(url, "http://x").searchParams.get("recorte")).toBe("vencidas");
  });

  it("«Hoje» mostra a Tarefa que vence hoje, mesmo sem hora marcada", async () => {
    const tarefa = tarefaQueVenceHoje();
    navegacao.params = new URLSearchParams({ recorte: "hoje" });
    await montar(<TarefasPage />);

    expect(screen.getByRole("tab", { selected: true }).textContent).toMatch(/^Hoje/);
    expect(screen.getByRole("link", { name: tarefa.title })).toBeTruthy();
  });

  it("a busca recorta pelo título, e a coluna «Estado» (sempre vazia) saiu", async () => {
    const tarefa = tarefaQueVenceHoje();
    await montar(<TarefasPage />);

    expect(screen.queryByRole("columnheader", { name: "Estado" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Buscar no recorte"), { target: { value: tarefa.title } });
    expect(screen.getByRole("link", { name: tarefa.title })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Buscar no recorte"), { target: { value: "zzz-nada-casa-com-isto" } });
    expect(screen.getByText(/Nada encontrado para/)).toBeTruthy();
  });
});

describe("Visão geral (WP4, trabalho-26)", () => {
  it("se chama como o menu, conta só o número e não mostra «Estado» quando todo Espaço está ativo", async () => {
    await montar(<EspacosPage />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Visão geral");
    expect(screen.queryByRole("columnheader", { name: "Estado" })).toBeNull();
    expect(screen.getByRole("button", { name: /Novo Espaço/ })).toBeTruthy();
  });

  it("com o limite de Espaços atingido, «Novo Espaço» já nasce desligado, com a frase do domínio (§10)", async () => {
    const limite = state.spaces.filter((s) => s.lifecycle !== "naLixeira").length;
    // `limits` é `readonly` no tipo; o seed é do teste, e o domínio o lê como dado.
    (state.workspace as { limits: typeof state.workspace.limits }).limits = { ...state.workspace.limits, spaces: limite };
    await montar(<EspacosPage />);
    const novo = screen.getByRole("button", { name: /Novo Espaço/ });
    expect(novo.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain(`O limite de ${limite} Espaços do Espaço de Trabalho foi atingido.`);
    // Sem o jargão "contêiner" nas recusas da pessoa.
    expect(document.body.textContent).not.toContain("contêiner");
  });

  it("com um Espaço arquivado, a coluna «Estado» volta", async () => {
    expect(archiveContainer(state, dono, "space", "spc_com").ok).toBe(true);
    await montar(<EspacosPage />);
    expect(screen.getByRole("columnheader", { name: "Estado" })).toBeTruthy();
  });
});

describe("Calendário mensal (WP4, trabalho-45, trabalho-46)", () => {
  it("o título do mês tem só a primeira letra maiúscula, e a grade é um grupo de dias nomeados", async () => {
    const tarefa = tarefaQueVenceHoje();
    await montar(<CalendarioMensal state={state} tasks={[tarefa]} openTask={() => {}} editavel report={() => {}} />);

    const grade = screen.getByRole("group", { name: /^Calendário de / });
    const nome = grade.getAttribute("aria-label") ?? "";
    expect(nome).toMatch(/^Calendário de [A-ZÇ][a-zç]+ de \d{4}$/);
    expect(within(grade).queryAllByRole("gridcell")).toHaveLength(0);
    expect(within(grade).getByRole("group", { name: /: 1 Tarefa$/ })).toBeTruthy();
  });

  it("o chip da Tarefa traz o título inteiro no title, sem travessão", async () => {
    const tarefa = tarefaQueVenceHoje();
    await montar(<CalendarioMensal state={state} tasks={[tarefa]} openTask={() => {}} editavel report={() => {}} />);
    const chip = screen.getAllByRole("button", { name: new RegExp(tarefa.title) })[0]!;
    expect(chip.getAttribute("title")).toBe(`${tarefa.title}. Arraste para outro dia.`);
    expect(document.body.textContent).not.toContain("—");
  });
});

describe("Linha do tempo (WP4, trabalho-48, escritor-A-29)", () => {
  it("tem o botão «Hoje» e o nome da barra de um dia só vai ao lado dela", async () => {
    const tarefa = tarefaQueVenceHoje();
    tarefa.startDate = undefined;
    await montar(<LinhaDoTempo state={state} tasks={[tarefa]} openTask={() => {}} editavel report={() => {}} />);

    expect(screen.getByRole("button", { name: "Hoje" })).toBeTruthy();
    const barra = screen.getByRole("slider", { name: `Datas de ${tarefa.title}` });
    // A barra de 1 dia não escreve o nome dentro (virava "[."); o nome vai ao lado, fora dela.
    expect(barra.textContent).toBe("");
    expect(barra.getAttribute("aria-valuetext")).toMatch(/1 dia$/);
  });
});
