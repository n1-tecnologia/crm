"use client";

/**
 * Fase 3 — Templates de Lista e de Tarefa: salvar o que existe como modelo e
 * criar uma Tarefa a partir de um. Instanciar copia estrutura, nunca ids (A8).
 */

import { useState } from "react";
import { useData, useRun } from "@/dados/store";
import { instantiateTaskTemplate, saveListAsTemplate, saveTaskAsTemplate } from "@n1/dominio/operations";
import { ConfirmDialog, Field, limparPluralDoDominio, Select, TextInput, TextoTruncado } from "@/features/shell/ui";
import { financeProfileOf } from "./financeiro/lens";

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

/** Quantos caracteres da descrição o seletor de modelo mostra ao lado do nome. */
const RESUMO_DO_MODELO = 40;

/**
 * U-268 — o que o diálogo "Salvar como modelo" diz, em palavras de quem usa (era "Instanciar cria uma Lista nova com
 * essa estrutura e ids novos"): o que vai junto e o que não vai, que todo o Espaço de Trabalho vê o modelo (ele é do
 * Espaço, não da Lista) e onde se escolhe depois. A Lista nasce de modelo no "Criar Lista" (o seletor "Template"); a
 * Tarefa, no "Nova Tarefa de modelo" do ⋯ da Lista.
 *
 * A conta (uma Tarefa de Lista do Financeiro) tem a frase dela: o ⋯ dessas Listas não tem "Nova Tarefa de modelo", e a
 * conta nasce de modelo pelo "De modelo" que aparece em "Nova conta". Ela também diz o que NÃO vai junto, porque é o
 * que se esperaria de um modelo de conta: os Campos (o valor, a forma de pagamento) e o vencimento ficam de fora
 * (`saveTaskAsTemplate` guarda só o título, a descrição, a prioridade, os Checklists e as Subtarefas, e essas Listas
 * não usam os dois últimos).
 */
export const DESCRICAO_DO_MODELO_DE_LISTA =
  "Guarda os Status, os Campos e os Tipos de Tarefa desta Lista, sem as Tarefas. Todo o Espaço de Trabalho vê o modelo: para usar, escolha-o em “Template” ao criar uma Lista.";
export const DESCRICAO_DO_MODELO_DE_TAREFA =
  "Guarda o título, a descrição, a prioridade, os Checklists com os Itens por fazer e os títulos das Subtarefas. Todo o Espaço de Trabalho vê o modelo: para usar, escolha “Nova Tarefa de modelo” no ⋯ de uma Lista.";
export const DESCRICAO_DO_MODELO_DE_CONTA =
  "Guarda o título, a descrição e a prioridade da conta, sem os Campos (o valor, a forma de pagamento) e sem o vencimento. Todo o Espaço de Trabalho vê o modelo: para usar, em “Nova conta” de uma Lista do Financeiro, escolha “De modelo”.";

/**
 * A descrição de um modelo como detalhe de opção: a primeira linha, curta (WP4, trabalho-42). Inteira,
 * a descrição numa linha só (46 mil px) espremia o NOME do modelo a zero e cortava seco.
 */
export function resumoDoModelo(descricao: string | undefined): string | undefined {
  const primeira = descricao?.split("\n").find((linha) => linha.trim() !== "")?.trim();
  if (!primeira) return undefined;
  return primeira.length > RESUMO_DO_MODELO ? `${primeira.slice(0, RESUMO_DO_MODELO).trimEnd()}…` : primeira;
}

