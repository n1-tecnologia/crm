/**
 * As frases das páginas públicas que as duas rotas (`/f` e `/p`) dividem. Um
 * módulo comum, sem "use client": a página de servidor importa daqui o TEXTO.
 * De um módulo cliente ela receberia uma referência de cliente, não a string.
 *
 * Terceira passada · P3-1 (r2-trabalho-1-2-01): também os títulos dos estados
 * sem conteúdo e o título da aba deles. A marca vem do título das abas da casca
 * (`features/shell/titulo-da-aba.ts`), um módulo puro: só importa um tipo do
 * domínio, nada do store, e serve à página de servidor.
 */

import { MARCA } from "@/features/shell/titulo-da-aba";

/** O link que não abre mais, nas duas páginas: o motivo não muda a saída (o servidor responde o mesmo 404). */
export const FRASE_DO_LINK_INDISPONIVEL = "Este link não está mais disponível. Peça um novo a quem o enviou.";

/** A falha ao carregar: quem não recebeu a resposta foi o servidor desta página, não o aparelho de quem abriu o link. */
export const FRASE_DA_FALHA = "O serviço não respondeu agora. Tente de novo em instantes.";

/*
 * O título de cada estado sem conteúdo, o MESMO no `h1` da página (o `EstadoPublico`) e na aba (`generateMetadata`):
 * antes a página não tinha cabeçalho nenhum (o título era um parágrafo) e a aba dizia só "Formulário" ou "Tarefa", sem
 * dizer que o link não vale mais.
 */
export const TITULO_DO_FORMULARIO_INDISPONIVEL = "Formulário indisponível";
export const TITULO_DO_FORMULARIO_EM_REVISAO = "Formulário em revisão";
export const TITULO_DA_FALHA_DO_FORMULARIO = "Não foi possível carregar o Formulário.";
export const TITULO_DO_LINK_INDISPONIVEL = "Link indisponível";
export const TITULO_DA_FALHA_DA_TAREFA = "Não foi possível carregar a Tarefa.";

/**
 * O título da aba de um estado público ("Formulário indisponível · N1 Digital"). Na falha, o nome do que não abriu
 * ("Formulário · N1 Digital", "Tarefa · N1 Digital"); o caso bom continua com o nome do Formulário ou da Tarefa.
 */
export function tituloDaAbaPublica(texto: string): string {
  return `${texto} · ${MARCA}`;
}
