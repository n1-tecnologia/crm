/**
 * O cliente HTTP da Evolution API v2.3.7 (16-12, D-16-04, MSG-06): só `fetch`, nenhum SDK. Toda chamada leva o
 * cabeçalho `apikey` e `AbortSignal.timeout`; o host é sempre `EVOLUTION_URL` (fixo, nunca uma URL do corpo de um
 * webhook: sem SSRF).
 *
 * Duas regras que valem para o arquivo inteiro:
 *   - o `ErroDaEvolution` nunca carrega a `apikey`, o corpo da resposta nem o do pedido: a mensagem é uma frase fixa e
 *     o que o chamador precisa vem em `tipo` e `status`. A resposta de erro da Evolution ecoa cabeçalhos e números, então
 *     o corpo de um erro só é lido onde a decisão depende dele (o 400 de "número sem WhatsApp") e nunca é guardado;
 *   - nenhuma chamada manda `delay`: ele simularia digitação e alongaria a resposta que o tempo limite mede.
 *
 * As funções de envio devolvem a `RespostaDaEvolution` de QUALQUER status HTTP (quem decide se é permanente, transitório
 * ou ambíguo é o provedor, `provedor.ts`) e só lançam quando a chamada nem chegou a ter resposta (`rede`,
 * `tempo_esgotado`, `resposta_perdida`). As demais funções lançam também o status HTTP que não é 2xx.
 */

import { normalizarTipoDeMidia } from "@n1/dominio/crm/midia";
import { ErroDeProvedor } from "../../provedor";
import { EVENTOS_DO_WEBHOOK, ehInstanciaDoCrm } from "./ambiente";

export type TipoDeErroDaEvolution = "rede" | "tempo_esgotado" | "resposta_perdida" | "http";

export class ErroDaEvolution extends Error {
  readonly tipo: TipoDeErroDaEvolution;
  readonly status?: number;

  constructor(tipo: TipoDeErroDaEvolution, status?: number) {
    super(FRASES[tipo]);
    this.name = "ErroDaEvolution";
    this.tipo = tipo;
    if (status !== undefined) this.status = status;
  }
}

const FRASES: Record<TipoDeErroDaEvolution, string> = {
  rede: "Não foi possível falar com a Evolution.",
  tempo_esgotado: "A Evolution não respondeu a tempo.",
  resposta_perdida: "A conexão com a Evolution caiu antes da resposta.",
  http: "A Evolution recusou a chamada.",
};

/** O que sobra de uma resposta de envio: o status, o id da Mensagem enviada e se o número não tem WhatsApp. */
export interface RespostaDaEvolution {
  readonly status: number;
  readonly idExterno?: string;
  readonly semWhatsapp?: boolean;
}

export interface OpcoesDoClienteDaEvolution {
  readonly url: string;
  readonly fetchImpl?: typeof fetch;
  /** Padrão 15 s. */
  readonly timeoutMs?: number;
}

export const TIMEOUT_PADRAO_DA_EVOLUTION_MS = 15_000;

/** A folga do envelope JSON (`mimetype`, `fileName`, `mediaType`...) em volta do base64 que o corte de `baixarMidia` soma ao teto. */
const MARGEM_DO_JSON_BYTES = 64 * 1024;

/**
 * Erros de conexão que provam que o pedido nem saiu (ninguém recebeu): a chamada pode ser tentada de novo sem risco
 * de duplicar. Qualquer outra falha depois de o pedido ter ido é "resposta perdida".
 */
const CODIGOS_DE_REDE_SEM_ENVIO: ReadonlySet<string> = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "ERR_INVALID_URL",
]);

function codigoDaCausa(erro: unknown): string | undefined {
  let atual: unknown = erro;
  for (let i = 0; i < 4 && typeof atual === "object" && atual !== null; i += 1) {
    const codigo = (atual as { code?: unknown }).code;
    if (typeof codigo === "string") return codigo;
    atual = (atual as { cause?: unknown }).cause;
  }
  return undefined;
}

function classificarFalhaDeTransporte(erro: unknown): ErroDaEvolution {
  if (erro instanceof ErroDaEvolution) return erro;
  const nome = erro instanceof Error ? erro.name : "";
  if (nome === "TimeoutError" || nome === "AbortError") return new ErroDaEvolution("tempo_esgotado");
  const codigo = codigoDaCausa(erro);
  if (codigo !== undefined && CODIGOS_DE_REDE_SEM_ENVIO.has(codigo)) return new ErroDaEvolution("rede");
  // `fetch failed` sem causa conhecida, ECONNRESET, `other side closed`: o pedido pode ter chegado.
  return new ErroDaEvolution("resposta_perdida");
}

type Metodo = "GET" | "POST" | "DELETE";

