// @vitest-environment jsdom
/**
 * 15-15 (UCR-06, UCR-03) — a Reunião em `/crm/reunioes/[reuniao]` lê o lead no CRM novo:
 * o Negócio de `plataforma.negocios` (achado pelo Vínculo da Tarefa em `state.links`), a Etapa
 * e o Funil dele, o Contato e a Empresa; a nota escrita na call vai para `POST /contatos/:id/notas`
 * (nada para `/operacoes`); e "Tudo que já aconteceu" junta `state.activity` com `GET /atividades`
 * do Negócio e do Contato. Reunião sem Negócio, ou com Negócio na lixeira, mostra o estado vazio.
 * O teste mora em `features/crm/` porque `app/` só guarda convenção de arquivo do Next. Nenhuma
 * rede: `fetch` roteado por método e URL, sessão falsa, `StoreProvider` de verdade com o seed.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { ContatoDetalhado } from "@n1/dominio/crm/contatos";
import type { EmpresaDetalhada } from "@n1/dominio/crm/empresas";
import type { NegocioDetalhado } from "@n1/dominio/crm/negocios";
import type { ActivityRecord } from "@n1/dominio/types/primitives";
import { invalidarCrm } from "@/dados/crm/cliente-crm";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import ReuniaoPage from "@/app/(shell)/crm/reunioes/[reuniao]/page";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

// `invalidarCrm` é espiado: o `mutate` global do SWR não alcança o cache isolado do `SWRConfig` do teste.
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

const NEGOCIO_ID = "neg-novo";
const CONTATO_ID = "con-novo";
const EMPRESA_ID = "emp-nova";
const INSTANTE = "2026-10-01T10:00:00.000Z";

function negocio(sobre: Partial<NegocioDetalhado["negocio"]> = {}, resto: Partial<Omit<NegocioDetalhado, "negocio">> = {}): NegocioDetalhado {
  return {
    negocio: {
      id: NEGOCIO_ID,
      titulo: "Contrato Acme 2026",
      objeto: "Plano anual",
      descricao: null,
      empresaId: EMPRESA_ID,
      contatoId: CONTATO_ID,
      funilId: "f-vendas",
      etapaId: "et-proposta",
      valor: "2500.00",
      moeda: "BRL",
      probabilidade: null,
      situacao: "aberto",
      motivoPerda: null,
      motivoGanho: null,
      notaEncerramento: null,
      origem: null,
      dataPrevistaFechamento: "2026-11-30",
      encerradoEm: null,
      estado: "ativo",
      proprietarioId: "mem_julia",
      criadoPor: "mem_julia",
      criadoEm: INSTANTE,
      atualizadoEm: INSTANTE,
      ...sobre,
    },
    funil: { id: "f-vendas", nome: "Funil Comercial Novo", estado: "ativo", exigeMotivoPerda: false, exigeValorGanho: false },
    etapa: { id: "et-proposta", nome: "Etapa Proposta Nova", probabilidadePadrao: 50 },
    etapasDoFunil: [{ id: "et-proposta", nome: "Etapa Proposta Nova", ordem: 1 }],
    empresa: { id: EMPRESA_ID, nome: "Acme Indústria", estado: "ativo" },
    contato: { id: CONTATO_ID, nome: "Beatriz Lima", estado: "ativo" },
    probabilidadeEfetiva: 50,
    ...resto,
  };
}

function contato(): ContatoDetalhado {
  return {
    contato: {
      id: CONTATO_ID,
      nome: "Beatriz",
      sobrenome: "Lima",
      dataNascimento: null,
      idioma: "pt-BR",
      fusoHorario: null,
      fotoUrl: null,
      descricao: null,
      enderecos: [],
      camposAdicionais: {},
      origem: null,
      qualificacao: null,
      modoCriacao: "manual",
      estado: "ativo",
      mescladoEmId: null,
      mescladoEm: null,
      proprietarioId: "mem_julia",
      criadoPor: "mem_julia",
      criadoEm: INSTANTE,
      atualizadoEm: INSTANTE,
    },
    identificadores: [
      { id: "i1", contatoId: CONTATO_ID, tipo: "email", valor: "beatriz@acme.com", valorExibido: null, rotuloCanal: null, verificado: false, principal: true, criadoEm: INSTANTE },
      { id: "i2", contatoId: CONTATO_ID, tipo: "instagram", valor: "beatriz.lima", valorExibido: null, rotuloCanal: null, verificado: false, principal: false, criadoEm: INSTANTE },
    ],
    vinculos: [{ id: "v1", empresaId: EMPRESA_ID, empresaNome: "Acme Indústria", cargo: "Diretora de Compras", admin: false, inicio: null, fim: null }],
  };
}

function empresa(): EmpresaDetalhada {
  return {
    empresa: {
      id: EMPRESA_ID,
      nomeFantasia: "Acme Indústria",
      razaoSocial: "Acme Indústria Ltda",
      descricao: null,
      matrizId: null,
      enderecos: [],
      camposAdicionais: {},
      origem: null,
      estado: "ativo",
      proprietarioId: "mem_julia",
      criadoPor: "mem_julia",
      criadoEm: INSTANTE,
      atualizadoEm: INSTANTE,
    },
    identificadores: [],
    vinculos: [],
    matriz: null,
    filiais: [],
  };
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;
let rotas: Record<string, () => Response>;
let gravar: ReturnType<typeof vi.fn<Transporte["gravar"]>>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  rotas = {
    [`GET /negocios/${NEGOCIO_ID}`]: () => resposta(200, { ok: true, dados: negocio() }),
    [`GET /contatos/${CONTATO_ID}`]: () => resposta(200, { ok: true, dados: contato() }),
    [`GET /empresas/${EMPRESA_ID}`]: () => resposta(200, { ok: true, dados: empresa() }),
  };
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const caminho = url.replace("http://api", "");
    const exata = rotas[`${init.method ?? "GET"} ${caminho}`];
    if (exata) return exata();
    // Atividades: a rota aceita o início da chave (a query traz limite etc.).
    const chave = Object.keys(rotas).find((k) => k.endsWith("*") && `${init.method ?? "GET"} ${caminho}`.startsWith(k.slice(0, -1)));
    if (chave) return rotas[chave]!();
    if (caminho.startsWith("/atividades")) return resposta(200, { ok: true, itens: [] });
    return resposta(404, { ok: false, error: "Não encontrado.", codigo: "NAO_ENCONTRADO" });
  });
  vi.stubGlobal("fetch", fetchMock);
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  gravar = vi.fn<Transporte["gravar"]>(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." }));
});

afterEach(() => {
  cleanup();
});

/** O Espaço do seed com uma Tarefa de Reunião ligada (ou não) ao Negócio dado. */
function espaco(opcoes: { negocioId?: string | null; atividades?: ActivityRecord[] } = {}) {
  const dados = buildSeed();
  const tarefa = dados.tasks[0]!;
  const negocioId = opcoes.negocioId === undefined ? NEGOCIO_ID : opcoes.negocioId;
  dados.links = dados.links.filter((l) => l.fromId !== tarefa.id && l.toId !== tarefa.id);
  if (negocioId !== null) {
    dados.links.push({
      id: "lnk_reuniao",
      fromType: "task",
      fromId: tarefa.id,
      toType: "deal",
      toId: negocioId,
      createdBy: { kind: "member", id: "mem_julia" },
      createdAt: INSTANTE,
    });
  }
  dados.activity.push(...(opcoes.atividades ?? []));
  return { dados, tarefaId: tarefa.id };
}

