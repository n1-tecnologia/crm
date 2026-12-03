"use client";

/**
 * As NOTAS INTERNAS da Conversa no painel "Dados do Contato" (Terceira passada · P3-8, U-236). A nota já é uma
 * Mensagem `interna` do fio (`conversation-thread.tsx`, o balão "Nota interna: só a equipe vê"), mas o painel ao lado
 * não a mostrava: ele só tinha o Contato, as Tarefas, a Conversa e os Participantes, e quem abria os dados para se
 * situar não via o que a equipe anotou. A nota é da Conversa, não do Contato, por isso mora logo depois do painel
 * "Conversa", e não na `ColunaDoContato`.
 *
 * LÊ AS MESMAS PÁGINAS DO FIO: `useMensagens(conversaId, { limite: 200, deslocamento })` com a conta de
 * `conversation-thread.tsx` (a primeira página diz o total; acima de 200, vale a última), para cair nas mesmas chaves
 * de SWR. No caso comum, nenhum pedido a mais, e o `invalidarCrm("/mensagens")` de quem registra a nota já o atualiza.
 * Se o fio mudar a conta, o painel faz um pedido a mais, sem dado errado.
 *
 * Mostra as três mais recentes (a apagada no provedor fica de fora), o texto cortado em três linhas (o inteiro no
 * `title`, só quando corta), quem escreveu (o Membro pelo nome, como o fio; o Agente pelo dele) e quando; acima de
 * três, "e mais N notas no fio". Sem nota, não desenha nada, como os Participantes. Editar e apagar a nota pedem o
 * backend (não há rota, e o domínio não tem a regra): a nota segue só acrescentável, e o painel não tem ⋯.
 */

import { useState } from "react";
import { StickyNote } from "lucide-react";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type { Mensagem } from "@n1/dominio/crm/mensagens";
import { useMensagens } from "@/dados/crm/mensagens";
import { AGENTE_NAO_ENCONTRADO, useNomeDoMembro } from "@/dados/crm/sessao";
import { useData } from "@/dados/store";
import { contagem, Icone, RecordPanel, TextoTruncado } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";

/** Quantas notas o painel mostra; as outras estão no fio. */
export const NOTAS_NO_PAINEL = 3;

/** As notas da página: só as `interna` que seguem à vista, a mais recente primeiro. */
export function notasInternas(mensagens: readonly Mensagem[]): Mensagem[] {
  return mensagens
    .filter((mensagem) => mensagem.direcao === "interna" && mensagem.marcacaoExclusao === null)
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm) || b.seq - a.seq);
}

export function NotasInternasDaConversa({ conversaId }: { readonly conversaId: string }) {
  const fmt = useFormat();
  const nomeDoMembro = useNomeDoMembro();
  const agentes = useData((data) => data.agents);

  // A conta do fio (`conversation-thread.tsx`): a primeira página diz o total; acima de 200, a última página.
  const [posicao, setPosicao] = useState<{ readonly conversaId: string; readonly deslocamento: number } | null>(null);
  const deslocamento = posicao?.conversaId === conversaId ? posicao.deslocamento : 0;
  const pagina = useMensagens(conversaId, { limite: LIMITES_CRM.paginaMaxima, deslocamento });
  // `keepPreviousData` mostra a página anterior enquanto a nova chega: só vale o que é desta Conversa.
  const daConversa = (pagina.data?.itens ?? []).filter((mensagem) => mensagem.conversaId === conversaId);
  const ultimaPagina = pagina.data ? Math.max(0, pagina.data.total - LIMITES_CRM.paginaMaxima) : 0;
  if (pagina.data && daConversa.length > 0 && ultimaPagina !== deslocamento) setPosicao({ conversaId, deslocamento: ultimaPagina });

  const notas = notasInternas(daConversa);
  if (notas.length === 0) return null;

  /** Quem escreveu, com o nome que o fio mostra; o que não é Membro nem Agente fica só com a hora, como no fio. */
  const autorDe = (nota: Mensagem): string | undefined => {
    if (nota.ator.tipo === "member") return nomeDoMembro(nota.ator.id);
    if (nota.ator.tipo === "agent") return agentes.find((agente) => agente.id === nota.ator.id)?.name ?? AGENTE_NAO_ENCONTRADO;
    return undefined;
  };

  const mostradas = notas.slice(0, NOTAS_NO_PAINEL);
  const noFio = notas.length - mostradas.length;
  return (
    <RecordPanel title="Notas internas" count={notas.length} icon={<Icone de={StickyNote} tamanho="sm" />}>
      <ol className="grid gap-3">
        {mostradas.map((nota) => {
          const autor = autorDe(nota);
          return (
            <li key={nota.id} className="min-w-0" data-nota-interna="">
              <TextoTruncado linhas={3} className="app-base" style={{ color: "var(--texto)" }}>
                {nota.conteudo ?? ""}
              </TextoTruncado>
              <p className="app-meta mt-1">{autor ? `${autor} · ${fmt.instant(nota.criadoEm)}` : fmt.instant(nota.criadoEm)}</p>
            </li>
          );
        })}
      </ol>
      {noFio > 0 ? <p className="app-meta app-numero mt-2">{`e mais ${contagem(noFio, "nota", "notas")} no fio`}</p> : null}
    </RecordPanel>
  );
}
