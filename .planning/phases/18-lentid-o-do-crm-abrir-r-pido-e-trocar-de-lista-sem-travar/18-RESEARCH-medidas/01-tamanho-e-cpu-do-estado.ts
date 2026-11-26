/* Medida sintética da Fase 18 (local, nunca produção). Roda com vite-node a partir da raiz do repo. */
import pg from "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1/node_modules/pg/lib/index.js";
import { hidratar, ordensComoObjeto, semear } from "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1/apps/api/src/persistencia/repositorio";
import { visibilidadePara, filtrarOrdens } from "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1/packages/dominio/src/derive-visibilidade";
import { maiorIdDe } from "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1/packages/dominio/src/operations";
import { effectiveLifecycleOfTask, tarefasAbertasDoMembro, notificacoesDoMembro, pendingMentions } from "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1/packages/dominio/src/derive";

const URL = "postgres://postgres:pg@localhost:55618/ensaio";
const ALVO = Number(process.env.ALVO_TAREFAS ?? 6504);
const t = <T,>(rot: string, f: () => T): T => {
  const t0 = performance.now();
  const r = f();
  console.log(`${rot}: ${(performance.now() - t0).toFixed(0)} ms`);
  return r;
};
const kb = (s: string) => (Buffer.byteLength(s) / 1024).toFixed(0);

