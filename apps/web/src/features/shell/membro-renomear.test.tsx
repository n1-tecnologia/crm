// @vitest-environment jsdom
/**
 * A ficha do Membro (`/configuracoes/membros/[membro]`) ganha o painel Nome: quem governa Membros troca o `displayName`
 * de um Membro que já existe e grava por `POST /operacoes/renomearMembro` (a operação do domínio, a mesma no navegador
 * e no servidor). Quem não governa vê o campo e o Salvar desligados, com o motivo.
 * Molde de `membro-sucessao-no-crm.test.tsx`: `buildSeed()`, `StoreProvider` de verdade, transporte falso.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import MembroPage from "@/app/(shell)/configuracoes/membros/[membro]/page";

vi.mock("@/dados/crm/sucessao", () => ({
  useSucessaoNoCrm: () => ({ data: undefined, error: undefined }),
  invalidarCrmDaSucessao: vi.fn(async () => undefined),
}));

// `AcessoDoMembro` importa a Server Action de reenviar o convite (`server-only`): este teste não a exercita.
vi.mock("@/features/convite/acoes", () => ({
  aceitarOConvite: vi.fn(),
  reenviarOConvite: vi.fn(async () => ({ ok: true as const })),
}));

const ROTULO_DO_CAMPO = "Nome neste Espaço de Trabalho";
const SO_QUEM_GOVERNA = "Só um Administrador ou o Proprietário ativo muda o nome de um Membro.";

let state: DataState;
let alvoId: string;
let gravar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  state = buildSeed();
  const alvo = state.members.find((m) => m.state === "ativo" && m.id !== state.workspace.ownerMemberId && m.id !== "mem_julia");
  if (!alvo) throw new Error("o seed precisa de um Membro ativo que não seja o Proprietário");
  alvoId = alvo.id;
});

afterEach(() => {
  cleanup();
});

/** `use(params)` devolve na hora uma Promise marcada como cumprida, sem Suspense. */
function paramsDe(membro: string): Promise<{ membro: string }> {
  const valor = { membro };
  return Object.assign(Promise.resolve(valor), { status: "fulfilled" as const, value: valor });
}

function montar(quem: string = state.workspace.ownerMemberId, membro: string = alvoId) {
  // A gravação nunca responde: o otimista fica na tela sem resposta do servidor.
  gravar = vi.fn(() => new Promise<never>(() => undefined));
  const transporte: Transporte = {
    gravar: gravar as unknown as Transporte["gravar"],
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  render(
    <StoreProvider sessao={{ memberId: quem }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      <MembroPage params={paramsDe(membro)} />
    </StoreProvider>,
  );
}

const campo = () => screen.getByLabelText(ROTULO_DO_CAMPO) as HTMLInputElement;
const salvar = () => screen.getByRole("button", { name: "Salvar nome" });

describe("a ficha do Membro renomeia o Membro", () => {
  it("(a) quem governa troca o nome: grava renomearMembro, o título e o aviso mostram o nome novo", async () => {
    const nomeDeAgora = state.members.find((m) => m.id === alvoId)!.displayName;
    montar();
    expect(campo().value).toBe(nomeDeAgora);
    fireEvent.change(campo(), { target: { value: "  Ana Ferramentas  " } });
    fireEvent.click(salvar());

    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    const pedido = gravar.mock.calls[0]![0] as { chamadas: ReadonlyArray<{ nome: string; args: readonly unknown[] }> };
    expect(pedido.chamadas).toHaveLength(1);
    expect(pedido.chamadas[0]!.nome).toBe("renomearMembro");
    expect((pedido.chamadas[0]!.args[0] as { memberId: string }).memberId).toBe(alvoId);
    expect((pedido.chamadas[0]!.args[0] as { nome: string }).nome).toBe("  Ana Ferramentas  ");

    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Ana Ferramentas");
    expect(screen.getByText("Nome alterado para Ana Ferramentas.")).toBeTruthy();
  });

  it("(b) quem não governa vê o campo e o Salvar desligados, com o motivo, e não grava", () => {
    montar("mem_julia");
    expect(campo().getAttribute("aria-disabled")).toBe("true");
    expect(salvar().getAttribute("aria-disabled")).toBe("true");
    expect(screen.getAllByText(SO_QUEM_GOVERNA).length).toBeGreaterThan(0);
    fireEvent.click(salvar());
    expect(gravar).not.toHaveBeenCalled();
  });

  it("(c) só espaços, o mesmo nome ou mais de 80 caracteres: o Salvar fica desligado e não grava", () => {
    const nomeDeAgora = state.members.find((m) => m.id === alvoId)!.displayName;
    montar();

    fireEvent.change(campo(), { target: { value: "     " } });
    expect(salvar().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(salvar());

    fireEvent.change(campo(), { target: { value: nomeDeAgora } });
    expect(salvar().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(salvar());

    fireEvent.change(campo(), { target: { value: "a".repeat(81) } });
    expect(campo().getAttribute("aria-invalid")).toBe("true");
    expect(salvar().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(salvar());

    expect(gravar).not.toHaveBeenCalled();
  });
});
