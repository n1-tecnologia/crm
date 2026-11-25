// @vitest-environment jsdom
/**
 * Fechamento · Frente D5 (U-064, a varredura final de redação) nas peças da casca:
 *  - os números em pt-BR: a contagem em selo da coluna do quadro (e a do leitor de tela), o "Mostrando N de M" das
 *    listas, o Registro de Atividade recolhido das fichas, o "+ N em Todas que eu vejo" das compartilhadas, os selos
 *    da casca (o sino da barra, o item Notificações do painel e o selo da IA no trilho) e a contagem do balão do robô;
 *  - sem travessão: o lado vazio do Registro diz "vazio" (como o `ActivityTimeline`), também quando o domínio grava o
 *    próprio travessão no lugar do valor (revisão); a dica do vazio das notas e o placeholder do identificador terminam
 *    em frase;
 *  - sem chave crua no antes e depois do Registro (revisão): o ciclo de vida em palavras ("na lixeira") e as chaves da
 *    família pelo rótulo dela ("nunca conferido");
 *  - o `plural` da casca é a contagem da base: só 1 é singular, o zero vai no plural, e o número vai em pt-BR.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { ActivityRecord } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { ActivityTimeline } from "@/design/components";
import { LADO_VAZIO, ladoSemValor, textoDoLado } from "@/design/lado-do-registro";
import { SINCRONIZACAO_DA_COMUNIDADE_LABEL, SINCRONIZACAO_LABEL } from "@/features/ferramentas/rotulos";
import { BalaoDoRobo } from "@/features/inicio/balao-do-robo";
import type { AssistenteDoRobo, RespostaDoRobo } from "@/features/inicio/use-assistente-do-robo";
import { AppShell } from "./app-shell";
import { aprovacoesPendentes, plural } from "./assuntos-do-trilho";
import { MAXIMO_COMPARTILHADAS, TarefasCompartilhadas, tarefasCompartilhadasCom } from "./compartilhadas-comigo";
import { AsideDeAtividade, EditorDeIdentificador, ladoDoRegistro, NotasDoRegistro, RegistroRecolhido, rotuloPeloMapa } from "./ficha";
import { ColunaDeQuadro } from "./quadro";
import { RecordList } from "./record-list";

// O endereço é controlável: as peças de ficha leem um caminho qualquer; a casca inteira abre no Início ("/").
const navegacao = vi.hoisted(() => ({ caminho: "/ferramentas/grupos", busca: new URLSearchParams() }));
vi.mock("next/navigation", () => ({
  usePathname: () => navegacao.caminho,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => navegacao.busca,
}));
// A casca inteira (o caso dos selos) sem o robô nem o Guia do Financeiro, que têm teste próprio (como `casca-wp2.test.tsx`).
vi.mock("@/features/shell/robo-flutuante", () => ({ RoboFlutuante: () => null }));
vi.mock("@/features/financeiro/guia/guia-do-financeiro-dialogo", () => ({
  GuiaDoFinanceiro: () => null,
  abrirGuiaDoFinanceiro: () => undefined,
}));
// O total do sino é o de `useNotificacoesDoMembro` (o store e `GET /conversas`); aqui só importa como ele se escreve.
const avisos = vi.hoisted(() => ({ total: 0 }));
vi.mock("@/features/shell/use-notificacoes", () => ({
  useNotificacoesDoMembro: () => ({
    aprovacoes: [],
    mencoes: [],
    observadas: [],
    conversas: [],
    conversasTotal: 0,
    vencidas: [],
    bloqueadas: [],
    execucoesFalhas: [],
    total: avisos.total,
    carregando: false,
  }),
}));

const transporte: Transporte = {
  gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
  hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não usado neste teste." })),
};

let state: DataState;

beforeEach(() => {
  state = buildSeed();
  navegacao.caminho = "/ferramentas/grupos";
  avisos.total = 0;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function comStore(no: React.ReactNode, memberId: string = state.workspace.ownerMemberId) {
  return render(
    <StoreProvider sessao={{ memberId }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
      {no}
    </StoreProvider>,
  );
}

/** Um Registro de Atividade de Grupo; `before` e `after` só entram quando vêm (como o domínio grava). */
function registro(id: string, action: string, before?: string, after?: string): ActivityRecord {
  return {
    id,
    at: "2026-11-01T10:00:00.000Z",
    actor: { kind: "member", id: state.workspace.ownerMemberId },
    objectType: "group",
    objectId: "grp_x",
    action,
    result: "success",
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
  } as unknown as ActivityRecord;
}

describe("plural da casca = a contagem da base", () => {
  it("só 1 é singular; o zero vai no plural; o número vai em pt-BR", () => {
    expect(plural(1, "aviso", "avisos")).toBe("1 aviso");
    expect(plural(0, "aviso", "avisos")).toBe("0 avisos");
    expect(plural(33835, "registro", "registros")).toBe("33.835 registros");
  });
});

