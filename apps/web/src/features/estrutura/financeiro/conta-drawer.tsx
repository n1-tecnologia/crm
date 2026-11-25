"use client";

/**
 * O POPUP DA CONTA: a Conta inteira sem sair da Lista. É a mesma Tarefa
 * completa da página — a ficha editável no centro, os Comentários e a
 * Atividade à direita — sob o título do popup. Nada de "modo leitura" com um
 * botão de editar: o que a página faz, o popup faz.
 *
 * Acima da ficha, o RESUMO DA CONTA (U-167): quanto, quando, a quem e como
 * pagar, à vista na primeira tela. Na ficha esses dados são Campos entre
 * dezenas de outros, a 1.300 px do topo; aqui é uma faixa só, de leitura (a
 * edição continua nos Campos, logo abaixo).
 *
 * O que é só do Financeiro fica no rodapé: a ação rápida que se aplica a esta
 * conta (Autorizar pagamento / Marcar como paga; Iniciar cobrança / Marcar
 * como recebida), com confirmação, e o atalho para a página da conta.
 */

import { useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { changeTaskStatus, statusOptionRefusal } from "@n1/dominio/operations";
import { effectiveLifecycleOfTask, memberSeesTask, taskWriteRefusal } from "@n1/dominio/derive";
import { CP } from "@n1/dominio/operations/financeiro";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { useFormat } from "@/features/shell/use-format";
import { BotaoLink, Button, ConfirmDialog, Dica, EmptyState, limparMotivoDoDominio, SidePanel } from "@/features/shell/ui";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import {
  financeProfileOf,
  fornecedorDaConta,
  MOTIVO_DA_CONTA_ARQUIVADA,
  pagamentoDaConta,
  PAGAR_PROFILE,
  textoDoCampo,
  valorDaConta,
  valorInformado,
  vencimentoDivergente,
  type FinanceProfile,
} from "./lens";
import { nomeDaContaNaLinha } from "./contas-view";
import { useNomesDosClientes } from "./use-nomes-dos-clientes";

type Report = (
  result: { ok: boolean; error?: string },
  message: string,
) => void;

/** Um par rótulo e valor do resumo; o valor vazio sai apagado ("não informado"), nunca some. */
function ItemDoResumo({
  rotulo,
  valor,
  detalhe,
  detalheEmAviso = false,
  destaque = false,
}: {
  readonly rotulo: string;
  readonly valor: string;
  readonly detalhe?: string;
  /** O detalhe é o que falta (a Chave Pix da forma escolhida, vazia): sai na cor de aviso. */
  readonly detalheEmAviso?: boolean;
  readonly destaque?: boolean;
}) {
  const vazio = valor === "";
  return (
    <div className="min-w-0">
      <dt className="app-meta">{rotulo}</dt>
      <dd
        className={destaque && !vazio ? "ed-subtitulo app-numero" : "app-base [overflow-wrap:anywhere]"}
        style={{ color: vazio ? "var(--texto-4)" : "var(--texto)" }}
      >
        {vazio ? "não informado" : valor}
      </dd>
      {detalhe ? (
        <dd className="app-meta app-numero [overflow-wrap:anywhere]" style={detalheEmAviso ? { color: "var(--aviso)" } : undefined}>
          {detalhe}
        </dd>
      ) : null}
    </div>
  );
}

/**
 * O RESUMO DA CONTA: Valor, Vencimento, a outra ponta (quem recebe, com o
 * documento embaixo, ou o cliente), a forma com o dado dela e a Empresa. Quando a
 * conta importada traz um Campo "Data Vencimento" com outro dia, a faixa diz
 * qual vale (U-169): o vencimento da conta é o da Lista.
 *
 * Em Contas a pagar o item se chama "Quem recebe", não "Fornecedor": logo abaixo,
 * na ficha, o Campo chamado "Fornecedor" guarda o TIPO do documento (CNPJ, CPF),
 * e o mesmo popup não pode usar a mesma palavra para duas coisas (U-168). Trocar
 * o nome do Campo para "Tipo de documento" é do dado (as Listas do Financeiro),
 * fora da tela.
 */
export function ResumoDaConta({
  state,
  profile,
  task,
}: {
  readonly state: DataState;
  readonly profile: FinanceProfile;
  readonly task: Task;
}) {
  const fmt = useFormat();
  /*
   * O nome do cliente vem de `POST /crm/nomes`. A chave do SWR é o CONJUNTO de
   * alvos, então o popup pede o mesmo conjunto que a página da Lista (as contas
   * dela inteira, com Subtarefas e lixeira) e lê o nome do cache dela, sem outra
   * chamada nem "Cliente" até a resposta chegar.
   */
  const nomes = useNomesDosClientes(state, profile.kind === "receber" ? state.tasks.filter((t) => t.listId === profile.listId) : []);
  const pagamento = pagamentoDaConta(profile, task);
  const divergente = vencimentoDivergente(state, task);
  const empresa = textoDoCampo(task, CP.fields.empresa);
  const valor = valorInformado(task);
  const contraparte = (() => {
    if (profile.kind === "receber") {
      return { valor: profile.counterpart(state, task, nomes) };
    }
    const { nome, documento, tipoDoDocumento } = fornecedorDaConta(state, task);
    return {
      valor: nome || documento,
      ...(nome && documento ? { detalhe: `${tipoDoDocumento ?? "Documento"} ${documento}` } : {}),
    };
  })();
  return (
    <section
      aria-label="Resumo da conta"
      className="shrink-0 px-6 py-3"
      style={{ borderBottom: "1px solid var(--linha)", background: "var(--superficie-1)" }}
    >
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-3 xl:grid-cols-5">
        {/* Sem o Campo Valor preenchido, "não informado": a conta recém-criada não vale R$ 0,00. */}
        <ItemDoResumo rotulo="Valor" valor={valor === undefined ? "" : fmt.money({ amount: valor, currency: "BRL" })} destaque />
        <ItemDoResumo rotulo="Vencimento" valor={task.dueDate ? fmt.taskDate(task.dueDate) : ""} />
        <ItemDoResumo
          rotulo={profile.kind === "pagar" ? "Quem recebe" : profile.labels.contraparte}
          valor={contraparte.valor}
          {...(contraparte.detalhe ? { detalhe: contraparte.detalhe } : {})}
        />
        <ItemDoResumo
          rotulo={profile.kind === "pagar" ? "Forma de pagamento" : "Forma de recebimento"}
          valor={pagamento.forma}
          {...(pagamento.dado
            ? pagamento.dado.valor === ""
              ? { detalhe: `${pagamento.dado.rotulo}: ${pagamento.dado.ausente ?? "não informado"}`, detalheEmAviso: true }
              : { detalhe: `${pagamento.dado.rotulo}: ${pagamento.dado.valor}` }
            : {})}
        />
        <ItemDoResumo rotulo="Empresa" valor={empresa} />
      </dl>
      {divergente ? (
        <p role="note" className="app-sm mt-2 rounded-[var(--r-controle)] px-2 py-1" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
          {task.dueDate
            ? `O Campo “${divergente.campo}” diz ${fmt.taskDate({ form: "civilDay", value: divergente.dia })}, mas o vencimento desta conta é ${fmt.taskDate(task.dueDate)}: é este que a Lista usa nos grupos e nos avisos.`
            : `O Campo “${divergente.campo}” diz ${fmt.taskDate({ form: "civilDay", value: divergente.dia })}, mas esta conta não tem vencimento: a Lista usa só o vencimento da conta nos grupos e nos avisos.`}
        </p>
      ) : null}
    </section>
  );
}

/**
 * A conta na lixeira não muda de Status, e o motivo diz a lixeira, não o arquivamento: a faixa da ficha logo acima diz
 * "Esta Tarefa está na lixeira…", e as duas frases não podem se contradizer. Diferente da arquivada, há volta
 * (Restaurar), e o motivo a aponta.
 */
export const MOTIVO_DA_CONTA_NA_LIXEIRA = "Esta conta está na lixeira e é somente leitura: restaure-a para mudar o Status.";

/**
 * A AÇÃO PRINCIPAL DA CONTA (U-205): a primeira ação rápida que se aplica a esta conta (Autorizar pagamento, Iniciar
 * cobrança) ou, senão, a de fechamento (Marcar como paga, Marcar como recebida), com a confirmação. Mora no rodapé do
 * popup e, na página cheia, na faixa da conta abaixo do cabeçalho: a página a entrega à `TarefaCompleta` por prop
 * (`acaoDaConta`), porque este arquivo importa a ficha e a ficha não pode importá-lo de volta. Desligada, o motivo
 * fica à vista ao lado do botão (e no `aria-describedby` dele, pelo `Button`); numa conta arquivada, o motivo é o
 * arquivamento, não um Campo que falta (U-177), e na lixeira, a lixeira. O estado é o EFETIVO, o mesmo que o domínio
 * confere ao mudar o Status: a conta de uma Lista arquivada também não muda, e o motivo vem antes do clique.
 */
export function AcaoPrincipalDaConta({ task, report }: { readonly task: Task; readonly report: Report }) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const [confirmando, setConfirmando] = useState<{ readonly statusId: string; readonly label: string } | null>(null);
  const profile = financeProfileOf(task.listId) ?? PAGAR_PROFILE;
  const escritaRecusada = taskWriteRefusal(state, memberId, task.id);
  const [acao1, acao2] = profile.quickActions;
  const escolhida = acao1.notApplicable(task) === undefined ? acao1 : acao2;
  const estado = effectiveLifecycleOfTask(state, task.id);
  // As recusas de `taskWriteRefusal` e `statusOptionRefusal` vêm prontas do domínio: saem sem o código da regra (U-064).
  const motivo =
    estado === "naLixeira"
      ? MOTIVO_DA_CONTA_NA_LIXEIRA
      : estado === "arquivado"
        ? MOTIVO_DA_CONTA_ARQUIVADA
        : limparMotivoDoDominio(escritaRecusada ?? escolhida.notApplicable(task) ?? statusOptionRefusal(state, memberId, task, escolhida.statusId));

  return (
    <>
      {motivo ? (
        // À vista para quem lê a tela; o leitor de tela já a ouve na descrição do botão (sem repetir).
        <span aria-hidden="true" data-motivo-da-acao="" className="app-meta min-w-0 text-right [overflow-wrap:anywhere]">
          {motivo}
        </span>
      ) : null}
      <Button
        size="sm"
        variant="primary"
        onClick={() => setConfirmando({ statusId: escolhida.statusId, label: escolhida.label })}
        disabled={motivo !== undefined}
        disabledReason={motivo ?? ""}
      >
        {escolhida.label}
      </Button>
      <ConfirmDialog
        open={confirmando !== null}
        title={`${confirmando?.label ?? ""}: “${task.title}”?`}
        description={`${fmt.money({ amount: valorDaConta(task), currency: "BRL" })} · ${task.dueDate ? `vence ${fmt.taskDate(task.dueDate)}` : "sem vencimento"}. Passa pelas regras da Lista e fica na Atividade.`}
        confirmLabel={confirmando?.label ?? "Confirmar"}
        onConfirm={() => {
          if (confirmando)
            report(
              run((data, me) => changeTaskStatus(data, me, task.id, confirmando.statusId)),
              `“${task.title}”: ${confirmando.label.toLocaleLowerCase("pt-BR")}.`,
            );
          setConfirmando(null);
        }}
        onCancel={() => setConfirmando(null)}
      />
    </>
  );
}

