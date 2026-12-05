/**
 * O serviço de Grupos de WhatsApp (Sessão 6, 6.4.1): todo gesto que mexe no grupo de verdade passa por aqui, nunca por
 * `POST /operacoes/:nome` (o cliente forjaria a resposta do WhatsApp). Cada gesto, em três passos:
 *
 *   1. CONFERE sobre o estado e o CRM (`conferir…` do domínio), fora de transação: uma recusa da regra volta antes de o
 *      WhatsApp ser incomodado.
 *   2. PEDE ao WhatsApp pelo `ProvedorDeGrupos` do Canal (a Evolution, com o token da instância; o simulado só para Canal
 *      simulado), também fora de transação: segurar a trava do Espaço durante a rede travaria o Espaço inteiro.
 *   3. GRAVA o que o WhatsApp respondeu, pela operação do domínio dentro de `executarGestoMisto` (a mesma transação de
 *      `executar()`, com o CRM relido nela e os Contatos novos dos participantes inseridos no mesmo commit).
 *
 * O WhatsApp não desfaz: se ele aceitou e a gravação recusou (o estado mudou no meio), o serviço registra no log, relê o
 * grupo e espelha o que ele mostra (`espelharGrupoPeloProvedor`), e a pessoa recebe a frase do que aconteceu. Criar é o
 * caso mais grave: o grupo existe no WhatsApp e não na plataforma, e a frase manda importá-lo.
 *
 * A falha do WhatsApp vira 502 (ou 409, quando ele recusou o pedido em si). Criar grupo NUNCA é repetido sozinho: um 500
 * ou uma resposta perdida podem vir depois de o grupo existir (6.1, achado 6).
 *
 * Nada aqui loga número, nome de grupo, texto de convite nem token: o log leva ids e códigos.
 */

import type { Pool, PoolClient } from "pg";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ConfiguracoesDoGrupo, CrmDasFerramentas, DataState, Grupo, GrupoDoProvedor, Id, OperationResult, PapelDoCanal } from "@n1/dominio";
import {
  adicionarParticipantes,
  conferirAdicaoDeParticipantes,
  conferirCriacaoDeGrupo,
  conferirEdicaoDoGrupo,
  conferirEnvioDeConvite,
  conferirMudancaDePapel,
  conferirRegeneracaoDoLink,
  conferirRemocaoDeParticipante,
  conferirSaidaDoGrupo,
  conferirSincronizacaoDoGrupo,
  criarGrupo,
  editarGrupo,
  espelharGrupoPeloProvedor,
  grupoPeloIdentificador,
  importarGruposDoCanal,
  promoverParticipante,
  rebaixarParticipante,
  regenerarLinkDeConvite,
  registrarEnvioDeConvite,
  removerParticipante,
  sairDoGrupo,
  sincronizarGrupo,
  type CriarGrupoInput,
  type EditarGrupoInput,
} from "@n1/dominio/operations/ferramentas/grupos";
import { numerosAResolver } from "@n1/dominio/operations/ferramentas/participacoes";
import { mesmoNumero } from "@n1/dominio/operations/ferramentas/participantes-do-provedor";
import { recusaDeMembroAtivo, recusaDoCanal } from "@n1/dominio/operations/ferramentas/permissoes";
import { ErroDeProvedor } from "../../mensageria/provedor";
import { ErroDaEvolution } from "../../mensageria/provedores/evolution/cliente";
import { lerEspaco } from "../../persistencia/leitura-do-espaco";
import type { MembroDaSessao } from "../../plugins/autenticacao";
import { criarRepositorioDeCanaisPg } from "../../repositorios/crm/canais";
import { criarRepositorioDeContatosPg } from "../../repositorios/crm/contatos";
import { criarRepositorioDeConversasPg } from "../../repositorios/crm/conversas";
import { confirmarContatosDosParticipantes, lerContatosDosParticipantes } from "../../rotas/gesto-no-crm/ferramentas";
import { recortarResposta } from "../../rotas/resposta-recortada";
import type { ServicoDeConversas } from "../crm/conversas";
import { executarGestoMisto, type DesfechoDoGestoMisto } from "../crm/gesto-misto";
import type { ServicoDeMensagens } from "../crm/mensagens";
import { recusa, sucesso, type ResultadoCrm } from "../crm/resultado";
import { GrupoInacessivelNoProvedor, type ObterProvedorDeGrupos, type ProvedorDeGrupos } from "./provedor-de-grupos";

type RespostaRecortada<V> = ReturnType<typeof recortarResposta<V>>;

/** O que um gesto devolve: a gravação recortada para o Membro, e o que o WhatsApp não fez (quando fez só parte). */
export type RespostaDoGesto<V, Extra = object> = RespostaRecortada<V> & { readonly avisos: readonly string[] } & Extra;

