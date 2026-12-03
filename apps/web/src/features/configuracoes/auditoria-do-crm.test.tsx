// @vitest-environment jsdom
/**
 * 15-09 — a Auditoria mostra as duas fontes (D-15-09, UCR-03): o `state.activity` do
 * modelo antigo e a linha do tempo do CRM novo (`useAtividadesDoCrm`, cursor composto
 * `ate` + `ateId`), misturadas por data. O hook é falso e o estado traz de propósito
 * uma Atividade antiga; nada de rede.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { DataState } from "@n1/dominio/state";
import type { ActivityRecord } from "@n1/dominio/types/primitives";

const { estado, crm } = vi.hoisted(() => ({
  estado: { atual: undefined as unknown },
  crm: { usar: undefined as unknown as (filtro: Record<string, unknown>) => { data?: unknown; error?: unknown; isLoading?: boolean } },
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
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const chamadasDoHook: Array<Record<string, unknown>> = [];

vi.mock("@/dados/crm/atividades", () => ({
  useAtividadesDoCrm: (filtro: Record<string, unknown>) => {
    chamadasDoHook.push(filtro);
    return crm.usar(filtro);
  },
}));

// A terceira fonte da Auditoria (a Atividade de Tarefa, 18-18) tem teste próprio em `dados/tarefas/consultas-raras.test.tsx`:
// aqui ela não responde nada, e a prova segue sendo a das duas fontes antigas.
vi.mock("@/dados/tarefas/consultas-raras", () => ({
  useAtividadeDeTarefas: () => ({ itens: undefined, erro: undefined }),
}));

import AuditoriaPage from "../../app/(shell)/configuracoes/auditoria/page";

const LOCALE = { timezone: "America/Sao_Paulo", currency: "BRL", language: "pt-BR" };

function atividade(id: string, at: string, extra: Partial<ActivityRecord> = {}): ActivityRecord {
  return {
    id,
    workspaceId: "ws",
    actor: { kind: "member", id: "mem_a" },
    action: "Algo aconteceu",
    objectType: "contact",
    objectId: "obj",
    objectName: "Objeto",
    at,
    result: "ok",
    ...extra,
  };
}

function definirEstado(antigas: ActivityRecord[]): void {
  estado.atual = {
    workspace: { id: "ws", name: "N1 Digital", locale: LOCALE },
    members: [{ id: "mem_a", displayName: "Maryane", state: "ativo" }],
    agents: [],
    automations: [],
    activity: antigas,
  } as unknown as DataState;
}

const ANTIGA = atividade("act_0001", "2026-11-01T10:00:00.000Z", { action: "Contato editado", objectName: "Ana Antiga" });
const NOVA = atividade("11111111-1111-4111-8111-111111111111", "2026-11-05T10:00:00.000Z", {
  action: "Conversa movida para outro Contato",
  objectType: "conversation",
  objectId: "cv1",
  objectName: "Conversa da Bia",
  before: "Ana",
  after: "Bia",
});

/** O texto da primeira célula de ação de cada linha do corpo da tabela. */
function acoes(): string[] {
  const linhas = screen.getAllByRole("row").slice(1);
  return linhas.map((linha) => within(linha).getAllByRole("cell")[2]!.textContent ?? "");
}

beforeEach(() => {
  chamadasDoHook.length = 0;
  crm.usar = () => ({ data: { ok: true, itens: [NOVA] } });
});

afterEach(() => {
  cleanup();
});

