/**
 * As rotas de Ferramentas que mexem no WhatsApp (Sessão 6, 6.4.1). Os gestos de Grupo que mudam o grupo de verdade
 * saíram de `POST /operacoes/:nome` (o cliente forjaria a resposta do WhatsApp) e vêm para cá: cada rota confere, chama
 * o WhatsApp e só então grava (`servicos/ferramentas/grupos.ts`).
 *
 *   POST   /ferramentas/grupos                                                   criar (201)
 *   GET    /ferramentas/canais/:canalId/grupos-no-whatsapp                       os grupos do número, para escolher
 *   POST   /ferramentas/canais/:canalId/importar-grupos                          importar os escolhidos
 *   POST   /ferramentas/grupos/:id/sincronizar                                   reler do WhatsApp
 *   PATCH  /ferramentas/grupos/:id                                               nome, descrição, configurações
 *   POST   /ferramentas/grupos/:id/participantes                                 adicionar Contatos
 *   DELETE /ferramentas/grupos/:id/participantes/:participacaoId                 remover
 *   POST   /ferramentas/grupos/:id/participantes/:participacaoId/promover        promover a administrador
 *   POST   /ferramentas/grupos/:id/participantes/:participacaoId/rebaixar        rebaixar a membro
 *   POST   /ferramentas/grupos/:id/link/regenerar                                novo Link de convite
 *   POST   /ferramentas/grupos/:id/convites                                      mandar o Link a Contatos (pela Caixa)
 *   POST   /ferramentas/grupos/:id/sair                                          o número sai do grupo
 *   POST   /ferramentas/grupos/:id/mensagens                                     Mensagem ao Grupo, pela fila de saída (201)
 *
 * O envelope é o do CRM (`./crm/comum.ts`): `{ ok: true, dados }`, e a recusa nunca viaja em 200. `dados` traz a
 * gravação recortada para o Membro (o mesmo recorte de `POST /operacoes`) e `avisos`, o que o WhatsApp não fez quando
 * fez só parte. Registradas na raiz de `app.ts`: herdam o JWT de Membro, e o suspenso não escreve.
 *
 * A Mensagem ao Grupo (6.6.5) é a exceção: não espera o WhatsApp. Ela grava a Mensagem `pendente` na Conversa do Grupo
 * (`plataforma.conversas`) e o evento do outbox, e `dados` é `{ conversa, mensagem }`, como `POST /mensagens`.
 */

import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { criarObterProvedorDeGrupos } from "../mensageria/provedores/evolution/grupos";
import { pool } from "../persistencia/conexao";
import { recusarSuspensoNaEscrita } from "../plugins/autenticacao";
import { criarAcessoAoCrmPg, type AcessoAoCrm } from "../servicos/crm/acesso";
import { criarServicoDeConversas } from "../servicos/crm/conversas";
import { criarServicoDeMensagens } from "../servicos/crm/mensagens";
import { criarEnvioDeTextoPelaCaixa, criarServicoDeGrupos, type ServicoDeGrupos } from "../servicos/ferramentas/grupos";
import { criarServicoDeMensagemAoGrupo, type ServicoDeMensagemAoGrupo } from "../servicos/ferramentas/mensagem-ao-grupo";
import type { ObterProvedorDeGrupos } from "../servicos/ferramentas/provedor-de-grupos";
import { responder } from "./crm/comum";

const ID = z.string().min(1).max(64);
const PARAMS_GRUPO = z.object({ id: ID }).strict();
const PARAMS_CANAL = z.object({ canalId: ID }).strict();
const PARAMS_PARTICIPACAO = z.object({ id: ID, participacaoId: ID }).strict();

/** O identificador de um grupo do WhatsApp: dígitos (e o hífen dos grupos antigos) em `@g.us`. */
const JID_DE_GRUPO = z.string().regex(/^[0-9-]{5,40}@g\.us$/, "Identificador de grupo inválido.");

/** O nome cabe nos 100 caracteres do WhatsApp; a descrição, nos 2.048. O domínio confere o limite do provedor de novo. */
const NOME = z.string().trim().min(1).max(100);
const DESCRICAO = z.string().max(2048);

