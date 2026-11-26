"use client";

/**
 * Fase 3 — a Visualização que só faz sentido com datas: a Linha do tempo
 * (barras entre início e vencimento, arrastáveis). A Carga de trabalho saiu
 * em 10-07.
 *
 * Sem biblioteca: a Linha do tempo é um grid CSS com uma coluna por dia. As
 * setas de Dependência são um SVG por cima, medido a partir das colunas.
 *
 * Segunda passada (G2, U-023 e U-166): a faixa era do menor ao maior dia de
 * TODAS as Tarefas (30 mil px em Contas a receber; 19.952 × 108.253 px em Contas
 * a pagar, com as 3.034 linhas). Agora há um PERÍODO à vista, a semana ou o mês
 * (anterior, próximo e "Hoje"), com a largura do dia medida para caber no painel;
 * só entram as Tarefas que cruzam o período, uma página de linhas por vez com
 * "Mostrar mais", e a barra que continua fora do período fica com a ponta reta.
 * Arrastar a barra de uma conta financeira pergunta antes, porque muda o
 * vencimento. Numa Lista de contas ou de solicitações, as palavras são dela
 * (`substantivo`): "Conta" no cabeçalho, "Nenhuma conta com data neste período.",
 * como o Calendário e a Tabela já diziam.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import { updateTask } from "@n1/dominio/operations";
import { civilPlusDays, isTerminalCategory, statusCategory, statusDefinition, taskWriteRefusal } from "@n1/dominio/derive";
import { useFormat } from "@/features/shell/use-format";
import { BotaoDeIcone, Button, ConfirmDialog, contagem, EmptyState, ReguaDeSecao, Segmentos, TextoTruncado } from "@/features/shell/ui";
import { financeProfileOf } from "@/features/estrutura/financeiro/lens";
import { cruzaOPeriodo, diasDoPeriodo, hojeNoFuso, inicioDoPeriodo, periodoVizinho, trechoDaTarefa, type EscalaDaLinha } from "./calendario";
import type { DataState } from "@n1/dominio/state";
import type { Task, TaskDate } from "@n1/dominio/types";

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

const ROW_PX = 36;
const LABEL_PX = 240;
/** Abaixo disto o nome não cabe dentro da barra (virava "[."): ele vai para o lado dela. */
const NOME_DENTRO_PX = 96;
/** A largura mínima de um dia, por escala: o painel rola de lado só quando nem isso cabe. */
const DIA_MINIMO_PX: Record<EscalaDaLinha, number> = { semana: 96, mes: 24 };
/** Quantas linhas (Tarefas que cruzam o período) se desenham por vez. */
export const LINHAS_POR_PAGINA = 50;
/** Quantas Tarefas sem data a faixa de baixo desenha por vez. */
const PAGINA_SEM_DATA = 30;

const dias = (n: number) => contagem(n, "dia", "dias");

const daysBetween = (a: string, b: string): number => {
  const [ay, am, ad] = a.split("-").map(Number);
  const [by, bm, bd] = b.split("-").map(Number);
  const da = new Date(ay ?? 0, (am ?? 1) - 1, ad ?? 1).getTime();
  const db = new Date(by ?? 0, (bm ?? 1) - 1, bd ?? 1).getTime();
  return Math.round((db - da) / 86_400_000);
};

/** Desloca uma data da Tarefa em dias, preservando a forma (dia civil ou instante). */
function shiftDate(date: TaskDate, days: number): TaskDate {
  if (date.form === "civilDay") return { form: "civilDay", value: civilPlusDays(date.value, days) };
  const d = new Date(date.value);
  d.setDate(d.getDate() + days);
  return { form: "instant", value: d.toISOString() };
}

