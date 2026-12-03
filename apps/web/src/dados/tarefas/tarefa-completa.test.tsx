// @vitest-environment jsdom
/**
 * Fase 18 (18-15, D-18-08, D-18-01): a Tarefa por id. A ficha (`TarefaCompleta`), aberta por link ou pelo popup, carrega
 * SÓ a Tarefa por `GET /tarefas/:taskId` — Subtarefas, ancestrais e a Atividade completa —, sem a Lista dela, e a mantém
 * "completa" no store enquanto está aberta. O store é o de verdade, em modo `fatiado` (só a estrutura), e o servidor
 * falso responde pelas mesmas funções do domínio que a api usa (`servidor-de-tarefas-de-teste.tsx`).
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { tarefasDaFicha } from "@/dados/fatias";
import { useAcoesDeFatias, useData, useRehidratar } from "@/dados/store";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";
import { ContaDrawer } from "@/features/estrutura/financeiro/conta-drawer";
import { MoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import { criarServidorDeTarefas } from "./servidor-de-tarefas-de-teste";

const { resumo } = vi.hoisted(() => ({ resumo: { atual: undefined as unknown } }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// A ficha também fala com as tabelas do CRM; nenhuma rede aqui (molde de `tarefa-completa-resumo.test.tsx`).
vi.mock("@/dados/crm/tarefas-conversacionais", () => ({
  useResumoDaTarefa: () => resumo.atual,
  useConversaAbertaDoPar: () => ({ conversa: undefined }),
  trocarCanalDaTarefa: vi.fn(),
  vincularNegocioATarefa: vi.fn(),
  criarNegocioDaTarefa: vi.fn(),
}));
vi.mock("@/dados/crm/contatos", () => ({ useContato: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/canais", () => ({ useCanais: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/negocios", () => ({ useNegocios: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/funis", () => ({ useFunis: () => ({ data: undefined }) }));

/** Uma Conta a receber do seed: tem a Atividade "Tarefa criada" além da "Status alterado" que a fatia da Lista leva. */
const CONTA = "tsk_cr_saque_set";
const LISTA_DA_CONTA = "lst_contas_a_receber";
/** Uma Tarefa do seed com Subtarefas (Ativação). */
const PAI = "tsk_seed_3";
const LISTA_DO_PAI = "lst_ativacao";

interface Sonda {
  acoes: ReturnType<typeof useAcoesDeFatias>;
  rehidratar: () => Promise<void>;
  acoesDeAtividade: () => string[];
  tarefasDoEstado: () => string[];
}

/** Dá ao teste as ações do store e o que ele tem de Atividade, sem montar uma tela. */
function SondaDoStore({ aoMontar, tarefa }: { readonly aoMontar: (sonda: Sonda) => void; readonly tarefa: string }) {
  const acoes = useAcoesDeFatias();
  const rehidratar = useRehidratar();
  const atividade = useData((d) => d.activity);
  const tarefas = useData((d) => d.tasks);
  useEffect(() => {
    aoMontar({
      acoes,
      rehidratar,
      acoesDeAtividade: () => atividade.filter((a) => a.objectType === "task" && a.objectId === tarefa).map((a) => a.action),
      tarefasDoEstado: () => tarefas.map((t) => t.id),
    });
  }, [acoes, rehidratar, atividade, tarefas, tarefa, aoMontar]);
  return null;
}

let servidor: ReturnType<typeof criarServidorDeTarefas>;
let sonda: Sonda;

function montarSonda(tarefa: string = CONTA) {
  return <SondaDoStore tarefa={tarefa} aoMontar={(s) => (sonda = s)} />;
}

const idsPedidos = (prefixo: string): string[] => servidor.eventos.filter((e) => e.startsWith(prefixo));

