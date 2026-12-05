// @vitest-environment jsdom
/**
 * 11-04 (TAR-05) — Notificações › "Menções a você" com as duas origens: o
 * Comentário (texto de sempre) e a descrição da Tarefa ("na descrição de").
 *
 * Molde de `pagina-do-espaco.test.tsx`: `buildSeed()`, `StoreProvider` de
 * verdade, zero rede.
 *
 * 15-14 — a seção "Conversas atribuídas a você" lê do CRM novo (`GET /conversas`): `fetch`
 * roteado e sessão falsa, sem tocar no `state.conversations` do modelo antigo.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { conversaAntigaDeTeste } from "@/testes/crm-antigo-de-teste";
import { addTaskComment, changeTaskStatus, updateTask } from "@n1/dominio/operations";
import { effectiveLifecycleOfTask, isTerminalCategory, memberSeesTask, notificacoesDoMembro, statusCategory } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import { SWRConfig } from "swr";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import NotificacoesPage from "@/app/(shell)/notificacoes/page";

const { obterSessao, parametros, substituir } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  // A aba da tela mora no endereço (U-052): o caso que abre em Vencidas põe o "?aba=" aqui.
  parametros: { atual: new URLSearchParams() },
  substituir: vi.fn(),
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: substituir, push: vi.fn() }),
  useSearchParams: () => parametros.atual,
}));

const THIAGO = "mem_thiago";
const JULIA = "mem_julia";
const TAREFA = "tsk_seed_1";

let state: DataState;

beforeEach(() => {
  state = buildSeed();
  // O seed não cria mais Conversa (15-31): a Conversa do modelo antigo atribuída ao Membro, que a página NÃO lista, é posta aqui.
  state.conversations.push(conversaAntigaDeTeste({ id: "cnv_antiga_1", atribuidaA: JULIA, title: "Conversa antiga da Júlia" }));
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  // Sem Conversa na api por padrão: a lista de Conversas só aparece nos casos que a montam.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, itens: [], total: 0 }) }) as Response),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function montar(memberId = JULIA) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
          <NotificacoesPage />
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const tarefa = () => state.tasks.find((t) => t.id === TAREFA)!;

describe("Notificações › Menções a você (11-04)", () => {
  it("mostra a menção da descrição com o título, o trecho e o link para a Tarefa", async () => {
    const r = updateTask(state, THIAGO, TAREFA, {
      description: "Pedir a @Júlia Prado a revisão",
      descriptionMentions: [{ type: "member", id: JULIA }],
    });
    expect(r.ok).toBe(true);

    await montar();

    expect(screen.getByText("Menções a você")).toBeTruthy();
    expect(screen.getByText(`Menção a você na descrição de “${tarefa().title}”`)).toBeTruthy();
    expect(screen.getByText("Pedir a @Júlia Prado a revisão")).toBeTruthy();
    const link = screen.getByText(`Menção a você na descrição de “${tarefa().title}”`).closest("a");
    expect(link?.getAttribute("href")).toBe(`/estrutura/tarefas/${TAREFA}`);
  });

  it("o aviso de Comentário continua com o texto e o link de sempre", async () => {
    const c = addTaskComment(state, THIAGO, TAREFA, { content: "Júlia, olha isto", mentions: [{ type: "member", id: JULIA }] });
    expect(c.ok).toBe(true);

    await montar();

    const texto = screen.getByText(`Thiago Nascimento mencionou você em “${tarefa().title}”`);
    expect(texto.closest("a")?.getAttribute("href")).toBe(`/estrutura/tarefas/${TAREFA}#comentario-${c.ok ? c.value.id : ""}`);
    expect(screen.queryByText(/na descrição de/)).toBeNull();
  });

  it("com a Tarefa fechada, a menção da descrição não aparece", async () => {
    const r = updateTask(state, THIAGO, TAREFA, {
      description: "Pedir a @Júlia Prado a revisão",
      descriptionMentions: [{ type: "member", id: JULIA }],
    });
    expect(r.ok).toBe(true);
    for (const item of tarefa().checklists.flatMap((c) => c.items)) item.done = true;
    expect(changeTaskStatus(state, THIAGO, TAREFA, "st_ops_conc").ok).toBe(true);

    await montar();

    expect(screen.queryByText(/na descrição de/)).toBeNull();
  });
});

describe("Notificações › WP2", () => {
  /** Tarefas abertas (fora de categoria terminal e ativas) passam a ser da Júlia, vencidas em dias diferentes. */
  function vencidasDaJulia(quantas: number): string[] {
    const abertas = state.tasks.filter(
      (t) => effectiveLifecycleOfTask(state, t.id) === "ativo" && !isTerminalCategory(statusCategory(state, t)) && memberSeesTask(state, JULIA, t.id),
    );
    expect(abertas.length).toBeGreaterThanOrEqual(quantas);
    // Do mais recente para o mais antigo no array: a tela tem de reordenar.
    return abertas.slice(0, quantas).map((t, i) => {
      t.assignees = [{ kind: "member", id: JULIA }];
      t.dueDate = { form: "civilDay", value: `2024-${String(12 - i).padStart(2, "0")}-01` };
      return t.id;
    });
  }

  it("as vencidas vêm da mais atrasada à mais recente, só as dez mais atrasadas, com o caminho para todas", async () => {
    vencidasDaJulia(12);
    await montar();
    // Segunda passada (U-052): as vencidas moram na aba delas.
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: /^Vencidas/ }));
    });

    const secao = screen.getByText("Tarefas vencidas").closest("section") ?? document.body;
    const datas = [...secao.querySelectorAll("a[href^='/estrutura/tarefas/']")].map((a) => /vence (\S+)/.exec(a.textContent ?? "")?.[1]);
    expect(datas.length).toBeGreaterThan(0);
    expect(datas.length).toBeLessThanOrEqual(10);
    // A primeira é a mais atrasada (janeiro de 2024).
    expect(datas[0]).toMatch(/01\/01\/2024|1 de jan/);
    const todas = screen.getByRole("link", { name: /^Ver as \d+ em Minhas Tarefas$/ });
    expect(todas.getAttribute("href")).toBe("/estrutura/tarefas?recorte=vencidas");
  });

  it("o cabeçalho conta em avisos, sem 'item(ns)'", async () => {
    vencidasDaJulia(2);
    await montar();
    expect(screen.getByText(/^\d+ avisos?$/)).toBeTruthy();
    expect(screen.queryByText(/item\(ns\)/)).toBeNull();
  });

  it("o comentário de uma Automação numa Tarefa que você acompanha diz quem comentou (era 'Alguém')", async () => {
    const tarefa = state.tasks.find((t) => effectiveLifecycleOfTask(state, t.id) === "ativo" && memberSeesTask(state, JULIA, t.id))!;
    const automacao = state.automations[0]!;
    tarefa.observerMemberIds = [...tarefa.observerMemberIds, JULIA];
    tarefa.comments.push({
      id: "cmt_da_automacao",
      author: { kind: "automation", id: automacao.id },
      content: "Lançado no Omie.",
      attachments: [],
      mentions: [],
      createdAt: new Date().toISOString(),
    });
    await montar();
    expect(screen.getByText(`${automacao.name} (Automação) comentou em “${tarefa.title}”`)).toBeTruthy();
    expect(screen.queryByText(/^Alguém comentou/)).toBeNull();
  });
});

