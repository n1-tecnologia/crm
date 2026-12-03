// @vitest-environment jsdom
/**
 * Fase 10, 2.1.8 (EST-03) — as Configurações do contêiner em abas, com a aba na
 * URL. O teste monta `ContainerSettings` com o seed real e o `StoreProvider` de
 * verdade; só `next/navigation` é falso, e `useSearchParams` devolve um
 * `URLSearchParams` REAL por teste (molde de `visibilidade-na-tela.test.tsx`).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import {
  blockedAbove,
  createFieldDefinition,
  createTaskType,
  overrideStatusSet,
  setContainerBlock,
  setContainerFeature,
} from "@n1/dominio/operations/configuration";
import { createTask } from "@n1/dominio/operations";
import { createFolder, createList, createSpace } from "@n1/dominio/operations/structure";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { ContainerSettings, abaDasConfiguracoes } from "./container-settings";

const navegacao = vi.hoisted(() => ({
  params: new URLSearchParams(),
  replace: vi.fn(),
}));

/** Os Canais de `plataforma.canais` que `useCanais` devolve neste arquivo (15-12). */
const canaisDaTabela = vi.hoisted(() => ({ itens: [] as unknown[] }));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: (_filtro: unknown, opcoes?: { pausado?: boolean }) => ({
    data: opcoes?.pausado ? undefined : { ok: true, itens: canaisDaTabela.itens, total: canaisDaTabela.itens.length },
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: navegacao.replace, push: vi.fn() }),
  useSearchParams: () => navegacao.params,
}));

beforeEach(() => {
  navegacao.params = new URLSearchParams();
  navegacao.replace.mockReset();
});
afterEach(() => cleanup());

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

function montar(kind: "space" | "folder" | "list", id: string, estado: DataState = buildSeed()) {
  return render(
    <StoreProvider
      sessao={{ memberId: estado.workspace.ownerMemberId }}
      estadoInicial={{ data: estado, revisao: 1, ordens: {} }}
      transporte={TRANSPORTE}
    >
      <ContainerSettings kind={kind} id={id} />
    </StoreProvider>,
  );
}

const abaSelecionada = (): string => screen.getByRole("tab", { selected: true }).textContent ?? "";

describe("abaDasConfiguracoes — o fallback para `geral` (T-10-21)", () => {
  it("aceita só as chaves da lista fechada do nível e cai em `geral` no resto", () => {
    expect(abaDasConfiguracoes("campos", "list")).toBe("campos");
    expect(abaDasConfiguracoes("tipos-de-tarefa", "space")).toBe("tipos-de-tarefa");
    expect(abaDasConfiguracoes("formularios", "list")).toBe("formularios");
    expect(abaDasConfiguracoes("modelo-e-canais", "list")).toBe("modelo-e-canais");
    expect(abaDasConfiguracoes(null, "list")).toBe("geral");
    expect(abaDasConfiguracoes("", "list")).toBe("geral");
    expect(abaDasConfiguracoes("inexistente", "list")).toBe("geral");
    expect(abaDasConfiguracoes("formularios", "space")).toBe("geral");
    expect(abaDasConfiguracoes("modelo-e-canais", "folder")).toBe("geral");
    // 2.6.2 — a aba Visualizações existe nos três níveis.
    expect(abaDasConfiguracoes("visualizacoes", "list")).toBe("visualizacoes");
    expect(abaDasConfiguracoes("visualizacoes", "space")).toBe("visualizacoes");
    expect(abaDasConfiguracoes("visualizacoes", "folder")).toBe("visualizacoes");
  });
});

