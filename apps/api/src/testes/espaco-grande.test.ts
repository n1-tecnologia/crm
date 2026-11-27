/**
 * Fase 18, 18-01 — a forma do Espaço grande (D-18-12), SEM banco: as contagens por Lista, o intervalo de Atividade por
 * Tarefa, o padrão e a unicidade dos ids, o piso acima do seed, o determinismo e o peso médio da Tarefa.
 */

import type { Task } from "@n1/dominio";
import { LISTA_CONTAS_A_RECEBER_ID, LISTA_SOLICITACOES_DE_PAGAMENTO_ID } from "@n1/dominio/estruturas-fixas";
import { maiorIdDe } from "@n1/dominio/operations";
import { CP } from "@n1/dominio/operations/financeiro-base";
import { buildSeed } from "@n1/dominio/seed";
import { beforeAll, describe, expect, it } from "vitest";
import { ESPACO_GRANDE_PADRAO, montarEspacoGrande, semearEspacoGrande } from "./espaco-grande";

const PADRAO_DE_ID = /^[a-z]+_[0-9a-z]{6}$/;

describe("montarEspacoGrande (D-18-12)", () => {
  const seed = buildSeed();
  const idsDoSeed = new Set(seed.tasks.map((t) => t.id));
  let estado: ReturnType<typeof montarEspacoGrande>;
  let novas: readonly Task[];

  beforeAll(() => {
    estado = montarEspacoGrande();
    novas = estado.tasks.filter((t) => !idsDoSeed.has(t.id));
  });

  it("acrescenta exatamente 6.504 Tarefas ativas, distribuídas 2.861 / 1.700 / 1.500 / 443", () => {
    expect(novas).toHaveLength(6504);
    expect(novas.every((t) => t.lifecycle === "ativo")).toBe(true);
    const por = (listaId: string) => novas.filter((t) => t.listId === listaId).length;
    expect(por(CP.listId)).toBe(ESPACO_GRANDE_PADRAO.contasAPagar);
    expect(por(LISTA_SOLICITACOES_DE_PAGAMENTO_ID)).toBe(ESPACO_GRANDE_PADRAO.solicitacoes);
    expect(por(LISTA_CONTAS_A_RECEBER_ID)).toBe(ESPACO_GRANDE_PADRAO.contasAReceber);
    const comuns = novas.filter((t) => ![CP.listId, LISTA_SOLICITACOES_DE_PAGAMENTO_ID, LISTA_CONTAS_A_RECEBER_ID].includes(t.listId));
    expect(comuns).toHaveLength(ESPACO_GRANDE_PADRAO.comum);
    expect(new Set(comuns.map((t) => t.listId)).size).toBe(1);
  });

  it("a Lista comum é a de mais Tarefas fora da Pasta do Financeiro e a Lista Solicitações existe", () => {
    const comum = novas.find((t) => ![CP.listId, LISTA_SOLICITACOES_DE_PAGAMENTO_ID, LISTA_CONTAS_A_RECEBER_ID].includes(t.listId))!.listId;
    const lista = estado.lists.find((l) => l.id === comum)!;
    const pastaDoFinanceiro = estado.lists.find((l) => l.id === CP.listId)!.parentId;
    expect(lista.parentId).not.toBe(pastaDoFinanceiro);
    expect(estado.lists.some((l) => l.id === LISTA_SOLICITACOES_DE_PAGAMENTO_ID)).toBe(true);
  });

  it("cada Tarefa nova tem de 5 a 7 registros de Atividade, de Tarefa, em ordem de tempo", () => {
    const porTarefa = new Map<string, string[]>();
    for (const a of estado.activity) {
      if (a.objectType !== "task" || idsDoSeed.has(a.objectId)) continue;
      (porTarefa.get(a.objectId) ?? porTarefa.set(a.objectId, []).get(a.objectId)!).push(a.at);
    }
    expect(porTarefa.size).toBe(novas.length);
    let total = 0;
    for (const instantes of porTarefa.values()) {
      expect(instantes.length).toBeGreaterThanOrEqual(5);
      expect(instantes.length).toBeLessThanOrEqual(7);
      expect([...instantes].sort()).toEqual(instantes);
      total += instantes.length;
    }
    expect(total / novas.length).toBeCloseTo(ESPACO_GRANDE_PADRAO.atividadesPorTarefa, 0);
  });

  it("todo id novo segue prefixo_xxxxxx (base 36), é único e fica acima do maior id do seed", () => {
    const piso = maiorIdDe(seed);
    const idsDeAtividadeDoSeed = new Set(seed.activity.map((a) => a.id));
    const ids = [...novas.map((t) => t.id), ...estado.activity.filter((a) => !idsDeAtividadeDoSeed.has(a.id)).map((a) => a.id)];
    expect(ids.length).toBeGreaterThan(novas.length);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id, id).toMatch(PADRAO_DE_ID);
      expect(parseInt(id.split("_")[1]!, 36), id).toBeGreaterThan(piso);
    }
    // `maiorIdDe` do estado montado é o do último id novo: o servidor continuaria dali.
    expect(maiorIdDe(estado)).toBeGreaterThan(piso + ids.length - 1);
  });

  it("é determinístico: duas chamadas devolvem o mesmo JSON", () => {
    expect(JSON.stringify(montarEspacoGrande({ contasAPagar: 40, solicitacoes: 30, contasAReceber: 30, comum: 20 }))).toBe(
      JSON.stringify(montarEspacoGrande({ contasAPagar: 40, solicitacoes: 30, contasAReceber: 30, comum: 20 })),
    );
  });

  it("a Tarefa nova pesa em média entre 1.200 e 2.200 bytes de JSON", () => {
    const media = novas.reduce((soma, t) => soma + Buffer.byteLength(JSON.stringify(t)), 0) / novas.length;
    expect(media).toBeGreaterThanOrEqual(1200);
    expect(media).toBeLessThanOrEqual(2200);
  });

  it("não tem Tarefa pública copiada: nenhum segredo de link se repete", () => {
    expect(novas.filter((t) => (t as unknown as { publicShare?: unknown }).publicShare !== undefined)).toHaveLength(0);
  });
});

