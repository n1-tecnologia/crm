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
import { buildSeed } from "@n1/dominio/seed";
import { CP } from "@n1/dominio/operations";
import { effectiveListConfig, isTerminalCategory, tipoPadraoDaLista } from "@n1/dominio/derive";
import { diaCivilNoFuso } from "@n1/dominio/recortes-de-tarefas";
import { PAPEL_DO_VINCULO } from "@n1/dominio/derive-conversacional";
import type { ResumoDaTarefaConversacional } from "@n1/dominio/crm/resumo-da-tarefa";
import type { DataState } from "@n1/dominio/state";
import type { Link, Task } from "@n1/dominio/types";
import { PAGAR_PROFILE } from "@/features/estrutura/financeiro/lens";
import { montarTarefaConversacional, TAREFA_DO_ESPELHO } from "./tarefa-conversacional-de-teste";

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
import { CartaoDeTarefa, nomeDoCartaoDeTarefa } from "./cartao-de-tarefa";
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
    // Terceira passada · P3-5: o cartão de Tarefa pergunta à Lista se ela é conversacional e qual é o Tipo padrão dela;
    // sem a Lista no estado, nenhuma das duas (o cartão compacto, com o Tipo à vista).
    lists: [],
    members: [],
    agents: [],
    catalog: [QUALIFICACAO],
    taskTypes: [{ id: "tt1", name: "Reunião", icon: "calendar" }],
    // As chaves reais do Locale do domínio (`language`, `timezone`): com `tag`/`timeZone` a data saía no formato do sistema de quem roda o teste.
    workspace: { locale: { language: "pt-BR", timezone: "America/Sao_Paulo", currency: "BRL" } },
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
    expect(screen.queryByText("Sem Mensagem trocada ainda.")).toBeNull();
  });

  it("(d) resumo sem Contato nem Mensagem: o que a api disse, sem voltar à leitura antiga (D-01)", () => {
    const t = task("t1");
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", { taskId: "t1", contato: null, canal: null, ultimaMensagem: null, negocio: null, empresa: null, qualificacaoId: null, conversa: null });
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByText("Contato indisponível")).toBeTruthy();
    expect(screen.getByText("Sem Mensagem trocada ainda.")).toBeTruthy();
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
    const t = task("t1", { readableId: "N1-5104", title: "Fase 4 - OpEx", priority: "alta", tagIds: ["tg1"], dueDate: { form: "civilDay", value: "2030-04-24" } });
    const dados = comTags([t]);
    render(<CartaoDeTarefa state={dados} task={t} {...acoes} menu={<button type="button">Mais opções de Fase 4 - OpEx, N1-5104</button>} />);
    const cartao = screen.getByRole("button", { name: "Fase 4 - OpEx, N1-5104" });
    const descricao = (cartao.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(descricao).toContain("Cliente grande");
    // Terceira passada · P3-5 (U-034): no cartão compacto o prazo é um selo da linha de metadados (a data), não o
    // destaque "Prazo"; a descrição continua dizendo o que o nome curto deixou de fora.
    expect(descricao).toContain("24/04/2030");
    expect(descricao).toContain("Alta");
    const mais = screen.getByRole("button", { name: "Mais opções de Fase 4 - OpEx, N1-5104" });
    expect(cartao.contains(mais)).toBe(false);
    // O compacto mostra só o que está preenchido: nem o progresso vazio, nem um travessão.
    expect(cartao.textContent).not.toContain("Sem Checklist");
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

  it("a altura é a mesma em todo cartão: o título reserva duas linhas e a linha de metadados existe mesmo vazia", () => {
    const t = task("t1", { title: "Curto" });
    const dados = comTags([t]);
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    // Terceira passada · P3-5 (U-034): o cartão compacto reserva as duas linhas do título na letra dele (`app-md`), a do
    // subtítulo e a da linha de metadados, sem nenhum selo nela. A linha reserva a maior das duas alturas que ela pode
    // ter: a da pílula e a do avatar do Responsável (`--avatar-sm`, sempre mais alto que a pílula nos quatro degraus).
    const titulo = container.querySelector("[data-titulo-do-cartao]") as HTMLElement;
    expect(titulo.style.minHeight).toBe("calc(2 * var(--app-md-lh))");
    const fila = container.querySelector("[id$='-selos']") as HTMLElement;
    expect(fila).not.toBeNull();
    expect(fila.querySelectorAll("[data-selo]")).toHaveLength(0);
    expect(fila.style.minHeight).toBe("max(var(--pilula-h), var(--avatar-sm))");
  });

  it("o cartão conversacional se chama pelo Contato e pela Tarefa", () => {
    const t = task("t1", { title: "Enviar cronograma" });
    const dados = definirEstado([t], [vinculo("t1", "contact", "c9", PAPEL_DO_VINCULO.contato)]);
    resumos.set("t1", RESUMO);
    render(<CartaoConversacional data={dadosDoCartaoConversacional(dados, t)!} {...acoes} />);
    expect(screen.getByRole("button", { name: "Marina Alves, Enviar cronograma" })).toBeTruthy();
  });
});

