"use client";

/**
 * A RESERVA FIXA DO ROBÔ no fim de uma tela que não rola (revisão da segunda passada, U-118 e U-161).
 *
 * O robô flutuante (`robo-flutuante.tsx`, aqui na casca) sai da frente de um CONTROLE, não de texto, e só reserva o
 * espaço dele (o `::after` de `[data-reserva-do-robo]`) no que ROLA sem a reserva. Numa tela que cabe inteira, mas cujo
 * último texto encosta no canto (a data de criação no pé dos Atributos da Automação, o último valor da ficha do Canal),
 * ele cobria o texto e nada o tirava de lá. Esta peça põe a reserva no fim do conteúdo SÓ quando o conteúdo, sem
 * reserva nenhuma, cabe no que rola: quando ele já rola sozinho, a reserva é a do robô, e as duas não se somam.
 *
 * Não usa o marcador do robô (`data-reserva-do-robo`), que é dele em tempo de execução: com ele, o `::after` do robô
 * nascia DENTRO desta peça (a reserva dobrava) e a medida do robô a tomava pelo rolador e tirava o atributo dela. O
 * marcador desta é `data-reserva-fixa`, e o valor diz se ela está ligada ("ligada" ou "desligada").
 *
 * A conta usa a altura do conteúdo sem as duas reservas, que não muda quando uma delas liga ou desliga: nada oscila.
 * Sem `ResizeObserver` (o jsdom), a reserva fica ligada, como antes.
 *
 * Fechamento · Frente C: a peça mudou de `features/crm/` para a casca (sai pelo barril `features/shell/ui`), porque a
 * regra é do robô e vale para toda tela. E a FAIXA ESTREITA acabou: o conteúdo que cabe por menos de uma reserva passa a
 * rolar com esta, e o robô somava a dele no fim (as duas reservas, uma embaixo da outra). Agora o robô lê o valor do
 * marcador e não põe a reserva dele num rolador com uma reserva fixa LIGADA (`temReservaFixaLigada`); desligada (o
 * conteúdo rola sozinho), a dele volta a valer. Ele também mede de novo quando o valor muda (o observador de mutação
 * dele acompanha o atributo).
 */

import { useEffect, useRef, useState } from "react";

/** O marcador de tempo de execução do robô no que rola sob ele (quem o põe e o tira é `robo-flutuante.tsx`). */
export const MARCADOR_DO_ROBO = "data-reserva-do-robo";
/** O marcador desta peça. O valor diz se ela está ligada: "ligada" ou "desligada". */
export const MARCADOR_DA_RESERVA_FIXA = "data-reserva-fixa";

/** Há, dentro do rolador, uma reserva fixa LIGADA? Aí o canto já está guardado no fim, e o robô não soma a dele. */
export function temReservaFixaLigada(rolador: Element): boolean {
  return rolador.querySelector(`[${MARCADOR_DA_RESERVA_FIXA}="ligada"]`) !== null;
}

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

  // O atributo é o `MARCADOR_DA_RESERVA_FIXA`, escrito por extenso para o JSX conferir o nome.
  return (
    <div
      ref={peca}
      aria-hidden="true"
      data-reserva-fixa={ligada ? "ligada" : "desligada"}
      style={{ height: ligada ? "var(--robo-flutuante-reserva)" : "0" }}
    />
  );
}
