/**
 * Os MOTIVOS DA CONTA que a ficha e o popup dividem (Terceira passada · P3-5, U-177).
 *
 * `MOTIVO_DA_CONTA_NA_LIXEIRA` morava em `conta-drawer.tsx`, que importa a ficha (`tarefa-completa.tsx`): a ficha não o
 * podia importar de volta, e o seletor de Status dela dizia "Esta Tarefa está na lixeira…" numa conta. Aqui, num módulo
 * sem React e sem import, os dois lados o leem; `conta-drawer.tsx` o reexporta (os testes o importam de lá). O motivo da
 * conta ARQUIVADA continua em `lens.ts`, ao lado das regras da lente que o usam.
 */

/**
 * A conta na lixeira não muda de Status, e o motivo diz a lixeira, não o arquivamento: a faixa da ficha logo acima diz
 * "Esta Tarefa está na lixeira…", e as duas frases não podem se contradizer. Diferente da arquivada, há volta
 * (Restaurar), e o motivo a aponta.
 */
export const MOTIVO_DA_CONTA_NA_LIXEIRA = "Esta conta está na lixeira e é somente leitura: restaure-a para mudar o Status.";
