/**
 * O ÚNICO lugar que decide qual dos três estados (D4-15) uma tela do
 * Financeiro mostra. `EstadoDeFalha`/`TentarDeNovo` e `EmptyState` nunca
 * aparecem juntos: ou a leitura falhou (`indisponivel`) e a tela nem chega a
 * `children`, ou ela respondeu (`ok`) e é `children` — dentro do próprio
 * dado — quem decide se a lista está vazia.
 *
 * `cabecalho` (U-170): o que a tela mostra no alto MESMO sem os dados — o
 * título, os filtros e os atalhos. Sem ele, a falha trocava a tela inteira
 * pelo cartão: sumiam o título, o filtro de Empresa que tinha causado a falha
 * e o link "Ir para Aprovações", o caminho alternativo. Na falha e sem acesso,
 * o cabeçalho fica e só o corpo vira o cartão; com os dados, é `children` quem
 * desenha a tela inteira (com o cabeçalho completo, contagem e "Atualizado há").
 *
 * Server Component: `redirect()` e a leitura em si só fazem sentido no
 * servidor, e não precisa de `"use client"` para renderizar `NoAccessState`
 * ou `TentarDeNovo` (ambos Client Components importados por um Server
 * Component, o padrão comum do App Router).
 */

import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { CorpoDeTela, NoAccessState } from "@/features/shell/ui";
import type { Leitura } from "../dados/leitura";
import { TentarDeNovo } from "./estado-de-falha";

export function MolduraDeLeitura<T>({
  leitura,
  cabecalho,
  children,
}: {
  readonly leitura: Leitura<T>;
  /** O título, os filtros e os links da tela, que ficam à vista quando a leitura falha. */
  readonly cabecalho?: ReactNode;
  readonly children: (dados: T, lidoEm: string) => ReactNode;
}) {
  if (leitura.tipo === "semSessao") redirect("/entrar");
  if (leitura.tipo === "semAcesso" || leitura.tipo === "indisponivel") {
    const corpo =
      leitura.tipo === "semAcesso" ? (
        <NoAccessState what="Financeiro" />
      ) : (
        <TentarDeNovo erro={leitura.erro} {...(leitura.status !== undefined ? { status: leitura.status } : {})} />
      );
    if (cabecalho === undefined) return corpo;
    return (
      <>
        {cabecalho}
        <CorpoDeTela>{corpo}</CorpoDeTela>
      </>
    );
  }
  return <>{children(leitura.dados, leitura.lidoEm)}</>;
}
