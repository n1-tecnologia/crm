// @vitest-environment jsdom
/**
 * WP1, peça 2: a `Dica` e o `BotaoDeIcone`.
 *
 * Reserva (sem `showPopover`, o jsdom puro): a dica não se desenha e o `title`
 * nativo, posto por efeito, faz o papel. Camada do topo: os mesmos dublês do
 * `flutuante-ancorado.test.tsx`. A espera vem de `lerDuracao("--dur-dica")`,
 * dublada em 500 ms, e o relógio é falso também no `performance.now()` (a Dica
 * aquecida). Como a Dica aquecida é estado de módulo, cada teste começa num
 * instante bem depois do anterior: nada do teste de antes a deixa quente.
 */

import { createRef, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Copy, Search, Trash2, X } from "lucide-react";
import { BotaoLink, Button, ConfirmDialog, SidePanel } from "./components";
import { BotaoDeIcone, Dica, juntarFrases } from "./dica";

vi.mock("./movimento", async (original) => ({
  ...(await original<typeof import("./movimento")>()),
  lerDuracao: (token: string) => (token === "--dur-dica" ? 500 : 0),
}));

/*
  Terceira passada · P3-3 (U-095): o `Link` do Next só chama o `onNavigate` dentro do App Router. O link que o recebe
  (o `aoNavegar` do BotaoDeIcone) passa por um dublê que faz o que o Link faz no clique (chama o `onNavigate` e não
  navega); todo outro link continua sendo o `Link` de verdade, como era antes deste caso.
*/
vi.mock("next/link", async (original) => {
  const real = await original<typeof import("next/link")>();
  const LinkDeVerdade = real.default;
  function LinkDoTeste({
    href,
    onNavigate,
    children,
    ...resto
  }: {
    readonly href: string;
    readonly onNavigate?: (evento: { preventDefault: () => void }) => void;
    readonly children?: ReactNode;
    readonly [atributo: string]: unknown;
  }) {
    if (!onNavigate) {
      return (
        <LinkDeVerdade href={href} {...resto}>
          {children}
        </LinkDeVerdade>
      );
    }
    return (
      <a
        href={href}
        {...resto}
        onClick={(evento) => {
          evento.preventDefault();
          onNavigate({ preventDefault: () => undefined });
        }}
      >
        {children}
      </a>
    );
  }
  return { ...real, default: LinkDoTeste };
});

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

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** O `matchMedia` que o jsdom não tem: `paira` responde ao "(hover: hover)". */
function dublarPonteiro(paira: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((consulta: string) => ({
      matches: consulta.includes("hover: hover") ? paira : false,
      media: consulta,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })),
  );
}

/* ─────────────────────────────────────────────────────────────── reserva */

