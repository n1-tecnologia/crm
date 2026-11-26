// @vitest-environment jsdom
/**
 * Terceira passada · P3-6 (r2-fin-1-02): os três diálogos das Configurações abertos por parâmetro de URL (Excluir Papel,
 * Transferir propriedade e o Ato de governança) vão ao caminho de AGORA, lido na hora do gesto, no molde do N-crm-01
 * (`features/crm/create-record-dialog.test.tsx`). Logo depois de uma navegação suave a página rende antes de o App Router
 * gravar o endereço novo; Papéis, Membros e a Auditoria não rendem de novo, e o caminho lido no render ficava o da tela
 * anterior: o "Excluir…" de um Papel aberto vindo de Tags levava a `/configuracoes/tags?excluir-papel=…`, sem diálogo.
 *
 * Cada caso tem o mesmo desenho: o render com o endereço de antes, o clique depois do `replaceState`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useDeleteRoleDialog } from "./delete-role-dialog";
import { useGovernanceAccessDialog } from "./governance-access-dialog";
import { useTransferOwnershipDialog } from "./transfer-ownership-dialog";

const { navegacao } = vi.hoisted(() => ({ navegacao: { busca: "", replace: vi.fn() } }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navegacao.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navegacao.busca),
  usePathname: () => "/",
}));

/** Os três ganchos, cada um com o abrir e o fechar. */
function Botoes() {
  const papel = useDeleteRoleDialog();
  const propriedade = useTransferOwnershipDialog();
  const governanca = useGovernanceAccessDialog();
  return (
    <>
      <button type="button" onClick={() => papel.openDeleteRole("rol_x")}>
        Excluir Papel
      </button>
      <button type="button" onClick={papel.closeDeleteRole}>
        Fechar o Excluir
      </button>
      <button type="button" onClick={propriedade.openTransfer}>
        Transferir
      </button>
      <button type="button" onClick={propriedade.closeTransfer}>
        Fechar o Transferir
      </button>
      <button type="button" onClick={() => governanca.openGovernance("spc_x")}>
        Ato de governança
      </button>
      <button type="button" onClick={governanca.closeGovernance}>
        Fechar o Ato
      </button>
    </>
  );
}

beforeEach(() => {
  navegacao.busca = "";
  navegacao.replace.mockReset();
  // O endereço da tela de antes: a navegação suave ainda não gravou o novo quando a tela rende.
  window.history.replaceState(null, "", "/configuracoes/tags");
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("Excluir Papel: o caminho do gesto (r2-fin-1-02)", () => {
  it("o desenho foi com o endereço de Tags; o Excluir…, depois que o endereço mudou, vai a Papéis", () => {
    render(<Botoes />);
    window.history.replaceState(null, "", "/configuracoes/papeis");
    fireEvent.click(screen.getByRole("button", { name: "Excluir Papel" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/papeis?excluir-papel=rol_x", { scroll: false });
  });

  it("fechar tira só o ?excluir-papel= e preserva os outros parâmetros, no caminho de agora", () => {
    navegacao.busca = "aba=x&excluir-papel=rol_x";
    render(<Botoes />);
    window.history.replaceState(null, "", "/configuracoes/papeis");
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Excluir" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/papeis?aba=x", { scroll: false });

    navegacao.busca = "excluir-papel=rol_x";
    cleanup();
    render(<Botoes />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Excluir" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/papeis", { scroll: false });
  });
});

describe("os ganchos irmãos também leem o caminho na hora do gesto (r2-fin-1-02)", () => {
  it("Transferir propriedade: o desenho foi na tela anterior; abrir e fechar vão a Membros", () => {
    render(<Botoes />);
    window.history.replaceState(null, "", "/configuracoes/membros");
    fireEvent.click(screen.getByRole("button", { name: "Transferir" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/membros?transferir-propriedade=", { scroll: false });

    navegacao.busca = "estado=ativo&transferir-propriedade=";
    cleanup();
    window.history.replaceState(null, "", "/configuracoes/tags");
    render(<Botoes />);
    window.history.replaceState(null, "", "/configuracoes/membros");
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Transferir" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/membros?estado=ativo", { scroll: false });
  });

  it("Ato de governança: o desenho foi na tela anterior; abrir e fechar vão à Auditoria", () => {
    render(<Botoes />);
    window.history.replaceState(null, "", "/configuracoes/auditoria");
    fireEvent.click(screen.getByRole("button", { name: "Ato de governança" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/auditoria?acesso-governanca=spc_x", { scroll: false });

    navegacao.busca = "acesso-governanca=spc_x";
    cleanup();
    window.history.replaceState(null, "", "/configuracoes/tags");
    render(<Botoes />);
    window.history.replaceState(null, "", "/configuracoes/auditoria");
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Ato" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/configuracoes/auditoria", { scroll: false });
  });
});
