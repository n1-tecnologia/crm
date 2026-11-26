/**
 * Terceira passada · P3-1 (U-142) — o provedor de Canal que não existe
 * (`/crm/caixa-de-entrada/configuracoes/canais/conectar/<slug>`). A página do
 * segmento valida o slug (`ehProvedorDeCanal`) e chama `notFound()`; sem este
 * arquivo valia o não encontrado genérico da casca ("Esta página não existe.",
 * "Ir para o Início"), sem trilha, sem dizer que o provedor não existe nem quais
 * existem. No Next 16 o `not-found.tsx` do segmento envolve a página dele (fica
 * entre o `loading` e o `page`), então o `notFound()` cai aqui.
 *
 * Server Component, sem estado: as frases vêm da tabela de provedores do
 * domínio. O arquivo não recebe `params` (a convenção do Next), então a frase não
 * repete o slug digitado.
 */

import Link from "next/link";
import { PROVEDORES, PROVEDORES_DE_CANAL } from "@n1/dominio/provedores-de-canal";
import { BotaoLink, CorpoDeTela, EmptyState, PageHeader } from "@/features/shell/ui";

const CONFIGURACOES_DA_CAIXA = "/crm/caixa-de-entrada/configuracoes";
const CONECTAR_CANAL = `${CONFIGURACOES_DA_CAIXA}/canais/conectar`;

/** "WhatsApp oficial, WhatsApp não oficial, Instagram e E-mail": os provedores na ordem dos cartões da conexão. */
const PROVEDORES_DISPONIVEIS = new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(
  PROVEDORES_DE_CANAL.map((provedor) => PROVEDORES[provedor].rotulo),
);

export default function ProvedorNaoSuportado() {
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <>
            <Link href="/crm/caixa-de-entrada" className="hover:underline">
              Caixa de Entrada
            </Link>
            {" › "}
            <Link href={CONFIGURACOES_DA_CAIXA} className="hover:underline">
              Configurações
            </Link>
            {" › "}
            <Link href={CONECTAR_CANAL} className="hover:underline">
              Conectar Canal
            </Link>
          </>
        }
        title="Provedor não suportado"
      />
      <CorpoDeTela>
        <EmptyState
          title="Não há como conectar um Canal por este provedor."
          hint={`Os provedores disponíveis são ${PROVEDORES_DISPONIVEIS}.`}
          action={
            <BotaoLink href={CONECTAR_CANAL} size="sm">
              Ver os provedores
            </BotaoLink>
          }
        />
      </CorpoDeTela>
    </div>
  );
}