describe("reserva (sem camada do topo): o title nativo, posto por efeito", () => {
  beforeEach(() => ligarRelogio());
  afterEach(() => vi.unstubAllGlobals());

  it("D1. BotaoDeIcone onde o ponteiro paira: aria-label, title posto pelo efeito, sem aria-describedby; nenhuma dica desenhada", () => {
    dublarPonteiro(true);
    render(<BotaoDeIcone rotulo="Fechar" icone={X} onClick={() => {}} />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    expect(botao.getAttribute("aria-label")).toBe("Fechar");
    expect(botao.getAttribute("title")).toBe("Fechar");
    expect(botao.hasAttribute("aria-describedby")).toBe(false);
    fireEvent.pointerEnter(botao, mouse);
    esperar(600);
    expect(dica()).toBeNull();
  });

  it("D1b. no toque (sem hover), o BotaoDeIcone sem motivo não ganha title: o nome já é o aria-label, e o title viraria descrição igual a ele", () => {
    dublarPonteiro(false);
    render(<BotaoDeIcone rotulo="Fechar" icone={X} onClick={() => {}} />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    expect(botao.hasAttribute("title")).toBe(false);
    expect(botao.hasAttribute("aria-describedby")).toBe(false);
  });

  it("D1c. no toque, com motivo, o title fica (o detalhe é a descrição) e o motivo chega ao aria-describedby", () => {
    dublarPonteiro(false);
    render(<BotaoDeIcone rotulo="Fechar" icone={X} desligadoPor="Somente leitura." />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    expect(botao.getAttribute("title")).toBe("Fechar\nSomente leitura.");
    expect(document.getElementById(botao.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Somente leitura.");
  });

  it("D1d. na reserva a Dica nem abre: com o foco parado num BotaoDeIcone de um ConfirmDialog, o primeiro Esc fecha o diálogo", () => {
    const aoCancelar = vi.fn();
    render(
      <ConfirmDialog open title="Compartilhar" description="O link do formulário." onConfirm={() => {}} onCancel={aoCancelar}>
        <BotaoDeIcone rotulo="Copiar link" icone={Copy} onClick={() => {}} />
      </ConfirmDialog>,
    );
    const botao = screen.getByRole("button", { name: "Copiar link" });
    // Fechamento · Frente B: o diálogo não põe mais o foco num gatilho de Dica ao abrir (D22); aqui é a pessoa que o leva.
    act(() => botao.focus());
    expect(document.activeElement).toBe(botao);
    esperar(600);
    expect(dica()).toBeNull();
    fireEvent.keyDown(botao, { key: "Escape" });
    expect(aoCancelar).toHaveBeenCalledTimes(1);
  });

  it("D1e. na reserva, com o ponteiro parado em cima, o Esc chega a quem ouve na borbulha", () => {
    const naBorbulha = vi.fn();
    document.addEventListener("keydown", naBorbulha);
    try {
      render(<BotaoDeIcone rotulo="Copiar link" icone={Copy} onClick={() => {}} />);
      fireEvent.pointerEnter(screen.getByRole("button", { name: "Copiar link" }), mouse);
      esperar(600);
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(naBorbulha).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", naBorbulha);
    }
  });

  it("D2. desligadoPor: aria-disabled, o motivo na descrição e no title; o clique é engolido", () => {
    const aoClicar = vi.fn();
    render(<BotaoDeIcone rotulo="Fechar" icone={X} onClick={aoClicar} desligadoPor="Somente leitura." />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    const descricao = document.getElementById(botao.getAttribute("aria-describedby") ?? "");
    expect(descricao?.textContent).toBe("Somente leitura.");
    expect(descricao?.hidden).toBe(true);
    expect(botao.getAttribute("title")).toBe("Fechar\nSomente leitura.");
    fireEvent.click(botao);
    expect(aoClicar).not.toHaveBeenCalled();
  });

  it("um title próprio do gatilho não é trocado", () => {
    render(
      <Dica texto="Abre a busca">
        <button type="button" title="Buscar no Espaço">
          Buscar
        </button>
      </Dica>,
    );
    expect(screen.getByRole("button", { name: "Buscar" }).getAttribute("title")).toBe("Buscar no Espaço");
  });
});

/* ──────────────────────────────────────────────────────── camada do topo */

const mostrar = vi.fn();
const esconder = vi.fn();

class ObservadorQuieto {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

function retangulo(this: Element): DOMRect {
  const r = this.hasAttribute("data-flutuante") ? { top: 0, left: 0, width: 80, height: 24 } : { top: 300, left: 400, width: 32, height: 32 };
  return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
}

describe("camada do topo (com dublês)", () => {
  beforeEach(() => {
    mostrar.mockReset();
    esconder.mockReset();
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: mostrar });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: esconder });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
    vi.stubGlobal("ResizeObserver", ObservadorQuieto);
    vi.stubGlobal("IntersectionObserver", ObservadorQuieto);
    ligarRelogio();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  });

  it("D3. o mouse entra: nada antes de 500 ms; em 500 ms, a dica na camada do topo, aria-hidden, e o botão sem title", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} onClick={() => {}} />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    fireEvent.pointerEnter(botao, mouse);
    esperar(499);
    expect(dica()).toBeNull();
    esperar(1);
    const d = dica();
    expect(d).not.toBeNull();
    expect(mostrar).toHaveBeenCalledTimes(1);
    expect(mostrar.mock.contexts[0]).toBe(d);
    expect(d?.getAttribute("popover")).toBe("manual");
    expect(d?.getAttribute("aria-hidden")).toBe("true");
    expect(d?.textContent).toBe("Fechar");
    expect(d?.classList.contains("flutuante-ancorado")).toBe(true);
    expect(botao.hasAttribute("title")).toBe(false);
    // "cima" e "centro": acima do gatilho, centrada nele.
    expect(d?.getAttribute("data-lado")).toBe("cima");
    expect(d?.style.top).toBe("276px");
    expect(d?.style.left).toBe("376px");
  });

  it("D4. o toque nunca abre", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
    fireEvent.pointerEnter(screen.getByRole("button", { name: "Fechar" }), { pointerType: "touch" });
    esperar(2000);
    expect(dica()).toBeNull();
  });

  it("D5. sair fecha; com a dica aberta, o pointerdown fecha e o foco que vem dele não a reabre", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    fireEvent.pointerEnter(botao, mouse);
    esperar(500);
    expect(dica()).not.toBeNull();
    fireEvent.pointerLeave(botao, mouse);
    expect(dica()).toBeNull();

    fireEvent.pointerEnter(botao, mouse);
    esperar(500);
    expect(dica()).not.toBeNull();
    fireEvent.pointerDown(botao, mouse);
    expect(dica()).toBeNull();
    act(() => botao.focus());
    esperar(1000);
    expect(dica()).toBeNull();
  });

  it("D6. o foco de teclado abre depois da espera; o blur fecha", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    act(() => botao.focus());
    expect(dica()).toBeNull();
    esperar(500);
    expect(dica()).not.toBeNull();
    act(() => botao.blur());
    expect(dica()).toBeNull();
  });

  it("D7. o Esc é da dica primeiro (não chega à borbulha); com uma modal por cima que não a contém, não é", () => {
    const naBorbulha = vi.fn();
    document.addEventListener("keydown", naBorbulha);
    try {
      const { unmount } = render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
      const botao = screen.getByRole("button", { name: "Fechar" });
      act(() => botao.focus());
      esperar(500);
      expect(dica()).not.toBeNull();
      fireEvent.keyDown(botao, { key: "Escape" });
      expect(dica()).toBeNull();
      expect(naBorbulha).not.toHaveBeenCalled();
      unmount();

      render(
        <>
          <BotaoDeIcone rotulo="Excluir" icone={Trash2} />
          <div role="dialog" aria-modal="true" aria-label="Outra">
            outra
          </div>
        </>,
      );
      const outro = screen.getByRole("button", { name: "Excluir" });
      act(() => outro.focus());
      esperar(500);
      expect(dica()).not.toBeNull();
      fireEvent.keyDown(outro, { key: "Escape" });
      expect(dica()).not.toBeNull();
      expect(naBorbulha).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", naBorbulha);
    }
  });

  it("D7b. aberta só pelo ponteiro, com o foco num campo: o Esc fecha a dica e chega ao campo (o cancelar da edição)", () => {
    const aoTeclarNoCampo = vi.fn();
    render(
      <>
        <input aria-label="Editor" onKeyDown={(evento) => aoTeclarNoCampo(evento.key)} />
        <BotaoDeIcone rotulo="Fechar" icone={X} />
      </>,
    );
    const campo = screen.getByRole("textbox", { name: "Editor" });
    act(() => campo.focus());
    fireEvent.pointerEnter(screen.getByRole("button", { name: "Fechar" }), mouse);
    esperar(500);
    expect(dica()).not.toBeNull();
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(aoTeclarNoCampo).toHaveBeenCalledWith("Escape");
    expect(dica()).toBeNull();
  });

  it("D7c. aberta pelo ponteiro, mas com o foco no próprio gatilho: o Esc continua sendo dela primeiro", () => {
    const naBorbulha = vi.fn();
    document.addEventListener("keydown", naBorbulha);
    try {
      render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
      const botao = screen.getByRole("button", { name: "Fechar" });
      // O clique dá o foco sem abrir a dica; sair e voltar com o ponteiro a abre.
      fireEvent.pointerDown(botao, mouse);
      act(() => botao.focus());
      fireEvent.pointerLeave(botao, mouse);
      fireEvent.pointerEnter(botao, mouse);
      esperar(500);
      expect(dica()).not.toBeNull();
      fireEvent.keyDown(botao, { key: "Escape" });
      expect(dica()).toBeNull();
      expect(naBorbulha).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", naBorbulha);
    }
  });

  it("D8. a rolagem de um ancestral fecha", () => {
    render(
      <div data-testid="rolador">
        <BotaoDeIcone rotulo="Fechar" icone={X} />
      </div>,
    );
    fireEvent.pointerEnter(screen.getByRole("button", { name: "Fechar" }), mouse);
    esperar(500);
    expect(dica()).not.toBeNull();
    fireEvent.scroll(screen.getByTestId("rolador"));
    expect(dica()).toBeNull();
  });

  it("D8b. a rolagem de um vizinho (o fio que rola sozinho) não fecha; a da página fecha", () => {
    render(
      <>
        <div data-testid="fio">
          <p>mensagem</p>
        </div>
        <BotaoDeIcone rotulo="Anexar" icone={X} />
      </>,
    );
    const botao = screen.getByRole("button", { name: "Anexar" });
    act(() => botao.focus());
    esperar(500);
    expect(dica()).not.toBeNull();
    fireEvent.scroll(screen.getByTestId("fio"));
    expect(dica()).not.toBeNull();
    expect(document.activeElement).toBe(botao);
    fireEvent.scroll(document);
    expect(dica()).toBeNull();
  });

  it("D9. aquecida: fechar A e entrar em B antes de 500 ms abre B na hora; depois de 500 ms parado, volta a esperar", () => {
    render(
      <>
        <BotaoDeIcone rotulo="Fechar" icone={X} />
        <BotaoDeIcone rotulo="Excluir" icone={Trash2} />
      </>,
    );
    const a = screen.getByRole("button", { name: "Fechar" });
    const b = screen.getByRole("button", { name: "Excluir" });
    fireEvent.pointerEnter(a, mouse);
    esperar(500);
    expect(dica()?.textContent).toBe("Fechar");
    fireEvent.pointerLeave(a, mouse);
    expect(dica()).toBeNull();

    esperar(200);
    fireEvent.pointerEnter(b, mouse);
    expect(dica()?.textContent).toBe("Excluir");
    fireEvent.pointerLeave(b, mouse);
    expect(dica()).toBeNull();

    esperar(500);
    fireEvent.pointerEnter(a, mouse);
    expect(dica()).toBeNull();
    esperar(500);
    expect(dica()?.textContent).toBe("Fechar");
  });

  it("D10. num link com descrição própria: soma a descrição; aberta, mostra a tecla em <kbd>", () => {
    render(
      <Dica texto="Abre a busca" atalho="/">
        <a href="/buscar" aria-describedby="outro">
          Buscar
        </a>
      </Dica>,
    );
    const link = screen.getByRole("link", { name: "Buscar" });
    const [primeiro, segundo] = link.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(primeiro).toBe("outro");
    expect(document.getElementById(segundo ?? "")?.textContent).toBe("Abre a busca");
    fireEvent.pointerEnter(link, mouse);
    esperar(500);
    expect(dica()?.querySelector("kbd")?.textContent).toBe("/");
  });

  it("D11. desligada não abre, e virar falsa com o ponteiro em cima não a abre sozinha", () => {
    function Cena({ desligada }: { readonly desligada: boolean }) {
      return (
        <Dica texto="Mover" desligada={desligada}>
          <button type="button">Mover a Tarefa</button>
        </Dica>
      );
    }
    const { rerender } = render(<Cena desligada />);
    fireEvent.pointerEnter(screen.getByRole("button", { name: "Mover a Tarefa" }), mouse);
    esperar(600);
    expect(dica()).toBeNull();
    rerender(<Cena desligada={false} />);
    esperar(600);
    expect(dica()).toBeNull();
  });

  it("D11b. desligada com a dica aberta: some", () => {
    function Cena() {
      const [desligada, setDesligada] = useState(false);
      return (
        <>
          <Dica texto="Arrastar" desligada={desligada}>
            <button type="button">Cartão</button>
          </Dica>
          <button type="button" onClick={() => setDesligada((atual) => !atual)}>
            Alternar
          </button>
        </>
      );
    }
    render(<Cena />);
    const cartao = screen.getByRole("button", { name: "Cartão" });
    fireEvent.pointerEnter(cartao, mouse);
    esperar(500);
    expect(dica()).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Alternar" }));
    expect(dica()).toBeNull();
  });

  it("D12. do botão para a dica a dica fica; da dica para fora, fecha", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
    const botao = screen.getByRole("button", { name: "Fechar" });
    fireEvent.pointerEnter(botao, mouse);
    esperar(500);
    const d = dica();
    if (!d) throw new Error("a dica não abriu");
    fireEvent.pointerOut(botao, { ...mouse, relatedTarget: d });
    fireEvent.pointerOver(d, { ...mouse, relatedTarget: botao });
    expect(dica()).not.toBeNull();
    fireEvent.pointerOut(d, { ...mouse, relatedTarget: document.body });
    fireEvent.pointerOver(document.body, { ...mouse, relatedTarget: d });
    expect(dica()).toBeNull();
  });

  it("o detalhe aparece numa segunda linha, e vai à descrição junto com o texto", () => {
    render(
      <Dica texto="Mover" detalhe="Somente leitura.">
        <button type="button">Mover a Tarefa</button>
      </Dica>,
    );
    const botao = screen.getByRole("button", { name: "Mover a Tarefa" });
    expect(document.getElementById(botao.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Mover. Somente leitura.");
    fireEvent.pointerEnter(botao, mouse);
    esperar(500);
    expect(dica()?.querySelector(".dica-detalhe")?.textContent).toBe("Somente leitura.");
  });
});

