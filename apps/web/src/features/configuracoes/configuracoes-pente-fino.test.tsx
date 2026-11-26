// @vitest-environment jsdom
/**
 * Pente fino de 2026-11-24 — Configurações com identidade e ações que dizem de
 * quem são.
 *
 * U-183: a raiz se chama "Espaço de Trabalho", o nome que o painel de
 * Configurações da casca lhe dá, e não há uma segunda faixa de seções.
 * U-201/U-218/U-185: em Membros, Convidar é a ação da tela, "Transferir
 * propriedade" mora no fim do ⋯, a contagem diz o limite do plano e a ação da
 * linha diz de quem é. U-182/U-222: em Papéis, os módulos aparecem pelo que
 * falta, com o aviso de que ainda não restringem, e o ⋯ diz de que Papel é.
 * U-202: a Concessão em linguagem de gente, pelo tipo do Recurso e só com o nome
 * que quem olha vê. U-203: texto longo recolhe quando corta de fato.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Grant } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { RespostaDeGravacao, Transporte } from "@/dados/transporte";

// Terceira passada · P3-6: o `replace` é o mesmo em todo render (o teste do ⋯ de Membros confere o `?remover-membro=`).
const navegacao = vi.hoisted(() => ({ pathname: "/configuracoes/papeis", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => navegacao.pathname,
  useRouter: () => ({ replace: navegacao.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/dados/crm/sucessao", () => ({
  useSucessaoNoCrm: () => ({ data: undefined, error: undefined }),
  invalidarCrmDaSucessao: vi.fn(async () => undefined),
}));
// A raiz lê o Funil padrão e o total de Contatos da api: aqui, sem resposta ainda.
vi.mock("@/dados/crm/funis", () => ({ useFunis: () => ({ data: undefined }) }));
vi.mock("@/dados/crm/contatos", () => ({ useContatos: () => ({ data: undefined }) }));

import { SECOES_DAS_CONFIGURACOES } from "./secoes-das-configuracoes";
import { DeleteRoleDialog } from "./delete-role-dialog";
import { EFFECT_CLASS_LABEL, O_QUE_A_FERRAMENTA_FAZ } from "@/features/shell/format";
import { TextoRecolhivel } from "./texto-recolhivel";
import { fraseDaConcessao } from "@/features/membros/concessao";
import ConfiguracoesPage from "@/app/(shell)/configuracoes/page";
import CamposPage from "@/app/(shell)/configuracoes/campos/page";
import CatalogosPage from "@/app/(shell)/configuracoes/catalogos/page";
import IntegracoesPage from "@/app/(shell)/configuracoes/integracoes/page";
import MembrosPage from "@/app/(shell)/configuracoes/membros/page";
import PapeisPage from "@/app/(shell)/configuracoes/papeis/page";
import TagsPage from "@/app/(shell)/configuracoes/tags/page";

let state: DataState;

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  state = buildSeed();
  navegacao.pathname = "/configuracoes/papeis";
  navegacao.replace.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** `confirma`: o servidor devolve a cópia gravada, e o que a tela gravou fica. */
