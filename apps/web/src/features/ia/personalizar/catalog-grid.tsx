"use client";

/**
 * A grade de cartões das seções de Personalizar. Um cartão por registro:
 * ícone, nome, descrição, uma linha de fatos (pílulas), a ação e o menu. Com
 * busca na barra de filtros, porque uma grade de trinta cartões sem filtro é
 * uma tabela pior.
 *
 * É o corpo de uma seção da casca de Personalizar: a barra de filtros com a
 * busca, a contagem e a ação de criar, e o corpo — o único bloco que rola —
 * com as peças em grade. O título (o h1 "Personalizar") e as seções moram no
 * cabeçalho da casca (WP6a, U-160): a seção não repete o próprio nome.
 *
 * O cartão NÃO é um link inteiro: o `Link` cobre só ícone, título e descrição,
 * e a ação (`Button`) e o menu (`ActionMenu`) são irmãos dele — um interativo
 * dentro de outro é inválido e rouba o clique. A seção é o inventário da
 * entidade (D2): o que o cartão faz sozinho, faz por aqui.
 *
 * WP6a (U-140, U-147, U-150): o cartão diz o estado num selo só e no máximo
 * dois fatos — quem monta o item escolhe quais —; o nome quebra em duas linhas
 * e, cortado, vai inteiro no `title`.
 */

import Link from "next/link";
import { Search } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { marcarSeMuda } from "@/features/shell/navegacao";
import {
  ActionMenu,
  BarraDeFiltros,
  Button,
  Chip,
  concordar,
  ConditionMarker,
  contagem,
  CorpoDeTela,
  EmptyState,
  formatarNumero,
  Icone,
  Pilula,
  TextoTruncado,
  Toggle,
  type TomPilula,
} from "@/features/shell/ui";

export interface CatalogFact {
  readonly label: string;
  /** O vocabulário do catálogo (ok, atenção, perigo) ou o tom da Pilula direto. */
  readonly tone?: "neutro" | "ok" | "atencao" | "perigo" | "acento" | TomPilula;
  /** O porquê do selo, quando ele resume um motivo maior ("Com problema" → qual referência quebrou). */
  readonly title?: string;
}

/** §2 — uma condição do registro (inoperante, Integração desconectada): marcador, não pílula. */
export interface CatalogCondition {
  readonly label: string;
  readonly tone?: "neutral" | "warning" | "danger";
  readonly title?: string;
}

export interface CatalogMenuItem {
  readonly label: string;
  readonly onSelect: () => void;
  readonly destructive?: boolean;
  readonly disabledReason?: string;
}

export interface CatalogItem {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /**
   * A ficha do registro. Sem ficha (a Ferramenta do Catálogo), o cartão não é link: o título é texto e a ação
   * do cartão é o caminho (WP6a: o cartão da Ferramenta levava à lista de Agentes, ou à própria página).
   */
  readonly href?: string;
  readonly icon: ReactNode;
  /** No máximo dois: o que diferencia este cartão dos vizinhos (WP6a, U-140). */
  readonly facts: readonly CatalogFact[];
  /** Selo no canto: o estado que muda como o cartão deve ser lido. Um só. */
  readonly badge?: CatalogFact;
  /** Condições vivas do registro, antes dos fatos. */
  readonly condicoes?: readonly CatalogCondition[];
  /** A ação principal do cartão, como botão sutil; desligada, diz por quê (§11). */
  readonly onAction?: {
    readonly label: string;
    readonly onSelect: () => void;
    readonly disabledReason?: string;
  };
  /** O menu "⋯" do cartão. */
  readonly menu?: readonly CatalogMenuItem[];
  /** O registro que acabou de mudar (`useRecente`): acende e apaga. */
  readonly recente?: boolean;
  /** WP6a (U-270): arquivado sai da grade principal e volta por "Mostrar arquivados". */
  readonly arquivado?: boolean;
}

/** O tom do fato é vocabulário do catálogo; a pílula fala o do sistema. */
const TOM: Record<NonNullable<CatalogFact["tone"]>, TomPilula> = {
  neutro: "neutro",
  ok: "sucesso",
  atencao: "aviso",
  perigo: "erro",
  acento: "acento",
  sucesso: "sucesso",
  info: "info",
  aviso: "aviso",
  erro: "erro",
};

