/**
 * Fase 18, D-18-11 — a visibilidade de um Membro não pode custar o quadrado das Tarefas.
 *
 * Medido na pesquisa: com 7,3 mil Tarefas, `visibilidadePara` levava 150–250 ms por chamada, e 145 ms
 * disso era o `state.tasks.find` de `memberSeesTask`, chamado uma vez por Tarefa. A prova aqui é por
 * CONTAGEM de chamadas ao array de Tarefas, nunca por milissegundos (o relógio da máquina não é prova).
 *
 * E a saída tem que ser a de antes: a regra de referência é composta das funções que continuam
 * exportadas (`memberSeesTask`, `membroVeArquivo`, `recortarRegistro`), não uma cópia do corpo.
 */

import { describe, expect, it } from "vitest";
import { memberSeesTask, memberSeesTaskRecord } from "./derive";
import { membroVeArquivo, recortarRegistro, tarefasComOArquivo, visibilidadePara } from "./derive-visibilidade";
import { CP } from "./operations/financeiro-base";
import { buildSeed } from "./seed";
import type { DataState } from "./state";
import type { AgentExecution, Id, Task, WorkspaceFile } from "./types";

const JULIA = "mem_julia";
const PESSOA_DA_CONTA = "mem_thiago_pereira";

/** O que o teste guarda dos ids que ele mesmo plantou, para as asserções apontarem para eles. */
export interface EstadoSintetico {
  readonly state: DataState;
  readonly tarefaPorConcessao: Id;
  readonly tarefaOculta: Id;
  readonly arquivosPlantados: ReadonlyArray<Id>;
}

const arquivo = (state: DataState, id: Id, objectKey: string, criador: Id): WorkspaceFile => ({
  id,
  workspaceId: state.workspace.id,
  name: `${id}.pdf`,
  mediaType: "document",
  sizeBytes: 100,
  createdBy: { kind: "member", id: criador },
  createdAt: "2026-01-01T00:00:00.000Z",
  objectKey,
  state: "enviado",
});

/**
 * O seed com as Tarefas de Contas a pagar clonadas até `total` Tarefas novas (ids `tsk_e<n>`), e com o que
 * a regra tem de acertar: uma concessão direta numa Tarefa de Lista que o Membro não alcança, o Campo
 * `person` que nomeia a Pessoa da conta, Arquivos em cada uma das três fontes, um Arquivo órfão e um
 * `legado/*`, e uma Execução de agente e uma Aprovação ancoradas numa Tarefa oculta.
 */
