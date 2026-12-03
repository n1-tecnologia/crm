// @vitest-environment jsdom
/**
 * Fechamento · Frente D3 (U-064, a varredura final de redação) na IA: o número em pt-BR e a palavra que concorda com
 * ele, pela contagem da Base ("1 pendente", "2 pendentes", "1.500 minutos", "0 problemas"); o código do domínio por
 * extenso ("concluído", "autônomo", "Automação", "transcrição"); o motivo do término sem o código da regra; e nada de
 * travessão nem de plural de máquina ("Fragmento(s)") no que a tela escreve. Na revisão: o marcador da Referência e o
 * Modelo que não existe mais em palavras (nunca o código nem o id), as Entradas do Modelo com acento, o Valor que falta
 * no cartão da Aprovação com o substantivo, e os itens da largura do Chat com o nome inteiro.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { versaoCorrenteDoAgente } from "@n1/dominio/derive-ia";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { ImpactoDaIntegracao } from "@n1/dominio/operations";
import type { AutomationExecution, AutomationTrigger, KnowledgeReference, Model } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import AprovacoesPage from "@/app/(shell)/ia/aprovacoes/page";
import SessaoPage from "@/app/(shell)/ia/chat/[sessao]/page";
import ExecucaoPage from "@/app/(shell)/ia/execucoes/[execucao]/page";
import { aprovacoesPendentes } from "@/features/shell/assuntos-do-trilho";
import { AgentBuilder } from "./agent-builder/agent-builder";
import { AgenteCompleto } from "./agentes/agente-completo";
import { resumoDoGatilho } from "./automacoes/automacao-spec";
import { EditorDeAutomacao } from "./automacoes/editor-de-automacao";
import { CompositorDoChat } from "./compositor-do-chat";
import { REPRESENTACAO_LABEL, tamanhoDoArquivo } from "./conhecimento/rotulos";
import { ConcederHabilidadeDialog } from "./habilidades/conceder-habilidade-dialog";
import { HabilidadeCompleta } from "./habilidades/habilidade-completa";
import { fraseDoImpacto } from "./integracoes/integracao-menu";
import { contarProblemas } from "./lista-de-problemas";
import { ENTRADA_DO_MODELO_LABEL, MARCADOR_DA_REFERENCIA_LABEL, RESULTADO_DO_PASSO_LABEL } from "./rotulos";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

/** A busca do endereço: o editor de Automação abre a aba pelo `?aba=`. */
const nav = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia",
  useSearchParams: () => new URLSearchParams(nav.query),
}));

let state: DataState;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) }) as Response),
  );
  // O Construtor e a ficha do Agente medem o que rola; o jsdom não tem o observador.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  window.sessionStorage.clear();
  nav.query = "";
  state = buildSeed();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

const PROPRIETARIO = "mem_thiago";

async function montar(filho: ReactNode, memberId = PROPRIETARIO) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          <Suspense fallback="carregando">{filho}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const PLURAL_DE_MAQUINA = /\((?:s|es|is|ns|ões|ais)\)/;

// ── O que a tela escreve longe do React ─────────────────────────────────────────────────────────

describe("o resumo do Gatilho conta pela Base", () => {
  const agendado = (frequency: NonNullable<AutomationTrigger["schedule"]>["frequency"], interval: number, time?: string): AutomationTrigger => ({
    kind: "agendamento",
    schedule: { frequency, interval, ...(time ? { time } : {}) },
  });

  it("a unidade concorda com o intervalo (era \"a cada 1 dias\") e o número sai em pt-BR", () => {
    expect(resumoDoGatilho(agendado("dias", 1))).toBe("a cada 1 dia");
    expect(resumoDoGatilho(agendado("dias", 2))).toBe("a cada 2 dias");
    expect(resumoDoGatilho(agendado("meses", 1))).toBe("a cada 1 mês");
    expect(resumoDoGatilho(agendado("horas", 1))).toBe("a cada 1 hora");
    expect(resumoDoGatilho(agendado("minutos", 1500, "09:00"))).toBe("a cada 1.500 minutos às 09:00");
  });

  it("a distância do vencimento: 1 dia, 3 dias, antes e depois", () => {
    const temporal = (dias: number): AutomationTrigger => ({ kind: "condicaoTemporal", temporalPredicate: JSON.stringify({ dueDateOffsetDays: dias }) });
    expect(resumoDoGatilho(temporal(-1))).toBe("1 dia antes do vencimento");
    expect(resumoDoGatilho(temporal(-3))).toBe("3 dias antes do vencimento");
    expect(resumoDoGatilho(temporal(1))).toBe("1 dia depois do vencimento");
    expect(resumoDoGatilho(temporal(0))).toBe("no dia do vencimento");
  });
});

