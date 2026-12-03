/**
 * O digesto do Membro e Minhas Tarefas por recorte (Fase 18, D-18-06 e D-18-07): o que o selo, o sino, o Início e
 * Minhas Tarefas leem do estado, calculado no servidor para a tela não baixar o Espaço inteiro só para contar.
 *
 * Nenhuma regra é nova. `digestoDoMembro` chama as MESMAS funções que a tela chamava (`notificacoesDoMembro`,
 * `tarefasAbertasDoMembro`, `recortesDeTarefas`, `gruposDeTarefas`), uma vez cada, e só corta as listas em
 * `LIMITE_DO_DIGESTO` e conta o resto: o total é sempre exato, a lista é o que a tela mostra de cara. Por isso o
 * selo, o sino e os contadores não podem discordar do que a tela calculava.
 *
 * Recebem SEMPRE o estado já recortado por `visibilidadePara` (`visivel`), nunca o inteiro (T-18-23). `agora` vem
 * de fora, para o teste fixar o relógio. Funções puras: nada é gravado e o formato do `DataState` não muda.
 */

import {
  notificacoesDoMembro,
  tarefasAbertasDoMembro,
  type NotificacoesDoMembro,
} from "./derive";
import { diaDoVencimento, gruposDeTarefas, porVencimento, recortesDeTarefas, type GruposDeTarefas } from "./recortes-de-tarefas";
import { fail, ok, type DataState, type OperationResult } from "./state";
import type { Id, Task } from "./types";

/** Quantos itens de cada lista o digesto leva; o total de cada uma vem exato ao lado. */
export const LIMITE_DO_DIGESTO = 50;

/** Os seis recortes de Minhas Tarefas (as abas da página). */
export type RecorteDasMinhas = "minhas" | "abertas" | "vencidas" | "hoje" | "semana" | "todas";

/** As listas de notificações que o digesto corta; `totais` as conta inteiras. */
type ListaDeNotificacao = "aprovacoes" | "mencoes" | "observadas" | "vencidas" | "bloqueadas" | "execucoesFalhas";

export interface DigestoDoMembro {
  /** As Tarefas que esperam pelo Membro (`tarefasAbertasDoMembro`): o total e as primeiras. */
  readonly abertas: { readonly total: number; readonly itens: Task[] };
  /** O tamanho de cada recorte de Minhas Tarefas (`recortesDeTarefas`). */
  readonly contagens: Readonly<Record<RecorteDasMinhas, number>>;
  /** O tamanho de cada grupo do resumo do Início (`gruposDeTarefas`). */
  readonly grupos: Readonly<Record<keyof GruposDeTarefas, number>>;
  /** O vencimento da vencida mais antiga, como o Início a mostra; ausente se nenhuma venceu. */
  readonly vencidaMaisAntiga?: NonNullable<Task["dueDate"]>;
  /** A agenda de hoje (`recortes.hoje`), cortada. */
  readonly hoje: Task[];
  /**
   * `notificacoesDoMembro` sem as Conversas (que moram nas tabelas do CRM e a tela soma pelo `total` de
   * `GET /conversas`): cada lista cortada, `totais` com o comprimento inteiro e `total` a soma deles.
   */
  readonly notificacoes: Omit<NotificacoesDoMembro, "conversas" | "conversasTotal" | "total"> & {
    readonly totais: Readonly<Record<ListaDeNotificacao, number>>;
    readonly total: number;
  };
}

const primeiras = <T>(itens: readonly T[]): T[] => itens.slice(0, LIMITE_DO_DIGESTO);

/** A vencida mais antiga pelo DIA do vencimento no fuso do Espaço (um dia civil e um instante não se comparam como texto). */
function vencimentoDaMaisAntiga(vencidas: readonly Task[], fuso: string): Task["dueDate"] {
  let melhor: (Task & { readonly dueDate: NonNullable<Task["dueDate"]> }) | undefined;
  const antes = (a: Task & { readonly dueDate: NonNullable<Task["dueDate"]> }, b: Task & { readonly dueDate: NonNullable<Task["dueDate"]> }): boolean =>
    ((diaDoVencimento(a, fuso) ?? "").localeCompare(diaDoVencimento(b, fuso) ?? "") || a.dueDate.value.localeCompare(b.dueDate.value)) < 0;
  for (const t of vencidas) {
    if (t.dueDate === undefined) continue;
    const candidata = t as Task & { readonly dueDate: NonNullable<Task["dueDate"]> };
    // `<` estrito: no empate fica a primeira, como o `sort` estável + `[0]` do Início.
    if (melhor === undefined || antes(candidata, melhor)) melhor = candidata;
  }
  return melhor?.dueDate;
}

