/**
 * Sessão 6: os participantes como o WhatsApp os mostra, comparados aos da plataforma. Folha de `espelho.ts` e de
 * `participacoes.ts` (que não podem se importar em círculo): só tipos, a normalização de número e as derivações.
 *
 * O mesmo celular brasileiro chega com e sem o nono dígito (4.4.3), e nos grupos novos o WhatsApp esconde o telefone e
 * manda só o identificador interno (`…@lid`): esse participante é reconhecido pelo identificador, nunca pelo número.
 */

import type { Canal } from "../../crm/canais";
import { variantesDoNumeroBrasileiro } from "../../crm/normalizacao";
import type { Grupo, GrupoDoProvedor, PapelDoCanal, ParticipacaoDeGrupo, ParticipanteDoProvedor } from "../../types";
import { participacoesVigentes } from "../../derive-ferramentas";

const soDigitos = (valor: string): string => valor.replace(/\D/g, "");

/** O identificador interno do WhatsApp (`…@lid`): não é telefone, e seus dígitos nunca casam com um número. */
export const ehIdentificadorInterno = (valor: string): boolean => valor.trim().toLowerCase().endsWith("@lid");

/** Dois números são o mesmo celular? Compara as formas com e sem o nono dígito (4.4.3). */
export function mesmoNumero(a: string, b: string): boolean {
  if (ehIdentificadorInterno(a) || ehIdentificadorInterno(b)) return false;
  const da = soDigitos(a);
  const db = soDigitos(b);
  if (da === "" || db === "") return false;
  if (da === db) return true;
  const variantesDeA = variantesDoNumeroBrasileiro(da).map(soDigitos);
  return variantesDeA.includes(db);
}

/** O que a Participação guarda do participante: o número quando o provedor o revela, senão o identificador interno. */
export const identificadorGravado = (p: Pick<ParticipanteDoProvedor, "identificador" | "numero">): string => p.numero ?? p.identificador;

/** A Participação é deste participante? Pelo identificador do provedor, ou pelo número (com e sem o nono dígito). */
export function ehOMesmoParticipante(participacao: Pick<ParticipacaoDeGrupo, "identificadorExternoDoParticipante">, alvo: { readonly identificador?: string; readonly numero?: string }): boolean {
  const gravado = participacao.identificadorExternoDoParticipante;
  if (alvo.identificador !== undefined && gravado === alvo.identificador) return true;
  if (alvo.numero !== undefined && mesmoNumero(gravado, alvo.numero)) return true;
  if (alvo.identificador !== undefined && !ehIdentificadorInterno(alvo.identificador) && mesmoNumero(gravado, alvo.identificador)) return true;
  return false;
}

/** O participante do provedor que é o próprio Canal (pelo número do Canal). */
export function participanteDoCanal(grupo: GrupoDoProvedor, canal: Pick<Canal, "identificadorExterno">): ParticipanteDoProvedor | undefined {
  return grupo.participantes.find((p) => p.numero !== undefined && mesmoNumero(p.numero, canal.identificadorExterno));
}

/** O Papel do Canal no grupo: o que o provedor disse, senão o do número do Canal entre os participantes. */
export function papelDoCanalNoProvedor(grupo: GrupoDoProvedor, canal: Pick<Canal, "identificadorExterno">): PapelDoCanal {
  if (grupo.papelDoCanal) return grupo.papelDoCanal;
  const doCanal = participanteDoCanal(grupo, canal);
  if (!doCanal) return "ausente";
  return doCanal.papel === "administrador" ? "administrador" : "participante";
}

/**
 * Os participantes do provedor que não são o próprio Canal e que ainda não têm Participação vigente. Base de
 * `numerosAResolver` (o servidor resolve os Contatos deles antes) e de `espelharParticipacoes`: as duas leituras não
 * podem divergir sobre quem entra.
 */
export function participantesAEntrar(grupo: Pick<Grupo, "participacoes"> | undefined, remoto: GrupoDoProvedor, canal: Pick<Canal, "identificadorExterno">): ParticipanteDoProvedor[] {
  const vigentes = grupo ? participacoesVigentes(grupo as Grupo) : [];
  return remoto.participantes.filter(
    (p) => !(p.numero !== undefined && mesmoNumero(p.numero, canal.identificadorExterno)) && !vigentes.some((v) => ehOMesmoParticipante(v, p)),
  );
}
