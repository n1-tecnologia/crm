// @vitest-environment jsdom
/**
 * 14-16 Task 2 — os três gestos da ficha da Tarefa conversacional chamam as rotas
 * REST (trocar o Canal, ligar o Negócio, criar o Negócio) e re-hidratam o store
 * depois (A5). Nada de `run()` com as operações antigas. A api é falsa: as
 * funções de `dados/crm/tarefas-conversacionais` e os hooks de Canais, Negócios,
 * Funis e Contato são mocks. A Tarefa é a do seed (`tsk_lst_funil_sdr_deal_sdr_2`);
 * o resumo mockado traz ids novos, e a Lista dela atende pelos Canais novos.
 * Molde de `tarefa-completa-resumo.test.tsx`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { montarTarefaConversacional } from "./tarefa-conversacional-de-teste";
import type { Canal } from "@n1/dominio/crm/canais";
import type { ResumoDaTarefaConversacional } from "@n1/dominio/crm/resumo-da-tarefa";
import type { DataState } from "@n1/dominio/state";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { TarefaCompleta } from "@/features/estrutura/tarefa-completa";

const { resumo, conversa, trocar, vincular, criarNegocio, rehidratar, nomes, modelos } = vi.hoisted(() => ({
  resumo: { atual: undefined as unknown },
  /** 15-25: o que `POST /crm/nomes` responderia por `tipo:id`, e o que a ficha pediu. */
  nomes: { porAlvo: new Map<string, string | null>(), pedidos: [] as Array<{ tipo: string; id: string }> },
  /** `undefined` = verificando, `null` = sem Conversa aberta, `{ id }` = há uma. */
  conversa: { atual: { id: "cv_1" } as { id: string } | null | undefined },
  /** O que `useModelosEnviaveis` devolve para o Canal oficial (7.3.5). */
  modelos: { enviaveis: [] as unknown[], carregando: false },
  trocar: vi.fn(),
  vincular: vi.fn(),
  criarNegocio: vi.fn(),
  rehidratar: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/tarefas/x",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/dados/store", async (original) => ({
  ...(await original<typeof import("@/dados/store")>()),
  useRehidratar: () => rehidratar,
}));

// 15-25: o fio de Mensagens é testado à parte; aqui só interessa COM QUE ids a ficha o monta.
vi.mock("@/features/crm/conversation-thread", async (original) => ({
  ...(await original<typeof import("@/features/crm/conversation-thread")>()),
  ConversationThread: (props: Record<string, unknown>) => (
    <div
      data-testid="fio-da-conversa"
      data-conversa-id={String(props.conversaId ?? "")}
      data-contato-id={String(props.contatoId ?? "")}
      data-tarefa-id={String(props.tarefaId ?? "")}
      data-canal-selecionado={String(props.canalSelecionado ?? "")}
      data-conversa-fixa-id={String(props.conversaFixaId ?? "")}
      data-canais-da-lista={Array.isArray(props.canaisDaListaIds) ? props.canaisDaListaIds.join(",") : ""}
    >
      {/* 5.2.1: o "Responder por" do fio, ao escolher outro Canal, chama este callback da ficha. */}
      {typeof props.aoTrocarCanalDaTarefa === "function" ? (
        <button type="button" onClick={() => (props.aoTrocarCanalDaTarefa as (canalId: string) => void)("ck_novo_2")}>
          escolher outro Canal no fio
        </button>
      ) : null}
    </div>
  ),
}));
vi.mock("@/dados/crm/nomes", async (original) => ({
  ...(await original<typeof import("@/dados/crm/nomes")>()),
  useNomesDoCrm: (alvos: ReadonlyArray<{ tipo: string; id: string }>) => {
    nomes.pedidos.push(...alvos);
    return { porAlvo: nomes.porAlvo, carregando: false };
  },
}));

vi.mock("@/dados/crm/tarefas-conversacionais", () => ({
  useResumoDaTarefa: () => resumo.atual,
  useConversaAbertaDoPar: () => ({ conversa: conversa.atual }),
  trocarCanalDaTarefa: trocar,
  vincularNegocioATarefa: vincular,
  criarNegocioDaTarefa: criarNegocio,
}));

const canal = (id: string, nome: string, tipo: Canal["tipo"], conexao: Canal["conexao"] = "conectada", provedor = "whatsapp-nao-oficial"): Canal =>
  ({ id, nome, tipo, provedor, conexao, estado: "ativo" }) as unknown as Canal;

