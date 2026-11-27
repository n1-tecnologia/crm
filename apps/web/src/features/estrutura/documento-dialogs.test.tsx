// @vitest-environment jsdom
/**
 * Fase 19, D-19-12 — o diálogo "Novo Documento": só o título, aberto por `?criar=documento:<space|folder>:<id>`.
 * O sucesso só aparece depois que o servidor confirmou, e a tela vai ao id DO SERVIDOR, nunca ao da cópia.
 * Molde de `mover-conteiner-dialog.test.tsx` e `arvore-menu.test.tsx`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import {
  CriarDocumentoDialog,
  MoverDocumentoDialog,
  RenomearDocumentoDialog,
  useCriarDocumentoDialog,
} from "@/features/estrutura/documento-dialogs";
import { archiveDoc, createDoc } from "@n1/dominio/operations";
import { CreateContainerDialog, useCreateContainerDialog } from "@/features/estrutura/create-container-dialog";

vi.mock("next/navigation", async () => {
  const React = await import("react");
  let atuais = new URLSearchParams();
  const ouvintes = new Set<() => void>();
  const definir = (proximos: URLSearchParams) => {
    atuais = proximos;
    for (const ouvinte of ouvintes) ouvinte();
  };
  const assinar = (ouvinte: () => void) => {
    ouvintes.add(ouvinte);
    return () => {
      ouvintes.delete(ouvinte);
    };
  };
  return {
    usePathname: () => "/estrutura/espacos/spc_com",
    useRouter: () => ({
      replace: (url: string) => definir(new URLSearchParams(url.split("?")[1] ?? "")),
      push: vi.fn(),
      prefetch: vi.fn(),
    }),
    useSearchParams: () => React.useSyncExternalStore(assinar, () => atuais, () => atuais),
    __params: () => atuais,
    __definir: definir,
  };
});

async function abrirComEndereco(consulta: string) {
  const nav = (await import("next/navigation")) as unknown as { __definir: (p: URLSearchParams) => void };
  act(() => nav.__definir(new URLSearchParams(consulta)));
}

function ordensDeTodasAsColecoes(estado: DataState): Ordens {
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

let state: DataState;
let gravar: ReturnType<typeof vi.fn>;
/** O id que o "servidor" dá ao Documento; diferente do da cópia para provar de qual dos dois a tela navega. */
const ID_DO_SERVIDOR = "dcm_do_servidor";
let recusa: string | null;

