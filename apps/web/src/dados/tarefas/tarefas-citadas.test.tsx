// @vitest-environment jsdom
/**
 * Fase 18 (18-16, D-18-07, D-18-08, D-18-01): as telas que citam Tarefas por id a partir de OUTRO registro (Aprovação,
 * Reunião, Vínculo do CRM) garantem essas Tarefas no servidor, em vez de achá-las num Espaço inteiro que o navegador não
 * tem mais. O store é o de verdade, em modo `fatiado` (só a estrutura, que leva `approvals` e `links`), e o servidor falso
 * responde `GET /tarefas/:id` e `POST /tarefas/por-ids` pelas mesmas funções do domínio que a api usa
 * (`servidor-de-tarefas-de-teste.tsx`).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import type { ApprovalRequest, Task } from "@n1/dominio/types";
import AprovacoesPage from "@/app/(shell)/ia/aprovacoes/page";
import ReuniaoPage from "@/app/(shell)/crm/reunioes/[reuniao]/page";
import { useResumoDaTarefa } from "@/dados/crm/tarefas-conversacionais";
import { useData } from "@/dados/store";
import { ConversationThread } from "@/features/crm/conversation-thread";
import { TarefasDoContato } from "@/features/crm/tarefas-do-contato";
import { MEMBRO, criarServidorDeTarefas } from "./servidor-de-tarefas-de-teste";

const { obterSessao, negocio } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  // `doContato`: os ids dos Negócios que `GET /negocios?contatoId=` devolve ao fio.
  negocio: { proprietarioId: "mem_thiago" as string | null, doContato: [] as string[] },
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ia/aprovacoes",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// A Reunião também fala com as tabelas do CRM; nenhuma rede para elas aqui (o foco é a Tarefa por id).
vi.mock("@/dados/crm/negocios", () => ({
  useNegocios: () => ({
    data: { itens: negocio.doContato.map((id) => ({ id, titulo: id, valor: null, moeda: "BRL" })), total: negocio.doContato.length },
    isLoading: false,
  }),
  useNegocio: (id: string | undefined) => ({
    data:
      id === undefined
        ? undefined
        : {
            negocio: { id, titulo: "Negócio de teste", objeto: "", estado: "ativo", valor: null, moeda: "BRL", contatoId: null, empresaId: null, proprietarioId: negocio.proprietarioId, dataPrevistaFechamento: null },
            funil: { id: "f1", nome: "Funil", estado: "ativo" },
            etapa: { id: "e1", nome: "Etapa" },
            empresa: null,
            contato: null,
          },
    isLoading: false,
  }),
}));
vi.mock("@/dados/crm/contatos", () => ({ useContato: () => ({ data: undefined, isLoading: false }) }));
vi.mock("@/dados/crm/empresas", () => ({ useEmpresa: () => ({ data: undefined, isLoading: false }) }));
vi.mock("@/dados/crm/atividades", () => ({ useAtividades: () => ({ atividades: [], erro: undefined }) }));

/** Três Tarefas do seed que a Mary alcança, e uma que o servidor não devolve (oculta ou apagada). */
const TAREFAS_DE_ORIGEM = ["tsk_cr_saque_set", "tsk_seed_3", "tsk_seed_1"] as const;
const OCULTA = "tsk_oculta_para_a_mary";
/** A call do Negócio de referência: Tipo Reunião, ligada a `deal_sdr_1` por Vínculo na estrutura. */
const REUNIAO = "tsk_call_ref";

let servidor: ReturnType<typeof criarServidorDeTarefas>;

function solicitacao(id: string, taskId: string): ApprovalRequest {
  return {
    id,
    origin: { kind: "processTask", taskId, processStep: "pagamento", threadCommentId: `cmt_${id}` },
    requestedBy: { kind: "member", id: MEMBRO },
    reason: "processo",
    object: { toolId: "", input: "", targetResourceType: "task", targetResourceId: taskId, effectClass: "leitura" },
    approverMemberId: MEMBRO,
    createdAt: "2026-10-01T10:00:00.000Z",
  };
}

const tarefaDaBusca = (id: string, title: string, vencimento?: string): Task =>
  ({ id, title, ...(vencimento ? { dueDate: { form: "instant", value: vencimento } } : {}) }) as unknown as Task;

