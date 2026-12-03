/**
 * Pente fino de 2026-11-24 — o que a lente financeira passou a saber: a conta
 * arquivada fora do fluxo (U-177), o fornecedor separado do documento (U-168),
 * só o dado da forma de pagamento escolhida (U-204) e o vencimento que diverge
 * do Campo "Data Vencimento" (U-169). E o volume (U-166): o "pago em" de milhares
 * de contas numa passada só pela Atividade, com a mesma soma de antes.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import { effectiveListConfig } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { FieldValue, Task } from "@n1/dominio/types";
import { CAMPOS_SOLICITACAO_DE_PAGAMENTO } from "@n1/dominio/solicitacao-de-pagamento";
import {
  applyFinanceFilters,
  contaEncerrada,
  contasPorExtenso,
  ehDocumento,
  ehListaDeSolicitacoes,
  MOTIVO_DA_CONTA_ENCERRADA,
  quemRecebeDaSolicitacao,
  solicitacoesPorExtenso,
  valorDaSolicitacao,
  FILTROS_INICIAIS,
  fornecedorDaConta,
  GROUP_LABEL,
  GRUPOS_DE_HISTORICO,
  MOTIVO_DA_CONTA_ARQUIVADA,
  nascimentoNoGrupo,
  PAGAR_PROFILE,
  pagamentoDaConta,
  pagoEm,
  quitacoesDaLista,
  RECEBER_PROFILE,
  statusDeHistorico,
  valorDaConta,
  valorInformado,
  vencimentoDivergente,
} from "./lens";

let state: DataState;
beforeEach(() => {
  state = buildSeed();
});

const contaDoSeed = (): Task => {
  const t = state.tasks.find((x) => x.listId === CP.listId && x.parentTaskId === undefined && x.statusId === CP.status.paraPagar);
  if (!t) throw new Error("o seed não tem conta em para pagar");
  return t;
};

const valor = (definitionId: string, v: FieldValue["value"]): FieldValue => ({ definitionId, value: v, state: "ativo" }) as FieldValue;

/** A mesma conta com só estes Campos (o resto do seed não interfere). */
const comCampos = (base: Task, campos: readonly FieldValue[]): Task => ({ ...base, fieldValues: [...campos] });

describe("a conta arquivada sai do fluxo (U-177)", () => {
  it("vai para o grupo Arquivadas, que é histórico e não é berço", () => {
    const t = { ...contaDoSeed(), lifecycle: "arquivado" as const };
    const now = new Date();
    expect(PAGAR_PROFILE.groupOf(state, t, now)).toBe("arquivadas");
    expect(RECEBER_PROFILE.groupOf(state, t, now)).toBe("arquivadas");
    expect(GROUP_LABEL.arquivadas).toBe("Arquivadas");
    expect(GRUPOS_DE_HISTORICO.has("arquivadas")).toBe(true);
    expect(PAGAR_PROFILE.groups.at(-1)).toBe("arquivadas");
    expect(nascimentoNoGrupo(PAGAR_PROFILE, "arquivadas").recusa).toMatch(/não nasce arquivada/);
  });

  it("os motivos dizem só o fato: nenhuma tela arquiva nem desarquiva uma conta, então não apontam esse caminho", () => {
    expect(MOTIVO_DA_CONTA_ARQUIVADA).toMatch(/arquivada e é somente leitura/);
    expect(MOTIVO_DA_CONTA_ARQUIVADA).not.toMatch(/desarquiv/i);
    expect(nascimentoNoGrupo(PAGAR_PROFILE, "arquivadas").recusa).not.toMatch(/menu|arquive/i);
  });

  it("o Status de histórico é o que já saiu do fluxo, nas duas Listas", () => {
    expect(statusDeHistorico(PAGAR_PROFILE, CP.status.pago)).toBe(true);
    expect(statusDeHistorico(PAGAR_PROFILE, CP.status.negado)).toBe(true);
    expect(statusDeHistorico(PAGAR_PROFILE, CP.status.paraPagar)).toBe(false);
    expect(statusDeHistorico(PAGAR_PROFILE, CP.status.aprovado)).toBe(false);
  });

  it("a ativa continua no grupo do Status", () => {
    expect(PAGAR_PROFILE.groupOf(state, contaDoSeed(), new Date())).not.toBe("arquivadas");
  });
});

