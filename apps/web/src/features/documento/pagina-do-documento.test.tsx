// @vitest-environment jsdom
/**
 * 19-05 (D-19-12, D-19-05, D-19-06): a página do Documento, de ponta a ponta no que a web controla.
 *
 * Store de verdade em modo fatiado, `fetch` falso para `GET /docs/:id/corpo` e um Transporte cujo `gravar` roda o domínio
 * (`updateDoc`) sobre o estado do servidor. Prova o traçador: abrir o endereço, ver o texto, escrever, sair do campo e ver
 * a gravação sair UMA vez, com a versão-base da rota. E os dois "não encontrado": o Doc que a tela não tem e o 404 do corpo.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/documentos/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import DocumentoPage from "@/app/(shell)/estrutura/documentos/[documento]/page";
import { criarServidorDeDoc, TITULO_DO_DOC } from "@/dados/servidor-de-doc-de-teste";

let alvo: ReturnType<typeof criarServidorDeDoc>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
  alvo = criarServidorDeDoc("# Ata\n\nPauta do dia.");
  vi.stubGlobal("fetch", alvo.fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function abrir(docId: string = alvo.docId) {
  const params = Promise.resolve({ documento: docId });
  await act(async () => {
    render(
      <alvo.Raiz>
        <Suspense fallback="carregando">
          <DocumentoPage params={params} />
        </Suspense>
      </alvo.Raiz>,
    );
  });
}

describe("Página do Documento (traçador, D-19-12)", () => {
  it("mostra o caminho, o título com o nome completo e o corpo lido da rota", async () => {
    await abrir();

    // O corpo ainda não chegou? Então o campo não existe; com ele, a leitura mostra o texto formatado.
    expect(await screen.findByRole("heading", { name: "Ata" })).toBeTruthy();
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo.textContent).toContain(TITULO_DO_DOC);
    expect(titulo.querySelector("span")?.getAttribute("title")).toBe(TITULO_DO_DOC);
    expect(screen.getAllByText(/Comercial/).length).toBeGreaterThan(0);
    expect(alvo.fetchFalso).toHaveBeenCalledTimes(1);
    expect(String(alvo.fetchFalso.mock.calls[0]![0])).toBe(`http://api/docs/${alvo.docId}/corpo`);

    // Em "Escrever" o campo traz o texto do servidor.
    fireEvent.click(screen.getByRole("button", { name: "Escrever" }));
    const campo = screen.getByLabelText("Texto do Documento") as HTMLTextAreaElement;
    expect(campo.value).toBe("# Ata\n\nPauta do dia.");
    expect(campo.maxLength).toBe(100_000);
    expect(screen.getByText(/\/ 100\.000/)).toBeTruthy();
  });

  it("escrever e sair do campo grava UMA vez, com updateDoc e a versão-base da rota, e termina em «Salvo»", async () => {
    const versaoDaRota = alvo.noServidor().updatedAt;
    await abrir();
    await screen.findByRole("heading", { name: "Ata" });
    fireEvent.click(screen.getByRole("button", { name: "Escrever" }));

    const campo = screen.getByLabelText("Texto do Documento") as HTMLTextAreaElement;
    fireEvent.change(campo, { target: { value: "# Ata\n\nPauta nova." } });
    expect(screen.getByRole("status").textContent).toBe("Alterações não salvas");
    expect(alvo.gravar).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.blur(campo);
    });
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Salvo"));

    expect(alvo.gravar).toHaveBeenCalledTimes(1);
    expect(alvo.gravados[0]!.chamadas).toEqual([{ nome: "updateDoc", args: [alvo.docId, { body: "# Ata\n\nPauta nova.", baseUpdatedAt: versaoDaRota }] }]);
    // O servidor guardou o texto e o carimbo andou.
    expect(alvo.servidor.corposDeDoc.find((c) => c.id === alvo.docId)?.text).toBe("# Ata\n\nPauta nova.");
    expect(alvo.noServidor().updatedAt).not.toBe(versaoDaRota);
  });

  it("enquanto o corpo não chega aparece o esqueleto e o campo não existe", async () => {
    alvo.segurarLeitura();
    await abrir();

    expect(screen.queryByLabelText("Texto do Documento")).toBeNull();
    expect(screen.queryByRole("button", { name: "Escrever" })).toBeNull();
    expect(screen.getByText("Carregando a tela…")).toBeTruthy();

    await act(async () => {
      alvo.liberarLeitura();
    });
    expect(await screen.findByRole("button", { name: "Escrever" })).toBeTruthy();
  });

  it("um Documento que a tela não tem, depois dos inativos, mostra «Documento não encontrado.»", async () => {
    await abrir("dcm_zzzzzz");
    expect(await screen.findByText("Documento não encontrado.")).toBeTruthy();
    expect(screen.queryByLabelText("Texto do Documento")).toBeNull();
  });

  it("o 404 do corpo também mostra «Documento não encontrado.»", async () => {
    alvo.leitura.status = 404;
    await abrir();
    expect(await screen.findByText("Documento não encontrado.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Escrever" })).toBeNull();
  });
});
