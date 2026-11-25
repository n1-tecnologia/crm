// @vitest-environment jsdom
/**
 * WP4 do pente fino — a página da Lista:
 *  - o cabeçalho é o `AcoesDoCabecalho`: "Configurações" vira atalho de ícone (o link continua com o
 *    nome), e o ⋯ "Ações" vem logo depois dele (o vídeo do Financeiro o acha assim), com Acessos, Nova
 *    Tarefa de modelo, Salvar como modelo e Mover para…;
 *  - nas Listas do Financeiro (outro pacote) o cabeçalho e a barra da conta ficam como eram;
 *  - "De modelo" saiu da barra de criação;
 *  - a trilha para no pai (o nome da Lista já é o título);
 *  - a Visualização aberta vai ao endereço (`?visao=`);
 *  - a recusa do servidor que chega depois do aviso verde toma o lugar dele (escritor-A-18), só para
 *    um gesto desta tela: a recusa local (o arrasto do Quadro, um gesto de outro componente) nunca
 *    diz "o servidor recusou";
 *  - a Lista arquivada tem "Desarquivar" como primária (PADRÕES §1);
 *  - o ⋯ da linha muda o Status numa seção "Mudar Status" e move de Lista por "Mover para outra Lista…".
 *
 * Da fusão com o WP5: com um `?visao=` já no endereço, a troca de Visualização é imediata; os avisos
 * flutuam no pé do corpo (`AvisosFlutuantes`) e não empurram o quadro; a coluna vazia do Quadro só diz
 * que está vazia (o "+" do cabeçalho é o único que cria ali, como no quadro de Negócios).
 *
 * Molde de `tarefa-salvando.test.tsx`: `StoreProvider` de verdade e um transporte que o teste controla.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { DIFERENCA_VAZIA } from "@n1/dominio";
import { effectiveListConfig, isTerminalCategory } from "@n1/dominio/derive";
import { CP, archiveContainer, changeTaskStatus } from "@n1/dominio/operations";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useRun } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

const roteador = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
/** A busca do endereço que a página lê. O `replace` deste teste não a muda: no Next ela chega depois, numa transição. */
const endereco = vi.hoisted(() => ({ busca: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/lst_prospeccao",
  useRouter: () => roteador,
  useSearchParams: () => endereco.busca,
}));

/** Os Canais das tabelas: nenhum neste arquivo (a Lista comum não pergunta). */
vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

const LISTA = "lst_prospeccao";

let state: DataState;
let dono: string;
/** O que o servidor responde a cada gravação: aceita, recusa a operação, ou falha (rede). */
let resposta: { readonly tipo: "aceita" } | { readonly tipo: "recusa" | "falha"; readonly erro: string };
/** Com uma promessa aqui, o transporte segura a resposta até ela resolver. */
let segurar: Promise<void> | null;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  roteador.replace.mockClear();
  roteador.push.mockClear();
  endereco.busca = new URLSearchParams();
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
  resposta = { tipo: "aceita" };
  segurar = null;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      if (segurar) await segurar;
      if (resposta.tipo === "recusa") {
        return { tipo: "diferenca", resultado: { ok: false, error: resposta.erro }, diferenca: DIFERENCA_VAZIA, revisao: pedido.revisao, revisaoAnterior: pedido.revisao };
      }
      if (resposta.tipo === "falha") return { tipo: "falha", erro: resposta.erro };
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

/** Um gesto de OUTRO componente (a árvore, o popup): roda uma operação no mesmo store, fora da página. */
function GestoDeFora({ operacao }: { readonly operacao: Parameters<ReturnType<typeof useRun>>[0] }) {
  const run = useRun();
  return (
    <button type="button" onClick={() => run(operacao)}>
      gesto de fora
    </button>
  );
}

async function montar(listaId = LISTA, extra: React.ReactNode = null) {
  const params = Promise.resolve({ lista: listaId });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        {extra}
        <Suspense fallback="carregando">
          <ListaPage params={params} />
        </Suspense>
      </StoreProvider>,
    );
  });
}

