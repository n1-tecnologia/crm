/**
 * Fase 18 (D-18-09, D-18-11): arquivados e lixeira só chegam quando a tela pede.
 *
 * Duas camadas, sem rede real:
 *   - `transporteHttp.inativos` contra um `fetch` falso (URL, Bearer, 200, 404 da api velha, falha);
 *   - `carregarInativos` do store contra um `Transporte` falso: a fatia entra pela fila, depois da
 *     gravação em voo, sem atropelar gravação pendente nem baixar a revisão do servidor, e volta a ser
 *     pedida depois de cada re-hidratação enquanto a tela que a pediu está aberta.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { addTaskComment } from "@n1/dominio/operations";
import { DIFERENCA_VAZIA, type Ordens } from "@n1/dominio";
import { inativosDe, ordensDaFatia, semInativos, type FatiaDoEstado } from "@n1/dominio/fatias-do-estado";
import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";
import { transporteHttp, type EstadoDoServidor, type RespostaDeGravacao, type RespostaDeInativos, type Transporte } from "./transporte";
import { criarStore, fatiaComoDiferenca } from "./store";

const ARQUIVADA = "tsk_cp_konq";
const COM_COMENTARIO = "tsk_cp_trafego";

function achar(estado: DataState, id: Id): Task {
  const t = estado.tasks.find((x) => x.id === id);
  if (!t) throw new Error(`sem ${id}`);
  return t;
}

/** `ordem = índice` — o mesmo que `GET /estado` devolveria. */
function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

/** O Espaço no servidor (com uma Tarefa arquivada), a carga normal que a tela recebe e a fatia que a rota nova devolveria. */
function montarCenario() {
  const servidor = buildSeed();
  achar(servidor, ARQUIVADA).lifecycle = "arquivado";
  const ordensDoServidor = ordensDeTodasAsColecoes(servidor);
  const { estado: carga } = semInativos(servidor);
  const colecoes = inativosDe(servidor, "tudo");
  const fatia: FatiaDoEstado = { colecoes, ordens: ordensDaFatia(ordensDoServidor, colecoes) };
  return { servidor, carga, ordensDaCarga: ordensCom(ordensDoServidor, carga), fatia };
}

/** As ordens do servidor só dos ids que a carga traz. */
function ordensCom(ordens: Ordens, estado: DataState): Ordens {
  const saida: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor) || !ordens[colecao]) continue;
    const porId: Record<string, number> = {};
    for (const registro of valor) {
      const id = (registro as { readonly id?: string }).id;
      const ordem = id === undefined ? undefined : ordens[colecao]?.[id];
      if (id !== undefined && ordem !== undefined) porId[id] = ordem;
    }
    saida[colecao] = porId;
  }
  return saida;
}

type InativosMock = ReturnType<typeof vi.fn<NonNullable<Transporte["inativos"]>>>;

interface TransporteFalso extends Transporte {
  readonly gravarMock: ReturnType<typeof vi.fn<Transporte["gravar"]>>;
  readonly hidratarMock: ReturnType<typeof vi.fn<Transporte["hidratar"]>>;
  readonly inativosMock: InativosMock;
}

function transporteFalso(): TransporteFalso {
  const gravarMock = vi.fn<Transporte["gravar"]>();
  const hidratarMock = vi.fn<Transporte["hidratar"]>();
  const inativosMock = vi.fn<NonNullable<Transporte["inativos"]>>();
  gravarMock.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  hidratarMock.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  inativosMock.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  return { gravar: gravarMock, hidratar: hidratarMock, inativos: inativosMock, gravarMock, hidratarMock, inativosMock };
}

function respostaDaFatia(fatia: FatiaDoEstado, revisao: number, sequencia = 0): RespostaDeInativos {
  return { tipo: "fatia", revisao, sequencia, fatia };
}

let cenario: ReturnType<typeof montarCenario>;
let transporte: TransporteFalso;
let store: ReturnType<typeof criarStore>;

beforeEach(() => {
  cenario = montarCenario();
  transporte = transporteFalso();
  store = criarStore({
    sessao: { memberId: "mem_maryane" },
    estadoInicial: { data: cenario.carga, revisao: 7, ordens: cenario.ordensDaCarga, sequencia: 100 },
    transporte,
  });
});

