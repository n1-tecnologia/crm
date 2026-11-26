"use client";

/**
 * O FLUTUANTE PRESO AO GATILHO: menus, seletores e dicas na CAMADA DO TOPO.
 *
 * O nó do flutuante continua no DOM onde nasceu, logo depois do gatilho e
 * dentro da raiz do componente (foco, Tab, clique fora, Esc em camadas, o
 * `within(linha)` dos testes e o `aria-modal` do hospedeiro dependem disso).
 * Ele é DESENHADO na camada do topo (`popover="manual"` + `showPopover()`),
 * acima de todo `overflow`, `transform`, `filter` e `z-index` de ancestral, e a
 * posição vem de uma conta pura (`calcularPosicao`), testada em node.
 *
 * Onde não há `showPopover` (jsdom, iOS 16 ou anterior) fica o desenho de
 * antes (`absolute`, as classes de sempre), sem ouvinte nenhum: o gancho só
 * entrega o foco inicial.
 *
 * Nenhuma medida mora aqui: a folga, a margem e a altura mínima são os tokens
 * `--flutuante-*` de `estilos/tokens.css`, lidos uma vez por abertura.
 */

import { useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Verdadeiro se não há modal aberta, ou se `el` está dentro da modal mais
 * interna. Segunda passada · G5: mora aqui (era de `components.tsx`, que o
 * reexporta) para a `Dica` não depender de `components.tsx`, que agora usa a
 * `Dica` no "Ampliar" do `SidePanel`.
 */
export function dentroDaModalDoTopo(el: Element | null): boolean {
  const modais = document.querySelectorAll('[aria-modal="true"]');
  const topo = modais[modais.length - 1];
  return !topo || (el !== null && topo.contains(el));
}

/**
 * "direita" e "esquerda" (WP2) são da Dica numa PILHA VERTICAL de alvos (o
 * trilho): embaixo, o balão cobriria o vizinho de baixo e engoliria o clique
 * nele. Ao lado, `alinhar` vale na vertical (ver `calcularAoLado`).
 */
export type LadoDoFlutuante = "baixo" | "cima" | "direita" | "esquerda";
/** "centro" é da Dica: não vira, só limita. */
export type AlinhamentoDoFlutuante = "inicio" | "fim" | "centro";
/** "ancora": a largura do gatilho (Select, MultiSelect). */
export type LarguraDoFlutuante = "conteudo" | "ancora";
export type MotivoDeDispensa = "fora-de-vista" | "foco-fora";

export interface Caixa {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}

export interface PedidoDePosicao {
  /** O gatilho (`getBoundingClientRect`). */
  readonly ancora: Caixa;
  /** O flutuante sem teto inline, já com o `max-width` da janela. */
  readonly natural: { readonly width: number; readonly height: number };
  /** A área visível: a `visualViewport` quando houver. */
  readonly janela: Caixa;
  /** `--flutuante-margem`, em px. */
  readonly margem: number;
  /** `--flutuante-folga`, em px. */
  readonly folga: number;
  /** `--flutuante-altura-min`, em px. */
  readonly alturaMinima: number;
  /** O lado preferido. */
  readonly lado: LadoDoFlutuante;
  /** A borda preferida. */
  readonly alinhar: AlinhamentoDoFlutuante;
}

export interface Posicao {
  readonly top: number;
  readonly left: number;
  /** O lado que valeu (pode ter virado). */
  readonly lado: LadoDoFlutuante;
  /** A borda que valeu (pode ter virado). */
  readonly alinhado: AlinhamentoDoFlutuante;
  /** Só quando a altura natural não cabe: o teto do quem chama nunca é solto. */
  readonly alturaMaxima: number | undefined;
}

const limitar = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), Math.max(min, max));

