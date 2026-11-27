/**
 * Esqueleto (RED do 18-03): os tipos e as funções existem para os testes carregarem, mas nada é guardado.
 */

import type { EstadoHidratado } from "./repositorio";

export type MotivoDoCache = "hit" | "miss" | "ttl" | "desligado";

export const TTL_DO_CACHE_MS = 60_000;
export const MAX_REGISTROS_DO_CACHE_PADRAO = 150_000;
export const MEMOS_POR_ENTRADA = 64;

export function cacheLigado(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CACHE_DO_ESPACO !== "off";
}

export interface EntradaDoEspaco {
  readonly workspaceId: string;
  readonly revisao: number;
  readonly estado: EstadoHidratado;
  readonly registros: number;
  readonly guardadaEm: number;
  readonly porMembro: Map<string, unknown>;
}

export interface CacheDoEspaco {
  consultar(workspaceId: string): { entrada?: EntradaDoEspaco; motivo: MotivoDoCache };
  guardar(workspaceId: string, estado: EstadoHidratado): EntradaDoEspaco | undefined;
  invalidar(workspaceId: string): void;
  memoDoMembro<T>(entrada: EntradaDoEspaco, chave: string, calcular: () => T): T;
  unicoVoo<T>(workspaceId: string, fazer: () => Promise<T>): Promise<T>;
}

export function criarCacheDoEspaco(): CacheDoEspaco {
  return {
    consultar: () => ({ motivo: "miss" }),
    guardar: () => undefined,
    invalidar: () => undefined,
    memoDoMembro: (_entrada, _chave, calcular) => calcular(),
    unicoVoo: (_ws, fazer) => fazer(),
  };
}

let singleton: CacheDoEspaco | undefined;
export function cacheDoEspaco(): CacheDoEspaco {
  return (singleton ??= criarCacheDoEspaco());
}
