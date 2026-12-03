"use client";

/**
 * Uma linha da árvore do painel (Estrutura, Meus negócios e Sessões de Chat):
 * seta, link, «+» e «⋯». Saiu de `app-shell.tsx` em 10-13, quando a linha ganhou
 * o arrastar e a casca passou do tamanho que o arquivo aguenta.
 *
 * O arrastar é só props: quem decide o gesto é `useArrastarNaArvore`
 * (`arrastar-na-arvore.ts`); a linha aplica os eventos, o cursor, a origem a 60%
 * e o realce da zona (UI-SPEC S1, A1, A10-bis).
 *
 * WP2 (o pente fino da casca):
 *  - o NOME é `TextoTruncado`: o `title` com o nome inteiro só quando corta
 *    ("Contas a pagar" e "Contas a receber" ficavam iguais, "Contas a ...");
 *  - o «+» e o «⋯» NÃO RESERVAM LARGURA em repouso (`.arvore-acao`, em
 *    `componentes.css`): eram 56 px invisíveis em toda linha, e o nome cortava
 *    com espaço sobrando. Aparecem no hover, no foco do teclado, com o menu
 *    aberto e sempre em tela sem hover;
 *  - o ÍCONE mora numa caixa fixa do tamanho do `--icone-xs` (o quadrado de cor
 *    do Espaço inclusive): nunca encolhe com o nome longo e todos os nomes do
 *    mesmo nível começam na mesma coluna;
 *  - o cadeado é o `Icone` do sistema com o texto em `sr-only` ("Lista
 *    privada"), não um `aria-label` num desenho;
 *  - um «+» que só teria UM item ("Tarefa" numa Lista, "Lista" numa Subpasta)
 *    é um botão direto ("Criar Tarefa em …"), não um menu de uma linha.
 *
 * Segunda passada (U-004): a árvore tem UM ponto de Tab (`useFocoUnicoNaArvore`,
 * no fim deste arquivo). Só a linha da vez entra na ordem de Tab, com o «+» e o
 * «⋯» dela; as setas andam entre as linhas (para cima e para baixo, Home e End),
 * a seta para a direita abre (ou desce ao primeiro filho) e a para a esquerda
 * recolhe (ou sobe ao pai). A seta de recolher sai do Tab: quem usa o teclado
 * recolhe pelas setas, e o clique nela continua valendo. Antes eram três ou
 * quatro paradas por linha, e a tela ficava a centenas de Tabs. Na linha sem
 * nome com link (o Espaço e a Pasta do Convidado), a seta é o alvo da linha:
 * entra no rodízio e anda pelas setas como o nome andaria (revisão do U-004).
 *
 * O nome completo aparece no `title` do link ao passar o mouse (relato de 23/11, Bug 3: a
 * barra corta o nome com reticências), e a barra se alarga pela alça
 * (`alca-do-painel.tsx`). O `TextoTruncado` de dentro põe o dele só quando corta; o do link
 * vale sempre (a Lista e o Documento o têm testado), e os dois dizem o mesmo nome.
 */

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from "react";
import { ChevronRight, Ellipsis, Lock, Plus, type LucideIcon } from "lucide-react";
import type { Id } from "@n1/dominio/types";
import { ActionMenu, Icone, rotuloDoSelo, TextoTruncado, type GeneroDoSelo } from "./ui";
import { marcarSeMuda } from "./navegacao";
import type { PropsDeArrasto } from "./arrastar-na-arvore";

/**
 * As classes do invólucro do «+» e do «⋯»: escondidos sem hover nem foco quando há ponteiro (A7), sem largura em repouso (WP2).
 * Com o foco no nome da linha (U-004), aparecem: o Tab seguinte vai a eles.
 */
const ACAO_DA_LINHA =
  "arvore-acao shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/linha:opacity-100 group-focus-within/linha:opacity-100 [@media(hover:none)]:opacity-100";

