"use client";

/**
 * PARD-01 — o Calendário da Lista como grade de mês: sete colunas, as semanas
 * do mês, cada Tarefa no dia em que vence (no fuso do Espaço de Trabalho).
 * Navega por mês, volta a hoje, e arrastar uma Tarefa para outro dia muda o
 * vencimento dela por `updateTask` — as regras da Tarefa continuam valendo, e
 * a recusa aparece como em qualquer outra gravação. As Tarefas sem vencimento
 * ficam numa faixa abaixo da grade: arrastar uma delas para um dia dá a data;
 * arrastar uma datada para a faixa tira.
 *
 * Segunda passada (G2, U-166): um dia mostra no máximo `POR_DIA` Tarefas e um
 * "+N" que abre a lista do dia inteiro (um menu na camada do topo, que sai do
 * corte da célula); a faixa "Sem vencimento" desenha uma página e "Mostrar mais".
 * Contas a pagar tem 3.034 contas: sem isso, o dia de um vencimento comum e a
 * faixa sem data montavam centenas de botões. Numa Lista financeira as palavras
 * são da conta, e arrastar uma conta pergunta antes, porque muda o vencimento.
 *
 * Terceira passada · P3-5 (U-010): numa Lista financeira o VALOR da conta está à
 * vista, no chip, numa segunda linha, sob o nome; no `title` e no detalhe de cada
 * item do "+N", com a hora antes quando há. É o dado que se procura no Calendário
 * de contas. Na mesma linha do nome, o valor fixo deixava o nome com 25 px em
 * 1366 ("Di…") e, num dia estreito, passava da célula e escrevia por cima do dia
 * vizinho: na linha de baixo, o nome fica com a largura do dia e os dois cortam
 * dentro dela. Sem valor informado, nada se escreve (nunca um R$ 0,00).
 */

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useData, useRun } from "@/dados/store";
import { isOverdue, isTerminalCategory, statusCategory, statusDefinition } from "@n1/dominio/derive";
import { updateTask } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task, TaskDate } from "@n1/dominio/types";
import { useFormat } from "@/features/shell/use-format";
import { useRecente } from "@/features/shell/recente";
import { ActionMenu, Button, ConfirmDialog, EmptyState, Icone } from "@/features/shell/ui";
import { valorInformado, type FinanceProfile } from "@/features/estrutura/financeiro/lens";
import { dataNoDia, diaDaTarefa, gradeDoMes, hojeNoFuso, mesDe, mesVizinho, type Dia } from "./calendario";

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

const DIAS_DA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** Quantas Tarefas um dia mostra; o resto vai ao "+N", que abre a lista do dia. */
export const POR_DIA = 3;
/** Quantas Tarefas sem vencimento a faixa desenha por vez. */
export const PAGINA_SEM_VENCIMENTO = 30;

