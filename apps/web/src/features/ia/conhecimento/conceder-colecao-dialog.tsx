"use client";

/**
 * DAR ACESSO A UM AGENTE (20, 17.3): a Concessão vive na Coleção, e o Agente
 * a exibe como "Conhecimento acessível" — visão derivada (DO-CNH-12). Um dos
 * dois lados vem fixo: da ficha da Coleção, a Coleção; da ficha do Agente, o
 * Agente. `ver` é obrigatória; `criar` e `editar` são o que o produto pedir.
 */

import { useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { concederColecao, recusaNaColecao, type AcaoDaConcessao } from "@n1/dominio/operations";
import { LIFECYCLE_LABEL } from "@/features/shell/format";
import { ConfirmDialog, Field, MultiSelect, Select } from "@/features/shell/ui";
import { estadoDaColecao, GRANT_ACTION_LABEL } from "./rotulos";
import { motivoSemCodigo, semCodigoDeRegra } from "@/features/shell/sem-codigo";

const ACOES: readonly AcaoDaConcessao[] = ["ver", "criar", "editar"];

const DETALHE_DA_ACAO: Record<AcaoDaConcessao, string> = {
  ver: "consultar os Documentos",
  criar: "adicionar Documentos por Ferramenta",
  editar: "criar Versões por Ferramenta",
};

/** WP6a (U-162): "ver" vem marcada e não sai — sem ela o Agente não consulta nada. */
const VER_OBRIGATORIA = "Obrigatória: sem ela o Agente não consulta a Coleção.";

/**
 * O lado que o diálogo recebe fixo, como texto: o rótulo, o nome e o detalhe (U-025). Não se escolhe, então não tem
 * borda, seta nem parada de Tab.
 */
function LadoFixo({ rotulo, valor, detalhe }: { readonly rotulo: string; readonly valor: string; readonly detalhe?: string }) {
  return (
    <dl data-lado-fixo="">
      <dt className="rotulo">{rotulo}</dt>
      <dd className="app-base" style={{ color: "var(--texto)" }}>
        {valor}
      </dd>
      {detalhe ? <dd className="app-meta">{detalhe}</dd> : null}
    </dl>
  );
}

export function ConcederColecaoDialog({
  colecaoId: colecaoFixa,
  agentId: agenteFixo,
  open,
  onClose,
  onDone,
}: {
  readonly colecaoId?: string;
  readonly agentId?: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (message: string, grantId: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const [colecaoId, setColecaoId] = useState(colecaoFixa ?? "");
  const [agentId, setAgentId] = useState(agenteFixo ?? "");
  const [acoes, setAcoes] = useState<readonly string[]>(["ver"]);
  const [erro, setErro] = useState<string | null>(null);

  const colecoes = state.collections.filter((c) => c.lifecycle !== "naLixeira");
  const colecao = state.collections.find((c) => c.id === colecaoId);
  // Quem decide é quem administra a Coleção, não quem governa o Agente (17.3):
  // qualquer Agente fora da lixeira recebe acesso.
  const agentes = state.agents.filter((a) => a.lifecycle !== "naLixeira");
  const agente = state.agents.find((a) => a.id === agentId);
  const jaTem = colecao !== undefined && agente !== undefined && state.collectionGrants.some((g) => g.collectionId === colecao.id && g.agentId === agente.id);

  const recusaDaColecao = (c: (typeof colecoes)[number]): string | undefined => motivoSemCodigo(recusaNaColecao(state, memberId, c, "administrar"));

  const motivo = !colecao
    ? "Escolha a Coleção."
    : (recusaDaColecao(colecao) ??
      (!agente
        ? "Escolha o Agente."
        : agente.lifecycle === "naLixeira"
          ? "Um Agente na lixeira não recebe acesso."
          : jaTem
            ? "Este Agente já tem acesso a esta Coleção: revogue e conceda de novo para mudar as ações."
            : !acoes.includes("ver")
              ? "Toda Concessão a Agente inclui ver."
              : undefined));

  const reset = () => {
    setColecaoId(colecaoFixa ?? "");
    setAgentId(agenteFixo ?? "");
    setAcoes(["ver"]);
    setErro(null);
  };

  const confirmar = () => {
    const actions = ACOES.filter((a) => acoes.includes(a));
    const result = run((data, me) => concederColecao(data, me, colecaoId, { agentId, actions }));
    if (!result.ok) {
      setErro(semCodigoDeRegra(result.error));
      return;
    }
    reset();
    onDone(`Acesso a “${colecao?.name ?? colecaoId}” concedido a ${agente?.name ?? agentId}.`, result.value.id);
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      // WP6a (U-141): o mesmo verbo no botão que abre, no título e na confirmação ("Dar acesso"); da ficha
      // do Agente, o título já diz quem recebe.
      title={agenteFixo !== undefined ? `Dar a ${agente?.name ?? "este Agente"} acesso a uma Coleção` : colecaoFixa !== undefined ? `Dar a um Agente acesso a “${colecao?.name ?? "esta Coleção"}”` : "Dar a um Agente acesso a uma Coleção"}
      description="O Agente passa a consultar os Documentos da Coleção. Quando ele age em nome de alguém, só vê o que essa pessoa também vê."
      confirmLabel="Dar acesso"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={confirmar}
      onCancel={() => {
        reset();
        onClose();
      }}
    >
      <div className="grid gap-5">
        {/*
          U-025 — o lado que vem fixo (a Coleção da ficha dela, o Agente da ficha dele) é texto, não um seletor
          desligado igual aos que se escolhem.
        */}
        {colecaoFixa !== undefined ? (
          <LadoFixo
            rotulo="Coleção"
            valor={colecao?.name ?? "Coleção não encontrada"}
            {...(colecao ? { detalhe: colecao.isPrivate ? "privada" : estadoDaColecao(colecao.lifecycle) } : {})}
          />
        ) : (
          <Field label="Coleção" required>
            {(id) => (
              <Select
                id={id}
                value={colecaoId}
                onChange={setColecaoId}
                searchable
                placeholder="Escolher a Coleção"
                options={colecoes.map((c) => {
                  const recusa = recusaDaColecao(c);
                  return {
                    value: c.id,
                    label: c.name,
                    // Fechamento · Frente B (U-272, revisão): o estado da Coleção no feminino, como o "privada" ao lado.
                    detail: c.isPrivate ? "privada" : estadoDaColecao(c.lifecycle),
                    ...(recusa ? { disabledReason: recusa } : {}),
                  };
                })}
              />
            )}
          </Field>
        )}
        {agenteFixo !== undefined ? (
          <LadoFixo rotulo="Agente" valor={agente?.name ?? "Agente não encontrado"} {...(agente ? { detalhe: LIFECYCLE_LABEL[agente.lifecycle] ?? agente.lifecycle } : {})} />
        ) : (
          <Field label="Agente" required>
            {(id) => (
              <Select
                id={id}
                value={agentId}
                onChange={setAgentId}
                searchable
                placeholder="Escolher o Agente"
                options={agentes.map((a) => {
                  const jaConcedido = colecao !== undefined && state.collectionGrants.some((g) => g.collectionId === colecao.id && g.agentId === a.id);
                  return {
                    value: a.id,
                    label: a.name,
                    detail: LIFECYCLE_LABEL[a.lifecycle] ?? a.lifecycle,
                    ...(jaConcedido ? { disabledReason: "Já tem acesso a esta Coleção." } : {}),
                  };
                })}
              />
            )}
          </Field>
        )}
        <Field label="Ações" required hint="Ver vem sempre. Criar e editar só valem por Ferramenta com permissão.">
          {(id) => (
            <MultiSelect
              id={id}
              values={acoes}
              onChange={(valores) => setAcoes(valores.includes("ver") ? valores : ["ver", ...valores])}
              placeholder="Escolher as ações"
              options={ACOES.map((a) => ({ value: a, label: GRANT_ACTION_LABEL[a], detail: DETALHE_DA_ACAO[a], ...(a === "ver" ? { disabledReason: VER_OBRIGATORIA } : {}) }))}
            />
          )}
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
