// @vitest-environment jsdom
/**
 * Relato do time (23/11, item 4) e D-18-12: digitar na `/buscar` não perde letras.
 *
 * O `router.replace` do Next roda numa Transition: a URL nova chega DEPOIS da tecla seguinte. Com o campo preso à URL, o
 * React devolvia o valor velho e a letra seguinte era somada a ele. Aqui o roteador de mentira NÃO move `parametros`: o eco
 * da URL é entregue pelo teste, como no navegador, em que ele chega depois. Cada letra é somada ao valor que o campo MOSTRA.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";

const { obterSessao, parametros, roteador } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  parametros: { atual: new URLSearchParams() },
  // Estável: o efeito da pausa depende de `router`, e um objeto novo por render reiniciaria o temporizador.
  roteador: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/buscar",
  useRouter: () => roteador,
  useSearchParams: () => parametros.atual,
}));

import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import BuscarPage from "@/app/(shell)/buscar/page";
import { ATRASO_DA_BUSCA_MS } from "@/dados/tarefas/busca";

const THIAGO = "mem_thiago";

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;
let religar: () => void = () => undefined;

const urlsDe = (caminho: string): URL[] =>
  fetchMock.mock.calls.map((c) => new URL(c[0] as string)).filter((url) => url.pathname === caminho);

/** Os `q` pedidos a um caminho, na ordem. */
const qsDe = (caminho: string): string[] => urlsDe(caminho).map((url) => url.searchParams.get("q") ?? "");

/** O `q` que cada `router.replace` escreveu (o espaço vira `+`, então lê-se por `URL`). */
const escritas = (): string[] => roteador.replace.mock.calls.map((c) => new URL(c[0] as string, "http://x").searchParams.get("q") ?? "");