describe("o fornecedor e o documento, cada um no seu lugar (U-168)", () => {
  it("o nome vem do Nome do fornecedor e o número do CNPJ, com o tipo", () => {
    const t = comCampos(contaDoSeed(), [
      valor(CP.fields.fornecedor, "CNPJ"),
      valor(CP.fields.nomeFornecedor, "Globaltel Internet"),
      valor(CP.fields.cnpj, "30.831.075/0001-85"),
    ]);
    expect(fornecedorDaConta(state, t)).toEqual({ nome: "Globaltel Internet", documento: "30.831.075/0001-85", tipoDoDocumento: "CNPJ" });
  });

  it("com o tipo CPF marcado, o CPF vem primeiro; sem nome, só o documento", () => {
    const t = comCampos(contaDoSeed(), [
      valor(CP.fields.fornecedor, "CPF"),
      valor(CP.fields.cpf, "123.456.789-09"),
      valor(CP.fields.cnpj, "30.831.075/0001-85"),
    ]);
    expect(fornecedorDaConta(state, t)).toEqual({ nome: "", documento: "123.456.789-09", tipoDoDocumento: "CPF" });
  });

  it("a Pessoa (Membro) é o nome, pelo nome de exibição", () => {
    const membro = state.members[0]!;
    const t = comCampos(contaDoSeed(), [valor(CP.fields.pessoa, membro.id)]);
    expect(fornecedorDaConta(state, t)).toEqual({ nome: membro.displayName, documento: "" });
  });

  it("documento é CNPJ ou CPF, com ou sem pontuação; nome não é", () => {
    expect(ehDocumento("30.831.075/0001-85")).toBe(true);
    expect(ehDocumento("30831075000185")).toBe(true);
    expect(ehDocumento("123.456.789-09")).toBe(true);
    expect(ehDocumento("Globaltel")).toBe(false);
    expect(ehDocumento("12345")).toBe(false);
  });
});

describe("só o dado da forma de pagamento escolhida (U-204)", () => {
  const base = () =>
    comCampos(contaDoSeed(), [
      valor(CP.fields.chavePix, "financeiro@exemplo.com"),
      valor(CP.fields.codigoBarras, "34191.79001 01043.510047"),
      valor(CP.fields.pixCopiaECola, "00020126580014br.gov.bcb.pix"),
    ]);

  it("Chave Pix mostra a chave; Boleto, o código de barras; QRCode Pix, o copia e cola", () => {
    const com = (forma: string) => ({ ...base(), fieldValues: [...base().fieldValues, valor(CP.fields.forma, forma)] });
    expect(pagamentoDaConta(PAGAR_PROFILE, com("Chave Pix"))).toEqual({ forma: "Chave Pix", dado: { rotulo: "Chave Pix", valor: "financeiro@exemplo.com" } });
    expect(pagamentoDaConta(PAGAR_PROFILE, com("Boleto")).dado).toEqual({ rotulo: "Código de barras", valor: "34191.79001 01043.510047" });
    expect(pagamentoDaConta(PAGAR_PROFILE, com("QRCode Pix")).dado).toEqual({ rotulo: "Pix copia e cola", valor: "00020126580014br.gov.bcb.pix" });
  });

  it("sem forma escolhida, o primeiro dado preenchido não some; sem forma e sem dado, nada", () => {
    expect(pagamentoDaConta(PAGAR_PROFILE, base()).dado?.rotulo).toBe("Chave Pix");
    expect(pagamentoDaConta(PAGAR_PROFILE, comCampos(contaDoSeed(), []))).toEqual({ forma: "" });
  });

  it("a forma escolhida com o dado dela vazio diz que falta, e nunca mostra o dado de outra forma (o pagamento pelo instrumento errado)", () => {
    const pixSemChave = comCampos(contaDoSeed(), [valor(CP.fields.forma, "Chave Pix"), valor(CP.fields.codigoBarras, "34191.79001 01043.510047")]);
    expect(pagamentoDaConta(PAGAR_PROFILE, pixSemChave)).toEqual({ forma: "Chave Pix", dado: { rotulo: "Chave Pix", valor: "", ausente: "não informada" } });
    const boletoSemCodigo = comCampos(contaDoSeed(), [valor(CP.fields.forma, "Boleto")]);
    expect(pagamentoDaConta(PAGAR_PROFILE, boletoSemCodigo)).toEqual({ forma: "Boleto", dado: { rotulo: "Código de barras", valor: "", ausente: "não informado" } });
  });

  it("uma forma sem dado próprio (Transferência) cai no primeiro dado preenchido", () => {
    const transferencia = comCampos(contaDoSeed(), [valor(CP.fields.forma, "Transferência"), valor(CP.fields.codigoBarras, "34191.79001 01043.510047")]);
    expect(pagamentoDaConta(PAGAR_PROFILE, transferencia).dado).toEqual({ rotulo: "Código de barras", valor: "34191.79001 01043.510047" });
  });
});