function comLoja(filho: React.ReactNode, confirma = false) {
  const transporte: Transporte = {
    gravar: confirma
      ? vi.fn(async (pedido): Promise<RespostaDeGravacao> => ({
          tipo: "estado",
          resultado: pedido.resultado,
          estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
        }))
      : vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return render(
    <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      {filho}
    </StoreProvider>,
  );
}

describe("a raiz das Configurações (U-183)", () => {
  beforeEach(() => {
    navegacao.pathname = "/configuracoes";
  });

  it("se chama Espaço de Trabalho, como no painel da casca, com o nome do Espaço ao lado; os cartões levam a cada seção", () => {
    comLoja(<ConfiguracoesPage />);
    expect(screen.getByRole("heading", { level: 1, name: "Espaço de Trabalho" })).toBeTruthy();
    expect(screen.getAllByText(state.workspace.name).length).toBeGreaterThan(0);
    for (const secao of SECOES_DAS_CONFIGURACOES) {
      expect(screen.getByRole("link", { name: new RegExp(`^${secao.titulo}`) }).getAttribute("href")).toBe(secao.href);
    }
  });

  it("não desenha uma segunda faixa de seções: a navegação é a do painel da casca", () => {
    comLoja(<ConfiguracoesPage />);
    expect(screen.queryByRole("navigation", { name: "Seções das Configurações" })).toBeNull();
  });
});

describe("Membros (U-201, U-218, U-185)", () => {
  beforeEach(() => {
    navegacao.pathname = "/configuracoes/membros";
  });

  it("Convidar é a ação à vista; Transferir propriedade fica no fim do ⋯", () => {
    comLoja(<MembrosPage />);
    expect(screen.getByRole("button", { name: "Convidar Membro" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Transferir propriedade" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ações" }));
    expect(screen.getByRole("menuitem", { name: /Transferir propriedade/ })).toBeTruthy();
  });

  it("a contagem diz quantos Membros e o limite do plano, por extenso, com o termo do glossário", () => {
    comLoja(<MembrosPage />);
    const ativos = state.members.filter((m) => m.state !== "removido").length;
    expect(screen.getByText(new RegExp(`^${ativos} Membros · limite do plano: ${state.workspace.limits.members}`))).toBeTruthy();
  });

  it("Terceira passada · P3-6 (U-201): encerrar mora no ⋯ da linha, que diz de quem é, em vermelho; o da Proprietária fica desligado com o motivo", () => {
    comLoja(<MembrosPage />);
    const dono = state.members.find((m) => m.id === state.workspace.ownerMemberId)!;
    const outro = state.members.find((m) => m.state === "ativo" && m.id !== dono.id)!;
    // Nenhuma ação destrutiva à vista na linha: nem o ícone do WP6b, nem um "Encerrar" solto.
    expect(screen.queryByRole("button", { name: /^Encerrar/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: `Ações de ${outro.displayName}` }));
    const doOutro = within(screen.getByRole("menu", { name: `Ações de ${outro.displayName}` })).getAllByRole("menuitem");
    expect(doOutro.map((item) => item.textContent)).toEqual(["Encerrar a participação…"]);
    expect(doOutro[0]!.getAttribute("data-destrutivo")).toBe("true");
    expect(doOutro[0]!.getAttribute("aria-disabled")).toBeNull();
    expect(doOutro[0]!.querySelector("svg")).not.toBeNull();
    // Escolher abre a sucessão pelo endereço, como antes (D04): o diálogo e o ?remover-membro= não mudam.
    fireEvent.click(doOutro[0]!);
    expect(navegacao.replace).toHaveBeenLastCalledWith(`?remover-membro=${outro.id}`, { scroll: false });

    fireEvent.click(screen.getByRole("button", { name: `Ações de ${dono.displayName}` }));
    const daDona = within(screen.getByRole("menu", { name: `Ações de ${dono.displayName}` })).getByRole("menuitem", { name: /^Encerrar a participação…/ });
    expect(daDona.getAttribute("aria-disabled")).toBe("true");
    const motivo = document.getElementById(daDona.getAttribute("aria-describedby") ?? "");
    expect(motivo?.textContent).toMatch(/^Transfira a propriedade do Espaço de Trabalho antes de encerrar esta participação/);
    fireEvent.click(daDona);
    expect(navegacao.replace).not.toHaveBeenCalledWith(`?remover-membro=${dono.id}`, { scroll: false });
  });
});

describe("Papéis (U-182, U-222, U-185)", () => {
  it("diz uma vez que os módulos ainda não restringem, e os Papéis com todos os módulos dizem só isso", () => {
    comLoja(<PapeisPage />);
    expect(screen.getAllByText(/ainda não restringem o acesso/)).toHaveLength(1);
    expect(screen.getAllByText("Todos os módulos").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Um Papel de sistema é imutável/)).toBeNull();
    expect(screen.getByText("Vêm com o Espaço de Trabalho e não se editam.")).toBeTruthy();
  });

  it("o Papel personalizado tem um ⋯ com o nome dele, com Editar e Excluir no fim", () => {
    const base = state.roles.find((r) => r.base === "membro" && r.system)!;
    state.roles.push({ ...base, id: "role_teste_pf", name: "Aprovador", system: false, modulos: ["trabalho", "crm"] } as DataState["roles"][number]);
    comLoja(<PapeisPage />);
    fireEvent.click(screen.getByRole("button", { name: "Ações do Papel Aprovador" }));
    const itens = screen.getAllByRole("menuitem").map((item) => item.textContent ?? "");
    expect(itens[0]).toMatch(/^Editar/);
    expect(itens.at(-1)).toMatch(/^Excluir/);
    // O Papel sem todos os módulos mostra o que falta.
    expect(screen.getByText("todos, menos")).toBeTruthy();
  });

  it("Terceira passada · P3-6 (U-182): a regra do teto é dita uma vez, no alto dos personalizados, e o selo de cada cartão fica", () => {
    comLoja(<PapeisPage />);
    // Nenhum cartão repete o que o selo "teto …" ao lado do nome já diz.
    expect(screen.queryByText(/Nunca pode mais do que o Papel/)).toBeNull();
    expect(screen.queryByText(/que é a base dele/)).toBeNull();
    expect(screen.getAllByText(/nunca pode mais do que ele/)).toHaveLength(1);
    expect(screen.getByText("teto Membro")).toBeTruthy();
    // Os Papéis de sistema continuam com a descrição da base.
    expect(screen.getByText("Governa o Espaço de Trabalho: Membros, Papéis, Integrações e a lixeira.")).toBeTruthy();
  });

  it("Terceira passada · P3-6 (U-182): o nome de cada Papel é um título de nível 2, logo abaixo do h1, e a tela não tem nível 3", () => {
    comLoja(<PapeisPage />);
    const titulos = screen.getAllByRole("heading", { level: 2 }).map((titulo) => titulo.textContent ?? "");
    for (const papel of state.roles) expect(titulos.some((titulo) => titulo.startsWith(papel.name))).toBe(true);
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1, name: /^Papéis/ })).toBeTruthy();
  });

  it("Terceira passada · P3-6 (U-182): no Excluir de um Papel que um Agente tem, a dica do destino dos Agentes não fala em «titular»", () => {
    const papel = state.roles.find((r) => !r.system)!;
    state.agents[0] = { ...state.agents[0]!, roleId: papel.id };
    comLoja(<DeleteRoleDialog roleId={papel.id} onClose={() => {}} onDone={() => {}} />);
    const dialogo = screen.getByRole("alertdialog", { name: `Excluir o Papel “${papel.name}”` });
    expect(within(dialogo).getByText("Proprietário e Administrador não aparecem: um Agente nunca tem esses Papéis.")).toBeTruthy();
    expect(dialogo.textContent ?? "").not.toMatch(/titular/);
  });
});