// 7.3.5: os modelos do Canal oficial vêm de `useModelosEnviaveis`; os outros provedores nunca os pedem.
vi.mock("@/dados/crm/modelos", () => ({
  useModelosEnviaveis: (canalDoPar: { provedor: string } | undefined) => ({
    oficial: canalDoPar?.provedor === "whatsapp-cloud",
    enviaveis: canalDoPar?.provedor === "whatsapp-cloud" ? modelos.enviaveis : [],
    carregando: canalDoPar?.provedor === "whatsapp-cloud" && modelos.carregando,
  }),
}));

vi.mock("@/dados/crm/contatos", () => ({
  useContato: () => ({
    data: {
      contato: { id: "ct_novo_77", nome: "Helena", sobrenome: "Prado", estado: "ativo" },
      identificadores: [
        { id: "i1", tipo: "whatsapp", valor: "5511999990000" },
        { id: "i2", tipo: "email", valor: "helena@exemplo.com" },
      ],
      vinculos: [],
    },
  }),
}));
vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({
    data: {
      ok: true,
      total: 3,
      itens: [
        canal("ck_novo_1", "Atendimento do Resumo", "whatsapp"),
        canal("ck_novo_2", "E-mail do Suporte", "email"),
        canal("ck_novo_3", "WhatsApp oficial da Escola", "whatsapp", "conectada", "whatsapp-cloud"),
      ],
    },
  }),
}));
// U-014: o Valor do Negócio passa pela regra de verdade (`valorDigitadoParaDecimal`); só a leitura é falsa.
vi.mock("@/dados/crm/negocios", async (original) => ({
  ...(await original<typeof import("@/dados/crm/negocios")>()),
  useNegocios: () => ({
    data: {
      ok: true,
      total: 2,
      itens: [
        { id: "ng_novo_5", titulo: "Proposta do Resumo" },
        { id: "ng_novo_9", titulo: "Outro negócio aberto" },
      ],
    },
  }),
}));
vi.mock("@/dados/crm/funis", () => ({
  useFunis: () => ({ data: { ok: true, total: 1, itens: [{ funil: { id: "fn_novo_1", nome: "Funil de Vendas Novo" }, totalEtapas: 3, negociosAbertos: 0 }] } }),
}));

const TAREFA = "tsk_lst_funil_sdr_deal_sdr_2";

