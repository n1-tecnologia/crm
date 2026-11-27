/**
 * Fase 18, D-18-09 — o corte por ciclo de vida EFETIVO que tira arquivados e lixeira da carga normal.
 * A regra é a de `effectiveLifecycleOf*` (o mais restritivo entre o próprio e os ancestrais); aqui ela
 * ganha a variante em O(N) e a definição única de "o que é carga normal" e "o que é inativo".
 */

import { describe, expect, it } from "vitest";
import {
  effectiveLifecycleOfContainer,
  effectiveLifecycleOfList,
  effectiveLifecycleOfTask,
  isBlocked,
  isTerminalCategory,
  memberReachesContainer,
  memberSeesTask,
  statusCategory,
  subtaskProgress,
} from "./derive";
import { visibilidadePara } from "./derive-visibilidade";
import type { Ordens } from "./diferenca";
import {
  ACAO_DA_FATIA_DA_LISTA,
  cicloDeVidaIndexado,
  contagensPorLista,
  estruturaDoEstado,
  fatiaDaLista,
  fatiaDaTarefa,
  fatiaPorIds,
  inativosDe,
  ordensDaFatia,
  semInativos,
  tarefasCompartilhadasCom,
} from "./fatias-do-estado";
import { CP } from "./operations/financeiro-base";
import { buildSeed } from "./seed";
import type { DataState } from "./state";
import type { Id, Lifecycle, Task } from "./types";

/** Muda o `lifecycle` de um registro do clone (o campo é do registro, não do tipo da coleção). */
function definirCiclo(registro: { lifecycle: Lifecycle } | undefined, ciclo: Lifecycle): void {
  if (!registro) throw new Error("registro de teste ausente");
  registro.lifecycle = ciclo;
}

/**
 * O seed (que já traz uma Lista na lixeira, Tarefas arquivadas e na lixeira e três Subtarefas) com o que
 * falta para a regra se provar: uma Pasta ARQUIVADA com Listas ativas dentro, uma Subtarefa de Tarefa na
 * lixeira, um ciclo `parentTaskId` A→B→A e um pai ausente.
 */
function estadoComInativos(): DataState {
  const s = buildSeed();
  definirCiclo(s.folders.find((f) => f.id === "fld_propostas"), "arquivado"); // lst_propostas fica ativa dentro dela
  const mae = s.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo");
  const filha = s.tasks.find((t) => t.listId === "lst_prospeccao" && t.id !== mae?.id && t.lifecycle === "ativo");
  if (!mae || !filha) throw new Error("o seed precisa de duas Tarefas ativas em lst_prospeccao");
  filha.parentTaskId = mae.id;
  definirCiclo(mae, "naLixeira"); // a Subtarefa ativa de Tarefa na lixeira
  const [a, b, orfa] = s.tasks.filter((t) => t.listId === "lst_indicadores" && t.lifecycle === "ativo" && t.parentTaskId === undefined);
  if (!a || !b || !orfa) throw new Error("o seed precisa de três Tarefas ativas em lst_indicadores");
  a.parentTaskId = b.id;
  b.parentTaskId = a.id; // ciclo A→B→A
  orfa.parentTaskId = "tsk_que_nao_existe"; // pai ausente
  return s;
}

const idsDe = (itens: ReadonlyArray<{ readonly id: Id }> | undefined): Id[] => (itens ?? []).map((i) => i.id);

