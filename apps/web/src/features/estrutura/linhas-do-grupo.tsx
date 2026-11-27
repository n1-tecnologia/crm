"use client";

/**
 * As linhas de UM grupo de uma tabela grande, desenhadas por partes
 * (`useLinhasPorVez`). Vai dentro do `<tbody>` do grupo: entrega às linhas só o
 * pedaço visível e, quando sobra, a faixa "Mostrar mais (N restantes)". Um hook
 * não cabe dentro do `map` de grupos da tabela; este componente é o jeito de ter
 * um estado por grupo sem mexer no resto do desenho.
 */

import type { ReactNode } from "react";
import { useLinhasPorVez } from "@/features/estrutura/linhas-por-vez";

export function LinhasDoGrupo<T>({
  itens,
  chave,
  colunas,
  children,
}: {
  /** TODAS as linhas do grupo: o teto só corta o desenho. */
  readonly itens: readonly T[];
  /** O grupo; trocar a chave volta ao teto inicial. */
  readonly chave: string;
  /** Quantas colunas a faixa do botão atravessa. */
  readonly colunas: number;
  readonly children: (visiveis: readonly T[]) => ReactNode;
}) {
  const { visiveis, restantes, mostrarMais } = useLinhasPorVez(itens.length, chave);
  return (
    <>
      {children(restantes === 0 ? itens : itens.slice(0, visiveis))}
      {restantes > 0 ? (
        <tr data-faixa="true">
          <td colSpan={colunas}>
            <button type="button" className="btn btn-sm" onClick={mostrarMais}>
              Mostrar mais ({restantes} restantes)
            </button>
          </td>
        </tr>
      ) : null}
    </>
  );
}
