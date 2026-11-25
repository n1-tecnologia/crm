"use client";

/**
 * A TABELA DE TAREFAS de uma Lista — o mesmo desenho da tabela do Financeiro,
 * porque é o mesmo sistema: só mudam as palavras. Grupos por Status com a
 * régua (chevron, a caixa do Status, a contagem, o "+"), as linhas com as
 * colunas que importam (Tarefa, Responsável, Vencimento, Prioridade, Tipo,
 * Status — e, na Lista conversacional, Contato e Canal), as ações rápidas que
 * aparecem no hover à esquerda do "…", e o menu com "Mover para outra Lista…" e
 * a seção "Mudar Status", um item por Status, com a mesma confirmação.
 *
 * Um grupo sem Tarefa não aparece, a não ser que o filtro o escolha ou que o
 * compositor esteja aberto nele. A linha inteira abre a Tarefa; um clique que
 * nasce num controle continua sendo dele.
 *
 * ARMADILHA (a mesma do Financeiro): sem wrapper com `overflow-x: auto` — ele
 * viraria contêiner de rolagem nos dois eixos e o `thead` fixo deixaria de
 * grudar. Quem rola é o corpo da tela; as colunas menos úteis somem por
 * degrau de largura do contêiner.
 */

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Minus,
  type LucideIcon,
} from "lucide-react";
import { useIdsNaoConfirmados, useRun, useSession } from "@/dados/store";
import { useRecente } from "@/features/shell/recente";
import { changeTaskStatus, statusOptionRefusal } from "@n1/dominio/operations";
import {
  effectiveLifecycleOfTask,
  isBlocked,
  isOverdue,
  isTerminalCategory,
  statusCategory,
  taskWriteRefusal,
} from "@n1/dominio/derive";
import { useMoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import type { DataState } from "@n1/dominio/state";
import type { Priority, StatusDefinition, Task, ViewFilters } from "@n1/dominio/types";
import { useResumoDaTarefa } from "@/dados/crm/tarefas-conversacionais";
import { PilulaDaQualificacao, PilulaDoEstadoDaConversa, RostoDoContato } from "@/features/estrutura/cartao-conversacional";
import { SeloDoProvedor } from "@/features/crm/selo-do-provedor";
import { PRIORITY_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  ActionMenu,
  ActorAvatar,
  ConditionMarker,
  ConfirmDialog,
  EmptyState,
  Icone,
  Pilula,
  StateSeal,
  TextoTruncado,
} from "@/features/shell/ui";
import { BotaoDeMais, CompositorNoGrupo } from "@/features/estrutura/novo-no-grupo";
import { iconeDeTipo } from "@/features/estrutura/icone-de-tipo";

/**
 * C35 / 14-15 — o Contato da linha, do resumo da api (a Tarefa guarda só o id). Sem resumo ainda, o travessão.
 * Fase 15 (D-15-05): a Empresa e a qualificação do Contato voltam junto do nome.
 */
export function CelulaDoContato({ taskId }: { readonly taskId: string }) {
  const resumo = useResumoDaTarefa(taskId);
  const contato = resumo?.contato;
  const empresa = resumo?.empresa;
  return (
    <td>
      {contato ? (
        <span className="grid gap-0.5">
          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--texto)" }}>
            <RostoDoContato nome={contato.nome} tamanho="normal" />
            <TextoTruncado className="max-w-[14ch]">{contato.nome}</TextoTruncado>
          </span>
          {empresa ? <TextoTruncado className="app-meta max-w-[18ch]">{empresa.nome}</TextoTruncado> : null}
          {resumo?.qualificacaoId ? (
            <span className="flex flex-wrap items-center gap-1">
              <PilulaDaQualificacao qualificacaoId={resumo.qualificacaoId} />
            </span>
          ) : null}
        </span>
      ) : (
        <span style={{ color: "var(--texto-4)" }}>—</span>
      )}
    </td>
  );
}

/**
 * C35 / 14-15 — o Canal da linha, do resumo da api. WP4 (trabalho-49): numa tabela de largura média o Canal é UM
 * selo (o nome); o selo do provedor só aparece com folga (@6xl). O estado da Conversa (D-15-05) mudou para a célula
 * do Status (`EstadoDaConversaNaLinha`): três selos por linha faziam a Lista conversacional passar da tela em 1366 px,
 * e escondê-lo abaixo de @6xl o tirava da linha justo nessa largura.
 */
