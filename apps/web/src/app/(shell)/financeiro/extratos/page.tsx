/**
 * Extratos de Marcos Paulo (D4-13) — a única das oito telas que não faz leitura:
 * é formulário de envio, não lista. Sem `MolduraDeLeitura` (não há o que
 * ler), sem `meta` no `PageHeader` (não há contagem) — a única falha
 * possível aqui é a do ENVIO, tratada dentro de `FormularioDeExtrato`.
 *
 * Terceira passada · P3-6 (U-189, decisão do plano, para o dono vetar): o nome
 * é o do menu e da aba (`EXTRATOS_DO_FINANCEIRO`), com o nome completo de quem
 * é dono das contas, no lugar do "Extratos do Marcos" do sistema de antes; a
 * faixa abaixo do título continua dizendo o que a tela faz.
 */

import { FormularioDeExtrato } from "@/features/financeiro/componentes/formulario-de-extrato";
import { EXTRATOS_DO_FINANCEIRO } from "@/features/financeiro/navegacao-financeiro";
import { CorpoDeTela, PageHeader } from "@/features/shell/ui";

export default function ExtratosPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={EXTRATOS_DO_FINANCEIRO.rotulo}
        details={
          <span className="app-meta">
            Envie aqui os extratos bancários das contas de Marcos Paulo, um arquivo por vez, para a conciliação.
          </span>
        }
      />
      <CorpoDeTela>
        <FormularioDeExtrato />
      </CorpoDeTela>
    </div>
  );
}
