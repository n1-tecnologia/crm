/**
 * Segunda passada · G5 (U-228, U-262): o caminho de um Flow na lixeira até a
 * Lixeira do Espaço, que agora lista os Flows. O aviso "foi para a lixeira" e o
 * vazio da lista de Flows levam a ela já recortada pela família.
 *
 * A Lixeira (`app/(shell)/configuracoes/lixeira/page.tsx`) lê o mesmo parâmetro
 * e chama a família pelo mesmo nome: os dois lados importam daqui.
 */

/** O parâmetro que abre a Lixeira recortada por uma família (`?familia=Flow`). */
export const PARAMETRO_DA_FAMILIA = "familia";

/** A família do Flow na Lixeira: o texto da coluna "Família" e o valor do recorte. */
export const FAMILIA_DO_FLOW = "Flow";

/** A Lixeira do Espaço só com os Flows. */
export const LIXEIRA_DOS_FLOWS = `/configuracoes/lixeira?${PARAMETRO_DA_FAMILIA}=${encodeURIComponent(FAMILIA_DO_FLOW)}`;
