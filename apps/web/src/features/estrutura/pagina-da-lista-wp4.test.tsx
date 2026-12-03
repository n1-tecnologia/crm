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

import { Suspense, useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CATALOGO_SOLICITACAO_DE_PAGAMENTO, DIFERENCA_VAZIA } from "@n1/dominio";
import { effectiveListConfig, isTerminalCategory } from "@n1/dominio/derive";
import { CP, archiveContainer, changeTaskStatus, createTask, statusOptionRefusal, syncIdSequence } from "@n1/dominio/operations";
import { evoluirConfiguracaoDeSolicitacoes, LISTA_ID as LISTA_SOLICITACOES } from "@n1/dominio/solicitacao-de-pagamento-evolver";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useRun, useSincronia } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";
import { COLUNAS_DA_TABELA } from "@/features/estrutura/tabela-de-tarefas";
import { focarCampoDeCriacao } from "@/features/estrutura/barra-de-criacao";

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
/**
 * O que o servidor responde a cada gravação: aceita, recusa a operação, falha (rede) ou fica sem resposta (a gravação
 * incerta da Frente A, que a revisão do P3-4 usa para o foco dos avisos).
 */
let resposta: { readonly tipo: "aceita" } | { readonly tipo: "recusa" | "falha" | "incerta"; readonly erro: string };
/** Com uma promessa aqui, o transporte segura a resposta até ela resolver. */
let segurar: Promise<void> | null;
/** O que a próxima leitura de `GET /estado` devolve (uma vez); sem nada, a rede está caída. */
let leitura: (() => Awaited<ReturnType<Transporte["hidratar"]>>) | null;
/** O "Tentar de novo" da faixa de sincronia (`useSincronia`): a releitura que a casca pede. */
let sincronia: ReturnType<typeof useSincronia> | null;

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
  leitura = null;
  sincronia = null;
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
      if (resposta.tipo === "incerta") return { tipo: "incerta", erro: resposta.erro };
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => {
      const proxima = leitura;
      leitura = null;
      return proxima ? proxima() : { tipo: "falha" as const, erro: "não configurado neste teste." };
    }),
  };
}