/** O ⋯ do cabeçalho: o primeiro "Ações" da página (as linhas têm "Mais opções de …"). */
const acoesDoCabecalho = () => screen.getAllByRole("button", { name: "Ações" })[0]!;
const nomesDoMenu = () => screen.getAllByRole("menuitem").map((i) => i.querySelector("span.block")?.textContent ?? "");
const umaTarefa = (listaId = LISTA): Task => state.tasks.find((t) => t.listId === listaId && t.parentTaskId === undefined && t.lifecycle === "ativo")!;

/** Pelo ⋯ da linha, escolhe um Status de destino que a Tarefa aceita e confirma. */
async function mudarStatusPeloMenu(tarefa: Task) {
  fireEvent.click(screen.getAllByRole("button", { name: `Mais opções de ${tarefa.title}` })[0]!);
  const nomes = new Set(effectiveListConfig(state, tarefa.listId)!.statusSet.definitions.map((d) => d.name));
  const item = screen
    .getAllByRole("menuitem")
    .find((i) => nomes.has(i.querySelector("span.block")?.textContent ?? "") && i.getAttribute("aria-disabled") !== "true");
  expect(item).toBeDefined();
  fireEvent.click(item!);
  await act(async () => {
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Mudar para/ }));
  });
}

describe("Página da Lista — o cabeçalho com AcoesDoCabecalho (WP4)", () => {
  it("«Configurações» é um atalho de ícone com o nome no link, e o ⋯ «Ações» vem logo depois dele", async () => {
    await montar();

    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.getAttribute("href")).toBe(`/estrutura/listas/${LISTA}/configuracoes`);
    expect(configuracoes.textContent).toBe("");
    // O vídeo do Financeiro: `link Configurações` → `following::button[@aria-label='Ações'][1]`.
    expect(configuracoes.compareDocumentPosition(acoesDoCabecalho()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Acessos não é mais botão solto no cabeçalho.
    expect(screen.queryByRole("button", { name: "Acessos" })).toBeNull();
  });

  it("o ⋯ tem (o link do Formulário), Acessos, Nova Tarefa de modelo, Salvar como modelo e, por último, Mover para…", async () => {
    await montar();
    fireEvent.click(acoesDoCabecalho());
    // A Lista de Prospecção do seed tem Formulário ativo: o atalho de copiar o link vem primeiro, como antes.
    expect(nomesDoMenu()).toEqual(["Copiar link do formulário", "Acessos", "Nova Tarefa de modelo", "Salvar como modelo", "Mover para…"]);
    // E o "Abrir formulário" continua um link com esse nome, entre as secundárias.
    expect(screen.getByRole("link", { name: "Abrir formulário" }).getAttribute("target")).toBe("_blank");
  });

  it("«Nova Tarefa de modelo» abre o diálogo de modelo, e a barra de criação não tem mais «De modelo»", async () => {
    await montar();
    expect(screen.queryByRole("button", { name: "De modelo" })).toBeNull();

    fireEvent.click(acoesDoCabecalho());
    fireEvent.click(screen.getByRole("menuitem", { name: "Nova Tarefa de modelo" }));
    expect(screen.getByRole("alertdialog", { name: "Nova Tarefa a partir de um modelo" })).toBeTruthy();
  });

  it("«Acessos» do ⋯ abre o diálogo de acessos, fora do cabeçalho", async () => {
    await montar();
    fireEvent.click(acoesDoCabecalho());
    fireEvent.click(screen.getByRole("menuitem", { name: "Acessos" }));
    const dialogo = screen.getByRole("dialog", { name: /^Acessos · Lista/ });
    expect(dialogo.closest(".sticky")).toBeNull();
  });

  it("a Lista conversacional não oferece «Nova Tarefa de modelo» (a Tarefa dela nasce de um Contato)", async () => {
    await montar("lst_pos_venda");
    fireEvent.click(acoesDoCabecalho());
    expect(nomesDoMenu()).not.toContain("Nova Tarefa de modelo");
  });

  it("a trilha para no pai: o nome da Lista não se repete ao lado do título", async () => {
    await montar();
    const nome = state.lists.find((l) => l.id === LISTA)!.name;
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
    expect(within(cabecalho).getAllByText(nome)).toHaveLength(1);
  });

  it("a Lista arquivada tem «Desarquivar» como primária, e o gesto a devolve à operação", async () => {
    expect(archiveContainer(state, dono, "list", LISTA).ok).toBe(true);
    await montar();

    const cabecalho = screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
    await act(async () => {
      fireEvent.click(within(cabecalho).getByRole("button", { name: "Desarquivar" }));
    });
    expect(await screen.findByText("Lista desarquivada.")).toBeTruthy();
    expect(within(cabecalho).queryByRole("button", { name: "Desarquivar" })).toBeNull();
  });
});

describe("Página da Lista — as Listas do Financeiro ficam como eram (outro pacote do pente fino)", () => {
  it("«Configurações» e «Acessos» à vista, o ⋯ sem Acessos nem Nova Tarefa de modelo, e «De modelo» na barra da conta", async () => {
    await montar(CP.listId);

    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.textContent).toBe("Configurações");
    expect(configuracoes.compareDocumentPosition(acoesDoCabecalho()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Acessos" })).toBeTruthy();

    fireEvent.click(acoesDoCabecalho());
    expect(nomesDoMenu()).not.toContain("Acessos");
    expect(nomesDoMenu()).not.toContain("Nova Tarefa de modelo");
    expect(nomesDoMenu().at(-1)).toBe("Mover para…");
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    // O campo da conta nova abre pela primária da lente e traz "De modelo", como antes.
    fireEvent.click(screen.getByRole("button", { name: /Nova conta/ }));
    expect(screen.getByRole("button", { name: "De modelo" })).toBeTruthy();
  });
});

describe("Página da Lista — a Visualização no endereço (WP4, trabalho-60)", () => {
  it("trocar para o Quadro grava ?visao=quadro sem rolar a página", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const chamada = roteador.replace.mock.calls.map((c) => String(c[0])).find((url) => url.includes("visao="));
    expect(chamada).toBeDefined();
    expect(new URL(chamada!, "http://x").searchParams.get("visao")).toBe("quadro");
    expect(screen.getAllByRole("tab", { selected: true })[0]?.textContent).toBe("Quadro");
  });

  it("com ?visao= já no endereço, a aba troca na hora, antes de o endereço chegar (o defeito que a fusão tirou de Minhas Tarefas)", async () => {
    endereco.busca = new URLSearchParams("visao=quadro");
    await montar();
    const ativa = () => screen.getAllByRole("tab", { selected: true })[0]?.textContent;
    expect(ativa()).toBe("Quadro");

    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Lista" }));
    });
    // O `replace` deste teste não muda o endereço (no Next ele chega depois, numa transição): a aba escolhida vale até lá.
    const ultima = roteador.replace.mock.calls.map((c) => String(c[0])).filter((url) => url.includes("visao=")).at(-1);
    expect(new URL(ultima!, "http://x").searchParams.get("visao")).toBe("lista");
    expect(ativa()).toBe("Lista");

    // De novo, a partir da segunda troca: o `?visao=quadro` que ainda está no endereço não puxa a aba de volta.
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Tabela" }));
    });
    expect(ativa()).toBe("Tabela");
  });
});