async function correr(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function campo(): HTMLInputElement {
  return screen.getByPlaceholderText("Nome, identificador (N1-123) ou conteúdo") as HTMLInputElement;
}

/** Cada letra é somada ao valor que o campo mostra naquele momento. */
async function digitar(texto: string, intervaloMs: number) {
  for (const caractere of texto) {
    const alvo = campo();
    act(() => {
      fireEvent.change(alvo, { target: { value: alvo.value + caractere } });
    });
    await correr(intervaloMs);
  }
}

/** O eco da URL (ou uma mudança por fora): troca os parâmetros e renderiza a MESMA árvore. */
function ecoDaUrl(q: string) {
  parametros.atual = q === "" ? new URLSearchParams() : new URLSearchParams({ q });
  act(() => {
    religar();
  });
}

async function montar() {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  const arvore = () => (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        <BuscarPage />
      </StoreProvider>
    </SWRConfig>
  );
  let rerender: (ui: React.ReactElement) => void = () => undefined;
  await act(async () => {
    rerender = render(arvore()).rerender;
  });
  religar = () => rerender(arvore());
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
  parametros.atual = new URLSearchParams();
  roteador.replace.mockReset();
  roteador.push.mockReset();
  fetchMock = vi.fn(async (url: string) => {
    if (new URL(url).pathname === "/tarefas") return resposta(200, { ok: true, revisao: 1, itens: [], total: 0 });
    return resposta(200, { ok: true, itens: [], total: 0 });
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("digitar na Busca (relato 23/11 item 4, D-18-12)", () => {
  it("(a) 'energia solar' a 100 ms por letra termina inteiro no campo, com UMA escrita de URL e UMA busca por grupo depois da pausa", async () => {
    await montar();
    await digitar("energia solar", 100);
    expect(campo().value).toBe("energia solar");

    // Até 249 ms depois da última letra, nada é escrito nem pedido.
    await correr(ATRASO_DA_BUSCA_MS - 100 - 1);
    expect(roteador.replace).not.toHaveBeenCalled();
    for (const caminho of ["/tarefas", "/contatos", "/empresas", "/negocios", "/conversas"]) expect(urlsDe(caminho)).toHaveLength(0);

    await correr(1);
    await correr(0);
    expect(roteador.replace).toHaveBeenCalledTimes(1);
    expect(new URL(roteador.replace.mock.calls[0]![0] as string, "http://x").pathname).toBe("/buscar");
    expect(escritas()).toEqual(["energia solar"]);
    expect(roteador.replace.mock.calls[0]![1]).toEqual({ scroll: false });

    expect(qsDe("/tarefas")).toEqual(["energia solar"]);
    const contatos = urlsDe("/contatos").filter((url) => url.searchParams.get("estado") === null || url.searchParams.get("estado") === "ativo");
    expect(contatos.map((url) => url.searchParams.get("q"))).toEqual(["energia solar"]);
    expect(qsDe("/empresas")).toEqual(["energia solar"]);
    expect(qsDe("/negocios")).toEqual(["energia solar"]);
    expect(qsDe("/conversas")).toEqual(["energia solar"]);
    expect(campo().value).toBe("energia solar");
  });

  it("(relato) 'eletricidade' a 300 ms por letra, mais que a pausa: campo inteiro, uma escrita por prefixo e um pedido por prefixo de 2 letras ou mais", async () => {
    await montar();
    await digitar("eletricidade", 300);
    await correr(0);
    expect(campo().value).toBe("eletricidade");

    const prefixos = Array.from({ length: 12 }, (_, i) => "eletricidade".slice(0, i + 1));
    expect(escritas()).toEqual(prefixos);
    // O "e" sozinho não pede nada; cada prefixo seguinte é pedido UMA vez, em ordem.
    expect(qsDe("/tarefas")).toEqual(prefixos.slice(1));
    expect(qsDe("/empresas")).toEqual(prefixos.slice(1));
  });

  it("(b) o eco da URL, atrasado ou mais antigo que a última escrita, nunca sobrescreve o campo nem gera pedido", async () => {
    await montar();
    await digitar("eletr", 300);
    expect(campo().value).toBe("eletr");

    // Eco ATRASADO de uma escrita mais antiga ("ele"), chegando com a URL já bem à frente.
    ecoDaUrl("ele");
    expect(campo().value).toBe("eletr");
    // Um render qualquer com a MESMA URL também não muda nada.
    ecoDaUrl("ele");
    expect(campo().value).toBe("eletr");

    await digitar("ici", 300);
    expect(campo().value).toBe("eletrici");
    ecoDaUrl("eletri");
    expect(campo().value).toBe("eletrici");

    await digitar("dade", 300);
    ecoDaUrl("eletricidade");
    await correr(ATRASO_DA_BUSCA_MS * 2);
    expect(campo().value).toBe("eletricidade");

    const prefixos = Array.from({ length: 12 }, (_, i) => "eletricidade".slice(0, i + 1));
    expect(escritas()).toEqual(prefixos);
    // Nenhum eco virou pedido: cada q aparece uma vez só.
    expect(qsDe("/tarefas")).toEqual(prefixos.slice(1));
  });

  it("(b) um eco que chega no meio da pausa não reinicia a pausa", async () => {
    await montar();
    await digitar("abc", 300);
    act(() => {
      fireEvent.change(campo(), { target: { value: "abcd" } });
    });
    await correr(100);
    ecoDaUrl("ab");
    await correr(ATRASO_DA_BUSCA_MS - 100);
    await correr(0);
    expect(campo().value).toBe("abcd");
    expect(escritas()).toEqual(["a", "ab", "abc", "abcd"]);
  });

  it("(c) uma URL que muda por fora (link, voltar) põe o termo no campo e busca na hora, sem escrever a URL", async () => {
    await montar();
    await digitar("energia", 100);
    await correr(ATRASO_DA_BUSCA_MS);
    ecoDaUrl("energia");
    const escritasAntes = roteador.replace.mock.calls.length;

    ecoDaUrl("contrato");
    expect(campo().value).toBe("contrato");
    await correr(0);
    expect(qsDe("/tarefas")).toEqual(["energia", "contrato"]);
    expect(urlsDe("/contatos").map((url) => url.searchParams.get("q"))).toEqual(["energia", "contrato"]);

    await correr(ATRASO_DA_BUSCA_MS * 2);
    expect(roteador.replace.mock.calls.length).toBe(escritasAntes);
    expect(escritas()).not.toContain("contrato");
    expect(campo().value).toBe("contrato");
  });

  it("(c') uma mudança por fora cancela a pausa pendente: o texto digitado e cancelado não é escrito nem buscado", async () => {
    await montar();
    await digitar("abc", 300);
    ecoDaUrl("abc");
    await digitar("d", 100);
    ecoDaUrl("boleto");
    expect(campo().value).toBe("boleto");

    await correr(300);
    expect(escritas()).toEqual(["a", "ab", "abc"]);
    expect(qsDe("/tarefas")).not.toContain("abcd");
    expect(qsDe("/tarefas")).toContain("boleto");
    expect(campo().value).toBe("boleto");
  });
});
