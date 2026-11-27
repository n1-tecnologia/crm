/**
 * As rotas por recurso das Tarefas, parte 1 (Fase 18, 18-09, Degrau 2 — D-18-01/06/07/08):
 *
 *   GET /listas/:listId/tarefas   as Tarefas ativas de uma Lista (e as relacionadas), com a Atividade `Status alterado`
 *
 * (`GET /estado/estrutura` mora em `estado.ts`, ao lado de `GET /estado`, e as outras três entram nas Tasks seguintes.)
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
const SEM_QUERY = z.object({}).strict();

export interface OpcoesDeTarefas {
  /** SÓ PARA TESTE: troca a leitura (o padrão lê o Espaço pelo cache). */
  readonly leitura?: LeituraDeTarefas;
}

export async function rotasDeTarefas(app: FastifyInstance, opcoes: OpcoesDeTarefas = {}): Promise<void> {
  const rotas = app.withTypeProvider<ZodTypeProvider>();
  const leitura = opcoes.leitura ?? criarLeituraDeTarefas();

  rotas.get("/listas/:listId/tarefas", { schema: { params: PARAMS_DA_LISTA, querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    const resultado = await leitura.daLista(request.membro, request.params.listId);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /listas/:listId/tarefas", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });
}
