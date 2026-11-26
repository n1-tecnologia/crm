// @vitest-environment jsdom
/**
 * Fase 10, 2.6.2 (EST-08) — o editor da aba "Visualizações". Monta o editor com o
 * seed real e o `StoreProvider` de verdade; o transporte devolve a própria cópia
 * como o estado do servidor (o que `transporteEmMemoria` faz) e guarda as
 * chamadas, para o teste ler o que foi gravado e a tela refletir o resultado.
 *
 * Revisão do P3-7 (U-223): o editor relata cada gravação pelo `report` de quem o
 * hospeda (as Configurações) e não desenha mais aviso nenhum. Montado sozinho, o
 * teste lê o que ele mandou ao `report`; montado nas Configurações, onde o aviso
 * mora (`.avisos-flutuantes`, filho do corpo, e não acima da tabela).
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { containerAdminRefusal } from "@n1/dominio/derive";
import { setContainerBlock, setContainerDefaultViews } from "@n1/dominio/operations/configuration";
import { saveView } from "@n1/dominio/operations";
import type { DataState, OperationResult } from "@n1/dominio/state";
import type { ChamadaDeOperacao } from "@n1/dominio/operations";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { ContainerSettings } from "./container-settings";
import { EditorDeVisualizacoesPadrao } from "./editor-de-visualizacoes-padrao";

// Só para as Configurações (o último bloco): a aba Visualizações aberta pelo endereço.
vi.mock("next/navigation", () => ({
  usePathname: () => "/estrutura/espacos/spc_com/configuracoes",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ aba: "visualizacoes" }),
}));

vi.mock("@/dados/crm/canais", () => ({
  useCanais: () => ({ data: { ok: true, itens: [], total: 0 } }),
}));

afterEach(() => cleanup());

const ESPACO = "spc_com";
const TODOS = ["lista", "quadro", "calendario", "tabela", "linhaDoTempo"] as const;

function transporteQueGuarda(chamadas: ChamadaDeOperacao[]): Transporte {
  return {
    async gravar(pedido) {
      chamadas.push(...pedido.chamadas);
      return {
        tipo: "estado",
        resultado: pedido.resultado,
        estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
      };
    },
    hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  };
}

function montar(
  props: { tipo: "space" | "folder" | "list"; id: string; conversacional?: boolean; desligadoPor?: string },
  estado: DataState = buildSeed(),
  memberId: string = estado.workspace.ownerMemberId,
) {
  const chamadas: ChamadaDeOperacao[] = [];
  // O `report` de quem hospeda (as Configurações): o editor não desenha aviso nenhum.
  const report = vi.fn<(result: OperationResult<unknown>, message: string) => void>();
  render(
    <StoreProvider sessao={{ memberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporteQueGuarda(chamadas)}>
      <EditorDeVisualizacoesPadrao conversacional={false} report={report} {...props} />
    </StoreProvider>,
  );
  return { chamadas, report };
}

/** O último sucesso que o editor mandou ao `report`, com a frase inteira. */
function ultimoSucesso(report: ReturnType<typeof montar>["report"]): string | undefined {
  const [resultado, frase] = report.mock.lastCall ?? [];
  return resultado?.ok ? frase : undefined;
}

const caixa = (tipo: string) => screen.getByRole("checkbox", { name: tipo }) as HTMLInputElement;
const radio = (tipo: string) => screen.getByRole("radio", { name: `Inicial: ${tipo}` }) as HTMLInputElement;

