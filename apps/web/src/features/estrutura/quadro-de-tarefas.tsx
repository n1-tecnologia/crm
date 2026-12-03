"use client";

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useIdsNaoConfirmados, useRun, useSession } from "@/dados/store";
import { changeTaskStatus, statusOptionRefusal } from "@n1/dominio/operations";
import { effectiveLifecycleOfTask, taskWriteRefusal, type effectiveListConfig } from "@n1/dominio/derive";
import { STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { useRecente } from "@/features/shell/recente";
import { ColunaDeQuadro, VazioDaColuna } from "@/features/shell/quadro";
import { ActionMenu, Button, ConfirmDialog, limparMotivoDoDominio, RolagemNoTopo, type ItemDeMenu } from "@/features/shell/ui";
import { BotaoDeMais, CompositorNoGrupo, SELETOR_DO_MAIS } from "@/features/estrutura/novo-no-grupo";
import { CartaoDeTarefa, nomeDoCartaoDeTarefa } from "@/features/estrutura/cartao-de-tarefa";
import { useMoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import { MOTIVO_DA_CONTA_ARQUIVADA, quitacoesDaLista, statusDeHistorico, valorDaConta, type FinanceProfile } from "@/features/estrutura/financeiro/lens";
import { fatiaDaPagina, naOrdemDoEstado, ordenarContas, primeiraDaProxima } from "@/features/estrutura/financeiro/pagina-de-contas";
import { useContasAVista } from "@/features/estrutura/financeiro/use-contas-a-vista";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";

type Definition = NonNullable<
  ReturnType<typeof effectiveListConfig>
>["statusSet"]["definitions"][number];

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

/** Uma mudança de Status do Quadro: a Tarefa e o Status de destino. */
type MudancaDeStatus = { readonly taskId: string; readonly statusId: string };

/** O invólucro do "Mostrar"/"Recolher" de uma coluna de conclusão (U-034): o foco o acha por aqui, não pelo nome. */
const SELETOR_DO_ALTERNAR_DA_COLUNA = "[data-alternar-coluna]";

/**
 * MUDAR O STATUS NO QUADRO (segunda passada, U-049), o mesmo para o Quadro das Listas e o conversacional:
 *
 * - o ⋯ do cartão pergunta antes, com a pergunta da tabela ("Mudar o Status de “X” para “Y”?", "Mudar para “Y”"): na
 *   lente financeira, "em lançamento omie" ou "pago" põem o Financeiro para andar (o Agente lança no Omie), e a tabela,
 *   o popup, o Calendário e a Linha do tempo já perguntavam. Na lente, o ARRASTE de uma conta também pergunta;
 * - confirmada a mudança, o foco segue o cartão até a coluna nova: o cartão (e o ⋯ que tinha o foco) desmonta na coluna
 *   de origem, e o foco cairia no `<body>`. Se a Tarefa sai do filtro com o Status novo, o foco vai ao "+" da coluna de
 *   destino. O cartão é achado pelo `data-cartao` (`CartaoDeQuadro.idDoCartao`), e as colunas pelo `trilho`;
 * - fechar o compositor de uma coluna devolve o foco ao "+" dela (U-191, como a tabela).
 *
 * O `dialogo` mora FORA da `RolagemNoTopo` (Lei 2: o corpo dela rola de lado, e um diálogo `fixed` lá dentro ficaria
 * preso).
 */
export function useMudarStatusNoQuadro({
  tasks,
  definitions,
  report,
  onError,
  financeiro,
}: {
  readonly tasks: readonly Task[];
  readonly definitions: readonly Pick<Definition, "id" | "name">[];
  readonly report: Report | undefined;
  readonly onError: (message: string | null) => void;
  readonly financeiro?: FinanceProfile;
}): {
  /** O contêiner das colunas (o filho da `RolagemNoTopo`): cada filho `.trilho` é uma coluna, na ordem das definições. */
  readonly trilho: RefObject<HTMLDivElement | null>;
  readonly dialogo: ReactNode;
  /** Grava na hora (o arraste fora da lente); `focar` leva o foco ao cartão na coluna nova. */
  readonly mudarStatus: (task: Task, statusId: string, focar: boolean) => void;
  /** Pergunta antes de gravar (o ⋯ do cartão, o arraste de uma conta). */
  readonly pedirConfirmacao: (task: Task, statusId: string) => void;
  /** O "+" de uma coluna recebe o foco (o compositor dela vai fechar). */
  readonly focarMaisDaColuna: (statusId: string) => void;
} {
  const run = useRun();
  const fmt = useFormat();
  const trilho = useRef<HTMLDivElement>(null);
  const [confirmando, setConfirmando] = useState<MudancaDeStatus | null>(null);
  /** O cartão que recebe o foco depois do desenho em que a Tarefa já está no Status novo. */
  const focarDepois = useRef<MudancaDeStatus | null>(null);

  const colunaDe = (statusId: string): Element | undefined => {
    const indice = definitions.findIndex((definition) => definition.id === statusId);
    if (indice < 0 || !trilho.current) return undefined;
    return [...trilho.current.children].filter((no) => no.classList.contains("trilho"))[indice];
  };
  const focarMaisDaColuna = (statusId: string) => colunaDe(statusId)?.querySelector<HTMLElement>(SELETOR_DO_MAIS)?.focus();

  useEffect(() => {
    const pedido = focarDepois.current;
    if (pedido === null) return;
    const tarefa = tasks.find((task) => task.id === pedido.taskId);
    // O Status novo ainda não chegou a esta tela: o pedido espera o próximo desenho.
    if (tarefa && tarefa.statusId !== pedido.statusId) return;
    focarDepois.current = null;
    const cartao = [...(trilho.current?.querySelectorAll<HTMLElement>("[data-cartao]") ?? [])].find((no) => no.dataset.cartao === pedido.taskId);
    if (cartao) {
      cartao.focus();
      return;
    }
    // Terceira passada · P3-4 (U-034): na coluna RECOLHIDA o cartão não está à vista; o foco vai ao "Mostrar" dela, que
    // diz quantas há e abre a coluna. Sem ele (a Tarefa saiu do filtro), ao "+" da coluna, como antes.
    const mostrar = colunaDe(pedido.statusId)?.querySelector<HTMLElement>(`${SELETOR_DO_ALTERNAR_DA_COLUNA} button[aria-expanded="false"]`);
    if (mostrar) mostrar.focus();
    else focarMaisDaColuna(pedido.statusId);
  });

  const mudarStatus = (task: Task, statusId: string, focar: boolean) => {
    if (task.statusId === statusId) return;
    const destino = definitions.find((definition) => definition.id === statusId);
    const result = run((data, eu) => changeTaskStatus(data, eu, task.id, statusId));
    if (result.ok && focar) focarDepois.current = { taskId: task.id, statusId };
    if (result.ok && report) report(result, `“${task.title}” foi para ${destino?.name ?? "outro Status"}.`);
    else onError(result.ok ? null : result.error);
  };
  const pedirConfirmacao = (task: Task, statusId: string) => {
    if (task.statusId !== statusId) setConfirmando({ taskId: task.id, statusId });
  };

  const aConfirmar = confirmando ? tasks.find((task) => task.id === confirmando.taskId) : undefined;
  const destino = confirmando ? definitions.find((definition) => definition.id === confirmando.statusId) : undefined;
  const vence = aConfirmar?.dueDate ? fmt.taskDate(aConfirmar.dueDate) : undefined;
  const regras = "A mudança de Status passa pelas regras da Lista e fica na Atividade.";
  const dialogo = (
    <ConfirmDialog
      open={confirmando !== null}
      title={`Mudar o Status de “${aConfirmar?.title ?? ""}” para “${destino?.name ?? ""}”?`}
      description={
        financeiro
          ? `${fmt.money({ amount: aConfirmar ? valorDaConta(aConfirmar) : 0, currency: "BRL" })} · ${vence ? `vence ${vence}` : "sem vencimento"}. ${regras}`
          : `${vence ? `Vence ${vence}. ` : ""}${regras}`
      }
      confirmLabel={destino ? `Mudar para “${destino.name}”` : "Confirmar"}
      onConfirm={() => {
        if (confirmando && aConfirmar) mudarStatus(aConfirmar, confirmando.statusId, true);
        setConfirmando(null);
      }}
      onCancel={() => setConfirmando(null)}
    />
  );

  return { trilho, dialogo, mudarStatus, pedirConfirmacao, focarMaisDaColuna };
}

/**
 * Quantos cartões uma coluna de uma Lista FINANCEIRA desenha por vez. Contas a
 * pagar tem 2.902 contas em "pago": montar todas travava a página (U-166). A
 * coluna mostra a primeira página e diz quantas faltam; "Mostrar mais"
 * acrescenta outra.
 *
 * WP6b (pente fino): só a Lista financeira pagina, ordena e guarda as contas à
 * vista; o Quadro das outras Listas operacionais segue como era (todos os
 * cartões, na ordem que chegam). Este arquivo é do pacote da Estrutura: a
 * paginação de todo Quadro fica como pendência dele.
 */
export const CARTOES_POR_COLUNA = 30;

/**
 * Terceira passada · P3-4 (U-034): a coluna de CONCLUSÃO nasce recolhida, com a contagem e "Mostrar". Fora da lente
 * financeira, é a de categoria concluída ou fechada (as 28 concluídas da Lista do Flow IA esticavam o corpo a 7.782 px e
 * empurravam o que pede trabalho para baixo das colunas compridas). Na lente, é a de HISTÓRICO (`statusDeHistorico`: pago
 * e negado; recebido, descartado e estornado), a mesma régua dos grupos recolhidos da tabela: "aprovado" é de categoria
 * concluída mas ainda espera o "pago" do Aprovador, e ficaria escondido justo onde há trabalho.
 */
export function colunaDeConclusao(definition: Pick<Definition, "id" | "category">, financeiro?: FinanceProfile): boolean {
  if (financeiro) return statusDeHistorico(financeiro, definition.id);
  return definition.category === "concluido" || definition.category === "fechado";
}

/**
 * O Quadro das Listas operacionais — e das Contas (Financeiro) — no quadro
 * padrão (`features/shell/quadro.tsx`): a mesma coluna e a mesma anatomia de
 * cartão do quadro de Negócios (fim de 2026-09-23: "tudo que for quadro, a
 * visualização deve ser igual à da segunda imagem"). Numa Lista financeira a
 * coluna soma o valor das Contas e o cartão destaca o valor. O "+" do cabeçalho
 * da coluna é o único gatilho de criação: a coluna vazia só diz que está vazia
 * (como no quadro de Negócios, WP5) e continua sendo o alvo do arraste.
 *
 * Segunda passada (G2, U-049): cada cartão tem o ⋯ ("Mais opções de …"), fora do
 * botão dele, com a seção "Mudar Status" e "Mover para outra Lista…": pelo
 * teclado o cartão não tinha como mudar de coluna. O Status escolhido ali pede a
 * confirmação da tabela, e o foco segue o cartão até a coluna nova
 * (`useMudarStatusNoQuadro`); na lente, o arraste de uma conta também pergunta.
 * O "+" se chama "Nova Tarefa em “X”" ("Nova conta em “X”" na lente, "Nova
 * solicitação em “X”" nas Solicitações de pagamento).
 */
export function QuadroDeTarefas({
  state,
  tasks,
  definitions,
  onError,
  openTask,
  financeiro,
  onCreateInGroup,
  seletorDeTipo,
  criacaoRecusada,
  report,
  solicitacoes = false,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly definitions: readonly Definition[];
  readonly onError: (message: string | null) => void;
  readonly openTask: (taskId: string) => void;
  /** A lente financeira da Lista: a coluna soma e o cartão destaca o valor. */
  readonly financeiro?: FinanceProfile;
  /** O "+" da coluna: a Tarefa nasce naquele Status. */
  readonly onCreateInGroup?: (title: string, statusId: string, taskTypeId?: string) => boolean;
  readonly seletorDeTipo?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
  readonly criacaoRecusada?: string;
  /** O aviso do arraste que gravou (WP4, escritor-A-22): a Tarefa e para onde foi. A recusa segue por `onError`. */
  readonly report?: (result: { ok: boolean; error?: string }, message: string) => void;
  /** A Lista das Solicitações de pagamento (U-175): o "+" e o vazio falam em solicitação, como a tabela dela. */
  readonly solicitacoes?: boolean;
}) {
  const fmt = useFormat();
  const [dragging, setDragging] = useState<string | null>(null);
  const recente = useRecente();
  const [criandoEm, setCriandoEm] = useState<string | null>(null);
  /** Quantos cartões cada coluna desenha; sem entrada, uma página. Só na Lista financeira. */
  const [limites, setLimites] = useState<ReadonlyMap<string, number>>(new Map());
  /** A conta recém-criada, a solta numa coluna, a não confirmada e a aberta: à vista mesmo além da página, no topo da coluna. */
  const aVista = useContasAVista(tasks, financeiro !== undefined);
  /** O cartão que o "Mostrar mais" acabou de trazer: o foco vai para ele (na última página, o botão some). */
  const focarDepois = useRef<{ readonly coluna: HTMLElement; readonly indice: number } | null>(null);
  /** O rodapé de cada coluna: dele se acha a coluna na hora do clique. */
  const rodapes = useRef(new Map<string, HTMLSpanElement>());
  useEffect(() => {
    const alvo = focarDepois.current;
    if (alvo === null) return;
    focarDepois.current = null;
    alvo.coluna.querySelectorAll<HTMLElement>(".card-negocio")[alvo.indice]?.focus();
  });
  const motivoDoMais = onCreateInGroup ? criacaoRecusada : (criacaoRecusada ?? "Esta Lista não recebe Tarefas novas.");
  // As palavras do que a Lista guarda: a conta (na lente), a solicitação (U-175) ou a Tarefa.
  const nomeDoItem = financeiro ? "conta" : solicitacoes ? "solicitação" : "Tarefa";
  const novoItem = financeiro ? "Nova conta" : solicitacoes ? "Nova solicitação" : "Nova Tarefa";
  const { memberId } = useSession();
  // D-15: a Tarefa que o servidor ainda não confirmou não muda de Status nem de Lista pelo ⋯.
  const naoConfirmados = useIdsNaoConfirmados();
  const { openMove } = useMoveTaskDialog();
  const { trilho, dialogo, mudarStatus, pedirConfirmacao, focarMaisDaColuna } = useMudarStatusNoQuadro({
    tasks,
    definitions,
    report,
    onError,
    ...(financeiro ? { financeiro } : {}),
  });
  /**
   * O ⋯ do cartão (U-049): o caminho do teclado para o que o arraste faz. Na lente, as contas não mudam de Lista.
   * Terceira passada · P3-4 (U-166): os itens são uma função, montada só com o ⋯ aberto: a seção "Mudar Status" pergunta
   * ao domínio por Status, e cada um dos até 240 cartões à vista fazia isso a cada desenho do Quadro.
   */
  const itensDoCartao = (task: Task): ItemDeMenu[] => {
    const salvando = naoConfirmados.has(task.id);
    const escreve = taskWriteRefusal(state, memberId, task.id) === undefined;
    const ativa = effectiveLifecycleOfTask(state, task.id) === "ativo";
    const recusa = salvando
      ? "Salvando…"
      : !escreve
        ? financeiro
          ? "Você não altera esta conta."
          : "Você não altera esta Tarefa."
        : !ativa
          ? financeiro
            ? MOTIVO_DA_CONTA_ARQUIVADA
            : "Uma Tarefa arquivada ou na lixeira é somente leitura."
          : undefined;
    return [
      ...(financeiro ? [] : [{ label: "Mover para outra Lista…", onSelect: () => openMove(task.id), ...(recusa ? { disabledReason: recusa } : {}) }]),
      ...[...definitions]
        .filter((d) => d.id !== task.statusId)
        .sort((a, b) => a.order - b.order)
        .map((d, i): ItemDeMenu => {
          // A recusa do domínio, lida direto aqui: sem código de regra nem plural de máquina (U-064).
          const motivo = recusa ?? limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, d.id));
          return {
            label: d.name,
            chave: `status-${d.id}`,
            // A pergunta da tabela antes de gravar (U-049): o foco volta ao cartão, já na coluna nova.
            onSelect: () => pedirConfirmacao(task, d.id),
            motivoNaDica: true,
            ...(i === 0 ? { secao: "Mudar Status" } : {}),
            ...(motivo ? { disabledReason: motivo } : {}),
          };
        }),
    ];
  };
  const menuDoCartao = (task: Task) => (
    <ActionMenu label={`Mais opções de ${nomeDoCartaoDeTarefa(task)}`} menuClassName="w-72" items={() => itensDoCartao(task)} />
  );
  /*
   * Terceira passada · P3-4 (U-034): a coluna de conclusão (`colunaDeConclusao`) com cartões nasce recolhida, com a
   * contagem e "Mostrar"; a escolha da pessoa (mostrar, recolher) vale até sair da tela, como os grupos da tabela da
   * lente. Soltar um cartão nela continua mudando o Status (o `onDrop` é da coluna inteira), e ela segue recolhida.
   */
  const [escolhaDaColuna, setEscolhaDaColuna] = useState<ReadonlyMap<string, boolean>>(new Map());
  const recolhida = (definition: Definition, quantas: number): boolean => {
    const escolha = escolhaDaColuna.get(definition.id);
    return escolha === undefined ? quantas > 0 && colunaDeConclusao(definition, financeiro) : !escolha;
  };
  /** O "Mostrar" ou o "Recolher" que recebe o foco depois do desenho: o botão que o tinha troca de lugar no gesto. */
  const focarAlternar = useRef<string | null>(null);
  useEffect(() => {
    const statusId = focarAlternar.current;
    if (statusId === null) return;
    focarAlternar.current = null;
    [...(trilho.current?.querySelectorAll<HTMLElement>(SELETOR_DO_ALTERNAR_DA_COLUNA) ?? [])]
      .find((no) => no.dataset.alternarColuna === statusId)
      ?.querySelector("button")
      ?.focus();
  });
  const alternarColuna = (definition: Definition, mostrar: boolean) => {
    focarAlternar.current = definition.id;
    setEscolhaDaColuna((atual) => new Map(atual).set(definition.id, mostrar));
  };
  const itens = financeiro ? "contas" : solicitacoes ? "solicitações" : "Tarefas";
  const recolhidas = (quantas: number) =>
    fmt.contagem(quantas, `${nomeDoItem} recolhida`, `${itens} recolhidas`);
  /*
   * A ordem antes do corte (PADRÕES §15), só na Lista financeira: a da
   * Visualização, quando ela ordena; senão, as colunas abertas por vencimento e
   * as de histórico (pago, negado; recebido, descartado) do mais recente para o
   * mais antigo. O índice das quitações sai uma vez por render.
   */
  const ordemDaVisualizacao = financeiro === undefined || !naOrdemDoEstado(state, tasks);
  // Uma passada só: cada Tarefa na coluna do Status dela (era um `filter` das Tarefas por coluna).
  const porStatus = new Map<string, Task[]>();
  for (const task of tasks) {
    const daColuna = porStatus.get(task.statusId);
    if (daColuna) daColuna.push(task);
    else porStatus.set(task.statusId, [task]);
  }
  // O índice das quitações só sai quando uma coluna de histórico está aberta (U-034: elas nascem recolhidas).
  const quitacoes =
    financeiro && !ordemDaVisualizacao && definitions.some((d) => statusDeHistorico(financeiro, d.id) && !recolhida(d, porStatus.get(d.id)?.length ?? 0))
      ? quitacoesDaLista(state, financeiro.listId)
      : undefined;
  const mostrarMais = (statusId: string, ordenados: readonly Task[], limite: number) => {
    const coluna = rodapes.current.get(statusId)?.closest<HTMLElement>(".trilho");
    const proximo = primeiraDaProxima(ordenados, limite, aVista, CARTOES_POR_COLUNA);
    const depois = fatiaDaPagina(ordenados, limite + CARTOES_POR_COLUNA, aVista, CARTOES_POR_COLUNA).visiveis;
    focarDepois.current = coluna && proximo ? { coluna, indice: depois.indexOf(proximo) } : null;
    setLimites((atual) => new Map(atual).set(statusId, limite + CARTOES_POR_COLUNA));
  };

  const drop = (statusId: string) => {
    if (!dragging) return;
    const arrastada = tasks.find((task) => task.id === dragging);
    setDragging(null);
    // Soltar na própria coluna não muda nada: nada a gravar, nada a avisar.
    if (!arrastada || arrastada.statusId === statusId) return;
    // A conta pergunta antes, como na tabela da lente: o Status dela põe o Financeiro para andar.
    if (financeiro) pedirConfirmacao(arrastada, statusId);
    else mudarStatus(arrastada, statusId, false);
  };

  return (
    <>
      {dialogo}
    <RolagemNoTopo>
      <div ref={trilho} className="flex gap-4">
        {definitions.map((definition) => {
          const group = porStatus.get(definition.id) ?? [];
          const soma = financeiro ? group.reduce((total, task) => total + valorDaConta(task), 0) : 0;
          const limite = limites.get(definition.id) ?? CARTOES_POR_COLUNA;
          // U-034: a coluna de conclusão com cartões, recolhida (pela regra ou pela pessoa), não desenha nenhum: nem
          // ordena nem corta a página (as 2.902 pagas de Contas a pagar ficam para quando ela abrir).
          const fechada = recolhida(definition, group.length);
          const alternavel = colunaDeConclusao(definition, financeiro) && group.length > 0;
          const ordenados =
            !fechada && financeiro && !ordemDaVisualizacao && group.length > 1
              ? ordenarContas(state, group, statusDeHistorico(financeiro, definition.id), quitacoes)
              : group;
          const fatia = financeiro && !fechada ? fatiaDaPagina(ordenados, limite, aVista, CARTOES_POR_COLUNA) : undefined;
          const visiveis = fatia?.visiveis ?? group;
          return (
            <ColunaDeQuadro
              key={definition.id}
              contagem={group.length}
              nome={definition.name}
              cor={definition.color}
              onDrop={() => drop(definition.id)}
              mais={
                <BotaoDeMais
                  rotulo={definition.name}
                  oQue={novoItem}
                  aberto={criandoEm === definition.id}
                  onClick={() => {
                    // Criar numa coluna recolhida a abre: a Tarefa que nasce ali fica à vista.
                    if (criandoEm !== definition.id && fechada) setEscolhaDaColuna((atual) => new Map(atual).set(definition.id, true));
                    setCriandoEm((atual) => (atual === definition.id ? null : definition.id));
                  }}
                  {...(motivoDoMais ? { motivo: motivoDoMais } : {})}
                />
              }
              subtitulo={`${STATUS_CATEGORY_LABEL[definition.category] ?? definition.category}${financeiro ? ` · ${fmt.money({ amount: soma, currency: "BRL" })}` : ""}`}
              {...(fatia && fatia.faltam > 0
                ? {
                    rodape: (
                      <span
                        ref={(no) => {
                          if (no) rodapes.current.set(definition.id, no);
                          else rodapes.current.delete(definition.id);
                        }}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <span className="app-numero">
                          Mostrando {fmt.number(visiveis.length)} de {fmt.number(group.length)}
                        </span>
                        {/* O botão diz de que coluna é: o mesmo nome em toda coluna não dizia. */}
                        <Button size="sm" variant="ghost" onClick={() => mostrarMais(definition.id, ordenados, limite)}>
                          {`Mostrar mais ${fmt.number(fatia.proximas || Math.min(CARTOES_POR_COLUNA, fatia.faltam))} `}
                          <span className="sr-only">{`em ${definition.name}`}</span>
                        </Button>
                      </span>
                    ),
                  }
                : {})}
            >
              {alternavel && !fechada ? (
                // U-034: a coluna de conclusão aberta pela pessoa se recolhe de novo pelo mesmo lugar.
                <span data-alternar-coluna={definition.id} className="flex justify-end">
                  <Button size="sm" variant="ghost" aria-expanded={true} onClick={() => alternarColuna(definition, false)}>
                    {"Recolher "}
                    <span className="sr-only">{`${fmt.contagem(group.length, nomeDoItem, itens)} em “${definition.name}”`}</span>
                  </Button>
                </span>
              ) : null}
              {criandoEm === definition.id && onCreateInGroup ? (
                <CompositorNoGrupo
                  placeholder={financeiro ? `${financeiro.labels.novaPlaceholder} em “${definition.name}”` : `${novoItem} em “${definition.name}”`}
                  onCreate={(title, taskTypeId) => onCreateInGroup(title, definition.id, taskTypeId)}
                  seletor={seletorDeTipo}
                  onCancel={() => {
                    // Desistir (ou criar) devolve o foco ao "+" da coluna, não ao <body> (U-191, como a tabela).
                    focarMaisDaColuna(definition.id);
                    setCriandoEm(null);
                  }}
                  {...(financeiro ? { motivoSemTitulo: "Escreva o nome da conta." } : {})}
                />
              ) : null}
              {group.length === 0 ? (
                <VazioDaColuna texto={`Nenhuma ${nomeDoItem} em “${definition.name}”.`} />
              ) : fechada ? (
                // U-034: recolhida, a coluna diz quantas guarda e mostra pelo "Mostrar", que leva o nome dela.
                <span
                  data-alternar-coluna={definition.id}
                  className="grid justify-items-center gap-2 rounded-[var(--r-painel)] border border-[var(--linha)] px-2 py-4 text-center"
                >
                  <span className="app-sm" style={{ color: "var(--texto-3)" }}>
                    {recolhidas(group.length)}
                  </span>
                  <Button size="sm" variant="ghost" aria-expanded={false} onClick={() => alternarColuna(definition, true)}>
                    {"Mostrar "}
                    <span className="sr-only">{`${fmt.contagem(group.length, nomeDoItem, itens)} em “${definition.name}”`}</span>
                  </Button>
                </span>
              ) : (
                visiveis.map((task) => (
                  <CartaoDeTarefa
                    key={task.id}
                    state={state}
                    task={task}
                    {...(financeiro ? { financeiro } : {})}
                    onOpen={() => openTask(task.id)}
                    onDragStart={() => setDragging(task.id)}
                    onDragEnd={() => setDragging(null)}
                    recente={task.id === recente}
                    menu={menuDoCartao(task)}
                  />
                ))
              )}
            </ColunaDeQuadro>
          );
        })}
      </div>
    </RolagemNoTopo>
    </>
  );
}
