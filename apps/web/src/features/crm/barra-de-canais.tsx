"use client";

/**
 * A barra de Canais do fio da Conversa (pedido do dono, 2026-12-03): UM seletor por TIPO de Canal (WhatsApp,
 * Instagram, E-mail), no lugar da fileira de abas por Canal. Com vários WhatsApps conectados, a fileira repetia
 * "WhatsApp" em cada aba ("Igor Business · WhatsApp não oficial", "+1 555 … · WhatsApp oficial", e o resto no "Mais"),
 * e quem atendia não sabia por qual número estava falando.
 *
 * Cada seletor abre um menu com os Canais daquele tipo: o nome, o número (o @ no Instagram, o endereço no e-mail),
 * oficial ou não oficial, e o ponto da conexão (verde conectado, aviso com erro, apagado desconectado). O seletor do
 * Canal em que a Conversa está fica marcado: verde, com o número embaixo do nome do tipo, quando o Canal está
 * conectado; com a conexão caída o número sai na cor de aviso, e a linha de regra logo abaixo diz o que fazer.
 *
 * Quais Canais existem e quem alcança o Contato continua no domínio (`canaisDoFioNasTabelas`, D-14, com a ordem da
 * plataforma); agrupar por tipo é só desta tela. Escolher um Canal faz o que a aba fazia: troca de Canal (na Caixa,
 * de Conversa). O Canal que não serve agora fica no menu, desligado, dizendo por quê (§10).
 *
 * Não lidas (pedido do dono, 2026-12-04): a mesma pessoa pode ter escrito por mais de um Canal. O seletor do tipo em que
 * chegou Mensagem nova mostra o número ao lado do nome e o ícone acende na cor do Canal (as mesmas do cartão da Caixa);
 * no menu, cada Canal diz quantas faltam ler. A Conversa aberta não conta: abrir é ler.
 */

import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Canal } from "@n1/dominio/crm/canais";
import { ORDEM_DOS_TIPOS_NAS_TABELAS, rotuloDoCanalNasTabelas } from "@n1/dominio/crm/canais-de-resposta";
import { ROTULO_DO_TIPO_DE_CANAL } from "@n1/dominio/operations/canais";
import { PROVEDORES } from "@n1/dominio/provedores-de-canal";
import { COR_DO_CANAL, IconeDoCanal } from "@/features/crm/icone-do-canal";
import { ActionMenu, Icone, cn, type ItemDeMenu } from "@/features/shell/ui";

/** Um Canal no menu do tipo dele: as Conversas do Contato ali e, se ele não serve agora, o porquê. */
export interface OpcaoDaBarraDeCanais {
  readonly canal: Canal;
  readonly conversas: number;
  /** As Mensagens que faltam ler nas Conversas do Contato neste Canal, fora a Conversa aberta. */
  readonly naoLidas?: number;
  readonly motivo?: string;
}

const TEXTO_DA_CONEXAO: Record<Canal["conexao"], string> = {
  conectada: "conectado",
  com_erro: "com erro de conexão",
  desconectada: "desconectado",
};

const COR_DA_CONEXAO: Record<Canal["conexao"], string> = {
  conectada: "var(--sucesso)",
  com_erro: "var(--aviso)",
  desconectada: "var(--texto-4)",
};

const soDigitos = (texto: string): string => texto.replace(/\D/g, "");

/**
 * O identificador do Canal como se lê. No WhatsApp ele é gravado só com o "+" e os dígitos (`identificadorCanonico`):
 * o brasileiro ganha DDD e hífen (+55 11 98765-4321) e o americano o desenho de lá (+1 555 203-6473); o resto fica
 * como foi gravado. No Instagram, o @ na frente.
 */
export function identificadorDoCanalParaLer(canal: Pick<Canal, "tipo" | "identificadorExterno">): string {
  const bruto = canal.identificadorExterno.trim();
  if (canal.tipo === "instagram") return bruto.startsWith("@") ? bruto : `@${bruto}`;
  if (canal.tipo !== "whatsapp") return bruto;
  const digitos = soDigitos(bruto);
  if (digitos.startsWith("55") && (digitos.length === 12 || digitos.length === 13)) {
    const local = digitos.slice(4);
    return `+55 ${digitos.slice(2, 4)} ${local.slice(0, -4)}-${local.slice(-4)}`;
  }
  if (digitos.startsWith("1") && digitos.length === 11) return `+1 ${digitos.slice(1, 4)} ${digitos.slice(4, 7)}-${digitos.slice(7)}`;
  return bruto;
}

