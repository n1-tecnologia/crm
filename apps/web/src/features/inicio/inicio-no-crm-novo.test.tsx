// @vitest-environment jsdom
/**
 * 15-23 (UCR-07, 3.4.7) — o Início abre sem `contacts`, `deals` e `conversations` do CRM antigo no
 * store: "Leads a atender" vem de `GET /crm/inicio/leads-a-atender` (as Qualificações "Lead" saem do
 * Catálogo, no store), "Mensagens novas" de `GET /conversas?naoLidas=true&atribuidoId=<Membro>` e as
 * estatísticas juntam as Tarefas concluídas (store) com os números de `GET /crm/inicio/estatisticas`.
 *
 * Nenhuma rede: `fetch` roteado por caminho, sessão falsa e `StoreProvider` de verdade com o seed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, renderHook, screen, waitFor, within, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import { conferirJanelaDeEstatisticas, type EstatisticasDoCrm, type LeadAAtenderDoCrm, type PanoramaDoCrm } from "@n1/dominio/crm/inicio";
import { qualificacoesDeLead } from "@n1/dominio/derive-resumo";
import { digestoDoMembro } from "@n1/dominio/digesto-do-membro";
import { containerPath, effectiveLifecycleOfTask, isTerminalCategory, memberReachesContainer, memberSeesTask, statusCategory, tarefasAbertasDoMembro } from "@n1/dominio/derive";
import { diaCivilNoFuso, recortesDeTarefas } from "@n1/dominio/recortes-de-tarefas";
import { vencemHoje } from "@/features/estrutura/vencem-hoje";
import { buildSeed } from "@n1/dominio/seed";
import type { Task } from "@n1/dominio/types";
import { conversaAntigaDeTeste } from "@/testes/crm-antigo-de-teste";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { makeFormatters } from "@/features/shell/format";
import { BarraGlobal } from "@/features/shell/barra-global";
import { montarPanorama, useRespostaDoRobo } from "./panorama-do-robo";
import type { RespostaComLigacoes } from "./respostas-do-robo";
import { ResumoDoInicio } from "./resumo-do-inicio";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const THIAGO = "mem_thiago";

function conversa(id: string, contatoNome: string, naoLidas: number, ultimaRecebidaEm: string): ConversaNaLista {
  return {
    id,
    canalId: "can_1",
    contatoId: `ctt_${id}`,
    grupoId: null,
    titulo: `Conversa ${id}`,
    tituloEditado: false,
    situacao: "aberta",
    estado: "ativo",
    naLixeiraEm: null,
    filaId: null,
    atribuido: { tipo: "membro", id: THIAGO },
    adiadaAte: null,
    adiamentoMotivo: null,
    participantes: [],
    resolvidaEm: null,
    reabertaEm: null,
    reaberturas: 0,
    criadoPor: { tipo: "membro", id: THIAGO },
    criadoEm: "2026-11-01T10:00:00.000Z",
    atualizadoEm: ultimaRecebidaEm,
    contatoNome,
    grupoNome: null,
    estrela: false,
    naoLidas,
    ultimaRecebidaEm,
  };
}

const LEADS: readonly LeadAAtenderDoCrm[] = [
  { contatoId: "ctt_lead_1", nome: "Marina Alves do CRM", motivo: "semContato", conversaId: null, desde: "2026-11-01T10:00:00.000Z" },
  { contatoId: "ctt_lead_2", nome: "Otávio Prado do CRM", motivo: "aguardandoResposta", conversaId: "cnv_lead_2", desde: "2026-11-05T10:00:00.000Z" },
];

const CONVERSAS = [
  conversa("cnv_nova_1", "Bianca Lemos do CRM", 4, "2026-11-06T10:00:00.000Z"),
  conversa("cnv_nova_2", "Caio Duarte do CRM", 2, "2026-11-05T10:00:00.000Z"),
];

const SEM_ESTATISTICAS: EstatisticasDoCrm = {
  desde: "2026-10-30T03:00:00.000Z",
  ate: "2026-11-06T23:59:59.999Z",
  fuso: "America/Sao_Paulo",
  mensagensEnviadas: [],
  conversasResolvidas: [],
  negociosGanhos: [],
};

function resposta(corpo: unknown): Response {
  return { ok: true, status: 200, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;
let leads: readonly LeadAAtenderDoCrm[];
let conversas: ConversaNaLista[];
let estatisticas: (url: URL) => EstatisticasDoCrm;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  leads = LEADS;
  conversas = CONVERSAS;
  estatisticas = () => SEM_ESTATISTICAS;
  fetchMock = vi.fn(async (url: string) => {
    const alvo = new URL(url);
    if (alvo.pathname === "/crm/inicio/leads-a-atender") return resposta({ ok: true, itens: leads, total: leads.length });
    if (alvo.pathname === "/crm/inicio/estatisticas") return resposta({ ok: true, dados: estatisticas(alvo) });
    if (alvo.pathname === "/conversas") return resposta({ ok: true, itens: conversas, total: conversas.length });
    return resposta({ ok: true, itens: [], total: 0 });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function montar(ajustar?: (dados: ReturnType<typeof buildSeed>) => void) {
  const dados = buildSeed();
  ajustar?.(dados);
  // O seed não cria mais Contato nem Conversa (15-31): a Conversa não lida do modelo antigo, que o Início NÃO lê, é posta aqui.
  dados.conversations.push(conversaAntigaDeTeste({ id: "cnv_sdr_1", atribuidaA: THIAGO, title: "Iallas, Full Face Avançado" }));
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: dados, revisao: 1, ordens: {} }} transporte={transporte}>
          <ResumoDoInicio />
        </StoreProvider>
      </SWRConfig>,
    );
  });
  return dados;
}

const chamadas = (caminho: string): URL[] =>
  fetchMock.mock.calls.map((c) => new URL(c[0] as string)).filter((u) => u.pathname === caminho);

const bloco = (titulo: string): HTMLElement => {
  const secao = screen.getByRole("heading", { name: titulo }).closest("section");
  if (!secao) throw new Error(`bloco ${titulo} sem seção`);
  return secao;
};

describe("Início › Para hoje (WP4, trabalho-28)", () => {
  it("conta a Tarefa que vence hoje sem hora: o MESMO número da aba «Hoje» de Minhas Tarefas, para onde leva", async () => {
    let esperado = 0;
    let soComHora = 0;
    let doDominio = 0;
    await montar((dados) => {
      const fuso = dados.workspace.locale.timezone;
      const tarefa = dados.tasks.find((t) => t.parentTaskId === undefined && t.lifecycle === "ativo" && t.listId === "lst_prospeccao")!;
      tarefa.assignees = [{ kind: "member", id: THIAGO }];
      tarefa.dueDate = { form: "civilDay", value: diaCivilNoFuso(new Date(), fuso) };
      const recortes = recortesDeTarefas(dados, THIAGO, new Date());
      esperado = vencemHoje(recortes, fuso, new Date()).length;
      // O recorte `hoje` do domínio já é "vence hoje, com ou sem hora" (o servidor o pagina e o digesto o conta): a
      // agenda só com hora é a parte dele de forma `instant`.
      doDominio = recortes.hoje.length;
      soComHora = recortes.hoje.filter((t) => t.dueDate?.form === "instant").length;
    });
    // A agenda só com hora (a conta de antes) deixaria a Tarefa do dia inteiro de fora.
    expect(esperado).toBe(soComHora + 1);
    // E o domínio, que é de onde o servidor tira o número, diz o mesmo que a conta da tela.
    expect(doDominio).toBe(esperado);

    const atalho = screen.getByText("Para hoje", { selector: "span" }).closest("a") as HTMLAnchorElement;
    expect(atalho.getAttribute("href")).toBe("/estrutura/tarefas?recorte=hoje");
    expect(atalho.textContent).toContain(String(esperado));
  });
});

describe("Início › Leads a atender (15-23, tracer)", () => {
  it("lista os Leads que a api devolveu, com o motivo e o link certo, e pede só as Qualificações Lead do Catálogo", async () => {
    const dados = await montar();
    await waitFor(() => expect(within(bloco("Leads a atender")).getByRole("link", { name: /Marina Alves do CRM/ })).toBeTruthy());

    const leadsBloco = bloco("Leads a atender");
    expect(within(leadsBloco).getByRole("link", { name: /Marina Alves do CRM/ }).getAttribute("href")).toBe("/crm/contatos/ctt_lead_1");
    // Esperando resposta leva direto à Conversa.
    expect(within(leadsBloco).getByRole("link", { name: /Otávio Prado do CRM/ }).getAttribute("href")).toBe("/crm/caixa-de-entrada/cnv_lead_2");
    expect(within(leadsBloco).getByText(/Sem contato/)).toBeTruthy();
    expect(within(leadsBloco).getByText(/Esperando resposta/)).toBeTruthy();

    const pedidos = chamadas("/crm/inicio/leads-a-atender");
    expect(pedidos.length).toBeGreaterThan(0);
    expect(pedidos[0]?.searchParams.getAll("qualificacao")).toEqual([...qualificacoesDeLead(dados)].sort());
    // "Meu" é a sessão: o Membro nunca vai no pedido.
    expect(pedidos[0]?.searchParams.has("membroId")).toBe(false);
  });

  it("o bloco só tem os Leads que a api devolveu, e o número do atalho é o das linhas dela", async () => {
    await montar();
    await waitFor(() => expect(within(bloco("Leads a atender")).getByRole("link", { name: /Marina Alves do CRM/ })).toBeTruthy());
    // O número do atalho é o das linhas da api (2), não o do store.
    const atalho = screen.getByText("Leads a atender", { selector: "span" }).closest("a");
    expect(atalho?.textContent).toContain("2");
  });

  it("sem resposta da api o bloco não inventa Lead: fica vazio, com a mensagem de sempre", async () => {
    leads = [];
    await montar();
    await waitFor(() => expect(chamadas("/crm/inicio/leads-a-atender").length).toBeGreaterThan(0));
    expect(within(bloco("Leads a atender")).getByText("Nenhum Lead esperando por você.")).toBeTruthy();
  });
});

describe("Início › Mensagens novas (15-23, tracer)", () => {
  it("lista as Conversas de GET /conversas?naoLidas=true&atribuidoId=<Membro> e soma as não lidas delas", async () => {
    await montar();
    await waitFor(() => expect(within(bloco("Mensagens novas")).getByText("Bianca Lemos do CRM")).toBeTruthy());

    const mensagens = bloco("Mensagens novas");
    expect(within(mensagens).getByText("Caio Duarte do CRM")).toBeTruthy();
    expect(within(mensagens).getByText("Bianca Lemos do CRM").closest("a")?.getAttribute("href")).toBe("/crm/caixa-de-entrada/cnv_nova_1");
    expect(within(mensagens).getByText("4 não lidas")).toBeTruthy();
    expect(within(mensagens).getByText("2 não lidas")).toBeTruthy();

    const pedido = chamadas("/conversas").find((u) => u.searchParams.get("naoLidas") === "true");
    expect(pedido?.searchParams.get("atribuidoId")).toBe(THIAGO);
    expect(pedido?.searchParams.get("estado")).toBe("ativo");
    // 4 + 2 mensagens novas no atalho (o mesmo número da soma das linhas).
    const atalho = screen.getByText("Mensagens novas", { selector: "span" }).closest("a");
    expect(atalho?.textContent).toContain("6");
    expect(atalho?.getAttribute("href")).toBe("/crm/caixa-de-entrada?escopo=minhas");
  });

  it("as Conversas antigas do seed com Mensagem não lida do Membro (state.conversations) não aparecem", async () => {
    await montar();
    await waitFor(() => expect(within(bloco("Mensagens novas")).getByText("Bianca Lemos do CRM")).toBeTruthy());
    expect(within(bloco("Mensagens novas")).queryByRole("link", { name: /Iallas/ })).toBeNull();
    const links = within(bloco("Mensagens novas")).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).not.toContain("/crm/caixa-de-entrada/cnv_sdr_1");
  });

  it("passando do que veio, o atalho diz que a leitura é parcial em vez de mostrar um total que não existe", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas") return resposta({ ok: true, itens: conversas, total: 250 });
      if (alvo.pathname === "/crm/inicio/estatisticas") return resposta({ ok: true, dados: SEM_ESTATISTICAS });
      if (alvo.pathname === "/crm/inicio/leads-a-atender") return resposta({ ok: true, itens: [], total: 0 });
      return resposta({ ok: true, itens: [], total: 0 });
    });
    await montar();
    await waitFor(() => expect(screen.getByText(/primeiras 2 de 250 Conversas/)).toBeTruthy());
  });
});

/* ───────────────────────────── Tarefa 2: estatísticas e panorama ───────────────────────────── */

