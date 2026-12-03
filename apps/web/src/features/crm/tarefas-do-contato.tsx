"use client";

/**
 * As Tarefas conversacionais de um Contato (C35), num painel de ficha. A
 * Caixa de Entrada e a ficha do Contato mostram as mesmas Tarefas — as que
 * nasceram dele numa Lista conversacional — e o mesmo botão de criar. O
 * painel só lê: o diálogo de criação é de quem o hospeda, porque cada tela
 * sabe (ou não) o Canal em que a conversa acontece.
 */

import Link from "next/link";
import { ListTodo } from "lucide-react";
import { useData } from "@/dados/store";
import { useGarantirTarefas } from "@/dados/tarefas/fatias";
import { statusDefinition } from "@n1/dominio/derive";
import { tarefasConversacionaisDoContato } from "@n1/dominio/derive-conversacional";
import { marcarSeMuda } from "@/features/shell/navegacao";
import { useRecente } from "@/features/shell/recente";
import { Button, EmptyState, EsqueletoDeLinhas, Icone, Pilula, RecordPanel, formatarNumero } from "@/features/shell/ui";
import type { Id } from "@n1/dominio/types";

export function TarefasDoContato({
  contatoId,
  onCriar,
  rotuloDoBotao = "Nova Tarefa conversacional",
  criarDesligadoPor,
  limite = 5,
}: {
  /** O id do Contato do CRM novo: os Vínculos das Tarefas apontam para ele. */
  readonly contatoId: string;
  /** Abre o diálogo de criação de quem hospeda; ausente, o painel só lista. */
  readonly onCriar?: () => void;
  readonly rotuloDoBotao?: string;
  /** §10 — a criação que a tela já sabe impossível (a Conversa na lixeira): o botão fica, desligado, com este motivo. */
  readonly criarDesligadoPor?: string;
  /** §15 — a fatia diz o corte; o resto está na Lista de cada Tarefa. */
  readonly limite?: number;
}) {
  const state = useData((data) => data);
  // A Tarefa recém-criada surge; as outras já estão.
  const recente = useRecente();
  /*
   * Fase 18 (D-18-08): o navegador não tem o Espaço inteiro. Os ids das Tarefas deste Contato saem dos Vínculos
   * (`state.links`, que ficam na estrutura) e são garantidos num único pedido ao servidor; até chegarem, esqueleto.
   */
  const idsDasTarefas = state.links
    .filter((l) => l.fromType === "task" && l.toType === "contact" && l.toId === contatoId)
    .map((l): Id => l.fromId);
  const garantia = useGarantirTarefas(idsDasTarefas);
  const tarefas = tarefasConversacionaisDoContato(state, contatoId);
  const mostradas = tarefas.slice(0, limite);

  return (
    <RecordPanel title="Tarefas" icon={<Icone de={ListTodo} tamanho="sm" />} count={tarefas.length}>
      {tarefas.length === 0 && garantia.situacao === "carregando" ? (
        <div aria-busy="true">
          <span className="sr-only">Carregando as Tarefas…</span>
          <EsqueletoDeLinhas quantidade={2} />
        </div>
      ) : tarefas.length === 0 && garantia.situacao === "erro" ? (
        <EmptyState compact title="Não foi possível ler as Tarefas deste Contato." hint="Confira a conexão e tente de novo." />
      ) : tarefas.length === 0 ? (
        <EmptyState compact title="Nenhuma Tarefa conversacional com este Contato." />
      ) : (
        <ul className="cascata pilha-solta">
          {mostradas.map((tarefa) => {
            const situacao = statusDefinition(state, tarefa.listId, tarefa.statusId);
            const lista = state.lists.find((l) => l.id === tarefa.listId);
            const href = `/estrutura/tarefas/${tarefa.id}`;
            const nova = tarefa.id === recente;
            return (
              <li key={tarefa.id} className={nova ? "surgir" : undefined} data-recente={nova ? "true" : undefined}>
                {/* Duas linhas: o título inteiro em cima; embaixo o Status e a Lista — o painel vive em colunas estreitas. */}
                <Link href={href} onNavigate={() => marcarSeMuda(href)} className="item-solto" data-bloco="true">
                  <span className="app-base block truncate" style={{ color: "var(--texto)" }}>
                    {tarefa.title}
                  </span>
                  <span className="mt-1 flex min-w-0 items-center gap-2">
                    {situacao ? (
                      <Pilula cor={situacao.color} className="shrink-0">
                        {situacao.name}
                      </Pilula>
                    ) : null}
                    <span className="app-meta min-w-0 truncate">{lista?.name ?? "Lista não encontrada"}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {tarefas.length > limite ? (
        <p className="app-meta app-numero mt-2">
          Mostrando {formatarNumero(limite)} de {formatarNumero(tarefas.length)}.
        </p>
      ) : null}
      {onCriar ? (
        <div className="mt-3">
          <Button
            size="sm"
            onClick={onCriar}
            disabled={criarDesligadoPor !== undefined}
            {...(criarDesligadoPor !== undefined ? { disabledReason: criarDesligadoPor } : {})}
          >
            {rotuloDoBotao}
          </Button>
        </div>
      ) : null}
    </RecordPanel>
  );
}
