"use client";

/**
 * T23 — Canal.
 *
 * Documento 14, 7.1 — the capabilities come from the CHANNEL TYPE and are shown
 * as read-only: neither this Channel nor a Conversation may redefine them
 * (RN-CXE-05).
 *
 * C36 — da configuração, o SETOR (a Fila padrão) e a ORIGEM padrão se editam
 * aqui, por quem administra o Espaço de Trabalho (B35); o resto do painel
 * continua só leitura. São os mesmos dois campos que a página de conexão
 * pergunta.
 *
 * O Canal vem de `GET /canais/:id` (`useCanal`, tabela `plataforma.canais`, 008) e
 * grava por REST: `PATCH /canais/:id` para Setor e Origem, e `POST /canais/:id/…`
 * para simular a conexão, desconectar e arquivar. A permissão vem de
 * `usePodeNoCrm(<ação>, "canal")`, a mesma `podeNoCrm` que a api aplica — a
 * tela só ESCONDE o botão, quem barra é o servidor (403). Depois de cada
 * escrita, `rehidratar()` atualiza o espelho do Canal em `GET /estado`, de que o
 * fio da Conversa ainda depende. Fila, Origem e Membros são configuração do
 * Espaço e continuam do store. As Conversas do Canal contam por
 * `GET /conversas?canalId=` (o `total` da api, não o tamanho da página).
 *
 * Um id que a api não conhece (404) mostra "Canal não encontrado." O Canal do
 * seed (demo) não tem mais ficha: a configuração dele pela operação antiga saiu
 * (D-15-12).
 *
 * D-08 — "Simular conexão" liga o Canal sem provedor real e o MARCA como
 * simulado: a marca "conexão simulada" no cabeçalho e a faixa de aviso dizem que
 * nenhuma Mensagem sai da plataforma (T-08-36). Desconectar apaga a marca.
 * CR-01 (16-17): o Canal ligado a um provedor real não volta a simulado; reconectar é pelo provedor
 * (`podeSimularConexao`, com `ligadoAoProvedor` vindo de `GET /canais/:id`).
 *
 * Sessão 8 — o Canal do Instagram conecta DE VERDADE: "Conectar com o Instagram"
 * pede à api a URL do login do Instagram e leva o navegador para lá; a volta cai
 * em `canais/instagram/retorno`, que conclui e reabre esta ficha. Para ele não há
 * "Simular conexão". Conectado, a ficha mostra a conta (@, nome e foto, lidos da
 * Meta pela api). Desconectar apaga o token.
 *
 * Sessão 4 — o WhatsApp não oficial conecta DE VERDADE: "Conectar" ("Reconectar" num Canal com erro) abre o painel do QR
 * code (`PainelDoQrCode`), que pede o QR à api e relê o Canal até a Evolution confirmar. "Simular conexão" só aparece
 * quando o servidor a permite (`simulacaoPermitida`, 4.3.4: desenvolvimento e homologação, nunca produção). A página de
 * conectar leva para cá com `?conectar=1` depois de criar o Canal: o painel abre sozinho e o endereço é limpo.
 *
 * Sessão 7 — o WhatsApp oficial (Cloud API) conecta DE VERDADE pelo token: "Conectar" ("Reconectar" num Canal com erro) abre o
 * painel do token (`PainelDoTokenDoWhatsApp`), onde se cola o ID do número, o ID da conta do WhatsApp Business e o token do
 * usuário do sistema da Meta; a api confere o número, guarda o token cifrado e conecta o Canal. Conectado, a ficha mostra o
 * número e a conta lidos da api (`useNumeroDoWhatsAppOficial`): o token nunca volta. Desconectar apaga o token guardado.
 * Fase 17 — o e-mail conecta DE VERDADE pela ficha: "Conectar" abre o painel do e-mail (`PainelDoEmail`), com "Entrar com o Google",
 * "Entrar com a Microsoft" (só quando o servidor oferece) e "Outro servidor" (usuário e senha ou senha de app). Conectado, a ficha
 * mostra o endereço e o jeito de entrar; caído, o motivo da queda e "Entrar de novo" (`ContaDoEmailNaFicha`). A senha nunca volta.
 * A seção "Mensagens de modelo" lista os modelos que a Meta aprovou para o Canal (`useModelosDoCanal`), com o estado, o motivo
 * da rejeição e o que o CRM ainda não envia; "Sincronizar com a Meta" (só para quem pode conectar o Canal) relê a lista.
 *
 * SEGUNDA PASSADA (U-092, U-118, U-119, U-128):
 * - Desconectar e Arquivar moram no ⋯ "Ações de {Canal}" do cabeçalho (Arquivar no fim, em vermelho, com a confirmação); a
 *   seção Conexão tem só o botão de conectar do provedor (e o "Simular conexão", onde o servidor deixa), com a frase do que
 *   ele abre ao lado e só quando ele existe;
 * - os dados do Canal ocupam a coluna larga (eram um painel de 22rem que cortava e-mails), as capacidades ficam ao lado, e
 *   há a reserva do robô no pé; a seção de modelos só existe no WhatsApp oficial;
 * - a conta aparece uma vez, no formato de exibição (`contaDoCanal`), e os identificadores crus em "Detalhes técnicos",
 *   recolhidos; o selo "cadastrado" saiu, e os selos saíram de dentro do título (moram na faixa de baixo);
 * - o modelo aprovado que o CRM não envia leva o selo "Não enviável pelo CRM", os enviáveis vêm primeiro e o topo diz quantos são;
 * - saíram a frase de arquitetura ("rastreabilidade, não governança") e o código "(D-02)".
 *
 * TERCEIRA PASSADA · P3-1 (r2-crm-1-01, U-080, U-019):
 * - a faixa de baixo do cabeçalho só existe quando há o que pedir atenção (o Canal fora de ativo, a conexão simulada,
 *   com erro ou desconectada): o selo do provedor saiu dela e mora só na linha Provedor, e lá só quando acrescenta ao
 *   rótulo ("IMAP/SMTP" no E-mail, "oficial" no Instagram; "WhatsApp oficial" e "WhatsApp não oficial" já o dizem);
 * - Setor (Fila padrão) e Origem padrão se chamam pelo rótulo da linha (`Select.nomeAcessivel`), não pelo valor;
 * - sem a ficha (carregando, não encontrado, falha), o cabeçalho tem a mesma trilha, e o não encontrado leva de volta
 *   às Configurações da Caixa.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import {
  arquivarCanal,
  autorizarInstagram,
  desconectarCanal,
  editarCanal,
  simularConexaoDoCanal,
  useCanal,
  useContaDoEmail,
  useContaDoInstagram,
  useNumeroDoWhatsAppOficial,
} from "@/dados/crm/canais";
import { useConversas } from "@/dados/crm/conversas";
import { PROVEDOR_COM_MODELOS, sincronizarModelosDoCanal, useModelosDoCanal } from "@/dados/crm/modelos";
import { MEMBRO_NAO_ENCONTRADO, usePodeNoCrm } from "@/dados/crm/sessao";
import { useData, useRehidratar } from "@/dados/store";
import { FRASE_DO_CANAL_REAL, podeConectarPorQrCode, podeSimularConexao, type CanalNaFicha } from "@n1/dominio/crm/canais";
import { capacidadesDoCanal, type ForaDaJanela } from "@n1/dominio/crm/capacidades";
import type { EstadoDeModelo, ModeloNaLista } from "@n1/dominio/crm/modelos";
import { PROVEDORES } from "@n1/dominio/provedores-de-canal";
import { contaDoCanal, nomeEhONumero, numeroDeExibicao } from "@/features/crm/conta-do-canal";
import { irParaForaDoApp } from "@/features/crm/ir-para-fora";
import { ContaDoEmailNaFicha, PainelDoEmail } from "@/features/crm/painel-do-email";
import { PainelDoQrCode } from "@/features/crm/painel-do-qrcode";
import { PainelDoTokenDoWhatsApp } from "@/features/crm/painel-do-token";
import { MarcaDeConexaoSimulada, SeloDoProvedor } from "@/features/crm/selo-do-provedor";
import { CHANNEL_TYPE_LABEL, IDENTIFIER_TYPE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  AcoesDoCabecalho,
  AvisosFlutuantes,
  BotaoLink,
  Button,
  ConditionMarker,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  motivoSemCodigo,
  PageHeader,
  Pilula,
  RecordPanel,
  RecordRow,
  ReservaFixaDoRobo,
  Section,
  Select,
  StateSeal,
  TextoTruncado,
  Toast,
  concordar,
} from "@/features/shell/ui";

/** O que acontece depois da janela de resposta, como a ficha diz. */
const FORA_DA_JANELA: Readonly<Record<ForaDaJanela, { readonly linha: string; readonly modelos: string }>> = {
  livre: { linha: "envio livre", modelos: "Este tipo de Canal não exige modelo para enviar." },
  soModelo: {
    linha: "só Mensagem de modelo aprovada",
    modelos: "Sem um modelo aprovado, não é possível escrever fora da janela de resposta.",
  },
  bloqueado: {
    linha: "só o Contato reabre a Conversa",
    modelos: "O Instagram não tem Mensagem de modelo: depois da janela, só o Contato reabre a Conversa escrevendo de novo.",
  },
};

