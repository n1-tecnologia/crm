/**
 * WP2 — as contas puras da BUSCA GLOBAL (`/buscar`), testadas em node.
 *
 * A auditoria achou a busca por "Contas" abrindo com dez Tarefas que não têm
 * "contas" no nome (casaram pela descrição) e só depois as Listas "Contas a
 * pagar" e "Contas a receber", o resultado mais provável. Agora cada resultado
 * tem uma NOTA de casamento e as famílias que chegam juntas (as do store) vêm
 * pela melhor nota de cada uma. As que chegam DEPOIS (as do CRM, da api) ficam
 * no fim, na ordem de sempre: quem chega depois nunca empurra para baixo o que
 * já está na tela (o clique que mirava o primeiro resultado abriria outro).
 */

/** A nota de quem casa só pelo identificador ou pelo conteúdo (descrição, resumo, e-mail). */
export const NOTA_SO_CONTEUDO = 4;

/**
 * Quão bem um registro casa com o termo (menor é melhor): 0 o nome É o termo; 1
 * o nome começa por ele; 2 uma palavra do nome começa por ele; 3 o termo está
 * no meio do nome; 4 casou só pelo resto (identificador, descrição). Maiúsculas
 * não contam; acentos contam, como no filtro da tela.
 */
export function notaDoCasamento(termo: string, nome: string): number {
  const t = termo.trim().toLowerCase();
  const n = nome.trim().toLowerCase();
  if (t === "" || n === "") return NOTA_SO_CONTEUDO;
  if (n === t) return 0;
  if (n.startsWith(t)) return 1;
  if (n.split(/[\s\-–·.,:;/()[\]]+/).some((palavra) => palavra.startsWith(t))) return 2;
  if (n.includes(t)) return 3;
  return NOTA_SO_CONTEUDO;
}

/** Um grupo de resultados com a nota de cada um. */
export interface GrupoComNota<T extends { readonly nota: number }> {
  readonly label: string;
  readonly hits: readonly T[];
}

/** Os resultados pela nota; o empate fica na ordem de antes (`sort` é estável). */
export function ordenarPorNota<T extends { readonly nota: number }>(hits: readonly T[]): T[] {
  return [...hits].sort((a, b) => a.nota - b.nota);
}

/**
 * Os resultados pela nota DENTRO de cada lote: o primeiro com `primeiro` itens
 * (a página de início), os seguintes com `depois` (cada "Ver mais"). É a ordem
 * das famílias que vêm da api em páginas que crescem: a página maior traz os
 * mesmos primeiros itens e mais alguns, e ordenar tudo de novo misturaria os
 * novos no meio dos que já estavam à vista. Por lote, os de antes ficam onde
 * estavam e os novos entram no fim.
 */
export function ordenarEmLotes<T extends { readonly nota: number }>(hits: readonly T[], primeiro: number, depois: number): T[] {
  const lotes: T[][] = [];
  let inicio = 0;
  for (let tamanho = Math.max(1, primeiro); inicio < hits.length; tamanho = Math.max(1, depois)) {
    lotes.push(ordenarPorNota(hits.slice(inicio, inicio + tamanho)));
    inicio += tamanho;
  }
  return lotes.flat();
}

export interface OpcoesDaOrdem {
  /** As famílias que chegam DEPOIS das outras (as do CRM, da api): no fim, na ordem dada, com os resultados por lote. */
  readonly chegamDepois?: ReadonlySet<string>;
  /** Os lotes das que chegam depois: a página de início e cada "Ver mais". Sem isto, um lote só. */
  readonly lotes?: { readonly primeiro: number; readonly depois: number };
}

/**
 * A ordem da tela. Os resultados de cada grupo pela nota (o empate fica na
 * ordem de antes; nas famílias que chegam depois, por lote). Os grupos que
 * chegam juntos pela melhor nota de cada um (o empate fica na ordem das
 * famílias), e os que chegam depois no fim, na ordem dada: um grupo da api que
 * responde 300 ms depois do primeiro desenho entra abaixo do que já está à
 * vista, nunca acima.
 */
