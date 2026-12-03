// @vitest-environment jsdom
/**
 * Checklist 1.2/1.3/1.7 — o editor de Formulários edita o que a página
 * pública mostra: ordem (subir/descer), seção, ajuda e condição de cada
 * pergunta; a pergunta nova depende de outra pelo id provisório; e o texto
 * velho de protótipo saiu. `StoreProvider` de verdade sobre um `Transporte`
 * falso: o que se prova é a chamada `updateForm` que sairia para o servidor.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, Transporte } from "@/dados/transporte";
import { FormsEditor } from "./forms-editor";

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

function montar(opcoes: { readonly secret?: string; readonly ajustar?: (estado: DataState) => void } = {}) {
  const estado = buildSeed();
  opcoes.ajustar?.(estado);
  // 09-02: quem não administra a Lista recebe o segredo do Formulário como "".
  if (opcoes.secret !== undefined) {
    const secret = opcoes.secret;
    estado.forms = estado.forms.map((f) => ({ ...f, secret }));
  }
  const gravar = vi.fn<Transporte["gravar"]>(async () => ({ tipo: "falha", erro: "fim do teste" }));
  const transporte: Transporte = { gravar, hidratar: async () => ({ tipo: "falha", erro: "sem servidor" }) };
  render(
    <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: ordensDeTodasAsColecoes(estado) }} transporte={transporte}>
      <FormsEditor listId="lst_prospeccao" bloqueio={undefined} report={() => {}} />
    </StoreProvider>,
  );
  return { gravar };
}

const escolher = (combobox: HTMLElement, opcao: string | RegExp) => {
  fireEvent.click(combobox);
  fireEvent.click(screen.getByRole("option", { name: opcao }));
};

/** O cartão da pergunta N (o `div.painel` em volta do campo "Pergunta N"). */
const cartao = (n: number) => screen.getByLabelText(`Pergunta ${n}`).closest(".painel") as HTMLElement;

afterEach(() => cleanup());

