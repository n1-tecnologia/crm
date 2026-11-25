/**
 * WP2 — as contas puras da casca: o título da aba, o selo das Aprovações no
 * trilho, o que o número de Minhas Tarefas conta e a ordem da busca global.
 * Sobre o `buildSeed()`, sem DOM.
 */

import { describe, expect, it, vi } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { memberSeesTask } from "@n1/dominio/derive";
import type { ApprovalRequest } from "@n1/dominio/types";
import { alcancaAAprovacao, aprovacoesPendentes, detalheDeMinhasTarefas, plural } from "./assuntos-do-trilho";
import { NOTA_SO_CONTEUDO, codigoDoTermo, notaDoCasamento, ocorrencias, ordenarEmLotes, ordenarPorCasamento, resumoDaBusca } from "./busca-global";
import { MARCA, nomeDaRota, tituloDaRota } from "./titulo-da-aba";
import { ESPERA_MAXIMA_DA_REVISAO_MS, INTERVALO_DA_REVISAO_MS, LIMIAR_SEM_SINCRONIA, criarStore, intervaloDaRevisao } from "@/dados/store";
import { transporteHttp, type LeituraDaRevisao, type Transporte } from "@/dados/transporte";

const TELAS = [
  { href: "/", rotulo: "Início" },
  { href: "/notificacoes", rotulo: "Notificações" },
  { href: "/estrutura", rotulo: "Visão geral" },
  { href: "/estrutura/tarefas?recorte=abertas", rotulo: "Minhas Tarefas" },
  { href: "/crm/contatos", rotulo: "Contatos" },
  { href: "/crm/negocios", rotulo: "Negócios" },
  { href: "/crm/negocios?meus=1", rotulo: "Meus negócios" },
  { href: "/configuracoes", rotulo: "Espaço de Trabalho" },
  { href: "/configuracoes/papeis", rotulo: "Papéis" },
];

describe("titulo-da-aba — a aba diz a tela", () => {
  const estado = buildSeed();
  const espaco = estado.spaces[0]!;
  const lista = estado.lists[0]!;
  const tarefa = estado.tasks[0]!;

  it("as telas do painel pelo rótulo, e a marca no fim", () => {
    expect(tituloDaRota("/", estado, TELAS)).toBe(`Início · ${MARCA}`);
    expect(tituloDaRota("/notificacoes", estado, TELAS)).toBe(`Notificações · ${MARCA}`);
    expect(tituloDaRota("/estrutura/tarefas", estado, TELAS)).toBe(`Minhas Tarefas · ${MARCA}`);
    expect(tituloDaRota("/configuracoes/papeis", estado, TELAS)).toBe(`Papéis · ${MARCA}`);
    expect(tituloDaRota("/configuracoes", estado, TELAS)).toBe(`Espaço de Trabalho · ${MARCA}`);
  });

  it("a ficha cai no nome da lista dela (o caminho mais longo que casa); dois rótulos no mesmo caminho, o primeiro", () => {
    expect(nomeDaRota("/crm/contatos/ctt_1", estado, TELAS)).toBe("Contatos");
    expect(nomeDaRota("/crm/negocios", estado, TELAS)).toBe("Negócios");
  });

  it("os registros da Estrutura pelo nome, e as configurações deles", () => {
    expect(nomeDaRota(`/estrutura/espacos/${espaco.id}`, estado, TELAS)).toBe(espaco.name);
    expect(nomeDaRota(`/estrutura/listas/${lista.id}/configuracoes`, estado, TELAS)).toBe(`Configurações de ${lista.name}`);
    expect(nomeDaRota(`/estrutura/tarefas/${tarefa.id}`, estado, TELAS)).toBe(tarefa.title);
  });

  it("um registro que não está no estado vira o nome do tipo; um % solto no endereço não quebra", () => {
    expect(nomeDaRota("/estrutura/listas/lst_nao_existe", estado, TELAS)).toBe("Lista");
    expect(nomeDaRota("/estrutura/tarefas/%E0%A4%A", estado, TELAS)).toBe("Tarefa");
  });

  it("nada casa: o assunto, ou só a marca", () => {
    expect(nomeDaRota("/ia/rota-nova", estado, TELAS, "IA")).toBe("IA");
    expect(tituloDaRota("/rota-desconhecida", estado, TELAS)).toBe(MARCA);
  });

  it("o título nunca tem travessão", () => {
    for (const caminho of ["/", `/estrutura/espacos/${espaco.id}`, "/crm/contatos/x"]) {
      expect(tituloDaRota(caminho, estado, TELAS)).not.toContain("—");
    }
  });
});

