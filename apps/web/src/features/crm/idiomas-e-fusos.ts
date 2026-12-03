/**
 * IDIOMA E FUSO HORÁRIO DO CONTATO como escolha, não texto livre (U-111).
 *
 * O texto livre dava "pt", "Português", "portugues" e "PT-BR" para o mesmo
 * idioma, e "Brasília", "GMT-3" e "America/Sao_Paulo" para o mesmo fuso. Agora
 * o formulário oferece os idiomas comuns (o código BCP 47 é o valor guardado) e
 * os fusos IANA, os do Brasil primeiro e com o nome da cidade. Um valor que já
 * estava gravado e não está na lista (o texto livre de antes) continua
 * escolhido, como a Qualificação que saiu do Catálogo: abrir para editar não
 * apaga o que havia.
 */

import type { Option } from "@/features/shell/ui";

export const SEM_IDIOMA = "Sem idioma";
export const SEM_FUSO = "Sem fuso horário";

/**
 * Os idiomas mais comuns de quem atende pelo CRM, o português do Brasil primeiro. O valor é o código BCP 47. A Libras
 * (`bzs`, ISO 639-3) vem aqui porque não tem código de duas letras e é idioma de atendimento no Brasil.
 */
export const IDIOMAS_COMUNS: ReadonlyArray<{ readonly valor: string; readonly rotulo: string }> = [
  { valor: "pt-BR", rotulo: "Português (Brasil)" },
  { valor: "pt-PT", rotulo: "Português (Portugal)" },
  { valor: "es", rotulo: "Espanhol" },
  { valor: "en", rotulo: "Inglês" },
  { valor: "bzs", rotulo: "Libras (Língua Brasileira de Sinais)" },
  { valor: "fr", rotulo: "Francês" },
  { valor: "it", rotulo: "Italiano" },
  { valor: "de", rotulo: "Alemão" },
  { valor: "ja", rotulo: "Japonês" },
  { valor: "zh", rotulo: "Chinês" },
  { valor: "ko", rotulo: "Coreano" },
  { valor: "ru", rotulo: "Russo" },
  { valor: "ar", rotulo: "Árabe" },
  { valor: "hi", rotulo: "Hindi" },
];

/**
 * Os códigos ISO 639-1 (duas letras), para os idiomas de fora da lista dos comuns (revisão da segunda passada): a lista
 * fixa de 13 tirava de quem atende o holandês, o polonês, o hebraico… que o texto livre de antes aceitava. O nome de
 * cada um vem do `Intl.DisplayNames` em português; o "bh" (retirado da norma) não entra.
 */
const CODIGOS_ISO_639_1 =
  "aa ab ae af ak am an ar as av ay az ba be bg bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu".split(" ");

/** Os códigos que os comuns já cobrem (o "pt" está no "pt-BR" e no "pt-PT"): fora da lista de baixo, para não repetir. */
const COBERTOS_PELOS_COMUNS = new Set(IDIOMAS_COMUNS.map((idioma) => idioma.valor.split("-")[0]));

/** "holandês" → "Holandês": os nomes do `Intl` vêm em minúscula, os comuns começam em maiúscula. */
const comMaiuscula = (texto: string): string => texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);

let idiomasDeForaGuardados: ReadonlyArray<{ readonly valor: string; readonly rotulo: string }> | null = null;

/**
 * Os outros idiomas ISO 639-1, pelo nome em português e em ordem alfabética. Lidos uma vez. Sem o `Intl.DisplayNames`
 * (um navegador antigo), o nome é o próprio código: a busca o acha do mesmo jeito.
 */
