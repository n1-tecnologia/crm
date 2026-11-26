// @vitest-environment jsdom
/**
 * Segunda passada (U-047, U-057) — o balão do robô e a caixa do assistente como a
 * pessoa os usa: a resposta já dita traz as Tarefas e as telas citadas como links,
 * as perguntas sugeridas viram botões (fora do `log`, que as anunciaria como parte
 * da resposta), enviar pelo botão devolve o foco ao campo, e o microfone da caixa
 * diz que é o mesmo do botão grande do palco.
 *
 * O assistente é um dublê com o mesmo formato do de verdade (`useAssistenteDoRobo`):
 * aqui o que se prova é a tela, não o microfone nem a voz.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BalaoDoRobo } from "./balao-do-robo";
import { CaixaDoAssistente } from "./caixa-do-assistente";
import { PERGUNTAS_SUGERIDAS, responderComLigacoes, type Panorama } from "./respostas-do-robo";
import type { AssistenteDoRobo, RespostaDoRobo } from "./use-assistente-do-robo";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => cleanup());

const PANORAMA: Panorama = {
  nome: "Thiago",
  tarefas: {
    abertas: 136,
    vencidas: 86,
    urgentes: [
      { titulo: "2ª Parcela", href: "/estrutura/listas/lst_a?tarefa=tsk_1" },
      { titulo: "Contabilidade", href: "/estrutura/listas/lst_a?tarefa=tsk_2" },
    ],
  },
  notificacoes: { total: 0, mencoes: 0, aprovacoes: 0, conversas: 0, vencidas: 0 },
  contatos: { total: 0, recentes: [] },
  negocios: { abertos: 0, valorPonderado: null },
  conversas: { abertas: 0, minhas: 0 },
};

/** A resposta guardada como o assistente a guarda: o texto corrido, as partes e as sugestões. */
function guardada(id: number, pergunta: string): RespostaDoRobo {
  const r = responderComLigacoes(pergunta, PANORAMA);
  return { id, pergunta, texto: r.texto, partes: r.partes, ...(r.sugestoes.length > 0 ? { sugestoes: r.sugestoes } : {}) };
}

function assistente(sobre: Partial<AssistenteDoRobo> = {}): AssistenteDoRobo {
  return {
    microfone: "desligado",
    microfoneLigado: false,
    simulacao: null,
    conversando: false,
    alternarMicrofone: vi.fn(),
    desligarMicrofone: vi.fn(),
    respondendo: false,
    perguntar: vi.fn(() => true),
    modo: { silenciado: true, legenda: false },
    mostrarTexto: true,
    alternarSilencio: vi.fn(),
    alternarLegenda: vi.fn(),
    respostas: [],
    lerEntrada: () => 0,
    lerBoca: () => 0,
    lerFala: () => null,
    ...sobre,
  } as unknown as AssistenteDoRobo;
}

/** O balão nasce recolhido com as respostas que já havia (só o ícone): abre pelo botão dele. */
function abrirOBalao(): void {
  fireEvent.click(screen.getByRole("button", { name: /^Mostrar as respostas do robô/ }));
}

