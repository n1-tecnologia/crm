/* Custo de CLIENTE da página da Lista de Contas a pagar (2.861 tarefas), estado inteiro x estado recortado à Lista. */
process.env.DATABASE_URL = "postgres://postgres:pg@localhost:55618/ensaio";
const R = "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1";
const t = <T,>(rot: string, f: () => T): T => { const t0 = performance.now(); const r = f(); console.log(`${rot}: ${(performance.now() - t0).toFixed(0)} ms`); return r; };

async function main() {
  const { pool, encerrar } = await import(`${R}/apps/api/src/persistencia/conexao`);
  const { hidratar } = await import(`${R}/apps/api/src/persistencia/repositorio`);
  const { effectiveLifecycleOfTask } = await import(`${R}/packages/dominio/src/derive`);
  const { applyView } = await import(`${R}/packages/dominio/src/operations/scale`);
  const lens = await import(`${R}/apps/web/src/features/estrutura/financeiro/lens`);
  const cli = await pool().connect();
  const { state } = await hidratar(cli, "ws_syn");
  cli.release();
  // Troca as 2.887 "CP" sintéticas (que clonaram moldes de CR) pelas de molde real de CP (26 contas reais do ensaio) para a lente funcionar.
  const reais = state.tasks.filter((x: any) => x.listId === "lst_contas_a_pagar" && !x.id.startsWith("tsk_syn"));
  const sinteticasCP = state.tasks.filter((x: any) => x.listId === "lst_contas_a_pagar" && x.id.startsWith("tsk_syn"));
  const idsFora = new Set(sinteticasCP.map((x: any) => x.id));
  state.tasks = state.tasks.filter((x: any) => !idsFora.has(x.id));
  for (let i = 0; i < 2861; i++) { const m = reais[i % reais.length]; state.tasks.push({ ...structuredClone(m), id: `tsk_cp${i}`, title: `CP ${i}` }); }
  console.log("tasks", state.tasks.length, "CP", state.tasks.filter((x: any) => x.listId === "lst_contas_a_pagar").length);
  const agora = new Date();
  const cenarios: Array<[string, any]> = [["ESTADO INTEIRO (hoje)", state], ["RECORTADO à Lista CP", { ...state, tasks: state.tasks.filter((x: any) => x.listId === "lst_contas_a_pagar"), activity: state.activity.filter((a: any) => a.objectType !== "task" || a.objectId.startsWith("tsk_cp")) }]];
  for (const [nome, s] of cenarios) {
    console.log("==", nome, "tasks", s.tasks.length);
    const todas = t("  filtro da página (listId, sem pai, effectiveLifecycleOfTask)", () => s.tasks.filter((x: any) => x.listId === "lst_contas_a_pagar" && x.parentTaskId === undefined).filter((x: any) => effectiveLifecycleOfTask(s, x.id) !== "naLixeira"));
    const filtradas = t("  applyView", () => applyView(s, todas, { filters: {} }));
    t("  applyFinanceFilters (todos)", () => lens.applyFinanceFilters(s, filtradas, lens.FILTROS_INICIAIS, agora));
    t("  groupOf x1 passada (resumo/cartões)", () => filtradas.map((x: any) => lens.financeGroupOf(s, x, agora)).length);
    t("  pagoEm x tarefas pagas (varre state.activity por tarefa)", () => filtradas.filter((x: any) => lens.pagoEm(s, x) !== undefined).length);
  }
  await encerrar();
}
main().catch((e) => { console.error(e); process.exit(1); });