/** "Novembro de 2026", ou "23 a 29 de novembro de 2026" (a semana, com o mês e o ano onde mudam). */
function tituloDoPeriodo(diasDoPeriodoAtual: readonly string[], escala: EscalaDaLinha): string {
  const primeiro = diasDoPeriodoAtual[0] ?? "";
  const ultimo = diasDoPeriodoAtual[diasDoPeriodoAtual.length - 1] ?? primeiro;
  const data = (dia: string) => new Date(Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10))));
  const formato = (opcoes: Intl.DateTimeFormatOptions, dia: string) => new Intl.DateTimeFormat("pt-BR", { ...opcoes, timeZone: "UTC" }).format(data(dia));
  if (escala === "mes") {
    const texto = formato({ month: "long", year: "numeric" }, primeiro);
    return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
  }
  const mesmoMes = primeiro.slice(0, 7) === ultimo.slice(0, 7);
  const mesmoAno = primeiro.slice(0, 4) === ultimo.slice(0, 4);
  const inicio = mesmoMes ? String(Number(primeiro.slice(8, 10))) : formato(mesmoAno ? { day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" }, primeiro);
  return `${inicio} a ${formato({ day: "numeric", month: "long", year: "numeric" }, ultimo)}`;
}

const DIA_DA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/* ───────────────────────────── Linha do tempo ───────────────────────────── */

/** Uma mudança de datas que espera a confirmação (a conta de uma Lista financeira). */
type MudancaPendente = { readonly task: Task; readonly delta: number };

/** O que a Lista guarda, no singular e no plural: "Tarefa" e "Tarefas", "conta" e "contas", "solicitação" e "solicitações". */
export type SubstantivoDaLista = { readonly um: string; readonly varios: string };
const TAREFA: SubstantivoDaLista = { um: "Tarefa", varios: "Tarefas" };

export function LinhaDoTempo({
  state,
  tasks,
  openTask,
  editavel,
  report,
  substantivo = TAREFA,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly openTask: (taskId: string) => void;
  readonly editavel: boolean;
  readonly report: Report;
  /** As palavras da Lista (todas femininas: a Tarefa, a conta, a solicitação). Sem ela, "Tarefa". */
  readonly substantivo?: SubstantivoDaLista;
}) {
  const { um, varios } = substantivo;
  // O cabeçalho da coluna de nomes, com a inicial maiúscula ("Conta", "Solicitação").
  const rotuloDaColuna = um.charAt(0).toLocaleUpperCase("pt-BR") + um.slice(1);
  const fmt = useFormat();
  const run = useRun();
  const { memberId } = useSession();
  const timezone = useData((data) => data.workspace.locale.timezone);
  const hoje = hojeNoFuso(timezone);
  const [escala, setEscala] = useState<EscalaDaLinha>("mes");
  const [inicio, setInicio] = useState(() => inicioDoPeriodo(hoje, "mes"));
  const [drag, setDrag] = useState<{ taskId: string; startX: number; deltaDays: number } | null>(null);
  const [limite, setLimite] = useState(LINHAS_POR_PAGINA);
  const [limiteSemData, setLimiteSemData] = useState(PAGINA_SEM_DATA);
  const [pendente, setPendente] = useState<MudancaPendente | null>(null);
  const [largura, setLargura] = useState(0);
  const rolagemRef = useRef<HTMLDivElement>(null);
  /** Os nomes das linhas à vista, por id: o "Mostrar mais" leva o foco ao primeiro que chegou. */
  const nomes = useRef(new Map<string, HTMLButtonElement>());
  const [focar, setFocar] = useState<{ readonly id: string } | null>(null);
  useEffect(() => {
    if (focar) nomes.current.get(focar.id)?.focus();
  }, [focar]);

  // A largura do painel decide a do dia: o período cabe inteiro, e só rola de lado quando nem o mínimo cabe.
  const vazia = tasks.length === 0;
  useLayoutEffect(() => {
    const painel = rolagemRef.current;
    if (!painel) return;
    const medir = () => setLargura(painel.clientWidth);
    medir();
    if (typeof ResizeObserver !== "function") return;
    const observador = new ResizeObserver(medir);
    observador.observe(painel);
    return () => observador.disconnect();
  }, [vazia]);

  if (vazia) return <EmptyState title={`Nenhuma ${um} nesta Lista ainda.`} />;

  const diasDoPeriodoAtual = diasDoPeriodo(inicio, escala);
  const fimDoPeriodo = diasDoPeriodoAtual[diasDoPeriodoAtual.length - 1] ?? inicio;
  const dayPx = Math.max(DIA_MINIMO_PX[escala], Math.floor((largura - LABEL_PX) / diasDoPeriodoAtual.length));
  const gridWidth = diasDoPeriodoAtual.length * dayPx;
  const comData = tasks.filter((t) => t.dueDate || t.startDate);
  const undated = tasks.filter((t) => !t.dueDate && !t.startDate);
  // Editar é por Tarefa: a Lista ativa não basta se este Membro não escreve nela (Convidado, por exemplo).
  const podeMover = (t: Task) => editavel && taskWriteRefusal(state, memberId, t.id) === undefined;
  // Só o que cruza o período, na ordem do começo; uma página de linhas por vez.
  const noPeriodo = comData
    .filter((t) => cruzaOPeriodo(t, inicio, fimDoPeriodo))
    .map((t, i) => ({ t, i, s: trechoDaTarefa(t)?.inicio ?? "" }))
    .sort((a, b) => a.s.localeCompare(b.s) || a.i - b.i)
    .map((x) => x.t);
  const rows = noPeriodo.slice(0, limite);
  const faltam = noPeriodo.length - rows.length;
  const foraDoPeriodo = comData.length - noPeriodo.length;
  const rowIndex = new Map(rows.map((t, i) => [t.id, i] as const));
  const hojeCol = daysBetween(inicio, hoje);
  const hojeNoPeriodo = hojeCol >= 0 && hojeCol < diasDoPeriodoAtual.length;

  const mudarEscala = (proxima: EscalaDaLinha) => {
    setEscala(proxima);
    // O período novo contém o dia em que o de antes começava (ou hoje, se hoje estava à vista).
    setInicio(inicioDoPeriodo(hojeNoPeriodo ? hoje : inicio, proxima));
    setLimite(LINHAS_POR_PAGINA);
  };
  const irPara = (novoInicio: string) => {
    setInicio(novoInicio);
    setLimite(LINHAS_POR_PAGINA);
  };

  /** A barra recortada no período: a coluna de começo, quantos dias, e se continua antes ou depois. */
  const barOf = (t: Task) => {
    const trecho = trechoDaTarefa(t) ?? { inicio, fim: inicio };
    const delta = drag?.taskId === t.id ? drag.deltaDays : 0;
    const comeco = daysBetween(inicio, trecho.inicio) + delta;
    const fim = daysBetween(inicio, trecho.fim) + delta;
    const start = Math.max(0, comeco);
    const end = Math.min(diasDoPeriodoAtual.length - 1, fim);
    return {
      start,
      span: Math.max(1, end - start + 1),
      antes: comeco < 0,
      depois: fim > diasDoPeriodoAtual.length - 1,
      duracao: daysBetween(trecho.inicio, trecho.fim) + 1,
      comecaEm: trecho.inicio,
    };
  };

  const aplicar = (task: Task, delta: number) => {
    const result = run((data, me) =>
      updateTask(data, me, task.id, {
        ...(task.startDate ? { startDate: shiftDate(task.startDate, delta) } : {}),
        ...(task.dueDate ? { dueDate: shiftDate(task.dueDate, delta) } : {}),
      }),
    );
    report(result, `As datas de “${task.title}” ${delta > 0 ? "avançaram" : "recuaram"} ${dias(Math.abs(delta))}.`);
  };
  // A conta de uma Lista financeira: mover a barra muda o vencimento que o Financeiro paga e cobra, e pergunta antes.
  const mover = (task: Task, delta: number) => {
    if (delta === 0) return;
    if (financeProfileOf(task.listId) && task.dueDate) setPendente({ task, delta });
    else aplicar(task, delta);
  };

  const commitDrag = () => {
    if (!drag || drag.deltaDays === 0) {
      setDrag(null);
      return;
    }
    const task = tasks.find((t) => t.id === drag.taskId);
    setDrag(null);
    if (task) mover(task, drag.deltaDays);
  };

  // Setas: de quem bloqueia (fim da barra) para quem é bloqueada (início da barra), entre as linhas à vista.
  const arrows = rows.flatMap((t) =>
    t.dependencies
      .filter((d) => d.kind === "eBloqueadaPor" && rowIndex.has(d.taskId))
      .map((d) => {
        const from = tasks.find((x) => x.id === d.taskId);
        if (!from) return null;
        const a = barOf(from);
        const b = barOf(t);
        const fromRow = rowIndex.get(from.id) ?? 0;
        const toRow = rowIndex.get(t.id) ?? 0;
        return {
          key: `${from.id}-${t.id}`,
          x1: (a.start + a.span) * dayPx,
          y1: fromRow * ROW_PX + ROW_PX / 2,
          x2: b.start * dayPx,
          y2: toRow * ROW_PX + ROW_PX / 2,
        };
      })
      .filter((a): a is NonNullable<typeof a> => a !== null),
  );

  const novoVencimento = pendente?.task.dueDate ? shiftDate(pendente.task.dueDate, pendente.delta) : undefined;
  const unidade = escala === "semana" ? "Semana" : "Mês";
  const semDataVisiveis = undated.slice(0, limiteSemData);

  return (
    <div className="grid gap-4">
      {/* Fora do painel que rola de lado (overflow): o diálogo é `fixed` (Lei 2). */}
      <ConfirmDialog
        open={pendente !== null}
        title={`Mudar o vencimento de “${pendente?.task.title ?? ""}” para ${novoVencimento ? fmt.taskDate(novoVencimento) : ""}?`}
        description={`${pendente?.task.dueDate ? `Hoje ela vence em ${fmt.taskDate(pendente.task.dueDate)}. ` : ""}O vencimento é o que o Financeiro paga e cobra: a mudança fica na Atividade da conta.`}
        confirmLabel="Mudar o vencimento"
        focoInicial="confirmar"
        onConfirm={() => {
          if (pendente) aplicar(pendente.task, pendente.delta);
          setPendente(null);
        }}
        onCancel={() => setPendente(null)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <BotaoDeIcone rotulo={`${unidade} anterior`} icone={ChevronLeft} onClick={() => irPara(periodoVizinho(inicio, escala, -1))} />
        <span className="app-md min-w-48 text-center" style={{ color: "var(--texto)" }} aria-live="polite">
          {tituloDoPeriodo(diasDoPeriodoAtual, escala)}
        </span>
        <BotaoDeIcone rotulo={escala === "semana" ? "Próxima semana" : "Próximo mês"} icone={ChevronRight} onClick={() => irPara(periodoVizinho(inicio, escala, 1))} />
        <Button size="sm" onClick={() => irPara(inicioDoPeriodo(hoje, escala))} disabled={hojeNoPeriodo} disabledReason="Hoje já está neste período.">
          Hoje
        </Button>
        <Segmentos
          rotulo="Período da Linha do tempo"
          opcoes={[
            { valor: "semana", rotulo: "Semana" },
            { valor: "mes", rotulo: "Mês" },
          ]}
          valor={escala}
          aoTrocar={mudarEscala}
        />
        <p className="app-meta basis-full">
          {editavel ? "Arraste uma barra para mudar as datas (numa conta, o vencimento pede confirmação); " : ""}
          a linha vertical é hoje. Setas ligam a {um} que bloqueia à bloqueada.
          {foraDoPeriodo > 0 ? ` ${foraDoPeriodo === 1 ? `1 ${um} com data fica` : `${fmt.number(foraDoPeriodo)} ${varios} com data ficam`} fora deste período.` : ""}
        </p>
      </div>
      {/* A coluna de nomes é `sticky` e precisa de fundo OPACO (`--card`): uma lavagem em alfa deixaria as barras vazarem por trás dela ao rolar. */}
      <div ref={rolagemRef} className="painel relative overflow-x-auto">
        <div className="grid" style={{ gridTemplateColumns: `${LABEL_PX}px ${gridWidth}px` }}>
          {/* Cabeçalho de dias */}
          <div
            className="app-coluna sticky left-0 z-10 flex items-center px-3 py-1"
            style={{ background: "var(--card)", borderBottom: "1px solid var(--linha)", borderRight: "1px solid var(--linha)" }}
          >
            {rotuloDaColuna}
          </div>
          <div className="grid" style={{ gridTemplateColumns: `repeat(${diasDoPeriodoAtual.length}, ${dayPx}px)`, background: "var(--superficie-2)", borderBottom: "1px solid var(--linha)" }}>
            {diasDoPeriodoAtual.map((day) => {
              const semana = new Date(`${day}T00:00`).getDay();
              const ehHoje = day === hoje;
              return (
                <div
                  key={day}
                  className="app-xs app-numero py-1 text-center leading-tight"
                  style={{ color: ehHoje ? "var(--acento)" : semana === 0 ? "var(--texto)" : "var(--texto-4)", fontWeight: ehHoje ? 600 : undefined }}
                  title={fmt.civilDate(day)}
                >
                  {escala === "semana" ? <span className="block">{DIA_DA_SEMANA[semana]}</span> : null}
                  {Number(day.slice(8, 10))}
                </div>
              );
            })}
          </div>

          {/* Rótulos */}
          <div className="sticky left-0 z-10" style={{ background: "var(--card)", borderRight: "1px solid var(--linha)" }}>
            {rows.map((t) => {
              const def = statusDefinition(state, t.listId, t.statusId);
              return (
                <div key={t.id} className="flex items-center gap-2 px-3" style={{ height: ROW_PX, borderBottom: "1px solid var(--linha)" }}>
                  <span aria-hidden="true" className="pilula-ponto" style={{ backgroundColor: def?.color ?? "var(--texto-4)" }} />
                  <button
                    ref={(no) => {
                      if (no) nomes.current.set(t.id, no);
                      else nomes.current.delete(t.id);
                    }}
                    type="button"
                    onClick={() => openTask(t.id)}
                    className="app-base min-w-0 flex-1 text-left hover:underline"
                    style={{ color: "var(--texto)" }}
                  >
                    <TextoTruncado>{t.title}</TextoTruncado>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Barras. Terceira passada · P3-2 (U-001): é uma grade de dados, e o robô flutuante sai da frente dela. */}
          <div
            className="relative"
            data-grade-de-dados=""
            style={{
              height: Math.max(1, rows.length) * ROW_PX,
              backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${dayPx - 1}px, var(--linha) ${dayPx - 1}px, var(--linha) ${dayPx}px)`,
            }}
            onPointerMove={(event) => {
              if (!drag) return;
              setDrag({ ...drag, deltaDays: Math.round((event.clientX - drag.startX) / dayPx) });
            }}
            onPointerUp={commitDrag}
            onPointerLeave={() => {
              if (drag) commitDrag();
            }}
          >
            {hojeNoPeriodo ? (
              <div aria-hidden="true" className="absolute inset-y-0 w-px" style={{ left: hojeCol * dayPx + dayPx / 2, background: "var(--acento)" }} />
            ) : null}
            {rows.length === 0 ? (
              <p className="app-meta absolute inset-0 flex items-center px-3">{`Nenhuma ${um} com data neste período.`}</p>
            ) : null}
            <svg aria-hidden="true" className="pointer-events-none absolute inset-0" width={gridWidth} height={Math.max(1, rows.length) * ROW_PX}>
              <defs>
                <marker id="seta" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
                  <path d="M0,0 L6,3 L0,6 z" fill="var(--texto-3)" />
                </marker>
              </defs>
              {arrows.map((a) => (
                <path
                  key={a.key}
                  d={`M${a.x1},${a.y1} C${a.x1 + 12},${a.y1} ${a.x2 - 12},${a.y2} ${a.x2},${a.y2}`}
                  fill="none"
                  stroke="var(--texto-3)"
                  strokeWidth={1.5}
                  markerEnd="url(#seta)"
                />
              ))}
            </svg>
            {rows.map((t) => {
              const bar = barOf(t);
              const def = statusDefinition(state, t.listId, t.statusId);
              const done = isTerminalCategory(statusCategory(state, t));
              const row = rowIndex.get(t.id) ?? 0;
              const larguraDaBarra = bar.span * dayPx - 4;
              return (
                <div
                  key={t.id}
                  role={podeMover(t) ? "slider" : undefined}
                  aria-label={podeMover(t) ? `Datas de ${t.title}` : undefined}
                  aria-valuetext={podeMover(t) ? `${fmt.civilDate(bar.comecaEm)}, ${dias(bar.duracao)}` : undefined}
                  tabIndex={podeMover(t) ? 0 : -1}
                  title={`${t.title}: ${t.startDate ? fmt.taskDate(t.startDate) : "sem início"} → ${t.dueDate ? fmt.taskDate(t.dueDate) : "sem vencimento"}`}
                  onPointerDown={(event) => {
                    if (!podeMover(t)) return;
                    event.currentTarget.setPointerCapture(event.pointerId);
                    setDrag({ taskId: t.id, startX: event.clientX, deltaDays: 0 });
                  }}
                  onKeyDown={(event) => {
                    if (!podeMover(t)) return;
                    const delta = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                    if (delta === 0) return;
                    event.preventDefault();
                    mover(t, delta);
                  }}
                  className={`app-sm absolute flex items-center overflow-hidden rounded-[var(--r-caixa)] px-2 select-none ${podeMover(t) ? "cursor-grab active:cursor-grabbing" : ""} ${done ? "opacity-50" : ""} ${drag?.taskId === t.id ? "ring-2 ring-[var(--acento)]" : ""}`}
                  style={{
                    top: row * ROW_PX + 6,
                    height: ROW_PX - 12,
                    left: bar.start * dayPx + 2,
                    width: larguraDaBarra,
                    backgroundColor: def?.color ?? "var(--texto-4)",
                    color: "var(--texto)",
                    // A barra que continua fora do período fica com a ponta reta desse lado.
                    ...(bar.antes ? { borderTopLeftRadius: 0, borderBottomLeftRadius: 0 } : {}),
                    ...(bar.depois ? { borderTopRightRadius: 0, borderBottomRightRadius: 0 } : {}),
                  }}
                >
                  {larguraDaBarra >= NOME_DENTRO_PX ? <span className="truncate">{t.title}</span> : null}
                </div>
              );
            })}
            {/* escritor-A-29 — a barra curta (só vencimento, um dia) não tem onde escrever o nome: ele vai ao lado. */}
            {rows.map((t) => {
              const bar = barOf(t);
              if (bar.span * dayPx - 4 >= NOME_DENTRO_PX) return null;
              const row = rowIndex.get(t.id) ?? 0;
              return (
                <span
                  key={`nome-${t.id}`}
                  aria-hidden="true"
                  className="app-sm pointer-events-none absolute flex items-center whitespace-nowrap"
                  style={{ top: row * ROW_PX + 6, height: ROW_PX - 12, left: (bar.start + bar.span) * dayPx + 4, color: "var(--texto-2)" }}
                >
                  {t.title}
                </span>
              );
            })}
          </div>
        </div>
      </div>
      {faltam > 0 ? (
        // Nenhuma lista corta em silêncio (PADRÕES §15): quantas aparecem, de quantas, e o caminho para o resto.
        <p className="flex flex-wrap items-center gap-3">
          <span className="app-meta app-numero">
            Mostrando {fmt.number(rows.length)} de {fmt.number(noPeriodo.length)} neste período
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const proxima = noPeriodo[limite];
              if (proxima) setFocar({ id: proxima.id });
              setLimite(limite + LINHAS_POR_PAGINA);
            }}
          >
            {`Mostrar mais ${fmt.number(Math.min(LINHAS_POR_PAGINA, faltam))} `}
            <span className="sr-only">neste período</span>
          </Button>
        </p>
      ) : null}

      {undated.length > 0 ? (
        <section>
          <ReguaDeSecao rotulo="Sem data" contagem={undated.length} />
          <ul className="flex flex-wrap gap-2">
            {semDataVisiveis.map((t) => (
              <li key={t.id}>
                {/* Tracejado: a Tarefa ainda não tem lugar na linha. `btn-sutil` mantém o título em caixa normal. */}
                <button type="button" onClick={() => openTask(t.id)} className="btn btn-sutil btn-sm" style={{ border: "1px dashed var(--linha-forte)", color: "var(--texto)" }}>
                  {t.title}
                </button>
              </li>
            ))}
          </ul>
          {undated.length > semDataVisiveis.length ? (
            <Button size="sm" variant="ghost" onClick={() => setLimiteSemData(limiteSemData + PAGINA_SEM_DATA)}>
              {`Mostrar mais ${fmt.number(Math.min(PAGINA_SEM_DATA, undated.length - semDataVisiveis.length))} `}
              <span className="sr-only">sem data</span>
            </Button>
          ) : null}
          <p className="app-meta mt-2">{`Dê início ou vencimento na ${um} para ela entrar na linha.`}</p>
        </section>
      ) : null}
    </div>
  );
}
