/**
 * `dados/fatias.ts` (Fase 18, D-18-01/D-18-03): as funções puras do estado parcial, sobre o seed.
 *
 * O invariante do modo: a estrutura mais as fatias de TODAS as Listas é exatamente o que o modo inteiro tem
 * (mesmas Tarefas, na mesma ordem). As outras provas são do filtro da diferença (H3), da mescla que purga e da
 * regra do teto.
 */

import { describe, expect, it } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista, ordensDaFatia, semInativos } from "@n1/dominio/fatias-do-estado";
import type { Diferenca, Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import type { ActivityRecord, Id, Task } from "@n1/dominio/types";
import {
  LISTAS_GUARDADAS_ALEM_DA_ABERTA,
  TETO_DE_AVULSAS,
  TETO_DE_TAREFAS_GUARDADAS,
  aplicarTeto,
  aplicarTetoDeAvulsas,
  avulsasAposDiferenca,
  comLista,
  comRevisaoNasProntas,
  contagemPorLista,
  diferencaDasFatias,
  enxertarFatias,
  fatiasIniciais,
  mesclarAvulsas,
  mesclarFatiaDaLista,
  obsoletasExceto,
  removerTarefas,
  semCorposDeDoc,
  semLista,
  type FatiaDaLista,
  type FatiasCarregadas,
} from "./fatias";

const MEMBRO = "mem_maryane";
const ATIVACAO = "lst_ativacao";
const PROPOSTAS = "lst_propostas";
const PROSPECCAO = "lst_prospeccao";

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

function cenario() {
  const servidor = buildSeed();
  const ativo = semInativos(visibilidadePara(servidor, MEMBRO).estado).estado;
  const ordens = ordensDeTodasAsColecoes(servidor);
  const estrutura = structuredClone(estruturaDoEstado(ativo, MEMBRO));
  const ordensDaEstrutura: Ordens = {};
  for (const [colecao, valor] of Object.entries(estrutura)) {
    if (!Array.isArray(valor)) continue;
    ordensDaEstrutura[colecao] = Object.fromEntries(valor.flatMap((r: { id?: string }) => (r.id !== undefined && ordens[colecao]?.[r.id] !== undefined ? [[r.id, ordens[colecao]![r.id]!]] : [])));
  }
  const fatiaDe = (listId: Id) => {
    const colecoes = structuredClone(fatiaDaLista(ativo, listId));
    return { colecoes, ordens: ordensDaFatia(ordens, colecoes) };
  };
  return { servidor, ativo, ordens, estrutura, ordensDaEstrutura, fatiaDe };
}

function pronta(revisao = 7, ultimoUso = 1): FatiaDaLista {
  return { revisao, ultimoUso, situacao: "pronta" };
}

function fatiasCom(listas: Record<Id, FatiaDaLista>, resto: Partial<FatiasCarregadas> = {}): FatiasCarregadas {
  return { ...fatiasIniciais("fatiado"), listas: new Map(Object.entries(listas)), ...resto };
}

function tarefa(estado: DataState, id: Id): Task {
  const t = estado.tasks.find((x) => x.id === id);
  if (!t) throw new Error(`sem ${id}`);
  return t;
}

function atividadeDe(objectId: Id, id = `act_${objectId}`): ActivityRecord {
  return { id, workspaceId: "ws", actor: { kind: "member", id: MEMBRO }, action: "Comentou", objectType: "task", objectId, objectName: "x", at: "2026-01-01T00:00:00Z", result: "ok" } as unknown as ActivityRecord;
}

describe("as constantes do teto (D-18-03)", () => {
  it("duas Listas além da aberta, 4.000 Tarefas fora dela e 500 avulsas", () => {
    expect(LISTAS_GUARDADAS_ALEM_DA_ABERTA).toBe(2);
    expect(TETO_DE_TAREFAS_GUARDADAS).toBe(4_000);
    expect(TETO_DE_AVULSAS).toBe(500);
  });
});

describe("o invariante do modo: estrutura + fatias de todas as Listas == o modo inteiro", () => {
  it("mesclar a fatia de cada Lista da estrutura reconstrói as Tarefas ativas visíveis, na ordem do servidor", () => {
    const { ativo, estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    for (const lista of confirmado.lists) mesclarFatiaDaLista(confirmado, ordens, lista.id, fatiaDe(lista.id));

    expect(confirmado.tasks.map((t) => t.id)).toEqual(ativo.tasks.map((t) => t.id));
    expect(confirmado.tasks).toEqual(ativo.tasks);
    // A Atividade de Tarefa que viaja com a fatia é a do que a fatia traz: nenhuma de objeto que o estado não tem.
    const ids = new Set(confirmado.tasks.map((t) => t.id));
    expect(confirmado.activity.filter((a) => a.objectType === "task").every((a) => ids.has(a.objectId))).toBe(true);
  });
});

describe("diferencaDasFatias (H3)", () => {
  const tarefaDe = (listId: Id, id = "tsk_x"): Task => ({ ...tarefa(buildSeed(), "tsk_seed_3"), id, listId });
  const gravar = (colecao: string, id: string, dados: unknown) => ({ colecao, id, dados, ordem: 0 });

  it("no modo inteiro devolve a diferença como veio", () => {
    const { ativo } = cenario();
    const diferenca: Diferenca = { gravados: [gravar("tasks", "tsk_x", tarefaDe("lst_qualquer"))], removidos: [] };
    expect(diferencaDasFatias(diferenca, fatiasIniciais("inteiro"), ativo)).toBe(diferenca);
  });

  it("só entra Tarefa de Lista carregada ou avulsa; a de Lista não carregada é descartada", () => {
    const { ativo } = cenario();
    const fatias = fatiasCom({ [ATIVACAO]: pronta() }, { avulsas: new Set(["tsk_avulsa"]) });
    const diferenca: Diferenca = {
      gravados: [
        gravar("tasks", "tsk_da_lista", tarefaDe(ATIVACAO, "tsk_da_lista")),
        gravar("tasks", "tsk_avulsa", tarefaDe(PROSPECCAO, "tsk_avulsa")),
        gravar("tasks", "tsk_de_fora", tarefaDe(PROSPECCAO, "tsk_de_fora")),
      ],
      removidos: [{ colecao: "tasks", id: "tsk_apagada" }],
    };
    const r = diferencaDasFatias(diferenca, fatias, ativo);
    expect(r.gravados.map((g) => g.id)).toEqual(["tsk_da_lista", "tsk_avulsa"]);
    expect(r.removidos).toEqual([{ colecao: "tasks", id: "tsk_apagada" }]);
  });

  it("uma Lista `carregando` (sem dados) não conta como carregada", () => {
    const { ativo } = cenario();
    const fatias = fatiasCom({ [ATIVACAO]: { revisao: 0, ultimoUso: 1, situacao: "carregando" } });
    const r = diferencaDasFatias({ gravados: [gravar("tasks", "tsk_x", tarefaDe(ATIVACAO))], removidos: [] }, fatias, ativo);
    expect(r.gravados).toEqual([]);
  });

  it("a Tarefa que o estado tem, gravada com Lista não carregada, vira remoção (com a Atividade dela)", () => {
    const base = cenario();
    const confirmado = structuredClone(base.estrutura);
    const ordens = structuredClone(base.ordensDaEstrutura);
    mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, base.fatiaDe(ATIVACAO));
    const movida = tarefa(confirmado, "tsk_seed_4");
    confirmado.activity.push(atividadeDe(movida.id));
    const fatias = fatiasCom({ [ATIVACAO]: pronta() });

    const r = diferencaDasFatias({ gravados: [gravar("tasks", movida.id, { ...movida, listId: PROSPECCAO })], removidos: [] }, fatias, confirmado);

    expect(r.gravados).toEqual([]);
    expect(r.removidos).toContainEqual({ colecao: "tasks", id: movida.id });
    expect(r.removidos).toContainEqual({ colecao: "activity", id: `act_${movida.id}` });
  });

  it("Atividade de Tarefa só entra se a Tarefa está no estado; a de objeto que não é Tarefa entra sempre", () => {
    const base = cenario();
    const confirmado = structuredClone(base.estrutura);
    mesclarFatiaDaLista(confirmado, structuredClone(base.ordensDaEstrutura), ATIVACAO, base.fatiaDe(ATIVACAO));
    const fatias = fatiasCom({ [ATIVACAO]: pronta() });
    const daNova = tarefaDe(ATIVACAO, "tsk_recem_criada");
    const r = diferencaDasFatias(
      {
        gravados: [
          gravar("tasks", daNova.id, daNova),
          gravar("activity", "act_1", atividadeDe(daNova.id, "act_1")),
          gravar("activity", "act_2", atividadeDe("tsk_seed_3", "act_2")),
          gravar("activity", "act_3", atividadeDe("tsk_de_outra_lista", "act_3")),
          gravar("activity", "act_4", { ...atividadeDe("lst_x", "act_4"), objectType: "list" }),
          gravar("lists", "lst_nova", { id: "lst_nova" }),
        ],
        removidos: [],
      },
      fatias,
      confirmado,
    );
    expect(new Set(r.gravados.map((g) => g.id))).toEqual(new Set(["tsk_recem_criada", "act_1", "act_2", "act_4", "lst_nova"]));
  });

  it("não muta a diferença nem o estado", () => {
    const { ativo } = cenario();
    const antes = structuredClone(ativo);
    const diferenca: Diferenca = { gravados: [gravar("tasks", "tsk_x", tarefaDe(PROSPECCAO))], removidos: [] };
    const copia = structuredClone(diferenca);
    diferencaDasFatias(diferenca, fatiasCom({}), ativo);
    expect(diferenca).toEqual(copia);
    expect(ativo).toEqual(antes);
  });
});

describe("avulsasAposDiferenca", () => {
  it("tira a avulsa removida e a que passou a morar numa Lista carregada; o resto fica", () => {
    const fatias = fatiasCom({ [ATIVACAO]: pronta() }, { avulsas: new Set(["a", "b", "c"]) });
    const tarefaB = { id: "b", listId: ATIVACAO } as Task;
    const proximas = avulsasAposDiferenca(fatias, { gravados: [{ colecao: "tasks", id: "b", dados: tarefaB, ordem: 0 }], removidos: [{ colecao: "tasks", id: "a" }] });
    expect([...proximas]).toEqual(["c"]);
  });

  it("devolve o mesmo conjunto quando nada muda", () => {
    const fatias = fatiasCom({}, { avulsas: new Set(["a"]) });
    expect(avulsasAposDiferenca(fatias, { gravados: [], removidos: [] })).toBe(fatias.avulsas);
  });
});

describe("mesclarFatiaDaLista", () => {
  it("purga as Tarefas da Lista e a Atividade delas e insere a fatia nova, na posição da ordem", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, fatiaDe(ATIVACAO));
    confirmado.activity.push(atividadeDe("tsk_seed_3", "act_comentario"));
    ordens.activity = { ...ordens.activity, act_comentario: 999_999 };
    const fantasma = { ...tarefa(confirmado, "tsk_seed_3"), id: "tsk_fantasma" };
    confirmado.tasks.push(fantasma);
    ordens.tasks = { ...ordens.tasks, tsk_fantasma: 999_999 };

    const nova = fatiaDe(ATIVACAO);
    const { daLista, deOutraLista } = mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, nova);

    expect(confirmado.tasks.some((t) => t.id === "tsk_fantasma")).toBe(false);
    expect(ordens.tasks?.tsk_fantasma).toBeUndefined();
    expect(confirmado.activity.some((a) => a.id === "act_comentario")).toBe(false);
    expect(daLista).toEqual((nova.colecoes.tasks ?? []).filter((t) => t.listId === ATIVACAO).map((t) => t.id));
    expect(deOutraLista).toEqual((nova.colecoes.tasks ?? []).filter((t) => t.listId !== ATIVACAO).map((t) => t.id));
    expect(confirmado.tasks.filter((t) => t.listId === ATIVACAO)).toHaveLength(daLista.length);
  });

  it("não toca nas Tarefas de outras Listas, e a ordem relativa do que ficou se mantém", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    mesclarFatiaDaLista(confirmado, ordens, PROPOSTAS, fatiaDe(PROPOSTAS));
    const antes = confirmado.tasks.filter((t) => t.listId === PROPOSTAS).map((t) => t.id);
    mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, fatiaDe(ATIVACAO));
    expect(confirmado.tasks.filter((t) => t.listId === PROPOSTAS).map((t) => t.id)).toEqual(antes);
  });

  it("uma relacionada que já está no estado é trocada pela da fatia (sem duplicar)", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    const fatia = fatiaDe(ATIVACAO);
    const velha = { ...(fatia.colecoes.tasks?.[0] as Task), title: "antiga" };
    confirmado.tasks.push(velha);
    ordens.tasks = { ...ordens.tasks, [velha.id]: fatia.ordens.tasks?.[velha.id] ?? 0 };
    mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, fatia);
    expect(confirmado.tasks.filter((t) => t.id === velha.id)).toHaveLength(1);
    expect(tarefa(confirmado, velha.id).title).not.toBe("antiga");
  });
});

