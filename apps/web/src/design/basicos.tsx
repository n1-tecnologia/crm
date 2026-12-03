"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";
import { ActionMenu } from "./components";
import { Dica } from "./dica";
import { Icone } from "./icone";
import { numeroNaTela } from "./numero";
import { abasQueCabem } from "./transbordo-de-abas";

/**
 * Os componentes pequenos que não pedem arquivo próprio:
 * Painel · Esqueleto · Trilha · Divisor · RotuloDeSecao · Pilula · Abas.
 *
 * O estilo mora em `estilos/`; aqui só se compõem as classes.
 */

// ─── Painel ──────────────────────────────────────────────────────────────────

export function Painel({
  solido = false,
  className,
  children,
  ...resto
}: React.HTMLAttributes<HTMLDivElement> & { readonly solido?: boolean }) {
  return (
    <div className={cn(solido ? "painel-solido" : "painel", className)} {...resto}>
      {children}
    </div>
  );
}

export function CabecalhoDePainel({
  titulo,
  contagem,
  acao,
  className,
}: {
  readonly titulo: string;
  readonly contagem?: number | string;
  readonly acao?: ReactNode;
  readonly className?: string;
}) {
  return (
    <div
      className={cn("flex items-center justify-between gap-3 px-4 py-3", className)}
      style={{ borderBottom: "1px solid var(--linha)" }}
    >
      <h2 className="app-md flex items-center gap-2" style={{ color: "var(--texto)" }}>
        {titulo}
        {/* Fechamento · Frente D5 (U-064): o número em pt-BR ("33.835"); um texto pronto passa igual. */}
        {contagem !== undefined ? <span className="app-meta app-numero">{numeroNaTela(contagem)}</span> : null}
      </h2>
      {acao}
    </div>
  );
}

// ─── Esqueleto ───────────────────────────────────────────────────────────────

/**
 * O que aparece enquanto o armazém não hidratou. A forma é a do conteúdo real;
 * o estilo é `.esqueleto` (componentes.css). `indice` escalona a onda de pulso.
 */
export function Esqueleto({
  largura = "100%",
  altura = "1rem",
  redondo = false,
  indice = 0,
  className,
}: {
  readonly largura?: string | number;
  readonly altura?: string | number;
  readonly redondo?: boolean;
  readonly indice?: number;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("esqueleto", className)}
      data-redondo={redondo ? "" : undefined}
      style={{ width: largura, height: altura, "--i": Math.min(indice, 24) } as CSSProperties}
    />
  );
}

export function EsqueletoDeLinhas({
  quantidade = 5,
  altura = "var(--linha-altura)",
  className,
}: {
  readonly quantidade?: number;
  readonly altura?: string;
  readonly className?: string;
}) {
  return (
    <div className={cn("pilha-solta", className)}>
      {Array.from({ length: quantidade }, (_, i) => (
        <Esqueleto key={i} altura={altura} indice={i} />
      ))}
    </div>
  );
}

// ─── Trilha ──────────────────────────────────────────────────────────────────

