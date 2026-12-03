"use client";

import Image from "next/image";

/**
 * Base components.
 *
 * As primitivas que as 61 telas consomem pelo barril `features/shell/ui`. A API
 * de cada uma é a de sempre; o DESENHO é o do design system do CRM-COMPLETO,
 * escrito nas classes de `estilos/controles.css` (`.btn`, `.campo`, `.pilula`,
 * `.flutuante`, `.item-menu`…) e nas escalas de `estilos/tipografia.css`.
 *
 * Toda cor aqui lê um token. Um hex, uma função de cor crua ou um raio literal quebra o
 * teste de `tokens.test.ts` — de propósito, porque o degrau de tela deixaria de
 * alcançá-lo e ninguém perceberia até abrir num monitor grande.
 *
 * Três regras dos PADRÕES TRANSVERSAIS são impostas pela estrutura, não por
 * convenção, porque convenção deriva em 61 telas:
 *   §2  — um SELO de ciclo de vida e um MARCADOR de condição derivada têm
 *         formas diferentes.
 *   §11 — um controle desligado SEMPRE diz por quê.
 *   §14 — "vazio" e "sem acesso" são componentes diferentes, de propósito.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEventHandler,
  type ReactEventHandler,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Info,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Search,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { cn, juntarIds } from "./cn";
import { opcaoCasaComBusca } from "./busca-de-opcoes";
import { Dica } from "./dica";
import { Icone } from "./icone";
import { ladoSemValor, textoDoLado } from "./lado-do-registro";
import { numeroNaTela } from "./numero";
import { Pilula } from "./pilula";
import { lerDuracao, reduzido, usePresenca } from "./movimento";
import { dentroDaModalDoTopo, garantirVisivel, useFlutuanteAncorado, type MotivoDeDispensa } from "./posicao-flutuante";
import { TextoTruncado } from "./texto-truncado";

/*
 * Segunda passada · G5: `juntarIds` e `dentroDaModalDoTopo` moram nas folhas
 * (`cn.ts`, `posicao-flutuante.ts`) para o `SidePanel` usar a `Dica` sem ciclo.
 * Continuam exportados daqui, com o mesmo nome: quem os importa de
 * `@/design/components` não muda.
 */
export { dentroDaModalDoTopo, juntarIds };

/* ------------------------------------------------------------------ button */

/**
 * "dangerSolid" (segunda passada · G5, U-264): o vermelho CHEIO, só para o que
 * não tem volta (eliminar de vez). O "danger" contornado continua o destrutivo
 * que se desfaz (enviar à lixeira): os dois não podem ter a mesma cara.
 */
export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerSolid" | "ghost" | "link";

const BUTTON_CLASS: Record<ButtonVariant, string> = {
  primary: "btn-solido",
  secondary: "btn-fantasma",
  danger: "btn-perigo",
  dangerSolid: "btn-perigo-forte",
  ghost: "btn-sutil",
  link: "btn-link",
};

/**
 * A classe de um botão (e do link com cara de botão). O link dentro do texto
 * não leva `alvo-toque`: os 44px do celular quebrariam a linha, e texto corrido
 * é exceção de alvo (WCAG 2.5.8).
 */
function classeDoBotao(variant: ButtonVariant, size: "sm" | "md", full: boolean): string {
  return cn("btn", variant !== "link" && "alvo-toque", BUTTON_CLASS[variant], size === "sm" && "btn-sm", full && "w-full");
}

export function Button({
  children,
  onClick,
  variant = "secondary",
  disabled = false,
  disabledReason,
  type = "button",
  icon,
  full = false,
  size = "md",
  carregando = false,
  ref,
  "aria-describedby": descritaPor,
  "aria-expanded": expandido,
  "aria-controls": controla,
}: {
  readonly children: ReactNode;
  readonly onClick?: () => void;
  readonly variant?: ButtonVariant;
  readonly disabled?: boolean;
  /** §11 — required whenever `disabled` can be true, or the user is left guessing. */
  readonly disabledReason?: string;
  readonly type?: "button" | "submit";
  readonly icon?: ReactNode;
  readonly full?: boolean;
  readonly size?: "sm" | "md";
  /**
   * Pendência REAL (uma navegação a caminho, uma publicação): o ícone vira o
   * spinner, `aria-busy` diz o estado, o clique é engolido e o rótulo fica —
   * a largura não muda. Exige `disabledReason` ("Enviando…", "Abrindo…").
   */
  readonly carregando?: boolean;
  /** O `<button>` em si (o foco inicial do `ConfirmDialog`). */
  readonly ref?: Ref<HTMLButtonElement>;
  /**
   * Uma descrição que vem de fora (a `Dica` em volta, que a põe por
   * `cloneElement`): somada ao motivo do desligado, nunca trocada por ele. Prop
   * com hífen escapa da checagem do JSX, então sem isto ela sumiria em silêncio.
   */
  readonly "aria-describedby"?: string;
  /** O botão que abre um formulário embutido diz se ele está aberto (WP5: o "Adicionar …" de uma seção da ficha). */
  readonly "aria-expanded"?: boolean;
  readonly "aria-controls"?: string;
}) {
  const reasonId = useId();
  const inativo = disabled || carregando;
  /**
   * §11 — a disabled control ALWAYS says why, and `title` alone says it only to
   * a mouse. A natively disabled button takes no focus and announces no tooltip,
   * so the reason is kept reachable: the button stays focusable via
   * `aria-disabled`, the click is swallowed, and the text is announced through
   * `aria-describedby`.
   *
   * Swallowing `onClick` NÃO basta num `type="submit"`: sem `onClick` o clique
   * ainda submete o `<form>` pelo comportamento nativo do botão. Por isso o
   * evento é interceptado e cancelado.
   */
  return (
    <>
      <button
        ref={ref}
        type={type}
        onClick={
          inativo
            ? (event) => {
                event.preventDefault();
                event.stopPropagation();
              }
            : onClick
        }
        aria-disabled={inativo}
        aria-busy={carregando || undefined}
        {...(expandido !== undefined ? { "aria-expanded": expandido } : {})}
        {...(controla !== undefined ? { "aria-controls": controla } : {})}
        aria-describedby={juntarIds(descritaPor, inativo && disabledReason ? reasonId : undefined)}
        title={inativo ? disabledReason : undefined}
        className={classeDoBotao(variant, size, full)}
      >
        {carregando ? <Icone de={Loader2} className="girando" /> : icon}
        {children}
      </button>
      {/*
        `hidden` e não `sr-only`: o `sr-only` do Tailwind é `position: absolute`,
        e sem ancestral posicionado ele se ancora no documento inteiro. Um nó
        `display: none` continua sendo lido pelo `aria-describedby`.
      */}
      {inativo && disabledReason ? (
        <span id={reasonId} hidden>
          {disabledReason}
        </span>
      ) : null}
    </>
  );
}

/**
 * O LINK COM CARA DE BOTÃO: navega (é um `<a>`), mas se veste como o `Button`
 * da mesma variante. Sem estado desligado, pelo tipo: uma ação indisponível é
 * um `Button` com `disabledReason`, nunca um link morto.
 */
export function BotaoLink({
  href,
  children,
  variant = "secondary",
  size = "md",
  icon,
  full = false,
  externo = false,
  "aria-describedby": descritaPor,
}: {
  readonly href: string;
  readonly children: ReactNode;
  /** Padrão "secondary". */
  readonly variant?: ButtonVariant;
  readonly size?: "sm" | "md";
  readonly icon?: ReactNode;
  readonly full?: boolean;
  /** Abre noutra aba: `<a target="_blank" rel="noreferrer">` (o formulário público, um arquivo). */
  readonly externo?: boolean;
  /** A descrição que vem de fora (a `Dica` em volta), repassada ao `<a>`: o mesmo contrato do `Button`. */
  readonly "aria-describedby"?: string;
}) {
  const classe = classeDoBotao(variant, size, full);
  if (externo) {
    return (
      <a href={href} target="_blank" rel="noreferrer" aria-describedby={descritaPor} className={classe}>
        {icon}
        {children}
      </a>
    );
  }
  return (
    <Link href={href} aria-describedby={descritaPor} className={classe}>
      {icon}
      {children}
    </Link>
  );
}

/* ------------------------------------------------------------------- field */

/**
 * Segunda passada · G5 (U-143, U-038): o id do `<label>` de um `Field`, a partir
 * do id do controle que ele recebe. Com ele, o controle composto (o upload de
 * arquivos) liga o rótulo ao botão que de fato recebe o foco.
 */
export const idDoRotuloDoCampo = (idDoControle: string): string => `${idDoControle}-rotulo`;

/** O `Field` em volta: o id do controle e o do rótulo. O `Select` do mesmo id se chama pelo rótulo (`aria-labelledby`). */
const CampoEmVolta = createContext<{ readonly id: string; readonly rotuloId: string } | null>(null);

