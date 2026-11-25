/**
 * WP2 — as contas puras da casca: o título da aba, o selo das Aprovações no
 * trilho, o que o número de Minhas Tarefas conta e a ordem da busca global.
 * Sobre o `buildSeed()`, sem DOM.
 */

import { describe, expect, it } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { memberSeesTask } from "@n1/dominio/derive";
import type { ApprovalRequest } from "@n1/dominio/types";
import { alcancaAAprovacao, aprovacoesPendentes, detalheDeMinhasTarefas, plural } from "./assuntos-do-trilho";
import { NOTA_SO_CONTEUDO, notaDoCasamento, ocorrencias, ordenarEmLotes, ordenarPorCasamento, resumoDaBusca } from "./busca-global";
import { MARCA, nomeDaRota, tituloDaRota } from "./titulo-da-aba";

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
