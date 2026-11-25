// @vitest-environment jsdom
/**
 * Pente fino de 2026-11-24 — a falha da leitura do Financeiro.
 *
 * U-170: o cabeçalho da tela (título, filtros, links) fica à vista na falha, e
 * só o corpo vira o cartão. U-186: a frase é de quem usa (sem "backend") e diz
 * o motivo; a leitura não configurada (503) não oferece "Tentar de novo". U-187:
 * tentar de novo diz que está tentando e, falhando outra vez, a hora da tentativa.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

const roteador = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => roteador,
  redirect: vi.fn(),
}));

import { fraseDaFalha, TentarDeNovo } from "./estado-de-falha";
import { MolduraDeLeitura } from "./moldura-de-leitura";

afterEach(() => {
  cleanup();
  roteador.refresh.mockClear();
});

describe("fraseDaFalha", () => {
  it("a leitura não configurada diz isso e não manda tentar de novo", () => {
    const frase = fraseDaFalha({ status: 503, erro: "A leitura do Financeiro não está configurada." });
    expect(frase.tentavel).toBe(false);
    expect(frase.texto).toMatch(/não está configurada/);
  });

  it("sem resposta, quem não chegou à api foi o servidor do N1: a frase não manda conferir a internet, pede o time técnico e diz o motivo", () => {
    const frase = fraseDaFalha({ erro: "a conexão demorou demais." });
    expect(frase.tentavel).toBe(true);
    expect(frase.texto).toMatch(/não respondeu: a conexão do servidor com ele caiu ou demorou demais/);
    expect(frase.texto).toMatch(/avise o time técnico/);
    expect(frase.texto).not.toMatch(/internet/i);
    expect(frase.detalhe).toBe("Motivo: a conexão demorou demais.");
  });

  it("502 é o serviço que não respondeu, e se tenta de novo", () => {
    expect(fraseDaFalha({ status: 502, erro: "O backend financeiro não respondeu." })).toMatchObject({ tentavel: true, texto: expect.stringMatching(/não respondeu/) });
  });

  it("a recusa do serviço (4xx, como o filtro inválido) não oferece tentar de novo e mostra o motivo da api", () => {
    const frase = fraseDaFalha({ status: 400, erro: "Filtro inválido." });
    expect(frase.tentavel).toBe(false);
    expect(frase.texto).toMatch(/Confira os filtros da tela/);
    expect(frase.detalhe).toBe("Resposta: Filtro inválido.");
  });

  it("nenhuma frase fala em backend nem usa travessão", () => {
    for (const motivo of [{ status: 503, erro: "A leitura do Financeiro não está configurada." }, {}, { status: 502 }, { status: 500, erro: "Erro interno." }, { status: 400 }]) {
      const { texto } = fraseDaFalha(motivo);
      expect(texto).not.toMatch(/backend/i);
      expect(texto).not.toContain("—");
    }
  });
});

describe("TentarDeNovo", () => {
  it("com a leitura não configurada, não há botão de tentar de novo", () => {
    render(<TentarDeNovo status={503} erro="A leitura do Financeiro não está configurada." />);
    expect(screen.getByText("Não foi possível carregar o Financeiro agora.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
  });

  it("tentar de novo relê a tela e, se continuar falhando, diz que a tentativa daquela hora também falhou", async () => {
    render(<TentarDeNovo status={502} erro="O backend financeiro não respondeu." />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    expect(roteador.refresh).toHaveBeenCalledTimes(1);
    // Não "sem resposta": a tentativa pode ter tido resposta (um 500 com a frase da api).
    expect(screen.getByRole("status").textContent).toMatch(/^A tentativa das \d{2}:\d{2} também falhou\.$/);
  });

  it("a recusa do serviço não tem botão de tentar de novo", () => {
    render(<TentarDeNovo status={400} erro="Filtro inválido." />);
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
    expect(screen.getByText("Resposta: Filtro inválido.")).toBeTruthy();
  });
});

describe("MolduraDeLeitura", () => {
  it("na falha, o cabeçalho da tela fica e só o corpo vira o cartão (U-170)", () => {
    render(
      <MolduraDeLeitura leitura={{ tipo: "indisponivel", erro: "O backend financeiro não respondeu.", status: 502 }} cabecalho={<h1>Plano de contas</h1>}>
        {() => <p>os dados</p>}
      </MolduraDeLeitura>,
    );
    expect(screen.getByRole("heading", { name: "Plano de contas" })).toBeTruthy();
    expect(screen.getByText("Não foi possível carregar o Financeiro agora.")).toBeTruthy();
    expect(screen.queryByText("os dados")).toBeNull();
  });

  it("com os dados, quem desenha a tela inteira são os filhos", () => {
    render(
      <MolduraDeLeitura leitura={{ tipo: "ok", dados: 3, lidoEm: "2026-11-24T12:00:00.000Z" }} cabecalho={<h1>Plano de contas</h1>}>
        {(n) => <p>{`${n} linhas`}</p>}
      </MolduraDeLeitura>,
    );
    expect(screen.getByText("3 linhas")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Plano de contas" })).toBeNull();
  });
});
