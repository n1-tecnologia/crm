// @vitest-environment jsdom
/**
 * WP6a (U-229, U-153, U-152) — o Construtor de Agentes cria o Agente pela tela.
 *
 * O servidor só aceita `createAgent(rascunho)`: o esquema da api é a tupla de
 * UM argumento, e a tela mandava `createAgent(rascunho, { ativar })` — toda
 * criação voltava 400 ("Entrada inválida para createAgent"). A tela agora manda
 * só o rascunho e, em "Publicar e ativar", ativa DEPOIS pela operação própria,
 * com o id que o servidor confirmou. O formulário em branco não diz
 * "Alterações não salvas", e sair por um link com alteração pede confirmação.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { useNavegar } from "@/features/shell/navegacao";
import { AgentBuilder, fraseDaRecusa } from "./agent-builder";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/agentes",
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;
let gravados: PedidoDeGravacao[];

beforeEach(() => {
  push.mockReset();
  window.sessionStorage.clear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  gravados = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      gravados.push(pedido);
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

function Tela({ children }: { readonly children: ReactNode }) {
  const membro = state.members.find((m) => m.state === "ativo");
  return (
    <StoreProvider sessao={{ memberId: membro?.id ?? "" }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
      {children}
    </StoreProvider>
  );
}

/** O botão do trilho da casca: um `<button data-trilho>` que chama `navegar` (`useNavegar`), não um `<a>`. */
function BotaoDoTrilho() {
  const [navegar] = useNavegar();
  return (
    <button type="button" data-trilho="crm" onClick={() => navegar("/crm")}>
      CRM
    </button>
  );
}

