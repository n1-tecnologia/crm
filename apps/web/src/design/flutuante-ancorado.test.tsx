// @vitest-environment jsdom
/**
 * WP1, peça 1: os quatro flutuantes (ActionMenu, Select, MultiSelect,
 * StatusPicker) nos dois caminhos.
 *
 * Reserva: o jsdom não tem `showPopover` (como a suíte toda), então o desenho é
 * o de antes (`absolute`), sem atributo `popover`, e o foco inicial vem do
 * gancho no lugar do `autoFocus`.
 *
 * Camada do topo: com dublês de `showPopover`/`hidePopover`, do
 * `getBoundingClientRect`, do ResizeObserver e do IntersectionObserver, e o
 * relógio falso no `requestAnimationFrame`. O jsdom esconde todo `[popover]`,
 * então as consultas levam `{ hidden: true }`. Sem tokens no jsdom, a folga, a
 * margem e a altura mínima valem 0; a janela é a do jsdom (1024×768).
 */

import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ActionMenu, ConfirmDialog, MultiSelect, Select, StatusPicker, type Option } from "./components";

const OPCOES: readonly Option[] = [
  { value: "a", label: "Alfa" },
  { value: "b", label: "Beta" },
  { value: "c", label: "Gama" },
];

const STATUS = [
  { id: "s1", name: "A fazer", category: "naoIniciado" as const, color: "var(--texto-3)" },
  { id: "s2", name: "Fazendo", category: "emAndamento" as const, color: "var(--info)" },
];

function MenuNaLinha({ aoArquivar = () => {} }: { readonly aoArquivar?: () => void }) {
  return (
    <table>
      <tbody>
        <tr data-testid="linha">
          <td data-testid="celula">
            <ActionMenu label="Ações da linha" items={[{ label: "Arquivar", onSelect: aoArquivar }, { label: "Duplicar", onSelect: () => {} }]} />
          </td>
          <td data-testid="vizinha">outra coluna</td>
        </tr>
      </tbody>
    </table>
  );
}

function SelectNoDialogo({ aoCancelar }: { readonly aoCancelar: () => void }) {
  const [valor, setValor] = useState("");
  return (
    <ConfirmDialog open title="Mover a Tarefa" description="Escolha o destino." onConfirm={() => {}} onCancel={aoCancelar}>
      <Select value={valor} onChange={setValor} options={OPCOES} searchable />
    </ConfirmDialog>
  );
}

afterEach(() => cleanup());

/* ─────────────────────────────────────────────────────────────── reserva */