/* ──────────────────────────────────────────────────────────── o botão */

describe("BotaoDeIcone", () => {
  beforeEach(() => ligarRelogio());

  it("D13. link com nome; xs sem alvo de toque; sm com; pressionado, perigo e ref", () => {
    const ref = createRef<HTMLButtonElement>();
    render(
      <>
        <BotaoDeIcone rotulo="Buscar" icone={Search} href="/buscar" />
        <BotaoDeIcone rotulo="Abrir o formulário" icone={Search} href="/f/segredo" externo />
        <BotaoDeIcone rotulo="Criar dentro" icone={X} tamanho="xs" />
        <BotaoDeIcone rotulo="Excluir" icone={Trash2} ref={ref} pressionado perigo />
      </>,
    );
    const link = screen.getByRole("link", { name: "Buscar" });
    expect(link.getAttribute("href")).toBe("/buscar");
    expect(link.classList.contains("btn-icone-nu")).toBe(true);
    const externo = screen.getByRole("link", { name: "Abrir o formulário" });
    expect(externo.getAttribute("target")).toBe("_blank");
    expect(externo.getAttribute("rel")).toBe("noreferrer");

    const xs = screen.getByRole("button", { name: "Criar dentro" });
    expect(xs.classList.contains("btn-icone")).toBe(true);
    expect(xs.classList.contains("btn-icone-nu")).toBe(true);
    expect(xs.classList.contains("btn-icone-xs")).toBe(true);
    expect(xs.classList.contains("alvo-toque")).toBe(false);

    const sm = screen.getByRole("button", { name: "Excluir" });
    expect(sm.classList.contains("alvo-toque")).toBe(true);
    expect(sm.getAttribute("aria-pressed")).toBe("true");
    expect(sm.getAttribute("data-perigo")).toBe("true");
    expect(sm.getAttribute("type")).toBe("button");
    expect(ref.current).toBe(sm);
    // Só o ícone: nenhum texto solto ao lado dele.
    expect(sm.childNodes).toHaveLength(1);
    expect(sm.firstElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("o invólucro não tem caixa nem papel: display contents e role none", () => {
    render(<BotaoDeIcone rotulo="Fechar" icone={X} />);
    const envoltorio = screen.getByRole("button", { name: "Fechar" }).parentElement;
    expect(envoltorio?.classList.contains("contents")).toBe(true);
    expect(envoltorio?.getAttribute("role")).toBe("none");
  });

  it("D14. teclas vira aria-keyshortcuts no botão e no link; sem teclas, nada", () => {
    render(
      <>
        <BotaoDeIcone rotulo="Buscar" icone={Search} atalho="/" teclas="/" onClick={() => {}} />
        <BotaoDeIcone rotulo="Abrir a busca" icone={Search} href="/buscar" atalho="Ctrl K" teclas="Control+K" />
        <BotaoDeIcone rotulo="Abrir o formulário" icone={Search} href="/f/segredo" externo teclas="Control+F" />
        <BotaoDeIcone rotulo="Fechar" icone={X} />
      </>,
    );
    expect(screen.getByRole("button", { name: "Buscar" }).getAttribute("aria-keyshortcuts")).toBe("/");
    expect(screen.getByRole("link", { name: "Abrir a busca" }).getAttribute("aria-keyshortcuts")).toBe("Control+K");
    expect(screen.getByRole("link", { name: "Abrir o formulário" }).getAttribute("aria-keyshortcuts")).toBe("Control+F");
    expect(screen.getByRole("button", { name: "Fechar" }).hasAttribute("aria-keyshortcuts")).toBe(false);
  });

  it("D14b. Terceira passada · P3-3 (U-095): o link chama aoNavegar no clique (o onNavigate do Link); sem a prop, nada muda", () => {
    const aoNavegar = vi.fn();
    render(
      <>
        <BotaoDeIcone rotulo="Configurações" icone={Search} href="/configuracoes" aoNavegar={aoNavegar} />
        <BotaoDeIcone rotulo="Buscar" icone={Search} href="/buscar" />
      </>,
    );
    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.getAttribute("href")).toBe("/configuracoes");
    expect(configuracoes.classList.contains("btn-icone-nu")).toBe(true);
    fireEvent.click(configuracoes);
    expect(aoNavegar).toHaveBeenCalledTimes(1);
    // O link sem a prop é o de sempre: o mesmo nome, o mesmo destino e o mesmo desenho.
    const buscar = screen.getByRole("link", { name: "Buscar" });
    expect(buscar.getAttribute("href")).toBe("/buscar");
    expect(buscar.classList.contains("btn-icone-nu")).toBe(true);
  });
});

/* ─────────────────────────────────────────── a descrição chega ao gatilho */

describe("a descrição chega ao gatilho", () => {
  beforeEach(() => ligarRelogio());
  afterEach(() => vi.restoreAllMocks());

  it("D15. em volta de um Button do sistema: o <button> recebe a descrição; desligado, soma o motivo dele", () => {
    const { unmount } = render(
      <Dica texto="Envia a Mensagem" atalho="Ctrl Enter">
        <Button onClick={() => {}}>Enviar</Button>
      </Dica>,
    );
    const enviar = screen.getByRole("button", { name: "Enviar" });
    expect(document.getElementById(enviar.getAttribute("aria-describedby") ?? "")?.textContent).toBe("Envia a Mensagem");
    unmount();

    render(
      <Dica texto="Envia a Mensagem">
        <Button onClick={() => {}} disabled disabledReason="Escreva a Mensagem primeiro.">
          Enviar
        </Button>
      </Dica>,
    );
    const ids = screen.getByRole("button", { name: "Enviar" }).getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(ids).toHaveLength(2);
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual(["Envia a Mensagem", "Escreva a Mensagem primeiro."]);
  });

  it("D15b. em volta de um BotaoLink (interno e externo): o <a> recebe a descrição", () => {
    render(
      <>
        <Dica texto="Abre a lista de Negócios">
          <BotaoLink href="/crm/negocios">Negócios</BotaoLink>
        </Dica>
        <Dica texto="Abre o formulário noutra aba">
          <BotaoLink href="/f/segredo" externo>
            Abrir formulário
          </BotaoLink>
        </Dica>
      </>,
    );
    const descricaoDe = (nome: string) => document.getElementById(screen.getByRole("link", { name: nome }).getAttribute("aria-describedby") ?? "")?.textContent;
    expect(descricaoDe("Negócios")).toBe("Abre a lista de Negócios");
    expect(descricaoDe("Abrir formulário")).toBe("Abre o formulário noutra aba");
  });

  it("D16. um filho que engole o aria-describedby: a Dica avisa no console, uma vez só", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    function Engole({ children }: { readonly children: string; readonly "aria-describedby"?: string }) {
      return <button type="button">{children}</button>;
    }
    const { rerender } = render(
      <Dica texto="Envia a Mensagem">
        <Engole>Enviar</Engole>
      </Dica>,
    );
    expect(screen.getByRole("button", { name: "Enviar" }).hasAttribute("aria-describedby")).toBe(false);
    expect(aviso).toHaveBeenCalledTimes(1);
    expect(String(aviso.mock.calls[0]?.[0])).toContain("Envia a Mensagem");
    rerender(
      <Dica texto="Envia a Mensagem">
        <Engole>Enviar agora</Engole>
      </Dica>,
    );
    expect(aviso).toHaveBeenCalledTimes(1);
  });

  it("D17. quem repassa não dispara o aviso; com textoEhONome e sem detalhe não há descrição a conferir", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <>
        <Dica texto="Abre a busca">
          <a href="/buscar">Buscar</a>
        </Dica>
        <BotaoDeIcone rotulo="Fechar" icone={X} />
      </>,
    );
    expect(aviso).not.toHaveBeenCalled();
  });
});

