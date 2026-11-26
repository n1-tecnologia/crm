// @vitest-environment jsdom
/**
 * Segunda passada · G5 — a Lixeira do Espaço:
 *  - U-228: Flow, Documento, Grupo, Comunidade e Link de Captação na lixeira entram na lista, com o
 *    Restaurar pela operação de cada um (`restaurarFlowDaLixeira`, `restaurarDocumento`…), e
 *    `?familia=` abre recortada (o "Ver na lixeira" dos Flows);
 *  - U-259: Contato, Empresa e Negócio ganham "Excluir permanentemente" no ⋯ da linha;
 *  - U-264: "Eliminar agora" confirma com o vermelho cheio e "Eliminar para sempre", diz o que fica e
 *    onde, e a linha sem eliminação diz por quê na Dica; a frase do protótipo saiu;
 *  - só a Tarefa tem prazo: as outras famílias dizem "sem prazo".
 *
 * Terceira passada · P3-8: um verbo só para apagar sem volta (r2-escritor-a-1-01): o "Eliminar agora" e o
 * "Eliminar para sempre" da Tarefa viraram "Excluir permanentemente", o nome do item das linhas do CRM, e o
 * gatilho do ⋯ dela virou "Ações de {nome}", o delas (era "Mais ações de"); e o Contato que absorveu outro
 * numa mesclagem tem o item desligado com a frase (U-235 d).
 *
 * O Restaurar das linhas do CRM e o resto do contrato da tela continuam provados em
 * `features/shell/busca-e-lixeira-do-crm.test.tsx` (WP4 e 15-14), que este arquivo não repete.
 */

import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { mutate, SWRConfig } from "swr";
import type { NegocioResumo } from "@n1/dominio/crm/negocios";
import { mesclarContatoNoEspaco } from "@n1/dominio/operations";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { Comunidade, Flow, Grupo, LinkDeCaptacao } from "@n1/dominio/types";
import { StoreProvider, useData } from "@/dados/store";
import { transporteEmMemoria } from "@/dados/transporte";
import { FRASE_DO_CONTATO_QUE_ABSORVEU } from "@/features/crm/conferencia-de-exclusao";
import { LIXEIRA_DOS_FLOWS } from "@/features/ferramentas/ver-na-lixeira";
import LixeiraPage from "./page";

const { obterSessao, parametros } = vi.hoisted(() => ({ obterSessao: vi.fn(), parametros: { atual: new URLSearchParams() } }));

vi.mock("@/autenticacao/cliente-navegador", () => ({ clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/configuracoes/lixeira",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => parametros.atual,
}));

const AGORA = "2026-11-20T10:00:00.000Z";
const THIAGO = "mem_thiago";

let paginas: Record<string, { itens: unknown[]; total: number }>;
let fetchMock: ReturnType<typeof vi.fn>;

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  parametros.atual = new URLSearchParams();
  paginas = {};
  fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const endereco = new URL(url);
    if ((init.method ?? "GET") === "DELETE" && endereco.pathname === "/negocios/neg_lix/permanente") {
      paginas["negocios:na_lixeira"] = { itens: [], total: 0 };
      return resposta(200, { ok: true, dados: { id: "neg_lix" } });
    }
    const chave = `${endereco.pathname.slice(1)}:${endereco.searchParams.get("estado") ?? "ativo"}`;
    return resposta(200, { ok: true, ...(paginas[chave] ?? { itens: [], total: 0 }) });
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await mutate(() => true, undefined, { revalidate: false });
});

let atual: DataState | undefined;
function Espiao() {
  const data = useData((d) => d);
  useEffect(() => {
    atual = data;
  });
  return null;
}

