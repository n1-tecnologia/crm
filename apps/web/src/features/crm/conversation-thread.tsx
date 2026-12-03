"use client";

/**
 * A conversa de um Contato, por Canal, embutível em qualquer ficha.
 *
 * Existe como componente porque a mesma conversa precisa aparecer na ficha do
 * Contato e na do Negócio — e duas cópias divergiriam justamente nas regras do
 * Canal, que é onde errar custa uma Mensagem enviada fora da janela.
 *
 * Desde a Fase 15 (15-20, 3.4.2) o fio recebe IDS e lê o CRM novo pela api:
 * o Contato com os Identificadores (`useContato`), os Canais (`useCanais`), as
 * Conversas do Contato (`useConversas`) e as Mensagens da Conversa
 * (`useMensagens`). Responder grava UMA linha em `plataforma.mensagens`
 * (`enviarMensagem`, `POST /mensagens`); o que decide janela, consentimento e
 * Canal arquivado é a api, e a recusa dela aparece no fio. Nada daqui lê as
 * Conversas, os Contatos nem os Canais do estado antigo (`DataState`).
 *
 * Em cima do fio, a BARRA DE CANAIS (`barra-de-canais.tsx`, pedido do dono em
 * 2026-12-03): um seletor por TIPO (WhatsApp, Instagram, E-mail) no lugar das abas
 * por Canal, que repetiam "WhatsApp" a cada número conectado. Cada seletor abre o
 * menu com os Canais do tipo (nome, número, oficial ou não, o ponto da conexão), e
 * o do Canal aberto fica verde, com o número embaixo, quando ele está conectado.
 * Escolher outro Canal é trocar de Conversa, como a aba fazia; o que não serve
 * agora fica no menu, desligado, dizendo por quê. O "Responder por" continua
 * escolhendo por qual Canal responder (D-15) e some quando não há o que escolher.
 * O separador "via …" marca a troca de Canal numa sequência de Mensagens (D-13).
 * Quais Canais existem e quem alcança o Contato mora no domínio
 * (`crm/canais-de-resposta`); agrupar por tipo é só desta tela.
 *
 * A NOTA INTERNA é um modo do compositor ("Mensagem" | "Nota interna"), não uma
 * aba: grava uma Mensagem `interna` na Conversa (`POST /mensagens`, `direcao:
 * "interna"`), que aparece no fio para a equipe e nunca entra na fila de envio
 * (a api só enfileira a `enviada`). A Reunião e a Tarefa são botões na mesma
 * barra, porque não são Canais: a Reunião logo depois dos tipos, a Tarefa no canto.
 *
 * Abrir o fio marca a Conversa como lida até a última recebida que ele mostra
 * (`marcarComoLida`), e o contador da lista zera sem reler a lista.
 *
 * O que se escreveu e ainda não saiu (a resposta de cada Canal, a nota, o Assunto
 * e as cópias do e-mail) mora FORA do componente (`rascunhos-do-fio.ts`): na Caixa
 * trocar de Canal ou de Conversa navega e remonta o fio, e o texto volta quando a
 * pessoa volta. O foco também atravessa a troca: a aba ativada pelo teclado, ou o
 * campo de escrever depois do "Responder por", o recebem no fio que monta. E
 * Alt+Shift+C leva o foco ao campo de escrever de qualquer lugar da tela
 * (`TECLAS_DO_COMPOSITOR`, Fechamento · Frente C).
 *
 * O modelo novo não tem Rascunho de IA (D-15-11, adiado para a Sessão 16). A
 * Mensagem de modelo (Sessão 7, 7.3) existe: no WhatsApp oficial, fora da janela
 * de 24 h e antes da primeira mensagem do Contato, o compositor troca o texto
 * livre pelo `SeletorDeModelo` (os modelos aprovados do Canal, com as variáveis).
 * Sem modelo enviável o envio fica desligado dizendo por quê.
 */

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  AudioLines,
  FileText,
  Image,
  ListPlus,
  Paperclip,
  Plus,
  Send,
  StickyNote,
  Video,
  type LucideIcon,
} from "lucide-react";
import { useData, useRehidratar, useRun } from "@/dados/store";
import { useGarantirTarefas } from "@/dados/tarefas/fatias";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useCanais } from "@/dados/crm/canais";
import { useModelosEnviaveis } from "@/dados/crm/modelos";
import { useContato } from "@/dados/crm/contatos";
import { abrirConversa, useConversa, useConversas, useGuardarConversaNoCache, useMarcarComoLida } from "@/dados/crm/conversas";
import { enviarMensagem, pedirTicketDeAnexo, useMensagens } from "@/dados/crm/mensagens";
import { enviarBytesAoBucket, recusaDoAnexoDaMensagem } from "@/dados/envio-ao-bucket";
import { useNegocios } from "@/dados/crm/negocios";
import { useConsentimentosDoContato } from "@/dados/crm/consentimentos";
import { criarTarefaConversacional } from "@/dados/crm/tarefas-conversacionais";
import { createTask } from "@n1/dominio/operations";
import { capacidadesDoCanal } from "@n1/dominio/crm/capacidades";
import {
  FRASE_SO_RESPONDE,
  fraseDaJanelaBloqueada,
  maxAnexosDoCanal,
  validarNovaMensagem,
  validarTamanhoDoEmail,
} from "@n1/dominio/crm/mensagens";
import { assuntoDaResposta } from "@n1/dominio/crm/fio-de-email";
import type { Canal } from "@n1/dominio/crm/canais";
import { statusCategory } from "@n1/dominio/derive";
import {
  canaisDaListaNasTabelas,
  listaConversacional,
  listaSemCanaisNasTabelas,
  marcadoresDeCanal,
} from "@n1/dominio/derive-conversacional";
import {
  canaisDoFioNasTabelas,
  canalDaAbaInicialNasTabelas,
  canalPadraoDeRespostaNasTabelas,
  rotuloDoCanalNasTabelas,
} from "@n1/dominio/crm/canais-de-resposta";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import { categoriaDaMidia, normalizarTipoDeMidia, tiposAceitosParaOCanal, type CategoriaDeMidia } from "@n1/dominio/crm/midia";
import type { ReferenciaDeAnexoEnviado } from "@n1/dominio/crm/mensagens";
import type { ModeloNaLista } from "@n1/dominio/crm/modelos";
import { nomeDeExibicaoDoContato, ROTULO_DO_TIPO_DE_IDENTIFICADOR } from "@n1/dominio/crm/contatos";
import { consentimentoVigente } from "@n1/dominio/crm/consentimentos";
import { TIPO_DE_IDENTIFICADOR_DO_CANAL, type ConversaNaLista } from "@n1/dominio/crm/conversas";
import { LISTA_SEM_CANAIS } from "@n1/dominio/operations/canais";
import { SeletorDeTipoDeTarefa } from "@/features/estrutura/seletor-de-tipo";
import { AvatarDoContato } from "@/features/crm/avatar-do-contato";
import { BarraDeCanais, type OpcaoDaBarraDeCanais } from "@/features/crm/barra-de-canais";
import { AnexoDaMensagemNoFio } from "@/features/crm/anexo-da-mensagem";
import { CamposDoEmail, enderecosDosCampos, type ErrosDosCamposDoEmail } from "@/features/crm/campos-do-email";
import { conversaDoCanal } from "@/features/crm/conversa-do-canal";
import { CabecalhoDoEmailNoFio, CorpoDoEmail } from "@/features/crm/corpo-do-email";
import { EstadoDaEntrega } from "@/features/crm/estado-da-entrega";
import { CitacaoNaBolha, marcaDeEditada, MensagemApagada, ReacoesDaMensagem, resumoDaMensagem } from "@/features/crm/mensagem-alterada-no-fio";
import {
  chaveDaNota,
  chaveDaResposta,
  chaveDoAssunto,
  chaveDoEndereco,
  guardarTexto,
  lerTexto,
  pedirFocoNoFio,
  tomarFocoNoFio,
} from "@/features/crm/rascunhos-do-fio";
import { SeletorDeCanalDeResposta } from "@/features/crm/seletor-de-canal";
import { SeletorDeModelo, SEM_ESCOLHA, type EscolhaDeModelo, type ErroDoSeletor } from "@/features/crm/seletor-de-modelo";
import { SeparadorDeCanal } from "@/features/crm/separador-de-canal";
import { MarcaDeConexaoSimulada } from "@/features/crm/selo-do-provedor";
import { useFormat } from "@/features/shell/use-format";
import {
  ActorAvatar,
  BotaoDeIcone,
  Button,
  ConfirmDialog,
  Dica,
  EmptyState,
  Icone,
  Pilula,
  Segmentos,
  Select,
  cn,
  dentroDaModalDoTopo,
  limparTextoDoDominio,
} from "@/features/shell/ui";
import type { Id, Task } from "@n1/dominio/types";

/**
 * O mapa dos ícones de Canal por tipo, com a medida na classe. Mora em
 * `icone-do-canal.tsx` (um desenho por tipo, no traço 1,5) e continua exportado
 * daqui: as telas de antes o importam deste módulo, e o teste da página da
 * Conversa o simula junto com o fio.
 */
export { CHANNEL_ICON } from "@/features/crm/icone-do-canal";

/**
 * As categorias de arquivo que o compositor oferece (D-16-10): as que a Mensagem
 * leva de verdade (`@n1/dominio/crm/midia`). Localização, figurinha e Flow não são
 * arquivo e saíram da barra; enviar áudio é anexar um arquivo de áudio.
 */
const CATEGORIAS_DE_ARQUIVO = [
  { categoria: "image", rotulo: "Imagem", icone: Image },
  { categoria: "audio", rotulo: "Áudio", icone: AudioLines },
  { categoria: "video", rotulo: "Vídeo", icone: Video },
  { categoria: "document", rotulo: "Documento", icone: FileText },
] as const satisfies readonly { readonly categoria: CategoriaDeMidia; readonly rotulo: string; readonly icone: LucideIcon }[];

/** O que o compositor escreve: a Mensagem ao Contato ou a nota da equipe (WP3). */
type ModoDoCompositor = "mensagem" | "nota";

const MODOS_DO_COMPOSITOR = [
  { valor: "mensagem", rotulo: "Mensagem" },
  { valor: "nota", rotulo: "Nota interna" },
] as const satisfies readonly { readonly valor: ModoDoCompositor; readonly rotulo: string }[];

/** O alternador de anexo: aceso em acento lavado, apagado em cinza. */
function classeDoAlternador(ligado: boolean): string {
  return cn(
    "app-sm flex items-center gap-1 rounded-[var(--r-controle)] px-2 py-1 transition-colors",
    ligado
      ? "bg-[var(--acento-lavado)] text-[var(--acento)]"
      : "text-[var(--texto-3)] hover:bg-[var(--superficie-2)] hover:text-[var(--texto)]",
  );
}

/*
  A região que rola (o fio de Mensagens, ou o painel de Tarefa/Reunião) na FICHA
  EMPILHADA: dentro de um `@container/ficha` mais estreito que @4xl o fio não é
  `flex-1` de uma fatia disputada — tem altura própria, `--conversa-empilhada-min`,
  e é a ficha em cima que reparte o resto. A altura é DEFINIDA (não mínima) de
  propósito: numa coluna que se dimensiona pelo conteúdo, um `flex-basis: 0`
  contribuiria com todas as Mensagens e o fio nunca rolaria. `shrink-0` para o
  fio não ceder; `basis-auto` para a altura ser a base de flex.
*/
const CLASSE_DO_FIO_EMPILHADO =
  "@max-4xl/ficha:h-[var(--conversa-empilhada-min)] @max-4xl/ficha:shrink-0 @max-4xl/ficha:basis-auto";
/* Os botões redondos da barra do compositor têm a altura do controle, e não a
   do botão nu (menor), para alinharem com a pílula de texto ao lado. */
const MEDIDA_DO_BOTAO_DO_COMPOSITOR = {
  width: "var(--controle-h)",
  height: "var(--controle-h)",
} as const;

/** A Conversa como o fio a enxerga: a da lista do Contato, ou só o que `GET /conversas/:id` diz dela. */
type ConversaDaAba = Pick<ConversaNaLista, "id" | "canalId" | "situacao" | "ultimaRecebidaEm"> & {
  /** As não lidas do Membro da sessão, quando a Conversa veio da lista; ausente na que só veio por id. */
  readonly naoLidas?: number;
};

/** A aba do navegador está à vista? Uma aba escondida não marca nada como lido: ninguém leu. */
function assinarVisibilidade(aoMudar: () => void): () => void {
  document.addEventListener("visibilitychange", aoMudar);
  return () => document.removeEventListener("visibilitychange", aoMudar);
}

function useAbaVisivel(): boolean {
  return useSyncExternalStore(
    assinarVisibilidade,
    () => document.visibilityState !== "hidden",
    () => false,
  );
}

/** O `criadoEm` mais recente entre as recebidas do fio, ou `undefined` sem nenhuma. */
function ultimaRecebidaDoFio(mensagens: readonly { readonly direcao: string; readonly criadoEm: string }[]): string | undefined {
  let maior: string | undefined;
  for (const mensagem of mensagens) {
    if (mensagem.direcao !== "recebida") continue;
    if (maior === undefined || Date.parse(mensagem.criadoEm) > Date.parse(maior)) maior = mensagem.criadoEm;
  }
  return maior;
}

/**
 * O campo de escrever do fio, para o foco pedido: o texto (se ligado), o seletor
 * de Mensagem de modelo (o WhatsApp oficial fora da janela) ou, sem nenhum dos
 * dois (o Canal em que só o Contato começa), o "Responder por". Fechamento ·
 * Frente C: no modo "Nota interna", o campo da nota (os pedidos de antes voltam a
 * "Mensagem" antes de focar, e nunca o encontram).
 */
function campoDeEscrever(raiz: HTMLElement | null): HTMLElement | null {
  return (
    raiz?.querySelector<HTMLElement>("#nota-da-conversa") ??
    raiz?.querySelector<HTMLElement>("#compositor-ficha:not([disabled])") ??
    raiz?.querySelector<HTMLElement>('[data-seletor-de-modelo] [role="combobox"]') ??
    raiz?.querySelector<HTMLElement>('[data-responder-por] [role="combobox"]') ??
    null
  );
}