export function CelulaDoCanal({ taskId }: { readonly taskId: string }) {
  const resumo = useResumoDaTarefa(taskId);
  const canal = resumo?.canal;
  return (
    <td className="hidden @4xl:table-cell">
      {canal ? (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <Pilula tom="neutro" className="max-w-[16ch]">
            <TextoTruncado>{canal.nome}</TextoTruncado>
          </Pilula>
          <span className="hidden items-center gap-1.5 @6xl:inline-flex">
            <SeloDoProvedor canal={canal} />
          </span>
        </span>
      ) : (
        <span style={{ color: "var(--texto-4)" }}>—</span>
      )}
    </td>
  );
}

/** O estado da Conversa da linha (aberta, pendente, resolvida), na célula do Status: em toda largura, sob o Status. */
export function EstadoDaConversaNaLinha({ taskId }: { readonly taskId: string }) {
  const resumo = useResumoDaTarefa(taskId);
  return <PilulaDoEstadoDaConversa conversa={resumo?.conversa ?? null} />;
}

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

const PRIORITY_ICON: Record<Priority, { readonly icone: LucideIcon; readonly cor: string }> = {
  urgente: { icone: AlertTriangle, cor: "var(--erro)" },
  alta: { icone: ArrowUp, cor: "var(--aviso)" },
  normal: { icone: Minus, cor: "var(--texto-4)" },
  baixa: { icone: ArrowDown, cor: "var(--texto-4)" },
  semPrioridade: { icone: Minus, cor: "var(--texto-4)" },
};