describe("fraseDaConcessao (U-202)", () => {
  const concessao = (extra: Partial<Grant>): Grant =>
    ({ id: "g1", workspaceId: "ws", subjectKind: "member", subjectId: "m", action: "editar", resourceType: "space", resourceId: "", scope: "subarvore", origin: "concessaoDireta", grantedBy: "m", grantedAt: "2026-11-24T00:00:00.000Z", ...extra }) as Grant;

  const dono = () => state.workspace.ownerMemberId;

  it("fala como gente: o verbo, o Recurso pelo nome e o alcance", () => {
    const espaco = state.spaces[0]!;
    const lista = state.lists[0]!;
    expect(fraseDaConcessao(state, concessao({ resourceId: espaco.id }), dono())).toBe(`Pode editar o Espaço ${espaco.name} e tudo dentro dele.`);
    expect(fraseDaConcessao(state, concessao({ action: "comentar", resourceType: "list", resourceId: lista.id, scope: "registro" }), dono())).toBe(
      `Pode comentar na Lista ${lista.name}.`,
    );
    expect(fraseDaConcessao(state, concessao({ action: "ver", resourceType: "list", resourceId: lista.id, scope: "registro", origin: "compartilhamento" }), dono())).toBe(
      `Pode ver a Lista ${lista.name} (compartilhamento).`,
    );
    // Com o verbo que pede "em", o alcance também leva a preposição.
    expect(fraseDaConcessao(state, concessao({ action: "criar", resourceType: "list", resourceId: lista.id }), dono())).toBe(
      `Pode criar na Lista ${lista.name} e em tudo dentro dela.`,
    );
  });

  it("a Concessão sobre uma Tarefa diz a Tarefa pelo título, com as Subtarefas no alcance; quem não a vê, não lê o título", () => {
    const tarefa = state.tasks.find((t) => t.parentTaskId === undefined)!;
    const sobreATarefa = concessao({ action: "comentar", resourceType: "task", resourceId: tarefa.id });
    expect(fraseDaConcessao(state, sobreATarefa, dono())).toBe(`Pode comentar na Tarefa ${tarefa.title} e nas Subtarefas dela.`);
    // Um Convidado sem acesso nenhum à Tarefa: o tipo fica, o título não.
    const convidado = state.roles.find((r) => r.base === "convidado")!;
    state.members.push({ ...state.members[0]!, id: "mem_convidado_pf", roleId: convidado.id, displayName: "Convidado do teste" });
    expect(fraseDaConcessao(state, sobreATarefa, "mem_convidado_pf")).toBe("Pode comentar em uma Tarefa que você não vê e nas Subtarefas dela.");
  });

  it("um registro do CRM (que não mora no estado) sai pelo tipo, e o que não contém nada não ganha 'e tudo dentro'", () => {
    expect(fraseDaConcessao(state, concessao({ action: "ver", resourceType: "deal", resourceId: "neg_qualquer" }), dono())).toBe("Pode ver um Negócio.");
    expect(fraseDaConcessao(state, concessao({ action: "comentar", resourceType: "conversation", resourceId: "cnv_qualquer", scope: "registro" }), dono())).toBe(
      "Pode comentar em uma Conversa.",
    );
  });

  it("a Pasta dentro de outra Pasta é Subpasta", () => {
    const pai = state.folders.find((f) => f.parentType === "space" && f.lifecycle === "ativo" && !f.isPrivate)!;
    state.folders.push({ ...pai, id: "fld_sub_pf", name: "Contratos 2026", parentType: "folder", parentId: pai.id });
    expect(fraseDaConcessao(state, concessao({ resourceType: "folder", resourceId: "fld_sub_pf" }), dono())).toBe(
      "Pode editar a Subpasta Contratos 2026 e tudo dentro dela.",
    );
  });
});

