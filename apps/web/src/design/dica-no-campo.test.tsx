// @vitest-environment jsdom
/**
 * Fechamento · Frente C: a `Dica` de um CAMPO de texto (o compositor da Conversa mostra nela a tecla que leva o foco a
 * ele). O foco do teclado abre a Dica, como em todo gatilho; digitar a fecha, e o foco que continua no campo não a
 * reabre (o balão cobriria o que fica acima do campo durante a escrita). Sair do campo e voltar a reabre. Os dublês da
 * camada do topo e o relógio falso são os de `dica.test.tsx`.
 *
 * Revisão da Frente C: a Dica `soPeloTeclado` (a do compositor) só abre no foco que chega pelo teclado, o Tab ou uma
 * tecla de atalho; nunca no hover nem no foco que um programa põe ou devolve (a confirmação do envio que fecha).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useEffect, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ConfirmDialog } from "./components";
import { Dica } from "./dica";

vi.mock("./movimento", async (original) => ({
  ...(await original<typeof import("./movimento")>()),
  lerDuracao: (token: string) => (token === "--dur-dica" ? 500 : 0),
}));

class ObservadorQuieto {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const dica = () => document.querySelector<HTMLElement>('[data-flutuante="dica"]');
const esperar = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: vi.fn() });
  vi.stubGlobal("ResizeObserver", ObservadorQuieto);
  vi.stubGlobal("IntersectionObserver", ObservadorQuieto);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  // Bem depois de qualquer Dica de outro teste: nenhuma está "aquecida" (estado de módulo).
  vi.advanceTimersByTime(10_000_000);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
  delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
});

describe("a Dica de um campo de texto", () => {
  it("o foco do teclado a abre com a tecla; digitar a fecha, e o foco que fica não a reabre; sair e voltar reabre", () => {
    render(
      <Dica texto="Escrever para Ana" textoEhONome atalho="Alt Shift C">
        <textarea aria-label="Escrever para Ana" aria-keyshortcuts="Alt+Shift+C" />
      </Dica>,
    );
    const campo = screen.getByRole("textbox", { name: "Escrever para Ana" });
    fireEvent.focus(campo);
    esperar(500);
    expect(dica()?.querySelector("kbd")?.textContent).toBe("Alt Shift C");

    fireEvent.input(campo, { target: { value: "o" } });
    expect(dica()).toBeNull();
    // A espera de outra abertura não existe: o foco continua no campo, e a Dica fica fechada.
    esperar(2000);
    expect(dica()).toBeNull();

    fireEvent.blur(campo);
    fireEvent.focus(campo);
    esperar(500);
    expect(dica()).not.toBeNull();
  });

  it("digitar antes da espera acabar cancela a abertura", () => {
    render(
      <Dica texto="Nota interna" textoEhONome atalho="Alt Shift C">
        <textarea aria-label="Nota interna" />
      </Dica>,
    );
    const campo = screen.getByRole("textbox", { name: "Nota interna" });
    fireEvent.focus(campo);
    esperar(200);
    fireEvent.input(campo, { target: { value: "a" } });
    esperar(1000);
    expect(dica()).toBeNull();
  });
});

/* ── Revisão da Frente C: a Dica de campo só abre no foco que vem do teclado ───────────────────────────────────── */

/**
 * O compositor em miniatura: um botão antes do campo, a tecla de atalho (Alt+Shift+C) que leva o foco ao campo DENTRO
 * do `keydown`, como o fio da Conversa, e o Enter que pede a confirmação do envio, cujo diálogo devolve o foco ao campo.
 */
function Compositor({ soPeloTeclado = true }: { readonly soPeloTeclado?: boolean }) {
  const campo = useRef<HTMLTextAreaElement>(null);
  const [confirmando, setConfirmando] = useState(false);
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (!evento.altKey || !evento.shiftKey || evento.code !== "KeyC") return;
      evento.preventDefault();
      campo.current?.focus();
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, []);
  return (
    <>
      <button type="button">Antes do campo</button>
      <Dica texto="Escrever para Ana" textoEhONome soPeloTeclado={soPeloTeclado} atalho="Alt Shift C">
        <textarea
          ref={campo}
          aria-label="Escrever para Ana"
          onKeyDown={(evento) => {
            if (evento.key !== "Enter") return;
            evento.preventDefault();
            setConfirmando(true);
          }}
        />
      </Dica>
      <ConfirmDialog
        open={confirmando}
        title="Enviar a Mensagem?"
        description="Sai pelo Canal."
        confirmLabel="Enviar"
        focoInicial="confirmar"
        onConfirm={() => setConfirmando(false)}
        onCancel={() => setConfirmando(false)}
      />
    </>
  );
}

const campoDoCompositor = () => screen.getByRole("textbox", { name: "Escrever para Ana" });
const antesDoCampo = () => screen.getByRole("button", { name: "Antes do campo" });
/** O Tab do navegador: o `keydown` no foco de agora e, na ação padrão da tecla, o foco no seguinte (o jsdom não anda sozinho). */
const tabAte = (destino: HTMLElement) => {
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab" });
  act(() => destino.focus());
};

