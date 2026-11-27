/**
 * 18-17 (D-18-01): a fila de "Suas Tarefas" do Início sai das primeiras abertas do digesto na MESMA ordem que
 * `gruposDeTarefas` dava sobre o store inteiro (vencidas, em andamento, esta semana, o resto; cada grupo pelo vencimento).
 */

import { describe, expect, it } from "vitest";
import { tarefasAbertasDoMembro } from "@n1/dominio/derive";
import { gruposDeTarefas } from "@n1/dominio/recortes-de-tarefas";
import { buildSeed } from "@n1/dominio/seed";
import { filaDoInicio } from "./fila-do-inicio";

const MEMBROS = ["mem_thiago", "mem_maryane", "mem_julia"];

describe("filaDoInicio", () => {
  it.each(MEMBROS)("para %s tem os mesmos ids e a mesma ordem que gruposDeTarefas sobre o store", (membro) => {
    const state = buildSeed();
    const agora = new Date();
    const abertas = tarefasAbertasDoMembro(state, membro);
    const grupos = gruposDeTarefas(state, membro, agora);
    const esperado = [
      ...grupos.vencidas.map((task) => ({ id: task.id, vencida: true })),
      ...[...grupos.emAndamento, ...grupos.proximas, ...grupos.depois].map((task) => ({ id: task.id, vencida: false })),
    ];
    expect(esperado.length).toBe(abertas.length);
    expect(filaDoInicio(state, abertas, agora).map(({ task, vencida }) => ({ id: task.id, vencida }))).toEqual(esperado);
  });

  it("com um relógio no futuro as vencidas aparecem primeiro e o resto mantém os grupos", () => {
    const state = buildSeed();
    const agora = new Date("2027-06-01T12:00:00.000Z");
    const abertas = tarefasAbertasDoMembro(state, "mem_thiago");
    const grupos = gruposDeTarefas(state, "mem_thiago", agora);
    expect(grupos.vencidas.length).toBeGreaterThan(0);
    const fila = filaDoInicio(state, abertas, agora);
    expect(fila.slice(0, grupos.vencidas.length).map(({ task }) => task.id)).toEqual(grupos.vencidas.map((t) => t.id));
    expect(fila.slice(0, grupos.vencidas.length).every(({ vencida }) => vencida)).toBe(true);
  });
});