describe("Auditoria — as duas fontes (D-15-09)", () => {
  it("(a) lista a Atividade antiga e a do CRM novo, a mais recente primeiro, e conta as duas", () => {
    definirEstado([ANTIGA]);
    render(<AuditoriaPage />);

    expect(acoes()).toEqual(["Conversa movida para outro Contato", "Contato editado"]);
    // A contagem em pt-BR, com o plural certo (U-197): "2 registros", não "2 Registro(s) de Atividade".
    expect(screen.getByText("2 registros")).toBeTruthy();
    expect(screen.getByText("Ana → Bia")).toBeTruthy();
    // A primeira consulta da fonte nova é a primeira página, sem cursor.
    expect(chamadasDoHook[0]).toEqual({ limite: 50 });
  });

  it("(b) o filtro de tipo de objeto mostra só a Conversa, e o tipo vem da fonte nova", () => {
    definirEstado([ANTIGA]);
    render(<AuditoriaPage />);

    fireEvent.click(screen.getByRole("combobox", { name: "Tipo de objeto" }));
    fireEvent.click(screen.getByRole("option", { name: "Conversa" }));

    expect(acoes()).toEqual(["Conversa movida para outro Contato"]);
  });

  it("(c) a busca e o ator valem para as duas fontes", () => {
    definirEstado([ANTIGA]);
    render(<AuditoriaPage />);

    fireEvent.change(screen.getByPlaceholderText("Buscar na ação ou no objeto"), { target: { value: "ana antiga" } });
    expect(acoes()).toEqual(["Contato editado"]);

    fireEvent.change(screen.getByPlaceholderText("Buscar na ação ou no objeto"), { target: { value: "bia" } });
    expect(acoes()).toEqual(["Conversa movida para outro Contato"]);
  });

  it("(d) página cheia da fonte nova: 'Mostrar mais' avança o cursor composto (ate + ateId) da última linha", () => {
    definirEstado([]);
    const pagina1 = Array.from({ length: 50 }, (_, i) =>
      atividade(`aaaaaaaa-0000-4000-8000-${String(i).padStart(12, "0")}`, `2026-11-05T10:00:${String(59 - i).padStart(2, "0")}.000Z`, {
        action: `Gesto ${i}`,
        objectType: "conversation",
      }),
    );
    const pagina2 = [atividade("bbbbbbbb-0000-4000-8000-000000000001", "2026-11-04T09:00:00.000Z", { action: "Gesto antigo", objectType: "conversation" })];
    crm.usar = (filtro) => ({ data: { ok: true, itens: filtro.ate === undefined ? pagina1 : pagina2 } });

    render(<AuditoriaPage />);
    expect(acoes()).toHaveLength(50);

    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais" }));

    const ultima = pagina1[49]!;
    expect(chamadasDoHook.at(-1)).toEqual({ limite: 50, ate: ultima.at, ateId: ultima.id });
    // A página nova soma à já carregada, sem repetir.
    expect(acoes()).toHaveLength(51);
    expect(acoes().at(-1)).toBe("Gesto antigo");
    // A segunda página veio curta: acabou, sem botão.
    expect(screen.queryByRole("button", { name: "Mostrar mais" })).toBeNull();
  });

  it("(e) a fonte nova falhou: a antiga continua à mostra e a tela avisa", () => {
    definirEstado([ANTIGA]);
    crm.usar = () => ({ data: undefined, error: new Error("falhou") });
    render(<AuditoriaPage />);

    expect(acoes()).toEqual(["Contato editado"]);
    expect(screen.getByText(/CRM novo não carregou/)).toBeTruthy();
  });
});