async function montar(estado: DataState) {
  await act(async () => {
    render(
      <SWRConfig value={{ dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporteEmMemoria()}>
          <Espiao />
          <LixeiraPage />
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const linhaDe = (nome: string): HTMLElement => screen.getByText(nome).closest("tr") as HTMLElement;

/** O que a Lixeira lê de cada família das Ferramentas: o resto do registro não importa a ela. */
function naLixeira<T>(registro: Record<string, unknown>): T {
  return { lifecycle: "naLixeira", lifecycleBeforeTrash: "ativo", trashedAt: AGORA, ...registro } as T;
}

/** Um de cada família nova na lixeira, mais uma Tarefa (a única com prazo) e um Espaço (sem eliminação). */
function lixeiraDasFamilias() {
  const seed = buildSeed();
  const sincronizacao = { estado: "sincronizado", papelDoCanal: "administrador" };
  seed.flows.push(naLixeira<Flow>({ id: "flw_lix", nome: "Pesquisa de satisfação" }));
  seed.grupos.push(naLixeira<Grupo>({ id: "grp_lix", nome: "Grupo da turma", sincronizacao }));
  seed.comunidades.push(naLixeira<Comunidade>({ id: "com_lix", nome: "Comunidade dos alunos", sincronizacao }));
  seed.linksDeCaptacao.push(naLixeira<LinkDeCaptacao>({ id: "lnk_lix", nome: "Link da campanha", slug: "campanha" }));
  const documento = seed.documents[0]!;
  documento.lifecycleBeforeTrash = documento.lifecycle as "ativo";
  documento.lifecycle = "naLixeira";
  documento.trashedAt = AGORA;
  const tarefa = seed.tasks.find((t) => t.parentTaskId === undefined)!;
  tarefa.lifecycle = "naLixeira";
  tarefa.trashedAt = AGORA;
  const espaco = seed.spaces[0]!;
  return { seed, documento, tarefa, espaco };
}

describe("Lixeira › as famílias do estado com «Enviar à lixeira» (U-228)", () => {
  it("Flow, Documento, Grupo, Comunidade e Link de Captação aparecem, cada um com a família", async () => {
    const { seed, documento } = lixeiraDasFamilias();
    await montar(seed);
    const esperado: Array<[string, string]> = [
      ["Pesquisa de satisfação", "Flow"],
      [documento.title, "Documento"],
      ["Grupo da turma", "Grupo"],
      ["Comunidade dos alunos", "Comunidade"],
      ["Link da campanha", "Link de Captação"],
    ];
    for (const [nome, familia] of esperado) {
      expect(within(linhaDe(nome)).getByText(familia), nome).toBeTruthy();
    }
  });

  it("restaurar o Flow usa restaurarFlowDaLixeira: o Flow volta ao estado de antes, e a linha fica no lugar", async () => {
    const { seed } = lixeiraDasFamilias();
    await montar(seed);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar “Pesquisa de satisfação”" }));
    });
    expect(atual!.flows.find((f) => f.id === "flw_lix")?.lifecycle).toBe("ativo");
    expect(screen.getByText("Flow restaurado: Pesquisa de satisfação.")).toBeTruthy();
    expect(within(linhaDe("Pesquisa de satisfação")).getByText("Restaurado")).toBeTruthy();
    // O aviso tem o Desfazer, como as famílias do store que gravam na hora.
    expect(screen.getByRole("button", { name: "Desfazer" })).toBeTruthy();
  });

  it("restaurar o Documento usa restaurarDocumento, e a Comunidade concorda no feminino", async () => {
    const { seed, documento } = lixeiraDasFamilias();
    await montar(seed);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `Restaurar “${documento.title}”` }));
    });
    expect(atual!.documents.find((d) => d.id === documento.id)?.lifecycle).toBe("ativo");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar “Comunidade dos alunos”" }));
    });
    expect(atual!.comunidades.find((c) => c.id === "com_lix")?.lifecycle).toBe("ativo");
    expect(within(linhaDe("Comunidade dos alunos")).getByText("Restaurada")).toBeTruthy();
  });

  it("?familia=Flow (o «Ver na lixeira» dos Flows) abre recortada pela família", async () => {
    const { seed, documento } = lixeiraDasFamilias();
    parametros.atual = new URL(LIXEIRA_DOS_FLOWS, "http://x").searchParams;
    await montar(seed);
    expect(screen.getByText("Pesquisa de satisfação")).toBeTruthy();
    expect(screen.queryByText(documento.title)).toBeNull();
    expect(screen.getByRole("combobox", { name: "Família" }).textContent).toContain("Flow");
  });

  it("só a Tarefa tem prazo; as outras famílias dizem «sem prazo», e não uma contagem que não chega a nada", async () => {
    const { seed, tarefa, documento } = lixeiraDasFamilias();
    await montar(seed);
    expect(within(linhaDe(tarefa.title)).getByText(/^\d+ dias?$/)).toBeTruthy();
    expect(within(linhaDe(documento.title)).getByText("sem prazo")).toBeTruthy();
    expect(within(linhaDe("Pesquisa de satisfação")).queryByText(/^\d+ dias?$/)).toBeNull();
  });
});

