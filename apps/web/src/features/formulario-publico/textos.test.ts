/**
 * Segunda passada · G5 (U-231): o texto do Financeiro é só do Formulário da
 * Solicitação de pagamento; o nome que o reconhece é o mesmo do domínio.
 */

import { describe, expect, it } from "vitest";
import { NOME_DO_FORMULARIO_DA_SOLICITACAO } from "@n1/dominio/formulario-da-solicitacao";
import { ehASolicitacaoDePagamento, NOME_DA_SOLICITACAO_DE_PAGAMENTO, textosDoFormulario } from "./textos";

describe("textosDoFormulario", () => {
  it("o nome que reconhece a Solicitação é o do domínio", () => {
    expect(NOME_DA_SOLICITACAO_DE_PAGAMENTO).toBe(NOME_DO_FORMULARIO_DA_SOLICITACAO);
  });

  it("reconhece a Solicitação sem olhar caixa nem espaços nas pontas, como o domínio", () => {
    expect(ehASolicitacaoDePagamento({ title: " solicitação de PAGAMENTO " })).toBe(true);
    expect(ehASolicitacaoDePagamento({ title: "Solicitação de compra" })).toBe(false);
  });

  it("na Solicitação de pagamento, o Financeiro e a solicitação", () => {
    const t = textosDoFormulario({ title: "Solicitação de pagamento" });
    expect(t.enviar).toBe("Enviar solicitação");
    expect(t.corpo).toContain("Financeiro");
    expect(t.rotuloDoNumero).toBe("Número da solicitação");
  });

  it("nos outros, o texto neutro com o nome do Formulário, sem o Financeiro", () => {
    const t = textosDoFormulario({ title: "Inscrição no evento" });
    expect(t.enviar).toBe("Enviar");
    expect(t.titulo).toBe("Resposta enviada");
    expect(t.corpo).toBe("Recebemos sua resposta ao Formulário “Inscrição no evento”. Guarde o número abaixo se precisar falar com a equipe.");
    for (const texto of Object.values(t)) {
      expect(texto).not.toContain("Financeiro");
      expect(texto).not.toMatch(/solicitação/i);
      expect(texto).not.toContain("—");
    }
  });
});
