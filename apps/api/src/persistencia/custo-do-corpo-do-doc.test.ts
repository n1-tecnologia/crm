/**
 * Fase 19, plano 08 (D-19-03, D-19-06) — a medida do custo do corpo do Documento. Sem banco.
 *
 * O corpo mora em `corposDeDoc`, uma coleção de `plataforma.registros` sem migração. A pergunta que o dono precisa
 * responder é se isso pesa: este arquivo mede, num Espaço com 20 Documentos de 100.000 caracteres cada, o que uma gravação
 * de UM corpo escreve (só o registro dele e o do Doc, nenhum outro corpo) e quanto custam `planejarGravacao`,
 * `structuredClone` e `JSON.stringify` do estado inteiro, que `executar()` e o cache pagam a cada gravação. Os tempos vão
 * ao console, sem asserção apertada (a máquina de produção é outra); as asserções são sobre o que NÃO pode crescer: o que
 * se grava e o tamanho da estrutura que viaja a cada carga.
 */

import { describe, expect, it } from "vitest";
import { COLECOES, SINGULARES } from "@n1/dominio/colecoes";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, semInativos } from "@n1/dominio/fatias-do-estado";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio";
import { estadoDasLinhas, planejarGravacao, type LinhaDoEspaco } from "./repositorio";

const AT = "2026-11-27T12:00:00.000Z";
const QUANTOS = 20;
const TAMANHO_DO_CORPO = 100_000;

/** O seed com `QUANTOS` Docs num Espaço, cada um com um corpo de `TAMANHO_DO_CORPO` caracteres. */
function espacoComDocs(): { estado: DataState; membroId: string; ids: string[] } {
  const estado = buildSeed();
  const espaco = estado.spaces.find((s) => !s.isPrivate)!;
  const membroId = estado.workspace.ownerMemberId;
  const ids: string[] = [];
  for (let i = 0; i < QUANTOS; i++) {
    const id = `dcm_cust${String(i).padStart(2, "0")}`;
    ids.push(id);
    estado.docs.push({
      id,
      workspaceId: estado.workspace.id,
      createdBy: { kind: "member", id: membroId },
      createdAt: AT,
      lifecycle: "ativo",
      title: `Documento grande ${i}`,
      parentType: "space",
      parentId: espaco.id,
      order: i,
      updatedAt: AT,
      updatedByMemberId: membroId,
    });
    estado.corposDeDoc.push({ id, text: `Corpo ${i} `.padEnd(TAMANHO_DO_CORPO, "abcdefghij ") });
  }
  return { estado, membroId, ids };
}

/** As linhas de `plataforma.registros` do estado, no formato que `estadoDasLinhas` lê (a revisão é a mesma em todas). */
function linhasDe(estado: DataState): LinhaDoEspaco[] {
  const linhas: LinhaDoEspaco[] = [];
  const bruto = estado as unknown as Record<string, unknown>;
  for (const colecao of COLECOES) {
    (bruto[colecao] as Array<{ id: string }>).forEach((registro, i) => linhas.push({ colecao, id: registro.id, dados: registro, ordem: i, revisao: "5" }));
  }
  for (const colecao of SINGULARES) {
    const dados = bruto[colecao] as { id?: string };
    linhas.push({ colecao, id: dados.id ?? colecao, dados, ordem: 0, revisao: "5" });
  }
  return linhas;
}

const medir = <T>(fn: () => T): { valor: T; ms: number } => {
  const inicio = performance.now();
  const valor = fn();
  return { valor, ms: performance.now() - inicio };
};
const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
const repetir = <T>(vezes: number, fn: () => T): { ultimo: T; mediana: number } => {
  const tempos: number[] = [];
  let ultimo!: T;
  for (let i = 0; i < vezes; i++) {
    const r = medir(fn);
    tempos.push(r.ms);
    ultimo = r.valor;
  }
  return { ultimo, mediana: mediana(tempos) };
};

describe("custo do corpo do Documento (D-19-03)", () => {
  it(`com ${QUANTOS} Documentos de ${TAMANHO_DO_CORPO} caracteres, gravar UM corpo escreve só o registro dele e o do Doc`, () => {
    const { estado, membroId, ids } = espacoComDocs();
    const linhas = linhasDe(estado);
    const antes = estadoDasLinhas("ws_custo", { rowCount: linhas.length, rows: linhas });
    const alvo = ids[7]!;

    // O que a operação faz (`updateDoc`): troca o texto de UM corpo e carimba o Doc.
    antes.state.corposDeDoc.find((c) => c.id === alvo)!.text += " editado";
    const doc = antes.state.docs.find((d) => d.id === alvo)!;
    doc.updatedAt = "2026-11-27T12:00:01.000Z";
    doc.updatedByMemberId = membroId;

    const plano = planejarGravacao(antes.state, antes);
    expect(plano.upserts.map((u) => `${u[0]}/${u[1]}`).sort()).toEqual([`corposDeDoc/${alvo}`, `docs/${alvo}`]);
    expect(plano.removidos).toEqual([]);
    const bytesGravados = plano.upserts.reduce((soma, u) => soma + u[2].length, 0);
    expect(bytesGravados).toBeLessThan(TAMANHO_DO_CORPO + 2_000);

    // Os números: o que `executar()` paga por gravação num Espaço com esses Documentos (mediana de 7 repetições).
    const estadoCompleto = antes.state;
    const tamanhoDoEstado = JSON.stringify(estadoCompleto).length;
    const planejar = repetir(7, () => planejarGravacao(estadoCompleto, antes));
    const clonar = repetir(7, () => structuredClone(estadoCompleto));
    const serializar = repetir(7, () => JSON.stringify(estadoCompleto));
    console.log(
      [
        `[19-08 custo do corpo] ${QUANTOS} Docs x ${TAMANHO_DO_CORPO} caracteres (Node ${process.version}, ${process.platform}/${process.arch})`,
        `  estado com os corpos: ${(tamanhoDoEstado / 1024 / 1024).toFixed(2)} MiB (${tamanhoDoEstado} caracteres)`,
        `  gravar um corpo: ${plano.upserts.length} registros, ${bytesGravados} caracteres de JSON`,
        `  planejarGravacao (mediana): ${planejar.mediana.toFixed(2)} ms`,
        `  structuredClone do estado (mediana): ${clonar.mediana.toFixed(2)} ms`,
        `  JSON.stringify do estado (mediana): ${serializar.mediana.toFixed(2)} ms`,
      ].join("\n"),
    );
  });

  it(`a estrutura do Membro tem o mesmo tamanho com os ${QUANTOS} corpos e sem eles`, () => {
    const { estado, membroId } = espacoComDocs();
    const estrutura = (e: DataState) => estruturaDoEstado(semInativos(visibilidadePara(e, membroId).estado).estado, membroId);

    const com = estrutura(estado);
    const semCorpos = structuredClone(estado);
    semCorpos.corposDeDoc = [];
    const sem = estrutura(semCorpos);

    expect(com.docs.length).toBe(QUANTOS);
    expect(com.corposDeDoc).toEqual([]);
    const tamanhoCom = JSON.stringify(com).length;
    const tamanhoSem = JSON.stringify(sem).length;
    expect(tamanhoCom).toBe(tamanhoSem);
    console.log(`[19-08 custo do corpo] estrutura: ${tamanhoCom} caracteres com os ${QUANTOS} corpos e ${tamanhoSem} sem eles`);
  });
});
