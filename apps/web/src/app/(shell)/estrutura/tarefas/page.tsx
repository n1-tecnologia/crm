"use client";

/**
 * Minhas Tarefas — o destino dos atalhos da Início e da barra global.
 *
 * A lista inteira, com o recorte explícito em abas: o que está aberto com quem
 * olha (a aba inicial: é o número que a barra global mostra), o vencido, o que
 * vence HOJE, o que vence nesta SEMANA (7 dias), tudo o que já foi atribuído a
 * quem olha (inclusive o concluído) e o Espaço de Trabalho inteiro. O total de
 * cada recorte fica sempre à vista, para ninguém achar que a lista é menor do
 * que é. A aba vem da URL e vai para ela —
 * `?recorte=abertas|vencidas|hoje|semana|minhas|todas` — para a porta da Início
 * cair direto no recorte que a fez existir e para o recorte ter link.
 *
 * WP4 (trabalho-26, trabalho-27, trabalho-28, trabalho-29): a aba inicial era
 * "Atribuídas a mim", que mistura o concluído (1.677 Tarefas, começando por
 * fechadas de 2024); agora é "Abertas". "Hoje" contava só a agenda com hora e
 * escondia a Tarefa que vence hoje: agora são as abertas que vencem hoje, com ou
 * sem hora (`vencemHoje`, a MESMA conta do "Para hoje" do Início). A tabela
 * ganhou busca e ordem, e perdeu a coluna "Estado", que ficava vazia (todo
 * recorte só tem Tarefa ativa). O título é o do menu, "Minhas Tarefas", e a
 * contagem é a do recorte aberto.
 *
 * WP2 — o recorte É o do endereço, a cada desenho (não só na montagem): os
 * links da casca com `?recorte=` (Minhas Tarefas no painel e na barra, "+ N em
 * Todas que eu vejo", "Ver as N em Minhas Tarefas") funcionam também de dentro
 * desta tela, que o Next não remonta quando só a busca muda, e voltar e avançar
 * no navegador trocam a aba. Trocar de aba grava o `?recorte=`
 * (`router.replace`, sem rolar), e a aba troca na hora, antes de o endereço
 * chegar. Sem `?recorte=` (ou com um desconhecido), vale a aba inicial do WP4.
 */

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { isOverdue, statusCategory, statusDefinition } from "@n1/dominio/derive";
import { recortesDeTarefas } from "@n1/dominio/recortes-de-tarefas";
import type { Priority, Task } from "@n1/dominio/types";
import { normalizar } from "@/features/estrutura/mencoes";
import { vencemHoje } from "@/features/estrutura/vencem-hoje";
import { PRIORITY_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { RecordList } from "@/features/shell/record-list";
import { Abas, BarraDeFiltros, ConditionMarker, CorpoDeTela, Icone, PageHeader, Select, TextoTruncado } from "@/features/shell/ui";

type Recorte = "abertas" | "vencidas" | "hoje" | "semana" | "minhas" | "todas";

const RECORTES: ReadonlyArray<{ readonly value: Recorte; readonly label: string }> = [
  { value: "abertas", label: "Abertas" },
  { value: "vencidas", label: "Vencidas" },
  { value: "hoje", label: "Hoje" },
  { value: "semana", label: "Esta semana" },
  { value: "minhas", label: "Atribuídas a mim" },
  { value: "todas", label: "Todas que eu vejo" },
];

/** O nome do parâmetro que a Início e a barra global usam para abrir num recorte. */
const PARAMETRO_DO_RECORTE = "recorte";
const RECORTE_INICIAL: Recorte = "abertas";

type Ordem = "vencimento" | "prioridade" | "titulo";
const PESO_DA_PRIORIDADE: Record<Priority, number> = { urgente: 0, alta: 1, normal: 2, baixa: 3, semPrioridade: 4 };

/** A ordem da tela: o recorte já vem por vencimento; prioridade e título reordenam sem perder o desempate. */
function ordenar(tasks: readonly Task[], ordem: Ordem): readonly Task[] {
  if (ordem === "vencimento") return tasks;
  if (ordem === "prioridade") return [...tasks].sort((a, b) => PESO_DA_PRIORIDADE[a.priority] - PESO_DA_PRIORIDADE[b.priority]);
  return [...tasks].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
}

/** O recorte que o endereço pede; sem pedido (ou um desconhecido), o inicial ("Abertas"). */
function recorteDoEndereco(pedido: string | null): Recorte {
  return RECORTES.find((r) => r.value === pedido)?.value ?? RECORTE_INICIAL;
}

export default function TarefasPage() {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const fmt = useFormat();
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  const pedido = query.get(PARAMETRO_DO_RECORTE);
  /*
    A aba escolhida vale até o endereço mudar: ela troca na hora, e quando o
    `?recorte=` que ela gravou chega (ou outro link, ou voltar e avançar no
    navegador, muda o endereço), quem manda volta a ser o endereço. O ajuste é
    no render (o padrão do `usePresenca`), sem efeito copiando o endereço para
    o estado.
  */
  const [escolha, setEscolha] = useState<{ readonly noEndereco: string | null; readonly recorte: Recorte } | null>(null);
  if (escolha !== null && escolha.noEndereco !== pedido) setEscolha(null);
  const recorte = escolha !== null && escolha.noEndereco === pedido ? escolha.recorte : recorteDoEndereco(pedido);
  const trocarRecorte = (proximo: Recorte) => {
    setEscolha({ noEndereco: pedido, recorte: proximo });
    const parametros = new URLSearchParams(query.toString());
    parametros.set(PARAMETRO_DO_RECORTE, proximo);
    router.replace(`${pathname}?${parametros.toString()}`, { scroll: false });
  };
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<Ordem>("vencimento");
  const [now] = useState(() => new Date());

  // A conta dos recortes (e a ordem de cada um) mora em `recortesDeTarefas`,
  // para o Início ler os mesmos números que estas abas mostram.
  const recortes = recortesDeTarefas(state, memberId, now);
  // trabalho-28 — "Hoje" é o que vence hoje, com ou sem hora (no fuso do Espaço de Trabalho): a mesma
  // derivação do "Para hoje" do Início, para o número do atalho ser o desta aba.
  const hoje = vencemHoje(recortes, state.workspace.locale.timezone, now);
  const porRecorte: Record<Recorte, readonly Task[]> = {
    abertas: recortes.abertas,
    vencidas: recortes.vencidas,
    hoje,
    semana: recortes.semana,
    minhas: recortes.minhas,
    todas: recortes.todas,
  };

  const termo = normalizar(busca.trim());
  const doRecorte = porRecorte[recorte];
  const ordenadas = ordenar(termo === "" ? doRecorte : doRecorte.filter((task) => normalizar(task.title).includes(termo)), ordem);

  const vazio: Record<Recorte, { readonly titulo: string; readonly dica: string }> = {
    abertas: { titulo: "Nenhuma Tarefa aberta com você.", dica: "Uma Tarefa fica aqui enquanto está atribuída a você e não foi concluída nem fechada." },
    vencidas: { titulo: "Nenhuma Tarefa sua está vencida.", dica: "Uma Tarefa aparece aqui quando passa do vencimento sem ser concluída." },
    hoje: { titulo: "Nada seu vence hoje.", dica: "Aqui ficam as Tarefas abertas com você que vencem hoje, com ou sem hora marcada." },
    semana: { titulo: "Nada seu vence nos próximos 7 dias.", dica: "Uma Tarefa aparece aqui quando alguém a atribui a você com data de vencimento." },
    minhas: { titulo: "Nada atribuído a você.", dica: "Uma Tarefa aparece aqui quando alguém a atribui a você." },
    todas: { titulo: "Nenhuma Tarefa ativa.", dica: "Uma Tarefa nasce dentro de uma Lista: abra uma Lista na Estrutura para criar." },
  };

  // A contagem é a do recorte aberto (o total de cada um já está nas abas); com busca, quantas passam dela.
  const doRecorteTotal = doRecorte.length;
  const meta =
    termo === ""
      ? `${fmt.number(doRecorteTotal)} ${doRecorteTotal === 1 ? "Tarefa" : "Tarefas"}`
      : `${fmt.number(ordenadas.length)} de ${fmt.number(doRecorteTotal)} neste recorte`;

  return (
    <div className="flex h-full flex-col">
      {/* trabalho-26 — o título é o do item de menu e da barra global: "Minhas Tarefas". */}
      <PageHeader title="Minhas Tarefas" meta={meta} />

      {/* O recorte é aba, não botão de cabeçalho: o total de cada um fica no contador. */}
      <Abas
        rotulo="Recorte das Tarefas"
        abas={RECORTES.map((opcao) => ({ chave: opcao.value, rotulo: opcao.label, contador: porRecorte[opcao.value].length }))}
        ativa={recorte}
        aoTrocar={(chave) => trocarRecorte(chave as Recorte)}
      />

      <BarraDeFiltros>
        <label className="sr-only" htmlFor="busca-de-tarefas">
          Buscar no recorte
        </label>
        <span className="relative flex min-w-48 max-w-80 flex-1 items-center">
          <Icone de={Search} tamanho="xs" className="pointer-events-none absolute" style={{ left: "var(--e-2)", color: "var(--texto-4)" }} />
          <input
            id="busca-de-tarefas"
            type="search"
            value={busca}
            onChange={(event) => setBusca(event.target.value)}
            placeholder="Buscar pelo título"
            className="campo w-full"
            style={{ height: "var(--controle-h-sm)", paddingLeft: "var(--controle-h-sm)" }}
          />
        </span>
        <span className="flex items-center gap-2">
          <label htmlFor="ordem-das-tarefas" className="app-meta">
            Ordenar por
          </label>
          <span className="w-44">
            <Select
              id="ordem-das-tarefas"
              size="sm"
              value={ordem}
              onChange={(valor) => setOrdem(valor as Ordem)}
              options={[
                { value: "vencimento", label: "Vencimento" },
                { value: "prioridade", label: "Prioridade" },
                { value: "titulo", label: "Título (A a Z)" },
              ]}
            />
          </span>
        </span>
      </BarraDeFiltros>

      <CorpoDeTela semRespiro>
        <RecordList
          items={ordenadas}
          hrefOf={(task) => `/estrutura/tarefas/${task.id}`}
          emptyTitle={termo === "" ? vazio[recorte].titulo : `Nada encontrado para “${busca.trim()}” neste recorte.`}
          emptyHint={termo === "" ? vazio[recorte].dica : "A busca olha o título das Tarefas do recorte aberto."}
          columns={[
            { key: "titulo", label: "Título", render: (task) => task.title },
            {
              key: "lista",
              label: "Lista",
              className: "max-w-[24ch]",
              render: (task) => <TextoTruncado>{state.lists.find((l) => l.id === task.listId)?.name ?? "—"}</TextoTruncado>,
            },
            {
              key: "status",
              label: "Status",
              className: "whitespace-nowrap",
              render: (task) => statusDefinition(state, task.listId, task.statusId)?.name ?? "—",
            },
            {
              key: "categoria",
              label: "Categoria",
              className: "whitespace-nowrap",
              render: (task) => {
                const categoria = statusCategory(state, task);
                return categoria ? (STATUS_CATEGORY_LABEL[categoria] ?? categoria) : "—";
              },
            },
            {
              key: "prioridade",
              label: "Prioridade",
              className: "whitespace-nowrap",
              render: (task) =>
                task.priority ? (PRIORITY_LABEL[task.priority] ?? task.priority) : "—",
            },
            {
              key: "vencimento",
              label: "Vencimento",
              className: "whitespace-nowrap",
              render: (task) =>
                task.dueDate ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="app-numero" style={isOverdue(state, task, now) ? { color: "var(--erro)" } : undefined}>
                      {fmt.taskDate(task.dueDate)}
                    </span>
                    {isOverdue(state, task, now) ? <ConditionMarker tone="danger">Vencida</ConditionMarker> : null}
                  </span>
                ) : (
                  "—"
                ),
            },
          ]}
        />
      </CorpoDeTela>
    </div>
  );
}
