"use client";

/**
 * Monta o store da árvore com a sessão e a carga inicial (a estrutura do Espaço), e barra quem autenticou
 * mas não pode agir aqui.
 *
 * Fase 18 (D-18-01): a casca NÃO espera o estado. O layout (Server Component) valida o token, começa
 * `carregarEstadoInicial()` sem `await` e entrega a `Promise` aqui; o `use()` a desembrulha dentro da
 * `<Suspense fallback={<EsqueletoDaCasca />}>` do layout, então o esqueleto aparece antes do dado e o fluxo
 * já saiu quando a estrutura chega. Por isso os três desfechos que o layout decidia (`semSessao`, `semAcesso`,
 * `indisponivel`) moram aqui: depois de o fluxo começar, um `redirect()` vira redirecionamento do cliente
 * (`node_modules/next/dist/docs/01-app/02-guides/streaming.md`, "The HTTP contract"), e a api recusa sem token
 * de qualquer jeito. O token só existe no servidor (`estado-inicial.ts`); a promessa carrega o `EstadoInicial`.
 *
 * O Membro pode não existir ou não poder agir (RN-ET-08 / A6.4): um Usuário
 * autenticado que não é Membro deste Espaço de Trabalho, ou cujo Membro foi
 * `removido`. A checagem de `state` do Membro saiu daqui e foi para o
 * `apps/api`, que é onde vira controle de acesso de verdade (Security
 * Domain V4) — esta tela só mostra o `motivo` que a API mandou (403), nunca
 * decide sozinha se alguém pode entrar.
 *
 * Sessão 12: o `codigo` do 403 escolhe a tela. `CONVITE_PENDENTE` mostra o
 * aceite do convite (12.3.3); `SUSPENSO` (12.1.5 B) e os demais mostram a frase
 * da api com o botão de sair.
 */

import { redirect } from "next/navigation";
import { use, useMemo, type ReactNode } from "react";
import { clienteDoNavegador } from "@/autenticacao/cliente-navegador";
import { AceiteDoConvite } from "@/features/convite/aceite-do-convite";
import { Painel } from "@/features/shell/ui";
import type { EstadoInicial } from "./estado-inicial";
import { preCarregarListaDoEndereco } from "./pre-carga-da-lista";
import { StoreProvider } from "./store";
import { transporteHttp } from "./transporte";

export function SessaoProvider({
  userId,
  inicialPromise,
  children,
}: {
  readonly userId: string;
  /** A promessa que o layout começou sem esperar; é a MESMA em todo render (vem do servidor). */
  readonly inicialPromise: Promise<EstadoInicial>;
  readonly children: ReactNode;
}) {
  // `useMemo` (não `useState`): um transporte novo por render não teria por
  // que existir — ele não guarda estado próprio, só fecha sobre `apiUrl` e
  // `obterToken`, que não mudam entre renders desta árvore.
  const transporte = useMemo(
    () =>
      transporteHttp({
        apiUrl: process.env.NEXT_PUBLIC_API_URL!,
        obterToken: async () => (await clienteDoNavegador().auth.getSession()).data.session?.access_token,
      }),
    [],
  );

  // D-18-01: a Lista que o endereço nomeia é pedida JUNTO com a estrutura (já em voo, vinda do servidor), não depois
  // dela. Idempotente (só a primeira chamada do carregamento age) e antes do `use()`, que suspende este render.
  preCarregarListaDoEndereco(transporte);

  // Suspende até a estrutura chegar: o fallback é o esqueleto da casca, da `<Suspense>` do layout.
  const inicial = use(inicialPromise);

  // O token do cookie não serviu ao `apps/api` (expirou entre `usuarioAtual()` e a carga, por exemplo) — mesmo
  // destino de não estar autenticado. `redirect` lança durante a renderização, o que o Next trata no cliente.
  if (inicial.tipo === "semSessao") redirect("/entrar");

  if (inicial.tipo === "indisponivel") {
    return (
      <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
        <Painel solido className="w-full max-w-md p-6">
          <h1 className="ed-titulo">Servidor indisponível</h1>
          <p className="app-base mt-2" style={{ color: "var(--texto-2)" }}>
            A interface não conseguiu falar com o servidor da plataforma. Tente de novo em instantes.
          </p>
          <form action="/sair" method="post" className="mt-6">
            <button type="submit" className="btn alvo-toque">Sair</button>
          </form>
        </Painel>
      </main>
    );
  }

  if (inicial.tipo === "semAcesso" && inicial.codigo === "CONVITE_PENDENTE") return <AceiteDoConvite />;
  if (inicial.tipo === "semAcesso") {
    return (
      <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
        <Painel solido className="w-full max-w-md p-6">
          <h1 className="ed-titulo">Sem acesso</h1>
          <p className="app-base mt-2" style={{ color: "var(--texto-2)" }}>
            {inicial.motivo}
          </p>
          <form action="/sair" method="post" className="mt-6">
            <button type="submit" className="btn alvo-toque">Sair</button>
          </form>
        </Painel>
      </main>
    );
  }

  return (
    <StoreProvider sessao={{ memberId: inicial.estado.memberId, userId }} estadoInicial={inicial.estado} transporte={transporte}>
      {children}
    </StoreProvider>
  );
}
