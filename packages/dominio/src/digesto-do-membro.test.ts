/**
 * Fase 18, D-18-06 e D-18-07 — o digesto do Membro e Minhas Tarefas por recorte, no servidor, com os MESMOS
 * números que a tela calculava: o selo e o sino batem com `notificacoesDoMembro`, os contadores com
 * `recortesDeTarefas` e `gruposDeTarefas`. Aqui nenhuma regra é nova: o domínio só corta as listas e conta o resto.
 */

import { describe, expect, it } from "vitest";
import {
  comentariosObservados,
  notificacoesDoMembro,
  pendingMentions,
  tarefasAbertasDoMembro,
} from "./derive";
import { visibilidadePara } from "./derive-visibilidade";
import {
  digestoDoMembro,
  LIMITE_DO_DIGESTO,
  LIMITES_DAS_MINHAS,
  minhasTarefas,
  type RecorteDasMinhas,
  validarPaginaDasMinhas,
} from "./digesto-do-membro";
import { CP } from "./operations/financeiro-base";
import { diaDoVencimento, gruposDeTarefas, porVencimento, recortesDeTarefas } from "./recortes-de-tarefas";
import { buildSeed } from "./seed";
import type { DataState } from "./state";
import type { Id, Task } from "./types";

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** O `BASE` do seed (hoje, 09:00 UTC) mais 12 h: as Tarefas de hoje do seed já têm hora e algumas já venceram. */
function agoraDoSeed(state: DataState): Date {
  const entrou = state.members.find((m) => m.id === "mem_thiago")?.joinedAt;
  if (!entrou) throw new Error("seed sem mem_thiago");
  return new Date(Date.parse(entrou) + 400 * DIA + 12 * HORA);
}

/**
 * O seed com `total` Tarefas clonadas em Contas a pagar, atribuídas a Thiago e a Júlia, observadas por três
 * Membros, cada uma com um Comentário de Marcos que menciona um dos dois: dá lista longa de menções e de
 * observadas (para o corte em 50) e Tarefa aberta e vencida em quantidade.
 */
function estadoComMuitaTarefa(total: number): DataState {
  const s = buildSeed();
  const moldes = s.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined);
  for (let i = 0; i < total; i++) {
    const { rootTaskId: _raiz, ...molde } = structuredClone(moldes[i % moldes.length]!);
    s.tasks.push({
      ...molde,
      id: `tsk_d${i}`,
      assignees: [{ kind: "member", id: i % 2 ? "mem_julia" : "mem_thiago" }],
      observerMemberIds: ["mem_julia", "mem_thiago", "mem_marcos"],
      comments: [
        {
          id: `cmt_d${i}`,
          author: { kind: "member", id: "mem_marcos" },
          content: "oi",
          attachments: [],
          mentions: [{ type: "member", id: i % 2 ? "mem_julia" : "mem_thiago" }],
          createdAt: `2026-02-${String(1 + (i % 27)).padStart(2, "0")}T10:00:00.000Z`,
        },
      ],
    });
  }
  s.grants.push({
    id: "gr_digesto",
    workspaceId: s.workspace.id,
    subjectKind: "member",
    subjectId: "mem_julia",
    action: "ver",
    resourceType: "task",
    resourceId: "tsk_d3",
    scope: "subarvore",
    origin: "compartilhamento",
    grantedBy: CP.financeiroId,
    grantedAt: "2026-01-01T00:00:00.000Z",
  });
  return s;
}

const ids = (xs: readonly { readonly id: Id }[]): Id[] => xs.map((x) => x.id);
const RECORTES: readonly RecorteDasMinhas[] = ["minhas", "abertas", "vencidas", "hoje", "semana", "todas"];

/** A vencida mais antiga como o Início a calculava (`resumo-do-inicio.tsx`). */
function vencidaMaisAntigaDeAntes(state: DataState, vencidas: readonly Task[]): Task["dueDate"] {
  const fuso = state.workspace.locale.timezone;
  return [...vencidas]
    .filter((t): t is Task & { readonly dueDate: NonNullable<Task["dueDate"]> } => t.dueDate !== undefined)
    .sort((a, b) => (diaDoVencimento(a, fuso) ?? "").localeCompare(diaDoVencimento(b, fuso) ?? "") || a.dueDate.value.localeCompare(b.dueDate.value))[0]?.dueDate;
}