export function montarEstadoSintetico(total: number): EstadoSintetico {
  const state = buildSeed();
  const moldes = state.tasks.filter((t) => t.listId === CP.listId && t.parentTaskId === undefined);
  if (moldes.length === 0) throw new Error("o seed precisa de Tarefas de Contas a pagar para clonar");
  for (let i = 0; i < total; i++) {
    const { rootTaskId: _raiz, ...molde } = structuredClone(moldes[i % moldes.length]!);
    state.tasks.push({ ...molde, id: `tsk_e${i}` });
  }
  const tarefa = (n: number): Task => state.tasks.find((t) => t.id === `tsk_e${n}`)!;

  // Uma Tarefa de uma Lista que Júlia não alcança, aberta a ela só por concessão direta.
  const tarefaPorConcessao = tarefa(3).id;
  state.grants.push({
    id: "gr_escala_direta",
    workspaceId: state.workspace.id,
    subjectKind: "member",
    subjectId: JULIA,
    action: "ver",
    resourceType: "task",
    resourceId: tarefaPorConcessao,
    scope: "subarvore",
    origin: "compartilhamento",
    grantedBy: CP.financeiroId,
    grantedAt: "2026-01-01T00:00:00.000Z",
  });

  // Uma Tarefa que Júlia não vê (nem por concessão nem por Campo de pessoa).
  const oculta = state.tasks.find((t) => t.id.startsWith("tsk_e") && t.id !== tarefaPorConcessao && !memberSeesTask(state, JULIA, t.id));
  if (!oculta) throw new Error("o estado sintético precisa de uma Tarefa que Júlia não veja");

  const novos: WorkspaceFile[] = [
    arquivo(state, "wf_escala_anexo_oculto", "privado/wf_escala_anexo_oculto.pdf", CP.financeiroId),
    arquivo(state, "wf_escala_comentario_visivel", "privado/wf_escala_comentario_visivel.pdf", CP.financeiroId),
    arquivo(state, "wf_escala_campo_oculto", "privado/wf_escala_campo_oculto.pdf", CP.financeiroId),
    arquivo(state, "wf_escala_campo_visivel", "privado/wf_escala_campo_visivel.pdf", CP.financeiroId),
    arquivo(state, "wf_escala_orfao", "privado/wf_escala_orfao.pdf", JULIA),
    arquivo(state, "wf_escala_legado", "legado/wf_escala_legado", CP.financeiroId),
  ];
  state.files.push(...novos);
  oculta.attachments.push({ fileId: "wf_escala_anexo_oculto", order: oculta.attachments.length, mediaType: "document", displayName: "oculto.pdf" });
  tarefa(3).comments.push({
    id: "cmt_escala",
    author: { kind: "member", id: CP.financeiroId },
    content: "com anexo",
    attachments: [{ fileId: "wf_escala_comentario_visivel", order: 0, mediaType: "document", displayName: "visivel.pdf" }],
    mentions: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  });
  oculta.fieldValues.push({ definitionId: "fld_escala_qualquer", value: ["wf_escala_campo_oculto"], state: "ativo" });
  tarefa(3).fieldValues.push({ definitionId: "fld_escala_qualquer", value: "wf_escala_campo_visivel", state: "ativo" });

  // Execução de agente e Aprovação ancoradas na Tarefa oculta de Júlia.
  const base = state.agentExecutions.find((e) => e.origin === "caixaDeEntrada");
  if (!base) throw new Error("o seed precisa de uma Execução de agente da Caixa de Entrada");
  const { anchor: _a, chatSessionId: _c, ...semAncora } = base;
  const execucao: AgentExecution = { ...semAncora, id: "exe_escala_oculta", origin: "acaoDireta", anchor: { type: "task", id: oculta.id } };
  state.agentExecutions.push(execucao);
  state.approvals.push({
    id: "apr_escala_oculta",
    origin: { kind: "agentExecution", executionId: execucao.id, stepIndex: 0, deadline: "2026-01-01T01:00:00.000Z" },
    requestedBy: { kind: "agent", id: "agt_1" },
    reason: "limite",
    object: { toolId: "ferramenta_1", input: "x", targetResourceType: "task", targetResourceId: oculta.id, effectClass: "leitura" },
    approverMemberId: JULIA,
    createdAt: "2026-01-01T00:00:00.000Z",
  });

  return { state, tarefaPorConcessao, tarefaOculta: oculta.id, arquivosPlantados: novos.map((f) => f.id) };
}

/** O que `visibilidadePara` entrega, pela regra de antes composta das funções exportadas. */
function referencia(state: DataState, memberId: Id) {
  const tasks = state.tasks.filter((t) => memberSeesTask(state, memberId, t.id)).map((t) => recortarRegistro("tasks", t, state, memberId));
  const files = state.files.filter((f) => membroVeArquivo(state, memberId, f.id));
  return { tasks, files };
}

const METODOS_DE_BUSCA = new Set<string | symbol>(["find", "filter", "some", "findIndex", "every", "indexOf", "includes"]);

/** O estado com `tasks` num Proxy que conta as buscas por método do array (uma por chamada, nunca por tempo). */
function comContagem(state: DataState): { readonly estado: DataState; readonly chamadas: () => number } {
  let n = 0;
  const tasks = new Proxy(state.tasks, {
    get(alvo, prop) {
      const valor: unknown = Reflect.get(alvo, prop, alvo);
      if (METODOS_DE_BUSCA.has(prop) && typeof valor === "function") {
        return (...args: unknown[]) => {
          n++;
          return (valor as (...a: unknown[]) => unknown).apply(alvo, args);
        };
      }
      return valor;
    },
  });
  return { estado: { ...state, tasks }, chamadas: () => n };
}

