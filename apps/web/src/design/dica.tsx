"use client";

/**
 * DICA e BOTÃO DE ÍCONE.
 *
 * A `Dica` é o balão de um gatilho: o rótulo de um botão só de ícone, a tecla
 * de atalho, o motivo de um controle desligado (PADRÕES §10 e §21). Desenhada
 * na camada do topo pelo mesmo gancho dos menus (`useFlutuanteAncorado`), presa
 * ao gatilho, acima de todo corte e de todo `z-index`.
 *
 * O texto é do leitor de tela desde o HTML do servidor: vai ao
 * `aria-describedby` por um nó escondido (com `textoEhONome`, só o `detalhe`,
 * porque o texto já é o `aria-label`). O balão em si é `aria-hidden`.
 *
 * Abre no hover (nunca no toque) e no foco que não veio de um clique, depois de
 * `--dur-dica`; com outra aberta há pouco, abre na hora (varrer um trilho de
 * ícones não espera a cada um). Fecha ao sair, no clique, no Esc e na rolagem
 * que move o gatilho; num campo de texto, também ao digitar (Fechamento ·
 * Frente C). A de um campo de escrever (`soPeloTeclado`) só abre no foco que
 * chega pelo teclado: o Tab ou uma tecla de atalho, nunca o hover nem o foco
 * que um programa devolve. O Esc é dela primeiro só quando o foco está no gatilho;
 * aberta só pelo ponteiro, o Esc a fecha e segue para quem tem o foco. Sem
 * camada do topo, não desenha nem abre: põe o `title` nativo no gatilho, por
 * efeito (nunca no HTML do servidor).
 *
 * WP2 — `atravessavel`: o balão que cai sobre outros controles (o trilho, a
 * barra global) deixa o ponteiro passar ao que está embaixo, e o clique ali
 * chega ao controle em vez de só fechar a dica. Continua pairável (WCAG
 * 1.4.13): fica aberto enquanto o ponteiro está sobre ele ou na ponte até o
 * gatilho, pela POSIÇÃO (o balão não recebe evento), e fecha no primeiro
 * movimento fora dela e em qualquer clique.
 */

import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { cn, juntarIds } from "./cn";
import { Icone } from "./icone";
import { lerDuracao } from "./movimento";
import { dentroDaModalDoTopo, temCamadaDoTopo, useFlutuanteAncorado, type AlinhamentoDoFlutuante, type LadoDoFlutuante } from "./posicao-flutuante";

export interface PropsDaDica {
  /** A linha principal: o rótulo, ou uma explicação curta. */
  readonly texto: string;
  /** A segunda linha, apagada: o motivo de um controle desligado. Sempre vai ao aria-describedby. */
  readonly detalhe?: string;
  /**
   * A tecla, mostrada em <kbd> ao lado do texto ("/", "Ctrl K"). Só visual: quem
   * liga a tecla declara `aria-keyshortcuts` no gatilho (no `BotaoDeIcone` e no
   * atalho do cabeçalho, pela prop `teclas`).
   */
  readonly atalho?: string;
  /** Padrão "cima" (vira para "baixo" no cabeçalho). Numa pilha vertical de alvos (o trilho), "direita" ou "esquerda". */
  readonly lado?: LadoDoFlutuante;
  /** Padrão "centro" (não vira, só limita). Ao lado do gatilho, vale na vertical. */
  readonly alinhar?: AlinhamentoDoFlutuante;
  /** O texto já é o nome acessível do gatilho (o aria-label do botão só de ícone): ele NÃO vai ao aria-describedby; o detalhe vai. */
  readonly textoEhONome?: boolean;
  /** Verdadeiro: não abre, e some se estiver aberta (o menu do próprio gatilho aberto, um arraste). */
  readonly desligada?: boolean;
  /**
   * O balão não pega o ponteiro: o clique sobre ele chega ao controle de baixo
   * (o quadrado vizinho do trilho, a ação do cabeçalho sob a barra global). Ele
   * continua pairável, pela posição do ponteiro. Para o balão que cai sobre
   * outros controles; o comum (padrão falso) segura o ponteiro.
   */
  readonly atravessavel?: boolean;
  /**
   * Fechamento · Frente C: a Dica de um CAMPO de escrever (o compositor da
   * Conversa, que mostra nela a tecla que leva o foco a ele). Abre só no foco
   * que chega pelo teclado: o Tab (com ou sem Shift) ou uma tecla de atalho
   * (com Alt, Ctrl ou Cmd). Nunca no hover, no clique, no toque nem no foco que
   * um programa põe ou devolve (o diálogo de confirmação que fecha, a escolha no
   * "Responder por"): o balão ficaria sobre o fim do fio enquanto a pessoa lê.
   * Sem camada do topo, também não põe o `title` (seria a mesma dica no hover).
   */
  readonly soPeloTeclado?: boolean;
  /**
   * UM elemento que recebe foco e repassa aria-describedby ao DOM: <button>,
   * <a>, <Link>, o `Button` do sistema. Um componente que engole a prop cala a
   * descrição (o tipo não pega: prop com hífen escapa da checagem do JSX), e em
   * desenvolvimento a Dica avisa no console.
   */
  readonly children: ReactElement<{ readonly "aria-describedby"?: string }>;
}

