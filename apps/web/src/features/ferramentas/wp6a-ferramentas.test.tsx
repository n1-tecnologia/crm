// @vitest-environment jsdom
/**
 * WP6a — o que as telas das Ferramentas passaram a fazer depois da auditoria de UI:
 *
 *  - Novo Grupo (U-148): o foco entra no Nome; o estado do Canal em português,
 *    e os que não servem ditos na ajuda;
 *  - Novo Flow (U-227): espera o servidor; recusado, diz por quê e guarda o que
 *    foi digitado;
 *  - a ficha do Flow (U-262, U-276): o que não se edita é texto; enviar à
 *    lixeira entrega o aviso a quem mostra a lista;
 *  - a lista de Flows (U-262): o vazio diz o que ficou de fora, e a lixeira tem
 *    caminho de volta;
 *  - a tela de Flows (U-262): o aviso com Desfazer, e o foco no "Novo Flow";
 *  - Grupos sem Grupo nenhum (U-134, U-158): o "Novo Link" desliga e diz o
 *    caminho, os filtros somem e o vazio oferece importar;
 *  - as recusas do domínio na tela sem o código da regra (U-138): o Grupo nunca
 *    conferido, o Grupo de avisos, o Flow arquivado;
 *  - a ficha do Grupo: o que não se edita é texto, e o Canal em português;
 *  - o construtor do Flow: a sólida do estado, Restaurar fora de uso;
 *  - o Novo Flow cancelado no "Criando…" não navega;
 *  - o atalho do Novo Link no ⋯ e a chave "Mostrar arquivados (N)".
 *
 * O harness é o de `ferramentas-no-crm-novo.test.tsx` (api falsa de Canais,
 * Contatos e nomes), com a URL mutável: `replace` troca a busca que
 * `useSearchParams` devolve, como o roteador faz.
 */

import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { Canal } from "@n1/dominio/crm/canais";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { AbaFlows } from "./aba-flows";
import { AbaGrupos } from "./aba-grupos";
import { CriarFlowDialog } from "./criar-flow-dialog";
import { CriarGrupoDialog } from "./criar-grupo-dialog";
import { FlowBuilder } from "./flow-builder";
import { FlowPopup } from "./flow-popup";
import { GrupoPopup } from "./grupo-popup";
import { TelaDeFerramentas } from "./tela-de-ferramentas";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

const nav = vi.hoisted(() => ({ query: "", pathname: "/ferramentas/flows", replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace, prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.query),
}));

const CANAL = "55555555-5555-4555-8555-555555555555";
const CANAL_COM_ERRO = "66666666-6666-4666-8666-666666666666";
const CANAL_DESCONECTADO = "77777777-7777-4777-8777-777777777777";
/** O Canal do seed (`chn_wpp`), de onde vêm os Grupos e o Flow do seed. */
const CANAL_DO_SEED = "chn_wpp";
const FLOW = "flw_triagem";
const NOME_DO_FLOW = "Triagem de interesse";

let state: DataState;
let gravados: PedidoDeGravacao[];
let canaisDaApi: Canal[];
/** Quando definido, o servidor falso recusa a próxima gravação com esta frase. */
let recusaDoServidor: string | undefined;
/** Quando definido, o servidor falso só responde depois que esta promessa cumprir. */
let adiar: Promise<void> | undefined;
/**
 * Quando definido, o servidor falso recusa a próxima gravação pela regra do domínio que ele rodou: a frase e o campo
 * (`OperationResult.field`), com o estado de antes. A cópia local aceitou; quem diz não é o servidor.
 */
let recusaDeRegraDoServidor: { readonly error: string; readonly field: string } | undefined;

function canal(parcial: Partial<Canal> & Pick<Canal, "id" | "nome">): Canal {
  return {
    tipo: "whatsapp",
    provedor: "whatsapp-nao-oficial",
    identificadorExterno: "5511999990001",
    conexao: "conectada",
    conexaoSimulada: false,
    conectadaEm: "2026-11-01T10:00:00.000Z",
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_x",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: true,
    criadoPor: "mem_x",
    criadoEm: "2026-11-01T10:00:00.000Z",
    atualizadoEm: "2026-11-01T10:00:00.000Z",
    ...parcial,
  };
}

