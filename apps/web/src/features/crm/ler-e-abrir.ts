"use client";

/**
 * "Ler é abrir" (WP3): o que o fio do Contato e a Conversa de Grupo (Sessão 6) usam para marcar a Conversa como lida
 * quando ela está à vista. Fica fora de `conversation-thread.tsx` para a Conversa de Grupo não depender do fio inteiro.
 */

import { useSyncExternalStore } from "react";

/** A aba do navegador está à vista? Uma aba escondida não marca nada como lido: ninguém leu. */
function assinarVisibilidade(aoMudar: () => void): () => void {
  document.addEventListener("visibilitychange", aoMudar);
  return () => document.removeEventListener("visibilitychange", aoMudar);
}

export function useAbaVisivel(): boolean {
  return useSyncExternalStore(
    assinarVisibilidade,
    () => document.visibilityState !== "hidden",
    () => false,
  );
}

/** O `criadoEm` mais recente entre as recebidas do fio, ou `undefined` sem nenhuma. */
export function ultimaRecebidaDoFio(mensagens: readonly { readonly direcao: string; readonly criadoEm: string }[]): string | undefined {
  let maior: string | undefined;
  for (const mensagem of mensagens) {
    if (mensagem.direcao !== "recebida") continue;
    if (maior === undefined || Date.parse(mensagem.criadoEm) > Date.parse(maior)) maior = mensagem.criadoEm;
  }
  return maior;
}
