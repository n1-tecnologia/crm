/**
 * A lente financeira sobre "Contas a pagar": grupos derivados, data do
 * pagamento, filtros de período e paridade entre o que a tela oferece e o
 * que a operação aceita.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { CP, CR, changeTaskStatus, statusOptionRefusal } from "@n1/dominio/operations";
import { isOverdue } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import {
  applyFinanceFilters,
  FILTROS_INICIAIS,
  financeGroupOf,
  financeProfileOf,
  opcoesDeEmpresa,
  PAGAR_PROFILE,
  pagoEm,
  RECEBER_PROFILE,
} from "./lens";

let state: DataState;
beforeEach(() => {
  state = buildSeed();
});

const conta = (id: string): Task => {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) throw new Error(`sem ${id}`);
  return t;
};
const hoje = new Date();
const dia = (dias: number) => {
  const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

describe("financeGroupOf", () => {
  it("deriva o grupo do Status e do vencimento, nunca grava", () => {
    const now = new Date();
    expect(financeGroupOf(state, conta("tsk_cp_konq"), now)).toBe("autorizacao");
    expect(financeGroupOf(state, conta("tsk_cp_trafego"), now)).toBe("aPagar");
    expect(financeGroupOf(state, conta("tsk_cp_condominio"), now)).toBe("programadas");
    expect(financeGroupOf(state, conta("tsk_cp_recarga"), now)).toBe("pagas");
    // Vencida em Status não terminal, mesmo fora de "para pagar".
    expect(financeGroupOf(state, conta("tsk_cp_negada"), now)).toBe("vencidas");
  });

  it("terceira passada · P3-4 (r2-fin-2-03): a conta em autorização bancária vencida fica em “autorizacao”, não em Vencidas", () => {
    const t = conta("tsk_cp_konq");
    expect(t.statusId).toBe(CP.status.emAutorizacao);
    t.dueDate = { form: "civilDay", value: dia(-10) };
    // Vencida de verdade (a data da linha fica vermelha, e "Só vencidas", que é `isOverdue`, continua a pegando)...
    expect(isOverdue(state, t, new Date())).toBe(true);
    // ...mas o grupo é o dela: o cartão "Aguardando autorização" a conta, e o cartão Vencidas não.
    expect(financeGroupOf(state, t, new Date())).toBe("autorizacao");
    expect(applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, grupo: "vencidas" }, new Date())).toEqual([]);
    expect(applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, grupo: "autorizacao" }, new Date())).toEqual([t]);
    // A outra conta vencida, fora da autorização, continua em Vencidas.
    expect(financeGroupOf(state, conta("tsk_cp_negada"), new Date())).toBe("vencidas");
  });

  it("negado é grupo próprio; vencida em Status terminal (aprovado) não é “vencida”", () => {
    const t = conta("tsk_cp_konq");
    expect(changeTaskStatus(state, CP.aprovadorId, t.id, CP.status.negado).ok).toBe(true);
    expect(financeGroupOf(state, t, new Date())).toBe("negadas");
    const atrasada = conta("tsk_cp_negada");
    atrasada.statusId = CP.status.aprovado;
    expect(financeGroupOf(state, atrasada, new Date())).toBe("programadas");
  });
});

describe("pagoEm", () => {
  it("usa a entrada em “pago” da Atividade, não o completedAt (que já é de “aprovado”)", () => {
    const t = conta("tsk_cp_konq");
    expect(pagoEm(state, t)).toBeUndefined();
    expect(changeTaskStatus(state, CP.aprovadorId, t.id, CP.status.aprovado).ok).toBe(true);
    t.completedAt = "2020-01-01T12:00:00.000Z"; // aprovado meses antes
    expect(changeTaskStatus(state, CP.aprovadorId, t.id, CP.status.pago).ok).toBe(true);
    const pago = pagoEm(state, t);
    expect(pago).toBeDefined();
    expect(pago ?? 0).toBeGreaterThan(Date.parse("2025-01-01"));
  });

  it("toda conta paga do seed tem data de pagamento", () => {
    for (const t of state.tasks.filter((x) => x.listId === CP.listId && x.statusId === CP.status.pago)) {
      expect(pagoEm(state, t), t.id).toBeDefined();
    }
  });
});

describe("applyFinanceFilters", () => {
  const contas = () => state.tasks.filter((t) => t.listId === CP.listId);

  it("texto casa título, fornecedor e código; empresa casa o campo", () => {
    const now = new Date();
    const porCodigo = applyFinanceFilters(state, contas(), { ...FILTROS_INICIAIS, texto: "cp-106" }, now);
    expect(porCodigo.map((t) => t.readableId)).toEqual(["CP-106"]);
    const porFornecedor = applyFinanceFilters(state, contas(), { ...FILTROS_INICIAIS, texto: "pedro alencar" }, now);
    expect(porFornecedor.length).toBeGreaterThan(0);
    const porEmpresa = applyFinanceFilters(state, contas(), { ...FILTROS_INICIAIS, empresa: "Konquista" }, now);
    expect(porEmpresa.every((t) => t.fieldValues.some((v) => v.definitionId === CP.fields.empresa && v.value === "Konquista"))).toBe(true);
  });

  it("“Próximos 30 dias” começa hoje: vencida ontem fica de fora mesmo de manhã", () => {
    const t = conta("tsk_cp_trafego");
    t.dueDate = { form: "civilDay", value: dia(-1) };
    const manha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate(), 10);
    const r = applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, periodo: "30dias" }, manha);
    expect(r).toHaveLength(0);
    t.dueDate = { form: "civilDay", value: dia(0) };
    expect(applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, periodo: "30dias" }, manha)).toHaveLength(1);
    t.dueDate = { form: "civilDay", value: dia(31) };
    expect(applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, periodo: "30dias" }, manha)).toHaveLength(0);
  });

  it("“Este mês” usa o mês civil local: último dia entra, primeiro do seguinte não", () => {
    const now = new Date(2026, 8, 13, 15); // 13/09/2026
    const t = conta("tsk_cp_trafego");
    t.dueDate = { form: "civilDay", value: "2026-09-30" };
    expect(applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, periodo: "mes" }, now)).toHaveLength(1);
    t.dueDate = { form: "civilDay", value: "2026-10-01" };
    expect(applyFinanceFilters(state, [t], { ...FILTROS_INICIAIS, periodo: "mes" }, now)).toHaveLength(0);
  });
});

describe("financeProfileOf", () => {
  it("CR.listId aponta para RECEBER_PROFILE e CP.listId para PAGAR_PROFILE — Contas a receber usa o MESMO componente de Contas a pagar, nunca uma tela paralela (D5-04)", () => {
    expect(financeProfileOf(CR.listId)).toBe(RECEBER_PROFILE);
    expect(financeProfileOf(CP.listId)).toBe(PAGAR_PROFILE);
  });
});

describe("opcoesDeEmpresa", () => {
  it("lê as opções do Campo Empresa dinamicamente — uma opção nova aparece sem mudar código; falha se a leitura virar lista literal", () => {
    const definicao = state.fieldDefinitions.find((d) => d.id === CP.fields.empresa);
    if (!definicao) throw new Error("sem definição de Empresa no seed");
    const indice = state.fieldDefinitions.indexOf(definicao);
    state.fieldDefinitions[indice] = { ...definicao, options: [...(definicao.options ?? []), "Empresa de Teste"] };
    expect(opcoesDeEmpresa(state)).toContain("Empresa de Teste");
  });
});

describe("paridade tela ↔ operação", () => {
  it("o Financeiro vê “Marcar como paga” desabilitado pelo mesmo motivo que a operação recusa", () => {
    const t = conta("tsk_cp_konq");
    const motivo = statusOptionRefusal(state, CP.financeiroId, t, CP.status.pago);
    expect(motivo).toMatch(/pago/);
    const r = changeTaskStatus(state, CP.financeiroId, t.id, CP.status.pago);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Marcos Paulo.*“pago”/);
    expect(statusOptionRefusal(state, CP.aprovadorId, t, CP.status.pago)).toBeUndefined();
  });
});

describe("RECEBER_PROFILE.counterpart: o nome do cliente vem de POST /crm/nomes (Fase 15, 3.4.10)", () => {
  const helena = () => conta("tsk_cr_gab_2");

  it("devolve o nome do mapa para o cliente do Vínculo, sem olhar o estado (que não guarda Contato)", () => {
    expect(RECEBER_PROFILE.counterpart(state, helena(), new Map([["cnt_cr_helena", "Ana Lima"]]))).toBe("Ana Lima");
  });

  it("sem nome no mapa mostra “Cliente”, nunca o id", () => {
    const texto = RECEBER_PROFILE.counterpart(state, helena(), new Map());
    expect(texto).toBe("Cliente");
    expect(texto).not.toContain("cnt_cr_helena");
  });

  it("saque de plataforma, que não tem cliente, mostra “Plataforma”; conta solta sem Tipo fica vazia (era um travessão)", () => {
    // Uma cópia sem Vínculo (o id é outro): é o saque, que não tem cliente.
    const base = helena();
    const saque = { ...base, id: "tsk_saque", fieldValues: [{ ...base.fieldValues[0]!, definitionId: CR.fields.tipo, value: CR.tipos.saque, state: "ativo" as const }] } as Task;
    expect(state.links.some((l) => l.fromId === saque.id)).toBe(false);
    expect(RECEBER_PROFILE.counterpart(state, saque, new Map())).toBe("Plataforma");
    const solta = { ...base, id: "tsk_solta", fieldValues: [] } as Task;
    expect(RECEBER_PROFILE.counterpart(state, solta, new Map())).toBe("");
  });

  it("Fechamento · Frente D (portão): a conta a pagar sem fornecedor também fica vazia, nunca com o travessão", () => {
    const base = conta("tsk_cp_konq");
    const semFornecedor = { ...base, id: "tsk_sem_fornecedor", fieldValues: [] } as Task;
    expect(PAGAR_PROFILE.counterpart(state, semFornecedor, new Map())).toBe("");
  });

  it("o PAGAR_PROFILE segue pelo Campo de fornecedor e ignora o mapa", () => {
    const t = conta("tsk_cp_konq");
    expect(PAGAR_PROFILE.counterpart(state, t, new Map([["qualquer", "x"]]))).toBe(PAGAR_PROFILE.counterpart(state, t, new Map()));
  });

  it("a busca da lente casa o nome do cliente do mapa, e sem o mapa não casa", () => {
    const now = new Date();
    const contasReceber = state.tasks.filter((t) => t.listId === CR.listId);
    const nomes = new Map([["cnt_cr_helena", "Ana Lima"]]);
    const com = applyFinanceFilters(state, contasReceber, { ...FILTROS_INICIAIS, texto: "ana lima" }, now, nomes);
    expect(com.length).toBeGreaterThan(0);
    expect(com.every((t) => t.title.toLowerCase().includes("ana lima") || state.links.some((l) => l.fromId === t.id && l.toId === "cnt_cr_helena"))).toBe(true);
    expect(applyFinanceFilters(state, contasReceber, { ...FILTROS_INICIAIS, texto: "ana lima" }, now, new Map())).toHaveLength(0);
  });
});
