// @vitest-environment jsdom
/**
 * WP2 — a casca como a pessoa a usa: o painel de Configurações e o da IA com
 * Aprovações, o "estou aqui" da página cheia de uma Tarefa, Minhas Tarefas no
 * recorte "Abertas", o recolher do menu sem perder o foco, o título da aba, a
 * Dica do selo da IA, o atalho "/" que procura a busca da tela e a pílula que
 * some em /buscar. A casca de verdade (`AppShell`) sobre o `StoreProvider` de
 * verdade; o robô e o Guia ficam de fora (têm teste próprio).
 *
 * O endereço é controlável: `navegacao.rota` (caminho e busca) e um `replace`
 * que troca a busca de verdade (`useSearchParams` por `useSyncExternalStore`),
 * para o recorte de Minhas Tarefas seguir o endereço como no Next.
 *
 * Da fusão com o WP4: o endereço sem `?recorte=` (que a página abre em
 * "Abertas") também acende Minhas Tarefas, a Tarefa não encontrada leva ao
 * mesmo endereço do painel, e a busca de Minhas Tarefas é a busca da tela do
 * "/" (a da Lixeira tem o caso em `busca-e-lixeira-do-crm.test.tsx`).
 */

import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { memberSeesTask } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { ApprovalRequest } from "@n1/dominio/types";
import { StoreProvider, useSincronia } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import AprovacoesPage from "@/app/(shell)/ia/aprovacoes/page";
import TarefasPage from "@/app/(shell)/estrutura/tarefas/page";
import { RAIZ_DAS_CONFIGURACOES, SECOES_DAS_CONFIGURACOES } from "@/features/configuracoes/secoes-das-configuracoes";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { AppShell } from "@/features/shell/app-shell";
import { aprovacoesPendentes } from "@/features/shell/assuntos-do-trilho";
import { MINHAS_TAREFAS_HREF } from "@/features/shell/barra-global";
import { ServidorIndisponivel } from "@/features/shell/servidor-indisponivel";

vi.mock("@/features/shell/robo-flutuante", () => ({ RoboFlutuante: () => null }));
vi.mock("@/features/financeiro/guia/guia-do-financeiro-dialogo", () => ({
  GuiaDoFinanceiro: () => null,
  abrirGuiaDoFinanceiro: () => undefined,
}));
/*
  Segunda passada (revisão do U-004): o jsdom não lê os tokens, e a janela em que a casca espera o título da tela
  nova (`--dur-navegacao-max`, 30 s no tokens.css) seria 0. Só esse token é dublado; os outros seguem o de verdade.
*/
vi.mock("@/design/movimento", async (original) => {
  const real = await original<typeof import("@/design/movimento")>();
  return {
    ...real,
    lerDuracao: (token: string, opcoes?: { readonly medidor?: boolean }) => (token === "--dur-navegacao-max" ? 30_000 : real.lerDuracao(token, opcoes)),
  };
});

const navegacao = vi.hoisted(() => {
  const ouvintes = new Set<() => void>();
  const rota = { atual: "/", busca: new URLSearchParams() };
  const definirBusca = (proxima: URLSearchParams) => {
    rota.busca = proxima;
    for (const ouvinte of ouvintes) ouvinte();
  };
  return {
    rota,
    ouvintes,
    definirBusca,
    push: vi.fn(),
    replace: vi.fn((url: string) => definirBusca(new URLSearchParams(url.split("?")[1] ?? ""))),
  };
});
const { rota, push } = navegacao;
vi.mock("next/navigation", async () => {
  const React = await import("react");
  const assinar = (ouvinte: () => void) => {
    navegacao.ouvintes.add(ouvinte);
    return () => {
      navegacao.ouvintes.delete(ouvinte);
    };
  };
  return {
    usePathname: () => navegacao.rota.atual,
    useRouter: () => ({ replace: navegacao.replace, push: navegacao.push, prefetch: vi.fn() }),
    useSearchParams: () => React.useSyncExternalStore(assinar, () => navegacao.rota.busca, () => navegacao.rota.busca),
  };
});

const THIAGO = "mem_thiago";

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
};

let state: DataState;

function montar(ui: ReactElement, memberId = THIAGO) {
  return render(
    <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      {ui}
    </StoreProvider>,
  );
}

async function abrirCasca(caminho: string, conteudo: ReactElement | null = null, memberId = THIAGO) {
  const [semBusca = caminho, busca = ""] = caminho.split("?");
  rota.atual = semBusca;
  rota.busca = new URLSearchParams(busca);
  const tela = montar(<AppShell>{conteudo}</AppShell>, memberId);
  await screen.findByRole("navigation", { name: "Assuntos" });
  return tela;
}

const painel = () => screen.getByRole("complementary", { name: "Navegação" });
const trilho = () => within(screen.getByRole("navigation", { name: "Assuntos" }));
const barra = () => within(screen.getByRole("navigation", { name: "Minhas pendências" }));
/** O texto que o leitor de tela ouve como descrição (os ids do `aria-describedby`). */
const descricaoDe = (el: HTMLElement): string =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ")
    .trim();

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
  push.mockClear();
  navegacao.replace.mockClear();
  rota.busca = new URLSearchParams();
  document.title = "N1 Digital";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("WP2 — Configurações tem painel próprio", () => {
  it("em /configuracoes/papeis o painel lista as seções, Papéis é a atual, e o trilho diz Configurações (não Trabalho)", async () => {
    await abrirCasca("/configuracoes/papeis");
    const nav = within(painel());
    expect(nav.getByText("Configurações", { selector: "p" })).toBeTruthy();
    for (const secao of ["Espaço de Trabalho", "Membros", "Equipes", "Papéis", "Tags", "Campos", "Lixeira", "Auditoria"]) {
      expect(nav.getByRole("link", { name: secao })).toBeTruthy();
    }
    expect(nav.getByRole("link", { name: "Papéis" }).getAttribute("aria-current")).toBe("page");
    const trilho = within(screen.getByRole("navigation", { name: "Assuntos" }));
    expect(trilho.getByRole("link", { name: "Configurações" }).getAttribute("aria-current")).toBe("page");
    expect(trilho.getByRole("button", { name: "Trabalho" }).getAttribute("aria-current")).toBeNull();
    // A árvore de Espaços é do Trabalho.
    expect(nav.queryByText("Espaços")).toBeNull();
  });

  it("o título da aba diz a seção", async () => {
    await abrirCasca("/configuracoes/papeis");
    await waitFor(() => expect(document.title).toBe("Papéis · N1 Digital"));
  });

  it("o painel são os cartões da raiz: o mesmo destino, o mesmo nome e a mesma ordem, com a raiz na frente e sem a Caixa de Entrada", async () => {
    await abrirCasca("/configuracoes/papeis");
    const links = within(painel())
      .getAllByRole("link")
      .filter((link) => (link.getAttribute("href") ?? "").startsWith("/configuracoes"));
    expect(links.map((link) => [link.getAttribute("href"), link.textContent?.trim()])).toEqual([
      [RAIZ_DAS_CONFIGURACOES.href, RAIZ_DAS_CONFIGURACOES.titulo],
      ...SECOES_DAS_CONFIGURACOES.filter((secao) => secao.href !== "/crm/caixa-de-entrada/configuracoes").map((secao) => [secao.href, secao.titulo]),
    ]);
  });
});

