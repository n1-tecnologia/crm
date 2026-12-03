"use client";

/**
 * O EDITOR DE AUTOMAÇÃO (19) — a ficha e o construtor numa tela só, no molde
 * do construtor de Flow: cabeçalho com estado, Versão e [Publicar vN]; as
 * faixas que dizem por que a tela é só leitura ou por que o motor deste
 * protótipo não a executa; e três abas. O Editor tem três colunas — Gatilho,
 * Condições, Ações — com o bloco selecionado na URL (`?bloco=&indice=`), e
 * abaixo a Validação ao vivo (com "ir" até o problema), a Política de erro e
 * os Atributos. Execuções e Versões são as outras duas abas.
 *
 * Só o rascunho é editável (INV-AUT-02): sem rascunho, a tela mostra a
 * vigente em leitura e oferece "criar rascunho a partir dela". Tudo que o
 * tipo admite aparece; o que o protótipo executa de verdade carrega a
 * Pilula (D5).
 */

import Link from "next/link";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Workflow } from "lucide-react";
import type { DataState } from "@n1/dominio/state";
import { useData, useRun, useSession } from "@/dados/store";
import {
  CONTROLES,
  eventosDoEscopo,
  adicionarAcao,
  adicionarCondicao,
  arquivarAutomacao,
  criarRascunhoDaAutomacao,
  definirGatilho,
  definirPoliticaDeErro,
  descartarRascunhoDaAutomacao,
  duplicarAutomacao,
  editarAcao,
  editarAutomacao,
  editarCondicao,
  enviarAutomacaoALixeira,
  moverAcao,
  pausarAutomacao,
  recusaDeAdministrarAutomacao,
  recusaDeConvidado,
  recusaDeRestaurarAutomacao,
  removerAcao,
  removerCondicao,
  restoreAutomation,
  retomarAutomacao,
  validarAutomacao,
  type BlocoDoEditor,
  type ControleDeAcao,
  type ProblemaDeAutomacao,
} from "@n1/dominio/operations";
import { rascunhoDaAutomacao, versaoVigenteDaAutomacao } from "@n1/dominio/derive-ia";
import type { Automation, AutomationAction, AutomationCondition, AutomationExecution, AutomationScopeType, AutomationTrigger, AutomationVersion, AutonomyLevel, Id, TriggerKind } from "@n1/dominio/types";
import { useAgir, type Report } from "@/features/shell/ficha";
import { useAvisosSemCodigo } from "../avisos";
import { ACTOR_KIND_LABEL, AUTONOMY_LABEL, EFFECT_CLASS_LABEL, EXECUTION_STATE_LABEL, EXECUTION_STEP_KIND_LABEL, OBJECT_TYPE_LABEL, TRIGGER_KIND_LABEL } from "@/features/shell/format";
import { marcarSeMuda, useNavegar } from "@/features/shell/navegacao";
import { marcarChegada, useRecente } from "@/features/shell/recente";
import { useFormat } from "@/features/shell/use-format";
import {
  Abas,
  AcoesDoCabecalho,
  ActionMenu,
  BotaoDeIcone,
  Button,
  CabecalhoDePainel,
  ConditionMarker,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  Field,
  Icone,
  PageHeader,
  Painel,
  Pilula,
  RecordPanel,
  RecordRow,
  Select,
  StateSeal,
  Toggle,
  type AcaoDoCabecalho,
  type ItemDeMenu,
  type TomPilula,
} from "@/features/shell/ui";
import { CampoQueGrava } from "../campos";
import { ListaDeProblemas, contarProblemas, type ItemDaValidacao } from "../lista-de-problemas";
import { motivoSemCodigo, semCodigoDeRegra } from "@/features/shell/sem-codigo";
import { useParametros } from "@/features/ferramentas/url";
import { ReservaFixaDoRobo } from "@/features/shell/ui";
import { inoperanteComFunis, useFunisDoEscopo } from "./funis-do-escopo";
import { CLASSE_DE_EFEITO_TOM, EXECUTA_LABEL, LEGADO_LABEL, NAO_EXECUTA_LABEL, RESULTADO_DO_PASSO_LABEL, VERSAO_LABEL, VERSAO_TOM } from "../rotulos";
import {
  SPEC_DA_CONDICAO,
  SPEC_DO_GATILHO,
  TIPO_DE_CONDICAO_LABEL,
  acaoDoValor,
  condicaoDoValor,
  executaAcao,
  executaCondicao,
  executaGatilho,
  faltamNoBloco,
  ferramentaDepreciada,
  gatilhoDoValor,
  nomeDaAcao,
  resumoDaAcao,
  resumoDaCondicao,
  resumoDoGatilho,
  specDaAcao,
  tipoDaAcao,
  valorDaAcao,
  valorDaCondicao,
  valorDoGatilho,
  type TipoDeAcao,
  type TipoDeCondicao,
  type ValorDoBloco,
} from "./automacao-spec";
import { BlocoForm } from "./bloco-form";
import { PublicarAutomacaoDialog } from "./publicar-automacao-dialog";

type Aba = "editor" | "execucoes" | "versoes";

const ABAS: ReadonlyArray<{ readonly chave: Aba; readonly rotulo: string }> = [
  { chave: "editor", rotulo: "Editor" },
  { chave: "execucoes", rotulo: "Execuções" },
  { chave: "versoes", rotulo: "Versões" },
];

const TIPOS_DE_GATILHO: readonly TriggerKind[] = ["evento", "agendamento", "manual", "condicaoTemporal"];
const TIPOS_DE_CONDICAO: readonly TipoDeCondicao[] = ["atributo", "valorDeCampo", "pertencimento", "temporal", "hibrida"];

const TOM_DA_EXECUCAO: Record<string, TomPilula> = {
  pendente: "neutro",
  executando: "info",
  aguardandoAprovacao: "aviso",
  concluida: "sucesso",
  falhou: "erro",
  cancelada: "neutro",
};

const TOM_DO_PASSO: Record<string, TomPilula> = {
  concluido: "sucesso",
  falhou: "erro",
  negada: "erro",
  pulado: "neutro",
  aguardando: "aviso",
  cancelado: "neutro",
  simulado: "info",
};

/** A rota do contêiner do escopo, quando ele tem página própria; o Espaço de Trabalho não tem. */
function rotaDoEscopo(scopeType: AutomationScopeType, scopeId: Id): string | undefined {
  switch (scopeType) {
    case "space":
      return `/estrutura/espacos/${scopeId}`;
    case "folder":
      return `/estrutura/pastas/${scopeId}`;
    case "list":
      return `/estrutura/listas/${scopeId}`;
    case "funnel":
      return `/crm/funis/${scopeId}`;
    case "inbox":
      return "/crm/caixa-de-entrada";
    case "queue":
      return `/crm/caixa-de-entrada/configuracoes/filas/${scopeId}`;
    case "grupo":
      return `/ferramentas/grupos/${scopeId}`;
    case "comunidade":
      return `/ferramentas/comunidades/${scopeId}`;
    case "flow":
      return `/ferramentas/flows/${scopeId}`;
    default:
      return undefined;
  }
}

const ESCOPOS_QUE_EXECUTAM: ReadonlySet<AutomationScopeType> = new Set(["list", "grupo", "comunidade", "flow", "workspace"]);

/** Algum Gatilho deste tipo dispara neste escopo? Por Evento, basta um Evento do escopo que os motores escutem. */
const tipoDeGatilhoExecuta = (scopeType: AutomationScopeType, kind: TriggerKind): boolean =>
  kind === "evento" ? eventosDoEscopo(scopeType).some((e) => executaGatilho(scopeType, { kind, eventType: e.id })) : executaGatilho(scopeType, { kind });

/**
 * Fechamento · Frente B (o que o G5 deixou ao dono): a confirmação de "Enviar à lixeira" dizia que "a eliminação
 * definitiva é da lixeira", e a lixeira nunca elimina uma Automação (o domínio só elimina Tarefas, `purgeExpiredTasks`;
 * a Lixeira diz "sem prazo"). Ela fica até alguém restaurar, e `restoreAutomation` a devolve pausada (a ativa e a
 * pausada), em rascunho (o rascunho) ou arquivada (a arquivada). Exportada para o teste.
 */