describe("EditorDeVisualizacoesPadrao — o Espaço (EST-08)", () => {
  it("sem definição própria mostra os cinco tipos marcados, a Lista como inicial e nenhum «Voltar a herdar»", () => {
    montar({ tipo: "space", id: ESPACO });

    for (const tipo of ["Lista", "Quadro", "Calendário", "Tabela", "Linha do tempo"]) expect(caixa(tipo).checked).toBe(true);
    expect(radio("Lista").checked).toBe(true);
    expect(radio("Quadro").checked).toBe(false);
    expect(screen.getByRole("radiogroup", { name: "Visualização inicial" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Voltar a herdar" })).toBeNull();
  });

  it("o tipo inicial não se desmarca: a caixa fica desligada com o motivo ligado por aria-describedby", () => {
    montar({ tipo: "space", id: ESPACO });

    const lista = caixa("Lista");
    expect(lista.disabled).toBe(true);
    const motivo = document.getElementById(lista.getAttribute("aria-describedby") ?? "");
    expect(motivo?.textContent).toBe("É a Visualização inicial. Escolha outra antes de desmarcar.");
    expect(caixa("Quadro").disabled).toBe(false);
  });

  it("desmarcar Calendário grava `disponiveis` sem `calendario` e cria a definição própria", async () => {
    const { chamadas, report } = montar({ tipo: "space", id: ESPACO });

    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });

    expect(chamadas).toEqual([
      {
        nome: "setContainerDefaultViews",
        args: ["space", ESPACO, { disponiveis: ["lista", "quadro", "tabela", "linhaDoTempo"], inicial: "lista" }],
      },
    ]);
    expect(caixa("Calendário").checked).toBe(false);
    expect(radio("Calendário").disabled).toBe(true);
    expect(ultimoSucesso(report)).toBe("Visualizações padrão alteradas.");
    // O aviso é de quem hospeda: o editor não desenha nenhum.
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: "Voltar a herdar" })).toBeTruthy();
  });

  it("escolher Quadro como inicial grava `inicial: quadro` e libera a caixa da Lista", async () => {
    const { chamadas } = montar({ tipo: "space", id: ESPACO });

    await act(async () => {
      fireEvent.click(radio("Quadro"));
    });

    expect(chamadas).toEqual([
      { nome: "setContainerDefaultViews", args: ["space", ESPACO, { disponiveis: [...TODOS], inicial: "quadro" }] },
    ]);
    expect(radio("Quadro").checked).toBe(true);
    expect(caixa("Quadro").disabled).toBe(true);
    expect(caixa("Lista").disabled).toBe(false);
  });

  it("o rádio de um tipo não marcado fica desligado", async () => {
    montar({ tipo: "space", id: ESPACO });
    await act(async () => {
      fireEvent.click(caixa("Tabela"));
    });
    expect(radio("Tabela").disabled).toBe(true);
    expect(radio("Quadro").disabled).toBe(false);
  });

  it("«Voltar a herdar» confirma antes (segunda passada, U-048), grava null e a tela volta ao valor herdado, com o foco na tabela", async () => {
    const { chamadas, report } = montar({ tipo: "space", id: ESPACO });
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    const antes = chamadas.length;

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Voltar a herdar" }));
    });
    // Antes gravava na hora e descartava a inicial escolhida aqui: agora pergunta.
    expect(chamadas.length).toBe(antes);
    const dialogo = screen.getByRole("alertdialog", { name: "Voltar a herdar as Visualizações padrão?" });
    expect(dialogo.textContent).toContain("inclusive a Visualização inicial");
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Voltar a herdar" }));
    });

    expect(chamadas.at(-1)).toEqual({ nome: "setContainerDefaultViews", args: ["space", ESPACO, null] });
    expect(caixa("Calendário").checked).toBe(true);
    expect(screen.queryByRole("button", { name: "Voltar a herdar" })).toBeNull();
    expect(ultimoSucesso(report)).toBe("Visualizações padrão voltaram a ser herdadas.");
    expect(document.activeElement?.tagName).toBe("INPUT");
  });

  it("«Cancelar» na confirmação de «Voltar a herdar» não grava nada", async () => {
    const { chamadas } = montar({ tipo: "space", id: ESPACO });
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    const antes = chamadas.length;
    fireEvent.click(screen.getByRole("button", { name: "Voltar a herdar" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Cancelar" }));
    expect(chamadas.length).toBe(antes);
    expect(screen.getByRole("button", { name: "Voltar a herdar" })).toBeTruthy();
  });

  it("U-070: o rádio «Inicial» mora numa célula que é o rótulo dele (o alvo deixa de ser o círculo de 16 px)", () => {
    montar({ tipo: "space", id: ESPACO });
    const celula = radio("Quadro").closest("label");
    expect(celula?.className).toContain("celula-de-escolha");
    fireEvent.click(celula as HTMLElement);
    expect(radio("Quadro").checked).toBe(true);
  });
});

describe("EditorDeVisualizacoesPadrao — Pasta e Lista", () => {
  it("editar uma Pasta que herda parte do valor EFETIVO (o do Espaço) alterado pela mudança", async () => {
    const estado = buildSeed();
    const dono = estado.workspace.ownerMemberId;
    const espaco = setContainerDefaultViews(estado, dono, "space", ESPACO, { disponiveis: ["lista", "quadro", "tabela"], inicial: "quadro" });
    expect(espaco.ok).toBe(true);
    const pasta = estado.folders.find((f) => f.parentType === "space" && f.parentId === ESPACO);
    if (!pasta) throw new Error("o seed precisa de uma Pasta no Espaço Comercial");

    const { chamadas } = montar({ tipo: "folder", id: pasta.id }, estado);
    expect(caixa("Calendário").checked).toBe(false);
    expect(radio("Quadro").checked).toBe(true);

    await act(async () => {
      fireEvent.click(caixa("Lista"));
    });
    expect(chamadas[0]?.args).toEqual(["folder", pasta.id, { disponiveis: ["quadro", "tabela"], inicial: "quadro" }]);
  });

  it("numa Lista conversacional a linha «Linha do tempo» fica desligada com o motivo", () => {
    montar({ tipo: "list", id: "lst_prospeccao", conversacional: true });

    expect(caixa("Linha do tempo").disabled).toBe(true);
    expect(radio("Linha do tempo").disabled).toBe(true);
    expect(screen.getByText("Não existe em Listas conversacionais.")).toBeTruthy();
    expect(caixa("Quadro").disabled).toBe(false);
  });

  it("numa Lista comum a Linha do tempo é uma linha como as outras", () => {
    montar({ tipo: "list", id: "lst_prospeccao" });
    expect(caixa("Linha do tempo").disabled).toBe(false);
    expect(screen.queryByText("Não existe em Listas conversacionais.")).toBeNull();
  });
});

describe("EditorDeVisualizacoesPadrao — desligado com o motivo", () => {
  it("quem não administra vê tudo desligado e a nota «Somente leitura»", () => {
    const estado = buildSeed();
    const semPermissao = estado.members.find((m) => m.state === "ativo" && containerAdminRefusal(estado, m.id, "space", ESPACO) !== undefined);
    if (!semPermissao) throw new Error("o seed precisa de um Membro sem permissão de administrar o Espaço Comercial");

    montar({ tipo: "space", id: ESPACO }, estado, semPermissao.id);

    for (const tipo of ["Quadro", "Calendário", "Tabela", "Linha do tempo"]) expect(caixa(tipo).disabled).toBe(true);
    expect(radio("Quadro").disabled).toBe(true);
    expect(screen.getByText(/^Somente leitura:/)).toBeTruthy();
  });

  it("`desligadoPor` do chamador desliga tudo e vira a nota", () => {
    montar({ tipo: "space", id: ESPACO, desligadoPor: "Motivo do chamador." });
    expect(caixa("Quadro").disabled).toBe(true);
    expect(screen.getByText("Somente leitura: Motivo do chamador.")).toBeTruthy();
  });

  it("bloqueado por um ancestral: nenhum controle liga e «Voltar a herdar» não existe", () => {
    const estado = buildSeed();
    const dono = estado.workspace.ownerMemberId;
    const pasta = estado.folders.find((f) => f.parentType === "space" && f.parentId === ESPACO);
    if (!pasta) throw new Error("o seed precisa de uma Pasta no Espaço Comercial");
    const bloqueio = setContainerBlock(estado, dono, "space", ESPACO, "defaultViews", true);
    expect(bloqueio.ok).toBe(true);

    montar({ tipo: "folder", id: pasta.id }, estado);

    expect(caixa("Quadro").disabled).toBe(true);
    expect(radio("Quadro").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Voltar a herdar" })).toBeNull();
  });

  it("uma recusa do domínio vai ao `report` com a frase literal (quem hospeda a mostra como erro)", async () => {
    // O contêiner some entre a montagem e o clique: a operação recusa, a tela mostra a frase dela.
    const estado = buildSeed();
    const { chamadas, report } = montar({ tipo: "space", id: ESPACO }, estado);
    const espaco = estado.spaces.find((s) => s.id === ESPACO);
    if (!espaco) throw new Error("sem o Espaço");
    // Arquivar o Espaço por baixo: o domínio recusa editar contêiner inativo.
    (espaco as { lifecycle: string }).lifecycle = "arquivado";

    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });

    expect(chamadas).toHaveLength(0);
    const [resultado] = report.mock.lastCall ?? [];
    expect(resultado?.ok).toBe(false);
    expect(resultado && !resultado.ok ? resultado.error : "").toContain("Um contêiner arquivado ou na lixeira não muda de configuração.");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("EditorDeVisualizacoesPadrao — o aviso das salvas guardadas (D-06)", () => {
  function salvar(estado: DataState, listId: string, name: string, kind: "calendario" | "quadro") {
    const resultado = saveView(estado, estado.workspace.ownerMemberId, { listId, name, kind, filters: {}, shared: true });
    if (!resultado.ok) throw new Error(resultado.error);
  }

  it("desmarcar um tipo com 2 Visualizações salvas abaixo acrescenta a frase de guardadas, no plural", async () => {
    const estado = buildSeed();
    salvar(estado, "lst_prospeccao", "Agenda A", "calendario");
    salvar(estado, "lst_pos_venda", "Agenda B", "calendario");
    // Outro tipo, e outro Espaço: nenhum dos dois conta.
    salvar(estado, "lst_prospeccao", "Quadro A", "quadro");
    const outraLista = estado.lists.find((l) => l.id !== "lst_prospeccao" && l.id !== "lst_pos_venda" && l.id !== "lst_indicadores" && l.parentType === "space" && l.parentId !== ESPACO);
    if (outraLista) salvar(estado, outraLista.id, "Agenda de fora", "calendario");

    const { report } = montar({ tipo: "space", id: ESPACO }, estado);
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });

    expect(ultimoSucesso(report)).toBe(
      "Visualizações padrão alteradas. 2 Visualizações salvas de Calendário ficam guardadas e voltam se o tipo voltar.",
    );
  });

  it("com 1 Visualização salva a frase vai ao singular", async () => {
    const estado = buildSeed();
    salvar(estado, "lst_prospeccao", "Agenda A", "calendario");

    const { report } = montar({ tipo: "space", id: ESPACO }, estado);
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });

    expect(ultimoSucesso(report)).toBe(
      "Visualizações padrão alteradas. 1 Visualização salva de Calendário fica guardada e volta se o tipo voltar.",
    );
  });

  it("sem salvas do tipo, o aviso é só «Visualizações padrão alteradas.»", async () => {
    const { report } = montar({ tipo: "space", id: ESPACO });
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    expect(ultimoSucesso(report)).toBe("Visualizações padrão alteradas.");
  });

  it("uma Lista que define as próprias Visualizações e continua oferecendo o tipo não tem salva escondida", async () => {
    const estado = buildSeed();
    const dono = estado.workspace.ownerMemberId;
    const propria = setContainerDefaultViews(estado, dono, "list", "lst_prospeccao", { disponiveis: [...TODOS], inicial: "lista" });
    expect(propria.ok).toBe(true);
    salvar(estado, "lst_prospeccao", "Agenda A", "calendario");

    const { report } = montar({ tipo: "space", id: ESPACO }, estado);
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });

    expect(ultimoSucesso(report)).toBe("Visualizações padrão alteradas.");
  });
});

