/**
 * O que cada botão da barra do editor escreve no texto (D-19-05).
 *
 * Função pura: recebe o texto e a seleção e devolve o texto novo e a seleção nova, sempre em unidades UTF-16, as mesmas
 * de `selectionStart` e `selectionEnd`. A sintaxe é exatamente a que `markdown.ts` lê. Não conhece o teto do corpo: o
 * editor confere o tamanho.
 */

export type FormatoDaBarra = "titulo" | "negrito" | "italico" | "lista" | "listaNumerada" | "link";

type Resultado = { texto: string; inicio: number; fim: number };

/** Uma linha do bloco tocado: troca os `tira` primeiros caracteres por `poe`. */
type Troca = { inicio: number; tira: number; poe: string };

const NUMERADO = /^\d{1,9}\. /;

function cercar(texto: string, inicio: number, fim: number, marca: string): Resultado {
  return {
    texto: texto.slice(0, inicio) + marca + texto.slice(inicio, fim) + marca + texto.slice(fim),
    inicio: inicio + marca.length,
    fim: fim + marca.length,
  };
}

function inicioDaLinha(texto: string, posicao: number): number {
  return posicao <= 0 ? 0 : texto.lastIndexOf("\n", posicao - 1) + 1;
}

function fimDaLinha(texto: string, posicao: number): number {
  const quebra = texto.indexOf("\n", posicao);
  return quebra === -1 ? texto.length : quebra;
}

/**
 * Troca o prefixo de cada linha do bloco de `de` até `ate` e leva a seleção junto. Um ponto dentro de um prefixo que
 * sai cai no começo da linha; um ponto no começo de uma linha que ganha prefixo passa para depois dele.
 */
function trocarPrefixos(
  texto: string,
  inicio: number,
  fim: number,
  de: number,
  ate: number,
  decidir: (linhas: readonly string[]) => readonly { tira: number; poe: string }[],
): Resultado {
  const linhas = texto.slice(de, ate).split("\n");
  const decisoes = decidir(linhas);
  const trocas: Troca[] = [];
  let desde = de;
  let novo = "";
  linhas.forEach((linha, i) => {
    const { tira, poe } = decisoes[i] ?? { tira: 0, poe: "" };
    trocas.push({ inicio: desde, tira, poe });
    novo += (i > 0 ? "\n" : "") + poe + linha.slice(tira);
    desde += linha.length + 1;
  });
  const mapa = (ponto: number): number => {
    let acumulado = 0;
    for (const troca of trocas) {
      if (ponto < troca.inicio) break;
      if (ponto >= troca.inicio + troca.tira) {
        acumulado += troca.poe.length - troca.tira;
      } else {
        return troca.inicio + acumulado + Math.min(ponto - troca.inicio, troca.poe.length);
      }
    }
    return ponto + acumulado;
  };
  return { texto: texto.slice(0, de) + novo + texto.slice(ate), inicio: mapa(inicio), fim: mapa(fim) };
}

function blocoTocado(texto: string, inicio: number, fim: number): { de: number; ate: number } {
  // Uma seleção que termina logo depois de uma quebra não toca a linha de baixo.
  const fimEfetivo = fim > inicio && texto[fim - 1] === "\n" ? fim - 1 : fim;
  return { de: inicioDaLinha(texto, inicio), ate: fimDaLinha(texto, fimEfetivo) };
}

export function aplicarFormato(texto: string, inicio: number, fim: number, formato: FormatoDaBarra): Resultado {
  switch (formato) {
    case "negrito":
      return cercar(texto, inicio, fim, "**");
    case "italico":
      return cercar(texto, inicio, fim, "_");
    case "link": {
      const rotulo = inicio === fim ? "texto" : texto.slice(inicio, fim);
      const antes = texto.slice(0, inicio) + "[" + rotulo + "](";
      const endereco = "https://";
      const novo = antes + endereco + ")" + texto.slice(fim);
      return inicio === fim
        ? { texto: novo, inicio: inicio + 1, fim: inicio + 1 + rotulo.length }
        : { texto: novo, inicio: antes.length, fim: antes.length + endereco.length };
    }
    case "titulo": {
      const de = inicioDaLinha(texto, inicio);
      return trocarPrefixos(texto, inicio, fim, de, fimDaLinha(texto, inicio), ([linha]) => [
        linha?.startsWith("# ") ? { tira: 2, poe: "" } : { tira: 0, poe: "# " },
      ]);
    }
    case "lista": {
      const { de, ate } = blocoTocado(texto, inicio, fim);
      return trocarPrefixos(texto, inicio, fim, de, ate, (linhas) =>
        linhas.every((l) => l.startsWith("- "))
          ? linhas.map(() => ({ tira: 2, poe: "" }))
          : linhas.map((l) => (l.startsWith("- ") ? { tira: 0, poe: "" } : { tira: 0, poe: "- " })),
      );
    }
    case "listaNumerada": {
      const { de, ate } = blocoTocado(texto, inicio, fim);
      return trocarPrefixos(texto, inicio, fim, de, ate, (linhas) =>
        linhas.every((l) => NUMERADO.test(l))
          ? linhas.map((l) => ({ tira: NUMERADO.exec(l)?.[0].length ?? 0, poe: "" }))
          : linhas.map((l, i) => ({ tira: NUMERADO.exec(l)?.[0].length ?? 0, poe: `${i + 1}. ` })),
      );
    }
  }
}
