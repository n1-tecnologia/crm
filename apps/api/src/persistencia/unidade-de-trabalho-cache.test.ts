/**
 * Fase 18 (18-04, D-18-11) — a GRAVAÇÃO pelo cache do Espaço, contra um Postgres de verdade.
 *
 * O que se prova aqui não cabe num pool falso:
 *
 *   - com o Espaço em cache, `executar()` continua em DUAS idas ao banco e não relê o Espaço (`cache: "hit"`,
 *     `linhasLidas: 0`), grava, e a entrada avança para a revisão nova;
 *   - depois de vinte gravações variadas o cache é igual, registro a registro (`canonico`), ao que `hidratar()` lê;
 *   - recusa do domínio, exceção e conflito de trava (`55P03`) não mexem na entrada; o regime `otimista` e o
 *     `semear()` a invalidam; um escritor de outro processo (revisão maior) faz a operação rodar sobre o estado novo;
 *   - com o cache desligado a mensagem de entrada é a de antes da Fase 18, texto por texto.
 *
 * SÓ Postgres local descartável (`describeComBanco` pula fora de localhost/127.0.0.1). Um teste de banco que sai
 * "skipped" NÃO prova nada.
 *
 *   docker run -d --rm --name crm-n1-pg-1804 -e POSTGRES_PASSWORD=x -p 55804:5432 postgres:16
 *   cd apps/api
 *   DATABASE_URL=postgres://postgres:x@localhost:55804/postgres \
 *   DATABASE_URL_MIGRACAO=postgres://postgres:x@localhost:55804/postgres \
 *     npx vitest run src/persistencia/unidade-de-trabalho-cache.test.ts
 *   docker rm -f crm-n1-pg-1804
 */

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataState } from "@n1/dominio";
import { addTaskComment, changeTaskStatus, createTask, moveTask, purgeTask, trashTask, updateTask } from "@n1/dominio/operations";
import { fail, ok } from "@n1/dominio/state";
import { buildSeed } from "@n1/dominio/seed";
import { cacheDoEspaco, type EntradaDoEspaco } from "./cache-do-espaco";
import { encerrar, pool } from "./conexao";
import { lerEspaco, sqlDeHidratarSeMudou } from "./leitura-do-espaco";
import { canonico, hidratar, semear, sqlDeHidratar } from "./repositorio";
import { literalEntreDolares } from "./sql-literal";
import { executar, inicioDaTransacaoTravada, type MedicaoDaExecucao } from "./unidade-de-trabalho";
import { describeComBanco, limparEspaco, novoEspacoDeTeste, prepararBancoCrm } from "../testes/banco-crm";

const PROPRIETARIO = "mem_thiago";

async function semeado(rotulo: string): Promise<string> {
  const ws = novoEspacoDeTeste(rotulo);
  const cliente = await pool().connect();
  try {
    await semear(cliente, ws, buildSeed());
  } finally {
    cliente.release();
  }
  return ws;
}

/** Uma leitura povoa a entrada do cache (só a leitura povoa; a gravação nunca cria uma). */
async function povoar(ws: string): Promise<EntradaDoEspaco> {
  const cliente = await pool().connect();
  try {
    await lerEspaco(cliente, ws);
  } finally {
    cliente.release();
  }
  const { entrada } = cacheDoEspaco().consultar(ws);
  if (!entrada) throw new Error("a leitura devia ter guardado a entrada");
  return entrada;
}

/** A marca do literal entre dólares é sorteada a cada uso: para comparar mensagens, vira sempre a mesma. */
const semMarca = (sql: string): string => sql.replace(/\$n1_[0-9a-f]{12}\$/g, "$M$");

function coletor() {
  const medicoes: MedicaoDaExecucao[] = [];
  return { medicoes, aoMedir: (m: MedicaoDaExecucao) => void medicoes.push(m) };
}