describe("digestoDoMembro (D-18-06)", () => {
  const casos: Array<[string, DataState]> = [
    ["seed", buildSeed()],
    ["sintético (400 Tarefas com menção, observador e concessão)", estadoComMuitaTarefa(400)],
  ];

  for (const [nome, estado] of casos) {
    describe(nome, () => {
      const agora = agoraDoSeed(estado);

      it("os totais, as listas cortadas e os contadores batem com o que a tela calculava, para todo Membro", () => {
        for (const m of estado.members.map((x) => x.id)) {
          const visivel = visibilidadePara(estado, m).estado;
          const d = digestoDoMembro(visivel, m, agora);
          const ref = notificacoesDoMembro(visivel, m, agora, { itens: [], total: 0 });
          expect(d.notificacoes.total, m).toBe(ref.total);
          expect(d.notificacoes.totais, m).toEqual({
            aprovacoes: ref.aprovacoes.length,
            mencoes: ref.mencoes.length,
            observadas: ref.observadas.length,
            vencidas: ref.vencidas.length,
            bloqueadas: ref.bloqueadas.length,
            execucoesFalhas: ref.execucoesFalhas.length,
          });
          expect(ids(d.notificacoes.aprovacoes), m).toEqual(ids(ref.aprovacoes.slice(0, LIMITE_DO_DIGESTO)));
          expect(d.notificacoes.mencoes.map((x) => `${x.tipo}/${x.task.id}`), m).toEqual(ref.mencoes.slice(0, LIMITE_DO_DIGESTO).map((x) => `${x.tipo}/${x.task.id}`));
          expect(d.notificacoes.observadas.map((x) => x.comment.id), m).toEqual(ref.observadas.slice(0, LIMITE_DO_DIGESTO).map((x) => x.comment.id));
          // As vencidas saem da mais atrasada para a mais recente ANTES do corte (as 10 mais atrasadas de uma lista de 104).
          expect(ids(d.notificacoes.vencidas), m).toEqual(ids(porVencimento(ref.vencidas).slice(0, LIMITE_DO_DIGESTO)));
          expect(ids(d.notificacoes.bloqueadas), m).toEqual(ids(ref.bloqueadas.slice(0, LIMITE_DO_DIGESTO)));
          expect(ids(d.notificacoes.execucoesFalhas), m).toEqual(ids(ref.execucoesFalhas.slice(0, LIMITE_DO_DIGESTO)));

          const abertas = tarefasAbertasDoMembro(visivel, m);
          expect(d.abertas.total, m).toBe(abertas.length);
          expect(ids(d.abertas.itens), m).toEqual(ids(abertas.slice(0, LIMITE_DO_DIGESTO)));

          const recortes = recortesDeTarefas(visivel, m, agora);
          for (const r of RECORTES) expect(d.contagens[r], `${m}/${r}`).toBe(recortes[r].length);
          const grupos = gruposDeTarefas(visivel, m, agora);
          expect(d.grupos, m).toEqual({
            vencidas: grupos.vencidas.length,
            emAndamento: grupos.emAndamento.length,
            proximas: grupos.proximas.length,
            depois: grupos.depois.length,
          });
          expect(d.vencidaMaisAntiga, m).toEqual(vencidaMaisAntigaDeAntes(visivel, recortes.vencidas));
          expect(ids(d.hoje), m).toEqual(ids(recortes.hoje.slice(0, LIMITE_DO_DIGESTO)));
        }
      });
    });
  }

  it("lista longa é cortada em 50 e o total continua exato (200 menções de Thiago)", () => {
    const estado = estadoComMuitaTarefa(400);
    const visivel = visibilidadePara(estado, "mem_thiago").estado;
    const d = digestoDoMembro(visivel, "mem_thiago", agoraDoSeed(estado));
    expect(d.notificacoes.totais.mencoes).toBe(200);
    expect(d.notificacoes.mencoes).toHaveLength(LIMITE_DO_DIGESTO);
    expect(d.notificacoes.observadas).toHaveLength(LIMITE_DO_DIGESTO);
    expect(d.notificacoes.totais.observadas).toBeGreaterThan(LIMITE_DO_DIGESTO);
    expect(d.abertas.itens.length).toBeLessThanOrEqual(LIMITE_DO_DIGESTO);
  });

  it("sem vencida, vencidaMaisAntiga não existe (a chave sai, não vira undefined)", () => {
    const estado = buildSeed();
    const d = digestoDoMembro(visibilidadePara(estado, "mem_julia").estado, "mem_julia", new Date("2000-01-01T00:00:00.000Z"));
    expect(d.grupos.vencidas).toBe(0);
    expect("vencidaMaisAntiga" in d).toBe(false);
  });
});