describe("FormsEditor — o link do Formulário (Fase 9, 1.1.3)", () => {
  it("segredo vazio: a frase no lugar do link, nenhum href '/f/' e sem 'Copiar link'", () => {
    montar({ secret: "" });
    expect(screen.getByText("Só quem administra a Lista vê o link.")).toBeTruthy();
    expect(document.querySelector('a[href^="/f/"]')).toBeNull();
    expect(document.body.textContent ?? "").not.toContain("/f/");
    expect(screen.queryByRole("button", { name: "Copiar link" })).toBeNull();
  });

  it("com segredo: o link /f/abc e 'Copiar link' aparecem como hoje", () => {
    montar({ secret: "abc" });
    expect(document.querySelector('a[href="/f/abc"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeTruthy();
    expect(screen.queryByText("Só quem administra a Lista vê o link.")).toBeNull();
  });
});

describe("FormsEditor — o Formulário editável (checklist 1.2/1.3/1.7)", () => {
  it("1.7: o texto velho de protótipo saiu", () => {
    montar();
    expect(screen.queryByText(/Protótipo: os dados vivem na memória/)).toBeNull();
  });

  it("seção, ajuda, condição pela pergunta nova (id provisório) e ordem saem na chamada updateForm", () => {
    const { gravar } = montar();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Pedido de contato" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar “Pedido de contato”" });

    // Pergunta 3: Centro de custo, na seção "Contato", com ajuda.
    fireEvent.click(within(dialogo).getByRole("button", { name: "Pergunta" }));
    fireEvent.change(within(cartao(3)).getByLabelText("Pergunta 3"), { target: { value: "Centro" } });
    escolher(within(cartao(3)).getByRole("combobox", { name: "Preenche" }), /^Campo: Centro de custo/);
    fireEvent.change(within(cartao(3)).getByLabelText("Seção", { exact: false }), { target: { value: "Contato" } });
    fireEvent.change(within(cartao(3)).getByLabelText("Ajuda", { exact: false }), { target: { value: "Quem atende" } });

    // Pergunta 4: Cliente, só quando o Centro for "Comercial".
    fireEvent.click(within(dialogo).getByRole("button", { name: "Pergunta" }));
    fireEvent.change(within(cartao(4)).getByLabelText("Pergunta 4"), { target: { value: "Cliente" } });
    escolher(within(cartao(4)).getByRole("combobox", { name: "Preenche" }), /^Campo: Cliente/);
    escolher(within(cartao(4)).getByRole("combobox", { name: "Mostrar" }), "Quando “Centro” for…");
    fireEvent.click(within(cartao(4)).getByRole("combobox", { name: "Abrir opções" }));
    fireEvent.click(screen.getByRole("option", { name: "Comercial" }));

    // Ordem: "Detalhes" desce uma posição (fica depois do "Centro").
    fireEvent.click(within(dialogo).getByRole("button", { name: "Descer pergunta 2" }));

    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    expect(gravar).toHaveBeenCalledTimes(1);
    const pedido = gravar.mock.calls[0]![0] as PedidoDeGravacao;
    expect(pedido.chamadas[0]!.nome).toBe("updateForm");
    const [formId, input] = pedido.chamadas[0]!.args as [string, { questions: Array<Record<string, unknown>> }];
    expect(formId).toBe("frm_demo");
    expect(input.questions.map((q) => q.label)).toEqual(["Assunto", "Centro", "Detalhes", "Cliente"]);
    const centro = input.questions[1]!;
    expect(centro).toMatchObject({ section: "Contato", help: "Quem atende", target: { kind: "field", definitionId: "fd_centro" } });
    expect(String(centro.id)).toMatch(/^novo_/);
    expect(input.questions[3]).toMatchObject({ showWhen: { questionId: centro.id, values: ["Comercial"] } });
    expect(input.questions[0]).not.toHaveProperty("showWhen");
  });

  it("remover a pergunta-gatilho tira a condição de quem dependia dela", () => {
    const { gravar } = montar();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Pedido de contato" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar “Pedido de contato”" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Pergunta" }));
    fireEvent.change(within(cartao(3)).getByLabelText("Pergunta 3"), { target: { value: "Centro" } });
    escolher(within(cartao(3)).getByRole("combobox", { name: "Preenche" }), /^Campo: Centro de custo/);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Pergunta" }));
    fireEvent.change(within(cartao(4)).getByLabelText("Pergunta 4"), { target: { value: "Cliente" } });
    escolher(within(cartao(4)).getByRole("combobox", { name: "Preenche" }), /^Campo: Cliente/);
    escolher(within(cartao(4)).getByRole("combobox", { name: "Mostrar" }), "Quando “Centro” for…");

    fireEvent.click(within(dialogo).getByRole("button", { name: "Remover pergunta 3" }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    const [, input] = (gravar.mock.calls[0]![0] as PedidoDeGravacao).chamadas[0]!.args as [string, { questions: Array<Record<string, unknown>> }];
    expect(input.questions.map((q) => q.label)).toEqual(["Assunto", "Detalhes", "Cliente"]);
    expect(input.questions[2]).not.toHaveProperty("showWhen");
  });
});

describe("FormsEditor — segunda passada (U-251, U-274)", () => {
  it("U-251: sem pergunta anterior que decida, o «Mostrar» some (só teria «Sempre»); com uma, aparece", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Pedido de contato" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar “Pedido de contato”" });
    // As duas de antes (o título e a descrição) não decidem nada: a 2ª não tem "Mostrar".
    expect(within(cartao(2)).queryByRole("combobox", { name: "Mostrar" })).toBeNull();

    fireEvent.click(within(dialogo).getByRole("button", { name: "Pergunta" }));
    fireEvent.change(within(cartao(3)).getByLabelText("Pergunta 3"), { target: { value: "Centro" } });
    escolher(within(cartao(3)).getByRole("combobox", { name: "Preenche" }), /^Campo: Centro de custo/);
    fireEvent.click(within(dialogo).getByRole("button", { name: "Pergunta" }));
    // A 3ª ainda não tem quem a decida; a 4ª tem a 3ª (escolha única).
    expect(within(cartao(3)).queryByRole("combobox", { name: "Mostrar" })).toBeNull();
    expect(within(cartao(4)).getByRole("combobox", { name: "Mostrar" })).toBeTruthy();
  });

  it("varredura: Subir e Descer desligados nas pontas e a «Obrigatória» do título dizem por quê", () => {
    montar();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Pedido de contato" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar “Pedido de contato”" });
    const motivo = (botao: HTMLElement) =>
      (botao.getAttribute("aria-describedby") ?? "")
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .join(" ");

    const subir = within(dialogo).getByRole("button", { name: "Subir pergunta 1" });
    expect(subir.getAttribute("aria-disabled")).toBe("true");
    expect(motivo(subir)).toContain("Já é a primeira pergunta.");
    const descer = within(dialogo).getByRole("button", { name: "Descer pergunta 2" });
    expect(descer.getAttribute("aria-disabled")).toBe("true");
    expect(motivo(descer)).toContain("Já é a última pergunta.");
    // Desligado, o clique não move nada.
    fireEvent.click(subir);
    expect(within(cartao(1)).getByLabelText("Pergunta 1")).toBeTruthy();
    expect((within(cartao(1)).getByLabelText("Pergunta 1") as HTMLInputElement).value).toBe("Assunto");

    // A 1ª preenche o título: a chave "Obrigatória" fica ligada e desligada, dizendo por quê.
    const obrigatoria = within(cartao(1)).getByRole("switch", { name: "Obrigatória" });
    expect((obrigatoria as HTMLButtonElement).disabled).toBe(true);
    expect(motivo(obrigatoria)).toBe("O título da Tarefa é sempre obrigatório.");
    // A da descrição se mexe e não tem motivo.
    expect(within(cartao(2)).getByRole("switch", { name: "Obrigatória" }).getAttribute("aria-describedby")).toBeNull();
  });

  it("U-274: o Formulário desatualizado diz o motivo sem travessão", () => {
    montar({
      ajustar: (estado) => {
        estado.fieldDefinitions = estado.fieldDefinitions.map((d) => (d.id === "fd_centro" ? { ...d, required: true } : d));
      },
    });
    const aviso = screen.getByRole("alert");
    expect(aviso.textContent).toMatch(/^Desatualizado: o link recusa envios\. /);
    expect(aviso.textContent).not.toContain("—");
  });
});

