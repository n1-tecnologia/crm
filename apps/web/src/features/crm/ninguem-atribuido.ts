/**
 * Fechamento · Frente D2 (U-064): a Conversa sem Atribuído se diz "Ninguém atribuído", igual em todo lugar (o
 * escopo e o título da Caixa, o seletor do Atribuído na Conversa e na Conversa de Grupo, a página da Fila). O
 * termo do glossário é Atribuído (quem conduz a Conversa), e "Sem Atribuído" não é português; a frase é a que a
 * ficha da Tarefa conversacional já usava (`features/estrutura/tarefa-completa.tsx`). No meio da frase vai em
 * minúscula: "Conversas sem ninguém atribuído", "as Conversas ficam sem ninguém atribuído".
 *
 * Módulo sem import: a página da Conversa e a Conversa de Grupo o leem sem puxar a lista da Caixa (e os testes que
 * trocam a lista por um falso continuam valendo).
 */
export const NINGUEM_ATRIBUIDO = "Ninguém atribuído";