function PontoDaConexao({ cor }: { readonly cor: string }) {
  return <span aria-hidden="true" className="pilula-ponto" style={{ background: cor }} />;
}

/** O que cada Canal diz embaixo do nome no menu: o número (se o nome já não é ele), oficial ou não, a conexão caída. */
function detalheDoCanal({ canal, conversas, naoLidas = 0 }: OpcaoDaBarraDeCanais): string | undefined {
  const numero = identificadorDoCanalParaLer(canal);
  const nomeEhONumero = numero === canal.nome || (soDigitos(numero) !== "" && soDigitos(numero) === soDigitos(canal.nome));
  const partes = [
    nomeEhONumero ? undefined : numero,
    canal.tipo === "whatsapp" ? PROVEDORES[canal.provedor].selo : undefined,
    canal.conexao === "conectada" ? undefined : TEXTO_DA_CONEXAO[canal.conexao],
    conversas > 1 ? `${conversas} Conversas` : undefined,
    textoDasNaoLidas(naoLidas),
  ].filter((parte): parte is string => parte !== undefined);
  return partes.length > 0 ? partes.join(" · ") : undefined;
}

/** "1 não lida", "3 não lidas"; nada com zero. */
function textoDasNaoLidas(naoLidas: number): string | undefined {
  if (naoLidas <= 0) return undefined;
  return naoLidas === 1 ? "1 não lida" : `${naoLidas.toLocaleString("pt-BR")} não lidas`;
}

const CLASSE_DO_GATILHO = "seletor-de-canal flex items-center gap-1.5 rounded-[var(--r-controle)] px-2 py-1 text-left transition-colors";

