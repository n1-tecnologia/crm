// @vitest-environment jsdom
/**
 * Fechamento · Frente D1 (U-064, a varredura final de redação) — Configurações: a raiz e a Auditoria.
 *
 * O que se prova aqui: a contagem pela regra da casca (só 1 é singular, o zero no plural, o número com o milhar do
 * pt-BR), nenhum travessão onde a tela antes escrevia "—" para o vazio, e o nome da base do Papel ("teto
 * Administrador", nunca o código). O estado é falso (o `useData` lê um objeto daqui) e as leituras da api são ganchos
 * falsos, como em `configuracoes-sem-crm-antigo.test.tsx`.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { DataState } from "@n1/dominio/state";
import type { ActivityRecord } from "@n1/dominio/types/primitives";

const { estado, funis, contatos, crm } = vi.hoisted(() => ({
  estado: { atual: undefined as unknown },
  funis: { atual: { data: undefined } as { data: unknown; error?: unknown } },
  contatos: { atual: { data: undefined } as { data: unknown; error?: unknown } },
  crm: { atual: { data: { ok: true, itens: [] } } as { data?: unknown; error?: unknown } },
}));

vi.mock("@/dados/store", async (original) => {
  const real = await original<typeof import("@/dados/store")>();
  return {
    ...real,
    useData: <T,>(seletor: (dados: DataState) => T): T => seletor(estado.atual as DataState),
    useRun: () => () => ({ ok: true }),
    useSession: () => ({ memberId: "mem_a", userId: undefined }),
  };
});
vi.mock("next/navigation", () => ({
  usePathname: () => "/configuracoes",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/dados/crm/funis", () => ({ useFunis: () => funis.atual }));
vi.mock("@/dados/crm/contatos", () => ({ useContatos: () => contatos.atual }));
vi.mock("@/dados/crm/atividades", () => ({ useAtividadesDoCrm: () => crm.atual }));
// A terceira fonte da Auditoria (a Atividade de Tarefa, 18-18) tem teste próprio em `dados/tarefas/consultas-raras.test.tsx`:
// aqui ela não responde nada, e a prova segue sendo a da redação dos Registros.
vi.mock("@/dados/tarefas/consultas-raras", () => ({
  useAtividadeDeTarefas: () => ({ itens: undefined, erro: undefined }),
}));

import ConfiguracoesPage from "../../app/(shell)/configuracoes/page";
import AuditoriaPage from "../../app/(shell)/configuracoes/auditoria/page";
import { NOME_DA_BASE, nomeDaBase, tetoDoPapel } from "./nome-da-base";

const LOCALE = { timezone: "America/Sao_Paulo", currency: "BRL", language: "pt-BR" };

function espaco(extra: { suspensions?: unknown[]; defaultAgentId?: string; retentionDays?: number } = {}): DataState {
  const dados = {
    workspace: {
      id: "ws",
      name: "N1 Digital",
      state: "ativo",
      ownerMemberId: "mem_a",
      createdAt: "2026-09-16T12:00:00.000Z",
      locale: LOCALE,
      trashPolicy: { retentionDays: extra.retentionDays ?? 30 },
      maxSubtaskDepth: 3,
      taskReadableId: { enabled: true, prefix: "N1", next: 1 },
      dealReadableId: { enabled: true, prefix: "NEG", next: 1 },
      limits: {
        members: 25,
        spaces: 10,
        contacts: 5000,
        agents: 10,
        tasksPerList: 500,
        subtaskDepthCeiling: 5,
        executionChainDepth: 5,
        agentToAgentDepth: 3,
        operationsPerExecution: 1200,
        approvalTimeoutHoursCeiling: 168,
        widgetsPerPanel: 20,
      },
      defaultAgentId: extra.defaultAgentId ?? "agt_padrao",
      suspensions: extra.suspensions ?? [],
    },
    members: [{ id: "mem_a", displayName: "Maryane", state: "ativo" }],
    spaces: [],
    agents: [{ id: "agt_padrao", name: "Assistente padrão", lifecycle: "ativo" }],
    automations: [],
    activity: [],
  } as unknown as DataState;
  estado.atual = dados;
  return dados;
}

/** O valor de uma linha "rótulo: valor" de um painel de registro. */
function valorDa(rotulo: string): string {
  const termo = screen.getByText(rotulo, { selector: "dt, dt *" });
  const linha = termo.closest("div") as HTMLElement;
  return (linha.querySelector("dd")?.textContent ?? "").trim();
}

