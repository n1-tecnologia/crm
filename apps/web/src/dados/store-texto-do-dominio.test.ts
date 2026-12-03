/**
 * Fechamento · Frente D (U-064) — o store é o ponto central onde a frase do domínio e da api vira texto de tela:
 * a recusa LOCAL do domínio (o retorno de `run`, `lastResult`), a recusa que o SERVIDOR devolve (a operação que
 * ele rodou, o 409, a falha de transporte, a promessa de `runConfirmado`), a falha da releitura e o 403 da faixa de
 * sincronia saem sem o código de regra e sem o plural de máquina. As frases são as reais do domínio e da api.
 * Nenhuma decisão muda: o `ok`, o `field`, a marca `doServidor` e o `tipo` da resposta seguem como vieram.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@n1/dominio/seed";
import { addTaskComment, ativarAgente, pausarAgente, removeTaskType } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import { DIFERENCA_VAZIA } from "@n1/dominio";
import type { LeituraDaRevisao, RespostaDeGravacao, Transporte } from "./transporte";
import { criarStore } from "./store";

let state: DataState;
let gravar: ReturnType<typeof vi.fn<Transporte["gravar"]>>;
let hidratar: ReturnType<typeof vi.fn<Transporte["hidratar"]>>;
let store: ReturnType<typeof criarStore>;

beforeEach(() => {
  state = buildSeed();
  gravar = vi.fn<Transporte["gravar"]>();
  hidratar = vi.fn<Transporte["hidratar"]>();
  gravar.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  hidratar.mockResolvedValue({ tipo: "falha", erro: "não configurado neste teste." });
  store = criarStore({
    sessao: { memberId: state.workspace.ownerMemberId },
    estadoInicial: { data: state, revisao: 7, ordens: {} },
    transporte: { gravar, hidratar },
  });
});

/** Uma Tarefa qualquer para um gesto que a cópia aceita e o servidor recusa. */
function umaTarefa(): string {
  const tarefa = state.tasks.find((t) => t.lifecycle === "ativo");
  if (!tarefa) throw new Error("setup inválido: o seed não tem Tarefa ativa");
  return tarefa.id;
}

describe("a recusa local do domínio (D-05)", () => {
  it("o código de regra sai do retorno de run e de lastResult (agentes.ts:202)", () => {
    const resultado = store.getState().run((d, m) => pausarAgente(d, m, d.workspace.defaultAgentId));
    expect(resultado).toEqual({ ok: false, error: "O Assistente padrão nunca é pausado." });
    expect(store.getState().lastResult).toMatchObject({ ok: false, error: "O Assistente padrão nunca é pausado." });
    expect(gravar).not.toHaveBeenCalled();
  });

  it("o plural de máquina se resolve pelo número (configuration.ts:830, o exemplo do achado)", () => {
    // O seed não usa o Tipo "Marco": duas Tarefas passam a usá-lo, e removê-lo é recusado com "2 Tarefa(s) são…".
    const tipo = state.taskTypes.find((t) => !t.isPlatformDefault && t.name === "Marco");
    if (!tipo) throw new Error("setup inválido: o seed não tem o Tipo de Tarefa Marco");
    const tarefas = state.tasks.filter((t) => t.lifecycle === "ativo").slice(0, 2);
    if (tarefas.length < 2) throw new Error("setup inválido: o seed não tem duas Tarefas ativas");
    for (const tarefa of tarefas) tarefa.taskTypeId = tipo.id;

    const resultado = store.getState().run((d, m) => removeTaskType(d, m, tipo.id));

    const frase = "2 Tarefas são deste Tipo. Troque o Tipo delas antes de removê-lo.";
    expect(resultado).toEqual({ ok: false, error: frase });
    expect(store.getState().lastResult).toMatchObject({ ok: false, error: frase });
  });
});

