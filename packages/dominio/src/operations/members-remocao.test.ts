/**
 * 09-21 — quem pode remover um Membro. `removeMember` não olhava quem chama
 * (LACUNA do 09-09): qualquer Membro, Convidado incluído, removia outro e
 * escolhia o Sucessor que herda os registros dele. Agora só um Administrador ou
 * o Proprietário ATIVO remove — a mesma recusa de `inviteMember`,
 * `alterarPapelDoMembro`, `deleteRole` e `grantGovernanceAccess` (Papel base
 * `administrador` ou `proprietario`), mais o estado `ativo` de quem chama —, e
 * o Proprietário continua sem poder ser removido.
 *
 * Seed: mem_thiago é o Proprietário, mem_rafael é Administrador, mem_julia e
 * mem_marcos têm o Papel `role_vendas` (base membro), mem_beatriz é Convidada.
 * O alvo é sempre mem_marcos, que tem registros para passar ao Sucessor.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { buildSeed } from "../seed";
import type { DataState } from "../state";
import { conversaDeTeste } from "../testes/crm-de-teste";
import { alterarPapelDoMembro, previewSuccession, removeMember } from "./members";

const PROPRIETARIO = "mem_thiago";
const ADMINISTRADOR = "mem_rafael";
const COMUM = "mem_julia";
const CONVIDADO = "mem_beatriz";
const ALVO = "mem_marcos";
const SUCESSOR = "mem_rafael";

let state: DataState;
beforeEach(() => {
  state = buildSeed();
});

const membro = (id: string) => {
  const m = state.members.find((x) => x.id === id);
  if (!m) throw new Error(`o seed precisa do Membro ${id}`);
  return m;
};

/** A operação recusada não grava nada: nem o Membro, nem os registros que passariam ao Sucessor, nem Atividade. */
function recusaSemGravar(quem: string, alvo = ALVO, sucessor = SUCESSOR): string {
  const antes = structuredClone(state);
  const r = removeMember(state, quem, alvo, sucessor);
  expect(r.ok, `${quem} removendo ${alvo}`).toBe(false);
  if (r.ok) throw new Error("deveria recusar");
  expect(state).toEqual(antes);
  return r.error;
}

describe("removeMember — quem chama (09-21)", () => {
  it("o Convidado não remove outro Membro, nem escolhendo a si mesmo ou outro como Sucessor", () => {
    expect(recusaSemGravar(CONVIDADO)).toContain("Só um Administrador ou o Proprietário");
    expect(recusaSemGravar(CONVIDADO, ALVO, COMUM)).toContain("Só um Administrador ou o Proprietário");
    expect(membro(ALVO).state).toBe("ativo");
  });

  it("o Membro comum não remove outro Membro", () => {
    expect(recusaSemGravar(COMUM)).toContain("Só um Administrador ou o Proprietário");
    expect(recusaSemGravar(COMUM, ALVO, COMUM)).toContain("Só um Administrador ou o Proprietário");
    expect(membro(ALVO).state).toBe("ativo");
  });

  it("o Membro suspenso não remove — nem o comum, nem o Administrador suspenso", () => {
    membro(COMUM).state = "suspenso";
    expect(recusaSemGravar(COMUM)).toContain("Só um Administrador ou o Proprietário");
    membro(ADMINISTRADOR).state = "suspenso";
    expect(recusaSemGravar(ADMINISTRADOR, ALVO, PROPRIETARIO)).toContain("ativo");
    membro(PROPRIETARIO).state = "suspenso";
    expect(recusaSemGravar(PROPRIETARIO, ALVO, COMUM)).toContain("ativo");
    expect(membro(ALVO).state).toBe("ativo");
  });

  it("quem chama precisa existir no Espaço de Trabalho", () => {
    expect(recusaSemGravar("mem_que_nao_existe")).toContain("Só um Administrador ou o Proprietário");
    expect(membro(ALVO).state).toBe("ativo");
  });

  it("o Administrador remove, e os registros do removido passam ao Sucessor", () => {
    const ownedBefore = state.automations.filter((a) => a.ownerMemberId === ALVO).length;
    expect(ownedBefore).toBeGreaterThan(0);
    const r = removeMember(state, ADMINISTRADOR, ALVO, PROPRIETARIO);
    expect(r.ok).toBe(true);
    expect(membro(ALVO).state).toBe("removido");
    expect(membro(ALVO).successorId).toBe(PROPRIETARIO);
    expect(state.automations.filter((a) => a.ownerMemberId === ALVO)).toHaveLength(0);
    expect(state.automations.filter((a) => a.ownerMemberId === PROPRIETARIO).length).toBeGreaterThanOrEqual(ownedBefore);
    // A autoria da Atividade é de quem agiu.
    expect(state.activity.some((a) => a.actor.id === ADMINISTRADOR)).toBe(true);
  });

  it("o Proprietário remove", () => {
    const r = removeMember(state, PROPRIETARIO, ALVO, SUCESSOR);
    expect(r.ok).toBe(true);
    expect(membro(ALVO).state).toBe("removido");
    expect(membro(ALVO).successorId).toBe(SUCESSOR);
  });

  it("ninguém remove o Proprietário: nem o Administrador, nem ele mesmo", () => {
    expect(state.workspace.ownerMemberId).toBe(PROPRIETARIO);
    expect(recusaSemGravar(ADMINISTRADOR, PROPRIETARIO, COMUM)).toContain("Transfira a propriedade");
    expect(recusaSemGravar(PROPRIETARIO, PROPRIETARIO, ADMINISTRADOR)).toContain("Transfira a propriedade");
    expect(recusaSemGravar(COMUM, PROPRIETARIO, COMUM)).toContain("Só um Administrador ou o Proprietário");
    expect(recusaSemGravar(CONVIDADO, PROPRIETARIO, CONVIDADO)).toContain("Só um Administrador ou o Proprietário");
    expect(membro(PROPRIETARIO).state).toBe("ativo");
  });

  it("as recusas anteriores seguem valendo para quem pode: Sucessor Convidado ou inexistente continua recusado", () => {
    expect(removeMember(state, ADMINISTRADOR, ALVO, CONVIDADO)).toMatchObject({ ok: false, field: "sucessor" });
    expect(removeMember(state, ADMINISTRADOR, ALVO, "mem_que_nao_existe")).toMatchObject({ ok: false, field: "sucessor" });
    expect(membro(ALVO).state).toBe("ativo");
  });
});

