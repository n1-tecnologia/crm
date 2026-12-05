"use client";

/**
 * OS LINKS DE CAPTAÇÃO: a seção no topo da aba Grupos, um item por Link com
 * o endereço público, o Critério, os Grupos elegíveis agora e os cliques; e
 * o diálogo de criar/editar. Desde a Sessão 6 (6.6.3, 6.7.1) o clique é de
 * verdade: "Copiar endereço" dá o `/l/<slug>` que se compartilha, a api grava
 * o Clique e leva ao convite do Grupo, e quem entra chega pelo aviso de grupo
 * do WhatsApp. Os botões que simulavam o clique e a entrada saíram.
 */

import { useState } from "react";
import { Link2 } from "lucide-react";
import { useData, useRun } from "@/dados/store";
import { criarLinkDeCaptacao, editarLinkDeCaptacao, enviarLinkALixeira, recusaDeElegibilidade, zerarCliques } from "@n1/dominio/operations";
import { gruposElegiveisDoLink, motivoDeInelegibilidade, proximoGrupoDoLink } from "@n1/dominio/derive-ferramentas";
import type { CriterioDeCaptacao, LinkDeCaptacao } from "@n1/dominio/types";
import { Selo } from "@/features/estrutura/icone-de-tipo";
import type { Report } from "@/features/shell/ficha";
import { useFormat } from "@/features/shell/use-format";
import { ActionMenu, Button, ConfirmDialog, EmptyState, Field, MultiSelect, Pilula, ReguaDeSecao, Select, TextInput, TextoTruncado, Toggle } from "@/features/shell/ui";
import { CRITERIO_LABEL } from "./rotulos";
import { useParametros } from "./url";
import { motivoSemCodigo, semCodigoDeRegra } from "@/features/shell/sem-codigo";

