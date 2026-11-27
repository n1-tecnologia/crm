/**
 * O Markdown do corpo de um Documento, em blocos e partes (D-19-05).
 *
 * Puro e sem React: quem desenha é `leitura-do-markdown.tsx`. Aceita só `#`, `##`, `###`, `- ` e `* `, `1. `,
 * `**negrito**`, `_itálico_` e `[texto](url)`. Todo o resto é texto: HTML bruto, imagem (`![x](url)`) e qualquer link
 * que `linkSeguro` recuse. Sem lista aninhada.
 *
 * É o ponto de ReDoS do corpo, então o parser é linear: as linhas são percorridas uma vez, e o link sai de uma
 * varredura única da esquerda para a direita, SEM expressão regular (uma regex de link sobre 100.000 `[` levou 14,6 s
 * na medida da pesquisa, Pitfall 7). Rótulo acima de 500 e URL acima de 2.000 caracteres viram texto.
 */

import { LIMITE_DA_URL_DO_LINK, linkSeguro } from "@n1/dominio/link-seguro";
import { partesDoTextoRico } from "@/features/tarefa/timeline";

export type Inline =
  | { readonly tipo: "texto" | "negrito" | "italico"; readonly texto: string }
  | { readonly tipo: "link"; readonly texto: string; readonly href: string };

export type Bloco =
  | { readonly tipo: "titulo"; readonly nivel: 1 | 2 | 3; readonly partes: Inline[] }
  | { readonly tipo: "paragrafo"; readonly linhas: Inline[][] }
  | { readonly tipo: "lista"; readonly ordenada: boolean; readonly itens: Inline[][] };

/** Teto do rótulo do link, em caracteres. */
const LIMITE_DO_ROTULO = 500;

/** Caracteres em que a URL de um link para de ser lida; só o `)` a fecha com sucesso. */
function paraAUrl(c: string | undefined): boolean {
  return c === undefined || c === " " || c === "\t" || c === "\n" || c === "\r" || c === ")" || c === "(" || c === "[" || c === "]" || c === "<" || c === ">" || c === '"';
}

function textoSimples(texto: string): Inline[] {
  return texto === "" ? [] : partesDoTextoRico(texto);
}

export function partesInline(texto: string): Inline[] {
  const partes: Inline[] = [];
  let pendenteDesde = 0;
  let abre = -1;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "[") {
      // Um `[` novo descarta o anterior; `![` é imagem e nunca vira link.
      abre = i > 0 && texto[i - 1] === "!" ? -1 : i;
      continue;
    }
    if (c !== "]" || abre < 0) continue;
    const inicioDaUrl = i + 2;
    if (texto[i + 1] !== "(" || i - abre - 1 < 1 || i - abre - 1 > LIMITE_DO_ROTULO) {
      if (texto[i + 1] === "(") abre = -1;
      continue;
    }
    let fim = inicioDaUrl;
    const teto = Math.min(texto.length, inicioDaUrl + LIMITE_DA_URL_DO_LINK + 1);
    while (fim < teto && !paraAUrl(texto[fim])) fim++;
    const href = texto[fim] === ")" ? linkSeguro(texto.slice(inicioDaUrl, fim)) : null;
    if (href !== null) {
      partes.push(...textoSimples(texto.slice(pendenteDesde, abre)));
      partes.push({ tipo: "link", texto: texto.slice(abre + 1, i), href });
      pendenteDesde = fim + 1;
      i = fim;
    }
    abre = -1;
  }
  partes.push(...textoSimples(texto.slice(pendenteDesde)));
  return partes;
}

/** `1. ` a `999999999. ` no começo da linha: o tamanho que o prefixo tem, ou 0 se não for item. */
function prefixoNumerado(linha: string): number {
  let i = 0;
  while (i < linha.length && i < 9 && linha.charCodeAt(i) >= 48 && linha.charCodeAt(i) <= 57) i++;
  return i > 0 && linha[i] === "." && linha[i + 1] === " " ? i + 2 : 0;
}

export function blocosDoMarkdown(texto: string): Bloco[] {
  const blocos: Bloco[] = [];
  let paragrafo: Inline[][] | null = null;
  let lista: { ordenada: boolean; itens: Inline[][] } | null = null;

  const fechar = () => {
    if (paragrafo) blocos.push({ tipo: "paragrafo", linhas: paragrafo });
    if (lista) blocos.push({ tipo: "lista", ordenada: lista.ordenada, itens: lista.itens });
    paragrafo = null;
    lista = null;
  };
  const item = (ordenada: boolean, conteudo: string) => {
    if (lista && lista.ordenada !== ordenada) fechar();
    if (paragrafo) fechar();
    lista ??= { ordenada, itens: [] };
    lista.itens.push(partesInline(conteudo));
  };

  for (const crua of texto.split("\n")) {
    const linha = crua.endsWith("\r") ? crua.slice(0, -1) : crua;
    if (linha.trim() === "") {
      fechar();
      continue;
    }
    const titulo: 0 | 1 | 2 | 3 = linha.startsWith("### ") ? 3 : linha.startsWith("## ") ? 2 : linha.startsWith("# ") ? 1 : 0;
    if (titulo !== 0) {
      fechar();
      blocos.push({ tipo: "titulo", nivel: titulo, partes: partesInline(linha.slice(titulo + 1)) });
      continue;
    }
    if (linha.startsWith("- ") || linha.startsWith("* ")) {
      item(false, linha.slice(2));
      continue;
    }
    const numerado = prefixoNumerado(linha);
    if (numerado > 0) {
      item(true, linha.slice(numerado));
      continue;
    }
    if (lista) fechar();
    paragrafo ??= [];
    paragrafo.push(partesInline(linha));
  }
  fechar();
  return blocos;
}
