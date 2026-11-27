"use client";

/**
 * Fase 18 (D-18-05, D-18-10): a Busca de Tarefas no servidor, `GET /tarefas?q=` (18-10).
 *
 * Antes, a Busca e os seletores de Tarefa filtravam `state.tasks` inteiro no navegador. No store fatiado o navegador
 * não tem as Tarefas de todas as Listas, e quem recorta o que o Membro pode ver é o servidor (a tela não decide acesso,
 * T-18-45). Este hook é o molde de `useBuscaNoCrm`, com o atraso que a Busca do CRM ainda não tem:
 *
 *   - UMA requisição por pausa: o termo só vira pedido `ATRASO_DA_BUSCA_MS` depois da última tecla (T-18-44);
 *   - o termo tem de ter `LIMITES_DA_BUSCA.termoMinimo` caracteres (menos que isso não pede nada), e o servidor recusa
 *     o que passa de `termoMaximo`, então o termo é cortado antes;
 *   - sem termo, só `responsavelId` e/ou `tipoId` bastam (as próximas Reuniões de alguém, 18-16) e o pedido sai na hora,
 *     sem pausa: não há tecla a esperar;
 *   - com `semPausa`, o termo também vira pedido na hora: quem chama já esperou a pausa (a `/buscar`, cuja pausa é do campo);
 *     o padrão continua sendo esperar `ATRASO_DA_BUSCA_MS`, para os outros chamadores;
 *   - `data` é SEMPRE o resultado do pedido atual: a chave do SWR é o caminho da rota, então uma resposta de um termo
 *     antigo, chegando depois, cai na chave dela e nunca no lugar do termo de agora; durante a pausa e a releitura
 *     `data` é `undefined` e `isLoading` é verdadeiro.
 *
 * O campo de texto da tela é de quem o usa; o atraso aqui é na CHAVE do que se pede ao servidor.
 */

import { useEffect, useState } from "react";
import useSWR from "swr";
import { LIMITES_DA_BUSCA } from "@n1/dominio/consultas-de-tarefas";
import type { Id, Task } from "@n1/dominio/types";
import { chamarCrm, ErroDeApi } from "../crm/cliente-crm";

/** Quanto a Busca espera, depois da última tecla, para pedir ao servidor. */
export const ATRASO_DA_BUSCA_MS = 250;

export interface FiltroDaBuscaDeTarefas {
  readonly q?: string;
  readonly incluirArquivadas?: boolean;
  readonly responsavelId?: Id;
  readonly tipoId?: Id;
  readonly abertas?: boolean;
  readonly limite?: number;
}

export interface OpcoesDaBuscaDeTarefas {
  /** Acrescenta as Tarefas arquivadas (a lixeira nunca vem). */
  readonly incluirArquivadas?: boolean;
  readonly responsavelId?: Id;
  readonly tipoId?: Id;
  readonly abertas?: boolean;
  /** Quantas Tarefas pedir (de 1 a 50); o padrão é `LIMITES_DA_BUSCA.paginaPadrao`. */
  readonly limite?: number;
  /** Não pede nada (a tela ainda não precisa da busca). */
  readonly pausado?: boolean;
  /**
   * O termo já chega depois da pausa de quem chama (a `/buscar`, cuja pausa é do campo): o hook não espera de novo.
   * Sem a opção, o padrão é esperar `ATRASO_DA_BUSCA_MS` depois da última mudança do termo.
   */
  readonly semPausa?: boolean;
}

interface RespostaDaBuscaDeTarefas {
  readonly ok: true;
  readonly revisao: number;
  readonly itens: Task[];
  readonly total: number;
}

export interface ResultadoDaBuscaDeTarefas {
  /** As Tarefas que o servidor achou para o pedido de AGORA, e quantas há ao todo. */
  readonly data: { readonly itens: readonly Task[]; readonly total: number } | undefined;
  /** Há pedido válido e a resposta dele ainda não chegou (a pausa também conta). */
  readonly isLoading: boolean;
  readonly error: Error | undefined;
}

/** `/tarefas?q=…&incluirArquivadas=1&responsavelId=…&tipoId=…&abertas=1&limite=…`, na ordem fixa, só com o que veio. */
export function chaveDaBuscaDeTarefas(filtro: FiltroDaBuscaDeTarefas): string {
  const parametros = new URLSearchParams();
  const q = (filtro.q ?? "").trim();
  if (q !== "") parametros.set("q", q);
  if (filtro.incluirArquivadas === true) parametros.set("incluirArquivadas", "1");
  if (filtro.responsavelId !== undefined) parametros.set("responsavelId", filtro.responsavelId);
  if (filtro.tipoId !== undefined) parametros.set("tipoId", filtro.tipoId);
  if (filtro.abertas !== undefined) parametros.set("abertas", filtro.abertas ? "1" : "0");
  if (filtro.limite !== undefined) parametros.set("limite", String(filtro.limite));
  const consulta = parametros.toString();
  return consulta === "" ? "/tarefas" : `/tarefas?${consulta}`;
}

/** Recusa 4xx não melhora ao repetir: só rede e 5xx tentam de novo. */
function valeRepetir(erro: Error): boolean {
  return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500;
}

export function useBuscaDeTarefas(termo: string, opcoes: OpcoesDaBuscaDeTarefas = {}): ResultadoDaBuscaDeTarefas {
  const q = termo.trim().slice(0, LIMITES_DA_BUSCA.termoMaximo).trim();
  const temFiltro = opcoes.responsavelId !== undefined || opcoes.tipoId !== undefined;
  const valido = q === "" ? temFiltro : q.length >= LIMITES_DA_BUSCA.termoMinimo;

  // O termo que já esperou a pausa. Só muda dentro do temporizador, e cada tecla limpa o anterior.
  const [esperado, setEsperado] = useState("");
  useEffect(() => {
    if (q === "" || q === esperado || opcoes.semPausa === true) return;
    const temporizador = setTimeout(() => setEsperado(q), ATRASO_DA_BUSCA_MS);
    return () => clearTimeout(temporizador);
  }, [q, esperado, opcoes.semPausa]);

  // Sem termo não há tecla a esperar; com termo, só o que já esperou vira pedido.
  const pronto = q === "" || opcoes.semPausa === true || q === esperado;
  const chave =
    opcoes.pausado === true || !valido || !pronto
      ? null
      : chaveDaBuscaDeTarefas({
          q,
          limite: opcoes.limite ?? LIMITES_DA_BUSCA.paginaPadrao,
          ...(opcoes.incluirArquivadas === true ? { incluirArquivadas: true } : {}),
          ...(opcoes.responsavelId !== undefined ? { responsavelId: opcoes.responsavelId } : {}),
          ...(opcoes.tipoId !== undefined ? { tipoId: opcoes.tipoId } : {}),
          ...(opcoes.abertas !== undefined ? { abertas: opcoes.abertas } : {}),
        });

  const { data, error } = useSWR<RespostaDaBuscaDeTarefas, Error, string | null>(chave, (caminho) => chamarCrm<RespostaDaBuscaDeTarefas>(caminho), {
    shouldRetryOnError: valeRepetir,
  });

  const querBuscar = opcoes.pausado !== true && valido;
  return {
    data: chave === null || data === undefined ? undefined : { itens: data.itens, total: data.total },
    isLoading: querBuscar && data === undefined && error === undefined,
    error: chave === null ? undefined : error,
  };
}