describe("reserva (sem showPopover): o desenho de antes", () => {
  it("R1. ActionMenu numa <tr>: absolute, data-flutuante, sem popover; Esc fecha e devolve o foco", () => {
    render(<MenuNaLinha />);
    const linha = screen.getByTestId("linha");
    const gatilho = within(linha).getByRole("button", { name: "Ações da linha" });
    fireEvent.keyDown(gatilho, { key: "ArrowDown" });

    const menu = within(linha).getByRole("menu");
    expect(menu.classList.contains("absolute")).toBe(true);
    expect(menu.getAttribute("data-flutuante")).toBe("menu");
    expect(menu.hasAttribute("popover")).toBe(false);
    expect(menu.classList.contains("flutuante-ancorado")).toBe(false);
    expect(document.activeElement).toBe(within(menu).getByRole("menuitem", { name: "Arquivar" }));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(within(linha).queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
  });

  it("R1b. as classes da reserva são exatamente as de antes", () => {
    render(<MenuNaLinha />);
    fireEvent.click(screen.getByRole("button", { name: "Ações da linha" }));
    const classes = new Set(screen.getByRole("menu").className.split(/\s+/));
    expect(classes).toEqual(new Set(["flutuante", "surgir-rapido", "absolute", "z-30", "min-w-48", "p-1", "right-0", "mt-1"]));
  });

  it("R2. Select com busca num ConfirmDialog: o foco vai à busca; Esc fecha só o Select", () => {
    const aoCancelar = vi.fn();
    render(<SelectNoDialogo aoCancelar={aoCancelar} />);
    const dialogo = screen.getByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("combobox"));

    expect(document.activeElement).toBe(within(dialogo).getByRole("textbox", { name: "Buscar opção" }));
    expect(within(dialogo).getByRole("listbox")).toBeTruthy();
    const painel = within(dialogo).getByRole("listbox").parentElement;
    expect(new Set(painel?.className.split(/\s+/))).toEqual(
      new Set(["flutuante", "surgir-rapido", "absolute", "z-20", "mt-1", "w-full", "overflow-hidden"]),
    );

    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(within(dialogo).queryByRole("listbox")).toBeNull();
    expect(aoCancelar).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });

  it("R3. StatusPicker: o gatilho com title 'Mudar o Status' é filho direto da raiz inline-block, e a lista fica nela", () => {
    render(<StatusPicker options={STATUS} value="s1" onChange={() => {}} />);
    const gatilho = screen.getByTitle("Mudar o Status");
    expect(gatilho.getAttribute("role")).toBe("combobox");
    const raiz = gatilho.parentElement;
    expect(raiz?.classList.contains("relative")).toBe(true);
    expect(raiz?.classList.contains("inline-block")).toBe(true);

    fireEvent.click(gatilho);
    const lista = screen.getByRole("listbox");
    expect(raiz?.contains(lista)).toBe(true);
    expect(new Set(lista.parentElement?.className.split(/\s+/))).toEqual(
      new Set(["flutuante", "surgir-rapido", "absolute", "left-0", "z-20", "mt-1", "overflow-hidden"]),
    );
  });

  it("R4. MultiSelect: o foco vai à busca, a lista fica dentro da raiz e as classes da reserva são exatamente as de antes", () => {
    const { unmount } = render(<MultiSelect values={[]} options={OPCOES} onChange={() => {}} />);
    const chevron = screen.getByRole("combobox", { name: "Abrir opções" });
    fireEvent.click(chevron);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Buscar opção" }));
    const raiz = chevron.parentElement?.parentElement;
    expect(raiz?.contains(screen.getByRole("listbox"))).toBe(true);
    const painel = screen.getByRole("listbox").parentElement;
    expect(painel?.hasAttribute("popover")).toBe(false);
    expect(new Set(painel?.className.split(/\s+/))).toEqual(new Set(["flutuante", "surgir-rapido", "overflow-hidden", "absolute", "z-20", "w-full", "mt-1"]));
    unmount();

    // Aberto para cima (o compositor preso à base): o pé da lista no campo.
    render(<MultiSelect values={[]} options={OPCOES} onChange={() => {}} abrirParaCima />);
    fireEvent.click(screen.getByRole("combobox", { name: "Abrir opções" }));
    expect(new Set(screen.getByRole("listbox").parentElement?.className.split(/\s+/))).toEqual(
      new Set(["flutuante", "surgir-rapido", "overflow-hidden", "absolute", "z-20", "w-full", "bottom-full", "mb-1"]),
    );
  });

  describe("R5. só as setas rolam a lista; o ponteiro, nunca", () => {
    // 34 px por opção (o --controle-h-sm de 1440) e 256 à vista (o max-h-64).
    const originais = new Map<string, PropertyDescriptor | undefined>();
    const dublar = (nome: string, get: (this: HTMLElement) => number) => {
      originais.set(nome, Object.getOwnPropertyDescriptor(HTMLElement.prototype, nome));
      Object.defineProperty(HTMLElement.prototype, nome, { configurable: true, get });
    };
    const indiceDaOpcao = (no: HTMLElement): number | null => {
      const m = /-(\d+)$/.exec(no.id);
      return no.getAttribute("role") === "option" && m ? Number(m[1]) : null;
    };

    beforeEach(() => {
      dublar("offsetTop", function () {
        return (indiceDaOpcao(this) ?? 0) * 34;
      });
      dublar("offsetHeight", function () {
        return indiceDaOpcao(this) === null ? 0 : 34;
      });
      dublar("clientHeight", function () {
        return this.getAttribute("role") === "listbox" ? 256 : 0;
      });
    });

    afterEach(() => {
      for (const [nome, descritor] of originais) {
        if (descritor) Object.defineProperty(HTMLElement.prototype, nome, descritor);
        else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[nome];
      }
      originais.clear();
    });

    const DOZE: readonly Option[] = Array.from({ length: 12 }, (_, i) => ({ value: `o${i}`, label: `Opção ${i}` }));

    /**
     * A 8ª opção ocupa [238, 272]: cortada na borda de baixo da lista de 256.
     * No StatusPicker o nome da opção leva a categoria colada depois do Status
     * (no jsdom os spans se juntam sem espaço), daí o `(?!\d)`.
     */
    const opcao = (n: number) => screen.getByRole("option", { name: new RegExp(`^Opção ${n}(?!\\d)`) });
    function conferir(gatilho: HTMLElement) {
      const lista = screen.getByRole("listbox");
      // O ponteiro na cortada torna-a ativa, sem rolar.
      fireEvent.mouseEnter(opcao(7));
      expect(lista.scrollTop, "o ponteiro na cortada").toBe(0);
      expect(opcao(7).hasAttribute("data-highlighted")).toBe(true);
      // As setas, do começo até a 8ª, rolam.
      fireEvent.keyDown(gatilho, { key: "Home" });
      for (let i = 0; i < 7; i++) fireEvent.keyDown(gatilho, { key: "ArrowDown" });
      expect(opcao(7).hasAttribute("data-highlighted")).toBe(true);
      expect(lista.scrollTop, "as setas até a 8ª").toBe(16);
      // De volta à primeira, agora cortada em cima: o ponteiro não puxa a lista.
      fireEvent.mouseEnter(opcao(0));
      expect(lista.scrollTop, "o ponteiro na primeira").toBe(16);
      fireEvent.keyDown(gatilho, { key: "Home" });
      expect(lista.scrollTop, "Home").toBe(0);
    }

    it("no Select", () => {
      render(<Select value="" onChange={() => {}} options={DOZE} />);
      const gatilho = screen.getByRole("combobox");
      fireEvent.click(gatilho);
      conferir(gatilho);
    });

    it("no MultiSelect (as setas no chevron)", () => {
      render(<MultiSelect values={[]} options={DOZE} onChange={() => {}} />);
      const chevron = screen.getByRole("combobox", { name: "Abrir opções" });
      fireEvent.click(chevron);
      conferir(chevron);
    });

    it("no StatusPicker", () => {
      const doze = DOZE.map((o) => ({ id: o.value, name: o.label, category: "emAndamento" as const, color: "var(--info)" }));
      render(<StatusPicker options={doze} value="o0" onChange={() => {}} />);
      const gatilho = screen.getByTitle("Mudar o Status");
      fireEvent.click(gatilho);
      conferir(gatilho);
    });
  });
});