/** A mídia de `getBase64FromMediaMessage`, já em bytes. */
export interface MidiaDaEvolution {
  readonly bytes: Uint8Array;
  /** Normalizado (`audio/ogg; codecs=opus` → `audio/ogg`). */
  readonly mimetype: string;
  readonly fileName?: string;
}

export interface InstanciaDaEvolution {
  readonly ownerJid: string | null;
  readonly token: string | null;
  readonly connectionStatus: string;
}

export type EstadoDaConexaoDaEvolution = "open" | "close" | "connecting";

/** O QR code já validado: `imagem` é sempre um `data:image/...;base64,...` de base64 bem formado, pronto para um `<img>`. */
export interface QrCodeDaEvolution {
  readonly imagem: string;
  readonly codigoDePareamento?: string;
}

/**
 * O que `GET /instance/connect/{instancia}` pode dizer: um QR code para ler; a instância JÁ conectada (`open`); ou nada
 * ainda (a Evolution leva uns segundos para gerar o primeiro QR, e a resposta sem `base64` não é erro).
 */
export type RespostaDoQrCode =
  | { readonly tipo: "qrcode"; readonly qrcode: QrCodeDaEvolution }
  | { readonly tipo: "conectada" }
  | { readonly tipo: "aguardando" };

/** A instância recém-criada: o token é o que NÓS escolhemos (a Evolution o usa como a `apikey` da instância). */
export interface InstanciaCriada {
  readonly qrcode?: QrCodeDaEvolution;
}

export interface PedidoDeInstancia {
  readonly nome: string;
  /** O token da instância (`apikey` dela). Gerado pelo CRM, para não depender do formato da resposta da Evolution. */
  readonly token: string;
  /** O número do Canal, só dígitos: com ele a Evolution devolve também o código de pareamento. */
  readonly numero?: string;
  readonly webhook: { readonly url: string; readonly segredo: string };
}

/**
 * A citação de uma resposta (4.4.4), o campo `quoted` do corpo (no topo, não em `options`): `key.id` é a Mensagem citada e `message` é o
 * que aparece na citação. Sem `message` a Evolution procura no banco dela e, se não acha, manda a resposta SEM citação e sem erro.
 */
export interface CitacaoParaEvolution {
  readonly key: { readonly id: string; readonly remoteJid: string; readonly fromMe: boolean };
  readonly message: { readonly conversation: string };
}

/**
 * Um participante de grupo como a Evolution 2.4 (Baileys 7) o devolve: `id` é o identificador que o grupo usa (o número em
 * `…@s.whatsapp.net` ou o interno `…@lid`); `phoneNumber` vem quando `id` é `@lid` e o WhatsApp revela o telefone; `lid` vem
 * quando `id` é o número.
 */
export interface ParticipanteDaEvolution {
  readonly id: string;
  readonly phoneNumber?: string;
  readonly lid?: string;
  readonly admin: "admin" | "superadmin" | null;
}

/**
 * O grupo como a Evolution o descreve (Sessão 6). `create` devolve o `groupMetadata` cru do Baileys (com `memberAddMode` e
 * `joinApprovalMode`); `fetchAllGroups` e `findGroupInfos` devolvem um recorte sem esses dois. Só o que o CRM lê fica aqui.
 */
export interface GrupoDaEvolution {
  readonly id: string;
  readonly subject: string;
  readonly desc?: string;
  readonly owner?: string;
  readonly ownerPn?: string;
  readonly announce?: boolean;
  readonly restrict?: boolean;
  readonly memberAddMode?: boolean;
  readonly joinApprovalMode?: boolean;
  readonly isCommunity?: boolean;
  readonly isCommunityAnnounce?: boolean;
  readonly linkedParent?: string;
  readonly participants?: readonly ParticipanteDaEvolution[];
}

/** O desfecho de `updateParticipant` para um participante: o `jid` que o WhatsApp devolveu e o status (`200`, `403`, `409`…). */
export interface ParticipanteAtualizado {
  readonly jid: string;
  readonly status: string;
}

export type AcaoSobreParticipantes = "add" | "remove" | "promote" | "demote";
export type ConfiguracaoDoGrupoNaEvolution = "announcement" | "not_announcement" | "locked" | "unlocked";
export type ModoDeAdicionarNaEvolution = "admin_add" | "all_member_add";

/** `fetchAllGroups` faz uma busca de foto por grupo e é lento num número com muitos grupos (issue #1883): prazo próprio. */
export const TIMEOUT_DA_LISTA_DE_GRUPOS_MS = 60_000;

