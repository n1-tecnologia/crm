// @vitest-environment jsdom
/**
 * Fechamento · Frente D5 — o popup de um registro inteiro (`SidePanel semRespiro`: a Tarefa, a conta, a Empresa, o Grupo,
 * a Comunidade, o Flow).
 *
 * U-188: abre com o foco no PRIMEIRO CONTROLE, de cima para baixo (o ⋯ "Ações" da ficha), e não na raiz do diálogo, que o
 * leitor de tela anunciava sem nada a fazer, nem no primeiro campo, que pode morar lá embaixo. O cabeçalho do popup
 * (Ampliar, Fechar), o gatilho de uma Dica, o "Fechar" de um cabeçalho próprio e o que não está à vista (um `hidden`, o
 * corpo de um `<details>` fechado) ficam fora da escolha; sem controle nenhum, a raiz. O formulário (`SidePanel` comum)
 * continua indo ao primeiro campo.
 *
 * U-068 (o resto): o que dá a geometria do popup (o invólucro `fixed`, a caixa e o miolo) não muda depois de aberto, nem
 * com os efeitos nem com o tempo: o popup nasce no tamanho e no lugar finais, e nada nele empurra o que está dentro.
 */

import { Copy } from "lucide-react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidePanel, ancestralQuePrendeOFixo } from "./components";
import { BotaoDeIcone } from "./dica";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("SidePanel semRespiro: o foco inicial vai ao primeiro controle (U-188)", () => {
  it("vai ao ⋯ do alto da ficha, e não à raiz, ao título nem ao campo lá embaixo", () => {
    render(
      <SidePanel open title="Tarefa" nomeAcessivel="Fechar o caixa do mês" onClose={() => undefined} semRespiro>
        <div>
          <span>Tarefa · OPS-12</span>
          <button type="button" aria-label="Ações">
            ⋯
          </button>
          <h1>
            <button type="button">Fechar o caixa do mês</button>
          </h1>
          <input aria-label="Valor" />
        </div>
      </SidePanel>,
    );
    const dialogo = screen.getByRole("dialog", { name: "Fechar o caixa do mês" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações" }));
    expect(document.activeElement).not.toBe(dialogo);
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Fechar o caixa do mês" }));
    expect(document.activeElement).not.toBe(screen.getByRole("textbox", { name: "Valor" }));
    // Nunca o cabeçalho do popup.
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Ampliar" }));
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Fechar" }));
  });

  it("pula o gatilho de uma Dica, o que está escondido e o corpo de um <details> fechado", () => {
    render(
      <SidePanel open title="Conta" onClose={() => undefined} semRespiro>
        <div>
          <BotaoDeIcone rotulo="Copiar o identificador" icone={Copy} onClick={() => undefined} />
          <span hidden>
            <button type="button">Escondido</button>
          </span>
          <details>
            <summary>Campos</summary>
            <button type="button">Dentro dos Campos</button>
          </details>
          <button type="button">Editar título e descrição</button>
        </div>
      </SidePanel>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Editar título e descrição" }));
  });

  it("o popup com cabeçalho próprio (`bare`) não abre no «Fechar» dele", () => {
    render(
      <SidePanel open title="Empresa" onClose={() => undefined} semRespiro bare>
        <header>
          <button type="button" aria-label="Fechar">
            ×
          </button>
        </header>
        <button type="button">Editar</button>
      </SidePanel>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Editar" }));
  });

  it("sem controle nenhum no conteúdo, a raiz do popup (o Tab continua chegando ao cabeçalho)", () => {
    render(
      <SidePanel open title="Conta" onClose={() => undefined} semRespiro>
        <p>Carregando…</p>
      </SidePanel>,
    );
    const dialogo = screen.getByRole("dialog", { name: "Conta" });
    expect(document.activeElement).toBe(dialogo);
    fireEvent.keyDown(dialogo, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ampliar" }));
  });

  it("o primeiro Esc fecha o popup (o foco no ⋯ não segura a tecla)", () => {
    const aoFechar = vi.fn();
    render(
      <SidePanel open title="Tarefa" onClose={aoFechar} semRespiro>
        <button type="button" aria-label="Ações" aria-haspopup="menu" aria-expanded="false">
          ⋯
        </button>
      </SidePanel>,
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });

  it("o formulário (o SidePanel comum) continua indo ao primeiro campo", () => {
    render(
      <SidePanel open title="Detalhes técnicos" onClose={() => undefined}>
        <button type="button">Copiar</button>
        <input aria-label="Filtro" />
      </SidePanel>,
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Filtro" }));
  });
});

describe("SidePanel: a geometria não muda depois de aberto (U-068)", () => {
  /** O que define onde e de que tamanho o popup se desenha: a classe e o estilo do invólucro, da caixa e do miolo. */
  function geometria(): string {
    const caixa = screen.getByRole("dialog");
    const involucro = caixa.parentElement as HTMLElement;
    const miolo = caixa.querySelector(":scope > div") as HTMLElement;
    return JSON.stringify(
      [involucro, caixa, miolo].map((no) => ({ classe: no.className, estilo: no.getAttribute("style"), estado: no.getAttribute("data-estado") })),
    );
  }

  it.each([
    ["o registro inteiro (semRespiro)", true],
    ["o formulário", false],
  ])("%s: a mesma classe e o mesmo estilo na montagem, depois dos efeitos e depois de um segundo", (_, semRespiro) => {
    render(
      <SidePanel open title="Tarefa" onClose={() => undefined} semRespiro={semRespiro}>
        <button type="button" aria-label="Ações">
          ⋯
        </button>
        <p>Conteúdo da ficha</p>
      </SidePanel>,
    );
    const naMontagem = geometria();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(geometria()).toBe(naMontagem);
    // Fixa e centrada desde o primeiro quadro: nada de altura "até o conteúdo" que cresce quando ele chega.
    const caixa = screen.getByRole("dialog");
    expect(caixa.parentElement?.className).toContain("fixed");
    expect(caixa.style.height).toBe("var(--popup-h)");
    expect(caixa.style.maxWidth).toBe("min(var(--popup-w), 96rem)");
  });
});

describe("SidePanel: a Lei 2 avisada em desenvolvimento (U-068)", () => {
  it("o popup preso a um ancestral com transform avisa no console, com o nó que prende", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      render(
        <div data-testid="preso" style={{ transform: "translateY(4px)" }}>
          <SidePanel open title="Tarefa" onClose={() => undefined} semRespiro>
            <p>Conteúdo</p>
          </SidePanel>
        </div>,
      );
      const preso = screen.getByTestId("preso");
      expect(ancestralQuePrendeOFixo(screen.getByRole("dialog"))).toBe(preso);
      expect(aviso).toHaveBeenCalledWith(expect.stringContaining("Lei 2"), preso);
    } finally {
      aviso.mockRestore();
    }
  });

  it("um filter também prende; sem ancestral que prenda, nenhum aviso", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const { unmount } = render(
        <div data-testid="desfocado" style={{ filter: "blur(2px)" }}>
          <SidePanel open title="Conta" onClose={() => undefined}>
            <p>Conteúdo</p>
          </SidePanel>
        </div>,
      );
      expect(ancestralQuePrendeOFixo(screen.getByRole("dialog"))).toBe(screen.getByTestId("desfocado"));
      unmount();
      aviso.mockClear();
      render(
        <div style={{ opacity: 0.5 }}>
          <SidePanel open title="Conta" onClose={() => undefined}>
            <p>Conteúdo</p>
          </SidePanel>
        </div>,
      );
      expect(ancestralQuePrendeOFixo(screen.getByRole("dialog"))).toBeNull();
      expect(aviso).not.toHaveBeenCalled();
    } finally {
      aviso.mockRestore();
    }
  });
});
