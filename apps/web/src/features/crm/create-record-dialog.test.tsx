// @vitest-environment jsdom
/**
 * N-crm-01 (segunda passada): o `?criar=` do Novo Contato e da Nova Empresa vai para o caminho de AGORA, lido na
 * hora do gesto. Logo depois de uma navegação suave a página rende antes de o App Router gravar o endereço novo; um
 * caminho lido no render ficava o da página anterior e, sem outro render, o botão mandava para a lista errada.
 *
 * Revisão da segunda passada: os três ganchos irmãos (Mover Conversa, Remover Etapa e Migrar Negócios) liam o caminho
 * no render do mesmo jeito. O "Mover…" de uma Conversa aberta pela lista abria o diálogo sobre a Conversa ANTERIOR, e o
 * "Remover" e o "Migrar Negócios" da ficha do Funil levavam à lista dos Funis, sem diálogo. Cada um tem o teste do
 * mesmo desenho: o render com o endereço de antes, o clique depois do `replaceState`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useCreateRecordDialog } from "./create-record-dialog";
import { useMigrateFunnelDialog } from "./migrate-funnel-dialog";
import { useMoveConversationDialog } from "./move-conversation-dialog";
import { useRemoveStageDialog } from "./remove-stage-dialog";

const { navegacao } = vi.hoisted(() => ({ navegacao: { busca: "", replace: vi.fn() } }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: vi.fn() } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navegacao.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(navegacao.busca),
  usePathname: () => "/",
}));

function Botoes() {
  const { creating, openCreate, closeCreate } = useCreateRecordDialog("contato");
  return (
    <>
      <span data-testid="criando">{creating ? "sim" : "não"}</span>
      <button type="button" onClick={openCreate}>
        Novo Contato
      </button>
      <button type="button" onClick={closeCreate}>
        Fechar
      </button>
    </>
  );
}

/** Os três ganchos irmãos, cada um com o abrir e o fechar. */
function BotoesDosIrmaos() {
  const mover = useMoveConversationDialog();
  const remover = useRemoveStageDialog();
  const migrar = useMigrateFunnelDialog();
  return (
    <>
      <button type="button" onClick={mover.openMoveConversation}>
        Mover
      </button>
      <button type="button" onClick={mover.closeMoveConversation}>
        Fechar o Mover
      </button>
      <button type="button" onClick={() => remover.openRemoveStage("etp_1")}>
        Remover
      </button>
      <button type="button" onClick={remover.closeRemoveStage}>
        Fechar o Remover
      </button>
      <button type="button" onClick={migrar.openMigrate}>
        Migrar
      </button>
      <button type="button" onClick={migrar.closeMigrate}>
        Fechar o Migrar
      </button>
    </>
  );
}

beforeEach(() => {
  navegacao.busca = "";
  navegacao.replace.mockReset();
  window.history.replaceState(null, "", "/crm/empresas");
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe("useCreateRecordDialog: o caminho do gesto (N-crm-01)", () => {
  it("o desenho foi com o endereço da página anterior; o clique, depois que o endereço mudou, vai ao caminho de agora", () => {
    // A página rende enquanto o navegador ainda diz /crm/empresas (a navegação suave não gravou o endereço).
    render(<Botoes />);
    // O App Router grava o endereço novo DEPOIS do desenho; nada rende de novo.
    window.history.replaceState(null, "", "/crm/contatos");
    fireEvent.click(screen.getByRole("button", { name: "Novo Contato" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/contatos?criar=contato", { scroll: false });
  });

  it("fechar tira só o ?criar= e preserva os outros parâmetros, no caminho de agora", () => {
    navegacao.busca = "estado=arquivado&criar=contato";
    render(<Botoes />);
    expect(screen.getByTestId("criando").textContent).toBe("sim");
    window.history.replaceState(null, "", "/crm/contatos");
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/contatos?estado=arquivado", { scroll: false });

    navegacao.busca = "criar=contato";
    cleanup();
    render(<Botoes />);
    fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/contatos", { scroll: false });
  });
});

describe("os ganchos irmãos também leem o caminho na hora do gesto (revisão da segunda passada)", () => {
  it("Mover Conversa: o desenho foi na Conversa anterior; abrir e fechar vão à Conversa de agora", () => {
    window.history.replaceState(null, "", "/crm/caixa-de-entrada/cnv_anterior");
    render(<BotoesDosIrmaos />);
    window.history.replaceState(null, "", "/crm/caixa-de-entrada/cnv_atual");
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/caixa-de-entrada/cnv_atual?mover-conversa=", { scroll: false });

    navegacao.busca = "aba=todos&mover-conversa=";
    cleanup();
    window.history.replaceState(null, "", "/crm/caixa-de-entrada/cnv_anterior");
    render(<BotoesDosIrmaos />);
    window.history.replaceState(null, "", "/crm/caixa-de-entrada/cnv_atual");
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Mover" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/caixa-de-entrada/cnv_atual?aba=todos", { scroll: false });
  });

  it("Remover Etapa: o desenho foi na lista dos Funis; abrir e fechar vão à ficha do Funil de agora", () => {
    window.history.replaceState(null, "", "/crm/funis");
    render(<BotoesDosIrmaos />);
    window.history.replaceState(null, "", "/crm/funis/fun_1");
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/funis/fun_1?remapear-etapa=etp_1", { scroll: false });

    navegacao.busca = "remapear-etapa=etp_1";
    cleanup();
    window.history.replaceState(null, "", "/crm/funis");
    render(<BotoesDosIrmaos />);
    window.history.replaceState(null, "", "/crm/funis/fun_1");
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Remover" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/funis/fun_1", { scroll: false });
  });

  it("Migrar Negócios: o desenho foi na lista dos Funis; abrir e fechar vão à ficha do Funil de agora", () => {
    window.history.replaceState(null, "", "/crm/funis");
    render(<BotoesDosIrmaos />);
    window.history.replaceState(null, "", "/crm/funis/fun_1");
    fireEvent.click(screen.getByRole("button", { name: "Migrar" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/funis/fun_1?migrar-negocios=", { scroll: false });

    navegacao.busca = "estado=ativo&migrar-negocios=";
    cleanup();
    window.history.replaceState(null, "", "/crm/funis");
    render(<BotoesDosIrmaos />);
    window.history.replaceState(null, "", "/crm/funis/fun_1");
    fireEvent.click(screen.getByRole("button", { name: "Fechar o Migrar" }));
    expect(navegacao.replace).toHaveBeenLastCalledWith("/crm/funis/fun_1?estado=ativo", { scroll: false });
  });
});
