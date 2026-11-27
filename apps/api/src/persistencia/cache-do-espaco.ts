/**
 * O cache em processo do Espaço hidratado (Fase 18, 18-03, D-18-11; o passo 2 da Fase 13).
 *
 * Guarda, por Espaço de Trabalho, o `EstadoHidratado` imaculado (o Espaço INTEIRO, sem recorte) com a revisão que ele
 * tinha, e, por Membro, o que `visibilidadePara` calculou para aquela revisão (memo). Quem decide se vale é a revisão
 * do Espaço no banco (`leitura-do-espaco.ts`): a chave é sempre o Espaço da sessão, nunca algo que o pedido traga.
 *
 * O que o torna seguro em produção (T-18-07 a T-18-09):
 *
 * - **Validade (`TTL_DO_CACHE_MS`, 60 s).** Um escritor fora de `executar()` não sobe a revisão; a entrada é relida
 *   depois de 60 s mesmo com a revisão igual.
 * - **Teto por registros.** O processo roda com `MemoryMax=1536M`: o cache soma os registros das entradas e descarta
 *   a MENOS USADA (`consultar` conta como uso); uma entrada que sozinha passa do teto não entra.
 * - **Um voo só por Espaço.** Dois pedidos simultâneos do mesmo Espaço esperam a mesma leitura.
 * - **Imutável para quem lê.** Quem grava recebe uma CÓPIA (18-04); sob `CACHE_DO_ESPACO_CONGELAR=1` (só testes) o
 *   estado guardado é congelado, e uma rota que o mute lança em vez de contaminar as próximas.
 * - Sem temporizador periódico: nada que segure o processo vivo; a validade é conferida na consulta.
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

/** Congela o objeto e tudo que ele alcança, iterativamente (50 mil registros não estouram a pilha). Os `Map` ficam como estão. */
function congelarFundo(raiz: unknown): void {
  const pilha: unknown[] = [raiz];
  while (pilha.length > 0) {
    const atual = pilha.pop();
    if (atual === null || typeof atual !== "object" || Object.isFrozen(atual)) continue;
    Object.freeze(atual);
    for (const valor of Object.values(atual)) {
      if (valor !== null && typeof valor === "object") pilha.push(valor);
    }
  }
}

export interface OpcoesDoCache {
  /** O relógio em ms (padrão `Date.now`); os testes injetam o de `testes/relogio.ts`. */
  readonly agora?: () => number;
  readonly ttlMs?: number;
  readonly maxRegistros?: number;
  readonly congelar?: boolean;
}

export function criarCacheDoEspaco(opcoes: OpcoesDoCache = {}): CacheDoEspaco {
  const agora = opcoes.agora ?? Date.now;
  const ttlMs = opcoes.ttlMs ?? TTL_DO_CACHE_MS;
  const maxRegistros = opcoes.maxRegistros ?? MAX_REGISTROS_DO_CACHE_PADRAO;
  const congelar = opcoes.congelar ?? false;
  /** Em ordem de uso: a primeira chave é a menos usada. */
  const entradas = new Map<string, EntradaDoEspaco>();
  const voando = new Map<string, Promise<unknown>>();
  let registrosGuardados = 0;

  const tirar = (workspaceId: string): void => {
    const entrada = entradas.get(workspaceId);
    if (!entrada) return;
    registrosGuardados -= entrada.registros;
    entradas.delete(workspaceId);
  };

  return {
    consultar(workspaceId) {
      const entrada = entradas.get(workspaceId);
      if (!entrada) return { motivo: "miss" };
      if (agora() - entrada.guardadaEm > ttlMs) {
        tirar(workspaceId);
        return { motivo: "ttl" };
      }
      // Uso: vai para o fim da fila de descarte.
      entradas.delete(workspaceId);
      entradas.set(workspaceId, entrada);
      return { entrada, motivo: "hit" };
    },
    guardar(workspaceId, estado) {
      const existente = entradas.get(workspaceId);
      if (existente && estado.revisao < existente.revisao) return undefined;
      const registros = contarRegistros(estado);
      // A anterior é de uma revisão que já passou: sai de qualquer jeito, caiba a nova ou não.
      tirar(workspaceId);
      if (registros > maxRegistros) return undefined;
      if (congelar) congelarFundo(estado.state);
      const entrada: EntradaDoEspaco = { workspaceId, revisao: estado.revisao, estado, registros, guardadaEm: agora(), porMembro: new Map() };
      entradas.set(workspaceId, entrada);
      registrosGuardados += registros;
      for (const chave of entradas.keys()) {
        if (registrosGuardados <= maxRegistros) break;
        if (chave !== workspaceId) tirar(chave);
      }
      return entrada;
    },
    invalidar(workspaceId) {
      tirar(workspaceId);
    },
    memoDoMembro<T>(entrada: EntradaDoEspaco, chave: string, calcular: () => T): T {
      if (entrada.porMembro.has(chave)) {
        const valor = entrada.porMembro.get(chave) as T;
        entrada.porMembro.delete(chave);
        entrada.porMembro.set(chave, valor);
        return valor;
      }
      const valor = calcular();
      if (entrada.porMembro.size >= MEMOS_POR_ENTRADA) {
        const menosUsada = entrada.porMembro.keys().next();
        if (!menosUsada.done) entrada.porMembro.delete(menosUsada.value);
      }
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

/** O cache do processo. `CACHE_DO_ESPACO_MAX_REGISTROS` sobrepõe o teto; `CACHE_DO_ESPACO_CONGELAR=1` (só testes) congela. */
export function cacheDoEspaco(): CacheDoEspaco {
  if (!singleton) {
    const teto = Number(process.env.CACHE_DO_ESPACO_MAX_REGISTROS);
    singleton = criarCacheDoEspaco({
      congelar: process.env.CACHE_DO_ESPACO_CONGELAR === "1",
      ...(Number.isFinite(teto) && teto > 0 ? { maxRegistros: teto } : {}),
    });
  }
  return singleton;
}