describe("aprovacoesPendentes — o selo da IA conta o que a tela de Aprovações mostra", () => {
  it("só as não decididas", () => {
    const estado = buildSeed();
    const pendentes = estado.approvals.filter((a) => a.decision === undefined).length;
    expect(aprovacoesPendentes(estado, "mem_thiago")).toHaveLength(pendentes);
    estado.approvals.forEach((a) => Object.assign(a, { decision: "aprovada" }));
    expect(aprovacoesPendentes(estado, "mem_thiago")).toHaveLength(0);
  });

  it("a Conferência do Resumo de uma conta que o Membro não vê não entra (era o '6' que a tela não mostrava)", () => {
    const estado = buildSeed();
    const membro = "mem_beatriz";
    const invisivel = estado.tasks.find((t) => !memberSeesTask(estado, membro, t.id));
    const visivel = estado.tasks.find((t) => memberSeesTask(estado, membro, t.id));
    expect(invisivel && visivel).toBeTruthy();
    const base = estado.approvals[0]!;
    const conferencia = (id: string, taskId: string): ApprovalRequest =>
      ({ ...base, id, decision: undefined, origin: { kind: "processTask", taskId, processStep: "resumo" } }) as unknown as ApprovalRequest;
    estado.approvals = [conferencia("apr_invisivel", invisivel!.id), conferencia("apr_visivel", visivel!.id)];
    expect(aprovacoesPendentes(estado, membro).map((a) => a.id)).toEqual(["apr_visivel"]);
    expect(aprovacoesPendentes(estado, null)).toEqual([]);
    // A mesma regra, uma cópia só: é ela que a tela de Aprovações usa também para as decididas.
    expect(estado.approvals.map((a) => alcancaAAprovacao(estado, membro, a))).toEqual([false, true]);
  });
});

describe("plural e o detalhe de Minhas Tarefas", () => {
  it("concorda com o número, sem '(s)', e escreve o número em pt-BR", () => {
    expect(plural(1, "aviso", "avisos")).toBe("1 aviso");
    expect(plural(88, "aviso", "avisos")).toBe("88 avisos");
    expect(plural(0, "aviso", "avisos")).toBe("0 avisos");
    expect(plural(1234, "aviso", "avisos")).toBe("1.234 avisos");
  });

  it("o número conta as vencidas, dito como se fala: «86 das 135»", () => {
    expect(detalheDeMinhasTarefas(135, 86)).toBe("86 das 135 Tarefas abertas estão vencidas.");
    expect(detalheDeMinhasTarefas(135, 1)).toBe("1 das 135 Tarefas abertas está vencida.");
    expect(detalheDeMinhasTarefas(3, 3)).toBe("Todas as 3 Tarefas abertas estão vencidas.");
    expect(detalheDeMinhasTarefas(1, 1)).toBe("Sua única Tarefa aberta está vencida.");
    expect(detalheDeMinhasTarefas(1, 0)).toBe("Sua única Tarefa aberta está em dia.");
    expect(detalheDeMinhasTarefas(5, 0)).toBe("5 Tarefas abertas, nenhuma vencida.");
    expect(detalheDeMinhasTarefas(0, 0)).toBe("Nenhuma Tarefa aberta atribuída a você.");
    expect(detalheDeMinhasTarefas(1350, 1200)).toBe("1.200 das 1.350 Tarefas abertas estão vencidas.");
    for (const [abertas, vencidas] of [[135, 86], [135, 1], [3, 3], [1, 1], [1, 0], [5, 0], [0, 0]] as const) {
      expect(detalheDeMinhasTarefas(abertas, vencidas)).not.toMatch(/—|\(s\)|entre a/);
    }
  });
});