/** O gatilho de menu da linha: o quadrado de 24 px do sistema, como o «+» direto. */
const GATILHO_DA_LINHA = "btn-icone btn-icone-nu btn-icone-xs";

export function TreeRow({
  depth,
  label,
  icon,
  href,
  open,
  onToggle,
  hasChildren,
  privateContainer,
  rotuloPrivado,
  arquivado,
  active,
  atual,
  creatable,
  menu,
  no,
  arrastar,
  salvando,
  nomeSemLink = "inerte",
}: {
  readonly depth: number;
  readonly label: string;
  /** O ícone (um `Icone` xs) ou o quadrado de cor do Espaço; `null` deixa só o lugar dele (a Sessão de Chat). */
  readonly icon: React.ReactNode;
  readonly href?: string;
  /** O id do contêiner da linha: o link ganha `arvore-no-{id}`, onde o foco volta depois de mover. */
  readonly no?: Id;
  readonly open?: boolean;
  readonly onToggle?: () => void;
  readonly hasChildren: boolean;
  readonly privateContainer?: boolean;
  /** O que o leitor de tela ouve depois do nome quando a linha é privada ("Lista privada"). */
  readonly rotuloPrivado?: string;
  /**
   * Fechamento · Frente B (U-272): a linha é de um contêiner arquivado, e este é o gênero do nome dele ("Espaço
   * arquivado", "Lista arquivada"). Antes era um sim ou não, e a palavra saía sempre no masculino.
   */
  readonly arquivado?: GeneroDoSelo;
  /** Realce de "estou aqui": a própria tela, ou a Lista da Tarefa aberta em página cheia. */
  readonly active?: boolean;
  /** A linha É a página aberta (`aria-current="page"`); sem isto, o realce é só visual. */
  readonly atual?: boolean;
  /** O que este contêiner aceita dentro dele (A3). Vazio esconde o "+"; um item só vira botão direto. */
  readonly creatable?: ReadonlyArray<{ readonly label: string; readonly onSelect: () => void }>;
  /** Ações sobre a própria linha. Vazio esconde o "⋯". */
  readonly menu?: ReadonlyArray<{
    readonly label: string;
    readonly onSelect: () => void;
    readonly destructive?: boolean;
    /** Desligado, com o motivo embaixo do rótulo (o `ActionMenu` desenha). */
    readonly disabledReason?: string;
    /** Abre um grupo novo sem título (a destrutiva no fim do menu). */
    readonly separador?: boolean;
    /** O ícone à esquerda do rótulo (U-043: todo item do ⋯ da Estrutura tem o dele, como no ⋯ do cabeçalho). */
    readonly icone?: LucideIcon;
  }>;
  /** O gesto de arrastar (só as linhas da Estrutura; o Convidado não recebe). */
  readonly arrastar?: PropsDeArrasto;
  /**
   * D-15 — o contêiner aparece na hora (D-13), mas o servidor ainda não devolveu o
   * id verdadeiro: a linha é só o nome, sem link, sem «+», sem «⋯» e sem arrastar.
   * `aria-busy` e o `title` dizem o estado (não é só a cor); ao confirmar, a linha
   * volta a ser a de sempre.
   */
  readonly salvando?: boolean;
  /**
   * Segunda passada (U-243): sem `href`, o nome é o do ancestral só de navegação (B38e: inerte, `aria-disabled`,
   * com a dica de que é só navegação), ou um rótulo comum ("rotulo": a pasta do Chat, que abre e fecha pela
   * seta; ela levava a dica de navegação no lugar do nome).
   */
  readonly nomeSemLink?: "inerte" | "rotulo";
}) {
  const content = (
    <>
      {/* A caixa do ícone tem o tamanho do token: o desenho nunca encolhe com o nome e os nomes alinham. */}
      <span className="grid shrink-0 place-items-center" style={{ width: "var(--icone-xs)", height: "var(--icone-xs)" }} aria-hidden="true">
        {icon}
      </span>
      <TextoTruncado>{label}</TextoTruncado>
      {privateContainer ? (
        <>
          <Icone de={Lock} tamanho="xs" style={{ color: "var(--texto-3)" }} />
          <span className="sr-only">{`, ${rotuloPrivado ?? "privado"}`}</span>
        </>
      ) : null}
      {arquivado ? (
        <span className="app-meta shrink-0" style={{ color: "var(--aviso)" }}>
          {rotuloDoSelo("arquivado", arquivado)}
        </span>
      ) : null}
    </>
  );

  // Linha salvando: nada do que leva ou mexe num id que o servidor pode não ter.
  const zona = salvando ? null : (arrastar?.zona ?? null);
  const arrastavel = !salvando && arrastar?.arrastavel === true;
  const gesto = salvando ? undefined : arrastar;
  const criar = !salvando && creatable && creatable.length > 0 ? creatable : null;
  const unico = criar?.length === 1 ? criar[0] : undefined;

  return (
    <div
      className="arvore-linha group/linha relative flex items-center"
      // U-004: a linha se diz para o foco único da árvore (a chave é o contêiner, ou o endereço, ou o nome).
      data-linha-da-arvore=""
      data-chave-da-linha={no ?? href ?? label}
      {...(gesto
        ? {
            onDragOver: gesto.onDragOver,
            onDrop: gesto.onDrop,
            onDragEnd: gesto.onDragEnd,
            ...(arrastavel ? { draggable: true, onDragStart: gesto.onDragStart } : {}),
            "data-soltura": zona ?? undefined,
          }
        : {})}
      style={{
        // A linha tem a altura das telas do painel (Início, Notificações…): as ações de 24 px cabem nela sem mexer em nada.
        minHeight: "var(--item-nav-h)",
        // Origem a 60%; o alvo «dentro» ganha fundo e contorno interno (UI-SPEC S1, A1).
        opacity: gesto?.origem ? 0.6 : undefined,
        cursor: arrastavel ? (gesto?.origem ? "grabbing" : "grab") : undefined,
        ...(zona === "dentro"
          ? { background: "var(--acento-lavado)", boxShadow: "inset 0 0 0 1px var(--linha-acento)", borderRadius: "var(--r-controle)" }
          : {}),
      }}
    >
      {hasChildren && onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={open ? `Recolher ${label}` : `Expandir ${label}`}
          aria-expanded={open}
          data-seta-da-linha=""
          // Alvo de 24px: a seta desenhada tem 14px, e mirar nela erra para o
          // link ao lado, que navega em vez de recolher.
          className="grid size-6 shrink-0 place-items-center rounded-[var(--r-controle)] text-[var(--texto-4)] transition-colors hover:bg-[var(--superficie-hover)] hover:text-[var(--texto)]"
          style={{ marginLeft: `${depth * 12}px` }}
        >
          <Icone de={ChevronRight} tamanho="xs" className="seta-recolhe" data-aberto={open ? "true" : "false"} />
        </button>
      ) : (
        <span className="w-6 shrink-0" style={{ marginLeft: `${depth * 12}px` }} />
      )}
      {salvando ? (
        // D-15 — salvando: sem `href`, o nome só informa. Não usa o `title` do
        // Convidado (aquele diz que a linha é só de navegação).
        <span
          aria-busy="true"
          title="Salvando…"
          className="app-base flex min-w-0 flex-1 cursor-default items-center gap-2 px-2"
          style={{ color: "var(--texto-4)" }}
        >
          {content}
          <span className="sr-only">Salvando…</span>
        </span>
      ) : href ? (
        <Link
          href={href}
          {...(no ? { id: `arvore-no-${no}` } : {})}
          // A10-bis — a âncora não se arrasta: o navegador arrastaria a URL em vez da linha.
          draggable={false}
          title={label}
          data-alvo-da-linha=""
          onNavigate={() => marcarSeMuda(href)}
          aria-current={atual ? "page" : undefined}
          data-ativo={active ? "true" : undefined}
          className={`app-base flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-[var(--r-controle)] px-2 transition-colors ${arrastavel ? "cursor-grab" : ""} ${
            active ? "bg-[var(--acento-lavado)] font-medium text-[var(--texto)]" : "text-[var(--texto-2)] hover:bg-[var(--superficie-hover)] hover:text-[var(--texto)]"
          }`}
        >
          {content}
        </Link>
      ) : nomeSemLink === "rotulo" ? (
        // U-243: um rótulo comum (a pasta do Chat): nem link, nem inerte; o nome cortado tem o inteiro no title.
        <span className="app-base flex min-w-0 flex-1 items-center gap-2 px-2 text-[var(--texto-2)]">{content}</span>
      ) : (
        // B38e — the ancestor name exists ONLY for navigation: inert, never a
        // clickable element that does nothing (PADROES §11).
        // O recuo já veio do espaçador ao lado: repeti-lo aqui empurrava o
        // nome inerte 14px para a direita dos irmãos com link.
        <span
          aria-disabled="true"
          title={`${label} · nome exibido apenas para navegação.`}
          className="app-base flex min-w-0 flex-1 cursor-default items-center gap-2 px-2 text-[var(--texto-4)]"
        >
          {content}
        </span>
      )}
      {criar ? (
        // Aparece no hover e no foco do teclado: um controle que só existe sob
        // o ponteiro é um controle que o teclado não tem. Em aparelho sem hover
        // (toque) fica sempre à vista, senão o menu é inalcançável (A7).
        <span className={ACAO_DA_LINHA}>
          {unico ? (
            // O mesmo quadrado e a mesma dica (`title`) do «⋯» ao lado: a árvore tem uma linha dessas por Lista,
            // e uma `Dica` em cada uma pesaria a cada desenho da árvore sem dizer nada a mais.
            <button
              type="button"
              aria-label={`Criar ${unico.label} em ${label}`}
              title={`Criar ${unico.label} em ${label}`}
              onClick={unico.onSelect}
              className={GATILHO_DA_LINHA}
            >
              <Icone de={Plus} tamanho="xs" />
            </button>
          ) : (
            <ActionMenu
              label={`Criar dentro de ${label}`}
              dica={`Criar dentro de ${label}`}
              gatilhoClassName={GATILHO_DA_LINHA}
              trigger={<Icone de={Plus} tamanho="xs" />}
              items={criar.map((item) => ({ label: item.label, onSelect: item.onSelect }))}
            />
          )}
        </span>
      ) : null}
      {!salvando && menu && menu.length > 0 ? (
        <span className={ACAO_DA_LINHA}>
          <ActionMenu
            label={`Ações de ${label}`}
            dica={`Ações de ${label}`}
            gatilhoClassName={GATILHO_DA_LINHA}
            trigger={<Icone de={Ellipsis} tamanho="xs" />}
            items={menu}
          />
        </span>
      ) : null}
      {/* A linha de inserção «antes/depois»: 2px do recuo do rótulo à borda direita, sem pegar o ponteiro (UI-SPEC S1, A1). */}
      {zona === "antes" || zona === "depois" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute"
          style={{
            left: `${depth * 12 + 24}px`,
            right: 0,
            height: "2px",
            background: "var(--acento)",
            ...(zona === "antes" ? { top: 0 } : { bottom: 0 }),
          }}
        />
      ) : null}
    </div>
  );
}