describe("o balão do robô (U-047)", () => {
  it("a resposta já dita cita as Tarefas e Minhas Tarefas como links, e diz que as citadas são exemplos", () => {
    render(<BalaoDoRobo assistente={assistente({ respostas: [guardada(1, "quantas tarefas vencidas eu tenho?")] })} />);
    abrirOBalao();
    const log = screen.getByRole("log", { name: "Respostas desta sessão" });
    expect(log.textContent).toContain("86 vencidas, entre elas: 2ª Parcela e Contabilidade.");
    expect(within(log).getByRole("link", { name: "2ª Parcela" }).getAttribute("href")).toBe("/estrutura/listas/lst_a?tarefa=tsk_1");
    expect(within(log).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("href")).toBe("/estrutura/tarefas?recorte=vencidas");
  });

  it("as perguntas sugeridas são botões fora do log, e tocar uma pergunta e devolve o foco ao campo do chat", () => {
    const perguntar = vi.fn(() => true);
    const campo = document.createElement("input");
    document.body.appendChild(campo);
    render(<BalaoDoRobo assistente={assistente({ perguntar, respostas: [guardada(1, "qual a capital da França?")] })} focoAoFechar={() => campo} />);
    abrirOBalao();
    const grupo = screen.getByRole("group", { name: "Perguntas sugeridas" });
    expect(screen.getByRole("log").contains(grupo)).toBe(false);
    expect(within(grupo).getAllByRole("button").map((b) => b.textContent)).toEqual([...PERGUNTAS_SUGERIDAS]);
    fireEvent.click(within(grupo).getByRole("button", { name: PERGUNTAS_SUGERIDAS[0] }));
    expect(perguntar).toHaveBeenCalledWith(PERGUNTAS_SUGERIDAS[0]);
    expect(document.activeElement).toBe(campo);
    campo.remove();
  });

  it("só a última resposta oferece as sugestões, e as frases não têm travessão", () => {
    render(<BalaoDoRobo assistente={assistente({ respostas: [guardada(1, "oi"), guardada(2, "quantas tarefas vencidas eu tenho?")] })} />);
    abrirOBalao();
    expect(screen.queryByRole("group", { name: "Perguntas sugeridas" })).toBeNull();
    expect(screen.getByRole("log").textContent).not.toContain("—");
  });
});

/** O nó (ou um ancestral dele) está fora da leitura (`aria-hidden="true"`). */
function foraDaLeitura(no: Node | null): boolean {
  for (let atual = no; atual; atual = atual.parentNode) {
    if (atual instanceof Element && atual.getAttribute("aria-hidden") === "true") return true;
  }
  return false;
}

/** O texto que o leitor de tela recebe de um nó: o dele e o dos filhos, sem as partes `aria-hidden`. */
function textoLido(no: Node): string {
  if (no instanceof Element) return no.getAttribute("aria-hidden") === "true" ? "" : [...no.childNodes].map(textoLido).join("");
  return no.nodeType === Node.TEXT_NODE ? (no.textContent ?? "") : "";
}

