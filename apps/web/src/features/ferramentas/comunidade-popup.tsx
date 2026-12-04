"use client";

/**
 * O POPUP DA COMUNIDADE — a ficha no formato da Tarefa (25). As propriedades
 * espelhadas e as duas Configurações; a seção Grupos (o de avisos primeiro,
 * depois os comuns, cada um com a Ocupação e o Papel do Canal NAQUELE Grupo —
 * 20.3) com vincular e desvincular; e "Enviar à Comunidade", que fala no
 * Grupo de avisos (RN-COM-05) — com o botão desligado que explica por que
 * "enviar a todos os Grupos" é Automação, não Ferramenta (DO-COM-05).
 */

import Link from "next/link";
import { useId, useState } from "react";
import { Boxes, CircleDot, Fingerprint, Gauge, Hash, Layers, Megaphone, PackagePlus, Radio, RefreshCw, Type, UserCog, UserPlus, Users, type LucideIcon } from "lucide-react";
import { useData, useRun } from "@/dados/store";
import {
  MOTIVO_SEM_ENVIO_A_TODOS,
  adicionarNotaNoAtivo,
  enviarMensagemAComunidade,
  alterarConfiguracoesDaComunidade,
  arquivarComunidade,
  desvincularGrupoDaComunidade,
  editarComunidade,
  enviarComunidadeALixeira,
  recusaDeAdministracao,
  recusaDeVinculo,
  recusaExternaNaComunidade,
  recusaExternaNoGrupo,
  restaurarComunidade,
  restaurarComunidadeDaLixeira,
  sairDaComunidade,
  sincronizarComunidade,
  vincularGrupoAComunidade,
} from "@n1/dominio/operations";
import { grupoDeAvisos, gruposDaComunidade, marcadoresDaComunidade, membrosDaComunidade, ocupacao, ocupacaoAgregada } from "@n1/dominio/derive-ferramentas";
import type { Comunidade, ConfiguracoesDaComunidade } from "@n1/dominio/types";
import { LinhaDeProp } from "@/features/estrutura/linha-de-propriedade";
import { AsideDeAtividade, EditorDeTexto, rotuloPeloMapa, useNomeDoAtor, type Report } from "@/features/shell/ficha";
import { useAvisosSemCodigo } from "@/features/ia/avisos";
import { Leitura } from "@/features/ia/leitura";
import { useFormat } from "@/features/shell/use-format";
import { useSession } from "@/dados/store";
import { ActionMenu, Button, ConditionMarker, ConfirmDialog, CorpoDeTela, EmptyState, Field, Icone, limparTextoDoDominio, Pilula, ReguaDeSecao, Select, SidePanel, StateSeal, TextInput, Toggle } from "@/features/shell/ui";
import { ConversaDoGrupo } from "./conversa-do-grupo";
import { recusaSePronta, useCanaisDasFerramentas, useCrmDasFerramentas } from "./crm-das-ferramentas";
import {
  CONFIGURACAO_DA_COMUNIDADE_LABEL,
  FAIXA_DE_OCUPACAO_LABEL,
  FAIXA_DE_OCUPACAO_TOM,
  MARCADOR_DA_COMUNIDADE_LABEL,
  MARCADOR_DA_COMUNIDADE_TOM,
  ORIGEM_DE_CRIACAO_DA_COMUNIDADE_LABEL,
  PAPEL_DO_CANAL_LABEL,
  PAPEL_DO_CANAL_TOM,
  PAPEL_NA_COMUNIDADE_LABEL,
  SINCRONIZACAO_DA_COMUNIDADE_LABEL,
  SINCRONIZACAO_TOM,
  ocupacaoTexto,
} from "./rotulos";
import { atividadesSemCodigo, motivoSemCodigo, semCodigoDeRegra } from "@/features/shell/sem-codigo";

