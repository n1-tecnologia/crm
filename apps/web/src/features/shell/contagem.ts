/**
 * Fechamento · Frente D (U-064, a varredura final de redação) — a contagem em pt-BR: o número no formato do
 * Locale e a palavra que concorda com ele. "1 Tarefa", "19 Conversas", "33.835 registros", "0 Equipes".
 *
 * SÓ 1 (e -1) É SINGULAR. Não é o `Intl.PluralRules("pt-BR")`: pela CLDR do português, a categoria "one" é a da
 * parte inteira 0 ou 1, então ele devolve "one" para 0, 0,5 e 1,5 ("0 Equipe", "1,5 hora"). O pente fino quer
 * "0 Equipes" (o zero no plural, como se fala), e a mesma regra vale para quem resolve o plural de máquina do
 * domínio ("2 Tarefa(s)", `texto-do-dominio.ts`): as duas contas usam `ehSingular`.
 *
 * Módulo sem import nenhum, de propósito: o barril (`features/shell/ui.tsx`) reexporta daqui, e as páginas
 * públicas importam o barril. `format.ts` reexporta o mesmo (e dá o `fmt.contagem` preso ao Locale do Espaço de
 * Trabalho), mas puxa rótulos do domínio (`operations/canais`, que traz `derive`): reexportado de lá, o barril
 * levaria o domínio às páginas públicas.
 *
 * Dentro de componente, prefira `useFormat().contagem` (o Locale do Espaço); fora (um `.ts` puro, um Server
 * Component, um texto montado longe do React), estas funções, com o pt-BR como padrão.
 */

/** O idioma de quem não tem o Locale do Espaço à mão: o produto fala pt-BR. */
export const IDIOMA_PADRAO = "pt-BR";

const formatadores = new Map<string, Intl.NumberFormat>();

/** Um `Intl.NumberFormat` por idioma, criado uma vez: uma tabela densa formata o mesmo número sessenta vezes. */
function formatadorDeNumero(locale: string): Intl.NumberFormat {
  let formatador = formatadores.get(locale);
  if (!formatador) {
    formatador = new Intl.NumberFormat(locale);
    formatadores.set(locale, formatador);
  }
  return formatador;
}

/** A palavra no singular só para 1 e -1; 0, 2, 1,5 e o resto pedem o plural (ver o topo: não é a CLDR). */
export function ehSingular(valor: number): boolean {
  return Math.abs(valor) === 1;
}

/** A palavra que concorda com `valor`, sem o número: `concordar(n, "está", "estão")`, `concordar(n, "Tarefa", "Tarefas")`. */
export function concordar(valor: number, singular: string, plural: string): string {
  return ehSingular(valor) ? singular : plural;
}

/** O número como se escreve no idioma ("1.234", "-1.234,5" em pt-BR), pelo `Intl.NumberFormat`. */
export function formatarNumero(valor: number, locale: string = IDIOMA_PADRAO): string {
  return formatadorDeNumero(locale).format(valor);
}

/** "1 Tarefa", "19 Conversas", "33.835 registros", "0 Equipes": o número formatado e a palavra que concorda com ele. */
export function contagem(valor: number, singular: string, plural: string, locale: string = IDIOMA_PADRAO): string {
  return `${formatarNumero(valor, locale)} ${concordar(valor, singular, plural)}`;
}
