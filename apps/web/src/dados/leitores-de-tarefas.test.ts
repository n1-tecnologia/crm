/**
 * A guarda dos leitores de Tarefa (Fase 18, 18-20, D-18-01, T-18-59).
 *
 * No store FATIADO o navegador não tem o Espaço inteiro: só a estrutura, as Listas que a pessoa abriu e as Tarefas avulsas que
 * uma tela pediu por id. Uma tela que lê `state.tasks` (ou chama uma leitura do domínio que varre todas as Tarefas) e supõe
 * que ele esteja completo funciona no seed e no modo inteiro e mostra número errado ou lista vazia em produção. Este teste
 * LÊ o código-fonte de `apps/web/src` e falha, com `arquivo:linha`, para todo arquivo que lê Tarefas e não está em
 * `LEITORES_DE_TAREFAS`, cada um com o ESCOPO de dados que ele garante e o motivo.
 *
 * Como registrar um leitor novo: acrescente o arquivo em `LEITORES_DE_TAREFAS` com o escopo que ele de fato garante (a tabela
 * da pesquisa está em `.planning/phases/18-.../18-RESEARCH.md`, "Tabela: arquivo → escopo") e um motivo VERIFICADO no código,
 * não uma intenção. Para o que a tela precisa, use o hook certo (`dados/tarefas/`) em vez de ler `state.tasks`:
 *
 *   lista            → `useEstadoDaLista(listId)`: as Tarefas de UMA Lista (a página dela).
 *   lista-por-prop   → recebe as Tarefas da Lista por prop de quem já as garantiu.
 *   tarefa-por-id    → `useGarantirTarefa(s)` / `useTarefaCompleta` / `garantirTarefa`: a Tarefa pedida e o que a fatia dela traz.
 *   contagem         → `GET /listas/contagens`; busca → `GET /tarefas?q=`; digesto → `GET /tarefas/digesto|minhas|estatisticas`.
 *   sob-demanda      → tela rara que pede ao servidor (`useInativos`, usos, Atividade, sucessão) com esqueleto.
 *   estrutura        → só o que a estrutura já carrega (as Tarefas compartilhadas, D-18-07) ou nada do store.
 *   rotulo           → só DÁ NOME a uma Tarefa que já está no store, ou a LOCALIZA (a Lista dela, para a árvore acender;
 *                      o título da aba, a frase de uma Concessão, o texto de um diálogo); sem ela, cai num texto de reserva
 *                      ou em nada acender. Nunca conta nem lista Tarefa: a falta não vira número errado nem tela vazia.
 *   modo-inteiro     → o próprio store e o transporte do estado: guardam o que o modo deles tem.
 *
 * Para os escopos que dependem de um hook ou de uma rota, o teste confere que o texto do hook ou da rota está no arquivo
 * (`EVIDENCIA_DO_ESCOPO`): um leitor de escopo "tarefa-por-id" sem `useGarantirTarefa` (ou irmãos) não passa. Um leitor que
 * some do código também faz o teste falhar (a lista não guarda entrada morta).
 */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

export type EscopoDoLeitor =
  | "lista"
  | "lista-por-prop"
  | "tarefa-por-id"
  | "contagem"
  | "busca"
  | "digesto"
  | "sob-demanda"
  | "estrutura"
  | "rotulo"
  | "modo-inteiro";

interface Leitor {
  readonly escopo: EscopoDoLeitor;
  readonly motivo: string;
}

