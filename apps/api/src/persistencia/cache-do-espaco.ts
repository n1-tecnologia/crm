/**
 * O cache em processo do Espaço hidratado (Fase 18, 18-03, D-18-11; o passo 2 da Fase 13).
 *
 * Guarda, por Espaço de Trabalho, o `EstadoHidratado` imaculado (o Espaço INTEIRO, sem recorte) com a revisão que ele
 * tinha, e, por Membro, o que `visibilidadePara` calculou para aquela revisão (memo). Quem decide se vale é a revisão
 * do Espaço no banco (`leitura-do-espaco.ts`): a chave é sempre o Espaço da sessão, nunca algo que o pedido traga.
 */

import type { EstadoHidratado } from "./repositorio";

export type MotivoDoCache = "hit" | "miss" | "ttl" | "desligado";

export const TTL_DO_CACHE_MS = 60_000;
export const MAX_REGISTROS_DO_CACHE_PADRAO = 150_000;
export const MEMOS_POR_ENTRADA = 64;

/** `CACHE_DO_ESPACO=off` desliga tudo (leitura direta, como antes da Fase 18). Lido a cada uso. */
export function cacheLigado(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CACHE_DO_ESPACO !== "off";
}

export interface EntradaDoEspaco {
  readonly workspaceId: string;
  readonly revisao: number;
  readonly estado: EstadoHidratado;
  /** Quantos registros o Espaço tem (a soma das coleções de `original`): é o que o teto de memória conta. */
  readonly registros: number;
  readonly guardadaEm: number;
  /** A memória por Membro (a chave é o `memberId`, ou ele com um sufixo `\u0000<nome>`). */
  readonly porMembro: Map<string, unknown>;
}

export interface CacheDoEspaco {
  consultar(workspaceId: string): { entrada?: EntradaDoEspaco; motivo: MotivoDoCache };
  guardar(workspaceId: string, estado: EstadoHidratado): EntradaDoEspaco | undefined;
  invalidar(workspaceId: string): void;
  memoDoMembro<T>(entrada: EntradaDoEspaco, chave: string, calcular: () => T): T;
  unicoVoo<T>(workspaceId: string, fazer: () => Promise<T>): Promise<T>;
}

function contarRegistros(estado: EstadoHidratado): number {
  let total = 0;
  for (const daColecao of estado.original.values()) total += daColecao.size;
  return total;
}

export interface OpcoesDoCache {
  readonly agora?: () => number;
  readonly ttlMs?: number;
  readonly maxRegistros?: number;
  readonly congelar?: boolean;
}

export function criarCacheDoEspaco(opcoes: OpcoesDoCache = {}): CacheDoEspaco {
  const agora = opcoes.agora ?? Date.now;
  const entradas = new Map<string, EntradaDoEspaco>();
  const voando = new Map<string, Promise<unknown>>();

  return {
    consultar(workspaceId) {
      const entrada = entradas.get(workspaceId);
      return entrada ? { entrada, motivo: "hit" } : { motivo: "miss" };
    },
    guardar(workspaceId, estado) {
      const entrada: EntradaDoEspaco = {
        workspaceId,
        revisao: estado.revisao,
        estado,
        registros: contarRegistros(estado),
        guardadaEm: agora(),
        porMembro: new Map(),
      };
      entradas.set(workspaceId, entrada);
      return entrada;
    },
    invalidar(workspaceId) {
      entradas.delete(workspaceId);
    },
    memoDoMembro(entrada, chave, calcular) {
      if (entrada.porMembro.has(chave)) return entrada.porMembro.get(chave) as ReturnType<typeof calcular>;
      const valor = calcular();
      entrada.porMembro.set(chave, valor);
      return valor;
    },
    unicoVoo<T>(workspaceId: string, fazer: () => Promise<T>): Promise<T> {
      const existente = voando.get(workspaceId);
      if (existente) return existente as Promise<T>;
      const promessa = fazer().finally(() => {
        if (voando.get(workspaceId) === promessa) voando.delete(workspaceId);
      });
      voando.set(workspaceId, promessa);
      return promessa;
    },
  };
}

let singleton: CacheDoEspaco | undefined;

/** O cache do processo. */
export function cacheDoEspaco(): CacheDoEspaco {
  return (singleton ??= criarCacheDoEspaco());
}
