// @vitest-environment jsdom
/**
 * 07-07 Task 2 — a ficha de Funil lê o `FunilDetalhado` da api, configura
 * Etapas e Regras de encerramento por HTTP, leva a recusa de D-07 ao diálogo
 * certo, deixa a administração (D-14) só para Administrador/Proprietário e não
 * mostra o que a 007 não guarda (D-02). Nenhuma rede: `fetch` roteado por URL,
 * sessão falsa, `StoreProvider` de verdade com o seed.
 */

import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { podeNoCrm } from "@n1/dominio/crm/permissoes";
import {
  fraseFunilComNegocios,
  fraseFunilComNegociosAbertos,
  validarNovoPadrao,
  type ContagemDeNegocios,
  type EtapaDetalhada,
  type FunilDetalhado,
} from "@n1/dominio/crm/funis";
import { StoreProvider } from "@/dados/store";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";
import type { Transporte } from "@/dados/transporte";
import { useFunil } from "@/dados/crm/funis";
import FunilPage from "@/app/(shell)/crm/funis/[funil]/page";
import { FichaDeFunil } from "./ficha-de-funil";

const { obterSessao, trocarUrl, irPara } = vi.hoisted(() => ({
  obterSessao: vi.fn(),
  trocarUrl: vi.fn(),
  irPara: vi.fn(),
}));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

// `invalidarCrm` é espiado: o `mutate` global do SWR não alcança o cache isolado do `SWRConfig` do teste.
vi.mock("@/dados/crm/cliente-crm", async (original) => {
  const real = await original<typeof import("@/dados/crm/cliente-crm")>();
  return { ...real, invalidarCrm: vi.fn(async () => undefined) };
});

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/funis/f1",
  useRouter: () => ({ replace: trocarUrl, push: irPara }),
  useSearchParams: () => new URLSearchParams(),
}));

const SEM_NEGOCIOS: ContagemDeNegocios = { abertos: 0, ganhos: 0, perdidos: 0, arquivados: 0, naLixeira: 0, total: 0 };

function etapa(id: string, ordem: number, nome: string, probabilidadePadrao: number, negocios: Partial<ContagemDeNegocios> = {}): EtapaDetalhada {
  const contagem = { ...SEM_NEGOCIOS, ...negocios };
  return {
    id,
    funilId: "f1",
    nome,
    ordem,
    probabilidadePadrao,
    cor: null,
    descricao: null,
    criadoEm: "2026-10-01T10:00:00.000Z",
    negocios: {
      ...contagem,
      total: contagem.abertos + contagem.ganhos + contagem.perdidos + contagem.arquivados + contagem.naLixeira,
    },
  };
}

function funil(sobre: Partial<FunilDetalhado["funil"]> = {}, etapas?: EtapaDetalhada[]): FunilDetalhado {
  return {
    funil: {
      id: "f1",
      nome: "Vendas",
      descricao: null,
      cor: null,
      ordem: 0,
      padrao: false,
      privado: false,
      exigeMotivoPerda: false,
      exigeValorGanho: false,
      estado: "ativo",
      criadoPor: "mem_thiago",
      criadoEm: "2026-10-01T10:00:00.000Z",
      atualizadoEm: "2026-10-01T10:00:00.000Z",
      ...sobre,
    },
    // Fora de ordem de propósito: a ficha mostra pela `ordem`.
    etapas: etapas ?? [etapa("e2", 2, "Proposta", 50), etapa("e1", 1, "Novo", 10, { abertos: 2, ganhos: 1, arquivados: 1 })],
  };
}

function resposta(status: number, corpo: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => corpo } as Response;
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  trocarUrl.mockClear();
  irPara.mockClear();
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

/** A página de verdade: `useFunil` lê a ficha e `FichaDeFunil` a desenha. */
function Pagina() {
  const { data } = useFunil("f1");
  return data ? <FichaDeFunil funilId="f1" detalhado={data} /> : null;
}

function transporte(): Transporte {
  return {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
}

function montar(memberId = "mem_thiago") {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <StoreProvider sessao={{ memberId }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte()}>
        <Pagina />
      </StoreProvider>
    </SWRConfig>,
  );
}

