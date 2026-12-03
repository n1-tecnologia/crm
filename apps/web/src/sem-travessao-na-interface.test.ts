/**
 * Fechamento · Frente D (U-064, a varredura final de redação), a sentinela do texto de interface: nenhum arquivo de
 * produção da web escreve o travessão ("—") nem o plural de máquina ("Tarefa(s)", "Concessão(ões)") num texto que a
 * tela pode mostrar. A regra é das Leis de redação (texto em pt-BR, sem travessão), e as Frentes D1 a D5 limparam o
 * src inteiro; daqui em diante, quem escrever um volta a ver este teste vermelho.
 *
 * Este teste LÊ o código-fonte (sem banco, sem navegador), como `sem-crm-antigo.test.ts`, mas pela árvore do
 * compilador do TypeScript, e não por regex no arquivo cru: só conta o que é TEXTO (o literal de string, o pedaço de
 * um template e o texto JSX). Ficam de fora, de propósito:
 *  - os comentários (não são nós da árvore: o travessão de um comentário não vai à tela);
 *  - os argumentos de `console.*` (o log é de quem desenvolve);
 *  - o `String.raw` (o fonte de uma regex, como as do sanitizador em `features/shell/texto-do-dominio.ts`);
 *  - o caminho de um `import`/`export`;
 *  - os testes (`*.test.ts`, `*.test.tsx`) e as declarações de tipo (`*.d.ts`).
 *
 * O plural de máquina é o parêntese de flexão GRUDADO na palavra: "(s)", "(es)", "(is)", "(ns)", "(ões)", "(ais)", e da
 * mesma família "(ães)" e "(m)" ("já estava(m)"). Conta também quando ele abre o texto, porque aí a palavra veio de
 * fora (`${rotulo}(s)`, `nome + "(s)"`). A palavra concorda pela contagem da casca (`contagem`, `concordar`,
 * `useFormat().contagem`); o texto do domínio que traz a marca passa por `limparTextoDoDominio`.
 *
 * O caso legítimo que sobra é o texto que NUNCA vai à tela: o valor interno comparado. Ele entra em `EXCECOES`, com o
 * arquivo, o literal e o motivo; a lista só encolhe (uma exceção que não acha mais o seu literal derruba o teste).
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const RAIZ = fileURLToPath(new URL(".", import.meta.url));

const TRAVESSAO = /—/u;
const PLURAL_DE_MAQUINA = /(?:^|\p{L})\((?:s|es|is|ns|ões|ães|ais|m)\)/u;

interface Excecao {
  /** O arquivo, relativo a `src/`. */
  readonly arquivo: string;
  /** O literal inteiro, exatamente como o compilador o lê. */
  readonly literal: string;
  /** Quantas vezes ele aparece no arquivo. */
  readonly vezes: number;
  readonly motivo: string;
}

/** Os textos que contêm a marca e não vão à tela. A lista só encolhe. */
const EXCECOES: readonly Excecao[] = [
  {
    arquivo: "design/lado-do-registro.ts",
    literal: "—",
    vezes: 1,
    motivo:
      "O travessão que o DOMÍNIO grava no lugar do valor que falta (`?? \"—\"` em operations/tasks.ts, ferramentas/flows.ts e members.ts): `ladoSemValor` o compara para dizer «vazio».",
  },
  {
    arquivo: "features/tarefa-publica/tarefa-publica.tsx",
    literal: "—",
    vezes: 1,
    motivo:
      "O travessão que a projeção pública do domínio escreve no valor que falta (packages/dominio/src/tarefa-publica.ts): `ehVazio` o compara para dizer «sem nome».",
  },
];

interface Texto {
  readonly linha: number;
  readonly valor: string;
}

function ehChamadaDoConsole(no: ts.Node): boolean {
  return (
    ts.isCallExpression(no) &&
    ts.isPropertyAccessExpression(no.expression) &&
    ts.isIdentifier(no.expression.expression) &&
    no.expression.expression.text === "console"
  );
}

function foraDaInterface(no: ts.Node): boolean {
  for (let pai = no.parent; pai; pai = pai.parent) {
    if (ehChamadaDoConsole(pai)) return true;
    if (ts.isTaggedTemplateExpression(pai) && pai.tag.getText() === "String.raw") return true;
    if ((ts.isImportDeclaration(pai) || ts.isExportDeclaration(pai)) && pai.moduleSpecifier !== undefined) return true;
  }
  return false;
}