export function fraseDaLixeiraDaAutomacao(estado: Automation["lifecycle"]): string {
  const volta = estado === "rascunho" ? "volta em rascunho" : estado === "arquivado" ? "volta arquivada" : "volta pausada";
  return `As Execuções em curso são canceladas. Fica na lixeira até alguém restaurar, e ${volta}.`;
}

const PilulaExecuta = ({ executa }: { readonly executa: boolean }) => <Pilula tom={executa ? "sucesso" : "neutro"}>{executa ? EXECUTA_LABEL : NAO_EXECUTA_LABEL}</Pilula>;

const Faixa = ({ tom, children }: { readonly tom: "aviso" | "info"; readonly children: string }) => (
  <p className="app-base shrink-0 px-4 py-2" style={{ background: tom === "aviso" ? "var(--aviso-lavado)" : "var(--info-lavado)", color: tom === "aviso" ? "var(--aviso)" : "var(--info)", borderBottom: "1px solid var(--linha)" }}>
    {children}
  </p>
);

/** A migalha: "Automação" é a seção-mãe em Personalizar e leva a ela. */
function Trilha() {
  const href = "/ia/personalizar/automacao";
  return (
    <span>
      Personalizar ›{" "}
      <Link href={href} onNavigate={() => marcarSeMuda(href)} className="hover:underline">
        Automação
      </Link>
    </span>
  );
}

interface Selecao {
  readonly bloco: BlocoDoEditor | null;
  readonly indice: string | null;
}