/** GET /funis/f1 devolve a ficha; qualquer escrita devolve `escrita` (a ficha, por padrão). */
function rotear(ficha: FunilDetalhado, escrita?: (url: string, init: RequestInit) => Response) {
  fetchMock.mockImplementation(async (url: string, init: RequestInit) => {
    if (init.method === "GET" || init.method === undefined) return resposta(200, { ok: true, dados: ficha });
    return escrita ? escrita(url, init) : resposta(200, { ok: true, dados: ficha });
  });
}

function chamadas(): string[] {
  return (fetchMock.mock.calls as Array<[string, RequestInit]>).map(([url, init]) => `${init.method} ${url.replace("http://api", "")}`);
}

function escritas(): string[] {
  return chamadas().filter((c) => !c.startsWith("GET"));
}

function corpoDa(chamada: string): unknown {
  const achada = (fetchMock.mock.calls as Array<[string, RequestInit]>).find(
    ([url, init]) => `${init.method} ${url.replace("http://api", "")}` === chamada,
  );
  return achada?.[1].body === undefined ? undefined : JSON.parse(achada[1].body as string);
}

function linhasDeEtapa(): HTMLElement[] {
  return within(screen.getByRole("list", { name: "Etapas do Funil" })).getAllByRole("listitem");
}

describe("FichaDeFunil — leitura", () => {
  it("(a) lista as Etapas na ordem com probabilidade e contagens, e marca o Funil padrão", async () => {
    rotear(funil({ padrao: true }));
    const { container } = montar("mem_julia");

    await vi.waitFor(() => expect(container.textContent).toContain("Funil padrão"));
    expect(container.textContent).toContain("2 Etapas · 4 Negócios");
    const linhas = linhasDeEtapa();
    expect(linhas).toHaveLength(2);
    expect(linhas[0]?.textContent).toContain("Novo");
    expect(linhas[0]?.textContent).toContain("Probabilidade padrão 10%");
    // U-064: o singular só com 1 ("1 ganho", "1 arquivado"; era "1 ganhos"), o zero no plural.
    expect(linhas[0]?.textContent).toContain("2 abertos · 1 ganho · 0 perdidos");
    expect(linhas[0]?.textContent).toContain("1 arquivado");
    expect(linhas[0]?.textContent).not.toMatch(/1 ganhos|1 arquivados/);
    expect(linhas[0]?.textContent).not.toContain("na Lixeira");
    expect(linhas[1]?.textContent).toContain("Proposta");
    expect(linhas[1]?.textContent).toContain("Probabilidade padrão 50%");
    expect(linhas[1]?.textContent).toContain("0 abertos · 0 ganhos · 0 perdidos");
  });

  it("(g) não mostra Requisitos de Etapa nem Transições permitidas (D-02)", async () => {
    rotear(funil());
    const { container } = montar();
    await vi.waitFor(() => expect(container.textContent).toContain("Proposta"));
    for (const proibido of ["Requisito", "Exigência de", "Transições", "Transição"]) {
      expect(container.textContent).not.toContain(proibido);
    }
  });
});