/**
 * A posição do flutuante. Na vertical, fica no lado pedido se couber; vai ao
 * oposto se lá couber; senão fica no lado com mais espaço (empate: o pedido),
 * com `alturaMaxima` e rolagem por dentro. Com menos de `alturaMinima` dos dois
 * lados (janela minúscula, teclado virtual), cobre o gatilho, inteiro na janela.
 * Na horizontal, apoia na borda pedida; se estoura, vira para a outra (se ela
 * couber); por fim, limita à margem da janela. Os lados "direita" e "esquerda"
 * (a Dica do trilho) têm a conta própria, `calcularAoLado`.
 */
export function calcularPosicao(p: PedidoDePosicao): Posicao {
  if (p.lado === "direita" || p.lado === "esquerda") return calcularAoLado(p);
  const j = {
    top: p.janela.top + p.margem,
    left: p.janela.left + p.margem,
    right: p.janela.left + p.janela.width - p.margem,
    bottom: p.janela.top + p.janela.height - p.margem,
  };
  const a = { top: p.ancora.top, left: p.ancora.left, right: p.ancora.left + p.ancora.width, bottom: p.ancora.top + p.ancora.height };
  const h0 = p.natural.height;

  const espaco = (l: LadoDoFlutuante): number => Math.max(0, l === "baixo" ? j.bottom - (a.bottom + p.folga) : a.top - p.folga - j.top);
  const outro: LadoDoFlutuante = p.lado === "baixo" ? "cima" : "baixo";
  let lado: LadoDoFlutuante = p.lado;
  if (espaco(lado) < h0 && (espaco(outro) >= h0 || espaco(outro) > espaco(lado))) lado = outro;
  const disponivel = espaco(lado);
  const junto = (altura: number): number => (lado === "baixo" ? a.bottom + p.folga : a.top - p.folga - altura);

  let altura: number;
  let top: number;
  if (disponivel >= h0) {
    altura = h0;
    top = junto(h0);
  } else if (disponivel >= Math.min(h0, p.alturaMinima)) {
    // Rola por dentro.
    altura = Math.floor(disponivel);
    top = junto(altura);
  } else {
    // Último recurso: cobre o gatilho, inteiro na janela.
    altura = Math.floor(Math.min(h0, Math.max(0, j.bottom - j.top)));
    top = limitar(junto(altura), j.top, j.bottom - altura);
  }

  const w = Math.min(p.natural.width, Math.max(0, j.right - j.left));
  const naBorda = (al: AlinhamentoDoFlutuante): number =>
    al === "inicio" ? a.left : al === "fim" ? a.right - w : (a.left + a.right - w) / 2;
  let alinhado = p.alinhar;
  if (alinhado === "inicio" && naBorda("inicio") + w > j.right && naBorda("fim") >= j.left) alinhado = "fim";
  else if (alinhado === "fim" && naBorda("fim") < j.left && naBorda("inicio") + w <= j.right) alinhado = "inicio";

  return {
    top: Math.round(top),
    left: Math.round(limitar(naBorda(alinhado), j.left, j.right - w)),
    lado,
    alinhado,
    alturaMaxima: altura < h0 ? altura : undefined,
  };
}

/**
 * WP2 — AO LADO do gatilho ("direita" ou "esquerda"): a Dica de um quadrado do
 * trilho, que embaixo cairia sobre o quadrado seguinte. Na horizontal, fica no
 * lado pedido se couber; vai ao oposto se lá couber (ou se lá houver mais
 * espaço); senão limita à janela, cobrindo o gatilho (último recurso). Na
 * vertical, `alinhar` "centro" centra no gatilho e não vira; "inicio" apoia no
 * topo e "fim" na base, e viram como na horizontal dos lados de cima e de
 * baixo. Inteiro na janela; mais alto que ela, ganha `alturaMaxima`.
 */
