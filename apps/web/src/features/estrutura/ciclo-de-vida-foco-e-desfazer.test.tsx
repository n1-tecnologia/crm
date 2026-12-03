// @vitest-environment jsdom
/**
 * Terceira passada · P3-7 (U-223) — o Ciclo de vida do contêiner: o "Desfazer" do Arquivar, o aviso que flutua e o foco
 * que não cai.
 *
 *  - Arquivar a Lista vazia continua no clique (WP4: PADRÕES §12 pede confirmação só com o que há dentro), e o aviso
 *    "Lista arquivada." traz "Desfazer", que desarquiva ("Lista desarquivada.");
 *  - os avisos das Configurações flutuam no pé do que se vê (`AvisosFlutuantes`, filho direto do corpo): no fluxo, o
 *    aviso grudava sob o cabeçalho com a aba rolada até o Ciclo de vida, ou empurrava o cartão;
 *  - o botão clicado sai no mesmo gesto e o par dele nasce em outro nó: o foco vai ao primeiro botão do cartão
 *    (Desarquivar depois de Arquivar, Arquivar depois de Desarquivar e do Desfazer, Restaurar depois de Enviar à
 *    lixeira); na página da Lista (e da Pasta), Desarquivar pelo cabeçalho e pela faixa leva o foco ao título;
 *  - sem `aoCairOFoco`, o gancho não mexe no foco (a árvore, que já foca a linha vizinha, fica igual).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { archiveContainer, createFolder, createList } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useData } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";
import PastaPage from "@/app/(shell)/estrutura/pastas/[pasta]/page";
import { ContainerSettings } from "./container-settings";
import { useCicloDeVidaDoConteiner, type FocoQueCaiu } from "./ciclo-de-vida-do-conteiner";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/x/configuracoes",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

/** O servidor aceita: a gravação volta pela leitura (com o de falha, o estado voltaria atrás). */
const ACEITA: Transporte = {
  gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

let state: DataState;
let dono: string;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Uma Lista vazia no Comercial: arquiva no clique, sem confirmação. */
function listaVazia(): string {
  const lista = createList(state, dono, { name: "Lista vazia do teste", parentType: "space", parentId: "spc_com" });
  if (!lista.ok) throw new Error(lista.error);
  return lista.value.id;
}

async function montar(no: React.ReactNode) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={ACEITA}>
        <Suspense fallback="carregando">{no}</Suspense>
      </StoreProvider>,
    );
  });
}

/** Clica num botão com o foco nele, como quem usa o teclado (o foco cai quando o botão sai). */
async function clicarComFoco(botao: HTMLElement) {
  act(() => botao.focus());
  await act(async () => {
    fireEvent.click(botao);
  });
}

const cartao = () => screen.getByRole("heading", { name: "Ciclo de vida" }).closest(".painel") as HTMLElement;
const avisos = () => document.querySelector(".avisos-flutuantes") as HTMLElement;

