"use client";

/**
 * T48 — Integrações.
 *
 * A8 — an Integration is a configured connection with an external system, and
 * the Tools it exposes are what an Agent may end up calling. B35 — who
 * configured it is traceability, never governance: the Integration has no
 * Proprietário, so nobody "owns" the connection.
 *
 * D5-03/CON-10 (Fase 5): a Integração guarda a identidade da conta Omie por
 * Empresa (rótulo, banco de categorias, data de rotação) — nunca o segredo. A
 * plataforma nunca chama o Omie, então esta tela é só leitura: nenhum campo
 * de senha, nenhum campo de edição, nenhuma máscara. A escrita é o CLI de
 * 05-01 (`npm run empresas:configurar -w @n1/api`).
 *
 * Pente fino de 2026-11-24 (U-181): a Integração fora do ar mostra "Conectar"
 * (ou "Reconectar") à vista, e o ⋯ só existe quando tem mais de uma coisa a
 * oferecer (a conectada guarda "Desconectar…", destrutiva, no ⋯); a conta Omie
 * e o banco de categorias, identificadores técnicos, ficam em "Detalhes
 * técnicos"; o tipo do sistema não se repete quando o nome já o diz; e a frase
 * de governança do rodapé saiu.
 *
 * O botão diz de qual Integração é (seis Integrações do Omie fora do ar eram
 * seis "Conectar" iguais para o leitor de tela, U-185). Conectar é ato externo
 * e pede confirmação (PADRÕES §12), dizendo o que muda de verdade: o estado no
 * N1, não a conta do outro sistema. Conectada, o botão some e o foco vai ao ⋯ do
 * cartão, que passa a ter "Desconectar…", nunca ao `<body>`.
 */

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useData } from "@/dados/store";
import { CP, impactoDaIntegracao } from "@n1/dominio/operations";
import type { Integration } from "@n1/dominio/types";
import { useIntegracoesMenu, type ItemDoMenuDaIntegracao } from "@/features/ia/integracoes/integracao-menu";
import { EFFECT_CLASS_LABEL } from "@/features/shell/format";
import { useRecente } from "@/features/shell/recente";
import { useFormat } from "@/features/shell/use-format";
import { ActionMenu, Button, ConditionMarker, ConfirmDialog, CorpoDeTela, EmptyState, PageHeader, Pilula, Section } from "@/features/shell/ui";

const contagem = (n: number, singular: string, plural: string): string => (n === 1 ? `1 ${singular}` : `${n} ${plural}`);

/** O que a Ferramenta faz, em palavras (U-181): "classe de efeito externa" era vocabulário interno. */
const EFEITO_DA_FERRAMENTA: Record<string, string> = {
  leitura: "só lê",
  escritaReversivel: "altera dados, com volta",
  escritaIrreversivel: "altera dados, sem volta",
  externa: "age fora do N1",
};

const STATE_LABEL: Record<string, string> = {
  conectada: "conectada",
  desconectada: "desconectada",
  comErro: "com erro",
};