/** Guarda o `useSincronia` da casca (num efeito: nada fora do componente muda durante o desenho). */
function EspiaoDaSincronia() {
  const atual = useSincronia();
  useEffect(() => {
    sincronia = atual;
  });
  return null;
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
/** A coluna do Quadro pelo nome do Status: o título dela é "<nome>, <contagem>". */
const colunaDoQuadro = (nome: string) =>
  screen.getByRole("heading", { name: new RegExp(`^${nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, \\d+$`) }).closest("div.trilho") as HTMLElement;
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
    expect(screen.getByRole("dialog", { name: "Nova Tarefa a partir de um modelo" })).toBeTruthy();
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

describe("Página da Lista — as Listas do Financeiro com o cabeçalho das outras Listas (terceira passada · P3-4, U-036, U-180, U-196)", () => {
  it("«Configurações» é o atalho de ícone com o nome no link, o ⋯ «Ações» vem logo depois e «Acessos» é item dele; «De modelo» continua na barra da conta", async () => {
    await montar(CP.listId);

    // Era o botão com texto, ao lado de «Acessos» à vista: seis controles no cabeçalho de Contas a pagar.
    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    expect(configuracoes.getAttribute("href")).toBe(`/estrutura/listas/${CP.listId}/configuracoes`);
    expect(configuracoes.textContent).toBe("");
    // O vídeo do Financeiro: `link Configurações` → `following::button[@aria-label='Ações'][1]` (gravar.mjs:178).
    expect(configuracoes.compareDocumentPosition(acoesDoCabecalho()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Acessos" })).toBeNull();

    fireEvent.click(acoesDoCabecalho());
    expect(nomesDoMenu()).toContain("Acessos");
    expect(nomesDoMenu()).not.toContain("Nova Tarefa de modelo");
    expect(nomesDoMenu().at(-1)).toBe("Mover para…");
    fireEvent.click(screen.getByRole("menuitem", { name: "Acessos" }));
    expect(screen.getByRole("dialog", { name: /^Acessos · Lista/ })).toBeTruthy();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

    // O campo da conta nova abre pela primária da lente e traz "De modelo", como antes.
    // (Os "+" dos grupos se chamam "Nova conta em “X”" desde a segunda passada: o nome exato é o da primária.)
    fireEvent.click(screen.getByRole("button", { name: "+ Nova conta" }));
    expect(screen.getByRole("button", { name: "De modelo" })).toBeTruthy();
  });

  it("em Contas a receber, «Nova série de parcelas» continua secundária: o atalho, ela, a primária e o ⋯, nessa ordem", async () => {
    await montar("lst_contas_a_receber");
    const configuracoes = screen.getByRole("link", { name: "Configurações" });
    const serie = screen.getByRole("button", { name: "Nova série de parcelas" });
    const primaria = screen.getByRole("button", { name: "+ Nova conta a receber" });
    const acoes = acoesDoCabecalho();
    const depois = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(depois(configuracoes, serie) && depois(serie, primaria) && depois(primaria, acoes)).toBe(true);
    expect(configuracoes.textContent).toBe("");
    expect(screen.queryByRole("button", { name: "Acessos" })).toBeNull();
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
    // Um controle só na coluna: o "+" do cabeçalho, com o nome da ação e do lugar (U-049: era "Nova em X").
    expect(within(coluna).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([`Nova Tarefa em “${vazio.name}”`]);
  });
});

/* ── Segunda passada · G2 ────────────────────────────────────────────────── */

describe("Página da Lista — uma barra só, e o painel dos filtros por cima (U-246, U-193)", () => {
  it("as Visualizações moram na barra da criação, e «Salvar Visualização» só aparece com o filtro mudado", async () => {
    await montar();
    const filtros = screen.getByRole("button", { name: /^Filtros/ });
    const barra = filtros.closest(".barra-de-filtros") as HTMLElement;
    expect(within(barra).getByLabelText("Título da nova Tarefa")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Salvar Visualização" })).toBeNull();

    fireEvent.click(filtros);
    const painel = screen.getByRole("group", { name: "Filtros" });
    // O painel flutua sobre o corpo: ele não está dentro do que rola, e a tabela não desce.
    expect(painel.closest(".corpo-de-tela")).toBeNull();
    // Terceira passada · P3-4 (U-033): a busca mora na barra, à vista, e o painel não a repete.
    expect(within(painel).queryByLabelText("Buscar")).toBeNull();
    fireEvent.change(within(barra).getByRole("searchbox", { name: "Buscar nesta Lista" }), { target: { value: "Marina" } });
    expect(within(barra).getByRole("button", { name: "Salvar Visualização" })).toBeTruthy();

    // O Esc fecha o painel e devolve o foco ao "Filtros" (dado noutro controle do painel: a busca não mora mais nele).
    fireEvent.keyDown(within(painel).getByRole("checkbox", { name: "Só vencidas" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Filtros" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Filtros/ }));
  });

  it("terceira passada · P3-4 (U-033): a busca fica à vista com o painel fechado, filtra a Lista, e o «Filtros» não a conta", async () => {
    await montar();
    expect(screen.queryByRole("group", { name: "Filtros" })).toBeNull();
    const busca = screen.getByRole("searchbox", { name: "Buscar nesta Lista" });
    // O único campo de texto à vista era o «Nova Tarefa», que cria uma Tarefa no Enter.
    expect(busca.closest(".barra-de-filtros")).toBe(screen.getByLabelText("Título da nova Tarefa").closest(".barra-de-filtros"));
    const tarefa = umaTarefa();
    fireEvent.change(busca, { target: { value: tarefa.title } });
    expect(screen.getAllByRole("button", { name: tarefa.title }).length).toBeGreaterThan(0);
    // A contagem do filtro diz quantas passaram, e o «Filtros» segue sem número (a busca não é dele).
    expect(screen.getByRole("button", { name: /^Filtros/ }).textContent).toBe("Filtros");
    expect(screen.getByRole("button", { name: "Limpar" })).toBeTruthy();
  });

  it("a tabela tem layout automático: as colunas têm a largura estável da conta, e o título fica com o resto sem alargá-la", async () => {
    await montar();
    const tabela = document.querySelector("table.tabela") as HTMLTableElement;
    // Revisão da segunda passada: o layout fixo deixava o título com 0 px e fazia colunas fantasmas.
    expect(tabela.style.tableLayout).toBe("");
    const cabecalhos = [...tabela.querySelectorAll<HTMLElement>("thead th")];
    const titulo = cabecalhos.find((th) => th.textContent === "Tarefa")!;
    expect([...titulo.classList].some((classe) => /(^|:)w-/.test(classe))).toBe(false);
    const vencimento = cabecalhos.find((th) => th.textContent === "Vencimento")!;
    expect(vencimento.className).toContain(COLUNAS_DA_TABELA.comum.vencimento!.largura);
    const responsavel = cabecalhos.find((th) => th.textContent === "Responsável")!;
    expect(responsavel.className).toContain(COLUNAS_DA_TABELA.comum.responsavel!.visivel);
    // O conteúdo do título fica fora da medida da tabela (o título longo corta em vez de empurrar as colunas).
    const conteudoDoTitulo = tabela.querySelector("tbody tr:not([data-faixa]) td:nth-child(2) > span") as HTMLElement;
    expect(conteudoDoTitulo.classList.contains("w-0")).toBe(true);
    expect(conteudoDoTitulo.classList.contains("min-w-full")).toBe(true);
  });

  it("o painel que flutua é sólido: a tabela não aparece através dos rótulos", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /^Filtros/ }));
    const painel = screen.getByRole("group", { name: "Filtros" });
    expect(painel.querySelector(".painel-solido")).not.toBeNull();
    expect(painel.querySelector(".painel")).toBeNull();
  });

  it("o Esc com o foco no «Filtros» (fora do painel) também o fecha, e o foco fica no «Filtros»", async () => {
    await montar();
    const filtros = screen.getByRole("button", { name: /^Filtros/ });
    filtros.focus();
    fireEvent.click(filtros);
    expect(screen.getByRole("group", { name: "Filtros" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: "Ocultar filtros" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Filtros" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: /^Filtros/ }));
  });

  it("salvar a Visualização pelo teclado leva o foco ao chip dela («Salvar Visualização» some no mesmo gesto)", async () => {
    await montar();
    // U-033 (terceira passada · P3-4): a busca é a da barra, à vista.
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar nesta Lista" }), { target: { value: "Marina" } });
    const salvar = screen.getByRole("button", { name: "Salvar Visualização" });
    salvar.focus();
    fireEvent.click(salvar);
    const dialogo = screen.getByRole("dialog", { name: "Salvar Visualização" });
    fireEvent.change(within(dialogo).getByLabelText("Nome"), { target: { value: "Só a Marina" } });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Salvar" }));
    });
    expect(screen.queryByRole("button", { name: "Salvar Visualização" })).toBeNull();
    const chip = screen.getByRole("button", { name: /^Só a Marina/ });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(chip);
  });
});

describe("Página da Lista — a Lista arquivada diz que é só leitura (U-263)", () => {
  it("a faixa diz «só leitura» com a volta, e nem com filtro se salva Visualização", async () => {
    expect(archiveContainer(state, dono, "list", LISTA).ok).toBe(true);
    await montar();
    const faixa = screen.getByText(/^Lista arquivada: só leitura\./).closest("[role=status]") as HTMLElement;
    expect(within(faixa).getByRole("button", { name: "Desarquivar" })).toBeTruthy();
    // Fechamento · Frente B (U-272): o selo do título concorda com a faixa (era «arquivado»). Procurado no cabeçalho, e não
    // no `h1`: o U-063 do P3-2 tira o selo de dentro dele, e esta busca vale antes e depois da fusão.
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest("header") as HTMLElement;
    expect(within(cabecalho).getByText("arquivada")).toBeTruthy();
    expect(within(cabecalho).queryByText("arquivado")).toBeNull();

    // U-033 (terceira passada · P3-4): a busca é a da barra, que fora do ativo fica só com as Visualizações.
    fireEvent.change(screen.getByRole("searchbox", { name: "Buscar nesta Lista" }), { target: { value: "x" } });
    expect(screen.queryByRole("button", { name: "Salvar Visualização" })).toBeNull();

    await act(async () => {
      fireEvent.click(within(faixa).getByRole("button", { name: "Desarquivar" }));
    });
    expect(await screen.findByText("Lista desarquivada.")).toBeTruthy();
    expect(screen.queryByText(/^Lista arquivada: só leitura\./)).toBeNull();
  });

  it("o vazio de uma Lista arquivada diz por quê", async () => {
    const vazia = { ...state.lists.find((l) => l.id === LISTA)!, id: "lst_vazia_g2", name: "Vazia do teste", lifecycle: "arquivado" as const };
    state.lists.push(vazia);
    await montar(vazia.id);
    expect(screen.getByText("Nenhuma Tarefa nesta Lista ainda.")).toBeTruthy();
    expect(screen.getByText("A Lista está arquivada: desarquive-a para voltar a criar Tarefas.")).toBeTruthy();
  });

  it("na Lista de uma Pasta arquivada, as frases concordam com a Pasta («arquivada»; saía «a Pasta … está arquivado»)", async () => {
    const pasta = state.folders.find((f) => f.lifecycle === "ativo" && state.lists.some((l) => l.parentType === "folder" && l.parentId === f.id))!;
    const vazia = { ...state.lists.find((l) => l.parentType === "folder" && l.parentId === pasta.id)!, id: "lst_vazia_da_pasta_g2", name: "Vazia da Pasta", lifecycle: "ativo" as const };
    state.lists.push(vazia);
    expect(archiveContainer(state, dono, "folder", pasta.id).ok).toBe(true);
    await montar(vazia.id);
    expect(screen.getByText(`A Pasta “${pasta.name}” está arquivada, e a Lista não recebe Tarefas até ela voltar.`)).toBeTruthy();
    const faixa = screen.getByText(pasta.name, { selector: "em" }).closest("p") as HTMLElement;
    expect(faixa.textContent).toBe(`Arquivada porque a Pasta ${pasta.name} está arquivada.`);
  });
});

describe("Página da Lista — as ações rápidas da linha (U-195, U-071)", () => {
  it("«Abrir detalhes» diz de qual Tarefa é; a de levar ao Status terminal some na linha que já está nele", async () => {
    const config = effectiveListConfig(state, LISTA)!;
    const terminal = [...config.statusSet.definitions].sort((a, b) => a.order - b.order).find((d) => isTerminalCategory(d.category))!;
    const aberta = umaTarefa();
    const concluida = state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo" && t.id !== aberta.id)!;
    concluida.statusId = terminal.id;
    concluida.title = "Concluída do teste";
    await montar();

    const linhaAberta = screen.getAllByRole("button", { name: aberta.title })[0]!.closest("tr") as HTMLElement;
    expect(within(linhaAberta).getByRole("button", { name: `Abrir detalhes de ${aberta.title}` })).toBeTruthy();
    expect(within(linhaAberta).getByRole("button", { name: `Mudar ${aberta.title} para “${terminal.name}”` })).toBeTruthy();

    const linhaConcluida = screen.getByRole("button", { name: "Concluída do teste" }).closest("tr") as HTMLElement;
    expect(within(linhaConcluida).queryByRole("button", { name: new RegExp(`^Mudar Concluída do teste para`) })).toBeNull();
    expect(within(linhaConcluida).getByRole("button", { name: "Abrir detalhes de Concluída do teste" })).toBeTruthy();
  });

  it("a categoria do Status saiu de solta ao lado da contagem e foi para a dica do nome do grupo", async () => {
    await montar();
    const definicao = effectiveListConfig(state, LISTA)!.statusSet.definitions.find((d) => state.tasks.some((t) => t.listId === LISTA && t.statusId === d.id))!;
    const grupo = screen.getAllByRole("button", { expanded: true }).find((b) => b.textContent === definicao.name)!;
    const descricao = (grupo.getAttribute("aria-describedby") ?? "").split(" ").map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
    expect(descricao).toMatch(/^Categoria: /);
    const faixa = grupo.closest("tr") as HTMLElement;
    expect(within(faixa).queryByText(/^(não iniciado|em andamento|concluído|fechado)$/i)).toBeNull();
  });
});

describe("Página da Lista — o cartão do Quadro pelo teclado (U-049)", () => {
  it("o cartão se chama pelo título, o resto é descrição, e o ⋯ ao lado muda o Status e move de Lista", async () => {
    const tarefa = umaTarefa();
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const nome = tarefa.readableId ? `${tarefa.title}, ${tarefa.readableId}` : tarefa.title;
    const cartao = screen.getByRole("button", { name: nome });
    expect(cartao.classList.contains("card-negocio")).toBe(true);
    const descricao = cartao.getAttribute("aria-describedby") ?? "";
    expect(descricao.split(" ").every((id) => document.getElementById(id) !== null)).toBe(true);

    const mais = screen.getByRole("button", { name: `Mais opções de ${nome}` });
    // Irmão do cartão, nunca dentro dele (um botão dentro de outro não é HTML válido).
    expect(cartao.contains(mais)).toBe(false);
    fireEvent.click(mais);
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Mover para outra Lista…" })).toBeTruthy();
    expect(within(menu).getByText("Mudar Status")).toBeTruthy();
    const nomes = new Set(effectiveListConfig(state, LISTA)!.statusSet.definitions.map((d) => d.name));
    const destino = within(menu)
      .getAllByRole("menuitem")
      .find((i) => nomes.has(i.querySelector("span.block")?.textContent ?? "") && i.getAttribute("aria-disabled") !== "true")!;
    const nomeDoDestino = destino.querySelector("span.block")?.textContent ?? "";
    await act(async () => {
      fireEvent.click(destino);
    });
    // Revisão da segunda passada: o ⋯ pergunta antes, com a pergunta da tabela, e nada grava até a confirmação.
    const pergunta = screen.getByRole("alertdialog", { name: `Mudar o Status de “${tarefa.title}” para “${nomeDoDestino}”?` });
    expect(screen.queryByText(`“${tarefa.title}” foi para ${nomeDoDestino}.`)).toBeNull();
    await act(async () => {
      fireEvent.click(within(pergunta).getByRole("button", { name: `Mudar para “${nomeDoDestino}”` }));
    });
    expect(await screen.findByText(`“${tarefa.title}” foi para ${nomeDoDestino}.`)).toBeTruthy();
    // O cartão desmontou na coluna de origem: o foco vai a ele, já na coluna nova (não cai no <body>).
    const naColunaNova = colunaDoQuadro(nomeDoDestino);
    const cartaoNovo = screen.getByRole("button", { name: nome });
    expect(naColunaNova.contains(cartaoNovo)).toBe(true);
    expect(document.activeElement).toBe(cartaoNovo);
  });

  it("desistir da pergunta do ⋯ não muda nada", async () => {
    const tarefa = umaTarefa();
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const nome = tarefa.readableId ? `${tarefa.title}, ${tarefa.readableId}` : tarefa.title;
    fireEvent.click(screen.getByRole("button", { name: `Mais opções de ${nome}` }));
    const nomes = new Set(effectiveListConfig(state, LISTA)!.statusSet.definitions.map((d) => d.name));
    const destino = within(screen.getByRole("menu"))
      .getAllByRole("menuitem")
      .find((i) => nomes.has(i.querySelector("span.block")?.textContent ?? "") && i.getAttribute("aria-disabled") !== "true")!;
    fireEvent.click(destino);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByText(/ foi para /)).toBeNull();
  });

  it("fechar o compositor de uma coluna devolve o foco ao «+» dela (não ao <body>)", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const definicao = effectiveListConfig(state, LISTA)!.statusSet.definitions[0]!;
    const mais = screen.getByRole("button", { name: `Nova Tarefa em “${definicao.name}”` });
    fireEvent.click(mais);
    const campo = screen.getByLabelText(`Nova Tarefa em “${definicao.name}”`, { selector: "input" });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByLabelText(`Nova Tarefa em “${definicao.name}”`, { selector: "input" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: `Nova Tarefa em “${definicao.name}”` }));
  });

  it("na lente financeira, o arraste de uma conta para outra coluna pergunta antes (o Status dela põe o Financeiro para andar)", async () => {
    await montar(CP.listId);
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const definicoes = effectiveListConfig(state, CP.listId)!.statusSet.definitions;
    const naColuna = (id: string) => colunaDoQuadro(definicoes.find((d) => d.id === id)!.name);
    // Um cartão à vista (a coluna da lente pagina) cuja conta aceita sair do Status dela, e o destino que ela aceita
    // (sem a Forma de pagamento, a conta não sai de "para pagar").
    const par = [...document.querySelectorAll<HTMLElement>("[data-cartao]")]
      .map((cartao) => ({ cartao, conta: state.tasks.find((t) => t.id === cartao.getAttribute("data-cartao"))! }))
      .map(({ cartao, conta }) => ({ cartao, conta, destino: definicoes.find((d) => d.id !== conta.statusId && statusOptionRefusal(state, dono, conta, d.id) === undefined) }))
      .find((candidato) => candidato.destino !== undefined)!;
    expect(par).toBeDefined();
    const { cartao, conta } = par;
    const destino = par.destino!;
    fireEvent.dragStart(cartao);
    fireEvent.drop(naColuna(destino.id));
    const pergunta = screen.getByRole("alertdialog", { name: `Mudar o Status de “${conta.title}” para “${destino.name}”?` });
    expect(screen.queryByText(`“${conta.title}” foi para ${destino.name}.`)).toBeNull();
    await act(async () => {
      fireEvent.click(within(pergunta).getByRole("button", { name: `Mudar para “${destino.name}”` }));
    });
    expect(await screen.findByText(`“${conta.title}” foi para ${destino.name}.`)).toBeTruthy();
  });

  it("a faixa de rolagem de cima do Quadro é só do ponteiro: fora do Tab", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const faixa = document.querySelector(".rolagem-no-topo-barra") as HTMLElement;
    expect(faixa.getAttribute("aria-hidden")).toBe("true");
    expect(faixa.tabIndex).toBe(-1);
    // U-034: o corpo do Quadro mostra também a barra do pé (era `sem-barra`): as colunas da direita têm sinal.
    expect(document.querySelector(".rolagem-no-topo-corpo")?.classList.contains("sem-barra")).toBe(false);
  });
});

describe("Página da Lista — a troca de Visualização não derruba a altura (U-068)", () => {
  it("a altura da Visualização que sai fica reservada na nova até o quadro seguinte", async () => {
    const altura = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 640 });
    try {
      await montar();
      await act(async () => {
        fireEvent.click(screen.getByRole("tab", { name: "Calendário" }));
      });
      const corpo = document.querySelector(".corpo-de-tela > .aparecer") as HTMLElement;
      expect(corpo.style.minHeight).toBe("640px");
      await act(async () => {
        await new Promise((resolver) => setTimeout(resolver, 50));
      });
      expect((document.querySelector(".corpo-de-tela > .aparecer") as HTMLElement).style.minHeight).toBe("");
    } finally {
      if (altura) Object.defineProperty(HTMLElement.prototype, "offsetHeight", altura);
    }
  });
});

