// @vitest-environment jsdom
/**
 * WP1, peça 6: o que as `Abas` ganharam, todo opcional: a aba desligada com
 * o motivo, a ativação manual, a densidade compacta, a marca e o transbordo
 * para "Mais". Sem nenhuma das props novas, o DOM é o de sempre (o
 * `abas.test.tsx` continua passando sem mudar uma linha).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Inbox } from "lucide-react";
import { Abas, type Aba } from "./basicos";

afterEach(() => cleanup());

const QUATRO: readonly Aba[] = [
  { chave: "a", rotulo: "Alfa" },
  { chave: "b", rotulo: "Beta" },
  { chave: "c", rotulo: "Gama" },
  { chave: "d", rotulo: "Delta" },
];

describe("Abas, a aba desligada (§10)", () => {
  const ABAS: readonly Aba[] = [
    { chave: "a", rotulo: "Alfa" },
    { chave: "b", rotulo: "Beta", desligadoPor: "Sem Conversa neste Canal." },
    { chave: "c", rotulo: "Gama" },
  ];

  it("AN1. aria-disabled e o motivo na descrição; o clique não troca; a seta para nela sem trocar e a seguinte troca", () => {
    const aoTrocar = vi.fn();
    render(<Abas abas={ABAS} ativa="a" aoTrocar={aoTrocar} />);
    const beta = screen.getByRole("tab", { name: "Beta" });
    expect(beta.getAttribute("aria-disabled")).toBe("true");
    expect(document.getElementById(beta.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Sem Conversa neste Canal.");
    expect(beta.classList.contains("sublinhado")).toBe(false);
    expect(beta.classList.contains("cursor-not-allowed")).toBe(true);
    // A aba continua filha do tablist: o invólucro da Dica não tem papel.
    expect(within(screen.getByRole("tablist")).getAllByRole("tab")).toHaveLength(3);

    fireEvent.click(beta);
    expect(aoTrocar).not.toHaveBeenCalled();

    const alfa = screen.getByRole("tab", { name: "Alfa" });
    act(() => alfa.focus());
    fireEvent.keyDown(alfa, { key: "ArrowRight" });
    expect(document.activeElement).toBe(beta);
    expect(aoTrocar).not.toHaveBeenCalled();

    fireEvent.keyDown(beta, { key: "ArrowRight" });
    expect(aoTrocar).toHaveBeenCalledWith("c");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Gama" }));
  });
});

describe("Abas, ativação manual", () => {
  it("AN2. as setas só movem o foco; o clique (o que Enter e Espaço disparam num botão) troca", () => {
    const aoTrocar = vi.fn();
    render(<Abas abas={QUATRO} ativa="a" aoTrocar={aoTrocar} ativacao="manual" />);
    const alfa = screen.getByRole("tab", { name: "Alfa" });
    act(() => alfa.focus());
    fireEvent.keyDown(alfa, { key: "ArrowRight" });
    const beta = screen.getByRole("tab", { name: "Beta" });
    expect(document.activeElement).toBe(beta);
    expect(aoTrocar).not.toHaveBeenCalled();
    // O tabIndex móvel continua na selecionada.
    expect(alfa.tabIndex).toBe(0);
    expect(beta.tabIndex).toBe(-1);

    fireEvent.click(beta);
    expect(aoTrocar).toHaveBeenCalledWith("b");
  });
});

describe("Abas, densidade e marca", () => {
  it("AN3. compacta: data-densidade na fileira e app-sm nas abas", () => {
    render(<Abas abas={QUATRO} ativa="a" aoTrocar={() => {}} densidade="compacta" />);
    const fileira = screen.getByRole("tablist").parentElement;
    expect(fileira?.getAttribute("data-densidade")).toBe("compacta");
    expect(fileira?.classList.contains("px-2")).toBe(true);
    expect(fileira?.classList.contains("px-4")).toBe(false);
    const alfa = screen.getByRole("tab", { name: "Alfa" });
    expect(alfa.classList.contains("app-sm")).toBe(true);
    expect(alfa.classList.contains("app-base")).toBe(false);
    expect(alfa.classList.contains("py-1.5")).toBe(true);
  });

  it("AN4. a marca aparece; com ícone e marca, vale o ícone", () => {
    render(
      <Abas
        abas={[
          { chave: "w", rotulo: "WhatsApp", marca: <svg data-testid="marca-w" aria-hidden="true" /> },
          { chave: "i", rotulo: "Instagram", icone: Inbox, marca: <svg data-testid="marca-i" aria-hidden="true" /> },
        ]}
        ativa="w"
        aoTrocar={() => {}}
      />,
    );
    expect(within(screen.getByRole("tab", { name: "WhatsApp" })).getByTestId("marca-w")).toBeTruthy();
    expect(screen.queryByTestId("marca-i")).toBeNull();
    expect(screen.getByRole("tab", { name: "Instagram" }).querySelector("svg")).not.toBeNull();
  });
});

describe("Abas, transbordo para \"Mais\"", () => {
  let larguraDaFaixa = 350;
  let larguraDaAba = 100;
  // A escondida não tem nome acessível (o conteúdo dela está oculto): acha-se pelo texto.
  const abaPeloTexto = (texto: string) => {
    const aba = screen.getAllByRole("tab", { hidden: true }).find((no) => no.textContent === texto);
    if (!aba) throw new Error(`sem a aba ${texto}`);
    return aba;
  };
  const escondidas = () =>
    screen
      .getAllByRole("tab", { hidden: true })
      .filter((aba) => aba.hidden)
      .map((aba) => aba.textContent);

  function dublarLarguras() {
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.getAttribute("role") === "tab" ? larguraDaAba : this.hasAttribute("data-abas-mais") ? 60 : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.hasAttribute("data-abas-faixa") ? larguraDaFaixa : 0;
      },
    });
  }

  /** Guarda o callback, como o navegador guardaria: o teste chama quando a faixa "muda de largura". */
  class ObservadorDeTamanho {
    static instancias: ObservadorDeTamanho[] = [];
    desligado = false;
    constructor(readonly callback: () => void) {
      ObservadorDeTamanho.instancias.push(this);
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.desligado = true;
    }
  }
  const faixaMudou = () =>
    act(() => {
      for (const ro of ObservadorDeTamanho.instancias) if (!ro.desligado) ro.callback();
    });

  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    larguraDaAba = 100;
    ObservadorDeTamanho.instancias = [];
    vi.unstubAllGlobals();
  });

  it("AN5. as que não cabem vão para o Mais; escolher uma lá a traz à vista (a ativa sempre fica) e leva o foco a ela", () => {
    larguraDaFaixa = 350;
    dublarLarguras();
    const aoTrocar = vi.fn();
    const { rerender } = render(<Abas abas={QUATRO} ativa="a" aoTrocar={aoTrocar} transbordo />);

    expect(screen.getByRole("tab", { name: "Alfa" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Beta" })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: "Gama" })).toBeNull();
    expect(abaPeloTexto("Gama").hidden).toBe(true);
    expect(abaPeloTexto("Delta").hidden).toBe(true);
    expect(abaPeloTexto("Alfa").hidden).toBe(false);

    const mais = screen.getByRole("button", { name: "Mais abas" });
    expect(mais.textContent).toContain("Mais");
    fireEvent.click(mais);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Gama", "Delta"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Delta" }));
    expect(aoTrocar).toHaveBeenCalledWith("d");

    rerender(<Abas abas={QUATRO} ativa="d" aoTrocar={aoTrocar} transbordo />);
    const delta = screen.getByRole("tab", { name: "Delta" });
    expect(delta.hidden).toBe(false);
    expect(screen.getByRole("tab", { name: "Alfa" })).toBeTruthy();
    expect(abaPeloTexto("Beta").hidden).toBe(true);
    expect(abaPeloTexto("Gama").hidden).toBe(true);
    expect(document.activeElement).toBe(delta);

    fireEvent.click(screen.getByRole("button", { name: "Mais abas" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Beta", "Gama"]);
  });

  it("AN6. tudo cabe: nenhum Mais, nenhuma escondida", () => {
    larguraDaFaixa = 500;
    dublarLarguras();
    render(<Abas abas={QUATRO} ativa="a" aoTrocar={() => {}} transbordo />);
    expect(screen.queryByRole("button", { name: "Mais abas" })).toBeNull();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
  });

  it("as setas andam só sobre as abas à vista", () => {
    larguraDaFaixa = 350;
    dublarLarguras();
    const aoTrocar = vi.fn();
    render(<Abas abas={QUATRO} ativa="b" aoTrocar={aoTrocar} transbordo />);
    const beta = screen.getByRole("tab", { name: "Beta" });
    act(() => beta.focus());
    fireEvent.keyDown(beta, { key: "ArrowRight" });
    expect(aoTrocar).toHaveBeenLastCalledWith("a");
    fireEvent.keyDown(beta, { key: "End" });
    expect(aoTrocar).toHaveBeenLastCalledWith("b");
  });

  it("AN8. a faixa encolhe e o ResizeObserver avisa: mais uma vai para o Mais; alarga e nenhuma fica escondida", () => {
    larguraDaFaixa = 350;
    dublarLarguras();
    vi.stubGlobal("ResizeObserver", ObservadorDeTamanho);
    render(<Abas abas={QUATRO} ativa="a" aoTrocar={() => {}} transbordo />);
    expect(escondidas()).toEqual(["Gama", "Delta"]);

    // 250 − 60 do Mais = 190: a ativa (100) e mais nenhuma.
    larguraDaFaixa = 250;
    faixaMudou();
    expect(escondidas()).toEqual(["Beta", "Gama", "Delta"]);
    fireEvent.click(screen.getByRole("button", { name: "Mais abas" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Beta", "Gama", "Delta"]);
    fireEvent.click(screen.getByRole("button", { name: "Mais abas" }));

    larguraDaFaixa = 500;
    faixaMudou();
    expect(escondidas()).toEqual([]);
    expect(screen.queryByRole("button", { name: "Mais abas" })).toBeNull();
  });

  it("AN9. a fonte da marca chega (document.fonts.ready) e as larguras mudam: mede de novo", async () => {
    larguraDaFaixa = 350;
    dublarLarguras();
    let chegou = () => {};
    const pronta = new Promise<void>((resolver) => {
      chegou = resolver;
    });
    Object.defineProperty(document, "fonts", { configurable: true, value: { ready: pronta } });
    try {
      render(<Abas abas={QUATRO} ativa="a" aoTrocar={() => {}} transbordo />);
      expect(escondidas()).toEqual(["Gama", "Delta"]);
      // Com a fonte certa as abas ficam mais estreitas: as quatro cabem (320 de 350).
      larguraDaAba = 80;
      await act(async () => {
        chegou();
        await pronta;
      });
      expect(escondidas()).toEqual([]);
      expect(screen.queryByRole("button", { name: "Mais abas" })).toBeNull();
    } finally {
      delete (document as unknown as Record<string, unknown>).fonts;
    }
  });

  it("AN10. com o Mais aberto e o foco num item, um contador que muda (à vista ou no Mais) não tira o foco do item", () => {
    larguraDaFaixa = 350;
    dublarLarguras();
    const abas = (alfa: number, gama: number): readonly Aba[] => [
      { chave: "a", rotulo: "Alfa", contador: alfa },
      { chave: "b", rotulo: "Beta" },
      { chave: "c", rotulo: "Gama", contador: gama },
      { chave: "d", rotulo: "Delta" },
    ];
    const { rerender } = render(<Abas abas={abas(1, 5)} ativa="a" aoTrocar={() => {}} transbordo />);
    const mais = screen.getByRole("button", { name: "Mais abas" });
    act(() => mais.focus());
    fireEvent.keyDown(mais, { key: "ArrowDown" });
    const item = screen.getByRole("menuitem", { name: "Gama · 5" });
    expect(document.activeElement).toBe(item);

    // O contador de uma aba À VISTA: a assinatura muda e as abas são medidas de novo.
    rerender(<Abas abas={abas(2, 5)} ativa="a" aoTrocar={() => {}} transbordo />);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(document.activeElement).toBe(item);

    // O contador da própria aba no Mais: o rótulo do item muda, o item não remonta.
    rerender(<Abas abas={abas(2, 6)} ativa="a" aoTrocar={() => {}} transbordo />);
    expect(document.activeElement).toBe(item);
    expect(item.textContent).toBe("Gama · 6");
    // E as setas continuam andando no menu.
    fireEvent.keyDown(item, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Delta" }));
  });

  it("AN11. a ativa que chega atrasada não puxa o foco de onde a pessoa já foi; do Mais, puxa", () => {
    larguraDaFaixa = 350;
    dublarLarguras();
    const aoTrocar = vi.fn();
    const Cena = ({ ativa }: { readonly ativa: string }) => (
      <>
        <Abas abas={QUATRO} ativa={ativa} aoTrocar={aoTrocar} transbordo />
        <button type="button">Outro lugar</button>
      </>
    );
    const { rerender } = render(<Cena ativa="a" />);
    fireEvent.click(screen.getByRole("button", { name: "Mais abas" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delta" }));
    expect(aoTrocar).toHaveBeenCalledWith("d");
    // A pessoa segue antes de a navegação (?aba=) chegar.
    const outro = screen.getByRole("button", { name: "Outro lugar" });
    act(() => outro.focus());
    rerender(<Cena ativa="d" />);
    expect(screen.getByRole("tab", { name: "Delta" }).hidden).toBe(false);
    expect(document.activeElement).toBe(outro);
  });
});

describe("Abas, sem as props novas, o DOM de sempre", () => {
  it("AN7. sem transbordo: nenhuma faixa nova, o tablist que rola de lado e as classes de sempre", () => {
    const { container } = render(<Abas abas={QUATRO} ativa="a" aoTrocar={() => {}} />);
    expect(container.querySelector("[data-abas-faixa]")).toBeNull();
    expect(container.querySelector("[data-abas-mais]")).toBeNull();
    const tablist = screen.getByRole("tablist");
    expect(tablist.className).toBe("sem-barra flex items-center overflow-x-auto");
    const fileira = tablist.parentElement;
    expect(fileira?.className).toBe("flex shrink-0 items-center justify-between gap-2 px-4");
    expect(fileira?.hasAttribute("data-densidade")).toBe(false);
    expect(screen.getByRole("tab", { name: "Alfa" }).className).toBe(
      "sublinhado app-base flex items-center gap-1.5 whitespace-nowrap px-3 py-2 transition-colors",
    );
    expect(screen.getByRole("tab", { name: "Alfa" }).hasAttribute("aria-disabled")).toBe(false);
    expect(screen.getByRole("tab", { name: "Alfa" }).hasAttribute("hidden")).toBe(false);
  });
});
