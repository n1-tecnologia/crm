"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "./cn";
import { numeroNaTela } from "./numero";

/**
 * O ESQUELETO DE UMA TELA, no molde do CRM-COMPLETO (e do ClickUp).
 *
 *   <div className="flex h-full flex-col">
 *     <CabecalhoDeTela … />      44px · título, contagem, ações — fica parado
 *     <BarraDeFiltros>…</>       40px · busca, chips, seletores — opcional
 *     <CorpoDeTela>…</>          o ÚNICO bloco que rola
 *   </div>
 *
 * Sem parágrafo explicativo no cabeçalho: a tela se explica pelo conteúdo, e
 * duas linhas de texto em cada uma das 61 telas comem a dobra sem informar
 * nada a quem já usa o produto.
 */

export function CabecalhoDeTela({
  antes,
  titulo,
  contagem,
  selo,
  abas,
  acoes,
  className,
}: {
  /** O que vem antes do título: um ícone de tela, uma trilha curta. */
  readonly antes?: ReactNode;
  readonly titulo: string;
  /** O número que interessa: contatos, faturas, tarefas. Discreto, ao lado. */
  readonly contagem?: string | number;
  /**
   * O selo de ciclo de vida (arquivado, na lixeira), colado ao título. Fica AO LADO do `<h1>`, não dentro
   * dele (Terceira passada · P3-2, U-063): dentro, o nome do título era "Assistente padrão v1 Assistente
   * padrão" e o leitor de tela lia o estado como parte do nome.
   */
  readonly selo?: ReactNode;
  readonly abas?: ReactNode;
  readonly acoes?: ReactNode;
  readonly className?: string;
}) {
  return (
    <header
      className={cn("cabecalho-de-tela flex shrink-0 items-center gap-3 px-4", className)}
      style={{
        minHeight: "var(--cabecalho-tela-h)",
        borderBottom: "1px solid var(--linha)",
      }}
    >
      {antes}

      {/* O `<h1>` só com o título; o selo é irmão dele no mesmo grupo, que leva a letra de antes (o selo herda como herdava).
          O grupo é um `div`: o `span` só aceita conteúdo de frase, e o `h1` dentro dele era HTML fora da norma.
          O título completo vai em `title` (19-05, o `span` dentro do `<h1>` que a página do Documento confere): o nome
          comprido de um Documento é cortado com reticências. */}
      <div className="app-md flex min-w-0 shrink items-center gap-2" style={{ color: "var(--texto)", fontWeight: 600 }}>
        <h1 className="min-w-0 truncate">
          <span title={titulo}>{titulo}</span>
        </h1>
        {selo}
      </div>

      {/* Fechamento · Frente D5 (U-064): um número vai em pt-BR ("33.835 registros" chega pronto; 33835 vira "33.835"). */}
      {contagem !== undefined && contagem !== "" ? (
        <span className="app-meta app-numero shrink-0">{numeroNaTela(contagem)}</span>
      ) : null}

      {abas}

      <span className="flex-1" />

      {acoes ? <div className="acoes-de-tela flex shrink-0 items-center gap-1">{acoes}</div> : null}
    </header>
  );
}

