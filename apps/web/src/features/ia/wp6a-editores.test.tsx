// @vitest-environment jsdom
/**
 * WP6a (U-130, U-154, U-163, U-138, U-160, U-232, U-243, U-155) — as fichas e os
 * editores da IA montados de verdade, sobre o seed:
 *
 *  - Automação, Habilidade, Agente e Coleção: UMA ação sólida, a do estado
 *    ("Publicar vN", "Criar rascunho a partir da vN", "Restaurar", "Ativar",
 *    "Ensaiar", a da aba), e a Validação sem botão de publicar ao lado; Arquivar
 *    no fim do ⋯, como destrutiva, nos dois lugares;
 *  - a Habilidade com o rascunho editado e não gravado não publica;
 *  - as recusas do domínio na tela sem o código da regra (a Habilidade da
 *    plataforma, a Integração para quem não administra, o Agente que não ativa);
 *  - o Documento: Esc no Metadado não grava, e o Enter não tira o foco;
 *  - Personalizar com um h1 só e as seções como links;
 *  - o Chat: um aviso de prévia à vista, a região viva fora da lista, e o
 *    "Copiar Mensagem" que responde no próprio botão;
 *  - a Execução: a faixa só com motivo, e "Quem pediu" com o link;
 *  - a Âncora: "Mostrando N de M" e "Carregando…" em vez de um vazio falso;
 *  - o compositor do Chat: o nome do Agente uma vez só.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import ExecucaoPage from "@/app/(shell)/ia/execucoes/[execucao]/page";
import SessaoPage from "@/app/(shell)/ia/chat/[sessao]/page";
import { AgenteCompleto } from "./agentes/agente-completo";
import { useDialogoDeAncora } from "./ancora-do-chat";
import { EditorDeAutomacao } from "./automacoes/editor-de-automacao";
import { CompositorDoChat } from "./compositor-do-chat";
import { ColecaoCompleta } from "./conhecimento/colecao-completa";
import { DocumentoCompleto } from "./conhecimento/documento-completo";
import { HabilidadeCompleta } from "./habilidades/habilidade-completa";
import { PersonalizarShell } from "./personalizar/personalizar-shell";
import { ConectoresCatalogo, HabilidadesCatalogo } from "./personalizar/secoes-catalogo";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

const nav = vi.hoisted(() => ({ query: "", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia",
  useSearchParams: () => new URLSearchParams(nav.query),
}));

let state: DataState;
let gravados: PedidoDeGravacao[];
/** O `fetch` da api falsa: por padrão, 404 para tudo. */
let responder: (caminho: string) => Promise<Response>;

const naoEncontrado = async (): Promise<Response> => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) }) as Response;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  responder = naoEncontrado;
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => responder(String(url).replace("http://api", ""))),
  );
  nav.query = "";
  nav.replace.mockReset();
  nav.replace.mockImplementation((href: string) => {
    nav.query = href.includes("?") ? href.slice(href.indexOf("?") + 1) : "";
  });
  nav.push.mockReset();
  state = buildSeed();
  gravados = [];
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      gravados.push(pedido);
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

/** O Proprietário do Espaço no seed: administra Automação, Habilidade, Agente e Coleção. */
const PROPRIETARIO = "mem_thiago";
/** Uma Membro sem papel de administração: não conecta nem desconecta Integração. */
const MEMBRO_COMUM = "mem_julia";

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

const chamadas = (): string[] => gravados.flatMap((p) => p.chamadas.map((c) => c.nome));
const desligado = (botao: HTMLElement): boolean => botao.getAttribute("aria-disabled") === "true" || botao.hasAttribute("disabled");

/** Os botões sólidos à vista (o ⋯ fechado não tem item nenhum no DOM). */
const solidos = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(".btn.btn-solido"));
/** Os sólidos que dá para usar agora: o destaque é do que se pode fazer. */
const ligados = (): (string | null)[] => solidos().filter((b) => !desligado(b)).map((b) => b.textContent);

/** Um código interno de regra em qualquer texto ou `title` da tela. */
const CODIGO = /\((?:RN|INV|DO)-[A-Z]+-\d+|\(B\d{1,3}\)|\(C\d{2,3}\)/;
function semCodigoNaTela(): void {
  expect(document.body.textContent ?? "").not.toMatch(CODIGO);
  for (const el of Array.from(document.querySelectorAll("[title]"))) expect(el.getAttribute("title") ?? "").not.toMatch(CODIGO);
}

async function abrirMenu(nome: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nome }));
  });
}

