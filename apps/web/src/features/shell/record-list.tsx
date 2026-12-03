"use client";

/**
 * A LISTAGEM GENÉRICA das telas-índice: Contatos, Empresas, Funis, Tarefas,
 * Agentes, Automações, Conhecimento, Habilidades, Painéis, Estrutura.
 *
 * É a `.tabela` do sistema: cada linha é uma peça com contorno, raio e vão,
 * o cabeçalho de colunas é fixo e o rodapé diz o corte. Every column is an
 * attribute the ontology defines; nothing is invented here.
 *
 * §15 dos padrões — a collection that grows carries ordering and pagination;
 * a silent `slice` that hides rows is a defect, so the count is always stated.
 *
 * Com `hrefOf`, a LINHA INTEIRA abre o registro, como na tabela de Tarefas
 * (2026-09-28, nos Grupos das Ferramentas: "ela deve se comportar como as
 * outras, em qualquer parte dela que eu clicar ela deve abrir"). Um clique
 * que nasce num controle (link, botão, campo, menu) é dele; arrastar para
 * selecionar texto não abre; Ctrl/Cmd abre numa aba nova. O teclado continua
 * pelo link do nome, na primeira coluna.
 *
 * Quem pagina no servidor (Minhas Tarefas, 18-17) passa `aoMostrarMais`: `items` é o que já chegou, `total` o tamanho
 * do conjunto e a lista não corta de novo de 25 em 25 — o rodapé diz "Mostrando N de M" com o total do servidor e o
 * botão pede a página seguinte (desabilitado enquanto ela carrega).
 */

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button, EmptyState } from "./ui";
import { formatarNumero } from "./contagem";
import { useNavegar } from "./navegacao";
import { useRecente } from "./recente";

export interface Column<T> {
  readonly key: string;
  readonly label: string;
  readonly render: (item: T) => ReactNode;
  readonly className?: string;
}

const PAGE_SIZE = 25;

/** O que, clicado dentro da linha, é do próprio controle — não abre o registro. */
const CONTROLES = "a, button, input, select, textarea, label, [role=menu], [role=listbox], [role=dialog]";

export function RecordList<T extends { readonly id: string }>({
  items,
  columns,
  hrefOf,
  emptyTitle,
  emptyHint,
  emptyAction,
  total,
  aoMostrarMais,
  carregandoMais = false,
  aoLimparBusca,
}: {
  readonly items: readonly T[];
  readonly columns: ReadonlyArray<Column<T>>;
  readonly hrefOf?: (item: T) => string;
  readonly emptyTitle: string;
  readonly emptyHint?: string;
  readonly emptyAction?: ReactNode;
  /** Paginação do servidor: o tamanho do conjunto inteiro (`items` é só o que já chegou). */
  readonly total?: number;
  /** Paginação do servidor: pede a próxima página. Com ele a lista mostra todos os `items`, sem o corte local. */
  readonly aoMostrarMais?: () => void;
  /** A próxima página ainda não chegou: o botão fica desabilitado. */
  readonly carregandoMais?: boolean;
  /**
   * Segunda passada (U-123), aditiva: a lista vazia POR CAUSA DA BUSCA ganha o botão "Limpar a busca" (o vazio dizia
   * "limpe a busca" e só havia o X nativo do campo). Quem chama limpa o campo e devolve o foco a ele. Com
   * `emptyAction`, vale o `emptyAction`; sem nenhum dos dois, o vazio é o de sempre.
   */
  readonly aoLimparBusca?: () => void;
}) {
  const [shown, setShown] = useState(PAGE_SIZE);
  // Só a linha do último resultado acende (`data-recente`), por --dur-realce.
  const recente = useRecente();
  const [navegar] = useNavegar();

  if (items.length === 0) {
    const acao =
      emptyAction ??
      (aoLimparBusca ? (
        <Button variant="secondary" size="sm" onClick={aoLimparBusca}>
          Limpar a busca
        </Button>
      ) : undefined);
    return <EmptyState title={emptyTitle} {...(emptyHint ? { hint: emptyHint } : {})} {...(acao ? { action: acao } : {})} />;
  }

  const doServidor = aoMostrarMais !== undefined;
  const visible = doServidor ? items : items.slice(0, shown);
  const tamanho = doServidor ? Math.max(total ?? items.length, items.length) : items.length;

  // ARMADILHA: um wrapper com `overflow-x: auto` vira contêiner de rolagem nos
  // DOIS eixos, e aí o `thead` fixo passa a grudar num box de altura automática
  // — ou seja, não gruda em nada. Quem rola é o corpo da tela.
  //
  // O invólucro é o CONTÊINER das colunas que somem por largura (`hidden
  // @3xl:table-cell`…, DIRECAO-VISUAL §6): sem `@container` elas mediam um
  // contêiner que não existia e nunca apareciam (as de Contatos, Empresas e
  // Funis). A contenção de layout prende um `fixed` de dentro (Lei 2): célula
  // nenhuma desenha diálogo. A linha só PEDE (um ⋯, um botão) e o diálogo mora
  // na página, fora da tabela (`useExclusaoNaLista`, a tabela do plano de contas).
  return (
    <div className="@container">
      <table className="tabela">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={`app-coluna ${column.className ?? ""}`}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="cascata">
          {visible.map((item) => (
            <tr
              key={item.id}
              data-recente={item.id === recente ? "true" : undefined}
              className={hrefOf ? "cursor-pointer" : undefined}
              onClick={
                hrefOf
                  ? (event) => {
                      if ((event.target as HTMLElement).closest(CONTROLES)) return;
                      if (window.getSelection()?.toString()) return;
                      const href = hrefOf(item);
                      if (event.metaKey || event.ctrlKey) {
                        window.open(href, "_blank", "noopener");
                        return;
                      }
                      navegar(href);
                    }
                  : undefined
              }
            >
              {columns.map((column, index) => (
                <td key={column.key} className={column.className}>
                  {index === 0 && hrefOf ? (
                    <Link href={hrefOf(item)} className="app-md hover:underline" style={{ color: "var(--texto)" }}>
                      {column.render(item)}
                    </Link>
                  ) : (
                    column.render(item)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex items-center justify-between gap-4 px-1 pt-2">
        {/* Fechamento · Frente D5 (U-064): os números em pt-BR ("Mostrando 50 de 1.234"). */}
        <span className="app-meta app-numero">{`Mostrando ${formatarNumero(visible.length)} de ${formatarNumero(tamanho)}`}</span>
        {doServidor ? (
          visible.length < tamanho ? (
            <Button variant="ghost" size="sm" carregando={carregandoMais} disabledReason="Carregando as próximas…" onClick={aoMostrarMais}>
              Mostrar mais
            </Button>
          ) : null
        ) : shown < items.length ? (
          <Button variant="ghost" size="sm" onClick={() => setShown((value) => value + PAGE_SIZE)}>
            Mostrar mais
          </Button>
        ) : null}
      </div>
    </div>
  );
}
