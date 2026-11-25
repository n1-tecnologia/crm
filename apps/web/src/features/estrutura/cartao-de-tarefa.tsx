"use client";

/**
 * O CARTÃO DE TAREFA do quadro padrão (`features/shell/quadro.tsx`) — a Tarefa
 * que não é espelho de Negócio nem conversa com um Contato: as das Listas
 * operacionais, as das Contas (Financeiro) e, nas Listas conversacionais, a
 * Reunião ou a Tarefa à mão. Desde o fim de 2026-09-23, com a anatomia do card
 * de Negócio ("tudo que for quadro, a visualização deve ser igual à da segunda
 * imagem"): o rosto é o ícone do Tipo num círculo lavado (a call numa
 * Reunião; vermelho quando vencida, âmbar quando bloqueada); o título e o identificador; as pílulas da
 * prioridade, das Tags e dos alertas; o destaque — o PRAZO, ou numa Conta o
 * VALOR, com a contraparte no subtítulo —; e o rodapé — o responsável e o
 * progresso, ou numa Conta o vencimento e o responsável.
 */

import { CalendarClock, Flag, ListChecks, User as UserIcon, Users, Wallet } from "lucide-react";
import { checklistProgress, isBlocked, isOverdue, subtaskProgress } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { useResumoDaTarefa } from "@/dados/crm/tarefas-conversacionais";
import { iconeDoTipoNoQuadro } from "@/features/estrutura/icone-de-tipo";
import type { FinanceProfile } from "@/features/estrutura/financeiro/lens";
import { valorDaConta } from "@/features/estrutura/financeiro/lens";
import { useNomesDosClientes } from "@/features/estrutura/financeiro/use-nomes-dos-clientes";
import { PRIORITY_LABEL } from "@/features/shell/format";
import { CartaoDeQuadro, RostoDeIcone, type CampoDoCartao } from "@/features/shell/quadro";
import { ActorAvatar, ConditionMarker, Icone, Pilula, StateSeal, TextoTruncado } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";

