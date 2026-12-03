/**
 * WP4 do pente fino — as frases que saíram do "(s)" e do travessão: o resumo do lote, o valor do
 * Registro de Atividade, o resumo da descrição de um modelo e a contagem do que há dentro de um
 * contêiner (as confirmações de Arquivar e Enviar à lixeira).
 */

import { describe, expect, it } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { resumoDoLote } from "./bulk-status-bar";
import { contagemDoQueHaDentro, oQueHaDentro } from "./ciclo-de-vida-do-conteiner";
import { resumoDoModelo } from "./template-dialogs";
import { valorDoRegistro } from "@/features/tarefa/feed-de-atividade";

const zeros = { alteradas: 0, jaEstavam: 0, recusadas: 0, parciais: 0, ocorrenciasCriadas: 0 };

describe("resumoDoLote (escritor-A-23)", () => {
  it("só o que não é zero, com o plural certo e sem travessão", () => {
    expect(resumoDoLote({ ...zeros, alteradas: 3 }, "Em andamento")).toBe("3 Tarefas foram para “Em andamento”.");
    expect(resumoDoLote({ ...zeros, alteradas: 1, recusadas: 2 }, "Feito")).toBe("1 Tarefa foi para “Feito”. 2 recusadas.");
    expect(resumoDoLote({ ...zeros, jaEstavam: 1, ocorrenciasCriadas: 2 }, "Feito")).toBe("1 já estava lá. 2 ocorrências do mês seguinte criadas.");
    expect(resumoDoLote(zeros, "Feito")).toBe("Nada mudou.");
    expect(resumoDoLote({ ...zeros, alteradas: 2, parciais: 1 }, "X")).not.toMatch(/\(s\)|—/);
  });
});

describe("valorDoRegistro (escritor-A-31)", () => {
  it("o dia civil vira dd/mm/aaaa, o ausente vira «vazio», o resto passa", () => {
    expect(valorDoRegistro("2026-11-28", "America/Sao_Paulo")).toBe("28/11/2026");
    expect(valorDoRegistro(undefined, "America/Sao_Paulo")).toBe("vazio");
    expect(valorDoRegistro("", "America/Sao_Paulo")).toBe("vazio");
    expect(valorDoRegistro("alta", "America/Sao_Paulo")).toBe("alta");
  });

  it("Fechamento · Frente D (portão): o travessão que o domínio grava no lugar do nada também é «vazio»", () => {
    // "Tags alteradas" grava `antes || "—"` (operations/tasks.ts): o Feed dizia "(— → Urgente)".
    expect(valorDoRegistro("—", "America/Sao_Paulo")).toBe("vazio");
    expect(valorDoRegistro(" — ", "America/Sao_Paulo")).toBe("vazio");
    expect(valorDoRegistro("   ", "America/Sao_Paulo")).toBe("vazio");
    // O texto que só começa com o travessão é do usuário e fica.
    expect(valorDoRegistro("— nota do usuário", "America/Sao_Paulo")).toBe("— nota do usuário");
  });

  it("o instante vira dia e hora no fuso do Espaço", () => {
    expect(valorDoRegistro("2026-11-28T15:30:00.000Z", "America/Sao_Paulo")).toMatch(/^28\/11\/2026,? 12:30$/);
  });
});

describe("resumoDoModelo (trabalho-42)", () => {
  it("a primeira linha não vazia, curta, com reticências quando corta", () => {
    expect(resumoDoModelo(undefined)).toBeUndefined();
    expect(resumoDoModelo("\n\n  Linha útil  \nsegunda")).toBe("Linha útil");
    const longa = "01. Recebimento de demandas Responsável pela fase: responsável de produto e mais";
    const resumo = resumoDoModelo(longa)!;
    expect(resumo.endsWith("…")).toBe(true);
    expect(resumo.length).toBeLessThanOrEqual(41);
  });
});

