"use client";

/**
 * O POPUP DO GRUPO — a ficha no formato da Tarefa (24). No centro: o tipo, o
 * selo, os marcadores e o menu; o nome grande e a descrição; as
 * propriedades em duas colunas (o espelhado do provedor à esquerda, as
 * Configurações e a Captação à direita — Toggles desligados dizem por quê);
 * e as seções Participações, Pedidos de Entrada, Links de Captação e a
 * Conversa de grupo. À direita, a Atividade. O mesmo componente serve à
 * página cheia (`modo="pagina"`).
 */

import Link from "next/link";
import { useId, useState } from "react";
import {
  ArrowUpToLine,
  CircleDot,
  Crown,
  Fingerprint,
  Gauge,
  Hash,
  Layers,
  Link2,
  Lock,
  Megaphone,
  MousePointerBan,
  MousePointerClick,
  Radio,
  RefreshCw,
  ShieldCheck,
  Tally5,
  Type,
  UserCog,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useData, useRun } from "@/dados/store";
import {
  adicionarNotaNoAtivo,
  arquivarGrupo,
  definirCanalDoGrupo,
  editarCaptacaoDoGrupo,
  editarGrupo,
  enviarGrupoALixeira,
  recusaExternaNoGrupo,
  regenerarLinkDeConvite,
  restaurarGrupo,
  restaurarGrupoDaLixeira,
  sairDoGrupo,
  sincronizarGrupo,
  zerarCliques,
} from "@n1/dominio/operations";
import { cliquesContabilizados, linksDoGrupo, marcadoresDoGrupo, motivoDeInelegibilidade, ocupacao, participacoesVigentes, urlDoArquivo } from "@n1/dominio/derive-ferramentas";
import type { ConfiguracoesDoGrupo } from "@n1/dominio/types";
import { LinhaDeProp } from "@/features/estrutura/linha-de-propriedade";
import { FotoDoGrupo } from "./aparencia-do-grupo";
import { AsideDeAtividade, EditorDeNumero, EditorDeTexto, rotuloPeloMapa, useNomeDoAtor } from "@/features/shell/ficha";
import { useAvisosSemCodigo } from "@/features/ia/avisos";
import { Leitura } from "@/features/ia/leitura";
import { atividadesSemCodigo, motivoSemCodigo } from "@/features/shell/sem-codigo";
import { useFormat } from "@/features/shell/use-format";
import { ActionMenu, Button, concordar, ConditionMarker, ConfirmDialog, CorpoDeTela, EmptyState, Icone, limparTextoDoDominio, Pilula, ReguaDeSecao, Select, SidePanel, StateSeal, TextInput, TextoTruncado, Toggle } from "@/features/shell/ui";
import { nomeDe, useNomesDoCrm } from "@/dados/crm/nomes";
import { ConversaDoGrupo } from "./conversa-do-grupo";
import { recusaSePronta, useCanaisDasFerramentas, useCrmDasFerramentas } from "./crm-das-ferramentas";
import { SecaoDeParticipacoes } from "./participacoes";
import { SecaoDePedidosDeEntrada } from "./pedidos-de-entrada";
import {
  CONFIGURACAO_DO_GRUPO_LABEL,
  FAIXA_DE_OCUPACAO_LABEL,
  FAIXA_DE_OCUPACAO_TOM,
  MARCADOR_DO_GRUPO_LABEL,
  MARCADOR_DO_GRUPO_TOM,
  ORIGEM_DE_CRIACAO_LABEL,
  PAPEL_DO_CANAL_LABEL,
  PAPEL_DO_CANAL_TOM,
  PAPEL_NA_COMUNIDADE_LABEL,
  SINCRONIZACAO_LABEL,
  SINCRONIZACAO_TOM,
  estadoDoCanal,
  ocupacaoTexto,
} from "./rotulos";

/**
 * O antes e o depois do Registro do Grupo em palavras (Fechamento · Frente D, portão): "Grupo sincronizado" grava a
 * chave da Sincronização ("nuncaConferido → sincronizado"), e a linha a mostra como a pílula da ficha.
 */