describe("montarEspacoGrande com arquivadas, lixeira e Lista arquivada", () => {
  const pequeno = { contasAPagar: 30, solicitacoes: 20, contasAReceber: 20, comum: 10 } as const;
  const seed = buildSeed();
  const idsDoSeed = new Set(seed.tasks.map((t) => t.id));
  const estado = montarEspacoGrande({ ...pequeno, arquivadas: 300, naLixeira: 100, listaArquivada: true });
  const novas = estado.tasks.filter((t) => !idsDoSeed.has(t.id));

  it("acrescenta as arquivadas, as da lixeira e uma Lista arquivada com Tarefas ativas dentro", () => {
    expect(novas.filter((t) => t.lifecycle === "arquivado")).toHaveLength(300);
    expect(novas.filter((t) => t.lifecycle === "naLixeira")).toHaveLength(100);
    const arquivadas = estado.lists.filter((l) => l.lifecycle === "arquivado");
    expect(arquivadas).toHaveLength(1);
    const dentro = novas.filter((t) => t.listId === arquivadas[0]!.id);
    expect(dentro.length).toBeGreaterThan(0);
    expect(dentro.every((t) => t.lifecycle === "ativo")).toBe(true);
    expect(novas).toHaveLength(30 + 20 + 20 + 10 + 300 + 100 + dentro.length);
  });

  it("a Tarefa na lixeira lembra o ciclo anterior e a arquivada tem o instante", () => {
    const lixeira = novas.find((t) => t.lifecycle === "naLixeira")!;
    expect(lixeira.lifecycleBeforeTrash).toBe("ativo");
    expect(lixeira.trashedAt).toBeTruthy();
    expect(novas.find((t) => t.lifecycle === "arquivado")!.archivedAt).toBeTruthy();
  });
});

describe("semearEspacoGrande recusa banco que não seja local (T-18-03)", () => {
  it("lança com DATABASE_URL remota, sem abrir conexão", async () => {
    const antes = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://u:p@aws-0-sa-east-1.pooler.supabase.com:5432/postgres";
    try {
      await expect(semearEspacoGrande("ws_nao_semear", buildSeed())).rejects.toThrow(/Postgres local/);
    } finally {
      if (antes === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = antes;
    }
  });

  it("lança com a URL que só parece local (host na query)", async () => {
    const antes = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgres://u:p@localhost:5432/postgres?host=aws-0-sa-east-1.pooler.supabase.com";
    try {
      await expect(semearEspacoGrande("ws_nao_semear", buildSeed())).rejects.toThrow(/Postgres local/);
    } finally {
      if (antes === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = antes;
    }
  });
});
