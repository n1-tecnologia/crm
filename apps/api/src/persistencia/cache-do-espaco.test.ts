/**
 * As propriedades que tornam o cache do Espaço seguro em produção (Fase 18, 18-03, T-18-07 a T-18-09): o teto de
 * memória, a validade, um voo só por Espaço, desligar e a imutabilidade. Sem banco e sem `pool()`.
 */

import { describe, expect, it } from "vitest";
import { cacheLigado, criarCacheDoEspaco, MAX_REGISTROS_DO_CACHE_PADRAO, MEMOS_POR_ENTRADA, TTL_DO_CACHE_MS } from "./cache-do-espaco";
import type { EstadoHidratado } from "./repositorio";
import { relogioFixo } from "../testes/relogio";

/** Um `EstadoHidratado` mínimo com `registros` registros em `tasks` (é o que o teto conta). */
function estadoCom(registros: number, revisao = 1): EstadoHidratado {
  const tasks = Array.from({ length: registros }, (_, i) => ({ id: `tsk_${i}`, title: `Tarefa ${i}`, tags: ["a"] }));
  const original = new Map([["tasks", new Map(tasks.map((t) => [t.id, JSON.stringify(t)]))]]);
  const ordem = new Map([["tasks", new Map(tasks.map((t, i) => [t.id, i]))]]);
  return { state: { tasks } as never, revisao, original, ordem } as unknown as EstadoHidratado;
}

describe("o teto de registros", () => {
  it("teto: com maxRegistros 100, três Espaços de 40 registros deixam só os dois mais recentes", () => {
    const cache = criarCacheDoEspaco({ maxRegistros: 100 });
    cache.guardar("ws_a", estadoCom(40));
    cache.guardar("ws_b", estadoCom(40));
    cache.guardar("ws_c", estadoCom(40));
    expect(cache.consultar("ws_a").motivo).toBe("miss");
    expect(cache.consultar("ws_b").motivo).toBe("hit");
    expect(cache.consultar("ws_c").motivo).toBe("hit");
  });

  it("teto: quem sai é o MENOS USADO, e consultar conta como uso", () => {
    const cache = criarCacheDoEspaco({ maxRegistros: 100 });
    cache.guardar("ws_a", estadoCom(40));
    cache.guardar("ws_b", estadoCom(40));
    cache.consultar("ws_a");
    cache.guardar("ws_c", estadoCom(40));
    expect(cache.consultar("ws_a").motivo).toBe("hit");
    expect(cache.consultar("ws_b").motivo).toBe("miss");
    expect(cache.consultar("ws_c").motivo).toBe("hit");
  });

  it("teto: uma entrada de 150 registros com teto 100 não entra", () => {
    const cache = criarCacheDoEspaco({ maxRegistros: 100 });
    expect(cache.guardar("ws_grande", estadoCom(150))).toBeUndefined();
    expect(cache.consultar("ws_grande").motivo).toBe("miss");
  });

  it("teto: o padrão é 150.000 registros", () => {
    expect(MAX_REGISTROS_DO_CACHE_PADRAO).toBe(150_000);
  });
});

describe("a validade", () => {
  it("validade: aos 59.999 ms é hit; aos 60.001 ms é ttl e a entrada sai", () => {
    const relogio = relogioFixo("2026-11-27T10:00:00.000Z");
    const cache = criarCacheDoEspaco({ agora: () => relogio.agora().getTime() });
    cache.guardar("ws_a", estadoCom(5));
    relogio.avancar(TTL_DO_CACHE_MS - 1);
    expect(cache.consultar("ws_a").motivo).toBe("hit");
    relogio.avancar(2);
    const vencida = cache.consultar("ws_a");
    expect(vencida.motivo).toBe("ttl");
    expect(vencida.entrada).toBeUndefined();
    expect(cache.consultar("ws_a").motivo).toBe("miss");
  });

  it("validade: o TTL é de 60 s", () => {
    expect(TTL_DO_CACHE_MS).toBe(60_000);
  });

  it("validade: guardar com revisão menor que a guardada não troca a entrada", () => {
    const cache = criarCacheDoEspaco();
    const nova = cache.guardar("ws_a", estadoCom(5, 9));
    expect(cache.guardar("ws_a", estadoCom(5, 8))).toBeUndefined();
    expect(cache.consultar("ws_a").entrada).toBe(nova);
    expect(cache.consultar("ws_a").entrada?.revisao).toBe(9);
    // A revisão igual ou maior troca.
    const maior = cache.guardar("ws_a", estadoCom(5, 10));
    expect(cache.consultar("ws_a").entrada).toBe(maior);
  });
});

