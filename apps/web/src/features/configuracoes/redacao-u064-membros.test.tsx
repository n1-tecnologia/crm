// @vitest-environment jsdom
/**
 * Fechamento · Frente D1 (U-064, a varredura final de redação) — Membros, a ficha do Membro, Equipes e Papéis, com a
 * loja de verdade sobre o seed (`buildSeed()`), como em `configuracoes-pente-fino.test.tsx`.
 *
 * Prova a contagem pela regra da casca (o zero no plural, o 1 no singular, o milhar do pt-BR), o verbo que concorda com
 * ela ("passa", "passam"), a célula vazia sem travessão (nada à vista, a frase só para o leitor de tela), a linha vazia
 * da ficha que some e o nome da base do Papel pelo termo do glossário ("teto Membro", nunca "teto membro").
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Grant } from "@n1/dominio/types";
import type { ActivityRecord } from "@n1/dominio/types/primitives";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";

const { parametros } = vi.hoisted(() => ({ parametros: { atual: new URLSearchParams() } }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/configuracoes/membros",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => parametros.atual,
}));
// O CRM contado e vazio: a prévia da sucessão não depende da api neste arquivo.
vi.mock("@/dados/crm/sucessao", () => ({
  useSucessaoNoCrm: (membroId: string | undefined) =>
    membroId === undefined ? { data: undefined, error: undefined } : { data: { contatos: 0, empresas: 0, negocios: 0, conversasPassadas: 0 }, error: undefined },
  invalidarCrmDaSucessao: vi.fn(async () => undefined),
}));
// `AcessoDoMembro` importa a Server Action do convite (que importa `server-only`); estes testes não a exercitam.
vi.mock("@/features/convite/acoes", () => ({
  aceitarOConvite: vi.fn(),
  reenviarOConvite: vi.fn(async () => ({ ok: true as const })),
}));

import MembrosPage from "@/app/(shell)/configuracoes/membros/page";
import MembroPage from "@/app/(shell)/configuracoes/membros/[membro]/page";
import EquipesPage from "@/app/(shell)/configuracoes/equipes/page";
import PapeisPage from "@/app/(shell)/configuracoes/papeis/page";

let state: DataState;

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
  parametros.atual = new URLSearchParams();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function comLoja(filho: React.ReactNode) {
  const transporte: Transporte = {
    gravar: vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return render(
    <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      {filho}
    </StoreProvider>,
  );
}

/** `use(params)` devolve na hora uma Promise marcada como cumprida, sem Suspense. */
function paramsDe(membro: string): Promise<{ membro: string }> {
  const valor = { membro };
  return Object.assign(Promise.resolve(valor), { status: "fulfilled" as const, value: valor });
}

/** Um Membro que ainda não aceitou o convite: sem `joinedAt`, sem login e, de propósito, sem o e-mail do convite. */
function membroPendente(): string {
  const base = state.members.find((m) => m.id === "mem_walter")!;
  const novo: Record<string, unknown> = { ...base, id: "mem_pendente_u064", displayName: "Pessoa Convidada", state: "pendente" };
  delete novo.joinedAt;
  delete novo.userId;
  delete novo.invitedIdentity;
  state.members.push(novo as unknown as DataState["members"][number]);
  return "mem_pendente_u064";
}

/** Uma Solicitação de Aprovação em aberto para o Membro decidir (só o que a prévia da sucessão conta). */
function aprovacaoPara(membroId: string, id: string): void {
  state.approvals.push({ id, approverMemberId: membroId } as unknown as DataState["approvals"][number]);
}

