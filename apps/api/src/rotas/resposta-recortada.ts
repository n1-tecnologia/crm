/**
 * O recorte por Membro da resposta de uma gravação — o mesmo de `POST /operacoes/:nome`,
 * em módulo próprio para que as rotas mistas (Fase 14, 3.2.1) devolvam o que o
 * Membro enxerga e nada além.
 *
 * PRIV-03 / F1 / 1.1.5 — UM único `visibilidadePara` sobre o estado DEPOIS da
 * operação: o diff sem registro oculto e sem o que é de outro (segredo de link,
 * Memória, e-mail de convite), o `value` (a Tarefa inteira, por exemplo) idem,
 * e o contador de ids do estado inteiro, como `GET /estado`. O recorte roda
 * DEPOIS de `executar()`, nunca dentro do callback: o evento
 * `automacao.notificar-canal.v1` continua derivado do estado inteiro (R6).
 *
 * Extraído de `rotas/operacoes.ts`, não copiado (T-14-07): duas cópias divergem
 * na primeira mudança de visibilidade, e a divergência vaza registro oculto.
 *
 * Fase 19 (D-19-03, Pitfall 4): o corpo do Documento (`corposDeDoc`) nunca volta ao
 * autor. Ele já tem o texto que acabou de salvar, a linha de base dele vem de
 * `value.updatedAt` (o `Doc` que `updateDoc` devolve) e o corpo só se lê por
 * `GET /docs/:docId/corpo`; devolvê-lo custaria até 100.000 caracteres por salvamento
 * e acumularia corpos no estado confirmado da tela.
 */

import type { DataState, Diferenca, Id } from "@n1/dominio";
import { recortarDiferenca, recortarValor, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { maiorIdDe } from "@n1/dominio/operations";
import type { ResultadoTransacao } from "../persistencia/unidade-de-trabalho";

const COLECAO_DO_CORPO = "corposDeDoc";

/** O que `executar()` devolve quando não houve conflito: a recusa do domínio também traz a `diferenca` (vazia). */
type ResultadoComDiferenca<T> = Extract<ResultadoTransacao<T>, { readonly diferenca: Diferenca }>;

/** Tira de `gravados` e de `removidos` todo registro de `corposDeDoc`; sem nenhum, devolve a MESMA diferença. */
function semCorposDeDoc(diferenca: Diferenca): Diferenca {
  const temCorpo = diferenca.gravados.some((g) => g.colecao === COLECAO_DO_CORPO) || diferenca.removidos.some((r) => r.colecao === COLECAO_DO_CORPO);
  if (!temCorpo) return diferenca;
  return {
    gravados: diferenca.gravados.filter((g) => g.colecao !== COLECAO_DO_CORPO),
    removidos: diferenca.removidos.filter((r) => r.colecao !== COLECAO_DO_CORPO),
  };
}

export function recortarResposta<T>(resultado: ResultadoComDiferenca<T>, depois: DataState, membroId: Id) {
  const { ocultos } = visibilidadePara(depois, membroId);
  return {
    ...resultado,
    diferenca: semCorposDeDoc(recortarDiferenca(resultado.diferenca, depois, membroId, ocultos)),
    ...(resultado.ok ? { value: recortarValor(resultado.value, depois, membroId, ocultos) } : {}),
    sequencia: maiorIdDe(depois),
  };
}
