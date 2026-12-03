"use client";

/**
 * Editores da configuração de um contêiner (Fase 1): Conjunto de Status,
 * Definições de Campo e Tipos de Tarefa. Cada controle chama uma operação e
 * devolve o resultado ao chamador, que avisa. O que a operação recusaria, a
 * tela desliga com o motivo — o clique nunca é o primeiro a saber.
 */

import { ArrowDown, ArrowUp, ListChecks, Pencil, Plus, Trash2, UserCheck } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useData, useFatiasCarregadas, useRun, useSession } from "@/dados/store";
import { useUsosDaConfiguracao } from "@/dados/tarefas/consultas-raras";
import {
  addStatus,
  archiveFieldDefinition,
  createFieldDefinition,
  createTaskType,
  inheritStatusSet,
  overrideStatusSet,
  removeStatus,
  removeTaskType,
  reorderStatuses,
  setContainerFeature,
  updateFieldDefinition,
  updateStatus,
  updateTaskType,
  usarCampoHerdado,
} from "@n1/dominio/operations";
import { blockedAbove } from "@n1/dominio/operations/configuration";
import { containerAdminRefusal, containerPath, effectiveContainerConfig, effectiveListConfig } from "@n1/dominio/derive";
import { FIELD_TYPE_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { RequisitosDoStatusDialog } from "@/features/estrutura/requisitos-do-status-dialog";
import { ActionMenu, Button, ConfirmDialog, contagem, EmptyState, Esqueleto, Field, formatarNumero, Icone, MultiSelect, Segmentos, Select, TextInput, TextoTruncado, Toggle } from "@/features/shell/ui";
import type { DataState, OperationResult } from "@n1/dominio/state";
import type { EnabledFeatures, FieldDefinition, FieldRequirement, FieldType, StatusCategory, StatusSet } from "@n1/dominio/types";

type Report = (result: OperationResult<unknown>, message: string) => void;
type ContainerType = "space" | "folder" | "list";

const CATEGORIAS: readonly StatusCategory[] = ["naoIniciado", "emAndamento", "concluido", "fechado"];
// POSC-08 — `file` entra na lista: antes só os Campos do Financeiro (do seed)
// eram de arquivo, e ninguém criava um pela tela.
const TIPOS: readonly FieldType[] = [
  "text", "longText", "number", "currency", "percent", "date", "dateTime",
  "singleSelect", "multiSelect", "checkbox", "person", "phone", "email", "url", "file",
];

/** Quem pode configurar ESTE contêiner: a tela desliga o que a operação recusaria. */
export function useMayConfigure(containerType: ContainerType, containerId: string): string | undefined {
  const { memberId } = useSession();
  const state = useData((data) => data);
  return containerAdminRefusal(state, memberId, containerType, containerId);
}

/** B25 — um ancestral pode bloquear o aspecto: a tela desliga o controle com a mesma frase da operação. */
function useBlockedAbove(containerType: ContainerType, containerId: string, aspect: Parameters<typeof blockedAbove>[3]): string | undefined {
  const state = useData((data) => data);
  return blockedAbove(state, containerType, containerId, aspect);
}

export function ReadOnlyNote({ reason }: { readonly reason: string | undefined }) {
  if (!reason) return null;
  return (
    <p
      className="app-sm rounded-[var(--r-controle)] px-3 py-2"
      style={{ background: "var(--superficie-2)", border: "1px solid var(--linha)", color: "var(--texto-3)" }}
    >
      Somente leitura: {reason}
    </p>
  );
}

/** A área de texto é o `.campo` do sistema: `textarea.campo` solta a altura. */
const TEXTAREA = "campo";

/* ───────────────────────────── Status ────────────────────────────── */

export function StatusSetEditor({
  containerType,
  containerId,
  own,
  set,
  definedAtName,
  report,
}: {
  readonly containerType: ContainerType;
  readonly containerId: string;
  /** Este contêiner define o Conjunto (pode editar) ou só o herda. */
  readonly own: boolean;
  readonly set: StatusSet;
  readonly definedAtName: string;
  readonly report: Report;
}) {
  const run = useRun();
  const state = useData((data) => data);
  // Quantas Tarefas estão em cada Status vem do servidor (`GET /tarefas/usos`, 18-18); `undefined` até chegar.
  const usos = useUsosDaConfiguracao();
  const bloqueio = useMayConfigure(containerType, containerId);
  const bloqueadoAcima = useBlockedAbove(containerType, containerId, "statusSet");
  const ids = useId();
  const [novo, setNovo] = useState({ name: "", color: "#7c3aed", category: "emAndamento" as StatusCategory });
  const [removendo, setRemovendo] = useState<string | null>(null);
  const [destino, setDestino] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [nomeEditado, setNomeEditado] = useState("");
  const [confirmando, setConfirmando] = useState<"sobrescrever" | "herdar" | null>(null);
  // "Quem pode mover para cá" (`entryAllowedMemberIds`): o Status em edição, e o rascunho.
  const [regraDe, setRegraDe] = useState<string | null>(null);
  const [quemMove, setQuemMove] = useState<"qualquer" | "escolhidos">("qualquer");
  const [escolhidos, setEscolhidos] = useState<readonly string[]>([]);
  // RELO-04 — "Requisitos de entrada e saída": o Status em edição.
  const [requisitosDe, setRequisitosDe] = useState<string | null>(null);
  // Segunda passada (U-267): o "Renomear" em linha abre com o foco no Nome e, fechado, devolve o foco ao ⋯ do Status.
  useFocoDoEditorEmLinha(editando);
  /*
    Terceira passada · P3-7 (U-266): Sobrescrever troca o ramo herdado pelo próprio (o "Sobrescrever aqui" sai), Remover
    tira o Status cujo ⋯ abriu o diálogo e Voltar a herdar tira o ramo próprio com o botão: nos três o diálogo devolvia o
    foco a um nó que saiu e ele caía no `<body>`. O pedido é atendido num efeito, que roda depois de o diálogo devolver o
    dele (o molde da página da Pasta): o ⋯ do primeiro Status, o ⋯ do vizinho do que saiu (o seguinte, ou o anterior se
    era o último) ou o "Sobrescrever aqui". Só depois de um gesto que deu certo.
  */
  const raiz = useRef<HTMLDivElement>(null);
  const sobrescreverAqui = useRef<HTMLButtonElement>(null);
  const [pedidoDeFoco, setPedidoDeFoco] = useState<{ readonly alvo: "primeiro" | "sobrescrever" | { readonly statusId: string } } | null>(null);
  useEffect(() => {
    if (!pedidoDeFoco) return;
    const { alvo } = pedidoDeFoco;
    const menuDe = (seletor: string) => raiz.current?.querySelector<HTMLElement>(`${seletor} button[aria-haspopup="menu"]`);
    const no = alvo === "sobrescrever" ? sobrescreverAqui.current : alvo === "primeiro" ? menuDe("[data-menu-do-item]") : menuDe(`[data-menu-do-item="${alvo.statusId}"]`);
    no?.focus();
  }, [pedidoDeFoco]);

  const definicoes = [...set.definitions].sort((a, b) => a.order - b.order);
  const membros = state.members.filter((m) => m.state !== "removido");
  // A palavra do nível, para as frases não falarem em "contêiner" (WP4, escritor-A-38).
  const nivel =
    containerType === "space"
      ? { este: "Este Espaço" }
      : containerType === "list"
        ? { este: "Esta Lista" }
        : { este: state.folders.find((f) => f.id === containerId)?.parentType === "folder" ? "Esta Subpasta" : "Esta Pasta" };
  const abrirRegra = (statusId: string) => {
    const atuais = definicoes.find((d) => d.id === statusId)?.entryAllowedMemberIds ?? [];
    setQuemMove(atuais.length > 0 ? "escolhidos" : "qualquer");
    // Quem não é Membro não volta ao rascunho: salvar tira da regra.
    setEscolhidos(atuais.filter((id) => membros.some((m) => m.id === id)));
    setRegraDe(statusId);
  };
  // Só as Tarefas das Listas que consomem ESTE Conjunto: uma cópia sobrescrita
  // abaixo preserva os ids, e contá-la aqui inflaria o número.
  const listasDoConjunto = new Set(state.lists.filter((l) => effectiveListConfig(state, l.id)?.statusSet.id === set.id).map((l) => l.id));
  const tarefasEm: Record<string, number> | undefined =
    usos === undefined
      ? undefined
      : [...listasDoConjunto].reduce<Record<string, number>>((acc, listId) => {
          for (const [statusId, quantas] of Object.entries(usos.statusPorLista[listId] ?? {})) acc[statusId] = (acc[statusId] ?? 0) + quantas;
          return acc;
        }, {});

  const mover = (statusId: string, delta: -1 | 1) => {
    const ordem = definicoes.map((d) => d.id);
    const i = ordem.indexOf(statusId);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ordem.length) return;
    [ordem[i], ordem[j]] = [ordem[j] as string, ordem[i] as string];
    report(run((data, me) => reorderStatuses(data, me, containerType, containerId, ordem)), "Ordem dos Status alterada.");
  };

  /** RN-ESP-05 — remover o último "não iniciado" ou "fechado" é recusado; a tela avisa antes. */
  const motivoParaNaoRemover = (category: StatusCategory): string | undefined => {
    if (category !== "naoIniciado" && category !== "fechado") return undefined;
    const restam = definicoes.filter((d) => d.category === category).length;
    return restam <= 1 ? `O Conjunto precisa de ao menos um Status “${STATUS_CATEGORY_LABEL[category] ?? category}”.` : undefined;
  };

  const dialogoDeModo =
    confirmando === "sobrescrever" ? (
      <ConfirmDialog
        open
        title="Ter Status próprios aqui?"
        description={`${nivel.este} passa a ter os próprios Status, começando como cópia dos de ${definedAtName}. As Tarefas não mudam de Status. Mudanças feitas em ${definedAtName} deixam de chegar aqui; dá para voltar a herdar enquanto toda Tarefa couber nos Status herdados.`}
        confirmLabel="Sobrescrever"
        onConfirm={() => {
          if (containerType !== "space") {
            const resultado = run((data, me) => overrideStatusSet(data, me, containerType, containerId));
            report(resultado, "Agora este nível tem Status próprios.");
            if (resultado.ok) setPedidoDeFoco({ alvo: "primeiro" });
          }
          setConfirmando(null);
        }}
        onCancel={() => setConfirmando(null)}
      />
    ) : confirmando === "herdar" ? (
      <ConfirmDialog
        open
        // Terceira passada · P3-7 (U-266): a pergunta fala como o aviso ("Voltou a herdar os Status de cima."), sem "Conjunto".
        title="Voltar a herdar os Status de cima?"
        description={`Os Status definidos aqui deixam de existir e ${nivel.este.toLocaleLowerCase("pt-BR")} volta a seguir os de cima. Só é possível enquanto toda Tarefa abaixo estiver num Status que também existe nos de cima.`}
        confirmLabel="Voltar a herdar"
        destructive
        onConfirm={() => {
          if (containerType !== "space") {
            const resultado = run((data, me) => inheritStatusSet(data, me, containerType, containerId));
            report(resultado, "Voltou a herdar os Status de cima.");
            if (resultado.ok) setPedidoDeFoco({ alvo: "sobrescrever" });
          }
          setConfirmando(null);
        }}
        onCancel={() => setConfirmando(null)}
      />
    ) : null;

  if (!own) {
    // A aba mostra QUAIS Status valem aqui, só leitura (WP4, escritor-A-14): sem isso, era preciso
    // abrir o nível de cima para saber.
    return (
      <div ref={raiz} className="grid gap-3">
        {dialogoDeModo}
        <p className="app-base" style={{ color: "var(--texto-3)" }}>
          {nivel.este} usa os Status de {definedAtName}. Para ter Status próprios, sobrescreva aqui: começa como cópia destes, e as Tarefas
          não mudam de Status.
        </p>
        {containerType !== "space" ? (
          <span>
            <Button
              ref={sobrescreverAqui}
              onClick={() => setConfirmando("sobrescrever")}
              disabled={(bloqueio ?? bloqueadoAcima) !== undefined}
              disabledReason={bloqueio ?? bloqueadoAcima ?? ""}
            >
              Sobrescrever aqui
            </Button>
          </span>
        ) : null}
        <ul className="pilha-solta" aria-label={`Status de ${definedAtName}`}>
          {definicoes.map((definition) => (
            <li key={definition.id} className="item-solto" data-estatico="true" style={{ paddingBlock: "var(--e-2)" }}>
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: definition.color }} />
              <span className="app-base min-w-0 flex-1 truncate" title={definition.name} style={{ color: "var(--texto)" }}>
                {definition.name}
              </span>
              <span className="app-sm app-numero shrink-0" style={{ color: "var(--texto-3)" }}>
                {STATUS_CATEGORY_LABEL[definition.category] ?? definition.category}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const aRemover = definicoes.find((d) => d.id === removendo);
  const emUso = aRemover ? (tarefasEm?.[aRemover.id] ?? 0) : 0;
  const conferindoOUso = tarefasEm === undefined;
  const emRegra = definicoes.find((d) => d.id === regraDe);
  const foraDoEspaco = (emRegra?.entryAllowedMemberIds ?? []).filter((id) => !membros.some((m) => m.id === id));

  return (
    <div ref={raiz} className="grid gap-3">
      {dialogoDeModo}
      <ReadOnlyNote reason={bloqueio} />
      {/* Terceira passada · P3-6 (U-021, decisão do plano, para o dono vetar): criar mora no topo da aba, depois da nota de
          somente leitura, como o "Novo Campo neste nível" e o "Novo Tipo de Tarefa neste nível": no fim da lista, com
          muitos itens, o gesto ficava a telas de distância do topo. O formulário e o bloqueio são os de antes. */}
      <form
        className="grid gap-2 rounded-[var(--r-controle)] border border-dashed border-[var(--linha-forte)] p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          const result = run((data, me) => addStatus(data, me, containerType, containerId, novo));
          report(result, "Status criado.");
          if (result.ok) setNovo({ ...novo, name: "" });
        }}
      >
        <Field label="Novo Status">
          {(id) => <TextInput id={id} value={novo.name} onChange={(name) => setNovo({ ...novo, name })} placeholder="Ex.: Em revisão" disabled={bloqueio !== undefined} />}
        </Field>
        <Field label="Categoria">
          {(id) => (
            <Select
              id={id}
              value={novo.category}
              onChange={(category) => setNovo({ ...novo, category: category as StatusCategory })}
              options={CATEGORIAS.map((c) => ({ value: c, label: STATUS_CATEGORY_LABEL[c] ?? c }))}
              disabled={bloqueio !== undefined}
            />
          )}
        </Field>
        <Field label="Cor">
          {(id) => (
            <input
              id={id}
              type="color"
              value={novo.color}
              disabled={bloqueio !== undefined}
              title={bloqueio ?? "Cor do novo Status"}
              onChange={(event) => setNovo({ ...novo, color: event.target.value })}
              className="h-[var(--controle-h)] w-12 cursor-pointer rounded-[var(--r-controle)] border border-[var(--linha-forte)] bg-transparent p-0.5 disabled:cursor-not-allowed disabled:opacity-45"
            />
          )}
        </Field>
        <Button
          type="submit"
          variant="primary"
          icon={<Icone de={Plus} tamanho="sm" />}
          disabled={novo.name.trim() === "" || bloqueio !== undefined}
          disabledReason={bloqueio ?? "Dê um nome ao Status."}
        >
          Adicionar
        </Button>
      </form>
      <ConfirmDialog
        modo="confirmacao"
        open={removendo !== null}
        title={`Remover o Status “${aRemover?.name ?? ""}”?`}
        description={
          conferindoOUso
            ? "Conferindo o uso…"
            : emUso > 0
              ? `${emUso === 1 ? "1 Tarefa está nele e precisa" : `${formatarNumero(emUso)} Tarefas estão nele e precisam`} de um destino. Cada uma ganha um Registro de Atividade.`
              : "Nenhuma Tarefa está neste Status."
        }
        confirmLabel="Remover"
        destructive
        {...(conferindoOUso
          ? { confirmDisabledReason: "Conferindo o uso…" }
          : emUso > 0 && destino === ""
            ? { confirmDisabledReason: "Escolha o Status de destino." }
            : {})}
        onConfirm={() => {
          if (aRemover) {
            // U-266: o vizinho é calculado ANTES de remover (o seguinte, ou o anterior se era o último).
            const indice = definicoes.findIndex((d) => d.id === aRemover.id);
            const vizinho = definicoes[indice + 1] ?? definicoes[indice - 1];
            const resultado = run((data, me) => removeStatus(data, me, containerType, containerId, aRemover.id, destino || undefined));
            report(resultado, "Status removido.");
            if (resultado.ok && vizinho) setPedidoDeFoco({ alvo: { statusId: vizinho.id } });
          }
          setRemovendo(null);
          setDestino("");
        }}
        onCancel={() => {
          setRemovendo(null);
          setDestino("");
        }}
      >
        {emUso > 0 ? (
          <Field label="Mover as Tarefas para">
            {(id) => (
              <Select
                id={id}
                value={destino}
                onChange={setDestino}
                placeholder="Escolher"
                options={definicoes.filter((d) => d.id !== removendo).map((d) => ({ value: d.id, label: d.name }))}
              />
            )}
          </Field>
        ) : null}
      </ConfirmDialog>
      <RequisitosDoStatusDialog
        containerType={containerType}
        containerId={containerId}
        definition={definicoes.find((d) => d.id === requisitosDe)}
        definicoes={definicoes}
        open={requisitosDe !== null}
        onClose={() => setRequisitosDe(null)}
        report={report}
      />
      <ConfirmDialog
        modo="formulario"
        open={regraDe !== null}
        title={`Quem pode mover para “${emRegra?.name ?? ""}”?`}
        description="Qualquer pessoa que edita as Tarefas, ou só as pessoas escolhidas. Para quem não pode, a opção aparece desligada, com o motivo."
        confirmLabel="Salvar"
        {...(quemMove === "escolhidos" && escolhidos.length === 0
          ? { confirmDisabledReason: "Escolha ao menos uma pessoa, ou deixe qualquer pessoa mover." }
          : {})}
        onConfirm={() => {
          if (emRegra) {
            report(
              run((data, me) =>
                updateStatus(data, me, containerType, containerId, emRegra.id, {
                  entryAllowedMemberIds: quemMove === "qualquer" ? [] : escolhidos,
                }),
              ),
              "Regra do Status alterada.",
            );
          }
          setRegraDe(null);
        }}
        onCancel={() => setRegraDe(null)}
      >
        <div className="grid gap-3">
          <Segmentos
            rotulo="Quem pode mover"
            opcoes={[
              { valor: "qualquer", rotulo: "Qualquer pessoa" },
              { valor: "escolhidos", rotulo: "Só estas pessoas" },
            ]}
            valor={quemMove}
            aoTrocar={setQuemMove}
          />
          {quemMove === "escolhidos" ? (
            <Field label="Pessoas">
              {(id) => (
                <MultiSelect
                  id={id}
                  values={escolhidos}
                  onChange={setEscolhidos}
                  options={membros.map((m) => ({ value: m.id, label: m.displayName }))}
                />
              )}
            </Field>
          ) : null}
          {foraDoEspaco.length > 0 ? (
            <p className="app-sm" style={{ color: "var(--texto-3)" }}>
              {foraDoEspaco.join(", ")} {foraDoEspaco.length === 1 ? "não é Membro" : "não são Membros"} deste Espaço de Trabalho
              e sai da regra ao salvar.
            </p>
          ) : null}
        </div>
      </ConfirmDialog>

      <ul className="pilha-solta">
        {definicoes.map((definition, indice) => {
          const naoRemove = motivoParaNaoRemover(definition.category);
          return (
            <li key={definition.id} className="item-solto flex-wrap" data-estatico="true" data-menu-do-item={definition.id} style={{ paddingBlock: "var(--e-2)" }}>
              <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: definition.color }} />
              {editando === definition.id ? (
                <form
                  className="flex min-w-0 flex-1 items-center gap-2"
                  data-editor-do-item={definition.id}
                  onSubmit={(event) => {
                    event.preventDefault();
                    const result = run((data, me) => updateStatus(data, me, containerType, containerId, definition.id, { name: nomeEditado }));
                    report(result, "Status renomeado.");
                    // Recusado, o nome fica no campo para corrigir; só a gravação fecha.
                    if (result.ok) setEditando(null);
                  }}
                >
                  <span className="min-w-0 flex-1">
                    <label htmlFor={`${ids}-nome-${definition.id}`} className="sr-only">
                      Nome do Status
                    </label>
                    <TextInput id={`${ids}-nome-${definition.id}`} value={nomeEditado} onChange={setNomeEditado} placeholder="Nome do Status" />
                  </span>
                  {/* Segunda passada (U-267): a mesma ordem dos editores de Campo e de Tipo e dos diálogos. */}
                  <Button onClick={() => setEditando(null)}>Cancelar</Button>
                  <Button type="submit" variant="primary" disabled={nomeEditado.trim() === ""} disabledReason="Dê um nome ao Status.">
                    Salvar
                  </Button>
                </form>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <TextoTruncado className="app-base" style={{ color: "var(--texto)" }}>
                      {definition.name}
                    </TextoTruncado>
                    {(() => {
                      const requisito = (r: FieldRequirement) =>
                        (r.label ?? (r.attribute ? (r.attribute === "dueDate" ? "Data de vencimento" : r.attribute) : state.fieldDefinitions.find((d) => d.id === r.definitionId)?.name ?? r.definitionId)) +
                        (r.positive ? " > 0" : "") +
                        (r.whenDefinitionId ? ` (se ${state.fieldDefinitions.find((d) => d.id === r.whenDefinitionId)?.name ?? ""} = ${r.whenValue ?? ""})` : "");
                      const regras = [
                        definition.exitRequirements?.length ? `Sair exige: ${definition.exitRequirements.map(requisito).join(", ")}` : "",
                        definition.entryRequirements?.length ? `Entrar exige: ${definition.entryRequirements.map(requisito).join(", ")}` : "",
                        definition.entryFromStatusIds?.length ? `Só vindo de: ${definition.entryFromStatusIds.map((id) => definicoes.find((d) => d.id === id)?.name ?? id).join(", ")}` : "",
                        definition.entryAllowedMemberIds?.length ? `Só entra por: ${definition.entryAllowedMemberIds.map((id) => state.members.find((m) => m.id === id)?.displayName ?? id).join(", ")}` : "",
                      ].filter(Boolean);
                      return regras.length > 0 ? <span className="app-meta block">{regras.join(" · ")}</span> : null;
                    })()}
                  </span>
                  <span className="app-sm app-numero shrink-0" style={{ color: "var(--texto-3)" }}>
                    {STATUS_CATEGORY_LABEL[definition.category] ?? definition.category}
                    {tarefasEm?.[definition.id] ? ` · ${contagem(tarefasEm[definition.id] ?? 0, "Tarefa", "Tarefas")}` : ""}
                  </span>
                  <label className="sr-only" htmlFor={`${ids}-cor-${definition.id}`}>
                    Cor de {definition.name}
                  </label>
                  <input
                    id={`${ids}-cor-${definition.id}`}
                    type="color"
                    value={definition.color}
                    disabled={bloqueio !== undefined}
                    title={bloqueio ?? `Cor de ${definition.name}`}
                    onChange={(event) =>
                      report(
                        run((data, me) => updateStatus(data, me, containerType, containerId, definition.id, { color: event.target.value })),
                        "Cor do Status alterada.",
                      )
                    }
                    className="size-7 cursor-pointer rounded-[var(--r-caixa)] border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-45"
                  />
                  {/* Subir e Descer moram no ⋯ (WP4, trabalho-36): ordenar é raro, e as duas setas
                      sempre à vista eram mais controles do que conteúdo na linha. Todo item tem ícone
                      (os rótulos alinham), e o Remover vem depois do separador das destrutivas. */}
                  <ActionMenu
                    label={`Ações de ${definition.name}`}
                    items={[
                      {
                        label: "Renomear",
                        icone: Pencil,
                        onSelect: () => {
                          setNomeEditado(definition.name);
                          setEditando(definition.id);
                        },
                        ...(bloqueio ? { disabledReason: bloqueio } : {}),
                      },
                      {
                        label: "Subir",
                        icone: ArrowUp,
                        onSelect: () => mover(definition.id, -1),
                        ...((bloqueio ?? (indice === 0 ? "Já é o primeiro." : undefined)) ? { disabledReason: bloqueio ?? "Já é o primeiro." } : {}),
                      },
                      {
                        label: "Descer",
                        icone: ArrowDown,
                        onSelect: () => mover(definition.id, 1),
                        ...((bloqueio ?? (indice === definicoes.length - 1 ? "Já é o último." : undefined)) ? { disabledReason: bloqueio ?? "Já é o último." } : {}),
                      },
                      {
                        label: "Quem pode mover para cá",
                        icone: UserCheck,
                        onSelect: () => abrirRegra(definition.id),
                        ...(bloqueio ? { disabledReason: bloqueio } : {}),
                      },
                      {
                        label: "Requisitos de entrada e saída",
                        icone: ListChecks,
                        onSelect: () => setRequisitosDe(definition.id),
                        ...(bloqueio ? { disabledReason: bloqueio } : {}),
                      },
                      {
                        label: "Remover",
                        icone: Trash2,
                        destructive: true,
                        separador: true,
                        onSelect: () => setRemovendo(definition.id),
                        ...(bloqueio ?? naoRemove ? { disabledReason: bloqueio ?? naoRemove ?? "" } : {}),
                      },
                    ]}
                  />
                </>
              )}
            </li>
          );
        })}
      </ul>

      {containerType !== "space" ? (
        <span>
          <Button onClick={() => setConfirmando("herdar")} disabled={bloqueio !== undefined} disabledReason={bloqueio ?? ""}>
            Voltar a herdar
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── Campos ────────────────────────────── */

/**
 * Segunda passada (U-267) — o editor em linha de um item (Status, Campo, Tipo de Tarefa) abre com o foco e a seleção
 * no Nome (abria com o foco no `<body>`, e quem usa teclado recomeçava a página) e, fechado por Cancelar ou
 * Salvar, devolve o foco ao ⋯ do item, que volta à linha no lugar do editor. O editor leva
 * `data-editor-do-item` e a linha, `data-menu-do-item`.
 */
function useFocoDoEditorEmLinha(editando: string | null): void {
  const anterior = useRef<string | null>(null);
  useEffect(() => {
    const antes = anterior.current;
    anterior.current = editando;
    if (editando !== null && editando !== antes) {
      const campo = document.querySelector<HTMLInputElement>(`[data-editor-do-item="${editando}"] input`);
      campo?.focus();
      campo?.select();
    } else if (editando === null && antes !== null) {
      document.querySelector<HTMLElement>(`[data-menu-do-item="${antes}"] button[aria-haspopup="menu"]`)?.focus();
    }
  }, [editando]);
}

const CAMPO_VAZIO = { name: "", type: "text" as FieldType, options: "", required: false, description: "" };

export function FieldDefinitionsEditor({
  containerType,
  containerId,
  report,
}: {
  readonly containerType: ContainerType;
  readonly containerId: string;
  readonly report: Report;
}) {
  const run = useRun();
  const state = useData((data) => data);
  // `GET /tarefas/usos` (18-18): quantas Tarefas guardam valor do Campo; `undefined` até chegar. Só pede com o diálogo de arquivar aberto.
  const [arquivando, setArquivando] = useState<string | null>(null);
  const usos = useUsosDaConfiguracao({ pausado: arquivando === null });
  const bloqueio = useMayConfigure(containerType, containerId);
  const bloqueadoAcima = useBlockedAbove(containerType, containerId, "fieldDefinitions");
  const [aberto, setAberto] = useState(false);
  const [novo, setNovo] = useState(CAMPO_VAZIO);
  const [editando, setEditando] = useState<string | null>(null);
  const [edicao, setEdicao] = useState({ name: "", description: "", options: "" });
  const ids = useId();
  useFocoDoEditorEmLinha(editando);

  const proprias = state.fieldDefinitions.filter(
    (d) => d.target === "task" && d.lifecycle === "ativo" && d.definedAtType === containerType && d.definedAtId === containerId,
  );
  // Os de cima moram em "Campos herdados", logo abaixo: o vazio daqui aponta para lá em vez de repetir a lista.
  const acima = containerPath(state, containerType, containerId).slice(0, -1);
  const temHerdados = state.fieldDefinitions.some(
    (d) => d.target === "task" && d.lifecycle === "ativo" && d.definedAtId !== undefined && acima.some((n) => n.id === d.definedAtId),
  );
  const selecao = novo.type === "singleSelect" || novo.type === "multiSelect";
  const aArquivar = state.fieldDefinitions.find((d) => d.id === arquivando);
  const valoresDe = (definitionId: string): number | undefined => {
    if (usos === undefined) return undefined;
    const conta = usos.campos[definitionId];
    return conta === undefined ? 0 : conta.filled + conta.archived;
  };
  const valoresDoArquivando = valoresDe(arquivando ?? "");
  const separar = (texto: string) => texto.split(/[\n,]/).map((o) => o.trim()).filter(Boolean);

  const abrirEdicao = (definition: FieldDefinition) => {
    setEdicao({ name: definition.name, description: definition.description ?? "", options: (definition.options ?? []).join("\n") });
    setEditando(definition.id);
  };

  return (
    <div className="grid gap-3">
      <ConfirmDialog
        open={arquivando !== null}
        title={`Arquivar o Campo “${aArquivar?.name ?? ""}”?`}
        description={
          valoresDoArquivando === undefined
            ? "Conferindo o uso…"
            : `Ele some das Listas deste caminho; ${valoresDoArquivando === 1 ? "1 Tarefa preserva" : `${formatarNumero(valoresDoArquivando)} Tarefas preservam`} o valor gravado, só leitura. Dá para restaurá-lo depois em Configurações › Campos.`
        }
        confirmLabel="Arquivar"
        {...(valoresDoArquivando === undefined ? { confirmDisabledReason: "Conferindo o uso…" } : {})}
        destructive
        onConfirm={() => {
          if (arquivando) report(run((data, me) => archiveFieldDefinition(data, me, arquivando)), "Campo arquivado.");
          setArquivando(null);
        }}
        onCancel={() => setArquivando(null)}
      />

      <ReadOnlyNote reason={bloqueio} />

      {/* Terceira passada · P3-6 (U-021): o "Novo Campo neste nível" (e o formulário que ele abre) no topo da aba, logo
          embaixo da linha da contagem: depois da lista, com 21 Campos, ficava a uns 1.650 px do topo. O formulário e o
          bloqueio são os de antes; o Campo criado entra na lista, embaixo. */}
      {aberto ? (
        <form
          className="grid gap-2 rounded-[var(--r-controle)] border border-dashed border-[var(--linha-forte)] p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const result = run((data, me) =>
              createFieldDefinition(data, me, {
                name: novo.name,
                type: novo.type,
                ...(selecao ? { options: separar(novo.options) } : {}),
                required: novo.required,
                description: novo.description,
                definedAtType: containerType,
                definedAtId: containerId,
              }),
            );
            report(result, "Campo criado.");
            if (result.ok) {
              setNovo(CAMPO_VAZIO);
              setAberto(false);
            }
          }}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label="Nome">
              {(id) => <TextInput id={id} value={novo.name} onChange={(name) => setNovo({ ...novo, name })} placeholder="Ex.: Sprint" />}
            </Field>
            <Field label="Tipo">
              {(id) => (
                <Select
                  id={id}
                  value={novo.type}
                  onChange={(type) => setNovo({ ...novo, type: type as FieldType })}
                  options={TIPOS.map((t) => ({ value: t, label: FIELD_TYPE_LABEL[t] ?? t }))}
                />
              )}
            </Field>
          </div>
          {selecao ? (
            <Field label="Opções" hint="Uma por linha ou separadas por vírgula.">
              {(id) => <textarea id={id} value={novo.options} onChange={(event) => setNovo({ ...novo, options: event.target.value })} rows={3} className={TEXTAREA} />}
            </Field>
          ) : null}
          <Field label="Descrição" hint="A pergunta que o Campo responde. Aparece abaixo do rótulo na Tarefa.">
            {(id) => <TextInput id={id} value={novo.description} onChange={(description) => setNovo({ ...novo, description })} />}
          </Field>
          <label className="app-base flex items-center gap-2" style={{ color: "var(--texto)" }}>
            <input type="checkbox" checked={novo.required} onChange={(event) => setNovo({ ...novo, required: event.target.checked })} className="size-4 accent-[var(--acento)]" />
            Obrigatório
          </label>
          <span className="flex justify-end gap-2">
            <Button onClick={() => setAberto(false)}>Cancelar</Button>
            <Button
              type="submit"
              variant="primary"
              disabled={novo.name.trim() === "" || (selecao && separar(novo.options).length === 0)}
              disabledReason={novo.name.trim() === "" ? "Dê um nome ao Campo." : "Informe as opções."}
            >
              Criar Campo
            </Button>
          </span>
        </form>
      ) : (
        <span>
          <Button onClick={() => setAberto(true)} icon={<Icone de={Plus} tamanho="sm" />} disabled={(bloqueio ?? bloqueadoAcima) !== undefined} disabledReason={bloqueio ?? bloqueadoAcima ?? ""}>
            Novo Campo neste nível
          </Button>
        </span>
      )}

      {proprias.length === 0 ? (
        <EmptyState compact title="Nenhum Campo definido neste nível." hint={temHerdados ? "Os que vêm de cima estão em Campos herdados, logo abaixo." : "Campos criados num nível de cima também aparecem aqui."} />
      ) : (
        <ul className="pilha-solta">
          {proprias.map((definition) => {
            const deSelecao = definition.type === "singleSelect" || definition.type === "multiSelect";
            return (
              <li key={definition.id} className="item-solto" data-bloco="true" data-estatico="true" data-menu-do-item={definition.id}>
                {editando === definition.id ? (
                  <form
                    className="grid gap-2 py-1"
                    data-editor-do-item={definition.id}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const result = run((data, me) =>
                        updateFieldDefinition(data, me, definition.id, {
                          name: edicao.name,
                          description: edicao.description,
                          ...(deSelecao ? { options: separar(edicao.options) } : {}),
                        }),
                      );
                      report(result, "Campo atualizado.");
                      if (result.ok) setEditando(null);
                    }}
                  >
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field label="Nome">
                        {(id) => <TextInput id={id} value={edicao.name} onChange={(name) => setEdicao({ ...edicao, name })} />}
                      </Field>
                      <Field label="Descrição">
                        {(id) => <TextInput id={id} value={edicao.description} onChange={(description) => setEdicao({ ...edicao, description })} />}
                      </Field>
                    </div>
                    {deSelecao ? (
                      <Field label="Opções" hint="Uma por linha ou separadas por vírgula. Uma opção em uso em alguma Tarefa não pode sair.">
                        {(id) => (
                          <textarea id={id} value={edicao.options} onChange={(event) => setEdicao({ ...edicao, options: event.target.value })} rows={3} className={TEXTAREA} />
                        )}
                      </Field>
                    ) : null}
                    <span className="flex justify-end gap-2">
                      <Button onClick={() => setEditando(null)}>Cancelar</Button>
                      <Button
                        type="submit"
                        variant="primary"
                        disabled={edicao.name.trim() === "" || (deSelecao && separar(edicao.options).length === 0)}
                        disabledReason={edicao.name.trim() === "" ? "Dê um nome ao Campo." : "Informe ao menos uma opção."}
                      >
                        Salvar
                      </Button>
                    </span>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base" style={{ color: "var(--texto)" }}>
                        {definition.name}
                      </TextoTruncado>
                      <span className="app-meta block">
                        {FIELD_TYPE_LABEL[definition.type] ?? definition.type}
                        {definition.options?.length ? ` · ${definition.options.join(", ")}` : ""}
                        {definition.required ? " · obrigatório" : ""}
                      </span>
                    </span>
                    <span id={`${ids}-obrig-${definition.id}`} className="app-sm" style={{ color: "var(--texto-3)" }}>
                      Obrigatório
                    </span>
                    <span title={bloqueio ?? "Obrigatório"} className="inline-flex">
                      <Toggle
                        checked={definition.required}
                        onChange={(required) =>
                          report(run((data, me) => updateFieldDefinition(data, me, definition.id, { required })), "Campo atualizado.")
                        }
                        labelledBy={`${ids}-obrig-${definition.id}`}
                        {...(bloqueio ? { describedBy: `${ids}-bloqueio` } : {})}
                        disabled={bloqueio !== undefined}
                      />
                    </span>
                    <ActionMenu
                      label={`Ações de ${definition.name}`}
                      items={[
                        { label: "Editar", onSelect: () => abrirEdicao(definition), ...(bloqueio ? { disabledReason: bloqueio } : {}) },
                        { label: "Arquivar", destructive: true, onSelect: () => setArquivando(definition.id), ...(bloqueio ? { disabledReason: bloqueio } : {}) },
                      ]}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {bloqueio ? (
        <span id={`${ids}-bloqueio`} hidden>
          {bloqueio}
        </span>
      ) : null}

      <CamposHerdados containerType={containerType} containerId={containerId} report={report} />
    </div>
  );
}

/**
 * Checklist 1.1 — os Campos que chegam de cima (Espaço, Pasta) e se este
 * contêiner os usa. Desligar um tira o Campo daqui e de baixo (a Lista de
 * Solicitações não precisa dos de Contas a pagar com o mesmo nome); quem o
 * define continua com ele. Um Campo deixado de fora mais acima só volta lá.
 */
function CamposHerdados({ containerType, containerId, report }: { readonly containerType: ContainerType; readonly containerId: string; readonly report: Report }) {
  const run = useRun();
  const state = useData((data) => data);
  const { memberId } = useSession();
  const bloqueio = useMayConfigure(containerType, containerId);
  const caminho = containerPath(state, containerType, containerId);
  const acima = caminho.slice(0, -1);
  const usados = new Set(effectiveContainerConfig(state, containerType, containerId)?.fieldDefinitionIds ?? []);
  const container =
    containerType === "list"
      ? state.lists.find((l) => l.id === containerId)
      : containerType === "folder"
        ? state.folders.find((f) => f.id === containerId)
        : state.spaces.find((s) => s.id === containerId);
  const foraAqui = new Set(container?.camposHerdadosFora ?? []);
  const herdados = state.fieldDefinitions.filter(
    (d) => d.target === "task" && d.lifecycle === "ativo" && d.definedAtId !== undefined && acima.some((n) => n.id === d.definedAtId),
  );
  if (herdados.length === 0) return null;
  const nomeDoNivel = (id: string | undefined) =>
    state.spaces.find((s) => s.id === id)?.name ?? state.folders.find((f) => f.id === id)?.name ?? state.lists.find((l) => l.id === id)?.name ?? id ?? "";

  return (
    <section aria-labelledby={`herdados-${containerId}`} className="grid gap-2">
      <h3 id={`herdados-${containerId}`} className="rotulo">
        Campos herdados
      </h3>
      <ul className="pilha-solta">
        {herdados.map((definition) => {
          const usado = usados.has(definition.id);
          const foraAcima = !usado && !foraAqui.has(definition.id);
          // Só quem configura onde o Campo nasce o deixa de fora (a mesma regra do domínio).
          const naOrigem = definition.definedAtType ? containerAdminRefusal(state, memberId, definition.definedAtType, definition.definedAtId!) : undefined;
          const rotulo = `herdado-${definition.id}`;
          // Segunda passada (varredura do G4): a chave desligada diz por quê (a recusa de quem não configura a origem era muda).
          const motivoDoUso = bloqueio ?? naOrigem ?? (foraAcima ? "Deixado de fora num nível acima: volte a usá-lo lá primeiro." : undefined);
          return (
            <li key={definition.id} className="item-solto app-base flex flex-wrap items-center gap-2" data-estatico="true">
              <span className="min-w-0 flex-1">
                <span style={{ color: "var(--texto)" }}>{definition.name}</span>
                <span className="app-meta block">
                  {FIELD_TYPE_LABEL[definition.type] ?? definition.type} · de {nomeDoNivel(definition.definedAtId)}
                  {definition.required ? " · obrigatório" : ""}
                  {foraAcima ? " · deixado de fora mais acima" : ""}
                </span>
              </span>
              <span className="inline-flex items-center gap-2">
                <span title={motivoDoUso} className="inline-flex">
                  <Toggle
                    checked={usado}
                    onChange={(usar) =>
                      report(
                        run((data, me) => usarCampoHerdado(data, me, containerType, containerId, definition.id, usar)),
                        usar ? `“${definition.name}” volta a ser usado aqui.` : `“${definition.name}” deixa de ser usado aqui.`,
                      )
                    }
                    labelledBy={rotulo}
                    {...(motivoDoUso ? { describedBy: `${rotulo}-motivo` } : {})}
                    disabled={motivoDoUso !== undefined}
                  />
                </span>
                <span id={rotulo} className="app-meta">
                  Usar aqui
                </span>
                {motivoDoUso ? (
                  <span id={`${rotulo}-motivo`} hidden>
                    {motivoDoUso}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ───────────────────────────── Tipos de Tarefa ────────────────────────────── */

export function TaskTypesEditor({
  containerType,
  containerId,
  report,
}: {
  readonly containerType: ContainerType;
  readonly containerId: string;
  readonly report: Report;
}) {
  const run = useRun();
  const state = useData((data) => data);
  // `GET /tarefas/usos` (18-18): quantas Tarefas são de cada Tipo; `undefined` até chegar, e remover fica desligado.
  const usosDaConfiguracao = useUsosDaConfiguracao();
  const bloqueio = useMayConfigure(containerType, containerId);
  const bloqueadoAcima = useBlockedAbove(containerType, containerId, "taskTypes");
  const [nome, setNome] = useState("");
  const [editando, setEditando] = useState<string | null>(null);
  const [nomeEditado, setNomeEditado] = useState("");
  const [removendo, setRemovendo] = useState<string | null>(null);
  const idDoNomeEditado = useId();
  useFocoDoEditorEmLinha(editando);

  const proprios = state.taskTypes.filter((t) => t.definedAtType === containerType && t.definedAtId === containerId);
  // Os que chegam de cima (o Tipo padrão da plataforma, que nasce no Espaço, inclusive): só leitura, com a origem.
  const caminho = containerPath(state, containerType, containerId);
  const acima = caminho.slice(0, -1);
  const herdados = state.taskTypes.filter((t) => acima.some((n) => n.id === t.definedAtId));
  const nomeDaOrigem = (definedAtId: string) => {
    const no = acima.find((n) => n.id === definedAtId);
    if (!no) return "";
    const palavra = no.type === "space" ? "Espaço" : no.type === "list" ? "Lista" : state.folders.find((f) => f.id === no.id)?.parentType === "folder" ? "Subpasta" : "Pasta";
    return `${palavra} ${no.name}`;
  };
  const emUso = (taskTypeId: string): number | undefined => (usosDaConfiguracao === undefined ? undefined : (usosDaConfiguracao.tipos[taskTypeId] ?? 0));
  const aRemover = proprios.find((t) => t.id === removendo);

  return (
    <div className="grid gap-3">
      <ConfirmDialog
        open={removendo !== null}
        title={`Remover o Tipo “${aRemover?.name ?? ""}”?`}
        description="Ele deixa de existir para as Listas deste caminho. Nenhuma Tarefa é deste Tipo, então nada muda nelas."
        confirmLabel="Remover"
        destructive
        onConfirm={() => {
          if (removendo) report(run((data, me) => removeTaskType(data, me, removendo)), "Tipo de Tarefa removido.");
          setRemovendo(null);
        }}
        onCancel={() => setRemovendo(null)}
      />
      <ReadOnlyNote reason={bloqueio} />

      {/* Terceira passada · P3-6 (U-021): o "Novo Tipo de Tarefa neste nível" no topo da aba, como o "Novo Campo neste
          nível" e o "Novo Status". O formulário e o bloqueio são os de antes. */}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const result = run((data, me) => createTaskType(data, me, { name: nome, icon: "circle", definedAtType: containerType, definedAtId: containerId }));
          report(result, "Tipo de Tarefa criado.");
          if (result.ok) setNome("");
        }}
      >
        <span className="min-w-56 flex-1">
          <Field label="Novo Tipo de Tarefa neste nível">
            {(id) => <TextInput id={id} value={nome} onChange={setNome} placeholder="Ex.: Bug, Épico, Chamado" disabled={(bloqueio ?? bloqueadoAcima) !== undefined} />}
          </Field>
        </span>
        <Button
          type="submit"
          variant="primary"
          icon={<Icone de={Plus} tamanho="sm" />}
          disabled={nome.trim() === "" || (bloqueio ?? bloqueadoAcima) !== undefined}
          disabledReason={bloqueio ?? bloqueadoAcima ?? "Dê um nome ao Tipo."}
        >
          Criar
        </Button>
      </form>

      {proprios.length === 0 ? (
        <EmptyState compact title="Nenhum Tipo definido neste nível." hint={herdados.length > 0 ? "Os que vêm de cima estão em Tipos herdados, logo abaixo." : "Tipos criados num nível de cima também aparecem aqui."} />
      ) : (
        <ul className="pilha-solta">
          {proprios.map((taskType) => {
            const usos = emUso(taskType.id);
            const naoRemove = taskType.isPlatformDefault
              ? "O Tipo padrão da plataforma não pode ser removido."
              : usos === undefined
                ? "Conferindo o uso…"
                : usos > 0
                  ? `${usos === 1 ? "1 Tarefa é" : `${formatarNumero(usos)} Tarefas são`} deste Tipo. Troque o Tipo ${usos === 1 ? "dela" : "delas"} antes.`
                  : undefined;
            return (
              <li key={taskType.id} className="item-solto flex-wrap" data-estatico="true" data-menu-do-item={taskType.id} style={{ paddingBlock: "var(--e-2)" }}>
                {editando === taskType.id ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-2"
                    data-editor-do-item={taskType.id}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const result = run((data, me) => updateTaskType(data, me, taskType.id, { name: nomeEditado }));
                      report(result, "Tipo de Tarefa renomeado.");
                      if (result.ok) setEditando(null);
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <label htmlFor={idDoNomeEditado} className="sr-only">
                        Nome do Tipo
                      </label>
                      <TextInput id={idDoNomeEditado} value={nomeEditado} onChange={setNomeEditado} placeholder="Nome do Tipo" />
                    </span>
                    {/* U-267: Cancelar à esquerda e Salvar à direita, como no editor do Campo e nos diálogos. */}
                    <Button onClick={() => setEditando(null)}>Cancelar</Button>
                    <Button type="submit" variant="primary" disabled={nomeEditado.trim() === ""} disabledReason="Dê um nome ao Tipo.">
                      Salvar
                    </Button>
                  </form>
                ) : (
                  <>
                    <TextoTruncado className="app-base min-w-0 flex-1" style={{ color: "var(--texto)" }}>
                      {taskType.name}
                    </TextoTruncado>
                    <span className="app-sm app-numero shrink-0" style={{ color: "var(--texto-3)" }}>
                      {taskType.isPlatformDefault ? "padrão da plataforma" : usos === undefined ? <Esqueleto largura="4rem" altura="0.875rem" /> : contagem(usos, "Tarefa", "Tarefas")}
                    </span>
                    <ActionMenu
                      label={`Ações de ${taskType.name}`}
                      items={[
                        {
                          label: "Renomear",
                          onSelect: () => {
                            setNomeEditado(taskType.name);
                            setEditando(taskType.id);
                          },
                          ...(bloqueio ? { disabledReason: bloqueio } : {}),
                        },
                        {
                          label: "Remover",
                          destructive: true,
                          onSelect: () => setRemovendo(taskType.id),
                          ...(bloqueio ?? naoRemove ? { disabledReason: bloqueio ?? naoRemove ?? "" } : {}),
                        },
                      ]}
                    />
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {herdados.length > 0 ? (
        <section aria-labelledby={`tipos-herdados-${containerId}`} className="grid gap-2">
          <h3 id={`tipos-herdados-${containerId}`} className="rotulo">
            Tipos herdados
          </h3>
          <ul className="pilha-solta">
            {herdados.map((taskType) => (
              <li key={taskType.id} className="item-solto" data-estatico="true" style={{ paddingBlock: "var(--e-2)" }}>
                <span className="app-base min-w-0 flex-1 truncate" title={taskType.name} style={{ color: "var(--texto)" }}>
                  {taskType.name}
                </span>
                <span className="app-meta shrink-0">
                  {taskType.isPlatformDefault ? "padrão da plataforma · " : ""}de {nomeDaOrigem(taskType.definedAtId)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── Funcionalidades ────────────────────────────── */

const FEATURE_LABEL: Record<keyof EnabledFeatures, string> = {
  prioridade: "Prioridade",
  // Segunda passada (U-265): o nome da Tarefa ("Rastrear tempo"), um só nas duas telas.
  registroDeTempo: "Rastrear tempo",
  estimativa: "Estimativa",
  dependencias: "Dependências",
  recorrencia: "Recorrência",
  subtarefas: "Subtarefas",
  checklists: "Checklists",
  exigirSubtarefasConcluidas: "Exigir Subtarefas concluídas para concluir a Tarefa",
  exigirChecklistsConcluidos: "Exigir Checklists concluídos para concluir a Tarefa",
  datasDeSubtarefasContidas: "Datas de Subtarefas contidas na Tarefa mãe",
  impedirConclusaoDeTarefaBloqueada: "Impedir concluir Tarefa bloqueada por Dependência",
  compartilhamentoPublico: "Compartilhamento público",
};

/** As Funcionalidades configuráveis, na ordem da aba (a linha de origem conta "1 de 12" sobre elas, U-265). */
export const CHAVES_DAS_FUNCIONALIDADES = Object.keys(FEATURE_LABEL) as ReadonlyArray<keyof EnabledFeatures>;

/** "neste Espaço", "nesta Pasta", "nesta Subpasta", "nesta Lista": o nível dito na frase. */
export function nesteNivel(state: DataState, tipo: ContainerType, id: string): string {
  if (tipo === "space") return "neste Espaço";
  if (tipo === "list") return "nesta Lista";
  return state.folders.find((f) => f.id === id)?.parentType === "folder" ? "nesta Subpasta" : "nesta Pasta";
}

/**
 * U-265 — quantas Tarefas com tempo lançado deixam de mostrá-lo se "Rastrear tempo" desligar aqui: as das
 * Listas deste nível para baixo que herdam a chave dele (uma Lista ou Pasta abaixo que a define por conta
 * própria não muda). Os lançamentos ficam guardados; só somem da Tarefa até a chave voltar.
 *
 * Fase 18: só é exata com o Espaço inteiro na memória (modo `inteiro`). No store `fatiado` as Tarefas das Listas que a pessoa
 * não abriu não estão aqui, e a conta sairia menor do que é; quem chama (`FeaturesEditor`) não a usa nesse modo.
 */
export function tarefasComTempoQueSomem(state: DataState, tipo: ContainerType, id: string): number {
  const definida = (no: { readonly type: ContainerType; readonly id: string }): boolean => {
    const registro = no.type === "space" ? state.spaces.find((s) => s.id === no.id) : no.type === "folder" ? state.folders.find((f) => f.id === no.id) : state.lists.find((l) => l.id === no.id);
    return registro?.features?.registroDeTempo !== undefined;
  };
  const listas = new Set<string>();
  for (const lista of state.lists) {
    if (lista.lifecycle === "naLixeira") continue;
    const caminho = containerPath(state, "list", lista.id);
    const posicao = caminho.findIndex((no) => no.id === id && no.type === tipo);
    if (posicao < 0) continue;
    // Um nível abaixo deste (a Lista inclusive) que define a chave segura o próprio valor.
    if (caminho.slice(posicao + 1).some((no) => definida(no))) continue;
    listas.add(lista.id);
  }
  return state.tasks.filter((t) => listas.has(t.listId) && t.lifecycle !== "naLixeira" && t.timeEntries.length > 0).length;
}

export function FeaturesEditor({
  containerType,
  containerId,
  features,
  own,
  report,
}: {
  readonly containerType: ContainerType;
  readonly containerId: string;
  /** O valor efetivo neste nó. */
  readonly features: EnabledFeatures;
  /** O que este nó define por conta própria. */
  readonly own: Partial<EnabledFeatures>;
  readonly report: Report;
}) {
  const run = useRun();
  const state = useData((data) => data);
  const { memberId } = useSession();
  const bloqueio = useMayConfigure(containerType, containerId);
  const bloqueadoAcima = useBlockedAbove(containerType, containerId, "features");
  const desligado = bloqueio ?? bloqueadoAcima;
  const ids = useId();
  // U-265: desligar "Rastrear tempo" com tempo lançado confirma antes; U-048: "Voltar a herdar" sempre confirma.
  // O número de Tarefas, ou `"sem-contagem"` no store fatiado (as Tarefas das outras Listas não estão na memória: o aviso vem sem número).
  const [desligandoTempo, setDesligandoTempo] = useState<number | "sem-contagem" | null>(null);
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const [voltando, setVoltando] = useState<{ readonly feature: keyof EnabledFeatures; readonly fica: boolean } | null>(null);
  // Depois de "Voltar a herdar" o botão sai da linha com o foco: ele vai à chave da mesma linha (num efeito, depois de o diálogo devolver o dele).
  const focoNaChave = useRef<keyof EnabledFeatures | null>(null);
  useEffect(() => {
    const feature = focoNaChave.current;
    if (!feature) return;
    focoNaChave.current = null;
    document.querySelector<HTMLElement>(`[role="switch"][aria-labelledby="${ids}-${feature}"]`)?.focus();
  });
  const nivel = nesteNivel(state, containerType, containerId);

  const gravar = (feature: keyof EnabledFeatures, valor: boolean | null) =>
    report(
      run((data, me) => setContainerFeature(data, me, containerType, containerId, feature, valor)),
      valor === null ? `“${FEATURE_LABEL[feature]}” volta a ser herdada.` : valor ? `“${FEATURE_LABEL[feature]}” ligada.` : `“${FEATURE_LABEL[feature]}” desligada.`,
    );
  const alternar = (feature: keyof EnabledFeatures, valor: boolean) => {
    if (feature === "registroDeTempo" && !valor) {
      const afetadas = fatiado ? "sem-contagem" : tarefasComTempoQueSomem(state, containerType, containerId);
      if (afetadas === "sem-contagem" || afetadas > 0) {
        setDesligandoTempo(afetadas);
        return;
      }
    }
    gravar(feature, valor);
  };
  // O valor que a chave passa a ter herdando: conferido numa cópia, com a mesma operação que grava.
  const pedirVoltaAHerdar = (feature: keyof EnabledFeatures) => {
    const copia = structuredClone(state);
    const r = setContainerFeature(copia, memberId, containerType, containerId, feature, null);
    const fica = r.ok ? (effectiveContainerConfig(copia, containerType, containerId)?.features[feature] ?? features[feature]) : features[feature];
    setVoltando({ feature, fica });
  };

  return (
    <div className="grid gap-2">
      <ConfirmDialog
        open={desligandoTempo !== null}
        title="Desligar Rastrear tempo?"
        description={
          typeof desligandoTempo === "number"
            ? `${desligandoTempo === 1 ? "1 Tarefa tem" : `${formatarNumero(desligandoTempo)} Tarefas têm`} tempo lançado ${nivel}. Os lançamentos ficam guardados, mas somem das Tarefas até “Rastrear tempo” voltar a ser ligada.`
            : `As Tarefas com tempo lançado ${nivel} deixam de mostrá-lo. Os lançamentos ficam guardados, mas somem das Tarefas até “Rastrear tempo” voltar a ser ligada.`
        }
        confirmLabel="Desligar"
        onConfirm={() => {
          setDesligandoTempo(null);
          gravar("registroDeTempo", false);
        }}
        onCancel={() => setDesligandoTempo(null)}
      />
      <ConfirmDialog
        open={voltando !== null}
        title={`Voltar a herdar “${voltando ? FEATURE_LABEL[voltando.feature] : ""}”?`}
        description={`A Funcionalidade deixa de ser definida ${nivel} e passa a seguir o nível de cima: fica ${voltando?.fica ? "ligada" : "desligada"}.`}
        confirmLabel="Voltar a herdar"
        onConfirm={() => {
          const alvo = voltando;
          setVoltando(null);
          if (!alvo) return;
          focoNaChave.current = alvo.feature;
          gravar(alvo.feature, null);
        }}
        onCancel={() => setVoltando(null)}
      />
      {/* O motivo de um ancestral bloquear mora na linha de origem da aba (CabecalhoDoAspecto): repeti-lo aqui seria a mesma frase duas vezes. */}
      <ReadOnlyNote reason={bloqueio} />
      <ul className="pilha-solta">
        {CHAVES_DAS_FUNCIONALIDADES.map((feature) => {
          const definidaAqui = own[feature] !== undefined;
          return (
            <li key={feature} className="item-solto flex-wrap justify-between" data-estatico="true" style={{ paddingBlock: "var(--e-2)" }}>
              <span id={`${ids}-${feature}`} className="app-base min-w-0 flex-1" style={{ color: "var(--texto)" }}>
                {FEATURE_LABEL[feature]}
                {/* U-048: a origem é dita uma vez, na linha do topo; aqui só a marca de quem foi definida neste nível. */}
                {definidaAqui ? <span className="app-meta block">Definida {nivel}</span> : null}
              </span>
              {definidaAqui && !desligado ? (
                <Button size="sm" onClick={() => pedirVoltaAHerdar(feature)}>
                  Voltar a herdar
                </Button>
              ) : null}
              <span title={desligado ?? FEATURE_LABEL[feature]} className="inline-flex">
                <Toggle checked={features[feature]} onChange={(v) => alternar(feature, v)} labelledBy={`${ids}-${feature}`} disabled={desligado !== undefined} />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
