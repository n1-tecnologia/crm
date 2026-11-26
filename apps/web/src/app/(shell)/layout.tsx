import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { usuarioAtual } from "@/autenticacao/sessao";
import { carregarEstadoInicial } from "@/dados/estado-inicial";
import { SessaoProvider } from "@/dados/sessao-provider";
import { EsqueletoDaCasca } from "@/design/esqueletos";
import { AppShell } from "@/features/shell/app-shell";
import { ServidorIndisponivel } from "@/features/shell/servidor-indisponivel";

/**
 * Terceira passada · P3-2 (U-063): as telas da casca não têm título no metadata.
 * O título da aba delas é da casca (`TituloDaAba`, um `<title>` do React que troca
 * o texto a cada tela), e o "Servidor indisponível" traz o próprio. Com o "N1
 * Digital" da raiz, o Next punha um segundo `<title>` gerido pelo React, montado de
 * novo a cada navegação NA FRENTE do da casca: a aba voltava a "N1 Digital" e
 * sobrava um título velho no head. No Next 16, um título resolvido vazio não gera
 * `<title>` nenhum (`resolveTitle` dá `absolute: ""`).
 */
export const metadata: Metadata = { title: null };

/**
 * Every route inside this group renders within the shell (MAPA §2).
 *
 * É um Server Component: lê quem está autenticado (`usuarioAtual`, que valida
 * o token com o servidor) e carrega o estado inicial do `apps/api` antes de a
 * casca subir. Sem sessão, `/entrar` — o `proxy.ts` já barra antes, mas o
 * layout não confia nele: a verificação de verdade fica perto de quem
 * renderiza.
 *
 * A resolução Usuário → Membro agora é do `apps/api` (`GET /estado` devolve
 * `sessao.memberId`); a casca passa o estado inicial já hidratado para o
 * store — o HTML do servidor sai com os dados certos desde o primeiro byte,
 * não com um seed em memória.
 *
 * O `<Suspense>` não é decoração: as telas e os quinze diálogos leem o endereço
 * com `useSearchParams()`, e sem uma fronteira acima delas o Next recusa a
 * página inteira — em produção o build falha, e em desenvolvimento a árvore
 * cliente não hidrata, o que deixa a interface de pé e sem responder a clique
 * nenhum.
 */
export default async function ShellLayout({ children }: { readonly children: ReactNode }) {
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/entrar");

  const inicial = await carregarEstadoInicial();

  // O token do cookie não serviu ao `apps/api` (expirou entre `usuarioAtual()`
  // e esta chamada, por exemplo) — mesmo destino de não estar autenticado.
  if (inicial.tipo === "semSessao") redirect("/entrar");

  // WP2: "Tentar de novo" é a ação principal; "Sair da conta" fica discreto (era o único botão).
  if (inicial.tipo === "indisponivel") return <ServidorIndisponivel />;

  /**
   * A fronteira envolve o SHELL INTEIRO, não só o conteúdo: a barra lateral
   * também lê o endereço (o "+" de criar contêiner vive nela), e uma fronteira
   * abaixo dela não a cobre — o build recusa a página e, em desenvolvimento, a
   * árvore cliente não hidrata.
   */
  return (
    <SessaoProvider userId={usuario.id} inicial={inicial}>
      <Suspense fallback={<EsqueletoDaCasca />}>
        <AppShell>{children}</AppShell>
      </Suspense>
    </SessaoProvider>
  );
}

/*
  O fallback é a casca inteira em silhueta (`EsqueletoDaCasca`): trilho, painel
  e um miolo na forma de tabela. É o único HTML que o servidor entrega para as
  rotas da casca — a casca lê `useSearchParams` e por isso não pré-renderiza.
*/