afterEach(() => {
  cleanup();
  funis.atual = { data: undefined };
  contatos.atual = { data: undefined };
  crm.atual = { data: { ok: true, itens: [] } };
});

describe("a raiz das Configurações (U-064)", () => {
  it("a suspensão concorda com o número de origens: 1 origem, 2 origens", () => {
    const suspensao = (origin: string, at: string) => ({ origin, reason: "Fatura em aberto", at });
    espaco({ suspensions: [suspensao("plataforma", "2026-11-01T10:00:00.000Z")] });
    const { unmount } = render(<ConfiguracoesPage />);
    expect(screen.getByText("Espaço de Trabalho suspenso por 1 origem.")).toBeTruthy();
    unmount();

    espaco({ suspensions: [suspensao("plataforma", "2026-11-01T10:00:00.000Z"), suspensao("proprietario", "2026-11-02T10:00:00.000Z")] });
    render(<ConfiguracoesPage />);
    expect(screen.getByText("Espaço de Trabalho suspenso por 2 origens.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/origem\(ns\)/);
  });

  it("enquanto a api não responde, o Funil padrão e os Contatos dizem «carregando…», nunca um travessão", () => {
    espaco();
    render(<ConfiguracoesPage />);
    expect(valorDa("Funil padrão")).toBe("carregando…");
    expect(valorDa("Contatos")).toBe("carregando…");
    expect(document.body.textContent).not.toContain("—");
  });

  it("com a leitura falhando, a linha diz que não deu para ler, em vez de um travessão que parecia vazio", () => {
    espaco();
    funis.atual = { data: undefined, error: new Error("falhou") };
    contatos.atual = { data: undefined, error: new Error("falhou") };
    render(<ConfiguracoesPage />);
    expect(valorDa("Funil padrão")).toBe("não foi possível ler agora");
    expect(valorDa("Contatos")).toBe("não foi possível ler agora");
    // E não afirma que não há Funil.
    expect(screen.queryByText("Crie seu primeiro Funil")).toBeNull();
  });

  it("o Agente padrão fora do alcance de quem olha diz «Agente não encontrado»; os limites saem com o milhar e as horas por extenso", () => {
    // Todo Espaço tem Agente padrão (B33): sem ele em `state.agents`, é quem olha que não o vê (o Convidado recebe
    // `agents: []`). A linha não pode afirmar que ele não existe. Fechamento · Frente D (portão): a frase única do id
    // que não se resolve diz quem se procurou, como no CRM.
    espaco({ defaultAgentId: "agt_que_nao_existe" });
    funis.atual = { data: { ok: true, itens: [], total: 0 } };
    contatos.atual = { data: { ok: true, itens: [], total: 1234 } };
    render(<ConfiguracoesPage />);
    expect(valorDa("Agente padrão")).toBe("Agente não encontrado");
    expect(valorDa("Contatos")).toBe("1.234 de 5.000");
    expect(valorDa("Operações por Execução")).toBe("1.200");
    expect(valorDa("Teto de prazo de aprovação")).toBe("168 horas");
    expect(document.body.textContent).not.toContain("—");
  });

  it("o Agente padrão que quem olha vê sai pelo nome", () => {
    espaco();
    render(<ConfiguracoesPage />);
    expect(valorDa("Agente padrão")).toBe("Assistente padrão");
  });

  it("Fechamento · Frente D (portão): o fuso e o idioma do Espaço vão em palavras, e o Proprietário que o estado não conhece diz «Membro não encontrado»", () => {
    const dados = espaco();
    (dados.workspace as { ownerMemberId: string }).ownerMemberId = "mem_que_nao_existe";
    render(<ConfiguracoesPage />);
    expect(valorDa("Fuso horário")).toBe("Brasília (UTC-3)");
    expect(valorDa("Idioma")).toBe("Português (Brasil)");
    expect(valorDa("Moeda")).toBe("BRL");
    expect(valorDa("Proprietário")).toBe("Membro não encontrado");
    expect(document.body.textContent).not.toContain("America/Sao_Paulo");
    expect(document.body.textContent).not.toContain("Sao_Paulo");
  });

  it("a retenção na lixeira diz que o prazo é das Tarefas, no plural da casca: 30 dias, 1 dia", () => {
    // Só `purgeExpiredTasks` elimina, e só Tarefas: o resto fica na lixeira até alguém restaurar (G5, Frente B).
    espaco();
    const { unmount } = render(<ConfiguracoesPage />);
    expect(valorDa("Retenção na lixeira")).toBe("30 dias para Tarefas");
    unmount();

    espaco({ retentionDays: 1 });
    render(<ConfiguracoesPage />);
    expect(valorDa("Retenção na lixeira")).toBe("1 dia para Tarefas");
  });
});

function registro(id: string, at: string, extra: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id,
    workspaceId: "ws",
    actor: { kind: "member", id: "mem_a" },
    action: "Algo aconteceu",
    objectType: "task",
    objectId: "obj",
    objectName: "Objeto",
    at,
    result: "ok",
    ...extra,
  };
}

function comRegistros(registros: ActivityRecord[]): void {
  const dados = espaco();
  (dados as unknown as { activity: ActivityRecord[] }).activity = registros;
}

/** O texto da coluna Mudança (antes → depois) de cada linha do corpo da tabela. */
const mudancas = (): string[] => screen.getAllByRole("row").slice(1).map((linha) => within(linha).getAllByRole("cell")[4]!.textContent ?? "");

describe("Auditoria (U-064)", () => {
  it("o cabeçalho conta com o milhar do pt-BR e o plural da casca: 1.234 registros", () => {
    comRegistros(Array.from({ length: 1234 }, (_, i) => registro(`act_${i}`, new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString())));
    render(<AuditoriaPage />);
    expect(screen.getByText("1.234 registros")).toBeTruthy();
    expect(screen.queryByText("1234 registros")).toBeNull();
  });

  it("um registro só é «1 registro», no singular", () => {
    comRegistros([registro("act_1", "2026-11-01T10:00:00.000Z")]);
    render(<AuditoriaPage />);
    expect(screen.getByText("1 registro")).toBeTruthy();
  });

  it("o lado sem valor diz «vazio», e o registro sem antes e depois deixa a célula vazia para os olhos, com a frase para o leitor de tela", () => {
    comRegistros([
      registro("act_prio", "2026-11-03T10:00:00.000Z", { action: "Prioridade alterada", before: "", after: "alta" }),
      registro("act_criada", "2026-11-02T10:00:00.000Z", { action: "Tarefa criada" }),
    ]);
    render(<AuditoriaPage />);
    const [comMudanca, semMudanca] = mudancas();
    expect(comMudanca).toBe("vazio → alta");
    expect(semMudanca).toBe("Sem antes e depois");
    const celula = within(screen.getAllByRole("row")[2]!).getAllByRole("cell")[4]!;
    expect(celula.querySelector(".sr-only")?.textContent).toBe("Sem antes e depois");
    expect(document.querySelector("table")?.textContent).not.toContain("—");
  });

  it("a alteração da descrição tem antes e depois que a Auditoria não mostra: o leitor de tela ouve isso, e não «Sem antes e depois»", () => {
    comRegistros([
      registro("act_desc", "2026-11-04T10:00:00.000Z", {
        action: "Descrição alterada",
        objectType: "task",
        before: "Texto antigo da descrição",
        after: "Texto novo da descrição",
      }),
      registro("act_criada", "2026-11-02T10:00:00.000Z", { action: "Tarefa criada" }),
    ]);
    render(<AuditoriaPage />);
    const [descricao, semMudanca] = mudancas();
    expect(descricao).toBe("O texto da descrição não aparece aqui");
    const celula = within(screen.getAllByRole("row")[1]!).getAllByRole("cell")[4]!;
    expect(celula.querySelector(".sr-only")?.textContent).toBe("O texto da descrição não aparece aqui");
    // D-10: os textos ficam no Registro, fora da tabela; a frase não diz que eles faltam.
    const tabela = document.querySelector("table")?.textContent ?? "";
    expect(tabela).not.toContain("Texto antigo da descrição");
    expect(tabela).not.toContain("Texto novo da descrição");
    // O Registro que não tem antes e depois de verdade segue com a frase dele.
    expect(semMudanca).toBe("Sem antes e depois");
  });
});

/*
 * Fechamento · Frente D (portão, U-064). O domínio grava o lado que falta com o travessão (`?? "—"` no "E-mail do
 * convite alterado", `operations/members.ts`) e o Registro de Equipe com o plural de máquina nos dois lados ("3
 * Membro(s)", `operations/equipes.ts:114`). A Auditoria mostra os dois como se leem: "vazio" e "3 Membros".
 */
describe("Auditoria · o lado do domínio (U-064, portão)", () => {
  it("o travessão gravado no lugar do valor diz «vazio», e os dois lados assim deixam a frase do leitor de tela", () => {
    comRegistros([
      registro("act_email", "2026-11-03T10:00:00.000Z", { action: "E-mail do convite alterado", objectType: "member", before: "—", after: "ana@exemplo.com" }),
      registro("act_nada", "2026-11-02T10:00:00.000Z", { action: "Canal publicador alterado", objectType: "flow", before: "—", after: " — " }),
    ]);
    render(<AuditoriaPage />);
    const [email, nada] = mudancas();
    expect(email).toBe("vazio → ana@exemplo.com");
    expect(nada).toBe("Sem antes e depois");
    expect(document.querySelector("table")?.textContent).not.toContain("—");
  });

  it("o Registro de Equipe com contagem sai no plural da casca, e o nome que o usuário deu à Equipe fica inteiro", () => {
    comRegistros([
      registro("act_entrou", "2026-11-04T10:00:00.000Z", { action: "Membro adicionado à Equipe", objectType: "team", before: "3 Membro(s)", after: "4 Membro(s), com Ana" }),
      registro("act_saiu", "2026-11-03T10:00:00.000Z", { action: "Membro retirado da Equipe", objectType: "team", before: "2 Membro(s), com Bruno", after: "1 Membro(s)" }),
      registro("act_nome", "2026-11-02T10:00:00.000Z", { action: "Equipe alterada", objectType: "team", before: "Time (A10)", after: "Time (A11)" }),
    ]);
    render(<AuditoriaPage />);
    const [entrou, saiu, nome] = mudancas();
    expect(entrou).toBe("3 Membros → 4 Membros, com Ana");
    expect(saiu).toBe("2 Membros, com Bruno → 1 Membro");
    expect(nome).toBe("Time (A10) → Time (A11)");
    expect(document.querySelector("table")?.textContent).not.toMatch(/\(s\)/);
  });

  it("fora do Registro de Equipe, o antes e depois ficam como o usuário escreveu, até com o que parece plural de máquina", () => {
    comRegistros([registro("act_titulo", "2026-11-02T10:00:00.000Z", { action: "Título alterado", objectType: "task", before: "Revisar 2 item(ns)", after: "Revisar itens" })]);
    render(<AuditoriaPage />);
    expect(mudancas()[0]).toBe("Revisar 2 item(ns) → Revisar itens");
  });
});

describe("o nome da base do Papel (U-064)", () => {
  it("diz o Papel de sistema pelo termo do glossário, com acento, e nunca o código", () => {
    expect(tetoDoPapel("administrador")).toBe("teto Administrador");
    expect(tetoDoPapel("membro")).toBe("teto Membro");
    expect(tetoDoPapel("convidado")).toBe("teto Convidado");
    expect(nomeDaBase("proprietario")).toBe("Proprietário");
    // Um código que a tabela não conhece sai como veio, sem sumir.
    expect(nomeDaBase("outro")).toBe("outro");
    expect(Object.keys(NOME_DA_BASE).sort()).toEqual(["administrador", "convidado", "membro", "proprietario"]);
  });
});
