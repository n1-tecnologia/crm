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
 *
 * Segunda passada (G2): o cartão se chama pelo título e pelo código, com o resto
 * na descrição (U-049); o ⋯ (`menu`, quem monta é o Quadro, que sabe mudar o
 * Status e mover) fica no canto, fora do botão; os selos ficam numa linha, com
 * os alertas primeiro e "+N" para o que não cabe, e os cartões do quadro têm a
 * mesma altura (U-216). O progresso vazio diz "sem Checklist", não um travessão.
 *
 * Terceira passada · P3-5 (U-034, com o aval do dono): o cartão COMPACTO do
 * quadro (`CartaoDeQuadro.compacto`), sem prop nova para quem chama. O título em
 * até duas linhas na letra de nome de registro, o código no subtítulo (com o Tipo
 * só quando ele não é o padrão da Lista), e uma linha só de metadados com o que
 * está preenchido: o selo do prazo, colorido (vermelho vencida, âmbar vence
 * hoje, e neutro na fechada, que nunca vence), o bloqueio, a prioridade, as Tags
 * e o progresso, com o avatar do Responsável no fim. Numa conta, o valor abre
 * essa linha e a contraparte é o subtítulo. O rosto (pequeno) só aparece quando
 * o Tipo não é o padrão da Lista, e somem o destaque e o rodapé. Eram 281 por
 * 262 px, dois cartões por coluna em 1366. A Tarefa de uma Lista conversacional
 * (a Reunião, a Tarefa à mão) segue no quadro padrão, ao lado do cartão
 * conversacional, que não muda.
 */

import type { ReactNode } from "react";
import { CalendarClock, Flag, ListChecks, User as UserIcon, Users, Wallet } from "lucide-react";
import { checklistProgress, isBlocked, isOverdue, isTerminalCategory, statusCategory, subtaskProgress, tipoPadraoDaLista } from "@n1/dominio/derive";
import { listaConversacional } from "@n1/dominio/derive-conversacional";
import { diaCivilNoFuso, diaDoVencimento } from "@n1/dominio/recortes-de-tarefas";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { useResumoDaTarefa } from "@/dados/crm/tarefas-conversacionais";
import { iconeDoTipoNoQuadro } from "@/features/estrutura/icone-de-tipo";
import type { FinanceProfile } from "@/features/estrutura/financeiro/lens";
import { valorDaConta, valorInformado } from "@/features/estrutura/financeiro/lens";
import { useNomesDosClientes } from "@/features/estrutura/financeiro/use-nomes-dos-clientes";
import { PRIORITY_LABEL } from "@/features/shell/format";
import { CartaoDeQuadro, RostoDeIcone, type CampoDoCartao, type SeloDoCartao } from "@/features/shell/quadro";
import { ActorAvatar, ConditionMarker, Icone, Pilula, StateSeal, TextoTruncado } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";

/** O nome curto do cartão (U-049): o título e, quando há, o código ("Fase 4 - OpEx, N1-5104"). */
export function nomeDoCartaoDeTarefa(task: Pick<Task, "title" | "readableId">): string {
  return task.readableId ? `${task.title}, ${task.readableId}` : task.title;
}

