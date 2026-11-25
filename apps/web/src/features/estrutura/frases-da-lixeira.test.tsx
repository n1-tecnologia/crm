// @vitest-environment jsdom
/**
 * Fechamento · Frente B: as frases da Estrutura dizem o que a lixeira faz de fato.
 *
 * O domínio só elimina Tarefas (`purgeExpiredTasks`, pelo prazo da Política de lixeira, e o "Eliminar agora"): Espaço,
 * Pasta e Lista ficam na lixeira até alguém restaurar. As Tarefas que vão junto com o contêiner entram na lixeira com
 * ele e, essas sim, saem de vez no prazo. A confirmação de "Enviar à lixeira", o painel "Ciclo de vida" das
 * Configurações e o "não encontrado" prometiam eliminar o contêiner.
 *
 * Revisão: a confirmação dizia também "Tudo volta junto ao restaurar". Com o contêiner sem prazo, restaurar depois de
 * as Tarefas saírem de vez é um caso real, e `restoreContainer` só traz o que ainda tem a marca do envio: a frase diz
 * "O que ainda estiver na lixeira volta junto", como o painel ("Restaurar devolve o que ainda estiver lá").
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useData } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { fraseDaLixeiraDoConteiner, fraseDoPrazoDoConteiner, useCicloDeVidaDoConteiner } from "./ciclo-de-vida-do-conteiner";
import { CicloDeVidaDoConteiner } from "./identidade-e-ciclo-de-vida";
import { fraseDeNaoEncontrado, NaoEncontrado, type OQueFaltou } from "./nao-encontrado";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/estrutura",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => cleanup());

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

/** Uma Lista do seed com Tarefas ativas: o que vai junto para a lixeira. */
function listaComTarefas(estado: DataState) {
  const lista = estado.lists.find((l) => l.lifecycle === "ativo" && estado.tasks.filter((t) => t.listId === l.id && t.lifecycle === "ativo").length > 1);
  if (!lista) throw new Error("o seed não tem Lista com Tarefas");
  return lista;
}

function ConfirmacaoDaLista({ id }: { readonly id: string }) {
  const lista = useData((data) => data.lists.find((l) => l.id === id));
  const ciclo = useCicloDeVidaDoConteiner({ kind: "list", container: lista, report: () => {} });
  return (
    <>
      <button type="button" onClick={ciclo.pedirLixeira}>
        Pedir a lixeira
      </button>
      {ciclo.dialogos}
    </>
  );
}

function PainelDaLista({ id }: { readonly id: string }) {
  const lista = useData((data) => data.lists.find((l) => l.id === id));
  return lista ? <CicloDeVidaDoConteiner kind="list" container={lista} report={() => {}} /> : null;
}

function montar(estado: DataState, filho: React.ReactNode) {
  render(
    <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
      {filho}
    </StoreProvider>,
  );
}

