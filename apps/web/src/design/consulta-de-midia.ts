"use client";

/**
 * Terceira passada · P3-4 (U-166): a CONSULTA DE MÍDIA como estado do React.
 *
 * A lente financeira desenhava a tabela E a pilha do celular ao mesmo tempo: o CSS escondia uma das duas
 * (`hidden sm:block`, `sm:hidden`), mas o React montava e reconciliava as duas a cada desenho (o "Mostrar mais
 * 50 em aberto" e o "Mostrar o histórico" que a r2 contou entre as linhas eram da pilha escondida). Com este
 * gancho a tela monta só a peça que a largura pede e mantém os invólucros do CSS: o HTML do servidor, que não
 * sabe a largura, nunca mostra a peça errada.
 *
 * `useSyncExternalStore` sobre `matchMedia`: o retrato muda quando a consulta troca de lado (cruzar a borda
 * remonta a peça, e ela perde o estado dela: o "Mostrar mais", o grupo aberto). Sem `matchMedia` (o servidor,
 * o jsdom), vale `semMedida`; na hidratação vale o retrato do servidor, e o do navegador chega logo depois.
 */

import { useCallback, useSyncExternalStore } from "react";

/** O `sm` do Tailwind (40rem): a partir dele a tela é larga, e a lente desenha a tabela em vez dos cartões. */
export const CONSULTA_DA_TELA_LARGA = "(min-width: 40rem)";

function listaDaConsulta(consulta: string): MediaQueryList | null {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(consulta) : null;
}

/**
 * A consulta casa agora? `semMedida` é o retrato do servidor e de onde não há `matchMedia` (o jsdom): o padrão,
 * `true`, diz que a consulta casa (com a da tela larga, "é larga").
 */
export function useConsultaDeMidia(consulta: string, semMedida = true): boolean {
  const assinar = useCallback(
    (avisar: () => void) => {
      const lista = listaDaConsulta(consulta);
      if (!lista) return () => undefined;
      lista.addEventListener("change", avisar);
      return () => lista.removeEventListener("change", avisar);
    },
    [consulta],
  );
  const retrato = () => listaDaConsulta(consulta)?.matches ?? semMedida;
  return useSyncExternalStore(assinar, retrato, () => semMedida);
}