describe("ContainerSettings — a aba vem da URL", () => {
  it("?aba=campos abre a Lista direto em Campos, com o editor de Campos e sem o de Status", () => {
    navegacao.params = new URLSearchParams({ aba: "campos" });
    montar("list", "lst_prospeccao");

    expect(abaSelecionada()).toBe("Campos");
    expect(screen.getByRole("region", { name: "Campos herdados" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sobrescrever aqui" })).toBeNull();
  });

  it("?aba= ausente ou desconhecida cai em Geral, que traz a Identidade e o Ciclo de vida", () => {
    montar("list", "lst_prospeccao");
    expect(abaSelecionada()).toBe("Geral");
    cleanup();

    navegacao.params = new URLSearchParams({ aba: "inexistente" });
    montar("list", "lst_prospeccao");
    expect(abaSelecionada()).toBe("Geral");
  });

  it("Espaço com ?aba=formularios cai em Geral, e o Espaço não tem as abas só da Lista", () => {
    navegacao.params = new URLSearchParams({ aba: "formularios" });
    montar("space", "spc_com");

    expect(abaSelecionada()).toBe("Geral");
    expect(screen.queryByRole("tab", { name: "Formulários" })).toBeNull();
    expect(screen.queryByRole("tab", { name: "Modelo e Canais" })).toBeNull();
  });

  it("a Lista tem Visualizações depois de Tipos de Tarefa, e Formulários e Modelo e Canais no fim", () => {
    montar("list", "lst_prospeccao");
    const nomes = screen.getAllByRole("tab").map((aba) => aba.textContent);
    expect(nomes).toEqual(["Geral", "Status", "Funcionalidades", "Campos", "Tipos de Tarefa", "Visualizações", "Formulários", "Modelo e Canais"]);
  });

  it("o Espaço também tem a aba Visualizações, com o editor e a linha de origem", () => {
    navegacao.params = new URLSearchParams({ aba: "visualizacoes" });
    montar("space", "spc_com");

    expect(abaSelecionada()).toBe("Visualizações");
    expect(screen.getByText("Padrão da plataforma")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Visualização inicial" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Calendário" })).toBeTruthy();
  });

  it("clicar em Status faz router.replace com ?aba=status e scroll: false, mantendo os outros parâmetros", () => {
    navegacao.params = new URLSearchParams({ x: "1" });
    montar("list", "lst_prospeccao");

    fireEvent.click(screen.getByRole("tab", { name: "Status" }));

    expect(navegacao.replace).toHaveBeenCalledTimes(1);
    expect(navegacao.replace).toHaveBeenCalledWith("/?x=1&aba=status", { scroll: false });
  });

  it("o texto da tabela antiga não aparece em nenhuma das abas", () => {
    for (const aba of ["geral", "status", "funcionalidades", "campos", "tipos-de-tarefa", "visualizacoes", "formularios", "modelo-e-canais"]) {
      navegacao.params = new URLSearchParams({ aba });
      montar("list", "lst_prospeccao");
      expect(screen.queryByText(/Aspectos configuráveis/)).toBeNull();
      expect(screen.queryByText("Origem do valor")).toBeNull();
      cleanup();
    }
  });
});

/* ───────────── Task 2: a linha de origem, "Criado por" e o painel da aba ───────────── */

/** Um Espaço novo com uma Pasta e uma Lista: nenhum dado do seed interfere nas frases de origem. */
function cadeia() {
  const estado = buildSeed();
  const dono = estado.workspace.ownerMemberId;
  const espaco = createSpace(estado, dono, { name: "Operações novas" });
  if (!espaco.ok) throw new Error(espaco.error);
  const pasta = createFolder(estado, dono, { name: "Contratos", parentType: "space", parentId: espaco.value.id });
  if (!pasta.ok) throw new Error(pasta.error);
  const lista = createList(estado, dono, { name: "Vigentes", parentType: "folder", parentId: pasta.value.id });
  if (!lista.ok) throw new Error(lista.error);
  return { estado, dono, espacoId: espaco.value.id, pastaId: pasta.value.id, listaId: lista.value.id };
}

describe("ContainerSettings — a linha de origem de cada aba (D-16)", () => {
  it("Lista sem Conjunto próprio mostra \"Herdado de Espaço {nome}\"", () => {
    const { estado, listaId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("list", listaId, estado);

    expect(screen.getByText("Herdado de Espaço Operações novas")).toBeTruthy();
  });

  it("Lista com Conjunto próprio mostra \"Definido nesta Lista\" (segunda passada, U-048: era \"Definido aqui\")", () => {
    const { estado, dono, listaId } = cadeia();
    const r = overrideStatusSet(estado, dono, "list", listaId);
    if (!r.ok) throw new Error(r.error);
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("list", listaId, estado);

    expect(screen.getByText("Definido nesta Lista")).toBeTruthy();
    expect(screen.queryByText(/Herdado de/)).toBeNull();
  });

  it("Subpasta herda de Pasta: a palavra do tipo é \"Subpasta\"", () => {
    const { estado, dono, pastaId } = cadeia();
    const sub = createFolder(estado, dono, { name: "Aditivos", parentType: "folder", parentId: pastaId });
    if (!sub.ok) throw new Error(sub.error);
    const lista = createList(estado, dono, { name: "Abertos", parentType: "folder", parentId: sub.value.id });
    if (!lista.ok) throw new Error(lista.error);
    const sobrescreve = overrideStatusSet(estado, dono, "folder", sub.value.id);
    if (!sobrescreve.ok) throw new Error(sobrescreve.error);
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("list", lista.value.id, estado);

    expect(screen.getByText("Herdado de Subpasta Aditivos")).toBeTruthy();
  });

  it("Espaço que bloqueia o Conjunto: a Lista abaixo mostra \"Bloqueado por Espaço {nome}\" e a frase do domínio", () => {
    const { estado, dono, espacoId, listaId } = cadeia();
    const bloqueio = setContainerBlock(estado, dono, "space", espacoId, "statusSet", true);
    if (!bloqueio.ok) throw new Error(bloqueio.error);
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("list", listaId, estado);

    expect(screen.getByText("Bloqueado por Espaço Operações novas")).toBeTruthy();
    // A frase é a do domínio, literal: a mesma que a operação devolveria.
    const frase = blockedAbove(estado, "list", listaId, "statusSet");
    expect(frase).toContain("Espaço Operações novas bloqueia");
    expect(screen.getByText(`Somente leitura: ${frase}`)).toBeTruthy();
  });

  it("aba Funcionalidades bloqueada traz a frase do domínio uma vez só", () => {
    const { estado, dono, espacoId, listaId } = cadeia();
    const bloqueio = setContainerBlock(estado, dono, "space", espacoId, "features", true);
    if (!bloqueio.ok) throw new Error(bloqueio.error);
    navegacao.params = new URLSearchParams({ aba: "funcionalidades" });
    montar("list", listaId, estado);

    expect(screen.getByText("Bloqueado por Espaço Operações novas")).toBeTruthy();
    expect(screen.getAllByText(/Somente leitura: Espaço Operações novas bloqueia/)).toHaveLength(1);
    // Os interruptores ficam desligados pela mesma frase.
    for (const interruptor of screen.getAllByRole("switch")) expect(interruptor.hasAttribute("disabled") || interruptor.getAttribute("aria-disabled") === "true").toBe(true);
  });

  it("Campos de uma Pasta com 1 Campo próprio sob Espaço com 2: \"1 definido nesta Pasta · 2 herdados\"", () => {
    const { estado, dono, espacoId, pastaId } = cadeia();
    for (const nome of ["Região", "Segmento"]) {
      const r = createFieldDefinition(estado, dono, { name: nome, type: "text", definedAtType: "space", definedAtId: espacoId });
      if (!r.ok) throw new Error(r.error);
    }
    const propria = createFieldDefinition(estado, dono, { name: "Valor", type: "text", definedAtType: "folder", definedAtId: pastaId });
    if (!propria.ok) throw new Error(propria.error);
    navegacao.params = new URLSearchParams({ aba: "campos" });
    montar("folder", pastaId, estado);

    expect(screen.getByText("1 definido nesta Pasta · 2 herdados")).toBeTruthy();
  });

  it("Tipos de Tarefa sem Tipo próprio: o padrão da plataforma conta como herdado do Espaço e aparece uma vez só (WP4)", () => {
    const { estado, pastaId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "tipos-de-tarefa" });
    montar("folder", pastaId, estado);

    // Antes: "0 definidos aqui · 0 herdados" logo acima de um Tipo listado (escritor-A-13); desde a segunda passada (U-048) a contagem diz só o que existe.
    expect(screen.getByText("1 herdado")).toBeTruthy();
    const herdados = screen.getByRole("region", { name: "Tipos herdados" });
    expect(within(herdados).getByText("Tarefa")).toBeTruthy();
    expect(within(herdados).getByText(/padrão da plataforma · de Espaço Operações novas/)).toBeTruthy();
    // Um vazio só, e sem a lista acumulada repetindo o mesmo Tipo.
    expect(screen.getAllByText("Tarefa")).toHaveLength(1);
    expect(screen.getAllByText(/Nenhum Tipo/)).toHaveLength(1);
  });

  it("no Espaço, o Tipo padrão é dele: \"1 definido neste Espaço\", listado uma vez", () => {
    const { estado, espacoId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "tipos-de-tarefa" });
    montar("space", espacoId, estado);

    expect(screen.getByText("1 definido neste Espaço")).toBeTruthy();
    expect(screen.getAllByText("Tarefa")).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Tipos herdados" })).toBeNull();
  });

  it("Campos sem nada: um vazio só, sem a lista acumulada em cima (WP4, trabalho-35)", () => {
    const { estado, listaId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "campos" });
    montar("list", listaId, estado);

    expect(screen.getByText("Nenhum Campo definido neste nível.")).toBeTruthy();
    expect(screen.queryByText(/Nenhuma Definição de Campo/)).toBeNull();
    expect(screen.queryByText(/lista acumulada/)).toBeNull();
  });

  it("o ⋯ de cada Status tem ícone em todo item e o «Remover» depois do separador das destrutivas (WP4)", () => {
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("space", "spc_com");
    fireEvent.click(screen.getAllByRole("button", { name: /^Ações de / })[0]!);

    const menu = screen.getByRole("menu");
    for (const item of within(menu).getAllByRole("menuitem")) expect(item.querySelector("svg")).not.toBeNull();
    const remover = within(menu).getByRole("menuitem", { name: "Remover" });
    expect(remover.closest("li")?.previousElementSibling?.getAttribute("role")).toBe("separator");
  });

  it("Status herdados aparecem na aba, só leitura, com a frase sem \"contêiner\" (WP4, escritor-A-14)", () => {
    const { estado, listaId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("list", listaId, estado);

    const lista = screen.getByRole("list", { name: "Status de Operações novas" });
    expect(within(lista).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(screen.getByText(/Esta Lista usa os Status de Operações novas/)).toBeTruthy();
    expect(screen.queryByText(/contêiner/)).toBeNull();
  });
});

describe("ContainerSettings — Geral e o painel da aba", () => {
  it("a aba Geral mostra \"Criado por {nome}\" entre a Identidade e o Ciclo de vida", () => {
    montar("space", "spc_com");
    const criador = buildSeed().members.find((m) => m.id === buildSeed().spaces.find((s) => s.id === "spc_com")?.createdBy.id)?.displayName ?? "Sistema";
    expect(screen.getByText(`Criado por ${criador}`)).toBeTruthy();
  });

  it("o conteúdo da aba é um tabpanel ligado à aba ativa", () => {
    navegacao.params = new URLSearchParams({ aba: "campos" });
    montar("list", "lst_prospeccao");

    const painel = screen.getByRole("tabpanel");
    const aba = screen.getByRole("tab", { name: "Campos" });
    expect(aba.getAttribute("aria-controls")).toBe(painel.id);
    expect(painel.getAttribute("aria-labelledby")).toBe(aba.id);
    expect(within(painel).getByRole("region", { name: "Campos herdados" })).toBeTruthy();
  });

  it("contêiner inexistente diz o que faltou e oferece saída, sem falar em \"Contêiner\" (WP4, escritor-A-37)", () => {
    montar("list", "lst_que_nao_existe");
    expect(screen.getByText("Lista não encontrada.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Lista não encontrada");
    expect(screen.getByRole("link", { name: "Visão geral" }).getAttribute("href")).toBe("/estrutura");
    expect(screen.queryByText(/Contêiner/)).toBeNull();
    cleanup();

    montar("folder", "fld_que_nao_existe");
    expect(screen.getByText("Pasta não encontrada.")).toBeTruthy();
  });

  it("a edição da aba Geral sobrevive à troca de aba e o Salvar avisa que há alteração pendente (WP4, escritor-A-12)", () => {
    const estado = buildSeed();
    // As mesmas props a cada render: só a URL (`?aba=`) muda, como na troca de aba de verdade.
    const sessao = { memberId: estado.workspace.ownerMemberId };
    const inicial = { data: estado, revisao: 1, ordens: {} };
    const tela = () => (
      <StoreProvider sessao={sessao} estadoInicial={inicial} transporte={TRANSPORTE}>
        <ContainerSettings kind="space" id="spc_com" />
      </StoreProvider>
    );
    const { rerender } = render(tela());
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Rascunho que não pode sumir" } });
    expect(screen.getByText("Alterações não salvas.")).toBeTruthy();

    navegacao.params = new URLSearchParams({ aba: "status" });
    rerender(tela());
    expect(abaSelecionada()).toBe("Status");
    navegacao.params = new URLSearchParams({ aba: "geral" });
    rerender(tela());

    expect((screen.getByLabelText("Descrição") as HTMLTextAreaElement).value).toBe("Rascunho que não pode sumir");
  });

  it("o nome de um Tipo de Tarefa digitado a meio também sobrevive à troca de aba (WP4, escritor-A-12)", () => {
    const estado = buildSeed();
    const sessao = { memberId: estado.workspace.ownerMemberId };
    const inicial = { data: estado, revisao: 1, ordens: {} };
    const tela = () => (
      <StoreProvider sessao={sessao} estadoInicial={inicial} transporte={TRANSPORTE}>
        <ContainerSettings kind="space" id="spc_com" />
      </StoreProvider>
    );
    navegacao.params = new URLSearchParams({ aba: "tipos-de-tarefa" });
    const { rerender } = render(tela());
    fireEvent.change(screen.getByLabelText("Novo Tipo de Tarefa neste nível"), { target: { value: "Chamado a meio" } });

    navegacao.params = new URLSearchParams({ aba: "status" });
    rerender(tela());
    expect(abaSelecionada()).toBe("Status");
    // Escondido, fora da árvore de acessibilidade, mas montado.
    expect(screen.queryByRole("textbox", { name: "Novo Tipo de Tarefa neste nível" })).toBeNull();
    navegacao.params = new URLSearchParams({ aba: "tipos-de-tarefa" });
    rerender(tela());

    expect((screen.getByLabelText("Novo Tipo de Tarefa neste nível") as HTMLInputElement).value).toBe("Chamado a meio");
  });

  it("um Espaço sem cor não abre com «Alterações não salvas.»: a cor do rascunho é a mesma base do registro", () => {
    const estado = buildSeed();
    const dono = estado.workspace.ownerMemberId;
    const semCor = createSpace(estado, dono, { name: "Produto e Tecnologia" });
    if (!semCor.ok) throw new Error(semCor.error);
    expect(semCor.value.color).toBeUndefined();
    montar("space", semCor.value.id, estado);

    expect(screen.queryByText("Alterações não salvas.")).toBeNull();
    expect(screen.getByRole("button", { name: "Salvar" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("salvar a Identidade não tira o foco do botão nem remonta o formulário", () => {
    montar("space", "spc_com");
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Nova descrição" } });
    const salvar = screen.getByRole("button", { name: "Salvar" });
    salvar.focus();
    fireEvent.click(salvar);

    expect(screen.getByRole("button", { name: "Salvar" })).toBe(salvar);
    expect(document.activeElement).toBe(salvar);
    expect(screen.queryByText("Alterações não salvas.")).toBeNull();
  });
});

describe("ContainerSettings — Modelo e Canais pelos Canais da tabela (15-12, D-15-12)", () => {
  const canalDaTabela = (id: string, nome: string, identificadorExterno: string) => ({
    id,
    nome,
    tipo: "whatsapp",
    provedor: "whatsapp-nao-oficial",
    identificadorExterno,
    conexao: "conectada",
    conexaoSimulada: false,
    conectadaEm: null,
    estado: "ativo",
    arquivadoEm: null,
    configuradoPor: "mem_rafael",
    filaPadraoId: null,
    proprietarioPadraoId: null,
    origemPadraoId: null,
    gruposHabilitados: false,
    criadoPor: "mem_rafael",
    criadoEm: "2026-11-01T00:00:00.000Z",
    atualizadoEm: "2026-11-01T00:00:00.000Z",
  });

  function listaConversacional(): DataState {
    const estado = buildSeed();
    const lista = estado.lists.find((l) => l.id === "lst_prospeccao")!;
    lista.modeloDeTarefa = "conversacional";
    lista.canaisDeAtendimento = ["tab_1"];
    return estado;
  }

  it("a seção lista os Canais da tabela e o popup oferece só os que a Lista não usa, com o link de conectar", () => {
    canaisDaTabela.itens = [canalDaTabela("tab_1", "Suporte do Zap", "+5511977770001"), canalDaTabela("tab_2", "Comercial do Zap", "+5511977770002")];
    navegacao.params = new URLSearchParams({ aba: "modelo-e-canais" });
    montar("list", "lst_prospeccao", listaConversacional());

    expect(screen.getByRole("checkbox", { name: /Suporte do Zap/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("checkbox", { name: /Comercial do Zap/ }).getAttribute("aria-checked")).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: "Adicionar WhatsApp" }));

    const dialogo = screen.getByRole("dialog", { name: "Adicionar WhatsApp" });
    expect(within(dialogo).getByRole("radio", { name: /Comercial do Zap/ })).toBeTruthy();
    expect(within(dialogo).queryByRole("radio", { name: /Suporte do Zap/ })).toBeNull();
    expect(within(dialogo).getByRole("link", { name: "Conectar um Canal novo" }).getAttribute("href")).toBe(
      "/crm/caixa-de-entrada/configuracoes/canais/conectar",
    );
  });

  it("escolher o Canal no popup o marca na Lista (definirCanaisDaLista) e fecha o popup", () => {
    canaisDaTabela.itens = [canalDaTabela("tab_1", "Suporte do Zap", "+5511977770001"), canalDaTabela("tab_2", "Comercial do Zap", "+5511977770002")];
    navegacao.params = new URLSearchParams({ aba: "modelo-e-canais" });
    montar("list", "lst_prospeccao", listaConversacional());

    fireEvent.click(screen.getByRole("button", { name: "Adicionar WhatsApp" }));
    const dialogo = screen.getByRole("dialog", { name: "Adicionar WhatsApp" });
    fireEvent.click(within(dialogo).getByRole("radio", { name: /Comercial do Zap/ }));
    fireEvent.click(within(dialogo).getByRole("button", { name: "Marcar nesta Lista" }));

    expect(screen.getByText("Comercial do Zap marcado nesta Lista.")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: /Comercial do Zap/ }).getAttribute("aria-checked")).toBe("true");
  });
});

/* ── Segunda passada · G4 ─────────────────────────────────────────────────── */

describe("Segunda passada · Funcionalidades, Campos e Tipos (U-048, U-265, U-267)", () => {
  /** Um servidor que confirma: a gravação vira o estado (o foco depois de gravar é o que se prova). */
  const CONFIRMA: Transporte = {
    gravar: async (pedido) => ({ tipo: "estado", resultado: pedido.resultado, estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" } }),
    hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  };
  function montarConfirmando(kind: "space" | "folder" | "list", id: string, estado: DataState) {
    return render(
      <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={CONFIRMA}>
        <ContainerSettings kind={kind} id={id} />
      </StoreProvider>,
    );
  }

  it("Funcionalidades: a origem é dita uma vez, no topo; as linhas não repetem «herdada», e o tempo se chama «Rastrear tempo», como na Tarefa", () => {
    const { estado, pastaId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "funcionalidades" });
    montar("folder", pastaId, estado);
    expect(screen.getByText("Padrão da plataforma")).toBeTruthy();
    expect(screen.queryByText("herdada")).toBeNull();
    expect(screen.getByRole("switch", { name: /^Rastrear tempo/ })).toBeTruthy();
    expect(screen.queryByText(/Registro de Tempo/)).toBeNull();
  });

  it("com uma definida aqui, o topo conta «1 de 12 definida nesta Pasta» e diz de onde vêm as outras", () => {
    const { estado, dono, espacoId, pastaId } = cadeia();
    expect(setContainerFeature(estado, dono, "space", espacoId, "prioridade", false).ok).toBe(true);
    expect(setContainerFeature(estado, dono, "folder", pastaId, "estimativa", false).ok).toBe(true);
    navegacao.params = new URLSearchParams({ aba: "funcionalidades" });
    montar("folder", pastaId, estado);
    expect(screen.getByText("1 de 12 definida nesta Pasta")).toBeTruthy();
    expect(screen.getByText("as outras, herdadas de Espaço Operações novas e do padrão da plataforma")).toBeTruthy();
    // A marca fica só na linha definida aqui.
    expect(screen.getAllByText("Definida nesta Pasta")).toHaveLength(1);
  });

  it("«Voltar a herdar» de uma Funcionalidade confirma, diz como ela fica e devolve o foco à chave da linha", async () => {
    const { estado, dono, pastaId } = cadeia();
    expect(setContainerFeature(estado, dono, "folder", pastaId, "estimativa", false).ok).toBe(true);
    navegacao.params = new URLSearchParams({ aba: "funcionalidades" });
    montarConfirmando("folder", pastaId, estado);

    fireEvent.click(screen.getByRole("button", { name: "Voltar a herdar" }));
    const dialogo = screen.getByRole("alertdialog", { name: "Voltar a herdar “Estimativa”?" });
    expect(dialogo.textContent).toContain("passa a seguir o nível de cima: fica ligada.");
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Voltar a herdar" }));
    });
    expect(screen.queryByRole("button", { name: "Voltar a herdar" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("switch", { name: /^Estimativa/ }));
  });

  it("desligar «Rastrear tempo» com tempo lançado confirma antes, dizendo quantas Tarefas o perdem de vista", async () => {
    const { estado, dono, listaId } = cadeia();
    for (const titulo of ["Contrato A", "Contrato B"]) {
      const r = createTask(estado, dono, { listId: listaId, title: titulo });
      if (!r.ok) throw new Error(r.error);
      r.value.timeEntries.push({
        id: `te_${titulo}`,
        memberId: dono,
        start: "2026-11-01T10:00:00.000Z",
        end: "2026-11-01T10:30:00.000Z",
        durationMinutes: 30,
        createdBy: { kind: "member", id: dono },
      });
    }
    navegacao.params = new URLSearchParams({ aba: "funcionalidades" });
    montarConfirmando("list", listaId, estado);

    fireEvent.click(screen.getByRole("switch", { name: /^Rastrear tempo/ }));
    const dialogo = screen.getByRole("alertdialog", { name: "Desligar Rastrear tempo?" });
    expect(dialogo.textContent).toContain("2 Tarefas têm tempo lançado nesta Lista.");
    expect(dialogo.textContent).toContain("ficam guardados");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(screen.getByRole("switch", { name: /^Rastrear tempo/ }).getAttribute("aria-checked")).toBe("true");

    fireEvent.click(screen.getByRole("switch", { name: /^Rastrear tempo/ }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Desligar" }));
    });
    expect(screen.getByRole("switch", { name: /^Rastrear tempo/ }).getAttribute("aria-checked")).toBe("false");
  });

  it("U-267: «Editar» do Campo abre com o foco e a seleção no Nome, e Cancelar devolve o foco ao ⋯ do Campo", async () => {
    const { estado, dono, pastaId } = cadeia();
    const r = createFieldDefinition(estado, dono, { name: "Valor", type: "text", definedAtType: "folder", definedAtId: pastaId });
    if (!r.ok) throw new Error(r.error);
    navegacao.params = new URLSearchParams({ aba: "campos" });
    montarConfirmando("folder", pastaId, estado);

    fireEvent.click(screen.getByRole("button", { name: "Ações de Valor" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    });
    const nome = screen.getByRole("textbox", { name: "Nome" }) as HTMLInputElement;
    expect(document.activeElement).toBe(nome);
    expect([nome.selectionStart, nome.selectionEnd]).toEqual([0, "Valor".length]);
    const botoes = within(nome.closest("form") as HTMLElement)
      .getAllByRole("button")
      .map((b) => b.textContent);
    expect(botoes.indexOf("Cancelar")).toBeLessThan(botoes.indexOf("Salvar"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Valor" }));
  });

  it("U-267: «Renomear» do Tipo abre com o foco no Nome, com Cancelar antes de Salvar, e salvar devolve o foco ao ⋯", async () => {
    const { estado, dono, pastaId } = cadeia();
    const r = createTaskType(estado, dono, { name: "Bug", icon: "circle", definedAtType: "folder", definedAtId: pastaId });
    if (!r.ok) throw new Error(r.error);
    navegacao.params = new URLSearchParams({ aba: "tipos-de-tarefa" });
    montarConfirmando("folder", pastaId, estado);

    fireEvent.click(screen.getByRole("button", { name: "Ações de Bug" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Renomear" }));
    });
    const nome = screen.getByRole("textbox", { name: "Nome do Tipo" }) as HTMLInputElement;
    expect(document.activeElement).toBe(nome);
    const formulario = nome.closest("form") as HTMLElement;
    expect(within(formulario).getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancelar", "Salvar"]);
    fireEvent.change(nome, { target: { value: "Defeito" } });
    await act(async () => {
      fireEvent.click(within(formulario).getByRole("button", { name: "Salvar" }));
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de Defeito" }));
  });

  it("Terceira passada · P3-6 (U-021): «Novo Campo neste nível», «Novo Status» e «Novo Tipo de Tarefa neste nível» moram no topo da aba, antes do primeiro item", () => {
    const antes = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const { estado, dono, espacoId, pastaId } = cadeia();
    for (const nome of ["Solicitante", "Valor"]) {
      const r = createFieldDefinition(estado, dono, { name: nome, type: "text", definedAtType: "folder", definedAtId: pastaId });
      if (!r.ok) throw new Error(r.error);
    }
    const tipo = createTaskType(estado, dono, { name: "Bug", icon: "circle", definedAtType: "folder", definedAtId: pastaId });
    if (!tipo.ok) throw new Error(tipo.error);

    navegacao.params = new URLSearchParams({ aba: "campos" });
    montar("folder", pastaId, estado);
    const novoCampo = screen.getByRole("button", { name: "Novo Campo neste nível" });
    expect(antes(novoCampo, screen.getByText("Solicitante"))).toBe(true);
    // Aberto, o formulário também fica no topo, e a lista continua embaixo dele.
    fireEvent.click(novoCampo);
    expect(antes(screen.getByRole("button", { name: "Criar Campo" }), screen.getByText("Solicitante"))).toBe(true);
    cleanup();

    navegacao.params = new URLSearchParams({ aba: "tipos-de-tarefa" });
    montar("folder", pastaId, estado);
    expect(antes(screen.getByLabelText("Novo Tipo de Tarefa neste nível"), screen.getByText("Bug"))).toBe(true);
    cleanup();

    // O Espaço define o próprio Conjunto de Status: é onde o "Novo Status" aparece.
    navegacao.params = new URLSearchParams({ aba: "status" });
    montar("space", espacoId, estado);
    const primeiroStatus = screen.getAllByRole("button", { name: /^Ações de / })[0]!;
    expect(antes(screen.getByLabelText("Novo Status"), primeiroStatus)).toBe(true);
  });

  it("U-267: «Renomear» do Status segue o mesmo editor: foco no Nome, com rótulo, Cancelar antes de Salvar, e o foco volta ao ⋯", async () => {
    const { estado, espacoId } = cadeia();
    navegacao.params = new URLSearchParams({ aba: "status" });
    montarConfirmando("space", espacoId, estado);

    fireEvent.click(screen.getByRole("button", { name: "Ações de A fazer" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Renomear" }));
    });
    const nome = screen.getByRole("textbox", { name: "Nome do Status" }) as HTMLInputElement;
    expect(document.activeElement).toBe(nome);
    expect([nome.selectionStart, nome.selectionEnd]).toEqual([0, "A fazer".length]);
    const formulario = nome.closest("form") as HTMLElement;
    expect(within(formulario).getAllByRole("button").map((b) => b.textContent)).toEqual(["Cancelar", "Salvar"]);
    await act(async () => {
      fireEvent.click(within(formulario).getByRole("button", { name: "Cancelar" }));
    });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Ações de A fazer" }));
  });
});

/* ── Fechamento · Frente B (U-272): o selo do cabeçalho concorda com o contêiner ─────────────────────────────────── */

describe("ContainerSettings — o selo concorda com o contêiner (U-272)", () => {
  /**
   * O selo ao lado do título ("Configurações de X" e o selo). Terceira passada · P3-6: procurado no cabeçalho da tela
   * (`closest("header")`), e não dentro do h1, porque o U-063 do P3-2 tira o selo do h1; vale antes e depois da fusão.
   */
  const seloDoTitulo = () => screen.getByRole("heading", { level: 1 }).closest("header")?.querySelector(".selo")?.textContent;

  it("a Lista e a Pasta arquivadas dizem «arquivada»; o Espaço arquivado, «arquivado» (era «Lista B arquivado»)", () => {
    const estado = buildSeed();
    const lista = estado.lists.find((l) => l.id === "lst_prospeccao");
    const pasta = estado.folders.find((f) => f.id === "fld_propostas");
    const espaco = estado.spaces.find((s) => s.id === "spc_mkt");
    if (!lista || !pasta || !espaco) throw new Error("o seed mudou: falta a Lista, a Pasta ou o Espaço do teste");
    lista.lifecycle = "arquivado";
    pasta.lifecycle = "arquivado";
    espaco.lifecycle = "arquivado";

    montar("list", lista.id, estado);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain(`Configurações de ${lista.name}`);
    expect(seloDoTitulo()).toBe("arquivada");
    cleanup();

    montar("folder", pasta.id, estado);
    expect(seloDoTitulo()).toBe("arquivada");
    cleanup();

    montar("space", espaco.id, estado);
    expect(seloDoTitulo()).toBe("arquivado");
  });
});
