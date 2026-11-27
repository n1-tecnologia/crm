/**
 * `GET /tarefas?q=` (Fase 18, 18-10, D-18-05 e D-18-10 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`): a Busca de Tarefas roda no servidor sobre `visibilidadePara` do estado inteiro,
 * e para os sete perfis o que volta é exatamente o que o predicado de `buscar/page.tsx` acharia no estado recortado sem os
 * inativos. Arquivada só a pedido, lixeira nunca, texto literal (`%`, `_`, `.*`), tetos de `q` e `limite`, e a lista das
 * próximas Reuniões de alguém (sem `q`). Roda com o cache desligado e ligado.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id, Member } from "@n1/dominio";
import { buscarTarefas } from "@n1/dominio/consultas-de-tarefas";
import { isTerminalCategory, statusCategory } from "@n1/dominio/derive";
import { recortarRegistro, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { semInativos } from "@n1/dominio/fatias-do-estado";
import { CP } from "@n1/dominio/operations";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import { limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, TOKENS_DE_VAZAMENTO, type EspacoDeVazamento } from "../testes/espaco-de-vazamento";
import { appDosPerfis, membroDoPerfil, PERFIS, prepararPerfisExtras, TOKENS_DOS_PERFIS, type Perfil, type PerfisExtras } from "../testes/perfis-de-tarefas";

type Registro = { id: Id; title?: string; publicShare?: { secret: string }; [chave: string]: unknown };
interface CorpoDaBusca {
  ok: true;
  revisao: number;
  itens: Registro[];
  total: number;
}

const TERMO_PAGAR = "ZQXPAGAR";
const TERMO_CICLO = "ZQXCICLO";
const TERMO_LINK = "ZQXLINK";
const TITULO_LITERAL = "Desconto 50%_off .* literal ZQXLITERAL";

describeComBanco("GET /tarefas?q= — a Busca de Tarefas no servidor, contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  let extras: PerfisExtras;
  let app: ReturnType<typeof appDosPerfis>;
  let arquivada: Id;
  let naLixeira: Id;
  let literal: Id;
  let reuniaoDoThiago: Id;

  const membro = (perfil: Perfil): Member => membroDoPerfil(espaco, extras, perfil);
  const pedir = (url: string, token?: string) =>
    app.inject({ method: "GET", url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) });
  const buscar = async (perfil: Perfil, consulta: string) => {
    const r = await pedir(`/tarefas?${consulta}`, TOKENS_DOS_PERFIS[perfil]);
    expect(r.statusCode, r.body.slice(0, 300)).toBe(200);
    return r.json() as CorpoDaBusca;
  };
  const visivelDe = (perfil: Perfil) => visibilidadePara(espaco.estado, membro(perfil).id).estado;
  const ids = (itens: ReadonlyArray<{ readonly id: Id }>): Id[] => itens.map((t) => t.id);

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("busca");
    extras = prepararPerfisExtras(espaco);
    const e = espaco.estado;
    // todas as contas a pagar (Lista que quase ninguém alcança) ganham um termo único
    for (const t of e.tasks) if (t.listId === CP.listId) t.title = `${t.title} ${TERMO_PAGAR}`;
    const prospeccao = e.tasks.filter((t) => t.listId === "lst_prospeccao" && t.lifecycle === "ativo" && t.parentTaskId === undefined);
    const [daLixeira, dasArquivadas, ativa, doLink, comLiteral] = prospeccao;
    if (!daLixeira || !dasArquivadas || !ativa || !doLink || !comLiteral) throw new Error("o seed precisa de cinco Tarefas ativas em lst_prospeccao");
    daLixeira.title = `${TERMO_CICLO} na lixeira`;
    daLixeira.lifecycle = "naLixeira";
    dasArquivadas.title = `${TERMO_CICLO} arquivada`;
    dasArquivadas.lifecycle = "arquivado";
    ativa.title = `${TERMO_CICLO} ativa`;
    comLiteral.title = TITULO_LITERAL;
    arquivada = dasArquivadas.id;
    naLixeira = daLixeira.id;
    literal = comLiteral.id;
    const comLink = e.tasks.find((t) => t.id === espaco.segredos.tarefaComLink);
    if (!comLink) throw new Error("o seed precisa da Tarefa com link público");
    comLink.title = `${comLink.title} ${TERMO_LINK}`;
    // as Reuniões do Thiago: Tipo + Responsável, sem `q`
    const reuniao = e.tasks.find(
      (t) => t.taskTypeId === "tt_reuniao_com" && t.lifecycle === "ativo" && t.assignees.some((a) => a.id === "mem_thiago") && !isTerminalCategory(statusCategory(e, t)),
    );
    if (!reuniao) throw new Error("o seed precisa de uma Reunião do Thiago");
    reuniaoDoThiago = reuniao.id;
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
        it(`${perfil}: achar uma conta a pagar devolve o que o predicado da tela acharia no estado recortado, e quem não a vê recebe total 0`, async () => {
          const corpo = await buscar(perfil, `q=${TERMO_PAGAR.toLowerCase()}&limite=50`);
          const esperado = buscarTarefas(semInativos(visivelDe(perfil)).estado, { q: TERMO_PAGAR, incluirArquivadas: false, limite: 50 });
          expect(ids(corpo.itens)).toEqual(ids(esperado.itens));
          expect(corpo.total).toBe(esperado.total);
          expect(corpo.revisao).toBeGreaterThan(0);
          // cada Tarefa chega como `recortarRegistro` daria
          for (const item of corpo.itens) {
            const original = espaco.estado.tasks.find((t) => t.id === item.id)!;
            expect(item, `Tarefa ${item.id}`).toEqual(JSON.parse(JSON.stringify(recortarRegistro("tasks", original, espaco.estado, membro(perfil).id))));
          }
          if (perfil === "b" || perfil === "convidado" || perfil === "a") {
            // quem não vê Contas a pagar não recebe nenhuma
            const veLista = visivelDe(perfil).tasks.some((t) => t.listId === CP.listId);
            if (!veLista) {
              expect(corpo.itens).toEqual([]);
              expect(corpo.total).toBe(0);
            }
          }
          if (perfil === "proprietario") expect(corpo.total).toBeGreaterThan(0);
          if (perfil === "nomeado") expect(ids(corpo.itens)).toEqual([extras.tarefaDoCampo]);
        });
      }

      it("o termo de título que B alcança só chega a B se a Tarefa é dele, e o segredo do link público sai vazio a quem não administra", async () => {
        const doDono = await buscar("proprietario", `q=${TERMO_LINK}`);
        const deB = await buscar("b", `q=${TERMO_LINK}`);
        const esperadoB = buscarTarefas(semInativos(visivelDe("b")).estado, { q: TERMO_LINK, incluirArquivadas: false, limite: 10 });
        expect(ids(deB.itens)).toEqual(ids(esperadoB.itens));
        const nosDois = doDono.itens.find((t) => t.id === espaco.segredos.tarefaComLink);
        expect(nosDois?.publicShare?.secret).toBe(espaco.segredos.link);
        const deBComLink = deB.itens.find((t) => t.id === espaco.segredos.tarefaComLink);
        if (deBComLink) expect(deBComLink.publicShare?.secret).toBe("");
        expect(JSON.stringify(deB)).not.toContain(espaco.segredos.link);
      });

      it("a arquivada e a da lixeira com o mesmo termo: sem incluirArquivadas nenhuma delas, com incluirArquivadas=1 só a arquivada", async () => {
        const sem = await buscar("proprietario", `q=${TERMO_CICLO}&limite=50`);
        expect(sem.itens.map((t) => t.title).sort()).toEqual([`${TERMO_CICLO} ativa`]);
        expect(sem.total).toBe(1);
        const com = await buscar("proprietario", `q=${TERMO_CICLO}&incluirArquivadas=1&limite=50`);
        expect(ids(com.itens)).toContain(arquivada);
        expect(ids(com.itens)).not.toContain(naLixeira);
        expect(com.total).toBe(2);
        const explicitoZero = await buscar("proprietario", `q=${TERMO_CICLO}&incluirArquivadas=0`);
        expect(ids(explicitoZero.itens)).not.toContain(arquivada);
        // paridade com o domínio sobre o estado recortado COM os inativos
        const esperado = buscarTarefas(visivelDe("proprietario"), { q: TERMO_CICLO, incluirArquivadas: true, limite: 50 });
        expect(ids(com.itens)).toEqual(ids(esperado.itens));
      });

      it("`%`, `_` e `.*` casam como texto, e o total é exato com o limite menor que o total", async () => {
        for (const termo of ["%_", "50%", "_off", ".*"]) {
          const corpo = await buscar("proprietario", `q=${encodeURIComponent(termo)}&limite=50`);
          const esperado = buscarTarefas(semInativos(visivelDe("proprietario")).estado, { q: termo, incluirArquivadas: false, limite: 50 });
          expect(ids(corpo.itens), termo).toEqual(ids(esperado.itens));
          expect(ids(corpo.itens), termo).toContain(literal);
          // nenhum caractere vira padrão: toda Tarefa que volta traz o termo, literal, num dos três campos da busca
          for (const item of corpo.itens) {
            const campos = [item.title, item.readableId, item.description].filter((c): c is string => typeof c === "string");
            expect(campos.some((c) => c.toLowerCase().includes(termo)), `${termo} em ${item.id}`).toBe(true);
          }
        }
        const todas = await buscar("proprietario", "q=de&limite=1");
        expect(todas.itens).toHaveLength(1);
        expect(todas.total).toBeGreaterThan(1);
        const esperado = buscarTarefas(semInativos(visivelDe("proprietario")).estado, { q: "de", incluirArquivadas: false, limite: 1 });
        expect(todas.total).toBe(esperado.total);
      });

      it("sem `q`, `responsavelId` + `tipoId` + `abertas=1` lista as próximas Reuniões de alguém (200)", async () => {
        const corpo = await buscar("proprietario", "responsavelId=mem_thiago&tipoId=tt_reuniao_com&abertas=1&limite=50");
        const esperado = buscarTarefas(semInativos(visivelDe("proprietario")).estado, {
          incluirArquivadas: false,
          responsavelId: "mem_thiago",
          tipoId: "tt_reuniao_com",
          abertas: true,
          limite: 50,
        });
        expect(ids(corpo.itens)).toEqual(ids(esperado.itens));
        expect(corpo.total).toBe(esperado.total);
        expect(ids(corpo.itens)).toContain(reuniaoDoThiago);
        // só `responsavelId` e só `tipoId` também bastam
        expect((await pedir("/tarefas?responsavelId=mem_thiago", TOKENS_DOS_PERFIS.proprietario)).statusCode).toBe(200);
        expect((await pedir("/tarefas?tipoId=tt_reuniao_com", TOKENS_DOS_PERFIS.proprietario)).statusCode).toBe(200);
      });

      it("recusas: `q` de 1 ou de 101 caracteres, `limite` 0 ou 51, chave desconhecida, e nada para procurar são 400", async () => {
        const longa = "x".repeat(101);
        const urls = [
          "/tarefas?q=a",
          `/tarefas?q=${longa}`,
          `/tarefas?q=${"x".repeat(100)}`,
          "/tarefas?q=ab&limite=51",
          "/tarefas?q=ab&limite=0",
          "/tarefas?q=ab&x=1",
          "/tarefas?q=ab&incluirArquivadas=2",
          "/tarefas",
          "/tarefas?abertas=1",
          "/tarefas?q=%20%20",
        ];
        const status: Record<string, number> = {};
        for (const url of urls) status[url] = (await pedir(url, TOKENS_DOS_PERFIS.proprietario)).statusCode;
        expect(status["/tarefas?q=a"]).toBe(400);
        expect(status[`/tarefas?q=${longa}`]).toBe(400);
        expect(status[`/tarefas?q=${"x".repeat(100)}`]).toBe(200);
        expect(status["/tarefas?q=ab&limite=51"]).toBe(400);
        expect(status["/tarefas?q=ab&limite=0"]).toBe(400);
        expect(status["/tarefas?q=ab&x=1"]).toBe(400);
        expect(status["/tarefas?q=ab&incluirArquivadas=2"]).toBe(400);
        expect(status["/tarefas"]).toBe(400);
        expect(status["/tarefas?abertas=1"]).toBe(400);
        expect(status["/tarefas?q=%20%20"]).toBe(400);
        const recusa = await pedir("/tarefas?q=a", TOKENS_DOS_PERFIS.proprietario);
        expect(recusa.json()).toMatchObject({ ok: false });
      });

      it("sem token é 401, e o Membro suspenso é 403", async () => {
        expect((await pedir("/tarefas?q=ab")).statusCode).toBe(401);
        expect((await pedir("/tarefas?q=ab", TOKENS_DE_VAZAMENTO.suspenso)).statusCode).toBe(403);
      });
    });
  }
});
