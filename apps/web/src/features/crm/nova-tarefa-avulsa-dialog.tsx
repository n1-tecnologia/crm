"use client";

/**
 * NOVA TAREFA AVULSA — a Tarefa de uma Lista OPERACIONAL criada a partir da
 * Conversa (WP3 do pente fino, revisão).
 *
 * Na Caixa de Entrada o "Criar Tarefa" (o botão do fio, o "Criar Tarefa…" do ⋯ e
 * o botão do painel do Contato) abre o diálogo da Tarefa conversacional, com o
 * Contato e o Canal da Conversa, e ele só oferece Listas conversacionais. A
 * Tarefa de trabalho comum que nasce no meio de um atendimento ("conferir o
 * contrato", "pedir a nota ao fornecedor"), que o formulário curto do fio criava
 * antes do WP3, ficaria sem caminho: este diálogo é esse caminho, no ⋯ da
 * Conversa ("Criar Tarefa avulsa…").
 *
 * A Lista (as operacionais ativas ao alcance de quem cria), o título e, só quando
 * a Lista enxerga mais de um, o Tipo. A Tarefa nasce com quem cria como
 * Responsável, pela operação de sempre (`createTask`, a mesma do formulário curto
 * do fio), sem Contato nem Canal: uma Lista operacional não os guarda. A recusa
 * do domínio aparece dentro do diálogo, que continua aberto.
 *
 * Quem hospeda renderiza sempre e controla por `open`; cada abertura parte vazia
 * (derivado no render, como o diálogo da Tarefa conversacional).
 */

import { useState } from "react";
import { containerPath, memberReachesContainer } from "@n1/dominio/derive";
import { createTask } from "@n1/dominio/operations";
import { useData, useRun, useSession } from "@/dados/store";
import { SeletorDeTipoDeTarefa } from "@/features/estrutura/seletor-de-tipo";
import { ConfirmDialog, Field, Select, TextInput } from "@/features/shell/ui";

export function NovaTarefaAvulsaDialog({
  open,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  /** A Tarefa nasceu: o aviso que a tela mostra, nomeando-a (§20, criação derivada). */
  readonly onDone: (mensagem: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const [listId, setListId] = useState("");
  const [titulo, setTitulo] = useState("");
  /** O Tipo escolhido; `undefined` até o seletor pôr o padrão da Lista (ou a Lista ter um só). */
  const [tipo, setTipo] = useState<string | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);

  const reset = () => {
    setListId("");
    setTitulo("");
    setTipo(undefined);
    setErro(null);
  };

  // Cada abertura parte vazia: derivado no render quando `open` muda, nunca num efeito.
  const [abertoAntes, setAbertoAntes] = useState(open);
  if (open !== abertoAntes) {
    setAbertoAntes(open);
    if (open) reset();
  }

  const listas = state.lists.filter(
    (lista) => lista.lifecycle === "ativo" && lista.modeloDeTarefa !== "conversacional" && memberReachesContainer(state, memberId, "list", lista.id),
  );
  const caminhoDe = (id: string) =>
    containerPath(state, "list", id)
      .map((no) => no.name)
      .join(" › ");
  const motivo = listId === "" ? "Escolha a Lista." : titulo.trim() === "" ? "Dê um título à Tarefa." : undefined;

  const confirmar = () => {
    const nome = titulo.trim();
    const resultado = run((data, membro) =>
      createTask(data, membro, {
        listId,
        title: nome,
        assignees: [{ kind: "member", id: membro }],
        ...(tipo ? { taskTypeId: tipo } : {}),
      }),
    );
    if (!resultado.ok) {
      setErro(resultado.error);
      return;
    }
    reset();
    onDone(`Tarefa “${nome}” criada e atribuída a você.`);
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      title="Nova Tarefa avulsa"
      description="Uma Tarefa de Lista operacional, sem Contato nem Canal. Ela nasce com você como Responsável."
      confirmLabel="Criar"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={confirmar}
      onCancel={() => {
        reset();
        onClose();
      }}
    >
      <div className="grid gap-4">
        <Field label="Lista" required hint="Só Listas operacionais: a Tarefa com o Contato e o Canal é a do “Criar Tarefa”.">
          {(id) => (
            <Select
              id={id}
              value={listId}
              onChange={(valor) => {
                setListId(valor);
                setTipo(undefined);
              }}
              searchable
              placeholder={listas.length === 0 ? "Nenhuma Lista operacional ao seu alcance" : "Escolher a Lista"}
              disabled={listas.length === 0}
              disabledReason="Nenhuma Lista operacional ativa está ao seu alcance."
              options={listas.map((lista) => ({ value: lista.id, label: lista.name, detail: caminhoDe(lista.id) }))}
            />
          )}
        </Field>
        <Field label="Título" required>
          {(id) => <TextInput id={id} value={titulo} onChange={setTitulo} required placeholder="Por exemplo: Conferir o contrato" />}
        </Field>
        {/* O Tipo, depois da Lista: é ela que diz quais existem (o seletor some quando há um só). */}
        {listId !== "" ? <SeletorDeTipoDeTarefa state={state} listId={listId} value={tipo} onChange={setTipo} largura="100%" /> : null}
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
