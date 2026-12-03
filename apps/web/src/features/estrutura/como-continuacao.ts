/**
 * Fechamento · Frente A (revisão) — a frase do transporte depois de dois-pontos, numa regra só: "Não deu para
 * confirmar a última alteração: o servidor demorou demais para responder." (saía "…: O servidor…", com maiúscula
 * depois dos dois-pontos, enquanto o aviso da criação já baixava a inicial). Usada pelo aviso da criação não
 * confirmada, pelo aviso da alteração incerta da página da Lista e pelo relatório do lote.
 *
 * Tira o ponto final (quem emenda põe o seu) e baixa a inicial, menos a de uma sigla ("API fora do ar" continua).
 */
export function comoContinuacao(frase: string): string {
  const semPonto = frase.trim().replace(/[.!?…]+$/u, "");
  if (/^\p{Lu}{2}/u.test(semPonto)) return semPonto;
  return semPonto.charAt(0).toLocaleLowerCase("pt-BR") + semPonto.slice(1);
}