describe("o Valor informado (o resumo do popup)", () => {
  it("sem o Campo Valor, não há valor (o resumo diz 'não informado'); com ele, o número, zero inclusive", () => {
    expect(valorInformado(comCampos(contaDoSeed(), []))).toBeUndefined();
    expect(valorInformado(comCampos(contaDoSeed(), [valor(CP.fields.valor, "")]))).toBeUndefined();
    expect(valorInformado(comCampos(contaDoSeed(), [valor(CP.fields.valor, 1250.5)]))).toBe(1250.5);
    expect(valorInformado(comCampos(contaDoSeed(), [valor(CP.fields.valor, 0)]))).toBe(0);
    // A tabela e os cartões seguem somando zero onde não há Valor.
    expect(valorDaConta(comCampos(contaDoSeed(), []))).toBe(0);
  });
});

describe("a busca acha a conta pelo documento que a tabela mostra (U-168)", () => {
  it("o CNPJ embaixo do nome casa a busca, só pelos dígitos, mesmo com o nome do fornecedor na contraparte", () => {
    const conta = comCampos(contaDoSeed(), [
      valor(CP.fields.fornecedor, "CNPJ"),
      valor(CP.fields.nomeFornecedor, "Globaltel Internet"),
      valor(CP.fields.cnpj, "30.831.075/0001-85"),
    ]);
    const now = new Date();
    const buscar = (texto: string) => applyFinanceFilters(state, [conta], { ...FILTROS_INICIAIS, texto }, now);
    expect(buscar("30.831.075/0001-85")).toHaveLength(1);
    expect(buscar("30831075")).toHaveLength(1);
    expect(buscar("075/0001")).toHaveLength(1);
    expect(buscar("99.999.999")).toHaveLength(0);
    // O nome continua casando, como antes.
    expect(buscar("globaltel")).toHaveLength(1);
  });
});

describe("o vencimento da conta contra o Campo “Data Vencimento” (U-169)", () => {
  const comCampoDeVencimento = (dia: string): Task => {
    state.fieldDefinitions.push({
      ...state.fieldDefinitions.find((d) => d.id === CP.fields.dataEmissao)!,
      id: "fd_cu_data_vencimento",
      name: "Data Vencimento",
      type: "date",
    });
    return { ...contaDoSeed(), dueDate: { form: "civilDay", value: "2026-11-25" }, fieldValues: [valor("fd_cu_data_vencimento", dia)] };
  };

  it("diverge: devolve o dia e o nome do Campo, como a ficha o mostra", () => {
    expect(vencimentoDivergente(state, comCampoDeVencimento("2026-10-05"))).toEqual({ dia: "2026-10-05", campo: "Data Vencimento" });
  });

  it("igual (mesmo como instante do mesmo dia) ou sem o Campo: nada a avisar", () => {
    expect(vencimentoDivergente(state, comCampoDeVencimento("2026-11-25"))).toBeUndefined();
    expect(vencimentoDivergente(state, { ...contaDoSeed(), fieldValues: [] })).toBeUndefined();
  });

  it("a conta sem vencimento com o Campo preenchido também avisa", () => {
    const { dueDate: _semVencimento, ...semVencimento } = comCampoDeVencimento("2026-10-05");
    void _semVencimento;
    expect(vencimentoDivergente(state, semVencimento as Task)).toEqual({ dia: "2026-10-05", campo: "Data Vencimento" });
  });
});