/** Todo texto de um arquivo que pode chegar à tela: literal de string, pedaço de template e texto JSX. */
function textosDaInterface(arquivo: string, fonte: string): Texto[] {
  const tipo = arquivo.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const raiz = ts.createSourceFile(arquivo, fonte, ts.ScriptTarget.Latest, true, tipo);
  const textos: Texto[] = [];
  const visitar = (no: ts.Node): void => {
    const ehTexto =
      ts.isStringLiteral(no) ||
      ts.isNoSubstitutionTemplateLiteral(no) ||
      ts.isTemplateHead(no) ||
      ts.isTemplateMiddle(no) ||
      ts.isTemplateTail(no) ||
      ts.isJsxText(no);
    if (ehTexto && !foraDaInterface(no)) {
      textos.push({ linha: raiz.getLineAndCharacterOfPosition(no.getStart(raiz)).line + 1, valor: no.text });
    }
    ts.forEachChild(no, visitar);
  };
  visitar(raiz);
  return textos;
}

const comMarca = (valor: string): boolean => TRAVESSAO.test(valor) || PLURAL_DE_MAQUINA.test(valor);

function ehDeProducao(nome: string): boolean {
  return /\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome) && !nome.endsWith(".d.ts");
}

function arquivosDeProducao(pasta: string): string[] {
  const achados: string[] = [];
  for (const entrada of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, entrada.name);
    if (entrada.isDirectory()) achados.push(...arquivosDeProducao(caminho));
    else if (ehDeProducao(entrada.name)) achados.push(caminho);
  }
  return achados;
}

describe("Frente D (U-064): sem travessão nem plural de máquina no texto da interface", () => {
  const producao = arquivosDeProducao(RAIZ).map((caminho) => ({
    arquivo: relative(RAIZ, caminho).split(sep).join("/"),
    fonte: readFileSync(caminho, "utf8"),
  }));
  const marcados = producao.flatMap(({ arquivo, fonte }) =>
    textosDaInterface(arquivo, fonte)
      .filter((texto) => comMarca(texto.valor))
      .map((texto) => ({ arquivo, ...texto })),
  );

  it("a leitura achou os arquivos de produção e os textos deles (o teste não passa por não ver nada)", () => {
    expect(producao.length).toBeGreaterThan(400);
    const nomes = producao.map((f) => f.arquivo);
    expect(nomes).toContain("features/shell/app-shell.tsx");
    expect(nomes).toContain("app/(shell)/configuracoes/auditoria/page.tsx");
    expect(nomes.some((nome) => /\.test\.tsx?$/.test(nome))).toBe(false);
    // O literal que a casca tem de manter (o atalho "Meus negócios", de `?meus=1`) é lido como texto.
    const daCasca = producao.find((f) => f.arquivo === "features/shell/app-shell.tsx");
    expect(textosDaInterface("app-shell.tsx", daCasca?.fonte ?? "").some((t) => t.valor === "Meus negócios")).toBe(true);
  });

  it("o leitor pega o literal, o template e o texto JSX, e deixa de fora o comentário, o console e o String.raw", () => {
    const fonte = [
      'const a = "Fim — começo";',
      "const b = `${n} Tarefa(s)`;",
      "const c = `${rotulo}(ões)`;",
      "const d = <p>Concessão(ões) — à vista</p>;",
      "// um comentário com — e Tarefa(s)",
      "/* outro — comentário */",
      'console.warn("aviso — de quem desenvolve", `Item(ns)`);',
      "const e = String.raw`\\d(s)—`;",
      'import x from "./tarefa(s)";',
      'const f = "Tarefas (e Subtarefas) sem marca";',
    ].join("\n");
    const achados = textosDaInterface("prova.tsx", fonte).filter((t) => comMarca(t.valor));
    expect(achados.map((t) => t.linha)).toEqual([1, 2, 3, 4]);
  });

  it("nenhum texto de produção tem travessão ou plural de máquina, fora das exceções justificadas", () => {
    const fora = marcados.filter((m) => !EXCECOES.some((e) => e.arquivo === m.arquivo && e.literal === m.valor));
    expect(
      fora.map((m) => `${m.arquivo}:${m.linha} «${m.valor.trim()}»`),
      "Texto de interface sem travessão (troque por vírgula, dois-pontos, ponto ou ·) e sem plural de máquina (use `contagem`, `concordar` ou `fmt.contagem` da casca; o texto do domínio passa por `limparTextoDoDominio`). Valor interno que nunca vai à tela entra em EXCECOES, com o motivo.",
    ).toEqual([]);
  });

  it("cada exceção ainda acha o seu literal, nas vezes que diz (a lista só encolhe)", () => {
    for (const excecao of EXCECOES) {
      const vezes = marcados.filter((m) => m.arquivo === excecao.arquivo && m.valor === excecao.literal).length;
      expect(vezes, `${excecao.arquivo} «${excecao.literal}»: ${excecao.motivo}`).toBe(excecao.vezes);
      expect(excecao.motivo.length).toBeGreaterThan(40);
    }
  });
});