describe("mesclarAvulsas e removerTarefas", () => {
  it("insere sem purgar nada e devolve só as que não são de Lista carregada", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, fatiaDe(ATIVACAO));
    const antes = confirmado.tasks.length;
    const propostas = fatiaDe(PROPOSTAS);

    const avulsas = mesclarAvulsas(confirmado, ordens, propostas, new Set([ATIVACAO]));

    expect(avulsas).toEqual((propostas.colecoes.tasks ?? []).map((t) => t.id));
    expect(confirmado.tasks).toHaveLength(antes + avulsas.length);
  });

  it("a Atividade que a fatia traz troca a Atividade que o estado tinha daquelas Tarefas", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    const fatia = fatiaDe(ATIVACAO);
    mesclarAvulsas(confirmado, ordens, fatia, new Set());
    confirmado.activity.push(atividadeDe("tsk_seed_3", "act_velha"));
    mesclarAvulsas(confirmado, ordens, { colecoes: { tasks: [tarefa(confirmado, "tsk_seed_3")], activity: [atividadeDe("tsk_seed_3", "act_nova")] }, ordens: {} }, new Set());
    expect(confirmado.activity.some((a) => a.id === "act_velha")).toBe(false);
    expect(confirmado.activity.some((a) => a.id === "act_nova")).toBe(true);
  });

  it("removerTarefas tira a Tarefa, a Atividade dela e a ordem", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const confirmado = structuredClone(estrutura);
    const ordens = structuredClone(ordensDaEstrutura);
    mesclarFatiaDaLista(confirmado, ordens, ATIVACAO, fatiaDe(ATIVACAO));
    confirmado.activity.push(atividadeDe("tsk_seed_3", "act_a"));
    removerTarefas(confirmado, ordens, new Set(["tsk_seed_3"]));
    expect(confirmado.tasks.some((t) => t.id === "tsk_seed_3")).toBe(false);
    expect(confirmado.activity.some((a) => a.id === "act_a")).toBe(false);
    expect(ordens.tasks?.tsk_seed_3).toBeUndefined();
  });
});