/* ──────────────────────────────────────────────────────── camada do topo */

interface Retangulo {
  top: number;
  left: number;
  width: number;
  height: number;
}

let ancora: Retangulo;
let natural: { width: number; height: number };

const mostrar = vi.fn();
const esconder = vi.fn();

class ObservadorDeTamanho {
  static instancias: ObservadorDeTamanho[] = [];
  readonly alvos: Element[] = [];
  desligado = false;
  constructor(readonly callback: () => void) {
    ObservadorDeTamanho.instancias.push(this);
  }
  observe(alvo: Element) {
    this.alvos.push(alvo);
  }
  unobserve() {}
  disconnect() {
    this.desligado = true;
  }
}

class ObservadorDeVista {
  static instancias: ObservadorDeVista[] = [];
  readonly alvos: Element[] = [];
  desligado = false;
  readonly root = null;
  readonly rootMargin = "";
  readonly thresholds = [0];
  constructor(readonly callback: IntersectionObserverCallback) {
    ObservadorDeVista.instancias.push(this);
  }
  observe(alvo: Element) {
    this.alvos.push(alvo);
  }
  unobserve() {}
  takeRecords() {
    return [];
  }
  disconnect() {
    this.desligado = true;
  }
  /** Simula o navegador dizendo se o alvo está à vista. */
  disparar(visivel: boolean) {
    const alvo = this.alvos[0];
    if (!alvo) throw new Error("nada observado");
    this.callback([{ isIntersecting: visivel, target: alvo } as unknown as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}

const ultimoIO = (): ObservadorDeVista => {
  const io = ObservadorDeVista.instancias.at(-1);
  if (!io) throw new Error("nenhum IntersectionObserver");
  return io;
};

function retangulo(this: Element): DOMRect {
  const r: Retangulo = this.hasAttribute("data-flutuante")
    ? { top: 0, left: 0, ...natural }
    : this.hasAttribute("aria-haspopup")
      ? ancora
      : { top: 0, left: 0, width: 0, height: 0 };
  return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
}

const quadro = () => act(() => vi.advanceTimersToNextFrame());
const menuEscondido = () => screen.getByRole("menu", { hidden: true });

function abrirMenu() {
  render(<MenuNaLinha />);
  const gatilho = screen.getByRole("button", { name: "Ações da linha" });
  fireEvent.click(gatilho);
  return { gatilho, menu: menuEscondido() };
}

describe("camada do topo (com dublês)", () => {
  beforeEach(() => {
    ancora = { top: 300, left: 400, width: 32, height: 32 };
    natural = { width: 192, height: 200 };
    mostrar.mockReset();
    esconder.mockReset();
    ObservadorDeTamanho.instancias = [];
    ObservadorDeVista.instancias = [];
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: mostrar });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: esconder });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
    vi.stubGlobal("ResizeObserver", ObservadorDeTamanho);
    vi.stubGlobal("IntersectionObserver", ObservadorDeVista);
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  });