describe("TextoRecolhivel (U-203)", () => {
  /** O jsdom não mede: a altura que o texto pede e a que as três linhas dão vêm daqui. */
  function medidas(pedida: number, caixa: number): void {
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => pedida });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => caixa });
  }
  afterEach(() => {
    delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
    delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
  });

  it("o texto que corta nasce em três linhas, com Ver tudo e Ver menos, que dizem o estado e de que texto são", () => {
    medidas(240, 60);
    const longo = Array.from({ length: 14 }, (_, i) => `Fase ${i + 1}: o que se faz nesta fase do projeto.`).join("\n");
    render(<TextoRecolhivel texto={longo} contexto="do conteúdo de Onboarding" />);
    const paragrafo = screen.getByText(/Fase 1:/);
    expect(paragrafo.className).toContain("line-clamp-3");
    expect(paragrafo.className).toContain("whitespace-pre-line");
    const verTudo = screen.getByRole("button", { name: "Ver tudo do conteúdo de Onboarding" });
    expect(verTudo.getAttribute("aria-expanded")).toBe("false");
    expect(verTudo.getAttribute("aria-controls")).toBe(paragrafo.id);
    fireEvent.click(verTudo);
    expect(screen.getByText(/Fase 1:/).className).not.toContain("line-clamp-3");
    const verMenos = screen.getByRole("button", { name: "Ver menos do conteúdo de Onboarding" });
    expect(verMenos.getAttribute("aria-expanded")).toBe("true");
  });

  it("decide pela medida, não pela contagem: um texto comprido que cabe nas três linhas não ganha Ver tudo", () => {
    medidas(60, 60);
    render(<TextoRecolhivel texto={"Uma descrição comprida que cabe inteira numa coluna larga. ".repeat(8)} />);
    expect(screen.queryByRole("button", { name: /Ver tudo/ })).toBeNull();
  });
});