/** As Configurações que a Evolution muda. A aprovação de entrada não tem rota nela (6.1.2): fica de fora. */
const CONFIGURACOES = z
  .object({
    somenteAdministradoresEnviam: z.boolean().optional(),
    somenteAdministradoresEditamDados: z.boolean().optional(),
    somenteAdministradoresAdicionamParticipantes: z.boolean().optional(),
  })
  .strict();

/** A foto ou a capa, já recortada e reduzida na tela, como data URL (o domínio confere tipo e teto de 5 MB). */
const IMAGEM = z
  .object({
    nome: z.string().max(200),
    url: z.string().max(7 * 1024 * 1024),
    tamanhoBytes: z.number().int().min(0),
  })
  .strict();

const CAPTACAO = z
  .object({
    estado: z.enum(["ativa", "inativa"]).optional(),
    limiteDeCliques: z.number().int().min(0).optional(),
    tetoDeCaptacao: z.number().int().min(0).optional(),
  })
  .strict();

const CONTATOS = z.array(ID).max(256);

const NOVO_GRUPO = z
  .object({
    canalId: ID,
    nome: NOME,
    descricao: DESCRICAO.optional(),
    configuracoes: CONFIGURACOES.optional(),
    participantesIniciaisContactIds: CONTATOS.optional(),
    administradoresContactIds: CONTATOS.optional(),
    contatoCriadorId: ID.optional(),
    foto: IMAGEM.optional(),
    capa: IMAGEM.optional(),
    captacao: CAPTACAO.optional(),
  })
  .strict();

const EDICAO = z
  .object({ nome: NOME.optional(), descricao: DESCRICAO.optional(), configuracoes: CONFIGURACOES.optional() })
  .strict()
  .refine((corpo) => Object.keys(corpo).length > 0, { message: "Informe ao menos um campo para editar." });

const IMPORTACAO = z.object({ grupos: z.array(JID_DE_GRUPO).min(1).max(50) }).strict();
const ADICAO = z.object({ contactIds: CONTATOS.min(1), comoAdministrador: z.boolean().optional() }).strict();
const CONVITES = z.object({ contactIds: z.array(ID).min(1).max(100) }).strict();
/** O texto da Mensagem ao Grupo; o domínio confere o vazio e o teto de novo (`conferirEnvioAoGrupo`). */
const MENSAGEM_AO_GRUPO = z.object({ conteudo: z.string().max(10_000) }).strict();
/** Sem corpo vale `{}`: só o Grupo em que o Canal é o único administrador exige a confirmação. */
const SAIDA = z.object({ entendiIrreversivel: z.boolean().optional() }).strict().optional();

export interface OpcoesDeFerramentas {
  /** Padrão: o `pool()` do processo. */
  readonly pool?: () => Pool;
  /** Injeção só para teste: troca o serviço real por um falso, sem banco nem WhatsApp. */
  readonly grupos?: ServicoDeGrupos;
  /** Injeção só para teste: o serviço REAL de Grupos com o WhatsApp apontado para o servidor falso. */
  readonly provedorDoCanal?: ObterProvedorDeGrupos;
  /** Padrão: lê Papel e Membro de `plataforma.registros`. */
  readonly acesso?: AcessoAoCrm;
  /** Injeção só para teste: troca o serviço da Mensagem ao Grupo por um falso. */
  readonly mensagemAoGrupo?: ServicoDeMensagemAoGrupo;
}