describe("Página da Lista — as Solicitações de pagamento (U-175)", () => {
  const campo = (rotulo: string) => CATALOGO_SOLICITACAO_DE_PAGAMENTO.campos.find((c) => c.rotulo === rotulo)!.id;

  function comSolicitacoes(): readonly Task[] {
    const evoluida = evoluirConfiguracaoDeSolicitacoes(state, CP.financeiroId);
    if (!evoluida.ok) throw new Error(evoluida.error);
    return ["Notebook para o time de design", "Coffee break do workshop"].map((title, i) => {
      const criada = createTask(state, CP.financeiroId, { listId: LISTA_SOLICITACOES, title });
      if (!criada.ok) throw new Error(criada.error);
      const tarefa = state.tasks.find((t) => t.id === criada.value.id)!;
      tarefa.fieldValues = [
        { definitionId: campo("Valor"), value: i === 0 ? 5890 : 320, state: "ativo" },
        { definitionId: campo("Nome do fornecedor"), value: i === 0 ? "Loja Exemplo de Informática" : "Padaria Central", state: "ativo" },
        { definitionId: campo("Fornecedor"), value: "CNPJ", state: "ativo" },
        { definitionId: campo("CNPJ"), value: "12.345.678/0001-95", state: "ativo" },
      ] as Task["fieldValues"];
      return tarefa;
    });
  }

  it("conta solicitações, mostra o Valor e quem recebe, e tira a Prioridade e o Tipo iguais em todas", async () => {
    comSolicitacoes();
    await montar(LISTA_SOLICITACOES);
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
    expect(cabecalho.textContent).toContain("2 solicitações");

    const colunas = screen.getAllByRole("columnheader").map((th) => th.textContent ?? "");
    expect(colunas).toEqual(expect.arrayContaining(["Solicitação", "Valor", "Quem recebe"]));
    expect(colunas).not.toContain("Prioridade");
    expect(colunas).not.toContain("Tipo");

    const linha = screen.getByRole("button", { name: "Notebook para o time de design" }).closest("tr") as HTMLElement;
    expect(within(linha).getByText("Loja Exemplo de Informática")).toBeTruthy();
    expect(within(linha).getByText("12.345.678/0001-95")).toBeTruthy();
    expect(linha.textContent).toMatch(/R\$\s?5\.890,00/);
  });

  it("o Quadro das Solicitações também fala em solicitação: o «+» e a coluna vazia (como a tabela delas)", async () => {
    comSolicitacoes();
    await montar(LISTA_SOLICITACOES);
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const definicoes = effectiveListConfig(state, LISTA_SOLICITACOES)!.statusSet.definitions;
    const vazio = definicoes.find((d) => !state.tasks.some((t) => t.listId === LISTA_SOLICITACOES && t.statusId === d.id))!;
    expect(vazio).toBeDefined();
    const coluna = colunaDoQuadro(vazio.name);
    expect(within(coluna).getByText(`Nenhuma solicitação em “${vazio.name}”.`)).toBeTruthy();
    expect(within(coluna).getByRole("button", { name: `Nova solicitação em “${vazio.name}”` })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Nova Tarefa em “/ })).toBeNull();
  });

  it("o popup continua o da Tarefa (o vídeo do Financeiro depende dele), não o da conta", async () => {
    const [primeira] = comSolicitacoes();
    endereco.busca = new URLSearchParams({ tarefa: primeira!.id });
    await montar(LISTA_SOLICITACOES);
    expect(screen.queryByRole("region", { name: "Resumo da conta" })).toBeNull();
    expect(screen.getByRole("dialog", { name: primeira!.title })).toBeTruthy();
  });

  it("terceira passada · P3-4: a barra fala em solicitação e o campo abre sob demanda, pela primária «+ Nova solicitação», como na lente", async () => {
    comSolicitacoes();
    await montar(LISTA_SOLICITACOES);
    // Fechado, o campo não está na barra; o fim dela (as Visualizações e a seleção) continua à vista.
    expect(screen.queryByLabelText("Título da nova solicitação")).toBeNull();
    expect(screen.queryByLabelText("Título da nova Tarefa")).toBeNull();
    expect(screen.getByRole("button", { name: /^Filtros/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Selecionar várias" })).toBeTruthy();

    const primaria = screen.getByRole("button", { name: "+ Nova solicitação" });
    primaria.focus();
    fireEvent.click(primaria);
    const campo = screen.getByLabelText("Título da nova solicitação");
    expect(campo.getAttribute("placeholder")).toBe("Nova solicitação");
    expect(document.activeElement).toBe(campo);
    const criar = screen.getByRole("button", { name: "Criar" });
    expect(criar.getAttribute("aria-disabled")).toBe("true");
    expect(criar.getAttribute("title")).toBe("Escreva o título da solicitação.");

    // O Esc (como o «Cancelar») fecha o campo, e o foco volta à primária que o abriu.
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByLabelText("Título da nova solicitação")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "+ Nova solicitação" }));
  });

  it("terceira passada · P3-4: com o campo fechado, o foco que os avisos da criação incerta mandam ao campo vai à primária que o abre", async () => {
    comSolicitacoes();
    await montar(LISTA_SOLICITACOES);
    // Fechamento · Frente A: o aviso que sai devolve o foco ao `#nova-tarefa`; fechado, ele não existe nas Solicitações.
    expect(document.getElementById("nova-tarefa")).toBeNull();
    focarCampoDeCriacao();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "+ Nova solicitação" }));
    // Aberto, é o campo, como sempre.
    fireEvent.click(screen.getByRole("button", { name: "+ Nova solicitação" }));
    screen.getByRole("button", { name: "+ Nova solicitação" }).focus();
    focarCampoDeCriacao();
    expect(document.activeElement).toBe(screen.getByLabelText("Título da nova solicitação"));
  });

  it("terceira passada · P3-4: a solicitação criada pelo campo nasce na Lista, e o campo fecha", async () => {
    comSolicitacoes();
    await montar(LISTA_SOLICITACOES);
    fireEvent.click(screen.getByRole("button", { name: "+ Nova solicitação" }));
    fireEvent.change(screen.getByLabelText("Título da nova solicitação"), { target: { value: "Cadeira ergonômica" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    });
    expect(screen.getAllByRole("button", { name: "Cadeira ergonômica" }).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText("Título da nova solicitação")).toBeNull();
  });
});

