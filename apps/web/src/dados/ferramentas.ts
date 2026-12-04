/**
 * Os gestos de Grupo que mexem no WhatsApp (Sessão 6, 6.4.1): rotas REST de `apps/api` (`/ferramentas/grupos…`), não
 * `run()`. Com `run()`, a tela calcularia o grupo e mandaria ao servidor a resposta do WhatsApp; agora quem fala com o
 * WhatsApp é a api, e a tela só pede. Depois de cada gesto a tela relê o estado (`rehidratar`): o Grupo mora em
 * `plataforma.registros` e chega pelo `GET /estado`.
 *
 * O envelope é o do CRM (`{ ok: true, dados }`, a recusa em `ErroDeApi`). `dados.avisos` traz o que o WhatsApp não fez
 * quando fez só parte (a foto, um administrador, uma configuração).
 *
 * A Mensagem ao Grupo (6.6.5) é a exceção: a Conversa de grupo mora em `plataforma.conversas`, então depois de enviar a tela
 * invalida as chaves de Conversas e de Mensagens do CRM, não o estado.
 */

import type { ConfiguracoesDoGrupo, Id, PapelDoCanal } from "@n1/dominio";
import type { ImagemDoGrupo } from "@n1/dominio/operations";
import type { Conversa } from "@n1/dominio/crm/conversas";
import type { Mensagem } from "@n1/dominio/crm/mensagens";
import { chamarCrm, invalidarCrm } from "./crm/cliente-crm";

interface Envelope<T> {
  readonly ok: true;
  readonly dados: T;
}

/** O que todo gesto devolve: o valor da operação (recortado para o Membro) e os avisos do WhatsApp. */
export interface RespostaDoGestoDeGrupo<V> {
  readonly value: V;
  readonly avisos: readonly string[];
}

/** As Configurações que a Evolution muda: a aprovação de entrada não tem rota nela (6.1.2). */
export type ConfiguracoesEditaveis = Partial<Omit<ConfiguracoesDoGrupo, "administradoresAprovamEntrada">>;

export interface NovoGrupoNoWhatsapp {
  readonly canalId: Id;
  readonly nome: string;
  readonly descricao?: string;
  readonly configuracoes?: ConfiguracoesEditaveis;
  readonly participantesIniciaisContactIds?: readonly Id[];
  readonly administradoresContactIds?: readonly Id[];
  readonly contatoCriadorId?: Id;
  readonly foto?: ImagemDoGrupo;
  readonly capa?: ImagemDoGrupo;
  readonly captacao?: { readonly estado?: "ativa" | "inativa"; readonly limiteDeCliques?: number; readonly tetoDeCaptacao?: number };
}

export interface NaoAdicionado {
  readonly contactId: Id;
  readonly motivo: string;
}

/** Um grupo do número como "Importar grupos" o lista. */
export interface GrupoNoWhatsapp {
  readonly identificadorExterno: string;
  readonly nome: string;
  readonly participantes: number;
  readonly papelDoCanal: PapelDoCanal;
  /** O Grupo da plataforma que já espelha este (importar de novo duplicaria). */
  readonly grupoId?: Id;
}

const dadosDe = async <T>(promessa: Promise<Envelope<T>>): Promise<T> => (await promessa).dados;
const doGrupo = (grupoId: Id) => `/ferramentas/grupos/${encodeURIComponent(grupoId)}`;
const daParticipacao = (grupoId: Id, participacaoId: Id) => `${doGrupo(grupoId)}/participantes/${encodeURIComponent(participacaoId)}`;

export function criarGrupoNoWhatsapp(
  entrada: NovoGrupoNoWhatsapp,
): Promise<RespostaDoGestoDeGrupo<{ readonly grupo: { readonly id: Id } }> & { readonly naoAdicionados: readonly Id[] }> {
  return dadosDe(chamarCrm("/ferramentas/grupos", { method: "POST", corpo: entrada }));
}

export function listarGruposNoWhatsapp(canalId: Id): Promise<{ readonly grupos: readonly GrupoNoWhatsapp[] }> {
  return dadosDe(chamarCrm(`/ferramentas/canais/${encodeURIComponent(canalId)}/grupos-no-whatsapp`));
}