describe("FichaDeFunil — Etapas", () => {
  it("(b) subir a segunda Etapa manda PUT com a permutação inteira", async () => {
    rotear(funil());
    montar();

    await screen.findByRole("list", { name: "Etapas do Funil" });
    // U-185: cada seta diz de qual Etapa é.
    const sobem = screen.getAllByRole("button", { name: /^Subir a Etapa / });
    expect(sobem.map((botao) => botao.getAttribute("aria-label"))).toEqual(["Subir a Etapa Novo", "Subir a Etapa Proposta"]);
    expect(sobem[0]?.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(sobem[1]!);

    await waitFor(() => expect(escritas()).toEqual(["PUT /funis/f1/etapas/ordem"]));
    expect(corpoDa("PUT /funis/f1/etapas/ordem")).toEqual({ etapaIds: ["e2", "e1"] });
  });

  it("(c) crm-45: Remover mora no ⋯ da Etapa e SEMPRE passa pelo diálogo (com Negócios remapeia, sem Negócios confirma)", async () => {
    rotear(funil());
    montar();

    await screen.findByRole("list", { name: "Etapas do Funil" });
    const [novo, proposta] = linhasDeEtapa();
    // Nenhum Remover vermelho solto na linha.
    expect(within(novo!).queryByRole("button", { name: "Remover" })).toBeNull();
    fireEvent.click(within(novo!).getByRole("button", { name: "Ações da Etapa Novo" }));
    const remover = screen.getByRole("menuitem", { name: "Remover" });
    expect(remover.getAttribute("data-destrutivo")).toBe("true");
    fireEvent.click(remover);
    expect(trocarUrl).toHaveBeenCalledTimes(1);
    expect(String(trocarUrl.mock.calls[0]?.[0])).toContain("remapear-etapa=e1");
    expect(escritas()).toEqual([]);

    // Sem Negócios também confirma: o Remover não apaga mais no clique.
    fireEvent.click(within(proposta!).getByRole("button", { name: "Ações da Etapa Proposta" }));
    fireEvent.click(within(screen.getByRole("menu", { name: "Ações da Etapa Proposta" })).getByRole("menuitem", { name: "Remover" }));
    expect(String(trocarUrl.mock.calls.at(-1)?.[0])).toContain("remapear-etapa=e2");
    expect(escritas()).toEqual([]);
  });

  it("(c) a única Etapa tem Remover desabilitado com o motivo", async () => {
    rotear(funil({}, [etapa("e1", 1, "Novo", 10)]));
    montar();

    await screen.findByRole("list", { name: "Etapas do Funil" });
    fireEvent.click(within(linhasDeEtapa()[0]!).getByRole("button", { name: "Ações da Etapa Novo" }));
    const remover = screen.getByRole("menuitem", { name: "Remover" });
    expect(remover.getAttribute("aria-disabled")).toBe("true");
    expect(remover.getAttribute("title")).toBe("Um Funil precisa de ao menos uma Etapa.");
    fireEvent.click(remover);
    expect(escritas()).toEqual([]);
    expect(trocarUrl).not.toHaveBeenCalled();
  });

  it("(c) escritor-C-03: a Etapa grava ao sair do campo, diz Salvo na linha e não é remontada (o foco segue)", async () => {
    let ficha = funil();
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (init.method === "PATCH") {
        // O servidor devolve o nome novo: a leitura seguinte já o traz.
        ficha = funil({}, [etapa("e2", 2, "Proposta", 50), etapa("e1", 1, "Entrada", 10, { abertos: 2, ganhos: 1, arquivados: 1 })]);
      }
      return resposta(200, { ok: true, dados: ficha });
    });
    montar();

    const nome = await screen.findByLabelText("Nome da Etapa Novo");
    const linha = nome.closest("li") as HTMLElement;
    fireEvent.change(nome, { target: { value: "Entrada" } });
    fireEvent.blur(nome);
    await waitFor(() => expect(escritas()).toEqual(["PATCH /etapas/e1"]));
    expect(await within(linha).findByText("Salvo")).toBeTruthy();
    // A mesma linha (o mesmo nó), com o valor do servidor: a gravação não a remontou.
    expect(linha.isConnected).toBe(true);
    expect((within(linha).getByRole("textbox") as HTMLInputElement).value).toBe("Entrada");
  });

  it("(h) renomear a Etapa sai por PATCH /etapas/:id e a probabilidade também", async () => {
    rotear(funil());
    montar();

    const nome = await screen.findByLabelText("Nome da Etapa Novo");
    fireEvent.change(nome, { target: { value: "Lead novo" } });
    fireEvent.blur(nome);
    await waitFor(() => expect(escritas()).toEqual(["PATCH /etapas/e1"]));
    expect(corpoDa("PATCH /etapas/e1")).toEqual({ nome: "Lead novo" });

    const probabilidade = screen.getByLabelText("Probabilidade padrão da Etapa Proposta (%)");
    fireEvent.change(probabilidade, { target: { value: "60" } });
    fireEvent.blur(probabilidade);
    await waitFor(() => expect(escritas()).toContain("PATCH /etapas/e2"));
    expect(corpoDa("PATCH /etapas/e2")).toEqual({ probabilidadePadrao: 60 });
  });

  it("(h) nome de Etapa repetido é recusado no domínio, sem ir ao servidor", async () => {
    rotear(funil());
    montar();

    const nome = await screen.findByLabelText("Nome da Etapa Novo");
    fireEvent.change(nome, { target: { value: " proposta " } });
    fireEvent.blur(nome);
    // A frase começa pela Etapa (WP5): o leitor de tela a ouve sem ver a linha.
    await screen.findByText('Etapa “Novo”: Já existe uma Etapa chamada "proposta" neste Funil.');
    expect(escritas()).toEqual([]);
  });

  it("(h) WP5: a probabilidade fora de 0 a 100 marca o campo DELA (não o nome), ligada a ele e dizendo a Etapa", async () => {
    rotear(funil());
    montar();

    const nome = await screen.findByLabelText("Nome da Etapa Proposta");
    const probabilidade = screen.getByLabelText("Probabilidade padrão da Etapa Proposta (%)");
    fireEvent.change(probabilidade, { target: { value: "150" } });
    fireEvent.blur(probabilidade);

    const erro = await screen.findByText("Etapa “Proposta”: A probabilidade da Etapa é um número inteiro de 0 a 100.");
    expect(probabilidade.getAttribute("aria-invalid")).toBe("true");
    expect(nome.getAttribute("aria-invalid")).toBe("false");
    expect(probabilidade.getAttribute("aria-describedby")).toBe(erro.id);
    expect(nome.getAttribute("aria-describedby")).toBeNull();
    expect(escritas()).toEqual([]);

    // Corrigir o campo tira o erro na hora (escritor-C-02).
    fireEvent.change(probabilidade, { target: { value: "60" } });
    expect(screen.queryByText(/A probabilidade da Etapa é um número inteiro/)).toBeNull();
    expect(probabilidade.getAttribute("aria-invalid")).toBe("false");
  });

  it("(i) WP5: \"Adicionar Etapa\" abre o formulário com o foco no nome, não o fecha (diz que está aberto) e o Cancelar devolve o foco", async () => {
    rotear(funil());
    montar();

    const abrir = await screen.findByRole("button", { name: "Adicionar Etapa" });
    expect(abrir.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(abrir);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Nome da nova Etapa")));
    expect(abrir.getAttribute("aria-expanded")).toBe("true");
    expect(abrir.getAttribute("aria-disabled")).toBe("true");
    expect(abrir.getAttribute("title")).toBe("O formulário já está aberto.");
    // Clicar de novo não fecha (nem descarta) o que foi digitado.
    fireEvent.change(screen.getByLabelText("Nome da nova Etapa"), { target: { value: "Fechamento" } });
    fireEvent.click(abrir);
    expect((screen.getByLabelText("Nome da nova Etapa") as HTMLInputElement).value).toBe("Fechamento");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByLabelText("Nome da nova Etapa")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Adicionar Etapa" }));
  });

  it("(i) Adicionar Etapa manda POST com nome, probabilidade e posição", async () => {
    rotear(funil());
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Adicionar Etapa" }));
    fireEvent.change(screen.getByLabelText("Nome da nova Etapa"), { target: { value: "Fechamento" } });
    fireEvent.change(screen.getByLabelText("Probabilidade padrão (%)"), { target: { value: "90" } });
    fireEvent.change(screen.getByLabelText("Posição (opcional)"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Adicionar" }));

    await waitFor(() => expect(escritas()).toEqual(["POST /funis/f1/etapas"]));
    expect(corpoDa("POST /funis/f1/etapas")).toEqual({ nome: "Fechamento", probabilidadePadrao: 90, posicao: 3 });
  });
});

describe("FichaDeFunil — Funil", () => {
  it("(d) Excluir com Negócios: o item do ⋯ nasce desligado com a contagem (§10), e Migrar Negócios está no mesmo menu", async () => {
    rotear(funil());
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    const excluir = screen.getByRole("menuitem", { name: "Excluir" });
    expect(excluir.getAttribute("aria-disabled")).toBe("true");
    expect(excluir.getAttribute("title")).toBe(fraseFunilComNegocios(4));
    fireEvent.click(excluir);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // Arquivar também: há Negócio aberto (RN-FUN-12).
    expect(screen.getByRole("menuitem", { name: "Arquivar" }).getAttribute("title")).toBe(fraseFunilComNegociosAbertos(2));

    fireEvent.click(screen.getByRole("menuitem", { name: "Migrar Negócios" }));
    expect(String(trocarUrl.mock.calls.at(-1)?.[0])).toContain("migrar-negocios=");
    expect(escritas()).toEqual([]);
  });

  it("(d) a recusa da api numa corrida (FUNIL_COM_NEGOCIOS) fica no diálogo, com o botão que abre a migração", async () => {
    const frase = "Este Funil ainda tem 3 Negócios. Migre os Negócios para outro Funil antes de removê-lo.";
    const vazio = funil({}, [etapa("e2", 2, "Proposta", 50), etapa("e1", 1, "Novo", 10)]);
    rotear(vazio, (_url, init) =>
      init.method === "DELETE"
        ? resposta(409, { ok: false, error: frase, codigo: "FUNIL_COM_NEGOCIOS", bloqueios: { negocios: { total: 3, itens: [] } } })
        : resposta(200, { ok: true, dados: vazio }),
    );
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    const dialogo = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Enviar para a Lixeira" }));

    const caixa = await within(dialogo).findByRole("alert");
    expect(within(caixa).getByText(frase)).toBeTruthy();
    expect(escritas()).toEqual(["DELETE /funis/f1"]);
    fireEvent.click(within(caixa).getByRole("button", { name: "Migrar Negócios" }));
    expect(String(trocarUrl.mock.calls.at(-1)?.[0])).toContain("migrar-negocios=");
    // O diálogo da exclusão fecha antes de o da migração abrir.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("(d) escritor-C-14: excluir de vez fala das Etapas do Funil, não de Identificadores nem Endereços", async () => {
    const naLixeira = funil({ estado: "na_lixeira" }, [etapa("e2", 2, "Proposta", 50), etapa("e1", 1, "Novo", 10)]);
    rotear(naLixeira);
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir permanentemente" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo.textContent).toContain("Vendas e as 2 Etapas dele serão apagados de vez.");
    expect(dialogo.textContent).not.toMatch(/Identificadores|Endereços/);
  });

  it("(e) um Membro vê a ficha inteira, sem nenhum botão de escrita habilitado, e a linha de apoio", async () => {
    rotear(funil());
    const { container } = montar("mem_julia");

    await screen.findByRole("list", { name: "Etapas do Funil" });
    expect(container.textContent).toContain("Só Administrador e Proprietário alteram Funis e Etapas.");
    expect(container.textContent).toContain("Novo");
    expect(container.textContent).toContain("Proposta");
    const frase = podeNoCrm("membro", "ativo", "editar", "funil");
    for (const nome of [/^Subir a Etapa /, /^Descer a Etapa /, "Adicionar Etapa"]) {
      const botoes = screen.getAllByRole("button", { name: nome });
      for (const botao of botoes) expect(botao.getAttribute("aria-disabled"), String(nome)).toBe("true");
    }
    expect(typeof frase).toBe("string");
    // O ⋯ do cabeçalho: tudo desligado com a frase do Papel, nunca escondido.
    fireEvent.click(screen.getByRole("button", { name: "Ações de Vendas" }));
    for (const nome of ["Definir como padrão", "Migrar Negócios", "Arquivar", "Excluir"]) {
      expect(screen.getByRole("menuitem", { name: nome }).getAttribute("aria-disabled"), nome).toBe("true");
    }
    // A frase do Papel aparece sem o código da regra (segunda passada: "(RN-FUN-17)").
    expect(screen.getByRole("menuitem", { name: "Excluir" }).getAttribute("title")).toBe(semCodigoDeRegra(frase ?? ""));
    for (const chave of screen.getAllByRole("switch")) expect((chave as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByLabelText("Nome da Etapa Novo")).toBeNull();
    fireEvent.click(within(linhasDeEtapa()[0]!).getByRole("button", { name: "Ações da Etapa Novo" }));
    const remover = within(screen.getByRole("menu", { name: "Ações da Etapa Novo" })).getByRole("menuitem", { name: "Remover" });
    expect(remover.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(remover);
    expect(escritas()).toEqual([]);
  });

  it("(f) Definir como padrão (no ⋯) manda POST /padrao", async () => {
    rotear(funil());
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Definir como padrão" }));
    await waitFor(() => expect(escritas()).toEqual(["POST /funis/f1/padrao"]));
    await screen.findByText("Vendas é o Funil padrão.");
  });

  it("(f) o Funil padrão não oferece Definir como padrão; o privado e o arquivado o mostram desligado com a frase do domínio", async () => {
    for (const sobre of [{ padrao: true }, { privado: true }, { estado: "arquivado" as const }]) {
      rotear(funil(sobre));
      const { unmount } = montar();
      fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
      const item = screen.queryByRole("menuitem", { name: "Definir como padrão" });
      if (sobre.padrao) expect(item).toBeNull();
      else {
        const regra = validarNovoPadrao({ estado: sobre.estado ?? "ativo", privado: sobre.privado ?? false });
        expect(item?.getAttribute("aria-disabled")).toBe("true");
        expect(item?.getAttribute("title")).toBe(regra.ok ? undefined : regra.error);
      }
      unmount();
    }
  });

  it("(j) as Regras de encerramento são interruptores que mandam PATCH", async () => {
    rotear(funil());
    montar();

    const chave = await screen.findByRole("switch", { name: "Exigir valor ao marcar como ganho" });
    expect(chave.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(chave);
    await waitFor(() => expect(escritas()).toEqual(["PATCH /funis/f1"]));
    expect(corpoDa("PATCH /funis/f1")).toEqual({ exigeValorGanho: true });
  });

  it("(n) Terceira passada · P3-3 (U-089): o Nome grava no Enter, só o que mudou, sem Salvar nem Descartar; o nome repetido cai no campo Nome", async () => {
    rotear(funil(), (_url, init) =>
      init.method === "PATCH"
        ? resposta(409, { ok: false, error: "Já existe um Funil com este nome.", codigo: "FUNIL_NOME_EM_USO", campo: "nome" })
        : resposta(200, { ok: true, dados: funil() }),
    );
    montar();

    // Um modelo de gravação só na página (o das Etapas e das chaves): nem Salvar alterações nem Descartar, mude ou não.
    const campo = (await screen.findByLabelText("Nome")) as HTMLInputElement;
    expect(screen.queryByRole("button", { name: "Salvar alterações" })).toBeNull();
    fireEvent.change(campo, { target: { value: "Pós-venda" } });
    expect(screen.queryByRole("button", { name: "Salvar alterações" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Descartar" })).toBeNull();
    fireEvent.keyDown(campo, { key: "Enter" });

    await waitFor(() => expect(escritas()).toEqual(["PATCH /funis/f1"]));
    expect(corpoDa("PATCH /funis/f1")).toEqual({ nome: "Pós-venda" });
    await screen.findByText("Já existe um Funil com este nome.");
    expect(campo.value).toBe("Pós-venda");
    expect(screen.queryByText("Nome salvo")).toBeNull();
    // A recusa fica no campo até a pessoa mudar o nome: o blur seguinte não manda o mesmo nome de novo.
    fireEvent.blur(campo);
    expect(escritas()).toEqual(["PATCH /funis/f1"]);
    // Sem nome, o domínio recusa antes de qualquer ida à api, no campo.
    fireEvent.change(campo, { target: { value: "  " } });
    fireEvent.blur(campo);
    expect(await screen.findByText("O Funil precisa de um nome.")).toBeTruthy();
    expect(escritas()).toEqual(["PATCH /funis/f1"]);
  });

  it("(n2) Terceira passada · P3-3 (U-089, r2-crm-2-02): a Descrição grava no blur e o Nome no Enter, dizem que salvaram e o campo fica com o foco; Esc volta ao salvo sem gravar", async () => {
    let ficha = funil();
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
      if (init.method === "PATCH") {
        const corpo = JSON.parse(init.body as string) as { nome?: string; descricao?: string };
        ficha = funil({ nome: corpo.nome ?? ficha.funil.nome, descricao: corpo.descricao ?? ficha.funil.descricao });
      }
      return resposta(200, { ok: true, dados: ficha });
    });
    const corpos = () =>
      (fetchMock.mock.calls as Array<[string, RequestInit]>).filter(([, init]) => init.method === "PATCH").map(([, init]) => JSON.parse(init.body as string));
    montar();

    const descricao = (await screen.findByLabelText("Descrição")) as HTMLTextAreaElement;
    act(() => descricao.focus());
    fireEvent.change(descricao, { target: { value: "Clientes novos " } });
    fireEvent.blur(descricao);
    await waitFor(() => expect(corpos()).toEqual([{ descricao: "Clientes novos" }]));
    expect(await screen.findByText("Descrição salva")).toBeTruthy();
    // O mesmo campo (o mesmo nó): a gravação não remontou o painel.
    expect(descricao.isConnected).toBe(true);

    const nome = screen.getByLabelText("Nome") as HTMLInputElement;
    act(() => nome.focus());
    fireEvent.change(nome, { target: { value: "Pós-venda" } });
    fireEvent.keyDown(nome, { key: "Enter" });
    await waitFor(() => expect(corpos()).toEqual([{ descricao: "Clientes novos" }, { nome: "Pós-venda" }]));
    expect(await screen.findByText("Nome salvo")).toBeTruthy();
    // O foco continua no campo (o Descartar que sumia e a remontagem pela `key` o jogavam no <body>).
    expect(nome.isConnected).toBe(true);
    expect(document.activeElement).toBe(nome);
    // O blur depois do Enter não manda o mesmo nome de novo.
    fireEvent.blur(nome);
    expect(corpos()).toHaveLength(2);

    // Esc volta ao valor salvo, sem gravar e sem sair do campo.
    act(() => nome.focus());
    fireEvent.change(nome, { target: { value: "Rascunho" } });
    expect(screen.queryByText("Nome salvo")).toBeNull();
    fireEvent.keyDown(nome, { key: "Escape" });
    expect(nome.value).toBe("Pós-venda");
    expect(document.activeElement).toBe(nome);
    fireEvent.blur(nome);
    expect(corpos()).toHaveLength(2);
  });

  it("Terceira passada · P3-3 (r2-crm-2-01): no Funil padrão, Arquivar e Excluir desligados têm o mesmo title, e a frase aparece à vista uma vez no menu", async () => {
    rotear(funil({ padrao: true }));
    montar();
    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    const menu = screen.getByRole("menu", { name: "Ações de Vendas" });
    const frase = "O Funil padrão não pode ser arquivado nem ir para a lixeira. Defina outro Funil como padrão antes.";
    expect(within(menu).getByRole("menuitem", { name: "Arquivar" }).getAttribute("title")).toBe(frase);
    expect(within(menu).getByRole("menuitem", { name: "Excluir" }).getAttribute("title")).toBe(frase);
    expect(within(menu).getAllByText(frase).filter((no) => !no.hasAttribute("hidden"))).toHaveLength(1);
  });

  it("Terceira passada · P3-3 (r2-crm-2-01): para quem não tem o Papel, a frase dele aparece à vista uma vez no ⋯, sob o Excluir; os três itens de cima a guardam na dica", async () => {
    rotear(funil());
    montar("mem_julia");
    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    const menu = screen.getByRole("menu", { name: "Ações de Vendas" });
    const frase = semCodigoDeRegra(podeNoCrm("membro", "ativo", "editar", "funil") ?? "");
    const itens = ["Definir como padrão", "Migrar Negócios", "Arquivar", "Excluir"].map((nome) => within(menu).getByRole("menuitem", { name: nome }));
    for (const item of itens) {
      expect(item.getAttribute("aria-disabled"), item.textContent ?? "").toBe("true");
      expect(item.getAttribute("title")).toBe(frase);
      // O leitor de tela ouve o porquê em cada item.
      expect(document.getElementById(item.getAttribute("aria-describedby") ?? "")?.textContent).toBe(frase);
    }
    const aVista = within(menu)
      .getAllByText(frase)
      .filter((no) => !no.hasAttribute("hidden"));
    expect(aVista).toHaveLength(1);
    expect(itens.at(-1)?.contains(aVista[0] ?? null)).toBe(true);
  });

  it("Terceira passada · P3-3 (U-004, parte b): o cabeçalho tem a trilha 'Funis' de volta à lista, no molde do Negócio", async () => {
    rotear(funil());
    montar();
    const trilha = await screen.findByRole("link", { name: "Funis" });
    expect(trilha.getAttribute("href")).toBe("/crm/funis");
    expect(trilha.closest("header")).not.toBeNull();
  });

  it("(k) Migrar Negócios fica desligado sem Negócios, com o motivo", async () => {
    rotear(funil({}, [etapa("e1", 1, "Novo", 10)]));
    montar();

    fireEvent.click(await screen.findByRole("button", { name: "Ações de Vendas" }));
    const migrar = screen.getByRole("menuitem", { name: "Migrar Negócios" });
    expect(migrar.getAttribute("aria-disabled")).toBe("true");
    expect(migrar.getAttribute("title")).toBe("Este Funil não tem Negócios.");
  });

  it("(k) escritor-C-04: a chave Privado só aparece num Funil já privado (para desligar), sem texto de fase do projeto", async () => {
    rotear(funil());
    const { container, unmount } = montar();
    await screen.findByLabelText("Nome");
    expect(screen.queryByRole("switch", { name: "Privado" })).toBeNull();
    unmount();

    rotear(funil({ privado: true }));
    const segundo = montar();
    expect(await screen.findByRole("switch", { name: "Privado" })).toBeTruthy();
    expect(segundo.container.textContent).not.toMatch(/Nesta fase|chega depois/);
    expect(container.textContent).not.toMatch(/Nesta fase/);
  });
});

describe("página /crm/funis/[funil]", () => {
  async function montarPagina(id: string) {
    const params = Promise.resolve({ funil: id });
    let resultado!: ReturnType<typeof render>;
    await act(async () => {
      resultado = render(
        <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
          <StoreProvider sessao={{ memberId: "mem_thiago" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte()}>
            <Suspense fallback="carregando">
              <FunilPage params={params} />
            </Suspense>
          </StoreProvider>
        </SWRConfig>,
      );
    });
    return resultado.container;
  }

  it("(l) 404 da api mostra Funil não encontrado com a saída para a lista, sem texto de migração interna (escritor-C-20)", async () => {
    fetchMock.mockResolvedValue(resposta(404, { ok: false, error: "Funil não encontrado.", codigo: "FUNIL_NAO_ENCONTRADO" }));
    const container = await montarPagina("antigo");
    await vi.waitFor(() => expect(container.textContent).toContain("Funil não encontrado."));
    expect(container.textContent).toContain("Ele pode ter sido excluído permanentemente.");
    expect(container.textContent).not.toContain("cadastro anterior");
    expect(screen.getByRole("link", { name: "Voltar para Funis" }).getAttribute("href")).toBe("/crm/funis");
    // Terceira passada · P3-3 (U-019): o cabeçalho diz o mesmo que o corpo, não só "Funil".
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Funil não encontrado");
  });

  it("(m) sucesso desenha a ficha pela api", async () => {
    rotear(funil());
    const container = await montarPagina("f1");
    await vi.waitFor(() => expect(container.textContent).toContain("Proposta"));
    expect(chamadas()[0]).toBe("GET /funis/f1");
  });
});

/* ── Fechamento · Frente C ───────────────────────────────────────────────────────────────────────────────── */

describe("FichaDeFunil, Fechamento · Frente C: o raro e o destrutivo no fim do ⋯ (U-004, conferido)", () => {
  it("o Funil não tem Editar à parte (Etapas e o painel se editam no lugar); no ⋯, Arquivar e Excluir fecham a lista", async () => {
    rotear(funil());
    const { container } = montar();
    await vi.waitFor(() => expect(container.textContent).toContain("Proposta"));
    expect(screen.queryByRole("button", { name: "Editar" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ações de Vendas" }));
    const itens = screen.getAllByRole("menuitem").map((item) => item.querySelector(".item-menu-rotulo")?.textContent);
    expect(itens).toEqual(["Definir como padrão", "Migrar Negócios", "Arquivar", "Excluir"]);
  });
});

describe("FichaDeFunil, Fechamento · Frente D2 (U-064): a contagem do cabeçalho e das Etapas", () => {
  it("(D2-1) uma Etapa no singular, o milhar nos Negócios e a linha da Etapa no plural certo", async () => {
    rotear(funil({}, [etapa("e1", 1, "Novo", 10, { abertos: 1234, ganhos: 1 })]));
    const { container } = montar("mem_julia");

    await vi.waitFor(() => expect(container.textContent).toContain("1 Etapa · 1.235 Negócios"));
    expect(linhasDeEtapa()[0]?.textContent).toContain("1.234 abertos · 1 ganho · 0 perdidos");
    expect(container.textContent).not.toMatch(/\b1234\b|\b1235\b|1 Etapas/);
  });
});
