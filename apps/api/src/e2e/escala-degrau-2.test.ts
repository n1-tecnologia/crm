/**
 * O gate local do Degrau 2 da Fase 18 (18-20, D-18-11/D-18-12/D-18-13): a estrutura, a fatia de uma Lista, a busca, o
 * digesto e as contagens na escala do relato (~6.500 Tarefas ativas, 400 inativas, uma Lista arquivada), num Postgres local,
 * com o cache por revisão ligado.
 *
 * O que se afirma é só contagem e razão (bytes da estrutura contra os de `GET /estado`, o que entra e o que não entra no
 * corpo, acerto do cache, `linhasLidas`, `idasEVoltas`). Nenhum milissegundo absoluto é afirmado: os tempos saem como linhas
 * `MEDIDA <nome> <valor>` na saída, para `18-PROVAS.md`. Um número de Docker nunca vira promessa de tempo de tela.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { DataState, Id, Member } from "@n1/dominio";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista, semInativos } from "@n1/dominio/fatias-do-estado";
import { CP } from "@n1/dominio/operations/financeiro-base";
import { LISTA_CONTAS_A_RECEBER_ID, LISTA_SOLICITACOES_DE_PAGAMENTO_ID } from "@n1/dominio/estruturas-fixas";
import { buildApp } from "../app";
import { opcoesDoLogger } from "../observabilidade/log";
import { cacheDoEspaco } from "../persistencia/cache-do-espaco";
import { describeComBanco, novoEspacoDeTeste, prepararBancoCrm } from "../testes/banco-crm";
import { limparEspacoGrande, montarEspacoGrande, semearEspacoGrande } from "../testes/espaco-grande";

const ARQUIVADAS = 300;
const NA_LIXEIRA = 100;
const TOKEN = "token-proprietario-escala-2";
/** As Tarefas sintéticas de Contas a pagar que o Espaço grande acrescenta ao que o seed já traz. */
const SINTETICAS_DE_CONTAS_A_PAGAR = 2861;

interface Medida {
  readonly cache: string;
  readonly idasEVoltas: number;
  readonly sqlMs: number;
  readonly hidratarMs: number;
  readonly visibilidadeMs: number;
  readonly serializarMs: number;
  readonly bytes: number;
  readonly linhasLidas: number;
  readonly totalMs: number;
}
interface LinhaDeLog {
  readonly msg?: string;
  readonly rota?: string;
  readonly medicao?: Medida;
}
type Registro = { readonly id: Id; readonly listId?: Id; readonly objectType?: string };
interface CorpoDaEstrutura {
  readonly data: { readonly tasks: Registro[]; readonly activity: Registro[]; readonly lists: Registro[] };
  readonly fatiado: boolean;
}
interface CorpoDaFatia {
  readonly ok: true;
  readonly fatia: { readonly colecoes: { readonly tasks?: Registro[]; readonly activity?: Registro[] } };
}

const medida = (nome: string, valor: number | string): void => {
  // eslint-disable-next-line no-console
  console.log(`MEDIDA ${nome} ${valor}`);
};

