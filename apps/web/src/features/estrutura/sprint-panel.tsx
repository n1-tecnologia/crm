"use client";

/**
 * Fase 3 — Sprints numa Pasta. A Pasta ganha o papel; cada Lista abaixo é
 * uma sprint datada em sequência. Fechar move o que ficou aberto para a
 * próxima e arquiva a Lista, com Registro.
 *
 * WP4 (escritor-A-05, escritor-B-08, escritor-B-09, trabalho-37):
 *  - habilitar é raro e estrutural: mora no ⋯ da Pasta ("Habilitar sprints…",
 *    que abre `HabilitarSprintsDialog`);
 *  - cada sprint aparece UMA vez, na régua "Sprints" da página da Pasta (o
 *    período, as abertas e o ⋯ com "Fechar sprint…", por `useFechamentoDeSprint`);
 *    o painel lateral guarda só o modo (a duração, "Nova sprint" e "Desabilitar
 *    sprints"), e nele nada é sólido;
 *  - os avisos vão ao Toast da página (`report`): o painel some ao desabilitar,
 *    e um aviso dele sumiria junto. Quem chama devolve o foco (`aoDesabilitado`,
 *    `aoFechada`), porque o botão que o tinha sai da tela no mesmo gesto.
 */

import { useState, type ReactNode } from "react";
import { CalendarCheck } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import { useContagensDasListas } from "@/dados/tarefas/contagens";
import { closeSprint, createNextSprint, disableSprints, enableSprints, sprintsOf } from "@n1/dominio/operations";
import { containerAdminRefusal, memberReachesContainer } from "@n1/dominio/derive";
import { useFormat } from "@/features/shell/use-format";
import { Button, CabecalhoDePainel, ConfirmDialog, contagem, Field, Painel, TextInput, type ItemDeMenu } from "@/features/shell/ui";
import type { DataState } from "@n1/dominio/state";
import type { Folder, List } from "@n1/dominio/types";

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

/** Por que a Pasta não mexe em sprints agora (sem administrar, ou arquivada / na lixeira). */
export function recusaDeSprints(state: DataState, memberId: string, folder: Folder): string | undefined {
  return (
    containerAdminRefusal(state, memberId, "folder", folder.id) ??
    (folder.lifecycle !== "ativo" ? "Uma Pasta arquivada ou na lixeira não organiza sprints." : undefined)
  );
}

const tarefasAbertas = (n: number) => contagem(n, "Tarefa aberta", "Tarefas abertas");

/** As sprints da Pasta que quem olha alcança (B38a: a sprint privada que ele não alcança não aparece), na ordem do período. */
export function sprintsVisiveis(state: DataState, memberId: string, folderId: string): List[] {
  return sprintsOf(state, folderId).filter((l) => memberReachesContainer(state, memberId, "list", l.id));
}

/**
 * A sprint que recebe o que ficou aberto ao fechar `aFechar`: a MESMA regra de `closeSprint` no domínio
 * (a primeira ativa, datada, que começa depois desta). Uma Lista sem período nunca é a seguinte, e duas
 * sprints que começam no mesmo dia não se recebem. Sem nenhuma, o domínio cria a próxima ao fechar.
 */
export function proximaSprint(sprints: readonly List[], aFechar: List): List | undefined {
  const inicio = aFechar.plannedPeriod?.start ?? "";
  return sprints.find(
    (l) => l.id !== aFechar.id && l.lifecycle === "ativo" && l.plannedPeriod?.start !== undefined && l.plannedPeriod.start > inicio,
  );
}

/** "Habilitar sprints…": a duração de cada sprint, num diálogo aberto pelo ⋯ da Pasta. */
export function HabilitarSprintsDialog({
  folder,
  open,
  onClose,
  report,
}: {
  readonly folder: Folder;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly report: Report;
}) {
  const run = useRun();
  const { memberId } = useSession();
  const state = useData((data) => data);
  const [cadencia, setCadencia] = useState("14");
  const cadenciaNumero = Number(cadencia);
  const cadenciaValida = Number.isInteger(cadenciaNumero) && cadenciaNumero >= 1 && cadenciaNumero <= 90;
  const bloqueio = recusaDeSprints(state, memberId, folder);
  return (
    <ConfirmDialog
      modo="confirmacao"
      open={open}
      title="Habilitar sprints nesta Pasta?"
      description="Com sprints, as Listas desta Pasta viram períodos em sequência. Ao fechar uma sprint, o que ficou aberto passa para a próxima."
      confirmLabel="Habilitar sprints"
      {...(bloqueio ? { confirmDisabledReason: bloqueio } : !cadenciaValida ? { confirmDisabledReason: "A duração vai de 1 a 90 dias." } : {})}
      onConfirm={() => {
        report(run((data, me) => enableSprints(data, me, folder.id, cadenciaNumero)), `Sprints habilitadas: cada sprint dura ${cadenciaNumero} ${cadenciaNumero === 1 ? "dia" : "dias"}.`);
        onClose();
      }}
      onCancel={onClose}
    >
      <Field label="Duração de cada sprint (dias)" hint="De 1 a 90 dias.">
        {(id) => <TextInput id={id} value={cadencia} onChange={setCadencia} type="number" />}
      </Field>
    </ConfirmDialog>
  );
}

/**
 * "Fechar sprint…" no ⋯ de cada sprint ativa da régua, e a confirmação que ele abre (a tela a renderiza
 * fora do cabeçalho). A confirmação diz para onde vão as abertas pela regra do domínio (`proximaSprint`).
 */