/** Criar Grupo pela api: tudo de `CriarGrupoInput` menos a Comunidade (a Evolution 2.4 não a tem, 6.1.2). */
export type NovoGrupo = Omit<CriarGrupoInput, "comunidadeId">;

/** Um grupo do número como a tela de "Importar grupos" o lista. */
export interface GrupoNoWhatsapp {
  readonly identificadorExterno: string;
  readonly nome: string;
  readonly participantes: number;
  readonly papelDoCanal: PapelDoCanal;
  /** O Grupo da plataforma que já espelha este, quando há (na lixeira inclusive: importar de novo duplicaria). */
  readonly grupoId?: Id;
}

/** Manda um texto a um Contato pelo Canal, numa Conversa 1:1 do CRM (abre uma, se não houver aberta). */
export type EnviarTextoAoContato = (membro: MembroDaSessao, canalId: string, contatoId: string, texto: string) => Promise<ResultadoCrm<unknown>>;

export type Registrar = (nivel: "info" | "warn" | "error", mensagem: string, dados?: Record<string, unknown>) => void;

export interface DependenciasDoServicoDeGrupos {
  readonly pool: () => Pool;
  readonly provedorDoCanal: ObterProvedorDeGrupos;
  readonly enviarTexto: EnviarTextoAoContato;
  readonly registrar?: Registrar;
}

export interface ServicoDeGrupos {
  criar(membro: MembroDaSessao, entrada: NovoGrupo): Promise<ResultadoCrm<RespostaDoGesto<unknown, { readonly naoAdicionados: readonly Id[] }>>>;
  gruposNoWhatsapp(membro: MembroDaSessao, canalId: string): Promise<ResultadoCrm<{ readonly grupos: readonly GrupoNoWhatsapp[] }>>;
  importar(membro: MembroDaSessao, canalId: string, identificadores: readonly string[]): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  sincronizar(membro: MembroDaSessao, grupoId: string): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  editar(membro: MembroDaSessao, grupoId: string, entrada: EditarGrupoInput): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  adicionarParticipantes(
    membro: MembroDaSessao,
    grupoId: string,
    entrada: { readonly contactIds: readonly string[]; readonly comoAdministrador?: boolean },
  ): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  removerParticipante(membro: MembroDaSessao, grupoId: string, participacaoId: string): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  mudarPapel(membro: MembroDaSessao, grupoId: string, participacaoId: string, papel: "administrador" | "membro"): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  regenerarLink(membro: MembroDaSessao, grupoId: string): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
  enviarConvites(
    membro: MembroDaSessao,
    grupoId: string,
    contactIds: readonly string[],
  ): Promise<ResultadoCrm<RespostaDoGesto<unknown, { readonly enviados: readonly Id[]; readonly falhas: ReadonlyArray<{ readonly contactId: Id; readonly motivo: string }> }>>>;
  sair(membro: MembroDaSessao, grupoId: string, entrada: { readonly entendiIrreversivel?: boolean }): Promise<ResultadoCrm<RespostaDoGesto<unknown>>>;
}

// ── Frases ──────────────────────────────────────────────────────────────────

export const FRASES_DO_WHATSAPP = {
  indisponivel: "Não foi possível falar com o WhatsApp. Nada foi feito: tente de novo.",
  semConfirmacao: "O WhatsApp não confirmou o pedido. Sincronize o Grupo para ver como ficou antes de tentar de novo.",
  criacaoAmbigua: "O WhatsApp não confirmou a criação. O grupo pode ter sido criado: confira em “Importar grupos” antes de tentar de novo.",
  credencialRecusada: "O WhatsApp recusou a credencial deste número: conecte-o de novo em Canais.",
  recusou: "O WhatsApp recusou o pedido. Confira se o número ainda administra o grupo e sincronize-o.",
  inacessivel: "O WhatsApp não mostra mais este grupo ao número. Sincronize o Grupo.",
  criadoSemGravar: "O grupo foi criado no WhatsApp, mas a plataforma não conseguiu gravá-lo: importe-o em “Importar grupos”.",
} as const;

/**
 * A falha de uma chamada ao WhatsApp em resposta HTTP. `rede` prova que o pedido nem saiu (nada foi feito); tempo
 * esgotado, resposta perdida e 5xx não provam nada: ao criar é "pode ter sido criado", nos outros é "sincronize".
 */
