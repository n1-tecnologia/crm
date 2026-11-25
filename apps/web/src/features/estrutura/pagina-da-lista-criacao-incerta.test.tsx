// @vitest-environment jsdom
/**
 * Fechamento · Frente A (U-226) — a página da Lista com a Tarefa criada cuja gravação ficou SEM RESPOSTA.
 *
 * Na auditoria, com o servidor lento, a Tarefa 06 e depois a 07 sumiram da Lista e a tela disse só "Sem conexão com
 * o servidor. / O servidor demorou demais para responder.", sem dizer qual; um minuto depois as duas voltaram (estavam
 * gravadas) e o aviso continuou dizendo "Sem conexão". Aqui: a linha fica, "Não confirmada"; o aviso diz qual Tarefa,
 * oferece a ação certa a cada situação e sai quando a sincronia volta; "Tentar de novo" só depois de provar que ela não
 * existe, relendo antes e mandando a MESMA entrada; "Descartar" sai sem erro; e a alteração sem resposta fora da
 * criação diz que não deu para confirmar, nunca que foi desfeita.
 *
 * Revisão do fechamento: as frases são curtas e não flexionam pelo título; a causa vai ao selo da linha; a tentativa
 * à mão que fica sem resposta diz a hora dela; a linha do resto usa o substantivo da Lista; e o popup da conta nova
 * do Financeiro só abre sozinho como resposta ao clique (nunca na confirmação que chega depois, pela conferência).
 *
 * Molde de `tarefa-salvando.test.tsx`: `StoreProvider` de verdade e um transporte que o teste controla. Só o `Date` é
 * falso (a janela da gravação incerta), os relógios do React seguem os de verdade.
 */

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { effectiveListConfig } from "@n1/dominio/derive";
import { CP, createTask, syncIdSequence } from "@n1/dominio/operations";
import { relogio } from "@n1/dominio/relogio";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { StoreProvider, useNaoConfirmadas, useSincronia } from "@/dados/store";
import { JANELA_DA_GRAVACAO_INCERTA_MS, PRAZO_DO_PEDIDO_MS, type PedidoDeGravacao, type RespostaDeGravacao, type Transporte } from "@/dados/transporte";
import ListaPage from "@/app/(shell)/estrutura/listas/[lista]/page";

/** O endereço que o roteador falso devolve: a Lista comum por padrão, a do Financeiro nos casos do popup. */
const rota = vi.hoisted(() => ({ caminho: "/estrutura/listas/lst_prospeccao", busca: "" }));
const roteador = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => rota.caminho,
  useRouter: () => roteador,
  useSearchParams: () => new URLSearchParams(rota.busca),
}));

/** Os Canais das tabelas: nenhum neste arquivo (a Lista comum não pergunta). */
vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

const LISTA = "lst_prospeccao";
const SEM_RESPOSTA = "O servidor demorou demais para responder.";
const T0 = new Date("2026-11-25T12:00:00.000Z").getTime();

/*
  A página inteira da Lista no jsdom leva segundos, mais ainda a do Financeiro com quatro contas criadas, e a suíte
  cheia roda arquivos em paralelo: a mesma folga de `contas-volume.test.tsx` (lá, 30 s), por bloco.
*/
const FOLGA = { timeout: 30_000 };

type Lido = Awaited<ReturnType<Transporte["hidratar"]>>;

let state: DataState;
let dono: string;
/** As respostas das próximas gravações, na ordem; sem nenhuma, o servidor confirma. */
let gravacoes: Array<(pedido: PedidoDeGravacao) => RespostaDeGravacao>;
/** As respostas das próximas leituras de `GET /estado`, na ordem; sem nenhuma, a rede está caída. */
let leituras: Array<() => Lido>;
let gravar: ReturnType<typeof vi.fn<Transporte["gravar"]>>;
let hidratar: ReturnType<typeof vi.fn<Transporte["hidratar"]>>;
/** O "Tentar de novo" da faixa de sincronia (`useSincronia`): a releitura que a casca pede. */
let sincronia: ReturnType<typeof useSincronia> | null;
/** As criações que o store ainda não confirmou, vistas de fora da página (que pode ter saído da tela). */
let naoConfirmadasAgora: number;
/** Tira a página da Lista da tela (a pessoa foi a outra tela); o store, que é da casca, fica. */
let sairDaLista: () => void;

