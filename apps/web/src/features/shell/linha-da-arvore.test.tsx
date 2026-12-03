// @vitest-environment jsdom
/**
 * Relato do time de 23/11, Bug 3 — o nome da linha da árvore é cortado com
 * reticências na barra lateral, e não havia como lê-lo inteiro sem abrir o item.
 * O link da linha ganha `title` com o nome completo (a dica nativa é o padrão do
 * projeto); o «+» e o «⋯» continuam no fluxo da linha, sem cobrir o nome.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TreeRow } from "@/features/shell/linha-da-arvore";

const NOME = "14. Encerramento e transição de projeto";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TreeRow — o nome completo ao passar o mouse", () => {
  it("a Lista: o link tem title igual ao rótulo, e o nome segue cortado num span truncate dentro do link min-w-0", () => {
    render(
      <TreeRow
        depth={3}
        label={NOME}
        icon={null}
        href="/estrutura/listas/lst_1"
        hasChildren={false}
        creatable={[{ label: "Tarefa", onSelect: () => undefined }]}
        menu={[{ label: "Renomear", onSelect: () => undefined }]}
      />,
    );
    const link = screen.getByRole("link", { name: NOME });
    expect(link.getAttribute("title")).toBe(NOME);
    expect(link.className).toContain("min-w-0");
    const nome = within(link).getByText(NOME);
    expect(nome.tagName).toBe("SPAN");
    // O corte do nome é do `TextoTruncado` da casca (a classe `texto-truncado`), que a dica mostra inteiro ao passar o mouse.
    expect(nome.className).toMatch(/texto-truncado|truncate/);
  });

  it("«+» e «⋯» continuam no fluxo da linha: o span que os embrulha é shrink-0 e não é absolute", () => {
    render(
      <TreeRow
        depth={3}
        label={NOME}
        icon={null}
        href="/estrutura/listas/lst_1"
        hasChildren={false}
        creatable={[{ label: "Tarefa", onSelect: () => undefined }]}
        menu={[{ label: "Renomear", onSelect: () => undefined }]}
      />,
    );
    // Com um tipo só para criar (aqui, "Tarefa"), o «+» é o botão direto "Criar Tarefa em …", não um menu de uma linha.
    for (const nome of [`Criar Tarefa em ${NOME}`, `Ações de ${NOME}`]) {
      const gatilho = screen.getByRole("button", { name: nome });
      const embrulho = gatilho.closest("span.shrink-0");
      expect(embrulho, nome).not.toBeNull();
      expect(embrulho?.className).not.toContain("absolute");
    }
  });

  it("o Espaço: o link tem title com o nome e a seta mantém o aria-label", () => {
    render(
      <TreeRow depth={0} label="Comercial" icon={null} href="/estrutura/espacos/spc_1" hasChildren open={false} onToggle={() => undefined} />,
    );
    expect(screen.getByRole("link", { name: "Comercial" }).getAttribute("title")).toBe("Comercial");
    expect(screen.getByRole("button", { name: "Expandir Comercial" })).toBeTruthy();
  });

  it("o nome inerte (sem href): title com o nome e a frase de navegação", () => {
    const { container } = render(<TreeRow depth={0} label="Comercial" icon={null} hasChildren={false} />);
    const inerte = container.querySelector<HTMLElement>("[aria-disabled='true']");
    expect(inerte?.getAttribute("title")).toBe("Comercial · nome exibido apenas para navegação.");
  });

  it("a linha salvando fica intacta: title exatamente «Salvando…»", () => {
    const { container } = render(<TreeRow depth={0} label="Comercial" icon={null} href="/x" hasChildren={false} salvando />);
    const salvando = container.querySelector<HTMLElement>("[aria-busy='true']");
    expect(salvando?.getAttribute("title")).toBe("Salvando…");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
