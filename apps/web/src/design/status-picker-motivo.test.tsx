// @vitest-environment jsdom
/**
 * Terceira passada · P3-1 (U-207): o motivo das opções desligadas do `StatusPicker` à vista.
 *
 * Na conta a pagar em "para pagar", as sete opções que avançam ficavam apagadas, sem cadeado, e o mesmo motivo
 * ("Para sair de “para pagar” falta: …") morava escondido no `title` de cada uma; o `.item-menu` desligado nem recebe
 * o ponteiro, então o `title` não aparecia. Agora:
 *  - motivo comum a todas as desligadas: uma vez, no alto da lista, e cada desligada aponta para ele;
 *  - motivos diferentes: cada desligada aponta para o seu, num nó escondido fora do botão (o nome da opção não muda);
 *  - a desligada leva o cadeado; o `title` de cada uma fica (os testes da ficha o leem) e o gatilho segue "Mudar o Status".
 *
 * A regra de quem trava (liberar "negado" sem os dados de pagamento) é do domínio e da Lista, e não muda aqui.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StatusPicker } from "./components";

afterEach(() => cleanup());

const STATUS = [
  { id: "pagar", name: "para pagar", category: "naoIniciado" as const, color: "var(--texto-3)" },
  { id: "omie", name: "em lançamento omie", category: "emAndamento" as const, color: "var(--info)" },
  { id: "pago", name: "pago", category: "concluido" as const, color: "var(--sucesso)" },
  { id: "negado", name: "negado", category: "fechado" as const, color: "var(--erro)" },
];

const FALTA = "Para sair de “para pagar” falta: Forma de pagamento, Fornecedor.";

/** A descrição que o leitor de tela ouve: o texto dos nós que o `aria-describedby` aponta. */
const descricao = (el: HTMLElement): string =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

function abrir(optionBlockReason: (id: string) => string | undefined) {
  render(<StatusPicker options={STATUS} value="pagar" onChange={() => {}} optionBlockReason={optionBlockReason} />);
  const gatilho = screen.getByTitle("Mudar o Status");
  fireEvent.click(gatilho);
  return { gatilho, lista: screen.getByRole("listbox") };
}

describe("StatusPicker: o motivo das desligadas à vista (U-207)", () => {
  it("SP1. o mesmo motivo em todas: aparece uma vez, no alto da lista, e cada desligada o descreve e leva o cadeado", () => {
    const { gatilho, lista } = abrir((id) => (id === "pagar" ? undefined : FALTA));
    // Uma vez à vista (o `title` de cada opção não é texto da tela), antes da lista.
    const nota = screen.getByText(FALTA);
    expect(screen.getAllByText(FALTA)).toHaveLength(1);
    expect(nota.tagName).toBe("P");
    expect(nota.compareDocumentPosition(lista) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // A nota não dá a largura ao painel (ele encolhe para caber): a lista dá, e a nota quebra linha nela.
    expect(nota.className).toContain("w-0");
    expect(nota.className).toContain("min-w-full");
    for (const nome of ["em lançamento omie", "pago", "negado"]) {
      // O nome da opção continua começando pelo do Status (a jornada do Financeiro a acha assim).
      const opcao = screen.getByRole("option", { name: new RegExp(`^${nome}`) });
      expect(opcao.getAttribute("aria-disabled")).toBe("true");
      expect(opcao.getAttribute("aria-describedby")).toBe(nota.id);
      expect(descricao(opcao)).toBe(FALTA);
      expect(opcao.querySelector("[data-cadeado]")).not.toBeNull();
      // O `title` fica: os testes da ficha da Tarefa e da conta leem o motivo por ele.
      expect(opcao.getAttribute("title")).toBe(FALTA);
    }
    // A atual não é desligada: sem cadeado e sem descrição.
    const atual = screen.getByRole("option", { name: /^para pagar/ });
    expect(atual.getAttribute("aria-describedby")).toBeNull();
    expect(atual.querySelector("[data-cadeado]")).toBeNull();
    // O gatilho segue o de sempre.
    expect(gatilho.getAttribute("title")).toBe("Mudar o Status");
  });

  it("SP2. motivos diferentes: sem a nota do alto; cada desligada descreve o seu, sem mudar o nome da opção", () => {
    const motivos: Record<string, string> = { pago: "Só uma conta aprovada é paga.", negado: "Negar pede um motivo." };
    abrir((id) => motivos[id]);
    expect(document.querySelector("[data-motivo-comum]")).toBeNull();
    for (const [id, motivo] of Object.entries(motivos)) {
      const nome = STATUS.find((s) => s.id === id)?.name ?? "";
      const opcao = screen.getByRole("option", { name: new RegExp(`^${nome}`) });
      expect(descricao(opcao)).toBe(motivo);
      expect(opcao.querySelector("[data-cadeado]")).not.toBeNull();
      // O motivo mora fora do botão, escondido: o nome da opção é só o Status e a categoria.
      expect(opcao.textContent).not.toContain(motivo);
    }
    // A que pode ser escolhida não tem cadeado nem descrição.
    const livre = screen.getByRole("option", { name: /^em lançamento omie/ });
    expect(livre.getAttribute("aria-disabled")).toBe("false");
    expect(livre.getAttribute("aria-describedby")).toBeNull();
    expect(livre.querySelector("[data-cadeado]")).toBeNull();
  });

  it("SP3. sem nenhuma desligada, nada muda: nem nota, nem cadeado, nem descrição", () => {
    abrir(() => undefined);
    expect(document.querySelector("[data-motivo-comum]")).toBeNull();
    expect(document.querySelector("[data-cadeado]")).toBeNull();
    for (const opcao of screen.getAllByRole("option")) expect(opcao.hasAttribute("aria-describedby")).toBe(false);
  });

  it("SP4. a desligada continua sem efeito no clique, e a nota não entra na lista (as setas andam só nas opções)", () => {
    let escolhido = "";
    render(<StatusPicker options={STATUS} value="pagar" onChange={(id) => (escolhido = id)} optionBlockReason={(id) => (id === "pagar" ? undefined : FALTA)} />);
    fireEvent.click(screen.getByTitle("Mudar o Status"));
    fireEvent.click(screen.getByRole("option", { name: /^negado/ }));
    expect(escolhido).toBe("");
    const lista = screen.getByRole("listbox");
    expect(lista.contains(screen.getByText(FALTA))).toBe(false);
    expect(lista.querySelectorAll('[role="option"]')).toHaveLength(STATUS.length);
  });
});
