"use client";

/**
 * `?criar=<família>` — o parâmetro de URL que abre o diálogo de criação de
 * Contato, Empresa ou Negócio nas três listas do CRM.
 *
 * O diálogo em si de cada família mora no seu `formulario-de-*.tsx`
 * (`DialogoNovoContato`, `DialogoNovaEmpresa`, `DialogoNovoNegocio`), lendo e
 * gravando pela api (D-04). O que ficou aqui é só o gesto comum: abrir é pôr
 * `?criar=` na URL (o diálogo sobrevive a um recarregamento e entra no
 * histórico) e fechar é tirá-lo, preservando os outros parâmetros da tela.
 *
 * O `CreateRecordDialog` do modelo antigo (um formulário para as três
 * famílias sobre o store em memória) saiu quando a última lista passou a usar
 * o diálogo novo (07-11).
 */

import { useRouter, useSearchParams } from "next/navigation";

export const CREATE_PARAM = "criar";

export type CrmFamily = "contato" | "empresa" | "negocio";

/**
 * O caminho do endereço AGORA, para os diálogos do CRM abertos por parâmetro de URL. Lido na hora do gesto (abrir e
 * fechar), nunca no render (N-crm-01, como o `useCreateContainerDialog` do WP4): logo depois de uma navegação suave a
 * página rende antes de o App Router gravar o endereço novo e, se ela não rende de novo (dados no cache), o caminho
 * lido no render ficava o da página ANTERIOR. O "Novo Contato" aberto vindo de Empresas mandava para
 * `/crm/empresas?criar=contato`, e o "Mover…" de uma Conversa aberta pela lista abria o diálogo sobre a Conversa de
 * antes. Usam: `useCreateRecordDialog`, `useMoveConversationDialog`, `useRemoveStageDialog` e `useMigrateFunnelDialog`.
 */
export function caminhoAgora(): string {
  return typeof window === "undefined" ? "" : window.location.pathname;
}

export function useCreateRecordDialog(family: CrmFamily): {
  readonly creating: boolean;
  readonly openCreate: () => void;
  readonly closeCreate: () => void;
} {
  const router = useRouter();
  const query = useSearchParams();

  return {
    creating: query.get(CREATE_PARAM) === family,
    openCreate: () => {
      const next = new URLSearchParams(query.toString());
      next.set(CREATE_PARAM, family);
      router.replace(`${caminhoAgora()}?${next}`, { scroll: false });
    },
    closeCreate: () => {
      const next = new URLSearchParams(query.toString());
      next.delete(CREATE_PARAM);
      const pathname = caminhoAgora();
      router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false });
    },
  };
}