const incerta = (): RespostaDeGravacao => ({ tipo: "incerta", erro: SEM_RESPOSTA });
/** O transporte em memória: a cópia gravada vira o estado. */
const confirmar = (pedido: PedidoDeGravacao): RespostaDeGravacao => ({
  tipo: "estado",
  resultado: pedido.resultado,
  estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
});
const semConexao = (): Lido => ({ tipo: "falha", erro: "Sem conexão com o servidor." });
/** O servidor sem a Tarefa nova: o estado de partida. */
const servidorSem = (): Lido => ({ data: structuredClone(state), revisao: 1, ordens: {}, memberId: dono });
/** O servidor que gravou a Tarefa, com o contador sincronizado como na Unidade de Trabalho. */
function servidorCom(titulo: string, lista: string = LISTA): () => Lido {
  return () => {
    const estado = structuredClone(state);
    syncIdSequence(estado);
    const r = createTask(estado, dono, { listId: lista, title: titulo });
    if (!r.ok) throw new Error(`setup inválido: ${r.error}`);
    return { data: estado, revisao: 2, ordens: {}, memberId: dono };
  };
}
/** A hora de um instante no fuso do Espaço, como a faixa e o aviso a escrevem. */
const horaNoEspaco = (instante: number) => relogio(new Date(instante), state.workspace.locale.timezone).hora;

function Espiao() {
  const atual = useSincronia();
  const pendentes = useNaoConfirmadas();
  // Guardado num efeito, não no desenho (a regra do React: nada fora do componente muda durante o render).
  useEffect(() => {
    sincronia = atual;
    naoConfirmadasAgora = pendentes.length;
  });
  return null;
}

function Raiz({ params }: { readonly params: Promise<{ lista: string }> }) {
  const [naLista, setNaLista] = useState(true);
  useEffect(() => {
    sairDaLista = () => setNaLista(false);
  });
  return naLista ? (
    <Suspense fallback="carregando">
      <ListaPage params={params} />
    </Suspense>
  ) : (
    <p>Outra tela</p>
  );
}

beforeEach(() => {
  // `CorpoDeTela` mede o corpo com `ResizeObserver`, que o jsdom não traz.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(T0);
  rota.caminho = `/estrutura/listas/${LISTA}`;
  rota.busca = "";
  roteador.replace.mockClear();
  roteador.push.mockClear();
  state = buildSeed();
  dono = state.workspace.ownerMemberId;
  gravacoes = [];
  leituras = [];
  sincronia = null;
  naoConfirmadasAgora = 0;
  sairDaLista = () => undefined;
  gravar = vi.fn<Transporte["gravar"]>(async (pedido) => (gravacoes.shift() ?? confirmar)(pedido));
  hidratar = vi.fn<Transporte["hidratar"]>(async () => (leituras.shift() ?? semConexao)());
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function montar(extra: ReactNode = null, lista: string = LISTA) {
  rota.caminho = `/estrutura/listas/${lista}`;
  const params = Promise.resolve({ lista });
  await act(async () => {
    render(
      <StoreProvider sessao={{ memberId: dono }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={{ gravar, hidratar }}>
        <Espiao />
        {extra}
        <Raiz params={params} />
      </StoreProvider>,
    );
  });
}

async function criar(titulo: string) {
  fireEvent.change(screen.getByLabelText("Título da nova Tarefa"), { target: { value: titulo } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Criar" }));
  });
}

/** Na Lista do Financeiro, "+ Nova conta" abre o campo; "Criar" fecha. */
async function criarConta(nome: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "+ Nova conta" }));
  });
  fireEvent.change(screen.getByLabelText("Nome da nova conta"), { target: { value: nome } });
  await act(async () => {
    fireEvent.click(screen.getAllByRole("button", { name: "Criar" })[0]!);
  });
}