describe("fatiaComoDiferenca (pura)", () => {
  it("um RegistroGravado por registro, com a ordem da fatia; sem ordem vai ao fim", () => {
    const tarefa = achar(cenario.servidor, ARQUIVADA);
    const diferenca = fatiaComoDiferenca({ colecoes: { tasks: [tarefa] }, ordens: { tasks: { [ARQUIVADA]: 4 } } });
    expect(diferenca.removidos).toEqual([]);
    expect(diferenca.gravados).toEqual([{ colecao: "tasks", id: ARQUIVADA, dados: tarefa, ordem: 4 }]);

    const semOrdem = fatiaComoDiferenca({ colecoes: { tasks: [tarefa] }, ordens: {} });
    expect(semOrdem.gravados[0]?.ordem).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("não inclui coleção que a fatia não traz", () => {
    expect(fatiaComoDiferenca({ colecoes: {}, ordens: {} }).gravados).toEqual([]);
  });
});

describe("transporteHttp.inativos", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const resposta = (status: number, corpo: unknown): Response => ({ ok: status >= 200 && status < 300, status, json: async () => corpo }) as Response;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("chama GET /estado/inativos?parte=tudo com o Bearer e devolve a fatia", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true, revisao: 9, sequencia: 120, fatia: cenario.fatia }));
    const http = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const r = await http.inativos?.("tudo");

    const [url, opcoes] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/estado/inativos?parte=tudo");
    expect(opcoes.headers).toEqual({ authorization: "Bearer tok" });
    expect(r).toMatchObject({ tipo: "fatia", revisao: 9, sequencia: 120 });
  });

  it("parte=lista leva o id da Lista na consulta", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true, revisao: 9, sequencia: 1, fatia: { colecoes: {}, ordens: {} } }));
    const http = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
    await http.inativos?.("lista", "lst_a&b");
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe("http://api/estado/inativos?parte=lista&lista=lst_a%26b");
  });

  it("404 é semRota: a api velha ainda manda os inativos em GET /estado (D-18-11)", async () => {
    fetchMock.mockResolvedValueOnce(resposta(404, { ok: false, error: "Rota não encontrada" }));
    const http = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
    expect(await http.inativos?.("tudo")).toEqual({ tipo: "semRota" });
  });

  it("5xx, 400 e rede viram falha com a frase; corpo sem fatia também", async () => {
    const http = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    fetchMock.mockResolvedValueOnce(resposta(500, { ok: false, error: "quebrou" }));
    expect(await http.inativos?.("tudo")).toEqual({ tipo: "falha", erro: "quebrou" });

    fetchMock.mockResolvedValueOnce(resposta(400, { ok: false, error: "Entrada inválida: parte" }));
    expect(await http.inativos?.("tudo")).toEqual({ tipo: "falha", erro: "Entrada inválida: parte" });

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await http.inativos?.("tudo")).toEqual({ tipo: "falha", erro: "Sem conexão com o servidor." });

    fetchMock.mockResolvedValueOnce(resposta(200, { ok: true, revisao: 1 }));
    expect((await http.inativos?.("tudo"))?.tipo).toBe("falha");
  });

  it("sem token, falha sem sair da máquina", async () => {
    const http = transporteHttp({ apiUrl: "http://api", obterToken: async () => undefined });
    expect((await http.inativos?.("tudo"))?.tipo).toBe("falha");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("carregarInativos — mescla a fatia no confirmado", () => {
  it("a Tarefa arquivada entra em confirmado e data (mesma ordem), sequencia sobe por Math.max e a revisão do servidor não muda", async () => {
    expect(store.getState().data.tasks.some((t) => t.id === ARQUIVADA)).toBe(false);
    transporte.inativosMock.mockResolvedValueOnce(respostaDaFatia(cenario.fatia, 7, 140));

    await store.getState().carregarInativos("tudo");

    expect(transporte.inativosMock).toHaveBeenCalledWith("tudo", undefined);
    const { data, confirmado, ordens, revisaoDoServidor, sequenciaDoServidor } = store.getState();
    expect(achar(data, ARQUIVADA).lifecycle).toBe("arquivado");
    expect(achar(confirmado, ARQUIVADA).lifecycle).toBe("arquivado");
    expect(ordens.tasks?.[ARQUIVADA]).toBe(cenario.fatia.ordens.tasks?.[ARQUIVADA]);
    expect(revisaoDoServidor).toBe(7);
    expect(sequenciaDoServidor).toBe(140);

    // Uma `sequencia` menor não baixa o contador.
    transporte.inativosMock.mockResolvedValueOnce(respostaDaFatia(cenario.fatia, 7, 5));
    await store.getState().carregarInativos("tudo");
    expect(store.getState().sequenciaDoServidor).toBe(140);
    // O upsert por id não duplica o registro.
    expect(store.getState().data.tasks.filter((t) => t.id === ARQUIVADA)).toHaveLength(1);
  });

  it("a Tarefa entra na posição da ordem dela, entre as vizinhas", async () => {
    transporte.inativosMock.mockResolvedValueOnce(respostaDaFatia(cenario.fatia, 7));
    await store.getState().carregarInativos("tudo");
    const ids = store.getState().data.tasks.map((t) => t.id);
    const esperados = cenario.servidor.tasks.map((t) => t.id);
    expect(ids).toEqual(esperados);
  });

  it("semRota: nada muda e a promessa resolve", async () => {
    transporte.inativosMock.mockResolvedValueOnce({ tipo: "semRota" });
    const antes = store.getState().revision;

    await expect(store.getState().carregarInativos("tudo")).resolves.toBeUndefined();

    expect(store.getState().revision).toBe(antes);
    expect(store.getState().data.tasks.some((t) => t.id === ARQUIVADA)).toBe(false);
  });

  it("falha do transporte rejeita a promessa e não mexe no estado", async () => {
    transporte.inativosMock.mockResolvedValueOnce({ tipo: "falha", erro: "Sem conexão com o servidor." });
    await expect(store.getState().carregarInativos("tudo")).rejects.toThrow("Sem conexão com o servidor.");
    expect(store.getState().data.tasks.some((t) => t.id === ARQUIVADA)).toBe(false);
  });

  it("transporte sem `inativos` (rotas públicas): nada é pedido e a promessa resolve", async () => {
    const semInativosNoTransporte: Transporte = { gravar: transporte.gravar, hidratar: transporte.hidratar };
    const outro = criarStore({
      sessao: { memberId: "mem_maryane" },
      estadoInicial: { data: cenario.carga, revisao: 7, ordens: cenario.ordensDaCarga },
      transporte: semInativosNoTransporte,
    });
    await expect(outro.getState().carregarInativos("tudo")).resolves.toBeUndefined();
    expect(transporte.inativosMock).not.toHaveBeenCalled();
  });

  it("fatia de revisão menor que a do servidor: pedida de novo uma vez; se continuar menor, descartada", async () => {
    transporte.inativosMock.mockResolvedValue(respostaDaFatia(cenario.fatia, 3));

    await store.getState().carregarInativos("tudo");

    expect(transporte.inativosMock).toHaveBeenCalledTimes(2);
    expect(store.getState().data.tasks.some((t) => t.id === ARQUIVADA)).toBe(false);
  });

  it("fatia velha na primeira vez e em dia na segunda: a segunda entra", async () => {
    transporte.inativosMock.mockResolvedValueOnce(respostaDaFatia(cenario.fatia, 3)).mockResolvedValueOnce(respostaDaFatia(cenario.fatia, 7));

    await store.getState().carregarInativos("tudo");

    expect(transporte.inativosMock).toHaveBeenCalledTimes(2);
    expect(achar(store.getState().data, ARQUIVADA).lifecycle).toBe("arquivado");
  });
});

describe("carregarInativos — a fila (D-16)", () => {
  it("com uma gravação em voo, só pede e mescla depois da resposta dela; a pendente otimista que sobra continua em `data`", async () => {
    let soltarPrimeira: (resposta: RespostaDeGravacao) => void = () => undefined;
    transporte.gravarMock
      .mockImplementationOnce(() => new Promise<RespostaDeGravacao>((resolve) => (soltarPrimeira = resolve)))
      .mockImplementationOnce(() => new Promise<RespostaDeGravacao>(() => {})); // a segunda nunca responde neste teste
    transporte.inativosMock.mockResolvedValue(respostaDaFatia(cenario.fatia, 8));

    store.getState().run((d, m) => addTaskComment(d, m, COM_COMENTARIO, { content: "um" }));
    const promessa = store.getState().carregarInativos("tudo");
    store.getState().run((d, m) => addTaskComment(d, m, COM_COMENTARIO, { content: "dois" }));

    // A primeira gravação está em voo: a fatia espera.
    await Promise.resolve();
    expect(transporte.inativosMock).not.toHaveBeenCalled();
    expect(store.getState().data.tasks.some((t) => t.id === ARQUIVADA)).toBe(false);

    soltarPrimeira({ tipo: "diferenca", resultado: { ok: true, value: undefined }, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 });
    await promessa;

    expect(transporte.inativosMock).toHaveBeenCalledTimes(1);
    const { data, confirmado, revisaoDoServidor, pendentes } = store.getState();
    expect(revisaoDoServidor).toBe(8);
    expect(achar(confirmado, ARQUIVADA).lifecycle).toBe("arquivado");
    // A gravação "dois" ainda não foi confirmada: continua aplicada em `data`, e a fatia também.
    expect(pendentes).toBe(1);
    expect(achar(data, ARQUIVADA).lifecycle).toBe("arquivado");
    expect(achar(data, COM_COMENTARIO).comments.some((c) => c.content === "dois")).toBe(true);
    expect(achar(confirmado, COM_COMENTARIO).comments.some((c) => c.content === "dois")).toBe(false);
  });
});

describe("partes pedidas e a re-hidratação", () => {
  function hidratacaoDoServidor(revisao: number): EstadoDoServidor {
    // O servidor volta a responder a carga normal: sem o inativo.
    const { estado } = semInativos(cenario.servidor);
    return { data: structuredClone(estado), revisao, ordens: ordensCom(ordensDeTodasAsColecoes(cenario.servidor), estado), memberId: "mem_maryane", sequencia: 100 };
  }

  it("enquanto a tela que pediu está aberta, cada re-hidratação pede a parte de novo, antes de refazer as pendentes", async () => {
    transporte.inativosMock.mockResolvedValue(respostaDaFatia(cenario.fatia, 8));
    transporte.hidratarMock.mockImplementation(async () => hidratacaoDoServidor(8));

    const soltar = store.getState().observarInativos("tudo");
    await store.getState().carregarInativos("tudo");
    expect(transporte.inativosMock).toHaveBeenCalledTimes(1);

    await store.getState().rehidratar();

    // A hidratação trocou o `confirmado` (sem o inativo) e a fatia foi pedida de novo na mesma passada.
    expect(transporte.hidratarMock).toHaveBeenCalledTimes(1);
    expect(transporte.inativosMock).toHaveBeenCalledTimes(2);
    expect(transporte.inativosMock).toHaveBeenLastCalledWith("tudo", undefined);
    expect(achar(store.getState().data, ARQUIVADA).lifecycle).toBe("arquivado");
    expect(store.getState().revisaoDoServidor).toBe(8);

    // Fechada a tela, a re-hidratação deixa de pedir.
    soltar();
    await store.getState().rehidratar();
    expect(transporte.inativosMock).toHaveBeenCalledTimes(2);
    expect(store.getState().data.tasks.some((t) => t.id === ARQUIVADA)).toBe(false);
  });

  it("duas telas na mesma parte contam duas vezes: só a última a fechar deixa de pedir", async () => {
    transporte.inativosMock.mockResolvedValue(respostaDaFatia(cenario.fatia, 8));
    transporte.hidratarMock.mockImplementation(async () => hidratacaoDoServidor(8));

    const soltarA = store.getState().observarInativos("lista", "lst_x");
    const soltarB = store.getState().observarInativos("lista", "lst_x");
    soltarA();
    await store.getState().rehidratar();
    expect(transporte.inativosMock).toHaveBeenCalledTimes(1);
    expect(transporte.inativosMock).toHaveBeenLastCalledWith("lista", "lst_x");

    soltarB();
    await store.getState().rehidratar();
    expect(transporte.inativosMock).toHaveBeenCalledTimes(1);
  });

  it("uma falha ao pedir de novo não derruba a re-hidratação", async () => {
    transporte.inativosMock.mockResolvedValue({ tipo: "falha", erro: "fora do ar" });
    transporte.hidratarMock.mockImplementation(async () => hidratacaoDoServidor(8));
    store.getState().observarInativos("conteineres");

    await expect(store.getState().rehidratar()).resolves.toBeUndefined();
    expect(store.getState().revisaoDoServidor).toBe(8);
  });

  it("sem tela observando, a re-hidratação não pede nada (nem com transporte em memória)", async () => {
    transporte.hidratarMock.mockImplementation(async () => hidratacaoDoServidor(8));
    await store.getState().rehidratar();
    expect(transporte.inativosMock).not.toHaveBeenCalled();
  });
});