describe("contagens e números escritos pela IA", () => {
  it("o contador de problemas: só 1 é singular, o zero vai no plural e o milhar tem ponto", () => {
    expect(contarProblemas(1)).toBe("1 problema");
    expect(contarProblemas(0)).toBe("0 problemas");
    expect(contarProblemas(1234)).toBe("1.234 problemas");
  });

  it("o impacto de desconectar uma Integração concorda em cada parte", () => {
    const impacto = { ferramentas: [{ id: "t1", name: "Ler ERP" }], habilidades: 2, fontes: [] } as unknown as ImpactoDaIntegracao;
    expect(fraseDoImpacto(impacto)).toBe("1 Ferramenta fica inoperante; 2 Habilidades ficam indisponíveis; 0 Fontes de Conhecimento com erro.");
  });

  it("o tamanho do arquivo sai com a vírgula e o ponto do pt-BR (o toFixed escrevia \"1.5 MB\")", () => {
    expect(tamanhoDoArquivo(1023)).toBe("1.023 B");
    expect(tamanhoDoArquivo(512 * 1024)).toBe("512 KB");
    expect(tamanhoDoArquivo(1.5 * 1024 * 1024)).toBe("1,5 MB");
    expect(tamanhoDoArquivo(3 * 1024 * 1024)).toBe("3,0 MB");
  });

  it("o código do domínio vira palavra com acento", () => {
    expect(RESULTADO_DO_PASSO_LABEL.concluido).toBe("concluído");
    expect(REPRESENTACAO_LABEL.transcricao).toBe("transcrição");
    expect(REPRESENTACAO_LABEL.extracao).toBe("extração");
  });
});

// ── As telas ──────────────────────────────────────────────────────────────────────────────────

