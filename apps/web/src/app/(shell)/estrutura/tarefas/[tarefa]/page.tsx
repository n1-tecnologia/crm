"use client";

import { use } from "react";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { AcaoPrincipalDaConta, ResumoDaContaDaTarefa } from "@/features/estrutura/financeiro/conta-drawer";

/**
 * T12 — a página da Tarefa é a Tarefa completa, com a barra de 44px.
 *
 * U-205 — a página cheia de uma conta tem a ação principal do popup dela (Autorizar pagamento, Marcar como paga…).
 * Quem a desenha é a ficha, só numa Lista do Financeiro; a peça vem daqui por prop, porque `conta-drawer.tsx` importa
 * a ficha e a ficha não pode importá-lo de volta.
 *
 * Terceira passada · P3-5 (U-167, U-169) — e o Resumo da conta do popup (Valor, Vencimento, quem recebe, a forma, a
 * Empresa e o aviso do vencimento divergente), pelo mesmo caminho.
 */
export default function TarefaPage({
  params,
}: {
  params: Promise<{ tarefa: string }>;
}) {
  const { tarefa } = use(params);
  return (
    <TarefaCompleta
      taskId={tarefa}
      modo="pagina"
      acaoDaConta={({ task, report }) => <AcaoPrincipalDaConta task={task} report={report} />}
      resumoDaConta={(task) => <ResumoDaContaDaTarefa task={task} />}
    />
  );
}
