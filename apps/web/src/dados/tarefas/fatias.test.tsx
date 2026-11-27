// @vitest-environment jsdom
/**
 * Fase 18 (D-18-01, D-18-03, H1): os hooks de fatia sobre o `StoreProvider` de verdade e um servidor falso que
 * responde pelas mesmas funções do domínio que a api usa (`estruturaDoEstado`, `fatiaDaLista`, `fatiaDaTarefa`,
 * `fatiaPorIds`). Prova o que a tela vê: o esqueleto enquanto a fatia não chega, a Lista guardada que volta na hora,
 * a obsoleta que mostra os dados e relê em silêncio, a Lista largada ao desmontar e o pedido único por conjunto de ids.
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { maiorIdDe } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, fatiaDaLista, fatiaDaTarefa, fatiaPorIds, ordensDaFatia, semInativos, type FatiaDeColecoes } from "@n1/dominio/fatias-do-estado";
import type { Ordens } from "@n1/dominio";
import type { DataState } from "@n1/dominio/state";
import type { Id } from "@n1/dominio/types";
import { StoreProvider, useData, useFatiasCarregadas, useRehidratar } from "@/dados/store";
import type { FatiasCarregadas } from "@/dados/fatias";
import type { RespostaDeFatiaDeTarefas, Transporte } from "@/dados/transporte";
import { useEstadoDaLista, useGarantirTarefa, useGarantirTarefas } from "./fatias";

const MEMBRO = "mem_maryane";
const ATIVACAO = "lst_ativacao";
const PROPOSTAS = "lst_propostas";
const REVISAO = 7;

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

const servidorDoEstado = buildSeed();
const ativoDoServidor = (): DataState => semInativos(visibilidadePara(servidorDoEstado, MEMBRO).estado).estado;
const visivelDoServidor = (): DataState => visibilidadePara(servidorDoEstado, MEMBRO).estado;
const naLista = (listId: Id): number => ativoDoServidor().tasks.filter((t) => t.listId === listId).length;

function fatiaDe(colecoes: FatiaDeColecoes): RespostaDeFatiaDeTarefas {
  return {
    tipo: "fatia",
    revisao: REVISAO,
    sequencia: maiorIdDe(servidorDoEstado),
    fatia: structuredClone({ colecoes, ordens: ordensDaFatia(ordensDeTodasAsColecoes(servidorDoEstado), colecoes) }),
  };
}

function corpoDaEstrutura() {
  const data = structuredClone(estruturaDoEstado(ativoDoServidor(), MEMBRO));
  return { data, ordens: {} as Ordens, revisao: REVISAO, sequencia: maiorIdDe(servidorDoEstado), memberId: MEMBRO, fatiado: true as const };
}

const estrutura = vi.fn<NonNullable<Transporte["estrutura"]>>();
const fatiaDaListaMock = vi.fn<NonNullable<Transporte["fatiaDaLista"]>>();
const tarefaMock = vi.fn<NonNullable<Transporte["tarefa"]>>();
const tarefasPorIdsMock = vi.fn<NonNullable<Transporte["tarefasPorIds"]>>();
const hidratarMock = vi.fn<Transporte["hidratar"]>();

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  hidratar: hidratarMock,
  estrutura,
  fatiaDaLista: fatiaDaListaMock,
  tarefa: tarefaMock,
  tarefasPorIds: tarefasPorIdsMock,
};

beforeEach(() => {
  estrutura.mockReset().mockImplementation(async () => corpoDaEstrutura());
  fatiaDaListaMock.mockReset().mockImplementation(async (listId) => fatiaDe(fatiaDaLista(ativoDoServidor(), listId)));
  tarefaMock.mockReset().mockImplementation(async (taskId) => {
    const colecoes = fatiaDaTarefa(visivelDoServidor(), taskId);
    return colecoes ? fatiaDe(colecoes) : { tipo: "naoEncontrado" };
  });
  tarefasPorIdsMock.mockReset().mockImplementation(async (ids) => fatiaDe(fatiaPorIds(visivelDoServidor(), ids)));
  hidratarMock.mockReset().mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  sonda.fatias = undefined;
  sonda.rehidratar = undefined;
});

afterEach(() => cleanup());

/** O que um teste lê do store de dentro da árvore. */
const sonda: { fatias: FatiasCarregadas | undefined; rehidratar: (() => Promise<void>) | undefined } = { fatias: undefined, rehidratar: undefined };

function Espia(): null {
  const fatias = useFatiasCarregadas();
  const rehidratar = useRehidratar();
  useEffect(() => {
    sonda.fatias = fatias;
    sonda.rehidratar = rehidratar;
  });
  return null;
}