export function ordenarPorCasamento<T extends { readonly nota: number }, G extends GrupoComNota<T>>(grupos: readonly G[], opcoes: OpcoesDaOrdem = {}): G[] {
  const depois = opcoes.chegamDepois ?? new Set<string>();
  const melhor = (grupo: G): number => grupo.hits.reduce((min, hit) => Math.min(min, hit.nota), Number.POSITIVE_INFINITY);
  const comResultadosEmOrdem = (grupo: G): G => ({
    ...grupo,
    hits: depois.has(grupo.label) && opcoes.lotes ? ordenarEmLotes(grupo.hits, opcoes.lotes.primeiro, opcoes.lotes.depois) : ordenarPorNota(grupo.hits),
  });
  const juntos = grupos
    .filter((grupo) => !depois.has(grupo.label))
    .map((grupo, ordem) => ({ grupo: comResultadosEmOrdem(grupo), ordem }))
    .sort((a, b) => melhor(a.grupo) - melhor(b.grupo) || a.ordem - b.ordem)
    .map(({ grupo }) => grupo);
  return [...juntos, ...grupos.filter((grupo) => depois.has(grupo.label)).map(comResultadosEmOrdem)];
}

/** Até quantas famílias o resumo nomeia; com mais, diz quantos grupos. */
const FAMILIAS_NOMEADAS = 3;

/** O número como se escreve em pt-BR ("2.345"): os totais do CRM chegam aos milhares (§21). */
export const NUMERO_DA_BUSCA = new Intl.NumberFormat("pt-BR");

/**
 * "1 resultado em Listas", "34 resultados em Tarefas e Listas", "2.345
 * resultados em 5 grupos": a contagem do cabeçalho, sem "(s)" e sem "família"
 * (jargão), com o número no formato do pt-BR.
 */
export function resumoDaBusca(total: number, familias: readonly string[]): string {
  const resultados = `${NUMERO_DA_BUSCA.format(total)} ${total === 1 ? "resultado" : "resultados"}`;
  if (familias.length === 0) return resultados;
  if (familias.length > FAMILIAS_NOMEADAS) return `${resultados} em ${familias.length} grupos`;
  return `${resultados} em ${new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(familias)}`;
}

/* ── Segunda passada · G4: o código da Tarefa (U-050) ──────────────────────── */

/**
 * O código de Tarefa sem o que muda de quem digita: minúsculas, sem espaço,
 * hífen, travessão, sublinhado nem ponto. "N1-6578", "n1 6578" e "N16578" dão
 * todos "n16578": a busca casa o código que a pessoa digitou do jeito dela.
 */
export function normalizarCodigo(texto: string): string {
  return texto.toLowerCase().replace(/[\s\-\u2010-\u2015_.]+/g, "");
}

/**
 * O termo é um código de Tarefa do Espaço de Trabalho: o prefixo dele
 * (`workspace.taskReadableId.prefix`: "OPS", "N1"), um separador opcional e o
 * número ("OPS-6578", "ops 6578", "N16578"). Devolve o código normalizado, ou
 * `null`. Revisão do U-050: antes, qualquer palavra curta seguida de número
 * ("Sprint 3", "nota 2024", "q4") passava por código, e o vazio da busca dava a
 * dica do formato do código a quem procurava uma sprint.
 */
export function codigoDoTermo(termo: string, prefixo: string | null | undefined): string | null {
  const base = normalizarCodigo(prefixo ?? "");
  if (base === "") return null;
  const limpo = normalizarCodigo(termo.trim());
  return limpo.startsWith(base) && /^\d+$/.test(limpo.slice(base.length)) ? limpo : null;
}

/** O termo como expressão regular literal (os caracteres especiais escapados). */
function literal(termo: string): string {
  return termo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Onde o termo aparece no texto: o início e o fim de cada ocorrência, nos
 * índices do PRÓPRIO texto (o realce da tela os aplica ao nó de texto). Sem
 * diferença de maiúsculas, procurando no texto original: baixar a caixa antes
 * mudaria o comprimento onde a minúscula tem outro tamanho ("İ" vira "i̇", duas
 * unidades) e os índices deslizariam para fora do texto. Uma faixa que passasse
 * do fim é descartada.
 */
export function ocorrencias(texto: string, termo: string): Array<{ readonly inicio: number; readonly fim: number }> {
  const t = termo.trim();
  if (t === "") return [];
  const achadas: Array<{ readonly inicio: number; readonly fim: number }> = [];
  for (const casamento of texto.matchAll(new RegExp(literal(t), "giu"))) {
    const inicio = casamento.index;
    const fim = inicio + casamento[0].length;
    if (casamento[0].length > 0 && fim <= texto.length) achadas.push({ inicio, fim });
  }
  return achadas;
}
