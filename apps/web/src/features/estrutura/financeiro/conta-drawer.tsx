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
import { useGarantirTarefa } from "@/dados/tarefas/fatias";
import { EsqueletoDeTela } from "@/design/esqueletos";
import { changeTaskStatus, statusOptionRefusal } from "@n1/dominio/operations";
import { effectiveLifecycleOfTask, memberSeesTask, taskWriteRefusal } from "@n1/dominio/derive";
import { clienteDe, CP } from "@n1/dominio/operations/financeiro";
import type { EmpresaDetalhada } from "@n1/dominio/crm/empresas";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { useEmpresa } from "@/dados/crm/empresas";
import { useFormat } from "@/features/shell/use-format";
import { BotaoLink, Button, ConfirmDialog, Dica, limparMotivoDoDominio, SidePanel } from "@/features/shell/ui";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { fraseDeNaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { MOTIVO_DA_CONTA_NA_LIXEIRA } from "./motivos-da-conta";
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
  // Ajuste pedido pelo dono: o item numa linha só ("Rótulo valor · detalhe"), sem o rótulo em cima nem o valor grande.
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
      <dt className="app-meta">{rotulo}</dt>
      <dd
        className={destaque && !vazio ? "app-base app-numero font-[var(--peso-forte)]" : "app-base [overflow-wrap:anywhere]"}
        style={{ color: vazio ? "var(--texto-4)" : "var(--texto)" }}
      >
        {vazio ? "não informado" : valor}
      </dd>
      {detalhe ? (
        // O "·" é do CSS (::before): fica fora do texto do detalhe, que o leitor de tela e os testes leem inteiro.
        <dd
          className="app-meta app-numero [overflow-wrap:anywhere] before:mr-1.5 before:content-['·']"
          style={detalheEmAviso ? { color: "var(--aviso)" } : undefined}
        >
          {detalhe}
        </dd>
      ) : null}
    </div>
  );
}

/** "CNPJ" para 14 dígitos, "CPF" para 11; o resto é só "Documento". */
function tipoDoDocumento(valor: string): string {
  const digitos = valor.replace(/\D/g, "").length;
  return digitos === 14 ? "CNPJ" : digitos === 11 ? "CPF" : "Documento";
}

/** O CNPJ só com dígitos ganha a máscara de leitura (12.345.678/0001-90); escrito de outro jeito, fica como foi gravado. */
function documentoParaLer(valor: string): string {
  const v = valor.trim();
  return /^\d{14}$/.test(v) ? v.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : v;
}

/**
 * O documento fiscal do cliente de uma conta a receber (pedido do dono, para casar com o "Quem recebe" de Contas a
 * pagar). O cliente é uma Empresa ou um Contato do CRM (o vínculo da conta); só a Empresa tem documento fiscal entre
 * os identificadores (o Contato tem telefone, e-mail, WhatsApp e Instagram). A leitura é a ficha que já existe
 * (`GET /empresas/:id`, a mesma da ficha da Empresa, com cache do SWR): nada muda na api. Sem documento, sem leitura
 * ou sem permissão, nada aparece e o Resumo fica só com o nome, como antes.
 */
export function documentoDoCliente(detalhe: EmpresaDetalhada | undefined): string | undefined {
  const documentos = (detalhe?.identificadores ?? []).filter((i) => i.tipo === "documento_fiscal" && i.valor.trim() !== "");
  const escolhido = documentos.find((i) => i.principal) ?? documentos[0];
  return escolhido ? `${tipoDoDocumento(escolhido.valor)} ${documentoParaLer(escolhido.valor)}` : undefined;
}

/**
 * O RESUMO DA CONTA: Valor, Vencimento, a outra ponta (quem recebe, com o
 * documento embaixo, ou o cliente, com o CNPJ quando ele é uma Empresa que o tem), a forma com o dado dela e a Empresa. Quando a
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
  // O cliente da conta a receber, quando é uma Empresa: a ficha dela traz o documento fiscal (CNPJ).
  const cliente = profile.kind === "receber" ? clienteDe(state, task) : undefined;
  const { data: empresaDoCliente } = useEmpresa(cliente?.tipo === "company" ? cliente.id : undefined);
  const contraparte = (() => {
    if (profile.kind === "receber") {
      const nome = profile.counterpart(state, task, nomes);
      const documento = cliente?.tipo === "company" ? documentoDoCliente(empresaDoCliente) : undefined;
      return { valor: nome, ...(nome && documento ? { detalhe: documento } : {}) };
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
      className="shrink-0 px-6 py-2"
      style={{ borderBottom: "1px solid var(--linha)", background: "var(--superficie-1)" }}
    >
      {/* Uma faixa de uma linha: os itens seguem lado a lado e só descem quando não cabem. */}
      <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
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
 * O RESUMO DA CONTA para a página cheia (Terceira passada · P3-5, U-167 e U-169): o mesmo `ResumoDaConta` do popup,
 * sobre a conta que a página abre. A página o entrega à `TarefaCompleta` por prop (`resumoDaConta`), como faz com a
 * `AcaoPrincipalDaConta`: este arquivo importa a ficha, e a ficha não pode importá-lo de volta. Fora de uma Lista do
 * Financeiro, nada.
 */