// ── Automação ───────────────────────────────────────────────────────────────────────────────────

describe("Editor de Automação: uma ação sólida por estado (U-130)", () => {
  const automacao = (id: string) => {
    const a = state.automations.find((x) => x.id === id);
    if (!a) throw new Error(`o seed mudou: falta ${id}`);
    return a;
  };

  it("com rascunho, a sólida é “Publicar v1”, e a Validação não tem botão de publicar", async () => {
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Publicar v1"]);
    expect(screen.getAllByRole("button", { name: /^Publicar/ })).toHaveLength(1);
    const validacao = screen.getByRole("heading", { name: /Validação/ }).closest("section") as HTMLElement;
    expect(within(validacao).queryAllByRole("button", { name: /Publicar/ })).toHaveLength(0);
  });

  it("publicada e sem rascunho, a sólida é “Criar rascunho a partir da v1”", async () => {
    await montar(<EditorDeAutomacao automationId="aut_revisao" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Criar rascunho a partir da v1"]);
    expect(screen.queryAllByRole("button", { name: /^Publicar/ })).toHaveLength(0);
  });

  it("fora de uso, a sólida é “Restaurar”", async () => {
    automacao("aut_revisao").lifecycle = "arquivado";
    await montar(<EditorDeAutomacao automationId="aut_revisao" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Restaurar"]);
    semCodigoNaTela();
  });

  it("Arquivar fica no fim do ⋯, como destrutiva, como no cartão de Personalizar", async () => {
    await montar(<EditorDeAutomacao automationId="aut_revisao" />);
    await abrirMenu("Ações da Automação");
    const itens = screen.getAllByRole("menuitem");
    const arquivar = screen.getByRole("menuitem", { name: /^Arquivar…/ });
    expect(arquivar.getAttribute("data-destrutivo")).toBe("true");
    expect(itens.indexOf(arquivar)).toBeGreaterThan(itens.findIndex((i) => /Duplicar/.test(i.textContent ?? "")));
  });

  it("na aba Versões, o ⋯ da linha diz “Descartar rascunho…”, o mesmo rótulo do cabeçalho", async () => {
    nav.query = "aba=versoes";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    await abrirMenu("Ações");
    expect(screen.getByRole("menuitem", { name: /^Descartar rascunho…/ })).toBeTruthy();
  });
});

describe("Terceira passada · P3-9 (U-233): a Validação e o Publicar seguem o estado da Automação", () => {
  const automacao = (id: string) => {
    const a = state.automations.find((x) => x.id === id);
    if (!a) throw new Error(`o seed mudou: falta ${id}`);
    return a;
  };
  const validacao = (): HTMLElement => screen.getByRole("heading", { name: /Validação/ }).closest("section") as HTMLElement;
  const AVISO = "Nenhuma Ação desta Versão roda hoje: publicada, a Automação não faz nada acontecer.";

  // O rascunho de Lista do seed nasce sem Ação (a Validação diz "Adicione ao menos uma Ação."). Aqui ele ganha a Ação
  // "Criar Tarefa" das outras Automações do seed, com o id interno no `targetExpression`: sem problema nenhum e com uma
  // Ação que nenhum motor executa, como a Automação da auditoria (a Ação "Lembrar", que também não roda).
  beforeEach(() => {
    const rascunho = automacao("aut_lista_rascunho").versions[0];
    if (!rascunho) throw new Error("o seed mudou: aut_lista_rascunho sem Versão");
    rascunho.actions.push({ order: 0, kind: "escrita", toolId: "criar_tarefa", params: "Criar Tarefa de acompanhamento", targetExpression: "lst_funil_sdr" });
  });

  it("com rascunho e nenhuma Ação que rode, a manchete diz «Nenhum problema impede a publicação.» fora do verde, com o aviso embaixo; o cartão da Ação não mostra o id interno", async () => {
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    const manchete = within(validacao()).getByText("Nenhum problema impede a publicação.");
    expect(manchete.style.color).toBe("var(--texto-2)");
    expect(within(validacao()).getByText(AVISO)).toBeTruthy();
    expect(validacao().textContent).not.toContain("pode ser publicad");
    // A Ação "Criar Tarefa" do seed guarda "lst_funil_sdr": o cartão diz só que tem parâmetros.
    expect(screen.getByText("Com parâmetros avançados")).toBeTruthy();
    expect(document.body.textContent).not.toContain("lst_funil");
  });

  it("na lixeira, a manchete diz «Nenhum problema na v1.» no tom neutro, sem «pode ser publicado» nem «Corrigir»", async () => {
    automacao("aut_lista_rascunho").lifecycle = "naLixeira";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Restaurar"]);
    const manchete = within(validacao()).getByText("Nenhum problema na v1.");
    expect(manchete.style.color).toBe("var(--texto-2)");
    expect(validacao().textContent).not.toContain("pode ser publicad");
    expect(validacao().textContent).not.toContain("impede a publicação");
    expect(within(validacao()).queryAllByRole("button", { name: /Corrigir/ })).toHaveLength(0);
  });

  it("na lixeira, o “Publicar v1” do ⋯ da aba Versões fica desligado e diz para restaurar", async () => {
    automacao("aut_lista_rascunho").lifecycle = "naLixeira";
    nav.query = "aba=versoes";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    await abrirMenu("Ações");
    const publicar = screen.getByRole("menuitem", { name: /^Publicar v1/ });
    expect(desligado(publicar)).toBe(true);
    expect(publicar.getAttribute("title")).toBe("Restaure a Automação antes de publicar.");
  });

  it("com uma Ação que roda, o rascunho tem a manchete de sempre, em verde; na lixeira, «Nenhum problema na v1.» no tom neutro, mesmo sem aviso", async () => {
    const rascunho = automacao("aut_lista_rascunho").versions[0];
    if (!rascunho) throw new Error("o seed mudou: aut_lista_rascunho sem Versão");
    // "Comentar na Tarefa" roda no motor de Lista: sem problema nenhum e sem o aviso.
    rascunho.actions.splice(0, rascunho.actions.length, { order: 0, kind: "escrita", toolId: "tarefa.comentar", params: JSON.stringify({ template: "Bem-vindo, {{titulo}}" }) });
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    expect(within(validacao()).getByText("Nenhum problema: o rascunho pode ser publicado.").style.color).toBe("var(--sucesso)");
    expect(within(validacao()).queryByText(AVISO)).toBeNull();
    cleanup();
    automacao("aut_lista_rascunho").lifecycle = "naLixeira";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    expect(within(validacao()).getByText("Nenhum problema na v1.").style.color).toBe("var(--texto-2)");
    expect(within(validacao()).queryByText(AVISO)).toBeNull();
  });

  it("o “Corrigir” de um problema só aparece onde se edita: no rascunho em uso sim, na lixeira não", async () => {
    // Sem a Ação, a Validação aponta "Adicione ao menos uma Ação." no bloco das Ações.
    const rascunho = automacao("aut_lista_rascunho").versions[0];
    if (!rascunho) throw new Error("o seed mudou: aut_lista_rascunho sem Versão");
    rascunho.actions.length = 0;
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    expect(within(validacao()).getAllByRole("button", { name: /^Corrigir/ })).toHaveLength(1);
    cleanup();
    automacao("aut_lista_rascunho").lifecycle = "naLixeira";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    expect(within(validacao()).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(within(validacao()).queryAllByRole("button", { name: /^Corrigir/ })).toHaveLength(0);
  });

  it("arquivada, o “Publicar v1” do ⋯ também diz para restaurar; em rascunho, ele segue ligado", async () => {
    automacao("aut_lista_rascunho").lifecycle = "arquivado";
    nav.query = "aba=versoes";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    await abrirMenu("Ações");
    expect(screen.getByRole("menuitem", { name: /^Publicar v1/ }).getAttribute("title")).toBe("Restaure a Automação antes de publicar.");
    cleanup();
    automacao("aut_lista_rascunho").lifecycle = "rascunho";
    await montar(<EditorDeAutomacao automationId="aut_lista_rascunho" />);
    await abrirMenu("Ações");
    expect(desligado(screen.getByRole("menuitem", { name: /^Publicar v1/ }))).toBe(false);
  });
});

// ── Habilidade ──────────────────────────────────────────────────────────────────────────────────

describe("Habilidade: a sólida do estado e o rascunho sujo (U-130)", () => {
  const habilidade = (id: string) => {
    const s = state.skills.find((x) => x.id === id);
    if (!s) throw new Error(`o seed mudou: falta ${id}`);
    return s;
  };

  it("com rascunho, a sólida é “Publicar v1”; editar o rascunho sem gravar desliga o Publicar e diz por quê", async () => {
    await montar(<HabilidadeCompleta skillId="skl_agenda" />);
    // O "Gravar rascunho" do formulário é sólido, mas desligado enquanto não há o que gravar: uma ligada por vez.
    expect(solidos().map((b) => b.textContent)).toEqual(["Publicar v1", "Gravar rascunho"]);
    expect(ligados().length).toBeLessThanOrEqual(1);
    fireEvent.change(screen.getByLabelText(/^Instruções/), { target: { value: "Monte um plano de estudo de quatro semanas." } });
    const publicar = screen.getByRole("button", { name: "Publicar v1" });
    expect(desligado(publicar)).toBe(true);
    expect(publicar.getAttribute("title")).toBe("Grave o rascunho antes de publicar: há mudanças não gravadas.");
    expect(ligados()).toEqual(["Gravar rascunho"]);
    expect(screen.getAllByRole("button", { name: /^Publicar/ })).toHaveLength(1);
  });

  it("publicada e sem rascunho, a sólida é “Criar rascunho a partir da v1”; arquivada, “Restaurar”", async () => {
    await montar(<HabilidadeCompleta skillId="skl_qualificar" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Criar rascunho a partir da v1"]);
    cleanup();
    habilidade("skl_qualificar").lifecycle = "arquivado";
    await montar(<HabilidadeCompleta skillId="skl_qualificar" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Restaurar"]);
  });

  it("a da plataforma diz que não se edita, sem o código da regra na faixa, nos títulos nem no ⋯", async () => {
    await montar(<HabilidadeCompleta skillId="skl_triagem" />);
    expect(screen.getByText("Uma Habilidade da plataforma não é editada pelo Espaço de Trabalho: copie-a.")).toBeTruthy();
    await abrirMenu("Ações da Habilidade");
    semCodigoNaTela();
  });

  it("Arquivar fica no fim do ⋯, como destrutiva", async () => {
    await montar(<HabilidadeCompleta skillId="skl_qualificar" />);
    await abrirMenu("Ações da Habilidade");
    expect(screen.getByRole("menuitem", { name: /^Arquivar…/ }).getAttribute("data-destrutivo")).toBe("true");
  });
});

// ── Agente ──────────────────────────────────────────────────────────────────────────────────────

describe("Agente: a sólida do estado, com o motivo sem código (U-154, U-138)", () => {
  const agente = (id: string) => {
    const a = state.agents.find((x) => x.id === id);
    if (!a) throw new Error(`o seed mudou: falta ${id}`);
    return a;
  };

  it("ativo, a sólida é “Ensaiar”", async () => {
    await montar(<AgenteCompleto agentId="agt_sdr" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Ensaiar"]);
  });

  it("em rascunho sem objetivo, “Ativar” fica desligado dizendo o que falta, sem o código da regra", async () => {
    const a = agente("agt_onboarding");
    const versao = a.versions.at(-1);
    if (versao) Object.assign(versao, { objective: "" });
    await montar(<AgenteCompleto agentId="agt_onboarding" />);
    const ativar = screen.getByRole("button", { name: "Ativar" });
    expect(desligado(ativar)).toBe(true);
    expect(ativar.getAttribute("title")).toBe("Escreva o objetivo antes de ativar.");
    semCodigoNaTela();
  });

  it("arquivado com o nome tomado, “Desarquivar” diz para renomear, sem o código da regra", async () => {
    agente("agt_onboarding").lifecycle = "arquivado";
    agente("agt_sdr").name = "Assistente de onboarding";
    await montar(<AgenteCompleto agentId="agt_onboarding" />);
    const desarquivar = screen.getByRole("button", { name: "Desarquivar" });
    expect(desligado(desarquivar)).toBe(true);
    expect(desarquivar.getAttribute("title")).toBe("Já existe um Agente chamado “Assistente de onboarding”: renomeie antes de restaurar.");
  });
});

// ── Coleção ─────────────────────────────────────────────────────────────────────────────────────

describe("Coleção: a sólida da aba, e Restaurar fora de uso (U-163)", () => {
  const colecao = () => {
    const c = state.collections.find((x) => x.id === "col_comercial");
    if (!c) throw new Error("o seed mudou: falta col_comercial");
    return c;
  };

  it("cada aba tem a sua sólida, uma por vez", async () => {
    await montar(<ColecaoCompleta colecaoId="col_comercial" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Adicionar Documento"]);
    fireEvent.click(screen.getByRole("tab", { name: /^Fontes/ }));
    expect(solidos().map((b) => b.textContent)).toEqual(["Nova Fonte"]);
    fireEvent.click(screen.getByRole("tab", { name: /^Acesso/ }));
    expect(solidos().map((b) => b.textContent)).toEqual(["Dar acesso a um Agente"]);
  });

  it("arquivada, a sólida é “Restaurar”, e o ⋯ não repete o Restaurar", async () => {
    colecao().lifecycle = "arquivado";
    await montar(<ColecaoCompleta colecaoId="col_comercial" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Restaurar"]);
    await abrirMenu("Ações da Coleção");
    expect(screen.queryByRole("menuitem", { name: /^Restaurar/ })).toBeNull();
  });

  it("na lixeira, a sólida é “Restaurar da lixeira”", async () => {
    colecao().lifecycle = "naLixeira";
    await montar(<ColecaoCompleta colecaoId="col_comercial" />);
    expect(solidos().map((b) => b.textContent)).toEqual(["Restaurar da lixeira"]);
  });

  it("ativa, Arquivar fica no fim do ⋯, como destrutiva", async () => {
    await montar(<ColecaoCompleta colecaoId="col_comercial" />);
    await abrirMenu("Ações da Coleção");
    expect(screen.getByRole("menuitem", { name: /^Arquivar…/ }).getAttribute("data-destrutivo")).toBe("true");
  });
});

// ── Documento ───────────────────────────────────────────────────────────────────────────────────

describe("Documento: o Metadado que grava (C7)", () => {
  it("digitar nos Rótulos, Esc e sair não grava nada", async () => {
    await montar(<DocumentoCompleto documentId="doc_3" />);
    const rotulos = screen.getByLabelText(/^Rótulos/) as HTMLTextAreaElement;
    const antes = rotulos.value;
    rotulos.focus();
    fireEvent.change(rotulos, { target: { value: `${antes}, rascunho` } });
    fireEvent.keyDown(rotulos, { key: "Escape" });
    fireEvent.blur(rotulos);
    expect(rotulos.value).toBe(antes);
    expect(chamadas()).not.toContain("editarDocumento");
  });

  it("Enter grava e o foco fica no campo (o campo não remonta)", async () => {
    await montar(<DocumentoCompleto documentId="doc_3" />);
    const resumo = screen.getByLabelText(/^Resumo/) as HTMLTextAreaElement;
    resumo.focus();
    fireEvent.change(resumo, { target: { value: "Casos reais, com números." } });
    await act(async () => {
      fireEvent.keyDown(resumo, { key: "Enter" });
    });
    expect(chamadas()).toContain("editarDocumento");
    expect(screen.getByLabelText(/^Resumo/)).toBe(resumo);
    expect(document.activeElement).toBe(resumo);
    expect(resumo.value).toBe("Casos reais, com números.");
  });

  it("Terceira passada · P3-9 (U-237): Rótulos e Resumo quebram linha (um textarea de uma linha que cresce), com o valor inteiro à vista", async () => {
    const documento = state.documents.find((d) => d.id === "doc_3");
    if (!documento) throw new Error("o seed mudou: falta doc_3");
    const resumoLongo = "Casos reais de alunos que dobraram o faturamento em seis meses, com os números de antes e de depois de cada um.";
    Object.assign(documento, { metadata: { ...documento.metadata, labels: ["comercial", "casos de sucesso", "rótulo com nome comprido de propósito"], summary: resumoLongo } });
    await montar(<DocumentoCompleto documentId="doc_3" />);
    const rotulos = screen.getByLabelText(/^Rótulos/) as HTMLTextAreaElement;
    const resumo = screen.getByLabelText(/^Resumo/) as HTMLTextAreaElement;
    for (const campo of [rotulos, resumo]) {
      expect(campo.tagName).toBe("TEXTAREA");
      expect(campo.rows).toBe(1);
    }
    expect(rotulos.value).toBe("comercial, casos de sucesso, rótulo com nome comprido de propósito");
    expect(resumo.value).toBe(resumoLongo);
  });
});

describe("Terceira passada · P3-9 (r2-escritor-a-2-01): o Documento na lixeira explica a Versão nova pela lixeira, não como arquivado", () => {
  const documento = () => {
    const d = state.documents.find((x) => x.id === "doc_3");
    if (!d) throw new Error("o seed mudou: falta doc_3");
    return d;
  };

  it("na lixeira, o “Nova Versão” e o “Restaurar Versão…” do ⋯ dizem para restaurar o Documento da lixeira", async () => {
    documento().lifecycle = "naLixeira";
    await montar(<DocumentoCompleto documentId="doc_3" />);
    const novaVersao = screen.getByRole("button", { name: "Nova Versão" });
    expect(desligado(novaVersao)).toBe(true);
    expect(novaVersao.getAttribute("title")).toBe("Restaure o Documento da lixeira antes de criar uma Versão.");
    await abrirMenu("Ações");
    const restaurarVersao = screen.getByRole("menuitem", { name: /^Restaurar Versão…/ });
    expect(restaurarVersao.getAttribute("title")).toBe("Restaure o Documento da lixeira antes de criar uma Versão.");
    // O vizinho já falava da lixeira: os dois agora concordam.
    expect(screen.getByRole("menuitem", { name: /^Mover para outra Coleção/ }).getAttribute("title")).toBe("Restaure o Documento da lixeira antes de mover.");
    expect(document.body.textContent).not.toContain("Um Documento arquivado não recebe Versão nova.");
  });

  it("arquivado, continua “Um Documento arquivado não recebe Versão nova.”", async () => {
    documento().lifecycle = "arquivado";
    await montar(<DocumentoCompleto documentId="doc_3" />);
    expect(screen.getByRole("button", { name: "Nova Versão" }).getAttribute("title")).toBe("Um Documento arquivado não recebe Versão nova.");
  });
});

// ── Personalizar ────────────────────────────────────────────────────────────────────────────────

describe("Personalizar: um h1 só, e as seções como links (U-160)", () => {
  it("o título é o único h1, e a seção aberta é um link marcado", async () => {
    await montar(
      <PersonalizarShell secao="habilidades">
        <HabilidadesCatalogo />
      </PersonalizarShell>,
    );
    const titulos = screen.getAllByRole("heading", { level: 1 });
    expect(titulos).toHaveLength(1);
    expect(titulos[0]?.textContent).toBe("Personalizar");
    const secoes = within(screen.getByRole("navigation", { name: "Seções de Personalizar" })).getAllByRole("link");
    expect(secoes.length).toBeGreaterThan(3);
    expect(secoes.filter((s) => s.getAttribute("aria-current") === "page").map((s) => s.textContent)).toEqual(["Habilidades"]);
  });

  it("quem não administra vê o Desconectar desligado sem o código da regra", async () => {
    await montar(
      <PersonalizarShell secao="conectores">
        <ConectoresCatalogo />
      </PersonalizarShell>,
      MEMBRO_COMUM,
    );
    await abrirMenu("Ações de ERP financeiro");
    expect(screen.getByRole("menuitem", { name: /^Desconectar…/ }).getAttribute("aria-disabled")).toBe("true");
    semCodigoNaTela();
  });

  it("o Conectar de uma Integração fora do ar pede a mesma confirmação de Configurações › Integrações (PADRÕES §12), e o ⋯ não o repete", async () => {
    await montar(
      <PersonalizarShell secao="conectores">
        <ConectoresCatalogo />
      </PersonalizarShell>,
    );
    // Fechamento · Frente C: o "Conectar" mora no botão à vista do cartão. O ⋯ repetia o mesmo gesto ao lado e,
    // sem mais nada a oferecer, não existe na Integração fora do ar (a conectada segue com o "Desconectar…" no ⋯).
    expect(screen.queryByRole("button", { name: "Ações de Agenda (Google)" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Conectar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ações de ERP financeiro" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conectar Agenda (Google)" }));
    });
    const dialogo = screen.getByRole("alertdialog", { name: "Conectar “Agenda (Google)”?" });
    expect(within(dialogo).getByText(/A conta e a credencial do outro sistema não mudam por aqui/)).toBeTruthy();
    expect(within(dialogo).getByText(/^1 Ferramenta volta a operar;/)).toBeTruthy();
    // Antes de confirmar, nada foi gravado.
    expect(chamadas()).not.toContain("conectarIntegracao");
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Conectar" }));
    });
    expect(chamadas()).toContain("conectarIntegracao");
    // O aviso repete a frase do diálogo: uma frase só para o que volta a valer.
    expect(screen.getByText(/^Integração “Agenda \(Google\)” conectada: 1 Ferramenta volta a operar;/)).toBeTruthy();
  });
});

// ── Chat ────────────────────────────────────────────────────────────────────────────────────────

describe("A Sessão do Chat: um aviso de prévia, e copiar sem empurrar o fio (U-232, U-243)", () => {
  beforeEach(() => {
    // O jsdom não rola: o fio desce até a Mensagem mais nova por `scrollIntoView`.
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("à vista, um aviso só; a região viva fica fora da lista das Mensagens", async () => {
    await montar(<SessaoPage params={Promise.resolve({ sessao: "cht_2" })} />);
    expect(screen.getAllByText("Prévia: o Chat ainda não responde. O que você escreve fica guardado nesta Sessão.")).toHaveLength(1);
    const lista = screen.getByRole("list", { name: "Mensagens da Sessão" });
    expect(lista.querySelector('[role="status"]')).toBeNull();
    expect(Array.from(lista.children).every((filho) => filho.tagName === "LI" && !filho.hasAttribute("role"))).toBe(true);
    // As regiões vivas existem desde a chegada, fora da lista.
    expect(screen.getAllByRole("status", { hidden: true }).some((s) => !lista.contains(s))).toBe(true);
  });

  it("“Copiar Mensagem” responde no próprio botão, e nenhum Toast entra acima do fio", async () => {
    const escrever = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: escrever }, configurable: true });
    await montar(<SessaoPage params={Promise.resolve({ sessao: "cht_2" })} />);
    const [primeiro] = screen.getAllByRole("button", { name: "Copiar Mensagem" });
    // O visto dura `--dur-realce`, que no jsdom (sem folha de estilo) é 0: o `setTimeout` que o
    // desfaz corria com o fim do `act` assíncrono (que o React conclui por `setImmediate`) e às
    // vezes ganhava (uma vez em seis, sozinho). Preso, o visto fica até a conferência.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await act(async () => {
        fireEvent.click(primeiro as HTMLElement);
      });
      expect(escrever).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "Mensagem copiada" })).toBeTruthy();
      expect(document.querySelector(".aviso")).toBeNull();
    } finally {
      vi.useRealTimers();
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });
});

