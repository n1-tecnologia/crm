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

import { SINGULARES } from "@n1/dominio";
import type { EstadoHidratado, PlanoDeGravacao } from "./repositorio";

const SINGULARES_DO_DOMINIO = new Set<string>(SINGULARES);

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

/** O que uma gravação confirmada de `executar()` entrega ao cache (18-04): a entrada de onde ela partiu, a revisão nova e o que escreveu. */
export interface GravacaoConfirmada {
  /** A entrada CAPTURADA no começo da gravação (a que serviu de estado à operação). */
  readonly entrada: EntradaDoEspaco;
  /** A revisão que o `update ... returning revisao` devolveu. */
  readonly revisaoNova: number;
  readonly plano: Pick<PlanoDeGravacao, "upserts" | "removidos">;
}

export interface CacheDoEspaco {
  consultar(workspaceId: string): { entrada?: EntradaDoEspaco; motivo: MotivoDoCache };
  guardar(workspaceId: string, estado: EstadoHidratado): EntradaDoEspaco | undefined;
  /**
   * Depois do `commit` de `executar()`: avança a entrada para a revisão nova aplicando o plano ao estado imaculado
   * (nunca o estado que a operação mutou). Só age se a entrada atual ainda é a capturada e a revisão nova é a
   * seguinte; em qualquer outro caso (ou se o plano não se aplica), invalida. Devolve a entrada nova, se ficou.
   */
  aplicarGravacao(workspaceId: string, gravacao: GravacaoConfirmada): EntradaDoEspaco | undefined;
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

/**
 * A entrada seguinte: o estado imaculado com o plano de gravação aplicado, igual ao que `hidratar()` leria do banco.
 *
 * NUNCA muta o que recebe (a entrada antiga pode estar nas mãos de leitores que ainda a usam, e sob
 * `CACHE_DO_ESPACO_CONGELAR` está congelada): o objeto de estado, as coleções tocadas e os mapas de `original` e
 * `ordem` das coleções tocadas são cópias; o resto é compartilhado. Cada registro novo vem de `JSON.parse` do `json`
 * canônico que o plano gravou, a mesma forma que o banco devolve. `undefined` quando o plano não se aplica
 * (remoção de entidade única), e quem chama invalida.
 */
function entradaSeguinte(entrada: EntradaDoEspaco, revisaoNova: number, plano: GravacaoConfirmada["plano"]): EstadoHidratado | undefined {
  const antigo = entrada.estado;
  if (plano.upserts.length === 0 && plano.removidos.length === 0) {
    return { state: antigo.state, revisao: revisaoNova, original: antigo.original, ordem: antigo.ordem };
  }
  if (plano.removidos.some(([colecao]) => SINGULARES_DO_DOMINIO.has(colecao))) return undefined;

  const subidas = new Map<string, Array<PlanoDeGravacao["upserts"][number]>>();
  const quedas = new Map<string, Array<PlanoDeGravacao["removidos"][number]>>();
  for (const u of plano.upserts) (subidas.get(u[0]) ?? subidas.set(u[0], []).get(u[0])!).push(u);
  for (const r of plano.removidos) (quedas.get(r[0]) ?? quedas.set(r[0], []).get(r[0])!).push(r);

  const original = new Map(antigo.original);
  const ordem = new Map(antigo.ordem);
  const estado = { ...(antigo.state as unknown as Record<string, unknown>) };

  for (const colecao of new Set([...subidas.keys(), ...quedas.keys()])) {
    const orig = new Map(original.get(colecao) ?? []);
    const ord = new Map(ordem.get(colecao) ?? []);
    const subir = subidas.get(colecao) ?? [];
    if (SINGULARES_DO_DOMINIO.has(colecao)) {
      for (const [, id, json, o] of subir) {
        orig.set(id, json);
        ord.set(id, o);
        estado[colecao] = JSON.parse(json);
      }
    } else {
      const atuais = estado[colecao];
      const porId = new Map<string, unknown>();
      for (const registro of Array.isArray(atuais) ? atuais : []) porId.set((registro as { id: string }).id, registro);
      for (const [, id] of quedas.get(colecao) ?? []) {
        porId.delete(id);
        orig.delete(id);
        ord.delete(id);
      }
      for (const [, id, json, o] of subir) {
        porId.set(id, JSON.parse(json));
        orig.set(id, json);
        ord.set(id, o);
      }
      // `hidratar()` lê `order by colecao, ordem`: a lista segue a ordem de `ordem`.
      const ids = [...porId.keys()].sort((a, b) => (ord.get(a) ?? 0) - (ord.get(b) ?? 0));
      estado[colecao] = ids.map((id) => porId.get(id));
    }
    // Uma coleção sem registros não deixa linha no banco: `hidratar()` não a põe em `original` nem em `ordem`.
    if (orig.size === 0) {
      original.delete(colecao);
      ordem.delete(colecao);
    } else {
      original.set(colecao, orig);
      ordem.set(colecao, ord);
    }
  }
  return { state: estado as unknown as EstadoHidratado["state"], revisao: revisaoNova, original, ordem };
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

  /** Põe a entrada como a mais usada e descarta as menos usadas (nunca ela) até caber no teto. */
  const inserir = (entrada: EntradaDoEspaco): void => {
    entradas.set(entrada.workspaceId, entrada);
    registrosGuardados += entrada.registros;
    for (const chave of entradas.keys()) {
      if (registrosGuardados <= maxRegistros) break;
      if (chave !== entrada.workspaceId) tirar(chave);
    }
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
      inserir(entrada);
      return entrada;
    },
    aplicarGravacao(workspaceId, { entrada, revisaoNova, plano }) {
      const atual = entradas.get(workspaceId);
      // Outra leitura trocou a entrada, ou a revisão não é a seguinte: o que se tem não é o que a gravação partiu.
      if (atual !== entrada || revisaoNova !== entrada.revisao + 1) {
        tirar(workspaceId);
        return undefined;
      }
      const estado = entradaSeguinte(entrada, revisaoNova, plano);
      tirar(workspaceId);
      if (!estado) return undefined;
      const registros = contarRegistros(estado);
      if (registros > maxRegistros) return undefined;
      if (congelar) congelarFundo(estado.state);
      // `guardadaEm` NÃO é renovado: a validade protege de quem escreve por fora de `executar()`, e uma gravação
      // nossa não diz nada sobre o que eles escreveram desde a leitura.
      const nova: EntradaDoEspaco = { workspaceId, revisao: revisaoNova, estado, registros, guardadaEm: entrada.guardadaEm, porMembro: new Map() };
      inserir(nova);
      return nova;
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
