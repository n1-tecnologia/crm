"use client";

/**
 * A FICHA DA COLEÇÃO (20): o cabeçalho com o estado e a privacidade, o
 * botão primário [Adicionar Documento] com o menu de governança, e quatro
 * abas — Documentos, Fontes, Acesso (as Concessões a Agentes, que vivem
 * aqui e não no Agente, DO-CNH-12) e Retenção (leitura). Cada controle
 * desligado repete a frase que a operação recusaria (`permissoes-ia`).
 */

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import {
  arquivarColecao,
  arquivarDocumento,
  editarColecao,
  recusaNaColecao,
  recusaNoDocumento,
  restaurarColecao,
  restaurarDocumento,
  revogarColecao,
} from "@n1/dominio/operations";
import type { Collection, KnowledgeDocument, KnowledgeSource } from "@n1/dominio/types";
import { PROCESSING_LABEL, SOURCE_KIND_LABEL } from "@/features/shell/format";
import { useAvisosSemCodigo } from "../avisos";
import { marcarSeMuda, useNavegar } from "@/features/shell/navegacao";
import { marcarChegada, useRecente } from "@/features/shell/recente";
import { useFormat } from "@/features/shell/use-format";
import {
  Abas,
  AcoesDoCabecalho,
  ActionMenu,
  Button,
  ConditionMarker,
  ConfirmDialog,
  contagem,
  CorpoDeTela,
  EmptyState,
  formatarNumero,
  limparMotivoDoDominio,
  PageHeader,
  Painel,
  Pilula,
  ReguaDeSecao,
  StateSeal,
  TextoTruncado,
  type AcaoDoCabecalho,
  type ItemDeMenu,
} from "@/features/shell/ui";
import { AdicionarDocumentoDialog } from "./adicionar-documento-dialog";
import { ConcederColecaoDialog } from "./conceder-colecao-dialog";
import { MoverDocumentoDialog } from "./mover-documento-dialog";
import { NovaFonteDialog } from "./nova-fonte-dialog";
import { NovaVersaoDialog } from "./nova-versao-dialog";
import { CONTENT_TYPE_LABEL, GRANT_ACTION_LABEL, PROCESSING_TOM, SOURCE_STATE_LABEL, SOURCE_STATE_TOM, motivoSemVersaoNova, politicaDeAtualizacao } from "./rotulos";

type Aba = "documentos" | "fontes" | "acesso" | "retencao";

const ABAS: readonly Aba[] = ["documentos", "fontes", "acesso", "retencao"];

const ROTULO_DA_ABA: Record<Aba, string> = {
  documentos: "Documentos",
  fontes: "Fontes",
  acesso: "Acesso",
  retencao: "Retenção",
};

type Dialogo = "documento" | "fonte" | "conceder" | "mover" | "versao" | "arquivar" | "privar" | null;

/** 6.3 — o Documento de uma Fonte que não atualiza fica desatualizado; a Envio manual nunca desatualiza. */
// Fechamento · Frente B: guarda de tipo, para o aviso nomear a Fonte e o estado dela (no feminino) sem `?.`.
const fonteDesatualiza = (fonte: KnowledgeSource | undefined): fonte is KnowledgeSource =>
  fonte !== undefined && fonte.kind !== "envioManual" && fonte.state !== "ativo";