  it("T1. ActionMenu numa <tr>: popover manual, .flutuante-ancorado, sem absolute, e ainda dentro da linha", () => {
    render(<MenuNaLinha />);
    const linha = screen.getByTestId("linha");
    fireEvent.click(within(linha).getByRole("button", { name: "Ações da linha" }));
    const menu = within(linha).getByRole("menu", { hidden: true });
    expect(menu.getAttribute("popover")).toBe("manual");
    expect(menu.classList.contains("flutuante-ancorado")).toBe(true);
    expect(menu.classList.contains("absolute")).toBe(false);
    expect(menu.getAttribute("data-flutuante")).toBe("menu");
    expect(mostrar).toHaveBeenCalledTimes(1);
    expect(mostrar.mock.contexts[0]).toBe(menu);
    expect(within(linha).getByRole("menuitem", { name: "Arquivar", hidden: true })).toBeTruthy();
  });

  it("T2. Select com busca: showPopover uma vez, ANTES do foco da busca", () => {
    const foco = vi.spyOn(HTMLElement.prototype, "focus");
    render(<Select value="" onChange={() => {}} options={OPCOES} searchable />);
    fireEvent.click(screen.getByRole("combobox"));
    const busca = screen.getByRole("textbox", { name: "Buscar opção", hidden: true });
    expect(mostrar).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(busca);
    const indice = foco.mock.contexts.indexOf(busca);
    expect(indice).toBeGreaterThanOrEqual(0);
    expect(mostrar.mock.invocationCallOrder[0]).toBeLessThan(foco.mock.invocationCallOrder[indice] ?? 0);
    // A largura do gatilho (modo "ancora").
    expect(screen.getByRole("listbox", { hidden: true }).parentElement?.style.width).toBe("32px");
  });

  it("T3. cabe embaixo: encosta no gatilho, na borda do fim, sem teto", () => {
    const { menu } = abrirMenu();
    expect(menu.style.top).toBe("332px");
    expect(menu.style.left).toBe("240px");
    expect(menu.getAttribute("data-lado")).toBe("baixo");
    expect(menu.getAttribute("data-alinhado")).toBe("fim");
    expect(menu.style.maxHeight).toBe("");
    expect(menu.hasAttribute("data-apertado")).toBe(false);
  });

  it("T4. sem espaço embaixo: vira para cima", () => {
    ancora = { ...ancora, top: 700 };
    const { menu } = abrirMenu();
    expect(menu.getAttribute("data-lado")).toBe("cima");
    expect(menu.style.top).toBe("500px");
  });

