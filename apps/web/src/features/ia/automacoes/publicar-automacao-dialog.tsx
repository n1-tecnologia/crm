"use client";

/**
 * PUBLICAR A VERSÃO EM RASCUNHO (19, 12.2): a confirmação diz o que a Versão
 * faz — Gatilho, Condições, Ações — e, se a validação ainda aponta problemas,
 * lista-os e desliga o botão com o mesmo motivo que `publishAutomation`
 * responderia (RN-AUT-07). A vigente passa a obsoleta no mesmo ato; uma
 * Automação em rascunho passa a ativa.
 *
 * WP6a (U-233): a Versão em que nenhuma Ação roda hoje publica, mas o aviso
 * vem aqui também, antes do clique.
 */

import { useState } from "react";
import { useRun } from "@/dados/store";
import { publishAutomation, type ProblemaDeAutomacao } from "@n1/dominio/operations";
import type { Automation, AutomationVersion } from "@n1/dominio/types";
import type { Report } from "@/features/shell/ficha";
import { ConfirmDialog } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";
import { ListaDeProblemas, contarProblemas, type ItemDaValidacao } from "../lista-de-problemas";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";
import { resumoDoGatilho } from "./automacao-spec";

export function PublicarAutomacaoDialog({
  automation,
  rascunho,
  vigente,
  problemas,
  nenhumaAcaoRoda = false,
  onClose,
  report,
}: {
  readonly automation: Automation;
  readonly rascunho: AutomationVersion;
  readonly vigente: AutomationVersion | undefined;
  readonly problemas: readonly ProblemaDeAutomacao[];
  readonly nenhumaAcaoRoda?: boolean;
  readonly onClose: () => void;
  readonly report: Report;
}) {
  const run = useRun();
  const fmt = useFormat();
  const [erro, setErro] = useState<string | null>(null);
  const motivo =
    problemas.length === 0
      ? undefined
      : problemas.length === 1
        ? semCodigoDeRegra(problemas[0]?.mensagem ?? "")
        : `Corrija antes de publicar: ${contarProblemas(problemas.length)}.`;
  const itens: ItemDaValidacao[] = [
    ...problemas.map((p) => ({ mensagem: p.mensagem, tipo: "problema" as const })),
    ...(nenhumaAcaoRoda ? [{ mensagem: "Nenhuma Ação desta Versão roda hoje: publicada, a Automação não faz nada acontecer.", tipo: "aviso" as const }] : []),
  ];
  return (
    <ConfirmDialog
      open
      title={`Publicar a Versão ${rascunho.number}?`}
      description={
        vigente
          ? `A Versão ${vigente.number}, hoje publicada, passa a obsoleta no mesmo ato. Execuções já em curso seguem na Versão que as iniciou.`
          : automation.lifecycle === "rascunho"
            ? "Esta passa a ser a Versão vigente e a Automação passa a ativa: a partir daqui o Gatilho dispara Execuções reais."
            : "Esta passa a ser a Versão vigente: a partir daqui o Gatilho dispara Execuções reais."
      }
      confirmLabel="Publicar"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => {
        const r = run((data, me) => publishAutomation(data, me, automation.id));
        if (!r.ok) {
          setErro(semCodigoDeRegra(r.error));
          return;
        }
        report(r, vigente ? `Versão ${r.value.number} publicada. A Versão ${vigente.number} passou a obsoleta.` : `Versão ${r.value.number} publicada.`);
        onClose();
      }}
      onCancel={onClose}
    >
      <div className="grid gap-3">
        <p className="app-base" style={{ color: "var(--texto)" }}>
          Gatilho {resumoDoGatilho(rascunho.trigger)} · {fmt.contagem(rascunho.conditions.length, "Condição", "Condições")} · {fmt.contagem(rascunho.actions.length, "Ação", "Ações")}
        </p>
        {/* Terceira passada · P3-9 (U-233): com o aviso de que nenhuma Ação roda, a manchete não diz que "pode ser
            publicada" como se publicar fizesse algo: diz só que nada impede, e sai do verde (`ListaDeProblemas`). */}
        <ListaDeProblemas itens={itens} semProblema={nenhumaAcaoRoda ? "Nenhum problema impede a publicação." : "Nenhum problema: a Versão pode ser publicada."} />
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
