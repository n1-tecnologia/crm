// @vitest-environment jsdom
/**
 * Segunda passada · G5 — as páginas públicas FORA da casca, como o Next as monta:
 * o Server Component chamado com os `params`, o que ele devolve desenhado sem
 * `StoreProvider` nenhum (o `(publico)/layout.tsx` não tem store).
 *
 *  - U-220: o link válido de `/p/<segredo>` abre a Tarefa (antes, `useFormat`
 *    lia o store e todo link caía em "Algo deu errado"), e o vazio é texto;
 *  - U-012: os estados sem conteúdo (os três de `/f`, os dois de `/p`) não
 *    entregam FUNÇÃO a componente nenhum (o ícone ia como componente ao `Icone`
 *    cliente, e o RSC recusa: "Functions cannot be passed directly to Client
 *    Components"), e a frase do link revogado não manda ao Financeiro.
 */

import { isValidElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { TarefaPublica } from "@n1/dominio/tarefa-publica";
import { transportePublico } from "@/dados/transporte-publico";
import FormularioPublicoPage from "./f/[segredo]/page";
import TarefaPublicaPage from "./p/[segredo]/page";

vi.mock("@/dados/transporte-publico", () => ({
  transportePublico: {
    obterFormulario: vi.fn(),
    obterTarefaPublica: vi.fn(),
    pedirTicket: vi.fn(),
    enviarSubmissao: vi.fn(),
  },
}));

const obterTarefa = vi.mocked(transportePublico.obterTarefaPublica);
const obterFormulario = vi.mocked(transportePublico.obterFormulario);

const params = (segredo: string) => ({ params: Promise.resolve({ segredo }) });

/**
 * Onde a árvore que o servidor devolve entrega uma função: a prop de um
 * elemento (inclusive dentro de outro elemento passado como prop) ou um dado
 * com função dentro. Tudo o que a página do servidor monta aqui é componente
 * cliente ou elemento do DOM, e nenhum dos dois recebe função do servidor.
 */
function funcoesEntregues(no: unknown, caminho = "página"): string[] {
  if (Array.isArray(no)) return no.flatMap((filho, i) => funcoesEntregues(filho, `${caminho}[${i}]`));
  if (!isValidElement(no)) return [];
  const tipo = typeof no.type === "string" ? no.type : ((no.type as { name?: string }).name ?? "componente");
  const achados: string[] = [];
  const emDado = (valor: unknown, onde: string): void => {
    if (typeof valor === "function") achados.push(onde);
    else if (isValidElement(valor)) achados.push(...funcoesEntregues(valor, onde));
    else if (Array.isArray(valor)) valor.forEach((item, i) => emDado(item, `${onde}[${i}]`));
    else if (valor && typeof valor === "object") for (const [chave, item] of Object.entries(valor)) emDado(item, `${onde}.${chave}`);
  };
  for (const [prop, valor] of Object.entries(no.props as Record<string, unknown>)) {
    if (prop === "children") achados.push(...funcoesEntregues(valor, `${caminho} › ${tipo}`));
    else emDado(valor, `${caminho} › ${tipo}.${prop}`);
  }
  return achados;
}

function tarefa(parcial: Partial<TarefaPublica> = {}): TarefaPublica {
  return {
    title: "Revisar o contrato",
    description: "",
    priority: "alta",
    assignees: ["Júlia", "—"],
    fields: [
      { nome: "Cliente", valor: "Acme" },
      { nome: "Observação", valor: "—" },
    ],
    subtasks: [{ title: "Ler a cláusula 3" }],
    checklists: [{ name: "Antes de assinar", items: [{ text: "Conferir CNPJ", done: true }] }],
    comments: [{ author: "Júlia", createdAt: new Date(Date.now() - 5 * 60_000).toISOString(), content: "Olhei a primeira parte." }],
    ...parcial,
  };
}

async function montar(pagina: Promise<ReactNode>) {
  const arvore = await pagina;
  render(<>{arvore}</>);
  return arvore;
}

beforeEach(() => {
  obterTarefa.mockReset();
  obterFormulario.mockReset();
});

afterEach(() => cleanup());

describe("/p/<segredo> fora da casca (U-220)", () => {
  it("o link válido abre a Tarefa sem StoreProvider, com o vazio dito em palavras", async () => {
    obterTarefa.mockResolvedValue({ tipo: "ok", tarefa: tarefa() });

    const arvore = await montar(TarefaPublicaPage(params("segredo-bom")));

    expect(screen.getByRole("heading", { level: 1, name: "Revisar o contrato" })).toBeTruthy();
    expect(screen.getByText("Sem descrição.")).toBeTruthy();
    expect(screen.getByText("Sem Status")).toBeTruthy();
    expect(screen.getByText("Vazio")).toBeTruthy();
    expect(screen.getByText("Responsáveis: Júlia, sem nome")).toBeTruthy();
    expect(screen.getByText(/Júlia · há 5 minutos/)).toBeTruthy();
    // O item feito diz o estado em palavras (o desenho é só do Lucide, pelo Icone).
    expect(screen.getByText("Feito:")).toBeTruthy();
    expect(document.body.textContent).not.toContain("—");
    expect(document.body.textContent).not.toMatch(/[☑☐]/);
    expect(funcoesEntregues(arvore)).toEqual([]);
  });

  it("formata o vencimento em pt-BR, sem ler o Locale do store", async () => {
    obterTarefa.mockResolvedValue({ tipo: "ok", tarefa: tarefa({ dueDate: { form: "civilDay", value: "2026-12-05" } }) });
    await montar(TarefaPublicaPage(params("segredo-bom")));
    expect(screen.getByText("Vencimento: 05/12/2026")).toBeTruthy();
  });

  it("o link indisponível diz para pedir outro a quem enviou, sem entregar função ao cliente (U-012)", async () => {
    obterTarefa.mockResolvedValue({ tipo: "indisponivel" });
    const arvore = await montar(TarefaPublicaPage(params("revogado")));
    expect(screen.getByText("Link indisponível")).toBeTruthy();
    expect(screen.getByText("Este link não está mais disponível. Peça um novo a quem o enviou.")).toBeTruthy();
    expect(funcoesEntregues(arvore)).toEqual([]);
  });

  it("a falha oferece tentar de novo pela própria URL, sem mandar conferir a internet", async () => {
    obterTarefa.mockResolvedValue({ tipo: "falha", erro: "Sem conexão com o servidor." });
    const arvore = await montar(TarefaPublicaPage(params("abc")));
    expect(screen.getByText("Não foi possível carregar a Tarefa.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Tentar novamente" }).getAttribute("href")).toBe("/p/abc");
    expect(document.body.textContent).not.toMatch(/sua conexão/i);
    expect(funcoesEntregues(arvore)).toEqual([]);
  });
});

