// @vitest-environment jsdom
/**
 * Terceira passada · P3-2 (U-095, a parte 2) — quem redesenha quando um clique marca a navegação.
 *
 * A r2 mediu, em todo link que marca a navegação (a barra lateral inclusive), uma tarefa longa de 2,7 s que começava no
 * próprio clique, com o sinal de espera acendendo só depois dela. A causa: o `useNavegar` assinava a navegação em todo
 * chamador (a casca, a barra global, as listas, a ficha da Tarefa, os editores da IA), a casca também (só para o
 * `aria-busy` do `<main>` e o carregador) e o painel lia o alvo inteiro. Como o `useSyncExternalStore` atualiza na faixa
 * síncrona, cada `marcar` redesenhava a casca e a tela antes de a barra pintar. Agora: o `useNavegar` não assina; o
 * `<main>` e o carregador moram num componente pequeno que assina e recebe a tela pronta; o painel lê só a chave do
 * trilho pendente. A medida no build de produção fica para a r3: aqui se conta quem redesenha.
 *
 * O painel e a barra global são contados pelas leituras que só eles fazem a cada desenho (`aprovacoesPendentes` no
 * painel, `detalheDeMinhasTarefas` na barra), embrulhadas sem mudar o resultado.
 */

import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { AppShell } from "./app-shell";
import { limpar, marcar, useNavegando, useNavegar } from "./navegacao";

const desenhos = vi.hoisted(() => ({ painel: 0, barra: 0 }));

vi.mock("@/features/shell/assuntos-do-trilho", async (original) => {
  const real = await original<typeof import("@/features/shell/assuntos-do-trilho")>();
  return {
    ...real,
    aprovacoesPendentes: (...argumentos: Parameters<typeof real.aprovacoesPendentes>) => {
      desenhos.painel += 1;
      return real.aprovacoesPendentes(...argumentos);
    },
    detalheDeMinhasTarefas: (...argumentos: Parameters<typeof real.detalheDeMinhasTarefas>) => {
      desenhos.barra += 1;
      return real.detalheDeMinhasTarefas(...argumentos);
    },
  };
});
vi.mock("@/features/shell/robo-flutuante", () => ({ RoboFlutuante: () => null }));
vi.mock("@/features/financeiro/guia/guia-do-financeiro-dialogo", () => ({
  GuiaDoFinanceiro: () => null,
  abrirGuiaDoFinanceiro: () => undefined,
}));
// O jsdom não lê os tokens: a segurança de `marcar` (`--dur-navegacao-max`) seria 0 e limparia o alvo no meio do caso.
vi.mock("@/design/movimento", async (original) => {
  const real = await original<typeof import("@/design/movimento")>();
  return {
    ...real,
    lerDuracao: (token: string, opcoes?: { readonly medidor?: boolean }) => (token === "--dur-navegacao-max" ? 30_000 : real.lerDuracao(token, opcoes)),
  };
});
const rota = vi.hoisted(() => ({ atual: "/crm/contatos" }));
vi.mock("next/navigation", () => ({
  usePathname: () => rota.atual,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";
const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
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
  act(() => limpar());
  cleanup();
  vi.unstubAllGlobals();
});

describe("o `marcar` do clique (U-095)", () => {
  it("não redesenha quem só usa `useNavegar`; quem lê a espera (`useNavegando`) redesenha e a vê", () => {
    let soNavega = 0;
    let espera = 0;
    function SoNavega() {
      useNavegar();
      soNavega += 1;
      return null;
    }
    function Espera() {
      const navegando = useNavegando();
      espera += 1;
      return <output aria-label="Espera">{navegando ? "sim" : "não"}</output>;
    }
    render(
      <>
        <SoNavega />
        <Espera />
      </>,
    );
    const antes = { soNavega, espera };
    act(() => marcar("/crm/negocios"));
    expect(soNavega).toBe(antes.soNavega);
    expect(espera).toBe(antes.espera + 1);
    expect(screen.getByRole("status", { name: "Espera" }).textContent).toBe("sim");
    act(() => limpar());
    expect(soNavega).toBe(antes.soNavega);
    expect(screen.getByRole("status", { name: "Espera" }).textContent).toBe("não");
  });

  it("na casca: acende o `aria-busy` do <main> e o carregador sem redesenhar a tela, o painel nem a barra num alvo do mesmo assunto; outro assunto pulsa no trilho", async () => {
    let telas = 0;
    function Tela(): ReactNode {
      telas += 1;
      return <h1>Contatos de teste</h1>;
    }
    rota.atual = "/crm/contatos";
    render(
      <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
        <AppShell>
          <Tela />
        </AppShell>
      </StoreProvider>,
    );
    const trilho = await screen.findByRole("navigation", { name: "Assuntos" });
    const main = screen.getByRole("main");
    expect(main.getAttribute("aria-busy")).toBeNull();
    expect(document.querySelector(".carregador")).toBeNull();

    const antes = { ...desenhos, telas };
    // De Contatos para Negócios: o mesmo assunto (CRM).
    act(() => marcar("/crm/negocios"));
    expect(main.getAttribute("aria-busy")).toBe("true");
    expect(document.querySelector(".carregador")).not.toBeNull();
    expect(desenhos.painel).toBe(antes.painel);
    expect(desenhos.barra).toBe(antes.barra);
    expect(telas).toBe(antes.telas);
    // Nenhum quadrado do trilho pulsa: o alvo é do assunto aberto, e a luz fica onde está.
    expect(trilho.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);

    // Para outro assunto, o painel redesenha (a luz e o pulso do trilho vão ao assunto pendente); a barra, não.
    act(() => marcar("/ia/chat"));
    expect(within(trilho).getByRole("button", { name: "IA" }).getAttribute("aria-busy")).toBe("true");
    expect(desenhos.painel).toBeGreaterThan(antes.painel);
    expect(desenhos.barra).toBe(antes.barra);

    act(() => limpar());
    expect(main.getAttribute("aria-busy")).toBeNull();
    expect(document.querySelector(".carregador")).toBeNull();
    expect(trilho.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);
    expect(telas).toBe(antes.telas);
  });
});
