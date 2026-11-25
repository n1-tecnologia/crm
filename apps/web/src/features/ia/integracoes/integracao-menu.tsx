"use client";

/**
 * O MENU DE UMA INTEGRAÇÃO — Conectar e Desconectar, num lugar só para a
 * seção Integrações de Personalizar e a tela `/configuracoes/integracoes`
 * dizerem a mesma coisa (3.5). As duas telas mostram os MESMOS dois diálogos,
 * os deste gancho: nenhuma delas tem confirmação própria.
 *
 * Conectar (ou Reconectar) é ato externo e passa por confirmação (PADRÕES §12),
 * que diz o que muda de verdade: o estado no N1 e quem o configurou, não a conta
 * nem a credencial do outro sistema; e o que volta a valer, na mesma frase que o
 * aviso repete depois (`fraseDoImpactoAoConectar`). Na fusão dos pacotes do pente
 * fino, Configurações › Integrações confirmava e o ⋯ de IA › Personalizar
 * conectava direto: a confirmação morava só na página.
 *
 * Desconectar passa por confirmação destrutiva, porque a ontologia liga efeitos
 * ao estado da conexão: as Ferramentas expostas ficam inoperantes sem deixar de
 * estar permitidas (18, 7.4), as Concessões cuja Ferramenta obrigatória é dela
 * mudam de Disponibilidade (RN-HAB-18) e as Fontes de Conhecimento que a
 * referenciam passam a `com erro` (20.6). O diálogo mostra a mesma contagem que o
 * Registro de Atividade grava depois (`impactoDaIntegracao`). Quem age é
 * Administrador (B35): a recusa do domínio é a razão do item desligado.
 *
 * Duas entradas: `useIntegracoesMenu()` para uma lista (os diálogos uma vez,
 * itens por cartão) e `useIntegracaoMenu(integration)` para uma Integração só.
 * `aoConectar` avisa quem chama que a conexão foi aceita (a tela de
 * Configurações leva o foco ao ⋯ do cartão, onde o "Desconectar…" passa a morar).
 */

import { useState, type ReactNode } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { conectarIntegracao, desconectarIntegracao, impactoDaIntegracao, recusaDeAdministrarIntegracao, type ImpactoDaIntegracao } from "@n1/dominio/operations";
import type { Id, Integration } from "@n1/dominio/types";
import { motivoSemCodigo } from "@/features/shell/sem-codigo";
import { useAvisosSemCodigo } from "../avisos";
import { ConfirmDialog } from "@/features/shell/ui";

export interface ItemDoMenuDaIntegracao {
  readonly label: string;
  readonly onSelect: () => void;
  readonly destructive?: boolean;
  readonly disabledReason?: string;
}

/** O que quem usa o menu quer saber depois do gesto. */
export interface OpcoesDoMenuDaIntegracao {
  /** A conexão foi aceita (o diálogo fechou e a Integração passou a conectada). */
  readonly aoConectar?: (integrationId: Id) => void;
}

const contagem = (n: number, singular: string, plural: string): string => (n === 1 ? `1 ${singular}` : `${n} ${plural}`);

/** A frase do impacto de desconectar, para o diálogo e para o aviso — a mesma ordem do `detail` do Registro de Atividade. */
export function fraseDoImpacto(impacto: ImpactoDaIntegracao): string {
  return `${contagem(impacto.ferramentas.length, "Ferramenta fica inoperante", "Ferramentas ficam inoperantes")}; ${contagem(impacto.habilidades, "Habilidade fica indisponível", "Habilidades ficam indisponíveis")}; ${contagem(impacto.fontes.length, "Fonte de Conhecimento com erro", "Fontes de Conhecimento com erro")}.`;
}

/** O espelho de `fraseDoImpacto` ao conectar: uma frase só, no diálogo e no aviso do que voltou. */
export function fraseDoImpactoAoConectar(impacto: ImpactoDaIntegracao): string {
  return `${contagem(impacto.ferramentas.length, "Ferramenta volta a operar", "Ferramentas voltam a operar")}; ${contagem(impacto.habilidades, "Habilidade fica disponível de novo", "Habilidades ficam disponíveis de novo")}; ${contagem(impacto.fontes.length, "Fonte de Conhecimento volta a valer", "Fontes de Conhecimento voltam a valer")}.`;
}

/** O verbo do item e do diálogo: a Integração com erro se reconecta; a desconectada se conecta. */
const verboDeConectar = (integration: Integration): string => (integration.state === "comErro" ? "Reconectar" : "Conectar");

/**
 * Para uma lista de Integrações: `itensDe(integration)` monta o menu de cada
 * cartão e `dialogo` são os dois ConfirmDialog (conectar e desconectar), mais os
 * avisos do resultado, renderizados uma vez fora da lista.
 */