describe("WP2 — o painel da IA", () => {
  it("Aprovações tem item próprio e acende na rota dela; Personalizar não acende ali", async () => {
    await abrirCasca("/ia/aprovacoes");
    const nav = within(painel());
    expect(nav.getByRole("link", { name: /^Aprovações/ }).getAttribute("aria-current")).toBe("page");
    expect(nav.getByRole("link", { name: "Personalizar" }).getAttribute("aria-current")).toBeNull();
  });

  it("o selo do trilho conta as Aprovações pendentes e diz o que conta (descrição), o mesmo número do item do painel", async () => {
    const pendentes = state.approvals.filter((a) => a.decision === undefined).length;
    expect(pendentes).toBeGreaterThan(0);
    await abrirCasca("/ia/chat");
    const ia = within(screen.getByRole("navigation", { name: "Assuntos" })).getByRole("button", { name: "IA" });
    const descricao = ia.getAttribute("aria-describedby");
    expect(descricao).toBeTruthy();
    const texto = descricao!.split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    expect(texto).toContain(`${pendentes} ${pendentes === 1 ? "Aprovação pendente" : "Aprovações pendentes"}`);
    expect(within(painel()).getByRole("link", { name: `Aprovações, ${pendentes} ${pendentes === 1 ? "pendente" : "pendentes"}` })).toBeTruthy();
  });

  it("o assunto IA não usa mais o balão de conversa", async () => {
    await abrirCasca("/");
    const ia = within(screen.getByRole("navigation", { name: "Assuntos" })).getByRole("button", { name: "IA" });
    expect(ia.querySelector("svg")?.getAttribute("class")).not.toContain("lucide-message-square");
    expect(ia.querySelector("svg")?.getAttribute("class")).toContain("lucide-sparkles");
  });
});