describe("cicloDeVidaIndexado", () => {
  const estado = estadoComInativos();
  const ciclo = cicloDeVidaIndexado(estado);

  it("concorda com effectiveLifecycleOfTask para toda Tarefa, ciclo e pai ausente incluídos", () => {
    for (const t of estado.tasks) expect(ciclo.daTarefa(t.id), t.id).toBe(effectiveLifecycleOfTask(estado, t.id));
  });

  it("concorda com effectiveLifecycleOfList e effectiveLifecycleOfContainer para toda Lista, Pasta e Espaço", () => {
    for (const l of estado.lists) {
      expect(ciclo.daLista(l.id), l.id).toBe(effectiveLifecycleOfList(estado, l.id));
      expect(ciclo.doConteiner("list", l.id), l.id).toBe(effectiveLifecycleOfContainer(estado, "list", l.id));
    }
    for (const f of estado.folders) expect(ciclo.doConteiner("folder", f.id), f.id).toBe(effectiveLifecycleOfContainer(estado, "folder", f.id));
    for (const s of estado.spaces) expect(ciclo.doConteiner("space", s.id), s.id).toBe(effectiveLifecycleOfContainer(estado, "space", s.id));
  });

  it("o que a regra diz de verdade: Lista ativa em Pasta arquivada e Subtarefa de Tarefa na lixeira não são ativas", () => {
    expect(estado.lists.find((l) => l.id === "lst_propostas")?.lifecycle).toBe("ativo");
    expect(ciclo.daLista("lst_propostas")).toBe("arquivado");
    const filha = estado.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId !== undefined && t.lifecycle === "ativo");
    expect(filha).toBeDefined();
    expect(ciclo.daTarefa(filha!.id)).toBe("naLixeira");
  });

  it("id que não existe vale naLixeira, como nas leituras de antes", () => {
    expect(ciclo.daTarefa("tsk_nada")).toBe("naLixeira");
    expect(ciclo.daLista("lst_nada")).toBe("naLixeira");
    expect(ciclo.doConteiner("folder", "fld_nada")).toBe("naLixeira");
    expect(ciclo.doConteiner("space", "spc_nada")).toBe("naLixeira");
  });

  it("não procura a Tarefa no array por Tarefa: as buscas em state.tasks não crescem de 500 para 1.000", () => {
    const contar = (n: number): number => {
      const s = buildSeed();
      const molde = s.tasks[0]!;
      for (let i = 0; i < n; i++) s.tasks.push({ ...structuredClone(molde), id: `tsk_f${i}`, parentTaskId: i > 0 ? `tsk_f${i - 1}` : undefined });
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
      const c = cicloDeVidaIndexado({ ...s, tasks });
      for (const t of s.tasks) c.daTarefa(t.id);
      return buscas;
    };
    expect(contar(1000)).toBe(contar(500));
  });
});

