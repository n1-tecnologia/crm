/**
 * Fechamento · Frente D (U-064, a varredura final de redação) — o texto que chega PRONTO do domínio
 * (`packages/dominio`) e da api (`apps/api`): a recusa de uma operação, a frase de um 409, o motivo de um controle
 * desligado, o `detail` do Registro de Atividade. Ele ainda traz duas marcas de quem escreveu a regra:
 *
 *  - o código interno entre parênteses: "(RN-NEG-16)", "(INV-EMP-05)", "(RN-FUN-15)", "(B35)", "(RN-FLW-09, 20.3)";
 *  - o plural de máquina: "2 Tarefa(s) são deste Tipo", "1 Membro(s)", "3 Automação(ões)".
 *
 * `limparTextoDoDominio` tira os dois NA HORA DE MOSTRAR. O domínio fica como está: é outra camada, e a api decide
 * pelo código dentro do texto (`MARCA_DE_PROVEDOR_PUBLICO`, em `apps/api/src/servicos/crm/empresas.ts`). Quem
 * decide pelo código na tela lê o `codigo` do `ErroDeApi`, nunca a frase.
 *
 * As regras, todas locais (um texto sem código e sem "(s)" depois de número sai IGUAL, byte a byte):
 *
 *  1. O parêntese que é INTEIRO código sai (o de código curto, só fechando a frase: a regra 2), e o que estava dos
 *     dois lados se junta sem espaço duplo nem pontuação solta: "antes (RN-FUN-15)." vira "antes.", "mantida
 *     (INV-COM-01); Captação" vira "mantida; Captação", "Frase: (B35)" vira "Frase". O código no começo leva junto a
 *     pontuação que o seguia, e a frase ganha a maiúscula. O parêntese vazio ("()") sai pela mesma regra.
 *  2. O código forte (RN-, INV-, DO- e as decisões das fases, "F14-D-05", "D-15-12") sai onde estiver, e também de
 *     dentro de um parêntese com texto, sem levar o texto: "(RN-SP-01: único obrigatório)" vira "(único
 *     obrigatório)", "(texto, RN-X-01)" vira "(texto)"; o código curto que divide o parêntese com um forte
 *     ("(RN-AGE-06, D8)") sai junto com ele. Sozinho no parêntese, o código curto ("(B35)", "(7.5.6)", "(24, 12.1)")
 *     só sai FECHANDO a frase: antes de ".", ";", ":", "!", "?", "…" ou ")", ou no fim da linha. É onde o domínio e
 *     a api o escrevem (conferido em todos os literais de `packages/dominio/src` e de `apps/api/src`); antes de uma
 *     palavra, o parêntese é do usuário: "Sala (B12) é obrigatório." fica. O que tem cara de código mas é dado
 *     também fica: a seção não tem zero à esquerda, e o código de Categoria do Omie tem forma própria ("(2.04.08)"
 *     e o "(9.99.99)" de "A classificar" ficam); a referência à especificação tem espaço depois da vírgula ("(2,5)"
 *     é um decimal e fica).
 *  3. O plural de máquina se resolve quando há NÚMERO LOGO ANTES: "1 Tarefa(s)" vira "1 Tarefa", "2 Tarefa(s)",
 *     "2 Tarefas", "3 Automação(ões)", "3 Automações", "0 Equipe(s)", "0 Equipes" (só 1 é singular, `ehSingular`).
 *     As palavras marcadas que seguem a primeira concordam com o mesmo número ("3 Tarefa(s) movida(s)" vira "3
 *     Tarefas movidas"), ligadas por espaço, "/", " ou " ou por um complemento de uma palavra com "de"
 *     ("2 Solicitação(ões) de Aprovação cancelada(s)"). Sem número logo antes, fica: "não encontrado(a)",
 *     "0 já estava(m)", "Portão(ões) não atendido(s)" (o gênero e o verbo sem sujeito contado não se adivinham).
 *  4. O que está entre aspas é do usuário e nunca é tocado: as curvas (“…”: o nome de uma Lista, de um Agente) e as
 *     retas na mesma linha ("…": o nome de uma Equipe, de um Papel, em `operations/equipes.ts` e `papeis.ts`).
 *
 * O verbo que não está marcado não concorda: "1 Tarefa(s) são deste Tipo" vira "1 Tarefa são deste Tipo". A frase
 * certa nasce flexionada no domínio; aqui só se tira a marca.
 *
 * O limite: aqui não se sabe onde o domínio interpolou um nome. O nome SEM aspas que termina num código curto e
 * fecha a frase ainda perde o código ("3 Tarefa(s) movida(s) para Sprint (B12)", `operations/planning.ts:179`,
 * vira "3 Tarefas movidas para Sprint"). Onde o texto do domínio carrega valor do usuário sem aspas (o `before` e o
 * `after` de um Registro de Equipe, o `body` de um Template), `limparPluralDoDominio` faz só a regra 3, com as
 * aspas guardadas, e não tira código nenhum. A frase certa nasce no domínio: o nome entre aspas, sem o código.
 *
 * Módulo puro, sem import de lugar nenhum além de `./contagem` (sem imports): roda no store, no cliente do CRM, no
 * servidor e nas páginas públicas sem puxar o domínio. O barril (`features/shell/ui.tsx`) o reexporta.
 */

