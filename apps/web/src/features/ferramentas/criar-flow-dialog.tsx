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
 *
 * Terceira passada · P3-9 (r2-escritor-b-1-01): no molde do U-224 (Criar Espaço,
 * Pasta e Lista), o "Criando…" não volta atrás quando o servidor aceita. O botão
 * passa a "Abrindo o construtor…", desligado, e o corpo diz que o Flow foi criado,
 * até a navegação fechar o diálogo: antes ele voltava aceso por uns segundos, e
 * um segundo clique criava outro Flow. Quem fecha nesse meio fica na lista, com o
 * aviso de que o Flow foi criado (`aoCriarDepoisDeFechar`, como no "Criando…").
 *
 * Terceira passada · P3-9 (r2-escritor-b-1-02): o erro diz de qual campo é. O do
 * Nome mora embaixo do Nome, ligado a ele (`aria-invalid`, `aria-describedby`), e
 * some quando o Nome muda; o do Canal some quando o Canal muda. O pé fica para o
 * erro do Canal (o `Select` do sistema não tem como apontar a frase) e para o que
 * não é de campo nenhum (o do servidor, o do Membro).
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

/** A recusa e o campo de que ela fala (`OperationResult.field`: "nome", "canal"; sem campo, a do servidor ou a do Membro). */
interface ErroDoFlow {
  readonly texto: string;
  readonly campo?: string;
}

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
  const [erro, setErro] = useState<ErroDoFlow | null>(null);
  const [criando, setCriando] = useState(false);
  // O Flow que o servidor criou: o diálogo fica em "Abrindo o construtor…" até a navegação fechá-lo.
  const [criado, setCriado] = useState<{ readonly id: string; readonly nome: string } | null>(null);
  const erroDoNome = erro?.campo === "nome" ? erro.texto : undefined;
  const erroDoPe = erro && erro.campo !== "nome" ? erro.texto : undefined;
  const setCanalId = (valor: string) => {
    setCanalEscolhido(valor);
    if (erro?.campo === "canal") setErro(null);
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title="Novo Flow"
      description="Um formulário que o Contato preenche dentro da Conversa. Nasce em rascunho, com uma Tela; você monta o resto no construtor e publica pelo Canal."
      confirmLabel="Criar e abrir o construtor"
      {...(criando
        ? { confirmDisabledReason: criado ? "Abrindo o construtor…" : "Criando…", confirmCarregando: true }
        : nome.trim()
          ? {}
          : { confirmDisabledReason: "Dê um nome ao Flow." })}
      onConfirm={() => {
        if (criando) return;
        const { local, confirmado } = runConfirmado((data, me) => criarFlow(data, me, { nome, descricao, categoria, ...(canalId ? { canalId } : {}) }, crm));
        if (!local.ok) {
          setErro({ texto: semCodigoDeRegra(local.error), ...(local.field ? { campo: local.field } : {}) });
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
          if (r.ok) {
            // r2-escritor-b-1-01: o "criando" fica ligado até a navegação fechar o diálogo (quem fecha é ela, como no U-224).
            setCriado({ id: r.value.id, nome: r.value.nome });
            onCreated(r.value.id);
            return;
          }
          setCriando(false);
          // A recusa do servidor que diz o campo do Nome vai para baixo dele; o resto, ao pé, com o que aconteceu.
          setErro(
            r.field === "nome"
              ? { texto: semCodigoDeRegra(r.error), campo: "nome" }
              : { texto: `Não foi possível criar o Flow: ${semCodigoDeRegra(r.error)}`, ...(r.field ? { campo: r.field } : {}) },
          );
        });
      }}
      onCancel={() => {
        // Fechado durante o "Abrindo o construtor…": o Flow existe, e quem mostra a lista avisa (a pessoa fica nela).
        if (criado) aoCriarDepoisDeFechar?.(criado.id, criado.nome);
        onClose();
      }}
    >
      <div className="grid gap-4">
        <Field label="Nome" required>
          {(id) => (
            <>
              <TextInput
                id={id}
                value={nome}
                onChange={(texto) => {
                  setNome(texto);
                  // O erro do Nome some assim que o Nome muda (o molde do Novo Funil): a frase volta, se for o caso, no próximo Criar.
                  if (erro?.campo === "nome") setErro(null);
                }}
                placeholder="Por exemplo: Agendamento da consulta"
                invalid={erroDoNome !== undefined}
                {...(erroDoNome ? { "aria-describedby": `${id}-erro` } : {})}
              />
              {erroDoNome ? (
                <p id={`${id}-erro`} role="alert" className="ajuda" data-erro="true">
                  {erroDoNome}
                </p>
              ) : null}
            </>
          )}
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
        {criado ? (
          <p role="status" className="app-base" style={{ color: "var(--texto-2)" }}>
            Flow “{criado.nome}” criado. Abrindo o construtor…
          </p>
        ) : erroDoPe ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erroDoPe}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
