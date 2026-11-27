/**
 * As rotas por recurso das Tarefas, parte 1 (Fase 18, 18-09, Degrau 2 — D-18-01/06/07/08):
 *
 *   GET  /listas/:listId/tarefas   as Tarefas ativas de uma Lista (e as relacionadas), com a Atividade `Status alterado`
 *   GET  /tarefas/:taskId          uma Tarefa com descendentes, ancestrais, Atividade completa e relacionadas
 *   POST /tarefas/por-ids          as Tarefas pedidas por id que o Membro vê (1 a 200 ids), sem dizer quais faltaram
 *   GET  /listas/contagens         `total`, `abertas` e `todas` de cada Lista que o Membro alcança, sem baixar Tarefa
 *
 * (`GET /estado/estrutura` mora em `estado.ts`, ao lado de `GET /estado`.)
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
import { criarLeituraDeTarefas, type LeituraDeTarefas } from "../servicos/tarefas/leitura";
import { responder } from "./crm/comum";
import { responderComMedida } from "./leitura-medida";

const PARAMS_DA_LISTA = z.object({ listId: z.string().min(1).max(64) }).strict();
const PARAMS_DA_TAREFA = z.object({ taskId: z.string().min(1).max(64) }).strict();
const SEM_QUERY = z.object({}).strict();
/** Teto de 200 ids por pedido: o Início, os Painéis e os Campos de relação pedem poucas Tarefas de cada vez (T-18-27). */
const CORPO_POR_IDS = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) }).strict();

export interface OpcoesDeTarefas {
  /** SÓ PARA TESTE: troca a leitura (o padrão lê o Espaço pelo cache). */
  readonly leitura?: LeituraDeTarefas;
}

export async function rotasDeTarefas(app: FastifyInstance, opcoes: OpcoesDeTarefas = {}): Promise<void> {
  const rotas = app.withTypeProvider<ZodTypeProvider>();
  const leitura = opcoes.leitura ?? criarLeituraDeTarefas();

  // `contagens` não colide com `:listId`: a rota das Tarefas de uma Lista tem o sufixo `/tarefas`, e o Fastify prefere o caminho
  // estático. `GET /listas/contagens/tarefas` é só uma Lista chamada `contagens` que não existe (404).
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
