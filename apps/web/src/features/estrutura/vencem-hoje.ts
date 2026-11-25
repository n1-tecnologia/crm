/**
 * "HOJE" DE QUEM OLHA — uma derivação só, para a aba "Hoje" de Minhas Tarefas e o
 * atalho "Para hoje" do Início (WP4, trabalho-28): o contador de uma tela nunca
 * discorda do da outra, e o atalho leva ao recorte com o MESMO número.
 *
 * São as abertas de quem olha que vencem hoje, com ou sem hora, no fuso do Espaço
 * de Trabalho: as de hora primeiro, na ordem do relógio, e depois as do dia
 * inteiro. O `recortesDeTarefas.hoje` do domínio é só a agenda com hora, e
 * escondia a Tarefa que vence hoje sem horário marcado; até o domínio ganhar este
 * recorte, ele mora aqui, sobre os recortes de lá.
 */

import { diaCivilNoFuso, diaDoVencimento, type RecortesDeTarefas } from "@n1/dominio/recortes-de-tarefas";
import type { Task } from "@n1/dominio/types";

export function vencemHoje(recortes: RecortesDeTarefas, fuso: string, agora: Date): readonly Task[] {
  const hoje = diaCivilNoFuso(agora, fuso);
  const doDia = recortes.abertas.filter((task) => diaDoVencimento(task, fuso) === hoje);
  return [...doDia.filter((task) => task.dueDate?.form === "instant"), ...doDia.filter((task) => task.dueDate?.form !== "instant")];
}