export interface ClienteDaEvolution {
  versao(apikeyGlobal: string): Promise<string>;
  buscarInstancia(apikeyGlobal: string, nome: string): Promise<InstanciaDaEvolution | undefined>;
  estadoDaConexao(apikey: string, instancia: string): Promise<EstadoDaConexaoDaEvolution>;
  configurarWebhook(apikey: string, instancia: string, webhook: { readonly url: string; readonly segredo: string }): Promise<void>;
  /** `POST /instance/create` com a chave GLOBAL. Só cria instância do CRM (`n1-...`); qualquer outro nome é recusado aqui. */
  criarInstancia(apikeyGlobal: string, pedido: PedidoDeInstancia): Promise<InstanciaCriada>;
  /** `GET /instance/connect/{instancia}` com o token da instância: o QR code vigente (4.2.2). */
  pedirQrCode(apikey: string, instancia: string, numero?: string): Promise<RespostaDoQrCode>;
  /** `DELETE /instance/logout/{instancia}`: o aparelho some de "Aparelhos conectados". Já desconectada ou inexistente é sucesso (idempotente). */
  sairDaSessao(apikey: string, instancia: string): Promise<void>;
  /** `DELETE /instance/delete/{instancia}` com a chave GLOBAL. Só apaga instância do CRM (`n1-...`); inexistente é sucesso. */
  apagarInstancia(apikeyGlobal: string, instancia: string): Promise<void>;
  enviarTexto(apikey: string, instancia: string, envio: { readonly numero: string; readonly texto: string; readonly citada?: CitacaoParaEvolution }): Promise<RespostaDaEvolution>;
  enviarMidia(
    apikey: string,
    instancia: string,
    envio: {
      readonly numero: string;
      readonly mediatype: "image" | "video" | "document";
      readonly media: string;
      readonly mimetype: string;
      readonly fileName: string;
      readonly caption?: string;
      readonly citada?: CitacaoParaEvolution;
    },
  ): Promise<RespostaDaEvolution>;
  enviarAudio(apikey: string, instancia: string, envio: { readonly numero: string; readonly audio: string; readonly citada?: CitacaoParaEvolution }): Promise<RespostaDaEvolution>;
  baixarMidia(apikey: string, instancia: string, pedido: { readonly message: unknown; readonly tetoBytes: number }): Promise<MidiaDaEvolution>;

  // ── Grupos (Sessão 6). Todas com o token da INSTÂNCIA, nunca com a chave global. ──

