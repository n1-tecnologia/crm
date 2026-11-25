/**
 * O RECORTE DE MINHAS TAREFAS NO ENDEREÇO (`/estrutura/tarefas?recorte=`): quais
 * existem, em qual a tela abre e como o endereço se lê. Uma leitura só, para a
 * página e para a casca: sem `?recorte=`, ou com um desconhecido, a página abre
 * em "Abertas" (WP4, trabalho-27), e o painel e a barra global acendem "Minhas
 * Tarefas" pela MESMA conta (antes da fusão dos pacotes, o endereço sem
 * parâmetro mostrava Minhas Tarefas e não acendia nada no menu).
 *
 * Mora fora de `page.tsx` porque uma página do App Router só exporta o que o
 * Next conhece.
 */

export type Recorte = "abertas" | "vencidas" | "hoje" | "semana" | "minhas" | "todas";

/** O caminho de Minhas Tarefas, sem parâmetro. */
export const CAMINHO_DE_MINHAS_TAREFAS = "/estrutura/tarefas";

/** O nome do parâmetro que a Início, a barra global e o painel usam para abrir num recorte. */
export const PARAMETRO_DO_RECORTE = "recorte";

/** As abas, na ordem da tela. */
export const RECORTES: ReadonlyArray<{ readonly value: Recorte; readonly label: string }> = [
  { value: "abertas", label: "Abertas" },
  { value: "vencidas", label: "Vencidas" },
  { value: "hoje", label: "Hoje" },
  { value: "semana", label: "Esta semana" },
  { value: "minhas", label: "Atribuídas a mim" },
  { value: "todas", label: "Todas que eu vejo" },
];

/** A aba em que a tela abre: as abertas atribuídas a quem olha, vencidas primeiro. */
export const RECORTE_INICIAL: Recorte = "abertas";

/** O recorte que o endereço pede; sem pedido (ou um desconhecido), o inicial ("Abertas"). */
export function recorteDoEndereco(pedido: string | null): Recorte {
  return RECORTES.find((r) => r.value === pedido)?.value ?? RECORTE_INICIAL;
}
