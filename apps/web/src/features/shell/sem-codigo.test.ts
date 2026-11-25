/**
 * WP6a — a IA, as Ferramentas e os Painéis não mostram código interno de regra
 * ("(RN-AGE-07)", "(INV-ATV-05)", "(B94)", "(D8)", "(A9.3)") nem a referência
 * de documento e seção da especificação ("(24, 12.1)", "(7.5)"). É o mesmo
 * cuidado da Estrutura (`features/estrutura/sem-codigo-de-regra.test.ts`),
 * aqui com duas metades:
 *
 *  - `semCodigoDeRegra`, que tira o código da frase que CHEGA do domínio (as
 *    recusas da IA e das Ferramentas ainda o carregam) na hora de mostrar;
 *  - a varredura dos `.ts`/`.tsx` destas áreas, sem os comentários (que podem
 *    citar a regra que o código cumpre), para o texto escrito pela tela.
 *
 * Desde a fusão do WP6a com o WP6b, o módulo e este teste moram na casca, e a
 * varredura passa também pelas rotas das Configurações (a Auditoria mostra os
 * Registros de Atividade da IA, das Ferramentas e de Membros).
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { atividadesSemCodigo, motivoSemCodigo, semCodigoDeRegra } from "./sem-codigo";

describe("semCodigoDeRegra", () => {
  it("tira o código de regra entre parênteses, com o espaço antes dele", () => {
    expect(semCodigoDeRegra("O Agente precisa de um Papel (RN-AGE-07).")).toBe("O Agente precisa de um Papel.");
    expect(semCodigoDeRegra("Só a Versão publicada é enviável (INV-ATV-05, INV-COM-01).")).toBe("Só a Versão publicada é enviável.");
    expect(semCodigoDeRegra("Já está concedida (B94).")).toBe("Já está concedida.");
    expect(semCodigoDeRegra("Escolha o Modelo (RN-AGE-06, D8).")).toBe("Escolha o Modelo.");
    expect(semCodigoDeRegra("Sem Ferramenta (A9.3); peça a um Administrador.")).toBe("Sem Ferramenta; peça a um Administrador.");
  });

  it("tira a referência de documento e seção da especificação", () => {
    expect(semCodigoDeRegra("Novo Flow (23, 12.1): nome e Canal.")).toBe("Novo Flow: nome e Canal.");
    expect(semCodigoDeRegra("A Coleção é privada (7.5).")).toBe("A Coleção é privada.");
    expect(semCodigoDeRegra("Duas regras (RN-HAB-02 e RN-HAB-03).")).toBe("Duas regras.");
  });

  it("tira a letra com dois ou três dígitos e as decisões das fases", () => {
    expect(semCodigoDeRegra("Escolhido na criação (C40): entrou como administrador.")).toBe("Escolhido na criação: entrou como administrador.");
    expect(semCodigoDeRegra("Só o Membro que o Agente atende (T13).")).toBe("Só o Membro que o Agente atende.");
    expect(semCodigoDeRegra("O popup só escolhe um Canal (D-15-12).")).toBe("O popup só escolhe um Canal.");
    expect(semCodigoDeRegra("Grupo segue no modelo antigo (F14-D-05).")).toBe("Grupo segue no modelo antigo.");
    expect(semCodigoDeRegra("Duas (C40, RN-GRP-05).")).toBe("Duas.");
  });

  it("guarda o parêntese que é texto: versão, contagem, explicação", () => {
    for (const frase of ["Publicar a v2 (a vigente).", "Agentes (3 itens)", "Restaurar (v4)", "Mínimo de 2 (dois) itens.", "RN-HAB-08 sem parênteses fica", "Vence em (12 dias)", "Parcela (C)", "A Capacidade (1.024)"]) {
      expect(semCodigoDeRegra(frase)).toBe(frase);
    }
  });

  it("o Registro de Atividade perde o código do `detail`, e o registro sem `detail` fica como está", () => {
    const registros = [{ id: "a", detail: "v2 aberta em rascunho a partir da publicada (DO-FLW-03)." }, { id: "b" }];
    expect(atividadesSemCodigo(registros)).toEqual([{ id: "a", detail: "v2 aberta em rascunho a partir da publicada." }, { id: "b" }]);
  });

  it("motivoSemCodigo deixa passar o motivo que não existe", () => {
    expect(motivoSemCodigo(undefined)).toBeUndefined();
    expect(motivoSemCodigo("Na lixeira (RN-FLW-03).")).toBe("Na lixeira.");
  });

  it("Frente D (U-064): é o sanitizador inteiro, então o plural de máquina com número também sai e as aspas curvas ficam", () => {
    // `packages/dominio/src/operations/planning.ts:179`; e a frase de `operations/ia/agentes.ts:202` com um nome entre
    // aspas no lugar de "padrão" (sintético: prova que o nome do usuário não perde o "(B12)").
    expect(atividadesSemCodigo([{ id: "a", detail: "3 Tarefa(s) movida(s) para Sprint 2" }])).toEqual([{ id: "a", detail: "3 Tarefas movidas para Sprint 2" }]);
    expect(semCodigoDeRegra("O Assistente “Ana (B12)” nunca é pausado (INV-AGE-11).")).toBe("O Assistente “Ana (B12)” nunca é pausado.");
  });

  it("Frente D: a `action` do Registro também sai limpa; `before` e `after` (o valor do usuário) ficam; o registro limpo é o mesmo objeto", () => {
    // `packages/dominio/src/operations/ia/agentes.ts:145` (a ação) e um título com "(7.5)" no antes e depois.
    const registro = { id: "a", action: "Agente “Lançador” liberado (RN-AGE-20)", before: "Atualizar o SDK (7.5)", after: "Atualizar o SDK (7.6)" };
    expect(atividadesSemCodigo([registro])).toEqual([{ id: "a", action: "Agente “Lançador” liberado", before: "Atualizar o SDK (7.5)", after: "Atualizar o SDK (7.6)" }]);
    const limpo = { id: "b", action: "Grupo editado", detail: "O grupo no provedor não muda." };
    expect(atividadesSemCodigo([limpo])[0]).toBe(limpo);
  });
});

// ── A varredura do texto escrito pelas telas ───────────────────────────────────────────────────

const PASTAS = [
  "../ia/",
  "../ferramentas/",
  "../paineis/",
  "../../app/(shell)/ia/",
  "../../app/(shell)/ferramentas/",
  "../../app/(shell)/paineis/",
  // Desde a fusão do WP6a com o WP6b: a Auditoria mostra os mesmos Registros de Atividade das fichas da IA.
  "../../app/(shell)/configuracoes/",
].map((pasta) => fileURLToPath(new URL(pasta, import.meta.url)));
const RAIZ_DA_WEB = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * O código de regra e a referência de seção, só quando o parêntese não é uma
 * chamada: `slice(0, 8)` tem uma letra colada antes, "Novo Flow (23, 12.1)" tem
 * um espaço.
 */
