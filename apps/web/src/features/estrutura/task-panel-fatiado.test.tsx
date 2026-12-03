// @vitest-environment jsdom
/**
 * Fase 18 × passada de UI do colaborador: o popup da Tarefa (`TaskPanel`) no estado FATIADO.
 *
 * O popup diz "Tarefa não encontrada" quando a Tarefa não está no estado. No modo inteiro isso é verdade na hora; no
 * fatiado a Tarefa pode só não ter chegado ainda (link, Busca, Notificação), e o popup não pode acusar a falta antes de o
 * servidor responder (`GET /tarefas/:taskId`, D-18-08). O store é o de verdade, em modo `fatiado`, com o servidor falso
 * de `dados/tarefas/servidor-de-tarefas-de-teste.tsx`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { criarServidorDeTarefas } from "@/dados/tarefas/servidor-de-tarefas-de-teste";
import { TaskPanel } from "@/features/estrutura/task-panel";

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/listas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

// A ficha também fala com as tabelas do CRM; nenhuma rede aqui (molde de `dados/tarefas/tarefa-completa.test.tsx`).
vi.mock("@/dados/crm/tarefas-conversacionais", () => ({
  useResumoDaTarefa: () => undefined,
  useConversaAbertaDoPar: () => ({ conversa: undefined }),
  trocarCanalDaTarefa: vi.fn(),
  vincularNegocioATarefa: vi.fn(),
  criarNegocioDaTarefa: vi.fn(),
}));
vi.mock("@/dados/crm/contatos", () => ({ useContato: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/canais", () => ({ useCanais: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/negocios", () => ({ useNegocios: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/funis", () => ({ useFunis: () => ({ data: undefined }) }));

/** Uma Conta a receber do seed, de uma Lista que o Membro do teste alcança. */
const CONTA = "tsk_cr_saque_set";

let servidor: ReturnType<typeof criarServidorDeTarefas>;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  servidor = criarServidorDeTarefas();
  vi.stubGlobal("fetch", servidor.fetchFalso);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("TaskPanel com o estado fatiado", () => {
  it("a Tarefa que ainda não está na memória é pedida por id e abre o popup, sem o aviso de não encontrada", async () => {
    servidor.segurarTarefas();
    const { Raiz } = servidor;
    render(
      <Raiz>
        <TaskPanel taskId={CONTA} onClose={() => undefined} />
      </Raiz>,
    );

    // Antes de o servidor responder: nada de "não encontrada".
    await waitFor(() => expect(servidor.tarefa).toHaveBeenCalledWith(CONTA));
    expect(screen.queryByText("Tarefa não encontrada")).toBeNull();

    servidor.liberarTarefas();
    const titulo = servidor.servidor.tasks.find((t) => t.id === CONTA)!.title;
    await waitFor(() => expect(screen.getAllByText(titulo).length).toBeGreaterThan(0));
    expect(screen.queryByText("Tarefa não encontrada")).toBeNull();
  });

  it("uma Tarefa que o servidor não devolve (inexistente ou fora do alcance) mostra a confirmação de não encontrada", async () => {
    const { Raiz } = servidor;
    render(
      <Raiz>
        <TaskPanel taskId="tsk_que_nao_existe" onClose={() => undefined} />
      </Raiz>,
    );
    expect(await screen.findByText("Tarefa não encontrada")).toBeTruthy();
    expect(servidor.tarefa).toHaveBeenCalledWith("tsk_que_nao_existe");
  });
});