/*
 * A Dica aquecida: quantas estão abertas e quando a última fechou. Estado de
 * módulo de propósito (é da página, não de uma Dica): escrito só em efeito e
 * lido só em manipulador.
 */
let abertas = 0;
let fechouEm = Number.NEGATIVE_INFINITY;

/**
 * Segunda passada · G5 (U-264): o texto e o detalhe numa frase só, para o
 * `aria-describedby`. O ". " entre os dois só quando o texto não termina em
 * pontuação: a frase que já fecha com ponto não ganha outro ("junto com ele..").
 */
export function juntarFrases(texto: string, detalhe: string): string {
  const fim = texto.trimEnd();
  return /[.!?…:;]$/.test(fim) ? `${fim} ${detalhe}` : `${fim}. ${detalhe}`;
}

/** Algum ponteiro que paira (mouse, caneta)? Sem `matchMedia` (o jsdom), supõe que sim: o `title` de sempre. */
function pairaOPonteiro(): boolean {
  return typeof window.matchMedia !== "function" || window.matchMedia("(hover: hover)").matches;
}

/**
 * WP2 — o ponteiro está sobre o balão ou na ponte até o gatilho? A conta da Dica
 * `atravessavel`, que não recebe o ponteiro e por isso não sabe dele por evento.
 * A ponte é o retângulo do balão esticado até a borda do gatilho que o encara
 * (o mesmo desenho do `::before` da Dica comum), com 1 px dentro do gatilho: a
 * saída pela borda conta.
 */
export function sobreADica(ancora: Element | null, balao: Element | null, x: number, y: number): boolean {
  if (!ancora || !balao) return false;
  const a = ancora.getBoundingClientRect();
  const b = balao.getBoundingClientRect();
  let { left, right, top, bottom } = b;
  const lado = balao.getAttribute("data-lado");
  if (lado === "baixo") top = Math.min(top, a.bottom - 1);
  else if (lado === "cima") bottom = Math.max(bottom, a.top + 1);
  else if (lado === "direita") left = Math.min(left, a.right - 1);
  else if (lado === "esquerda") right = Math.max(right, a.left + 1);
  return x >= left && x <= right && y >= top && y <= bottom;
}

