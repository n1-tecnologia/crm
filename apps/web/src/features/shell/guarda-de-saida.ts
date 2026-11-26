"use client";

/**
 * Terceira passada · P3-7 (U-225) — A GUARDA DE SAÍDA de uma tela com edição não salva.
 *
 * Nasceu no Construtor de Agentes (WP6a, U-229) e veio para a casca quando as Configurações de Espaço, Pasta e Lista
 * precisaram dela: com o Nome ou a Descrição mudados e não salvos, um link da árvore (ou da trilha) levava a outra
 * página e o rascunho sumia sem pergunta. O gancho junta as três portas de saída:
 *
 *  - o `beforeunload` (recarregar, fechar a aba, sair para outro site), que o navegador confirma;
 *  - o clique num `<a href>` que leva a OUTRA página do app, ouvido na captura do `document` (um link não passa por
 *    `navegar`); a mesma página com outra busca (`?aba=`) não conta, nem o link de outra aba, de download ou com tecla
 *    modificadora;
 *  - todo `navegar` da casca (o trilho, o atalho "/", "Minha conta"), por `registrarGuardaDeSaida`.
 *
 * Segurado, o destino vai a `aoSegurar`: a tela pergunta e, confirmada a saída, navega por conta própria
 * (`router.push`, que não passa por aqui de novo). O Voltar do navegador (`popstate`) não se cancela e não passa por
 * aqui. Uma guarda por vez: registrar outra substitui a anterior (o Construtor e as Configurações nunca estão juntos).
 */

import { useEffect, useRef } from "react";
import { registrarGuardaDeSaida } from "./navegacao";

/** O destino, se ele leva a OUTRA página do app (a mesma página, com outra busca, não descarta o rascunho). */
export function outraPagina(href: string): string | null {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** O destino de um clique num link do app que deixaria a página; `null` para o clique que não sai dela. */
export function destinoDoClique(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const alvo = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(alvo instanceof HTMLAnchorElement) || alvo.target === "_blank" || alvo.hasAttribute("download")) return null;
  return outraPagina(alvo.href);
}

/**
 * Ligada (`ativa`), segura a saída da página pelas três portas e entrega o destino a `aoSegurar`; desligada, não ouve
 * nada. `aoSegurar` pode mudar a cada desenho: a guarda chama a mais recente.
 */
export function useGuardaDeSaida(ativa: boolean, aoSegurar: (destino: string) => void): void {
  const segurar = useRef(aoSegurar);
  useEffect(() => {
    segurar.current = aoSegurar;
  });
  useEffect(() => {
    if (!ativa) return;
    const guarda = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const aoClicar = (event: MouseEvent) => {
      const destino = destinoDoClique(event);
      if (!destino) return;
      event.preventDefault();
      event.stopPropagation();
      segurar.current(destino);
    };
    window.addEventListener("beforeunload", guarda);
    document.addEventListener("click", aoClicar, true);
    const soltar = registrarGuardaDeSaida((href) => {
      const destino = outraPagina(href);
      if (!destino) return false;
      segurar.current(destino);
      return true;
    });
    return () => {
      window.removeEventListener("beforeunload", guarda);
      document.removeEventListener("click", aoClicar, true);
      soltar();
    };
  }, [ativa]);
}
