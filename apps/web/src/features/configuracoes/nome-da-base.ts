/**
 * Fechamento · Frente D1 (U-064, a varredura de redação): o nome do Papel de sistema que é a BASE (o teto) de um
 * Papel personalizado, como a tela o escreve. As listas de Papel de Membros, da ficha do Membro, de Excluir Papel e de
 * Transferir propriedade diziam o código ("teto administrador", "teto membro"; o de Proprietário sairia sem acento),
 * enquanto Papéis dizia "teto Administrador". Agora todas leem daqui, com o termo do glossário.
 *
 * Módulo puro, sem JSX: Papéis (a página) e os diálogos de `features/configuracoes/` importam o mesmo par.
 */

import type { SystemRole } from "@n1/dominio";

/** O Papel de sistema pelo nome que a tela usa (o glossário escreve os quatro com maiúscula). */
export const NOME_DA_BASE: Readonly<Record<SystemRole, string>> = {
  proprietario: "Proprietário",
  administrador: "Administrador",
  membro: "Membro",
  convidado: "Convidado",
};

/** O nome da base; um código que a tabela não conhece sai como veio (nunca some). */
export function nomeDaBase(base: string): string {
  return NOME_DA_BASE[base as SystemRole] ?? base;
}

/** "teto Administrador": o detalhe de um Papel personalizado nas listas que escolhem Papel. */
export function tetoDoPapel(base: string): string {
  return `teto ${nomeDaBase(base)}`;
}