/* ── Segunda passada · G4: o foco único da árvore (U-004) ────────────────── */

const LINHA = "[data-linha-da-arvore]";

/**
 * As peças de uma linha, pelos filhos diretos (sem seletor: a árvore redistribui a cada desenho, e o
 * `querySelector` com `:scope` custa caro no jsdom e não ganha nada no navegador): o nome com link, a seta
 * de recolher e os gatilhos do «+» e do «⋯» (o «+» direto, ou o botão do `ActionMenu`; nunca os itens do
 * menu aberto).
 */
function pecasDaLinha(linha: HTMLElement): { readonly nome: HTMLElement | null; readonly seta: HTMLElement | null; readonly acoes: HTMLElement[] } {
  let nome: HTMLElement | null = null;
  let seta: HTMLElement | null = null;
  const acoes: HTMLElement[] = [];
  for (const filho of linha.children) {
    if (!(filho instanceof HTMLElement)) continue;
    if (filho.hasAttribute("data-alvo-da-linha")) nome = filho;
    else if (filho.hasAttribute("data-seta-da-linha")) seta = filho;
    else if (filho.classList.contains("arvore-acao")) {
      const primeiro = filho.firstElementChild;
      if (primeiro instanceof HTMLButtonElement) acoes.push(primeiro);
      else if (primeiro?.firstElementChild instanceof HTMLButtonElement) acoes.push(primeiro.firstElementChild);
    }
  }
  return { nome, seta, acoes };
}

