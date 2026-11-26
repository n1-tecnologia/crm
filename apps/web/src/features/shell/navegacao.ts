"use client";

/**
 * "ESTÁ NAVEGANDO" — o único sinal de espera entre telas.
 *
 * O Next troca a árvore num quadro quando o chunk já está em cache; quando
 * não está (chunk frio, rede lenta) a tela velha fica de pé, inteira e
 * responsiva, e NADA diz que o clique valeu. Este store de módulo diz: quem
 * dispara uma navegação `marca` o alvo, a casca `limpa` quando o endereço
 * muda, e no meio a barra de rota (`BarraDeRota`), o `aria-busy` do `<main>`
 * e o ícone pendente do trilho contam a espera.
 *
 * Só navegação de VERDADE liga isto: `router.replace` de filtro, aba ou popup
 * por URL nunca marca. Segurança: uma navegação cancelada (chunk 404, não há
 * `error.tsx`) limpa sozinha depois de `--dur-navegacao-max` — longo de
 * propósito: numa rede lenta de verdade o Início leva mais de 8s para chegar,
 * e a espera precisa continuar sendo contada até lá.
 */

import { useRouter } from "next/navigation";
import { startTransition, useCallback, useSyncExternalStore } from "react";
import { lerDuracao } from "@/design/movimento";

let alvo: string | null = null;
let seguranca: ReturnType<typeof setTimeout> | null = null;
const ouvintes = new Set<() => void>();

function emitir() {
  for (const ouvinte of ouvintes) ouvinte();
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/** Uma navegação começou rumo a `href`. */
export function marcar(href: string) {
  alvo = href;
  if (seguranca) clearTimeout(seguranca);
  seguranca = setTimeout(limpar, lerDuracao("--dur-navegacao-max", { medidor: true }));
  emitir();
}

/** Para o `onNavigate` de um `<Link>`: marca, salvo se o link aponta para onde já se está (a barra ficaria presa). */
export function marcarSeMuda(href: string) {
  if (!mesmoEndereco(href)) marcar(href);
}

/** O endereço mudou (ou a navegação morreu): nada mais pendente. */
export function limpar() {
  if (seguranca) {
    clearTimeout(seguranca);
    seguranca = null;
  }
  if (alvo === null) return;
  alvo = null;
  emitir();
}

const lerAlvo = () => alvo;
const lerNada = () => null;

/** O alvo pendente, ou `null`. */
export function useAlvo(): string | null {
  return useSyncExternalStore(assinar, lerAlvo, lerNada);
}

/** Há uma navegação a caminho? */
export function useNavegando(): boolean {
  return useAlvo() !== null;
}

/**
 * Terceira passada · P3-2 (U-095): só o que quem chama lê do alvo pendente. `ler` recebe o alvo (ou `null`) e
 * devolve um valor simples; quem chama só redesenha quando ESSE valor muda, e não a cada `marcar`. O painel da
 * casca lê só a chave do trilho que o alvo acende (`null` quando é a do assunto aberto).
 */
export function useDoAlvo<T extends string | number | boolean | null>(ler: (pendente: string | null) => T): T {
  return useSyncExternalStore(
    assinar,
    () => ler(alvo),
    () => ler(null),
  );
}

/** Sem a barra final: o Next não distingue `/crm/contatos` de `/crm/contatos/`, e a comparação também não pode. */
function semBarraFinal(caminho: string): string {
  return caminho.length > 1 && caminho.endsWith("/") ? caminho.slice(0, -1) : caminho;
}

/** Mesmo pathname e mesma busca do endereço atual: um `push` que não muda nada — e que, marcado, prenderia a barra. */
function mesmoEndereco(href: string): boolean {
  const destino = new URL(href, window.location.href);
  return (
    semBarraFinal(destino.pathname) === semBarraFinal(window.location.pathname) && destino.search === window.location.search
  );
}

/**
 * `router.push` que conta a espera: `[navegar]`. O push acontece NO
 * ATO — nunca atrasado para uma animação terminar. Dentro de `startTransition`
 * para que a tela velha continue respondendo enquanto o chunk chega.
 *
 * Terceira passada · P3-2 (U-095): devolvia `[navegar, pendente]` e, para isso,
 * assinava a navegação em todo chamador (a casca, a barra global, as listas, a
 * ficha da Tarefa, os editores da IA). Como o `useSyncExternalStore` atualiza na
 * faixa síncrona, cada `marcar` redesenhava todos eles antes de a barra de rota
 * pintar: a tarefa longa de 2,7 s que a r2 mediu no clique. Quem precisa saber
 * se há navegação a caminho chama `useNavegando()` (o Ensaiar do Agente).
 */
export function useNavegar(): [(href: string) => void] {
  const router = useRouter();
  const navegar = useCallback(
    (href: string) => {
      if (guardaDeSaida?.(href)) return;
      if (mesmoEndereco(href)) {
        router.push(href);
        return;
      }
      marcar(href);
      startTransition(() => router.push(href));
    },
    [router],
  );
  return [navegar];
}

// ── WP6a · A guarda de saída (início do bloco) ───────────────────────────────

/**
 * WP6a (U-229) — uma tela com trabalho não salvo (o Construtor de Agentes) segura
 * a navegação que passa por `useNavegar`: o trilho da casca, o atalho "/" da barra
 * global, "Minha conta" e todo outro `navegar`. A guarda recebe o destino e devolve
 * `true` quando o segurou (ela pergunta e, confirmada a saída, navega por conta
 * própria, com `router.push`, sem passar por aqui de novo). Um clique num `<a>` não
 * passa por `navegar`: quem guarda o ouve na captura do `document`. Uma tela por vez:
 * registrar outra substitui a anterior, e soltar só solta a própria.
 */
type GuardaDeSaida = (href: string) => boolean;
let guardaDeSaida: GuardaDeSaida | null = null;

/** Liga a guarda; devolve como soltá-la. */
export function registrarGuardaDeSaida(guarda: GuardaDeSaida): () => void {
  guardaDeSaida = guarda;
  return () => {
    if (guardaDeSaida === guarda) guardaDeSaida = null;
  };
}

// ── WP6a · A guarda de saída (fim do bloco) ──────────────────────────────────
