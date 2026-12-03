// @vitest-environment jsdom
/**
 * 10-09 (2.1.9, D-17) — a página do Espaço no formato da página da Pasta:
 * seções Listas e Pastas, menu "Criar", "Privado" como selo, Painéis só quando
 * houver, e cada grupo na ordem gravada (`irmaosOrdenados`).
 *
 * Molde de `visibilidade-na-tela.test.tsx`: `buildSeed()`, `StoreProvider` de
 * verdade, zero rede. `next/navigation` é mockado para o teste ler o que
 * `openCreate` grava na URL (`router.replace`).
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { memberReachesContainer } from "@n1/dominio/derive";
import { documentosDoPai } from "@/features/estrutura/linha-de-documento";
import { archiveContainer, archiveDoc, createDoc, createFolder, createList, createSpace, trashDoc } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import EspacoPage from "@/app/(shell)/estrutura/espacos/[espaco]/page";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";
const COMERCIAL = "spc_com";

let state: DataState;

beforeEach(() => {
  state = buildSeed();
  replace.mockReset();
});

afterEach(() => {
  cleanup();
});

async function montar(espacoId: string, memberId = THIAGO) {
  // O servidor aceita o que a cópia aceitou (os gestos do ⋯ gravam de verdade nos testes do WP4).
  const transporte: Transporte = {
    gravar: vi.fn(async (pedido) => ({
      tipo: "estado" as const,
      resultado: pedido.resultado,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
    })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  const params = Promise.resolve({ espaco: espacoId });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <Suspense fallback="carregando">
          <EspacoPage params={params} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

/** Os nomes dos links de uma seção da página, na ordem em que aparecem. */
function linksDe(prefixo: string): string[] {
  return Array.from(document.querySelectorAll<HTMLAnchorElement>(`a[href^="${prefixo}"]`))
    .filter((a) => !a.getAttribute("href")!.endsWith("/configuracoes"))
    .map((a) => a.getAttribute("href")!.slice(prefixo.length));
}

function abrirMenuCriar() {
  fireEvent.click(screen.getByRole("button", { name: /Criar neste Espaço/ }));
}

/**
 * O cabeçalho do título da tela. Terceira passada · P3-2 (U-063): o selo mora nele, ao lado do h1 e fora do nome do
 * título; procurar o selo dentro do h1 deixaria a busca vazia.
 */
function cabecalhoDoTitulo(): HTMLElement {
  const cabecalho = screen.getByRole("heading", { level: 1 }).closest("header");
  if (!cabecalho) throw new Error("o h1 da tela fora do cabeçalho");
  return cabecalho;
}

