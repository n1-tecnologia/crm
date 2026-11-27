/**
 * Quem escreve em `plataforma.registros` (Fase 18, D-18-11).
 *
 * O cache por revisão de `GET /estado` (18-03/18-04) só enxerga uma escrita que sobe a revisão do Espaço de Trabalho, e a
 * revisão sobe dentro de `executar()`. Uma escrita direta em `plataforma.registros` por qualquer outro caminho deixaria o
 * cache servindo o estado velho até o TTL. Por isso a lista dos escritores é FECHADA: este teste lê o código-fonte de
 * `apps/api/src` e falha, com arquivo e linha, se um arquivo de produção fora de `ESCRITORES_PERMITIDOS` escreve na tabela
 * (`insert into`, `update` ou `delete from`, em qualquer quebra de linha).
 *
 * Sem banco. Comentários de `//`, `/*` e ` *` não contam (a prosa pode citar o SQL). `plataforma.registros_crm_antigo` e as
 * outras tabelas de nome parecido não casam: o padrão termina em fronteira de palavra e `_` é parte da palavra.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Os arquivos de produção que escrevem em `plataforma.registros`, e por que cada um pode. */
export const ESCRITORES_PERMITIDOS: Readonly<Record<string, string>> = {
  "persistencia/repositorio.ts":
    "`gravar`/`sqlsDoPlano` rodam dentro de `executar()`, que sobe a revisão; `semear` só escreve Espaço vazio e invalida o cache em 18-04",
  "testes/banco-crm.ts": "harness de teste; os testes rodam com `CACHE_DO_ESPACO=off` por padrão (18-03)",
  "migracao-crm/guardar.ts": "script temporário do corte de 2026-11-07; não sobe a revisão: o TTL de 60 s do cache cobre",
};

/** `insert into`, `update` ou `delete from` seguidos de `plataforma.registros` (e só dela), com qualquer espaço ou quebra no meio. */
const ESCRITA = /\b(?:insert\s+into|update|delete\s+from)\s+plataforma\.registros\b/gi;

interface Arquivo {
  /** Caminho relativo a `apps/api/src`, com `/`. */
  readonly caminho: string;
  readonly texto: string;
}

/** O texto com as linhas de comentário trocadas por linhas vazias (o número das linhas não muda). */
function semComentarios(texto: string): string {
  return texto
    .split("\n")
    .map((linha) => (/^\s*(\/\/|\/\*|\*)/.test(linha) ? "" : linha))
    .join("\n");
}

/** `arquivo:linha` de toda escrita em `plataforma.registros` fora de `permitidos`. Pura: o teste a alimenta com texto em memória. */
export function escritoresDe(arquivos: readonly Arquivo[], permitidos: Readonly<Record<string, string>> = ESCRITORES_PERMITIDOS): string[] {
  const achados: string[] = [];
  for (const { caminho, texto } of arquivos) {
    if (caminho in permitidos) continue;
    const codigo = semComentarios(texto);
    for (const achado of codigo.matchAll(ESCRITA)) {
      const linha = codigo.slice(0, achado.index).split("\n").length;
      achados.push(`${caminho}:${linha} — ${achado[0].replace(/\s+/g, " ")}`);
    }
  }
  return achados;
}

const RAIZ = fileURLToPath(new URL("..", import.meta.url));

function arquivosDeProducao(pasta: string): string[] {
  const achados: string[] = [];
  for (const entrada of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, entrada.name);
    if (entrada.isDirectory()) achados.push(...arquivosDeProducao(caminho));
    else if (entrada.name.endsWith(".ts") && !entrada.name.endsWith(".test.ts")) achados.push(caminho);
  }
  return achados;
}

const ARQUIVOS: readonly Arquivo[] = arquivosDeProducao(RAIZ).map((caminho) => ({
  caminho: relative(RAIZ, caminho).split(sep).join("/"),
  texto: readFileSync(caminho, "utf8"),
}));

describe("quem escreve em plataforma.registros (D-18-11)", () => {
  it("a leitura do código-fonte achou os arquivos, e cada escritor permitido existe e escreve de verdade (a lista não apodrece)", () => {
    expect(ARQUIVOS.length).toBeGreaterThan(50);
    for (const caminho of Object.keys(ESCRITORES_PERMITIDOS)) {
      const arquivo = ARQUIVOS.find((a) => a.caminho === caminho);
      expect(arquivo, `${caminho} sumiu — a lista ESCRITORES_PERMITIDOS está desatualizada`).toBeDefined();
      expect(escritoresDe([arquivo!], {}), `${caminho} já não escreve em plataforma.registros: tire-o da lista`).not.toHaveLength(0);
    }
  });

  it("nenhum arquivo de produção fora da lista escreve em plataforma.registros", () => {
    const violacoes = escritoresDe(ARQUIVOS);
    expect(
      violacoes,
      `escreve em plataforma.registros sem passar por executar(): o cache por revisão (Fase 18) não vê esta escrita — suba a revisão (\`avancarRevisaoDoEspaco\`) ou registre o motivo em ESCRITORES_PERMITIDOS:\n${violacoes.join("\n")}`,
    ).toEqual([]);
  });

  it("a guarda morde: uma escrita plantada num caminho fictício é acusada, com arquivo e linha", () => {
    const plantadas: Arquivo[] = [
      { caminho: "servicos/ficticio.ts", texto: "const a = 1;\nawait c.query(`delete from plataforma.registros where workspace_id = $1`);\n" },
      { caminho: "servicos/ficticio-2.ts", texto: "await c.query(`INSERT   INTO\n   plataforma.registros (workspace_id) values ($1)`);" },
      { caminho: "servicos/ficticio-3.ts", texto: "await c.query('update plataforma.registros set dados = $1');" },
    ];
    expect(escritoresDe(plantadas)).toEqual([
      "servicos/ficticio.ts:2 — delete from plataforma.registros",
      "servicos/ficticio-2.ts:1 — INSERT INTO plataforma.registros",
      "servicos/ficticio-3.ts:1 — update plataforma.registros",
    ]);
  });

  it("a guarda não acusa o que não é escrita nela: comentário, leitura e tabelas de nome parecido", () => {
    const inocentes: Arquivo[] = [
      { caminho: "a.ts", texto: "// delete from plataforma.registros é o que o corte fazia\n/* update plataforma.registros */\n * insert into plataforma.registros\n" },
      { caminho: "b.ts", texto: "select dados from plataforma.registros where workspace_id = $1" },
      { caminho: "c.ts", texto: "insert into plataforma.registros_crm_antigo (workspace_id) values ($1)" },
    ];
    expect(escritoresDe(inocentes)).toEqual([]);
  });

  it("um escritor permitido deixa de ser acusado", () => {
    const texto = "delete from plataforma.registros where workspace_id = $1";
    expect(escritoresDe([{ caminho: "persistencia/repositorio.ts", texto }])).toEqual([]);
    expect(escritoresDe([{ caminho: "persistencia/outro.ts", texto }])).toHaveLength(1);
  });
});