/** A árvore de um teste: UM `StoreProvider` estável (o store sobrevive aos `rerender`) com o que o teste mostra. */
function Raiz({ fatiado = true, children }: { readonly fatiado?: boolean; readonly children?: React.ReactNode }) {
  const e = corpoDaEstrutura();
  const data = fatiado ? e.data : ativoDoServidor();
  const ordens = fatiado ? e.ordens : ordensDeTodasAsColecoes(data);
  return (
    <StoreProvider sessao={{ memberId: MEMBRO }} estadoInicial={{ data, revisao: REVISAO, ordens, sequencia: e.sequencia, ...(fatiado ? { fatiado: true } : {}) }} transporte={transporte}>
      <Espia />
      {children}
    </StoreProvider>
  );
}

function Lista({ id }: { readonly id: Id }) {
  const { situacao } = useEstadoDaLista(id);
  const quantas = useData((d) => d.tasks.filter((t) => t.listId === id).length);
  return <div data-testid={`lista-${id}`}>{`${situacao}:${quantas}`}</div>;
}

const textoDa = (id: Id): string | null | undefined => screen.queryByTestId(`lista-${id}`)?.textContent;

describe("useEstadoDaLista", () => {
  it("ao montar, abre a Lista, mostra `carregando` até a fatia chegar e depois `pronta` com as Tarefas dela", async () => {
    render(
      <Raiz>
        <Lista id={ATIVACAO} />
      </Raiz>,
    );
    expect(textoDa(ATIVACAO)).toBe("carregando:0");
    expect(sonda.fatias?.aberta).toBe(ATIVACAO);

    await waitFor(() => expect(textoDa(ATIVACAO)).toBe(`pronta:${naLista(ATIVACAO)}`));
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(1);
    expect(fatiaDaListaMock).toHaveBeenCalledWith(ATIVACAO);
  });

  it("ao desmontar larga a Lista; ela fica guardada e, ao voltar, é `pronta` já no primeiro render, sem chamar o transporte", async () => {
    const { rerender } = render(
      <Raiz>
        <Lista id={ATIVACAO} />
      </Raiz>,
    );
    await waitFor(() => expect(textoDa(ATIVACAO)).toBe(`pronta:${naLista(ATIVACAO)}`));

    rerender(<Raiz />);
    expect(sonda.fatias?.aberta).toBeUndefined();
    expect(sonda.fatias?.listas.get(ATIVACAO)?.situacao).toBe("pronta");
    fatiaDaListaMock.mockClear();

    rerender(
      <Raiz>
        <Lista id={ATIVACAO} />
      </Raiz>,
    );
    expect(textoDa(ATIVACAO)).toBe(`pronta:${naLista(ATIVACAO)}`);
    expect(fatiaDaListaMock).not.toHaveBeenCalled();
  });

  it("uma Lista `obsoleta` mostra os dados que tem (`atualizando`) e relê em silêncio", async () => {
    const { rerender } = render(
      <Raiz>
        <Lista id={ATIVACAO} />
      </Raiz>,
    );
    await waitFor(() => expect(textoDa(ATIVACAO)).toBe(`pronta:${naLista(ATIVACAO)}`));
    // A Mary vai a outra Lista; uma releitura do servidor deixa a primeira (guardada) obsoleta, com as Tarefas dela.
    rerender(
      <Raiz>
        <Lista id={PROPOSTAS} />
      </Raiz>,
    );
    await waitFor(() => expect(textoDa(PROPOSTAS)).toBe(`pronta:${naLista(PROPOSTAS)}`));
    await act(async () => {
      await sonda.rehidratar?.();
    });
    expect(sonda.fatias?.listas.get(ATIVACAO)?.situacao).toBe("obsoleta");
    expect(hidratarMock).not.toHaveBeenCalled();
    fatiaDaListaMock.mockClear();
    // Segura a releitura para ver o estado `atualizando`.
    let soltar: () => void = () => undefined;
    const segura = new Promise<void>((resolve) => {
      soltar = resolve;
    });
    fatiaDaListaMock.mockImplementationOnce(async (listId) => {
      await segura;
      return fatiaDe(fatiaDaLista(ativoDoServidor(), listId));
    });

    rerender(
      <Raiz>
        <Lista id={ATIVACAO} />
      </Raiz>,
    );
    expect(textoDa(ATIVACAO)).toBe(`atualizando:${naLista(ATIVACAO)}`);
    soltar();
    await waitFor(() => expect(textoDa(ATIVACAO)).toBe(`pronta:${naLista(ATIVACAO)}`));
    expect(fatiaDaListaMock).toHaveBeenCalledTimes(1);
  });

  it("uma Lista que o servidor não conhece fica em `erro` com a frase", async () => {
    function ListaComErro({ id }: { readonly id: Id }) {
      const { situacao, erro } = useEstadoDaLista(id);
      return <div data-testid="com-erro">{`${situacao}|${erro ?? ""}`}</div>;
    }
    fatiaDaListaMock.mockResolvedValue({ tipo: "naoEncontrado" });
    render(
      <Raiz>
        <ListaComErro id="lst_nao_existe" />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getByTestId("com-erro").textContent).toBe("erro|Lista não encontrada."));
  });

  it("no modo inteiro é sempre `pronta` e não chama o transporte", () => {
    render(
      <Raiz fatiado={false}>
        <Lista id={ATIVACAO} />
      </Raiz>,
    );
    expect(textoDa(ATIVACAO)).toBe(`pronta:${naLista(ATIVACAO)}`);
    expect(fatiaDaListaMock).not.toHaveBeenCalled();
  });

  it("sem id não chama nada", () => {
    function SemId() {
      const { situacao } = useEstadoDaLista(undefined);
      return <div data-testid="sem-id">{situacao}</div>;
    }
    render(
      <Raiz>
        <SemId />
      </Raiz>,
    );
    expect(screen.getByTestId("sem-id").textContent).toBe("pronta");
    expect(fatiaDaListaMock).not.toHaveBeenCalled();
  });
});