describe("Configurações: o Arquivar da Lista vazia tem Desfazer e o aviso flutua (U-223)", () => {
  it("Arquivar mostra «Lista arquivada.» na camada flutuante, com «Desfazer», que desarquiva", async () => {
    const id = listaVazia();
    await montar(<ContainerSettings kind="list" id={id} />);
    await clicarComFoco(within(cartao()).getByRole("button", { name: "Arquivar" }));

    const camada = avisos();
    expect(camada).not.toBeNull();
    // A camada é filha direta do corpo da tela (o bloco de contenção do sticky é o pai).
    expect(camada.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
    expect(within(camada).getByText("Lista arquivada.")).toBeTruthy();
    expect(within(cartao()).getByRole("button", { name: "Desarquivar" })).toBeTruthy();

    await act(async () => {
      fireEvent.click(within(camada).getByRole("button", { name: "Desfazer" }));
    });
    expect(within(avisos()).getByText("Lista desarquivada.")).toBeTruthy();
    expect(within(avisos()).queryByRole("button", { name: "Desfazer" })).toBeNull();
    expect(within(cartao()).getByRole("button", { name: "Arquivar" })).toBeTruthy();
  });

  it("o foco vai a Desarquivar depois de Arquivar, a Arquivar depois de Desarquivar e do Desfazer, e a Restaurar depois de Enviar à lixeira", async () => {
    const id = listaVazia();
    await montar(<ContainerSettings kind="list" id={id} />);

    await clicarComFoco(within(cartao()).getByRole("button", { name: "Arquivar" }));
    expect(document.activeElement).toBe(within(cartao()).getByRole("button", { name: "Desarquivar" }));

    await clicarComFoco(within(cartao()).getByRole("button", { name: "Desarquivar" }));
    expect(document.activeElement).toBe(within(cartao()).getByRole("button", { name: "Arquivar" }));

    await clicarComFoco(within(cartao()).getByRole("button", { name: "Arquivar" }));
    await clicarComFoco(within(avisos()).getByRole("button", { name: "Desfazer" }));
    expect(document.activeElement).toBe(within(cartao()).getByRole("button", { name: "Arquivar" }));

    await clicarComFoco(within(cartao()).getByRole("button", { name: "Enviar à lixeira" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Enviar à lixeira" }));
    });
    expect(document.activeElement).toBe(within(cartao()).getByRole("button", { name: "Restaurar" }));
  });
});

describe("Página da Lista e da Pasta: Desarquivar leva o foco ao título (U-223)", () => {
  it("na Lista arquivada, Desarquivar pelo cabeçalho leva o foco ao h1", async () => {
    const id = listaVazia();
    expect(archiveContainer(state, dono, "list", id).ok).toBe(true);
    await montar(<ListaPage params={Promise.resolve({ lista: id })} />);
    const titulo = screen.getByRole("heading", { level: 1 });
    await clicarComFoco(within(titulo.closest("header") as HTMLElement).getByRole("button", { name: "Desarquivar" }));
    expect(screen.getByText("Lista desarquivada.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    expect(document.activeElement?.getAttribute("tabindex")).toBe("-1");
  });

  it("na Lista arquivada, Desarquivar pela faixa «só leitura» também", async () => {
    const id = listaVazia();
    expect(archiveContainer(state, dono, "list", id).ok).toBe(true);
    await montar(<ListaPage params={Promise.resolve({ lista: id })} />);
    const faixa = screen.getByText(/^Lista arquivada: só leitura\./).closest("[role=status]") as HTMLElement;
    await clicarComFoco(within(faixa).getByRole("button", { name: "Desarquivar" }));
    expect(screen.queryByText(/^Lista arquivada: só leitura\./)).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });

  it("na Pasta arquivada, Desarquivar pelo cabeçalho leva o foco ao h1", async () => {
    const pasta = createFolder(state, dono, { name: "Pasta do teste do foco", parentType: "space", parentId: "spc_com" });
    if (!pasta.ok) throw new Error(pasta.error);
    expect(archiveContainer(state, dono, "folder", pasta.value.id).ok).toBe(true);
    await montar(<PastaPage params={Promise.resolve({ pasta: pasta.value.id })} />);
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
    await clicarComFoco(within(cabecalho).getByRole("button", { name: "Desarquivar" }));
    expect(screen.getByText("Pasta desarquivada.")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
  });
});

/** O gancho sozinho: o botão de Arquivar só existe com a Lista ativa (sai no gesto, como no cartão). */
function SoOGancho({ id, aoCairOFoco }: { readonly id: string; readonly aoCairOFoco?: FocoQueCaiu }) {
  const container = useData((dados) => dados.lists.find((l) => l.id === id));
  const ciclo = useCicloDeVidaDoConteiner({ kind: "list", container, report: () => {}, ...(aoCairOFoco ? { aoCairOFoco } : {}) });
  return (
    <>
      <h1>Lista do gancho</h1>
      {container?.lifecycle === "ativo" ? (
        <button type="button" onClick={ciclo.arquivar}>
          Arquivar pelo gancho
        </button>
      ) : (
        <span>arquivada</span>
      )}
      {ciclo.dialogos}
    </>
  );
}

describe("o gancho sem destino não mexe no foco (U-223)", () => {
  it("sem `aoCairOFoco`, o foco que caiu fica onde caiu; com ele, vai ao título", async () => {
    const id = listaVazia();
    await montar(<SoOGancho id={id} />);
    await clicarComFoco(screen.getByRole("button", { name: "Arquivar pelo gancho" }));
    expect(screen.getByText("arquivada")).toBeTruthy();
    expect(document.activeElement).toBe(document.body);
    cleanup();

    state = buildSeed();
    dono = state.workspace.ownerMemberId;
    const outra = listaVazia();
    await montar(<SoOGancho id={outra} aoCairOFoco="titulo" />);
    await clicarComFoco(screen.getByRole("button", { name: "Arquivar pelo gancho" }));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Lista do gancho" }));
  });

  it("o foco que NÃO caiu (num nó que ficou) não é tirado de lá", async () => {
    const id = listaVazia();
    await montar(
      <>
        <button type="button">Outro lugar</button>
        <SoOGancho id={id} aoCairOFoco="titulo" />
      </>,
    );
    const outro = screen.getByRole("button", { name: "Outro lugar" });
    // O gesto vem de fora do foco (o ponteiro): o foco está num nó que fica na tela.
    act(() => outro.focus());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Arquivar pelo gancho" }));
    });
    expect(document.activeElement).toBe(outro);
  });
});
