/**
 * `GET /tarefas/digesto`, `GET /tarefas/minhas` e `GET /tarefas/estatisticas` (Fase 18, 18-10, D-18-06 dentro de D-18-11).
 *
 * Com Postgres local (`describeComBanco`) e `TZ=America/Sao_Paulo` (a unidade systemd e o teste usam o mesmo fuso): para os
 * sete perfis, com o relógio do teste fixo, o digesto, a página de Minhas Tarefas e os instantes concluídos são os que o
 * domínio daria sobre o estado recortado por `visibilidadePara`, e o `total` das Notificações é o que `notificacoesDoMembro`
 * dá hoje. O digesto é lembrado por Membro, revisão e minuto. Roda com o cache desligado e ligado.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Id, Member } from "@n1/dominio";
import { isTerminalCategory, notificacoesDoMembro, statusCategory } from "@n1/dominio/derive";
import { recortarRegistro, visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { janelaDoResumo, PERIODOS_DO_RESUMO, tarefasConcluidasDoMembro } from "@n1/dominio/derive-resumo";
import { digestoDoMembro, LIMITE_DO_DIGESTO, type RecorteDasMinhas } from "@n1/dominio/digesto-do-membro";
import { recortesDeTarefas } from "@n1/dominio/recortes-de-tarefas";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { criarConsultasDeTarefas } from "../servicos/tarefas/consultas";
import { describeComBanco, prepararBancoCrm } from "../testes/banco-crm";
import { limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, TOKENS_DE_VAZAMENTO, type EspacoDeVazamento } from "../testes/espaco-de-vazamento";
import { appDosPerfis, membroDoPerfil, PERFIS, prepararPerfisExtras, TOKENS_DOS_PERFIS, type Perfil, type PerfisExtras } from "../testes/perfis-de-tarefas";
import { relogioFixo } from "../testes/relogio";

// Espia a função do domínio sem trocá-la: a prova de que o digesto é lembrado é contar quantas vezes ela rodou.
vi.mock("@n1/dominio/digesto-do-membro", async (importarOriginal) => {
  const original = await importarOriginal<typeof import("@n1/dominio/digesto-do-membro")>();
  return { ...original, digestoDoMembro: vi.fn(original.digestoDoMembro) };
});

const RECORTES: readonly RecorteDasMinhas[] = ["minhas", "abertas", "vencidas", "hoje", "semana", "todas"];
type Registro = { id: Id; publicShare?: { secret: string }; [chave: string]: unknown };
interface CorpoDoDigesto {
  ok: true;
  revisao: number;
  digesto: ReturnType<typeof digestoDoMembro>;
}
interface CorpoDasMinhas {
  ok: true;
  revisao: number;
  itens: Registro[];
  total: number;
  contagens: Record<RecorteDasMinhas, number>;
}

const ids = (itens: ReadonlyArray<{ readonly id: Id }>): Id[] => itens.map((t) => t.id);
const umDia = 24 * 60 * 60 * 1000;

describeComBanco("GET /tarefas/digesto, /tarefas/minhas e /tarefas/estatisticas — contra o banco real", () => {
  let espaco: EspacoDeVazamento;
  let extras: PerfisExtras;
  let app: ReturnType<typeof appDosPerfis>;
  const relogio = relogioFixo(new Date());
  const agora = () => relogio.agora();

  const membro = (perfil: Perfil): Member => membroDoPerfil(espaco, extras, perfil);
  const visivelDe = (perfil: Perfil) => visibilidadePara(espaco.estado, membro(perfil).id).estado;
  const pedir = (url: string, token?: string) =>
    app.inject({ method: "GET", url, ...(token ? { headers: { authorization: `Bearer ${token}` } } : {}) });
  const ler = async <T>(url: string, perfil: Perfil): Promise<T> => {
    const r = await pedir(url, TOKENS_DOS_PERFIS[perfil]);
    expect(r.statusCode, `${url}: ${r.body.slice(0, 300)}`).toBe(200);
    return r.json() as T;
  };

  beforeAll(async () => {
    if (process.env.TZ !== "America/Sao_Paulo") {
      throw new Error(`Este teste exige TZ=America/Sao_Paulo (a unidade da api roda com ele); TZ atual: ${process.env.TZ ?? "(não definido)"}`);
    }
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("digestos");
    extras = prepararPerfisExtras(espaco);
    const e = espaco.estado;
    // Cada perfil recebe duas Tarefas que ele vê: uma aberta e vencida, e outra concluída há dois dias, para os recortes e as
    // estatísticas não serem triviais. A concluída não muda o Status: as contas do domínio é que decidem o que contam.
    const usadas = new Set<Id>();
    const hoje = agora().getTime();
    for (const perfil of PERFIS) {
      const dele = membroDoPerfil(espaco, extras, perfil);
      const visiveis = new Set(visibilidadePara(e, dele.id).estado.tasks.map((t) => t.id));
      const candidatas = e.tasks.filter((t) => !usadas.has(t.id) && visiveis.has(t.id) && t.lifecycle === "ativo" && t.parentTaskId === undefined);
      const vencida = candidatas.find((t) => !isTerminalCategory(statusCategory(e, t)));
      if (!vencida) throw new Error(`o seed precisa de uma Tarefa aberta que ${perfil} veja`);
      usadas.add(vencida.id);
      const concluida = candidatas.find((t) => t.id !== vencida.id);
      if (!concluida) throw new Error(`o seed precisa de duas Tarefas que ${perfil} veja`);
      usadas.add(concluida.id);
      const ator = { kind: "member" as const, id: dele.id };
      vencida.assignees = [...vencida.assignees, ator];
      vencida.dueDate = { form: "civilDay", value: new Date(hoje - 10 * umDia).toISOString().slice(0, 10) };
      concluida.assignees = [...concluida.assignees, ator];
      concluida.completedAt = new Date(hoje - 2 * umDia).toISOString();
    }
    await semearEspacoDeVazamento(espaco);
    app = appDosPerfis(espaco, extras, { tarefas: { consultas: criarConsultasDeTarefas({ relogio }) } });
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
        relogio.definir(agora());
      });

      for (const perfil of PERFIS) {
        it(`${perfil}: o digesto tem o total das Notificações e as contagens que o estado recortado dá, e as Tarefas citadas chegam recortadas`, async () => {
          const { digesto, revisao } = await ler<CorpoDoDigesto>("/tarefas/digesto", perfil);
          const visivel = visivelDe(perfil);
          const id = membro(perfil).id;
          const notificacoes = notificacoesDoMembro(visivel, id, agora(), { itens: [], total: 0 });
          const recortes = recortesDeTarefas(visivel, id, agora());
          expect(revisao).toBeGreaterThan(0);
          expect(digesto.notificacoes.total).toBe(notificacoes.total);
          expect(digesto.notificacoes.totais.vencidas).toBe(notificacoes.vencidas.length);
          expect(digesto.contagens).toEqual({
            minhas: recortes.minhas.length,
            abertas: recortes.abertas.length,
            vencidas: recortes.vencidas.length,
            hoje: recortes.hoje.length,
            semana: recortes.semana.length,
            todas: recortes.todas.length,
          });
          // o corpo inteiro é o que a função do domínio daria
          expect(digesto).toEqual(JSON.parse(JSON.stringify(digestoDoMembro(visivel, id, agora()))));
          // as listas vêm cortadas, com o total exato ao lado
          expect(digesto.abertas.itens.length).toBeLessThanOrEqual(LIMITE_DO_DIGESTO);
          expect(digesto.abertas.total).toBeGreaterThanOrEqual(digesto.abertas.itens.length);
          // as Tarefas citadas chegam como `recortarRegistro` daria
          for (const item of [...digesto.abertas.itens, ...digesto.hoje, ...digesto.notificacoes.vencidas, ...digesto.notificacoes.bloqueadas]) {
            const original = espaco.estado.tasks.find((t) => t.id === item.id)!;
            expect(item, `Tarefa ${item.id}`).toEqual(JSON.parse(JSON.stringify(recortarRegistro("tasks", original, espaco.estado, id))));
          }
          if (perfil !== "proprietario" && perfil !== "administrador") expect(JSON.stringify(digesto)).not.toContain(espaco.segredos.link);
        });

        it(`${perfil}: Minhas Tarefas pagina cada recorte na ordem do domínio, com as seis contagens exatas`, async () => {
          const visivel = visivelDe(perfil);
          const id = membro(perfil).id;
          const recortes = recortesDeTarefas(visivel, id, agora());
          for (const recorte of RECORTES) {
            const esperado = recortes[recorte];
            const primeira = await ler<CorpoDasMinhas>(`/tarefas/minhas?recorte=${recorte}&limite=3`, perfil);
            const segunda = await ler<CorpoDasMinhas>(`/tarefas/minhas?recorte=${recorte}&limite=3&deslocamento=3`, perfil);
            expect(ids(primeira.itens), recorte).toEqual(ids(esperado.slice(0, 3)));
            expect(ids(segunda.itens), recorte).toEqual(ids(esperado.slice(3, 6)));
            expect(primeira.total, recorte).toBe(esperado.length);
            expect(primeira.contagens).toEqual({
              minhas: recortes.minhas.length,
              abertas: recortes.abertas.length,
              vencidas: recortes.vencidas.length,
              hoje: recortes.hoje.length,
              semana: recortes.semana.length,
              todas: recortes.todas.length,
            });
          }
        });

        it(`${perfil}: as estatísticas devolvem os instantes concluídos das duas janelas de cada período`, async () => {
          const visivel = visivelDe(perfil);
          for (const periodo of PERIODOS_DO_RESUMO) {
            const janela = janelaDoResumo(periodo, agora(), visivel.workspace.locale.timezone);
            const esperado = tarefasConcluidasDoMembro(visivel, membro(perfil).id, janela.anteriorInicio.getTime(), janela.fim.getTime());
            const corpo = await ler<{ ok: true; revisao: number; concluidas: number[] }>(`/tarefas/estatisticas?periodo=${periodo}`, perfil);
            expect(corpo.concluidas, `${perfil} ${periodo}`).toEqual(esperado);
          }
        });
      }

      it("o seed do teste dá o que contar: o Proprietário tem uma vencida, uma concluída e uma página que corta", async () => {
        const { digesto } = await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
        expect(digesto.contagens.vencidas).toBeGreaterThan(0);
        expect(digesto.vencidaMaisAntiga).toBeDefined();
        const { concluidas } = await ler<{ concluidas: number[] }>("/tarefas/estatisticas?periodo=semana", "proprietario");
        expect(concluidas.length).toBeGreaterThan(0);
        const paginaFinal = await ler<CorpoDasMinhas>("/tarefas/minhas?recorte=todas&limite=200&deslocamento=200", "proprietario");
        expect(paginaFinal.itens).toEqual([]);
        expect(paginaFinal.total).toBe(recortesDeTarefas(visivelDe("proprietario"), membro("proprietario").id, agora()).todas.length);
        const pequena = await ler<CorpoDasMinhas>("/tarefas/minhas?recorte=todas&limite=2", "proprietario");
        expect(pequena.itens).toHaveLength(2);
        expect(pequena.total).toBeGreaterThan(2);
      });

      it("recusas: recorte desconhecido, limite 0 ou 201, deslocamento negativo, período inválido e chave desconhecida são 400", async () => {
        const urls = [
          "/tarefas/minhas?recorte=outra",
          "/tarefas/minhas?recorte=todas&limite=201",
          "/tarefas/minhas?recorte=todas&limite=0",
          "/tarefas/minhas?recorte=todas&deslocamento=-1",
          "/tarefas/minhas?recorte=todas&deslocamento=1.5",
          "/tarefas/minhas?x=1",
          "/tarefas/estatisticas?periodo=decada",
          "/tarefas/estatisticas",
          "/tarefas/estatisticas?periodo=semana&membroId=outro",
          "/tarefas/digesto?x=1",
          "/tarefas/digesto?membroId=outro",
        ];
        for (const url of urls) expect((await pedir(url, TOKENS_DOS_PERFIS.proprietario)).statusCode, url).toBe(400);
        expect((await pedir("/tarefas/minhas?recorte=todas&limite=200", TOKENS_DOS_PERFIS.proprietario)).statusCode).toBe(200);
      });

      it("não existe parâmetro de Membro: o digesto de A nunca traz o que é só de B", async () => {
        const deA = await ler<CorpoDoDigesto>("/tarefas/digesto", "a");
        const deB = await ler<CorpoDoDigesto>("/tarefas/digesto", "b");
        expect(deA.digesto).toEqual(JSON.parse(JSON.stringify(digestoDoMembro(visivelDe("a"), membro("a").id, agora()))));
        expect(deB.digesto).toEqual(JSON.parse(JSON.stringify(digestoDoMembro(visivelDe("b"), membro("b").id, agora()))));
        const minhasDeB = await ler<CorpoDasMinhas>("/tarefas/minhas?recorte=minhas&limite=200", "b");
        for (const item of minhasDeB.itens) expect((item.assignees as Array<{ id: Id }>).some((a) => a.id === membro("b").id), item.id).toBe(true);
      });

      it("sem token é 401, e o Membro suspenso é 403", async () => {
        for (const url of ["/tarefas/digesto", "/tarefas/minhas?recorte=todas", "/tarefas/estatisticas?periodo=semana"]) {
          expect((await pedir(url)).statusCode, url).toBe(401);
          expect((await pedir(url, TOKENS_DE_VAZAMENTO.suspenso)).statusCode, url).toBe(403);
        }
      });
    });
  }

  describe("o digesto é lembrado por Membro, revisão e minuto (cache ligado)", () => {
    beforeEach(() => {
      vi.stubEnv("CACHE_DO_ESPACO", "on");
      vi.stubEnv("CACHE_DO_ESPACO_CONGELAR", "1");
      cacheDoEspaco().invalidar(espaco.workspaceId);
      // o relógio parte do começo de um minuto, para `avancar(30_000)` ficar no mesmo minuto
      relogio.definir(new Date(Math.floor(Date.now() / 60_000) * 60_000));
      vi.mocked(digestoDoMembro).mockClear();
    });

    it("duas chamadas no mesmo minuto calculam uma vez; o minuto seguinte e outro Membro calculam de novo", async () => {
      const calculos = () => vi.mocked(digestoDoMembro).mock.calls.length;
      const primeiro = await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
      expect(calculos()).toBe(1);
      relogio.avancar(30_000);
      const segundo = await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
      expect(calculos()).toBe(1);
      expect(segundo).toEqual(primeiro);
      await ler<CorpoDoDigesto>("/tarefas/digesto", "b");
      expect(calculos()).toBe(2);
      relogio.avancar(60_000);
      await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
      expect(calculos()).toBe(3);
    });

    it("uma gravação sobe a revisão e a leitura seguinte calcula de novo", async () => {
      const calculos = () => vi.mocked(digestoDoMembro).mock.calls.length;
      await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
      await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
      expect(calculos()).toBe(1);
      cacheDoEspaco().invalidar(espaco.workspaceId);
      await ler<CorpoDoDigesto>("/tarefas/digesto", "proprietario");
      expect(calculos()).toBe(2);
    });
  });
});