function resposta(corpo: unknown): Response {
  return { ok: true, status: 200, json: async () => corpo } as Response;
}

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
  nav.query = "";
  nav.pathname = "/ferramentas/flows";
  nav.push.mockReset();
  nav.replace.mockReset();
  nav.replace.mockImplementation((href: string) => {
    nav.query = href.includes("?") ? href.slice(href.indexOf("?") + 1) : "";
  });
  state = buildSeed();
  Object.assign(state, { contacts: [], channels: [] });
  gravados = [];
  recusaDoServidor = undefined;
  adiar = undefined;
  recusaDeRegraDoServidor = undefined;
  // Sessão 6 (6.2.1): só o WhatsApp oficial publica Flows e só o não oficial administra grupos. "WhatsApp Vendas", o
  // Canal dos testes de Flow, é o oficial; o do seed, dos Grupos, é o não oficial.
  canaisDaApi = [canal({ id: CANAL, nome: "WhatsApp Vendas", provedor: "whatsapp-cloud" }), canal({ id: CANAL_DO_SEED, nome: "Canal do CRM novo", identificadorExterno: "+5511987654321" })];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      const caminho = String(url).replace("http://api", "");
      const parametros = new URL(`http://x${caminho}`).searchParams;
      if (caminho.startsWith("/crm/nomes")) {
        const { alvos } = JSON.parse(init?.body ?? "{}") as { alvos: Array<{ tipo: string; id: string }> };
        const itens = alvos.map((a) => ({ ...a, nome: null }));
        return resposta({ ok: true, itens, total: itens.length });
      }
      if (caminho.startsWith("/canais")) {
        const itens = parametros.get("estado") === "arquivado" ? [] : canaisDaApi;
        return resposta({ ok: true, itens, total: itens.length });
      }
      if (caminho.startsWith("/contatos")) return resposta({ ok: true, itens: [], total: 0 });
      return { ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) } as Response;
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(async (pedido): Promise<RespostaDeGravacao> => {
      gravados.push(pedido);
      if (adiar) await adiar;
      if (recusaDoServidor !== undefined) return { tipo: "falha", erro: recusaDoServidor };
      if (recusaDeRegraDoServidor !== undefined) {
        // O store devolve à tela o `resultado` como veio, com o campo; o estado fica o de antes (nada foi gravado).
        return { tipo: "estado", resultado: { ok: false, ...recusaDeRegraDoServidor }, estado: { data: state, revisao: pedido.revisao, ordens: {}, memberId: "" } };
      }
      return { tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } };
    }),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

async function montar(filho: ReactNode) {
  const membro = state.members.find((m) => m.state === "ativo");
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: membro?.id ?? "" }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          {filho}
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const chamadas = (): string[] => gravados.flatMap((p) => p.chamadas.map((c) => c.nome));

/** Abre o ⋯ da ficha do Flow e confirma "Enviar à lixeira". */
async function enviarALixeiraPelaFicha() {
  const ficha = screen.getByRole("dialog", { name: "Flow" });
  fireEvent.click(within(ficha).getByRole("button", { name: "Ações do Flow" }));
  fireEvent.click(screen.getByRole("menuitem", { name: "Enviar à lixeira" }));
  const confirmacao = screen.getByRole("alertdialog", { name: `Enviar “${NOME_DO_FLOW}” à lixeira?` });
  expect(confirmacao.textContent).toContain("Mostrar os da lixeira");
  await act(async () => {
    fireEvent.click(within(confirmacao).getByRole("button", { name: "Enviar à lixeira" }));
  });
}

// ── Novo Grupo ──────────────────────────────────────────────────────────────────────────────────

describe("Novo Grupo (U-148)", () => {
  it("abre com o foco no Nome, não no campo escondido da foto", async () => {
    await montar(<CriarGrupoDialog open onClose={() => undefined} onCreated={() => undefined} />);
    expect(document.activeElement).toBe(screen.getByLabelText(/^Nome/));
  });

  it("o Canal diz o estado em português, e os que não servem ficam ditos na ajuda", async () => {
    canaisDaApi = [
      canal({ id: CANAL, nome: "WhatsApp Vendas" }),
      canal({ id: CANAL_COM_ERRO, nome: "Canal Quebrado", conexao: "com_erro" }),
      canal({ id: CANAL_DESCONECTADO, nome: "Canal Parado", conexao: "desconectada" }),
    ];
    await montar(<CriarGrupoDialog open onClose={() => undefined} onCreated={() => undefined} />);
    await waitFor(() => expect(screen.getByText("Só um WhatsApp não oficial conectado cria o grupo. Agora não servem: Canal Quebrado (com erro), Canal Parado (desconectado).")).toBeTruthy());

    fireEvent.click(screen.getByLabelText(/Número que cria o grupo/));
    const quebrado = await screen.findByRole("option", { name: /Canal Quebrado/ });
    expect(quebrado.textContent).toContain("com erro");
    expect(quebrado.textContent).not.toContain("com_erro");
    expect(screen.getByRole("option", { name: /Canal Parado/ }).textContent).toContain("desconectado");
  });
});

// ── Novo Flow ───────────────────────────────────────────────────────────────────────────────────

