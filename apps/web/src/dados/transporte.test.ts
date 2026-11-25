/**
 * `transporteHttp`/`transporteEmMemoria` contra um `fetch` falso — nenhuma
 * rede real, nenhum `apps/api` no ar (o Plan 01-04, que cria as rotas, é a
 * onda seguinte). Prova o contrato HTTP exato que `01-04-PLAN.md` define e
 * os casos de erro de transporte que `store.ts` (Task 2) precisa distinguir.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { DIFERENCA_VAZIA, type Diferenca } from "@n1/dominio";
import type { OperationResult } from "@n1/dominio/state";
import type { DataState } from "@n1/dominio/state";
import { desfechoDaGravacao, transporteEmMemoria, transporteHttp, type PedidoDeGravacao, type RespostaDeGravacao, type Transporte } from "./transporte";

function respostaFalsa(status: number, corpo: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => corpo,
  } as Response;
}

/**
 * D-11: as duas implementações reais de `Transporte` devolvem SEMPRE a lista de
 * respostas (uma por chamada, em ordem); a união `resposta | lista` do tipo é
 * só para as fakes de teste do store. Este auxiliar falha se a lista não vier.
 */
async function gravarLista(transporte: Transporte, pedido: PedidoDeGravacao): Promise<readonly RespostaDeGravacao[]> {
  const retorno = await transporte.gravar(pedido);
  if (!Array.isArray(retorno)) throw new Error("esperava a lista de respostas (D-11)");
  return retorno as readonly RespostaDeGravacao[];
}