describe("semInativos e inativosDe", () => {
  const original = estadoComInativos();
  const antes = JSON.stringify(original);
  const { estado, fora } = semInativos(original);
  const ciclo = cicloDeVidaIndexado(original);

  it("não muta o estado de entrada", () => {
    expect(JSON.stringify(original)).toBe(antes);
  });

  it("nenhum Espaço, Pasta, Lista ou Tarefa do que fica tem ciclo efetivo diferente de ativo", () => {
    for (const s of estado.spaces) expect(ciclo.doConteiner("space", s.id), s.id).toBe("ativo");
    for (const f of estado.folders) expect(ciclo.doConteiner("folder", f.id), f.id).toBe("ativo");
    for (const l of estado.lists) expect(ciclo.daLista(l.id), l.id).toBe("ativo");
    for (const t of estado.tasks) expect(ciclo.daTarefa(t.id), t.id).toBe("ativo");
    // E sobrou carga: o corte não esvazia o Espaço.
    expect(estado.tasks.length).toBeGreaterThan(0);
    expect(estado.tasks.length).toBeLessThan(original.tasks.length);
  });

  it("a Atividade dos objetos que saíram sai junto, e só ela", () => {
    expect(fora.size).toBeGreaterThan(0);
    expect(estado.activity.some((a) => fora.has(a.objectId))).toBe(false);
    const dasQueSairam = original.activity.filter((a) => fora.has(a.objectId));
    expect(dasQueSairam.length).toBeGreaterThan(0);
    expect(estado.activity.length).toBe(original.activity.length - dasQueSairam.length);
  });

  it("as outras coleções saem com os mesmos registros", () => {
    for (const chave of Object.keys(original) as Array<keyof DataState>) {
      if (["spaces", "folders", "lists", "tasks", "activity"].includes(chave)) continue;
      expect(estado[chave], chave).toBe(original[chave]);
    }
  });

  it("`fora` é exatamente o conjunto de ids de Espaço, Pasta, Lista e Tarefa que saíram", () => {
    const esperado = new Set<Id>();
    for (const s of original.spaces) if (ciclo.doConteiner("space", s.id) !== "ativo") esperado.add(s.id);
    for (const f of original.folders) if (ciclo.doConteiner("folder", f.id) !== "ativo") esperado.add(f.id);
    for (const l of original.lists) if (ciclo.daLista(l.id) !== "ativo") esperado.add(l.id);
    for (const t of original.tasks) if (ciclo.daTarefa(t.id) !== "ativo") esperado.add(t.id);
    expect([...fora].sort()).toEqual([...esperado].sort());
  });

  it("semInativos ∪ inativosDe(\"tudo\") cobre todo Espaço, Pasta, Lista e Tarefa, sem repetir nenhum", () => {
    const inativos = inativosDe(original, "tudo");
    for (const colecao of ["spaces", "folders", "lists", "tasks"] as const) {
      const juntos = [...idsDe(estado[colecao]), ...idsDe(inativos[colecao])];
      expect(new Set(juntos).size, colecao).toBe(juntos.length);
      expect([...juntos].sort(), colecao).toEqual(idsDe(original[colecao]).sort());
    }
    expect(inativos.activity).toBeUndefined();
  });

  it("inativosDe(\"lista\", id) traz só as Tarefas não ativas daquela Lista e a Atividade delas", () => {
    const lista = "lst_prospeccao";
    const parte = inativosDe(original, "lista", lista);
    const esperadas = original.tasks.filter((t) => t.listId === lista && ciclo.daTarefa(t.id) !== "ativo").map((t) => t.id);
    expect(esperadas.length).toBeGreaterThan(0);
    expect(idsDe(parte.tasks)).toEqual(esperadas);
    expect(parte.spaces).toBeUndefined();
    expect(parte.folders).toBeUndefined();
    expect(parte.lists).toBeUndefined();
    const atividade = original.activity.filter((a) => esperadas.includes(a.objectId)).map((a) => a.id);
    expect(idsDe(parte.activity)).toEqual(atividade);
  });

  it("inativosDe(\"lista\") sem o id da Lista lança", () => {
    expect(() => inativosDe(original, "lista")).toThrow();
  });

  it("inativosDe(\"conteineres\") traz só Espaços, Pastas e Listas não ativos", () => {
    const parte = inativosDe(original, "conteineres");
    expect(parte.tasks).toBeUndefined();
    expect(parte.activity).toBeUndefined();
    expect(idsDe(parte.folders)).toContain("fld_propostas");
    expect(idsDe(parte.lists)).toEqual(expect.arrayContaining(["lst_propostas", "lst_piloto"]));
    for (const l of parte.lists ?? []) expect(ciclo.daLista(l.id)).not.toBe("ativo");
  });
});

describe("ordensDaFatia", () => {
  it("devolve só as ordens dos ids presentes na fatia", () => {
    const s = estadoComInativos();
    const inativos = inativosDe(s, "lista", "lst_prospeccao");
    const ordens: Ordens = {
      tasks: Object.fromEntries(s.tasks.map((t, i) => [t.id, i + 1])),
      lists: Object.fromEntries(s.lists.map((l, i) => [l.id, i + 1])),
      members: { mem_julia: 1 },
    };
    const saida = ordensDaFatia(ordens, inativos);
    expect(Object.keys(saida["tasks"] ?? {}).sort()).toEqual(idsDe(inativos.tasks).sort());
    expect(saida["lists"]).toBeUndefined();
    expect(saida["members"]).toBeUndefined();
    for (const [id, ordem] of Object.entries(saida["tasks"] ?? {})) expect(ordem).toBe(ordens["tasks"]![id]);
  });
});

/**
 * O seed com `total` Tarefas clonadas em Contas a pagar (ids `tsk_e<n>`) e o que a divisão tem de acertar: uma
 * dependência para Tarefa de outra Lista (e outra no sentido contrário), uma Subtarefa, uma concessão direta
 * numa Tarefa de Lista que a Júlia não alcança e uma Atividade "Status alterado" e outra de outra ação.
 */