export function recusaDoWhatsapp(erro: unknown, gesto: "criar" | "outro"): ResultadoCrm<never> {
  if (erro instanceof GrupoInacessivelNoProvedor) return recusa(409, FRASES_DO_WHATSAPP.inacessivel, { codigo: "GRUPO_INACESSIVEL" });
  if (erro instanceof ErroDaEvolution) {
    if (erro.tipo === "rede") return recusa(502, FRASES_DO_WHATSAPP.indisponivel, { codigo: "WHATSAPP_INDISPONIVEL" });
    if (erro.tipo === "http" && erro.status === 401) return recusa(502, FRASES_DO_WHATSAPP.credencialRecusada, { codigo: "CREDENCIAL_RECUSADA" });
    if (erro.tipo === "http" && erro.status !== undefined && erro.status >= 400 && erro.status < 500) {
      // 400 e 404 antes de agir: a Evolution validou e recusou (o número não administra, o grupo não existe para ele).
      return erro.status === 404 && gesto === "outro"
        ? recusa(409, FRASES_DO_WHATSAPP.inacessivel, { codigo: "GRUPO_INACESSIVEL" })
        : recusa(409, FRASES_DO_WHATSAPP.recusou, { codigo: "WHATSAPP_RECUSOU" });
    }
  }
  if (erro instanceof ErroDaEvolution || erro instanceof ErroDeProvedor) {
    return gesto === "criar"
      ? recusa(502, FRASES_DO_WHATSAPP.criacaoAmbigua, { codigo: "CRIACAO_AMBIGUA" })
      : recusa(502, FRASES_DO_WHATSAPP.semConfirmacao, { codigo: "WHATSAPP_SEM_CONFIRMACAO" });
  }
  throw erro;
}

/** A recusa da regra (o `conferir…` ou a operação) em resposta: "não encontrado" é 404, o resto é 409. */
export function recusaDoDominio(resultado: Extract<OperationResult<unknown>, { ok: false }>): ResultadoCrm<never> {
  if (resultado.error === "Grupo não encontrado.") return recusa(404, resultado.error, { codigo: "GRUPO_NAO_ENCONTRADO" });
  return recusa(409, resultado.error, { codigo: "RECUSA_DO_DOMINIO", ...(resultado.field === undefined ? {} : { campo: resultado.field }) });
}

// ── O serviço ───────────────────────────────────────────────────────────────

/** Quem grava um gesto de Grupo: o Membro da sessão, ou só o Espaço quando é o Sistema (sem `id`). */
export interface AutorDoGesto {
  readonly workspaceId: string;
  readonly id?: string;
}

export interface Gravacao<T> {
  /** Os Contatos que a operação cita (nomes no Registro, conferência de ativo e de WhatsApp). */
  readonly contatoIds?: (state: DataState) => readonly string[];
  /** Os números dos participantes que podem virar Contato (importar, sincronizar). */
  readonly numeros?: (state: DataState, crm: CrmDasFerramentas) => readonly string[];
  /** O Canal de onde vêm o Proprietário e a Origem do Contato criado. */
  readonly canalId?: string;
  readonly operacao: (state: DataState, crm: CrmDasFerramentas) => OperationResult<T>;
}

/** O estado e o CRM para conferir ANTES de chamar o WhatsApp (sem transação, sem trava: só leitura). */
export async function lerParaConferir(
  pool: () => Pool,
  workspaceId: string,
  contatoIds: (state: DataState) => readonly string[] = () => [],
): Promise<{ readonly state: DataState; readonly crm: CrmDasFerramentas }> {
  const cliente = await pool().connect();
  try {
    const { estado } = await lerEspaco(cliente, workspaceId);
    const ids = [...new Set(contatoIds(estado.state))];
    const canais = await criarRepositorioDeCanaisPg(cliente).todos(workspaceId);
    const contatos = ids.length > 0 ? await criarRepositorioDeContatosPg(cliente).resumidosPorIds(workspaceId, ids) : [];
    return { state: estado.state, crm: { canais, contatos } };
  } finally {
    cliente.release();
  }
}

/** O CRM relido na transação do gesto, com os Contatos dos números a resolver (ids gerados aqui, nunca pelo navegador). */
async function lerCrmNaTransacao<T>(cliente: PoolClient, workspaceId: string, state: DataState, gravacao: Gravacao<T>): Promise<CrmDasFerramentas> {
  const canais = await criarRepositorioDeCanaisPg(cliente).todos(workspaceId);
  const ids = [...new Set(gravacao.contatoIds?.(state) ?? [])];
  const contatos = ids.length > 0 ? await criarRepositorioDeContatosPg(cliente).resumidosPorIds(workspaceId, ids) : [];
  if (!gravacao.numeros) return { canais, contatos };
  const numeros = gravacao.numeros(state, { canais, contatos: [] });
  const resolvidos = await lerContatosDosParticipantes(cliente, workspaceId, numeros);
  return { canais, contatos: [...contatos, ...resolvidos.contatos], contatosACriar: resolvidos.contatosACriar };
}