export function CartaoDeTarefa({
  state,
  task,
  financeiro,
  onOpen,
  onDragStart,
  onDragEnd,
  recente = false,
  menu,
}: {
  readonly state: DataState;
  readonly task: Task;
  /** A lente financeira da Lista (Contas a pagar/receber): o subtítulo vira a contraparte, o destaque o valor, e o rodapé vencimento e responsável. */
  readonly financeiro?: FinanceProfile;
  readonly onOpen: () => void;
  readonly onDragStart: () => void;
  readonly onDragEnd: () => void;
  readonly recente?: boolean;
  /** O ⋯ do cartão (Mudar Status, Mover para outra Lista…), que o Quadro monta: fora do botão do cartão. */
  readonly menu?: ReactNode;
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
      ? { icone: Users, rotulo: "Responsáveis", valor: fmt.contagem(task.assignees.length, "Responsável", "Responsáveis") }
      : { icone: UserIcon, rotulo: "Responsável", valor: "Sem Responsável", vazio: true };

  // O progresso: as Subtarefas, senão o Checklist. U-064: o valor vazio abre a linha dele, com maiúscula ("Sem
  // Checklist", "Sem prazo"), como o "Sem Responsável" ao lado; "sem X" minúsculo fica para o meio da frase.
  const progresso: CampoDoCartao = subtarefas
    ? { icone: ListChecks, rotulo: "Subtarefas", valor: `${fmt.number(subtarefas.done)} de ${fmt.number(subtarefas.total)}` }
    : checklist
      ? { icone: ListChecks, rotulo: "Checklist", valor: `${fmt.number(checklist.done)} de ${fmt.number(checklist.total)}` }
      : { icone: ListChecks, rotulo: "Progresso", valor: "Sem Checklist", vazio: true };

  const prazo = task.dueDate ? fmt.taskDate(task.dueDate) : financeiro ? "Sem vencimento" : "Sem prazo";
  const tipoENome = [task.readableId, negocio ? `Reunião · ${negocio.titulo}` : tipo?.name].filter(Boolean).join(" · ");
  // A contraparte da Conta; sem ela (o perfil devolve o texto vazio), o cartão cai no
  // identificador · Tipo (achado da revisão).
  const contraparte = financeiro?.counterpart(state, task, nomesDosClientes).trim();
  const subtitulo = (financeiro && contraparte ? contraparte : tipoENome) || undefined;

  // Os alertas primeiro: é o que se lê de longe, e o que o "+N" nunca esconde quando há espaço para um.
  const selos: SeloDoCartao[] = [
    ...(vencida ? [{ chave: "vencida", texto: "Vencida", no: <ConditionMarker tone="danger">Vencida</ConditionMarker> }] : []),
    ...(bloqueada ? [{ chave: "bloqueada", texto: "Bloqueada", no: <ConditionMarker tone="warning">Bloqueada</ConditionMarker> }] : []),
    ...(task.priority !== "semPrioridade"
      ? [
          {
            chave: "prioridade",
            texto: PRIORITY_LABEL[task.priority] ?? task.priority,
            no: (
              <Pilula tom="neutro" contorno className="min-w-0">
                <Icone de={Flag} tamanho="xs" style={{ color: "var(--acento)" }} />
                {PRIORITY_LABEL[task.priority]}
              </Pilula>
            ),
          },
        ]
      : []),
    ...task.tagIds.flatMap((id) => {
      const tag = state.tags.find((t) => t.id === id);
      return tag
        ? [
            {
              chave: `tag-${id}`,
              texto: tag.name,
              no: (
                <Pilula cor={tag.color} className="min-w-0 max-w-full">
                  <TextoTruncado>{tag.name}</TextoTruncado>
                </Pilula>
              ),
            },
          ]
        : [];
    }),
  ];

  // U-034 — o cartão compacto, fora das Listas conversacionais (lá ele divide a coluna com o cartão conversacional).
  if (!listaConversacional(state, task.listId)) {
    const tipoEhOPadrao = tipo !== undefined && tipoPadraoDaLista(state, task.listId) === tipo.id;
    const fuso = state.workspace.locale.timezone;
    // "Vence hoje" é só da aberta, como em `vencemHoje` (as `abertas` dos recortes): a concluída ou cancelada, a conta
    // paga ou negada, nunca vence (Glossário), e o selo dela fica neutro, sem o âmbar e sem o "vence hoje".
    const aberta = !isTerminalCategory(statusCategory(state, task));
    const venceHoje = aberta && !vencida && task.dueDate !== undefined && diaDoVencimento(task, fuso) === diaCivilNoFuso(new Date(), fuso);
    const valor = financeiro ? valorInformado(task) : undefined;
    // O código abre o subtítulo, e o Tipo só entra quando não é o padrão da Lista (no padrão, todo cartão o repetiria).
    const codigoETipo = [task.readableId, negocio ? `Reunião · ${negocio.titulo}` : tipoEhOPadrao ? undefined : tipo?.name].filter(Boolean).join(" · ");
    const subtituloCompacto = (financeiro && contraparte ? contraparte : codigoETipo) || undefined;
    // O progresso, só quando há o que medir: o vazio ("Sem Checklist") não entra no cartão compacto.
    const medida = subtarefas
      ? `Subtarefas ${fmt.number(subtarefas.done)} de ${fmt.number(subtarefas.total)}`
      : checklist
        ? `Checklist ${fmt.number(checklist.done)} de ${fmt.number(checklist.total)}`
        : undefined;
    const selosCompactos: SeloDoCartao[] = [
      // O prazo à frente, colorido: a cor diz a urgência, e o texto diz a data (vencida também para o leitor de tela).
      ...(task.dueDate
        ? [
            {
              chave: "prazo",
              texto: vencida ? `${prazo}, vencida` : venceHoje ? `${prazo}, vence hoje` : prazo,
              no: (
                <Pilula tom={vencida ? "erro" : venceHoje ? "aviso" : "neutro"} className="min-w-0 gap-1">
                  <Icone de={CalendarClock} tamanho="xs" />
                  {prazo}
                  {vencida ? <span className="sr-only">, vencida</span> : venceHoje ? <span className="sr-only">, vence hoje</span> : null}
                </Pilula>
              ),
            },
          ]
        : []),
      ...selos.filter((s) => s.chave !== "vencida"),
      ...(medida ? [{ chave: "progresso", texto: medida, no: <Pilula tom="neutro" contorno className="min-w-0 gap-1"><Icone de={ListChecks} tamanho="xs" />{medida}</Pilula> }] : []),
    ];
    // O avatar do primeiro Responsável (o Membro, ou o Agente); com mais de um, "+N" ao lado.
    const quem = task.assignees[0];
    const nomeDeQuem = quem
      ? quem.kind === "member"
        ? state.members.find((m) => m.id === quem.id)?.displayName
        : state.agents.find((a) => a.id === quem.id)?.name
      : undefined;
    const foto = quem?.kind === "member" ? state.members.find((m) => m.id === quem.id)?.photoFileId : undefined;
    const avatar =
      quem && nomeDeQuem ? (
        <>
          <ActorAvatar kind={quem.kind === "agent" ? "agent" : "member"} name={nomeDeQuem} {...(foto ? { photoFileId: foto } : {})} />
          {task.assignees.length > 1 ? (
            <span className="app-meta app-numero">
              <span aria-hidden="true">{`+${task.assignees.length - 1}`}</span>
              <span className="sr-only">{` e mais ${fmt.contagem(task.assignees.length - 1, "Responsável", "Responsáveis")}`}</span>
            </span>
          ) : null}
        </>
      ) : undefined;
    return (
      <CartaoDeQuadro
        onOpen={onOpen}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        recente={recente}
        nome={nomeDoCartaoDeTarefa(task)}
        {...(menu ? { menu } : {})}
        idDoCartao={task.id}
        alinhado
        compacto
        {...(tipoEhOPadrao ? {} : { rosto: <RostoDeIcone pequeno icone={doTipo.icone} cor={doTipo.cor} lavado={doTipo.lavado} /> })}
        titulo={
          <TextoTruncado linhas={2} titulo={task.title}>
            {task.title}
          </TextoTruncado>
        }
        subtitulo={subtituloCompacto ? <TextoTruncado>{subtituloCompacto}</TextoTruncado> : undefined}
        selo={task.lifecycle !== "ativo" ? <StateSeal state={task.lifecycle} genero="feminino" /> : undefined}
        selos={selosCompactos}
        {...(valor !== undefined ? { valor: fmt.money({ amount: valor, currency: "BRL" }) } : {})}
        {...(avatar ? { responsavel: avatar } : {})}
      />
    );
  }

  return (
    <CartaoDeQuadro
      onOpen={onOpen}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      recente={recente}
      nome={nomeDoCartaoDeTarefa(task)}
      {...(menu ? { menu } : {})}
      // O Quadro acha o cartão pelo id da Tarefa para devolver o foco a ele depois do ⋯ (segunda passada).
      idDoCartao={task.id}
      alinhado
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
      // O subtítulo cortado (a contraparte longa, o código e o Tipo) ganha o texto inteiro na dica.
      subtitulo={subtitulo ? <TextoTruncado>{subtitulo}</TextoTruncado> : undefined}
      selo={task.lifecycle !== "ativo" ? <StateSeal state={task.lifecycle} genero="feminino" /> : undefined}
      selos={selos}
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