export function SaveTemplateDialog({
  kind,
  sourceId,
  open,
  onClose,
  report,
}: {
  readonly kind: "lista" | "tarefa";
  readonly sourceId: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly report: Report;
}) {
  const run = useRun();
  // A Lista da Tarefa de origem diz onde o modelo se usa: numa conta (Lista do Financeiro), o "De modelo" de "Nova conta".
  const listaDaOrigem = useData((data) => (kind === "tarefa" ? data.tasks.find((t) => t.id === sourceId)?.listId : undefined));
  const deConta = listaDaOrigem !== undefined && financeProfileOf(listaDaOrigem) !== undefined;
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const fechar = () => {
    setName("");
    setDescription("");
    setErro(null);
    onClose();
  };
  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      title={kind === "lista" ? "Salvar esta Lista como modelo" : "Salvar esta Tarefa como modelo"}
      // U-268 — em linguagem de uso: o que vai junto, o que não vai, quem vê o modelo e onde ele aparece depois.
      description={kind === "lista" ? DESCRICAO_DO_MODELO_DE_LISTA : deConta ? DESCRICAO_DO_MODELO_DE_CONTA : DESCRICAO_DO_MODELO_DE_TAREFA}
      confirmLabel="Salvar modelo"
      {...(name.trim() === "" ? { confirmDisabledReason: "Dê um nome ao modelo." } : {})}
      onConfirm={() => {
        const result = run((data, me) =>
          kind === "lista" ? saveListAsTemplate(data, me, sourceId, { name, description }) : saveTaskAsTemplate(data, me, sourceId, { name, description }),
        );
        // Recusado, o motivo fica DENTRO do diálogo: um Toast atrás da cortina ninguém vê.
        if (result.ok) {
          report(result, `Modelo “${name.trim()}” salvo. Ele aparece em Configurações › Templates.`);
          fechar();
        } else {
          setErro(result.error);
        }
      }}
      onCancel={fechar}
    >
      <div className="grid gap-2">
        {erro ? <p role="alert" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}>{erro}</p> : null}
        <Field label="Nome do modelo">
          {(id) => (
            <TextInput
              id={id}
              value={name}
              onChange={setName}
              placeholder={kind === "lista" ? "Ex.: Onboarding de cliente" : deConta ? "Ex.: Aluguel do escritório" : "Ex.: Revisão mensal do contrato"}
            />
          )}
        </Field>
        <Field label="Descrição">{(id) => <TextInput id={id} value={description} onChange={setDescription} placeholder="Opcional" />}</Field>
      </div>
    </ConfirmDialog>
  );
}

export function NewTaskFromTemplateDialog({
  listId,
  open,
  onClose,
  onCreated,
  report,
}: {
  readonly listId: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCreated: (taskId: string, title: string) => void;
  readonly report: Report;
}) {
  const run = useRun();
  const templates = useData((data) => data.templates.filter((t) => t.kind === "tarefa" && t.lifecycle === "ativo" && t.creates?.task !== undefined));
  const [templateId, setTemplateId] = useState("");
  const [title, setTitle] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const escolhido = templates.find((t) => t.id === templateId);
  const fechar = () => {
    setTemplateId("");
    setTitle("");
    setErro(null);
    onClose();
  };
  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      title="Nova Tarefa a partir de um modelo"
      description={templates.length === 0 ? "Ainda não há modelo de Tarefa. Abra uma Tarefa e use “Salvar como modelo”." : "A Tarefa nasce nesta Lista com os Checklists e Subtarefas do modelo."}
      confirmLabel="Criar Tarefa"
      {...(templateId === "" ? { confirmDisabledReason: templates.length === 0 ? "Não há modelo para escolher." : "Escolha o modelo." } : {})}
      onConfirm={() => {
        const result = run((data, me) => instantiateTaskTemplate(data, me, templateId, listId, title));
        if (result.ok) {
          report(result, `Tarefa criada: ${result.value.title}.`);
          onCreated(result.value.id, result.value.title);
          fechar();
        } else {
          setErro(result.error);
        }
      }}
      onCancel={fechar}
    >
      <div className="grid gap-2">
        {erro ? <p role="alert" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}>{erro}</p> : null}
        <Field label="Modelo">
          {(id) => (
            <Select
              id={id}
              value={templateId}
              onChange={setTemplateId}
              placeholder="Escolher"
              options={templates.map((t) => {
                // U-064: o `body` do modelo de Tarefa vem do domínio com o plural de máquina ("1 Checklist(s), 0
                // Subtarefa(s)", `saveTaskAsTemplate`). Só o plural sai: o resto pode ser texto do usuário, sem aspas.
                const resumo = resumoDoModelo(limparPluralDoDominio(t.body));
                return { value: t.id, label: t.name, ...(resumo ? { detail: resumo } : {}) };
              })}
              disabled={templates.length === 0}
              disabledReason="Não há modelo de Tarefa."
            />
          )}
        </Field>
        {escolhido?.body ? (
          // A descrição inteira do modelo escolhido, aqui, em até três linhas: no seletor só cabe o começo.
          <p className="app-sm" style={{ color: "var(--texto-3)" }}>
            <TextoTruncado linhas={3}>{limparPluralDoDominio(escolhido.body)}</TextoTruncado>
          </p>
        ) : null}
        <Field label="Título" hint={escolhido ? `Se ficar vazio, usa “${escolhido.creates?.task?.title ?? escolhido.name}”.` : undefined}>
          {(id) => <TextInput id={id} value={title} onChange={setTitle} placeholder="Opcional" />}
        </Field>
      </div>
    </ConfirmDialog>
  );
}
