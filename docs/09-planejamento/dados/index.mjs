// Junta as partes do plano na ordem do cronograma. Cada parte cobre um grupo de sessões:
// a = 0, 1, 12 (Superadmin) · b = 2 · c = 3, 5 · d = 4, 6, 7, 8, 9, 10, 11 · e = reunião T, levantamento T2, 13, 14, 15, 16, 18 · f = 17, 19, 20 · g = X (trilha fora do plano: Fases 18 e 19, front do colaborador).
//
// Subtarefa de fazer:   { n, cam, hoje, fazer (texto ou lista de passos), pronto, nota? }
// Subtarefa de decisão: { n, cam, decisao: true, hoje, opcoes, muda, recomendo, peso: "produto" | "arrumacao" }

import { SESSOES as a } from "./parte-a.mjs";
import { SESSOES as b } from "./parte-b.mjs";
import { SESSOES as c } from "./parte-c.mjs";
import { SESSOES as d } from "./parte-d.mjs";
import { SESSOES as e } from "./parte-e.mjs";
import { SESSOES as f } from "./parte-f.mjs";
import { SESSOES as g } from "./parte-g.mjs";
import { aplicarAndamento } from "./andamento.mjs";

const ORDEM = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "T", "T2", "13", "14", "15", "16", "17", "18", "19", "20", "X"];

const todas = [...a, ...b, ...c, ...d, ...e, ...f, ...g];
const porId = new Map(todas.map((s) => [s.id, s]));

const faltando = ORDEM.filter((id) => !porId.has(id));
if (faltando.length) throw new Error(`Sessões faltando nas partes: ${faltando.join(", ")}`);
const sobrando = todas.filter((s) => !ORDEM.includes(s.id)).map((s) => s.id);
if (sobrando.length) throw new Error(`Sessões fora da ordem conhecida: ${sobrando.join(", ")}`);

// O andamento (o que já foi feito) vem de andamento.mjs e é aplicado por cima, sem mexer nas partes.
export const SESSOES = aplicarAndamento(ORDEM.map((id) => porId.get(id)));