describe("Notificações › Conversas atribuídas a você (15-14)", () => {
  function conversa(id: string, situacao: "aberta" | "pendente"): ConversaNaLista {
    return {
      id,
      canalId: "can_1",
      contatoId: "ctt_1",
      grupoId: null,
      titulo: `Pedido ${id}`,
      tituloEditado: false,
      situacao,
      estado: "ativo",
      naLixeiraEm: null,
      filaId: null,
      atribuido: { tipo: "membro", id: JULIA },
      adiadaAte: null,
      adiamentoMotivo: null,
      participantes: [],
      resolvidaEm: null,
      reabertaEm: null,
      reaberturas: 0,
      criadoPor: { tipo: "membro", id: JULIA },
      criadoEm: "2026-11-01T10:00:00.000Z",
      atualizadoEm: "2026-11-01T10:00:00.000Z",
      contatoNome: "Ana Souza",
      grupoNome: null,
      estrela: false,
      naoLidas: 0,
      ultimaRecebidaEm: null,
    };
  }

  it("lista a Conversa da api pelo nome do Contato e leva à Caixa de Entrada; o número da seção é o total da api", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const situacao = new URL(url).searchParams.get("situacao");
        const corpo = situacao === "aberta" ? { ok: true, itens: [conversa("cnv_nova", "aberta")], total: 5 } : { ok: true, itens: [], total: 0 };
        return { ok: true, status: 200, json: async () => corpo } as Response;
      }),
    );

    await montar();

    await vi.waitFor(() => expect(screen.getByText("Conversas atribuídas a você")).toBeTruthy());
    const nome = screen.getByText("Ana Souza");
    expect(nome.closest("a")?.getAttribute("href")).toBe("/crm/caixa-de-entrada/cnv_nova");
    expect(screen.getByText("aberta · Pedido cnv_nova")).toBeTruthy();
    expect(screen.getByText("Mostrando 1 de 5. As demais estão na Caixa de Entrada.")).toBeTruthy();
  });

  /*
   * Fechamento · Frente D5 (U-064): os totais grandes em pt-BR, no cabeçalho da tela, na régua da seção, na aba e na
   * linha do corte ("Mostrando 1 de 1.234."), e o cabeçalho que concorda ("1.237 avisos").
   */
  it("com 1.234 Conversas na api, os números vão com o ponto de milhar em toda parte", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const situacao = new URL(url).searchParams.get("situacao");
        const corpo = situacao === "aberta" ? { ok: true, itens: [conversa("cnv_muitas", "aberta")], total: 1234 } : { ok: true, itens: [], total: 0 };
        return { ok: true, status: 200, json: async () => corpo } as Response;
      }),
    );

    await montar();

    await vi.waitFor(() => expect(screen.getByText("Mostrando 1 de 1.234. As demais estão na Caixa de Entrada.")).toBeTruthy());
    const secao = screen.getByText("Conversas atribuídas a você").closest("section") as HTMLElement;
    expect(within(secao).getByText("1.234")).toBeTruthy();
    const novidades = screen.getByRole("tab", { name: /^Novidades/ });
    expect(novidades.textContent).toMatch(/^Novidades\d{1,3}(\.\d{3})+$/);
    // Terceira passada · P3-2 (U-063): o h1 mora num grupo com o selo; o número de avisos está no cabeçalho.
    expect(screen.getByRole("heading", { level: 1 }).closest("header")?.textContent).toMatch(/\d{1,3}(\.\d{3})+ avisos/);
    expect(document.body.textContent).not.toMatch(/\d{4,} avisos|Mostrando 1 de 1234/);
  });

  it("as Conversas antigas do seed atribuídas ao Membro não aparecem", async () => {
    expect(state.conversations.some((c) => c.assignee?.kind === "member" && c.assignee.id === JULIA)).toBe(true);
    await montar();
    expect(screen.queryByText("Conversas atribuídas a você")).toBeNull();
  });
});