export function Dica({
  texto,
  detalhe,
  atalho,
  lado = "cima",
  alinhar = "centro",
  textoEhONome = false,
  desligada = false,
  atravessavel = false,
  soPeloTeclado = false,
  children,
}: PropsDaDica): ReactNode {
  const [aberta, setAberta] = useState(false);
  const envoltorio = useRef<HTMLSpanElement>(null);
  const ancoraRef = useRef<HTMLElement | null>(null);
  const dicaRef = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const porPonteiro = useRef(false);
  const porFoco = useRef(false);
  const suprimida = useRef(false);
  /** `soPeloTeclado`: houve, nesta tarefa, um gesto de teclado que leva o foco (o Tab, uma tecla de atalho)? */
  const peloTeclado = useRef(false);
  const desligadaRef = useRef(desligada);
  const tituloPosto = useRef<string | null>(null);
  const avisouSemDescricao = useRef(false);
  const idDaDescricao = useId();

  // Sem camada do topo a dica não se desenha, então também não abre: nada de
  // espera, de ouvinte de Esc ou de rolagem, nem de contagem da aquecida (um Esc
  // engolido por uma dica invisível). Seguro no render: `aberta` só liga no
  // cliente, então o HTML do servidor nunca diverge da hidratação.
  const camada = temCamadaDoTopo();
  // Derivado no render: nenhum efeito copia `desligada` para o estado.
  const visivel = aberta && !desligada && camada;
  const descricao = textoEhONome ? detalhe : detalhe ? juntarFrases(texto, detalhe) : texto;

  // A âncora é o primeiro elemento do invólucro. Antes do gancho, que a lê no
  // mesmo commit. O `ref` do filho fica intocado.
  useLayoutEffect(() => {
    const primeiro = envoltorio.current?.firstElementChild;
    ancoraRef.current = primeiro instanceof HTMLElement ? primeiro : null;
    desligadaRef.current = desligada;
    // O filho que não repassa o aria-describedby (um componente que engole a
    // prop) deixa o leitor de tela sem a descrição, em silêncio. Avisa uma vez.
    if (process.env.NODE_ENV !== "production" && descricao && ancoraRef.current && !avisouSemDescricao.current) {
      const ids = ancoraRef.current.getAttribute("aria-describedby")?.split(/\s+/) ?? [];
      if (!ids.includes(idDaDescricao)) {
        avisouSemDescricao.current = true;
        console.warn(
          `Dica: o gatilho não repassou o aria-describedby, e “${descricao}” não chega ao leitor de tela. Envolva um <button>, um <a> ou um componente que repasse a prop.`,
        );
      }
    }
  });

  const { naCamadaDoTopo, atributos } = useFlutuanteAncorado(dicaRef, { aberto: visivel, ancoraRef, lado, alinhar });

  // Reserva: sem camada do topo, a dica não se desenha (um `fixed` ficaria
  // preso na linha que levanta; um `absolute` pediria uma caixa que o
  // `display: contents` não tem). O `title` nativo faz o papel, posto aqui e
  // nunca no render: o HTML do servidor não sabe da camada do topo. Só o nome,
  // sem detalhe: o `title` repetiria o aria-label como descrição ("Fechar,
  // botão, Fechar") e só serve a quem paira o ponteiro (no toque nem aparece),
  // então só vai onde há hover.
  useLayoutEffect(() => {
    const ancora = ancoraRef.current;
    // A Dica de campo (`soPeloTeclado`) não abre no hover: o `title`, que só aparece no hover, também não vai.
    if (!ancora || camada || soPeloTeclado) return;
    const atual = ancora.getAttribute("title");
    if (atual !== null && atual !== tituloPosto.current) return; // o gatilho tem o próprio title
    const desejado = detalhe ? `${texto}\n${detalhe}` : textoEhONome && !pairaOPonteiro() ? null : texto;
    if (desejado === null) {
      if (atual !== null) ancora.removeAttribute("title");
    } else if (atual !== desejado) {
      ancora.setAttribute("title", desejado);
    }
    tituloPosto.current = desejado;
  });

  // Aquecida: soma ao abrir; ao fechar, subtrai e grava quando.
  useLayoutEffect(() => {
    if (!visivel) return;
    abertas += 1;
    return () => {
      abertas -= 1;
      fechouEm = performance.now();
    };
  }, [visivel]);

  const cancelarEspera = useCallback(() => {
    if (timer.current === null) return;
    clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const fechar = useCallback(() => {
    cancelarEspera();
    setAberta(false);
  }, [cancelarEspera]);

  const abrir = (): void => {
    if (!camada || desligada || aberta || timer.current !== null) return;
    // Intenção não é movimento: a espera não zera no movimento reduzido.
    const espera = lerDuracao("--dur-dica", { medidor: true });
    if (abertas > 0 || performance.now() - fechouEm < espera) {
      setAberta(true);
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!desligadaRef.current) setAberta(true);
    }, espera);
  };

  // O Esc e a rolagem, só enquanto ela está à vista.
  useEffect(() => {
    if (!visivel) return;
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key !== "Escape") return;
      const ancora = ancoraRef.current;
      // Aberta só pelo ponteiro, com o foco em outro lugar: o Esc dispensa a
      // dica (WCAG 1.4.13) e segue para quem tem o foco (o campo que cancela a
      // edição, a lista de menções, o diálogo).
      if (!ancora?.contains(document.activeElement)) {
        fechar();
        return;
      }
      // Com o foco no gatilho, o Esc em camadas: a primeira tecla é da dica, se
      // ela está na modal do topo.
      if (!dentroDaModalDoTopo(ancora)) return;
      evento.stopPropagation();
      suprimida.current = true;
      fechar();
    };
    // Só a rolagem que move o gatilho (a da página, a de um ancestral): o fio
    // vizinho que rola sozinho com a mensagem nova não a fecha.
    const aoRolar = (evento: Event): void => {
      const alvo = evento.target;
      if (alvo === document || (alvo instanceof Node && alvo.contains(ancoraRef.current))) fechar();
    };
    document.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("scroll", aoRolar, { capture: true, passive: true });
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("scroll", aoRolar, { capture: true });
    };
  }, [visivel, fechar]);

  // WP2 — atravessável: o balão não recebe o ponteiro (o clique chega ao que
  // está embaixo), então o movimento e o aperto são ouvidos no documento
  // enquanto ele está à vista. Fora do balão e da ponte, fecha; um clique em
  // qualquer lugar fora do gatilho também (o do gatilho é do invólucro).
  useEffect(() => {
    if (!visivel || !atravessavel) return;
    const aoMover = (evento: PointerEvent): void => {
      if (porPonteiro.current || porFoco.current) return;
      if (!sobreADica(ancoraRef.current, dicaRef.current, evento.clientX, evento.clientY)) fechar();
    };
    const aoApertar = (evento: PointerEvent): void => {
      const alvo = evento.target;
      if (alvo instanceof Node && envoltorio.current?.contains(alvo)) return;
      fechar();
    };
    document.addEventListener("pointermove", aoMover, { passive: true });
    document.addEventListener("pointerdown", aoApertar, true);
    return () => {
      document.removeEventListener("pointermove", aoMover);
      document.removeEventListener("pointerdown", aoApertar, true);
    };
  }, [visivel, atravessavel, fechar]);

  useEffect(() => cancelarEspera, [cancelarEspera]);

  /*
    Fechamento · Frente C (`soPeloTeclado`): o gesto de teclado que leva o foco. O Tab move o foco na ação padrão da
    tecla, logo depois do `keydown`; a tecla de atalho, dentro dele (ou no desenho que o React faz em seguida, antes da
    próxima tarefa). Ouvido na captura do documento, antes de quem trata o atalho, e esquecido na tarefa seguinte: o
    foco que o diálogo devolve depois do Enter, ou que a escolha no "Responder por" põe no campo, não vem dele.
  */
  useEffect(() => {
    if (!soPeloTeclado || !camada) return;
    let esquecer: ReturnType<typeof setTimeout> | undefined;
    const aoTeclar = (evento: KeyboardEvent): void => {
      if (evento.key !== "Tab" && !evento.altKey && !evento.ctrlKey && !evento.metaKey) return;
      peloTeclado.current = true;
      clearTimeout(esquecer);
      esquecer = setTimeout(() => {
        peloTeclado.current = false;
      }, 0);
    };
    document.addEventListener("keydown", aoTeclar, true);
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      clearTimeout(esquecer);
      peloTeclado.current = false;
    };
  }, [soPeloTeclado, camada]);

  const segurar = (): void => {
    if (!porPonteiro.current && !porFoco.current) fechar();
  };

  return (
    <span
      ref={envoltorio}
      className="contents"
      role="none"
      // Fechamento · Frente B: a marca do invólucro. O foco inicial de um diálogo (`useModal`) não escolhe o gatilho
      // de uma Dica: o balão abriria sozinho e o primeiro Esc seria dele, não do diálogo.
      data-dica=""
      onPointerEnter={(evento) => {
        // O toque nunca abre: o nome e a descrição continuam no DOM. A Dica de campo (`soPeloTeclado`) não abre no hover.
        if (evento.pointerType === "touch" || soPeloTeclado) return;
        porPonteiro.current = true;
        abrir();
      }}
      onPointerLeave={(evento) => {
        porPonteiro.current = false;
        suprimida.current = false;
        // Atravessável, rumo ao balão: ele fica (pairável); quem fecha é o movimento seguinte fora dele (o efeito acima).
        if (atravessavel && visivel && sobreADica(ancoraRef.current, dicaRef.current, evento.clientX, evento.clientY)) return;
        segurar();
      }}
      onPointerDown={() => {
        // O clique dispensa a dica, e o foco que vem dele não a reabre.
        suprimida.current = true;
        fechar();
      }}
      onFocus={() => {
        if (suprimida.current) return;
        // A Dica de campo só abre no foco que chegou pelo teclado (o Tab, a tecla de atalho), nunca no que um programa põe.
        if (soPeloTeclado && !peloTeclado.current) return;
        porFoco.current = true;
        abrir();
      }}
      onBlur={() => {
        porFoco.current = false;
        suprimida.current = false;
        segurar();
      }}
      onInput={() => {
        // Fechamento · Frente C: a Dica de um CAMPO de texto (o compositor da Conversa, com a tecla que leva o foco a
        // ele) fecha quando a pessoa digita, e o foco que continua ali não a reabre: o balão cobriria o que fica acima
        // do campo durante toda a escrita. O gatilho que não é campo nunca recebe `input`: nada muda para ele.
        suprimida.current = true;
        fechar();
      }}
    >
      {cloneElement(children, { "aria-describedby": juntarIds(children.props["aria-describedby"], descricao ? idDaDescricao : undefined) })}
      {descricao ? (
        <span id={idDaDescricao} hidden>
          {descricao}
        </span>
      ) : null}
      {visivel && naCamadaDoTopo ? (
        <span
          ref={dicaRef}
          data-flutuante="dica"
          data-atravessavel={atravessavel || undefined}
          aria-hidden="true"
          {...atributos}
          className="dica flutuante-ancorado"
        >
          <span className="dica-conteudo">
            <span className="dica-linha">
              <span>{texto}</span>
              {atalho ? <kbd className="dica-tecla">{atalho}</kbd> : null}
            </span>
            {detalhe ? <span className="dica-detalhe">{detalhe}</span> : null}
          </span>
        </span>
      ) : null}
    </span>
  );
}