describe("Novo Flow espera o servidor (U-227)", () => {
  it("recusado pelo servidor, diz por quê sem o código da regra, guarda o Nome e não abre o construtor", async () => {
    recusaDoServidor = "O Canal publicador não pode publicar Flows (RN-FLW-04).";
    const aoCriar = vi.fn();
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={aoCriar} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Não foi possível criar o Flow: O Canal publicador não pode publicar Flows."));
    expect(aoCriar).not.toHaveBeenCalled();
    expect((screen.getByLabelText(/^Nome/) as HTMLInputElement).value).toBe("Agendamento");
    expect(chamadas()).toContain("criarFlow");
  });

  it("aceito pelo servidor, abre o construtor do Flow criado", async () => {
    const aoCriar = vi.fn();
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={aoCriar} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });
    await waitFor(() => expect(aoCriar).toHaveBeenCalledTimes(1));
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-01): aceito, o botão fica em «Abrindo o construtor…» até a navegação, o corpo diz que criou, e outro clique não cria outro Flow", async () => {
    const aoCriar = vi.fn();
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={aoCriar} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });
    await waitFor(() => expect(aoCriar).toHaveBeenCalledTimes(1));

    // O diálogo segue aberto (quem o fecha é a navegação), sem voltar a oferecer "Criar".
    const dialogo = screen.getByRole("dialog", { name: "Novo Flow" });
    const botao = within(dialogo).getByRole("button", { name: "Criar e abrir o construtor" });
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    expect(botao.getAttribute("aria-busy")).toBe("true");
    expect(botao.getAttribute("title")).toBe("Abrindo o construtor…");
    expect(within(dialogo).getByRole("status").textContent).toBe("Flow “Agendamento” criado. Abrindo o construtor…");
    expect(within(dialogo).queryByRole("alert")).toBeNull();

    await act(async () => {
      fireEvent.click(botao);
    });
    expect(chamadas().filter((nome) => nome === "criarFlow")).toHaveLength(1);
    expect(aoCriar).toHaveBeenCalledTimes(1);
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-02): o erro do Nome mora embaixo do Nome, ligado a ele, e some quando o Nome muda", async () => {
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={() => undefined} />);
    const nome = screen.getByLabelText(/^Nome/) as HTMLInputElement;
    fireEvent.change(nome, { target: { value: "x".repeat(101) } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });

    const erro = screen.getByRole("alert");
    expect(erro.textContent).toBe("O nome passa de 100 caracteres.");
    expect(nome.getAttribute("aria-invalid")).toBe("true");
    expect(nome.getAttribute("aria-describedby")).toBe(erro.id);
    // No campo do Nome (o mesmo bloco do rótulo e do controle), não no pé do corpo.
    expect(erro.parentElement).toBe(nome.parentElement);
    expect(chamadas()).not.toContain("criarFlow");

    // Corrigir o Nome tira a frase e o estado de erro na hora, sem outro clique em Criar.
    fireEvent.change(nome, { target: { value: "Agendamento" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(nome.getAttribute("aria-invalid")).toBe("false");
    expect(nome.hasAttribute("aria-describedby")).toBe(false);
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-02): o erro do Canal fica no pé, sem marcar o Nome, e some quando o Canal muda", async () => {
    // Um Canal que a lista ainda traz, mas arquivado: a operação recusa com o campo "canal".
    canaisDaApi = [canal({ id: CANAL_COM_ERRO, nome: "Canal Velho", estado: "arquivado", provedor: "whatsapp-cloud" }), canal({ id: CANAL, nome: "WhatsApp Vendas", provedor: "whatsapp-cloud" })];
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={() => undefined} />);
    const seletor = screen.getByRole("combobox", { name: /^Canal publicador/ });
    await waitFor(() => expect(seletor.textContent).toContain("Canal Velho"));
    const nome = screen.getByLabelText(/^Nome/) as HTMLInputElement;
    fireEvent.change(nome, { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Escolha um Canal ativo.");
    expect(nome.getAttribute("aria-invalid")).toBe("false");
    expect(chamadas()).not.toContain("criarFlow");

    fireEvent.click(seletor);
    fireEvent.click(screen.getByRole("option", { name: /WhatsApp Vendas/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-02): a recusa do SERVIDOR com o campo do Nome mora embaixo do Nome, sem o «Não foi possível criar o Flow:», e some quando o Nome muda", async () => {
    // A cópia local aceita o Nome; a regra que o servidor rodou recusa e diz que a frase é do Nome.
    recusaDeRegraDoServidor = { error: "O nome passa de 100 caracteres.", field: "nome" };
    const aoCriar = vi.fn();
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={aoCriar} />);
    const nome = screen.getByLabelText(/^Nome/) as HTMLInputElement;
    fireEvent.change(nome, { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });

    const erro = await screen.findByRole("alert");
    expect(chamadas()).toContain("criarFlow");
    expect(erro.textContent).toBe("O nome passa de 100 caracteres.");
    expect(screen.queryByText(/Não foi possível criar o Flow/)).toBeNull();
    expect(nome.getAttribute("aria-invalid")).toBe("true");
    expect(nome.getAttribute("aria-describedby")).toBe(erro.id);
    // No campo do Nome (o mesmo bloco do rótulo e do controle), não no pé do corpo.
    expect(erro.parentElement).toBe(nome.parentElement);
    // A recusa desliga o "Criando…": o Nome digitado fica, o construtor não abre e o botão volta a criar.
    expect(nome.value).toBe("Agendamento");
    expect(aoCriar).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Criar e abrir o construtor" }).getAttribute("aria-busy")).not.toBe("true");

    fireEvent.change(nome, { target: { value: "Agendamento da consulta" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(nome.getAttribute("aria-invalid")).toBe("false");
    expect(nome.hasAttribute("aria-describedby")).toBe(false);
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-02): a recusa do SERVIDOR com o campo do Canal fica no pé, com o «Não foi possível criar o Flow:», e some quando o Canal muda, não quando o Nome muda", async () => {
    // O Canal que a lista trazia ativo deixou de estar no servidor: a regra recusa com o campo "canal".
    recusaDeRegraDoServidor = { error: "Escolha um Canal ativo.", field: "canal" };
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={() => undefined} />);
    const seletor = screen.getByRole("combobox", { name: /^Canal publicador/ });
    await waitFor(() => expect(seletor.textContent).toContain("WhatsApp Vendas"));
    const nome = screen.getByLabelText(/^Nome/) as HTMLInputElement;
    fireEvent.change(nome, { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });

    const erro = await screen.findByRole("alert");
    expect(chamadas()).toContain("criarFlow");
    expect(erro.textContent).toBe("Não foi possível criar o Flow: Escolha um Canal ativo.");
    expect(erro.parentElement).not.toBe(nome.parentElement);
    expect(nome.getAttribute("aria-invalid")).toBe("false");

    // A frase não é do Nome: mexer nele não a tira.
    fireEvent.change(nome, { target: { value: "Agendamento da consulta" } });
    expect(screen.getByRole("alert").textContent).toBe("Não foi possível criar o Flow: Escolha um Canal ativo.");

    fireEvent.click(seletor);
    fireEvent.click(screen.getByRole("option", { name: /Canal do CRM novo/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Terceira passada · P3-1 (U-159): Categoria e Canal publicador ficam cada um na sua linha, sem a grade de duas colunas", async () => {
    await montar(<CriarFlowDialog open onClose={() => undefined} onCreated={() => undefined} />);
    const dialogo = screen.getByRole("dialog", { name: "Novo Flow" });
    const categoria = within(dialogo).getByRole("combobox", { name: /^Categoria/ });
    const canal = within(dialogo).getByRole("combobox", { name: /^Canal publicador/ });
    // Lado a lado, num diálogo estreito, "Formulário de cadastro" cortava no gatilho e na lista (que tem a largura dele).
    expect(categoria.closest(".sm\\:grid-cols-2")).toBeNull();
    expect(canal.closest(".sm\\:grid-cols-2")).toBeNull();
    // O nome e o valor de antes ficam: o "Categoria *" e a opção com maiúscula.
    expect(categoria.textContent).toContain("Formulário de cadastro");
  });
});

// ── A ficha do Flow ─────────────────────────────────────────────────────────────────────────────

describe("A ficha do Flow (U-262, U-276)", () => {
  it("o que não se edita é texto, não um botão desligado", async () => {
    await montar(<FlowPopup flowId={FLOW} onClose={() => undefined} onAbrirConstrutor={() => undefined} />);
    expect(screen.getByText("1088734512907731").closest("button")).toBeNull();
    expect(screen.getByText(/^v1 · /).closest("button")).toBeNull();
  });

  it("enviar à lixeira entrega o Flow a quem mostra a lista e fecha a ficha", async () => {
    const aoEnviarALixeira = vi.fn();
    const aoFechar = vi.fn();
    await montar(<FlowPopup flowId={FLOW} onClose={aoFechar} onAbrirConstrutor={() => undefined} aoEnviarALixeira={aoEnviarALixeira} />);
    await enviarALixeiraPelaFicha();
    expect(aoEnviarALixeira).toHaveBeenCalledWith({ id: FLOW, nome: NOME_DO_FLOW });
    expect(aoFechar).toHaveBeenCalledTimes(1);
    expect(chamadas()).toContain("enviarFlowALixeira");
  });
});

// ── A lista de Flows ────────────────────────────────────────────────────────────────────────────

describe("A lista de Flows e a lixeira (U-262)", () => {
  const tudoNaLixeira = () => {
    for (const f of state.flows) {
      if (f.lifecycle !== "naLixeira") f.lifecycleBeforeTrash = f.lifecycle;
      f.lifecycle = "naLixeira";
    }
    return state.flows.length;
  };

  it("com todos na lixeira, o vazio não diz “Nenhum Flow ainda”: diz onde eles estão, e a chave os traz", async () => {
    const n = tudoNaLixeira();
    await montar(<AbaFlows onAbrirConstrutor={() => undefined} />);
    expect(screen.queryByText("Nenhum Flow ainda.")).toBeNull();
    expect(screen.getByText("Nenhum Flow aqui.")).toBeTruthy();
    expect(screen.getByText(`Fora da lista: ${n} na lixeira (“Mostrar os da lixeira”).`)).toBeTruthy();
    // Segunda passada · G5 (U-262, U-228): a Lixeira do Espaço lista os Flows, e o vazio leva a ela, recortada.
    expect(screen.getByRole("link", { name: "Ver na lixeira" }).getAttribute("href")).toBe("/configuracoes/lixeira?familia=Flow");

    fireEvent.click(screen.getByLabelText(`Mostrar os da lixeira (${n})`));
    expect(nav.replace).toHaveBeenCalledWith("/ferramentas/flows?lixeira=1", { scroll: false });
  });

  it("com a chave ligada, o Flow da lixeira volta à lista", async () => {
    tudoNaLixeira();
    nav.query = "lixeira=1";
    await montar(<AbaFlows onAbrirConstrutor={() => undefined} />);
    expect(screen.getByText(NOME_DO_FLOW)).toBeTruthy();
  });

  it("sem Flow nenhum, continua o “Nenhum Flow ainda”, sem a chave da lixeira", async () => {
    state.flows.splice(0, state.flows.length);
    await montar(<AbaFlows onAbrirConstrutor={() => undefined} />);
    expect(screen.getByText("Nenhum Flow ainda.")).toBeTruthy();
    expect(screen.queryByText(/Mostrar os da lixeira/)).toBeNull();
  });
});

// ── A tela de Flows ─────────────────────────────────────────────────────────────────────────────

describe("A tela de Flows: o aviso com Desfazer (U-262)", () => {
  it("depois da lixeira, o aviso é da tela, o foco vai ao “Novo Flow”, e Desfazer restaura e reabre a ficha", async () => {
    nav.query = `flow=${FLOW}`;
    await montar(<TelaDeFerramentas aba="flows" />);
    await enviarALixeiraPelaFicha();

    expect(screen.queryByRole("dialog", { name: "Flow" })).toBeNull();
    expect(screen.getByText(`“${NOME_DO_FLOW}” foi para a lixeira.`)).toBeTruthy();
    // O aviso flutua no pé do corpo (a camada é filha direta do `CorpoDeTela`): no fluxo, empurrava a barra e a lista.
    const camada = screen.getByText(`“${NOME_DO_FLOW}” foi para a lixeira.`).closest(".avisos-flutuantes");
    expect(camada).not.toBeNull();
    expect(camada?.parentElement?.classList.contains("corpo-de-tela")).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Novo Flow" }));
    // Segunda passada · G5 (U-262): o aviso leva à Lixeira do Espaço, que agora lista os Flows (U-228).
    expect(within(camada as HTMLElement).getByRole("link", { name: "Ver na lixeira" }).getAttribute("href")).toBe("/configuracoes/lixeira?familia=Flow");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Desfazer" }));
    });
    expect(chamadas()).toEqual(expect.arrayContaining(["enviarFlowALixeira", "restaurarFlowDaLixeira"]));
    expect(nav.replace).toHaveBeenLastCalledWith(`/ferramentas/flows?flow=${FLOW}`, { scroll: false });
    expect(screen.queryByText(`“${NOME_DO_FLOW}” foi para a lixeira.`)).toBeNull();
    expect(screen.getByRole("dialog", { name: "Flow" })).toBeTruthy();
  });
});

// ── Grupos sem Grupo nenhum ─────────────────────────────────────────────────────────────────────

describe("Grupos sem Grupo nenhum (U-134, U-158)", () => {
  it("o “Novo Link” desliga e diz o caminho, os filtros somem e o vazio oferece importar", async () => {
    nav.pathname = "/ferramentas/grupos";
    state.grupos.splice(0, state.grupos.length);
    await montar(<AbaGrupos report={() => undefined} />);

    const novoLink = screen.getByRole("button", { name: "Novo Link" });
    expect(novoLink.getAttribute("aria-disabled")).toBe("true");
    expect(novoLink.getAttribute("title")).toBe("Crie um Grupo primeiro: o Link manda cada clique para um Grupo.");
    expect(screen.queryByLabelText("Canal")).toBeNull();
    expect(screen.getByRole("button", { name: "Importar do Canal" })).toBeTruthy();
  });

  it("com Grupos, cada filtro tem nome", async () => {
    nav.pathname = "/ferramentas/grupos";
    await montar(<AbaGrupos report={() => undefined} />);
    expect(screen.getByLabelText("Canal")).toBeTruthy();
    expect(screen.getByLabelText("Comunidade")).toBeTruthy();
    expect(screen.getByLabelText("Situação")).toBeTruthy();
  });
});

// ── As recusas sem o código da regra ────────────────────────────────────────────────────────────

const CODIGO = /\((?:RN|INV|DO)-[A-Z]+-\d+|\(B\d{1,3}\)|\(C\d{2,3}\)|\(\d{1,2}(?:\.\d{1,2})+\)/;
function semCodigoNaTela(): void {
  // O trecho em volta do código, para a falha dizer onde ele está.
  const achado = CODIGO.exec(document.body.textContent ?? "");
  expect(achado ? (document.body.textContent ?? "").slice(Math.max(0, achado.index - 60), achado.index + 20) : null).toBeNull();
  for (const el of Array.from(document.querySelectorAll("[title]"))) expect(el.getAttribute("title") ?? "").not.toMatch(CODIGO);
}

const grupo = (id: string) => {
  const g = state.grupos.find((x) => x.id === id);
  if (!g) throw new Error(`o seed mudou: falta ${id}`);
  return g;
};

describe("As recusas das Ferramentas chegam sem o código da regra (U-138)", () => {
  it("o Grupo nunca conferido diz para sincronizar, sem o código, nas linhas, nos botões e no ⋯", async () => {
    nav.pathname = "/ferramentas/grupos";
    const g = grupo("grp_turma_01");
    g.sincronizacao = { ...g.sincronizacao, estado: "nuncaConferido" };
    await montar(<GrupoPopup grupoId="grp_turma_01" onClose={() => undefined} />);
    // A recusa de Canal só fala depois que os Canais chegam (`recusaSePronta`).
    await waitFor(() => expect(document.querySelector('[title="Sincronize o Grupo antes de qualquer Ferramenta externa."]')).not.toBeNull());
    // O ⋯ da ficha é o primeiro "Ações": as linhas das Participações têm o seu.
    fireEvent.click(within(screen.getByRole("dialog", { name: "Grupo" })).getAllByRole("button", { name: "Ações" })[0] as HTMLElement);
    expect(screen.getByRole("menuitem", { name: /^Sair do Grupo/ }).getAttribute("aria-disabled")).toBe("true");
    semCodigoNaTela();
  });

  it("a ficha do Grupo de avisos diz por que não recebe cliques, sem o código", async () => {
    nav.pathname = "/ferramentas/grupos";
    await montar(<GrupoPopup grupoId="grp_avisos_ff" onClose={() => undefined} />);
    expect(screen.getByText("Não recebe cliques agora: O Grupo de avisos de uma Comunidade não admite entrada direta.")).toBeTruthy();
    semCodigoNaTela();
  });

  it("o Flow arquivado não envia, e o motivo do ⋯ vem sem o código", async () => {
    const flow = state.flows.find((f) => f.id === FLOW);
    if (flow) flow.lifecycle = "arquivado";
    await montar(<FlowPopup flowId={FLOW} onClose={() => undefined} onAbrirConstrutor={() => undefined} />);
    await waitFor(() => expect(screen.getAllByText(/Canal do CRM novo/).length).toBeGreaterThan(0));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Flow" })).getByRole("button", { name: "Ações do Flow" }));
    const enviar = screen.getByRole("menuitem", { name: /^Enviar a um Contato/ });
    expect(enviar.getAttribute("aria-disabled")).toBe("true");
    expect(enviar.textContent).toContain("Um Flow arquivado ou na lixeira não é enviável.");
    semCodigoNaTela();
  });
});

// ── A ficha do Grupo ────────────────────────────────────────────────────────────────────────────

describe("A ficha do Grupo (U-262, U-276, U-148)", () => {
  /** A linha da ficha pelo rótulo dela. */
  const linha = (rotulo: string): HTMLElement => {
    const el = screen.getAllByText(rotulo).find((x) => x.classList.contains("app-meta"));
    if (!el?.parentElement) throw new Error(`sem a linha ${rotulo}`);
    return el.parentElement;
  };

  it("o que não se edita é texto, não um botão desligado", async () => {
    nav.pathname = "/ferramentas/grupos";
    await montar(<GrupoPopup grupoId="grp_turma_01" onClose={() => undefined} />);
    for (const rotulo of ["Papel do Canal", "Ocupação", "Sincronização", "Identificador externo", "Origem", "Estado"]) {
      expect(within(linha(rotulo)).queryByRole("button")).toBeNull();
    }
  });

  it("o Canal administrador, ao editar, diz o estado da conexão em português", async () => {
    nav.pathname = "/ferramentas/grupos";
    canaisDaApi = [canal({ id: CANAL_DO_SEED, nome: "Canal do CRM novo", identificadorExterno: "+5511987654321" }), canal({ id: CANAL_COM_ERRO, nome: "Canal Quebrado", conexao: "com_erro" })];
    await montar(<GrupoPopup grupoId="grp_turma_01" onClose={() => undefined} />);
    await waitFor(() => expect(within(linha("Canal administrador")).getByText("Canal do CRM novo")).toBeTruthy());
    fireEvent.click(within(linha("Canal administrador")).getByRole("button"));
    fireEvent.click(within(linha("Canal administrador")).getByRole("combobox"));
    const quebrado = screen.getByRole("option", { name: /Canal Quebrado/ });
    expect(quebrado.textContent).toContain("com erro");
    expect(quebrado.textContent).not.toContain("com_erro");
  });
});

// ── O construtor do Flow ────────────────────────────────────────────────────────────────────────

describe("O construtor do Flow: a sólida do estado (U-130, PADRÕES §1)", () => {
  const flow = () => {
    const f = state.flows.find((x) => x.id === FLOW);
    if (!f) throw new Error("o seed mudou: falta o Flow");
    return f;
  };

  it("com rascunho, um “Publicar v2” só, e a Validação sem botão de publicar", async () => {
    await montar(<FlowBuilder flowId={FLOW} />);
    const publicar = screen.getAllByRole("button", { name: /^Publicar/ });
    expect(publicar.map((b) => b.textContent)).toEqual(["Publicar v2"]);
    const validacao = screen.getByRole("heading", { name: /Validação/ }).closest("section") as HTMLElement;
    expect(within(validacao).queryAllByRole("button", { name: /Publicar/ })).toHaveLength(0);
  });

  it("publicado e sem rascunho, a sólida é “Criar rascunho a partir da v1”", async () => {
    const f = flow();
    Object.assign(f, { versoes: f.versoes.filter((v) => v.estado !== "rascunho") });
    await montar(<FlowBuilder flowId={FLOW} />);
    expect(screen.getByRole("button", { name: "Criar rascunho a partir da v1" })).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: /^Publicar/ })).toHaveLength(0);
  });

  it("arquivado, a sólida é “Restaurar”, e ela restaura", async () => {
    flow().lifecycle = "arquivado";
    await montar(<FlowBuilder flowId={FLOW} />);
    expect(screen.getAllByText("Restaure o Flow antes de editar.").length).toBeGreaterThan(0);
    expect(screen.queryAllByRole("button", { name: /^Publicar/ })).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar" }));
    });
    expect(chamadas()).toContain("restaurarFlow");
  });

  it("na lixeira, a sólida é “Restaurar da lixeira”", async () => {
    const f = flow();
    f.lifecycleBeforeTrash = "ativo";
    f.lifecycle = "naLixeira";
    await montar(<FlowBuilder flowId={FLOW} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar da lixeira" }));
    });
    expect(chamadas()).toContain("restaurarFlowDaLixeira");
  });
});

