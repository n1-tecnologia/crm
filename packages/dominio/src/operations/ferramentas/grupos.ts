/**
 * As Ferramentas do Canal sobre Grupos (24): criar, importar, sincronizar,
 * editar o espelhado (com efeito no provedor — RN-GRP-03), Captação (só da
 * plataforma — RN-GRP-02), Participantes, Pedidos de Entrada, ciclo de vida
 * (que nunca sai do grupo — RN-GRP-04), sair do Grupo, e enviar Mensagem ao
 * Grupo pela Conversa de grupo (RN-GRP-13).
 *
 * Sessão 6 (6.3.1): o domínio não fala com o WhatsApp. Cada Ferramenta externa tem duas metades:
 *   - `conferir…` valida tudo e devolve o que pedir ao provedor, SEM mexer no estado;
 *   - a operação grava o que o provedor RESPONDEU (`doProvedor`): o Identificador externo, o Link de convite, os
 *     participantes que de fato entraram. Nunca os inventa.
 * A api roda `conferir…`, chama a Evolution fora da transação e roda a operação dentro de `executar` (que confere tudo
 * de novo, contra o estado da transação). As recusas vêm de permissoes.ts, na mesma frase que a tela mostra no botão
 * desligado.
 */

import { fail, ok, type DataState, type OperationResult } from "../../state";
import type { Canal } from "../../crm/canais";
import { CRM_DAS_FERRAMENTAS_VAZIO, type ActorRef, type Captacao, type ConfiguracoesDoGrupo, type ConversaDeGrupo, type CrmDasFerramentas, type Grupo, type GrupoDoProvedor, type Id, type MensagemDeGrupo, type ParticipacaoDeGrupo, type PedidoDeEntrada } from "../../types";
import { conversaDoGrupo, participacoesVigentes, pedidosPendentes } from "../../derive-ferramentas";
import { memberActor, nextId, recordActivity, systemActor } from "../activity";
import { sendMessage } from "./conversa-de-grupo";
import { emitirEventoDeFerramentas } from "./automacoes";
import { capacidadesDeAtivosDoCanal, LIMITE_DE_GRUPOS_POR_ESPACO } from "./capacidades";
import { espelharParticipacoes, recusaDeContatosDoEspelho, sincronizacaoPeloPapel } from "./espelho";
import { abrirParticipacao, encerrarParticipacao, reconciliarGrupoDeAvisos, registrarNoGrupo, resolverOuCriarContato } from "./participacoes";
import { ehOMesmoParticipante, identificadorGravado, mesmoNumero, papelDoCanalNoProvedor, participantesAEntrar } from "./participantes-do-provedor";
import { canalNoCrm, canalPeloNumeroNoCrm, contatoNoCrm, nomeDoParticipanteNoCrm, recusaDeAdministracao, recusaDeCapacidade, recusaDeEnvioAoGrupo, recusaDeMembroAtivo, recusaDoCanal, recusaExternaNaComunidade, recusaExternaNoGrupo } from "./permissoes";

const now = (): string => new Date().toISOString();

export const CONFIGURACOES_PADRAO_DO_GRUPO: ConfiguracoesDoGrupo = {
  somenteAdministradoresEnviam: false,
  somenteAdministradoresEditamDados: true,
  administradoresAprovamEntrada: false,
  somenteAdministradoresAdicionamParticipantes: false,
};

const grupoPorId = (state: DataState, grupoId: Id): Grupo | undefined => state.grupos.find((g) => g.id === grupoId);

const gruposVivos = (state: DataState): number => state.grupos.filter((g) => g.lifecycle !== "naLixeira").length;

/**
 * INV-ATV-01 — o Identificador externo é único: o mesmo grupo do WhatsApp nunca vira dois Grupos, nem quando o antigo
 * está na lixeira (restaurar é o caminho de volta; importar de novo criaria um segundo).
 */
export const grupoPeloIdentificador = (state: DataState, identificadorExterno: string): Grupo | undefined =>
  state.grupos.find((g) => g.identificadorExterno === identificadorExterno);

/** RN-GRP-18 / C33 — o Limite é conferido ANTES de criar; a recusa diz a contagem. */
function recusaDeLimiteDeGrupos(state: DataState, aCriar = 1): string | undefined {
  const atual = gruposVivos(state);
  if (atual + aCriar > LIMITE_DE_GRUPOS_POR_ESPACO) {
    return `O Limite de ${LIMITE_DE_GRUPOS_POR_ESPACO} Grupos do Espaço de Trabalho seria excedido (${atual} existentes, ${aCriar} a criar).`;
  }
  return undefined;
}

function recusaDeNome(nome: string, limite: number): string | undefined {
  const n = nome.trim();
  if (!n) return "Dê um nome ao Grupo.";
  if (n.length > limite) return `O nome passa do limite do provedor (${limite} caracteres).`;
  return undefined;
}

/** O Grupo que a Ferramenta externa alcança: Membro ativo, Grupo existente e acessível pelo Canal administrador. */
function grupoParaFerramenta(state: DataState, actingMemberId: Id, grupoId: Id, exige: "administrador" | "participante", crm: CrmDasFerramentas | undefined): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  const externa = recusaExternaNoGrupo(state, grupo, exige, crm);
  if (externa) return fail(externa);
  return ok(grupo);
}

/** As capacidades do Canal que administra o Grupo (o Tipo, quando o Canal sumiu). */
const capacidadesDoGrupo = (grupo: Grupo, crm: CrmDasFerramentas | undefined) => {
  const canal = canalNoCrm(crm, grupo.canalId);
  return capacidadesDeAtivosDoCanal({ tipo: grupo.tipoDeCanal, provedor: canal?.provedor ?? null });
};

/** A Conversa de grupo espelha o nome (INV-GRP-05): o Identificador de grupo e o título seguem, salvo título editado à mão. */
function espelharNomeNaConversa(state: DataState, grupo: Grupo): void {
  const conversa = conversaDoGrupo(state, grupo);
  if (!conversa) return;
  if (conversa.groupIdentifier?.name === grupo.nome && (conversa.titleEdited || conversa.title === grupo.nome)) return;
  const indice = state.conversations.indexOf(conversa);
  state.conversations[indice] = { ...conversa, groupIdentifier: { externalId: conversa.groupIdentifier?.externalId ?? grupo.identificadorExterno ?? "", name: grupo.nome }, title: conversa.titleEdited ? conversa.title : grupo.nome };
}

// ── Criar e importar ───────────────────────────────────────────────────────

export interface CriarGrupoInput {
  readonly nome: string;
  readonly descricao?: string;
  readonly canalId: Id;
  readonly configuracoes?: Partial<ConfiguracoesDoGrupo>;
  readonly participantesIniciaisContactIds?: readonly Id[];
  readonly administradoresContactIds?: readonly Id[];
  /** C40 — o Contato que fica registrado como criador; entra como administrador. */
  readonly contatoCriadorId?: Id;
  /** A Foto do grupo (espelhada no provedor) — uma imagem já recortada em quadrado. */
  readonly foto?: ImagemDoGrupo;
  /** C41 — a Capa, só da plataforma — uma imagem já recortada em 3:1. */
  readonly capa?: ImagemDoGrupo;
  readonly comunidadeId?: Id;
  readonly captacao?: Partial<Captacao>;
}

/** Uma imagem escolhida na tela, já recortada e reduzida (`features/ferramentas/imagem-do-grupo.ts`). */
export interface ImagemDoGrupo {
  readonly nome: string;
  /** O conteúdo, como data URL de imagem. */
  readonly url: string;
  readonly tamanhoBytes: number;
}

/** O teto de uma imagem de Grupo depois de reduzida — folgado: a foto sai com ~100 KB. */
export const TETO_DA_IMAGEM_DO_GRUPO = 5 * 1024 * 1024;

function recusaDaImagem(imagem: ImagemDoGrupo | undefined, qual: "A foto" | "A capa"): string | undefined {
  if (!imagem) return undefined;
  if (!imagem.url.startsWith("data:image/")) return `${qual} precisa ser uma imagem (JPG, PNG ou WebP).`;
  if (imagem.tamanhoBytes > TETO_DA_IMAGEM_DO_GRUPO) return `${qual} passa de 5 MB.`;
  return undefined;
}

/** Um participante pedido ao provedor: o Contato, o número que o provedor procura e se entra administrando. */
export interface ParticipantePedido {
  readonly contactId: Id;
  readonly nome: string;
  readonly numero: string;
  readonly administrador: boolean;
}

/** O que pedir ao provedor para criar o grupo (6.3.1). */
export interface PedidoDeGrupoNovo {
  readonly canal: Canal;
  readonly nome: string;
  readonly descricao: string;
  readonly configuracoes: ConfiguracoesDoGrupo;
  readonly participantes: readonly ParticipantePedido[];
  readonly comunidade?: { readonly id: Id; readonly nome: string };
}

