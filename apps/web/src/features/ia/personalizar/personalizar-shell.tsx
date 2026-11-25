"use client";

/**
 * A casca de Personalizar: o título e as seções numa faixa só, no topo, e o
 * conteúdo da seção escolhida embaixo, ocupando o resto.
 *
 * WP6a (U-160) — antes eram QUATRO faixas antes do primeiro cartão: o título
 * "Personalizar" (que nem era o h1) com o subtítulo, as abas, uma barra que
 * repetia o nome da aba (este, sim, o h1) com o botão de criar, e a busca; a
 * lista começava a 29 % da altura. Agora é o cabeçalho de 44 px com o h1
 * "Personalizar" e as seções ao lado, e a barra de filtros da seção (busca,
 * contagem e a ação de criar). A descrição da seção virou o `title` da aba.
 *
 * Sem `overflow` aqui: as seções abrem diálogos `fixed` sem portal (Lei 2), e
 * quem rola é o corpo de cada seção.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { CabecalhoDeTela } from "@/features/shell/ui";
import { SECOES, type SecaoId } from "./secoes";

export function PersonalizarShell({
  secao,
  semSecaoAtiva = false,
  children,
}: {
  readonly secao: SecaoId;
  /** O endereço pediu uma seção que não existe: nenhuma aba acende. */
  readonly semSecaoAtiva?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0" style={{ background: "var(--page)" }}>
        <CabecalhoDeTela titulo="Personalizar" abas={<NavDeSecoes secao={semSecaoAtiva ? null : secao} />} />
      </div>
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

function NavDeSecoes({ secao }: { readonly secao: SecaoId | null }) {
  return (
    <nav aria-label="Seções de Personalizar" className="sem-barra -mb-px flex min-w-0 self-stretch overflow-x-auto">
      <ul className="flex items-stretch gap-1">
        {SECOES.map((item) => {
          const ativo = item.id === secao;
          return (
            <li key={item.id} className="flex shrink-0">
              <Link
                href={`/ia/personalizar/${item.id}`}
                aria-current={ativo ? "page" : undefined}
                title={item.descricao}
                className="app-base flex items-center whitespace-nowrap px-3 transition-colors focus-visible:[outline-offset:-2px]"
                style={{
                  color: ativo ? "var(--texto)" : "var(--texto-3)",
                  fontWeight: ativo ? 500 : 400,
                  borderBottom: `2px solid ${ativo ? "var(--acento)" : "transparent"}`,
                }}
              >
                {item.rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