const tabela = () => document.querySelector("table") as HTMLElement;
/** As idas do roteador ao popup de uma Tarefa (`?tarefa=`). */
const aberturasDoPopup = () => roteador.replace.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("tarefa="));

/** Leva a criação até "naoGravada": a releitura logo depois vem sem ela, e outra, depois da janela, também. */
async function ateNaoGravada(titulo: string) {
  gravacoes = [incerta];
  leituras = [servidorSem, servidorSem];
  await montar();
  await criar(titulo);
  await screen.findByText(`Conferindo se “${titulo}” entrou na Lista. Não crie de novo enquanto isso.`);
  vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
  await act(async () => {
    await sincronia?.tentarDeNovo();
  });
  return screen.findByText(`“${titulo}” não entrou na Lista: o servidor não tem esse registro.`);
}

describe("U-226 — a Tarefa criada que fica sem resposta, na página da Lista", FOLGA, () => {
  it("continua na Lista, «Não confirmada», e o aviso diz QUAL Tarefa, com «Conferir agora»; achada na releitura, o aviso sai e vem o «entrou na Lista», sem duplicar nem mandar de novo", async () => {
    gravacoes = [incerta];
    await montar();
    await criar("Tarefa 06");

    const aviso = await screen.findByText("Não deu para confirmar se “Tarefa 06” entrou na Lista. Pode ter entrado: não crie de novo.");
    expect(aviso.closest("[role=alert]")).not.toBeNull();
    // A linha fica, só texto (nada leva ao id que ainda não é o do servidor), com o selo à vista e a causa nele.
    expect(within(tabela()).getAllByText("Tarefa 06")).toHaveLength(1);
    const selo = within(tabela()).getByText("Não confirmada");
    expect(selo.getAttribute("title")).toBe("O servidor demorou demais para responder. A tela confere se esta Tarefa entrou na Lista.");
    expect(within(tabela()).queryByRole("button", { name: "Tarefa 06" })).toBeNull();
    // A causa não se repete no aviso; nada do aviso genérico que não dizia qual Tarefa.
    expect(screen.queryByText(/demorou demais/)).toBeNull();
    expect(screen.queryByText(/Sem conexão com o servidor/)).toBeNull();
    expect(screen.queryByText(/foi desfeita/)).toBeNull();

    // A sincronia volta (a mesma releitura do "Tentar de novo" da faixa) e o servidor tem a Tarefa.
    leituras = [servidorCom("Tarefa 06")];
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conferir agora se “Tarefa 06” entrou na Lista" }));
    });

    await waitFor(() => expect(screen.queryByText(/Não deu para confirmar/)).toBeNull());
    expect(await screen.findByText(/“Tarefa 06” entrou na Lista\./)).toBeTruthy();
    expect(within(tabela()).getAllByText("Tarefa 06")).toHaveLength(1);
    expect(within(tabela()).getByRole("button", { name: "Tarefa 06" })).toBeTruthy();
    expect(within(tabela()).queryByText("Não confirmada")).toBeNull();
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("o caso da auditoria, a 06 e a 07 sem resposta em sequência: UM aviso cita as duas, com um «Conferir agora»; de volta sem elas, um «Conferindo» só", async () => {
    gravacoes = [incerta, incerta];
    await montar();
    await criar("Tarefa 06");
    await criar("Tarefa 07");

    const juntas = await screen.findByText("Não deu para confirmar se “Tarefa 06” e “Tarefa 07” entraram na Lista. Podem ter entrado: não crie de novo.");
    expect(juntas.closest("[role=alert]")).not.toBeNull();
    expect(screen.queryAllByRole("alert")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Conferir agora se “Tarefa 06” e “Tarefa 07” entraram na Lista" })).toBeTruthy();
    expect(within(tabela()).getAllByText("Não confirmada")).toHaveLength(2);

    leituras = [servidorSem];
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conferir agora se “Tarefa 06” e “Tarefa 07” entraram na Lista" }));
    });
    const conferindo = await screen.findByText("Conferindo se “Tarefa 06” e “Tarefa 07” entraram na Lista. Não crie de novo enquanto isso.");
    expect(conferindo.closest("[role=status]")).not.toBeNull();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    expect(gravar).toHaveBeenCalledTimes(2);
  });

  it("o servidor voltou sem ela, dentro da janela: o aviso deixa de ser erro («Conferindo…»), sem «Tentar de novo»", async () => {
    gravacoes = [incerta];
    leituras = [servidorSem];
    await montar();
    await criar("Tarefa 07");

    const conferindo = await screen.findByText("Conferindo se “Tarefa 07” entrou na Lista. Não crie de novo enquanto isso.");
    expect(conferindo.closest("[role=status]")).not.toBeNull();
    expect(screen.queryByText(/Não deu para confirmar/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Tentar de novo/ })).toBeNull();
    expect(within(tabela()).getByText("Não confirmada")).toBeTruthy();
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("provada a ausência (depois da janela): «Não gravada»; «Tentar de novo» relê ANTES e manda a MESMA entrada, e a confirmação tira o aviso", async () => {
    const naoGravada = await ateNaoGravada("Tarefa 07");
    expect(naoGravada.closest("[role=alert]")).not.toBeNull();
    expect(within(tabela()).getByText("Não gravada")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Descartar “Tarefa 07”" })).toBeTruthy();
    expect(hidratar).toHaveBeenCalledTimes(2);

    leituras = [servidorSem];
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo a criação de “Tarefa 07”" }));
    });

    expect(await screen.findByText(/“Tarefa 07” entrou na Lista\./)).toBeTruthy();
    expect(screen.queryByText(/não entrou na Lista/)).toBeNull();
    expect(hidratar).toHaveBeenCalledTimes(3);
    const chamadas = gravar.mock.calls.map((chamada) => (chamada[0] as PedidoDeGravacao).chamadas);
    expect(chamadas).toHaveLength(2);
    expect(chamadas[1]).toEqual(chamadas[0]);
    expect(within(tabela()).getAllByText("Tarefa 07")).toHaveLength(1);
    expect(within(tabela()).queryByText("Não gravada")).toBeNull();
  });

  it("«Tentar de novo» cuja releitura não vem: nada sai, e o aviso diz que a tentativa das HH:MM não saiu, sem repetir a frase de antes", async () => {
    await ateNaoGravada("Tarefa 10");
    const tentouEm = T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000;
    // A releitura do "Tentar de novo" não vem (sem leituras: a rede caída).
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo a criação de “Tarefa 10”" }));
    });

    const aviso = await screen.findByText(
      `“Tarefa 10” não entrou na Lista. A tentativa das ${horaNoEspaco(tentouEm)} não saiu: o servidor não respondeu à conferência.`,
    );
    expect(aviso.closest("[role=alert]")).not.toBeNull();
    expect(screen.queryByText("“Tarefa 10” não entrou na Lista: o servidor não tem esse registro.")).toBeNull();
    expect(gravar).toHaveBeenCalledTimes(1);
    // A pessoa pode tentar de novo (ou descartar).
    expect(screen.getByRole("button", { name: "Tentar de novo a criação de “Tarefa 10”" })).toBeTruthy();
  });

  it("«Conferir agora» que também fica sem resposta: o aviso diz a hora dessa conferência", async () => {
    gravacoes = [incerta];
    await montar();
    await criar("Tarefa 11");
    const antes = (await screen.findByText("Não deu para confirmar se “Tarefa 11” entrou na Lista. Pode ter entrado: não crie de novo.")).closest("[role=alert]");

    vi.setSystemTime(T0 + 20_000);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conferir agora se “Tarefa 11” entrou na Lista" }));
    });

    const aviso = await screen.findByText(
      `Não deu para confirmar se “Tarefa 11” entrou na Lista. A conferência das ${horaNoEspaco(T0 + 20_000)} também ficou sem resposta: não crie de novo.`,
    );
    // Outro aviso, não o mesmo com o texto trocado: é a remontagem que faz o leitor de tela anunciar a frase nova.
    expect(aviso.closest("[role=alert]")).not.toBeNull();
    expect(aviso.closest("[role=alert]")).not.toBe(antes);
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("«Descartar» tira a linha e o aviso, sem aviso de erro, e o foco volta ao campo de criar", async () => {
    await ateNaoGravada("Tarefa 08");
    const descartar = screen.getByRole("button", { name: "Descartar “Tarefa 08”" });
    descartar.focus();

    await act(async () => {
      fireEvent.click(descartar);
    });

    expect(screen.queryByText(/não entrou na Lista/)).toBeNull();
    expect(within(tabela()).queryByText("Tarefa 08")).toBeNull();
    expect(screen.queryAllByRole("alert")).toHaveLength(0);
    await waitFor(() => expect(document.activeElement?.id).toBe("nova-tarefa"));
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("com uma criação não confirmada, fechar a aba pede confirmação (ela ainda só existe nesta aba)", async () => {
    gravacoes = [incerta];
    await montar();
    await criar("Tarefa 09");
    await screen.findByText(/Não deu para confirmar se “Tarefa 09”/);

    const evento = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(evento);
    expect(evento.defaultPrevented).toBe(true);
  });
});

