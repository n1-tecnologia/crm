import type { TomPilula } from "@/design/basicos";
import type { EfeitoDeclarado } from "@n1/dominio/derive-ia";
import type { EffectClass, ExecutionStep, KnowledgeReference, Model, VersionState } from "@n1/dominio/types";

/**
 * Rótulos e tons da área de IA, pt-BR, num lugar só — as telas de Habilidade,
 * Conhecimento, Agente e Automação leem daqui para uma Versão "publicada" ter
 * sempre a mesma cor e a mesma palavra.
 */

export const VERSAO_LABEL: Record<VersionState, string> = {
  rascunho: "rascunho",
  publicada: "publicada",
  obsoleta: "obsoleta",
};

export const VERSAO_TOM: Record<VersionState, TomPilula> = {
  rascunho: "aviso",
  publicada: "sucesso",
  obsoleta: "neutro",
};

/** O efeito que uma Habilidade declara (derive-ia `efeitoDeclarado`). */
export const EFEITO_LABEL: Record<EfeitoDeclarado, string> = {
  nenhum: "sem efeito",
  reversivel: "escrita reversível",
  irreversivel: "escrita irreversível",
  externa: "efeito externo",
};

export const EFEITO_TOM: Record<EfeitoDeclarado, TomPilula> = {
  nenhum: "neutro",
  reversivel: "info",
  irreversivel: "aviso",
  externa: "erro",
};

/** A classe de efeito de uma Ferramenta (B22): o que ela pode fazer no mundo. */
export const CLASSE_DE_EFEITO_TOM: Record<EffectClass, TomPilula> = {
  leitura: "neutro",
  escritaReversivel: "info",
  escritaIrreversivel: "aviso",
  externa: "erro",
};

/**
 * Fechamento · Frente D3 (U-064): o resultado de um Passo de Execução por extenso. A pílula mostrava o código do domínio
 * ("concluido", sem acento); a Execução do Agente e a aba Execuções do editor de Automação leem daqui.
 */
export const RESULTADO_DO_PASSO_LABEL: Record<ExecutionStep["result"], string> = {
  concluido: "concluído",
  falhou: "falhou",
  negada: "negada",
  pulado: "pulado",
  aguardando: "aguardando",
  cancelado: "cancelado",
  simulado: "simulado",
};

/**
 * Fechamento · Frente D3 (U-064): o marcador de uma Referência de Conhecimento cujo registro citado mudou ou sumiu.
 * A Execução do Agente mostrava o código do domínio ("documentoNaLixeira", "semPermissao", sem acento).
 */
export const MARCADOR_DA_REFERENCIA_LABEL: Record<NonNullable<KnowledgeReference["marker"]>, string> = {
  documentoNaLixeira: "Documento na lixeira",
  documentoEliminado: "Documento eliminado",
  versaoEliminadaPorRetencao: "Versão eliminada pela retenção",
  fragmentoRegenerado: "Fragmento regenerado",
  semPermissao: "sem permissão",
};

/**
 * Fechamento · Frente D3 (U-064): o que um Modelo lê, em palavras com acento ("áudio", "vídeo"; o domínio escreve
 * "audio" e "video"). O compositor do Chat e o Construtor de Agentes leem daqui.
 */
export const ENTRADA_DO_MODELO_LABEL: Record<Model["capabilities"]["inputs"][number], string> = {
  texto: "texto",
  imagem: "imagem",
  audio: "áudio",
  video: "vídeo",
  documento: "documento",
};

/** Disponível de verdade, ou indisponível por algum motivo que a Pilula diz. */
export const DISPONIBILIDADE_TOM: Record<"disponivel" | "indisponivel", TomPilula> = {
  disponivel: "sucesso",
  indisponivel: "aviso",
};

/**
 * O marcador do editor de Automação: o que roda de verdade hoje e o que fica
 * só registrado. WP6a (U-140): "executa no protótipo" era vocabulário de quem
 * fez a tela, não de quem a usa.
 */
export const EXECUTA_LABEL = "roda hoje";
export const NAO_EXECUTA_LABEL = "ainda não roda";
/** A Ferramenta antiga que ganhou equivalente executável (automacao-spec `FERRAMENTAS_DEPRECIADAS`). */
export const LEGADO_LABEL = "legado";
