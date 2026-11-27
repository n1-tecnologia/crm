/**
 * Fase 18, D-18-09 — o corte por ciclo de vida EFETIVO que tira arquivados e lixeira da carga normal.
 * A regra é a de `effectiveLifecycleOf*` (o mais restritivo entre o próprio e os ancestrais); aqui ela
 * ganha a variante em O(N) e a definição única de "o que é carga normal" e "o que é inativo".
 */

import { describe, expect, it } from "vitest";
import { effectiveLifecycleOfContainer, effectiveLifecycleOfList, effectiveLifecycleOfTask } from "./derive";
import type { Ordens } from "./diferenca";
import { cicloDeVidaIndexado, inativosDe, ordensDaFatia, semInativos } from "./fatias-do-estado";
import { buildSeed } from "./seed";
import type { DataState } from "./state";
import type { Id, Lifecycle } from "./types";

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