describe("WP2 — Minhas Tarefas", () => {
  it("o item do painel e o da barra levam ao recorte Abertas", async () => {
    await abrirCasca("/");
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("href")).toBe("/estrutura/tarefas?recorte=abertas");
    const barra = within(screen.getByRole("navigation", { name: "Minhas pendências" }));
    expect(barra.getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("href")).toBe("/estrutura/tarefas?recorte=abertas");
  });

  it("na página cheia de uma Tarefa, Minhas Tarefas não acende; a Lista dela acende na árvore, sem dizer que é a página atual", async () => {
    const tarefa = state.tasks.find((t) => state.lists.some((l) => l.id === t.listId && l.lifecycle === "ativo") && t.lifecycle === "ativo")!;
    await abrirCasca(`/estrutura/tarefas/${tarefa.id}`);
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBeNull();
    const barra = within(screen.getByRole("navigation", { name: "Minhas pendências" }));
    expect(barra.getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBeNull();
    const linhaDaLista = document.getElementById(`arvore-no-${tarefa.listId}`);
    expect(linhaDaLista?.getAttribute("data-ativo")).toBe("true");
    expect(linhaDaLista?.getAttribute("aria-current")).toBeNull();
  });

  it("a Dica da barra explica o que o número conta («N das M Tarefas abertas…»)", async () => {
    await abrirCasca("/");
    const link = barra().getByRole("link", { name: /^Minhas Tarefas/ });
    expect(descricaoDe(link)).toMatch(/^(\d+ das \d+ Tarefas abertas (está|estão) vencidas?|Todas as \d+ Tarefas abertas estão vencidas|Sua única Tarefa aberta|\d+ Tarefas abertas, nenhuma vencida|Nenhuma Tarefa aberta)/);
    // Sem camada do topo (o jsdom), a Dica põe o `title` de reserva: o mesmo texto, sem o travessão de antes.
    expect(link.getAttribute("title") ?? "").not.toContain("—");
  });

  it("acende só no recorte que abre: em «Todas que eu vejo» não é Minhas Tarefas (painel e barra)", async () => {
    await abrirCasca("/estrutura/tarefas?recorte=todas");
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBeNull();
    expect(barra().getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBeNull();
    act(() => navegacao.definirBusca(new URLSearchParams("recorte=abertas")));
    await waitFor(() => expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBe("page"));
    expect(barra().getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBe("page");
  });

  it("sem ?recorte= (um link antigo, um endereço salvo) a tela abre em «Abertas» e acende no painel e na barra; com um recorte desconhecido, também", async () => {
    await abrirCasca("/estrutura/tarefas", <TarefasPage />);
    const abertas = () => screen.getByRole("tab", { name: /^Abertas/ });
    await waitFor(() => expect(abertas().getAttribute("aria-selected")).toBe("true"));
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBe("page");
    expect(barra().getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBe("page");

    act(() => navegacao.definirBusca(new URLSearchParams("recorte=que-nao-existe")));
    await waitFor(() => expect(abertas().getAttribute("aria-selected")).toBe("true"));
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBe("page");
    expect(barra().getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBe("page");
  });

  it("a Tarefa não encontrada leva a Minhas Tarefas pelo mesmo endereço do painel e da barra", async () => {
    await abrirCasca("/estrutura/tarefas/tsk_que_nao_existe", <NaoEncontrado oQue="Tarefa" />);
    const saida = await within(screen.getByRole("main")).findByRole("link", { name: "Minhas Tarefas" });
    expect(saida.getAttribute("href")).toBe(MINHAS_TAREFAS_HREF);
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("href")).toBe(MINHAS_TAREFAS_HREF);
  });

  it("o recorte É o do endereço: os links com ?recorte= funcionam de dentro da tela, e a aba grava o ?recorte=", async () => {
    await abrirCasca("/estrutura/tarefas?recorte=vencidas", <TarefasPage />);
    const aba = (nome: RegExp) => screen.getByRole("tab", { name: nome });
    await waitFor(() => expect(aba(/^Vencidas/).getAttribute("aria-selected")).toBe("true"));
    // "Minhas Tarefas" (painel ou barra) com a tela já aberta em Vencidas: o endereço muda, a aba acompanha.
    act(() => navegacao.definirBusca(new URLSearchParams("recorte=abertas")));
    await waitFor(() => expect(aba(/^Abertas/).getAttribute("aria-selected")).toBe("true"));
    // A aba grava o recorte no endereço, sem rolar.
    fireEvent.click(aba(/^Todas que eu vejo/));
    expect(navegacao.replace).toHaveBeenCalledWith("/estrutura/tarefas?recorte=todas", { scroll: false });
    await waitFor(() => expect(aba(/^Todas que eu vejo/).getAttribute("aria-selected")).toBe("true"));
    // "+ N em Todas que eu vejo" estando em Todas, e depois de volta a Abertas por um link: o endereço manda.
    act(() => navegacao.definirBusca(new URLSearchParams("recorte=abertas")));
    await waitFor(() => expect(aba(/^Abertas/).getAttribute("aria-selected")).toBe("true"));
  });
});

describe("WP2 — a Dica do trilho abre ao lado e não engole o clique no vizinho", () => {
  /** Os quadrados do trilho num trilho de 56 px, a 4 px um do outro; o balão onde o gancho o pôs. */
  const QUADROS: Record<string, { top: number; left: number; width: number; height: number }> = {
    trabalho: { top: 56, left: 10, width: 36, height: 36 },
    crm: { top: 96, left: 10, width: 36, height: 36 },
    ia: { top: 136, left: 10, width: 36, height: 36 },
  };
  /** Minhas Tarefas e o sino na barra global (a faixa de 40 px no topo da coluna). */
  const NA_BARRA: Record<string, { top: number; left: number; width: number; height: number }> = {
    "/estrutura/tarefas?recorte=abertas": { top: 4, left: 800, width: 120, height: 32 },
    "/notificacoes": { top: 4, left: 924, width: 32, height: 32 },
  };
  function retangulo(this: Element): DOMRect {
    const el = this as HTMLElement;
    const chave = el.getAttribute("data-trilho") ?? "";
    const r = el.hasAttribute("data-flutuante")
      ? { top: Number.parseFloat(el.style.top) || 0, left: Number.parseFloat(el.style.left) || 0, width: 90, height: 44 }
      : el.classList.contains("barra-global-item")
        ? (NA_BARRA[el.getAttribute("href") ?? ""] ?? { top: 0, left: 0, width: 0, height: 0 })
        : (QUADROS[chave] ?? { top: 0, left: 0, width: 0, height: 0 });
    return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height, toJSON: () => r } as DOMRect;
  }
  const cruza = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "showPopover", { configurable: true, writable: true, value: vi.fn() });
    Object.defineProperty(HTMLElement.prototype, "hidePopover", { configurable: true, writable: true, value: vi.fn() });
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(retangulo);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as { showPopover?: unknown }).showPopover;
    delete (HTMLElement.prototype as { hidePopover?: unknown }).hidePopover;
  });

  it("a Dica de Trabalho fica à direita, sem cruzar CRM; descer até CRM a fecha, e o clique no centro de CRM navega", async () => {
    await abrirCasca("/notificacoes");
    const trabalho = trilho().getByRole("button", { name: "Trabalho" });
    const crm = trilho().getByRole("button", { name: "CRM" });
    fireEvent.pointerEnter(trabalho, { pointerType: "mouse" });
    const balao = await waitFor(() => {
      const d = document.querySelector<HTMLElement>('[data-flutuante="dica"]');
      expect(d).not.toBeNull();
      return d!;
    });
    expect(balao.getAttribute("data-lado")).toBe("direita");
    expect(balao.hasAttribute("data-atravessavel")).toBe(true);
    for (const vizinho of [crm, trilho().getByRole("button", { name: "IA" })]) {
      expect(cruza(balao.getBoundingClientRect(), vizinho.getBoundingClientRect())).toBe(false);
    }
    // O ponteiro desce para o centro de CRM: a dica de Trabalho fecha e o clique chega a CRM.
    fireEvent.pointerLeave(trabalho, { pointerType: "mouse", clientX: 28, clientY: 114 });
    await waitFor(() => expect(document.querySelector('[data-flutuante="dica"]')).toBeNull());
    fireEvent.pointerDown(crm, { pointerType: "mouse" });
    fireEvent.click(crm);
    expect(push).toHaveBeenCalledWith("/crm/caixa-de-entrada");
  });

  it("o selo da IA, de duas linhas, também abre ao lado", async () => {
    expect(state.approvals.some((a) => a.decision === undefined)).toBe(true);
    await abrirCasca("/notificacoes");
    const ia = trilho().getByRole("button", { name: "IA" });
    fireEvent.pointerEnter(ia, { pointerType: "mouse" });
    const balao = await waitFor(() => {
      const d = document.querySelector<HTMLElement>('[data-flutuante="dica"]');
      expect(d?.textContent).toMatch(/Aprovaç(ão|ões) pendentes?/);
      return d!;
    });
    expect(balao.getAttribute("data-lado")).toBe("direita");
    expect(cruza(balao.getBoundingClientRect(), trilho().getByRole("button", { name: "CRM" }).getBoundingClientRect())).toBe(false);
  });

  it("na barra, a Dica de Minhas Tarefas abre à esquerda (no vão da barra) e a do sino, de uma linha, deixa o ponteiro passar", async () => {
    await abrirCasca("/");
    const minhas = barra().getByRole("link", { name: /^Minhas Tarefas/ });
    fireEvent.pointerEnter(minhas, { pointerType: "mouse" });
    await waitFor(() => expect(document.querySelector('[data-flutuante="dica"]')?.getAttribute("data-lado")).toBe("esquerda"));
    expect(document.querySelector('[data-flutuante="dica"]')?.hasAttribute("data-atravessavel")).toBe(true);
    fireEvent.pointerLeave(minhas, { pointerType: "mouse", clientX: 850, clientY: 120 });
    await waitFor(() => expect(document.querySelector('[data-flutuante="dica"]')).toBeNull());

    const sino = barra().getByRole("link", { name: /^Notificações/ });
    fireEvent.pointerEnter(sino, { pointerType: "mouse" });
    const balao = await waitFor(() => {
      const d = document.querySelector<HTMLElement>('[data-flutuante="dica"]');
      expect(d).not.toBeNull();
      return d!;
    });
    expect(balao.getAttribute("data-lado")).toBe("baixo");
    expect(balao.hasAttribute("data-atravessavel")).toBe(true);
    // Uma linha só: o nome. O número já está no nome do link ("Notificações, 88 avisos").
    expect(balao.textContent).toBe("Notificações");
  });
});