describe("Página da Lista — o ⋯ da linha (WP4, trabalho-41)", () => {
  it("os Status ficam na seção «Mudar Status», só com o nome, e «Mover para outra Lista…» abre o diálogo de mover", async () => {
    await montar();
    const tarefa = umaTarefa();
    fireEvent.click(screen.getAllByRole("button", { name: `Mais opções de ${tarefa.title}` })[0]!);

    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Mudar Status")).toBeTruthy();
    // Nenhum item de Status repete o verbo "Mover para": mover é mudar de LUGAR.
    expect(nomesDoMenu().filter((n) => n.startsWith("Mover para “"))).toHaveLength(0);
    // O motivo de um Status recusado vai na dica e na descrição, não em bloco embaixo do rótulo.
    for (const item of within(menu).getAllByRole("menuitem")) {
      if (item.getAttribute("aria-disabled") === "true" && item.getAttribute("title")) {
        expect(item.querySelector(".app-meta")).toBeNull();
      }
    }

    fireEvent.click(screen.getByRole("menuitem", { name: "Mover para outra Lista…" }));
    // O diálogo de mover abre pelo endereço (`useMoveTaskDialog`), o mesmo da ficha.
    const ultima = String(roteador.replace.mock.calls.at(-1)?.[0] ?? "");
    expect(new URL(ultima, "http://x").searchParams.get("mapear-status")).toBe(tarefa.id);
  });
});