async function doBanco(ws: string) {
  const cliente = await pool().connect();
  try {
    return await hidratar(cliente, ws);
  } finally {
    cliente.release();
  }
}

async function revisaoDe(ws: string): Promise<number> {
  const r = await pool().query<{ revisao: string }>("select revisao from plataforma.workspaces where workspace_id = $1", [ws]);
  return Number(r.rows[0]!.revisao);
}

/** Cada coleção, cada id e cada ordem do cache iguais aos do banco; as listas na mesma ordem. */
function esperarParidade(emCache: EntradaDoEspaco, doBancoAgora: Awaited<ReturnType<typeof hidratar>>): void {
  expect(emCache.revisao).toBe(doBancoAgora.revisao);
  const colecoes = new Set([...emCache.estado.original.keys(), ...doBancoAgora.original.keys()]);
  for (const colecao of colecoes) {
    const a = emCache.estado.original.get(colecao) ?? new Map<string, string>();
    const b = doBancoAgora.original.get(colecao) ?? new Map<string, string>();
    expect([...a.keys()].sort(), `ids de ${colecao}`).toEqual([...b.keys()].sort());
    for (const [id, json] of b) expect(a.get(id), `${colecao}/${id}`).toBe(json);
    const oa = emCache.estado.ordem.get(colecao) ?? new Map<string, number>();
    const ob = doBancoAgora.ordem.get(colecao) ?? new Map<string, number>();
    expect([...oa.entries()].sort(), `ordens de ${colecao}`).toEqual([...ob.entries()].sort());
  }
  const estadoA = emCache.estado.state as unknown as Record<string, unknown>;
  const estadoB = doBancoAgora.state as unknown as Record<string, unknown>;
  expect(Object.keys(estadoA).sort()).toEqual(Object.keys(estadoB).sort());
  for (const colecao of Object.keys(estadoB)) {
    const va = estadoA[colecao];
    const vb = estadoB[colecao];
    if (Array.isArray(vb)) {
      expect(Array.isArray(va), colecao).toBe(true);
      expect((va as Array<{ id: string }>).map((r) => r.id), `ordem do array ${colecao}`).toEqual(vb.map((r: { id: string }) => r.id));
    }
    expect(canonico(va), `estado.${colecao}`).toBe(canonico(vb));
  }
}