function estadoGrande(total: number): DataState {
  const s = buildSeed();
  const moldes = s.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined);
  if (moldes.length === 0) throw new Error("o seed precisa de Tarefas de Contas a pagar para clonar");
  for (let i = 0; i < total; i++) {
    const { rootTaskId: _raiz, ...molde } = structuredClone(moldes[i % moldes.length]!);
    s.tasks.push({ ...molde, id: `tsk_e${i}` });
  }
  const tarefa = (n: number): Task => s.tasks.find((t) => t.id === `tsk_e${n}`)!;
  const outra = s.tasks.find((t) => t.listId !== CP.listId && t.lifecycle === "ativo" && t.parentTaskId === undefined);
  if (!outra) throw new Error("o seed precisa de uma Tarefa ativa fora de Contas a pagar");
  tarefa(0).dependencies.push({ id: "dep_e0", kind: "eBloqueadaPor", taskId: outra.id });
  outra.dependencies.push({ id: "dep_e1", kind: "bloqueia", taskId: tarefa(1).id });
  tarefa(5).parentTaskId = tarefa(4).id;
  s.grants.push({
    id: "gr_fatia_direta",
    workspaceId: s.workspace.id,
    subjectKind: "member",
    subjectId: "mem_julia",
    action: "ver",
    resourceType: "task",
    resourceId: tarefa(3).id,
    scope: "subarvore",
    origin: "compartilhamento",
    grantedBy: CP.financeiroId,
    grantedAt: "2026-01-01T00:00:00.000Z",
  });
  const base = { workspaceId: s.workspace.id, actor: { kind: "member" as const, id: CP.financeiroId }, objectType: "task", at: "2026-01-02T00:00:00.000Z", result: "ok" as const };
  s.activity.push(
    { ...base, id: "act_fatia_status", action: ACAO_DA_FATIA_DA_LISTA, objectId: tarefa(2).id, objectName: "x" },
    { ...base, id: "act_fatia_outra", action: "Título alterado", objectId: tarefa(2).id, objectName: "x" },
  );
  return s;
}

/** O que a barra lateral calculava antes de a regra descer ao domínio (`compartilhadas-comigo.tsx`). */
function compartilhadasDeAntes(state: DataState, memberId: Id): Task[] {
  const tarefas = state.tasks
    .filter((task) => effectiveLifecycleOfTask(state, task.id) === "ativo")
    .filter((task) => !memberReachesContainer(state, memberId, "list", task.listId))
    .filter((task) => memberSeesTask(state, memberId, task.id))
    .filter((task) => !isTerminalCategory(statusCategory(state, task)));
  return [...tarefas].sort((a, b) => String(a.dueDate?.value ?? "9999").localeCompare(String(b.dueDate?.value ?? "9999")));
}

/** `abertasEm` das páginas de Espaço, Pasta e Sprint, literalmente. */
const abertasEmLiteral = (state: DataState, listId: Id): number =>
  state.tasks.filter((t) => t.listId === listId && !t.parentTaskId && t.lifecycle === "ativo" && !isTerminalCategory(statusCategory(state, t))).length;

const unicos = (ids: readonly Id[]): Id[] => [...new Set(ids)].sort();