describe("Início › Estatísticas (15-23)", () => {
  it("pede ao servidor a janela atual e a anterior, no fuso do Espaço, e põe os números do CRM nas métricas", async () => {
    const dados = buildSeed();
    const fuso = dados.workspace.locale.timezone;
    const hoje = diaCivilNoFuso(new Date(), fuso);
    // Só a janela que contém "agora" traz o dia de hoje; a anterior vem vazia.
    estatisticas = (url) => {
      const contemAgora = Date.parse(url.searchParams.get("desde") ?? "") <= Date.now() && Date.now() <= Date.parse(url.searchParams.get("ate") ?? "");
      return { ...SEM_ESTATISTICAS, fuso, mensagensEnviadas: contemAgora ? [{ dia: hoje, quantidade: 3 }] : [] };
    };
    await montar();
    await waitFor(() => {
      const botao = screen.getByRole("button", { name: /Mensagens enviadas/ });
      expect(botao.textContent).toContain("3");
    });

    const pedidos = chamadas("/crm/inicio/estatisticas");
    expect(pedidos).toHaveLength(2);
    for (const pedido of pedidos) {
      expect(pedido.searchParams.get("fuso")).toBe(fuso);
      expect(pedido.searchParams.has("membroId")).toBe(false);
      expect(conferirJanelaDeEstatisticas(pedido.searchParams.get("desde") ?? "", pedido.searchParams.get("ate") ?? "", fuso)).toEqual({ ok: true });
    }
  });

  it("no período Ano as duas janelas continuam dentro dos 400 dias que a api aceita", async () => {
    await montar();
    await waitFor(() => expect(chamadas("/crm/inicio/estatisticas")).toHaveLength(2));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ano" }));
    });
    await waitFor(() => expect(chamadas("/crm/inicio/estatisticas")).toHaveLength(4));
    const fuso = buildSeed().workspace.locale.timezone;
    for (const pedido of chamadas("/crm/inicio/estatisticas")) {
      expect(conferirJanelaDeEstatisticas(pedido.searchParams.get("desde") ?? "", pedido.searchParams.get("ate") ?? "", fuso)).toEqual({ ok: true });
    }
  });

  it("os Negócios ganhos do CRM trazem o Valor numa moeda só, formatado", async () => {
    const dados = buildSeed();
    const fuso = dados.workspace.locale.timezone;
    const hoje = diaCivilNoFuso(new Date(), fuso);
    estatisticas = (url) => {
      const contemAgora = Date.parse(url.searchParams.get("desde") ?? "") <= Date.now() && Date.now() <= Date.parse(url.searchParams.get("ate") ?? "");
      return { ...SEM_ESTATISTICAS, fuso, negociosGanhos: contemAgora ? [{ dia: hoje, moeda: "BRL", quantidade: 2, valor: 27994 }] : [] };
    };
    await montar();
    await waitFor(() => {
      const botao = screen.getByRole("button", { name: /Negócios ganhos/ });
      expect(botao.textContent).toContain("2");
      expect(botao.textContent).toMatch(/27\.994/);
    });
  });

  it("recusa da api: as métricas do CRM ficam sem número (nunca um zero falso), a tela diz que não leu e tenta de novo, sem esconder as Tarefas", async () => {
    // Segunda passada (U-016): antes a tela dizia "aparecem zeradas" e escrevia 0 em cada uma.
    let recusar = true;
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/crm/inicio/estatisticas") {
        if (recusar) return { ok: false, status: 403, json: async () => ({ ok: false, error: "Sem acesso.", codigo: "SEM_PERMISSAO" }) } as Response;
        return resposta({ ok: true, dados: SEM_ESTATISTICAS });
      }
      return resposta({ ok: true, itens: [], total: 0 });
    });
    await montar();
    await waitFor(() => expect(screen.getByText(/Não consegui ler as estatísticas do CRM agora/)).toBeTruthy());
    for (const metrica of ["Mensagens enviadas", "Conversas resolvidas", "Negócios ganhos"]) {
      const botao = screen.getByRole("button", { name: new RegExp(metrica) });
      expect(botao.textContent).toContain("Não consegui ler agora");
      expect(botao.textContent).not.toMatch(/\d/);
    }
    expect(screen.getByRole("button", { name: /Tarefas concluídas/ }).textContent).toMatch(/\d/);
    // Fechamento · Frente D5 (U-064): o gráfico da métrica que não leu diz qual, com o artigo e o substantivo do domínio
    // em maiúscula (era "Não consegui ler negócios ganhos agora.", o rótulo todo em minúscula).
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Negócios ganhos/ }));
    });
    expect(screen.getByText("Não consegui ler os Negócios ganhos agora.")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Mensagens enviadas/ }));
    });
    expect(screen.getByText("Não consegui ler as Mensagens enviadas agora.")).toBeTruthy();

    recusar = false;
    const antes = chamadas("/crm/inicio/estatisticas").length;
    await act(async () => {
      fireEvent.click(within(screen.getByText(/Não consegui ler as estatísticas do CRM agora/).parentElement as HTMLElement).getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(chamadas("/crm/inicio/estatisticas").length).toBeGreaterThan(antes));
    await waitFor(() => expect(screen.queryByText(/Não consegui ler as estatísticas do CRM agora/)).toBeNull());
    expect(screen.getByRole("button", { name: /Mensagens enviadas/ }).textContent).toContain("0");
  });

  it("U-077: sem nada no período, o gráfico diz isso em palavras (não sete trilhos iguais); com valor, desenha as colunas", async () => {
    await montar((dados) => {
      // Nenhuma Tarefa do Membro concluída: a métrica escolhida (a que mais tem) fica em zero.
      for (const tarefa of dados.tasks) tarefa.assignees = tarefa.assignees.filter((a) => a.id !== THIAGO);
    });
    await waitFor(() => expect(chamadas("/crm/inicio/estatisticas")).toHaveLength(2));
    await waitFor(() => expect(screen.getByText("Nenhuma Tarefa concluída nos últimos 7 dias.")).toBeTruthy());
    expect(document.querySelector("figure.colunas")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mês" }));
    });
    await waitFor(() => expect(screen.getByText("Nenhuma Tarefa concluída nos últimos 30 dias.")).toBeTruthy());
  });

  it("U-077: com um número no período, o gráfico desenha as colunas", async () => {
    const dados = buildSeed();
    const fuso = dados.workspace.locale.timezone;
    const hoje = diaCivilNoFuso(new Date(), fuso);
    estatisticas = (url) => {
      const contemAgora = Date.parse(url.searchParams.get("desde") ?? "") <= Date.now() && Date.now() <= Date.parse(url.searchParams.get("ate") ?? "");
      return { ...SEM_ESTATISTICAS, fuso, mensagensEnviadas: contemAgora ? [{ dia: hoje, quantidade: 3 }] : [] };
    };
    await montar((estado) => {
      for (const tarefa of estado.tasks) tarefa.assignees = tarefa.assignees.filter((a) => a.id !== THIAGO);
    });
    await waitFor(() => expect(document.querySelector("figure.colunas")).not.toBeNull());
    expect(screen.queryByText(/Nenhuma Mensagem enviada/)).toBeNull();
  });
});