export function Field({
  label,
  hint,
  error,
  required = false,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  /** Marca o campo como obrigatório antes do clique, não depois da recusa. */
  readonly required?: boolean;
  readonly children: (id: string) => ReactNode;
}) {
  const id = useId();
  const rotuloId = idDoRotuloDoCampo(id);
  const campo = useMemo(() => ({ id, rotuloId }), [id, rotuloId]);
  return (
    <div>
      {/* ui-ptbr.md — every input has a visible label, never a placeholder standing in for one. */}
      <label id={rotuloId} htmlFor={id} className="rotulo">
        {label}
        {required ? (
          <span style={{ color: "var(--acento)" }} title="Obrigatório" aria-hidden>
            {" *"}
          </span>
        ) : null}
      </label>
      <CampoEmVolta.Provider value={campo}>{children(id)}</CampoEmVolta.Provider>
      {error ? (
        <p role="alert" className="ajuda" data-erro="true">
          {error}
        </p>
      ) : hint ? (
        <p className="ajuda">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextInput({
  id,
  value,
  onChange,
  placeholder,
  invalid = false,
  type = "text",
  disabled = false,
  disabledReason,
  size = "md",
  required = false,
  autoComplete,
  "aria-describedby": descritoPor,
}: {
  readonly id?: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly invalid?: boolean;
  readonly type?: "text" | "email" | "search" | "number" | "password";
  readonly disabled?: boolean;
  /** §11 — um controle desligado sempre diz por quê. */
  readonly disabledReason?: string;
  /** Numa barra de filtros todo controle tem a altura pequena; fora dela, a cheia. */
  readonly size?: "sm" | "md";
  /** Marca `aria-required` no próprio controle — `Field` só desenha o asterisco. */
  readonly required?: boolean;
  /** Um segredo colado (o token da Meta) leva `off`: o navegador não oferece guardá-lo nem sugerir um valor. */
  readonly autoComplete?: "off";
  /** O id do erro (ou da dica) que fala DESTE campo, quando ele não mora num `Field` (a linha da Etapa). */
  readonly "aria-describedby"?: string;
}) {
  return (
    <input
      id={id}
      type={type}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      aria-invalid={invalid}
      aria-required={required}
      {...(descritoPor !== undefined ? { "aria-describedby": descritoPor } : {})}
      {...(autoComplete ? { autoComplete } : {})}
      readOnly={disabled}
      aria-disabled={disabled}
      title={disabled ? disabledReason : undefined}
      className="campo alvo-toque"
      style={size === "sm" ? { height: "var(--controle-h-sm)" } : undefined}
    />
  );
}

export function TextArea({
  id,
  value,
  onChange,
  rows = 3,
  placeholder,
  disabled = false,
  disabledReason,
  autoGrow = false,
  maxHeight = 240,
  required = false,
  campoRef,
  onKeyDown,
  onSelect,
  ariaAutocomplete,
  ariaControls,
}: {
  readonly id?: string;
  readonly value: string;
  /** O 2º argumento é a posição do cursor (`selectionStart`): quem quer só o texto ignora. */
  readonly onChange: (value: string, cursor: number) => void;
  readonly rows?: number;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  /** §11 — um controle desligado sempre diz por quê. */
  readonly disabledReason?: string;
  /** Cresce com o texto em vez de cortá-lo em `rows` linhas. */
  readonly autoGrow?: boolean;
  /** Teto em pixels: passado dele o campo rola por dentro. */
  readonly maxHeight?: number;
  /** Marca `aria-required` no próprio controle — `Field` só desenha o asterisco. */
  readonly required?: boolean;
  /** Acesso ao `<textarea>` (foco, cursor) sem abrir mão do `autoGrow`. */
  readonly campoRef?: Ref<HTMLTextAreaElement>;
  readonly onKeyDown?: KeyboardEventHandler<HTMLTextAreaElement>;
  /** Dispara quando o cursor ou a seleção andam (setas, clique). */
  readonly onSelect?: ReactEventHandler<HTMLTextAreaElement>;
  /** Para o campo que abre uma lista de sugestões (o "@" das menções). */
  readonly ariaAutocomplete?: "list";
  readonly ariaControls?: string;
}) {
  const campo = useRef<HTMLTextAreaElement>(null);
  // `campoRef` (de fora) recebe o mesmo elemento que o `autoGrow` mede aqui.
  useImperativeHandle(campoRef, () => campo.current as HTMLTextAreaElement, []);

  /*
   * `field-sizing: content` resolve isto sem JavaScript, mas ainda não está em
   * todo navegador. Sem o reset para "auto" antes de medir, o campo só cresce e
   * nunca volta a encolher ao apagar texto.
   */
  useLayoutEffect(() => {
    const elemento = campo.current;
    if (!elemento || !autoGrow) return;
    if (typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content")) return;
    elemento.style.height = "auto";
    elemento.style.height = `${Math.min(elemento.scrollHeight, maxHeight)}px`;
  }, [value, autoGrow, maxHeight]);

  return (
    <textarea
      ref={campo}
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value, event.target.selectionStart ?? event.target.value.length)}
      {...(onKeyDown ? { onKeyDown } : {})}
      {...(onSelect ? { onSelect } : {})}
      {...(ariaAutocomplete ? { "aria-autocomplete": ariaAutocomplete } : {})}
      {...(ariaControls ? { "aria-controls": ariaControls } : {})}
      rows={rows}
      placeholder={placeholder}
      readOnly={disabled}
      aria-disabled={disabled}
      aria-required={required}
      title={disabled ? disabledReason : undefined}
      style={autoGrow ? ({ fieldSizing: "content", maxHeight } as CSSProperties) : undefined}
      className="campo"
    />
  );
}

/* ------------------------------------------------- select, single and multi */

export interface Option {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
  readonly color?: string;
  /** §11 — an option that cannot be picked says why, instead of vanishing. */
  readonly disabledReason?: string;
  /**
   * Uma marca em ícone depois do rótulo (o Agente no Atribuído, B18): o desenho à
   * vista e o `rotulo` só para o leitor de tela. Vale também no gatilho, quando a
   * opção é a escolhida: o que separa o Agente do Membro não some ao escolher.
   */
  readonly marca?: { readonly icone: LucideIcon; readonly rotulo: string };
}

/** A marca de uma opção: o ícone apagado à vista; o nome, só para o leitor de tela. */
function MarcaDaOpcao({ marca }: { readonly marca: NonNullable<Option["marca"]> }) {
  return (
    <span className="inline-flex shrink-0" style={{ color: "var(--texto-3)" }}>
      <Icone de={marca.icone} tamanho="xs" />
      <span className="sr-only">{`, ${marca.rotulo}`}</span>
    </span>
  );
}

/**
 * A busca no alto da lista. O campo não se foca sozinho: na camada do topo o
 * filho focaria antes de o pai mostrar o popover, e o foco falharia em
 * silêncio. Quem foca é o `useFlutuanteAncorado`, pelo `focoInicialRef` (este
 * `campoRef`).
 *
 * Terceira passada · P3-1 (r2-ia-2-01): o hairline é a classe `.busca-de-opcoes` (controles.css), não um `style`:
 * com a lista aberta PARA CIMA, a busca desce para junto do gatilho (o painel vira `column-reverse`) e o hairline
 * passa para cima dela, entre a busca e a lista.
 */
function BuscaDeOpcoes({
  query,
  onChange,
  campoRef,
  aoTeclar,
  listaId,
  ativaId,
}: {
  readonly query: string;
  readonly onChange: (q: string) => void;
  readonly campoRef: RefObject<HTMLInputElement | null>;
  /**
   * As setas e o Enter do campo de busca andam e escolhem na lista (WP4, escritor-A-26): o foco
   * fica na busca depois de abrir, e sem isto o teclado não chegava a opção nenhuma. Espaço, Home
   * e End continuam sendo do texto.
   */
  readonly aoTeclar?: (event: React.KeyboardEvent) => void;
  /** A lista que a busca governa e a opção ativa nela: o leitor de tela ouve a opção que as setas destacam, com o foco aqui. */
  readonly listaId?: string;
  readonly ativaId?: string;
}) {
  return (
    <div className="busca-de-opcoes relative">
      <Icone de={Search} tamanho="xs" className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--texto-4)" }} />
      <input
        ref={campoRef}
        value={query}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter") aoTeclar?.(event);
        }}
        aria-controls={listaId}
        aria-activedescendant={ativaId}
        placeholder="Buscar"
        aria-label="Buscar opção"
        className="app-base w-full bg-transparent py-2 pl-9 pr-3 outline-none"
        style={{ color: "var(--texto)" }}
      />
    </div>
  );
}

/** WP6a — o texto da lista sem nenhuma opção não é o da busca sem resultado (as aspas vazias “” pareciam uma busca). */
function textoDaListaVazia(semOpcoes: string | undefined, totalDeOpcoes: number, query: string): string {
  if (totalDeOpcoes === 0) return semOpcoes ?? "Nenhuma opção disponível.";
  return `Nenhuma opção corresponde a “${query.trim()}”.`;
}

/**
 * WP6a — o detalhe de uma opção nunca esconde o nome ("v1 · escrita irreversível · da plataforma" levava o nome da
 * Habilidade às reticências, e pelo teclado não havia como lê-lo), e corta com o texto inteiro no `title`.
 *
 * Terceira passada · P3-1 (U-129): sem o teto de 45 % da linha. O teto dividia a largura: numa lista estreita (o
 * Tipo da Nova Fonte, uns 182 px) o nome e o detalhe cortavam JUNTOS ("Endere…"). Agora o detalhe vai ao lado do
 * nome quando os dois cabem e desce inteiro para a linha de baixo quando não cabem (`TextoDaOpcao`); só corta quando
 * sozinho passa da linha.
 */
function DetalheDaOpcao({ children }: { readonly children: string }) {
  return <TextoTruncado className="app-meta min-w-0 max-w-full truncate">{children}</TextoTruncado>;
}

/**
 * Terceira passada · P3-1 (U-129, U-135): o miolo de uma opção do `Select` e do `MultiSelect`. O nome (com a marca) e o
 * detalhe numa caixa que quebra linha: o detalhe fica ao lado do nome quando os dois cabem e desce INTEIRO para a linha
 * de baixo quando não cabem; o nome só corta quando, sozinho, passa da linha, nunca para dar lugar ao detalhe. O texto e
 * a ordem (o nome, depois o detalhe) são os de antes: o nome acessível da opção não muda (a jornada do Financeiro e os
 * testes acham a opção pelo nome exato). O ponto de cor, a caixa de seleção e o visto ficam fora, no botão.
 */
function TextoDaOpcao({ option }: { readonly option: Option }) {
  return (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
      <span className="flex min-w-0 max-w-full items-center gap-2">
        <TextoTruncado className="min-w-0 truncate">{option.label}</TextoTruncado>
        {option.marca ? <MarcaDaOpcao marca={option.marca} /> : null}
      </span>
      {option.detail ? <DetalheDaOpcao>{option.detail}</DetalheDaOpcao> : null}
    </span>
  );
}