/* ── Terceira passada · P3-5 ─────────────────────────────────────────────────────────────────────────────────── */

describe("Terceira passada · P3-5 — o cartão compacto do Quadro (U-034)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * O relógio às 15 h de UTC de hoje (meio-dia em Brasília). "Vencida" (`isOverdue`, no domínio) conta o dia no fuso do
   * processo, e "vence hoje" conta no fuso do Espaço. Com o processo em UTC (o passo "testes em UTC" da CI), das 21 h
   * à meia-noite de Brasília os dois discordam, e a Tarefa que vence hoje saía vencida. Ao meio-dia, os dois fusos
   * estão no mesmo dia.
   */
  const noMeioDoDia = (): void => {
    const d = new Date();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 15));
  };

  /** O seed de verdade: a Lista, o Tipo padrão dela, os Membros e a conta a pagar. */
  function doSeed(): DataState {
    const dados = buildSeed();
    estado.atual = dados;
    return dados;
  }
  /** Uma Tarefa ativa da Prospecção, no Tipo padrão da Lista, sem Responsável, prazo, Tag nem progresso. */
  function daProspeccao(dados: DataState): Task {
    const t = dados.tasks.find((x) => x.listId === "lst_prospeccao" && x.parentTaskId === undefined && x.lifecycle === "ativo")!;
    Object.assign(t, { taskTypeId: tipoPadraoDaLista(dados, t.listId)!, assignees: [], tagIds: [], checklists: [], priority: "semPrioridade", dueDate: undefined, dependencies: [] });
    return t;
  }
  const descricaoDe = (cartao: HTMLElement) =>
    (cartao.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");

  it("no Tipo padrão da Lista não há rosto, nem o destaque «Prazo», nem o rodapé; o título é a letra de nome de registro", () => {
    const dados = doSeed();
    const t = daProspeccao(dados);
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    const cartao = screen.getByRole("button", { name: nomeDoCartaoDeTarefa(t) });
    expect(cartao.classList.contains("card-negocio")).toBe(true);
    expect(container.querySelector("[data-rosto-do-cartao]")).toBeNull();
    expect(container.querySelector(".ed-subtitulo")).toBeNull();
    expect((container.querySelector("[data-titulo-do-cartao]") as HTMLElement).classList.contains("app-md")).toBe(true);
    // Sem o que mostrar, nada de "Prazo Sem prazo", "Responsável Sem Responsável" nem "Progresso Sem Checklist".
    for (const ruido of ["Prazo", "Sem prazo", "Responsável", "Sem Responsável", "Sem Checklist"]) expect(cartao.textContent, ruido).not.toContain(ruido);
    // O código fica no subtítulo; o Tipo padrão não se repete nele.
    const tipo = dados.taskTypes.find((x) => x.id === t.taskTypeId)!.name;
    if (t.readableId) expect(descricaoDe(cartao)).toContain(t.readableId);
    expect(descricaoDe(cartao)).not.toContain(tipo);
  });

  it("um Tipo que não é o padrão da Lista leva o rosto pequeno (a altura de um controle pequeno, não o círculo de 64 px) e o nome do Tipo", () => {
    const dados = doSeed();
    const t = daProspeccao(dados);
    const outro = effectiveListConfig(dados, t.listId)!.taskTypeIds.find((id) => id !== t.taskTypeId)!;
    t.taskTypeId = outro;
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    const rosto = container.querySelector("[data-rosto-do-cartao]") as HTMLElement;
    expect(rosto.getAttribute("data-rosto-do-cartao")).toBe("pequeno");
    expect(rosto.classList.contains("size-16")).toBe(false);
    expect(rosto.style.width).toBe("var(--controle-h-sm)");
    expect(descricaoDe(screen.getByRole("button", { name: nomeDoCartaoDeTarefa(t) }))).toContain(dados.taskTypes.find((x) => x.id === outro)!.name);
  });

  it("o prazo é um selo colorido na linha de metadados: vencida em vermelho (e dito ao leitor de tela), vence hoje em âmbar, adiante neutro", () => {
    noMeioDoDia();
    const dados = doSeed();
    const t = daProspeccao(dados);
    const fuso = dados.workspace.locale.timezone;
    const selo = () => screen.getByText((_, no) => no?.classList.contains("pilula") === true && /\d{2}\/\d{2}\/\d{4}/.test(no.textContent ?? ""));

    t.dueDate = { form: "civilDay", value: "2020-01-15" };
    const { unmount } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    expect(selo().getAttribute("style")).toContain("var(--erro)");
    expect(selo().textContent).toContain("15/01/2020, vencida");
    // O vencido aparece uma vez: sem o selo "Vencida" à parte.
    expect(screen.queryByText("Vencida")).toBeNull();
    unmount();

    t.dueDate = { form: "civilDay", value: diaCivilNoFuso(new Date(), fuso) };
    const segundo = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    expect(selo().getAttribute("style")).toContain("var(--aviso)");
    expect(selo().textContent).toContain("vence hoje");
    segundo.unmount();

    t.dueDate = { form: "civilDay", value: "2099-12-31" };
    render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    expect(selo().getAttribute("style")).toContain("var(--texto-3)");
    expect(selo().textContent).toBe("31/12/2099");
  });

  /** O selo do prazo: a pílula com a data. */
  const seloDoPrazo = () => screen.getByText((_, no) => no?.classList.contains("pilula") === true && /\d{2}\/\d{2}\/\d{4}/.test(no.textContent ?? ""));

  it("a Tarefa fechada (concluída ou cancelada) que vence hoje não «vence hoje»: o selo fica neutro, sem o âmbar (uma concluída nunca vence)", () => {
    noMeioDoDia();
    const dados = doSeed();
    const t = daProspeccao(dados);
    t.dueDate = { form: "civilDay", value: diaCivilNoFuso(new Date(), dados.workspace.locale.timezone) };
    const fechados = effectiveListConfig(dados, t.listId)!.statusSet.definitions.filter((d) => isTerminalCategory(d.category));
    expect(fechados.length).toBeGreaterThan(0);
    for (const status of fechados) {
      t.statusId = status.id;
      const { unmount } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
      expect(seloDoPrazo().getAttribute("style"), status.name).toContain("var(--texto-3)");
      expect(seloDoPrazo().getAttribute("style"), status.name).not.toContain("var(--aviso)");
      expect(seloDoPrazo().textContent, status.name).not.toContain("vence hoje");
      expect(descricaoDe(screen.getByRole("button", { name: nomeDoCartaoDeTarefa(t) })), status.name).not.toContain("vence hoje");
      unmount();
    }
  });

  it("no Quadro do Financeiro, a conta paga ou negada que vence hoje também fica neutra; a aberta, âmbar", () => {
    noMeioDoDia();
    const dados = doSeed();
    const conta = dados.tasks.find((x) => x.listId === CP.listId && x.parentTaskId === undefined && x.lifecycle === "ativo")!;
    conta.dueDate = { form: "civilDay", value: diaCivilNoFuso(new Date(), dados.workspace.locale.timezone) };
    const definicoes = effectiveListConfig(dados, CP.listId)!.statusSet.definitions;
    const fechados = definicoes.filter((d) => isTerminalCategory(d.category));
    expect(fechados.length).toBeGreaterThan(0);
    for (const status of fechados) {
      conta.statusId = status.id;
      const { unmount } = render(<CartaoDeTarefa state={dados} task={conta} financeiro={PAGAR_PROFILE} {...acoes} />);
      expect(seloDoPrazo().getAttribute("style"), status.name).toContain("var(--texto-3)");
      expect(seloDoPrazo().textContent, status.name).not.toContain("vence hoje");
      unmount();
    }
    conta.statusId = definicoes.find((d) => !isTerminalCategory(d.category))!.id;
    render(<CartaoDeTarefa state={dados} task={conta} financeiro={PAGAR_PROFILE} {...acoes} />);
    expect(seloDoPrazo().getAttribute("style")).toContain("var(--aviso)");
    expect(seloDoPrazo().textContent).toContain("vence hoje");
  });

  it("com e sem Responsável, a linha de metadados reserva a mesma altura, e ela cobre a do avatar (U-216)", () => {
    const dados = doSeed();
    const t = daProspeccao(dados);
    const sem = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    const reservaSemNinguem = (sem.container.querySelector("[data-metadados-do-cartao]") as HTMLElement).style.minHeight;
    sem.unmount();
    const [um] = dados.members.filter((m) => m.state === "ativo");
    delete (um as { photoFileId?: string }).photoFileId;
    t.assignees = [{ kind: "member", id: um!.id }];
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    const linha = container.querySelector("[data-metadados-do-cartao]") as HTMLElement;
    expect(linha.style.minHeight).toBe(reservaSemNinguem);
    // O avatar mede `--avatar-sm`, mais que a pílula: a reserva leva as duas medidas, e o cartão com alguém não cresce.
    const avatar = [...linha.querySelectorAll<HTMLElement>("[title]")].find((no) => no.title.startsWith(um!.displayName))!;
    expect(avatar.style.height).toBe("var(--avatar-sm)");
    expect(linha.style.minHeight).toContain(avatar.style.height);
    expect(linha.style.minHeight).toContain("var(--pilula-h)");
  });

  it("o avatar do Responsável fecha a linha de metadados, com o nome para o leitor de tela, e o «+N» dos outros", () => {
    const dados = doSeed();
    const t = daProspeccao(dados);
    const [um, dois] = dados.members.filter((m) => m.state === "ativo");
    delete (um as { photoFileId?: string }).photoFileId;
    t.assignees = [
      { kind: "member", id: um!.id },
      { kind: "member", id: dois!.id },
    ];
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    const linha = container.querySelector("[data-metadados-do-cartao]") as HTMLElement;
    expect(linha.lastElementChild?.textContent).toContain(um!.displayName);
    expect(linha.lastElementChild?.textContent).toContain("+1");
    expect(descricaoDe(screen.getByRole("button", { name: nomeDoCartaoDeTarefa(t) }))).toContain("e mais 1 Responsável");
  });

  it("numa conta, o valor abre a linha de metadados e a contraparte é o subtítulo; sem Valor informado, nada de R$ 0,00", () => {
    const dados = doSeed();
    const conta = dados.tasks.find((x) => x.listId === CP.listId && x.parentTaskId === undefined && x.lifecycle === "ativo")!;
    conta.fieldValues = [
      { definitionId: CP.fields.valor, value: 1234.56, state: "ativo" },
      { definitionId: CP.fields.nomeFornecedor, value: "Loja Exemplo de Informática", state: "ativo" },
    ] as Task["fieldValues"];
    const { container, unmount } = render(<CartaoDeTarefa state={dados} task={conta} financeiro={PAGAR_PROFILE} {...acoes} />);
    const linha = container.querySelector("[data-metadados-do-cartao]") as HTMLElement;
    expect(linha.firstElementChild?.textContent).toMatch(/R\$\s?1\.234,56/);
    expect(container.querySelector("[id$='-subtitulo']")?.textContent).toBe("Loja Exemplo de Informática");
    // A conta é sempre do Tipo padrão da Lista dela: sem rosto.
    expect(container.querySelector("[data-rosto-do-cartao]")).toBeNull();
    unmount();

    conta.fieldValues = [];
    render(<CartaoDeTarefa state={dados} task={conta} financeiro={PAGAR_PROFILE} {...acoes} />);
    expect(document.body.textContent).not.toMatch(/R\$/);
  });

  it("a Tarefa de uma Lista conversacional segue no quadro padrão, como o cartão conversacional ao lado (que não muda)", () => {
    const dados = doSeed();
    montarTarefaConversacional(dados);
    const t = dados.tasks.find((x) => x.id === TAREFA_DO_ESPELHO)!;
    const { container } = render(<CartaoDeTarefa state={dados} task={t} {...acoes} />);
    expect(container.querySelector(".ed-subtitulo")).not.toBeNull();
    expect(container.querySelector("[data-rosto-do-cartao='grande']")).not.toBeNull();
    expect(container.textContent).toContain("Prazo");
    expect(container.querySelector("[data-metadados-do-cartao]")).toBeNull();
  });
});
