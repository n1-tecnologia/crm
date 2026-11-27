/**
 * Fase 18, 18-01 — a CLI só-leitura `espaco:tamanho` (D-18-13) e o Espaço grande que a alimenta (D-18-12).
 *
 * Sem banco: os argumentos (o Espaço é obrigatório, nada de padrão) e o processo da CLI saindo com 2 sem abrir conexão.
 * Com banco (Postgres local descartável, `describeComBanco`): semeia um Espaço grande pequeno e confere que a composição
 * medida bate com a do estado montado, que a transação é `read only` do começo ao fim e que a saída não traz conteúdo.
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { encerrar, pool } from "../persistencia/conexao";
import { describeComBanco, novoEspacoDeTeste, prepararBancoCrm } from "../testes/banco-crm";
import { limparEspacoGrande, montarEspacoGrande, semearEspacoGrande } from "../testes/espaco-grande";
import { ArgumentoInvalido, formatarComposicao, lerArgumentosDoTamanho, medirComposicao } from "./tamanho-do-espaco";

describe("argumentos de espaco:tamanho (D-18-13)", () => {
  it("lê --workspace e --json", () => {
    expect(lerArgumentosDoTamanho(["--workspace=ws_n1"])).toEqual({ workspaceId: "ws_n1", json: false });
    expect(lerArgumentosDoTamanho(["--json", "--workspace=ws_x"])).toEqual({ workspaceId: "ws_x", json: true });
  });

  it("não existe Espaço padrão: sem --workspace, ou sem valor, recusa", () => {
    expect(() => lerArgumentosDoTamanho([])).toThrow(ArgumentoInvalido);
    expect(() => lerArgumentosDoTamanho(["--json"])).toThrow(ArgumentoInvalido);
    expect(() => lerArgumentosDoTamanho(["--workspace"])).toThrow(ArgumentoInvalido);
    expect(() => lerArgumentosDoTamanho(["--workspace="])).toThrow(ArgumentoInvalido);
  });

  it("chave desconhecida recusa", () => {
    expect(() => lerArgumentosDoTamanho(["--workspace=ws_n1", "--confirmar-espaco"])).toThrow(ArgumentoInvalido);
    expect(() => lerArgumentosDoTamanho(["--workspace=ws_n1", "avulso"])).toThrow(ArgumentoInvalido);
  });
});

describe("a CLI espaco:tamanho como processo (sem banco)", () => {
  const cli = fileURLToPath(new URL("./tamanho-do-espaco.cli.ts", import.meta.url));
  // Uma URL que, se alguém tentasse conectar, falharia por conexão recusada (código 1), nunca por 2: o 2 prova que parou antes.
  const env = { ...process.env, DATABASE_URL: "postgres://x:x@127.0.0.1:1/x", DATABASE_URL_MIGRACAO: "" };

  it("sem --workspace= sai 2 e diz por quê", () => {
    const r = spawnSync("npx", ["vite-node", cli], { env, encoding: "utf8", cwd: fileURLToPath(new URL("../..", import.meta.url)) });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("--workspace");
  });

  it("com chave desconhecida sai 2", () => {
    const r = spawnSync("npx", ["vite-node", cli, "--workspace=ws_n1", "--tudo"], { env, encoding: "utf8", cwd: fileURLToPath(new URL("../..", import.meta.url)) });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("desconhecido");
  });
});

describeComBanco("medirComposicao e a CLI contra Postgres local (Espaço grande pequeno)", () => {
  const workspaceId = novoEspacoDeTeste("tamanho");
  const estado = montarEspacoGrande({ contasAPagar: 200, solicitacoes: 100, contasAReceber: 100, comum: 50, arquivadas: 20, naLixeira: 10 });
  const novas = estado.tasks.length - 99;

  beforeAll(async () => {
    await prepararBancoCrm();
    await semearEspacoGrande(workspaceId, estado);
  });
  afterAll(async () => {
    await limparEspacoGrande(workspaceId);
    await encerrar();
  });

  it("as contagens batem com as do estado montado", async () => {
    const c = await medirComposicao(workspaceId);
    const tarefasPorCiclo = (lifecycle: string) => c.ciclos.find((x) => x.colecao === "tasks" && x.lifecycle === lifecycle)?.registros ?? 0;
    for (const lifecycle of ["ativo", "arquivado", "naLixeira"] as const) {
      expect(tarefasPorCiclo(lifecycle), `Tarefas ${lifecycle}`).toBe(estado.tasks.filter((t) => t.lifecycle === lifecycle).length);
    }
    expect(c.ciclos.find((x) => x.colecao === "lists" && x.lifecycle === "naLixeira")?.registros).toBe(estado.lists.filter((l) => l.lifecycle === "naLixeira").length);

    const porLista = new Map(c.porLista.map((l) => [l.listaId, l.tarefas]));
    for (const lista of new Set(estado.tasks.map((t) => t.listId))) {
      expect(porLista.get(lista), `Tarefas da Lista ${lista}`).toBe(estado.tasks.filter((t) => t.listId === lista).length);
    }
    expect(c.porLista.reduce((s, l) => s + l.tarefas, 0)).toBe(estado.tasks.length);
    expect(c.porLista.length).toBeGreaterThan(0);
    for (let i = 1; i < c.porLista.length; i += 1) expect(c.porLista[i - 1]!.bytes).toBeGreaterThanOrEqual(c.porLista[i]!.bytes);

    expect(c.atividade.deTarefa).toBe(estado.activity.filter((a) => a.objectType === "task").length);
    expect(c.atividade.total).toBe(estado.activity.length);
    expect(c.tamanho.total.registros).toBeGreaterThan(novas);
    expect(c.anexos.map((a) => a.colecao).sort()).toEqual([...new Set([...(estado.links.length > 0 ? ["links"] : []), ...(estado.files.length > 0 ? ["files"] : [])])].sort());
  });

  it("a transação é read only do começo ao fim: begin primeiro, rollback por último, nenhuma escrita", async () => {
    const cliente: PoolClient = await pool().connect();
    const instrucoes: string[] = [];
    const original = cliente.query.bind(cliente) as (...a: unknown[]) => unknown;
    (cliente as unknown as { query: unknown }).query = (...args: unknown[]) => {
      instrucoes.push(String(typeof args[0] === "string" ? args[0] : (args[0] as { text: string }).text));
      return original(...args);
    };
    try {
      await medirComposicao(workspaceId, cliente);
    } finally {
      cliente.release();
    }
    expect(instrucoes[0]).toBe("begin transaction read only");
    expect(instrucoes[instrucoes.length - 1]).toBe("rollback");
    expect(instrucoes.length).toBeGreaterThanOrEqual(6);
    for (const sql of instrucoes) expect(sql, sql).not.toMatch(/\b(insert|update|delete)\b/i);
  });

  it("o Postgres recusa escrever dentro da transação read only que a CLI abre (T-18-01)", async () => {
    const cliente = await pool().connect();
    try {
      await cliente.query("begin transaction read only");
      await expect(cliente.query("delete from plataforma.registros where workspace_id = $1", [workspaceId])).rejects.toMatchObject({ code: "25006" });
    } finally {
      await cliente.query("rollback");
      cliente.release();
    }
  });

  it("formatarComposicao só traz números e ids de Lista: nenhum título nem descrição das Tarefas", async () => {
    const texto = formatarComposicao(await medirComposicao(workspaceId));
    expect(texto).toContain("Composição do Espaço");
    expect(texto).toContain("lst_contas_a_pagar");
    const indices = Array.from({ length: 20 }, (_, i) => Math.floor((i * estado.tasks.length) / 20));
    for (const i of indices) {
      const t = estado.tasks[i]!;
      expect(texto, `título da Tarefa ${i}`).not.toContain(t.title);
      if (t.description.length > 20) expect(texto).not.toContain(t.description.slice(0, 20));
    }
    expect(texto).not.toMatch(/Sintética/);
  });
});