async function montar() {
  await act(async () => {
    render(
      <Tela>
        {/* Um link do app (a trilha, a ficha): o `Link` do Next também desenha um `<a>`. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/ia/personalizar/agente">Personalizar</a>
        <BotaoDoTrilho />
        <AgentBuilder />
      </Tela>,
    );
  });
}

function preencher(nome: string) {
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: nome } });
  fireEvent.change(screen.getByLabelText("Instruções"), { target: { value: "Responda dúvidas de vendas com educação." } });
}

const chamadas = () => gravados.flatMap((p) => p.chamadas);

describe("Construtor de Agentes — criar pela tela (U-229)", () => {
  it("Salvar rascunho manda createAgent com UM argumento, o que o esquema da api aceita", async () => {
    await montar();
    preencher("Agente de testes WP6a");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    });
    const criar = chamadas().filter((c) => c.nome === "createAgent");
    expect(criar).toHaveLength(1);
    expect(criar[0]?.args).toHaveLength(1);
    expect(chamadas().some((c) => c.nome === "ativarAgente")).toBe(false);
    expect(await screen.findByText("Rascunho salvo: o Agente ainda não está ativo.")).toBeTruthy();
  });

  it("Publicar e ativar cria em rascunho e ativa DEPOIS, pela operação própria, com o id confirmado", async () => {
    await montar();
    preencher("Agente ativo WP6a");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Publicar e ativar" }));
    });
    expect(await screen.findByText(/Agente ativado · Versão 1/)).toBeTruthy();
    // Terceira passada · P3-7 (r2-escritor-b-1-03): o Agente ativo é "publicado": o link é "Abrir a ficha", e a Versão
    // seguinte se publica.
    expect(screen.getByRole("link", { name: "Abrir a ficha" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Publicar Versão 2" })).toBeTruthy();
    expect(screen.getByText("Nada alterado desde a última publicação.")).toBeTruthy();
    const nomes = chamadas().map((c) => c.nome);
    expect(nomes.indexOf("createAgent")).toBeGreaterThanOrEqual(0);
    expect(nomes.indexOf("ativarAgente")).toBeGreaterThan(nomes.indexOf("createAgent"));
    // Cada uma no seu gesto: a ativação nunca viaja junto com a criação.
    expect(gravados.every((p) => p.chamadas.length === 1)).toBe(true);
    const criar = chamadas().find((c) => c.nome === "createAgent");
    const ativar = chamadas().find((c) => c.nome === "ativarAgente");
    expect(criar?.args).toHaveLength(1);
    expect(ativar?.args).toHaveLength(1);
    expect(typeof ativar?.args[0]).toBe("string");
  });

  it("a recusa de forma do servidor vira frase de gente, sem o nome interno da operação", () => {
    expect(fraseDaRecusa('Entrada inválida para "createAgent".')).not.toContain("createAgent");
    expect(fraseDaRecusa("Já existe um Agente chamado “X”.")).toBe("Já existe um Agente chamado “X”.");
  });

  it("a recusa de regra chega sem o código interno (a falha da ativação também passa por aqui)", () => {
    expect(fraseDaRecusa("Escreva o objetivo antes de ativar (RN-AGE-07).")).toBe("Escreva o objetivo antes de ativar.");
  });
});

describe("Construtor de Agentes — o que a barra diz (U-153) e a aba sem efeito (U-152)", () => {
  it("o formulário em branco não diz Alterações não salvas", async () => {
    await montar();
    expect(screen.queryByText("Alterações não salvas")).toBeNull();
    expect(screen.queryByText("Alterações não publicadas")).toBeNull();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Novo" } });
    expect(screen.getByText("Alterações não salvas")).toBeTruthy();
  });

  it("no painel direito da tela larga não há a aba Configurar (o formulário já está ao lado)", async () => {
    await montar();
    // Duas fileiras: a da tela estreita (com Configurar) e a do painel direito (sem).
    const fileiras = screen.getAllByRole("tablist", { name: "Modo" });
    expect(fileiras).toHaveLength(2);
    const doPainel = fileiras[1] as HTMLElement;
    expect(Array.from(doPainel.querySelectorAll('[role="tab"]')).map((t) => t.textContent)).toEqual(["Construir", "Pré-visualizar"]);
  });
});

describe("Construtor de Agentes — sair pelo menu com alteração (U-229)", () => {
  it("um link do app pede confirmação e só navega depois de Sair sem salvar", async () => {
    await montar();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Rascunho que não salvei" } });
    fireEvent.click(screen.getByRole("link", { name: "Personalizar" }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Sair sem salvar o Agente?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sair sem salvar" }));
    expect(push).toHaveBeenCalledWith("/ia/personalizar/agente");
  });

  it("o botão do trilho, que chama `navegar` e não é um `<a>`, também pergunta antes de sair", async () => {
    await montar();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Rascunho que não salvei" } });
    fireEvent.click(screen.getByRole("button", { name: "CRM" }));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Sair sem salvar o Agente?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continuar editando" }));
    expect(push).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Rascunho que não salvei");

    fireEvent.click(screen.getByRole("button", { name: "CRM" }));
    fireEvent.click(screen.getByRole("button", { name: "Sair sem salvar" }));
    expect(push).toHaveBeenCalledWith("/crm");
  });

  it("sem alteração, o botão do trilho navega sem perguntar", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "CRM" }));
    });
    expect(push).toHaveBeenCalledWith("/crm");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("sem alteração, o link navega sem perguntar", async () => {
    await montar();
    // O jsdom não navega entre documentos: quem segura o padrão é este ouvinte, DEPOIS da guarda (borbulha).
    let navegou = false;
    const segurar = (event: MouseEvent) => {
      navegou = !event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener("click", segurar);
    fireEvent.click(screen.getByRole("link", { name: "Personalizar" }));
    window.removeEventListener("click", segurar);
    expect(navegou).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

describe("Construtor de Agentes — o Voltar do navegador não perde o rascunho (U-229)", () => {
  const CHAVE = "n1:construtor-de-agente:novo";

  it("o que foi preenchido fica guardado na aba e volta, dito, quando o Construtor abre de novo", async () => {
    await montar();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Agente que ia se perder" } });
    expect(window.sessionStorage.getItem(CHAVE)).toContain("Agente que ia se perder");

    // O Voltar: o Construtor desmonta sem perguntar (o popstate não se cancela) e a pessoa volta depois.
    cleanup();
    await montar();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Agente que ia se perder");
    expect(screen.getByText("Recuperamos o que você preencheu neste Agente e não salvou.")).toBeTruthy();
    // Recuperado é alteração não salva: a guarda continua de pé.
    fireEvent.click(screen.getByRole("link", { name: "Personalizar" }));
    expect(screen.getByRole("alertdialog", { name: "Sair sem salvar o Agente?" })).toBeTruthy();
  });

  it("“Descartar” volta o formulário ao branco e apaga a guarda", async () => {
    window.sessionStorage.setItem(CHAVE, JSON.stringify({ name: "Antigo", instructions: "x" }));
    await montar();
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("Antigo");
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }));
    expect((screen.getByLabelText("Nome") as HTMLInputElement).value).toBe("");
    expect(window.sessionStorage.getItem(CHAVE)).toBeNull();
    expect(screen.queryByText("Recuperamos o que você preencheu neste Agente e não salvou.")).toBeNull();
  });

  it("“Sair sem salvar” apaga a guarda: o próximo Construtor abre em branco", async () => {
    await montar();
    fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Vou largar" } });
    fireEvent.click(screen.getByRole("link", { name: "Personalizar" }));
    fireEvent.click(screen.getByRole("button", { name: "Sair sem salvar" }));
    expect(window.sessionStorage.getItem(CHAVE)).toBeNull();
  });

  it("salvo no servidor, a guarda some", async () => {
    await montar();
    preencher("Agente salvo WP6a");
    expect(window.sessionStorage.getItem(CHAVE)).not.toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    });
    expect(await screen.findByText("Rascunho salvo: o Agente ainda não está ativo.")).toBeTruthy();
    expect(window.sessionStorage.getItem(CHAVE)).toBeNull();
  });
});

describe("Construtor de Agentes — a sombra da barra acompanha o conteúdo (U-136)", () => {
  interface Observador {
    readonly avisar: () => void;
    readonly alvos: Element[];
  }

  it("o observador olha cada filho da área que rola, e a sombra segue o conteúdo que cresce", async () => {
    const observadores: Observador[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        private readonly alvos: Element[] = [];
        constructor(avisar: () => void) {
          observadores.push({ avisar: () => avisar(), alvos: this.alvos });
        }
        observe(alvo: Element) {
          this.alvos.push(alvo);
        }
        unobserve() {}
        disconnect() {
          this.alvos.length = 0;
        }
      },
    );
    await montar();
    const cabecalho = screen.getByRole("heading", { name: "Configurar Agente" }).closest("header");
    const rolagem = cabecalho?.parentElement as HTMLElement;
    const doPainel = () => observadores.filter((o) => o.alvos.includes(rolagem));
    expect(doPainel().length).toBeGreaterThan(0);
    // Quem muda de altura é o conteúdo (os acordeões), não a caixa que rola nem o cabeçalho.
    for (const filho of Array.from(rolagem.children)) expect(doPainel().some((o) => o.alvos.includes(filho))).toBe(true);

    const barra = () => rolagem.querySelector("[data-mais-abaixo]");
    expect(barra()).toBeNull();
    // Um acordeão abre e o conteúdo passa da caixa: o observador avisa e a barra ganha a sombra.
    Object.defineProperty(rolagem, "clientHeight", { configurable: true, value: 400 });
    Object.defineProperty(rolagem, "scrollHeight", { configurable: true, value: 1200 });
    act(() => {
      for (const o of doPainel()) o.avisar();
    });
    expect(barra()).not.toBeNull();
    // Fecha e o conteúdo volta a caber: a sombra some.
    Object.defineProperty(rolagem, "scrollHeight", { configurable: true, value: 400 });
    act(() => {
      for (const o of doPainel()) o.avisar();
    });
    expect(barra()).toBeNull();
  });
});

describe("Construtor de Agentes — o rodapé depois de salvar o rascunho (terceira passada · P3-7, r2-escritor-b-1-03)", () => {
  it("o Agente em rascunho não «publica»: «Salvar Versão 2», «Nada alterado desde o rascunho salvo.» e o foco no «Ativar na ficha»", async () => {
    await montar();
    preencher("Agente em rascunho P3-7");
    const salvar = screen.getByRole("button", { name: "Salvar rascunho" });
    act(() => salvar.focus());
    await act(async () => {
      fireEvent.click(salvar);
    });
    const frase = await screen.findByText("Rascunho salvo: o Agente ainda não está ativo.");

    // O botão salva a Versão seguinte (o Agente continua em rascunho até ser ativado na ficha), desligado com o motivo.
    const botao = screen.getByRole("button", { name: "Salvar Versão 2" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByText("Nada alterado desde o rascunho salvo.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Publicar Versão 2" })).toBeNull();
    expect(document.body.textContent).not.toContain("última publicação");

    // O "Salvar rascunho" saiu com o gesto: o foco vai ao link, que abre na mesma aba e é descrito pela frase.
    const link = screen.getByRole("link", { name: "Ativar na ficha" });
    expect(document.activeElement).toBe(link);
    expect(link.getAttribute("target")).toBeNull();
    expect(link.getAttribute("aria-describedby")).toBe(frase.id);
    expect(screen.queryByRole("link", { name: "Abrir a ficha" })).toBeNull();
  });

  it("salvar de novo o Agente em rascunho diz a Versão e continua sem «publicar»", async () => {
    await montar();
    preencher("Agente em rascunho P3-7 bis");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar rascunho" }));
    });
    await screen.findByText("Rascunho salvo: o Agente ainda não está ativo.");
    fireEvent.change(screen.getByLabelText("Instruções"), { target: { value: "Responda dúvidas de vendas com educação e calma." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar Versão 2" }));
    });
    expect(await screen.findByText("Rascunho salvo na Versão 2: o Agente ainda não está ativo.")).toBeTruthy();
    expect(chamadas().filter((c) => c.nome === "publishAgentVersion")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Salvar Versão 3" })).toBeTruthy();
  });
});
