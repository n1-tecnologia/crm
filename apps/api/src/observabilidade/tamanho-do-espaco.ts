/**
 * A composição de um Espaço de Trabalho, SÓ LEITURA (Fase 18, D-18-13): quantas Tarefas, Listas, Pastas e Espaços
 * estão ativos, arquivados e na lixeira; quantas Tarefas e quantos bytes por Lista; quanto da Atividade é de Tarefa; e o
 * peso de `links` e `files`. É o número que falta para saber quanto a carga de `GET /estado` encolhe ao tirar os
 * arquivados dela (D-18-09; Risco 2 da pesquisa).
 *
 * Tudo roda numa transação `begin transaction read only` (o Postgres recusa escrita) fechada com `rollback`. A saída
 * só tem números e ids de Lista: nunca título, descrição, nome, e-mail nem valor, porque o dono a cola numa conversa (T-18-02).
 */

import type { PoolClient } from "pg";
import { pool } from "../persistencia/conexao";
import type { TamanhoDoEspaco } from "./medicao-da-gravacao";
import { medirTamanho } from "./medir-gravacao";

/** Um argumento inválido da CLI: sai com código 2 e não abre conexão. */
export class ArgumentoInvalido extends Error {}

export interface ArgumentosDoTamanho {
  readonly workspaceId: string;
  readonly json: boolean;
}

const CONHECIDOS = ["workspace", "json"] as const;

/**
 * Lê os argumentos da CLI. `--workspace=<id>` é OBRIGATÓRIO: não existe Espaço padrão (o dono confere o id que passa).
 * Lança `ArgumentoInvalido` para a chave desconhecida, `--workspace` sem valor ou ausente.
 */
export function lerArgumentosDoTamanho(argv: readonly string[]): ArgumentosDoTamanho {
  let workspaceId: string | undefined;
  let json = false;
  for (const a of argv) {
    const chave = a.startsWith("--") ? a.slice(2).split("=")[0] : undefined;
    if (!chave || !(CONHECIDOS as readonly string[]).includes(chave)) throw new ArgumentoInvalido(`argumento desconhecido: ${a}`);
    if (chave === "json") {
      if (a.includes("=")) throw new ArgumentoInvalido("--json não leva valor.");
      json = true;
      continue;
    }
    const valor = a.slice(a.indexOf("=") + 1);
    if (!a.includes("=") || valor.trim() === "") throw new ArgumentoInvalido("--workspace precisa de um valor: use --workspace=<id>.");
    workspaceId = valor.trim();
  }
  if (!workspaceId) throw new ArgumentoInvalido("--workspace=<id> é obrigatório: não existe Espaço de Trabalho padrão.");
  return { workspaceId, json };
}

/** Quantos registros de uma coleção estão num ciclo de vida. */
export interface CicloDeVida {
  readonly colecao: string;
  readonly lifecycle: string;
  readonly registros: number;
}

/** Tarefas e bytes (texto do JSON) de uma Lista. */
export interface PesoDaLista {
  readonly listaId: string;
  readonly tarefas: number;
  readonly bytes: number;
}

export interface ComposicaoDoEspaco {
  readonly workspaceId: string;
  /** Registros e bytes por coleção (`medirTamanho`). */
  readonly tamanho: TamanhoDoEspaco;
  /** Tarefas, Listas, Pastas e Espaços por `lifecycle`. */
  readonly ciclos: readonly CicloDeVida[];
  /** Tarefas e bytes por `list_id`, da mais pesada para a mais leve. */
  readonly porLista: readonly PesoDaLista[];
  /** A Atividade de Tarefa contra o total da Atividade. */
  readonly atividade: { readonly deTarefa: number; readonly total: number; readonly bytesDeTarefa: number; readonly bytesTotal: number };
  /** O peso de `links` e `files`. */
  readonly anexos: readonly { readonly colecao: string; readonly registros: number; readonly bytes: number }[];
  /** O banco negou a leitura (`42501`): rode as consultas à mão. */
  readonly recusada?: true;
}

const VAZIA = { deTarefa: 0, total: 0, bytesDeTarefa: 0, bytesTotal: 0 } as const;

/**
 * Mede a composição de `workspaceId`. `cliente` é opcional (os testes passam um, para conferir as instruções); sem ele,
 * abre e solta uma conexão do pool. A transação é SEMPRE `read only` e termina em `rollback`.
 */