describe("FormsEditor — o foco depois de Arquivar e de Desarquivar (terceira passada · P3-7, r2-escritor-a-1-02)", () => {
  /** O servidor aceita: a gravação fica (com o transporte de falha do `montar`, ela voltaria atrás). */
  function montarAceitando(ajustar?: (estado: DataState) => void) {
    const estado = buildSeed();
    ajustar?.(estado);
    const transporte: Transporte = {
      gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
      hidratar: async () => ({ tipo: "falha", erro: "sem servidor" }),
    };
    render(
      <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: ordensDeTodasAsColecoes(estado) }} transporte={transporte}>
        <FormsEditor listId="lst_prospeccao" bloqueio={undefined} report={() => {}} />
      </StoreProvider>,
    );
  }
  /** Só o Formulário do seed nesta Lista, e mais um, "Segundo formulário", se pedido. */
  const comFormularios = (segundo: boolean) => (estado: DataState) => {
    const demo = estado.forms.find((f) => f.id === "frm_demo")!;
    estado.forms = estado.forms.filter((f) => f.listId !== "lst_prospeccao" || f.id === "frm_demo");
    if (segundo) estado.forms.push({ ...demo, id: "frm_segundo", name: "Segundo formulário", secret: "segredo-do-segundo" });
  };
  async function arquivar(nome: string) {
    const menu = screen.getByRole("button", { name: `Ações de ${nome}` });
    act(() => menu.focus());
    fireEvent.click(menu);
    fireEvent.click(screen.getByRole("menuitem", { name: "Arquivar" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog", { name: "Arquivar este Formulário?" })).getByRole("button", { name: "Arquivar" }));
    });
  }

  it("arquivar o primeiro de dois leva o foco ao ⋯ do outro", async () => {
    montarAceitando(comFormularios(true));
    await arquivar("Pedido de contato");
    expect(screen.queryByRole("button", { name: "Ações de Pedido de contato" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Segundo formulário" }));
  });

  it("arquivar o último da lista leva o foco ao ⋯ do anterior", async () => {
    montarAceitando(comFormularios(true));
    await arquivar("Segundo formulário");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Pedido de contato" }));
  });

  it("arquivar o único leva o foco a «Novo Formulário»", async () => {
    montarAceitando(comFormularios(false));
    await arquivar("Pedido de contato");
    expect(screen.getByText("Nenhum Formulário.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Novo Formulário" }));
  });

  it("desarquivar leva o foco ao ⋯ do Formulário, de volta na lista ativa", async () => {
    montarAceitando((estado) => {
      comFormularios(false)(estado);
      estado.forms = estado.forms.map((f) => (f.id === "frm_demo" ? { ...f, lifecycle: "arquivado" as const, enabled: false } : f));
    });
    fireEvent.click(screen.getByText("Arquivados (1)"));
    const desarquivar = screen.getByRole("button", { name: "Desarquivar" });
    act(() => desarquivar.focus());
    await act(async () => {
      fireEvent.click(desarquivar);
    });
    expect(screen.queryByText("Arquivados (1)")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Pedido de contato" }));
  });
});
