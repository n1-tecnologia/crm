/**
 * Roda antes de toda requisição (o que o Next chamava de middleware).
 *
 * Faz duas coisas, e só duas: renova o token de sessão no cookie — sem isso
 * a sessão expiraria em uma hora mesmo com a pessoa usando o produto — e
 * manda para `/entrar` quem chega sem sessão numa rota protegida.
 *
 * É uma verificação otimista, lida do cookie, como o guia do Next pede:
 * nenhuma consulta ao banco aqui, porque isto roda inclusive nos prefetches.
 * A verificação de verdade é `usuarioAtual()`, chamada por quem renderiza.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ENDERECO_ANTIGO_DE_ENTRADA, destinoSemSessao } from "@/app/entrar/destino-sem-sessao";

/**
 * Rotas que se alcançam sem sessão. `/privacidade` e `/termos` são os endereços que a Meta e o titular abrem antes de ter conta.
 * `/entrar/confirmar` recebe o link do e-mail de convite ou de senha (12.3.4) e `/entrar/esqueci` pede esse link (12.3.5).
 * `/entrar/nova-senha` NÃO é pública: quem chega lá já ganhou a sessão em `/entrar/confirmar`.
 */
const PUBLICAS = ["/entrar", "/entrar/confirmar", "/entrar/esqueci", "/sair", "/privacidade", "/termos"];
/** Prefixos públicos por desenho: os Formulários e as Páginas com segredo na URL. */
const PREFIXOS_PUBLICOS = ["/f/", "/p/"];

export async function proxy(requisicao: NextRequest) {
  let resposta = NextResponse.next({ request: requisicao });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => requisicao.cookies.getAll(),
        setAll: (lista) => {
          for (const { name, value } of lista) requisicao.cookies.set(name, value);
          resposta = NextResponse.next({ request: requisicao });
          for (const { name, value, options } of lista) resposta.cookies.set(name, value, options);
        },
      },
    },
  );

  // `getUser()` é o que renova o token quando ele está para vencer.
  const { data } = await supabase.auth.getUser();
  const caminho = requisicao.nextUrl.pathname;
  const publica = PUBLICAS.includes(caminho) || PREFIXOS_PUBLICOS.some((p) => caminho.startsWith(p));

  if (!data.user && !publica) {
    return NextResponse.redirect(new URL(destinoSemSessao(caminho, requisicao.nextUrl.searchParams), requisicao.url));
  }
  if (data.user && (caminho === "/entrar" || caminho === ENDERECO_ANTIGO_DE_ENTRADA)) {
    return NextResponse.redirect(new URL("/", requisicao.url));
  }
  return resposta;
}

export const config = {
  // Tudo, menos o que o Next serve estático, os ícones e o Link de Captação (`/l/<slug>`, Sessão 6): quem segue um link
  // compartilhado não tem sessão a renovar, e cada clique não precisa ir ao Supabase.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|membros/|l/|.*\\.(?:png|jpg|svg|ico)$).*)"],
};
