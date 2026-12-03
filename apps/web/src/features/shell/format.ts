/**
 * Formatting in pt-BR. Every date, number and currency goes through `Intl`
 * with the workspace Locale; nothing is hand-concatenated (ui-ptbr.md).
 *
 * A "dia civil" is rendered WITHOUT a timezone, an "instante" is rendered in
 * the Locale timezone (documento 06, 6.2).
 *
 * The Locale is a PARAMETER, not a constant. It used to be `America/Sao_Paulo`
 * hardcoded here, which happened to match the seeded workspace and would have
 * become a defect the moment a workspace had another timezone — the kind of bug
 * that only shows up in someone else's afternoon.
 */

import { ROTULO_DO_TIPO_DE_CANAL } from "@n1/dominio/operations/canais";
import type { Locale, Money, TaskDate } from "@n1/dominio/types";
import { OBJECT_TYPE_LABEL, RESOURCE_TYPE_LABEL, TRIGGER_EVENT_LABEL } from "@n1/dominio/rotulos";
import { contagem } from "./contagem";

export { OBJECT_TYPE_LABEL, RESOURCE_TYPE_LABEL, TRIGGER_EVENT_LABEL };

/*
  Fechamento · Frente D (U-064): a contagem pura mora em `./contagem` (sem imports, para o barril não levar o
  domínio às páginas públicas) e sai também daqui, para quem já importa `format.ts` fora de componente. Só 1 e -1
  são singulares: o `Intl.PluralRules("pt-BR")` põe o 0 na categoria "one", e a tela quer "0 Equipes".
*/
export { concordar, contagem, ehSingular, formatarNumero, IDIOMA_PADRAO } from "./contagem";

export interface Formatters {
  readonly money: (value: Money) => string;
  readonly number: (value: number) => string;
  /**
   * Fechamento · Frente D (U-064): "1 Tarefa", "19 Conversas", "33.835 registros", "0 Equipes", com o número no
   * idioma do Locale. Só 1 e -1 pedem o singular (o zero vai no plural; ver `./contagem`).
   */
  readonly contagem: (valor: number, singular: string, plural: string) => string;
  /** An instant in time, rendered in the workspace timezone. */
  readonly instant: (iso: string) => string;
  /** A civil day carries no timezone: parsed and rendered as a plain date. */
  readonly civilDate: (value: string) => string;
  readonly taskDate: (date: TaskDate) => string;
  /** "há 4 minutos", "há 3 dias" — activity feeds and message lists. */
  readonly relative: (iso: string, now?: number) => string;
}

export function makeFormatters(locale: Locale): Formatters {
  const tag = locale.language;
  const money = new Intl.NumberFormat(tag, { style: "currency", currency: locale.currency });
  const decimal = new Intl.NumberFormat(tag);
  const instant = new Intl.DateTimeFormat(tag, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: locale.timezone,
  });
  const civil = new Intl.DateTimeFormat(tag, { day: "2-digit", month: "2-digit", year: "numeric" });
  const relative = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });

  const formatCivil = (value: string): string => {
    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return value;
    return civil.format(new Date(year, month - 1, day));
  };

  return {
    money: (value) =>
      value.currency === locale.currency
        ? money.format(value.amount)
        : new Intl.NumberFormat(tag, { style: "currency", currency: value.currency }).format(value.amount),
    number: (value) => decimal.format(value),
    contagem: (valor, singular, plural) => contagem(valor, singular, plural, tag),
    instant: (iso) => instant.format(new Date(iso)),
    civilDate: formatCivil,
    taskDate: (date) => (date.form === "civilDay" ? formatCivil(date.value) : instant.format(new Date(date.value))),
    relative: (iso, now = Date.now()) => {
      const diffMs = new Date(iso).getTime() - now;
      const units: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
        ["year", 31_536_000_000],
        ["month", 2_592_000_000],
        ["day", 86_400_000],
        ["hour", 3_600_000],
        ["minute", 60_000],
      ];
      for (const [unit, ms] of units) {
        if (Math.abs(diffMs) >= ms) return relative.format(Math.round(diffMs / ms), unit);
      }
      return "agora";
    },
  };
}

