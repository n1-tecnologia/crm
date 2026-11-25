"use client";

/**
 * TEXTO LONGO QUE RECOLHE (U-203): um parágrafo com as quebras de linha
 * respeitadas (`white-space: pre-line`, as listas continuam listas) e cortado
 * em três linhas, com "Ver tudo" e "Ver menos".
 *
 * O botão aparece só quando o corte corta DE FATO: mede como o `TextoTruncado`
 * (a altura que o texto pede contra a que as três linhas dão, no efeito de
 * layout, no ResizeObserver e quando as fontes chegam), nunca pela contagem de
 * caracteres, que numa coluna larga punha "Ver tudo" num texto inteiro à vista.
 * O botão é o `Button variant="link"` do sistema: diz o estado
 * (`aria-expanded`), aponta o parágrafo (`aria-controls`) e, com `contexto`,
 * de qual texto é ("Ver tudo do conteúdo de Onboarding", o contexto só para o
 * leitor de tela, como o "Mostrar mais 50 em Pagas" da tabela): um cartão de
 * Template tem dois, e a tela tem vários cartões.
 *
 * O corte é do próprio texto (`line-clamp`), nunca de um invólucro com
 * `overflow` em volta de peça ou diálogo (Lei 2): só texto dentro.
 */

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Button, cn } from "@/features/shell/ui";

export function TextoRecolhivel({
  texto,
  contexto,
  className,
}: {
  readonly texto: string;
  /** De qual texto é o botão, para o nome dele: "do conteúdo de Onboarding". */
  readonly contexto?: string;
  readonly className?: string;
}) {
  const id = useId();
  const paragrafo = useRef<HTMLParagraphElement>(null);
  const [aberto, setAberto] = useState(false);
  // Falso no servidor e no primeiro render: o HTML não tem o botão, e nada diverge na hidratação.
  const [corta, setCorta] = useState(false);

  useLayoutEffect(() => {
    const no = paragrafo.current;
    // Aberto, o texto não tem corte para medir: vale a medida de quando estava recolhido.
    if (!no || aberto) return;
    const medir = () => setCorta(no.scrollHeight > no.clientHeight);
    medir();
    let vivo = true;
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    ro?.observe(no);
    // O jsdom não tem `document.fonts`.
    void document.fonts?.ready.then(() => {
      if (vivo) medir();
    });
    return () => {
      vivo = false;
      ro?.disconnect();
    };
  }, [texto, aberto]);

  const acao = aberto ? "Ver menos" : "Ver tudo";
  return (
    <div className={className}>
      <p id={id} ref={paragrafo} className={cn("whitespace-pre-line", !aberto && "line-clamp-3")} style={{ color: "var(--texto-3)" }}>
        {texto}
      </p>
      {corta ? (
        <Button variant="link" size="sm" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto((atual) => !atual)}>
          {/* O espaço fica no texto, fora do sr-only: o nome acessível é "Ver tudo do conteúdo de Onboarding". */}
          {contexto ? `${acao} ` : acao}
          {contexto ? <span className="sr-only">{contexto}</span> : null}
        </Button>
      ) : null}
    </div>
  );
}
