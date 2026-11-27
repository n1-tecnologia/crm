/**
 * As rotas por recurso das Tarefas (Fase 18, Degrau 2). Parte 1 (18-09, D-18-01/06/07/08):
 *
 *   GET  /listas/:listId/tarefas   as Tarefas ativas de uma Lista (e as relacionadas), com a Atividade `Status alterado`
 *   GET  /tarefas/:taskId          uma Tarefa com descendentes, ancestrais, Atividade completa e relacionadas
 *   POST /tarefas/por-ids          as Tarefas pedidas por id que o Membro vê (1 a 200 ids), sem dizer quais faltaram
 *   GET  /listas/contagens         `total`, `abertas` e `todas` de cada Lista que o Membro alcança, sem baixar Tarefa
 *
 * (`GET /estado/estrutura` mora em `estado.ts`, ao lado de `GET /estado`.)
 *
 * Parte 2 (18-10, D-18-05/06/07/10) — as consultas que olham Tarefas de VÁRIAS Listas, sobre `servicos/tarefas/consultas.ts`:
 *
 *   GET  /tarefas                  a Busca (`q` de 2 a 100, `limite` até 50, `incluirArquivadas`, `responsavelId`, `tipoId`, `abertas`)
 *   GET  /tarefas/digesto          o digesto do Membro: selo, barra global, Notificações e Início
 *   GET  /tarefas/minhas           uma página de Minhas Tarefas (`recorte`, `limite` até 200, `deslocamento`) e as seis contagens
 *   GET  /tarefas/estatisticas     os instantes das Tarefas concluídas nas duas janelas de um `periodo`
 *   GET  /tarefas/usos             Tags, Campos, Tipos, Status por Lista e Agentes: quantas Tarefas usam cada um
 *   GET  /tarefas/sucessao         a prévia da remoção de um Membro (`membroId`), sobre o estado recortado de quem pergunta
 *   GET  /tarefas/atividade        a Atividade de Tarefa visível, com cursor composto `(at, id)`
 *
 * Só leem, e leem do MESMO cache de `GET /estado`: o recorte sai de `visibilidadePara` sobre o estado inteiro e só depois
 * é fatiado (`servicos/tarefas/leitura.ts`). O `querystring` é `.strict()` e o Espaço e o Membro vêm só de
 * `request.membro`, nunca do pedido. Lista oculta e Lista inexistente respondem o MESMO 404 (T-18-26).
 * Cada resposta escreve a linha `"leitura medida"` no log, com a rota e só números (D-18-13).
 *
 * Sem SQL e sem regra aqui (`rotas/CONTEXT.md`).
 */

import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { LIMITES_DE_ATIVIDADE } from "@n1/dominio/crm/atividades";
import { PERIODOS_DO_RESUMO } from "@n1/dominio/derive-resumo";
import { LIMITES_DAS_MINHAS, type RecorteDasMinhas } from "@n1/dominio/digesto-do-membro";
import { criarConsultasDeTarefas, type ConsultasDeTarefas } from "../servicos/tarefas/consultas";
import { criarLeituraDeTarefas, type LeituraDeTarefas } from "../servicos/tarefas/leitura";
import { responder } from "./crm/comum";
import { responderComMedida } from "./leitura-medida";

const PARAMS_DA_LISTA = z.object({ listId: z.string().min(1).max(64) }).strict();
const PARAMS_DA_TAREFA = z.object({ taskId: z.string().min(1).max(64) }).strict();
const SEM_QUERY = z.object({}).strict();
/** Teto de 200 ids por pedido: o Início, os Painéis e os Campos de relação pedem poucas Tarefas de cada vez (T-18-27). */
const CORPO_POR_IDS = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) }).strict();

/** `"0"`/`"1"` da query: a tela manda número, o zod devolve booleano. */
const BOOLEANO_DA_QUERY = z.enum(["0", "1"]).transform((valor) => valor === "1");