describe("Início › a leitura que falha não vira zero (segunda passada, U-016)", () => {
  const falha = (): Response => ({ ok: false, status: 500, json: async () => ({ ok: false, error: "Erro interno." }) }) as Response;

  it("sem resposta de GET /conversas, o atalho diz «Não consegui ler agora» com «Tentar de novo» (nunca «0 · nada novo»), e o bloco não diz «Nenhuma Mensagem nova.»", async () => {
    let falhar = true;
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/conversas") return falhar ? falha() : resposta({ ok: true, itens: conversas, total: conversas.length });
      if (alvo.pathname === "/crm/inicio/estatisticas") return resposta({ ok: true, dados: SEM_ESTATISTICAS });
      if (alvo.pathname === "/crm/inicio/leads-a-atender") return resposta({ ok: true, itens: [], total: 0 });
      return resposta({ ok: true, itens: [], total: 0 });
    });
    await montar();
    await waitFor(() => expect(within(bloco("Mensagens novas")).getByText("Não consegui ler as Mensagens agora.")).toBeTruthy());
    expect(within(bloco("Mensagens novas")).queryByText("Nenhuma Mensagem nova.")).toBeNull();
    expect(screen.queryByText("nada novo nas suas Conversas")).toBeNull();
    const atalho = screen.getByText("Mensagens novas", { selector: "span" }).closest("li") as HTMLElement;
    // Sem leitura, o atalho não é um link nem tem número.
    expect(within(atalho).queryByRole("link")).toBeNull();
    expect(atalho.textContent).toContain("Não consegui ler agora");
    expect(atalho.textContent).not.toMatch(/\d/);

    falhar = false;
    await act(async () => {
      fireEvent.click(within(atalho).getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(within(bloco("Mensagens novas")).getByText("Bianca Lemos do CRM")).toBeTruthy());
    expect(screen.getByText("Mensagens novas", { selector: "span" }).closest("a")?.textContent).toContain("6");
  });

  it("sem resposta dos Leads, o bloco diz que não leu (nunca «Nenhum Lead esperando por você.») e «Tentar de novo» relê", async () => {
    let falhar = true;
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/crm/inicio/leads-a-atender") return falhar ? falha() : resposta({ ok: true, itens: leads, total: leads.length });
      if (alvo.pathname === "/crm/inicio/estatisticas") return resposta({ ok: true, dados: SEM_ESTATISTICAS });
      return resposta({ ok: true, itens: [], total: 0 });
    });
    await montar();
    await waitFor(() => expect(within(bloco("Leads a atender")).getByText("Não consegui ler os Leads agora.")).toBeTruthy());
    expect(within(bloco("Leads a atender")).queryByText("Nenhum Lead esperando por você.")).toBeNull();
    const antes = chamadas("/crm/inicio/leads-a-atender").length;
    falhar = false;
    await act(async () => {
      fireEvent.click(within(bloco("Leads a atender")).getByRole("button", { name: "Tentar de novo" }));
    });
    await waitFor(() => expect(chamadas("/crm/inicio/leads-a-atender").length).toBeGreaterThan(antes));
    await waitFor(() => expect(within(bloco("Leads a atender")).getByRole("link", { name: /Marina Alves do CRM/ })).toBeTruthy());
  });
});