async function gravarPrimeira(transporte: Transporte, pedido: PedidoDeGravacao): Promise<RespostaDeGravacao> {
  const lista = await gravarLista(transporte, pedido);
  expect(lista).toHaveLength(1);
  const primeira = lista[0];
  if (!primeira) throw new Error("lista vazia");
  return primeira;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

const DIFERENCA_EXEMPLO: Diferenca = {
  gravados: [{ colecao: "tasks", id: "tsk_x", dados: { id: "tsk_x" }, ordem: 1 }],
  removidos: [],
};

describe("transporteHttp — gravar", () => {
  it("(a) monta URL, header e corpo — args serializados (Date vira marcador) e revisao", async () => {
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { ok: true, value: { id: "cmt_1" }, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    await gravarLista(transporte, {
      chamadas: [{ nome: "addTaskComment", args: [new Date("2026-01-01T00:00:00.000Z"), "x"] }],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, opcoes] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/operacoes/addTaskComment");
    expect(opcoes.method).toBe("POST");
    expect(opcoes.headers).toEqual({ "content-type": "application/json", authorization: "Bearer tok" });
    const corpo = JSON.parse(opcoes.body as string) as { args: unknown[]; revisao: number };
    expect(corpo.revisao).toBe(7);
    expect(corpo.args[0]).toEqual({ $tipo: "Date", iso: "2026-01-01T00:00:00.000Z" });
    expect(corpo.args[1]).toBe("x");
  });

  it("(b) 200 vira tipo: diferenca com resultado/diferenca/revisao/revisaoAnterior", async () => {
    fetchMock.mockResolvedValueOnce(
      respostaFalsa(200, { ok: true, value: { id: "cmt_1" }, diferenca: DIFERENCA_EXEMPLO, revisao: 8, revisaoAnterior: 7 }),
    );
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const resposta = await gravarPrimeira(transporte, {
      chamadas: [{ nome: "addTaskComment", args: ["tsk_x", { content: "x" }] }],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(resposta.tipo).toBe("diferenca");
    if (resposta.tipo !== "diferenca") throw new Error("esperava diferenca");
    expect(resposta.resultado).toEqual({ ok: true, value: { id: "cmt_1" } });
    expect(resposta.diferenca).toEqual(DIFERENCA_EXEMPLO);
    expect(resposta.revisao).toBe(8);
    expect(resposta.revisaoAnterior).toBe(7);
  });

  it("(c) 409 vira tipo: conflito", async () => {
    fetchMock.mockResolvedValueOnce(respostaFalsa(409, { ok: false, conflito: true, error: "Outra alteração entrou antes desta." }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const resposta = await gravarPrimeira(transporte, {
      chamadas: [{ nome: "addTaskComment", args: ["tsk_x", { content: "x" }] }],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(resposta).toEqual({ tipo: "conflito", erro: "Outra alteração entrou antes desta." });
  });

  it("(d) 401 vira tipo: falha com sessaoExpirada", async () => {
    fetchMock.mockResolvedValueOnce(respostaFalsa(401, { ok: false, error: "Sessão inválida." }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const resposta = await gravarPrimeira(transporte, {
      chamadas: [{ nome: "addTaskComment", args: ["tsk_x", { content: "x" }] }],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(resposta.tipo).toBe("falha");
    if (resposta.tipo !== "falha") throw new Error("esperava falha");
    expect(resposta.sessaoExpirada).toBe(true);
  });

  it("(e) exceção de rede depois de o pedido sair vira tipo: incerta (Fechamento · Frente A, U-226: o servidor pode ter gravado)", async () => {
    fetchMock.mockRejectedValueOnce(new Error("net down"));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const resposta = await gravarPrimeira(transporte, {
      chamadas: [{ nome: "addTaskComment", args: ["tsk_x", { content: "x" }] }],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(resposta.tipo).toBe("incerta");
  });

  it("(f) zero chamadas vira uma lista com a falha de hoje, sem chamar fetch", async () => {
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const lista = await gravarLista(transporte, {
      chamadas: [],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(lista).toEqual([{ tipo: "falha", erro: "Esta ação não passa por uma operação do domínio e não foi gravada." }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("(g) duas chamadas disparam dois fetch em ordem e devolvem as duas diferenças, na ordem das chamadas (D-11)", async () => {
    fetchMock
      .mockResolvedValueOnce(respostaFalsa(200, { ok: true, value: { id: "chat_1" }, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 }))
      .mockResolvedValueOnce(respostaFalsa(200, { ok: true, value: undefined, diferenca: DIFERENCA_VAZIA, revisao: 9, revisaoAnterior: 8 }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const lista = await gravarLista(transporte, {
      chamadas: [
        { nome: "createChatSession", args: [{ title: "Pergunta" }] },
        { nome: "sendChatMessage", args: ["chat_1", "Pergunta"] },
      ],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: { id: "chat_1" } },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((fetchMock.mock.calls[0] as [string])[0]).toBe("http://api/operacoes/createChatSession");
    expect((fetchMock.mock.calls[1] as [string])[0]).toBe("http://api/operacoes/sendChatMessage");
    expect(lista.map((r) => r.tipo)).toEqual(["diferenca", "diferenca"]);
    expect(lista.map((r) => (r.tipo === "diferenca" ? [r.revisaoAnterior, r.revisao] : null))).toEqual([
      [7, 8],
      [8, 9],
    ]);
  });

  it("(g2) a lista para na primeira resposta que não for diferença: conflito na segunda chamada não dispara a terceira", async () => {
    fetchMock
      .mockResolvedValueOnce(respostaFalsa(200, { ok: true, value: undefined, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 }))
      .mockResolvedValueOnce(respostaFalsa(409, { ok: false, conflito: true, error: "Outra alteração entrou antes desta." }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const lista = await gravarLista(transporte, {
      chamadas: [
        { nome: "createChatSession", args: [{ title: "Pergunta" }] },
        { nome: "sendChatMessage", args: ["chat_1", "Pergunta"] },
        { nome: "sendChatMessage", args: ["chat_1", "Outra"] },
      ],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lista.map((r) => r.tipo)).toEqual(["diferenca", "conflito"]);
  });

  it("(j) 500 sem corpo de erro usa a frase padrão", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => { throw new Error("sem corpo"); } } as unknown as Response);
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const resposta = await gravarPrimeira(transporte, {
      chamadas: [{ nome: "addTaskComment", args: ["tsk_x", { content: "x" }] }],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(resposta).toEqual({ tipo: "falha", erro: "O servidor não respondeu." });
  });

  it("(k) WR-07: uma recusa de domínio (`diferenca` com ok:false) encerra a lista — a segunda chamada não vai ao servidor", async () => {
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { ok: false, error: "A sessão não aceita mensagem.", diferenca: DIFERENCA_VAZIA, revisao: 7, revisaoAnterior: 7 }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const lista = await gravarLista(transporte, {
      chamadas: [
        { nome: "createChatSession", args: [{ title: "Pergunta" }] },
        { nome: "sendChatMessage", args: ["chat_1", "Pergunta"] },
      ],
      revisao: 7,
      copia: {} as DataState,
      resultado: { ok: true, value: undefined },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ tipo: "diferenca", resultado: { ok: false } });
  });
});

describe("transporteHttp — prazo do pedido (WR-03)", () => {
  const pedido: PedidoDeGravacao = {
    chamadas: [{ nome: "addTaskComment", args: ["tsk_x", { content: "x" }] }],
    revisao: 7,
    copia: {} as DataState,
    resultado: { ok: true, value: undefined },
  };

  it("(a) todo pedido leva um AbortSignal de prazo", async () => {
    fetchMock
      .mockResolvedValueOnce(respostaFalsa(200, { ok: true, value: undefined, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 }))
      .mockResolvedValueOnce(respostaFalsa(200, { data: { tasks: [] }, revisao: 8, ordens: {}, sessao: { memberId: "mem_maryane" } }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    await gravarLista(transporte, pedido);
    await transporte.hidratar();

    for (const [, opcoes] of fetchMock.mock.calls as [string, RequestInit][]) {
      expect(opcoes.signal).toBeInstanceOf(AbortSignal);
    }
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("(b) o prazo estourar no POST vira `incerta` (o servidor pode ter gravado) com a frase do prazo", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const resposta = await gravarPrimeira(transporte, pedido);

    expect(resposta).toEqual({ tipo: "incerta", erro: "O servidor demorou demais para responder." });
  });

  // Fechamento · Frente A (U-226): era "uma falha de rede comum NÃO é `incerta`". O `fetch` não diz se o pedido chegou
  // à api antes de a rede cair; na auditoria, o proxy abortou em 30 s e as Tarefas nasceram mesmo assim.
  it("(c) a rede que cai com o pedido a caminho também é `incerta`, com a frase da conexão (nunca 'não gravou')", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    expect(await gravarPrimeira(transporte, pedido)).toEqual({ tipo: "incerta", erro: "A conexão com o servidor caiu antes da resposta." });
  });

  it("(d) o prazo estourar enquanto lê o corpo da resposta também vira `incerta`", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => {
        throw new DOMException("The operation timed out.", "TimeoutError");
      },
    } as unknown as Response);
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    expect(await gravarPrimeira(transporte, pedido)).toEqual({ tipo: "incerta", erro: "O servidor demorou demais para responder." });
  });

  it("(e) hidratar() com o prazo estourado devolve a falha em vez de pendurar", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    expect(await transporte.hidratar()).toEqual({ tipo: "falha", erro: "O servidor demorou demais para responder." });
  });

  it("(f) `obterToken()` que nunca responde vira falha depois do prazo, sem chamar fetch", async () => {
    vi.useFakeTimers();
    try {
      const transporte = transporteHttp({ apiUrl: "http://api", obterToken: () => new Promise<string | undefined>(() => undefined) });

      const gravando = gravarPrimeira(transporte, pedido);
      await vi.advanceTimersByTimeAsync(45_001);

      // O pedido nem saiu: é recusa (nada foi gravado), não incerta.
      expect(await gravando).toEqual({ tipo: "falha", erro: "A sessão demorou demais para responder. Tente de novo." });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

/* ── Fechamento · Frente A (U-226): os três desfechos de uma gravação ─────────────────────────────────── */

describe("transporteHttp — confirmada, recusada ou incerta (U-226)", () => {
  const pedido: PedidoDeGravacao = {
    chamadas: [{ nome: "createTask", args: [{ listId: "lst_x", title: "Tarefa 06" }] }],
    revisao: 7,
    copia: {} as DataState,
    resultado: { ok: true, value: undefined },
  };
  const transporte = () => transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
  const comCorpo = (status: number, corpo: unknown) => fetchMock.mockResolvedValueOnce(respostaFalsa(status, corpo));

  it("CONFIRMADA: 200 com `ok: true`", async () => {
    comCorpo(200, { ok: true, value: { id: "tsk_1" }, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 });
    expect(desfechoDaGravacao(await gravarPrimeira(transporte(), pedido))).toBe("confirmada");
  });

  it("RECUSADA: o domínio (200 com `ok: false`), a validação (400), o acesso (403), o conflito (409), a sessão (401) e o 500 da api; nada foi gravado", async () => {
    const casos: Array<[number, unknown]> = [
      [200, { ok: false, error: "Esta Lista está arquivada e não recebe Tarefas novas.", diferenca: DIFERENCA_VAZIA, revisao: 7, revisaoAnterior: 7 }],
      [400, { ok: false, error: 'Entrada inválida para "createTask".' }],
      [403, { ok: false, error: "Seu acesso foi suspenso.", codigo: "SUSPENSO" }],
      [409, { ok: false, conflito: true, error: "Outra alteração entrou antes desta." }],
      [401, { ok: false, error: "Sessão inválida." }],
      [500, { ok: false, error: "Erro interno." }],
    ];
    for (const [status, corpo] of casos) {
      comCorpo(status, corpo);
      const resposta = await gravarPrimeira(transporte(), pedido);
      expect(desfechoDaGravacao(resposta), `status ${status}`).toBe("recusada");
      expect(resposta.tipo, `status ${status}`).not.toBe("incerta");
    }
    // A recusa leva a frase de quem recusou.
    comCorpo(403, { ok: false, error: "Seu acesso foi suspenso.", codigo: "SUSPENSO" });
    expect(await gravarPrimeira(transporte(), pedido)).toEqual({ tipo: "falha", erro: "Seu acesso foi suspenso." });
  });

  it("INCERTA: 502, 503 e 504 do caminho (o proxy respondeu, a api pode ter gravado), sem ler o corpo deles", async () => {
    for (const status of [502, 503, 504]) {
      const json = vi.fn(async () => ({ error: "<html>Bad Gateway</html>" }));
      fetchMock.mockResolvedValueOnce({ ok: false, status, json } as unknown as Response);
      expect(await gravarPrimeira(transporte(), pedido), `status ${status}`).toEqual({ tipo: "incerta", erro: "O servidor ficou indisponível antes de responder." });
      expect(json).not.toHaveBeenCalled();
    }
  });

  it("INCERTA: o 200 cujo corpo não chega inteiro (a api rodou a operação, e só a resposta se perdeu)", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected end of JSON input"); } } as unknown as Response);
    const resposta = await gravarPrimeira(transporte(), pedido);
    expect(resposta).toEqual({ tipo: "incerta", erro: "A resposta do servidor chegou incompleta." });
    expect(desfechoDaGravacao(resposta)).toBe("incerta");
  });

  it("depois de uma incerta a chamada seguinte do mesmo gesto NÃO sai (como depois de uma recusa)", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const lista = await gravarLista(transporte(), {
      ...pedido,
      chamadas: [
        { nome: "createChatSession", args: [{ title: "Pergunta" }] },
        { nome: "sendChatMessage", args: ["chat_1", "Pergunta"] },
      ],
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lista.map((r) => r.tipo)).toEqual(["incerta"]);
  });

  it("um argumento que não serializa (a data inválida) nunca sai: recusa, não incerta", async () => {
    const resposta = await gravarPrimeira(transporte(), { ...pedido, chamadas: [{ nome: "addTaskComment", args: ["tsk_x", new Date(Number.NaN)] }] });
    expect(resposta.tipo).toBe("falha");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // Revisão do fechamento: com o navegador sabidamente sem rede, o pedido nem sai. Só ANTES do envio; a rede que cai
  // depois de o pedido sair continua incerta (o caso (c) do prazo).
  it("o navegador sem rede (`navigator.onLine` falso): nada sai, nem o pedido do token, e é RECUSA com a frase própria", async () => {
    const obterToken = vi.fn(async () => "tok");
    try {
      vi.stubGlobal("navigator", { onLine: false });
      const resposta = await gravarPrimeira(transporteHttp({ apiUrl: "http://api", obterToken }), pedido);
      expect(resposta).toEqual({ tipo: "falha", erro: "Sem conexão com a internet: nada foi enviado." });
      expect(desfechoDaGravacao(resposta)).toBe("recusada");
      expect(fetchMock).not.toHaveBeenCalled();
      expect(obterToken).not.toHaveBeenCalled();

      // Com a rede de volta, o mesmo pedido sai como sempre.
      vi.stubGlobal("navigator", { onLine: true });
      comCorpo(200, { ok: true, value: { id: "tsk_1" }, diferenca: DIFERENCA_VAZIA, revisao: 8, revisaoAnterior: 7 });
      expect(desfechoDaGravacao(await gravarPrimeira(transporteHttp({ apiUrl: "http://api", obterToken }), pedido))).toBe("confirmada");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("`desfechoDaGravacao` no transporte em memória: a cópia que vira o estado é confirmada", () => {
    const estado = { data: {} as DataState, revisao: 2, ordens: {}, memberId: "" };
    expect(desfechoDaGravacao({ tipo: "estado", resultado: { ok: true, value: undefined }, estado })).toBe("confirmada");
    expect(desfechoDaGravacao({ tipo: "estado", resultado: { ok: false, error: "não" }, estado })).toBe("recusada");
  });
});

describe("transporteHttp — hidratar", () => {
  it("(h) 200 vira EstadoDoServidor com memberId de sessao.memberId", async () => {
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { data: { tasks: [] }, revisao: 3, ordens: { tasks: { tsk_x: 1 } }, sessao: { memberId: "mem_maryane" } }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });

    const r = await transporte.hidratar();

    if ("tipo" in r) throw new Error("esperava sucesso");
    expect(r.memberId).toBe("mem_maryane");
    expect(r.revisao).toBe(3);
    expect(r.ordens).toEqual({ tasks: { tsk_x: 1 } });
  });
});

describe("transporteHttp — revisaoAtual (checklist E2)", () => {
  it("pergunta só a revisão, com a sessão", async () => {
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { revisao: 42 }));
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
    expect(await transporte.revisaoAtual?.()).toBe(42);
    expect(fetchMock).toHaveBeenCalledWith("http://api/estado/revisao", { headers: { authorization: "Bearer tok" }, signal: expect.any(AbortSignal) });
  });

  it("sem sessão, erro HTTP, rede caída ou corpo estranho: não sabe (undefined)", async () => {
    expect(await transporteHttp({ apiUrl: "http://api", obterToken: async () => undefined }).revisaoAtual?.()).toBeUndefined();
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
    fetchMock.mockResolvedValueOnce(respostaFalsa(500, {}));
    expect(await transporte.revisaoAtual?.()).toBeUndefined();
    fetchMock.mockRejectedValueOnce(new Error("rede"));
    expect(await transporte.revisaoAtual?.()).toBeUndefined();
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { revisao: "9" }));
    expect(await transporte.revisaoAtual?.()).toBeUndefined();
  });
});

/*
  Revisão do U-005 (segunda passada, G4): `lerRevisao` diz POR QUE não soube. O primeiro caso morava em
  `features/shell/casca-wp2.test.ts`; veio para cá no Fechamento · Frente A, com o 403 e o token atrasado.
*/
describe("transporteHttp — lerRevisao e hidratar dizem o porquê (U-005)", () => {
  it("o transporte de produção diz o porquê: sem token ou 401 é `semSessao`; 500, rede e corpo estranho são `falha`; `revisaoAtual` segue em `undefined`", async () => {
    const semToken = transporteHttp({ apiUrl: "http://api", obterToken: async () => undefined });
    expect(await semToken.lerRevisao?.()).toEqual({ tipo: "semSessao" });
    expect(await semToken.revisaoAtual?.()).toBeUndefined();
    expect(await semToken.hidratar()).toEqual({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
    expect(fetchMock).not.toHaveBeenCalled();

    const comToken = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
    fetchMock.mockResolvedValueOnce(respostaFalsa(401, {}));
    expect(await comToken.lerRevisao?.()).toEqual({ tipo: "semSessao" });
    fetchMock.mockResolvedValueOnce(respostaFalsa(500, {}));
    expect(await comToken.lerRevisao?.()).toEqual({ tipo: "falha" });
    fetchMock.mockRejectedValueOnce(new Error("rede"));
    expect(await comToken.lerRevisao?.()).toEqual({ tipo: "falha" });
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { revisao: "9" }));
    expect(await comToken.lerRevisao?.()).toEqual({ tipo: "falha" });
    fetchMock.mockResolvedValueOnce(respostaFalsa(200, { revisao: 42 }));
    expect(await comToken.lerRevisao?.()).toEqual({ tipo: "revisao", revisao: 42 });
    fetchMock.mockResolvedValueOnce(respostaFalsa(401, {}));
    expect(await comToken.hidratar()).toEqual({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
  });

  it("Fechamento · Frente A: o 403 é perda de acesso, com a frase da api (na pergunta da revisão e em `GET /estado`); `revisaoAtual` segue em `undefined`", async () => {
    const transporte = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
    fetchMock.mockResolvedValueOnce(respostaFalsa(403, { ok: false, error: "Seu acesso foi suspenso.", codigo: "SUSPENSO" }));
    expect(await transporte.lerRevisao?.()).toEqual({ tipo: "semAcesso", motivo: "Seu acesso foi suspenso." });
    fetchMock.mockResolvedValueOnce(respostaFalsa(403, { ok: false, error: "Sua participação neste Espaço de Trabalho foi encerrada.", codigo: "REMOVIDO" }));
    expect(await transporte.hidratar()).toEqual({ tipo: "falha", erro: "Sua participação neste Espaço de Trabalho foi encerrada.", semAcesso: true });
    // Sem frase no corpo, a reserva (nunca "Sem conexão").
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403, json: async () => { throw new SyntaxError("sem corpo"); } } as unknown as Response);
    expect(await transporte.lerRevisao?.()).toEqual({ tipo: "semAcesso", motivo: "Você não tem mais acesso a este Espaço de Trabalho." });
    fetchMock.mockResolvedValueOnce(respostaFalsa(403, { ok: false, error: "Seu acesso foi suspenso." }));
    expect(await transporte.revisaoAtual?.()).toBeUndefined();
  });

  it("Fechamento · Frente A: o token que não chega a tempo é da sessão (`sessaoLenta`), não queda do servidor, e nenhum pedido sai", async () => {
    vi.useFakeTimers();
    try {
      const transporte = transporteHttp({ apiUrl: "http://api", obterToken: () => new Promise<string | undefined>(() => undefined) });

      const lendo = transporte.lerRevisao?.();
      await vi.advanceTimersByTimeAsync(45_001);
      expect(await lendo).toEqual({ tipo: "sessaoLenta" });

      const hidratando = transporte.hidratar();
      await vi.advanceTimersByTimeAsync(45_001);
      expect(await hidratando).toEqual({ tipo: "falha", erro: "A sessão demorou demais para responder. Tente de novo.", sessaoLenta: true });
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("transporteEmMemoria", () => {
  it("(i) gravar devolve uma lista de um elemento, do tipo estado, com data === copia, sem fetch", async () => {
    const transporte = transporteEmMemoria();
    const copia = { tasks: [] } as unknown as DataState;
    const resultado: OperationResult<unknown> = { ok: true, value: undefined };

    const resposta = await gravarPrimeira(transporte, { chamadas: [], revisao: 5, copia, resultado });

    expect(resposta.tipo).toBe("estado");
    if (resposta.tipo !== "estado") throw new Error("esperava estado");
    expect(resposta.estado.data).toBe(copia);
    expect(resposta.estado.revisao).toBe(6);
    expect(resposta.resultado).toBe(resultado);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("hidratar devolve falha — sem servidor nas rotas públicas", async () => {
    const transporte = transporteEmMemoria();
    const r = await transporte.hidratar();
    expect("tipo" in r && r.tipo === "falha").toBe(true);
  });
});