async function montar(estado: ReturnType<typeof espaco>) {
  const transporte: Transporte = { gravar, hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })) };
  const params = Promise.resolve({ reuniao: estado.tarefaId });
  let resultado!: ReturnType<typeof render>;
  await act(async () => {
    resultado = render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado.dados, revisao: 1, ordens: {} }} transporte={transporte}>
          <Suspense fallback="carregando">
            <ReuniaoPage params={params} />
          </Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
  return resultado.container;
}

describe("Reunião — o lead vem do CRM novo (3.4.5, UCR-06)", () => {
  it("mostra o Negócio, a Etapa e o Funil, o Contato e a Empresa lidos pela api, nada do estado", async () => {
    const estado = espaco();
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Contrato Acme 2026"));
    const texto = container.textContent ?? "";
    expect(texto).toContain("Etapa Proposta Nova");
    expect(texto).toContain("Funil Comercial Novo");
    expect(texto).toContain("Beatriz Lima");
    expect(texto).toContain("Acme Indústria");
    expect(texto).toContain("Diretora de Compras");
    const pedidos = fetchMock.mock.calls.map(([url]) => String(url));
    expect(pedidos).toContain(`http://api/negocios/${NEGOCIO_ID}`);
    expect(pedidos).toContain(`http://api/contatos/${CONTATO_ID}`);
    expect(pedidos).toContain(`http://api/empresas/${EMPRESA_ID}`);
  });

  it("a nota da call vai para POST /contatos/:id/notas e nenhuma operação sai para /operacoes", async () => {
    rotas[`POST /contatos/${CONTATO_ID}/notas`] = () =>
      resposta(201, { ok: true, dados: { id: "n1", contatoId: CONTATO_ID, autorId: "mem_julia", conteudo: "Quer fechar em novembro.", criadoEm: INSTANTE } });
    const estado = espaco();
    const container = await montar(estado);
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));

    fireEvent.change(screen.getByLabelText("Nota da Reunião"), { target: { value: "Quer fechar em novembro." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Registrar nota" }));
    });

    await waitFor(() => {
      const envio = fetchMock.mock.calls.find(([url, init]) => String(url) === `http://api/contatos/${CONTATO_ID}/notas` && (init as RequestInit | undefined)?.method === "POST");
      expect(envio).toBeDefined();
      expect(JSON.parse(String((envio![1] as RequestInit).body))).toEqual({ conteudo: "Quer fechar em novembro." });
    });
    expect(gravar).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/operacoes"))).toBe(false);
    await waitFor(() => expect((screen.getByLabelText("Nota da Reunião") as HTMLTextAreaElement).value).toBe(""));
  });

  it("a recusa da api aparece na tela e o texto digitado fica", async () => {
    rotas[`POST /contatos/${CONTATO_ID}/notas`] = () => resposta(403, { ok: false, error: "Seu Papel não permite escrever notas.", codigo: "SEM_PERMISSAO" });
    const estado = espaco();
    const container = await montar(estado);
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));

    fireEvent.change(screen.getByLabelText("Nota da Reunião"), { target: { value: "Texto que não pode sumir." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Registrar nota" }));
    });

    await waitFor(() => expect(container.textContent).toContain("Seu Papel não permite escrever notas."));
    expect((screen.getByLabelText("Nota da Reunião") as HTMLTextAreaElement).value).toBe("Texto que não pode sumir.");
  });
});

