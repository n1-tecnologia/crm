"use client";

/**
 * Um gesto de Grupo que vai ao WhatsApp (Sessão 6, 6.4.1): chama a rota da api (`@/dados/ferramentas`), espera a
 * resposta e relê o estado, porque o Grupo gravado chega pelo `GET /estado`. Enquanto o pedido está no ar, `ocupado`
 * liga e a tela desliga o gesto com "Enviando ao WhatsApp…": um segundo clique criaria o grupo duas vezes.
 *
 * A recusa da api também relê: depois de o WhatsApp aceitar, a api pode ter espelhado o grupo antes de recusar.
 */

import { useCallback, useState } from "react";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useRehidratar } from "@/dados/store";

export const ENVIANDO_AO_WHATSAPP = "Enviando ao WhatsApp…";

export type DesfechoDoGesto<T> = { readonly ok: true; readonly value: T; readonly avisos: readonly string[] } | { readonly ok: false; readonly error: string };

/** A frase de sucesso com o que o WhatsApp não fez, quando fez só parte. */
export function comAvisos(mensagem: string, avisos: readonly string[]): string {
  return avisos.length === 0 ? mensagem : `${mensagem} ${avisos.join(" ")}`;
}

export function useGestoNoWhatsapp(): {
  readonly executar: <T extends { readonly avisos?: readonly string[] }>(chamada: () => Promise<T>) => Promise<DesfechoDoGesto<T>>;
  readonly ocupado: boolean;
} {
  const rehidratar = useRehidratar();
  const [ocupado, setOcupado] = useState(false);
  const executar = useCallback(
    async <T extends { readonly avisos?: readonly string[] }>(chamada: () => Promise<T>): Promise<DesfechoDoGesto<T>> => {
      setOcupado(true);
      try {
        const valor = await chamada();
        await rehidratar().catch(() => undefined);
        return { ok: true, value: valor, avisos: valor.avisos ?? [] };
      } catch (erro) {
        if (erro instanceof ErroDeApi) {
          if (erro.status !== 0 && erro.status !== 401) await rehidratar().catch(() => undefined);
          return { ok: false, error: erro.message };
        }
        return { ok: false, error: "Não foi possível concluir. Tente de novo." };
      } finally {
        setOcupado(false);
      }
    },
    [rehidratar],
  );
  return { executar, ocupado };
}