/* ── Segunda passada · G5 (U-217): o "Ampliar" do SidePanel diz o efeito ─────────────────────────── */

describe("SidePanel: Ampliar e Restaurar o tamanho", () => {
  /** O texto que o leitor de tela ouve como descrição do controle. */
  const descricaoDe = (el: HTMLElement) =>
    (el.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");

  it("D18. o ícone que só amplia o popup se chama Ampliar, a Dica diz o efeito, e o nome muda com o estado (sem aria-pressed)", () => {
    render(
      <SidePanel open title="Conta" onClose={() => {}}>
        <p>Conteúdo</p>
      </SidePanel>,
    );
    expect(screen.queryByRole("button", { name: "Tela cheia" })).toBeNull();
    const ampliar = screen.getByRole("button", { name: "Ampliar" });
    expect(ampliar.hasAttribute("aria-pressed")).toBe(false);
    expect(descricaoDe(ampliar)).toContain("Ocupa a janela inteira, sem sair daqui.");
    fireEvent.click(ampliar);
    const restaurar = screen.getByRole("button", { name: "Restaurar o tamanho" });
    expect(descricaoDe(restaurar)).toContain("Volta ao tamanho do popup.");
  });
});

/*
 * ── Segunda passada · G5 (U-217): o foco que abre o SidePanel não cai no cabeçalho ─────────────────
 * O "Ampliar" tem Dica, e a Dica abre com o foco que não vem de um clique. Se o foco inicial caísse nele
 * (o primeiro focável que não é o "Fechar"), o balão aparecia sozinho meio segundo depois de abrir, e o
 * primeiro Esc fechava só o balão. Os controles do cabeçalho levam `data-sem-foco-inicial`.
 */

describe("SidePanel: o foco inicial não cai no cabeçalho", () => {
  it("D19. sem campo nem outro focável, o foco vai à raiz do popup, e não ao Ampliar nem ao Fechar", () => {
    render(
      <SidePanel open title="Detalhes técnicos" onClose={() => {}}>
        <p>Campos técnicos</p>
      </SidePanel>,
    );
    const ampliar = screen.getByRole("button", { name: "Ampliar" });
    expect(document.activeElement).not.toBe(ampliar);
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Fechar" }));
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Detalhes técnicos" }));
  });

  it("D19b. com um botão no conteúdo, o foco vai a ele; com um campo, ao campo (o de sempre)", () => {
    const { unmount } = render(
      <SidePanel open title="Conta" onClose={() => {}}>
        <button type="button">Copiar</button>
      </SidePanel>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Copiar" }));
    unmount();
    render(
      <SidePanel open title="Conta" onClose={() => {}}>
        <button type="button">Copiar</button>
        <input aria-label="Valor" />
      </SidePanel>,
    );
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Valor" }));
  });

  it("D19c. o cabeçalho continua no caminho do teclado: da raiz, o Tab vai ao Ampliar", () => {
    render(
      <SidePanel open title="Conta" onClose={() => {}}>
        <p>Conta não encontrada.</p>
      </SidePanel>,
    );
    const dialogo = screen.getByRole("dialog", { name: "Conta" });
    expect(document.activeElement).toBe(dialogo);
    fireEvent.keyDown(dialogo, { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ampliar" }));
  });

  it("D19d. o diálogo que não marca nada fica como era: o ConfirmDialog sem campo foca o Cancelar", () => {
    render(<ConfirmDialog open title="Enviar à lixeira?" description="Dá para restaurar." onConfirm={() => {}} onCancel={() => {}} />);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
  });
});

describe("SidePanel com a camada do topo (com dublês): abrir não abre a Dica do Ampliar", () => {
  beforeEach(() => {
    mostrar.mockReset();
    esconder.mockReset();
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: mostrar });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: esconder });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
    vi.stubGlobal("ResizeObserver", ObservadorQuieto);
    vi.stubGlobal("IntersectionObserver", ObservadorQuieto);
    ligarRelogio();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  });

  it("D20. aberto sem campo: nenhum balão depois da espera, e o primeiro Esc fecha o popup", () => {
    const aoFechar = vi.fn();
    render(
      <SidePanel open title="Conta" onClose={aoFechar}>
        <p>Conta não encontrada.</p>
      </SidePanel>,
    );
    esperar(600);
    expect(dica()).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });

  it("D20b. o Tab que chega ao Ampliar é de quem quer a Dica: ela abre depois da espera", () => {
    render(
      <SidePanel open title="Conta" onClose={() => {}}>
        <p>Conta não encontrada.</p>
      </SidePanel>,
    );
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Conta" }), { key: "Tab" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ampliar" }));
    esperar(500);
    expect(dica()?.textContent).toContain("Ocupa a janela inteira, sem sair daqui.");
  });
});