function atividade(id: string, objectType: string, objectId: string, action: string, at: string): ActivityRecord {
  return {
    id,
    workspaceId: "ws_demo",
    actor: { kind: "member", id: "mem_julia" },
    action,
    objectType,
    objectId,
    objectName: "Alvo",
    at,
    result: "ok",
  };
}

describe("Reunião — Tudo que já aconteceu junta as duas fontes (D-15-09, UCR-03)", () => {
  it("mostra a Atividade antiga da Tarefa e a do Contato vinda da api, a mais recente primeiro", async () => {
    const estado = espaco();
    estado.dados.activity.push(atividade("act_antiga", "task", estado.tarefaId, "Atividade antiga da Tarefa", "2026-10-02T09:00:00.000Z"));
    rotas[`GET /atividades?objetoTipo=contact&objetoId=${CONTATO_ID}*`] = () =>
      resposta(200, {
        ok: true,
        itens: [atividade("11111111-aaaa-4aaa-8aaa-111111111111", "contact", CONTATO_ID, "Conversa movida para outro Contato", "2026-10-03T09:00:00.000Z")],
      });
    rotas[`GET /atividades?objetoTipo=deal&objetoId=${NEGOCIO_ID}*`] = () =>
      resposta(200, {
        ok: true,
        itens: [atividade("22222222-bbbb-4bbb-8bbb-222222222222", "deal", NEGOCIO_ID, "Negócio passado ao Sucessor", "2026-10-01T09:00:00.000Z")],
      });
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Conversa movida para outro Contato"));
    const texto = container.textContent ?? "";
    expect(texto).toContain("Atividade antiga da Tarefa");
    expect(texto).toContain("Negócio passado ao Sucessor");
    const ordem = ["Conversa movida para outro Contato", "Atividade antiga da Tarefa", "Negócio passado ao Sucessor"].map((frase) => texto.indexOf(frase));
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
    const pedidos = fetchMock.mock.calls.map(([url]) => String(url));
    expect(pedidos.some((url) => url.startsWith(`http://api/atividades?objetoTipo=deal&objetoId=${NEGOCIO_ID}`))).toBe(true);
    expect(pedidos.some((url) => url.startsWith(`http://api/atividades?objetoTipo=contact&objetoId=${CONTATO_ID}`))).toBe(true);
  });

  it("não repete a mesma Atividade que as duas fontes devolvem", async () => {
    const estado = espaco();
    const repetida = atividade("33333333-cccc-4ccc-8ccc-333333333333", "contact", CONTATO_ID, "Consentimento registrado", "2026-10-03T09:00:00.000Z");
    estado.dados.activity.push(repetida);
    rotas[`GET /atividades?objetoTipo=contact&objetoId=${CONTATO_ID}*`] = () => resposta(200, { ok: true, itens: [repetida] });
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Consentimento registrado"));
    expect((container.textContent ?? "").split("Consentimento registrado").length - 1).toBe(1);
  });

  it("salvar a nota revalida as Atividades para ela aparecer como 'Nota registrada no Contato'", async () => {
    rotas[`POST /contatos/${CONTATO_ID}/notas`] = () =>
      resposta(201, { ok: true, dados: { id: "n1", contatoId: CONTATO_ID, autorId: "mem_julia", conteudo: "Fechar em novembro.", criadoEm: INSTANTE } });
    vi.mocked(invalidarCrm).mockClear();
    const estado = espaco();
    const container = await montar(estado);
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));

    fireEvent.change(screen.getByLabelText("Nota da Reunião"), { target: { value: "Fechar em novembro." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Registrar nota" }));
    });

    await waitFor(() => expect(vi.mocked(invalidarCrm)).toHaveBeenCalledWith("/atividades"));
  });
});