describe("a confirmação de Enviar à lixeira de um contêiner", () => {
  it("FL1. a frase do prazo: o contêiner fica até alguém restaurar, e só as Tarefas que vão junto têm prazo", () => {
    expect(fraseDoPrazoDoConteiner(0, 30)).toBe("Fica na lixeira até alguém restaurar.");
    expect(fraseDoPrazoDoConteiner(1, 30)).toBe("Fica na lixeira até alguém restaurar; a Tarefa que vai junto é eliminada depois de 30 dias.");
    expect(fraseDoPrazoDoConteiner(47, 30)).toBe("Fica na lixeira até alguém restaurar; as Tarefas que vão junto são eliminadas depois de 30 dias.");
    expect(fraseDoPrazoDoConteiner(3, 1)).toBe("Fica na lixeira até alguém restaurar; as Tarefas que vão junto são eliminadas depois de 1 dia.");
  });

  it("FL1b. a volta não promete tudo: só o que ainda estiver na lixeira volta junto (as Tarefas podem ter saído de vez)", () => {
    const dentro = (pastas: number, listas: number, tarefas: number) => ({ pastas, subpastas: 0, listas, tarefas });
    expect(fraseDaLixeiraDoConteiner(dentro(0, 3, 47), 30)).toBe(
      "Vai junto: 3 Listas e 47 Tarefas. Fica na lixeira até alguém restaurar; as Tarefas que vão junto são eliminadas depois de 30 dias. O que ainda estiver na lixeira volta junto ao restaurar.",
    );
    expect(fraseDaLixeiraDoConteiner(dentro(1, 2, 0), 30)).toBe(
      "Vai junto: 1 Pasta e 2 Listas. Fica na lixeira até alguém restaurar. O que ainda estiver na lixeira volta junto ao restaurar.",
    );
    // Vazio, não há o que volte junto: só o prazo.
    expect(fraseDaLixeiraDoConteiner(dentro(0, 0, 0), 30)).toBe("Fica na lixeira até alguém restaurar.");
    for (const frase of [fraseDaLixeiraDoConteiner(dentro(0, 3, 47), 30), fraseDaLixeiraDoConteiner(dentro(1, 2, 0), 30)]) {
      expect(frase).not.toContain("Tudo volta junto");
    }
  });

  it("FL2. na tela, a Lista com Tarefas não promete ser eliminada: o prazo é o das Tarefas, o da Política do Espaço", () => {
    const estado = buildSeed();
    const lista = listaComTarefas(estado);
    montar(estado, <ConfirmacaoDaLista id={lista.id} />);
    fireEvent.click(screen.getByRole("button", { name: "Pedir a lixeira" }));
    const confirmacao = screen.getByRole("alertdialog", { name: `Enviar a Lista “${lista.name}” à lixeira?` });
    const retencao = estado.workspace.trashPolicy.retentionDays;
    expect(confirmacao.textContent).toContain(`Fica na lixeira até alguém restaurar; as Tarefas que vão junto são eliminadas depois de ${retencao} dias.`);
    expect(confirmacao.textContent).not.toMatch(/antes de ser eliminad|eliminada de vez/);
    // Revisão: com o contêiner sem prazo, restaurar depois de as Tarefas saírem de vez é real, e elas não voltam
    // (`restoreContainer` só traz o que ainda tem a marca do envio). A frase segue o painel "Ciclo de vida".
    expect(confirmacao.textContent).not.toContain("Tudo volta junto");
    expect(confirmacao.textContent).toContain(
      `eliminadas depois de ${retencao} dias. O que ainda estiver na lixeira volta junto ao restaurar.`,
    );
  });
});

describe("o painel Ciclo de vida das Configurações", () => {
  it("FL3. diz que a lixeira guarda até alguém restaurar e que o prazo é só das Tarefas (era «guarda por N dias»)", () => {
    const estado = buildSeed();
    const lista = listaComTarefas(estado);
    montar(estado, <PainelDaLista id={lista.id} />);
    const retencao = estado.workspace.trashPolicy.retentionDays;
    const texto = document.body.textContent ?? "";
    expect(texto).toContain("A lixeira leva junto o que está dentro e guarda até alguém restaurar");
    expect(texto).toContain(`só as Tarefas têm prazo: são eliminadas depois de ${retencao} dias na lixeira.`);
    expect(texto).not.toContain("guarda por");
  });
});

describe("o não encontrado da Estrutura", () => {
  it("FL4. só a Tarefa fala em eliminação; Espaço, Pasta, Subpasta e Lista falam do endereço ou do acesso", () => {
    expect(fraseDeNaoEncontrado("Tarefa")).toBe("Ela pode ter sido eliminada de vez, ou você não tem acesso.");
    for (const oQue of ["Espaço", "Pasta", "Subpasta", "Lista"] as const satisfies readonly OQueFaltou[]) {
      expect(fraseDeNaoEncontrado(oQue)).toBe("O endereço pode estar errado, ou você não tem acesso.");
    }
  });

  it("FL5. o popup da Tarefa que não se acha mostra a frase da Tarefa, sem o prazo da lixeira", () => {
    render(<NaoEncontrado oQue="Tarefa" popup />);
    expect(screen.getByText("Tarefa não encontrada.")).toBeTruthy();
    const frase = screen.getByText("Ela pode ter sido eliminada de vez, ou você não tem acesso.");
    expect(within(frase.parentElement as HTMLElement).queryByText(/prazo da lixeira/)).toBeNull();
  });
});