export async function medirComposicao(workspaceId: string, cliente?: PoolClient): Promise<ComposicaoDoEspaco> {
  const proprio = cliente === undefined;
  const c = cliente ?? (await pool().connect());
  try {
    await c.query("begin transaction read only");
    try {
      const ciclos = await c.query<{ colecao: string; lifecycle: string; registros: number }>(
        `select colecao, coalesce(dados->>'lifecycle', '(sem)') as lifecycle, count(*)::int as registros
           from plataforma.registros
          where workspace_id = $1 and colecao in ('tasks', 'lists', 'folders', 'spaces')
          group by 1, 2
          order by 1, 2`,
        [workspaceId],
      );
      const porLista = await c.query<{ lista: string | null; tarefas: number; bytes: string }>(
        `select list_id as lista, count(*)::int as tarefas, sum(octet_length(dados::text))::bigint as bytes
           from plataforma.registros
          where workspace_id = $1 and colecao = 'tasks'
          group by 1
          order by sum(octet_length(dados::text)) desc`,
        [workspaceId],
      );
      const atividade = await c.query<{ de_tarefa: number; total: number; bytes_de_tarefa: string | null; bytes_total: string | null }>(
        `select (count(*) filter (where dados->>'objectType' = 'task'))::int as de_tarefa,
                count(*)::int as total,
                (sum(octet_length(dados::text)) filter (where dados->>'objectType' = 'task'))::bigint as bytes_de_tarefa,
                sum(octet_length(dados::text))::bigint as bytes_total
           from plataforma.registros
          where workspace_id = $1 and colecao = 'activity'`,
        [workspaceId],
      );
      const anexos = await c.query<{ colecao: string; registros: number; bytes: string }>(
        `select colecao, count(*)::int as registros, sum(octet_length(dados::text))::bigint as bytes
           from plataforma.registros
          where workspace_id = $1 and colecao in ('links', 'files')
          group by 1
          order by 1`,
        [workspaceId],
      );
      const linhaAtividade = atividade.rows[0];
      return {
        workspaceId,
        tamanho: await medirTamanho(workspaceId),
        ciclos: ciclos.rows.map((r) => ({ colecao: r.colecao, lifecycle: r.lifecycle, registros: r.registros })),
        porLista: porLista.rows.map((r) => ({ listaId: r.lista ?? "(sem Lista)", tarefas: r.tarefas, bytes: Number(r.bytes) })),
        atividade: linhaAtividade
          ? {
              deTarefa: linhaAtividade.de_tarefa,
              total: linhaAtividade.total,
              bytesDeTarefa: Number(linhaAtividade.bytes_de_tarefa ?? 0),
              bytesTotal: Number(linhaAtividade.bytes_total ?? 0),
            }
          : VAZIA,
        anexos: anexos.rows.map((r) => ({ colecao: r.colecao, registros: r.registros, bytes: Number(r.bytes) })),
      };
    } finally {
      await c.query("rollback");
    }
  } catch (erro) {
    if ((erro as { readonly code?: unknown }).code === "42501") {
      return {
        workspaceId,
        tamanho: { porColecao: [], total: { registros: 0, comprimido: 0, texto: 0 }, recusada: true },
        ciclos: [],
        porLista: [],
        atividade: VAZIA,
        anexos: [],
        recusada: true,
      };
    }
    throw erro;
  } finally {
    if (proprio) c.release();
  }
}

const kb = (bytes: number): string => `${(bytes / 1024).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} KB`;
const inteiro = (n: number): string => n.toLocaleString("pt-BR");

/** O relatório em pt-BR: só ids de Lista, nomes de coleção, números e KB com uma casa. Nada do conteúdo dos registros. */
export function formatarComposicao(c: ComposicaoDoEspaco): string {
  if (c.recusada) {
    return [
      `Composição do Espaço ${c.workspaceId}`,
      "O banco recusou a leitura (permissão negada): rode as consultas à mão com o papel dono do banco.",
    ].join("\n");
  }
  const linhas: string[] = [`Composição do Espaço ${c.workspaceId} (só leitura)`, ""];

  linhas.push("Registros e bytes por coleção (texto do JSON):");
  for (const col of c.tamanho.porColecao) linhas.push(`  ${col.colecao}: ${inteiro(col.registros)} registros, ${kb(col.texto)}`);
  linhas.push(`  total: ${inteiro(c.tamanho.total.registros)} registros, ${kb(c.tamanho.total.texto)}`, "");

  linhas.push("Tarefas, Listas, Pastas e Espaços por ciclo de vida:");
  for (const ciclo of c.ciclos) linhas.push(`  ${ciclo.colecao} / ${ciclo.lifecycle}: ${inteiro(ciclo.registros)}`);
  linhas.push("");

  linhas.push("Tarefas e bytes por Lista (da mais pesada para a mais leve):");
  for (const lista of c.porLista) linhas.push(`  ${lista.listaId}: ${inteiro(lista.tarefas)} Tarefas, ${kb(lista.bytes)}`);
  linhas.push("");

  const a = c.atividade;
  const pct = a.total > 0 ? ((a.deTarefa / a.total) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) : "0";
  linhas.push(
    "Atividade:",
    `  de Tarefa: ${inteiro(a.deTarefa)} de ${inteiro(a.total)} registros (${pct}%)`,
    `  bytes: ${kb(a.bytesDeTarefa)} de ${kb(a.bytesTotal)}`,
    "",
  );

  linhas.push("Links e Arquivos:");
  if (c.anexos.length === 0) linhas.push("  (nenhum registro)");
  for (const anexo of c.anexos) linhas.push(`  ${anexo.colecao}: ${inteiro(anexo.registros)} registros, ${kb(anexo.bytes)}`);
  return linhas.join("\n");
}