/** Ícone, título, descrição e o selo: o mesmo desenho no cartão que é link e no que não é. */
function CabecaDoCartao({ item }: { readonly item: CatalogItem }) {
  return (
    <>
      <span
        className="grid shrink-0 place-items-center rounded-[var(--r-controle)]"
        style={{ width: "var(--controle-h)", height: "var(--controle-h)", background: "var(--superficie-3)", color: "var(--acento)" }}
      >
        {item.icon}
      </span>
      <span className="min-w-0 flex-1">
        <TextoTruncado linhas={2} className="app-md text-[var(--texto)] transition-colors group-hover:text-[var(--acento)]">
          {item.title}
        </TextoTruncado>
        <span className="app-sm mt-0.5 line-clamp-2 block" style={{ color: "var(--texto-3)" }}>
          {item.description || "Sem descrição."}
        </span>
      </span>
      {item.badge ? (
        <Pilula tom={TOM[item.badge.tone ?? "neutro"]} className="shrink-0" {...(item.badge.title ? { title: item.badge.title } : {})}>
          {item.badge.label}
        </Pilula>
      ) : null}
    </>
  );
}

/** "1 item arquivado" / "3 itens arquivados": o substantivo neutro serve a Agente, Habilidade e Coleção. */
const itensArquivados = (n: number): string => contagem(n, "item arquivado", "itens arquivados");