/** 24, 12.1 — a conferência de `criar Grupo`: tudo o que a operação recusaria, antes de o provedor criar qualquer coisa. */
export function conferirCriacaoDeGrupo(state: DataState, actingMemberId: Id, input: CriarGrupoInput, crm?: CrmDasFerramentas): OperationResult<PedidoDeGrupoNovo> {
  const noCrm = crm ?? CRM_DAS_FERRAMENTAS_VAZIO;
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const canalRecusa = recusaDoCanal(state, input.canalId, "gruposAdministraveis", noCrm);
  if (canalRecusa) return fail(canalRecusa, "canal");
  const canal = canalNoCrm(noCrm, input.canalId);
  if (!canal) return fail("Canal não encontrado.", "canal");
  const capacidades = capacidadesDeAtivosDoCanal(canal);
  const nomeRecusa = recusaDeNome(input.nome, capacidades.limiteDoNome);
  if (nomeRecusa) return fail(nomeRecusa, "nome");
  if ((input.descricao?.length ?? 0) > capacidades.limiteDaDescricao) return fail(`A descrição passa do limite do provedor (${capacidades.limiteDaDescricao} caracteres).`, "descricao");
  const limite = recusaDeLimiteDeGrupos(state);
  if (limite) return fail(limite);
  const fotoRecusa = recusaDaImagem(input.foto, "A foto");
  if (fotoRecusa) return fail(fotoRecusa, "foto");
  const capaRecusa = recusaDaImagem(input.capa, "A capa");
  if (capaRecusa) return fail(capaRecusa, "capa");

  let comunidade: { id: Id; nome: string } | undefined;
  if (input.comunidadeId) {
    const c = state.comunidades.find((x) => x.id === input.comunidadeId);
    if (!c || c.lifecycle !== "ativo") return fail("A Comunidade escolhida não está ativa.", "comunidade");
    // Nascer vinculado é vincular (25, 12.1 → 12.2): a Comunidade precisa estar acessível e administrada pelo Canal.
    const externaNaComunidade = recusaExternaNaComunidade(state, c, "administrador", noCrm);
    if (externaNaComunidade) return fail(externaNaComunidade, "comunidade");
    if (c.canalId !== canal.id) return fail("A Comunidade é administrada por outro Canal (INV-COM-03).", "comunidade");
    const vinculados = state.grupos.filter((g) => g.comunidadeId === c.id && g.lifecycle !== "naLixeira").length;
    if (vinculados >= c.limiteDeGruposDoProvedor) return fail(`A Comunidade ${c.nome} está no limite de ${c.limiteDeGruposDoProvedor} Grupos.`, "comunidade");
    comunidade = { id: c.id, nome: c.nome };
  }

  // C40 — o Contato criador entra como administrador, como os escolhidos para administrar.
  const criador = input.contatoCriadorId ? [input.contatoCriadorId] : [];
  const administradores = new Set([...criador, ...(input.administradoresContactIds ?? [])]);
  const ids = [...new Set([...criador, ...(input.participantesIniciaisContactIds ?? []), ...(input.administradoresContactIds ?? [])])];
  const participantes: ParticipantePedido[] = [];
  for (const id of ids) {
    const contato = noCrm.contatos.find((c) => c.id === id && c.estado === "ativo");
    if (!contato) return fail("Um dos Contatos escolhidos não está ativo.", "participantes");
    if (!contato.whatsapp) return fail(`${contato.nome} não tem identidade de WhatsApp: o provedor não o encontra.`, "participantes");
    participantes.push({ contactId: contato.id, nome: contato.nome, numero: contato.whatsapp, administrador: administradores.has(contato.id) });
  }
  if (participantes.length === 0) return fail("Escolha ao menos um participante: o WhatsApp não cria grupo só com o número.", "participantes");
  if (participantes.length + 1 > capacidades.capacidadeDoGrupo) return fail(`Mais participantes do que a Capacidade do Grupo (${capacidades.capacidadeDoGrupo}).`, "participantes");

  return ok({
    canal,
    nome: input.nome.trim(),
    descricao: input.descricao?.trim() ?? "",
    configuracoes: { ...CONFIGURACOES_PADRAO_DO_GRUPO, ...input.configuracoes },
    participantes,
    ...(comunidade ? { comunidade } : {}),
  });
}

export interface GrupoCriado {
  readonly grupo: Grupo;
  /** Os Contatos pedidos que o provedor NÃO pôs no grupo (a privacidade da pessoa exige convite, número fora do WhatsApp…). */
  readonly naoAdicionados: readonly Id[];
}

/**
 * 24, 12.1 — Ferramenta `criar Grupo` (classe `externa`): o provedor criou; a plataforma grava o Identificador externo
 * e o Link de convite QUE ELE DEVOLVEU, a Sincronização `sincronizado` com o Canal administrador, Origem
 * `criadoPelaPlataforma` e Captação `ativa`. Só vira Participação quem o provedor mostra no grupo; quem foi pedido e
 * não está lá volta em `naoAdicionados` (o convite resolve).
 */
export function criarGrupo(state: DataState, actingMemberId: Id, input: CriarGrupoInput & { readonly doProvedor: GrupoDoProvedor }, crm?: CrmDasFerramentas): OperationResult<GrupoCriado> {
  const noCrm = crm ?? CRM_DAS_FERRAMENTAS_VAZIO;
  const conferido = conferirCriacaoDeGrupo(state, actingMemberId, input, noCrm);
  if (!conferido.ok) return conferido;
  const pedido = conferido.value;
  const remoto = input.doProvedor;
  if (!remoto?.identificadorExterno) return fail("O WhatsApp não devolveu o identificador do grupo.");
  if (grupoPeloIdentificador(state, remoto.identificadorExterno)) return fail("Este grupo do WhatsApp já está na plataforma.");

  const momento = now();
  const ator = memberActor(actingMemberId);
  const canal = pedido.canal;
  const grupo: Grupo = {
    id: nextId("grp"),
    workspaceId: state.workspace.id,
    createdBy: ator,
    createdAt: momento,
    lifecycle: "ativo",
    nome: remoto.nome.trim() || pedido.nome,
    tipoDeCanal: canal.tipo,
    identificadorExterno: remoto.identificadorExterno,
    canalId: canal.id,
    sincronizacao: { estado: "sincronizado", conferidoEm: momento, papelDoCanal: "administrador" },
    origemDeCriacao: "criadoPelaPlataforma",
    tagIds: [],
    fieldValues: [],
    comments: [],
    descricao: remoto.descricao.trim() || pedido.descricao,
    configuracoes: { ...pedido.configuracoes, ...remoto.configuracoes },
    ...(remoto.linkDeConvite ? { linkDeConvite: { endereco: remoto.linkDeConvite, estado: "valido" as const, validadoEm: momento } } : {}),
    capacidade: capacidadesDeAtivosDoCanal(canal).capacidadeDoGrupo,
    participacoes: [],
    pedidosDeEntrada: [],
    ...(pedido.comunidade ? { comunidadeId: pedido.comunidade.id, papelNaComunidade: "comum" as const, vinculadoAComunidadeEm: momento } : {}),
    captacao: { estado: "ativa", ...input.captacao },
    ...(input.contatoCriadorId ? { contatoCriadorId: input.contatoCriadorId } : {}),
  };
  // O próprio Canal é o primeiro participante — administrador, "É o Canal" (RN-GRP-11).
  abrirParticipacao(state, grupo, { canalParticipanteId: canal.id, identificadorExterno: canal.identificadorExterno, papel: "administrador", origem: "adicionado", at: momento, adicionadoPor: ator });
  const naoAdicionados: Id[] = [];
  for (const p of pedido.participantes) {
    const noGrupo = remoto.participantes.find((r) => r.numero !== undefined && mesmoNumero(r.numero, p.numero));
    if (!noGrupo) {
      naoAdicionados.push(p.contactId);
      continue;
    }
    const r = abrirParticipacao(state, grupo, {
      contactId: p.contactId,
      identificadorExterno: identificadorGravado(noGrupo),
      // O Papel pedido vale: a api promove depois de criar (o WhatsApp cria todos como membros).
      papel: p.administrador || noGrupo.papel === "administrador" ? "administrador" : "membro",
      origem: "adicionado",
      at: momento,
      adicionadoPor: ator,
      doProvedor: true,
    });
    if ("erro" in r) return fail(r.erro, "participantes");
  }
  // As imagens viram Arquivos do Espaço de Trabalho (A8) só agora, com tudo
  // validado: uma recusa acima não deixa Arquivo solto.
  const arquivo = (imagem: ImagemDoGrupo): Id => {
    const id = nextId("fil");
    state.files.push({
      id,
      workspaceId: state.workspace.id,
      name: imagem.nome,
      mediaType: "image",
      sizeBytes: imagem.tamanhoBytes,
      createdBy: ator,
      createdAt: momento,
      url: imagem.url,
      // Sem upload autorizado por trás (a imagem vem como data URL): a
      // referência é o mesmo placeholder estável de `attachFile`, nunca o nome.
      objectKey: `legado/${id}`,
      state: "enviado",
    });
    return id;
  };
  if (input.foto) grupo.fotoFileId = arquivo(input.foto);
  if (input.capa) grupo.capaFileId = arquivo(input.capa);
  state.grupos.push(grupo);
  const nomeDoCriador = input.contatoCriadorId ? pedido.participantes.find((c) => c.contactId === input.contatoCriadorId) : undefined;
  registrarNoGrupo(state, grupo, {
    actor: ator,
    action: "Grupo criado",
    detail: [
      canal.nome,
      pedido.comunidade ? `na Comunidade ${pedido.comunidade.nome}` : undefined,
      nomeDoCriador ? `criador ${nomeDoCriador.nome}` : undefined,
      naoAdicionados.length > 0 ? `${naoAdicionados.length} não ${naoAdicionados.length === 1 ? "entrou" : "entraram"}: mande o convite` : undefined,
    ].filter((x) => x !== undefined).join(" · "),
  });
  for (const p of participacoesVigentes(grupo)) {
    if (p.contactId) emitirEventoDeFerramentas(state, { kind: "contatoEntrouNoGrupo", grupoId: grupo.id, contactId: p.contactId, participacaoId: p.id }, noCrm);
  }
  if (pedido.comunidade) reconciliarGrupoDeAvisos(state, pedido.comunidade.id, momento);
  return ok({ grupo, naoAdicionados }, grupo.id);
}

export interface EnvioDeConvite {
  /** Os Contatos que receberam o link. */
  readonly enviados: readonly Id[];
  /** Os que não receberam, cada um com o porquê (já está no Grupo, janela expirada…). */
  readonly falhas: ReadonlyArray<{ readonly contactId: Id; readonly motivo: string }>;
}

/** Um convite a mandar: para quem e com que texto. */
export interface ConviteAEnviar {
  readonly contactId: Id;
  readonly nome: string;
  readonly texto: string;
}