export function ContaDrawer({
  taskId,
  onClose,
  report,
}: {
  readonly taskId: string | null;
  readonly onClose: () => void;
  readonly report: Report;
}) {
  const state = useData((data) => data);
  const fmt = useFormat();
  const { memberId } = useSession();

  const task = taskId
    ? state.tasks.find(
        (t) => t.id === taskId && memberSeesTask(state, memberId, t.id),
      )
    : undefined;
  if (!task) {
    return (
      <SidePanel title="Conta" open={taskId !== null} onClose={onClose}>
        <EmptyState compact title="Conta não encontrada, ou você não tem permissão para vê-la." />
      </SidePanel>
    );
  }
  const profile = financeProfileOf(task.listId) ?? PAGAR_PROFILE;

  return (
    <SidePanel
      title="Conta"
      // O topo diz "Conta"; o leitor de tela ouve QUAL, com o vencimento (os títulos se repetem todo mês, U-185), o
      // mesmo nome das ações da linha. O popup da Tarefa faz igual (`SidePanel.nomeAcessivel`, WP4). A conta que
      // quem olha não vê fica só "Conta", com o "não encontrada" (acima).
      nomeAcessivel={nomeDaContaNaLinha(task, task.dueDate ? fmt.taskDate(task.dueDate) : undefined)}
      open
      onClose={onClose}
      semRespiro
      footer={
        <span className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {/* "Ampliar" (o ícone do topo) só amplia o popup; isto sai dele para a página da conta (U-217). O
              nome é o mesmo do popup da Tarefa e do ⋯ da linha: um destino, um nome. */}
          <Dica texto="Sai do popup e abre a conta numa página própria">
            <BotaoLink href={`/estrutura/tarefas/${task.id}`} size="sm">
              Abrir em página cheia
            </BotaoLink>
          </Dica>
          {/* U-205 — a mesma peça da faixa da conta na página cheia. */}
          <AcaoPrincipalDaConta task={task} report={report} />
        </span>
      }
    >
      <ResumoDaConta state={state} profile={profile} task={task} />
      <TarefaCompleta taskId={task.id} modo="popup" />
    </SidePanel>
  );
}