describe("Auditoria — as palavras do glossário (pente fino, U-197)", () => {
  /** O texto da coluna de mudança (antes → depois) de cada linha. */
  const mudancas = (): string[] => screen.getAllByRole("row").slice(1).map((linha) => within(linha).getAllByRole("cell")[4]!.textContent ?? "");

  it("o tipo da Solicitação de Aprovação sai no termo do glossário", () => {
    definirEstado([atividade("act_apr", "2026-11-02T10:00:00.000Z", { action: "Solicitação de Aprovação aprovada", objectType: "approvalRequest" })]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    expect(screen.getAllByText("Solicitação de Aprovação").length).toBeGreaterThan(0);
    expect(screen.queryByText("Pedido de aprovação")).toBeNull();
  });

  it("os códigos viram palavras só no Registro que os grava; um Campo de texto sai como foi escrito", () => {
    definirEstado([
      atividade("act_lixo", "2026-11-03T10:00:00.000Z", { action: "Lista enviada à lixeira", objectType: "list", before: "ativo", after: "naLixeira" }),
      atividade("act_prio", "2026-11-02T10:00:00.000Z", { action: "Prioridade alterada", objectType: "task", before: "semPrioridade", after: "alta" }),
      atividade("act_campo", "2026-11-01T10:00:00.000Z", { action: "Campo alterado", objectType: "task", before: "ok", after: "nok" }),
    ]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    expect(mudancas()).toEqual(["ativo → na lixeira", "sem prioridade → alta", "ok → nok"]);
  });

  it("o Recurso do ato de governança aparece pelo nome de agora, não pelo de um Registro antigo", () => {
    definirEstado([
      atividade("act_novo", "2026-11-04T10:00:00.000Z", { action: "Lista renomeada", objectType: "list", objectId: "lst_1", objectName: "Contas 2026" }),
      atividade("act_velho", "2026-10-01T10:00:00.000Z", { action: "Lista criada", objectType: "list", objectId: "lst_1", objectName: "Contas antigas" }),
    ]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    fireEvent.click(screen.getByRole("button", { name: "Ato de governança…" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Recurso" }));
    expect(screen.getByRole("option", { name: /Contas 2026/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Contas antigas/ })).toBeNull();
  });

  it("a ação e o detalhe saem sem o código da regra que o domínio grava no Registro, como nas fichas da IA (fusão do WP6)", () => {
    definirEstado([
      atividade("act_grupo", "2026-11-04T10:00:00.000Z", { action: "Grupo editado", objectType: "grupo", detail: "O grupo no provedor não muda (RN-GRP-04)." }),
      atividade("act_agente", "2026-11-03T10:00:00.000Z", { action: "Agente liberado (RN-AGE-20)", objectType: "agent", detail: "Sucessor escolhido (B87)." }),
    ]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    expect(screen.getByText("O grupo no provedor não muda.")).toBeTruthy();
    expect(screen.getByText("Sucessor escolhido.")).toBeTruthy();
    expect(acoes()).toEqual(["Grupo editadoO grupo no provedor não muda.", "Agente liberadoSucessor escolhido."]);
    expect(document.body.textContent ?? "").not.toMatch(/\((?:RN-[A-Z]+-\d+|B\d{1,3})\)/);
  });

  it("Terceira passada · P3-6 (U-197): o verbo cru «criar» da importação vira o particípio que concorda, e o código do tipo do Campo, palavras", () => {
    definirEstado([
      atividade("act_imp_campo", "2026-11-18T10:03:00.000Z", { action: "criar", objectType: "fieldDefinition", objectName: "Centro de custo", detail: "longText" }),
      atividade("act_imp_status", "2026-11-18T10:02:00.000Z", { action: "criar", objectType: "status", objectName: "Em cobrança" }),
      atividade("act_imp_grant", "2026-11-18T10:01:00.000Z", { action: "criar", objectType: "grant", objectName: "Financeiro" }),
      // A operação normal já grava a frase pronta: fica como está.
      atividade("act_normal", "2026-11-18T10:00:00.000Z", { action: "Definição de Campo criada", objectType: "fieldDefinition", objectName: "Sprint", detail: "Em Lista Vigentes" }),
    ]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    expect(acoes()).toEqual([
      "Definição de Campo criadaTipo: texto longo",
      "Status criado",
      "Concessão criada",
      "Definição de Campo criadaEm Lista Vigentes",
    ]);
    const corpo = document.body.textContent ?? "";
    expect(corpo).not.toMatch(/\bcriar\b/);
    expect(corpo).not.toContain("longText");
    expect(corpo).not.toMatch(/\bgrant\b/);
  });

  it("Terceira passada · P3-6 (U-197): rascunho e pausado são estados do ciclo de vida; «ok → nok» de um Campo continua como foi escrito", () => {
    definirEstado([
      atividade("act_lixo_aut", "2026-11-04T10:00:00.000Z", { action: "Automação enviada à lixeira", objectType: "automation", before: "rascunho", after: "naLixeira" }),
      atividade("act_volta_aut", "2026-11-03T10:00:00.000Z", { action: "Automação restaurada", objectType: "automation", before: "naLixeira", after: "pausado" }),
      atividade("act_campo", "2026-11-01T10:00:00.000Z", { action: "Campo alterado", objectType: "task", before: "ok", after: "nok" }),
    ]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    expect(mudancas()).toEqual(["rascunho → na lixeira", "na lixeira → pausado", "ok → nok"]);
    expect(document.body.textContent ?? "").not.toContain("naLixeira");
  });

  it("Terceira passada · P3-6 (U-197): a busca acha o texto que a tela mostra, inclusive o «criada» que veio do verbo cru", () => {
    definirEstado([
      atividade("act_imp_campo", "2026-11-18T10:03:00.000Z", { action: "criar", objectType: "fieldDefinition", objectName: "Centro de custo", detail: "longText" }),
      atividade("act_outra", "2026-11-18T10:00:00.000Z", { action: "Tarefa editada", objectType: "task", objectName: "Fechar o mês" }),
    ]);
    crm.usar = () => ({ data: { ok: true, itens: [] } });
    render(<AuditoriaPage />);
    fireEvent.change(screen.getByPlaceholderText("Buscar na ação ou no objeto"), { target: { value: "campo criada" } });
    expect(acoes()).toEqual(["Definição de Campo criadaTipo: texto longo"]);
  });
});