describe("Reunião — sem Negócio, com Negócio na lixeira ou fora de alcance (borda UCR-06)", () => {
  it("Reunião sem Vínculo mostra o estado vazio e nenhuma ida à api por Negócio", async () => {
    const estado = espaco({ negocioId: null });
    const container = await montar(estado);

    expect(container.textContent).toContain("Esta Reunião não tem Negócio.");
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/negocios/"))).toBe(false);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/atividades"))).toBe(false);
  });

  it("Negócio na lixeira mostra o mesmo estado vazio, sem erro", async () => {
    rotas[`GET /negocios/${NEGOCIO_ID}`] = () => resposta(200, { ok: true, dados: negocio({ estado: "na_lixeira" }) });
    const estado = espaco();
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Esta Reunião não tem Negócio."));
    expect(container.textContent).not.toContain("Contrato Acme 2026");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("404 e 403 da api também viram o estado vazio", async () => {
    rotas[`GET /negocios/${NEGOCIO_ID}`] = () => resposta(403, { ok: false, error: "Sem permissão.", codigo: "SEM_PERMISSAO" });
    const estado = espaco();
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Esta Reunião não tem Negócio."));
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("Negócio da Empresa, sem Contato, mostra a Empresa e diz que falta o Contato", async () => {
    rotas[`GET /negocios/${NEGOCIO_ID}`] = () =>
      resposta(200, { ok: true, dados: negocio({ contatoId: null }, { contato: null }) });
    const estado = espaco();
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Esta Reunião não tem Contato."));
    expect(container.textContent).toContain("Acme Indústria");
    expect(container.textContent).toContain("Contrato Acme 2026");
  });
});

describe("Reunião — revisão do WP5", () => {
  it("a Qualificação mostra o NOME do item do Catálogo (a Caixa e o formulário gravam o id), não o id", async () => {
    rotas[`GET /contatos/${CONTATO_ID}`] = () => {
      const comQualificacao = contato();
      return resposta(200, { ok: true, dados: { ...comQualificacao, contato: { ...comQualificacao.contato, qualificacao: "cat_qual_lead" } } });
    };
    const container = await montar(espaco());
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));
    expect(screen.getByText("Lead")).toBeTruthy();
    expect(container.textContent).not.toContain("cat_qual_lead");
  });

  it("o palco não tem controles falsos (Microfone, Câmera, Compartilhar, Mais) nem o número de Participantes escrito no código", async () => {
    const container = await montar(espaco());
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));
    for (const falso of ["Microfone", "Câmera", "Compartilhar", "Participantes"]) {
      expect(container.textContent, falso).not.toContain(falso);
    }
    // O controle da call continua: Abrir, Finalizar ou o estado Encerrada.
    expect(container.textContent).toMatch(/Abrir|Finalizar|Encerrada/);
  });

  it("os avisos flutuam na camada do corpo (entre o cabeçalho e o corpo eles empurravam o palco)", async () => {
    rotas[`POST /contatos/${CONTATO_ID}/notas`] = () => resposta(403, { ok: false, error: "Seu Papel não permite escrever notas.", codigo: "SEM_PERMISSAO" });
    const container = await montar(espaco());
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));
    fireEvent.change(screen.getByLabelText("Nota da Reunião"), { target: { value: "Texto." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Registrar nota" }));
    });
    const erro = await screen.findByText("Seu Papel não permite escrever notas.");
    const camada = erro.closest(".avisos-flutuantes") as HTMLElement | null;
    expect(camada).not.toBeNull();
    expect(camada?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
  });
});