// ── O Novo Flow cancelado no meio ───────────────────────────────────────────────────────────────

describe("Novo Flow cancelado durante o “Criando…” (C7)", () => {
  it("não leva ao construtor um instante depois; criado mesmo assim, quem mostra a lista é avisado", async () => {
    let soltar: () => void = () => undefined;
    adiar = new Promise<void>((resolver) => {
      soltar = resolver;
    });
    const aoCriar = vi.fn();
    const aoCriarDepoisDeFechar = vi.fn();
    function Hospede() {
      const [aberto, setAberto] = useState(true);
      return <CriarFlowDialog open={aberto} onClose={() => setAberto(false)} onCreated={aoCriar} aoCriarDepoisDeFechar={aoCriarDepoisDeFechar} />;
    }
    await montar(<Hospede />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Novo Flow" })).toBeNull();

    await act(async () => {
      soltar();
    });
    await waitFor(() => expect(aoCriarDepoisDeFechar).toHaveBeenCalledWith(expect.any(String), "Agendamento"));
    expect(aoCriar).not.toHaveBeenCalled();
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-01): fechado durante o «Abrindo o construtor…», quem mostra a lista é avisado de que o Flow foi criado", async () => {
    const aoCriar = vi.fn();
    const aoCriarDepoisDeFechar = vi.fn();
    function Hospede() {
      const [aberto, setAberto] = useState(true);
      return <CriarFlowDialog open={aberto} onClose={() => setAberto(false)} onCreated={aoCriar} aoCriarDepoisDeFechar={aoCriarDepoisDeFechar} />;
    }
    await montar(<Hospede />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Agendamento" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Criar e abrir o construtor" }));
    });
    await waitFor(() => expect(aoCriar).toHaveBeenCalledTimes(1));
    expect(aoCriarDepoisDeFechar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Novo Flow" })).toBeNull();
    expect(aoCriarDepoisDeFechar).toHaveBeenCalledTimes(1);
    expect(aoCriarDepoisDeFechar).toHaveBeenCalledWith(expect.any(String), "Agendamento");
  });

  it("Terceira passada · P3-9 (r2-escritor-b-1-01): fechado sem ter criado, ninguém é avisado", async () => {
    const aoCriarDepoisDeFechar = vi.fn();
    const aoFechar = vi.fn();
    await montar(<CriarFlowDialog open onClose={aoFechar} onCreated={() => undefined} aoCriarDepoisDeFechar={aoCriarDepoisDeFechar} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(aoFechar).toHaveBeenCalledTimes(1);
    expect(aoCriarDepoisDeFechar).not.toHaveBeenCalled();
  });
});