/**
 * O alvo de uma linha no Tab e nas setas: o nome com link; sem ele, a seta de recolher (revisão do U-004: o
 * Espaço e a Pasta do Convidado não têm link, e a seta fora do Tab os deixava sem teclado nenhum). `null` na
 * linha que não tem nenhum dos dois (a salvando sem filhos, a inerte sem filhos).
 */
function alvoDaLinha(pecas: { readonly nome: HTMLElement | null; readonly seta: HTMLElement | null }): HTMLElement | null {
  return pecas.nome ?? pecas.seta;
}

/** As linhas que recebem foco (as que têm um alvo: o nome com link ou, sem ele, a seta), na ordem do documento. */
function linhasComFoco(raiz: HTMLElement): HTMLElement[] {
  return [...raiz.querySelectorAll<HTMLElement>(LINHA)].filter((linha) => alvoDaLinha(pecasDaLinha(linha)) !== null);
}

/**
 * Distribui o `tabindex` da árvore: só a linha da vez (a de `chave`; sem ela, a
 * da página aberta, a acesa ou a primeira) fica na ordem de Tab, com o «+» e o
 * «⋯» dela; as outras linhas saem (-1, ainda focáveis por código e pelo
 * clique). A seta sai sempre que a linha tem nome com link; na linha sem ele, a
 * seta É o alvo e entra no rodízio como o nome entraria. Devolve a chave da
 * linha da vez.
 */