export function CartaoDeTarefa({
  state,
  task,
  financeiro,
  onOpen,
  onDragStart,
  onDragEnd,
  recente = false,
}: {
  readonly state: DataState;
  readonly task: Task;
  /** A lente financeira da Lista (Contas a pagar/receber): o subtítulo vira a contraparte, o destaque o valor, e o rodapé vencimento e responsável. */
  readonly financeiro?: FinanceProfile;
  readonly onOpen: () => void;
  readonly onDragStart: () => void;
  readonly onDragEnd: () => void;
  readonly recente?: boolean;
}) {
  const fmt = useFormat();
  const tipo = state.taskTypes.find((t) => t.id === task.taskTypeId);
  const vencida = isOverdue(state, task, new Date());
  const bloqueada = isBlocked(state, task);
  const checklist = checklistProgress(task);
  const subtarefas = subtaskProgress(state, task.id);
  // 14-15: o Negócio da Reunião vem do resumo da api. Só a Reunião o pede (`pausado` nas demais:
  // um cartão de Tarefa comum não faz chamada), e sem resumo ainda o subtítulo fica sem ele.
  const negocio = useResumoDaTarefa(task.id, { pausado: tipo?.name !== "Reunião" })?.negocio;
  const doTipo = iconeDoTipoNoQuadro(tipo);
  // 15-19: o nome do cliente da conta vem de `POST /crm/nomes`. Uma chamada por cartão financeiro visível
  // (aceito para o volume atual); os demais cartões passam lista vazia e não chamam a api.
  const nomesDosClientes = useNomesDosClientes(state, financeiro ? [task] : []);

  const membros = task.assignees.filter((a) => a.kind === "member");
  const primeiro = membros[0] ? state.members.find((m) => m.id === membros[0]!.id) : undefined;
  const responsavel: CampoDoCartao = primeiro
    ? {
        icone: membros.length > 1 ? Users : UserIcon,
        rotulo: membros.length > 1 ? "Responsáveis" : "Responsável",
        avatar: <ActorAvatar kind="member" name={primeiro.displayName} {...(primeiro.photoFileId ? { photoFileId: primeiro.photoFileId } : {})} />,
        // trabalho-43 — o nome cortado ganha o title com ele inteiro.
        valor: <TextoTruncado>{membros.length > 1 ? `${primeiro.displayName} +${membros.length - 1}` : primeiro.displayName}</TextoTruncado>,
      }
    : task.assignees.length > 0
      ? { icone: Users, rotulo: "Responsáveis", valor: task.assignees.length === 1 ? "1 responsável" : `${task.assignees.length} responsáveis` }
      : { icone: UserIcon, rotulo: "Responsável", valor: "Sem Responsável", vazio: true };

  // O progresso: as Subtarefas, senão o Checklist.
  const progresso: CampoDoCartao = subtarefas
    ? { icone: ListChecks, rotulo: "Subtarefas", valor: `${subtarefas.done} de ${subtarefas.total}` }
    : checklist
      ? { icone: ListChecks, rotulo: "Checklist", valor: `${checklist.done} de ${checklist.total}` }
      : { icone: ListChecks, rotulo: "Progresso", valor: "—", vazio: true };

  const prazo = task.dueDate ? fmt.taskDate(task.dueDate) : financeiro ? "sem vencimento" : "sem prazo";
  const tipoENome = [task.readableId, negocio ? `Reunião · ${negocio.titulo}` : tipo?.name].filter(Boolean).join(" · ");
  // A contraparte da Conta; o "—" do perfil (sem cliente) é marcador de TABELA,
  // não subtítulo — aí o cartão cai no identificador · Tipo (achado da revisão).
  const contraparte = financeiro?.counterpart(state, task, nomesDosClientes).trim();
  const subtitulo = (financeiro && contraparte && contraparte !== "—" ? contraparte : tipoENome) || undefined;
  const temPilulas = task.priority !== "semPrioridade" || task.tagIds.length > 0 || vencida || bloqueada;

  return (
    <CartaoDeQuadro
      onOpen={onOpen}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      recente={recente}
      rosto={
        <RostoDeIcone
          icone={doTipo.icone}
          cor={vencida ? "var(--erro)" : bloqueada ? "var(--aviso)" : doTipo.cor}
          lavado={vencida ? "var(--erro-lavado)" : bloqueada ? "var(--aviso-lavado)" : doTipo.lavado}
        />
      }
      // escritor-A-20 / trabalho-43 — o título quebra em até duas linhas e, cortado, ganha o title com o nome
      // inteiro: em uma linha só, todos os cartões viravam "[TESTE UI] Tar…", iguais entre si.
      titulo={
        <TextoTruncado linhas={2} titulo={task.title}>
          {task.title}
        </TextoTruncado>
      }
      subtitulo={subtitulo}
      selo={task.lifecycle !== "ativo" ? <StateSeal state={task.lifecycle} /> : undefined}
      pilulas={
        temPilulas ? (
          <>
            {task.priority !== "semPrioridade" ? (
              <Pilula tom="neutro" contorno>
                <Icone de={Flag} tamanho="xs" style={{ color: "var(--acento)" }} />
                {PRIORITY_LABEL[task.priority]}
              </Pilula>
            ) : null}
            {task.tagIds.map((id) => {
              const tag = state.tags.find((t) => t.id === id);
              return tag ? (
                <Pilula key={id} cor={tag.color}>
                  {tag.name}
                </Pilula>
              ) : null;
            })}
            {vencida ? <ConditionMarker tone="danger">Vencida</ConditionMarker> : null}
            {bloqueada ? <ConditionMarker tone="warning">Bloqueada</ConditionMarker> : null}
          </>
        ) : undefined
      }
      destaque={
        financeiro
          ? { icone: Wallet, rotulo: "Valor", valor: fmt.money({ amount: valorDaConta(task), currency: "BRL" }), cor: doTipo.cor }
          : {
              icone: CalendarClock,
              rotulo: "Prazo",
              valor: prazo,
              vazio: !task.dueDate,
              ...(vencida ? { cor: "var(--erro)", complemento: "vencida" } : {}),
            }
      }
      rodape={
        financeiro
          ? [{ icone: CalendarClock, rotulo: "Vencimento", valor: prazo, vazio: !task.dueDate }, responsavel]
          : [responsavel, progresso]
      }
    />
  );
}
