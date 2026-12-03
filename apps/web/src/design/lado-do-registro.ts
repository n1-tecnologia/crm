/**
 * Fechamento · Frente D5 (U-064, revisão): um lado do "antes → depois" de um Registro de Atividade, como se lê.
 *
 * O domínio grava o lado que falta de três jeitos: ausente, texto vazio ou o próprio travessão (`?? "—"` em "Canal
 * publicador alterado", "Canal administrador alterado", "Tags alteradas" e "E-mail do convite alterado"). Os três dizem
 * "vazio", a palavra do Feed da Tarefa (`valorDoRegistro`): o travessão não volta à tela pela linha do Registro.
 *
 * O `design/` não importa de `features/` (é a camada de baixo): o `ActivityTimeline` e o Registro recolhido das fichas
 * (`features/shell/ficha.tsx`) leem a mesma regra daqui.
 */

/** A palavra do lado sem valor. */
export const LADO_VAZIO = "vazio";

/** O lado não tem valor: ausente, só espaços, ou o travessão que o domínio grava no lugar do nada. */
export function ladoSemValor(valor: string | undefined): boolean {
  if (valor === undefined) return true;
  const aparado = valor.trim();
  return aparado === "" || aparado === "—";
}

/** O lado como se lê: "vazio" quando não tem valor; senão, o valor como veio. */
export function textoDoLado(valor: string | undefined): string {
  return valor === undefined || ladoSemValor(valor) ? LADO_VAZIO : valor;
}
