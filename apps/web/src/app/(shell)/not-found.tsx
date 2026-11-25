/**
 * WP6a (U-142) — o "não encontrado" de dentro da casca: o endereço que chama
 * `notFound()` (o provedor de Canal que não existe) mostrava o 404 padrão do
 * Next, em inglês, com texto preto sobre o fundo escuro e nenhuma saída. Este
 * fica na casca (o menu continua à vista), fala português, usa as cores do
 * tema e oferece o caminho de volta.
 */

import { BotaoLink, CorpoDeTela, EmptyState, PageHeader } from "@/features/shell/ui";

export default function NaoEncontradoNaCasca() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Página não encontrada" />
      <CorpoDeTela>
        <EmptyState
          title="Esta página não existe."
          hint="O endereço pode estar errado ou ter mudado. Use o menu ao lado, ou volte ao Início."
          action={
            <BotaoLink href="/" size="sm">
              Ir para o Início
            </BotaoLink>
          }
        />
      </CorpoDeTela>
    </div>
  );
}