describe("Fechamento · Frente D2 (U-064): a redação da Reunião", () => {
  it("(D2-1) o Registro da linha do tempo sai sem o código da regra e com o plural resolvido, e a tela diz Reunião, nunca 'call' nem 'lead'", async () => {
    const estado = espaco();
    rotas[`GET /atividades?objetoTipo=deal&objetoId=${NEGOCIO_ID}*`] = () =>
      resposta(200, {
        ok: true,
        itens: [
          {
            ...atividade("44444444-dddd-4ddd-8ddd-444444444444", "deal", NEGOCIO_ID, "Negócio movido de Etapa (RN-NEG-16)", "2026-10-03T09:00:00.000Z"),
            detail: "2 Tarefa(s) seguiram o Negócio (INV-NEG-05).",
          },
        ],
      });
    const container = await montar(estado);

    await waitFor(() => expect(container.textContent).toContain("Negócio movido de Etapa"));
    const texto = container.textContent ?? "";
    expect(texto).toContain("2 Tarefas seguiram o Negócio.");
    expect(texto).not.toMatch(/RN-NEG-16|INV-NEG-05|\(s\)/);
    expect(screen.getByText("Detalhes da Reunião")).toBeTruthy();
    expect(screen.getByLabelText("Nota da Reunião").getAttribute("placeholder")).toBe("O que apareceu nesta Reunião…");
    expect(texto).not.toMatch(/\bcall\b|\blead\b/);
  });

  it("(D2-2) a nota da Reunião é a nota do Contato, com as frases da ficha dele: 'Notas e Atividades', 'Registrar nota' e 'Nota registrada no Contato.'; nunca 'anotação'", async () => {
    rotas[`POST /contatos/${CONTATO_ID}/notas`] = () =>
      resposta(201, { ok: true, dados: { id: "n1", contatoId: CONTATO_ID, autorId: "mem_julia", conteudo: "Fechar em novembro.", criadoEm: INSTANTE } });
    const container = await montar(espaco());
    await waitFor(() => expect(container.textContent).toContain("Beatriz Lima"));

    expect(screen.getByText("Notas e Atividades")).toBeTruthy();
    // Sem texto, o botão diz por quê com a frase da seção Notas do Contato.
    expect(screen.getByRole("button", { name: "Registrar nota" }).getAttribute("title")).toBe("Escreva a nota antes de salvar.");

    fireEvent.change(screen.getByLabelText("Nota da Reunião"), { target: { value: "Fechar em novembro." } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Registrar nota" }));
    });

    expect(await screen.findByText("Nota registrada no Contato.")).toBeTruthy();
    expect(container.textContent ?? "").not.toMatch(/[Aa]notaç/);
  });
});