describe("contagemDoQueHaDentro e oQueHaDentro (trabalho-33)", () => {
  const nada = { pastas: 0, subpastas: 0, listas: 0, tarefas: 0 };

  it("junta só as partes que não são zero, com «e» antes da última", () => {
    expect(contagemDoQueHaDentro(nada)).toBe("");
    expect(contagemDoQueHaDentro({ ...nada, listas: 1 })).toBe("1 Lista");
    expect(contagemDoQueHaDentro({ ...nada, pastas: 2, listas: 5, tarefas: 37 })).toBe("2 Pastas, 5 Listas e 37 Tarefas");
    expect(contagemDoQueHaDentro({ ...nada, subpastas: 1, tarefas: 1 })).toBe("1 Subpasta e 1 Tarefa");
    // Pastas e Subpastas à parte: 1 Pasta com 2 Subpastas não vira "3 Pastas".
    expect(contagemDoQueHaDentro({ ...nada, pastas: 1, subpastas: 2, listas: 3 })).toBe("1 Pasta, 2 Subpastas e 3 Listas");
  });

  it("conta o que mora abaixo de um Espaço do seed, e de uma Lista só as Tarefas", () => {
    const state = buildSeed();
    const doEspaco = oQueHaDentro(state, "space", "spc_com");
    expect(doEspaco.listas).toBeGreaterThan(0);
    expect(doEspaco.tarefas).toBeGreaterThan(0);
    const daLista = oQueHaDentro(state, "list", "lst_prospeccao");
    expect(daLista.listas).toBe(0);
    expect(daLista.tarefas).toBe(state.tasks.filter((t) => t.listId === "lst_prospeccao" && t.lifecycle === "ativo").length);
  });

  it("no Espaço, as Pastas de dentro de uma Pasta contam como Subpastas", () => {
    // O seed: Comercial tem as Pastas Clientes e Propostas, e Clientes tem as Subpastas Ativação e Renovação.
    const state = buildSeed();
    const ativas = (f: { readonly lifecycle: string }) => f.lifecycle === "ativo";
    const pastasDiretas = state.folders.filter((f) => f.parentType === "space" && f.parentId === "spc_com" && ativas(f)).length;
    const subpastasDeClientes = state.folders.filter((f) => f.parentType === "folder" && f.parentId === "fld_clientes" && ativas(f)).length;
    expect(subpastasDeClientes).toBeGreaterThan(0);
    const doEspaco = oQueHaDentro(state, "space", "spc_com");
    expect(doEspaco.pastas).toBe(pastasDiretas);
    expect(doEspaco.subpastas).toBe(subpastasDeClientes);
    // Dentro da Pasta, toda Pasta é Subpasta.
    expect(oQueHaDentro(state, "folder", "fld_clientes").pastas).toBe(0);
    expect(oQueHaDentro(state, "folder", "fld_clientes").subpastas).toBe(subpastasDeClientes);
  });
});

describe("itensNaLixeiraSob (o link «Ver na lixeira» do Espaço e da Pasta)", () => {
  it("conta o que a Lixeira mostra sob o contêiner, em qualquer nível, e não o que está fora dele", async () => {
    const { itensNaLixeiraSob } = await import("./ciclo-de-vida-do-conteiner");
    const state = buildSeed();
    const dono = state.workspace.ownerMemberId;
    const antes = itensNaLixeiraSob(state, dono, "spc_com");
    const daPastaAntes = itensNaLixeiraSob(state, dono, "fld_propostas");
    // Uma Lista dentro de uma Pasta do Espaço vai à lixeira: o Espaço passa a contar mais uma (não só os filhos diretos).
    const lista = state.lists.find((l) => l.id === "lst_propostas")!;
    lista.lifecycle = "naLixeira";
    expect(itensNaLixeiraSob(state, dono, "spc_com")).toBe(antes + 1);
    expect(itensNaLixeiraSob(state, dono, "fld_propostas")).toBe(daPastaAntes + 1);
    // Um Espaço vizinho não conta a Lista de outro.
    const doOutro = itensNaLixeiraSob(state, dono, "spc_ops");
    lista.lifecycle = "ativo";
    expect(itensNaLixeiraSob(state, dono, "spc_ops")).toBe(doOutro);
  });

  it("no estado fatiado as Tarefas na lixeira vêm da contagem do servidor (todas − foraDaLixeira); sem o campo novo, não entram", async () => {
    const { itensNaLixeiraSob } = await import("./ciclo-de-vida-do-conteiner");
    const state = buildSeed();
    const dono = state.workspace.ownerMemberId;
    const base = itensNaLixeiraSob(state, dono, "spc_com", { contagens: undefined });
    // A contagem ainda não chegou: nenhuma Tarefa entra, e o resto da conta é o mesmo.
    expect(base).toBe(itensNaLixeiraSob(state, dono, "spc_com", { contagens: {} }));
    // Com a contagem do servidor, a Lista de dentro soma o que tem na lixeira (8 no total, 5 fora dela: 3 na lixeira).
    const contagens = { lst_propostas: { total: 4, abertas: 3, todas: 8, ativas: 4, foraDaLixeira: 5 } };
    expect(itensNaLixeiraSob(state, dono, "spc_com", { contagens })).toBe(base + 3);
    // Uma api de antes do campo (sem `foraDaLixeira`) não diz quantas estão na lixeira: não infla com `todas`.
    const semOCampo = { lst_propostas: { total: 4, abertas: 3, todas: 8 } } as unknown as typeof contagens;
    expect(itensNaLixeiraSob(state, dono, "spc_com", { contagens: semOCampo })).toBe(base);
  });
});