const CODIGO = String.raw`(?:(?:RN|INV|DO)-[A-Z]+-\d+[a-z]?|F\d+-D-\d+|D-\d+-\d+|B\d{1,3}[a-z]?|D\d{1,2}|[A-Z]\d{2,3}[a-z]?|[A-Z]\d{1,2}(?:\.\d{1,2})+)`;
const CODIGO_NO_TEXTO = new RegExp(String.raw`(?<![\w$.])\(\s*${CODIGO}(?:\s*(?:,|;| e )\s*[^)]*)?\)`);
const SECAO_NO_TEXTO = /(?<![\w$.])\(\s*\d{1,2}(?:\.\d{1,2})+\s*\)|(?<![\w$.])\(\s*\d{1,2}\s*,\s*\d{1,2}(?:\.\d{1,2})*\s*\)/;

function arquivos(pasta: string): string[] {
  const achados: string[] = [];
  for (const entrada of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, entrada.name);
    if (entrada.isDirectory()) achados.push(...arquivos(caminho));
    else if (/\.tsx?$/.test(entrada.name) && !/\.test\.tsx?$/.test(entrada.name) && entrada.name !== "sem-codigo.ts") achados.push(caminho);
  }
  return achados.sort();
}

/** Troca cada comentário por espaços, guardando as quebras de linha (a mesma regra da Estrutura). */
function semComentarios(codigo: string): string {
  let saida = "";
  let i = 0;
  while (i < codigo.length) {
    const c = codigo[i]!;
    const proximo = codigo[i + 1];
    if (c === "/" && proximo === "*") {
      const fim = codigo.indexOf("*/", i + 2);
      const bloco = fim === -1 ? codigo.slice(i) : codigo.slice(i, fim + 2);
      saida += bloco.replace(/[^\n]/g, " ");
      i += bloco.length;
    } else if (c === "/" && proximo === "/" && codigo[i - 1] !== ":") {
      let fim = codigo.indexOf("\n", i);
      if (fim === -1) fim = codigo.length;
      saida += " ".repeat(fim - i);
      i = fim;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < codigo.length) {
        if (codigo[j] === "\\") j += 2;
        else if (codigo[j] === c) break;
        else if (c !== "`" && codigo[j] === "\n") break;
        else j += 1;
      }
      saida += codigo.slice(i, j + 1);
      i = j + 1;
    } else {
      saida += c;
      i += 1;
    }
  }
  return saida;
}

function linhasComCodigo(codigo: string): number[] {
  return semComentarios(codigo)
    .split("\n")
    .flatMap((linha, indice) => (CODIGO_NO_TEXTO.test(linha) || SECAO_NO_TEXTO.test(linha) ? [indice + 1] : []));
}

describe("a varredura", () => {
  it("acha o código no texto e ignora comentário e chamada de função", () => {
    const codigo = [
      "// (RN-AGE-07) comentário",
      "/* (24, 12.1) bloco */",
      'const a = "Texto (RN-AGE-07).";',
      "const b = itens.slice(0, 8);",
      'const c = "Novo Flow (23, 12.1)";',
      "const d = <p>{/* (B94) */}ok</p>;",
      'const e = "Escolhido na criação (C40): administrador";',
      'const f = "Um Canal só (D-15-12).";',
    ].join("\n");
    expect(linhasComCodigo(codigo)).toEqual([3, 5, 7, 8]);
  });
});

describe("IA, Ferramentas, Painéis e Configurações sem código de regra no texto da tela", () => {
  it("lê as pastas e encontra arquivos", () => {
    for (const pasta of PASTAS) expect(arquivos(pasta).length).toBeGreaterThan(0);
  });

  it("nenhum arquivo escreve (RN-…), (INV-…), (B…), (D…), (C40), (D-15-12) ou (doc, seção) numa frase", () => {
    const achados: string[] = [];
    for (const pasta of PASTAS) {
      for (const arquivo of arquivos(pasta)) {
        for (const linha of linhasComCodigo(readFileSync(arquivo, "utf8"))) achados.push(`${relative(RAIZ_DA_WEB, arquivo)}:${linha}`);
      }
    }
    expect(achados).toEqual([]);
  });
});