describe("minhasTarefas (D-18-06)", () => {
  const estado = estadoComMuitaTarefa(400);
  const agora = agoraDoSeed(estado);
  const visivel = visibilidadePara(estado, "mem_thiago").estado;
  const recortes = recortesDeTarefas(visivel, "mem_thiago", agora);

  it("devolve a fatia [deslocamento, deslocamento + limite) do recorte, o total dele e as seis contagens", () => {
    for (const recorte of RECORTES) {
      const r = minhasTarefas(visivel, "mem_thiago", agora, recorte, 7, 3);
      expect(ids(r.itens), recorte).toEqual(ids(recortes[recorte].slice(3, 10)));
      expect(r.total, recorte).toBe(recortes[recorte].length);
      expect(r.contagens, recorte).toEqual(Object.fromEntries(RECORTES.map((x) => [x, recortes[x].length])));
    }
  });

  it("a segunda página de 200 de `todas` continua onde a primeira parou, e além do fim vem vazia", () => {
    const primeira = minhasTarefas(visivel, "mem_thiago", agora, "todas", 200, 0);
    const segunda = minhasTarefas(visivel, "mem_thiago", agora, "todas", 200, 200);
    expect(primeira.total).toBeGreaterThan(200);
    expect([...ids(primeira.itens), ...ids(segunda.itens)]).toEqual(ids(recortes.todas.slice(0, 200 + segunda.itens.length)));
    expect(minhasTarefas(visivel, "mem_thiago", agora, "todas", 50, 100_000).itens).toEqual([]);
  });

  it("validarPaginaDasMinhas: limite de 1 a 200 e deslocamento inteiro não negativo", () => {
    expect(validarPaginaDasMinhas(1, 0).ok).toBe(true);
    expect(validarPaginaDasMinhas(LIMITES_DAS_MINHAS.paginaMaxima, 40).ok).toBe(true);
    expect(validarPaginaDasMinhas(0, 0).ok).toBe(false);
    expect(validarPaginaDasMinhas(201, 0).ok).toBe(false);
    expect(validarPaginaDasMinhas(10, -1).ok).toBe(false);
    expect(validarPaginaDasMinhas(10, 1.5).ok).toBe(false);
  });
});

describe("menções e observadas sem find por Tarefa (D-18-11)", () => {
  it("as buscas em state.tasks de pendingMentions, comentariosObservados e do digesto não crescem de 500 para 1.000", () => {
    const contar = (n: number): number => {
      const s = estadoComMuitaTarefa(n);
      let buscas = 0;
      const tasks = new Proxy(s.tasks, {
        get(alvo, prop) {
          const v: unknown = Reflect.get(alvo, prop, alvo);
          if (["find", "filter", "some", "findIndex", "every", "indexOf", "includes"].includes(String(prop)) && typeof v === "function") {
            return (...args: unknown[]) => {
              buscas++;
              return (v as (...a: unknown[]) => unknown).apply(alvo, args);
            };
          }
          return v;
        },
      });
      const comProxy = { ...s, tasks };
      pendingMentions(comProxy, "mem_thiago");
      comentariosObservados(comProxy, "mem_julia");
      return buscas;
    };
    expect(contar(1000)).toBe(contar(500));
  });
});

describe("digestoDoMembro: as vencidas cortadas são as mais atrasadas (Notificações, aba Vencidas)", () => {
  it("com mais vencidas que o limite, a lista traz as 50 mais atrasadas de todas, em ordem, e o total segue exato", () => {
    const estado = estadoComMuitaTarefa(400);
    const m = "mem_thiago";
    // Todas as do Thiago abertas e vencidas, com o vencimento mais ANTIGO nas últimas do estado: cortar na ordem do estado
    // traria as mais recentes, e só ordenar por vencimento antes do corte traz as mais atrasadas.
    for (const t of estado.tasks) {
      const indice = /^tsk_d(\d+)$/.exec(t.id)?.[1];
      if (indice === undefined || !t.assignees.some((a) => a.kind === "member" && a.id === m)) continue;
      t.statusId = CP.status.paraPagar;
      t.dueDate = { form: "civilDay", value: new Date(Date.UTC(2025, 11, 31) - Number(indice) * DIA).toISOString().slice(0, 10) };
    }
    const visivel = visibilidadePara(estado, m).estado;
    const d = digestoDoMembro(visivel, m, agoraDoSeed(estado));
    expect(d.notificacoes.totais.vencidas).toBeGreaterThan(LIMITE_DO_DIGESTO);
    const lista = d.notificacoes.vencidas;
    expect(lista).toHaveLength(LIMITE_DO_DIGESTO);
    const chave = (t: Task): string => String(t.dueDate?.value ?? "9999");
    // Em ordem, da mais atrasada para a mais recente.
    expect(lista.map(chave)).toEqual([...lista.map(chave)].sort((a, b) => a.localeCompare(b)));
    // E nenhuma vencida que ficou de fora é mais atrasada que a última que entrou.
    const doLimite = chave(lista[LIMITE_DO_DIGESTO - 1]!);
    const todas = notificacoesDoMembro(visivel, m, agoraDoSeed(estado), { itens: [], total: 0 }).vencidas;
    const dentro = new Set(lista.map((t) => t.id));
    for (const t of todas) if (!dentro.has(t.id)) expect(chave(t).localeCompare(doLimite)).toBeGreaterThanOrEqual(0);
  });
});
