/**
 * Monta o Fastify inteiro — CORS, validação/serialização por zod, rota de
 * saúde, tratamento de erro — mas NUNCA escuta uma porta.
 *
 * É essa separação que permite `app.inject()` nos testes: monta o app,
 * injeta uma requisição fake, sem abrir socket nem depender de banco ou de
 * `SUPABASE_*` (D-DEC-09). Quem de fato escuta é `index.ts`, que chama
 * `listen()` em cima do que `buildApp()` devolve.
 */

import cors from "@fastify/cors";
import {
  hasZodFastifySchemaValidationErrors,
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import Fastify, { type FastifyInstance, type FastifyRequest, type FastifyServerOptions } from "fastify";
import { verificarTokenDoSupabase, type VerificarToken } from "./autenticacao/verificar-token";
import { capturarErroNoSentry } from "./observabilidade/sentry";
import { carregarEnv, pool } from "./persistencia/conexao";
import { membroPorUsuario } from "./persistencia/membros";
import { registrarAutenticacao, type OpcoesDeAutenticacao } from "./plugins/autenticacao";
import {
  PREFIXO_ROTAS_DE_SERVICO,
  registrarAutenticacaoDeServico,
  type OpcoesDeAutenticacaoDeServico,
} from "./plugins/autenticacao-servico";
import { rotasDeClassificacoes, type OpcoesDeClassificacoes } from "./rotas/classificacoes";
import { rotasDeCrm, type OpcoesDeCrm } from "./rotas/crm";
import { rotasDeFerramentas, type OpcoesDeFerramentas } from "./rotas/ferramentas";
import { rotasDeEstado } from "./rotas/estado";
import { rotasDeEventos, type OpcoesDeEventos } from "./rotas/eventos";
import { rotasDeAnexosDaTarefa } from "./rotas/anexos-da-tarefa";
import { rotasDeFinanceiro, type OpcoesDeFinanceiro } from "./rotas/financeiro";
import { rotasDeFormulariosPublicos, type OpcoesDeFormulariosPublicos } from "./rotas/formularios-publicos";
import { rotasDeDocs, type OpcoesDeDocs } from "./rotas/docs";
import { rotasDeTarefas, type OpcoesDeTarefas } from "./rotas/tarefas";
import { rotasDeTarefasPublicas, type OpcoesDeTarefasPublicas } from "./rotas/tarefas-publicas";
import { rotasDaCaptacaoPublica, type OpcoesDaCaptacaoPublica } from "./rotas/captacao-publica";
import { rotasDeWebhookMeta, type OpcoesDeWebhookMeta } from "./rotas/webhook-meta";
import { rotasDeWebhooksDeMensageria, type OpcoesDeWebhooksDeMensageria } from "./rotas/webhooks-de-mensageria";
import { criarEsquecimentoDoInstagram } from "./mensageria/provedores/instagram/desautorizacao";
import { criarEntradaDoInstagram } from "./mensageria/provedores/instagram/entrada";
import { criarEntradaDaCloudApi } from "./mensageria/provedores/whatsapp-cloud/entrada";
import { criarSincronizadorDeModelos } from "./mensageria/provedores/whatsapp-cloud/sincronizacao";
import { rotasDeIntegracaoDeSolicitacoes } from "./rotas/integracao-solicitacoes";
import { rotasDeOperacoes } from "./rotas/operacoes";
import { rotasDeConvites } from "./rotas/convites";
import { rotasDeMembros, type OpcoesDeMembros } from "./rotas/membros";

export interface OpcoesDoApp {
  /** Padrão: `process.env.WORKSPACE_ID ?? "ws_n1"`. */
  readonly workspaceId?: string;
  /**
   * Origens permitidas pelo CORS, separadas por vírgula (a Vercel tem a URL
   * de produção e a do domínio próprio). Padrão: `process.env.WEB_ORIGIN ?? "http://localhost:3001"`.
   */
  readonly webOrigin?: string;
  /**
   * Quem pode dizer o IP de quem chamou pelo `X-Forwarded-For` — o
   * `trustProxy` do Fastify, em endereços ou faixas separados por vírgula
   * (`loopback` vale). Padrão: `process.env.TRUST_PROXY`; vazio, ninguém. Na
   * VPS é `loopback`: sem ele, atrás do nginx todo `request.ip` vira
   * 127.0.0.1 e o limite de taxa por IP do Formulário público vira um balde
   * só para a internet inteira.
   */
  readonly trustProxy?: string;
  /** Padrão: `verificarTokenDoSupabase`. Testes injetam um stub, sem rede. */
  readonly verificarToken?: VerificarToken;
  /** Padrão: `membroPorUsuario`. Testes injetam um stub, sem banco. */
  readonly resolverMembro?: OpcoesDeAutenticacao["resolverMembro"];
  /** Padrão: `resolverCredencial` de `persistencia/credenciais-de-servico.ts`. Testes injetam um stub, sem banco. */
  readonly resolverCredencial?: OpcoesDeAutenticacaoDeServico["resolverCredencial"];
  /**
   * Padrão: `false` em teste. No boot (`index.ts`) é `opcoesDoLogger()`
   * (`./observabilidade/log.ts`): o objeto de opções do logger, com o segredo
   * de link mascarado e os tokens censurados (D-18).
   */
  readonly logger?: boolean | FastifyServerOptions["logger"];
  /**
   * SÓ PARA TESTE. As sete rotas reais de `/v1/integrations/payment-requests/*`
   * (Plan 02-13, `rotasDeIntegracaoDeSolicitacoes`) já nascem direto aqui
   * dentro, em `app.ts` — este gancho continua existindo só para
   * `autenticacao-servico.test.ts` registrar rotas de prova adicionais
   * DENTRO do mesmo plugin encapsulado do prefixo, o único jeito de uma rota
   * herdar `registrarAutenticacaoDeServico` (uma rota adicionada em `app`
   * depois de `buildApp()` devolver seria irmã desse plugin, não filha — não
   * herdaria o hook).
   */
  readonly rotasDeIntegracaoParaTeste?: (integracao: FastifyInstance) => void;
  /**
   * Plan 02-16 — as três rotas públicas do Formulário (`./rotas/formularios-publicos.ts`)
   * aceitam a mesma injeção de dependência dos outros pontos deste arquivo:
   * testes trocam `lerEstado` por um stub sem banco e os limites de taxa por
   * janelas curtas, sem precisar de `DATABASE_URL` (D-DEC-09).
   */
  readonly formulariosPublicos?: Omit<OpcoesDeFormulariosPublicos, "workspaceId">;
  /** PARA-05 — a leitura pública da Tarefa por link, mesmo gancho `publica: true`. */
  readonly tarefasPublicas?: Omit<OpcoesDeTarefasPublicas, "workspaceId">;
  /** Sessão 6 (6.6.3) — o endereço público do Link de Captação, mesmo gancho `publica: true`. */
  readonly captacaoPublica?: Omit<OpcoesDaCaptacaoPublica, "workspaceId">;
  /** Os webhooks da Meta (WhatsApp oficial e Instagram): testes injetam o token e os segredos em vez de ler o ambiente. */
  readonly webhookMeta?: OpcoesDeWebhookMeta;
  /**
   * Fase 16 (16-03) — o webhook de mensageria por Canal (`POST /webhooks/mensageria/:canalId`): testes injetam o
   * cofre, o registro de provedores, o limite por IP e um acordador em vez de ler o ambiente; `index.ts` liga o
   * acordador ao processador de entrada quando `MENSAGERIA_WORKER_ATIVO=true`.
   */
  readonly webhooksDeMensageria?: OpcoesDeWebhooksDeMensageria;
  /**
   * Plan 02-24 — `POST /v1/integrations/payment-approvals/classifications`
   * (`./rotas/classificacoes.ts`) aceita o mesmo padrão de injeção: testes
   * trocam o `Relogio` por `relogioFixo`, sem esperar tempo real para provar
   * a janela de 90 dias do fallback de comentário (D-10, V02-08B).
   */
  readonly classificacoes?: OpcoesDeClassificacoes;
  /** Fase 4 (04-05) — troca o cliente de leituras do Financeiro por um falso, sem rede. */
  readonly financeiro?: OpcoesDeFinanceiro;
  /** Fase 18 (18-09) — SÓ PARA TESTE: troca a leitura das Tarefas por recurso (o padrão lê o Espaço pelo cache). */
  readonly tarefas?: OpcoesDeTarefas;
  /** Fase 19 (19-04) — SÓ PARA TESTE: troca a leitura do corpo do Documento (o padrão lê o Espaço pelo cache). */
  readonly docs?: OpcoesDeDocs;
  /** Fase 7 (07-01) — SÓ PARA TESTE: troca o serviço (ou o pool) do CRM por um falso, sem banco. */
  readonly crm?: OpcoesDeCrm;
  /** Sessão 6 (6.4.1) — SÓ PARA TESTE: troca o serviço de Grupos, ou só o WhatsApp dele, por um falso. */
  readonly ferramentas?: OpcoesDeFerramentas;
  /** 12.3.2 — o Auth do reenvio de convite; os testes passam um falso. */
  readonly membros?: OpcoesDeMembros;
  /**
   * Fase 16 (16-07, D-16-01) — o tempo real: `GET /eventos` entrega por SSE o que o hub recebe do ouvinte `LISTEN`.
   * `index.ts` cria o hub antes do `buildApp` e o encerra antes do `app.close()`; sem `hub` a rota responde 503
   * `TEMPO_REAL_INDISPONIVEL` e a tela cai na releitura de 5 s. Testes injetam a batida e a duração máxima.
   */
  readonly eventos?: OpcoesDeEventos;
  /**
   * Fase 9 (09-13, D-13) — recebe o erro inesperado (o ramo 500 do tratador de
   * erro, e só ele). Padrão: `capturarErroNoSentry`, que não faz nada enquanto o
   * SDK não foi iniciado (sem `SENTRY_DSN`). Testes injetam um espião.
   */
  readonly capturarErro?: (erro: unknown) => void;
  /**
   * Fase 9 (09-13, 1.7.4) — liga `GET /diagnostico/erro-de-prova`, a rota que
   * lança de propósito para o dono provar o alerta do Sentry em homologação.
   * Padrão: `process.env.ERRO_DE_PROVA_ATIVO === "true"`. Nunca em produção.
   */
  readonly erroDeProvaAtivo?: boolean;
}

export function buildApp(opcoes: OpcoesDoApp = {}): FastifyInstance {
  // Os padrões de porta/origem/workspace vêm de `apps/api/.env` quando não
  // passados por opção — os testes passam tudo explícito e nunca dependem
  // deste arquivo existir.
  carregarEnv();

  const workspaceId = opcoes.workspaceId ?? process.env.WORKSPACE_ID ?? "ws_n1";
  const webOrigins = (opcoes.webOrigin ?? process.env.WEB_ORIGIN ?? "http://localhost:3001")
    .split(",")
    .map((origem) => origem.trim())
    .filter(Boolean);
  const trustProxy = opcoes.trustProxy ?? process.env.TRUST_PROXY ?? "";
  const capturarErro = opcoes.capturarErro ?? capturarErroNoSentry;
  const erroDeProvaAtivo = opcoes.erroDeProvaAtivo ?? process.env.ERRO_DE_PROVA_ATIVO === "true";

  const app = Fastify({ logger: opcoes.logger ?? false, ...(trustProxy ? { trustProxy } : {}) });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // Fase 9 (09-15, T-09-81) — o Fastify traz um parser embutido de `text/plain` que entrega o corpo como TEXTO.
  // Nenhuma rota desta API recebe `text/plain` (o JSON é `application/json`, o webhook da Meta registra o próprio
  // parser, e o Extrato é binário): com ele ligado, `text/plain` virava 400 "esperava objeto" pelo schema, depois de
  // ler o corpo inteiro como texto. Removido, é recusado como tipo de conteúdo, em 415, antes do schema.
  app.removeContentTypeParser("text/plain");

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ ok: false, error: "Rota não encontrada." });
  });

  app.setErrorHandler((erro, request, reply) => {
    // Entrada mal formada: o corpo carrega a mensagem do schema, sem stack.
    if (hasZodFastifySchemaValidationErrors(erro)) {
      const primeira = erro.validation[0]?.message ?? "entrada inválida";
      reply.status(400).send({ ok: false, error: `Entrada inválida: ${primeira}` });
      return;
    }
    // Erro do próprio Fastify com um status 4xx já definido (413 de
    // `bodyLimit`, 415 de content-type sem `addContentTypeParser` — Fase 4,
    // T-4-05) — a mensagem já é segura (do framework, sem stack nem detalhe
    // interno) e o código já é exatamente o que a rota espera; repassar em
    // vez de mascarar como 500 genérico, que esconderia a recusa por trás de
    // "Erro interno." e quebraria a mitigação que o `bodyLimit`/parser
    // restrito documentam.
    if (erro instanceof Error && "statusCode" in erro && typeof erro.statusCode === "number" && erro.statusCode >= 400 && erro.statusCode < 500) {
      reply.status(erro.statusCode).send({ ok: false, error: erro.message });
      return;
    }
    // Qualquer outro erro é inesperado: vai ao log do processo, nunca ao
    // corpo da resposta — o cliente não tem por que ver mensagem nem stack
    // de um bug interno (T-1-06). É também o ÚNICO ramo que vai ao Sentry
    // (D-13, T-09-64): o 400 do zod e o 4xx do Fastify são erro de quem chamou,
    // e carregam dado de entrada que não deve sair da máquina.
    request.log.error(erro);
    capturarErro(erro);
    reply.status(500).send({ ok: false, error: "Erro interno." });
  });

  // Allowlist explícita: nunca `*`. O `Authorization: Bearer` viaja com a
  // origem do navegador, então um CORS aberto deixaria qualquer site chamar
  // `apps/api` usando a sessão de quem estiver com outra aba logada
  // (T-1-03). `delegator` decide por requisição — `/v1/integrations/*`
  // nunca recebe cabeçalho `Access-Control-*` (`origin: false`): o
  // `automation/` é servidor-a-servidor e nenhuma origem de navegador deve
  // alcançá-lo (D-15). Registrado direto na raiz, na mesma posição de
  // antes deste plano: mover `cors` para dentro de um filho encapsulado
  // quebra o preflight de rotas registradas de forma síncrona nesse
  // mesmo filho (como `/saude`) — o `onRoute` que `@fastify/cors` usa
  // para gerar a rota `OPTIONS` automática só é instalado quando o avvio
  // carrega o plugin `cors`, o que acontece DEPOIS de qualquer `.get()`
  // síncrono chamado logo em seguida no mesmo corpo de função.
  //
  // O `delegator` PRECISA vir dentro de um objeto (`{ delegator: fn }`),
  // nunca como o segundo argumento direto de `register()`: o `avvio` (por
  // baixo do `register()` do Fastify) trata qualquer FUNÇÃO passada ali
  // como fábrica de opções — chamada uma única vez no boot, recebendo a
  // instância do Fastify, não a requisição — antes mesmo dessa função
  // chegar ao `@fastify/cors`. Passar a função direto faz `request` virar
  // a instância do servidor, não a requisição, e o hook nunca dispara de
  // verdade por requisição.
  // As rotas REST do CRM (Fase 7, D-03) usam PATCH e DELETE, e
  // `PUT /funis/:id/etapas/ordem` (07-04) é o único PUT; sem eles o preflight
  // do navegador recusa a escrita. Os métodos novos valem só para as origens
  // da allowlist (`webOrigins`): a allowlist, `credentials: false` e o
  // `origin: false` de `/v1/integrations` não mudam (T-07-04). As escritas da
  // Fase 4 continuam POST.
  const opcoesDeCors = {
    credentials: false,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE"],
    allowedHeaders: ["authorization", "content-type"],
  };
  app.register(cors, {
    delegator: (
      request: FastifyRequest,
      callback: (erro: Error | null, opcoes?: Record<string, unknown>) => void,
    ) => {
      const ehRotaDeServico =
        request.url === PREFIXO_ROTAS_DE_SERVICO || request.url.startsWith(`${PREFIXO_ROTAS_DE_SERVICO}/`);
      callback(null, { ...opcoesDeCors, origin: ehRotaDeServico ? false : webOrigins });
    },
  });

  // Registrado direto na raiz: toda rota que nascer depois daqui — em
  // QUALQUER filho, inclusive o de `/v1/integrations` abaixo — exige
  // token, a menos que se marque `config: { publica: true }` ou viva sob
  // `PREFIXO_ROTAS_DE_SERVICO` (o próprio hook trata essa exceção — ver
  // `plugins/autenticacao.ts`).
  registrarAutenticacao(app, {
    workspaceId,
    verificarToken: opcoes.verificarToken ?? verificarTokenDoSupabase,
    resolverMembro: opcoes.resolverMembro ?? membroPorUsuario,
  });

  app.get("/saude", { config: { publica: true } }, async () => ({
    ok: true,
    servico: "apps/api",
  }));

  // 1.7.4 (D-13) — a "rota de teste que lança, removida depois". Só existe com
  // `ERRO_DE_PROVA_ATIVO=true` (homologação, durante a prova do alerta do
  // Sentry, 09-19); registrada depois do hook de autenticação e sem
  // `config.publica`, então exige sessão como toda rota. Sai do código em 09-22.
  if (erroDeProvaAtivo) {
    app.get("/diagnostico/erro-de-prova", async () => {
      throw new Error("Erro de prova do Sentry (SEG-10)");
    });
  }

  // Depois do hook de autenticação: toda rota registrada aqui exige
  // `Authorization: Bearer`, salvo `config: { publica: true }`. `buildApp`
  // continua síncrono — `app.register` sem `await` enfileira o plugin, e o
  // Fastify resolve a fila sozinho no primeiro `ready()`/`listen()`/`inject()`.
  app.register(rotasDeOperacoes, {
    ...(opcoes.membros?.auth ? { auth: opcoes.membros.auth } : {}),
    ...(opcoes.membros?.resolverUsuario ? { resolverUsuario: opcoes.membros.resolverUsuario } : {}),
  });
  app.register(rotasDeEstado);
  // Fase 18 (18-09, D-18-01) — as Tarefas por recurso (a Lista aberta, a Tarefa por id, as contagens), na RAIZ para herdar o
  // JWT de Membro; ao lado de `GET /estado/estrutura`, que vive em `rotasDeEstado`.
  app.register(rotasDeTarefas, opcoes.tarefas ?? {});
  // Fase 19 (19-04, D-19-03) — o corpo do Documento, a única porta do texto; na região que exige JWT.
  app.register(rotasDeDocs, opcoes.docs ?? {});
  // 12.3.3 — o aceite do convite: a única rota que o Membro `pendente` alcança.
  app.register(rotasDeConvites);
  // 12.3.2 — reenviar o convite de um Membro pendente.
  app.register(rotasDeMembros, opcoes.membros ?? {});
  // Checklist 7.3 — o anexo de verdade da Tarefa: ticket, envio direto ao bucket, confirmação.
  app.register(rotasDeAnexosDaTarefa);
  // Fase 4 (04-05) — na RAIZ herda o JWT de Membro; dentro do bloco de rotas
  // serviço-a-serviço abaixo exigiria credencial de serviço, invertendo quem chama quem (Pitfall 4).
  app.register(rotasDeFinanceiro, opcoes.financeiro ?? {});
  // Fase 7 (D-03) — o CRM em REST por recurso, na RAIZ para herdar o JWT de Membro.
  app.register(rotasDeCrm, opcoes.crm ?? {});
  // Sessão 6 (6.4.1) — os gestos de Grupo que mexem no WhatsApp, fora de `POST /operacoes`; na RAIZ para herdar o JWT de Membro.
  app.register(rotasDeFerramentas, opcoes.ferramentas ?? {});
  // Fase 16 (16-07) — o fluxo de eventos do CRM, na RAIZ para herdar o JWT de Membro (sem `publica`).
  app.register(rotasDeEventos, opcoes.eventos ?? {});
  // D-02 — as únicas rotas SEM `Authorization: Bearer` desta instância: cada
  // uma se isenta explicitamente com `config: { publica: true }`, o mesmo
  // gancho de `/saude` acima (`plugins/autenticacao.ts`). CORS continua pela
  // allowlist (`webOrigin`): estas rotas não vivem sob `PREFIXO_ROTAS_DE_SERVICO`,
  // então o `delegator` de CORS acima aplica a mesma origem do resto do app.
  app.register(rotasDeFormulariosPublicos, { workspaceId, ...opcoes.formulariosPublicos });
  app.register(rotasDeTarefasPublicas, { workspaceId, ...opcoes.tarefasPublicas });
  app.register(rotasDaCaptacaoPublica, { workspaceId, ...opcoes.captacaoPublica });
  // O webhook da Meta chama de servidor, sem JWT: a confiança vem do token de
  // verificação (GET) e da assinatura do corpo (POST), não de Authorization.
  // Sessão 7 (7.3.2): quem sincroniza os modelos de mensagem quando a Meta avisa que um mudou. Sem timer aqui: a rodada de hora
  // em hora é do `index.ts` (`WHATSAPP_MODELOS_SINCRONIZACAO_ATIVA`).
  const sincronizadorDeModelos = criarSincronizadorDeModelos();
  // Sessão 8: sem opções de teste, o Instagram guarda os eventos na fila de entrada da mensageria (o mesmo acordador
  // do processador que o webhook por Canal usa) e atende a desautorização da Meta.
  app.register(
    rotasDeWebhookMeta,
    opcoes.webhookMeta ?? {
      enfileirarInstagram: criarEntradaDoInstagram(),
      enfileirarWhatsApp: criarEntradaDaCloudApi(),
      // 7.3.2: a Meta avisa que um modelo mudou; a sincronização roda depois da resposta e nunca a segura.
      aoMudarModelosDoWhatsApp: (wabaId: string) => void sincronizadorDeModelos.daConta(wabaId),
      esquecerContaDoInstagram: criarEsquecimentoDoInstagram({ pool }),
      ...(opcoes.webhooksDeMensageria?.acordarProcessador ? { acordarProcessador: opcoes.webhooksDeMensageria.acordarProcessador } : {}),
    },
  );
  // O webhook de mensageria por Canal também chama de servidor, sem JWT: a confiança é o segredo do Canal
  // no cabeçalho `x-n1-webhook-segredo` (D-16-03). Plugin irmão do da Meta e fora de `rotasDeCrm`, para o
  // `config: { publica: true }` valer só para ele e o parser do corpo cru não vazar para as outras rotas.
  app.register(rotasDeWebhooksDeMensageria, opcoes.webhooksDeMensageria ?? {});

  // Rotas serviço-a-serviço: credencial própria
  // (`plugins/autenticacao-servico.ts`), nunca JWT humano. Rotas
  // `/v1/integrations/*` nascem DENTRO deste mesmo plugin em planos
  // futuros (D-22, OQ-SYN-01) — precisam ser filhas desta instância
  // `integracao`, não registradas soltas na raiz, para herdar o hook de
  // serviço (um hook de filho encapsulado só roda para rotas que são
  // filhas do MESMO plugin — diferente do hook humano acima, que está na
  // raiz e por isso cascateia para todo mundo).
  app.register(
    async (integracao) => {
      registrarAutenticacaoDeServico(integracao, {
        resolverCredencial: opcoes.resolverCredencial,
      });
      // As sete rotas `/v1/integrations/payment-requests/*` (Plan 02-13) —
      // registradas AQUI DENTRO, filhas da mesma instância `integracao`, para
      // herdar o hook de serviço acima (ver o comentário deste bloco).
      await rotasDeIntegracaoDeSolicitacoes(integracao);
      // Plan 02-24 — o callback do classificador de comentário, mesma
      // instância `integracao`, mesmo motivo do comentário acima: herdar
      // `registrarAutenticacaoDeServico`.
      rotasDeClassificacoes(integracao, opcoes.classificacoes);
      opcoes.rotasDeIntegracaoParaTeste?.(integracao);
    },
    { prefix: PREFIXO_ROTAS_DE_SERVICO },
  );

  return app;
}
