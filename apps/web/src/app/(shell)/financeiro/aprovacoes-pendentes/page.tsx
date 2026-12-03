/**
 * `/financeiro/aprovacoes-pendentes` — a vista legada (D4-11, UI-SPEC §8).
 * `searchParams` é uma Promise no Next 16.
 *
 * O cabeçalho (com o link "Ir para Aprovações") fica à vista também quando a
 * leitura falha (U-170): é justamente o caminho alternativo quando a vista
 * antiga não carrega.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { BotaoAtualizar } from "@/features/financeiro/componentes/botao-atualizar";
import { MolduraDeLeitura } from "@/features/financeiro/componentes/moldura-de-leitura";
import { TabelaDeAprovacoes } from "@/features/financeiro/componentes/tabela-de-aprovacoes";
import { lerAprovacoesPendentes } from "@/features/financeiro/dados/aprovacoes-pendentes";
import { contagem } from "@/features/shell/contagem";
import { CorpoDeTela, PageHeader, Pilula } from "@/features/shell/ui";

/** `meta`: a contagem já escrita ("12 solicitações", U-064), não o número cru. */
function Cabecalho({ meta, actions }: { readonly meta?: string; readonly actions?: ReactNode }) {
  return (
    <PageHeader
      title="Aprovações pendentes"
      {...(meta !== undefined ? { meta } : {})}
      seal={
        <Pilula tom="neutro" contorno>
          Vista legada
        </Pilula>
      }
      details={
        <span className="app-meta">
          Lista somente leitura: reflete o campo Aprovado da base antiga. Quem decide aprovações hoje é a
          fila viva:{" "}
          <Link href="/ia/aprovacoes" className="underline" style={{ color: "var(--acento)" }}>
            Ir para Aprovações
          </Link>
          .
        </span>
      }
      {...(actions !== undefined ? { actions } : {})}
    />
  );
}

export default async function AprovacoesPendentesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly empresa?: string }>;
}) {
  const { empresa } = await searchParams;
  const leitura = await lerAprovacoesPendentes(empresa);

  return (
    <div className="flex h-full flex-col">
      <MolduraDeLeitura leitura={leitura} cabecalho={<Cabecalho />}>
        {(dados, lidoEm) => (
          <>
            <Cabecalho
              meta={contagem(dados.linhas.length, "solicitação", "solicitações")}
              actions={<BotaoAtualizar lidoEm={lidoEm} />}
            />
            <CorpoDeTela>
              <TabelaDeAprovacoes linhas={dados.linhas} />
            </CorpoDeTela>
          </>
        )}
      </MolduraDeLeitura>
    </div>
  );
}