interface BaseDoBotaoDeIcone {
  /** O nome (aria-label) e o texto da dica. Obrigatório: §21. */
  readonly rotulo: string;
  readonly icone: LucideIcon;
  /** "sm": --controle-h-sm (32 px na base); "xs": --botao-icone-xs (24 px na base). */
  readonly tamanho?: "sm" | "xs";
  /** A tecla como se vê, em <kbd> na Dica ("/", "Ctrl K"). Só visual: quem não vê o balão ouve `teclas`. */
  readonly atalho?: string;
  /**
   * A mesma tecla na sintaxe do `aria-keyshortcuts` ("/", "Control+K"), posta no
   * gatilho: o leitor de tela também fica sabendo do atalho. Declare junto com
   * `atalho`, e só se a tecla aciona ou foca ESTE controle.
   */
  readonly teclas?: string;
  readonly ladoDaDica?: LadoDoFlutuante;
  /** A cor de perigo (a lixeira solta numa linha). */
  readonly perigo?: boolean;
}

export type PropsDoBotaoDeIcone = BaseDoBotaoDeIcone &
  (
    | {
        readonly href?: undefined;
        readonly onClick?: (evento: MouseEvent<HTMLButtonElement>) => void;
        readonly type?: "button" | "submit";
        /** §10: desligado COM o motivo. aria-disabled (continua focável), o clique é engolido, o motivo vai à dica e ao aria-describedby. */
        readonly desligadoPor?: string;
        /** aria-pressed (alternador). */
        readonly pressionado?: boolean;
        /** aria-expanded (abre painel). */
        readonly expandido?: boolean;
        /** aria-controls. */
        readonly controla?: string;
        readonly ref?: Ref<HTMLButtonElement>;
      }
    | {
        readonly href: string;
        /** target="_blank" rel="noreferrer". */
        readonly externo?: boolean;
        readonly onClick?: undefined;
        /**
         * Terceira passada · P3-3 (U-095): o `onNavigate` do `Link` interno (o externo é uma aba nova e não o chama). É
         * onde a tela marca a navegação (`marcarSeMuda`), para a barra de rota acender enquanto a tela seguinte carrega.
         */
        readonly aoNavegar?: () => void;
      }
  );

