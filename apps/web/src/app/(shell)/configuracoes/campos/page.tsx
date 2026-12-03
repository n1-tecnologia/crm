"use client";

/**
 * T45 — Campos.
 *
 * A5.2 — the point of definition differs by family: a Task field is defined in a
 * container (Space, Folder or List) and reaches the subtree below it; a CRM
 * field is defined in the workspace and reaches every record of its family.
 *
 * B37 — a value whose definition stopped applying is archived inside the record,
 * never discarded. The count of archived values is shown because it is the only
 * evidence that data survived a move.
 *
 * Pente fino de 2026-11-24: o alcance ("vale ali e em tudo dentro") é dito uma
 * vez, acima da tabela, e não em cada uma das 313 linhas (U-199); os números saem
 * formatados e no plural certo; e a Família filtra a TELA (U-208): com uma
 * família do CRM, a parte de Tarefa some e a tela diz onde o Campo de CRM nasce
 * (ainda não aqui: o domínio só cria Campo de Tarefa); com Tarefa, some a do CRM.
 */

import Link from "next/link";
import { useId, useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { useUsosDaConfiguracao } from "@/dados/tarefas/consultas-raras";
import { restoreFieldDefinition } from "@n1/dominio/operations";
import { containerAdminRefusal } from "@n1/dominio/derive";
import { FIELD_TYPE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  BarraDeFiltros,
  Button,
  CorpoDeTela,
  EmptyState,
  Esqueleto,
  Field,
  limparMotivoDoDominio,
  PageHeader,
  Section,
  Select,
  StateSeal,
  Toast,
} from "@/features/shell/ui";
import { FieldDefinitionsEditor } from "@/features/estrutura/configuration-editors";
import type { FieldDefinition } from "@n1/dominio/types";


const TARGET_LABEL: Record<string, string> = {
  task: "Tarefa",
  contact: "Contato",
  company: "Empresa",
  deal: "Negócio",
  conversation: "Conversa",
};

export default function CamposPage() {
  /*
    Criar um Campo de Tarefa é escolher ONDE ele vale (B25): o contêiner é a
    primeira decisão, e o editor é o mesmo da configuração do contêiner.
  */
  const [contexto, setContexto] = useState("");
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const report = (result: { ok: boolean; error?: string }, message: string) => {
    if (result.ok) {
      setError(null);
      setNotice(message);
    } else {
      setNotice(null);
      setError(result.error ?? "Não foi possível concluir a operação.");
    }
  };
  const state = useData((data) => data);
  // O uso em Tarefas vem do servidor (`GET /tarefas/usos`, 18-18): só quando a tela abre, e `undefined` até chegar.
  const usos = useUsosDaConfiguracao();
  const [target, setTarget] = useState<"todos" | FieldDefinition["target"]>("todos");
  const idFamilia = useId();

  const definitions = state.fieldDefinitions.filter(
    (definition) => target === "todos" || definition.target === target,
  );
  const taskDefinitions = definitions.filter((definition) => definition.target === "task");
  const crmDefinitions = definitions.filter((definition) => definition.target !== "task");
  // A Família escolhida decide o que a tela mostra (U-208): Tarefa sem o CRM, CRM sem a parte de Tarefa.
  const mostraTarefa = target === "todos" || target === "task";
  const mostraCrm = target !== "task";
  const campos = (n: number) => fmt.contagem(n, "Campo", "Campos");

  const containerName = (definition: FieldDefinition): string => {
    if (definition.definedAtType === "space") {
      return state.spaces.find((s) => s.id === definition.definedAtId)?.name ?? "Espaço não encontrado";
    }
    if (definition.definedAtType === "folder") {
      return state.folders.find((f) => f.id === definition.definedAtId)?.name ?? "Pasta não encontrada";
    }
    return state.lists.find((l) => l.id === definition.definedAtId)?.name ?? "Lista não encontrada";
  };

  // Aponta para as configurações, onde o Campo se edita — não para a ficha do contêiner.
  const containerHref = (definition: FieldDefinition): string => {
    if (definition.definedAtType === "space") return `/estrutura/espacos/${definition.definedAtId}/configuracoes`;
    if (definition.definedAtType === "folder") return `/estrutura/pastas/${definition.definedAtId}/configuracoes`;
    return `/estrutura/listas/${definition.definedAtId}/configuracoes`;
  };

  /**
   * Restaurar é ação de quem administra o contêiner que define o Campo. A recusa do domínio chega sem o código da
   * regra (U-064), e a frase da tela não fala em "contêiner" (WP4): diz o Espaço, a Pasta ou a Lista.
   */
  const restauroRecusado = (definition: FieldDefinition): string | undefined =>
    definition.definedAtType && definition.definedAtId
      ? limparMotivoDoDominio(containerAdminRefusal(state, memberId, definition.definedAtType, definition.definedAtId))
      : "Este Campo não é definido num Espaço, numa Pasta nem numa Lista.";

  /**
   * Quantos registros preencheram a Definição. Tarefa vem do servidor (`undefined` enquanto os usos não chegam: a
   * tela mostra esqueleto, nunca um 0 falso); Contato, Empresa, Negócio e Conversa moram nas tabelas do CRM (3.4.7) e
   * não se contam aqui (`null`: a tela diz isso em vez de um "0" falso). Grupo, Comunidade e Flow seguem no modelo antigo
   * de Conversa até as Sessões 6 e 7.
   */
  const usageOf = (definition: FieldDefinition): { filled: number; archived: number } | null | undefined => {
    if (definition.target === "contact" || definition.target === "company" || definition.target === "deal" || definition.target === "conversation") {
      return null;
    }
    if (definition.target === "task") {
      if (usos === undefined) return undefined;
      return usos.campos[definition.id] ?? { filled: 0, archived: 0 };
    }
    let filled = 0;
    let archived = 0;
    for (const record of state.conversations) {
      const value = record.fieldValues.find((v) => v.definitionId === definition.id);
      if (!value) continue;
      if (value.state === "arquivado") archived += 1;
      else filled += 1;
    }
    return { filled, archived };
  };

  const renderTable = (rows: readonly FieldDefinition[], showContainer: boolean) => (
    <table className="tabela">
      <thead>
        <tr>
          <th className="app-coluna">Campo</th>
          <th className="app-coluna">Tipo</th>
          {showContainer ? (
            <th className="app-coluna">Onde vale</th>
          ) : (
            <th className="app-coluna">Família</th>
          )}
          <th className="app-coluna">Preenchido</th>
          <th className="app-coluna">Estado</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((definition) => {
          const usage = usageOf(definition);
          return (
            <tr key={definition.id}>
              <td>
                <span className="app-md" style={{ color: "var(--texto)" }}>
                  {definition.name}
                </span>
                {definition.required ? <span className="app-meta ml-2">obrigatório</span> : null}
                {definition.options ? (
                  <span className="app-meta block">{definition.options.join(" · ")}</span>
                ) : null}
              </td>
              {/* Terceira passada · P3-6 (U-199): o Tipo e o número do Preenchido não quebram (o mesmo utilitário da coluna
                  Quando da Auditoria): com a lista de opções pedindo a largura, "seleção única" e "3.802 registros"
                  quebravam em duas linhas em toda linha, e CNPJ e CPF ficavam com altura dobrada. A largura que falta sai
                  da coluna Campo, cuja lista de opções já quebra; a linha dos valores arquivados continua quebrando. */}
              <td className="whitespace-nowrap">{FIELD_TYPE_LABEL[definition.type] ?? definition.type}</td>
              <td>
                {showContainer ? (
                  <Link href={containerHref(definition)} className="hover:underline" style={{ color: "var(--texto)" }}>
                    {containerName(definition)}
                  </Link>
                ) : (
                  TARGET_LABEL[definition.target] ?? definition.target
                )}
              </td>
              <td>
                {usage === undefined ? (
                  <Esqueleto largura="5rem" altura="0.875rem" />
                ) : usage === null ? (
                  <span className="app-meta">O uso no CRM não aparece aqui.</span>
                ) : (
                  <>
                    <span className="app-numero whitespace-nowrap">{fmt.contagem(usage.filled, "registro", "registros")}</span>
                    {usage.archived > 0 ? (
                      <span className="app-meta app-numero block" style={{ color: "var(--aviso)" }}>
                        {fmt.contagem(usage.archived, "valor arquivado", "valores arquivados")} fora do alcance
                      </span>
                    ) : null}
                  </>
                )}
              </td>
              <td>
                {definition.lifecycle === "ativo" ? (
                  // O estado comum, em texto legível: o cinza de meta não passava de contraste (U-199).
                  <span className="app-base" style={{ color: "var(--texto-2)" }}>
                    ativo
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center gap-2">
                    <StateSeal state={definition.lifecycle} genero="masculino" />
                    {showContainer ? (
                      <Button
                        size="sm"
                        onClick={() => report(run((data, me) => restoreFieldDefinition(data, me, definition.id)), "Campo restaurado.")}
                        disabled={restauroRecusado(definition) !== undefined}
                        disabledReason={restauroRecusado(definition) ?? ""}
                      >
                        Restaurar
                      </Button>
                    ) : null}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Campos"
        meta={
          target === "todos"
            ? campos(state.fieldDefinitions.length)
            : `${fmt.number(definitions.length)} de ${campos(state.fieldDefinitions.length)}`
        }
      />

      <BarraDeFiltros>
        <div className="flex items-center gap-2">
          <label htmlFor={idFamilia} className="app-meta">
            Família
          </label>
          <div className="w-40">
            <Select
              size="sm"
              id={idFamilia}
              value={target}
              onChange={(value) => setTarget(value as "todos" | FieldDefinition["target"])}
              options={[
                { value: "todos", label: "Todas" },
                { value: "task", label: "Tarefa" },
                { value: "contact", label: "Contato" },
                { value: "company", label: "Empresa" },
                { value: "deal", label: "Negócio" },
                { value: "conversation", label: "Conversa" },
              ]}
            />
          </div>
        </div>
      </BarraDeFiltros>

      <CorpoDeTela>
        {notice ? (
          <Toast tone="success" onDismiss={() => setNotice(null)}>
            {notice}
          </Toast>
        ) : null}
        {error ? (
          <Toast tone="error" onDismiss={() => setError(null)}>
            {error}
          </Toast>
        ) : null}

        {mostraTarefa ? (
          <Section title="Criar ou editar Campos de Tarefa">
            <div className="grid gap-3">
              <Field label="Onde o Campo vale" hint="Um Espaço, uma Pasta ou uma Lista: o Campo vale ali e em tudo dentro. Os que já existem ali aparecem para editar ou arquivar.">
                {(id) => (
                  <Select
                    id={id}
                    value={contexto}
                    onChange={setContexto}
                    searchable
                    placeholder="Escolher Espaço, Pasta ou Lista"
                    options={[
                      ...state.spaces.filter((c) => c.lifecycle === "ativo").map((c) => ({ value: `space:${c.id}`, label: c.name, detail: "Espaço" })),
                      ...state.folders.filter((c) => c.lifecycle === "ativo").map((c) => ({ value: `folder:${c.id}`, label: c.name, detail: "Pasta" })),
                      ...state.lists.filter((c) => c.lifecycle === "ativo").map((c) => ({ value: `list:${c.id}`, label: c.name, detail: "Lista" })),
                    ]}
                  />
                )}
              </Field>
              {contexto ? (
                <FieldDefinitionsEditor
                  containerType={contexto.split(":")[0] as "space" | "folder" | "list"}
                  containerId={contexto.split(":")[1] ?? ""}
                  report={report}
                />
              ) : null}
            </div>
          </Section>
        ) : null}

        {mostraTarefa ? (
          <Section title="Campos de Tarefa" count={taskDefinitions.length}>
            {taskDefinitions.length === 0 ? (
              <EmptyState
                title="Nenhum Campo de Tarefa."
                hint="Um Campo de Tarefa nasce num Espaço, Pasta ou Lista e vale ali e em tudo dentro."
              />
            ) : (
              <>
                {/* Dito uma vez, não em cada linha (U-199). */}
                <p className="app-meta mb-2 px-1">Cada Campo vale no local onde foi criado e em tudo dentro dele.</p>
                {renderTable(taskDefinitions, true)}
              </>
            )}
          </Section>
        ) : null}

        {mostraCrm ? (
          <Section title="Campos de CRM" count={crmDefinitions.length}>
            {/* Dito sempre que a seção aparece, com Campos ou sem: a família com Campos (Contato) também não tem como criar aqui. */}
            <p className="app-meta mb-2 px-1">
              Um Campo de CRM vale para todos os registros da família no Espaço de Trabalho, e ainda não se cria por aqui.
            </p>
            {crmDefinitions.length === 0 ? (
              <EmptyState compact title={target === "todos" ? "Nenhum Campo de CRM." : `Nenhum Campo de ${TARGET_LABEL[target] ?? target}.`} />
            ) : (
              renderTable(crmDefinitions, false)
            )}
          </Section>
        ) : null}
      </CorpoDeTela>
    </div>
  );
}