// ── Execução ────────────────────────────────────────────────────────────────────────────────────

describe("A Execução: a faixa só com motivo, e quem pediu com o caminho (U-155)", () => {
  it("terminada com motivo, a faixa diz o motivo", async () => {
    const execucao = state.agentExecutions.find((e) => e.id === "exe_3");
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_3" })} />);
    expect(screen.getByText(`Esta Execução terminou e não muda mais. Motivo: ${execucao?.terminationReason ?? ""}.`)).toBeTruthy();
  });

  it("terminada sem motivo, não há faixa; e “Quem pediu” leva à Automação que pediu", async () => {
    const execucao = state.agentExecutions.find((e) => e.id === "exe_1");
    if (!execucao) throw new Error("o seed mudou: falta exe_1");
    Object.assign(execucao, { invokedBy: { kind: "automation", id: "aut_boasvindas" } });
    await montar(<ExecucaoPage params={Promise.resolve({ execucao: "exe_1" })} />);
    expect(screen.queryByText(/Esta Execução terminou e não muda mais/)).toBeNull();
    const link = screen.getByRole("link", { name: "Boas-vindas na Fila Comercial" });
    expect(link.getAttribute("href")).toBe("/ia/automacoes/aut_boasvindas");
  });
});

// ── Âncora ──────────────────────────────────────────────────────────────────────────────────────