/** Todo arquivo de produção de `apps/web/src` que lê `.tasks` ou chama uma leitura do domínio sobre as Tarefas. */
export const LEITORES_DE_TAREFAS: Readonly<Record<string, Leitor>> = {
  // ── a Lista ──
  "app/(shell)/estrutura/listas/[lista]/page.tsx": {
    escopo: "lista",
    motivo: "a página da Lista abre as Tarefas dela por `useEstadoDaLista` e filtra só as da Lista (`listId`); os inativos vêm de `useInativos`",
  },

  // ── tela rara que pede ao servidor ──
  "app/(shell)/configuracoes/lixeira/page.tsx": {
    escopo: "sob-demanda",
    motivo: "pede as inativas por `useInativos(\"tudo\")` e só lê `state.tasks` depois, com `EsqueletoDeTela` enquanto `inativos.carregando`",
  },
  "dados/tarefas/consultas-raras.ts": {
    escopo: "sob-demanda",
    motivo: "usos, Atividade e sucessão vêm de `GET /tarefas/usos|atividade|sucessao` no modo fatiado; o domínio sobre o store é só o ramo do modo inteiro",
  },

  // ── contagem, digesto e busca: o servidor conta, os hooks ficam em `dados/tarefas/` ──
  "features/estrutura/ciclo-de-vida-do-conteiner.tsx": {
    escopo: "contagem",
    motivo: "no estado fatiado, as Tarefas que o arquivar e a lixeira levam vêm de `useContagensDasListas` (`ativas`, `foraDaLixeira`) com a confirmação aberta, e `state.tasks` só conta no modo inteiro",
  },
  "features/estrutura/configuration-editors.tsx": {
    escopo: "modo-inteiro",
    motivo: "`tarefasComTempoQueSomem` conta o tempo lançado só no modo inteiro; no fatiado o aviso de \"Rastrear tempo\" é pedido sem número (nenhuma rota de usos traz o tempo)",
  },
  "dados/tarefas/contagens.ts": {
    escopo: "contagem",
    motivo: "`GET /listas/contagens` no modo fatiado; `contagensPorLista(data)` só no ramo do modo inteiro",
  },
  "dados/tarefas/digesto.ts": {
    escopo: "digesto",
    motivo: "`GET /tarefas/digesto|minhas|estatisticas` no modo fatiado; `digestoDoMembro`/`minhasTarefas` só no ramo do modo inteiro",
  },

  // ── a Tarefa por id (o hook garante a Tarefa e a fatia dela antes de a tela ler) ──
  "dados/tarefas/fatias.ts": {
    escopo: "tarefa-por-id",
    motivo: "é onde `useGarantirTarefa(s)` e `useEstadoDaLista` são definidos: só pergunta ao store se a Tarefa já está lá",
  },
  "dados/crm/tarefas-conversacionais.ts": {
    escopo: "tarefa-por-id",
    motivo: "a ficha da Tarefa conversacional lê a Tarefa depois de `useGarantirTarefa`",
  },
  "app/(shell)/ia/aprovacoes/page.tsx": {
    escopo: "tarefa-por-id",
    motivo: "`useGarantirTarefas(idsDeOrigem)` traz as Tarefas de origem das Aprovações num pedido; o mapa por id é montado sobre o store depois disso",
  },
  "app/(shell)/crm/reunioes/[reuniao]/page.tsx": {
    escopo: "tarefa-por-id",
    motivo: "`useTarefaCompleta(reuniao)` traz a Reunião por id e a mantém completa; as \"próximas\" vêm de `useBuscaDeTarefas`, não de uma varredura",
  },
  "features/ia/ancora-do-chat.tsx": {
    escopo: "tarefa-por-id",
    motivo: "o nome da Âncora escolhida só é lido do store depois de `useGarantirTarefa`; o seletor usa `useBuscaDeTarefas`",
  },
  "features/crm/tarefas-do-contato.tsx": {
    escopo: "tarefa-por-id",
    motivo: "os ids saem dos Vínculos (`state.links`, na estrutura) e `useGarantirTarefas` os traz num pedido antes de `tarefasConversacionaisDoContato`",
  },
  "features/crm/conversation-thread.tsx": {
    escopo: "tarefa-por-id",
    motivo: "`useGarantirTarefas(idsDasTarefasDosNegocios)` traz as Tarefas ligadas aos Negócios do Contato; as Reuniões são procuradas só entre elas",
  },
  "features/estrutura/collaboration-editors.tsx": {
    escopo: "tarefa-por-id",
    motivo: "a árvore (pai e filhas) e as dependências da Tarefa vêm na fatia dela e em `useGarantirTarefas`; as candidatas vêm de `useBuscaDeTarefas`",
  },
  "features/estrutura/move-task-dialog.tsx": {
    escopo: "tarefa-por-id",
    motivo: "a Tarefa e as filhas diretas vêm da fatia que `useGarantirTarefa` traz; as Listas de destino são estrutura",
  },
  "features/estrutura/financeiro/conta-drawer.tsx": {
    escopo: "tarefa-por-id",
    motivo: "a Conta aberta é garantida por `useGarantirTarefa` antes de ser procurada no store",
  },
  "features/estrutura/task-panel.tsx": {
    escopo: "tarefa-por-id",
    motivo: "o popup pede a Tarefa por `useTarefaCompleta` e só diz \"não encontrada\" depois da resposta do servidor; o título e o Tipo saem do store quando ela chega",
  },
  "features/estrutura/tarefa-completa.tsx": {
    escopo: "tarefa-por-id",
    motivo: "`useTarefaCompleta` traz a Tarefa, as filhas, a Atividade completa e as relacionadas; só então a ficha lê o store",
  },

  // ── o que a estrutura já carrega ──
  "features/shell/compartilhadas-comigo.tsx": {
    escopo: "estrutura",
    motivo: "`tarefasCompartilhadasCom` só encontra no store as Tarefas compartilhadas, que `GET /estado/estrutura` já traz (D-18-07)",
  },
  "features/estrutura/tarefa-conversacional-de-teste.ts": {
    escopo: "estrutura",
    motivo: "helper que monta uma Tarefa para os testes da ficha (só testes o importam); não lê o store de uma tela",
  },

  // ── só dá nome (passada de UI do colaborador): o texto de reserva cobre a Tarefa que não está no store ──
  "features/shell/titulo-da-aba.ts": {
    escopo: "rotulo",
    motivo: "o título da aba procura o nome da Tarefa só entre as que já estão no store (a página dela a traz por `useTarefaCompleta`); sem ela, o nome genérico `Tarefa`",
  },
  "features/shell/app-shell.tsx": {
    escopo: "rotulo",
    motivo: "a árvore acende a Lista da Tarefa da página cheia só se a Tarefa já está no store (a página dela a traz por `useTarefaCompleta`); sem ela, nenhuma Lista acende e nada é pedido",
  },
  "features/estrutura/template-dialogs.tsx": {
    escopo: "rotulo",
    motivo: "`SaveTemplateDialog` olha a Lista da Tarefa de origem (a da ficha aberta) para escolher a frase; sem ela, a frase do modelo de Tarefa",
  },
  "features/membros/concessao.ts": {
    escopo: "rotulo",
    motivo: "`recursoDaConcessao` nomeia a Tarefa de uma Concessão só se ela está no store; sem ela, a frase diz `uma Tarefa`, sem nome",
  },

  // ── recebe as Tarefas da Lista de quem já as tirou do estado ──
  "features/estrutura/financeiro/pagina-de-contas.ts": {
    escopo: "lista-por-prop",
    motivo: "`naOrdemDoEstado` confere a ordem das contas que o chamador já tirou do estado (a página da Lista) contra `state.tasks`; não conta nem varre por conta própria",
  },

  // ── o store e o transporte ──
  "dados/store.ts": {
    escopo: "modo-inteiro",
    motivo: "é o dono dos dois modos: mantém `confirmado.tasks` com o que o modo dele tem (estrutura + Listas + avulsas, ou o Espaço todo)",
  },
  "dados/fatias.ts": {
    escopo: "modo-inteiro",
    motivo: "mescla e solta as fatias em `confirmado.tasks` (funções puras do store fatiado); não é tela",
  },
};