describe("WP2 — recolher e abrir o menu sem perder o foco", () => {
  it("o foco passa ao botão que ficou, e o estado é dito (aria-expanded)", async () => {
    // A preferência mora no navegador: parte do painel aberto.
    window.localStorage.removeItem("n1:menu-recolhido");
    await abrirCasca("/");
    const recolher = screen.getByRole("button", { name: "Recolher o menu" });
    expect(recolher.getAttribute("aria-expanded")).toBe("true");
    expect(recolher.getAttribute("aria-controls")).toBe(painel().id);
    act(() => {
      recolher.focus();
      fireEvent.click(recolher);
    });
    const abrir = await screen.findByRole("button", { name: "Abrir o menu" });
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    await waitFor(() => expect(document.activeElement).toBe(abrir));
    act(() => {
      fireEvent.click(abrir);
    });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Recolher o menu" })));
  });

  it("com o mouse (clique com `detail` 1), o foco não é posto no outro botão: a Dica dele não abre longe do ponteiro", async () => {
    window.localStorage.removeItem("n1:menu-recolhido");
    await abrirCasca("/");
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Recolher o menu" }), { detail: 1 });
    });
    const abrir = await screen.findByRole("button", { name: "Abrir o menu" });
    // Um quadro depois, o foco continua onde o clique o deixou (não foi levado ao "Abrir o menu").
    await new Promise((pronto) => setTimeout(pronto, 20));
    expect(document.activeElement).not.toBe(abrir);
    act(() => {
      fireEvent.click(abrir, { detail: 1 });
    });
    await screen.findByRole("button", { name: "Recolher o menu" });
    await new Promise((pronto) => setTimeout(pronto, 20));
    expect(document.activeElement).not.toBe(screen.getByRole("button", { name: "Recolher o menu" }));
  });
});

describe("WP2 — o painel acompanha o endereço", () => {
  it("a linha atual vem à vista (scrollIntoView, só o necessário) a cada troca de endereço", async () => {
    const rolar = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, writable: true, value: rolar });
    try {
      const [primeira, segunda] = state.lists.filter((l) => l.lifecycle === "ativo" && l.parentType === "space");
      const tela = await abrirCasca(`/estrutura/listas/${primeira!.id}`);
      await waitFor(() => expect(rolar).toHaveBeenCalledWith({ block: "nearest" }));
      expect(rolar.mock.contexts.at(-1)).toBe(document.getElementById(`arvore-no-${primeira!.id}`));
      rota.atual = `/estrutura/listas/${segunda!.id}`;
      tela.rerender(
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
          <AppShell>{null}</AppShell>
        </StoreProvider>,
      );
      await waitFor(() => expect(rolar.mock.contexts.at(-1)).toBe(document.getElementById(`arvore-no-${segunda!.id}`)));
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
    }
  });

  it("ao sair da casca, o título da aba volta ao de antes (a página pública chega com o próprio)", async () => {
    document.title = "Formulário de inscrição";
    const tela = await abrirCasca("/configuracoes/papeis");
    await waitFor(() => expect(document.title).toBe("Papéis · N1 Digital"));
    tela.unmount();
    expect(document.title).toBe("Formulário de inscrição");
  });
});

describe("WP2 — o grupo Chats do painel da IA", () => {
  it("sem Sessão nenhuma, diz «Nenhum chat ainda.»", async () => {
    state.chatSessions = state.chatSessions.filter((s) => s.ownerMemberId !== THIAGO);
    state.chatFolders = state.chatFolders.filter((f) => f.ownerMemberId !== THIAGO);
    await abrirCasca("/ia/chat");
    expect(within(painel()).getByText("Nenhum chat ainda.")).toBeTruthy();
  });

  it("com todas as Sessões em pastas, diz «Nenhum chat fora de pasta.»", async () => {
    state.chatSessions = state.chatSessions.map((s) => (s.ownerMemberId === THIAGO && !s.folderId ? { ...s, folderId: "cfd_propostas" } : s));
    await abrirCasca("/ia/chat");
    expect(within(painel()).getByText("Nenhum chat fora de pasta.")).toBeTruthy();
    expect(within(painel()).queryByText("Nenhum chat ainda.")).toBeNull();
  });

  it("o menu da pasta põe «Excluir pasta» no fim, depois de um separador", async () => {
    await abrirCasca("/ia/chat");
    fireEvent.click(within(painel()).getByRole("button", { name: "Ações de Propostas" }));
    const excluir = screen.getByRole("menuitem", { name: "Excluir pasta" });
    expect(excluir.closest("li")?.previousElementSibling?.getAttribute("role")).toBe("separator");
    const itens = screen.getAllByRole("menuitem");
    expect(itens.at(-1)).toBe(excluir);
  });
});

describe("WP2 — as Aprovações: o cabeçalho e o selo do trilho contam o mesmo", () => {
  it("com uma Conferência do Resumo de uma conta que o Membro não vê, nenhum dos dois a conta", async () => {
    const JULIA = "mem_julia";
    const invisivel = state.tasks.find((t) => !memberSeesTask(state, JULIA, t.id));
    expect(invisivel).toBeTruthy();
    const base = state.approvals[0]!;
    state.approvals.push({
      ...base,
      id: "apr_conferencia_invisivel",
      decision: undefined,
      origin: { kind: "processTask", taskId: invisivel!.id, processStep: "resumo" },
    } as unknown as ApprovalRequest);
    const doEspaco = state.approvals.filter((a) => a.decision === undefined).length;
    const daJulia = aprovacoesPendentes(state, JULIA).length;
    expect(daJulia).toBe(doEspaco - 1);

    await abrirCasca("/ia/aprovacoes", <AprovacoesPage />, JULIA);
    // Fechamento · Frente D5 (U-064): o cabeçalho da tela concorda ("1 pendente", "3 pendentes"), e o teste aceita os dois.
    const cabecalho = await screen.findByText(/\d+ para você · \d+ pendentes?$/);
    const doCabecalho = Number(/· (\d+) pendentes?$/.exec(cabecalho.textContent ?? "")?.[1]);
    const ia = trilho().getByRole("button", { name: "IA" });
    const doSelo = daJulia > 0 ? Number(/(\d+) Aprovaç/.exec(descricaoDe(ia))?.[1]) : 0;
    expect(doCabecalho).toBe(daJulia);
    expect(doSelo).toBe(doCabecalho);
  });
});

