/* Medida da GRAVAÇÃO no estado sintético (local). executar() de verdade, com a medição por etapa. */
process.env.DATABASE_URL = "postgres://postgres:pg@localhost:55618/ensaio";
process.env.DATABASE_URL_MIGRACAO = "postgres://postgres:pg@localhost:55618/ensaio";
const R = "/Users/igorvboas/Library/Developer/TRIA/CRM/crm-n1";

async function main() {
  const { executar } = await import(`${R}/apps/api/src/persistencia/unidade-de-trabalho`);
  const { encerrar, pool } = await import(`${R}/apps/api/src/persistencia/conexao`);
  const { updateTask } = await import(`${R}/packages/dominio/src/operations/tasks`);
  const { recortarResposta } = await import(`${R}/apps/api/src/rotas/resposta-recortada`);
  const { hidratar } = await import(`${R}/apps/api/src/persistencia/repositorio`);

  const alvo = "tsk_syn0_0";
  for (let i = 0; i < 4; i++) {
    let m: any; let depois: any;
    const t0 = performance.now();
    const r = await executar("ws_syn", (state: any) => { depois = state; return updateTask(state, "mem_maryane", alvo, { title: `Titulo medido ${i}` }); }, { aoMedir: (x: any) => { m = x; } });
    const total = performance.now() - t0;
    const t1 = performance.now();
    const corpo = recortarResposta(r as any, depois, "mem_maryane");
    const recorte = performance.now() - t1;
    console.log(`gravação #${i}: total ${total.toFixed(0)} ms | hidratarMs ${m.hidratarMs} operacaoMs ${m.operacaoMs} gravarMs ${m.gravarMs} inicioMs ${m.inicioMs} idas ${m.idasEVoltas} linhasLidas ${m.linhasLidas} | recorte(visibilidadePara) ${recorte.toFixed(0)} ms | ok=${(r as any).ok}`);
  }
  // GET /estado como a rota faz
  const cli = await pool().connect();
  const t2 = performance.now();
  await hidratar(cli, "ws_syn");
  console.log(`hidratar() puro: ${(performance.now() - t2).toFixed(0)} ms`);
  cli.release();
  await encerrar();
}
main().catch((e) => { console.error(e); process.exit(1); });
