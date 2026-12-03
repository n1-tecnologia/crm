// @vitest-environment jsdom
/**
 * WP2 — o robô flutuante SAI DA FRENTE: com um controle sob ele (o "⋯" de uma
 * linha, o "Mostrar mais") ou um diálogo aberto, ele esmaece e deixa de
 * receber o clique (`data-sai-da-frente`), e volta quando o canto fica livre.
 * O jsdom não tem `elementsFromPoint` nem `ResizeObserver`: a pilha sob o
 * ponto é um dublê que o teste controla.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { diaCivilNoFuso } from "@n1/dominio/recortes-de-tarefas";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { LinhaDoTempo } from "@/features/estrutura/planning-views";
import { CHEGOU, RoboFlutuante, SAI_DA_FRENTE, controleSob, pontosDoCirculo } from "./robo-flutuante";

vi.mock("next/navigation", () => ({
  usePathname: () => "/notificacoes",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("pontosDoCirculo", () => {
  it("o centro, oito no anel de 70% e quatro perto da borda, todos dentro do círculo", () => {
    const pontos = pontosDoCirculo(100, 100, 28);
    expect(pontos).toHaveLength(13);
    expect(pontos[0]).toEqual([100, 100]);
    for (const [x, y] of pontos) expect(Math.hypot(x - 100, y - 100)).toBeLessThanOrEqual(28);
  });
});

describe("controleSob", () => {
  function cena(html: string) {
    document.body.innerHTML = `<a id="robo" href="/"><img id="rosto" alt="" /></a><main>${html}</main>`;
    return { robo: document.getElementById("robo")!, rosto: document.getElementById("rosto")! };
  }

  it("um botão logo abaixo do robô conta", () => {
    const { robo, rosto } = cena(`<button id="mais">⋯</button>`);
    const mais = document.getElementById("mais")!;
    expect(controleSob(robo, [[0, 0]], () => [rosto, robo, mais, document.body])).toBe(true);
  });

  it("um texto dentro de um link (a linha inteira das Notificações) conta pelo ancestral", () => {
    const { robo, rosto } = cena(`<a id="linha" href="/x"><span id="selo">Vencida</span></a>`);
    expect(controleSob(robo, [[0, 0]], () => [rosto, robo, document.getElementById("selo")!])).toBe(true);
  });

  it("texto solto e o fundo da tela não contam", () => {
    const { robo, rosto } = cena(`<p id="texto">Um parágrafo</p>`);
    const texto = document.getElementById("texto")!;
    expect(controleSob(robo, [[0, 0], [1, 1]], (x) => (x === 0 ? [rosto, robo, texto] : [rosto, robo, document.querySelector("main")!]))).toBe(false);
  });

  it("basta um ponto: o '⋯' que entra só pela borda do círculo", () => {
    const { robo, rosto } = cena(`<p id="texto">a</p><button id="mais">⋯</button>`);
    const texto = document.getElementById("texto")!;
    const mais = document.getElementById("mais")!;
    expect(controleSob(robo, [[0, 0], [5, 5]], (x) => (x === 5 ? [rosto, robo, mais] : [rosto, robo, texto]))).toBe(true);
  });

  // Terceira passada · P3-2 (U-001, decisão do dono): o dado tabular conta como controle.
  it("U-001: a célula de uma linha de tabela conta (a linha abre o registro e guarda as ações do hover)", () => {
    const { robo, rosto } = cena(`<table><tbody><tr><td><span id="celula">Konq Intermediações</span></td></tr></tbody></table>`);
    expect(controleSob(robo, [[0, 0]], () => [rosto, robo, document.getElementById("celula")!])).toBe(true);
  });

  it("U-001: um nó dentro de uma grade de dados (`data-grade-de-dados`) conta; o cabeçalho da tabela, não", () => {
    const { robo, rosto } = cena(
      `<div data-grade-de-dados=""><div id="barra" tabindex="-1">Barra que não se move</div></div><table><thead><tr><th id="coluna">Empresa</th></tr></thead></table>`,
    );
    expect(controleSob(robo, [[0, 0]], () => [rosto, robo, document.getElementById("barra")!])).toBe(true);
    expect(controleSob(robo, [[0, 0]], () => [rosto, robo, document.getElementById("coluna")!])).toBe(false);
  });
});

describe("U-001 — a Linha do tempo é uma grade de dados (Terceira passada · P3-2)", () => {
  const TRANSPORTE: Transporte = {
    gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
    hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  };

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("a área das barras declara `data-grade-de-dados`, e a barra que não se move (sem papel nem Tab) tira o robô da frente", async () => {
    const state = buildSeed();
    const tarefa = state.tasks.find((t) => t.lifecycle === "ativo" && t.parentTaskId === undefined)!;
    tarefa.startDate = undefined;
    tarefa.dueDate = { form: "civilDay", value: diaCivilNoFuso(new Date(), state.workspace.locale.timezone) };
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          <LinhaDoTempo state={state} tasks={[tarefa]} openTask={() => {}} editavel={false} report={() => {}} />
        </StoreProvider>,
      );
    });
    const barra = screen.getByTitle(new RegExp(`^${tarefa.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}:`));
    // Fora da edição a barra não é controle: sem papel e fora do Tab. Só a grade a faz contar.
    expect(barra.getAttribute("role")).toBeNull();
    expect(barra.tabIndex).toBe(-1);
    expect(barra.closest("[data-grade-de-dados]")).not.toBeNull();
    const robo = document.createElement("a");
    robo.href = "/";
    document.body.appendChild(robo);
    expect(controleSob(robo, [[0, 0]], () => [robo, barra])).toBe(true);
    robo.remove();
  });
});

describe("RoboFlutuante — sai da frente", () => {
  let pilha: () => Element[];

  beforeEach(() => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    document.body.innerHTML = "";
    pilha = () => [];
    // A pilha sob qualquer ponto é a que o caso define (o jsdom não desenha).
    Object.defineProperty(document, "elementsFromPoint", { configurable: true, value: () => pilha() });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(document, "elementsFromPoint");
  });

  function montar() {
    const main = document.createElement("main");
    main.innerHTML = `<button id="mais">⋯</button><p id="texto">Texto</p>`;
    document.body.appendChild(main);
    render(<RoboFlutuante />);
    const robo = screen.getByRole("link", { name: "Voltar ao Início" });
    return { robo, mais: document.getElementById("mais")!, texto: document.getElementById("texto")!, main };
  }

  it("com um controle por baixo, esmaece e larga o clique; com o canto livre de novo (rolou), volta", async () => {
    const { robo, mais, texto } = montar();
    const rosto = robo.querySelector("img")!;
    pilha = () => [rosto, robo, mais];
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(true));

    pilha = () => [rosto, robo, texto];
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(false));
  });

  it("U-001: com uma linha de tabela por baixo (a lente financeira, a Tabela), sai da frente; rolada a lista até a reserva, volta", async () => {
    // Terceira passada · P3-2: na r2, em Contas a pagar, ele cobria o ⋯ e as ações rápidas que o hover da linha revela.
    const main = document.createElement("main");
    main.innerHTML = `<table><tbody><tr><td><span id="celula">Matheus Andrade Soares Menezes</span></td></tr></tbody></table><div id="reserva"></div>`;
    document.body.appendChild(main);
    render(<RoboFlutuante />);
    const robo = screen.getByRole("link", { name: "Voltar ao Início" });
    const rosto = robo.querySelector("img")!;
    pilha = () => [rosto, robo, document.getElementById("celula")!];
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(true));
    // No fim da lista, sob ele só a reserva do rolador: volta, e continua sendo o link para o Início.
    pilha = () => [rosto, robo, document.getElementById("reserva")!];
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(false));
    expect(robo.getAttribute("href")).toBe("/");
  });

  it("com um diálogo aberto, sai da frente (o véu de um diálogo num contexto mais baixo não o cobria)", async () => {
    const { robo, texto } = montar();
    pilha = () => [robo.querySelector("img")!, robo, texto];
    const dialogo = document.createElement("div");
    dialogo.setAttribute("role", "dialog");
    dialogo.setAttribute("aria-modal", "true");
    act(() => {
      document.body.appendChild(dialogo);
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(true));

    act(() => {
      dialogo.remove();
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(false));
  });

  it("o «pop» de chegada toca uma vez: no fim dele o robô marca data-chegou, e a marca fica depois de sair e voltar", async () => {
    const { robo, mais, texto } = montar();
    const rosto = robo.querySelector("img")!;
    expect(robo.hasAttribute(CHEGOU)).toBe(false);
    // O fim de uma animação de um filho não conta; o do próprio robô, sim.
    act(() => {
      rosto.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(robo.hasAttribute(CHEGOU)).toBe(false);
    act(() => {
      robo.dispatchEvent(new Event("animationend", { bubbles: true }));
    });
    expect(robo.hasAttribute(CHEGOU)).toBe(true);

    pilha = () => [rosto, robo, mais];
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(true));
    pilha = () => [rosto, robo, texto];
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(false));
    // Voltou sem o "pop": a chegada não recomeça (a regra `[data-chegou] { animation: none }`).
    expect(robo.hasAttribute(CHEGOU)).toBe(true);
  });

  it("com o FOCO no robô, ele fica à vista mesmo com um controle por baixo (é ele que a pessoa quer)", async () => {
    const { robo, mais } = montar();
    pilha = () => [robo.querySelector("img")!, robo, mais];
    act(() => robo.focus());
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    // Um quadro para a medida rodar, e ele continua à vista.
    await new Promise((pronto) => setTimeout(pronto, 40));
    expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(false);
    // O foco sai: ele confere de novo e sai da frente.
    act(() => robo.blur());
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(true));
  });

  it("com o PONTEIRO sobre o robô, ele fica; o ponteiro sai, ele sai da frente", async () => {
    const { robo, mais } = montar();
    pilha = () => [robo.querySelector("img")!, robo, mais];
    const casa = robo.matches.bind(robo);
    let sobre = true;
    Object.defineProperty(robo, "matches", { configurable: true, value: (seletor: string) => (seletor === ":hover" ? sobre : casa(seletor)) });
    act(() => {
      document.dispatchEvent(new Event("scroll"));
    });
    await new Promise((pronto) => setTimeout(pronto, 40));
    expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(false);
    sobre = false;
    act(() => {
      robo.dispatchEvent(new Event("pointerleave"));
    });
    await waitFor(() => expect(robo.hasAttribute(SAI_DA_FRENTE)).toBe(true));
  });
});
