"use client";

/**
 * Fase 2 — o que se faz numa Tarefa no dia a dia: Dependências, tempo,
 * anexos e Recorrência. Cada editor chama uma operação e devolve o resultado
 * ao chamador, que avisa. Nada aqui decide permissão: a tela só é montada
 * quando a Tarefa é editável, e a operação recusa de novo por conta própria.
 *
 * Fase 18 (D-18-05, H1): as candidatas a Dependência se procuram no servidor (`GET /tarefas?q=`, a partir de 2 letras),
 * já recortadas pelo que o Membro vê. Escolher a outra Tarefa a garante no store (`useGarantirTarefa`) e "Adicionar" só
 * habilita com ela lá: a operação local recusaria com uma falsa "não encontrada" (T-18-46). A árvore (ancestrais e
 * descendentes) vem do que o store tem, e a fatia da Tarefa já traz os dois.
 */

import { Play, Square, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useAcoesDeFatias, useData, useRun, useSession } from "@/dados/store";
import { useBuscaDeTarefas } from "@/dados/tarefas/busca";
import { useGarantirTarefa, useGarantirTarefas } from "@/dados/tarefas/fatias";
import {
  addDependency,
  addTimeEntry,
  removeDependency,
  runningTimer,
  setRecurrence,
  startTimer,
  stopTimer,
} from "@n1/dominio/operations";
import { effectiveListConfig, isTerminalCategory, listPath, statusCategory, tempoRegistrado } from "@n1/dominio/derive";
import { useFormat } from "@/features/shell/use-format";
import { BotaoDeIcone, Button, ConfirmDialog, contagem, EmptyState, Field, focoCaiu, Icone, Select, TextInput, TextoTruncado, Toggle, cn } from "@/features/shell/ui";
import type { OperationResult } from "@n1/dominio/state";
import type { DependencyKind, RecurrenceRule, Task } from "@n1/dominio/types";
import Link from "next/link";
import { ACOES_DO_ITEM, ITEM_COM_ACOES } from "./linha-de-propriedade";
import { minutos, textoDoTempo } from "./tempo";

type Report = (result: OperationResult<unknown>, message: string) => void;

/** Quantas candidatas a Dependência a busca traz: o resto se acha digitando. */
const REGISTROS_POR_BUSCA = 30;

const KIND_LABEL: Record<DependencyKind, string> = {
  bloqueia: "bloqueia",
  eBloqueadaPor: "é bloqueada por",
  aguarda: "aguarda",
};

/* ───────────────────────────── Dependências ───────────────────────────── */

