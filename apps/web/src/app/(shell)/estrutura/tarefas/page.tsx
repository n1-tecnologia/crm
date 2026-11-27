"use client";

/**
 * Minhas Tarefas — o destino dos atalhos da Início e da barra global.
 *
 * A lista inteira, com o recorte explícito em abas: o que está atribuído a
 * quem olha (a aba inicial, porque foi daí que a pessoa veio), o vencido, a
 * agenda de HOJE (Tarefa com data E HORA no dia, no fuso do Espaço de
 * Trabalho, em ordem de relógio), o que vence nesta SEMANA (7 dias) e o
 * Espaço de Trabalho inteiro. O total de cada recorte fica sempre à vista,
 * para ninguém achar que a lista é menor do que é. A aba inicial também vem
 * da URL — `?recorte=minhas|abertas|vencidas|hoje|semana|todas` — para a porta da
 * Início cair direto no recorte que a fez existir. "Abertas" (2026-09-24) é
 * o recorte do atalho "Tarefas abertas" do Início: as atribuídas a mim fora de
 * categoria terminal — a mesma conta da barra global (`tarefasAbertasDoMembro`).
 *
 * 18-17 (D-18-01): os recortes saem do servidor (`GET /tarefas/minhas`, via `useMinhasTarefas`), que conta com as
 * mesmas funções do domínio sobre o que o Membro alcança. A aba ativa traz 50 por vez ("Mostrar mais" pede o
 * deslocamento seguinte e acrescenta); o contador de cada aba e o "N de M" do cabeçalho são os totais exatos do
 * servidor. Trocar de aba volta ao começo. As colunas Lista, Status e Categoria vêm da estrutura (Listas e Status estão
 * no store), não das Tarefas. O Estado é sempre "ativo": todo recorte já descarta o que está arquivado ou na lixeira.
 */

/** Quantas Tarefas cada página pede (a página padrão da rota). */
const POR_PAGINA = 50;


import { useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { useData } from "@/dados/store";
import { useMinhasTarefas, type PaginaDasMinhas } from "@/dados/tarefas/digesto";
import { isOverdue, statusCategory, statusDefinition } from "@n1/dominio/derive";
import type { Task } from "@n1/dominio/types";
import { PRIORITY_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { RecordList } from "@/features/shell/record-list";
import { Abas, CorpoDeTela, PageHeader, StateSeal } from "@/features/shell/ui";

type Recorte = "minhas" | "abertas" | "vencidas" | "hoje" | "semana" | "todas";

const RECORTES: ReadonlyArray<{ readonly value: Recorte; readonly label: string }> = [
  { value: "minhas", label: "Atribuídas a mim" },
  { value: "abertas", label: "Abertas" },
  { value: "vencidas", label: "Vencidas" },
  { value: "hoje", label: "Hoje" },
  { value: "semana", label: "Esta semana" },
  { value: "todas", label: "Todas que eu vejo" },
];

/** O nome do parâmetro que a Início e a barra global usam para abrir num recorte. */
const PARAMETRO_DO_RECORTE = "recorte";

export default function TarefasPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const query = useSearchParams();
  const [recorte, setRecorte] = useState<Recorte>(() => {
    const pedido = query.get(PARAMETRO_DO_RECORTE);
    return RECORTES.find((r) => r.value === pedido)?.value ?? "minhas";
  });
  const [now] = useState(() => new Date());
  // As páginas que já chegaram do recorte aberto (a atual vem do hook), onde a próxima começa e as seis contagens da
  // última resposta: enquanto a página nova carrega, o contador das abas não some.
  const [anteriores, setAnteriores] = useState<readonly Task[]>([]);
  const [deslocamento, setDeslocamento] = useState(0);
  const [guardadas, setGuardadas] = useState<PaginaDasMinhas["contagens"] | undefined>(undefined);

  // A conta dos recortes (e a ordem de cada um) mora em `recortesDeTarefas`, no servidor,
  // para o Início ler os mesmos números que estas abas mostram.
  const pagina = useMinhasTarefas(recorte, POR_PAGINA, deslocamento);
  const contagem = pagina?.contagens ?? guardadas;

  // Cada recorte já vem na ordem da tela: vencida primeiro, depois pelo
  // vencimento mais próximo, sem data ao fim; na agenda de hoje, a do relógio.
  const jaVistas = new Set(anteriores.map((task) => task.id));
  const ordenadas = [...anteriores, ...(pagina?.itens ?? []).filter((task) => !jaVistas.has(task.id))];
  const carregandoAPrimeira = pagina === undefined && anteriores.length === 0;

  const trocarDeAba = (novo: Recorte) => {
    setGuardadas(contagem);
    setAnteriores([]);
    setDeslocamento(0);
    setRecorte(novo);
  };
  const mostrarMais = () => {
    if (!pagina) return;
    setGuardadas(pagina.contagens);
    setAnteriores(ordenadas);
    setDeslocamento((atual) => atual + POR_PAGINA);
  };

  const vazio: Record<Recorte, { readonly titulo: string; readonly dica: string }> = {
    minhas: { titulo: "Nada atribuído a você.", dica: "Uma Tarefa aparece aqui quando alguém a atribui a você." },
    abertas: { titulo: "Nenhuma Tarefa aberta com você.", dica: "Uma Tarefa fica aqui enquanto está atribuída a você e não foi concluída nem fechada." },
    vencidas: { titulo: "Nenhuma Tarefa sua está vencida.", dica: "Uma Tarefa aparece aqui quando alguém a atribui a você." },
    hoje: { titulo: "Nenhum horário marcado para hoje.", dica: "Uma reunião é uma Tarefa de Tipo Reunião com data e hora, atribuída a você." },
    semana: { titulo: "Nada seu vence nos próximos 7 dias.", dica: "Uma Tarefa aparece aqui quando alguém a atribui a você com data de vencimento." },
    todas: { titulo: "Nenhuma Tarefa ativa.", dica: "Uma Tarefa nasce dentro de uma Lista: abra uma Lista na Estrutura para criar." },
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Tarefas" {...(contagem ? { meta: `${contagem[recorte]} de ${contagem.todas} Tarefas ativas` } : {})} />

      {/* O recorte é aba, não botão de cabeçalho: o total de cada um fica no contador. */}
      <Abas
        rotulo="Recorte das Tarefas"
        abas={RECORTES.map((opcao) => ({ chave: opcao.value, rotulo: opcao.label, ...(contagem ? { contador: contagem[opcao.value] } : {}) }))}
        ativa={recorte}
        aoTrocar={(chave) => trocarDeAba(chave as Recorte)}
      />

      <CorpoDeTela semRespiro>
        {carregandoAPrimeira ? (
          <div role="status" aria-label="Carregando as Tarefas" className="pilha-solta px-4 pt-3">
            {[0, 1, 2, 3, 4].map((k) => (
              <span key={k} aria-hidden="true" className="esqueleto block" style={{ width: "100%", height: "var(--linha-altura)", "--i": k } as CSSProperties} />
            ))}
          </div>
        ) : (
          <RecordList
            items={ordenadas}
            total={pagina?.total ?? contagem?.[recorte] ?? ordenadas.length}
            aoMostrarMais={mostrarMais}
            carregandoMais={pagina === undefined}
            hrefOf={(task) => `/estrutura/tarefas/${task.id}`}
            emptyTitle={vazio[recorte].titulo}
            emptyHint={vazio[recorte].dica}
            columns={[
              { key: "titulo", label: "Título", render: (task) => task.title },
              {
                key: "lista",
                label: "Lista",
                render: (task) => state.lists.find((l) => l.id === task.listId)?.name ?? "—",
              },
              {
                key: "status",
                label: "Status",
                render: (task) => statusDefinition(state, task.listId, task.statusId)?.name ?? "—",
              },
              {
                key: "categoria",
                label: "Categoria",
                render: (task) => {
                  const categoria = statusCategory(state, task);
                  return categoria ? (STATUS_CATEGORY_LABEL[categoria] ?? categoria) : "—";
                },
              },
              {
                key: "prioridade",
                label: "Prioridade",
                render: (task) =>
                  task.priority ? (PRIORITY_LABEL[task.priority] ?? task.priority) : "—",
              },
              {
                key: "vencimento",
                label: "Vencimento",
                render: (task) =>
                  task.dueDate ? (
                    <span
                      className="app-numero"
                      style={isOverdue(state, task, now) ? { color: "var(--erro)" } : undefined}
                    >
                      {fmt.taskDate(task.dueDate)}
                      {isOverdue(state, task, now) ? " · vencida" : ""}
                    </span>
                  ) : (
                    "—"
                  ),
              },
              {
                key: "estado",
                label: "Estado",
                render: () => <StateSeal state="ativo" />,
              },
            ]}
          />
        )}
      </CorpoDeTela>
    </div>
  );
}