// U-064: "chat" não é palavra do CRM (o glossário a tira da Conversa; "Chat" é a Sessão de Chat da IA).
const AVISO_DA_SIMULACAO =
  "Conexão simulada: o Canal aparece conectado para testar as Conversas, mas nenhuma Mensagem sai da plataforma.";

/** As Configurações da Caixa de Entrada: o fim da trilha e a volta do Canal não encontrado. */
const CONFIGURACOES_DA_CAIXA = "/crm/caixa-de-entrada/configuracoes";

/**
 * A trilha do cabeçalho: Caixa de Entrada › Configurações. A mesma na ficha e, desde a Terceira passada · P3-1 (U-019),
 * nos estados sem ficha (carregando, não encontrado, falha): o Canal que não abre não deixa a pessoa sem caminho.
 */
function TrilhaDoCanal() {
  return (
    <>
      <Link href="/crm/caixa-de-entrada" className="hover:underline">
        Caixa de Entrada
      </Link>
      {" › "}
      <Link href={CONFIGURACOES_DA_CAIXA} className="hover:underline">
        Configurações
      </Link>
    </>
  );
}

export default function CanalPage({ params }: { params: Promise<{ canal: string }> }) {
  const { canal: id } = use(params);
  const canal = useCanal(id);

  if (canal.data === undefined) {
    // Carregando: nem "não encontrado" nem a ficha. O 404 (ou qualquer recusa) vem em `error`.
    if (canal.error === undefined) {
      return (
        <div className="flex h-full flex-col">
          <PageHeader path={<TrilhaDoCanal />} title="Canal" />
          <CorpoDeTela>
            <p role="status" className="app-base px-1" style={{ color: "var(--texto-3)" }}>
              Carregando o Canal…
            </p>
          </CorpoDeTela>
        </div>
      );
    }
    const naoEncontrado = canal.error instanceof ErroDeApi && canal.error.status === 404;
    return (
      <div className="flex h-full flex-col">
        <PageHeader path={<TrilhaDoCanal />} title={naoEncontrado ? "Canal não encontrado" : "Canal"} />
        <CorpoDeTela>
          <EmptyState
            title={naoEncontrado ? "Canal não encontrado." : "Não foi possível abrir o Canal."}
            hint={naoEncontrado ? "Ele pode ter sido removido do Espaço de Trabalho." : canal.error.message}
            // Terceira passada · P3-1 (U-019): com saída, como o Negócio e o Funil não encontrados.
            {...(naoEncontrado
              ? {
                  action: (
                    <BotaoLink href={CONFIGURACOES_DA_CAIXA} size="sm">
                      Voltar para Configurações
                    </BotaoLink>
                  ),
                }
              : {})}
          />
        </CorpoDeTela>
      </div>
    );
  }

  return <FichaDoCanal channel={canal.data} />;
}