describe("WP2 — os grupos do painel são rótulos, não caixas", () => {
  it("'Trabalho' e 'Espaços' não têm fundo nem borda de controle", async () => {
    await abrirCasca("/");
    for (const nome of ["Trabalho", "Espaços"]) {
      const rotulo = within(painel()).getByText(nome, { selector: "p" });
      const faixa = rotulo.parentElement as HTMLElement;
      expect(faixa.style.background).toBe("");
      expect(faixa.style.border).toBe("");
    }
  });

  it("o painel rola com a barra do sistema (não é mais `sem-barra`)", async () => {
    await abrirCasca("/");
    const cascata = painel().querySelector("nav");
    expect(cascata?.className).not.toContain("sem-barra");
  });
});

describe("WP2 — a barra global", () => {
  it("o '/' foca a busca que a tela declara, em vez de sair para /buscar", async () => {
    await abrirCasca(
      "/crm/caixa-de-entrada",
      <input aria-label="Buscar conversa" data-atalho-busca="" />,
    );
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Buscar conversa" }));
    expect(push).not.toHaveBeenCalled();
  });

  it("sem busca na tela, o '/' vai a /buscar", async () => {
    await abrirCasca("/notificacoes");
    fireEvent.keyDown(document.body, { key: "/" });
    expect(push).toHaveBeenCalledWith("/buscar");
  });

  it("a busca da tela ESCONDIDA (coluna recolhida) não engole a tecla: o '/' segue para /buscar", async () => {
    await abrirCasca("/crm/caixa-de-entrada", <input aria-label="Buscar conversa" data-atalho-busca="" />);
    const campo = screen.getByRole("textbox", { name: "Buscar conversa" });
    Object.defineProperty(campo, "checkVisibility", { configurable: true, value: () => false });
    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).not.toBe(campo);
    expect(push).toHaveBeenCalledWith("/buscar");
  });

  it("a busca da tela que não pega o foco também não engole a tecla", async () => {
    await abrirCasca("/crm/caixa-de-entrada", <input aria-label="Buscar conversa" data-atalho-busca="" />);
    const campo = screen.getByRole("textbox", { name: "Buscar conversa" });
    Object.defineProperty(campo, "focus", { configurable: true, value: () => {} });
    fireEvent.keyDown(document.body, { key: "/" });
    expect(push).toHaveBeenCalledWith("/buscar");
  });

  it("com a busca da tela à vista, a pílula não anuncia o '/' (nem na Dica, nem no <kbd>, nem no aria-keyshortcuts)", async () => {
    await abrirCasca("/crm/caixa-de-entrada", <input aria-label="Buscar conversa" data-atalho-busca="" />);
    const pilula = screen.getByRole("link", { name: "Buscar em tudo" });
    await waitFor(() => expect(pilula.hasAttribute("aria-keyshortcuts")).toBe(false));
    expect(pilula.querySelector("kbd")).toBeNull();
  });

  it("em Minhas Tarefas (a tela de verdade), o '/' foca «Buscar no recorte» em vez de ir a /buscar, e quem anuncia a tecla é o campo, não a pílula", async () => {
    await abrirCasca(MINHAS_TAREFAS_HREF, <TarefasPage />);
    const campo = await screen.findByRole("searchbox", { name: "Buscar no recorte" });
    expect(campo.getAttribute("aria-keyshortcuts")).toBe("/");
    const pilula = screen.getByRole("link", { name: "Buscar em tudo" });
    await waitFor(() => expect(pilula.hasAttribute("aria-keyshortcuts")).toBe(false));
    expect(pilula.querySelector("kbd")).toBeNull();

    fireEvent.keyDown(document.body, { key: "/" });
    expect(document.activeElement).toBe(campo);
    expect(push).not.toHaveBeenCalled();
  });

  it("o avatar da conta não tem o balão nativo (title): o nome do Membro é o rótulo", async () => {
    await abrirCasca("/");
    const membro = state.members.find((m) => m.id === THIAGO)!;
    const conta = barra().getByRole("button", { name: membro.displayName });
    expect(conta.hasAttribute("title")).toBe(false);
  });

  /*
    Fechamento · Frente C: era UM caso que montava a casca inteira duas vezes (em "/" e em "/buscar") e, com a máquina
    carregada (a suíte inteira e outros processos), passava dos 5 s. Agora são dois casos, cada um com UMA montagem, e
    um prazo próprio de 15 s só neles (montar a casca é o caso mais pesado do arquivo fora da segunda passada, que já
    tem o `PRAZO_DA_CASCA`). Nada mais muda: cada asserção continua, e uma que falhe continua falhando na hora.
  */
  it("a pílula tem nome e a tecla na Dica", { timeout: 15_000 }, async () => {
    await abrirCasca("/");
    const pilula = screen.getByRole("link", { name: "Buscar em tudo" });
    expect(pilula.getAttribute("aria-keyshortcuts")).toBe("/");
  });

  it("em /buscar a pílula não aparece (a página tem o campo)", { timeout: 15_000 }, async () => {
    await abrirCasca("/buscar");
    expect(screen.queryByRole("link", { name: "Buscar em tudo" })).toBeNull();
  });

  it("o leitor de tela ouve as Notificações sem 'item(ns)' nem travessão", async () => {
    await abrirCasca("/");
    const links = screen.getAllByRole("link", { name: /Notificações/ });
    for (const link of links) expect(link.textContent ?? "").not.toMatch(/item\(ns\)|—/);
  });
});