export function TabelaDeTarefas({
  state,
  tasks,
  definitions,
  filters,
  openTask,
  report,
  onCreateInGroup,
  seletorDeTipo,
  criacaoRecusada,
  selected,
  onToggle,
  onToggleMany,
  selecionando = false,
  rotulo = "Tarefa",
  onMais,
  conversacional = false,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly definitions: readonly StatusDefinition[];
  /** Um grupo vazio só aparece quando o filtro pede por ele. */
  readonly filters: ViewFilters;
  readonly openTask: (taskId: string) => void;
  readonly report: Report;
  /** O "+" do grupo: a Tarefa nasce naquele Status. Ausente = a Lista não recebe Tarefa. */
  readonly onCreateInGroup?: (title: string, statusId: string, taskTypeId?: string) => boolean;
  /** O seletor de Tipo do compositor de grupo; `undefined` quando não há escolha. */
  readonly seletorDeTipo?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
  readonly criacaoRecusada?: string;
  /** Modo de seleção em lote: presente, cada linha ganha uma caixa. */
  readonly selected?: ReadonlySet<string>;
  readonly onToggle?: (taskId: string) => void;
  readonly onToggleMany?: (ids: readonly string[], on: boolean) => void;
  readonly selecionando?: boolean;
  /** A palavra da coluna e dos vazios: "Tarefa", ou "Negócio" na cópia do Funil. */
  readonly rotulo?: string;
  /** O "+" do grupo faz OUTRA coisa (iniciar uma conversa naquela Etapa) em vez de abrir o compositor. */
  readonly onMais?: (statusId: string) => void;
  /** C35 — a Lista conversacional ganha as colunas Contato e Canal, lidas dos Vínculos da Tarefa. */
  readonly conversacional?: boolean;
}) {
  const fmt = useFormat();
  const run = useRun();
  const recente = useRecente();
  const router = useRouter();
  // D-15: a Tarefa que o servidor ainda não confirmou aparece, mas não abre.
  const naoConfirmados = useIdsNaoConfirmados();
  const { memberId } = useSession();
  const now = useMemo(() => new Date(), []);
  const [fechados, setFechados] = useState<ReadonlySet<string>>(new Set());
  const [criandoEm, setCriandoEm] = useState<string | null>(null);
  // "Mover para outra Lista…" do ⋯ da linha: o mesmo diálogo da ficha, hospedado pela página da Lista.
  const { openMove } = useMoveTaskDialog();
  const [confirmando, setConfirmando] = useState<{
    taskId: string;
    statusId: string;
    /** O nome do Status de destino. */
    nome: string;
  } | null>(null);

  const alternar = (grupo: string) =>
    setFechados((atual) => {
      const n = new Set(atual);
      if (n.has(grupo)) n.delete(grupo);
      else n.add(grupo);
      return n;
    });

  // Os grupos na ordem do Conjunto de Status.
  const grupos = [...definitions]
    .sort((a, b) => a.order - b.order)
    .map((definition) => ({
      definition,
      itens: tasks.filter((t) => t.statusId === definition.id),
    }))
    .filter(
      ({ definition, itens }) =>
        itens.length > 0 ||
        filters.statusId === definition.id ||
        (filters.statusId === undefined && filters.statusCategory === definition.category) ||
        criandoEm === definition.id,
    );

  // A ação rápida de concluir: o primeiro Status terminal do Conjunto.
  const terminal = [...definitions]
    .sort((a, b) => a.order - b.order)
    .find((d) => isTerminalCategory(d.category));
  const motivoDoMais = onMais ? undefined : onCreateInGroup ? criacaoRecusada : (criacaoRecusada ?? "Esta Lista não recebe Tarefas novas.");

  // Mudar de Status (não de lugar: "Mover para outra Lista…" é outro gesto). O aviso é o mesmo do arraste no Quadro.
  const mudarStatus = (task: Task, statusId: string, nome: string) => {
    const r = run((data, me) => changeTaskStatus(data, me, task.id, statusId));
    report(r, `“${task.title}” foi para ${nome}.`);
  };
  const aConfirmar = confirmando ? tasks.find((t) => t.id === confirmando.taskId) : undefined;
  const escondeControle = "button, a, input, select, textarea, [role=menu], [role=listbox]";
  // As faixas (régua do grupo, compositor, vazio) atravessam todas as colunas.
  const colunas = conversacional ? 10 : 8;

  return (
    <>
      {/* O diálogo mora FORA do `@container` (Lei 2): `container-type` faz do invólucro o bloco de
          contenção do `fixed`, e o diálogo ficaria preso nele em vez de cobrir a tela. */}
      <ConfirmDialog
        open={confirmando !== null}
        title={`Mudar o Status de “${aConfirmar?.title ?? ""}” para “${confirmando?.nome ?? ""}”?`}
        description={`${aConfirmar?.dueDate ? `Vence ${fmt.taskDate(aConfirmar.dueDate)}. ` : ""}A mudança de Status passa pelas regras da Lista e fica na Atividade.`}
        confirmLabel={confirmando ? `Mudar para “${confirmando.nome}”` : "Confirmar"}
        onConfirm={() => {
          if (confirmando && aConfirmar) mudarStatus(aConfirmar, confirmando.statusId, confirmando.nome);
          setConfirmando(null);
        }}
        onCancel={() => setConfirmando(null)}
      />
      <div className="@container">
      <table className="tabela">
        <thead>
          <tr>
            <th className="app-coluna" data-vazia="true" style={{ width: "2rem", paddingInline: "var(--e-2)" }}>
              {selecionando ? <span className="sr-only">Selecionar</span> : null}
            </th>
            <th className="app-coluna">{rotulo}</th>
            {conversacional ? (
              <>
                <th className="app-coluna">Contato</th>
                <th className="app-coluna hidden @4xl:table-cell">Canal</th>
              </>
            ) : null}
            <th className="app-coluna hidden @3xl:table-cell">Responsável</th>
            <th className="app-coluna">Vencimento</th>
            <th className="app-coluna hidden @5xl:table-cell">Prioridade</th>
            <th className="app-coluna hidden @6xl:table-cell">Tipo</th>
            <th className="app-coluna">Status</th>
            <th className="app-coluna" data-vazia="true" style={{ width: "1%" }}>
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        {grupos.map(({ definition, itens }) => {
          const fechado = fechados.has(definition.id);
          const todos = itens.length > 0 && itens.every((t) => selected?.has(t.id));
          return (
            <tbody key={definition.id} className="cascata">
              <tr data-faixa="true">
                <td colSpan={colunas}>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => alternar(definition.id)}
                      aria-expanded={!fechado}
                      className="app-md inline-flex items-center gap-1.5 rounded-[var(--r-controle)] px-1 py-0.5 transition-colors hover:bg-[var(--superficie-2)]"
                      style={{ color: "var(--texto)" }}
                    >
                      <Icone de={fechado ? ChevronRight : ChevronDown} tamanho="xs" style={{ color: "var(--texto-3)" }} />
                      <Pilula cor={definition.color}>{definition.name}</Pilula>
                    </button>
                    <span className="app-meta app-numero">{itens.length}</span>
                    <BotaoDeMais
                      rotulo={definition.name}
                      aberto={criandoEm === definition.id}
                      onClick={() => (onMais ? onMais(definition.id) : setCriandoEm((atual) => (atual === definition.id ? null : definition.id)))}
                      {...(motivoDoMais ? { motivo: motivoDoMais } : {})}
                    />
                    <span className="app-meta">{STATUS_CATEGORY_LABEL[definition.category]}</span>
                    <span className="flex-1" />
                    {selecionando && onToggleMany && itens.length > 0 ? (
                      <label className="app-meta flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={todos}
                          onChange={(e) => onToggleMany(itens.map((t) => t.id), e.target.checked)}
                          className="accent-[var(--acento)]"
                          style={{ width: "var(--caixa-tam)", height: "var(--caixa-tam)" }}
                        />
                        todas do grupo
                      </label>
                    ) : null}
                    <ActionMenu
                      label={`Ações do grupo ${definition.name}`}
                      items={[
                        { label: fechado ? "Expandir" : "Recolher", onSelect: () => alternar(definition.id) },
                        {
                          label: "Selecionar todas do grupo",
                          onSelect: () => onToggleMany?.(itens.map((t) => t.id), true),
                          ...(selecionando && onToggleMany ? {} : { disabledReason: "Entre em “Selecionar várias” primeiro." }),
                        },
                      ]}
                    />
                  </div>
                </td>
              </tr>
              {criandoEm === definition.id && onCreateInGroup ? (
                <tr data-faixa="true">
                  <td colSpan={colunas}>
                    <CompositorNoGrupo
                      placeholder={`Nova em ${definition.name}`}
                      onCreate={(title, taskTypeId) => onCreateInGroup(title, definition.id, taskTypeId)}
                      seletor={seletorDeTipo}
                      onCancel={() => setCriandoEm(null)}
                    />
                  </td>
                </tr>
              ) : null}
              {fechado ? null : itens.length === 0 ? (
                <tr data-faixa="true">
                  <td colSpan={colunas} className="app-meta">
                    {rotulo === "Tarefa" ? "Nenhuma Tarefa" : `Nenhum ${rotulo}`} em {definition.name}.
                  </td>
                </tr>
              ) : (
                itens.map((task) => {
                  const vencida = isOverdue(state, task, now);
                  const proxima =
                    !vencida &&
                    task.dueDate !== undefined &&
                    !isTerminalCategory(statusCategory(state, task)) &&
                    Date.parse(task.dueDate.form === "civilDay" ? `${task.dueDate.value}T23:59:59` : task.dueDate.value) - now.getTime() <
                      3 * 86_400_000;
                  const responsavel = task.assignees.find((a) => a.kind === "member");
                  const membro = responsavel ? state.members.find((m) => m.id === responsavel.id) : undefined;
                  const agente = !membro && task.assignees[0]?.kind === "agent" ? state.agents.find((a) => a.id === task.assignees[0]?.id) : undefined;
                  const tipo = state.taskTypes.find((t) => t.id === task.taskTypeId);
                  const escreve = taskWriteRefusal(state, memberId, task.id) === undefined;
                  // Uma Tarefa ainda "Salvando…" tem o id que a cópia calculou, não o do servidor: um gesto que
                  // grava sobre ela (Status) poderia agir em outro registro se os ids divergirem.
                  const salvando = naoConfirmados.has(task.id);
                  const motivoDe = (statusId: string | undefined) =>
                    salvando
                      ? MOTIVO_SALVANDO
                      : statusId === undefined
                        ? "Este Conjunto de Status não tem um Status de conclusão."
                        : !escreve
                          ? "Você não altera esta Tarefa."
                          : task.statusId === statusId
                            ? "Já está neste Status."
                            : statusOptionRefusal(state, memberId, task, statusId);
                  const podeConcluir = motivoDe(terminal?.id);
                  const motivoDeMover = salvando
                    ? MOTIVO_SALVANDO
                    : !escreve
                      ? "Você não altera esta Tarefa."
                      : effectiveLifecycleOfTask(state, task.id) !== "ativo"
                        ? "Uma Tarefa arquivada ou na lixeira é somente leitura."
                        : undefined;
                  const selecionada = selected?.has(task.id) ?? false;
                  const prioridade = PRIORITY_ICON[task.priority];
                  return (
                    <tr
                      key={task.id}
                      data-recente={task.id === recente ? "true" : undefined}
                      className={`group ${salvando ? "cursor-default" : "cursor-pointer"}`}
                      data-selecionada={selecionada ? "true" : undefined}
                      // A linha inteira abre a Tarefa; um clique que nasce num
                      // controle (caixa, ação rápida, menu) é dele.
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest(escondeControle)) return;
                        openTask(task.id);
                      }}
                    >
                      <td style={{ paddingInline: "var(--e-2)" }}>
                        {selecionando && onToggle ? (
                          <input
                            type="checkbox"
                            checked={selecionada}
                            onChange={() => onToggle(task.id)}
                            aria-label={`Selecionar ${task.title}`}
                            className="accent-[var(--acento)]"
                            style={{ width: "var(--caixa-tam)", height: "var(--caixa-tam)" }}
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="block h-5 w-0.5 rounded-full"
                            style={{ background: definition.color }}
                          />
                        )}
                      </td>
                      <td className="max-w-[28ch]" style={{ paddingBlock: "var(--e-1)" }}>
                        <span className="flex min-w-0 items-center gap-2">
                          {salvando ? (
                            // D-15: o título é só texto até o servidor devolver o id verdadeiro.
                            <span
                              aria-busy="true"
                              title="Salvando…"
                              className="app-md block min-w-0 truncate text-left"
                              style={{ color: "var(--texto-4)" }}
                            >
                              {task.title}
                              <span className="sr-only"> (Salvando…)</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openTask(task.id)}
                              className="app-md block min-w-0 truncate text-left hover:underline"
                              style={{ color: "var(--texto)" }}
                              title={task.readableId ? `${task.readableId} · ${task.title}` : task.title}
                            >
                              {task.title}
                            </button>
                          )}
                          {task.lifecycle !== "ativo" ? <StateSeal state={task.lifecycle} /> : null}
                          {isBlocked(state, task) ? <ConditionMarker tone="warning">Bloqueada</ConditionMarker> : null}
                        </span>
                      </td>
                      {conversacional ? (
                        <>
                          <CelulaDoContato taskId={task.id} />
                          <CelulaDoCanal taskId={task.id} />
                        </>
                      ) : null}
                      <td className="hidden @3xl:table-cell">
                        {membro ? (
                          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--texto)" }}>
                            <ActorAvatar kind="member" name={membro.displayName} {...(membro.photoFileId ? { photoFileId: membro.photoFileId } : {})} />
                            <TextoTruncado className="max-w-[12ch]">{membro.displayName}</TextoTruncado>
                            {task.assignees.length > 1 ? <span className="app-meta app-numero">+{task.assignees.length - 1}</span> : null}
                          </span>
                        ) : agente ? (
                          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--texto)" }}>
                            <ActorAvatar kind="agent" name={agente.name} />
                            <TextoTruncado className="max-w-[12ch]">{agente.name}</TextoTruncado>
                          </span>
                        ) : (
                          <span style={{ color: "var(--texto-4)" }}>—</span>
                        )}
                      </td>
                      <td
                        className="app-numero whitespace-nowrap"
                        style={{
                          color: vencida ? "var(--erro)" : proxima ? "var(--aviso)" : task.dueDate ? "var(--texto)" : "var(--texto-4)",
                          fontWeight: vencida ? 500 : undefined,
                        }}
                      >
                        {task.dueDate ? fmt.taskDate(task.dueDate) : "—"}
                        {vencida ? (
                          <>
                            {" "}
                            <ConditionMarker tone="danger">Vencida</ConditionMarker>
                          </>
                        ) : null}
                      </td>
                      <td className="hidden @5xl:table-cell">
                        <span className="app-sm inline-flex items-center gap-1 whitespace-nowrap" style={{ color: "var(--texto-3)" }} title={PRIORITY_LABEL[task.priority]}>
                          <Icone de={prioridade.icone} tamanho="xs" style={{ color: prioridade.cor }} />
                          {PRIORITY_LABEL[task.priority]}
                        </span>
                      </td>
                      <td className="hidden @6xl:table-cell">
                        <span className="app-sm inline-flex items-center gap-1" style={{ color: "var(--texto-3)" }}>
                          <Icone de={iconeDeTipo(tipo?.icon)} tamanho="xs" />
                          {tipo?.name ?? "—"}
                        </span>
                      </td>
                      <td>
                        {conversacional ? (
                          // A Conversa tem estado próprio (D-15-05): vai junto do Status, um embaixo do outro.
                          <span className="inline-flex flex-col items-start gap-1">
                            <Pilula cor={definition.color} className="whitespace-nowrap">
                              {definition.name}
                            </Pilula>
                            <EstadoDaConversaNaLinha taskId={task.id} />
                          </span>
                        ) : (
                          <Pilula cor={definition.color} className="whitespace-nowrap">
                            {definition.name}
                          </Pilula>
                        )}
                      </td>
                      <td style={{ paddingInline: "var(--e-1)" }}>
                        <span className="flex items-center justify-end gap-0.5">
                          {/* As ações rápidas têm o seu lugar na linha (à esquerda do "…") e só se
                              mostram no hover/foco — nunca por cima do Status. Onde a largura não
                              cabe (abaixo de @5xl), ficam só no menu. */}
                          <span className="invisible hidden items-center gap-0.5 group-focus-within:visible group-hover:visible @5xl:flex">
                            <QuickAction label="Abrir detalhes" onClick={() => openTask(task.id)} icone={ExternalLink} {...(salvando ? { disabledReason: MOTIVO_SALVANDO } : {})} />
                            <QuickAction
                              label={terminal ? `Mudar para “${terminal.name}”` : "Concluir"}
                              onClick={() => terminal && setConfirmando({ taskId: task.id, statusId: terminal.id, nome: terminal.name })}
                              icone={CheckCircle2}
                              {...(podeConcluir ? { disabledReason: podeConcluir } : {})}
                            />
                          </span>
                          {/* trabalho-41 — os Status ficam numa seção "Mudar Status", só com o nome (o motivo do
                              desligado vai na dica, não em bloco); "Mover para outra Lista…" muda de LUGAR, o
                              verbo que a ficha e o cabeçalho usam para isso. */}
                          <ActionMenu
                            label={`Mais opções de ${task.title}`}
                            menuClassName="w-72"
                            items={[
                              { label: "Abrir detalhes", onSelect: () => openTask(task.id), ...(salvando ? { disabledReason: MOTIVO_SALVANDO } : {}) },
                              {
                                label: "Abrir em página cheia",
                                onSelect: () => router.push(`/estrutura/tarefas/${task.id}`),
                                ...(salvando ? { disabledReason: MOTIVO_SALVANDO } : {}),
                              },
                              {
                                label: "Mover para outra Lista…",
                                onSelect: () => openMove(task.id),
                                ...(motivoDeMover ? { disabledReason: motivoDeMover } : {}),
                              },
                              ...definitions
                                .filter((d) => d.id !== task.statusId)
                                .sort((a, b) => a.order - b.order)
                                .map((d, i) => {
                                  const motivo = salvando ? MOTIVO_SALVANDO : escreve ? statusOptionRefusal(state, memberId, task, d.id) : "Você não altera esta Tarefa.";
                                  return {
                                    label: d.name,
                                    chave: `status-${d.id}`,
                                    onSelect: () => setConfirmando({ taskId: task.id, statusId: d.id, nome: d.name }),
                                    motivoNaDica: true,
                                    ...(i === 0 ? { secao: "Mudar Status" } : {}),
                                    ...(motivo ? { disabledReason: motivo } : {}),
                                  };
                                }),
                            ]}
                          />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          );
        })}
      </table>
      {tasks.length === 0 ? <EmptyState compact title={`${rotulo === "Tarefa" ? "Nenhuma Tarefa" : `Nenhum ${rotulo}`} passa por este filtro.`} /> : null}
      </div>
    </>
  );
}

/** O motivo dos gestos que abrem uma Tarefa cujo id o servidor ainda não confirmou (D-15). */
const MOTIVO_SALVANDO = "Salvando…";

function QuickAction({
  label,
  onClick,
  icone,
  disabledReason,
}: {
  readonly label: string;
  readonly onClick: () => void;
  readonly icone: LucideIcon;
  readonly disabledReason?: string;
}) {
  const off = disabledReason !== undefined;
  return (
    <button
      type="button"
      onClick={off ? undefined : onClick}
      aria-disabled={off}
      aria-label={label}
      title={off ? disabledReason : label}
      className="btn-icone btn-icone-nu"
      style={{
        width: "1.75rem",
        height: "1.75rem",
        ...(off ? { cursor: "not-allowed", color: "var(--texto-4)", opacity: 0.6 } : {}),
      }}
    >
      <Icone de={icone} tamanho="xs" />
    </button>
  );
}