describe("Lixeira › excluir de vez e eliminar (U-259, U-264)", () => {
  function negocio(): NegocioResumo {
    return {
      id: "neg_lix",
      titulo: "Proposta Descartada",
      valor: null,
      moeda: "BRL",
      probabilidadeEfetiva: 10,
      situacao: "aberto",
      estado: "na_lixeira",
      funilId: "fun_1",
      etapaId: "eta_1",
      empresa: null,
      contato: null,
      proprietarioId: THIAGO,
      dataPrevistaFechamento: null,
      encerradoEm: null,
      atualizadoEm: AGORA,
    };
  }

  it("o Negócio tem «Excluir permanentemente» no ⋯ da linha, com o Restaurar de sempre ao lado; excluir tira a linha", async () => {
    paginas["negocios:na_lixeira"] = { itens: [negocio()], total: 1 };
    await montar(buildSeed());
    await vi.waitFor(() => expect(screen.getByText("Proposta Descartada")).toBeTruthy());
    const linha = linhaDe("Proposta Descartada");
    expect(within(linha).getByRole("button", { name: "Restaurar “Proposta Descartada”" })).toBeTruthy();

    fireEvent.click(within(linha).getByRole("button", { name: "Ações de Proposta Descartada" }));
    const excluir = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(excluir.getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(excluir);
    const dialogo = screen.getByRole("alertdialog", { name: "Excluir Proposta Descartada permanentemente?" });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Excluir permanentemente" }));
    });

    await vi.waitFor(() => expect(screen.queryByText("Proposta Descartada", { selector: "a" })).toBeNull());
    expect(fetchMock.mock.calls.some(([url, init]) => (init as RequestInit | undefined)?.method === "DELETE" && String(url).endsWith("/negocios/neg_lix/permanente"))).toBe(true);
    expect(screen.getByText("Proposta Descartada excluído permanentemente.")).toBeTruthy();
  });

  it("o «Excluir permanentemente» da Tarefa confirma com o vermelho cheio e o mesmo verbo, e diz o que fica e onde (U-264, P3-8)", async () => {
    const { seed, tarefa } = lixeiraDasFamilias();
    await montar(seed);
    fireEvent.click(within(linhaDe(tarefa.title)).getByRole("button", { name: `Ações de ${tarefa.title}` }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    const dialogo = screen.getByRole("alertdialog", { name: `Excluir “${tarefa.title}” permanentemente?` });
    const confirmar = within(dialogo).getByRole("button", { name: "Excluir permanentemente" });
    expect(confirmar.classList.contains("btn-perigo-forte")).toBe(true);
    expect(confirmar.classList.contains("btn-perigo")).toBe(false);
    expect(dialogo.textContent).toContain("Não tem volta");
    expect(dialogo.textContent).toContain("continuam guardados no Espaço de Trabalho, mas não aparecem mais no app");
    expect(dialogo.textContent).toContain("Auditoria");
    expect(dialogo.textContent).not.toMatch(/Comentários|Registros de Tempo/);

    await act(async () => {
      fireEvent.click(confirmar);
    });
    expect(atual!.tasks.some((t) => t.id === tarefa.id)).toBe(false);
    expect(screen.getByText(`Tarefa excluída: ${tarefa.title}.`)).toBeTruthy();
  });

  it("a linha sem exclusão diz por quê na Dica do Restaurar, e a frase do protótipo saiu", async () => {
    const { seed, espaco } = lixeiraDasFamilias();
    espaco.lifecycle = "naLixeira";
    espaco.trashedAt = AGORA;
    await montar(seed);
    const restaurar = within(linhaDe(espaco.name)).getByRole("button", { name: `Restaurar “${espaco.name}”` });
    const descricao = (restaurar.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(descricao).toContain("Não se exclui daqui");
    expect(descricao).not.toContain("..");
    expect(within(linhaDe(espaco.name)).queryByRole("button", { name: /^(Mais ações|Ações) de/ })).toBeNull();
    expect(document.body.textContent).not.toMatch(/protótipo/i);
  });
});

/** O texto que o leitor de tela ouve como descrição de um controle (todos os ids do aria-describedby). */
function descricaoDe(el: HTMLElement): string {
  return (el.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
}

describe("Lixeira › a Dica do Restaurar (revisão da segunda passada)", () => {
  it("nenhuma família fica com o ponto duplo entre o que volta e o porquê de não se eliminar daqui", async () => {
    const { seed, espaco } = lixeiraDasFamilias();
    espaco.lifecycle = "naLixeira";
    espaco.trashedAt = AGORA;
    for (const colecao of [seed.folders, seed.lists, seed.agents, seed.automations] as Array<Array<{ lifecycle: string; trashedAt?: string }>>) {
      const primeiro = colecao[0];
      if (!primeiro) continue;
      primeiro.lifecycle = "naLixeira";
      primeiro.trashedAt = AGORA;
    }
    await montar(seed);
    const restaurares = screen.getAllByRole("button", { name: /^Restaurar “/ });
    // Tarefa, Espaço, Pasta, Lista, Agente, Automação e as cinco famílias novas.
    expect(restaurares.length).toBeGreaterThanOrEqual(11);
    for (const botao of restaurares) {
      const descricao = descricaoDe(botao);
      expect(descricao, botao.textContent ?? "").not.toContain("..");
    }
    // A linha sem exclusão junta as duas frases com um espaço só. (O nome do Espaço também é a origem da Pasta: o
    // botão se acha pelo nome acessível, que é só dele.)
    expect(descricaoDe(screen.getByRole("button", { name: `Restaurar “${espaco.name}”` }))).toContain("junto com ele. Não se exclui daqui");
  });

  it("o Link de Captação não promete voltar a encaminhar: volta ao estado de antes, e a Dica diz quando é recusado", async () => {
    const { seed } = lixeiraDasFamilias();
    await montar(seed);
    const descricao = descricaoDe(screen.getByRole("button", { name: "Restaurar “Link da campanha”" }));
    expect(descricao).toContain("Volta ao estado que tinha antes.");
    expect(descricao).toContain("Se outro Link passou a usar /l/campanha, a restauração é recusada até o endereço ficar livre.");
    expect(descricao).not.toMatch(/volta a encaminhar/);
  });

  it("com outro Link no mesmo endereço, a restauração é recusada inteira, como a Dica diz", async () => {
    const { seed } = lixeiraDasFamilias();
    seed.linksDeCaptacao.push({ id: "lnk_novo", nome: "Link novo", slug: "campanha", lifecycle: "ativo" } as unknown as LinkDeCaptacao);
    await montar(seed);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Restaurar “Link da campanha”" }));
    });
    expect(screen.getByText("Outro Link já ocupa /l/campanha.")).toBeTruthy();
    expect(atual!.linksDeCaptacao.find((l) => l.id === "lnk_lix")?.lifecycle).toBe("naLixeira");
  });
});

describe("Fechamento · Frente D1: a contagem da Lixeira (U-064)", () => {
  /** Uma Tarefa raiz nova na lixeira, com `filhas` Subtarefas: a do seed pode já ter as dela. */
  function raizComFilhas(filhas: number) {
    const { seed, tarefa } = lixeiraDasFamilias();
    const raiz = { ...tarefa, id: "tsk_u064_raiz", title: "Raiz da contagem" };
    seed.tasks.push(raiz);
    for (let i = 1; i <= filhas; i += 1) seed.tasks.push({ ...tarefa, id: `tsk_u064_filha_${i}`, title: `Filha ${i}`, parentTaskId: raiz.id });
    return { seed, raiz };
  }

  async function fraseDeEliminar(nome: string): Promise<string> {
    fireEvent.click(within(linhaDe(nome)).getByRole("button", { name: `Ações de ${nome}` }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    return screen.getByRole("alertdialog", { name: `Excluir “${nome}” permanentemente?` }).textContent ?? "";
  }

  it("«Excluir permanentemente» (era «Eliminar agora») conta as Subtarefas pela casca, com o verbo que concorda: 1 Subtarefa vai, 2 Subtarefas vão", async () => {
    const um = raizComFilhas(1);
    await montar(um.seed);
    expect(await fraseDeEliminar(um.raiz.title)).toContain("o tempo registrado, e 1 Subtarefa vai junto.");
    cleanup();

    const dois = raizComFilhas(2);
    await montar(dois.seed);
    expect(await fraseDeEliminar(dois.raiz.title)).toContain("o tempo registrado, e 2 Subtarefas vão junto.");
  });

  it("o prazo concorda com o número: 1 dia no cabeçalho, e a Tarefa que passou dele diz 0 dias, no plural", async () => {
    const { seed, tarefa } = lixeiraDasFamilias();
    seed.workspace.trashPolicy = { ...seed.workspace.trashPolicy, retentionDays: 1 };
    // Na lixeira há muito mais que 1 dia, qualquer que seja o relógio da máquina: restam 0.
    tarefa.trashedAt = "2020-01-01T00:00:00.000Z";
    await montar(seed);
    expect(screen.getByText(/ na lixeira · prazo de 1 dia para Tarefas$/)).toBeTruthy();
    expect(within(linhaDe(tarefa.title)).getByText("0 dias")).toBeTruthy();
  });
});

describe("Terceira passada · P3-8: um verbo só para apagar de vez, e o Contato que absorveu outro", () => {
  /** Um Contato do CRM na lixeira (o resumo que `GET /contatos?estado=na_lixeira` devolve). */
  function contatoNaLixeira(id: string, nome: string) {
    return { id, nomeDeExibicao: nome, estado: "na_lixeira", proprietarioId: THIAGO, emailPrincipal: null, telefonePrincipal: null, atualizadoEm: AGORA };
  }

  /** Os nomes dos itens do ⋯ de uma linha (abre, lê e fecha pelo Esc). */
  function itensDoMenu(nome: string, gatilho: string): string[] {
    fireEvent.click(within(linhaDe(nome)).getByRole("button", { name: gatilho }));
    const menu = screen.getByRole("menu", { name: gatilho });
    const nomes = within(menu).getAllByRole("menuitem").map((item) => item.textContent ?? "");
    fireEvent.keyDown(menu, { key: "Escape" });
    return nomes;
  }

  it("r2-escritor-a-1-01: o ⋯ da Tarefa e o do Contato têm o mesmo gatilho e o mesmo item, e o topo e a Dica sem exclusão falam o mesmo verbo", async () => {
    const { seed, tarefa, espaco } = lixeiraDasFamilias();
    espaco.lifecycle = "naLixeira";
    espaco.trashedAt = AGORA;
    paginas["contatos:na_lixeira"] = { itens: [contatoNaLixeira("ctt_lix", "Ana Descartada")], total: 1 };
    await montar(seed);
    await vi.waitFor(() => expect(screen.getByText("Ana Descartada")).toBeTruthy());

    // Revisão da P3-8: o gatilho também é um só, "Ações de {nome}", como todo ⋯ de linha; o "Mais ações de" da Tarefa
    // fazia o leitor de tela e a Dica sugerirem dois menus diferentes na mesma tabela.
    const daTarefa = itensDoMenu(tarefa.title, `Ações de ${tarefa.title}`);
    const doContato = itensDoMenu("Ana Descartada", "Ações de Ana Descartada");
    expect(daTarefa).toEqual(["Excluir permanentemente"]);
    expect(doContato).toEqual(daTarefa);
    expect(screen.queryAllByRole("button", { name: /^Mais ações de / })).toHaveLength(0);

    // O texto do topo diz o item pelo nome que ele tem, e as frases da tela (o topo e a Dica do Espaço, que não sai de
    // vez) usam "excluir": nenhum "eliminar" sobra na Lixeira.
    const topo = screen.getByText(/^Restaurar devolve o registro/);
    expect(topo.textContent).toContain("a agenda da Lista a exclui de vez");
    expect(topo.textContent).toContain("“Excluir permanentemente”, no ⋯ da linha, faz o mesmo sem esperar");
    expect(topo.textContent).toContain("Contatos, Empresas e Negócios também se excluem de vez");
    expect(descricaoDe(screen.getByRole("button", { name: `Restaurar “${espaco.name}”` }))).toContain(
      "Não se exclui daqui: só a Tarefa, o Contato, a Empresa e o Negócio saem de vez pela lixeira.",
    );
    expect(document.body.textContent).not.toMatch(/elimin/i);
  });

  it("r2-escritor-a-1-01: a Lixeira vazia diz que a Tarefa é excluída de vez depois do prazo", async () => {
    const seed = buildSeed();
    const familias = [
      seed.tasks,
      seed.spaces,
      seed.folders,
      seed.lists,
      seed.agents,
      seed.automations,
      seed.flows,
      seed.documents,
      seed.grupos,
      seed.comunidades,
      seed.linksDeCaptacao,
    ] as unknown as Array<Array<{ lifecycle: string }>>;
    for (const colecao of familias) {
      for (const registro of colecao) if (registro.lifecycle === "naLixeira") registro.lifecycle = "ativo";
    }
    await montar(seed);
    await vi.waitFor(() => expect(screen.getByText("A lixeira está vazia.")).toBeTruthy());
    expect(document.body.textContent).toMatch(/A Tarefa é excluída de vez depois de \d+ dias?; o resto espera alguém restaurar\./);
    expect(document.body.textContent).not.toMatch(/elimin/i);
  });

  it("U-235 (d): o Contato que absorveu outro numa mesclagem tem o «Excluir permanentemente» desligado com a frase; o outro Contato, não", async () => {
    const seed = buildSeed();
    // A mesclagem pelo próprio domínio: o Registro do sobrevivente é o que a Lixeira lê.
    expect(mesclarContatoNoEspaco(seed, THIAGO, { sobrevivente: { id: "ctt_sobrevivente", nome: "Ana Sobrevivente" }, absorvido: { id: "ctt_absorvido", nome: "Bruno" } }).ok).toBe(true);
    paginas["contatos:na_lixeira"] = {
      itens: [contatoNaLixeira("ctt_sobrevivente", "Ana Sobrevivente"), contatoNaLixeira("ctt_comum", "Carla Comum")],
      total: 2,
    };
    await montar(seed);
    await vi.waitFor(() => expect(screen.getByText("Ana Sobrevivente")).toBeTruthy());

    fireEvent.click(within(linhaDe("Ana Sobrevivente")).getByRole("button", { name: "Ações de Ana Sobrevivente" }));
    const excluir = screen.getByRole("menuitem", { name: "Excluir permanentemente" });
    expect(excluir.getAttribute("aria-disabled")).toBe("true");
    expect(excluir.getAttribute("title")).toBe(FRASE_DO_CONTATO_QUE_ABSORVEU);
    fireEvent.click(excluir);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu", { name: "Ações de Ana Sobrevivente" }), { key: "Escape" });
    // O Restaurar da linha não muda.
    expect(within(linhaDe("Ana Sobrevivente")).getByRole("button", { name: "Restaurar “Ana Sobrevivente”" }).getAttribute("aria-disabled")).not.toBe("true");

    fireEvent.click(within(linhaDe("Carla Comum")).getByRole("button", { name: "Ações de Carla Comum" }));
    expect(screen.getByRole("menuitem", { name: "Excluir permanentemente" }).getAttribute("aria-disabled")).not.toBe("true");
  });
});
