/**
 * Fase 18, D-18-05, D-18-06 e D-18-10 — as consultas de Tarefa que o servidor responde (busca, usos de
 * configuração, Atividade de Tarefa) como funções puras, com paridade contra o que as telas calculavam.
 */

import { describe, expect, it } from "vitest";
import { effectiveLifecycleOfTask, isTerminalCategory, statusCategory } from "./derive";
import {
  atividadeDeTarefas,
  buscarTarefas,
  LIMITES_DA_BUSCA,
  usosDaConfiguracao,
  validarFiltroDaBusca,
  validarFiltroDeAtividadeDeTarefas,
  type FiltroDaBusca,
} from "./consultas-de-tarefas";
import { buildSeed } from "./seed";
import type { DataState } from "./state";
import type { ActivityRecord, Id, Task } from "./types";

const filtro = (extra: Partial<FiltroDaBusca> = {}): FiltroDaBusca => ({ incluirArquivadas: false, limite: 50, ...extra });

/** O predicado de `buscar/page.tsx`, com o ciclo de vida EFETIVO no lugar do próprio. */
function buscaDeAntes(state: DataState, termo: string, ciclos: ReadonlyArray<string>): Task[] {
  const term = termo.trim().toLowerCase();
  return state.tasks.filter(
    (t) =>
      ciclos.includes(effectiveLifecycleOfTask(state, t.id)) &&
      [t.title, t.readableId, t.description].some((campo) => campo !== undefined && campo.toLowerCase().includes(term)),
  );
}

const ids = (tarefas: readonly { readonly id: Id }[]): Id[] => tarefas.map((t) => t.id);

describe("buscarTarefas (D-18-05)", () => {
  const estado = buildSeed();

  it("acha o mesmo que o predicado da página, na mesma ordem do estado, só entre as ativas", () => {
    const termos = ["playbook", "OPS-100", "kickoff", "co", "PROPOSTA", "ão"];
    for (const termo of termos) {
      const esperado = buscaDeAntes(estado, termo, ["ativo"]);
      const r = buscarTarefas(estado, filtro({ q: termo }));
      expect(ids(r.itens), termo).toEqual(ids(esperado));
      expect(r.total, termo).toBe(esperado.length);
    }
    expect(buscarTarefas(estado, filtro({ q: "playbook" })).total).toBeGreaterThan(0);
  });

  it("incluirArquivadas acrescenta só as arquivadas; a que está na lixeira nunca aparece", () => {
    const arquivada = estado.tasks.find((t) => t.id === "tsk_seed_10")!;
    const naLixeira = estado.tasks.find((t) => t.id === "tsk_seed_11")!;
    expect(effectiveLifecycleOfTask(estado, arquivada.id)).toBe("arquivado");
    expect(effectiveLifecycleOfTask(estado, naLixeira.id)).toBe("naLixeira");
    expect(ids(buscarTarefas(estado, filtro({ q: arquivada.title })).itens)).not.toContain(arquivada.id);
    expect(ids(buscarTarefas(estado, filtro({ q: arquivada.title, incluirArquivadas: true })).itens)).toContain(arquivada.id);
    expect(ids(buscarTarefas(estado, filtro({ q: naLixeira.title })).itens)).not.toContain(naLixeira.id);
    expect(ids(buscarTarefas(estado, filtro({ q: naLixeira.title, incluirArquivadas: true })).itens)).not.toContain(naLixeira.id);
    expect(ids(buscarTarefas(estado, filtro({ q: naLixeira.readableId!, incluirArquivadas: true })).itens)).not.toContain(naLixeira.id);
  });

  it("total conta todas as que casam e itens respeita o limite", () => {
    const esperado = buscaDeAntes(estado, "co", ["ativo"]);
    expect(esperado.length).toBeGreaterThan(3);
    const r = buscarTarefas(estado, filtro({ q: "co", limite: 3 }));
    expect(r.total).toBe(esperado.length);
    expect(ids(r.itens)).toEqual(ids(esperado.slice(0, 3)));
  });

  it("o termo é texto literal: %, _, .* e acento não viram padrão", () => {
    const s = buildSeed();
    const molde = s.tasks.find((t) => t.lifecycle === "ativo" && effectiveLifecycleOfTask(s, t.id) === "ativo")!;
    const plantada: Task = { ...structuredClone(molde), id: "tsk_busca_literal", title: "Reajuste de 100% _ação.* única", readableId: "BUSCA-1", description: "" };
    s.tasks.push(plantada);
    const acha = (q: string): Id[] => ids(buscarTarefas(s, filtro({ q })).itens);
    expect(acha("100%")).toEqual([plantada.id]);
    expect(acha("_ação")).toEqual([plantada.id]);
    expect(acha(".*")).toEqual([plantada.id]);
    expect(acha("%%")).toEqual([]);
    expect(acha("a_o")).toEqual([]);
    expect(acha("AÇÃO")).toEqual([plantada.id]);
    expect(acha("busca-1")).toEqual([plantada.id]);
  });

  it("responsavelId, tipoId e abertas filtram", () => {
    const todas = buscarTarefas(estado, filtro({ limite: 50 }));
    expect(todas.total).toBe(buscaDeAntes(estado, "", ["ativo"]).length);
    const dona = estado.tasks.find((t) => t.lifecycle === "ativo" && t.assignees.length > 0)!;
    const doResponsavel = buscarTarefas(estado, filtro({ responsavelId: dona.assignees[0]!.id }));
    expect(doResponsavel.total).toBeGreaterThan(0);
    for (const t of doResponsavel.itens) expect(t.assignees.some((a) => a.id === dona.assignees[0]!.id)).toBe(true);
    const doTipo = buscarTarefas(estado, filtro({ tipoId: dona.taskTypeId }));
    for (const t of doTipo.itens) expect(t.taskTypeId).toBe(dona.taskTypeId);
    const abertas = buscarTarefas(estado, filtro({ abertas: true }));
    expect(abertas.total).toBeLessThan(todas.total);
    for (const t of abertas.itens) expect(isTerminalCategory(statusCategory(estado, t))).toBe(false);
  });

  it("validarFiltroDaBusca recusa termo curto ou longo e limite fora de 1 a 50", () => {
    expect(validarFiltroDaBusca(filtro({ q: "a" })).ok).toBe(false);
    expect(validarFiltroDaBusca(filtro({ q: " a " })).ok).toBe(false);
    expect(validarFiltroDaBusca(filtro({ q: "x".repeat(101) })).ok).toBe(false);
    expect(validarFiltroDaBusca(filtro({ q: "x".repeat(100) })).ok).toBe(true);
    expect(validarFiltroDaBusca(filtro({ q: "ab" })).ok).toBe(true);
    expect(validarFiltroDaBusca(filtro()).ok).toBe(true);
    expect(validarFiltroDaBusca(filtro({ limite: 0 })).ok).toBe(false);
    expect(validarFiltroDaBusca(filtro({ limite: 51 })).ok).toBe(false);
    expect(validarFiltroDaBusca(filtro({ limite: 1.5 })).ok).toBe(false);
    const r = validarFiltroDaBusca(filtro({ q: "a" }));
    expect(!r.ok && r.error).toContain(String(LIMITES_DA_BUSCA.termoMinimo));
  });
});

