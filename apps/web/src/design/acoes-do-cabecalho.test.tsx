// @vitest-environment jsdom
/**
 * WP1, peça 4, `AcoesDoCabecalho`: atalhos de ícone → secundárias → UMA
 * primária → ⋯ "Ações", com as destrutivas no fim, depois de um separador. O
 * vídeo do Financeiro acha o ⋯ da Lista como o botão "Ações" que vem, no
 * documento, logo depois do link "Configurações": isso continua valendo.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { FileText, Plus, Settings, Share2 } from "lucide-react";
import { AcoesDoCabecalho } from "./acoes-do-cabecalho";

afterEach(() => cleanup());

const depois = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

function Cabecalho(props: Partial<Parameters<typeof AcoesDoCabecalho>[0]>) {
  return (
    <div className="acoes-de-tela flex items-center gap-1">
      <AcoesDoCabecalho
        atalhos={[{ rotulo: "Configurações", icone: Settings, href: "/estrutura/listas/lst_1/configuracoes" }]}
        secundarias={[{ rotulo: "Nova série de parcelas", icone: FileText, onClick: () => {} }]}
        primaria={{ rotulo: "Nova conta a receber", icone: Plus, onClick: () => {} }}
        menu={[
          { label: "Acessos", onSelect: () => {} },
          { label: "Copiar link do formulário", onSelect: () => {} },
        ]}
        destrutivas={[
          { label: "Arquivar", onSelect: () => {} },
          { label: "Enviar à lixeira", onSelect: () => {} },
        ]}
        {...props}
      />
    </div>
  );
}

describe("AcoesDoCabecalho", () => {
  it("AC1. a ordem no documento: atalhos, secundárias, primária e o ⋯", () => {
    render(<Cabecalho />);
    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    const secundaria = screen.getByRole("button", { name: "Nova série de parcelas" });
    const primaria = screen.getByRole("button", { name: "Nova conta a receber" });
    const acoes = screen.getByRole("button", { name: "Ações" });
    expect(depois(configuracoes, secundaria)).toBe(true);
    expect(depois(secundaria, primaria)).toBe(true);
    expect(depois(primaria, acoes)).toBe(true);
  });

  it("AC2. só a primária é sólida; as secundárias são fantasma; os atalhos são botões de ícone sem texto à vista", () => {
    render(<Cabecalho atalhos={[{ rotulo: "Compartilhar", icone: Share2, onClick: () => {} }]} />);
    const solidos = document.querySelectorAll(".btn-solido");
    expect(solidos).toHaveLength(1);
    expect(solidos[0]?.textContent).toBe("Nova conta a receber");
    expect(screen.getByRole("button", { name: "Nova série de parcelas" }).classList.contains("btn-fantasma")).toBe(true);
    const atalho = screen.getByRole("button", { name: "Compartilhar" });
    expect(atalho.classList.contains("btn-icone")).toBe(true);
    expect(atalho.classList.contains("btn-icone-nu")).toBe(true);
    expect(atalho.getAttribute("aria-label")).toBe("Compartilhar");
    expect(atalho.textContent).toBe("");
  });

  it("AC3. o atalho com href é o link 'Configurações', e o botão 'Ações' vem depois dele (o xpath do vídeo)", () => {
    render(<Cabecalho />);
    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.getAttribute("href")).toBe("/estrutura/listas/lst_1/configuracoes");
    const acoes = [...document.querySelectorAll("button[aria-label='Ações']")];
    const seguinte = acoes.find((botao) => depois(configuracoes, botao));
    expect(seguinte).toBe(screen.getByRole("button", { name: "Ações" }));
  });

  it("AC4. o ⋯: os itens do menu primeiro, um separador e as destrutivas em vermelho", () => {
    render(<Cabecalho />);
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    const menu = screen.getByRole("menu", { name: "Ações" });
    expect(within(menu).getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Acessos",
      "Copiar link do formulário",
      "Arquivar",
      "Enviar à lixeira",
    ]);
    const separadores = within(menu).getAllByRole("separator");
    expect(separadores).toHaveLength(1);
    const arquivar = within(menu).getByRole("menuitem", { name: "Arquivar" });
    expect(depois(separadores[0] as Node, arquivar)).toBe(true);
    expect(depois(within(menu).getByRole("menuitem", { name: "Copiar link do formulário" }), separadores[0] as Node)).toBe(true);
    expect(arquivar.getAttribute("data-destrutivo")).toBe("true");
    expect(within(menu).getByRole("menuitem", { name: "Enviar à lixeira" }).getAttribute("data-destrutivo")).toBe("true");
    expect(within(menu).getByRole("menuitem", { name: "Acessos" }).hasAttribute("data-destrutivo")).toBe(false);
  });

  it("AC5. sem menu nem destrutivas: não há ⋯", () => {
    render(<Cabecalho menu={[]} destrutivas={[]} />);
    expect(screen.queryByRole("button", { name: "Ações" })).toBeNull();
  });

  it("AC6. só destrutivas: sem separador", () => {
    render(<Cabecalho menu={[]} />);
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).queryByRole("separator")).toBeNull();
    expect(within(menu).getAllByRole("menuitem").every((item) => item.getAttribute("data-destrutivo") === "true")).toBe(true);
  });

  it("AC7. primária desligada diz por quê; carregando, aria-busy", () => {
    const aoClicar = vi.fn();
    const { unmount } = render(<Cabecalho primaria={{ rotulo: "Publicar", onClick: aoClicar, desligadoPor: "Adicione ao menos uma Ação." }} />);
    const publicar = screen.getByRole("button", { name: "Publicar" });
    expect(publicar.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(publicar.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Adicione ao menos uma Ação.");
    fireEvent.click(publicar);
    expect(aoClicar).not.toHaveBeenCalled();
    unmount();

    render(<Cabecalho primaria={{ rotulo: "Publicar", onClick: aoClicar, carregando: "Publicando…" }} />);
    const carregando = screen.getByRole("button", { name: "Publicar" });
    expect(carregando.getAttribute("aria-busy")).toBe("true");
    expect(document.getElementById(carregando.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Publicando…");
  });

  it("AC8. secundária com href externo: <a target=\"_blank\" rel=\"noreferrer\">", () => {
    render(<Cabecalho secundarias={[{ rotulo: "Abrir formulário", href: "/f/segredo", externo: true }]} />);
    const abrir = screen.getByRole("link", { name: "Abrir formulário" });
    expect(abrir.getAttribute("target")).toBe("_blank");
    expect(abrir.getAttribute("rel")).toBe("noreferrer");
    expect(abrir.classList.contains("btn-fantasma")).toBe(true);
    expect(abrir.classList.contains("btn-sm")).toBe(true);
  });

  it("AC9. o atalho com teclas declara aria-keyshortcuts, no botão e no link; sem teclas, nada", () => {
    render(
      <Cabecalho
        atalhos={[
          { rotulo: "Buscar na Lista", icone: FileText, atalho: "/", teclas: "/", onClick: () => {} },
          { rotulo: "Configurações", icone: Settings, href: "/estrutura/listas/lst_1/configuracoes", atalho: "Ctrl ,", teclas: "Control+," },
          { rotulo: "Compartilhar", icone: Share2, onClick: () => {} },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Buscar na Lista" }).getAttribute("aria-keyshortcuts")).toBe("/");
    expect(screen.getByRole("link", { name: "Configurações" }).getAttribute("aria-keyshortcuts")).toBe("Control+,");
    expect(screen.getByRole("button", { name: "Compartilhar" }).hasAttribute("aria-keyshortcuts")).toBe(false);
  });

  it("o nome do ⋯ e o ⋯ desligado com o motivo", () => {
    render(<Cabecalho rotuloDoMenu="Ações da Lista" menuDesligadoPor="Somente leitura." />);
    const acoes = screen.getByRole("button", { name: "Ações da Lista" });
    expect(acoes.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(acoes);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("AC10. Terceira passada · P3-3 (U-107): menuClassName chega à lista do ⋯ (a largura de quem chama); sem ela, a de sempre", () => {
    const { unmount } = render(<Cabecalho menuClassName="min-w-60" />);
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    expect(screen.getByRole("menu", { name: "Ações" }).className).toContain("min-w-60");
    unmount();

    render(<Cabecalho />);
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    const menu = screen.getByRole("menu", { name: "Ações" });
    expect(menu.className).toContain("min-w-48");
    expect(menu.className).not.toContain("min-w-60");
  });

  it("AC11. Terceira passada · P3-3 (U-107): com a mesma chave, a secundária que troca de rótulo é o mesmo botão, e o foco fica nele", () => {
    const acao = (rotulo: string) => ({ chave: "situacao", rotulo, onClick: () => {} });
    const { rerender } = render(<Cabecalho secundarias={[acao("Resolver")]} />);
    const resolver = screen.getByRole("button", { name: "Resolver" });
    resolver.focus();
    rerender(<Cabecalho secundarias={[acao("Reabrir")]} />);
    const reabrir = screen.getByRole("button", { name: "Reabrir" });
    expect(reabrir).toBe(resolver);
    expect(document.activeElement).toBe(reabrir);
    // Sem a chave, a de sempre: o rótulo é a chave, e o botão é outro.
    rerender(<Cabecalho secundarias={[{ rotulo: "Resolver", onClick: () => {} }]} />);
    expect(screen.getByRole("button", { name: "Resolver" })).not.toBe(reabrir);
  });
});