describe("o cabeçalho das Aprovações concorda com o número", () => {
  /** Decide todas as Solicitações do seed e deixa pendentes `n` cópias da de Execução de Agente. */
  function pendentes(n: number): void {
    const modelo = state.approvals.find((aprovacao) => aprovacao.origin.kind === "agentExecution");
    if (!modelo) throw new Error("o seed mudou: falta uma Solicitação de Execução de Agente");
    const decididas = state.approvals.map((aprovacao) => ({ ...aprovacao, decision: aprovacao.decision ?? ("aprovada" as const), decidedAt: aprovacao.decidedAt ?? "2026-01-01T00:00:00.000Z" }));
    const copias = Array.from({ length: n }, (_, i) => ({ ...modelo, id: `apr_u064_${i}`, decision: undefined, decidedAt: undefined }));
    state.approvals = [...decididas, ...copias];
    expect(aprovacoesPendentes(state, PROPRIETARIO)).toHaveLength(n);
  }

  it("uma pendente é \"1 pendente\"", async () => {
    pendentes(1);
    await montar(<AprovacoesPage />);
    expect(screen.getByText(/· 1 pendente$/)).toBeTruthy();
  });

  it("duas são \"2 pendentes\"; sem nenhuma, \"0 pendentes\"", async () => {
    pendentes(2);
    await montar(<AprovacoesPage />);
    expect(screen.getByText(/· 2 pendentes$/)).toBeTruthy();
    cleanup();
    pendentes(0);
    await montar(<AprovacoesPage />);
    expect(screen.getByText(/0 para você · 0 pendentes$/)).toBeTruthy();
  });

  it("o cartão da Solicitação de pagamento não escreve travessão nem \"anexo(s)\"", async () => {
    // Uma Solicitação de pagamento pendente, numa Tarefa comum (sem os Campos do Financeiro: o resumo vem vazio).
    const tarefa = state.tasks.find((t) => t.attachments.length === 0);
    if (!tarefa) throw new Error("o seed mudou: falta uma Tarefa sem anexo");
    state.approvals.push({
      id: "apr_u064_pagamento",
      origin: { kind: "processTask", taskId: tarefa.id, processStep: "pagamento", threadCommentId: "cmt_u064" },
      requestedBy: { kind: "system", id: "sistema" },
      reason: "processo",
      object: { toolId: "", input: "", targetResourceType: "task", targetResourceId: tarefa.id, effectClass: "escritaIrreversivel" },
      approverMemberId: PROPRIETARIO,
      createdAt: tarefa.createdAt,
    });
    await montar(<AprovacoesPage />);
    expect(screen.getByText("Solicitação de pagamento")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver anexos" })).toBeTruthy();
    // O zero vai no plural; o dado que falta é palavra.
    expect(screen.getByText(/^0 anexos ·/)).toBeTruthy();
    expect(screen.getByText("Centro de Custo: não informado")).toBeTruthy();
    // O Valor fica sozinho no canto do cartão: leva o substantivo e diz "não informado", como os diálogos que o cartão abre.
    expect(screen.getByText("Valor não informado")).toBeTruthy();
    expect(screen.queryByText("Sem valor")).toBeNull();
    const texto = document.body.textContent ?? "";
    expect(texto).not.toContain("—");
    expect(texto).not.toMatch(PLURAL_DE_MAQUINA);
  });
});

describe("a Execução diz o código do domínio por extenso", () => {
  const referencia = (fragmentos: number, marker?: KnowledgeReference["marker"]): KnowledgeReference => ({
    documentId: `doc_${fragmentos}`,
    documentTitle: `Documento com ${fragmentos}`,
    version: 1,
    fragmentIds: Array.from({ length: fragmentos }, (_, i) => `frag_${i}`),
    collectionId: "col_1",
    collectionName: "Playbooks",
    ...(marker ? { marker } : {}),
  });

  /** A exe_3 do seed com os códigos do domínio que a tela traduz; `extra` troca o que o caso pede. */
  function prepararExe3(extra: Record<string, unknown> = {}): void {
    const exe = state.agentExecutions.find((e) => e.id === "exe_3");
    if (!exe) throw new Error("o seed mudou: falta exe_3");
    // A mãe da Cadeia é uma Execução de Automação (o seed não traz nenhuma).
    state.automationExecutions = [{ id: "aexe_1", automationId: state.automations[0]?.id ?? "aut", chain: { depth: 0, visitedAgentIds: [], visitedAutomationObjects: [] } } as unknown as AutomationExecution];
    Object.assign(exe, {
      effectiveAutonomy: "autonomo",
      steps: exe.steps.map((s) => ({ ...s, result: "concluido" })),
      knowledgeReferences: [referencia(1), referencia(2)],
      terminationReason: "Modelo inexistente (RN-AGE-08)",
      ...extra,
    });
  }

  /** O valor de uma linha "rótulo → valor" da ficha (`RecordRow`). */
  const valorDaLinha = (rotulo: string): string => screen.getByText(rotulo, { selector: "dt" }).nextElementSibling?.textContent ?? "";

  it("autonomia, resultado do Passo, elo da Cadeia e Fragmentos, sem plural de máquina", async () => {
    prepararExe3();
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getAllByText("autônomo").length).toBeGreaterThan(0);
    expect(screen.getByText(/autonomia efetiva: autônomo/)).toBeTruthy();
    expect(screen.getByText("concluído")).toBeTruthy();
    expect(screen.getByText("Automação", { selector: "span.app-xs" })).toBeTruthy();
    expect(screen.getByText(/v1 · 1 Fragmento ·/)).toBeTruthy();
    expect(screen.getByText(/v1 · 2 Fragmentos ·/)).toBeTruthy();
    const texto = document.body.textContent ?? "";
    expect(texto).not.toMatch(PLURAL_DE_MAQUINA);
    expect(texto).not.toContain("autonomo");
    expect(texto).not.toContain("concluido");
  });

  it("o motivo do término sai sem o código da regra e com um ponto só", async () => {
    prepararExe3();
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getByText("Esta Execução terminou e não muda mais. Motivo: Modelo inexistente.")).toBeTruthy();
    cleanup();
    state = buildSeed();
    const exe = state.agentExecutions.find((e) => e.id === "exe_3");
    Object.assign(exe ?? {}, { terminationReason: "Cancelada pelo Membro." });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getByText("Esta Execução terminou e não muda mais. Motivo: Cancelada pelo Membro.")).toBeTruthy();
  });

  it("o marcador da Referência de Conhecimento sai por extenso, não o código do domínio", async () => {
    prepararExe3({ knowledgeReferences: [referencia(1, "documentoNaLixeira"), referencia(2, "semPermissao"), referencia(3, "versaoEliminadaPorRetencao")] });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getByText("Documento na lixeira")).toBeTruthy();
    expect(screen.getByText("sem permissão")).toBeTruthy();
    expect(screen.getByText("Versão eliminada pela retenção")).toBeTruthy();
    const texto = document.body.textContent ?? "";
    for (const codigo of ["documentoNaLixeira", "semPermissao", "versaoEliminadaPorRetencao"]) expect(texto).not.toContain(codigo);
  });

  it("o Modelo que não existe mais é frase, nunca o id; o padrão indisponível também", async () => {
    prepararExe3({ modelId: "mdl_que_saiu" });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(valorDaLinha("Modelo")).toBe("não existe mais");
    expect(document.body.textContent ?? "").not.toContain("mdl_que_saiu");
    cleanup();
    // Sem Modelo em uso, a Execução guarda "padraoDaPlataforma" (`operations/ia/agentes.ts`).
    state = buildSeed();
    prepararExe3({ modelId: "padraoDaPlataforma", terminationReason: "Modelo padrão da plataforma indisponível (RN-AGE-08)" });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(valorDaLinha("Modelo")).toBe("o padrão da plataforma");
    expect(document.body.textContent ?? "").not.toContain("padraoDaPlataforma");
    expect(screen.getByText("Esta Execução terminou e não muda mais. Motivo: Modelo padrão da plataforma indisponível.")).toBeTruthy();
  });

  it("um Modelo do catálogo aparece pelo nome", async () => {
    prepararExe3({ modelId: "mdl_rapido" });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(valorDaLinha("Modelo")).toBe("Modelo rápido");
  });

  it("Fechamento · Frente D (portão): a Saída de um Ensaio é frase do domínio e sai sem o plural de máquina; a de uma Execução de verdade fica como o Agente escreveu", async () => {
    // O seed traz o Ensaio com a frase de `operations/ia/agentes.ts`: "3 passo(s), 1 escrita(s) simulada(s)".
    const ensaio = state.agentExecutions.find((e) => e.id === "exe_ensaio_1");
    if (!ensaio?.rehearsal) throw new Error("o seed mudou: falta o Ensaio exe_ensaio_1");
    expect(ensaio.output).toMatch(PLURAL_DE_MAQUINA);
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_ensaio_1" })} />);
    expect(screen.getByText("Ensaio concluído: 3 passos, 1 escrita simulada.")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toMatch(PLURAL_DE_MAQUINA);
    cleanup();

    // O texto livre do Agente não passa pelo filtro: o que parece código ou plural é dele.
    state = buildSeed();
    prepararExe3({ output: "Resumo da reunião (B12): 2 item(ns) pendentes." });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getByText("Resumo da reunião (B12): 2 item(ns) pendentes.")).toBeTruthy();
  });

  it("Terceira passada · P3-1 (U-138): Quem agiu, Composição do Contexto e Custo dizem o efeito, sem a língua da especificação", async () => {
    const SEM_ESPECIFICACAO = ["interseção", "delegante", "efêmero", "nunca do Agente", "guardado em conteúdo"];
    const semEspecificacao = () => {
      const texto = document.body.textContent ?? "";
      for (const termo of SEM_ESPECIFICACAO) expect(texto, termo).not.toContain(termo);
    };

    // exe_2: em nome de um Membro.
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_2" })} />);
    expect(screen.getByText("O Agente só pôde fazer o que ele e este Membro têm permissão para fazer.")).toBeTruthy();
    expect(screen.getByText("A Execução guarda só o que o Agente leu (as referências), nunca o conteúdo lido.")).toBeTruthy();
    expect(screen.getByText("Estes números são só desta Execução.")).toBeTruthy();
    semEspecificacao();
    cleanup();

    // exe_1: ninguém delegou (a Caixa de Entrada invocou, sem delegante).
    state = buildSeed();
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_1" })} />);
    expect(screen.getByText("Ninguém delegou: o Agente agiu só com as próprias permissões.")).toBeTruthy();
    semEspecificacao();
    cleanup();

    // exe_3: em nome de uma Automação, que não entra na conta. "Ninguém delegou" desmentiria o "Em nome de" acima.
    state = buildSeed();
    prepararExe3();
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getByText("Em nome de")).toBeTruthy();
    // "As próprias permissões": um segundo "dele" depois de "em nome dele" se leria como as permissões do Membro.
    expect(screen.getByText("Só um Membro limita o que o Agente faz em nome dele: aqui, o Agente agiu só com as próprias permissões.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("permissões dele");
    expect(screen.queryByText(/^Ninguém delegou/)).toBeNull();
    semEspecificacao();
  });
});

