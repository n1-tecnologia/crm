// @vitest-environment jsdom
/**
 * U-161 (segunda passada): o editor de Automação reserva o espaço do robô flutuante no fim da grade. O robô sai da
 * frente de um controle (a regra do WP2), não de texto, e cobria a data de criação no pé dos Atributos, o último
 * cartão da grade. A reserva é o token `--robo-flutuante-reserva`, o mesmo dos avisos que flutuam no pé.
 *
 * Revisão da segunda passada: a reserva não usa mais o marcador do robô (`data-reserva-do-robo`, que é dele em tempo
 * de execução: o `::after` dele nascia dentro dela e a medida dele a tomava pelo rolador e tirava o atributo); o
 * marcador é `data-reserva-fixa`, e ela só vale quando a tela cabe sem rolar (quando rola, a do robô basta). As setas
 * das Ações dizem de qual Ação são (U-185).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { EditorDeAutomacao, fraseDaLixeiraDaAutomacao } from "./editor-de-automacao";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/automacoes/aut_revisao",
  useSearchParams: () => new URLSearchParams(),
}));

/** O observador de tamanho falso: guarda o aviso para o teste disparar quando quiser (o primeiro aviso é a medida). */
const observadores: Array<() => void> = [];

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  observadores.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "sem api neste teste" }) }) as Response),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(aviso: () => void) {
        observadores.push(() => aviso());
      }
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

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function montarEditor(id = "aut_revisao", estado = buildSeed()) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
          <Suspense fallback="carregando">
            <EditorDeAutomacao automationId={id} />
          </Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

/** O que rola sob o robô: o `.corpo-de-tela`, com o tamanho que o teste der (o jsdom não faz layout). */
function rolador(): HTMLElement {
  return document.querySelector<HTMLElement>(".corpo-de-tela") as HTMLElement;
}

function medidas(el: HTMLElement, { rola, visivel }: { readonly rola: number; readonly visivel: number }) {
  Object.defineProperty(el, "scrollHeight", { configurable: true, get: () => rola });
  Object.defineProperty(el, "clientHeight", { configurable: true, get: () => visivel });
}

