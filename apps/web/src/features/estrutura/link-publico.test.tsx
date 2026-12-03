// @vitest-environment jsdom
/**
 * Fase 9, 1.1.3 / Pattern 2 — quem não administra a Lista recebe `secret: ""`
 * (a chave fica, o valor some). A tela não monta `/p/` nem `/f/` sem segredo:
 * mostra "Só quem administra a Lista vê o link.". `StoreProvider` de verdade
 * sobre um `Transporte` falso, como em `forms-editor.test.tsx`.
 */

import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { buildSeed } from "@n1/dominio/seed";
import { revokePublicShare } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useData, useRun } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { linkVisivel, SEM_LINK_PARA_QUEM_NAO_ADMINISTRA } from "./link-publico";
import { ShareTaskDialog } from "./share-task-dialog";

const transporte: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "fim do teste" }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor" }),
};

function tarefaCompartilhada(estado: DataState, secret: string): Task {
  const base = estado.tasks.find((t) => t.publicShare !== undefined) ?? estado.tasks[0]!;
  const publicShare = { ...(base.publicShare ?? { createdBy: estado.workspace.ownerMemberId, createdAt: base.createdAt, showsComments: false, showsAttachments: true }), secret, active: true };
  return { ...base, publicShare };
}

function montar(secret: string) {
  const estado = buildSeed();
  const task = tarefaCompartilhada(estado, secret);
  render(
    <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
      <ShareTaskDialog task={task} open onClose={() => {}} report={() => {}} permitido={undefined} revogarRecusado={undefined} />
    </StoreProvider>,
  );
}

afterEach(() => cleanup());

describe("linkVisivel", () => {
  it("é verdadeiro para um segredo de verdade", () => {
    expect(linkVisivel("abc")).toBe(true);
  });
  it("é falso para o segredo vazio que o servidor manda a quem não administra a Lista", () => {
    expect(linkVisivel("")).toBe(false);
  });
  it("é falso quando não há segredo", () => {
    expect(linkVisivel(undefined)).toBe(false);
  });
});

describe("ShareTaskDialog — o link da Tarefa", () => {
  it("segredo vazio: a frase no lugar do link, sem '/p/' no DOM e sem copiar nem abrir", () => {
    montar("");
    expect(screen.getByText(SEM_LINK_PARA_QUEM_NAO_ADMINISTRA)).toBeTruthy();
    expect(document.body.textContent ?? "").not.toContain("/p/");
    expect(document.querySelector('a[href*="/p/"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Copiar link" })).toBeNull();
  });

  it("segredo vazio: o rodapé tem um botão só para sair, «Fechar», e não um «Fechar» e um «Cancelar» (WP4, escritor-B-07)", () => {
    montar("");
    const dialogo = screen.getByRole("dialog", { name: "Link público" });
    // O "Fechar" do canto (aria-label) e o do rodapé (texto): nenhum "Cancelar" ao lado.
    expect(within(dialogo).queryByRole("button", { name: "Cancelar" })).toBeNull();
    const doRodape = within(dialogo)
      .getAllByRole("button", { name: "Fechar" })
      .filter((b) => b.getAttribute("aria-label") === null);
    expect(doRodape).toHaveLength(1);
  });

  it("com segredo: o link /p/<segredo> aparece como hoje", () => {
    montar("abc");
    expect(document.body.textContent ?? "").toContain("/p/abc");
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeTruthy();
    expect(screen.queryByText(SEM_LINK_PARA_QUEM_NAO_ADMINISTRA)).toBeNull();
  });
});

describe("ShareTaskDialog — um nome só e o link revogado à vista (terceira passada · P3-7, U-274)", () => {
  /** O servidor aceita: gerar e revogar ficam no estado, e o diálogo lê a Tarefa do store, como na ficha. */
  const aceita: Transporte = {
    gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
    hidratar: async () => ({ tipo: "falha", erro: "sem servidor" }),
  };

  async function montarDoStore(ativo: boolean) {
    const estado = buildSeed();
    const base = estado.tasks.find((t) => t.listId === "lst_prospeccao" && t.parentTaskId === undefined && t.lifecycle === "ativo")!;
    if (ativo) {
      base.publicShare = { secret: "abc", active: true, createdBy: estado.workspace.ownerMemberId, createdAt: base.createdAt, showsComments: false, showsAttachments: true };
    } else {
      delete (base as { publicShare?: Task["publicShare"] }).publicShare;
    }
    function Dialogo() {
      const task = useData((dados) => dados.tasks.find((t) => t.id === base.id))!;
      const run = useRun();
      const [aberto, setAberto] = useState(true);
      return (
        <>
          {/* Fora do diálogo: reabrir, e a revogação feita por outro caminho (outra aba, outro Membro). */}
          <button type="button" onClick={() => setAberto(true)}>
            Reabrir
          </button>
          <button type="button" onClick={() => run((dados, eu) => revokePublicShare(dados, eu, base.id))}>
            Revogar por fora
          </button>
          <ShareTaskDialog task={task} open={aberto} onClose={() => setAberto(false)} report={() => {}} permitido={undefined} revogarRecusado={undefined} />
        </>
      );
    }
    await act(async () => {
      render(
        <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={aceita}>
          <Dialogo />
        </StoreProvider>,
      );
    });
  }

  it("sem link ativo, o diálogo também se chama «Link público»", async () => {
    await montarDoStore(false);
    expect(screen.getByRole("dialog", { name: "Link público" })).toBeTruthy();
    expect(screen.queryByText("Compartilhar por link")).toBeNull();
    expect(screen.getByRole("button", { name: "Gerar link" })).toBeTruthy();
  });

  it("revogar (confirmando) volta ao estado de gerar com «Link revogado: …», que some ao gerar outro", async () => {
    await montarDoStore(true);
    fireEvent.click(screen.getByRole("button", { name: "Revogar link" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog", { name: "Revogar o link público?" })).getByRole("button", { name: "Revogar" }));
    });
    const dialogo = screen.getByRole("dialog", { name: "Link público" });
    const status = within(dialogo).getByRole("status");
    expect(status.textContent).toBe("Link revogado: quem tiver o link antigo não abre mais a Tarefa.");
    // O status mora no topo do corpo, antes das escolhas do link novo.
    expect(status.compareDocumentPosition(within(dialogo).getByText("Mostrar comentários")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Gerar link" }));
    });
    expect(screen.queryByText(/^Link revogado:/)).toBeNull();
    expect(screen.getByRole("button", { name: "Copiar link" })).toBeTruthy();

    // O link novo revogado por outro caminho volta ao estado de gerar SEM a frase: ela é só do gesto deste diálogo.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Revogar por fora" }));
    });
    expect(screen.getByRole("button", { name: "Gerar link" })).toBeTruthy();
    expect(screen.queryByText(/^Link revogado:/)).toBeNull();
  });

  it("fechar o diálogo leva a frase junto: reaberto, ele não diz que acabou de revogar", async () => {
    await montarDoStore(true);
    fireEvent.click(screen.getByRole("button", { name: "Revogar link" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog", { name: "Revogar o link público?" })).getByRole("button", { name: "Revogar" }));
    });
    expect(screen.getByText(/^Link revogado:/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Link público" })).getByRole("button", { name: "Cancelar" }));
    });
    expect(screen.queryByRole("dialog", { name: "Link público" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reabrir" }));
    });
    expect(screen.getByRole("dialog", { name: "Link público" })).toBeTruthy();
    expect(screen.queryByText(/^Link revogado:/)).toBeNull();
  });
});