/** O texto como trecho literal de uma expressão regular (nomes com parênteses, como "Agenda (Google)"). */
const literal = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("Integrações (U-181, U-185, PADRÕES §12)", () => {
  beforeEach(() => {
    navegacao.pathname = "/configuracoes/integracoes";
  });

  it("o botão diz de qual Integração é; conectar pede confirmação e, conectada, o foco vai ao ⋯ do cartão", async () => {
    const fora = state.integrations.find((i) => i.state === "desconectada")!;
    comLoja(<IntegracoesPage />, true);
    fireEvent.click(screen.getByRole("button", { name: `Conectar ${fora.name}` }));
    const dialogo = screen.getByRole("alertdialog", { name: new RegExp(`^Conectar “${literal(fora.name)}”\\?$`) });
    expect(within(dialogo).getByText(/A conta e a credencial do outro sistema não mudam por aqui/)).toBeTruthy();
    // Antes de confirmar, nada mudou.
    expect(screen.getByRole("button", { name: `Conectar ${fora.name}` })).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Conectar" }));
    });
    expect(screen.queryByRole("button", { name: `Conectar ${fora.name}` })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: `Ações de ${fora.name}` }));
  });

  it("cancelar a confirmação não conecta", () => {
    const fora = state.integrations.find((i) => i.state === "desconectada")!;
    comLoja(<IntegracoesPage />, true);
    fireEvent.click(screen.getByRole("button", { name: `Conectar ${fora.name}` }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("button", { name: `Conectar ${fora.name}` })).toBeTruthy();
  });

  it("cada Ferramenta diz o que faz nas palavras do dicionário único (o mesmo da descrição dos Plugins da IA)", () => {
    expect(Object.keys(O_QUE_A_FERRAMENTA_FAZ).sort()).toEqual(Object.keys(EFFECT_CLASS_LABEL).sort());
    comLoja(<IntegracoesPage />);
    for (const id of ["erp_consultar_fatura", "agenda_criar_evento"]) {
      const ferramenta = state.tools.find((t) => t.id === id)!;
      const linha = screen.getByText(ferramenta.name, { exact: false }).closest("li") as HTMLElement;
      expect(linha.textContent).toContain(`· ${O_QUE_A_FERRAMENTA_FAZ[ferramenta.effectClass]}`);
    }
  });

  it("a faixa do topo diz a frase inteira, sem mandar usar Conectar", () => {
    comLoja(<IntegracoesPage />);
    const fora = state.integrations.filter((i) => i.state !== "conectada").length;
    const faixa = screen.getByText(
      fora === 1 ? /^1 Integração está fora do ar: o que depende dela para de funcionar/ : new RegExp(`^${fora} Integrações estão fora do ar: o que depende delas`),
    );
    expect(faixa.textContent).not.toMatch(/Use|Conectar/);
  });
});