export async function rotasDeFerramentas(app: FastifyInstance, opcoes: OpcoesDeFerramentas = {}): Promise<void> {
  // O Membro suspenso lê, mas não escreve: recusado antes de validar o corpo, como no CRM.
  app.addHook("preValidation", recusarSuspensoNaEscrita);
  const obterPool = opcoes.pool ?? pool;
  const grupos =
    opcoes.grupos ??
    (() => {
      const acesso = opcoes.acesso ?? criarAcessoAoCrmPg(obterPool);
      return criarServicoDeGrupos({
        pool: obterPool,
        provedorDoCanal: opcoes.provedorDoCanal ?? criarObterProvedorDeGrupos({ pool: obterPool }),
        enviarTexto: criarEnvioDeTextoPelaCaixa({
          pool: obterPool,
          conversas: criarServicoDeConversas({ pool: obterPool, acesso }),
          mensagens: criarServicoDeMensagens({ pool: obterPool, acesso }),
        }),
        registrar: (nivel, mensagem, dados) => app.log[nivel](dados ?? {}, mensagem),
      });
    })();
  const mensagemAoGrupo =
    opcoes.mensagemAoGrupo ?? criarServicoDeMensagemAoGrupo({ pool: obterPool, acesso: opcoes.acesso ?? criarAcessoAoCrmPg(obterPool) });
  const rotas = app.withTypeProvider<ZodTypeProvider>();

  // A foto e a capa viajam como data URL: o teto do corpo acompanha o das duas imagens (5 MB cada, em base64).
  rotas.post("/ferramentas/grupos", { schema: { body: NOVO_GRUPO }, bodyLimit: 16 * 1024 * 1024 }, async (request, reply) =>
    responder(reply, await grupos.criar(request.membro, request.body), 201),
  );

  rotas.get("/ferramentas/canais/:canalId/grupos-no-whatsapp", { schema: { params: PARAMS_CANAL } }, async (request, reply) =>
    responder(reply, await grupos.gruposNoWhatsapp(request.membro, request.params.canalId)),
  );

  rotas.post("/ferramentas/canais/:canalId/importar-grupos", { schema: { params: PARAMS_CANAL, body: IMPORTACAO } }, async (request, reply) =>
    responder(reply, await grupos.importar(request.membro, request.params.canalId, request.body.grupos)),
  );

  rotas.post("/ferramentas/grupos/:id/sincronizar", { schema: { params: PARAMS_GRUPO } }, async (request, reply) =>
    responder(reply, await grupos.sincronizar(request.membro, request.params.id)),
  );

  rotas.patch("/ferramentas/grupos/:id", { schema: { params: PARAMS_GRUPO, body: EDICAO } }, async (request, reply) =>
    responder(reply, await grupos.editar(request.membro, request.params.id, request.body)),
  );

  rotas.post("/ferramentas/grupos/:id/participantes", { schema: { params: PARAMS_GRUPO, body: ADICAO } }, async (request, reply) =>
    responder(reply, await grupos.adicionarParticipantes(request.membro, request.params.id, request.body)),
  );

  rotas.delete("/ferramentas/grupos/:id/participantes/:participacaoId", { schema: { params: PARAMS_PARTICIPACAO } }, async (request, reply) =>
    responder(reply, await grupos.removerParticipante(request.membro, request.params.id, request.params.participacaoId)),
  );

  rotas.post("/ferramentas/grupos/:id/participantes/:participacaoId/promover", { schema: { params: PARAMS_PARTICIPACAO } }, async (request, reply) =>
    responder(reply, await grupos.mudarPapel(request.membro, request.params.id, request.params.participacaoId, "administrador")),
  );

  rotas.post("/ferramentas/grupos/:id/participantes/:participacaoId/rebaixar", { schema: { params: PARAMS_PARTICIPACAO } }, async (request, reply) =>
    responder(reply, await grupos.mudarPapel(request.membro, request.params.id, request.params.participacaoId, "membro")),
  );

  rotas.post("/ferramentas/grupos/:id/link/regenerar", { schema: { params: PARAMS_GRUPO } }, async (request, reply) =>
    responder(reply, await grupos.regenerarLink(request.membro, request.params.id)),
  );

  rotas.post("/ferramentas/grupos/:id/convites", { schema: { params: PARAMS_GRUPO, body: CONVITES } }, async (request, reply) =>
    responder(reply, await grupos.enviarConvites(request.membro, request.params.id, request.body.contactIds)),
  );

  rotas.post("/ferramentas/grupos/:id/sair", { schema: { params: PARAMS_GRUPO, body: SAIDA } }, async (request, reply) =>
    responder(reply, await grupos.sair(request.membro, request.params.id, request.body ?? {})),
  );

  rotas.post("/ferramentas/grupos/:id/mensagens", { schema: { params: PARAMS_GRUPO, body: MENSAGEM_AO_GRUPO } }, async (request, reply) =>
    responder(reply, await mensagemAoGrupo.enviar(request.membro, request.params.id, request.body), 201),
  );
}