describe("usosDaConfiguracao (D-18-10)", () => {
  const estado = buildSeed();
  // Casos que as contas literais têm de acertar: Campo arquivado, dois valores da mesma Definição, Agente atribuído.
  const [a, b, c] = estado.tasks.filter((t) => t.fieldValues.length === 0);
  a!.fieldValues.push({ definitionId: "fld_uso_x", value: 1, state: "arquivado" });
  b!.fieldValues.push({ definitionId: "fld_uso_x", value: 2, state: "ativo" }, { definitionId: "fld_uso_x", value: 3, state: "arquivado" });
  c!.assignees.push({ kind: "agent", id: "agt_1" }, { kind: "agent", id: "agt_1" });
  const usos = usosDaConfiguracao(estado);

  it("tags, Tipos e Agentes iguais às contas das telas", () => {
    for (const tag of estado.tags) {
      expect(usos.tags[tag.id] ?? 0, tag.id).toBe(estado.tasks.filter((t) => t.tagIds.includes(tag.id)).length);
    }
    for (const tipo of estado.taskTypes) {
      expect(usos.tipos[tipo.id] ?? 0, tipo.id).toBe(estado.tasks.filter((t) => t.taskTypeId === tipo.id).length);
    }
    for (const agente of estado.agents) {
      expect(usos.agentes[agente.id] ?? 0, agente.id).toBe(estado.tasks.filter((t) => t.assignees.some((x) => x.kind === "agent" && x.id === agente.id)).length);
    }
    expect(usos.agentes["agt_1"]).toBeGreaterThan(0);
  });

  it("campos: filled e archived pelo primeiro valor da Definição em cada Tarefa; valores em Tarefas de qualquer ciclo", () => {
    const definicoes = new Set<Id>(["fld_uso_x", ...estado.fieldDefinitions.map((d) => d.id)]);
    for (const id of definicoes) {
      let filled = 0;
      let archived = 0;
      for (const t of estado.tasks) {
        const v = t.fieldValues.find((x) => x.definitionId === id);
        if (!v) continue;
        if (v.state === "arquivado") archived += 1;
        else filled += 1;
      }
      expect(usos.campos[id] ?? { filled: 0, archived: 0 }, id).toEqual({ filled, archived });
    }
    expect(usos.campos["fld_uso_x"]).toEqual({ filled: 1, archived: 1 });
  });

  it("statusPorLista: Tarefas por Lista e Status, em qualquer ciclo", () => {
    const esperado: Record<Id, Record<Id, number>> = {};
    for (const t of estado.tasks) {
      const lista = (esperado[t.listId] ??= {});
      lista[t.statusId] = (lista[t.statusId] ?? 0) + 1;
    }
    expect(usos.statusPorLista).toEqual(esperado);
  });
});