describe("WP2 — Servidor indisponível", () => {
  it("a ação principal é Tentar de novo; Sair da conta fica discreto, num formulário POST para /sair", () => {
    const aoTentar = vi.fn();
    render(<ServidorIndisponivel aoTentar={aoTentar} />);
    expect(screen.getByRole("heading", { name: "Servidor indisponível" })).toBeTruthy();
    const tentar = screen.getByRole("button", { name: "Tentar de novo" });
    expect(tentar.className).toContain("btn-solido");
    fireEvent.click(tentar);
    expect(aoTentar).toHaveBeenCalledTimes(1);
    // Enquanto recarrega: gira e não aceita outro clique.
    expect(tentar.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(tentar);
    expect(aoTentar).toHaveBeenCalledTimes(1);

    const sair = screen.getByRole("button", { name: "Sair da conta" });
    expect(sair.className).toContain("btn-link");
    const formulario = sair.closest("form");
    expect(formulario?.getAttribute("action")).toBe("/sair");
    expect(formulario?.getAttribute("method")).toBe("post");
  });
});

/* ── Segunda passada · G4 ─────────────────────────────────────────────────── */

/**
 * Os casos da segunda passada montam a casca inteira e fazem vários gestos: com a máquina carregada (a suíte
 * inteira, outros processos), passam dos 5 s padrão. O prazo é só deles (a nota do WP2 sobre a casca já previa
 * um prazo por arquivo se a lentidão voltasse).
 */
const PRAZO_DA_CASCA = { timeout: 20_000 } as const;

describe("Segunda passada · U-004 — o Tab começa pelo conteúdo, e o foco chega à tela nova", PRAZO_DA_CASCA, () => {
  /** A casca de verdade com o mesmo store, para trocar de rota sem remontar o StoreProvider. */
  function casca(conteudo: ReactElement) {
    return (
      <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        <AppShell>{conteudo}</AppShell>
      </StoreProvider>
    );
  }
  const focaveis = (): HTMLElement[] =>
    [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")].filter(
      (el) => el.tabIndex >= 0 && !el.hasAttribute("disabled"),
    );

  it("o primeiro focável da casca é «Pular para o conteúdo», que leva o foco ao título da tela sem mexer no endereço", async () => {
    await abrirCasca("/estrutura", <h1>Visão geral de teste</h1>);
    const pular = focaveis()[0] as HTMLAnchorElement;
    expect(pular.textContent).toBe("Pular para o conteúdo");
    expect(pular.getAttribute("href")).toBe("#conteudo");
    expect(document.getElementById("conteudo")?.tagName).toBe("MAIN");
    fireEvent.click(pular);
    const titulo = screen.getByRole("heading", { level: 1, name: "Visão geral de teste" });
    expect(document.activeElement).toBe(titulo);
    expect(titulo.getAttribute("tabindex")).toBe("-1");
    expect(push).not.toHaveBeenCalled();
  });

  it("trocar de tela leva o foco ao h1 da nova (vindo do trilho), mas a primeira carga não mexe no foco e o campo que já pegou o foco fica com ele", async () => {
    rota.atual = "/estrutura";
    const tela = render(casca(<h1>Primeira tela</h1>));
    await screen.findByRole("heading", { level: 1, name: "Primeira tela" });
    expect(document.activeElement).toBe(document.body);

    trilho().getByRole("button", { name: "CRM" }).focus();
    rota.atual = "/crm/contatos";
    tela.rerender(casca(<h1>Contatos de teste</h1>));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Contatos de teste" })));

    rota.atual = "/buscar";
    tela.rerender(
      casca(
        <>
          <h1>Buscar de teste</h1>
          {/* A tela que põe o foco num campo ao chegar (como a de /buscar). */}
          <input aria-label="Termo de teste" autoFocus />
        </>,
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Termo de teste" })));
  });

  it("só a busca do endereço mudando é a mesma tela: o foco fica onde estava", async () => {
    rota.atual = "/estrutura/tarefas";
    const tela = render(casca(<h1>Minhas Tarefas de teste</h1>));
    await screen.findByRole("heading", { level: 1, name: "Minhas Tarefas de teste" });
    const recolher = screen.getByRole("button", { name: "Recolher o menu" });
    recolher.focus();
    act(() => navegacao.definirBusca(new URLSearchParams("recorte=vencidas")));
    tela.rerender(casca(<h1>Minhas Tarefas de teste</h1>));
    expect(document.activeElement).toBe(recolher);
  });

  it("revisão: a ficha que troca o esqueleto depois do foco (a resposta da api) recebe o foco de volta; a pessoa que move o foco encerra isso", async () => {
    rota.atual = "/estrutura";
    const tela = render(casca(<h1>Primeira tela</h1>));
    await screen.findByRole("heading", { level: 1, name: "Primeira tela" });
    trilho().getByRole("button", { name: "CRM" }).focus();

    // A ficha de Contato aberta sem cache: o esqueleto com o título genérico enquanto a api não responde.
    rota.atual = "/crm/contatos/ctt_teste";
    tela.rerender(
      casca(
        <div>
          <h1>Contato</h1>
        </div>,
      ),
    );
    const esqueleto = screen.getByRole("heading", { level: 1, name: "Contato" });
    await waitFor(() => expect(document.activeElement).toBe(esqueleto));

    // A resposta chega e a página devolve OUTRA árvore: o h1 que tinha o foco sai, e o foco vai ao novo (não ao body).
    tela.rerender(
      casca(
        <section>
          <h1>Fulana de teste</h1>
        </section>,
      ),
    );
    expect(esqueleto.isConnected).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Fulana de teste" })));

    // A pessoa levou o foco a outro lugar: dali em diante ele é dela. Mesmo que caia depois (ela clicou no vazio),
    // a troca seguinte da árvore não o puxa de volta ao título.
    const recolher = screen.getByRole("button", { name: "Recolher o menu" });
    recolher.focus();
    expect(document.activeElement).toBe(recolher);
    recolher.blur();
    tela.rerender(
      casca(
        <article>
          <h1>Fulana de teste, outra versão</h1>
        </article>,
      ),
    );
    await act(async () => {
      await new Promise((resolver) => setTimeout(resolver, 0));
    });
    expect(document.activeElement).toBe(document.body);
  });
});

describe("Segunda passada · U-005 — a faixa de sincronia", PRAZO_DA_CASCA, () => {
  it("depois de três leituras de fundo seguidas que falham, a faixa diz que perdeu o servidor, com a hora da última boa e «Tentar de novo»; some quando ele volta", async () => {
    let sincronia: ReturnType<typeof useSincronia> | null = null;
    function Espiao() {
      sincronia = useSincronia();
      return <h1>Tela de teste</h1>;
    }
    await abrirCasca("/estrutura", <Espiao />);
    await screen.findByRole("heading", { level: 1, name: "Tela de teste" });
    expect(screen.queryByText(/Sem conexão com o servidor/)).toBeNull();
    // Com tudo em dia, a região viva existe, vazia e sem o papel de aviso.
    expect(screen.queryAllByRole("status").some((el) => el.classList.contains("faixa-de-sincronia-texto"))).toBe(false);

    for (let vez = 0; vez < 2; vez += 1) {
      await act(async () => {
        await sincronia?.tentarDeNovo();
      });
    }
    // Duas falhas ainda não são "sem conexão": a próxima pergunta pode dar certo.
    expect(screen.queryByText(/Sem conexão com o servidor/)).toBeNull();
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });
    const faixa = (await screen.findByText(/Sem conexão com o servidor/)).closest("p") as HTMLElement;
    expect(faixa.getAttribute("role")).toBe("status");
    expect(faixa.textContent).toMatch(/^Sem conexão com o servidor, tentando de novo · atualizado às \d{2}:\d{2}/);
    expect(faixa.textContent).not.toContain("—");

    // A tentativa manual que também falha diz isso; a que dá certo tira a faixa.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(screen.getByText(/também falhou/)).toBeTruthy());
    vi.mocked(transporte.hidratar).mockResolvedValueOnce({ data: state, revisao: 2, ordens: {}, memberId: THIAGO });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(screen.queryByText(/Sem conexão com o servidor/)).toBeNull());
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();

    // Revisão: a queda seguinte nasce sem a tentativa da queda de antes ("A tentativa das HH:MM também falhou.").
    for (let vez = 0; vez < 3; vez += 1) {
      await act(async () => {
        await sincronia?.tentarDeNovo();
      });
    }
    const outraFaixa = (await screen.findByText(/Sem conexão com o servidor/)).closest("p") as HTMLElement;
    expect(outraFaixa.textContent).not.toContain("também falhou");
  });

  it("revisão: a sessão que acabou não é queda do servidor; a faixa diz para entrar de novo, com o link que volta à tela, e sai com a primeira leitura boa", async () => {
    let sincronia: ReturnType<typeof useSincronia> | null = null;
    function Espiao() {
      sincronia = useSincronia();
      return <h1>Tela de teste</h1>;
    }
    await abrirCasca("/estrutura/tarefas?recorte=vencidas", <Espiao />);
    await screen.findByRole("heading", { level: 1, name: "Tela de teste" });

    // Uma leitura só, sem esperar o limiar: sem sessão, nada que se tente aqui resolve.
    vi.mocked(transporte.hidratar).mockResolvedValueOnce({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });
    const faixa = (await screen.findByText("Sua sessão expirou. Entre de novo.")).closest("p") as HTMLElement;
    expect(faixa.getAttribute("role")).toBe("status");
    expect(screen.queryByText(/Sem conexão com o servidor/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).toBeNull();
    // Uma carga inteira para entrar (o `<a>` comum), e o login devolve à tela de onde a pessoa saiu.
    const entrar = screen.getByRole("link", { name: "Entrar" });
    expect(entrar.getAttribute("href")).toBe(`/entrar?para=${encodeURIComponent("/estrutura/tarefas?recorte=vencidas")}`);
    expect(sincronia?.semConexao).toBe(false);

    // A pessoa entrou de novo (noutra aba): a primeira leitura boa tira a faixa.
    vi.mocked(transporte.hidratar).mockResolvedValueOnce({ data: state, revisao: 2, ordens: {}, memberId: THIAGO });
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });
    await waitFor(() => expect(screen.queryByText(/Sua sessão expirou/)).toBeNull());
    expect(screen.queryByRole("link", { name: "Entrar" })).toBeNull();
  });
});