describe("Membros: a prévia da remoção concorda com o número (U-064)", () => {
  it("1 Solicitação de Aprovação passa; 0 Concessões passam (o zero no plural), sem o «(ões)» de máquina", () => {
    aprovacaoPara("mem_walter", "apr_u064_1");
    parametros.atual = new URLSearchParams("remover-membro=mem_walter");
    comLoja(<MembrosPage />);
    const dialogo = screen.getByRole("alertdialog");
    expect(within(dialogo).getByText("1 Solicitação de Aprovação passa ao Sucessor.")).toBeTruthy();
    expect(within(dialogo).getByText("0 Concessões sobre Espaços, Pastas ou Listas privadas passam ao Sucessor.")).toBeTruthy();
    expect(dialogo.textContent).not.toMatch(/\((s|ões)\)/);
  });

  it("2 Solicitações de Aprovação passam ao Sucessor, no plural do substantivo e do verbo", () => {
    aprovacaoPara("mem_walter", "apr_u064_1");
    aprovacaoPara("mem_walter", "apr_u064_2");
    parametros.atual = new URLSearchParams("remover-membro=mem_walter");
    comLoja(<MembrosPage />);
    expect(within(screen.getByRole("alertdialog")).getByText("2 Solicitações de Aprovação passam ao Sucessor.")).toBeTruthy();
  });

  it("o Membro pendente: a coluna Entrou fica vazia para os olhos, e o leitor de tela ouve «Ainda não entrou»", () => {
    membroPendente();
    comLoja(<MembrosPage />);
    const linha = screen.getByRole("link", { name: "Pessoa Convidada" }).closest("tr") as HTMLElement;
    const entrou = within(linha).getAllByRole("cell")[4]!;
    expect(entrou.textContent).toBe("Ainda não entrou");
    expect(entrou.querySelector(".sr-only")?.textContent).toBe("Ainda não entrou");
    expect(document.querySelector("table")?.textContent).not.toContain("—");
  });

  it("o Papel do convite diz a base pelo termo do glossário: «Vendas (teto Membro)», nunca o código", () => {
    comLoja(<MembrosPage />);
    fireEvent.click(screen.getByRole("button", { name: "Convidar Membro" }));
    fireEvent.click(screen.getByRole("combobox", { name: /^Papel/ }));
    expect(screen.getByRole("option", { name: "Vendas (teto Membro)" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Agente de atendimento (teto Convidado)" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /teto (membro|convidado|administrador)/ })).toBeNull();
  });
});

describe("a ficha do Membro (U-064)", () => {
  it("o pendente não tem a linha «Entrou em», e o e-mail do convite que falta diz «não informado»", () => {
    const pendente = membroPendente();
    comLoja(<MembroPage params={paramsDe(pendente)} />);
    expect(screen.queryByText("Entrou em")).toBeNull();
    const convite = screen.getByText("Identidade do convite").closest("div") as HTMLElement;
    expect(convite.textContent).toContain("não informado");
    expect(document.body.textContent).not.toContain("—");
    expect(screen.getByRole("heading", { name: /Memória do Usuário/ })).toBeTruthy();
  });

  it("o cabeçalho conta os Registros de Atividade com o milhar: 1.234 Registros de Atividade", () => {
    const quem = "mem_walter";
    state.activity = Array.from(
      { length: 1234 },
      (_, i): ActivityRecord => ({
        id: `act_u064_${i}`,
        workspaceId: state.workspace.id,
        actor: { kind: "member", id: quem },
        action: "Tarefa editada",
        objectType: "task",
        objectId: "tsk",
        objectName: "Tarefa",
        at: new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString(),
        result: "ok",
      }),
    );
    comLoja(<MembroPage params={paramsDe(quem)} />);
    expect(screen.getByText("1.234 Registros de Atividade")).toBeTruthy();
    expect(screen.getByText(/Mostrando 15 de 1\.234\./)).toBeTruthy();
  });

  it("a ação do Registro sai sem o código da regra que o domínio grava nela", () => {
    const quem = "mem_walter";
    state.activity = [
      {
        id: "act_u064_codigo",
        workspaceId: state.workspace.id,
        actor: { kind: "member", id: quem },
        action: "Agente liberado (RN-AGE-20)",
        objectType: "agent",
        objectId: "agt",
        objectName: "Assistente",
        at: "2026-11-20T10:00:00.000Z",
        result: "ok",
      },
    ];
    comLoja(<MembroPage params={paramsDe(quem)} />);
    expect(screen.getByText(/^Agente liberado · Assistente$/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/RN-AGE-20/);
  });

  it("Terceira passada · P3-6 (r2-fin-1-01): a linha da Atividade recente que corta leva o texto inteiro no title; a que cabe, não", () => {
    const quem = "mem_walter";
    const nome = "Conciliação bancária de novembro de 2026 da conta corrente principal da Tria Company, com os extratos de Marcos Paulo";
    state.activity = [
      {
        id: "act_p36_longa",
        workspaceId: state.workspace.id,
        actor: { kind: "member", id: quem },
        action: "Status alterado (RN-TAR-03)",
        objectType: "task",
        objectId: "tsk",
        objectName: nome,
        at: "2026-11-20T10:00:00.000Z",
        result: "ok",
      },
    ];
    // Sem corte (o jsdom não mede: tudo em 0), a linha é a peça do sistema, sem title.
    comLoja(<MembroPage params={paramsDe(quem)} />);
    const semCorte = screen.getByText(`Status alterado · ${nome}`);
    expect(semCorte.classList.contains("texto-truncado")).toBe(true);
    expect(semCorte.hasAttribute("title")).toBe(false);
    cleanup();

    // Cortando (o texto pede mais largura que a trilha dá), o title traz a ação e o nome inteiros, numa string só.
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => 900 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 240 });
    try {
      comLoja(<MembroPage params={paramsDe(quem)} />);
      const linha = screen.getByText(`Status alterado · ${nome}`);
      expect(linha.classList.contains("texto-truncado")).toBe(true);
      expect(linha.getAttribute("title")).toBe(`Status alterado · ${nome}`);
    } finally {
      delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;
      delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    }
  });

  it("Terceira passada · P3-6 (junto do r2-fin-1-01): as Equipes e as Filas elegíveis da coluna estreita também levam o nome inteiro no title quando cortam", () => {
    const quem = "mem_walter";
    const equipe = "Equipe de conciliação bancária e fechamento mensal das contas da Tria Company";
    const fila = "Fila de atendimento do Financeiro para dúvidas de pagamento de fornecedores";
    expect(state.teams.length).toBeGreaterThan(0);
    expect(state.queues.length).toBeGreaterThan(0);
    state.teams[0] = { ...state.teams[0]!, name: equipe, memberIds: [...state.teams[0]!.memberIds, quem] };
    state.queues[0] = { ...state.queues[0]!, name: fila, eligibleMemberIds: [...state.queues[0]!.eligibleMemberIds, quem] };
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => 900 });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 240 });
    try {
      comLoja(<MembroPage params={paramsDe(quem)} />);
      for (const nome of [equipe, fila]) {
        const linha = screen.getByText(nome);
        expect(linha.classList.contains("texto-truncado"), nome).toBe(true);
        expect(linha.getAttribute("title"), nome).toBe(nome);
      }
    } finally {
      delete (HTMLElement.prototype as { scrollWidth?: number }).scrollWidth;
      delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    }
  });

  it("Fechamento · Frente D (portão): «Convidado por» com um id que o estado não conhece fica e diz «Membro não encontrado»", () => {
    const quem = "mem_walter";
    state.members = state.members.map((m) => (m.id === quem ? { ...m, invitedBy: "mem_que_nao_existe" } : m));
    comLoja(<MembroPage params={paramsDe(quem)} />);
    expect(screen.getByText("Convidado por", { selector: "dt" }).nextElementSibling?.textContent).toBe("Membro não encontrado");
  });
});

