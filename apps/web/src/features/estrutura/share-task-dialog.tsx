"use client";

/**
 * Fase 4 — link público de uma Tarefa. Criar gera um segredo; revogar o
 * invalida na hora. O que o link mostra (comentários, anexos) é decidido ao
 * criar e fica gravado no compartilhamento.
 *
 * WP4 (escritor-B-07): com o link gerado, o rodapé é "Revogar link" à esquerda,
 * "Fechar" e "Copiar link" — sem o "Cancelar", que não cancelava nada, e sem o
 * "Gerar link" virar "Fechar" no mesmo lugar (um clique duplo fechava o diálogo).
 * Quem não administra a Lista e abre um link já ativo não vê o link (não há o que
 * copiar): o rodapé tem um botão só, "Fechar" (`semConfirmar`), e não dois que
 * fazem a mesma coisa.
 *
 * Terceira passada · P3-7 (U-274): um nome só, "Link público", no título e no item do
 * ⋯ da ficha, antes e depois de gerar (eram dois, "Compartilhar por link" antes); a
 * descrição e o "Gerar link" dizem o que acontece. Revogar (confirmado) volta ao
 * estado de gerar dizendo o que aconteceu, no topo do corpo: o aviso da ficha ficava
 * atrás do diálogo, que reabria calado.
 */

import { useState } from "react";
import { useRun } from "@/dados/store";
import { revokePublicShare, shareTaskPublicly } from "@n1/dominio/operations";
import { Button, ConfirmDialog, Toggle } from "@/features/shell/ui";
import type { Task } from "@n1/dominio/types";
import { linkVisivel, SEM_LINK_PARA_QUEM_NAO_ADMINISTRA } from "./link-publico";

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

export function ShareTaskDialog({
  task,
  open,
  onClose,
  report,
  permitido,
  revogarRecusado,
}: {
  readonly task: Task;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly report: Report;
  /** Motivo pelo qual não se compartilha (funcionalidade desligada, sem administrar) — ou nada. */
  readonly permitido: string | undefined;
  /** Motivo pelo qual não se revoga (sem administrar) — a funcionalidade desligada não impede revogar. */
  readonly revogarRecusado: string | undefined;
}) {
  const run = useRun();
  const [comentarios, setComentarios] = useState(false);
  const [anexos, setAnexos] = useState(true);
  const [revogando, setRevogando] = useState(false);
  // U-274: o link acabou de ser revogado por este diálogo; sai ao gerar outro e ao fechar.
  const [revogadoAgora, setRevogadoAgora] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const ativo = task.publicShare?.active ? task.publicShare : undefined;
  // Fase 9, 1.1.3: quem não administra a Lista recebe o segredo como "" — nunca se monta /p/ sem segredo.
  const link = ativo && linkVisivel(ativo.secret) ? `${typeof window === "undefined" ? "" : window.location.origin}/p/${ativo.secret}` : "";
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      report({ ok: false, error: "Não foi possível copiar: selecione o link e copie manualmente." }, "");
    }
  };

  return (
    <>
      <ConfirmDialog
        modo="formulario"
        open={open && !revogando}
        title="Link público"
        description={
          ativo
            ? "Quem tiver o link vê a Tarefa só leitura, sem entrar. Revogar o link fecha o acesso na hora."
            : "Gera um link que abre esta Tarefa só leitura para quem não é Membro. Escolha o que o link mostra."
        }
        // Sem o link à mostra (quem não administra a Lista), não há o que copiar: um botão só, "Fechar".
        confirmLabel={ativo ? (copiado ? "Copiado" : "Copiar link") : "Gerar link"}
        {...(ativo ? { cancelLabel: "Fechar" } : {})}
        {...(ativo && !link ? { semConfirmar: true } : {})}
        {...(!ativo && permitido ? { confirmDisabledReason: permitido } : {})}
        onConfirm={() => {
          if (ativo) {
            if (link) void copiar();
            return;
          }
          const result = run((data, me) => shareTaskPublicly(data, me, task.id, { showsComments: comentarios, showsAttachments: anexos }));
          if (result.ok) {
            report(result, "Link público criado. Copie e envie.");
            setErro(null);
            setRevogadoAgora(false);
          } else {
            setErro(result.error);
          }
        }}
        onCancel={() => {
          setErro(null);
          setRevogadoAgora(false);
          onClose();
        }}
        {...(ativo
          ? {
              footerStart: (
                <Button variant="danger" onClick={() => setRevogando(true)} disabled={revogarRecusado !== undefined} disabledReason={revogarRecusado ?? ""}>
                  Revogar link
                </Button>
              ),
            }
          : {})}
      >
        {ativo ? (
          <div className="grid gap-2">
            {link ? (
              <>
                <p className="identificador break-all rounded-[var(--r-controle)] px-3 py-2" style={{ border: "1px solid var(--linha)", background: "var(--superficie-2)", color: "var(--texto)" }}>{link}</p>
                <span className="flex flex-wrap gap-2">
                  <a href={link} target="_blank" rel="noreferrer" className="app-base inline-flex items-center underline" style={{ color: "var(--acento)" }}>
                    Abrir em nova aba
                  </a>
                </span>
              </>
            ) : (
              <p className="app-base" style={{ color: "var(--texto-3)" }}>
                {SEM_LINK_PARA_QUEM_NAO_ADMINISTRA}
              </p>
            )}
            <p className="app-sm" style={{ color: "var(--texto-3)" }}>
              Mostra comentários: {ativo.showsComments ? "sim" : "não"} · anexos: {ativo.showsAttachments ? "sim" : "não"}. Para mudar, revogue e gere outro.
            </p>
          </div>
        ) : (
          <div className="app-base grid gap-2" style={{ color: "var(--texto)" }}>
            {revogadoAgora ? (
              <p role="status" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--sucesso-lavado)", color: "var(--texto)" }}>
                Link revogado: quem tiver o link antigo não abre mais a Tarefa.
              </p>
            ) : null}
            {erro ? <p role="alert" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}>{erro}</p> : null}
            <span className="flex items-center gap-2">
              <Toggle checked={comentarios} onChange={setComentarios} labelledBy="share-comentarios" />
              <span id="share-comentarios">Mostrar comentários</span>
            </span>
            <span className="flex items-center gap-2">
              <Toggle checked={anexos} onChange={setAnexos} labelledBy="share-anexos" />
              <span id="share-anexos">Mostrar anexos</span>
            </span>
          </div>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={revogando}
        title="Revogar o link público?"
        description="Quem tiver o link deixa de abrir a Tarefa na hora. Dá para gerar outro depois."
        confirmLabel="Revogar"
        destructive
        onConfirm={() => {
          const result = run((data, me) => revokePublicShare(data, me, task.id));
          report(result, "Link público revogado.");
          // U-274: o diálogo volta ao estado de gerar e diz, no topo do corpo, que o link antigo não abre mais.
          if (result.ok) setRevogadoAgora(true);
          setRevogando(false);
        }}
        onCancel={() => setRevogando(false)}
      />
    </>
  );
}