describe("enxertarFatias", () => {
  it("a estrutura nova leva as Tarefas das Listas com dados e as avulsas do estado anterior, sem mutar a entrada", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const anterior = structuredClone(estrutura);
    const ordensAnteriores = structuredClone(ordensDaEstrutura);
    mesclarFatiaDaLista(anterior, ordensAnteriores, ATIVACAO, fatiaDe(ATIVACAO));
    mesclarAvulsas(anterior, ordensAnteriores, fatiaDe(PROPOSTAS), new Set([ATIVACAO]));
    anterior.activity.push(atividadeDe("tsk_seed_3", "act_comentario"));
    const nova = structuredClone(estrutura);
    const novasOrdens = structuredClone(ordensDaEstrutura);
    const fatias = fatiasCom({ [ATIVACAO]: pronta() }, { avulsas: new Set((fatiaDe(PROPOSTAS).colecoes.tasks ?? []).map((t) => t.id)) });

    const { data, ordens } = enxertarFatias(nova, novasOrdens, anterior, ordensAnteriores, fatias);

    expect(nova.tasks).toHaveLength(estrutura.tasks.length);
    expect(data.tasks.map((t) => t.id).sort()).toEqual(anterior.tasks.map((t) => t.id).sort());
    expect(data.activity.some((a) => a.id === "act_comentario")).toBe(true);
    expect(ordens.tasks?.tsk_seed_3).toBe(ordensAnteriores.tasks?.tsk_seed_3);
  });

  it("uma Lista `carregando` ou sem dados não leva Tarefa; a Tarefa que a estrutura já traz não duplica", () => {
    const { estrutura, ordensDaEstrutura, fatiaDe } = cenario();
    const anterior = structuredClone(estrutura);
    const ordensAnteriores = structuredClone(ordensDaEstrutura);
    mesclarFatiaDaLista(anterior, ordensAnteriores, ATIVACAO, fatiaDe(ATIVACAO));
    const compartilhada = tarefa(anterior, "tsk_seed_3");
    const nova = { ...structuredClone(estrutura), tasks: [structuredClone(compartilhada)] };
    const fatias = fatiasCom({ [ATIVACAO]: { revisao: 0, ultimoUso: 1, situacao: "carregando" } }, { avulsas: new Set(["tsk_seed_3"]) });
    const { data } = enxertarFatias(nova, {}, anterior, ordensAnteriores, fatias);
    expect(data.tasks.map((t) => t.id)).toEqual(["tsk_seed_3"]);
  });
});

