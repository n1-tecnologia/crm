/**
 * Fechamento · Frente D (portão, U-064): `postarNaApi`, o transporte das Server Actions da Sessão 12 (aceitar e
 * reenviar convite, nova senha), contra `fetch` e `clienteDoServidor` dublados. O que ele devolve vai ao Toast: sem o
 * endereço da api, uma frase para quem usa a tela, nunca o nome da variável de ambiente; a frase da api, sem o código
 * de regra nem o plural de máquina.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `cliente-servidor.ts` abre com `import "server-only"`, que lança fora do bundler do Next.
vi.mock("server-only", () => ({}));

const getSessionMock = vi.fn();

vi.mock("./cliente-servidor", () => ({
  clienteDoServidor: vi.fn(async () => ({ auth: { getSession: getSessionMock } })),
}));

import { postarNaApi, PRAZO_DA_SITUACAO_DO_CONVITE_MS, situacaoDoConvite, type SituacaoDoConvite } from "./api-do-servidor";

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  getSessionMock.mockReset();
  getSessionMock.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubEnv("API_URL", undefined);
  vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("postarNaApi: o que vai à tela", () => {
  it("sem o endereço da api, diz o que fazer, sem o nome da variável de ambiente e sem chamar a rede", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", undefined);
    const resposta = await postarNaApi("/convites/reenviar", { membroId: "mem_1" });
    expect(resposta).toEqual({ ok: false, status: 500, erro: "O serviço não está configurado neste ambiente: avise o time técnico." });
    expect(JSON.stringify(resposta)).not.toContain("NEXT_PUBLIC_API_URL");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("a recusa da api chega sem o código de regra e com o plural resolvido", async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ error: "Já há 2 Convite(s) abertos para este e-mail (RN-MEM-07)." }) } as Response);
    const resposta = await postarNaApi("/convites/reenviar", { membroId: "mem_1" });
    expect(resposta).toEqual({ ok: false, status: 409, erro: "Já há 2 Convites abertos para este e-mail." });
  });
});

/**
 * Terceira passada · P3-6 (U-044): a página de nova senha pergunta à api se o convite da conta ainda espera o aceite,
 * pela rota mais leve que já existe (`GET /estado/revisao`): o gancho de autenticação responde 403 `CONVITE_PENDENTE` só
 * ao Membro pendente e 200 ao ativo. Nada aqui lança: a página é um Server Component.
 */