beforeEach(() => {
  servidor = criarServidorDeTarefas();
  resumo.atual = undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("fetch", servidor.fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a ficha aberta por link carrega só a Tarefa, completa (D-18-08)", () => {
  it("sem nenhuma Lista: pede a Tarefa por id uma vez, nunca a Lista, mostra o esqueleto até chegar e depois a Atividade completa", async () => {
    servidor.segurarTarefas();
    render(
      <servidor.Raiz>
        {montarSonda()}
        <TarefaCompleta taskId={CONTA} modo="pagina" />
      </servidor.Raiz>,
    );

    // enquanto a Tarefa não chega: o esqueleto de registro, nunca "não encontrada"
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByText("Tarefa não encontrada.")).toBeNull();
    expect(idsPedidos("tarefa:")).toEqual([`tarefa:${CONTA}`]);

    await act(async () => {
      servidor.liberarTarefas();
    });
    await waitFor(() => expect(sonda.tarefasDoEstado()).toContain(CONTA));

    expect(document.querySelector('[aria-busy="true"]')).toBeNull();
    expect(screen.queryByText("Tarefa não encontrada.")).toBeNull();
    expect(sonda.acoesDeAtividade()).toEqual(expect.arrayContaining(["Tarefa criada", "Status alterado"]));
    expect(await screen.findAllByText(/Tarefa criada/)).not.toHaveLength(0);
    expect(servidor.tarefa).toHaveBeenCalledTimes(1);
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
    expect(servidor.eventos.filter((e) => e.startsWith("lista:"))).toEqual([]);
  });

  it("traz as Subtarefas da Tarefa na mesma resposta, sem a Lista dela", async () => {
    render(
      <servidor.Raiz>
        {montarSonda(PAI)}
        <TarefaCompleta taskId={PAI} modo="popup" />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(sonda.tarefasDoEstado()).toContain(PAI));

    const filhas = servidor.servidor.tasks.filter((t) => t.parentTaskId === PAI).map((t) => t.id);
    expect(filhas.length).toBeGreaterThan(0);
    expect(sonda.tarefasDoEstado()).toEqual(expect.arrayContaining(filhas));
    expect(servidor.tarefa).toHaveBeenCalledTimes(1);
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
  });

  it("com a Lista dela já carregada (só `Status alterado` no store), a ficha também pede a Tarefa e a linha do tempo ganha as outras ações", async () => {
    render(
      <servidor.Raiz>
        {montarSonda()}
        <div />
      </servidor.Raiz>,
    );
    await act(async () => {
      await sonda.acoes.carregarLista(LISTA_DA_CONTA);
    });
    expect(sonda.tarefasDoEstado()).toContain(CONTA);
    expect(sonda.acoesDeAtividade()).toEqual(["Status alterado"]);
    expect(servidor.tarefa).not.toHaveBeenCalled();

    cleanup();
    // a Lista fica no store; uma ficha nova (outra montagem) é o que pede a Tarefa
    render(
      <servidor.Raiz>
        {montarSonda()}
        <TarefaCompleta taskId={CONTA} modo="popup" />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(servidor.tarefa).toHaveBeenCalledWith(CONTA));
    await waitFor(() => expect(sonda.acoesDeAtividade()).toEqual(expect.arrayContaining(["Tarefa criada", "Status alterado"])));
  });

  it("Tarefa com 404: a MESMA tela de não encontrada, no popup e na página (oculta e inexistente são iguais)", async () => {
    const { unmount } = render(
      <servidor.Raiz>
        <TarefaCompleta taskId="tsk_que_nao_existe" modo="popup" />
      </servidor.Raiz>,
    );
    expect(await screen.findByText("Tarefa não encontrada.")).toBeTruthy();
    // Passada de UI: a frase única do não encontrado da Estrutura (`fraseDeNaoEncontrado`), a mesma no popup e na página.
    expect(screen.getByText(/Ela pode ter sido eliminada de vez, ou você não tem acesso\./)).toBeTruthy();
    unmount();

    render(
      <servidor.Raiz>
        <TarefaCompleta taskId="tsk_que_nao_existe" modo="pagina" />
      </servidor.Raiz>,
    );
    expect(await screen.findByText("Tarefa não encontrada.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Tarefa não encontrada" })).toBeTruthy();
  });
});