describe("a ficha do Agente não mostra o id do Modelo", () => {
  it("a Versão corrente com um Modelo que saiu do catálogo diz \"não existe mais\"", async () => {
    const agente = state.agents.find((a) => a.id === "agt_sdr");
    const corrente = agente ? versaoCorrenteDoAgente(agente) : undefined;
    if (!corrente) throw new Error("o seed mudou: falta a Versão do agt_sdr");
    Object.assign(corrente, { modelId: "mdl_que_saiu" });
    await montar(<AgenteCompleto agentId="agt_sdr" />);
    expect(screen.getByText("Modelo", { selector: "dt" }).nextElementSibling?.textContent).toBe("não existe mais");
    expect(document.body.textContent ?? "").not.toContain("mdl_que_saiu");
  });
});

describe("Fechamento · Frente D (portão): o Proprietário que o estado não conhece", () => {
  it("na ficha do Agente e no editor de Automação diz «Membro não encontrado», a frase única do id que não se resolve", async () => {
    const agente = state.agents.find((a) => a.id === "agt_sdr");
    if (!agente) throw new Error("o seed mudou: falta o agt_sdr");
    Object.assign(agente, { ownerMemberId: "mem_que_nao_existe" });
    await montar(<AgenteCompleto agentId="agt_sdr" />);
    expect(screen.getByText("Proprietário", { selector: "dt" }).nextElementSibling?.textContent).toBe("Membro não encontrado");
    expect(document.body.textContent ?? "").not.toContain("não informado");
    cleanup();

    state = buildSeed();
    const automacao = state.automations.find((a) => a.id === "aut_revisao");
    if (!automacao) throw new Error("o seed mudou: falta a aut_revisao");
    Object.assign(automacao, { ownerMemberId: "mem_que_nao_existe" });
    await montar(<EditorDeAutomacao automationId="aut_revisao" />);
    expect(screen.getByText("· Proprietário: Membro não encontrado")).toBeTruthy();
    expect(document.body.textContent ?? "").not.toContain("Proprietário: não informado");
    // O painel Atributos repete o Proprietário numa linha "rótulo: valor": a mesma frase.
    const linhas = screen.getAllByText("Proprietário", { selector: "dt" });
    expect(linhas.length).toBeGreaterThan(0);
    for (const termo of linhas) expect(termo.nextElementSibling?.textContent).toBe("Membro não encontrado");
  });
});