/**
 * Grava a operação do domínio na transação do Espaço (`executarGestoMisto`), com os Contatos novos dos participantes no
 * mesmo commit. `autor` é o Membro da sessão, ou só o Espaço quando quem grava é o Sistema (o aviso do WhatsApp, 6.6.1):
 * aí o Contato criado fica com o Proprietário padrão do Canal como autor, como na Mensagem recebida.
 */
export function gravarGestoDeGrupo<T>(autor: AutorDoGesto, gravacao: Gravacao<T>): Promise<ResultadoCrm<DesfechoDoGestoMisto<T>>> {
  let depois: DataState | undefined;
  return executarGestoMisto<CrmDasFerramentas, T>(autor.workspaceId, {
    lerDoCrm: async (cliente, state) => sucesso(await lerCrmNaTransacao(cliente, autor.workspaceId, state, gravacao)),
    operacao: (state, crm) => {
      depois = state;
      return gravacao.operacao(state, crm);
    },
    gravarNoCrm: async (cliente, _valor, crm) => {
      if (!gravacao.numeros || !depois) return;
      await confirmarContatosDosParticipantes(cliente, autor, depois, crm.canais.find((c) => c.id === gravacao.canalId), crm);
    },
  });
}

export function criarServicoDeGrupos(deps: DependenciasDoServicoDeGrupos): ServicoDeGrupos {
  const registrar: Registrar = deps.registrar ?? (() => undefined);
  const lerParaConferirNoEspaco = (workspaceId: string, contatoIds?: (state: DataState) => readonly string[]) => lerParaConferir(deps.pool, workspaceId, contatoIds);
  const gravar = gravarGestoDeGrupo;

  function responder<T, Extra extends object>(membro: MembroDaSessao, desfecho: DesfechoDoGestoMisto<T>, avisos: readonly string[], extra: Extra): ResultadoCrm<RespostaDoGesto<T, Extra>> {
    return sucesso({ ...recortarResposta(desfecho.resultado, desfecho.depois, membro.id), avisos, ...extra });
  }

  /** O provedor do Canal de um Grupo, ou a recusa. */
  async function provedorDoCanal(workspaceId: string, canal: Canal | undefined): Promise<ResultadoCrm<ProvedorDeGrupos>> {
    if (!canal) return recusa(409, "O Grupo não tem Canal administrador ativo.", { codigo: "SEM_CANAL" });
    return deps.provedorDoCanal(workspaceId, canal);
  }

  /**
   * O WhatsApp aceitou e a gravação recusou: registra e espelha o que o WhatsApp mostra agora, para a plataforma não ficar
   * dizendo o contrário dele. Melhor esforço: se a releitura falhar, a conferência periódica corrige depois.
   */
  async function espelharDepoisDaRecusa(membro: MembroDaSessao, grupo: Grupo, provedor: ProvedorDeGrupos, gesto: string, codigo: string | undefined): Promise<void> {
    const grupoId = grupo.id;
    registrar("warn", "o WhatsApp aceitou e a gravação do Grupo recusou", { gesto, grupoId, codigo });
    try {
      const remoto = await provedor.ler(grupo.identificadorExterno ?? "");
      const r = await gravar(membro, {
        numeros: (state, crm) => numerosAResolver("espelharGrupoPeloProvedor", state, [grupoId, remoto], crm),
        canalId: grupo.canalId,
        operacao: (state, crm) => espelharGrupoPeloProvedor(state, grupoId, remoto, crm),
      });
      if (!r.ok) registrar("warn", "o Grupo não foi espelhado depois da recusa", { gesto, grupoId, codigo: r.codigo });
    } catch (erro) {
      registrar("warn", "o Grupo não foi espelhado depois da recusa", { gesto, grupoId, erro: erro instanceof Error ? erro.name : "erro" });
    }
  }

  return {
    async criar(membro, entrada) {
      const idsDoPedido = (): string[] => [...(entrada.participantesIniciaisContactIds ?? []), ...(entrada.administradoresContactIds ?? []), ...(entrada.contatoCriadorId ? [entrada.contatoCriadorId] : [])];
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId, idsDoPedido);
      const conferido = conferirCriacaoDeGrupo(state, membro.id, entrada, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const pedido = conferido.value;
      const provedor = await deps.provedorDoCanal(membro.workspaceId, pedido.canal);
      if (!provedor.ok) return provedor;

      let novo;
      try {
        novo = await provedor.valor.criar({
          nome: pedido.nome,
          descricao: pedido.descricao,
          participantes: pedido.participantes.map((p) => p.numero),
          administradores: pedido.participantes.filter((p) => p.administrador).map((p) => p.numero),
          configuracoes: pedido.configuracoes,
          ...(entrada.foto ? { foto: entrada.foto.url } : {}),
        });
      } catch (erro) {
        registrar("warn", "criar grupo no WhatsApp falhou", { canalId: pedido.canal.id, erro: erro instanceof Error ? erro.name : "erro" });
        return recusaDoWhatsapp(erro, "criar");
      }

      // Quem o WhatsApp não promoveu entrou como membro: é gravado como membro, não some do Grupo (o Contato criador segue
      // a regra do domínio, administrador; a próxima sincronização corrige o Papel dele).
      const naoPromovidos = new Set(pedido.participantes.filter((p) => p.administrador && !novo.administradores.some((n) => mesmoNumero(n, p.numero))).map((p) => p.contactId));
      const input = {
        ...entrada,
        participantesIniciaisContactIds: [...new Set([...(entrada.participantesIniciaisContactIds ?? []), ...(entrada.administradoresContactIds ?? []).filter((id) => naoPromovidos.has(id))])],
        administradoresContactIds: (entrada.administradoresContactIds ?? []).filter((id) => !naoPromovidos.has(id)),
        doProvedor: novo.grupo,
      };
      let gravado;
      try {
        gravado = await gravar(membro, { contatoIds: idsDoPedido, operacao: (s, c) => criarGrupo(s, membro.id, input, c) });
      } catch (erro) {
        registrar("error", "grupo criado no WhatsApp e não gravado", { canalId: pedido.canal.id, erro: erro instanceof Error ? erro.name : "erro" });
        throw erro;
      }
      if (!gravado.ok) {
        registrar("warn", "grupo criado no WhatsApp e não gravado", { canalId: pedido.canal.id, codigo: gravado.codigo });
        return recusa(409, FRASES_DO_WHATSAPP.criadoSemGravar, { codigo: "CRIADO_SEM_GRAVAR" });
      }
      return responder(membro, gravado.valor, novo.avisos, { naoAdicionados: gravado.valor.valor.naoAdicionados });
    },

    async gruposNoWhatsapp(membro, canalId) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId);
      const negado = recusaDeMembroAtivo(state, membro.id) ?? recusaDoCanal(state, canalId, "gruposAdministraveis", crm);
      if (negado) return recusa(409, negado, { codigo: "RECUSA_DO_DOMINIO" });
      const provedor = await deps.provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === canalId)!);
      if (!provedor.ok) return provedor;
      let grupos: GrupoDoProvedor[];
      try {
        grupos = await provedor.valor.listar();
      } catch (erro) {
        return recusaDoWhatsapp(erro, "outro");
      }
      return sucesso({
        grupos: grupos
          .map((g): GrupoNoWhatsapp => {
            const naPlataforma = grupoPeloIdentificador(state, g.identificadorExterno);
            return {
              identificadorExterno: g.identificadorExterno,
              nome: g.nome.trim() || "Grupo sem nome",
              participantes: g.participantes.length,
              papelDoCanal: g.papelDoCanal ?? "participante",
              ...(naPlataforma ? { grupoId: naPlataforma.id } : {}),
            };
          })
          .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
      });
    },

    async importar(membro, canalId, identificadores) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId);
      const negado = recusaDeMembroAtivo(state, membro.id) ?? recusaDoCanal(state, canalId, "gruposAdministraveis", crm);
      if (negado) return recusa(409, negado, { codigo: "RECUSA_DO_DOMINIO" });
      const unicos = [...new Set(identificadores)];
      if (unicos.length === 0) return recusa(409, "Escolha ao menos um grupo para importar.", { codigo: "RECUSA_DO_DOMINIO", campo: "grupos" });
      const novos = unicos.filter((id) => !grupoPeloIdentificador(state, id));
      if (novos.length === 0) return recusa(409, "Os grupos escolhidos já estão na plataforma.", { codigo: "JA_IMPORTADOS" });
      const provedor = await deps.provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === canalId)!);
      if (!provedor.ok) return provedor;

      // Cada grupo escolhido é relido (o Papel do número provado e o link): a lista que a pessoa viu pode ter envelhecido.
      const grupos: GrupoDoProvedor[] = [];
      const avisos: string[] = [];
      for (const identificador of novos) {
        let remoto: GrupoDoProvedor | null;
        try {
          remoto = await provedor.valor.ler(identificador);
        } catch (erro) {
          if (grupos.length === 0) return recusaDoWhatsapp(erro, "outro");
          avisos.push("O WhatsApp não respondeu sobre um dos grupos: importe-o de novo depois.");
          break;
        }
        if (remoto) grupos.push(remoto);
        else avisos.push("Um dos grupos escolhidos não aparece mais para o número.");
      }
      if (grupos.length === 0) return recusa(409, "O WhatsApp não mostra mais os grupos escolhidos ao número.", { codigo: "GRUPO_INACESSIVEL" });

      const gravado = await gravar(membro, {
        numeros: (s, c) => numerosAResolver("importarGruposDoCanal", s, [canalId, { grupos }], c),
        canalId,
        operacao: (s, c) => importarGruposDoCanal(s, membro.id, canalId, { grupos }, c),
      });
      if (!gravado.ok) return gravado;
      return responder(membro, gravado.valor, [...new Set(avisos)], {});
    },

    async sincronizar(membro, grupoId) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId);
      const conferido = conferirSincronizacaoDoGrupo(state, membro.id, grupoId, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo, canal } = conferido.value;
      let doProvedor: GrupoDoProvedor | null = null;
      if (canal && grupo.identificadorExterno) {
        const provedor = await deps.provedorDoCanal(membro.workspaceId, canal);
        if (!provedor.ok) return provedor;
        try {
          doProvedor = await provedor.valor.ler(grupo.identificadorExterno);
        } catch (erro) {
          return recusaDoWhatsapp(erro, "outro");
        }
      }
      const gravado = await gravar(membro, {
        numeros: (s, c) => numerosAResolver("sincronizarGrupo", s, [grupoId, { doProvedor }], c),
        canalId: grupo.canalId,
        operacao: (s, c) => sincronizarGrupo(s, membro.id, grupoId, { doProvedor }, c),
      });
      if (!gravado.ok) return gravado;
      return responder(membro, gravado.valor, [], {});
    },

    async editar(membro, grupoId, entrada) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId);
      const conferido = conferirEdicaoDoGrupo(state, membro.id, grupoId, entrada, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo, nome, descricao, configuracoes } = conferido.value;
      const pedidos: Array<{ readonly aplicar: (p: ProvedorDeGrupos, id: string) => Promise<void>; readonly mudanca: EditarGrupoInput; readonly rotulo: string }> = [];
      if (nome !== undefined) pedidos.push({ aplicar: (p, id) => p.mudarNome(id, nome), mudanca: { nome }, rotulo: "o nome" });
      if (descricao !== undefined) pedidos.push({ aplicar: (p, id) => p.mudarDescricao(id, descricao), mudanca: { descricao }, rotulo: "a descrição" });
      for (const chave of Object.keys(configuracoes ?? {}) as Array<keyof ConfiguracoesDoGrupo>) {
        const valor = configuracoes![chave]!;
        pedidos.push({ aplicar: (p, id) => p.mudarConfiguracao(id, chave, valor), mudanca: { configuracoes: { [chave]: valor } }, rotulo: "uma das configurações" });
      }

      const aplicado: { nome?: string; descricao?: string; configuracoes?: Partial<ConfiguracoesDoGrupo> } = {};
      const avisos: string[] = [];
      if (pedidos.length > 0) {
        const provedor = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
        if (!provedor.ok) return provedor;
        for (const pedido of pedidos) {
          try {
            await pedido.aplicar(provedor.valor, grupo.identificadorExterno ?? "");
          } catch (erro) {
            if (Object.keys(aplicado).length === 0) return recusaDoWhatsapp(erro, "outro");
            avisos.push(`O WhatsApp não aplicou ${pedido.rotulo}: o resto foi gravado.`);
            continue;
          }
          if (pedido.mudanca.nome !== undefined) aplicado.nome = pedido.mudanca.nome;
          if (pedido.mudanca.descricao !== undefined) aplicado.descricao = pedido.mudanca.descricao;
          if (pedido.mudanca.configuracoes) aplicado.configuracoes = { ...aplicado.configuracoes, ...pedido.mudanca.configuracoes };
        }
      }
      const gravado = await gravar(membro, { operacao: (s, c) => editarGrupo(s, membro.id, grupoId, aplicado, c) });
      if (!gravado.ok) return gravado;
      return responder(membro, gravado.valor, avisos, {});
    },

    async adicionarParticipantes(membro, grupoId, entrada) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId, () => entrada.contactIds);
      const conferido = conferirAdicaoDeParticipantes(state, membro.id, grupoId, entrada, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo, aAdicionar } = conferido.value;
      const recusados: Array<{ numero: string; motivo: string }> = [];
      const avisos: string[] = [];
      let comoAdministrador = entrada.comoAdministrador === true;
      if (aAdicionar.length > 0) {
        const provedor = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
        if (!provedor.ok) return provedor;
        const jid = grupo.identificadorExterno ?? "";
        try {
          const desfechos = await provedor.valor.participantes(jid, "adicionar", aAdicionar.map((p) => p.numero));
          for (const d of desfechos) if (!d.ok) recusados.push({ numero: d.alvo, motivo: d.motivo ?? "O WhatsApp recusou." });
        } catch (erro) {
          return recusaDoWhatsapp(erro, "outro");
        }
        const entraram = aAdicionar.filter((p) => !recusados.some((r) => mesmoNumero(r.numero, p.numero)));
        if (comoAdministrador && entraram.length > 0) {
          const promovidos = await provedor.valor.participantes(jid, "promover", entraram.map((p) => p.numero)).catch(() => []);
          if (promovidos.length !== entraram.length || promovidos.some((d) => !d.ok)) {
            comoAdministrador = false;
            avisos.push("Entraram como membros: o WhatsApp não os promoveu a administradores.");
          }
        }
      }
      const gravado = await gravar(membro, {
        contatoIds: () => entrada.contactIds,
        operacao: (s, c) => adicionarParticipantes(s, membro.id, grupoId, { contactIds: entrada.contactIds, comoAdministrador, recusadosPeloProvedor: recusados }, c),
      });
      if (!gravado.ok) {
        if (aAdicionar.length > recusados.length) {
          const provedor = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
          if (provedor.ok) await espelharDepoisDaRecusa(membro, grupo, provedor.valor, "adicionar", gravado.codigo);
        }
        return gravado;
      }
      return responder(membro, gravado.valor, avisos, {});
    },

    async removerParticipante(membro, grupoId, participacaoId) {
      const contatoDaParticipacao = (s: DataState) => {
        const p = s.grupos.find((g) => g.id === grupoId)?.participacoes.find((x) => x.id === participacaoId);
        return p?.contactId ? [p.contactId] : [];
      };
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId, contatoDaParticipacao);
      const conferido = conferirRemocaoDeParticipante(state, membro.id, grupoId, participacaoId, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo, participacao } = conferido.value;
      const provedor = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
      if (!provedor.ok) return provedor;
      try {
        const [d] = await provedor.valor.participantes(grupo.identificadorExterno ?? "", "remover", [participacao.identificadorExternoDoParticipante]);
        if (!d?.ok) return recusa(409, d?.motivo ?? FRASES_DO_WHATSAPP.recusou, { codigo: "WHATSAPP_RECUSOU" });
      } catch (erro) {
        return recusaDoWhatsapp(erro, "outro");
      }
      const gravado = await gravar(membro, { contatoIds: contatoDaParticipacao, operacao: (s, c) => removerParticipante(s, membro.id, grupoId, participacaoId, c) });
      if (!gravado.ok) {
        await espelharDepoisDaRecusa(membro, grupo, provedor.valor, "remover", gravado.codigo);
        return gravado;
      }
      return responder(membro, gravado.valor, [], {});
    },

    async mudarPapel(membro, grupoId, participacaoId, papel) {
      const contatoDaParticipacao = (s: DataState) => {
        const p = s.grupos.find((g) => g.id === grupoId)?.participacoes.find((x) => x.id === participacaoId);
        return p?.contactId ? [p.contactId] : [];
      };
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId, contatoDaParticipacao);
      const conferido = conferirMudancaDePapel(state, membro.id, grupoId, participacaoId, papel, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo, participacao, mudaAlgo } = conferido.value;
      let provedor: ProvedorDeGrupos | undefined;
      if (mudaAlgo) {
        const obtido = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
        if (!obtido.ok) return obtido;
        provedor = obtido.valor;
        try {
          const [d] = await provedor.participantes(grupo.identificadorExterno ?? "", papel === "administrador" ? "promover" : "rebaixar", [participacao.identificadorExternoDoParticipante]);
          if (!d?.ok) return recusa(409, d?.motivo ?? FRASES_DO_WHATSAPP.recusou, { codigo: "WHATSAPP_RECUSOU" });
        } catch (erro) {
          return recusaDoWhatsapp(erro, "outro");
        }
      }
      const operacao = papel === "administrador" ? promoverParticipante : rebaixarParticipante;
      const gravado = await gravar(membro, { contatoIds: contatoDaParticipacao, operacao: (s, c) => operacao(s, membro.id, grupoId, participacaoId, c) });
      if (!gravado.ok) {
        if (provedor) await espelharDepoisDaRecusa(membro, grupo, provedor, papel === "administrador" ? "promover" : "rebaixar", gravado.codigo);
        return gravado;
      }
      return responder(membro, gravado.valor, [], {});
    },

    async regenerarLink(membro, grupoId) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId);
      const conferido = conferirRegeneracaoDoLink(state, membro.id, grupoId, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const grupo = conferido.value;
      const provedor = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
      if (!provedor.ok) return provedor;
      let linkDeConvite: string;
      try {
        linkDeConvite = await provedor.valor.regenerarLink(grupo.identificadorExterno ?? "");
      } catch (erro) {
        return recusaDoWhatsapp(erro, "outro");
      }
      const gravado = await gravar(membro, { operacao: (s, c) => regenerarLinkDeConvite(s, membro.id, grupoId, { linkDeConvite }, c) });
      if (!gravado.ok) {
        await espelharDepoisDaRecusa(membro, grupo, provedor.valor, "regenerar link", gravado.codigo);
        return gravado;
      }
      return responder(membro, gravado.valor, [], {});
    },

    async enviarConvites(membro, grupoId, contactIds) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId, () => contactIds);
      const conferido = conferirEnvioDeConvite(state, membro.id, grupoId, contactIds, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { canalId, convites } = conferido.value;
      const falhas = [...conferido.value.falhas];
      const enviados: Id[] = [];
      // Um por vez: cada convite é uma Mensagem na fila de saída do Canal, e a recusa de um não impede os outros.
      for (const convite of convites) {
        const enviado = await deps.enviarTexto(membro, canalId, convite.contactId, convite.texto);
        if (enviado.ok) enviados.push(convite.contactId);
        else falhas.push({ contactId: convite.contactId, motivo: `${convite.nome}: ${enviado.error}` });
      }
      if (enviados.length === 0) {
        return recusa(409, falhas.length > 0 ? `Nenhum convite saiu. ${falhas.map((f) => f.motivo).join(" ")}` : "Nenhum convite saiu.", { codigo: "NENHUM_CONVITE" });
      }
      const gravado = await gravar(membro, { contatoIds: () => enviados, operacao: (s, c) => registrarEnvioDeConvite(s, membro.id, grupoId, enviados, c) });
      if (!gravado.ok) return gravado;
      return responder(membro, gravado.valor, [], { enviados, falhas });
    },

    async sair(membro, grupoId, entrada) {
      const { state, crm } = await lerParaConferirNoEspaco(membro.workspaceId);
      const conferido = conferirSaidaDoGrupo(state, membro.id, grupoId, entrada, crm);
      if (!conferido.ok) return recusaDoDominio(conferido);
      const { grupo } = conferido.value;
      const provedor = await provedorDoCanal(membro.workspaceId, crm.canais.find((c) => c.id === grupo.canalId));
      if (!provedor.ok) return provedor;
      try {
        await provedor.valor.sair(grupo.identificadorExterno ?? "");
      } catch (erro) {
        return recusaDoWhatsapp(erro, "outro");
      }
      const gravado = await gravar(membro, { operacao: (s, c) => sairDoGrupo(s, membro.id, grupoId, entrada, c) });
      if (!gravado.ok) {
        await espelharDepoisDaRecusa(membro, grupo, provedor.valor, "sair", gravado.codigo);
        return gravado;
      }
      return responder(membro, gravado.valor, [], {});
    },
  };
}