describeComBanco("executar() pelo cache do Espaço (Fase 18, D-18-11)", () => {
  const espacos: string[] = [];
  let lista: string;
  let outraLista: string;

  beforeAll(async () => {
    vi.stubEnv("CACHE_DO_ESPACO", "on");
    vi.stubEnv("CACHE_DO_ESPACO_CONGELAR", "1");
    await prepararBancoCrm();
    const base = buildSeed();
    const candidatas = base.lists.filter((l) => l.modeloDeTarefa !== "conversacional" && base.tasks.some((t) => t.listId === l.id));
    lista = candidatas[0]!.id;
    outraLista = candidatas.find((l) => l.id !== lista)!.id;
  });

  afterEach(() => {
    vi.stubEnv("CACHE_DO_ESPACO", "on");
  });

  afterAll(async () => {
    for (const ws of espacos) {
      cacheDoEspaco().invalidar(ws);
      await pool().query("delete from plataforma.integration_outbox where workspace_id = $1", [ws]);
      await limparEspaco(ws);
    }
    vi.unstubAllEnvs();
    await encerrar();
  });

  async function novo(rotulo: string): Promise<string> {
    const ws = await semeado(rotulo);
    espacos.push(ws);
    return ws;
  }

  const primeiraTarefa = (state: DataState, listId: string) => state.tasks.find((t) => t.listId === listId && t.lifecycle === "ativo")!;

  it("com a entrada guardada: 2 idas, `hit`, 0 linhas lidas, e a entrada avança para a revisão devolvida pelo update", async () => {
    const ws = await novo("hit");
    const guardada = await povoar(ws);
    const { medicoes, aoMedir } = coletor();
    const alvo = primeiraTarefa(guardada.estado.state, lista).id;

    const r = await executar(ws, (state) => updateTask(state, PROPRIETARIO, alvo, { title: "Título pelo cache" }), { aoMedir });

    expect(r.ok).toBe(true);
    if (!r.ok || "conflito" in r) throw new Error("devia confirmar");
    expect(medicoes[0]).toMatchObject({ idasEVoltas: 2, cache: "hit", linhasLidas: 0, desfecho: "gravou", regime: "travado" });
    const { entrada, motivo } = cacheDoEspaco().consultar(ws);
    expect(motivo).toBe("hit");
    expect(entrada).not.toBe(guardada);
    expect(entrada!.revisao).toBe(r.revisao);
    expect(entrada!.revisao).toBe(guardada.revisao + 1);
    expect(entrada!.estado.state.tasks.find((t) => t.id === alvo)!.title).toBe("Título pelo cache");
    // A entrada anterior não foi tocada: continua com o título de antes.
    expect(guardada.estado.state.tasks.find((t) => t.id === alvo)!.title).not.toBe("Título pelo cache");
    expect(await revisaoDe(ws)).toBe(r.revisao);
  });

  it("sem entrada: `miss`, 2 idas, e a gravação NÃO cria a entrada; com a entrada vencida: `ttl`", async () => {
    const ws = await novo("miss");
    cacheDoEspaco().invalidar(ws);
    const a = coletor();
    const ra = await executar(ws, (state) => ok(state.tasks.length), { aoMedir: a.aoMedir });
    expect(ra.ok).toBe(true);
    expect(a.medicoes[0]).toMatchObject({ cache: "miss", idasEVoltas: 2, desfecho: "gravou" });
    expect(a.medicoes[0]!.linhasLidas).toBeGreaterThan(100);

    const b = coletor();
    const rb = await executar(ws, (state) => updateTask(state, PROPRIETARIO, primeiraTarefa(state, lista).id, { title: "Sem entrada" }), { aoMedir: b.aoMedir });
    expect(rb.ok).toBe(true);
    expect(b.medicoes[0]).toMatchObject({ cache: "miss", idasEVoltas: 2, desfecho: "gravou" });
    expect(cacheDoEspaco().consultar(ws).entrada).toBeUndefined();

    // Vencida: a entrada existe mas passou da validade.
    const guardada = await povoar(ws);
    (guardada as { guardadaEm: number }).guardadaEm = Date.now() - 61_000;
    const c = coletor();
    const rc = await executar(ws, (state) => updateTask(state, PROPRIETARIO, primeiraTarefa(state, lista).id, { title: "Vencida" }), { aoMedir: c.aoMedir });
    expect(rc.ok).toBe(true);
    expect(c.medicoes[0]).toMatchObject({ cache: "ttl", idasEVoltas: 2, desfecho: "gravou" });
    expect(cacheDoEspaco().consultar(ws).entrada).toBeUndefined();
  });

  it("vinte gravações seguidas, todas `hit`: o cache fica igual ao que hidratar() lê (registro a registro, ordens e listas)", async () => {
    const ws = await novo("paridade");
    await povoar(ws);
    const medicoes: MedicaoDaExecucao[] = [];
    const aoMedir = (m: MedicaoDaExecucao) => void medicoes.push(m);
    const idsCriados: string[] = [];
    let comentarios = 0;

    const rodar = async (rotulo: string, operacao: (state: DataState) => ReturnType<typeof ok>) => {
      const r = await executar(ws, operacao as never, { aoMedir });
      if (!r.ok) throw new Error(`${rotulo}: ${"error" in r ? r.error : "recusada"}`);
      return r;
    };
    const alguma = (state: DataState) => primeiraTarefa(state, lista);
    const statusDaLista = (state: DataState) => [...new Set(state.tasks.filter((t) => t.listId === lista).map((t) => t.statusId))];

    for (let i = 0; i < 3; i += 1) {
      const r = await rodar(`criar ${i}`, (state) => createTask(state, PROPRIETARIO, { listId: lista, title: `Tarefa criada ${i}` }) as never);
      idsCriados.push((r.value as { id: string }).id);
    }
    for (let i = 0; i < 4; i += 1) {
      await rodar(`título ${i}`, (state) => updateTask(state, PROPRIETARIO, alguma(state).id, { title: `Renomeada ${i} — ${"é".repeat(i)} \u{1F600}` }) as never);
    }
    for (let i = 0; i < 4; i += 1) {
      comentarios += 1;
      await rodar(`comentário ${i}`, (state) => addTaskComment(state, PROPRIETARIO, alguma(state).id, { content: `Comentário ${comentarios}` }) as never);
    }
    for (let i = 0; i < 2; i += 1) {
      await rodar(`status ${i}`, (state) => {
        const status = statusDaLista(state);
        const alvo = state.tasks.find((t) => t.id === idsCriados[0])!;
        return changeTaskStatus(state, PROPRIETARIO, alvo.id, status[i % status.length]!) as never;
      });
    }
    await rodar("mover de Lista", (state) => {
      const tarefa = state.tasks.find((t) => t.id === idsCriados[1])!;
      const destino = state.tasks.find((t) => t.listId === outraLista)!.statusId;
      return moveTask(state, PROPRIETARIO, tarefa.id, outraLista, [{ fromStatusId: tarefa.statusId, toStatusId: destino }]) as never;
    });
    await rodar("lixeira", (state) => trashTask(state, PROPRIETARIO, idsCriados[2]!) as never);
    await rodar("remover registro", (state) => purgeTask(state, PROPRIETARIO, idsCriados[2]!) as never);
    for (let i = 0; i < 4; i += 1) {
      await rodar(`mais uma ${i}`, (state) => createTask(state, PROPRIETARIO, { listId: outraLista, title: `Outra Lista ${i}` }) as never);
    }

    expect(medicoes).toHaveLength(20);
    for (const m of medicoes) expect(m).toMatchObject({ cache: "hit", idasEVoltas: 2, linhasLidas: 0, desfecho: "gravou" });
    const entrada = cacheDoEspaco().consultar(ws).entrada;
    expect(entrada).toBeDefined();
    const banco = await doBanco(ws);
    expect(banco.revisao).toBe(entrada!.revisao);
    // A remoção chegou ao cache: a Tarefa eliminada não existe em nenhum dos dois.
    expect(entrada!.estado.state.tasks.some((t) => t.id === idsCriados[2])).toBe(false);
    esperarParidade(entrada!, banco);
  });

  it("recusa do domínio e exceção na operação não mexem na entrada (mesmo objeto, mesma revisão, nada mutado)", async () => {
    const ws = await novo("recusa");
    const guardada = await povoar(ws);
    const foto = canonico(guardada.estado.state);

    const a = coletor();
    const ra = await executar(ws, () => fail("recusado de propósito"), { aoMedir: a.aoMedir });
    expect(ra).toMatchObject({ ok: false, error: "recusado de propósito" });
    expect(a.medicoes[0]).toMatchObject({ desfecho: "recusou", cache: "hit", idasEVoltas: 2 });
    expect(cacheDoEspaco().consultar(ws).entrada).toBe(guardada);

    // A operação MUTA o estado e depois lança: o estado dela é uma cópia, e a guardada fica como estava.
    const b = coletor();
    await expect(
      executar(
        ws,
        (state) => {
          state.tasks[0]!.title = "mutada antes de lançar";
          state.tasks.pop();
          throw new Error("explodiu na operação");
        },
        { aoMedir: b.aoMedir },
      ),
    ).rejects.toThrow("explodiu na operação");
    expect(b.medicoes[0]).toMatchObject({ desfecho: "excecao" });
    expect(cacheDoEspaco().consultar(ws).entrada).toBe(guardada);
    expect(guardada.revisao).toBe(await revisaoDe(ws));
    expect(canonico(guardada.estado.state)).toBe(foto);

    // E uma recusa que mutou antes de recusar também deixa a guardada em paz.
    const rc = await executar(ws, (state) => {
      state.tasks.length = 0;
      return fail("recusa depois de mutar");
    });
    expect(rc.ok).toBe(false);
    expect(canonico(guardada.estado.state)).toBe(foto);
  });

  it("conflito de trava (55P03): a entrada fica como estava e nada é gravado", async () => {
    const ws = await novo("conflito");
    const guardada = await povoar(ws);
    const revisaoAntes = await revisaoDe(ws);
    const externo = await pool().connect();
    vi.stubEnv("DATABASE_QUERY_TIMEOUT_MS", "1500"); // lock_timeout = 500 ms
    try {
      await externo.query("begin");
      await externo.query("select revisao from plataforma.workspaces where workspace_id = $1 for update", [ws]);
      const { medicoes, aoMedir } = coletor();
      const r = await executar(ws, (state) => updateTask(state, PROPRIETARIO, primeiraTarefa(state, lista).id, { title: "Não chega" }), { aoMedir });
      expect(r).toEqual({ ok: false, conflito: true, error: "Outra alteração entrou antes desta. Tente de novo." });
      expect(medicoes[0]).toMatchObject({ desfecho: "conflito" });
    } finally {
      vi.unstubAllEnvs();
      vi.stubEnv("CACHE_DO_ESPACO", "on");
      await externo.query("rollback").catch(() => undefined);
      externo.release();
    }
    expect(cacheDoEspaco().consultar(ws).entrada).toBe(guardada);
    expect(await revisaoDe(ws)).toBe(revisaoAntes);
  });

  it("um escritor de outro processo (revisão maior): a leitura condicional devolve as linhas e a operação roda sobre o registro novo", async () => {
    const ws = await novo("externo");
    const guardada = await povoar(ws);
    const alvo = primeiraTarefa(guardada.estado.state, lista).id;
    await pool().query(
      `update plataforma.registros set dados = jsonb_set(dados, '{title}', '"EDITADO POR FORA"') where workspace_id = $1 and colecao = 'tasks' and id = $2`,
      [ws, alvo],
    );
    await pool().query("update plataforma.workspaces set revisao = revisao + 1 where workspace_id = $1", [ws]);
    const { medicoes, aoMedir } = coletor();
    let visto: string | undefined;

    const r = await executar(
      ws,
      (state) => {
        visto = state.tasks.find((t) => t.id === alvo)!.title;
        return ok(visto);
      },
      { aoMedir },
    );

    expect(r.ok).toBe(true);
    expect(visto).toBe("EDITADO POR FORA");
    expect(medicoes[0]).toMatchObject({ cache: "miss", idasEVoltas: 2 });
    expect(medicoes[0]!.linhasLidas).toBeGreaterThan(100);
    // A gravação em cima do estado velho não pode sobrar na entrada: a que ficou é de uma revisão que já passou.
    const { entrada } = cacheDoEspaco().consultar(ws);
    if (entrada) expect(entrada.revisao).toBe(await revisaoDe(ws));
  });

  it("regime otimista não usa a leitura condicional e invalida a entrada depois do commit", async () => {
    const ws = await novo("otimista");
    await povoar(ws);
    const { medicoes, aoMedir } = coletor();

    const r = await executar(ws, (state) => updateTask(state, PROPRIETARIO, primeiraTarefa(state, lista).id, { title: "Otimista" }), { aoMedir, regime: "otimista" });

    expect(r.ok).toBe(true);
    expect(medicoes[0]).toMatchObject({ regime: "otimista", cache: "desligado" });
    expect(medicoes[0]!.linhasLidas).toBeGreaterThan(100);
    expect(cacheDoEspaco().consultar(ws).entrada).toBeUndefined();
  });

  it("com aoConfirmar o fim segue instrução por instrução: grava e invalida a entrada", async () => {
    const ws = await novo("confirmar");
    await povoar(ws);
    const { medicoes, aoMedir } = coletor();

    const r = await executar(ws, (state) => updateTask(state, PROPRIETARIO, primeiraTarefa(state, lista).id, { title: "Com aoConfirmar" }), {
      aoMedir,
      aoConfirmar: async (cliente) => {
        await cliente.query("select 1");
      },
    });

    expect(r.ok).toBe(true);
    expect(medicoes[0]).toMatchObject({ cache: "hit", idasEVoltas: 5, linhasLidas: 0 });
    expect(cacheDoEspaco().consultar(ws).entrada).toBeUndefined();
  });

  it("semear() invalida a entrada do Espaço", async () => {
    const ws = await novo("semear");
    await povoar(ws);
    expect(cacheDoEspaco().consultar(ws).entrada).toBeDefined();
    const cliente = await pool().connect();
    try {
      await semear(cliente, ws, buildSeed());
    } finally {
      cliente.release();
    }
    expect(cacheDoEspaco().consultar(ws).entrada).toBeUndefined();
  });

  it("a mensagem de entrada: com o cache desligado é a de antes da Fase 18; ligado e com entrada leva a leitura condicional", async () => {
    const ws = await novo("mensagem");
    const entrada = await povoar(ws);
    const enviadas: string[] = [];
    const p = pool();
    const conectar = p.connect.bind(p) as () => Promise<import("pg").PoolClient>;
    const espiao = vi.spyOn(p, "connect").mockImplementation((async () => {
      const cliente = await conectar();
      const consulta = cliente.query.bind(cliente) as (...a: unknown[]) => unknown;
      (cliente as unknown as { query: unknown }).query = (...a: unknown[]) => {
        if (typeof a[0] === "string") enviadas.push(a[0]);
        return consulta(...a);
      };
      return cliente;
    }) as never);
    try {
      vi.stubEnv("CACHE_DO_ESPACO", "off");
      const off = coletor();
      await executar(ws, () => fail("só para ver a mensagem"), { aoMedir: off.aoMedir });
      expect(off.medicoes[0]).toMatchObject({ cache: "desligado", idasEVoltas: 2, desfecho: "recusou" });
      const espaco = literalEntreDolares(ws);
      const mensagemDeAntes = enviadas.find((s) => s.includes("for update"))!;
      expect(semMarca(mensagemDeAntes)).toBe(semMarca(`${inicioDaTransacaoTravada()}; select revisao from plataforma.workspaces where workspace_id = ${espaco} for update; ${sqlDeHidratar(espaco)}`));
      expect(mensagemDeAntes).not.toContain("w.revisao <>");
      // `off` não toca a entrada.
      expect(cacheDoEspaco().consultar(ws).entrada).toBe(entrada);

      enviadas.length = 0;
      vi.stubEnv("CACHE_DO_ESPACO", "on");
      const on = coletor();
      await executar(ws, () => fail("só para ver a mensagem"), { aoMedir: on.aoMedir });
      const mensagemNova = enviadas.find((s) => s.includes("for update"))!;
      expect(semMarca(mensagemNova)).toBe(semMarca(`${inicioDaTransacaoTravada()}; select revisao from plataforma.workspaces where workspace_id = ${espaco} for update; ${sqlDeHidratarSeMudou(espaco, entrada.revisao)}`));
      expect(mensagemNova).toContain(`w.revisao <> ${entrada.revisao}`);
      expect(on.medicoes[0]).toMatchObject({ cache: "hit", idasEVoltas: 2, linhasLidas: 0 });
    } finally {
      espiao.mockRestore();
    }
  });
});