const titulo = (id: string): string => {
  const t = servidor.servidor.tasks.find((x) => x.id === id);
  if (!t) throw new Error(`o seed não tem ${id}`);
  return t.title;
};

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset().mockResolvedValue({ data: { session: { access_token: "tok" } } });
  negocio.proprietarioId = "mem_thiago";
  negocio.doContato = [];
  servidor = criarServidorDeTarefas();
  vi.stubGlobal("fetch", servidor.fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Aprovações da IA: as Tarefas de origem num pedido só (D-18-07)", () => {
  function comAprovacoes() {
    servidor.servidor.approvals.push(
      ...TAREFAS_DE_ORIGEM.map((taskId, i) => solicitacao(`apr_citada_${i}`, taskId)),
      solicitacao("apr_citada_oculta", OCULTA),
    );
  }

  it("pede as quatro origens num único POST /tarefas/por-ids, com esqueleto até chegar, e depois mostra os cartões de hoje", async () => {
    comAprovacoes();
    servidor.segurarTarefas();
    render(
      <servidor.Raiz>
        <AprovacoesPage />
      </servidor.Raiz>,
    );

    // enquanto as Tarefas não chegam: um esqueleto por cartão, nenhum título, nenhum cartão sumido
    await waitFor(() => expect(servidor.transporte.tarefasPorIds).toHaveBeenCalledTimes(1));
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(4);
    for (const id of TAREFAS_DE_ORIGEM) expect(screen.queryByText(titulo(id))).toBeNull();

    await act(async () => {
      servidor.liberarTarefas();
    });
    for (const id of TAREFAS_DE_ORIGEM) expect(await screen.findByText(titulo(id))).toBeTruthy();

    // um pedido só, com todas as origens juntas; nenhuma Tarefa pedida uma a uma
    const chamadas = vi.mocked(servidor.transporte.tarefasPorIds!).mock.calls;
    expect(chamadas).toHaveLength(1);
    expect([...chamadas[0]![0]].sort()).toEqual([...TAREFAS_DE_ORIGEM, OCULTA].sort());
    expect(servidor.tarefa).not.toHaveBeenCalled();
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);
  });

  it("a origem que o servidor não devolve (oculta) fica sem cartão, como hoje, e as outras aparecem", async () => {
    comAprovacoes();
    render(
      <servidor.Raiz>
        <AprovacoesPage />
      </servidor.Raiz>,
    );

    for (const id of TAREFAS_DE_ORIGEM) expect(await screen.findByText(titulo(id))).toBeTruthy();
    // três cartões de "Solicitação de pagamento": o da Tarefa oculta não desenha nada
    await waitFor(() => expect(screen.getAllByText("Solicitação de pagamento")).toHaveLength(3));
    expect(document.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);
  });

  it("sem nenhuma Aprovação de processo, nada é pedido ao servidor", async () => {
    render(
      <servidor.Raiz>
        <AprovacoesPage />
      </servidor.Raiz>,
    );
    expect(await screen.findByText("Nenhuma Solicitação aguarda sua decisão.")).toBeTruthy();
    expect(servidor.transporte.tarefasPorIds).not.toHaveBeenCalled();
    expect(servidor.tarefa).not.toHaveBeenCalled();
  });
});

describe("Reunião: a Tarefa por id e as próximas vindas do servidor (D-18-07, D-18-08)", () => {
  const montar = () =>
    render(
      <servidor.Raiz>
        <ReuniaoPage params={Promise.resolve({ reuniao: REUNIAO })} />
      </servidor.Raiz>,
    );

  it("abre pedindo só a Reunião por id (nunca a Lista), com esqueleto até chegar e sem 'não encontrada' antes da resposta", async () => {
    servidor.segurarTarefas();
    await act(async () => {
      montar();
    });

    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByText("Esta Reunião não existe.")).toBeNull();
    expect(servidor.eventos.filter((e) => e.startsWith("tarefa:"))).toEqual([`tarefa:${REUNIAO}`]);

    await act(async () => {
      servidor.liberarTarefas();
    });
    expect(await screen.findByRole("heading", { name: titulo(REUNIAO) })).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(servidor.tarefa).toHaveBeenCalledTimes(1);
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
  });

  it("uma Reunião que o servidor não devolve mostra a tela de não encontrada", async () => {
    await act(async () => {
      render(
        <servidor.Raiz>
          <ReuniaoPage params={Promise.resolve({ reuniao: "tsk_reuniao_que_nao_existe" })} />
        </servidor.Raiz>,
      );
    });
    expect(await screen.findByText("Esta Reunião não existe.")).toBeTruthy();
  });

  it("as próximas saem de GET /tarefas com o dono do Negócio, abertas, por vencimento e sem a própria Reunião", async () => {
    servidor.achadas.itens = [
      tarefaDaBusca("tsk_depois", "Enviar a proposta", "2026-12-20T15:00:00.000Z"),
      tarefaDaBusca(REUNIAO, "A própria Reunião", "2026-12-01T10:00:00.000Z"),
      tarefaDaBusca("tsk_antes", "Ligar para o cliente", "2026-12-02T09:00:00.000Z"),
    ];
    await act(async () => {
      montar();
    });

    expect(await screen.findByText("Ligar para o cliente")).toBeTruthy();
    expect(screen.getByText("Enviar a proposta")).toBeTruthy();
    expect(screen.queryByText("A própria Reunião")).toBeNull();
    // por vencimento: a mais próxima primeiro
    const ordem = ["Ligar para o cliente", "Enviar a proposta"].map((t) => (document.body.textContent ?? "").indexOf(t));
    expect(ordem[0]).toBeLessThan(ordem[1]!);

    const pedidos = servidor.fetchFalso.mock.calls.map((c) => new URL(String(c[0]))).filter((u) => u.pathname === "/tarefas");
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]!.searchParams.get("responsavelId")).toBe("mem_thiago");
    expect(pedidos[0]!.searchParams.get("abertas")).toBe("1");
    expect(pedidos[0]!.searchParams.has("q")).toBe(false);
  });

  it("Negócio sem Proprietário: nenhuma busca de próximas", async () => {
    negocio.proprietarioId = null;
    await act(async () => {
      montar();
    });
    expect(await screen.findByRole("heading", { name: titulo(REUNIAO) })).toBeTruthy();
    expect(servidor.fetchFalso.mock.calls.some((c) => new URL(String(c[0])).pathname === "/tarefas")).toBe(false);
  });
});

