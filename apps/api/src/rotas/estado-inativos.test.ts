/**
 * `GET /estado` sem inativos e `GET /estado/inativos` (Fase 18, 18-05, D-18-09 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`): a carga normal deixa de levar Espaço, Pasta, Lista, Documento e Tarefa de ciclo de
 * vida EFETIVO diferente de `ativo` (e a Atividade deles); a rota nova devolve o que saiu, recortado pela mesma
 * `visibilidadePara`. Para cada perfil, `GET /estado` mais `GET /estado/inativos?parte=tudo` somam exatamente o que
 * `visibilidadePara` entrega, sem repetir registro, e o segredo do link público chega como `recortarRegistro` daria.
 * Roda com o cache desligado e ligado: o corpo não pode depender dele.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { DataState, Id, Member } from "@n1/dominio";
import { recortarRegistro, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { cicloDeVidaIndexado } from "@n1/dominio/fatias-do-estado";
import { archiveContainer, maiorIdDe, trashTask } from "@n1/dominio/operations";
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

type Perfil = "proprietario" | "administrador" | "a" | "b" | "convidado";
const PERFIS: readonly Perfil[] = ["proprietario", "administrador", "a", "b", "convidado"];
const COLECOES = ["spaces", "folders", "lists", "docs", "tasks"] as const;

type Colecoes = Partial<Record<(typeof COLECOES)[number] | "activity", Array<{ id: Id; secret?: string; publicShare?: { secret: string } }>>>;
interface CorpoDeEstado {
  data: DataState;
  revisao: number;
  ordens: Record<string, Record<string, number>>;
  sequencia: number;
  sessao: { memberId: string };
}
interface CorpoDeInativos {
  ok: true;
  revisao: number;
  sequencia: number;
  fatia: { colecoes: Colecoes; ordens: Record<string, Record<string, number>> };
}

const ids = (registros: ReadonlyArray<{ readonly id: Id }> | undefined): Id[] => (registros ?? []).map((r) => r.id).sort();

describeComBanco("GET /estado sem inativos e GET /estado/inativos — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  /** Tarefa na lixeira (a mãe) e a Subtarefa dela, ainda `ativo` no próprio registro. */
  let maeNaLixeira: Id;
  let filhaDeMae: Id;
  /** Uma Tarefa arquivada por si, com Subtarefa e link público. */
  let maeArquivada: Id;
  let filhaDeArquivada: Id;
  let listaOcultaParaB: Id;
  /** Fase 19: um Doc ativo, um arquivado por si num Espaço ativo e um dentro da Pasta arquivada (efetivo arquivado). */
  let docAtivo: Id;
  let docArquivado: Id;
  let docDaPastaArquivada: Id;

  const membro = (perfil: Perfil): Member => espaco.membros[perfil];
  const pedir = (url: string, token?: string) =>
    appDoEspaco(espaco).inject({ method: "GET", url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) });
  const estadoDe = async (perfil: Perfil) => {
    const r = await pedir("/estado", TOKENS_DE_VAZAMENTO[perfil]);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDeEstado;
  };
  const inativosDe = async (perfil: Perfil, consulta: string) => {
    const r = await pedir(`/estado/inativos${consulta}`, TOKENS_DE_VAZAMENTO[perfil]);
    expect(r.statusCode, r.body.slice(0, 200)).toBe(200);
    return r.json() as CorpoDeInativos;
  };

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("inativos");
    const e = espaco.estado;
    const dono = espaco.membros.proprietario.id;
    const confere = (resultado: { ok: boolean }, o: string) => {
      if (!resultado.ok) throw new Error(`o seed do teste não conseguiu ${o}`);
    };
    // Pasta arquivada com Lista ATIVA dentro (lst_propostas) e Espaço arquivado inteiro.
    confere(archiveContainer(e, dono, "folder", "fld_propostas"), "arquivar fld_propostas");
    confere(archiveContainer(e, dono, "space", "spc_mkt"), "arquivar spc_mkt");
    // Tarefa na lixeira com uma Subtarefa que segue `ativo` no próprio registro.
    const prospeccao = e.tasks.filter((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo");
    const [mae, filha] = prospeccao;
    if (!mae || !filha) throw new Error("o seed precisa de duas Tarefas ativas em lst_prospeccao");
    filha.parentTaskId = mae.id;
    confere(trashTask(e, dono, mae.id), "mandar a Tarefa à lixeira");
    maeNaLixeira = mae.id;
    filhaDeMae = filha.id;
    // Tarefa arquivada por si (o seed só tem uma arquivada), com Subtarefa e link público.
    const indicadores = e.tasks.filter((t) => t.listId === "lst_indicadores" && t.parentTaskId === undefined && t.lifecycle === "ativo");
    const [arquivada, subtarefa] = indicadores;
    if (!arquivada || !subtarefa) throw new Error("o seed precisa de duas Tarefas ativas em lst_indicadores");
    arquivada.lifecycle = "arquivado";
    arquivada.publicShare = { secret: `SEGREDO-ARQUIVADA-${arquivada.id}`, active: true, createdBy: dono, createdAt: new Date().toISOString(), showsComments: false, showsAttachments: false };
    subtarefa.parentTaskId = arquivada.id;
    maeArquivada = arquivada.id;
    filhaDeArquivada = subtarefa.id;
    const visivelParaB = new Set(visibilidadePara(e, espaco.membros.b.id).estado.lists.map((l) => l.id));
    const oculta = e.lists.find((l) => !visivelParaB.has(l.id));
    if (!oculta) throw new Error("o seed precisa de uma Lista que B não alcança");
    listaOcultaParaB = oculta.id;
    // Fase 19: Docs com corpo, num Espaço ativo e na Pasta arquivada; o corpo nunca pode sair em `GET /estado`.
    const umDoc = (id: Id, parentType: "space" | "folder", parentId: Id, lifecycle: "ativo" | "arquivado", order: number) => {
      const agora = new Date().toISOString();
      e.docs.push({ id, workspaceId: e.workspace.id, createdBy: { kind: "member", id: dono }, createdAt: agora, lifecycle, title: `Doc ${id}`, parentType, parentId, order, updatedAt: agora, updatedByMemberId: dono });
      e.corposDeDoc.push({ id, text: `CORPO-${id}` });
      return id;
    };
    docAtivo = umDoc("dcm_ativo1", "space", "spc_com", "ativo", 1);
    docArquivado = umDoc("dcm_arquiv", "space", "spc_com", "arquivado", 2);
    docDaPastaArquivada = umDoc("dcm_naparq", "folder", "fld_propostas", "ativo", 3);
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

      it("o seed do teste tem o que o corte precisa: Pasta arquivada com Lista ativa, Tarefa na lixeira com Subtarefa, Espaço arquivado", () => {
        const ciclo = cicloDeVidaIndexado(espaco.estado);
        expect(espaco.estado.lists.find((l) => l.id === "lst_propostas")?.lifecycle).toBe("ativo");
        expect(ciclo.daLista("lst_propostas")).toBe("arquivado");
        expect(espaco.estado.tasks.find((t) => t.id === filhaDeMae)?.lifecycle).toBe("ativo");
        expect(ciclo.daTarefa(filhaDeMae)).toBe("naLixeira");
        expect(ciclo.daTarefa(filhaDeArquivada)).not.toBe("ativo");
        expect(ciclo.doConteiner("space", "spc_mkt")).toBe("arquivado");
      });

      it("GET /estado não traz Espaço, Pasta, Lista nem Tarefa inativos (pelo efetivo) nem a Atividade deles; sequencia é a do Espaço inteiro", async () => {
        const ciclo = cicloDeVidaIndexado(espaco.estado);
        const inativos = new Set<Id>([
          ...espaco.estado.spaces.filter((s) => ciclo.doConteiner("space", s.id) !== "ativo").map((s) => s.id),
          ...espaco.estado.folders.filter((f) => ciclo.doConteiner("folder", f.id) !== "ativo").map((f) => f.id),
          ...espaco.estado.lists.filter((l) => ciclo.daLista(l.id) !== "ativo").map((l) => l.id),
          ...espaco.estado.tasks.filter((t) => ciclo.daTarefa(t.id) !== "ativo").map((t) => t.id),
          ...espaco.estado.docs.filter((d) => ciclo.doDoc(d.id) !== "ativo").map((d) => d.id),
        ]);
        expect(inativos.size).toBeGreaterThan(5);
        const corpo = await estadoDe("proprietario");
        for (const colecao of COLECOES) for (const r of corpo.data[colecao]) expect(inativos.has(r.id), `${colecao} ${r.id} é inativo`).toBe(false);
        for (const a of corpo.data.activity) expect(inativos.has(a.objectId), `Atividade de ${a.objectId}`).toBe(false);
        // o que ficou é só o ativo, e a carga não esvaziou
        expect(corpo.data.tasks.length).toBeGreaterThan(0);
        expect(corpo.data.tasks.length).toBeLessThan(espaco.estado.tasks.length);
        expect(corpo.sequencia).toBe(maiorIdDe(espaco.estado));
        // `ordens` não traz id de registro que saiu
        for (const colecao of COLECOES) for (const id of Object.keys(corpo.ordens[colecao] ?? {})) expect(inativos.has(id), `ordens.${colecao} ${id}`).toBe(false);
        // Fase 19 (D-19-03): o Doc ativo viaja, os inativos não, e o corpo nunca viaja
        expect(ids(corpo.data.docs)).toEqual([docAtivo]);
        expect(corpo.data.corposDeDoc).toEqual([]);
        expect(JSON.stringify(corpo)).not.toContain("CORPO-dcm_");
        expect(Object.keys(corpo.ordens)).not.toContain("corposDeDoc");
        // as mesmas chaves de sempre: a web publicada hoje não percebe a diferença
        expect(Object.keys(corpo)).toEqual(["data", "revisao", "ordens", "sequencia", "sessao"]);
      });

      for (const perfil of PERFIS) {
        it(`${perfil}: GET /estado mais GET /estado/inativos?parte=tudo são exatamente o que visibilidadePara entrega, sem repetir registro`, async () => {
          const esperado = visibilidadePara(espaco.estado, membro(perfil).id).estado;
          const normal = await estadoDe(perfil);
          const inativos = await inativosDe(perfil, "?parte=tudo");
          expect(inativos.revisao).toBe(normal.revisao);
          expect(inativos.sequencia).toBe(normal.sequencia);
          expect(Object.keys(inativos.fatia.colecoes).sort()).toEqual([...COLECOES].sort());
          for (const colecao of COLECOES) {
            const fora = ids(inativos.fatia.colecoes[colecao]);
            const dentro = ids(normal.data[colecao]);
            expect(fora.filter((id) => dentro.includes(id)), `${colecao} repetido`).toEqual([]);
            expect([...dentro, ...fora].sort(), colecao).toEqual(ids(esperado[colecao]));
          }
          // o segredo do link público chega como `recortarRegistro` daria (vazio para quem não administra a Lista)
          const uniao = [...normal.data.tasks, ...(inativos.fatia.colecoes.tasks ?? [])];
          const comLink = uniao.filter((t) => t.publicShare !== undefined);
          // a Tarefa arquivada com link só existe para quem a alcança; para quem alcança, o segredo está na união
          if (ids(esperado.tasks).includes(maeArquivada)) expect(comLink.map((t) => t.id)).toContain(maeArquivada);
          for (const tarefa of comLink) {
            const original = espaco.estado.tasks.find((t) => t.id === tarefa.id)!;
            const recortada = recortarRegistro("tasks", original, espaco.estado, membro(perfil).id);
            expect(tarefa.publicShare?.secret, `segredo de ${tarefa.id}`).toBe(recortada.publicShare?.secret);
          }
          // as ordens da fatia só trazem ids da fatia, e as ordens somadas cobrem a visibilidade
          for (const colecao of COLECOES) {
            const daFatia = new Set(ids(inativos.fatia.colecoes[colecao]));
            for (const id of Object.keys(inativos.fatia.ordens[colecao] ?? {})) expect(daFatia.has(id), `ordens da fatia ${colecao} ${id}`).toBe(true);
          }
        });
      }

      it("o Convidado não recebe, nem pelos inativos, Tarefa de Lista que não alcança", async () => {
        const alcancadas = new Set(visibilidadePara(espaco.estado, membro("convidado").id).estado.lists.map((l) => l.id));
        const inativos = await inativosDe("convidado", "?parte=tudo");
        for (const t of (inativos.fatia.colecoes.tasks ?? []) as Array<{ id: Id; listId?: Id }>) {
          const original = espaco.estado.tasks.find((x) => x.id === t.id)!;
          expect(alcancadas.has(original.listId), `Lista de ${t.id}`).toBe(true);
        }
      });

      it("parte=conteineres traz só Espaços, Pastas e Listas inativos, sem Tarefa nem Atividade", async () => {
        const corpo = await inativosDe("proprietario", "?parte=conteineres");
        expect(Object.keys(corpo.fatia.colecoes).sort()).toEqual(["docs", "folders", "lists", "spaces"]);
        // Fase 19 (D-19-11): o Doc arquivado e o da Pasta arquivada voltam por aqui, o ativo não; o corpo nunca
        expect(ids(corpo.fatia.colecoes.docs)).toEqual([docArquivado, docDaPastaArquivada].sort());
        expect(JSON.stringify(corpo)).not.toContain("CORPO-dcm_");
        expect(Object.keys(corpo.fatia.ordens).sort()).not.toContain("corposDeDoc");
        // e `parte=lista` nunca leva Doc (ele não é de Lista)
        const daLista = await inativosDe("proprietario", "?parte=lista&lista=lst_propostas");
        expect(daLista.fatia.colecoes.docs).toBeUndefined();
        expect(ids(corpo.fatia.colecoes.spaces)).toContain("spc_mkt");
        expect(ids(corpo.fatia.colecoes.folders)).toContain("fld_propostas");
        expect(ids(corpo.fatia.colecoes.lists)).toContain("lst_propostas");
        expect(corpo.fatia.ordens.tasks).toBeUndefined();
      });

      it("parte=lista&lista=<id> traz só as Tarefas inativas da Lista e a Atividade delas", async () => {
        // lst_propostas está ativa, mas dentro de Pasta arquivada: todas as Tarefas dela saíram da carga normal.
        const propostas = await inativosDe("proprietario", "?parte=lista&lista=lst_propostas");
        const esperadas = espaco.estado.tasks.filter((t) => t.listId === "lst_propostas").map((t) => t.id).sort();
        expect(esperadas.length).toBeGreaterThan(0);
        expect(ids(propostas.fatia.colecoes.tasks)).toEqual(esperadas);
        const atividade = espaco.estado.activity.filter((a) => esperadas.includes(a.objectId)).map((a) => a.id).sort();
        expect(ids(propostas.fatia.colecoes.activity)).toEqual(atividade);
        expect(propostas.fatia.colecoes.lists).toBeUndefined();
        // lst_prospeccao é ativa: saem só as Tarefas não ativas pelo efetivo (as do seed, mais a mãe na lixeira e a Subtarefa dela)
        const ciclo = cicloDeVidaIndexado(espaco.estado);
        const naoAtivas = espaco.estado.tasks.filter((t) => t.listId === "lst_prospeccao" && ciclo.daTarefa(t.id) !== "ativo").map((t) => t.id).sort();
        expect(naoAtivas).toEqual(expect.arrayContaining([maeNaLixeira, filhaDeMae]));
        const prospeccao = await inativosDe("proprietario", "?parte=lista&lista=lst_prospeccao");
        expect(ids(prospeccao.fatia.colecoes.tasks)).toEqual(naoAtivas);
        expect(Object.keys(prospeccao.fatia.ordens.tasks ?? {}).sort()).toEqual(naoAtivas);
      });

      it("parte=lista sem `lista` é 400 VALOR_INVALIDO", async () => {
        const r = await pedir("/estado/inativos?parte=lista", TOKENS_DE_VAZAMENTO.proprietario);
        expect(r.statusCode).toBe(400);
        expect(r.json()).toMatchObject({ ok: false, codigo: "VALOR_INVALIDO" });
      });

      it("Lista oculta para B e Lista que não existe respondem 404 com o mesmo corpo (sem oráculo de existência)", async () => {
        const oculta = await pedir(`/estado/inativos?parte=lista&lista=${listaOcultaParaB}`, TOKENS_DE_VAZAMENTO.b);
        const inexistente = await pedir("/estado/inativos?parte=lista&lista=lst_nao_existe", TOKENS_DE_VAZAMENTO.b);
        expect(oculta.statusCode).toBe(404);
        expect(inexistente.statusCode).toBe(404);
        expect(JSON.stringify(oculta.json())).toBe(JSON.stringify(inexistente.json()));
        expect(oculta.json()).toEqual({ ok: false, error: "Lista não encontrada.", codigo: "NAO_ENCONTRADO" });
        // e quem alcança a Lista não toma 404
        const dono = await pedir(`/estado/inativos?parte=lista&lista=${listaOcultaParaB}`, TOKENS_DE_VAZAMENTO.proprietario);
        expect(dono.statusCode).toBe(200);
      });

      it("querystring estrita: chave desconhecida, parte inválida e `lista` longa demais são 400 antes do serviço", async () => {
        for (const consulta of ["?parte=tudo&x=1", "?parte=nada", `?parte=lista&lista=${"x".repeat(65)}`, "?parte=tudo&membro=mem_x"]) {
          const r = await pedir(`/estado/inativos${consulta}`, TOKENS_DE_VAZAMENTO.proprietario);
          expect(r.statusCode, consulta).toBe(400);
        }
      });

      it("sem `parte` vale `tudo`", async () => {
        const padrao = await inativosDe("a", "");
        const tudo = await inativosDe("a", "?parte=tudo");
        expect(padrao).toEqual(tudo);
      });

      it("sem token é 401", async () => {
        const r = await pedir("/estado/inativos?parte=tudo");
        expect(r.statusCode).toBe(401);
      });
    });
  }
});
