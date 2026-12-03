import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { usuarioAtual } from "@/autenticacao/sessao";
import { carregarEstadoInicial } from "@/dados/estado-inicial";
import { SessaoProvider } from "@/dados/sessao-provider";
import { EsqueletoDaCasca } from "@/design/esqueletos";
import { AppShell } from "@/features/shell/app-shell";

/**
 * Terceira passada · P3-2 (U-063): as telas da casca não têm título no metadata.
 * O título da aba delas é da casca (`TituloDaAba`, um `<title>` do React que troca
 * o texto a cada tela), e o "Servidor indisponível" (`SessaoProvider`) traz o
 * próprio. Com o "N1 Digital" da raiz, o Next punha um segundo `<title>` gerido
 * pelo React, montado de novo a cada navegação NA FRENTE do da casca: a aba
 * voltava a "N1 Digital" e sobrava um título velho no head. No Next 16, um título
 * resolvido vazio não gera `<title>` nenhum (`resolveTitle` dá `absolute: ""`).
 */
export const metadata: Metadata = { title: null };

/**
 * Every route inside this group renders within the shell (MAPA §2).
 *
 * É um Server Component, e a casca NÃO espera o estado (Fase 18, D-18-01): ele só
 * lê quem está autenticado (`usuarioAtual`, que valida o token com o servidor, e
 * sem sessão manda para `/entrar`; o `proxy.ts` já barra antes, mas o layout não
 * confia nele) e começa a carga da estrutura do Espaço (`carregarEstadoInicial`,
 * `GET /estado/estrutura` do `apps/api`) sem `await`. A `Promise` vai ao
 * `SessaoProvider`, que a desembrulha com `use()`: o `EsqueletoDaCasca` aparece
 * antes do dado, em vez de a tela inteira esperar a resposta do Espaço.
 *
 * A resolução Usuário → Membro é do `apps/api` (a resposta traz `sessao.memberId`).
 *
 * O `<Suspense>` não é decoração: as telas e os quinze diálogos leem o endereço
 * com `useSearchParams()`, e sem uma fronteira acima delas o Next recusa a
 * página inteira — em produção o build falha, e em desenvolvimento a árvore
 * cliente não hidrata, o que deixa a interface de pé e sem responder a clique
 * nenhum.
 */
export default async function ShellLayout({ children }: { readonly children: ReactNode }) {
  // Valida o token com o servidor ANTES de qualquer `<Suspense>`: este `redirect` é HTTP de verdade.
  const usuario = await usuarioAtual();
  if (!usuario) redirect("/entrar");

  // SEM `await` (D-18-01): a estrutura do Espaço vem pela `Promise`, e a casca sobe com o esqueleto enquanto ela
  // não chega. `semSessao`, `semAcesso` e `indisponivel` são tratados dentro do `SessaoProvider`.
  const inicial = carregarEstadoInicial();

  /**
   * A fronteira envolve o SHELL INTEIRO, não só o conteúdo: a barra lateral
   * também lê o endereço (o "+" de criar contêiner vive nela), e uma fronteira
   * abaixo dela não a cobre — o build recusa a página e, em desenvolvimento, a
   * árvore cliente não hidrata. O `SessaoProvider` fica DENTRO dela porque o
   * `use()` da promessa suspende ali: o fallback é o esqueleto da casca.
   */
  return (
    <Suspense fallback={<EsqueletoDaCasca />}>
      <SessaoProvider userId={usuario.id} inicialPromise={inicial}>
        <AppShell>{children}</AppShell>
      </SessaoProvider>
    </Suspense>
  );
}

/*
  O fallback é a casca inteira em silhueta (`EsqueletoDaCasca`): trilho, painel
  e um miolo na forma de tabela. É o único HTML que o servidor entrega para as
  rotas da casca — a casca lê `useSearchParams` e por isso não pré-renderiza.
*/