describe("Início › Panorama do robô (15-23)", () => {
  const PANORAMA: PanoramaDoCrm = {
    contatosRecentes: [
      { id: "c1", nome: "Ana do CRM" },
      { id: "c2", nome: "Bruno do CRM" },
      { id: "c3", nome: "Carla do CRM" },
      { id: "c4", nome: "Dario do CRM" },
      { id: "c5", nome: "Elisa do CRM" },
    ],
    contatosTotal: 42,
    negociosAbertos: { quantidade: 3, valorPonderado: 1500, moeda: "BRL" },
    conversasAbertas: 7,
  };

  it("montarPanorama usa o que o servidor somou: Contatos recentes (3 citados), Negócios abertos com o valor ponderado e Conversas abertas", () => {
    const dados = buildSeed();
    const formato = makeFormatters(dados.workspace.locale);
    const panorama = montarPanorama(dados, THIAGO, formato, new Date(), null, PANORAMA);
    expect(panorama.contatos).toEqual({ total: 42, recentes: ["Ana do CRM", "Bruno do CRM", "Carla do CRM"] });
    expect(panorama.negocios.abertos).toBe(3);
    expect(panorama.negocios.valorPonderado).toBe(formato.money({ amount: 1500, currency: "BRL" }));
    expect(panorama.conversas.abertas).toBe(7);
  });

  it("revisão do U-047: a Tarefa citada abre no popup da Lista que o Membro alcança, e na página da Tarefa quando ele a vê sem alcançar a Lista", () => {
    const dados = buildSeed();
    const formato = makeFormatters(dados.workspace.locale);
    const JULIA = "mem_julia";
    const abertas = dados.tasks.filter(
      (t) => !t.parentTaskId && effectiveLifecycleOfTask(dados, t.id) === "ativo" && !isTerminalCategory(statusCategory(dados, t)) && memberSeesTask(dados, JULIA, t.id),
    );
    const naLista = abertas[0];
    const semALista = abertas.find((t) => t.listId !== naLista?.listId);
    if (!naLista || !semALista) throw new Error("o seed precisa de duas Tarefas abertas da Júlia em Listas diferentes");
    // A Júlia é Responsável só por estas duas, vencidas.
    for (const t of dados.tasks) t.assignees = t.assignees.filter((a) => a.id !== JULIA);
    for (const [t, titulo] of [[naLista, "Citada na Lista"], [semALista, "Citada sem a Lista"]] as const) {
      t.title = titulo;
      t.assignees = [{ kind: "member", id: JULIA }];
      t.dueDate = { form: "civilDay", value: "2024-01-01" };
    }
    // A Lista da segunda fica privada para ela (nenhuma concessão no caminho), e a Tarefa, compartilhada com ela.
    const caminho = new Set(containerPath(dados, "list", semALista.listId).map((no) => no.id));
    dados.grants = dados.grants.filter((g) => !caminho.has(g.resourceId));
    const privada = dados.lists.find((l) => l.id === semALista.listId);
    if (!privada) throw new Error("sem a Lista");
    privada.isPrivate = true;
    dados.grants.push({
      id: "gr_teste_tarefa",
      workspaceId: dados.workspace.id,
      subjectKind: "member",
      subjectId: JULIA,
      action: "ver",
      resourceType: "task",
      resourceId: semALista.id,
      scope: "registro",
      origin: "compartilhamento",
      grantedBy: THIAGO,
      grantedAt: new Date().toISOString(),
    });
    expect(memberReachesContainer(dados, JULIA, "list", semALista.listId)).toBe(false);
    expect(memberSeesTask(dados, JULIA, semALista.id)).toBe(true);
    expect(memberReachesContainer(dados, JULIA, "list", naLista.listId)).toBe(true);

    // As Tarefas vencidas vêm do digesto do servidor (18-17); aqui ele é o do domínio sobre o estado inteiro do seed.
    const agora = new Date();
    const citadas = montarPanorama(dados, JULIA, formato, agora, null, undefined, digestoDoMembro(dados, JULIA, agora)).tarefas.urgentes;
    const destino = (titulo: string) => citadas.map((c) => (typeof c === "string" ? { titulo: c } : c)).find((c) => c.titulo === titulo)?.href;
    expect(destino("Citada na Lista")).toBe(`/estrutura/listas/${naLista.listId}?tarefa=${naLista.id}`);
    // Na Lista que ela não alcança, o popup cairia em "Lista não encontrada": a página da Tarefa confere quem a vê.
    expect(destino("Citada sem a Lista")).toBe(`/estrutura/tarefas/${semALista.id}`);
  });

  it("sem panorama (carregando) ou com bloco null (Papel sem `ler`), zeros e sem valor: o robô não inventa número", () => {
    const dados = buildSeed();
    const formato = makeFormatters(dados.workspace.locale);
    const vazio = montarPanorama(dados, THIAGO, formato, new Date(), null, undefined);
    expect([vazio.contatos.total, vazio.negocios.abertos, vazio.conversas.abertas]).toEqual([0, 0, 0]);
    expect(vazio.negocios.valorPonderado).toBeNull();
    const semAcesso = montarPanorama(dados, THIAGO, formato, new Date(), null, {
      contatosRecentes: null,
      contatosTotal: null,
      negociosAbertos: null,
      conversasAbertas: null,
    });
    expect([semAcesso.contatos.recentes, semAcesso.negocios.abertos, semAcesso.conversas.abertas]).toEqual([[], 0, 0]);
    // Mais de uma moeda: a api devolve null e o robô não escolhe uma.
    const mista = montarPanorama(dados, THIAGO, formato, new Date(), null, { ...PANORAMA, negociosAbertos: { quantidade: 2, valorPonderado: null, moeda: null } });
    expect([mista.negocios.abertos, mista.negocios.valorPonderado]).toEqual([2, null]);
  });

  it("useRespostaDoRobo lê GET /crm/inicio/panorama: a resposta cita os números do servidor, não os do store", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const alvo = new URL(url);
      if (alvo.pathname === "/crm/inicio/panorama") return resposta({ ok: true, dados: PANORAMA });
      return resposta({ ok: true, itens: [], total: 0 });
    });
    const dados = buildSeed();
    const transporte: Transporte = {
      gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    const Envoltorio = ({ children }: { children: ReactNode }) => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: dados, revisao: 1, ordens: {} }} transporte={transporte}>
          {children}
        </StoreProvider>
      </SWRConfig>
    );
    const { result } = renderHook(() => useRespostaDoRobo(), { wrapper: Envoltorio });
    // U-047: a resposta vem com as partes ligadas; o texto corrido é o que a voz diz.
    await waitFor(() => expect(result.current("quantos negócios abertos?").texto).toContain("3 Negócios abertos"));
    expect(result.current("quantos contatos?").texto).toContain("42 Contatos");
    expect(result.current("quantos contatos?").texto).toContain("Ana do CRM");
    expect(result.current("tem conversa aberta?").texto).toContain("7 Conversas abertas");
    expect(chamadas("/crm/inicio/panorama").length).toBeGreaterThan(0);
  });
});