export function Trilha({
  itens,
  className,
}: {
  readonly itens: ReadonlyArray<{ readonly rotulo: string; readonly href?: string; readonly icone?: ReactNode }>;
  readonly className?: string;
}) {
  return (
    <nav
      aria-label="Trilha de navegação"
      className={cn("app-sm flex min-w-0 items-center gap-1.5", className)}
      style={{ color: "var(--texto-3)" }}
    >
      {itens.map((item, i) => (
        <span key={item.rotulo + i} className="flex min-w-0 items-center gap-1.5">
          {i > 0 ? (
            <span aria-hidden style={{ color: "var(--texto-4)" }}>
              /
            </span>
          ) : null}
          {item.icone}
          {item.href ? (
            <a href={item.href} className="max-w-40 truncate transition-colors hover:text-[var(--texto)]">
              {item.rotulo}
            </a>
          ) : (
            <span className="max-w-40 truncate">{item.rotulo}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

// ─── Miudezas ────────────────────────────────────────────────────────────────

export function Divisor({ vertical = false, className }: { readonly vertical?: boolean; readonly className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(vertical ? "h-4 w-px" : "h-px w-full", className)}
      style={{ background: "var(--linha)" }}
    />
  );
}

export function RotuloDeSecao({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <p className={cn("ed-secao", className)}>{children}</p>;
}

/**
 * RÉGUA DE SEÇÃO — o rótulo de um grupo numa lista longa: caixa-alta, a
 * contagem e um hairline que corre até o fim. Seção aqui é régua, não caixa: com
 * uma ou duas peças por grupo, o cartão vira quase só moldura.
 */
export function ReguaDeSecao({
  rotulo,
  contagem,
  cor,
  acao,
  className,
}: {
  readonly rotulo: string;
  readonly contagem?: number;
  readonly cor?: string;
  readonly acao?: ReactNode;
  readonly className?: string;
}) {
  return (
    <div className={cn("regua-de-secao flex items-center gap-3 pb-2 pt-5 first:pt-0", className)}>
      <span className="app-coluna" style={cor ? { color: cor } : undefined}>
        {rotulo}
      </span>
      {contagem !== undefined ? <span className="app-meta app-numero">{numeroNaTela(contagem)}</span> : null}
      <span className="h-px flex-1" style={{ background: "var(--linha-sutil)" }} />
      {acao}
    </div>
  );
}

// ─── Pílula ──────────────────────────────────────────────────────────────────

// Mora em `pilula.tsx` (o grafo de `design/` sem ciclo); continua saindo daqui.
export { Pilula, type TomPilula } from "./pilula";

// ─── Abas ────────────────────────────────────────────────────────────────────

export type Aba = {
  readonly chave: string;
  readonly rotulo: string;
  readonly icone?: LucideIcon;
  /** Um ícone que não é do Lucide (a marca de um Canal), já na medida do token. Com `icone`, vale o `icone`. */
  readonly marca?: ReactNode;
  readonly contador?: number;
  /** §10: a aba existe mas não abre agora; o motivo vai numa Dica e no aria-describedby. */
  readonly desligadoPor?: string;
};

/**
 * A aba usa o sublinhado do sistema: régua de 1px em `--acento` que cresce da
 * esquerda em 300ms. O estado NÃO mora aqui — quem chama passa `ativa`, porque
 * em quase toda tela a aba ativa vai para a URL.
 *
 * Teclado (A13, padrão WAI-ARIA de abas com ativação automática): só a aba
 * ativa entra na ordem de Tab (`tabIndex` móvel); setas esquerda e direita
 * andam em círculo, Home e End vão às pontas, e a tecla troca a aba e leva o
 * foco junto. Com `idBase`, cada aba ganha `id = {idBase}-aba-{chave}` e
 * `aria-controls = {idBase}-painel-{chave}`: o painel que a tela desenha usa o
 * mesmo par (`idDoPainel`/`idDaAba`) para devolver `aria-labelledby`.
 *
 * Opcionais (WP1; sem eles, o DOM e o comportamento são os de sempre):
 *   `transbordo`: as que não cabem vão para "Mais" (a ativa fica sempre à
 *     vista; a conta é `abasQueCabem`, em `transbordo-de-abas.ts`). Sem ele, a
 *     fileira rola de lado como sempre.
 *   `densidade="compacta"`: menos altura e respiro (o fio da conversa).
 *   `ativacao="manual"`: as setas só movem o foco; Enter ou Espaço troca. Para
 *     aba cuja troca muda de contexto (a Conversa de outro Canal).
 *   `Aba.desligadoPor`: a aba fica, focável e na navegação das setas, mas não
 *     abre; o motivo é a Dica e a descrição (não o nome).
 *   `setasPulamDesligadas` (Fechamento · Frente C, U-004): as setas, Home e End
 *     pulam a aba desligada, e o `tabIndex` móvel nunca cai numa (sem a ativa na
 *     fileira, vai à primeira ligada). Para a fileira em que a desligada só
 *     informa (a aba do Canal que o Contato não alcança mais, no fio da
 *     Conversa): o motivo continua na Dica dela, no ponteiro, e na descrição,
 *     para o leitor de tela. A ativa desligada continua com o Tab (é a aba da vez).
 */
export const idDaAba = (idBase: string, chave: string): string => `${idBase}-aba-${chave}`;
export const idDoPainel = (idBase: string, chave: string): string => `${idBase}-painel-${chave}`;

/** O corte do transbordo: quais abas foram para o "Mais", e para qual conjunto de abas isso foi medido. */
interface CorteDasAbas {
  readonly assinatura: string;
  readonly escondidas: ReadonlySet<string>;
}

const NENHUMA: ReadonlySet<string> = new Set<string>();

const mesmoConjunto = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean => a.size === b.size && [...a].every((chave) => b.has(chave));

/**
 * As chaves que vão para o "Mais", das larguras guardadas: a mesma conta na
 * medida (o efeito de layout) e no recorte por redimensionamento (o
 * ResizeObserver), para o caminho testado cobrir os dois.
 */
function cortarAbas(lista: ReadonlyArray<Aba>, larguras: ReadonlyMap<string, number>, larguraDoMais: number, disponivel: number, ativa: string): ReadonlySet<string> {
  const { escondidas } = abasQueCabem({
    larguras: lista.map((a) => larguras.get(a.chave) ?? 0),
    larguraDoMais,
    disponivel,
    indiceAtiva: lista.findIndex((a) => a.chave === ativa),
  });
  return new Set(escondidas.flatMap((i) => (lista[i] ? [lista[i].chave] : [])));
}

/** O corte novo, ou o MESMO objeto quando nada mudou (o efeito de layout não entra em laço). */
const corteNovo = (atual: CorteDasAbas | null, assinatura: string, escondidas: ReadonlySet<string>): CorteDasAbas =>
  atual && atual.assinatura === assinatura && mesmoConjunto(atual.escondidas, escondidas) ? atual : { assinatura, escondidas };

export function Abas({
  abas,
  ativa,
  aoTrocar,
  className,
  acao,
  rotulo = "Abas",
  idBase,
  transbordo = false,
  densidade = "normal",
  ativacao = "automatica",
  setasPulamDesligadas = false,
}: {
  readonly abas: ReadonlyArray<Aba>;
  readonly ativa: string;
  readonly aoTrocar: (chave: string) => void;
  readonly className?: string;
  readonly acao?: ReactNode;
  readonly rotulo?: string;
  readonly idBase?: string;
  /** As que não cabem vão para "Mais" (a ativa fica sempre à vista). Padrão false: a fileira rola de lado como hoje. */
  readonly transbordo?: boolean;
  /** "compacta": menos altura e respiro (o fio da conversa). */
  readonly densidade?: "normal" | "compacta";
  /** "manual": as setas só movem o foco; Enter ou Espaço troca. Para aba cuja troca muda de contexto (a Conversa de outro Canal). */
  readonly ativacao?: "automatica" | "manual";
  /** As setas, Home e End pulam a aba desligada, e o Tab nunca para numa (fora a ativa). Padrão false: a desligada é navegável. */
  readonly setasPulamDesligadas?: boolean;
}) {
  const botoes = useRef(new Map<string, HTMLButtonElement>());
  const faixa = useRef<HTMLDivElement>(null);
  const mais = useRef<HTMLSpanElement>(null);
  const larguras = useRef(new Map<string, number>());
  const larguraDoMais = useRef(0);
  const abasVivas = useRef(abas);
  // Escolher no "Mais" leva o foco à aba quando ela aparece (o `ActionMenu` o devolve ao "Mais" antes).
  const focarAtiva = useRef(false);
  const compacta = densidade === "compacta";

  // O corte vale para UM conjunto de abas: mudou rótulo, contador, ícone ou a densidade, mede de novo.
  const assinatura = JSON.stringify([
    densidade,
    abas.map((a) => [a.chave, a.rotulo, a.contador ?? null, Boolean(a.icone), Boolean(a.marca), Boolean(a.desligadoPor)]),
  ]);
  const [corte, setCorte] = useState<CorteDasAbas | null>(null);
  // Medindo, todas as abas aparecem (a passada de medida nunca é pintada).
  const medindo = transbordo && corte?.assinatura !== assinatura;
  // As do "Mais" são as do último corte, TAMBÉM durante a medida: um contador
  // que muda com o "Mais" aberto não esvazia o menu, e o item focado fica (o
  // foco não cai no <body>). Só o `hidden` das abas solta tudo para medir.
  const doMais = transbordo && corte ? corte.escondidas : NENHUMA;
  const escondidas = medindo ? NENHUMA : doMais;
  const visiveis = abas.filter((a) => !escondidas.has(a.chave));
  const ativaExiste = abas.some((a) => a.chave === ativa);

  useLayoutEffect(() => {
    abasVivas.current = abas;
  });

  // Em tela estreita a lista rola de lado: a aba ativa tem de estar à vista ao carregar com `?aba=`.
  useEffect(() => {
    botoes.current.get(ativa)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [ativa]);

  // O transbordo. Mede (se a assinatura mudou) e corta, no efeito de layout: o
  // corte entra antes da pintura. Devolve o MESMO corte quando nada mudou.
  useLayoutEffect(() => {
    const el = faixa.current;
    if (!transbordo || !el) return;
    const lista = abasVivas.current;
    if (medindo) {
      for (const a of lista) larguras.current.set(a.chave, botoes.current.get(a.chave)?.offsetWidth ?? 0);
      larguraDoMais.current = mais.current?.offsetWidth ?? 0;
    }
    const novas = cortarAbas(lista, larguras.current, larguraDoMais.current, el.clientWidth, ativa);
    setCorte((atual) => corteNovo(atual, assinatura, novas));
  }, [transbordo, medindo, assinatura, ativa]);

  // A faixa mudou de largura: recorta com as larguras guardadas (uma aba
  // escondida mede 0, então não se remede aqui).
  useLayoutEffect(() => {
    const el = faixa.current;
    if (!transbordo || !el || typeof ResizeObserver !== "function") return;
    const observador = new ResizeObserver(() => {
      const novas = cortarAbas(abasVivas.current, larguras.current, larguraDoMais.current, el.clientWidth, ativa);
      setCorte((atual) => corteNovo(atual, assinatura, novas));
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, [transbordo, assinatura, ativa]);

  // A fonte da marca chega e troca as larguras sem mudar a caixa: mede de novo.
  // A assinatura vazia força a medida e guarda as do "Mais" (um menu aberto
  // não perde os itens).
  useEffect(() => {
    if (!transbordo) return;
    let vivo = true;
    void document.fonts?.ready.then(() => {
      if (vivo) setCorte((atual) => (atual ? { assinatura: "", escondidas: atual.escondidas } : atual));
    });
    return () => {
      vivo = false;
    };
  }, [transbordo]);

  useEffect(() => {
    if (!focarAtiva.current) return;
    const botao = botoes.current.get(ativa);
    if (!botao || botao.hidden) return;
    focarAtiva.current = false;
    // Só se o foco ainda está no "Mais" (o `ActionMenu` o devolve ao gatilho) ou
    // caiu no <body>: um `ativa` que chega atrasado (a navegação por ?aba=) não
    // puxa o foco de onde a pessoa já foi.
    const onde = document.activeElement;
    if (onde === null || onde === document.body || (mais.current?.contains(onde) ?? false)) botao.focus();
  }, [ativa, corte]);

  // Setas, Home e End andam sobre as abas À VISTA (as do "Mais" ficam lá) e
  // levam sempre o foco; trocar, só na ativação automática e nunca para uma
  // desligada. Na manual, Enter e Espaço trocam pelo clique nativo do botão.
  const aoTeclar = (evento: KeyboardEvent<HTMLButtonElement>, chave: string): void => {
    const indice = visiveis.findIndex((a) => a.chave === chave);
    if (indice < 0) return;
    const total = visiveis.length;
    // Onde a seta pode parar: toda aba à vista, ou (com `setasPulamDesligadas`) só as ligadas.
    const paraEm = (i: number): boolean => !setasPulamDesligadas || visiveis[i]?.desligadoPor === undefined;
    // A vizinha na direção, em círculo, pulando as que não param; sem nenhuma, a própria.
    const vizinha = (passo: 1 | -1): number => {
      for (let n = 1; n <= total; n += 1) {
        const i = (indice + passo * n + total) % total;
        if (paraEm(i)) return i;
      }
      return indice;
    };
    const ponta = (passo: 1 | -1): number => {
      for (let n = 0; n < total; n += 1) {
        const i = passo === 1 ? n : total - 1 - n;
        if (paraEm(i)) return i;
      }
      return -1;
    };
    const alvo =
      evento.key === "ArrowRight" ? vizinha(1)
      : evento.key === "ArrowLeft" ? vizinha(-1)
      : evento.key === "Home" ? ponta(1)
      : evento.key === "End" ? ponta(-1)
      : -1;
    const proxima = visiveis[alvo];
    if (!proxima) return;
    evento.preventDefault();
    if (ativacao === "automatica" && proxima.desligadoPor === undefined) aoTrocar(proxima.chave);
    botoes.current.get(proxima.chave)?.focus();
  };

  const escolherDoMais = (chave: string): void => {
    focarAtiva.current = true;
    aoTrocar(chave);
  };

  // Sem a ativa na fileira, o Tab cai na primeira aba (com `setasPulamDesligadas`, na primeira ligada).
  const primeiraVisivel = (setasPulamDesligadas ? visiveis.find((a) => a.desligadoPor === undefined) : undefined)?.chave ?? visiveis[0]?.chave;

  const lista = (
    <div role="tablist" aria-label={rotulo} className="sem-barra flex items-center overflow-x-auto">
      {abas.map((a) => {
        const selecionada = a.chave === ativa;
        const desligada = a.desligadoPor !== undefined;
        const botao = (
          <button
            key={a.chave}
            ref={(no) => {
              if (no) botoes.current.set(a.chave, no);
              else botoes.current.delete(a.chave);
            }}
            type="button"
            role="tab"
            id={idBase ? idDaAba(idBase, a.chave) : undefined}
            aria-selected={selecionada}
            aria-controls={idBase ? idDoPainel(idBase, a.chave) : undefined}
            aria-disabled={desligada || undefined}
            tabIndex={selecionada || (!ativaExiste && a.chave === primeiraVisivel) ? 0 : -1}
            // Escondida no "Mais": continua montada (o mapa dos botões e os ids de `idBase` ficam).
            hidden={escondidas.has(a.chave) || undefined}
            onClick={desligada ? undefined : () => aoTrocar(a.chave)}
            onKeyDown={(evento) => aoTeclar(evento, a.chave)}
            data-ativo={selecionada}
            className={cn(
              !desligada && "sublinhado",
              compacta ? "app-sm" : "app-base",
              "flex items-center gap-1.5 whitespace-nowrap",
              compacta ? "px-2 py-1.5" : "px-3 py-2",
              "transition-colors",
              desligada && "cursor-not-allowed opacity-40",
            )}
            style={{
              color: selecionada ? "var(--texto)" : "var(--texto-3)",
              fontWeight: selecionada ? 500 : 400,
            }}
          >
            {a.icone ? <Icone de={a.icone} tamanho="xs" /> : (a.marca ?? null)}
            {a.rotulo}
            {a.contador !== undefined ? (
              <span className="app-xs app-numero rounded-full px-1.5" style={{ background: "var(--superficie-3)", color: "var(--texto-3)" }}>
                {numeroNaTela(a.contador)}
              </span>
            ) : null}
          </button>
        );
        // O motivo no hover e no foco, como descrição (não como nome). O
        // invólucro da Dica não tem caixa nem papel: a aba continua filha do
        // tablist, no layout e na árvore de acessibilidade.
        return desligada ? (
          <Dica key={a.chave} texto={a.desligadoPor ?? ""} lado="baixo">
            {botao}
          </Dica>
        ) : (
          botao
        );
      })}
    </div>
  );

  return (
    <div
      className={cn("flex shrink-0 items-center justify-between gap-2", compacta ? "px-2" : "px-4", className)}
      style={{ borderBottom: "1px solid var(--linha)" }}
      data-densidade={compacta ? "compacta" : undefined}
    >
      {transbordo ? (
        <div ref={faixa} data-abas-faixa="" className="flex min-w-0 flex-1 items-center">
          {lista}
          {medindo || doMais.size > 0 ? (
            // Só a medida de um "Mais" que ainda não estava à vista o esconde: o
            // que já estava (talvez aberto, com o foco num item) fica visível.
            <span ref={mais} data-abas-mais="" className="shrink-0" style={medindo && doMais.size === 0 ? { visibility: "hidden" } : undefined}>
              <ActionMenu
                label="Mais abas"
                trigger={
                  <>
                    <span>Mais</span>
                    <Icone de={ChevronDown} tamanho="xs" />
                  </>
                }
                gatilhoClassName={cn(
                  "sublinhado flex items-center gap-1.5 whitespace-nowrap transition-colors text-[var(--texto-3)] hover:text-[var(--texto)]",
                  compacta ? "app-sm px-2 py-1.5" : "app-base px-3 py-2",
                )}
                items={abas
                  .filter((a) => doMais.has(a.chave))
                  .map((a) => ({
                    // A chave da aba: o contador no rótulo muda sem remontar o item.
                    chave: a.chave,
                    label: a.contador !== undefined ? `${a.rotulo} · ${numeroNaTela(a.contador)}` : a.rotulo,
                    ...(a.icone ? { icone: a.icone } : {}),
                    ...(a.desligadoPor !== undefined ? { disabledReason: a.desligadoPor } : {}),
                    onSelect: () => escolherDoMais(a.chave),
                  }))}
              />
            </span>
          ) : null}
        </div>
      ) : (
        lista
      )}
      {acao}
    </div>
  );
}