function calcularAoLado(p: PedidoDePosicao): Posicao {
  const j = {
    top: p.janela.top + p.margem,
    left: p.janela.left + p.margem,
    right: p.janela.left + p.janela.width - p.margem,
    bottom: p.janela.top + p.janela.height - p.margem,
  };
  const a = { top: p.ancora.top, left: p.ancora.left, right: p.ancora.left + p.ancora.width, bottom: p.ancora.top + p.ancora.height };
  const w = Math.min(p.natural.width, Math.max(0, j.right - j.left));

  const espaco = (l: LadoDoFlutuante): number => Math.max(0, l === "direita" ? j.right - (a.right + p.folga) : a.left - p.folga - j.left);
  const outro: LadoDoFlutuante = p.lado === "direita" ? "esquerda" : "direita";
  let lado = p.lado;
  if (espaco(lado) < w && (espaco(outro) >= w || espaco(outro) > espaco(lado))) lado = outro;
  const left = lado === "direita" ? a.right + p.folga : a.left - p.folga - w;

  const h = Math.min(p.natural.height, Math.max(0, j.bottom - j.top));
  const naBorda = (al: AlinhamentoDoFlutuante): number =>
    al === "inicio" ? a.top : al === "fim" ? a.bottom - h : (a.top + a.bottom - h) / 2;
  let alinhado = p.alinhar;
  if (alinhado === "inicio" && naBorda("inicio") + h > j.bottom && naBorda("fim") >= j.top) alinhado = "fim";
  else if (alinhado === "fim" && naBorda("fim") < j.top && naBorda("inicio") + h <= j.bottom) alinhado = "inicio";

  return {
    top: Math.round(limitar(naBorda(alinhado), j.top, j.bottom - h)),
    left: Math.round(limitar(left, j.left, j.right - w)),
    lado,
    alinhado,
    alturaMaxima: h < p.natural.height ? h : undefined,
  };
}

/**
 * O navegador desenha na camada do topo? Chamada no render, e é seguro: o
 * flutuante só existe aberto, estado só do cliente, então o HTML do servidor
 * nunca diverge da hidratação.
 */
export function temCamadaDoTopo(): boolean {
  return typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.showPopover === "function";
}

/**
 * Rola SÓ a lista até o item ficar à vista (sem `scrollIntoView`, que rolaria
 * também a página e o diálogo em volta). O `ul` das listas é `relative`: é o
 * `offsetParent` do botão da opção. Nulos não lançam.
 */
export function garantirVisivel(lista: HTMLElement | null, item: HTMLElement | null): void {
  if (!lista || !item) return;
  const topo = item.offsetTop;
  const base = topo + item.offsetHeight;
  if (topo < lista.scrollTop) lista.scrollTop = topo;
  else if (base > lista.scrollTop + lista.clientHeight) lista.scrollTop = base - lista.clientHeight;
}

export interface OpcoesDoFlutuante {
  readonly aberto: boolean;
  /** O gatilho; no MultiSelect, o `div.campo`. */
  readonly ancoraRef: RefObject<HTMLElement | null>;
  /** Padrão "baixo". É PREFERÊNCIA: vira quando falta espaço. */
  readonly lado?: LadoDoFlutuante;
  /** Padrão "inicio". */
  readonly alinhar?: AlinhamentoDoFlutuante;
  /** Padrão "conteudo". */
  readonly largura?: LarguraDoFlutuante;
  /** Quem recebe o foco ao abrir (a busca), nos dois caminhos: substitui o `autoFocus`. */
  readonly focoInicialRef?: RefObject<HTMLElement | null>;
  /** O gatilho saiu da vista ou o foco foi para fora: quem chama fecha. */
  readonly aoDispensar?: (motivo: MotivoDeDispensa) => void;
}

interface Medidas {
  readonly folga: number;
  readonly margem: number;
  readonly alturaMinima: number;
}

/** `Npx` ou `Nrem` (rem × a fonte da raiz); qualquer outra coisa vale 0. */
function emPixels(valor: string, raiz: number): number {
  const m = /^\s*(-?\d*\.?\d+)(px|rem)\s*$/i.exec(valor);
  if (!m) return 0;
  const n = Number(m[1]);
  return m[2]?.toLowerCase() === "rem" ? n * raiz : n;
}

