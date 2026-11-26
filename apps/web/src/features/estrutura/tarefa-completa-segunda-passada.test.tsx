// @vitest-environment jsdom
/**
 * Segunda passada do pente fino (G1) — a ficha da Tarefa, numa Tarefa OPERACIONAL do seed (Prospecção):
 *  - U-169: a ponta que falta das Datas diz "sem início"/"sem vencimento", apagada; "Usar fluxo manual" explica o que muda;
 *  - U-177: o motivo do só-leitura vai à descrição do botão (a Dica), e o Rastrear tempo sem lançamento diz o fato,
 *    sem convite a iniciar fora do ativo;
 *  - U-035: "Tags" é o termo da linha; o cronômetro é um play com o nome "Começar a contar tempo";
 *  - U-025: a linha sem editor é texto, fora do Tab;
 *  - U-188: as duas colunas dividem as linhas da grade; o título não tem fundo de campo;
 *  - U-247: as ações de cada item aparecem no hover e no foco, a destrutiva por último e em vermelho, com o nome do item
 *    (no Item e no Checklist, na Dependência, no Comentário e no Anexo);
 *  - U-248: o título e a descrição se editam no lugar, com a Atividade à vista, e o Esc desiste;
 *  - U-069: "<quem> · <o quê>" no Registro e o placeholder curto do comentário, com o Ctrl+Enter no campo e na dica;
 *  - U-268: "Salvar como modelo" em palavras de uso, com o caminho certo numa conta.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { FieldDefinition, Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { TaskPanel } from "@/features/estrutura/task-panel";
import { DESCRICAO_DO_MODELO_DE_CONTA, DESCRICAO_DO_MODELO_DE_LISTA, DESCRICAO_DO_MODELO_DE_TAREFA } from "@/features/estrutura/template-dialogs";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const LISTA = "lst_prospeccao";

let state: DataState;
let dono: string;
let tarefa: Task;
let outra: Task;
let gravados: PedidoDeGravacao[];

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
  tarefa = state.tasks.find((t) => t.id === "tsk_seed_26")!;
  outra = state.tasks.find((t) => t.listId === LISTA && t.id !== tarefa.id && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
  // O seed deixa um cronômetro do dono aberto numa Reunião: aqui cada teste diz se há um.
  for (const t of state.tasks) t.timeEntries = t.timeEntries.filter((e) => !(e.memberId === dono && e.end === undefined));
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

async function montar(modo: "pagina" | "popup" = "pagina") {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
        <TarefaCompleta taskId={tarefa.id} modo={modo} />
      </StoreProvider>,
    );
  });
}

/** O texto da descrição de um elemento (os ids do aria-describedby). */
const descricaoDe = (el: Element) =>
  (el.getAttribute("aria-describedby") ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

const chamadas = (nome: string) => gravados.flatMap((pedido) => pedido.chamadas.filter((c) => c.nome === nome));

describe("Datas (U-169)", () => {
  it("só com o vencimento, a ponta do início diz «Sem início», apagada como o vazio (não «Início» em branco)", async () => {
    delete (tarefa as { startDate?: unknown }).startDate;
    await montar();
    const semInicio = screen.getByText("Sem início");
    expect(semInicio.getAttribute("style")).toContain("var(--texto-4)");
    expect(screen.queryByText("Início")).toBeNull();
    expect(screen.getByRole("button", { name: /^Datas Sem início/ })).toBeTruthy();
  });

  it("só com o início, a ponta do vencimento diz «sem vencimento»", async () => {
    delete (tarefa as { dueDate?: unknown }).dueDate;
    await montar();
    expect(screen.getByText("sem vencimento").getAttribute("style")).toContain("var(--texto-4)");
    expect(screen.queryByText("Vencimento")).toBeNull();
  });
});

describe("Tags e o cronômetro (U-035, U-177)", () => {
  it("a linha se chama «Tags», o termo do editor e do Catálogo (não «Etiquetas»)", async () => {
    await montar();
    expect(screen.getByRole("button", { name: /^Tags / })).toBeTruthy();
    expect(screen.queryByText("Etiquetas")).toBeNull();
  });

  it("sem lançamento, o Rastrear tempo diz «Nenhum tempo lançado», apagado, e o play começa a contar", async () => {
    await montar();
    const linha = screen.getByRole("button", { name: "Rastrear tempo Nenhum tempo lançado" });
    expect(linha.getAttribute("style")).toContain("var(--texto-4)");
    expect(screen.queryByText("Iniciar")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Começar a contar tempo" }));
    });
    expect(chamadas("startTimer")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Parar o cronômetro" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Rastrear tempo 0 min · 1 registro · em andamento/ })).toBeTruthy();
  });

  it("com o cronômetro aberto em outra Tarefa, o play fica desligado e diz onde ele está", async () => {
    outra.timeEntries.push({ id: "tme_outra", memberId: dono, start: "2026-11-25T10:00:00.000Z", createdBy: { kind: "member", id: dono } });
    await montar();
    const play = screen.getByRole("button", { name: "Começar a contar tempo" });
    expect(play.getAttribute("aria-disabled")).toBe("true");
    expect(descricaoDe(play)).toContain(outra.title);
    fireEvent.click(play);
    expect(chamadas("startTimer")).toHaveLength(0);
  });
});

describe("Só leitura com o motivo à vista no foco (U-177, U-025)", () => {
  it("numa Tarefa arquivada, o botão do valor fica desligado com o motivo na descrição, e o Rastrear tempo não convida a iniciar", async () => {
    tarefa.lifecycle = "arquivado";
    await montar();
    const datas = screen.getByRole("button", { name: /^Datas / });
    expect(datas.getAttribute("aria-disabled")).toBe("true");
    expect(descricaoDe(datas)).toBe("Somente leitura. Uma Tarefa arquivada ou na lixeira é somente leitura.");
    // O motivo não mora mais só no title da linha (o teclado não o alcançava).
    expect(datas.closest("div[title]")).toBeNull();
    // Sem lançamento e sem escrita, o tempo é texto (nada a abrir) e não há play.
    expect(screen.queryByRole("button", { name: /^Rastrear tempo / })).toBeNull();
    expect(screen.getByText("Nenhum tempo lançado")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Começar a contar tempo" })).toBeNull();
  });
});

describe("A grade de propriedades e o título (U-188)", () => {
  it("as duas colunas dividem as linhas da grade: a 1ª da esquerda e a 1ª da direita na mesma faixa", async () => {
    await montar();
    const datas = screen.getByRole("button", { name: /^Datas / }).closest("div[class*='@3xl:col-start']") as HTMLElement;
    const responsaveis = screen.getByRole("button", { name: /^Responsáveis / }).closest("div[class*='@3xl:col-start']") as HTMLElement;
    expect(datas.className).toContain("@3xl:col-start-1");
    expect(datas.className).toContain("@3xl:row-start-2");
    expect(responsaveis.className).toContain("@3xl:col-start-2");
    expect(responsaveis.className).toContain("@3xl:row-start-1");
    // As duas moram na MESMA grade (antes, cada coluna era uma grade e as linhas desalinhavam).
    expect(datas.parentElement).toBe(responsaveis.parentElement);
  });

  it("Terceira passada · P3-5: a linha Datas alinha pelo topo, com o rótulo na faixa da 1ª linha da data; a Prioridade vizinha, pelo centro, na mesma altura mínima", async () => {
    await montar();
    const datas = screen.getByRole("button", { name: /^Datas / });
    const linhaDasDatas = screen.getByText("Datas").parentElement as HTMLElement;
    expect(linhaDasDatas.contains(datas)).toBe(true);
    expect(linhaDasDatas.className).toContain("items-start");
    expect(screen.getByText("Datas").className).toContain("leading-[var(--controle-h)]");
    expect(datas.className).toContain("py-[calc((var(--controle-h)-var(--app-base-lh))/2)]");
    const linhaDaPrioridade = screen.getByText("Prioridade").parentElement as HTMLElement;
    expect(linhaDaPrioridade.className).toContain("items-center");
    // As duas, e toda linha da grade, com o mínimo do token do degrau (não 2,25rem fixos).
    for (const linha of [linhaDasDatas, linhaDaPrioridade]) expect(linha.className).toContain("min-h-[var(--controle-h)]");
  });

  it("o título não tem fundo de campo no hover: o botão mora dentro do h1 e diz o que faz pela descrição", async () => {
    await montar("popup");
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo.textContent).toBe(tarefa.title);
    const botao = within(titulo).getByRole("button", { name: tarefa.title });
    expect(botao.className).not.toContain("hover:bg");
    expect(descricaoDe(botao)).toBe("Editar título e descrição");
  });
});

describe("Editar o título e a descrição no lugar (U-248)", () => {
  it("clicar no título abre o editor no lugar, sem segundo painel, com a Atividade à vista e o foco no título", async () => {
    await montar("popup");
    fireEvent.click(within(screen.getByRole("heading", { level: 1 })).getByRole("button"));
    expect(screen.queryByRole("dialog", { name: "Editar Tarefa" })).toBeNull();
    const campo = screen.getByLabelText("Título") as HTMLInputElement;
    expect(document.activeElement).toBe(campo);
    expect(screen.getByRole("heading", { name: "Atividade" })).toBeTruthy();

    fireEvent.change(campo, { target: { value: "Prospecção renomeada no lugar" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Salvar" }));
    });
    expect(chamadas("updateTask")).toHaveLength(1);
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo.textContent).toBe("Prospecção renomeada no lugar");
    expect(document.activeElement).toBe(within(titulo).getByRole("button"));
  });

  it("o Esc desiste: o editor fecha sem gravar e o foco volta ao título", async () => {
    await montar("popup");
    fireEvent.click(within(screen.getByRole("heading", { level: 1 })).getByRole("button"));
    const campo = screen.getByLabelText("Título");
    fireEvent.change(campo, { target: { value: "Não era para gravar" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.queryByLabelText("Título")).toBeNull();
    expect(chamadas("updateTask")).toHaveLength(0);
    const titulo = screen.getByRole("heading", { level: 1 });
    expect(titulo.textContent).toBe(tarefa.title);
    expect(document.activeElement).toBe(within(titulo).getByRole("button"));
  });

  it("dentro do popup da Lista, o Esc desiste só da edição: o popup continua aberto", async () => {
    const fechouOPopup = vi.fn();
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <TaskPanel taskId={tarefa.id} onClose={fechouOPopup} />
        </StoreProvider>,
      );
    });
    const dialogo = screen.getByRole("dialog", { name: tarefa.title });
    fireEvent.click(within(within(dialogo).getByRole("heading", { level: 1 })).getByRole("button"));
    fireEvent.keyDown(within(dialogo).getByLabelText("Título"), { key: "Escape" });
    expect(within(dialogo).queryByLabelText("Título")).toBeNull();
    expect(fechouOPopup).not.toHaveBeenCalled();
    // O Esc seguinte, com o editor fechado, é do popup.
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(fechouOPopup).toHaveBeenCalledTimes(1);
  });

  it("o «Editar título e descrição» do ⋯ abre o mesmo editor no lugar", async () => {
    await montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Editar título e descrição" }));
    expect(screen.getByLabelText("Título")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("As ações de cada item, no hover e no foco (U-247)", () => {
  const revela = (botao: HTMLElement) => {
    const invólucro = botao.closest("span[class*='opacity-0']") as HTMLElement | null;
    expect(invólucro).not.toBeNull();
    expect(invólucro?.className).toContain("group-hover/item:opacity-100");
    expect(invólucro?.className).toContain("group-focus-within/item:opacity-100");
    expect(invólucro?.className).toContain("[@media(hover:none)]:opacity-100");
  };

  it("no Item de Checklist: Converter e Remover com o nome do Item, Remover por último e em vermelho", async () => {
    tarefa.checklists = [
      {
        id: "chk_t",
        name: "Passos",
        order: 0,
        items: [{ id: "cki_t", text: "Ligar para a recepção", order: 0, done: false }],
        createdBy: { kind: "member", id: dono },
        createdAt: "2026-11-20T10:00:00.000Z",
      },
    ];
    await montar();
    const remover = screen.getByRole("button", { name: "Remover o Item Ligar para a recepção" });
    const converter = screen.getByRole("button", { name: "Converter em Subtarefa: Ligar para a recepção" });
    revela(remover);
    expect(remover.getAttribute("data-perigo")).toBe("true");
    expect(converter.compareDocumentPosition(remover) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(remover.closest("li")?.className).toContain("group/item");
    const doChecklist = screen.getByRole("button", { name: "Remover o Checklist Passos" });
    revela(doChecklist);
    expect(doChecklist.getAttribute("data-perigo")).toBe("true");
  });

  it("na Dependência e no Comentário: o nome diz de qual, e a lixeira é vermelha", async () => {
    tarefa.dependencies = [{ id: "dep_t", kind: "eBloqueadaPor", taskId: outra.id }];
    tarefa.comments = [
      {
        id: "cmt_t",
        author: { kind: "member", id: dono },
        content: "Liguei e deixei recado.",
        attachments: [],
        mentions: [],
        createdAt: "2026-11-20T10:00:00.000Z",
      },
    ];
    await montar();
    const dependencia = screen.getByRole("button", { name: `Remover a Dependência de ${outra.title}` });
    revela(dependencia);
    expect(dependencia.getAttribute("data-perigo")).toBe("true");
    const excluir = screen.getByRole("button", { name: "Excluir o seu comentário" });
    const editar = screen.getByRole("button", { name: "Editar o seu comentário" });
    revela(excluir);
    expect(excluir.getAttribute("data-perigo")).toBe("true");
    expect(editar.compareDocumentPosition(excluir) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("no Anexo: «Remover o anexo …» com o nome do arquivo, no hover e no foco, em vermelho e por último; «Baixar» fica à vista", async () => {
    state.files.push({
      id: "arq_t",
      workspaceId: state.workspace.id,
      name: "contrato-assinado.pdf",
      mediaType: "document",
      sizeBytes: 2048,
      createdBy: { kind: "member", id: dono },
      createdAt: "2026-11-20T10:00:00.000Z",
      objectKey: "espacos/arq_t",
      state: "enviado",
    });
    tarefa.attachments = [{ fileId: "arq_t", order: 0, mediaType: "document", displayName: "Contrato assinado.pdf" }];
    await montar();
    const remover = screen.getByRole("button", { name: "Remover o anexo Contrato assinado.pdf" });
    revela(remover);
    expect(remover.getAttribute("data-perigo")).toBe("true");
    const item = remover.closest("li") as HTMLElement;
    expect(item.className).toContain("group/item");
    const baixar = within(item).getByRole("button", { name: "Baixar" });
    // "Baixar" não é ação escondida: fica fora do invólucro que só aparece no hover e no foco.
    expect(baixar.closest("span[class*='opacity-0']")).toBeNull();
    expect(baixar.compareDocumentPosition(remover) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // O nome antigo ("Remover anexo …") saiu.
    expect(screen.queryByRole("button", { name: /^Remover anexo / })).toBeNull();
  });
});

describe("O Registro e o comentário (U-069)", () => {
  it("quem e o quê separados por «·», e o placeholder do comentário curto, sem o atalho", async () => {
    await montar();
    const registro = screen.getByRole("list", { name: "Registro de Atividade" });
    expect(registro.textContent).toMatch(/ · Tarefa criada/);
    expect(screen.getByPlaceholderText("Escreva um comentário. @ menciona alguém.")).toBeTruthy();
  });

  it("o Ctrl+Enter, fora do placeholder, fica no campo (aria-keyshortcuts) e na dica do Enviar, também com o campo vazio", async () => {
    await montar();
    const campo = screen.getByPlaceholderText("Escreva um comentário. @ menciona alguém.");
    expect(campo.getAttribute("aria-keyshortcuts")).toBe("Control+Enter");
    const enviar = screen.getByRole("button", { name: "Enviar" });
    expect(enviar.getAttribute("title")).toBe("Escreva o comentário antes de enviar. Ctrl+Enter envia.");
    fireEvent.change(campo, { target: { value: "Liguei e deixei recado." } });
    expect(enviar.getAttribute("title")).toBe("Enviar (Ctrl+Enter)");
  });
});

describe("O ⋯ da Tarefa (U-169, U-268)", () => {
  it("«Usar fluxo manual», onde se aplica, diz numa linha o que muda", async () => {
    // O Campo "Integração manual" do pipeline do Financeiro alcança a Lista: o item aparece.
    state.fieldDefinitions.push({
      id: "fld_sp_u_integracao_manual",
      workspaceId: state.workspace.id,
      name: "Integração manual",
      type: "singleSelect",
      options: ["Manual"],
      required: false,
      target: "task",
      definedAtType: "list",
      definedAtId: LISTA,
      lifecycle: "ativo",
    } as FieldDefinition);
    await montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
    const item = screen.getByRole("menuitem", { name: /Usar fluxo manual/ });
    expect(item.textContent).toContain("Lança sem a automação: o Financeiro confere à mão.");
  });

  it("«Salvar como modelo» fala em uso, diz quem vê o modelo e dá um exemplo de Tarefa", async () => {
    await montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Salvar como modelo" }));
    const dialogo = screen.getByRole("dialog", { name: "Salvar esta Tarefa como modelo" });
    expect(dialogo.textContent).toContain(DESCRICAO_DO_MODELO_DE_TAREFA);
    expect(dialogo.textContent).toContain("“Nova Tarefa de modelo” no ⋯ de uma Lista");
    expect(within(dialogo).getByLabelText("Nome do modelo").getAttribute("placeholder")).toBe("Ex.: Revisão mensal do contrato");
    for (const texto of [DESCRICAO_DO_MODELO_DE_TAREFA, DESCRICAO_DO_MODELO_DE_LISTA, DESCRICAO_DO_MODELO_DE_CONTA]) {
      expect(texto).toContain("Todo o Espaço de Trabalho vê o modelo");
      expect(texto).not.toMatch(/Instanciar|ids/);
      expect(texto).not.toContain("—");
    }
    expect(DESCRICAO_DO_MODELO_DE_LISTA).toContain("sem as Tarefas");
  });

  it("numa conta, «Salvar como modelo» manda ao «De modelo» de «Nova conta», o caminho que existe na Lista do Financeiro", async () => {
    // O ⋯ das Listas do Financeiro não tem "Nova Tarefa de modelo": a conta nasce de modelo pelo "De modelo".
    tarefa = state.tasks.find((t) => t.id === "tsk_cp_thiago_out")!;
    await montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0]!);
    fireEvent.click(screen.getByRole("menuitem", { name: "Salvar como modelo" }));
    const dialogo = screen.getByRole("dialog", { name: "Salvar esta Tarefa como modelo" });
    expect(dialogo.textContent).toContain(DESCRICAO_DO_MODELO_DE_CONTA);
    expect(dialogo.textContent).toContain("em “Nova conta” de uma Lista do Financeiro, escolha “De modelo”");
    expect(dialogo.textContent).not.toContain("Nova Tarefa de modelo");
    // O que não vai junto numa conta: os Campos e o vencimento.
    expect(DESCRICAO_DO_MODELO_DE_CONTA).toContain("sem os Campos");
    expect(within(dialogo).getByLabelText("Nome do modelo").getAttribute("placeholder")).toBe("Ex.: Aluguel do escritório");
  });
});

describe("O Registro de Atividade da ficha sem o código de regra nem o plural de máquina (U-064)", () => {
  it("a ação gravada pelo domínio sai limpa no Feed da Tarefa (o Feed mostra a ação, não o detalhe)", async () => {
    state.activity.push({
      id: "atv_u064",
      workspaceId: state.workspace.id,
      actor: { kind: "member", id: dono },
      objectType: "task",
      objectId: tarefa.id,
      objectName: tarefa.title,
      action: "2 Subtarefa(s) restaurada(s) (RN-TAR-09)",
      detail: "3 Subtarefa(s) voltaram com ela.",
      result: "ok",
      at: "2026-11-25T10:00:00.000Z",
    } as DataState["activity"][number]);
    await montar();
    const feed = screen.getByRole("list", { name: "Registro de Atividade" });
    expect(feed.textContent).toContain("2 Subtarefas restauradas");
    expect(feed.textContent).not.toContain("(RN-TAR-09)");
    expect(feed.textContent).not.toContain("(s)");
  });
});
