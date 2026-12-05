"use client";

/**
 * IMPORTAR GRUPOS — escolher, entre os grupos de que o número participa no WhatsApp, os que entram na plataforma
 * (Sessão 6, 6.3.2: nada entra sem ser escolhido). A lista vem da api (`GET /ferramentas/canais/:id/grupos-no-whatsapp`,
 * que pergunta à Evolution); a importação relê cada escolhido (`POST …/importar-grupos`) e cria os Grupos com as
 * Participações importadas e a Captação inativa até o Membro decidir (DO-GRP-05). Comunidades não aparecem (6.1.2).
 */

import { useState } from "react";
import useSWR from "swr";
import { importarGruposDoWhatsapp, listarGruposNoWhatsapp } from "@/dados/ferramentas";
import { useData } from "@/dados/store";
import { recusaDoCanal } from "@n1/dominio/operations";
import type { Report } from "@/features/shell/ficha";
import { Button, ConfirmDialog, contagem, Field, formatarNumero, limparMotivoDoDominio, Select, TextoTruncado } from "@/features/shell/ui";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";
import { montarCrmDasFerramentas, useCanaisDasFerramentas } from "./crm-das-ferramentas";
import { comAvisos, ENVIANDO_AO_WHATSAPP, useGestoNoWhatsapp } from "./gesto-no-whatsapp";

/** O teto da rota: até 50 grupos por importação. */
const TETO_POR_IMPORTACAO = 50;

const PAPEL: Record<string, string> = { administrador: "o número administra", participante: "o número é participante", ausente: "o número saiu" };

export function ImportarGruposDialog({ open, onClose, report }: { readonly open: boolean; readonly onClose: () => void; readonly report: Report }) {
  if (!open) return null;
  return <Formulario onClose={onClose} report={report} />;
}

function Formulario({ onClose, report }: { readonly onClose: () => void; readonly report: Report }) {
  const state = useData((data) => data);
  const { executar, ocupado } = useGestoNoWhatsapp();
  // O Canal vem de GET /canais (3.4.8), não do store.
  const canaisDoCrm = useCanaisDasFerramentas();
  const canais = canaisDoCrm.canaisDeWhatsApp;
  const crm = montarCrmDasFerramentas(canaisDoCrm);
  const recusaDe = (id: string | undefined) => limparMotivoDoDominio(recusaDoCanal(state, id, "gruposAdministraveis", crm));
  const [canalEscolhido, setCanalEscolhido] = useState<string | null>(null);
  // Enquanto a pessoa não escolheu, vale o primeiro número que administra grupos.
  const canalId = canalEscolhido ?? canais.find((c) => !recusaDe(c.id))?.id ?? "";
  const recusa = canaisDoCrm.pronto ? recusaDe(canalId || undefined) : undefined;
  const [escolhidos, setEscolhidos] = useState<ReadonlySet<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);

  const lista = useSWR(canalId && !recusa ? ["ferramentas/grupos-no-whatsapp", canalId] : null, () => listarGruposNoWhatsapp(canalId), {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });
  const grupos = lista.data?.grupos ?? [];
  const novos = grupos.filter((g) => g.grupoId === undefined);

  const trocarCanal = (id: string) => {
    setCanalEscolhido(id);
    setEscolhidos(new Set());
    setErro(null);
  };
  const alternar = (jid: string, marcado: boolean) =>
    setEscolhidos((atual) => {
      const proximo = new Set(atual);
      if (marcado) proximo.add(jid);
      else proximo.delete(jid);
      return proximo;
    });

  const motivo = ocupado
    ? ENVIANDO_AO_WHATSAPP
    : recusa
      ? semCodigoDeRegra(recusa)
      : escolhidos.size === 0
        ? "Escolha os grupos que entram na plataforma."
        : escolhidos.size > TETO_POR_IMPORTACAO
          ? `Escolha no máximo ${formatarNumero(TETO_POR_IMPORTACAO)} grupos por vez.`
          : undefined;

  const confirmar = async () => {
    setErro(null);
    const r = await executar(() => importarGruposDoWhatsapp(canalId, [...escolhidos]));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    report({ ok: true }, comAvisos(`${contagem(r.value.value.importados.length, "Grupo importado", "Grupos importados")}. A Captação fica inativa até você ativá-la.`, r.avisos));
    onClose();
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title="Importar grupos do WhatsApp"
      description="Escolha os grupos do número que a plataforma passa a acompanhar. Os que você não marcar continuam só no WhatsApp."
      confirmLabel={escolhidos.size === 0 ? "Importar" : `Importar ${formatarNumero(escolhidos.size)}`}
      confirmCarregando={ocupado}
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={() => void confirmar()}
      onCancel={onClose}
    >
      <div className="grid gap-4">
        <Field label="Número" required hint="Só um WhatsApp não oficial conectado lista os grupos.">
          {(id) => (
            <Select
              id={id}
              value={canalId}
              onChange={trocarCanal}
              placeholder="Escolher o número"
              options={canais.map((c) => {
                const r = recusaDe(c.id);
                return { value: c.id, label: c.nome, ...(r ? { disabledReason: semCodigoDeRegra(r) } : {}) };
              })}
            />
          )}
        </Field>
        {canalId && !recusa ? (
          lista.error ? (
            <div className="grid gap-2">
              <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
                {lista.error instanceof Error ? lista.error.message : "Não foi possível listar os grupos."}
              </p>
              <span>
                <Button size="sm" variant="ghost" onClick={() => void lista.mutate()}>
                  Tentar de novo
                </Button>
              </span>
            </div>
          ) : !lista.data ? (
            <p className="app-meta" role="status">
              Perguntando ao WhatsApp quais são os grupos do número…
            </p>
          ) : (
            <div className="grid gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="app-meta">
                  {grupos.length === 0
                    ? "O WhatsApp não lista grupos para este número."
                    : `${contagem(grupos.length, "grupo", "grupos")} no WhatsApp; ${contagem(grupos.length - novos.length, "já está aqui", "já estão aqui")}.`}
                </span>
                {novos.length > 0 ? (
                  <Button size="sm" variant="ghost" onClick={() => setEscolhidos(escolhidos.size === novos.length ? new Set() : new Set(novos.slice(0, TETO_POR_IMPORTACAO).map((g) => g.identificadorExterno)))}>
                    {escolhidos.size === novos.length ? "Desmarcar todos" : "Marcar todos"}
                  </Button>
                ) : null}
              </div>
              <ul className="pilha-solta">
                {grupos.map((g) => {
                  const jaAqui = g.grupoId !== undefined;
                  return (
                    <li key={g.identificadorExterno} className="item-solto">
                      <label className="flex min-w-0 flex-1 items-start gap-2">
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 accent-[var(--acento)]"
                          checked={jaAqui || escolhidos.has(g.identificadorExterno)}
                          disabled={jaAqui || ocupado}
                          onChange={(event) => alternar(g.identificadorExterno, event.target.checked)}
                        />
                        <span className="min-w-0 flex-1">
                          <TextoTruncado className="app-md" style={{ color: "var(--texto)" }}>
                            {g.nome}
                          </TextoTruncado>
                          <TextoTruncado className="app-meta">{`${contagem(g.participantes, "participante", "participantes")} · ${PAPEL[g.papelDoCanal] ?? g.papelDoCanal}`}</TextoTruncado>
                        </span>
                      </label>
                      <span className="app-meta">{jaAqui ? "já está aqui" : "novo"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )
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