function HospedeDaAncora() {
  const { dialogo, abrir } = useDialogoDeAncora(() => undefined);
  return (
    <>
      <button type="button" onClick={() => abrir()}>
        Abrir a Âncora
      </button>
      {dialogo}
    </>
  );
}

async function escolherTipo(rotulo: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Abrir a Âncora" }));
  });
  fireEvent.click(screen.getByLabelText("Ancorar em"));
  await act(async () => {
    fireEvent.click(screen.getByRole("option", { name: rotulo }));
  });
}

/**
 * Fase 18 (D-18-05): a Tarefa da Âncora se procura no servidor (`GET /tarefas?q=`), nunca no store. O servidor falso
 * devolve `itens` e diz `total` (mais do que a página, quando é o caso).
 */
function servirTarefasDaAncora(itens: readonly Task[], total = itens.length): void {
  const resto = responder;
  responder = (caminho) =>
    caminho.startsWith("/tarefas?")
      ? Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, revisao: 1, itens, total }) } as Response)
      : resto(caminho);
}

/** Quantas vezes a tela foi ao servidor procurar Tarefa. */
const chamadasAoServidor = (): number => vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes("/tarefas?")).length;

async function buscarRegistro(termo: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText("Buscar registro"), { target: { value: termo } });
  });
}

