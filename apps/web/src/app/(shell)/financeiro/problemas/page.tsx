/**
 * `/financeiro/problemas` (UI-SPEC §7). `searchParams` é uma Promise no
 * Next 16.
 */

import { BotaoAtualizar } from "@/features/financeiro/componentes/botao-atualizar";
import { MolduraDeLeitura } from "@/features/financeiro/componentes/moldura-de-leitura";
import { TabelaDeProblemas } from "@/features/financeiro/componentes/tabela-de-problemas";
import { lerProblemas } from "@/features/financeiro/dados/problemas";
import { contagem } from "@/features/shell/contagem";
import { CorpoDeTela, PageHeader } from "@/features/shell/ui";

export default async function ProblemasPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly empresa?: string }>;
}) {
  const { empresa } = await searchParams;
  const leitura = await lerProblemas(empresa);

  return (
    <div className="flex h-full flex-col">
      <MolduraDeLeitura leitura={leitura} cabecalho={<PageHeader title="Problemas" />}>
        {(dados, lidoEm) => (
          <>
            <PageHeader
              title="Problemas"
              // A contagem por extenso e no formato do pt-BR (U-064), como nas outras telas: o número cru não tinha milhar.
              meta={contagem(dados.linhas.length, "problema", "problemas")}
              actions={<BotaoAtualizar lidoEm={lidoEm} />}
            />
            <CorpoDeTela>
              <TabelaDeProblemas linhas={dados.linhas} />
            </CorpoDeTela>
          </>
        )}
      </MolduraDeLeitura>
    </div>
  );
}
