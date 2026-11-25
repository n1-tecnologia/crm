"use client";

/**
 * AS CONTAS QUE A PÁGINA NÃO PODE ESCONDER (U-166, PADRÕES §20).
 *
 * A tabela, os cartões do celular e o Quadro das Listas financeiras desenham uma
 * página por grupo. Três contas precisam estar à vista mesmo além do corte:
 *
 * - a que acabou de nascer ou de mudar (`useRecente`): a criada pelo "+" de um
 *   grupo com mais de uma página nascia depois do corte, e o `data-recente`
 *   acendia uma linha que nem existia; o cartão solto numa coluna longa sumia;
 * - a que o servidor ainda não confirmou (`useIdsNaoConfirmados`);
 * - a aberta no popup (`?tarefa=`): fechar devolve o foco à linha dela (U-206).
 *
 * O realce de `useRecente` apaga em `--dur-realce`, e a conta não pode sumir
 * junto: uma vez à vista, ela fica até a tela sair. Estado derivado no render
 * (sem efeito), só quando aparece um id novo da Lista, então a renderização
 * seguinte já não acha novidade e o laço termina.
 */

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useIdsNaoConfirmados } from "@/dados/store";
import { TASK_PANEL_PARAM } from "@/features/estrutura/task-panel";
import { useRecente } from "@/features/shell/recente";
import type { Id, Task } from "@n1/dominio/types";

const NENHUMA: ReadonlySet<Id> = new Set();

/** `ligado` falso (o Quadro de uma Lista que não é financeira): nenhuma, e nada muda. */
export function useContasAVista(tasks: readonly Task[], ligado = true): ReadonlySet<Id> {
  const recente = useRecente();
  const naoConfirmados = useIdsNaoConfirmados();
  const aberta = useSearchParams().get(TASK_PANEL_PARAM);
  const [trazidas, setTrazidas] = useState<ReadonlySet<Id>>(NENHUMA);
  if (!ligado) return NENHUMA;
  const candidatas = [recente, aberta, ...naoConfirmados].filter((id): id is Id => typeof id === "string" && id !== "" && !trazidas.has(id));
  const novas = candidatas.length === 0 ? [] : candidatas.filter((id) => tasks.some((t) => t.id === id));
  if (novas.length === 0) return trazidas;
  const todas = new Set([...trazidas, ...novas]);
  setTrazidas(todas);
  return todas;
}