export function SecaoDeLinksDeCaptacao({ report }: { readonly report: Report }) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const { set } = useParametros();
  const [editando, setEditando] = useState<string | null>(null);

  const links = state.linksDeCaptacao.filter((l) => l.lifecycle !== "naLixeira");
  // WP6a (U-134): sem Grupo nenhum, um Link não tem para onde mandar o clique: o "Novo Link" desliga e diz o caminho.
  const semGrupo = !state.grupos.some((g) => g.lifecycle === "ativo") ? "Crie um Grupo primeiro: o Link manda cada clique para um Grupo." : undefined;

  // Sessão 6 (6.6.3): `/l/<slug>` desta web leva ao endereço público da api, que grava o clique e redireciona ao convite.
  const copiarEndereco = async (link: LinkDeCaptacao) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/l/${link.slug}`);
      report({ ok: true }, "Endereço do Link copiado.");
    } catch {
      report({ ok: false, error: "Não foi possível copiar: o endereço é esta página com /l/ e o slug do Link." }, "");
    }
  };

  return (
    <section>
      <ReguaDeSecao
        rotulo="Links de Captação"
        contagem={links.length}
        acao={
          <Button size="sm" onClick={() => set({ criar: "link" })} disabled={semGrupo !== undefined} {...(semGrupo ? { disabledReason: semGrupo } : {})}>
            Novo Link
          </Button>
        }
      />
      {links.length === 0 ? (
        <EmptyState compact title="Nenhum Link de Captação." hint="Um Link é o endereço público que manda cada clique para o convite de um Grupo." />
      ) : (
        <ul className="pilha-solta">
          {links.map((link) => {
            const elegiveis = gruposElegiveisDoLink(state, link);
            const proximo = proximoGrupoDoLink(state, link);
            const motivoSemDestino = !link.ativo ? "O Link está inativo." : elegiveis.length === 0 ? "Nenhum Grupo elegível agora: a captação está cega." : undefined;
            return (
              <li key={link.id} className="item-solto">
                <Selo icone={Link2} cor={link.ativo ? "var(--acento)" : "var(--texto-3)"} lavado={link.ativo ? "var(--acento-lavado)" : "var(--superficie-2)"} />
                <span className="min-w-0 flex-1">
                  <span className="app-md flex flex-wrap items-center gap-1.5" style={{ color: "var(--texto)" }}>
                    {link.nome}
                    <span className="identificador">/l/{link.slug}</span>
                    <Pilula tom={link.ativo ? "sucesso" : "neutro"}>{link.ativo ? "ativo" : "inativo"}</Pilula>
                  </span>
                  {/* Segunda passada · G5: o resumo que corta leva o texto inteiro no title. */}
                  <TextoTruncado className="app-meta">
                    {`${CRITERIO_LABEL[link.criterio]} · ${fmt.number(elegiveis.length)} de ${fmt.contagem(link.gruposElegiveisIds.length, "Grupo elegível", "Grupos elegíveis")} · ${fmt.contagem(link.cliques.length, "clique", "cliques")}${proximo ? ` · próximo: ${proximo.nome}` : ""}`}
                  </TextoTruncado>
                </span>
                {motivoSemDestino ? (
                  <span title={motivoSemDestino}>
                    <Pilula tom="aviso">sem destino</Pilula>
                  </span>
                ) : null}
                {/* Sessão 6 (6.6.3): o endereço público de verdade, que grava o clique e leva ao convite do grupo. */}
                <Button size="sm" onClick={() => void copiarEndereco(link)}>
                  Copiar endereço
                </Button>
                <ActionMenu
                  items={[
                    { label: "Editar", onSelect: () => setEditando(link.id) },
                    { label: link.ativo ? "Inativar" : "Ativar", onSelect: () => report(run((data, me) => editarLinkDeCaptacao(data, me, link.id, { ativo: !link.ativo })), link.ativo ? "Link inativado." : "Link ativado.") },
                    {
                      label: "Zerar cliques dos Grupos",
                      onSelect: () => {
                        for (const id of link.gruposElegiveisIds) run((data, me) => zerarCliques(data, me, id));
                        report({ ok: true }, "Cliques contabilizados zerados nos Grupos deste Link.");
                      },
                    },
                    { label: "Enviar à lixeira", destructive: true, separador: true, onSelect: () => report(run((data, me) => enviarLinkALixeira(data, me, link.id)), "Link enviado à lixeira.") },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}

      {editando ? <CriarLinkDialog open linkId={editando} onClose={() => setEditando(null)} report={report} /> : null}
    </section>
  );
}

/** Criar ou editar um Link: nome, endereço, Critério, Grupos elegíveis (na ordem em que forem escolhidos), ativo. */
export function CriarLinkDialog({ open, linkId, onClose, report }: { readonly open: boolean; readonly linkId?: string; readonly onClose: () => void; readonly report: Report }) {
  if (!open) return null;
  return <FormularioDeLink linkId={linkId} onClose={onClose} report={report} />;
}

function FormularioDeLink({ linkId, onClose, report }: { readonly linkId?: string; readonly onClose: () => void; readonly report: Report }) {
  const state = useData((data) => data);
  const run = useRun();
  const existente = linkId ? state.linksDeCaptacao.find((l) => l.id === linkId) : undefined;
  const [nome, setNome] = useState(existente?.nome ?? "");
  const [slug, setSlug] = useState(existente?.slug ?? "");
  const [criterio, setCriterio] = useState<CriterioDeCaptacao>(existente?.criterio ?? "porOrdem");
  const [grupos, setGrupos] = useState<readonly string[]>(existente?.gruposElegiveisIds ?? []);
  const [ativo, setAtivo] = useState(existente?.ativo ?? true);
  const [erro, setErro] = useState<string | null>(null);

  const opcoes = state.grupos
    .filter((g) => g.lifecycle !== "naLixeira")
    .map((g) => {
      // WP6a (U-138): as frases do domínio ainda trazem o código da regra ("(RN-COM-07)", "(INV-GRP-06)"),
      // e as duas vão à tela (o detalhe à vista e o motivo no `title`).
      const recusa = motivoSemCodigo(recusaDeElegibilidade(state, g, "whatsapp"));
      const motivo = recusa ?? motivoSemCodigo(motivoDeInelegibilidade(state, g));
      return {
        value: g.id,
        label: g.nome,
        detail: motivo ? `agora: ${motivo}` : "elegível agora",
        // A opção recusada não entra; a que já está no Link e deixou de valer SAI (o MultiSelect trava a opção
        // com motivo nos dois sentidos, e o Link ficaria preso a um Grupo que ele não aceita mais).
        ...(recusa && !grupos.includes(g.id) ? { disabledReason: recusa } : {}),
      };
    });

  const motivo = !nome.trim() ? "Dê um nome ao Link." : grupos.length === 0 ? "Escolha ao menos um Grupo elegível." : undefined;

  const confirmar = () => {
    const r = existente
      ? run((data, me) => editarLinkDeCaptacao(data, me, existente.id, { nome, criterio, gruposElegiveisIds: grupos, ativo }))
      : run((data, me) => criarLinkDeCaptacao(data, me, { nome, ...(slug.trim() ? { slug } : {}), criterio, gruposElegiveisIds: grupos, ativo }));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    report(r, existente ? "Link alterado." : `Link criado em /l/${r.value.slug}.`);
    onClose();
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title={existente ? "Editar Link de Captação" : "Novo Link de Captação"}
      description="Um endereço público que manda cada clique para o convite de um Grupo. Ele aponta para os Grupos, não para os convites: gerar um convite novo num Grupo não quebra o Link."
      confirmLabel={existente ? "Gravar" : "Criar Link"}
      wide
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={confirmar}
      onCancel={onClose}
    >
      <div className="grid gap-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome" required>
            {(id) => <TextInput id={id} value={nome} onChange={setNome} placeholder="Por exemplo: Lançamento de outubro" />}
          </Field>
          <Field label="Endereço" hint={existente ? "O endereço não muda depois de criado: já pode estar impresso em algum lugar." : "Vazio, sai do nome. Só letras, dígitos e hífen."}>
            {(id) => <TextInput id={id} value={slug} onChange={setSlug} placeholder="lancamento-outubro" disabled={existente !== undefined} disabledReason="O endereço não muda depois de criado." />}
          </Field>
        </div>
        <Field label="Grupos elegíveis" required hint="Na ordem em que forem escolhidos: com o Critério “por ordem”, o primeiro elegível recebe o clique. O Grupo de avisos nunca entra.">
          {(id) => <MultiSelect id={id} values={grupos} onChange={setGrupos} options={opcoes} placeholder="Escolher os Grupos" semOpcoes="Nenhum Grupo ainda: crie um Grupo antes do Link." />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Critério">
            {(id) => (
              <Select
                id={id}
                value={criterio}
                onChange={(v) => setCriterio(v as CriterioDeCaptacao)}
                options={[
                  { value: "porOrdem", label: "Por ordem", detail: "o primeiro elegível da lista" },
                  { value: "porCliques", label: "Por cliques", detail: "o elegível com menos cliques" },
                ]}
              />
            )}
          </Field>
          <div className="grid gap-1.5">
            <span className="rotulo" id="lcp-ativo">
              Ativo
            </span>
            <div className="flex items-center gap-3 py-1">
              <Toggle checked={ativo} onChange={setAtivo} labelledBy="lcp-ativo" />
              {/* WP6a (U-134): a frase acompanha a chave (antes era fixa, "Inativo…", com a chave ligada). */}
              <span className="app-sm" style={{ color: "var(--texto-3)" }} aria-live="polite">
                {ativo ? "Ligado: o endereço já encaminha os cliques." : "Desligado: o endereço não encaminha ninguém."}
              </span>
            </div>
          </div>
        </div>
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