describe("U-226 — a criação incerta numa Lista do Financeiro (revisão do fechamento)", FOLGA, () => {
  it("a conta confirmada na hora abre o popup dela, com o endereço de agora (a resposta do clique, como sempre)", async () => {
    await montar(null, CP.listId);
    await criarConta("Conta confirmada na hora");

    const aviso = (await screen.findByText(/“Conta confirmada na hora” entrou na Lista\./)).closest("[role=status]") as HTMLElement;
    const id = within(aviso).getByRole("link", { name: "Abrir" }).getAttribute("href")?.split("/").pop();
    expect(id).toMatch(/^tsk_/);
    expect(roteador.replace).toHaveBeenCalledWith(`/estrutura/listas/${CP.listId}?tarefa=${id}`, { scroll: false });
  });

  it("com o popup de outra conta aberto, a conta nova não troca o popup", async () => {
    const outra = state.tasks.find((t) => t.listId === CP.listId && t.parentTaskId === undefined && t.lifecycle === "ativo");
    if (!outra) throw new Error("o seed não tem conta ativa em Contas a pagar");
    rota.busca = `tarefa=${outra.id}`;
    await montar(null, CP.listId);
    await criarConta("Conta com popup aberto");

    expect(await screen.findByText(/“Conta com popup aberto” entrou na Lista\./)).toBeTruthy();
    expect(aberturasDoPopup()).toEqual([]);
  });

  it("a confirmação que chega depois de a pessoa sair da Lista não a arrasta de volta (nenhum `?tarefa=`), mesmo dentro do prazo de um pedido", async () => {
    gravacoes = [incerta];
    await montar(null, CP.listId);
    await criarConta("Conta da sonda");
    await screen.findByText("Não deu para confirmar se “Conta da sonda” entrou na Lista. Pode ter entrado: não crie de novo.");

    await act(async () => {
      sairDaLista();
    });
    expect(screen.getByText("Outra tela")).toBeTruthy();

    // Segundos depois (ainda no prazo de um pedido: só a página desmontada segura o popup) o servidor volta, e a
    // conferência acha a conta.
    vi.setSystemTime(T0 + 10_000);
    leituras = [servidorCom("Conta da sonda", CP.listId)];
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });

    await waitFor(() => expect(naoConfirmadasAgora).toBe(0));
    expect(aberturasDoPopup()).toEqual([]);
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("na Lista, a confirmação que chega fora do prazo de um pedido não abre o popup: fica o «entrou na Lista» com o «Abrir»", async () => {
    gravacoes = [incerta];
    await montar(null, CP.listId);
    await criarConta("Conta tardia");
    await screen.findByText("Não deu para confirmar se “Conta tardia” entrou na Lista. Pode ter entrado: não crie de novo.");

    vi.setSystemTime(T0 + PRAZO_DO_PEDIDO_MS + 1_000);
    leituras = [servidorCom("Conta tardia", CP.listId)];
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Conferir agora se “Conta tardia” entrou na Lista" }));
    });

    const aviso = (await screen.findByText(/“Conta tardia” entrou na Lista\./)).closest("[role=status]") as HTMLElement;
    expect(within(aviso).getByRole("link", { name: "Abrir" })).toBeTruthy();
    expect(aberturasDoPopup()).toEqual([]);
  });

  it("as sem resposta viram um aviso só, que cita três títulos e conta o resto em contas; as «não gravadas» que não cabem viram uma linha", async () => {
    gravacoes = [incerta, incerta, incerta, incerta];
    await montar(null, CP.listId);
    for (const nome of ["Conta A", "Conta B", "Conta C", "Conta D"]) await criarConta(nome);

    const juntas = await screen.findByText(
      "Não deu para confirmar se “Conta A”, “Conta B”, “Conta C” e mais 1 conta entraram na Lista. Podem ter entrado: não crie de novo.",
    );
    expect(juntas.closest("[role=alert]")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: /^Conferir agora/ })).toHaveLength(1);

    // Provada a ausência das quatro, cada uma tem o seu aviso (as ações são dela): três à vista e a linha do resto,
    // que fala em contas e não diz que a escondida espera o servidor (ela espera a pessoa).
    vi.setSystemTime(T0 + JANELA_DA_GRAVACAO_INCERTA_MS + 1_000);
    leituras = [servidorSem];
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });
    expect(await screen.findByText("Mais 1 conta desta Lista sem confirmação: o aviso aparece quando os de cima se resolverem.")).toBeTruthy();
    expect(screen.getAllByText(/^“Conta [ABC]” não entrou na Lista: o servidor não tem esse registro\.$/)).toHaveLength(3);
    expect(screen.queryByText(/“Conta D” não entrou/)).toBeNull();
    expect(gravar).toHaveBeenCalledTimes(4);
  });
});