/** "novembro de 2026" → "Novembro de 2026": só a primeira letra do título do mês. */
function maiusculaInicial(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

/** A mudança de vencimento de uma conta que espera a confirmação (o arraste numa Lista financeira). */
type MudancaPendente = { readonly task: Task; readonly nova: TaskDate | null };

export function CalendarioMensal({
  state,
  tasks,
  openTask,
  editavel,
  report,
  financeiro,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly openTask: (taskId: string) => void;
  /** Falso quando a Lista não está efetivamente ativa: nada se arrasta. */
  readonly editavel: boolean;
  readonly report: Report;
  /** A lente da Lista do Financeiro: as palavras da conta, e o arraste pergunta antes de mudar o vencimento. */
  readonly financeiro?: FinanceProfile;
}) {
  const run = useRun();
  const fmt = useFormat();
  const recente = useRecente();
  const timezone = useData((data) => data.workspace.locale.timezone);
  const hoje = hojeNoFuso(timezone);
  const [mes, setMes] = useState(() => mesDe(hoje));
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [sobre, setSobre] = useState<Dia | "sem-data" | null>(null);
  const [limiteSemData, setLimiteSemData] = useState(PAGINA_SEM_VENCIMENTO);
  const [pendente, setPendente] = useState<MudancaPendente | null>(null);
  /** As Tarefas sem vencimento à vista, por id: o "Mostrar mais" leva o foco à primeira que chegou. */
  const chipsSemData = useRef(new Map<string, HTMLButtonElement>());
  const [focar, setFocar] = useState<{ readonly id: string } | null>(null);
  useEffect(() => {
    if (focar) chipsSemData.current.get(focar.id)?.focus();
  }, [focar]);

  const um = financeiro ? "conta" : "Tarefa";
  const varias = financeiro ? "contas" : "Tarefas";
  const contagem = (n: number) => (n === 0 ? `nenhuma ${um}` : n === 1 ? `1 ${um}` : `${fmt.number(n)} ${varias}`);

  const porDia = new Map<Dia, Task[]>();
  const semData: Task[] = [];
  for (const task of tasks) {
    const dia = diaDaTarefa(task, timezone);
    if (dia === undefined) semData.push(task);
    else porDia.set(dia, [...(porDia.get(dia) ?? []), task]);
  }

  /** U-010 — o valor da conta, à brasileira; fora de uma Lista financeira, ou sem o Valor informado, nada. */
  const valorDaConta = (task: Task): string | undefined => {
    if (!financeiro) return undefined;
    const valor = valorInformado(task);
    return valor === undefined ? undefined : fmt.money({ amount: valor, currency: "BRL" });
  };
  /** A hora do vencimento com hora ("14:30"), como o chip a escreve antes do nome. */
  const horaDe = (task: Task): string | undefined => (task.dueDate?.form === "instant" ? fmt.taskDate(task.dueDate).slice(-5) : undefined);

  const gravar = (task: Task, nova: TaskDate | null) => {
    report(
      run((data, me) => updateTask(data, me, task.id, { dueDate: nova })),
      nova ? `“${task.title}” agora vence em ${fmt.taskDate(nova)}.` : `“${task.title}” ficou sem vencimento.`,
    );
  };

  const soltar = (destino: Dia | "sem-data") => {
    setSobre(null);
    if (!arrastando || !editavel) return;
    const task = tasks.find((t) => t.id === arrastando);
    setArrastando(null);
    if (!task) return;
    let nova: TaskDate | null;
    if (destino === "sem-data") {
      if (!task.dueDate) return;
      nova = null;
    } else {
      if (diaDaTarefa(task, timezone) === destino) return;
      nova = dataNoDia(task.dueDate, destino, timezone);
    }
    // O vencimento de uma conta é o que o Financeiro paga e cobra: arrastar pergunta antes (U-023).
    if (financeiro) setPendente({ task, nova });
    else gravar(task, nova);
  };

  const [ano, m] = mes.split("-").map(Number) as [number, number];
  // trabalho-46 — só a primeira letra maiúscula ("Novembro de 2026"): o `capitalize` do CSS escrevia "Novembro De 2026".
  const tituloDoMes = maiusculaInicial(new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(ano, m - 1, 1))));
  const noMes = [...porDia.entries()].filter(([dia]) => mesDe(dia) === mes).reduce((n, [, grupo]) => n + grupo.length, 0);

  /** `semData`: o chip da faixa sem vencimento, guardado para o foco do "Mostrar mais". */
  const chip = (task: Task, semData = false) => {
    const definition = statusDefinition(state, task.listId, task.statusId);
    const atrasada = isOverdue(state, task, new Date());
    const valor = valorDaConta(task);
    const nome = valor ? `${task.title} · ${valor}` : task.title;
    const hora = horaDe(task);
    return (
      // trabalho-45 — `min-w-0` na linha e na coluna de uma faixa só: o título corta dentro do dia,
      // com o nome inteiro no title, em vez de atravessar a célula e escrever por cima do dia vizinho.
      <li key={task.id} className="min-w-0">
        <button
          ref={(no) => {
            if (!semData) return;
            if (no) chipsSemData.current.set(task.id, no);
            else chipsSemData.current.delete(task.id);
          }}
          type="button"
          draggable={editavel}
          onDragStart={() => setArrastando(task.id)}
          onDragEnd={() => {
            setArrastando(null);
            setSobre(null);
          }}
          onClick={() => openTask(task.id)}
          title={editavel ? `${nome}. Arraste para outro dia.` : nome}
          data-recente={task.id === recente ? "true" : undefined}
          // U-010 — `flex-wrap`: numa conta, o valor desce para a segunda linha do chip. O vão é só entre colunas
          // (`gap-x-1.5`): o valor fica colado sob o nome.
          className="flex w-full min-w-0 flex-wrap items-center gap-x-1.5 rounded-[var(--r-caixa)] px-1.5 py-1 text-left hover:bg-[var(--superficie-2)]"
          style={{ cursor: editavel ? "grab" : "pointer", opacity: arrastando === task.id ? 0.5 : 1 }}
        >
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: definition?.color ?? "var(--texto-4)" }} />
          <span className="app-sm min-w-0 flex-1 truncate" style={{ color: atrasada ? "var(--erro)" : "var(--texto)" }}>
            {hora ? `${hora} ` : ""}
            {task.title}
          </span>
          {/*
            U-010 — o valor numa linha só dele (`basis-full`), alinhado sob o nome: o recuo `pl-3.5` é o ponto (`size-2`)
            mais o vão (`gap-x-1.5`). O nome fica com a largura do dia, e o valor, como o nome, corta dentro da célula
            (`min-w-0 truncate`, com o valor inteiro no `title` do chip): nunca escreve por cima do dia vizinho.
          */}
          {valor ? (
            <span data-valor-da-conta="" className="app-sm app-numero min-w-0 basis-full truncate pl-3.5" style={{ color: "var(--texto-3)" }}>
              {valor}
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  /** O dia, na ordem de leitura: as que têm hora pela hora, as abertas antes das que já fecharam. */
  const naOrdemDoDia = (grupo: readonly Task[]): Task[] =>
    grupo
      .map((t, i) => ({ t, i, fechada: isTerminalCategory(statusCategory(state, t)) ? 1 : 0, hora: t.dueDate?.form === "instant" ? Date.parse(t.dueDate.value) : Number.POSITIVE_INFINITY }))
      .sort((a, b) => a.fechada - b.fechada || a.hora - b.hora || a.i - b.i)
      .map((x) => x.t);

  const semDataVisiveis = semData.slice(0, limiteSemData);
  const faltamSemData = semData.length - semDataVisiveis.length;

  return (
    <div className="grid gap-3">
      {/* Fora da grade (que corta com overflow): o diálogo é `fixed` (Lei 2). */}
      <ConfirmDialog
        open={pendente !== null}
        title={
          pendente?.nova
            ? `Mudar o vencimento de “${pendente.task.title}” para ${fmt.taskDate(pendente.nova)}?`
            : `Tirar o vencimento de “${pendente?.task.title ?? ""}”?`
        }
        description={`${pendente?.task.dueDate ? `Hoje ela vence em ${fmt.taskDate(pendente.task.dueDate)}. ` : ""}O vencimento é o que o Financeiro paga e cobra: a mudança fica na Atividade da conta.`}
        confirmLabel={pendente?.nova ? "Mudar o vencimento" : "Tirar o vencimento"}
        focoInicial="confirmar"
        onConfirm={() => {
          if (pendente) gravar(pendente.task, pendente.nova);
          setPendente(null);
        }}
        onCancel={() => setPendente(null)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setMes(mesVizinho(mes, -1))} aria-label="Mês anterior" title="Mês anterior" className="btn-icone btn-icone-nu">
          <Icone de={ChevronLeft} tamanho="xs" />
        </button>
        <span className="app-md min-w-40 text-center" style={{ color: "var(--texto)" }}>
          {tituloDoMes}
        </span>
        <button type="button" onClick={() => setMes(mesVizinho(mes, 1))} aria-label="Mês seguinte" title="Mês seguinte" className="btn-icone btn-icone-nu">
          <Icone de={ChevronRight} tamanho="xs" />
        </button>
        <Button size="sm" onClick={() => setMes(mesDe(hoje))} disabled={mes === mesDe(hoje)} disabledReason="Já é o mês de hoje.">
          Hoje
        </Button>
        <span className="app-meta ml-auto">
          {noMes === 1 ? `1 ${um} vence neste mês` : `${fmt.number(noMes)} ${varias} vencem neste mês`}
        </span>
      </div>

      <div role="group" aria-label={`Calendário de ${tituloDoMes}`} className="grid grid-cols-7 overflow-hidden rounded-[var(--r-controle)]" style={{ border: "1px solid var(--linha)" }}>
        {DIAS_DA_SEMANA.map((nome) => (
          <div key={nome} aria-hidden="true" className="app-coluna px-2 py-1.5 text-center" style={{ background: "var(--superficie-2)", borderBottom: "1px solid var(--linha)" }}>
            {nome}
          </div>
        ))}
        {gradeDoMes(mes).flat().map((celula, i) => {
          const grupo = porDia.get(celula.dia) ?? [];
          const ehHoje = celula.dia === hoje;
          const doDia = grupo.length > POR_DIA ? naOrdemDoDia(grupo) : grupo;
          const aVista = doDia.slice(0, POR_DIA);
          const alem = doDia.length - aVista.length;
          return (
            <div
              key={celula.dia}
              role="group"
              aria-label={`${fmt.civilDate(celula.dia)}: ${contagem(grupo.length)}`}
              onDragOver={(event) => {
                if (!editavel || !arrastando) return;
                event.preventDefault();
                if (sobre !== celula.dia) setSobre(celula.dia);
              }}
              onDragLeave={() => {
                if (sobre === celula.dia) setSobre(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                soltar(celula.dia);
              }}
              className="flex min-h-24 min-w-0 flex-col gap-1 p-1.5"
              style={{
                borderTop: "1px solid var(--linha)",
                borderLeft: i % 7 === 0 ? undefined : "1px solid var(--linha)",
                background: sobre === celula.dia ? "var(--acento-lavado)" : celula.doMes ? undefined : "var(--superficie-2)",
                opacity: celula.doMes ? 1 : 0.7,
              }}
            >
              <span
                className="app-sm app-numero self-end rounded-full px-1.5"
                style={ehHoje ? { background: "var(--acento)", color: "var(--sobre-acento)" } : { color: celula.doMes ? "var(--texto-2)" : "var(--texto-4)" }}
                aria-current={ehHoje ? "date" : undefined}
              >
                {Number(celula.dia.slice(8, 10))}
              </span>
              {aVista.length > 0 ? <ul className="grid min-w-0 grid-cols-1 gap-0.5">{aVista.map((t) => chip(t))}</ul> : null}
              {alem > 0 ? (
                // A lista do dia inteiro num menu da camada do topo: sai do corte da célula e cabe qualquer número. O
                // nome começa pelo que está à vista ("+2: 5 Tarefas em 05/12/2026"): quem usa comando de voz fala o
                // que vê (WCAG 2.5.3, o rótulo no nome).
                <ActionMenu
                  label={`+${alem}: ${contagem(grupo.length)} em ${fmt.civilDate(celula.dia)}`}
                  trigger={<span className="app-sm app-numero px-1.5">{`+${alem}`}</span>}
                  gatilhoClassName="self-start rounded-[var(--r-caixa)] hover:bg-[var(--superficie-2)]"
                  dica={`Ver ${contagem(grupo.length)} deste dia`}
                  alinhar="inicio"
                  menuClassName="w-72"
                  items={doDia.map((t) => {
                    // U-010 — o detalhe leva a hora (quando há) e o valor da conta: "14:30 · R$ 8.000,00".
                    const detalhe = [horaDe(t), valorDaConta(t)].filter(Boolean).join(" · ");
                    return {
                      label: t.title,
                      chave: t.id,
                      onSelect: () => openTask(t.id),
                      ...(detalhe ? { detalhe } : {}),
                    };
                  })}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      <section
        aria-label="Sem vencimento"
        onDragOver={(event) => {
          if (!editavel || !arrastando) return;
          event.preventDefault();
          if (sobre !== "sem-data") setSobre("sem-data");
        }}
        onDragLeave={() => {
          if (sobre === "sem-data") setSobre(null);
        }}
        onDrop={(event) => {
          event.preventDefault();
          soltar("sem-data");
        }}
        className="rounded-[var(--r-controle)] p-2"
        style={{ border: "1px dashed var(--linha-forte)", background: sobre === "sem-data" ? "var(--acento-lavado)" : undefined }}
      >
        <p className="app-sm mb-1" style={{ color: "var(--texto-3)" }}>
          Sem vencimento · {fmt.number(semData.length)}
          {editavel ? ": arraste para um dia para dar a data, ou solte aqui para tirar." : ""}
        </p>
        {semData.length === 0 ? (
          <EmptyState compact title={financeiro ? "Toda conta desta Lista tem vencimento." : "Toda Tarefa desta Lista tem vencimento."} />
        ) : (
          <ul className="grid grid-cols-1 gap-0.5 sm:grid-cols-2 lg:grid-cols-3">{semDataVisiveis.map((t) => chip(t, true))}</ul>
        )}
        {faltamSemData > 0 ? (
          // Nenhuma lista corta em silêncio (PADRÕES §15): quantas aparecem, de quantas, e o caminho para o resto.
          <p className="mt-2 flex flex-wrap items-center gap-3">
            <span className="app-meta app-numero">
              Mostrando {fmt.number(semDataVisiveis.length)} de {fmt.number(semData.length)}
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const proxima = semData[limiteSemData];
                if (proxima) setFocar({ id: proxima.id });
                setLimiteSemData(limiteSemData + PAGINA_SEM_VENCIMENTO);
              }}
            >
              {`Mostrar mais ${fmt.number(Math.min(PAGINA_SEM_VENCIMENTO, faltamSemData))} `}
              <span className="sr-only">sem vencimento</span>
            </Button>
          </p>
        ) : null}
      </section>
      {!editavel ? <p className="app-meta">Esta Lista não está ativa: o Calendário é só leitura.</p> : null}
    </div>
  );
}