export function useFechamentoDeSprint({
  folder,
  report,
  aoFechada,
}: {
  readonly folder: Folder;
  readonly report: Report;
  /** A sprint fechou: quem chama devolve o foco (o ⋯ dela some com ela fechada). */
  readonly aoFechada?: (listId: string) => void;
}): { readonly itemFechar: (list: List) => ItemDeMenu; readonly dialogo: ReactNode } {
  const run = useRun();
  const { memberId } = useSession();
  const state = useData((data) => data);
  const [fechando, setFechando] = useState<string | null>(null);

  const bloqueio = recusaDeSprints(state, memberId, folder);
  const sprints = sprintsVisiveis(state, memberId, folder.id);
  const aFechar = sprints.find((l) => l.id === fechando);
  const proxima = aFechar ? proximaSprint(sprints, aFechar) : undefined;
  // D-18-06: o "abertas" da sprint vem do servidor (`GET /listas/contagens`), nunca de `state.tasks`; só se pede com a confirmação aberta,
  // e sem a resposta não há número (nunca um 0 inventado: a frase fala das Tarefas abertas sem contá-las).
  const contagens = useContagensDasListas({ pausado: fechando === null });
  const abertas = aFechar ? contagens?.[aFechar.id]?.abertas : undefined;

  const itemFechar = (list: List): ItemDeMenu => ({
    label: "Fechar sprint…",
    icone: CalendarCheck,
    onSelect: () => setFechando(list.id),
    ...(bloqueio ? { disabledReason: bloqueio } : {}),
  });

  const dialogo = (
    <ConfirmDialog
      open={fechando !== null}
      title={`Fechar a sprint “${aFechar?.name ?? ""}”?`}
      description={`${
        abertas === 0
          ? "Nenhuma Tarefa aberta fica para trás."
          : `${abertas === undefined ? "As Tarefas abertas" : tarefasAbertas(abertas)} ${abertas === 1 ? "vai" : "vão"} para ${proxima ? `“${proxima.name}”` : "a próxima sprint"}, e cada uma ganha um Registro.`
      } ${proxima ? "" : "A próxima sprint ainda não existe: ela é criada agora. "}A sprint fica fechada, só para consulta.`}
      confirmLabel="Fechar sprint"
      destructive
      onConfirm={() => {
        const alvo = fechando;
        setFechando(null);
        if (!alvo) return;
        const result = run((data, me) => closeSprint(data, me, alvo));
        report(
          result,
          result.ok
            ? `Sprint fechada: ${contagem(result.value.moved, "Tarefa movida", "Tarefas movidas")} para ${state.lists.find((l) => l.id === result.value.nextListId)?.name ?? "a próxima"}.`
            : "",
        );
        if (result.ok) aoFechada?.(alvo);
      }}
      onCancel={() => setFechando(null)}
    />
  );

  return { itemFechar, dialogo };
}

/** O MODO sprints da Pasta, na coluna lateral: a duração, "Nova sprint" e "Desabilitar sprints". */
export function SprintPanel({
  folder,
  report,
  aoDesabilitado,
}: {
  readonly folder: Folder;
  readonly report: Report;
  /** As sprints foram desabilitadas: o painel sai da tela, e quem chama devolve o foco. */
  readonly aoDesabilitado?: () => void;
}) {
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const state = useData((data) => data);
  const [desligando, setDesligando] = useState(false);

  const bloqueio = recusaDeSprints(state, memberId, folder);

  // Sem sprints, nada aqui: habilitar mora no ⋯ da Pasta.
  if (!folder.sprint) return null;

  return (
    <Painel>
      <CabecalhoDePainel titulo="Sprints" contagem={`${folder.sprint.cadenceDays} ${folder.sprint.cadenceDays === 1 ? "dia" : "dias"}`} />
      <div className="grid gap-3 p-3">
        <ConfirmDialog
          open={desligando}
          title="Desabilitar sprints nesta Pasta?"
          description="As Listas continuam como estão, com os períodos que já têm; a Pasta só deixa de criar e fechar sprints."
          confirmLabel="Desabilitar"
          destructive
          onConfirm={() => {
            const result = run((data, me) => disableSprints(data, me, folder.id));
            report(result, "Sprints desabilitadas.");
            setDesligando(false);
            if (result.ok) aoDesabilitado?.();
          }}
          onCancel={() => setDesligando(false)}
        />

        <p className="app-base" style={{ color: "var(--texto-3)" }}>
          A próxima sprint começa no dia seguinte ao fim da última. Cada sprint fica na régua “Sprints” desta Pasta, com o ⋯ para fechar.
        </p>
        <span className="grid gap-2">
          <Button
            full
            onClick={() => {
              const result = run((data, me) => createNextSprint(data, me, folder.id));
              report(
                result,
                result.ok
                  ? `${result.value.name} criada: ${fmt.civilDate(result.value.plannedPeriod?.start ?? "")} a ${fmt.civilDate(result.value.plannedPeriod?.end ?? "")}.`
                  : "",
              );
            }}
            disabled={bloqueio !== undefined}
            disabledReason={bloqueio ?? ""}
          >
            Nova sprint
          </Button>
          <Button variant="ghost" full onClick={() => setDesligando(true)} disabled={bloqueio !== undefined} disabledReason={bloqueio ?? ""}>
            Desabilitar sprints
          </Button>
        </span>
      </div>
    </Painel>
  );
}
