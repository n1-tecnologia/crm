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
 * Terceira passada · P3-6:
 *  - U-044: quem abre o link de convite já sendo Membro ativo vê a troca de
 *    senha, com a frase do convite já aceito (a página, um Server Component,
 *    chamada com os `searchParams` e com a conta e a api dubladas);
 *  - U-063: o h1 do /entrar é "Entrar", o /entrar/esqueci tem o rodapé legal, e
 *    as três telas dão o título da aba.
 *
 * As ações de servidor são dublês: o que se prova aqui é a tela.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const { parametros, obterSessao, contaDoServidor, situacao } = vi.hoisted(() => ({
  parametros: { atual: new URLSearchParams() },
  obterSessao: vi.fn(),
  contaDoServidor: { atual: null as { readonly email?: string; readonly user_metadata?: Record<string, unknown> } | null },
  situacao: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => parametros.atual,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/entrar",
}));
vi.mock("./actions", () => ({ entrar: vi.fn(async () => ({})) }));
vi.mock("./esqueci/actions", () => ({ pedirLinkDeSenha: vi.fn(async () => ({})) }));
vi.mock("./nova-senha/actions", () => ({ definirSenha: vi.fn(async () => ({})) }));
vi.mock("@/features/convite/acoes", () => ({ aceitarOConvite: vi.fn(async () => ({})) }));
vi.mock("@/autenticacao/cliente-navegador", () => ({ clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }) }));
// A página de nova senha lê a conta no servidor e pergunta à api pelo convite: os dois são dublês aqui.
vi.mock("@/autenticacao/cliente-servidor", () => ({
  clienteDoServidor: async () => ({ auth: { getUser: async () => ({ data: { user: contaDoServidor.atual } }) } }),
}));
vi.mock("@/autenticacao/api-do-servidor", () => ({ situacaoDoConvite: situacao }));

import EntrarPage from "./page";
import { metadata as metadataDoEntrar } from "./layout";
import EsqueciPage from "./esqueci/page";
import { metadata as metadataDoEsqueci } from "./esqueci/layout";
import NovaSenhaPage, { metadata as metadataDaNovaSenha } from "./nova-senha/page";
import { FormularioDeNovaSenha } from "./nova-senha/formulario-de-nova-senha";
import { AceiteDoConvite } from "@/features/convite/aceite-do-convite";

beforeEach(() => {
  parametros.atual = new URLSearchParams();
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: null } });
  contaDoServidor.atual = { email: "pessoa@exemplo.com", user_metadata: {} };
  situacao.mockReset();
  situacao.mockResolvedValue("desconhecida");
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

  it("Terceira passada · P3-6 (U-044): com o convite já aceito, o formulário é a troca de senha e diz isso", () => {
    render(<FormularioDeNovaSenha tipo="recovery" conviteJaAceito email="pessoa@exemplo.com" />);
    expect(screen.getByRole("heading", { level: 1, name: "Crie uma senha nova" })).toBeTruthy();
    expect(screen.getByText("O convite desta conta já foi aceito. Aqui você só troca a senha.")).toBeTruthy();
    expect(screen.queryByLabelText("Seu nome")).toBeNull();
    expect(screen.getByRole("button", { name: "Gravar a senha" })).toBeTruthy();
    // Mesmo que alguém mande o tipo do convite, o servidor recebe o da troca: não há aceite a pedir.
    cleanup();
    render(<FormularioDeNovaSenha tipo="invite" conviteJaAceito />);
    expect((document.querySelector('input[name="tipo"]') as HTMLInputElement).value).toBe("recovery");
    expect(screen.queryByText(/Boas-vindas/)).toBeNull();
  });
});

describe("/entrar/nova-senha, a página (Terceira passada · P3-6, U-044)", () => {
  /** O Server Component chamado como o Next o chama, com os `searchParams` numa Promise. */
  async function montarAPagina(tipo?: string) {
    const arvore = await NovaSenhaPage({ searchParams: Promise.resolve(tipo === undefined ? {} : { tipo }) });
    return render(arvore);
  }

  it("o link de convite de quem já é Membro ativo: a troca de senha, com a frase do convite aceito, sem «Seu nome» nem «Boas-vindas»", async () => {
    situacao.mockResolvedValue("aceito");
    await montarAPagina("invite");
    expect(situacao).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1, name: "Crie uma senha nova" })).toBeTruthy();
    expect(screen.getByText("O convite desta conta já foi aceito. Aqui você só troca a senha.")).toBeTruthy();
    expect(screen.getByText("Conta:").textContent).toContain("pessoa@exemplo.com");
    expect(screen.queryByLabelText("Seu nome")).toBeNull();
    expect(screen.queryByText(/Boas-vindas/)).toBeNull();
    expect(screen.getByRole("button", { name: "Gravar a senha" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Aceitar o convite" })).toBeNull();
    expect((document.querySelector('input[name="tipo"]') as HTMLInputElement).value).toBe("recovery");
  });

  it("o convite pendente, e a api sem resposta, ficam no convite de sempre: «Boas-vindas» e «Seu nome»", async () => {
    situacao.mockResolvedValue("pendente");
    await montarAPagina("invite");
    expect(screen.getByRole("heading", { level: 1, name: "Boas-vindas à N1 Digital" })).toBeTruthy();
    expect(screen.getByLabelText("Seu nome")).toBeTruthy();
    expect(screen.queryByText(/O convite desta conta já foi aceito/)).toBeNull();
    expect((document.querySelector('input[name="tipo"]') as HTMLInputElement).value).toBe("invite");
    cleanup();

    situacao.mockResolvedValue("desconhecida");
    await montarAPagina("invite");
    expect(screen.getByRole("button", { name: "Aceitar o convite" })).toBeTruthy();
  });

  it("a troca de senha comum nem pergunta à api", async () => {
    await montarAPagina("recovery");
    expect(situacao).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 1, name: "Crie uma senha nova" })).toBeTruthy();
    expect(screen.getByText("Escolha a senha que esta conta vai usar para entrar.")).toBeTruthy();
  });
});

describe("Terceira passada · P3-6 (U-063): as telas de entrada se nomeiam", () => {
  it("o h1 do /entrar é «Entrar», com o produto no sobre-título acima dele", () => {
    render(<EntrarPage />);
    const titulo = screen.getByRole("heading", { level: 1, name: "Entrar" });
    const sobre = screen.getByText("N1 Digital");
    expect(sobre.classList.contains("ed-eyebrow")).toBe(true);
    expect(sobre.closest("header")).toBe(titulo.closest("header"));
    expect(sobre.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("o /entrar/esqueci tem o rodapé legal do /entrar, com os dois links de 24 px de alvo", () => {
    render(<EsqueciPage />);
    expect(screen.getByRole("link", { name: "Política de Privacidade" }).getAttribute("href")).toBe("/privacidade");
    expect(screen.getByRole("link", { name: "Termos e Condições" }).getAttribute("href")).toBe("/termos");
    for (const nome of ["Política de Privacidade", "Termos e Condições", "Voltar para entrar"]) {
      expect(temAlvoDe24px(screen.getByRole("link", { name: nome })), nome).toBe(true);
    }
  });

  it("a aba diz a tela: «Entrar», «Esqueci a senha» e «Nova senha», com a marca no fim", () => {
    expect(metadataDoEntrar.title).toBe("Entrar · N1 Digital");
    expect(metadataDoEsqueci.title).toBe("Esqueci a senha · N1 Digital");
    expect(metadataDaNovaSenha.title).toBe("Nova senha · N1 Digital");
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