describe("aplicarTeto (D-18-03)", () => {
  const contagens = (...pares: Array<[Id, number]>) => new Map(pares);

  it("dentro do teto nada sai", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2) }, { aberta: "x" });
    expect(aplicarTeto(fatias, contagens(["a", 10], ["b", 10]))).toEqual([]);
  });

  it("três Listas além da aberta: sai a menos usada", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2), c: pronta(7, 3) });
    expect(aplicarTeto(fatias, contagens(["a", 5], ["b", 5], ["c", 5]))).toEqual(["a"]);
  });

  it("nunca descarta a aberta, mesmo a menos usada", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2), c: pronta(7, 3), d: pronta(7, 4) }, { aberta: "a" });
    expect(aplicarTeto(fatias, contagens(["a", 5], ["b", 5], ["c", 5], ["d", 5]))).toEqual(["b"]);
  });

  it("uma Lista citada por gravação na fila nunca sai: sai a seguinte", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2), c: pronta(7, 3) });
    expect(aplicarTeto(fatias, contagens(["a", 5], ["b", 5], ["c", 5]), new Set(["a"]))).toEqual(["b"]);
  });

  it("a soma fora da aberta acima de 4.000 Tarefas tira a menos usada mesmo com só duas guardadas", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2) });
    expect(aplicarTeto(fatias, contagens(["a", 3_000], ["b", 1_001]))).toEqual(["a"]);
    expect(aplicarTeto(fatias, contagens(["a", 3_000], ["b", 1_000]))).toEqual([]);
  });

  it("se só sobram protegidas, o teto fica excedido de propósito", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2), c: pronta(7, 3) });
    expect(aplicarTeto(fatias, contagens(), new Set(["a", "b", "c"]))).toEqual([]);
  });

  it("Lista sem dados (`carregando`, `erro`) não conta para o teto", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: pronta(7, 2), c: { revisao: 0, ultimoUso: 3, situacao: "carregando" }, d: { revisao: 0, ultimoUso: 4, situacao: "erro" } });
    expect(aplicarTeto(fatias, contagens())).toEqual([]);
  });

  it("`contagemPorLista` conta as Tarefas do estado por Lista", () => {
    const { ativo } = cenario();
    const contagem = contagemPorLista(ativo);
    expect(contagem.get(ATIVACAO)).toBe(ativo.tasks.filter((t) => t.listId === ATIVACAO).length);
  });
});