describe("estrutura + fatia da Lista = o Espaço ativo do Membro (D-18-01)", () => {
  const casos: Array<[string, DataState]> = [
    ["seed", estadoComInativos()],
    ["sintético (2.000 Tarefas, dependência e concessão direta)", estadoGrande(2000)],
  ];

  for (const [nome, estado] of casos) {
    describe(nome, () => {
      const membros = estado.members.map((m) => m.id);

      it("as Tarefas da estrutura e de todas as fatias de Lista somam exatamente as de `ativo`, para todo Membro", () => {
        for (const m of membros) {
          const ativo = semInativos(visibilidadePara(estado, m).estado).estado;
          const estrutura = estruturaDoEstado(ativo, m);
          const juntas: Id[] = estrutura.tasks.map((t) => t.id);
          for (const l of estrutura.lists) juntas.push(...(fatiaDaLista(ativo, l.id).tasks ?? []).map((t) => t.id));
          expect(unicos(juntas), m).toEqual(unicos(ativo.tasks.map((t) => t.id)));
        }
      });

      it("a estrutura traz as compartilhadas na ordem da barra lateral, nenhuma Atividade de Tarefa e as outras coleções intactas", () => {
        for (const m of membros) {
          const ativo = semInativos(visibilidadePara(estado, m).estado).estado;
          const estrutura = estruturaDoEstado(ativo, m);
          expect(estrutura.tasks.map((t) => t.id), m).toEqual(tarefasCompartilhadasCom(ativo, m).map((t) => t.id));
          expect(estrutura.tasks.map((t) => t.id), m).toEqual(compartilhadasDeAntes(ativo, m).map((t) => t.id));
          expect(estrutura.activity.some((a) => a.objectType === "task"), m).toBe(false);
          expect(estrutura.activity.length, m).toBe(ativo.activity.filter((a) => a.objectType !== "task").length);
          for (const chave of Object.keys(ativo) as Array<keyof DataState>) {
            if (chave === "tasks" || chave === "activity") continue;
            expect(estrutura[chave], `${m}/${chave}`).toBe(ativo[chave]);
          }
        }
      });

      it("isBlocked e subtaskProgress sobre estrutura + fatia dão o que dariam sobre `ativo`", () => {
        for (const m of membros.slice(0, 3)) {
          const ativo = semInativos(visibilidadePara(estado, m).estado).estado;
          const estrutura = estruturaDoEstado(ativo, m);
          for (const l of estrutura.lists) {
            const fatia = fatiaDaLista(ativo, l.id);
            const tarefas = new Map<Id, Task>();
            for (const t of [...estrutura.tasks, ...(fatia.tasks ?? [])]) tarefas.set(t.id, t);
            const juntas: DataState = { ...estrutura, tasks: [...tarefas.values()], activity: [...estrutura.activity, ...(fatia.activity ?? [])] };
            for (const t of ativo.tasks.filter((x) => x.listId === l.id)) {
              expect(isBlocked(juntas, t), `${m}/${t.id}`).toBe(isBlocked(ativo, t));
              expect(subtaskProgress(juntas, t.id), `${m}/${t.id}`).toEqual(subtaskProgress(ativo, t.id));
            }
          }
        }
      });
    });
  }

  it("a fatia da Lista traz todas as Tarefas dela, a Atividade \"Status alterado\" delas e as relacionadas de fora", () => {
    const estado = estadoGrande(50);
    const ativo = semInativos(visibilidadePara(estado, CP.financeiroId).estado).estado;
    const fatia = fatiaDaLista(ativo, CP.listId);
    const ids = new Set((fatia.tasks ?? []).map((t) => t.id));
    expect((fatia.tasks ?? []).filter((t) => t.listId === CP.listId).map((t) => t.id)).toEqual(ativo.tasks.filter((t) => t.listId === CP.listId).map((t) => t.id));
    // tsk_e0 é bloqueada por Tarefa de outra Lista: ela viaja junto, uma vez só.
    const dependencia = ativo.tasks.find((t) => t.id === "tsk_e0")!.dependencies[0]!.taskId;
    expect(ids.has(dependencia)).toBe(true);
    expect((fatia.tasks ?? []).length).toBe(ids.size);
    expect((fatia.activity ?? []).every((a) => a.action === ACAO_DA_FATIA_DA_LISTA && a.objectType === "task")).toBe(true);
    expect((fatia.activity ?? []).map((a) => a.id)).toContain("act_fatia_status");
    expect((fatia.activity ?? []).map((a) => a.id)).not.toContain("act_fatia_outra");
  });

  it("contagensPorLista: abertas é a conta literal de abertasEm; total e todas pelo ciclo próprio", () => {
    const estado = estadoGrande(300);
    const contagens = contagensPorLista(estado);
    expect(Object.keys(contagens).length).toBeGreaterThanOrEqual(estado.lists.length);
    for (const l of estado.lists) {
      const da = contagens[l.id];
      expect(da, l.id).toBeDefined();
      expect(da!.abertas, l.id).toBe(abertasEmLiteral(estado, l.id));
      expect(da!.total, l.id).toBe(estado.tasks.filter((t) => t.listId === l.id && !t.parentTaskId && t.lifecycle === "ativo").length);
      expect(da!.todas, l.id).toBe(estado.tasks.filter((t) => t.listId === l.id).length);
    }
  });

  it("não procura a Tarefa no array por Tarefa: as buscas em state.tasks de fatiaDaLista e contagensPorLista não crescem de 500 para 1.000", () => {
    const contar = (n: number): number => {
      const s = estadoGrande(n);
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
      fatiaDaLista(comProxy, CP.listId);
      contagensPorLista(comProxy);
      return buscas;
    };
    expect(contar(1000)).toBe(contar(500));
  });
});

