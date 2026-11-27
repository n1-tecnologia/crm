/**
 * A largura da barra lateral é da pessoa (quick 261127-kc0, relato de 23/11, Bug 3).
 *
 * Este módulo é PURO de propósito: sem `import` e sem a diretiva de cliente. O
 * layout raiz (Server Component) importa dele a constante `SCRIPT_DA_LARGURA_DO_PAINEL`,
 * e uma constante vinda de um módulo de cliente chegaria ao servidor como
 * referência de cliente, não como texto. Por isso também nada toca `window`,
 * `document` ou `localStorage` no topo: o servidor avalia o arquivo.
 *
 * A largura NÃO é estado do React. Ela não muda o que se desenha, só um valor
 * CSS: o token `--painel-nav-w` (`estilos/tokens.css`) continua sendo a fonte, e
 * este módulo apenas o sobrescreve no `style` do `<html>`, onde o `<aside>` da
 * casca e o esqueleto (`EsqueletoDaCasca`) o leem juntos. Assim arrastar não
 * re-renderiza a casca (só a alça, `alca-do-painel.tsx`).
 *
 * Como em `use-sidebar.ts`, a escolha vive em memória e é ESPELHADA no
 * armazenamento: onde gravar lança (janela anônima, dados bloqueados), a alça
 * continua respondendo nesta sessão; só a preferência se perde entre recargas.
 */

/** Mesmo formato de `n1:menu-recolhido`: vale para este navegador. */
export const CHAVE_DA_LARGURA_DO_PAINEL = "n1:largura-do-menu";
export const LARGURA_MINIMA_DO_PAINEL = 192;
export const LARGURA_MAXIMA_DO_PAINEL = 480;
/** O que uma seta do teclado soma ou subtrai. */
export const PASSO_DA_LARGURA_DO_PAINEL = 16;
/** O 14.5rem do token base: só usado quando não há layout para medir (jsdom). */
export const LARGURA_DO_PAINEL_SEM_MEDIDA = 232;

const PROPRIEDADE = "--painel-nav-w";

/** Arredonda e prende entre os limites. */
export function limitarLarguraDoPainel(px: number): number {
  return Math.min(LARGURA_MAXIMA_DO_PAINEL, Math.max(LARGURA_MINIMA_DO_PAINEL, Math.round(px)));
}

/** O texto guardado vira número limitado; o que não é número vira `null` (nunca chega ao CSS). */
export function larguraGuardadaDe(texto: string | null): number | null {
  if (texto === null) return null;
  const numero = Number.parseInt(texto, 10);
  return Number.isNaN(numero) ? null : limitarLarguraDoPainel(numero);
}

let memoria: number | null = null;
let lido = false;

/** A escolha da sessão; na primeira vez lê a chave (em try/catch) e a guarda em memória. */
export function lerLarguraDoPainel(): number | null {
  if (lido) return memoria;
  lido = true;
  try {
    memoria = larguraGuardadaDe(window.localStorage.getItem(CHAVE_DA_LARGURA_DO_PAINEL));
  } catch (error) {
    console.warn("A largura do menu não pôde ser lida; abrindo na largura padrão.", error);
    memoria = null;
  }
  return memoria;
}

/** Escreve (ou tira) o token no `style` do `<html>`. `null` devolve o padrão do token, que é responsivo. */
export function aplicarLarguraDoPainel(px: number | null): void {
  if (typeof document === "undefined") return;
  const estilo = document.documentElement.style;
  if (px === null) estilo.removeProperty(PROPRIEDADE);
  else estilo.setProperty(PROPRIEDADE, `${px}px`);
}

/** Muda a largura da sessão, aplica, e só com `gravar` escreve (ou apaga) a chave. Devolve o valor aplicado. */
export function definirLarguraDoPainel(px: number | null, { gravar }: { readonly gravar: boolean }): number | null {
  const valor = px === null ? null : limitarLarguraDoPainel(px);
  memoria = valor;
  lido = true;
  aplicarLarguraDoPainel(valor);
  if (gravar) {
    try {
      if (valor === null) window.localStorage.removeItem(CHAVE_DA_LARGURA_DO_PAINEL);
      else window.localStorage.setItem(CHAVE_DA_LARGURA_DO_PAINEL, String(valor));
    } catch (error) {
      console.warn("A largura do menu não pôde ser gravada; vale só nesta sessão.", error);
    }
  }
  return valor;
}

/**
 * O texto do `<script>` que o layout raiz põe no `<head>`. Roda enquanto o navegador
 * ainda lê o HTML, antes da primeira pintura: o servidor não sabe o que está no
 * `localStorage`, e o esqueleto da casca é o único HTML que ele entrega até a
 * estrutura chegar. Escrever o token no `<html>` aqui faz o esqueleto já nascer na
 * largura escolhida (padrão "Themes" do guia `preventing-flash-before-hydration.md`
 * do Next desta versão).
 *
 * A regra de leitura TEM de ser a de `larguraGuardadaDe` (parseInt de base 10,
 * `NaN` descartado, preso entre os limites); o teste de paridade em
 * `largura-do-painel.test.tsx` é quem segura as duas iguais. É ES5, sem import,
 * e só números e a chave fixa (por `JSON.stringify`) entram no texto: nenhum dado
 * de pedido, sessão ou pessoa. Um CSP futuro sem `'unsafe-inline'` vai pedir nonce
 * ou hash para ele.
 */
export const SCRIPT_DA_LARGURA_DO_PAINEL = `(function(){try{var t=window.localStorage.getItem(${JSON.stringify(CHAVE_DA_LARGURA_DO_PAINEL)});var n=parseInt(t,10);if(isNaN(n))return;n=Math.min(${LARGURA_MAXIMA_DO_PAINEL},Math.max(${LARGURA_MINIMA_DO_PAINEL},Math.round(n)));document.documentElement.style.setProperty(${JSON.stringify(PROPRIEDADE)},n+"px")}catch(e){}})()`;