describe("A Âncora: o que a lista mostra e o que ainda carrega", () => {
  it("com mais Tarefas do que cabem, diz “Mostrando N de M”", async () => {
    const base = state.tasks.find((t) => t.lifecycle === "ativo");
    if (!base) throw new Error("o seed mudou: falta uma Tarefa ativa");
    const extras = Array.from({ length: 30 }, (_, i): Task => ({ ...base, id: `tsk_wp6a_${i}`, title: `Tarefa extra ${i}` }));
    // O servidor acha 40 e entrega a primeira página de 30.
    servirTarefasDaAncora(extras, 40);
    await montar(<HospedeDaAncora />);
    await escolherTipo("Tarefa");
    await buscarRegistro("extra");
    await waitFor(() => expect(screen.getByText("Mostrando 30 de 40: busque para achar outro.")).toBeTruthy());
  });

  it("a Tarefa só se procura pelo nome, com 2 letras ao menos: antes disso o Registro diz como buscar, não que está vazio", async () => {
    await montar(<HospedeDaAncora />);
    await escolherTipo("Tarefa");
    fireEvent.click(screen.getByLabelText("Registro"));
    expect(within(screen.getByRole("listbox")).getByText("Busque a Tarefa pelo nome, com ao menos 2 letras.")).toBeTruthy();
    expect(screen.queryByText("Nenhum registro deste tipo.")).toBeNull();
  });

  it("enquanto a lista do CRM carrega, o Registro diz “Carregando…”, nunca “Nenhum registro deste tipo.”", async () => {
    responder = (caminho) => (caminho.startsWith("/negocios") ? new Promise<Response>(() => undefined) : naoEncontrado());
    await montar(<HospedeDaAncora />);
    await escolherTipo("Negócio");
    fireEvent.click(screen.getByLabelText("Registro"));
    expect(within(screen.getByRole("listbox")).getByText("Carregando…")).toBeTruthy();
    expect(screen.queryByText("Nenhum registro deste tipo.")).toBeNull();
  });

  it("Terceira passada · P3-1 (U-135): o Registro ocupa a linha inteira do diálogo, e o código e a Lista da Tarefa moram na caixa que quebra linha com o nome", async () => {
    // Do servidor, com o código e a Lista que a opção mostra: as Tarefas do seed que têm código.
    servirTarefasDaAncora(state.tasks.filter((t) => t.lifecycle === "ativo" && t.readableId).slice(0, 5));
    await montar(<HospedeDaAncora />);
    await escolherTipo("Tarefa");
    await buscarRegistro("ab");
    await waitFor(() => expect(chamadasAoServidor()).toBeGreaterThan(0));
    const registro = screen.getByLabelText("Registro");
    // As duas colunas do diálogo: o Registro numa fileira só dele (era a primeira coluna da segunda fileira).
    expect(registro.closest(".sm\\:col-span-2")).not.toBeNull();
    expect(screen.getByLabelText("Buscar registro").closest(".sm\\:col-span-2")).toBeNull();
    fireEvent.click(registro);
    const opcoes = await within(screen.getByRole("listbox")).findAllByRole("option");
    const comCodigo = opcoes.find((opcao) => /[A-Z]+-\d+ · /.test(opcao.textContent ?? ""));
    expect(comCodigo, "uma Tarefa com o código e a Lista").toBeDefined();
    const detalhe = Array.from(comCodigo?.querySelectorAll<HTMLElement>(".app-meta") ?? []).find((el) => /^[A-Z]+-\d+ · /.test(el.textContent ?? ""));
    expect(detalhe).toBeDefined();
    // O detalhe vai ao lado do nome quando cabe e desce para baixo dele quando não cabe: a mesma caixa, que quebra linha.
    const caixa = detalhe?.parentElement;
    expect(caixa?.className).toContain("flex-wrap");
    expect(caixa?.firstElementChild?.textContent).toBe(comCodigo?.textContent?.replace(detalhe?.textContent ?? "", ""));
    // A busca, o "Mostrando N de M" e o resto ficam como eram.
    expect(screen.getByRole("textbox", { name: /Buscar registro/ })).toBeTruthy();
  });
});

// ── O compositor do Chat ────────────────────────────────────────────────────────────────────────

describe("O compositor do Chat: o nome do Agente uma vez só", () => {
  it("com um Agente escolhido, o nome está na pílula da fileira, sem ficha repetida acima", async () => {
    await montar(
      <CompositorDoChat
        id="campo"
        rotulo="Escrever na Sessão"
        tamanho="rodape"
        valor=""
        aoMudar={() => undefined}
        placeholder="Escreva"
        aoEnviar={() => undefined}
        rotuloDoEnvio="Enviar"
        ajustes={{ folderId: "", skillId: "", modelId: "", agentId: "agt_sdr" }}
        aoAjustar={() => undefined}
        aoAncorar={() => undefined}
        aoTirarAncora={() => undefined}
        aoNovaPasta={() => undefined}
        largura="estreita"
        aoLargura={() => undefined}
      />,
    );
    expect(screen.getAllByText("Qualificador SDR")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Agente: Qualificador SDR" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "No contexto desta Sessão" })).toBeNull();
  });
});