/** Os três tokens do flutuante, uma vez por abertura. No jsdom e no servidor, 0. */
function lerMedidas(): Medidas {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return { folga: 0, margem: 0, alturaMinima: 0 };
  const estilo = getComputedStyle(document.documentElement);
  const raiz = emPixels(estilo.fontSize, 0);
  const ler = (token: string): number => emPixels(estilo.getPropertyValue(token), raiz);
  return { folga: ler("--flutuante-folga"), margem: ler("--flutuante-margem"), alturaMinima: ler("--flutuante-altura-min") };
}

/**
 * A área visível no espaço da janela de layout (onde moram o
 * `getBoundingClientRect` e o `fixed`): a `visualViewport` quando existir (o
 * teclado virtual encolhe ela, não a janela).
 */
function lerJanela(): Caixa {
  const vv = window.visualViewport;
  if (vv) return { top: vv.offsetTop, left: vv.offsetLeft, width: vv.width, height: vv.height };
  const raiz = document.documentElement;
  return { top: 0, left: 0, width: raiz.clientWidth || window.innerWidth, height: raiz.clientHeight || window.innerHeight };
}

interface Escrito {
  readonly top: string;
  readonly left: string;
  readonly maxHeight: string;
  /** O lado em que o flutuante está: depois da abertura, é ele a preferência (Terceira passada · P3-1, r2-ia-2-01). */
  readonly lado: LadoDoFlutuante;
  readonly alinhado: string;
  readonly apertado: boolean;
}

/**
 * Prende o flutuante ao gatilho. Os parâmetros terminam em `Ref` de propósito:
 * o lint do React Compiler acusa a mutação de um argumento que não seja ref, e
 * este gancho escreve no `style` do flutuante.
 *
 * As opções vivem num ref atualizado a cada render (declarado ANTES do efeito
 * principal): com `aoDispensar` (uma arrow nova a cada render) nas
 * dependências, o popover esconderia e voltaria a cada render, piscaria e
 * perderia o foco. O efeito principal só depende de abrir e fechar.
 */
