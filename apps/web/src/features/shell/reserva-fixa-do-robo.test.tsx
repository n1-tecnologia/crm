// @vitest-environment jsdom
/**
 * Fechamento · Frente C: a reserva fixa do robô mora na casca (sai pelo barril `features/shell/ui`) e a faixa
 * estreita acabou: com a reserva fixa LIGADA no rolador, o robô não soma a dele.
 *
 * A faixa: o conteúdo cabe sem reserva nenhuma (a fixa liga), mas não cabe com ela (passa a rolar). O robô via um
 * rolador que "rola sem a reserva dele" e punha a dele também: as duas, uma embaixo da outra. O jsdom não faz layout:
 * o teste dá ao rolador um modelo de altura (o conteúdo, mais cada reserva ligada) e dubla o que o navegador mediria.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { RoboFlutuante } from "./robo-flutuante";
import { MARCADOR_DA_RESERVA_FIXA, MARCADOR_DO_ROBO, temReservaFixaLigada } from "./reserva-fixa-do-robo";
import { ReservaFixaDoRobo } from "./ui";

vi.mock("next/navigation", () => ({
  usePathname: () => "/ia/automacoes/aut_revisao",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/** A altura visível do rolador e a de uma reserva (a fixa e a do robô medem o mesmo token). */
const VISIVEL = 700;
const RESERVA = 56;

/**
 * Os observadores de tamanho (o da reserva fixa e o do robô), com o que cada um observa: o teste acorda SÓ o da
 * reserva fixa (o único que observa o próprio rolador), para provar que o robô mede de novo pelo marcador dela, e não
 * por um aviso de tamanho dele.
 */
const observadores: Array<{ readonly aviso: () => void; readonly alvos: Set<Element> }> = [];
let conteudo = 0;

function rolador(): HTMLElement {
  return screen.getByTestId("rolador");
}

function reservaFixa(): HTMLElement {
  return document.querySelector<HTMLElement>(`[${MARCADOR_DA_RESERVA_FIXA}]`) as HTMLElement;
}

/** O que o navegador mediria: o conteúdo mais cada reserva ligada (a fixa pelo marcador dela, a do robô pelo dele). */
function alturaDoRolador(): number {
  const fixa = reservaFixa()?.getAttribute(MARCADOR_DA_RESERVA_FIXA) === "ligada" ? RESERVA : 0;
  const doRobo = rolador().hasAttribute(MARCADOR_DO_ROBO) ? RESERVA : 0;
  return conteudo + fixa + doRobo;
}

function montar(alturaDoConteudo: number) {
  conteudo = alturaDoConteudo;
  render(
    <>
      <main>
        <div data-testid="rolador">
          <p id="ultimo-texto">16/09/2026, o último texto da tela</p>
          <ReservaFixaDoRobo />
        </div>
      </main>
      <RoboFlutuante />
    </>,
  );
  const el = rolador();
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: alturaDoRolador });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => VISIVEL });
  Object.defineProperty(reservaFixa(), "offsetHeight", {
    configurable: true,
    get: () => (reservaFixa().getAttribute(MARCADOR_DA_RESERVA_FIXA) === "ligada" ? RESERVA : 0),
  });
  const robo = screen.getByRole("link", { name: "Voltar ao Início" });
  // Sob o centro do robô: o rosto dele, ele e, logo abaixo, o último texto da tela (dentro do rolador).
  pilha = () => [robo.querySelector("img") as Element, robo, document.getElementById("ultimo-texto") as Element];
  return { robo };
}

/** O conteúdo mudou de tamanho: o observador da reserva fixa (o que observa o rolador) avisa, e só ele. */
function avisarAReservaFixa(): void {
  act(() => {
    for (const { aviso, alvos } of [...observadores]) if (alvos.has(rolador())) aviso();
  });
}

let pilha: () => Element[] = () => [];
/** A medida do robô roda num quadro de animação: com a máquina carregada (a suíte inteira), ela pode tardar. */
const PRAZO = { timeout: 5000 } as const;