export function distribuirOFocoDaArvore(raiz: HTMLElement, chave: string | null): string | null {
  const linhas = [...raiz.querySelectorAll<HTMLElement>(LINHA)].map((linha) => ({ linha, ...pecasDaLinha(linha) }));
  const comFoco = linhas.filter((l) => alvoDaLinha(l) !== null);
  const daVez =
    (chave === null ? undefined : comFoco.find((l) => l.linha.dataset.chaveDaLinha === chave)) ??
    comFoco.find((l) => l.nome?.getAttribute("aria-current") === "page") ??
    comFoco.find((l) => l.nome?.getAttribute("data-ativo") === "true") ??
    comFoco[0];
  for (const { linha, nome, seta, acoes } of linhas) {
    const indice = linha === daVez?.linha ? 0 : -1;
    const alvo = nome ?? seta;
    for (const peca of alvo ? [alvo, ...acoes] : acoes) {
      if (peca.getAttribute("tabindex") !== String(indice)) peca.tabIndex = indice;
    }
    if (nome && seta && seta.getAttribute("tabindex") !== "-1") seta.tabIndex = -1;
  }
  return daVez?.linha.dataset.chaveDaLinha ?? null;
}

/** Leva o foco ao alvo de uma linha (o nome com link ou, sem ele, a seta). */
function focarLinha(linha: HTMLElement | undefined): void {
  if (linha) alvoDaLinha(pecasDaLinha(linha))?.focus();
}