  it("T5. maior que os dois lados: o maior, com max-height e data-apertado", () => {
    natural = { width: 192, height: 900 };
    const { menu } = abrirMenu();
    expect(menu.style.maxHeight).toBe("436px");
    expect(menu.hasAttribute("data-apertado")).toBe(true);
  });

  it("T6. a rolagem de um ancestral reposiciona no próximo quadro; a do próprio menu, não", () => {
    const { menu } = abrirMenu();
    ancora = { ...ancora, top: 250 };
    fireEvent.scroll(screen.getByTestId("linha"));
    expect(menu.style.top).toBe("332px");
    quadro();
    expect(menu.style.top).toBe("282px");

    ancora = { ...ancora, top: 200 };
    fireEvent.scroll(menu);
    quadro();
    expect(menu.style.top).toBe("282px");
  });

  it("T7. um nó novo no body e o fim de animação de um ancestral reposicionam; o de um irmão, não", async () => {
    const { menu } = abrirMenu();
    ancora = { ...ancora, top: 260 };
    await act(async () => {
      document.body.appendChild(document.createElement("div"));
    });
    quadro();
    expect(menu.style.top).toBe("292px");

    ancora = { ...ancora, top: 240 };
    fireEvent.animationEnd(screen.getByTestId("vizinha"));
    quadro();
    expect(menu.style.top).toBe("292px");

    fireEvent.animationEnd(screen.getByTestId("linha"));
    quadro();
    expect(menu.style.top).toBe("272px");
  });