export interface PedidoDeEnvioDeConvite {
  readonly grupo: Grupo;
  readonly canalId: Id;
  readonly link: string;
  readonly convites: readonly ConviteAEnviar[];
  /** Quem ficou de fora já na conferência (já está no Grupo, sem WhatsApp…). */
  readonly falhas: ReadonlyArray<{ readonly contactId: Id; readonly motivo: string }>;
}

/**
 * ENVIAR O LINK DE CONVITE a Contatos (C40) — a conferência: o Grupo tem Link válido, o Canal alcança o provedor, e cada
 * Contato que não está no Grupo recebe um texto com o endereço. Quem manda é a api, numa Conversa 1:1 do CRM com cada
 * Contato (Sessão 6: a Mensagem sai pela mensageria, como qualquer resposta da Caixa); a entrada vem depois, quando a
 * pessoa abre o link (Participação com Origem `linkDeConvite`, pelo evento do provedor). A recusa de um não impede os
 * outros.
 */
export function conferirEnvioDeConvite(state: DataState, actingMemberId: Id, grupoId: Id, contactIds: readonly Id[], crm?: CrmDasFerramentas): OperationResult<PedidoDeEnvioDeConvite> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle !== "ativo") return fail("Este Grupo não está ativo.");
  const link = grupo.linkDeConvite;
  if (!link || link.estado === "invalido") return fail("O Grupo não tem Link de convite válido: regenere ou sincronize antes de enviar.", "link");
  if (!grupo.canalId) return fail("O Grupo não tem Canal administrador para enviar o link.", "canal");
  const canalRecusa = recusaDoCanal(state, grupo.canalId, "gruposAdministraveis", crm);
  if (canalRecusa) return fail(canalRecusa, "canal");
  const unicos = [...new Set(contactIds)];
  if (unicos.length === 0) return fail("Escolha ao menos um Contato para receber o link.", "contatos");

  const noGrupo = new Set(participacoesVigentes(grupo).map((p) => p.contactId).filter((id): id is Id => id !== undefined));
  const convites: ConviteAEnviar[] = [];
  const falhas: Array<{ readonly contactId: Id; readonly motivo: string }> = [];
  for (const contactId of unicos) {
    const contato = contatoNoCrm(crm, contactId);
    const nome = contato?.nome || "Contato";
    if (noGrupo.has(contactId)) {
      falhas.push({ contactId, motivo: `${nome} já está no Grupo.` });
      continue;
    }
    if (!contato || contato.estado !== "ativo") {
      falhas.push({ contactId, motivo: `${nome} não está ativo.` });
      continue;
    }
    if (!contato.whatsapp) {
      falhas.push({ contactId, motivo: `${nome} não tem WhatsApp.` });
      continue;
    }
    const primeiroNome = contato.nome.trim().split(/\s+/)[0];
    const texto = `${primeiroNome ? `Olá, ${primeiroNome}!` : "Olá!"} Você foi convidado para o grupo “${grupo.nome}” no WhatsApp. Para entrar, abra o link: ${link.endereco}`;
    convites.push({ contactId, nome, texto });
  }
  return ok({ grupo, canalId: grupo.canalId, link: link.endereco, convites, falhas });
}

/** O Registro de quem recebeu o convite: a api manda as Mensagens e depois grava isto. */
export function registrarEnvioDeConvite(state: DataState, actingMemberId: Id, grupoId: Id, enviados: readonly Id[], crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  const unicos = [...new Set(enviados)];
  if (unicos.length === 0) return ok(grupo);
  const nomes = unicos.map((id) => contatoNoCrm(crm, id)?.nome || id);
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Link de convite enviado", detail: `para ${nomes.join(", ")}` });
  return ok(grupo, grupo.id);
}

/**
 * Um Grupo novo a partir do que o provedor mostra (importar). Quem chama confere ANTES `recusaDeContatosDoEspelho`: uma
 * recusa no meio não deixa Grupo pela metade.
 */
function grupoImportado(state: DataState, canal: Canal, remoto: GrupoDoProvedor, ator: ActorRef, momento: string, crm: CrmDasFerramentas): Grupo {
  const papel = papelDoCanalNoProvedor(remoto, canal);
  const grupo: Grupo = {
    id: nextId("grp"),
    workspaceId: state.workspace.id,
    createdBy: ator,
    createdAt: momento,
    lifecycle: "ativo",
    nome: remoto.nome.trim() || remoto.identificadorExterno,
    tipoDeCanal: canal.tipo,
    identificadorExterno: remoto.identificadorExterno,
    canalId: canal.id,
    sincronizacao: sincronizacaoPeloPapel(papel, momento),
    origemDeCriacao: "importado",
    tagIds: [],
    fieldValues: [],
    comments: [],
    descricao: remoto.descricao.trim(),
    configuracoes: { ...CONFIGURACOES_PADRAO_DO_GRUPO, ...remoto.configuracoes },
    ...(papel === "administrador" && remoto.linkDeConvite ? { linkDeConvite: { endereco: remoto.linkDeConvite, estado: "valido" as const, validadoEm: momento } } : {}),
    capacidade: capacidadesDeAtivosDoCanal(canal).capacidadeDoGrupo,
    participacoes: [],
    pedidosDeEntrada: [],
    captacao: { estado: "inativa" },
  };
  espelharParticipacoes(state, grupo, remoto, canal, { origem: "importado", momento, detalheDoContato: `Importação do Grupo ${grupo.nome}`, encerrarAusentes: false }, crm);
  state.grupos.push(grupo);
  return grupo;
}

/** Os grupos do provedor sem repetição e que ainda não estão na plataforma. */
function gruposNovos(state: DataState, grupos: readonly GrupoDoProvedor[]): GrupoDoProvedor[] {
  const vistos = new Set<string>();
  return grupos.filter((g) => {
    if (!g.identificadorExterno || vistos.has(g.identificadorExterno) || grupoPeloIdentificador(state, g.identificadorExterno)) return false;
    vistos.add(g.identificadorExterno);
    return true;
  });
}

/**
 * 24, 12.1 — importar os grupos ESCOLHIDOS do número (Sessão 6: a pessoa marca quais entram; nada entra sem escolha).
 * `grupos` é o que o provedor mostra deles; os que já estão na plataforma não duplicam. Participações `importado`, o
 * Papel do Canal e Captação `inativa` até o Membro decidir (DO-GRP-05). O Limite é conferido antes.
 */
export function importarGruposDoCanal(
  state: DataState,
  actingMemberId: Id,
  canalId: Id,
  input: { readonly grupos: readonly GrupoDoProvedor[] },
  crm?: CrmDasFerramentas,
): OperationResult<{ readonly importados: Grupo[]; readonly jaExistiam: number }> {
  const noCrm = crm ?? CRM_DAS_FERRAMENTAS_VAZIO;
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const canalRecusa = recusaDoCanal(state, canalId, "gruposAdministraveis", noCrm);
  if (canalRecusa) return fail(canalRecusa, "canal");
  const canal = canalNoCrm(noCrm, canalId);
  if (!canal) return fail("Canal não encontrado.", "canal");
  const grupos = input?.grupos ?? [];
  if (grupos.length === 0) return fail("Escolha ao menos um grupo para importar.", "grupos");
  const novos = gruposNovos(state, grupos);
  const limite = recusaDeLimiteDeGrupos(state, novos.length);
  if (limite) return fail(limite);
  // 3.4.8 — todo Participante de Contato precisa estar resolvido ANTES de mexer no estado: a operação nunca inventa o id
  // (quem gera é o servidor) e uma recusa no meio não deixa Grupo pela metade.
  for (const remoto of novos) {
    const recusa = recusaDeContatosDoEspelho(participantesAEntrar(undefined, remoto, canal), noCrm);
    if (recusa) return fail(recusa);
  }

  const momento = now();
  const ator = memberActor(actingMemberId);
  const importados: Grupo[] = [];
  for (const remoto of novos) {
    const grupo = grupoImportado(state, canal, remoto, ator, momento, noCrm);
    registrarNoGrupo(state, grupo, { actor: ator, action: "Grupo importado", detail: `${canal.nome} · ${participacoesVigentes(grupo).length} participantes · Captação inativa até você ativá-la` });
    importados.push(grupo);
  }
  const jaExistiam = grupos.length - novos.length;
  recordActivity(state, { actor: ator, action: "Grupos importados do Canal", objectType: "channel", objectId: canal.id, objectName: canal.nome, detail: `${importados.length} novos, ${jaExistiam} já existiam` });
  return ok({ importados, jaExistiam });
}

/**
 * Sessão 6 (6.6.1) — o provedor avisou de um grupo novo do número. Só entra sozinho o grupo que o WhatsApp mostra como
 * criado pelo número do Canal (`criadoPeloCanal`): o grupo em que outra pessoa pôs o número espera alguém escolhê-lo em
 * "Importar". Sem Membro: é o Sistema que registra. Grupo que já existe não duplica (`undefined`).
 */
export function importarGrupoPeloProvedor(state: DataState, canalId: Id, remoto: GrupoDoProvedor, crm?: CrmDasFerramentas): OperationResult<Grupo | undefined> {
  const noCrm = crm ?? CRM_DAS_FERRAMENTAS_VAZIO;
  const canal = canalNoCrm(noCrm, canalId);
  if (!canal || canal.estado !== "ativo") return fail("Canal não encontrado.");
  if (!capacidadesDeAtivosDoCanal(canal).gruposAdministraveis) return fail(recusaDeCapacidade(canal.tipo, "gruposAdministraveis"));
  if (!remoto?.identificadorExterno) return fail("O WhatsApp não mandou o identificador do grupo.");
  if (grupoPeloIdentificador(state, remoto.identificadorExterno)) return ok(undefined);
  if (remoto.criadoPeloCanal !== true) return fail("O grupo não foi criado pelo número: ele só entra se alguém o importar.");
  const limite = recusaDeLimiteDeGrupos(state);
  if (limite) return fail(limite);
  const recusa = recusaDeContatosDoEspelho(participantesAEntrar(undefined, remoto, canal), noCrm);
  if (recusa) return fail(recusa);
  const grupo = grupoImportado(state, canal, remoto, systemActor, now(), noCrm);
  registrarNoGrupo(state, grupo, { actor: systemActor, action: "Grupo importado", detail: `${canal.nome} · criado no WhatsApp do número · Captação inativa até você ativá-la` });
  return ok(grupo, grupo.id);
}