describe("Página da Lista — a recusa do servidor depois do aviso verde (WP4, escritor-A-18)", () => {
  it("mudar o Status pelo ⋯ da linha: o servidor recusa e a tela diz que desfez, no lugar do sucesso", async () => {
    await montar();
    resposta = { tipo: "recusa", erro: "Você não pode mover esta Tarefa agora." };
    await mudarStatusPeloMenu(umaTarefa());

    expect(await screen.findByText(/O servidor recusou a última alteração e ela foi desfeita: Você não pode mover esta Tarefa agora\./)).toBeTruthy();
    expect(screen.queryByText(/ foi para /)).toBeNull();
  });

  it("dispensar a recusa não traz de volta o aviso verde do sucesso que não houve", async () => {
    await montar();
    resposta = { tipo: "recusa", erro: "Você não pode mover esta Tarefa agora." };
    await mudarStatusPeloMenu(umaTarefa());
    await screen.findByText(/O servidor recusou a última alteração/);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dispensar aviso" }));
    });
    expect(screen.queryByText(/O servidor recusou a última alteração/)).toBeNull();
    expect(screen.queryByText(/ foi para /)).toBeNull();
  });

  it("a falha de rede diz que a alteração foi desfeita, sem acusar o servidor de recusar", async () => {
    await montar();
    resposta = { tipo: "falha", erro: "Sem conexão com o servidor." };
    await mudarStatusPeloMenu(umaTarefa());

    expect(await screen.findByText("A última alteração foi desfeita: Sem conexão com o servidor.")).toBeTruthy();
    expect(screen.queryByText(/O servidor recusou/)).toBeNull();
  });

  it("os avisos flutuam (`AvisosFlutuantes`): a camada é filha direta do corpo da tela, e o sticky dela vale na rolagem inteira", async () => {
    await montar();
    resposta = { tipo: "recusa", erro: "Você não pode mover esta Tarefa agora." };
    await mudarStatusPeloMenu(umaTarefa());
    const aviso = (await screen.findByText(/O servidor recusou/)).closest("[role=alert]") as HTMLElement;
    const camada = aviso.closest(".avisos-flutuantes") as HTMLElement | null;
    expect(camada).not.toBeNull();
    expect(camada?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  });

  it("soltar no Quadro numa coluna que o domínio recusa mostra a recusa, e não «o servidor recusou»", async () => {
    // A Lista exige o Checklist concluído; a Tarefa tem um item aberto e vai para a coluna de conclusão.
    state.lists.find((l) => l.id === LISTA)!.features = { exigirChecklistsConcluidos: true };
    const tarefa = umaTarefa();
    tarefa.checklists = [
      {
        id: "chk_wp4",
        name: "Passos",
        order: 0,
        items: [{ id: "itm_wp4", text: "Ligar", order: 0, done: false }],
        createdBy: { kind: "member", id: dono },
        createdAt: "2026-11-20T10:00:00.000Z",
      },
    ];
    const conclusao = effectiveListConfig(state, LISTA)!.statusSet.definitions.find((d) => isTerminalCategory(d.category) && d.id !== tarefa.statusId)!;
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });

    const cartao = screen.getAllByText(tarefa.title)[0]!.closest("button, a") as HTMLElement;
    const coluna = screen.getByRole("heading", { name: new RegExp(conclusao.name) }).closest("div.trilho") as HTMLElement;
    // Um evento por vez (cada um no seu act): o soltar lê o cartão que o arrastar guardou.
    fireEvent.dragStart(cartao);
    fireEvent.drop(coluna);

    expect(await screen.findByText(/item de checklist aberto/)).toBeTruthy();
    expect(screen.queryByText(/O servidor recusou/)).toBeNull();
    expect(screen.queryByText(/foi desfeita/)).toBeNull();
  });

  it("a recusa LOCAL de um gesto de outro componente, com um gesto desta tela esperando o servidor, não acende a faixa", async () => {
    let soltar: () => void = () => undefined;
    segurar = new Promise<void>((resolver) => {
      soltar = resolver;
    });
    const tarefa = umaTarefa();
    await montar(LISTA, <GestoDeFora operacao={(d, m) => changeTaskStatus(d, m, tarefa.id, "sts_que_nao_existe")} />);

    // O gesto desta tela sai (aviso verde) e fica esperando o servidor; outro componente erra na cópia local.
    fireEvent.click(screen.getAllByRole("button", { name: `Mais opções de ${tarefa.title}` })[0]!);
    const nomes = new Set(effectiveListConfig(state, LISTA)!.statusSet.definitions.map((d) => d.name));
    fireEvent.click(screen.getAllByRole("menuitem").find((i) => nomes.has(i.querySelector("span.block")?.textContent ?? "") && i.getAttribute("aria-disabled") !== "true")!);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Mudar para/ }));
    expect(screen.getByText(/ foi para /)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "gesto de fora" }));

    expect(screen.queryByText(/O servidor recusou/)).toBeNull();
    expect(screen.queryByText(/foi desfeita/)).toBeNull();
    await act(async () => {
      soltar();
      await segurar;
    });
    expect(screen.queryByText(/O servidor recusou/)).toBeNull();
  });

  it("a recusa do servidor a um gesto de outro componente, sem gesto desta tela esperando, não aparece na Lista", async () => {
    const tarefa = umaTarefa();
    const outro = effectiveListConfig(state, LISTA)!.statusSet.definitions.find((d) => d.id !== tarefa.statusId && !isTerminalCategory(d.category))!;
    await montar(LISTA, <GestoDeFora operacao={(d, m) => changeTaskStatus(d, m, tarefa.id, outro.id)} />);
    resposta = { tipo: "recusa", erro: "Recusado lá fora." };

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "gesto de fora" }));
    });
    expect(screen.queryByText(/Recusado lá fora/)).toBeNull();
  });
});

