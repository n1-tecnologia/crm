"use client";

/**
 * NOVO FLOW (23, 12.1): Nome, Descrição, Categoria do provedor e o Canal
 * publicador. Nasce com a Versão 1 em rascunho e uma Tela; ao criar, a
 * pessoa vai direto ao construtor.
 *
 * WP6a (U-227): a navegação espera o SERVIDOR (checklist E1, como Espaço,
 * Pasta e Lista). Antes o diálogo navegava com o id da cópia local na hora, e
 * uma recusa transformava o construtor em "Flow não encontrado" sem dizer que
 * a criação falhou nem guardar o que foi digitado. Agora o botão fica em
 * "Criando…" até a resposta, e a recusa aparece aqui, com o formulário intacto.
 */

import { useEffect, useRef, useState } from "react";
import { useRunConfirmado } from "@/dados/store";
import { criarFlow } from "@n1/dominio/operations";
import type { CategoriaDeFlow } from "@n1/dominio/types";
import { ConfirmDialog, Field, Select, TextArea, TextInput } from "@/features/shell/ui";
import { useCanaisDasFerramentas, useCrmDasFerramentas } from "./crm-das-ferramentas";
import { CATEGORIA_DE_FLOW_LABEL, estadoDoCanal } from "./rotulos";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";

type AoCriarDepoisDeFechar = (flowId: string, nome: string) => void;

/**
 * `aoCriarDepoisDeFechar`: a pessoa cancelou (ou apertou Esc) durante o "Criando…" e o
 * servidor criou mesmo assim (a gravação já tinha saído). Quem cancelou fica onde está,
 * sem ser levado ao construtor um instante depois (C7): quem mostra a lista avisa.
 */
export function CriarFlowDialog({
  open,
  onClose,
  onCreated,
  aoCriarDepoisDeFechar,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onCreated: (flowId: string) => void;
  readonly aoCriarDepoisDeFechar?: AoCriarDepoisDeFechar;
}) {
  if (!open) return null;
  return <Formulario onClose={onClose} onCreated={onCreated} {...(aoCriarDepoisDeFechar ? { aoCriarDepoisDeFechar } : {})} />;
}

function Formulario({ onClose, onCreated, aoCriarDepoisDeFechar }: { readonly onClose: () => void; readonly onCreated: (flowId: string) => void; readonly aoCriarDepoisDeFechar?: AoCriarDepoisDeFechar }) {
  const runConfirmado = useRunConfirmado();
  // O diálogo ainda está aberto? Fechado durante o "Criando…", a resposta não navega.
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);
  // O Canal publicador vem de GET /canais (3.4.8), não do store.
  const canaisDoCrm = useCanaisDasFerramentas();
  const canais = canaisDoCrm.canaisDeWhatsApp;
  const crm = useCrmDasFerramentas(canaisDoCrm);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [categoria, setCategoria] = useState<CategoriaDeFlow>("formularioDeCadastro");
  const [canalEscolhido, setCanalEscolhido] = useState<string | null>(null);
  const canalId = canalEscolhido ?? canais.find((c) => c.conexao === "conectada")?.id ?? "";
  const setCanalId = setCanalEscolhido;
  const [erro, setErro] = useState<string | null>(null);
  const [criando, setCriando] = useState(false);

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title="Novo Flow"
      description="Um formulário que o Contato preenche dentro da Conversa. Nasce em rascunho, com uma Tela; você monta o resto no construtor e publica pelo Canal."
      confirmLabel="Criar e abrir o construtor"
      {...(criando ? { confirmDisabledReason: "Criando…", confirmCarregando: true } : nome.trim() ? {} : { confirmDisabledReason: "Dê um nome ao Flow." })}
      onConfirm={() => {
        if (criando) return;
        const { local, confirmado } = runConfirmado((data, me) => criarFlow(data, me, { nome, descricao, categoria, ...(canalId ? { canalId } : {}) }, crm));
        if (!local.ok) {
          setErro(semCodigoDeRegra(local.error));
          return;
        }
        setErro(null);
        setCriando(true);
        void confirmado.then((r) => {
          if (!vivo.current) {
            // Cancelado no meio: nada de navegar. Criado mesmo assim, quem mostra a lista diz.
            if (r.ok) aoCriarDepoisDeFechar?.(r.value.id, r.value.nome);
            return;
          }
          setCriando(false);
          if (r.ok) onCreated(r.value.id);
          else setErro(`Não foi possível criar o Flow: ${semCodigoDeRegra(r.error)}`);
        });
      }}
      onCancel={onClose}
    >
      <div className="grid gap-4">
        <Field label="Nome" required>
          {(id) => <TextInput id={id} value={nome} onChange={setNome} placeholder="Por exemplo: Agendamento da consulta" />}
        </Field>
        <Field label="Descrição" hint="Uso interno.">
          {(id) => <TextArea id={id} value={descricao} onChange={setDescricao} rows={2} placeholder="Para que serve este Flow" />}
        </Field>
        {/* Terceira passada · P3-1 (U-159): Categoria e Canal publicador, cada um na sua linha. Lado a lado, num diálogo
            estreito, cada gatilho ficava com uns 163 px e "Formulário de cadastro" cortava no gatilho e na lista aberta
            (que tem a largura dele). */}
        <Field label="Categoria" required hint="Exigida pelo provedor na publicação.">
          {(id) => <Select id={id} value={categoria} onChange={(v) => setCategoria(v as CategoriaDeFlow)} options={(Object.keys(CATEGORIA_DE_FLOW_LABEL) as CategoriaDeFlow[]).map((c) => ({ value: c, label: CATEGORIA_DE_FLOW_LABEL[c] }))} />}
        </Field>
        <Field label="Canal publicador" hint="Pode ficar para depois; publicar exige um Canal conectado.">
          {(id) => <Select id={id} value={canalId} onChange={setCanalId} placeholder="Escolher depois" options={[{ value: "", label: "Escolher depois" }, ...canais.map((c) => ({ value: c.id, label: c.nome, detail: estadoDoCanal(c.conexao) }))]} />}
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
