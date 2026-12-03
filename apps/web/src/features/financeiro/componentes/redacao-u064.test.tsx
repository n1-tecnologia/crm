// @vitest-environment jsdom
/**
 * Fechamento · Frente D1 (U-064, a varredura final de redação) — as telas do Financeiro.
 *
 * Prova: o "Produto(s)" de máquina virou "Produtos"; a contagem do cabeçalho tem o milhar do pt-BR (as notas fiscais
 * passam de mil) e o plural da casca; a célula vazia não escreve travessão (nada à vista, a frase só para o leitor de
 * tela); e o código que o `automation/` manda sem acento ("concluida", "media") sai com acento.
 *
 * A loja é a de verdade sobre o seed (um Espaço em pt-BR: a lista de registros e a formatação a leem) e as Server
 * Actions são falsas: nada aqui fala com a api.
 */

import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render as renderizar, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";

vi.mock("next/navigation", () => ({
  usePathname: () => "/financeiro",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams("empresa=tria&tipo=pagar"),
}));
// As Server Actions importam o cliente do servidor (`server-only`); estes testes não gravam nada.
vi.mock("@/features/financeiro/dados/acoes", () => ({
  executarWorkflow: vi.fn(),
  salvarAliquotas: vi.fn(),
  importarPlanoDeContas: vi.fn(),
  removerLinhaDoPlanoDeContas: vi.fn(),
}));

import { TabelaDeNotasFiscais } from "./tabela-de-notas-fiscais";
import { TabelaDeProdutos } from "./tabela-de-produtos";
import { PainelDoDashboard } from "./painel-do-dashboard";
import { PainelDeWorkflows } from "./painel-de-workflows";
import { TabelaDoPlanoDeContas } from "./tabela-do-plano-de-contas";
import { TabelaDeAprovacoes } from "./tabela-de-aprovacoes";
import { TabelaDeProblemas } from "./tabela-de-problemas";

const LIDO_EM = "2026-11-25T10:00:00.000Z";