/** Ontology state codes are invariant in gender; only the label around varies. */
export const LIFECYCLE_LABEL: Record<string, string> = {
  ativo: "ativo",
  arquivado: "arquivado",
  naLixeira: "na lixeira",
  mesclado: "mesclado",
  rascunho: "rascunho",
  pausado: "pausado",
  suspenso: "suspenso",
  encerrado: "encerrado",
  pendente: "pendente",
  removido: "removido",
  comErro: "com erro",
  desatualizado: "desatualizado",
};

export const STATUS_CATEGORY_LABEL: Record<string, string> = {
  naoIniciado: "não iniciado",
  emAndamento: "em andamento",
  concluido: "concluído",
  fechado: "fechado",
};

export const CONVERSATION_STATE_LABEL: Record<string, string> = {
  aberta: "aberta",
  pendente: "pendente",
  resolvida: "resolvida",
};

export const DEAL_SITUATION_LABEL: Record<string, string> = {
  aberto: "aberto",
  ganho: "ganho",
  perdido: "perdido",
};

export const DEAL_CONTACT_ROLE_LABEL: Record<string, string> = {
  decisor: "Decisor",
  influenciador: "Influenciador",
  tecnico: "Técnico",
  outro: "Outro",
};

export const PRIORITY_LABEL: Record<string, string> = {
  urgente: "Urgente",
  alta: "Alta",
  normal: "Normal",
  baixa: "Baixa",
  semPrioridade: "Sem prioridade",
};

/**
 * A classe de efeito pelo nome da ontologia: a pílula das fichas e dos editores da IA (Agente, Automação, Habilidade,
 * Aprovações, Execução), onde a classe é o que se governa (a autonomia e a aprovação dependem dela).
 */
export const EFFECT_CLASS_LABEL: Record<string, string> = {
  leitura: "leitura",
  escritaReversivel: "escrita reversível",
  escritaIrreversivel: "escrita irreversível",
  externa: "externa",
};

/**
 * O que a Ferramenta FAZ, em palavras de quem usa (U-147, U-181): "classe de efeito externa" é vocabulário interno.
 * Um dicionário só para as duas telas que descrevem a Ferramenta (a descrição dos Plugins de IA › Personalizar e as
 * Ferramentas de cada cartão de Configurações › Integrações): antes cada uma tinha o seu, com outras palavras, e a mesma
 * Ferramenta saía com uma frase em cada lugar. Em minúscula, como os rótulos daqui; quem começa a frase com ele põe a
 * maiúscula.
 */
export const O_QUE_A_FERRAMENTA_FAZ: Record<string, string> = {
  leitura: "só lê",
  escritaReversivel: "altera dados, dá para desfazer",
  escritaIrreversivel: "altera dados, sem volta",
  externa: "age fora do N1",
};

/**
 * Reexportado do domínio: `derive.ts` usa os mesmos rótulos ao nomear o Ator de
 * um Registro, e duas listas iguais divergiriam na primeira mudança.
 */
export { ACTOR_KIND_LABEL } from "@n1/dominio/rotulos";


/** B77 — why the Execution stopped to ask. */
export const APPROVAL_REASON_LABEL: Record<string, string> = {
  autonomia: "o nível de autonomia do Agente",
  permissao: "o Agente não tem a permissão sozinho",
  limite: "o Limite de operações da Execução",
  acaoExplicita: "a Ação exige aprovação explícita",
  processo: "aprovação de processo",
};

export const IDENTIFIER_TYPE_LABEL: Record<string, string> = {
  telefone: "Telefone",
  email: "E-mail",
  identidadeDeWhatsApp: "Identidade de WhatsApp",
  usuarioDeInstagram: "Usuário de Instagram",
  identificadorDeChatDoSite: "Identificador de chat do site",
  perfilDeLinkedIn: "Perfil de LinkedIn",
  perfilDeTikTok: "Perfil de TikTok",
};

