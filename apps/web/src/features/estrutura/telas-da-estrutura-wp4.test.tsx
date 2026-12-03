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
import { archiveContainer, CP, statusOptionRefusal } from "@n1/dominio/operations";
import { effectiveListConfig } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useData } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import TarefasPage from "@/app/(shell)/estrutura/tarefas/page";
import EspacosPage from "@/app/(shell)/estrutura/page";
import { CalendarioMensal } from "@/features/estrutura/calendario-mensal";
import { LinhaDoTempo } from "@/features/estrutura/planning-views";
import { TabelaPlana } from "@/features/estrutura/tabela-plana";
import { PAGAR_PROFILE } from "@/features/estrutura/financeiro/lens";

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

  it("Terceira passada · P3-5 (r2-crm-2-04): todo Espaço tem o ponto antes do nome; o sem cor, o neutro da árvore", async () => {
    const semCor = state.spaces.find((s) => s.id === "spc_ops")!;
    delete (semCor as { color?: string }).color;
    await montar(<EspacosPage />);
    const ponto = (nome: string) => screen.getByText(nome).querySelector("[data-ponto-do-espaco]") as HTMLElement | null;
    expect(ponto(semCor.name)).not.toBeNull();
    expect(ponto(semCor.name)?.getAttribute("style")).toContain("background-color: var(--cor-dom-estrutura)");
    const comCor = state.spaces.find((s) => s.id === "spc_com")!;
    expect(ponto(comCor.name)?.style.backgroundColor).not.toBe("");
    expect(ponto(comCor.name)?.getAttribute("style")).not.toContain("--cor-dom-estrutura");
    // Os nomes alinham: o mesmo ponto, do mesmo tamanho, em toda linha.
    const pontos = state.spaces.filter((s) => s.lifecycle !== "naLixeira").map((s) => ponto(s.name));
    expect(pontos.every((p) => p !== null && p.classList.contains("size-2.5"))).toBe(true);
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

/* ── Segunda passada · G2 ────────────────────────────────────────────────── */

/** N Tarefas novas na Lista de prospecção, a partir de uma do seed, com o vencimento (ou sem) que o teste der. */
function tarefasDoTeste(n: number, extra: (i: number) => Partial<Task>): Task[] {
  const molde = state.tasks.find((t) => t.parentTaskId === undefined && t.lifecycle === "ativo" && t.listId === "lst_prospeccao")!;
  const novas = Array.from({ length: n }, (_, i) => ({ ...molde, id: `tsk_g2_${i}`, title: `Tarefa do volume ${String(i).padStart(2, "0")}`, startDate: undefined, ...extra(i) }) as Task);
  state.tasks.push(...novas);
  return novas;
}

const hojeDoTeste = () => diaCivilNoFuso(new Date(), state.workspace.locale.timezone);

describe("Calendário mensal: o volume (segunda passada, U-166)", () => {
  it("um dia mostra três Tarefas e um «+N» que abre a lista do dia inteiro", async () => {
    const hoje = hojeDoTeste();
    const tarefas = tarefasDoTeste(5, () => ({ dueDate: { form: "civilDay", value: hoje } }));
    const abrir = vi.fn();
    await montar(<CalendarioMensal state={state} tasks={tarefas} openTask={abrir} editavel report={() => {}} />);

    const dia = screen.getByRole("group", { name: /: 5 Tarefas$/ });
    expect(within(dia).getAllByRole("listitem")).toHaveLength(3);
    // O nome começa pelo que está à vista (WCAG 2.5.3): quem usa comando de voz fala "+2".
    const mais = within(dia).getByRole("button", { name: /^\+2: 5 Tarefas em / });
    expect(mais.textContent).toBe("+2");
    fireEvent.click(mais);
    const itens = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(itens).toHaveLength(5);
    fireEvent.click(itens[4]!);
    expect(abrir).toHaveBeenCalledTimes(1);
  });

  it("a faixa «Sem vencimento» desenha uma página, e «Mostrar mais» traz o resto com o foco na primeira que chegou", async () => {
    const tarefas = tarefasDoTeste(35, () => ({ dueDate: undefined }));
    await montar(<CalendarioMensal state={state} tasks={tarefas} openTask={() => {}} editavel report={() => {}} />);
    const faixa = screen.getByRole("region", { name: "Sem vencimento" });
    expect(within(faixa).getAllByRole("listitem")).toHaveLength(30);
    expect(within(faixa).getByText("Mostrando 30 de 35")).toBeTruthy();
    fireEvent.click(within(faixa).getByRole("button", { name: /^Mostrar mais 5 sem vencimento$/ }));
    expect(within(faixa).getAllByRole("listitem")).toHaveLength(35);
    expect(document.activeElement?.textContent).toContain("Tarefa do volume 30");
  });

  it("Terceira passada · P3-5 (U-010): numa Lista de contas o chip mostra o valor sob o nome, o title o leva, e o «+N» também", async () => {
    const hoje = hojeDoTeste();
    const molde = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    const contas = Array.from({ length: 4 }, (_, i) => {
      const nova = {
        ...molde,
        id: `tsk_cal_${i}`,
        title: `Conta do dia ${i}`,
        dueDate: i === 3 ? { form: "instant" as const, value: `${hoje}T17:30:00.000Z` } : { form: "civilDay" as const, value: hoje },
        fieldValues: i === 0 ? [] : [{ definitionId: CP.fields.valor, value: 8000 + i, state: "ativo" as const }],
      } as Task;
      state.tasks.push(nova);
      return nova;
    });
    await montar(<CalendarioMensal state={state} tasks={contas} openTask={() => {}} editavel report={() => {}} financeiro={PAGAR_PROFILE} />);
    const dia = screen.getByRole("group", { name: /: 4 contas$/ });
    // À vista, na ordem do dia: a de hora primeiro (a 3), depois a 0 e a 1; a 2 fica no "+1".
    const chip = within(dia).getByRole("button", { name: /Conta do dia 1/ });
    const valor = chip.querySelector("[data-valor-da-conta]") as HTMLElement;
    expect(valor.textContent).toMatch(/^R\$\s?8\.001,00$/);
    const classes = (no: Element) => no.className.split(/\s+/);
    // O valor desce para uma linha só dele, sob o nome: o chip quebra (`flex-wrap`), o valor ocupa a linha inteira
    // (`basis-full`), recuado até o nome, e os dois cortam dentro da célula (`min-w-0 truncate`). Na mesma linha, o valor
    // fixo (`shrink-0`, uns 108 px com o ponto e os vãos) deixava o nome com 25 px em 1366 e, num dia estreito, escrevia
    // por cima do dia vizinho: a única peça que não encolhe é o ponto.
    expect(classes(chip)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "min-w-0"]));
    expect(classes(valor)).toEqual(expect.arrayContaining(["app-numero", "basis-full", "min-w-0", "truncate", "pl-3.5"]));
    const nome = valor.previousElementSibling as HTMLElement;
    expect(nome.textContent).toContain("Conta do dia 1");
    expect(classes(nome)).toEqual(expect.arrayContaining(["min-w-0", "flex-1", "truncate"]));
    expect([...chip.querySelectorAll(".shrink-0")]).toEqual([chip.firstElementChild]);
    expect(classes(chip.firstElementChild!)).toEqual(expect.arrayContaining(["size-2", "rounded-full"]));
    expect(chip.getAttribute("title")).toMatch(/^Conta do dia 1 · R\$\s?8\.001,00\. Arraste para outro dia\.$/);
    // Sem valor informado, nada (nunca um R$ 0,00).
    const semValor = within(dia).getByRole("button", { name: /Conta do dia 0/ });
    expect(semValor.querySelector("[data-valor-da-conta]")).toBeNull();
    expect(semValor.getAttribute("title")).toBe("Conta do dia 0. Arraste para outro dia.");
    // O "+N": cada item com o valor no detalhe, e a hora antes dele quando há.
    fireEvent.click(within(dia).getByRole("button", { name: /^\+1: 4 contas em / }));
    const itens = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(itens).toHaveLength(4);
    const doItem = (titulo: string) => itens.find((item) => item.textContent?.includes(titulo))!;
    expect(doItem("Conta do dia 2").textContent).toMatch(/R\$\s?8\.002,00/);
    expect(doItem("Conta do dia 3").textContent).toMatch(/\d{2}:\d{2} · R\$\s?8\.003,00/);
    expect(doItem("Conta do dia 0").textContent).not.toMatch(/R\$/);
  });

  it("Terceira passada · P3-5 (U-010): numa Lista comum o chip continua só com o título", async () => {
    const tarefa = tarefaQueVenceHoje();
    await montar(<CalendarioMensal state={state} tasks={[tarefa]} openTask={() => {}} editavel report={() => {}} />);
    const chip = screen.getAllByRole("button", { name: new RegExp(tarefa.title) })[0]!;
    expect(chip.querySelector("[data-valor-da-conta]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/R\$/);
  });

  it("numa Lista financeira, soltar a conta noutro dia pergunta antes de mudar o vencimento", async () => {
    const hoje = hojeDoTeste();
    const conta = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    conta.dueDate = { form: "civilDay", value: hoje };
    const report = vi.fn();
    await montar(<CalendarioMensal state={state} tasks={[conta]} openTask={() => {}} editavel report={report} financeiro={PAGAR_PROFILE} />);
    const chip = screen.getAllByRole("button", { name: new RegExp(conta.title) })[0]!;
    const outroDia = screen.getAllByRole("group", { name: /: nenhuma conta$/ })[0]!;
    fireEvent.dragStart(chip);
    fireEvent.dragOver(outroDia);
    fireEvent.drop(outroDia);
    const pergunta = screen.getByRole("alertdialog");
    expect(within(pergunta).getByRole("heading", { name: new RegExp(`^Mudar o vencimento de “${conta.title}” para `) })).toBeTruthy();
    expect(report).not.toHaveBeenCalled();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Mudar o vencimento" }));
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ ok: true }), expect.stringContaining("agora vence em"));
  });
});