export default function IntegracoesPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const recente = useRecente();
  // O mesmo menu da seção Integrações de Personalizar: conectar e desconectar dizem o mesmo nos dois lugares.
  const { itensDe, dialogo } = useIntegracoesMenu();
  /** A Integração a conectar, à espera da confirmação, e o item do menu que conecta. */
  const [conectando, setConectando] = useState<{ readonly integracao: Integration; readonly item: ItemDoMenuDaIntegracao } | null>(null);
  /** O cartão que acabou de conectar: o foco vai ao ⋯ dele, uma tentativa só, depois do render. */
  const focarAcoesDe = useRef<string | null>(null);
  const cartoes = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    const id = focarAcoesDe.current;
    if (id === null) return;
    focarAcoesDe.current = null;
    // Sem o ⋯ (a conexão foi recusada e o botão ficou), o foco fica onde o diálogo o devolveu: no próprio botão.
    cartoes.current.get(id)?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')?.focus();
  });
  const impactoAoConectar = conectando ? impactoDaIntegracao(state, conectando.integracao, "conectada") : undefined;
  const integrations = state.integrations;
  const broken = integrations.filter((integration) => integration.state !== "conectada");
  // D5-03 — a grade itera também as opções do Campo `Empresa` que ainda não
  // têm Integração correspondente: "não aparecer" não é a mesma coisa que
  // "está ok".
  const empresaOptions = state.fieldDefinitions.find((d) => d.id === CP.fields.empresa)?.options ?? [];
  const empresasSemIntegracao = empresaOptions.filter(
    (opcao) => !integrations.some((integration) => integration.empresa === opcao),
  );
  const totalDeCartoes = integrations.length + empresasSemIntegracao.length;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Integrações"
        meta={`${totalDeCartoes} ${totalDeCartoes === 1 ? "Integração" : "Integrações"}`}
      />

      {broken.length > 0 ? (
        <p
          className="app-base shrink-0 px-4 py-2"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          {/* As duas frases inteiras, sem montar o plural no meio da palavra. Sem "use Conectar": o botão está no cartão,
              e conectar no N1 não conecta a conta do outro sistema. */}
          {broken.length === 1
            ? "1 Integração está fora do ar: o que depende dela para de funcionar até ela voltar, e cada falha fica registrada."
            : `${broken.length} Integrações estão fora do ar: o que depende delas para de funcionar até elas voltarem, e cada falha fica registrada.`}
        </p>
      ) : null}

      <CorpoDeTela>
        {totalDeCartoes === 0 ? (
          <EmptyState
            title="Nenhuma Integração configurada."
            hint="Sem Integração, um Agente só alcança as Ferramentas internas do Espaço de Trabalho."
          />
        ) : (
          <Section title="Integrações" count={totalDeCartoes}>
            <ul className="grade-solta cascata lg:grid-cols-2">
              {integrations.map((integration) => {
                const configuredBy = state.members.find((m) => m.id === integration.configuredBy);
                const tools = state.tools.filter((tool) =>
                  integration.exposedTools.includes(tool.id),
                );
                const usedBySkills = state.skills.filter((skill) =>
                  skill.versions.some((version) =>
                    version.toolRequirements.some((requirement) =>
                      integration.exposedTools.includes(requirement.toolId),
                    ),
                  ),
                );
                const itens = itensDe(integration);
                // Fora do ar, a ação que resolve fica à vista; o ⋯ só fica se ainda sobrar o que oferecer.
                const conectar = integration.state === "conectada" ? undefined : itens[0];
                const noMenu = conectar ? itens.slice(1) : itens;
                const tipoRepetido = integration.name.toLocaleLowerCase("pt-BR").includes(integration.systemType.toLocaleLowerCase("pt-BR"));
                return (
                  <li
                    key={integration.id}
                    ref={(no) => {
                      if (no) cartoes.current.set(integration.id, no);
                      else cartoes.current.delete(integration.id);
                    }}
                    className="item-solto"
                    data-bloco="true"
                    data-estatico="true"
                    data-recente={integration.id === recente ? "true" : undefined}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="app-md" style={{ color: "var(--texto)" }}>
                          {integration.name}
                        </p>
                        {tipoRepetido ? null : <p className="app-meta mt-0.5">{integration.systemType}</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {integration.state === "conectada" ? (
                          <Pilula tom="sucesso" className="shrink-0">
                            conectada
                          </Pilula>
                        ) : (
                          <ConditionMarker tone={integration.state === "comErro" ? "danger" : "warning"}>
                            {STATE_LABEL[integration.state]}
                          </ConditionMarker>
                        )}
                        {conectar ? (
                          <Button
                            size="sm"
                            onClick={() => setConectando({ integracao: integration, item: conectar })}
                            disabled={conectar.disabledReason !== undefined}
                            disabledReason={conectar.disabledReason ?? ""}
                          >
                            {/* O espaço no texto, fora do sr-only: o nome acessível é "Conectar Agenda (Google)". */}
                            {`${conectar.label} `}
                            <span className="sr-only">{integration.name}</span>
                          </Button>
                        ) : null}
                        {noMenu.length > 0 ? <ActionMenu label={`Ações de ${integration.name}`} items={noMenu} /> : null}
                      </div>
                    </div>

                    {integration.empresa ? (
                      <div className="mt-3 space-y-0.5">
                        <p className="app-meta">Empresa: {integration.empresa}</p>
                        {integration.omie?.ultimaRotacaoEm ? (
                          <p className="app-meta">Última rotação: {fmt.instant(integration.omie.ultimaRotacaoEm)}</p>
                        ) : (
                          <p className="app-meta" style={{ color: "var(--texto-4)" }}>
                            Última rotação: nunca registrada
                          </p>
                        )}
                        {/* Os identificadores são de quem configura o sistema, não de quem lê o cartão (U-181). */}
                        <details className="app-meta">
                          <summary className="cursor-pointer">Detalhes técnicos</summary>
                          <p className="mt-1">
                            Conta Omie: {integration.omie?.contaRotulo ?? "não informada"}
                          </p>
                          {integration.omie?.bancoDeCategorias ? (
                            <p>Banco de categorias: {integration.omie.bancoDeCategorias}</p>
                          ) : null}
                        </details>
                      </div>
                    ) : null}

                    <div className="mt-3">
                      <p className="app-coluna">
                        Ferramentas expostas ({integration.exposedTools.length})
                      </p>
                      {integration.exposedTools.length === 0 ? (
                        <p className="app-base mt-1" style={{ color: "var(--texto-3)" }}>
                          Nenhuma.
                        </p>
                      ) : (
                        <ul className="app-base mt-1 space-y-0.5" style={{ color: "var(--texto-1)" }}>
                          {integration.exposedTools.map((toolId) => {
                            const tool = tools.find((t) => t.id === toolId);
                            return (
                              <li key={toolId}>
                                {tool?.name ?? toolId}
                                {tool ? (
                                  <span className="app-meta">
                                    {" "}
                                    · {EFEITO_DA_FERRAMENTA[tool.effectClass] ?? EFFECT_CLASS_LABEL[tool.effectClass] ?? tool.effectClass}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>

                    <p className="app-meta mt-3">
                      Configurada por {configuredBy?.displayName ?? "Membro não encontrado"} em {fmt.instant(integration.createdAt)}
                    </p>
                    {usedBySkills.length > 0 ? (
                      <p className="app-meta mt-1">
                        Usada por {usedBySkills.length} {usedBySkills.length === 1 ? "Habilidade" : "Habilidades"}:{" "}
                        {usedBySkills.map((skill) => skill.name).join(", ")}.
                      </p>
                    ) : null}
                  </li>
                );
              })}
              {empresasSemIntegracao.map((empresa) => (
                <li key={`sem-integracao-${empresa}`} className="item-solto" data-bloco="true" data-estatico="true">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="app-md" style={{ color: "var(--texto)" }}>
                        {empresa}
                      </p>
                    </div>
                    <ConditionMarker tone="warning">sem Integração</ConditionMarker>
                  </div>
                  <div className="mt-3">
                    <EmptyState
                      compact
                      title="Nenhuma Integração configurada."
                      hint={`Aponte “${empresa}” para uma conta Omie antes de lançar ou receber por ela.`}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </CorpoDeTela>
      {dialogo}
      {/* Fora da lista e do corpo que rola (Lei 2): o diálogo é fixed sem portal. */}
      <ConfirmDialog
        open={conectando !== null}
        title={conectando ? `${conectando.item.label} “${conectando.integracao.name}”?` : "Conectar a Integração?"}
        description="A Integração passa a constar como conectada no N1, e você, como quem a configurou. A conta e a credencial do outro sistema não mudam por aqui."
        confirmLabel={conectando?.item.label ?? "Conectar"}
        onConfirm={() => {
          if (conectando) {
            focarAcoesDe.current = conectando.integracao.id;
            conectando.item.onSelect();
          }
          setConectando(null);
        }}
        onCancel={() => setConectando(null)}
      >
        {impactoAoConectar ? (
          <p className="app-base" style={{ color: "var(--texto)" }}>
            {`${contagem(impactoAoConectar.ferramentas.length, "Ferramenta volta a operar", "Ferramentas voltam a operar")}; ${contagem(impactoAoConectar.habilidades, "Habilidade fica disponível de novo", "Habilidades ficam disponíveis de novo")}; ${contagem(impactoAoConectar.fontes.length, "Fonte de Conhecimento volta a valer", "Fontes de Conhecimento voltam a valer")}.`}
          </p>
        ) : null}
      </ConfirmDialog>
    </div>
  );
}