describe("busca-global — quem casa pelo nome vem antes", () => {
  it("a nota do casamento", () => {
    expect(notaDoCasamento("contas", "Contas")).toBe(0);
    expect(notaDoCasamento("contas", "Contas a pagar")).toBe(1);
    expect(notaDoCasamento("pagar", "Contas a pagar")).toBe(2);
    expect(notaDoCasamento("onta", "Contas a pagar")).toBe(3);
    expect(notaDoCasamento("contas", "Rafael Comissão")).toBe(NOTA_SO_CONTEUDO);
    expect(notaDoCasamento("CONTAS", "contas a receber")).toBe(1);
  });

  it("os resultados pela nota e as famílias pela melhor nota de cada uma (o empate fica na ordem de antes)", () => {
    const grupos = [
      { label: "Tarefas", hits: [{ id: "t1", nota: 4 }, { id: "t2", nota: 4 }] },
      { label: "Listas", hits: [{ id: "l2", nota: 1 }, { id: "l1", nota: 1 }, { id: "l0", nota: 0 }] },
      { label: "Contatos", hits: [{ id: "c1", nota: 4 }] },
    ];
    const ordem = ordenarPorCasamento(grupos);
    expect(ordem.map((g) => g.label)).toEqual(["Listas", "Tarefas", "Contatos"]);
    expect(ordem[0]!.hits.map((h) => h.id)).toEqual(["l0", "l2", "l1"]);
  });

  it("as famílias que chegam depois (as do CRM) ficam no fim, na ordem dada, mesmo com nota melhor", () => {
    const grupos = [
      { label: "Tarefas", hits: [{ id: "t1", nota: 2 }, { id: "t2", nota: 4 }] },
      { label: "Contatos", hits: [{ id: "c1", nota: 1 }] },
      { label: "Empresas", hits: [{ id: "e1", nota: 0 }] },
      { label: "Listas", hits: [{ id: "l1", nota: 3 }] },
    ];
    const ordem = ordenarPorCasamento(grupos, { chegamDepois: new Set(["Contatos", "Empresas"]) });
    // "Ana Souza" (nota 1) chega 300 ms depois das Tarefas: entra abaixo delas, nunca acima.
    expect(ordem.map((g) => g.label)).toEqual(["Tarefas", "Listas", "Contatos", "Empresas"]);
  });

  it("os resultados das que chegam depois, por lote: o «Ver mais» anexa os novos no fim, sem mexer nos que já estavam à vista", () => {
    const pagina = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `c${i}`, nota: i === 4 || i === 12 ? 0 : 3 }));
    const primeiro = ordenarEmLotes(pagina(10), 10, 20).map((h) => h.id);
    const maior = ordenarEmLotes(pagina(30), 10, 20).map((h) => h.id);
    expect(primeiro[0]).toBe("c4");
    expect(maior.slice(0, 10)).toEqual(primeiro);
    // O c12 (nota 0) é do segundo lote: abre o lote dele, não sobe para o topo.
    expect(maior[10]).toBe("c12");
    expect(ordenarPorCasamento([{ label: "Contatos", hits: pagina(30) }], { chegamDepois: new Set(["Contatos"]), lotes: { primeiro: 10, depois: 20 } })[0]!.hits.map((h) => h.id)).toEqual(maior);
  });

  it("o resumo do cabeçalho sem '(s)' nem 'família', com o número em pt-BR", () => {
    expect(resumoDaBusca(1, ["Listas"])).toBe("1 resultado em Listas");
    expect(resumoDaBusca(34, ["Tarefas", "Listas"])).toBe("34 resultados em Tarefas e Listas");
    expect(resumoDaBusca(40, ["Tarefas", "Listas", "Contatos"])).toBe("40 resultados em Tarefas, Listas e Contatos");
    expect(resumoDaBusca(50, ["Tarefas", "Listas", "Contatos", "Empresas"])).toBe("50 resultados em 4 grupos");
    expect(resumoDaBusca(2345, ["Tarefas", "Listas", "Contatos", "Empresas", "Negócios"])).toBe("2.345 resultados em 5 grupos");
  });

  it("as ocorrências do termo, sem diferença de maiúsculas, nos índices do próprio texto", () => {
    expect(ocorrencias("Contas a pagar e contas a receber", "contas")).toEqual([
      { inicio: 0, fim: 6 },
      { inicio: 17, fim: 23 },
    ]);
    expect(ocorrencias("Nada aqui", "contas")).toEqual([]);
    expect(ocorrencias("algo", "  ")).toEqual([]);
    // Caracteres especiais do termo são literais.
    expect(ocorrencias("Plano (A) e plano (a)", "(a)")).toEqual([
      { inicio: 6, fim: 9 },
      { inicio: 18, fim: 21 },
    ]);
  });

  it("onde a minúscula muda o comprimento ('İ' vira 'i̇'), a faixa não desliza para fora do texto", () => {
    const texto = "İstanbul contas";
    expect(texto.toLowerCase()).toHaveLength(texto.length + 1);
    const achadas = ocorrencias(texto, "contas");
    expect(achadas).toEqual([{ inicio: 9, fim: 15 }]);
    for (const { fim } of achadas) expect(fim).toBeLessThanOrEqual(texto.length);
    expect(texto.slice(9, 15)).toBe("contas");
  });
});

