// @vitest-environment jsdom
/**
 * Segunda passada · G5 — as telas de entrada, fora da casca:
 *  - U-061: o pé de /entrar diz o caminho de quem não consegue entrar, não a
 *    nota de arquitetura (Usuário e Membro, com travessões);
 *  - U-062: o link de nova senha vencido chega com o aviso e o "Pedir novo link";
 *  - U-066: os links soltos têm 24 px de alvo;
 *  - U-044: criar a senha e aceitar o convite dizem de qual conta é, trazem o
 *    nome que a conta tem, a regra dos 8 caracteres é sempre a ajuda do campo e
 *    há saída.
 *
 * As ações de servidor são dublês: o que se prova aqui é a tela.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const { parametros, obterSessao } = vi.hoisted(() => ({ parametros: { atual: new URLSearchParams() }, obterSessao: vi.fn() }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => parametros.atual,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/entrar",
}));
vi.mock("./actions", () => ({ entrar: vi.fn(async () => ({})) }));
vi.mock("./nova-senha/actions", () => ({ definirSenha: vi.fn(async () => ({})) }));
vi.mock("@/features/convite/acoes", () => ({ aceitarOConvite: vi.fn(async () => ({})) }));
vi.mock("@/autenticacao/cliente-navegador", () => ({ clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }) }));

import EntrarPage from "./page";
import { FormularioDeNovaSenha } from "./nova-senha/formulario-de-nova-senha";
import { AceiteDoConvite } from "@/features/convite/aceite-do-convite";

beforeEach(() => {
  parametros.atual = new URLSearchParams();
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: null } });
});

afterEach(() => cleanup());

const temAlvoDe24px = (el: HTMLElement) => ["inline-flex", "min-h-6", "items-center"].every((classe) => el.classList.contains(classe));

describe("/entrar", () => {
  it("U-061: o pé diz como pedir ajuda, sem a nota de arquitetura nem travessão", () => {
    render(<EntrarPage />);
    expect(screen.getByText("Problemas para entrar? Fale com o administrador da sua empresa.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Quem entra é o Usuário");
    expect(document.body.textContent).not.toContain("—");
  });

  it("U-066: os links soltos têm 24 px de alvo", () => {
    render(<EntrarPage />);
    for (const nome of ["Esqueci a senha", "Política de Privacidade", "Termos e Condições"]) {
      expect(temAlvoDe24px(screen.getByRole("link", { name: nome })), nome).toBe(true);
    }
  });

  it("U-062: o link vencido ou já usado chega com o aviso e o «Pedir novo link»", () => {
    parametros.atual = new URLSearchParams("aviso=link-usado");
    render(<EntrarPage />);
    const aviso = screen.getByRole("alert");
    expect(aviso.textContent).toContain("Este link expirou ou já foi usado.");
    expect(screen.getByRole("link", { name: "Pedir novo link" }).getAttribute("href")).toBe("/entrar/esqueci");
  });

  it("o convite vencido não oferece «Pedir novo link»: o convite, só quem convidou reenvia", () => {
    parametros.atual = new URLSearchParams("aviso=convite-vencido");
    render(<EntrarPage />);
    expect(screen.getByRole("alert").textContent).toContain("Peça outro a quem te convidou.");
    expect(screen.queryByRole("link", { name: "Pedir novo link" })).toBeNull();
  });
});

describe("/entrar/nova-senha (U-044)", () => {
  it("na redefinição: a conta no topo, a regra como ajuda do campo e a saída", () => {
    render(<FormularioDeNovaSenha tipo="recovery" email="ana@empresa.com" />);
    expect(screen.getByText("Conta:").textContent).toContain("ana@empresa.com");
    expect(screen.getByText("Pelo menos 8 caracteres.")).toBeTruthy();
    const voltar = screen.getByRole("link", { name: "Voltar para o Início" });
    expect(voltar.getAttribute("href")).toBe("/");
    expect(temAlvoDe24px(voltar)).toBe(true);
  });

  it("no convite: o nome que a conta já tem vem preenchido, e a regra continua embaixo da senha", () => {
    render(<FormularioDeNovaSenha tipo="invite" email="maryane@empresa.com" nomeAtual="Maryane" />);
    expect((screen.getByLabelText("Seu nome") as HTMLInputElement).value).toBe("Maryane");
    expect(screen.getByText("Conta:").textContent).toContain("maryane@empresa.com");
    expect(screen.getByText("Pelo menos 8 caracteres.")).toBeTruthy();
  });

  it("sem e-mail (a sessão não veio), a linha da conta não aparece vazia", () => {
    render(<FormularioDeNovaSenha tipo="recovery" />);
    expect(screen.queryByText("Conta:")).toBeNull();
  });
});

describe("o aceite do convite de quem já tinha senha (U-044)", () => {
  it("diz de qual conta é e traz o nome da conta, até a pessoa digitar outro", async () => {
    obterSessao.mockResolvedValue({ data: { session: { user: { email: "julia@empresa.com", user_metadata: { nome: "Júlia" } } } } });
    await act(async () => {
      render(<AceiteDoConvite />);
    });
    expect(screen.getByText("Conta:").textContent).toContain("julia@empresa.com");
    expect((screen.getByLabelText("Seu nome") as HTMLInputElement).value).toBe("Júlia");
    expect(screen.getByRole("button", { name: "Sair" })).toBeTruthy();
  });
});
