"use client";

/**
 * A TRILHA DO CABEÇALHO (Terceira passada · P3-2): o caminho miúdo antes do
 * título de uma tela ("Caixa de Entrada › Configurações › Conectar Canal"), o
 * `path` do `PageHeader`.
 *
 * r2-crm-1-02: era um `span` com `max-w-64` (256 px), `truncate` e sem `title`.
 * A trilha dos formulários de conexão tem três níveis e passava dos 256 px (266
 * a 1366), com mais de 600 px livres à direita: o pedaço cortado era justamente o
 * link de volta, e nada dizia o resto. Agora o teto é o token `--trilha-max-w`
 * (24rem) e, quando a trilha corta de fato, o `title` traz o texto inteiro. A
 * medida é a do `TextoTruncado` (`estaCortado`, com o desempate em frações), no
 * efeito de layout, num `ResizeObserver` (a largura que muda, inclusive o degrau
 * `md` que a mostra) e quando as fontes chegam. O `TextoTruncado` não serve aqui
 * porque só aceita texto, e a trilha tem links; por isso o conteúdo que muda sem
 * mudar a largura (a trilha já no teto) é ouvido por um `MutationObserver`.
 *
 * U-180 (2): os links da trilha tinham a altura da letra do `app-meta` (16 px
 * medidos a 1920). Com a classe `trilha-do-cabecalho`, a linha da trilha é a do
 * alvo (`--alvo-minimo`, 24 px) e cada link é um `inline-block` com a linha do
 * `app-meta` e o respiro que a completa até o alvo: 24 px em todo degrau, sem
 * mudar o cabeçalho de 44 px (um respiro num link inline não bastava, porque a
 * caixa de um inline tem a altura da letra, não a da linha). O link que não cabe
 * some inteiro na reticência, e o `title` traz o texto inteiro
 * (estilos/componentes.css, bloco "Terceira passada · P3-2").
 *
 * Abaixo de `md` ela continua escondida. O corte (`overflow: hidden`) nunca
 * hospeda diálogo (Lei 2): só texto e links.
 */

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { estaCortado } from "@/design/texto-truncado";

/** O texto da trilha como se lê: os nomes e os separadores, sem as quebras do JSX. */
function textoDaTrilha(no: HTMLElement): string {
  return (no.textContent ?? "").replace(/\s+/g, " ").trim();
}

export function TrilhaDoCabecalho({ children }: { readonly children: ReactNode }) {
  const trilha = useRef<HTMLSpanElement>(null);
  // Nulo no servidor e no primeiro desenho: o HTML não tem `title`, e nada diverge na hidratação.
  const [inteira, setInteira] = useState<string | null>(null);

  useLayoutEffect(() => {
    const no = trilha.current;
    if (!no) return undefined;
    const medir = () => {
      const texto = estaCortado(no, 1) ? textoDaTrilha(no) : null;
      setInteira((antes) => (antes === texto ? antes : texto));
    };
    medir();
    let viva = true;
    const tamanho = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;
    tamanho?.observe(no);
    const conteudo = typeof MutationObserver === "function" ? new MutationObserver(medir) : null;
    conteudo?.observe(no, { childList: true, subtree: true, characterData: true });
    // O jsdom não tem `document.fonts`.
    void document.fonts?.ready.then(() => {
      if (viva) medir();
    });
    return () => {
      viva = false;
      tamanho?.disconnect();
      conteudo?.disconnect();
    };
  }, []);

  return (
    <span
      ref={trilha}
      className="trilha-do-cabecalho app-meta hidden truncate md:block"
      style={{ color: "var(--texto-4)" }}
      title={inteira ?? undefined}
    >
      {children}
    </span>
  );
}