/**
 * Fase 18 (D-18-09): a Tarefa ARQUIVADA do seed (a que está em "Entregue") fica fora da carga normal; "Mostrar arquivadas"
 * a traz de volta ao Quadro. Estes casos contam com ela.
 */
async function mostrarArquivadas(): Promise<void> {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivadas" }));
  });
}

/* ── Terceira passada · P3-4 ─────────────────────────────────────────────────── */

describe("Página da Lista — terceira passada · P3-4 (U-034): as colunas de conclusão do Quadro nascem recolhidas", () => {
  it("a coluna concluída nasce recolhida, com a contagem e «Mostrar»; soltar nela muda o Status e ela segue recolhida; «Mostrar» e «Recolher» alternam e levam o foco", async () => {
    const definicoes = effectiveListConfig(state, LISTA)!.statusSet.definitions;
    // As Tarefas que a página desenha: as raiz fora da lixeira (a do seed em "Entregue" está arquivada, e aparece).
    const daLista = (statusId: string) => state.tasks.filter((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle !== "naLixeira" && t.statusId === statusId);
    const concluida = definicoes.find((d) => d.category === "concluido" && daLista(d.id).length === 1)!;
    expect(concluida).toBeDefined();
    const tarefa = umaTarefa();
    const daTarefa = definicoes.find((d) => d.id === tarefa.statusId)!;
    expect(isTerminalCategory(daTarefa.category)).toBe(false);
    await montar();
    await mostrarArquivadas();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });

    const coluna = () => colunaDoQuadro(concluida.name);
    expect(coluna().querySelectorAll(".card-negocio")).toHaveLength(0);
    expect(within(coluna()).getByText("1 Tarefa recolhida")).toBeTruthy();
    expect(within(coluna()).getByRole("button", { name: `Mostrar 1 Tarefa em “${concluida.name}”` }).getAttribute("aria-expanded")).toBe("false");
    // A coluna que não é de conclusão não recolhe.
    expect(colunaDoQuadro(daTarefa.name).querySelectorAll(".card-negocio").length).toBeGreaterThan(0);

    // Soltar um cartão na coluna recolhida continua mudando o Status; ela segue recolhida, com a contagem nova.
    fireEvent.dragStart(screen.getAllByText(tarefa.title)[0]!.closest("button, a") as HTMLElement);
    fireEvent.drop(coluna());
    expect(await screen.findByText(`“${tarefa.title}” foi para ${concluida.name}.`)).toBeTruthy();
    expect(within(coluna()).getByText("2 Tarefas recolhidas")).toBeTruthy();
    expect(coluna().querySelectorAll(".card-negocio")).toHaveLength(0);

    // «Mostrar» abre a coluna e o foco vai ao «Recolher», no lugar do botão que saiu; «Recolher» a fecha de novo.
    fireEvent.click(within(coluna()).getByRole("button", { name: `Mostrar 2 Tarefas em “${concluida.name}”` }));
    expect(coluna().querySelectorAll(".card-negocio")).toHaveLength(2);
    const recolher = within(coluna()).getByRole("button", { name: `Recolher 2 Tarefas em “${concluida.name}”` });
    expect(recolher.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(recolher);
    fireEvent.click(recolher);
    expect(coluna().querySelectorAll(".card-negocio")).toHaveLength(0);
    expect(document.activeElement).toBe(within(coluna()).getByRole("button", { name: `Mostrar 2 Tarefas em “${concluida.name}”` }));
  });

  it("a coluna de conclusão vazia só diz que está vazia (nada a recolher), e o «+» de uma recolhida a abre com o compositor", async () => {
    const definicoes = effectiveListConfig(state, LISTA)!.statusSet.definitions;
    const daLista = (statusId: string) => state.tasks.filter((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle !== "naLixeira" && t.statusId === statusId);
    const vazia = definicoes.find((d) => d.category === "fechado" && daLista(d.id).length === 0)!;
    const concluida = definicoes.find((d) => d.category === "concluido" && daLista(d.id).length > 0)!;
    expect(vazia).toBeDefined();
    await montar();
    await mostrarArquivadas();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const colunaVazia = colunaDoQuadro(vazia.name);
    expect(within(colunaVazia).getByText(`Nenhuma Tarefa em “${vazia.name}”.`)).toBeTruthy();
    expect(within(colunaVazia).queryByRole("button", { name: /^Mostrar/ })).toBeNull();

    // Recolhida antes do "+"; o "+" a abre, com o compositor por cima dos cartões.
    expect(colunaDoQuadro(concluida.name).querySelectorAll(".card-negocio")).toHaveLength(0);
    fireEvent.click(within(colunaDoQuadro(concluida.name)).getByRole("button", { name: `Nova Tarefa em “${concluida.name}”` }));
    const aberta = colunaDoQuadro(concluida.name);
    expect(within(aberta).getByLabelText(`Nova Tarefa em “${concluida.name}”`, { selector: "input" })).toBeTruthy();
    expect(aberta.querySelectorAll(".card-negocio").length).toBeGreaterThan(0);
  });

  it("pelo ⋯ do cartão, a Tarefa que vai para a coluna recolhida leva o foco ao «Mostrar» dela (o cartão não está à vista)", async () => {
    const definicoes = effectiveListConfig(state, LISTA)!.statusSet.definitions;
    const concluida = definicoes.find(
      (d) => d.category === "concluido" && state.tasks.some((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle !== "naLixeira" && t.statusId === d.id),
    )!;
    const tarefa = umaTarefa();
    expect(statusOptionRefusal(state, dono, tarefa, concluida.id)).toBeUndefined();
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("tab", { name: "Quadro" }));
    });
    const nome = tarefa.readableId ? `${tarefa.title}, ${tarefa.readableId}` : tarefa.title;
    fireEvent.click(screen.getByRole("button", { name: `Mais opções de ${nome}` }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: concluida.name }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: `Mudar para “${concluida.name}”` }));
    });
    expect(await screen.findByText(`“${tarefa.title}” foi para ${concluida.name}.`)).toBeTruthy();
    expect(document.activeElement).toBe(within(colunaDoQuadro(concluida.name)).getByRole("button", { name: /^Mostrar \d+ Tarefas? em/ }));
  });
});

