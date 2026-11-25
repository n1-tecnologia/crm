/**
 * Pente fino de 2026-11-24 (U-166, PADRÕES §15 e §20) — a página de contas: a
 * ordem vem antes do corte (a da Visualização, quando ela ordena; senão a da
 * lente), e as contas à vista sobem para o topo quando ficariam além da página.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { applyView, CP } from "@n1/dominio/operations";
import { effectiveListConfig } from "@n1/dominio/derive";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { fatiaDaPagina, naOrdemDaLente, naOrdemDoEstado, ordenarContas, primeiraDaProxima } from "./pagina-de-contas";
import { PAGAR_PROFILE } from "./lens";

let state: DataState;
beforeEach(() => {
  state = buildSeed();
});

const molde = (): Task => state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.statusId === CP.status.paraPagar)!;
const conta = (id: string, dia?: string, extra: Partial<Task> = {}): Task => {
  const { dueDate: _sem, ...semVencimento } = molde();
  void _sem;
  return { ...semVencimento, id, title: id, ...(dia ? { dueDate: { form: "civilDay" as const, value: dia } } : {}), ...extra } as Task;
};
const ids = (lista: readonly Task[]) => lista.map((t) => t.id);

describe("naOrdemDoEstado", () => {
  it("o que só filtra guarda a ordem do estado; o que a Visualização ordena, não", () => {
    const daLista = state.tasks.filter((t) => t.listId === CP.listId);
    expect(naOrdemDoEstado(state, daLista)).toBe(true);
    expect(naOrdemDoEstado(state, applyView(state, daLista, { filters: {} }))).toBe(true);
    const porTitulo = applyView(state, daLista, { filters: {}, sortBy: { by: "title", direction: "desc" } });
    expect(naOrdemDoEstado(state, porTitulo)).toBe(false);
    expect(naOrdemDoEstado(state, [])).toBe(true);
  });
});

describe("ordenarContas", () => {
  it("abertas por vencimento crescente, as sem vencimento no fim, e o empate na ordem que veio", () => {
    const itens = [conta("c_sem"), conta("c_dez", "2026-12-10"), conta("c_nov_a", "2026-11-30"), conta("c_nov_b", "2026-11-30"), conta("c_jan", "2027-01-05")];
    expect(ids(ordenarContas(state, itens, false))).toEqual(["c_nov_a", "c_nov_b", "c_dez", "c_jan", "c_sem"]);
  });

  it("histórico pela quitação mais recente primeiro; sem registro de pago, pelo vencimento", () => {
    const nomeDoPago = effectiveListConfig(state, CP.listId)!.statusSet.definitions.find((d) => d.id === CP.status.pago)!.name;
    const pago = (id: string, dia: string, pagaEm?: string): Task => {
      const t = conta(id, dia, { statusId: CP.status.pago });
      if (pagaEm) {
        state.activity.push({ ...state.activity[0]!, id: `act_${id}`, action: "Status alterado", objectType: "task", objectId: id, objectName: id, at: pagaEm, result: "ok", after: nomeDoPago });
      }
      return t;
    };
    const itens = [
      pago("p_velha", "2026-01-10", "2026-01-12T12:00:00.000Z"),
      pago("p_sem_registro", "2026-10-01"),
      pago("p_nova", "2026-02-10", "2026-11-20T12:00:00.000Z"),
      pago("p_media", "2026-05-10", "2026-06-01T12:00:00.000Z"),
    ];
    // A quitação de novembro primeiro, mesmo vencida em fevereiro; a sem registro entra pelo vencimento (outubro).
    expect(ids(ordenarContas(state, itens, true))).toEqual(["p_nova", "p_sem_registro", "p_media", "p_velha"]);
  });
});

describe("fatiaDaPagina", () => {
  const doze = () => Array.from({ length: 12 }, (_, i) => conta(`c_${i}`, `2026-12-${String(i + 1).padStart(2, "0")}`));

  it("sem conta à vista, a página e quantas faltam", () => {
    const fatia = fatiaDaPagina(doze(), 5, new Set(), 5);
    expect(ids(fatia.visiveis)).toEqual(["c_0", "c_1", "c_2", "c_3", "c_4"]);
    expect(fatia).toMatchObject({ extras: 0, faltam: 7, proximas: 5 });
  });

  it("a conta à vista além do corte sobe para o topo; a de dentro da página fica no lugar dela, sem repetir", () => {
    const fatia = fatiaDaPagina(doze(), 5, new Set(["c_9", "c_2"]), 5);
    expect(ids(fatia.visiveis)).toEqual(["c_9", "c_0", "c_1", "c_2", "c_3", "c_4"]);
    expect(fatia).toMatchObject({ extras: 1, faltam: 6, proximas: 4 });
  });

  it("a primeira da próxima página é a da posição do corte que ainda não estava à vista", () => {
    expect(primeiraDaProxima(doze(), 5, new Set(), 5)?.id).toBe("c_5");
    expect(primeiraDaProxima(doze(), 5, new Set(["c_5"]), 5)?.id).toBe("c_6");
  });
});

describe("naOrdemDaLente (segunda passada, U-022: a Tabela da lente abre pelo que pede ação)", () => {
  it("os grupos na ordem da lente (a pagar e vencidas antes das pagas), cada um na ordem dele", () => {
    const passado = (dias: number) => {
      const d = new Date();
      d.setDate(d.getDate() - dias);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const futuro = (dias: number) => passado(-dias);
    const itens = [
      conta("paga_velha", "2025-01-22", { statusId: CP.status.pago }),
      conta("a_pagar_depois", futuro(20)),
      conta("vencida", passado(5)),
      conta("a_pagar_antes", futuro(3)),
      conta("negada", futuro(1), { statusId: CP.status.negado }),
    ];
    const ordem = ids(naOrdemDaLente(state, PAGAR_PROFILE, itens, new Date()));
    // A pagar (por vencimento) antes das vencidas, as duas antes do histórico; nunca a paga de 2025 em primeiro.
    expect(ordem).toEqual(["a_pagar_antes", "a_pagar_depois", "vencida", "paga_velha", "negada"]);
  });
});
