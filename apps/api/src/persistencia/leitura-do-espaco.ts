/**
 * A LEITURA do Espaço de Trabalho pelo cache por revisão (Fase 18, 18-03, D-18-11).
 *
 * Uma ida ao banco por leitura, com ou sem cache: com um Espaço guardado, a consulta é condicional
 * (`... where w.workspace_id = $1 and w.revisao <> <a guardada>`) e devolve 0 linhas quando nada mudou, e a api usa o
 * `EstadoHidratado` guardado. Quem sobe a revisão (toda gravação de `executar()` e `avancarRevisaoDoEspaco`) faz a
 * leitura seguinte reler o Espaço inteiro. O recorte de um Membro (`visibilidadePara`) parte sempre do estado INTEIRO
 * guardado e é lembrado por `memberId` (memo da entrada), nunca compartilhado entre Membros nem entre Espaços.
 */

import type { PoolClient } from "pg";
import type { DataState } from "@n1/dominio";
import { filtrarOrdens, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { semInativos } from "@n1/dominio/fatias-do-estado";
import type { Id } from "@n1/dominio";
import { maiorIdDe } from "@n1/dominio/operations";
import { cacheDoEspaco, cacheLigado, type EntradaDoEspaco, type MotivoDoCache } from "./cache-do-espaco";
import { estadoDasLinhas, ordensComoObjeto, sqlDeHidratar, type EstadoHidratado, type LinhaDoEspaco } from "./repositorio";

/** O que a leitura mediu: só números e o motivo do cache (D-18-13), nunca conteúdo. */
export interface MedicaoDaLeitura {
  readonly cache: MotivoDoCache;
  readonly idasEVoltas: number;
  readonly sqlMs: number;
  readonly hidratarMs: number;
  readonly visibilidadeMs: number;
  readonly linhasLidas: number;
}

export interface LeituraDoEspaco {
  readonly estado: EstadoHidratado;
  /** A entrada do cache de onde o estado veio (ou onde acabou de ser guardado); ausente com o cache desligado ou grande demais. */
  readonly entrada?: EntradaDoEspaco;
  readonly medicao: MedicaoDaLeitura;
}

/** A carga normal do Membro (Fase 18, D-18-09): o recorte dele sem o que está arquivado ou na lixeira pelo ciclo EFETIVO. */
export interface CargaAtiva {
  readonly estado: DataState;
  /** Os ids de Espaço, Pasta, Lista e Tarefa que saíram. */
  readonly fora: ReadonlySet<Id>;
  /** As ordens do recorte, sem os ids que saíram. */
  readonly ordens: ReturnType<typeof filtrarOrdens>;
}

export interface LeituraDoMembro {
  readonly revisao: number;
  /** O Espaço inteiro (o estado guardado): quem precisa de mais que o recorte lê daqui, sem mutar. */
  readonly inteiro: DataState;
  /** O que o Membro alcança, inativos incluídos: base de `GET /estado/inativos` (o corte de acesso vem antes do de ciclo de vida). */
  readonly visivel: DataState;
  readonly ordens: ReturnType<typeof filtrarOrdens>;
  /** `visivel` sem os inativos: o que `GET /estado` entrega. Calculado uma vez por Membro e lembrado com o recorte. */
  readonly ativo: CargaAtiva;
  readonly sequencia: number;
  readonly entrada?: EntradaDoEspaco;
  readonly medicao: MedicaoDaLeitura;
}

const umaCasa = (ms: number): number => Math.round(ms * 10) / 10;

/**
 * `sqlDeHidratar`, e, com uma revisão guardada, só se o Espaço mudou desde ela. A revisão entra como NÚMERO inteiro
 * escrito no texto (nunca um valor que o pedido traga), e sem ela a consulta é exatamente a de `hidratar()`.
 */
export function sqlDeHidratarSeMudou(workspaceId: string, revisaoEmCache: number | null): string {
  const base = sqlDeHidratar(workspaceId);
  if (revisaoEmCache === null) return base;
  const condicao = `where w.workspace_id = ${workspaceId}`;
  return base.replace(condicao, `${condicao} and w.revisao <> ${Math.trunc(revisaoEmCache)}`);
}

export async function lerEspaco(cliente: PoolClient, workspaceId: string, env: NodeJS.ProcessEnv = process.env): Promise<LeituraDoEspaco> {
  if (!cacheLigado(env)) {
    const inicio = performance.now();
    const linhas = await cliente.query<LinhaDoEspaco>(sqlDeHidratar("$1"), [workspaceId]);
    const sqlMs = umaCasa(performance.now() - inicio);
    const comeco = performance.now();
    const estado = estadoDasLinhas(workspaceId, linhas);
    return {
      estado,
      medicao: { cache: "desligado", idasEVoltas: 1, sqlMs, hidratarMs: umaCasa(performance.now() - comeco), visibilidadeMs: 0, linhasLidas: linhas.rowCount ?? 0 },
    };
  }

  const cache = cacheDoEspaco();
  return cache.unicoVoo(workspaceId, async (): Promise<LeituraDoEspaco> => {
    const { entrada, motivo } = cache.consultar(workspaceId);
    const inicio = performance.now();
    const linhas = await cliente.query<LinhaDoEspaco>(sqlDeHidratarSeMudou("$1", entrada?.revisao ?? null), [workspaceId]);
    const sqlMs = umaCasa(performance.now() - inicio);
    if (entrada && linhas.rowCount === 0) {
      return { estado: entrada.estado, entrada, medicao: { cache: "hit", idasEVoltas: 1, sqlMs, hidratarMs: 0, visibilidadeMs: 0, linhasLidas: 0 } };
    }
    const comeco = performance.now();
    const estado = estadoDasLinhas(workspaceId, linhas);
    const guardada = cache.guardar(workspaceId, estado);
    return {
      estado,
      entrada: guardada,
      medicao: {
        cache: motivo === "ttl" ? "ttl" : "miss",
        idasEVoltas: 1,
        sqlMs,
        hidratarMs: umaCasa(performance.now() - comeco),
        visibilidadeMs: 0,
        linhasLidas: linhas.rowCount ?? 0,
      },
    };
  });
}

interface RecorteDoMembro {
  readonly visivel: DataState;
  readonly ordens: ReturnType<typeof filtrarOrdens>;
  readonly ativo: CargaAtiva;
  readonly sequencia: number;
}

/**
 * D-19-03: o corpo do Doc não viaja em `GET /estado` nem nas ordens da estrutura, nem como id. Uma CÓPIA rasa sem a
 * chave `corposDeDoc`: as ordens vêm do `EstadoHidratado` guardado no cache e nunca são mutadas. Quem lê o corpo é
 * `GET /docs/:docId/corpo` (19-04), sobre `visivel`, que continua com ele.
 */
function semCorposDeDoc(ordens: ReturnType<typeof filtrarOrdens>): ReturnType<typeof filtrarOrdens> {
  const { corposDeDoc: _corpos, ...resto } = ordens;
  return resto;
}

function recorteDe(estado: EstadoHidratado, memberId: string): RecorteDoMembro {
  const { estado: visivel, ocultos } = visibilidadePara(estado.state, memberId);
  const ordens = semCorposDeDoc(filtrarOrdens(ordensComoObjeto(estado.ordem), ocultos));
  // D-18-09: o corte de ciclo de vida roda SOBRE o estado já recortado por acesso (T-18-05), nunca sobre o inteiro.
  const { estado: ativoEstado, fora } = semInativos(visivel);
  return {
    visivel,
    ordens,
    ativo: { estado: ativoEstado, fora, ordens: filtrarOrdens(ordens, fora) },
    sequencia: maiorIdDe(estado.state),
  };
}

/** `lerEspaco` mais o recorte do Membro (memo da entrada por `memberId`). */
export async function lerEspacoParaMembro(
  cliente: PoolClient,
  workspaceId: string,
  memberId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<LeituraDoMembro> {
  const { estado, entrada, medicao } = await lerEspaco(cliente, workspaceId, env);
  const inicio = performance.now();
  let calculou = false;
  const calcular = (): RecorteDoMembro => {
    calculou = true;
    return recorteDe(estado, memberId);
  };
  const recorte = entrada ? cacheDoEspaco().memoDoMembro(entrada, memberId, calcular) : calcular();
  const visibilidadeMs = calculou ? umaCasa(performance.now() - inicio) : 0;
  return {
    revisao: estado.revisao,
    inteiro: estado.state,
    visivel: recorte.visivel,
    ordens: recorte.ordens,
    ativo: recorte.ativo,
    sequencia: recorte.sequencia,
    entrada,
    medicao: { ...medicao, visibilidadeMs },
  };
}
