"use client";

/**
 * T44 — Tags.
 *
 * The Tag is workspace vocabulary: the same Tag crosses Tasks, Contacts,
 * Companies, Deals and Conversations. The usage count is what makes archiving
 * a decision instead of a guess, so it is computed and shown per family.
 *
 * AVIS-02 — a Tag nasce e muda AQUI: nome, cor e as famílias a que se aplica,
 * por quem administra o Espaço de Trabalho (B35). Antes só o seed as escrevia.
 */

import Link from "next/link";
import { useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { useUsosDaConfiguracao } from "@/dados/tarefas/consultas-raras";
import { archiveTag, createTag, restoreTag, updateTag } from "@n1/dominio/operations";
import { administraOEspaco } from "@n1/dominio/operations/ia/permissoes-ia";
import type { Tag } from "@n1/dominio/types";
import { useFormat } from "@/features/shell/use-format";
import { ActionMenu, BarraDeFiltros, Button, ConfirmDialog, CorpoDeTela, EmptyState, Esqueleto, Field, MultiSelect, PageHeader, Pilula, Section, StateSeal, TextInput, Toast } from "@/features/shell/ui";

const TARGET_LABEL: Record<string, string> = {
  task: "Tarefas",
  contact: "Contatos",
  company: "Empresas",
  deal: "Negócios",
  conversation: "Conversas",
  grupo: "Grupos",
  comunidade: "Comunidades",
  flow: "Flows",
};

type Alvo = NonNullable<Tag["appliesTo"]>[number];
const ALVOS = Object.keys(TARGET_LABEL) as Alvo[];

/**
 * O nome como o DOMÍNIO o compara (`nomeDeTagEmUso`: sem espaço nas pontas e sem
 * caixa): igual por este critério, a gravação é recusada, então o botão já nasce
 * desligado com o motivo (PADRÕES §10). A comparação sem acento, logo abaixo, é
 * só aviso: "Conta Tria" e "Conta Triá" o domínio aceita.
 */
const nomeDoDominio = (nome: string): string => nome.trim().toLocaleLowerCase("pt-BR");

/** Nome sem caixa nem acento: "Conta Tria" e "conta tria" são o mesmo nome para quem lê a lista. */
const nomeComparavel = (nome: string): string => nome.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

export default function TagsPage() {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // O diálogo de criar ou editar: `null` fechado, `"nova"` criando, ou o id em edição.
  const [editando, setEditando] = useState<"nova" | string | null>(null);
  const [nome, setNome] = useState("");
  const [cor, setCor] = useState("#7c3aed");
  const [alvos, setAlvos] = useState<readonly string[]>([]);
  const [erroDoDialogo, setErroDoDialogo] = useState<string | null>(null);

  const administra = administraOEspaco(state, memberId);
  const motivo = administra ? undefined : "Só quem administra o Espaço de Trabalho cria e edita Tags.";
  const report = (result: { ok: boolean; error?: string }, message: string) => {
    if (result.ok) {
      setError(null);
      setNotice(message);
    } else {
      setNotice(null);
      setError(result.error ?? "Não foi possível concluir a operação.");
    }
  };

  const tags = state.tags.filter((tag) => includeArchived || tag.lifecycle === "ativo");
  const archivedCount = state.tags.filter((tag) => tag.lifecycle !== "ativo").length;

  // Só o uso em Tarefas vem do servidor (`GET /tarefas/usos`, 18-18): Contato, Empresa, Negócio e Conversa moram nas
  // tabelas do CRM (3.4.7), e contá-los no CRM antigo mostraria um número que não é o do Espaço. Antes de a resposta
  // chegar o número é `undefined` (esqueleto), nunca um 0 inventado.
  const usos = useUsosDaConfiguracao();
  const usoEmTarefas = (tagId: string): number | undefined => (usos === undefined ? undefined : (usos.tags[tagId] ?? 0));
  // U-215: duas Tags com o mesmo nome não se distinguem na lista; a linha avisa, e o diálogo avisa antes de criar outra.
  // Contam só as fora da lixeira, como no domínio (a da lixeira pode repetir o nome).
  const foraDaLixeira = state.tags.filter((tag) => tag.lifecycle !== "naLixeira");
  const quantasComONome = new Map<string, number>();
  for (const tag of foraDaLixeira) {
    const chave = nomeComparavel(tag.name);
    quantasComONome.set(chave, (quantasComONome.get(chave) ?? 0) + 1);
  }
  const nomeRepetido = (tag: Tag): boolean => tag.lifecycle !== "naLixeira" && (quantasComONome.get(nomeComparavel(tag.name)) ?? 0) > 1;
  const outras = foraDaLixeira.filter((tag) => tag.id !== editando);
  /** A Tag que já tem este nome pelo critério do domínio: o domínio recusaria gravar. */
  const mesmoNome = nome.trim() === "" ? undefined : outras.find((tag) => nomeDoDominio(tag.name) === nomeDoDominio(nome));
  /** Igual só sem acento ("Conta Triá"): o domínio aceita, a tela só avisa. */
  const nomeParecido = nome.trim() === "" || mesmoNome ? undefined : outras.find((tag) => nomeComparavel(tag.name) === nomeComparavel(nome));

  const abrir = (tag?: Tag) => {
    setNome(tag?.name ?? "");
    setCor(tag?.color ?? "#7c3aed");
    setAlvos(tag?.appliesTo ? [...tag.appliesTo] : []);
    setErroDoDialogo(null);
    setEditando(tag?.id ?? "nova");
  };
  const fechar = () => {
    setEditando(null);
    setErroDoDialogo(null);
  };
  const salvar = () => {
    const input = { name: nome, color: cor, appliesTo: alvos as Alvo[] };
    const result = run((data, me) => (editando === "nova" || editando === null ? createTag(data, me, input) : updateTag(data, me, editando, input)));
    if (!result.ok) {
      setErroDoDialogo(result.error);
      return;
    }
    report(result, editando === "nova" ? `Tag “${result.value.name}” criada.` : `Tag “${result.value.name}” alterada.`);
    fechar();
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Tags"
        meta={fmt.contagem(tags.length, "Tag", "Tags")}
        actions={
          // Como Nova Equipe e Novo Papel (U-215): sem ícone, e o diálogo cria com "Criar Tag".
          <Button variant="primary" size="sm" onClick={() => abrir()} disabled={!administra} disabledReason={motivo ?? ""}>
            Nova Tag
          </Button>
        }
      />

      <ConfirmDialog
        modo="formulario"
        open={editando !== null}
        title={editando === "nova" ? "Nova Tag" : "Editar Tag"}
        description="A mesma Tag atravessa Tarefas, Contatos, Empresas, Negócios e Conversas. Sem família marcada, aplica-se a todas."
        confirmLabel={editando === "nova" ? "Criar Tag" : "Gravar"}
        {...(nome.trim() === ""
          ? { confirmDisabledReason: "Dê um nome à Tag." }
          : mesmoNome
            ? { confirmDisabledReason: `Já existe uma Tag “${mesmoNome.name.trim()}”.` }
            : {})}
        onConfirm={salvar}
        onCancel={fechar}
      >
        <div className="grid gap-3">
          {erroDoDialogo ? (
            <p role="alert" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}>
              {erroDoDialogo}
            </p>
          ) : null}
          <Field
            label="Nome"
            required
            {...(mesmoNome
              ? { hint: `Já existe uma Tag “${mesmoNome.name.trim()}”: escolha outro nome.` }
              : nomeParecido
                ? { hint: `Há uma Tag de nome parecido, “${nomeParecido.name.trim()}”.` }
                : {})}
          >
            {(id) => <TextInput id={id} value={nome} onChange={setNome} placeholder="Ex.: Urgente" />}
          </Field>
          <Field label="Cor">
            {(id) => (
              <span className="flex items-center gap-2">
                <input id={id} type="color" value={cor} onChange={(event) => setCor(event.target.value)} className="size-8 cursor-pointer rounded-[var(--r-caixa)] border-0 bg-transparent p-0" />
                <Pilula cor={cor}>{nome.trim() || "Tag"}</Pilula>
              </span>
            )}
          </Field>
          <Field label="Aplica-se a" hint="Vazio: todas as famílias.">
            {(id) => <MultiSelect id={id} values={alvos} onChange={setAlvos} options={ALVOS.map((a) => ({ value: a, label: TARGET_LABEL[a] ?? a }))} placeholder="Todas as famílias" />}
          </Field>
        </div>
      </ConfirmDialog>

      {archivedCount > 0 ? (
        <BarraDeFiltros>
          <label className="app-sm flex items-center gap-2" style={{ color: "var(--texto-3)" }}>
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(event) => setIncludeArchived(event.target.checked)}
              className="size-4 accent-[var(--acento)]"
            />
            Mostrar arquivadas ({fmt.number(archivedCount)})
          </label>
        </BarraDeFiltros>
      ) : null}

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
        {tags.length === 0 ? (
          <EmptyState
            title="Nenhuma Tag."
            hint={administra ? "Crie a primeira em “Nova Tag”: ela passa a ser oferecida nas Tarefas e no CRM." : "Quem administra o Espaço de Trabalho cria as Tags."}
          />
        ) : (
          <Section title="Tags" count={tags.length}>
            <table className="tabela">
              <thead>
                <tr>
                  <th className="app-coluna">Tag</th>
                  <th className="app-coluna">Aplica-se a</th>
                  <th className="app-coluna">Em uso nas Tarefas</th>
                  <th className="app-coluna">Estado</th>
                  <th className="app-coluna" />
                </tr>
              </thead>
              <tbody>
                {tags.map((tag) => {
                  const tarefas = usoEmTarefas(tag.id);
                  const ativa = tag.lifecycle === "ativo";
                  return (
                    <tr key={tag.id}>
                      <td>
                        <span className="flex flex-wrap items-center gap-2">
                          <Pilula cor={tag.color}>
                            {tag.name}
                          </Pilula>
                          {nomeRepetido(tag) ? <span className="app-meta" style={{ color: "var(--aviso)" }}>nome repetido</span> : null}
                        </span>
                      </td>
                      <td>
                        {/* "Todas" é o padrão: apagado, para a restrição (quando há) ser o que se vê (U-215). */}
                        {tag.appliesTo === undefined ? (
                          <span style={{ color: "var(--texto-3)" }}>todas</span>
                        ) : (
                          tag.appliesTo.map((target) => TARGET_LABEL[target] ?? target).join(", ")
                        )}
                      </td>
                      <td>
                        {tarefas === undefined ? (
                          <Esqueleto largura="5rem" altura="0.875rem" />
                        ) : tarefas === 0 ? (
                          <span style={{ color: "var(--texto-4)" }}>em nenhuma Tarefa</span>
                        ) : (
                          <span className="app-numero">{fmt.contagem(tarefas, "Tarefa", "Tarefas")}</span>
                        )}
                      </td>
                      <td>
                        {/* Fechamento · Frente B (U-272): a Tag é feminina, no texto da ativa e no selo da arquivada. */}
                        {ativa ? (
                          <span className="app-meta">ativa</span>
                        ) : (
                          <StateSeal state={tag.lifecycle} genero="feminino" />
                        )}
                      </td>
                      <td className="text-right">
                        <ActionMenu
                          label={`Ações de ${tag.name}`}
                          items={[
                            { label: "Editar", onSelect: () => abrir(tag), ...(motivo ? { disabledReason: motivo } : {}) },
                            ativa
                              ? {
                                  label: "Arquivar",
                                  destructive: true,
                                  onSelect: () => report(run((data, me) => archiveTag(data, me, tag.id)), `Tag “${tag.name}” arquivada.`),
                                  ...(motivo ? { disabledReason: motivo } : {}),
                                }
                              : {
                                  label: "Desarquivar",
                                  onSelect: () => report(run((data, me) => restoreTag(data, me, tag.id)), `Tag “${tag.name}” de volta.`),
                                  ...(motivo ? { disabledReason: motivo } : {}),
                                },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {/* Dito uma vez, embaixo da tabela, e não em cada linha (U-215). */}
            <p className="app-meta mt-2">O uso no CRM não aparece aqui.</p>
            <p className="app-meta mt-1">
              Arquivar uma Tag em uso não a retira dos registros: ela deixa de ser oferecida em novas
              atribuições e continua legível onde já está.
            </p>
          </Section>
        )}
      </CorpoDeTela>
    </div>
  );
}