const RESUMO: ResumoDaTarefaConversacional = {
  taskId: TAREFA,
  contato: { id: "ct_novo_77", nome: "Helena Prado do Resumo" },
  canal: { id: "ck_novo_1", nome: "Atendimento do Resumo", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", conexao: "conectada" },
  ultimaMensagem: null,
  negocio: { id: "ng_novo_5", titulo: "Proposta do Resumo", etapa: "Etapa do Resumo" },
  empresa: null,
  qualificacaoId: null,
  conversa: null,
};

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
  // O seed não cria mais a Pasta Meus negócios nem as Tarefas-espelho (15-31): a ficha lê a Tarefa conversacional montada aqui.
  montarTarefaConversacional(state);
  const lista = state.lists.find((l) => l.id === state.tasks.find((t) => t.id === TAREFA)?.listId);
  if (!lista) throw new Error("a Lista da Tarefa do seed não existe");
  lista.canaisDeAtendimento = ["ck_novo_1", "ck_novo_2", "ck_novo_3"];
  resumo.atual = RESUMO;
  conversa.atual = { id: "cv_1" };
  modelos.enviaveis = [];
  modelos.carregando = false;
  nomes.porAlvo = new Map();
  nomes.pedidos = [];
  trocar.mockReset();
  vincular.mockReset();
  criarNegocio.mockReset();
  rehidratar.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function montar(): void {
  const transporte: Transporte = {
    gravar: vi.fn(),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  render(
    <StoreProvider sessao={{ memberId: state.workspace.ownerMemberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      <TarefaCompleta taskId={TAREFA} modo="popup" />
    </StoreProvider>,
  );
}

/** Abre o seletor do Canal: a linha de propriedade pelo valor que mostra, e depois o combobox do editor. */
function abrirOSeletorDoCanal(): void {
  fireEvent.click(screen.getByText("Atendimento do Resumo").closest("button") as HTMLElement);
  fireEvent.click(document.getElementById("canal-da-tarefa") as HTMLElement);
}

/** Abre o seletor do Negócio: o "Trocar" da linha e depois o combobox do editor. */
function abrirOSeletorDoNegocio(): void {
  fireEvent.click(screen.getByRole("button", { name: "Trocar" }));
  fireEvent.click(document.getElementById("negocio-da-tarefa") as HTMLElement);
}

function escolher(opcao: string): void {
  fireEvent.click(screen.getByRole("option", { name: new RegExp(opcao) }));
}

describe("trocar o Canal", () => {
  it("(a) com Conversa aberta no Canal novo: confirma no diálogo sem pedir Mensagem, chama a rota e re-hidrata", async () => {
    trocar.mockResolvedValue({ task: {}, mudou: true, conversa: { id: "cv_2", aberta: false } });
    montar();
    abrirOSeletorDoCanal();
    escolher("E-mail do Suporte");
    expect(screen.getByText("Trocar o Canal da Tarefa")).toBeTruthy();
    expect(screen.queryByLabelText(/Primeira Mensagem/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    await waitFor(() => expect(trocar).toHaveBeenCalledWith(TAREFA, { canalId: "ck_novo_2" }));
    await waitFor(() => expect(rehidratar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Canal alterado.")).toBeTruthy());
    expect(screen.queryByText("Trocar o Canal da Tarefa")).toBeNull();
  });

  it("(b) sem Conversa aberta no Canal novo: pede a primeira Mensagem, que é obrigatória, e a manda", async () => {
    conversa.atual = null;
    trocar.mockResolvedValue({ task: {}, mudou: true, conversa: { id: "cv_3", aberta: true } });
    montar();
    abrirOSeletorDoCanal();
    escolher("E-mail do Suporte");
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    expect(trocar).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Primeira Mensagem/), { target: { value: "  Olá, Helena  " } });
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    await waitFor(() => expect(trocar).toHaveBeenCalledWith(TAREFA, { canalId: "ck_novo_2", mensagem: { conteudo: "Olá, Helena" } }));
  });

  it("(c) a recusa da api fica no diálogo: nada é re-hidratado e o diálogo segue aberto", async () => {
    trocar.mockRejectedValue(new ErroDeApi(409, "O Canal E-mail do Suporte está desconectado.", { codigo: "RECUSA_DO_DOMINIO", campo: "canal" }));
    montar();
    abrirOSeletorDoCanal();
    escolher("E-mail do Suporte");
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    await waitFor(() => expect(screen.getByText("O Canal E-mail do Suporte está desconectado.")).toBeTruthy());
    expect(rehidratar).not.toHaveBeenCalled();
    expect(screen.getByText("Trocar o Canal da Tarefa")).toBeTruthy();
  });
});

/**
 * 7.3.5 — trocar para o WhatsApp OFICIAL um Contato sem Conversa aberta nele: a Conversa só nasce com Mensagem de modelo aprovada
 * (7.2.6), então o diálogo troca a "Primeira Mensagem" de texto pelo `SeletorDeModelo` e manda `mensagem: { modeloId, variaveis }`.
 */
describe("trocar para o WhatsApp oficial (7.3.5)", () => {
  const modelo = (id: string, nome: string) => ({
    id,
    canalId: "ck_novo_3",
    idNoProvedor: `meta_${id}`,
    nome,
    idioma: "pt_BR",
    categoria: "utilidade",
    estado: "aprovado",
    motivoDeRejeicao: null,
    componentes: [{ type: "BODY", text: "Olá {{1}}, seu pedido {{2}} saiu." }],
    quantidadeDeVariaveis: 2,
    sincronizadoEm: "2026-11-13T12:00:00.000Z",
    enviavel: true,
    motivoDeNaoEnviavel: null,
  });
  const seletor = () => document.querySelector("[data-seletor-de-modelo]");
  const campoDaVariavel = (n: number) => screen.getByLabelText(new RegExp(`Variável \\{\\{${n}\\}\\}`)) as HTMLInputElement;

  it("(o) sem Conversa aberta no Canal oficial: o seletor no lugar do texto, Trocar fica desligado até preencher, e a rota leva o modelo", async () => {
    conversa.atual = null;
    modelos.enviaveis = [modelo("m1", "pedido_saiu")];
    trocar.mockResolvedValue({ task: {}, mudou: true, conversa: { id: "cv_3", aberta: true } });
    montar();
    abrirOSeletorDoCanal();
    escolher("WhatsApp oficial da Escola");
    expect(seletor()).not.toBeNull();
    expect(screen.queryByLabelText(/Primeira Mensagem/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    expect(trocar).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("combobox", { name: /Mensagem de modelo/ }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes("pedido_saiu")) as HTMLElement);
    expect(campoDaVariavel(1).value).toBe("Helena");
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    expect(trocar).not.toHaveBeenCalled();

    fireEvent.change(campoDaVariavel(2), { target: { value: " 99 " } });
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    await waitFor(() =>
      expect(trocar).toHaveBeenCalledWith(TAREFA, { canalId: "ck_novo_3", mensagem: { conteudo: "", modeloId: "m1", variaveis: ["Helena", "99"] } }),
    );
  });

  it("(p) com Conversa aberta no Canal oficial: nem o seletor nem a Mensagem, e a rota leva só o Canal", async () => {
    conversa.atual = { id: "cv_1" };
    modelos.enviaveis = [modelo("m1", "pedido_saiu")];
    trocar.mockResolvedValue({ task: {}, mudou: true, conversa: { id: "cv_1", aberta: false } });
    montar();
    abrirOSeletorDoCanal();
    escolher("WhatsApp oficial da Escola");
    expect(seletor()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    await waitFor(() => expect(trocar).toHaveBeenCalledWith(TAREFA, { canalId: "ck_novo_3" }));
  });

  it("(q) sem modelo enviável no Canal oficial: diz que falta sincronizar ou aprovar modelos na Meta, e não deixa trocar", () => {
    conversa.atual = null;
    modelos.enviaveis = [];
    montar();
    abrirOSeletorDoCanal();
    escolher("WhatsApp oficial da Escola");
    expect(seletor()).toBeNull();
    expect(document.querySelector("[data-sem-modelo]")?.textContent).toContain("sincronize os modelos na ficha do Canal ou aprove um na Meta");
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    expect(trocar).not.toHaveBeenCalled();
  });

  it("(r) a recusa de variável da api aparece uma vez, no seletor, e o diálogo segue aberto com o que foi preenchido", async () => {
    conversa.atual = null;
    modelos.enviaveis = [modelo("m1", "pedido_saiu")];
    trocar.mockRejectedValue(new ErroDeApi(400, "A variável {{2}} não pode ter quebra de linha nem tabulação.", { codigo: "VALOR_INVALIDO", campo: "variaveis" }));
    montar();
    abrirOSeletorDoCanal();
    escolher("WhatsApp oficial da Escola");
    fireEvent.click(screen.getByRole("combobox", { name: /Mensagem de modelo/ }));
    fireEvent.click(screen.getAllByRole("option").find((o) => o.textContent?.includes("pedido_saiu")) as HTMLElement);
    fireEvent.change(campoDaVariavel(2), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));

    await waitFor(() => expect(seletor()?.textContent).toContain("não pode ter quebra de linha nem tabulação"));
    expect(screen.getAllByText(/não pode ter quebra de linha nem tabulação/)).toHaveLength(1);
    expect(campoDaVariavel(2).value).toBe("99");
    expect(rehidratar).not.toHaveBeenCalled();
  });
});

describe("ligar o Negócio", () => {
  it("(d) escolher outro Negócio chama a rota com o id e re-hidrata; o aviso aparece na ficha", async () => {
    vincular.mockResolvedValue({});
    montar();
    abrirOSeletorDoNegocio();
    escolher("Outro negócio aberto");
    await waitFor(() => expect(vincular).toHaveBeenCalledWith(TAREFA, "ng_novo_9"));
    await waitFor(() => expect(rehidratar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Negócio vinculado.")).toBeTruthy());
  });

  it("(e) escolher \"Sem Negócio\" desliga com null", async () => {
    vincular.mockResolvedValue({});
    montar();
    abrirOSeletorDoNegocio();
    escolher("Sem Negócio");
    await waitFor(() => expect(vincular).toHaveBeenCalledWith(TAREFA, null));
    await waitFor(() => expect(screen.getByText("Negócio desvinculado.")).toBeTruthy());
  });

  it("(f) a recusa da api (Negócio de outro Contato) aparece no aviso de erro da ficha, sem re-hidratar", async () => {
    vincular.mockRejectedValue(new ErroDeApi(409, "Este Negócio não é deste Contato.", { codigo: "NEGOCIO_DE_OUTRO_CONTATO", campo: "negocioId" }));
    montar();
    abrirOSeletorDoNegocio();
    escolher("Outro negócio aberto");
    await waitFor(() => expect(screen.getByText("Este Negócio não é deste Contato.")).toBeTruthy());
    expect(rehidratar).not.toHaveBeenCalled();
  });
});

describe("criar o Negócio", () => {
  const semNegocio: ResumoDaTarefaConversacional = { ...RESUMO, negocio: null };

  function abrirOMenuECriar(): void {
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0] as HTMLElement);
    fireEvent.click(screen.getByRole("menuitem", { name: "Criar Negócio a partir desta Tarefa" }));
  }

  it("(g) com Negócio já ligado o item do menu fica desligado, com o motivo", () => {
    montar();
    fireEvent.click(screen.getAllByRole("button", { name: "Ações" })[0] as HTMLElement);
    expect(screen.getByRole("menuitem", { name: "Criar Negócio a partir desta Tarefa" }).getAttribute("aria-disabled")).toBe("true");
  });

  it("(h) escolhe o Funil das tabelas, manda só funilId, título e valor em texto, e re-hidrata", async () => {
    resumo.atual = semNegocio;
    criarNegocio.mockResolvedValue({ task: {}, negocio: { id: "ng_novo_77", titulo: "Proposta da Helena" } });
    montar();
    abrirOMenuECriar();
    expect(screen.getByText(/O Negócio nasce com Helena Prado do Resumo/)).toBeTruthy();
    fireEvent.click(screen.getByRole("combobox", { name: /Funil/ }));
    escolher("Funil de Vendas Novo");
    fireEvent.change(screen.getByLabelText(/Valor em reais/), { target: { value: "1500.50" } });
    fireEvent.click(screen.getByRole("button", { name: "Criar Negócio" }));
    await waitFor(() => expect(criarNegocio).toHaveBeenCalledTimes(1));
    const [taskId, corpo] = criarNegocio.mock.calls[0] as [string, Record<string, unknown>];
    expect(taskId).toBe(TAREFA);
    expect(corpo).toMatchObject({ funilId: "fn_novo_1", valor: "1500.50" });
    expect(Object.keys(corpo).sort()).toEqual(["funilId", "titulo", "valor"]);
    await waitFor(() => expect(rehidratar).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Negócio criado: Proposta da Helena.")).toBeTruthy());
  });

  it("(i) a recusa da api fica no diálogo e nada é re-hidratado", async () => {
    resumo.atual = semNegocio;
    criarNegocio.mockRejectedValue(new ErroDeApi(409, "Esta Tarefa já tem Negócio vinculado.", { codigo: "RECUSA_DO_DOMINIO" }));
    montar();
    abrirOMenuECriar();
    fireEvent.click(screen.getByRole("combobox", { name: /Funil/ }));
    escolher("Funil de Vendas Novo");
    fireEvent.click(screen.getByRole("button", { name: "Criar Negócio" }));
    await waitFor(() => expect(screen.getByText("Esta Tarefa já tem Negócio vinculado.")).toBeTruthy());
    expect(rehidratar).not.toHaveBeenCalled();
  });
});

/**
 * 15-25 (3.4.2, UCR-04) — a ficha acha o Contato, a Conversa e o Canal pelos Vínculos e pelo
 * resumo da api, não pelo estado (que não guarda Contato, Conversa 1:1 nem Canal). Os ids são
 * do CRM novo: o estado antigo não os conhece, e mesmo assim o fio e as três colunas voltam.
 */
describe("o fio e as três colunas pelos Vínculos do CRM novo", () => {
  const CONTATO = "ct_novo_77";
  const CONVERSA = "cv_novo_1";
  const NEGOCIO = "ng_novo_5";

  /** Troca os Vínculos de CRM da Tarefa do seed pelos ids novos; `semConversa` tira o da Conversa. */
  function comVinculos(opcoes: { readonly semConversa?: boolean } = {}): void {
    const ator = { kind: "member" as const, id: state.workspace.ownerMemberId };
    const vinculo = (sufixo: string, toType: "contact" | "conversation" | "deal", toId: string, role: string) => ({
      id: `lnk_${TAREFA}_${sufixo}`,
      fromType: "task" as const,
      fromId: TAREFA,
      toType,
      toId,
      role,
      createdBy: ator,
      createdAt: "2026-11-01T10:00:00.000Z",
    });
    const dosOutros = state.links.filter((l) => !((l.fromId === TAREFA || l.toId === TAREFA) && ["contact", "conversation", "deal"].includes(l.toType)));
    state = {
      ...state,
      links: [
        ...dosOutros,
        vinculo("contato", "contact", CONTATO, "contato da Tarefa"),
        ...(opcoes.semConversa ? [] : [vinculo("conversa", "conversation", CONVERSA, "conversa da Tarefa")]),
        vinculo("negocio", "deal", NEGOCIO, "Negócio da Tarefa"),
      ],
    } as DataState;
  }

  it("(j) com Vínculos para o Contato X e a Conversa C (ids novos) a ficha monta as três colunas e o fio preso à Conversa C, com contatoId, o Canal do resumo e os Canais da Lista", () => {
    comVinculos();
    montar();
    const fio = screen.getByTestId("fio-da-conversa");
    // 5.2.1: o fio da Tarefa é o da Conversa dela (`conversaFixaId`), e o "Responder por" só oferece os Canais da Lista.
    expect(fio.getAttribute("data-conversa-fixa-id")).toBe(CONVERSA);
    expect(fio.getAttribute("data-canais-da-lista")).toBe("ck_novo_1,ck_novo_2,ck_novo_3");
    expect(fio.getAttribute("data-contato-id")).toBe(CONTATO);
    expect(fio.getAttribute("data-tarefa-id")).toBe(TAREFA);
    // O Canal vem do resumo (o Canal da Conversa), não do estado.
    expect(fio.getAttribute("data-canal-selecionado")).toBe("ck_novo_1");
    expect(screen.getByRole("region", { name: "Conversa" })).toBeTruthy();
  });

  it("(k) a Tarefa sem Conversa ainda tem o fio, pronto para abrir uma com a primeira Mensagem (F14-D-07)", () => {
    comVinculos({ semConversa: true });
    resumo.atual = { ...RESUMO, canal: null, conversa: null };
    montar();
    const fio = screen.getByTestId("fio-da-conversa");
    expect(fio.getAttribute("data-conversa-id")).toBe("");
    // Sem Conversa da Tarefa o fio NÃO fica preso a nada: é o fio comum, que abre a Conversa com a primeira Mensagem.
    expect(fio.getAttribute("data-conversa-fixa-id")).toBe("");
    expect(fio.getAttribute("data-canais-da-lista")).toBe("");
    expect(fio.getAttribute("data-contato-id")).toBe(CONTATO);
    expect(fio.getAttribute("data-canal-selecionado")).toBe("");
  });

  it("5.2.1: escolher outro Canal no “Responder por” do fio abre o diálogo de trocar o Canal DA TAREFA, e confirmar chama a rota", async () => {
    comVinculos();
    trocar.mockResolvedValue({ task: {}, mudou: true, conversa: { id: "cv_2", aberta: false } });
    montar();
    fireEvent.click(screen.getByRole("button", { name: "escolher outro Canal no fio" }));
    expect(screen.getByText("Trocar o Canal da Tarefa")).toBeTruthy();
    expect(trocar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Trocar o Canal" }));
    await waitFor(() => expect(trocar).toHaveBeenCalledWith(TAREFA, { canalId: "ck_novo_2" }));
    await waitFor(() => expect(rehidratar).toHaveBeenCalledTimes(1));
  });

  it("5.2.1: sem Conversa da Tarefa o fio comum não recebe o callback de trocar o Canal da Tarefa", () => {
    comVinculos({ semConversa: true });
    montar();
    expect(screen.queryByRole("button", { name: "escolher outro Canal no fio" })).toBeNull();
  });

  it("(l) o Contato que o resumo diz que não existe neste Espaço não abre fio: layout de sempre com o aviso", () => {
    comVinculos();
    resumo.atual = { ...RESUMO, contato: null, canal: null, negocio: null, conversa: null };
    montar();
    expect(screen.queryByTestId("fio-da-conversa")).toBeNull();
    expect(screen.queryByRole("region", { name: "Conversa" })).toBeNull();
    expect(screen.getByText(/Tarefa conversacional sem Contato/)).toBeTruthy();
  });

  it("(m) enquanto o resumo não chegou o fio já segue o Contato do Vínculo", () => {
    comVinculos();
    resumo.atual = undefined;
    montar();
    expect(screen.getByTestId("fio-da-conversa").getAttribute("data-contato-id")).toBe(CONTATO);
  });

  it("(n) os nomes dos Vínculos vêm de POST /crm/nomes: o nome da api, e “Registro indisponível” quando a api responde null", () => {
    comVinculos();
    // Terceira passada · P3-5 (U-091): sem o bloco CRM (o resumo sem Contato), a seção Vínculos lista os três, e é por
    // ela que a Conversa e o Contato continuam alcançáveis. Com o bloco à vista, ela não os repete (o caso abaixo).
    resumo.atual = { ...RESUMO, contato: null, canal: null, negocio: null, conversa: null };
    nomes.porAlvo = new Map<string, string | null>([
      [`deal:${NEGOCIO}`, "Proposta da Helena (nome da api)"],
      [`contact:${CONTATO}`, "Helena Prado (nome da api)"],
      [`conversation:${CONVERSA}`, null],
    ]);
    montar();
    expect(nomes.pedidos).toEqual(
      expect.arrayContaining([
        { tipo: "deal", id: NEGOCIO },
        { tipo: "contact", id: CONTATO },
        { tipo: "conversation", id: CONVERSA },
      ]),
    );
    const secao = screen.getByText("Vínculos").closest("section") as HTMLElement;
    expect(secao.textContent).toContain("Proposta da Helena (nome da api)");
    expect(secao.textContent).toContain("Helena Prado (nome da api)");
    // T-15-61: sem permissão (ou sem registro) a tela não revela qual das duas coisas é.
    expect(secao.textContent).toContain("Registro indisponível");
    expect(secao.textContent).not.toContain("registro não encontrado");
    // Com nome há atalho para o registro; sem nome, não.
    expect(secao.querySelector(`a[href="/crm/negocios/${NEGOCIO}"]`)).not.toBeNull();
    expect(secao.querySelector(`a[href="/crm/caixa-de-entrada/${CONVERSA}"]`)).toBeNull();
  });

  it("Terceira passada · P3-5 (U-091): com o bloco CRM à vista, os Vínculos não repetem o Contato, a Conversa nem o Negócio dele; o que é de outro registro fica", () => {
    comVinculos();
    const ator = { kind: "member" as const, id: state.workspace.ownerMemberId };
    state.links.push({ id: `lnk_${TAREFA}_outro_negocio`, fromType: "task", fromId: TAREFA, toType: "deal", toId: "ng_outro_3", role: "Negócio relacionado", createdBy: ator, createdAt: "2026-11-02T10:00:00.000Z" });
    nomes.porAlvo = new Map<string, string | null>([
      [`deal:${NEGOCIO}`, "Proposta da Helena (nome da api)"],
      [`contact:${CONTATO}`, "Helena Prado (nome da api)"],
      [`conversation:${CONVERSA}`, "Conversa da Helena (nome da api)"],
      ["deal:ng_outro_3", "Outro Negócio (nome da api)"],
    ]);
    montar();
    // O bloco leva ao Contato, à Conversa e ao Negócio dele, uma vez cada.
    const crm = screen.getByText("CRM").closest("section") as HTMLElement;
    expect(crm.querySelectorAll(`a[href="/crm/contatos/${CONTATO}"]`)).toHaveLength(1);
    expect(crm.querySelectorAll(`a[href="/crm/caixa-de-entrada/${CONVERSA}"]`)).toHaveLength(1);
    expect(crm.querySelectorAll(`a[href="/crm/negocios/${NEGOCIO}"]`)).toHaveLength(1);
    // A seção Vínculos não os repete, e a régua conta só o que ela mostra.
    const secao = screen.getByText("Vínculos").closest("section") as HTMLElement;
    for (const href of [`/crm/contatos/${CONTATO}`, `/crm/caixa-de-entrada/${CONVERSA}`, `/crm/negocios/${NEGOCIO}`]) {
      expect(secao.querySelector(`a[href="${href}"]`), href).toBeNull();
    }
    expect(secao.textContent).not.toContain("Helena Prado (nome da api)");
    expect(secao.querySelector('a[href="/crm/negocios/ng_outro_3"]')).not.toBeNull();
    expect(within(secao).getByText("1")).toBeTruthy();
    // Na ficha inteira, cada destino do bloco aparece uma vez só.
    expect(document.querySelectorAll(`a[href="/crm/caixa-de-entrada/${CONVERSA}"]`)).toHaveLength(1);
    expect(document.querySelectorAll(`a[href="/crm/contatos/${CONTATO}"]`)).toHaveLength(1);
  });
});
