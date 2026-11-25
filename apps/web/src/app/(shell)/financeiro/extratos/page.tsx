/**
 * Extratos do Marcos (D4-13) — a única das oito telas que não faz leitura:
 * é formulário de envio, não lista. Sem `MolduraDeLeitura` (não há o que
 * ler), sem `meta` no `PageHeader` (não há contagem) — a única falha
 * possível aqui é a do ENVIO, tratada dentro de `FormularioDeExtrato`.
 *
 * O nome fica (é o rótulo do UI-SPEC, D4-13, e diz de quem são as contas); a
 * faixa abaixo do título diz o que a tela faz (U-189), para quem não sabe quem
 * é o Marcos.
 */

import { FormularioDeExtrato } from "@/features/financeiro/componentes/formulario-de-extrato";
import { CorpoDeTela, PageHeader } from "@/features/shell/ui";

export default function ExtratosPage() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Extratos do Marcos"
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