describe("EditorDeVisualizacoesPadrao — o valor próprio igual ao herdado (terceira passada · P3-7, U-265)", () => {
  const frase = () => document.querySelector("[data-iguais-as-herdadas]");

  it("desmarcar e remarcar o Calendário numa Lista que herdava deixa «Voltar a herdar» dizendo que é igual ao herdado; com um tipo a menos, não", async () => {
    const estado = buildSeed();
    const lista = estado.lists.find((l) => l.id === "lst_prospeccao")!;
    expect(lista.defaultViews).toBeUndefined();
    montar({ tipo: "list", id: lista.id }, estado);
    expect(frase()).toBeNull();

    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    // Um tipo a menos: o próprio não é igual ao herdado, e a frase não aparece.
    expect(screen.getByRole("button", { name: "Voltar a herdar" })).toBeTruthy();
    expect(frase()).toBeNull();

    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    const linha = frase();
    expect(linha?.textContent).toMatch(/^Iguais às herdadas /);
    expect(linha?.textContent).toContain("voltar a herdar não muda o que esta Lista mostra agora.");
    // A frase descreve o botão, para quem chega a ele pelo teclado.
    const botao = screen.getByRole("button", { name: "Voltar a herdar" });
    expect(botao.getAttribute("aria-describedby")).toContain(linha?.id ?? "?");
  });

  it("herdando de um nível de cima que define, a frase diz quem: «de Espaço …»", async () => {
    const estado = buildSeed();
    const dono = estado.workspace.ownerMemberId;
    expect(setContainerDefaultViews(estado, dono, "space", ESPACO, { disponiveis: ["lista", "quadro", "tabela"], inicial: "quadro" }).ok).toBe(true);
    const pasta = estado.folders.find((f) => f.parentType === "space" && f.parentId === ESPACO)!;
    // O próprio da Pasta igual ao do Espaço, em outra ordem: a ordem não conta.
    expect(setContainerDefaultViews(estado, dono, "folder", pasta.id, { disponiveis: ["tabela", "quadro", "lista"], inicial: "quadro" }).ok).toBe(true);
    montar({ tipo: "folder", id: pasta.id }, estado);
    const espaco = estado.spaces.find((s) => s.id === ESPACO)!;
    expect(frase()?.textContent).toBe(
      `Iguais às herdadas de Espaço ${espaco.name}: voltar a herdar não muda o que as Listas abaixo mostram agora.`,
    );
  });

  it("num Espaço com o próprio igual ao padrão, a frase diz «do padrão da plataforma»; outra inicial, não é igual", async () => {
    const estado = buildSeed();
    const dono = estado.workspace.ownerMemberId;
    expect(setContainerDefaultViews(estado, dono, "space", ESPACO, { disponiveis: [...TODOS], inicial: "lista" }).ok).toBe(true);
    montar({ tipo: "space", id: ESPACO }, estado);
    expect(frase()?.textContent).toBe(
      "Iguais às herdadas do padrão da plataforma: voltar a herdar não muda o que as Listas abaixo mostram agora.",
    );

    await act(async () => {
      fireEvent.click(radio("Quadro"));
    });
    expect(frase()).toBeNull();
    // Nada grava sozinho: o próprio continua, e voltar a herdar é gesto da pessoa.
    expect(screen.getByRole("button", { name: "Voltar a herdar" })).toBeTruthy();
  });
});