describe("atividadeDeTarefas (D-18-05)", () => {
  const estado = buildSeed();
  const base = { workspaceId: estado.workspace.id, actor: { kind: "member" as const, id: "mem_julia" }, objectType: "task", result: "ok" as const, objectName: "x" };
  // Quatro no mesmo instante, para o cursor composto não pular linha na fronteira, e uma de outro tipo de objeto.
  const mesmoInstante = "2030-01-01T00:00:00.000Z";
  const plantadas: ActivityRecord[] = [
    { ...base, id: "act_zz1", action: "A", objectId: "tsk_p1", at: mesmoInstante },
    { ...base, id: "act_zz2", action: "B", objectId: "tsk_p1", at: mesmoInstante },
    { ...base, id: "act_zz3", action: "C", objectId: "tsk_p2", at: mesmoInstante, actor: { kind: "member", id: "mem_marcos" } },
    { ...base, id: "act_zz4", action: "D", objectId: "tsk_p2", at: mesmoInstante },
    { ...base, id: "act_zz5", action: "E", objectId: "ctt_1", at: mesmoInstante, objectType: "contact" },
  ];
  estado.activity.push(...plantadas);

  it("só objectType task, na ordem (at desc, id desc)", () => {
    const todas = atividadeDeTarefas(estado, { limite: 200 });
    expect(todas.every((a) => a.objectType === "task")).toBe(true);
    expect(todas.map((a) => a.id)).not.toContain("act_zz5");
    for (let i = 1; i < todas.length; i++) {
      const [x, y] = [todas[i - 1]!, todas[i]!];
      expect(x.at > y.at || (x.at === y.at && x.id > y.id), `${x.id} antes de ${y.id}`).toBe(true);
    }
    expect(todas.slice(0, 4).map((a) => a.id)).toEqual(["act_zz4", "act_zz3", "act_zz2", "act_zz1"]);
    expect(atividadeDeTarefas(estado, { limite: 2 }).map((a) => a.id)).toEqual(["act_zz4", "act_zz3"]);
  });

  it("o cursor composto percorre tudo sem repetir nem pular linha do mesmo instante", () => {
    const tudo = atividadeDeTarefas(estado, { limite: 200 });
    const lidas: ActivityRecord[] = [];
    let cursor: { ate: string; ateId: string } | undefined;
    for (let paginas = 0; paginas < 1000; paginas++) {
      const pagina = atividadeDeTarefas(estado, { limite: 3, ...(cursor ?? {}) });
      if (pagina.length === 0) break;
      lidas.push(...pagina);
      const ultima = pagina.at(-1)!;
      cursor = { ate: ultima.at, ateId: ultima.id };
    }
    expect(lidas.map((a) => a.id)).toEqual(tudo.length < 200 ? tudo.map((a) => a.id) : lidas.map((a) => a.id));
    expect(new Set(lidas.map((a) => a.id)).size).toBe(lidas.length);
    expect(lidas.length).toBe(estado.activity.filter((a) => a.objectType === "task").length);
    // Sem ateId, `ate` é exclusivo: nenhuma do mesmo instante.
    expect(atividadeDeTarefas(estado, { limite: 200, ate: mesmoInstante }).every((a) => a.at < mesmoInstante)).toBe(true);
  });

  it("ator e objetoId filtram", () => {
    expect(atividadeDeTarefas(estado, { limite: 200, ator: "mem_marcos" }).every((a) => a.actor.id === "mem_marcos")).toBe(true);
    expect(atividadeDeTarefas(estado, { limite: 200, objetoId: "tsk_p2" }).map((a) => a.id)).toEqual(["act_zz4", "act_zz3"]);
    expect(atividadeDeTarefas(estado, { limite: 200, objetoId: "tsk_p1", ator: "mem_marcos" })).toEqual([]);
  });

  it("validarFiltroDeAtividadeDeTarefas: limite de 1 a 200, ate válido e ateId só com ate", () => {
    expect(validarFiltroDeAtividadeDeTarefas({ limite: 0 }).ok).toBe(false);
    expect(validarFiltroDeAtividadeDeTarefas({ limite: 201 }).ok).toBe(false);
    expect(validarFiltroDeAtividadeDeTarefas({ limite: 200 }).ok).toBe(true);
    expect(validarFiltroDeAtividadeDeTarefas({ limite: 10, ate: "ontem" }).ok).toBe(false);
    expect(validarFiltroDeAtividadeDeTarefas({ limite: 10, ateId: "act_1" }).ok).toBe(false);
    expect(validarFiltroDeAtividadeDeTarefas({ limite: 10, ate: mesmoInstante, ateId: "act_1" }).ok).toBe(true);
  });
});