/** Barra secundária: filtros, chips, seletores. 40px, abaixo do cabeçalho. */
export function BarraDeFiltros({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return (
    <div
      className={cn("barra-de-filtros flex shrink-0 flex-wrap items-center gap-2 px-4", className)}
      style={{
        minHeight: "var(--barra-filtros-h)",
        borderBottom: "1px solid var(--linha-sutil)",
      }}
    >
      {children}
    </div>
  );
}

/** O corpo de uma tela: rolagem própria e respiro padrão. */
export function CorpoDeTela({
  children,
  className,
  semRespiro = false,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  /** Lista que encosta nas bordas: cabeçalho e barra já dão o respiro. */
  readonly semRespiro?: boolean;
}) {
  return <div className={cn("corpo-de-tela", semRespiro && "sem-respiro", className)}>{children}</div>;
}

/** O polegar desenhado da faixa: o começo e o tamanho são a fração do conteúdo do corpo que está à vista. */
function desenharPolegar(corpo: HTMLElement | null, polegar: HTMLElement | null) {
  if (!corpo || !polegar || corpo.scrollWidth <= 0) return;
  polegar.style.marginLeft = `${(corpo.scrollLeft / corpo.scrollWidth) * 100}%`;
  polegar.style.width = `${(corpo.clientWidth / corpo.scrollWidth) * 100}%`;
}

/**
 * UM BLOCO QUE ROLA DE LADO COM A BARRA EM CIMA.
 *
 * Um Quadro é mais alto que a tela: a barra de rolagem nativa, no pé do bloco,
 * fica abaixo da dobra e ninguém a encontra. Aqui há uma faixa fina ACIMA do
 * conteúdo (um rolo vazio da mesma largura), sincronizada nos dois sentidos com
 * o corpo, que rola por roda, arraste e teclado.
 *
 * Segunda passada (G2): a faixa de cima é só do ponteiro (`aria-hidden` e fora
 * do Tab: ela parava o Tab numa faixa vazia de 12 px sem nome, U-049), e o
 * corpo mostra também a SUA barra, fina, no pé (U-034): com o quadro curto, as
 * colunas da direita não ficam sem sinal. A primeira medida é no efeito de
 * layout: a faixa que aparecia depois da pintura empurrava o quadro (U-068).
 *
 * Terceira passada · P3-2 (U-034, só o indicador): a faixa tem um indicador
 * DESENHADO aqui, o trilho com o polegar (`.rolagem-no-topo-indicador`), à
 * vista sempre que o conteúdo transborda, sem depender da barra do navegador:
 * ela falta onde o navegador não a desenha (o Chrome com `--hide-scrollbars`, que
 * o Playwright passa em headless: foi o 0 que a r2 mediu) e só aparece com o
 * ponteiro em cima onde é de sobreposição (a do macOS, a do Firefox no Windows
 * 11). O indicador vem ANTES da faixa que rola, sem posição e sem receber o
 * ponteiro, e ela sobe por cima dele pela margem negativa do indicador: onde o
 * navegador desenha a barra, é ela que se vê e se arrasta, do mesmo tamanho e
 * com as mesmas cores; onde não desenha, o indicador mostra onde se está. O
 * polegar segue o corpo e é escrito direto no nó, sem desenhar o React de novo
 * a cada rolagem.
 */
export function RolagemNoTopo({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  const topo = useRef<HTMLDivElement>(null);
  const corpo = useRef<HTMLDivElement>(null);
  const polegar = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const [transborda, setTransborda] = useState(false);

  useLayoutEffect(() => {
    const el = corpo.current;
    if (!el) return;
    const medir = () => {
      setLargura(el.scrollWidth);
      setTransborda(el.scrollWidth > el.clientWidth + 1);
      desenharPolegar(el, polegar.current);
    };
    medir();
    if (typeof ResizeObserver !== "function") return;
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    for (const filho of Array.from(el.children)) observador.observe(filho);
    return () => observador.disconnect();
  }, [children]);

  // Cada lado copia o deslocamento do outro; a guarda evita o eco. O polegar desenhado segue o corpo.
  const seguir = (de: HTMLDivElement | null, para: HTMLDivElement | null) => {
    if (de && para && Math.abs(para.scrollLeft - de.scrollLeft) > 0.5) para.scrollLeft = de.scrollLeft;
    desenharPolegar(corpo.current, polegar.current);
  };

  return (
    <div className={cn("rolagem-no-topo", className)}>
      {/* O trilho e o polegar desenhados, por baixo da faixa que rola (U-034). */}
      <div className="rolagem-no-topo-indicador" hidden={!transborda} aria-hidden="true">
        <div ref={polegar} className="rolagem-no-topo-polegar" />
      </div>
      <div
        ref={topo}
        className="rolagem-no-topo-barra"
        hidden={!transborda}
        onScroll={() => seguir(topo.current, corpo.current)}
        aria-hidden="true"
        // Um rolo é focável pelo teclado no Chrome; este é só do ponteiro (o corpo rola pelo teclado).
        tabIndex={-1}
      >
        <div style={{ width: largura, height: 1 }} />
      </div>
      <div ref={corpo} className="rolagem-no-topo-corpo" style={{ scrollbarWidth: "thin" }} onScroll={() => seguir(corpo.current, topo.current)}>
        {children}
      </div>
    </div>
  );
}
