// @vitest-environment jsdom
/**
 * 12.4.4 — o painel "Acessos" de um contêiner, montado com o seed real, o
 * `StoreProvider` de verdade e o transporte em memória. O caminho do "Pronto
 * quando" da tarefa, pela tela: dar a uma Equipe acesso a uma Lista privada faz
 * os Membros dela alcançarem a Lista; revogar tira o alcance. E quem não
 * administra a Lista vê os controles desligados.
 */

import { useEffect, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { containerAdminRefusal, containerPath, memberReachesContainer } from "@n1/dominio/derive";
import { updateContainer } from "@n1/dominio/operations";
import { addMemberToTeam, createTeam } from "@n1/dominio/operations/equipes";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useData, useRun } from "@/dados/store";
import { transporteEmMemoria } from "@/dados/transporte";
import { AcessosDoConteinerDialog } from "./acessos-do-conteiner-dialog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => cleanup());

/** Uma Lista privada sem concessão no caminho, menos o `administrar` do Proprietário, e a Equipe Suporte com Júlia e Marcos. */
function cenario() {
  const estado = buildSeed();
  const dono = estado.workspace.ownerMemberId;
  const lista = estado.lists.find((l) => l.lifecycle === "ativo")!;
  lista.isPrivate = true;
  const nos = new Set(containerPath(estado, "list", lista.id).map((n) => n.id));
  estado.grants = estado.grants.filter((g) => !nos.has(g.resourceId));
  estado.grants.push({
    id: "grn_adm_dono_teste",
    workspaceId: estado.workspace.id,
    subjectKind: "member",
    subjectId: dono,
    action: "administrar",
    resourceType: "list",
    resourceId: lista.id,
    scope: "subarvore",
    origin: "concessaoDireta",
    grantedBy: dono,
    grantedAt: new Date().toISOString(),
  });
  const equipe = createTeam(estado, dono, { nome: "Suporte" });
  if (!equipe.ok) throw new Error(equipe.error);
  addMemberToTeam(estado, dono, equipe.value.id, "mem_julia");
  addMemberToTeam(estado, dono, equipe.value.id, "mem_marcos");
  return { estado, lista };
}

let atual: DataState | undefined;
const aoVer = (data: DataState) => {
  atual = data;
};
/** Entrega o estado do store a cada render, para o teste ler o alcance depois de cada clique. */
function Espiao({ aoMudar }: { readonly aoMudar: (data: DataState) => void }) {
  const data = useData((d) => d);
  useEffect(() => aoMudar(data));
  return null;
}