function FichaDoCanal({ channel }: { readonly channel: CanalNaFicha }) {
  const state = useData((data) => data);
  const fmt = useFormat();
  const rehidratar = useRehidratar();
  const [aviso, setAviso] = useState<{ readonly texto: string; readonly erro: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [arquivando, setArquivando] = useState(false);
  const [qrAberto, setQrAberto] = useState(false);
  const [tokenAberto, setTokenAberto] = useState(false);
  const [emailAberto, setEmailAberto] = useState(false);
  // Os motivos do Papel saem sem o código de regra ("(B35)"): é vocabulário de quem escreveu a regra.
  const recusaDeEditar = motivoSemCodigo(usePodeNoCrm("editar", "canal"));
  const recusaDeSimular = motivoSemCodigo(usePodeNoCrm("simular_conexao", "canal"));
  const recusaDeConectar = motivoSemCodigo(usePodeNoCrm("conectar", "canal"));
  // Sessão 4: o WhatsApp não oficial conecta lendo um QR code (pela Evolution), não pela simulação.
  const conectaPorQr = podeConectarPorQrCode(channel) && recusaDeConectar === undefined;
  const abrirQrCode = useCallback(() => setQrAberto(true), []);
  const fecharQrCode = useCallback(() => setQrAberto(false), []);
  // O Canal confirmou: o espelho do store acompanha, como depois de qualquer escrita de conexão.
  const aoConectarPorQr = useCallback(() => void rehidratar(), [rehidratar]);
  // Sessão 8: o Instagram conecta pelo login de verdade, não pela simulação.
  const ehInstagram = channel.provedor === "instagram-graph";
  const conectadoDeVerdade = channel.conexao === "conectada" && !channel.conexaoSimulada;
  const recusaDeDesconectar = motivoSemCodigo(usePodeNoCrm("desconectar", "canal"));
  const recusaDeArquivar = motivoSemCodigo(usePodeNoCrm("arquivar", "canal"));
  // Sessão 7: o WhatsApp oficial conecta colando o ID do número, o ID da conta e o token (painel do token), não por QR code.
  const ehWhatsAppOficial = channel.provedor === "whatsapp-cloud";
  const conectaPorToken = ehWhatsAppOficial && channel.estado === "ativo" && !conectadoDeVerdade && recusaDeConectar === undefined;
  const abrirToken = useCallback(() => setTokenAberto(true), []);
  const fecharToken = useCallback(() => setTokenAberto(false), []);
  // A api confirmou: o espelho do Canal acompanha e a ficha diz que conectou (o painel fecha em seguida).
  const aoConectarPorToken = useCallback(() => {
    void rehidratar();
    setAviso({ texto: "WhatsApp oficial conectado.", erro: false });
  }, [rehidratar]);
  // Fase 17: o e-mail conecta pelo painel dos três caminhos. Com a caixa caída (a conta segue guardada), a linha da conta já
  // oferece "Entrar de novo": o "Conectar" do topo não repete o botão.
  const ehEmail = channel.provedor === "email-imap-smtp";
  const contaDoEmail = useContaDoEmail(channel.id, { pausado: !ehEmail });
  const emailCaido = ehEmail && channel.conexao !== "conectada" && (contaDoEmail.data?.conta ?? null) !== null;
  const conectaPorEmail = ehEmail && channel.estado === "ativo" && !conectadoDeVerdade && recusaDeConectar === undefined;
  const abrirEmail = useCallback(() => setEmailAberto(true), []);
  const fecharEmail = useCallback(() => setEmailAberto(false), []);
  const aoConectarPorEmail = useCallback(() => {
    void rehidratar();
    setAviso({ texto: "Caixa de e-mail conectada.", erro: false });
  }, [rehidratar]);
  // O número é o `total` da api; a página (limite 20) só existe para a conta ser barata.
  const conversas = useConversas({ canalId: channel.id, limite: 20 });
  const totalDeConversas = conversas.data?.total;
  // A capacidade é do tipo, ajustada pelo provedor onde ele difere (D-02).
  const capabilities = capacidadesDoCanal({ channelType: channel.tipo, provider: channel.provedor });
  const queue = state.queues.find((q) => q.id === channel.filaPadraoId);
  const configuredBy = state.members.find((m) => m.id === channel.configuradoPor);
  const contactOwner = state.members.find((m) => m.id === channel.proprietarioPadraoId);
  const origin = state.catalog.find((item) => item.id === channel.origemPadraoId);
  const recusaDeConfigurar = recusaDeEditar ?? (channel.estado === "arquivado" ? "Um Canal arquivado não se configura." : undefined);
  const configurar = (patch: { readonly fila?: string | null; readonly origem?: string | null }, mensagem: string) =>
    executar(
      () =>
        editarCanal(channel.id, {
          ...(patch.fila !== undefined ? { filaPadraoId: patch.fila } : {}),
          ...(patch.origem !== undefined ? { origemPadraoId: patch.origem } : {}),
        }),
      mensagem,
    );
  /** Uma escrita REST do Canal: re-hidrata no sucesso, mostra a frase da api na recusa. */
  const executar = async (escrita: () => Promise<unknown>, mensagem: string) => {
    setOcupado(true);
    try {
      await escrita();
      await rehidratar();
      setAviso({ texto: mensagem, erro: false });
    } catch (falha) {
      setAviso({ texto: falha instanceof ErroDeApi ? falha.message : "Não foi possível concluir. Tente de novo.", erro: true });
    } finally {
      setOcupado(false);
    }
  };

  /** Leva o navegador ao login do Instagram; só volta para cá pela página de retorno. */
  const conectarInstagram = async () => {
    setOcupado(true);
    try {
      irParaForaDoApp(await autorizarInstagram(channel.id));
    } catch (falha) {
      setAviso({ texto: falha instanceof ErroDeApi ? falha.message : "Não foi possível abrir o login do Instagram. Tente de novo.", erro: true });
      setOcupado(false);
    }
  };

  const channelType = CHANNEL_TYPE_LABEL[channel.tipo] ?? channel.tipo;
  const provedor = channel.provedor;
  const rotuloDoProvedor = PROVEDORES[provedor]?.rotulo ?? channelType;
  const resolvedIdentifiers = capabilities.resolvesIdentifierTypes
    .map((type) => IDENTIFIER_TYPE_LABEL[type] ?? type)
    .join(", ");
  const deliveryStatuses = capabilities.reportedDeliveryStatuses.join(", ");
  const oficial = channel.provedor === PROVEDOR_COM_MODELOS;
  const ativo = channel.estado === "ativo";

  /*
   * U-128: a conta uma vez, no formato de exibição. No oficial conectado vale o número que a Meta devolve; o
   * identificador canônico e os IDs da Meta vão para "Detalhes técnicos". No e-mail com caixa guardada, a linha da
   * caixa (`ContaDoEmailNaFicha`) já diz o endereço; no Instagram conectado, o "Conectado como" já diz o @.
   */
  const numeroDaMeta = useNumeroDoWhatsAppOficial(channel.id, { pausado: !(ehWhatsAppOficial && conectadoDeVerdade) });
  const conta = contaDoCanal(channel);
  // O número da Meta passa pelo MESMO formato dos cartões ("+1 555 203-6473"): antes a linha mudava de formato quando
  // a Meta respondia ("+1 555-203-6473").
  const valorDaConta = ehWhatsAppOficial && numeroDaMeta.data ? numeroDeExibicao(numeroDaMeta.data.numeroExibido) : conta.valor;
  // O Canal chamado pelo próprio número já diz a conta no título: a linha não a repete.
  const contaJaDita =
    (ehEmail && (contaDoEmail.data?.conta ?? null) !== null) ||
    (ehInstagram && conectadoDeVerdade) ||
    (channel.tipo === "whatsapp" && nomeEhONumero(channel.nome, valorDaConta));
  // "1 Conversa", "37 Conversas", "1.234 Conversas": a contagem pt-BR (U-064).
  const totalDeConversasNoTexto = totalDeConversas === undefined ? undefined : fmt.contagem(totalDeConversas, "Conversa", "Conversas");

  /*
   * U-092: o botão de conectar desta ficha e, junto dele (e só com ele), a frase do que ele abre. Antes a frase
   * do login do Instagram, do token ou do e-mail aparecia também com o Canal conectado, quando o botão não existia.
   */
  const conexaoPorBotao: { readonly rotulo: string; readonly acao: () => void; readonly explicacao: string; readonly carregando?: boolean } | null =
    ehInstagram && ativo && !conectadoDeVerdade && recusaDeConectar === undefined
      ? {
          rotulo: "Conectar com o Instagram",
          acao: () => void conectarInstagram(),
          carregando: ocupado,
          explicacao: `O botão abre o login do Instagram: entre com a conta @${channel.identificadorExterno.replace(/^@/, "")} e autorize o acesso às mensagens do Direct. Desconectar apaga a autorização guardada.`,
        }
      : conectaPorQr
        ? {
            rotulo: channel.conexao === "com_erro" ? "Reconectar" : "Conectar",
            acao: abrirQrCode,
            explicacao:
              "O botão mostra um QR code: no celular do número do Canal, abra o WhatsApp › Aparelhos conectados › Conectar um aparelho e leia. Desconectar tira o aparelho da lista.",
          }
        : conectaPorToken
          ? {
              rotulo: channel.conexao === "com_erro" ? "Reconectar" : "Conectar",
              acao: abrirToken,
              explicacao:
                "O botão pede o ID do número, o ID da conta do WhatsApp Business e o token do usuário do sistema da Meta. O token fica cifrado no servidor e não volta à tela. Desconectar apaga o token guardado.",
            }
          : conectaPorEmail && !emailCaido
            ? {
                rotulo: "Conectar",
                acao: abrirEmail,
                explicacao:
                  "O botão abre os caminhos para entrar na caixa: com o Google, com a Microsoft (quando o servidor oferece) ou com outro servidor, usando o usuário e a senha (ou a senha de app). A senha fica cifrada no servidor e não volta à tela. Desconectar esquece a caixa e a autorização guardada.",
              }
            : null;
  // A caixa caída tem "Entrar de novo" na linha dela (o "Conectar" não se repete): a frase fala desse botão.
  const explicacaoDoEntrarDeNovo =
    conectaPorEmail && emailCaido
      ? "“Entrar de novo”, na linha da caixa, abre os mesmos caminhos: com o Google, com a Microsoft (quando o servidor oferece) ou com outro servidor. A senha fica cifrada no servidor e não volta à tela."
      : undefined;
  const simula = !ehInstagram && podeSimularConexao(channel) && recusaDeSimular === undefined;
  /*
   * Revisão da segunda passada (U-092): a frase diz o que existe, na ordem do que vale primeiro. O arquivado não se
   * conecta (ninguém o conecta, nem quem administra); o conectado só diz que está conectado (a frase do Canal real
   * falava de simulação, que em produção nem existe, e de uma reconexão sem botão); "Quem administra…" só para quem
   * não pode conectar; a frase do Canal real só para o desconectado já ligado a um provedor que não tem botão.
   */
  const explicacaoDaConexao = !ativo
    ? "Um Canal arquivado não se conecta: a conta pode ser conectada de novo num Canal novo."
    : (conexaoPorBotao?.explicacao ??
      explicacaoDoEntrarDeNovo ??
      (channel.conexao === "conectada"
        ? channel.conexaoSimulada
          ? "Conectado por simulação."
          : "Canal conectado."
        : simula
          ? "Sem um provedor real, a conexão é simulada e marcada como tal: serve para testar as Conversas."
          : recusaDeConectar !== undefined
            ? "Quem administra o Espaço de Trabalho conecta este Canal."
            : channel.ligadoAoProvedor
              ? FRASE_DO_CANAL_REAL
              : channel.conexao === "com_erro"
                ? "O Canal está com erro."
                : "O Canal está desconectado."));

  /*
   * U-092: Desconectar e Arquivar saem da seção Conexão (eram os únicos botões dela, lado a lado, com o Arquivar de
   * contorno vermelho) e vão ao ⋯ do cabeçalho, com o Arquivar no fim, em vermelho, pedindo confirmação. Quem não pode
   * não vê os itens (o servidor barra de verdade); sem item, não há ⋯.
   */
  const emEspera = ocupado ? { disabledReason: "Enviando…" } : {};
  const itensDoMenu =
    channel.conexao !== "desconectada" && recusaDeDesconectar === undefined
      ? [{ label: "Desconectar", onSelect: () => void executar(() => desconectarCanal(channel.id), "Canal desconectado."), ...emEspera }]
      : [];
  const destrutivas = ativo && recusaDeArquivar === undefined ? [{ label: "Arquivar", onSelect: () => setArquivando(true), ...emEspera }] : [];

  /*
   * Terceira passada · P3-1 (r2-crm-1-01): a faixa de baixo do cabeçalho é para o que pede atenção, e só existe com
   * ele: o Canal fora de ativo, a conexão simulada, com erro ou desconectada. O Canal ativo e conectado de verdade fica
   * sem faixa (era uma linha de uns 40 px só para o selo do provedor, que a linha Provedor já mostra).
   */
  const pedeAtencao = !ativo || channel.conexaoSimulada || channel.conexao !== "conectada";
  // O selo do provedor, só quando acrescenta ao rótulo: "WhatsApp oficial" e "WhatsApp não oficial" já o dizem.
  const seloDoProvedor = PROVEDORES[provedor]?.selo;
  const seloAcrescenta = seloDoProvedor !== undefined && !rotuloDoProvedor.includes(seloDoProvedor);

  return (
    <div className="flex h-full flex-col">
      {/* `useSearchParams` fora de um `Suspense` tira a página inteira da pré-renderização: só este pedaço espera o endereço. */}
      <Suspense fallback={null}>
        <AbrirPeloEndereco pode={conectaPorQr || conectaPorToken} onAbrir={ehWhatsAppOficial ? abrirToken : abrirQrCode} />
      </Suspense>
      <PageHeader
        path={<TrilhaDoCanal />}
        title={channel.nome}
        meta={`${rotuloDoProvedor}${channel.conexao === "conectada" ? " · conectada" : ""}${totalDeConversasNoTexto ? ` · ${totalDeConversasNoTexto}` : ""}`}
        // U-128: os selos moram na faixa de baixo, fora do título: o leitor de tela ouvia "oficial cadastrado com erro" como nome do Canal.
        {...(pedeAtencao
          ? {
              details: (
                <>
                  <StateSeal state={channel.estado} genero="masculino" />
                  <MarcaDeConexaoSimulada canal={channel} />
                  {channel.conexao === "conectada" ? null : (
                    <ConditionMarker tone={channel.conexao === "com_erro" ? "danger" : "warning"}>
                      {channel.conexao === "com_erro" ? "com erro" : "desconectada"}
                    </ConditionMarker>
                  )}
                </>
              ),
            }
          : {})}
        actions={<AcoesDoCabecalho menu={itensDoMenu} destrutivas={destrutivas} rotuloDoMenu={`Ações de ${channel.nome}`} />}
      />

      {channel.conexaoSimulada ? (
        <p
          className="app-base shrink-0 px-4 py-2"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          {AVISO_DA_SIMULACAO}
        </p>
      ) : null}

      {channel.conexao !== "conectada" ? (
        <p
          className="app-base shrink-0 px-4 py-2"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          Com o Canal {channel.conexao === "com_erro" ? "com erro" : "desconectado"}, uma Mensagem
          enviada fica registrada como pendente até a conexão voltar. Nada é descartado em silêncio.
        </p>
      ) : null}

      <CorpoDeTela>
        <AvisosFlutuantes>
          {aviso ? (
            <Toast tone={aviso.erro ? "error" : "success"} onDismiss={() => setAviso(null)}>
              {aviso.texto}
            </Toast>
          ) : null}
        </AvisosFlutuantes>

        {/* U-118: os dados do Canal na coluna larga (eram um painel de 22rem que cortava e-mails e valores); as capacidades, só leitura, ao lado. */}
        <div className="grid gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] xl:items-start">
          <div className="grid min-w-0 content-start gap-3">
            <RecordPanel title="Configuração">
              <dl>
                {contaJaDita ? null : <RecordRow label={conta.rotulo}>{valorDaConta}</RecordRow>}
                <RecordRow label="Provedor">
                  <span className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                    <span>{rotuloDoProvedor}</span>
                    {seloAcrescenta ? <SeloDoProvedor canal={channel} /> : null}
                  </span>
                </RecordRow>
                {ehEmail ? (
                  <ContaDoEmailNaFicha canal={channel} {...(conectaPorEmail ? { onEntrarDeNovo: abrirEmail } : {})} />
                ) : null}
                {ehInstagram && conectadoDeVerdade ? (
                  <RecordRow label="Conectado como">
                    <ContaConectadaDoInstagram canalId={channel.id} usuarioDoCanal={channel.identificadorExterno} />
                  </RecordRow>
                ) : null}
                <RecordRow label="Configurado por">{configuredBy?.displayName ?? MEMBRO_NAO_ENCONTRADO}</RecordRow>
                <RecordRow label="Setor (Fila padrão)">
                  <span className="flex min-w-0 flex-wrap items-center justify-end gap-2">
                    <span className="block w-44">
                      <Select
                        size="sm"
                        // Terceira passada · P3-1 (U-080): o `<dt>` da linha não nomeia o controle; sem isto o nome era o valor ("Nenhum").
                        nomeAcessivel="Setor (Fila padrão)"
                        value={channel.filaPadraoId ?? ""}
                        onChange={(v) => void configurar({ fila: v || null }, v ? "Setor do Canal alterado." : "O Canal ficou sem setor.")}
                        placeholder="Nenhum"
                        {...(recusaDeConfigurar ? { disabled: true, disabledReason: recusaDeConfigurar } : {})}
                        options={[
                          { value: "", label: "Nenhum", detail: "a Conversa nasce sem Fila" },
                          ...state.queues.filter((q) => q.lifecycle === "ativo").map((q) => ({ value: q.id, label: q.name })),
                        ]}
                      />
                    </span>
                    {queue ? (
                      <Link href={`/crm/caixa-de-entrada/configuracoes/filas/${queue.id}`} className="app-meta hover:underline">
                        ver a Fila
                      </Link>
                    ) : null}
                  </span>
                </RecordRow>
                <RecordRow label="Proprietário padrão de Contato">{contactOwner?.displayName ?? "não definido"}</RecordRow>
                <RecordRow label="Origem padrão">
                  <span className="inline-block w-44">
                    <Select
                      size="sm"
                      nomeAcessivel="Origem padrão"
                      value={channel.origemPadraoId ?? ""}
                      onChange={(v) => void configurar({ origem: v || null }, v ? "Origem do Canal alterada." : "O Canal ficou sem Origem.")}
                      placeholder={origin?.name ?? "Nenhuma"}
                      {...(recusaDeConfigurar ? { disabled: true, disabledReason: recusaDeConfigurar } : {})}
                      options={[
                        { value: "", label: "Nenhuma" },
                        ...state.catalog.filter((i) => i.kind === "origem" && i.lifecycle === "ativo").map((i) => ({ value: i.id, label: i.name })),
                      ]}
                    />
                  </span>
                </RecordRow>
                <RecordRow label="Grupos">{channel.gruposHabilitados ? "habilitados" : "desabilitados"}</RecordRow>
              </dl>
              {/* U-128: os identificadores como a api e a Meta os guardam, para o suporte, recolhidos. */}
              <details className="mt-2" data-detalhes-tecnicos="true">
                <summary className="app-meta cursor-pointer">Detalhes técnicos</summary>
                <dl className="mt-1">
                  <RecordRow label="Identificador externo">
                    <span className="identificador">{channel.identificadorExterno}</span>
                  </RecordRow>
                  {ehWhatsAppOficial && numeroDaMeta.data ? (
                    <>
                      <RecordRow label="ID do número">
                        <span className="identificador">{numeroDaMeta.data.phoneNumberId}</span>
                      </RecordRow>
                      <RecordRow label="ID da conta (WABA)">
                        <span className="identificador">{numeroDaMeta.data.wabaId}</span>
                      </RecordRow>
                    </>
                  ) : null}
                </dl>
              </details>
            </RecordPanel>

            <RecordPanel title="Conexão">
              <div className="grid gap-2">
                {conexaoPorBotao || simula ? (
                  <span className="flex flex-wrap gap-2">
                    {conexaoPorBotao ? (
                      <Button
                        variant="primary"
                        onClick={conexaoPorBotao.acao}
                        {...(conexaoPorBotao.carregando ? { carregando: true, disabledReason: "Abrindo o Instagram…" } : {})}
                      >
                        {conexaoPorBotao.rotulo}
                      </Button>
                    ) : null}
                    {simula ? (
                      <Button
                        // A conexão de verdade é o botão do provedor; simular fica como ação secundária (só onde o servidor permite).
                        {...(conexaoPorBotao ? {} : { variant: "primary" as const })}
                        onClick={() => void executar(() => simularConexaoDoCanal(channel.id), "Conexão simulada.")}
                        carregando={ocupado}
                        disabledReason="Enviando…"
                      >
                        Simular conexão
                      </Button>
                    ) : null}
                  </span>
                ) : null}
                <p className="app-meta">{explicacaoDaConexao}</p>
              </div>
            </RecordPanel>

            {/* 7.3: só o WhatsApp oficial tem Mensagem de modelo; nos outros tipos a seção não existe (U-092: ocupava a coluna larga para dizer que não havia modelo). */}
            {oficial ? (
              <ModelosDoCanal
                canalId={channel.id}
                conectadoDeVerdade={conectadoDeVerdade}
                podeSincronizar={recusaDeConectar === undefined && ativo}
              />
            ) : null}
          </div>

          <aside className="grid min-w-0 content-start gap-3">
            <RecordPanel title="Capacidades do tipo de Canal">
              <dl>
                <RecordRow label="Janela de resposta">
                  {capabilities.responseWindowHours === undefined
                    ? "sem janela"
                    : `${capabilities.responseWindowHours} h`}
                </RecordRow>
                <RecordRow label="Fora da janela">{FORA_DA_JANELA[capabilities.foraDaJanela].linha}</RecordRow>
                <RecordRow label="Resolve Identificadores">{resolvedIdentifiers}</RecordRow>
                <RecordRow label="Assunto e cópias">{capabilities.hasSubjectAndCopies ? "sim" : "não"}</RecordRow>
                <RecordRow label="Status de entrega reportados">{deliveryStatuses}</RecordRow>
                <RecordRow label="Remetente externo edita">{capabilities.externalSenderMayEdit ? "sim" : "não"}</RecordRow>
                <RecordRow label="Reações">{capabilities.reactions ? "sim" : "não"}</RecordRow>
                <RecordRow label="Grupos">{capabilities.groups ? "sim" : "não"}</RecordRow>
                <RecordRow label="Identidade anônima">{capabilities.anonymousIdentity ? "sim" : "não"}</RecordRow>
              </dl>
              <p className="app-meta mt-2">
                Somente leitura: a capacidade é do tipo de Canal, ajustada pelo provedor só onde ele difere.
              </p>
            </RecordPanel>
          </aside>
        </div>
        {/*
          U-118: a reserva do robô no pé: o último valor da ficha não fica embaixo dele (texto não o faz sair da frente).
          Só quando a ficha cabe sem rolar; quando rola, a reserva do próprio robô basta (as duas não se somam).
        */}
        <ReservaFixaDoRobo />
      </CorpoDeTela>

      <ConfirmDialog
        open={arquivando}
        title="Arquivar o Canal?"
        description="Ele é desconectado e sai das listas de Canais ativos. As Conversas ficam como histórico; o número pode ser conectado de novo num Canal novo."
        confirmLabel="Arquivar"
        destructive
        onConfirm={() => {
          setArquivando(false);
          void executar(() => arquivarCanal(channel.id), "Canal arquivado.");
        }}
        onCancel={() => setArquivando(false)}
      />

      {/* Montado só enquanto aberto: fechar desmonta e para os temporizadores. Fica de pé mesmo quando o Canal vira conectada,
          para mostrar "Conectado" antes de fechar sozinho. */}
      {qrAberto ? <PainelDoQrCode canal={channel} onFechar={fecharQrCode} onConectado={aoConectarPorQr} /> : null}
      {/* Idem: montado só enquanto aberto, e fechar apaga o que foi colado (o token não fica no estado). */}
      {tokenAberto ? <PainelDoTokenDoWhatsApp canal={channel} onFechar={fecharToken} onConectado={aoConectarPorToken} /> : null}
      {/* Idem para o e-mail: fechar apaga a senha digitada. */}
      {emailAberto ? <PainelDoEmail canal={channel} onFechar={fecharEmail} onConectado={aoConectarPorEmail} /> : null}
    </div>
  );
}

/**
 * Sessão 4: a página de conectar leva para `…/canais/<id>?conectar=1` depois de criar um Canal que conecta por QR code.
 * Abre o painel uma vez só e limpa o endereço (um F5 não reabre). Se a pessoa não pode conectar, só limpa.
 */
function AbrirPeloEndereco({ pode, onAbrir }: { readonly pode: boolean; readonly onAbrir: () => void }) {
  const parametros = useSearchParams();
  const caminho = usePathname();
  const router = useRouter();
  const feito = useRef(false);
  const pedido = parametros.get("conectar") === "1";
  useEffect(() => {
    if (!pedido || feito.current) return;
    feito.current = true;
    if (pode) onAbrir();
    router.replace(caminho);
  }, [pedido, pode, onAbrir, router, caminho]);
  return null;
}

/**
 * Sessão 8: a conta do Instagram ligada ao Canal, lida da Meta pela api (a foto não
 * é guardada: o endereço dela vence). Sem resposta da Meta, fica o @ do Canal.
 */
function ContaConectadaDoInstagram({ canalId, usuarioDoCanal }: { readonly canalId: string; readonly usuarioDoCanal: string }) {
  const conta = useContaDoInstagram(canalId);
  const usuario = conta.data?.usuario ?? usuarioDoCanal;
  return (
    <span className="flex min-w-0 items-center gap-2">
      {conta.data?.fotoUrl ? (
        // A foto vem do CDN do Instagram e o endereço vence: sem otimização do Next, que guardaria o endereço.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={conta.data.fotoUrl} alt="" width={20} height={20} className="size-5 shrink-0 rounded-full" />
      ) : null}
      <span className="identificador truncate" title={conta.data?.nome ?? undefined}>
        @{usuario}
      </span>
      {conta.data?.nome ? <span className="app-meta truncate">{conta.data.nome}</span> : null}
    </span>
  );
}

/** O selo de cada estado do modelo na Meta; só `aprovado` é verde, e o resto diz por que o modelo não sai. */
const SELO_DO_ESTADO: Readonly<Record<EstadoDeModelo, { readonly rotulo: string; readonly tom: "sucesso" | "aviso" | "erro" | "neutro" }>> = {
  aprovado: { rotulo: "Aprovado", tom: "sucesso" },
  pendente: { rotulo: "Em análise", tom: "aviso" },
  rejeitado: { rotulo: "Rejeitado", tom: "erro" },
  pausado: { rotulo: "Pausado", tom: "aviso" },
  desativado: { rotulo: "Desativado", tom: "neutro" },
};

const ROTULO_DA_CATEGORIA: Readonly<Record<ModeloNaLista["categoria"], string>> = {
  utilidade: "Utilidade",
  marketing: "Marketing",
  autenticacao: "Autenticação",
};

/**
 * Sessão 7 (7.3): as Mensagens de modelo do Canal. O modelo nasce e é aprovado na Meta; o CRM o sincroniza (ao conectar, de hora
 * em hora, quando a Meta avisa e por este botão) e a Caixa oferece os aprovados. Aqui aparecem TODOS, em qualquer estado: o
 * motivo da rejeição que a Meta deu e o que o CRM ainda não envia (cabeçalho de mídia, variável fora do corpo…) ficam à vista.
 * Só o WhatsApp oficial tem modelo, e só a ficha dele desenha a seção (segunda passada, U-092).
 *
 * U-119: o aprovado que o CRM não envia leva o selo de aviso "Não enviável pelo CRM", com o motivo na dica e na linha (o
 * selo verde "Aprovado" disputava com o aviso laranja logo abaixo); os enviáveis vêm primeiro, e o topo da seção diz quantos
 * são ("3 de 5 enviáveis pelo CRM").
 */
function ModelosDoCanal({
  canalId,
  conectadoDeVerdade,
  podeSincronizar,
}: {
  readonly canalId: string;
  readonly conectadoDeVerdade: boolean;
  readonly podeSincronizar: boolean;
}) {
  const fmt = useFormat();
  const lista = useModelosDoCanal(canalId);
  const [sincronizando, setSincronizando] = useState(false);
  const [resultado, setResultado] = useState<{ readonly texto: string; readonly erro: boolean } | null>(null);

  const sincronizar = async () => {
    setSincronizando(true);
    setResultado(null);
    try {
      const r = await sincronizarModelosDoCanal(canalId);
      // U-064: a contagem pt-BR (o milhar, e o verbo que concorda: "1 … ficou de fora").
      const partes = [fmt.contagem(r.criados, "novo", "novos"), fmt.contagem(r.atualizados, "atualizado", "atualizados"), fmt.contagem(r.removidos, "removido", "removidos")];
      setResultado({
        texto: `Modelos sincronizados com a Meta: ${partes.join(", ")}.${r.ignorados > 0 ? ` ${fmt.number(r.ignorados)} de um tipo que o CRM ainda não conhece ${concordar(r.ignorados, "ficou", "ficaram")} de fora.` : ""}`,
        erro: false,
      });
    } catch (falha) {
      setResultado({ texto: falha instanceof ErroDeApi ? falha.message : "Não foi possível sincronizar os modelos. Tente de novo.", erro: true });
    } finally {
      setSincronizando(false);
    }
  };

  // Os enviáveis primeiro (a ordem da api dentro de cada grupo).
  const itens = [...(lista.data?.itens ?? [])].sort((a, b) => Number(b.enviavel) - Number(a.enviavel));
  const enviaveis = itens.filter((m) => m.enviavel).length;
  const ultima = itens.map((m) => m.sincronizadoEm).sort().at(-1);
  const botao =
    podeSincronizar && conectadoDeVerdade ? (
      <Button onClick={() => void sincronizar()} carregando={sincronizando} disabledReason="Sincronizando com a Meta…">
        Sincronizar com a Meta
      </Button>
    ) : undefined;

  return (
    <Section title="Mensagens de modelo" count={itens.length} {...(botao ? { action: botao } : {})}>
      {resultado ? (
        <p role={resultado.erro ? "alert" : "status"} className="app-base mb-2" style={{ color: resultado.erro ? "var(--erro)" : "var(--sucesso)" }}>
          {resultado.texto}
        </p>
      ) : null}
      {lista.data === undefined ? (
        lista.error === undefined ? (
          <p role="status" className="app-base px-1" style={{ color: "var(--texto-3)" }}>
            Carregando as Mensagens de modelo…
          </p>
        ) : (
          <EmptyState title="Não foi possível carregar as Mensagens de modelo." hint={lista.error.message} />
        )
      ) : itens.length === 0 ? (
        <EmptyState
          title="Nenhuma Mensagem de modelo sincronizada."
          hint={
            conectadoDeVerdade
              ? "Crie o modelo no Gerenciador do WhatsApp, na Meta, e use “Sincronizar com a Meta”. Sem um modelo aprovado não é possível começar a Conversa nem escrever fora da janela de resposta."
              : "Conecte o número para trazer os modelos da conta."
          }
        />
      ) : (
        <>
          <p className="app-meta mb-2" data-enviaveis="true">
            {`${fmt.number(enviaveis)} de ${fmt.contagem(itens.length, "enviável", "enviáveis")} pelo CRM.`}
          </p>
          <ul className="grid gap-2" data-modelos-do-canal="true">
            {itens.map((m) => {
              // U-119: o aprovado na Meta que o CRM não envia não leva o selo verde: diz que não sai daqui, e por quê na dica.
              const naoEnviavel = m.estado === "aprovado" && m.motivoDeNaoEnviavel !== null;
              return (
                <li key={m.id} data-modelo={m.nome} className="item-solto" data-estatico="true" style={{ display: "grid", gap: "0.25rem" }}>
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <TextoTruncado className="app-md min-w-0" style={{ color: "var(--texto)" }}>
                      {m.nome}
                    </TextoTruncado>
                    {naoEnviavel ? (
                      <Pilula tom="aviso" title={m.motivoDeNaoEnviavel ?? undefined}>
                        Não enviável pelo CRM
                      </Pilula>
                    ) : (
                      <Pilula tom={SELO_DO_ESTADO[m.estado].tom}>{SELO_DO_ESTADO[m.estado].rotulo}</Pilula>
                    )}
                    <span className="app-meta">
                      {m.idioma} · {ROTULO_DA_CATEGORIA[m.categoria]}
                      {m.quantidadeDeVariaveis > 0 ? ` · ${fmt.contagem(m.quantidadeDeVariaveis, "variável", "variáveis")}` : ""}
                    </span>
                  </span>
                  {m.estado === "rejeitado" ? (
                    <span className="app-meta" style={{ color: "var(--erro)" }}>
                      {m.motivoDeRejeicao ? `Motivo da Meta: ${m.motivoDeRejeicao}` : "A Meta rejeitou este modelo e não disse o motivo."}
                    </span>
                  ) : null}
                  {m.motivoDeNaoEnviavel ? <span className="app-meta">Aprovado na Meta, mas o CRM não envia: {m.motivoDeNaoEnviavel}</span> : null}
                </li>
              );
            })}
          </ul>
          {ultima ? <p className="app-meta mt-2">{`Última sincronização: ${fmt.instant(ultima)}.`}</p> : null}
        </>
      )}
    </Section>
  );
}