export function EditorDeAutomacao({ automationId }: { readonly automationId: string }) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const { get, set } = useParametros();
  const run = useRun();
  const { avisos, report } = useAvisosSemCodigo();
  const agir = useAgir(report);
  const [navegar] = useNavegar();
  const recente = useRecente();
  // Os Funis do CRM novo (GET /funis): o escopo Funil e o nome dele já não saem do store (15-39, 15-21).
  const funis = useFunisDoEscopo();
  const [dialogo, setDialogo] = useState<"publicar" | "descartar" | "arquivar" | "lixeira" | null>(null);
  // O último bloco criado nesta tela, para a peça nova `surgir` com o realce.
  const [recem, setRecem] = useState<{ readonly bloco: "condicoes" | "acoes"; readonly indice: number } | null>(null);

  const automation = state.automations.find((a) => a.id === automationId);
  if (!automation) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader path={<Trilha />} icon={<Icone de={Workflow} tamanho="sm" />} title="Automação" />
        <CorpoDeTela>
          <EmptyState title="Automação não encontrada." hint="O endereço pode estar errado, ou você não tem permissão para vê-la." />
        </CorpoDeTela>
      </div>
    );
  }

  const rascunho = rascunhoDaAutomacao(automation);
  const vigente = versaoVigenteDaAutomacao(automation);
  const versao: AutomationVersion | undefined = rascunho ?? vigente ?? [...automation.versions].sort((a, b) => b.number - a.number)[0];
  if (!versao) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader path={<Trilha />} icon={<Icone de={Workflow} tamanho="sm" />} title={automation.name} />
        <CorpoDeTela>
          <EmptyState title="A Automação não tem Versão." />
        </CorpoDeTela>
      </div>
    );
  }

  const abaAtual = (get("aba") as Aba | null) ?? "editor";
  const aba: Aba = ABAS.some((a) => a.chave === abaAtual) ? abaAtual : "editor";
  const selecao: Selecao = { bloco: get("bloco") as BlocoDoEditor | null, indice: get("indice") };
  const selecionar = (bloco: BlocoDoEditor | null, indice?: number | "nova") => set({ bloco, indice: indice === undefined ? null : String(indice) });

  const foraDeUso = automation.lifecycle === "arquivado" || automation.lifecycle === "naLixeira";
  // WP6a (U-138): as recusas do domínio vão à tela (título, motivo do botão, item do ⋯) sem o código da regra.
  const recusaEditar = foraDeUso ? "Restaure a Automação antes de editar." : motivoSemCodigo(recusaDeAdministrarAutomacao(state, memberId, automation, "editar"));
  const recusaPausar = motivoSemCodigo(recusaDeAdministrarAutomacao(state, memberId, automation, "pausar"));
  const recusaArquivar = motivoSemCodigo(recusaDeAdministrarAutomacao(state, memberId, automation, "arquivar"));
  // Restaurar: `administrar` e o nome livre no escopo (RN-AUT-03) — a frase que `restoreAutomation` diria.
  const recusaRestaurar = motivoSemCodigo(recusaDeRestaurarAutomacao(state, memberId, automation));
  const recusaCriar = motivoSemCodigo(recusaDeConvidado(state, memberId, "cria Automação"));
  const editavel = rascunho !== undefined && recusaEditar === undefined;
  // WP6a (U-156): a faixa diz o que de fato só muda num rascunho; nome e descrição gravam direto, em Atributos.
  const motivoLeitura =
    recusaEditar ??
    (rascunho ? undefined : `Sem rascunho: o Gatilho, as Condições, as Ações e a Política de erro só mudam num rascunho a partir da v${versao.number}. O nome e a descrição gravam direto, em Atributos.`);
  const problemas = validarAutomacao(state, automation, versao);
  // Terceira passada · P3-9 (U-233): fora de uso (arquivada ou na lixeira), o "Publicar vN" do ⋯ da aba Versões ficava
  // ligado, e o `publishAutomation` do domínio não recusa (a regra que falta é do domínio e da api): a tela pede para
  // restaurar antes, como o "Restaure a Automação antes de editar." do resto da ficha.
  const recusaPublicar =
    motivoSemCodigo(recusaDeAdministrarAutomacao(state, memberId, automation, "publicar")) ??
    (foraDeUso
      ? "Restaure a Automação antes de publicar."
      : !rascunho
        ? "Não há rascunho para publicar."
        : problemas.length > 0
          ? `Corrija antes de publicar: ${contarProblemas(problemas.length)}.`
          : undefined);
  // WP6a (U-233): uma Versão cujas Ações não rodam hoje publica sem fazer nada acontecer — a Validação avisa antes.
  const nenhumaAcaoRoda = versao.actions.length > 0 && !versao.actions.some((a) => executaAcao(automation.scopeType, a));
  const motivoInoperante = inoperanteComFunis(state, automation, funis);
  // A faixa "não executa" só quando há o que dizer: um Gatilho que os motores não escutam, ou um escopo que nenhum motor alcança.
  const naoExecuta = versao.trigger ? !executaGatilho(automation.scopeType, versao.trigger) : !ESCOPOS_QUE_EXECUTAM.has(automation.scopeType);
  const hibrida = versao.conditions.some((c) => c.kind === "hibrida");
  const proprietario = state.members.find((m) => m.id === automation.ownerMemberId);
  const rotuloDoEscopo = OBJECT_TYPE_LABEL[automation.scopeType] ?? automation.scopeType;
  const nomeDoEscopo = nomeDoRegistro(state, automation.scopeType, automation.scopeId, funis.nomes);
  const hrefDoEscopo = rotaDoEscopo(automation.scopeType, automation.scopeId);
  const execucoes = [...state.automationExecutions.filter((e) => e.automationId === automation.id)].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

  /*
    WP6a (U-130) — UMA ação sólida por estado, no cabeçalho, e só a que dá para
    fazer agora: fora de uso, Restaurar; com rascunho, Publicar; sem rascunho,
    Criar rascunho (que antes morava no ⋯, entre Duplicar e Arquivar, enquanto
    dois "Publicar v1" desligados pediam para publicar o que já estava
    publicado). O ⋯ guarda o ciclo de vida, com as destrutivas no fim.
  */
  const primaria: AcaoDoCabecalho = foraDeUso
    ? {
        rotulo: "Restaurar",
        onClick: () => agir((data, me) => restoreAutomation(data, me, automation.id), "Automação restaurada. Volta pausada quando estava ativa."),
        ...(recusaRestaurar ? { desligadoPor: recusaRestaurar } : {}),
      }
    : rascunho
      ? { rotulo: `Publicar v${rascunho.number}`, onClick: () => setDialogo("publicar"), ...(recusaPublicar ? { desligadoPor: recusaPublicar } : {}) }
      : {
          rotulo: `Criar rascunho a partir da v${versao.number}`,
          onClick: () => agir((data, me) => criarRascunhoDaAutomacao(data, me, automation.id), `Rascunho criado a partir da v${versao.number}.`),
          ...(recusaEditar ? { desligadoPor: recusaEditar } : {}),
        };
  const itensDoMenu: ItemDeMenu[] = [
    ...(foraDeUso
      ? []
      : [
          automation.lifecycle === "pausado"
            ? { label: "Retomar", onSelect: () => agir((data, me) => retomarAutomacao(data, me, automation.id), "Automação retomada."), ...(recusaPausar ? { disabledReason: recusaPausar } : {}) }
            : {
                label: "Pausar",
                onSelect: () => agir((data, me) => pausarAutomacao(data, me, automation.id), "Automação pausada: o Gatilho deixa de disparar."),
                ...(recusaPausar ? { disabledReason: recusaPausar } : automation.lifecycle !== "ativo" ? { disabledReason: "Só uma Automação ativa é pausada." } : {}),
              },
        ]),
    {
      label: "Duplicar",
      onSelect: () => {
        // A cópia abre no ato: o Toast de sucesso é da ficha de chegada; só a recusa fica aqui.
        const r = run((data, me) => duplicarAutomacao(data, me, automation.id));
        if (!r.ok) {
          report(r, "");
          return;
        }
        const href = `/ia/automacoes/${r.value.id}`;
        marcarChegada(href, `Automação “${automation.name}” duplicada em rascunho.`);
        navegar(href);
      },
      ...(recusaCriar ? { disabledReason: recusaCriar } : {}),
    },
  ];
  // Arquivar é destrutiva aqui e no cartão de Personalizar: fim do ⋯, em vermelho, com confirmação destrutiva.
  const destrutivas: Omit<ItemDeMenu, "destructive">[] = [
    ...(rascunho
      ? [
          {
            label: "Descartar rascunho…",
            onSelect: () => setDialogo("descartar" as const),
            ...(recusaEditar ? { disabledReason: recusaEditar } : automation.versions.length === 1 ? { disabledReason: "É a única Versão: descartá-la deixaria a Automação vazia." } : {}),
          },
        ]
      : []),
    ...(foraDeUso ? [] : [{ label: "Arquivar…", onSelect: () => setDialogo("arquivar" as const), ...(recusaArquivar ? { disabledReason: recusaArquivar } : {}) }]),
    ...(automation.lifecycle === "naLixeira"
      ? []
      : [{ label: "Enviar à lixeira…", onSelect: () => setDialogo("lixeira" as const), ...(recusaArquivar ? { disabledReason: recusaArquivar } : {}) }]),
  ];
  // Um selo só por informação: a Automação em rascunho com a Versão em rascunho não diz "rascunho" duas vezes.
  const rotuloDaVersao = automation.lifecycle === versao.state ? `v${versao.number}` : `v${versao.number} · ${VERSAO_LABEL[versao.state]}`;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={<Trilha />}
        icon={<Icone de={Workflow} tamanho="sm" />}
        title={automation.name}
        seal={
          <>
            <StateSeal state={automation.lifecycle} genero="feminino" />
            <Pilula tom={VERSAO_TOM[versao.state]}>{rotuloDaVersao}</Pilula>
          </>
        }
        actions={<AcoesDoCabecalho primaria={primaria} menu={itensDoMenu} destrutivas={destrutivas} rotuloDoMenu="Ações da Automação" />}
        details={
          <>
            <span className="app-meta flex items-center gap-1.5">
              <Pilula tom="neutro">{rotuloDoEscopo}</Pilula>
              {hrefDoEscopo ? (
                <Link href={hrefDoEscopo} onNavigate={() => marcarSeMuda(hrefDoEscopo)} className="hover:underline" style={{ color: "var(--texto)" }}>
                  {nomeDoEscopo}
                </Link>
              ) : (
                <span style={{ color: "var(--texto)" }}>{nomeDoEscopo}</span>
              )}
            </span>
            <span className="app-meta">· Proprietário: {proprietario?.displayName ?? "Membro não encontrado"}</span>
            {hibrida ? <span className="app-meta">· uma Condição pergunta a um Agente</span> : null}
            {vigente ? <span className="app-meta">· publicada a v{vigente.number}</span> : <span className="app-meta">· nunca publicada</span>}
            {motivoInoperante ? <ConditionMarker tone="warning">Com problema: {semCodigoDeRegra(motivoInoperante)}</ConditionMarker> : null}
          </>
        }
      />

      {motivoLeitura ? <Faixa tom="aviso">{motivoLeitura}</Faixa> : null}
      {naoExecuta ? (
        <Faixa tom="info">
          Esta Automação pode ser publicada, mas ainda não roda sozinha: hoje só rodam as de Lista (Tarefa criada, mudou de Status, vencimento) e as de Grupo, Comunidade e Flow.
        </Faixa>
      ) : null}

      <Abas rotulo="Seções da Automação" abas={ABAS.map((a) => ({ chave: a.chave, rotulo: a.rotulo, ...(a.chave === "execucoes" && execucoes.length > 0 ? { contador: execucoes.length } : {}) }))} ativa={aba} aoTrocar={(chave) => set({ aba: chave === "editor" ? null : chave })} />

      <div className="px-4 pt-2">{avisos}</div>

      <CorpoDeTela>
        <div key={aba} className="aparecer">
          {aba === "editor" ? (
            <div className="grid gap-3">
              {/* WP6a (U-161): sem `items-start`, os três cartões da linha esticam até a mesma altura. */}
              <div className="grid gap-3 xl:grid-cols-3">
                <PainelDoGatilho automation={automation} versao={versao} editavel={editavel} motivoLeitura={motivoLeitura} aberto={selecao.bloco === "gatilho"} onAbrir={() => selecionar("gatilho")} onFechar={() => selecionar(null)} report={report} />
                <PainelDeCondicoes
                  automation={automation}
                  versao={versao}
                  editavel={editavel}
                  motivoLeitura={motivoLeitura}
                  selecao={selecao}
                  selecionar={selecionar}
                  report={report}
                  recente={recente === automation.id && recem?.bloco === "condicoes" ? recem.indice : null}
                  aoCriar={(indice) => setRecem({ bloco: "condicoes", indice })}
                />
                <PainelDeAcoes
                  automation={automation}
                  versao={versao}
                  editavel={editavel}
                  motivoLeitura={motivoLeitura}
                  selecao={selecao}
                  selecionar={selecionar}
                  report={report}
                  recente={recente === automation.id && recem?.bloco === "acoes" ? recem.indice : null}
                  aoCriar={(indice) => setRecem({ bloco: "acoes", indice })}
                />
              </div>
              <div className="grid gap-3 xl:grid-cols-3">
                <PainelDeValidacao problemas={problemas} versao={versao} rascunho={rascunho} editavel={editavel} foraDeUso={foraDeUso} selecionar={selecionar} nenhumaAcaoRoda={nenhumaAcaoRoda} />
                <PainelDePolitica automation={automation} versao={versao} editavel={editavel} motivoLeitura={motivoLeitura} report={report} />
                <PainelDeAtributos automation={automation} recusaEditar={recusaEditar} rotuloDoEscopo={rotuloDoEscopo} nomeDoEscopo={nomeDoEscopo} hrefDoEscopo={hrefDoEscopo} report={report} />
              </div>
              {/*
                U-161 (segunda passada): a reserva do robô no fim da grade. O robô sai da frente de um controle, não de
                texto (a regra do WP2), e cobria a data de criação no pé dos Atributos, o último cartão da grade. A
                reserva fixa só vale quando a tela cabe sem rolar; quando rola, a do robô basta (as duas não se somam).
              */}
              <ReservaFixaDoRobo />
            </div>
          ) : aba === "execucoes" ? (
            <AbaExecucoes execucoes={execucoes} />
          ) : (
            <AbaVersoes automation={automation} rascunho={rascunho} vigente={vigente} recusaEditar={recusaEditar} recusaPublicar={recusaPublicar} onPublicar={() => setDialogo("publicar")} onDescartar={() => setDialogo("descartar")} report={report} />
          )}
        </div>
      </CorpoDeTela>

      {dialogo === "publicar" && rascunho ? (
        <PublicarAutomacaoDialog automation={automation} rascunho={rascunho} vigente={vigente} problemas={problemas} nenhumaAcaoRoda={nenhumaAcaoRoda} onClose={() => setDialogo(null)} report={report} />
      ) : null}
      <ConfirmDialog
        open={dialogo === "descartar"}
        title={`Descartar o rascunho v${rascunho?.number ?? ""}?`}
        description="O que foi editado desde a última publicação se perde. Para editar de novo, crie um rascunho a partir da Versão vigente."
        confirmLabel="Descartar"
        destructive
        onConfirm={() => {
          setDialogo(null);
          selecionar(null);
          agir((data, me) => descartarRascunhoDaAutomacao(data, me, automation.id), "Rascunho descartado.");
        }}
        onCancel={() => setDialogo(null)}
      />
      <ConfirmDialog
        open={dialogo === "arquivar"}
        title={`Arquivar “${automation.name}”?`}
        description="O Gatilho deixa de disparar e as Execuções em curso são canceladas. Restaurar devolve a Automação pausada, nunca ativa."
        confirmLabel="Arquivar"
        destructive
        onConfirm={() => {
          setDialogo(null);
          agir((data, me) => arquivarAutomacao(data, me, automation.id), "Automação arquivada.");
        }}
        onCancel={() => setDialogo(null)}
      />
      <ConfirmDialog
        open={dialogo === "lixeira"}
        title={`Enviar “${automation.name}” à lixeira?`}
        description={fraseDaLixeiraDaAutomacao(automation.lifecycle)}
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={() => {
          setDialogo(null);
          agir((data, me) => enviarAutomacaoALixeira(data, me, automation.id), "Automação enviada à lixeira.");
        }}
        onCancel={() => setDialogo(null)}
      />
    </div>
  );
}

