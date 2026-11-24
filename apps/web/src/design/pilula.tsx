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

  return (
    <span
      className={cn("pilula", className)}
      style={{
        color: corFinal,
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