// ── Sincronizar ────────────────────────────────────────────────────────────

/**
 * Espelha o que o provedor mostrou (24, 12.2): nome, descrição, configurações, Link de convite, Papel do Canal e
 * Participações. `remoto` ausente é o provedor dizendo que o número não alcança mais o grupo. Expira Pedidos quando a
 * Configuração deixou de aprová-los (RN-GRP-16) e reconcilia o Grupo de avisos. Devolve o que mudou, para o Registro.
 */
function aplicarEspelho(state: DataState, grupo: Grupo, canal: Canal, remoto: GrupoDoProvedor | undefined, crm: CrmDasFerramentas): string[] {
  const momento = now();
  const detalhe: string[] = [];
  if (!remoto) {
    grupo.sincronizacao = sincronizacaoPeloPapel("ausente", momento);
    delete grupo.linkDeConvite;
    const doCanal = participacoesVigentes(grupo).find((p) => p.canalParticipanteId === canal.id);
    if (doCanal) encerrarParticipacao(grupo, doCanal, { causa: "desconhecida", at: momento, estimada: true });
    detalhe.push("o número não está mais no grupo");
    return detalhe;
  }
  const papel = papelDoCanalNoProvedor(remoto, canal);
  grupo.sincronizacao = sincronizacaoPeloPapel(papel, momento);
  const nome = remoto.nome.trim();
  if (nome && nome !== grupo.nome) {
    detalhe.push(`nome: “${grupo.nome}” → “${nome}”`);
    grupo.nome = nome;
    espelharNomeNaConversa(state, grupo);
  }
  if (remoto.descricao.trim() !== grupo.descricao) {
    detalhe.push("descrição");
    grupo.descricao = remoto.descricao.trim();
  }
  if (remoto.configuracoes) {
    const depois = { ...grupo.configuracoes, ...remoto.configuracoes };
    const chaves = (Object.keys(depois) as Array<keyof ConfiguracoesDoGrupo>).filter((k) => grupo.configuracoes[k] !== depois[k]);
    if (chaves.length > 0) {
      grupo.configuracoes = depois;
      detalhe.push(...chaves.map((k) => `${k}: ${depois[k] ? "sim" : "não"}`));
    }
  }
  if (papel === "administrador") {
    if (remoto.linkDeConvite && remoto.linkDeConvite !== grupo.linkDeConvite?.endereco) {
      if (grupo.linkDeConvite) detalhe.push("Link de convite");
      grupo.linkDeConvite = { endereco: remoto.linkDeConvite, estado: "valido", validadoEm: momento };
    } else if (grupo.linkDeConvite) {
      grupo.linkDeConvite = { ...grupo.linkDeConvite, validadoEm: momento };
    }
  } else if (grupo.linkDeConvite) {
    // Só o administrador vê o link: sem privilégio, o gravado deixa de ser conferível.
    delete grupo.linkDeConvite;
  }
  const espelho = espelharParticipacoes(state, grupo, remoto, canal, { origem: "desconhecida", momento, detalheDoContato: `Sincronização do Grupo ${grupo.nome}`, encerrarAusentes: true }, crm);
  if (espelho.abertas.length > 0) detalhe.push(`${espelho.abertas.length} ${espelho.abertas.length === 1 ? "entrou" : "entraram"}`);
  if (espelho.encerradas.length > 0) detalhe.push(`${espelho.encerradas.length} ${espelho.encerradas.length === 1 ? "saiu" : "saíram"}`);
  if (espelho.papeisMudados > 0) detalhe.push(`${espelho.papeisMudados} ${espelho.papeisMudados === 1 ? "Papel mudou" : "Papéis mudaram"}`);
  for (const p of espelho.abertas) {
    if (p.contactId) emitirEventoDeFerramentas(state, { kind: "contatoEntrouNoGrupo", grupoId: grupo.id, contactId: p.contactId, participacaoId: p.id }, crm);
  }
  for (const p of espelho.encerradas) {
    if (p.contactId) emitirEventoDeFerramentas(state, { kind: "contatoSaiuDoGrupo", grupoId: grupo.id, contactId: p.contactId, participacaoId: p.id }, crm);
  }
  let expirados = 0;
  if (!grupo.configuracoes.administradoresAprovamEntrada) {
    for (const p of pedidosPendentes(grupo)) {
      p.estado = "expirado";
      p.decididoEm = momento;
      expirados += 1;
    }
  }
  if (expirados > 0) detalhe.push(`${expirados} Pedido${expirados > 1 ? "s" : ""} de Entrada expirado${expirados > 1 ? "s" : ""} pelo provedor`);
  if (grupo.comunidadeId) reconciliarGrupoDeAvisos(state, grupo.comunidadeId, momento);
  return detalhe;
}

/** O Canal que a sincronização consulta; `undefined` quando o Grupo ficou órfão (Canal arquivado ou sumido). */
export interface SincronizacaoConferida {
  readonly grupo: Grupo;
  readonly canal: Canal | undefined;
}

/** A conferência de `sincronizar`: o Grupo e o Canal que o provedor precisa consultar. */
export function conferirSincronizacaoDoGrupo(state: DataState, actingMemberId: Id, grupoId: Id, crm?: CrmDasFerramentas): OperationResult<SincronizacaoConferida> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle === "naLixeira") return fail("O Grupo está na lixeira.");
  const canal = canalNoCrm(crm, grupo.canalId);
  if (!canal || canal.estado !== "ativo") return ok({ grupo, canal: undefined });
  if (canal.conexao !== "conectada") return fail(`O Canal ${canal.nome} está desconectado: não há como conferir o Grupo.`);
  if (!capacidadesDeAtivosDoCanal(canal).gruposAdministraveis) return fail(recusaDeCapacidade(canal.tipo, "gruposAdministraveis"));
  return ok({ grupo, canal });
}

/**
 * 24, 12.2 — `sincronizar` pedido por um Membro: grava o que o provedor mostrou (`doProvedor`; `null` quando o número
 * não alcança mais o grupo). Sem Canal administrador ativo, o Grupo fica órfão sem consultar ninguém.
 */
export function sincronizarGrupo(state: DataState, actingMemberId: Id, grupoId: Id, input: { readonly doProvedor: GrupoDoProvedor | null }, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const noCrm = crm ?? CRM_DAS_FERRAMENTAS_VAZIO;
  const conferido = conferirSincronizacaoDoGrupo(state, actingMemberId, grupoId, noCrm);
  if (!conferido.ok) return conferido;
  const { grupo, canal } = conferido.value;
  const ator = memberActor(actingMemberId);
  const antes = grupo.sincronizacao.estado;
  if (!canal) {
    grupo.sincronizacao = { estado: "orfao", conferidoEm: now(), papelDoCanal: "ausente", detalhe: "O Canal administrador foi arquivado ou não existe." };
    registrarNoGrupo(state, grupo, { actor: ator, action: "Grupo sincronizado", before: antes, after: "orfao" });
    return ok(grupo, grupo.id);
  }
  const remoto = input?.doProvedor ?? undefined;
  if (remoto) {
    const recusa = recusaDeContatosDoEspelho(participantesAEntrar(grupo, remoto, canal), noCrm);
    if (recusa) return fail(recusa);
  }
  const detalhe = aplicarEspelho(state, grupo, canal, remoto, noCrm);
  registrarNoGrupo(state, grupo, { actor: ator, action: "Grupo sincronizado", before: antes, after: grupo.sincronizacao.estado, ...(detalhe.length > 0 ? { detail: detalhe.join("; ") } : {}) });
  return ok(grupo, grupo.id);
}

/**
 * Sessão 6 (6.6) — o provedor mostrou o grupo por conta própria (a conferência periódica, o aviso de um grupo que já
 * existe). Sem Membro: é o Sistema que registra, e só quando algo mudou.
 */
export function espelharGrupoPeloProvedor(state: DataState, grupoId: Id, remoto: GrupoDoProvedor | null, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const noCrm = crm ?? CRM_DAS_FERRAMENTAS_VAZIO;
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle === "naLixeira") return ok(grupo);
  const canal = canalNoCrm(noCrm, grupo.canalId);
  if (!canal || canal.estado !== "ativo" || !capacidadesDeAtivosDoCanal(canal).gruposAdministraveis) return ok(grupo);
  if (remoto) {
    const recusa = recusaDeContatosDoEspelho(participantesAEntrar(grupo, remoto, canal), noCrm);
    if (recusa) return fail(recusa);
  }
  const antes = grupo.sincronizacao.estado;
  const detalhe = aplicarEspelho(state, grupo, canal, remoto ?? undefined, noCrm);
  if (detalhe.length === 0 && antes === grupo.sincronizacao.estado) return ok(grupo);
  registrarNoGrupo(state, grupo, { actor: systemActor, action: "Grupo conferido no WhatsApp", before: antes, after: grupo.sincronizacao.estado, ...(detalhe.length > 0 ? { detail: detalhe.join("; ") } : {}) });
  return ok(grupo, grupo.id);
}

// ── Editar o espelhado (RN-GRP-03) ─────────────────────────────────────────

export interface EditarGrupoInput {
  readonly nome?: string;
  readonly descricao?: string;
  readonly configuracoes?: Partial<ConfiguracoesDoGrupo>;
}

/** O que mudar no provedor: só o que difere do gravado. */
export interface EdicaoDoGrupo {
  readonly grupo: Grupo;
  readonly nome?: string;
  readonly descricao?: string;
  readonly configuracoes?: Partial<ConfiguracoesDoGrupo>;
}

