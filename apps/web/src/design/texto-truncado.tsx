"use client";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "./cn";

/**
 * TEXTO QUE CORTA: reticências numa linha (ou corte em N linhas) com o texto
 * inteiro no `title`, mas SÓ quando corta de fato: um `title` em todo nome que
 * cabe é ruído, e um a menos esconde o texto de quem não consegue ler o resto.
 *
 * Mede no efeito de layout (o primeiro quadro pintado já tem o `title` certo),
 * num ResizeObserver (a coluna que muda de largura) e quando as fontes chegam
 * (a fonte da marca troca as larguras sem mudar a caixa), com o desempate em
 * frações de pixel (`estaCortado`). O texto inteiro está sempre no DOM: o
 * leitor de tela lê tudo; o `title` é para o ponteiro.
 *
 * É sempre um `span`: quem dá o papel é o pai (`<h1><TextoTruncado>…`). Só
 * texto dentro: o corte (`overflow: hidden`) nunca hospeda diálogo (Lei 2).
 */

/**
 * Corta de fato? Em N linhas, a altura. Numa linha, os inteiros primeiro
 * (`scrollWidth > clientWidth`, o atalho barato); no EMPATE, frações: um texto
 * que passa da caixa por menos de um pixel ganha as reticências com os dois
 * inteiros iguais (texto de 169,641 px numa caixa de 169,591 dá 170 e 170,
 * medido no Chrome 158), justamente o nome que perde uma ou duas letras. Sem
 * tolerância: um `title` a mais num texto que cabe por meio pixel é inofensivo;
 * um a menos esconde o texto.
 *
 * Terceira passada · P3-5 (U-006, U-011): em N linhas, a altura sozinha não basta.
 * O Chrome da auditoria tira da rolagem as linhas que o `-webkit-line-clamp`
 * corta: `scrollHeight` sai igual a `clientHeight`, e o título do cartão e o
 * Campo de texto da ficha ficavam com as reticências e sem o `title`. No empate,
 * `passaDoCorteDeLinhas` mede de novo sem o corte.
 */
export function estaCortado(no: HTMLElement, linhas: number): boolean {
  if (linhas > 1) return no.scrollHeight > no.clientHeight || passaDoCorteDeLinhas(no);
  if (no.scrollWidth > no.clientWidth) return true;
  return passaPorUmaFracao(no);
}

/** A propriedade que corta em N linhas (a regra `.texto-truncado[data-linhas]` de `estilos/tipografia.css`). */
const CORTE_DE_LINHAS = "-webkit-line-clamp";

/**
 * A altura do texto SEM o corte passa da caixa com o corte? Guarda a altura da
 * caixa, solta o corte no `style` do nó (`-webkit-line-clamp: none`), lê a
 * altura do conteúdo e devolve o `style` como estava (o valor e a prioridade que
 * ele tinha, ou nada). Uma leitura de layout a mais, só no empate. Sem medida
 * (o jsdom, tudo em 0) ou sem `style` (um nó de mentira), "cabe".
 */
function passaDoCorteDeLinhas(no: HTMLElement): boolean {
  const comCorte = no.clientHeight;
  const estilo = no.style as CSSStyleDeclaration | undefined;
  if (!(comCorte > 0) || typeof estilo?.setProperty !== "function") return false;
  const antes = estilo.getPropertyValue(CORTE_DE_LINHAS);
  const prioridade = estilo.getPropertyPriority(CORTE_DE_LINHAS);
  estilo.setProperty(CORTE_DE_LINHAS, "none");
  const semCorte = no.scrollHeight;
  if (antes) estilo.setProperty(CORTE_DE_LINHAS, antes, prioridade);
  else estilo.removeProperty(CORTE_DE_LINHAS);
  return semCorte > comCorte;
}

/**
 * O texto, medido em frações por um Range, passa da caixa de conteúdo (o
 * retângulo do nó menos o respiro e a borda)? Sem medida nenhuma (o jsdom, tudo
 * em 0, sem `getBoundingClientRect` no Range), não.
 */
function passaPorUmaFracao(no: HTMLElement): boolean {
  if (typeof no.getBoundingClientRect !== "function" || typeof document.createRange !== "function") return false;
  const faixa = document.createRange();
  if (typeof faixa.getBoundingClientRect !== "function") return false;
  faixa.selectNodeContents(no);
  const texto = faixa.getBoundingClientRect().width;
  const caixa = no.getBoundingClientRect().width;
  if (!(texto > 0 && caixa > 0)) return false;
  const estilo = getComputedStyle(no);
  const px = (valor: string): number => Number.parseFloat(valor) || 0;
  const conteudo = caixa - px(estilo.paddingLeft) - px(estilo.paddingRight) - px(estilo.borderLeftWidth) - px(estilo.borderRightWidth);
  return texto > conteudo;
}

export function TextoTruncado({
  children,
  linhas = 1,
  titulo,
  className,
  style,
  id,
}: {
  /** O texto inteiro. Só texto: o corte (overflow hidden) nunca hospeda diálogo (Lei 2). */
  readonly children: string;
  /** 1 (padrão): reticências numa linha. 2 ou mais: corta em N linhas. */
  readonly linhas?: number;
  /** O title quando difere do texto (o nome + o detalhe, por exemplo). */
  readonly titulo?: string;
  readonly className?: string;
  readonly style?: CSSProperties;
  readonly id?: string;
}): ReactNode {
  const el = useRef<HTMLSpanElement>(null);
  // Falso no servidor e no primeiro render: o HTML não tem `title`, e nada diverge na hidratação.
  const [cortado, setCortado] = useState(false);

  useLayoutEffect(() => {
    const no = el.current;
    if (!no) return;
    setCortado(estaCortado(no, linhas));
    let vivo = true;
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => setCortado(estaCortado(no, linhas))) : null;
    ro?.observe(no);
    // O jsdom não tem `document.fonts`.
    void document.fonts?.ready.then(() => {
      if (vivo) setCortado(estaCortado(no, linhas));
    });
    return () => {
      vivo = false;
      ro?.disconnect();
    };
  }, [children, linhas]);

  return (
    <span
      ref={el}
      id={id}
      className={cn("texto-truncado", className)}
      data-linhas={linhas > 1 ? linhas : undefined}
      style={linhas > 1 ? ({ ...style, "--linhas": linhas } as CSSProperties) : style}
      title={cortado ? (titulo ?? children) : undefined}
    >
      {children}
    </span>
  );
}
