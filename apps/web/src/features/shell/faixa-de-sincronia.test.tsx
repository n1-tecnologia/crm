// @vitest-environment jsdom
/**
 * Fechamento · Frente A (resto do U-005) — a faixa de sincronia da casca diante do 403 e do token que não chega a
 * tempo. Na segunda passada (G4) os dois ainda contavam como "queda do servidor": depois de três leituras, a faixa
 * dizia "Sem conexão com o servidor, tentando de novo" a quem tinha o acesso suspenso, prometendo o que não acontece.
 * Agora o 403 diz a frase da api e o que ela quer dizer (sem "Tentar de novo"), e o token atrasado diz que é a sessão
 * demorando, com "Tentar de novo". Os casos de G4 (a queda e a sessão que acabou) seguem em `casca-wp2.test.tsx`.
 *
 * A casca de verdade (`AppShell`) sobre o `StoreProvider` de verdade, como em `casca-wp2.test.tsx`; o robô e o Guia
 * ficam de fora (têm teste próprio).
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useSincronia } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { AppShell } from "@/features/shell/app-shell";

vi.mock("@/features/shell/robo-flutuante", () => ({ RoboFlutuante: () => null }));
vi.mock("@/features/financeiro/guia/guia-do-financeiro-dialogo", () => ({
  GuiaDoFinanceiro: () => null,
  abrirGuiaDoFinanceiro: () => undefined,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";
const PRAZO_DA_CASCA = { timeout: 20_000 } as const;

let state: DataState;
let hidratar: ReturnType<typeof vi.fn<Transporte["hidratar"]>>;
let sincronia: ReturnType<typeof useSincronia> | null;

function Espiao() {
  const atual = useSincronia();
  // Guardado num efeito, não no desenho (a regra do React: nada fora do componente muda durante o render).
  useEffect(() => {
    sincronia = atual;
  });
  return <h1>Tela de teste</h1>;
}

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  sincronia = null;
  hidratar = vi.fn<Transporte["hidratar"]>(async () => ({ tipo: "falha", erro: "Sem conexão com o servidor." }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function abrirCasca() {
  const transporte: Transporte = { gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })), hidratar };
  render(
    <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      <AppShell>
        <Espiao />
      </AppShell>
    </StoreProvider>,
  );
  await screen.findByRole("heading", { level: 1, name: "Tela de teste" });
}

async function lerDeFundo() {
  await act(async () => {
    await sincronia?.tentarDeNovo();
  });
}

/** A frase da faixa: o parágrafo da região viva. */
const faixa = () => document.querySelector(".faixa-de-sincronia-texto") as HTMLElement;

describe("Fechamento · Frente A — a faixa de sincronia diante do 403 e do token atrasado", PRAZO_DA_CASCA, () => {
  it("o 403 é perda de acesso, na hora e sem o limiar: a frase da api e o que ela quer dizer, sem «Tentar de novo» nem «tentando de novo»", async () => {
    await abrirCasca();
    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "Seu acesso foi suspenso.", semAcesso: true });
    await lerDeFundo();

    await waitFor(() => expect(faixa().textContent).toContain("Seu acesso foi suspenso."));
    expect(faixa().getAttribute("role")).toBe("status");
    expect(faixa().textContent).toBe(
      "Seu acesso foi suspenso. A tela parou de se atualizar e nada novo é gravado: fale com quem administra o Espaço de Trabalho.",
    );
    expect(faixa().textContent).not.toMatch(/Sem conexão|tentando de novo|—/);
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Entrar" })).toBeNull();
    // Não é queda: nada conta para o "Sem conexão" (três seguidas acenderiam a outra faixa).
    await lerDeFundo();
    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "Seu acesso foi suspenso.", semAcesso: true });
    await lerDeFundo();
    expect(sincronia?.semConexao).toBe(false);

    // O acesso voltou (o Membro foi reativado): a primeira leitura boa tira a faixa.
    hidratar.mockResolvedValueOnce({ data: state, revisao: 2, ordens: {}, memberId: THIAGO });
    await lerDeFundo();
    await waitFor(() => expect(faixa().textContent).toBe(""));
  });

  it("a frase da api sem ponto final ganha um, e a faixa da sessão que acabou continua vindo antes da do acesso", async () => {
    await abrirCasca();
    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "Sua participação neste Espaço de Trabalho foi encerrada", semAcesso: true });
    await lerDeFundo();
    await waitFor(() => expect(faixa().textContent).toMatch(/^Sua participação neste Espaço de Trabalho foi encerrada\. A tela parou/));

    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
    await lerDeFundo();
    await waitFor(() => expect(faixa().textContent).toBe("Sua sessão expirou. Entre de novo."));
    expect(screen.getByRole("link", { name: "Entrar" })).toBeTruthy();
  });

  it("o token que não chega a tempo é a sessão demorando, não a queda: a faixa diz isso, com a hora e «Tentar de novo»; a leitura boa a tira", async () => {
    await abrirCasca();
    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "A sessão demorou demais para responder. Tente de novo.", sessaoLenta: true });
    await lerDeFundo();

    // A hora vem no fuso do Espaço, com a sigla dele ("12:08 BRT").
    await waitFor(() => expect(faixa().textContent).toMatch(/^A sessão demorou demais para responder, tentando de novo · atualizado às \d{2}:\d{2}/));
    expect(faixa().textContent).not.toContain("Sem conexão");
    expect(sincronia?.semConexao).toBe(false);

    // O "Tentar de novo" pede o token outra vez; a tentativa que também demora diz a hora dela.
    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "A sessão demorou demais para responder. Tente de novo.", sessaoLenta: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(faixa().textContent).toMatch(/A tentativa das \d{2}:\d{2}[^.]* também falhou\.$/));

    hidratar.mockResolvedValueOnce({ data: state, revisao: 2, ordens: {}, memberId: THIAGO });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(faixa().textContent).toBe(""));
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
  });
});
