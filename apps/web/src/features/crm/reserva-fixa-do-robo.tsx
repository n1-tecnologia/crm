"use client";

/**
 * A RESERVA FIXA DO ROBÔ no fim de uma tela que não rola (revisão da segunda passada, U-118 e U-161).
 *
 * O robô flutuante (`features/shell/robo-flutuante.tsx`) sai da frente de um CONTROLE, não de texto, e só reserva o
 * espaço dele (o `::after` de `[data-reserva-do-robo]`) no que ROLA sem a reserva. Numa tela que cabe inteira, mas cujo
 * último texto encosta no canto (a data de criação no pé dos Atributos da Automação, o último valor da ficha do Canal),
 * ele cobria o texto e nada o tirava de lá. Esta peça põe a reserva no fim do conteúdo SÓ quando o conteúdo, sem
 * reserva nenhuma, cabe no que rola: quando ele já rola sozinho, a reserva é a do robô, e as duas não se somam.
 *
 * Não usa o marcador do robô (`data-reserva-do-robo`), que é dele em tempo de execução: com ele, o `::after` do robô
 * nascia DENTRO desta peça (a reserva dobrava) e a medida do robô a tomava pelo rolador e tirava o atributo dela. O
 * marcador desta é `data-reserva-fixa`.
 *
 * A conta usa a altura do conteúdo sem as duas reservas, que não muda quando uma delas liga ou desliga: nada oscila.
 * O custo é uma faixa estreita: o conteúdo que cabe por menos de uma reserva passa a rolar com esta, e o robô soma a
 * dele no fim (as duas, só nessa faixa). Sem `ResizeObserver` (o jsdom), a reserva fica ligada, como antes.
 */

import { useEffect, useRef, useState } from "react";

/** O marcador de tempo de execução do robô no que rola sob ele (o mesmo de `robo-flutuante.tsx`). */
const MARCADOR_DO_ROBO = "data-reserva-do-robo";

/** O primeiro ancestral que rola na vertical (quase sempre o `.corpo-de-tela`), nunca acima do `<main>`. */
function roladorDe(peca: HTMLElement): HTMLElement | null {
  for (let atual = peca.parentElement; atual; atual = atual.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(atual).overflowY)) return atual;
    if (atual.tagName === "MAIN") return null;
  }
  return null;
}

/** A altura do conteúdo do rolador sem as duas reservas: a desta peça e a do robô. */
function alturaSemReservas(rolador: HTMLElement, reservaDaqui: number): number {
  const doRobo = rolador.hasAttribute(MARCADOR_DO_ROBO) ? parseFloat(getComputedStyle(rolador, "::after").height) || 0 : 0;
  return rolador.scrollHeight - reservaDaqui - doRobo;
}

export function ReservaFixaDoRobo() {
  const peca = useRef<HTMLDivElement>(null);
  const [ligada, setLigada] = useState(true);

  useEffect(() => {
    const el = peca.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const rolador = roladorDe(el);
    if (!rolador) return;
    // O primeiro aviso do observador já mede (ele avisa ao começar a observar): nada é medido no corpo do efeito.
    const observador = new ResizeObserver(() => setLigada(alturaSemReservas(rolador, el.offsetHeight) <= rolador.clientHeight + 1));
    observador.observe(rolador);
    for (const filho of Array.from(rolador.children)) observador.observe(filho);
    return () => observador.disconnect();
  }, []);

  return <div ref={peca} aria-hidden="true" data-reserva-fixa="" style={{ height: ligada ? "var(--robo-flutuante-reserva)" : "0" }} />;
}