describe("Segunda passada · U-243 — a pasta do Chat é um rótulo, não o ancestral inerte da Estrutura", PRAZO_DA_CASCA, () => {
  it("o nome da pasta não diz «só navegação» nem fica desligado; a Sessão segue como link", async () => {
    await abrirCasca("/ia/chat");
    const nome = within(painel()).getByText("Propostas");
    const rotulo = nome.closest("span.app-base") as HTMLElement;
    expect(rotulo.getAttribute("aria-disabled")).toBeNull();
    expect(rotulo.getAttribute("title")).toBeNull();
    expect(within(painel()).queryByTitle("Nome exibido apenas para navegação.")).toBeNull();
  });
});

/* ── Terceira passada · P3-2 ─────────────────────────────────────────────────── */

/** A casca de verdade com o mesmo store, para trocar de rota (e sair dela) sem remontar o resto do teste. */
function cascaComOStore(conteudo: ReactElement | null) {
  return (
    <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      <AppShell>{conteudo}</AppShell>
    </StoreProvider>
  );
}

describe("Terceira passada · P3-2 · U-063 — o título da aba tem um dono só", PRAZO_DA_CASCA, () => {
  /** Uma página de fora da casca, com o `<title>` que o metadata do Next põe (um `<title>` do React, como o dele). */
  function PaginaPublica({ titulo }: { readonly titulo: string }) {
    return (
      <>
        <title>{titulo}</title>
        <h1>Política de Privacidade</h1>
      </>
    );
  }
  const titulosNoHead = () => [...document.head.querySelectorAll("title")].map((t) => t.textContent);

  it("o head tem um <title> só, o da tela aberta: trocar de tela troca o texto sem sobrar título velho, e a página de fora da casca fica com o dela", async () => {
    // As telas da casca não têm título no metadata (`app/(shell)/layout.tsx`): o head começa sem nenhum.
    for (const titulo of document.head.querySelectorAll("title")) titulo.remove();
    rota.atual = "/configuracoes/papeis";
    const tela = render(cascaComOStore(null));
    await screen.findByRole("navigation", { name: "Assuntos" });
    expect(titulosNoHead()).toEqual(["Papéis · N1 Digital"]);

    rota.atual = "/notificacoes";
    tela.rerender(cascaComOStore(null));
    await waitFor(() => expect(titulosNoHead()).toEqual(["Notificações · N1 Digital"]));

    // Para uma página pública (outro grupo de rotas): o título da casca sai com ela, e nenhum título vazio sobra na frente.
    tela.rerender(<PaginaPublica titulo="Política de Privacidade · N1 Digital" />);
    expect(titulosNoHead()).toEqual(["Política de Privacidade · N1 Digital"]);
    expect(document.title).toBe("Política de Privacidade · N1 Digital");

    // E de volta à casca.
    rota.atual = "/configuracoes/papeis";
    tela.rerender(cascaComOStore(null));
    await waitFor(() => expect(titulosNoHead()).toEqual(["Papéis · N1 Digital"]));
    expect(document.title).toBe("Papéis · N1 Digital");
  });

  it("o «Servidor indisponível», que o layout da casca mostra sem a casca, traz o próprio título", () => {
    for (const titulo of document.head.querySelectorAll("title")) titulo.remove();
    render(<ServidorIndisponivel aoTentar={vi.fn()} />);
    expect(titulosNoHead()).toEqual(["Servidor indisponível · N1 Digital"]);
  });
});

