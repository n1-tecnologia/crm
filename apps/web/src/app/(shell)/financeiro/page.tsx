/**
 * O Dashboard do Financeiro — raiz de `/financeiro` (D4-08). `searchParams`
 * é uma Promise no Next 16; `empresa` é o único filtro desta tela (D4-09, um
 * parâmetro de consulta, não um trocador de tenant).
 *
 * O título é o nome que o painel e a aba do navegador dão à raiz ("Resumo",
 * `RESUMO_DO_FINANCEIRO`), também no cabeçalho da falha: o menu, a aba e o h1
 * dizem o mesmo, como a raiz das Configurações.
 */

import { BotaoAtualizar } from "@/features/financeiro/componentes/botao-atualizar";
import { MolduraDeLeitura } from "@/features/financeiro/componentes/moldura-de-leitura";
import { PainelDoDashboard } from "@/features/financeiro/componentes/painel-do-dashboard";
import { lerDashboard } from "@/features/financeiro/dados/dashboard";
import { RESUMO_DO_FINANCEIRO } from "@/features/financeiro/navegacao-financeiro";
import { CorpoDeTela, PageHeader } from "@/features/shell/ui";

export default async function FinanceiroDashboardPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly empresa?: string }>;
}) {
  const { empresa } = await searchParams;
  const leitura = await lerDashboard(empresa);

  return (
    <div className="flex h-full flex-col">
      <MolduraDeLeitura leitura={leitura} cabecalho={<PageHeader title={RESUMO_DO_FINANCEIRO.rotulo} />}>
        {(dashboard, lidoEm) => (
          <>
            <PageHeader title={RESUMO_DO_FINANCEIRO.rotulo} actions={<BotaoAtualizar lidoEm={lidoEm} />} />
            <CorpoDeTela>
              <PainelDoDashboard dashboard={dashboard} />
            </CorpoDeTela>
          </>
        )}
      </MolduraDeLeitura>
    </div>
  );
}