import { ehSingular } from "./contagem";

// ── O código de regra ─────────────────────────────────────────────────────────────────────────────────

/**
 * Um segmento de seção depois do ponto: "0" ou um ou dois dígitos SEM zero à esquerda ("7.5", "12.1", "20.18",
 * "7.5.6"). Nenhuma seção da especificação tem o zero; o código de Categoria do Omie tem ("2.04.08", "2.06.01"). O
 * milhar ("(1.024)") tem três dígitos depois do ponto e também não casa.
 */
const SEGMENTO = String.raw`\.(?:0|[1-9]\d?)`;

/**
 * A forma do código de Categoria do Omie (`FORMA_DO_CODIGO_DE_CATEGORIA`, em `operations/financeiro-base.ts`): um
 * dígito e dois ou três segmentos de dois dígitos. É dado, não regra, e nenhuma seção tem essa forma; sem ela, o
 * preenchimento "9.99.99" (a Categoria "A classificar") passaria pelo `SEGMENTO` e sairia do fim do "Lançado: …".
 */
const CODIGO_DO_OMIE = String.raw`\d(?:\.\d{2}){2,3}(?![.\d])`;

/**
 * Um código, a lista que era de `sem-codigo.ts` (WP6a): RN-/INV-/DO- com o sufixo de letra, as decisões das fases
 * ("F14-D-05", "D-15-12" e, desde a Frente D, "D5-14"), "B94", "D8", a letra com dois ou três dígitos ("C40",
 * "T13"), a seção com letra ("A9.3") e a seção só com números ("7.5", "12.1", "7.5.6": o `SEGMENTO`, nunca na
 * forma do Omie). "D-14" sozinho NÃO entra: no Financeiro, "(D-1)" é o dia de antes.
 */
const CODIGO = String.raw`(?:(?:RN|INV|DO)-[A-Z]+-\d+[a-z]?|F\d+-D-\d+|D-\d+-\d+|D\d{1,2}-\d{1,2}|B\d{1,3}[a-z]?|D\d{1,2}|[A-Z]\d{2,3}[a-z]?|[A-Z]\d{1,2}(?:${SEGMENTO})+|(?!${CODIGO_DO_OMIE})\d{1,2}(?:${SEGMENTO})+)`;

/** O código que nunca é outra coisa: sai onde estiver, e é o único que sai de um parêntese que também tem texto. */
const CODIGO_FORTE = String.raw`(?:(?:RN|INV|DO)-[A-Z]+-\d+[a-z]?|F\d+-D-\d+|D-\d+-\d+|D\d{1,2}-\d{1,2})`;
const TEM_CODIGO_FORTE = new RegExp(CODIGO_FORTE, "u");

const ENTRE_CODIGOS = String.raw`\s*(?:,|;| e )\s*`;

/**
 * O parêntese que é inteiro código: só códigos ("(RN-HAB-02 e RN-HAB-03)", "(INV-ATV-05, INV-COM-01)"), o documento e
 * a seção da especificação ("(24, 12.1)", "(24, 6)", sempre com espaço depois da vírgula: "(2,5)" é um decimal) ou
 * nada ("()"). Com `g`, para `parenteseQueSai` percorrer os achados; quem tira um recomeça a busca do zero.
 */
