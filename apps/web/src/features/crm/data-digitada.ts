/**
 * A DATA COMO SE DIGITA NO BRASIL (DD/MM/AAAA), a mesma nos formulários do CRM.
 *
 * Nasceu no Novo Negócio (a data prevista de fechamento) e, na segunda passada
 * (U-111), passou a valer também para a Data de nascimento do Contato, que era o
 * campo nativo `type="date"`: dois jeitos de digitar a mesma coisa em duas telas
 * vizinhas. O formulário guarda o texto digitado; a api recebe o dia civil
 * (`AAAA-MM-DD`), convertido no envio.
 */

export const MENSAGEM_DA_DATA = "Use uma data válida (DD/MM/AAAA).";

/** "DD/MM/AAAA" → "AAAA-MM-DD"; "AAAA-MM-DD" passa; o resto é `undefined`. O domínio confere se o dia existe. */
export function dataDigitadaParaCivil(texto: string): string | undefined {
  const limpo = texto.trim();
  const brasileira = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(limpo);
  if (brasileira) return `${brasileira[3]}-${brasileira[2]}-${brasileira[1]}`;
  return /^\d{4}-\d{2}-\d{2}$/.test(limpo) ? limpo : undefined;
}

/** "AAAA-MM-DD" → "DD/MM/AAAA", o jeito de digitar do Brasil (o valor que o formulário de edição abre). */
export function civilParaDataDigitada(data: string): string {
  const [ano, mes, dia] = data.split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data;
}

/** O dia civil existe no calendário ("2026-02-30" não existe). */
export function diaCivilExiste(civil: string): boolean {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(civil);
  if (!partes) return false;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
}
