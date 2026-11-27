/**
 * `GET /tarefas/usos`, `GET /tarefas/sucessao` e `GET /tarefas/atividade` (Fase 18, 18-10, D-18-07 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`): as telas raras (Tags, Campos, Tipos, Status por Lista, Agentes, a prévia de
 * sucessão de um Membro e a Atividade de Tarefa da Auditoria e da ficha do Membro) pedem o que antes liam do estado
 * inteiro, e recebem o mesmo que o domínio daria sobre o estado recortado de QUEM pergunta: nenhum uso contado em Tarefa
 * oculta, nenhum nome de Tarefa oculta na prévia, nenhuma Atividade de Tarefa oculta. Roda com o cache desligado e ligado.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityRecord, Id, Member } from "@n1/dominio";
import { atividadeDeTarefas, usosDaConfiguracao } from "@n1/dominio/consultas-de-tarefas";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { CP } from "@n1/dominio/operations";
import { previewSuccession } from "@n1/dominio/operations/members";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import { limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, TOKENS_DE_VAZAMENTO, type EspacoDeVazamento } from "../testes/espaco-de-vazamento";
import { appDosPerfis, membroDoPerfil, PERFIS, prepararPerfisExtras, TOKENS_DOS_PERFIS, type Perfil, type PerfisExtras } from "../testes/perfis-de-tarefas";

const TAG_OCULTA = "tag_so_das_contas_a_pagar";
const NOME_OCULTO = "ZQXSEGREDO-DA-CONTA-OCULTA";
const INSTANTE_REPETIDO = "2026-06-01T12:00:00.000Z";

describeComBanco("GET /tarefas/usos, /tarefas/sucessao e /tarefas/atividade — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  let extras: PerfisExtras;
  let app: ReturnType<typeof appDosPerfis>;
  let tarefaOculta: Id;

  const membro = (perfil: Perfil): Member => membroDoPerfil(espaco, extras, perfil);
  const visivelDe = (perfil: Perfil) => visibilidadePara(espaco.estado, membro(perfil).id).estado;
  const pedir = (url: string, token?: string) =>
    app.inject({ method: "GET", url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) });
  const ler = async <T>(url: string, perfil: Perfil): Promise<T> => {
    const r = await pedir(url, TOKENS_DOS_PERFIS[perfil]);
    expect(r.statusCode, `${url}: ${r.body.slice(0, 300)}`).toBe(200);
    return r.json() as T;
  };
  const json = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("usos");
    extras = prepararPerfisExtras(espaco);
    const e = espaco.estado;
    // Uma Tag, um Responsável (o Membro A) e um título que só existem em Tarefas de Contas a pagar, Lista que B não alcança.
    const contas = e.tasks.filter((t) => t.listId === CP.listId);
    for (const t of contas) t.tagIds = [...t.tagIds, TAG_OCULTA];
    const oculta = contas[0];
    if (!oculta) throw new Error("o seed precisa de uma conta a pagar");
    oculta.title = NOME_OCULTO;
    oculta.assignees = [...oculta.assignees, { kind: "member", id: espaco.membros.a.id }];
    tarefaOculta = oculta.id;
    // Atividade de Tarefa gravada no MESMO instante: o cursor composto não pode pular nenhuma na fronteira da página.
    const visivelParaB = new Set(visibilidadePara(e, espaco.membros.b.id).estado.tasks.map((t) => t.id));
    const daB = e.tasks.find((t) => visivelParaB.has(t.id));
    if (!daB) throw new Error("o seed precisa de uma Tarefa visível para B");
    for (let i = 1; i <= 7; i++) {
      const registro: ActivityRecord = {
        id: `act_usos_repetida_${i}`,
        workspaceId: e.workspace.id,
        actor: { kind: "member", id: espaco.membros.b.id },
        action: "Título alterado",
        objectType: "task",
        objectId: daB.id,
        objectName: daB.title,
        at: INSTANTE_REPETIDO,
        result: "ok",
      };
      e.activity.push(registro);
    }
    // e uma de Tarefa oculta para B
    e.activity.push({
      id: "act_usos_oculta",
      workspaceId: e.workspace.id,
      actor: { kind: "member", id: espaco.membros.proprietario.id },
      action: "Título alterado",
      objectType: "task",
      objectId: oculta.id,
      objectName: NOME_OCULTO,
      at: INSTANTE_REPETIDO,
      result: "ok",
    });
    await semearEspacoDeVazamento(espaco);
    app = appDosPerfis(espaco, extras);
  });

  afterAll(async () => {
    await app.close();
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

      for (const perfil of PERFIS) {
        it(`${perfil}: os usos de configuração são os do estado recortado, sem contar Tarefa oculta`, async () => {
          const corpo = await ler<{ ok: true; revisao: number; usos: ReturnType<typeof usosDaConfiguracao> }>("/tarefas/usos", perfil);
          expect(corpo.revisao).toBeGreaterThan(0);
          expect(corpo.usos).toEqual(json(usosDaConfiguracao(visivelDe(perfil))));
        });

        it(`${perfil}: a prévia de sucessão de A é a do estado recortado de quem pergunta`, async () => {
          const corpo = await ler<{ ok: true; revisao: number; previa: ReturnType<typeof previewSuccession> }>(
            `/tarefas/sucessao?membroId=${espaco.membros.a.id}`,
            perfil,
          );
          expect(corpo.previa).toEqual(json(previewSuccession(visivelDe(perfil), espaco.membros.a.id)));
        });

        it(`${perfil}: a Atividade de Tarefa é só a de Tarefa visível, em ordem (at, id) decrescente`, async () => {
          const corpo = await ler<{ ok: true; revisao: number; itens: ActivityRecord[] }>("/tarefas/atividade?limite=200", perfil);
          const visivel = visivelDe(perfil);
          expect(corpo.itens).toEqual(json(atividadeDeTarefas(visivel, { limite: 200 })));
          const visiveis = new Set(visivel.tasks.map((t) => t.id));
          for (const a of corpo.itens) {
            expect(a.objectType).toBe("task");
            expect(visiveis.has(a.objectId), `Atividade ${a.id} de ${a.objectId}`).toBe(true);
          }
          const ordem = corpo.itens.map((a) => `${a.at}|${a.id}`);
          expect(ordem).toEqual([...ordem].sort().reverse());
        });
      }

      it("B não recebe uso contado em Tarefa oculta nem o nome dela na prévia, e o Proprietário recebe os dois", async () => {
        const deB = await ler<{ usos: ReturnType<typeof usosDaConfiguracao> }>("/tarefas/usos", "b");
        const doDono = await ler<{ usos: ReturnType<typeof usosDaConfiguracao> }>("/tarefas/usos", "proprietario");
        expect(deB.usos.tags[TAG_OCULTA]).toBeUndefined();
        expect(deB.usos.statusPorLista[CP.listId]).toBeUndefined();
        expect(doDono.usos.tags[TAG_OCULTA]).toBe(espaco.estado.tasks.filter((t) => t.listId === CP.listId).length);
        const previaDeB = await pedir(`/tarefas/sucessao?membroId=${espaco.membros.a.id}`, TOKENS_DOS_PERFIS.b);
        const previaDoDono = await pedir(`/tarefas/sucessao?membroId=${espaco.membros.a.id}`, TOKENS_DOS_PERFIS.proprietario);
        expect(previaDeB.body).not.toContain(NOME_OCULTO);
        expect(previaDoDono.body).toContain(NOME_OCULTO);
        // a Atividade da Tarefa oculta também não chega a B
        const atividadeDeB = await pedir("/tarefas/atividade?limite=200", TOKENS_DOS_PERFIS.b);
        expect(atividadeDeB.body).not.toContain(tarefaOculta);
        expect(atividadeDeB.body).not.toContain(NOME_OCULTO);
      });

      it("membroId inexistente é 404, com o mesmo corpo para qualquer perfil, e `membroId` é obrigatório", async () => {
        const deB = await pedir("/tarefas/sucessao?membroId=mem_nao_existe", TOKENS_DOS_PERFIS.b);
        const doDono = await pedir("/tarefas/sucessao?membroId=mem_outro_que_nao_existe", TOKENS_DOS_PERFIS.proprietario);
        expect(deB.statusCode).toBe(404);
        expect(doDono.statusCode).toBe(404);
        expect(deB.json()).toEqual({ ok: false, error: "Membro não encontrado.", codigo: "NAO_ENCONTRADO" });
        expect(doDono.json()).toEqual(deB.json());
        expect((await pedir("/tarefas/sucessao", TOKENS_DOS_PERFIS.b)).statusCode).toBe(400);
        expect((await pedir(`/tarefas/sucessao?membroId=${"x".repeat(65)}`, TOKENS_DOS_PERFIS.b)).statusCode).toBe(400);
        expect((await pedir(`/tarefas/sucessao?membroId=${espaco.membros.a.id}&x=1`, TOKENS_DOS_PERFIS.b)).statusCode).toBe(400);
      });

      it("a Atividade pagina pelo cursor composto (at, id): a próxima página não repete nem pula linha do mesmo instante", async () => {
        const todas = await ler<{ itens: ActivityRecord[] }>("/tarefas/atividade?limite=200", "b");
        const repetidas = todas.itens.filter((a) => a.at === INSTANTE_REPETIDO);
        expect(repetidas.length).toBeGreaterThanOrEqual(7);
        const paginadas: ActivityRecord[] = [];
        let cursor = "";
        for (let pagina = 0; pagina < 200; pagina++) {
          const corpo = await ler<{ itens: ActivityRecord[] }>(`/tarefas/atividade?limite=3${cursor}`, "b");
          if (corpo.itens.length === 0) break;
          paginadas.push(...corpo.itens);
          const ultima = corpo.itens[corpo.itens.length - 1]!;
          cursor = `&ate=${encodeURIComponent(ultima.at)}&ateId=${encodeURIComponent(ultima.id)}`;
        }
        expect(paginadas.map((a) => a.id)).toEqual(todas.itens.map((a) => a.id));
        expect(new Set(paginadas.map((a) => a.id)).size).toBe(paginadas.length);
        // `ate` sozinho é exclusivo: nada do próprio instante
        const antes = await ler<{ itens: ActivityRecord[] }>(`/tarefas/atividade?limite=200&ate=${encodeURIComponent(INSTANTE_REPETIDO)}`, "b");
        for (const a of antes.itens) expect(a.at < INSTANTE_REPETIDO).toBe(true);
      });

      it("`ator` e `objetoId` filtram, e o filtro nunca revela Atividade de Tarefa oculta", async () => {
        const doB = await ler<{ itens: ActivityRecord[] }>(`/tarefas/atividade?limite=200&ator=${espaco.membros.b.id}`, "b");
        expect(doB.itens.length).toBeGreaterThanOrEqual(7);
        for (const a of doB.itens) expect(a.actor.id).toBe(espaco.membros.b.id);
        const daOculta = await ler<{ itens: ActivityRecord[] }>(`/tarefas/atividade?limite=200&objetoId=${tarefaOculta}`, "b");
        expect(daOculta.itens).toEqual([]);
        const doDono = await ler<{ itens: ActivityRecord[] }>(`/tarefas/atividade?limite=200&objetoId=${tarefaOculta}`, "proprietario");
        expect(doDono.itens.map((a) => a.id)).toContain("act_usos_oculta");
      });

      it("recusas da Atividade: limite 0 ou 201, `ate` que não é instante, `ateId` sem `ate` e chave desconhecida são 400", async () => {
        const urls = [
          "/tarefas/atividade?limite=0",
          "/tarefas/atividade?limite=201",
          "/tarefas/atividade?ate=ontem",
          `/tarefas/atividade?ateId=act_1`,
          "/tarefas/atividade?x=1",
          `/tarefas/atividade?ator=${"x".repeat(65)}`,
          `/tarefas/atividade?objetoId=${"x".repeat(65)}`,
        ];
        for (const url of urls) expect((await pedir(url, TOKENS_DOS_PERFIS.proprietario)).statusCode, url).toBe(400);
        expect((await pedir("/tarefas/atividade", TOKENS_DOS_PERFIS.proprietario)).statusCode).toBe(200);
        expect((await pedir("/tarefas/usos?x=1", TOKENS_DOS_PERFIS.proprietario)).statusCode).toBe(400);
      });

      it("sem token é 401, e o Membro suspenso é 403", async () => {
        for (const url of ["/tarefas/usos", `/tarefas/sucessao?membroId=${espaco.membros.a.id}`, "/tarefas/atividade"]) {
          expect((await pedir(url)).statusCode, url).toBe(401);
          expect((await pedir(url, TOKENS_DE_VAZAMENTO.suspenso)).statusCode, url).toBe(403);
        }
      });
    });
  }
});