export function importarGruposDoWhatsapp(canalId: Id, grupos: readonly string[]): Promise<RespostaDoGestoDeGrupo<{ readonly importados: readonly unknown[]; readonly jaExistiam: number }>> {
  return dadosDe(chamarCrm(`/ferramentas/canais/${encodeURIComponent(canalId)}/importar-grupos`, { method: "POST", corpo: { grupos } }));
}

export function sincronizarGrupoNoWhatsapp(grupoId: Id): Promise<RespostaDoGestoDeGrupo<unknown>> {
  return dadosDe(chamarCrm(`${doGrupo(grupoId)}/sincronizar`, { method: "POST" }));
}

export function editarGrupoNoWhatsapp(
  grupoId: Id,
  mudanca: { readonly nome?: string; readonly descricao?: string; readonly configuracoes?: ConfiguracoesEditaveis },
): Promise<RespostaDoGestoDeGrupo<unknown>> {
  return dadosDe(chamarCrm(doGrupo(grupoId), { method: "PATCH", corpo: mudanca }));
}

export function adicionarParticipantesNoWhatsapp(
  grupoId: Id,
  entrada: { readonly contactIds: readonly Id[]; readonly comoAdministrador?: boolean },
): Promise<RespostaDoGestoDeGrupo<{ readonly adicionados: readonly unknown[]; readonly jaEstavam: number; readonly naoAdicionados: readonly NaoAdicionado[] }>> {
  return dadosDe(chamarCrm(`${doGrupo(grupoId)}/participantes`, { method: "POST", corpo: entrada }));
}

export function removerParticipanteNoWhatsapp(grupoId: Id, participacaoId: Id): Promise<RespostaDoGestoDeGrupo<unknown>> {
  return dadosDe(chamarCrm(daParticipacao(grupoId, participacaoId), { method: "DELETE" }));
}

export function mudarPapelNoWhatsapp(grupoId: Id, participacaoId: Id, papel: "administrador" | "membro"): Promise<RespostaDoGestoDeGrupo<unknown>> {
  return dadosDe(chamarCrm(`${daParticipacao(grupoId, participacaoId)}/${papel === "administrador" ? "promover" : "rebaixar"}`, { method: "POST" }));
}

export function regenerarLinkNoWhatsapp(grupoId: Id): Promise<RespostaDoGestoDeGrupo<unknown>> {
  return dadosDe(chamarCrm(`${doGrupo(grupoId)}/link/regenerar`, { method: "POST" }));
}

export function enviarConvitesDoGrupo(
  grupoId: Id,
  contactIds: readonly Id[],
): Promise<RespostaDoGestoDeGrupo<unknown> & { readonly enviados: readonly Id[]; readonly falhas: readonly NaoAdicionado[] }> {
  return dadosDe(chamarCrm(`${doGrupo(grupoId)}/convites`, { method: "POST", corpo: { contactIds } }));
}

export function sairDoGrupoNoWhatsapp(grupoId: Id, entendiIrreversivel: boolean): Promise<RespostaDoGestoDeGrupo<unknown>> {
  return dadosDe(chamarCrm(`${doGrupo(grupoId)}/sair`, { method: "POST", corpo: entendiIrreversivel ? { entendiIrreversivel: true } : {} }));
}

/**
 * `POST /ferramentas/grupos/:id/mensagens`: a api confere a regra do Grupo, grava a Mensagem pendente na Conversa do Grupo
 * (a primeira Mensagem a cria) e a põe na fila de saída, que a entrega ao grupo no WhatsApp.
 */
export async function enviarMensagemAoGrupo(grupoId: Id, conteudo: string): Promise<{ readonly conversa: Conversa; readonly mensagem: Mensagem }> {
  const dados = await dadosDe(
    chamarCrm<Envelope<{ readonly conversa: Conversa; readonly mensagem: Mensagem }>>(`${doGrupo(grupoId)}/mensagens`, { method: "POST", corpo: { conteudo } }),
  );
  await Promise.all([invalidarCrm("/mensagens"), invalidarCrm("/conversas")]);
  return dados;
}
