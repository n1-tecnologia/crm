"use client";

/**
 * T22 — Configurações da Caixa de Entrada.
 *
 * B11 — there is exactly one Inbox per workspace. This screen configures IT,
 * plus the Channels and Queues that feed it; it never creates a second inbox.
 * Canais e Filas são recortes da Caixa, não caixas separadas — por isso os
 * dois grupos vivem nesta tela, abaixo dela.
 *
 * Os Canais vêm de `plataforma.canais` (`useCanais`, ativos e arquivados) e a
 * quantidade de Conversas de cada Fila é o `total` de `GET /conversas?filaId=`.
 * A Caixa e as Filas em si são configuração do Espaço e seguem no store.
 *
 * Segunda passada (U-108): o cartão do Canal diz a conta (o número, o @ ou o e-mail, `contaDoCanal`), sem o selo
 * "cadastrado" (todo Canal é cadastrado: não distinguia nada, e a dica citava a migração); os arquivados moram numa
 * seção recolhida no fim, e não na grade dos ativos; "com erro" é vermelho e "desconectada" é aviso (o laranja servia a
 * não oficial, erro, desconectada e arquivado ao mesmo tempo). Os números concordam ("1 Canal", "2 Filas").
 */

import Link from "next/link";
import { useCanais } from "@/dados/crm/canais";
import { useConversas } from "@/dados/crm/conversas";
import { usePodeNoCrm } from "@/dados/crm/sessao";
import { useData } from "@/dados/store";
import type { Canal } from "@n1/dominio/crm/canais";
import { capacidadesDoCanal } from "@n1/dominio/crm/capacidades";
import { PROVEDORES } from "@n1/dominio/provedores-de-canal";
import { contaDoCanal, nomeEhONumero } from "@/features/crm/conta-do-canal";
import { marcarSeMuda } from "@/features/shell/navegacao";
import { MarcaDeConexaoSimulada, SeloDoProvedor } from "@/features/crm/selo-do-provedor";
import { CHANNEL_TYPE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { Button, CorpoDeTela, EmptyState, motivoSemCodigo, PageHeader, Painel, Section, StateSeal, TextoTruncado } from "@/features/shell/ui";

const DISTRIBUTION_LABEL: Record<string, string> = {
  herdarDaCaixa: "herda da Caixa",
  manual: "manual",
  rodizio: "rodízio",
  menorCarga: "menor carga",
};

const CONNECTION_LABEL: Record<string, string> = {
  conectada: "conectada",
  desconectada: "desconectada",
  com_erro: "com erro",
};

const WEEK_DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** A cor do estado da conexão no cartão: erro em vermelho, desconectada em aviso; conectada não pinta. */
const COR_DA_CONEXAO: Record<string, string | undefined> = { conectada: undefined, desconectada: "var(--aviso)", com_erro: "var(--erro)" };

export default function ConfiguracoesDaCaixaPage() {
  const state = useData((data) => data);
  // "1 Canal", "3 Canais", "1.234 Conversas": a contagem pt-BR da casca, presa ao Locale do Espaço (U-064).
  const fmt = useFormat();
  const { inbox, queues } = state;
  // Ativos e arquivados: o arquivado continua visível (e abre a ficha) como no modelo antigo.
  const ativos = useCanais({ estado: "ativo", limite: 100 });
  const arquivados = useCanais({ estado: "arquivado", limite: 100 });
  const channels: readonly Canal[] = [...(ativos.data?.itens ?? []), ...(arquivados.data?.itens ?? [])];
  const canaisAtivos = ativos.data?.itens ?? [];
  const canaisArquivados = arquivados.data?.itens ?? [];
  const canaisProntos = ativos.data !== undefined && arquivados.data !== undefined;
  const falhaDosCanais = ativos.error ?? arquivados.error;
  const owner = state.members.find((m) => m.id === inbox.defaultContactOwnerMemberId);
  const permissaoParaConectar = motivoSemCodigo(usePodeNoCrm("criar", "canal"));
  const botaoConectar =
    permissaoParaConectar === undefined ? (
      <Link href="/crm/caixa-de-entrada/configuracoes/canais/conectar" className="btn btn-solido btn-sm alvo-toque">
        Conectar Canal
      </Link>
    ) : (
      <Button variant="primary" size="sm" disabled disabledReason={permissaoParaConectar}>
        Conectar Canal
      </Button>
    );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/crm/caixa-de-entrada" className="hover:underline">
            Caixa de Entrada
          </Link>
        }
        title="Configurações da Caixa de Entrada"
        meta={`${canaisProntos ? `${fmt.contagem(channels.length, "Canal", "Canais")} · ` : ""}${fmt.contagem(queues.length, "Fila", "Filas")}`}
      />

      <CorpoDeTela>
        <Section title="Caixa">
          <Painel className="p-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              <Row label="Prazo de reabertura">
                {inbox.reopenWindowHours} h: uma Mensagem recebida dentro dele reabre a mesma Conversa; fora, cria uma
                nova.
              </Row>
              <Row label="Distribuição padrão">{DISTRIBUTION_LABEL[inbox.defaultDistribution]}</Row>
              <Row label="Proprietário padrão de Contato">{owner?.displayName ?? "não definido"}</Row>
              <Row label="Horário de atendimento">
                {inbox.businessHours ? formatHours(inbox.businessHours.days) : "sem horário definido"}
              </Row>
            </dl>
          </Painel>
        </Section>

        <Section title="Canais" {...(canaisProntos ? { count: channels.length } : {})} action={botaoConectar}>
          {!canaisProntos ? (
            falhaDosCanais ? (
              <EmptyState title="Não foi possível carregar os Canais." hint={falhaDosCanais.message} />
            ) : (
              <p role="status" className="app-meta px-1">
                Carregando os Canais…
              </p>
            )
          ) : channels.length === 0 ? (
            <EmptyState
              title="Nenhum Canal configurado."
              hint="Sem Canal não há Conversa: é por ele que a Mensagem entra e sai."
              action={botaoConectar}
            />
          ) : (
            <>
              {canaisAtivos.length > 0 ? (
                <ul className="grade-solta sm:grid-cols-2">
                  {canaisAtivos.map((channel) => (
                    <CartaoDoCanal key={channel.id} channel={channel} fila={queues.find((q) => q.id === channel.filaPadraoId)?.name} />
                  ))}
                </ul>
              ) : (
                <p className="app-meta px-1">Nenhum Canal ativo: os Canais desta Caixa estão arquivados.</p>
              )}
              {canaisArquivados.length > 0 ? (
                <details className="mt-3" data-canais-arquivados="true">
                  <summary className="app-meta cursor-pointer">{`Canais arquivados (${fmt.number(canaisArquivados.length)})`}</summary>
                  <ul className="grade-solta mt-2 sm:grid-cols-2">
                    {canaisArquivados.map((channel) => (
                      <CartaoDoCanal key={channel.id} channel={channel} fila={queues.find((q) => q.id === channel.filaPadraoId)?.name} />
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          )}
        </Section>

        <Section title="Filas" count={queues.length}>
          {queues.length === 0 ? (
            <EmptyState
              title="Nenhuma Fila."
              hint="A Fila é a única origem de permissão por referência operacional: sem ela, o acesso vem só do Papel."
            />
          ) : (
            <ul className="grade-solta sm:grid-cols-2">
              {queues.map((queue) => {
                const eligible = queue.eligibleMemberIds.length;
                const teams = queue.eligibleTeamIds.length;
                return (
                  <li key={queue.id}>
                    <Link
                      href={`/crm/caixa-de-entrada/configuracoes/filas/${queue.id}`}
                      onNavigate={() => marcarSeMuda(`/crm/caixa-de-entrada/configuracoes/filas/${queue.id}`)}
                      className="item-solto h-full"
                      data-bloco="true"
                    >
                      <p className="flex items-start justify-between gap-2">
                        <span className="app-md" style={{ color: "var(--texto)" }}>
                          {queue.name}
                        </span>
                        <StateSeal state={queue.lifecycle} genero="feminino" />
                      </p>
                      {queue.description ? <p className="app-meta mt-1">{queue.description}</p> : null}
                      <p className="app-meta mt-2">
                        distribuição {DISTRIBUTION_LABEL[queue.distribution]} · {fmt.contagem(eligible, "Membro", "Membros")} e{" "}
                        {fmt.contagem(teams, "Equipe", "Equipes")} elegíveis · <CargaDaFila filaId={queue.id} />
                      </p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </CorpoDeTela>
    </div>
  );
}

/** O lugar do número quando a leitura das Conversas falhou (a api fora, a rede caída). Não é exportado: `page.tsx` só exporta a página. */
const CONVERSAS_INDISPONIVEIS = "Conversas indisponíveis agora";

/**
 * As Conversas ativas da Fila: o `total` da api (uma linha pedida basta), não o tamanho de uma página. A leitura que
 * falhou diz que falhou: com a api fora, "carregando" ficava para sempre (um falso carregando).
 */
function CargaDaFila({ filaId }: { readonly filaId: string }) {
  const fmt = useFormat();
  const conversas = useConversas({ filaId, limite: 1 });
  const total = conversas.data?.total;
  if (total !== undefined) return <>{fmt.contagem(total, "Conversa", "Conversas")}</>;
  return <>{conversas.error ? CONVERSAS_INDISPONIVEIS : "carregando as Conversas"}</>;
}

/**
 * O cartão de um Canal: o nome, a conta (U-108: três "Instagram ensaio" iguais ficavam indistinguíveis), o provedor e
 * a conexão em cores distintas, a janela e a Fila. O nome e a conta cortam com o texto inteiro no `title`.
 *
 * Terceira passada · P3-3 (U-108): o ARQUIVADO (que só mora na seção "Canais arquivados") não repete o selo
 * "arquivado" nem a conexão "desconectada" que a seção já diz: a linha do provedor diz quando ele foi arquivado (data
 * e hora, o que separa dois arquivados de mesmo nome e conta). O cartão ativo fica como estava.
 */
function CartaoDoCanal({ channel, fila }: { readonly channel: Canal; readonly fila: string | undefined }) {
  const fmt = useFormat();
  const capabilities = capacidadesDoCanal({ channelType: channel.tipo, provider: channel.provedor });
  const conta = contaDoCanal(channel);
  const cor = COR_DA_CONEXAO[channel.conexao];
  const arquivado = channel.estado === "arquivado";
  return (
    <li>
      <Link
        href={`/crm/caixa-de-entrada/configuracoes/canais/${channel.id}`}
        // U-095: abrir o Canal marca a navegação (a barra de rota acende enquanto a ficha carrega).
        onNavigate={() => marcarSeMuda(`/crm/caixa-de-entrada/configuracoes/canais/${channel.id}`)}
        className="item-solto h-full"
        data-bloco="true"
      >
        <p className="flex items-start justify-between gap-2">
          <TextoTruncado className="app-md min-w-0" style={{ color: "var(--texto)" }}>
            {channel.nome}
          </TextoTruncado>
          <span className="flex shrink-0 items-center gap-1">
            <SeloDoProvedor canal={channel} />
            <MarcaDeConexaoSimulada canal={channel} />
            {arquivado ? null : <StateSeal state={channel.estado} genero="masculino" />}
          </span>
        </p>
        {/* O Canal chamado pelo próprio número já o diz no nome: a linha da conta não o repete (U-128). */}
        {channel.tipo === "whatsapp" && nomeEhONumero(channel.nome, conta.valor) ? null : (
          <TextoTruncado className="app-meta mt-1 block" titulo={`${conta.rotulo}: ${conta.valor}`}>
            {conta.valor}
          </TextoTruncado>
        )}
        <p className="app-meta mt-1">
          {PROVEDORES[channel.provedor]?.rotulo ?? CHANNEL_TYPE_LABEL[channel.tipo] ?? channel.tipo} ·{" "}
          {arquivado ? (
            // Sem a data (um Canal arquivado antes de a api guardá-la), só "arquivado": nunca uma data inventada.
            <span>{channel.arquivadoEm ? `arquivado em ${fmt.instant(channel.arquivadoEm)}` : "arquivado"}</span>
          ) : (
            <span style={cor ? { color: cor } : undefined}>{CONNECTION_LABEL[channel.conexao]}</span>
          )}
        </p>
        <p className="app-meta mt-2">
          {/*
            U-064: a Fila com maiúscula (o glossário); sem ela, "sem Fila", a frase da Caixa no meio da linha. Sem janela,
            "sem janela de resposta", no molde da ficha do Canal e da Conversa de Grupo ("sem janela"), e sem dois-pontos
            no meio de uma linha que o "·" separa.
          */}
          {capabilities.responseWindowHours === undefined ? "sem janela de resposta" : `janela de ${capabilities.responseWindowHours} h`} ·{" "}
          {fila ? `Fila ${fila}` : "sem Fila"}
        </p>
      </Link>
    </li>
  );
}

function Row({ label, children }: { readonly label: string; readonly children: React.ReactNode }) {
  return (
    <div>
      <dt className="app-meta">{label}</dt>
      <dd className="app-base mt-0.5" style={{ color: "var(--texto)" }}>
        {children}
      </dd>
    </div>
  );
}

function formatHours(
  days: ReadonlyArray<{ readonly weekDay: number; readonly from: string; readonly to: string }>,
): string {
  if (days.length === 0) return "sem horário definido";
  return days.map((day) => `${WEEK_DAYS[day.weekDay]} ${day.from}–${day.to}`).join(", ");
}
