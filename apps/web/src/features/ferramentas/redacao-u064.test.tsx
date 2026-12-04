// @vitest-environment jsdom
/**
 * Fechamento · Frente D3 (U-064, a varredura final de redação) nas Ferramentas: a prévia do Flow diz o operador e a
 * Ação por extenso (a tela mostrava o código, "naoContem", "trocaDeDados"), e a Comunidade concorda no feminino
 * ("sincronizada", "órfã", "importada"), com os mesmos tons do Grupo. Na revisão: o detalhe da Sincronização, que o
 * domínio grava com o código da regra, sai limpo nas três fichas, e o contador do Componente do Flow tem o milhar.
 */

import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { enviarComunidadeALixeira, enviarGrupoALixeira, restaurarComunidadeDaLixeira, restaurarGrupoDaLixeira, sincronizarFlow, sincronizarGrupo } from "@n1/dominio/operations";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import type { ComponenteDeFlow, TelaDeFlow, VersaoDeFlow } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { ComunidadePopup } from "./comunidade-popup";
import { FormularioDeComponente } from "./flow-componente-form";
import { FlowPopup } from "./flow-popup";
import { PreviaDoFlow } from "./flow-previa";
import { GrupoPopup } from "./grupo-popup";
import { TelaDeFerramentas } from "./tela-de-ferramentas";
import {
  OPERADOR_DE_CONDICAO_LABEL,
  ORIGEM_DE_CRIACAO_DA_COMUNIDADE_LABEL,
  ORIGEM_DE_CRIACAO_LABEL,
  SINCRONIZACAO_DA_COMUNIDADE_LABEL,
  SINCRONIZACAO_LABEL,
  TIPO_DE_ACAO_LABEL,
} from "./rotulos";

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));
vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => "/ferramentas/flows",
  useSearchParams: () => new URLSearchParams(""),
}));

let state: DataState;

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  // A api falsa responde vazio: o cabeçalho conta o que está no estado.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, itens: [], total: 0, nomes: {} }) }) as Response),
  );
  state = buildSeed();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** O Proprietário do Espaço no seed, Membro ativo: o domínio aceita os gestos dele. */
const THIAGO = "mem_thiago";

async function montar(filho: ReactNode) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  await act(async () => {
    render(
      <SWRConfig value={{ provider: () => new Map() }}>
        <StoreProvider sessao={{ memberId: THIAGO }} estadoInicial={{ data: state, revisao: 1, ordens: {} }} transporte={transporte}>
          <Suspense fallback="carregando">{filho}</Suspense>
        </StoreProvider>
      </SWRConfig>,
    );
  });
}

const montarFerramentas = (aba: "grupos" | "comunidades" | "flows") => montar(<TelaDeFerramentas aba={aba} />);