/**
 * As teclas da árvore, com o foco no ALVO de uma linha (o nome com link ou, na
 * linha sem ele, a seta; o padrão de árvore do WAI-ARIA): para baixo e para
 * cima andam entre as linhas à vista; Home e End vão às pontas; a seta para a
 * direita abre a linha recolhida (aberta, desce ao primeiro filho) e a para a
 * esquerda recolhe a aberta (recolhida ou sem filhos, sobe ao pai). Na seta,
 * Enter e Espaço alternam pelo clique do próprio botão. Devolve `true` quando a
 * tecla era da árvore.
 */
export function teclarNaArvore(raiz: HTMLElement, alvo: EventTarget | null, tecla: string): boolean {
  if (!(alvo instanceof HTMLElement) || !alvo.matches("[data-alvo-da-linha], [data-seta-da-linha]")) return false;
  const linha = alvo.parentElement?.closest<HTMLElement>(LINHA);
  if (!linha || !raiz.contains(linha)) return false;
  const pecas = pecasDaLinha(linha);
  // A seta só responde às teclas na linha sem nome com link (onde ela é o alvo); com link, quem anda é o nome.
  if (alvo !== alvoDaLinha(pecas)) return false;
  const linhas = linhasComFoco(raiz);
  const posicao = linhas.indexOf(linha);
  const seta = pecas.seta;
  const item = linha.closest("li");
  switch (tecla) {
    case "ArrowDown":
      focarLinha(linhas[posicao + 1]);
      return true;
    case "ArrowUp":
      focarLinha(linhas[posicao - 1]);
      return true;
    case "Home":
      focarLinha(linhas[0]);
      return true;
    case "End":
      focarLinha(linhas[linhas.length - 1]);
      return true;
    case "ArrowRight": {
      if (seta?.getAttribute("aria-expanded") === "false") {
        seta.click();
        return true;
      }
      const seguinte = linhas[posicao + 1];
      if (seta && seguinte && item?.contains(seguinte)) focarLinha(seguinte);
      return true;
    }
    case "ArrowLeft": {
      if (seta?.getAttribute("aria-expanded") === "true") {
        seta.click();
        return true;
      }
      const itemDoPai = item?.parentElement?.closest("li");
      const pai = itemDoPai ? [...itemDoPai.children].find((filho): filho is HTMLElement => filho instanceof HTMLElement && filho.hasAttribute("data-linha-da-arvore")) : undefined;
      if (pai && raiz.contains(pai)) focarLinha(pai);
      return true;
    }
    default:
      return false;
  }
}

/** A marca da `<ul>` de fora de uma árvore com foco único: onde se procuram as linhas pela chave. */
const RAIZ = "[data-arvore-com-foco-unico]";

/** A linha de uma árvore com foco único pela chave dela (`data-chave-da-linha`: o contêiner, o endereço ou o nome). */
function linhaPelaChave(chave: string): HTMLElement | undefined {
  for (const raiz of document.querySelectorAll<HTMLElement>(RAIZ)) {
    const linha = [...raiz.querySelectorAll<HTMLElement>(LINHA)].find((candidata) => candidata.dataset.chaveDaLinha === chave);
    if (linha) return linha;
  }
  return undefined;
}

/**
 * Revisão do U-043 — a linha para onde o foco vai quando a linha `chave` sai da
 * árvore no mesmo gesto que tinha o foco nela (Arquivar e Enviar à lixeira pelo
 * ⋯): a seguinte à vista que não mora dentro dela (os filhos saem junto); sem
 * ela, a anterior. Lida ANTES do gesto, com a linha ainda na árvore. Devolve a
 * chave da vizinha, ou `null`.
 */