/**
 * O digesto: tudo que o selo, o sino, a barra global e o Início leem sobre as Tarefas do Membro, de uma vez.
 * `total` das notificações NÃO inclui as Conversas: a tela soma o `total` de `GET /conversas`, como hoje.
 */
export function digestoDoMembro(visivel: DataState, memberId: Id, agora: Date): DigestoDoMembro {
  const n = notificacoesDoMembro(visivel, memberId, agora, { itens: [], total: 0 });
  const abertas = tarefasAbertasDoMembro(visivel, memberId);
  const recortes = recortesDeTarefas(visivel, memberId, agora);
  const grupos = gruposDeTarefas(visivel, memberId, agora);
  const vencimento = vencimentoDaMaisAntiga(recortes.vencidas, visivel.workspace.locale.timezone);
  return {
    abertas: { total: abertas.length, itens: primeiras(abertas) },
    contagens: {
      minhas: recortes.minhas.length,
      abertas: recortes.abertas.length,
      vencidas: recortes.vencidas.length,
      hoje: recortes.hoje.length,
      semana: recortes.semana.length,
      todas: recortes.todas.length,
    },
    grupos: {
      vencidas: grupos.vencidas.length,
      emAndamento: grupos.emAndamento.length,
      proximas: grupos.proximas.length,
      depois: grupos.depois.length,
    },
    ...(vencimento === undefined ? {} : { vencidaMaisAntiga: vencimento }),
    hoje: primeiras(recortes.hoje),
    notificacoes: {
      aprovacoes: primeiras(n.aprovacoes),
      mencoes: primeiras(n.mencoes),
      observadas: primeiras(n.observadas),
      // Da mais atrasada para a mais recente ANTES do corte: com mais vencidas que o limite, a lista cortada traz as mais
      // atrasadas de todas, não as primeiras do estado (a tela das Notificações mostra as 10 mais atrasadas dela).
      vencidas: primeiras(porVencimento(n.vencidas)),
      bloqueadas: primeiras(n.bloqueadas),
      execucoesFalhas: primeiras(n.execucoesFalhas),
      totais: {
        aprovacoes: n.aprovacoes.length,
        mencoes: n.mencoes.length,
        observadas: n.observadas.length,
        vencidas: n.vencidas.length,
        bloqueadas: n.bloqueadas.length,
        execucoesFalhas: n.execucoesFalhas.length,
      },
      total: n.total,
    },
  };
}

/** A página de Minhas Tarefas: o padrão e o teto que a rota aceita. */
export const LIMITES_DAS_MINHAS = { paginaPadrao: 50, paginaMaxima: 200 } as const;

/** Recusa limite fora de `1..paginaMaxima` e deslocamento que não é inteiro não negativo. */
export function validarPaginaDasMinhas(limite: number, deslocamento: number): OperationResult<{ readonly limite: number; readonly deslocamento: number }> {
  if (!Number.isInteger(limite) || limite < 1 || limite > LIMITES_DAS_MINHAS.paginaMaxima) {
    return fail(`O limite vai de 1 a ${LIMITES_DAS_MINHAS.paginaMaxima}.`, "limite");
  }
  if (!Number.isInteger(deslocamento) || deslocamento < 0) return fail("O deslocamento é um inteiro a partir de 0.", "deslocamento");
  return ok({ limite, deslocamento });
}

/**
 * Uma página de um recorte de Minhas Tarefas, na ordem em que a tela os mostra (`recortesDeTarefas`): `itens` é a
 * fatia `[deslocamento, deslocamento + limite)`, `total` o tamanho do recorte e `contagens` as seis abas.
 * Chame `validarPaginaDasMinhas` antes: aqui limite e deslocamento não são conferidos.
 */
export function minhasTarefas(
  visivel: DataState,
  memberId: Id,
  agora: Date,
  recorte: RecorteDasMinhas,
  limite: number,
  deslocamento: number,
): { readonly itens: Task[]; readonly total: number; readonly contagens: Readonly<Record<RecorteDasMinhas, number>> } {
  const recortes = recortesDeTarefas(visivel, memberId, agora);
  const doRecorte = recortes[recorte];
  return {
    itens: doRecorte.slice(deslocamento, deslocamento + limite),
    total: doRecorte.length,
    contagens: {
      minhas: recortes.minhas.length,
      abertas: recortes.abertas.length,
      vencidas: recortes.vencidas.length,
      hoje: recortes.hoje.length,
      semana: recortes.semana.length,
      todas: recortes.todas.length,
    },
  };
}
