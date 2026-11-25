// @vitest-environment jsdom
/**
 * 14-15 Task 2 — o cartão da Tarefa conversacional, as células Contato e Canal
 * da tabela e o cartão de Reunião leem o RESUMO da api (`useResumoDaTarefa`),
 * não `contatoDaTarefa`, `canalDaTarefa`, `ultimaMensagemDaTarefa` nem
 * `negocioDaTarefa`. O estado é falso e só tem o que a leitura por ids pede
 * (`links`) e o que o cartão ainda lê dele (Tipo e responsável); a api é o hook
 * mockado. Sem resumo ainda, o cartão mostra o esqueleto; sem Contato no
 * resumo, não cai para a leitura antiga (D-01).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { PAPEL_DO_VINCULO } from "@n1/dominio/derive-conversacional";
import type { ResumoDaTarefaConversacional } from "@n1/dominio/crm/resumo-da-tarefa";
import type { DataState } from "@n1/dominio/state";
import type { Link, Task } from "@n1/dominio/types";

const { estado, resumos } = vi.hoisted(() => ({
  estado: { atual: undefined as unknown },
  resumos: new Map<string, unknown>(),
}));

vi.mock("@/dados/store", async (original) => {
  const real = await original<typeof import("@/dados/store")>();
  return { ...real, useData: <T,>(seletor: (dados: DataState) => T): T => seletor(estado.atual as DataState) };
});

vi.mock("@/dados/crm/tarefas-conversacionais", () => ({
  useResumoDaTarefa: (taskId: string) => resumos.get(taskId),
}));

import { CartaoConversacional, dadosDoCartaoConversacional } from "./cartao-conversacional";
import { CartaoDeTarefa } from "./cartao-de-tarefa";
import { CelulaDoCanal, CelulaDoContato, EstadoDaConversaNaLinha } from "./tabela-de-tarefas";

const CONVERSA_PENDENTE = { situacao: "pendente", estado: "ativo", atribuido: null } as const;

function task(id: string, extra: Partial<Task> = {}): Task {
  return { id, listId: "l1", title: `Tarefa ${id}`, assignees: [], taskTypeId: "tt1", tagIds: [], dependencies: [], checklists: [], priority: "semPrioridade", lifecycle: "ativo", ...extra } as unknown as Task;
}

function vinculo(taskId: string, toType: Link["toType"], toId: string, role: string): Link {
  return { id: `v_${taskId}_${toType}`, fromType: "task", fromId: taskId, toType, toId, role } as unknown as Link;
}

const QUALIFICACAO = { id: "cat_qual_lead", workspaceId: "ws", kind: "qualificacao", name: "Lead quente", order: 0, lifecycle: "ativo" };

function definirEstado(tarefas: Task[], links: Link[]): DataState {
  const dados = {
    tasks: tarefas,
    links,
    members: [],
    agents: [],
    catalog: [QUALIFICACAO],
    taskTypes: [{ id: "tt1", name: "Reunião", icon: "calendar" }],
    workspace: { locale: { tag: "pt-BR", timeZone: "America/Sao_Paulo", currency: "BRL", firstDayOfWeek: 1 } },
  } as unknown as DataState;
  estado.atual = dados;
  return dados;
}

const RESUMO: ResumoDaTarefaConversacional = {
  taskId: "t1",
  contato: { id: "c9", nome: "Marina Alves" },
  canal: { id: "k1", nome: "Comercial", tipo: "whatsapp", provedor: "whatsapp-cloud", conexao: "conectada" },
  ultimaMensagem: { trecho: "Pode me ligar amanhã?", direcao: "recebida", criadoEm: new Date().toISOString() },
  negocio: { id: "n1", titulo: "Proposta anual", etapa: "Negociação" },
  empresa: null,
  qualificacaoId: null,
  conversa: null,
};

const acoes = { onOpen: () => undefined, onDragStart: () => undefined, onDragEnd: () => undefined };

afterEach(() => {
  cleanup();
  resumos.clear();
});

describe("dadosDoCartaoConversacional — quem é conversacional", () => {
  it("(a) a Tarefa que aponta para um Contato (por id) é conversacional, sem ler Contato do estado", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    expect(dadosDoCartaoConversacional(dados, t)?.task).toBe(t);
  });

  it("(a) sem Vínculo com Contato, não é: o quadro cai no cartão de Tarefa", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "deal", "n1", PAPEL_DO_VINCULO.negocio)]);
    expect(dadosDoCartaoConversacional(dados, t)).toBeUndefined();
  });
});

describe("CartaoConversacional — o que o resumo mostra", () => {
  it("(b) mostra o nome do Contato, o Canal com o selo do provedor e o trecho da última Mensagem", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", RESUMO);
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByText("Marina Alves")).toBeTruthy();
    expect(screen.getByText("Comercial")).toBeTruthy();
    expect(screen.getByText("oficial")).toBeTruthy();
    expect(screen.getByText("Pode me ligar amanhã?")).toBeTruthy();
  });

  it("(b) o texto da Mensagem é texto, não HTML (T-14-38)", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { ...RESUMO, ultimaMensagem: { ...RESUMO.ultimaMensagem!, trecho: '<img src=x onerror="alert(1)">' } });
    const { container } = render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(container.querySelector("img[src='x']")).toBeNull();
    expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeTruthy();
  });

  it("(g) D-15-05: com Empresa no resumo o cartão mostra o nome dela; sem Empresa, a linha não aparece", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { ...RESUMO, empresa: { id: "e1", nome: "Acme" } });
    const { unmount } = render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByText("Acme")).toBeTruthy();
    unmount();

    resumos.set("t1", { ...RESUMO, empresa: null });
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.queryByText("Acme")).toBeNull();
    expect(screen.queryByLabelText("Empresa")).toBeNull();
  });

  it("(h) D-15-05: a qualificação mostra o rótulo do Catálogo; id que o Catálogo não tem não mostra nada", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { ...RESUMO, qualificacaoId: "cat_qual_lead" });
    const { unmount } = render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByText("Lead quente")).toBeTruthy();
    unmount();

    resumos.set("t1", { ...RESUMO, qualificacaoId: "cat_que_nao_existe" });
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.queryByText("Lead quente")).toBeNull();
    expect(screen.queryByText("cat_que_nao_existe")).toBeNull();
  });

  it("(i) D-15-05: o estado da Conversa aparece em pílula (Aberta, Pendente ou Resolvida); sem Conversa, nada", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { ...RESUMO, conversa: CONVERSA_PENDENTE });
    const { unmount } = render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByText("Pendente")).toBeTruthy();
    unmount();

    resumos.set("t1", { ...RESUMO, conversa: null });
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.queryByText("Pendente")).toBeNull();
    expect(screen.queryByText("Aberta")).toBeNull();
  });

  it("(j) D-15-06: a temperatura do Contato não volta ao cartão", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { ...RESUMO, empresa: { id: "e1", nome: "Acme" }, qualificacaoId: "cat_qual_lead", conversa: CONVERSA_PENDENTE });
    const { container } = render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(container.textContent?.toLowerCase()).not.toContain("temperatura");
  });

  it("(c) sem resumo ainda: o esqueleto, sem nome nem Mensagem inventados", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    const { container } = render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(container.querySelector(".esqueleto")).not.toBeNull();
    expect(screen.queryByText("Sem mensagem trocada ainda.")).toBeNull();
  });

  it("(d) resumo sem Contato nem Mensagem: o que a api disse, sem voltar à leitura antiga (D-01)", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { taskId: "t1", contato: null, canal: null, ultimaMensagem: null, negocio: null, empresa: null, qualificacaoId: null, conversa: null });
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByText("Contato indisponível")).toBeTruthy();
    expect(screen.getByText("Sem mensagem trocada ainda.")).toBeTruthy();
  });
});

describe("a tabela e o cartão de Reunião leem o resumo", () => {
  it("(e) as células Contato e Canal da linha vêm do resumo", () => {
    definirEstado([task("t1")], []);
    resumos.set("t1", RESUMO);
    render(
      <table>
        <tbody>
          <tr>
            <CelulaDoContato taskId="t1" />
            <CelulaDoCanal taskId="t1" />
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByText("Marina Alves")).toBeTruthy();
    expect(screen.getByText("Comercial")).toBeTruthy();
  });

  it("(e) sem resumo, as células ficam vazias para os olhos e dizem o que falta ao leitor de tela (sem travessão)", () => {
    definirEstado([task("t1")], []);
    const { container } = render(
      <table>
        <tbody>
          <tr>
            <CelulaDoContato taskId="t1" />
            <CelulaDoCanal taskId="t1" />
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByText("Sem Contato").classList.contains("sr-only")).toBe(true);
    expect(screen.getByText("Sem Canal").classList.contains("sr-only")).toBe(true);
    expect(container.textContent).not.toContain("—");
  });

  it("(g) D-15-05: a linha da tabela mostra a Empresa e a qualificação junto do Contato, e o estado da Conversa junto do Status", () => {
    definirEstado([task("t1")], []);
    resumos.set("t1", { ...RESUMO, empresa: { id: "e1", nome: "Acme" }, qualificacaoId: "cat_qual_lead", conversa: CONVERSA_PENDENTE });
    render(
      <table>
        <tbody>
          <tr>
            <CelulaDoContato taskId="t1" />
            <CelulaDoCanal taskId="t1" />
            <td>
              <EstadoDaConversaNaLinha taskId="t1" />
            </td>
          </tr>
        </tbody>
      </table>,
    );
    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.getByText("Lead quente")).toBeTruthy();
    expect(screen.getByText("Pendente")).toBeTruthy();
    // WP4 (trabalho-49): o estado da Conversa saiu da célula do Canal (que some abaixo de @4xl e escondia
    // o estado abaixo de @6xl) e mora sob o Status, que aparece em toda largura.
    const celulaDoCanal = screen.getByText("Comercial").closest("td") as HTMLElement;
    expect(within(celulaDoCanal).queryByText("Pendente")).toBeNull();
  });

  it("(f) o cartão de Tarefa de uma Reunião mostra o título do Negócio do resumo", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "deal", "n1", PAPEL_DO_VINCULO.negocio)]);
    resumos.set("t1", RESUMO);
    render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    expect(screen.getByText(/Reunião · Proposta anual/)).toBeTruthy();
  });
});

describe("segunda passada · o cartão do Quadro (U-049, U-216)", () => {
  /** O estado falso com as Tags que o cartão pinta. */
  function comTags(tarefas: Task[]): DataState {
    const dados = definirEstado(tarefas, []) as unknown as Record<string, unknown>;
    dados.tags = [
      { id: "tg1", name: "Cliente grande", color: "var(--info)" },
      { id: "tg2", name: "Renovação", color: "var(--aviso)" },
    ];
    return dados as unknown as DataState;
  }

  it("o cartão se chama pelo título e pelo código, e o resto vai à descrição; o ⋯ fica fora do botão", () => {
    const t = task("t1", { readableId: "N1-5104", title: "Fase 4 - OpEx", priority: "alta", tagIds: ["tg1"] });
    const dados = comTags([t]);
    render(<CartaoDeTarefa state={dados} task={t} {...acoes} menu={<button type="button">Mais opções de Fase 4 - OpEx, N1-5104</button>} />);
    const cartao = screen.getByRole("button", { name: "Fase 4 - OpEx, N1-5104" });
    const descricao = (cartao.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(descricao).toContain("Cliente grande");
    expect(descricao).toContain("Prazo");
    const mais = screen.getByRole("button", { name: "Mais opções de Fase 4 - OpEx, N1-5104" });
    expect(cartao.contains(mais)).toBe(false);
    // O progresso vazio diz o que falta, não um travessão.
    expect(cartao.textContent).toContain("sem Checklist");
    expect(cartao.textContent).not.toContain("—");
  });

  it("os selos ficam numa linha: os que não cabem vão para um «+N», com os nomes na dica e no leitor de tela", () => {
    const t = task("t1", { priority: "alta", tagIds: ["tg1", "tg2"] });
    const dados = comTags([t]);
    const largura = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth");
    const caixa = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth");
    // Cada selo mede 80 px e a fila tem 200 px: cabem o primeiro e o "+2".
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 80 });
    Object.defineProperty(Element.prototype, "clientWidth", { configurable: true, get: () => 200 });
    try {
      render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
      const mais = screen.getByText("+2").closest("[data-selo-mais]") as HTMLElement;
      expect(mais.getAttribute("title")).toBe("Cliente grande, Renovação");
      expect(mais.style.visibility).toBe("");
      const escondidos = [...document.querySelectorAll<HTMLElement>("[data-selo]")].filter((no) => no.hidden);
      expect(escondidos).toHaveLength(2);
    } finally {
      if (largura) Object.defineProperty(HTMLElement.prototype, "offsetWidth", largura);
      if (caixa) Object.defineProperty(Element.prototype, "clientWidth", caixa);
    }
  });

  it("a altura é a mesma em todo cartão: o título reserva duas linhas e a fila dos selos existe mesmo vazia", () => {
    const t = task("t1", { title: "Curto" });
    const dados = comTags([t]);
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    const titulo = container.querySelector(".ed-subtitulo") as HTMLElement;
    expect(titulo.style.minHeight).toBe("calc(2 * var(--ed-subtitulo-lh))");
    const fila = container.querySelector("[id$='-selos']") as HTMLElement;
    expect(fila).not.toBeNull();
    expect(fila.children).toHaveLength(0);
    expect(fila.style.minHeight).toBe("var(--pilula-h)");
  });

  it("o cartão conversacional se chama pelo Contato e pela Tarefa", () => {
    const t = task("t1", { title: "Enviar cronograma" });
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", RESUMO);
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByRole("button", { name: "Marina Alves, Enviar cronograma" })).toBeTruthy();
  });
});