/*
 * Fechamento · Frente B (o risco do G5): o primeiro focável de um diálogo que tem Dica (um BotaoDeIcone no corpo)
 * recebia o foco ao abrir; depois da espera o balão abria sozinho e o primeiro Esc fechava só ele. O `useModal`
 * passou a pular o gatilho de Dica (o invólucro `[data-dica]`) como pula o `data-sem-foco-inicial`.
 */
describe("o foco inicial de um diálogo não cai num gatilho de Dica (camada do topo, com dublês)", () => {
  beforeEach(() => {
    mostrar.mockReset();
    esconder.mockReset();
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: mostrar });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: esconder });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
    vi.stubGlobal("ResizeObserver", ObservadorQuieto);
    vi.stubGlobal("IntersectionObserver", ObservadorQuieto);
    ligarRelogio();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  });

  it("D22. ConfirmDialog sem campo, com um BotaoDeIcone no corpo: o foco vai ao Cancelar, nenhum balão depois da espera, e o primeiro Esc fecha o diálogo", () => {
    const aoCancelar = vi.fn();
    render(
      <ConfirmDialog modo="formulario" open title="Compartilhar" description="O link do formulário." onConfirm={() => {}} onCancel={aoCancelar}>
        <BotaoDeIcone rotulo="Copiar link" icone={Copy} onClick={() => {}} />
      </ConfirmDialog>,
    );
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancelar" }));
    esperar(600);
    expect(dica()).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(aoCancelar).toHaveBeenCalledTimes(1);
  });

  it("D22b. SidePanel sem campo, com só um BotaoDeIcone no corpo: o foco vai à raiz, nenhum balão, e o primeiro Esc fecha o popup", () => {
    const aoFechar = vi.fn();
    render(
      <SidePanel open title="Detalhes técnicos" onClose={aoFechar}>
        <BotaoDeIcone rotulo="Copiar o identificador" icone={Copy} onClick={() => {}} />
      </SidePanel>,
    );
    expect(document.activeElement).toBe(screen.getByRole("dialog", { name: "Detalhes técnicos" }));
    esperar(600);
    expect(dica()).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(aoFechar).toHaveBeenCalledTimes(1);
  });

  it("D22c. o campo continua na frente, e o Tab que chega ao BotaoDeIcone abre a Dica dele", () => {
    render(
      <ConfirmDialog modo="formulario" open title="Renomear" description="O nome novo." onConfirm={() => {}} onCancel={() => {}}>
        <BotaoDeIcone rotulo="Copiar o nome" icone={Copy} onClick={() => {}} />
        <input aria-label="Nome" />
      </ConfirmDialog>,
    );
    const campo = screen.getByRole("textbox", { name: "Nome" });
    expect(document.activeElement).toBe(campo);
    const copiar = screen.getByRole("button", { name: "Copiar o nome" });
    act(() => copiar.focus());
    esperar(500);
    expect(dica()?.textContent).toBe("Copiar o nome");
  });
});

