/**
 * A fila de "Suas Tarefas" do Início (18-17, D-18-01), montada com as primeiras abertas que o digesto traz.
 *
 * Antes a fila saía de `gruposDeTarefas` sobre todas as Tarefas do store. No store fatiado só o digesto as tem (as 50
 * primeiras abertas do Membro), então a MESMA ordem do domínio é refeita aqui sobre elas, sem regra nova: vencidas
 * primeiro (abertas e vencidas), depois as Em andamento que não venceram, depois as que vencem em até 7 dias e depois o
 * resto, cada Tarefa num grupo só e cada grupo pelo vencimento (sem data ao fim). Com até 50 abertas é exatamente a
 * fila de `gruposDeTarefas` (o teste compara as duas); com mais, é a fila das 50 primeiras que o servidor mandou, e o
 * total da seção vem do digesto, exato.
 */

import { isOverdue, statusCategory } from "@n1/dominio/derive";
import { diaCivilNoFuso, diaDoVencimento } from "@n1/dominio/recortes-de-tarefas";
import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";

export interface ItemDaFila {
  readonly task: Task;
  readonly vencida: boolean;
}

/** Pelo vencimento mais próximo; sem data vai ao fim; o empate fica na ordem recebida (ordenação estável). */
function porVencimento(tasks: readonly Task[]): Task[] {
  const chave = (task: Task): string => String(task.dueDate?.value ?? "9999");
  return [...tasks].sort((a, b) => chave(a).localeCompare(chave(b)));
}

export function filaDoInicio(state: DataState, abertas: readonly Task[], agora: Date): ItemDaFila[] {
  const fuso = state.workspace.locale.timezone;
  const limiteDaSemana = diaCivilNoFuso(new Date(agora.getTime() + 7 * 86_400_000), fuso);
  const listadas = new Set<Id>();
  const tomar = (tasks: readonly Task[], condicao: (task: Task) => boolean): Task[] => {
    const grupo = porVencimento(tasks.filter((task) => !listadas.has(task.id) && condicao(task)));
    for (const task of grupo) listadas.add(task.id);
    return grupo;
  };
  const vencidas = tomar(abertas, (task) => isOverdue(state, task, agora));
  const emAndamento = tomar(abertas, (task) => statusCategory(state, task) === "emAndamento");
  const proximas = tomar(abertas, (task) => {
    const dia = diaDoVencimento(task, fuso);
    return dia !== null && dia <= limiteDaSemana && !isOverdue(state, task, agora);
  });
  const depois = tomar(abertas, () => true);
  return [
    ...vencidas.map((task) => ({ task, vencida: true })),
    ...[...emAndamento, ...proximas, ...depois].map((task) => ({ task, vencida: false })),
  ];
}
