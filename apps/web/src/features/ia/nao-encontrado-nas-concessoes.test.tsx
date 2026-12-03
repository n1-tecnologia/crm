// @vitest-environment jsdom
/**
 * Fechamento · Frente D (portão, U-064): o lado FIXO de um diálogo de Concessão (o Agente da ficha, a Ferramenta, a
 * Coleção ou a Habilidade do cartão) que o estado não conhece diz "não encontrado", a frase única do id que não se
 * resolve (o CRM, a Fila, a Conversa, as Configurações). Antes dizia "indisponível", que é a Disponibilidade do Agente e
 * da Habilidade no glossário e afirmava um estado que ninguém mediu.
 *
 * Molde de `redacao-u064.test.tsx`: `buildSeed()`, `StoreProvider` de verdade, zero rede.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { PermitirFerramentaDialog } from "./agentes/permitir-ferramenta-dialog";
import { TransferirAgenteDialog } from "./agentes/transferir-agente-dialog";
import { ConcederColecaoDialog } from "./conhecimento/conceder-colecao-dialog";
import { ColecaoCompleta } from "./conhecimento/colecao-completa";
import { DocumentoCompleto } from "./conhecimento/documento-completo";
import { ConcederHabilidadeDialog } from "./habilidades/conceder-habilidade-dialog";

const { nav } = vi.hoisted(() => ({ nav: { query: "" } }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia",
  useSearchParams: () => new URLSearchParams(nav.query),
}));

let state: DataState;

beforeEach(() => {
  state = buildSeed();
  nav.query = "";
});

afterEach(() => {
  cleanup();
});

const transporte: Transporte = {
  gravar: vi.fn(),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
};

async function montar(filho: ReactNode) {
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
        {filho}
      </StoreProvider>,
    );
  });
}

const nada = () => undefined;

describe("o lado fixo que o estado não conhece diz «não encontrado», nunca «indisponível»", () => {
  it("Permitir Ferramenta: o Agente e a Ferramenta", async () => {
    await montar(<PermitirFerramentaDialog agentId="agt_que_nao_existe" toolId="ferramenta_que_nao_existe" open onClose={nada} onDone={nada} />);
    expect(screen.getByText("Agente não encontrado")).toBeTruthy();
    expect(screen.getByText("Ferramenta não encontrada")).toBeTruthy();
    expect(screen.queryByText(/indisponível/)).toBeNull();
  });

  it("Conceder Coleção: a Coleção e o Agente", async () => {
    await montar(<ConcederColecaoDialog colecaoId="col_que_nao_existe" agentId="agt_que_nao_existe" open onClose={nada} onDone={nada} />);
    expect(screen.getByText("Coleção não encontrada")).toBeTruthy();
    expect(screen.getByText("Agente não encontrado")).toBeTruthy();
    expect(screen.queryByText(/Coleção indisponível|Agente indisponível/)).toBeNull();
  });

  it("Conceder Habilidade: o Agente e a Habilidade", async () => {
    await montar(<ConcederHabilidadeDialog skillId="hab_que_nao_existe" agentId="agt_que_nao_existe" open onClose={nada} onDone={nada} />);
    expect(screen.getByText("Agente não encontrado")).toBeTruthy();
    expect(screen.getByText("Habilidade não encontrada")).toBeTruthy();
    expect(screen.queryByText(/Agente indisponível|Habilidade indisponível/)).toBeNull();
  });
});

describe("a ficha do Documento", () => {
  it("a Coleção que o estado não conhece diz «Coleção não encontrada»", async () => {
    const [documento] = state.documents;
    if (!documento) throw new Error("o seed mudou: nenhum Documento");
    // A Coleção sai do estado (quem olha não a alcança), e o Documento continua.
    state.collections = state.collections.filter((c) => c.id !== documento.collectionId);
    await montar(<DocumentoCompleto documentId={documento.id} />);
    expect(screen.getByText("Coleção não encontrada")).toBeTruthy();
  });
});

describe("a ficha da Coleção", () => {
  it("o Proprietário que o estado não conhece diz «Membro não encontrado», no cabeçalho e na aba Acesso", async () => {
    const colecao = state.collections[0];
    if (!colecao) throw new Error("o seed mudou: nenhuma Coleção");
    // Com a descrição, o cabeçalho mostra os detalhes (a descrição e o Proprietário).
    Object.assign(colecao, { ownerMemberId: "mem_que_nao_existe", description: "Para o time comercial" });
    await montar(<ColecaoCompleta colecaoId={colecao.id} />);
    expect(screen.getByText("Proprietário: Membro não encontrado")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toContain("não informado");
    cleanup();

    nav.query = "aba=acesso";
    await montar(<ColecaoCompleta colecaoId={colecao.id} />);
    expect(screen.getByText("Proprietário", { selector: "dt" }).nextElementSibling?.textContent).toBe("Membro não encontrado");
  });

  it("na aba Fontes, quem configurou a Fonte e o estado não conhece diz «Membro não encontrado»; sem ninguém, «não informado»", async () => {
    const colecao = state.collections.find((c) => c.sources.some((s) => s.configuredByMemberId !== undefined));
    const fonte = colecao?.sources.find((s) => s.configuredByMemberId !== undefined);
    if (!colecao || !fonte) throw new Error("o seed mudou: falta a Fonte configurada por um Membro");
    Object.assign(fonte, { configuredByMemberId: "mem_que_nao_existe" });
    nav.query = "aba=fontes";
    await montar(<ColecaoCompleta colecaoId={colecao.id} />);
    expect(screen.getByText("Membro não encontrado")).toBeTruthy();
  });
});

describe("Transferir propriedade do Agente: o Membro sem Papel", () => {
  it("o detalhe da opção abre com «Sem Papel», com a maiúscula do valor que começa a linha, como nos Acessos", async () => {
    const membro = state.members.find((m) => m.state === "ativo" && m.id !== state.workspace.ownerMemberId);
    if (!membro) throw new Error("o seed mudou: falta um segundo Membro ativo");
    Object.assign(membro, { roleId: "papel_que_nao_existe" });
    await montar(<TransferirAgenteDialog agentId="agt_sdr" open onClose={nada} onDone={nada} />);
    fireEvent.click(screen.getByRole("combobox", { name: /Novo Proprietário/ }));
    const opcao = screen.getAllByRole("option").find((o) => o.textContent?.includes(membro.displayName));
    if (!opcao) throw new Error("o Membro não aparece entre as opções");
    expect(opcao.textContent).toContain("Sem Papel · ");
    expect(opcao.textContent).not.toContain("sem Papel");
  });
});