export function chaveDaVizinha(chave: string): string | null {
  const linha = linhaPelaChave(chave);
  const raiz = linha?.closest<HTMLElement>(RAIZ);
  if (!linha || !raiz) return null;
  const item = linha.closest("li");
  const linhas = linhasComFoco(raiz);
  const posicao = linhas.indexOf(linha);
  if (posicao < 0) return null;
  const depois = linhas.slice(posicao + 1).find((outra) => !(item?.contains(outra) ?? false));
  const vizinha = depois ?? (posicao > 0 ? linhas[posicao - 1] : undefined);
  return vizinha?.dataset.chaveDaLinha ?? null;
}

/** Revisão do U-043 — leva o foco ao alvo da linha `chave` (o nome com link ou a seta). `true` quando achou a linha. */
export function focarLinhaPelaChave(chave: string): boolean {
  const linha = linhaPelaChave(chave);
  const alvo = linha ? alvoDaLinha(pecasDaLinha(linha)) : null;
  alvo?.focus();
  return alvo !== null;
}

/**
 * U-004 — a árvore com UM ponto de Tab. Devolve as props da `<ul>` de fora: o
 * `ref`, o teclado, o foco e a marca da raiz (`data-arvore-com-foco-unico`, onde
 * `chaveDaVizinha` e `focarLinhaPelaChave` procuram as linhas). A linha que
 * recebe o foco (pelo Tab, pelo clique, pelas setas) vira a da vez;
 * `reiniciarCom` (o endereço) a devolve à linha da página aberta quando muda. O
 * `tabindex` é redistribuído a cada desenho e a cada linha que entra ou sai
 * (abrir e recolher moram no estado de cada linha, que não redesenha a árvore
 * inteira).
 */
export function useFocoUnicoNaArvore<T extends HTMLElement>(reiniciarCom: string): {
  readonly ref: RefObject<T | null>;
  readonly onKeyDown: (evento: KeyboardEvent<T>) => void;
  readonly onFocus: (evento: FocusEvent<T>) => void;
  readonly "data-arvore-com-foco-unico": "";
} {
  const raiz = useRef<T>(null);
  const chave = useRef<string | null>(null);
  const ultimoReinicio = useRef(reiniciarCom);
  // O observador da `<ul>` de agora: a árvore pode nascer vazia (sem `<ul>`) e ganhá-la depois.
  const observado = useRef<{ readonly alvo: T; readonly observador: MutationObserver } | null>(null);
  const distribuir = useCallback(() => {
    const atual = raiz.current;
    if (atual) chave.current = distribuirOFocoDaArvore(atual, chave.current);
  }, []);
  useLayoutEffect(() => {
    if (ultimoReinicio.current !== reiniciarCom) {
      ultimoReinicio.current = reiniciarCom;
      chave.current = null;
    }
    distribuir();
    const atual = raiz.current;
    if (atual && observado.current?.alvo !== atual && typeof MutationObserver === "function") {
      observado.current?.observador.disconnect();
      const observador = new MutationObserver(distribuir);
      observador.observe(atual, { childList: true, subtree: true });
      observado.current = { alvo: atual, observador };
    }
  });
  useEffect(
    () => () => {
      observado.current?.observador.disconnect();
      observado.current = null;
    },
    [],
  );
  const onKeyDown = useCallback((evento: KeyboardEvent<T>) => {
    if (evento.defaultPrevented || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    const atual = raiz.current;
    if (atual && teclarNaArvore(atual, evento.target, evento.key)) evento.preventDefault();
  }, []);
  const onFocus = useCallback(
    (evento: FocusEvent<T>) => {
      const linha = (evento.target as HTMLElement).closest<HTMLElement>(LINHA);
      const daLinha = linha?.dataset.chaveDaLinha;
      if (daLinha === undefined || daLinha === chave.current) return;
      chave.current = daLinha;
      distribuir();
    },
    [distribuir],
  );
  return { ref: raiz, onKeyDown, onFocus, "data-arvore-com-foco-unico": "" };
}