/** Alias do rótulo que o domínio define (C36): uma fonte só para a tela e para as recusas. */
export const CHANNEL_TYPE_LABEL: Record<string, string> = ROTULO_DO_TIPO_DE_CANAL;

/** RN-CON-16 — consent is a decision with a date, never a silent default. */
export const CONSENT_DECISION_LABEL: Record<string, string> = {
  concedido: "concedido",
  revogado: "revogado",
};

/** B18 — Execution states, shared by the Execution screen and the Agent record. */
export const EXECUTION_STATE_LABEL: Record<string, string> = {
  pendente: "pendente",
  executando: "executando",
  aguardandoAprovacao: "aguardando aprovação",
  concluida: "concluída",
  falhou: "falhou",
  cancelada: "cancelada",
};

export const EXECUTION_STEP_KIND_LABEL: Record<string, string> = {
  ferramenta: "Ferramenta",
  habilidade: "Habilidade",
  aprovacao: "Aprovação",
  raciocinio: "Raciocínio",
  memorizacao: "Memorização",
};

/** A9.3 — where the invocation came from. */
export const EXECUTION_ORIGIN_LABEL: Record<string, string> = {
  sessaoDeChat: "Sessão de Chat",
  acaoDireta: "ação direta",
  automacao: "Automação",
  agente: "outro Agente",
  caixaDeEntrada: "Caixa de Entrada",
};

/** A9.1 — where a permission comes from. */
export const PERMISSION_ORIGIN_LABEL: Record<string, string> = {
  papel: "Papel",
  concessaoDireta: "concessão direta",
  heranca: "herança",
  compartilhamento: "compartilhamento",
  propriedade: "propriedade",
  elegibilidadeDeFila: "elegibilidade de Fila",
};

/** Connection state of a Channel or Integration. */
export const CONNECTION_LABEL: Record<string, string> = {
  conectada: "conectada",
  desconectada: "desconectada",
  comErro: "com erro",
};

/** RN-CNH-19 — how a Source feeds a Collection. */
export const SOURCE_KIND_LABEL: Record<string, string> = {
  envioManual: "envio manual",
  url: "endereço web",
  integracao: "Integração",
};

/** A5.2 — the shape of a Field Definition. */
export const FIELD_TYPE_LABEL: Record<string, string> = {
  text: "texto",
  longText: "texto longo",
  number: "número",
  currency: "moeda",
  percent: "porcentagem",
  date: "data",
  dateTime: "data e hora",
  singleSelect: "seleção única",
  multiSelect: "seleção múltipla",
  checkbox: "sim ou não",
  person: "pessoa",
  phone: "telefone",
  email: "e-mail",
  url: "endereço web",
  file: "arquivo",
  rating: "avaliação",
  relation: "relação",
  formula: "fórmula",
};

/** Documents that identify a Company (documento 11). */
export const COMPANY_IDENTIFIER_LABEL: Record<string, string> = {
  dominio: "Domínio",
  documentoFiscal: "Documento fiscal",
  telefone: "Telefone",
};


/** B22 — the three autonomy levels of an Agent; the effective one is the minimum (B77). */
export const AUTONOMY_LABEL: Record<string, string> = {
  assistido: "assistido",
  supervisionado: "supervisionado",
  autonomo: "autônomo",
};

/** B44 — como o Gatilho dispara, antes de qual Evento ele escuta. */
export const TRIGGER_KIND_LABEL: Record<string, string> = {
  evento: "por Evento",
  agendamento: "por agendamento",
  manual: "manual",
  condicaoTemporal: "por condição de tempo",
};


/** B97 — how far a Document Version got through processing. */
export const PROCESSING_LABEL: Record<string, string> = {
  pendente: "pendente",
  processado: "processado",
  comErro: "com erro",
};

/** DO-CXE-14 — a Disponibilidade de atendimento do Membro. */
export const AVAILABILITY_LABEL: Record<string, string> = {
  disponivel: "disponível",
  ausente: "ausente",
  indisponivel: "indisponível",
};
