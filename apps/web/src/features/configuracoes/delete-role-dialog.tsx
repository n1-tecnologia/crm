"use client";

/**
 * D14 — Excluir Papel personalizado, aberto por `?excluir-papel=<papel>`.
 *
 * A remoção EXIGE o Papel de destino dos titulares e é aplicada no mesmo ato:
 * um Papel excluído sem destino deixaria Membros e Agentes apontando para nada.
 *
 * INV-ET-13 — o destino de um Agente nunca é Proprietário nem Administrador,
 * nem Papel com base num deles. Por isso os dois grupos escolhem separado, e a
 * lista do grupo dos Agentes já não oferece o que a regra proíbe.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useData, useRun } from "@/dados/store";
import { deleteRole, roleHolders } from "@n1/dominio/operations";
import { ConfirmDialog, contagem, Field, formatarNumero, Painel, Select } from "@/features/shell/ui";
import { tetoDoPapel } from "./nome-da-base";

export const DELETE_ROLE_PARAM = "excluir-papel";

export function useDeleteRoleDialog(): {
  readonly deletingRoleId: string | null;
  readonly openDeleteRole: (roleId: string) => void;
  readonly closeDeleteRole: () => void;
} {
  const router = useRouter();
  const query = useSearchParams();
  /*
   * Terceira passada · P3-6 (r2-fin-1-02): o caminho é lido NA HORA do gesto, não no render (o molde do WP4 e do
   * N-crm-01, `useCreateContainerDialog` e `caminhoAgora` do CRM). Logo depois de uma navegação suave a página rende
   * antes de o App Router gravar o endereço novo, e Papéis, sem leitura assíncrona, não rende de novo: o caminho lido
   * no render ficava o da tela ANTERIOR. O "Excluir…" de um Papel aberto vindo de Tags mandava para
   * `/configuracoes/tags?excluir-papel=…`, onde ninguém monta o diálogo, e nada abria.
   */
  const caminhoAgora = () => (typeof window === "undefined" ? "" : window.location.pathname);

  return {
    deletingRoleId: query.get(DELETE_ROLE_PARAM),
    openDeleteRole: (roleId) => {
      const next = new URLSearchParams(query.toString());
      next.set(DELETE_ROLE_PARAM, roleId);
      router.replace(`${caminhoAgora()}?${next}`, { scroll: false });
    },
    closeDeleteRole: () => {
      const next = new URLSearchParams(query.toString());
      next.delete(DELETE_ROLE_PARAM);
      const pathname = caminhoAgora();
      router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false });
    },
  };
}