export function TaskDependencies({
  task,
  report,
  readOnly,
  semVazio = false,
  focarAoMontar = false,
}: {
  readonly task: Task;
  readonly report: Report;
  readonly readOnly: boolean;
  /** Aberta pelo "+" da régua (a ficha já disse que está vazia): sem o estado vazio, direto no formulário. */
  readonly semVazio?: boolean;
  /**
   * Terceira passada · P3-7 (r2-escritor-a-2-04): aberta pelo "+" da régua, que sai da tela no mesmo clique, o foco vai
   * ao primeiro seletor do formulário ("Esta Tarefa"), só se ele caiu (no `<body>`): o Checklist e a Subtarefa já focam o
   * compositor deles.
   */
  readonly focarAoMontar?: boolean;
}) {
  const run = useRun();
  const { garantirTarefa } = useAcoesDeFatias();
  const state = useData((data) => data);
  // De outra Lista, o título sozinho não situa: vai o caminho "Espaço › Pasta › Lista".
  const caminhoDe = (listId: string) => (listId === task.listId ? undefined : listPath(state, listId).map((n) => n.name).join(" › "));
  const [kind, setKind] = useState<DependencyKind>("eBloqueadaPor");
  const [outra, setOutra] = useState("");
  const [tituloDaOutra, setTituloDaOutra] = useState<string | undefined>(undefined);
  const [busca, setBusca] = useState("");
  const [removendo, setRemovendo] = useState<string | null>(null);
  // As ligadas aparecem pelo título que o store tem (as relacionadas vêm na fatia da Tarefa); pede as que faltarem.
  useGarantirTarefas(task.dependencies.map((d) => d.taskId));
  // H1: a outra Tarefa entra no store antes de o gesto habilitar.
  const garantia = useGarantirTarefa(readOnly || outra === "" ? undefined : outra);
  const procura = useBuscaDeTarefas(busca, { limite: REGISTROS_POR_BUSCA, pausado: readOnly });
  const formulario = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!focarAoMontar) return;
    const alvo = formulario.current?.querySelector<HTMLElement>("[role=combobox]");
    if (alvo && focoCaiu(alvo)) alvo.focus();
  }, [focarAoMontar]);

  // Candidatas: Tarefas ativas de qualquer Lista do Espaço de Trabalho que use
  // Dependências (tarefa.md, seção 7: Listas e Espaços diferentes são
  // permitidos; a funcionalidade precisa estar ligada nas DUAS Listas), fora
  // esta e as já ligadas. Quem recorta o que o Membro vê e o que está ativo é o
  // servidor (a busca); a tela só aplica o que depende da estrutura e desta Tarefa.
  const ligadas = new Set(task.dependencies.map((d) => d.taskId));
  // Nem a própria árvore (INV-TAR-09): os ancestrais e os descendentes desta Tarefa.
  const arvore = new Set<string>();
  const porId = new Map(state.tasks.map((t) => [t.id, t] as const));
  for (let cur = porId.get(task.parentTaskId ?? ""); cur; cur = porId.get(cur.parentTaskId ?? "")) arvore.add(cur.id);
  const filhasPorMae = new Map<string, string[]>();
  for (const t of state.tasks) if (t.parentTaskId !== undefined) filhasPorMae.set(t.parentTaskId, [...(filhasPorMae.get(t.parentTaskId) ?? []), t.id]);
  const desce = (id: string) => {
    for (const filha of filhasPorMae.get(id) ?? []) {
      if (arvore.has(filha)) continue;
      arvore.add(filha);
      desce(filha);
    }
  };
  desce(task.id);
  const candidatas = (procura.data?.itens ?? []).filter(
    (t) =>
      t.id !== task.id &&
      !ligadas.has(t.id) &&
      (t.listId === task.listId || effectiveListConfig(state, t.listId)?.features.dependencias === true) &&
      !arvore.has(t.id),
  );
  const opcoesDeOutra = (() => {
    const lista = candidatas.map((t) => {
      const caminho = caminhoDe(t.listId);
      return { value: t.id, label: t.title, ...(caminho ? { detail: caminho } : {}) };
    });
    // A escolhida sai da página de resultados quando a busca muda: continua na lista até a pessoa trocar.
    return outra !== "" && tituloDaOutra !== undefined && !lista.some((o) => o.value === outra) ? [{ value: outra, label: tituloDaOutra }, ...lista] : lista;
  })();
  const aRemover = task.dependencies.find((d) => d.id === removendo);
  const tituloDe = (id: string) => porId.get(id)?.title ?? id;

  return (
    <div className="grid gap-3">
      <ConfirmDialog
        open={removendo !== null}
        title="Remover a Dependência?"
        description={aRemover ? `“${task.title}” ${KIND_LABEL[aRemover.kind]} “${tituloDe(aRemover.taskId)}”. As duas Tarefas deixam de se referir uma à outra.` : ""}
        confirmLabel="Remover"
        destructive
        onConfirm={() => {
          if (removendo) report(run((data, me) => removeDependency(data, me, task.id, removendo)), "Dependência removida.");
          setRemovendo(null);
        }}
        onCancel={() => setRemovendo(null)}
      />
      {task.dependencies.length === 0 ? (
        semVazio ? (
          <p className="app-meta px-1">Uma Tarefa bloqueada não conclui enquanto a que a bloqueia estiver aberta, se a Lista exigir.</p>
        ) : (
          <EmptyState compact title="Nenhuma Dependência." hint="Uma Tarefa bloqueada não conclui enquanto a que a bloqueia estiver aberta, se a Lista exigir." />
        )
      ) : (
        <ul className="pilha-solta">
          {task.dependencies.map((dependency) => {
            const outraTarefa = porId.get(dependency.taskId);
            const aberta = outraTarefa ? !isTerminalCategory(statusCategory(state, outraTarefa)) : false;
            return (
              // A peça não clica por inteiro (o link é o título); a Dependência já satisfeita recua.
              // U-247 — o "Remover" aparece no hover e no foco do item (sempre no toque), em vermelho, com o nome da outra Tarefa.
              <li key={dependency.id} className={cn("item-solto app-base flex-wrap", ITEM_COM_ACOES)} data-estatico="true" data-atenuado={aberta ? undefined : "true"}>
                <span style={{ color: "var(--texto-3)" }}>{KIND_LABEL[dependency.kind]}</span>
                <Link href={`/estrutura/tarefas/${dependency.taskId}`} className="flex min-w-0 flex-1 hover:underline" style={{ color: "var(--texto)" }}>
                  <TextoTruncado className="min-w-0">{outraTarefa?.title ?? dependency.taskId}</TextoTruncado>
                </Link>
                {outraTarefa && caminhoDe(outraTarefa.listId) ? <TextoTruncado className="app-meta min-w-0">{caminhoDe(outraTarefa.listId) ?? ""}</TextoTruncado> : null}
                <span className="app-meta">{aberta ? "aberta" : "concluída"}</span>
                {readOnly ? null : (
                  <span className={ACOES_DO_ITEM}>
                    <BotaoDeIcone
                      rotulo={`Remover a Dependência de ${outraTarefa?.title ?? "uma Tarefa que não existe mais"}`}
                      icone={Trash2}
                      tamanho="xs"
                      perigo
                      onClick={() => setRemovendo(dependency.id)}
                    />
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {readOnly ? null : (
        <form
          ref={formulario}
          className="grid gap-2 sm:grid-cols-[auto_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            // H1: garantirTarefa(id) antes do gesto (já está no store se a escolha a trouxe; o teto de memória pode tê-la tirado).
            void garantirTarefa(outra).then((garantida) => {
              if (garantida === "falha") {
                report({ ok: false, error: "Não foi possível ler a outra Tarefa. Tente de novo." }, "");
                return;
              }
              // "Não encontrada" segue para a operação, que recusa com a frase de sempre ("A outra Tarefa: …").
              const result = run((data, me) => addDependency(data, me, task.id, kind, outra));
              report(result, "Dependência adicionada.");
              if (result.ok) {
                setOutra("");
                setTituloDaOutra(undefined);
              }
            });
          }}
        >
          <Field label="Esta Tarefa">
            {(id) => (
              <Select
                id={id}
                value={kind}
                onChange={(v) => setKind(v as DependencyKind)}
                options={(Object.keys(KIND_LABEL) as DependencyKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))}
              />
            )}
          </Field>
          <div className="grid gap-2">
            <Field label="Buscar a outra Tarefa" hint="A busca vai ao servidor, a partir de 2 letras.">
              {(id) => <TextInput id={id} value={busca} onChange={setBusca} placeholder="Parte do título ou do identificador" />}
            </Field>
            <Field label="Outra Tarefa">
              {(id) => (
                <Select
                  id={id}
                  value={outra}
                  onChange={(v) => {
                    setOutra(v);
                    setTituloDaOutra(opcoesDeOutra.find((o) => o.value === v)?.label);
                  }}
                  placeholder={procura.isLoading ? "Buscando…" : opcoesDeOutra.length === 0 ? "Busque a outra Tarefa pelo título" : "Escolher"}
                  options={opcoesDeOutra}
                  disabled={opcoesDeOutra.length === 0}
                  disabledReason="Busque a outra Tarefa (2 letras ou mais): só entram as ativas em Lista que use Dependências."
                />
              )}
            </Field>
          </div>
          <Button
            type="submit"
            variant="primary"
            disabled={outra === "" || garantia.situacao === "carregando" || garantia.situacao === "erro"}
            disabledReason={
              outra === ""
                ? "Escolha a outra Tarefa."
                : garantia.situacao === "carregando"
                  ? "Conferindo a outra Tarefa…"
                  : "Não foi possível ler a outra Tarefa. Escolha de novo."
            }
          >
            Adicionar
          </Button>
        </form>
      )}
    </div>
  );
}

/* ───────────────────────────── Tempo ───────────────────────────── */

/** O cronômetro aberto conta na tela; `revision` não muda enquanto ele corre, então há um relógio local. */
function useAgora(ativo: boolean): number {
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (!ativo) return;
    const id = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [ativo]);
  return agora;
}

export function TaskTime({ task, report, readOnly }: { readonly task: Task; readonly report: Report; readonly readOnly: boolean }) {
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const state = useData((data) => data);
  const [duracao, setDuracao] = useState("");
  const [nota, setNota] = useState("");
  const meuAberto = runningTimer(state, memberId);
  const abertoAqui = meuAberto?.task.id === task.id ? meuAberto.entry : undefined;
  const agora = useAgora(abertoAqui !== undefined);

  const tempo = tempoRegistrado(state, task.id);
  const texto = textoDoTempo(tempo);
  const nomeDe = (id: string) => state.members.find((m) => m.id === id)?.displayName ?? id;
  const duracaoNumero = Number(duracao);
  const duracaoValida = Number.isFinite(duracaoNumero) && duracaoNumero > 0 && duracaoNumero <= 24 * 60;

  return (
    <div className="grid gap-3">
      <p className="app-base" style={{ color: "var(--texto)" }}>
        Total registrado: <strong className="app-numero">{texto.total}</strong>
        {texto.emAndamento ? <span className="app-numero" style={{ color: "var(--texto-3)" }}> · em andamento</span> : null}
        {texto.comSubtarefas ? <span className="app-numero" style={{ color: "var(--texto-3)" }}> · {texto.comSubtarefas}</span> : null}
        {task.estimate !== undefined ? <span className="app-numero" style={{ color: "var(--texto-3)" }}> · estimativa {minutos(task.estimate)}</span> : null}
      </p>

      {readOnly ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {abertoAqui ? (
            <>
              <span className="app-base app-numero" style={{ color: "var(--texto)" }} aria-live="off">
                {/* escritor-A-34 — o cronômetro conta os segundos (antes: "0 min correndo" parado por um minuto). */}
                {cronometro(Math.max(0, Math.floor((agora - Date.parse(abertoAqui.start)) / 1000)))} correndo
              </span>
              <Button onClick={() => report(run((data, me) => stopTimer(data, me, task.id)), "Cronômetro parado.")} icon={<Icone de={Square} tamanho="xs" />}>
                Parar
              </Button>
            </>
          ) : (
            <Button
              onClick={() => report(run((data, me) => startTimer(data, me, task.id)), "Cronômetro iniciado.")}
              icon={<Icone de={Play} tamanho="xs" />}
              disabled={meuAberto !== undefined}
              disabledReason={meuAberto ? `Você já tem um cronômetro aberto em “${meuAberto.task.title}”.` : ""}
            >
              Iniciar cronômetro
            </Button>
          )}
          {meuAberto && meuAberto.task.id !== task.id ? (
            <Link href={`/estrutura/tarefas/${meuAberto.task.id}`} className="app-sm underline" style={{ color: "var(--texto-3)" }}>
              Cronômetro aberto em “{meuAberto.task.title}”
            </Link>
          ) : null}
        </div>
      )}

      {readOnly ? null : (
        <form
          className="grid gap-2 sm:grid-cols-[8rem_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const result = run((data, me) => addTimeEntry(data, me, task.id, { durationMinutes: duracaoNumero, description: nota }));
            report(result, "Tempo registrado.");
            if (result.ok) {
              setDuracao("");
              setNota("");
            }
          }}
        >
          <Field label="Minutos">
            {(id) => <TextInput id={id} value={duracao} onChange={setDuracao} type="number" placeholder="Ex.: 45" />}
          </Field>
          <Field label="No que trabalhou">
            {(id) => <TextInput id={id} value={nota} onChange={setNota} placeholder="Opcional" />}
          </Field>
          {/*
            U-064: o limite em horas, não em número. O campo é `type=number` e lê "1.440" como 1,44 (a armadilha do
            U-014, em `tarefa-completa.tsx`); "1440" seria o número cru. 24 horas é o teto de `addTimeEntry`.
          */}
          <Button type="submit" variant="primary" disabled={!duracaoValida} disabledReason="Informe os minutos, até 24 horas.">
            Lançar
          </Button>
        </form>
      )}

      {task.timeEntries.length === 0 ? (
        <EmptyState compact title="Nenhum tempo registrado." />
      ) : (
        <ul className="pilha-solta">
          {[...task.timeEntries]
            .sort((a, b) => b.start.localeCompare(a.start))
            .map((entry) => (
              // Lançamento de hora é leitura: peça estática.
              <li key={entry.id} className="item-solto app-base flex-wrap" data-estatico="true">
                <span style={{ color: "var(--texto)" }}>{nomeDe(entry.memberId)}</span>
                <TextoTruncado className="min-w-0 flex-1" style={{ color: "var(--texto-3)" }}>
                  {entry.description ?? ""}
                </TextoTruncado>
                <span className="app-meta app-numero">{fmt.instant(entry.start)}</span>
                <span className="app-numero" style={{ color: "var(--texto)" }}>{entry.end ? minutos(entry.durationMinutes ?? 0) : "Em andamento"}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}

/**
 * O cronômetro da linha "Rastrear tempo" (U-035, U-177): o play começa a contar ("Começar a contar tempo"), e
 * o quadrado para o que está aberto NESTA Tarefa. Com o cronômetro de quem olha aberto em outra Tarefa, o play
 * fica desligado com o motivo (o domínio recusaria). A ficha só o desenha onde se escreve: numa Tarefa
 * arquivada, na lixeira ou só de leitura, a linha não convida a iniciar. A lista dos lançamentos e o
 * lançamento à mão continuam no editor da linha (`TaskTime`).
 */
export function BotaoDoCronometro({ task, report }: { readonly task: Task; readonly report: Report }) {
  const run = useRun();
  const { memberId } = useSession();
  const state = useData((data) => data);
  const meuAberto = runningTimer(state, memberId);
  if (meuAberto?.task.id === task.id) {
    return (
      <BotaoDeIcone
        rotulo="Parar o cronômetro"
        icone={Square}
        tamanho="xs"
        onClick={() => report(run((data, me) => stopTimer(data, me, task.id)), "Cronômetro parado.")}
      />
    );
  }
  return (
    <BotaoDeIcone
      rotulo="Começar a contar tempo"
      icone={Play}
      tamanho="xs"
      onClick={() => report(run((data, me) => startTimer(data, me, task.id)), "Cronômetro iniciado.")}
      {...(meuAberto ? { desligadoPor: `Você já tem um cronômetro aberto em “${meuAberto.task.title}”.` } : {})}
    />
  );
}

/** "00:37", "12:05", "1:02:05": o cronômetro aberto, em segundos. */
export function cronometro(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  const dois = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${dois(m)}:${dois(s)}` : `${dois(m)}:${dois(s)}`;
}

/* ───────────────────────────── Recorrência ───────────────────────────── */

/** A unidade da frequência, no seletor (sem número ao lado). */
const FREQ_LABEL: Record<RecurrenceRule["frequency"], string> = {
  diaria: "dias",
  semanal: "semanas",
  mensal: "meses",
  anual: "anos",
};

/** "1 semana", "2 semanas": a unidade no plural certo para o número. */
const FREQ_NO_SINGULAR: Record<RecurrenceRule["frequency"], string> = { diaria: "dia", semanal: "semana", mensal: "mês", anual: "ano" };
const aCada = (n: number, frequencia: RecurrenceRule["frequency"]) => contagem(n, FREQ_NO_SINGULAR[frequencia], FREQ_LABEL[frequencia]);

export function TaskRecurrence({
  task,
  report,
  readOnly,
  focarAoMontar = false,
}: {
  readonly task: Task;
  readonly report: Report;
  readonly readOnly: boolean;
  /**
   * Terceira passada · P3-7 (r2-escritor-a-2-04): aberta pelo "+" "Definir Recorrência", que sai da tela no mesmo clique,
   * o foco vai ao "Repetir" (ou "Alterar"), só se ele caiu: a Recorrência mudada por outra pessoa, que remonta a seção
   * pela `key`, não rouba o foco de quem está em outro lugar.
   */
  readonly focarAoMontar?: boolean;
}) {
  const run = useRun();
  const atual = task.recurrence;
  const [aberto, setAberto] = useState(false);
  const repetir = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focarAoMontar) return;
    const alvo = repetir.current;
    if (alvo && focoCaiu(alvo)) alvo.focus();
  }, [focarAoMontar]);
  const [frequency, setFrequency] = useState<RecurrenceRule["frequency"]>(atual?.frequency ?? "semanal");
  const [triggerMode, setTriggerMode] = useState<RecurrenceRule["triggerMode"]>(atual?.triggerMode ?? "aoConcluir");
  // FUND-08 — "" é qualquer conclusão (a ontologia); um id é entrar naquele Status terminal.
  const [triggerStatusId, setTriggerStatusId] = useState(atual?.triggerStatusId ?? "");
  // FUND-17 — por calendário com a corrente ainda aberta: gerar mesmo assim (duas abertas) ou aguardar a conclusão.
  const [whenStillOpen, setWhenStillOpen] = useState<NonNullable<RecurrenceRule["whenStillOpen"]>>(atual?.whenStillOpen ?? "gerarMesmoAssim");
  const [interval, setInterval] = useState(String(atual?.interval ?? 1));
  const [endsAfter, setEndsAfter] = useState(atual?.endsAfter !== undefined ? String(atual.endsAfter) : "");
  const [copies, setCopies] = useState(atual?.copies ?? { checklists: true, subtasks: false, assignees: true, fieldValues: true });
  const [removendo, setRemovendo] = useState(false);
  const ids = useId();

  const intervalo = Number(interval);
  const fim = endsAfter.trim() === "" ? undefined : Number(endsAfter);
  const valido = Number.isInteger(intervalo) && intervalo >= 1 && (fim === undefined || (Number.isInteger(fim) && fim >= 1)) && task.dueDate !== undefined;
  const membros = useData((data) => data.members);
  const statusTerminais = useData((data) => (effectiveListConfig(data, task.listId)?.statusSet.definitions ?? []).filter((d) => isTerminalCategory(d.category)));
  const nomeDoStatus = (id: string) => statusTerminais.find((d) => d.id === id)?.name ?? id;
  const descricao = (rule: RecurrenceRule) =>
    `A cada ${aCada(rule.interval, rule.frequency)}, ${
      rule.triggerMode === "aoConcluir" ? (rule.triggerStatusId ? `ao entrar em “${nomeDoStatus(rule.triggerStatusId)}”` : "ao concluir") : "por calendário"
    }${rule.endsAfter !== undefined ? `, até ${contagem(rule.endsAfter, "ocorrência", "ocorrências")}` : ""}` +
    `${rule.businessDays ? `; fim de semana vai para o dia útil ${rule.businessDays}` : ""}` +
    `${rule.defaultAssigneeMemberId ? `; a próxima nasce com ${membros.find((m) => m.id === rule.defaultAssigneeMemberId)?.displayName ?? rule.defaultAssigneeMemberId}` : ""}` +
    `${rule.copies.fieldValuesExcept?.length ? `; não copia ${contagem(rule.copies.fieldValuesExcept.length, "Campo", "Campos")}` : ""}.`;

  return (
    <div className="grid gap-3">
      <ConfirmDialog
        open={removendo}
        title="Remover a Recorrência?"
        description="Concluir esta Tarefa deixa de criar a próxima ocorrência. As já criadas continuam."
        confirmLabel="Remover"
        destructive
        onConfirm={() => {
          report(run((data, me) => setRecurrence(data, me, task.id, null)), "Recorrência removida.");
          setRemovendo(false);
        }}
        onCancel={() => setRemovendo(false)}
      />
      {atual ? (
        <p className="app-base" style={{ color: "var(--texto)" }}>
          {descricao(atual)}
          {atual.triggerMode === "porCalendario" ? (
            <span className="app-meta block">
              A próxima nasce no dia do vencimento
              {atual.whenStillOpen === "aguardarConclusao" ? "; se esta ainda estiver aberta, espera a conclusão" : "; se esta ainda estiver aberta, as duas coexistem"}.
            </span>
          ) : null}
        </p>
      ) : (
        <p className="app-base" style={{ color: "var(--texto-3)" }}>Não se repete.</p>
      )}
      {task.provenance?.kind === "recurrence" ? (
        <p className="app-meta">
          Gerada de{" "}
          <Link href={`/estrutura/tarefas/${task.provenance.sourceId}`} className="underline">
            {task.provenance.sourceName}
          </Link>
          .
        </p>
      ) : null}
      {readOnly ? null : aberto ? (
        <form
          className="painel grid gap-2 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            // O formulário edita o que mostra; o resto da regra (dia útil, Responsável padrão,
            // Campos não copiados) atravessa intacto.
            const rule: RecurrenceRule = {
              ...(atual ?? {}),
              frequency,
              interval: intervalo,
              triggerMode,
              ...(triggerMode === "aoConcluir" && triggerStatusId ? { triggerStatusId } : {}),
              ...(triggerMode === "porCalendario" ? { whenStillOpen } : {}),
              ...(fim !== undefined ? { endsAfter: fim } : {}),
              copies: { ...copies, ...(atual?.copies.fieldValuesExcept ? { fieldValuesExcept: atual.copies.fieldValuesExcept } : {}) },
            };
            if (fim === undefined) delete (rule as { endsAfter?: number }).endsAfter;
            if (triggerMode !== "aoConcluir" || !triggerStatusId) delete (rule as { triggerStatusId?: string }).triggerStatusId;
            if (triggerMode !== "porCalendario") delete (rule as { whenStillOpen?: string }).whenStillOpen;
            const result = run((data, me) => setRecurrence(data, me, task.id, rule));
            report(result, "Recorrência definida.");
            if (result.ok) setAberto(false);
          }}
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <Field label="A cada">
              {(id) => <TextInput id={id} value={interval} onChange={setInterval} type="number" />}
            </Field>
            <Field label="Unidade">
              {(id) => (
                <Select
                  id={id}
                  value={frequency}
                  onChange={(v) => setFrequency(v as RecurrenceRule["frequency"])}
                  options={(Object.keys(FREQ_LABEL) as RecurrenceRule["frequency"][]).map((f) => ({ value: f, label: FREQ_LABEL[f] }))}
                />
              )}
            </Field>
            <Field label="Termina após" hint="Ocorrências no total; vazio é sem fim.">
              {(id) => <TextInput id={id} value={endsAfter} onChange={setEndsAfter} type="number" placeholder="Sem fim" />}
            </Field>
          </div>
          <Field
            label="Quando a próxima nasce"
            hint={triggerMode === "porCalendario" ? "A próxima nasce no dia do vencimento desta, pela agenda da Lista, concluída ou não." : "A próxima ocorrência nasce quando esta é concluída."}
          >
            {(id) => (
              <Select
                id={id}
                value={triggerMode}
                onChange={(v) => setTriggerMode(v as RecurrenceRule["triggerMode"])}
                options={[
                  // U-064: a opção é um rótulo, começa com maiúscula ("ao concluir" segue minúsculo no meio da frase da Recorrência).
                  { value: "aoConcluir", label: "Ao concluir" },
                  { value: "porCalendario", label: "Por calendário" },
                ]}
              />
            )}
          </Field>
          {triggerMode === "porCalendario" ? (
            <Field label="Se esta ainda estiver aberta no vencimento" hint="Gerar mesmo assim deixa duas ocorrências abertas; aguardar segura a próxima até esta ser concluída.">
              {(id) => (
                <Select
                  id={id}
                  value={whenStillOpen}
                  onChange={(v) => setWhenStillOpen(v as NonNullable<RecurrenceRule["whenStillOpen"]>)}
                  options={[
                    { value: "gerarMesmoAssim", label: "Gerar mesmo assim" },
                    { value: "aguardarConclusao", label: "Aguardar a conclusão" },
                  ]}
                />
              )}
            </Field>
          ) : null}
          {triggerMode === "aoConcluir" && statusTerminais.length > 1 ? (
            <Field label="Ao entrar em" hint="Qual conclusão dispara a próxima. Em Contas a pagar, “pago”, e não “aprovado” nem “negado”.">
              {(id) => (
                <Select
                  id={id}
                  value={triggerStatusId}
                  onChange={setTriggerStatusId}
                  options={[{ value: "", label: "Qualquer conclusão" }, ...statusTerminais.map((d) => ({ value: d.id, label: d.name, color: d.color }))]}
                />
              )}
            </Field>
          ) : null}
          <fieldset className="grid gap-1">
            <legend className="rotulo">A próxima ocorrência copia</legend>
            {(
              [
                ["checklists", "Checklists (por fazer)"],
                ["assignees", "Responsáveis"],
                ["fieldValues", "Valores de Campo"],
              ] as const
            ).map(([key, label]) => (
              <span key={key} className="app-base flex items-center gap-2" style={{ color: "var(--texto)" }}>
                <Toggle checked={copies[key]} onChange={(v) => setCopies({ ...copies, [key]: v })} labelledBy={`${ids}-${key}`} />
                <span id={`${ids}-${key}`}>{label}</span>
              </span>
            ))}
          </fieldset>
          <span className="flex justify-end gap-2">
            <Button onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="submit" variant="primary" disabled={!valido} disabledReason={task.dueDate === undefined ? "Defina o vencimento antes: é dele que a próxima ocorrência é calculada." : "Intervalo e fim são inteiros maiores que zero."}>
              Salvar
            </Button>
          </span>
        </form>
      ) : (
        <span className="flex flex-wrap gap-2">
          <Button
            ref={repetir}
            onClick={() => setAberto(true)}
            disabled={task.dueDate === undefined}
            disabledReason="Defina o vencimento antes: é dele que a próxima ocorrência é calculada."
          >
            {atual ? "Alterar" : "Repetir"}
          </Button>
          {atual ? (
            // escritor-A-33 — remover a Recorrência confirma no diálogo (em vermelho lá): aqui é uma ação comum, com o nome inteiro.
            <Button variant="ghost" onClick={() => setRemovendo(true)}>
              Remover Recorrência
            </Button>
          ) : null}
        </span>
      )}
    </div>
  );
}
