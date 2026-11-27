"use client";

/**
 * A alça da borda direita do painel do assunto (quick 261127-kc0, relato de 23/11,
 * Bug 3): arrastá-la alarga e estreita a barra entre 192 e 480 px.
 *
 * Quem guarda a largura é `largura-do-painel.ts` (o token `--painel-nav-w` no
 * `style` do `<html>`); aqui nada da largura é estado do React. `aria-valuenow`
 * é escrito direto no elemento, fora do render (o mesmo jeito da luz do trilho em
 * `app-shell.tsx`), então arrastar não re-renderiza a casca nem a própria alça:
 * só o `useState` de `arrastando` muda, no início e no fim do gesto.
 */

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as PointerEventDoReact } from "react";
import {
  LARGURA_DO_PAINEL_SEM_MEDIDA,
  LARGURA_MAXIMA_DO_PAINEL,
  LARGURA_MINIMA_DO_PAINEL,
  PASSO_DA_LARGURA_DO_PAINEL,
  aplicarLarguraDoPainel,
  definirLarguraDoPainel,
  lerLarguraDoPainel,
} from "./largura-do-painel";

interface Gesto {
  readonly pointerId: number;
  readonly x: number;
  readonly inicial: number;
  moveu: boolean;
}

export function AlcaDoPainel({ controla }: { readonly controla: string }) {
  const alca = useRef<HTMLDivElement>(null);
  const gesto = useRef<Gesto | null>(null);
  const [arrastando, setArrastando] = useState(false);

  /** A largura de agora: a guardada, ou a que o painel tem na tela (0 sem layout cai na sem medida). */
  function larguraAtual(): number {
    const guardada = lerLarguraDoPainel();
    if (guardada !== null) return guardada;
    const medida = Math.round(alca.current?.parentElement?.getBoundingClientRect().width ?? 0);
    return medida > 0 ? medida : LARGURA_DO_PAINEL_SEM_MEDIDA;
  }

  function mostrar(valor: number) {
    alca.current?.setAttribute("aria-valuenow", String(valor));
  }

  // Também reaplica a escolha: o Strict Mode do desenvolvimento remonta e devolve ao `<html>`
  // só os atributos do JSX (guia `preventing-flash-before-hydration`, do Next desta versão).
  useLayoutEffect(() => {
    aplicarLarguraDoPainel(lerLarguraDoPainel());
    mostrar(larguraAtual());
  }, []);

  function aoApertar(evento: PointerEventDoReact<HTMLDivElement>) {
    if (evento.button !== 0) return;
    evento.preventDefault();
    const el = evento.currentTarget;
    el.focus();
    try {
      if (typeof el.setPointerCapture === "function") el.setPointerCapture(evento.pointerId);
    } catch {
      // Sem captura o gesto segue pelos eventos da própria alça.
    }
    gesto.current = { pointerId: evento.pointerId, x: evento.clientX, inicial: larguraAtual(), moveu: false };
    setArrastando(true);
  }

  function aoMover(evento: PointerEventDoReact<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.pointerId !== evento.pointerId) return;
    g.moveu = true;
    const aplicada = definirLarguraDoPainel(g.inicial + evento.clientX - g.x, { gravar: false });
    if (aplicada !== null) mostrar(aplicada);
  }

  function aoSoltar(evento: PointerEventDoReact<HTMLDivElement>) {
    const g = gesto.current;
    if (!g || g.pointerId !== evento.pointerId) return;
    gesto.current = null;
    if (g.moveu) definirLarguraDoPainel(lerLarguraDoPainel(), { gravar: true });
    try {
      if (typeof evento.currentTarget.releasePointerCapture === "function") evento.currentTarget.releasePointerCapture(evento.pointerId);
    } catch {
      // A captura pode já ter sido solta pelo navegador.
    }
    setArrastando(false);
  }

  function aoTeclar(evento: KeyboardEvent<HTMLDivElement>) {
    let alvo: number;
    if (evento.key === "ArrowRight") alvo = larguraAtual() + PASSO_DA_LARGURA_DO_PAINEL;
    else if (evento.key === "ArrowLeft") alvo = larguraAtual() - PASSO_DA_LARGURA_DO_PAINEL;
    else if (evento.key === "Home") alvo = LARGURA_MINIMA_DO_PAINEL;
    else if (evento.key === "End") alvo = LARGURA_MAXIMA_DO_PAINEL;
    else return;
    evento.preventDefault();
    const aplicada = definirLarguraDoPainel(alvo, { gravar: true });
    if (aplicada !== null) mostrar(aplicada);
  }

  /** O padrão do token é responsivo (14.5rem a 19rem): voltar a ele é tirar a propriedade, não gravar 232. */
  function aoDarDuploClique() {
    definirLarguraDoPainel(null, { gravar: true });
    mostrar(larguraAtual());
  }

  return (
    <div
      ref={alca}
      role="separator"
      aria-orientation="vertical"
      aria-label="Largura do menu"
      aria-controls={controla}
      aria-valuemin={LARGURA_MINIMA_DO_PAINEL}
      aria-valuemax={LARGURA_MAXIMA_DO_PAINEL}
      tabIndex={0}
      title="Arraste ou use as setas para mudar a largura do menu. Duplo clique volta à largura padrão."
      data-arrastando={arrastando ? "" : undefined}
      onPointerDown={aoApertar}
      onPointerMove={aoMover}
      onPointerUp={aoSoltar}
      onPointerCancel={aoSoltar}
      onKeyDown={aoTeclar}
      onDoubleClick={aoDarDuploClique}
      className="group/alca absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none select-none"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 right-0 w-0.5 bg-transparent transition-colors group-hover/alca:bg-[var(--linha-acento-forte)] group-focus-visible/alca:bg-[var(--linha-acento-forte)] group-data-[arrastando]/alca:bg-[var(--linha-acento-forte)]"
      />
    </div>
  );
}