/** O nome do registro que é o escopo; o Espaço de Trabalho é o próprio e o Funil vem da lista da api (`nomesDosFunis`). */
function nomeDoRegistro(state: DataState, scopeType: AutomationScopeType, scopeId: Id, nomesDosFunis: ReadonlyMap<Id, string>): string {
  switch (scopeType) {
    case "workspace":
      return state.workspace.name;
    case "space":
      return state.spaces.find((s) => s.id === scopeId)?.name ?? scopeId;
    case "folder":
      return state.folders.find((f) => f.id === scopeId)?.name ?? scopeId;
    case "list":
      return state.lists.find((l) => l.id === scopeId)?.name ?? scopeId;
    case "funnel":
      return nomesDosFunis.get(scopeId) ?? scopeId;
    case "inbox":
      return "Caixa de Entrada";
    case "queue":
      return state.queues.find((q) => q.id === scopeId)?.name ?? scopeId;
    case "grupo":
      return state.grupos.find((g) => g.id === scopeId)?.nome ?? scopeId;
    case "comunidade":
      return state.comunidades.find((c) => c.id === scopeId)?.nome ?? scopeId;
    case "flow":
      return state.flows.find((f) => f.id === scopeId)?.nome ?? scopeId;
  }
}

// ── Gatilho ────────────────────────────────────────────────────────────────

function PainelDoGatilho({
  automation,
  versao,
  editavel,
  motivoLeitura,
  aberto,
  onAbrir,
  onFechar,
  report,
}: {
  readonly automation: Automation;
  readonly versao: AutomationVersion;
  readonly editavel: boolean;
  readonly motivoLeitura: string | undefined;
  readonly aberto: boolean;
  readonly onAbrir: () => void;
  readonly onFechar: () => void;
  readonly report: Report;
}) {
  const trigger = versao.trigger;
  const executa = executaGatilho(automation.scopeType, trigger);
  return (
    <Painel className="min-w-0">
      {/* Terceira passada · P3-1 (r2-ia-1-01): a ação do cabeçalho reserva a altura do botão pequeno dos vizinhos
          (Condições e Ações têm o "Adicionar"), com ou sem Gatilho: os três cabeçalhos da fileira medem o mesmo, e os
          títulos e as divisórias alinham. O token cresce junto com o `.btn-sm` nos degraus de tela. */}
      <CabecalhoDePainel
        titulo="Gatilho"
        acao={<span className="inline-flex min-h-[var(--controle-h-sm)] items-center">{trigger ? <PilulaExecuta executa={executa} /> : null}</span>}
      />
      <div className="grid gap-3 p-3">
        {editavel && (aberto || !trigger) ? (
          <FormularioDoGatilho key={`${trigger?.kind ?? ""}-${String(aberto)}`} automation={automation} trigger={trigger} onFechar={onFechar} report={report} />
        ) : trigger ? (
          <div className="item-solto" data-bloco="true" data-estatico="true">
            <div className="flex flex-wrap items-center gap-2">
              <Pilula tom="acento">{TRIGGER_KIND_LABEL[trigger.kind] ?? trigger.kind}</Pilula>
              <span className="app-base min-w-0 flex-1" style={{ color: "var(--texto)" }}>
                {resumoDoGatilho(trigger)}
              </span>
            </div>
            <p className="app-meta mt-1">{SPEC_DO_GATILHO[trigger.kind].descricao}</p>
            <div className="mt-2">
              <Button size="sm" variant="ghost" onClick={onAbrir} disabled={!editavel} {...(motivoLeitura ? { disabledReason: motivoLeitura } : {})}>
                Editar
              </Button>
            </div>
          </div>
        ) : (
          <EmptyState compact title="Escolha um Gatilho para começar." hint={motivoLeitura ?? "Cada Versão tem um Gatilho: o que faz a Automação rodar."} />
        )}
      </div>
    </Painel>
  );
}

function FormularioDoGatilho({ automation, trigger, onFechar, report }: { readonly automation: Automation; readonly trigger: AutomationTrigger | undefined; readonly onFechar: () => void; readonly report: Report }) {
  const run = useRun();
  const [tipo, setTipo] = useState<TriggerKind | "">(trigger?.kind ?? "");
  const [valor, setValor] = useState<ValorDoBloco>(() => valorDoGatilho(trigger));
  const [erro, setErro] = useState<string | null>(null);
  const spec = tipo ? SPEC_DO_GATILHO[tipo] : undefined;
  const faltam = spec ? faltamNoBloco(spec, valor) : [];
  const motivo = !tipo ? "Escolha o tipo do Gatilho." : faltam.length > 0 ? `Preencha: ${faltam.join(", ")}.` : undefined;
  const gravar = () => {
    if (!tipo) return;
    const r = run((data, me) => definirGatilho(data, me, automation.id, gatilhoDoValor(tipo, valor)));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    report(r, "Gatilho gravado.");
    onFechar();
  };
  return (
    <div className="grid gap-3">
      {!trigger ? <p className="app-base" style={{ color: "var(--texto)" }}>Escolha um Gatilho para começar.</p> : null}
      <Field label="Tipo" required hint="Trocar o tipo limpa o que foi preenchido.">
        {(id) => (
          <Select
            id={id}
            value={tipo}
            onChange={(v) => {
              setTipo(v as TriggerKind | "");
              // Trocar o tipo limpa: o Evento não vale para um agendamento.
              setValor({});
            }}
            placeholder="Escolher o tipo"
            options={TIPOS_DE_GATILHO.map((t) => ({ value: t, label: TRIGGER_KIND_LABEL[t] ?? t, detail: tipoDeGatilhoExecuta(automation.scopeType, t) ? EXECUTA_LABEL : NAO_EXECUTA_LABEL }))}
          />
        )}
      </Field>
      {spec && tipo ? <BlocoForm spec={spec} valor={valor} onChange={setValor} scopeType={automation.scopeType} scopeId={automation.scopeId} /> : null}
      {erro ? (
        <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
          {erro}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {trigger ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const r = run((data, me) => definirGatilho(data, me, automation.id, null));
              report(r, "Gatilho removido.");
              if (r.ok) onFechar();
            }}
          >
            Remover Gatilho
          </Button>
        ) : null}
        {trigger ? (
          <Button size="sm" variant="ghost" onClick={onFechar}>
            Cancelar
          </Button>
        ) : null}
        <Button size="sm" variant="primary" onClick={gravar} disabled={motivo !== undefined} {...(motivo ? { disabledReason: motivo } : {})}>
          Gravar
        </Button>
      </div>
    </div>
  );
}

// ── Condições ──────────────────────────────────────────────────────────────