export function ColecaoCompleta({ colecaoId }: { readonly colecaoId: string }) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const { avisos, report } = useAvisosSemCodigo();
  const recente = useRecente();
  const [navegar] = useNavegar();
  const query = useSearchParams();
  const [aba, setAba] = useState<Aba>(() => {
    const pedida = query.get("aba");
    return ABAS.find((a) => a === pedida) ?? "documentos";
  });
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  // O Documento alvo de "Mover" e "Nova Versão" fica depois de fechar: o diálogo ainda sai animando.
  const [documentoAlvo, setDocumentoAlvo] = useState<string>("");

  const colecao = state.collections.find((c) => c.id === colecaoId);

  if (!colecao) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Coleção não encontrada" />
        <CorpoDeTela>
          <EmptyState title="Coleção não encontrada." hint="O endereço pode estar errado, ou você não tem permissão para vê-la." />
        </CorpoDeTela>
      </div>
    );
  }

  const documentos = state.documents.filter((d) => d.collectionId === colecao.id);
  // Segunda passada · G5 (U-228): o Documento na lixeira ficava na lista enquanto o cabeçalho e a aba diziam 0. A
  // lista e as contagens são dos Documentos fora da lixeira (ativos e arquivados, os dois na lista); os da lixeira
  // vão numa seção à parte, contados à parte, com o caminho de volta.
  const foraDaLixeira = documentos.filter((d) => d.lifecycle !== "naLixeira");
  const documentosNaLixeira = documentos.filter((d) => d.lifecycle === "naLixeira");
  const concessoes = state.collectionGrants.filter((g) => g.collectionId === colecao.id);
  const proprietario = state.members.find((m) => m.id === colecao.ownerMemberId);
  const ativa = colecao.lifecycle === "ativo";
  const naLixeira = colecao.lifecycle === "naLixeira";

  // As mesmas frases de `permissoes-ia`: o botão desligado diz o que a operação diria.
  const recusaAdministrar = limparMotivoDoDominio(recusaNaColecao(state, memberId, colecao, "administrar"));
  const recusaCriar = limparMotivoDoDominio(recusaNaColecao(state, memberId, colecao, "criar")) ?? (ativa ? undefined : "Restaure a Coleção antes.");
  const recusaFonte = recusaAdministrar ?? (ativa ? undefined : "Restaure a Coleção antes.");
  const recusaConceder = recusaAdministrar ?? (naLixeira ? "Restaure a Coleção antes." : undefined);
  const somenteLeitura = naLixeira
    ? "Esta Coleção está na lixeira: nada aqui é editável até restaurá-la."
    : colecao.lifecycle === "arquivado"
      ? "Coleção arquivada: as Fontes estão pausadas e os Agentes não a consultam. Restaure para voltar a editar."
      : limparMotivoDoDominio(recusaNaColecao(state, memberId, colecao, "criar"));

  const abrirDoDocumento = (tipo: "mover" | "versao", documentId: string) => {
    setDocumentoAlvo(documentId);
    setDialogo(tipo);
  };

  /*
    WP6a (U-163): UMA ação sólida, a da aba aberta — Adicionar Documento, Nova
    Fonte ou Dar acesso a um Agente —, e ela não se repete no ⋯ nem em botão
    sólido dentro da aba (na aba Acesso eram dois roxos lado a lado).
  */
  /*
    Fora de uso (arquivada ou na lixeira), a sólida é Restaurar (PADRÕES §1), como na
    Automação, na Habilidade e no Agente: antes ela seguia sendo a da aba, desligada
    com "Restaure a Coleção antes.", e o caminho ficava escondido no ⋯.
  */
  const recusaRestaurar = limparMotivoDoDominio(recusaNaColecao(state, memberId, colecao, naLixeira ? "excluir" : "administrar"));
  const primariaDaAba: AcaoDoCabecalho = !ativa
    ? {
        rotulo: naLixeira ? "Restaurar da lixeira" : "Restaurar",
        onClick: () => report(run((data, me) => restaurarColecao(data, me, colecao.id)), "Coleção restaurada."),
        ...(recusaRestaurar ? { desligadoPor: recusaRestaurar } : {}),
      }
    : aba === "fontes"
      ? { rotulo: "Nova Fonte", icone: Plus, onClick: () => setDialogo("fonte"), ...(recusaFonte ? { desligadoPor: recusaFonte } : {}) }
      : aba === "acesso"
        ? { rotulo: "Dar acesso a um Agente", onClick: () => setDialogo("conceder"), ...(recusaConceder ? { desligadoPor: recusaConceder } : {}) }
        : { rotulo: "Adicionar Documento", icone: Plus, onClick: () => setDialogo("documento"), ...(recusaCriar ? { desligadoPor: recusaCriar } : {}) };
  // A ação da aba só sai do ⋯ quando ela é a sólida.
  const daAba = (alvo: Aba): boolean => ativa && (aba === alvo || (alvo === "documentos" && aba === "retencao"));
  const menu: ItemDeMenu[] = [
    ...(daAba("documentos") ? [] : [{ label: "Adicionar Documento…", onSelect: () => setDialogo("documento"), ...(recusaCriar ? { disabledReason: recusaCriar } : {}) }]),
    ...(daAba("fontes") ? [] : [{ label: "Nova Fonte…", onSelect: () => setDialogo("fonte"), ...(recusaFonte ? { disabledReason: recusaFonte } : {}) }]),
    ...(daAba("acesso") ? [] : [{ label: "Dar acesso a um Agente…", onSelect: () => setDialogo("conceder"), ...(recusaConceder ? { disabledReason: recusaConceder } : {}) }]),
    colecao.isPrivate
      ? {
          label: "Tornar pública",
          onSelect: () => report(run((data, me) => editarColecao(data, me, colecao.id, { isPrivate: false })), "Coleção tornada pública."),
          ...(recusaFonte ? { disabledReason: recusaFonte } : {}),
        }
      : { label: "Tornar privada…", onSelect: () => setDialogo("privar"), ...(recusaFonte ? { disabledReason: recusaFonte } : {}) },
  ];
  // Arquivar é destrutiva aqui e no cartão de Personalizar: fim do ⋯, em vermelho, com confirmação destrutiva.
  const destrutivas: Omit<ItemDeMenu, "destructive">[] = ativa
    ? [{ label: "Arquivar…", onSelect: () => setDialogo("arquivar"), ...(recusaAdministrar ? { disabledReason: recusaAdministrar } : {}) }]
    : [];

  const fechar = () => setDialogo(null);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/ia/personalizar/conhecimento" onNavigate={() => marcarSeMuda("/ia/personalizar/conhecimento")} className="hover:underline">
            Conhecimento
          </Link>
        }
        title={colecao.name}
        seal={
          <>
            <StateSeal state={colecao.lifecycle} genero="feminino" />
            {colecao.isPrivate ? <Pilula tom="aviso">privada</Pilula> : null}
          </>
        }
        meta={`${fmt.contagem(foraDaLixeira.length, "Documento", "Documentos")}${documentosNaLixeira.length > 0 ? ` · ${fmt.number(documentosNaLixeira.length)} na lixeira` : ""}`}
        actions={<AcoesDoCabecalho primaria={primariaDaAba} menu={menu} destrutivas={destrutivas} rotuloDoMenu="Ações da Coleção" />}
        {...(colecao.description || proprietario
          ? {
              details: (
                <>
                  {colecao.description ? (
                    <span className="app-base" style={{ color: "var(--texto-2)" }}>
                      {colecao.description}
                    </span>
                  ) : null}
                  <span className="app-meta">Proprietário: {proprietario?.displayName ?? "Membro não encontrado"}</span>
                </>
              ),
            }
          : {})}
      />

      {somenteLeitura ? (
        <p className="app-base shrink-0 px-4 py-2" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}>
          {somenteLeitura}
        </p>
      ) : null}

      <Abas
        rotulo="Seções da Coleção"
        abas={ABAS.map((chave) => ({
          chave,
          rotulo: ROTULO_DA_ABA[chave],
          ...(chave === "documentos" ? { contador: foraDaLixeira.length } : chave === "fontes" ? { contador: colecao.sources.length } : chave === "acesso" ? { contador: concessoes.length } : {}),
        }))}
        ativa={aba}
        aoTrocar={(chave) => setAba(chave as Aba)}
      />

      <CorpoDeTela>
        {avisos}
        <div key={aba} className="aparecer">
          {aba === "documentos" ? (
            <AbaDocumentos
              colecao={colecao}
              documentos={foraDaLixeira}
              naLixeira={documentosNaLixeira}
              recente={recente}
              onAdicionar={() => setDialogo("documento")}
              onNovaFonte={() => setDialogo("fonte")}
              onMover={(id) => abrirDoDocumento("mover", id)}
              onNovaVersao={(id) => abrirDoDocumento("versao", id)}
              {...(recusaCriar ? { recusaCriar } : {})}
              {...(recusaFonte ? { recusaFonte } : {})}
              report={report}
            />
          ) : aba === "fontes" ? (
            <AbaFontes colecao={colecao} recente={recente} />
          ) : aba === "acesso" ? (
            <AbaAcesso colecao={colecao} recente={recente} report={report} />
          ) : (
            <AbaRetencao colecao={colecao} />
          )}
        </div>
      </CorpoDeTela>

      <AdicionarDocumentoDialog
        colecaoId={colecao.id}
        open={dialogo === "documento"}
        onClose={fechar}
        onDone={(mensagem, documentId) => {
          fechar();
          // O Documento recém-criado é o que interessa: a ficha dele abre no ato — e é ela quem mostra o Toast.
          const href = `/ia/conhecimento/documentos/${documentId}`;
          marcarChegada(href, mensagem);
          navegar(href);
        }}
      />
      <NovaFonteDialog
        colecaoId={colecao.id}
        open={dialogo === "fonte"}
        onClose={fechar}
        onDone={(mensagem) => {
          fechar();
          setAba("fontes");
          report({ ok: true }, mensagem);
        }}
      />
      <ConcederColecaoDialog
        colecaoId={colecao.id}
        open={dialogo === "conceder"}
        onClose={fechar}
        onDone={(mensagem) => {
          fechar();
          setAba("acesso");
          report({ ok: true }, mensagem);
        }}
      />
      <MoverDocumentoDialog
        documentId={documentoAlvo}
        open={dialogo === "mover"}
        onClose={fechar}
        onDone={(mensagem) => {
          fechar();
          report({ ok: true }, mensagem);
        }}
      />
      <NovaVersaoDialog
        documentId={documentoAlvo}
        open={dialogo === "versao"}
        onClose={fechar}
        onDone={(mensagem) => {
          fechar();
          report({ ok: true }, mensagem);
        }}
      />
      <ConfirmDialog
        open={dialogo === "privar"}
        title={`Tornar “${colecao.name}” privada?`}
        description="Só você, o Proprietário, passa a agir nela: nem Administradores nem o Proprietário do Espaço de Trabalho entram. Os Agentes que já têm acesso continuam com ele."
        confirmLabel="Tornar privada"
        {...(recusaFonte ? { confirmDisabledReason: recusaFonte } : {})}
        onConfirm={() => {
          fechar();
          report(run((data, me) => editarColecao(data, me, colecao.id, { isPrivate: true })), "Coleção tornada privada.");
        }}
        onCancel={fechar}
      />
      <ConfirmDialog
        open={dialogo === "arquivar"}
        title={`Arquivar “${colecao.name}”?`}
        description="Arquivar pausa as Fontes e tira a Coleção das consultas dos Agentes no mesmo ato; os Documentos e as Concessões ficam guardados. Restaurar desfaz."
        confirmLabel="Arquivar"
        destructive
        {...(recusaAdministrar ? { confirmDisabledReason: recusaAdministrar } : {})}
        onConfirm={() => {
          fechar();
          report(run((data, me) => arquivarColecao(data, me, colecao.id)), "Coleção arquivada.");
        }}
        onCancel={fechar}
      />
    </div>
  );
}

