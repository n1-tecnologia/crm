"use client";

/**
 * O que o CRM novo ainda lê do store antigo: os Membros e o Papel de quem está
 * na sessão. Os ids de Membro são os mesmos de `plataforma.registros` (D-11),
 * então o Proprietário escolhido aqui é o que o backend valida.
 *
 * `usePodeNoCrm` só ESCONDE: a tela consulta a mesma `podeNoCrm` do domínio que
 * `apps/api` aplica, mas quem barra de verdade é o backend (D-14) — um botão
 * forçado no DevTools recebe 403.
 */

import type { SituacaoNegocio } from "@n1/dominio/crm/comum";
import { podeNoCrm, type AcaoCrm, type RecursoCrm } from "@n1/dominio/crm/permissoes";
import { useCurrentMember, useData } from "@/dados/store";
import { limparMotivoDoDominio } from "@/features/shell/texto-do-dominio";

/**
 * Os Membros `ativo` do Espaço, para o seletor de Proprietário (D-11). Nunca pendentes nem removidos.
 *
 * Fechamento · Frente B (U-124): `email` é o e-mail que o estado conhece do Membro, o do convite
 * (`invitedIdentity`). O Membro que aceitou o convite o perde (B27: o e-mail passa a ser o da conta), então ele
 * costuma faltar; quem tem é o Membro de serviço e o que entrou sem aceite.
 */
export function useMembrosAtivos(): ReadonlyArray<{ readonly id: string; readonly nome: string; readonly email?: string }> {
  const membros = useData((data) => data.members);
  return membros
    .filter((membro) => membro.state === "ativo")
    .map((membro) => ({ id: membro.id, nome: membro.displayName, ...(membro.invitedIdentity ? { email: membro.invitedIdentity.value } : {}) }));
}

/**
 * O que a tela diz no lugar do nome quando o id não é de um Membro que o estado conhece, a MESMA frase em todo o CRM (o
 * Proprietário das listas, do cartão e das fichas, o autor da nota, o "registrado por" do consentimento, o "Configurado
 * por" do Canal e o Atribuído da Conversa e da Fila), nunca o travessão (U-064: o "—" sozinho não diz o que faltou). É a
 * frase das Integrações ("Configurada por") e do Criador da Automação. Não é "indisponível": esse é um valor da
 * Disponibilidade de atendimento do Membro (o glossário), que a página da Fila mostra ao lado de cada elegível.
 */
export const MEMBRO_NAO_ENCONTRADO = "Membro não encontrado";

/** O mesmo para o Agente que o estado não conhece (o Atribuído da Conversa e da Fila): nunca "indisponível", que é a Disponibilidade do Agente. */
export const AGENTE_NAO_ENCONTRADO = "Agente não encontrado";

/** O que a tela diz sem id nenhum: ninguém (o Proprietário é obrigatório no CRM novo, então só um registro fora do contrato chega aqui). */
export const NINGUEM = "Ninguém";

/** O nome do Membro, `MEMBRO_NAO_ENCONTRADO` quando o id é desconhecido e `NINGUEM` quando é ausente (nunca célula vazia nem "—"). */
export function useNomeDoMembro(): (id: string | null | undefined) => string {
  const membros = useData((data) => data.members);
  return (id) => (id ? (membros.find((membro) => membro.id === id)?.displayName ?? MEMBRO_NAO_ENCONTRADO) : NINGUEM);
}

/**
 * `undefined` quando o Membro da sessão pode; a frase de recusa, em português, quando não pode. Fechamento · Frente D2
 * (U-064): a frase sai PARA A TELA, sem o código da regra que o domínio grava nela ("(RN-FUN-17)", "(B35)"): todo
 * botão desligado e toda Dica que a leem ficam limpos, inclusive os que ainda não passavam por `motivoSemCodigo`.
 */
export function usePodeNoCrm(acao: AcaoCrm, recurso: RecursoCrm, contexto?: { readonly situacao?: SituacaoNegocio }): string | undefined {
  const membro = useCurrentMember();
  const base = useData((data) => data.roles.find((papel) => papel.id === membro?.roleId)?.base);
  return limparMotivoDoDominio(podeNoCrm(base, membro?.state, acao, recurso, contexto));
}
