// @vitest-environment jsdom
/**
 * WP4 do pente fino — a página da Pasta:
 *  - Sprints: "Habilitar sprints…" (no ⋯) abre o diálogo, recusa fora de 1 a 90 e grava; com o modo
 *    ligado, cada sprint aparece UMA vez, na régua "Sprints", com o ⋯ "Fechar sprint…", e a
 *    confirmação nomeia a próxima pela regra do domínio (escritor-B-08, escritor-B-09);
 *  - os avisos das sprints vão ao Toast da página, e o foco não cai no <body> quando o botão que o
 *    tinha sai da tela (Desabilitar sprints, a sprint fechada);
 *  - a Pasta arquivada ou na lixeira tem a volta como primária (PADRÕES §1);
 *  - o link "Ver na lixeira" leva à Lixeira recortada pela Pasta (`?origem=`).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { archiveContainer, createFolder, createList, createNextSprint, createTask, disableSprints, enableSprints, trashContainer } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import PastaPage from "@/app/(shell)/estrutura/pastas/[pasta]/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/pastas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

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

const TRANSPORTE: Transporte = {
  gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

async function montar(pastaId: string) {
  const params = Promise.resolve({ pasta: pastaId });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <Suspense fallback="carregando">
          <PastaPage params={params} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

/** Uma Pasta nova no Comercial, com uma Lista. */
function pastaNova(nome = "Projetos"): string {
  const pasta = createFolder(state, dono, { name: nome, parentType: "space", parentId: "spc_com" });
  if (!pasta.ok) throw new Error(pasta.error);
  const lista = createList(state, dono, { name: "Backlog", parentType: "folder", parentId: pasta.value.id });
  if (!lista.ok) throw new Error(lista.error);
  return pasta.value.id;
}

/** A Pasta com sprints ligadas e duas sprints datadas (Sprint 1 e Sprint 2), sem Lista antiga. */
function pastaComSprints(): string {
  const pasta = createFolder(state, dono, { name: "Ciclos", parentType: "space", parentId: "spc_com" });
  if (!pasta.ok) throw new Error(pasta.error);
  expect(enableSprints(state, dono, pasta.value.id, 14).ok).toBe(true);
  expect(createNextSprint(state, dono, pasta.value.id).ok).toBe(true);
  expect(createNextSprint(state, dono, pasta.value.id).ok).toBe(true);
  return pasta.value.id;
}

const cabecalho = () => screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
const acoesDaPasta = () => within(cabecalho()).getByRole("button", { name: "Ações" });