describe("Notificações › Novidades e Vencidas em abas (segunda passada, U-052)", () => {
  /** Tarefas abertas da Júlia, vencidas em dias diferentes. */
  function vencidas(quantas: number): void {
    const abertas = state.tasks.filter(
      (t) => effectiveLifecycleOfTask(state, t.id) === "ativo" && !isTerminalCategory(statusCategory(state, t)) && memberSeesTask(state, JULIA, t.id),
    );
    abertas.slice(0, quantas).forEach((t, i) => {
      t.assignees = [{ kind: "member", id: JULIA }];
      t.dueDate = { form: "civilDay", value: `2024-${String(12 - i).padStart(2, "0")}-01` };
    });
  }

  /** O que o sino conta para o Membro, pela mesma derivação da tela (sem Conversa da api). */
  const contas = (memberId: string) => notificacoesDoMembro(state, memberId, new Date(), { itens: [], total: 0 });

  it("abre em Novidades: o comentário não some entre as vencidas, e cada aba diz quantas tem", async () => {
    vencidas(12);
    const c = addTaskComment(state, THIAGO, TAREFA, { content: "Júlia, olha isto", mentions: [{ type: "member", id: JULIA }] });
    expect(c.ok).toBe(true);
    const esperado = contas(JULIA);
    await montar();

    const novidades = screen.getByRole("tab", { name: /^Novidades/ });
    const daVencidas = screen.getByRole("tab", { name: /^Vencidas/ });
    expect(novidades.getAttribute("aria-selected")).toBe("true");
    expect(novidades.textContent).toBe(`Novidades${esperado.total - esperado.vencidas.length}`);
    expect(daVencidas.textContent).toBe(`Vencidas${esperado.vencidas.length}`);
    expect(screen.getByText("Menções a você")).toBeTruthy();
    expect(screen.queryByText("Tarefas vencidas")).toBeNull();

    await act(async () => {
      fireEvent.click(daVencidas);
    });
    expect(substituir).toHaveBeenLastCalledWith("/notificacoes?aba=vencidas", { scroll: false });
    const painel = screen.getByRole("tabpanel");
    expect(within(painel).getByText(`Você tem ${esperado.vencidas.length} Tarefas vencidas. Aqui estão as 10 mais atrasadas.`)).toBeTruthy();
    expect(within(painel).queryByText("Menções a você")).toBeNull();
  });

  it("o endereço com ?aba=vencidas já abre a aba das vencidas", async () => {
    const quantas = contas(JULIA).vencidas.length;
    expect(quantas).toBeGreaterThan(0);
    expect(quantas).toBeLessThanOrEqual(10);
    parametros.atual = new URLSearchParams("aba=vencidas");
    try {
      await montar();
      expect(screen.getByRole("tab", { name: /^Vencidas/ }).getAttribute("aria-selected")).toBe("true");
      expect(screen.getByText(`Você tem ${quantas} ${quantas === 1 ? "Tarefa vencida" : "Tarefas vencidas"}, da mais atrasada à mais recente.`)).toBeTruthy();
    } finally {
      parametros.atual = new URLSearchParams();
    }
  });

  it("sem novidade, a aba diz isso e leva às vencidas", async () => {
    // O Thiago do seed só tem a Aprovação e as vencidas: sem a Aprovação, as Novidades ficam vazias.
    state.approvals = [];
    // Terceira passada · P3-2: o seed vence as Reuniões do Thiago às 9 h UTC do dia; antes disso ele tinha UMA vencida, e
    // o caso, que pede o plural, falhava entre as 21 h e as 6 h de Brasília. Duas vencidas de propósito, a qualquer hora.
    const abertasDoThiago = state.tasks.filter(
      (t) =>
        t.parentTaskId === undefined &&
        t.assignees.some((a) => a.kind === "member" && a.id === THIAGO) &&
        effectiveLifecycleOfTask(state, t.id) === "ativo" &&
        !isTerminalCategory(statusCategory(state, t)),
    );
    for (const t of abertasDoThiago.slice(0, 2)) t.dueDate = { form: "civilDay", value: "2024-06-01" };
    const esperado = contas(THIAGO);
    expect(esperado.total - esperado.vencidas.length).toBe(0);
    expect(esperado.vencidas.length).toBeGreaterThan(1);
    await montar(THIAGO);
    expect(screen.getByText("Nenhuma novidade.")).toBeTruthy();
    expect(screen.getByText(`As ${esperado.vencidas.length} Tarefas vencidas estão na aba Vencidas.`)).toBeTruthy();
    const verAsVencidas = screen.getByRole("button", { name: "Ver as vencidas" });
    verAsVencidas.focus();
    await act(async () => {
      fireEvent.click(verAsVencidas);
    });
    const aba = screen.getByRole("tab", { name: /^Vencidas/ });
    expect(aba.getAttribute("aria-selected")).toBe("true");
    // Revisão: o botão saiu com o painel de Novidades; o foco foi à aba Vencidas, não ao <body>.
    expect(verAsVencidas.isConnected).toBe(false);
    expect(document.activeElement).toBe(aba);
  });

  // Fechamento · Frente D5 (U-064): o motivo da Aprovação em palavras, como na tela de Aprovações (era a chave crua).
  it("o motivo da Aprovação vai em palavras («motivo: o Agente não tem a permissão sozinho»), nunca a chave «permissao»", async () => {
    const pendente = contas(THIAGO).aprovacoes[0];
    expect(pendente).toBeTruthy();
    (pendente as { reason: string }).reason = "permissao";
    await montar(THIAGO);
    expect(screen.getByText(/^motivo: o Agente não tem a permissão sozinho/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/motivo permissao/);
  });

  // Fechamento · Frente D5 (U-064): com uma vencida só, a frase do vazio concorda (era "As 1 Tarefa vencida estão…").
  it("sem novidade e com uma vencida só, a frase concorda: «A Tarefa vencida está na aba Vencidas.»", async () => {
    state.approvals = [];
    const [, ...resto] = contas(THIAGO).vencidas;
    for (const t of resto) delete (t as { dueDate?: unknown }).dueDate;
    const esperado = contas(THIAGO);
    expect(esperado.vencidas).toHaveLength(1);
    expect(esperado.total).toBe(1);
    await montar(THIAGO);
    expect(screen.getByText("Nenhuma novidade.")).toBeTruthy();
    expect(screen.getByText("A Tarefa vencida está na aba Vencidas.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/As 1 Tarefa/);
    // O meta do cabeçalho é a frase EXATA: um «toContain("1 aviso")» passaria também com «1 avisos».
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
    expect(within(cabecalho).getByText("1 aviso", { exact: true })).toBeTruthy();
    expect(cabecalho.textContent).not.toMatch(/avisos/);
  });
});