/** Sessão 6 (6.1.2, opção A): por que os gestos que iriam ao WhatsApp estão desligados. */
const SEM_COMUNIDADES_NO_WHATSAPP = "A integração com o WhatsApp ainda não administra Comunidades: aqui só se arquiva, restaura ou manda à lixeira.";

/**
 * O antes e o depois do Registro da Comunidade em palavras e no feminino (Fechamento · Frente D, portão): a
 * Sincronização ("nunca conferida", "órfã", `operations/ferramentas/comunidades.ts`) e o ciclo de vida que "Comunidade
 * restaurada da lixeira" grava cru ("na lixeira → ativa"; o `LIFECYCLE_LABEL` da casca é masculino).
 */
const ROTULO_DO_REGISTRO_DA_COMUNIDADE = rotuloPeloMapa({ ...SINCRONIZACAO_DA_COMUNIDADE_LABEL, ativo: "ativa", arquivado: "arquivada" });

export function ComunidadePopup({ comunidadeId, onClose }: { readonly comunidadeId: string | null; readonly onClose: () => void }) {
  if (comunidadeId === null) return null;
  return (
    <SidePanel
      title="Comunidade"
      open
      onClose={onClose}
      semRespiro
      footer={
        <span className="flex flex-1 items-center justify-end">
          <Link href={`/ferramentas/comunidades/${comunidadeId}`} className="btn btn-fantasma btn-sm">
            Abrir em página cheia
          </Link>
        </span>
      }
    >
      <ComunidadeCompleta comunidadeId={comunidadeId} modo="popup" onClose={onClose} />
    </SidePanel>
  );
}

const ICONE_DA_CONFIGURACAO: Record<keyof ConfiguracoesDaComunidade, LucideIcon> = {
  somenteAdministradoresAdicionamGrupos: PackagePlus,
  somenteAdministradoresAdicionamParticipantes: UserPlus,
};

function ToggleDeLinha({ rotulo, ligado, onChange, motivo }: { readonly rotulo: string; readonly ligado: boolean; readonly onChange: (v: boolean) => void; readonly motivo?: string }) {
  const id = useId();
  return (
    <span className="flex items-center gap-2" title={motivo}>
      <span id={id} hidden>
        {rotulo}
      </span>
      <Toggle checked={ligado} onChange={onChange} labelledBy={id} disabled={motivo !== undefined} />
      <span className="app-sm" style={{ color: "var(--texto-3)" }}>
        {ligado ? "sim" : "não"}
      </span>
    </span>
  );
}

