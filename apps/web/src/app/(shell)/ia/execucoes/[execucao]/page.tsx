"use client";

/**
 * Execução de Agente — a superfície que os fluxos 7 e 8 apontam.
 *
 * Ela não estava numerada no inventário da Fase 2, e a ausência aparecia como
 * dois passos de fluxo sem destino. Registrada em PENDENCIAS-FRONTEND.
 *
 * O que ela precisa provar, e por isso ocupa a tela inteira:
 *   B79 — a Cadeia completa, da raiz até esta Execução: uma Automação que
 *         invoca um Agente que invoca outro é rastreável de ponta a ponta.
 *   A9.3 — a permissão efetiva é a interseção, e SÓ o delegante Membro entra
 *         nela; um Agente delegante não amplia nada.
 *   DO-HAB-14 — cada Passo grava as DUAS verificações independentes: a
 *         Ferramenta é permitida ao Agente, e o Recurso-alvo é permitido.
 *   B98 — toda saída baseada em Conhecimento carrega as Referências, e elas
 *         nunca são apagadas.
 *   B82 — um ensaio simula as escritas: sem efeito e sem memória.
 */

import Link from "next/link";
import { use } from "react";
import { useData } from "@/dados/store";
import { executionChainOf } from "@n1/dominio/derive";
import { MARCADOR_DA_REFERENCIA_LABEL, RESULTADO_DO_PASSO_LABEL } from "@/features/ia/rotulos";
import { ACTOR_KIND_LABEL, AUTONOMY_LABEL, EFFECT_CLASS_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  ActorAvatar,
  CabecalhoDePainel,
  ConditionMarker,
  CorpoDeTela,
  EmptyState,
  limparTextoDoDominio,
  PageHeader,
  Painel,
  Pilula,
  RecordPanel,
  RecordRow,
} from "@/features/shell/ui";
import type { DataState } from "@n1/dominio/state";
import type { ActorKind } from "@/design/components";
import type { ActorRef, ExecutionStep } from "@n1/dominio/types";

const STATE_LABEL: Record<string, string> = {
  pendente: "pendente",
  executando: "executando",
  aguardandoAprovacao: "aguardando aprovação",
  concluida: "concluída",
  falhou: "falhou",
  cancelada: "cancelada",
};

const STATE_COLOR: Record<string, string> = {
  pendente: "var(--cor-exe-pendente)",
  executando: "var(--cor-exe-executando)",
  aguardandoAprovacao: "var(--cor-exe-aguardando)",
  concluida: "var(--cor-exe-concluida)",
  falhou: "var(--cor-exe-falhou)",
  cancelada: "var(--cor-exe-cancelada)",
};

const STEP_KIND_LABEL: Record<string, string> = {
  ferramenta: "Ferramenta",
  habilidade: "Habilidade",
  aprovacao: "Aprovação",
  raciocinio: "Raciocínio",
  memorizacao: "Memorização",
};

const ORIGIN_LABEL: Record<string, string> = {
  sessaoDeChat: "Sessão de Chat",
  acaoDireta: "ação direta",
  automacao: "Automação",
  agente: "outro Agente",
  caixaDeEntrada: "Caixa de Entrada",
};

/** Fechamento · Frente D3 (U-064): o elo da Cadeia pelo nome da família, não pelo código ("automacao", sem acento). */
const ELO_DA_CADEIA_LABEL: Record<string, string> = {
  agente: "Agente",
  automacao: "Automação",
};

/**
 * O motivo do término como frase: sem o código da regra que o domínio às vezes leva ("Modelo inexistente
 * (RN-AGE-08)") e com um ponto final só (o motivo escrito por um Membro já pode terminar em ponto).
 */
function fraseDoMotivo(motivo: string): string {
  const limpo = limparTextoDoDominio(motivo);
  return /[.!?…]$/u.test(limpo) ? limpo : `${limpo}.`;
}

