// @vitest-environment jsdom
/**
 * WP6a — o que as telas da IA passaram a fazer depois da auditoria de UI:
 *
 *  - a grade de Personalizar (U-140, U-147, U-150, U-270): um selo só, com o
 *    porquê no `title`; os arquivados fora da grade, de volta pela chave, e o
 *    vazio (e a busca) que sabe o que a chave tirou; fatos e ações juntos no pé;
 *  - Nova Habilidade (U-149): o nome repetido é dito enquanto se digita e
 *    desliga o "Criar e abrir", pela regra da operação;
 *  - Nova Versão do Documento (U-269): parte do texto da corrente, e igual a
 *    ela não confirma;
 *  - Dar acesso a uma Coleção (U-162): "ver" vem marcada e não sai;
 *  - Publicar a Automação (U-130, U-233): o aviso de que nenhuma Ação roda, e
 *    o motivo do botão desligado sem o código da regra;
 *  - o campo que grava (C7): Esc desiste sem gravar, e o Enter grava sem tirar
 *    o foco do campo.
 *
 * As fichas e os editores (uma ação sólida por estado) estão em `wp6a-editores.test.tsx`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import type { ProblemaDeAutomacao } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";
import { PublicarAutomacaoDialog } from "./automacoes/publicar-automacao-dialog";
import { ConcederColecaoDialog } from "./conhecimento/conceder-colecao-dialog";
import { NovaVersaoDialog } from "./conhecimento/nova-versao-dialog";
import { NovaHabilidadeDialog } from "./habilidades/nova-habilidade-dialog";
import { CampoQueGrava } from "./campos";
import { ListaDeProblemas } from "./lista-de-problemas";
import { CatalogGrid, type CatalogItem } from "./personalizar/catalog-grid";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ia/personalizar/habilidades",
  useSearchParams: () => new URLSearchParams(),
}));

let state: DataState;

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
  // Nada aqui precisa da api: qualquer pedido é um 404 da api falsa.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ ok: false, error: "não é desta api falsa" }) }) as Response),
  );
  state = buildSeed();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function transporte(): Transporte {
  return {
    gravar: vi.fn(
      async (pedido): Promise<RespostaDeGravacao> => ({
        tipo: "estado",
        resultado: pedido.resultado,
        estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
      }),
    ),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

/** Quem administra o Espaço no seed: cria Habilidade, edita Documento e administra Coleção. */
const MEMBRO = "mem_thiago";

async function montar(filho: ReactNode) {
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: MEMBRO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte()}>
          {filho}
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const desligado = (botao: HTMLElement): boolean => botao.getAttribute("aria-disabled") === "true" || botao.hasAttribute("disabled");

// ── A grade de Personalizar ─────────────────────────────────────────────────────────────────────

