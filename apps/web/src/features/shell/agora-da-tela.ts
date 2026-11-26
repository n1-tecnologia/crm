"use client";

/**
 * O RELÓGIO DA TELA (Terceira passada · P3-2, r2-trabalho-1-1-01): um "agora" só
 * para quem conta pelo dia (vencida, hoje, "atualizado às").
 *
 * Antes havia quatro relógios para a mesma conta. A barra global e as
 * notificações fixavam o agora na montagem da casca, que nunca remonta; o Resumo
 * do Início conferia o dele a cada minuto; o robô contava com `new Date()` na hora
 * da pergunta. Com a aba aberta de um dia para o outro, o selo de Minhas Tarefas,
 * o sino e a resposta "O que espera por mim?" ficavam no dia anterior (87),
 * enquanto o card Vencidas e a outra resposta já estavam no dia novo (104).
 *
 * Agora todos leem o MESMO instante, guardado no módulo, que se renova na virada
 * de cada minuto (um `setTimeout` alinhado ao minuto do relógio e reagendado a
 * cada volta). A volta à aba (`visibilitychange`) e o foco da janela renovam só
 * quando o minuto já virou, e reagendam a virada: o timer atrasa com a aba
 * escondida e para com a máquina dormindo. No mesmo minuto não renovam, porque a
 * conta é por minuto e nada que a tela mostra mudaria: cada alt+tab redesenharia
 * a casca inteira (a barra, o painel com a árvore) e a tela aberta que lê o
 * relógio. O timer e os ouvintes só existem enquanto há quem leia.
 *
 * O módulo sobrevive entre uma casca e outra (e entre os testes de um arquivo),
 * então o instante guardado pode ser de horas atrás: sem ninguém inscrito, a
 * leitura o renova (o primeiro desenho já sai com o agora, e a inscrição não
 * redesenha a casca inteira só para trocar o relógio), e a primeira inscrição o
 * renova se o minuto virou entre o desenho e ela.
 *
 * O instantâneo do servidor é o mesmo instante: nada que dependa de hoje sai
 * antes da hidratação (a casca e o Início já garantem isso), então o HTML não
 * diverge.
 */

import { useSyncExternalStore } from "react";

/** De quanto em quanto o relógio da tela vira (ms): um minuto do relógio. */
const MINUTO = 60_000;
/** O minuto do relógio de um instante (o número de minutos desde a época). */
const minutoDe = (ms: number): number => Math.floor(ms / MINUTO);
/**
 * Sem ninguém inscrito, por quanto tempo (ms) a leitura devolve o mesmo instante: o React lê o instantâneo duas
 * vezes seguidas e quer o mesmo objeto, e os leitores de um mesmo desenho leem o mesmo agora.
 */
const LEITURA_ESTAVEL = 1_000;

let instante = new Date();
let virada: ReturnType<typeof setTimeout> | null = null;
const inscritos = new Set<() => void>();

/** O instante passa a ser agora, e quem lê redesenha. */
function renovar(): void {
  instante = new Date();
  for (const avisar of inscritos) avisar();
}

/** A próxima virada do minuto do relógio: renova e agenda a seguinte. */
function agendarVirada(): void {
  if (virada !== null) clearTimeout(virada);
  virada = setTimeout(() => {
    virada = null;
    renovar();
    agendarVirada();
  }, MINUTO - (Date.now() % MINUTO));
}

/**
 * A volta à aba e o foco da janela: renovam (e reagendam a virada, que pode ter atrasado) só se o minuto do relógio
 * virou desde o instante guardado. No mesmo minuto, quem lê não redesenha.
 */
function renovarSeOMinutoVirou(): void {
  if (minutoDe(Date.now()) === minutoDe(instante.getTime())) return;
  renovar();
  agendarVirada();
}

/** A aba que volta à vista renova o instante se o minuto virou; a que sai, não. */
function aoMudarVisibilidade(): void {
  if (document.visibilityState === "visible") renovarSeOMinutoVirou();
}

function inscrever(avisar: () => void): () => void {
  inscritos.add(avisar);
  if (inscritos.size === 1) {
    // O primeiro inscrito. O desenho já leu o agora (`lerInstante`); se o minuto virou entre o desenho e a inscrição,
    // renova: o React confere o instantâneo logo depois de inscrever e redesenha quem leu o antigo.
    if (minutoDe(Date.now()) !== minutoDe(instante.getTime())) instante = new Date();
    agendarVirada();
    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    window.addEventListener("focus", renovarSeOMinutoVirou);
  }
  return () => {
    inscritos.delete(avisar);
    if (inscritos.size > 0) return;
    if (virada !== null) {
      clearTimeout(virada);
      virada = null;
    }
    document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    window.removeEventListener("focus", renovarSeOMinutoVirou);
  };
}

/**
 * O instante para o desenho. Com alguém inscrito, o guardado (quem o renova é a virada do minuto, e a aba e o foco
 * quando ela atrasou). Sem ninguém, o guardado pode ser velho: a leitura o renova, no máximo uma vez por
 * `LEITURA_ESTAVEL`.
 */
function lerInstante(): Date {
  if (inscritos.size === 0 && Math.abs(Date.now() - instante.getTime()) >= LEITURA_ESTAVEL) instante = new Date();
  return instante;
}

/**
 * O agora da tela: o mesmo `Date` para a barra global, o painel, as
 * notificações, o Resumo do Início, o robô e Minhas Tarefas. Muda na virada do
 * minuto (e na volta à aba e no foco da janela, se ela atrasou); dentro do mesmo
 * minuto, é o mesmo objeto (quem o usa numa chave não pede de novo).
 */
export function useAgoraDaTela(): Date {
  return useSyncExternalStore(inscrever, lerInstante, lerInstante);
}
