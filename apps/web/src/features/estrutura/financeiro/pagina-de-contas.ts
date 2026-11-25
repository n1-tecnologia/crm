/**
 * A PÁGINA DE CONTAS (U-166, PADRÕES §15 e §20): em que ordem as contas de um
 * grupo (ou de uma coluna do Quadro) aparecem, e quais entram na página que se
 * desenha. Puro, sem React, para ser testado.
 *
 * A ORDEM vem antes do corte. Sem ela, a página seguia a ordem do estado: abrir
 * "Pagas" mostrava as 50 contas mais antigas, e as pagas deste mês ficavam a
 * dezenas de "Mostrar mais". A Visualização com ordenação (`sortBy`) manda, e
 * sem ela as contas abertas vêm por vencimento crescente e o histórico pela
 * quitação (ou pelo vencimento) mais recente primeiro.
 *
 * A PÁGINA guarda sempre as contas que precisam estar à vista
 * (`useContasAVista`): a recém-criada ou recém-mudada, a que o servidor ainda
 * não confirmou e a aberta no popup. Fora da página, elas sobem para o topo do
 * grupo, logo abaixo do compositor de onde nasceram; o registro novo aparece no
 * grupo onde vai viver, em vez de nascer depois do corte, invisível.
 */

import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";
import { GRUPOS_DE_HISTORICO, pagoEm, quitacoesDaLista, vencimentoDe, type FinanceGroup, type FinanceProfile } from "./lens";

/**
 * As contas chegaram na ordem do estado? Sem `sortBy`, a Visualização
 * (`applyView`) e os filtros financeiros só filtram, e a ordem é a de
 * `state.tasks`; com `sortBy`, é a da ordenação, e a lente a respeita. Uma
 * passada só por `state.tasks`, por referência (os filtros guardam os mesmos
 * objetos).
 *
 * Limite conhecido: a ordenação que coincide com a ordem do estado (por criação,
 * crescente, numa Lista que nunca reordenou) é lida como "sem ordenação", e a
 * lente aplica a sua. A página da Lista não entrega o `sortBy` à lente; quando
 * entregar, esta conta sai.
 */
export function naOrdemDoEstado(state: DataState, tasks: readonly Task[]): boolean {
  let j = 0;
  for (const t of state.tasks) {
    if (j === tasks.length) break;
    if (t === tasks[j]) j += 1;
  }
  return j === tasks.length;
}

/**
 * A ordem da lente dentro de um grupo: abertas por vencimento crescente (a que
 * vence primeiro em cima); histórico pela quitação, ou pelo vencimento, mais
 * recente primeiro. Sem data, no fim. Estável: o empate guarda a ordem que veio.
 * `quitacoes` é o índice de `quitacoesDaLista`, montado uma vez por quem chama
 * (sem ele, o histórico monta o seu uma vez aqui, nunca uma vez por conta).
 */
export function ordenarContas(
  state: DataState,
  itens: readonly Task[],
  historico: boolean,
  quitacoes?: ReadonlyMap<Id, number>,
): Task[] {
  const primeira = itens[0];
  const indice = historico && primeira ? (quitacoes ?? quitacoesDaLista(state, primeira.listId)) : undefined;
  const chave = (t: Task): number => (historico ? (pagoEm(state, t, indice) ?? vencimentoDe(t)) : vencimentoDe(t));
  const comChave = itens.map((t, i) => ({ t, i, k: chave(t) }));
  comChave.sort((a, b) => {
    const semA = Number.isNaN(a.k);
    const semB = Number.isNaN(b.k);
    if (semA || semB) return semA === semB ? a.i - b.i : semA ? 1 : -1;
    const diferenca = historico ? b.k - a.k : a.k - b.k;
    return diferenca !== 0 ? diferenca : a.i - b.i;
  });
  return comChave.map((x) => x.t);
}

/** O que um grupo desenha: as contas, quantas são as de fora da página que subiram, e quantas o próximo "Mostrar mais" traz. */
export interface FatiaDaPagina {
  readonly visiveis: readonly Task[];
  /** As contas à vista que estavam além da página e subiram para o topo. */
  readonly extras: number;
  /** Quantas contas ainda não aparecem. */
  readonly faltam: number;
  /** Quantas contas novas o próximo "Mostrar mais" desenha (as já à vista não contam). */
  readonly proximas: number;
}

/**
 * A página de um grupo: as primeiras `limite` contas e, ANTES delas, as contas à
 * vista que ficaram além do corte. Nada se repete: uma conta à vista dentro da
 * página aparece no lugar dela.
 */
export function fatiaDaPagina(itens: readonly Task[], limite: number, aVista: ReadonlySet<Id>, passo: number): FatiaDaPagina {
  const pagina = itens.slice(0, limite);
  const alem = itens.slice(limite);
  const extras = aVista.size === 0 ? [] : alem.filter((t) => aVista.has(t.id));
  const visiveis = extras.length === 0 ? pagina : [...extras, ...pagina];
  const proximas = itens.slice(limite, limite + passo).filter((t) => !aVista.has(t.id)).length;
  return { visiveis, extras: extras.length, faltam: itens.length - visiveis.length, proximas };
}

/**
 * A primeira conta que o "Mostrar mais" traz: a da posição `limite` que ainda não
 * estava à vista. É para ela que o foco vai depois do clique (o botão some na
 * última página, e o foco não pode cair no `<body>`).
 */
export function primeiraDaProxima(itens: readonly Task[], limite: number, aVista: ReadonlySet<Id>, passo: number): Task | undefined {
  return itens.slice(limite, limite + passo).find((t) => !aVista.has(t.id)) ?? itens[limite];
}

/**
 * Segunda passada · G2 (U-022): a ordem em que a Tabela de uma Lista financeira
 * abre quando nem a Visualização nem um cabeçalho ordenam. A dos grupos da lente
 * (o que pede ação primeiro, o histórico por último) e, dentro de cada grupo, a
 * de `ordenarContas`. A Tabela de Contas a pagar abria nas pagas de janeiro de
 * 2025, na ordem do estado, e as 45 a pagar ficavam perdidas entre 3.034. O
 * índice das quitações sai uma vez, só se houver histórico com mais de uma conta.
 */
export function naOrdemDaLente(state: DataState, profile: FinanceProfile, tasks: readonly Task[], now: Date): Task[] {
  const porGrupo = new Map<FinanceGroup, Task[]>();
  for (const t of tasks) {
    const g = profile.groupOf(state, t, now);
    const lista = porGrupo.get(g);
    if (lista) lista.push(t);
    else porGrupo.set(g, [t]);
  }
  const comHistorico = profile.groups.some((g) => GRUPOS_DE_HISTORICO.has(g) && (porGrupo.get(g)?.length ?? 0) > 1);
  const quitacoes = comHistorico ? quitacoesDaLista(state, profile.listId) : undefined;
  return profile.groups.flatMap((g) => {
    const itens = porGrupo.get(g) ?? [];
    return itens.length < 2 ? itens : ordenarContas(state, itens, GRUPOS_DE_HISTORICO.has(g), quitacoes);
  });
}
