// @vitest-environment jsdom
/**
 * Segunda passada do pente fino (G1) — o bloco CRM da ficha da Tarefa conversacional e o "Criar Negócio":
 *  - U-025: o estado e o Atribuído da Conversa não se editam ali, então são texto (nem botão desligado, nem parada de
 *    Tab), com a frase de onde mudam; sem Atribuído, "Ninguém atribuído";
 *  - U-069: o nome do Contato corta na coluna, com o texto inteiro no title (`TextoTruncado`);
 *  - U-014: o Valor do Negócio é texto com teclado decimal e a regra do Novo Negócio: "1.500" é mil e quinhentos, com a
 *    prévia em reais; o que a regra recusa é erro do campo e desliga o Criar; a regra do Funil é dita uma vez só.
 * Molde de `tarefa-completa-gestos.test.tsx`: a api é falsa, a regra do valor é a de verdade.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { montarTarefaConversacional } from "./tarefa-conversacional-de-teste";
import type { ResumoDaTarefaConversacional } from "@n1/dominio/crm/resumo-da-tarefa";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";

const { resumo, criarNegocio, rehidratar } = vi.hoisted(() => ({
  resumo: { atual: undefined as unknown },
  criarNegocio: vi.fn(),
  rehidratar: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/dados/store", async (original) => ({
  ...(await original<typeof import("@/dados/store")>()),
  useRehidratar: () => rehidratar,
}));

vi.mock("@/features/crm/conversation-thread", async (original) => ({
  ...(await original<typeof import("@/features/crm/conversation-thread")>()),
  ConversationThread: () => <div data-testid="fio-da-conversa" />,
}));

vi.mock("@/dados/crm/tarefas-conversacionais", () => ({
  useResumoDaTarefa: () => resumo.atual,
  useConversaAbertaDoPar: () => ({ conversa: undefined }),
  trocarCanalDaTarefa: vi.fn(),
  vincularNegocioATarefa: vi.fn(),
  criarNegocioDaTarefa: criarNegocio,
}));

vi.mock("@/dados/crm/contatos", () => ({ useContato: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/canais", () => ({ useCanais: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/negocios", async (original) => ({
  ...(await original<typeof import("@/dados/crm/negocios")>()),
  useNegocios: () => ({ data: { ok: true, total: 0, itens: [] } }),
}));
vi.mock("@/dados/crm/funis", () => ({
  useFunis: () => ({ data: { ok: true, total: 1, itens: [{ funil: { id: "fn_1", nome: "Funil de Vendas" }, totalEtapas: 3, negociosAbertos: 0 }] } }),
}));

const TAREFA = "tsk_lst_funil_sdr_deal_sdr_2";

const RESUMO: ResumoDaTarefaConversacional = {
  taskId: TAREFA,
  contato: { id: "ct_novo_77", nome: "Helena Prado de Albuquerque e Vasconcelos Sociedade de Advogados" },
  canal: { id: "ck_novo_1", nome: "Atendimento", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", conexao: "conectada" },
  ultimaMensagem: null,
  negocio: null,
  empresa: null,
  qualificacaoId: null,
  conversa: { situacao: "aberta", estado: "ativo", atribuido: null },
};

let state: DataState;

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
  montarTarefaConversacional(state);
  resumo.atual = RESUMO;
  criarNegocio.mockReset();
  rehidratar.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(): void {
  const transporte: Transporte = {
    gravar: vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  render(
    <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      <TarefaCompleta taskId={TAREFA} modo="popup" />
    </StoreProvider>,
  );
}

describe("O bloco CRM: o que não se edita ali é texto (U-025, U-069)", () => {
  it("o estado e o Atribuído da Conversa são texto, fora do Tab, e a ficha diz onde eles mudam", () => {
    montar();
    const estado = screen.getByText("Aberta");
    expect(estado.closest("button")).toBeNull();
    const atribuido = screen.getByText("Ninguém atribuído");
    expect(atribuido.closest("button")).toBeNull();
    expect(screen.queryByText("Sem Atribuído")).toBeNull();
    expect(screen.getByText("O estado e o Atribuído mudam na Caixa de Entrada, na Conversa.")).toBeTruthy();
    // Nenhum botão desligado sem motivo no bloco: o que não edita não finge que editaria.
    const crm = screen.getByText("CRM").closest("section") as HTMLElement;
    for (const botao of within(crm).queryAllByRole("button")) {
      if (botao.getAttribute("aria-disabled") === "true") expect(botao.getAttribute("aria-describedby")).toBeTruthy();
    }
  });

  it("o nome do Contato corta na coluna, com o texto inteiro no title quando corta (`TextoTruncado`)", () => {
    montar();
    const nome = screen.getByText(RESUMO.contato!.nome);
    expect(nome.className).toContain("texto-truncado");
    expect(nome.closest("a")?.getAttribute("href")).toBe("/crm/contatos/ct_novo_77");
  });

  it("Terceira passada · P3-5 (r2-trabalho-2-2-01): na linha Canal o que não cabe desce de linha; o nome só corta sozinho na linha, e o selo do provedor nunca corta", () => {
    resumo.atual = { ...RESUMO, canal: { id: "ck_email", nome: "APOGEU", tipo: "email", provedor: "email-imap-smtp", conexao: "conectada" } };
    montar();
    const nome = screen.getByText("APOGEU");
    // O nome é o texto que corta (com o title quando corta), e nunca passa da linha.
    expect(nome.className).toContain("texto-truncado");
    expect(nome.className.split(/\s+/)).toEqual(expect.arrayContaining(["min-w-0", "max-w-full"]));
    // A pílula do tipo, o nome e o selo do provedor moram num contêiner que QUEBRA, não num que espreme.
    const linha = nome.parentElement as HTMLElement;
    expect(linha.className.split(/\s+/)).toEqual(expect.arrayContaining(["flex", "flex-wrap", "gap-x-2", "gap-y-1"]));
    expect(linha.children).toHaveLength(3);
    const selo = linha.lastElementChild as HTMLElement;
    expect(selo.classList.contains("pilula")).toBe(true);
    expect(selo.textContent).toBe("IMAP/SMTP");
    expect(selo.className).not.toContain("texto-truncado");
  });
});

describe("Criar Negócio a partir desta Tarefa: o Valor à brasileira (U-014)", () => {
  function abrirODialogo(): HTMLElement {
    montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0] as HTMLElement);
    fireEvent.click(screen.getByRole("menuitem", { name: "Criar Negócio a partir desta Tarefa" }));
    const dialogo = screen.getByRole("dialog", { name: "Criar Negócio a partir desta Tarefa" });
    fireEvent.click(within(dialogo).getByRole("combobox", { name: /Funil/ }));
    fireEvent.click(screen.getByRole("option", { name: /Funil de Vendas/ }));
    return dialogo;
  }

  it("«1.500» é mil e quinhentos: a prévia diz R$ 1.500,00 e a api recebe «1500»", async () => {
    criarNegocio.mockResolvedValue({ task: {}, negocio: { id: "ng_1", titulo: "Negócio da Helena" } });
    const dialogo = abrirODialogo();
    const valor = within(dialogo).getByLabelText(/Valor em reais/) as HTMLInputElement;
    expect(valor.type).toBe("text");
    expect(valor.getAttribute("inputmode")).toBe("decimal");
    fireEvent.change(valor, { target: { value: "1.500" } });
    const previa = document.getElementById(valor.getAttribute("aria-describedby") ?? "");
    expect(previa?.textContent).toMatch(/^R\$\s1\.500,00$/);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Criar Negócio" }));
    await waitFor(() => expect(criarNegocio).toHaveBeenCalledTimes(1));
    expect((criarNegocio.mock.calls[0] as [string, { valor?: string }])[1].valor).toBe("1500");
  });

  it("«1.234,50» também vale e vai como «1234.50»", async () => {
    criarNegocio.mockResolvedValue({ task: {}, negocio: { id: "ng_1", titulo: "Negócio da Helena" } });
    const dialogo = abrirODialogo();
    fireEvent.change(within(dialogo).getByLabelText(/Valor em reais/), { target: { value: "1.234,50" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Criar Negócio" }));
    await waitFor(() => expect(criarNegocio).toHaveBeenCalledTimes(1));
    expect((criarNegocio.mock.calls[0] as [string, { valor?: string }])[1].valor).toBe("1234.50");
  });

  it("o que a regra recusa é erro do campo, sem prévia, e o Criar desliga com o mesmo motivo", () => {
    const dialogo = abrirODialogo();
    const valor = within(dialogo).getByLabelText(/Valor em reais/);
    fireEvent.change(valor, { target: { value: "1,5,0" } });
    expect(valor.getAttribute("aria-invalid")).toBe("true");
    expect(within(dialogo).getByRole("alert").textContent).toBe("Informe um valor com até 2 casas decimais, como 1.234,50.");
    expect(dialogo.querySelector("[data-previa-do-valor]")).toBeNull();
    const criar = within(dialogo).getByRole("button", { name: "Criar Negócio" });
    expect(criar.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(criar);
    expect(criarNegocio).not.toHaveBeenCalled();
  });

  it("as ajudas: o Título diz o que acontece vazio, o Valor dá o exemplo, e a regra do Funil aparece uma vez só", () => {
    const dialogo = abrirODialogo();
    expect(within(dialogo).getByText("Se ficar vazio, usa o título da Tarefa.")).toBeTruthy();
    expect(within(dialogo).getByText("Opcional. Ex.: 1.234,50")).toBeTruthy();
    expect((dialogo.textContent ?? "").split("primeira Etapa").length - 1).toBe(1);
  });
});