const PARENTESE_DE_CODIGO = new RegExp(
  String.raw`\(\s*(?:${CODIGO}(?:${ENTRE_CODIGOS}${CODIGO})*|\d{1,2}\s*,\s+\d{1,2}(?:${SEGMENTO})*)?\s*\)`,
  "gu",
);
const PARENTESE_VAZIO = /^\(\s*\)$/u;

/**
 * O que vem logo depois do código curto que fecha a frase: nada, a quebra de linha, a pontuação (".", ";", ":", "!",
 * "?", "…") ou o ")" de um parêntese de fora. Nos textos do domínio e da api, o código curto vem sempre aí.
 */
const FECHA_A_FRASE = /^[ \t]*(?:$|\r?\n|[.;:!?…)])/u;

/** "(RN-SP-01: único obrigatório)" e "(RN-X-01, texto)": o código forte que abre o parêntese, com a pontuação dele. */
const CODIGO_QUE_ABRE = new RegExp(String.raw`\(\s*${CODIGO_FORTE}(?:${ENTRE_CODIGOS}${CODIGO_FORTE})*\s*[:;,]\s*(?=[^\s)])`, "gu");

/** "(texto, RN-X-01)": o código forte que fecha o parêntese, com a vírgula ou o ponto e vírgula antes dele. */
const CODIGO_QUE_FECHA = new RegExp(String.raw`(?<=[^\s(])\s*[;,]\s*${CODIGO_FORTE}(?:${ENTRE_CODIGOS}${CODIGO_FORTE})*\s*(?=\))`, "gu");

