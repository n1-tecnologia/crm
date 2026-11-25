"use client";

/**
 * NOVA HABILIDADE (18, 12.1): Nome e Descrição. Nasce ativa, com a Versão 1
 * em rascunho vazia — escrever as instruções, publicar e conceder são atos
 * seguintes, na ficha, para onde "Criar e abrir" leva.
 *
 * WP6a (U-149): o nome repetido é dito ENQUANTO se digita, embaixo do campo, e
 * desliga o "Criar e abrir" com a mesma frase. A regra é a do domínio
 * (RN-HAB-02, `nomeEmUso`): entre as Habilidades do Espaço que não estão na
 * lixeira, sem diferenciar maiúsculas nem espaços nas pontas. Antes, só a
 * recusa do envio contava.
 */

import { useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { criarHabilidade, recusaDeConvidado } from "@n1/dominio/operations";
import { ConfirmDialog, Field, limparMotivoDoDominio, TextArea, TextInput } from "@/features/shell/ui";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";

export function NovaHabilidadeDialog({
  open,
  onClose,
  onDone,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (message: string, skillId: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  // O nome já em uso, pela regra da operação: só as do Espaço, fora da lixeira, sem diferenciar maiúsculas.
  const alvo = nome.trim().toLocaleLowerCase("pt-BR");
  const homonima = alvo
    ? state.skills.find((s) => s.ownership === "workspace" && s.lifecycle !== "naLixeira" && s.name.trim().toLocaleLowerCase("pt-BR") === alvo)
    : undefined;
  const nomeRepetido = homonima
    ? homonima.lifecycle === "arquivado"
      ? "Já existe uma Habilidade arquivada com esse nome."
      : "Já existe uma Habilidade com esse nome."
    : undefined;

  // A mesma frase que a operação usaria: quem não pode criar sabe antes do clique.
  const convidado = limparMotivoDoDominio(recusaDeConvidado(state, memberId, "cria Habilidade"));
  const motivo = convidado ? semCodigoDeRegra(convidado) : !nome.trim() ? "Dê um nome à Habilidade." : nomeRepetido;

  const reset = () => {
    setNome("");
    setDescricao("");
    setErro(null);
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      title="Nova Habilidade"
      description="Nasce ativa, com a Versão 1 em rascunho: escreva as instruções, publique e conceda a um Agente."
      confirmLabel="Criar e abrir"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => {
        const r = run((data, me) => criarHabilidade(data, me, { name: nome, description: descricao }));
        if (!r.ok) {
          setErro(semCodigoDeRegra(r.error));
          return;
        }
        reset();
        onDone(`Habilidade “${r.value.name}” criada, com a Versão 1 em rascunho.`, r.value.id);
      }}
      onCancel={() => {
        reset();
        onClose();
      }}
    >
      <div className="grid gap-4">
        <Field label="Nome" required hint="Único entre as Habilidades do Espaço de Trabalho." {...(nomeRepetido ? { error: nomeRepetido } : {})}>
          {(id) => <TextInput id={id} value={nome} onChange={setNome} placeholder="Por exemplo: Sugerir próximo passo" invalid={nomeRepetido !== undefined} />}
        </Field>
        <Field label="Descrição" hint="O que a Habilidade faz, para quem a concede.">
          {(id) => <TextArea id={id} value={descricao} onChange={setDescricao} rows={2} placeholder="Uma competência reutilizável que um Agente exerce" />}
        </Field>
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