  it("T8. o gatilho sai da vista depois de visto: fecha e devolve o foco sem rolar; sem ter sido visto, não fecha", () => {
    render(<MenuNaLinha />);
    const gatilho = screen.getByRole("button", { name: "Ações da linha" });
    fireEvent.keyDown(gatilho, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Arquivar", hidden: true }));

    act(() => ultimoIO().disparar(false));
    expect(screen.queryByRole("menu", { hidden: true })).not.toBeNull();

    const foco = vi.spyOn(gatilho, "focus");
    act(() => ultimoIO().disparar(true));
    act(() => ultimoIO().disparar(false));
    expect(screen.queryByRole("menu", { hidden: true })).toBeNull();
    expect(foco).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(gatilho);
  });

  it("T8b. Select e MultiSelect: fora da vista depois de vistos, fecham e devolvem o foco ao gatilho e ao chevron, sem rolar", () => {
    render(<Select value="" onChange={() => {}} options={OPCOES} searchable />);
    const gatilho = screen.getByRole("combobox");
    fireEvent.click(gatilho);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Buscar opção", hidden: true }));
    const focoNoGatilho = vi.spyOn(gatilho, "focus");
    act(() => ultimoIO().disparar(true));
    act(() => ultimoIO().disparar(false));
    expect(screen.queryByRole("listbox", { hidden: true })).toBeNull();
    expect(focoNoGatilho).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(gatilho);
    cleanup();

    render(<MultiSelect values={[]} options={OPCOES} onChange={() => {}} />);
    const chevron = screen.getByRole("combobox", { name: "Abrir opções" });
    fireEvent.click(chevron);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Buscar opção", hidden: true }));
    const focoNoChevron = vi.spyOn(chevron, "focus");
    act(() => ultimoIO().disparar(true));
    act(() => ultimoIO().disparar(false));
    expect(screen.queryByRole("listbox", { hidden: true })).toBeNull();
    expect(focoNoChevron).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(chevron);
  });

  it("T8c. fora da vista com o foco FORA do painel (no gatilho): fecha sem mexer no foco", () => {
    render(<Select value="" onChange={() => {}} options={OPCOES} />);
    const gatilho = screen.getByRole("combobox");
    act(() => gatilho.focus());
    fireEvent.click(gatilho);
    const foco = vi.spyOn(gatilho, "focus");
    act(() => ultimoIO().disparar(true));
    act(() => ultimoIO().disparar(false));
    expect(screen.queryByRole("listbox", { hidden: true })).toBeNull();
    expect(foco).not.toHaveBeenCalled();
  });

  it("T9. o foco que vai para fora fecha; o foco num item do menu, não", () => {
    render(
      <>
        <MenuNaLinha />
        <button type="button">Fora</button>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ações da linha" }));
    fireEvent.focusIn(screen.getByRole("menuitem", { name: "Duplicar", hidden: true }));
    expect(screen.queryByRole("menu", { hidden: true })).not.toBeNull();

    fireEvent.focusIn(screen.getByRole("button", { name: "Fora" }));
    expect(screen.queryByRole("menu", { hidden: true })).toBeNull();
  });

  it("T10. fechar não esconde o que já saiu do DOM; desmontar aberto esconde; nada escreve depois de fechar", () => {
    // Os ouvintes saem de verdade: a guarda `isConnected` de `executar`
    // esconderia um ouvinte esquecido, então se confere a remoção em si.
    const noDocumento = vi.spyOn(document, "addEventListener");
    const tiraDoDocumento = vi.spyOn(document, "removeEventListener");
    const naJanela = vi.spyOn(window, "addEventListener");
    const tiraDaJanela = vi.spyOn(window, "removeEventListener");
    const desligaMutacoes = vi.spyOn(MutationObserver.prototype, "disconnect");
    const { gatilho, menu } = abrirMenu();
    const doGancho = (chamadas: ReadonlyArray<ReadonlyArray<unknown>>, tipos: readonly string[]) =>
      chamadas.filter(([tipo]) => typeof tipo === "string" && tipos.includes(tipo)).map(([tipo, ouvinte]) => [String(tipo), ouvinte] as const);
    const postosNoDocumento = doGancho(noDocumento.mock.calls, ["scroll", "animationend", "transitionend", "focusin"]);
    const postosNaJanela = doGancho(naJanela.mock.calls, ["resize"]);
    expect(new Set(postosNoDocumento.map(([tipo]) => tipo))).toEqual(new Set(["scroll", "animationend", "transitionend", "focusin"]));
    expect(postosNaJanela).toHaveLength(1);
    expect(desligaMutacoes).not.toHaveBeenCalled();

    fireEvent.click(gatilho);
    expect(screen.queryByRole("menu", { hidden: true })).toBeNull();
    expect(esconder).not.toHaveBeenCalled();
    const observadores = [...ObservadorDeTamanho.instancias, ...ObservadorDeVista.instancias];
    expect(observadores.length).toBeGreaterThan(0);
    expect(observadores.every((o) => o.desligado)).toBe(true);
    for (const [tipo, ouvinte] of postosNoDocumento) {
      expect(tiraDoDocumento.mock.calls.some(([t, o]) => t === tipo && o === ouvinte), tipo).toBe(true);
    }
    for (const [tipo, ouvinte] of postosNaJanela) {
      expect(tiraDaJanela.mock.calls.some(([t, o]) => t === tipo && o === ouvinte), tipo).toBe(true);
    }
    expect(desligaMutacoes).toHaveBeenCalledTimes(1);

    ancora = { ...ancora, top: 100 };
    fireEvent.scroll(screen.getByTestId("linha"));
    quadro();
    expect(menu.style.top).toBe("332px");

    // Aberto e desmontado de uma vez: o nó ainda está no DOM na limpeza.
    fireEvent.click(gatilho);
    const aberto = menuEscondido();
    cleanup();
    expect(esconder).toHaveBeenCalledTimes(1);
    expect(esconder.mock.contexts[0]).toBe(aberto);
  });

  it("T11. sem ResizeObserver, IntersectionObserver nem visualViewport: abre e posiciona sem lançar", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(window.visualViewport ?? null).toBeNull();
    const { menu } = abrirMenu();
    expect(menu.style.top).toBe("332px");
    expect(menu.style.left).toBe("240px");
  });

  it("T12. showPopover recusado: tira o atributo (nunca um menu invisível) e posiciona do mesmo jeito", () => {
    mostrar.mockImplementation(() => {
      throw new DOMException("recusado", "NotSupportedError");
    });
    const { menu } = abrirMenu();
    expect(menu.hasAttribute("popover")).toBe(false);
    expect(menu.classList.contains("flutuante-ancorado")).toBe(true);
    expect(menu.style.top).toBe("332px");
    cleanup();
    expect(esconder).not.toHaveBeenCalled();
  });

  it("T13. StatusPicker e MultiSelect também vão à camada do topo, presos ao gatilho e ao campo", () => {
    render(<StatusPicker options={STATUS} value="s1" onChange={() => {}} />);
    fireEvent.click(screen.getByTitle("Mudar o Status"));
    const painel = screen.getByRole("listbox", { hidden: true }).parentElement;
    expect(painel?.getAttribute("popover")).toBe("manual");
    expect(painel?.getAttribute("data-alinhado")).toBe("inicio");
    expect(painel?.style.left).toBe("400px");
    cleanup();

    render(<MultiSelect values={["a"]} options={OPCOES} onChange={() => {}} />);
    fireEvent.click(screen.getByRole("combobox", { name: "Abrir opções" }));
    const lista = screen.getByRole("listbox", { hidden: true });
    expect(lista.parentElement?.getAttribute("popover")).toBe("manual");
    expect(ObservadorDeVista.instancias.at(-1)?.alvos[0]?.classList.contains("campo")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Buscar opção", hidden: true }));
  });

  /** O navegador avisando que o gatilho ou o flutuante mudou de tamanho. */
  const redimensionou = () =>
    act(() => {
      for (const ro of ObservadorDeTamanho.instancias) if (!ro.desligado) ro.callback();
    });

  it("T14. o ResizeObserver remede: aberto para cima, a lista encolhe e o pé volta a encostar no gatilho", () => {
    render(<ActionMenu label="Ações" abrirParaCima items={[{ label: "Arquivar", onSelect: () => {} }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    const menu = menuEscondido();
    expect(ObservadorDeTamanho.instancias.at(-1)?.alvos).toEqual([screen.getByRole("button", { name: "Ações" }), menu]);
    expect(menu.getAttribute("data-lado")).toBe("cima");
    expect(menu.style.top).toBe("100px");
    natural = { width: 192, height: 120 };
    redimensionou();
    // Nada escreve dentro do callback: só no próximo quadro.
    expect(menu.style.top).toBe("100px");
    quadro();
    expect(menu.style.top).toBe("180px");
  });

  it("T15. no modo ancora a largura acompanha o gatilho, pelo ResizeObserver e pelo resize da janela", () => {
    ancora = { top: 100, left: 100, width: 300, height: 32 };
    render(<Select value="" onChange={() => {}} options={OPCOES} />);
    fireEvent.click(screen.getByRole("combobox"));
    const painel = screen.getByRole("listbox", { hidden: true }).parentElement as HTMLElement;
    expect(painel.style.width).toBe("300px");

    ancora = { ...ancora, width: 360 };
    redimensionou();
    quadro();
    expect(painel.style.width).toBe("360px");

    ancora = { ...ancora, width: 280, top: 140 };
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    quadro();
    expect(painel.style.width).toBe("280px");
    expect(painel.style.top).toBe("172px");
  });

  it("T16. remedir devolve a rolagem de dentro: a do menu apertado e a da lista do Select", () => {
    // Medir sem teto, no navegador, leva a rolagem ao topo; o dublê imita isso.
    vi.mocked(Element.prototype.getBoundingClientRect).mockImplementation(function (this: Element) {
      if (this.hasAttribute("data-flutuante")) {
        (this as HTMLElement).scrollTop = 0;
        const lista = this.querySelector<HTMLElement>('[role="listbox"]');
        if (lista) lista.scrollTop = 0;
      }
      return retangulo.call(this);
    });

    natural = { width: 192, height: 900 };
    const { menu } = abrirMenu();
    expect(menu.hasAttribute("data-apertado")).toBe(true);
    menu.scrollTop = 48;
    redimensionou();
    quadro();
    expect(menu.scrollTop).toBe(48);
    cleanup();

    natural = { width: 192, height: 200 };
    render(<Select value="" onChange={() => {}} options={OPCOES} searchable />);
    fireEvent.click(screen.getByRole("combobox"));
    const lista = screen.getByRole("listbox", { hidden: true });
    lista.scrollTop = 64;
    redimensionou();
    quadro();
    expect(lista.scrollTop).toBe(64);
  });

  it("T17. os tokens: rem vira px pela fonte da raiz (folga 4, margem 8, altura mínima 160)", () => {
    const original = window.getComputedStyle.bind(window);
    const valores: Record<string, string> = {
      "--flutuante-folga": " 0.25rem",
      "--flutuante-margem": "0.5rem",
      "--flutuante-altura-min": "10rem",
    };
    vi.spyOn(window, "getComputedStyle").mockImplementation((el: Element, pseudo?: string | null) => {
      const estilo = original(el, pseudo);
      if (el !== document.documentElement) return estilo;
      return new Proxy(estilo, {
        get(alvo, chave) {
          if (chave === "fontSize") return "16px";
          if (chave === "getPropertyValue") return (nome: string) => valores[nome] ?? alvo.getPropertyValue(nome);
          const valor: unknown = Reflect.get(alvo, chave);
          return typeof valor === "function" ? (valor as (...args: unknown[]) => unknown).bind(alvo) : valor;
        },
      });
    });

    const { menu } = abrirMenu();
    // top = 300 + 32 + a folga (4); left = 432 − 192 = 240, dentro da margem.
    expect(menu.style.top).toBe("336px");
    expect(menu.style.left).toBe("240px");
    // A janela do jsdom (1024) menos duas margens.
    expect(menu.style.maxWidth).toBe("1008px");
    cleanup();

    // Um gatilho alto (600 px) deixa menos de 160 px dos dois lados: com a
    // altura mínima lida, o menu cobre o gatilho inteiro na janela, sem teto.
    // Sem ela (0), ficaria em cima com 88 px e rolagem por dentro.
    ancora = { top: 100, left: 400, width: 32, height: 600 };
    const coberto = abrirMenu().menu;
    expect(coberto.style.top).toBe("8px");
    expect(coberto.style.maxHeight).toBe("");
    expect(coberto.hasAttribute("data-apertado")).toBe(false);
  });

  /* ── Terceira passada · P3-1 (r2-ia-2-01): depois de aberto, o lado preferido é o atual ─────────────────────── */

  /** Um Select com busca cujo gatilho mora perto do pé da janela do jsdom (768 px): embaixo sobram 236 px. */
  function abrirSelectPertoDoPe() {
    ancora = { top: 500, left: 100, width: 240, height: 32 };
    natural = { width: 240, height: 300 };
    render(<Select value="" onChange={() => {}} options={OPCOES} searchable />);
    fireEvent.click(screen.getByRole("combobox"));
    return screen.getByRole("listbox", { hidden: true }).parentElement as HTMLElement;
  }

  it("T18. aberto para cima, a lista que encolhe com a busca fica em cima, com o pé no gatilho (não pula para baixo)", () => {
    const painel = abrirSelectPertoDoPe();
    // 300 px não cabem nos 236 de baixo e cabem nos 500 de cima: abre para cima, encostado no gatilho.
    expect(painel.getAttribute("data-lado")).toBe("cima");
    expect(painel.style.top).toBe("200px");
    // A busca filtrou e a lista encolheu: agora caberia embaixo, mas fica do lado em que está, com o pé no gatilho.
    natural = { width: 240, height: 100 };
    redimensionou();
    quadro();
    expect(painel.getAttribute("data-lado")).toBe("cima");
    expect(painel.style.top).toBe("400px");
  });

  it("T19. aberto para cima, quando em cima deixa de caber e embaixo cabe, vira: a virada por necessidade continua", () => {
    const painel = abrirSelectPertoDoPe();
    expect(painel.getAttribute("data-lado")).toBe("cima");
    // O gatilho rolou para o alto: em cima sobram 50 px, embaixo 686.
    ancora = { ...ancora, top: 50 };
    fireEvent.scroll(document.body);
    quadro();
    expect(painel.getAttribute("data-lado")).toBe("baixo");
    expect(painel.style.top).toBe("82px");
    // De volta ao pé, embaixo deixa de caber: vira de novo, para cima (de novo por necessidade).
    ancora = { ...ancora, top: 500 };
    fireEvent.scroll(document.body);
    quadro();
    expect(painel.getAttribute("data-lado")).toBe("cima");
  });
});