describe("Página da Lista — o Quadro conversacional avisa o arrasto (WP4, escritor-A-22)", () => {
  it("arrastar um cartão para outra coluna diz para onde a Tarefa foi; soltar na própria coluna não grava", async () => {
    const tarefa = umaTarefa("lst_pos_venda");
    const destino = effectiveListConfig(state, "lst_pos_venda")!.statusSet.definitions.find((d) => d.id !== tarefa.statusId && !isTerminalCategory(d.category))!;
    const propria = effectiveListConfig(state, "lst_pos_venda")!.statusSet.definitions.find((d) => d.id === tarefa.statusId)!;
    await montar("lst_pos_venda");
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });

    const cartao = () => screen.getAllByText(tarefa.title)[0]!.closest("button, a") as HTMLElement;
    const coluna = (nome: string) => screen.getByRole("heading", { name: new RegExp(nome) }).closest("div.trilho") as HTMLElement;
    // Um evento por vez (cada um no seu act): o soltar lê o cartão que o arrastar guardou.
    fireEvent.dragStart(cartao());
    fireEvent.drop(coluna(propria.name));
    expect(screen.queryByText(/ foi para /)).toBeNull();

    fireEvent.dragStart(cartao());
    fireEvent.drop(coluna(destino.name));
    const aviso = await screen.findByText(`“${tarefa.title}” foi para ${destino.name}.`);
    // O aviso flutua no pé do corpo: no fluxo, ele empurrava o quadro inteiro logo depois de soltar o cartão.
    expect(aviso.closest(".avisos-flutuantes")?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  });
});

describe("Página da Lista — a coluna vazia do Quadro (o quadro padrão, como o de Negócios)", () => {
  it.each([
    ["o Quadro", LISTA],
    ["o Quadro conversacional", "lst_pos_venda"],
  ])("em %s, a coluna vazia só diz que está vazia: o «+» do cabeçalho é o único que cria ali", async (_quadro, listaId) => {
    const daLista = state.tasks.filter((t) => t.listId === listaId && t.parentTaskId === undefined && t.lifecycle !== "naLixeira");
    const vazio = effectiveListConfig(state, listaId)!.statusSet.definitions.find((d) => !daLista.some((t) => t.statusId === d.id))!;
    expect(vazio).toBeDefined();
    await montar(listaId);
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });

    const coluna = screen.getByRole("heading", { name: new RegExp(vazio.name) }).closest("div.trilho") as HTMLElement;
    const texto = within(coluna).getByText(`Nenhuma Tarefa em “${vazio.name}”.`);
    expect(texto.closest("button")).toBeNull();
    // Um controle só na coluna: o "+" do cabeçalho, com o nome da ação (o tracejado se chamava pelo texto do vazio).
    expect(within(coluna).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([`Nova em ${vazio.name}`]);
  });
});
