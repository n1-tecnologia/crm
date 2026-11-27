/**
 * A linha de medição das LEITURAS do Espaço (Fase 18, 18-03, D-18-13) — a irmã de `"gravacao medida"` de
 * `POST /operacoes` (Fase 12), para `GET /estado`.
 *
 * Escreve UMA linha `"leitura medida"` com `{ rota, medicao }` e responde o corpo já serializado. A medição vai SÓ
 * para o log do servidor (o dono a lê no `journalctl`): nunca para o corpo nem para cabeçalho da resposta (T-12-01:
 * o painel de rede da tela mostraria o tempo interno do servidor), e a linha só tem números, a rota e o motivo do
 * cache — nunca título, nome, e-mail nem valor (T-18-10).
 */

import type { FastifyReply, FastifyRequest } from "fastify";
import type { MedicaoDaLeitura } from "../persistencia/leitura-do-espaco";

const umaCasa = (ms: number): number => Math.round(ms * 10) / 10;

/**
 * Serializa o corpo (medindo `serializarMs`), conta os bytes enviados, escreve a linha e envia a string.
 * `inicio` é o `performance.now()` do começo do pedido (`totalMs` vai até aqui).
 */
export function responderComMedida(
  request: FastifyRequest,
  reply: FastifyReply,
  rota: string,
  corpo: unknown,
  medicao: MedicaoDaLeitura,
  inicio: number,
): FastifyReply {
  const antes = performance.now();
  const texto = JSON.stringify(corpo);
  const serializarMs = umaCasa(performance.now() - antes);
  const bytes = Buffer.byteLength(texto);
  const totalMs = umaCasa(performance.now() - inicio);
  request.log.info({ rota, medicao: { ...medicao, serializarMs, bytes, totalMs } }, "leitura medida");
  return reply.header("content-type", "application/json; charset=utf-8").send(texto);
}