/* ── Terceira passada · P3-2 (r2-trabalho-1-1-01): um relógio só para a tela ───────────────────────────────────── */

describe("Início › um relógio só para a tela (Terceira passada · P3-2)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /*
   * O relógio falso parte do DIA REAL: parte do app lê a data verdadeira antes do relógio falso (a seed e o "hoje" de
   * módulo), e os casos fixavam 26/11/2026, caindo no dia seguinte. A hora do caso continua a mesma.
   *
   * O dia é o de UTC, o mesmo que a seed usa (`BASE` em `seed.ts`): pelo dia local, das 21 h à meia-noite de Brasília o
   * relógio falso caía um dia antes da seed, e o teste só falhava nessas três horas (a CI de 04/12, às 21 h).
   */
  const hojeAs = (h: number, m: number, s: number): Date => {
    const d = new Date();
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, m, s);
  };
  const diaCivil = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

  /**
   * A barra global, o Resumo e o robô na mesma montagem, com o relógio falso no instante pedido e uma Tarefa aberta do
   * Thiago com o vencimento do caso. Devolve os quatro números (o selo de Minhas Tarefas, o card Vencidas e as duas
   * respostas do robô, "quantas Tarefas vencidas?" e "O que espera por mim?") e um jeito de redesenhar os três por outro
   * motivo que não o relógio (uma revisão do store faria o mesmo).
   */
  async function montarOsQuatro(agora: Date, vencimento: NonNullable<Task["dueDate"]>): Promise<{ readonly numeros: () => number[]; readonly redesenhar: () => void }> {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(agora);
    const dados = buildSeed();
    const tarefa = tarefasAbertasDoMembro(dados, THIAGO)[0];
    if (!tarefa) throw new Error("o seed precisa de uma Tarefa aberta do Thiago");
    tarefa.dueDate = vencimento;
    const transporte: Transporte = {
      gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    let responder: ((pergunta: string | null) => RespostaComLigacoes) | null = null;
    function Robo() {
      responder = useRespostaDoRobo();
      return null;
    }
    const arvore = () => (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: dados, revisao: 1, ordens: {} }} transporte={transporte}>
          <BarraGlobal />
          <ResumoDoInicio />
          <Robo />
        </StoreProvider>
      </SWRConfig>
    );
    let tela: ReturnType<typeof render> | null = null;
    await act(async () => {
      tela = render(arvore());
    });
    const numeroDe = (texto: string | undefined, padrao: RegExp): number => Number(padrao.exec(texto ?? "")?.[1] ?? Number.NaN);
    return {
      numeros: () => {
        const selo = document.querySelector('.barra-global a[href="/estrutura/tarefas?recorte=abertas"] .barra-global-contagem')?.textContent;
        const card = document.querySelector('#inicio-resumo a[href="/estrutura/tarefas?recorte=vencidas"] .app-numero')?.textContent;
        const tarefas = responder?.("quantas tarefas vencidas eu tenho?").texto;
        const espera = responder?.("O que espera por mim?").texto;
        return [Number(selo), Number(card), numeroDe(tarefas, /(\d+) vencidas?\b/), numeroDe(espera, /(\d+) Tarefas? vencidas?\b/)];
      },
      redesenhar: () => tela?.rerender(arvore()),
    };
  }

  it("depois da virada do dia, o selo de Minhas Tarefas da barra, o card Vencidas e as duas respostas do robô dão o mesmo número", async () => {
    // A r2: com a aba aberta antes da meia-noite, o selo, o sino e "O que espera por mim?" ficavam no dia anterior (87)
    // e o card e "quantas Tarefas vencidas?" já no novo (104). Os quatro contam agora no mesmo instante.
    // A Tarefa vence hoje, sem hora: passa a vencida na virada da meia-noite.
    const { numeros } = await montarOsQuatro(hojeAs(23, 59, 30), { form: "civilDay", value: diaCivil(hojeAs(0, 0, 0)) });
    const antes = numeros();
    expect(antes[0]).toBeGreaterThan(0);
    expect(new Set(antes).size).toBe(1);

    // A virada do minuto que é a da meia-noite, com a mesma montagem.
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    const depois = numeros();
    expect(depois).toEqual(antes.map((n) => n + 1));
  });

  it("um prazo com hora que vence no meio do minuto entra nos quatro números juntos, na virada seguinte (o robô não conta no milissegundo da pergunta)", async () => {
    // Vence às 10:00:40; a tela está no minuto das 10:00. Às 10:00:45 o robô contava com `new Date()` e já dizia uma
    // vencida a mais que o card; agora os quatro esperam a virada das 10:01. No meio do minuto, a tela redesenha por
    // outro motivo (uma revisão do store): quem contasse com `new Date()` no desenho também sairia do passo.
    const { numeros, redesenhar } = await montarOsQuatro(hojeAs(10, 0, 30), {
      form: "instant",
      value: hojeAs(10, 0, 40).toISOString(),
    });
    const antes = numeros();
    expect(new Set(antes).size).toBe(1);
    await act(async () => {
      vi.advanceTimersByTime(15_000);
    });
    expect(numeros()).toEqual(antes);
    await act(async () => {
      redesenhar();
    });
    expect(numeros()).toEqual(antes);
    await act(async () => {
      vi.advanceTimersByTime(15_000);
    });
    expect(numeros()).toEqual(antes.map((n) => n + 1));
  });
});