describe("EditorDeVisualizacoesPadrao — nas Configurações, o aviso flutua (revisão do P3-7, U-223)", () => {
  /** As Configurações do Espaço na aba Visualizações (o `?aba=` do endereço, dublado no topo do arquivo). */
  function montarNasConfiguracoes(estado: DataState = buildSeed()) {
    render(
      <StoreProvider sessao={{ memberId: estado.workspace.ownerMemberId }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporteQueGuarda([])}>
        <ContainerSettings kind="space" id={ESPACO} />
      </StoreProvider>,
    );
    // O editor: a raiz que tem a tabela (o grupo da Visualização inicial).
    return screen.getByRole("radiogroup", { name: "Visualização inicial" }).parentElement as HTMLElement;
  }
  /** A camada dos avisos é filha direta do corpo da tela (o bloco de contenção do sticky é o pai). */
  const naCamadaDoCorpo = (aviso: Element) => aviso.closest(".avisos-flutuantes")?.parentElement?.classList.contains("corpo-de-tela") === true;

  it("o aviso de alternar um tipo mora em `.avisos-flutuantes`, filho do corpo, e não acima da tabela", async () => {
    const editor = montarNasConfiguracoes();
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    const aviso = screen.getByText("Visualizações padrão alteradas.");
    expect(naCamadaDoCorpo(aviso)).toBe(true);
    // Nada entrou no fluxo do editor, acima da tabela (era o aviso ali que empurrava a lista entre os dois cliques).
    expect(editor.contains(aviso)).toBe(false);
    expect(within(editor).queryByRole("status")).toBeNull();

    // Remarcar (o segundo clique do U-265) também avisa só na camada. O jsdom não mede: a posição da lista é da r3.
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    expect(caixa("Calendário").checked).toBe(true);
    expect(naCamadaDoCorpo(screen.getByText("Visualizações padrão alteradas."))).toBe(true);
    expect(within(editor).queryByRole("status")).toBeNull();
  });

  it("a recusa do domínio também: o erro, que não expira, mora na camada flutuante com a frase literal", async () => {
    const estado = buildSeed();
    const editor = montarNasConfiguracoes(estado);
    // Arquivar o Espaço por baixo, entre a montagem e o clique: o domínio recusa editar contêiner inativo.
    (estado.spaces.find((s) => s.id === ESPACO) as { lifecycle: string }).lifecycle = "arquivado";
    await act(async () => {
      fireEvent.click(caixa("Calendário"));
    });
    const erro = screen.getByText(/Um contêiner arquivado ou na lixeira não muda de configuração\./).closest("[role=alert]") as HTMLElement;
    expect(erro).not.toBeNull();
    expect(naCamadaDoCorpo(erro)).toBe(true);
    expect(editor.contains(erro)).toBe(false);
  });
});