async function main() {
  const c = new pg.Client({ connectionString: URL });
  await c.connect();
  const { state } = await hidratar(c as any, "ws_n1");
  console.log("base ws_n1: tasks", state.tasks.length, "activity", state.activity.length);

  // Moldes: tarefas importadas do ClickUp (Contas a receber e Solicitações), com a Atividade de cada uma.
  const moldes = state.tasks.filter((x) => x.provenance?.kind === "import" && (x.listId === "lst_contas_a_receber" || x.listId === "lst_solicitacoes_de_pagamento"));
  const atividadeDe = new Map<string, any[]>();
  for (const a of state.activity) (atividadeDe.get(a.objectId) ?? atividadeDe.set(a.objectId, []).get(a.objectId)!).push(a);
  // distribuição por Lista (hipótese): CP 2861, Solicitações 1700, CR 1500, resto no Backlog
  const listas = [
    ["lst_contas_a_pagar", 2861],
    ["lst_solicitacoes_de_pagamento", 1700],
    ["lst_contas_a_receber", 1500],
    ["lst_tarkug", ALVO - 2861 - 1700 - 1500],
  ] as const;
  let n = 0;
  for (const [listId, qtd] of listas) {
    for (let i = 0; i < qtd; i++) {
      const m = moldes[(n + i) % moldes.length]!;
      const id = `tsk_syn${n}_${i}`;
      const nova: any = { ...structuredClone(m), id, listId, title: `Sintética ${n}-${i} ${m.title}` };
      if (listId === "lst_tarkug") { nova.statusId = state.tasks.find((x) => x.listId === "lst_tarkug")!.statusId; nova.taskTypeId = state.tasks.find((x) => x.listId === "lst_tarkug")!.taskTypeId; }
      state.tasks.push(nova);
      for (const a of atividadeDe.get(m.id) ?? []) state.activity.push({ ...structuredClone(a), id: `${a.id}_s${n}_${i}`, objectId: id });
    }
    n++;
  }
  console.log("sintético: tasks", state.tasks.length, "activity", state.activity.length);

  // tamanho por coleção
  const porColecao = Object.entries(state as any)
    .filter(([, v]) => Array.isArray(v))
    .map(([k, v]) => [k, (v as any[]).length, Buffer.byteLength(JSON.stringify(v))] as const)
    .sort((a, b) => b[2] - a[2]);
  const total = porColecao.reduce((s, x) => s + x[2], 0);
  console.log("TOTAL DataState JSON:", (total / 1048576).toFixed(1), "MB");
  for (const [k, q, b] of porColecao.slice(0, 6)) console.log(`  ${k}: ${q} reg, ${(b / 1048576).toFixed(2)} MB (${((b / total) * 100).toFixed(0)}%)`);

  const owner = (state as any).workspace.ownerMemberId as string;
  console.log("owner", owner);
  const vis = t("visibilidadePara (servidor, 1 chamada)", () => visibilidadePara(state, owner));
  const ordem = new Map<string, Map<string, number>>();
  const corpo = t("JSON.stringify do corpo de GET /estado", () => JSON.stringify({ data: vis.estado, revisao: 1, ordens: {}, sequencia: maiorIdDe(state), sessao: { memberId: owner } }));
  console.log("corpo GET /estado:", kb(corpo), "KB");
  t("maiorIdDe", () => maiorIdDe(state));

  // cliente: o que roda a cada revisão
  const dataCli = JSON.parse(corpo).data;
  t("[cliente] tarefasAbertasDoMembro (barra global)", () => tarefasAbertasDoMembro(dataCli, owner).length);
  t("[cliente] pendingMentions (notificações)", () => pendingMentions(dataCli, owner).length);
  t("[cliente] notificacoesDoMembro", () => notificacoesDoMembro(dataCli, owner, new Date(), { itens: [], total: 0 } as any).total);
  const cp = dataCli.tasks.filter((x: any) => x.listId === "lst_contas_a_pagar" && x.parentTaskId === undefined);
  t(`[cliente] filtro da página da Lista (CP ${cp.length} tarefas × effectiveLifecycleOfTask)`, () => cp.filter((x: any) => effectiveLifecycleOfTask(dataCli, x.id) !== "naLixeira").length);
  t("[cliente] JSON.parse do corpo", () => JSON.parse(corpo));
  t("[cliente] structuredClone(data) (cada run())", () => structuredClone(dataCli));

  // banco: gravar o sintético e medir leitura
  await c.query("delete from plataforma.registros where workspace_id='ws_syn'");
  await c.query("delete from plataforma.workspaces where workspace_id='ws_syn'");
  const t0 = performance.now();
  const gravados = await semear(c as any, "ws_syn", state);
  console.log(`semear ${gravados} registros em ${(performance.now() - t0).toFixed(0)} ms`);
  await c.query("analyze plataforma.registros");
  for (let i = 0; i < 3; i++) {
    const t1 = performance.now();
    const h = await hidratar(c as any, "ws_syn");
    console.log(`hidratar() #${i}: ${(performance.now() - t1).toFixed(0)} ms (SQL+parse+canonico) -> ${h.state.tasks.length} tarefas`);
  }
  const t2 = performance.now();
  const r = await c.query("select dados from plataforma.registros where workspace_id='ws_syn' and colecao='tasks' and list_id='lst_contas_a_pagar' order by ordem");
  console.log(`SQL tarefas da Lista CP (indexado por list_id): ${(performance.now() - t2).toFixed(0)} ms, ${r.rowCount} linhas, ${(r.rows.reduce((s: number, x: any) => s + JSON.stringify(x.dados).length, 0) / 1048576).toFixed(1)} MB`);
  const ex = await c.query("explain (analyze, buffers, costs off) select dados,ordem from plataforma.registros where workspace_id='ws_syn' and colecao='tasks' and list_id='lst_contas_a_pagar' order by ordem");
  console.log(ex.rows.map((x: any) => x["QUERY PLAN"]).join("\n"));
  const t3 = performance.now();
  const rr = await c.query("select dados from plataforma.registros where workspace_id='ws_syn' and colecao='activity' and dados->>'objectId' = any(select id from plataforma.registros where workspace_id='ws_syn' and colecao='tasks' and list_id='lst_contas_a_pagar')");
  console.log(`SQL atividade das tarefas da Lista CP (objectId in subquery, sem índice): ${(performance.now() - t3).toFixed(0)} ms, ${rr.rowCount} linhas`);
  await c.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