/* ── Segunda passada · G4 ─────────────────────────────────────────────────── */

describe("U-005 — o store conta as leituras de fundo que falham, e a pergunta da revisão se espaça", () => {
  const ordens = {};
  function comServidor(revisoes: Array<number | undefined>, hidratar: Transporte["hidratar"] = async () => ({ tipo: "falha", erro: "Sem conexão com o servidor." })) {
    const transporte: Transporte = {
      gravar: async () => ({ tipo: "falha", erro: "não usado" }),
      hidratar,
      revisaoAtual: async () => revisoes.shift(),
    };
    return criarStore({ sessao: { memberId: "mem_thiago" }, estadoInicial: { data: buildSeed(), revisao: 7, ordens }, transporte });
  }

  it("cada pergunta sem resposta conta uma falha (antes valia 'sem mudança'), e a primeira que responde zera e anota a hora", async () => {
    const store = comServidor([undefined, undefined, undefined, 7]);
    const carga = store.getState().ultimaLeituraBoaEm;
    for (let vez = 1; vez <= 3; vez += 1) {
      expect(await store.getState().verificarRevisao()).toBe(false);
      expect(store.getState().falhasDeLeitura).toBe(vez);
    }
    // A hora mostrada é a da última leitura boa: a carga, enquanto nada respondeu.
    expect(store.getState().ultimaLeituraBoaEm).toBe(carga);
    expect(store.getState().falhasDeLeitura).toBeGreaterThanOrEqual(LIMIAR_SEM_SINCRONIA);
    await store.getState().verificarRevisao();
    expect(store.getState().falhasDeLeitura).toBe(0);
    expect(store.getState().ultimaLeituraBoaEm).toBeGreaterThanOrEqual(carga);
  });

  it("o 'Tentar de novo' da faixa relê pela fila sem pôr a falha em `lastResult`; `rehidratar()` segue avisando como antes", async () => {
    const store = comServidor([]);
    expect(await store.getState().tentarSincronizar()).toBe(false);
    expect(store.getState().falhasDeLeitura).toBe(1);
    expect(store.getState().lastResult).toBeNull();
    await store.getState().rehidratar();
    expect(store.getState().falhasDeLeitura).toBe(2);
    expect(store.getState().lastResult?.ok).toBe(false);
  });

  it("o servidor que volta: `tentarSincronizar` dá true e zera as falhas", async () => {
    const estado = buildSeed();
    let falhar = true;
    const store = comServidor([], async () => (falhar ? { tipo: "falha", erro: "Sem conexão com o servidor." } : { data: estado, revisao: 8, ordens, memberId: "mem_thiago" }));
    await store.getState().tentarSincronizar();
    falhar = false;
    expect(await store.getState().tentarSincronizar()).toBe(true);
    expect(store.getState().falhasDeLeitura).toBe(0);
    expect(store.getState().revisaoDoServidor).toBe(8);
  });

  it("a pergunta da revisão espera 5 s até o limiar e depois dobra, até 1 minuto", () => {
    expect([0, 1, 2].map(intervaloDaRevisao)).toEqual([INTERVALO_DA_REVISAO_MS, INTERVALO_DA_REVISAO_MS, INTERVALO_DA_REVISAO_MS]);
    expect(intervaloDaRevisao(LIMIAR_SEM_SINCRONIA)).toBe(2 * INTERVALO_DA_REVISAO_MS);
    expect(intervaloDaRevisao(LIMIAR_SEM_SINCRONIA + 1)).toBe(4 * INTERVALO_DA_REVISAO_MS);
    expect(intervaloDaRevisao(LIMIAR_SEM_SINCRONIA + 2)).toBe(8 * INTERVALO_DA_REVISAO_MS);
    expect(intervaloDaRevisao(LIMIAR_SEM_SINCRONIA + 3)).toBe(ESPERA_MAXIMA_DA_REVISAO_MS);
    expect(intervaloDaRevisao(50)).toBe(ESPERA_MAXIMA_DA_REVISAO_MS);
  });
});

