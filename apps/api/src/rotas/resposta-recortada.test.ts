/**
 * Fase 19, plano 04 (D-19-03, T-19-17) — a resposta de uma gravação nunca devolve o corpo do Documento ao autor
 * (Pitfall 4: cada salvamento devolveria até 100.000 caracteres e acumularia corpos no estado confirmado da tela). Sem banco:
 * o estado `depois` sai do seed mais um Doc e o corpo dele, e a `diferenca` é escrita à mão.
 */

import { describe, expect, it } from "vitest";
import type { DataState, Diferenca, Doc } from "@n1/dominio";
import { recortarDiferenca, recortarValor, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { DIFERENCA_VAZIA } from "@n1/dominio/diferenca";
import { maiorIdDe } from "@n1/dominio/operations";
import { buildSeed } from "@n1/dominio/seed";
import { recortarResposta } from "./resposta-recortada";

const AT = "2026-11-27T12:00:00.000Z";
const MARCADOR = "TEXTO-MARCADOR-19-04-nao-pode-voltar";

function cenario(): { depois: DataState; membroId: string; doc: Doc } {
  const depois = buildSeed();
  const membroId = depois.workspace.ownerMemberId;
  const espacoId = depois.spaces[0]!.id;
  const doc: Doc = {
    id: "dcm_resposta",
    workspaceId: depois.workspace.id,
    createdBy: { kind: "member", id: membroId },
    createdAt: AT,
    lifecycle: "ativo",
    title: "Ata",
    parentType: "space",
    parentId: espacoId,
    order: 1,
    updatedAt: AT,
    updatedByMemberId: membroId,
  };
  depois.docs.push(doc);
  depois.corposDeDoc.push({ id: doc.id, text: MARCADOR });
  return { depois, membroId, doc };
}

const confirmado = (diferenca: Diferenca, value: unknown) => ({ ok: true as const, value, diferenca, revisao: 8, revisaoAnterior: 7 });

describe("recortarResposta — o corpo do Documento não volta ao autor", () => {
  it("mantém o registro do Doc e tira todo registro de corposDeDoc de `gravados` e de `removidos`", () => {
    const { depois, membroId, doc } = cenario();
    const diferenca: Diferenca = {
      gravados: [
        { colecao: "docs", id: doc.id, dados: doc, ordem: 1 },
        { colecao: "corposDeDoc", id: doc.id, dados: { id: doc.id, text: MARCADOR }, ordem: 1 },
      ],
      removidos: [
        { colecao: "corposDeDoc", id: "dcm_antigo" },
        { colecao: "docs", id: "dcm_antigo" },
      ],
    };

    const resposta = recortarResposta(confirmado(diferenca, doc), depois, membroId);

    expect(resposta.diferenca.gravados.map((g) => g.colecao)).toEqual(["docs"]);
    expect(resposta.diferenca.gravados[0]?.id).toBe(doc.id);
    expect(resposta.diferenca.removidos).toEqual([{ colecao: "docs", id: "dcm_antigo" }]);
    expect(resposta.diferenca.gravados.some((g) => g.colecao === "corposDeDoc")).toBe(false);
    expect(resposta.diferenca.removidos.some((r) => r.colecao === "corposDeDoc")).toBe(false);
  });

  it("o texto do corpo não aparece em lugar nenhum da resposta serializada", () => {
    const { depois, membroId, doc } = cenario();
    const diferenca: Diferenca = {
      gravados: [
        { colecao: "docs", id: doc.id, dados: doc, ordem: 1 },
        { colecao: "corposDeDoc", id: doc.id, dados: { id: doc.id, text: MARCADOR }, ordem: 1 },
      ],
      removidos: [],
    };
    expect(JSON.stringify(recortarResposta(confirmado(diferenca, doc), depois, membroId))).not.toContain(MARCADOR);
  });

  it("uma diferença sem corposDeDoc sai igual à de antes: o recorte por ocultos, o value recortado e a sequencia continuam", () => {
    const { depois, membroId } = cenario();
    const tarefa = depois.tasks[0]!;
    const diferenca: Diferenca = {
      gravados: [{ colecao: "tasks", id: tarefa.id, dados: tarefa, ordem: 1 }],
      removidos: [{ colecao: "tasks", id: "tsk_removida" }],
    };
    const { ocultos } = visibilidadePara(depois, membroId);

    const resposta = recortarResposta(confirmado(diferenca, tarefa), depois, membroId);

    expect(resposta).toEqual({
      ok: true,
      value: recortarValor(tarefa, depois, membroId, ocultos),
      diferenca: recortarDiferenca(diferenca, depois, membroId, ocultos),
      revisao: 8,
      revisaoAnterior: 7,
      sequencia: maiorIdDe(depois),
    });
  });

  it("uma recusa do domínio (diferença vazia) continua sem value", () => {
    const { depois, membroId } = cenario();
    const resposta = recortarResposta({ ok: false, error: "Título obrigatório.", diferenca: DIFERENCA_VAZIA, revisao: 7, revisaoAnterior: 7 }, depois, membroId);
    expect(resposta.ok).toBe(false);
    expect("value" in resposta).toBe(false);
    expect(resposta.diferenca).toEqual({ gravados: [], removidos: [] });
    expect(resposta.sequencia).toBe(maiorIdDe(depois));
  });
});