// ── Os Modelos e o Chat ─────────────────────────────────────────────────────────────────────────

/** Um Modelo que lê áudio e vídeo: o domínio escreve "audio" e "video", sem acento. */
const MODELO_DE_VOZ: Model = {
  id: "mdl_u064_voz",
  name: "Modelo de voz",
  capabilities: { inputs: ["texto", "audio", "video"], outputs: ["texto", "audio"] },
  discontinued: false,
};

describe("o que um Modelo lê sai com acento", () => {
  it("cada Entrada do domínio tem a palavra da tela, e todo marcador da Referência também", () => {
    expect(ENTRADA_DO_MODELO_LABEL.audio).toBe("áudio");
    expect(ENTRADA_DO_MODELO_LABEL.video).toBe("vídeo");
    expect(ENTRADA_DO_MODELO_LABEL.documento).toBe("documento");
    expect(MARCADOR_DA_REFERENCIA_LABEL.documentoEliminado).toBe("Documento eliminado");
    expect(MARCADOR_DA_REFERENCIA_LABEL.fragmentoRegenerado).toBe("Fragmento regenerado");
  });

  it("no Construtor de Agentes, a dica de cada Modelo diz as Entradas em palavras (era \"audio, video\")", async () => {
    // Uma lista nova: o catálogo do seed é uma constante do domínio, compartilhada entre os testes.
    Object.assign(state, { models: [...state.models, MODELO_DE_VOZ] });
    await montar(<AgentBuilder />);
    fireEvent.click(screen.getByRole("button", { name: "Expandir Modelo" }));
    expect(screen.getByText("Entradas: texto, áudio, vídeo")).toBeTruthy();
    expect(screen.getByText("Entradas: texto, imagem, documento")).toBeTruthy();
    expect(screen.queryByText("Entradas: texto, audio, video")).toBeNull();
  });

  it("no compositor do Chat, o Modelo diz o que lê com acento", async () => {
    Object.assign(state, { models: [...state.models, MODELO_DE_VOZ] });
    await montar(<Compositor ajustes={{ folderId: "", skillId: "", modelId: MODELO_DE_VOZ.id, agentId: "" }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Modelo: Modelo de voz" }));
    });
    expect(screen.getByText("Lê texto, áudio e vídeo. Neste Chat, por enquanto, só texto.")).toBeTruthy();
  });
});

