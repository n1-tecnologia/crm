import type { TomPilula } from "@/design/basicos";
import { formatarNumero, IDIOMA_PADRAO } from "@/features/shell/contagem";
import { rotuloDoSelo } from "@/features/shell/ui";
import type { Attachment, Collection, DocumentVersion, KnowledgeDocument, KnowledgeSource } from "@n1/dominio/types";
import { CONTENT_TYPE_LABEL } from "@n1/dominio/rotulos";

export { CONTENT_TYPE_LABEL };

/**
 * Rótulos e tons do Conhecimento (20), pt-BR, num lugar só: a Coleção e o
 * Documento leem daqui para um Documento "processado" ter a mesma cor e a
 * mesma palavra na lista e na ficha.
 */


/**
 * Fechamento · Frente D3 (U-064): o que o Sistema derivou da Versão (a transcrição de um áudio, a descrição de uma
 * imagem), por extenso. A tela mostrava o código do domínio ("transcricao", sem acento).
 */
export const REPRESENTACAO_LABEL: Record<DocumentVersion["derivedRepresentations"][number]["kind"], string> = {
  transcricao: "transcrição",
  descricao: "descrição",
  extracao: "extração",
};

/** 11.3 — o estado de processamento da Versão corrente. */
export const PROCESSING_TOM: Record<DocumentVersion["processing"], TomPilula> = {
  pendente: "aviso",
  processado: "sucesso",
  comErro: "erro",
};

/** 6.4 — de onde veio a Versão. */
export const VERSION_ORIGIN_LABEL: Record<DocumentVersion["origin"]["kind"], string> = {
  envio: "envio",
  edicao: "edição",
  atualizacao: "atualização",
  restauracao: "restauração",
};

/** 11.2 — o estado da Fonte. */
export const SOURCE_STATE_TOM: Record<KnowledgeSource["state"], TomPilula> = {
  ativo: "sucesso",
  pausado: "neutro",
  comErro: "erro",
};

/**
 * Fechamento · Frente B (U-272, revisão): o estado da Fonte por extenso, no feminino ("A Fonte está pausada", a pílula
 * "ativa"). O `LIFECYCLE_LABEL` da casca só tem a forma masculina.
 */
export const SOURCE_STATE_LABEL: Record<KnowledgeSource["state"], string> = {
  ativo: "ativa",
  pausado: "pausada",
  comErro: "com erro",
};

/**
 * Fechamento · Frente B (U-272, revisão): o estado da Coleção fora do selo ("Coleção arquivada: não consultável", o
 * detalhe "ativa" no diálogo de dar acesso), a mesma palavra do selo dela (`rotuloDoSelo` no feminino).
 */
export function estadoDaColecao(lifecycle: Collection["lifecycle"]): string {
  return rotuloDoSelo(lifecycle, "feminino") ?? (lifecycle === "ativo" ? "ativa" : lifecycle);
}

/**
 * Terceira passada · P3-9 (r2-escritor-a-2-01): por que o Documento não recebe Versão nova, pelo estado efetivo (B36: o
 * Documento segue a Coleção, e vale o mais restritivo dos dois). Na lixeira, o caminho é restaurar, no molde do item
 * vizinho "Restaure o Documento da lixeira antes de mover."; arquivado, a frase da operação (`novaVersaoDoDocumento`).
 * Ativo, nenhuma. Com os DOIS na lixeira, a Coleção vem antes: o Documento só sai da lixeira depois dela
 * (`restaurarDocumento` recusa com "Restaure a Coleção antes."). Vale para o "Nova Versão" da ficha e da lista da
 * Coleção, para o "Restaurar Versão…" e para o diálogo da Versão nova; a recusa de permissão do domínio vem antes, em
 * quem chama. Antes, toda recusa de estado dizia "Um Documento arquivado não recebe Versão nova.", também na lixeira.
 */
export function motivoSemVersaoNova(
  documento: Pick<KnowledgeDocument, "lifecycle">,
  colecao: Pick<Collection, "lifecycle"> | undefined,
): string | undefined {
  if (colecao?.lifecycle === "naLixeira") return "Restaure a Coleção da lixeira antes de criar uma Versão.";
  if (documento.lifecycle === "naLixeira") return "Restaure o Documento da lixeira antes de criar uma Versão.";
  if (documento.lifecycle !== "ativo" || colecao?.lifecycle !== "ativo") return "Um Documento arquivado não recebe Versão nova.";
  return undefined;
}

/** 17.3 — as ações que uma Concessão a Agente carrega. */
export const GRANT_ACTION_LABEL: Record<"ver" | "criar" | "editar", string> = {
  ver: "ver",
  criar: "criar",
  editar: "editar",
};

/** 7.5 — a Política de atualização de uma Fonte, por extenso. */
export function politicaDeAtualizacao(policy: KnowledgeSource["updatePolicy"]): string {
  if (!policy || policy.kind === "manual") return "manual";
  const horas = policy.intervalHours ?? 0;
  return horas === 1 ? "a cada hora" : `a cada ${horas} horas`;
}

/** Uma casa decimal, com a vírgula do pt-BR ("1,5 MB"; o `toFixed` escrevia "1.5 MB"). */
const UMA_CASA = new Intl.NumberFormat(IDIOMA_PADRAO, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** O tamanho de um arquivo como a pessoa lê: "812 B", "530 KB", "1,5 MB" (Frente D3: o número em pt-BR). */
export function tamanhoDoArquivo(bytes: number): string {
  if (bytes < 1024) return `${formatarNumero(bytes)} B`;
  if (bytes < 1024 * 1024) return `${formatarNumero(Math.round(bytes / 1024))} KB`;
  return `${UMA_CASA.format(bytes / (1024 * 1024))} MB`;
}

/** Só o tipo de mídia sai do navegador: o conteúdo do arquivo nunca é lido (D9). */
export function mediaTypeDoArquivo(file: File): Attachment["mediaType"] {
  if (file.type.startsWith("image/")) return "image";
  if (file.type.startsWith("audio/")) return "audio";
  if (file.type.startsWith("video/")) return "video";
  if (/spreadsheet|excel|csv/.test(file.type)) return "spreadsheet";
  if (/pdf|document|text\/|presentation/.test(file.type) || /\.(pdf|docx?|txt|md)$/i.test(file.name)) return "document";
  return "other";
}

export const MEDIA_TYPE_LABEL: Record<Attachment["mediaType"], string> = {
  image: "imagem",
  audio: "áudio",
  video: "vídeo",
  document: "documento",
  spreadsheet: "planilha",
  location: "localização",
  sticker: "figurinha",
  flow: "fluxo",
  other: "outro",
};