describe("Página da Lista — terceira passada · P3-4 (r2-fin-2-06): a Prioridade da tabela alinha com as vizinhas", () => {
  it("a peça da Prioridade é bloco (`flex`), não `inline-flex`: em linha ela assumia a base do ícone e subia uns 3 px", async () => {
    const tarefa = umaTarefa();
    tarefa.priority = "alta";
    await montar();
    const linha = screen.getAllByRole("button", { name: tarefa.title })[0]!.closest("tr") as HTMLElement;
    const peca = linha.querySelector<HTMLElement>('span[title="Alta"]')!;
    expect(peca).not.toBeNull();
    expect(peca.classList.contains("inline-flex")).toBe(false);
    expect(peca.classList.contains("flex")).toBe(true);
  });
});

/*
 * Revisão do P3-4 (U-175): o foco que os avisos da criação incerta mandam ao campo de criar (Frente A) cai na primária do
 * cabeçalho quando o campo não está na tela. Só com a Lista ativa: fora dela a primária é a volta ("Desarquivar",
 * "Restaurar"), e um Enter a mais desarquivaria a Lista que outra aba acabou de arquivar.
 */
describe("Página da Lista — revisão do P3-4 (U-175): o foco dos avisos da criação incerta não vai à volta da Lista", () => {
  it("a Lista arquivada por outra aba com o aviso na tela: o aviso sai e o foco não cai em «Desarquivar» (antes desta passada, não ia a lugar nenhum)", async () => {
    resposta = { tipo: "incerta", erro: "O servidor demorou demais para responder." };
    await montar(LISTA, <EspiaoDaSincronia />);
    fireEvent.change(screen.getByLabelText("Título da nova Tarefa"), { target: { value: "Tarefa da outra aba" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar" }));
    });
    const conferir = await screen.findByRole("button", { name: "Conferir agora se “Tarefa da outra aba” entrou na Lista" });
    conferir.focus();
    expect(document.activeElement).toBe(conferir);

    // A releitura acha a Tarefa (o aviso sai) e traz a Lista arquivada por outra aba.
    resposta = { tipo: "aceita" };
    leitura = () => {
      const estado = structuredClone(state);
      syncIdSequence(estado);
      const criada = createTask(estado, dono, { listId: LISTA, title: "Tarefa da outra aba" });
      if (!criada.ok) throw new Error(criada.error);
      const arquivada = archiveContainer(estado, dono, "list", LISTA);
      if (!arquivada.ok) throw new Error(arquivada.error);
      return { data: estado, revisao: 2, ordens: {}, memberId: dono };
    };
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });

    await waitFor(() => expect(screen.queryByText(/Não deu para confirmar/)).toBeNull());
    const cabecalho = screen.getByRole("heading", { level: 1 }).closest(".cabecalho-de-tela") as HTMLElement;
    const desarquivar = within(cabecalho).getByRole("button", { name: "Desarquivar" });
    expect(document.activeElement).not.toBe(desarquivar);
    expect(cabecalho.contains(document.activeElement)).toBe(false);
  });
});