function PainelDeCondicoes({
  automation,
  versao,
  editavel,
  motivoLeitura,
  selecao,
  selecionar,
  report,
  recente,
  aoCriar,
}: {
  readonly automation: Automation;
  readonly versao: AutomationVersion;
  readonly editavel: boolean;
  readonly motivoLeitura: string | undefined;
  readonly selecao: Selecao;
  readonly selecionar: (bloco: BlocoDoEditor | null, indice?: number | "nova") => void;
  readonly report: Report;
  readonly recente: number | null;
  readonly aoCriar: (indice: number) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const aberto = editavel && selecao.bloco === "condicoes";
  const indiceAberto = aberto ? (selecao.indice === "nova" ? "nova" : Number(selecao.indice)) : null;
  const emEdicao = typeof indiceAberto === "number" ? versao.conditions[indiceAberto] : undefined;
  return (
    <Painel className="min-w-0">
      <CabecalhoDePainel
        titulo="Condições"
        contagem={versao.conditions.length}
        acao={
          <Button size="sm" variant="ghost" icon={<Icone de={Plus} tamanho="xs" />} onClick={() => selecionar("condicoes", "nova")} disabled={!editavel} {...(motivoLeitura ? { disabledReason: motivoLeitura } : {})}>
            Adicionar Condição
          </Button>
        }
      />
      {/* As listas levam `min-w-0`: item de grade com filhos `truncate` — sem ele o min-content da lista é o texto inteiro e a coluna estoura a tela. */}
      <div className="grid gap-3 p-3">
        {versao.conditions.length === 0 ? (
          <EmptyState compact title="Sem Condições: sempre." hint="As Ações rodam a cada disparo do Gatilho." />
        ) : (
          <ul className="pilha-solta cascata min-w-0">
            {versao.conditions.map((c, i) => {
              const nova = recente === i;
              return (
                <li key={i} className={nova ? "item-solto surgir" : "item-solto"} data-bloco="true" data-estatico="true" data-destacado={indiceAberto === i ? "true" : undefined} data-recente={nova || undefined}>
                  <div className="flex items-center gap-2">
                    <span className="app-meta app-numero w-4 shrink-0">{i + 1}</span>
                    <span className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }} title={resumoDaCondicao(state, c)}>
                      {resumoDaCondicao(state, c)}
                    </span>
                    {editavel ? (
                      <ActionMenu
                        items={[
                          { label: "Editar", onSelect: () => selecionar("condicoes", i) },
                          {
                            label: "Remover",
                            destructive: true,
                            onSelect: () => {
                              if (indiceAberto === i) selecionar(null);
                              report(run((data, me) => removerCondicao(data, me, automation.id, i)), "Condição removida.");
                            },
                          },
                        ]}
                      />
                    ) : null}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 pl-6">
                    <Pilula tom="acento">{TIPO_DE_CONDICAO_LABEL[c.kind]}</Pilula>
                    <PilulaExecuta executa={executaCondicao(automation.scopeType, c)} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {aberto && indiceAberto !== null && (indiceAberto === "nova" || emEdicao) ? (
          <FormularioDeCondicao
            key={String(indiceAberto)}
            automation={automation}
            indice={indiceAberto}
            condicao={emEdicao}
            onFechar={() => selecionar(null)}
            onCriada={aoCriar}
            report={report}
          />
        ) : null}
      </div>
    </Painel>
  );
}

function FormularioDeCondicao({
  automation,
  indice,
  condicao,
  onFechar,
  onCriada,
  report,
}: {
  readonly automation: Automation;
  readonly indice: number | "nova";
  readonly condicao: AutomationCondition | undefined;
  readonly onFechar: () => void;
  readonly onCriada: (indice: number) => void;
  readonly report: Report;
}) {
  const run = useRun();
  const [kind, setKind] = useState<TipoDeCondicao>(condicao?.kind ?? "atributo");
  const [valor, setValor] = useState<ValorDoBloco>(() => (condicao ? valorDaCondicao(condicao) : {}));
  const [erro, setErro] = useState<string | null>(null);
  const spec = SPEC_DA_CONDICAO[kind];
  const faltam = faltamNoBloco(spec, valor);
  const motivo = faltam.length > 0 ? `Preencha: ${faltam.join(", ")}.` : undefined;
  const gravar = () => {
    const nova = condicaoDoValor(kind, valor);
    const r = run((data, me) => (indice === "nova" ? adicionarCondicao(data, me, automation.id, nova) : editarCondicao(data, me, automation.id, indice, nova)));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    report(r, indice === "nova" ? "Condição adicionada." : "Condição alterada.");
    if (indice === "nova") onCriada(r.value.conditions.length - 1);
    onFechar();
  };
  return (
    <div className="painel-solido grid gap-3 p-3">
      <span className="app-md" style={{ color: "var(--texto)" }}>
        {indice === "nova" ? "Nova Condição" : `${indice + 1}ª Condição`}
      </span>
      <Field label="Tipo" required>
        {(id) => (
          <Select
            id={id}
            value={kind}
            onChange={(v) => {
              setKind(v as TipoDeCondicao);
              setValor({});
            }}
            options={TIPOS_DE_CONDICAO.map((k) => ({ value: k, label: TIPO_DE_CONDICAO_LABEL[k], detail: executaCondicao(automation.scopeType, { kind: k }) ? EXECUTA_LABEL : NAO_EXECUTA_LABEL }))}
          />
        )}
      </Field>
      <BlocoForm spec={spec} valor={valor} onChange={setValor} scopeType={automation.scopeType} scopeId={automation.scopeId} />
      {erro ? (
        <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
          {erro}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onFechar}>
          Cancelar
        </Button>
        <Button size="sm" variant="primary" onClick={gravar} disabled={motivo !== undefined} {...(motivo ? { disabledReason: motivo } : {})}>
          Gravar
        </Button>
      </div>
    </div>
  );
}

// ── Ações ──────────────────────────────────────────────────────────────────

function PainelDeAcoes({
  automation,
  versao,
  editavel,
  motivoLeitura,
  selecao,
  selecionar,
  report,
  recente,
  aoCriar,
}: {
  readonly automation: Automation;
  readonly versao: AutomationVersion;
  readonly editavel: boolean;
  readonly motivoLeitura: string | undefined;
  readonly selecao: Selecao;
  readonly selecionar: (bloco: BlocoDoEditor | null, indice?: number | "nova") => void;
  readonly report: Report;
  readonly recente: number | null;
  readonly aoCriar: (indice: number) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const acoes = [...versao.actions].sort((a, b) => a.order - b.order);
  const aberto = editavel && selecao.bloco === "acoes";
  const orderAberta = aberto ? (selecao.indice === "nova" ? "nova" : Number(selecao.indice)) : null;
  const emEdicao = typeof orderAberta === "number" ? acoes.find((a) => a.order === orderAberta) : undefined;
  return (
    <Painel className="min-w-0">
      <CabecalhoDePainel
        titulo="Ações"
        contagem={acoes.length}
        acao={
          <Button size="sm" variant="ghost" icon={<Icone de={Plus} tamanho="xs" />} onClick={() => selecionar("acoes", "nova")} disabled={!editavel} {...(motivoLeitura ? { disabledReason: motivoLeitura } : {})}>
            Adicionar Ação
          </Button>
        }
      />
      <div className="grid gap-3 p-3">
        {acoes.length === 0 ? (
          <EmptyState compact title="Sem Ações." hint="Publicar exige ao menos uma Ação." />
        ) : (
          <ol className="pilha-solta cascata min-w-0">
            {acoes.map((a, i) => {
              const nova = recente === a.order;
              const tool = a.kind === "escrita" ? state.tools.find((t) => t.id === a.toolId) : undefined;
              return (
                <li key={a.order} className={nova ? "item-solto surgir" : "item-solto"} data-bloco="true" data-estatico="true" data-destacado={orderAberta === a.order ? "true" : undefined} data-recente={nova || undefined}>
                  <div className="flex items-center gap-2">
                    <span className="app-meta app-numero w-4 shrink-0">{i + 1}</span>
                    <span className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }} title={nomeDaAcao(state, a)}>
                      {nomeDaAcao(state, a)}
                    </span>
                    {editavel ? (
                      <span className="flex shrink-0 items-center">
                        {/* `moverAcao` renumera 0..n-1 antes de procurar: a posição na lista ordenada é a `order` que ele lê (seeds vêm 1..n).
                            WP6a (U-130): com uma Ação só, as setas não têm para onde ir e saem. */}
                        {acoes.length > 1 ? (
                          <>
                            {/* Os nomes dizem DE QUAL Ação são (U-185): eram vários "Subir" e "Descer" iguais pela lista de botões. */}
                            <BotaoDeIcone
                              rotulo={`Subir a Ação ${i + 1}`}
                              icone={ArrowUp}
                              onClick={() => report(run((data, me) => moverAcao(data, me, automation.id, i, "subir")), "Ação movida.")}
                              {...(i === 0 ? { desligadoPor: "Já é a primeira." } : {})}
                            />
                            <BotaoDeIcone
                              rotulo={`Descer a Ação ${i + 1}`}
                              icone={ArrowDown}
                              onClick={() => report(run((data, me) => moverAcao(data, me, automation.id, i, "descer")), "Ação movida.")}
                              {...(i === acoes.length - 1 ? { desligadoPor: "Já é a última." } : {})}
                            />
                          </>
                        ) : null}
                        <ActionMenu
                          items={[
                            { label: "Editar", onSelect: () => selecionar("acoes", a.order) },
                            {
                              label: "Remover",
                              destructive: true,
                              onSelect: () => {
                                if (orderAberta === a.order) selecionar(null);
                                report(run((data, me) => removerAcao(data, me, automation.id, a.order)), "Ação removida.");
                              },
                            },
                          ]}
                        />
                      </span>
                    ) : null}
                  </div>
                  <p className="app-meta mt-0.5 truncate pl-6" title={resumoDaAcao(state, a)}>
                    {resumoDaAcao(state, a)}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 pl-6">
                    {/* WP6a (U-130): "escrita" ao lado de "escrita reversível" dizia o mesmo duas vezes; a classe de efeito basta. */}
                    {a.kind === "controle" ? <Pilula tom="acento">controle</Pilula> : null}
                    {tool ? <Pilula tom={CLASSE_DE_EFEITO_TOM[tool.effectClass]}>{EFFECT_CLASS_LABEL[tool.effectClass] ?? tool.effectClass}</Pilula> : null}
                    {a.kind === "escrita" && !tool ? <ConditionMarker tone="danger">fora do Catálogo</ConditionMarker> : null}
                    {a.kind === "escrita" && ferramentaDepreciada(a.toolId) ? <Pilula tom="aviso">{LEGADO_LABEL}</Pilula> : null}
                    <PilulaExecuta executa={executaAcao(automation.scopeType, a)} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {aberto && orderAberta !== null && (orderAberta === "nova" || emEdicao) ? (
          <FormularioDeAcao key={String(orderAberta)} automation={automation} order={orderAberta} posicao={emEdicao ? acoes.indexOf(emEdicao) + 1 : acoes.length + 1} acao={emEdicao} onFechar={() => selecionar(null)} onCriada={aoCriar} report={report} />
        ) : null}
      </div>
    </Painel>
  );
}

function FormularioDeAcao({
  automation,
  order,
  posicao,
  acao,
  onFechar,
  onCriada,
  report,
}: {
  readonly automation: Automation;
  readonly order: number | "nova";
  /** A posição na lista ordenada (1..n) — `order` dos seeds pode vir 1..n, e o título não é a `order`. */
  readonly posicao: number;
  readonly acao: AutomationAction | undefined;
  readonly onFechar: () => void;
  readonly onCriada: (order: number) => void;
  readonly report: Report;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const tipoInicial = acao ? tipoDaAcao(acao) : undefined;
  const [origem, setOrigem] = useState<"ferramenta" | "controle">(tipoInicial?.kind === "controle" ? "controle" : "ferramenta");
  const [toolId, setToolId] = useState(tipoInicial?.kind === "escrita" ? tipoInicial.toolId : "");
  const [controlKind, setControlKind] = useState<ControleDeAcao | "">(tipoInicial?.kind === "controle" ? tipoInicial.controlKind : "");
  const [valor, setValor] = useState<ValorDoBloco>(() => (acao ? valorDaAcao(state, acao) : {}));
  const [erro, setErro] = useState<string | null>(null);

  const tipo: TipoDeAcao | undefined = origem === "ferramenta" ? (toolId ? { kind: "escrita", toolId } : undefined) : controlKind ? { kind: "controle", controlKind } : undefined;
  const spec = tipo ? specDaAcao(state, tipo) : undefined;
  const faltam = spec ? faltamNoBloco(spec, valor) : [];
  const motivo = !tipo ? (origem === "ferramenta" ? "Escolha a Ferramenta." : "Escolha o controle.") : faltam.length > 0 ? `Preencha: ${faltam.join(", ")}.` : undefined;

  // Plataforma antes, Integração depois: o Select não agrupa, então a ordem e o detalhe fazem o papel do grupo.
  // As Ferramentas legadas (com equivalente executável) não entram numa Ação nova; a Ação que já as usa continua a vê-la, marcada (D5).
  const ferramentas = [...state.tools]
    .filter((t) => t.effectClass !== "leitura" && (!ferramentaDepreciada(t.id) || t.id === acao?.toolId))
    .sort((a, b) => (a.origin === b.origin ? a.name.localeCompare(b.name, "pt-BR") : a.origin === "plataforma" ? -1 : 1))
    .map((t) => {
      const integracao = t.origin === "integracao" ? state.integrations.find((i) => i.id === t.integrationId) : undefined;
      const executa = executaAcao(automation.scopeType, { kind: "escrita", toolId: t.id });
      return {
        value: t.id,
        label: t.name,
        detail: `${ferramentaDepreciada(t.id) ? `${LEGADO_LABEL} · ` : ""}${integracao ? `Integração ${integracao.name} · ` : "plataforma · "}${EFFECT_CLASS_LABEL[t.effectClass] ?? t.effectClass} · ${executa ? EXECUTA_LABEL : NAO_EXECUTA_LABEL}`,
      };
    });

  const gravar = () => {
    if (!tipo) return;
    const nova = acaoDoValor(state, tipo, valor);
    const r = run((data, me) => (order === "nova" ? adicionarAcao(data, me, automation.id, nova) : editarAcao(data, me, automation.id, order, nova)));
    if (!r.ok) {
      setErro(semCodigoDeRegra(r.error));
      return;
    }
    report(r, order === "nova" ? "Ação adicionada." : "Ação alterada.");
    if (order === "nova") onCriada(Math.max(0, ...r.value.actions.map((a) => a.order)));
    onFechar();
  };

  return (
    <div className="painel-solido grid gap-3 p-3">
      <span className="app-md" style={{ color: "var(--texto)" }}>
        {order === "nova" ? "Nova Ação" : `${posicao}ª Ação`}
      </span>
      <div className="grid gap-3">
        <Field label="Tipo" required hint="Uma Ferramenta faz algo num registro; um controle organiza o caminho: chama um Agente, pede aprovação, espera, avisa ou encerra.">
          {(id) => (
            <Select
              id={id}
              value={origem}
              onChange={(v) => {
                setOrigem(v as "ferramenta" | "controle");
                setValor({});
              }}
              options={[
                { value: "ferramenta", label: "Ferramenta" },
                { value: "controle", label: "Controle" },
              ]}
            />
          )}
        </Field>
        {origem === "ferramenta" ? (
          <Field label="Ferramenta" required>
            {(id) => (
              <Select
                id={id}
                value={toolId}
                onChange={(v) => {
                  setToolId(v);
                  setValor({});
                }}
                placeholder="Escolher a Ferramenta"
                searchable
                options={ferramentas}
              />
            )}
          </Field>
        ) : (
          <Field label="Controle" required>
            {(id) => (
              <Select
                id={id}
                value={controlKind}
                onChange={(v) => {
                  setControlKind(v as ControleDeAcao | "");
                  setValor({});
                }}
                placeholder="Escolher o controle"
                options={CONTROLES.map((c) => ({ value: c.id, label: c.rotulo, detail: executaAcao(automation.scopeType, { kind: "controle", controlKind: c.id }) ? EXECUTA_LABEL : NAO_EXECUTA_LABEL }))}
              />
            )}
          </Field>
        )}
      </div>
      {spec && tipo ? <BlocoForm key={origem === "ferramenta" ? toolId : controlKind} spec={spec} valor={valor} onChange={setValor} scopeType={automation.scopeType} scopeId={automation.scopeId} /> : null}
      {erro ? (
        <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
          {erro}
        </p>
      ) : null}
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onFechar}>
          Cancelar
        </Button>
        <Button size="sm" variant="primary" onClick={gravar} disabled={motivo !== undefined} {...(motivo ? { disabledReason: motivo } : {})}>
          Gravar
        </Button>
      </div>
    </div>
  );
}

// ── Validação, Política, Atributos ─────────────────────────────────────────

/** O nome do bloco de um problema, para o "Corrigir: …" do leitor de tela. */
const NOME_DO_BLOCO: Record<BlocoDoEditor, string> = { gatilho: "Gatilho", condicoes: "Condições", acoes: "Ações", politica: "Política de erro" };

/**
 * WP6a (U-130, U-233): a Validação não publica — Publicar mora só no cabeçalho.
 * Cada problema leva a "Corrigir" no bloco (só num rascunho, onde dá para
 * editar), e o aviso de que nenhuma Ação roda hoje aparece ANTES de publicar.
 *
 * Terceira passada · P3-9 (U-233): a manchete diz o que vale no estado. Fora de uso, "Nenhum problema na vN.", no
 * tom neutro (a Automação na lixeira dizia "o rascunho pode ser publicado" ao lado do "Restaurar"); com rascunho e
 * nenhuma Ação que rode, "Nenhum problema impede a publicação.", sem prometer que a publicação faz algo (o aviso vem
 * logo embaixo). O "Corrigir" só aparece onde se edita de fato (`editavel`: o rascunho, sem recusa de editar).
 */
function PainelDeValidacao({
  problemas,
  versao,
  rascunho,
  editavel,
  foraDeUso,
  selecionar,
  nenhumaAcaoRoda,
}: {
  readonly problemas: readonly ProblemaDeAutomacao[];
  readonly versao: AutomationVersion;
  readonly rascunho: AutomationVersion | undefined;
  readonly editavel: boolean;
  readonly foraDeUso: boolean;
  readonly selecionar: (bloco: BlocoDoEditor | null, indice?: number | "nova") => void;
  readonly nenhumaAcaoRoda: boolean;
}) {
  const irAte = (p: ProblemaDeAutomacao) => {
    if (p.bloco === "gatilho") selecionar("gatilho");
    else if (p.bloco === "condicoes") selecionar("condicoes", p.indice ?? "nova");
    else if (p.bloco === "acoes") selecionar("acoes", p.indice ?? "nova");
  };
  const itens: ItemDaValidacao[] = [
    ...problemas.map((p) => ({
      mensagem: p.mensagem,
      tipo: "problema" as const,
      onde: NOME_DO_BLOCO[p.bloco],
      ...(p.bloco !== "politica" && editavel ? { corrigir: () => irAte(p) } : {}),
    })),
    ...(nenhumaAcaoRoda
      ? [{ mensagem: "Nenhuma Ação desta Versão roda hoje: publicada, a Automação não faz nada acontecer.", tipo: "aviso" as const }]
      : []),
  ];
  const semProblema =
    foraDeUso || !rascunho
      ? `Nenhum problema na v${versao.number}.`
      : nenhumaAcaoRoda
        ? "Nenhum problema impede a publicação."
        : "Nenhum problema: o rascunho pode ser publicado.";
  return (
    <RecordPanel title="Validação" {...(problemas.length > 0 ? { count: problemas.length } : {})}>
      <ListaDeProblemas itens={itens} semProblema={semProblema} neutra={foraDeUso} />
    </RecordPanel>
  );
}

const NOVAS_TENTATIVAS = ["0", "1", "2", "3"] as const;
const NIVEIS: readonly AutonomyLevel[] = ["assistido", "supervisionado", "autonomo"];

function PainelDePolitica({ automation, versao, editavel, motivoLeitura, report }: { readonly automation: Automation; readonly versao: AutomationVersion; readonly editavel: boolean; readonly motivoLeitura: string | undefined; readonly report: Report }) {
  const run = useRun();
  const gravar = (patch: { readonly onActionFailure?: AutomationVersion["errorPolicy"]["onActionFailure"]; readonly retries?: number; readonly maxAutonomy?: AutonomyLevel | null }) =>
    report(
      run((data, me) =>
        definirPoliticaDeErro(data, me, automation.id, {
          onActionFailure: patch.onActionFailure ?? versao.errorPolicy.onActionFailure,
          retries: patch.retries ?? versao.errorPolicy.retries,
          ...(patch.maxAutonomy !== undefined ? { maxAutonomy: patch.maxAutonomy } : {}),
        }),
      ),
      "Política de erro gravada.",
    );
  const bloqueio = editavel ? {} : { disabled: true, disabledReason: motivoLeitura ?? "Só o rascunho é editável." };
  return (
    <RecordPanel title="Política de erro">
      <div className="grid gap-3">
        <Field label="Se uma Ação falhar">
          {(id) => (
            <Select
              id={id}
              value={versao.errorPolicy.onActionFailure}
              onChange={(v) => gravar({ onActionFailure: v as AutomationVersion["errorPolicy"]["onActionFailure"] })}
              options={[
                { value: "interromper", label: "Parar a Execução ali" },
                { value: "continuar", label: "Seguir para a próxima Ação" },
              ]}
              {...bloqueio}
            />
          )}
        </Field>
        <Field label="Novas tentativas" hint="Só para Ferramenta de Integração: de 0 a 3 tentativas a mais antes de contar como falha.">
          {(id) => <Select id={id} value={String(versao.errorPolicy.retries)} onChange={(v) => gravar({ retries: Number(v) })} options={NOVAS_TENTATIVAS.map((r) => ({ value: r, label: r === "0" ? "Nenhuma" : r }))} {...bloqueio} />}
        </Field>
        <Field label="Autonomia máxima" hint="Teto imposto aos Agentes invocados por esta Automação.">
          {(id) => (
            <Select
              id={id}
              value={versao.maxAutonomy ?? ""}
              onChange={(v) => gravar({ maxAutonomy: v ? (v as AutonomyLevel) : null })}
              placeholder="Sem teto"
              options={[{ value: "", label: "Sem teto" }, ...NIVEIS.map((n) => ({ value: n, label: AUTONOMY_LABEL[n] ?? n }))]}
              {...bloqueio}
            />
          )}
        </Field>
      </div>
    </RecordPanel>
  );
}

function PainelDeAtributos({
  automation,
  recusaEditar,
  rotuloDoEscopo,
  nomeDoEscopo,
  hrefDoEscopo,
  report,
}: {
  readonly automation: Automation;
  readonly recusaEditar: string | undefined;
  readonly rotuloDoEscopo: string;
  readonly nomeDoEscopo: string;
  readonly hrefDoEscopo: string | undefined;
  readonly report: Report;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const editavel = recusaEditar === undefined;
  const gravar = (patch: Parameters<typeof editarAutomacao>[3], mensagem: string) => report(run((data, me) => editarAutomacao(data, me, automation.id, patch)), mensagem);
  // Fechamento · Frente D3 (U-064): quem criou sem ser Membro aparece pelo nome da família ("Sistema", "Agente"), não
  // pelo código ("system"). O Proprietário é obrigatório: o que o estado não conhece diz "Membro não encontrado", como o
  // Criador logo abaixo, a Coleção e o Agente (a frase única do id que não se resolve, Frente D, portão).
  const proprietario = state.members.find((m) => m.id === automation.ownerMemberId)?.displayName ?? "Membro não encontrado";
  const criador = automation.createdBy.kind === "member" ? (state.members.find((m) => m.id === automation.createdBy.id)?.displayName ?? "Membro não encontrado") : (ACTOR_KIND_LABEL[automation.createdBy.kind] ?? automation.createdBy.kind);
  return (
    <RecordPanel title="Atributos">
      <div className="grid gap-3">
        {/* Nome e Descrição gravam ao sair do campo; sem permissão, o campo diz por quê (§11).
            WP6a (U-156): a frase diz isso, porque a faixa de cima fala do que só muda num rascunho. */}
        <p className="app-meta">Valem para todas as Versões e gravam ao sair do campo.</p>
        <Field label="Nome" required>
          {(id) => <CampoQueGrava id={id} valor={automation.name} onSave={(v) => gravar({ name: v }, "Automação renomeada.")} {...(recusaEditar ? { motivo: recusaEditar } : {})} />}
        </Field>
        <Field label="Descrição">
          {(id) => <CampoQueGrava id={id} valor={automation.description} onSave={(v) => gravar({ description: v }, "Descrição alterada.")} placeholder="Para que serve" {...(recusaEditar ? { motivo: recusaEditar } : {})} />}
        </Field>
        <dl>
          <RecordRow label="Escopo">
            <span className="inline-flex max-w-full items-center gap-1.5" title="O escopo é fixado na criação e nunca muda.">
              <Pilula tom="neutro">{rotuloDoEscopo}</Pilula>
              {hrefDoEscopo ? (
                <Link href={hrefDoEscopo} onNavigate={() => marcarSeMuda(hrefDoEscopo)} className="min-w-0 truncate hover:underline">
                  {nomeDoEscopo}
                </Link>
              ) : (
                <span className="min-w-0 truncate">{nomeDoEscopo}</span>
              )}
            </span>
          </RecordRow>
          <RecordRow label="Proprietário">
            <span title="Transferir a propriedade de uma Automação ainda não está disponível.">{proprietario}</span>
          </RecordRow>
          <RecordRow label="Criada">
            {criador} · {fmt.instant(automation.createdAt)}
          </RecordRow>
        </dl>
        <div className="flex items-start gap-3" title={recusaEditar}>
          <Toggle checked={automation.reactsToAutomationEvents} onChange={(v) => gravar({ reactsToAutomationEvents: v }, v ? "Passa a reagir a Eventos de outras Automações." : "Deixa de reagir a Eventos de Automações.")} labelledBy="aut-reage" disabled={!editavel} />
          <span className="min-w-0">
            <span id="aut-reage" className="app-base block" style={{ color: "var(--texto)" }}>
              Reage a Eventos de Automações
            </span>
            <span className="app-meta block">{automation.reactsToAutomationEvents ? "Reage ao que outras Automações fazem, nunca ao que ela mesma faz." : "Só reage ao que Membros e Agentes fazem."}</span>
          </span>
        </div>
      </div>
    </RecordPanel>
  );
}


// ── Execuções ──────────────────────────────────────────────────────────────

function AbaExecucoes({ execucoes }: { readonly execucoes: readonly AutomationExecution[] }) {
  const fmt = useFormat();
  if (execucoes.length === 0) {
    return <EmptyState title="Nenhuma Execução ainda." hint="Uma Execução nasce quando o Gatilho desta Automação acontece com a Versão publicada." />;
  }
  return (
    <ul className="pilha-solta cascata">
      {execucoes.map((e) => {
        const href = `/ia/execucoes/${e.id}`;
        return (
          <li key={e.id}>
            <details className="item-solto" data-bloco="true">
              <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                <span className="app-meta app-numero shrink-0">{fmt.instant(e.startedAt)}</span>
                <Pilula tom={TOM_DA_EXECUCAO[e.state] ?? "neutro"}>{EXECUTION_STATE_LABEL[e.state] ?? e.state}</Pilula>
                <span className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
                  {e.objectName ? `${OBJECT_TYPE_LABEL[e.objectType ?? ""] ?? e.objectType ?? ""} “${e.objectName}”` : TRIGGER_KIND_LABEL[e.triggerKind] ?? e.triggerKind}
                </span>
                <span className="app-meta shrink-0">v{e.automationVersion}</span>
                <span className="app-meta app-numero shrink-0">{fmt.contagem(e.steps.length, "Passo", "Passos")}</span>
                <Link href={href} onNavigate={() => marcarSeMuda(href)} className="app-sm shrink-0 underline" style={{ color: "var(--acento)" }}>
                  Abrir
                </Link>
              </summary>
              <div className="mt-3 grid gap-2 pt-3" style={{ borderTop: "1px solid var(--linha)" }}>
                {e.terminationReason ? (
                  <p className="app-sm" style={{ color: e.state === "falhou" ? "var(--erro)" : "var(--texto-2)" }}>
                    {semCodigoDeRegra(e.terminationReason)}
                  </p>
                ) : null}
                {e.steps.length === 0 ? (
                  <p className="app-meta">Nenhum Passo registrado ainda.</p>
                ) : (
                  <ol className="grid gap-1.5">
                    {e.steps.map((s) => (
                      <li key={s.index} className="app-sm flex flex-wrap items-center gap-2" style={{ color: "var(--texto-2)" }}>
                        <span className="app-meta app-numero w-4 shrink-0">{s.index + 1}</span>
                        <span className="shrink-0">{EXECUTION_STEP_KIND_LABEL[s.kind] ?? s.kind}</span>
                        {s.toolId ? <span className="identificador">{s.toolId}</span> : null}
                        <Pilula tom={TOM_DO_PASSO[s.result] ?? "neutro"}>{RESULTADO_DO_PASSO_LABEL[s.result] ?? s.result}</Pilula>
                        {/* Fechamento · Frente D3 (U-064): a saída do Passo é frase que o motor grava, e a recusa de uma
                            operação chega nela com o código da regra; sai limpa, como o motivo do término acima. */}
                        {s.output ? (
                          <span className="min-w-0 flex-1 truncate" title={semCodigoDeRegra(s.output)}>
                            {semCodigoDeRegra(s.output)}
                          </span>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

// ── Versões ────────────────────────────────────────────────────────────────

function AbaVersoes({
  automation,
  rascunho,
  vigente,
  recusaEditar,
  recusaPublicar,
  onPublicar,
  onDescartar,
  report,
}: {
  readonly automation: Automation;
  readonly rascunho: AutomationVersion | undefined;
  readonly vigente: AutomationVersion | undefined;
  readonly recusaEditar: string | undefined;
  readonly recusaPublicar: string | undefined;
  readonly onPublicar: () => void;
  readonly onDescartar: () => void;
  readonly report: Report;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const versoes = [...automation.versions].sort((a, b) => b.number - a.number);
  // O rascunho parte da vigente; sem vigente, da Versão de maior número (automacoes-editor `versaoDePartida`).
  const base = vigente ?? versoes[0];
  return (
    <Painel className="min-w-0 overflow-x-auto">
      <table className="tabela">
        <thead>
          <tr>
            <th className="app-coluna">Versão</th>
            <th className="app-coluna">Estado</th>
            <th className="app-coluna">Gatilho</th>
            <th className="app-coluna">Condições / Ações</th>
            <th className="app-coluna">Publicada por / em</th>
            <th className="app-coluna" data-vazia="true">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody className="cascata">
          {versoes.map((v) => {
            const publicador = v.publishedBy ? (state.members.find((m) => m.id === v.publishedBy)?.displayName ?? v.publishedBy) : undefined;
            return (
              <tr key={v.number}>
                <td className="app-numero">
                  <Pilula tom={VERSAO_TOM[v.state]}>v{v.number}</Pilula>
                </td>
                <td>{VERSAO_LABEL[v.state]}</td>
                <td>{resumoDoGatilho(v.trigger)}</td>
                <td className="app-numero">
                  {fmt.number(v.conditions.length)} / {fmt.number(v.actions.length)}
                </td>
                <td>{publicador && v.publishedAt ? `${publicador} · ${fmt.instant(v.publishedAt)}` : "não publicada"}</td>
                <td>
                  <ActionMenu
                    items={
                      v.state === "rascunho"
                        ? [
                            { label: `Publicar v${v.number}`, onSelect: onPublicar, ...(recusaPublicar ? { disabledReason: recusaPublicar } : {}) },
                            {
                              label: "Descartar rascunho…",
                              destructive: true,
                              onSelect: onDescartar,
                              ...(recusaEditar ? { disabledReason: recusaEditar } : automation.versions.length === 1 ? { disabledReason: "É a única Versão." } : {}),
                            },
                          ]
                        : [
                            {
                              label: "Criar rascunho a partir desta",
                              onSelect: () => report(run((data, me) => criarRascunhoDaAutomacao(data, me, automation.id)), `Rascunho criado a partir da v${v.number}.`),
                              ...(recusaEditar
                                ? { disabledReason: recusaEditar }
                                : rascunho
                                  ? { disabledReason: "A Automação já tem um rascunho." }
                                  : v !== base
                                    ? { disabledReason: base ? `O rascunho parte da v${base.number} (a vigente).` : "O rascunho parte da Versão vigente." }
                                    : {}),
                            },
                          ]
                    }
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Painel>
  );
}