/** Monta dentro da loja de verdade sobre o seed (o Espaço do seed fala pt-BR). */
function render(no: ReactNode) {
  const estado = buildSeed();
  const transporte: Transporte = {
    gravar: vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return renderizar(
    <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
      {no}
    </StoreProvider>,
  );
}

afterEach(() => {
  cleanup();
});

/** Uma nota sem nada preenchido além do id: toda célula opcional vazia. */
const notaVazia = (id: string) => ({
  id,
  idPedido: null,
  cliente: null,
  produtos: null,
  valorTotal: null,
  formaPagamento: null,
  statusPedido: null,
  controleEmissao: false,
  emissaoNotaProduto: false,
  emissaoNotaServico: false,
  notaCancelamento: false,
  seteDias: false,
  aprovadoEm: null,
});

/** O cabeçalho de uma tabela pelo texto das colunas. */
const colunas = (): string[] => [...document.querySelectorAll("thead th")].map((th) => th.textContent ?? "");

describe("Notas fiscais (U-064)", () => {
  it("a coluna é «Produtos», sem o «(s)», e o cabeçalho conta com o milhar: 1.234 de 1.234 notas", () => {
    const notas = Array.from({ length: 1234 }, (_, i) => ({ ...notaVazia(`nf_${i}`), idPedido: `PED-${i}`, cliente: "Cliente" }));
    render(<TabelaDeNotasFiscais notas={notas} lidoEm={LIDO_EM} />);
    expect(colunas()).toContain("Produtos");
    expect(colunas().some((c) => c.includes("("))).toBe(false);
    expect(screen.getByText("1.234 de 1.234 notas")).toBeTruthy();
  });

  it("uma nota só é «1 de 1 nota»; a célula vazia fica vazia para os olhos e diz o que falta ao leitor de tela", () => {
    render(<TabelaDeNotasFiscais notas={[notaVazia("nf_vazia")]} lidoEm={LIDO_EM} />);
    expect(screen.getByText("1 de 1 nota")).toBeTruthy();
    const linha = screen.getByText("Sem pedido").closest("tr") as HTMLElement;
    for (const frase of ["Sem pedido", "Sem cliente", "Sem produtos", "Valor não informado", "Sem forma de pagamento", "Sem status", "Sem data de aprovação"]) {
      expect(within(linha).getByText(frase).className).toBe("sr-only");
    }
    // A data vazia não prova que o pedido não foi aprovado: a frase diz o que falta, não um estado.
    expect(within(linha).queryByText("Não aprovada")).toBeNull();
    expect(document.querySelector("table")?.textContent).not.toContain("—");
  });

  it("o pedido aprovado sem a data não ouve «aprovado» e «não aprovada» na mesma linha", () => {
    render(<TabelaDeNotasFiscais notas={[{ ...notaVazia("nf_aprovada"), idPedido: "PED-7", statusPedido: "aprovado" }]} lidoEm={LIDO_EM} />);
    const linha = screen.getByText("PED-7").closest("tr") as HTMLElement;
    expect(within(linha).getByText("aprovado")).toBeTruthy();
    expect(within(linha).getByText("Sem data de aprovação").className).toBe("sr-only");
    expect(linha.textContent).not.toMatch(/não aprovad/i);
  });
});

describe("Produtos (U-064)", () => {
  const produto = (id: string, nome: string | null) => ({ id, idProduto: `P-${id}`, nomeProduto: nome, porcentagemServico: "5", porcentagemProduto: "3" });

  it("o cabeçalho conta por extenso, no singular e no plural, em vez de «42 de 42»", () => {
    const { unmount } = render(<TabelaDeProdutos produtos={[produto("1", "Curso")]} lidoEm={LIDO_EM} />);
    expect(screen.getByText("1 produto")).toBeTruthy();
    unmount();
    render(<TabelaDeProdutos produtos={[produto("1", "Curso"), produto("2", "Mentoria")]} lidoEm={LIDO_EM} />);
    expect(screen.getByText("2 produtos")).toBeTruthy();
    expect(screen.queryByText("2 de 2")).toBeNull();
  });

  it("o produto sem nome fica só com o código à vista, e o leitor de tela ouve «Sem nome»", () => {
    render(<TabelaDeProdutos produtos={[produto("9", null)]} lidoEm={LIDO_EM} />);
    expect(screen.getByText("Sem nome").className).toBe("sr-only");
    expect(document.querySelector("table")?.textContent).not.toContain("—");
  });
});

describe("Resumo e Workflows: o código do automation/ sai com acento (U-064)", () => {
  it("a severidade «media» se escreve «média»", () => {
    render(
      <PainelDoDashboard
        dashboard={{
          metricas: [],
          atencao: [{ id: "a1", titulo: "Solicitação parada", severidade: "media", idade: LIDO_EM }],
          problemas: [{ id: "p1", titulo: "Conta sem categoria", severidade: "alta", idade: LIDO_EM }],
        }}
      />,
    );
    expect(screen.getByText("média")).toBeTruthy();
    expect(screen.queryByText("media")).toBeNull();
  });

  it("o status «concluida» se escreve «concluída», e a execução sem fim não escreve travessão", () => {
    render(
      <PainelDeWorkflows
        catalogo={[
          {
            key: "tria-invoice-emit",
            nome: "Emitir notas",
            descricao: "Emite as notas pendentes.",
            tenant: "tria",
            gatilho: { tipo: "agenda" },
            passos: [],
            executavelManualmente: false,
            ultimaExecucao: { status: "concluida", iniciadaEm: LIDO_EM, finalizadaEm: LIDO_EM },
          },
        ]}
        historico={[
          { id: "e1", workflowKey: "tria-invoice-emit", workflowNome: "Emitir notas", status: "executando", iniciadaEm: LIDO_EM, finalizadaEm: null },
        ]}
      />,
    );
    expect(screen.getByText("concluída")).toBeTruthy();
    expect(screen.queryByText("concluida")).toBeNull();
    expect(screen.getByText("Ainda não terminou").className).toBe("sr-only");
    expect(document.body.textContent).not.toContain("—");
  });
});

describe("Plano de contas (U-064)", () => {
  it("a coluna do identificador é a sigla «ID», como no CRM, e o cabeçalho conta as linhas com o milhar", () => {
    const linhas = Array.from({ length: 1200 }, (_, i) => ({ id: `${i}`, conteudo: `cod ${i}, Categoria, Descrição` }));
    render(<TabelaDoPlanoDeContas linhas={linhas} lidoEm={LIDO_EM} />);
    expect(colunas()).toContain("ID");
    expect(colunas()).not.toContain("Id");
    expect(colunas()).not.toContain("id");
    expect(screen.getByText("1.200 linhas")).toBeTruthy();
  });
});

describe("Aprovações pendentes e Problemas (U-064)", () => {
  it("a coluna do identificador é a sigla «ID» nas duas, a mesma do Plano de contas", () => {
    const { unmount } = render(<TabelaDeAprovacoes linhas={[{ id: "12", fornecedor: "Fornecedor", status: "pendente", previsao: LIDO_EM }]} />);
    expect(colunas()).toContain("ID");
    expect(colunas()).not.toContain("Id");
    unmount();

    render(
      <TabelaDeProblemas
        linhas={[{ id: "7", severidade: "aviso", titulo: "Conta sem categoria", descricao: "Falta a categoria.", onde: "Contas a pagar", idade: LIDO_EM, tecnico: {} }]}
      />,
    );
    expect(colunas()).toContain("ID");
    expect(colunas()).not.toContain("Id");
  });

  it("o vazio das Aprovações pendentes fala do processo antigo, sem o «pipeline» que o glossário não usa", () => {
    render(<TabelaDeAprovacoes linhas={[]} />);
    expect(screen.getByText("Ela esvazia com o tempo, à medida que o processo antigo se encerra. As decisões acontecem em Aprovações.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/pipeline/i);
  });
});