/** A conferência de `editar Grupo`: valida e devolve só o que de fato muda (o que a api pede ao provedor). */
export function conferirEdicaoDoGrupo(state: DataState, actingMemberId: Id, grupoId: Id, input: EditarGrupoInput, crm?: CrmDasFerramentas): OperationResult<EdicaoDoGrupo> {
  const alcancado = grupoParaFerramenta(state, actingMemberId, grupoId, "administrador", crm);
  if (!alcancado.ok) return alcancado;
  const grupo = alcancado.value;
  const capacidades = capacidadesDoGrupo(grupo, crm);
  let nome: string | undefined;
  let descricao: string | undefined;
  let configuracoes: Partial<ConfiguracoesDoGrupo> | undefined;
  if (input.nome !== undefined && input.nome.trim() !== grupo.nome) {
    const r = recusaDeNome(input.nome, capacidades.limiteDoNome);
    if (r) return fail(r, "nome");
    nome = input.nome.trim();
  }
  if (input.descricao !== undefined && input.descricao.trim() !== grupo.descricao) {
    if (input.descricao.length > capacidades.limiteDaDescricao) return fail(`A descrição passa do limite do provedor (${capacidades.limiteDaDescricao} caracteres).`, "descricao");
    descricao = input.descricao.trim();
  }
  if (input.configuracoes) {
    const pedidas = input.configuracoes;
    const chaves = (Object.keys(pedidas) as Array<keyof ConfiguracoesDoGrupo>).filter((k) => pedidas[k] !== undefined && pedidas[k] !== grupo.configuracoes[k]);
    if (chaves.length > 0) configuracoes = Object.fromEntries(chaves.map((k) => [k, pedidas[k]])) as Partial<ConfiguracoesDoGrupo>;
  }
  return ok({ grupo, ...(nome !== undefined ? { nome } : {}), ...(descricao !== undefined ? { descricao } : {}), ...(configuracoes ? { configuracoes } : {}) });
}

/** Nome, Descrição e Configurações são espelhados: a api muda no provedor e esta operação grava o que mudou. */
export function editarGrupo(state: DataState, actingMemberId: Id, grupoId: Id, input: EditarGrupoInput, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const conferido = conferirEdicaoDoGrupo(state, actingMemberId, grupoId, input, crm);
  if (!conferido.ok) return conferido;
  const { grupo, nome, descricao, configuracoes } = conferido.value;
  const mudancas: string[] = [];
  if (nome !== undefined) {
    mudancas.push(`nome: “${grupo.nome}” → “${nome}”`);
    grupo.nome = nome;
    espelharNomeNaConversa(state, grupo);
  }
  if (descricao !== undefined) {
    mudancas.push("descrição");
    grupo.descricao = descricao;
  }
  if (configuracoes) {
    grupo.configuracoes = { ...grupo.configuracoes, ...configuracoes };
    mudancas.push(...(Object.keys(configuracoes) as Array<keyof ConfiguracoesDoGrupo>).map((k) => `${k}: ${grupo.configuracoes[k] ? "sim" : "não"}`));
  }
  if (mudancas.length === 0) return ok(grupo);
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Dados do Grupo alterados", detail: mudancas.join("; ") });
  return ok(grupo, grupo.id);
}

/** RN-ATV-03 — trocar o Canal administrador; o novo precisa conferir o Grupo (`nuncaConferido`). */
export function definirCanalDoGrupo(state: DataState, actingMemberId: Id, grupoId: Id, canalId: Id, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const adm = recusaDeAdministracao(state, actingMemberId);
  if (adm) return fail(adm);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.canalId === canalId) return ok(grupo);
  const canal = canalNoCrm(crm, canalId);
  if (!canal || canal.estado !== "ativo") return fail("Escolha um Canal ativo.", "canal");
  if (canal.tipo !== grupo.tipoDeCanal) return fail("O Canal precisa ser do mesmo Tipo do Grupo, com grupos administráveis.", "canal");
  if (!capacidadesDeAtivosDoCanal(canal).gruposAdministraveis) return fail(recusaDeCapacidade(canal.tipo, "gruposAdministraveis"), "canal");
  const antes = canalNoCrm(crm, grupo.canalId)?.nome ?? "—";
  grupo.canalId = canal.id;
  const papel = participacoesVigentes(grupo).find((p) => p.canalParticipanteId === canal.id)?.papel;
  grupo.sincronizacao = { estado: "nuncaConferido", papelDoCanal: papel === "administrador" ? "administrador" : papel === "membro" ? "participante" : "ausente", detalhe: "Canal administrador trocado: sincronize." };
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Canal administrador alterado", before: antes, after: canal.nome });
  return ok(grupo, grupo.id);
}

// ── Captação (só da plataforma — RN-GRP-02) ────────────────────────────────

export function editarCaptacaoDoGrupo(state: DataState, actingMemberId: Id, grupoId: Id, input: Partial<Captacao>): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle === "naLixeira") return fail("O Grupo está na lixeira.");
  if (input.estado === "ativa" && grupo.papelNaComunidade === "avisos") return fail("O Grupo de avisos de uma Comunidade não admite Captação ativa (RN-GRP-17).", "captacao");
  if (input.limiteDeCliques !== undefined && (!Number.isInteger(input.limiteDeCliques) || input.limiteDeCliques < 0)) return fail("O Limite de cliques é um inteiro maior ou igual a zero (zero = sem limite).", "limiteDeCliques");
  if (input.tetoDeCaptacao !== undefined && (!Number.isInteger(input.tetoDeCaptacao) || input.tetoDeCaptacao < 1 || input.tetoDeCaptacao > grupo.capacidade)) return fail(`O Teto de captação fica entre 1 e a Capacidade (${grupo.capacidade}).`, "tetoDeCaptacao");
  const antes = grupo.captacao;
  const depois: Captacao = { ...antes, ...input };
  if (input.limiteDeCliques === 0) delete depois.limiteDeCliques;
  const mudou = JSON.stringify(antes) !== JSON.stringify(depois);
  if (!mudou) return ok(grupo);
  grupo.captacao = depois;
  registrarNoGrupo(state, grupo, {
    actor: memberActor(actingMemberId),
    action: input.estado !== undefined && input.estado !== antes.estado ? (input.estado === "ativa" ? "Captação ativada" : "Captação inativada") : "Captação alterada",
    detail: [
      depois.limiteDeCliques !== undefined ? `Limite de cliques: ${depois.limiteDeCliques}` : "sem Limite de cliques",
      depois.tetoDeCaptacao !== undefined ? `Teto de captação: ${depois.tetoDeCaptacao}` : undefined,
    ].filter((x) => x !== undefined).join(" · "),
  });
  return ok(grupo, grupo.id);
}

export const ativarCaptacao = (state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> =>
  editarCaptacaoDoGrupo(state, actingMemberId, grupoId, { estado: "ativa" });

/** 24, 7.4 — inativar retira o Grupo de todos os Links sem alterar nada no provedor. */
export const inativarCaptacao = (state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> =>
  editarCaptacaoDoGrupo(state, actingMemberId, grupoId, { estado: "inativa" });

/** RN-GRP-08 — Ferramenta com Registro; os Cliques ficam nos Links, só deixam de contar. */
export function zerarCliques(state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  grupo.captacao = { ...grupo.captacao, cliquesZeradosEm: now() };
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Cliques zerados" });
  return ok(grupo, grupo.id);
}


// ── Link de convite ────────────────────────────────────────────────────────

/** A conferência de `regenerar Link de convite`: só o administrador do grupo pede outro link ao provedor. */
export function conferirRegeneracaoDoLink(state: DataState, actingMemberId: Id, grupoId: Id, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  return grupoParaFerramenta(state, actingMemberId, grupoId, "administrador", crm);
}

/** 24, 7.3 — o provedor invalidou o anterior e devolveu o novo; os Links de Captação não mudam (RN-GRP-06). */
export function regenerarLinkDeConvite(state: DataState, actingMemberId: Id, grupoId: Id, input: { readonly linkDeConvite: string }, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const conferido = conferirRegeneracaoDoLink(state, actingMemberId, grupoId, crm);
  if (!conferido.ok) return conferido;
  const grupo = conferido.value;
  const novo = input?.linkDeConvite?.trim();
  if (!novo) return fail("O WhatsApp não devolveu o novo link.");
  const anterior = grupo.linkDeConvite?.endereco;
  grupo.linkDeConvite = { endereco: novo, estado: "valido", validadoEm: now() };
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Link de convite regenerado", ...(anterior ? { before: anterior } : {}), after: novo, detail: "O endereço anterior deixou de valer no WhatsApp." });
  return ok(grupo, grupo.id);
}

// ── Participantes ──────────────────────────────────────────────────────────

export interface PedidoDeAdicao {
  readonly grupo: Grupo;
  /** Os Contatos que ainda não estão no Grupo, com o número que o provedor procura. */
  readonly aAdicionar: readonly ParticipantePedido[];
  readonly jaEstavam: number;
}

/**
 * A conferência de `adicionar Participante` (classe `externa`): Contato ativo com WhatsApp, nunca no Grupo de avisos
 * (RN-COM-04), sem passar da Capacidade.
 */
export function conferirAdicaoDeParticipantes(
  state: DataState,
  actingMemberId: Id,
  grupoId: Id,
  input: { readonly contactIds: readonly Id[]; readonly comoAdministrador?: boolean },
  crm?: CrmDasFerramentas,
): OperationResult<PedidoDeAdicao> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.papelNaComunidade === "avisos") return fail("O provedor mantém os participantes do Grupo de avisos: ninguém é adicionado lá diretamente (RN-COM-04).");
  const externa = recusaExternaNoGrupo(state, grupo, "administrador", crm);
  if (externa) return fail(externa);
  if (input.contactIds.length === 0) return fail("Escolha ao menos um Contato.", "contatos");
  const vigentes = participacoesVigentes(grupo);
  const aAdicionar: ParticipantePedido[] = [];
  let jaEstavam = 0;
  for (const contactId of [...new Set(input.contactIds)]) {
    const contato = contatoNoCrm(crm, contactId);
    if (!contato || contato.estado !== "ativo") return fail("Um dos Contatos não está ativo.", "contatos");
    const numero = contato.whatsapp;
    if (!numero) return fail(`${contato.nome} não tem identidade de WhatsApp: o provedor não o encontra.`, "contatos");
    if (vigentes.some((p) => p.contactId === contato.id || ehOMesmoParticipante(p, { numero }))) {
      jaEstavam += 1;
      continue;
    }
    aAdicionar.push({ contactId: contato.id, nome: contato.nome, numero, administrador: input.comoAdministrador === true });
  }
  if (vigentes.length + aAdicionar.length > grupo.capacidade) return fail(`O Grupo está cheio (${vigentes.length} de ${grupo.capacidade}).`, "contatos");
  return ok({ grupo, aAdicionar, jaEstavam });
}