describe("Pasta — Habilitar sprints (WP4, escritor-A-05)", () => {
  it("o ⋯ abre o diálogo, que recusa fora de 1 a 90 dias e grava; o painel aparece e o aviso vai ao Toast da página", async () => {
    const id = pastaNova();
    await montar(id);
    expect(screen.queryByText("Sprints")).toBeNull();

    fireEvent.click(acoesDaPasta());
    fireEvent.click(screen.getByRole("menuitem", { name: "Habilitar sprints…" }));
    const dialogo = screen.getByRole("alertdialog", { name: "Habilitar sprints nesta Pasta?" });
    const campo = within(dialogo).getByRole("spinbutton", { name: /Duração de cada sprint/ });
    const confirmar = () => within(dialogo).getByRole("button", { name: "Habilitar sprints" });

    for (const fora of ["0", "91", "2.5"]) {
      fireEvent.change(campo, { target: { value: fora } });
      expect(confirmar().getAttribute("aria-disabled")).toBe("true");
    }
    expect(dialogo.textContent).toContain("A duração vai de 1 a 90 dias.");

    fireEvent.change(campo, { target: { value: "7" } });
    await act(async () => {
      fireEvent.click(confirmar());
    });
    const aviso = screen.getByText("Sprints habilitadas: cada sprint dura 7 dias.");
    // O aviso da página flutua no pé do corpo (`AvisosFlutuantes`, filha direta do corpo) e não empurra as réguas.
    expect(aviso.closest(".avisos-flutuantes")?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
    expect(screen.getByText("7 dias")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nova sprint" })).toBeTruthy();
  });
});

describe("Pasta — as sprints, uma vez só (WP4, escritor-B-08, escritor-B-09)", () => {
  it("com sprints, a régua é «Sprints» e cada sprint aparece uma vez, com o ⋯ para fechar", async () => {
    const id = pastaComSprints();
    await montar(id);

    // A régua "Sprints" (no lugar da "Listas") e o painel do modo, com o mesmo nome; as sprints, só na régua.
    expect(screen.queryByText("Listas")).toBeNull();
    expect(screen.getAllByText("Sprints")).toHaveLength(2);
    const sprints = state.lists.filter((l) => l.parentId === id);
    for (const sprint of sprints) {
      expect(screen.getAllByRole("link", { name: sprint.name })).toHaveLength(1);
      expect(screen.getByRole("button", { name: `Ações da sprint ${sprint.name}` })).toBeTruthy();
    }
  });

  it("«Fechar sprint…» nomeia a próxima pela regra do domínio, ou diz que ela ainda não existe", async () => {
    const id = pastaComSprints();
    await montar(id);

    fireEvent.click(screen.getByRole("button", { name: "Ações da sprint Sprint 1" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fechar sprint…" }));
    let dialogo = screen.getByRole("alertdialog", { name: "Fechar a sprint “Sprint 1”?" });
    expect(dialogo.textContent).not.toContain("A próxima sprint ainda não existe");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));

    fireEvent.click(screen.getByRole("button", { name: "Ações da sprint Sprint 2" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fechar sprint…" }));
    dialogo = screen.getByRole("alertdialog", { name: "Fechar a sprint “Sprint 2”?" });
    expect(dialogo.textContent).toContain("A próxima sprint ainda não existe: ela é criada agora.");
  });

  it("fechar a sprint avisa no Toast da página e leva o foco ao nome dela (o ⋯ sai com ela fechada)", async () => {
    const id = pastaComSprints();
    await montar(id);

    fireEvent.click(screen.getByRole("button", { name: "Ações da sprint Sprint 1" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fechar sprint…" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Fechar sprint" }));
    });

    expect(screen.getByText(/^Sprint fechada: /)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ações da sprint Sprint 1" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: "Sprint 1" }));
  });

  it("desabilitar as sprints avisa no Toast da página e devolve o foco ao ⋯ da Pasta", async () => {
    const id = pastaComSprints();
    await montar(id);

    fireEvent.click(screen.getByRole("button", { name: "Desabilitar sprints" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Desabilitar" }));
    });

    expect(screen.getByText("Sprints desabilitadas.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nova sprint" })).toBeNull();
    expect(document.activeElement).toBe(acoesDaPasta());
  });
});

describe("Pasta — o caminho de volta e a Lixeira (WP4, PADRÕES §1)", () => {
  it("arquivada, a primária é «Desarquivar» (no lugar do «Criar»), e o ⋯ não a repete", async () => {
    const id = pastaNova();
    expect(archiveContainer(state, dono, "folder", id).ok).toBe(true);
    await montar(id);

    expect(within(cabecalho()).queryByRole("button", { name: "Criar nesta Pasta" })).toBeNull();
    expect(within(cabecalho()).getByRole("button", { name: "Desarquivar" })).toBeTruthy();
    fireEvent.click(acoesDaPasta());
    expect(screen.queryByRole("menuitem", { name: "Desarquivar" })).toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    await act(async () => {
      fireEvent.click(within(cabecalho()).getByRole("button", { name: "Desarquivar" }));
    });
    expect(screen.getByText("Pasta desarquivada.")).toBeTruthy();
  });

  it("na lixeira, a primária é «Restaurar», e o ⋯ não oferece «Enviar à lixeira»", async () => {
    const id = pastaNova();
    expect(trashContainer(state, dono, "folder", id).ok).toBe(true);
    await montar(id);

    expect(within(cabecalho()).getByRole("button", { name: "Restaurar" })).toBeTruthy();
    fireEvent.click(acoesDaPasta());
    expect(screen.queryByRole("menuitem", { name: "Enviar à lixeira" })).toBeNull();
  });

  it("arquivar a Pasta com conteúdo diz no aviso quanto ficou arquivado junto (PADRÕES §13)", async () => {
    const id = pastaNova();
    await montar(id);
    fireEvent.click(acoesDaPasta());
    fireEvent.click(screen.getByRole("menuitem", { name: "Arquivar" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Arquivar" }));
    });
    expect(screen.getByText("Pasta arquivada. 1 Lista ficou arquivada.")).toBeTruthy();
  });

  it("o link «Ver na lixeira» leva à Lixeira recortada por esta Pasta e conta também o que mora numa Subpasta", async () => {
    const id = pastaNova();
    const sub = createFolder(state, dono, { name: "Sub", parentType: "folder", parentId: id });
    if (!sub.ok) throw new Error(sub.error);
    const lista = createList(state, dono, { name: "Dentro da Sub", parentType: "folder", parentId: sub.value.id });
    if (!lista.ok) throw new Error(lista.error);
    lista.value.lifecycle = "naLixeira";
    await montar(id);

    const link = screen.getByRole("link", { name: "Ver 1 item desta Pasta na lixeira" });
    expect(link.getAttribute("href")).toBe(`/configuracoes/lixeira?origem=${id}`);
    // Um link com cara de link: o sublinhado à vista (BotaoLink variant="link").
    expect(link.className).toContain("btn-link");
  });
});

describe("Pasta — a sprint fechada e a Lista sem período (segunda passada, U-252)", () => {
  it("a sprint fechada diz «fechada» na régua (o selo dizia «arquivado»)", async () => {
    const id = pastaComSprints();
    await montar(id);
    fireEvent.click(screen.getByRole("button", { name: "Ações da sprint Sprint 1" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fechar sprint…" }));
    const dialogo = screen.getByRole("alertdialog", { name: "Fechar a sprint “Sprint 1”?" });
    expect(dialogo.textContent).toContain("A sprint fica fechada, só para consulta.");
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Fechar sprint" }));
    });
    const linha = screen.getByRole("link", { name: "Sprint 1" }).closest("li") as HTMLElement;
    expect(within(linha).getByText("fechada")).toBeTruthy();
    // Fechamento · Frente B (U-272): o selo agora concorda ("arquivada" para a Lista); a sprint fechada não leva nenhum dos dois.
    expect(within(linha).queryByText(/^arquivad[oa]$/)).toBeNull();
  });

  it("a Lista que já existia, sem período, fica fora da sequência: numa régua própria, depois das sprints, e ainda fecha pelo ⋯", async () => {
    const pasta = createFolder(state, dono, { name: "Ciclos", parentType: "space", parentId: "spc_com" });
    if (!pasta.ok) throw new Error(pasta.error);
    const antiga = createList(state, dono, { name: "Backlog antigo", parentType: "folder", parentId: pasta.value.id });
    if (!antiga.ok) throw new Error(antiga.error);
    expect(createTask(state, dono, { listId: antiga.value.id, title: "Pendência antiga" }).ok).toBe(true);
    expect(enableSprints(state, dono, pasta.value.id, 14).ok).toBe(true);
    expect(createNextSprint(state, dono, pasta.value.id).ok).toBe(true);
    await montar(pasta.value.id);

    const regua = screen.getByText("Listas sem período");
    const secao = regua.closest("section") as HTMLElement;
    expect(within(secao).getByRole("link", { name: /Backlog antigo/ })).toBeTruthy();
    // Na régua das Sprints só a sprint datada.
    const sprints = screen.getAllByText("Sprints")[0]?.closest("section") as HTMLElement;
    expect(within(sprints).queryByText("Backlog antigo")).toBeNull();
    expect(within(sprints).getByRole("link", { name: "Sprint 1" })).toBeTruthy();

    // Revisão: a régua própria guarda o ⋯ "Fechar sprint…" (o domínio fecha a Lista sem período), e a confirmação diz
    // para onde vão as abertas: a primeira sprint datada.
    fireEvent.click(within(secao).getByRole("button", { name: "Ações da sprint Backlog antigo" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Fechar sprint…" }));
    const dialogo = screen.getByRole("alertdialog", { name: "Fechar a sprint “Backlog antigo”?" });
    expect(dialogo.textContent).toContain("1 Tarefa aberta vai para “Sprint 1”");
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Fechar sprint" }));
    });
    const linha = within(secao).getByRole("link", { name: "Backlog antigo" }).closest("li") as HTMLElement;
    expect(within(linha).getByText("fechada")).toBeTruthy();
    expect(within(linha).queryByRole("button", { name: "Ações da sprint Backlog antigo" })).toBeNull();
    // A Tarefa foi para a Sprint 1, e o foco voltou ao nome da Lista fechada (o ⋯ saiu com ela).
    expect(within(sprints).getByRole("link", { name: "Sprint 1" }).closest("li")?.textContent).toContain("1 aberta");
    expect(document.activeElement).toBe(within(secao).getByRole("link", { name: "Backlog antigo" }));
  });
});

describe("Pasta — o cabeçalho conta todas as Listas, também com sprints (terceira passada · P3-7, r2-escritor-a-2-06)", () => {
  /** A Pasta com a Lista "Backlog" (sem período), depois as sprints ligadas e duas sprints datadas. */
  function pastaComSprintsESemPeriodo(parentType: "space" | "folder" = "space", parentId = "spc_com"): string {
    const pasta = createFolder(state, dono, { name: "Ciclos contados", parentType, parentId });
    if (!pasta.ok) throw new Error(pasta.error);
    const backlog = createList(state, dono, { name: "Backlog", parentType: "folder", parentId: pasta.value.id });
    if (!backlog.ok) throw new Error(backlog.error);
    expect(enableSprints(state, dono, pasta.value.id, 14).ok).toBe(true);
    expect(createNextSprint(state, dono, pasta.value.id).ok).toBe(true);
    expect(createNextSprint(state, dono, pasta.value.id).ok).toBe(true);
    return pasta.value.id;
  }

  it("com sprints, duas sprints datadas e uma Lista sem período, o cabeçalho diz «3 Listas · 0 Subpastas»", async () => {
    const id = pastaComSprintsESemPeriodo();
    await montar(id);
    expect(screen.getByText("Listas sem período")).toBeTruthy();
    expect(cabecalho().textContent).toContain("3 Listas · 0 Subpastas");
  });

  it("na Subpasta com sprints, «3 Listas»", async () => {
    const mae = createFolder(state, dono, { name: "Mãe", parentType: "space", parentId: "spc_com" });
    if (!mae.ok) throw new Error(mae.error);
    const id = pastaComSprintsESemPeriodo("folder", mae.value.id);
    await montar(id);
    expect(cabecalho().textContent).toContain("3 Listas");
    expect(cabecalho().textContent).not.toMatch(/\d+ Subpastas?/);
  });

  it("com as sprints desligadas, continua «3 Listas»", async () => {
    const id = pastaComSprintsESemPeriodo();
    expect(disableSprints(state, dono, id).ok).toBe(true);
    await montar(id);
    expect(cabecalho().textContent).toContain("3 Listas · 0 Subpastas");
  });
});