/** Um código de regra em qualquer texto ou `title` da tela: o forte e a seção da especificação ("(20.3)"). */
const CODIGO_NA_TELA = /\((?:RN|INV|DO)-[A-Z]+-\d+|\(\d{1,2}\.\d{1,2}\)/;

function semCodigoNaTela(): void {
  expect(document.body.textContent ?? "").not.toMatch(CODIGO_NA_TELA);
  for (const el of Array.from(document.querySelectorAll("[title]"))) expect(el.getAttribute("title") ?? "").not.toMatch(CODIGO_NA_TELA);
}

describe("o cabeçalho das Ferramentas conta pela Base", () => {
  it("um Flow é \"1 Flow\"; dois, \"2 Flows\"; nenhum, \"0 Flows\"", async () => {
    const [flow] = state.flows;
    if (!flow) throw new Error("o seed mudou: nenhum Flow");
    state.flows = [flow];
    await montarFerramentas("flows");
    expect(screen.getByText("1 Flow")).toBeTruthy();
    cleanup();
    state.flows = [flow, { ...flow, id: "flw_u064" }];
    await montarFerramentas("flows");
    expect(screen.getByText("2 Flows")).toBeTruthy();
    cleanup();
    state.flows = [];
    await montarFerramentas("flows");
    expect(screen.getByText("0 Flows")).toBeTruthy();
  });

  it("as Comunidades concordam com o número no cabeçalho", async () => {
    const [comunidade] = state.comunidades;
    if (!comunidade) throw new Error("o seed mudou: nenhuma Comunidade");
    state.comunidades = [comunidade];
    await montarFerramentas("comunidades");
    expect(screen.getByText("1 Comunidade")).toBeTruthy();
  });
});

function versaoCom(componentes: ComponenteDeFlow[]): VersaoDeFlow {
  return {
    id: "vf_u064",
    flowId: "flw_u064",
    numero: 1,
    estado: "rascunho",
    versaoDeEsquema: "7.0",
    telas: [{ id: "tela_1", identificador: "inicio", titulo: "Início", ordem: 0, terminal: false, dados: [], componentes }],
  } as unknown as VersaoDeFlow;
}

describe("a prévia do Flow diz o código do domínio por extenso", () => {
  it("a Condição mostra o operador em palavras, e o Rodapé, a Ação", () => {
    const condicional: ComponenteDeFlow = {
      id: "c1",
      tipo: "condicional",
      propriedades: {},
      condicao: { variavel: "formacao", operador: "naoContem", valor: "dentista" },
      filhos: [],
    };
    const rodape: ComponenteDeFlow = { id: "c2", tipo: "rodape", propriedades: { rotulo: "Seguir" }, acao: { tipo: "trocaDeDados", telaDeDestino: "fim" } };
    render(<PreviaDoFlow versao={versaoCom([condicional, rodape])} telaId="tela_1" problemas={[]} onNavegar={vi.fn()} />);
    expect(screen.getByText("se formacao não contém dentista")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Seguir" }).getAttribute("title")).toBe("Ação: troca de dados → fim");
    expect(document.body.textContent ?? "").not.toMatch(/naoContem|trocaDeDados/);
  });

  it("todo operador e todo tipo de Ação têm rótulo com acento onde há", () => {
    expect(OPERADOR_DE_CONDICAO_LABEL.contem).toBe("contém");
    expect(OPERADOR_DE_CONDICAO_LABEL.naoContem).toBe("não contém");
    expect(TIPO_DE_ACAO_LABEL.abrirEndereco).toBe("abrir endereço");
  });
});

describe("a Comunidade concorda no feminino", () => {
  it("os estados da Sincronização e a origem têm a forma da Comunidade ao lado da do Grupo", () => {
    expect(SINCRONIZACAO_DA_COMUNIDADE_LABEL.sincronizado).toBe("sincronizada");
    expect(SINCRONIZACAO_DA_COMUNIDADE_LABEL.orfao).toBe("órfã");
    expect(SINCRONIZACAO_DA_COMUNIDADE_LABEL.nuncaConferido).toBe("nunca conferida");
    expect(SINCRONIZACAO_LABEL.sincronizado).toBe("sincronizado");
    expect(ORIGEM_DE_CRIACAO_DA_COMUNIDADE_LABEL.importado).toBe("importada");
    expect(ORIGEM_DE_CRIACAO_DA_COMUNIDADE_LABEL.criadoPelaPlataforma).toBe("criada pela plataforma");
    expect(ORIGEM_DE_CRIACAO_LABEL.importado).toBe("importado");
  });
});

// ── Revisão: o texto que o domínio GRAVA no estado e a ficha lê direto ────────────────────────────

// Desde a Sessão 6 (6.7.2) o domínio grava a frase já sem o código; a ficha continua limpando o que já estava gravado
// antes (o último caso injeta uma frase antiga, como as que seguem em `plataforma.registros`).
describe("o detalhe da Sincronização chega à ficha sem o código da regra", () => {
  const GRUPO = "grp_turma_01";
  const FLOW = "flw_triagem";

  it("o Grupo restaurado da lixeira diz para sincronizar, sem o \"(RN-ATV-08)\"", async () => {
    expect(enviarGrupoALixeira(state, THIAGO, GRUPO).ok).toBe(true);
    expect(restaurarGrupoDaLixeira(state, THIAGO, GRUPO).ok).toBe(true);
    // É a frase de `operations/ferramentas/grupos.ts` que a ficha recebe, já sem o código.
    expect(state.grupos.find((g) => g.id === GRUPO)?.sincronizacao.detalhe).toBe("Restaurado da lixeira: sincronize antes de qualquer Ferramenta externa.");
    await montar(<GrupoPopup grupoId={GRUPO} onClose={() => undefined} />);
    expect(screen.getByText("· Restaurado da lixeira: sincronize antes de qualquer Ferramenta externa.")).toBeTruthy();
    semCodigoNaTela();
  });

  it("a Comunidade restaurada da lixeira diz o mesmo, no feminino e sem o código", async () => {
    const [comunidade] = state.comunidades;
    if (!comunidade) throw new Error("o seed mudou: nenhuma Comunidade");
    expect(enviarComunidadeALixeira(state, THIAGO, comunidade.id).ok).toBe(true);
    expect(restaurarComunidadeDaLixeira(state, THIAGO, comunidade.id).ok).toBe(true);
    expect(comunidade.sincronizacao.detalhe).toBe("Restaurada da lixeira: sincronize antes de qualquer Ferramenta externa.");
    await montar(<ComunidadePopup comunidadeId={comunidade.id} onClose={() => undefined} />);
    expect(screen.getByText("· Restaurada da lixeira: sincronize antes de qualquer Ferramenta externa.")).toBeTruthy();
    semCodigoNaTela();
  });

  it("o Flow sem o Canal publicador diz que ele foi arquivado, sem a seção \"(20.3)\"", async () => {
    // Publicado e sem o Canal no CRM: a Sincronização grava o Flow como órfão, com a frase de `flows.ts`.
    expect(sincronizarFlow(state, THIAGO, FLOW).ok).toBe(true);
    expect(state.flows.find((f) => f.id === FLOW)?.sincronizacao.detalhe).toBe("O Canal publicador foi arquivado.");
    await montar(<FlowPopup flowId={FLOW} onClose={() => undefined} onAbrirConstrutor={() => undefined} />);
    expect(screen.getByText("· O Canal publicador foi arquivado.")).toBeTruthy();
    semCodigoNaTela();
  });

  it("o Flow com o Canal publicador trocado diz para republicar, sem o \"(RN-FLW-09)\"", async () => {
    const flow = state.flows.find((f) => f.id === FLOW);
    if (!flow) throw new Error("o seed mudou: falta o Flow");
    // A frase que `editarFlow` grava ao trocar o Canal de um Flow publicado (o gesto pede o CRM novo com dois Canais).
    flow.sincronizacao = { estado: "nuncaConferido", papelDoCanal: "administrador", detalhe: "Canal publicador trocado: republique pelo novo Canal (RN-FLW-09)." };
    await montar(<FlowPopup flowId={FLOW} onClose={() => undefined} onAbrirConstrutor={() => undefined} />);
    expect(screen.getByText("· Canal publicador trocado: republique pelo novo Canal.")).toBeTruthy();
    semCodigoNaTela();
  });
});

/*
 * Fechamento · Frente D (portão, U-064): o Registro recolhido das fichas mostra o antes e o depois em palavras. O domínio
 * grava a chave da Sincronização ("nuncaConferido", "orfao") e o ciclo de vida cru ("ativo"); cada popup passa o mapa
 * da família (`rotuloPeloMapa`), e a Comunidade fala no feminino.
 */
describe("o Registro de Atividade das fichas diz a Sincronização em palavras", () => {
  const CHAVES = /nuncaConferido|semPrivilegio|\borfao\b|naLixeira/;

  it("o Flow sincronizado: «nunca conferido → órfão», nunca a chave", async () => {
    const FLOW = "flw_triagem";
    expect(sincronizarFlow(state, THIAGO, FLOW).ok).toBe(true);
    const registro = state.activity.find((r) => r.objectId === FLOW && r.action === "Flow sincronizado");
    expect(registro?.after).toBe("orfao");
    await montar(<FlowPopup flowId={FLOW} onClose={() => undefined} onAbrirConstrutor={() => undefined} />);
    expect(document.body.textContent ?? "").toContain(`→ ${SINCRONIZACAO_LABEL.orfao}`);
    expect(document.body.textContent ?? "").not.toMatch(CHAVES);
  });

  it("o Grupo sincronizado: o estado em palavras, como a pílula da ficha", async () => {
    const GRUPO = "grp_turma_01";
    expect(sincronizarGrupo(state, THIAGO, GRUPO, { doProvedor: null }).ok).toBe(true);
    const registro = state.activity.find((r) => r.objectId === GRUPO && r.action === "Grupo sincronizado");
    if (!registro?.after) throw new Error("o domínio mudou: o Grupo sincronizado sem o estado depois");
    const depois = SINCRONIZACAO_LABEL[registro.after as keyof typeof SINCRONIZACAO_LABEL];
    await montar(<GrupoPopup grupoId={GRUPO} onClose={() => undefined} />);
    expect(document.body.textContent ?? "").toContain(`Grupo sincronizado · ${registro.before ? SINCRONIZACAO_LABEL[registro.before as keyof typeof SINCRONIZACAO_LABEL] : "vazio"} → ${depois}`);
    expect(document.body.textContent ?? "").not.toMatch(CHAVES);
  });

  it("a Comunidade restaurada da lixeira: «na lixeira» e «ativa», no feminino", async () => {
    const [comunidade] = state.comunidades;
    if (!comunidade) throw new Error("o seed mudou: nenhuma Comunidade");
    expect(enviarComunidadeALixeira(state, THIAGO, comunidade.id).ok).toBe(true);
    expect(restaurarComunidadeDaLixeira(state, THIAGO, comunidade.id).ok).toBe(true);
    await montar(<ComunidadePopup comunidadeId={comunidade.id} onClose={() => undefined} />);
    const texto = document.body.textContent ?? "";
    expect(texto).toContain("Comunidade restaurada da lixeira · vazio → ativa");
    expect(texto).not.toMatch(CHAVES);
  });
});

describe("o contador do Componente do Flow tem o número em pt-BR", () => {
  it("o Parágrafo, de até 4.096 caracteres, conta \"1.234 / 4.096\" (era \"1234 / 4096\")", async () => {
    const paragrafo: ComponenteDeFlow = { id: "c_par", tipo: "paragrafo", propriedades: { texto: "a".repeat(1234) } };
    const versao = versaoCom([paragrafo]);
    const tela = versao.telas[0] as TelaDeFlow;
    await montar(<FormularioDeComponente flowId="flw_u064" tela={tela} versao={versao} componente={paragrafo} problemas={[]} onClose={vi.fn()} report={vi.fn()} />);
    expect(screen.getByText("1.234 / 4.096")).toBeTruthy();
    expect(screen.queryByText("1234 / 4096")).toBeNull();
  });
});