describe("fatiaDaTarefa e fatiaPorIds (D-18-08)", () => {
  /** `estadoGrande` com uma Tarefa-avó (e4), a mãe (e5, já filha de e4), a filha (e6), e Atividade de ações diversas. */
  function estadoComHierarquia(): DataState {
    const s = estadoGrande(60);
    const t = (n: number): Task => s.tasks.find((x) => x.id === `tsk_e${n}`)!;
    t(6).parentTaskId = t(5).id;
    t(6).rootTaskId = t(4).id;
    t(5).rootTaskId = t(4).id;
    const base = { workspaceId: s.workspace.id, actor: { kind: "member" as const, id: CP.financeiroId }, objectType: "task", at: "2026-01-03T00:00:00.000Z", result: "ok" as const };
    for (const n of [4, 5, 6, 7]) {
      s.activity.push({ ...base, id: `act_h${n}_a`, action: "Título alterado", objectId: t(n).id, objectName: "x" });
      s.activity.push({ ...base, id: `act_h${n}_b`, action: ACAO_DA_FATIA_DA_LISTA, objectId: t(n).id, objectName: "x" });
    }
    return s;
  }

  const idsDeTarefas = (f: { readonly tasks?: readonly Task[] } | undefined): Id[] => (f?.tasks ?? []).map((x) => x.id).sort();

  it("traz a Tarefa, as descendentes em qualquer nível, os ancestrais, a Atividade completa delas e as relacionadas", () => {
    const s = estadoComHierarquia();
    const meio = fatiaDaTarefa(s, "tsk_e5");
    expect(meio).toBeDefined();
    expect(idsDeTarefas(meio)).toEqual(["tsk_e4", "tsk_e5", "tsk_e6"]);
    // A Atividade é a COMPLETA (qualquer ação) das Tarefas da subárvore, não a do ancestral nem a de uma irmã.
    expect((meio?.activity ?? []).map((a) => a.id).sort()).toEqual(["act_h5_a", "act_h5_b", "act_h6_a", "act_h6_b"]);
    // Uma dependência para Tarefa de outra Lista viaja junto, uma vez só.
    const bloqueada = fatiaDaTarefa(s, "tsk_e0");
    const alvo = s.tasks.find((x) => x.id === "tsk_e0")!.dependencies[0]!.taskId;
    expect(idsDeTarefas(bloqueada)).toEqual(["tsk_e0", alvo].sort());
    // A ordem é a do estado.
    const ordemDoEstado = s.tasks.map((x) => x.id).filter((id) => ["tsk_e4", "tsk_e5", "tsk_e6"].includes(id));
    expect((meio?.tasks ?? []).map((x) => x.id)).toEqual(ordemDoEstado);
  });

  it("Tarefa que não está em `visivel` devolve undefined (a rota dá 404 uniforme)", () => {
    const s = estadoComHierarquia();
    const visivel = visibilidadePara(s, "mem_julia").estado;
    expect(visivel.tasks.some((x) => x.id === "tsk_e7")).toBe(false);
    expect(fatiaDaTarefa(visivel, "tsk_e7")).toBeUndefined();
    expect(fatiaDaTarefa(visivel, "tsk_nada")).toBeUndefined();
    expect(fatiaDaTarefa(visivel, "tsk_e3")).toBeDefined();
  });

  it("fatiaPorIds traz só as pedidas que existem, sem repetir, com as relacionadas e sem Atividade", () => {
    const s = estadoComHierarquia();
    const fatia = fatiaPorIds(s, ["tsk_e6", "tsk_e6", "tsk_nada", "tsk_e0"]);
    const alvo = s.tasks.find((x) => x.id === "tsk_e0")!.dependencies[0]!.taskId;
    // e6 puxa a mãe (e5) e a raiz (e4); e0 puxa a dependência.
    expect(idsDeTarefas(fatia)).toEqual(["tsk_e0", "tsk_e4", "tsk_e5", "tsk_e6", alvo].sort());
    expect(fatia.activity).toBeUndefined();
    expect(idsDeTarefas(fatiaPorIds(s, []))).toEqual([]);
    expect(idsDeTarefas(fatiaPorIds(s, ["tsk_nada"]))).toEqual([]);
  });
});