describe("o balão do robô e o leitor de tela (revisão do U-047)", () => {
  it("a resposta entra no `log` uma vez só: a fala letra a letra fica fora da leitura, e a resposta com os links é o mesmo nó durante e depois da fala", () => {
    // Os quadros da legenda, passados à mão: a fala vem de `lerFala`, que o teste controla.
    const quadros = new Map<number, FrameRequestCallback>();
    let proximo = 0;
    vi.stubGlobal("requestAnimationFrame", (passo: FrameRequestCallback) => {
      proximo += 1;
      quadros.set(proximo, passo);
      return proximo;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => quadros.delete(id));
    const passarQuadro = () =>
      act(() => {
        const agora = [...quadros.values()];
        quadros.clear();
        for (const passo of agora) passo(0);
      });
    try {
      let fala: { readonly id: number; readonly fracao: number } | null = null;
      const lerFala = () => fala;
      const antiga = guardada(1, "oi");
      const nova = guardada(2, "quantas tarefas vencidas eu tenho?");
      const tela = render(<BalaoDoRobo assistente={assistente({ respostas: [antiga], lerFala })} />);
      // Recolhido, o `log` já existe (escondido): a troca nova entra nele e o abre.
      const log = document.querySelector<HTMLElement>('[role="log"]');
      if (!log) throw new Error("sem o log do balão");
      const observador = new MutationObserver(() => undefined);
      observador.observe(log, { childList: true, subtree: true });

      fala = { id: 2, fracao: 0.2 };
      tela.rerender(<BalaoDoRobo assistente={assistente({ respostas: [antiga, nova], respondendo: true, lerFala })} />);
      passarQuadro();
      expect(log.querySelector("[data-em-curso]")).not.toBeNull();
      // Durante a fala, os links da resposta existem para o leitor de tela, fora do Tab (o texto não se vê ainda).
      const durante = within(log).getAllByRole("link");
      expect(durante.length).toBeGreaterThan(0);
      for (const link of durante) expect(link.getAttribute("tabindex")).toBe("-1");
      fala = { id: 2, fracao: 0.7 };
      passarQuadro();

      fala = null;
      tela.rerender(<BalaoDoRobo assistente={assistente({ respostas: [antiga, nova], respondendo: false, lerFala })} />);
      expect(log.querySelector("[data-em-curso]")).toBeNull();
      const registros = observador.takeRecords();
      observador.disconnect();

      // O que entrou na região viva, como o leitor de tela o recebe: a resposta, UMA vez (antes eram três).
      const lido = registros
        .flatMap((registro) => [...registro.addedNodes])
        .filter((no) => !foraDaLeitura(no.parentNode))
        .map(textoLido)
        .join("\n");
      const trecho = "Você tem 136 Tarefas abertas";
      expect(lido.split(trecho).length - 1).toBe(1);
      // Dita, a resposta é a de sempre: os links voltam ao Tab.
      for (const link of within(log).getAllByRole("link")) expect(link.hasAttribute("tabindex")).toBe(false);
      expect(within(log).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("href")).toBe("/estrutura/tarefas?recorte=vencidas");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("a caixa do assistente (U-047, U-057)", () => {
  it("enviar pelo botão esvazia o campo e devolve o foco a ele", () => {
    const perguntar = vi.fn(() => true);
    render(<CaixaDoAssistente assistente={assistente({ perguntar })} />);
    const campo = screen.getByRole("textbox", { name: "Pergunte ao robô" }) as HTMLInputElement;
    fireEvent.change(campo, { target: { value: "quantas tarefas?" } });
    const enviar = screen.getByRole("button", { name: "Enviar a pergunta" });
    enviar.focus();
    fireEvent.click(enviar);
    expect(perguntar).toHaveBeenCalledWith("quantas tarefas?");
    expect(campo.value).toBe("");
    expect(document.activeElement).toBe(campo);
  });

  it("o microfone da caixa tem o nome do botão grande e a dica diz que é o mesmo microfone", () => {
    render(<CaixaDoAssistente assistente={assistente()} />);
    const microfone = screen.getByRole("button", { name: "Falar com o robô" });
    expect(microfone.getAttribute("title")).toBe("Falar com o robô: o mesmo microfone do botão grande do palco.");
  });
});

/* ── Terceira passada · P3-2 ─────────────────────────────────────────────────────────────────────────────────── */

describe("o log do balão é uma caixa com a lista dentro (Terceira passada · P3-2, r2-trabalho-1-1-03)", () => {
  it("o log é o `div` que rola, e as trocas são os itens de uma lista sem papel dentro dele", () => {
    render(<BalaoDoRobo assistente={assistente({ respostas: [guardada(1, "oi"), guardada(2, "quantas tarefas vencidas eu tenho?")] })} />);
    abrirOBalao();
    const log = screen.getByRole("log", { name: "Respostas desta sessão" });
    // Era um `ol` com `role="log"`: o papel apagava a lista, e cada `li` ficava órfão para o leitor de tela.
    expect(log.tagName).toBe("DIV");
    expect(log.getAttribute("aria-live")).toBe("polite");
    expect(log.tabIndex).toBe(0);
    const lista = within(log).getByRole("list");
    expect(lista.tagName).toBe("OL");
    expect(lista.hasAttribute("role")).toBe(false);
    expect(within(lista).getAllByRole("listitem")).toHaveLength(2);
    // O "Recolher" continua apontando a caixa que rola.
    expect(screen.getByRole("button", { name: "Recolher as respostas do robô" }).getAttribute("aria-controls")).toBe(log.id);
  });
});

describe("a resposta nova inteira à vista (Terceira passada · P3-2, r2-trabalho-1-1-02)", () => {
  /** Os quadros da legenda passados à mão, como no caso da revisão do U-047. */
  function quadrosAMao(): () => void {
    const quadros = new Map<number, FrameRequestCallback>();
    let proximo = 0;
    vi.stubGlobal("requestAnimationFrame", (passo: FrameRequestCallback) => {
      proximo += 1;
      quadros.set(proximo, passo);
      return proximo;
    });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => quadros.delete(id));
    return () =>
      act(() => {
        const agora = [...quadros.values()];
        quadros.clear();
        for (const passo of agora) passo(0);
      });
  }

  /**
   * A caixa que rola, com altura de verdade: 500 px de conteúdo numa caixa de 200, que perde 40 px quando os chips
   * das sugestões entram embaixo dela (o balão tem altura máxima, e a lista é quem encolhe).
   */
  function medirOLog(log: HTMLElement, caixa: () => number = () => (document.querySelector(".balao-do-robo-sugestoes") ? 160 : 200)) {
    Object.defineProperty(log, "scrollHeight", { configurable: true, get: () => 500 });
    Object.defineProperty(log, "clientHeight", { configurable: true, get: caixa });
  }

  /** A fala da última resposta em curso; o balão aberto; a pessoa no ponto da lista que o caso pede. */
  function falando(rolagem: number) {
    const passarQuadro = quadrosAMao();
    const resposta = guardada(1, "qual a capital da França?");
    expect(resposta.sugestoes?.length ?? 0).toBeGreaterThan(0);
    let fala: { readonly id: number; readonly fracao: number } | null = { id: 1, fracao: 0.6 };
    const lerFala = () => fala;
    const tela = render(<BalaoDoRobo assistente={assistente({ respostas: [resposta], respondendo: true, lerFala })} />);
    abrirOBalao();
    passarQuadro();
    // Durante a fala, nada de chips.
    expect(screen.queryByRole("group", { name: "Perguntas sugeridas" })).toBeNull();
    const log = screen.getByRole("log", { name: "Respostas desta sessão" });
    medirOLog(log);
    log.scrollTop = rolagem;
    fireEvent.scroll(log);
    const acabarAFala = () => {
      fala = null;
      tela.rerender(<BalaoDoRobo assistente={assistente({ respostas: [resposta], respondendo: false, lerFala })} />);
    };
    return { log, acabarAFala };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("quem estava no fim continua no fim quando a fala acaba e os chips entram (a última linha não fica cortada)", () => {
    // 300 de 500 numa caixa de 200: no fim. Com os chips a caixa cai a 160 e a última linha ficava 40 px abaixo da borda.
    const { log, acabarAFala } = falando(300);
    acabarAFala();
    expect(screen.getByRole("group", { name: "Perguntas sugeridas" })).toBeTruthy();
    expect(log.scrollTop).toBe(500);
  });

  it("quem rolou para reler uma resposta antiga fica onde está quando os chips entram", () => {
    const { log, acabarAFala } = falando(50);
    acabarAFala();
    expect(screen.getByRole("group", { name: "Perguntas sugeridas" })).toBeTruthy();
    expect(log.scrollTop).toBe(50);
  });

  it("o balão que encolhe ao seguir a cabeça leva ao fim quem estava lá (ResizeObserver), e não quem rolou para cima", () => {
    const observadores: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(readonly avisar: () => void) {
          observadores.push(avisar);
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    let caixa = 200;
    render(<BalaoDoRobo assistente={assistente({ respostas: [guardada(1, "quantas tarefas vencidas eu tenho?")] })} />);
    abrirOBalao();
    const log = screen.getByRole("log", { name: "Respostas desta sessão" });
    medirOLog(log, () => caixa);
    log.scrollTop = 300;
    fireEvent.scroll(log);
    expect(observadores.length).toBeGreaterThan(0);

    // A cabeça subiu: a altura máxima do balão caiu e a caixa que rola encolheu 60 px.
    caixa = 140;
    act(() => {
      for (const avisar of observadores) avisar();
    });
    expect(log.scrollTop).toBe(500);

    // Agora a pessoa rola para cima, e a caixa muda de novo: ela fica onde está.
    log.scrollTop = 100;
    fireEvent.scroll(log);
    caixa = 120;
    act(() => {
      for (const avisar of observadores) avisar();
    });
    expect(log.scrollTop).toBe(100);
  });
});