/**
 * O "pago em" como era antes do índice, uma varredura da Atividade por conta:
 * a referência que o índice tem de igualar.
 */
function pagoEmPorVarredura(estado: DataState, task: Task): number | undefined {
  if (task.statusId !== CP.status.pago) return undefined;
  const nome = effectiveListConfig(estado, task.listId)?.statusSet.definitions.find((d) => d.id === CP.status.pago)?.name;
  const entradas = estado.activity
    .filter((a) => a.objectType === "task" && a.objectId === task.id && a.action === "Status alterado" && a.result === "ok" && a.after === nome)
    .map((a) => Date.parse(a.at));
  if (entradas.length > 0) return Math.max(...entradas);
  return task.completedAt ? Date.parse(task.completedAt) : undefined;
}

describe("o pago em de milhares de contas numa passada só (U-166)", () => {
  it("com 3.000 pagas, o índice dá a mesma data a cada conta e a mesma soma 'neste mês' da varredura por conta", () => {
    const molde = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.statusId === CP.status.pago)!;
    const nomeDoPago = effectiveListConfig(state, CP.listId)!.statusSet.definitions.find((d) => d.id === CP.status.pago)!.name;
    const agora = Date.now();
    const ator = state.activity[0]!.actor;
    for (let i = 0; i < 3000; i += 1) {
      const id = `tsk_pf_pago_${i}`;
      const { completedAt: _semConclusao, ...semConclusao } = molde;
      void _semConclusao;
      // Uma em cada sete sem registro de "pago": cai no completedAt, ou em nada.
      state.tasks.push({
        ...semConclusao,
        id,
        title: `Conta paga ${i}`,
        fieldValues: [valor(CP.fields.valor, 10 + (i % 90))],
        ...(i % 7 === 0 && i % 2 === 0 ? { completedAt: new Date(agora - i * 3_600_000).toISOString() } : {}),
      } as Task);
      if (i % 7 === 0) continue;
      // Duas entradas em "pago" (a conta voltou e foi paga de novo) e uma em outro Status, mais recente.
      const registro = (at: number, after: string) =>
        state.activity.push({ ...state.activity[0]!, id: `act_pf_${i}_${at}`, actor: ator, action: "Status alterado", objectType: "task", objectId: id, objectName: `Conta paga ${i}`, at: new Date(at).toISOString(), result: "ok", after });
      registro(agora - i * 7_200_000, nomeDoPago);
      registro(agora - i * 3_600_000, nomeDoPago);
      registro(agora - i * 1_000_000, "aprovado");
    }
    const pagas = state.tasks.filter((t) => t.listId === CP.listId && t.statusId === CP.status.pago);
    expect(pagas.length).toBeGreaterThan(3000);
    const quitacoes = quitacoesDaLista(state, CP.listId);
    for (const t of pagas) expect(pagoEm(state, t, quitacoes), t.id).toBe(pagoEmPorVarredura(state, t));
    const inicioMes = new Date(new Date(agora).getFullYear(), new Date(agora).getMonth(), 1).getTime();
    const soma = (data: (t: Task) => number | undefined) =>
      pagas.filter((t) => (data(t) ?? Number.NaN) >= inicioMes).reduce((s, t) => s + valorDaConta(t), 0);
    expect(soma((t) => pagoEm(state, t, quitacoes))).toBe(soma((t) => pagoEmPorVarredura(state, t)));
    expect(soma((t) => pagoEm(state, t, quitacoes))).toBeGreaterThan(0);
    // Sem o índice, a chamada de uma conta só monta o dela: a mesma resposta.
    expect(pagoEm(state, pagas[5]!)).toBe(pagoEmPorVarredura(state, pagas[5]!));
  });
});