describe("aplicarTetoDeAvulsas", () => {
  it("até 500 nada sai; acima, as mais antigas saem, menos as compartilhadas e as protegidas", () => {
    const ids = Array.from({ length: TETO_DE_AVULSAS + 3 }, (_, i) => `av_${i}`);
    const compartilhadas = new Set(["av_0"]);
    const fatias = fatiasCom({}, { avulsas: new Set(ids), compartilhadas });

    // a compartilhada não conta para o teto: 502 avulsas pedidas, 2 acima do teto
    expect(aplicarTetoDeAvulsas(fatias)).toEqual(["av_1", "av_2"]);
    expect(aplicarTetoDeAvulsas(fatias, new Set(["av_1"]))).toEqual(["av_2", "av_3"]);
    expect(aplicarTetoDeAvulsas(fatiasCom({}, { avulsas: new Set(ids.slice(0, TETO_DE_AVULSAS)) }))).toEqual([]);
  });
});

describe("transições de FatiasCarregadas", () => {
  it("comLista, semLista, obsoletasExceto e comRevisaoNasProntas não mutam e devolvem o mesmo objeto quando nada muda", () => {
    const fatias = fatiasCom({ a: pronta(7, 1), b: { revisao: 0, ultimoUso: 2, situacao: "carregando" } });
    const com = comLista(fatias, "c", pronta(7, 3));
    expect(fatias.listas.has("c")).toBe(false);
    expect(com.listas.has("c")).toBe(true);
    expect(semLista(com, "c").listas.has("c")).toBe(false);
    expect(semLista(fatias, "nao-tem")).toBe(fatias);

    const obsoleta = obsoletasExceto(com, "c");
    expect(obsoleta.listas.get("a")?.situacao).toBe("obsoleta");
    expect(obsoleta.listas.get("b")?.situacao).toBe("carregando");
    expect(obsoleta.listas.get("c")?.situacao).toBe("pronta");
    expect(obsoletasExceto(fatiasCom({ b: { revisao: 0, ultimoUso: 2, situacao: "carregando" } }))).toBeDefined();

    const nova = comRevisaoNasProntas(com, 9);
    expect(nova.listas.get("a")?.revisao).toBe(9);
    expect(nova.listas.get("b")?.revisao).toBe(0);
    expect(comRevisaoNasProntas(nova, 9)).toBe(nova);
  });
});