describe("U-226 — a alteração sem resposta fora da criação", FOLGA, () => {
  const umaTarefa = (): Task => state.tasks.find((t) => t.listId === LISTA && t.parentTaskId === undefined && t.lifecycle === "ativo")!;

  /** Pelo ⋯ da linha, escolhe um Status de destino que a Tarefa aceita e confirma. */
  async function mudarStatusPeloMenu(tarefa: Task) {
    fireEvent.click(screen.getAllByRole("button", { name: `Mais opções de ${tarefa.title}` })[0]!);
    const nomes = new Set(effectiveListConfig(state, tarefa.listId)!.statusSet.definitions.map((d) => d.name));
    const item = screen
      .getAllByRole("menuitem")
      .find((i) => nomes.has(i.querySelector("span.block")?.textContent ?? "") && i.getAttribute("aria-disabled") !== "true");
    expect(item).toBeDefined();
    fireEvent.click(item!);
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /^Mudar para/ }));
    });
  }

  it("diz que não deu para confirmar (nunca que foi desfeita), e o aviso sai quando a sincronia volta, levando o verde junto", async () => {
    gravacoes = [incerta];
    await montar();
    await mudarStatusPeloMenu(umaTarefa());

    // A frase do transporte entra depois dos dois-pontos com a inicial baixa (a mesma regra do aviso da criação).
    expect(
      await screen.findByText("Não deu para confirmar a última alteração: o servidor demorou demais para responder. Confira se ela entrou antes de refazer."),
    ).toBeTruthy();
    expect(screen.queryByText(/foi desfeita/)).toBeNull();

    // A releitura logo depois falhou; a sincronia volta numa leitura seguinte.
    vi.setSystemTime(T0 + 5_000);
    leituras = [servidorSem];
    await act(async () => {
      await sincronia?.tentarDeNovo();
    });

    await waitFor(() => expect(screen.queryByText(/Não deu para confirmar a última alteração/)).toBeNull());
    expect(screen.queryByText(/ foi para /)).toBeNull();
  });
});