function SeletorDoTipo({
  tipo,
  opcoes,
  ativoId,
  aoEscolher,
}: {
  readonly tipo: Canal["tipo"];
  readonly opcoes: readonly OpcaoDaBarraDeCanais[];
  readonly ativoId: string | undefined;
  readonly aoEscolher: (canalId: string) => void;
}) {
  const nomeDoTipo = ROTULO_DO_TIPO_DE_CANAL[tipo];
  const ativo = opcoes.find((opcao) => opcao.canal.id === ativoId)?.canal;
  // Nenhum Canal do tipo serve agora (o Contato não tem o Identificador, ou todos caíram): o seletor fica apagado, mas
  // abre, para o menu dizer o porquê de cada um.
  const semUso = ativo === undefined && opcoes.every((opcao) => opcao.motivo !== undefined);
  const conectado = ativo?.conexao === "conectada";
  const corDoAtivo = conectado ? "var(--sucesso)" : "var(--aviso)";
  const numeroDoAtivo = ativo ? identificadorDoCanalParaLer(ativo) : undefined;
  const naoLidasDoTipo = opcoes.reduce((soma, opcao) => soma + (opcao.naoLidas ?? 0), 0);
  const textoDoTipo = textoDasNaoLidas(naoLidasDoTipo);
  const cores = COR_DO_CANAL[tipo];

  const itens: ItemDeMenu[] = opcoes.map((opcao) => {
    const { canal, motivo } = opcao;
    const detalhe = detalheDoCanal(opcao);
    return {
      chave: canal.id,
      label: canal.nome,
      ...(detalhe !== undefined ? { detalhe } : {}),
      marca: <PontoDaConexao cor={COR_DA_CONEXAO[canal.conexao]} />,
      selecionado: canal.id === ativoId,
      // O Canal da Conversa aberta nunca se desliga: escolhê-lo só fecha o painel por cima do fio.
      ...(motivo !== undefined && canal.id !== ativoId ? { disabledReason: motivo } : {}),
      onSelect: () => aoEscolher(canal.id),
    };
  });

  const rotuloSemNaoLidas = ativo
    ? `${nomeDoTipo}: ${rotuloDoCanalNasTabelas(ativo)}, ${numeroDoAtivo}, ${TEXTO_DA_CONEXAO[ativo.conexao]}`
    : `${nomeDoTipo}: escolher o Canal`;
  const rotulo = textoDoTipo === undefined ? rotuloSemNaoLidas : `${rotuloSemNaoLidas}, ${textoDoTipo}`;
  const dica = ativo
    ? `${rotuloDoCanalNasTabelas(ativo)} · ${numeroDoAtivo} · ${TEXTO_DA_CONEXAO[ativo.conexao]}`
    : semUso
      ? opcoes[0]?.motivo
      : `Escolher um Canal de ${nomeDoTipo}`;

  return (
    <div
      data-seletor-de-canal={tipo}
      data-ativo={ativo ? "true" : undefined}
      data-conectado={ativo ? String(conectado) : undefined}
      data-nao-lidas={naoLidasDoTipo > 0 ? String(naoLidasDoTipo) : undefined}
    >
      <ActionMenu
        label={rotulo}
        {...(dica !== undefined ? { dica } : {})}
        alinhar="inicio"
        menuClassName="min-w-72"
        gatilhoClassName={cn(
          CLASSE_DO_GATILHO,
          ativo
            ? conectado
              ? "bg-[var(--sucesso-lavado)] text-[var(--texto)]"
              : "bg-[var(--superficie-2)] text-[var(--texto)]"
            : semUso
              ? "text-[var(--texto-4)] hover:bg-[var(--superficie-2)]"
              : "text-[var(--texto-3)] hover:bg-[var(--superficie-2)] hover:text-[var(--texto)]",
        )}
        trigger={
          <>
            <IconeDoCanal tipo={tipo} tamanho="xs" {...(naoLidasDoTipo > 0 ? { style: { color: cores.cor } } : {})} />
            <span className="flex min-w-0 flex-col items-start leading-tight">
              <span className="app-sm font-medium">{nomeDoTipo}</span>
              {ativo ? (
                <span className="app-xs app-numero flex items-center gap-1 whitespace-nowrap" style={{ color: corDoAtivo }}>
                  <PontoDaConexao cor={corDoAtivo} />
                  {numeroDoAtivo}
                </span>
              ) : null}
            </span>
            {naoLidasDoTipo > 0 ? (
              <span
                aria-hidden="true"
                className="app-xs app-numero rounded-full px-1.5 font-semibold"
                style={{ background: cores.lavado, color: cores.cor }}
              >
                {naoLidasDoTipo.toLocaleString("pt-BR")}
              </span>
            ) : null}
            <Icone de={ChevronDown} tamanho="xs" />
          </>
        }
        items={itens}
      />
    </div>
  );
}

export function BarraDeCanais({
  opcoes,
  ativoId,
  aoEscolher,
  depois,
  fim,
}: {
  /** Os Canais da barra, na ordem da plataforma (`canaisDoFioNasTabelas`). */
  readonly opcoes: readonly OpcaoDaBarraDeCanais[];
  /** O Canal da Conversa aberta. */
  readonly ativoId: string | undefined;
  readonly aoEscolher: (canalId: string) => void;
  /** O que segue os tipos na mesma fileira (a Reunião, que não é Canal). */
  readonly depois?: ReactNode;
  /** O que fica no canto direito (a Tarefa). */
  readonly fim?: ReactNode;
}) {
  const tipos = ORDEM_DOS_TIPOS_NAS_TABELAS.filter((tipo) => opcoes.some((opcao) => opcao.canal.tipo === tipo));
  return (
    <div
      role="group"
      aria-label="Canais de comunicação"
      data-barra-de-canais=""
      className="acoes-do-fio flex shrink-0 items-center gap-2 px-2 py-1"
      style={{ borderBottom: "1px solid var(--linha)" }}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
        {tipos.map((tipo) => (
          <SeletorDoTipo
            key={tipo}
            tipo={tipo}
            opcoes={opcoes.filter((opcao) => opcao.canal.tipo === tipo)}
            ativoId={ativoId}
            aoEscolher={aoEscolher}
          />
        ))}
        {depois}
      </div>
      {fim}
    </div>
  );
}
