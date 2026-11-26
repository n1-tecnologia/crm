/* Memória (heap) de um Espaço hidratado de ~6,5 mil Tarefas: state, original (canônico) e ordem. */
process.env.DATABASE_URL = "postgres://postgres:pg@localhost:55618/ensaio";
const R = "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1";
async function main() {
  const { pool, encerrar } = await import(`${R}/apps/api/src/persistencia/conexao`);
  const { hidratar } = await import(`${R}/apps/api/src/persistencia/repositorio`);
  const gc = (globalThis as any).gc as (() => void) | undefined;
  const mb = () => { gc?.(); return process.memoryUsage().heapUsed / 1048576; };
  const cli = await pool().connect();
  const base = mb();
  let h: any = await hidratar(cli, "ws_syn");
  const depois = mb();
  console.log(`gc disponível: ${!!gc}; heap antes ${base.toFixed(0)} MB, depois de hidratar ${depois.toFixed(0)} MB => Espaço hidratado (state+original+ordem) ≈ ${(depois - base).toFixed(0)} MB`);
  const so = JSON.stringify(h.state);
  console.log("JSON do state:", (so.length / 1048576).toFixed(1), "MB");
  h.original = null; h.ordem = null;
  console.log(`só o state (sem original/ordem) ≈ ${(mb() - base).toFixed(0)} MB`);
  const copia = structuredClone(h.state);
  console.log(`+ uma cópia structuredClone ≈ ${(mb() - base).toFixed(0)} MB (acumulado)`);
  void copia;
  cli.release();
  await encerrar();
}
main().catch((e) => { console.error(e); process.exit(1); });