/** O que o provedor recusou ao adicionar: o número e o porquê (a privacidade da pessoa exige convite, por exemplo). */
export interface RecusaDoProvedor {
  readonly numero: string;
  readonly motivo: string;
}

export interface ParticipantesAdicionados {
  readonly grupo: Grupo;
  readonly adicionados: ParticipacaoDeGrupo[];
  readonly jaEstavam: number;
  readonly naoAdicionados: ReadonlyArray<{ readonly contactId: Id; readonly motivo: string }>;
}

/**
 * Ferramenta `adicionar Participante` (classe `externa`): grava quem o provedor pôs no grupo. Quem ele recusou
 * (`recusadosPeloProvedor`) volta em `naoAdicionados`, com o motivo, sem Participação.
 */
export function adicionarParticipantes(
  state: DataState,
  actingMemberId: Id,
  grupoId: Id,
  input: { readonly contactIds: readonly Id[]; readonly comoAdministrador?: boolean; readonly recusadosPeloProvedor?: readonly RecusaDoProvedor[] },
  crm?: CrmDasFerramentas,
): OperationResult<ParticipantesAdicionados> {
  const conferido = conferirAdicaoDeParticipantes(state, actingMemberId, grupoId, input, crm);
  if (!conferido.ok) return conferido;
  const { grupo, aAdicionar, jaEstavam } = conferido.value;
  const ator = memberActor(actingMemberId);
  const momento = now();
  const adicionados: ParticipacaoDeGrupo[] = [];
  const naoAdicionados: Array<{ readonly contactId: Id; readonly motivo: string }> = [];
  for (const p of aAdicionar) {
    const recusa = (input.recusadosPeloProvedor ?? []).find((r) => mesmoNumero(r.numero, p.numero));
    if (recusa) {
      naoAdicionados.push({ contactId: p.contactId, motivo: recusa.motivo });
      continue;
    }
    const r = abrirParticipacao(state, grupo, { contactId: p.contactId, identificadorExterno: p.numero, papel: p.administrador ? "administrador" : "membro", origem: "adicionado", at: momento, adicionadoPor: ator, doProvedor: true });
    if ("erro" in r) return fail(r.erro, "contatos");
    if (!r.nova) continue;
    adicionados.push(r.participacao);
    registrarNoGrupo(state, grupo, { actor: ator, action: "Participante adicionado", detail: `${p.nome}${p.administrador ? " (administrador)" : ""}` });
    emitirEventoDeFerramentas(state, { kind: "contatoEntrouNoGrupo", grupoId: grupo.id, contactId: p.contactId, participacaoId: r.participacao.id }, crm);
  }
  if (naoAdicionados.length > 0) {
    registrarNoGrupo(state, grupo, { actor: ator, action: "Participantes não adicionados pelo WhatsApp", detail: naoAdicionados.map((n) => `${contatoNoCrm(crm, n.contactId)?.nome ?? n.contactId}: ${n.motivo}`).join("; ") });
  }
  if (grupo.comunidadeId) reconciliarGrupoDeAvisos(state, grupo.comunidadeId, momento);
  return ok({ grupo, adicionados, jaEstavam, naoAdicionados }, grupo.id);
}

/** A Participação vigente que remover, promover ou rebaixar alcança. */
export interface ParticipacaoAlvo {
  readonly grupo: Grupo;
  readonly participacao: ParticipacaoDeGrupo;
}

/** RN-GRP-14 — a conferência de `remover Participante`. */
export function conferirRemocaoDeParticipante(state: DataState, actingMemberId: Id, grupoId: Id, participacaoId: Id, crm?: CrmDasFerramentas): OperationResult<ParticipacaoAlvo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.papelNaComunidade === "avisos") return fail("O provedor mantém os participantes do Grupo de avisos (RN-COM-04).");
  const externa = recusaExternaNoGrupo(state, grupo, "administrador", crm);
  if (externa) return fail(externa);
  const participacao = grupo.participacoes.find((x) => x.id === participacaoId);
  if (!participacao) return fail("Participação não encontrada.");
  if (participacao.saidaEm !== undefined) return fail("Esta Participação já está encerrada.");
  if (participacao.canalParticipanteId === grupo.canalId) return fail("Para tirar o próprio Canal do Grupo, use “Sair do Grupo”.");
  return ok({ grupo, participacao });
}

/** RN-GRP-14 — Ferramenta `externa`; a Participação é encerrada, nunca eliminada (INV-GRP-07). */
export function removerParticipante(state: DataState, actingMemberId: Id, grupoId: Id, participacaoId: Id, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const conferido = conferirRemocaoDeParticipante(state, actingMemberId, grupoId, participacaoId, crm);
  if (!conferido.ok) return conferido;
  const { grupo, participacao: p } = conferido.value;
  const ator = memberActor(actingMemberId);
  const momento = now();
  encerrarParticipacao(grupo, p, { causa: "removido", removidoPor: ator, at: momento });
  registrarNoGrupo(state, grupo, { actor: ator, action: "Participante removido", detail: nomeDoParticipanteNoCrm(crm, p) });
  if (p.contactId) emitirEventoDeFerramentas(state, { kind: "contatoSaiuDoGrupo", grupoId: grupo.id, contactId: p.contactId, participacaoId: p.id }, crm);
  if (grupo.comunidadeId) reconciliarGrupoDeAvisos(state, grupo.comunidadeId, momento);
  return ok(grupo, grupo.id);
}

/** A conferência de promover ou rebaixar. `mudaAlgo` falso: a Participação já tem o Papel (nada a pedir ao provedor). */
export function conferirMudancaDePapel(state: DataState, actingMemberId: Id, grupoId: Id, participacaoId: Id, papel: ParticipacaoDeGrupo["papel"], crm?: CrmDasFerramentas): OperationResult<ParticipacaoAlvo & { readonly mudaAlgo: boolean }> {
  const alcancado = grupoParaFerramenta(state, actingMemberId, grupoId, "administrador", crm);
  if (!alcancado.ok) return alcancado;
  const grupo = alcancado.value;
  const participacao = grupo.participacoes.find((x) => x.id === participacaoId);
  if (!participacao || participacao.saidaEm !== undefined) return fail("Participação vigente não encontrada.");
  if (participacao.papel === papel) return ok({ grupo, participacao, mudaAlgo: false });
  if (papel === "membro" && participacao.canalParticipanteId === grupo.canalId) return fail("Rebaixar o próprio Canal tiraria da plataforma o privilégio de administrar o Grupo.");
  return ok({ grupo, participacao, mudaAlgo: true });
}

function mudarPapel(state: DataState, actingMemberId: Id, grupoId: Id, participacaoId: Id, papel: ParticipacaoDeGrupo["papel"], crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const conferido = conferirMudancaDePapel(state, actingMemberId, grupoId, participacaoId, papel, crm);
  if (!conferido.ok) return conferido;
  const { grupo, participacao: p, mudaAlgo } = conferido.value;
  if (!mudaAlgo) return ok(grupo);
  p.papel = papel;
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: papel === "administrador" ? "Participante promovido a administrador" : "Administrador rebaixado a membro", detail: nomeDoParticipanteNoCrm(crm, p) });
  return ok(grupo, grupo.id);
}

export const promoverParticipante = (state: DataState, actingMemberId: Id, grupoId: Id, participacaoId: Id, crm?: CrmDasFerramentas): OperationResult<Grupo> =>
  mudarPapel(state, actingMemberId, grupoId, participacaoId, "administrador", crm);

export const rebaixarParticipante = (state: DataState, actingMemberId: Id, grupoId: Id, participacaoId: Id, crm?: CrmDasFerramentas): OperationResult<Grupo> =>
  mudarPapel(state, actingMemberId, grupoId, participacaoId, "membro", crm);

/** A conferência de `sair do Grupo`: administrar, e confirmar quando sair é irreversível (o Canal é o único administrador). */
export function conferirSaidaDoGrupo(state: DataState, actingMemberId: Id, grupoId: Id, input: { readonly entendiIrreversivel?: boolean } = {}, crm?: CrmDasFerramentas): OperationResult<{ readonly grupo: Grupo; readonly irreversivel: boolean; readonly outrosAdministradores: number }> {
  const adm = recusaDeAdministracao(state, actingMemberId);
  if (adm) return fail(adm);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  const externa = recusaExternaNoGrupo(state, grupo, "participante", crm);
  if (externa) return fail(externa);
  const outrosAdministradores = participacoesVigentes(grupo).filter((p) => p.papel === "administrador" && p.canalParticipanteId !== grupo.canalId).length;
  const irreversivel = grupo.sincronizacao.papelDoCanal === "administrador" && outrosAdministradores === 0;
  if (irreversivel && !input.entendiIrreversivel) {
    return fail("O Canal é o único administrador: sair é irreversível e o provedor pode dissolver o grupo. Confirme que entendeu.", "confirmacao");
  }
  return ok({ grupo, irreversivel, outrosAdministradores });
}

/**
 * 24, 12.4 — Ferramenta `sair do Grupo` (classe `externa`; IRREVERSÍVEL
 * quando o Canal é o único administrador — 20.6): o Canal deixou o grupo, o
 * Papel fica `ausente`, o Grupo `inacessível`. Nunca arquiva por si.
 */