describe("Equipes e Papéis (U-064)", () => {
  const concessao = (id: string, equipe: string): Grant =>
    ({
      id,
      workspaceId: state.workspace.id,
      subjectKind: "team",
      subjectId: equipe,
      action: "ver",
      resourceType: "space",
      resourceId: state.spaces[0]!.id,
      scope: "subarvore",
      origin: "concessaoDireta",
      grantedBy: state.workspace.ownerMemberId,
      grantedAt: "2026-11-20T10:00:00.000Z",
    }) as Grant;

  it("cada Equipe conta as Concessões diretas: 1 no singular, 2 no plural; o cabeçalho, as Equipes", () => {
    state.grants.push(concessao("grt_u064_1", "team_com"), concessao("grt_u064_2", "team_sdr"), concessao("grt_u064_3", "team_sdr"));
    comLoja(<EquipesPage />);
    expect(screen.getByText(`${state.teams.length} Equipes`)).toBeTruthy();
    const painelDa = (nome: string) => screen.getByRole("button", { name: `Ações da Equipe ${nome}` }).closest("li") as HTMLElement;
    expect(within(painelDa("Comercial")).getByText("1 Concessão direta de acesso.")).toBeTruthy();
    expect(within(painelDa("SDR")).getByText("2 Concessões diretas de acesso.")).toBeTruthy();
  });

  it("Papéis: o cabeçalho concorda, os titulares contam pela casca e o teto diz o Papel de sistema pelo nome", () => {
    // O seed: quatro Papéis de sistema e dois personalizados (Vendas, com base Membro; Agente de atendimento, Convidado).
    expect(state.roles.filter((r) => r.system)).toHaveLength(4);
    expect(state.roles.filter((r) => !r.system)).toHaveLength(2);
    comLoja(<PapeisPage />);
    expect(screen.getByText("4 de sistema · 2 personalizados")).toBeTruthy();
    expect(screen.getByText("teto Membro")).toBeTruthy();
    expect(screen.getByText("teto Convidado")).toBeTruthy();
    expect(screen.getAllByText(/^\d+ Membros? com este Papel$/).length).toBe(state.roles.length);
    // Um titular só no Papel de Proprietário (o singular), e ninguém no de Agente de atendimento (o zero no plural).
    expect(screen.getAllByText("1 Membro com este Papel").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0 Membros com este Papel").length).toBeGreaterThan(0);
  });
});