describe("Tarefa conversacional, fio da Conversa e Tarefas do Contato por Vínculo (D-18-08)", () => {
  /** Uma Tarefa que a estrutura não tem (Lista não aberta): tem de ser pedida por id antes de aparecer. */
  const TAREFA_FORA = "tsk_cr_saque_set";

  function SondaDoResumo({ pausado = false }: { readonly pausado?: boolean }) {
    useResumoDaTarefa(TAREFA_FORA, { pausado });
    const presente = useData((d) => d.tasks.some((t) => t.id === TAREFA_FORA));
    return <span data-testid="sonda">{presente ? "presente" : "ausente"}</span>;
  }

  it("useResumoDaTarefa garante a Tarefa por id antes de lê-la; pausado não pede nada", async () => {
    render(
      <servidor.Raiz>
        <SondaDoResumo />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(screen.getByTestId("sonda").textContent).toBe("presente"));
    expect(servidor.tarefa).toHaveBeenCalledTimes(1);
    expect(servidor.tarefa).toHaveBeenCalledWith(TAREFA_FORA);
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();

    cleanup();
    const outro = criarServidorDeTarefas();
    render(
      <outro.Raiz>
        <SondaDoResumo pausado />
      </outro.Raiz>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(screen.getByTestId("sonda").textContent).toBe("ausente");
    expect(outro.tarefa).not.toHaveBeenCalled();
    expect(outro.transporte.tarefasPorIds).not.toHaveBeenCalled();
  });

  it("o fio pede, num POST /tarefas/por-ids, só as Tarefas ligadas (Vínculos) aos Negócios do Contato", async () => {
    // `lnk_call` liga `tsk_call_ref` e `tsk_pv_5` liga a si mesma a `deal_sdr_1`; `tsk_seed_1` é do outro Negócio.
    negocio.doContato = ["deal_sdr_1"];
    render(
      <servidor.Raiz>
        <ConversationThread contatoId="cnt_35" />
      </servidor.Raiz>,
    );

    await waitFor(() => expect(servidor.transporte.tarefasPorIds).toHaveBeenCalledTimes(1));
    const [ids] = vi.mocked(servidor.transporte.tarefasPorIds!).mock.calls[0]!;
    expect([...ids].sort()).toEqual(["tsk_call_ref", "tsk_pv_5"]);
    expect(servidor.tarefa).not.toHaveBeenCalled();
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
  });

  it("o fio de um Contato sem Negócio não pede Tarefa nenhuma", async () => {
    render(
      <servidor.Raiz>
        <ConversationThread contatoId="cnt_35" />
      </servidor.Raiz>,
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(servidor.transporte.tarefasPorIds).not.toHaveBeenCalled();
    expect(servidor.tarefa).not.toHaveBeenCalled();
  });

  it("as Tarefas do Contato: os ids dos Vínculos num pedido só, esqueleto até chegar, e só a conversacional é listada", async () => {
    servidor.segurarTarefas();
    render(
      <servidor.Raiz>
        <TarefasDoContato contatoId="cnt_2" />
      </servidor.Raiz>,
    );

    // `lnk_3` liga `tsk_seed_3` (Lista comum) e o Pós-venda liga `tsk_pv_1` (Lista conversacional) ao mesmo Contato
    await waitFor(() => expect(servidor.transporte.tarefasPorIds).toHaveBeenCalledTimes(1));
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByText("Nenhuma Tarefa conversacional com este Contato.")).toBeNull();

    await act(async () => {
      servidor.liberarTarefas();
    });
    expect(await screen.findByText("Enviar cronograma do Elite")).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();

    const [ids] = vi.mocked(servidor.transporte.tarefasPorIds!).mock.calls[0]!;
    expect([...ids].sort()).toEqual(["tsk_pv_1", "tsk_seed_3"]);
    expect(screen.queryByText(titulo("tsk_seed_3"))).toBeNull();
    expect(servidor.tarefa).not.toHaveBeenCalled();
  });

  it("um Contato sem Tarefa mostra o vazio de sempre, sem esqueleto parado e sem pedir nada", async () => {
    render(
      <servidor.Raiz>
        <TarefasDoContato contatoId="cnt_sem_tarefa" />
      </servidor.Raiz>,
    );
    expect(await screen.findByText("Nenhuma Tarefa conversacional com este Contato.")).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(servidor.transporte.tarefasPorIds).not.toHaveBeenCalled();
  });
});
