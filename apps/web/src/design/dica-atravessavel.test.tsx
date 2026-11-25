// @vitest-environment jsdom
/**
 * WP2 — a `Dica` AO LADO e `atravessavel`, a do trilho e da barra global.
 *
 * O defeito: embaixo do quadrado do trilho, o balão começava no topo do
 * quadrado seguinte, segurava o ponteiro (a ponte do WCAG 1.4.13) e o clique no
 * vizinho caía nele, só fechando a dica. Agora ele abre ao lado e, atravessável,
 * não recebe o ponteiro: o clique chega ao que está embaixo. Continua pairável
 * pela POSIÇÃO (`sobreADica`): rumo ao balão fica aberto; fora dele, fecha.
 *
 * Os mesmos dublês da camada do topo de `dica.test.tsx`; o retângulo do balão
 * segue o `style` que o gancho escreve (a folga lida dos tokens é 0 no jsdom).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { X } from "lucide-react";
import { BotaoDeIcone, Dica, sobreADica } from "./dica";

vi.mock("./movimento", async (original) => ({
  ...(await original<typeof import("./movimento")>()),
  lerDuracao: (token: string) => (token === "--dur-dica" ? 500 : 0),
}));

const mouse = { pointerType: "mouse" } as const;
const dica = () => document.querySelector<HTMLElement>('[data-flutuante="dica"]');
const esperar = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });

let deslocamento = 0;
function ligarRelogio() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  deslocamento += 1_000_000;
  vi.advanceTimersByTime(deslocamento);
}

class ObservadorQuieto {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

/** O gatilho em (400, 300), 32×32; o balão 80×24 onde o gancho o pôs (o `style`). */
function retangulo(this: Element): DOMRect {
  const el = this as HTMLElement;
  const r = el.hasAttribute("data-flutuante")
    ? { top: Number.parseFloat(el.style.top) || 0, left: Number.parseFloat(el.style.left) || 0, width: 80, height: 24 }
    : el.id === "vizinho"
      ? { top: 340, left: 400, width: 32, height: 32 }
      : { top: 300, left: 400, width: 32, height: 32 };
  return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
}

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: vi.fn() });
  Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: vi.fn() });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
  vi.stubGlobal("ResizeObserver", ObservadorQuieto);
  vi.stubGlobal("IntersectionObserver", ObservadorQuieto);
  ligarRelogio();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
  delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
});

function montar(aoClicarNoVizinho = vi.fn()) {
  render(
    <div>
      <Dica texto="Trabalho" textoEhONome lado="direita" atravessavel>
        <button type="button" aria-label="Trabalho">
          T
        </button>
      </Dica>
      <button type="button" id="vizinho" onClick={aoClicarNoVizinho}>
        CRM
      </button>
    </div>,
  );
  const gatilho = screen.getByRole("button", { name: "Trabalho" });
  fireEvent.pointerEnter(gatilho, mouse);
  esperar(500);
  return { gatilho, vizinho: screen.getByRole("button", { name: "CRM" }), aoClicarNoVizinho };
}

describe("Dica ao lado e atravessável", () => {
  it("A1. abre à DIREITA do gatilho, centrada nele, e não pega o ponteiro (data-atravessavel)", () => {
    montar();
    const d = dica();
    expect(d).not.toBeNull();
    expect(d?.getAttribute("data-lado")).toBe("direita");
    expect(d?.style.left).toBe("432px");
    expect(d?.style.top).toBe("304px");
    expect(d?.hasAttribute("data-atravessavel")).toBe(true);
  });

  it("A2. saindo do gatilho rumo ao balão, ele fica (pairável); um movimento fora dele, fecha", () => {
    const { gatilho } = montar();
    fireEvent.pointerLeave(gatilho, { ...mouse, clientX: 433, clientY: 310 });
    expect(dica()).not.toBeNull();
    fireEvent.pointerMove(document.body, { ...mouse, clientX: 470, clientY: 315 });
    expect(dica()).not.toBeNull();
    fireEvent.pointerMove(document.body, { ...mouse, clientX: 600, clientY: 315 });
    expect(dica()).toBeNull();
  });

  it("A3. saindo do gatilho para o vizinho de baixo, fecha na hora, e o clique no vizinho chega a ele", () => {
    const { gatilho, vizinho, aoClicarNoVizinho } = montar();
    fireEvent.pointerLeave(gatilho, { ...mouse, clientX: 416, clientY: 356 });
    expect(dica()).toBeNull();
    fireEvent.pointerDown(vizinho, mouse);
    fireEvent.click(vizinho);
    expect(aoClicarNoVizinho).toHaveBeenCalledTimes(1);
  });

  it("A4. aberta, um clique fora do gatilho (o que atravessou o balão) a fecha", () => {
    const { vizinho } = montar();
    expect(dica()).not.toBeNull();
    fireEvent.pointerDown(vizinho, mouse);
    expect(dica()).toBeNull();
  });

  it("A5. a Dica comum (sem atravessavel) segue sem o atributo: o balão pega o ponteiro, como antes", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} onClick={() => {}} />);
    fireEvent.pointerEnter(screen.getByRole("button", { name: "Fechar" }), mouse);
    esperar(500);
    expect(dica()?.hasAttribute("data-atravessavel")).toBe(false);
  });
});

describe("sobreADica — o balão e a ponte até o gatilho", () => {
  const caixa = (top: number, left: number, width: number, height: number, lado?: string): Element => {
    const el = document.createElement("span");
    if (lado) el.setAttribute("data-lado", lado);
    el.getBoundingClientRect = () => ({ top, left, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    return el;
  };

  it("cada lado estica o balão até a borda do gatilho que o encara (a ponte), e só ela", () => {
    const gatilho = caixa(100, 100, 32, 32);
    // À direita: o vão entre 132 e 136 conta; acima do balão, ao lado do gatilho, não.
    const direita = caixa(104, 136, 80, 24, "direita");
    expect(sobreADica(gatilho, direita, 134, 110)).toBe(true);
    expect(sobreADica(gatilho, direita, 200, 120)).toBe(true);
    expect(sobreADica(gatilho, direita, 134, 101)).toBe(false);
    expect(sobreADica(gatilho, direita, 116, 140)).toBe(false);
    // Embaixo: o vão entre 132 e 136.
    const baixo = caixa(136, 76, 80, 24, "baixo");
    expect(sobreADica(gatilho, baixo, 110, 134)).toBe(true);
    expect(sobreADica(gatilho, baixo, 60, 134)).toBe(false);
    // À esquerda e em cima, o espelho.
    expect(sobreADica(gatilho, caixa(104, 16, 80, 24, "esquerda"), 98, 110)).toBe(true);
    expect(sobreADica(gatilho, caixa(72, 76, 80, 24, "cima"), 110, 98)).toBe(true);
    expect(sobreADica(null, baixo, 110, 134)).toBe(false);
  });
});