beforeEach(() => {
  observadores.length = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly alvos = new Set<Element>();
      constructor(aviso: () => void) {
        observadores.push({ aviso: () => aviso(), alvos: this.alvos });
      }
      observe(alvo: Element) {
        this.alvos.add(alvo);
      }
      unobserve(alvo: Element) {
        this.alvos.delete(alvo);
      }
      disconnect() {
        this.alvos.clear();
      }
    },
  );
  // O jsdom não lê o CSS: o rolador diz que rola (o `overflow-y: auto` do `.corpo-de-tela`), e o `::after` dele mede a
  // reserva do robô quando o marcador está posto.
  const original = window.getComputedStyle.bind(window);
  vi.stubGlobal("getComputedStyle", (el: Element, pseudo?: string | null) => {
    if (el instanceof HTMLElement && el.dataset.testid === "rolador") {
      if (pseudo === "::after") return { height: el.hasAttribute(MARCADOR_DO_ROBO) ? `${RESERVA}px` : "0px" } as CSSStyleDeclaration;
      return { overflowY: "auto" } as CSSStyleDeclaration;
    }
    return original(el, pseudo);
  });
  Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => pilha() });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "elementsFromPoint");
  pilha = () => [];
});

describe("temReservaFixaLigada", () => {
  it("só a reserva fixa LIGADA conta: a desligada e a ausente não", () => {
    const caixa = document.createElement("div");
    expect(temReservaFixaLigada(caixa)).toBe(false);
    caixa.innerHTML = `<p>texto</p><div ${MARCADOR_DA_RESERVA_FIXA}="desligada"></div>`;
    expect(temReservaFixaLigada(caixa)).toBe(false);
    caixa.innerHTML = `<section><div ${MARCADOR_DA_RESERVA_FIXA}="ligada"></div></section>`;
    expect(temReservaFixaLigada(caixa)).toBe(true);
  });
});

// O prazo do caso cobre o `PRAZO` das esperas (a medida do robô num quadro de animação, com a máquina carregada).
describe("Fechamento · Frente C: a reserva fixa e a do robô nunca se somam", { timeout: 15_000 }, () => {
  it("na faixa estreita (cabe sem reserva, rola com a fixa), só a fixa vale: o robô tira a dele e não a põe de volta", async () => {
    const { robo } = montar(2000);
    // Primeiro o conteúdo que rola sozinho: a fixa desliga e a reserva do robô entra (a medida dele roda num quadro).
    avisarAReservaFixa();
    await waitFor(() => expect(rolador().hasAttribute(MARCADOR_DO_ROBO)).toBe(true), PRAZO);
    // O conteúdo encolhe até a faixa: cabe sem reserva (680 de 700), mas não com uma (680 + 56 passa de 700).
    conteudo = VISIVEL - 20;
    avisarAReservaFixa();
    expect(reservaFixa().getAttribute(MARCADOR_DA_RESERVA_FIXA)).toBe("ligada");
    expect(reservaFixa().style.height).toBe("var(--robo-flutuante-reserva)");
    // Só a fixa vale: a do robô sai (antes, a conta dele via um rolador que rola sem a reserva dele e a mantinha).
    await waitFor(() => expect(rolador().hasAttribute(MARCADOR_DO_ROBO)).toBe(false), PRAZO);
    expect(rolador().scrollHeight).toBeGreaterThan(VISIVEL + 1);
    // Uma rolagem (outra medida do robô) não a põe de volta.
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await new Promise((pronto) => setTimeout(pronto, 50));
    expect(rolador().hasAttribute(MARCADOR_DO_ROBO)).toBe(false);
    expect(robo.hasAttribute("data-sai-da-frente")).toBe(false);
    // Uma reserva só no fim: a da peça.
    expect(rolador().scrollHeight).toBe(VISIVEL - 20 + RESERVA);
  });

  it("quando o conteúdo rola sozinho, a fixa desliga e a do robô volta; quando volta a caber, a do robô sai sem precisar de rolagem", async () => {
    montar(2000);
    // A fixa mede, vê que o conteúdo já rola e desliga; o valor do marcador muda e o robô mede de novo (sem rolagem).
    avisarAReservaFixa();
    expect(reservaFixa().getAttribute(MARCADOR_DA_RESERVA_FIXA)).toBe("desligada");
    expect(reservaFixa().style.height).toBe("0px");
    await waitFor(() => expect(rolador().hasAttribute(MARCADOR_DO_ROBO)).toBe(true), PRAZO);
    expect(rolador().scrollHeight).toBe(2000 + RESERVA);

    // O conteúdo encolheu e cabe: a fixa liga de novo, e o robô tira a dele no mesmo gesto.
    conteudo = 600;
    avisarAReservaFixa();
    expect(reservaFixa().getAttribute(MARCADOR_DA_RESERVA_FIXA)).toBe("ligada");
    await waitFor(() => expect(rolador().hasAttribute(MARCADOR_DO_ROBO)).toBe(false), PRAZO);
    expect(rolador().scrollHeight).toBe(600 + RESERVA);
  });
});