export function sairDoGrupo(state: DataState, actingMemberId: Id, grupoId: Id, input: { readonly entendiIrreversivel?: boolean } = {}, crm?: CrmDasFerramentas): OperationResult<Grupo> {
  const conferido = conferirSaidaDoGrupo(state, actingMemberId, grupoId, input, crm);
  if (!conferido.ok) return conferido;
  const { grupo, irreversivel, outrosAdministradores } = conferido.value;
  const doCanal = participacoesVigentes(grupo).find((p) => p.canalParticipanteId === grupo.canalId);
  const momento = now();
  if (doCanal) encerrarParticipacao(grupo, doCanal, { causa: "saiu", at: momento });
  grupo.sincronizacao = { estado: "inacessivel", conferidoEm: momento, papelDoCanal: "ausente", detalhe: "O Canal saiu do grupo." };
  delete grupo.linkDeConvite;
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Canal saiu do Grupo", detail: irreversivel ? "Era o único administrador: irreversível." : `${outrosAdministradores} administrador${outrosAdministradores > 1 ? "es" : ""} ficaram no grupo.` });
  return ok(grupo, grupo.id);
}

// ── Ciclo de vida (RN-GRP-04: nunca sai do grupo) ──────────────────────────

export function arquivarGrupo(state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle !== "ativo") return fail("Só um Grupo ativo é arquivado.");
  grupo.lifecycle = "arquivado";
  grupo.archivedAt = now();
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Grupo arquivado", detail: "Sai dos Links de Captação; o grupo no provedor não muda (RN-GRP-04)." });
  return ok(grupo, grupo.id);
}

export function restaurarGrupo(state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle !== "arquivado") return fail("Só um Grupo arquivado é restaurado por aqui.");
  grupo.lifecycle = "ativo";
  delete grupo.archivedAt;
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Grupo restaurado" });
  return ok(grupo, grupo.id);
}

export function enviarGrupoALixeira(state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle === "naLixeira") return ok(grupo);
  grupo.lifecycleBeforeTrash = grupo.lifecycle;
  grupo.lifecycle = "naLixeira";
  grupo.trashedAt = now();
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Grupo enviado à lixeira", detail: "O grupo no provedor não muda (RN-GRP-04)." });
  return ok(grupo);
}

/** B43 + 20.12 — volta ao estado anterior, mas `nuncaConferido`: sincronizar antes de qualquer Ferramenta externa. */
export function restaurarGrupoDaLixeira(state: DataState, actingMemberId: Id, grupoId: Id): OperationResult<Grupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle !== "naLixeira") return fail("O Grupo não está na lixeira.");
  grupo.lifecycle = grupo.lifecycleBeforeTrash ?? "ativo";
  delete grupo.lifecycleBeforeTrash;
  delete grupo.trashedAt;
  grupo.sincronizacao = { ...grupo.sincronizacao, estado: "nuncaConferido", detalhe: "Restaurado da lixeira: sincronize antes de qualquer Ferramenta externa (RN-ATV-08)." };
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Grupo restaurado da lixeira", after: grupo.lifecycle });
  return ok(grupo, grupo.id);
}

// ── Pedidos de Entrada (24, 7.2) ───────────────────────────────────────────

/** Evento do provedor: alguém pediu para entrar. Sem Membro — é o Sistema que registra. */
export function receberPedidoDeEntrada(state: DataState, grupoId: Id, numero: string, input: { readonly linkDeCaptacaoId?: Id } = {}, crm?: CrmDasFerramentas): OperationResult<PedidoDeEntrada> {
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (!grupo.configuracoes.administradoresAprovamEntrada) return fail("Este Grupo não aprova entradas: o provedor deixa entrar direto (RN-GRP-16).");
  const canal = canalNoCrm(crm, grupo.canalId);
  if (!canal) return fail("O Grupo está sem Canal.");
  if (canalPeloNumeroNoCrm(crm, numero)) return fail("O número é de um Canal do Espaço de Trabalho (RN-GRP-11).");
  const contato = resolverOuCriarContato(state, numero, `Pedido de entrada no Grupo ${grupo.nome}`, crm);
  if ("erro" in contato) return fail(contato.erro);
  const pendente = pedidosPendentes(grupo).find((p) => p.contactId === contato.id);
  if (pendente) return ok(pendente);
  const pedido: PedidoDeEntrada = {
    id: nextId("ped"),
    grupoId: grupo.id,
    contactId: contato.id,
    identificadorExternoDoSolicitante: numero,
    solicitadoEm: now(),
    estado: "pendente",
    ...(input.linkDeCaptacaoId ? { origemInformada: "linkDeCaptacao" as const, linkDeCaptacaoId: input.linkDeCaptacaoId } : { origemInformada: "linkDeConvite" as const }),
  };
  grupo.pedidosDeEntrada.push(pedido);
  registrarNoGrupo(state, grupo, { actor: systemActor, action: "Pedido de Entrada recebido", detail: contato.nome });
  emitirEventoDeFerramentas(state, { kind: "pedidoDeEntradaRecebido", grupoId: grupo.id, contactId: contato.id, pedidoId: pedido.id }, crm);
  return ok(pedido);
}

/** Ferramenta `aprovar Pedido` (externa): gera a Participação com a Origem que o provedor informou. */
export function aprovarPedidoDeEntrada(state: DataState, actingMemberId: Id, grupoId: Id, pedidoId: Id, crm?: CrmDasFerramentas): OperationResult<ParticipacaoDeGrupo> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  const externa = recusaExternaNoGrupo(state, grupo, "administrador", crm);
  if (externa) return fail(externa);
  const pedido = grupo.pedidosDeEntrada.find((p) => p.id === pedidoId);
  if (!pedido) return fail("Pedido não encontrado.");
  if (pedido.estado !== "pendente") return fail(`Este Pedido já está ${pedido.estado}.`);
  const ator = memberActor(actingMemberId);
  const momento = now();
  const r = abrirParticipacao(state, grupo, {
    contactId: pedido.contactId,
    identificadorExterno: pedido.identificadorExternoDoSolicitante,
    origem: pedido.origemInformada === "linkDeCaptacao" ? "linkDeCaptacao" : "linkDeConvite",
    ...(pedido.linkDeCaptacaoId ? { linkDeCaptacaoId: pedido.linkDeCaptacaoId } : {}),
    at: momento,
  });
  if ("erro" in r) return fail(r.erro);
  pedido.estado = "aprovado";
  pedido.decididoPor = ator;
  pedido.decididoEm = momento;
  const contato = contatoNoCrm(crm, pedido.contactId);
  registrarNoGrupo(state, grupo, { actor: ator, action: "Pedido de Entrada aprovado", detail: contato ? contato.nome : pedido.identificadorExternoDoSolicitante });
  if (r.nova) emitirEventoDeFerramentas(state, { kind: "contatoEntrouNoGrupo", grupoId: grupo.id, contactId: pedido.contactId, participacaoId: r.participacao.id }, crm);
  if (grupo.comunidadeId) reconciliarGrupoDeAvisos(state, grupo.comunidadeId, momento);
  return ok(r.participacao);
}

export function recusarPedidoDeEntrada(state: DataState, actingMemberId: Id, grupoId: Id, pedidoId: Id, motivoId?: Id, crm?: CrmDasFerramentas): OperationResult<PedidoDeEntrada> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  const externa = recusaExternaNoGrupo(state, grupo, "administrador", crm);
  if (externa) return fail(externa);
  const pedido = grupo.pedidosDeEntrada.find((p) => p.id === pedidoId);
  if (!pedido) return fail("Pedido não encontrado.");
  if (pedido.estado !== "pendente") return fail(`Este Pedido já está ${pedido.estado}.`);
  if (motivoId && !state.catalog.some((c) => c.id === motivoId && c.lifecycle === "ativo")) return fail("Motivo de recusa não encontrado.", "motivo");
  pedido.estado = "recusado";
  pedido.decididoPor = memberActor(actingMemberId);
  pedido.decididoEm = now();
  if (motivoId) pedido.motivoDaRecusaId = motivoId;
  const contato = contatoNoCrm(crm, pedido.contactId);
  const motivo = state.catalog.find((c) => c.id === motivoId)?.name;
  registrarNoGrupo(state, grupo, { actor: memberActor(actingMemberId), action: "Pedido de Entrada recusado", detail: `${contato ? contato.nome : pedido.identificadorExternoDoSolicitante}${motivo ? ` — ${motivo}` : ""}` });
  return ok(pedido);
}

// ── Eventos do provedor ────────────────────────────────────────────────────

/** Quem o provedor apontou: o número quando ele o revela, e/ou o identificador interno (`…@lid`). Ao menos um. */
export interface ParticipanteApontado {
  readonly numero?: string;
  readonly identificador?: string;
}

export interface EntradaNoGrupoInput extends ParticipanteApontado {
  readonly origem?: ParticipacaoDeGrupo["origem"];
  readonly linkDeCaptacaoId?: Id;
  readonly cliqueId?: Id;
  readonly origemInferida?: boolean;
  readonly at?: string;
  readonly estimada?: boolean;
  readonly papel?: ParticipacaoDeGrupo["papel"];
}

const semNinguem = (alvo: ParticipanteApontado): boolean => !alvo.numero?.trim() && !alvo.identificador?.trim();

/**
 * O provedor avisou que alguém entrou (ou a Sincronização o viu — 20.3). Resolve/cria o Contato pelo número (RN-GRP-10);
 * sem número (o WhatsApp só revelou o identificador interno), a Participação fica sem Contato, com o identificador.
 */