describe("Página do Espaço — formato da Pasta (2.1.9)", () => {
  it("lista as Listas e depois as Pastas, cada grupo em régua, e não tem mais o painel «Atributos»", async () => {
    await montar(COMERCIAL);

    const listas = screen.getByText("Listas", { selector: "*" });
    const pastas = screen.getAllByText("Pastas")[0]!;
    // Listas vem antes de Pastas no documento (formato da Pasta; I4).
    expect(listas.compareDocumentPosition(pastas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.getByText("Prospecção")).toBeTruthy();
    expect(screen.getByText("Indicadores comerciais")).toBeTruthy();
    expect(screen.queryByText("Atributos")).toBeNull();
    expect(screen.queryByText("Criado por")).toBeNull();

    // Os atalhos seguem depois das Listas, na mesma seção.
    const ultimaLista = document.querySelector<HTMLAnchorElement>('a[href="/estrutura/listas/lst_pos_venda"]')!;
    const atalho = screen.getByText(/Caixa de Entrada do CRM/);
    expect(ultimaLista.compareDocumentPosition(atalho) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("mostra cada grupo na ordem de `order`: inverter duas Listas muda a ordem na tela", async () => {
    await montar(COMERCIAL);
    expect(linksDe("/estrutura/listas/")).toEqual(["lst_prospeccao", "lst_indicadores", "lst_pos_venda"]);
    cleanup();

    const lista = (id: string) => state.lists.find((l) => l.id === id)!;
    const primeira = lista("lst_prospeccao");
    const ultima = lista("lst_pos_venda");
    const [ordemA, ordemB] = [primeira.order, ultima.order];
    (primeira as { order: number }).order = ordemB;
    (ultima as { order: number }).order = ordemA;

    await montar(COMERCIAL);
    expect(linksDe("/estrutura/listas/")).toEqual(["lst_pos_venda", "lst_indicadores", "lst_prospeccao"]);
  });

  it("o menu «Criar neste Espaço» tem Lista, Pasta e Documento, nessa ordem, e «Lista» abre o diálogo com o Espaço já escolhido", async () => {
    await montar(COMERCIAL);
    abrirMenuCriar();

    const itens = screen.getAllByRole("menuitem").map((i) => i.textContent?.trim());
    expect(itens).toEqual(["Lista", "Pasta", "Documento"]);

    fireEvent.click(screen.getByRole("menuitem", { name: "Lista" }));
    expect(replace).toHaveBeenCalledTimes(1);
    const destino = new URL(String(replace.mock.calls[0]![0]), "http://x");
    expect(destino.searchParams.get("criar")).toBe(`lista:space:${COMERCIAL}`);
  });

  it("«Documento» pede o diálogo do Documento com o Espaço como pai (D-19-12)", async () => {
    await montar(COMERCIAL);
    abrirMenuCriar();
    fireEvent.click(screen.getByRole("menuitem", { name: "Documento" }));
    expect(replace).toHaveBeenCalledTimes(1);
    const destino = new URL(String(replace.mock.calls[0]![0]), "http://x");
    expect(destino.searchParams.get("criar")).toBe(`documento:space:${COMERCIAL}`);
  });

  it("«Pasta» pede a criação de uma Pasta dentro do Espaço", async () => {
    await montar(COMERCIAL);
    abrirMenuCriar();
    fireEvent.click(screen.getByRole("menuitem", { name: "Pasta" }));
    const destino = new URL(String(replace.mock.calls[0]![0]), "http://x");
    expect(destino.searchParams.get("criar")).toBe(`pasta:space:${COMERCIAL}`);
  });

  it("Espaço arquivado não tem «Criar», mas mostra o selo e tem «Desarquivar» como primária (PADRÕES §1)", async () => {
    expect(archiveContainer(state, THIAGO, "space", COMERCIAL).ok).toBe(true);
    await montar(COMERCIAL);
    expect(screen.queryByRole("button", { name: /Criar neste Espaço/ })).toBeNull();
    // Terceira passada · P3-2 (U-063): o selo mora no cabeçalho, ao lado do h1 (não dentro dele, no nome do título).
    expect(within(cabecalhoDoTitulo()).getByText("arquivado")).toBeTruthy();
    expect(within(screen.getByRole("heading", { level: 1 })).queryByText("arquivado")).toBeNull();
    expect(screen.getByRole("button", { name: "Desarquivar" })).toBeTruthy();
    // A volta é a primária: o ⋯ não a repete.
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    expect(screen.queryByRole("menuitem", { name: "Desarquivar" })).toBeNull();
  });

  it("um Espaço privado ganha o selo «Privado» ao lado do título, não uma linha de atributos", async () => {
    await montar("spc_mkt");
    const titulo = screen.getByRole("heading", { level: 1 });
    // Terceira passada · P3-2 (U-063): ao lado, fora do h1 (o nome do título é só o nome do Espaço).
    expect(within(cabecalhoDoTitulo()).getByText("Privado")).toBeTruthy();
    expect(within(titulo).queryByText("Privado")).toBeNull();
  });

  it("Espaço inexistente mostra «Espaço não encontrado.»", async () => {
    await montar("spc_nao_existe");
    expect(screen.getByText("Espaço não encontrado.")).toBeTruthy();
    // O que está NA lixeira abre (com o selo): a frase não manda procurar lá. Fechamento · Frente B: e não fala em
    // eliminação, porque a lixeira nunca elimina um Espaço (só Tarefas, `purgeExpiredTasks`).
    expect(screen.getByText("O endereço pode estar errado, ou você não tem acesso.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/eliminad/);
  });

  it("só mostra as Pastas que o Membro alcança", async () => {
    const privada = createFolder(state, THIAGO, { name: "Reservada", parentType: "space", parentId: COMERCIAL, isPrivate: true });
    expect(privada.ok).toBe(true);
    const id = privada.ok ? privada.value.id : "";
    expect(memberReachesContainer(state, "mem_tiago", "folder", id)).toBe(false);
    await montar(COMERCIAL, "mem_tiago");
    expect(screen.queryByText("Reservada")).toBeNull();
  });
});

/** Cria um Espaço com `listas` Listas e `pastas` Pastas diretas, pelas operações do domínio. */
function espacoCom(nome: string, listas: number, pastas: number): string {
  const espaco = createSpace(state, THIAGO, { name: nome });
  if (!espaco.ok) throw new Error(espaco.error);
  for (let i = 1; i <= listas; i++) {
    expect(createList(state, THIAGO, { name: `Lista ${i} de ${nome}`, parentType: "space", parentId: espaco.value.id }).ok).toBe(true);
  }
  for (let i = 1; i <= pastas; i++) {
    expect(createFolder(state, THIAGO, { name: `Pasta ${i} de ${nome}`, parentType: "space", parentId: espaco.value.id }).ok).toBe(true);
  }
  return espaco.value.id;
}

describe("Página do Espaço — o cabeçalho com AcoesDoCabecalho e o ciclo de vida no ⋯ (WP4)", () => {
  const abrirAcoes = () => fireEvent.click(screen.getByRole("button", { name: "Ações" }));
  const itensDoMenu = () => screen.getAllByRole("menuitem").map((i) => i.querySelector("span.block")?.textContent ?? "");

  it("Configurações é um atalho de ícone (o link continua com o nome) e Acessos mora no ⋯, com Arquivar e, no fim, Enviar à lixeira", async () => {
    await montar(COMERCIAL);

    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.getAttribute("href")).toBe(`/estrutura/espacos/${COMERCIAL}/configuracoes`);
    expect(configuracoes.textContent).toBe("");
    expect(screen.queryByRole("button", { name: "Acessos" })).toBeNull();

    abrirAcoes();
    expect(itensDoMenu()).toEqual(["Acessos", "Arquivar", "Enviar à lixeira"]);
    expect(screen.getByRole("menuitem", { name: "Enviar à lixeira" }).getAttribute("data-destrutivo")).toBe("true");
  });

  it("Arquivar um Espaço com conteúdo pede confirmação e diz quanto sai da operação (trabalho-33)", async () => {
    await montar(COMERCIAL);
    abrirAcoes();
    fireEvent.click(screen.getByRole("menuitem", { name: "Arquivar" }));

    const dialogo = screen.getByRole("alertdialog", { name: /Arquivar o Espaço/ });
    expect(dialogo.textContent).toMatch(/Listas/);
    expect(dialogo.textContent).toMatch(/Tarefas/);
    // Nada foi gravado antes de confirmar.
    expect(state.spaces.find((s) => s.id === COMERCIAL)?.lifecycle).toBe("ativo");

    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Arquivar" }));
    });
    expect(within(cabecalhoDoTitulo()).getByText("arquivado")).toBeTruthy();
    // PADRÕES §13 — o aviso quantifica a cascata, e as Subpastas contam à parte das Pastas.
    const aviso = screen.getByText(/^Espaço arquivado\. /);
    expect(aviso.textContent).toMatch(/ficaram arquivadas\.$/);
    expect(aviso.textContent).toMatch(/Subpastas?/);
    // O aviso flutua no pé do corpo (`AvisosFlutuantes`, filha direta do corpo) e não empurra as réguas.
    expect(aviso.closest(".avisos-flutuantes")?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  });

  it("Enviar à lixeira confirma antes, e um Espaço vazio arquiva no clique, sem diálogo", async () => {
    const id = espacoCom("Sem nada", 0, 0);
    await montar(id);
    abrirAcoes();
    fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira" }));
    expect(screen.getByRole("alertdialog", { name: /Enviar o Espaço “Sem nada” à lixeira/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    abrirAcoes();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Arquivar" }));
    });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(within(cabecalhoDoTitulo()).getByText("arquivado")).toBeTruthy();
  });

  it("uma Lista na lixeira não aparece entre as Listas nem na contagem, e um link leva à Lixeira (trabalho-30)", async () => {
    const id = espacoCom("Com lixo", 2, 0);
    const [primeira] = state.lists.filter((l) => l.parentId === id);
    primeira!.lifecycle = "naLixeira";
    await montar(id);

    expect(screen.getByText("1 Lista · 0 Pastas")).toBeTruthy();
    expect(screen.queryByText(primeira!.name)).toBeNull();
    // A Lixeira abre recortada por este Espaço: o link cumpre o "deste Espaço".
    expect(screen.getByRole("link", { name: "Ver 1 item deste Espaço na lixeira" }).getAttribute("href")).toBe(`/configuracoes/lixeira?origem=${id}`);
  });

  it("um Espaço na lixeira tem «Restaurar» como primária, e o ⋯ não oferece «Enviar à lixeira»", async () => {
    const id = espacoCom("Descartado", 1, 0);
    state.spaces.find((s) => s.id === id)!.lifecycle = "naLixeira";
    await montar(id);

    expect(screen.getByRole("button", { name: "Restaurar" })).toBeTruthy();
    abrirAcoes();
    expect(screen.queryByRole("menuitem", { name: "Enviar à lixeira" })).toBeNull();
  });
});

describe("Página do Espaço — Painéis, vazios e plural (2.1.9)", () => {
  it("sem Painel ancorado, nem a régua «Painéis» nem a dica aparecem", async () => {
    await montar(COMERCIAL);
    expect(screen.queryByText("Painéis")).toBeNull();
    expect(screen.queryByText(/Um Painel é criado em Painéis/)).toBeNull();
    expect(screen.queryByText(/Nenhum Painel/)).toBeNull();
  });

  it("com um Painel ancorado, aparece a régua «Painéis» com a contagem e o item", async () => {
    await montar("spc_ops");
    const regua = screen.getByText("Painéis");
    expect(regua).toBeTruthy();
    expect(regua.parentElement?.textContent).toContain("1");
    const painel = document.querySelector<HTMLAnchorElement>('a[href="/paineis/pnl_ops"]');
    expect(painel?.textContent).toContain("Operações");
  });

  it("um Espaço sem Lista nem Pasta mostra um só estado vazio, com «Nova Lista» e «Nova Pasta» em contorno (WP4, escritor-A-04)", async () => {
    const id = espacoCom("Vazio", 0, 0);
    await montar(id);

    expect(screen.getByText("Este Espaço está vazio.")).toBeTruthy();
    expect(screen.getByText("Crie uma Lista para começar, uma Pasta para agrupar Listas ou um Documento.")).toBeTruthy();
    // Um só sólido na tela: o «Criar» do cabeçalho. Os do vazio são de contorno.
    expect(screen.getByRole("button", { name: "Nova Lista" }).className).not.toContain("btn-solido");
    expect(screen.getByRole("button", { name: "Nova Pasta" }).className).not.toContain("btn-solido");
    // Um só aviso: nenhuma das duas réguas, nem as linhas de grupo vazio.
    expect(screen.queryByText("Nenhuma Lista.")).toBeNull();
    expect(screen.queryByText("Nenhuma Pasta.")).toBeNull();
    expect(screen.queryByText("Listas")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Nova Lista" }));
    const destino = new URL(String(replace.mock.calls[0]![0]), "http://x");
    expect(destino.searchParams.get("criar")).toBe(`lista:space:${id}`);
  });

  it("só sem Pastas: a régua «Pastas» diz «Nenhuma Pasta.» e as Listas seguem", async () => {
    const id = espacoCom("So listas", 1, 0);
    await montar(id);
    expect(screen.getByText("Nenhuma Pasta.")).toBeTruthy();
    expect(screen.queryByText("Nenhuma Lista.")).toBeNull();
    expect(screen.queryByText("Este Espaço está vazio.")).toBeNull();
    expect(screen.getByText("Lista 1 de So listas")).toBeTruthy();
  });

  it("só sem Listas: a régua «Listas» diz «Nenhuma Lista.» e as Pastas seguem", async () => {
    const id = espacoCom("So pastas", 0, 1);
    await montar(id);
    expect(screen.getByText("Nenhuma Lista.")).toBeTruthy();
    expect(screen.queryByText("Nenhuma Pasta.")).toBeNull();
    expect(screen.queryByText("Este Espaço está vazio.")).toBeNull();
    expect(screen.getByText("Pasta 1 de So pastas")).toBeTruthy();
  });

  it("um Espaço arquivado e vazio não oferece «Nova Lista»", async () => {
    const id = espacoCom("Arquivado vazio", 0, 0);
    expect(archiveContainer(state, THIAGO, "space", id).ok).toBe(true);
    await montar(id);
    expect(screen.getByText("Este Espaço está vazio.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Nova Lista" })).toBeNull();
  });

  it("o cabeçalho conta no plural certo: «1 Lista · 2 Pastas» e «2 Listas · 1 Pasta»", async () => {
    await montar(espacoCom("Um e dois", 1, 2));
    expect(screen.getByText("1 Lista · 2 Pastas")).toBeTruthy();
    cleanup();
    await montar(espacoCom("Dois e um", 2, 1));
    expect(screen.getByText("2 Listas · 1 Pasta")).toBeTruthy();
  });

  it("um atalho conta como Lista na seção: um Espaço só com atalho não está vazio", async () => {
    const id = espacoCom("Com atalho", 0, 0);
    const espaco = state.spaces.find((s) => s.id === id)!;
    (espaco as { shortcuts?: unknown }).shortcuts = state.spaces.find((s) => s.id === COMERCIAL)!.shortcuts;
    await montar(id);
    expect(screen.queryByText("Este Espaço está vazio.")).toBeNull();
    expect(screen.getByText(/Caixa de Entrada do CRM/)).toBeTruthy();
  });
});

/** Um Documento no estado de teste, sob o pai dado. */
function documento(titulo: string, parentId: string, parentType: "space" | "folder" = "space"): string {
  const r = createDoc(state, THIAGO, { title: titulo, parentType, parentId });
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
}

describe("Página do Espaço — a seção «Documentos» (19-06, D-19-10, D-19-12)", () => {
  it("lista os Documentos do Espaço na ordem gravada, com link, `title` com o nome completo e a data da última alteração", async () => {
    const longo = "Ata da reunião de planejamento do segundo semestre com todas as áreas comerciais e de entrega";
    const a = documento(longo, COMERCIAL);
    const b = documento("Briefing", COMERCIAL);
    state.docs.find((d) => d.id === a)!.order = 9;
    state.docs.find((d) => d.id === b)!.order = 2;
    await montar(COMERCIAL);

    expect(linksDe("/estrutura/documentos/")).toEqual([b, a]);
    const link = document.querySelector<HTMLAnchorElement>(`a[href="/estrutura/documentos/${a}"]`)!;
    expect(link.querySelector("[title]")?.getAttribute("title")).toBe(longo);
    expect(link.textContent).toContain("Atualizado em");
    const regua = screen.getByText("Documentos");
    expect(regua.parentElement?.textContent).toContain("2");
  });

  it("a seção vem depois das Pastas e antes dos Painéis", async () => {
    documento("Manual", "spc_ops");
    await montar("spc_ops");
    const pastas = screen.getAllByText("Pastas")[0]!;
    const documentos = screen.getByText("Documentos");
    const paineis = screen.getByText("Painéis");
    expect(pastas.compareDocumentPosition(documentos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(documentos.compareDocumentPosition(paineis) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("sem Documento, a seção diz «Nenhum Documento aqui.» com a dica do botão Criar", async () => {
    await montar(COMERCIAL);
    expect(screen.getByText("Documentos")).toBeTruthy();
    expect(screen.getByText("Nenhum Documento aqui.")).toBeTruthy();
    expect(screen.getByText("Crie um Documento pelo botão Criar.")).toBeTruthy();
  });

  it("um Espaço só com Documento não está vazio", async () => {
    const id = espacoCom("So documento", 0, 0);
    documento("Único", id);
    await montar(id);
    expect(screen.queryByText("Este Espaço está vazio.")).toBeNull();
    expect(linksDe("/estrutura/documentos/")).toHaveLength(1);
  });

  it("o Documento arquivado leva o selo «arquivado»; o da lixeira não aparece", async () => {
    const arquivado = documento("Antigo", COMERCIAL);
    const naLixeira = documento("Descartado", COMERCIAL);
    expect(archiveDoc(state, THIAGO, arquivado).ok).toBe(true);
    expect(trashDoc(state, THIAGO, naLixeira).ok).toBe(true);
    await montar(COMERCIAL);

    const link = document.querySelector<HTMLAnchorElement>(`a[href="/estrutura/documentos/${arquivado}"]`)!;
    expect(within(link).getByText("arquivado")).toBeTruthy();
    expect(document.querySelector(`a[href="/estrutura/documentos/${naLixeira}"]`)).toBeNull();
    expect(screen.queryByText("Descartado")).toBeNull();
  });

  it("um estado sem a coleção `docs` mostra a seção vazia e não quebra a página (A9)", async () => {
    delete (state as { docs?: unknown }).docs;
    await montar(COMERCIAL);
    expect(screen.getByText("Nenhum Documento aqui.")).toBeTruthy();
  });

  it("segunda barreira: o Documento de um pai que o Membro não alcança não entra na lista (T-19-26)", () => {
    const privada = createFolder(state, THIAGO, { name: "Reservada", parentType: "space", parentId: COMERCIAL, isPrivate: true });
    if (!privada.ok) throw new Error(privada.error);
    const id = documento("Segredo", privada.value.id, "folder");
    const pai = { type: "folder", id: privada.value.id } as const;
    expect(documentosDoPai(state, THIAGO, pai).map((d) => d.id)).toEqual([id]);
    expect(documentosDoPai(state, "mem_tiago", pai)).toEqual([]);
  });
});