/** O texto que prova, no arquivo, o hook ou a rota do escopo. Escopo sem entrada não pede evidência. */
const EVIDENCIA_DO_ESCOPO: Partial<Record<EscopoDoLeitor, RegExp>> = {
  lista: /useEstadoDaLista/,
  "tarefa-por-id": /useGarantirTarefas?|useTarefaCompleta|garantirTarefa/,
  contagem: /\/listas\/contagens|useContagensDasListas|useContagemDaLista/,
  busca: /useBuscaDeTarefas|\/tarefas\?/,
  digesto: /\/tarefas\/digesto/,
  "sob-demanda": /useInativos|\/tarefas\/(usos|atividade|sucessao)/,
};

/** Toda leitura de Tarefa: `.tasks` (menos `...tasks`, um spread) e as leituras do domínio que varrem todas as Tarefas. */
export const PADRAO_DE_LEITURA =
  /(?<!\.)\.tasks\b|\b(?:tarefasAbertasDoMembro|notificacoesDoMembro|recortesDeTarefas|gruposDeTarefas|estatisticasDoMembro|previewSuccession|tarefasConversacionaisDoContato|pendingMentions|digestoDoMembro|minhasTarefas|contagensPorLista|atividadeDeTarefas|tarefasCompartilhadasCom|usosDaConfiguracao)\(/;

const RAIZ = fileURLToPath(new URL("..", import.meta.url));

function arquivosDeProducao(pasta: string): string[] {
  const achados: string[] = [];
  for (const entrada of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = join(pasta, entrada.name);
    if (entrada.isDirectory()) achados.push(...arquivosDeProducao(caminho));
    else if (/\.(ts|tsx)$/.test(entrada.name) && !/\.test\.(ts|tsx)$/.test(entrada.name)) achados.push(caminho);
  }
  return achados;
}

/** O código de um arquivo SEM comentários (`/* … *\/` e `// …`), com as linhas no lugar, para o `arquivo:linha` ser o do editor. */
export function semComentarios(fonte: string): string {
  const tirar = (trecho: string): string => trecho.replace(/[^\n]/g, " ");
  return fonte
    .replace(/\/\*[\s\S]*?\*\//g, tirar)
    .split("\n")
    .map((linha) => {
      // `//` fora de uma string simples: bom o bastante para código do projeto (URLs em strings têm `://`).
      const corte = linha.search(/(?<!:)\/\/(?!\/)/);
      return corte === -1 ? linha : linha.slice(0, corte);
    })
    .join("\n");
}

/** As linhas do código (sem comentário) onde o padrão de leitura de Tarefa aparece. */
export function leiturasDeTarefa(fonte: string): readonly { readonly linha: number; readonly texto: string }[] {
  return semComentarios(fonte)
    .split("\n")
    .map((texto, i) => ({ linha: i + 1, texto }))
    .filter(({ texto }) => PADRAO_DE_LEITURA.test(texto));
}

interface Arquivo {
  readonly arquivo: string;
  readonly fonte: string;
}
const ARQUIVOS: readonly Arquivo[] = arquivosDeProducao(RAIZ).map((caminho) => ({
  arquivo: relative(RAIZ, caminho).split(sep).join("/"),
  fonte: readFileSync(caminho, "utf8"),
}));

describe("quem lê Tarefa no navegador (D-18-01, T-18-59)", () => {
  it("a leitura do código-fonte achou os arquivos (o teste não passa por não ver nada)", () => {
    expect(ARQUIVOS.length).toBeGreaterThan(300);
    expect(ARQUIVOS.map((a) => a.arquivo)).toContain("dados/store.ts");
  });

  it("todo arquivo que lê Tarefa está em LEITORES_DE_TAREFAS, com escopo e motivo", () => {
    const sem = ARQUIVOS.flatMap(({ arquivo, fonte }) => {
      if (LEITORES_DE_TAREFAS[arquivo]) return [];
      const achados = leiturasDeTarefa(fonte);
      return achados.length === 0 ? [] : [`${arquivo}:${achados[0]!.linha} — lê Tarefa (${achados[0]!.texto.trim()}) e não está em LEITORES_DE_TAREFAS`];
    });
    expect(sem, `Registre o leitor com o escopo que ele garante (cabeçalho deste arquivo):\n${sem.join("\n")}`).toEqual([]);
  });

  it("toda entrada de LEITORES_DE_TAREFAS ainda lê Tarefa (nenhuma entrada morta) e tem motivo", () => {
    const porArquivo = new Map(ARQUIVOS.map((a) => [a.arquivo, a.fonte]));
    const problemas: string[] = [];
    for (const [arquivo, leitor] of Object.entries(LEITORES_DE_TAREFAS)) {
      const fonte = porArquivo.get(arquivo);
      if (fonte === undefined) problemas.push(`${arquivo} — não existe mais`);
      else if (leiturasDeTarefa(fonte).length === 0) problemas.push(`${arquivo} — já não lê Tarefa: tire a entrada`);
      if (leitor.motivo.trim().length < 20) problemas.push(`${arquivo} — motivo curto demais para ter sido verificado`);
    }
    expect(problemas).toEqual([]);
  });

  it("o escopo de cada leitor tem o hook ou a rota dele no arquivo (tarefa-por-id sem useGarantirTarefa não passa)", () => {
    const porArquivo = new Map(ARQUIVOS.map((a) => [a.arquivo, a.fonte]));
    const sem: string[] = [];
    for (const [arquivo, { escopo }] of Object.entries(LEITORES_DE_TAREFAS)) {
      const evidencia = EVIDENCIA_DO_ESCOPO[escopo];
      const fonte = porArquivo.get(arquivo);
      if (evidencia && fonte !== undefined && !evidencia.test(semComentarios(fonte))) {
        sem.push(`${arquivo} — escopo "${escopo}" sem ${evidencia} no código`);
      }
    }
    expect(sem).toEqual([]);
  });

  it("um leitor novo sem escopo é acusado: o texto plantado com `state.tasks.filter(` num caminho fictício falha", () => {
    const plantado = ["export function Nova() {", "  const todas = state.tasks.filter((t) => t.listId === x);", "}"].join("\n");
    const caminhoFicticio = "features/nova-tela/lista-de-tudo.tsx";
    expect(LEITORES_DE_TAREFAS[caminhoFicticio]).toBeUndefined();
    const achados = leiturasDeTarefa(plantado);
    expect(achados).toHaveLength(1);
    expect(achados[0]!.linha).toBe(2);
  });

  it("o padrão não confunde comentário, spread nem leitura de outra coisa com leitura de Tarefa", () => {
    expect(leiturasDeTarefa("// state.tasks.filter(x)\n/* data.tasks\n e state.tasks */\nconst a = [...tasks];")).toHaveLength(0);
    expect(leiturasDeTarefa("const a = estado.tasks.length;")).toHaveLength(1);
    expect(leiturasDeTarefa("const b = tarefasConversacionaisDoContato(state, id);")).toHaveLength(1);
    expect(leiturasDeTarefa("const c = fetch('https://x.test/y'); // state.tasks")).toHaveLength(0);
  });

  it("escopo \"tarefa-por-id\" sem a garantia é acusado (a evidência exigida é real)", () => {
    const semGarantia = "const x = useData((d) => d.tasks.find((t) => t.id === id));";
    expect(EVIDENCIA_DO_ESCOPO["tarefa-por-id"]!.test(semGarantia)).toBe(false);
    expect(EVIDENCIA_DO_ESCOPO["tarefa-por-id"]!.test("useGarantirTarefa(id); " + semGarantia)).toBe(true);
  });
});
