"use client";

/**
 * Fase 18 (D-18-12, OQ-1) — o teto de linhas que uma tabela grande DESENHA de
 * uma vez. O dono decidiu em 2026-11-27: no máximo 200 por grupo, com "Mostrar
 * mais". Só o desenho corta: filtro, busca, contagem, subtotal, agrupamento e
 * seleção em lote continuam sobre todas as Tarefas filtradas.
 *
 * Desfazer o teto é trocar `LINHAS_POR_VEZ` (um número muito alto mostra tudo).
 */

import { useState } from "react";

/** Quantas linhas um grupo desenha de uma vez, e quantas cada "Mostrar mais" soma. */
export const LINHAS_POR_VEZ = 200;

export interface LinhasPorVez {
  /** Quantas linhas desenhar agora: `min(total, 200 × partes)`. */
  readonly visiveis: number;
  /** Quantas ainda não foram desenhadas. */
  readonly restantes: number;
  /** Soma mais uma parte de `LINHAS_POR_VEZ` linhas. */
  readonly mostrarMais: () => void;
}

/**
 * `chave` identifica o que está sendo mostrado (o grupo, a Lista): ao mudar,
 * o que a pessoa já tinha expandido volta ao teto inicial. O estado guarda a
 * chave a que pertence, então a volta é calculada na leitura, sem efeito.
 */
export function useLinhasPorVez(total: number, chave: string): LinhasPorVez {
  const [estado, setEstado] = useState({ chave, partes: 1 });
  const partes = estado.chave === chave ? estado.partes : 1;
  const visiveis = Math.min(total, LINHAS_POR_VEZ * partes);
  return {
    visiveis,
    restantes: total - visiveis,
    mostrarMais: () =>
      setEstado((atual) => ({ chave, partes: (atual.chave === chave ? atual.partes : 1) + 1 })),
  };
}
