process.env.DATABASE_URL = "postgres://postgres:pg@localhost:55618/ensaio";
const R = "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1";
const t = <T,>(rot: string, f: () => T): T => { const t0 = performance.now(); const r = f(); console.log(`${rot}: ${(performance.now() - t0).toFixed(0)} ms`); return r; };
async function main() {
  const { pool, encerrar } = await import(`${R}/apps/api/src/persistencia/conexao`);
  const { hidratar } = await import(`${R}/apps/api/src/persistencia/repositorio`);
  const { memberSeesTask } = await import(`${R}/packages/dominio/src/derive`);
  const { tarefasComOArquivo, visibilidadePara } = await import(`${R}/packages/dominio/src/derive-visibilidade`);
  const cli = await pool().connect(); const { state } = await hidratar(cli, "ws_syn"); cli.release();
  const m = "mem_maryane";
  t("visibilidadePara total", () => visibilidadePara(state, m));
  t("só: tasks.filter(memberSeesTask) (find O(N) por tarefa)", () => state.tasks.filter((x: any) => memberSeesTask(state, m, x.id)).length);
  // variante O(N): mesmo predicado sem o find (indexa por id uma vez)
  const porId = new Map(state.tasks.map((x: any) => [x.id, x]));
  const orig = state.tasks.find.bind(state.tasks);
  console.log("files:", state.files.length);
  t("só: files x tarefasComOArquivo", () => state.files.filter((f: any) => tarefasComOArquivo(state, f.id).length >= 0).length);
  void porId; void orig;
  await encerrar();
}
main().catch((e) => { console.error(e); process.exit(1); });