describe("a ficha mantém a Tarefa completa enquanto está aberta (18-15)", () => {
  it("`rehidratar()` relê a Lista aberta E a Tarefa por id, e a Atividade completa não some depois da mescla da Lista", async () => {
    render(
      <servidor.Raiz>
        {montarSonda()}
        <TarefaCompleta taskId={CONTA} modo="popup" />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(sonda.acoesDeAtividade()).toContain("Tarefa criada"));
    // a Mary abre a Lista da Tarefa por baixo da ficha
    await act(async () => {
      sonda.acoes.abrirLista(LISTA_DA_CONTA);
      await sonda.acoes.carregarLista(LISTA_DA_CONTA);
    });
    // a mescla da Lista purgaria a Atividade da Tarefa e deixaria só `Status alterado`: a ficha aberta impede
    expect(sonda.acoesDeAtividade()).toEqual(expect.arrayContaining(["Tarefa criada", "Status alterado"]));

    const listas = servidor.fatiaDaLista.mock.calls.length;
    const tarefas = servidor.tarefa.mock.calls.length;
    await act(async () => {
      await sonda.rehidratar();
    });
    expect(servidor.fatiaDaLista.mock.calls.length).toBe(listas + 1);
    expect(servidor.tarefa.mock.calls.length).toBe(tarefas + 1);
    // a Lista foi relida ANTES da Tarefa: a Tarefa por id é a última a falar da Atividade
    const ordem = servidor.eventos.slice(-2);
    expect(ordem).toEqual([`lista:${LISTA_DA_CONTA}`, `tarefa:${CONTA}`]);
    expect(sonda.acoesDeAtividade()).toEqual(expect.arrayContaining(["Tarefa criada", "Status alterado"]));
  });

  it("desmontar a ficha tira a Tarefa de `completas`: com ela aberta a mescla da Lista guarda a Atividade, e sem ela volta a só `Status alterado`", async () => {
    function Painel({ aberta }: { readonly aberta: boolean }) {
      return (
        <servidor.Raiz>
          {montarSonda()}
          {aberta ? <TarefaCompleta taskId={CONTA} modo="popup" /> : null}
        </servidor.Raiz>
      );
    }
    const { rerender } = render(<Painel aberta />);
    await waitFor(() => expect(sonda.acoesDeAtividade()).toContain("Tarefa criada"));
    await act(async () => {
      await sonda.acoes.carregarLista(LISTA_DA_CONTA, { silenciosa: true });
    });
    expect(sonda.acoesDeAtividade()).toContain("Tarefa criada");

    // `Raiz` cria o estado a cada render: fechar a ficha com o MESMO store exige não remontar a raiz
    rerender(<Painel aberta={false} />);
    await act(async () => {
      await sonda.acoes.carregarLista(LISTA_DA_CONTA, { silenciosa: true });
    });
    expect(sonda.acoesDeAtividade()).toEqual(["Status alterado"]);
  });

  it("o teto de memória não tira a Tarefa da ficha aberta, mesmo quando a Lista dela é descartada", async () => {
    render(
      <servidor.Raiz>
        {montarSonda()}
        <TarefaCompleta taskId={CONTA} modo="popup" />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(sonda.acoesDeAtividade()).toContain("Tarefa criada"));
    await act(async () => {
      await sonda.acoes.carregarLista(LISTA_DA_CONTA);
      // a Lista da Tarefa é a mais antiga das guardadas; mais três (a última, aberta) a empurram para fora do teto
      for (const outra of ["lst_ativacao", "lst_propostas", "lst_prospeccao"]) {
        await sonda.acoes.carregarLista(outra);
      }
      sonda.acoes.abrirLista("lst_prospeccao");
    });
    expect(sonda.tarefasDoEstado()).toContain(CONTA);
    expect(sonda.acoesDeAtividade()).toContain("Tarefa criada");
  });
});

describe("tarefasDaFicha: o que o teto não tira (18-15)", () => {
  it("devolve a Tarefa, as descendentes e os ancestrais, e nada para uma ficha que não está no estado", () => {
    const tarefas = servidor.servidor.tasks;
    const filha = tarefas.find((t) => t.parentTaskId === PAI);
    expect(filha).toBeDefined();
    const neta = tarefas.find((t) => t.parentTaskId === filha?.id);

    const doPai = tarefasDaFicha(servidor.servidor, new Set([PAI]));
    expect(doPai.has(PAI)).toBe(true);
    expect(doPai.has(filha!.id)).toBe(true);
    if (neta) expect(doPai.has(neta.id)).toBe(true);

    const daFilha = tarefasDaFicha(servidor.servidor, new Set([filha!.id]));
    expect(daFilha.has(PAI)).toBe(true);
    expect(daFilha.has(filha!.id)).toBe(true);

    expect(tarefasDaFicha(servidor.servidor, new Set()).size).toBe(0);
    expect(tarefasDaFicha(servidor.servidor, new Set(["tsk_que_nao_existe"])).size).toBe(0);
    expect(LISTA_DO_PAI).toBe(tarefas.find((t) => t.id === PAI)?.listId);
  });
});

/** Uma Conta a pagar do seed, de uma Lista que o navegador não abriu. */
const CONTA_A_PAGAR = "tsk_cp_trafego";

