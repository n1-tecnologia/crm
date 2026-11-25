"use client";

/**
 * T39 — Configurações do Espaço de Trabalho.
 *
 * A4.1 — the workspace is the root exception: it uses `ativo`, `suspenso` and
 * `encerrado`, never `arquivado` or `naLixeira`. The imposed limits come from
 * outside and are read-only here: the organization is subject to them.
 */

import Link from "next/link";
import { useData } from "@/dados/store";
import { useContatos } from "@/dados/crm/contatos";
import { useFunis } from "@/dados/crm/funis";
import { useFormat } from "@/features/shell/use-format";
import { RAIZ_DAS_CONFIGURACOES, SECOES_DAS_CONFIGURACOES } from "@/features/configuracoes/secoes-das-configuracoes";
import { rotuloDoFuso, rotuloDoIdioma } from "@/features/crm/idiomas-e-fusos";
import { CorpoDeTela, PageHeader, RecordPanel, RecordRow, Section, StateSeal } from "@/features/shell/ui";

/**
 * U-064: o valor de uma linha que vem da api enquanto a resposta não chega, ou quando ela falha (o travessão de antes
 * não dizia qual dos dois). Em minúscula, como os outros valores do painel ("desativado"); o termo do glossário guarda
 * a maiúscula ("Membro não encontrado", "Agente não encontrado").
 */
const leituraPendente = (erro: unknown): string => (erro ? "não foi possível ler agora" : "carregando…");

