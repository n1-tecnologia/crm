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

/*
 * Fechamento · Frente D5 (U-064): os termos do glossário e o teto do Papel em palavras.
 */
describe("Minha conta — redação (U-064)", () => {
  it("a memória se chama pelo termo do glossário, «Memória do Usuário», e o vazio fala em «Item de Memória», como no Agente", () => {
    const estado = buildSeed();
    estado.members = estado.members.map((m) => (m.id === "mem_julia" ? { ...m, userMemory: { ...m.userMemory, items: [] } } : m));
    render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        <MinhaContaPage />
      </StoreProvider>,
    );
    expect(screen.getByRole("heading", { name: /^Memória do Usuário/ })).toBeTruthy();
    expect(document.body.textContent).not.toContain("Memória de Usuário");
    expect(screen.getByText("Nenhum Item de Memória.")).toBeTruthy();
  });

  it("o teto de um Papel personalizado diz o Papel de sistema pelo nome («teto Membro»), nunca pela chave crua", () => {
    const estado = buildSeed();
    estado.members = estado.members.map((m) => (m.id === "mem_julia" ? { ...m, roleId: "role_vendas" } : m));
    render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        <MinhaContaPage />
      </StoreProvider>,
    );
    const linha = screen.getByText("Papel de sistema").parentElement as HTMLElement;
    expect(linha.textContent).toContain("não · teto Membro");
    expect(linha.textContent).not.toContain("teto membro");
  });

  it("a contagem das Equipes concorda e escreve o número em pt-BR", () => {
    const estado = buildSeed();
    const equipe = estado.teams[0]!;
    const muitos = Array.from({ length: 1234 }, (_, i) => `mem_extra_${i}`);
    estado.teams = estado.teams.map((t) => (t.id === equipe.id ? { ...t, memberIds: ["mem_julia", ...muitos.slice(0, 1233)] } : t));
    render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        <MinhaContaPage />
      </StoreProvider>,
    );
    expect(screen.getByText("1.234 Membros")).toBeTruthy();
  });

  // Revisão da D5: o painel «Espaço de Trabalho» dizia o código cru ("America/Sao_Paulo", "pt-BR").
  it("o fuso e o idioma do Espaço de Trabalho vão em palavras, como na ficha do Contato; a moeda fica na sigla", () => {
    const estado = montar("mem_julia");
    expect(estado.workspace.locale).toMatchObject({ timezone: "America/Sao_Paulo", language: "pt-BR", currency: "BRL" });
    const valorDe = (rotulo: string) => screen.getByText(rotulo, { selector: "dt" }).nextElementSibling?.textContent;
    expect(valorDe("Fuso horário")).toBe("Brasília (UTC-3)");
    expect(valorDe("Idioma")).toBe("Português (Brasil)");
    expect(valorDe("Moeda")).toBe("BRL");
    expect(document.body.textContent).not.toMatch(/America\/Sao_Paulo|Sao_Paulo/);
  });

  it("Fechamento · Frente D (portão): «Convidado por» com um id que o estado não conhece diz «Membro não encontrado»; sem quem convidou, «não informado»", () => {
    const valorDe = (rotulo: string) => screen.getByText(rotulo, { selector: "dt" }).nextElementSibling?.textContent;
    const comConvite = buildSeed();
    comConvite.members = comConvite.members.map((m) => (m.id === "mem_julia" ? { ...m, invitedBy: "mem_que_nao_existe" } : m));
    const { unmount } = render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: comConvite, revisao: 1, ordens: {} }} transporte={transporte}>
        <MinhaContaPage />
      </StoreProvider>,
    );
    expect(valorDe("Convidado por")).toBe("Membro não encontrado");
    unmount();

    const semConvite = buildSeed();
    semConvite.members = semConvite.members.map((m) => {
      if (m.id !== "mem_julia") return m;
      const copia = { ...m };
      Reflect.deleteProperty(copia, "invitedBy");
      return copia;
    });
    render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: semConvite, revisao: 1, ordens: {} }} transporte={transporte}>
        <MinhaContaPage />
      </StoreProvider>,
    );
    expect(valorDe("Convidado por")).toBe("não informado");
  });
});