const ROTULO_DO_REGISTRO_DO_GRUPO = rotuloPeloMapa(SINCRONIZACAO_LABEL);

export function GrupoPopup({ grupoId, onClose }: { readonly grupoId: string | null; readonly onClose: () => void }) {
  if (grupoId === null) return null;
  return (
    <SidePanel
      title="Grupo"
      open
      onClose={onClose}
      semRespiro
      footer={
        <span className="flex flex-1 items-center justify-end">
          <Link href={`/ferramentas/grupos/${grupoId}`} className="btn btn-fantasma btn-sm">
            Abrir em página cheia
          </Link>
        </span>
      }
    >
      <GrupoCompleto grupoId={grupoId} modo="popup" onClose={onClose} />
    </SidePanel>
  );
}

const ICONE_DA_CONFIGURACAO: Record<keyof ConfiguracoesDoGrupo, LucideIcon> = {
  somenteAdministradoresEnviam: Megaphone,
  somenteAdministradoresEditamDados: Lock,
  administradoresAprovamEntrada: ShieldCheck,
  somenteAdministradoresAdicionamParticipantes: UserPlus,
};

/** Um Toggle que cabe numa LinhaDeProp: o rótulo acessível é o da linha. */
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

export function GrupoCompleto({ grupoId, modo, onClose }: { readonly grupoId: string; readonly modo: "popup" | "pagina"; readonly onClose?: () => void }) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  // Os avisos moram na própria ficha: um Toast na página ficaria atrás do véu do popup.
  const { avisos, report } = useAvisosSemCodigo();
  const authorLabel = useNomeDoAtor();
  const [confirmando, setConfirmando] = useState<"lixeira" | "sair" | "regenerar" | null>(null);
  const [nomeDigitado, setNomeDigitado] = useState("");
  // Canal e Criador vêm do CRM novo (GET /canais e POST /crm/nomes), não do store (3.4.8).
  const canaisDoCrm = useCanaisDasFerramentas();
  const crm = useCrmDasFerramentas(canaisDoCrm);

  const grupo = state.grupos.find((g) => g.id === grupoId);
  const nomeDoCriador = useNomesDoCrm(grupo?.contatoCriadorId ? [{ tipo: "contact", id: grupo.contatoCriadorId }] : []);
  if (!grupo) {
    return (
      <div className="p-6">
        <EmptyState title="Grupo não encontrado." hint="O endereço pode estar errado, ou você não tem permissão para vê-lo." />
      </div>
    );
  }

  const canal = canaisDoCrm.canalPorId(grupo.canalId);
  const comunidade = state.comunidades.find((c) => c.id === grupo.comunidadeId);
  const externa = recusaSePronta(canaisDoCrm, () => recusaExternaNoGrupo(state, grupo, "administrador", crm));
  const externaComoParticipante = recusaSePronta(canaisDoCrm, () => recusaExternaNoGrupo(state, grupo, "participante", crm));
  const naLixeira = grupo.lifecycle === "naLixeira";
  const editavelInterno = !naLixeira;
  const somenteLeitura = naLixeira ? "Um Grupo na lixeira é somente leitura." : undefined;
  const motivoAvisosCaptacao = grupo.papelNaComunidade === "avisos" ? "O Grupo de avisos não admite Captação ativa." : undefined;
  const o = ocupacao(grupo);
  const marcas = marcadoresDoGrupo(state, grupo);
  const activity = atividadesSemCodigo(state.activity.filter((a) => a.objectId === grupo.id));
  const links = linksDoGrupo(state, grupo.id);
  // WP6a (U-138): a frase do domínio ainda traz o código da regra ("(INV-GRP-06)"), e ela vai à tela.
  const inelegivel = motivoSemCodigo(motivoDeInelegibilidade(state, grupo));
  const outrosAdmins = participacoesVigentes(grupo).filter((p) => p.papel === "administrador" && p.canalParticipanteId !== grupo.canalId).length;
  const sairIrreversivel = grupo.sincronizacao.papelDoCanal === "administrador" && outrosAdmins === 0;

  const gravar = (patch: Parameters<typeof editarGrupo>[3], mensagem: string) => report(run((data, me) => editarGrupo(data, me, grupo.id, patch, crm)), mensagem);
  const gravarCaptacao = (patch: Parameters<typeof editarCaptacaoDoGrupo>[3], mensagem: string) => report(run((data, me) => editarCaptacaoDoGrupo(data, me, grupo.id, patch)), mensagem);

  const menu = [
    { label: "Sincronizar", onSelect: () => report(run((data, me) => sincronizarGrupo(data, me, grupo.id, crm)), "Grupo sincronizado."), ...(naLixeira ? { disabledReason: "Na lixeira." } : {}) },
    grupo.lifecycle === "ativo"
      ? { label: "Arquivar", onSelect: () => report(run((data, me) => arquivarGrupo(data, me, grupo.id)), "Grupo arquivado. O grupo no provedor não muda.") }
      : grupo.lifecycle === "arquivado"
        ? { label: "Restaurar", onSelect: () => report(run((data, me) => restaurarGrupo(data, me, grupo.id)), "Grupo restaurado.") }
        : { label: "Restaurar da lixeira", onSelect: () => report(run((data, me) => restaurarGrupoDaLixeira(data, me, grupo.id)), "Grupo restaurado: sincronize antes de qualquer Ferramenta externa.") },
    {
      label: "Sair do Grupo",
      destructive: true,
      onSelect: () => setConfirmando("sair"),
      ...(externaComoParticipante ? { disabledReason: externaComoParticipante } : {}),
    },
    {
      label: "Enviar à lixeira",
      destructive: true,
      onSelect: () => setConfirmando("lixeira"),
      ...(naLixeira ? { disabledReason: "Já está na lixeira." } : {}),
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-modo={modo}>
      <ConfirmDialog
        open={confirmando === "lixeira"}
        title={`Enviar “${grupo.nome}” à lixeira?`}
        description="O Grupo sai das listas e dos Links de Captação; o grupo no provedor e os participantes não mudam. As Participações ficam na história."
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={() => {
          const r = run((data, me) => enviarGrupoALixeira(data, me, grupo.id));
          setConfirmando(null);
          report(r, "Grupo enviado à lixeira.");
          if (r.ok) onClose?.();
        }}
        onCancel={() => setConfirmando(null)}
      />
      <ConfirmDialog
        modo="confirmacao"
        open={confirmando === "sair"}
        title={`Sair de “${grupo.nome}”?`}
        description={
          sairIrreversivel
            ? "O Canal é o único administrador, e sair não tem volta: a plataforma perde o controle e o provedor pode dissolver o grupo. Digite o nome do Grupo para confirmar."
            : `Há ${fmt.contagem(outrosAdmins, "outro administrador", "outros administradores")}: o grupo continua com ${concordar(outrosAdmins, "ele", "eles")}. O Grupo fica inacessível aqui; arquivar é outro ato.`
        }
        confirmLabel="Sair do Grupo"
        destructive
        {...(sairIrreversivel && nomeDigitado.trim() !== grupo.nome ? { confirmDisabledReason: "Digite o nome exato do Grupo." } : {})}
        onConfirm={() => {
          const r = run((data, me) => sairDoGrupo(data, me, grupo.id, { entendiIrreversivel: true }, crm));
          setConfirmando(null);
          setNomeDigitado("");
          report(r, "O Canal saiu do Grupo. Ele ficou inacessível; arquive-o se não for voltar.");
        }}
        onCancel={() => {
          setConfirmando(null);
          setNomeDigitado("");
        }}
      >
        {sairIrreversivel ? <TextInput value={nomeDigitado} onChange={setNomeDigitado} placeholder={grupo.nome} /> : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirmando === "regenerar"}
        title="Regenerar o Link de convite?"
        description="O endereço atual deixa de valer no provedor: quem o tem guardado não entra mais. Os Links de Captação não mudam: eles apontam para o Grupo, não para o endereço."
        confirmLabel="Regenerar"
        destructive
        onConfirm={() => {
          setConfirmando(null);
          report(run((data, me) => regenerarLinkDeConvite(data, me, grupo.id, crm)), "Link de convite regenerado.");
        }}
        onCancel={() => setConfirmando(null)}
      />

      <div className="@container flex min-h-0 flex-1">
        <div className="flex min-h-0 flex-1 flex-col @4xl:flex-row">
          <CorpoDeTela>
            {avisos}

            <div className="@container mx-auto w-full max-w-4xl">
              <div className="flex flex-wrap items-center gap-2">
                <Pilula cor="var(--info)" className="gap-1.5">
                  <Icone de={Users} tamanho="xs" />
                  Grupo
                </Pilula>
                <StateSeal state={grupo.lifecycle} genero="masculino" />
                {grupo.papelNaComunidade === "avisos" ? <Pilula tom="info">Grupo de avisos</Pilula> : null}
                {marcas.map((m) => (
                  <ConditionMarker key={m} tone={MARCADOR_DO_GRUPO_TOM[m]}>
                    {MARCADOR_DO_GRUPO_LABEL[m]}
                  </ConditionMarker>
                ))}
                <span className="ml-auto flex items-center gap-1">
                  <ActionMenu items={menu} />
                </span>
              </div>

              {/* O topo: a capa (só da plataforma, C41) e a foto ao lado do nome. */}
              {urlDoArquivo(state, grupo.capaFileId) ? (
                <div className="grupo-ficha-capa">
                  {/* Imagem local (data URL) do armazém da sessão. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={urlDoArquivo(state, grupo.capaFileId)} alt={`Capa do grupo ${grupo.nome}`} />
                </div>
              ) : null}
              <div className="grupo-ficha-identidade" data-sobre-capa={urlDoArquivo(state, grupo.capaFileId) ? "" : undefined}>
                <FotoDoGrupo url={urlDoArquivo(state, grupo.fotoFileId)} nome={grupo.nome} tamanho="ficha" />
                <h1 className="ed-display min-w-0 px-2 py-1">{grupo.nome}</h1>
              </div>
              <LinhaDeProp
                icone={Type}
                rotulo="Descrição"
                valor={grupo.descricao || "Adicionar descrição…"}
                editavel={editavelInterno && !externa}
                motivo={somenteLeitura ?? externa}
                editor={<EditorDeTexto valor={grupo.descricao} onSave={(v) => gravar({ descricao: v }, "Descrição alterada no provedor.")} placeholder="Para que serve este grupo" />}
              />

              <div className="mt-4 grid gap-x-8 gap-y-0.5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="grid min-w-0 content-start gap-0.5">
                  <LinhaDeProp
                    icone={Users}
                    rotulo="Nome"
                    valor={grupo.nome}
                    editavel={editavelInterno && !externa}
                    motivo={somenteLeitura ?? externa}
                    editor={<EditorDeTexto valor={grupo.nome} onSave={(v) => gravar({ nome: v }, "Nome alterado no provedor.")} placeholder="Nome do grupo" />}
                  />
                  <LinhaDeProp
                    icone={Radio}
                    rotulo="Canal administrador"
                    valor={canal ? canal.nome : "Nenhum: o Grupo ficou órfão"}
                    editavel={editavelInterno}
                    motivo={somenteLeitura ?? "Trocar o Canal exige administrar; o novo Canal precisa conferir o Grupo."}
                    editor={
                      <span className="block w-64">
                        <Select
                          value={grupo.canalId ?? ""}
                          onChange={(v) => report(run((data, me) => definirCanalDoGrupo(data, me, grupo.id, v, crm)), "Canal administrador alterado: sincronize.")}
                          placeholder="Escolher o Canal"
                          options={canaisDoCrm.canaisDeWhatsApp.map((c) => ({ value: c.id, label: c.nome, detail: estadoDoCanal(c.conexao) }))}
                        />
                      </span>
                    }
                  />
                  {/* WP6a (U-262, U-276): o que não se edita é TEXTO, não botão desligado (somava paradas de Tab e
                      parecia editável), e cada linha tem o seu ícone (Nome, Ocupação e Teto repetiam o de pessoas). */}
                  {grupo.contatoCriadorId ? (
                    <LinhaDeProp
                      icone={Crown}
                      rotulo="Criador do grupo"
                      controle={
                        <Leitura>
                          {(() => {
                            // `null` = a api não nomeou (Contato removido, de outro Espaço ou sem permissão).
                            const criador = nomeDe(nomeDoCriador, "contact", grupo.contatoCriadorId ?? "");
                            return criador === undefined ? "Carregando…" : (criador ?? "Contato removido");
                          })()}
                        </Leitura>
                      }
                      motivo="Escolhido na criação: entrou como administrador. No WhatsApp, quem criou o grupo foi o Canal administrador."
                    />
                  ) : null}
                  <LinhaDeProp
                    icone={UserCog}
                    rotulo="Papel do Canal"
                    controle={
                      <span className="px-1">
                        <Pilula tom={PAPEL_DO_CANAL_TOM[grupo.sincronizacao.papelDoCanal]}>{PAPEL_DO_CANAL_LABEL[grupo.sincronizacao.papelDoCanal]}</Pilula>
                      </span>
                    }
                    motivo="Vem da Sincronização: o provedor diz o que o Canal é no grupo."
                  />
                  <LinhaDeProp
                    icone={Gauge}
                    rotulo="Ocupação"
                    controle={
                      <span className="app-base flex items-center gap-1.5 px-1" style={{ color: "var(--texto)" }}>
                        <span className="app-numero">{ocupacaoTexto(o.vigentes, o.teto, fmt.number)}</span>
                        <Pilula tom={FAIXA_DE_OCUPACAO_TOM[o.faixa]}>{FAIXA_DE_OCUPACAO_LABEL[o.faixa]}</Pilula>
                        {o.teto !== o.capacidade ? <span className="app-meta">· Capacidade {fmt.number(o.capacidade)}</span> : null}
                      </span>
                    }
                    motivo="Participações vigentes sobre o teto. Calculada a cada leitura."
                  />
                  <LinhaDeProp
                    icone={Link2}
                    rotulo="Link de convite"
                    controle={
                      grupo.linkDeConvite ? (
                        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="identificador min-w-0 break-all">{grupo.linkDeConvite.endereco}</span>
                          <Pilula tom={grupo.linkDeConvite.estado === "valido" ? "sucesso" : grupo.linkDeConvite.estado === "invalido" ? "erro" : "neutro"}>{grupo.linkDeConvite.estado === "valido" ? "válido" : grupo.linkDeConvite.estado === "invalido" ? "inválido" : "desconhecido"}</Pilula>
                          <Button size="sm" variant="ghost" onClick={() => setConfirmando("regenerar")} disabled={externa !== undefined} {...(externa ? { disabledReason: externa } : {})}>
                            Regenerar
                          </Button>
                        </span>
                      ) : (
                        <span className="app-base" style={{ color: "var(--texto)" }}>
                          Ausente: o provedor só entrega a administradores
                        </span>
                      )
                    }
                  />
                  <LinhaDeProp
                    icone={RefreshCw}
                    rotulo="Sincronização"
                    controle={
                      <span className="flex flex-wrap items-center gap-1.5 px-1">
                        <Pilula tom={SINCRONIZACAO_TOM[grupo.sincronizacao.estado]}>{SINCRONIZACAO_LABEL[grupo.sincronizacao.estado]}</Pilula>
                        {grupo.sincronizacao.conferidoEm ? <span className="app-meta">{fmt.relative(grupo.sincronizacao.conferidoEm)}</span> : null}
                        {/* Fechamento · Frente D3 (U-064): o detalhe é frase que o domínio grava (a da restauração traz o código da regra); sai limpa na hora de mostrar. */}
                        {grupo.sincronizacao.detalhe ? <span className="app-meta">· {limparTextoDoDominio(grupo.sincronizacao.detalhe)}</span> : null}
                      </span>
                    }
                    motivo="Muda por “Sincronizar”."
                  />
                  <LinhaDeProp
                    icone={Fingerprint}
                    rotulo="Identificador externo"
                    controle={grupo.identificadorExterno ? <span className="identificador min-w-0 break-all px-1">{grupo.identificadorExterno}</span> : <Leitura>Nenhum</Leitura>}
                    motivo="Como o provedor identifica o grupo."
                  />
                  <LinhaDeProp icone={Hash} rotulo="Origem" controle={<Leitura>{ORIGEM_DE_CRIACAO_LABEL[grupo.origemDeCriacao]}</Leitura>} motivo="Não muda depois de criado." />
                </div>

                <div className="grid min-w-0 content-start gap-0.5">
                  {(Object.keys(CONFIGURACAO_DO_GRUPO_LABEL) as Array<keyof ConfiguracoesDoGrupo>).map((chave) => (
                    <LinhaDeProp
                      key={chave}
                      icone={ICONE_DA_CONFIGURACAO[chave]}
                      rotulo={CONFIGURACAO_DO_GRUPO_LABEL[chave].curto}
                      controle={
                        <ToggleDeLinha
                          rotulo={CONFIGURACAO_DO_GRUPO_LABEL[chave].titulo}
                          ligado={grupo.configuracoes[chave]}
                          onChange={(v) => gravar({ configuracoes: { [chave]: v } }, `${CONFIGURACAO_DO_GRUPO_LABEL[chave].titulo}: ${v ? "sim" : "não"}, alterado no provedor.`)}
                          motivo={somenteLeitura ?? externa}
                        />
                      }
                    />
                  ))}
                  <LinhaDeProp
                    icone={MousePointerClick}
                    rotulo="Captação ativa"
                    controle={<ToggleDeLinha rotulo="Captação ativa" ligado={grupo.captacao.estado === "ativa"} onChange={(v) => gravarCaptacao({ estado: v ? "ativa" : "inativa" }, v ? "Captação ativada." : "Captação inativada: o Grupo sai dos Links, nada muda no provedor.")} motivo={somenteLeitura ?? motivoAvisosCaptacao} />}
                  />
                  <LinhaDeProp
                    icone={MousePointerBan}
                    rotulo="Limite de cliques"
                    valor={grupo.captacao.limiteDeCliques !== undefined ? fmt.number(grupo.captacao.limiteDeCliques) : "Sem limite"}
                    editavel={editavelInterno}
                    motivo={somenteLeitura}
                    editor={<EditorDeNumero valor={grupo.captacao.limiteDeCliques} onSave={(n) => gravarCaptacao({ limiteDeCliques: n ?? 0 }, "Limite de cliques alterado.")} placeholder="Sem limite" />}
                  />
                  <LinhaDeProp
                    icone={ArrowUpToLine}
                    rotulo="Teto de captação"
                    valor={grupo.captacao.tetoDeCaptacao !== undefined ? fmt.number(grupo.captacao.tetoDeCaptacao) : `A Capacidade (${fmt.number(grupo.capacidade)})`}
                    editavel={editavelInterno}
                    motivo={somenteLeitura}
                    editor={<EditorDeNumero valor={grupo.captacao.tetoDeCaptacao} onSave={(n) => gravarCaptacao(n === undefined ? { tetoDeCaptacao: undefined } : { tetoDeCaptacao: n }, "Teto de captação alterado.")} placeholder="A Capacidade" />}
                  />
                  <LinhaDeProp
                    icone={Tally5}
                    rotulo="Cliques contabilizados"
                    controle={
                      <span className="flex items-center gap-1.5">
                        <span className="app-numero">{fmt.number(cliquesContabilizados(state, grupo))}</span>
                        <Button size="sm" variant="ghost" onClick={() => report(run((data, me) => zerarCliques(data, me, grupo.id)), "Cliques zerados.")} disabled={naLixeira} disabledReason="Na lixeira.">
                          Zerar
                        </Button>
                      </span>
                    }
                  />
                  <LinhaDeProp
                    icone={Layers}
                    rotulo="Comunidade"
                    controle={
                      comunidade ? (
                        <span className="flex items-center gap-1.5">
                          <Link href={`/ferramentas/comunidades?comunidade=${comunidade.id}`} className="hover:underline">
                            {comunidade.nome}
                          </Link>
                          {grupo.papelNaComunidade ? <Pilula tom={grupo.papelNaComunidade === "avisos" ? "info" : "neutro"}>{PAPEL_NA_COMUNIDADE_LABEL[grupo.papelNaComunidade]}</Pilula> : null}
                          {comunidade.lifecycle === "arquivado" ? <ConditionMarker tone="warning">Comunidade arquivada</ConditionMarker> : null}
                        </span>
                      ) : (
                        <span className="app-base" style={{ color: "var(--texto)" }}>
                          Nenhuma
                        </span>
                      )
                    }
                  />
                  <LinhaDeProp
                    icone={CircleDot}
                    rotulo="Estado"
                    controle={
                      grupo.lifecycle === "ativo" ? (
                        <Leitura>Ativo</Leitura>
                      ) : (
                        <span className="px-1">
                          <StateSeal state={grupo.lifecycle} genero="masculino" />
                        </span>
                      )
                    }
                    motivo="Muda pelas ações do menu: Arquivar, Enviar à lixeira, Restaurar."
                  />
                </div>
              </div>

              <hr className="my-6 border-0" style={{ borderTop: "1px solid var(--linha)" }} />

              <div className="grid gap-6">
                <SecaoDeParticipacoes grupo={grupo} report={report} />
                <SecaoDePedidosDeEntrada grupo={grupo} report={report} />

                <section>
                  <ReguaDeSecao rotulo="Links de Captação" contagem={links.length} />
                  {inelegivel ? (
                    <p className="app-sm mb-2" style={{ color: "var(--aviso)" }}>
                      Não recebe cliques agora: {inelegivel}
                    </p>
                  ) : null}
                  {links.length === 0 ? (
                    <EmptyState compact title="Nenhum Link aponta para este Grupo." hint={grupo.papelNaComunidade === "avisos" ? "O Grupo de avisos nunca é elegível." : "Crie um Link na aba Grupos e escolha este Grupo como elegível."} />
                  ) : (
                    <ul className="pilha-solta">
                      {links.map((l) => (
                        <li key={l.id} className="item-solto">
                          <Icone de={Link2} tamanho="xs" style={{ color: "var(--texto-3)" }} />
                          <span className="min-w-0 flex-1">
                            <TextoTruncado className="app-md" style={{ color: "var(--texto)" }}>
                              {l.nome}
                            </TextoTruncado>
                            {/* Segunda passada · G5: o plural certo ("clique(s)" saiu) e o texto inteiro no title, quando corta. */}
                            <TextoTruncado className="app-meta">
                              {(() => {
                                const cliques = l.cliques.filter((c) => c.grupoId === grupo.id).length;
                                return `/l/${l.slug} · ${fmt.contagem(cliques, "clique", "cliques")} para este Grupo`;
                              })()}
                            </TextoTruncado>
                          </span>
                          <Pilula tom={l.ativo ? "sucesso" : "neutro"}>{l.ativo ? "ativo" : "inativo"}</Pilula>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section>
                  <ReguaDeSecao rotulo="Conversa de grupo" />
                  <ConversaDoGrupo grupoId={grupo.id} report={report} {...(grupo.papelNaComunidade === "avisos" ? { nota: "Todos os membros da Comunidade leem; só administradores publicam." } : {})} />
                </section>
              </div>
            </div>
          </CorpoDeTela>

          <AsideDeAtividade
            comments={grupo.comments}
            activity={activity}
            onAddNote={(texto) => run((data, me) => adicionarNotaNoAtivo(data, me, "grupo", grupo.id, texto))}
            editavel={editavelInterno}
            authorLabel={authorLabel}
            report={report}
            vazioDoRegistro="Nenhum Registro de Atividade neste Grupo."
            rotuloDoValor={ROTULO_DO_REGISTRO_DO_GRUPO}
            vazioDica="O que você escrever aqui fica no Grupo, com autor e hora, e não vai para o grupo do WhatsApp."
          />
        </div>
      </div>
    </div>
  );
}