  /**
   * `POST /group/create`: `participantes` só com dígitos. A Evolution descarta em silêncio quem não tem WhatsApp e devolve o
   * grupo criado. Um 500 pode vir DEPOIS de o grupo existir (a descrição falhou, por exemplo): quem chama nunca repete.
   */
  criarGrupo(apikey: string, instancia: string, pedido: { readonly nome: string; readonly descricao?: string; readonly participantes: readonly string[] }): Promise<GrupoDaEvolution>;
  /** `GET /group/fetchAllGroups?getParticipants=true`: todos os grupos em que o número está, com os participantes. */
  listarGrupos(apikey: string, instancia: string): Promise<GrupoDaEvolution[]>;
  /** `GET /group/findGroupInfos`: um grupo. `undefined` quando o WhatsApp não o mostra mais ao número (404). */
  lerGrupo(apikey: string, instancia: string, jid: string): Promise<GrupoDaEvolution | undefined>;
  /** `POST /group/updateParticipant`: um desfecho por participante, na ordem que o WhatsApp devolveu. */
  atualizarParticipantes(apikey: string, instancia: string, jid: string, acao: AcaoSobreParticipantes, participantes: readonly string[]): Promise<ParticipanteAtualizado[]>;
  mudarNomeDoGrupo(apikey: string, instancia: string, jid: string, nome: string): Promise<void>;
  mudarDescricaoDoGrupo(apikey: string, instancia: string, jid: string, descricao: string): Promise<void>;
  mudarConfiguracaoDoGrupo(apikey: string, instancia: string, jid: string, acao: ConfiguracaoDoGrupoNaEvolution): Promise<void>;
  mudarModoDeAdicionar(apikey: string, instancia: string, jid: string, modo: ModoDeAdicionarNaEvolution): Promise<void>;
  /** `POST /group/updateGroupPicture` com a imagem em base64 puro (sem o prefixo `data:`). */
  mudarFotoDoGrupo(apikey: string, instancia: string, jid: string, base64: string): Promise<void>;
  /** `GET /group/inviteCode`: o endereço do convite. `undefined` quando o número não pode vê-lo (não administra: 404). */
  linkDeConvite(apikey: string, instancia: string, jid: string): Promise<string | undefined>;
  /** `POST /group/revokeInviteCode`: invalida o convite vigente e devolve o endereço NOVO. */
  revogarLinkDeConvite(apikey: string, instancia: string, jid: string): Promise<string>;
  /** `DELETE /group/leaveGroup`: o número sai do grupo. */
  sairDoGrupo(apikey: string, instancia: string, jid: string): Promise<void>;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** O 400 de `sendMessageWithTyping` quando o número não está no WhatsApp: algum item com `exists: false`. */
function numeroSemWhatsapp(corpo: unknown, profundidade = 0): boolean {
  if (profundidade > 5) return false;
  if (Array.isArray(corpo)) return corpo.some((item) => numeroSemWhatsapp(item, profundidade + 1));
  if (!ehObjeto(corpo)) return false;
  if (corpo.exists === false) return true;
  return Object.values(corpo).some((valor) => numeroSemWhatsapp(valor, profundidade + 1));
}

/** O `key.id` da mensagem que a Evolution devolve num envio aceito. */
export function idDaRespostaDeEnvio(corpo: unknown): string | undefined {
  if (!ehObjeto(corpo) || !ehObjeto(corpo.key)) return undefined;
  const id = corpo.key.id;
  return typeof id === "string" && id !== "" ? id : undefined;
}

/** Um QR code em PNG tem poucos KB; um base64 deste tamanho já não é QR code. */
const TETO_DA_IMAGEM_DO_QRCODE = 300_000;

/**
 * O `base64` do QR code como uma data URL de imagem, ou `undefined` se não for base64 bem formado. A Evolution pode mandar
 * a data URL inteira (`data:image/png;base64,...`) ou só o base64; as duas formas viram `data:image/png;base64,...`. Só
 * imagem entra (png, jpeg ou webp): nada que o navegador execute, e nenhum texto livre vai ao `src` da tela (T-S4-qr).
 */
export function imagemDoQrCode(bruto: unknown): string | undefined {
  if (typeof bruto !== "string") return undefined;
  const texto = bruto.replace(/\s+/g, "");
  if (texto === "" || texto.length > TETO_DA_IMAGEM_DO_QRCODE) return undefined;
  const dataUrl = /^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(texto);
  const tipo = dataUrl ? dataUrl[1]! : "png";
  const dados = dataUrl ? dataUrl[2]! : texto;
  if (dados.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(dados)) return undefined;
  return `data:image/${tipo};base64,${dados}`;
}

/** O código de pareamento (8 letras e dígitos, às vezes com hífen): o que a pessoa digita no celular. */
function codigoDePareamento(bruto: unknown): string | undefined {
  if (typeof bruto !== "string") return undefined;
  const texto = bruto.trim();
  return /^[A-Za-z0-9-]{6,12}$/.test(texto) ? texto : undefined;
}

/** O QR code de um objeto `{ base64, pairingCode }` (o de `connect` e o `qrcode` de `create`), ou `undefined`. */
function qrCodeDe(corpo: unknown): QrCodeDaEvolution | undefined {
  if (!ehObjeto(corpo)) return undefined;
  const imagem = imagemDoQrCode(corpo.base64);
  if (imagem === undefined) return undefined;
  const codigo = codigoDePareamento(corpo.pairingCode);
  return { imagem, ...(codigo === undefined ? {} : { codigoDePareamento: codigo }) };
}

const textoOuNada = (valor: unknown): string | undefined => (typeof valor === "string" && valor !== "" ? valor : undefined);
const booleanoOuNada = (valor: unknown): boolean | undefined => (typeof valor === "boolean" ? valor : undefined);

function participanteDaEvolutionDe(bruto: unknown): ParticipanteDaEvolution | undefined {
  if (!ehObjeto(bruto)) return undefined;
  const id = textoOuNada(bruto.id);
  if (id === undefined) return undefined;
  const phoneNumber = textoOuNada(bruto.phoneNumber);
  const lid = textoOuNada(bruto.lid);
  return {
    id,
    ...(phoneNumber === undefined ? {} : { phoneNumber }),
    ...(lid === undefined ? {} : { lid }),
    admin: bruto.admin === "admin" || bruto.admin === "superadmin" ? bruto.admin : null,
  };
}

/** Um grupo da resposta da Evolution, ou `undefined` sem um `id` de grupo (`…@g.us`). Campo com tipo errado fica de fora. */
export function grupoDaEvolutionDe(bruto: unknown): GrupoDaEvolution | undefined {
  if (!ehObjeto(bruto)) return undefined;
  const id = textoOuNada(bruto.id);
  if (id === undefined || !id.endsWith("@g.us")) return undefined;
  const opcionais: Record<string, unknown> = {
    desc: textoOuNada(bruto.desc),
    owner: textoOuNada(bruto.owner),
    ownerPn: textoOuNada(bruto.ownerPn),
    linkedParent: textoOuNada(bruto.linkedParent),
    announce: booleanoOuNada(bruto.announce),
    restrict: booleanoOuNada(bruto.restrict),
    memberAddMode: booleanoOuNada(bruto.memberAddMode),
    joinApprovalMode: booleanoOuNada(bruto.joinApprovalMode),
    isCommunity: booleanoOuNada(bruto.isCommunity),
    isCommunityAnnounce: booleanoOuNada(bruto.isCommunityAnnounce),
  };
  const participants = Array.isArray(bruto.participants)
    ? bruto.participants.map(participanteDaEvolutionDe).filter((p): p is ParticipanteDaEvolution => p !== undefined)
    : undefined;
  return {
    id,
    subject: typeof bruto.subject === "string" ? bruto.subject : "",
    ...Object.fromEntries(Object.entries(opcionais).filter(([, valor]) => valor !== undefined)),
    ...(participants === undefined ? {} : { participants }),
  };
}

/** O código de um convite do WhatsApp (letras e dígitos). Nada além disso vai ao endereço que a tela mostra. */
const CODIGO_DE_CONVITE = /^[A-Za-z0-9]{10,40}$/;

/** `https://chat.whatsapp.com/<código>`, ou `undefined` se o que veio não é um convite do WhatsApp. */
export function enderecoDeConvite(bruto: unknown): string | undefined {
  if (typeof bruto !== "string") return undefined;
  const texto = bruto.trim();
  const codigo = texto.startsWith("https://chat.whatsapp.com/") ? texto.slice("https://chat.whatsapp.com/".length) : texto;
  return CODIGO_DE_CONVITE.test(codigo) ? `https://chat.whatsapp.com/${codigo}` : undefined;
}

/** A resposta 2xx que não se lê: o pedido chegou e pode ter agido, então é tratada como ambígua por quem chama. */
const RESPOSTA_ILEGIVEL = () => new ErroDeProvedor("PROVEDOR_INDISPONIVEL", "A Evolution respondeu num formato que não se lê.");

export function criarClienteDaEvolution(opcoes: OpcoesDoClienteDaEvolution): ClienteDaEvolution {
  const base = opcoes.url.replace(/\/+$/, "");
  const fetchImpl = opcoes.fetchImpl ?? fetch;
  const timeoutMs = opcoes.timeoutMs ?? TIMEOUT_PADRAO_DA_EVOLUTION_MS;

  /** Uma chamada: a Response, ou `ErroDaEvolution` de transporte. Nunca lança o status HTTP. */
  async function chamar(metodo: Metodo, caminho: string, apikey: string, corpo?: unknown, prazoMs: number = timeoutMs): Promise<Response> {
    try {
      return await fetchImpl(`${base}${caminho}`, {
        method: metodo,
        headers: { apikey, ...(corpo === undefined ? {} : { "content-type": "application/json" }) },
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
        signal: AbortSignal.timeout(prazoMs),
      });
    } catch (erro) {
      throw classificarFalhaDeTransporte(erro);
    }
  }

  /** O caminho de uma rota de grupo: a instância no caminho e o grupo em `?groupJid=` (o que a Evolution lê primeiro no corpo, depois na query). */
  const doGrupo = (rota: string, instancia: string, jid: string) => `/group/${rota}/${encodeURIComponent(instancia)}?groupJid=${encodeURIComponent(jid)}`;

  /** Solta a conexão de uma resposta cujo corpo não interessa. */
  async function descartar(resposta: Response): Promise<void> {
    await resposta.body?.cancel().catch(() => undefined);
  }

  /** O JSON de uma resposta 2xx; qualquer outro status lança `http`; falha ao ler o corpo é falha de transporte. */
  async function lerJson(metodo: Metodo, caminho: string, apikey: string, corpo?: unknown, prazoMs?: number): Promise<unknown> {
    const resposta = await chamar(metodo, caminho, apikey, corpo, prazoMs);
    if (resposta.status < 200 || resposta.status >= 300) {
      await descartar(resposta);
      throw new ErroDaEvolution("http", resposta.status);
    }
    try {
      return await resposta.json();
    } catch (erro) {
      throw classificarFalhaDeTransporte(erro);
    }
  }

  /** Um gesto cuja resposta não interessa (mudar nome, configuração, foto, sair): um 2xx basta, mesmo sem corpo. */
  async function exigirSucesso(metodo: Metodo, caminho: string, apikey: string, corpo?: unknown): Promise<void> {
    const resposta = await chamar(metodo, caminho, apikey, corpo);
    await descartar(resposta);
    if (resposta.status < 200 || resposta.status >= 300) throw new ErroDaEvolution("http", resposta.status);
  }

  /** Um envio: a `RespostaDaEvolution` de qualquer status. Só o 400 tem o corpo lido (para saber se o número não tem WhatsApp). */
  async function enviar(caminho: string, apikey: string, corpo: unknown): Promise<RespostaDaEvolution> {
    const resposta = await chamar("POST", caminho, apikey, corpo);
    const { status } = resposta;
    if (status >= 200 && status < 300) {
      const lido = await resposta.json().catch(() => undefined);
      const idExterno = idDaRespostaDeEnvio(lido);
      return { status, ...(idExterno === undefined ? {} : { idExterno }) };
    }
    if (status === 400) {
      const lido = await resposta.json().catch(() => undefined);
      return { status, ...(numeroSemWhatsapp(lido) ? { semWhatsapp: true } : {}) };
    }
    await descartar(resposta);
    return { status };
  }

  return {
    async versao(apikeyGlobal) {
      const corpo = await lerJson("GET", "/", apikeyGlobal);
      return ehObjeto(corpo) && typeof corpo.version === "string" ? corpo.version : "desconhecida";
    },

    async buscarInstancia(apikeyGlobal, nome) {
      let corpo: unknown;
      try {
        corpo = await lerJson("GET", `/instance/fetchInstances?instanceName=${encodeURIComponent(nome)}`, apikeyGlobal);
      } catch (erro) {
        if (erro instanceof ErroDaEvolution && erro.tipo === "http" && erro.status === 404) return undefined;
        throw erro;
      }
      const lista = Array.isArray(corpo) ? corpo : [corpo];
      for (const item of lista) {
        const linha = ehObjeto(item) && ehObjeto(item.instance) ? item.instance : item;
        if (!ehObjeto(linha)) continue;
        const nomeDaLinha = typeof linha.name === "string" ? linha.name : typeof linha.instanceName === "string" ? linha.instanceName : undefined;
        if (nomeDaLinha !== undefined && nomeDaLinha !== nome) continue;
        return {
          ownerJid: typeof linha.ownerJid === "string" && linha.ownerJid !== "" ? linha.ownerJid : null,
          token: typeof linha.token === "string" && linha.token !== "" ? linha.token : null,
          connectionStatus: typeof linha.connectionStatus === "string" ? linha.connectionStatus : "close",
        };
      }
      return undefined;
    },

    async estadoDaConexao(apikey, instancia) {
      const corpo = await lerJson("GET", `/instance/connectionState/${encodeURIComponent(instancia)}`, apikey);
      const estado = ehObjeto(corpo) && ehObjeto(corpo.instance) ? corpo.instance.state : undefined;
      return estado === "open" || estado === "connecting" ? estado : "close";
    },

    async configurarWebhook(apikey, instancia, { url, segredo }) {
      await lerJson("POST", `/webhook/set/${encodeURIComponent(instancia)}`, apikey, {
        webhook: {
          enabled: true,
          url,
          headers: { "x-n1-webhook-segredo": segredo },
          byEvents: false,
          base64: false,
          events: [...EVENTOS_DO_WEBHOOK],
        },
      });
    },

    async criarInstancia(apikeyGlobal, { nome, token, numero, webhook }) {
      // A chave global também APAGA instâncias, inclusive a do Financeiro: o cliente só cria as do CRM.
      if (!ehInstanciaDoCrm(nome)) throw new Error("Recusado: o CRM só cria instância com nome n1-<espaço>-<canal>.");
      const corpo = await lerJson("POST", "/instance/create", apikeyGlobal, {
        instanceName: nome,
        token,
        integration: "WHATSAPP-BAILEYS",
        qrcode: true,
        ...(numero === undefined || numero === "" ? {} : { number: numero }),
        webhook: {
          enabled: true,
          url: webhook.url,
          headers: { "x-n1-webhook-segredo": webhook.segredo },
          byEvents: false,
          base64: false,
          events: [...EVENTOS_DO_WEBHOOK],
        },
      });
      const qrcode = ehObjeto(corpo) ? qrCodeDe(corpo.qrcode) : undefined;
      return qrcode === undefined ? {} : { qrcode };
    },

    async pedirQrCode(apikey, instancia, numero) {
      const consulta = numero === undefined || numero === "" ? "" : `?number=${encodeURIComponent(numero)}`;
      const corpo = await lerJson("GET", `/instance/connect/${encodeURIComponent(instancia)}${consulta}`, apikey);
      // A Evolution responde 200 com `{ error: true }` quando a instância não existe em memória: para quem chama é 404.
      if (ehObjeto(corpo) && corpo.error === true) throw new ErroDaEvolution("http", 404);
      const qrcode = qrCodeDe(corpo);
      if (qrcode !== undefined) return { tipo: "qrcode", qrcode };
      const estado = ehObjeto(corpo) && ehObjeto(corpo.instance) ? corpo.instance.state : undefined;
      return estado === "open" ? { tipo: "conectada" } : { tipo: "aguardando" };
    },

    async sairDaSessao(apikey, instancia) {
      const resposta = await chamar("DELETE", `/instance/logout/${encodeURIComponent(instancia)}`, apikey);
      await descartar(resposta);
      // 400: "a instância não está conectada"; 404: a instância não existe. Nos dois a sessão já não existe (idempotente).
      if ((resposta.status >= 200 && resposta.status < 300) || resposta.status === 400 || resposta.status === 404) return;
      throw new ErroDaEvolution("http", resposta.status);
    },

    async apagarInstancia(apikeyGlobal, instancia) {
      if (!ehInstanciaDoCrm(instancia)) throw new Error("Recusado: o CRM só apaga instância com nome n1-<espaço>-<canal>.");
      const resposta = await chamar("DELETE", `/instance/delete/${encodeURIComponent(instancia)}`, apikeyGlobal);
      await descartar(resposta);
      if ((resposta.status >= 200 && resposta.status < 300) || resposta.status === 404) return;
      throw new ErroDaEvolution("http", resposta.status);
    },

    enviarTexto(apikey, instancia, { numero, texto, citada }) {
      return enviar(`/message/sendText/${encodeURIComponent(instancia)}`, apikey, { number: numero, text: texto, ...(citada === undefined ? {} : { quoted: citada }) });
    },

    enviarMidia(apikey, instancia, { numero, mediatype, media, mimetype, fileName, caption, citada }) {
      return enviar(`/message/sendMedia/${encodeURIComponent(instancia)}`, apikey, {
        number: numero,
        mediatype,
        media,
        mimetype,
        fileName,
        ...(caption === undefined || caption === "" ? {} : { caption }),
        ...(citada === undefined ? {} : { quoted: citada }),
      });
    },

    enviarAudio(apikey, instancia, { numero, audio, citada }) {
      return enviar(`/message/sendWhatsAppAudio/${encodeURIComponent(instancia)}`, apikey, { number: numero, audio, ...(citada === undefined ? {} : { quoted: citada }) });
    },

    async baixarMidia(apikey, instancia, { message, tetoBytes }) {
      // Sem conversão para mp4: o ffmpeg estouraria o orçamento de 2 s da prova, e o áudio sai como a Evolution o tem.
      const resposta = await chamar("POST", `/chat/getBase64FromMediaMessage/${encodeURIComponent(instancia)}`, apikey, { message, convertToMp4: false });
      if (resposta.status < 200 || resposta.status >= 300) {
        await descartar(resposta);
        throw new ErroDaEvolution("http", resposta.status);
      }
      if (!resposta.body) throw new ErroDeProvedor("MIDIA_INDISPONIVEL", "A Evolution não devolveu a mídia.");

      // O base64 é 4/3 do arquivo: lê em fluxo e corta acima do teto do tipo + a margem do JSON em volta (T-16-46).
      const limite = Math.ceil((tetoBytes * 4) / 3) + MARGEM_DO_JSON_BYTES;
      const leitor = resposta.body.getReader();
      const pedacos: Uint8Array[] = [];
      let total = 0;
      try {
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          total += value.byteLength;
          if (total > limite) {
            await leitor.cancel().catch(() => undefined);
            throw new ErroDeProvedor("MIDIA_GRANDE_DEMAIS", "A mídia passa do teto de tamanho.");
          }
          pedacos.push(value);
        }
      } catch (erro) {
        if (erro instanceof ErroDeProvedor) throw erro;
        throw classificarFalhaDeTransporte(erro);
      }

      let lido: unknown;
      try {
        lido = JSON.parse(Buffer.concat(pedacos).toString("utf8"));
      } catch {
        throw new ErroDeProvedor("MIDIA_INDISPONIVEL", "A Evolution devolveu a mídia num formato que não se lê.");
      }
      const base64 = ehObjeto(lido) && typeof lido.base64 === "string" ? lido.base64.replace(/\s+/g, "") : "";
      if (base64 === "" || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
        throw new ErroDeProvedor("MIDIA_INDISPONIVEL", "A Evolution devolveu a mídia num formato que não se lê.");
      }
      const bytes = Buffer.from(base64, "base64");
      if (bytes.toString("base64") !== base64) throw new ErroDeProvedor("MIDIA_INDISPONIVEL", "A Evolution devolveu a mídia num formato que não se lê.");
      if (bytes.byteLength > tetoBytes) throw new ErroDeProvedor("MIDIA_GRANDE_DEMAIS", "A mídia passa do teto de tamanho.");

      const mimetype = normalizarTipoDeMidia(ehObjeto(lido) && typeof lido.mimetype === "string" ? lido.mimetype : "");
      const fileName = ehObjeto(lido) && typeof lido.fileName === "string" && lido.fileName !== "" ? lido.fileName : undefined;
      return {
        bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        mimetype: mimetype === "" ? "application/octet-stream" : mimetype,
        ...(fileName === undefined ? {} : { fileName }),
      };
    },

    async criarGrupo(apikey, instancia, { nome, descricao, participantes }) {
      const corpo = await lerJson("POST", `/group/create/${encodeURIComponent(instancia)}`, apikey, {
        subject: nome,
        participants: [...participantes],
        ...(descricao === undefined || descricao === "" ? {} : { description: descricao }),
      });
      const grupo = grupoDaEvolutionDe(corpo);
      if (!grupo) throw RESPOSTA_ILEGIVEL();
      return grupo;
    },

    async listarGrupos(apikey, instancia) {
      const corpo = await lerJson("GET", `/group/fetchAllGroups/${encodeURIComponent(instancia)}?getParticipants=true`, apikey, undefined, TIMEOUT_DA_LISTA_DE_GRUPOS_MS);
      if (!Array.isArray(corpo)) throw RESPOSTA_ILEGIVEL();
      return corpo.map(grupoDaEvolutionDe).filter((g): g is GrupoDaEvolution => g !== undefined);
    },

    async lerGrupo(apikey, instancia, jid) {
      let corpo: unknown;
      try {
        corpo = await lerJson("GET", doGrupo("findGroupInfos", instancia, jid), apikey);
      } catch (erro) {
        // `findGroup` responde 404 quando o WhatsApp não mostra o grupo ao número (saiu, foi removido, o grupo acabou).
        if (erro instanceof ErroDaEvolution && erro.tipo === "http" && erro.status === 404) return undefined;
        throw erro;
      }
      return grupoDaEvolutionDe(corpo);
    },

    async atualizarParticipantes(apikey, instancia, jid, acao, participantes) {
      const corpo = await lerJson("POST", doGrupo("updateParticipant", instancia, jid), apikey, { action: acao, participants: [...participantes] });
      const lista = ehObjeto(corpo) && Array.isArray(corpo.updateParticipants) ? corpo.updateParticipants : undefined;
      if (lista === undefined) throw RESPOSTA_ILEGIVEL();
      return lista.flatMap((item): ParticipanteAtualizado[] => {
        if (!ehObjeto(item)) return [];
        const jidDoItem = textoOuNada(item.jid);
        const status = typeof item.status === "number" ? String(item.status) : textoOuNada(item.status);
        return jidDoItem === undefined || status === undefined ? [] : [{ jid: jidDoItem, status }];
      });
    },

    async mudarNomeDoGrupo(apikey, instancia, jid, nome) {
      await exigirSucesso("POST", doGrupo("updateGroupSubject", instancia, jid), apikey, { subject: nome });
    },

    async mudarDescricaoDoGrupo(apikey, instancia, jid, descricao) {
      await exigirSucesso("POST", doGrupo("updateGroupDescription", instancia, jid), apikey, { description: descricao });
    },

    async mudarConfiguracaoDoGrupo(apikey, instancia, jid, acao) {
      await exigirSucesso("POST", doGrupo("updateSetting", instancia, jid), apikey, { action: acao });
    },

    async mudarModoDeAdicionar(apikey, instancia, jid, modo) {
      await exigirSucesso("POST", doGrupo("updateMemberAddMode", instancia, jid), apikey, { mode: modo });
    },

    async mudarFotoDoGrupo(apikey, instancia, jid, base64) {
      await exigirSucesso("POST", doGrupo("updateGroupPicture", instancia, jid), apikey, { image: base64 });
    },

    async linkDeConvite(apikey, instancia, jid) {
      let corpo: unknown;
      try {
        corpo = await lerJson("GET", doGrupo("inviteCode", instancia, jid), apikey);
      } catch (erro) {
        // 404 "No invite code": o número não administra o grupo e o WhatsApp não mostra o convite.
        if (erro instanceof ErroDaEvolution && erro.tipo === "http" && erro.status === 404) return undefined;
        throw erro;
      }
      return ehObjeto(corpo) ? (enderecoDeConvite(corpo.inviteUrl) ?? enderecoDeConvite(corpo.inviteCode)) : undefined;
    },

    async revogarLinkDeConvite(apikey, instancia, jid) {
      const corpo = await lerJson("POST", doGrupo("revokeInviteCode", instancia, jid), apikey, {});
      const endereco = ehObjeto(corpo) ? enderecoDeConvite(corpo.inviteCode) : undefined;
      if (endereco === undefined) throw RESPOSTA_ILEGIVEL();
      return endereco;
    },

    async sairDoGrupo(apikey, instancia, jid) {
      await exigirSucesso("DELETE", doGrupo("leaveGroup", instancia, jid), apikey);
    },
  };
}
