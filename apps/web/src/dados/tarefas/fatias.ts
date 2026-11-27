"use client";

/**
 * Fase 18 (D-18-01, D-18-03, H1): os três hooks com que uma tela pede ao store exatamente o que mostra.
 *
 * O store em modo `fatiado` só tem a estrutura do Espaço, as Listas que a Mary abriu e as Tarefas avulsas que uma tela
 * pediu por id. A regra para tela nova (`apps/web/CONTEXT.md`, "O estado parcial"):
 *   - uma Tarefa por id → `useGarantirTarefa` (ou `useGarantirTarefas` para várias);
 *   - as Tarefas de uma Lista → `useEstadoDaLista`;
 *   - várias Listas → uma rota do servidor, nunca `state.tasks`.
 *
 * No modo `inteiro` (rotas públicas em memória, e a api de antes do corte) o estado já tem tudo: os três hooks
 * respondem `pronta` na hora e não chamam rede alguma.
 */

import { useEffect, useState } from "react";
import type { Id } from "@n1/dominio/types";
import { useAcoesDeFatias, useData, useFatiasCarregadas, type ResultadoDaGarantia } from "../store";

/** O que a tela faz com a Lista: `carregando` (esqueleto), `atualizando` (mostra os dados que tem e relê), `pronta` ou `erro`. */
export type SituacaoDaListaNaTela = "carregando" | "atualizando" | "pronta" | "erro";

export interface EstadoDaLista {
  readonly situacao: SituacaoDaListaNaTela;
  /** A frase do erro quando `situacao === "erro"`. */
  readonly erro: string | null;
}

/**
 * Abre a Lista no store (ela nunca é descartada enquanto aberta), traz a fatia se não está carregada e a larga ao
 * desmontar (ela fica guardada, até o teto, e volta na hora). Uma Lista `pronta` não chama o transporte; a `obsoleta`
 * mostra os dados que tem (`atualizando`) e é relida em silêncio.
 */
export function useEstadoDaLista(listId: Id | undefined): EstadoDaLista {
  const fatias = useFatiasCarregadas();
  const { abrirLista, fecharLista, carregarLista } = useAcoesDeFatias();
  const fatiado = fatias.modo === "fatiado";

  useEffect(() => {
    if (listId === undefined || !fatiado) return;
    abrirLista(listId);
    // O erro fica na situação da Lista (`erro`); quem pediu não precisa tratá-lo aqui.
    carregarLista(listId).catch(() => undefined);
    return () => fecharLista(listId);
  }, [listId, fatiado, abrirLista, fecharLista, carregarLista]);

  if (listId === undefined || !fatiado) return { situacao: "pronta", erro: null };
  const entrada = fatias.listas.get(listId);
  if (!entrada) return { situacao: "carregando", erro: null };
  switch (entrada.situacao) {
    case "pronta":
      return { situacao: "pronta", erro: null };
    case "obsoleta":
      return { situacao: "atualizando", erro: null };
    case "erro":
      return { situacao: "erro", erro: entrada.erro ?? "Não foi possível ler a Lista." };
    case "carregando":
      return { situacao: "carregando", erro: null };
  }
}

export type SituacaoDaTarefaNaTela = "pronta" | "carregando" | "naoEncontrada" | "erro";

export interface EstadoDaTarefa {
  readonly situacao: SituacaoDaTarefaNaTela;
}

interface Desfecho {
  readonly chave: string;
  readonly resultado: ResultadoDaGarantia;
}

function situacaoDe(resultado: ResultadoDaGarantia): SituacaoDaTarefaNaTela {
  return resultado === "falha" ? "erro" : resultado;
}

/**
 * H1: a Tarefa por id, garantida no store ANTES de a tela habilitar o gesto que a usa (a cópia local recusaria por
 * "não encontrada"). `undefined` não chama nada. Uma Tarefa que o servidor não devolve é `naoEncontrada`.
 */
