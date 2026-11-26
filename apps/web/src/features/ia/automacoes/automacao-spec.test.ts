/**
 * A spec do editor de Automação: as Ferramentas legadas com equivalente
 * executável (D5) — saem do seletor de nova Ação, ficam no Catálogo e a Ação
 * que já as usa continua descrita, marcada como legada.
 */

import { describe, expect, it } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { FERRAMENTAS_QUE_EXECUTAM } from "@n1/dominio/operations";
import { FERRAMENTAS_DEPRECIADAS, acaoDoValor, ferramentaDepreciada, resumoDaAcao, specDaAcao, tipoDaAcao, valorDaAcao } from "./automacao-spec";

describe("Ferramentas legadas do seletor de Ação", () => {
  const state = buildSeed();

  it("cada legada continua no Catálogo e aponta para uma equivalente que o motor executa, também do Catálogo", () => {
    expect(FERRAMENTAS_DEPRECIADAS.size).toBeGreaterThan(0);
    for (const [legada, equivalente] of FERRAMENTAS_DEPRECIADAS) {
      expect(state.tools.some((t) => t.id === legada), legada).toBe(true);
      expect(FERRAMENTAS_QUE_EXECUTAM.has(equivalente), equivalente).toBe(true);
      expect(state.tools.some((t) => t.id === equivalente), equivalente).toBe(true);
      expect(ferramentaDepreciada(legada)).toBe(true);
      expect(ferramentaDepreciada(equivalente)).toBe(false);
    }
  });

  it("a spec de uma Ação legada nomeia a equivalente (a pílula “legado”); a executável não", () => {
    const legada = specDaAcao(state, { kind: "escrita", toolId: "alterar_status" });
    expect(legada.legadoDe).toBe("Alterar Status da Tarefa");
    expect(legada.descricao).toContain("Alterar Status da Tarefa");
    const executavel = specDaAcao(state, { kind: "escrita", toolId: "tarefa.alterarStatus" });
    expect(executavel.legadoDe).toBeUndefined();
    const foraDoCatalogo = specDaAcao(state, { kind: "escrita", toolId: "inexistente" });
    expect(foraDoCatalogo.legadoDe).toBeUndefined();
  });
});

describe("Terceira passada · P3-9 (U-233): a Ferramenta sem formulário próprio não pede o id do registro", () => {
  const state = buildSeed();
  /** A Ação do seed que guarda o id interno: "Criar Tarefa" (sem formulário próprio) com `targetExpression`. */
  const acaoDoSeed = () => {
    const acao = state.automations.find((a) => a.id === "aut_rascunho")?.versions[0]?.actions.find((a) => a.toolId === "criar_tarefa");
    if (!acao) throw new Error("o seed mudou: falta a Ação criar_tarefa de aut_rascunho");
    return acao;
  };

  it("a spec tem só os Parâmetros avançados: o “Em qual registro” com o exemplo “lst_funil_sdr” saiu", () => {
    const spec = specDaAcao(state, { kind: "escrita", toolId: "criar_tarefa" });
    expect(spec.campos.map((c) => c.chave)).toEqual(["params"]);
    expect(spec.campos.map((c) => c.rotulo)).toEqual(["Parâmetros avançados (opcional)"]);
    expect(spec.campos.some((c) => (c.placeholder ?? "").includes("lst_"))).toBe(false);
  });

  it("o valor guardado vai e volta sem o campo: gravar a Ação de novo não o perde", () => {
    const acao = acaoDoSeed();
    expect(acao.targetExpression).toBe("lst_funil_sdr");
    const tipo = tipoDaAcao(acao);
    if (!tipo) throw new Error("a Ação do seed tem a Ferramenta");
    const volta = acaoDoValor(state, tipo, valorDaAcao(state, acao));
    expect(volta.targetExpression).toBe("lst_funil_sdr");
    expect(volta.params).toBe(acao.params);
  });

  it("o cartão da Ação não mostra o id interno do registro", () => {
    const resumo = resumoDaAcao(state, acaoDoSeed());
    expect(resumo).toBe("Com parâmetros avançados");
    expect(resumo).not.toContain("lst_funil");
    expect(resumoDaAcao(state, { ...acaoDoSeed(), params: "" })).toBe("Sem parâmetros");
  });
});
