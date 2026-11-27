/**
 * A rota por recurso do Documento (Fase 19, 19-04, D-19-03/D-19-09):
 *
 *   GET /docs/:docId/corpo   o texto de um Documento que o Membro alcança, com os metadados dele e a revisão
 *
 * É a ÚNICA porta do corpo: ele não viaja em `GET /estado`, na estrutura, nas ordens nem na resposta de uma gravação.
 * Só lê, e lê do MESMO cache de `GET /estado` (`servicos/docs/leitura.ts`). Doc oculto e Doc inexistente respondem o
 * MESMO 404; o Espaço e o Membro vêm só de `request.membro`. A linha `"leitura medida"` do log leva a rota e só números,
 * nunca o texto (T-19-18). Sem SQL e sem regra aqui (`rotas/CONTEXT.md`).
 */

import type { ZodTypeProvider } from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { criarLeituraDeDocs, type LeituraDeDocs } from "../servicos/docs/leitura";
import { responder } from "./crm/comum";
import { responderComMedida } from "./leitura-medida";

const PARAMS_DO_DOC = z.object({ docId: z.string().min(1).max(64) }).strict();
const SEM_QUERY = z.object({}).strict();

export interface OpcoesDeDocs {
  /** SÓ PARA TESTE: troca a leitura do corpo (o padrão lê o Espaço pelo cache). */
  readonly leitura?: LeituraDeDocs;
}

export async function rotasDeDocs(app: FastifyInstance, opcoes: OpcoesDeDocs = {}): Promise<void> {
  const rotas = app.withTypeProvider<ZodTypeProvider>();
  const leitura = opcoes.leitura ?? criarLeituraDeDocs();

  rotas.get("/docs/:docId/corpo", { schema: { params: PARAMS_DO_DOC, querystring: SEM_QUERY } }, async (request, reply) => {
    const inicio = performance.now();
    // O texto privado do Documento, por Membro: nunca vai a cache do navegador nem de proxy (o autosave lê a versão-base
    // daqui e precisa dela fresca). Vale na 200 e na 404, como em `GET /mensagens/:id/corpo`.
    reply.header("Cache-Control", "no-store");
    const resultado = await leitura.corpo(request.membro, request.params.docId);
    if (!resultado.ok) return responder(reply, resultado);
    return responderComMedida(request, reply, "GET /docs/:docId/corpo", resultado.valor.corpo, resultado.valor.medicao, inicio);
  });
}