describe("ColunaDeQuadro: a contagem em pt-BR", () => {
  it("o selo e o leitor de tela dizem 2.902, nunca 2902", () => {
    render(
      <ColunaDeQuadro contagem={2902} nome="Pagas" subtitulo="concluído" onDrop={() => undefined}>
        <p>cartões</p>
      </ColunaDeQuadro>,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Pagas, 2.902");
    const selo = document.querySelector('span[aria-hidden="true"].app-numero') as HTMLElement;
    expect(selo.textContent).toBe("2.902");
    // O selo cresce com os milhares (o número não vaza do fundo): largura mínima, não fixa.
    expect(selo.style.minWidth).toBe("var(--controle-h-sm)");
    expect(selo.style.width).toBe("");
    expect(document.body.textContent).not.toContain("2902");
  });
});

describe("RecordList: o corte em pt-BR", () => {
  it("«Mostrando 25 de 1.234»", () => {
    const itens = Array.from({ length: 1234 }, (_, i) => ({ id: `r${i}`, nome: `Registro ${i}` }));
    comStore(<RecordList items={itens} columns={[{ key: "nome", label: "Nome", render: (item) => item.nome }]} emptyTitle="Nada." />);
    expect(screen.getByText("Mostrando 25 de 1.234")).toBeTruthy();
  });
});

describe("as peças de ficha (ficha.tsx)", () => {
  it("o Registro recolhido conta em pt-BR e o lado vazio diz «vazio», sem travessão", () => {
    const atividade: ActivityRecord[] = [
      registro("act_0", "Nome alterado", undefined, "Grupo novo"),
      ...Array.from({ length: 1233 }, (_, i) => registro(`act_${i + 1}`, "Nome alterado")),
    ];
    comStore(<RegistroRecolhido activity={atividade} authorLabel={() => "Thiago"} vazio="Nenhum registro ainda." />);
    expect(screen.getByText("1.234")).toBeTruthy();
    expect(screen.getByText("· vazio → Grupo novo", { exact: false })).toBeTruthy();
    expect(document.body.textContent).not.toContain("—");
  });

  it("o vazio das notas e o placeholder do identificador terminam em frase, sem travessão", () => {
    comStore(
      <>
        <NotasDoRegistro comments={[]} onAdd={() => ({ ok: true, value: undefined })} editavel authorLabel={() => "Thiago"} report={() => undefined} />
        <EditorDeIdentificador placeholder="Telefone ou e-mail" onAdd={() => undefined} />
      </>,
    );
    expect(screen.getByText("O que você escrever aqui fica no registro, com autor e hora, e não sai da plataforma.")).toBeTruthy();
    expect(screen.getByPlaceholderText("Telefone ou e-mail. Enter acrescenta.")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("—");
  });
});

/*
  Revisão da D5: o domínio grava o lado que falta como o próprio travessão ("Canal publicador alterado",
  "Canal administrador alterado": `?? "—"`) e grava chaves internas no antes e depois ("naLixeira",
  "nuncaConferido"). A linha do Registro mostrava os dois como vieram.
*/
describe("o antes e depois do Registro: sem travessão e sem chave crua (revisão da D5)", () => {
  it("sem valor é «vazio»: ausente, vazio, só espaços ou o travessão que o domínio grava", () => {
    for (const semValor of [undefined, "", "  ", "—", " — "]) {
      expect(ladoSemValor(semValor)).toBe(true);
      expect(textoDoLado(semValor)).toBe(LADO_VAZIO);
      expect(ladoDoRegistro(semValor, rotuloPeloMapa(SINCRONIZACAO_LABEL))).toBe("vazio");
    }
    expect(LADO_VAZIO).toBe("vazio");
    expect(ladoSemValor("WhatsApp Vendas")).toBe(false);
    expect(textoDoLado("WhatsApp Vendas")).toBe("WhatsApp Vendas");
  });

  it("o ciclo de vida vai em palavras; a chave da família, pelo rótulo dela; o resto passa como veio", () => {
    expect(ladoDoRegistro("naLixeira")).toBe("na lixeira");
    expect(ladoDoRegistro("ativo")).toBe("ativo");
    expect(ladoDoRegistro("nuncaConferido", rotuloPeloMapa(SINCRONIZACAO_LABEL))).toBe("nunca conferido");
    expect(ladoDoRegistro("semPrivilegio", rotuloPeloMapa(SINCRONIZACAO_LABEL))).toBe("sem privilégio");
    expect(ladoDoRegistro("nuncaConferido", rotuloPeloMapa(SINCRONIZACAO_DA_COMUNIDADE_LABEL))).toBe("nunca conferida");
    expect(ladoDoRegistro("orfao", rotuloPeloMapa(SINCRONIZACAO_DA_COMUNIDADE_LABEL))).toBe("órfã");
    // A família não conhece o ciclo de vida: ele continua em palavras.
    expect(ladoDoRegistro("naLixeira", rotuloPeloMapa(SINCRONIZACAO_LABEL))).toBe("na lixeira");
    // Um nome que coincide com uma chave do protótipo passa como veio (nem o mapa nem uma função crua o trocam).
    expect(ladoDoRegistro("constructor", rotuloPeloMapa(SINCRONIZACAO_LABEL))).toBe("constructor");
    expect(ladoDoRegistro("constructor", (valor) => (SINCRONIZACAO_LABEL as Readonly<Record<string, string>>)[valor] ?? valor)).toBe("constructor");
    expect(ladoDoRegistro("toString")).toBe("toString");
    expect(ladoDoRegistro("v3 publicada")).toBe("v3 publicada");
  });

  it("no Registro recolhido, o Canal que falta é «vazio» (nunca «—») e o Documento diz «na lixeira» (nunca «naLixeira»)", () => {
    comStore(
      <RegistroRecolhido
        activity={[
          registro("a1", "Canal publicador alterado", "—", "WhatsApp Vendas"),
          registro("a2", "Canal administrador alterado", "WhatsApp Vendas", "—"),
          registro("a3", "Documento enviado à lixeira", "ativo", "naLixeira"),
          registro("a4", "Documento restaurado", "naLixeira", "ativo"),
          registro("a5", "Link de convite regenerado", "", "—"),
        ]}
        authorLabel={() => "Thiago"}
        vazio="Nenhum registro ainda."
      />,
    );
    const linha = (acao: string) => screen.getByText(acao).closest("li")?.textContent ?? "";
    expect(linha("Canal publicador alterado")).toContain("Canal publicador alterado · vazio → WhatsApp Vendas");
    expect(linha("Canal administrador alterado")).toContain("Canal administrador alterado · WhatsApp Vendas → vazio");
    expect(linha("Documento enviado à lixeira")).toContain("Documento enviado à lixeira · ativo → na lixeira");
    expect(linha("Documento restaurado")).toContain("Documento restaurado · na lixeira → ativo");
    // Sem valor dos dois lados, a seta não diz nada e não aparece.
    expect(linha("Link de convite regenerado")).not.toContain("→");
    expect(document.body.textContent).not.toContain("—");
    expect(document.body.textContent).not.toContain("naLixeira");
  });

  it("o AsideDeAtividade repassa o rótulo da família: a Sincronização do Grupo sai em palavras", () => {
    comStore(
      <AsideDeAtividade
        comments={[]}
        activity={[registro("s1", "Grupo sincronizado", "nuncaConferido", "sincronizado")]}
        onAddNote={() => ({ ok: true, value: undefined })}
        editavel
        authorLabel={() => "Thiago"}
        report={() => undefined}
        vazioDoRegistro="Nenhum Registro de Atividade neste Grupo."
        rotuloDoValor={rotuloPeloMapa(SINCRONIZACAO_LABEL)}
      />,
    );
    expect(screen.getByText("Grupo sincronizado").closest("li")?.textContent).toContain("Grupo sincronizado · nunca conferido → sincronizado");
    expect(document.body.textContent).not.toContain("nuncaConferido");
  });

  it("a Comunidade diz a Sincronização no feminino, pelo rótulo dela", () => {
    comStore(
      <RegistroRecolhido
        activity={[registro("c1", "Comunidade sincronizada", "orfao", "semPrivilegio")]}
        authorLabel={() => "Thiago"}
        vazio="Nenhum registro ainda."
        rotuloDoValor={rotuloPeloMapa(SINCRONIZACAO_DA_COMUNIDADE_LABEL)}
      />,
    );
    expect(screen.getByText("Comunidade sincronizada").closest("li")?.textContent).toContain("Comunidade sincronizada · órfã → sem privilégio");
    expect(document.body.textContent).not.toMatch(/orfao|semPrivilegio/);
  });

  it("o ActivityTimeline também diz «vazio» no lugar do travessão do domínio (as «Tags alteradas» de uma Reunião)", () => {
    render(
      <ActivityTimeline
        entries={[
          { id: "t1", at: "1 de nov.", actorName: "Thiago", actorKind: "member", action: "Tags alteradas", before: "—", after: "Cliente" },
          { id: "t2", at: "2 de nov.", actorName: "Thiago", actorKind: "member", action: "Tags retiradas", before: "Cliente", after: "—" },
          { id: "t3", at: "3 de nov.", actorName: "Thiago", actorKind: "member", action: "Nada mudou", before: "—", after: "" },
        ]}
      />,
    );
    const linha = (acao: string) => [...document.querySelectorAll("li")].find((li) => li.textContent?.includes(acao))?.textContent ?? "";
    expect(linha("Tags alteradas")).toContain("Tags alteradas (vazio → Cliente)");
    expect(linha("Tags retiradas")).toContain("Tags retiradas (Cliente → vazio)");
    expect(linha("Nada mudou")).not.toContain("→");
    expect(document.body.textContent).not.toContain("—");
  });
});

/*
  Revisão da D5: o número de cada selo passou a sair em pt-BR, mas as suítes da casca usam contagens pequenas. Aqui,
  1.234 em cada um: voltar qualquer um a número cru ("1234") derruba o caso dele.
*/
describe("os números da casca em pt-BR, com milhar (revisão da D5)", () => {
  it("Compartilhadas comigo: com 1.234 Tarefas além das visíveis, o link diz «+ 1.234 em Todas que eu vejo»", () => {
    const pessoa = "mem_thiago_pereira";
    const modelo = state.tasks.find((t) => t.id === "tsk_cp_thiago_out");
    if (!modelo) throw new Error("fixture: a conta do Pedro sumiu do seed");
    const alvo = MAXIMO_COMPARTILHADAS + 1234;
    const faltam = alvo - tarefasCompartilhadasCom(state, pessoa).length;
    state.tasks.push(...Array.from({ length: faltam }, (_, i) => ({ ...modelo, id: `tsk_cp_copia_${i}` })));
    expect(tarefasCompartilhadasCom(state, pessoa)).toHaveLength(alvo);

    comStore(<TarefasCompartilhadas />, pessoa);
    const resto = screen.getByRole("link", { name: "+ 1.234 em Todas que eu vejo" });
    expect(resto.getAttribute("href")).toBe("/estrutura/tarefas?recorte=todas");
    expect(document.body.textContent).not.toContain("1234");
  });

  it("a casca com 1.234 avisos e 1.234 Aprovações: o sino, o item Notificações do painel e o selo da IA dizem 1.234", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    navegacao.caminho = "/";
    avisos.total = 1234;
    const dono = state.workspace.ownerMemberId;
    const pendentes = aprovacoesPendentes(state, dono);
    const modelo = pendentes[0];
    if (!modelo) throw new Error("fixture: o seed não tem Aprovação pendente para o dono");
    state.approvals.push(...Array.from({ length: 1234 - pendentes.length }, (_, i) => ({ ...modelo, id: `apr_copia_${i}` })));
    expect(aprovacoesPendentes(state, dono)).toHaveLength(1234);

    comStore(<AppShell>{null}</AppShell>, dono);
    const barra = within(await screen.findByRole("navigation", { name: "Minhas pendências" }));
    const sino = barra.getByRole("link", { name: "Notificações, 1.234 avisos" });
    expect(sino.querySelector(".barra-global-contagem")?.textContent).toBe("1.234");

    const painel = within(screen.getByRole("complementary", { name: "Navegação" }));
    const notificacoes = painel.getByRole("link", { name: "Notificações, 1.234 avisos" });
    expect(notificacoes.querySelector('span[aria-hidden="true"].app-numero')?.textContent).toBe("1.234");

    const ia = within(screen.getByRole("navigation", { name: "Assuntos" })).getByRole("button", { name: "IA" });
    expect(ia.querySelector('span[aria-hidden="true"].app-numero')?.textContent).toBe("1.234");

    expect(document.body.textContent).not.toContain("1234");
  });

  it("o balão do robô recolhido com 1.234 respostas: o ícone, o nome e a dica do botão dizem 1.234", () => {
    const respostas: RespostaDoRobo[] = Array.from({ length: 1234 }, (_, i) => ({ id: i + 1, pergunta: "Oi?", texto: "Olá." }));
    const assistente = {
      microfone: "desligado",
      microfoneLigado: false,
      simulacao: null,
      conversando: false,
      alternarMicrofone: vi.fn(),
      desligarMicrofone: vi.fn(),
      respondendo: false,
      perguntar: vi.fn(() => true),
      modo: { silenciado: true, legenda: false },
      mostrarTexto: true,
      alternarSilencio: vi.fn(),
      alternarLegenda: vi.fn(),
      respostas,
      lerEntrada: () => 0,
      lerBoca: () => 0,
      lerFala: () => null,
    } as unknown as AssistenteDoRobo;
    render(<BalaoDoRobo assistente={assistente} />);
    const botao = screen.getByRole("button", { name: "Mostrar as respostas do robô (1.234)" });
    expect(botao.querySelector(".balao-do-robo-contagem")?.textContent).toBe("1.234");
    expect(botao.getAttribute("title")).toBe("Respostas do robô (1.234)");
  });
});