describe("visibilidadePara — a mesma saída de antes (D-18-11)", () => {
  const { state, tarefaPorConcessao, tarefaOculta, arquivosPlantados } = montarEstadoSintetico(2000);

  it("o estado sintético tem o que a regra precisa acertar", () => {
    expect(state.tasks.length).toBeGreaterThan(2000);
    expect(memberSeesTask(state, JULIA, tarefaPorConcessao)).toBe(true);
    expect(memberSeesTask(state, JULIA, tarefaOculta)).toBe(false);
    expect(tarefasComOArquivo(state, "wf_escala_anexo_oculto").map((t) => t.id)).toEqual([tarefaOculta]);
    expect(tarefasComOArquivo(state, "wf_escala_comentario_visivel").map((t) => t.id)).toEqual([tarefaPorConcessao]);
    expect(tarefasComOArquivo(state, "wf_escala_orfao")).toEqual([]);
  });

  it("para todo Membro, tarefas e arquivos são os da regra de antes, e `ocultos` fecha com eles", () => {
    const membros = [...state.members.map((m) => m.id), PESSOA_DA_CONTA];
    for (const m of new Set(membros)) {
      const { estado, ocultos } = visibilidadePara(state, m);
      const esperado = referencia(state, m);
      expect(estado.tasks, `tasks de ${m}`).toEqual(esperado.tasks);
      expect(estado.files.map((f) => f.id), `files de ${m}`).toEqual(esperado.files.map((f) => f.id));
      for (const t of state.tasks) expect(ocultos.has(t.id) === memberSeesTask(state, m, t.id), `${t.id} em ocultos para ${m}`).toBe(false);
      for (const f of state.files) expect(ocultos.has(f.id) === membroVeArquivo(state, m, f.id), `${f.id} em ocultos para ${m}`).toBe(false);
    }
  });

  it("Júlia: a Tarefa por concessão e o Arquivo do comentário chegam; o anexo, o Campo e a Execução da Tarefa oculta não", () => {
    const { estado, ocultos } = visibilidadePara(state, JULIA);
    expect(estado.tasks.some((t) => t.id === tarefaPorConcessao)).toBe(true);
    expect(estado.tasks.some((t) => t.id === tarefaOculta)).toBe(false);
    const arquivos = new Set(estado.files.map((f) => f.id));
    expect(arquivos.has("wf_escala_comentario_visivel")).toBe(true);
    expect(arquivos.has("wf_escala_campo_visivel")).toBe(true);
    expect(arquivos.has("wf_escala_orfao")).toBe(true);
    expect(arquivos.has("wf_escala_legado")).toBe(true);
    expect(arquivos.has("wf_escala_anexo_oculto")).toBe(false);
    expect(arquivos.has("wf_escala_campo_oculto")).toBe(false);
    for (const id of ["wf_escala_anexo_oculto", "wf_escala_campo_oculto", tarefaOculta, "exe_escala_oculta"]) expect(ocultos.has(id), id).toBe(true);
    expect(estado.agentExecutions.some((e) => e.id === "exe_escala_oculta")).toBe(false);
    expect(estado.approvals.some((a) => a.id === "apr_escala_oculta")).toBe(false);
    expect(arquivosPlantados.length).toBe(6);
  });

  it("a Pessoa da conta recebe só a própria conta e o caminho da Lista", () => {
    const { estado } = visibilidadePara(state, PESSOA_DA_CONTA);
    const dela = state.tasks.filter((t) => memberSeesTask(state, PESSOA_DA_CONTA, t.id)).map((t) => t.id);
    expect(estado.tasks.map((t) => t.id)).toEqual(dela);
    expect(estado.lists.some((l) => l.id === CP.listId)).toBe(true);
  });
});

describe("memberSeesTaskRecord", () => {
  const { state } = montarEstadoSintetico(300);

  it("decide igual a memberSeesTask para toda Tarefa e todo Membro", () => {
    for (const m of state.members.map((x) => x.id)) {
      for (const t of state.tasks) {
        if (memberSeesTaskRecord(state, m, t) !== memberSeesTask(state, m, t.id)) throw new Error(`divergiu: ${m} em ${t.id}`);
      }
    }
  });
});

describe("visibilidadePara — o custo não cresce com as Tarefas (D-18-11)", () => {
  it("o mesmo número de buscas em `state.tasks` com 500 e com 1.000 Tarefas novas", () => {
    const contagens = [500, 1000].map((n) => {
      const { state } = montarEstadoSintetico(n);
      const { estado, chamadas } = comContagem(state);
      visibilidadePara(estado, JULIA);
      return chamadas();
    });
    expect(contagens[1]).toBe(contagens[0]);
    // Um punhado de buscas fixas (o filtro de Tarefas visíveis e pouco mais); nunca uma por Tarefa.
    expect(contagens[0]).toBeLessThan(20);
  });
});