function focarCampoDeEscrever(raiz: HTMLElement | null): void {
  campoDeEscrever(raiz)?.focus();
}

/**
 * Fechamento · Frente C (U-004), a TECLA DO COMPOSITOR: de qualquer lugar da tela, leva o foco ao campo de escrever
 * do fio (na Conversa da Caixa eram 98 Tabs até ele). Alt+Shift+C (no Mac, Option+Shift+C): nenhum atalho do app usa
 * a combinação ("/" é a busca, Enter envia a Mensagem, Ctrl+Enter envia o comentário, as setas andam nas listas); é a
 * mesma do "ir ao campo de escrever" do Teams, e os leitores de tela comuns (NVDA, JAWS, VoiceOver) não a tomam. No
 * Firefox, Alt+Shift+letra é o `accesskey` das páginas, que o app não usa. Com Ctrl (o AltGr do teclado ABNT2) não vale.
 * `TECLAS_DO_COMPOSITOR` é a sintaxe do `aria-keyshortcuts`, no próprio campo (quem a tecla foca é quem a anuncia);
 * `ATALHO_DO_COMPOSITOR`, como a Dica do campo a mostra.
 */
export const TECLAS_DO_COMPOSITOR = "Alt+Shift+C";
export const ATALHO_DO_COMPOSITOR = "Alt Shift C";

/** É a tecla do compositor? Pela tecla física (`code`): no Mac, Option+Shift+C escreve "Ç", e o `key` diz "Ç". */
export function ehATeclaDoCompositor(evento: Pick<KeyboardEvent, "altKey" | "shiftKey" | "ctrlKey" | "metaKey" | "code">): boolean {
  return evento.altKey && evento.shiftKey && !evento.ctrlKey && !evento.metaKey && evento.code === "KeyC";
}

/** Um campo em que a tecla escreve (a mesma conta do "/" da barra global). */
function alvoEditavel(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo.isContentEditable) return true;
  return alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT";
}

