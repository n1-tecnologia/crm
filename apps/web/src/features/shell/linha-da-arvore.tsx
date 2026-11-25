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
 */

import Link from "next/link";
import { ChevronRight, Ellipsis, Lock, Plus } from "lucide-react";
import type { Id } from "@n1/dominio/types";
import { ActionMenu, Icone, TextoTruncado } from "./ui";
import { marcarSeMuda } from "./navegacao";
import type { PropsDeArrasto } from "./arrastar-na-arvore";

/** As classes do invólucro do «+» e do «⋯»: escondidos sem hover nem foco quando há ponteiro (A7), sem largura em repouso (WP2). */
const ACAO_DA_LINHA =
  "arvore-acao shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/linha:opacity-100 [@media(hover:none)]:opacity-100";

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
  archived,
  active,
  atual,
  creatable,
  menu,
  no,
  arrastar,
  salvando,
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
  readonly archived?: boolean;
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
      {archived ? (
        <span className="app-meta shrink-0" style={{ color: "var(--aviso)" }}>
          arquivado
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
          onNavigate={() => marcarSeMuda(href)}
          aria-current={atual ? "page" : undefined}
          data-ativo={active ? "true" : undefined}
          className={`app-base flex min-w-0 flex-1 items-center gap-2 self-stretch rounded-[var(--r-controle)] px-2 transition-colors ${arrastavel ? "cursor-grab" : ""} ${
            active ? "bg-[var(--acento-lavado)] font-medium text-[var(--texto)]" : "text-[var(--texto-2)] hover:bg-[var(--superficie-hover)] hover:text-[var(--texto)]"
          }`}
        >
          {content}
        </Link>
      ) : (
        // B38e — the ancestor name exists ONLY for navigation: inert, never a
        // clickable element that does nothing (PADROES §11).
        // O recuo já veio do espaçador ao lado: repeti-lo aqui empurrava o
        // nome inerte 14px para a direita dos irmãos com link.
        <span
          aria-disabled="true"
          title="Nome exibido apenas para navegação."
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