function montar(estado: DataState, listaId: string, memberId: string, extra: ReactNode = null) {
  return render(
    <StoreProvider sessao={{ memberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporteEmMemoria()}>
      <Espiao aoMudar={aoVer} />
      {extra}
      <AcessosDoConteinerDialog open type="list" id={listaId} onClose={() => {}} />
    </StoreProvider>,
  );
}

type Rodar = ReturnType<typeof useRun>;
let rodar: Rodar | undefined;
const aoRodar = (run: Rodar) => {
  rodar = run;
};
/** Entrega o `run` do store: um gesto de fora do diálogo (a aba Identidade) roda no mesmo store que ele lê. */
function Executor({ aoMontar }: { readonly aoMontar: (run: Rodar) => void }) {
  const run = useRun();
  useEffect(() => aoMontar(run));
  return null;
}

/**
 * Um caminho sem nada privado e sem acesso dado em nenhum nó: quem vê, vê pelo Papel (o Convidado não vê). A Lista é
 * a mesma do `cenario()`, sem o privado.
 */
function cenarioAberto() {
  const estado = buildSeed();
  const lista = estado.lists.find((l) => l.lifecycle === "ativo")!;
  const nos = containerPath(estado, "list", lista.id);
  for (const no of nos) {
    const registro = no.type === "space" ? estado.spaces.find((s) => s.id === no.id) : no.type === "folder" ? estado.folders.find((f) => f.id === no.id) : estado.lists.find((l) => l.id === no.id);
    if (registro) registro.isPrivate = false;
  }
  const ids = new Set(nos.map((n) => n.id));
  estado.grants = estado.grants.filter((g) => !ids.has(g.resourceId));
  return { estado, lista };
}

describe("AcessosDoConteinerDialog", () => {
  it("conceder ver à Equipe abre a Lista privada para os Membros dela; revogar fecha", async () => {
    const { estado, lista } = cenario();
    montar(estado, lista.id, estado.workspace.ownerMemberId);
    expect(memberReachesContainer(atual!, "mem_julia", "list", lista.id)).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Equipe" }));
    fireEvent.click(screen.getAllByRole("combobox")[0]!);
    fireEvent.click(screen.getByRole("option", { name: "Suporte" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conceder" }));
    });

    expect(memberReachesContainer(atual!, "mem_julia", "list", lista.id)).toBe(true);
    expect(memberReachesContainer(atual!, "mem_marcos", "list", lista.id)).toBe(true);
    expect(screen.getByText("Equipe Suporte")).toBeTruthy();

    // Segunda passada (U-213): o Revogar mora no ⋯ da linha, em vermelho, e confirma antes.
    expect(screen.queryByRole("button", { name: "Revogar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ações do acesso de Equipe Suporte" }));
    const item = screen.getByRole("menuitem", { name: "Revogar acesso…" });
    expect(item.getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(item);
    const confirmacao = screen.getByRole("alertdialog", { name: "Revogar o acesso de Equipe Suporte?" });
    expect(memberReachesContainer(atual!, "mem_julia", "list", lista.id)).toBe(true);
    await act(async () => {
      fireEvent.click(within(confirmacao).getByRole("button", { name: "Revogar" }));
    });
    expect(memberReachesContainer(atual!, "mem_julia", "list", lista.id)).toBe(false);
    expect(memberReachesContainer(atual!, "mem_marcos", "list", lista.id)).toBe(false);
  });

  it("cancelar a confirmação não revoga nada", () => {
    const { estado, lista } = cenario();
    montar(estado, lista.id, estado.workspace.ownerMemberId);
    const dono = estado.members.find((m) => m.id === estado.workspace.ownerMemberId)!.displayName;
    fireEvent.click(screen.getByRole("button", { name: `Ações do acesso de ${dono}` }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Revogar acesso…" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(atual!.grants.some((g) => g.id === "grn_adm_dono_teste")).toBe(true);
  });

  it("quem não administra a Lista vê Conceder e Revogar desligados", () => {
    const { estado, lista } = cenario();
    montar(estado, lista.id, "mem_julia");
    const conceder = screen.getByRole("button", { name: "Conceder" });
    expect(conceder.hasAttribute("disabled") || conceder.getAttribute("aria-disabled") === "true").toBe(true);
    const dono = estado.members.find((m) => m.id === estado.workspace.ownerMemberId)!.displayName;
    fireEvent.click(screen.getByRole("button", { name: `Ações do acesso de ${dono}` }));
    expect(screen.getByRole("menuitem", { name: /^Revogar acesso…/ }).getAttribute("aria-disabled")).toBe("true");
  });

  /** O nome do Papel do Proprietário, a pessoa da sessão destes casos ("Proprietário do Espaço de Trabalho" no seed). */
  const papelDaSessao = (estado: DataState): string => {
    const dono = estado.members.find((m) => m.id === estado.workspace.ownerMemberId)!;
    return estado.roles.find((r) => r.id === dono.roleId)!.name;
  };

  /** As opções da lista de Membros do "Dar acesso", abertas, como o leitor de tela as lê (o nome e o detalhe). */
  const opcoesDeMembro = (): string[] => {
    fireEvent.click(screen.getAllByRole("combobox")[0]!);
    const textos = within(screen.getByRole("listbox")).getAllByRole("option").map((opcao) => opcao.textContent ?? "");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    return textos;
  };

  it("Terceira passada · P3-6 (U-031): no privado, ninguém sem acesso direto «já vê», nem o Administrador; quem passa a ver ganha «já vê» e vai para o fim", async () => {
    const { estado, lista } = cenario();
    montar(estado, lista.id, estado.workspace.ownerMemberId);
    const nomeDe = (id: string) => estado.members.find((m) => m.id === id)!.displayName;

    const antes = opcoesDeMembro();
    // Revisão do P3-6: a pessoa da sessão já vê (o acesso direto do teste) e fica, no fim, com "você · já vê".
    expect(antes.at(-1)?.startsWith(nomeDe(estado.workspace.ownerMemberId))).toBe(true);
    expect(antes.at(-1)).toContain(`${papelDaSessao(estado)} · você · já vê`);
    // O Administrador não vê o privado sem acesso direto: aparece, e sem "já vê".
    const rafael = antes.find((texto) => texto.startsWith(nomeDe("mem_rafael")));
    expect(rafael).toContain("Administrador");
    expect(rafael).not.toContain("já vê");
    // Só quem tem o acesso direto já vê: a pessoa da sessão.
    expect(antes.filter((texto) => texto.includes("já vê"))).toHaveLength(1);
    expect(antes.filter((texto) => texto.includes("você"))).toHaveLength(1);

    // Júlia ganha acesso direto: passa a ver, e a opção dela diz isso e vai para o fim.
    fireEvent.click(screen.getAllByRole("combobox")[0]!);
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option", { name: /^Júlia Prado/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conceder" }));
    });
    expect(memberReachesContainer(atual!, "mem_julia", "list", lista.id)).toBe(true);
    const depois = opcoesDeMembro();
    expect(depois.at(-1)).toMatch(/^Júlia Prado/);
    expect(depois.at(-1)).toContain("Vendas · já vê");
    // Ninguém some: todo Membro que não foi removido, a pessoa da sessão inclusive.
    expect(depois).toHaveLength(antes.length);
    expect(depois).toHaveLength(estado.members.filter((m) => m.state !== "removido").length);
  });

  it("Terceira passada · P3-6 (U-031): fora do privado, quem vê pelo Papel diz «já vê» e fica depois de quem não vê", () => {
    const { estado, lista } = cenarioAberto();
    montar(estado, lista.id, estado.workspace.ownerMemberId);

    const opcoes = opcoesDeMembro();
    const veem = opcoes.map((texto) => texto.includes("já vê"));
    // Todos os que não veem vêm antes de todos os que veem.
    expect(veem.indexOf(true)).toBeGreaterThan(0);
    expect(veem.slice(veem.indexOf(true)).every(Boolean)).toBe(true);
    expect(opcoes.find((texto) => texto.startsWith("Rafael Nunes"))).toContain("Administrador · já vê");
    expect(opcoes.find((texto) => texto.startsWith("Beatriz Sales"))).not.toContain("já vê");
    // Revisão do P3-6: o Proprietário (a sessão) vê pelo Papel e fica na lista, entre os que veem, com "você · já vê".
    expect(opcoes.find((texto) => texto.startsWith("Thiago Nascimento"))).toContain(`${papelDaSessao(estado)} · você · já vê`);
    expect(opcoes).toHaveLength(estado.members.filter((m) => m.state !== "removido").length);
  });

  it("Terceira passada · P3-6 (revisão do U-031): a sessão se dá «Ver» aqui, torna a Lista privada e continua nela", async () => {
    const { estado, lista } = cenarioAberto();
    const dono = estado.workspace.ownerMemberId;
    // Sem o acesso direto, fechar a Lista tira o Proprietário dela: o privado corta o Papel, e fechar não dá nada a
    // quem fecha. É por isso que ele precisa se achar na escolha do Membro.
    const semAcesso = structuredClone(estado);
    expect(updateContainer(semAcesso, dono, "list", lista.id, { isPrivate: true }).ok).toBe(true);
    expect(memberReachesContainer(semAcesso, dono, "list", lista.id)).toBe(false);
    expect(containerAdminRefusal(semAcesso, dono, "list", lista.id)).toMatch(/^Você não alcança este contêiner/);

    montar(estado, lista.id, dono, <Executor aoMontar={aoRodar} />);
    fireEvent.click(screen.getAllByRole("combobox")[0]!);
    const eu = within(screen.getByRole("listbox")).getByRole("option", { name: /^Thiago Nascimento/ });
    expect(eu.textContent).toContain("você · já vê");
    fireEvent.click(eu);
    // "Pode" já vem em "Ver".
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conceder" }));
    });
    expect(atual!.grants.some((g) => g.subjectKind === "member" && g.subjectId === dono && g.action === "ver" && g.resourceId === lista.id)).toBe(true);

    // A Lista vira privada pela mesma operação da aba Identidade das Configurações.
    await act(async () => {
      expect(rodar!((data, me) => updateContainer(data, me, "list", lista.id, { isPrivate: true })).ok).toBe(true);
    });
    expect(atual!.lists.find((l) => l.id === lista.id)?.isPrivate).toBe(true);
    expect(memberReachesContainer(atual!, dono, "list", lista.id)).toBe(true);
    expect(containerAdminRefusal(atual!, dono, "list", lista.id)).toBeUndefined();
    // E o diálogo diz isso: no privado, só ele vê, pelo acesso direto.
    const quemVe = screen.getByRole("list", { name: "Quem vê esta Lista" });
    expect(within(quemVe).getAllByRole("listitem")).toHaveLength(1);
    expect(within(quemVe).getByText("Thiago Nascimento")).toBeTruthy();
    expect(within(quemVe).getByText("acesso direto")).toBeTruthy();
  });

  it("U-213: o Agente cujo nome já começa por «Agente» não ganha o prefixo de novo", () => {
    const { estado, lista } = cenario();
    const agente = estado.agents[0]!;
    agente.name = "Agente de lançamento";
    estado.grants.push({
      id: "grn_agente_teste",
      workspaceId: estado.workspace.id,
      subjectKind: "agent",
      subjectId: agente.id,
      action: "ver",
      resourceType: "list",
      resourceId: lista.id,
      scope: "subarvore",
      origin: "concessaoDireta",
      grantedBy: estado.workspace.ownerMemberId,
      grantedAt: new Date().toISOString(),
    });
    montar(estado, lista.id, estado.workspace.ownerMemberId);
    expect(screen.getByText("Agente de lançamento")).toBeTruthy();
    expect(screen.queryByText("Agente Agente de lançamento")).toBeNull();
  });
});