describe("EditorDeAutomacao: a reserva do robô (U-161)", () => {
  it("a grade termina com a reserva fixa, depois dos Atributos, com o marcador dela e nunca o do robô", async () => {
    await montarEditor();
    const atributos = screen.getByRole("heading", { name: /Atributos/ }).closest("section") as HTMLElement;
    const reserva = document.querySelector<HTMLElement>("[data-reserva-fixa]");
    expect(reserva).not.toBeNull();
    expect(reserva?.getAttribute("aria-hidden")).toBe("true");
    expect(reserva?.style.height).toBe("var(--robo-flutuante-reserva)");
    // O marcador do robô é dele: com ele, o `::after` do robô nascia dentro da reserva e a medida dele a apagava.
    expect(document.querySelector("[data-reserva-do-robo]")).toBeNull();
    // A reserva vem depois do último cartão da grade.
    expect(atributos.compareDocumentPosition(reserva as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("quando a tela já rola sem ela, a reserva fixa sai (a do robô basta); quando cabe, ela volta", async () => {
    // O jsdom não carrega o CSS: o `.corpo-de-tela` diz que rola (o `overflow-y: auto` dele) por este dublê.
    const original = window.getComputedStyle.bind(window);
    vi.stubGlobal("getComputedStyle", (el: Element, pseudo?: string | null) =>
      el instanceof HTMLElement && el.classList.contains("corpo-de-tela") && !pseudo ? ({ overflowY: "auto" } as CSSStyleDeclaration) : original(el, pseudo),
    );
    await montarEditor();
    const reserva = document.querySelector<HTMLElement>("[data-reserva-fixa]") as HTMLElement;
    // Sem a do robô, o conteúdo passa da altura visível: a reserva fixa desliga.
    medidas(rolador(), { rola: 2000, visivel: 700 });
    act(() => observadores.forEach((aviso) => aviso()));
    expect(reserva.style.height).toBe("0px");
    // O conteúdo encolheu e cabe: a reserva volta, para o robô não cobrir o último texto.
    medidas(rolador(), { rola: 600, visivel: 700 });
    act(() => observadores.forEach((aviso) => aviso()));
    expect(reserva.style.height).toBe("var(--robo-flutuante-reserva)");
  });

  it("as setas das Ações dizem de qual Ação são (U-185), desligadas com o motivo nas pontas", async () => {
    // O rascunho do seed tem uma Ação só (sem setas): o teste lhe dá uma segunda.
    const seed = buildSeed();
    const rascunho = seed.automations.find((a) => a.id === "aut_rascunho")?.versions[0];
    if (!rascunho) throw new Error("o seed precisa do rascunho aut_rascunho");
    rascunho.actions.push({ order: 1, kind: "escrita", toolId: "criar_tarefa", params: "Criar a segunda Tarefa", targetExpression: "lst_funil_sdr" });
    await act(async () => {
      render(
        <SWRConfig value={{ provider: () => new Map() }}>
          <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: seed, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
            <Suspense fallback="carregando">
              <EditorDeAutomacao automationId="aut_rascunho" />
            </Suspense>
          </StoreProvider>
        </SWRConfig>,
      );
    });
    const subirPrimeira = screen.getByRole("button", { name: "Subir a Ação 1" });
    expect(subirPrimeira.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Descer a Ação 1" }).getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByRole("button", { name: "Subir a Ação 2" }).getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByRole("button", { name: "Descer a Ação 2" }).getAttribute("aria-disabled")).toBe("true");
    // O motivo da ponta vai à descrição do botão (a Dica).
    expect(document.getElementById(subirPrimeira.getAttribute("aria-describedby") ?? "")?.textContent).toContain("Já é a primeira.");
    // Nenhuma seta sem dono: os "Subir" e "Descer" iguais saíram.
    expect(screen.queryByRole("button", { name: /^(Subir|Descer)$/ })).toBeNull();
  });
});

/* ── Fechamento · Frente B: a lixeira não elimina a Automação, e a confirmação para de prometer ─────────────── */

describe("Enviar à lixeira: a frase segue o domínio", () => {
  it("a confirmação diz que ela fica até alguém restaurar e como volta, sem prometer eliminação", async () => {
    await montarEditor();
    fireEvent.click(screen.getByRole("button", { name: "Ações da Automação" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira…" }));
    const confirmacao = screen.getByRole("alertdialog", { name: "Enviar “Revisão mensal de playbooks” à lixeira?" });
    // A Automação do seed está pausada: restaurada, volta pausada (`restoreAutomation`).
    expect(within(confirmacao).getByText("As Execuções em curso são canceladas. Fica na lixeira até alguém restaurar, e volta pausada.")).toBeTruthy();
    expect(confirmacao.textContent).not.toMatch(/elimina/);
  });

  it("a volta acompanha o estado de antes: a ativa e a pausada voltam pausadas, o rascunho em rascunho, a arquivada arquivada", () => {
    const comeco = "As Execuções em curso são canceladas. Fica na lixeira até alguém restaurar, e ";
    expect(fraseDaLixeiraDaAutomacao("ativo")).toBe(`${comeco}volta pausada.`);
    expect(fraseDaLixeiraDaAutomacao("pausado")).toBe(`${comeco}volta pausada.`);
    expect(fraseDaLixeiraDaAutomacao("rascunho")).toBe(`${comeco}volta em rascunho.`);
    expect(fraseDaLixeiraDaAutomacao("arquivado")).toBe(`${comeco}volta arquivada.`);
    for (const estado of ["ativo", "pausado", "rascunho", "arquivado"] as const) expect(fraseDaLixeiraDaAutomacao(estado)).not.toMatch(/elimina/);
  });
});

/* ── Terceira passada · P3-1 (r2-ia-1-01): o cabeçalho do Gatilho tem a altura dos vizinhos ─────────────────── */

describe("EditorDeAutomacao: o cabeçalho do Gatilho alinha com Condições e Ações (r2-ia-1-01)", () => {
  /** A ação do cabeçalho de um painel: o irmão do `h2` do título, no `CabecalhoDePainel`. */
  function acaoDoCabecalho(titulo: string): HTMLElement | null {
    const h2 = screen.getAllByRole("heading", { level: 2 }).find((h) => h.firstChild?.textContent === titulo);
    return (h2?.nextElementSibling as HTMLElement | null) ?? null;
  }

  it("com Gatilho, a pílula mora num invólucro com a altura do botão pequeno dos vizinhos", async () => {
    await montarEditor("aut_revisao");
    const acao = acaoDoCabecalho("Gatilho");
    expect(acao?.tagName).toBe("SPAN");
    expect(acao?.className).toContain("min-h-[var(--controle-h-sm)]");
    expect(acao?.className).toContain("inline-flex");
    expect(acao?.className).toContain("items-center");
    // A pílula do que o Gatilho executa continua ali dentro.
    expect(acao?.textContent).not.toBe("");
    // Os vizinhos têm o botão pequeno, cuja altura é o mesmo token (`.btn-sm`).
    expect(acaoDoCabecalho("Condições")?.className).toContain("btn-sm");
    expect(acaoDoCabecalho("Ações")?.className).toContain("btn-sm");
  });

  it("sem Gatilho (um rascunho a completar), o invólucro vazio reserva a mesma altura", async () => {
    const estado = buildSeed();
    const rascunho = estado.automations.find((a) => a.id === "aut_rascunho");
    const versao = rascunho?.versions.find((v) => v.state === "rascunho");
    if (!versao) throw new Error("o seed mudou: falta o rascunho da aut_rascunho");
    Reflect.deleteProperty(versao, "trigger");
    await montarEditor("aut_rascunho", estado);
    const acao = acaoDoCabecalho("Gatilho");
    expect(acao?.tagName).toBe("SPAN");
    expect(acao?.className).toContain("min-h-[var(--controle-h-sm)]");
    expect(acao?.textContent).toBe("");
  });
});