export function ResumoDaContaDaTarefa({ task }: { readonly task: Task }) {
  const state = useData((data) => data);
  const profile = financeProfileOf(task.listId);
  if (!profile) return null;
  return <ResumoDaConta state={state} profile={profile} task={task} />;
}

/**
 * O motivo da conta na lixeira mora em `motivos-da-conta.ts` desde a terceira passada (U-177): a ficha o lê de lá, sem
 * importar este arquivo. A reexportação fica para quem já o importava daqui.
 */
export { MOTIVO_DA_CONTA_NA_LIXEIRA };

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

  /*
    Terceira passada · P3-5 (U-177) — ARQUIVADA, a conta não tem ação: só a frase do motivo, à vista e lida (sem o
    `aria-hidden`, que só existe ao lado do botão, porque ele já a leva na descrição). O "Marcar como paga" desligado
    continuava sendo o botão principal do rodapé, e nenhum Status a tira dali (o domínio não desarquiva uma Tarefa). Na
    lixeira o botão fica, desligado, porque há volta (Restaurar).
  */
  if (estado === "arquivado") {
    return (
      <span data-motivo-da-acao="" className="app-meta min-w-0 text-right [overflow-wrap:anywhere]">
        {MOTIVO_DA_CONTA_ARQUIVADA}
      </span>
    );
  }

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

  // D-18-08 (18-15): a Conta aberta por link pode não estar no navegador; ela é garantida (`GET /tarefas/:id`) antes de a
  // gaveta decidir qualquer coisa. O hook fica antes do retorno antecipado.
  const garantida = useGarantirTarefa(taskId ?? undefined);
  const task = taskId
    ? state.tasks.find(
        (t) => t.id === taskId && memberSeesTask(state, memberId, t.id),
      )
    : undefined;
  if (!task) {
    // Enquanto a Conta não chega, o esqueleto: "não encontrada" só depois da resposta do servidor (H1).
    if (taskId !== null && garantida.situacao === "carregando") {
      return (
        <SidePanel title="Conta" open onClose={onClose} semRespiro>
          <div aria-busy="true" className="min-h-[24rem]">
            <EsqueletoDeTela forma="registro" />
          </div>
        </SidePanel>
      );
    }
    // A leitura falhou (rede, 5xx): não é "não encontrada", e a pessoa precisa saber que é para tentar de novo.
    if (garantida.situacao === "erro") {
      return (
        <ConfirmDialog
          open={taskId !== null}
          modo="informativo"
          semConfirmar
          cancelLabel="Fechar"
          title="Não foi possível abrir a Conta"
          description="Confira a conexão e tente de novo."
          onConfirm={onClose}
          onCancel={onClose}
        />
      );
    }
    /*
      Terceira passada · P3-5 (U-019) — a conta que quem olha não vê (ou que não existe) abre a confirmação compacta,
      que só informa: a largura de uma confirmação, sem "Ampliar", e o foco no "Fechar" do rodapé. Era o popup inteiro
      (1093 por 707) para uma linha, com o foco no "Tela cheia". O título diz o que faltou; a frase é a da Tarefa (a conta
      é uma Tarefa, que o domínio elimina de vez pela lixeira) e não distingue "não existe" de "sem acesso" (B38).
    */
    return (
      <ConfirmDialog
        open={taskId !== null}
        modo="informativo"
        semConfirmar
        cancelLabel="Fechar"
        title="Conta não encontrada"
        description={fraseDeNaoEncontrado("Tarefa")}
        onConfirm={onClose}
        onCancel={onClose}
      />
    );
  }
  const profile = financeProfileOf(task.listId) ?? PAGAR_PROFILE;

  return (
    <SidePanel
      title="Conta"
      // O topo diz "Conta"; o leitor de tela ouve QUAL, com o vencimento (os títulos se repetem todo mês, U-185), o
      // mesmo nome das ações da linha. O popup da Tarefa faz igual (`SidePanel.nomeAcessivel`, WP4). A conta que
      // quem olha não vê abre a confirmação compacta "Conta não encontrada" (acima, U-019).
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