export default function ConfiguracoesPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const { workspace } = state;
  const owner = state.members.find((m) => m.id === workspace.ownerMemberId);
  const activeMembers = state.members.filter((m) => m.state === "ativo" || m.state === "suspenso").length;
  // D-15-13: o Funil padrão é o da tabela (`padrao = true`), não um campo do Workspace; e a
  // contagem de Contatos do limite é o total da api (limite 1: só o `total` interessa).
  const funis = useFunis({ estado: "ativo" });
  const funilPadrao = funis.data?.itens.find((item) => item.funil.padrao)?.funil;
  const semFunil = funis.data !== undefined && funilPadrao === undefined;
  const contatos = useContatos({ estado: "ativo", limite: 1 });

  return (
    <div className="flex h-full flex-col">
      {/* U-183: a raiz tem o nome que o painel de Configurações e a aba do navegador dão a ela (a casca, WP2),
          "Espaço de Trabalho" (`RAIZ_DAS_CONFIGURACOES`, a mesma constante do painel), e o nome do Espaço vem ao lado,
          como contexto. Antes, só o nome do Espaço. */}
      <PageHeader title={RAIZ_DAS_CONFIGURACOES.titulo} meta={workspace.name} seal={<StateSeal state={workspace.state} genero="masculino" />} />

      {/* A faixa de aviso fica entre o cabeçalho e o corpo: o Espaço suspenso é
          somente leitura, e isso se lê antes de qualquer área. */}
      {workspace.suspensions.length > 0 ? (
        <div
          className="app-base shrink-0 px-4 py-2"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          <p className="font-medium">
            Espaço de Trabalho suspenso por {fmt.contagem(workspace.suspensions.length, "origem", "origens")}.
          </p>
          <ul className="mt-1 space-y-0.5">
            {workspace.suspensions.map((suspension) => (
              <li key={`${suspension.origin}-${suspension.at}`}>
                {suspension.origin === "plataforma" ? "Pela plataforma" : "Pelo Proprietário"}:{" "}
                {suspension.reason} · {fmt.instant(suspension.at)}
              </li>
            ))}
          </ul>
          <p className="app-sm mt-1">
            Cada suspensão só é levantada por quem a impôs. Enquanto durar, o Espaço é somente leitura.
          </p>
        </div>
      ) : null}

      <CorpoDeTela>
        <Section title="Áreas">
          <ul className="grade-solta sm:grid-cols-2 lg:grid-cols-3">
            {SECOES_DAS_CONFIGURACOES.map((section) => (
              <li key={section.href}>
                <Link href={section.href} className="item-solto h-full" data-bloco="true">
                  <span className="app-md block" style={{ color: "var(--texto)" }}>
                    {section.titulo}
                  </span>
                  <span className="app-base mt-1 block" style={{ color: "var(--texto-3)" }}>
                    {section.descricao}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
          <RecordPanel title="Configuração da organização">
            <dl>
              {/* Fechamento · Frente D (portão): o id que não se resolve diz quem se procurou ("Membro não encontrado"), a
                  frase do CRM, das Integrações e da Minha conta; o fuso e o idioma vão em palavras, como na Minha conta
                  ("Brasília (UTC-3)", "Português (Brasil)"), e a Moeda fica na sigla. */}
              <RecordRow label="Proprietário">{owner?.displayName ?? "Membro não encontrado"}</RecordRow>
              <RecordRow label="Criado em">{fmt.instant(workspace.createdAt)}</RecordRow>
              <RecordRow label="Fuso horário">{rotuloDoFuso(workspace.locale.timezone)}</RecordRow>
              <RecordRow label="Moeda">{workspace.locale.currency}</RecordRow>
              <RecordRow label="Idioma">{rotuloDoIdioma(workspace.locale.language)}</RecordRow>
              {/* Só as Tarefas têm prazo na lixeira (só `purgeExpiredTasks` elimina): o resto fica até alguém restaurar.
                  A mesma frase do cabeçalho da Lixeira ("prazo de 30 dias para Tarefas"), para o prazo não parecer de tudo. */}
              <RecordRow label="Retenção na lixeira">{`${fmt.contagem(workspace.trashPolicy.retentionDays, "dia", "dias")} para Tarefas`}</RecordRow>
              <RecordRow label="Profundidade de Subtarefas">
                {fmt.number(workspace.maxSubtaskDepth)} de no máximo {fmt.number(workspace.limits.subtaskDepthCeiling)}
              </RecordRow>
              <RecordRow label="Identificador de Tarefa">
                {workspace.taskReadableId.enabled
                  ? `${workspace.taskReadableId.prefix}-${workspace.taskReadableId.next}`
                  : "desativado"}
              </RecordRow>
              <RecordRow label="Identificador de Negócio">
                {workspace.dealReadableId.enabled
                  ? `${workspace.dealReadableId.prefix}-${workspace.dealReadableId.next}`
                  : "desativado"}
              </RecordRow>
              <RecordRow label="Funil padrão">
                {funilPadrao ? (
                  funilPadrao.nome
                ) : semFunil ? (
                  <Link href="/crm/funis" className="hover:underline" style={{ color: "var(--acento)" }}>
                    Crie seu primeiro Funil
                  </Link>
                ) : (
                  // U-064: o vazio diz o que acontece, como os vizinhos ("não encontrado", "desativado"), sem travessão.
                  leituraPendente(funis.error)
                )}
              </RecordRow>
              <RecordRow label="Agente padrão">
                {/* Todo Espaço de Trabalho tem Agente padrão (B33): sem ele em `state.agents`, quem olha não o vê (o
                    Convidado recebe a lista de Agentes vazia). "Agente não encontrado", como o Proprietário acima, não
                    afirma que ele não existe. */}
                {state.agents.find((a) => a.id === workspace.defaultAgentId)?.name ?? "Agente não encontrado"}
              </RecordRow>
            </dl>
          </RecordPanel>

          <RecordPanel title="Limites impostos">
            <p className="app-meta mb-2">
              Vêm de fora e não se editam aqui: o Espaço de Trabalho está sujeito a eles.
            </p>
            <dl>
              <RecordRow label="Membros">
                {fmt.number(activeMembers)} de {fmt.number(workspace.limits.members)}
              </RecordRow>
              <RecordRow label="Espaços">
                {fmt.number(state.spaces.filter((s) => s.lifecycle === "ativo").length)} de{" "}
                {fmt.number(workspace.limits.spaces)}
              </RecordRow>
              <RecordRow label="Contatos">
                {contatos.data
                  ? `${fmt.number(contatos.data.total)} de ${fmt.number(workspace.limits.contacts)}`
                  : leituraPendente(contatos.error)}
              </RecordRow>
              <RecordRow label="Agentes">
                {fmt.number(state.agents.filter((a) => a.lifecycle === "ativo").length)} de{" "}
                {fmt.number(workspace.limits.agents)}
              </RecordRow>
              <RecordRow label="Tarefas por Lista">{fmt.number(workspace.limits.tasksPerList)}</RecordRow>
              <RecordRow label="Profundidade de cadeia de Execução">
                {fmt.number(workspace.limits.executionChainDepth)}
              </RecordRow>
              <RecordRow label="Profundidade Agente a Agente">{fmt.number(workspace.limits.agentToAgentDepth)}</RecordRow>
              <RecordRow label="Operações por Execução">
                {fmt.number(workspace.limits.operationsPerExecution)}
              </RecordRow>
              <RecordRow label="Teto de prazo de aprovação">
                {fmt.contagem(workspace.limits.approvalTimeoutHoursCeiling, "hora", "horas")}
              </RecordRow>
              <RecordRow label="Widgets por Painel">{fmt.number(workspace.limits.widgetsPerPanel)}</RecordRow>
            </dl>
          </RecordPanel>
        </div>
      </CorpoDeTela>
    </div>
  );
}