export function ConversationThread({
  conversaId,
  contatoId,
  canalPreferidoId,
  canalSelecionado,
  onCanalChange,
  onConversaAberta,
  conversaFixaId,
  canaisDaListaIds,
  aoTrocarCanalDaTarefa,
  aoCriarTarefa,
  motivoSemTarefa,
  pedidoDeFoco = 0,
  avisoAoAbrir,
  flush = false,
}: {
  /** A Conversa que o fio segue; sem ela o fio escolhe a do Canal da aba. */
  readonly conversaId?: string;
  readonly contatoId: string;
  /** O Canal em que a aba prefere abrir quando a tela não a controla e nada decide por ela. */
  readonly canalPreferidoId?: string;
  /**
   * A Tarefa conversacional a que este fio pertence (ficha da Tarefa). Ainda não é
   * lida aqui: a nota é uma Mensagem `interna` da Conversa e o "Criar Tarefa" nasce
   * da Lista que se escolhe, então nenhum dos dois precisa dela.
   */
  readonly tarefaId?: string;
  /** O id do Canal da aba; controlado quando a tela tem atalho de Canal fora da aba. */
  readonly canalSelecionado?: Id | null;
  readonly onCanalChange?: (channelId: Id) => void;
  /**
   * Avisa a tela de que o fio abriu uma Conversa nova (a primeira Mensagem acabou de sair), com o id dessa Mensagem. A
   * Conversa já está no cache quando a chamada chega: a tela que navega até ela não passa pelo "Carregando".
   */
  readonly onConversaAberta?: (conversaId: string, primeiraMensagemId: string) => void;
  /**
   * 5.2.1 — a Conversa da Tarefa (o Vínculo "conversa da Tarefa"), quando o fio é o da ficha da Tarefa. Com ela o fio fica
   * PRESO àquela Conversa: a aba é a do Canal dela (as dos outros Canais saem da fileira), o envio vai por ela, e o
   * "Responder por" deixa de ser só uma troca de aba (ver `aoTrocarCanalDaTarefa`). Sem ela (Caixa de Entrada, ficha do
   * Contato) nada muda. Se a api não achar a Conversa, o fio volta a se comportar como sem ela.
   */
  readonly conversaFixaId?: string;
  /** 5.2.1 — os Canais de atendimento da Lista da Tarefa: com `conversaFixaId`, o "Responder por" só oferece estes. */
  readonly canaisDaListaIds?: readonly Id[];
  /**
   * 5.2.1 — com `conversaFixaId`, escolher no "Responder por" um Canal que não é o da Tarefa NÃO muda de aba: pede à ficha
   * que troque o Canal DA TAREFA (a ficha confirma, pede a primeira Mensagem se o par não tem Conversa e troca o
   * Vínculo). Sem este callback o seletor só oferece o Canal que a Tarefa já usa.
   */
  readonly aoTrocarCanalDaTarefa?: (canalId: Id) => void;
  /**
   * WP3 (crm-55) — a tela tem o diálogo completo de Nova Tarefa conversacional (a Caixa de Entrada): o botão "Nova
   * Tarefa" do fio o abre, em vez do formulário curto, e a Conversa passa a ter UM jeito de criar Tarefa.
   */
  readonly aoCriarTarefa?: () => void;
  /**
   * §10 — a Tarefa não pode nascer desta Conversa agora (ela está na lixeira): o botão da Tarefa fica desligado com este
   * motivo, o mesmo que a tela dá aos outros gatilhos do mesmo diálogo.
   */
  readonly motivoSemTarefa?: string;
  /**
   * WP3 — a tela pede o foco no campo de escrever (a ação rápida do Canal em que o fio já está): cada número novo fecha o
   * painel por cima do fio, volta o compositor a "Mensagem" e põe o foco no campo (ou no seletor de modelo).
   */
  readonly pedidoDeFoco?: number;
  /**
   * WP3 — o aviso que a tela traz da navegação: a primeira Mensagem abriu esta Conversa noutra página e o fio remontou. O
   * fio nasce com o aviso e com o realce da Mensagem, como se não tivesse remontado.
   */
  readonly avisoAoAbrir?: { readonly texto: string; readonly mensagemId: string };
  /** Sem moldura: o thread É o painel, como na Caixa de Entrada. */
  readonly flush?: boolean;
}) {
  // O estado ainda guarda Listas, Tarefas, Membros e Agentes; o CRM vem da api.
  const state = useData((data) => data);
  const run = useRun();
  const rehidratar = useRehidratar();
  const fmt = useFormat();
  // A leitura no cache desta tela: zera o contador nas listas dele.
  const marcarComoLida = useMarcarComoLida();
  const abaVisivel = useAbaVisivel();
  /*
    A FICHA EMPILHADA. Quando o fio vive num contêiner chamado `ficha` mais
    estreito que @4xl (a Tarefa conversacional com a Conversa embaixo da
    ficha), a altura é disputada: o fio ganha uma altura própria
    (`--conversa-empilhada-min`, que a ficha reparte) em vez de se espremer.
    Fora desse contêiner — Caixa de Entrada, Contato, Negócio, a Tarefa em
    colunas — as classes `@max-4xl/ficha:` não casam com nada e nada muda.
  */
  const [canalAtivo, setCanalAtivo] = useState<Id | null>(null);
  /*
    WP3 (crm-13, crm-14): cada texto tem o seu lugar. A resposta tem um rascunho
    por Canal (do par Contato × Canal), a nota tem o dela (da Conversa) e o título
    da Tarefa o dele: trocar de modo nunca leva um texto ao outro. Os rascunhos
    moram também FORA do componente (`rascunhos-do-fio.ts`): na Caixa, trocar de
    aba navega e remonta o fio, e voltar à aba traz o texto de volta. O estado
    daqui é só o desta montagem (o que mudou desde que ela começou).
  */
  const [rascunhos, setRascunhos] = useState<Readonly<Record<string, string>>>({});
  const [modo, setModo] = useState<ModoDoCompositor>("mensagem");
  const [notas, setNotas] = useState<Readonly<Record<string, string>>>({});
  /*
    17-15 (D-17-19) — os campos do e-mail. O assunto que a pessoa EDITOU fica preso à Conversa em que ela editou; sem edição o
    campo mostra a sugestão (`Re: ` + o assunto da última recebida da página), que vem das Mensagens e por isso não é estado.
    Para, Cópia e Cópia oculta também são da Conversa (`enderecos`) e limpam depois de cada envio e ao trocar de Canal; os
    `erros` são os de `enderecosDosCampos` ao tentar enviar. Os três e o Assunto editado ficam guardados fora do fio, como a
    resposta.
  */
  const [assuntoEditado, setAssuntoEditado] = useState<{ readonly conversaId: string | undefined; readonly texto: string } | null>(null);
  const [enderecos, setEnderecos] = useState<{
    readonly conversaId: string | undefined;
    readonly para: string;
    readonly copia: string;
    readonly copiaOculta: string;
  } | null>(null);
  const [errosDoEmail, setErrosDoEmail] = useState<ErrosDosCamposDoEmail>({});
  // Os arquivos escolhidos para a próxima Mensagem (um só, fora do e-mail); o progresso é o do envio de cada um ao bucket (0 a 100).
  const [anexos, setAnexos] = useState<readonly { readonly arquivo: File; readonly progresso: number }[]>([]);
  const [anexando, setAnexando] = useState(false);
  const seletoresDeArquivo = useRef<Partial<Record<CategoriaDeMidia, HTMLInputElement | null>>>({});
  /** O painel que toma o lugar do fio: o formulário curto de Tarefa ou a agenda de Reuniões. */
  const [registro, setRegistro] = useState<"tarefa" | "reuniao" | null>(null);
  const [tituloDaTarefa, setTituloDaTarefa] = useState("");
  const [listaDaTarefa, setListaDaTarefa] = useState("");
  /** O Tipo da Tarefa que nasce daqui; vazio até o seletor pôr o padrão da Lista. */
  const [tipoDaTarefa, setTipoDaTarefa] = useState<string | undefined>(undefined);
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  // Com `avisoAoAbrir`, o fio nasce dizendo o que acabou de acontecer na página de antes.
  const [aviso, setAviso] = useState<string | null>(avisoAoAbrir?.texto ?? null);
  const [erro, setErro] = useState<string | null>(null);
  // A Tarefa conversacional é uma chamada à api: o botão espera a resposta, sem criar duas.
  const [criandoTarefa, setCriandoTarefa] = useState(false);
  // A nota também é uma chamada à api (`POST /mensagens`): o `ref` fecha o intervalo do duplo clique (UCR-05).
  const [salvandoNota, setSalvandoNota] = useState(false);
  const salvandoNotaRef = useRef(false);
  /*
    O envio é uma chamada à api: o botão desliga enquanto a primeira está em voo
    (borda UCR-05). O `ref` fecha o intervalo entre o clique e a renderização, em
    que um segundo clique ainda veria o botão ligado.
  */
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  // A Mensagem que acabou de sair, para o fio acender só ela (também a primeira, quando a tela navegou até a Conversa nova).
  const [recemEnviada, setRecemEnviada] = useState<string | null>(avisoAoAbrir?.mensagemId ?? null);
  // 4.4.4: a Mensagem a que a próxima resposta cita (o "Responder" da bolha); só vale se ela está no fio da Conversa aberta.
  const [respondendoA, setRespondendoA] = useState<string | null>(null);
  // A Conversa que o próprio fio acabou de abrir: dali em diante é ela que ele segue.
  const [aberta, setAberta] = useState<string | undefined>(undefined);
  /*
    7.3.5 — a Mensagem de modelo: o que o `SeletorDeModelo` entregou (modelo e variáveis prontos, ou o que falta), a geração que
    o reinicia (a `key`), a recusa da api que ele mostra e a lista de modelos que a própria api devolveu na recusa
    `JANELA_EXPIRADA` (vale quando a leitura dos modelos falhou ou o fio não sabia que a janela estava fechada).
  */
  const [escolhaDeModelo, setEscolhaDeModelo] = useState<EscolhaDeModelo>(SEM_ESCOLHA);
  const [geracaoDoModelo, setGeracaoDoModelo] = useState(0);
  const [erroDoModelo, setErroDoModelo] = useState<ErroDoSeletor | null>(null);
  const [modelosDaRecusa, setModelosDaRecusa] = useState<{ readonly canalId: string; readonly itens: readonly ModeloNaLista[] } | undefined>(undefined);
  const [agora] = useState(() => Date.now());
  /** Até onde este fio já marcou a Conversa como lida (`<id>:<lidaAte>`): uma marcação por recebida nova. */
  const marcadaAte = useRef<string | null>(null);
  /** A raiz do fio desenhado: é nela que o foco pedido procura a aba ativa e o campo de escrever. */
  const raiz = useRef<HTMLDivElement>(null);
  /** Cada pedido de foco da tela (`pedidoDeFoco`) vira um número novo aqui, que o efeito do foco consome. */
  const [focoVisto, setFocoVisto] = useState(pedidoDeFoco);
  const [focarCompositor, setFocarCompositor] = useState(0);
  const idDoAvisoDoCompositor = useId();
  const guardarConversaNoCache = useGuardarConversaNoCache();

  /*
    O que o fio lê da api. Cada leitura é uma chave de SWR do CRM; `useConversa`
    segue a Conversa que a tela pediu (`conversaId`) mesmo quando ela não está na
    lista do Contato (fora do Espaço da lista, por exemplo).
  */
  const contatoQ = useContato(contatoId);
  const canaisQ = useCanais({ estado: "ativo", limite: LIMITES_CRM.paginaMaxima });
  const conversasQ = useConversas({ contatoId, estado: "ativo", limite: LIMITES_CRM.paginaMaxima });
  const seguida = conversaFixaId ?? aberta ?? conversaId;
  const pedidaQ = useConversa(seguida);
  const negociosQ = useNegocios({ contatoId, estado: "ativo", limite: LIMITES_CRM.paginaMaxima });
  const consentimentosQ = useConsentimentosDoContato(contatoId);

  const canais = canaisQ.data?.itens;
  const contato = contatoQ.data?.contato;
  const identificadores = contatoQ.data?.identificadores;
  const conversasDoContato = conversasQ.data?.itens;
  const pedida = pedidaQ.data?.conversa;
  // 5.2.1: o fio é o da Tarefa enquanto a api não disser que a Conversa dela não existe (404, falha): aí cai no comportamento comum.
  const fixa = conversaFixaId !== undefined && !pedidaQ.error;
  const fio = canais && identificadores ? canaisDoFioNasTabelas(canais, identificadores) : undefined;

  // Quem controla o Canal por fora (os atalhos da ficha) espera ver o chat ao
  // clicar. Ajuste de estado durante a renderização, o padrão do React para
  // "reagir a uma prop mudar" sem efeito nem renderização a mais.
  const [canalVisto, setCanalVisto] = useState(canalSelecionado);
  if (canalSelecionado !== canalVisto) {
    setCanalVisto(canalSelecionado);
    setRegistro(null);
    // Outro Canal é outra Conversa: o compositor volta a escrever Mensagem (a nota é de cada Conversa).
    setModo("mensagem");
    setAnexos([]);
    // As cópias desta montagem eram da Conversa de antes; as da outra, se guardadas, voltam com ela.
    setEnderecos(null);
    setErrosDoEmail({});
    setEscolhaDeModelo(SEM_ESCOLHA);
    setGeracaoDoModelo((g) => g + 1);
    setErroDoModelo(null);
  }
  // O pedido de foco da tela (a ação rápida do Canal atual): fecha o que está por cima do fio e volta a "Mensagem".
  if (pedidoDeFoco !== focoVisto) {
    setFocoVisto(pedidoDeFoco);
    setRegistro(null);
    setModo("mensagem");
    setFocarCompositor((n) => n + 1);
  }

  const principal = identificadores?.find((i) => i.principal) ?? identificadores?.[0];
  const nomeDoContato = contato ? nomeDeExibicaoDoContato(contato, principal?.valorExibido ?? principal?.valor) : "";
  const primeiroNome = contato?.nome?.trim() || nomeDoContato.split(" ")[0] || "";

  /*
   * A Reunião do Contato: Tarefa de Tipo Reunião ligada a um Negócio em que ele
   * está vinculado (os Negócios do Contato vêm de `GET /negocios?contatoId=`).
   * A que está em andamento ganha a vez; senão, a próxima.
   */
  const negocios = negociosQ.data?.itens ?? [];
  const negociosDele = new Set(negocios.map((n) => n.id));
  /*
   * Fase 18 (D-18-08): o navegador não tem o Espaço inteiro. Os ids das Tarefas ligadas aos Negócios do Contato saem
   * de `state.links` (que fica na estrutura) e são garantidos num único pedido; só então a Reunião é procurada entre
   * elas. O hook ordena e junta os ids: o mesmo conjunto não pede de novo a cada renderização.
   */
  const idsDasTarefasDosNegocios: Id[] = [];
  for (const l of state.links) {
    if (l.fromType === "task" && l.toType === "deal" && negociosDele.has(l.toId)) idsDasTarefasDosNegocios.push(l.fromId);
    else if (l.toType === "task" && l.fromType === "deal" && negociosDele.has(l.fromId)) idsDasTarefasDosNegocios.push(l.toId);
  }
  useGarantirTarefas(idsDasTarefasDosNegocios);
  const idsDoConjunto = new Set(idsDasTarefasDosNegocios);
  const reunioes = state.tasks
    .filter((t) => idsDoConjunto.has(t.id))
    .filter((t) => t.lifecycle === "ativo")
    .filter(
      (t) =>
        state.taskTypes.find((tt) => tt.id === t.taskTypeId)?.name ===
        "Reunião",
    );
  /** O Negócio ao qual a Reunião está ligada: é dele que sai o valor. */
  const negocioDaReuniao = (reuniaoId: Id) => {
    const vinculo = state.links.find(
      (l) =>
        (l.fromId === reuniaoId && l.toType === "deal") ||
        (l.toId === reuniaoId && l.fromType === "deal"),
    );
    if (!vinculo) return undefined;
    const idDoNegocio = vinculo.fromId === reuniaoId ? vinculo.toId : vinculo.fromId;
    return negocios.find((n) => n.id === idDoNegocio);
  };

  /* Em andamento primeiro, depois a mais próxima: a call de agora é a que o
     Closer veio abrir, e as outras são o contexto. */
  const agenda = [...reunioes].sort((a, b) => {
    const viva = (t: Task) =>
      statusCategory(state, t) === "emAndamento" ? 0 : 1;
    return (
      viva(a) - viva(b) ||
      String(a.dueDate?.value ?? "9").localeCompare(
        String(b.dueDate?.value ?? "9"),
      )
    );
  });

  const reuniao =
    reunioes.find((t) => statusCategory(state, t) === "emAndamento") ??
    reunioes
      .filter((t) => statusCategory(state, t) !== "concluido")
      .sort((a, b) =>
        String(a.dueDate?.value ?? "9").localeCompare(
          String(b.dueDate?.value ?? "9"),
        ),
      )[0];
  const reuniaoAoVivo =
    reuniao !== undefined && statusCategory(state, reuniao) === "emAndamento";

  /*
    D-15: a aba abre no Canal da última Mensagem recebida do Contato; sem ela,
    D-14: no da Conversa mais recente. Depois disso a escolha é de quem atende.
    Um Canal que a tela mande e que não esteja (mais) na fileira é ignorado.
  */
  const naFileira = (id: Id | null | undefined): Id | undefined =>
    id !== null && id !== undefined && fio?.some((c) => c.canal.id === id) ? id : undefined;
  const canalDaAba =
    // 5.2.1: preso à Conversa da Tarefa, o Canal da aba é o dela; `canalSelecionado` e `canalAtivo` não mandam.
    (fixa ? naFileira(pedida?.canalId) : undefined) ??
    naFileira(canalSelecionado) ??
    naFileira(canalAtivo) ??
    naFileira(pedida?.canalId) ??
    naFileira(canalPreferidoId) ??
    (canais && identificadores && conversasDoContato
      ? (canalPadraoDeRespostaNasTabelas(canais, identificadores, conversasDoContato) ??
        canalDaAbaInicialNasTabelas(canais, identificadores, conversasDoContato))
      : undefined) ??
    null;
  const canal = canalDaAba ? canais?.find((ch) => ch.id === canalDaAba) : undefined;

  // D-14: a Conversa da aba é a deste Canal com o Contato — nunca a de outro
  // Canal do mesmo tipo. A que o fio foi mandado seguir ganha; senão a Conversa
  // aberta é a que recebe resposta e as resolvidas ficam como histórico.
  const doCanal = canal ? (conversasDoContato ?? []).filter((c) => c.canalId === canal.id) : [];
  const pedidaDestaAba: ConversaDaAba | undefined =
    pedida && canal && pedida.canalId === canal.id
      ? { id: pedida.id, canalId: pedida.canalId, situacao: pedida.situacao, ultimaRecebidaEm: null }
      : undefined;
  const conversa: ConversaDaAba | undefined =
    doCanal.find((c) => c.id === seguida) ?? pedidaDestaAba ?? (canal ? conversaDoCanal(doCanal, canal.id) : undefined);
  // A nota é da Conversa: sem Conversa no Canal da aba, o compositor só escreve a primeira Mensagem.
  const modoEfetivo: ModoDoCompositor = conversa ? modo : "mensagem";

  /*
    O rascunho da resposta no Canal da aba (do par Contato × Canal) e o da nota (da
    Conversa da aba): o desta montagem, se mudou nela; senão, o guardado fora do
    fio, que sobrevive à navegação. Escrever grava nos dois; enviar apaga.
  */
  const chaveDoRascunho = canal ? chaveDaResposta(contatoId, canal.id) : undefined;
  const draft = chaveDoRascunho ? (rascunhos[chaveDoRascunho] ?? lerTexto(chaveDoRascunho) ?? "") : "";
  const setDraft = (texto: string) => {
    if (!chaveDoRascunho) return;
    const chave = chaveDoRascunho;
    guardarTexto(chave, texto);
    setRascunhos((atual) => ({ ...atual, [chave]: texto }));
  };
  const chaveDaNotaDaAba = conversa ? chaveDaNota(conversa.id) : undefined;
  const textoDaNota = chaveDaNotaDaAba ? (notas[chaveDaNotaDaAba] ?? lerTexto(chaveDaNotaDaAba) ?? "") : "";
  const setTextoDaNota = (texto: string) => {
    if (!chaveDaNotaDaAba) return;
    const chave = chaveDaNotaDaAba;
    guardarTexto(chave, texto);
    setNotas((atual) => ({ ...atual, [chave]: texto }));
  };

  /*
    As Mensagens vêm em páginas de até 200 na ordem do fio (a mais antiga
    primeiro). Uma Conversa maior mostra as 200 ÚLTIMAS: o deslocamento sobe
    para `total - 200` assim que a primeira página diz o tamanho do fio.
  */
  const [posicao, setPosicao] = useState<{ readonly conversaId: string | undefined; readonly deslocamento: number }>({
    conversaId: undefined,
    deslocamento: 0,
  });
  const deslocamento = posicao.conversaId === conversa?.id ? posicao.deslocamento : 0;
  const mensagensQ = useMensagens(conversa?.id, { limite: LIMITES_CRM.paginaMaxima, deslocamento });
  // `keepPreviousData` mostra a página da Conversa anterior enquanto a nova chega: só vale a desta.
  const daConversa = (mensagensQ.data?.itens ?? []).filter((m) => m.conversaId === conversa?.id);
  const ultimaPagina = mensagensQ.data ? Math.max(0, mensagensQ.data.total - LIMITES_CRM.paginaMaxima) : 0;
  if (conversa && mensagensQ.data && daConversa.length > 0) {
    if (ultimaPagina !== deslocamento) setPosicao({ conversaId: conversa.id, deslocamento: ultimaPagina });
  }
  const mensagens = daConversa;
  // A citação só vale com a Mensagem ainda no fio (a Conversa pode ter trocado) e que o Canal sabe citar (hoje, o WhatsApp não oficial).
  const citando = respondendoA === null ? undefined : mensagens.find((m) => m.id === respondendoA && m.marcacaoExclusao === null);

  /*
    WP3 — ler é abrir: com o fio À VISTA (a aba do navegador visível, nenhum painel
    por cima) e a última página carregada, a Conversa fica lida até a recebida mais
    recente que o fio mostra (`marcarComoLida`, `PUT /conversas/:id/marcacao`). Uma
    vez por recebida nova; a que já está sem não lidas para o Membro não grava nada.
    A recusa é silenciosa: ler é efeito de abrir, não um gesto de quem atende, e a
    próxima abertura tenta de novo. Enquanto a página nova carrega (`isLoading`), o
    `keepPreviousData` ainda mostra a de antes: marcar por ela levaria o `lidaAte`
    para trás (a api grava o valor que recebe), então só a página certa conta.
  */
  const lidaAte =
    conversa && mensagensQ.data && !mensagensQ.isLoading && ultimaPagina === deslocamento ? ultimaRecebidaDoFio(mensagens) : undefined;
  const idDaConversa = conversa?.id;
  const naoLidasDaConversa = conversa?.naoLidas;
  const deveMarcarLida =
    idDaConversa !== undefined &&
    lidaAte !== undefined &&
    registro === null &&
    abaVisivel &&
    (naoLidasDaConversa === undefined || naoLidasDaConversa > 0);
  useEffect(() => {
    if (!deveMarcarLida || idDaConversa === undefined || lidaAte === undefined) return;
    const chave = `${idDaConversa}:${lidaAte}`;
    if (marcadaAte.current === chave) return;
    marcadaAte.current = chave;
    marcarComoLida(idDaConversa, lidaAte).catch(() => {
      if (marcadaAte.current === chave) marcadaAte.current = null;
    });
  }, [deveMarcarLida, idDaConversa, lidaAte, marcarComoLida]);

  /*
    WP3 (revisão) — o foco que atravessa a troca de Canal: a aba ativada pelo
    teclado, ou o campo de escrever depois do "Responder por" e da ação rápida do
    painel. O fio PRONTO no Canal pedido o põe lá (`tomarFocoNoFio`): o fio que
    acabou de montar depois de a tela navegar, ou este mesmo, quando a troca não
    navegou (um Canal sem Conversa, a ficha da Tarefa). Sem isto, o foco caía no
    <body> e quem usa teclado percorria a tela inteira para voltar ao fio.
  */
  const abasProntas = fio !== undefined && conversasDoContato !== undefined;
  const canalDaAbaId = canal?.id;
  useEffect(() => {
    if (!abasProntas || canalDaAbaId === undefined) return;
    const alvo = tomarFocoNoFio(contatoId, canalDaAbaId);
    // "aba": o seletor do tipo do Canal escolhido, na barra de Canais (era a aba ativa).
    if (alvo === "aba") raiz.current?.querySelector<HTMLElement>('[data-seletor-de-canal][data-ativo="true"] button[aria-haspopup="menu"]')?.focus();
    else if (alvo === "compositor") focarCampoDeEscrever(raiz.current);
  }, [abasProntas, contatoId, canalDaAbaId]);

  // O pedido da tela (`pedidoDeFoco`): o render já fechou o painel e voltou a "Mensagem"; aqui só o foco.
  useEffect(() => {
    if (focarCompositor > 0) focarCampoDeEscrever(raiz.current);
  }, [focarCompositor]);

  /*
    Fechamento · Frente C (U-004): a tecla do compositor (`TECLAS_DO_COMPOSITOR`). Ouvida no documento: o foco pode
    estar na lista da Caixa, nas abas, no cabeçalho. Não age com um diálogo por cima do fio (a confirmação do envio, um
    formulário), nem num campo em que a combinação escreve uma letra (no Mac, "Ç"; no Windows ela não escreve nada e
    vale também de dentro de um campo). Com a Tarefa ou a Reunião por cima do fio, fecha o painel e foca o campo no
    desenho seguinte, como o pedido da tela. O modo do compositor (Mensagem ou Nota interna) fica como está.
  */
  const painelPorCima = useRef(false);
  useEffect(() => {
    painelPorCima.current = registro !== null;
  });
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.defaultPrevented || !ehATeclaDoCompositor(evento)) return;
      if (alvoEditavel(evento.target) && evento.key.toLowerCase() !== "c") return;
      const fio = raiz.current;
      if (!fio || !dentroDaModalDoTopo(fio)) return;
      const campo = campoDeEscrever(fio);
      if (campo) {
        evento.preventDefault();
        if (campo !== document.activeElement) campo.focus();
        return;
      }
      if (!painelPorCima.current) return;
      evento.preventDefault();
      setRegistro(null);
      setFocarCompositor((n) => n + 1);
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, []);

  /*
    3.4.2 — o aviso de consentimento de marketing é a regra do CRM novo: o
    consentimento vigente (`consentimentoVigente`) da finalidade Marketing do
    Catálogo, para o tipo do Canal da aba, sobre o histórico de
    `GET /contatos/:id/consentimentos`. Vigente que não seja `concedido` (revogado,
    ou nenhum registro, ou Espaço sem a finalidade) dispara o aviso — a mesma conta
    que o fio antigo fazia e que `recusaPorFaltaDeConsentimento` aplica, no
    envio da api, ao modelo de marketing. É AVISO: o texto livre dentro da
    janela não é marketing e continua saindo. Sem a leitura (carregando ou falha)
    o fio não afirma nada. WP3: só no Canal que TEM Mensagem de modelo (o WhatsApp
    oficial, `foraDaJanela: "soModelo"`): a regra é do modelo de marketing, e no
    Canal sem modelo o aviso falava de algo que não existe ali.
  */
  const finalidadeDeMarketingId = state.catalog.find(
    (item) => item.kind === "finalidadeConsentimento" && item.name.toLowerCase() === "marketing",
  )?.id;

  // A Capacidade é do Canal da aba (D-02): o provedor muda a janela.
  const capacidades = canal ? capacidadesDoCanal({ channelType: canal.tipo, provider: canal.provedor }) : undefined;
  const temModelo = capacidades?.foraDaJanela === "soModelo";
  const semConsentimentoDeMarketing =
    canal !== undefined &&
    temModelo &&
    consentimentosQ.data !== undefined &&
    (finalidadeDeMarketingId === undefined ||
      consentimentoVigente(consentimentosQ.data.itens, finalidadeDeMarketingId, canal.tipo)?.decisao !== "concedido");
  // D-16-10: só as categorias de arquivo e os tipos que o Canal da aba envia (`sendableMediaTypes`).
  const tiposDoCanal = capacidades ? tiposAceitosParaOCanal(capacidades.sendableMediaTypes) : [];
  // D-17-18: quantos arquivos a Mensagem deste Canal leva (10 no e-mail, 1 nos outros).
  const limiteDeArquivos = capacidades ? maxAnexosDoCanal(capacidades) : 1;
  const categoriasDoCanal = CATEGORIAS_DE_ARQUIVO.map((c) => ({
    ...c,
    tipos: tiposDoCanal.filter((tipo) => categoriaDaMidia(tipo) === c.categoria),
  })).filter((c) => c.tipos.length > 0);
  /*
    17-15 (D-17-19) — assunto e cópias só no Canal que os tem (`hasSubjectAndCopies`, o e-mail) E numa Conversa que já existe: a
    primeira Mensagem de uma Conversa nova sai por `POST /conversas`, que não leva assunto nem cópias, e mostrar o campo ali
    seria prometer um envio que não acontece. A sugestão do assunto é a resposta ao da última recebida da página carregada
    (`assuntoDaResposta`, sem empilhar `Re:`); o servidor também a completa quando o assunto chega vazio (17-07).
  */
  const comEmail = capacidades?.hasSubjectAndCopies === true && conversa !== undefined;
  const ultimaRecebida = [...mensagens].reverse().find((m) => m.direcao === "recebida");
  const assuntoSugerido = assuntoDaResposta(ultimaRecebida?.assunto);
  // O Assunto editado nesta montagem; senão o editado antes (guardado fora do fio); senão a sugestão.
  const assunto =
    assuntoEditado !== null && assuntoEditado.conversaId === conversa?.id
      ? assuntoEditado.texto
      : ((conversa ? lerTexto(chaveDoAssunto(conversa.id)) : undefined) ?? assuntoSugerido);
  // Para, Cópia e Cópia oculta da Conversa da aba: os desta montagem, ou os guardados fora do fio.
  const { para, copia, copiaOculta } =
    enderecos !== null && enderecos.conversaId === conversa?.id
      ? enderecos
      : {
          para: (conversa ? lerTexto(chaveDoEndereco(conversa.id, "para")) : undefined) ?? "",
          copia: (conversa ? lerTexto(chaveDoEndereco(conversa.id, "copia")) : undefined) ?? "",
          copiaOculta: (conversa ? lerTexto(chaveDoEndereco(conversa.id, "copiaOculta")) : undefined) ?? "",
        };
  /** Escreve os três endereços da Conversa da aba, aqui e no guardado. */
  const mudarEnderecos = (proximo: { readonly para: string; readonly copia: string; readonly copiaOculta: string }) => {
    const id = conversa?.id;
    setEnderecos({ conversaId: id, ...proximo });
    if (id === undefined) return;
    guardarTexto(chaveDoEndereco(id, "para"), proximo.para);
    guardarTexto(chaveDoEndereco(id, "copia"), proximo.copia);
    guardarTexto(chaveDoEndereco(id, "copiaOculta"), proximo.copiaOculta);
  };
  // D-17-15: o "De:" só aparece quando quem escreveu NÃO é o Contato da Conversa (um colega dele que respondeu no fio).
  const emailsDoContato = new Set((identificadores ?? []).filter((i) => i.tipo === "email").map((i) => i.valor.trim().toLowerCase()));
  const horasDaJanela = capacidades?.responseWindowHours;
  const abertaAte =
    horasDaJanela !== undefined && conversa?.ultimaRecebidaEm
      ? new Date(Date.parse(conversa.ultimaRecebidaEm) + horasDaJanela * 3_600_000)
      : null;
  const janelaFechada = abertaAte !== null && agora > abertaAte.getTime();
  /*
    RN-CXE-19 e 7.2.6 — o WhatsApp oficial só aceita Mensagem de modelo aprovada pelo provedor fora da janela de 24 h E antes
    da primeira mensagem do Contato (a empresa só abre a conversa com modelo). "Sem nenhuma recebida" só vale quando o fio SABE
    que não há: sem Conversa, ou uma da lista do Contato com `ultimaRecebidaEm` nulo (a Conversa que só veio de
    `GET /conversas/:id` não diz). Em vez de deixar o envio falhar no clique, o compositor troca o texto pelo seletor de modelo
    ou, sem modelo enviável, se desliga dizendo por quê. Quem decide de verdade é a api: a recusa `JANELA_EXPIRADA` traz os
    modelos (`modelosDaRecusa`) e basta para o seletor aparecer mesmo quando a conta local não fechou a janela.
  */
  const modelos = useModelosEnviaveis(canal);
  const daRecusa = canal && modelosDaRecusa?.canalId === canal.id ? modelosDaRecusa.itens : [];
  const modelosParaEscolher = modelos.enviaveis.length > 0 ? modelos.enviaveis : daRecusa;
  const recebidaConhecida = conversa === undefined || doCanal.some((c) => c.id === conversa.id);
  const semRecebida = conversa === undefined || (recebidaConhecida && !conversa.ultimaRecebidaEm);
  const exigeModelo = capacidades?.foraDaJanela === "soModelo" && (janelaFechada || semRecebida || daRecusa.length > 0);
  const comSeletorDeModelo = exigeModelo && modelosParaEscolher.length > 0;
  const semModeloParaEnviar = exigeModelo && !modelos.carregando && modelosParaEscolher.length === 0;
  /*
    Sessão 8 — no Instagram não existe modelo: antes da primeira mensagem do
    Contato, ou depois das 24 h, só ele reabre a conversa. A api recusa com as
    mesmas frases do domínio; o compositor se desliga antes, dizendo por quê.
  */
  const soOContatoReabre =
    capacidades?.foraDaJanela === "bloqueado" && (janelaFechada || !conversa?.ultimaRecebidaEm)
      ? janelaFechada
        ? fraseDaJanelaBloqueada(horasDaJanela ?? 24)
        : FRASE_SO_RESPONDE
      : undefined;

  const motivoDeConexao =
    canal?.conexao === "com_erro"
      ? "O Canal está com erro de conexão."
      : canal?.conexao === "desconectada"
        ? "O Canal está desconectado. Reconecte-o para enviar."
        : undefined;
  const fraseSemModelo = `${
    janelaFechada
      ? "A janela de resposta expirou e este Canal não tem Mensagem de modelo aprovada: não dá para enviar agora."
      : "O Contato ainda não mandou Mensagem por este Canal e ele não tem Mensagem de modelo aprovada: não dá para começar a Conversa."
  } Sincronize os modelos na ficha do Canal ou aprove um na Meta.`;
  /*
    WP3 (crm-16, escritor-C-19) — o que o CANAL impede, dito antes de digitar: a
    janela fechada sem saída por modelo e a regra do Instagram aparecem acima do
    campo, com a mesma frase que o Enviar desligado diz, em vez de só no `title`
    do botão depois de a pessoa escrever a resposta inteira.
  */
  const avisoDoCompositor = semModeloParaEnviar
    ? fraseSemModelo
    : soOContatoReabre ?? (janelaFechada && !exigeModelo ? "A janela de resposta expirou." : undefined);
  /*
    WP3 (revisão, crm-16) — o Canal sem Conversa em que a empresa NÃO pode começar
    (o Instagram, que só responde a quem escreveu; o WhatsApp oficial sem modelo
    aprovado): o vazio não promete "a sua primeira Mensagem" e o campo fica
    desligado, descrito pelo aviso logo acima dele. Uma instrução só na tela.
  */
  const semComoComecar = conversa === undefined && (soOContatoReabre !== undefined || semModeloParaEnviar);
  const dicaDoVazio = semComoComecar
    ? "A Conversa nasce quando o Contato escrever por este Canal."
    : comSeletorDeModelo
      ? "A Conversa nasce quando a Mensagem do Contato chega, ou agora, com uma Mensagem de modelo escolhida abaixo."
      : "A Conversa nasce quando a Mensagem do Contato chega, ou agora, com a sua primeira Mensagem, escrita abaixo.";
  /**
   * O que impede o "+" de anexar (§10, dito no próprio botão): sem Conversa não há
   * onde o arquivo entrar; com o envio impedido pelo Canal, o arquivo não sairia.
   */
  const motivoSemAnexo = !conversa ? "Abra a Conversa com uma Mensagem antes de anexar um arquivo." : avisoDoCompositor;
  /*
    WP3 (revisão, crm-16, crm-26) — UMA mensagem por regra. Quando o compositor já
    diz o que o Canal permite (o aviso acima do campo, ou o seletor de modelo), a
    linha de regra fica só com o horário da janela, sem tom de alerta e sem repetir
    o "só Mensagem de modelo". O alerta da faixa fica para o Canal fora do ar.
  */
  const compositorDizARegra = avisoDoCompositor !== undefined || comSeletorDeModelo;
  const bloqueio = enviando
    ? "Enviando a Mensagem…"
    : !canal
      ? "Este Contato não tem Canal."
      : exigeModelo && modelos.carregando && modelosParaEscolher.length === 0
        ? "Carregando as Mensagens de modelo…"
        : semModeloParaEnviar
          ? fraseSemModelo
          : soOContatoReabre
            ? soOContatoReabre
            : comSeletorDeModelo
              ? (escolhaDeModelo.pedido === undefined ? escolhaDeModelo.motivo : motivoDeConexao)
              : motivoDeConexao
                ? motivoDeConexao
                : janelaFechada
                  ? "A janela de resposta expirou."
                  : anexos.length > 0 && !conversa
                    ? "Abra a Conversa com uma Mensagem antes de anexar um arquivo."
                    : draft.trim() === "" && anexos.length === 0
                      ? conversa
                        ? "Escreva a Mensagem antes de enviar."
                        : "Escreva a primeira Mensagem antes de enviar."
                      : undefined;

  /*
    D-15 — "Responder por": muda a aba. O Canal de nenhuma Conversa existente
    muda (INV-CXE-04), e nada é gravado: a Conversa do outro Canal já existe, ou
    nasce com a primeira Mensagem.
  */
  /** Depois de enviar, ao trocar de Canal ou a tela mandar outro: o seletor volta ao começo e a recusa antiga some. */
  const reiniciarModelo = () => {
    setEscolhaDeModelo(SEM_ESCOLHA);
    setGeracaoDoModelo((g) => g + 1);
    setErroDoModelo(null);
  };

  /** Para, Cópia e Cópia oculta valem para UMA Mensagem da Conversa: saem do campo, e do guardado, ao enviar (o assunto fica). */
  const limparEnderecosDoEmail = () => {
    mudarEnderecos({ para: "", copia: "", copiaOculta: "" });
    setErrosDoEmail({});
  };

  /**
   * A troca de Canal pela aba ou pelo "Responder por": o que vale para UMA Mensagem (o arquivo, a citação, o modelo
   * escolhido) fica para trás; o rascunho e as cópias ficam guardados com o Canal e a Conversa deles, e voltam com eles.
   */
  const irParaOCanal = (canalId: Id) => {
    setCanalAtivo(canalId);
    setRegistro(null);
    setModo("mensagem");
    onCanalChange?.(canalId);
    setAnexos([]);
    setAnexando(false);
    setRespondendoA(null);
    setEnderecos(null);
    setErrosDoEmail({});
    reiniciarModelo();
    setErro(null);
  };

  const trocarCanalDeResposta = (canalId: Id) => {
    // 5.2.1: na ficha da Tarefa escolher outro Canal é trocar o Canal DA TAREFA (a ficha confirma e troca o Vínculo): a aba
    // e o compositor ficam onde estão até a Conversa da Tarefa mudar de fato.
    if (fixa && canalId !== canal?.id) {
      aoTrocarCanalDaTarefa?.(canalId);
      return;
    }
    const escolhido = canais?.find((ch) => ch.id === canalId);
    // Escolher por onde responder é ir escrever: o foco vai ao campo, aqui ou no fio da Conversa para onde a tela navegar.
    pedirFocoNoFio(contatoId, canalId, "compositor");
    irParaOCanal(canalId);
    setAviso(`Respondendo por ${escolhido ? rotuloDoCanalNasTabelas(escolhido) : "outro Canal"}.`);
  };

  /** A aba: a do Canal atual fecha o painel por cima do fio; a de outro Canal troca de Canal (e, na Caixa, de Conversa). */
  const trocarAba = (canalId: Id) => {
    if (canalId === canal?.id || fixa) {
      setRegistro(null);
      return;
    }
    setAviso(null);
    // Ativada pelo teclado, a aba continua com o foco depois da troca, mesmo quando a tela navega e o fio remonta.
    pedirFocoNoFio(contatoId, canalId, "aba");
    irParaOCanal(canalId);
  };

  const trocarModo = (proximo: ModoDoCompositor) => {
    setModo(proximo);
    // O aviso do envio ("Mensagem enviada.") e a recusa eram do outro modo.
    setAviso(null);
    setErro(null);
    setAnexando(false);
  };

  /*
    Os arquivos escolhidos são pré-conferidos (tipo do Canal e teto de cada um); a api confere de novo ao pedir o ticket.
    Fora do e-mail a Mensagem leva UM arquivo e o último escolhido substitui o anterior, como sempre foi. No e-mail (D-17-18)
    a lista cresce até `maxAnexosDoCanal` e a soma não passa de 20 MB: o arquivo que estouraria um dos dois limites não entra,
    e a frase diz qual, ANTES de qualquer ticket ou envio ao bucket.
  */
  const escolherArquivos = (escolhidos: readonly File[]) => {
    if (escolhidos.length === 0) return;
    setAviso(null);
    if (limiteDeArquivos <= 1) {
      const [arquivo] = escolhidos;
      const recusa = arquivo ? recusaDoAnexoDaMensagem(arquivo, tiposDoCanal) : undefined;
      if (recusa || !arquivo) {
        setErro(recusa ?? null);
        return;
      }
      setErro(null);
      setAnexos([{ arquivo, progresso: 0 }]);
      setAnexando(false);
      return;
    }
    let lista = anexos;
    let recusa: string | undefined;
    for (const arquivo of escolhidos) {
      const doTipo = recusaDoAnexoDaMensagem(arquivo, tiposDoCanal);
      if (doTipo) {
        recusa ??= doTipo;
        continue;
      }
      if (lista.length >= limiteDeArquivos) {
        recusa ??= `${capacidades?.hasSubjectAndCopies ? "Um e-mail" : "Uma Mensagem"} leva até ${limiteDeArquivos} arquivos.`;
        break;
      }
      const soma = capacidades?.hasSubjectAndCopies ? validarTamanhoDoEmail([...lista.map((a) => a.arquivo.size), arquivo.size]) : undefined;
      if (soma && !soma.ok) {
        recusa ??= limparTextoDoDominio(soma.error);
        continue;
      }
      lista = [...lista, { arquivo, progresso: 0 }];
    }
    setAnexos(lista);
    setErro(recusa ?? null);
    if (recusa === undefined) setAnexando(false);
  };

  /** A falha vira a frase da api (janela fechada, sem consentimento, Canal arquivado…) e o texto fica no campo. */
  const recusar = (falha: unknown) => {
    setAviso(null);
    if (falha instanceof ErroDeApi) {
      // 7.3: a recusa de variável ou de modelo aparece junto do campo do seletor; a de janela leva os modelos a escolher.
      if (canal && falha.codigo === "JANELA_EXPIRADA" && falha.modelos && falha.modelos.length > 0) setModelosDaRecusa({ canalId: canal.id, itens: falha.modelos });
      if (comSeletorDeModelo && (falha.campo === "variaveis" || falha.campo === "modeloId")) {
        setErroDoModelo({ texto: falha.message, campo: falha.campo });
        setErro(null);
        return;
      }
    }
    setErro(falha instanceof ErroDeApi ? falha.message : "Não foi possível enviar a Mensagem. Tente de novo.");
  };

  /*
    Com Conversa no Canal da aba, a Mensagem vai para ela (`POST /mensagens`).
    Sem ela, a Conversa nasce COM a primeira Mensagem (`POST /conversas`,
    INV-CXE-05, F14-D-07): não existe Conversa vazia. O Canal da Conversa é o da
    aba, para sempre (INV-CXE-04).
  */
  const enviar = async () => {
    if (enviandoRef.current || !canal) return;
    // Os endereços já foram conferidos ao pedir o envio; conferir de novo aqui é a rede de segurança (T-17-67).
    const enderecos = comEmail ? enderecosDosCampos({ para, copia, copiaOculta }) : undefined;
    if (enderecos && !enderecos.ok) {
      setErrosDoEmail(enderecos.erros);
      setConfirmandoEnvio(false);
      return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    setErroDoModelo(null);
    // 7.3: com o seletor a Mensagem sai como modelo (o servidor grava o texto preenchido); sem ele, o texto livre de sempre.
    const pedidoDeModelo = comSeletorDeModelo ? escolhaDeModelo.pedido : undefined;
    try {
      if (comSeletorDeModelo && !pedidoDeModelo) return;
      if (conversa) {
        /*
          Com arquivo (D-16-10): o ticket reserva o objeto (a api já confere tipo, tamanho e Canal), os
          bytes sobem direto ao bucket pela URL assinada e só então a Mensagem sai com a referência do
          arquivo. Se o arquivo não chega ao bucket nada é gravado e ele continua escolhido.
        */
        let anexosEnviados: ReferenciaDeAnexoEnviado[] | undefined;
        if (anexos.length > 0 && !pedidoDeModelo) {
          // D-17-18: o teto de 20 MB do e-mail é conferido de novo aqui, antes de pedir o primeiro ticket (T-17-68).
          const soma = capacidades?.hasSubjectAndCopies ? validarTamanhoDoEmail(anexos.map((a) => a.arquivo.size)) : undefined;
          if (soma && !soma.ok) {
            setAviso(null);
            setErro(limparTextoDoDominio(soma.error));
            return;
          }
          // Em sequência, um ticket e um envio ao bucket por arquivo; falhou um, nada é gravado e a lista toda segue escolhida.
          const referencias: ReferenciaDeAnexoEnviado[] = [];
          for (const { arquivo } of anexos) {
            const ticket = await pedirTicketDeAnexo({
              conversaId: conversa.id,
              nome: arquivo.name,
              tipoDeMidia: normalizarTipoDeMidia(arquivo.type),
              tamanhoBytes: arquivo.size,
            });
            const progredir = (progresso: number) =>
              setAnexos((atual) => atual.map((item) => (item.arquivo === arquivo ? { ...item, progresso } : item)));
            const subiu = await enviarBytesAoBucket(ticket.uploadUrl, arquivo, progredir);
            if (!subiu) {
              progredir(0);
              setAviso(null);
              setErro("O arquivo não chegou ao armazenamento. Tente de novo.");
              return;
            }
            referencias.push({ submissionId: ticket.submissionId, objectId: ticket.objectId });
          }
          anexosEnviados = referencias;
        }
        const enviada = await enviarMensagem({
          conversaId: conversa.id,
          direcao: "enviada",
          conteudo: pedidoDeModelo ? "" : anexos.length > 0 && draft.trim() === "" ? "" : draft,
          ...(pedidoDeModelo ? { modeloId: pedidoDeModelo.modeloId, variaveis: pedidoDeModelo.variaveis } : {}),
          ...(anexosEnviados ? { anexos: anexosEnviados } : {}),
          ...(citando ? { emRespostaAId: citando.id } : {}),
          // 17-15 (D-17-19): só o e-mail leva assunto e cópias; nos outros Canais o corpo é o de sempre.
          ...(comEmail && assunto.trim() !== "" ? { assunto: assunto.trim() } : {}),
          ...(enderecos?.ok && enderecos.enderecos.length > 0 ? { enderecosAdicionais: enderecos.enderecos } : {}),
        });
        setRecemEnviada(enviada.id);
        setRespondendoA(null);
        setAnexos([]);
        limparEnderecosDoEmail();
        setAviso("Mensagem enviada.");
      } else {
        const nova = await abrirConversa({
          canalId: canal.id,
          contatoId,
          mensagem: pedidoDeModelo ? { conteudo: "", modeloId: pedidoDeModelo.modeloId, variaveis: pedidoDeModelo.variaveis } : { conteudo: draft },
        });
        // A Conversa nova vai ao cache ANTES de a tela saber dela: a página que navega até ela já a tem, sem o "Carregando".
        guardarConversaNoCache({ conversa: nova.conversa, canal: nova.canal });
        setAberta(nova.conversa.id);
        setRecemEnviada(nova.primeiraMensagem.id);
        setAviso("Conversa aberta e Mensagem enviada.");
        onConversaAberta?.(nova.conversa.id, nova.primeiraMensagem.id);
      }
      setDraft("");
      setErro(null);
      reiniciarModelo();
    } catch (falha) {
      recusar(falha);
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
      setConfirmandoEnvio(false);
    }
  };

  const nomesDosArquivos = anexos.map((a) => a.arquivo.name).join(", ");

  /** O clique em Enviar (ou Enter): no e-mail, endereço inválido para aqui, ao lado do campo, antes da confirmação. */
  const pedirEnvio = () => {
    if (comEmail) {
      const conferidos = enderecosDosCampos({ para, copia, copiaOculta });
      if (!conferidos.ok) {
        setErrosDoEmail(conferidos.erros);
        setAviso(null);
        return;
      }
    }
    setErrosDoEmail({});
    setConfirmandoEnvio(true);
  };

  /*
    WP3 — a nota interna é uma Mensagem `interna` da Conversa (DO-CXE-08: a
    Conversa não recebe Comentário; a manifestação interna é Mensagem): grava por
    `POST /mensagens` com `direcao: "interna"`, que a api nunca põe na fila de
    envio, e aparece no fio para a equipe. Não sai da plataforma, então não pede
    confirmação (§12 é para o que sai). A regra de forma é a do domínio
    (`validarNovaMensagem`, a mesma do endpoint), conferida ANTES de ir à api; um
    `ref` e o botão desligado em voo seguram o duplo clique, e a recusa da api
    aparece aqui com o texto no campo.
  */
  const registrarNota = async () => {
    if (salvandoNotaRef.current || !conversa) return;
    const conteudo = textoDaNota.trim();
    if (conteudo === "") {
      setAviso(null);
      setErro("Escreva a nota antes de registrar.");
      return;
    }
    const valida = validarNovaMensagem({ conversaId: conversa.id, direcao: "interna", conteudo });
    if (!valida.ok) {
      setAviso(null);
      setErro(limparTextoDoDominio(valida.error));
      return;
    }
    salvandoNotaRef.current = true;
    setSalvandoNota(true);
    try {
      const nota = await enviarMensagem({ conversaId: conversa.id, direcao: "interna", conteudo });
      setRecemEnviada(nota.id);
      setTextoDaNota("");
      setErro(null);
      setAviso("Nota interna registrada no fio: só a equipe a vê.");
    } catch (falha) {
      setAviso(null);
      setErro(falha instanceof ErroDeApi ? falha.message : "Não foi possível registrar a nota. Tente de novo.");
    } finally {
      salvandoNotaRef.current = false;
      setSalvandoNota(false);
    }
  };

  if (contatoQ.error || canaisQ.error || conversasQ.error) {
    const naoAchou = contatoQ.error instanceof ErroDeApi && contatoQ.error.status === 404;
    return (
      <EmptyState
        title={naoAchou ? "Contato não encontrado." : "Não foi possível carregar a Conversa."}
        hint={naoAchou ? "Ele pode estar em outro Espaço de Trabalho ou ter sido removido." : "Pode ser o servidor ou a conexão."}
        {...(naoAchou
          ? {}
          : {
              action: (
                <Button
                  size="sm"
                  onClick={() => {
                    void contatoQ.mutate();
                    void canaisQ.mutate();
                    void conversasQ.mutate();
                  }}
                >
                  Tentar de novo
                </Button>
              ),
            })}
      />
    );
  }

  if (!fio || !conversasDoContato || (fixa && !pedida)) {
    return (
      <p role="status" className="app-sm p-3" style={{ color: "var(--texto-3)" }}>
        Carregando a Conversa…
      </p>
    );
  }

  if (!fio.some((c) => c.alcancavel)) {
    return (
      <EmptyState
        title="Nenhum Canal deste Espaço alcança este Contato."
        hint="Sem um Identificador do tipo de um Canal ativo não há por onde conversar."
      />
    );
  }

  /*
    A regra do Canal da aba (D-13), dita onde ela morde e só quando morde: a janela
    de resposta (o Canal que a tem), o Canal fora do ar e a conexão simulada. O nome
    e o provedor do Canal já estão na aba; aqui vai só a regra. Não vale para a nota.
  */
  const regraVisivel =
    canal !== undefined &&
    capacidades !== undefined &&
    registro !== "reuniao" &&
    modoEfetivo === "mensagem" &&
    (capacidades.responseWindowHours !== undefined || canal.conexao !== "conectada" || canal.conexaoSimulada);
  // A janela fechada só pede alerta quando nada abaixo diz a regra; o Canal fora do ar, sempre.
  const regraEmAlerta = (janelaFechada && !compositorDizARegra) || canal?.conexao === "com_erro" || canal?.conexao === "desconectada";
  const textoDaJanela =
    capacidades?.responseWindowHours === undefined
      ? undefined
      : janelaFechada && abertaAte
        ? `Janela expirada em ${fmt.instant(abertaAte.toISOString())}${temModelo && !compositorDizARegra ? ": só Mensagem de modelo aprovada" : ""}`
        : abertaAte
          ? `Janela de resposta até ${fmt.instant(abertaAte.toISOString())}`
          : `Janela de ${capacidades.responseWindowHours} h depois da Mensagem do Contato`;
  /*
    O aviso de consentimento é do modelo de MARKETING: só aparece quando há
    Mensagem de modelo para escolher neste Canal. Sem modelo, falava de algo que
    não existe ali (e somava uma terceira faixa à regra da janela).
  */
  const avisoDeConsentimento =
    semConsentimentoDeMarketing && modelosParaEscolher.length > 0 && registro !== "reuniao" && modoEfetivo === "mensagem";
  const rotuloDaReuniao = agenda.length > 1 ? `Reuniões (${fmt.number(agenda.length)})` : "Reunião";
  /*
    No "Responder por", o Canal em que só o Contato começa a conversa (o Instagram)
    e em que ele nunca escreveu fica desligado, com a frase do domínio, em vez de
    levar a pessoa a um compositor que não envia.
  */
  const motivoDoCanalDeResposta = (opcao: Canal): string | undefined =>
    capacidadesDoCanal({ channelType: opcao.tipo, provider: opcao.provedor }).foraDaJanela === "bloqueado" &&
    !conversasDoContato.some((c) => c.canalId === opcao.id)
      ? FRASE_SO_RESPONDE
      : undefined;
  /*
    A barra de Canais (pedido do dono, 2026-12-03): todos os Canais ativos, agrupados por tipo na tela, na ordem da
    plataforma. O que não serve agora fica no menu, desligado, dizendo por quê: o Contato sem o Identificador do tipo
    (mesmo com uma Conversa antiga ali), e, sem Conversa no Canal, a conexão caída ou o Instagram em que só o Contato
    começa. Com Conversa, o Canal fora do ar continua escolhível: o histórico é dele, e a linha de regra diz o resto.
    5.2.1: presa à Conversa da Tarefa, só o Canal dela.
  */
  const opcoesDaBarra: OpcaoDaBarraDeCanais[] = fio
    .filter(({ canal: daFileira }) => !fixa || daFileira.id === canal?.id)
    .map(({ canal: daFileira, alcancavel }) => {
      const conversasNoCanal = conversasDoContato.filter((c) => c.canalId === daFileira.id).length;
      const motivo = !alcancavel
        ? `Este Contato não tem ${ROTULO_DO_TIPO_DE_IDENTIFICADOR[TIPO_DE_IDENTIFICADOR_DO_CANAL[daFileira.tipo]]}.`
        : conversasNoCanal > 0
          ? undefined
          : daFileira.conexao === "com_erro"
            ? "Canal com erro de conexão: reconecte para começar uma Conversa por ele."
            : daFileira.conexao === "desconectada"
              ? "Canal desconectado: reconecte para começar uma Conversa por ele."
              : motivoDoCanalDeResposta(daFileira);
      return { canal: daFileira, conversas: conversasNoCanal, ...(motivo !== undefined ? { motivo } : {}) };
    });
  // O nome do campo de escrever: o rótulo dele e o texto da Dica que mostra a tecla do compositor.
  const rotuloDoCampo = conversa ? `Escrever para ${nomeDoContato}` : "Primeira Mensagem";
  /*
    Onde a empresa não pode começar a Conversa (sem Canal, ou só o Contato começa), o campo fica desligado, e a tecla do
    compositor não o alcança (`campoDeEscrever` pula o desligado): ele não a anuncia nem a mostra (Fechamento · Frente C).

    Terceira passada · P3-3 (U-083): numa Conversa que JÁ existe, o campo também se desliga quando o Canal impede o envio
    (o aviso acima do campo, `avisoDoCompositor`): a janela fechada do Instagram, que só o Contato reabre, e o WhatsApp
    oficial sem Mensagem de modelo aprovada. Antes o aviso aparecia, o Enviar ficava bloqueado e o campo seguia aceitando
    uma resposta inteira que não ia sair. Sem Conversa é a mesma conta de antes (`semComoComecar`). O rascunho guardado
    do par Contato × Canal fica no campo desligado e volta a valer quando o Contato escrever. Onde só sai Mensagem de modelo
    (`exigeModelo`), o texto livre nunca sai: enquanto os modelos carregam o campo também fica desligado, e depois vira o
    seletor ou continua desligado (assim ele não se desliga com o foco dentro quando a lista chega vazia).
  */
  const campoLigado = Boolean(canal) && avisoDoCompositor === undefined && !exigeModelo;
  /*
    O que o campo diz por dentro: com o Canal impedindo, o porquê em poucas palavras (o aviso acima diz a frase inteira).
    Na Conversa que já existe e que só o Contato destrava (o Instagram), o campo diz o que falta, sem o verbo "reabrir":
    o "Reabrir" do cabeçalho da Conversa resolvida (U-107) reabre o ATENDIMENTO e fica ligado, e um "só o Contato pode
    reabrir" logo abaixo dele contradizia o botão. A frase do aviso vem do domínio (`fraseDaJanelaBloqueada`) e continua
    com o verbo: trocá-lo é do dono do domínio.
  */
  const placeholderDoCampo =
    canal && avisoDoCompositor !== undefined
      ? conversa === undefined
        ? "Só o Contato pode começar esta Conversa"
        : soOContatoReabre !== undefined
          ? "Aguardando o Contato escrever"
          : semModeloParaEnviar
            ? "Sem Mensagem de modelo aprovada para enviar"
            : "A janela de resposta expirou"
      : canal && exigeModelo
        ? "Carregando as Mensagens de modelo…"
        : conversa
          ? "Digite uma Mensagem"
          : "Escreva a primeira Mensagem";

  return (
    <div ref={raiz} className={cn("flex h-full min-h-0 flex-col", !flush && "painel")}>
      <ConfirmDialog
        open={confirmandoEnvio}
        title={`Enviar a ${nomeDoContato} por ${canal ? rotuloDoCanalNasTabelas(canal) : ""}?`}
        description={`${conversa ? "Esta Mensagem sai da plataforma." : "Esta é a primeira Mensagem: ela abre a Conversa neste Canal e sai da plataforma."} Depois de enviada, nada aqui a apaga do lado de quem recebeu.`}
        confirmLabel="Enviar"
        // §12 continua: a confirmação fica, com o foco no Enviar, então Enter e Enter envia.
        focoInicial="confirmar"
        {...(enviando ? { confirmDisabledReason: "Enviando a Mensagem…" } : {})}
        confirmCarregando={enviando}
        onConfirm={() => void enviar()}
        onCancel={() => setConfirmandoEnvio(false)}
      >
        <p
          className="app-base rounded-[var(--r-controle)] px-3 py-2 [overflow-wrap:anywhere]"
          style={{ background: "var(--superficie-2)", color: "var(--texto)" }}
        >
          {comSeletorDeModelo ? escolhaDeModelo.texto : draft.trim() !== "" ? draft : anexos.length > 0 ? `${anexos.length > 1 ? "Arquivos" : "Arquivo"}: ${nomesDosArquivos}` : ""}
        </p>
        {!comSeletorDeModelo && draft.trim() !== "" && anexos.length > 0 ? (
          <p className="app-sm mt-2" style={{ color: "var(--texto-3)" }}>
            Com {anexos.length > 1 ? "os arquivos" : "o arquivo"} {nomesDosArquivos}
          </p>
        ) : null}
      </ConfirmDialog>

      {/* ── a barra de Canais: um seletor por tipo, a Reunião logo depois e a Tarefa no canto ── */}
      <BarraDeCanais
        opcoes={opcoesDaBarra}
        ativoId={canal?.id}
        aoEscolher={trocarAba}
        depois={
          /*
            A Reunião e a Tarefa NÃO são Canais e nada sai da plataforma por elas. A
            Reunião só existe quando o Contato tem uma (a call do Closer, no meio do
            atendimento): aí ela entra na fileira, com o nome à vista, como os tipos.
            O ponto "ao vivo" mora DENTRO do botão, no canto (posição, nunca
            transform), e o estado vai ao leitor de tela pela descrição da Dica.
          */
          agenda.length > 0 ? (
            <Dica texto={rotuloDaReuniao} textoEhONome lado="baixo" {...(reuniaoAoVivo ? { detalhe: "Em andamento" } : {})}>
              <button
                type="button"
                aria-label={rotuloDaReuniao}
                aria-expanded={registro === "reuniao"}
                data-ao-vivo={reuniaoAoVivo || undefined}
                onClick={() => setRegistro((atual) => (atual === "reuniao" ? null : "reuniao"))}
                className={cn(
                  "seletor-de-canal relative flex items-center gap-1.5 rounded-[var(--r-controle)] px-2 py-1 transition-colors",
                  registro === "reuniao"
                    ? "bg-[var(--acento-lavado)] text-[var(--acento)]"
                    : "text-[var(--texto-3)] hover:bg-[var(--superficie-2)] hover:text-[var(--texto)]",
                )}
              >
                <Icone de={Video} tamanho="xs" />
                <span className="app-sm font-medium">{rotuloDaReuniao}</span>
                {reuniaoAoVivo ? <span aria-hidden="true" className="ponto-ao-vivo pilula-ponto" /> : null}
              </button>
            </Dica>
          ) : null
        }
        fim={
          <span className="flex shrink-0 items-center gap-1">
            {/*
              O desenho diz a ação (criar, não ver Tarefas). Na Caixa o nome é o dos
              outros dois gatilhos do mesmo diálogo, "Criar Tarefa"; nas fichas o
              botão abre o formulário curto, cujo envio já se chama "Criar Tarefa".
            */}
            {aoCriarTarefa ? (
              <BotaoDeIcone
                rotulo="Criar Tarefa"
                icone={ListPlus}
                ladoDaDica="baixo"
                onClick={aoCriarTarefa}
                {...(motivoSemTarefa ? { desligadoPor: motivoSemTarefa } : {})}
              />
            ) : (
              <BotaoDeIcone
                rotulo="Nova Tarefa"
                icone={ListPlus}
                ladoDaDica="baixo"
                expandido={registro === "tarefa"}
                onClick={() => setRegistro((atual) => (atual === "tarefa" ? null : "tarefa"))}
                {...(motivoSemTarefa ? { desligadoPor: motivoSemTarefa } : {})}
              />
            )}
          </span>
        }
      />

      {/* ── a regra do Canal da aba, dita onde ela morde (D-13) ── */}
      {regraVisivel && canal ? (
        <div
          data-regra-do-canal="true"
          data-em-alerta={regraEmAlerta || undefined}
          className="app-sm flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5"
          style={
            regraEmAlerta
              ? { background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }
              : { color: "var(--texto-3)", borderBottom: "1px solid var(--linha-sutil)" }
          }
        >
          {textoDaJanela ? <span>{textoDaJanela}</span> : null}
          <MarcaDeConexaoSimulada canal={canal} />
          {canal.conexao === "com_erro" ? <span className="font-medium">Canal com erro de conexão</span> : null}
          {/* Sessão 4: o WhatsApp desconectado (pelo celular ou pelo painel da Evolution) aparece aqui sem recarregar a tela. */}
          {canal.conexao === "desconectada" ? (
            <span data-canal-desconectado="true" className="font-medium">
              {canal.provedor === "whatsapp-nao-oficial" ? "WhatsApp desconectado" : "Canal desconectado"}: as Mensagens não saem até reconectar
            </span>
          ) : null}
          {canal.conexao !== "conectada" ? (
            <Link
              href={`/crm/caixa-de-entrada/configuracoes/canais/${canal.id}`}
              className="underline"
              data-reconectar-canal={canal.id}
            >
              Reconectar
            </Link>
          ) : null}
        </div>
      ) : null}

      {avisoDeConsentimento ? (
        <p
          data-aviso="consentimento-de-marketing"
          className="app-sm shrink-0 px-3 py-1.5"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          {primeiroNome || "Este Contato"} não tem consentimento vigente para marketing neste Canal. Mensagem de modelo
          de marketing só sai com o consentimento registrado na ficha do Contato.
        </p>
      ) : null}

      {registro !== null ? (
        <div className={cn("relative min-h-0 flex-1 overflow-y-auto p-3", CLASSE_DO_FIO_EMPILHADO)}>
          {registro === "reuniao" ? (
            /*
              O painel não pula direto para a call: uma reunião custa a hora do
              Closer e a do lead, e entrar sem saber o objetivo, quem estará na
              sala e quanto está em jogo é entrar despreparado. A lista diz isso
              antes, e a call fica a um clique.
            */
            <ul className="pilha-solta">
              {agenda.map((reuniaoDaLista) => {
                const negocio = negocioDaReuniao(reuniaoDaLista.id);
                const aoVivo =
                  statusCategory(state, reuniaoDaLista) === "emAndamento";
                const concluida =
                  statusCategory(state, reuniaoDaLista) === "concluido";
                const participantes = [
                  ...reuniaoDaLista.assignees
                    .filter((a) => a.kind === "member")
                    .map((a) => state.members.find((m) => m.id === a.id))
                    .filter((m) => m !== undefined)
                    .map((m) => ({ id: m.id, nome: m.displayName })),
                  { id: contatoId, nome: nomeDoContato },
                ];
                return (
                  <li key={reuniaoDaLista.id}>
                    <details
                      open={aoVivo}
                      className="item-solto"
                      data-bloco="true"
                      data-destacado={aoVivo ? "true" : undefined}
                      data-atenuado={concluida ? "true" : undefined}
                    >
                      <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                        <Icone de={Video} style={{ color: "var(--texto-3)" }} />
                        <span className="app-md min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }} title={reuniaoDaLista.title}>
                          {reuniaoDaLista.title}
                        </span>
                        <Pilula tom={aoVivo ? "sucesso" : "neutro"} comPonto={aoVivo}>
                          {aoVivo
                            ? "Em andamento"
                            : concluida
                              ? "Encerrada"
                              : "Agendada"}
                        </Pilula>
                        <span className="app-sm app-numero" style={{ color: "var(--texto-3)" }}>
                          {reuniaoDaLista.dueDate
                            ? fmt.taskDate(reuniaoDaLista.dueDate)
                            : "sem horário"}
                        </span>
                      </summary>

                      <div className="mt-3 grid gap-2 pt-3" style={{ borderTop: "1px solid var(--linha)" }}>
                        <p className="app-coluna">Objetivo</p>
                        <p className="app-base" style={{ color: "var(--texto)" }}>
                          {reuniaoDaLista.description?.trim() ||
                            reuniaoDaLista.title}
                        </p>

                        <p className="app-coluna">
                          Participantes ({fmt.number(participantes.length)})
                        </p>
                        <ul className="flex flex-wrap gap-1.5">
                          {participantes.map(({ id, nome }) => (
                            <li key={id}>
                              <Pilula tom="neutro">{nome}</Pilula>
                            </li>
                          ))}
                        </ul>

                        <p className="app-coluna">Em negociação</p>
                        <p className="app-base" style={{ color: "var(--texto)" }}>
                          {negocio
                            ? `${negocio.titulo} · ${negocio.valor ? fmt.money({ amount: Number(negocio.valor), currency: negocio.moeda }) : "sem valor declarado"}`
                            : "Sem Negócio vinculado."}
                        </p>

                        <span className="mt-1">
                          <Link
                            href={`/crm/reunioes/${reuniaoDaLista.id}`}
                            className="btn btn-solido btn-sm"
                          >
                            <Icone de={Video} tamanho="xs" />
                            {aoVivo
                              ? "Participar agora"
                              : concluida
                                ? "Ver a Reunião"
                                : "Abrir a Reunião"}
                          </Link>
                        </span>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          ) : (
            <form
              className="grid gap-2"
              onSubmit={(evento) => {
                evento.preventDefault();
                /*
                  C35 — numa Lista conversacional a Tarefa nasce COM este
                  Contato e a conversa do Canal ativo; numa operacional, pelo
                  título, como sempre. O `createTask` recusaria a conversacional
                  sem Contato — aqui ele já está.

                  Fase 14 (3.3.4): a conversacional nasce por
                  `POST /tarefas-conversacionais` (só os ids; o servidor confere
                  Contato e Canal nas tabelas) e a tela re-hidrata o store depois
                  (A5). O fio inteiro troca de base na 3.4.2; este botão já fala
                  com a api. Sem `mensagem`: a Conversa do fio já está aberta, e
                  se ela estiver resolvida a api pede a primeira Mensagem (D-07)
                  e a recusa aparece aqui.
                */
                const conversacional = listaConversacional(state, listaDaTarefa);
                const listaEscolhida = state.lists.find((l) => l.id === listaDaTarefa);
                // C36 por Canal — a Tarefa nasce por um canal de atendimento da
                // Lista, e só pelo Canal desta aba (não por outro do mesmo tipo).
                const channelId = conversacional
                  ? canaisDaListaNasTabelas(listaEscolhida, canais ?? []).find((ch) => ch.id === canal?.id)?.id
                  : undefined;
                if (conversacional && !channelId) {
                  setAviso(null);
                  setErro(
                    listaSemCanaisNasTabelas(listaEscolhida, canais ?? [])
                      ? LISTA_SEM_CANAIS
                      : `Esta Lista não atende por “${canal?.nome ?? "este Canal"}”.`,
                  );
                  return;
                }
                if (conversacional && channelId) {
                  setCriandoTarefa(true);
                  void criarTarefaConversacional({
                    listId: listaDaTarefa,
                    contatoId,
                    canalId: channelId,
                    title: tituloDaTarefa,
                    ...(tipoDaTarefa ? { taskTypeId: tipoDaTarefa } : {}),
                  })
                    // Se o `GET /estado` falhar a Tarefa já existe: o aviso vale e a revisão do Espaço alcança o store depois.
                    .then(() => rehidratar().catch(() => undefined))
                    .then(() => {
                      setErro(null);
                      setAviso("Tarefa criada com o Contato e atribuída a você.");
                      setTituloDaTarefa("");
                    })
                    .catch((falha: unknown) => {
                      setAviso(null);
                      setErro(falha instanceof ErroDeApi ? falha.message : "Não foi possível criar a Tarefa. Tente de novo.");
                    })
                    .finally(() => setCriandoTarefa(false));
                  return;
                }
                const resultado = run((data, memberId) =>
                  createTask(data, memberId, {
                    listId: listaDaTarefa,
                    title: tituloDaTarefa,
                    assignees: [{ kind: "member", id: memberId }],
                    ...(tipoDaTarefa ? { taskTypeId: tipoDaTarefa } : {}),
                  }),
                );
                if (resultado.ok) {
                  setErro(null);
                  setAviso("Tarefa criada e atribuída a você.");
                  setTituloDaTarefa("");
                } else {
                  setAviso(null);
                  setErro(resultado.error);
                }
              }}
            >
              <p className="app-sm" style={{ color: "var(--texto-3)" }}>
                A Tarefa nasce dentro de uma Lista, e é ela que define o Status
                inicial.
                {listaDaTarefa && listaConversacional(state, listaDaTarefa)
                  ? ` Nesta Lista ela nasce com ${primeiroNome} e a Conversa do Canal “${canal?.nome ?? "este Canal"}”.`
                  : ""}
              </p>
              <label className="sr-only" htmlFor="titulo-da-tarefa">
                Título da Tarefa
              </label>
              <input
                id="titulo-da-tarefa"
                value={tituloDaTarefa}
                onChange={(evento) => setTituloDaTarefa(evento.target.value)}
                placeholder={`Retomar com ${primeiroNome}…`}
                className="campo"
              />
              <label className="sr-only" htmlFor="lista-da-tarefa">
                Lista
              </label>
              <Select
                id="lista-da-tarefa"
                value={listaDaTarefa}
                onChange={setListaDaTarefa}
                searchable
                placeholder="Escolha a Lista"
                options={state.lists
                  .filter((lista) => lista.lifecycle === "ativo")
                  .map((lista) => {
                    // O modelo da Lista decide o que nasce: dito antes de escolher.
                    // E a conversacional só recebe a Tarefa se atende pelo canal desta aba (C36).
                    const conversacional = lista.modeloDeTarefa === "conversacional";
                    const motivo = !conversacional
                      ? undefined
                      : listaSemCanaisNasTabelas(lista, canais ?? [])
                        ? LISTA_SEM_CANAIS
                        : canal && !canaisDaListaNasTabelas(lista, canais ?? []).some((ch) => ch.id === canal.id)
                          ? `Esta Lista não atende por “${canal.nome}”.`
                          : undefined;
                    return {
                      value: lista.id,
                      label: lista.name,
                      detail: conversacional ? "Conversacional" : "Operacional",
                      ...(motivo ? { disabledReason: motivo } : {}),
                    };
                  })}
              />
              {/* O Tipo, depois da Lista: é ela que diz quais existem. */}
              {listaDaTarefa ? (
                <SeletorDeTipoDeTarefa
                  id="tipo-da-tarefa-da-conversa"
                  state={state}
                  listId={listaDaTarefa}
                  value={tipoDaTarefa}
                  onChange={setTipoDaTarefa}
                  largura="100%"
                />
              ) : null}
              <span>
                <Button
                  type="submit"
                  disabled={
                    tituloDaTarefa.trim() === "" || listaDaTarefa === "" || criandoTarefa
                  }
                  disabledReason={
                    criandoTarefa
                      ? "Criando a Tarefa…"
                      : listaDaTarefa === ""
                        ? "Escolha a Lista."
                        : "Dê um título à Tarefa."
                  }
                >
                  Criar Tarefa
                </Button>
              </span>
            </form>
          )}

          {aviso ? (
            <p role="status" className="app-sm mt-2" style={{ color: "var(--sucesso)" }}>
              {aviso}
            </p>
          ) : null}
          {erro ? (
            <p role="alert" className="app-sm mt-2" style={{ color: "var(--erro)" }}>
              {erro}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          {/* ── a conversa ── */}
          <div
            data-fio="mensagens"
            className={cn("relative min-h-0 flex-1 space-y-3 overflow-y-auto p-3", CLASSE_DO_FIO_EMPILHADO)}
          >
            {!conversa ? (
              <EmptyState
                title={`Nenhuma Conversa em ${canal ? rotuloDoCanalNasTabelas(canal) : "nenhum Canal"}.`}
                // A mesma regra do compositor logo abaixo: onde a empresa não pode começar, o vazio não promete o envio.
                hint={dicaDoVazio}
              />
            ) : (
              marcadoresDeCanal(
                mensagens.map((mensagem) => ({ channelId: mensagem.canalId, mensagem })),
              ).map((marcador, posicaoNoFio) => {
                  // D-13: o separador "via …" só aparece quando a sequência troca de
                  // Canal; numa aba por Canal ela é de um Canal só. Bolhas sem selo.
                  if (marcador.tipo === "via") {
                    const canalDoMarcador = canais?.find(
                      (ch) => ch.id === marcador.channelId,
                    );
                    return canalDoMarcador ? (
                      <SeparadorDeCanal
                        key={`via-${posicaoNoFio}`}
                        canal={canalDoMarcador}
                      />
                    ) : null;
                  }
                  const { mensagem } = marcador.item;
                  const saiu = mensagem.direcao === "enviada";
                  const interna = mensagem.direcao === "interna";
                  // A nota é da equipe, como a resposta: fica do lado de quem atende, no desenho de nota (B67).
                  const nossa = saiu || interna;
                  // 4.4.5: a Mensagem apagada no provedor deixa de mostrar o conteúdo e os anexos (ontologia 7.6).
                  const exclusao = mensagem.marcacaoExclusao;
                  const podeResponder = !interna && exclusao === null && mensagem.idExterno !== null && canal?.provedor === "whatsapp-nao-oficial";
                  /*
                   * O rosto de quem falou, dos dois lados: quem atendeu à direita,
                   * o Contato à esquerda. Sem isso, uma conversa em que três
                   * pessoas do time responderam parece ter uma voz só — e a
                   * Mensagem do Agente ficaria indistinguível da do Membro, que é
                   * exatamente o que B18 proíbe.
                   */
                  const quemFalou = state.members.find(
                    (m) => m.id === mensagem.ator.id,
                  );
                  const agente = state.agents.find(
                    (a) => a.id === mensagem.ator.id,
                  );
                  const avatar =
                    mensagem.direcao === "recebida" ? (
                      <AvatarDoContato nome={contato?.nome} sobrenome={contato?.sobrenome} />
                    ) : (
                      <ActorAvatar
                        kind={mensagem.ator.tipo}
                        name={
                          quemFalou?.displayName ??
                          agente?.name ??
                          // Uma `enviada` do Canal como Integração é a que a pessoa digitou no celular (4.4.2).
                          (mensagem.ator.tipo === "integration" ? "Celular" : "Sistema")
                        }
                        size="grande"
                        {...(quemFalou?.photoFileId
                          ? { photoFileId: quemFalou.photoFileId }
                          : {})}
                      />
                    );

                  return (
                    <div
                      key={mensagem.id}
                      className={`flex items-end gap-2 ${nossa ? "justify-end" : "justify-start"}${mensagem.id === recemEnviada ? " surgir" : ""}`}
                    >
                      {!nossa ? avatar : null}
                      {/*
                        crm-28: `min-w-0` deixa a bolha encolher no flex, e o
                        overflow-wrap:anywhere quebra a URL longa do e-mail em vez de
                        atravessar a bolha e a borda da tela.
                      */}
                      <div
                        data-interna={interna ? "true" : undefined}
                        className={cn(
                          "app-base min-w-0 max-w-[80%] rounded-[var(--r-painel)] px-3 py-2 [overflow-wrap:anywhere]",
                          interna
                            ? "border border-[var(--cor-atencao-traco)] bg-[var(--cor-atencao-fraco)] text-[var(--cor-atencao-texto)]"
                            : saiu
                              ? "bg-[var(--acento)] text-[var(--sobre-acento)]"
                              : "bg-[var(--superficie-2)] text-[var(--texto)]",
                        )}
                      >
                        {interna ? (
                          <p className="app-sm mb-1 flex items-center gap-1.5 font-medium">
                            <Icone de={StickyNote} tamanho="xs" />
                            Nota interna: só a equipe vê
                          </p>
                        ) : null}
                        {exclusao !== null ? (
                          <MensagemApagada porQuem={exclusao.porQuem} />
                        ) : (
                          <>
                            {/* 4.4.2: a Mensagem a que esta responde, achada no fio. */}
                            {mensagem.emRespostaAId ? (
                              <CitacaoNaBolha
                                citada={mensagens.find((m) => m.id === mensagem.emRespostaAId)}
                                nomeDoContato={nomeDoContato}
                              />
                            ) : null}
                            {/* 17-15: no e-mail, quem escreveu (se não é o Contato), o assunto e as cópias vêm acima do texto. */}
                            {capacidades?.hasSubjectAndCopies && !interna ? (
                              <CabecalhoDoEmailNoFio
                                mensagem={mensagem}
                                de={
                                  mensagem.direcao === "recebida" &&
                                  mensagem.remetenteExterno !== null &&
                                  !emailsDoContato.has(mensagem.remetenteExterno.trim().toLowerCase())
                                    ? mensagem.remetenteExterno
                                    : null
                                }
                              />
                            ) : null}
                            {/* T-15-50: o texto vem de terceiros e entra como texto do React, nunca como HTML. */}
                            {mensagem.conteudo || mensagem.anexos.length === 0 ? (
                              <p className="whitespace-pre-wrap">
                                {mensagem.conteudo ?? ""}
                              </p>
                            ) : null}
                            {/* D-17-13: o HTML do e-mail só existe dentro da moldura isolada do `CorpoDoEmail`, pedido sob demanda. */}
                            {capacidades?.hasSubjectAndCopies && mensagem.corpoHtml ? <CorpoDoEmail mensagemId={mensagem.id} /> : null}
                            {/* 3.9.5: o anexo vem da URL assinada de `GET /mensagens/:id/anexos/:indice`; a legenda é o `conteudo`. */}
                            {mensagem.anexos.length > 0 ? (
                              <div className={cn("flex flex-col gap-2", mensagem.conteudo ? "mt-2" : "")}>
                                {mensagem.anexos.map((anexo, indice) => (
                                  <AnexoDaMensagemNoFio key={`${mensagem.id}:${indice}`} mensagemId={mensagem.id} indice={indice} anexo={anexo} />
                                ))}
                              </div>
                            ) : null}
                          </>
                        )}
                        <p
                          className={cn(
                            "app-sm mt-1",
                            saiu ? "opacity-80" : "text-[var(--texto-3)]",
                          )}
                        >
                          {quemFalou?.displayName ?? agente?.name ?? ""}
                          {quemFalou || agente ? " · " : ""}
                          {fmt.instant(mensagem.criadoEm)}
                          {exclusao === null && mensagem.edicoesExternas.length > 0 ? (
                            <>
                              {" · "}
                              {marcaDeEditada(mensagem)}
                            </>
                          ) : null}
                          {saiu && mensagem.statusEntrega ? (
                            <>
                              {" · "}
                              <EstadoDaEntrega mensagem={mensagem} />
                            </>
                          ) : null}
                          {podeResponder ? (
                            <>
                              {" · "}
                              <button
                                type="button"
                                onClick={() => setRespondendoA(mensagem.id)}
                                aria-label="Responder a esta Mensagem"
                                className="hover:underline"
                              >
                                Responder
                              </button>
                            </>
                          ) : null}
                        </p>
                        {exclusao === null ? <ReacoesDaMensagem reacoes={mensagem.reacoes} /> : null}
                      </div>
                      {nossa ? avatar : null}
                    </div>
                  );
                })
            )}
          </div>

          {/* ── compositor ── */}
          <div className="shrink-0" style={{ borderTop: "1px solid var(--linha)" }}>
            <div className="px-3 pt-2 empty:hidden">
              {/*
                Uma linha só para escolher o que se escreve e por onde: o modo
                (Mensagem | Nota interna, só com Conversa: a nota é dela) e o
                "Responder por" compacto, que some quando não há escolha.
              */}
              {conversa ? (
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Segmentos rotulo="Escrever como" opcoes={MODOS_DO_COMPOSITOR} valor={modoEfetivo} aoTrocar={trocarModo} />
                  {modoEfetivo === "mensagem" ? (
                    <SeletorDeCanalDeResposta
                      canais={canais ?? []}
                      identificadores={identificadores ?? []}
                      canalId={canal?.id ?? null}
                      onTrocar={trocarCanalDeResposta}
                      motivoDoCanal={motivoDoCanalDeResposta}
                      {...(fixa ? { apenas: aoTrocarCanalDaTarefa && canaisDaListaIds ? canaisDaListaIds : canal ? [canal.id] : [] } : {})}
                    />
                  ) : null}
                </div>
              ) : (
                <SeletorDeCanalDeResposta
                  className="mb-2"
                  canais={canais ?? []}
                  identificadores={identificadores ?? []}
                  canalId={canal?.id ?? null}
                  onTrocar={trocarCanalDeResposta}
                  motivoDoCanal={motivoDoCanalDeResposta}
                  {...(fixa ? { apenas: aoTrocarCanalDaTarefa && canaisDaListaIds ? canaisDaListaIds : canal ? [canal.id] : [] } : {})}
                />
              )}
              {aviso ? (
                <p role="status" className="app-sm mb-2" style={{ color: "var(--sucesso)" }}>
                  {aviso}
                </p>
              ) : null}
              {erro ? (
                <p role="alert" className="app-sm mb-2" style={{ color: "var(--erro)" }}>
                  {erro}
                </p>
              ) : null}
              {modoEfetivo === "nota" ? (
                <p className="app-sm mb-2" data-ajuda-da-nota="" style={{ color: "var(--texto-3)" }}>
                  A nota fica no fio, para a equipe: ela não sai da plataforma e o Contato nunca a vê.
                </p>
              ) : (
                <>
                  {avisoDoCompositor ? (
                    <p id={idDoAvisoDoCompositor} data-aviso-do-compositor="" className="app-sm mb-2" style={{ color: "var(--aviso)" }}>
                      {avisoDoCompositor}
                    </p>
                  ) : null}
                  {/* 7.3.5: no WhatsApp oficial, fora da janela ou antes da primeira mensagem do Contato, a Mensagem sai como modelo aprovado. */}
                  {comSeletorDeModelo ? (
                    <div className="mb-2">
                      <SeletorDeModelo
                        key={`${canal?.id ?? ""}:${geracaoDoModelo}`}
                        modelos={modelosParaEscolher}
                        primeiroNome={primeiroNome}
                        disabled={enviando}
                        erro={erroDoModelo}
                        onChange={(escolha) => {
                          setEscolhaDeModelo(escolha);
                          setErroDoModelo(null);
                        }}
                      />
                    </div>
                  ) : null}
                  {/*
                    O e-mail é o único Canal com assunto e cópias (`hasSubjectAndCopies`).
                    Mostrar esses campos nos outros seria prometer um envio que o Canal
                    não tem como fazer.
                  */}
                  {comEmail ? (
                    <CamposDoEmail
                      valor={{ assunto, para, copia, copiaOculta }}
                      desabilitado={enviando}
                      erros={errosDoEmail}
                      onMudar={(proximo) => {
                        // O assunto só vira "editado" quando a pessoa o muda: até lá ele acompanha o da última recebida.
                        if (proximo.assunto !== assunto) {
                          setAssuntoEditado({ conversaId: conversa?.id, texto: proximo.assunto });
                          if (conversa) guardarTexto(chaveDoAssunto(conversa.id), proximo.assunto);
                        }
                        mudarEnderecos({ para: proximo.para, copia: proximo.copia, copiaOculta: proximo.copiaOculta });
                        // Editar o campo tira o aviso dele: a pessoa já está corrigindo.
                        setErrosDoEmail({});
                      }}
                    />
                  ) : null}

                  {/*
                    A barra de anexos é a do CANAL: cada categoria aceita os tipos que ele
                    envia (`tiposAceitosParaOCanal`), não um menu fixo, e cada uma abre o
                    seletor de arquivo com o `accept` desses tipos. Só arquivo de verdade:
                    nada de tipo sem conteúdo, nem "ver uma vez", que a api não envia.
                  */}
                  {categoriasDoCanal.map(({ categoria, rotulo, tipos }) => (
                    <input
                      key={categoria}
                      ref={(elemento) => {
                        seletoresDeArquivo.current[categoria] = elemento;
                      }}
                      type="file"
                      hidden
                      // D-17-18: só o Canal que leva vários arquivos numa Mensagem deixa escolher mais de um de uma vez.
                      multiple={limiteDeArquivos > 1}
                      aria-label={`Escolher ${rotulo.toLowerCase()}`}
                      accept={tipos.join(",")}
                      onChange={(evento) => {
                        const escolhidos = Array.from(evento.target.files ?? []);
                        evento.target.value = "";
                        escolherArquivos(escolhidos);
                      }}
                    />
                  ))}
                  {anexando && motivoSemAnexo === undefined ? (
                    <div className="mb-2 flex flex-wrap items-center gap-1">
                      {categoriasDoCanal.map(({ categoria, rotulo, icone }) => (
                        <button
                          key={categoria}
                          type="button"
                          title={`Anexar ${rotulo.toLowerCase()}`}
                          onClick={() => seletoresDeArquivo.current[categoria]?.click()}
                          className={classeDoAlternador(false)}
                        >
                          <Icone de={icone} />
                          {rotulo}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {citando ? (
                    <div
                      className="app-sm mb-2 flex items-start gap-2 rounded-[var(--r-painel)] px-3 py-1.5"
                      data-respondendo-a={citando.id}
                      style={{ background: "var(--superficie-3)", color: "var(--texto-3)" }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="font-medium">Respondendo a </span>
                        <span className="line-clamp-2 whitespace-pre-wrap">{resumoDaMensagem(citando)}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setRespondendoA(null)}
                        aria-label="Cancelar a citação"
                        className="shrink-0 hover:text-[var(--texto)] hover:underline"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : null}

                  {anexos.length > 0 ? (
                    <ul aria-label="Arquivos para enviar" className="mb-2 flex flex-col gap-1">
                      {anexos.map(({ arquivo, progresso }, indice) => (
                        <li
                          key={`${arquivo.name}:${indice}`}
                          className="item-solto app-sm"
                          data-estatico="true"
                          style={{ color: "var(--texto-3)" }}
                        >
                          <Icone de={Paperclip} tamanho="xs" />
                          <span className="min-w-0 flex-1 truncate" title={arquivo.name}>
                            {arquivo.name}
                          </span>
                          {enviando && progresso > 0 ? <span className="shrink-0">{progresso}%</span> : null}
                          <button
                            type="button"
                            disabled={enviando}
                            // Com vários arquivos o botão diz de qual arquivo é; com um só segue “Remover”, como sempre foi.
                            {...(anexos.length > 1 ? { "aria-label": `Remover ${arquivo.name}` } : {})}
                            onClick={() => setAnexos((atual) => atual.filter((_, i) => i !== indice))}
                            className="shrink-0 hover:text-[var(--texto)] hover:underline disabled:opacity-60"
                          >
                            Remover
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </div>

            {/*
              Modelo do WhatsApp: uma linha só. O "+" abre os anexos do Canal
              acima da barra; o campo é uma pílula que cresce até seis linhas;
              à direita fica o enviar. Não há botão de gravar: o áudio sai como
              arquivo de áudio anexado (D-16-10). Enter envia, Shift+Enter quebra.
              Na nota, a barra ganha o fundo da nota: o modo se vê antes de escrever.
            */}
            {/* A doca do robô flutuante: o fundo fica no invólucro, que vai
                até o canto; a linha encolhe dentro dele quando o robô está
                ali (features/shell/robo-flutuante.tsx). */}
            <div
              className="doca-do-robo"
              data-modo-do-compositor={modoEfetivo}
              style={{ background: modoEfetivo === "nota" ? "var(--cor-atencao-fraco)" : "var(--superficie-2)" }}
            >
              {modoEfetivo === "nota" ? (
                <form
                  className="flex items-end gap-2 px-3 py-2"
                  onSubmit={(evento) => {
                    evento.preventDefault();
                    void registrarNota();
                  }}
                >
                  <label className="sr-only" htmlFor="nota-da-conversa">
                    Nota interna
                  </label>
                  {/*
                    Fechamento · Frente C: a tecla do compositor leva o foco aqui também, no modo da nota. A Dica só abre
                    no foco que vem do teclado (`soPeloTeclado`), como a do campo da Mensagem.
                  */}
                  <Dica texto="Nota interna" textoEhONome soPeloTeclado atalho={ATALHO_DO_COMPOSITOR}>
                    <textarea
                      id="nota-da-conversa"
                      value={textoDaNota}
                      onChange={(evento) => setTextoDaNota(evento.target.value)}
                      onKeyDown={(evento) => {
                        if (evento.key === "Enter" && !evento.shiftKey) {
                          evento.preventDefault();
                          void registrarNota();
                        }
                      }}
                      rows={1}
                      aria-keyshortcuts={TECLAS_DO_COMPOSITOR}
                      placeholder="O que ficou combinado, o que reparar na próxima Conversa…"
                      className="app-base max-h-40 min-h-10 min-w-0 flex-1 resize-none border-0 bg-[var(--page)] px-4 py-2.5 outline-none [field-sizing:content] placeholder:text-[var(--texto-3)]"
                      style={{ borderRadius: "calc(var(--controle-h) / 2)" }}
                    />
                  </Dica>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={textoDaNota.trim() === "" || salvandoNota}
                    disabledReason={salvandoNota ? "Registrando a nota…" : "Escreva a nota antes de registrar."}
                    icon={<Icone de={StickyNote} />}
                  >
                    Registrar nota
                  </Button>
                </form>
              ) : (
                <div className="flex items-end gap-2 px-3 py-2">
                  {categoriasDoCanal.length > 0 && !comSeletorDeModelo ? (
                    /*
                      §10 — desligado DIZENDO por quê (sem Conversa não há onde o
                      arquivo entrar; com o envio impedido pelo Canal, ele não
                      sairia): `aria-disabled`, focável, com o motivo na Dica e na
                      descrição, nunca o `disabled` mudo com "Anexar" no balão.
                    */
                    <Dica texto={anexando ? "Fechar anexos" : "Anexar"} textoEhONome {...(motivoSemAnexo ? { detalhe: motivoSemAnexo } : {})}>
                      <button
                        type="button"
                        onClick={motivoSemAnexo ? undefined : () => setAnexando((aberto) => !aberto)}
                        aria-expanded={anexando && motivoSemAnexo === undefined}
                        aria-label={anexando ? "Fechar anexos" : "Anexar"}
                        aria-disabled={motivoSemAnexo !== undefined || undefined}
                        className="btn-icone btn-icone-nu shrink-0 rounded-full"
                        style={MEDIDA_DO_BOTAO_DO_COMPOSITOR}
                      >
                        {/* A rotação fica no SVG folha: transform num elemento com descendente prenderia um `fixed`. */}
                        <Icone
                          de={Plus}
                          tamanho="md"
                          className={cn("rotacao", anexando && motivoSemAnexo === undefined && "rotate-45")}
                        />
                      </button>
                    </Dica>
                  ) : null}

                  {comSeletorDeModelo ? (
                    // O seletor acima já diz que a Mensagem sai como modelo: aqui só o espaço que empurra o Enviar para a direita.
                    <span aria-hidden="true" className="min-w-0 flex-1" />
                  ) : (
                    <>
                      <label className="sr-only" htmlFor="compositor-ficha">
                        {rotuloDoCampo}
                      </label>
                      {/*
                        Fechamento · Frente C (U-004): a tecla do compositor foca este campo de qualquer lugar da tela. Ele a
                        anuncia (`aria-keyshortcuts`) e a Dica dele a mostra; a Dica fecha quando a pessoa digita. Ela só
                        abre no foco que vem do teclado (o Tab, a própria tecla): no foco que a confirmação do envio devolve,
                        no hover e no toque, cobriria a Mensagem que acabou de sair. Desligado, o campo não a anuncia.
                      */}
                      <Dica texto={rotuloDoCampo} textoEhONome soPeloTeclado desligada={!campoLigado} atalho={ATALHO_DO_COMPOSITOR}>
                        <textarea
                          id="compositor-ficha"
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && !event.shiftKey && bloqueio === undefined) {
                              event.preventDefault();
                              pedirEnvio();
                            }
                          }}
                          rows={1}
                          // Onde o Canal impede o envio (começar ou responder), o campo fica desligado, descrito pelo aviso logo acima.
                          disabled={!campoLigado}
                          aria-describedby={avisoDoCompositor ? idDoAvisoDoCompositor : undefined}
                          aria-keyshortcuts={campoLigado ? TECLAS_DO_COMPOSITOR : undefined}
                          placeholder={placeholderDoCampo}
                          className="app-base max-h-40 min-h-10 min-w-0 flex-1 resize-none border-0 bg-[var(--page)] px-4 py-2.5 outline-none [field-sizing:content] placeholder:text-[var(--texto-3)] disabled:opacity-50"
                          style={{ borderRadius: "calc(var(--controle-h) / 2)" }}
                        />
                      </Dica>
                    </>
                  )}

                  <Button
                    variant="primary"
                    onClick={pedirEnvio}
                    disabled={bloqueio !== undefined}
                    disabledReason={bloqueio ?? ""}
                    icon={<Icone de={Send} />}
                  >
                    <span className="sr-only">Enviar</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
