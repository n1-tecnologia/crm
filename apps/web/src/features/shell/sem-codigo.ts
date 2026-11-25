/**
 * WP6a (U-138, no que é da IA, das Ferramentas e dos Painéis) — a frase que
 * chega do domínio (a recusa de uma operação, o motivo de um controle
 * desligado) ainda carrega o código interno da regra entre parênteses:
 * "(RN-AGE-07)", "(INV-AGE-11)", "(B94)", "(7.7)", "(24, 12.1)". É vocabulário
 * de quem escreveu a regra, não de quem lê a tela. O domínio é outra camada (as
 * recusas da Estrutura já saíram de lá, `recusas-sem-codigo.test.ts`); até as
 * da IA saírem também, a tela tira o código na hora de mostrar.
 *
 * Mora na casca (e sai pelo barril, `features/shell/ui`) desde a fusão do WP6a
 * com o WP6b: o mesmo Registro de Atividade aparecia limpo na ficha da IA e com
 * "(RN-GRP-04)" na Auditoria das Configurações, que agora também passa por aqui.
 *
 * Só o parêntese cujo conteúdo é INTEIRO código sai: "(v2)", "(3 itens)" e
 * "(a publicada)" ficam. A seção tem um ou dois dígitos depois de cada ponto
 * ("(7.5)", "(12.1)"): o número com o ponto do milhar ("(1.024)") fica.
 */

const CODIGO = String.raw`(?:(?:RN|INV|DO)-[A-Z]+-\d+[a-z]?|F\d+-D-\d+|D-\d+-\d+|B\d{1,3}[a-z]?|D\d{1,2}|[A-Z]\d{2,3}[a-z]?|[A-Z]\d{1,2}(?:\.\d{1,2})+|\d{1,2}(?:\.\d{1,2})+)`;

const PARENTESES_DE_CODIGO = [
  // (RN-HAB-02) · (INV-ATV-05, INV-COM-01) · (RN-AGE-06, D8) · (B94) · (A9.3) · (7.5) · (7.5.6)
  // · (C40) · (T13) · (D-15-12) · (F14-D-05): uma letra com dois ou três dígitos e as decisões das fases
  new RegExp(String.raw`[ \t]*\(\s*${CODIGO}(?:\s*(?:,|;| e )\s*${CODIGO})*\s*\)`, "g"),
  // (24, 12.1) · (18, 7.4) · (24, 6): documento e seção da especificação
  /[ \t]*\(\s*\d{1,2}\s*,\s*\d{1,2}(?:\.\d{1,2})*\s*\)/g,
];

export function semCodigoDeRegra(frase: string): string {
  let limpa = frase;
  for (const padrao of PARENTESES_DE_CODIGO) limpa = limpa.replace(padrao, "");
  return limpa;
}

/** O mesmo, num motivo opcional (o `disabledReason` que pode não existir). */
export const motivoSemCodigo = (motivo: string | undefined): string | undefined => (motivo === undefined ? undefined : semCodigoDeRegra(motivo));

/**
 * O Registro de Atividade com o `detail` sem o código: o domínio grava no registro a
 * frase com a regra ("…a partir da publicada (DO-FLW-03)."), e a ficha a mostra.
 */
export function atividadesSemCodigo<T extends { readonly detail?: string }>(registros: readonly T[]): T[] {
  return registros.map((registro) => (registro.detail ? { ...registro, detail: semCodigoDeRegra(registro.detail) } : registro));
}
