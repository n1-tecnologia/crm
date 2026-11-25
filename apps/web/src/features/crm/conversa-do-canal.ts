/**
 * A Conversa que a aba de um Canal mostra (WP3 do pente fino): a do Contato
 * naquele Canal que ainda não foi resolvida (o par Contato × Canal tem uma aberta
 * só) e, sem ela, a mais recente, que é a primeira da lista (`GET /conversas`
 * devolve por `atualizadoEm` decrescente). Fora da lixeira, sempre.
 *
 * A mesma conta serve ao fio (`conversation-thread.tsx`), que mostra essa
 * Conversa na aba, e à página da Caixa (`[conversa]/page.tsx`), que NAVEGA até
 * ela quando a pessoa troca de Canal: a URL, o cabeçalho e o ⋯ acompanham a
 * Conversa que o fio mostra, em vez de o fio trocar de Conversa em silêncio.
 * É regra de tela (qual Conversa abrir), não do domínio: nada aqui decide o que
 * a api aceita.
 */

import type { ConversaNaLista } from "@n1/dominio/crm/conversas";

export function conversaDoCanal<C extends Pick<ConversaNaLista, "canalId" | "situacao" | "estado">>(
  conversas: readonly C[] | undefined,
  canalId: string,
): C | undefined {
  const doCanal = (conversas ?? []).filter((conversa) => conversa.canalId === canalId && conversa.estado === "ativo");
  return doCanal.find((conversa) => conversa.situacao !== "resolvida") ?? doCanal[0];
}