export function Select({
  id,
  value,
  options,
  onChange,
  placeholder = "Escolher",
  searchable = false,
  disabled = false,
  disabledReason,
  size = "md",
  required = false,
  semOpcoes,
  larguraDaLista,
  nomeAcessivel,
}: {
  readonly id?: string;
  readonly value: string;
  readonly options: readonly Option[];
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
  readonly searchable?: boolean;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
  /**
   * Terceira passada · P3-1 (U-080): o nome do combobox quando NÃO há rótulo de `Field` em volta (a linha
   * "rótulo → valor" de uma ficha, cujo `<dt>` não aponta o controle): sem ele, o nome saía do valor ("Nenhum").
   * Dentro de um `Field` com o mesmo id, quem nomeia continua sendo o rótulo (`aria-labelledby`), e esta prop é
   * ignorada. Use o mesmo texto do rótulo à vista.
   */
  readonly nomeAcessivel?: string;
  /** O texto da lista quando NÃO há opção nenhuma («Nenhum destino disponível.»); com busca sem resultado, vale o texto da busca. */
  readonly semOpcoes?: string;
  /** Numa barra de filtros todo controle tem a altura pequena; fora dela, a cheia. */
  readonly size?: "sm" | "md";
  /** Marca `aria-required` no próprio controle — `Field` só desenha o asterisco. */
  readonly required?: boolean;
  /**
   * A largura mínima da lista quando ela pede mais que o gatilho (um token: o
   * Atribuído pequeno do cabeçalho, com nomes longos). Sem ela, a do gatilho,
   * nunca menos de 12rem; com ela, também nunca menos de 12rem.
   */
  readonly larguraDaLista?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const busca = useRef<HTMLInputElement>(null);
  const listId = useId();
  // Segunda passada · G5 (U-143): dentro de um `Field`, com o id que ele deu, o gatilho se chama pelo RÓTULO
  // também por `aria-labelledby`, e não só pelo `label[for]`: no Chrome o combobox de botão se anunciava pelo valor
  // ("Tarefa", "Escolher"). O nome é o mesmo onde o `label[for]` já valia; fora de um `Field`, nada muda.
  const campoEmVolta = useContext(CampoEmVolta);
  const rotuloDoCampo = campoEmVolta !== null && id === campoEmVolta.id ? campoEmVolta.rotuloId : undefined;
  // Um fechar só, como o do `Menu`: o escolher (o Enter na busca, o clique numa opção; WP4), o Esc e
  // o clique fora (WP6a), o gatilho que sai da vista e o clique no próprio gatilho, aberto. Com o foco
  // DENTRO do painel (a busca, uma opção), ele volta ao gatilho: o nó que o tinha desmonta e o foco
  // cairia no <body> (num diálogo, o leitor perdia o lugar); com o foco já fora (o Tab, o clique no
  // gatilho, que fica com ele), não há o que devolver. Nunca puxa a tela até o gatilho, e a busca é
  // esquecida: reabrir mostra a lista inteira.
  const fechar = () => {
    const dentro = painel.current?.contains(document.activeElement) ?? false;
    setOpen(false);
    setQuery("");
    if (dentro) gatilho.current?.focus({ preventScroll: true });
  };
  useDismiss(root, fechar, open);
  // O painel na camada do topo, com a largura do gatilho (mínimo 12rem): sai
  // do corte do diálogo, do quadro e da tabela, e vira quando falta janela.
  const { naCamadaDoTopo, atributos } = useFlutuanteAncorado(painel, {
    aberto: open,
    ancoraRef: gatilho,
    largura: "ancora",
    focoInicialRef: searchable ? busca : undefined,
    aoDispensar: fechar,
  });

  const chosen = options.find((option) => option.value === value);
  const shown = query.trim() ? options.filter((option) => opcaoCasaComBusca(option, query)) : options;

  const choose = (index: number) => {
    const option = shown[index];
    if (!option || option.disabledReason !== undefined) return;
    onChange(option.value);
    fechar();
  };
  // A opção das SETAS rola à vista (só a lista: a página e o diálogo ficam). O
  // ponteiro também troca a ativa, mas nunca rola: a lista andaria sob ele.
  const { activeIndex, setActiveIndex, onKeyDown } = useListKeys(open, shown.length, choose, (index) =>
    garantirVisivel(lista.current, document.getElementById(`${listId}-${index}`)),
  );
  // A opção ativa que o gatilho e a busca anunciam: sem opção à vista (a lista vazia, a busca sem
  // resultado), nenhuma. O `<li>` do vazio não tem id, e apontar para ele era apontar para o nada.
  const ativaId = open && shown.length > 0 ? `${listId}-${activeIndex}` : undefined;
  // A busca filtra: o destaque volta à primeira opção, senão ele apontaria para uma que não existe mais.
  const buscar = (q: string) => {
    setQuery(q);
    setActiveIndex(0);
  };

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={gatilho}
        id={id}
        type="button"
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        aria-disabled={disabled}
        aria-required={required}
        role="combobox"
        aria-haspopup="listbox"
        aria-labelledby={rotuloDoCampo}
        aria-label={rotuloDoCampo ? undefined : nomeAcessivel}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={ativaId}
        onKeyDown={onKeyDown}
        // Aberto, o clique no gatilho fecha pelo mesmo `fechar` do Esc e do clique fora: a busca é esquecida.
        onClick={() => (open ? fechar() : setOpen(true))}
        className="campo alvo-toque flex items-center justify-between gap-2 text-left"
        style={size === "sm" ? { height: "var(--controle-h-sm)" } : undefined}
      >
        <span className="flex min-w-0 items-center gap-2">
          {chosen?.color ? <span aria-hidden="true" className="pilula-ponto" style={{ background: chosen.color }} /> : null}
          {/* O rótulo que corta leva o texto inteiro no `title` (o nome longo do Atribuído no cabeçalho). O `truncate` de
              antes fica junto: o corte é o mesmo, e quem procura o rótulo pela classe continua achando. */}
          <TextoTruncado className="truncate" style={{ color: chosen ? "var(--texto)" : "var(--texto-4)" }}>
            {chosen?.label ?? placeholder}
          </TextoTruncado>
          {chosen?.marca ? <MarcaDaOpcao marca={chosen.marca} /> : null}
        </span>
        <Icone de={ChevronDown} tamanho="xs" style={{ color: "var(--texto-4)" }} />
      </button>

      {open ? (
        <div
          ref={painel}
          data-flutuante="menu"
          {...atributos}
          className={cn("flutuante surgir-rapido overflow-hidden", naCamadaDoTopo ? "flutuante-ancorado" : "absolute z-20 mt-1 w-full")}
          style={{ minWidth: larguraDaLista ? `max(12rem, ${larguraDaLista})` : "12rem" }}
        >
          {searchable ? <BuscaDeOpcoes query={query} onChange={buscar} campoRef={busca} aoTeclar={onKeyDown} listaId={listId} ativaId={ativaId} /> : null}
          <ul ref={lista} id={listId} role="listbox" className="relative max-h-64 overflow-y-auto p-1">
            {shown.length === 0 ? (
              <li className="app-meta px-2 py-3 text-center">
                {textoDaListaVazia(semOpcoes, options.length, query)}
              </li>
            ) : (
              shown.map((option, index) => (
                // role="none" — an `option` must be owned by the `listbox`; a
                // plain `li` in between breaks that relation.
                <li key={option.value} role="none">
                  <button
                    type="button"
                    role="option"
                    id={`${listId}-${index}`}
                    tabIndex={-1}
                    aria-selected={option.value === value}
                    aria-disabled={option.disabledReason !== undefined}
                    title={option.disabledReason}
                    data-highlighted={index === activeIndex ? "" : undefined}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(index)}
                    // Terceira passada · P3-1 (U-129): `py-1` é o respiro da opção de duas linhas (o detalhe que desceu);
                    // numa linha, o `min-height` do `.item-menu` continua mandando.
                    className="item-menu w-full py-1"
                  >
                    {option.color ? <span aria-hidden="true" className="pilula-ponto" style={{ background: option.color }} /> : null}
                    <TextoDaOpcao option={option} />
                    {option.value === value ? <Icone de={Check} tamanho="xs" style={{ color: "var(--acento)" }} /> : null}
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function MultiSelect({
  id,
  values,
  options,
  onChange,
  placeholder = "Escolher",
  required = false,
  abrirParaCima = false,
  semOpcoes,
  nomeAcessivel,
}: {
  /** Required whenever a `Field` wraps it, or its `htmlFor` points at nothing. */
  readonly id?: string;
  /**
   * Segunda passada · G5 (U-038): o nome do campo (o rótulo do `Field`, "Produto") no lugar do "Abrir opções"
   * padrão, que apagava o rótulo para o leitor de tela. Sem ele, o padrão de sempre (outras telas e testes o
   * procuram por esse nome).
   */
  readonly nomeAcessivel?: string;
  readonly values: readonly string[];
  /**
   * WP6a — uma opção com `disabledReason` não muda: nem entra nem sai pela
   * lista, e, escolhida, o chip dela não tem o × (o motivo fica no `title`).
   * É a ação obrigatória (o "ver" de uma Concessão de Coleção). A escolhida que
   * deixou de valer e deve poder sair vem sem o motivo (o Grupo de um Link de Captação).
   */
  readonly options: readonly Option[];
  readonly onChange: (values: readonly string[]) => void;
  readonly placeholder?: string;
  /** Marca `aria-required` no próprio controle — `Field` só desenha o asterisco. */
  readonly required?: boolean;
  /** Num compositor preso à base da tela o menu não tem para onde descer. */
  readonly abrirParaCima?: boolean;
  /** O texto da lista quando NÃO há opção nenhuma; com busca sem resultado, vale o texto da busca. */
  readonly semOpcoes?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLDivElement>(null);
  const chevron = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const busca = useRef<HTMLInputElement>(null);
  const listId = useId();
  // O fechar do `Select`, com o foco que estava na lista (a busca) de volta ao campo: o Esc e o
  // clique fora (WP6a), o campo que sai da vista e o clique na seta, aberto.
  const fechar = () => {
    const dentro = painel.current?.contains(document.activeElement) ?? false;
    setOpen(false);
    setQuery("");
    if (dentro) chevron.current?.focus({ preventScroll: true });
  };
  useDismiss(root, fechar, open);
  // Preso ao CAMPO inteiro (os chips quebram linha e ele cresce), não ao chevron.
  const { naCamadaDoTopo, atributos } = useFlutuanteAncorado(painel, {
    aberto: open,
    ancoraRef: campo,
    largura: "ancora",
    lado: abrirParaCima ? "cima" : "baixo",
    focoInicialRef: busca,
    aoDispensar: fechar,
  });

  const shown = query.trim() ? options.filter((option) => opcaoCasaComBusca(option, query)) : options;

  const travada = (value: string): string | undefined => options.find((o) => o.value === value)?.disabledReason;
  const toggle = (value: string) => {
    if (travada(value) !== undefined) return;
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  };
  const { activeIndex, setActiveIndex, onKeyDown } = useListKeys(
    open,
    shown.length,
    (index) => {
      const option = shown[index];
      if (option) toggle(option.value);
    },
    // Só as setas rolam a lista (o ponteiro troca a ativa sem rolar).
    (index) => garantirVisivel(lista.current, document.getElementById(`${listId}-${index}`)),
  );
  // A mesma regra do `Select`: sem opção à vista, a seta e a busca não apontam opção nenhuma.
  const ativaId = open && shown.length > 0 ? `${listId}-${activeIndex}` : undefined;
  // A busca filtra: o destaque volta à primeira opção, senão ele apontaria para uma que não existe mais.
  const buscar = (q: string) => {
    setQuery(q);
    setActiveIndex(0);
  };

  return (
    <div ref={root} className="relative min-w-0">
      {/* WP4 (escritor-A-30) — o campo inteiro abre a lista, não só a seta: um clique num chip (o "x")
          continua sendo do chip. */}
      <div
        ref={campo}
        className="campo flex h-auto min-h-[var(--controle-h)] flex-wrap items-center gap-1 py-1"
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          setOpen(true);
        }}
      >
        {values.length === 0 ? (
          <span className="app-base px-0.5" style={{ color: "var(--texto-4)" }}>
            {placeholder}
          </span>
        ) : (
          values.map((value) => {
            const option = options.find((o) => o.value === value);
            const motivo = option?.disabledReason;
            // WP6a — a obrigatória fica sem o ×; tirar outra devolve o foco ao campo (o × desmonta e o foco cairia no <body>).
            return motivo !== undefined ? (
              <span key={value} title={motivo} className="inline-flex">
                <Chip color={option?.color}>{option?.label ?? value}</Chip>
              </span>
            ) : (
              <Chip
                key={value}
                onRemove={() => {
                  toggle(value);
                  chevron.current?.focus({ preventScroll: true });
                }}
                color={option?.color}
              >
                {option?.label ?? value}
              </Chip>
            );
          })
        )}
        <button
          ref={chevron}
          id={id}
          type="button"
          onClick={() => (open ? fechar() : setOpen(true))}
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={open ? listId : undefined}
          aria-activedescendant={ativaId}
          aria-required={required}
          onKeyDown={onKeyDown}
          aria-label={nomeAcessivel ?? "Abrir opções"}
          className="ml-auto inline-grid min-h-6 min-w-6 shrink-0 place-items-center px-1"
        >
          <Icone de={ChevronDown} tamanho="xs" style={{ color: "var(--texto-4)" }} />
        </button>
      </div>

      {open ? (
        <div
          ref={painel}
          data-flutuante="menu"
          {...atributos}
          className={cn(
            "flutuante surgir-rapido overflow-hidden",
            naCamadaDoTopo ? "flutuante-ancorado" : cn("absolute z-20 w-full", abrirParaCima ? "bottom-full mb-1" : "mt-1"),
          )}
        >
          <BuscaDeOpcoes query={query} onChange={buscar} campoRef={busca} aoTeclar={onKeyDown} listaId={listId} ativaId={ativaId} />
          <ul ref={lista} id={listId} role="listbox" aria-multiselectable="true" className="relative max-h-64 overflow-y-auto p-1">
            {shown.length === 0 ? (
              <li className="app-meta px-2 py-3 text-center">{textoDaListaVazia(semOpcoes, options.length, query)}</li>
            ) : (
              shown.map((option, index) => {
                const marcada = values.includes(option.value);
                return (
                  <li key={option.value} role="none">
                    <button
                      type="button"
                      role="option"
                      id={`${listId}-${index}`}
                      tabIndex={-1}
                      aria-selected={marcada}
                      aria-disabled={option.disabledReason !== undefined || undefined}
                      title={option.disabledReason}
                      data-highlighted={index === activeIndex ? "" : undefined}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => toggle(option.value)}
                      // Terceira passada · P3-1 (U-129): o mesmo miolo e o mesmo respiro da opção do `Select`.
                      className="item-menu w-full py-1"
                    >
                      <span aria-hidden="true" className="caixa" data-state={marcada ? "checked" : undefined}>
                        {marcada ? <Icone de={Check} tamanho="xs" /> : null}
                      </span>
                      <TextoDaOpcao option={option} />
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------------- chip and seals */

export function Chip({
  children,
  onRemove,
  color,
}: {
  readonly children: ReactNode;
  readonly onRemove?: () => void;
  readonly color?: string;
}) {
  return (
    <Pilula {...(color ? { cor: color } : {})} className="gap-1.5">
      {children}
      {onRemove ? (
        // Segunda passada · G5 (U-213): o × tem o alvo de 24 px (`.chip-remover`, no fim de tokens.css), com o
        // ícone no mesmo lugar: a caixa entra no respiro da pílula, e a altura dela não muda.
        <button type="button" onClick={onRemove} aria-label="Remover" className="chip-remover opacity-60 hover:opacity-100">
          <Icone de={X} tamanho="xs" />
        </button>
      ) : null}
    </Pilula>
  );
}

/**
 * Fechamento · Frente B (U-272): o gênero do substantivo que o selo qualifica. O selo concorda com o registro ao lado
 * ("Lista arquivada", "Espaço arquivado"), como os avisos e as faixas da própria tela já concordavam.
 */
export type GeneroDoSelo = "masculino" | "feminino";

/** O rótulo nos dois gêneros; o que não flexiona ("na lixeira", "pendente", "rascunho") repete o mesmo texto. */
const SEAL_TOKEN: Record<string, { readonly cor: string; readonly fundo: string; readonly rotulo: Readonly<Record<GeneroDoSelo, string>> }> = {
  arquivado: { cor: "var(--cor-selo-arquivado)", fundo: "var(--cor-selo-arquivado-fundo)", rotulo: { masculino: "arquivado", feminino: "arquivada" } },
  naLixeira: { cor: "var(--cor-selo-lixeira)", fundo: "var(--cor-selo-lixeira-fundo)", rotulo: { masculino: "na lixeira", feminino: "na lixeira" } },
  mesclado: { cor: "var(--cor-selo-mesclado)", fundo: "var(--cor-selo-mesclado-fundo)", rotulo: { masculino: "mesclado", feminino: "mesclada" } },
  rascunho: { cor: "var(--cor-selo-rascunho)", fundo: "var(--cor-selo-rascunho-fundo)", rotulo: { masculino: "rascunho", feminino: "rascunho" } },
  pausado: { cor: "var(--cor-selo-pausado)", fundo: "var(--cor-selo-pausado-fundo)", rotulo: { masculino: "pausado", feminino: "pausada" } },
  suspenso: { cor: "var(--cor-selo-pausado)", fundo: "var(--cor-selo-pausado-fundo)", rotulo: { masculino: "suspenso", feminino: "suspensa" } },
  encerrado: { cor: "var(--cor-selo-lixeira)", fundo: "var(--cor-selo-lixeira-fundo)", rotulo: { masculino: "encerrado", feminino: "encerrada" } },
  pendente: { cor: "var(--cor-selo-pendente)", fundo: "var(--cor-selo-pendente-fundo)", rotulo: { masculino: "pendente", feminino: "pendente" } },
  removido: { cor: "var(--cor-selo-rascunho)", fundo: "var(--cor-selo-rascunho-fundo)", rotulo: { masculino: "removido", feminino: "removida" } },
};

/**
 * Fechamento · Frente B (U-272): o texto do selo de um estado, no gênero do registro; `undefined` para `ativo` e para
 * o estado que não tem selo. A árvore usa a mesma palavra no "arquivado" da linha.
 */
export function rotuloDoSelo(state: string, genero: GeneroDoSelo): string | undefined {
  if (state === "ativo") return undefined;
  return SEAL_TOKEN[state]?.rotulo[genero];
}

/**
 * §2 — the record IS this. Rectangular, next to the name, and it only changes
 * by an act. `ativo` renders nothing: a seal on every record is a seal nobody
 * reads.
 *
 * Fechamento · Frente B (U-272): `genero` é obrigatório. O selo escrevia "arquivado" para toda família ("Lista B
 * arquivado", "Habilidade arquivado"); cada chamador diz o gênero do substantivo que a tela usa, e o tipo não deixa um
 * chamador novo esquecer.
 */
export function StateSeal({ state, genero }: { readonly state: string; readonly genero: GeneroDoSelo }) {
  const token = state === "ativo" ? undefined : SEAL_TOKEN[state];
  if (!token) return null;
  return (
    <span
      className="selo"
      style={{ color: token.cor, background: token.fundo, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${token.cor} 20%, transparent)` }}
    >
      {token.rotulo[genero]}
    </span>
  );
}

/**
 * §2 — the record IS LIKE THIS NOW, and it clears itself when the cause ceases.
 * Deliberately a different shape from the seal.
 */
export function ConditionMarker({
  children,
  tone = "neutral",
  title,
}: {
  readonly children: ReactNode;
  readonly tone?: "neutral" | "warning" | "danger";
  readonly title?: string;
}) {
  // Uma caixa colorida, não um ponto: o estado se lê de longe, como uma Tag.
  const cor = tone === "danger" ? "var(--erro)" : tone === "warning" ? "var(--aviso)" : "var(--texto-3)";
  return (
    <Pilula cor={cor} title={title}>
      {children}
    </Pilula>
  );
}

/* ---------------------------------------------------- panel, dialog, toast */

/**
 * Segunda passada · G5 (U-217): o controle que o foco inicial do `useModal` pula (os do cabeçalho do
 * `SidePanel`). Sem outro candidato, o foco vai à raiz do diálogo. O diálogo que não marca nada fica como era.
 */
const SEM_FOCO_INICIAL = { "data-sem-foco-inicial": "" } as const;

/**
 * Fechamento · Frente D5 (U-068, o resto): o ancestral que PRENDE um `fixed` (Lei 2 da DIRECAO-VISUAL). Um `transform`,
 * `filter`, `backdrop-filter`, `perspective`, `contain` de layout ou pintura, `container-type` ou um `will-change` desses
 * num ancestral vira o bloco de contenção do popup: ele se desenha dentro do ancestral e, quando a animação ou a regra
 * acaba, SALTA para a janela (no lugar e no tamanho), o salto que a medida de layout conta. O `SidePanel` em si nasce no
 * tamanho e no lugar finais e não muda depois de aberto (`design/foco-inicial-do-popup.test.tsx`).
 */
export function ancestralQuePrendeOFixo(no: Element): HTMLElement | null {
  for (let atual = no.parentElement; atual && atual !== document.body && atual !== document.documentElement; atual = atual.parentElement) {
    const estilo = getComputedStyle(atual);
    const ligado = (valor: string | undefined) => Boolean(valor) && valor !== "none" && valor !== "normal" && valor !== "auto";
    if (
      ligado(estilo.transform) ||
      ligado(estilo.filter) ||
      ligado(estilo.getPropertyValue("backdrop-filter")) ||
      ligado(estilo.perspective) ||
      ligado(estilo.getPropertyValue("container-type")) ||
      /\b(layout|paint|strict|content)\b/.test(estilo.contain ?? "") ||
      /\b(transform|filter|perspective)\b/.test(estilo.willChange ?? "")
    ) {
      return atual;
    }
  }
  return null;
}

export function SidePanel({
  title,
  nomeAcessivel,
  open,
  onClose,
  children,
  footer,
  wide = false,
  bare = false,
  semRespiro = false,
}: {
  readonly title: string;
  /**
   * O nome do diálogo para o leitor de tela, quando não é o título visível: o popup da Tarefa mostra
   * "Tarefa" no topo (o título dela já é o `<h1>` da ficha, logo abaixo) e se chama pelo título dela.
   */
  readonly nomeAcessivel?: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  /** O conteúdo distribui e rola por conta própria (a Tarefa completa): sem padding nem rolagem aqui. */
  readonly semRespiro?: boolean;
  /**
   * Mantido pela compatibilidade das chamadas: hoje todo popup de conteúdo
   * tem o mesmo tamanho, 80% da tela nos dois eixos, como no CRM-COMPLETO.
   */
  readonly wide?: boolean;
  /** O conteúdo traz o próprio cabeçalho e o botão de fechar. */
  readonly bare?: boolean;
}) {
  const panel = useRef<HTMLElement>(null);
  // Ampliado (o "Ampliar" do cabeçalho): o popup ocupa a janela inteira até ser restaurado (ou fechado).
  const [cheio, setCheio] = useState(false);
  /*
    Presença: fechar deixa o nó por 150ms em `saindo` (véu e superfície somem
    juntos, só opacidade) e só então desmonta. Durante a saída a raiz fica
    `inert`, sem `aria-modal` (o moribundo não conta como diálogo do topo) e
    o foco já voltou ao abridor — `useModal` recebe `open`, não `montado`.
  */
  const { montado, estado } = usePresenca(open);
  const saindo = estado === "saindo";
  /*
    Fechamento · Frente D5 (U-188): o registro inteiro (`semRespiro`: a Tarefa, a conta, a Empresa, o Grupo, a
    Comunidade, o Flow) abre com o foco no PRIMEIRO CONTROLE, de cima para baixo: o ⋯ "Ações" da ficha, não a raiz
    do diálogo (que o leitor de tela anunciava sem nada para fazer) nem o primeiro campo (que pode morar lá embaixo e
    rolaria tudo até ele). O cabeçalho do popup (Ampliar, Fechar) e o gatilho de uma Dica continuam fora da escolha.
  */
  useModal(open, onClose, panel, semRespiro ? "controle" : "campo");
  // U-068 (o resto): em desenvolvimento, o popup que abre preso a um ancestral (Lei 2) avisa no console, com o nó: é o
  // salto de layout que nenhum teste de jsdom enxerga. Em produção não lê nada.
  useEffect(() => {
    if (!open || process.env.NODE_ENV === "production" || !panel.current) return;
    const prende = ancestralQuePrendeOFixo(panel.current);
    if (prende) console.warn("SidePanel: um ancestral prende o popup (Lei 2: transform, filter, contain ou container-type); ele salta quando a regra acaba.", prende);
  }, [open]);
  void wide;
  if (!montado) return null;
  /*
    POPUP DE CONTEÚDO, não gaveta. O registro (Conta, Tarefa, Negócio) abre no
    centro, em 80% da tela nos dois eixos — o mesmo popup do CRM-COMPLETO. A
    altura é FIXA, e não "até o conteúdo": um registro curto abriria uma casca
    de 80% com o rodapé colado no título, e um longo mudaria de tamanho ao
    trocar de aba. Quem chama distribui o conteúdo em colunas; a largura é
    para ser usada.

    Continua `fixed` sem portal: nenhum ancestral pode ter `transform` em
    repouso, senão o popup fica preso dentro dele.
  */
  return (
    <div
      className={cn("fixed inset-0 grid place-items-center", !cheio && "p-4")}
      style={{ zIndex: "var(--z-gaveta)" }}
      data-estado={saindo ? "saindo" : undefined}
      inert={saindo || undefined}
      aria-hidden={saindo || undefined}
    >
      <div className="veu absolute inset-0" onClick={onClose} aria-hidden="true" />
      <aside
        ref={panel}
        role="dialog"
        aria-modal={saindo ? undefined : "true"}
        aria-label={nomeAcessivel ?? title}
        tabIndex={-1}
        className={cn("flutuante surgir relative flex w-full flex-col overflow-hidden", cheio && "rounded-none")}
        style={
          cheio
            ? { maxWidth: "100vw", height: "100vh", maxHeight: "100vh", background: "var(--card)" }
            : {
                maxWidth: "min(var(--popup-w), 96rem)",
                height: "var(--popup-h)",
                maxHeight: "calc(100vh - var(--e-8))",
                background: "var(--card)",
              }
        }
      >
        {bare ? null : (
          <header className="flex shrink-0 items-center justify-between gap-4 px-6 py-4" style={{ borderBottom: "1px solid var(--linha)" }}>
            {/* Segunda passada · G5: o título que corta leva o texto inteiro no `title` (o nome longo de uma conta). */}
            <h2 className="ed-subtitulo min-w-0">
              <TextoTruncado className="truncate">{title}</TextoTruncado>
            </h2>
            <span className="flex shrink-0 items-center gap-1">
              {/* Segunda passada · G5 (U-217): "Tela cheia" tinha quase o nome de "Abrir em página cheia", que sai do
                  popup para outra página. Este só amplia o popup: "Ampliar", e a Dica diz o efeito. O nome muda com o
                  estado ("Restaurar o tamanho"), então o alternador não leva `aria-pressed` (seria dizer duas vezes).
                  Os dois controles do cabeçalho levam `data-sem-foco-inicial`: o foco que o `useModal` põe ao abrir
                  nunca cai neles. No "Ampliar", esse foco abria a Dica sozinho e o primeiro Esc fechava só o balão. */}
              <Dica
                texto={cheio ? "Restaurar o tamanho" : "Ampliar"}
                detalhe={cheio ? "Volta ao tamanho do popup." : "Ocupa a janela inteira, sem sair daqui."}
                textoEhONome
                lado="baixo"
              >
                <button
                  type="button"
                  onClick={() => setCheio((atual) => !atual)}
                  aria-label={cheio ? "Restaurar o tamanho" : "Ampliar"}
                  className="btn-icone btn-icone-nu"
                  {...SEM_FOCO_INICIAL}
                >
                  <Icone de={cheio ? Minimize2 : Maximize2} />
                </button>
              </Dica>
              <button type="button" onClick={onClose} aria-label="Fechar" title="Fechar" className="btn-icone btn-icone-nu" {...SEM_FOCO_INICIAL}>
                <Icone de={X} />
              </button>
            </span>
          </header>
        )}
        <div className={cn("relative min-h-0 flex-1", semRespiro ? "flex flex-col" : "overflow-y-auto", !bare && !semRespiro && "px-6 py-5")}>{children}</div>
        {footer ? (
          <footer className="flex shrink-0 items-center gap-2 px-6 py-4" style={{ borderTop: "1px solid var(--linha)" }}>
            {footer}
          </footer>
        ) : null}
      </aside>
    </div>
  );
}

/**
 * Fechamento · Frente B (U-124): o que o `ConfirmDialog` É para o leitor de tela.
 *
 * - "confirmacao" (o padrão): pede a resposta a um aviso (enviar à lixeira, eliminar, mudar o Status, publicar) e
 *   se anuncia como alerta (`alertdialog`). Toda confirmação destrutiva ou irreversível fica aqui, com campo ou sem.
 * - "formulario": a pessoa preenche ou escolhe (criar, editar, mover, conectar, filtrar). É um `dialog` comum: o
 *   alerta é reservado ao que interrompe para pedir uma decisão, e um formulário anunciado como alerta assusta.
 * - "informativo": um guia, um texto para ler. Também `dialog`.
 *
 * Foco inicial, Esc, Tab preso, véu e rodapé são os mesmos nos três: só o papel muda. Um `ConfirmDialog` com campo
 * declara o modo (`design/modo-do-dialogo.test.tsx` cobra), para a escolha ser feita e não herdada.
 */
export type ModoDoDialogo = "confirmacao" | "formulario" | "informativo";

/**
 * ux-flows.md — one confirmation mechanism in the whole product. `window.confirm`
 * here and a modal there is an inconsistency bug, so this component is the only
 * way a destructive action is confirmed.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  destructive = false,
  confirmDisabledReason,
  confirmCarregando = false,
  onConfirm,
  onCancel,
  footerStart,
  wide = false,
  extraLargo = false,
  focoInicial = "campo",
  semConfirmar = false,
  irreversivel = false,
  modo = "confirmacao",
  children,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  /** Fechamento · Frente B (U-124): o papel do diálogo (`ModoDoDialogo`). Padrão "confirmacao", o `alertdialog` de sempre. */
  readonly modo?: ModoDoDialogo;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly destructive?: boolean;
  /**
   * Segunda passada · G5 (U-264): o gesto NÃO tem volta (eliminar de vez). O confirmar é o vermelho cheio
   * (`dangerSolid`), e não o contornado do destrutivo que se desfaz (enviar à lixeira), que tinha a mesma cara.
   * Implica `destructive`.
   */
  readonly irreversivel?: boolean;
  /** When set, confirming is blocked and this says why. */
  readonly confirmDisabledReason?: string;
  /** Gravação a caminho: o botão vira o spinner e engole o clique (exige `confirmDisabledReason`, «Movendo…»). */
  readonly confirmCarregando?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  /** Ação secundária à esquerda do rodapé — usar Template, por exemplo. */
  readonly footerStart?: ReactNode;
  /** Formulários com seções pedem mais largura que uma confirmação de uma frase. */
  readonly wide?: boolean;
  /** Formulário com uma prévia ao lado (o Novo Grupo): a largura do `--modal-xl`. */
  readonly extraLargo?: boolean;
  /**
   * Onde o foco entra ao abrir. "campo" (padrão, o de hoje): o 1º campo; sem
   * campo, o 1º botão que não é o Fechar (o Cancelar). "confirmar": o botão de
   * confirmar, para Enter confirmar (só em confirmação sem campo; com o
   * confirmar desligado, vale o padrão). A repetição do Enter que abriu o
   * diálogo (a tecla ainda apertada) não confirma: só um Enter novo.
   */
  readonly focoInicial?: "campo" | "confirmar";
  /**
   * O diálogo só informa: o rodapé tem um botão só, o `cancelLabel` ("Fechar"). Dois botões que fazem
   * a mesma coisa (um "Fechar" e um "Cancelar") deixavam a pessoa procurando a diferença.
   */
  readonly semConfirmar?: boolean;
  readonly children?: ReactNode;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  const confirmar = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const { montado, estado } = usePresenca(open);
  const saindo = estado === "saindo";
  // O argumento só muda se a prop mudar: o efeito do `useModal` não reroda quando
  // o `confirmDisabledReason` muda com o diálogo aberto (rerodar devolveria o
  // foco ao abridor no meio).
  useModal(open, onCancel, dialog, focoInicial === "confirmar" ? confirmar : "campo");
  if (!montado) return null;
  return (
    <div
      className="fixed inset-0 grid place-items-center p-4"
      style={{ zIndex: "var(--z-modal)" }}
      data-estado={saindo ? "saindo" : undefined}
      inert={saindo || undefined}
      aria-hidden={saindo || undefined}
    >
      <div className="veu" onClick={onCancel} aria-hidden="true" />
      <div
        ref={dialog}
        role={modo === "confirmacao" ? "alertdialog" : "dialog"}
        aria-modal={saindo ? undefined : "true"}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        onKeyDown={
          focoInicial === "confirmar"
            ? (evento) => {
                // Com o foco no confirmar, o Enter que ABRIU a confirmação, se ainda está
                // apertado, repete no botão (a repetição de tecla do sistema) e confirmaria
                // sem o segundo Enter deliberado que a §12 pede: a repetição não ativa nada.
                if (evento.key === "Enter" && evento.repeat) evento.preventDefault();
              }
            : undefined
        }
        className="flutuante surgir relative flex max-h-[calc(100vh-2rem)] w-full flex-col"
        style={{ maxWidth: extraLargo ? "var(--modal-xl)" : wide ? "var(--modal-lg)" : "var(--modal-sm)" }}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4" style={{ borderBottom: "1px solid var(--linha)" }}>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="ed-subtitulo break-words">
              {title}
            </h2>
            <p id={descriptionId} className="app-base mt-1" style={{ color: "var(--texto-2)" }}>
              {description}
            </p>
          </div>
          {/* Fechar no canto: o X é onde a mão vai primeiro, e Esc nem todo mundo tenta. */}
          <button type="button" onClick={onCancel} aria-label="Fechar" title="Fechar" className="btn-icone btn-icone-nu shrink-0">
            <Icone de={X} />
          </button>
        </div>

        {children ? <div className="relative min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div> : null}

        <div className="flex items-center justify-between gap-2 px-5 py-4" style={{ borderTop: "1px solid var(--linha)" }}>
          <span className="min-w-0">{footerStart}</span>
          <span className="flex shrink-0 items-center gap-2">
            <Button variant={semConfirmar ? "secondary" : "ghost"} onClick={onCancel}>
              {cancelLabel}
            </Button>
            {semConfirmar ? null : (
              <Button
                ref={confirmar}
                variant={irreversivel ? "dangerSolid" : destructive ? "danger" : "primary"}
                onClick={onConfirm}
                disabled={confirmDisabledReason !== undefined}
                carregando={confirmCarregando}
                {...(confirmDisabledReason ? { disabledReason: confirmDisabledReason } : {})}
              >
                {confirmLabel}
              </Button>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export type ToastTone = "success" | "error" | "neutral";

const TOAST_ICON: Record<ToastTone, typeof Check> = {
  success: CheckCircle2,
  error: AlertTriangle,
  neutral: Info,
};

const TOAST_COLOR: Record<ToastTone, string> = {
  success: "var(--sucesso)",
  error: "var(--erro)",
  neutral: "var(--info)",
};

export function Toast({
  tone,
  children,
  onDismiss,
  acao,
}: {
  readonly tone: ToastTone;
  readonly children: ReactNode;
  readonly onDismiss?: () => void;
  /** Uma ação ao lado (Desfazer): o aviso vive mais (`--dur-aviso-longo`). */
  readonly acao?: ReactNode;
}) {
  /*
    Vida do aviso: sucesso e neutro expiram em `--dur-aviso` (8s com ação),
    contados por uma régua de tempo real que o CSS anima e que o ponteiro em
    cima pausa. Erro NÃO expira (WCAG 2.2.1): a pessoa dispensa. A saída é
    `sumir` em 150ms e só então `onDismiss` desmonta. Em movimento reduzido a
    régua chegaria ao fim na hora, então o prazo corre por timer — tempo de
    leitura não é movimento.
  */
  const [saindo, setSaindo] = useState(false);
  const expira = onDismiss !== undefined && tone !== "error";
  const comAcao = acao !== undefined && acao !== null;
  const dispensar = useRef(onDismiss);
  useEffect(() => {
    dispensar.current = onDismiss;
  }, [onDismiss]);
  const fechar = () => {
    if (!dispensar.current) return;
    if (lerDuracao("--dur-1") === 0) dispensar.current();
    else setSaindo(true);
  };
  useEffect(() => {
    if (!saindo) return;
    const timer = setTimeout(() => dispensar.current?.(), lerDuracao("--dur-1"));
    return () => clearTimeout(timer);
  }, [saindo]);
  useEffect(() => {
    if (!expira || !reduzido()) return;
    const timer = setTimeout(() => dispensar.current?.(), lerDuracao(comAcao ? "--dur-aviso-longo" : "--dur-aviso", { medidor: true }));
    return () => clearTimeout(timer);
  }, [expira, comAcao]);
  return (
    <div
      // An error must interrupt the screen reader; a success must not.
      role={tone === "error" ? "alert" : "status"}
      // Sticky: the action that produced it may live far below the fold, and a
      // toast the person cannot see is no feedback at all.
      className="aviso flutuante surgir sticky top-2 z-20 mb-3 flex items-center gap-3 px-4 py-3"
      data-estado={saindo ? "saindo" : undefined}
    >
      <Icone de={TOAST_ICON[tone]} style={{ color: TOAST_COLOR[tone] }} />
      <span className="app-base min-w-0 flex-1" style={{ color: "var(--texto)" }}>
        {children}
      </span>
      {acao}
      {onDismiss ? (
        <button type="button" onClick={fechar} aria-label="Dispensar aviso" className="shrink-0" style={{ color: "var(--texto-4)" }}>
          <Icone de={X} tamanho="xs" />
        </button>
      ) : null}
      {expira ? (
        <span
          className="regua-tempo"
          aria-hidden="true"
          style={{ "--duracao-aviso": comAcao ? "var(--dur-aviso-longo)" : "var(--dur-aviso)" } as CSSProperties}
          onAnimationEnd={(event) => {
            if (event.animationName === "regua-tempo" && !reduzido()) fechar();
          }}
        />
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------- empty / no access */

/** §14 — says WHAT this is and WHAT the next step is. Never a blank area. */
export function EmptyState({
  title,
  hint,
  action,
  icon,
  compact = false,
  nivelDoTitulo,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly action?: ReactNode;
  readonly icon?: ReactNode;
  readonly compact?: boolean;
  /**
   * Terceira passada · P3-1 (r2-trabalho-1-2-01): o vazio que É a página (o link público que não abre mais) tem o
   * título como cabeçalho: `<h1>`, `<h2>` ou `<h3>`, com as mesmas classes (a base zera o tamanho e o peso do
   * cabeçalho). Sem a prop, o título continua um `<p>`, como em todo vazio dentro de uma tela que já tem o seu `h1`.
   */
  readonly nivelDoTitulo?: 1 | 2 | 3;
}) {
  const Titulo = nivelDoTitulo === undefined ? "p" : (`h${nivelDoTitulo}` as const);
  return (
    <div className={cn("estado-vazio flex flex-col items-center justify-center text-center", compact ? "gap-1.5 py-6" : "gap-2 py-10")}>
      {icon ? (
        <span aria-hidden style={{ color: "var(--texto-4)", opacity: 0.6 }}>
          {icon}
        </span>
      ) : null}
      <Titulo className={compact ? "app-base" : "app-md"} style={{ color: "var(--texto-1)" }}>
        {title}
      </Titulo>
      {hint ? (
        <p className="app-meta" style={{ maxWidth: "28rem" }}>
          {hint}
        </p>
      ) : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * §14 — "sem acesso" is NOT an empty state. The distinction has to be visual,
 * because the shape is read before the text: uma caixa fechada com cadeado, e
 * não um vazio centrado.
 */
export function NoAccessState({ what }: { readonly what: string }) {
  return (
    <div className="painel flex items-center gap-3 px-4 py-3">
      <Icone de={Lock} style={{ color: "var(--texto-4)" }} />
      <p className="app-base" style={{ color: "var(--texto-3)" }}>
        {what} · sem acesso
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ action menu */

/** Um item do `ActionMenu`. Só `label` e `onSelect` são obrigatórios. */
export interface ItemDeMenu {
  readonly label: string;
  readonly onSelect: () => void;
  readonly destructive?: boolean;
  /** Desligado (aria-disabled: focável e na navegação por setas), com o porquê embaixo do rótulo. */
  readonly disabledReason?: string;
  /**
   * O porquê do desligado vai só na dica (o `title`) e na descrição do leitor de tela, não em bloco
   * embaixo do rótulo: numa seção de escolhas parecidas (os Status de uma Tarefa), o bloco de cada
   * uma enchia o menu com a mesma frase.
   */
  readonly motivoNaDica?: boolean;
  /** O ícone à esquerda do rótulo (sempre pelo `Icone`, nunca emoji). */
  readonly icone?: LucideIcon;
  /**
   * Uma marca à esquerda do rótulo que não é ícone (o ponto da conexão de um Canal), no lugar do `icone`. É só desenho:
   * o que ela diz tem de estar também no rótulo ou no detalhe.
   */
  readonly marca?: ReactNode;
  /**
   * Item de ESCOLHA: com `true`/`false`, vira `menuitemradio` com
   * `aria-checked`, e o escolhido leva o Check no acento à direita — a marca
   * não é um "✓ " no texto (o rótulo desalinharia dos vizinhos).
   */
  readonly selecionado?: boolean;
  /** Uma linha de apoio embaixo do rótulo, em meta. */
  readonly detalhe?: string;
  /** Abre uma seção nova a partir deste item: um separador e o título dela. */
  readonly secao?: string;
  /** Abre um grupo novo sem título: só o hairline. */
  readonly separador?: boolean;
  /**
   * A chave estável do item. Sem ela vale a posição e o rótulo, e um rótulo
   * que muda com o menu aberto (o contador de uma aba no "Mais") remonta o
   * item e o foco cai no `<body>`.
   */
  readonly chave?: string;
}

/**
 * Terceira passada · P3-4 (U-166): os itens do `ActionMenu` podem vir de uma FUNÇÃO, chamada só com o menu aberto.
 * O ⋯ de cada linha da lente financeira e de cada cartão do Quadro montava a lista inteira a cada desenho da página,
 * com uma pergunta ao domínio por Status (`statusOptionRefusal`, que resolve a configuração da Lista), em centenas de
 * linhas que ninguém abriu. Com a função, a pergunta só acontece quando a pessoa abre aquele ⋯.
 *
 * Duas assinaturas, e a da lista por ÚLTIMO: `ComponentProps<typeof ActionMenu>["items"][number]` (o tipo do item que
 * `cartao-de-negocio.tsx` lê daqui) continua sendo o `ItemDeMenu`. Com um tipo só, a união com a função não teria
 * índice numérico, e esse tipo quebraria.
 */
type PropsDoActionMenu = {
  readonly label?: string;
  /**
   * O que se clica para abrir. Sem isto o gatilho é o "⋯" padrão; com isto,
   * quem chama fornece o conteúdo do botão. Continua sendo UM `<button>`.
   */
  readonly trigger?: ReactNode;
  /**
   * A classe do PRÓPRIO botão do gatilho (ex.: um botão-ícone): sem ela, o
   * conteúdo de `trigger` é que se veste — e um `span.btn-icone` dentro do
   * botão levantaria sozinho no hover.
   */
  readonly gatilhoClassName?: string;
  /** A dica (`title`) do gatilho; sem `trigger`, é o próprio `label`. */
  readonly dica?: string;
  /** Num compositor preso ao pé da tela, o menu não tem para onde descer. */
  readonly abrirParaCima?: boolean;
  /** A borda do gatilho em que o menu se apoia: "fim" (direita, o padrão) ou "inicio". */
  readonly alinhar?: "inicio" | "fim";
  /** Desligado: o gatilho não abre e diz por quê (na dica e ao leitor de tela). */
  readonly desligadoPor?: string;
  /** Classes a mais na lista (ex.: uma largura maior que a mínima, para o texto não quebrar). */
  readonly menuClassName?: string;
};

/** Os itens montados só com o menu aberto (a função não roda com ele fechado). */
export function ActionMenu(props: PropsDoActionMenu & { readonly items: () => ReadonlyArray<ItemDeMenu> }): ReactNode;
export function ActionMenu(props: PropsDoActionMenu & { readonly items: ReadonlyArray<ItemDeMenu> }): ReactNode;
export function ActionMenu({
  label = "Ações",
  trigger,
  items,
  gatilhoClassName,
  dica,
  abrirParaCima = false,
  alinhar = "fim",
  desligadoPor,
  menuClassName,
}: PropsDoActionMenu & { readonly items: ReadonlyArray<ItemDeMenu> | (() => ReadonlyArray<ItemDeMenu>) }): ReactNode {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const gatilho = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const idDoMotivo = useId();
  // Aberto pelo TECLADO, o foco entra no menu (o primeiro item, ou o último
  // pela seta para cima); aberto pelo ponteiro, fica onde está. Os itens
  // desligados ENTRAM na navegação (aria-disabled, não `disabled`): quem usa
  // teclado ou leitor de tela também ouve o porquê.
  const focarAoAbrir = useRef<"primeiro" | "ultimo" | null>(null);
  const itensAtivos = () => [...(menu.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])];
  // Fechar com o foco DENTRO do menu devolve o foco ao gatilho: o item que o
  // tinha desmonta, e o foco cairia no <body> sem aviso. Com o gatilho fora da
  // vista (`semRolar`), devolve o foco sem puxar a tela de volta até ele.
  const fechar = useCallback((semRolar = false) => {
    const dentro = menu.current?.contains(document.activeElement) ?? false;
    setOpen(false);
    if (dentro) gatilho.current?.focus({ preventScroll: semRolar });
  }, []);
  // Chamado sem argumento: igual a sempre.
  useDismiss(root, fechar, open);
  // O menu na camada do topo: inteiro por cima de tudo, vira quando falta
  // janela, segue o gatilho e fecha quando ele sai da vista ou o foco sai.
  const { naCamadaDoTopo, atributos } = useFlutuanteAncorado(menu, {
    aberto: open,
    ancoraRef: gatilho,
    lado: abrirParaCima ? "cima" : "baixo",
    alinhar,
    aoDispensar: (motivo: MotivoDeDispensa) => fechar(motivo === "fora-de-vista"),
  });

  useEffect(() => {
    if (!open || !focarAoAbrir.current) return;
    const lista = itensAtivos();
    (focarAoAbrir.current === "ultimo" ? lista[lista.length - 1] : lista[0])?.focus();
    focarAoAbrir.current = null;
  }, [open]);

  const navegar = (event: React.KeyboardEvent) => {
    const lista = itensAtivos();
    if (lista.length === 0) return;
    const atual = lista.indexOf(document.activeElement as HTMLButtonElement);
    const ir = (i: number) => {
      event.preventDefault();
      lista[(i + lista.length) % lista.length]?.focus();
    };
    if (event.key === "ArrowDown") ir(atual + 1);
    else if (event.key === "ArrowUp") ir(atual < 0 ? -1 : atual - 1);
    else if (event.key === "Home") ir(0);
    else if (event.key === "End") ir(-1);
    else if (event.key === "Tab") setOpen(false);
  };

  const desligado = desligadoPor !== undefined;

  return (
    <div ref={root} className="relative min-w-0">
      <button
        ref={gatilho}
        type="button"
        onClick={(event) => {
          if (desligado) return;
          // `detail === 0`: o clique veio do teclado (Enter/Espaço).
          if (!open && event.detail === 0) focarAoAbrir.current = "primeiro";
          setOpen((current) => !current);
        }}
        onKeyDown={(event) => {
          if (desligado) return;
          if (open) {
            /*
             * Terceira passada · P3-4 (U-026): aberto pelo clique, o foco fica no gatilho, e as setas do menu moram no
             * `ul` (que não é ancestral dele). A seta para baixo ia ao navegador, que rolava a coluna do popup 40 px e
             * levava o ⋯ para baixo do cabeçalho com o foco ainda nele. Agora, como no botão de menu do WAI-ARIA, a
             * seta para baixo e o Home entram no primeiro item; a seta para cima e o End, no último. Sempre com o
             * `preventDefault`: a tecla é do menu, nunca da rolagem.
             */
            if (event.key === "ArrowDown" || event.key === "Home" || event.key === "ArrowUp" || event.key === "End") {
              event.preventDefault();
              const lista = itensAtivos();
              (event.key === "ArrowUp" || event.key === "End" ? lista[lista.length - 1] : lista[0])?.focus();
            }
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            focarAoAbrir.current = event.key === "ArrowUp" ? "ultimo" : "primeiro";
            setOpen(true);
          }
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        aria-disabled={desligado || undefined}
        aria-describedby={desligado ? idDoMotivo : undefined}
        title={desligadoPor ?? dica ?? (trigger ? undefined : label)}
        className={gatilhoClassName ?? (trigger ? "rounded-[var(--r-controle)]" : "btn-icone btn-icone-nu")}
      >
        {trigger ?? <Icone de={Ellipsis} />}
      </button>
      {desligado ? (
        <span id={idDoMotivo} hidden>
          {desligadoPor}
        </span>
      ) : null}
      {open ? (
        <ul
          ref={menu}
          role="menu"
          aria-label={label}
          onKeyDown={navegar}
          data-flutuante="menu"
          {...atributos}
          className={cn(
            "flutuante surgir-rapido min-w-48 p-1",
            naCamadaDoTopo
              ? "flutuante-ancorado"
              : cn("absolute z-30", alinhar === "inicio" ? "left-0" : "right-0", abrirParaCima ? "bottom-full mb-1" : "mt-1"),
            menuClassName,
          )}
        >
          {/* Terceira passada · P3-4 (U-166): a função dos itens só roda aqui, com o menu aberto. */}
          {(typeof items === "function" ? items() : items).map((item, i) => (
            <ItemDoMenu
              key={item.chave ?? `${i}:${item.label}`}
              item={item}
              separar={(item.secao !== undefined || item.separador === true) && i > 0}
              aoEscolher={() => {
                item.onSelect();
                setOpen(false);
                // Antes de o item desmontar. Se a escolha abriu um diálogo, ele
                // toma o foco depois, e ao fechar devolve a este gatilho.
                gatilho.current?.focus();
              }}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ItemDoMenu({ item, separar, aoEscolher }: { readonly item: ItemDeMenu; readonly separar: boolean; readonly aoEscolher: () => void }) {
  const escolha = item.selecionado !== undefined;
  const desligado = item.disabledReason !== undefined;
  const idDoMotivo = useId();
  return (
    <>
      {separar ? <li role="separator" className="item-menu-separador" /> : null}
      {item.secao ? (
        <li role="presentation" aria-hidden="true" className="item-menu-secao app-xs">
          {item.secao}
        </li>
      ) : null}
      <li role="none">
        <button
          type="button"
          role={escolha ? "menuitemradio" : "menuitem"}
          aria-checked={escolha ? item.selecionado : undefined}
          aria-disabled={desligado || undefined}
          aria-describedby={desligado ? idDoMotivo : undefined}
          title={item.disabledReason}
          data-destrutivo={item.destructive ? "true" : undefined}
          onClick={desligado ? undefined : aoEscolher}
          className="item-menu w-full"
        >
          {item.marca ? (
            <span aria-hidden="true" className="flex shrink-0 items-center">
              {item.marca}
            </span>
          ) : item.icone ? (
            <Icone de={item.icone} tamanho="sm" className="shrink-0" />
          ) : null}
          <span className="min-w-0 flex-1">
            {/* Segunda passada · G5 (U-271): o rótulo não quebra até o teto `--item-de-menu-max-w` (o menu cresce até
                ele); passado o teto, quebra, e o item ganha respiro em cima e embaixo (`.item-menu-rotulo`). */}
            <span className="item-menu-rotulo block">{item.label}</span>
            {item.detalhe ? <span className="app-meta block">{item.detalhe}</span> : null}
            {item.disabledReason ? (
              item.motivoNaDica ? (
                // Só na dica: escondido, mas lido como descrição pelo aria-describedby.
                <span id={idDoMotivo} hidden>
                  {item.disabledReason}
                </span>
              ) : (
                // Fora do nome (aria-hidden), mas lido como descrição pelo aria-describedby.
                <span id={idDoMotivo} aria-hidden="true" className="app-meta block">
                  {item.disabledReason}
                </span>
              )
            ) : null}
          </span>
          {item.selecionado ? <Icone de={Check} tamanho="xs" className="shrink-0" style={{ color: "var(--acento)" }} /> : null}
        </button>
      </li>
    </>
  );
}

/* ----------------------------------------------------------------- avatar */

export type ActorKind = "member" | "agent" | "automation" | "integration" | "system";

const ACTOR_TOKEN: Record<
  ActorKind,
  { readonly cor: string; readonly tinta: string; readonly forma: string; readonly rotulo: string }
> = {
  member: { cor: "var(--cor-ator-membro)", tinta: "var(--cor-ator-texto)", forma: "rounded-full", rotulo: "Membro" },
  // B18 — an Agent acting "em nome de" a Member must never be mistaken for the
  // Member. The Agent gets a different SHAPE, not only a different colour.
  agent: { cor: "var(--cor-ator-agente)", tinta: "var(--cor-ator-texto)", forma: "rounded-[var(--r-caixa)]", rotulo: "Agente" },
  automation: { cor: "var(--cor-ator-automacao)", tinta: "var(--cor-ator-texto)", forma: "rounded-[var(--r-caixa)]", rotulo: "Automação" },
  integration: { cor: "var(--cor-ator-integracao)", tinta: "var(--cor-ator-texto)", forma: "rounded-[var(--r-caixa)]", rotulo: "Integração" },
  system: { cor: "var(--cor-ator-sistema)", tinta: "var(--cor-ator-sistema-texto)", forma: "rounded-[var(--r-caixa)]", rotulo: "Sistema" },
};

export function ActorAvatar({
  kind,
  name,
  size = "normal",
  photoFileId,
}: {
  readonly kind: ActorKind;
  readonly name: string;
  readonly size?: "normal" | "grande";
  /** Retrato em `public/membros/<id>.jpg`; sem ele ficam as iniciais. */
  readonly photoFileId?: string;
}) {
  const [falhou, setFalhou] = useState(false);
  const token = ACTOR_TOKEN[kind];
  const lado = size === "grande" ? "var(--avatar-md)" : "var(--avatar-sm)";

  /*
   * Só o Membro ganha retrato. B18 — um Agente não pode ser confundido com a
   * pessoa em nome de quem age, e a forma diferente é o que separa os dois.
   */
  if (kind === "member" && photoFileId && !falhou) {
    return (
      <Image
        src={`/membros/${photoFileId}.jpg`}
        alt={name}
        width={size === "grande" ? 36 : 24}
        height={size === "grande" ? 36 : 24}
        onError={() => setFalhou(true)}
        className="shrink-0 rounded-full object-cover"
        style={{ width: lado, height: lado }}
      />
    );
  }
  // A primeira LETRA de cada palavra: "Demo (acesso de teste)" é "DA", nunca "D(" (WP3, crm-17).
  const initials = name
    .split(/\s+/)
    .map((part) => /[\p{L}\p{N}]/u.exec(part)?.[0]?.toUpperCase() ?? "")
    .filter(Boolean)
    .slice(0, 2)
    .join("");
  return (
    <span
      title={`${name} · ${token.rotulo}`}
      className={cn("grid shrink-0 place-items-center font-semibold", token.forma, size === "grande" ? "app-sm" : "app-xs")}
      style={{ background: token.cor, color: token.tinta, width: lado, height: lado }}
    >
      <span aria-hidden="true">{initials || "?"}</span>
      <span className="sr-only">
        {name}, {token.rotulo}
      </span>
    </span>
  );
}

/* -------------------------------------------------------- rich text editor */

/**
 * A deliberately small rich text editor: bold, italic and list, nothing more.
 * A Comment in this product is a paragraph.
 */
export function RichText({
  value,
  onChange,
  placeholder = "Escreva um comentário",
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly placeholder?: string;
}) {
  const wrap = (before: string, after: string) => onChange(`${value}${before}texto${after}`);
  return (
    <div className="rounded-[var(--r-controle)]" style={{ border: "1px solid var(--linha)", background: "var(--superficie-2)" }}>
      <div className="flex items-center gap-0.5 px-1 py-1" style={{ borderBottom: "1px solid var(--linha)" }}>
        <ToolbarButton label="Negrito" onClick={() => wrap("**", "**")}>
          <strong>N</strong>
        </ToolbarButton>
        <ToolbarButton label="Itálico" onClick={() => wrap("_", "_")}>
          <em>I</em>
        </ToolbarButton>
        <ToolbarButton label="Lista" onClick={() => onChange(`${value}\n- item`)}>
          ≔
        </ToolbarButton>
      </div>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
        placeholder={placeholder}
        aria-label={placeholder}
        className="app-base w-full resize-y bg-transparent px-3 py-2 outline-none"
        style={{ color: "var(--texto)" }}
      />
    </div>
  );
}

function ToolbarButton({ label, onClick, children }: { readonly label: string; readonly onClick: () => void; readonly children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="btn-icone btn-icone-nu app-sm">
      {children}
    </button>
  );
}

/* -------------------------------------------------------- activity timeline */

export interface ActivityEntry {
  readonly id: string;
  readonly at: string;
  readonly actorName: string;
  readonly actorKind: ActorKind;
  /** A6.2 — "em nome de", any actor kind (B18). */
  readonly delegateName?: string;
  readonly action: string;
  readonly before?: string;
  readonly after?: string;
  readonly detail?: string;
}

export function ActivityTimeline({ entries }: { readonly entries: readonly ActivityEntry[] }) {
  if (entries.length === 0) return <EmptyState compact title="Nenhum Registro de Atividade." />;
  return (
    <ol className="pilha-solta">
      {entries.map((entry) => (
        <li key={entry.id} className="item-solto" data-bloco="true" data-estatico="true">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="mt-1.5 shrink-0 rounded-full"
              style={{ width: "0.5rem", height: "0.5rem", background: ACTOR_TOKEN[entry.actorKind].cor }}
            />
            <div className="min-w-0 flex-1">
              <p className="app-base" style={{ color: "var(--texto-1)" }}>
                <span style={{ fontWeight: 500, color: "var(--texto)" }}>{entry.actorName}</span>
                {entry.delegateName ? <span style={{ color: "var(--texto-3)" }}> em nome de {entry.delegateName}</span> : null}{" "}
                {entry.action}
                {!ladoSemValor(entry.before) || !ladoSemValor(entry.after) ? (
                  <span style={{ color: "var(--texto-3)" }}>
                    {" "}
                    {/* Segunda passada · G5: o lado vazio diz "vazio", sem travessão. Fechamento · Frente D5 (U-064, revisão):
                        também o lado que o domínio grava como travessão ("Tags alteradas" de uma Reunião que perdeu as Tags). */}
                    ({textoDoLado(entry.before)} → {textoDoLado(entry.after)})
                  </span>
                ) : null}
              </p>
              <p className="app-meta">
                {entry.at}
                {entry.detail ? ` · ${entry.detail}` : ""}
              </p>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/* --------------------------------------------------- status / stage pickers */

export type StatusCategory = "naoIniciado" | "emAndamento" | "concluido" | "fechado";

export const CATEGORY_COLOR: Record<StatusCategory, string> = {
  naoIniciado: "var(--cor-cat-nao-iniciado)",
  emAndamento: "var(--cor-cat-em-andamento)",
  concluido: "var(--cor-cat-concluido)",
  fechado: "var(--cor-cat-fechado)",
};

export const CATEGORY_LABEL: Record<StatusCategory, string> = {
  naoIniciado: "não iniciado",
  emAndamento: "em andamento",
  concluido: "concluído",
  fechado: "fechado",
};

/**
 * A4.3 — the CATEGORY decides the closing, not the name, so the picker groups
 * by category and never hides it. §10 — a terminal status the List already
 * reproves comes disabled WITH the reason.
 */
export function StatusPicker({
  options,
  value,
  onChange,
  terminalBlockReason,
  readOnly = false,
  readOnlyReason,
  optionBlockReason,
}: {
  readonly options: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly category: StatusCategory;
    readonly color: string;
  }>;
  readonly value: string;
  readonly onChange: (id: string) => void;
  readonly terminalBlockReason?: string;
  readonly readOnly?: boolean;
  readonly readOnlyReason?: string;
  /** Por opção: por que ESTA não pode ser escolhida agora. */
  readonly optionBlockReason?: (optionId: string) => string | undefined;
}) {
  // Um MENU, não uma parede de chips: o Status atual na sua caixa colorida e,
  // ao abrir, as opções na ordem do Conjunto, cada uma com a categoria. As que
  // não podem ser escolhidas continuam na lista e dizem por quê (§11).
  const isTerminal = (category: StatusCategory) => category === "concluido" || category === "fechado";
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // O gatilho continua filho direto da raiz `inline-block` (o vídeo do
  // Financeiro sobe três ancestrais a partir dele).
  const gatilho = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const listId = useId();
  useDismiss(root, () => setOpen(false), open);
  // O foco já está no gatilho (aria-activedescendant): dispensar só fecha.
  const { naCamadaDoTopo, atributos } = useFlutuanteAncorado(painel, {
    aberto: open,
    ancoraRef: gatilho,
    alinhar: "inicio",
    aoDispensar: () => setOpen(false),
  });

  const current = options.find((option) => option.id === value);
  const reasonOf = (option: (typeof options)[number]): string | undefined => {
    if (option.id === value) return undefined;
    if (readOnly) return readOnlyReason || "Somente leitura.";
    const porOpcao = optionBlockReason?.(option.id);
    if (porOpcao !== undefined) return porOpcao;
    if (isTerminal(option.category) && terminalBlockReason !== undefined) return terminalBlockReason;
    return undefined;
  };
  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    if (option.id === value) {
      setOpen(false);
      return;
    }
    if (reasonOf(option) !== undefined) return;
    onChange(option.id);
    setOpen(false);
  };
  // Só as setas rolam a lista (o ponteiro troca a ativa sem rolar).
  const { activeIndex, setActiveIndex, onKeyDown } = useListKeys(open, options.length, choose, (index) =>
    garantirVisivel(lista.current, document.getElementById(`${listId}-${index}`)),
  );
  /*
   * Terceira passada · P3-1 (U-207): o motivo das opções desligadas fica à vista. Quando todas dizem o MESMO motivo
   * (o requisito de saída do Status atual trava as sete da conta a pagar), ele aparece UMA vez, no alto da lista, e
   * cada desligada aponta para ele (`aria-describedby`); com motivos diferentes, cada uma aponta para o seu, num nó
   * escondido fora do botão (o nome da opção não muda: a jornada do Financeiro a acha pelo começo do nome). A
   * desligada leva o cadeado, e o `title` de antes fica (o `.item-menu` desligado não recebe o ponteiro, mas os testes
   * da ficha leem o motivo por ele). A regra de quem trava (liberar "negado") é do domínio e da Lista, não daqui.
   */
  const motivos = options.map((option) => reasonOf(option));
  const desligados = motivos.filter((motivo): motivo is string => motivo !== undefined);
  const motivoComum = desligados.length > 0 && desligados.every((motivo) => motivo === desligados[0]) ? desligados[0] : undefined;
  const idDoMotivoComum = `${listId}-motivo`;

  return (
    <div ref={root} className="relative inline-block">
      <button
        ref={gatilho}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        aria-disabled={readOnly}
        title={readOnly ? readOnlyReason || undefined : "Mudar o Status"}
        onKeyDown={readOnly ? undefined : onKeyDown}
        onClick={readOnly ? undefined : () => setOpen((atual) => !atual)}
        className={cn("flex items-center gap-1.5 rounded-[var(--r-controle)] py-0.5 pl-0.5 pr-1 transition-colors", !readOnly && "hover:bg-[var(--superficie-hover)]")}
      >
        {current ? (
          <Pilula cor={current.color}>{current.name}</Pilula>
        ) : (
          // Fechamento · Frente D5 (U-064): o valor sozinho começa com maiúscula, como "Sem Status" da tabela e da Tarefa pública.
          <span className="app-base" style={{ color: "var(--texto-4)" }}>
            Sem Status
          </span>
        )}
        {!readOnly ? <Icone de={ChevronDown} tamanho="xs" style={{ color: "var(--texto-4)" }} /> : null}
      </button>

      {open ? (
        <div
          ref={painel}
          data-flutuante="menu"
          {...atributos}
          className={cn("flutuante surgir-rapido overflow-hidden", naCamadaDoTopo ? "flutuante-ancorado" : "absolute left-0 z-20 mt-1")}
          style={{ minWidth: "16rem" }}
        >
          {motivoComum !== undefined ? (
            // `w-0 min-w-full`: a nota não entra na largura do painel, que encolhe para caber (uma frase de 85
            // caracteres o levava de 256 a 527 px, medido no Chrome sem janela numa réplica com as regras do painel, no
            // caminho da camada do topo e no da reserva); a lista dá a largura, e a nota quebra linha nela.
            <p id={idDoMotivoComum} className="app-meta w-0 min-w-full shrink-0 px-3 pb-1 pt-2" data-motivo-comum="">
              {motivoComum}
            </p>
          ) : null}
          <ul ref={lista} id={listId} role="listbox" className="relative max-h-72 overflow-y-auto p-1">
            {options.map((option, index) => {
              const reason = motivos[index];
              const selected = option.id === value;
              const idDoMotivo = reason === undefined ? undefined : motivoComum !== undefined ? idDoMotivoComum : `${listId}-${index}-motivo`;
              return (
                <li key={option.id} role="none">
                  <button
                    type="button"
                    role="option"
                    id={`${listId}-${index}`}
                    tabIndex={-1}
                    aria-selected={selected}
                    aria-disabled={reason !== undefined}
                    aria-describedby={idDoMotivo}
                    title={reason}
                    data-highlighted={index === activeIndex ? "" : undefined}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(index)}
                    className={cn("item-menu w-full", reason !== undefined && !selected && "opacity-50")}
                  >
                    <Pilula cor={option.color}>{option.name}</Pilula>
                    <TextoTruncado className="app-meta min-w-0 flex-1 truncate">{CATEGORY_LABEL[option.category]}</TextoTruncado>
                    {selected ? <Icone de={Check} tamanho="xs" style={{ color: "var(--acento)" }} /> : null}
                    {reason !== undefined ? <Icone de={Lock} tamanho="xs" data-cadeado="" style={{ color: "var(--texto-4)" }} /> : null}
                  </button>
                  {reason !== undefined && motivoComum === undefined ? (
                    <span id={idDoMotivo} hidden>
                      {reason}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ hooks */

function useDismiss(ref: React.RefObject<HTMLElement | null>, close: () => void, open = true) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    // Na fase de CAPTURA: um menu aberto dentro de um popup fecha só o menu
    // com Esc — o popup (que escuta na fase de borbulha) não vê a tecla.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Se há uma modal por cima deste menu, o Esc é dela.
      if (!dentroDaModalDoTopo(ref.current)) return;
      event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [ref, close, open]);
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * `aria-modal="true"` promises the screen reader that everything outside is
 * unreachable. Without focus management that promise is a lie.
 * So this moves focus in on open, keeps Tab inside, and gives focus back to
 * whatever opened it — plus Escape to close.
 */
function useModal(
  active: boolean,
  close: () => void,
  ref: React.RefObject<HTMLElement | null>,
  /** "campo": o 1º campo (um formulário). "raiz": o próprio diálogo. "controle"
   *  (Fechamento · Frente D5, U-188): o 1º controle, de cima para baixo, que não
   *  seja o "Fechar" (um registro inteiro, onde o 1º campo pode estar lá embaixo
   *  e rolaria tudo até ele); sem nenhum, a raiz. Um ref: aquele elemento (o
   *  confirmar do `ConfirmDialog`), se ele não estiver desligado; senão, a regra
   *  do "campo". */
  focoInicial: "campo" | "raiz" | "controle" | RefObject<HTMLElement | null> = "campo",
) {
  // `close` costuma ser uma arrow nova a cada render. Ela vive num ref para que
  // o efeito abaixo rode UMA vez por abertura — se rodasse a cada render, cada
  // tecla digitada num campo devolveria o foco ao primeiro focável do diálogo.
  const fechar = useRef(close);
  useEffect(() => {
    fechar.current = close;
  }, [close]);
  useEffect(() => {
    if (!active) return;
    const opener = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () => Array.from(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    // O foco inicial vai para o primeiro campo, se houver; senão para o primeiro
    // focável que não seja o "Fechar" do canto; senão para o próprio diálogo.
    // Segunda passada · G5 (U-217): o que leva `data-sem-foco-inicial` (o cabeçalho
    // do SidePanel) nunca é escolhido; o Tab continua passando por ele.
    // Fechamento · Frente B: o gatilho de uma Dica (o invólucro `[data-dica]`, um
    // BotaoDeIcone) também não. Focado ao abrir, o balão abria sozinho depois da
    // espera e o primeiro Esc fechava só ele, não o diálogo. O Tab que chega a ele
    // continua abrindo a Dica: aí é a pessoa que quer saber o que o ícone faz.
    const foraDoFocoInicial = (el: HTMLElement) => el.hasAttribute("data-sem-foco-inicial") || el.parentElement?.hasAttribute("data-dica") === true;
    const itens = focusables().filter((el) => !foraDoFocoInicial(el));
    const alvo = typeof focoInicial === "object" ? focoInicial.current : null;
    const naoEOFechar = (el: HTMLElement) => el.getAttribute("aria-label") !== "Fechar";
    // Fechamento · Frente D5 (U-188): no "controle", só o que está à vista: nada dentro de um `hidden`, de um `inert`,
    // de um `aria-hidden` ou do corpo de um `<details>` fechado (os Campos recolhidos da ficha), nem um campo oculto.
    const aVista = (el: HTMLElement) =>
      !el.matches("input[type=hidden]") &&
      el.closest('[hidden], [inert], [aria-hidden="true"]') === null &&
      (el.closest("details:not([open])") === null || el.closest("summary") !== null);
    const first =
      alvo && alvo.getAttribute("aria-disabled") !== "true"
        ? alvo
        : focoInicial === "raiz"
          ? undefined
          : focoInicial === "controle"
            ? itens.find((el) => naoEOFechar(el) && aVista(el))
            : (itens.find((el) => el.matches("input, textarea, select, [contenteditable], [role=combobox]")) ?? itens.find(naoEOFechar) ?? itens[0]);
    if (first) first.focus({ preventScroll: true });
    // O controle que não pegou o foco (sem caixa, no navegador) deixa o foco na raiz, nunca fora do diálogo.
    if (!first || (focoInicial === "controle" && !first.contains(document.activeElement))) node?.focus({ preventScroll: true });
    // Só o diálogo MAIS INTERNO responde: o último `aria-modal` na ordem do
    // documento (um ConfirmDialog dentro do popup vem depois dele). A ordem de
    // montagem não serve — efeitos de filhos rodam antes dos de pais.
    const noTopo = () => {
      const abertos = document.querySelectorAll('[aria-modal="true"]');
      return abertos[abertos.length - 1] === node;
    };
    const onKey = (event: KeyboardEvent) => {
      if (!noTopo()) return;
      if (event.key === "Escape") {
        // Terceira passada · P3-1 (U-088): o Esc que um filho já tratou (`preventDefault`: a lista do seletor de
        // registro que fecha, a busca que se apaga, a menção que some) é dele, e o diálogo fica. O `stopPropagation`
        // do filho não segura este ouvinte: no navegador o React escuta no MESMO `document` (o App Router hidrata
        // na raiz), e o ouvinte dele, registrado antes, roda primeiro. Sem `preventDefault`, tudo como antes.
        if (event.defaultPrevented) return;
        fechar.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      const first = items[0];
      const last = items.at(-1);
      if (!first || !last) return;
      // Do próprio diálogo (foco na raiz), Tab vai ao primeiro e Shift+Tab ao último.
      if (document.activeElement === node) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [active, ref, focoInicial]);
}

/**
 * Arrow-key navigation for a popup list. The handler is attached to the
 * TRIGGER, not to `document`: focus stays on the trigger (that is what
 * `aria-activedescendant` is for).
 *
 * `aoNavegar` roda SÓ quando a tecla troca a ativa (setas, Home, End), no
 * próprio manipulador: o nó da opção já existe, com o id estável. O
 * `setActiveIndex` do ponteiro (o `onMouseEnter`) nunca o chama, então passar
 * o ponteiro sobre a opção cortada na borda não rola a lista sob ele.
 */
function useListKeys(
  open: boolean,
  count: number,
  onChoose: (index: number) => void,
  aoNavegar?: (index: number) => void,
): {
  readonly activeIndex: number;
  readonly setActiveIndex: (index: number) => void;
  readonly onKeyDown: (event: React.KeyboardEvent) => void;
} {
  // Derived during render: an effect that only mirrors `open` into state would
  // cause a cascading render for nothing. A lista que encolheu (a busca filtrou)
  // nunca deixa o destaque fora dela.
  const [highlight, setHighlight] = useState({ forOpen: false, index: 0 });
  const activeIndex = highlight.forOpen === open ? Math.min(highlight.index, Math.max(0, count - 1)) : 0;
  const put = (index: number) => setHighlight({ forOpen: open, index });
  const irPeloTeclado = (index: number) => {
    put(index);
    aoNavegar?.(index);
  };

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      irPeloTeclado(count === 0 ? 0 : (activeIndex + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      irPeloTeclado(count === 0 ? 0 : (activeIndex - 1 + count) % count);
    } else if (event.key === "Home") {
      event.preventDefault();
      irPeloTeclado(0);
    } else if (event.key === "End") {
      event.preventDefault();
      irPeloTeclado(Math.max(0, count - 1));
    } else if (event.key === "Enter" || event.key === " ") {
      if (count === 0) return;
      event.preventDefault();
      onChoose(activeIndex);
    }
  };

  return { activeIndex, setActiveIndex: put, onKeyDown };
}

/* ------------------------------------------------------------------ toggle */

/**
 * Interruptor. É um `<button role="switch">`, não uma caixa de seleção: a caixa
 * diz "vou marcar isto ao salvar", o interruptor diz "isto muda agora".
 */
export function Toggle({
  checked,
  onChange,
  labelledBy,
  describedBy,
  disabled,
}: {
  readonly checked: boolean;
  readonly onChange: (next: boolean) => void;
  readonly labelledBy: string;
  readonly describedBy?: string;
  readonly disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      {...(describedBy ? { "aria-describedby": describedBy } : {})}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="chave"
    >
      <span aria-hidden="true" className="chave-polegar" />
    </button>
  );
}

/* ------------------------------------------------------- linha de ajuste */

/**
 * Uma configuração que se lê fechada e se ajusta aberta: título, o valor
 * vigente por extenso, e o conteúdo que aparece ao expandir.
 */
export function SettingRow({
  icon,
  title,
  value,
  children,
}: {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly value: string;
  readonly children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className="painel">
      <button
        type="button"
        onClick={() => children && setOpen((current) => !current)}
        aria-expanded={children ? open : undefined}
        aria-controls={children ? panelId : undefined}
        disabled={!children}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left disabled:cursor-default"
      >
        {icon ? (
          <span
            className="grid shrink-0 place-items-center rounded-[var(--r-controle)]"
            style={{ width: "var(--controle-h-sm)", height: "var(--controle-h-sm)", background: "var(--superficie-3)", color: "var(--texto-3)" }}
          >
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="app-base block" style={{ color: "var(--texto)" }}>
            {title}
          </span>
          <TextoTruncado className="app-meta block truncate">{value}</TextoTruncado>
        </span>
        {children ? (
          <span className="seta-recolhe" data-aberto={open ? "true" : "false"}>
            <Icone de={ChevronDown} tamanho="xs" style={{ color: "var(--texto-4)", transform: "rotate(-90deg)" }} />
          </span>
        ) : null}
      </button>
      {children && open ? (
        <div id={panelId} className="px-3 py-3" style={{ borderTop: "1px solid var(--linha)" }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------------------------- painéis de ficha */

/**
 * Bloco de uma ficha: um título curto, a contagem e o conteúdo. A ficha do
 * Contato, a do Negócio e a da Empresa têm o mesmo esqueleto.
 */
export function RecordPanel({
  title,
  icon,
  count,
  action,
  defaultOpen = true,
  children,
}: {
  readonly title: string;
  /** O ícone identifica a caixa antes de a pessoa ler o título. */
  readonly icon?: ReactNode;
  readonly count?: number;
  readonly action?: ReactNode;
  /** Caixa auxiliar começa fechada; a principal, aberta. */
  readonly defaultOpen?: boolean;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section className="painel min-w-0">
      <div className="flex items-center gap-2 pr-2">
        <h2 className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => setOpen((atual) => !atual)}
            aria-expanded={open}
            aria-controls={bodyId}
            className="flex w-full items-center gap-2 px-4 py-3 text-left"
          >
            {icon ? (
              <span className="shrink-0" style={{ color: "var(--acento)" }}>
                {icon}
              </span>
            ) : null}
            <span className="app-md min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
              {title}
              {/* Fechamento · Frente D5 (U-064): o número em pt-BR ("1.234"), como nas outras contagens do sistema. */}
              {count !== undefined ? <span className="app-meta app-numero"> {numeroNaTela(count)}</span> : null}
            </span>
            {action ? null : <Icone de={open ? ChevronUp : ChevronDown} tamanho="xs" style={{ color: "var(--texto-4)" }} />}
          </button>
        </h2>
        {/* A ação fica FORA do botão que abre e fecha: um link dentro de um
            botão não é clicável de forma confiável. */}
        {action ? <span className="shrink-0">{action}</span> : null}
        {/* WP6a (U-130): com ação, a seta vai para a PONTA, depois dela (ficava
            no meio, entre o título e a ação). Só para o ponteiro: o teclado e o
            leitor de tela abrem e fecham pelo título, que tem o aria-expanded. */}
        {action ? (
          <span aria-hidden="true" className="grid shrink-0 cursor-pointer place-items-center px-1" onClick={() => setOpen((atual) => !atual)}>
            <Icone de={open ? ChevronUp : ChevronDown} tamanho="xs" style={{ color: "var(--texto-4)" }} />
          </span>
        ) : null}
      </div>
      {open ? (
        <div id={bodyId} className="px-4 py-3" style={{ borderTop: "1px solid var(--linha)" }}>
          {children}
        </div>
      ) : null}
    </section>
  );
}

/**
 * Uma linha rótulo→valor dentro de um `RecordPanel`. Na ficha o valor QUEBRA
 * linha em vez de cortar (WP5 do pente fino): um nome longo, um e-mail ou um
 * link inteiros, sem reticências nem `title` para adivinhar o resto.
 */
export function RecordRow({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="app-meta shrink-0">{label}</dt>
      <dd className="app-base min-w-0 text-right [overflow-wrap:anywhere]" style={{ color: "var(--texto)" }}>
        {children}
      </dd>
    </div>
  );
}