export function useFlutuanteAncorado(
  flutuanteRef: RefObject<HTMLElement | null>,
  opcoes: OpcoesDoFlutuante,
): { readonly naCamadaDoTopo: boolean; readonly atributos: { readonly popover?: "manual" } } {
  const { aberto, ancoraRef, focoInicialRef } = opcoes;
  const vivoRef = useRef(opcoes);
  useLayoutEffect(() => {
    vivoRef.current = opcoes;
  });

  useLayoutEffect(() => {
    if (!aberto) return;
    const el = flutuanteRef.current;
    const ancora = ancoraRef.current;
    if (!el || !ancora) return;
    // Reserva: o desenho de antes, sem ouvinte nenhum. Só o foco inicial,
    // que o `autoFocus` dava.
    if (!temCamadaDoTopo()) {
      focoInicialRef?.current?.focus();
      return;
    }

    // Mostrar. Um `showPopover` recusado tira o atributo: nunca um menu
    // invisível (o nó fica `fixed` no fluxo, posicionado do mesmo jeito).
    let mostrado = false;
    try {
      el.showPopover();
      mostrado = true;
    } catch {
      el.removeAttribute("popover");
    }

    const medidas = lerMedidas();
    let natural = { width: 0, height: 0 };
    let escrito: Escrito | null = null;
    let encerrado = false;

    const escrever = (pos: Posicao): void => {
      const novo: Escrito = {
        top: `${pos.top}px`,
        left: `${pos.left}px`,
        maxHeight: pos.alturaMaxima === undefined ? "" : `${pos.alturaMaxima}px`,
        lado: pos.lado,
        alinhado: pos.alinhado,
        apertado: pos.alturaMaxima !== undefined,
      };
      const antes = escrito;
      if (antes?.top !== novo.top) el.style.top = novo.top;
      if (antes?.left !== novo.left) el.style.left = novo.left;
      if (antes?.maxHeight !== novo.maxHeight) el.style.maxHeight = novo.maxHeight;
      if (antes?.lado !== novo.lado) el.setAttribute("data-lado", novo.lado);
      if (antes?.alinhado !== novo.alinhado) el.setAttribute("data-alinhado", novo.alinhado);
      if (antes?.apertado !== novo.apertado) {
        if (novo.apertado) el.setAttribute("data-apertado", "");
        else el.removeAttribute("data-apertado");
      }
      escrito = novo;
    };

    // Uma leitura de layout: o retângulo atual do gatilho (o natural já está guardado).
    //
    // Terceira passada · P3-1 (r2-ia-2-01): o lado pedido (`opcoes.lado`) só vale na ABERTURA (o primeiro medir, sem
    // nada escrito; o `medir` seguinte guarda o lado). Depois, a preferência é o lado em que o flutuante já está: ele
    // só vira quando ali deixa de caber e do outro lado cabe (a conta de `calcularPosicao`, que não muda), nunca de
    // volta por preferência. Antes, a lista aberta para cima por falta de espaço embaixo, ao encolher com a busca,
    // voltava a caber embaixo e pulava de lado com o cursor dentro da busca (uns 340 px na Nova Automação).
    const posicionar = (retanguloDaAncora: Caixa = ancora.getBoundingClientRect()): void => {
      const atuais = vivoRef.current;
      escrever(
        calcularPosicao({
          ancora: retanguloDaAncora,
          natural,
          janela: lerJanela(),
          margem: medidas.margem,
          folga: medidas.folga,
          alturaMinima: medidas.alturaMinima,
          lado: escrito?.lado ?? atuais.lado ?? "baixo",
          alinhar: atuais.alinhar ?? "inicio",
        }),
      );
    };

    // Duas leituras de layout: o gatilho e o flutuante sem teto inline. O zero
    // vem antes porque a largura de encolher-para-caber de um `fixed` usa a
    // sobra até a borda. A rolagem de dentro é guardada e devolvida: medir sem
    // teto zeraria o `scrollTop` (a lista voltaria ao topo).
    const medir = (): void => {
      const lista = el.querySelector<HTMLElement>('[role="listbox"]');
      const rolagem = el.scrollTop;
      const rolagemDaLista = lista?.scrollTop ?? 0;
      const retanguloDaAncora = ancora.getBoundingClientRect();
      const janela = lerJanela();
      el.style.top = "0px";
      el.style.left = "0px";
      el.style.maxHeight = "";
      el.style.maxWidth = `${Math.max(0, janela.width - 2 * medidas.margem)}px`;
      el.style.width = vivoRef.current.largura === "ancora" ? `${retanguloDaAncora.width}px` : "";
      escrito = escrito ? { ...escrito, top: "0px", left: "0px", maxHeight: "" } : null;
      const r = el.getBoundingClientRect();
      natural = { width: r.width, height: r.height };
      posicionar(retanguloDaAncora);
      // Só quando havia rolagem: devolver um zero custaria um layout à toa.
      if (rolagem > 0) el.scrollTop = rolagem;
      if (lista && rolagemDaLista > 0) lista.scrollTop = rolagemDaLista;
    };

    medir();
    // Foco DEPOIS de mostrar e posicionar: o `autoFocus` do filho rodaria no
    // commit, antes deste `showPopover`, e falharia em silêncio.
    focoInicialRef?.current?.focus();

    // Uma dispensa só.
    const dispensar = (motivo: MotivoDeDispensa): void => {
      if (encerrado) return;
      encerrado = true;
      vivoRef.current.aoDispensar?.(motivo);
    };

    // Tudo num quadro, com a bandeira "remedir" acumulada. Nada escreve dentro
    // de um callback de ResizeObserver (o "ResizeObserver loop").
    let quadro = 0;
    let remedir = false;
    const executar = (): void => {
      quadro = 0;
      const comMedida = remedir;
      remedir = false;
      if (!el.isConnected || !ancora.isConnected) return;
      if (comMedida) medir();
      else posicionar();
    };
    const agendar = (comMedida: boolean): void => {
      remedir = remedir || comMedida;
      if (quadro !== 0) return;
      if (typeof requestAnimationFrame !== "function") {
        executar();
        return;
      }
      quadro = requestAnimationFrame(executar);
    };

    const aoRolar = (evento: Event): void => {
      // A rolagem de dentro do próprio menu não mexe nele.
      const alvo = evento.target;
      if (alvo instanceof Node && el.contains(alvo)) return;
      agendar(false);
    };
    const aoRolarAJanela = (): void => agendar(false);
    const aoRedimensionar = (): void => agendar(true);
    // A entrada do diálogo, a cascata, o revelar, o lift do próprio gatilho:
    // um ancestral que se moveu e parou.
    const aoFimDeMovimento = (evento: Event): void => {
      const alvo = evento.target;
      if (alvo instanceof Node && alvo.contains(ancora)) agendar(false);
    };
    // Tab para fora, o atalho "/", um diálogo que toma o foco.
    const aoFocar = (evento: FocusEvent): void => {
      const alvo = evento.target;
      if (!(alvo instanceof Node) || el.contains(alvo) || ancora.contains(alvo)) return;
      dispensar("foco-fora");
    };

    const vv = window.visualViewport;
    document.addEventListener("scroll", aoRolar, { capture: true, passive: true });
    vv?.addEventListener("scroll", aoRolarAJanela, { passive: true });
    window.addEventListener("resize", aoRedimensionar);
    vv?.addEventListener("resize", aoRedimensionar);
    document.addEventListener("animationend", aoFimDeMovimento, true);
    document.addEventListener("transitionend", aoFimDeMovimento, true);
    document.addEventListener("focusin", aoFocar, true);

    // A busca filtrando, os chips quebrando linha, o campo mudando de largura.
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => agendar(true)) : null;
    ro?.observe(ancora);
    ro?.observe(el);
    // O tempo real reordenando a Caixa, o SWR inserindo acima, o Toast entrando.
    const mo = typeof MutationObserver === "function" ? new MutationObserver(() => agendar(false)) : null;
    mo?.observe(document.body, { childList: true, subtree: true, characterData: true });
    // O gatilho rolou para fora da vista (do rolador, do diálogo, da janela):
    // fecha, mas só depois de ter sido visto.
    let visto = false;
    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entradas) => {
              for (const entrada of entradas) {
                if (entrada.isIntersecting) visto = true;
                else if (visto) dispensar("fora-de-vista");
              }
            },
            { threshold: 0 },
          )
        : null;
    io?.observe(ancora);

    return () => {
      encerrado = true;
      document.removeEventListener("scroll", aoRolar, { capture: true });
      vv?.removeEventListener("scroll", aoRolarAJanela);
      window.removeEventListener("resize", aoRedimensionar);
      vv?.removeEventListener("resize", aoRedimensionar);
      document.removeEventListener("animationend", aoFimDeMovimento, true);
      document.removeEventListener("transitionend", aoFimDeMovimento, true);
      document.removeEventListener("focusin", aoFocar, true);
      if (quadro !== 0 && typeof cancelAnimationFrame === "function") cancelAnimationFrame(quadro);
      quadro = 0;
      ro?.disconnect();
      mo?.disconnect();
      io?.disconnect();
      // Ao fechar, o nó já saiu do DOM e o navegador esconde sozinho; aqui só
      // o caso em que ele continua (o StrictMode, uma troca de opção aberta).
      if (mostrado && el.isConnected) {
        try {
          el.hidePopover();
        } catch {
          // Já escondido.
        }
      }
    };
  }, [aberto, flutuanteRef, ancoraRef, focoInicialRef]);

  const naCamadaDoTopo = temCamadaDoTopo();
  return { naCamadaDoTopo, atributos: naCamadaDoTopo ? { popover: "manual" } : {} };
}
