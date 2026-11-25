/**
 * Segunda passada · G5 (U-231): os textos do Formulário público que dependem
 * DE QUAL Formulário é. A confirmação dizia a todo Formulário "Guarde o número
 * abaixo para falar com o Financeiro", e o botão era sempre "Enviar
 * solicitação": quem respondia a uma inscrição era mandado ao setor errado.
 *
 * O texto do Financeiro fica só no Formulário da Solicitação de pagamento,
 * reconhecido pelo que o DTO traz (o nome do Formulário); os outros ganham o
 * texto neutro, com o nome do Formulário. Deixar o texto configurável por
 * Formulário seria um campo novo no DTO, do servidor.
 */

import type { FormularioPublicoDto } from "@/dados/transporte-publico";

/**
 * O nome do Formulário da Solicitação de pagamento, o mesmo de
 * `NOME_DO_FORMULARIO_DA_SOLICITACAO` (`@n1/dominio/formulario-da-solicitacao`,
 * conferido em `textos.test.ts`): importar aquele módulo traria as operações do
 * domínio para a página pública só por uma frase.
 */
export const NOME_DA_SOLICITACAO_DE_PAGAMENTO = "Solicitação de pagamento";

export interface TextosDoFormulario {
  readonly enviar: string;
  readonly enviando: string;
  readonly erroGenerico: string;
  readonly titulo: string;
  readonly corpo: string;
  readonly rotuloDoNumero: string;
  readonly enviarOutra: string;
}

const normalizar = (texto: string): string => texto.trim().toLocaleLowerCase("pt-BR");

/** O Formulário da Solicitação de pagamento, pela mesma regra do domínio (o nome, sem olhar caixa nem espaços nas pontas). */
export function ehASolicitacaoDePagamento(formulario: Pick<FormularioPublicoDto, "title">): boolean {
  return normalizar(formulario.title) === normalizar(NOME_DA_SOLICITACAO_DE_PAGAMENTO);
}

export function textosDoFormulario(formulario: Pick<FormularioPublicoDto, "title">): TextosDoFormulario {
  if (ehASolicitacaoDePagamento(formulario)) {
    return {
      enviar: "Enviar solicitação",
      enviando: "Enviando solicitação…",
      erroGenerico: "Não foi possível enviar a solicitação. Seus dados continuam aqui; tente novamente.",
      titulo: "Solicitação enviada",
      corpo: "Recebemos sua solicitação. Guarde o número abaixo para falar com o Financeiro.",
      rotuloDoNumero: "Número da solicitação",
      enviarOutra: "Enviar outra solicitação",
    };
  }
  return {
    enviar: "Enviar",
    enviando: "Enviando…",
    erroGenerico: "Não foi possível enviar a resposta. Seus dados continuam aqui; tente novamente.",
    titulo: "Resposta enviada",
    corpo: `Recebemos sua resposta ao Formulário “${formulario.title.trim()}”. Guarde o número abaixo se precisar falar com a equipe.`,
    rotuloDoNumero: "Número da resposta",
    enviarOutra: "Enviar outra resposta",
  };
}
