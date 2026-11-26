// @vitest-environment jsdom
/**
 * 07-07 Task 1 — o diálogo "Novo Funil" pré-valida com o domínio, avisa que o
 * primeiro Funil vira o padrão (D-13) e leva a recusa 409 de nome repetido ao
 * campo Nome, com o diálogo aberto e os campos preservados.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { DialogoNovoFunil, montarNovoFunil, valoresIniciaisDoFunil } from "./formulario-de-funil";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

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

describe("montarNovoFunil — a pré-validação do domínio", () => {
  it("nome vazio cai no campo Nome", () => {
    const montado = montarNovoFunil(valoresIniciaisDoFunil());
    expect(montado.ok).toBe(false);
    if (!montado.ok) expect(montado.erros.nome).toBe("O Funil precisa de um nome.");
  });

  it("Etapa repetida cai na lista de Etapas, sem caixa nem espaços nas pontas", () => {
    const base = valoresIniciaisDoFunil();
    const montado = montarNovoFunil({
      ...base,
      nome: "Vendas",
      etapas: [
        { chave: 1, nome: "Novo", probabilidade: "" },
        { chave: 2, nome: "  novo ", probabilidade: "" },
      ],
    });
    expect(montado.ok).toBe(false);
    if (!montado.ok) expect(montado.erros.etapas).toContain("Já existe uma Etapa");
  });

  it("monta o corpo: vazios saem, a probabilidade vira número e as Regras vão como estão", () => {
    const base = valoresIniciaisDoFunil();
    const montado = montarNovoFunil({
      ...base,
      nome: " Vendas ",
      exigeValorGanho: true,
      etapas: [
        { chave: 1, nome: "Novo", probabilidade: "10" },
        { chave: 2, nome: "Proposta", probabilidade: "" },
      ],
    });
    expect(montado).toEqual({
      ok: true,
      corpo: {
        nome: "Vendas",
        privado: false,
        exigeMotivoPerda: false,
        exigeValorGanho: true,
        etapas: [{ nome: "Novo", probabilidadePadrao: 10 }, { nome: "Proposta" }],
      },
    });
  });
});

describe("DialogoNovoFunil", () => {
  it("avisa do Funil padrão, grava por POST /funis e devolve o Funil criado", async () => {
    const detalhado = { funil: { id: "f1", nome: "Vendas" }, etapas: [] };
    fetchMock.mockResolvedValueOnce(resposta(201, { ok: true, dados: detalhado }));
    const onCriado = vi.fn();
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={onCriado} />);

    expect(document.body.textContent).toContain("O primeiro Funil do Espaço de Trabalho vira o Funil padrão.");
    fireEvent.change(screen.getByLabelText(/^Nome( \*)?$/), { target: { value: "Vendas" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar Funil" }));

    await waitFor(() => expect(onCriado).toHaveBeenCalledWith(detalhado));
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://api/funis");
    expect(JSON.parse(String(init.body))).toMatchObject({ nome: "Vendas", etapas: [{ nome: "Novo" }] });
  });

  it("409 FUNIL_NOME_EM_USO aparece no campo Nome e o diálogo continua aberto com os campos", async () => {
    fetchMock.mockResolvedValueOnce(
      resposta(409, { ok: false, error: "Já existe um Funil com este nome.", codigo: "FUNIL_NOME_EM_USO", campo: "nome" }),
    );
    const onCriado = vi.fn();
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={onCriado} />);

    fireEvent.change(screen.getByLabelText(/^Nome( \*)?$/), { target: { value: "Vendas" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar Funil" }));

    await screen.findByText("Já existe um Funil com este nome.");
    expect(onCriado).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/^Nome( \*)?$/) as HTMLInputElement).value).toBe("Vendas");
  });

  it("a única Etapa não pode ser removida e diz por quê", () => {
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={vi.fn()} />);
    // U-185: o Remover diz de qual Etapa é (pela posição, como os campos da linha).
    const remover = screen.getByRole("button", { name: "Remover a Etapa 1" });
    expect(remover.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Um Funil precisa de ao menos uma Etapa.");
  });

  it("escritor-C-01: a probabilidade fora de 0 a 100 cai NA LINHA da Etapa, diz qual Etapa e leva o foco ao campo", () => {
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Nome( \*)?$/), { target: { value: "Vendas" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Etapa" }));
    fireEvent.change(screen.getByLabelText("Nome da Etapa 2"), { target: { value: "Proposta" } });
    fireEvent.change(screen.getByLabelText("Probabilidade padrão da Etapa 2 (%)"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar Funil" }));

    const campo = screen.getByLabelText("Probabilidade padrão da Etapa 2 (%)");
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(campo);
    const erro = screen.getByText("Etapa 2: A probabilidade da Etapa é um número inteiro de 0 a 100.");
    // O erro mora na linha da Etapa, não solto abaixo da lista.
    expect(erro.closest("li")).toBe(campo.closest("li"));
    expect(fetchMock).not.toHaveBeenCalled();

    // escritor-C-02: corrigir o campo tira o erro na hora, sem precisar enviar de novo.
    fireEvent.change(campo, { target: { value: "60" } });
    expect(screen.queryByText(/Etapa 2: A probabilidade/)).toBeNull();
    expect(screen.getByLabelText("Probabilidade padrão da Etapa 2 (%)").getAttribute("aria-invalid")).toBe("false");
  });

  it("WP5: o \"Etapa N:\" do erro acompanha a posição da linha; mover a Etapa para cima renumera a frase", () => {
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/^Nome( \*)?$/), { target: { value: "Vendas" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Etapa" }));
    fireEvent.change(screen.getByLabelText("Nome da Etapa 2"), { target: { value: "Proposta" } });
    fireEvent.change(screen.getByLabelText("Probabilidade padrão da Etapa 2 (%)"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar Funil" }));
    expect(screen.getByText("Etapa 2: A probabilidade da Etapa é um número inteiro de 0 a 100.")).toBeTruthy();

    // Subir a Etapa com erro: a linha vira a 1ª, o erro vai junto com ela e a frase diz a posição nova.
    fireEvent.click(screen.getByRole("button", { name: "Subir a Etapa 2" }));
    expect(screen.queryByText(/^Etapa 2: A probabilidade/)).toBeNull();
    const erro = screen.getByText("Etapa 1: A probabilidade da Etapa é um número inteiro de 0 a 100.");
    expect(erro.closest("li")).toBe(screen.getByLabelText("Probabilidade padrão da Etapa 1 (%)").closest("li"));
    expect((screen.getByLabelText("Probabilidade padrão da Etapa 1 (%)") as HTMLInputElement).value).toBe("150");
  });

  it("escritor-C-02: sem Nome, o envio leva o foco ao Nome; digitar o nome tira o erro", () => {
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Criar Funil" }));
    const nome = screen.getByLabelText(/^Nome( \*)?$/);
    expect(screen.getByText("O Funil precisa de um nome.")).toBeTruthy();
    expect(document.activeElement).toBe(nome);
    fireEvent.change(nome, { target: { value: "Vendas" } });
    expect(screen.queryByText("O Funil precisa de um nome.")).toBeNull();
  });

  it("escritor-C-22 e C-04: os rótulos das colunas das Etapas aparecem uma vez, e o Novo Funil não tem a chave Privado", () => {
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Etapa" }));
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Etapa" }));
    expect(screen.getAllByText("Probabilidade padrão (%)").length).toBe(1);
    // Cada campo guarda o nome acessível dele.
    expect(screen.getByLabelText("Probabilidade padrão da Etapa 3 (%)")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Privado" })).toBeNull();
    expect(document.body.textContent).not.toMatch(/Nesta fase/);
  });

  it("Terceira passada · P3-8 (r2-escritor-c-1-01): o cabeçalho e as linhas das Etapas dividem as três trilhas por subgrid, e o rótulo da probabilidade fica na coluna dos campos", () => {
    render(<DialogoNovoFunil open onClose={vi.fn()} onCriado={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Adicionar Etapa" }));
    const rotulo = screen.getByText("Probabilidade padrão (%)");
    const cabecalho = rotulo.parentElement as HTMLElement;
    const campo = screen.getByLabelText("Probabilidade padrão da Etapa 1 (%)");
    const lista = campo.closest("ol") as HTMLElement;
    const grade = cabecalho.parentElement as HTMLElement;

    // O cabeçalho e a lista moram no mesmo invólucro, o ÚNICO com as três trilhas (antes, o cabeçalho tinha a grade dele
    // com dois itens: a trilha `auto` sem item valia 0, e o rótulo caía sobre as setas e o Remover das linhas).
    expect(lista.parentElement).toBe(grade);
    expect(grade.className).toContain("sm:grid-cols-[minmax(0,1fr)_9rem_auto]");
    const linhas = within(lista).getAllByRole("listitem");
    expect(linhas).toHaveLength(2);
    for (const no of [cabecalho, lista, ...linhas]) {
      expect(no.className.split(" ")).toEqual(expect.arrayContaining(["sm:col-span-full", "sm:grid-cols-subgrid"]));
      expect(no.className).not.toContain("sm:grid-cols-[");
    }

    // O cabeçalho segue escondido do leitor de tela (cada campo tem o nome dele), com Nome e a probabilidade nas duas
    // primeiras células; a terceira trilha, a das ações, fica sem rótulo.
    expect(cabecalho.getAttribute("aria-hidden")).toBe("true");
    expect([...cabecalho.children].map((celula) => celula.textContent)).toEqual(["Nome", "Probabilidade padrão (%)"]);
    // A 2ª célula do cabeçalho e a 2ª da linha são a mesma trilha: o campo da probabilidade mora na 2ª célula da linha.
    expect(linhas[0]?.children[1]?.contains(campo)).toBe(true);
    expect(linhas[0]?.children[0]?.contains(screen.getByLabelText("Nome da Etapa 1"))).toBe(true);
  });
});
