// @vitest-environment jsdom
/**
 * 19-07 Task 1 (D-19-11, D-19-13) — o Documento na página de Lixeira: a linha da família «Documento» com o link para a
 * página dele, «Restaurar» pela operação do domínio (o servidor decide de novo) e a recusa «<pai> está na lixeira.
 * Restaure o contêiner antes.»; e o rótulo da Auditoria, que não repete «Documento» (o `document` do Conhecimento).
 *
 * Nenhuma rede: `fetch` devolve páginas vazias do CRM, sessão falsa, `StoreProvider` de verdade com o seed e um
 * transporte que confirma. Molde de `features/shell/busca-e-lixeira-do-crm.test.tsx`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { mutate, SWRConfig } from "swr";
import type { Ordens } from "@n1/dominio";
import { createDoc, trashDoc } from "@n1/dominio/operations";
import { OBJECT_TYPE_LABEL } from "@n1/dominio/rotulos";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import LixeiraPage from "@/app/(shell)/configuracoes/lixeira/page";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/configuracoes/lixeira",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";

function ordensDe(estado: DataState): Ordens {
  const resultado: Ordens = {};
  for (const [colecao, valor] of Object.entries(estado)) {
    if (!Array.isArray(valor)) continue;
    const porId: Record<string, number> = {};
    valor.forEach((registro, indice) => {
      if (registro && typeof registro === "object" && "id" in registro) porId[(registro as { readonly id: string }).id] = indice;
    });
    resultado[colecao] = porId;
  }
  return resultado;
}

let estado: DataState;
let gravar: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, itens: [], total: 0 }) }) as Response),
  );
  estado = buildSeed();
  gravar = vi.fn(async (pedido: { readonly copia: DataState; readonly revisao: number; readonly resultado: unknown }): Promise<RespostaDeGravacao> => ({
    tipo: "estado",
    resultado: pedido.resultado as never,
    estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: ordensDe(pedido.copia), memberId: "" },
  }));
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await mutate(() => true, undefined, { revalidate: false });
});

/** Um Documento já na lixeira, sob o pai dado. */
function documentoNaLixeira(titulo: string, parentId: string, parentType: "space" | "folder" = "space"): string {
  const criado = createDoc(estado, THIAGO, { title: titulo, parentType, parentId });
  if (!criado.ok) throw new Error(criado.error);
  const enviado = trashDoc(estado, THIAGO, criado.value.id);
  if (!enviado.ok) throw new Error(enviado.error);
  return criado.value.id;
}

async function montar() {
  const transporte: Transporte = {
    gravar: gravar as unknown as Transporte["gravar"],
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    // Nada a acrescentar: o estado inicial já tem o que está na lixeira (a api de antes do corte, ou a fatia já aplicada).
    inativos: vi.fn(async () => ({ tipo: "semRota" as const })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: estado, revisao: 1, ordens: ordensDe(estado) }} transporte={transporte}>
          <LixeiraPage />
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

function linhaDa(titulo: string): HTMLElement {
  const celula = screen.getByRole("link", { name: titulo });
  return celula.closest("tr") as HTMLElement;
}

describe("Lixeira › o Documento (19-07, D-19-11) — o traçador", () => {
  it("a linha do Documento tem a família «Documento», o link para a página dele e o botão de restaurar", async () => {
    const id = documentoNaLixeira("Ata da reunião", "spc_com");
    await montar();

    const linha = await waitFor(() => linhaDa("Ata da reunião"));
    expect(within(linha).getByRole("link", { name: "Ata da reunião" }).getAttribute("href")).toBe(`/estrutura/documentos/${id}`);
    expect(within(linha).getByText("Documento", { selector: "td" })).toBeTruthy();
    expect(within(linha).getByRole("button", { name: /^Restaurar/ })).toBeTruthy();
    // Só a Tarefa expira por prazo: a linha do Documento não promete eliminação (Pitfall 9).
    expect(within(linha).queryByText(/dia\(s\)/)).toBeNull();
  });

  it("«Restaurar» grava `restoreDoc` com o id e diz «Documento restaurado: <título>.»", async () => {
    const id = documentoNaLixeira("Ata da reunião", "spc_com");
    await montar();

    const linha = await waitFor(() => linhaDa("Ata da reunião"));
    await act(async () => {
      fireEvent.click(within(linha).getByRole("button", { name: /^Restaurar/ }));
    });

    await screen.findByText("Documento restaurado: Ata da reunião.");
    expect(gravar).toHaveBeenCalledTimes(1);
    const chamada = gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("restoreDoc");
    expect(chamada?.args).toEqual([id]);
  });

  it("com o pai também na lixeira, a recusa «<pai> está na lixeira. Restaure o contêiner antes.» aparece e nada é gravado", async () => {
    documentoNaLixeira("Ata da reunião", "fld_propostas", "folder");
    const pasta = estado.folders.find((f) => f.id === "fld_propostas")!;
    pasta.lifecycle = "naLixeira";
    pasta.trashedAt = "2026-11-01T10:00:00.000Z";
    await montar();

    const linha = await waitFor(() => linhaDa("Ata da reunião"));
    await act(async () => {
      fireEvent.click(within(linha).getByRole("button", { name: /^Restaurar/ }));
    });

    expect((await screen.findByText(`${pasta.name} está na lixeira. Restaure o contêiner antes.`)).textContent).toContain("Restaure o contêiner antes.");
    expect(gravar).not.toHaveBeenCalled();
  });
});

describe("Auditoria › o rótulo do tipo `doc` (19-07, D-19-13)", () => {
  it("`doc` é «Documento da equipe» e `document` (o do Conhecimento) continua «Documento»", () => {
    expect(OBJECT_TYPE_LABEL.doc).toBe("Documento da equipe");
    expect(OBJECT_TYPE_LABEL.document).toBe("Documento");
  });
});