describe("semCorposDeDoc (D-19-03): o corpo do Documento nunca entra no estado confirmado", () => {
  const gravar = (colecao: string, id: string, dados: unknown = { id }) => ({ colecao, id, dados, ordem: 0 });

  it("tira de gravados e de removidos os registros de corposDeDoc e deixa o resto", () => {
    const diferenca: Diferenca = {
      gravados: [gravar("docs", "dcm_1"), gravar("corposDeDoc", "dcm_1", { id: "dcm_1", text: "texto" })],
      removidos: [{ colecao: "corposDeDoc", id: "dcm_2" }, { colecao: "docs", id: "dcm_2" }],
    };
    const limpa = semCorposDeDoc(diferenca);
    expect(limpa.gravados.map((g) => g.colecao)).toEqual(["docs"]);
    expect(limpa.removidos).toEqual([{ colecao: "docs", id: "dcm_2" }]);
    // Não muta a entrada.
    expect(diferenca.gravados).toHaveLength(2);
  });

  it("devolve o MESMO objeto quando não há nada a tirar", () => {
    const diferenca: Diferenca = { gravados: [gravar("docs", "dcm_1")], removidos: [{ colecao: "docs", id: "dcm_2" }] };
    expect(semCorposDeDoc(diferenca)).toBe(diferenca);
  });

  it("diferencaDasFatias nunca deixa passar corposDeDoc: no modo fatiado, com e sem Tarefa na diferença", () => {
    const { ativo } = cenario();
    const comCorpo = gravar("corposDeDoc", "dcm_1", { id: "dcm_1", text: "texto" });
    const soDoc: Diferenca = { gravados: [gravar("docs", "dcm_1"), comCorpo], removidos: [] };
    expect(diferencaDasFatias(soDoc, fatiasIniciais("fatiado"), ativo).gravados.map((g) => g.colecao)).toEqual(["docs"]);

    const comTarefa: Diferenca = { gravados: [comCorpo, gravar("activity", "act_x", { id: "act_x", objectType: "doc", objectId: "dcm_1" })], removidos: [] };
    expect(diferencaDasFatias(comTarefa, fatiasIniciais("fatiado"), ativo).gravados.map((g) => g.colecao)).toEqual(["activity"]);
  });

  it("no modo inteiro a função também corta o corpo (a defesa vale nos dois modos)", () => {
    const { ativo } = cenario();
    const diferenca: Diferenca = { gravados: [gravar("corposDeDoc", "dcm_1")], removidos: [] };
    expect(diferencaDasFatias(diferenca, fatiasIniciais("inteiro"), ativo).gravados).toEqual([]);
  });
});
