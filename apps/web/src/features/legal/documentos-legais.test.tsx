// @vitest-environment jsdom
/**
 * Segunda passada · G5 — a Política de Privacidade e os Termos, como o Next os
 * desenha fora da casca:
 *  - U-015: sem o e-mail de privacidade, nenhum "escreva para nós" sem endereço;
 *    com ele, o `mailto:` nas seções de direitos, exclusão e contato;
 *  - U-039: o sumário na cor de link, os links do texto sempre sublinhados e o
 *    "Voltar ao sumário" em cada seção;
 *  - U-066 e U-061: os links soltos com 24 px de alvo; o logo fora do Tab;
 *  - U-073: sem travessão, "Empresa responsável" nos Termos e o link da
 *    Política na seção 12.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

const empresa = vi.hoisted(() => ({
  email: null as string | null,
}));

vi.mock("@/features/legal/dados-da-empresa", () => ({
  get EMPRESA() {
    return {
      nome: "Tria Company",
      produto: "N1 Digital",
      razaoSocial: null,
      cnpj: null,
      endereco: null,
      emailPrivacidade: empresa.email,
      encarregado: null,
    };
  },
  VIGENTE_DESDE: "20 de outubro de 2026",
}));

import PrivacidadePage from "@/app/(publico)/privacidade/page";
import TermosPage from "@/app/(publico)/termos/page";

afterEach(() => {
  cleanup();
  empresa.email = null;
});

const secao = (id: string) => document.getElementById(id) as HTMLElement;
const temAlvoDe24px = (el: HTMLElement) => ["inline-flex", "min-h-6", "items-center"].every((classe) => el.classList.contains(classe));

describe("os documentos legais (segunda passada)", () => {
  it("U-073: nenhum travessão no texto das duas páginas", () => {
    for (const Pagina of [PrivacidadePage, TermosPage]) {
      render(<Pagina />);
      expect(document.body.textContent).not.toContain("—");
      for (const el of document.querySelectorAll("[aria-label]")) expect(el.getAttribute("aria-label")).not.toContain("—");
      cleanup();
    }
  });

  it("U-015: sem o e-mail de privacidade, nenhum «escreva para nós» sem endereço, e a seção 10 diz como pedir hoje", () => {
    render(<PrivacidadePage />);
    expect(document.body.textContent).not.toMatch(/escreva para nós/i);
    expect(document.querySelectorAll('a[href^="mailto:"]')).toHaveLength(0);
    const exclusao = secao("exclusao-de-dados");
    expect(exclusao.textContent).toContain("ao atendimento que você já usa com a Tria Company");
    expect(exclusao.textContent).toContain("responda pelo mesmo Canal em que conversou");
  });

  it("U-015: com o e-mail preenchido, o mailto nas seções 9, 10 e 14 da Política e 15 dos Termos", () => {
    empresa.email = "privacidade@tria.com";
    render(<PrivacidadePage />);
    for (const id of ["direitos", "exclusao-de-dados", "contato"]) {
      expect(within(secao(id)).getAllByRole("link", { name: "privacidade@tria.com" })[0]?.getAttribute("href"), id).toBe("mailto:privacidade@tria.com");
    }
    cleanup();
    render(<TermosPage />);
    expect(within(secao("contato")).getByRole("link", { name: "privacidade@tria.com" }).getAttribute("href")).toBe("mailto:privacidade@tria.com");
  });

  it("U-039: o sumário tem a cor de link, e cada seção volta a ele", () => {
    render(<PrivacidadePage />);
    const sumario = screen.getByRole("navigation", { name: "Neste documento" });
    const itens = within(sumario).getAllByRole("link");
    expect(itens.length).toBeGreaterThan(10);
    for (const item of itens) {
      expect(item.style.color).toBe("var(--acento)");
      expect(temAlvoDe24px(item)).toBe(true);
    }
    const voltas = screen.getAllByRole("link", { name: "Voltar ao sumário" });
    expect(voltas).toHaveLength(itens.length);
    for (const volta of voltas) expect(volta.getAttribute("href")).toBe(`#${sumario.id}`);
  });

  it("U-039: o link dentro do texto fica sempre sublinhado (a cor sozinha não o separa do texto)", () => {
    render(<TermosPage />);
    const noTexto = within(secao("aceite")).getByRole("link", { name: "Política de Privacidade" });
    expect(noTexto.classList.contains("underline")).toBe(true);
  });

  it("U-066 e U-061: o «Entrar» e o rodapé têm 24 px de alvo, e o logo, que leva ao mesmo lugar, sai do Tab", () => {
    render(<TermosPage />);
    expect(temAlvoDe24px(screen.getByRole("link", { name: "Entrar" }))).toBe(true);
    const rodape = document.querySelector("footer") as HTMLElement;
    expect(temAlvoDe24px(within(rodape).getByRole("link", { name: "Política de Privacidade" }))).toBe(true);
    const logo = document.querySelector('header a[aria-hidden="true"]') as HTMLAnchorElement;
    expect(logo.getAttribute("href")).toBe("/entrar");
    expect(logo.tabIndex).toBe(-1);
  });

  it("U-073: nos Termos a empresa é a «Empresa responsável», e a seção 12 leva à Política", () => {
    render(<TermosPage />);
    const aceite = secao("aceite");
    expect(within(aceite).getByText("Empresa responsável")).toBeTruthy();
    expect(within(aceite).queryByText("Controladora")).toBeNull();
    expect(within(secao("encerramento")).getByRole("link", { name: "Política de Privacidade" }).getAttribute("href")).toBe("/privacidade#retencao");
  });
});
