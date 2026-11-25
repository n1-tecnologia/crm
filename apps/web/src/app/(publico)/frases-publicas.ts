/**
 * As frases das páginas públicas que as duas rotas (`/f` e `/p`) dividem. Um
 * módulo comum, sem "use client": a página de servidor importa daqui o TEXTO.
 * De um módulo cliente ela receberia uma referência de cliente, não a string.
 */

/** O link que não abre mais, nas duas páginas: o motivo não muda a saída (o servidor responde o mesmo 404). */
export const FRASE_DO_LINK_INDISPONIVEL = "Este link não está mais disponível. Peça um novo a quem o enviou.";

/** A falha ao carregar: quem não recebeu a resposta foi o servidor desta página, não o aparelho de quem abriu o link. */
export const FRASE_DA_FALHA = "O serviço não respondeu agora. Tente de novo em instantes.";
