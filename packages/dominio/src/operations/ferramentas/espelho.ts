/**
 * Sessão 6 (6.3.1, 6.6): como o que o WhatsApp RESPONDEU vira Grupo e Participações. As Ferramentas deixaram de
 * inventar o Identificador externo, o Link de convite e a lista de participantes: quem fala com o provedor é a api, e
 * ela entrega a resposta (`GrupoDoProvedor`) à operação, que só a grava.
 *
 * As comparações de número e de participante moram em `participantes-do-provedor.ts` (com e sem o nono dígito, e o
 * identificador interno `…@lid` de quem o WhatsApp esconde o telefone).
 */

import type { Canal } from "../../crm/canais";
import type { DataState } from "../../state";
import type { CrmDasFerramentas, Grupo, GrupoDoProvedor, OrigemDaParticipacao, PapelDoCanal, ParticipacaoDeGrupo, ParticipanteDoProvedor, Sincronizacao } from "../../types";
import { participacoesVigentes } from "../../derive-ferramentas";
import { canalPeloNumeroNoCrm } from "./permissoes";
import { abrirParticipacao, contatoJaResolvido, encerrarParticipacao, resolverOuCriarContato, SEM_CONTATO_DO_PARTICIPANTE } from "./participacoes";
import { ehOMesmoParticipante, identificadorGravado, mesmoNumero, papelDoCanalNoProvedor, participantesAEntrar } from "./participantes-do-provedor";

export { ehIdentificadorInterno, ehOMesmoParticipante, identificadorGravado, mesmoNumero, papelDoCanalNoProvedor, participanteDoCanal, participantesAEntrar } from "./participantes-do-provedor";

/** A Sincronização que o Papel do Canal dá (RN-GRP-05): só o administrador administra. */
export function sincronizacaoPeloPapel(papel: PapelDoCanal, momento: string): Sincronizacao {
  if (papel === "administrador") return { estado: "sincronizado", conferidoEm: momento, papelDoCanal: "administrador" };
  if (papel === "participante") return { estado: "semPrivilegio", conferidoEm: momento, papelDoCanal: "participante", detalhe: "O número é participante: só sincronizar e sair." };
  return { estado: "inacessivel", conferidoEm: momento, papelDoCanal: "ausente", detalhe: "O número não está mais no grupo." };
}

/** Todo número que precisa de Contato existe no que o servidor leu? Conferido ANTES de mexer no estado. */
export function recusaDeContatosDoEspelho(participantes: readonly ParticipanteDoProvedor[], crm: CrmDasFerramentas | undefined): string | undefined {
  for (const p of participantes) {
    if (p.numero === undefined) continue;
    if (canalPeloNumeroNoCrm(crm, p.numero)) continue;
    if (!contatoJaResolvido(crm, p.numero)) return SEM_CONTATO_DO_PARTICIPANTE;
  }
  return undefined;
}

export interface ResultadoDoEspelho {
  /** As Participações abertas agora (gente que o provedor mostra e a plataforma não tinha). */
  readonly abertas: readonly ParticipacaoDeGrupo[];
  /** As encerradas (gente que a plataforma tinha e o provedor não mostra mais). */
  readonly encerradas: readonly ParticipacaoDeGrupo[];
  /** As que só trocaram de Papel. */
  readonly papeisMudados: number;
}

/**
 * Espelha as Participações do Grupo no que o provedor mostrou: abre as de quem chegou (com Contato pelo número, como
 * "É o Canal" quando o número é de outro Canal do Espaço, ou só com o identificador interno), encerra as de quem sumiu
 * (estimadas: o momento é o da conferência) e acerta os Papéis. A Participação do próprio Canal segue `papelDoCanal`.
 *
 * Quem chama confere ANTES `recusaDeContatosDoEspelho`: aqui um Contato não resolvido seria erro de programação.
 */
export function espelharParticipacoes(
  state: DataState,
  grupo: Grupo,
  remoto: GrupoDoProvedor,
  canal: Canal,
  input: { readonly origem: OrigemDaParticipacao; readonly momento: string; readonly detalheDoContato: string; readonly encerrarAusentes: boolean },
  crm: CrmDasFerramentas | undefined,
): ResultadoDoEspelho {
  const abertas: ParticipacaoDeGrupo[] = [];
  const encerradas: ParticipacaoDeGrupo[] = [];
  let papeisMudados = 0;
  const base = { origem: input.origem, at: input.momento, estimada: true, doProvedor: true } as const;

  // O próprio Canal: participa enquanto o provedor o mostra (administrador ou participante).
  const papelDoCanal = papelDoCanalNoProvedor(remoto, canal);
  const doCanal = participacoesVigentes(grupo).find((p) => p.canalParticipanteId === canal.id);
  if (papelDoCanal === "ausente") {
    if (doCanal) {
      encerrarParticipacao(grupo, doCanal, { causa: "desconhecida", at: input.momento, estimada: true });
      encerradas.push(doCanal);
    }
  } else if (!doCanal) {
    const r = abrirParticipacao(state, grupo, { ...base, canalParticipanteId: canal.id, identificadorExterno: canal.identificadorExterno, papel: papelDoCanal === "administrador" ? "administrador" : "membro" });
    if (!("erro" in r) && r.nova) abertas.push(r.participacao);
  } else {
    const papel = papelDoCanal === "administrador" ? "administrador" : "membro";
    if (doCanal.papel !== papel) {
      doCanal.papel = papel;
      papeisMudados += 1;
    }
  }

  // Quem já estava: acerta o Papel; quem sumiu: encerra.
  const outros = remoto.participantes.filter((p) => !(p.numero !== undefined && mesmoNumero(p.numero, canal.identificadorExterno)));
  for (const vigente of participacoesVigentes(grupo)) {
    if (vigente.canalParticipanteId === canal.id) continue;
    const noProvedor = outros.find((p) => ehOMesmoParticipante(vigente, p));
    if (!noProvedor) {
      if (input.encerrarAusentes) {
        encerrarParticipacao(grupo, vigente, { causa: "desconhecida", at: input.momento, estimada: true });
        encerradas.push(vigente);
      }
      continue;
    }
    if (vigente.papel !== noProvedor.papel) {
      vigente.papel = noProvedor.papel;
      papeisMudados += 1;
    }
  }

  // Quem chegou.
  for (const p of participantesAEntrar(grupo, remoto, canal)) {
    const identificadorExterno = identificadorGravado(p);
    const outroCanal = p.numero !== undefined ? canalPeloNumeroNoCrm(crm, p.numero) : undefined;
    if (outroCanal) {
      const r = abrirParticipacao(state, grupo, { ...base, canalParticipanteId: outroCanal.id, identificadorExterno, papel: p.papel });
      if (!("erro" in r) && r.nova) abertas.push(r.participacao);
      continue;
    }
    if (p.numero === undefined) {
      const r = abrirParticipacao(state, grupo, { ...base, identificadorExterno, papel: p.papel });
      if (!("erro" in r) && r.nova) abertas.push(r.participacao);
      continue;
    }
    const contato = resolverOuCriarContato(state, p.numero, input.detalheDoContato, crm);
    if ("erro" in contato) throw new Error(`espelharParticipacoes: ${contato.erro} Confira antes com recusaDeContatosDoEspelho.`);
    const r = abrirParticipacao(state, grupo, { ...base, contactId: contato.id, identificadorExterno, papel: p.papel });
    if (!("erro" in r) && r.nova) abertas.push(r.participacao);
  }
  return { abertas, encerradas, papeisMudados };
}

