"use client";

/**
 * T21 — Caixa de Entrada sem Conversa aberta.
 *
 * A lista vem do layout da Caixa (`layout.tsx`, `InboxColumns`, que não remonta
 * ao abrir uma Conversa); aqui só a terceira coluna, que ainda não tem Conversa
 * escolhida — e que por isso diz o que fazer em vez de ficar em branco. Sem
 * cabeçalho de tela, o título principal da tela (um `h1` por tela, PADRÕES §21)
 * existe só para o leitor de tela.
 */

import { useSearchParams } from "next/navigation";
import { useData, useSession } from "@/dados/store";
import {
  contagemDeConversas,
  ehConversaDeGrupo,
  filtroDoEscopo,
  matchesScope,
  recorteNoCliente,
  scopeTitle,
  useListaDaCaixaEmErro,
  useRecorte,
} from "@/features/crm/inbox-columns";
import { CorpoDeTela, EmptyState } from "@/features/shell/ui";

export default function CaixaDeEntradaPage() {
  const scope = useSearchParams().get("escopo") ?? "todas";
  const { memberId } = useSession();
  // O mesmo recorte da coluna: "Minhas" conta só as minhas. As aguardando resposta são as abertas e as
  // pendentes (o total da api, uma consulta de uma linha cada) mais as Conversas de Grupo, que seguem no
  // estado antigo (F14-D-05) e não têm linha em `plataforma.conversas`.
  const doEscopo = filtroDoEscopo(scope, memberId);
  const noCliente = recorteNoCliente(scope, "todas");
  const abertas = useRecorte({ ...doEscopo, situacao: "aberta", limite: 1 }, noCliente);
  const pendentes = useRecorte({ ...doEscopo, situacao: "pendente", limite: 1 }, noCliente);
  const grupos = useData(
    (data) =>
      data.conversations.filter(
        (conversation) => ehConversaDeGrupo(conversation) && conversation.state !== "resolvida" && matchesScope(conversation, scope, memberId),
      ).length,
  );
  const unresolved = abertas.total + pendentes.total + grupos;
  const carregada = abertas.carregada && pendentes.carregada;
  // Uma contagem que não chegou (erro da api) não vira número: o título fica só com o recorte.
  // Terceira passada · P3-3 (U-099): a lista ao lado em erro também não (as contagens daqui só levam o escopo, e davam
  // certo com `?estado=` ou `?fila=` que a lista não conseguia ler: "21 aguardando" ao lado de "Não conseguimos carregar").
  const listaEmErro = useListaDaCaixaEmErro();
  const emErro = abertas.erro !== undefined || pendentes.erro !== undefined || listaEmErro;

  // A terceira coluna já é a coluna de tela: só o corpo, centrado.
  return (
    <CorpoDeTela className="grid place-items-center">
      <h1 className="sr-only">Caixa de Entrada</h1>
      <div className="max-w-sm">
        <EmptyState
          title={
            !carregada || emErro
              ? scopeTitle(scope)
              : unresolved === 0
                ? `${scopeTitle(scope)}: nenhuma Conversa aguardando resposta.`
                : `${scopeTitle(scope)}: ${contagemDeConversas(unresolved)} aguardando resposta.`
          }
          hint="Escolha uma Conversa na coluna ao lado. Os filtros ficam no endereço: trocar de Conversa não perde o recorte, e um recorte se compartilha por link."
        />
      </div>
    </CorpoDeTela>
  );
}