describe("revisão do U-005 — a sessão que acabou não é queda do servidor", () => {
  const ordens = {};
  function comLeituras(leituras: LeituraDaRevisao[], hidratar: Transporte["hidratar"] = async () => ({ tipo: "falha", erro: "Sem conexão com o servidor." })) {
    const transporte: Transporte = {
      gravar: async () => ({ tipo: "falha", erro: "não usado" }),
      hidratar,
      lerRevisao: async () => leituras.shift() ?? { tipo: "falha" },
    };
    return criarStore({ sessao: { memberId: "mem_thiago" }, estadoInicial: { data: buildSeed(), revisao: 7, ordens }, transporte });
  }

  it("a pergunta sem sessão liga `sessaoExpirada` sem contar falha; a boa desliga, e a que falha COM sessão conta e desliga", async () => {
    const store = comLeituras([{ tipo: "semSessao" }, { tipo: "semSessao" }, { tipo: "revisao", revisao: 7 }, { tipo: "semSessao" }, { tipo: "falha" }]);
    for (let vez = 0; vez < 2; vez += 1) {
      expect(await store.getState().verificarRevisao()).toBe(false);
      expect(store.getState().sessaoExpirada).toBe(true);
      expect(store.getState().falhasDeLeitura).toBe(0);
    }
    await store.getState().verificarRevisao();
    expect(store.getState().sessaoExpirada).toBe(false);
    await store.getState().verificarRevisao();
    expect(store.getState().sessaoExpirada).toBe(true);
    await store.getState().verificarRevisao();
    expect(store.getState().sessaoExpirada).toBe(false);
    expect(store.getState().falhasDeLeitura).toBe(1);
  });

  it("a re-hidratação sem sessão: `tentarSincronizar` dá false, liga `sessaoExpirada` e não conta falha", async () => {
    const store = comLeituras([], async () => ({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true }));
    expect(await store.getState().tentarSincronizar()).toBe(false);
    expect(store.getState().sessaoExpirada).toBe(true);
    expect(store.getState().falhasDeLeitura).toBe(0);
  });

  it("o transporte de produção diz o porquê: sem token ou 401 é `semSessao`; 500, rede e corpo estranho são `falha`; `revisaoAtual` segue em `undefined`", async () => {
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    const resposta = (status: number, corpo: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo }) as Response;
    try {
      const semToken = transporteHttp({ apiUrl: "http://api", obterToken: async () => undefined });
      expect(await semToken.lerRevisao?.()).toEqual({ tipo: "semSessao" });
      expect(await semToken.revisaoAtual?.()).toBeUndefined();
      expect(await semToken.hidratar()).toEqual({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
      expect(buscar).not.toHaveBeenCalled();

      const comToken = transporteHttp({ apiUrl: "http://api", obterToken: async () => "tok" });
      buscar.mockResolvedValueOnce(resposta(401, {}));
      expect(await comToken.lerRevisao?.()).toEqual({ tipo: "semSessao" });
      buscar.mockResolvedValueOnce(resposta(500, {}));
      expect(await comToken.lerRevisao?.()).toEqual({ tipo: "falha" });
      buscar.mockRejectedValueOnce(new Error("rede"));
      expect(await comToken.lerRevisao?.()).toEqual({ tipo: "falha" });
      buscar.mockResolvedValueOnce(resposta(200, { revisao: "9" }));
      expect(await comToken.lerRevisao?.()).toEqual({ tipo: "falha" });
      buscar.mockResolvedValueOnce(resposta(200, { revisao: 42 }));
      expect(await comToken.lerRevisao?.()).toEqual({ tipo: "revisao", revisao: 42 });
      buscar.mockResolvedValueOnce(resposta(401, {}));
      expect(await comToken.hidratar()).toEqual({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("revisão do U-050 — só o prefixo do Espaço faz um código", () => {
  it("o código casa do jeito que se digita, com o prefixo do Espaço", () => {
    for (const termo of ["OPS-6578", "ops 6578", "OPS6578", "ops.6578", " OPS 6578 "]) expect(codigoDoTermo(termo, "OPS")).toBe("ops6578");
    for (const termo of ["N1-6578", "n1 6578", "N16578"]) expect(codigoDoTermo(termo, "N1")).toBe("n16578");
  });

  it("palavra curta seguida de número não é código: «Sprint 3», «nota 2024», «q4»; nem o prefixo sozinho, nem sem prefixo", () => {
    for (const termo of ["Sprint 3", "nota 2024", "q4", "OPS", "OPS-12a", "N1 6578"]) expect(codigoDoTermo(termo, "OPS")).toBeNull();
    expect(codigoDoTermo("OPS-6578", "")).toBeNull();
    expect(codigoDoTermo("OPS-6578", undefined)).toBeNull();
  });
});