describe("a recusa que o servidor devolve (D-14)", () => {
  it("a recusa do domínio que ele rodou sai limpa em lastResult e na promessa, com a marca de sempre", async () => {
    // A frase da api (`apps/api/src/servicos/crm/negocios.ts:110`), no caminho de `POST /operacoes/:nome`.
    gravar.mockResolvedValueOnce({
      tipo: "diferenca",
      resultado: { ok: false, error: "Um Negócio arquivado é somente leitura. Restaure-o antes (RN-NEG-16).", field: "negocioId" },
      diferenca: DIFERENCA_VAZIA,
      revisao: 7,
      revisaoAnterior: 7,
    });
    const tarefaId = umaTarefa();

    const { local, confirmado } = store.getState().runConfirmado((d, m) => addTaskComment(d, m, tarefaId, { content: "x" }));
    expect(local.ok).toBe(true);

    const doServidor = await confirmado;
    expect(doServidor).toEqual({ ok: false, error: "Um Negócio arquivado é somente leitura. Restaure-o antes.", field: "negocioId" });
    expect(store.getState().lastResult).toMatchObject({ ok: false, error: "Um Negócio arquivado é somente leitura. Restaure-o antes.", field: "negocioId", doServidor: "recusa" });
  });

  it("o 409 e a falha de transporte saem limpos (as frases da api em negocios.ts:228 e 243)", async () => {
    const respostas: RespostaDeGravacao[] = [
      { tipo: "conflito", erro: "Um Funil arquivado ou na lixeira não recebe Negócios (RN-FUN-14)." },
      { tipo: "falha", erro: "A Etapa de destino não é do Funil escolhido (INV-FUN-06)." },
    ];
    hidratar.mockResolvedValue({ tipo: "falha", erro: "não usado." });
    const tarefaId = umaTarefa();

    gravar.mockResolvedValueOnce(respostas[0]!);
    const conflito = await store.getState().runConfirmado((d, m) => addTaskComment(d, m, tarefaId, { content: "a" })).confirmado;
    expect(conflito).toEqual({ ok: false, error: "Um Funil arquivado ou na lixeira não recebe Negócios." });
    expect(store.getState().lastResult).toMatchObject({ error: "Um Funil arquivado ou na lixeira não recebe Negócios.", doServidor: "falha" });

    gravar.mockResolvedValueOnce(respostas[1]!);
    const falha = await store.getState().runConfirmado((d, m) => addTaskComment(d, m, tarefaId, { content: "b" })).confirmado;
    expect(falha).toEqual({ ok: false, error: "A Etapa de destino não é do Funil escolhido." });
    expect(store.getState().lastResult).toMatchObject({ error: "A Etapa de destino não é do Funil escolhido.", doServidor: "falha" });
  });

  it("a gravação da fila que, refeita por cima do servidor, o domínio recusa sai limpa e nunca é enviada (agentes.ts:176)", async () => {
    // Um Agente ativo do seed, que não é o Assistente padrão, está pausado nesta tela: ativá-lo, a cópia aceita.
    const agente = state.agents.find((a) => a.lifecycle === "ativo" && a.id !== state.workspace.defaultAgentId);
    if (!agente) throw new Error("setup inválido: o seed não tem Agente ativo além do Assistente padrão");
    agente.lifecycle = "pausado";
    let soltar: (resposta: RespostaDeGravacao) => void = () => undefined;
    gravar.mockImplementationOnce(() => new Promise<RespostaDeGravacao>((resolve) => (soltar = resolve)));
    const tarefaId = umaTarefa();

    store.getState().run((d, m) => addTaskComment(d, m, tarefaId, { content: "primeira" }));
    const segunda = store.getState().runConfirmado((d, m) => ativarAgente(d, m, agente.id));
    expect(segunda.local.ok).toBe(true);

    // A primeira volta, e o servidor tem o Agente arquivado (alguém arquivou no meio): a segunda é refeita e recusada.
    soltar({
      tipo: "diferenca",
      resultado: { ok: true, value: undefined },
      diferenca: { gravados: [{ colecao: "agents", id: agente.id, dados: { ...structuredClone(agente), lifecycle: "arquivado" }, ordem: 0 }], removidos: [] },
      revisao: 8,
      revisaoAnterior: 7,
    });

    expect(await segunda.confirmado).toEqual({ ok: false, error: "Desarquive o Agente antes: ele volta a pausado." });
    expect(store.getState().lastResult).toMatchObject({ ok: false, error: "Desarquive o Agente antes: ele volta a pausado.", doServidor: "falha" });
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("a frase sem código nem plural de máquina passa igual (a do transporte, a da sessão)", async () => {
    gravar.mockResolvedValueOnce({ tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true });
    const tarefaId = umaTarefa();
    const resultado = await store.getState().runConfirmado((d, m) => addTaskComment(d, m, tarefaId, { content: "c" })).confirmado;
    expect(resultado).toEqual({ ok: false, error: "Sua sessão expirou. Entre de novo." });
  });
});

describe("as leituras de fundo", () => {
  it("a falha da releitura pedida de fora vai a lastResult sem o código", async () => {
    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "O Grupo de avisos de uma Comunidade não admite entrada direta (INV-GRP-06)." });
    await store.getState().rehidratar();
    expect(store.getState().lastResult).toMatchObject({ ok: false, error: "O Grupo de avisos de uma Comunidade não admite entrada direta." });
  });

  it("o motivo do 403 vai à faixa de sincronia sem o código, pela pergunta da revisão e pela releitura", async () => {
    const lerRevisao = vi.fn<() => Promise<LeituraDaRevisao>>().mockResolvedValue({ tipo: "semAcesso", motivo: "Só Administrador ou Proprietário conecta, configura, simula conexão, desconecta e arquiva Canais (B35)." });
    const comRevisao = criarStore({
      sessao: { memberId: state.workspace.ownerMemberId },
      estadoInicial: { data: state, revisao: 7, ordens: {} },
      transporte: { gravar, hidratar, lerRevisao },
    });
    await comRevisao.getState().verificarRevisao();
    expect(comRevisao.getState().semAcesso).toBe("Só Administrador ou Proprietário conecta, configura, simula conexão, desconecta e arquiva Canais.");

    hidratar.mockResolvedValueOnce({ tipo: "falha", erro: "Escreva o objetivo antes de ativar (RN-AGE-07).", semAcesso: true });
    await store.getState().rehidratar();
    expect(store.getState().semAcesso).toBe("Escreva o objetivo antes de ativar.");
  });
});