describe("CatalogGrid (U-140, U-147, U-150, U-270)", () => {
  const itens: CatalogItem[] = [
    {
      id: "agt_a",
      title: "Agente Comercial",
      description: "Atende o time comercial.",
      href: "/ia/personalizar/agentes/agt_a",
      icon: null,
      facts: [{ label: "Assistente padrão" }],
      badge: { label: "Com problema", tone: "atencao", title: "A Ferramenta Enviar Mensagem saiu do Espaço." },
    },
    { id: "agt_b", title: "Agente Antigo", description: "Não atende mais.", href: "/ia/personalizar/agentes/agt_b", icon: null, facts: [], arquivado: true },
  ];
  const contar = (n: number) => `${n} ${n === 1 ? "Agente" : "Agentes"}`;

  it("tira os arquivados da grade e os devolve por “Mostrar arquivados”, com a contagem", () => {
    render(<CatalogGrid title="Agentes" items={itens} emptyTitle="Nenhum Agente." contar={contar} />);
    expect(screen.getByText("Agente Comercial")).toBeTruthy();
    expect(screen.queryByText("Agente Antigo")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("1 Agente");

    fireEvent.click(screen.getByRole("switch", { name: "Mostrar arquivados (1)" }));
    expect(screen.getByText("Agente Antigo")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 Agentes");
  });

  it("sem arquivado, a chave nem aparece", () => {
    render(<CatalogGrid title="Agentes" items={[itens[0] as CatalogItem]} emptyTitle="Nenhum Agente." contar={contar} />);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("um selo só, com o porquê no title", () => {
    render(<CatalogGrid title="Agentes" items={itens} emptyTitle="Nenhum Agente." />);
    const selo = screen.getByText("Com problema");
    expect(selo.closest("[title]")?.getAttribute("title")).toBe("A Ferramenta Enviar Mensagem saiu do Espaço.");
  });

  it("o vazio de verdade diz o vazio; buscando sem resultado, só o “tente outro termo”", () => {
    render(<CatalogGrid title="Automações" items={[]} emptyTitle="Nenhuma Automação ainda." emptyHint="Crie a primeira." />);
    expect(screen.getByText("Nenhuma Automação ainda.")).toBeTruthy();
    expect(screen.getByText("Crie a primeira.")).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Buscar"), { target: { value: "lead" } });
    expect(screen.getByText("Nada em Automações para “lead”.")).toBeTruthy();
    expect(screen.getByText("Tente outro termo.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mostrar arquivados" })).toBeNull();
  });

  it("com tudo arquivado, o vazio não diz “Nenhum”: diz quantos saíram da lista e traz o caminho", () => {
    render(<CatalogGrid title="Agentes" items={[itens[1] as CatalogItem]} emptyTitle="Nenhum Agente." emptyHint="Crie o primeiro." contar={contar} />);
    expect(screen.queryByText("Nenhum Agente.")).toBeNull();
    expect(screen.getByText("Tudo em Agentes está arquivado.")).toBeTruthy();
    expect(screen.getByText("Fora da lista: 1 item arquivado.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    expect(screen.getByText("Agente Antigo")).toBeTruthy();
    expect(screen.getByRole("switch", { name: "Mostrar arquivados (1)" }).getAttribute("aria-checked")).toBe("true");
  });

  it("a busca que só casa com um arquivado diz isso, em vez de “Nada em”, e o traz", () => {
    render(<CatalogGrid title="Agentes" items={itens} emptyTitle="Nenhum Agente." contar={contar} />);
    fireEvent.change(screen.getByPlaceholderText("Buscar"), { target: { value: "antigo" } });
    expect(screen.getByText("Nada em Agentes para “antigo”.")).toBeTruthy();
    expect(screen.getByText("1 item arquivado tem esse termo: ligue “Mostrar arquivados”.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Mostrar arquivados" }));
    expect(screen.getByText("Agente Antigo")).toBeTruthy();
  });

  it("os fatos e as ações descem juntos ao pé do cartão, num bloco só (sem dois `mt-auto` dividindo a sobra)", () => {
    const comAcao: CatalogItem = { ...(itens[0] as CatalogItem), onAction: { label: "Ensaiar", onSelect: () => undefined } };
    render(<CatalogGrid title="Agentes" items={[comAcao]} emptyTitle="Nenhum Agente." />);
    const fato = screen.getByText("Assistente padrão");
    const acao = screen.getByRole("button", { name: "Ensaiar" });
    const rodape = fato.closest(".mt-auto");
    expect(rodape).not.toBeNull();
    expect(rodape?.contains(acao)).toBe(true);
    expect(document.querySelectorAll(".item-solto .mt-auto")).toHaveLength(1);
  });

  it("o cartão sem ficha (a Ferramenta do Catálogo) não é link: o título é texto e a ação é o caminho", () => {
    const ferramenta: CatalogItem = { id: "tool_x", title: "Enviar Mensagem", description: "Age fora da plataforma.", icon: null, facts: [], onAction: { label: "Permitir a um Agente", onSelect: () => undefined } };
    render(<CatalogGrid title="Plugins" items={[ferramenta]} emptyTitle="Nenhum Plugin." />);
    expect(screen.getByText("Enviar Mensagem").closest("a")).toBeNull();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Permitir a um Agente" })).toBeTruthy();
  });

  it("o recorte que veio de fora vira um chip que se tira", () => {
    const aoLimpar = vi.fn();
    render(<CatalogGrid title="Plugins" items={[]} emptyTitle="Nenhum Plugin." filtro={{ rotulo: "Integração: WhatsApp", aoLimpar }} />);
    expect(screen.getByText("Integração: WhatsApp")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remover" }));
    expect(aoLimpar).toHaveBeenCalledTimes(1);
  });
});

// ── Nova Habilidade ─────────────────────────────────────────────────────────────────────────────

describe("Nova Habilidade: o nome repetido na hora (U-149)", () => {
  it("diz que já existe, sem diferenciar maiúsculas nem espaços, e desliga o “Criar e abrir” com a mesma frase", async () => {
    await montar(<NovaHabilidadeDialog open onClose={() => undefined} onDone={() => undefined} />);
    const nome = screen.getByLabelText(/^Nome/);
    fireEvent.change(nome, { target: { value: "  qualificar LEAD " } });

    expect(screen.getByRole("alert").textContent).toBe("Já existe uma Habilidade com esse nome.");
    expect(nome.getAttribute("aria-invalid")).toBe("true");
    const criar = screen.getByRole("button", { name: "Criar e abrir" });
    expect(desligado(criar)).toBe(true);
    expect(criar.getAttribute("title")).toBe("Já existe uma Habilidade com esse nome.");
  });

  it("a da plataforma tem outro espaço de nomes, e a da lixeira não reserva o nome", async () => {
    const naLixeira = state.skills.find((s) => s.id === "skl_followup");
    if (naLixeira) naLixeira.lifecycle = "naLixeira";
    await montar(<NovaHabilidadeDialog open onClose={() => undefined} onDone={() => undefined} />);
    const nome = screen.getByLabelText(/^Nome/);

    fireEvent.change(nome, { target: { value: "Triagem de mensagem recebida" } });
    expect(screen.queryByText(/Já existe uma Habilidade/)).toBeNull();
    expect(desligado(screen.getByRole("button", { name: "Criar e abrir" }))).toBe(false);

    fireEvent.change(nome, { target: { value: "Redigir follow-up" } });
    expect(screen.queryByText(/Já existe uma Habilidade/)).toBeNull();
  });

  it("a arquivada também reserva o nome, e a frase diz que ela está arquivada", async () => {
    const arquivada = state.skills.find((s) => s.id === "skl_proposta");
    if (arquivada) arquivada.lifecycle = "arquivado";
    await montar(<NovaHabilidadeDialog open onClose={() => undefined} onDone={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/^Nome/), { target: { value: "Redigir proposta comercial" } });
    expect(screen.getByRole("alert").textContent).toBe("Já existe uma Habilidade arquivada com esse nome.");
  });
});

// ── Nova Versão do Documento ────────────────────────────────────────────────────────────────────

describe("Nova Versão: parte do texto da corrente (U-269)", () => {
  it("o campo já vem com o texto da Versão corrente, e igual a ela o “Criar Versão” fica desligado com o motivo", async () => {
    const documento = state.documents.find((d) => d.id === "doc_3");
    const texto = documento?.versions.find((v) => v.number === documento.currentVersion)?.content.text ?? "";
    expect(texto).not.toBe("");
    await montar(<NovaVersaoDialog documentId="doc_3" open onClose={() => undefined} onDone={() => undefined} />);

    const campo = screen.getByLabelText(/^Texto/) as HTMLTextAreaElement;
    expect(campo.value).toBe(texto);
    const criar = screen.getByRole("button", { name: "Criar Versão" });
    expect(desligado(criar)).toBe(true);
    expect(criar.getAttribute("title")).toBe("Mude o texto antes: ele está igual ao da Versão corrente.");

    fireEvent.change(campo, { target: { value: `${texto}\n\nUm parágrafo novo.` } });
    expect(desligado(screen.getByRole("button", { name: "Criar Versão" }))).toBe(false);
  });

  it("Terceira passada · P3-9 (r2-escritor-a-2-01): com o Documento na lixeira, o “Criar Versão” diz para restaurá-lo da lixeira, mesmo com o texto mudado", async () => {
    const documento = state.documents.find((d) => d.id === "doc_3");
    if (!documento) throw new Error("o seed mudou: falta doc_3");
    documento.lifecycle = "naLixeira";
    await montar(<NovaVersaoDialog documentId="doc_3" open onClose={() => undefined} onDone={() => undefined} />);
    fireEvent.change(screen.getByLabelText(/^Texto/), { target: { value: "Um texto novo." } });
    const criar = screen.getByRole("button", { name: "Criar Versão" });
    expect(desligado(criar)).toBe(true);
    expect(criar.getAttribute("title")).toBe("Restaure o Documento da lixeira antes de criar uma Versão.");
  });
});

// ── Dar acesso a uma Coleção ────────────────────────────────────────────────────────────────────

describe("Dar acesso a uma Coleção: “ver” não sai (U-162, U-141)", () => {
  it("o título diz o lado fixo, e o chip “ver” vem sem o ×", async () => {
    await montar(<ConcederColecaoDialog colecaoId="col_comercial" open onClose={() => undefined} onDone={() => undefined} />);
    expect(screen.getByRole("heading", { name: "Dar a um Agente acesso a “Material comercial”" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dar acesso" })).toBeTruthy();
    expect(screen.getByText("ver")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remover" })).toBeNull();
  });

  it("na lista, “ver” é uma opção travada que diz por quê", async () => {
    await montar(<ConcederColecaoDialog colecaoId="col_comercial" open onClose={() => undefined} onDone={() => undefined} />);
    fireEvent.click(screen.getByLabelText(/^Ações/));
    const ver = screen.getByRole("option", { name: /^ver/ });
    expect(ver.getAttribute("aria-disabled")).toBe("true");
    expect(ver.getAttribute("title")).toBe("Obrigatória: sem ela o Agente não consulta a Coleção.");
    expect(ver.getAttribute("aria-selected")).toBe("true");
    fireEvent.click(ver);
    expect(screen.getByRole("option", { name: /^ver/ }).getAttribute("aria-selected")).toBe("true");
    expect(screen.queryByRole("button", { name: "Remover" })).toBeNull();
  });
});

// ── Publicar a Automação ────────────────────────────────────────────────────────────────────────

describe("Publicar a Automação (U-130, U-233)", () => {
  const automacao = () => {
    const a = state.automations.find((x) => x.id === "aut_lista_rascunho");
    if (!a) throw new Error("o seed mudou: falta a Automação em rascunho");
    return a;
  };

  it("avisa, antes do clique, que nenhuma Ação desta Versão roda hoje, sem desligar o Publicar", async () => {
    const a = automacao();
    await montar(<PublicarAutomacaoDialog automation={a} rascunho={a.versions[0] as (typeof a.versions)[number]} vigente={undefined} problemas={[]} nenhumaAcaoRoda onClose={() => undefined} report={() => undefined} />);
    expect(screen.getByText("Nenhuma Ação desta Versão roda hoje: publicada, a Automação não faz nada acontecer.")).toBeTruthy();
    expect(desligado(screen.getByRole("button", { name: "Publicar" }))).toBe(false);
    // Terceira passada · P3-9 (U-233): a manchete não diz que "pode ser publicada" em verde em cima do aviso.
    const manchete = screen.getByText("Nenhum problema impede a publicação.");
    expect(manchete.style.color).toBe("var(--texto-2)");
    expect(screen.queryByText("Nenhum problema: a Versão pode ser publicada.")).toBeNull();
  });

  it("Terceira passada · P3-9 (U-233): sem o aviso, a manchete de sempre, em verde", async () => {
    const a = automacao();
    await montar(<PublicarAutomacaoDialog automation={a} rascunho={a.versions[0] as (typeof a.versions)[number]} vigente={undefined} problemas={[]} onClose={() => undefined} report={() => undefined} />);
    expect(screen.getByText("Nenhum problema: a Versão pode ser publicada.").style.color).toBe("var(--sucesso)");
  });

  it("com um problema, o Publicar fica desligado com a frase do problema, sem o código da regra", async () => {
    const a = automacao();
    const problemas: ProblemaDeAutomacao[] = [{ regra: "RN-AUT-07", bloco: "acoes", indice: 1, mensagem: "A Ação 1 aponta para um Campo que saiu do Espaço (RN-AUT-07)." }];
    await montar(<PublicarAutomacaoDialog automation={a} rascunho={a.versions[0] as (typeof a.versions)[number]} vigente={undefined} problemas={problemas} onClose={() => undefined} report={() => undefined} />);
    const publicar = screen.getByRole("button", { name: "Publicar" });
    expect(desligado(publicar)).toBe(true);
    expect(publicar.getAttribute("title")).toBe("A Ação 1 aponta para um Campo que saiu do Espaço.");
    expect(screen.getAllByText("A Ação 1 aponta para um Campo que saiu do Espaço.").some((el) => el.closest("li") !== null)).toBe(true);
  });
});

// ── A manchete da Validação ─────────────────────────────────────────────────────────────────────

describe("Terceira passada · P3-9 (U-233): a manchete da Validação só é verde sem item nenhum", () => {
  const AVISO = { mensagem: "Nenhuma Ação desta Versão roda hoje.", tipo: "aviso" as const };

  it("sem item e sem pedido de tom neutro, verde", () => {
    render(<ListaDeProblemas itens={[]} semProblema="Nenhum problema." />);
    expect(screen.getByText("Nenhum problema.").style.color).toBe("var(--sucesso)");
  });

  it("com um aviso embaixo, a manchete sai do verde e o aviso continua", () => {
    render(<ListaDeProblemas itens={[AVISO]} semProblema="Nenhum problema impede a publicação." />);
    expect(screen.getByText("Nenhum problema impede a publicação.").style.color).toBe("var(--texto-2)");
    expect(screen.getByText("Nenhuma Ação desta Versão roda hoje.")).toBeTruthy();
  });

  it("com o tom neutro pedido (fora de uso), sem verde mesmo sem item", () => {
    render(<ListaDeProblemas itens={[]} semProblema="Nenhum problema na v1." neutra />);
    expect(screen.getByText("Nenhum problema na v1.").style.color).toBe("var(--texto-2)");
  });
});

// ── O campo que grava (o Metadado do Documento, os Atributos da Automação) ──────────────────────

function CampoComValor({ inicial, aoGravar }: { readonly inicial: string; readonly aoGravar: (v: string) => void }) {
  // O valor gravado volta normalizado, como o servidor devolve: a vírgula ganha o espaço.
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <label htmlFor="rotulos">Rótulos</label>
      <CampoQueGrava
        id="rotulos"
        valor={valor}
        onSave={(v) => {
          aoGravar(v);
          setValor(v.split(",").map((r) => r.trim()).filter(Boolean).join(", "));
        }}
      />
      <button type="button">fora</button>
    </>
  );
}

describe("CampoQueGrava: Esc desiste, e gravar não tira o foco (C7)", () => {
  it("digitar, Esc e sair do campo não grava nada; o texto volta ao gravado", () => {
    const aoGravar = vi.fn();
    render(<CampoComValor inicial="contrato" aoGravar={aoGravar} />);
    const campo = screen.getByLabelText("Rótulos") as HTMLInputElement;
    campo.focus();
    fireEvent.change(campo, { target: { value: "contrato, 2026" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(campo.value).toBe("contrato");
    fireEvent.blur(campo);
    expect(aoGravar).not.toHaveBeenCalled();
  });

  it("Esc sem edição não é do campo: segue adiante (o popup que fecha)", () => {
    const aoTeclar = vi.fn();
    render(
      <div onKeyDown={(e) => aoTeclar(e.key)}>
        <CampoComValor inicial="contrato" aoGravar={() => undefined} />
      </div>,
    );
    fireEvent.keyDown(screen.getByLabelText("Rótulos"), { key: "Escape" });
    expect(aoTeclar).toHaveBeenCalledWith("Escape");
  });

  it("Enter grava, o valor volta normalizado e o foco fica no MESMO campo (sem remontar)", () => {
    const aoGravar = vi.fn();
    render(<CampoComValor inicial="contrato" aoGravar={aoGravar} />);
    const campo = screen.getByLabelText("Rótulos") as HTMLInputElement;
    campo.focus();
    fireEvent.change(campo, { target: { value: "contrato,2026" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(aoGravar).toHaveBeenCalledWith("contrato,2026");
    expect(screen.getByLabelText("Rótulos")).toBe(campo);
    expect(document.activeElement).toBe(campo);
    expect(campo.value).toBe("contrato, 2026");
    // Sair depois do Enter não grava de novo o que já foi gravado.
    fireEvent.blur(campo);
    expect(aoGravar).toHaveBeenCalledTimes(1);
  });

  it("digitar de novo depois do Esc volta a gravar no blur", () => {
    const aoGravar = vi.fn();
    render(<CampoComValor inicial="contrato" aoGravar={aoGravar} />);
    const campo = screen.getByLabelText("Rótulos") as HTMLInputElement;
    campo.focus();
    fireEvent.change(campo, { target: { value: "x" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    fireEvent.change(campo, { target: { value: "contrato, nda" } });
    fireEvent.blur(campo);
    expect(aoGravar).toHaveBeenCalledWith("contrato, nda");
  });
});

/** O Resumo do Documento: o valor gravado volta como foi gravado. */
function ResumoQueQuebra({ inicial, aoGravar }: { readonly inicial: string; readonly aoGravar: (v: string) => void }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <label htmlFor="resumo">Resumo</label>
      <CampoQueGrava
        id="resumo"
        multilinha
        valor={valor}
        onSave={(v) => {
          aoGravar(v);
          setValor(v);
        }}
      />
      <button type="button">fora</button>
    </>
  );
}

/** O seletor da regra do fim de componentes.css que dá ao textarea multilinha a altura do toque no celular. */
const TEXTAREA_NO_TOQUE = '[data-multilinha="true"] > textarea.campo';

/** Cada regra do CSS com o seletor, as declarações e a cadeia de blocos em volta (`@layer …`, `@media …`). */
function regrasDoCss(css: string): { readonly seletor: string; readonly corpo: string; readonly dentroDe: readonly string[] }[] {
  const texto = css.replace(/\/\*[\s\S]*?\*\//g, (bloco) => bloco.replace(/[^\n]/g, " "));
  const pilha: { seletor: string; inicio: number }[] = [];
  const saida: { seletor: string; corpo: string; dentroDe: string[] }[] = [];
  let inicioDoSeletor = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "{") {
      pilha.push({ seletor: texto.slice(inicioDoSeletor, i).replace(/\s+/g, " ").trim(), inicio: i + 1 });
      inicioDoSeletor = i + 1;
    } else if (c === "}") {
      const aberta = pilha.pop();
      if (aberta) saida.push({ seletor: aberta.seletor, corpo: texto.slice(aberta.inicio, i), dentroDe: pilha.map((p) => p.seletor) });
      inicioDoSeletor = i + 1;
    } else if (c === ";") {
      inicioDoSeletor = i + 1;
    }
  }
  return saida;
}

const declaracoesDoCss = (corpo: string): Map<string, string> =>
  new Map(
    corpo
      .split(";")
      .filter((parte) => parte.includes(":"))
      .map((parte) => [parte.slice(0, parte.indexOf(":")).trim(), parte.slice(parte.indexOf(":") + 1).trim()] as const),
  );

describe("Terceira passada · P3-9 (U-237): o CampoQueGrava multilinha quebra o texto longo e grava como o de uma linha", () => {
  const LONGO = "Casos reais de alunos que dobraram o faturamento em seis meses, com os números de antes e de depois de cada um.";

  it("o controle é um textarea de uma linha que cresce com o texto, com o valor inteiro dentro", () => {
    render(<ResumoQueQuebra inicial={LONGO} aoGravar={() => undefined} />);
    const campo = screen.getByLabelText("Resumo");
    expect(campo.tagName).toBe("TEXTAREA");
    expect((campo as HTMLTextAreaElement).rows).toBe(1);
    expect((campo as HTMLTextAreaElement).value).toBe(LONGO);
    // O `autoGrow` do TextArea do sistema: cresce até o teto e só então rola por dentro.
    expect(campo.style.maxHeight).not.toBe("");
  });

  it("Enter grava sem quebrar linha e o foco fica no MESMO campo; sair depois não grava de novo", () => {
    const aoGravar = vi.fn();
    render(<ResumoQueQuebra inicial="" aoGravar={aoGravar} />);
    const campo = screen.getByLabelText("Resumo") as HTMLTextAreaElement;
    campo.focus();
    fireEvent.change(campo, { target: { value: LONGO } });
    // `false`: o padrão do Enter (a quebra de linha) foi cancelado.
    expect(fireEvent.keyDown(campo, { key: "Enter" })).toBe(false);
    expect(aoGravar).toHaveBeenCalledWith(LONGO);
    expect(screen.getByLabelText("Resumo")).toBe(campo);
    expect(document.activeElement).toBe(campo);
    expect(campo.value).not.toContain("\n");
    fireEvent.blur(campo);
    expect(aoGravar).toHaveBeenCalledTimes(1);
  });

  it("Esc desiste: o texto volta ao gravado e sair do campo não grava", () => {
    const aoGravar = vi.fn();
    render(<ResumoQueQuebra inicial={LONGO} aoGravar={aoGravar} />);
    const campo = screen.getByLabelText("Resumo") as HTMLTextAreaElement;
    campo.focus();
    fireEvent.change(campo, { target: { value: "Outro resumo" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(campo.value).toBe(LONGO);
    fireEvent.blur(campo);
    expect(aoGravar).not.toHaveBeenCalled();
  });

  it("a quebra de linha que chega colada vira espaço, como no campo de uma linha", () => {
    const aoGravar = vi.fn();
    render(<ResumoQueQuebra inicial="" aoGravar={aoGravar} />);
    const campo = screen.getByLabelText("Resumo") as HTMLTextAreaElement;
    campo.focus();
    fireEvent.change(campo, { target: { value: "Primeira linha\r\n\r\nSegunda linha \n terceira" } });
    expect(campo.value).toBe("Primeira linha Segunda linha terceira");
    fireEvent.blur(campo);
    expect(aoGravar).toHaveBeenCalledWith("Primeira linha Segunda linha terceira");
  });

  it("desligado, diz por quê, como o de uma linha", () => {
    render(
      <>
        <label htmlFor="r">Resumo</label>
        <CampoQueGrava id="r" multilinha valor={LONGO} onSave={() => undefined} motivo="Restaure o Documento antes de editar." />
      </>,
    );
    const campo = screen.getByLabelText("Resumo");
    expect(campo.getAttribute("aria-disabled")).toBe("true");
    expect(campo.getAttribute("title")).toBe("Restaure o Documento antes de editar.");
  });

  it("no celular, a altura do toque: o invólucro marca `data-multilinha`, e a regra do fim de componentes.css dá ao textarea o mínimo do `.alvo-toque`, no mesmo degrau", () => {
    render(<ResumoQueQuebra inicial={LONGO} aoGravar={() => undefined} />);
    const campo = screen.getByLabelText("Resumo");
    // O TextArea do sistema não leva o `.alvo-toque` do TextInput: abaixo de 768 px, quem dá os 44 px é a regra da marca.
    expect(campo.parentElement?.getAttribute("data-multilinha")).toBe("true");
    expect(campo.matches(TEXTAREA_NO_TOQUE)).toBe(true);

    const componentes = regrasDoCss(readFileSync(join(import.meta.dirname, "..", "..", "estilos", "componentes.css"), "utf8"));
    const doCampo = componentes.find((r) => r.seletor === TEXTAREA_NO_TOQUE);
    const doAlvo = componentes.find((r) => r.seletor === ".alvo-toque");
    expect(doCampo?.dentroDe).toEqual(["@layer components", "@media (max-width: 767px)"]);
    // A mesma camada e o mesmo degrau do `.alvo-toque`, com a mesma altura mínima.
    expect(doCampo?.dentroDe).toEqual(doAlvo?.dentroDe);
    expect(declaracoesDoCss(doCampo?.corpo ?? "").get("min-height")).toBe("var(--controle-h-lg)");
    expect(declaracoesDoCss(doAlvo?.corpo ?? "").get("min-height")).toBe("var(--controle-h-lg)");
  });

  it("sem a prop, nada muda: a linha de texto de sempre", () => {
    render(<CampoComValor inicial="contrato" aoGravar={() => undefined} />);
    const campo = screen.getByLabelText("Rótulos");
    expect(campo.tagName).toBe("INPUT");
    // Sem a marca: a altura do toque da linha de texto já vem do `.alvo-toque` do TextInput.
    expect(campo.parentElement?.hasAttribute("data-multilinha")).toBe(false);
    expect(campo.classList.contains("alvo-toque")).toBe(true);
  });
});