describe("situacaoDoConvite: o convite ainda espera o aceite?", () => {
  const resposta = (status: number, corpo?: unknown): Response =>
    ({ ok: status >= 200 && status < 300, status, json: async () => (corpo === undefined ? Promise.reject(new SyntaxError("sem corpo")) : corpo) }) as Response;

  it("200: o Membro já é ativo, e o convite está aceito; o token vai só no cabeçalho", async () => {
    fetchMock.mockResolvedValueOnce(resposta(200, { revisao: 7 }));
    expect(await situacaoDoConvite()).toBe("aceito");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [endereco, opcoes] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(endereco).toBe("http://api/estado/revisao");
    expect(endereco).not.toContain("tok");
    expect((opcoes.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(opcoes.method ?? "GET").toBe("GET");
    // Revisão do P3-6: a pergunta sempre leva o sinal do prazo.
    expect(opcoes.signal).toBeInstanceOf(AbortSignal);
  });

  it("403 com CONVITE_PENDENTE: o convite ainda espera o aceite; o mesmo código em outro status não conta", async () => {
    fetchMock.mockResolvedValueOnce(resposta(403, { ok: false, error: "Aceite o convite para entrar.", codigo: "CONVITE_PENDENTE" }));
    expect(await situacaoDoConvite()).toBe("pendente");
    // Só o 403 do gancho de autenticação diz pendente: um corpo parecido num 502 do caminho não é a resposta da api.
    fetchMock.mockResolvedValueOnce(resposta(502, { codigo: "CONVITE_PENDENTE" }));
    expect(await situacaoDoConvite()).toBe("desconhecida");
  });

  it("o resto é desconhecido: 403 sem código ou com outro, 401, 500, corpo que não é JSON, sem token, sem api e a rede que cai", async () => {
    fetchMock.mockResolvedValueOnce(resposta(403, { ok: false, error: "Sua conta existe, mas não é Membro deste Espaço de Trabalho." }));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    fetchMock.mockResolvedValueOnce(resposta(403, { ok: false, error: "Sua participação foi suspensa.", codigo: "SUSPENSO" }));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    fetchMock.mockResolvedValueOnce(resposta(401, { ok: false, error: "Sessão inválida ou expirada." }));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    fetchMock.mockResolvedValueOnce(resposta(500, { ok: false, error: "erro" }));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    fetchMock.mockResolvedValueOnce(resposta(403));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    expect(fetchMock).toHaveBeenCalledTimes(6);

    getSessionMock.mockResolvedValueOnce({ data: { session: null } });
    expect(await situacaoDoConvite()).toBe("desconhecida");
    vi.stubEnv("NEXT_PUBLIC_API_URL", undefined);
    expect(await situacaoDoConvite()).toBe("desconhecida");
    // Sem token e sem o endereço da api, nada sai.
    expect(fetchMock).toHaveBeenCalledTimes(6);
    getSessionMock.mockRejectedValueOnce(new Error("cookie ilegível"));
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api");
    expect(await situacaoDoConvite()).toBe("desconhecida");
  });

  /*
   * Revisão do P3-6 (U-044): a api que aceita a conexão e não responde (o pool do Postgres esgotado, um proxy
   * segurando). Sem prazo, a página de nova senha, que espera a pergunta antes de desenhar, ficava carregando até o
   * prazo do undici (uns 300 s) e terminava na tela de erro.
   */
  it("a api que não responde: o prazo curto e próprio corta a espera, e a resposta é desconhecida (o convite de sempre)", async () => {
    // Poucos segundos: a página espera por ele.
    expect(PRAZO_DA_SITUACAO_DO_CONVITE_MS).toBeGreaterThan(0);
    expect(PRAZO_DA_SITUACAO_DO_CONVITE_MS).toBeLessThanOrEqual(5_000);
    // O relógio do prazo, na mão do teste: o `AbortSignal.timeout` de verdade não anda com o relógio falso do Vitest.
    const prazo = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(prazo.signal);
    try {
      // Um fetch que nunca responde sozinho: só o sinal o encerra, como o undici faz com a conexão parada.
      fetchMock.mockImplementationOnce(
        (_endereco: string, opcoes: RequestInit) =>
          new Promise<Response>((_resolver, rejeitar) => {
            opcoes.signal?.addEventListener("abort", () => rejeitar(opcoes.signal?.reason));
          }),
      );
      let situacao: SituacaoDoConvite | undefined;
      const pergunta = situacaoDoConvite().then((valor) => {
        situacao = valor;
      });
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
      expect(timeout).toHaveBeenCalledWith(PRAZO_DA_SITUACAO_DO_CONVITE_MS);
      expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].signal).toBe(prazo.signal);
      // Antes do prazo, a pergunta espera.
      await new Promise((pronto) => setTimeout(pronto, 0));
      expect(situacao).toBeUndefined();

      prazo.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
      await pergunta;
      expect(situacao).toBe("desconhecida");
    } finally {
      timeout.mockRestore();
    }
  });

  it("o prazo estourado (TimeoutError) e o pedido abortado (AbortError), no envio ou no corpo do 403, são desconhecidos", async () => {
    fetchMock.mockRejectedValueOnce(new DOMException("The operation was aborted due to timeout", "TimeoutError"));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    fetchMock.mockRejectedValueOnce(new DOMException("This operation was aborted", "AbortError"));
    expect(await situacaoDoConvite()).toBe("desconhecida");
    // O 403 chegou, mas o corpo parou no meio e o prazo estourou na leitura: sem o código, não é pendente.
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 403,
      json: async (): Promise<unknown> => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
    } as Response);
    expect(await situacaoDoConvite()).toBe("desconhecida");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