describe("Terceira passada · P3-2 · U-137 — o assunto de uma tela só não repete o nome", PRAZO_DA_CASCA, () => {
  it("em /paineis o painel não tem o rótulo «Painéis» em cima do link «Painéis», que acende; num assunto de várias telas o rótulo continua", async () => {
    const tela = await abrirCasca("/paineis");
    expect(within(painel()).queryByText("Painéis", { selector: "p" })).toBeNull();
    expect(within(painel()).getByRole("link", { name: "Painéis" }).getAttribute("aria-current")).toBe("page");
    tela.unmount();
    await abrirCasca("/ferramentas/grupos");
    expect(within(painel()).getByText("Ferramentas", { selector: "p" })).toBeTruthy();
    expect(within(painel()).getByRole("link", { name: "Grupos" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("Terceira passada · P3-2 · r2-trabalho-2-2-02 — Minhas Tarefas acende em todo recorte das minhas", PRAZO_DA_CASCA, () => {
  it.each(["vencidas", "hoje", "semana", "minhas"])("em ?recorte=%s, o item acende no painel e na barra", async (recorte) => {
    // Antes só «Abertas» acendia: trocar de aba na mesma tela apagava Minhas Tarefas do menu. «Todas que eu vejo» segue apagado (caso do WP2).
    await abrirCasca(`/estrutura/tarefas?recorte=${recorte}`);
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBe("page");
    expect(barra().getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBe("page");
  });

  it("a página cheia de uma Tarefa continua sem acender Minhas Tarefas, com qualquer recorte no endereço", async () => {
    const tarefa = state.tasks.find((t) => t.lifecycle === "ativo")!;
    await abrirCasca(`/estrutura/tarefas/${tarefa.id}?recorte=vencidas`);
    expect(within(painel()).getByRole("link", { name: "Minhas Tarefas" }).getAttribute("aria-current")).toBeNull();
    expect(barra().getByRole("link", { name: /^Minhas Tarefas/ }).getAttribute("aria-current")).toBeNull();
  });
});

describe("Terceira passada · P3-2 · U-004 — o foco que cai volta ao título da tela nova", PRAZO_DA_CASCA, () => {
  it("o título continua na página e o foco cai no <body> sem gesto da pessoa, dentro da janela: a mutação seguinte o devolve ao h1", async () => {
    rota.atual = "/estrutura";
    const tela = render(cascaComOStore(<h1>Primeira tela</h1>));
    await screen.findByRole("heading", { level: 1, name: "Primeira tela" });
    trilho().getByRole("button", { name: "CRM" }).focus();

    rota.atual = "/crm/contatos/ctt_teste";
    tela.rerender(
      cascaComOStore(
        <div>
          <h1>Fulana de teste</h1>
        </div>,
      ),
    );
    const titulo = screen.getByRole("heading", { level: 1, name: "Fulana de teste" });
    await waitFor(() => expect(document.activeElement).toBe(titulo));

    // O foco cai sem gesto da pessoa (nenhum `focusin` noutro nó, nenhum clique), com o mesmo h1 na página: o caso que a
    // r2 mediu no Chrome (o body 2,5 s depois de abrir a ficha), e que a recuperação de antes não cobria.
    act(() => titulo.blur());
    expect(document.activeElement).toBe(document.body);
    expect(titulo.isConnected).toBe(true);
    tela.rerender(
      cascaComOStore(
        <div>
          <h1>Fulana de teste</h1>
          <p>Dados do Contato</p>
        </div>,
      ),
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1, name: "Fulana de teste" })));
  });

  it("o focus() do título que não pega na primeira vez tenta de novo no quadro seguinte e acaba no h1", async () => {
    rota.atual = "/estrutura";
    const tela = render(cascaComOStore(<h1>Primeira tela</h1>));
    await screen.findByRole("heading", { level: 1, name: "Primeira tela" });
    const crm = trilho().getByRole("button", { name: "CRM" });
    crm.focus();

    // O primeiro `focus()` de um h1 não pega (a tela ainda trocando no navegador); os seguintes, sim.
    const focarDeVerdade = HTMLElement.prototype.focus;
    let falhas = 1;
    const focar = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (this: HTMLElement, opcoes?: FocusOptions) {
      if (this.tagName === "H1" && falhas > 0) {
        falhas -= 1;
        return;
      }
      focarDeVerdade.call(this, opcoes);
    });
    try {
      rota.atual = "/crm/negocios/neg_teste";
      tela.rerender(cascaComOStore(<h1>Negócio de teste</h1>));
      const titulo = screen.getByRole("heading", { level: 1, name: "Negócio de teste" });
      await waitFor(() => expect(document.activeElement).toBe(titulo));
      expect(falhas).toBe(0);
    } finally {
      focar.mockRestore();
    }
  });
});

describe("Terceira passada · P3-2 · U-019 — a Sessão de Chat que não é linha da árvore acende o Chat", PRAZO_DA_CASCA, () => {
  it("em /ia/chat/<id> de uma Sessão que não existe, o Chat acende no painel; numa Sessão da árvore, só a linha dela acende", async () => {
    const tela = await abrirCasca("/ia/chat/ses_inexistente");
    expect(within(painel()).getByRole("link", { name: "Chat" }).getAttribute("aria-current")).toBe("page");
    tela.unmount();

    const sessao = state.chatSessions.find((s) => s.ownerMemberId === THIAGO && s.lifecycle !== "naLixeira" && !s.folderId);
    if (!sessao) throw new Error("o seed precisa de uma Sessão de Chat do Thiago fora de pasta");
    await abrirCasca(`/ia/chat/${sessao.id}`);
    expect(within(painel()).getByRole("link", { name: "Chat" }).getAttribute("aria-current")).toBeNull();
    expect(within(painel()).getByRole("link", { name: sessao.title }).getAttribute("aria-current")).toBe("page");
  });
});
