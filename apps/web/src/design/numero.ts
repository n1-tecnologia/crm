/**
 * Fechamento · Frente D5 (U-064): o número de um contador como se escreve em pt-BR ("33.835", nunca "33835").
 *
 * As peças do sistema que mostram uma contagem ao lado de um título (`CabecalhoDeTela`, `CabecalhoDePainel`,
 * `ReguaDeSecao` e o contador das `Abas`) recebem de quem chama o número cru (`lista.length`) e o escrevem por aqui;
 * um texto pronto ("23 de 3.034 contas", "1 solicitada") passa como veio. Assim as dezenas de chamadores ganham o
 * separador de milhar sem mudar uma linha.
 *
 * O `design/` não importa de `features/` (é a camada de baixo): a conta é a mesma de `formatarNumero`
 * (`features/shell/contagem.ts`), no idioma padrão do produto. Quem quer o Locale do Espaço de Trabalho manda o texto
 * pronto (`useFormat().number`).
 */

const NUMERO = new Intl.NumberFormat("pt-BR");

/** O número em pt-BR ("1.234", "-1.234,5"); um texto passa igual. */
export function numeroNaTela(valor: number | string): string {
  return typeof valor === "number" ? NUMERO.format(valor) : valor;
}
