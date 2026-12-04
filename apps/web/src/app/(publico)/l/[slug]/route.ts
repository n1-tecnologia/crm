/**
 * Sessão 6 (6.6.3) — o endereço do Link de Captação que a tela mostra e que se compartilha: `/l/<slug>`. Aqui não se grava
 * nada: o navegador de quem clicou é mandado ao endereço público da api (`GET /v1/public/captacao/:slug`), que grava o
 * Clique com o IP de quem clicou (o limite de taxa é por pessoa, não pelo servidor da web) e redireciona ao convite do
 * grupo no WhatsApp. Endereço que não existe, Link desativado e Link sem grupo aberto são respondidos pela api.
 *
 * O `proxy.ts` não roda neste caminho (fica fora do `matcher`): ninguém precisa de sessão para seguir um link.
 */

import { NextResponse } from "next/server";

export async function GET(_requisicao: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const api = process.env.NEXT_PUBLIC_API_URL;
  if (!api) return new NextResponse("Este link não está disponível.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const destino = `${api.replace(/\/+$/, "")}/v1/public/captacao/${encodeURIComponent(slug)}`;
  return NextResponse.redirect(destino, { status: 307, headers: { "Cache-Control": "no-store" } });
}