function transporteFalso(): Transporte {
  gravar = vi.fn(async (pedido: { readonly copia: DataState; readonly revisao: number; readonly resultado: unknown }): Promise<RespostaDeGravacao> => {
    if (recusa !== null) return { tipo: "falha", erro: recusa };
    const local = pedido.resultado as { readonly ok: true; readonly value: { readonly id: string } };
    return {
      tipo: "estado",
      resultado: { ...local, value: { ...local.value, id: ID_DO_SERVIDOR } } as never,
      estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: ordensDeTodasAsColecoes(pedido.copia), memberId: "" },
    };
  });
  return {
    gravar: gravar as unknown as Transporte["gravar"],
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

function Dialogos({ onDone }: { readonly onDone: (mensagem: string, href: string) => void }) {
  const { creating, closeCreate } = useCreateContainerDialog();
  return (
    <>
      <CreateContainerDialog target={creating} onClose={closeCreate} onDone={() => undefined} />
      <CriarDocumentoDialog onDone={onDone} />
    </>
  );
}

function montar(onDone: (mensagem: string, href: string) => void, memberId = "mem_thiago") {
  return render(
    <StoreProvider
      sessao={{ memberId }}
      estadoInicial={{ data: state, revisao: 1, ordens: ordensDeTodasAsColecoes(state) }}
      transporte={transporteFalso()}
    >
      <Dialogos onDone={onDone} />
    </StoreProvider>,
  );
}

beforeEach(async () => {
  state = buildSeed();
  recusa = null;
  await abrirComEndereco("");
});

afterEach(() => {
  cleanup();
});

describe("CriarDocumentoDialog — o traçador do diálogo", () => {
  it("sem `?criar=documento:...` não desenha nada", () => {
    montar(vi.fn());
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("`?criar=lista:...` não abre o Novo Documento, e `?criar=documento:...` não abre o Criar Lista", async () => {
    montar(vi.fn());
    await abrirComEndereco("criar=lista:space:spc_com");
    await screen.findByRole("alertdialog", { name: "Criar Lista" });
    expect(screen.queryByRole("alertdialog", { name: "Novo Documento" })).toBeNull();
    cleanup();

    await abrirComEndereco("criar=documento:space:spc_com");
    montar(vi.fn());
    await screen.findByRole("alertdialog", { name: "Novo Documento" });
    expect(screen.queryByRole("alertdialog", { name: "Criar Lista" })).toBeNull();
  });

  it("o diálogo tem um único campo, o Título, de no máximo 120 caracteres", async () => {
    montar(vi.fn());
    await abrirComEndereco("criar=documento:space:spc_com");
    await screen.findByRole("alertdialog", { name: "Novo Documento" });
    const campos = screen.getAllByRole("textbox");
    expect(campos).toHaveLength(1);
    expect(screen.getByLabelText(/^Título/)).toBe(campos[0]);
    expect(campos[0]?.getAttribute("maxlength")).toBe("120");
  });

  it("confirmar chama `createDoc` com o título e o pai, e `onDone` leva ao id DO SERVIDOR", async () => {
    const onDone = vi.fn();
    montar(onDone);
    await abrirComEndereco("criar=documento:space:spc_com");
    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Ata da reunião" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onDone).toHaveBeenCalledWith("Documento criado: Ata da reunião.", `/estrutura/documentos/${ID_DO_SERVIDOR}`);
    expect(gravar).toHaveBeenCalledTimes(1);
    const chamada = gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("createDoc");
    expect(chamada?.args).toEqual([{ title: "Ata da reunião", parentType: "space", parentId: "spc_com" }]);
  });

  it("título vazio: a recusa do domínio aparece no diálogo e nada é gravado", async () => {
    const onDone = vi.fn();
    montar(onDone);
    await abrirComEndereco("criar=documento:space:spc_com");
    await screen.findByLabelText(/^Título/);
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Dê um título ao Documento.");
    expect(gravar).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog", { name: "Novo Documento" })).toBeTruthy();
  });

  it("a recusa do servidor fica dentro do diálogo e não navega", async () => {
    recusa = "O Espaço mudou enquanto você criava.";
    const onDone = vi.fn();
    montar(onDone);
    await abrirComEndereco("criar=documento:space:spc_com");
    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Plano" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    expect((await screen.findByRole("alert")).textContent).toBe("O Espaço mudou enquanto você criava.");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("um pai que o domínio não conhece é recusado, sem gravar nem navegar (T-19-27)", async () => {
    const onDone = vi.fn();
    montar(onDone);
    await abrirComEndereco("criar=documento:space:spc_inexistente");
    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Plano" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    // Quem recusa é o `mayBuild` do pai, com a frase de alcance: o servidor nem chega a ser perguntado.
    expect((await screen.findByRole("alert")).textContent).not.toBe("");
    expect(gravar).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("um tipo de pai inválido no endereço não abre o diálogo (T-19-27)", async () => {
    montar(vi.fn());
    await abrirComEndereco("criar=documento:list:lst_x");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await abrirComEndereco("criar=documento:space");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("o Convidado não cria: a recusa de `mayBuild` aparece e nada é gravado (T-19-25)", async () => {
    const onDone = vi.fn();
    montar(onDone, "mem_beatriz");
    await abrirComEndereco("criar=documento:space:spc_com");
    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Plano" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(gravar).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("useCriarDocumentoDialog — o que o hook reconhece", () => {
  function Sonda() {
    const { alvo } = useCriarDocumentoDialog();
    return <output data-testid="alvo">{alvo ? `${alvo.parentType}:${alvo.parentId}` : "nenhum"}</output>;
  }

  it("só `documento:<space|folder>:<id>`", async () => {
    render(<Sonda />);
    const lido = () => screen.getByTestId("alvo").textContent;
    expect(lido()).toBe("nenhum");
    await abrirComEndereco("criar=documento:folder:fld_clientes");
    expect(lido()).toBe("folder:fld_clientes");
    await abrirComEndereco("criar=pasta:folder:fld_clientes");
    expect(lido()).toBe("nenhum");
    await abrirComEndereco("criar=documento:space:spc_com");
    expect(lido()).toBe("space:spc_com");
  });
});

/** Um Documento no estado de teste, sob o pai dado. */
function documento(titulo: string, parentId: string, parentType: "space" | "folder" = "space"): string {
  const r = createDoc(state, "mem_thiago", { title: titulo, parentType, parentId });
  if (!r.ok) throw new Error(r.error);
  return r.value.id;
}

function montarDialogosDoDocumento(onRenomeado: (mensagem: string) => void, onMovido: (mensagem: string) => void, memberId = "mem_thiago") {
  return render(
    <StoreProvider
      sessao={{ memberId }}
      estadoInicial={{ data: state, revisao: 1, ordens: ordensDeTodasAsColecoes(state) }}
      transporte={transporteFalso()}
    >
      <RenomearDocumentoDialog onDone={onRenomeado} />
      <MoverDocumentoDialog onDone={onMovido} />
    </StoreProvider>,
  );
}

describe("RenomearDocumentoDialog (19-07, D-19-12)", () => {
  it("sem o parâmetro, ou com um id que não existe, não desenha nada (T-19-30)", async () => {
    documento("Ata", "spc_com");
    montarDialogosDoDocumento(vi.fn(), vi.fn());
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await abrirComEndereco("renomear-documento=dcm_inexistente");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("abre com o título atual; confirmar chama `updateDoc` com `[docId, { title }]` e `onDone` diz o título novo", async () => {
    const id = documento("Ata", "spc_com");
    const onDone = vi.fn();
    montarDialogosDoDocumento(onDone, vi.fn());
    await abrirComEndereco(`renomear-documento=${id}`);

    const campo = (await screen.findByLabelText(/^Título/)) as HTMLInputElement;
    expect(campo.value).toBe("Ata");
    expect(campo.getAttribute("maxlength")).toBe("120");
    fireEvent.change(campo, { target: { value: "Ata da reunião" } });
    fireEvent.click(screen.getByRole("button", { name: "Renomear" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Documento renomeado: Ata da reunião."));
    const chamada = gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("updateDoc");
    expect(chamada?.args).toEqual([id, { title: "Ata da reunião" }]);
  });

  it("título repetido: a recusa do domínio fica no diálogo e nada é gravado", async () => {
    documento("Plano", "spc_com");
    const id = documento("Ata", "spc_com");
    const onDone = vi.fn();
    montarDialogosDoDocumento(onDone, vi.fn());
    await abrirComEndereco(`renomear-documento=${id}`);

    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Plano" } });
    fireEvent.click(screen.getByRole("button", { name: "Renomear" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Já existe um Documento chamado “Plano” aqui.");
    expect(gravar).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a recusa do servidor fica dentro do diálogo", async () => {
    const id = documento("Ata", "spc_com");
    recusa = "Outra pessoa mexeu neste Documento.";
    const onDone = vi.fn();
    montarDialogosDoDocumento(onDone, vi.fn());
    await abrirComEndereco(`renomear-documento=${id}`);

    fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: "Outra" } });
    fireEvent.click(screen.getByRole("button", { name: "Renomear" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Outra pessoa mexeu neste Documento.");
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("MoverDocumentoDialog (19-07, D-19-12)", () => {
  const rotulos = (): string[] => screen.getAllByRole("option").map((o) => o.querySelector("span.truncate")?.textContent ?? "");

  function abrirDestinos() {
    fireEvent.click(screen.getByRole("combobox", { name: "Para onde" }));
  }

  it("lista os Espaços, Pastas e Subpastas que aceitam o Documento, pelo caminho, sem o pai atual", async () => {
    const id = documento("Ata", "spc_com");
    montarDialogosDoDocumento(vi.fn(), vi.fn());
    await abrirComEndereco(`mover-documento=${id}`);
    await screen.findByRole("alertdialog", { name: "Mover “Ata”" });

    abrirDestinos();
    const lidos = rotulos();
    expect(lidos).toContain("Entrega");
    expect(lidos).toContain("Comercial / Clientes");
    expect(lidos).toContain("Comercial / Clientes / Ativação");
    // O pai atual não é destino.
    expect(lidos).not.toContain("Comercial");
  });

  it("um destino com um Documento do mesmo título não é oferecido", async () => {
    const id = documento("Ata", "spc_com");
    documento("Ata", "spc_ops");
    montarDialogosDoDocumento(vi.fn(), vi.fn());
    await abrirComEndereco(`mover-documento=${id}`);
    await screen.findByRole("alertdialog");

    abrirDestinos();
    expect(rotulos()).not.toContain("Entrega");
  });

  it("confirmar chama `moveDoc` com `[docId, { parentType, parentId }]` e `onDone` diz o destino", async () => {
    const id = documento("Ata", "spc_com");
    const onDone = vi.fn();
    montarDialogosDoDocumento(vi.fn(), onDone);
    await abrirComEndereco(`mover-documento=${id}`);
    await screen.findByRole("alertdialog");

    abrirDestinos();
    fireEvent.click(screen.getAllByRole("option").find((o) => o.querySelector("span.truncate")?.textContent === "Comercial / Clientes")!);
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith("Documento movido para Clientes."));
    const chamada = gravar.mock.calls[0]?.[0]?.chamadas[0];
    expect(chamada?.nome).toBe("moveDoc");
    expect(chamada?.args).toEqual([id, { parentType: "folder", parentId: "fld_clientes" }]);
    expect(state.docs.find((d) => d.id === id)?.parentId).toBe("spc_com");
  });

  it("sem escolher o destino, «Mover» fica desligado dizendo por quê", async () => {
    const id = documento("Ata", "spc_com");
    montarDialogosDoDocumento(vi.fn(), vi.fn());
    await abrirComEndereco(`mover-documento=${id}`);
    await screen.findByRole("alertdialog");
    const botao = screen.getByRole("button", { name: "Mover" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("title")).toBe("Escolha o destino.");
    fireEvent.click(botao);
    expect(gravar).not.toHaveBeenCalled();
  });

  it("a recusa do servidor fica dentro do diálogo", async () => {
    const id = documento("Ata", "spc_com");
    recusa = "O destino mudou enquanto você escolhia.";
    montarDialogosDoDocumento(vi.fn(), vi.fn());
    await abrirComEndereco(`mover-documento=${id}`);
    await screen.findByRole("alertdialog");

    abrirDestinos();
    fireEvent.click(screen.getAllByRole("option").find((o) => o.querySelector("span.truncate")?.textContent === "Entrega")!);
    fireEvent.click(screen.getByRole("button", { name: "Mover" }));

    expect((await screen.findByRole("alert")).textContent).toBe("O destino mudou enquanto você escolhia.");
  });

  it("o Documento arquivado não tem destino: o diálogo diz a frase do domínio", async () => {
    const id = documento("Ata", "spc_com");
    const arquivado = archiveDoc(state, "mem_thiago", id);
    if (!arquivado.ok) throw new Error(arquivado.error);
    montarDialogosDoDocumento(vi.fn(), vi.fn());
    await abrirComEndereco(`mover-documento=${id}`);

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Este Documento está arquivado ou na lixeira: restaure-o antes de editar.")).toBeTruthy();
  });
});
