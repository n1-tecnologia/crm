/**
 * `renomearMembro` — troca o `displayName` de um Membro que já existe. Até aqui só o aceite do convite gravava o
 * nome, e o Membro criado sem nome aparecia como e-mail na saudação e em "Criada por".
 */
import { beforeEach, describe, expect, it } from "vitest";
import { buildSeed } from "../seed";
import type { DataState } from "../state";
import type { Member } from "../types";
import { aceitarConvite } from "./ciclo-do-membro";
import { renomearMembro, TAMANHO_MAXIMO_DO_NOME_DO_MEMBRO } from "./members";

let state: DataState;
const base = (m: Member) => state.roles.find((r) => r.id === m.roleId)?.base;
const ativoDeBase = (b: string, exceto?: string) =>
  state.members.find((m) => base(m) === b && m.state === "ativo" && m.id !== exceto)!;

beforeEach(() => {
  state = buildSeed();
});

describe("renomearMembro", () => {
  it("(a) o Proprietário renomeia outro Membro: aparado, só o displayName muda, e fica na Atividade", () => {
    const dono = state.workspace.ownerMemberId;
    const alvo = ativoDeBase("membro", dono);
    const antesDoNome = alvo.displayName;
    const copia = { ...alvo };
    const antes = state.activity.length;
    const r = renomearMembro(state, dono, { memberId: alvo.id, nome: "  Ana Ferramentas  " });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.displayName).toBe("Ana Ferramentas");
    expect(alvo.displayName).toBe("Ana Ferramentas");
    expect(state.activity.length).toBe(antes + 1);
    const linha = state.activity.find((a) => a.action === "Nome alterado" && a.objectId === alvo.id)!;
    expect(linha.objectType).toBe("member");
    expect(linha.before).toBe(antesDoNome);
    expect(linha.after).toBe("Ana Ferramentas");
    expect(linha.actor).toEqual({ kind: "member", id: dono });
    expect(alvo.roleId).toBe(copia.roleId);
    expect(alvo.state).toBe(copia.state);
    expect(alvo.userId).toBe(copia.userId);
    expect(alvo.invitedIdentity).toEqual(copia.invitedIdentity);
  });

  it("(b) um Administrador renomeia o Proprietário e a si mesmo", () => {
    const dono = state.workspace.ownerMemberId;
    const admin = ativoDeBase("administrador", dono);
    expect(renomearMembro(state, admin.id, { memberId: dono, nome: "Dona do Espaço" }).ok).toBe(true);
    expect(state.members.find((m) => m.id === dono)!.displayName).toBe("Dona do Espaço");
    expect(renomearMembro(state, admin.id, { memberId: admin.id, nome: "Admin Novo" }).ok).toBe(true);
    expect(admin.displayName).toBe("Admin Novo");
  });

  it("(c) nome vazio ou só espaços: recusa no campo nome, sem gravar", () => {
    const dono = state.workspace.ownerMemberId;
    const alvo = ativoDeBase("membro", dono);
    const nomeAntes = alvo.displayName;
    const atividadeAntes = state.activity.length;
    for (const nome of ["", "   "]) {
      const r = renomearMembro(state, dono, { memberId: alvo.id, nome });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.field).toBe("nome");
    }
    expect(alvo.displayName).toBe(nomeAntes);
    expect(state.activity.length).toBe(atividadeAntes);
  });

  it("(d) 80 caracteres passam; 81 recusam citando 80", () => {
    const dono = state.workspace.ownerMemberId;
    const alvo = ativoDeBase("membro", dono);
    expect(TAMANHO_MAXIMO_DO_NOME_DO_MEMBRO).toBe(80);
    expect(renomearMembro(state, dono, { memberId: alvo.id, nome: "a".repeat(80) }).ok).toBe(true);
    const r = renomearMembro(state, dono, { memberId: alvo.id, nome: "b".repeat(81) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.field).toBe("nome");
      expect(r.error).toContain("80");
    }
    expect(alvo.displayName).toBe("a".repeat(80));
  });

  it("(e) um Membro comum não renomeia outro Membro nem a si mesmo", () => {
    const comum = ativoDeBase("membro", state.workspace.ownerMemberId);
    const outro = state.members.find((m) => m.id !== comum.id && m.state === "ativo")!;
    const nomeComum = comum.displayName;
    const nomeOutro = outro.displayName;
    for (const alvo of [outro, comum]) {
      const r = renomearMembro(state, comum.id, { memberId: alvo.id, nome: "Outro Nome" });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("Só um Administrador ou o Proprietário ativo muda o nome de um Membro.");
    }
    expect(comum.displayName).toBe(nomeComum);
    expect(outro.displayName).toBe(nomeOutro);
  });

  it("(f) um Administrador suspenso não renomeia ninguém", () => {
    const dono = state.workspace.ownerMemberId;
    const admin = ativoDeBase("administrador", dono);
    admin.state = "suspenso";
    const alvo = ativoDeBase("membro", dono);
    const nomeAntes = alvo.displayName;
    const r = renomearMembro(state, admin.id, { memberId: alvo.id, nome: "Novo Nome" });
    expect(r.ok).toBe(false);
    expect(alvo.displayName).toBe(nomeAntes);
  });

  it("(g) alvo inexistente ou removido: Membro não encontrado; pendente e suspenso renomeiam", () => {
    const dono = state.workspace.ownerMemberId;
    const r = renomearMembro(state, dono, { memberId: "mem_nao_existe", nome: "X" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("Membro não encontrado.");
    const alvo = ativoDeBase("membro", dono);
    alvo.state = "removido";
    const removido = renomearMembro(state, dono, { memberId: alvo.id, nome: "X" });
    expect(removido.ok).toBe(false);
    if (!removido.ok) expect(removido.error).toBe("Membro não encontrado.");
    alvo.state = "pendente";
    expect(renomearMembro(state, dono, { memberId: alvo.id, nome: "Pendente Nome" }).ok).toBe(true);
    alvo.state = "suspenso";
    expect(renomearMembro(state, dono, { memberId: alvo.id, nome: "Suspenso Nome" }).ok).toBe(true);
  });

  it("(h) o mesmo nome de agora, com espaço a mais: ok e nenhuma Atividade", () => {
    const dono = state.workspace.ownerMemberId;
    const alvo = ativoDeBase("membro", dono);
    const antes = state.activity.length;
    expect(renomearMembro(state, dono, { memberId: alvo.id, nome: `${alvo.displayName} ` }).ok).toBe(true);
    expect(state.activity.length).toBe(antes);
  });

  it("(i) aceitarConvite continua com o mesmo teto, vindo da constante compartilhada", () => {
    const alvo = ativoDeBase("membro", state.workspace.ownerMemberId);
    alvo.state = "pendente";
    alvo.userId = "usuario_qualquer";
    const longo = aceitarConvite(state, alvo.id, { nome: "c".repeat(TAMANHO_MAXIMO_DO_NOME_DO_MEMBRO + 1) });
    expect(longo.ok).toBe(false);
    if (!longo.ok) {
      expect(longo.field).toBe("nome");
      expect(longo.error).toBe("O nome tem no máximo 80 caracteres.");
    }
    expect(aceitarConvite(state, alvo.id, { nome: "c".repeat(TAMANHO_MAXIMO_DO_NOME_DO_MEMBRO) }).ok).toBe(true);
  });
});