describe("rebasearRascunho (Identidade do contêiner: o registro mudou por fora)", () => {
  it("o campo que ninguém mexeu segue o registro, o mexido fica, e o mexido aqui E lá avisa", async () => {
    const { rebasearRascunho } = await import("./identidade-e-ciclo-de-vida");
    const base = { name: "Comercial", description: "", color: "#111", isPrivate: false };
    // Outro Membro tornou o Espaço privado; aqui a pessoa só mexia no nome.
    const atual = { ...base, isPrivate: true };
    const editado = { ...base, name: "Comercial e Vendas" };
    const r1 = rebasearRascunho(editado, base, atual);
    expect(r1.rascunho).toEqual({ ...atual, name: "Comercial e Vendas" });
    expect(r1.conflito).toBe(false);
    // Os dois mexeram no nome, para valores diferentes: conflito.
    const r2 = rebasearRascunho(editado, base, { ...base, name: "Vendas" });
    expect(r2.rascunho.name).toBe("Comercial e Vendas");
    expect(r2.conflito).toBe(true);
    // A gravação desta tela que voltou com o mesmo valor não é conflito.
    expect(rebasearRascunho(editado, base, { ...base, name: "Comercial e Vendas" }).conflito).toBe(false);
  });
});

describe("proximaSprint (a regra de closeSprint no domínio)", () => {
  it("é a primeira ativa, datada, que começa depois da que fecha: Lista sem período e sprint do mesmo dia não recebem", async () => {
    const { proximaSprint } = await import("./sprint-panel");
    const sprint = (id: string, start: string | undefined, lifecycle: "ativo" | "arquivado" = "ativo") =>
      ({ id, name: id, lifecycle, ...(start ? { plannedPeriod: { start, end: start } } : {}) }) as unknown as import("@n1/dominio/types").List;
    const semPeriodo = sprint("antiga", undefined);
    const s1 = sprint("s1", "2026-11-01");
    const mesmoDia = sprint("mesmo-dia", "2026-11-01");
    const fechada = sprint("fechada", "2026-11-10", "arquivado");
    const s2 = sprint("s2", "2026-11-15");
    const ordem = [semPeriodo, s1, mesmoDia, fechada, s2];
    expect(proximaSprint(ordem, s1)?.id).toBe("s2");
    // Fechar a Lista sem período manda para a primeira sprint datada, não para a "outra sem período".
    expect(proximaSprint(ordem, semPeriodo)?.id).toBe("s1");
    expect(proximaSprint(ordem, s2)).toBeUndefined();
  });
});

describe("vencemHoje (a aba «Hoje» e o «Para hoje» do Início)", () => {
  it("as abertas que vencem hoje, com ou sem hora, as de hora primeiro", async () => {
    const { vencemHoje } = await import("./vencem-hoje");
    const { diaCivilNoFuso } = await import("@n1/dominio/recortes-de-tarefas");
    const fuso = "America/Sao_Paulo";
    const agora = new Date("2026-11-24T15:00:00.000Z");
    const hoje = diaCivilNoFuso(agora, fuso);
    const tarefa = (id: string, dueDate: unknown) => ({ id, dueDate }) as unknown as import("@n1/dominio/types").Task;
    const diaInteiro = tarefa("dia", { form: "civilDay", value: hoje });
    const comHora = tarefa("hora", { form: "instant", value: "2026-11-24T18:00:00.000Z" });
    const amanha = tarefa("amanha", { form: "civilDay", value: "2026-11-25" });
    const semData = tarefa("sem", undefined);
    const recortes = { abertas: [diaInteiro, comHora, amanha, semData] } as unknown as import("@n1/dominio/recortes-de-tarefas").RecortesDeTarefas;
    expect(vencemHoje(recortes, fuso, agora).map((t) => t.id)).toEqual(["hora", "dia"]);
  });
});

describe("cronometro (escritor-A-34)", () => {
  it("conta os segundos: mm:ss, e h:mm:ss passada uma hora", async () => {
    const { cronometro } = await import("./collaboration-editors");
    expect(cronometro(0)).toBe("00:00");
    expect(cronometro(37)).toBe("00:37");
    expect(cronometro(725)).toBe("12:05");
    expect(cronometro(3725)).toBe("1:02:05");
  });
});
