/**
 * O Documento de ponta a ponta contra o Postgres local (Fase 19, 19-08, D-19-03/05/07/09).
 *
 * Com banco (`describeComBanco`): o caminho INTEIRO do servidor, que os testes sem banco provam em pedaços. Um Membro cria
 * um Documento por `POST /operacoes/createDoc`, salva o corpo por `POST /operacoes/updateDoc` com a versão-base lida em
 * `GET /docs/:docId/corpo`, lê o texto de volta, e o texto não sai por nenhum outro caminho (a resposta da gravação,
 * `GET /estado`, `GET /estado/estrutura`). Uma segunda gravação com a versão velha é recusada com a frase do D-19-07; quem
 * não alcança o pai recebe o 404 idêntico ao do Documento inexistente; o Convidado não cria; o suspenso recebe 403; a Pasta
 * do Documento na lixeira leva o Documento junto e restaurá-la o traz de volta. Roda com o cache desligado e ligado.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataState, Id } from "@n1/dominio";
import { memberReachesContainer } from "@n1/dominio/derive";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import {
  appDoEspaco,
  limparEspacoDeVazamento,
  montarEspacoDeVazamento,
  semearEspacoDeVazamento,
  TOKENS_DE_VAZAMENTO,
  type EspacoDeVazamento,
} from "../testes/espaco-de-vazamento";

const FRASE_DE_CONFLITO = "Este Documento foi alterado por outra pessoa. Recarregue para continuar.";
/** O Espaço privado do seed (`spc_mkt`): só quem recebe uma concessão o alcança. */
const ESPACO_PRIVADO = "spc_mkt";
/** A Pasta dentro dele, para a prova da lixeira pelo pai. */
const PASTA_DO_ESPACO_PRIVADO = "fld_campanhas";

interface RespostaDeOperacao {
  ok: boolean;
  value?: { id?: Id; updatedAt?: string };
  error?: string;
  revisao?: number;
}
interface CorpoDoDoc {
  ok: true;
  texto: string;
  doc: { id: Id; updatedAt: string; updatedByMemberId: Id };
  revisao: number;
}
interface CorpoDeEstado {
  data: DataState;
  revisao: number;
}
interface CorpoDeInativos {
  ok: true;
  fatia: { colecoes: { docs?: Array<{ id: Id }>; corposDeDoc?: unknown[] } };
}

const NAO_ENCONTRADO = { ok: false, error: "Documento não encontrado.", codigo: "NAO_ENCONTRADO" };

