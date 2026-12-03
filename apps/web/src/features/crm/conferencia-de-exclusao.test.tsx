// @vitest-environment jsdom
/**
 * Terceira passada · P3-8 (U-235 c): a conferência do Contato enxerga a mesclagem. Toda mesclagem grava no
 * sobrevivente o Registro "Contato sobrevivente da mesclagem" (`mesclarContatoNoEspaco`, o mesmo que a api chama), e o
 * `GET /estado` o entrega: de vez, o Contato que absorveu outro trava logo, só com a frase da mesclagem (resolver
 * Negócios e Conversas não o libera, e nada mais é lido); quem não absorveu ninguém não trava por ela; e, na ida para a
 * Lixeira, a mesclagem não conta. As mesclagens dos testes passam pelo próprio domínio: se ele trocar a frase do Registro,
 * a detecção para e estes testes caem.
 *
 * Nenhuma rede: `fetch` falso, sessão falsa, `StoreProvider` de verdade com o seed.
 */

import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { mesclarContatoNoEspaco } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider, useData } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import type { ResultadoDaConferencia } from "./ciclo-de-vida";
import {
  ACAO_DO_SOBREVIVENTE_DA_MESCLAGEM,
  ConferenciaDoContato,
  FRASE_DO_CONTATO_QUE_ABSORVEU,
  useAbsorveuNaMesclagem,
  useSobreviventesDaMesclagem,
} from "./conferencia-de-exclusao";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** O Contato "c1" que absorveu o "c9", pela operação do domínio (o mesmo Registro que a api grava em `registros`). */
function espacoComMesclagem(): DataState {
  const estado = buildSeed();
  const mesclagem = mesclarContatoNoEspaco(estado, "mem_julia", { sobrevivente: { id: "c1", nome: "Ana Souza" }, absorvido: { id: "c9", nome: "Bruno Dias" } });
  expect(mesclagem.ok).toBe(true);
  return estado;
}

function provedores(estado: DataState, filhos: ReactNode) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
        {filhos}
      </StoreProvider>
    </SWRConfig>
  );
}

/** A api de um Contato sem nada que impeça: a ficha sem vínculos e as listas vazias. */
function apiSemImpedimento() {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.includes("/negocios?") || url.includes("/conversas?")) return resposta(200, { ok: true, itens: [], total: 0 });
    return resposta(200, { ok: true, dados: { contato: { id: "c1", estado: "na_lixeira" }, identificadores: [], vinculos: [] } });
  });
}

function conferir(estado: DataState, contatoId: string, acao: "lixeira" | "permanente"): ResultadoDaConferencia[] {
  const respostas: ResultadoDaConferencia[] = [];
  render(provedores(estado, <ConferenciaDoContato contatoId={contatoId} acao={acao} aoConferir={(resultado) => respostas.push(resultado)} />));
  return respostas;
}

const ultima = (respostas: readonly ResultadoDaConferencia[]) => respostas[respostas.length - 1];

describe("ConferenciaDoContato e a mesclagem (P3-8, U-235 c)", () => {
  it("de vez, o sobrevivente trava logo com a frase da mesclagem, mesmo sem Negócio nem Conversa, e nada é lido", async () => {
    // A rede nunca responde: a resposta não espera leitura nenhuma.
    fetchMock.mockImplementation(() => new Promise<Response>(() => undefined));
    const respostas = conferir(espacoComMesclagem(), "c1", "permanente");
    await waitFor(() => expect(respostas.length).toBeGreaterThan(0));
    const resultado = ultima(respostas);
    expect(resultado?.conferindo).toBe(false);
    if (resultado && !resultado.conferindo) {
      expect(resultado.impedimento?.message).toBe(FRASE_DO_CONTATO_QUE_ABSORVEU);
      expect(resultado.impedimento?.status).toBe(409);
      // Só a frase: nenhum link de Negócio, Conversa ou Empresa a resolver (nada disso o libera).
      expect(resultado.impedimento?.bloqueios).toBeUndefined();
    }
    expect(respostas.every((resposta) => !resposta.conferindo)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("quem não absorveu ninguém não trava pela mesclagem: a conferência lê e libera", async () => {
    apiSemImpedimento();
    const respostas = conferir(espacoComMesclagem(), "c2", "permanente");
    await waitFor(() => expect(ultima(respostas)).toEqual({ conferindo: false, impedimento: null }));
    expect(fetchMock).toHaveBeenCalled();
  });

  it("na ida para a Lixeira a mesclagem não conta: o sobrevivente vai para a Lixeira como qualquer Contato", async () => {
    apiSemImpedimento();
    const respostas = conferir(espacoComMesclagem(), "c1", "lixeira");
    await waitFor(() => expect(ultima(respostas)).toEqual({ conferindo: false, impedimento: null }));
  });

  it("o absorvido não é o sobrevivente: o Registro «Contato mesclado» do absorvido não trava ninguém", async () => {
    apiSemImpedimento();
    const respostas = conferir(espacoComMesclagem(), "c9", "permanente");
    await waitFor(() => expect(ultima(respostas)).toEqual({ conferindo: false, impedimento: null }));
  });
});

describe("os sinais da mesclagem no estado (P3-8, U-235 c e d)", () => {
  let vistos: { readonly absorveu: boolean; readonly sobreviventes: readonly string[] } | undefined;
  let dados: DataState | undefined;

  function Sonda({ contatoId }: { readonly contatoId: string }) {
    const absorveu = useAbsorveuNaMesclagem(contatoId);
    const sobreviventes = useSobreviventesDaMesclagem();
    const estado = useData((data) => data);
    useEffect(() => {
      vistos = { absorveu, sobreviventes: [...sobreviventes].sort() };
      dados = estado;
    });
    return null;
  }

  it("só o Registro do sobrevivente, de Contato e com resultado ok, conta", () => {
    const estado = espacoComMesclagem();
    const registro = estado.activity.find((outro) => outro.action === ACAO_DO_SOBREVIVENTE_DA_MESCLAGEM);
    expect(registro?.objectId).toBe("c1");
    // Um Registro recusado e um de outro tipo de objeto, com a mesma ação, não fazem de ninguém um sobrevivente.
    estado.activity.unshift({ ...registro!, id: "act_negado", objectId: "c3", result: "denied" });
    estado.activity.unshift({ ...registro!, id: "act_outro_tipo", objectId: "c4", objectType: "company" });
    render(provedores(estado, <Sonda contatoId="c1" />));
    expect(vistos).toEqual({ absorveu: true, sobreviventes: ["c1"] });
  });

  it("o conjunto acompanha a lista de Atividade mutada em lugar (como a `aplicarDiferenca` faz), sem ficar velho", () => {
    const { rerender } = render(provedores(buildSeed(), <Sonda contatoId="c5" />));
    expect(vistos).toEqual({ absorveu: false, sobreviventes: [] });
    // A resposta de uma gravação acrescenta o Registro no MESMO array (a referência não muda).
    const atividade = dados!.activity;
    const mesclagem = mesclarContatoNoEspaco(dados!, "mem_julia", { sobrevivente: { id: "c5", nome: "Carla" }, absorvido: { id: "c6", nome: "Davi" } });
    expect(mesclagem.ok).toBe(true);
    expect(dados!.activity).toBe(atividade);
    rerender(provedores(buildSeed(), <Sonda contatoId="c5" />));
    expect(vistos).toEqual({ absorveu: true, sobreviventes: ["c5"] });
  });
});