/* ── Segunda passada · G5 (U-264): o texto que já fecha com ponto não ganha outro ───────────────────── */

describe("a descrição junta o texto e o detalhe numa frase só", () => {
  const descricaoDoBotao = (nome: string) =>
    document.getElementById(screen.getByRole("button", { name: nome }).getAttribute("aria-describedby") ?? "")?.textContent;

  it("D21. texto com ponto final: um espaço antes do detalhe, sem o ponto duplo", () => {
    render(
      <Dica texto="Volta com as Tarefas que foram à lixeira junto com ele." detalhe="Não se elimina daqui.">
        <button type="button">Restaurar</button>
      </Dica>,
    );
    expect(descricaoDoBotao("Restaurar")).toBe("Volta com as Tarefas que foram à lixeira junto com ele. Não se elimina daqui.");
  });

  it("D21b. texto sem pontuação no fim: o ponto de sempre entre os dois", () => {
    render(
      <Dica texto="Mover" detalhe="Somente leitura.">
        <button type="button">Mover</button>
      </Dica>,
    );
    expect(descricaoDoBotao("Mover")).toBe("Mover. Somente leitura.");
  });

  it("D21c. juntarFrases: interrogação, reticências e dois-pontos também fecham a frase", () => {
    expect(juntarFrases("Restaurar?", "Volta como estava.")).toBe("Restaurar? Volta como estava.");
    expect(juntarFrases("Restaurando…", "Espere.")).toBe("Restaurando… Espere.");
    expect(juntarFrases("Atenção:", "não tem volta.")).toBe("Atenção: não tem volta.");
    expect(juntarFrases("Fechar", "Esc")).toBe("Fechar. Esc");
  });
});