describeComBanco("Documento de ponta a ponta — contra o banco real", () => {
  let espaco: EspacoDeVazamento;

  const headers = (token: string) => ({ authorization: `Bearer ${token}` });
  const get = (url: string, token: string) => appDoEspaco(espaco).inject({ method: "GET", url, headers: headers(token) });
  const operar = async (nome: string, args: unknown[], token: string) => {
    const r = await appDoEspaco(espaco).inject({ method: "POST", url: `/operacoes/${nome}`, payload: { args }, headers: headers(token) });
    expect(r.statusCode, `${nome}: ${r.body.slice(0, 300)}`).toBe(200);
    return { corpo: r.json() as RespostaDeOperacao, texto: r.body };
  };
  const lerCorpo = async (docId: Id, token: string) => {
    const r = await get(`/docs/${docId}/corpo`, token);
    expect(r.statusCode, r.body.slice(0, 300)).toBe(200);
    return r.json() as CorpoDoDoc;
  };

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("doc-ponta-a-ponta");
    const e = espaco.estado;
    // O seed não tem contêiner que A alcança e B não: o Espaço privado ganha uma concessão para A (e só para A).
    e.grants.push({
      id: "gr_doc_a",
      workspaceId: e.workspace.id,
      subjectKind: "member",
      subjectId: espaco.membros.a.id,
      action: "ver",
      resourceType: "space",
      resourceId: ESPACO_PRIVADO,
      scope: "subarvore",
      origin: "concessaoDireta",
      grantedBy: espaco.membros.proprietario.id,
      grantedAt: new Date().toISOString(),
    });
    if (!memberReachesContainer(e, espaco.membros.a.id, "space", ESPACO_PRIVADO)) throw new Error("A precisa alcançar o Espaço privado");
    if (memberReachesContainer(e, espaco.membros.b.id, "space", ESPACO_PRIVADO)) throw new Error("B não pode alcançar o Espaço privado");
    if (!memberReachesContainer(e, espaco.membros.proprietario.id, "folder", PASTA_DO_ESPACO_PRIVADO)) throw new Error("o Proprietário precisa alcançar a Pasta");
    await semearEspacoDeVazamento(espaco);
  });

  afterAll(async () => {
    await limparEspacoDeVazamento(espaco);
    vi.unstubAllEnvs();
  });

  for (const modo of ["off", "on"] as const) {
    describe(`com o cache ${modo === "on" ? "ligado" : "desligado"}`, () => {
      beforeEach(() => {
        vi.stubEnv("CACHE_DO_ESPACO", modo);
        if (modo === "on") vi.stubEnv("CACHE_DO_ESPACO_CONGELAR", "1");
        cacheDoEspaco().invalidar(espaco.workspaceId);
      });

      it("cria, grava com a versão-base, lê de volta, e o texto não sai por outro caminho", async () => {
        const marcador = `MARCADOR-DO-CORPO-${modo}-${Math.random().toString(36).slice(2)}`;
        const criado = await operar("createDoc", [{ title: `Ata ${modo}`, parentType: "space", parentId: ESPACO_PRIVADO }], TOKENS_DE_VAZAMENTO.a);
        expect(criado.corpo.ok, criado.texto.slice(0, 300)).toBe(true);
        const docId = criado.corpo.value?.id as Id;
        expect(docId).toMatch(/^dcm_[0-9a-z]{6}$/);

        const antes = await lerCorpo(docId, TOKENS_DE_VAZAMENTO.a);
        expect(antes.texto).toBe("");
        const u1 = antes.doc.updatedAt;

        const gravado = await operar("updateDoc", [docId, { body: marcador, baseUpdatedAt: u1 }], TOKENS_DE_VAZAMENTO.a);
        expect(gravado.corpo.ok, gravado.texto.slice(0, 300)).toBe(true);
        expect(gravado.texto).not.toContain(marcador);

        const depois = await lerCorpo(docId, TOKENS_DE_VAZAMENTO.a);
        expect(depois.texto).toBe(marcador);
        expect(depois.doc.updatedAt).not.toBe(u1);
        expect(depois.doc.updatedByMemberId).toBe(espaco.membros.a.id);

        // O texto não sai por `GET /estado` nem pela estrutura; o Documento está em `docs`.
        for (const url of ["/estado", "/estado/estrutura"]) {
          const r = await get(url, TOKENS_DE_VAZAMENTO.a);
          expect(r.statusCode, `${url}: ${r.body.slice(0, 200)}`).toBe(200);
          expect(r.body, url).not.toContain(marcador);
          const corpo = r.json() as CorpoDeEstado;
          expect(corpo.data.corposDeDoc, url).toEqual([]);
          expect(corpo.data.docs.map((d) => d.id), url).toContain(docId);
        }
      });

      it("uma segunda gravação com a versão velha é recusada com a frase do D-19-07 e o corpo fica o da primeira", async () => {
        const criado = await operar("createDoc", [{ title: `Conflito ${modo}`, parentType: "space", parentId: ESPACO_PRIVADO }], TOKENS_DE_VAZAMENTO.a);
        const docId = criado.corpo.value?.id as Id;
        const u1 = (await lerCorpo(docId, TOKENS_DE_VAZAMENTO.a)).doc.updatedAt;

        const primeira = await operar("updateDoc", [docId, { body: "primeira gravação", baseUpdatedAt: u1 }], TOKENS_DE_VAZAMENTO.a);
        expect(primeira.corpo.ok, primeira.texto.slice(0, 300)).toBe(true);

        const velha = await operar("updateDoc", [docId, { body: "gravação com a base velha", baseUpdatedAt: u1 }], TOKENS_DE_VAZAMENTO.a);
        expect(velha.corpo.ok).toBe(false);
        expect(velha.corpo.error).toBe(FRASE_DE_CONFLITO);
        expect((await lerCorpo(docId, TOKENS_DE_VAZAMENTO.a)).texto).toBe("primeira gravação");
      });

      it("quem não alcança o pai recebe o 404 idêntico ao do Documento inexistente, e o Documento não aparece no estado dele", async () => {
        const criado = await operar("createDoc", [{ title: `Oculto ${modo}`, parentType: "space", parentId: ESPACO_PRIVADO }], TOKENS_DE_VAZAMENTO.a);
        const docId = criado.corpo.value?.id as Id;

        const oculto = await get(`/docs/${docId}/corpo`, TOKENS_DE_VAZAMENTO.b);
        const inexistente = await get("/docs/dcm_zzzzzz/corpo", TOKENS_DE_VAZAMENTO.b);
        expect(oculto.statusCode).toBe(404);
        expect(inexistente.statusCode).toBe(404);
        expect(oculto.json()).toEqual(inexistente.json());
        expect(oculto.json()).toEqual(NAO_ENCONTRADO);

        const estadoDeB = await get("/estado", TOKENS_DE_VAZAMENTO.b);
        expect((estadoDeB.json() as CorpoDeEstado).data.docs.map((d) => d.id)).not.toContain(docId);
        expect(estadoDeB.body).not.toContain(`Oculto ${modo}`);
      });

      it("o Convidado não cria Documento (recusa do domínio) e o suspenso recebe 403", async () => {
        const recusado = await operar("createDoc", [{ title: `Do convidado ${modo}`, parentType: "space", parentId: ESPACO_PRIVADO }], TOKENS_DE_VAZAMENTO.convidado);
        expect(recusado.corpo.ok).toBe(false);
        expect(typeof recusado.corpo.error).toBe("string");

        const criado = await operar("createDoc", [{ title: `Para o suspenso ${modo}`, parentType: "space", parentId: ESPACO_PRIVADO }], TOKENS_DE_VAZAMENTO.a);
        const docId = criado.corpo.value?.id as Id;
        const suspenso = await get(`/docs/${docId}/corpo`, TOKENS_DE_VAZAMENTO.suspenso);
        expect(suspenso.statusCode).toBe(403);
      });

      it("a Pasta do Documento na lixeira leva o Documento junto (sai de /estado, entra nos inativos) e restaurá-la o traz de volta", async () => {
        const dono = TOKENS_DE_VAZAMENTO.proprietario;
        const criado = await operar("createDoc", [{ title: `Na pasta ${modo}`, parentType: "folder", parentId: PASTA_DO_ESPACO_PRIVADO }], dono);
        expect(criado.corpo.ok, criado.texto.slice(0, 300)).toBe(true);
        const docId = criado.corpo.value?.id as Id;
        const idsDoEstado = async () => ((await get("/estado", dono)).json() as CorpoDeEstado).data.docs.map((d) => d.id);
        expect(await idsDoEstado()).toContain(docId);

        const lixeira = await operar("trashContainer", ["folder", PASTA_DO_ESPACO_PRIVADO], dono);
        expect(lixeira.corpo.ok, lixeira.texto.slice(0, 300)).toBe(true);
        expect(await idsDoEstado()).not.toContain(docId);
        const inativos = await get("/estado/inativos?parte=tudo", dono);
        expect(inativos.statusCode, inativos.body.slice(0, 200)).toBe(200);
        const dosInativos = (inativos.json() as CorpoDeInativos).fatia.colecoes;
        expect((dosInativos.docs ?? []).map((d) => d.id)).toContain(docId);
        expect(dosInativos.corposDeDoc ?? []).toEqual([]);

        const volta = await operar("restoreContainer", ["folder", PASTA_DO_ESPACO_PRIVADO], dono);
        expect(volta.corpo.ok, volta.texto.slice(0, 300)).toBe(true);
        expect(await idsDoEstado()).toContain(docId);
      });
    });
  }
});
