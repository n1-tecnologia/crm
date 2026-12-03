// @vitest-environment jsdom
/**
 * 07-06 Task 2 — o formulário completo de Contato cria por `POST /contatos`
 * com os Identificadores que a pessoa digitou (D-04), pré-valida com o domínio
 * antes de qualquer ida ao servidor, e mostra a recusa 409 com o link do
 * detentor sem fechar o diálogo; os editores de Endereço e Campos adicionais
 * recusam o que o domínio recusa. Nenhuma rede: `fetch` falso, sessão falsa,
 * `StoreProvider` de verdade com o seed.
 */

import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { LIMITES_CRM, type Endereco } from "@n1/dominio/crm/comum";
import { validarContato } from "@n1/dominio/crm/contatos";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { DialogoNovoContato, edicaoDeContatoMudou, VALORES_VAZIOS } from "./formulario-de-contato";
import { EditorDeCamposAdicionais } from "./editor-de-campos-adicionais";
import { EditorDeEnderecos } from "./editor-de-enderecos";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/contatos",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

function montar(ui: ReactElement, memberId = "mem_julia") {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        {ui}
      </StoreProvider>
    </SWRConfig>,
  );
}

function digitar(rotulo: string, valor: string) {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
}

const CRIADO = { ok: true, dados: { contato: { id: "c1", nome: "Ana", sobrenome: null }, identificadores: [], vinculos: [] } };

describe("DialogoNovoContato", () => {
  it("(a) Nome, E-mail e Telefone viram POST /contatos com nome e identificadores", async () => {
    fetchMock.mockResolvedValue(resposta(201, CRIADO));
    const onCriado = vi.fn();
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={onCriado} />);

    digitar("Nome", "Ana");
    digitar("E-mail", "Ana@X.com");
    digitar("Telefone", "(11) 98765-4321");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/contatos");
    expect(init.method).toBe("POST");
    const corpo = JSON.parse(init.body as string) as { nome: string; identificadores: Array<{ tipo: string; valor: string }> };
    expect(corpo.nome).toBe("Ana");
    expect(corpo.identificadores.map((i) => i.tipo)).toEqual(["email", "telefone"]);
    expect(corpo.identificadores[0]?.valor.toLowerCase()).toBe("ana@x.com");
    await waitFor(() => expect(onCriado).toHaveBeenCalledTimes(1));
  });

  it("(a) crm-40: sem Nome e sem Identificador o Criar Contato nasce desligado com a frase do domínio e não chama o fetch", async () => {
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />);
    const validacao = validarContato({});
    expect(validacao.ok).toBe(false);
    const frase = validacao.ok ? "" : validacao.error;

    const criar = screen.getByRole("button", { name: "Criar Contato" });
    expect(criar.getAttribute("aria-disabled")).toBe("true");
    expect(criar.getAttribute("title")).toBe(frase);
    fireEvent.click(criar);
    expect(fetchMock).not.toHaveBeenCalled();

    // Um Identificador basta para ligar (INV-CON-01), e a descrição não tem travessão.
    digitar("E-mail", "ana@x.com");
    expect(screen.getByRole("button", { name: "Criar Contato" }).getAttribute("aria-disabled")).not.toBe("true");
    expect(screen.getByRole("dialog", { name: "Novo Contato" }).textContent).not.toContain("—");
  });

  it("(a) WP5: com dois campos inválidos, mexer em outro campo não tira os erros, e corrigir um só tira o DELE", () => {
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />);
    digitar("E-mail", "isto-nao-e-email");
    digitar("Instagram", "@@@");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));
    const invalido = (rotulo: string) => screen.getByLabelText(rotulo).getAttribute("aria-invalid");
    expect(invalido("E-mail")).toBe("true");
    expect(invalido("Instagram")).toBe("true");
    expect(fetchMock).not.toHaveBeenCalled();

    // O Nome não é nenhum dos dois: os dois continuam marcados (antes, qualquer tecla apagava todos).
    digitar("Nome", "Ana");
    expect(invalido("E-mail")).toBe("true");
    expect(invalido("Instagram")).toBe("true");

    digitar("E-mail", "ana@x.com");
    expect(invalido("E-mail")).toBe("false");
    expect(invalido("Instagram")).toBe("true");
  });

  it("(a) crm-40: a Qualificação é um item do Catálogo (como no painel da Conversa), não texto livre", async () => {
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Qualificação" }));
    const opcoes = screen.getAllByRole("option").map((opcao) => opcao.textContent ?? "");
    expect(opcoes).toEqual(expect.arrayContaining(["Sem Qualificação", "Lead", "Cliente"]));

    fetchMock.mockResolvedValue(resposta(201, CRIADO));
    fireEvent.click(screen.getByRole("option", { name: "Lead" }));
    digitar("Nome", "Ana");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ nome: "Ana", qualificacao: "cat_qual_lead" });
  });

  it("(b) 409 IDENTIFICADOR_EM_USO mostra a frase e o link do detentor, e o diálogo fica aberto com os campos", async () => {
    fetchMock.mockResolvedValue(
      resposta(409, {
        ok: false,
        error: "E-mail ana@x.com já pertence ao Contato Ana Souza. Abra esse Contato ou use outro valor.",
        codigo: "IDENTIFICADOR_EM_USO",
        bloqueios: { contatos: [{ id: "c9", nome: "Ana Souza" }] },
      }),
    );
    const onCriado = vi.fn();
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={onCriado} />);

    digitar("Nome", "Ana");
    digitar("E-mail", "ana@x.com");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));

    expect(await screen.findByText(/já pertence ao Contato Ana Souza/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "Ana Souza" });
    expect(link.getAttribute("href")).toBe("/crm/contatos/c9");
    expect(screen.getByRole("dialog", { name: "Novo Contato" })).toBeTruthy();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Ana");
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe("ana@x.com");
    expect(onCriado).not.toHaveBeenCalled();
  });
});