function Tarefa({ id }: { readonly id: Id | undefined }) {
  const { situacao } = useGarantirTarefa(id);
  return <div data-testid="tarefa">{situacao}</div>;
}

function Tarefas({ ids }: { readonly ids: readonly Id[] }) {
  const { situacao } = useGarantirTarefas(ids);
  return <div data-testid="tarefas">{situacao}</div>;
}

describe("useGarantirTarefa", () => {
  it("uma Tarefa de Lista que a tela não tem: `carregando` e depois `pronta`, por GET /tarefas/:id", async () => {
    render(
      <Raiz>
        <Tarefa id="tsk_seed_5" />
      </Raiz>,
    );
    expect(screen.getByTestId("tarefa").textContent).toBe("carregando");
    await waitFor(() => expect(screen.getByTestId("tarefa").textContent).toBe("pronta"));
    expect(tarefaMock).toHaveBeenCalledTimes(1);
    expect(tarefaMock).toHaveBeenCalledWith("tsk_seed_5");
    expect(sonda.fatias?.avulsas.has("tsk_seed_5")).toBe(true);
  });

  it("uma Tarefa que o servidor não devolve é `naoEncontrada`", async () => {
    render(
      <Raiz>
        <Tarefa id="tsk_nao_existe" />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getByTestId("tarefa").textContent).toBe("naoEncontrada"));
  });

  it("falha de transporte é `erro`", async () => {
    tarefaMock.mockResolvedValue({ tipo: "falha", erro: "Sem conexão com o servidor." });
    render(
      <Raiz>
        <Tarefa id="tsk_seed_5" />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getByTestId("tarefa").textContent).toBe("erro"));
  });

  it("o id `undefined` não chama nada; a Tarefa já carregada não chama o transporte", async () => {
    const { rerender } = render(
      <Raiz>
        <Tarefa id={undefined} />
      </Raiz>,
    );
    expect(screen.getByTestId("tarefa").textContent).toBe("pronta");
    expect(tarefaMock).not.toHaveBeenCalled();

    // `tsk_seed_5` entra no estado por outra tela; pedir de novo não vai à rede.
    rerender(
      <Raiz>
        <Tarefa id="tsk_seed_5" />
        <Tarefas ids={["tsk_seed_5"]} />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getByTestId("tarefa").textContent).toBe("pronta"));
    expect(tarefaMock).toHaveBeenCalledTimes(1);
    expect(tarefasPorIdsMock).not.toHaveBeenCalled();
  });
});

describe("useGarantirTarefas", () => {
  it("pede uma vez por conjunto de ids: os mesmos ids em outra ordem (ou repetidos) não pedem de novo", async () => {
    const { rerender } = render(
      <Raiz>
        <Tarefas ids={["tsk_seed_5", "tsk_reuniao_1"]} />
      </Raiz>,
    );
    expect(screen.getByTestId("tarefas").textContent).toBe("carregando");
    await waitFor(() => expect(screen.getByTestId("tarefas").textContent).toBe("pronta"));
    expect(tarefasPorIdsMock).toHaveBeenCalledTimes(1);

    rerender(
      <Raiz>
        <Tarefas ids={["tsk_reuniao_1", "tsk_seed_5", "tsk_seed_5"]} />
      </Raiz>,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByTestId("tarefas").textContent).toBe("pronta");
    expect(tarefasPorIdsMock).toHaveBeenCalledTimes(1);
  });

  it("sem ids não chama nada", () => {
    render(
      <Raiz>
        <Tarefas ids={[]} />
      </Raiz>,
    );
    expect(screen.getByTestId("tarefas").textContent).toBe("pronta");
    expect(tarefasPorIdsMock).not.toHaveBeenCalled();
    expect(tarefaMock).not.toHaveBeenCalled();
  });

  it("um id que não existe no meio dos outros é `naoEncontrada`, e os que existem entram", async () => {
    render(
      <Raiz>
        <Tarefas ids={["tsk_seed_5", "tsk_nao_existe"]} />
      </Raiz>,
    );
    await waitFor(() => expect(screen.getByTestId("tarefas").textContent).toBe("naoEncontrada"));
    expect(sonda.fatias?.avulsas.has("tsk_seed_5")).toBe(true);
  });
});