// ── Os atalhos e as chaves das listas ───────────────────────────────────────────────────────────

describe("Os atalhos e as chaves das listas de Ferramentas", () => {
  /** O cabeçalho da tela (o `<header>` do PageHeader, achado pelo h1 da aba): os ⋯ das linhas dos Links ficam fora. */
  const cabecalhoDosGrupos = (): HTMLElement => screen.getByRole("heading", { level: 1, name: /Grupos/ }).closest("header") as HTMLElement;

  it("Terceira passada · P3-1 (U-158): sem Grupo, o cabeçalho dos Grupos fica só com “Novo Grupo”, sem o ⋯", async () => {
    nav.pathname = "/ferramentas/grupos";
    state.grupos.splice(0, state.grupos.length);
    await montar(<TelaDeFerramentas aba="grupos" />);
    expect(within(cabecalhoDosGrupos()).getByRole("button", { name: "Novo Grupo" })).toBeTruthy();
    // O ⋯ só repetiria o que a página mostra: o "Novo Link" desligado da seção e o "Importar do Canal" do vazio.
    expect(within(cabecalhoDosGrupos()).queryByRole("button", { name: "Ações" })).toBeNull();
    expect(screen.getByRole("button", { name: "Novo Link" }).getAttribute("aria-disabled")).toBe("true");
    expect(screen.getByRole("button", { name: "Importar do Canal" })).toBeTruthy();
  });

  it("Terceira passada · P3-1 (U-158): sem Grupo e com filtro no endereço, o ⋯ fica, porque o vazio perde o “Importar do Canal”", async () => {
    // Um link salvo com a Situação, ou o último Grupo enviado à lixeira com o filtro ligado.
    nav.pathname = "/ferramentas/grupos";
    nav.query = "marca=cheios";
    state.grupos.splice(0, state.grupos.length);
    await montar(<TelaDeFerramentas aba="grupos" />);
    // O vazio da aba diz que nada passa pelo filtro, sem o botão de importar (e sem a barra para limpar o filtro).
    expect(screen.getByText("Nenhum Grupo passa por estes filtros.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Importar do Canal" })).toBeNull();
    expect(screen.queryByLabelText("Situação")).toBeNull();
    // O ⋯ do cabeçalho é o caminho: o "Importar do Canal…" está ligado e abre o diálogo pela URL, com o filtro mantido.
    fireEvent.click(within(cabecalhoDosGrupos()).getByRole("button", { name: "Ações" }));
    const importar = screen.getByRole("menuitem", { name: /^Importar do Canal…/ });
    expect(importar.getAttribute("aria-disabled")).not.toBe("true");
    fireEvent.click(importar);
    expect(nav.replace).toHaveBeenCalledWith("/ferramentas/grupos?marca=cheios&criar=importar", { scroll: false });
  });

  it("Terceira passada · P3-1 (U-158): com Grupos, o ⋯ do cabeçalho tem o Novo Link de Captação (o atalho do WP6a), o Importar e o Sincronizar", async () => {
    nav.pathname = "/ferramentas/grupos";
    expect(state.grupos.some((g) => g.lifecycle === "ativo"), "o seed tem Grupo ativo").toBe(true);
    await montar(<TelaDeFerramentas aba="grupos" />);
    fireEvent.click(within(cabecalhoDosGrupos()).getByRole("button", { name: "Ações" }));
    const novoLink = screen.getByRole("menuitem", { name: /^Novo Link de Captação…/ });
    expect(novoLink.getAttribute("aria-disabled")).not.toBe("true");
    expect(screen.getByRole("menuitem", { name: /^Importar do Canal…/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /^Sincronizar tudo/ })).toBeTruthy();
  });

  it("Terceira passada · P3-1 (U-158): com Grupos só arquivados, o ⋯ fica, e o Novo Link de Captação desliga com o caminho", async () => {
    nav.pathname = "/ferramentas/grupos";
    for (const grupo of state.grupos) grupo.lifecycle = "arquivado";
    await montar(<TelaDeFerramentas aba="grupos" />);
    fireEvent.click(within(cabecalhoDosGrupos()).getByRole("button", { name: "Ações" }));
    const novoLink = screen.getByRole("menuitem", { name: /^Novo Link de Captação…/ });
    expect(novoLink.getAttribute("aria-disabled")).toBe("true");
    expect(novoLink.textContent).toContain("Crie um Grupo primeiro: o Link manda cada clique para um Grupo.");
  });

  it("com um Flow arquivado, a chave do sistema diz quantos e liga o recorte", async () => {
    for (const f of state.flows) f.lifecycle = "arquivado";
    await montar(<AbaFlows onAbrirConstrutor={() => undefined} />);
    const chave = screen.getByRole("switch", { name: `Mostrar arquivados (${state.flows.length})` });
    expect(chave.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(chave);
    expect(nav.replace).toHaveBeenCalledWith("/ferramentas/flows?arquivados=1", { scroll: false });
  });

  it("sem arquivado, a chave nem aparece", async () => {
    await montar(<AbaFlows onAbrirConstrutor={() => undefined} />);
    expect(screen.queryByRole("switch", { name: /Mostrar arquivados/ })).toBeNull();
  });
});
