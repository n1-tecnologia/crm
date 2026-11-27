/**
 * Esqueleto (RED do 18-03): lê sempre do banco, sem cache.
 */

import type { PoolClient } from "pg";
import { filtrarOrdens, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { maiorIdDe } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio";
import type { EntradaDoEspaco, MotivoDoCache } from "./cache-do-espaco";
import { estadoDasLinhas, ordensComoObjeto, sqlDeHidratar, type EstadoHidratado, type LinhaDoEspaco } from "./repositorio";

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
  readonly entrada?: EntradaDoEspaco;
  readonly medicao: MedicaoDaLeitura;
}

export interface LeituraDoMembro {
  readonly revisao: number;
  readonly inteiro: DataState;
  readonly visivel: DataState;
  readonly ordens: ReturnType<typeof filtrarOrdens>;
  readonly sequencia: number;
  readonly entrada?: EntradaDoEspaco;
  readonly medicao: MedicaoDaLeitura;
}

export function sqlDeHidratarSeMudou(workspaceId: string, _revisaoEmCache: number | null): string {
  return sqlDeHidratar(workspaceId);
}

export async function lerEspaco(cliente: PoolClient, workspaceId: string, _env: NodeJS.ProcessEnv = process.env): Promise<LeituraDoEspaco> {
  const linhas = await cliente.query<LinhaDoEspaco>(sqlDeHidratar("$1"), [workspaceId]);
  const estado = estadoDasLinhas(workspaceId, linhas);
  return { estado, medicao: { cache: "desligado", idasEVoltas: 1, sqlMs: 0, hidratarMs: 0, visibilidadeMs: 0, linhasLidas: linhas.rowCount ?? 0 } };
}

export async function lerEspacoParaMembro(
  cliente: PoolClient,
  workspaceId: string,
  memberId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<LeituraDoMembro> {
  const { estado, entrada, medicao } = await lerEspaco(cliente, workspaceId, env);
  const { estado: visivel, ocultos } = visibilidadePara(estado.state, memberId);
  return {
    revisao: estado.revisao,
    inteiro: estado.state,
    visivel,
    ordens: filtrarOrdens(ordensComoObjeto(estado.ordem), ocultos),
    sequencia: maiorIdDe(estado.state),
    entrada,
    medicao,
  };
}