describe("Linha do tempo: o período à vista (segunda passada, U-023 e U-166)", () => {
  it("abre no mês de hoje, mostra só as Tarefas que cruzam o período e navega por mês e por semana", async () => {
    const hoje = hojeDoTeste();
    const [destaHoje, longe] = tarefasDoTeste(2, (i) => ({ dueDate: { form: "civilDay", value: i === 0 ? hoje : `${Number(hoje.slice(0, 4)) + 1}-${hoje.slice(5, 7)}-10` } }));
    await montar(<LinhaDoTempo state={state} tasks={[destaHoje!, longe!]} openTask={() => {}} editavel report={() => {}} />);

    expect(screen.getByRole("slider", { name: `Datas de ${destaHoje!.title}` })).toBeTruthy();
    expect(screen.queryByRole("slider", { name: `Datas de ${longe!.title}` })).toBeNull();
    expect(screen.getByText(/1 Tarefa com data fica fora deste período/)).toBeTruthy();
    // "Hoje" já está no período: o botão diz isso.
    expect(screen.getByRole("button", { name: "Hoje" }).getAttribute("aria-disabled")).toBe("true");

    for (let i = 0; i < 12; i += 1) fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
    expect(screen.getByRole("slider", { name: `Datas de ${longe!.title}` })).toBeTruthy();
    expect(screen.queryByRole("slider", { name: `Datas de ${destaHoje!.title}` })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hoje" }));
    expect(screen.getByRole("slider", { name: `Datas de ${destaHoje!.title}` })).toBeTruthy();

    // A semana: o período troca de escala e continua mostrando hoje.
    fireEvent.click(screen.getByRole("button", { name: "Semana" }));
    expect(screen.getByRole("button", { name: "Semana" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Próxima semana" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: `Datas de ${destaHoje!.title}` })).toBeTruthy();
  });

  it("uma página de linhas por vez, com «Mostrar mais»", async () => {
    const hoje = hojeDoTeste();
    const tarefas = tarefasDoTeste(55, () => ({ dueDate: { form: "civilDay", value: hoje } }));
    await montar(<LinhaDoTempo state={state} tasks={tarefas} openTask={() => {}} editavel report={() => {}} />);
    expect(screen.getAllByRole("slider")).toHaveLength(50);
    expect(screen.getByText("Mostrando 50 de 55 neste período")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^Mostrar mais 5 neste período$/ }));
    expect(screen.getAllByRole("slider")).toHaveLength(55);
  });

  it("numa Lista de contas, a Linha do tempo fala em conta (o cabeçalho, quem fica fora do período e a faixa sem data)", async () => {
    const hoje = hojeDoTeste();
    const contas = state.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo").slice(0, 3);
    contas[0]!.dueDate = { form: "civilDay", value: hoje };
    contas[0]!.startDate = undefined;
    contas[1]!.dueDate = { form: "civilDay", value: `${Number(hoje.slice(0, 4)) + 1}-${hoje.slice(5, 7)}-10` };
    contas[1]!.startDate = undefined;
    contas[2]!.dueDate = undefined;
    contas[2]!.startDate = undefined;
    await montar(<LinhaDoTempo state={state} tasks={contas} openTask={() => {}} editavel report={() => {}} substantivo={{ um: "conta", varios: "contas" }} />);
    expect(screen.getByText("Conta", { selector: ".app-coluna" })).toBeTruthy();
    expect(screen.queryByText("Tarefa", { selector: ".app-coluna" })).toBeNull();
    expect(screen.getByText(/1 conta com data fica fora deste período\./)).toBeTruthy();
    expect(screen.getByText(/Setas ligam a conta que bloqueia à bloqueada\./)).toBeTruthy();
    expect(screen.getByText("Dê início ou vencimento na conta para ela entrar na linha.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\bTarefas?\b/);
  });

  it("mover a barra de uma conta pede confirmação, porque muda o vencimento", async () => {
    const hoje = hojeDoTeste();
    const conta = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    conta.dueDate = { form: "civilDay", value: hoje };
    conta.startDate = undefined;
    const report = vi.fn();
    await montar(<LinhaDoTempo state={state} tasks={[conta]} openTask={() => {}} editavel report={report} />);
    fireEvent.keyDown(screen.getByRole("slider", { name: `Datas de ${conta.title}` }), { key: "ArrowRight" });
    const pergunta = screen.getByRole("alertdialog");
    expect(within(pergunta).getByRole("heading", { name: new RegExp(`^Mudar o vencimento de “${conta.title}”`) })).toBeTruthy();
    expect(report).not.toHaveBeenCalled();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Mudar o vencimento" }));
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ ok: true }), `As datas de “${conta.title}” avançaram 1 dia.`);
  });
});

describe("Tabela: texto que vira editor, cabeçalho que ordena e uma página por vez (segunda passada, U-022 e U-166)", () => {
  const daProspeccao = () => state.tasks.filter((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo");

  it("nenhum editor nasce aberto: a célula é um botão com o nome da Tarefa, o clique abre o editor e o Esc volta", async () => {
    const tarefas = daProspeccao();
    const alvo = tarefas[0]!;
    await montar(<TabelaPlana state={state} tasks={tarefas} editavel report={() => {}} openTask={() => {}} />);
    expect(document.querySelectorAll("table input[type=date], table [role=combobox]")).toHaveLength(0);
    expect(document.querySelector("table")?.textContent).not.toContain("—");

    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Vencimento de ${alvo.title}: `) }));
    const campo = screen.getByLabelText(`Vencimento de ${alvo.title}`);
    expect(document.activeElement).toBe(campo);
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByLabelText(`Vencimento de ${alvo.title}`)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: new RegExp(`^Vencimento de ${alvo.title}: `) }));
  });

  it("escolher a Prioridade grava e devolve a célula ao texto, com o foco nela", async () => {
    const alvo = daProspeccao()[0]!;
    const report = vi.fn();
    // A Tabela lê as Tarefas do store, como na página, e o servidor aceita: a gravação volta pela leitura.
    function TabelaDoStore() {
      const dados = useData((d) => d);
      return <TabelaPlana state={dados} tasks={dados.tasks.filter((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")} editavel report={report} openTask={() => {}} />;
    }
    const aceita: Transporte = {
      gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
      hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
    };
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={aceita}>
          <TabelaDoStore />
        </StoreProvider>,
      );
    });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Prioridade de ${alvo.title}: `) }));
    const nova = alvo.priority === "urgente" ? "Baixa" : "Urgente";
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: nova }));
    });
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ ok: true }), "Prioridade alterada.");
    const celula = screen.getByRole("button", { name: `Prioridade de ${alvo.title}: ${nova}` });
    expect(document.activeElement).toBe(celula);
  });

  it("o cabeçalho ordena (com aria-sort) e a Tabela desenha uma página de 50, com «Mostrar mais»", async () => {
    const tarefas = [...daProspeccao(), ...tarefasDoTeste(60, () => ({}))];
    await montar(<TabelaPlana state={state} tasks={tarefas} editavel report={() => {}} openTask={() => {}} />);
    const linhas = () => document.querySelectorAll("table tbody tr");
    expect(linhas()).toHaveLength(50);
    expect(screen.getByText(`Mostrando 50 de ${tarefas.length}`)).toBeTruthy();

    const titulo = screen.getByRole("columnheader", { name: /Título/ });
    fireEvent.click(within(titulo).getByRole("button"));
    expect(titulo.getAttribute("aria-sort")).toBe("ascending");
    const nomes = () => [...linhas()].map((l) => l.querySelector("td")?.textContent ?? "");
    expect(nomes()).toEqual([...nomes()].sort((a, b) => a.localeCompare(b, "pt-BR")));
    fireEvent.click(within(titulo).getByRole("button"));
    expect(titulo.getAttribute("aria-sort")).toBe("descending");

    fireEvent.click(screen.getByRole("button", { name: /^Mostrar mais \d+ Tarefas$/ }));
    expect(linhas().length).toBe(tarefas.length);
  });

  it("na lente financeira, o Status escolhido na célula pergunta antes de gravar, e o foco volta à célula", async () => {
    const report = vi.fn();
    const definicoes = effectiveListConfig(state, CP.listId)!.statusSet.definitions;
    // Uma conta que aceita sair do Status dela (sem a Forma de pagamento, ela não sai de "para pagar"), com um título só dela.
    const par = state.tasks
      .filter((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo")
      .map((conta) => ({ conta, destino: definicoes.find((d) => d.id !== conta.statusId && statusOptionRefusal(state, dono, conta, d.id) === undefined) }))
      .find((candidato) => candidato.destino !== undefined)!;
    const { conta } = par;
    const destino = par.destino!;
    conta.title = "Conta do teste do Status na Tabela";
    function TabelaDoStore() {
      const dados = useData((d) => d);
      return (
        <TabelaPlana
          state={dados}
          tasks={dados.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo")}
          editavel
          report={report}
          openTask={() => {}}
          financeiro={PAGAR_PROFILE}
          nomes={new Map()}
        />
      );
    }
    // O servidor aceita: a gravação volta pela leitura do store (com o de falha, o Status voltaria atrás).
    const aceita: Transporte = {
      gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
      hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
    };
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={aceita}>
          <TabelaDoStore />
        </StoreProvider>,
      );
    });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^Status de ${conta.title}: `) }));
    const opcao = screen.getAllByRole("option").find((o) => o.textContent?.startsWith(destino.name))!;
    fireEvent.click(opcao);
    const pergunta = screen.getByRole("alertdialog", { name: `Mudar o Status de “${conta.title}” para “${destino.name}”?` });
    expect(report).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(pergunta).getByRole("button", { name: `Mudar para “${destino.name}”` }));
    });
    expect(report).toHaveBeenCalledWith(expect.objectContaining({ ok: true }), `“${conta.title}” foi para ${destino.name}.`);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: `Status de ${conta.title}: ${destino.name}` }));
  });

  it("na lente financeira: as colunas da conta, a ordem da lente e a conta encerrada sem editar data nem prioridade", async () => {
    const contas = state.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo");
    const paga = contas.find((t) => t.statusId === CP.status.pago)!;
    // Títulos se repetem todo mês (a paga e a aberta do mesmo aluguel): esta fica com um só dela.
    paga.title = "Conta paga do teste da Tabela";
    await montar(<TabelaPlana state={state} tasks={contas} editavel report={() => {}} openTask={() => {}} financeiro={PAGAR_PROFILE} nomes={new Map()} />);
    const cabecalhos = screen.getAllByRole("columnheader").map((th) => th.textContent ?? "");
    expect(cabecalhos).toEqual(expect.arrayContaining(["Conta", "Valor", "Fornecedor", "Empresa"]));
    expect(cabecalhos).not.toContain("Categoria");
    // A paga não tem a célula que edita; a conta aberta tem.
    expect(screen.queryByRole("button", { name: new RegExp(`^Vencimento de ${paga.title}: `) })).toBeNull();
    const aberta = contas.find((t) => t.statusId === CP.status.paraPagar)!;
    expect(screen.getAllByRole("button", { name: new RegExp(`^Vencimento de ${aberta.title}: `) }).length).toBeGreaterThan(0);
    // A primeira linha nunca é uma conta paga.
    const primeira = document.querySelector("table tbody tr td")?.textContent ?? "";
    expect(contas.find((t) => t.title === primeira)?.statusId).not.toBe(CP.status.pago);
  });
});