const ENDERECO: Endereco = { rotulo: "residencial", principal: false };

describe("EditorDeEnderecos", () => {
  it("(c) marcar um endereço como principal desmarca o outro", () => {
    const onChange = vi.fn();
    render(<EditorDeEnderecos valor={[{ ...ENDERECO, principal: true }, ENDERECO]} onChange={onChange} />);
    const interruptores = screen.getAllByRole("switch");
    fireEvent.click(interruptores[1] as HTMLElement);
    const [lista, erro] = onChange.mock.calls[0] as [Endereco[], string | undefined];
    expect(lista.map((e) => e.principal)).toEqual([false, true]);
    expect(erro).toBeUndefined();
  });

  it("(c) no teto de endereços o botão de adicionar fica desligado e diz por quê", () => {
    const onChange = vi.fn();
    const cheio = Array.from({ length: LIMITES_CRM.enderecosMaximo }, () => ENDERECO);
    const { container } = render(<EditorDeEnderecos valor={cheio} onChange={onChange} />);
    expect(container.textContent).toContain("Adicionar endereço");
    const botao = screen.getByRole("button", { name: "Adicionar endereço" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe(`No máximo ${LIMITES_CRM.enderecosMaximo} endereços.`);
    fireEvent.click(botao);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("EditorDeCamposAdicionais", () => {
  it("(c) recusa chave repetida antes de enviar", () => {
    const onChange = vi.fn();
    render(<EditorDeCamposAdicionais valor={{ signo: "leão" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar campo" }));
    const nomes = screen.getAllByLabelText("Nome do campo");
    fireEvent.change(nomes[1] as HTMLElement, { target: { value: "signo" } });
    fireEvent.change(screen.getAllByLabelText("Valor")[1] as HTMLElement, { target: { value: "touro" } });
    const [, erro] = onChange.mock.calls.at(-1) as [unknown, string | undefined];
    expect(erro).toBe("Já existe um campo adicional chamado “signo”.");
    expect(screen.getByRole("alert").textContent).toBe(erro);
  });

  it("(c) recusa chave vazia quando há valor, e ignora a linha em branco", () => {
    const onChange = vi.fn();
    render(<EditorDeCamposAdicionais valor={{}} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar campo" }));
    expect(onChange.mock.calls.at(-1)?.[1]).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "x" } });
    expect(onChange.mock.calls.at(-1)?.[1]).toBe("O nome de um campo adicional não pode ficar vazio.");
  });

  it("(c) um valor que veio como número e não foi tocado volta como número", () => {
    const onChange = vi.fn();
    render(<EditorDeCamposAdicionais valor={{ filhos: 2 }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar campo" }));
    const [campos, erro] = onChange.mock.calls.at(-1) as [Record<string, unknown>, string | undefined];
    expect(campos).toEqual({ filhos: 2 });
    expect(erro).toBeUndefined();
  });
});

describe("DialogoNovoContato — segunda passada (U-111, U-088)", () => {
  it("U-111: Idioma e Fuso horário são escolhas (os fusos do Brasil primeiro) e a data se digita como no Novo Negócio", async () => {
    fetchMock.mockResolvedValue(resposta(201, CRIADO));
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />);

    // A data é o mesmo campo de texto da data do Novo Negócio (DD/MM/AAAA), não o `type="date"` nativo.
    const data = screen.getByLabelText("Data de nascimento") as HTMLInputElement;
    expect(data.type).toBe("text");
    expect(data.placeholder).toBe("DD/MM/AAAA");

    fireEvent.click(screen.getByRole("combobox", { name: "Idioma" }));
    expect(screen.getAllByRole("option").map((opcao) => opcao.textContent ?? "").slice(0, 3)).toEqual([
      "Sem idioma",
      expect.stringContaining("Português (Brasil)"),
      expect.stringContaining("Português (Portugal)"),
    ]);
    fireEvent.click(screen.getByRole("option", { name: /Português \(Brasil\)/ }));

    fireEvent.click(screen.getByRole("combobox", { name: "Fuso horário" }));
    const fusos = screen.getAllByRole("option").map((opcao) => opcao.textContent ?? "");
    expect(fusos[0]).toBe("Sem fuso horário");
    expect(fusos[1]).toContain("Brasília");
    // Os do Brasil vêm antes dos de fora.
    expect(fusos.findIndex((texto) => texto.includes("Fernando de Noronha"))).toBeLessThan(fusos.findIndex((texto) => texto.includes("Europe/Lisbon")));
    fireEvent.click(screen.getByRole("option", { name: /Brasília/ }));

    digitar("Nome", "Ana");
    digitar("Data de nascimento", "15/03/1990");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ nome: "Ana", dataNascimento: "1990-03-15", idioma: "pt-BR", fusoHorario: "America/Sao_Paulo" });
  });

  it("U-111 (revisão): o Idioma tem busca e os idiomas de fora dos comuns (os ISO 639-1 pelo nome em português)", async () => {
    fetchMock.mockResolvedValue(resposta(201, CRIADO));
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />);

    fireEvent.click(screen.getByRole("combobox", { name: "Idioma" }));
    const nomes = screen.getAllByRole("option").map((opcao) => opcao.textContent ?? "");
    // Os comuns continuam no alto; a Libras está entre eles (não tem código de duas letras).
    expect(nomes[1]).toContain("Português (Brasil)");
    expect(nomes.some((nome) => nome.includes("Libras"))).toBe(true);
    // A lista fixa de 13 deixava de fora quem fala holandês, polonês, hebraico: agora eles estão lá.
    expect(nomes.length).toBeGreaterThan(150);
    fireEvent.change(screen.getByRole("textbox", { name: "Buscar opção" }), { target: { value: "holan" } });
    fireEvent.click(await screen.findByRole("option", { name: /Holandês/ }));

    digitar("Nome", "Ana");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ nome: "Ana", idioma: "nl" });
  });

  it("U-111: uma data que não existe fica no campo com a frase, antes de qualquer ida ao servidor", () => {
    montar(<DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />);
    digitar("Nome", "Ana");
    digitar("Data de nascimento", "31/02/1990");
    fireEvent.click(screen.getByRole("button", { name: "Criar Contato" }));
    expect(screen.getByLabelText("Data de nascimento").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Use uma data válida (DD/MM/AAAA).")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("U-088: com algo digitado, o Esc pergunta antes de descartar; sem nada, o Cancelar fecha direto", async () => {
    const onClose = vi.fn();
    const { unmount } = montar(<DialogoNovoContato open onClose={onClose} onCriado={vi.fn()} />);
    digitar("Nome", "Ana");
    fireEvent.keyDown(screen.getByLabelText("Nome"), { key: "Escape" });
    const pergunta = await screen.findByRole("alertdialog", { name: "Descartar as alterações?" });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(pergunta).getByRole("button", { name: "Descartar alterações" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    unmount();

    const fechar = vi.fn();
    montar(<DialogoNovoContato open onClose={fechar} onCriado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(fechar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog", { name: "Descartar as alterações?" })).toBeNull();
  });

  it("U-088 (revisão): o clique no véu com algo digitado pergunta; Continuar editando devolve o foco ao formulário, nunca ao <body>", async () => {
    const onClose = vi.fn();
    montar(<DialogoNovoContato open onClose={onClose} onCriado={vi.fn()} />);
    digitar("Nome", "Ana");
    const formulario = screen.getByRole("dialog", { name: "Novo Contato" });
    // O navegador manda o foco ao <body> no clique num elemento que não recebe foco (o véu), antes do clique chegar.
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.click(formulario.previousElementSibling as HTMLElement);
    const pergunta = await screen.findByRole("alertdialog", { name: "Descartar as alterações?" });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(within(pergunta).getByRole("button", { name: "Continuar editando" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Descartar as alterações?" })).toBeNull());
    // O foco está no formulário (o primeiro campo), e o Tab segue preso nele; o que foi digitado ficou.
    await waitFor(() => expect(formulario.contains(document.activeElement)).toBe(true));
    expect(document.activeElement).toBe(screen.getByLabelText("Nome"));
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Ana");
    expect(onClose).not.toHaveBeenCalled();
  });
});

/* ── Fechamento · Frente B (U-124, revisão): a régua do "mudou" do Editar Contato ───────────────────────────── */

describe("edicaoDeContatoMudou (U-124)", () => {
  const base = { ...VALORES_VAZIOS, nome: "Ana", sobrenome: "Souza", dataNascimento: "15/03/1990", proprietarioId: "mem_julia" };

  it("é a régua do PATCH: espaço nas pontas não muda nada; texto, Proprietário e data mudam", () => {
    expect(edicaoDeContatoMudou(base, { ...base })).toBe(false);
    expect(edicaoDeContatoMudou(base, { ...base, nome: " Ana ", descricao: "   " })).toBe(false);
    expect(edicaoDeContatoMudou(base, { ...base, origem: "Feira" })).toBe(true);
    expect(edicaoDeContatoMudou(base, { ...base, proprietarioId: "mem_thiago" })).toBe(true);
    expect(edicaoDeContatoMudou(base, { ...base, dataNascimento: "" })).toBe(true);
    // A data que não vale como data conta como mudança: o Salvar liga e o campo diz o erro.
    expect(edicaoDeContatoMudou(base, { ...base, dataNascimento: "31/02/1990" })).toBe(true);
  });

  it("os Identificadores não entram: na edição eles têm seção própria e o PATCH não os leva", () => {
    expect(edicaoDeContatoMudou(base, { ...base, email: "ana@x.com", telefone: "11987654321" })).toBe(false);
  });
});