/**
 * O convite sai como qualquer resposta da Caixa: na Conversa aberta do Contato com o Canal, ou numa Conversa nova com o
 * convite como primeira Mensagem. A Mensagem vai à fila de saída (`mensagem.enviar.v1`) e o worker a entrega; a permissão
 * do CRM (criar Conversa, enviar Mensagem) é conferida pelos próprios serviços, com o Membro da sessão.
 */
export function criarEnvioDeTextoPelaCaixa(deps: { readonly pool: () => Pool; readonly conversas: ServicoDeConversas; readonly mensagens: ServicoDeMensagens }): EnviarTextoAoContato {
  const naAberta = async (membro: MembroDaSessao, canalId: string, contatoId: string, texto: string) => {
    const aberta = await criarRepositorioDeConversasPg(deps.pool()).abertaDoPar(membro.workspaceId, contatoId, canalId);
    return aberta ? deps.mensagens.enviar(membro, { conversaId: aberta.id, direcao: "enviada", conteudo: texto }) : undefined;
  };
  return async (membro, canalId, contatoId, texto) => {
    const naConversaAberta = await naAberta(membro, canalId, contatoId, texto);
    if (naConversaAberta) return naConversaAberta;
    const criada = await deps.conversas.criar(membro, { canalId, contatoId, mensagem: { conteudo: texto } });
    // Outra aba abriu a Conversa no mesmo instante: o convite vai nela.
    if (!criada.ok && criada.codigo === "CONVERSA_JA_ABERTA") return (await naAberta(membro, canalId, contatoId, texto)) ?? criada;
    return criada;
  };
}