describe("Tags (U-215, PADRÕES §10)", () => {
  const tag = (id: string, name: string, lifecycle: "ativo" | "arquivado" | "naLixeira" = "ativo") =>
    ({ id, workspaceId: state.workspace.id, name, color: "#7c3aed", lifecycle }) as DataState["tags"][number];
  /** O motivo do botão desligado, como o leitor de tela o ouve (a descrição). */
  const motivoDe = (botao: HTMLElement) =>
    (botao.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");

  beforeEach(() => {
    navegacao.pathname = "/configuracoes/tags";
  });

  it("o nome que o domínio recusaria desliga Criar Tag com o motivo; o parecido só sem acento só avisa", () => {
    state.tags.push(tag("tag_pf_1", "Viagem a trabalho"));
    comLoja(<TagsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nova Tag" }));
    const nome = screen.getByRole("textbox", { name: /^Nome/ });
    fireEvent.change(nome, { target: { value: "  viagem A trabalho " } });
    const criar = screen.getByRole("button", { name: "Criar Tag" });
    expect(criar.getAttribute("aria-disabled")).toBe("true");
    expect(motivoDe(criar)).toContain("Já existe uma Tag “Viagem a trabalho”.");
    fireEvent.change(nome, { target: { value: "Viagem à trabalho" } });
    expect(screen.getByRole("button", { name: "Criar Tag" }).getAttribute("aria-disabled")).not.toBe("true");
    expect(screen.getByText("Há uma Tag de nome parecido, “Viagem a trabalho”.")).toBeTruthy();
  });

  it("a Tag na lixeira não conta: o domínio deixa repetir o nome dela", () => {
    state.tags.push(tag("tag_pf_2", "Prioridade fiscal", "naLixeira"));
    comLoja(<TagsPage />);
    fireEvent.click(screen.getByRole("button", { name: "Nova Tag" }));
    fireEvent.change(screen.getByRole("textbox", { name: /^Nome/ }), { target: { value: "Prioridade fiscal" } });
    expect(screen.getByRole("button", { name: "Criar Tag" }).getAttribute("aria-disabled")).not.toBe("true");
  });

  it("Fechamento · Frente B (U-272): a coluna Estado concorda com a Tag, «ativa» no texto e «arquivada» no selo", () => {
    state.tags.push(tag("tag_pf_3", "Cliente recorrente"), tag("tag_pf_4", "Campanha de inverno", "arquivado"));
    comLoja(<TagsPage />);
    fireEvent.click(screen.getByLabelText(/^Mostrar arquivadas/));
    const estadoDa = (nome: string) => {
      const linha = screen.getByText(nome).closest("tr") as HTMLElement;
      const celulas = linha.querySelectorAll("td");
      return celulas[3]?.textContent;
    };
    expect(estadoDa("Cliente recorrente")).toBe("ativa");
    expect(estadoDa("Campanha de inverno")).toBe("arquivada");
    // Nenhuma linha da coluna fica no masculino.
    const estados = [...document.querySelectorAll("tbody tr")].map((linha) => linha.querySelectorAll("td")[3]?.textContent);
    expect(estados).not.toContain("ativo");
    expect(estados).not.toContain("arquivado");
  });
});

describe("Campos e Catálogos (U-199, U-200, U-208)", () => {
  it("com a família Contato, a seção de CRM diz que o Campo de CRM ainda não se cria aqui, mesmo com Campos na tabela", () => {
    navegacao.pathname = "/configuracoes/campos";
    comLoja(<CamposPage />);
    fireEvent.click(screen.getByRole("combobox", { name: "Família" }));
    fireEvent.click(screen.getByRole("option", { name: "Contato" }));
    expect(screen.getByText(/Um Campo de CRM vale para todos os registros da família no Espaço de Trabalho, e ainda não se cria por aqui\./)).toBeTruthy();
    expect(screen.getByText("Resumo do perfil")).toBeTruthy();
    // A contagem do cabeçalho usa o termo do glossário.
    expect(screen.getByText(/ de \d+ Campos$/)).toBeTruthy();
  });

  it("Terceira passada · P3-6 (U-199): o Tipo e o número do Preenchido não quebram; a linha dos valores arquivados continua podendo quebrar", () => {
    navegacao.pathname = "/configuracoes/campos";
    comLoja(<CamposPage />);
    // Sentinela de classe: o jsdom não mede, e a altura da tabela em 1366 (CNPJ numa linha só) é da r3.
    const tabela = screen.getAllByRole("table")[0]!;
    const linhas = within(tabela).getAllByRole("row").slice(1);
    expect(linhas.length).toBeGreaterThan(0);
    for (const linha of linhas) {
      const celulas = within(linha).getAllByRole("cell");
      expect(celulas[1]!.classList.contains("whitespace-nowrap")).toBe(true);
      const numero = celulas[3]!.querySelector(".app-numero");
      if (numero) expect(numero.classList.contains("whitespace-nowrap")).toBe(true);
    }
    expect(document.querySelector(".app-numero.block.whitespace-nowrap")).toBeNull();
  });

  it("a seção vazia de Catálogos diz só que está vazia: o cabeçalho já diz que os itens não se criam aqui", () => {
    navegacao.pathname = "/configuracoes/catalogos";
    state.catalog = state.catalog.filter((item) => item.kind !== "motivoGanho");
    comLoja(<CatalogosPage />);
    expect(screen.getByText("Nenhum item em Motivos de Ganho.")).toBeTruthy();
    expect(screen.queryByText("Ainda não dá para acrescentar itens por esta tela.")).toBeNull();
  });
});

describe("o aviso dos módulos, uma vez só (U-222)", () => {
  it("no diálogo de Papel, a frase diz que os módulos ainda são informativos, sem a pílula repetindo", () => {
    comLoja(<PapeisPage />);
    fireEvent.click(screen.getByRole("button", { name: "Novo Papel" }));
    const dialogo = screen.getByRole("dialog", { name: "Novo Papel" });
    expect(within(dialogo).getAllByText(/ainda não restringem|ainda são só informativos/)).toHaveLength(1);
  });
});