export function ComunidadeCompleta({ comunidadeId, modo, onClose }: { readonly comunidadeId: string; readonly modo: "popup" | "pagina"; readonly onClose?: () => void }) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const { avisos: toasts, report } = useAvisosSemCodigo();
  const authorLabel = useNomeDoAtor();
  const [confirmando, setConfirmando] = useState<"lixeira" | "sair" | null>(null);
  const [nomeDigitado, setNomeDigitado] = useState("");
  const [vinculando, setVinculando] = useState(false);
  // O Canal vem de GET /canais (3.4.8), não do store.
  const canaisDoCrm = useCanaisDasFerramentas();
  const crm = useCrmDasFerramentas(canaisDoCrm);

  const comunidade = state.comunidades.find((c) => c.id === comunidadeId);
  if (!comunidade) {
    return (
      <div className="p-6">
        <EmptyState title="Comunidade não encontrada." hint="O endereço pode estar errado, ou você não tem permissão para vê-la." />
      </div>
    );
  }

  const canal = canaisDoCrm.canalPorId(comunidade.canalId);
  // Sessão 6 (6.1.2, opção A): a Evolution ainda não administra Comunidades, e os gestos que iriam ao WhatsApp saíram da
  // api. A ficha fica com o que é só da plataforma: arquivar, restaurar, lixeira, Captação e Notas.
  const externa: string | undefined = SEM_COMUNIDADES_NO_WHATSAPP;
  const externaComoParticipante: string | undefined = SEM_COMUNIDADES_NO_WHATSAPP;
  void recusaExternaNaComunidade;
  const adm = motivoSemCodigo(recusaDeAdministracao(state, memberId));
  const naLixeira = comunidade.lifecycle === "naLixeira";
  const somenteLeitura = naLixeira ? "Uma Comunidade na lixeira é somente leitura." : undefined;
  const grupos = gruposDaComunidade(state, comunidade.id).sort((a, b) => (a.papelNaComunidade === "avisos" ? 0 : 1) - (b.papelNaComunidade === "avisos" ? 0 : 1) || a.nome.localeCompare(b.nome, "pt-BR"));
  const avisos = grupoDeAvisos(state, comunidade.id);
  const membros = membrosDaComunidade(state, comunidade.id);
  const agregada = ocupacaoAgregada(state, comunidade.id);
  const marcas = marcadoresDaComunidade(state, comunidade);
  const activity = atividadesSemCodigo(state.activity.filter((a) => a.objectId === comunidade.id));
  const sairIrreversivel = comunidade.sincronizacao.papelDoCanal === "administrador";

  const gravar = (patch: Parameters<typeof editarComunidade>[3], mensagem: string) => report(run((data, me) => editarComunidade(data, me, comunidade.id, patch, crm)), mensagem);

  const menu = [
    { label: "Sincronizar", onSelect: () => report(run((data, me) => sincronizarComunidade(data, me, comunidade.id, crm)), "Comunidade sincronizada."), disabledReason: SEM_COMUNIDADES_NO_WHATSAPP },
    comunidade.lifecycle === "ativo"
      ? { label: "Arquivar", onSelect: () => report(run((data, me) => arquivarComunidade(data, me, comunidade.id)), "Comunidade arquivada. Os Grupos não mudam.") }
      : comunidade.lifecycle === "arquivado"
        ? { label: "Restaurar", onSelect: () => report(run((data, me) => restaurarComunidade(data, me, comunidade.id)), "Comunidade restaurada.") }
        : { label: "Restaurar da lixeira", onSelect: () => report(run((data, me) => restaurarComunidadeDaLixeira(data, me, comunidade.id)), "Comunidade restaurada: sincronize antes de qualquer Ferramenta externa.") },
    { label: "Sair da Comunidade", destructive: true, onSelect: () => setConfirmando("sair"), ...(adm ? { disabledReason: adm } : externaComoParticipante ? { disabledReason: externaComoParticipante } : {}) },
    { label: "Enviar à lixeira", destructive: true, onSelect: () => setConfirmando("lixeira"), ...(naLixeira ? { disabledReason: "Já está na lixeira." } : {}) },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-modo={modo}>
      <ConfirmDialog
        open={confirmando === "lixeira"}
        title={`Enviar “${comunidade.nome}” à lixeira?`}
        description="Nada muda no provedor nem nos Grupos. O Grupo de avisos fica com a referência."
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={() => {
          const r = run((data, me) => enviarComunidadeALixeira(data, me, comunidade.id));
          setConfirmando(null);
          report(r, "Comunidade enviada à lixeira.");
          if (r.ok) onClose?.();
        }}
        onCancel={() => setConfirmando(null)}
      />
      <ConfirmDialog
        modo="confirmacao"
        open={confirmando === "sair"}
        title={`Sair de “${comunidade.nome}”?`}
        description={
          sairIrreversivel
            ? "O Canal administra a Comunidade, e sair não tem volta: o provedor pode dissolvê-la e desvincular todos os grupos. O Canal sai também do Grupo de avisos, mas continua nos Grupos comuns. Digite o nome para confirmar."
            : "O Canal sai da comunidade e do Grupo de avisos; os Grupos comuns permanecem com ele."
        }
        confirmLabel="Sair da Comunidade"
        destructive
        {...(sairIrreversivel && nomeDigitado.trim() !== comunidade.nome ? { confirmDisabledReason: "Digite o nome exato da Comunidade." } : {})}
        onConfirm={() => {
          const r = run((data, me) => sairDaComunidade(data, me, comunidade.id, { entendiIrreversivel: true }, crm));
          setConfirmando(null);
          setNomeDigitado("");
          report(r, "O Canal saiu da Comunidade. Ela ficou inacessível; arquive-a se não for voltar.");
        }}
        onCancel={() => {
          setConfirmando(null);
          setNomeDigitado("");
        }}
      >
        {sairIrreversivel ? <TextInput value={nomeDigitado} onChange={setNomeDigitado} placeholder={comunidade.nome} /> : null}
      </ConfirmDialog>
      {vinculando ? <VincularGrupoDialog comunidade={comunidade} onClose={() => setVinculando(false)} report={report} /> : null}

      <div className="@container flex min-h-0 flex-1">
        <div className="flex min-h-0 flex-1 flex-col @4xl:flex-row">
          <CorpoDeTela>
            {toasts}
            <div className="@container mx-auto w-full max-w-4xl">
              <div className="flex flex-wrap items-center gap-2">
                <Pilula cor="var(--info)" className="gap-1.5">
                  <Icone de={Layers} tamanho="xs" />
                  Comunidade
                </Pilula>
                <StateSeal state={comunidade.lifecycle} genero="feminino" />
                {marcas.map((m) => (
                  <ConditionMarker key={m} tone={MARCADOR_DA_COMUNIDADE_TOM[m]}>
                    {MARCADOR_DA_COMUNIDADE_LABEL[m]}
                  </ConditionMarker>
                ))}
                <span className="ml-auto">
                  <ActionMenu items={menu} />
                </span>
              </div>

              <h1 className="ed-display mt-3 px-2 py-1">{comunidade.nome}</h1>
              <LinhaDeProp
                icone={Type}
                rotulo="Descrição"
                valor={comunidade.descricao || "Adicionar descrição…"}
                editavel={!naLixeira && !externa}
                motivo={somenteLeitura ?? externa}
                editor={<EditorDeTexto valor={comunidade.descricao} onSave={(v) => gravar({ descricao: v }, "Descrição alterada no provedor.")} placeholder="Para que serve esta Comunidade" />}
              />

              <div className="mt-4 grid gap-x-8 gap-y-0.5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="grid min-w-0 content-start gap-0.5">
                  {/* WP6a (U-262, U-276): o que não se edita é TEXTO, não botão desligado (somava paradas de Tab e
                      parecia editável), e cada linha tem o seu ícone (Nome e Grupos repetiam o da Comunidade; Membros
                      e Ocupação, o de pessoas). */}
                  <LinhaDeProp icone={Layers} rotulo="Nome" valor={comunidade.nome} editavel={!naLixeira && !externa} motivo={somenteLeitura ?? externa} editor={<EditorDeTexto valor={comunidade.nome} onSave={(v) => gravar({ nome: v }, "Nome alterado no provedor.")} />} />
                  <LinhaDeProp icone={Radio} rotulo="Canal administrador" controle={<Leitura>{canal ? canal.nome : "Nenhum: a Comunidade ficou órfã"}</Leitura>} motivo="A Comunidade nasce no Canal que a criou ou importou." />
                  <LinhaDeProp
                    icone={UserCog}
                    rotulo="Papel do Canal"
                    controle={
                      <span className="px-1">
                        <Pilula tom={PAPEL_DO_CANAL_TOM[comunidade.sincronizacao.papelDoCanal]}>{PAPEL_DO_CANAL_LABEL[comunidade.sincronizacao.papelDoCanal]}</Pilula>
                      </span>
                    }
                    motivo="Vem da Sincronização."
                  />
                  <LinhaDeProp icone={Boxes} rotulo="Grupos vinculados" controle={<Leitura numero>{`${fmt.number(grupos.length)} / ${fmt.number(comunidade.limiteDeGruposDoProvedor)}`}</Leitura>} motivo="Inclui o Grupo de avisos; o limite é do provedor." />
                  <LinhaDeProp icone={Users} rotulo="Membros" controle={<Leitura numero>{fmt.number(membros.length)}</Leitura>} motivo="União das Participações vigentes dos Grupos comuns; um Contato conta uma vez." />
                  <LinhaDeProp icone={Gauge} rotulo="Ocupação agregada" controle={<Leitura numero>{ocupacaoTexto(agregada.vigentes, agregada.capacidade, fmt.number)}</Leitura>} motivo="Soma das vigentes sobre a soma das Capacidades dos Grupos comuns." />
                </div>
                <div className="grid min-w-0 content-start gap-0.5">
                  {(Object.keys(CONFIGURACAO_DA_COMUNIDADE_LABEL) as Array<keyof ConfiguracoesDaComunidade>).map((chave) => (
                    <LinhaDeProp
                      key={chave}
                      icone={ICONE_DA_CONFIGURACAO[chave]}
                      rotulo={CONFIGURACAO_DA_COMUNIDADE_LABEL[chave].curto}
                      controle={
                        <ToggleDeLinha
                          rotulo={CONFIGURACAO_DA_COMUNIDADE_LABEL[chave].titulo}
                          ligado={comunidade.configuracoes[chave]}
                          onChange={(v) => report(run((data, me) => alterarConfiguracoesDaComunidade(data, me, comunidade.id, { [chave]: v }, crm)), `${CONFIGURACAO_DA_COMUNIDADE_LABEL[chave].titulo}: ${v ? "sim" : "não"}, alterado no provedor.`)}
                          motivo={somenteLeitura ?? externa}
                        />
                      }
                    />
                  ))}
                  <LinhaDeProp
                    icone={Megaphone}
                    rotulo="Grupo de avisos"
                    controle={avisos ? <Link href={`/ferramentas/grupos?grupo=${avisos.id}`} className="app-base hover:underline" style={{ color: "var(--texto)" }}>{avisos.nome}</Link> : <ConditionMarker tone="danger">ausente</ConditionMarker>}
                  />
                  <LinhaDeProp
                    icone={RefreshCw}
                    rotulo="Sincronização"
                    controle={
                      <span className="flex flex-wrap items-center gap-1.5 px-1">
                        <Pilula tom={SINCRONIZACAO_TOM[comunidade.sincronizacao.estado]}>{SINCRONIZACAO_DA_COMUNIDADE_LABEL[comunidade.sincronizacao.estado]}</Pilula>
                        {comunidade.sincronizacao.conferidoEm ? <span className="app-meta">{fmt.relative(comunidade.sincronizacao.conferidoEm)}</span> : null}
                        {/* Fechamento · Frente D3 (U-064): o detalhe é frase que o domínio grava (a da restauração traz o código da regra); sai limpa na hora de mostrar. */}
                        {comunidade.sincronizacao.detalhe ? <span className="app-meta">· {limparTextoDoDominio(comunidade.sincronizacao.detalhe)}</span> : null}
                      </span>
                    }
                    motivo="Muda por “Sincronizar”."
                  />
                  <LinhaDeProp
                    icone={Fingerprint}
                    rotulo="Identificador externo"
                    controle={comunidade.identificadorExterno ? <span className="identificador min-w-0 break-all px-1">{comunidade.identificadorExterno}</span> : <Leitura>Nenhum</Leitura>}
                    motivo="Como o provedor identifica a comunidade."
                  />
                  <LinhaDeProp icone={Hash} rotulo="Origem" controle={<Leitura>{ORIGEM_DE_CRIACAO_DA_COMUNIDADE_LABEL[comunidade.origemDeCriacao]}</Leitura>} motivo="Não muda depois de criada." />
                  <LinhaDeProp
                    icone={CircleDot}
                    rotulo="Estado"
                    controle={
                      comunidade.lifecycle === "ativo" ? (
                        <Leitura>Ativa</Leitura>
                      ) : (
                        <span className="px-1">
                          <StateSeal state={comunidade.lifecycle} genero="feminino" />
                        </span>
                      )
                    }
                    motivo="Muda pelas ações do menu: Arquivar, Enviar à lixeira, Restaurar."
                  />
                </div>
              </div>

              <hr className="my-6 border-0" style={{ borderTop: "1px solid var(--linha)" }} />

              <div className="grid gap-6">
                <section>
                  <ReguaDeSecao
                    rotulo="Grupos"
                    contagem={grupos.length}
                    acao={
                      <Button size="sm" onClick={() => setVinculando(true)} disabled={(adm ?? externa) !== undefined} {...(adm ?? externa ? { disabledReason: adm ?? externa } : {})}>
                        Vincular Grupo
                      </Button>
                    }
                  />
                  {grupos.length === 0 ? (
                    <EmptyState compact title="Nenhum Grupo vinculado." hint="Vincule um Grupo existente do mesmo Canal, ou crie um Grupo já dentro da Comunidade." />
                  ) : (
                    <table className="tabela">
                      <thead>
                        <tr>
                          <th className="app-coluna">Nome</th>
                          <th className="app-coluna">Papel</th>
                          <th className="app-coluna">Ocupação</th>
                          <th className="app-coluna">Canal neste Grupo</th>
                          <th className="app-coluna">Vinculado</th>
                          <th className="app-coluna" data-vazia="true" aria-label="Ações" />
                        </tr>
                      </thead>
                      <tbody>
                        {grupos.map((g) => {
                          const o = ocupacao(g);
                          const ehAvisos = g.papelNaComunidade === "avisos";
                          return (
                            <tr key={g.id}>
                              <td className="max-w-[28ch] whitespace-nowrap">
                                <span className="flex min-w-0 items-center gap-1.5">
                                  <Link href={`/ferramentas/grupos?grupo=${g.id}`} className="app-md min-w-0 truncate hover:underline" style={{ color: "var(--texto)" }} title={g.nome}>
                                    {g.nome}
                                  </Link>
                                  <StateSeal state={g.lifecycle} genero="masculino" />
                                </span>
                              </td>
                              <td className="whitespace-nowrap">
                                <Pilula tom={ehAvisos ? "info" : "neutro"}>{g.papelNaComunidade ? PAPEL_NA_COMUNIDADE_LABEL[g.papelNaComunidade] : "comum"}</Pilula>
                              </td>
                              <td className="whitespace-nowrap">
                                <span className="flex items-center gap-1.5">
                                  <span className="app-numero">{ocupacaoTexto(o.vigentes, o.teto, fmt.number)}</span>
                                  <Pilula tom={FAIXA_DE_OCUPACAO_TOM[o.faixa]}>{FAIXA_DE_OCUPACAO_LABEL[o.faixa]}</Pilula>
                                </span>
                              </td>
                              <td className="whitespace-nowrap">
                                <Pilula tom={PAPEL_DO_CANAL_TOM[g.sincronizacao.papelDoCanal]}>{PAPEL_DO_CANAL_LABEL[g.sincronizacao.papelDoCanal]}</Pilula>
                              </td>
                              <td className="whitespace-nowrap">
                                <span className="app-sm" style={{ color: "var(--texto-2)" }}>
                                  {g.vinculadoAComunidadeEm ? fmt.relative(g.vinculadoAComunidadeEm) : "sem data"}
                                </span>
                              </td>
                              <td>
                                <ActionMenu
                                  items={[
                                    {
                                      label: "Desvincular",
                                      destructive: true,
                                      onSelect: () => report(run((data, me) => desvincularGrupoDaComunidade(data, me, comunidade.id, g.id, crm)), `${g.nome} desvinculado; Participações intactas.`),
                                      ...(ehAvisos ? { disabledReason: "O Grupo de avisos não é desvinculável." } : adm ? { disabledReason: adm } : externa ? { disabledReason: externa } : {}),
                                    },
                                  ]}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </section>

                <section>
                  <ReguaDeSecao
                    rotulo="Enviar à Comunidade"
                    acao={
                      <Button size="sm" variant="ghost" disabled disabledReason={semCodigoDeRegra(MOTIVO_SEM_ENVIO_A_TODOS)}>
                        Enviar a todos os Grupos
                      </Button>
                    }
                  />
                  {avisos ? (
                    <ConversaDoGrupo
                      grupoId={avisos.id}
                      report={report}
                      nota="Enviar à Comunidade é falar no Grupo de avisos: todos os membros leem, ninguém responde lá."
                      enviar={(texto) => run((data, me) => enviarMensagemAComunidade(data, me, comunidade.id, { content: texto }, crm))}
                      recusaPorFora={naLixeira ? "A Comunidade está na lixeira." : SEM_COMUNIDADES_NO_WHATSAPP}
                    />
                  ) : (
                    <EmptyState compact title="Sem Grupo de avisos." hint="Sincronize a Comunidade: sem o Grupo de avisos não há por onde falar com todos." />
                  )}
                </section>
              </div>
            </div>
          </CorpoDeTela>

          <AsideDeAtividade
            comments={comunidade.comments}
            activity={activity}
            onAddNote={(texto) => run((data, me) => adicionarNotaNoAtivo(data, me, "comunidade", comunidade.id, texto))}
            editavel={!naLixeira}
            authorLabel={authorLabel}
            report={report}
            vazioDoRegistro="Nenhum Registro de Atividade nesta Comunidade."
            rotuloDoValor={ROTULO_DO_REGISTRO_DA_COMUNIDADE}
          />
        </div>
      </div>
    </div>
  );
}

function VincularGrupoDialog({ comunidade, onClose, report }: { readonly comunidade: Comunidade; readonly onClose: () => void; readonly report: Report }) {
  const state = useData((data) => data);
  const run = useRun();
  const canaisDoCrm = useCanaisDasFerramentas();
  const crm = useCrmDasFerramentas(canaisDoCrm);
  const [grupoId, setGrupoId] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const opcoes = state.grupos
    .filter((g) => g.lifecycle !== "naLixeira")
    .map((g) => {
      // A mesma ordem da operação: primeiro o que o Grupo exige (sincronizado, Canal conectado), depois o vínculo.
      const recusa = recusaSePronta(canaisDoCrm, () => recusaExternaNoGrupo(state, g, "administrador", crm)) ?? motivoSemCodigo(recusaDeVinculo(state, comunidade, g));
      return { value: g.id, label: g.nome, detail: canaisDoCrm.nomeDoCanal(g.canalId) ?? "", ...(recusa ? { disabledReason: recusa } : {}) };
    });
  return (
    <ConfirmDialog
      modo="formulario"
      open
      title={`Vincular Grupo a ${comunidade.nome}`}
      description="Ferramenta externa: o Grupo entra na comunidade no provedor, preserva identidade, histórico e Participações, e os membros passam a aparecer no Grupo de avisos."
      confirmLabel="Vincular"
      {...(grupoId ? {} : { confirmDisabledReason: "Escolha o Grupo." })}
      onConfirm={() => {
        const r = run((data, me) => vincularGrupoAComunidade(data, me, comunidade.id, grupoId, crm));
        if (!r.ok) {
          // Um Toast na ficha ficaria atrás do véu deste diálogo: a recusa fica aqui dentro.
          setErro(semCodigoDeRegra(r.error));
          return;
        }
        report(r, `${r.value.nome} vinculado à Comunidade.`);
        onClose();
      }}
      onCancel={onClose}
    >
      <div className="grid gap-3">
        <Field label="Grupo" required hint="Só Grupo ativo, do mesmo Canal, sem Comunidade e em que o Canal administra.">
          {(id) => <Select id={id} value={grupoId} onChange={setGrupoId} searchable placeholder="Escolher o Grupo" options={opcoes} />}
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
