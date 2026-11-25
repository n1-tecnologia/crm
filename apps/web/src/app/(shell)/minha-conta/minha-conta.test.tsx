// @vitest-environment jsdom
/**
 * WP2 — Minha conta sem o que era do protótipo: nada de "Trocar de Membro" (um
 * link para /entrar, que com login de verdade não troca nada), nada de "não faz
 * parte deste protótipo", o selo do Proprietário uma vez só e os plurais sem
 * "(s)". `StoreProvider` de verdade sobre o seed; a troca de senha (uma Server
 * Action) fica de fora.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import MinhaContaPage from "@/app/(shell)/minha-conta/page";

vi.mock("@/features/conta/troca-de-senha", () => ({ TrocaDeSenha: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/minha-conta",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
};

function montar(memberId: string) {
  const estado = buildSeed();
  render(
    <StoreProvider sessao={{ memberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
      <MinhaContaPage />
    </StoreProvider>,
  );
  return estado;
}

afterEach(() => cleanup());

describe("Minha conta — WP2", () => {
  it("não oferece 'Trocar de Membro' nem leva a /entrar, e não fala em protótipo", () => {
    montar("mem_thiago");
    expect(screen.queryByText("Trocar de Membro")).toBeNull();
    expect(document.querySelector('a[href="/entrar"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/protótipo/);
  });

  it("o Proprietário com o Papel de mesmo nome vê o selo uma vez só", () => {
    const estado = montar("mem_thiago");
    expect(estado.workspace.ownerMemberId).toBe("mem_thiago");
    expect(screen.getAllByText("Proprietário do Espaço de Trabalho", { selector: ".pilula, span" }).length).toBeGreaterThan(0);
    const selos = [...document.querySelectorAll("header .pilula, [class*='pilula']")].filter((el) => el.textContent === "Proprietário do Espaço de Trabalho");
    expect(selos.length).toBeLessThanOrEqual(1);
  });

  it("sem travessão nem '(s)' nos textos da tela", () => {
    montar("mem_julia");
    expect(document.body.textContent).not.toMatch(/—|\(s\)/);
  });

  it("com o Papel ausente, a linha «Papel de sistema» diz «não informado» (era «não · teto undefined»)", () => {
    const estado = buildSeed();
    estado.members = estado.members.map((m) => (m.id === "mem_julia" ? { ...m, roleId: "rol_que_nao_existe" } : m));
    render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        <MinhaContaPage />
      </StoreProvider>,
    );
    const linha = screen.getByText("Papel de sistema").parentElement as HTMLElement;
    expect(linha.textContent).toContain("não informado");
    expect(document.body.textContent).not.toMatch(/undefined/);
  });

  it("sem Membro na sessão, diz o que fazer, sem mandar 'escolher um Membro'", () => {
    montar("mem_nao_existe");
    expect(screen.getByText("Sua conta não está ligada a um Membro deste Espaço de Trabalho.")).toBeTruthy();
    expect(screen.queryByText(/Escolha um Membro/)).toBeNull();
    expect(screen.getByRole("link", { name: "Voltar ao Início" }).getAttribute("href")).toBe("/");
  });
});