describe("a Dica de um campo de escrever (soPeloTeclado) só abre no foco que vem do teclado", () => {
  it("o Tab abre, com o nome e a tecla; o hover, o clique e o foco posto por programa, não", () => {
    render(<Compositor />);
    const campo = campoDoCompositor();

    fireEvent.pointerEnter(campo, { pointerType: "mouse" });
    esperar(2000);
    expect(dica()).toBeNull();
    fireEvent.pointerLeave(campo, { pointerType: "mouse" });

    // O foco que um programa põe (a escolha no "Responder por", o pedido da tela), sem gesto de teclado.
    act(() => campo.focus());
    esperar(2000);
    expect(dica()).toBeNull();
    // Um Enter (sem Alt, Ctrl nem Cmd) não é gesto que leva o foco.
    act(() => antesDoCampo().focus());
    fireEvent.keyDown(antesDoCampo(), { key: "Enter" });
    act(() => campo.focus());
    esperar(2000);
    expect(dica()).toBeNull();

    act(() => antesDoCampo().focus());
    tabAte(campo);
    esperar(500);
    expect(dica()?.querySelector("kbd")?.textContent).toBe("Alt Shift C");
    expect(dica()?.textContent).toContain("Escrever para Ana");

    // O clique no campo dispensa, como em toda Dica.
    fireEvent.pointerDown(campo, { pointerType: "mouse" });
    expect(dica()).toBeNull();
  });

  it("a tecla de atalho que leva o foco ao campo abre a Dica; o gesto vale só até a tarefa seguinte", () => {
    render(<Compositor />);
    const campo = campoDoCompositor();
    act(() => antesDoCampo().focus());
    fireEvent.keyDown(antesDoCampo(), { key: "C", code: "KeyC", altKey: true, shiftKey: true });
    expect(document.activeElement).toBe(campo);
    esperar(500);
    expect(dica()?.querySelector("kbd")?.textContent).toBe("Alt Shift C");

    // O Tab de antes, esquecido: o foco que chega depois, por programa, não abre.
    act(() => antesDoCampo().focus());
    expect(dica()).toBeNull();
    fireEvent.keyDown(antesDoCampo(), { key: "Tab" });
    esperar(1);
    act(() => campo.focus());
    esperar(2000);
    expect(dica()).toBeNull();
  });

  it("o foco que a confirmação do envio devolve ao campo não reabre a Dica (a Mensagem recém-enviada fica à vista)", () => {
    render(<Compositor />);
    const campo = campoDoCompositor();
    // A pessoa clica no campo, escreve e envia com Enter; Enviar confirma.
    fireEvent.pointerDown(campo, { pointerType: "mouse" });
    act(() => campo.focus());
    fireEvent.input(campo, { target: { value: "olá" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    const enviar = screen.getByRole("button", { name: "Enviar" });
    expect(document.activeElement).toBe(enviar);
    fireEvent.click(enviar);
    esperar(2000);
    expect(document.activeElement).toBe(campo);
    expect(dica()).toBeNull();
  });

  it("sem a prop, o mesmo foco devolvido abre a Dica: é a regra de todo gatilho, que o campo de escrever não quer", () => {
    render(<Compositor soPeloTeclado={false} />);
    const campo = campoDoCompositor();
    fireEvent.pointerDown(campo, { pointerType: "mouse" });
    act(() => campo.focus());
    fireEvent.keyDown(campo, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    esperar(2000);
    expect(document.activeElement).toBe(campo);
    expect(dica()).not.toBeNull();
  });

  it("sem camada do topo, a Dica de campo não põe o title (ele só apareceria no hover)", () => {
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    render(
      <>
        <Dica texto="Escrever para Ana" textoEhONome soPeloTeclado atalho="Alt Shift C">
          <textarea aria-label="Escrever para Ana" />
        </Dica>
        <Dica texto="Outro campo" textoEhONome>
          <textarea aria-label="Outro campo" />
        </Dica>
      </>,
    );
    expect(campoDoCompositor().hasAttribute("title")).toBe(false);
    // A Dica comum segue com o title de reserva onde o ponteiro paira (o jsdom não tem `matchMedia`: supõe que paira).
    expect(screen.getByRole("textbox", { name: "Outro campo" }).getAttribute("title")).toBe("Outro campo");
  });
});

/* ── Revisão da Frente C: a tecla da Dica não quebra ao lado de um texto longo ───────────────────────────────────── */

describe("a tecla da Dica (.dica-tecla) fica numa linha, inteira", () => {
  const ler = (arquivo: string) => readFileSync(join(import.meta.dirname, "..", "estilos", arquivo), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /** As declarações das regras com este seletor exato, onde quer que estejam (dentro de `@layer` também). */
  const declaracoesDe = (css: string, seletor: string): Map<string, string> => {
    const saida = new Map<string, string>();
    for (const m of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      if ((m[1] ?? "").trim() !== seletor) continue;
      for (const parte of (m[2] ?? "").split(";")) {
        const i = parte.indexOf(":");
        if (i > 0) saida.set(parte.slice(0, i).trim(), parte.slice(i + 1).trim());
      }
    }
    return saida;
  };

  it("não encolhe nem quebra (o texto ao lado é que quebra), num bloco da Frente C no fim de componentes.css, na camada da regra de base", () => {
    const componentes = readFileSync(join(import.meta.dirname, "..", "estilos", "componentes.css"), "utf8");
    const titulo = componentes.indexOf("── Fechamento · Frente C");
    expect(titulo).toBeGreaterThan(0);
    // Do comentário que abre o bloco até o fim do arquivo (o bloco é acrescentado no fim).
    const bloco = componentes.slice(componentes.lastIndexOf("/*", titulo)).replace(/\/\*[\s\S]*?\*\//g, "");
    const doBloco = declaracoesDe(bloco, ".dica-tecla");
    expect(doBloco.get("flex-shrink")).toBe("0");
    expect(doBloco.get("white-space")).toBe("nowrap");
    expect(bloco.trim().startsWith("@layer components")).toBe(true);
    // A regra de base (controles.css) não declara nenhuma das duas: o acréscimo não disputa a cascata com ela.
    const base = declaracoesDe(ler("controles.css"), ".dica-tecla");
    expect(base.size).toBeGreaterThan(0);
    expect(base.has("flex-shrink")).toBe(false);
    expect(base.has("white-space")).toBe(false);
  });
});