/**
 * 15-36 (D-15-08, F14-D-05) — a Conversa de Grupo do modelo antigo segue a mesma regra do CRM novo:
 * quem remove o Membro passa o Atribuído ao Sucessor, não o libera. Uma regra só, sem exceção no contrato.
 */
// Sessão 6 (6.6.6): a Conversa de grupo passou a `plataforma.conversas` (a sucessão dela é a do CRM, na api); as do estado
// são as 1:1 que Flow e Automação abrem, e é com elas que a regra continua valendo aqui.
describe("removeMember — a Conversa do estado passa ao Sucessor (D-15-08)", () => {
  beforeEach(() => {
    state.conversations.push(conversaDeTeste("cnv_flow_1", "chn_wpp", "cnt_1"), conversaDeTeste("cnv_flow_2", "chn_wpp", "cnt_2"));
  });

  function conversaDoAlvo() {
    const conversa = state.conversations[0];
    if (!conversa) throw new Error("o seed precisa de uma Conversa");
    conversa.assignee = { kind: "member", id: ALVO };
    return conversa;
  }

  it("o Atribuído passa ao Sucessor e a Atividade diz \"Conversa passada ao Sucessor\"", () => {
    const conversa = conversaDoAlvo();
    const r = removeMember(state, ADMINISTRADOR, ALVO, SUCESSOR);
    expect(r.ok).toBe(true);
    expect(conversa.assignee).toEqual({ kind: "member", id: SUCESSOR });
    const atividades = state.activity.filter((a) => a.objectType === "conversation" && a.objectId === conversa.id);
    expect(atividades.some((a) => a.action === "Conversa passada ao Sucessor")).toBe(true);
    expect(state.activity.some((a) => a.action === "Conversa liberada" && a.objectId === conversa.id)).toBe(false);
  });

  it("a Conversa atribuída a um Agente ou a outro Membro não muda", () => {
    const [primeira, segunda] = state.conversations;
    if (!primeira || !segunda) throw new Error("o seed precisa de duas Conversas");
    primeira.assignee = { kind: "agent", id: "agt_qualquer" };
    segunda.assignee = { kind: "member", id: COMUM };
    removeMember(state, ADMINISTRADOR, ALVO, SUCESSOR);
    expect(primeira.assignee).toEqual({ kind: "agent", id: "agt_qualquer" });
    expect(segunda.assignee).toEqual({ kind: "member", id: COMUM });
  });

  it("repetir não passa nada de novo: nem Atribuído, nem Atividade", () => {
    const conversa = conversaDoAlvo();
    expect(removeMember(state, ADMINISTRADOR, ALVO, SUCESSOR).ok).toBe(true);
    const atividadesDepois = state.activity.length;
    const atribuido = structuredClone(conversa.assignee);
    expect(removeMember(state, ADMINISTRADOR, ALVO, PROPRIETARIO).ok).toBe(true);
    expect(conversa.assignee).toEqual(atribuido);
    expect(state.activity).toHaveLength(atividadesDepois);
  });

  it("previewSuccession conta a Conversa entre as transferências, não em releases", () => {
    const conversa = conversaDoAlvo();
    const previa = previewSuccession(state, ALVO);
    expect(previa.transfers.some((t) => t.type === "conversation" && t.id === conversa.id)).toBe(true);
    expect(previa.releases.some((t) => t.type === "conversation")).toBe(false);
  });

  it("atender uma Conversa não é propriedade: rebaixar a Convidado quem só atende Conversa segue permitido", () => {
    const atendente = "mem_walter";
    expect(membro(atendente).state).toBe("ativo");
    expect(previewSuccession(state, atendente).transfers).toHaveLength(0);
    const conversa = state.conversations[0];
    if (!conversa) throw new Error("o seed precisa de uma Conversa");
    conversa.assignee = { kind: "member", id: atendente };
    const convidado = state.roles.find((r) => r.base === "convidado");
    if (!convidado) throw new Error("o seed precisa de um Papel de base Convidado");
    const r = alterarPapelDoMembro(state, PROPRIETARIO, { memberId: atendente, roleId: convidado.id });
    expect(r.ok).toBe(true);
  });
});