describe("um voo só por Espaço", () => {
  it("um voo só: duas chamadas simultâneas chamam fazer uma vez e recebem o mesmo resultado", async () => {
    const cache = criarCacheDoEspaco();
    let chamadas = 0;
    let liberar!: (v: number) => void;
    const fazer = () => {
      chamadas += 1;
      return new Promise<number>((resolve) => {
        liberar = resolve;
      });
    };
    const p1 = cache.unicoVoo("ws_a", fazer);
    const p2 = cache.unicoVoo("ws_a", fazer);
    liberar(42);
    expect(await Promise.all([p1, p2])).toEqual([42, 42]);
    expect(chamadas).toBe(1);
    // Terminado o voo, o pedido seguinte voa de novo.
    expect(await cache.unicoVoo("ws_a", async () => 7)).toBe(7);
  });

  it("um voo só: Espaços diferentes não se esperam", async () => {
    const cache = criarCacheDoEspaco();
    const [a, b] = await Promise.all([cache.unicoVoo("ws_a", async () => "a"), cache.unicoVoo("ws_b", async () => "b")]);
    expect([a, b]).toEqual(["a", "b"]);
  });

  it("um voo só: uma falha rejeita as duas e não deixa promessa presa (a terceira chama fazer de novo)", async () => {
    const cache = criarCacheDoEspaco();
    let chamadas = 0;
    const falha = async () => {
      chamadas += 1;
      throw new Error("banco caiu");
    };
    const resultados = await Promise.allSettled([cache.unicoVoo("ws_a", falha), cache.unicoVoo("ws_a", falha)]);
    expect(resultados.map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(chamadas).toBe(1);
    expect(await cache.unicoVoo("ws_a", async () => "voltou")).toBe("voltou");
  });
});

describe("a memória por Membro", () => {
  it("memoDoMembro: calcula uma vez por chave e entrada; uma entrada nova (revisão nova) calcula de novo", () => {
    const cache = criarCacheDoEspaco();
    const entrada = cache.guardar("ws_a", estadoCom(3, 1))!;
    let chamadas = 0;
    const calcular = () => ({ n: (chamadas += 1) });
    const um = cache.memoDoMembro(entrada, "mem_a", calcular);
    expect(cache.memoDoMembro(entrada, "mem_a", calcular)).toBe(um);
    expect(chamadas).toBe(1);
    expect(cache.memoDoMembro(entrada, "mem_b", calcular)).not.toBe(um);
    expect(chamadas).toBe(2);
    const nova = cache.guardar("ws_a", estadoCom(3, 2))!;
    expect(cache.memoDoMembro(nova, "mem_a", calcular)).not.toBe(um);
    expect(chamadas).toBe(3);
  });

  it("memoDoMembro: a 65ª chave numa entrada tira a MENOS USADA", () => {
    expect(MEMOS_POR_ENTRADA).toBe(64);
    const cache = criarCacheDoEspaco();
    const entrada = cache.guardar("ws_a", estadoCom(3))!;
    const chamadas = new Map<string, number>();
    const memo = (chave: string) =>
      cache.memoDoMembro(entrada, chave, () => {
        chamadas.set(chave, (chamadas.get(chave) ?? 0) + 1);
        return chave;
      });
    for (let i = 0; i < MEMOS_POR_ENTRADA; i += 1) memo(`k${i}`);
    memo("k0"); // k0 foi usada de novo: k1 passa a ser a menos usada.
    memo(`k${MEMOS_POR_ENTRADA}`);
    expect(entrada.porMembro.size).toBe(MEMOS_POR_ENTRADA);
    memo("k0");
    expect(chamadas.get("k0")).toBe(1);
    memo("k1");
    expect(chamadas.get("k1")).toBe(2);
  });
});

describe("desligado", () => {
  it("desligado: CACHE_DO_ESPACO=off desliga; sem a variável (ou com qualquer outro valor) liga", () => {
    expect(cacheLigado({ CACHE_DO_ESPACO: "off" })).toBe(false);
    expect(cacheLigado({})).toBe(true);
    expect(cacheLigado({ CACHE_DO_ESPACO: "on" })).toBe(true);
  });
});

describe("congelado", () => {
  it("congelado: com congelar, mutar o estado guardado lança TypeError (a rota que o muta contaminaria as próximas)", () => {
    const cache = criarCacheDoEspaco({ congelar: true });
    const entrada = cache.guardar("ws_a", estadoCom(3))!;
    const state = entrada.estado.state as unknown as { tasks: Array<{ title: string; tags: string[] }> };
    expect(() => {
      state.tasks[0]!.title = "mutada";
    }).toThrow(TypeError);
    expect(() => {
      state.tasks[0]!.tags.push("b");
    }).toThrow(TypeError);
    expect(() => {
      state.tasks.push({ title: "nova", tags: [] });
    }).toThrow(TypeError);
  });

  it("congelado: sem congelar o estado guardado segue mutável (o custo é só dos testes)", () => {
    const cache = criarCacheDoEspaco();
    const entrada = cache.guardar("ws_a", estadoCom(3))!;
    const state = entrada.estado.state as unknown as { tasks: Array<{ title: string }> };
    expect(() => {
      state.tasks[0]!.title = "mutada";
    }).not.toThrow();
  });

  it("congelado: congela 50 mil registros sem estourar a pilha", () => {
    const cache = criarCacheDoEspaco({ congelar: true, maxRegistros: 100_000 });
    const entrada = cache.guardar("ws_grande", estadoCom(50_000));
    expect(entrada).toBeDefined();
    expect(Object.isFrozen((entrada!.estado.state as unknown as { tasks: unknown[] }).tasks)).toBe(true);
  });
});