/* ------------------------------------------------------------ documentos */

function AbaDocumentos({
  colecao,
  documentos,
  naLixeira,
  recente,
  recusaCriar,
  recusaFonte,
  onAdicionar,
  onNovaFonte,
  onMover,
  onNovaVersao,
  report,
}: {
  readonly colecao: Collection;
  /** Os Documentos fora da lixeira (ativos e arquivados): a lista e a contagem da aba. */
  readonly documentos: readonly KnowledgeDocument[];
  /** Os da lixeira, numa seção à parte (segunda passada · G5, U-228). */
  readonly naLixeira: readonly KnowledgeDocument[];
  readonly recente: string | null;
  readonly recusaCriar?: string;
  readonly recusaFonte?: string;
  readonly onAdicionar: () => void;
  readonly onNovaFonte: () => void;
  readonly onMover: (documentId: string) => void;
  readonly onNovaVersao: (documentId: string) => void;
  readonly report: (result: { ok: boolean; error?: string }, message: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();

  // Uma linha por Documento: a mesma na lista e na seção da lixeira (o ⋯ de cada uma traz o caminho de volta).
  const linha = (documento: KnowledgeDocument) => {
    const corrente = documento.versions.find((v) => v.number === documento.currentVersion);
    const fonte = colecao.sources.find((s) => s.id === documento.sourceId);
    const href = `/ia/conhecimento/documentos/${documento.id}`;
    const arquivadoOuNaLixeira = documento.lifecycle !== "ativo";

    const recusaMover =
      limparMotivoDoDominio(recusaNoDocumento(state, memberId, documento, "excluir")) ??
      (documento.lifecycle === "naLixeira"
        ? "Restaure o Documento da lixeira antes de mover."
        : fonte?.kind !== "envioManual"
          ? "Só Documentos de envio manual são movidos; os sincronizados seriam recriados pela Fonte."
          : undefined);
    // Terceira passada · P3-9 (r2-escritor-a-2-01): pelo estado efetivo; o da seção da lixeira diz para restaurar antes.
    const recusaVersao = limparMotivoDoDominio(recusaNoDocumento(state, memberId, documento, "editar")) ?? motivoSemVersaoNova(documento, colecao);
    const recusaArquivar = limparMotivoDoDominio(recusaNoDocumento(state, memberId, documento, "editar")) ?? (colecao.lifecycle === "ativo" ? undefined : "Restaure a Coleção antes.");
    const recusaRestaurar =
      limparMotivoDoDominio(recusaNoDocumento(state, memberId, documento, documento.lifecycle === "naLixeira" ? "excluir" : "editar")) ??
      (colecao.lifecycle === "naLixeira" ? "Restaure a Coleção antes." : undefined);

    const menu = [
      { label: "Mover para outra Coleção", onSelect: () => onMover(documento.id), ...(recusaMover ? { disabledReason: recusaMover } : {}) },
      { label: "Nova Versão", onSelect: () => onNovaVersao(documento.id), ...(recusaVersao ? { disabledReason: recusaVersao } : {}) },
      arquivadoOuNaLixeira
        ? {
            label: documento.lifecycle === "naLixeira" ? "Restaurar da lixeira" : "Restaurar",
            onSelect: () => report(run((data, me) => restaurarDocumento(data, me, documento.id)), "Documento restaurado."),
            ...(recusaRestaurar ? { disabledReason: recusaRestaurar } : {}),
          }
        : {
            label: "Arquivar",
            onSelect: () => report(run((data, me) => arquivarDocumento(data, me, documento.id)), "Documento arquivado."),
            ...(recusaArquivar ? { disabledReason: recusaArquivar } : {}),
          },
    ];

    return (
      <li key={documento.id} className="item-solto" data-recente={documento.id === recente || undefined} data-atenuado={arquivadoOuNaLixeira ? "true" : undefined}>
        <Link href={href} onNavigate={() => marcarSeMuda(href)} className="app-base min-w-0 flex-1" style={{ color: "var(--texto)" }}>
          <TextoTruncado>{documento.title}</TextoTruncado>
        </Link>
        <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
          <Pilula>{CONTENT_TYPE_LABEL[documento.contentType]}</Pilula>
          {corrente ? <Pilula tom={PROCESSING_TOM[corrente.processing]}>{PROCESSING_LABEL[corrente.processing] ?? corrente.processing}</Pilula> : null}
          <span className="app-meta">{fonte?.name ?? "Fonte eliminada"}</span>
          {fonteDesatualiza(fonte) ? (
            <ConditionMarker tone="warning" title={`A Fonte “${fonte.name}” está ${SOURCE_STATE_LABEL[fonte.state]}: o Documento não atualiza.`}>
              desatualizado
            </ConditionMarker>
          ) : null}
          <StateSeal state={documento.lifecycle} genero="masculino" />
        </span>
        <ActionMenu label={`Ações de ${documento.title}`} items={menu} />
      </li>
    );
  };

  return (
    <>
      {documentos.length === 0 ? (
        <EmptyState
          title="Nenhum Documento."
          hint="Envie um arquivo ou configure uma Fonte."
          action={
            <span className="flex flex-wrap items-center justify-center gap-2">
              {/* O mesmo "Adicionar Documento" do cabeçalho, onde a pessoa está olhando: comum, não sólido (uma ação sólida por tela). */}
              <Button onClick={onAdicionar} disabled={recusaCriar !== undefined} {...(recusaCriar ? { disabledReason: recusaCriar } : {})}>
                Adicionar Documento
              </Button>
              <Button onClick={onNovaFonte} disabled={recusaFonte !== undefined} {...(recusaFonte ? { disabledReason: recusaFonte } : {})}>
                Nova Fonte
              </Button>
            </span>
          }
        />
      ) : (
        <ul className="pilha-solta cascata">{documentos.map(linha)}</ul>
      )}
      {naLixeira.length > 0 ? (
        <section className="mt-6 grid gap-2" aria-label="Documentos na lixeira">
          <ReguaDeSecao rotulo="Na lixeira" contagem={naLixeira.length} />
          <p className="app-meta">
            Não contam entre os Documentos da Coleção. Voltam pelo ⋯ de cada um, em “Restaurar da lixeira”, e também aparecem na{" "}
            <Link href="/configuracoes/lixeira?familia=Documento" className="underline underline-offset-2">
              Lixeira do Espaço
            </Link>
            .
          </p>
          <ul className="pilha-solta">{naLixeira.map(linha)}</ul>
        </section>
      ) : null}
    </>
  );
}

/* ---------------------------------------------------------------- fontes */

function AbaFontes({ colecao, recente }: { readonly colecao: Collection; readonly recente: string | null }) {
  const state = useData((data) => data);
  const fmt = useFormat();
  return (
    <div className="grid gap-2">
      {/* "Nova Fonte" é a ação sólida do cabeçalho nesta aba. */}
      <ReguaDeSecao rotulo="Fontes" contagem={colecao.sources.length} />
      <p className="app-meta">
        O Envio manual veio com a Coleção: não se remove, não pausa e não muda de configuração. Uma Fonte pausada ou com erro deixa os Documentos dela desatualizados.
      </p>
      {/* Quatro colunas que quebram linha: a tabela cabe em 1024 sem rolar de lado. */}
      <table className="tabela">
        <thead>
          <tr>
            <th className="app-coluna">Fonte</th>
            <th className="app-coluna">Tipo · estado</th>
            <th className="app-coluna">Política · configurada por</th>
            <th className="app-coluna">Último resultado</th>
          </tr>
        </thead>
        <tbody className="cascata">
          {colecao.sources.map((fonte) => {
            // Sem quem configurou, "não informado"; com um id que o estado não conhece, a frase única do id que não se
            // resolve (Frente D, portão).
            const configurador = fonte.configuredByMemberId
              ? (state.members.find((m) => m.id === fonte.configuredByMemberId)?.displayName ?? "Membro não encontrado")
              : undefined;
            const manual = fonte.kind === "envioManual";
            return (
              <tr key={fonte.id} data-recente={fonte.id === recente || undefined} title={manual ? "O Envio manual veio com a Coleção: não se remove, não pausa e não muda de configuração." : undefined}>
                <td className="py-2">
                  <span className="app-base block" style={{ color: "var(--texto)" }}>
                    {fonte.name}
                  </span>
                  {fonte.config ? <TextoTruncado className="app-meta max-w-64">{fonte.config}</TextoTruncado> : null}
                </td>
                <td className="py-2">
                  <span className="flex flex-wrap gap-1">
                    <Pilula>{SOURCE_KIND_LABEL[fonte.kind] ?? fonte.kind}</Pilula>
                    <Pilula tom={SOURCE_STATE_TOM[fonte.state]}>{SOURCE_STATE_LABEL[fonte.state]}</Pilula>
                  </span>
                </td>
                <td className="py-2">
                  {/* Segunda passada · G5: o vazio em palavras, sem travessão. */}
                  <span className="app-base block" style={{ color: "var(--texto)" }}>
                    {manual ? "a cada envio" : politicaDeAtualizacao(fonte.updatePolicy)}
                  </span>
                  <span className="app-meta block">{manual ? "a plataforma" : (configurador ?? "não informado")}</span>
                </td>
                <td className="app-meta py-2">
                  {fonte.lastUpdateResult ?? (manual ? "nenhum envio ainda" : "ainda não atualizou")}
                  {fonte.lastUpdateAt ? <span className="block">{fmt.relative(fonte.lastUpdateAt)}</span> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------- acesso */

function AbaAcesso({
  colecao,
  recente,
  report,
}: {
  readonly colecao: Collection;
  readonly recente: string | null;
  readonly report: (result: { ok: boolean; error?: string }, message: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const { memberId } = useSession();
  const concessoes = state.collectionGrants.filter((g) => g.collectionId === colecao.id);
  const proprietario = state.members.find((m) => m.id === colecao.ownerMemberId);
  const recusaRevogar = limparMotivoDoDominio(recusaNaColecao(state, memberId, colecao, "administrar"));

  return (
    <div className="grid gap-3">
      <Painel className="p-4">
        <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="app-meta">Proprietário</dt>
            <dd className="app-base min-w-0" style={{ color: "var(--texto)" }}>
              <TextoTruncado>{proprietario?.displayName ?? "Membro não encontrado"}</TextoTruncado>
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="app-meta">Privada</dt>
            <dd className="app-base" style={{ color: "var(--texto)" }}>
              {colecao.isPrivate ? "sim: só o Proprietário age nela" : "não"}
            </dd>
          </div>
        </dl>
        <p className="app-meta mt-2">Quem pode ver a Coleção pode ver os Documentos dela: o Documento não tem permissão própria.</p>
      </Painel>

      {/* "Dar acesso a um Agente" é a ação sólida do cabeçalho nesta aba (antes eram dois roxos). */}
      <ReguaDeSecao rotulo="Agentes com acesso" contagem={concessoes.length} />
      <p className="app-meta">Cada Agente daqui consulta os Documentos desta Coleção. Quando ele age em nome de alguém, só vê o que essa pessoa também vê.</p>

      {concessoes.length === 0 ? (
        <EmptyState compact title="Nenhum Agente tem acesso a esta Coleção." hint="Sem acesso, nenhum Agente consulta os Documentos daqui. Use Dar acesso a um Agente, no alto." />
      ) : (
        <table className="tabela">
          <thead>
            <tr>
              <th className="app-coluna">Agente</th>
              <th className="app-coluna">Ações</th>
              <th className="app-coluna">Concedido por</th>
              <th className="app-coluna">Em</th>
              <th className="app-coluna" data-vazia="true" aria-label="Ações" />
            </tr>
          </thead>
          <tbody className="cascata">
            {concessoes.map((grant) => {
              const agente = state.agents.find((a) => a.id === grant.agentId);
              const concedente = state.members.find((m) => m.id === grant.grantedBy);
              const href = `/ia/agentes/${grant.agentId}`;
              return (
                <tr key={grant.id} data-recente={grant.id === recente || undefined}>
                  <td>
                    <span className="flex items-center gap-2">
                      <Link href={href} onNavigate={() => marcarSeMuda(href)} className="app-base min-w-0 hover:underline" style={{ color: "var(--texto)" }}>
                        <TextoTruncado>{agente?.name ?? grant.agentId}</TextoTruncado>
                      </Link>
                      {agente ? <StateSeal state={agente.lifecycle} genero="masculino" /> : null}
                    </span>
                  </td>
                  <td>
                    <span className="flex flex-wrap gap-1">
                      {grant.actions.map((acao) => (
                        <Pilula key={acao} tom={acao === "ver" ? "info" : "neutro"}>
                          {GRANT_ACTION_LABEL[acao]}
                        </Pilula>
                      ))}
                    </span>
                  </td>
                  <td className="app-meta">{concedente?.displayName ?? grant.grantedBy}</td>
                  <td className="app-meta whitespace-nowrap">{fmt.relative(grant.grantedAt)}</td>
                  <td className="w-12 text-right">
                    <ActionMenu
                      label={`Ações da Concessão a ${agente?.name ?? grant.agentId}`}
                      items={[
                        {
                          label: "Revogar",
                          destructive: true,
                          onSelect: () => report(run((data, me) => revogarColecao(data, me, grant.id)), `Acesso de ${agente?.name ?? grant.agentId} revogado.`),
                          ...(recusaRevogar ? { disabledReason: recusaRevogar } : {}),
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
    </div>
  );
}

/* -------------------------------------------------------------- retenção */

function AbaRetencao({ colecao }: { readonly colecao: Collection }) {
  const { maxSuperseded, maxDays } = colecao.versionRetention;
  return (
    <Painel className="p-4">
      <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="app-meta">Versões superadas retidas por Documento</dt>
          <dd className="app-base app-numero" style={{ color: "var(--texto)" }}>
            {formatarNumero(maxSuperseded)}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="app-meta">Prazo desde “Superada em”</dt>
          <dd className="app-base app-numero" style={{ color: "var(--texto)" }}>
            {contagem(maxDays, "dia", "dias")}
          </dd>
        </div>
      </dl>
      <p className="app-meta mt-3">
        Quantas Versões antigas de cada Documento ficam guardadas, e por quanto tempo. A Versão corrente nunca é apagada. Mudar estes números ainda não
        está disponível.
      </p>
    </Painel>
  );
}