export function useGarantirTarefa(id: Id | undefined): EstadoDaTarefa {
  const { garantirTarefa } = useAcoesDeFatias();
  const jaTem = useData((d) => id !== undefined && d.tasks.some((t) => t.id === id));
  const [desfecho, setDesfecho] = useState<Desfecho | null>(null);

  useEffect(() => {
    if (id === undefined || jaTem) return;
    let vivo = true;
    garantirTarefa(id).then((resultado) => {
      if (vivo) setDesfecho({ chave: id, resultado });
    });
    return () => {
      vivo = false;
    };
  }, [id, jaTem, garantirTarefa]);

  if (id === undefined || jaTem) return { situacao: "pronta" };
  if (desfecho?.chave !== id || desfecho.resultado === "pronta") return { situacao: "carregando" };
  return { situacao: situacaoDe(desfecho.resultado) };
}

/**
 * `useGarantirTarefa` em lote: pede só as que faltam, num único `POST /tarefas/por-ids`, UMA vez por conjunto de ids
 * (os mesmos ids em outra ordem, ou repetidos, não pedem de novo). Sem ids não chama nada.
 */
export function useGarantirTarefas(ids: readonly Id[]): EstadoDaTarefa {
  const { garantirTarefas } = useAcoesDeFatias();
  const chave = [...new Set(ids)].sort().join("\u0000");
  const jaTem = useData((d) => {
    if (chave === "") return true;
    const doEstado = new Set(d.tasks.map((t) => t.id));
    return chave.split("\u0000").every((id) => doEstado.has(id));
  });
  const [desfecho, setDesfecho] = useState<Desfecho | null>(null);

  useEffect(() => {
    if (chave === "" || jaTem) return;
    let vivo = true;
    garantirTarefas(chave.split("\u0000")).then((resultado) => {
      if (vivo) setDesfecho({ chave, resultado });
    });
    return () => {
      vivo = false;
    };
  }, [chave, jaTem, garantirTarefas]);

  if (chave === "" || jaTem) return { situacao: "pronta" };
  if (desfecho?.chave !== chave || desfecho.resultado === "pronta") return { situacao: "carregando" };
  return { situacao: situacaoDe(desfecho.resultado) };
}

/**
 * D-18-08: a ficha da Tarefa aberta por id (link, popup `?tarefa=`, Busca, Notificação). Pede SEMPRE `GET /tarefas/:id`
 * (a Tarefa de uma Lista carregada só tem a Atividade "Status alterado") e, enquanto a ficha está montada, mantém a Tarefa
 * "completa" no store: a releitura recortada a relê por id, a mescla da Lista não apaga a Atividade dela e o teto de
 * memória não a tira. Desmontar solta; a próxima mescla da Lista volta a guardar só "Status alterado".
 *
 * `carregando` só vale para quem ainda não tem a Tarefa: a ficha de uma Tarefa que já está no estado abre na hora e a
 * linha do tempo completa chega por cima. `naoEncontrada` é o 404 uniforme do servidor (inexistente ou oculta).
 * No modo `inteiro` o estado já é completo: responde `pronta` sem rede.
 */
export function useTarefaCompleta(id: Id | undefined): EstadoDaTarefa {
  const fatias = useFatiasCarregadas();
  const { carregarTarefaCompleta, abrirTarefaCompleta } = useAcoesDeFatias();
  const fatiado = fatias.modo === "fatiado";
  const [desfecho, setDesfecho] = useState<Desfecho | null>(null);

  useEffect(() => {
    if (id === undefined || !fatiado) return;
    let vivo = true;
    const soltar = abrirTarefaCompleta(id);
    carregarTarefaCompleta(id).then((resultado) => {
      if (vivo) setDesfecho({ chave: id, resultado });
    });
    return () => {
      vivo = false;
      soltar();
    };
  }, [id, fatiado, carregarTarefaCompleta, abrirTarefaCompleta]);

  if (id === undefined || !fatiado) return { situacao: "pronta" };
  if (desfecho?.chave !== id) return { situacao: "carregando" };
  return { situacao: situacaoDe(desfecho.resultado) };
}