function idiomasDeFora(): ReadonlyArray<{ readonly valor: string; readonly rotulo: string }> {
  if (idiomasDeForaGuardados) return idiomasDeForaGuardados;
  let nomes: Intl.DisplayNames | undefined;
  try {
    nomes = new Intl.DisplayNames(["pt-BR"], { type: "language", fallback: "code" });
  } catch {
    nomes = undefined;
  }
  const nomeDe = (codigo: string): string => {
    try {
      return nomes?.of(codigo) ?? codigo;
    } catch {
      return codigo;
    }
  };
  idiomasDeForaGuardados = CODIGOS_ISO_639_1.filter((codigo) => !COBERTOS_PELOS_COMUNS.has(codigo))
    .map((codigo) => ({ valor: codigo, rotulo: comMaiuscula(nomeDe(codigo)) }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR"));
  return idiomasDeForaGuardados;
}

/**
 * Os fusos do Brasil, na ordem de quem mais usa: o nome da cidade de referência, a diferença para o UTC (o Brasil
 * não tem horário de verão desde 2019) e o identificador IANA no detalhe, que a busca também acha.
 */
export const FUSOS_DO_BRASIL: ReadonlyArray<{ readonly valor: string; readonly rotulo: string; readonly utc: string }> = [
  { valor: "America/Sao_Paulo", rotulo: "Brasília", utc: "UTC-3" },
  { valor: "America/Manaus", rotulo: "Manaus", utc: "UTC-4" },
  { valor: "America/Fortaleza", rotulo: "Fortaleza", utc: "UTC-3" },
  { valor: "America/Recife", rotulo: "Recife", utc: "UTC-3" },
  { valor: "America/Bahia", rotulo: "Salvador", utc: "UTC-3" },
  { valor: "America/Belem", rotulo: "Belém", utc: "UTC-3" },
  { valor: "America/Maceio", rotulo: "Maceió", utc: "UTC-3" },
  { valor: "America/Araguaina", rotulo: "Araguaína", utc: "UTC-3" },
  { valor: "America/Santarem", rotulo: "Santarém", utc: "UTC-3" },
  { valor: "America/Cuiaba", rotulo: "Cuiabá", utc: "UTC-4" },
  { valor: "America/Campo_Grande", rotulo: "Campo Grande", utc: "UTC-4" },
  { valor: "America/Porto_Velho", rotulo: "Porto Velho", utc: "UTC-4" },
  { valor: "America/Boa_Vista", rotulo: "Boa Vista", utc: "UTC-4" },
  { valor: "America/Rio_Branco", rotulo: "Rio Branco", utc: "UTC-5" },
  { valor: "America/Eirunepe", rotulo: "Eirunepé", utc: "UTC-5" },
  { valor: "America/Noronha", rotulo: "Fernando de Noronha", utc: "UTC-2" },
];

/** Os fusos de fora do Brasil quando o navegador não lista os da IANA (os mais pedidos, por região). */
const FUSOS_DE_RESERVA: readonly string[] = [
  "America/Argentina/Buenos_Aires",
  "America/Asuncion",
  "America/Bogota",
  "America/Chicago",
  "America/Denver",
  "America/Lima",
  "America/Los_Angeles",
  "America/Mexico_City",
  "America/Montevideo",
  "America/New_York",
  "America/Santiago",
  "America/Toronto",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Atlantic/Azores",
  "Australia/Sydney",
  "Africa/Johannesburg",
  "Africa/Luanda",
  "Africa/Maputo",
  "Europe/Berlin",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Madrid",
  "Europe/Paris",
  "Europe/Rome",
  "UTC",
];

const DO_BRASIL = new Set(FUSOS_DO_BRASIL.map((fuso) => fuso.valor));

let fusosDeForaGuardados: readonly string[] | null = null;

/** Os outros fusos IANA, em ordem alfabética: os do motor de datas do navegador, ou a reserva. Lidos uma vez. */
function fusosDeFora(): readonly string[] {
  if (fusosDeForaGuardados) return fusosDeForaGuardados;
  const intl = Intl as typeof Intl & { readonly supportedValuesOf?: (chave: "timeZone") => string[] };
  let todos: readonly string[] = FUSOS_DE_RESERVA;
  try {
    const lista = intl.supportedValuesOf?.("timeZone");
    if (lista && lista.length > 0) todos = lista;
  } catch {
    // Sem a lista do motor, a reserva basta.
  }
  fusosDeForaGuardados = [...todos].filter((fuso) => !DO_BRASIL.has(fuso)).sort((a, b) => a.localeCompare(b));
  return fusosDeForaGuardados;
}

/** "America/New_York" → "America/New York": o identificador IANA legível, sem o sublinhado. */
const legivel = (fuso: string): string => fuso.replace(/_/g, " ");

/** O valor gravado que não está na lista continua escolhido (o texto livre de antes). */
function comOAtual(opcoes: readonly Option[], atual: string): readonly Option[] {
  const valor = atual.trim();
  if (valor === "" || opcoes.some((opcao) => opcao.value === valor)) return opcoes;
  return [...opcoes, { value: valor, label: valor, detail: "valor gravado antes" }];
}

/** Os comuns primeiro, depois os outros ISO 639-1 em ordem alfabética, com o código no detalhe (a busca acha "nl" também). */
export function opcoesDeIdioma(atual: string): readonly Option[] {
  return comOAtual(
    [
      { value: "", label: SEM_IDIOMA },
      ...IDIOMAS_COMUNS.map((idioma) => ({ value: idioma.valor, label: idioma.rotulo, detail: idioma.valor })),
      ...idiomasDeFora().map((idioma) => ({ value: idioma.valor, label: idioma.rotulo, detail: idioma.valor })),
    ],
    atual,
  );
}

export function opcoesDeFuso(atual: string): readonly Option[] {
  return comOAtual(
    [
      { value: "", label: SEM_FUSO },
      ...FUSOS_DO_BRASIL.map((fuso) => ({ value: fuso.valor, label: fuso.rotulo, detail: `${fuso.utc} · ${fuso.valor}` })),
      ...fusosDeFora().map((fuso) => ({ value: fuso, label: legivel(fuso) })),
    ],
    atual,
  );
}

/** O nome do idioma na ficha: o rótulo da lista (dos comuns ou dos outros), ou o valor como foi gravado. */
export function rotuloDoIdioma(valor: string): string {
  return IDIOMAS_COMUNS.find((idioma) => idioma.valor === valor)?.rotulo ?? idiomasDeFora().find((idioma) => idioma.valor === valor)?.rotulo ?? valor;
}

/** O nome do fuso na ficha: "Brasília (UTC-3)" para os do Brasil; os outros, o identificador legível. */
export function rotuloDoFuso(valor: string): string {
  const doBrasil = FUSOS_DO_BRASIL.find((fuso) => fuso.valor === valor);
  return doBrasil ? `${doBrasil.rotulo} (${doBrasil.utc})` : legivel(valor);
}
