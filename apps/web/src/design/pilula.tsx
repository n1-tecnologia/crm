"use client";

import { cn } from "./cn";

/**
 * PÍLULA — chip de situação, prioridade, canal ou etiqueta.
 * A cor NUNCA é passada como hex pelo chamador — só o nome do token, ou a cor
 * que veio do DADO (a cor de um Status é escolha do usuário, não estilo).
 *
 * Mora num arquivo só dela (e `basicos.tsx` a reexporta) para o grafo de
 * `design/` não ter ciclo: `components.tsx` a usa, e `basicos.tsx` usa
 * `components.tsx` (o "Mais" das Abas é um `ActionMenu`).
 */
export type TomPilula = "neutro" | "acento" | "sucesso" | "info" | "aviso" | "erro";

const TOM: Record<TomPilula, { readonly cor: string; readonly fundo: string }> = {
  neutro: { cor: "var(--texto-3)", fundo: "var(--neutro-lavado)" },
  acento: { cor: "var(--acento)", fundo: "var(--acento-lavado)" },
  sucesso: { cor: "var(--sucesso)", fundo: "var(--sucesso-lavado)" },
  info: { cor: "var(--info)", fundo: "var(--info-lavado)" },
  aviso: { cor: "var(--aviso)", fundo: "var(--aviso-lavado)" },
  erro: { cor: "var(--erro)", fundo: "var(--erro-lavado)" },
};

/**
 * Uma cor que veio do DADO (o hex que o usuário escolheu para a Tag ou o Status), e não um token do sistema
 * (`var(--…)`, já auditado contra o fundo lavado).
 */
export function ehCorDeDado(cor: string | undefined): cor is string {
  return cor !== undefined && !cor.trimStart().startsWith("var(");
}

export function Pilula({
  tom = "neutro",
  cor,
  comPonto = false,
  contorno = false,
  className,
  children,
  ...resto
}: React.HTMLAttributes<HTMLSpanElement> & {
  readonly tom?: TomPilula;
  /** Sobrescreve o tom com uma cor de dado (a cor do Status) ou um token. */
  readonly cor?: string;
  readonly comPonto?: boolean;
  readonly contorno?: boolean;
}) {
  const paleta = TOM[tom];
  const corFinal = cor ?? paleta.cor;
  /*
    Segunda passada · G5 (U-215): com a cor de DADO, a tinta do texto não é mais a própria cor (uma Tag escura
    ficava abaixo de 4,5:1 sobre o fundo lavado dela). A cor vai como `--pilula-cor` e a regra
    `.pilula[data-tinta-do-dado]` (no fim de tokens.css, o único arquivo onde mora função de cor) clareia só a
    cor escura até a luminosidade que dá 4,5:1, com o matiz dela. O fundo lavado e o ponto continuam na cor do dado.
  */
  const deDado = ehCorDeDado(cor);
  const tinta = deDado ? ({ "--pilula-cor": cor } as React.CSSProperties) : { color: corFinal };

  return (
    <span
      className={cn("pilula", className)}
      data-tinta-do-dado={deDado || undefined}
      style={{
        ...tinta,
        background: contorno ? "transparent" : cor ? `color-mix(in srgb, ${cor} 14%, transparent)` : paleta.fundo,
        borderColor: contorno ? corFinal : undefined,
      }}
      {...resto}
    >
      {comPonto ? <span className="pilula-ponto" style={{ background: corFinal }} aria-hidden /> : null}
      {children}
    </span>
  );
}