/**
 * O BOTÃO SÓ DE ÍCONE: quadrado, o ícone centrado, sem texto solto ao lado, o
 * `rotulo` como nome e como Dica (sem `title`: dois balões seriam ruído; na
 * reserva, a Dica põe o `title` onde o ponteiro paira). Hover só no fundo, sem
 * subir. Um link nunca fica desligado (pelo tipo): uma navegação indisponível é
 * um botão desligado com o motivo.
 */
export function BotaoDeIcone(props: PropsDoBotaoDeIcone): ReactNode {
  const { rotulo, icone, tamanho = "sm", atalho, teclas, ladoDaDica, perigo = false } = props;
  const classe = cn("btn-icone btn-icone-nu", tamanho === "xs" ? "btn-icone-xs" : "alvo-toque");
  const desenho = <Icone de={icone} tamanho={tamanho === "xs" ? "xs" : "sm"} />;
  const daDica = { texto: rotulo, textoEhONome: true, ...(ladoDaDica ? { lado: ladoDaDica } : {}), ...(atalho ? { atalho } : {}) };

  if (props.href !== undefined) {
    const { href, externo = false, aoNavegar } = props;
    return (
      <Dica {...daDica}>
        {externo ? (
          <a href={href} target="_blank" rel="noreferrer" aria-label={rotulo} aria-keyshortcuts={teclas} data-perigo={perigo || undefined} className={classe}>
            {desenho}
          </a>
        ) : (
          <Link
            href={href}
            {...(aoNavegar ? { onNavigate: () => aoNavegar() } : {})}
            aria-label={rotulo}
            aria-keyshortcuts={teclas}
            data-perigo={perigo || undefined}
            className={classe}
          >
            {desenho}
          </Link>
        )}
      </Dica>
    );
  }

  const { onClick, type = "button", desligadoPor, pressionado, expandido, controla, ref } = props;
  const desligado = desligadoPor !== undefined;
  return (
    <Dica {...daDica} {...(desligado ? { detalhe: desligadoPor } : {})}>
      <button
        ref={ref}
        type={type}
        aria-label={rotulo}
        aria-keyshortcuts={teclas}
        aria-disabled={desligado || undefined}
        aria-pressed={pressionado}
        aria-expanded={expandido}
        aria-controls={controla}
        data-perigo={perigo || undefined}
        onClick={
          desligado
            ? (evento) => {
                // Um `type="submit"` desligado ainda enviaria o formulário.
                evento.preventDefault();
                evento.stopPropagation();
              }
            : onClick
        }
        className={classe}
      >
        {desenho}
      </button>
    </Dica>
  );
}