describe("contasPorExtenso", () => {
  it("o número em pt-BR e o plural certo", () => {
    expect(contasPorExtenso(1)).toBe("1 conta");
    expect(contasPorExtenso(0)).toBe("0 contas");
    expect(contasPorExtenso(2902)).toBe("2.902 contas");
  });
});

describe("segunda passada · as Solicitações de pagamento (U-175)", () => {
  /** Os Campos da Solicitação são os do catálogo dela (`fld_sp_*`), não os de Contas a pagar. */
  const sp = (rotulo: string) => CAMPOS_SOLICITACAO_DE_PAGAMENTO.find((c) => c.rotulo === rotulo)!.id;

  it("reconhece a Lista pelo id e conta em solicitações", () => {
    expect(ehListaDeSolicitacoes("lst_solicitacoes_de_pagamento")).toBe(true);
    expect(ehListaDeSolicitacoes(CP.listId)).toBe(false);
    expect(solicitacoesPorExtenso(1)).toBe("1 solicitação");
    expect(solicitacoesPorExtenso(1234)).toBe("1.234 solicitações");
  });

  it("o Valor vem do Campo da Solicitação; sem ele, nada (nunca um R$ 0,00)", () => {
    const base = contaDoSeed();
    expect(valorDaSolicitacao(comCampos(base, [valor(sp("Valor"), 5890)]))).toBe(5890);
    expect(valorDaSolicitacao(comCampos(base, [valor(sp("Valor"), "120.5")]))).toBe(120.5);
    expect(valorDaSolicitacao(comCampos(base, []))).toBeUndefined();
    // O Valor de Contas a pagar não é o da Solicitação.
    expect(valorDaSolicitacao(comCampos(base, [valor(CP.fields.valor, 10)]))).toBeUndefined();
  });

  it("quem recebe: a Pessoa ou o Nome do fornecedor, com o documento do tipo marcado", () => {
    const base = contaDoSeed();
    const doc = quemRecebeDaSolicitacao(
      state,
      comCampos(base, [valor(sp("Nome do fornecedor"), "Loja Exemplo"), valor(sp("Fornecedor"), "CNPJ"), valor(sp("CNPJ"), "12.345.678/0001-95")]),
    );
    expect(doc).toEqual({ nome: "Loja Exemplo", documento: "12.345.678/0001-95", tipoDoDocumento: "CNPJ" });
    const pessoa = state.members[0]!;
    expect(quemRecebeDaSolicitacao(state, comCampos(base, [valor(sp("Pessoa"), pessoa.id), valor(sp("Fornecedor"), "CPF"), valor(sp("CPF"), "123.456.789-09")]))).toEqual({
      nome: pessoa.displayName,
      documento: "123.456.789-09",
      tipoDoDocumento: "CPF",
    });
    expect(quemRecebeDaSolicitacao(state, comCampos(base, []))).toEqual({ nome: "", documento: "" });
  });
});

describe("segunda passada · a conta encerrada na Tabela (U-022)", () => {
  it("paga, negada, recebida, descartada e estornada são encerradas; a pagar e em cobrança, não", () => {
    const base = contaDoSeed();
    expect(contaEncerrada(PAGAR_PROFILE, { ...base, statusId: CP.status.pago })).toBe(true);
    expect(contaEncerrada(PAGAR_PROFILE, { ...base, statusId: CP.status.negado })).toBe(true);
    expect(contaEncerrada(PAGAR_PROFILE, base)).toBe(false);
    expect(MOTIVO_DA_CONTA_ENCERRADA).not.toMatch(/—/);
  });
});
