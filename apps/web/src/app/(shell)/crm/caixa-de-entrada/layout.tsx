"use client";

/**
 * A Caixa de Entrada com a LISTA PARADA (WP3 do pente fino, revisão).
 *
 * A lista de Conversas (`InboxColumns`) mora aqui, no layout da Caixa, e não em
 * cada página: o layout não remonta entre `/crm/caixa-de-entrada` e
 * `/crm/caixa-de-entrada/<conversa>`, nem de uma Conversa para outra. Quando
 * cada página desenhava a sua, trocar de Conversa (pela lista, pela aba de outro
 * Canal, pelo "Responder por" ou pela ação rápida do painel) trocava a árvore
 * inteira duas vezes (o "Carregando a conversa…" e depois a Conversa): a rolagem
 * da lista voltava ao topo, o "Mostrar mais" voltava às 50 primeiras, a estrela
 * que ainda gravava se perdia, a cascata tocava de novo e o foco do teclado caía
 * no <body>. Agora as páginas desenham só a terceira coluna, e a lista sabe qual
 * Conversa está aberta pelo endereço (`usePathname`).
 *
 * As Configurações da Caixa (`configuracoes/…`) moram sob o mesmo segmento, mas
 * são telas inteiras, sem a lista: o layout as entrega como vieram.
 */

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { InboxColumns } from "@/features/crm/inbox-columns";

const CONFIGURACOES = /^\/crm\/caixa-de-entrada\/configuracoes(?:\/|$)/;

export default function LayoutDaCaixaDeEntrada({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  if (CONFIGURACOES.test(pathname)) return children;
  return <InboxColumns>{children}</InboxColumns>;
}