/** D-18-05: `q` de 2 a 100 caracteres (o tamanho mínimo é conferido pelo domínio, que diz a frase), `limite` de 1 a 50. */
const QUERY_DA_BUSCA = z
  .object({
    q: z.string().max(100).optional(),
    incluirArquivadas: BOOLEANO_DA_QUERY.optional(),
    responsavelId: z.string().min(1).max(64).optional(),
    tipoId: z.string().min(1).max(64).optional(),
    abertas: BOOLEANO_DA_QUERY.optional(),
    limite: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();

/** Os seis recortes de Minhas Tarefas. O Membro é sempre o da sessão: não existe parâmetro de Membro (T-18-33). */
const RECORTES_DAS_MINHAS = ["minhas", "abertas", "vencidas", "hoje", "semana", "todas"] as const satisfies readonly RecorteDasMinhas[];
const QUERY_DAS_MINHAS = z
  .object({
    recorte: z.enum(RECORTES_DAS_MINHAS).default("minhas"),
    limite: z.coerce.number().int().min(1).max(LIMITES_DAS_MINHAS.paginaMaxima).default(LIMITES_DAS_MINHAS.paginaPadrao),
    deslocamento: z.coerce.number().int().min(0).default(0),
  })
  .strict();
const QUERY_DAS_ESTATISTICAS = z.object({ periodo: z.enum(PERIODOS_DO_RESUMO) }).strict();

const QUERY_DA_SUCESSAO = z.object({ membroId: z.string().min(1).max(64) }).strict();
/** `ate` e `ateId` são o cursor composto `(at, id)` da última linha recebida (o mesmo de `GET /atividades` do CRM). */
const QUERY_DA_ATIVIDADE = z
  .object({
    limite: z.coerce.number().int().min(1).max(LIMITES_DE_ATIVIDADE.paginaMaxima).default(50),
    ate: z.iso.datetime({ offset: true }).optional(),
    ateId: z.string().min(1).max(64).optional(),
    ator: z.string().min(1).max(64).optional(),
    objetoId: z.string().min(1).max(64).optional(),
  })
  .strict();

export interface OpcoesDeTarefas {
  /** SÓ PARA TESTE: troca a leitura (o padrão lê o Espaço pelo cache). */
  readonly leitura?: LeituraDeTarefas;
  /** SÓ PARA TESTE: troca as consultas de várias Listas (o padrão lê o Espaço pelo cache e usa o relógio do sistema). */
  readonly consultas?: ConsultasDeTarefas;
}

export async function rotasDeTarefas(app: FastifyInstance, opcoes: OpcoesDeTarefas = {}): Promise<void> {
  const rotas = app.withTypeProvider<ZodTypeProvider>();
  const leitura = opcoes.leitura ?? criarLeituraDeTarefas();
  const consultas = opcoes.consultas ?? criarConsultasDeTarefas();

  // D-18-05/D-18-10: a Busca de Tarefas. As rotas estáticas `/tarefas/digesto` etc. não colidem com `/tarefas/:taskId`.
  rotas.get("/tarefas", { schema: { querystring: QUERY_DA_BUSCA } }, async (request, reply) => {
    const inicio = performance.now();
    const { q, incluirArquivadas, responsavelId, tipoId, abertas, limite } = request.query;
    const resultado = await consultas.buscar(request.membro, {
      incluirArquivadas: incluirArquivadas ?? false,
      limite,
      ...(q !== undefined ? { q } : {}),
      ...(responsavelId !== undefined ? { responsavelId } : {}),
      ...(tipoId !== undefined ? { tipoId } : {}),
      ...(abertas !== undefined ? { abertas } : {}),
    });
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /tarefas", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });

  // `contagens` não colide com `:listId`: a rota das Tarefas de uma Lista tem o sufixo `/tarefas`, e o Fastify prefere o caminho
  // estático. `GET /listas/contagens/tarefas` é só uma Lista chamada `contagens` que não existe (404).
  // D-18-06: o digesto que alimenta o selo, a barra global, o sino e o Início (achado 1 da pesquisa: sem ele o recorte
  // quebra o selo em toda tela). Sem parâmetros: o Membro é o da sessão.
  rotas.get("/tarefas/digesto", { schema: { querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const { corpo, medicao } = await consultas.digesto(request.membro);
    return responderComMedida(request, reply, "GET /tarefas/digesto", corpo, medicao, inicio);
  });

  rotas.get("/tarefas/minhas", { schema: { querystring: QUERY_DAS_MINHAS } }, async (request, reply) => {
    const inicio = performance.now();
    const { recorte, limite, deslocamento } = request.query;
    const resultado = await consultas.minhas(request.membro, recorte, limite, deslocamento);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /tarefas/minhas", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });

  rotas.get("/tarefas/estatisticas", { schema: { querystring: QUERY_DAS_ESTATISTICAS } }, async (request, reply) => {
    const inicio = performance.now();
    const { corpo, medicao } = await consultas.estatisticas(request.membro, request.query.periodo);
    return responderComMedida(request, reply, "GET /tarefas/estatisticas", corpo, medicao, inicio);
  });

  // D-18-07: as telas raras pedem sob demanda o que antes liam do estado inteiro.
  rotas.get("/tarefas/usos", { schema: { querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const { corpo, medicao } = await consultas.usos(request.membro);
    return responderComMedida(request, reply, "GET /tarefas/usos", corpo, medicao, inicio);
  });

  rotas.get("/tarefas/sucessao", { schema: { querystring: QUERY_DA_SUCESSAO } }, async (request, reply) => {
    const inicio = performance.now();
    const resultado = await consultas.sucessao(request.membro, request.query.membroId);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /tarefas/sucessao", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });

  rotas.get("/tarefas/atividade", { schema: { querystring: QUERY_DA_ATIVIDADE } }, async (request, reply) => {
    const inicio = performance.now();
    const { limite, ate, ateId, ator, objetoId } = request.query;
    const resultado = await consultas.atividade(request.membro, {
      limite,
      ...(ate !== undefined ? { ate } : {}),
      ...(ateId !== undefined ? { ateId } : {}),
      ...(ator !== undefined ? { ator } : {}),
      ...(objetoId !== undefined ? { objetoId } : {}),
    });
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /tarefas/atividade", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });

  rotas.get("/listas/contagens", { schema: { querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const { corpo, medicao } = await leitura.contagens(request.membro);
    return responderComMedida(request, reply, "GET /listas/contagens", corpo, medicao, inicio);
  });

  rotas.get("/listas/:listId/tarefas", { schema: { params: PARAMS_DA_LISTA, querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const resultado = await leitura.daLista(request.membro, request.params.listId);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /listas/:listId/tarefas", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });

  // `:taskId` repete o nome de parâmetro das rotas de anexo (`/tarefas/:taskId/anexos/...`): o Fastify junta os caminhos.
  rotas.get("/tarefas/:taskId", { schema: { params: PARAMS_DA_TAREFA, querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const resultado = await leitura.tarefa(request.membro, request.params.taskId);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /tarefas/:taskId", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });

  // `POST` porque a lista de ids não cabe numa query (precedente: `POST /tarefas-conversacionais/resumo`). É leitura: não
  // grava nada, e o Membro suspenso já recebe 403 em toda rota (12.1.5 B).
  rotas.post("/tarefas/por-ids", { schema: { body: CORPO_POR_IDS } }, async (request, reply) => {
    const inicio = performance.now();
    const { corpo, medicao } = await leitura.porIds(request.membro, request.body.ids);
    return responderComMedida(request, reply, "POST /tarefas/por-ids", corpo, medicao, inicio);
  });
}