describeComBanco("Degrau 2 na escala do relato — estrutura, Lista, busca, digesto e contagens, contra o banco local", () => {
  const workspaceId = novoEspacoDeTeste("escala2");
  const linhas: string[] = [];
  let estado: DataState;
  let proprietario: Member;
  let app: ReturnType<typeof buildApp>;

  const logs = (): LinhaDeLog[] => linhas.map((l) => JSON.parse(l) as LinhaDeLog);
  const leituras = (rota: string): Medida[] =>
    logs()
      .filter((l) => l.msg === "leitura medida" && l.rota === rota)
      .map((l) => l.medicao as Medida);
  const pedir = (url: string) => app.inject({ method: "GET", url, headers: { authorization: `Bearer ${TOKEN}` } });
  /** A primeira leitura depois de esquecer o Espaço (fria) e a segunda (quente), da MESMA rota. */
  const friaEQuente = async (rota: string, url: string): Promise<{ fria: Medida; quente: Medida; corpo: string }> => {
    cacheDoEspaco().invalidar(workspaceId);
    const antes = leituras(rota).length;
    const primeira = await pedir(url);
    expect(primeira.statusCode, primeira.body.slice(0, 200)).toBe(200);
    const segunda = await pedir(url);
    expect(segunda.statusCode).toBe(200);
    const novas = leituras(rota).slice(antes);
    expect(novas).toHaveLength(2);
    return { fria: novas[0] as Medida, quente: novas[1] as Medida, corpo: primeira.body };
  };
  const emitir = (nome: string, m: { fria: Medida; quente: Medida }): void => {
    medida(`${nome}.fria.totalMs`, m.fria.totalMs);
    medida(`${nome}.quente.totalMs`, m.quente.totalMs);
    medida(`${nome}.quente.serializarMs`, m.quente.serializarMs);
    medida(`${nome}.quente.bytes`, m.quente.bytes);
  };

  beforeAll(async () => {
    vi.stubEnv("CACHE_DO_ESPACO", "on");
    await prepararBancoCrm();
    estado = montarEspacoGrande({ arquivadas: ARQUIVADAS, naLixeira: NA_LIXEIRA, listaArquivada: true });
    const dono = estado.members.find((m) => m.id === estado.workspace.ownerMemberId);
    if (!dono?.userId) throw new Error("o seed precisa de um Proprietário com usuário");
    proprietario = dono;

    const antes = performance.now();
    const registros = await semearEspacoGrande(workspaceId, estado);
    medida("semear.ms", Math.round(performance.now() - antes));
    medida("semear.registros", registros);

    cacheDoEspaco().invalidar(workspaceId);
    app = buildApp({
      logger: opcoesDoLogger({ LOG_LEVEL: "info" }, { write: (linha: string) => void linhas.push(linha) }),
      workspaceId,
      verificarToken: async (token) => (token === TOKEN ? { sub: dono.userId as string } : null),
      resolverMembro: async () => proprietario,
    });
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    cacheDoEspaco().invalidar(workspaceId);
    await limparEspacoGrande(workspaceId);
    vi.unstubAllEnvs();
  }, 180_000);

  it("GET /estado/estrutura pesa menos de 5 % de GET /estado, sem Tarefa além das compartilhadas e sem Atividade de Tarefa", async () => {
    const inteiro = await friaEQuente("GET /estado", "/estado");
    const estrutura = await friaEQuente("GET /estado/estrutura", "/estado/estrutura");

    const bytesDoEstado = Buffer.byteLength(inteiro.corpo);
    const bytesDaEstrutura = Buffer.byteLength(estrutura.corpo);
    expect(bytesDaEstrutura).toBeLessThan(bytesDoEstado * 0.05);

    const corpo = JSON.parse(estrutura.corpo) as CorpoDaEstrutura;
    expect(corpo.fatiado).toBe(true);
    // A única Tarefa que a estrutura pode levar é a que foi compartilhada com o Membro por fora do alcance da Lista dela.
    const ativo = semInativos(visibilidadePara(estado, proprietario.id).estado).estado;
    const compartilhadas = estruturaDoEstado(ativo, proprietario.id).tasks.map((t) => t.id).sort();
    expect(corpo.data.tasks.map((t) => t.id).sort()).toEqual(compartilhadas);
    expect(corpo.data.tasks.length).toBeLessThan(50);
    expect(corpo.data.activity.filter((a) => a.objectType === "task")).toHaveLength(0);

    // O cache acertou na 2ª e a estrutura não custa uma ida a mais que o estado.
    expect(estrutura.quente).toMatchObject({ cache: "hit", linhasLidas: 0 });
    expect(estrutura.quente.idasEVoltas).toBeLessThanOrEqual(1);

    medida("estado.bytes", bytesDoEstado);
    medida("estrutura.bytes", bytesDaEstrutura);
    medida("estrutura.razaoDeBytes", Math.round((bytesDaEstrutura / bytesDoEstado) * 10000) / 10000);
    medida("estrutura.tarefasNoCorpo", corpo.data.tasks.length);
    emitir("estado", inteiro);
    emitir("estrutura", estrutura);
    medida("estrutura.fria.linhasLidas", estrutura.fria.linhasLidas);
    medida("estrutura.quente.linhasLidas", estrutura.quente.linhasLidas);
  });

  it("GET /listas/<Contas a pagar>/tarefas traz as 2.861 Tarefas e, na 2ª chamada, acerta o cache (0 linhas, no máximo 1 ida)", async () => {
    const lista = await friaEQuente("GET /listas/:listId/tarefas", `/listas/${CP.listId}/tarefas`);
    const corpo = JSON.parse(lista.corpo) as CorpoDaFatia;
    const doBanco = (corpo.fatia.colecoes.tasks ?? []).filter((t) => t.listId === CP.listId);

    const ativo = semInativos(visibilidadePara(estado, proprietario.id).estado).estado;
    const esperadas = (fatiaDaLista(ativo, CP.listId).tasks ?? []).filter((t) => t.listId === CP.listId);
    expect(doBanco.length).toBe(esperadas.length);
    expect(doBanco.length).toBeGreaterThanOrEqual(SINTETICAS_DE_CONTAS_A_PAGAR);
    // A Atividade da fatia é só a `Status alterado` das Tarefas da Lista (a Lente do Financeiro lê dela o `pagoEm`).
    expect((corpo.fatia.colecoes.activity ?? []).length).toBeGreaterThan(0);

    expect(lista.quente).toMatchObject({ cache: "hit", linhasLidas: 0 });
    expect(lista.quente.idasEVoltas).toBeLessThanOrEqual(1);

    medida("lista.contasAPagar.tarefas", doBanco.length);
    medida("lista.contasAPagar.atividades", (corpo.fatia.colecoes.activity ?? []).length);
    emitir("lista.contasAPagar", lista);
    medida("lista.contasAPagar.quente.linhasLidas", lista.quente.linhasLidas);
    medida("lista.contasAPagar.quente.idasEVoltas", lista.quente.idasEVoltas);

    // As outras duas Listas do Financeiro (a de mais Tarefas, depois de Contas a pagar), só para a tabela de medidas.
    for (const [nome, id] of [
      ["solicitacoes", LISTA_SOLICITACOES_DE_PAGAMENTO_ID],
      ["contasAReceber", LISTA_CONTAS_A_RECEBER_ID],
    ] as const) {
      const outra = await friaEQuente("GET /listas/:listId/tarefas", `/listas/${id}/tarefas`);
      expect(outra.quente).toMatchObject({ cache: "hit", linhasLidas: 0 });
      emitir(`lista.${nome}`, outra);
    }
  });

  it("a busca, o digesto e as contagens respondem do cache na 2ª chamada (0 linhas lidas, 1 ida)", async () => {
    const busca = await friaEQuente("GET /tarefas", `/tarefas?q=${encodeURIComponent("Sintética 12")}`);
    const achadas = JSON.parse(busca.corpo) as { total: number; itens: Registro[] };
    expect(achadas.total).toBeGreaterThan(0);
    expect(achadas.itens.length).toBeGreaterThan(0);
    expect(busca.quente).toMatchObject({ cache: "hit", linhasLidas: 0 });

    const digesto = await friaEQuente("GET /tarefas/digesto", "/tarefas/digesto");
    expect(digesto.quente).toMatchObject({ cache: "hit", linhasLidas: 0 });

    const contagens = await friaEQuente("GET /listas/contagens", "/listas/contagens");
    expect(contagens.quente).toMatchObject({ cache: "hit", linhasLidas: 0 });
    const doCorpo = JSON.parse(contagens.corpo) as { contagens: Record<string, { total: number }> };
    expect(doCorpo.contagens[CP.listId]?.total).toBeGreaterThanOrEqual(SINTETICAS_DE_CONTAS_A_PAGAR);

    for (const [nome, m] of [
      ["busca", busca],
      ["digesto", digesto],
      ["contagens", contagens],
    ] as const) {
      expect(m.quente.idasEVoltas).toBeLessThanOrEqual(1);
      emitir(nome, m);
    }
    medida("busca.total", achadas.total);
    medida("busca.itens", achadas.itens.length);
  });
});
