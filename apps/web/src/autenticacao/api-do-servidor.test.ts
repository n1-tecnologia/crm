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

import { postarNaApi } from "./api-do-servidor";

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