describe("/f/<segredo>: os três estados sem Formulário (U-012)", () => {
  it("indisponível: a frase não manda ao Financeiro", async () => {
    obterFormulario.mockResolvedValue({ tipo: "indisponivel" });
    const arvore = await montar(FormularioPublicoPage(params("revogado")));
    expect(screen.getByText("Formulário indisponível")).toBeTruthy();
    expect(screen.getByText("Este link não está mais disponível. Peça um novo a quem o enviou.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Financeiro");
    expect(funcoesEntregues(arvore)).toEqual([]);
  });

  it("em revisão: a frase do servidor", async () => {
    obterFormulario.mockResolvedValue({ tipo: "desatualizado", erro: "Este Formulário está desatualizado: peça a quem o enviou para revisá-lo." });
    const arvore = await montar(FormularioPublicoPage(params("antigo")));
    expect(screen.getByText("Formulário em revisão")).toBeTruthy();
    expect(screen.getByText("Este Formulário está desatualizado: peça a quem o enviou para revisá-lo.")).toBeTruthy();
    expect(funcoesEntregues(arvore)).toEqual([]);
  });

  it("falha: tentar de novo pela própria URL", async () => {
    obterFormulario.mockResolvedValue({ tipo: "falha", erro: "O servidor não respondeu." });
    const arvore = await montar(FormularioPublicoPage(params("xyz")));
    expect(screen.getByRole("link", { name: "Tentar novamente" }).getAttribute("href")).toBe("/f/xyz");
    expect(funcoesEntregues(arvore)).toEqual([]);
  });

  it("com o Formulário, o servidor entrega só o segredo e o DTO", async () => {
    obterFormulario.mockResolvedValue({
      tipo: "ok",
      formulario: { formId: "frm_1", title: "Inscrição no evento", questions: [{ id: "q1", label: "Seu nome", required: true, kind: "text" }] },
    });
    const arvore = await montar(FormularioPublicoPage(params("bom")));
    expect(screen.getByRole("heading", { level: 1, name: "Inscrição no evento" })).toBeTruthy();
    expect(funcoesEntregues(arvore)).toEqual([]);
  });
});