export function registrarEntradaNoGrupo(state: DataState, grupoId: Id, input: EntradaNoGrupoInput, crm?: CrmDasFerramentas): OperationResult<ParticipacaoDeGrupo> {
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (grupo.lifecycle === "naLixeira") return fail("O Grupo está na lixeira.");
  const canal = canalNoCrm(crm, grupo.canalId);
  if (!canal) return fail("O Grupo está sem Canal.");
  if (semNinguem(input)) return fail("O provedor não disse quem entrou.");
  const numero = input.numero?.trim() || undefined;
  const identificador = input.identificador?.trim() || undefined;
  const jaVigente = participacoesVigentes(grupo).find((p) => ehOMesmoParticipante(p, { ...(numero ? { numero } : {}), ...(identificador ? { identificador } : {}) }));
  if (jaVigente) return ok(jaVigente);
  const momento = input.at ?? now();
  const outroCanal = numero ? canalPeloNumeroNoCrm(crm, numero) : undefined;
  const base = { identificadorExterno: numero ?? identificador ?? "", origem: input.origem ?? "desconhecida", at: momento, estimada: input.estimada ?? false, doProvedor: true, ...(input.papel ? { papel: input.papel } : {}) };
  const daCaptacao = {
    ...(input.linkDeCaptacaoId ? { linkDeCaptacaoId: input.linkDeCaptacaoId } : {}),
    ...(input.cliqueId ? { cliqueId: input.cliqueId } : {}),
    ...(input.origemInferida ? { origemInferida: true } : {}),
  };
  const r = outroCanal
    ? abrirParticipacao(state, grupo, { ...base, canalParticipanteId: outroCanal.id })
    : !numero
      ? abrirParticipacao(state, grupo, { ...base, ...daCaptacao })
      : (() => {
          const contato = resolverOuCriarContato(state, numero, `Entrada no Grupo ${grupo.nome}`, crm);
          if ("erro" in contato) return contato;
          return abrirParticipacao(state, grupo, { ...base, contactId: contato.id, ...daCaptacao });
        })();
  if ("erro" in r) return fail(r.erro);
  if (r.nova) {
    registrarNoGrupo(state, grupo, { actor: systemActor, action: "Contato entrou no Grupo", detail: `${nomeDoParticipanteNoCrm(crm, r.participacao)} · origem: ${r.participacao.origem}${r.participacao.origemInferida ? " (inferida)" : ""}`, at: momento });
    if (r.participacao.contactId) emitirEventoDeFerramentas(state, { kind: "contatoEntrouNoGrupo", grupoId: grupo.id, contactId: r.participacao.contactId, participacaoId: r.participacao.id }, crm);
    if (grupo.comunidadeId) reconciliarGrupoDeAvisos(state, grupo.comunidadeId, momento);
  }
  return ok(r.participacao);
}

/** A Participação vigente de quem o provedor apontou (pelo identificador ou pelo número, com e sem o nono dígito). */
const participacaoApontada = (grupo: Grupo, alvo: ParticipanteApontado): ParticipacaoDeGrupo | undefined =>
  participacoesVigentes(grupo).find((x) => ehOMesmoParticipante(x, { ...(alvo.numero?.trim() ? { numero: alvo.numero.trim() } : {}), ...(alvo.identificador?.trim() ? { identificador: alvo.identificador.trim() } : {}) }));

export function registrarSaidaDoGrupo(
  state: DataState,
  grupoId: Id,
  input: ParticipanteApontado & { readonly causa?: ParticipacaoDeGrupo["causaDaSaida"]; readonly at?: string; readonly estimada?: boolean },
  crm?: CrmDasFerramentas,
): OperationResult<ParticipacaoDeGrupo> {
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (semNinguem(input)) return fail("O provedor não disse quem saiu.");
  const p = participacaoApontada(grupo, input);
  if (!p) return fail("Ninguém com este número está no Grupo.");
  const momento = input.at ?? now();
  encerrarParticipacao(grupo, p, { causa: input.causa ?? "saiu", at: momento, ...(input.estimada ? { estimada: true } : {}) });
  if (p.canalParticipanteId === grupo.canalId) {
    grupo.sincronizacao = { estado: "inacessivel", conferidoEm: momento, papelDoCanal: "ausente", detalhe: "O provedor informou a saída do Canal." };
    delete grupo.linkDeConvite;
  }
  registrarNoGrupo(state, grupo, { actor: systemActor, action: "Contato saiu do Grupo", detail: `${nomeDoParticipanteNoCrm(crm, p)} · ${p.causaDaSaida ?? "saiu"}`, at: momento });
  if (p.contactId) emitirEventoDeFerramentas(state, { kind: "contatoSaiuDoGrupo", grupoId: grupo.id, contactId: p.contactId, participacaoId: p.id }, crm);
  if (grupo.comunidadeId) reconciliarGrupoDeAvisos(state, grupo.comunidadeId, momento);
  return ok(p);
}

/**
 * Sessão 6 (6.6) — o provedor avisou que alguém foi promovido ou rebaixado (inclusive pelo celular, fora da plataforma).
 * Quando é o próprio Canal, a Sincronização segue o Papel: sem administrar, o Grupo fica `semPrivilegio`.
 */
export function mudarPapelPeloProvedor(
  state: DataState,
  grupoId: Id,
  input: ParticipanteApontado & { readonly papel: ParticipacaoDeGrupo["papel"]; readonly at?: string },
  crm?: CrmDasFerramentas,
): OperationResult<ParticipacaoDeGrupo> {
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  if (semNinguem(input)) return fail("O provedor não disse de quem é o Papel.");
  const p = participacaoApontada(grupo, input);
  if (!p) return fail("Ninguém com este número está no Grupo.");
  if (p.papel === input.papel) return ok(p);
  const momento = input.at ?? now();
  p.papel = input.papel;
  if (p.canalParticipanteId === grupo.canalId) {
    grupo.sincronizacao = sincronizacaoPeloPapel(input.papel === "administrador" ? "administrador" : "participante", momento);
    if (input.papel !== "administrador") delete grupo.linkDeConvite;
  }
  registrarNoGrupo(state, grupo, { actor: systemActor, action: input.papel === "administrador" ? "Participante promovido a administrador" : "Administrador rebaixado a membro", detail: `${nomeDoParticipanteNoCrm(crm, p)} · pelo WhatsApp`, at: momento });
  return ok(p);
}

// ── Conversa de grupo e Mensagem (RN-GRP-13) ───────────────────────────────

/** INV-GRP-05 — acha a Conversa de grupo; se não existe, cria (aberta ou resolvida conforme Grupos habilitados — 14, 20.18). */
export function conversaDoGrupoOuCriar(state: DataState, ator: ActorRef, grupo: Grupo, crm?: CrmDasFerramentas): OperationResult<ConversaDeGrupo> {
  const existente = conversaDoGrupo(state, grupo);
  if (existente) return ok(existente);
  const canal = canalNoCrm(crm, grupo.canalId);
  if (!canal || !grupo.identificadorExterno) return fail("O Grupo está sem Canal ou sem Identificador externo.");
  const momento = now();
  const conversa: ConversaDeGrupo = {
    id: nextId("cnv"),
    workspaceId: state.workspace.id,
    createdBy: ator,
    createdAt: momento,
    lifecycle: "ativo",
    channelId: canal.id,
    state: canal.gruposHabilitados ? "aberta" : "resolvida",
    ...(canal.filaPadraoId ? { queueId: canal.filaPadraoId } : {}),
    title: grupo.nome,
    titleEdited: false,
    drafts: [],
    starredBy: [],
    tagIds: [],
    fieldValues: [],
    groupIdentifier: { externalId: grupo.identificadorExterno, name: grupo.nome },
    participants: [],
    messages: [],
    reopenCount: 0,
    ...(canal.gruposHabilitados ? {} : { resolvedAt: momento }),
  };
  state.conversations.push(conversa);
  recordActivity(state, { actor: ator, action: "Conversa de grupo criada", objectType: "conversation", objectId: conversa.id, objectName: conversa.title, detail: canal.gruposHabilitados ? "Grupos habilitados no Canal: nasce aberta." : "Grupos não habilitados no Canal: nasce resolvida (14, 20.18)." });
  return ok(conversa);
}

/** RN-GRP-13 — enviar ao Grupo é enviar na Conversa de grupo; o Registro é por Grupo destino. */
export function enviarMensagemAoGrupo(
  state: DataState,
  actingMemberId: Id,
  grupoId: Id,
  input: { readonly content: string; readonly templateProviderId?: string; readonly actor?: ActorRef; readonly delegate?: ActorRef },
  crm?: CrmDasFerramentas,
): OperationResult<{ readonly conversa: ConversaDeGrupo; readonly mensagem: MensagemDeGrupo }> {
  const membro = recusaDeMembroAtivo(state, actingMemberId);
  if (membro) return fail(membro);
  const grupo = grupoPorId(state, grupoId);
  if (!grupo) return fail("Grupo não encontrado.");
  const recusa = recusaDeEnvioAoGrupo(state, grupo, crm);
  if (recusa) return fail(recusa);
  if (!input.content.trim()) return fail("Escreva a mensagem antes de enviar.", "conteudo");
  const ator = input.actor ?? memberActor(actingMemberId);
  const conversa = conversaDoGrupoOuCriar(state, ator, grupo, crm);
  if (!conversa.ok) return conversa;
  // 1.2.2 — o ator já passou por `recusaDeMembroAtivo` acima; a `sendMessage` registrada confere a mesma regra.
  const envio = sendMessage(state, actingMemberId, {
    conversationId: conversa.value.id,
    content: input.content,
    ...(input.templateProviderId ? { templateProviderId: input.templateProviderId } : {}),
    ...(input.actor ? { actor: input.actor } : {}),
    ...(input.delegate ? { delegate: input.delegate } : {}),
    ...(crm ? { crm } : {}),
  });
  if (!envio.ok) return envio;
  registrarNoGrupo(state, grupo, { actor: ator, ...(input.delegate ? { delegate: input.delegate } : {}), action: "Mensagem enviada ao Grupo", detail: input.content.slice(0, 80) });
  return ok({ conversa: conversa.value, mensagem: envio.value }, envio.value.id);
}