export function CatalogGrid({
  title,
  items,
  action,
  emptyTitle,
  emptyHint,
  contar,
  filtro,
}: {
  /** O nome da seção: o rótulo da busca e da frase de nada encontrado (não vira título de tela). */
  readonly title: string;
  readonly items: readonly CatalogItem[];
  /** A ação principal da seção (criar, copiar…), à direita da barra; aceita um fragmento com dois botões. */
  readonly action?: ReactNode;
  readonly emptyTitle: string;
  readonly emptyHint?: string;
  /** A contagem com o substantivo ("13 Automações"); sem isto, só o número. */
  readonly contar?: (n: number) => string;
  /** Um recorte que veio de fora (a Integração escolhida), com o "tirar". */
  readonly filtro?: { readonly rotulo: string; readonly aoLimpar: () => void };
}) {
  const [busca, setBusca] = useState("");
  const [comArquivados, setComArquivados] = useState(false);
  const idDoArquivados = useId();
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const casa = (item: CatalogItem): boolean =>
    item.title.toLocaleLowerCase("pt-BR").includes(termo) ||
    item.description.toLocaleLowerCase("pt-BR").includes(termo) ||
    item.facts.some((f) => f.label.toLocaleLowerCase("pt-BR").includes(termo));
  // Os arquivados saem da grade (continuavam na lista como se estivessem em uso) e voltam pela chave.
  const arquivados = items.filter((item) => item.arquivado).length;
  const daGrade = comArquivados ? items : items.filter((item) => !item.arquivado);
  const visiveis = termo ? daGrade.filter(casa) : daGrade;
  const total = contar ? contar(daGrade.length) : formatarNumero(daGrade.length);
  /*
    WP6a (U-262, como a lista de Flows): o vazio sabe o que a chave tirou. Com tudo arquivado, "Nenhuma
    Habilidade." mentia; e a busca que só acha um arquivado dizia "Nada em X", como se ele não existisse.
  */
  const ocultos = comArquivados ? 0 : termo ? items.filter((item) => item.arquivado && casa(item)).length : arquivados;
  const mostrarArquivados =
    ocultos > 0 ? (
      <Button size="sm" variant="secondary" onClick={() => setComArquivados(true)}>
        Mostrar arquivados
      </Button>
    ) : null;
  const vazio = termo
    ? {
        title: `Nada em ${title} para “${busca.trim()}”.`,
        hint: ocultos > 0 ? `${itensArquivados(ocultos)} ${concordar(ocultos, "tem", "têm")} esse termo: ligue “Mostrar arquivados”.` : "Tente outro termo.",
      }
    : ocultos > 0
      ? { title: `Tudo em ${title} está arquivado.`, hint: `Fora da lista: ${itensArquivados(ocultos)}.` }
      : { title: emptyTitle, ...(emptyHint ? { hint: emptyHint } : {}) };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <BarraDeFiltros>
        <label className="relative block">
          <span className="sr-only">Buscar em {title}</span>
          {/* O ícone centra por flex, como na busca da Caixa: nada de `transform` em repouso. */}
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center" style={{ color: "var(--texto-4)" }}>
            <Icone de={Search} tamanho="xs" />
          </span>
          <input
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
            placeholder="Buscar"
            className="campo w-56 pl-9"
            style={{ height: "var(--controle-h-sm)" }}
          />
        </label>
        {filtro ? (
          <Chip onRemove={filtro.aoLimpar}>{filtro.rotulo}</Chip>
        ) : null}
        <span className="app-meta app-numero" role="status">
          {termo ? `${formatarNumero(visiveis.length)} de ${total}` : total}
        </span>
        {arquivados > 0 ? (
          <span className="flex items-center gap-2">
            <Toggle checked={comArquivados} onChange={setComArquivados} labelledBy={idDoArquivados} />
            <span id={idDoArquivados} className="app-sm" style={{ color: "var(--texto-2)" }}>
              Mostrar arquivados ({formatarNumero(arquivados)})
            </span>
          </span>
        ) : null}
        <span className="flex-1" />
        {action ? <span className="acoes-de-tela flex shrink-0 items-center gap-1">{action}</span> : null}
      </BarraDeFiltros>

      <CorpoDeTela>
        {visiveis.length === 0 ? (
          <EmptyState {...vazio} {...(mostrarArquivados ? { action: mostrarArquivados } : {})} />
        ) : (
          <ul className="grade-solta cascata sm:grid-cols-2 xl:grid-cols-3">
            {visiveis.map((item) => (
              /* `flex` por cima do `display: block` da peça de bloco: os fatos e
                 as ações precisam descer ao fundo para os cartões alinharem.
                 `items-stretch` desfaz o `align-items: center` da peça, que em
                 coluna centraria a linha de ações. */
              <li
                key={item.id}
                className="item-solto flex h-full min-w-0 flex-col items-stretch gap-3"
                data-bloco="true"
                data-recente={item.recente ? "true" : undefined}
              >
                {item.href !== undefined ? (
                  <Link
                    href={item.href}
                    onNavigate={() => marcarSeMuda(item.href ?? "")}
                    className="group -m-1 flex items-start gap-3 rounded-[var(--r-controle)] p-1"
                  >
                    <CabecaDoCartao item={item} />
                  </Link>
                ) : (
                  <div className="-m-1 flex items-start gap-3 p-1">
                    <CabecaDoCartao item={item} />
                  </div>
                )}

                {/* WP6a: fatos e ações descem JUNTOS ao fundo, num bloco só. Com as duas linhas em `mt-auto`, o espaço
                    livre se dividia entre elas, e nos cartões mais baixos os fatos flutuavam no meio. */}
                {(item.condicoes?.length ?? 0) > 0 || item.facts.length > 0 || item.onAction || item.menu ? (
                  <div className="mt-auto grid gap-3">
                    {(item.condicoes?.length ?? 0) > 0 || item.facts.length > 0 ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        {(item.condicoes ?? []).map((condicao) => (
                          <ConditionMarker key={condicao.label} tone={condicao.tone ?? "neutral"} {...(condicao.title ? { title: condicao.title } : {})}>
                            {condicao.label}
                          </ConditionMarker>
                        ))}
                        {item.facts.map((fact) => (
                          <Pilula key={fact.label} tom={TOM[fact.tone ?? "neutro"]} {...(fact.title ? { title: fact.title } : {})}>
                            {fact.label}
                          </Pilula>
                        ))}
                      </span>
                    ) : null}

                    {item.onAction || item.menu ? (
                      <span className="-mb-1 -mr-1 flex items-center justify-end gap-1">
                        {item.onAction ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={item.onAction.onSelect}
                            disabled={item.onAction.disabledReason !== undefined}
                            {...(item.onAction.disabledReason ? { disabledReason: item.onAction.disabledReason } : {})}
                          >
                            {item.onAction.label}
                          </Button>
                        ) : null}
                        {item.menu ? <ActionMenu label={`Ações de ${item.title}`} items={item.menu} /> : null}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CorpoDeTela>
    </div>
  );
}
