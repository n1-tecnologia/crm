"use client";

/**
 * Personalizar: a barra de seções no topo e, embaixo, o inventário da
 * entidade (D2) — cada seção é A lista de Agentes, Habilidades, Automações,
 * Coleções, Integrações e Ferramentas. As listas antigas em `/ia/*`
 * redirecionam para cá; o Construtor de Agentes continua em `/ia/agentes`.
 *
 * WP6a (U-142): uma seção que não existe não cai no 404 padrão do Next (em
 * inglês, preto sobre o fundo escuro e sem saída): fica na casca de
 * Personalizar, diz que a seção não existe e leva à primeira.
 */

import { use } from "react";
import { PersonalizarShell } from "@/features/ia/personalizar/personalizar-shell";
import { SECOES, isSecao } from "@/features/ia/personalizar/secoes";
import {
  AgentesCatalogo,
  AutomacoesCatalogo,
  ConectoresCatalogo,
  ConhecimentoCatalogo,
  HabilidadesCatalogo,
  PluginsCatalogo,
} from "@/features/ia/personalizar/secoes-catalogo";
import { BotaoLink, CorpoDeTela, EmptyState } from "@/features/shell/ui";

export default function PersonalizarPage({ params }: { params: Promise<{ secao: string }> }) {
  const { secao } = use(params);
  if (!isSecao(secao)) {
    const primeira = SECOES[0];
    return (
      <PersonalizarShell secao={primeira?.id ?? "agente"} semSecaoAtiva>
        <CorpoDeTela>
          <EmptyState
            title="Esta seção de Personalizar não existe."
            hint="O endereço pode ter mudado. Escolha uma das seções acima."
            action={
              <BotaoLink href={`/ia/personalizar/${primeira?.id ?? "agente"}`} size="sm">
                Ir para {primeira?.rotulo ?? "Agentes"}
              </BotaoLink>
            }
          />
        </CorpoDeTela>
      </PersonalizarShell>
    );
  }

  const conteudo =
    secao === "agente" ? (
      <AgentesCatalogo />
    ) : secao === "habilidades" ? (
      <HabilidadesCatalogo />
    ) : secao === "automacao" ? (
      <AutomacoesCatalogo />
    ) : secao === "conhecimento" ? (
      <ConhecimentoCatalogo />
    ) : secao === "conectores" ? (
      <ConectoresCatalogo />
    ) : (
      <PluginsCatalogo />
    );

  return <PersonalizarShell secao={secao}>{conteudo}</PersonalizarShell>;
}