export function useIntegracoesMenu({ aoConectar }: OpcoesDoMenuDaIntegracao = {}): {
  readonly itensDe: (integration: Integration) => readonly ItemDoMenuDaIntegracao[];
  readonly dialogo: ReactNode;
} {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const { avisos, report } = useAvisosSemCodigo();
  const [conectando, setConectando] = useState<Id | null>(null);
  const [desconectando, setDesconectando] = useState<Id | null>(null);

  // WP6a (U-138): a recusa vai ao item do ⋯, ao botão à vista e ao confirmar desligado, sem o código da regra ("(B35)").
  const recusa = motivoSemCodigo(recusaDeAdministrarIntegracao(state, memberId));
  const aConectar = conectando ? state.integrations.find((i) => i.id === conectando) : undefined;
  const impactoAoConectar = aConectar ? impactoDaIntegracao(state, aConectar, "conectada") : undefined;
  const alvo = desconectando ? state.integrations.find((i) => i.id === desconectando) : undefined;
  const impacto = alvo ? impactoDaIntegracao(state, alvo, "desconectada") : undefined;

  const itensDe = (integration: Integration): readonly ItemDoMenuDaIntegracao[] => {
    if (integration.state === "conectada") {
      return [
        {
          label: "Desconectar…",
          destructive: true,
          onSelect: () => setDesconectando(integration.id),
          ...(recusa ? { disabledReason: recusa } : {}),
        },
      ];
    }
    return [
      {
        label: verboDeConectar(integration),
        onSelect: () => setConectando(integration.id),
        ...(recusa ? { disabledReason: recusa } : {}),
      },
    ];
  };

  const confirmarConexao = () => {
    if (!aConectar || !impactoAoConectar) return;
    const result = run((data, me) => conectarIntegracao(data, me, aConectar.id));
    setConectando(null);
    report(result, `Integração “${aConectar.name}” conectada: ${fraseDoImpactoAoConectar(impactoAoConectar)}`);
    if (result.ok) aoConectar?.(aConectar.id);
  };

  const confirmarDesconexao = () => {
    if (!alvo || !impacto) return;
    const result = run((data, me) => desconectarIntegracao(data, me, alvo.id));
    setDesconectando(null);
    report(result, `Integração “${alvo.name}” desconectada: ${fraseDoImpacto(impacto)}`);
  };

  const dialogo = (
    <>
      {avisos}
      <ConfirmDialog
        open={aConectar !== undefined}
        title={aConectar ? `${verboDeConectar(aConectar)} “${aConectar.name}”?` : "Conectar a Integração?"}
        description="A Integração passa a constar como conectada no N1, e você, como quem a configurou. A conta e a credencial do outro sistema não mudam por aqui."
        confirmLabel={aConectar ? verboDeConectar(aConectar) : "Conectar"}
        {...(recusa ? { confirmDisabledReason: recusa } : {})}
        onConfirm={confirmarConexao}
        onCancel={() => setConectando(null)}
      >
        {impactoAoConectar ? (
          <p className="app-base" style={{ color: "var(--texto)" }}>
            {fraseDoImpactoAoConectar(impactoAoConectar)}
          </p>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={alvo !== undefined}
        title={alvo ? `Desconectar “${alvo.name}”?` : "Desconectar Integração?"}
        description="As Ferramentas que ela expõe seguem permitidas aos Agentes e ficam inoperantes até reconectar; nada é retirado em silêncio."
        confirmLabel="Desconectar"
        destructive
        {...(recusa ? { confirmDisabledReason: recusa } : {})}
        onConfirm={confirmarDesconexao}
        onCancel={() => setDesconectando(null)}
      >
        {impacto ? (
          <div className="grid gap-2">
            <p className="app-base" style={{ color: "var(--texto)" }}>
              {fraseDoImpacto(impacto)}
            </p>
            {impacto.ferramentas.length > 0 ? (
              <p className="app-sm" style={{ color: "var(--texto-3)" }}>
                Ferramentas: {impacto.ferramentas.map((t) => t.name).join(", ")}.
              </p>
            ) : null}
            {impacto.fontes.length > 0 ? (
              <p className="app-sm" style={{ color: "var(--texto-3)" }}>
                Fontes: {impacto.fontes.map(({ colecao, fonte }) => `${fonte.name} (${colecao.name})`).join(", ")}.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );

  return { itensDe, dialogo };
}

/** Para uma Integração só: os itens do menu dela e os diálogos de conectar e desconectar. */
export function useIntegracaoMenu(
  integration: Integration,
  opcoes: OpcoesDoMenuDaIntegracao = {},
): {
  readonly itens: readonly ItemDoMenuDaIntegracao[];
  readonly dialogo: ReactNode;
} {
  const { itensDe, dialogo } = useIntegracoesMenu(opcoes);
  return { itens: itensDe(integration), dialogo };
}