describe("a gaveta da Conta e o mover Tarefa garantem a Tarefa antes do gesto (T-18-48)", () => {
  it("ContaDrawer com uma Conta que o navegador não tem: esqueleto, sem recusa falsa e sem o botão de Status; depois a Conta e o botão", async () => {
    servidor.segurarTarefas();
    render(
      <servidor.Raiz>
        <ContaDrawer taskId={CONTA_A_PAGAR} onClose={() => undefined} report={() => undefined} />
      </servidor.Raiz>,
    );

    await waitFor(() => expect(servidor.tarefa).toHaveBeenCalledWith(CONTA_A_PAGAR));
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByText(/Conta não encontrada/)).toBeNull();
    expect(screen.queryByText("Abrir em página cheia")).toBeNull();

    await act(async () => {
      servidor.liberarTarefas();
    });
    expect(await screen.findByText("Abrir em página cheia")).toBeTruthy();
    expect(screen.queryByText(/Conta não encontrada/)).toBeNull();
    const principal = screen.getAllByRole("button").find((b) => /Autorizar pagamento|Marcar como paga/.test(b.textContent ?? ""));
    expect(principal).toBeDefined();
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
  });

  it("ContaDrawer com uma Conta que o servidor não devolve (404): a recusa de sempre, só depois da resposta", async () => {
    render(
      <servidor.Raiz>
        <ContaDrawer taskId="tsk_que_nao_existe" onClose={() => undefined} report={() => undefined} />
      </servidor.Raiz>,
    );
    // Passada de UI: a recusa é a confirmação compacta que só informa (U-019), com a frase do não encontrado da Estrutura.
    expect(await screen.findByText("Conta não encontrada")).toBeTruthy();
    expect(screen.getByText(/Ela pode ter sido eliminada de vez, ou você não tem acesso\./)).toBeTruthy();
    expect(servidor.tarefa).toHaveBeenCalledWith("tsk_que_nao_existe");
  });

  it("MoveTaskDialog: enquanto confere a Tarefa, 'Mover' fica desligado; depois mostra a Tarefa, as Subtarefas e as Listas da estrutura", async () => {
    servidor.segurarTarefas();
    render(
      <servidor.Raiz>
        <MoveTaskDialog taskId={PAI} onClose={() => undefined} onDone={() => undefined} />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(servidor.tarefa).toHaveBeenCalledWith(PAI));
    expect(screen.getAllByText("Conferindo a Tarefa…").length).toBeGreaterThan(0);
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    const mover = screen.getAllByRole("button").find((b) => b.textContent === "Mover");
    expect(mover).toBeDefined();
    expect(mover!.hasAttribute("disabled") || mover!.getAttribute("aria-disabled") === "true").toBe(true);

    await act(async () => {
      servidor.liberarTarefas();
    });
    // a árvore inteira (descendentes em qualquer nível) é o que o diálogo conta
    const arvore = [...tarefasDaFicha(servidor.servidor, new Set([PAI]))].filter((id) => id !== PAI);
    const ancestrais = servidor.servidor.tasks.find((t) => t.id === PAI)?.parentTaskId === undefined ? 0 : 1;
    const filhas = arvore.length - ancestrais;
    expect(filhas).toBeGreaterThan(0);
    // Passada de UI: "As 3 Subtarefas dela mudam de Lista juntas." (o plural vem da casca, sem "(s)").
    expect(await screen.findByText(filhas === 1 ? /a Subtarefa dela mudam de Lista juntas/ : new RegExp(`as ${filhas} Subtarefas dela mudam de Lista juntas`))).toBeTruthy();
    expect(screen.queryAllByText("Conferindo a Tarefa…")).toHaveLength(0);
    // as Listas de destino vêm da estrutura: nada de Lista carregada para escolher o destino
    expect(servidor.fatiaDaLista).not.toHaveBeenCalled();
  });

  it("MoveTaskDialog com uma Tarefa que o servidor não devolve: nada aparece", async () => {
    const { container } = render(
      <servidor.Raiz>
        <MoveTaskDialog taskId="tsk_que_nao_existe" onClose={() => undefined} onDone={() => undefined} />
      </servidor.Raiz>,
    );
    await waitFor(() => expect(servidor.tarefa).toHaveBeenCalledWith("tsk_que_nao_existe"));
    await waitFor(() => expect(screen.queryAllByText("Conferindo a Tarefa…")).toHaveLength(0));
    expect(container.textContent).toBe("");
  });
});
