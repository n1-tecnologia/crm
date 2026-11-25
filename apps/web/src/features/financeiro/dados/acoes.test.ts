/**
 * As Server Actions do Financeiro (`escreverNoFinanceiro`) contra `fetch` e `clienteDoServidor` mockados: nenhuma
 * rede real, nenhum `apps/api` no ar. Prova o que vai ao Toast quando a gravação falha antes de ter resposta (U-064):
 * a causa em pt-BR, pela mesma `causaDaQueda` da leitura, nunca o "fetch failed" do Node; e, sem o endereço da api
 * configurado, uma frase para quem usa a tela, nunca o nome da variável de ambiente.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `leitura.ts` e `cliente-servidor.ts` abrem com `import "server-only"`, que lança fora do bundler do Next (ver `leitura.test.ts`).
vi.mock("server-only", () => ({}));
// `revalidatePath` só roda quando a gravação dá certo; aqui nenhuma dá.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const getSessionMock = vi.fn();

vi.mock("@/autenticacao/cliente-servidor", () => ({
  clienteDoServidor: vi.fn(async () => ({
    auth: { getSession: getSessionMock },
  })),
}));

import { executarWorkflow, importarPlanoDeContas, removerLinhaDoPlanoDeContas, salvarAliquotas, type ResultadoDaAcao } from "./acoes";

/** As gravações cujo erro a tela põe num Toast: Produtos, Notas fiscais e Workflows, e o Plano de contas. */
const GRAVACOES: Array<[string, () => Promise<ResultadoDaAcao>]> = [
  ["salvarAliquotas", () => salvarAliquotas("p1", { porcentagemProduto: "3" })],
  ["executarWorkflow", () => executarWorkflow("tria-invoice-emit")],
  ["importarPlanoDeContas", () => importarPlanoDeContas({ empresa: "tria", tipo: "pagar", linhas: [] })],
  ["removerLinhaDoPlanoDeContas", () => removerLinhaDoPlanoDeContas("l1")],
];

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

describe("a gravação do Financeiro que fica sem resposta (U-064)", () => {
  it.each(GRAVACOES)("%s: a causa da queda vai ao Toast em pt-BR, nunca o «fetch failed» do Node", async (_nome, gravar) => {
    fetchMock.mockRejectedValueOnce(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } }));

    const resultado = await gravar();

    expect(resultado).toEqual({ ok: false, erro: "Não foi possível falar com o serviço do Financeiro: o serviço recusou a conexão." });
  });

  it("sem código conhecido na causa, a frase genérica da leitura, ainda em pt-BR", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));

    const resultado = await executarWorkflow("tria-invoice-mark-7days");

    expect(resultado).toEqual({ ok: false, erro: "Não foi possível falar com o serviço do Financeiro: sem conexão com o servidor." });
    expect(JSON.stringify(resultado)).not.toContain("fetch failed");
  });

  it("o tempo esgotado diz que a conexão demorou demais", async () => {
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }));

    const resultado = await salvarAliquotas("p1", { porcentagemServico: "5" });

    expect(resultado).toEqual({ ok: false, erro: "Não foi possível falar com o serviço do Financeiro: a conexão demorou demais." });
  });
});

describe("a gravação do Financeiro sem o endereço da api (U-064)", () => {
  it("diz a quem usa a tela que ela não está configurada, sem o nome da variável de ambiente, e nada sai", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", undefined);

    const resultado = await removerLinhaDoPlanoDeContas("l1");

    expect(resultado).toEqual({ ok: false, erro: "A gravação no Financeiro não está configurada neste ambiente: avise o time técnico." });
    expect(JSON.stringify(resultado)).not.toContain("NEXT_PUBLIC_API_URL");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