const ESPACO_NO_FIM = /[ \t]+$/u;
const ESPACO_NO_COMECO = /^[ \t]+/u;
/** A pontuação que fecha a frase. */
const FINAL = /[.!?…]/u;
/** A pontuação que só pausa. */
const PAUSA = /[,;:]/u;
/** O que encosta na palavra de antes, sem espaço: pontuação e o que fecha (parêntese, colchete, aspas). */
const ENCOSTA_ANTES = /[.!?…,;:)\]}”’»]/u;
/** O que encosta na palavra de depois: o que abre. */
const ENCOSTA_DEPOIS = /[([{“‘«]/u;

function maiusculaInicial(texto: string): string {
  const primeira = texto.charAt(0);
  return primeira === primeira.toLocaleLowerCase("pt-BR") && primeira !== primeira.toLocaleUpperCase("pt-BR")
    ? primeira.toLocaleUpperCase("pt-BR") + texto.slice(1)
    : texto;
}

/**
 * Junta o que estava antes e depois de um parêntese tirado (`antes` já sem o espaço do fim, `depois` sem o do
 * começo): um espaço entre duas palavras, nenhum antes de pontuação, e nunca duas pontuações seguidas.
 */
function juntar(antes: string, depois: string): string {
  // O código abria o texto: a pontuação que o seguia sai, e a frase começa com maiúscula.
  if (antes === "") return maiusculaInicial(depois.replace(/^[,;:]\s*/u, ""));
  // O código fechava o texto: uma pausa que ficaria pendurada ("Frase: (B35)") sai.
  if (depois === "") return antes.replace(/\s*[,;:]$/u, "");
  const p = antes.charAt(antes.length - 1);
  const q = depois.charAt(0);
  // Uma quebra de linha de um dos lados já separa as duas partes.
  if (/\s/u.test(p) || /\s/u.test(q)) return antes + depois;
  if (ENCOSTA_ANTES.test(q)) {
    // "Frase. (RN-X). Outra" e "Frase? (RN-X)." : o ponto que fecha fica, a pontuação depois dele sai.
    if (FINAL.test(p) && (FINAL.test(q) || PAUSA.test(q))) return antes + depois.slice(1);
    // "Frase: (RN-X)." e "a, (RN-X); b": a pausa de antes cede à pontuação de depois.
    if (PAUSA.test(p) && (FINAL.test(q) || PAUSA.test(q))) return antes.slice(0, -1) + depois;
    return antes + depois;
  }
  if (ENCOSTA_DEPOIS.test(p)) return antes + depois;
  return `${antes} ${depois}`;
}

/**
 * O primeiro parêntese de código que pode sair: o que tem código forte e o vazio saem onde estiverem; o de código
 * curto, só quando fecha a frase (`FECHA_A_FRASE`). O que não pode sair é pulado, e a busca segue depois dele.
 */
function parenteseQueSai(texto: string): RegExpExecArray | undefined {
  for (const achado of texto.matchAll(PARENTESE_DE_CODIGO)) {
    const [parentese] = achado;
    if (TEM_CODIGO_FORTE.test(parentese) || PARENTESE_VAZIO.test(parentese) || FECHA_A_FRASE.test(texto.slice(achado.index + parentese.length))) {
      return achado;
    }
  }
  return undefined;
}

/** Tira, um por volta, os parênteses que podem sair (`parenteseQueSai`), e junta as duas pontas de cada um. */
function tirarParenteses(texto: string): string {
  let saida = texto;
  // O limite só segura um texto patológico (um parêntese por volta, e os textos têm um ou dois).
  for (let volta = 0; volta < 64; volta += 1) {
    const achado = parenteseQueSai(saida);
    if (!achado) break;
    const antes = saida.slice(0, achado.index).replace(ESPACO_NO_FIM, "");
    const depois = saida.slice(achado.index + achado[0].length).replace(ESPACO_NO_COMECO, "");
    saida = juntar(antes, depois);
  }
  return saida;
}

/**
 * Primeiro sai o parêntese que é inteiro código: com um código forte, ele sai onde estiver e leva junto o código
 * curto que o divide com ele ("(RN-AGE-06, D8)" no meio da frase). Só depois o código forte sai do parêntese que tem
 * texto; o que sobra sozinho ("(RN-X-01: B12)" vira "(B12)") passa de novo pela regra do código curto.
 */
function tirarCodigos(texto: string): string {
  return tirarParenteses(tirarParenteses(texto).replace(CODIGO_QUE_ABRE, "(").replace(CODIGO_QUE_FECHA, ""));
}

// ── O plural de máquina ───────────────────────────────────────────────────────────────────────────────

/** As marcas que o domínio escreve: "Tarefa(s)", "titular(es)", "parcial(is)", "Item(ns)", "Sessão(ões)", "estava(m)". */
const MARCA = "(?:s|es|is|ns|ões|ães|m)";
/** A palavra pode ter hífen ("e-mail(s)"). */
const PALAVRA = String.raw`\p{L}+(?:-\p{L}+)*`;
const PALAVRA_MARCADA = String.raw`${PALAVRA}\(${MARCA}\)`;
/** O que liga uma palavra marcada à seguinte do mesmo número: espaço, "/", " ou " e o complemento "de X". */
const LIGACAO = String.raw`(?:[^\S\n]*\/[^\S\n]*|[^\S\n]+ou[^\S\n]+|[^\S\n]+de[^\S\n]+\p{L}+[^\S\n]+|[^\S\n]+)`;
/**
 * O número inteiro solto: "2", "33835", "33.835". Nunca colado a uma letra ("v2"), parte de outro número, decimal
 * ("1,5") ou de uma data.
 */
const NUMERO = String.raw`(?<![\p{L}\p{N}.,])(?:\d{1,3}(?:\.\d{3})+|\d+)(?![.,]?\p{N})`;
const CONTAGEM_DE_MAQUINA = new RegExp(String.raw`(${NUMERO})([^\S\n]+)(${PALAVRA_MARCADA}(?:${LIGACAO}${PALAVRA_MARCADA})*)`, "gu");
const PALAVRA_E_MARCA = new RegExp(String.raw`(${PALAVRA})\((${MARCA})\)`, "gu");

/** A forma plural pela marca: "Tarefa(s)" → "Tarefas", "parcial(is)" → "parciais", "Item(ns)" → "Itens". */
function noPlural(palavra: string, marca: string): string {
  switch (marca) {
    case "is":
      return palavra.endsWith("l") ? `${palavra.slice(0, -1)}is` : `${palavra}is`;
    case "ns":
      return palavra.endsWith("m") ? `${palavra.slice(0, -1)}ns` : `${palavra}ns`;
    case "ões":
    case "ães":
      return palavra.endsWith("ão") ? `${palavra.slice(0, -2)}${marca}` : `${palavra}${marca}`;
    default:
      // "s", "es" e o verbo com "m" ("continua(m)"): a marca se soma à palavra.
      return `${palavra}${marca}`;
  }
}

function resolverPlurais(texto: string): string {
  return texto.replace(CONTAGEM_DE_MAQUINA, (_trecho, numero: string, espaco: string, palavras: string) => {
    const singular = ehSingular(Number(numero.replace(/\./gu, "")));
    return numero + espaco + palavras.replace(PALAVRA_E_MARCA, (_marcada, palavra: string, marca: string) => (singular ? palavra : noPlural(palavra, marca)));
  });
}

// ── O que é do usuário ────────────────────────────────────────────────────────────────────────────────

/**
 * Um caractere de uso privado no lugar de cada trecho entre aspas: nenhuma regra acima o casa, então ele volta onde
 * estava. As curvas (“…”) e as retas, abertas e fechadas na mesma linha ("…"): o domínio põe o nome do usuário
 * entre as duas (`Já existe uma Equipe chamada "${nome}".`, `operations/equipes.ts`).
 */
const GUARDA = "\uE000";
const ENTRE_ASPAS = /“[^”]*”|"[^"\n]*"/gu;

/** Aplica `transformar` fora das aspas: o que está entre elas volta como estava. */
function foraDasAspas(texto: string, transformar: (texto: string) => string): string {
  const guardados: string[] = [];
  const protegido = texto.includes(GUARDA)
    ? texto
    : texto.replace(ENTRE_ASPAS, (citacao) => {
        guardados.push(citacao);
        return GUARDA;
      });
  const transformado = transformar(protegido);
  if (guardados.length === 0) return transformado;
  let proximo = 0;
  return transformado.replace(new RegExp(GUARDA, "gu"), () => guardados[proximo++] ?? "");
}

// ── A API ─────────────────────────────────────────────────────────────────────────────────────────────

/**
 * O texto do domínio ou da api pronto para a tela: sem o código de regra e com o plural resolvido quando há número
 * logo antes (as regras no topo do arquivo). Um texto sem nada a tirar volta igual. Um texto que era SÓ código
 * volta como chegou: uma recusa sem frase sumiria da tela (o aviso vazio não aparece), e a pessoa não saberia que
 * o gesto falhou.
 */
export function limparTextoDoDominio(texto: string): string {
  if (!texto.includes("(")) return texto;
  const limpo = foraDasAspas(texto, (protegido) => resolverPlurais(tirarCodigos(protegido)));
  return limpo.trim() === "" ? texto : limpo;
}

/** O mesmo, num motivo opcional (o `disabledReason`, o `title` que pode não existir). */
export function limparMotivoDoDominio(motivo: string | undefined): string | undefined {
  return motivo === undefined ? undefined : limparTextoDoDominio(motivo);
}

/**
 * Um resultado de operação com a recusa pronta para a tela (o `OperationResult` do domínio, o `{ ok, error }` do
 * `report`). O aceite e a recusa que não muda voltam como o MESMO objeto.
 */
export function recusaParaATela<R extends { readonly ok: boolean; readonly error?: string | undefined }>(resultado: R): R {
  if (resultado.ok || resultado.error === undefined) return resultado;
  const limpo = limparTextoDoDominio(resultado.error);
  return limpo === resultado.error ? resultado : { ...resultado, error: limpo };
}

/**
 * Só o plural de máquina (a regra 3, com as aspas guardadas), sem tirar código nenhum: para o texto do domínio que
 * carrega valor do usuário sem aspas, em que um "(B12)" no fim é do nome, não da regra. É o `before` e o `after` de
 * um Registro de Equipe ("4 Membro(s), com Ana (B12)" vira "4 Membros, com Ana (B12)"; nos outros Registros de
 * Equipe são o nome e a descrição dela, e nada muda) e o `body` de um Template ("1 Checklist(s), 0 Subtarefa(s)"; o
 * de Lista termina nos nomes dos Status, dos Campos e dos Tipos). Um texto sem marca volta igual, e passar duas vezes
 * dá o mesmo texto.
 */
export function limparPluralDoDominio(texto: string): string {
  return texto.includes("(") ? foraDasAspas(texto, resolverPlurais) : texto;
}