/** O bloco de texto imutável — entrada, saída, objeto de um Passo. */
function Bruto({ children, compacto = false }: { readonly children: React.ReactNode; readonly compacto?: boolean }) {
  return (
    <pre
      className={`app-sm overflow-x-auto rounded-[var(--r-controle)] ${compacto ? "p-2" : "p-3"}`}
      style={{ background: "var(--superficie-2)", border: "1px solid var(--linha)", color: "var(--texto)" }}
    >
      {children}
    </pre>
  );
}

export default function ExecucaoPage({ params }: { params: Promise<{ execucao: string }> }) {
  const { execucao } = use(params);
  const state = useData((data) => data);
  const fmt = useFormat();

  const record = state.agentExecutions.find((e) => e.id === execucao);

  if (!record) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Execução não encontrada" />
        <CorpoDeTela>
          <EmptyState
            title="Execução não encontrada."
            hint="Ela é eliminada junto com o Agente a que pertence; os Registros de Atividade e os efeitos permanecem."
          />
        </CorpoDeTela>
      </div>
    );
  }

  const agent = state.agents.find((a) => a.id === record.agentId);
  const chain = executionChainOf(state, record.id);
  const approvals = state.approvals.filter(
    (approval) => approval.origin.kind === "agentExecution" && approval.origin.executionId === record.id,
  );
  const isTerminal = ["concluida", "falhou", "cancelada"].includes(record.state);

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <>
            <Link href="/ia/agentes" className="hover:underline">
              Agentes
            </Link>
            {agent ? (
              <>
                {" › "}
                <Link href={`/ia/agentes/${agent.id}`} className="hover:underline">
                  {agent.name}
                </Link>
              </>
            ) : null}
          </>
        }
        title="Execução"
        seal={
          <Pilula cor={STATE_COLOR[record.state]}>
            {STATE_LABEL[record.state] ?? record.state}
          </Pilula>
        }
        details={
          <>
            <span className="app-meta">origem: {ORIGIN_LABEL[record.origin] ?? record.origin}</span>
            <span className="app-meta">autonomia efetiva: {AUTONOMY_LABEL[record.effectiveAutonomy] ?? record.effectiveAutonomy}</span>
            <span className="app-meta">iniciada {fmt.relative(record.startedAt)}</span>
            {record.rehearsal ? (
              <ConditionMarker tone="warning" title="Ensaio: as escritas são simuladas, sem efeito e sem Memória.">
                ensaio
              </ConditionMarker>
            ) : null}
          </>
        }
      />

      {/* WP6a (U-155): a faixa citava um botão "Tentar de novo" que a tela não tem, em linguagem de
          especificação. Fica só quando há motivo a dizer, em palavras comuns. */}
      {isTerminal && record.terminationReason ? (
        <p
          className="app-base shrink-0 px-4 py-2"
          style={{ background: "var(--superficie-2)", color: "var(--texto-3)", borderBottom: "1px solid var(--linha)" }}
        >
          Esta Execução terminou e não muda mais. Motivo: {fraseDoMotivo(record.terminationReason)}
        </p>
      ) : null}

      <CorpoDeTela>
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid min-w-0 content-start gap-3">
            <Painel>
              <CabecalhoDePainel titulo="Cadeia de Execuções" contagem={chain.length} />
              <div className="p-3">
                {chain.length <= 1 ? (
                  <p className="app-base" style={{ color: "var(--texto-3)" }}>
                    Execução raiz: ninguém a invocou a partir de outra.
                  </p>
                ) : (
                  <ol className="flex flex-wrap items-center gap-2">
                    {chain.map((link, index) => (
                      <li key={link.id} className="flex items-center gap-2">
                        {index > 0 ? (
                          <span aria-hidden="true" style={{ color: "var(--texto-4)" }}>
                            →
                          </span>
                        ) : null}
                        <Pilula tom={link.id === record.id ? "acento" : "neutro"}>
                          {link.name}
                          <span className="app-xs opacity-70">{ELO_DA_CADEIA_LABEL[link.kind] ?? link.kind}</span>
                        </Pilula>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="app-meta mt-2">Cancelar uma Execução de Automação mãe cancela as filhas.</p>
              </div>
            </Painel>

            <Painel>
              <CabecalhoDePainel titulo="Entrada" />
              <div className="p-3">
                <Bruto>{record.input}</Bruto>
              </div>
            </Painel>

            <Painel>
              <CabecalhoDePainel titulo="Passos" contagem={record.steps.length} />
              <div className="p-3">
                {record.steps.length === 0 ? (
                  <EmptyState compact title="Nenhum Passo registrado ainda." />
                ) : (
                  <ol className="pilha-solta">
                    {[...record.steps]
                      .sort((a, b) => a.index - b.index)
                      .map((step) => (
                        <li key={step.index} className="item-solto" data-bloco="true" data-estatico="true">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <span className="app-md" style={{ color: "var(--texto)" }}>
                              {step.index + 1}. {STEP_KIND_LABEL[step.kind] ?? step.kind}
                              {step.toolId
                                ? ` · ${state.tools.find((t) => t.id === step.toolId)?.name ?? step.toolId}`
                                : ""}
                              {step.skillId
                                ? ` · ${state.skills.find((s) => s.id === step.skillId)?.name ?? step.skillId}${
                                    step.skillVersion ? ` v${step.skillVersion}` : ""
                                  }`
                                : ""}
                            </span>
                            <span className="app-meta flex items-center gap-2">
                              {step.effectClass ? (
                                <span>{EFFECT_CLASS_LABEL[step.effectClass] ?? step.effectClass}</span>
                              ) : null}
                              <span className="app-numero">{fmt.instant(step.at)}</span>
                              <StepResult result={step.result} />
                            </span>
                          </div>

                          {step.input ? (
                            <div className="mt-2">
                              <Bruto compacto>{step.input}</Bruto>
                            </div>
                          ) : null}

                          <PermissionChecks step={step} />

                          {step.approvalRequestId ? (
                            <p className="app-sm mt-2">
                              <Link href="/ia/aprovacoes" className="underline" style={{ color: "var(--texto-3)" }}>
                                Solicitação de Aprovação que liberou este Passo
                              </Link>
                            </p>
                          ) : null}
                        </li>
                      ))}
                  </ol>
                )}
              </div>
            </Painel>

            {record.output ? (
              <Painel>
                <CabecalhoDePainel titulo="Saída" />
                <div className="p-3">
                  {/* Fechamento · Frente D (portão, U-064): a Saída de um Ensaio é frase do domínio ("Ensaio concluído: 3
                      passo(s), 1 escrita(s) simulada(s).", `operations/ia/agentes.ts`) e sai limpa; a de uma Execução de
                      verdade é o texto do Agente, livre, e fica como veio. */}
                  <Bruto>{record.rehearsal ? limparTextoDoDominio(record.output) : record.output}</Bruto>
                </div>
              </Painel>
            ) : null}

            <Painel>
              <CabecalhoDePainel titulo="Referências de Conhecimento" contagem={record.knowledgeReferences.length} />
              <div className="p-3">
                {record.knowledgeReferences.length === 0 ? (
                  <EmptyState
                    compact
                    title="Esta saída não se baseou em Conhecimento."
                    hint="Quando se baseia, a referência é obrigatória e nunca é apagada."
                  />
                ) : (
                  <ul className="pilha-solta">
                    {record.knowledgeReferences.map((reference) => (
                      <li key={`${reference.documentId}-${reference.version}`}>
                        <Link href={`/ia/conhecimento/documentos/${reference.documentId}`} className="item-solto">
                          <span className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
                            {reference.documentTitle}
                          </span>
                          <span className="app-meta shrink-0">
                            v{reference.version} · {fmt.contagem(reference.fragmentIds.length, "Fragmento", "Fragmentos")} ·{" "}
                            {reference.collectionName}
                          </span>
                          {/* Fechamento · Frente D3 (U-064): o marcador por extenso, não o código do domínio ("documentoNaLixeira"). */}
                          {reference.marker ? (
                            <ConditionMarker tone="warning">{MARCADOR_DA_REFERENCIA_LABEL[reference.marker]}</ConditionMarker>
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Painel>
          </div>

          <aside className="grid min-w-0 content-start gap-3">
            <RecordPanel title="Quem agiu">
              <div className="grid gap-2">
                <ActorLine label="Quem pediu" actor={record.invokedBy} state={state} />
                {record.delegate ? (
                  <ActorLine label="Em nome de" actor={record.delegate} state={state} />
                ) : null}
                {/* Terceira passada · P3-1 (U-138): o efeito, não a língua da especificação ("interseção", "delegante").
                    Três casos, e não dois: o delegante pode ser uma Automação ou um Agente (DO-AUT-15, o seed tem a
                    `aut_proposta`), que não entra na conta (A9.3). Ali "Ninguém delegou" desmentiria o "Em nome de"
                    logo acima. "As próprias permissões", e não "as permissões dele": na frase do meio, "dele" já é o
                    Membro, e o segundo "dele" se leria como as permissões do Membro, o contrário do que aconteceu. */}
                <p className="app-meta">
                  {record.delegate?.kind === "member"
                    ? "O Agente só pôde fazer o que ele e este Membro têm permissão para fazer."
                    : record.delegate
                      ? "Só um Membro limita o que o Agente faz em nome dele: aqui, o Agente agiu só com as próprias permissões."
                      : "Ninguém delegou: o Agente agiu só com as próprias permissões."}
                </p>
              </div>
            </RecordPanel>

            <RecordPanel title="Configuração fixa da Execução">
              <dl>
                <RecordRow label="Agente">
                  {agent ? (
                    <Link href={`/ia/agentes/${agent.id}`} className="hover:underline">
                      {agent.name}
                    </Link>
                  ) : (
                    "eliminado"
                  )}
                </RecordRow>
                <RecordRow label="Versão">v{record.agentVersion}</RecordRow>
                {/* Fechamento · Frente D3 (U-064): nunca o id cru. O padrão indisponível fica gravado como "padraoDaPlataforma",
                    e o Modelo que saiu do catálogo, pelo id: as duas frases são as do domínio e da ficha do Agente. */}
                <RecordRow label="Modelo">
                  {record.modelId === "padraoDaPlataforma"
                    ? "o padrão da plataforma"
                    : (state.models.find((m) => m.id === record.modelId)?.name ?? "não existe mais")}
                </RecordRow>
                <RecordRow label="Autonomia efetiva">{AUTONOMY_LABEL[record.effectiveAutonomy] ?? record.effectiveAutonomy}</RecordRow>
              </dl>
              <p className="app-meta mt-2">A Versão e o Modelo são fixados no início e não mudam no meio.</p>
            </RecordPanel>

            <RecordPanel title="Composição do Contexto">
              <dl>
                <RecordRow label="Âncora">{record.contextComposition.anchor?.name ?? "nenhuma"}</RecordRow>
                <RecordRow label="Registros lidos">{fmt.number(record.contextComposition.readRecordIds.length)}</RecordRow>
                <RecordRow label="Fragmentos">{fmt.number(record.contextComposition.fragmentRefs.length)}</RecordRow>
                <RecordRow label="Itens de Memória">{fmt.number(record.contextComposition.memoryItemIds.length)}</RecordRow>
                <RecordRow label="Mensagens de Chat">{fmt.number(record.contextComposition.chatMessageIds.length)}</RecordRow>
              </dl>
              <p className="app-meta mt-2">A Execução guarda só o que o Agente leu (as referências), nunca o conteúdo lido.</p>
            </RecordPanel>

            <RecordPanel title="Custo">
              <dl>
                <RecordRow label="Unidades de Modelo">{fmt.number(record.cost.modelUnits)}</RecordRow>
                <RecordRow label="Chamadas de Ferramenta">{fmt.number(record.cost.toolCalls)}</RecordRow>
                <RecordRow label="Execuções filhas">{fmt.number(record.cost.childExecutions)}</RecordRow>
                <RecordRow label="Duração">{fmt.number(Math.round(record.cost.durationMs / 100) / 10)} s</RecordRow>
              </dl>
              <p className="app-meta mt-2">Estes números são só desta Execução.</p>
            </RecordPanel>

            <RecordPanel title="Solicitações de Aprovação" count={approvals.length}>
              {approvals.length === 0 ? (
                <EmptyState compact title="Nenhuma Solicitação nesta Execução." />
              ) : (
                <ul className="pilha-solta">
                  {approvals.map((approval) => (
                    <li key={approval.id}>
                      <Link href="/ia/aprovacoes" className="item-solto">
                        <span className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }}>
                          {state.tools.find((t) => t.id === approval.object.toolId)?.name ??
                            approval.object.toolId}
                        </span>
                        <span className="app-meta shrink-0">{approval.decision ?? "pendente"}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </RecordPanel>
          </aside>
        </div>
      </CorpoDeTela>
    </div>
  );
}

/**
 * DO-HAB-14 — as duas verificações são independentes e ficam gravadas por
 * invocação: mostrar só uma esconderia metade da razão de um Passo ter sido
 * negado.
 */
function PermissionChecks({ step }: { readonly step: ExecutionStep }) {
  if (step.toolAllowed === undefined && step.resourcePermitted === undefined) return null;
  return (
    <p className="app-sm mt-2 flex flex-wrap gap-3">
      {step.toolAllowed !== undefined ? (
        <span style={{ color: step.toolAllowed ? "var(--sucesso)" : "var(--erro)" }}>
          Ferramenta {step.toolAllowed ? "permitida" : "não permitida"} ao Agente
        </span>
      ) : null}
      {step.resourcePermitted !== undefined ? (
        <span style={{ color: step.resourcePermitted ? "var(--sucesso)" : "var(--erro)" }}>
          Recurso-alvo {step.resourcePermitted ? "permitido" : "não permitido"}
        </span>
      ) : null}
    </p>
  );
}

function StepResult({ result }: { readonly result: ExecutionStep["result"] }) {
  const color =
    result === "concluido"
      ? "var(--sucesso)"
      : result === "falhou" || result === "negada"
        ? "var(--erro)"
        : result === "aguardando"
          ? "var(--cor-exe-aguardando)"
          : "var(--texto-3)";
  return (
    <Pilula cor={color}>
      {RESULTADO_DO_PASSO_LABEL[result] ?? result}
    </Pilula>
  );
}

function ActorLine({
  label,
  actor,
  state,
}: {
  readonly label: string;
  readonly actor: ActorRef;
  readonly state: DataState;
}) {
  const name =
    actor.kind === "member"
      ? (state.members.find((m) => m.id === actor.id)?.displayName ?? "Membro removido")
      : actor.kind === "agent"
        ? (state.agents.find((a) => a.id === actor.id)?.name ?? "Agente")
        : actor.kind === "automation"
          ? (state.automations.find((a) => a.id === actor.id)?.name ?? "Automação")
          : (ACTOR_KIND_LABEL[actor.kind] ?? actor.kind);
  // WP6a (U-155): quem pediu leva ao registro dele (a Automação, o Agente), em vez de um nome solto.
  const href = actor.kind === "automation" ? `/ia/automacoes/${actor.id}` : actor.kind === "agent" ? `/ia/agentes/${actor.id}` : undefined;
  return (
    <div className="flex items-center gap-2">
      <ActorAvatar kind={actor.kind as ActorKind} name={name} />
      <span className="min-w-0">
        <span className="app-meta block">{label}</span>
        {href ? (
          <Link href={href} className="app-base block truncate hover:underline" style={{ color: "var(--texto)" }} title={name}>
            {name}
          </Link>
        ) : (
          <span className="app-base block truncate" style={{ color: "var(--texto)" }} title={name}>
            {name}
          </span>
        )}
      </span>
    </div>
  );
}
