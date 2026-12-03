"use client";

/**
 * IMPORTAR DO CANAL — o Canal lê os grupos de que participa e cria os que
 * ainda não existem, com Participações `importado` e Captação inativa até o
 * Membro decidir (DO-GRP-05). O diálogo diz quantos o provedor conhece e
 * quantos já estão aqui antes de importar.
 */

import { useState } from "react";
import { useData, useRun } from "@/dados/store";
import { GRUPOS_NO_PROVEDOR, importarGruposDoCanal, recusaDoCanal } from "@n1/dominio/operations";
import type { Report } from "@/features/shell/ficha";
import { ConfirmDialog, contagem, Field, formatarNumero, limparMotivoDoDominio, Select, TextoTruncado } from "@/features/shell/ui";
import { crmParaSimular, montarCrmDasFerramentas, useCanaisDasFerramentas } from "./crm-das-ferramentas";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";

export function ImportarGruposDialog({ open, onClose, report }: { readonly open: boolean; readonly onClose: () => void; readonly report: Report }) {
  if (!open) return null;
  return <Formulario onClose={onClose} report={report} />;
}

function Formulario({ onClose, report }: { readonly onClose: () => void; readonly report: Report }) {
  const state = useData((data) => data);
  const run = useRun();
  // O Canal vem de GET /canais (3.4.8), não do store.
  const canaisDoCrm = useCanaisDasFerramentas();
  const canais = canaisDoCrm.canaisDeWhatsApp;
  const [canalEscolhido, setCanalEscolhido] = useState<string | null>(null);
  const canalId = canalEscolhido ?? canais.find((c) => c.conexao === "conectada")?.id ?? "";
  const [erro, setErro] = useState<string | null>(null);
  const canal = canais.find((c) => c.id === canalId);
  const crm = montarCrmDasFerramentas(canaisDoCrm);
  const recusa = limparMotivoDoDominio(recusaDoCanal(state, canalId || undefined, "gruposAdministraveis", crm));
  const noProvedor = canal ? (GRUPOS_NO_PROVEDOR[canal.identificadorExterno] ?? []) : [];
  const existentes = new Set(state.grupos.map((g) => g.identificadorExterno));
  const novos = noProvedor.filter((g) => !existentes.has(g.jid));

  const confirmar = () => {
    // O servidor acha (ou cria) o Contato de cada Participante e descarta este `crm`; localmente, os
    // números ainda sem Contato ganham um Contato só da execução otimista (RN-GRP-10).
    const r = run((data, me) => importarGruposDoCanal(data, me, canalId, crmParaSimular("importarGruposDoCanal", data, [canalId], canaisDoCrm)));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    report(r, `${contagem(r.value.importados.length, "Grupo importado", "Grupos importados")}; ${contagem(r.value.jaExistiam, "já existia", "já existiam")}. Captação inativa até você ativá-la.`);
    onClose();
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title="Importar Grupos do Canal"
      description="O Canal lê os grupos de que participa. Os que já existem aqui não são duplicados; os novos entram com Participações importadas e Captação inativa."
      confirmLabel={novos.length === 0 ? "Nada a importar" : `Importar ${formatarNumero(novos.length)}`}
      {...(recusa ? { confirmDisabledReason: recusa } : novos.length === 0 ? { confirmDisabledReason: "Todos os grupos deste Canal já estão na plataforma." } : {})}
      onConfirm={confirmar}
      onCancel={onClose}
    >
      <div className="grid gap-4">
        <Field label="Canal" required>
          {(id) => (
            <Select
              id={id}
              value={canalId}
              onChange={setCanalEscolhido}
              placeholder="Escolher o Canal"
              options={canais.map((c) => {
                const r = limparMotivoDoDominio(recusaDoCanal(state, c.id, "gruposAdministraveis", crm));
                return { value: c.id, label: c.nome, detail: `${formatarNumero((GRUPOS_NO_PROVEDOR[c.identificadorExterno] ?? []).length)} no provedor`, ...(r ? { disabledReason: r } : {}) };
              })}
            />
          )}
        </Field>
        {canal ? (
          <ul className="pilha-solta">
            {noProvedor.map((g) => (
              <li key={g.jid} className="item-solto">
                <span className="min-w-0 flex-1">
                  <TextoTruncado className="app-md" style={{ color: "var(--texto)" }}>
                    {g.nome}
                  </TextoTruncado>
                  <TextoTruncado className="app-meta">{`${contagem(g.participantes.length + 1, "participante", "participantes")} · Canal ${g.papelDoCanal}`}</TextoTruncado>
                </span>
                <span className="app-meta">{existentes.has(g.jid) ? "já existe" : "novo"}</span>
              </li>
            ))}
            {noProvedor.length === 0 ? <li className="app-meta px-2 py-1">O provedor não lista grupos para este Canal.</li> : null}
          </ul>
        ) : null}
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