export function DeleteRoleDialog({
  roleId,
  onClose,
  onDone,
}: {
  readonly roleId: string | null;
  readonly onClose: () => void;
  readonly onDone: (message: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const [memberRoleId, setMemberRoleId] = useState("");
  const [agentRoleId, setAgentRoleId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const role = roleId === null ? undefined : state.roles.find((r) => r.id === roleId);
  if (!role) return null;

  const holders = roleHolders(state, role.id);
  const nonHuman = [...holders.agents, ...holders.automations];

  const memberTargets = state.roles.filter((option) => option.id !== role.id);
  // INV-ET-13 — o que a regra proíbe não é oferecido.
  const agentTargets = memberTargets.filter(
    (option) => option.base !== "proprietario" && option.base !== "administrador",
  );

  const membros = (n: number) => contagem(n, "Membro", "Membros");
  const naoHumanos = (n: number) => contagem(n, "Agente ou Automação", "Agentes ou Automações");
  const blockedReason = role.system
    ? "Um Papel de sistema não pode ser excluído."
    : holders.members.length > 0 && memberRoleId === ""
      ? `Escolha o Papel de destino: ${membros(holders.members.length)} ainda sem ele.`
      : nonHuman.length > 0 && agentRoleId === ""
        ? `Escolha o Papel de destino: ${naoHumanos(nonHuman.length)} ainda sem ele.`
        : undefined;
  const temTitulares = holders.members.length + nonHuman.length > 0;

  const reset = () => {
    setMemberRoleId("");
    setAgentRoleId("");
    setError(null);
  };

  const confirm = () => {
    const result = run((data, actingId) =>
      deleteRole(data, actingId, role.id, {
        ...(memberRoleId ? { memberRoleId } : {}),
        ...(agentRoleId ? { agentRoleId } : {}),
      }),
    );
    if (result.ok) {
      onDone(
        !temTitulares
          ? `Papel ${role.name} excluído.`
          : `Papel ${role.name} excluído. ${[
              holders.members.length > 0 ? membros(holders.members.length) : "",
              nonHuman.length > 0 ? naoHumanos(nonHuman.length) : "",
            ]
              .filter(Boolean)
              .join(" e ")} com o Papel novo.`,
      );
      reset();
      onClose();
    } else {
      setError(result.error);
    }
  };

  return (
    <ConfirmDialog
      modo="confirmacao"
      open={roleId !== null}
      title={`Excluir o Papel “${role.name}”`}
      // U-182: sem o termo "titular" e sem travessão.
      description={
        !temTitulares
          ? "Ninguém tem este Papel: ele sai sem mudar o Papel de ninguém."
          : "Quem tem este Papel recebe o Papel de destino no mesmo ato: ninguém fica sem Papel."
      }
      confirmLabel="Excluir Papel"
      destructive
      {...(blockedReason ? { confirmDisabledReason: blockedReason } : {})}
      onConfirm={confirm}
      onCancel={() => {
        reset();
        onClose();
      }}
    >
      {/* Sem quem tenha o Papel e sem erro, o diálogo não abre uma faixa vazia embaixo do texto (U-182). */}
      {temTitulares || error ? (
      <div className="grid gap-3">
        {holders.members.length > 0 ? (
          <>
            <Painel className="px-3 py-2">
              <p className="app-coluna">
                Membros com este Papel ({formatarNumero(holders.members.length)})
              </p>
              <p className="app-base mt-0.5" style={{ color: "var(--texto-3)" }}>
                {holders.members.map((holder) => holder.name).join(", ")}
              </p>
            </Painel>
            <Field label="Papel de destino dos Membros" hint="A base do destino define o novo teto de permissão.">
              {(id) => (
                <Select
                  id={id}
                  value={memberRoleId}
                  onChange={setMemberRoleId}
                  searchable
                  placeholder="Escolher Papel"
                  options={memberTargets.map((option) => ({
                    value: option.id,
                    label: option.name,
                    detail: option.system ? "sistema" : tetoDoPapel(option.base),
                  }))}
                />
              )}
            </Field>
          </>
        ) : null}

        {nonHuman.length > 0 ? (
          <>
            <Painel className="px-3 py-2">
              <p className="app-coluna">
                Agentes e Automações com este Papel ({formatarNumero(nonHuman.length)})
              </p>
              <p className="app-base mt-0.5" style={{ color: "var(--texto-3)" }}>
                {nonHuman.map((holder) => holder.name).join(", ")}
              </p>
            </Painel>
            {/* Terceira passada · P3-6 (U-182): sem o termo "titular", como o resto do diálogo. */}
            <Field
              label="Papel de destino dos Agentes"
              hint="Proprietário e Administrador não aparecem: um Agente nunca tem esses Papéis."
            >
              {(id) => (
                <Select
                  id={id}
                  value={agentRoleId}
                  onChange={setAgentRoleId}
                  searchable
                  placeholder="Escolher Papel"
                  options={agentTargets.map((option) => ({
                    value: option.id,
                    label: option.name,
                    detail: option.system ? "sistema" : tetoDoPapel(option.base),
                  }))}
                />
              )}
            </Field>
          </>
        ) : null}

        {error ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {error}
          </p>
        ) : null}
      </div>
      ) : null}
    </ConfirmDialog>
  );
}