/** O compositor com os ajustes padrão; o caso troca o que precisa. */
function Compositor({
  ajustes = { folderId: "", skillId: "", modelId: "", agentId: "" },
  aoLargura = () => undefined,
}: {
  readonly ajustes?: { readonly folderId: string; readonly skillId: string; readonly modelId: string; readonly agentId: string };
  readonly aoLargura?: (largura: "estreita" | "larga") => void;
}) {
  return (
    <CompositorDoChat
      id="campo"
      rotulo="Escrever na Sessão"
      tamanho="rodape"
      valor=""
      aoMudar={() => undefined}
      placeholder="Escreva"
      aoEnviar={() => undefined}
      rotuloDoEnvio="Enviar"
      ajustes={ajustes}
      aoAjustar={() => undefined}
      aoAncorar={() => undefined}
      aoTirarAncora={() => undefined}
      aoNovaPasta={() => undefined}
      largura="estreita"
      aoLargura={aoLargura}
    />
  );
}

describe("a largura do Chat: o nome do item se explica sozinho", () => {
  it("\"Mais opções\" tem \"Chat estreito\" e \"Chat largo\", porque o título da seção não é lido", async () => {
    const aoLargura = vi.fn();
    await montar(<Compositor aoLargura={aoLargura} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mais opções" }));
    });
    // O título "Largura do Chat" fica fora da árvore de acessibilidade: o leitor de tela só ouve o item.
    expect(screen.getByText("Largura do Chat").getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("menuitemradio", { name: "Chat estreito" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("menuitemradio", { name: "Chat largo" }).getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByRole("menuitemradio", { name: "Estreita" })).toBeNull();
    expect(screen.queryByRole("menuitemradio", { name: "Larga" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Chat largo" }));
    expect(aoLargura).toHaveBeenCalledWith("larga");
  });
});

// ── O texto que o domínio GRAVA e a tela lê direto ──────────────────────────────────────────────

describe("a saída do Passo de uma Automação sai sem o código da regra", () => {
  it("a recusa da operação, gravada no Passo, chega à aba Execuções limpa (texto e title)", async () => {
    const SAIDA = "Sincronize o Grupo antes de qualquer Ferramenta externa (RN-ATV-08).";
    const execucao: AutomationExecution = {
      id: "aexe_u064",
      workspaceId: state.workspace.id,
      automationId: "aut_revisao",
      automationVersion: 1,
      state: "falhou",
      triggerKind: "manual",
      invokedBy: { kind: "member", id: PROPRIETARIO },
      chain: { depth: 0, visitedAgentIds: [], visitedAutomationObjects: [] },
      steps: [{ index: 0, kind: "ferramenta", toolId: "grupo.enviarMensagem", result: "falhou", output: SAIDA, at: "2026-11-20T10:00:00.000Z" }],
      childAgentExecutionIds: [],
      cost: { modelUnits: 0, toolCalls: 1, childExecutions: 0, durationMs: 200 },
      startedAt: "2026-11-20T10:00:00.000Z",
      endedAt: "2026-11-20T10:00:01.000Z",
    };
    state.automationExecutions = [execucao];
    nav.query = "aba=execucoes";
    await montar(<EditorDeAutomacao automationId="aut_revisao" />);
    const saida = screen.getByText("Sincronize o Grupo antes de qualquer Ferramenta externa.");
    expect(saida.getAttribute("title")).toBe("Sincronize o Grupo antes de qualquer Ferramenta externa.");
    expect(document.body.textContent ?? "").not.toContain("RN-ATV-08");
  });
});

describe("o Conhecimento consultado na Sessão do Chat nunca aparece pelo id", () => {
  beforeEach(() => {
    // O jsdom não rola: o fio desce até a Mensagem mais nova por `scrollIntoView`.
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("o Documento que saiu do estado aparece pelo título que a Referência guardou", async () => {
    // A cht_2 do seed cita o "Playbook de qualificação" (doc_9); sem ele no estado, a tela escrevia "doc_9".
    state.documents = state.documents.filter((d) => d.id !== "doc_9");
    await montar(<SessaoPage params={Promise.resolve({ sessao: "cht_2" })} />);
    expect(screen.getAllByRole("link", { name: "Playbook de qualificação" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "doc_9" })).toBeNull();
  });
});

// ── Terceira passada · P3-1 (U-138): o que sobrou da língua da especificação ───────────────────────────────────

describe("Terceira passada · P3-1 (U-138): a IA diz o efeito, não a regra", () => {
  it("o compositor: o Modelo do Agente diz «<Agente> usa <Modelo>.», sem o «O que» sem artigo", async () => {
    Object.assign(state, { models: [...state.models, MODELO_DE_VOZ] });
    await montar(<Compositor ajustes={{ folderId: "", skillId: "", modelId: MODELO_DE_VOZ.id, agentId: "" }} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Modelo: Modelo de voz" }));
    });
    // O Agente que responde sem escolha é o padrão do Espaço; o Modelo é o da Versão corrente dele.
    const agente = state.agents.find((a) => a.id === state.workspace.defaultAgentId);
    const versao = agente ? versaoCorrenteDoAgente(agente) : undefined;
    if (!agente || !versao) throw new Error("o seed mudou: falta o Agente padrão com Versão");
    const modelo = versao.modelId === "padraoDaPlataforma" ? "o Modelo padrão da plataforma" : state.models.find((m) => m.id === versao.modelId)?.name;
    expect(modelo, "o Modelo do Agente padrão").toBeDefined();
    const item = screen.getByRole("menuitemradio", { name: /^Modelo do Agente/ });
    expect(item.textContent).toContain(`${agente.name} usa ${modelo}.`);
    expect(item.textContent).not.toContain("O que");
  });

  it("a ficha do Agente: a Configuração diz o que o Papel faz, e o vazio do Conhecimento diz o que fazer, sem «Concessão»", async () => {
    const agente = state.agents.find((a) => a.id === "agt_sdr");
    const corrente = agente ? versaoCorrenteDoAgente(agente) : undefined;
    if (!agente || !corrente) throw new Error("o seed mudou: falta o agt_sdr com Versão");
    // Sem Coleção nenhuma: nem acesso concedido nem base declarada no Construtor.
    state.collectionGrants = state.collectionGrants.filter((g) => g.agentId !== agente.id);
    Object.assign(corrente, { knowledgeSources: [] });
    await montar(<AgenteCompleto agentId="agt_sdr" />);
    expect(
      screen.getByText("O Papel limita o que o Agente alcança. Todo Agente nasce Convidado: só vê aquilo a que receber acesso e nunca herda o acesso do Proprietário."),
    ).toBeTruthy();
    expect(screen.getByText("Dê acesso a uma Coleção para o Agente consultar os Documentos dela.")).toBeTruthy();
    expect(screen.queryByText(/Sem Concessão/)).toBeNull();
  });

  it("a ficha da Habilidade: o painel se chama «Agentes com esta Habilidade»", async () => {
    await montar(<HabilidadeCompleta skillId="skl_qualificar" />);
    expect(screen.getAllByText("Agentes com esta Habilidade").length).toBeGreaterThan(0);
    expect(screen.queryByText("Agentes com Concessão")).toBeNull();
  });

  it("Conceder uma Habilidade: a ajuda da Versão diz o efeito para o Agente, sem «Concessão» (que fica no título e no ⋯)", async () => {
    await montar(<ConcederHabilidadeDialog skillId="skl_qualificar" open onClose={() => undefined} onDone={() => undefined} />);
    expect(screen.getByText("Seguir a corrente usa sempre a Versão publicada mais nova; fixar mantém o Agente numa Versão publicada.")).toBeTruthy();
    expect(screen.queryByText(/prende a Concessão/)).toBeNull();
  });
});
