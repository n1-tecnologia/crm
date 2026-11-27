/**
 * Fase 18 (D-18-01): a pré-carga da Lista do endereço.
 *
 * Quem abre o CRM direto numa Lista (`/estrutura/listas/<id>`, um favorito, um F5) pagaria duas esperas em
 * fila: a estrutura do Espaço e, só depois de ela chegar e a página montar, a fatia da Lista. O endereço já
 * diz qual é a Lista, então o `SessaoProvider` a pede ao mesmo tempo que a estrutura: a promessa fica guardada
 * aqui e o store a consome quando a página chama `carregarLista` (`consumirPreCarga`), em vez de pedir de novo.
 *
 * Só vale para o carregamento da página, e só no navegador: a primeira chamada decide; depois a navegação
 * dentro do app carrega as Listas pelo caminho normal (`useEstadoDaLista`). Sem React.
 *
 * Uma pré-carga que falhou (rede, 500, `falha`) não vale nada: `consumirPreCarga` a entrega como `undefined` e o
 * store pede a Lista de novo. Um `naoEncontrado` vale: é a resposta do servidor sobre aquela Lista.
 */

import type { Id } from "@n1/dominio/types";
import type { RespostaDeFatiaDeTarefas, Transporte } from "./transporte";

/** `/estrutura/listas/<id>` e o que vier depois (`/configuracoes` não é a Lista, ver abaixo). */
const LISTA_DO_ENDERECO = /^\/estrutura\/listas\/([^/]+)\/?$/;

const pedidas = new Map<Id, Promise<RespostaDeFatiaDeTarefas | undefined>>();
let jaDecidiu = false;

/**
 * Pede a fatia da Lista que o caminho nomeia, uma única vez por carregamento da página. Fora do navegador
 * (renderização no servidor) e fora de uma Lista não faz nada.
 */
export function preCarregarListaDoEndereco(transporte: Transporte, caminho?: string): void {
  if (jaDecidiu || !transporte.fatiaDaLista) return;
  const onde = caminho ?? (typeof window === "undefined" ? undefined : window.location.pathname);
  if (onde === undefined) return;
  jaDecidiu = true;
  const achou = LISTA_DO_ENDERECO.exec(onde);
  if (!achou?.[1]) return;
  const listId = decodeURIComponent(achou[1]);
  // A falha vira `undefined`: o store pede de novo, e a promessa nunca fica sem tratamento.
  pedidas.set(
    listId,
    transporte.fatiaDaLista(listId).then(
      (resposta) => (resposta.tipo === "falha" ? undefined : resposta),
      () => undefined,
    ),
  );
}

/** A pré-carga da Lista, uma vez: entrega a promessa guardada e a esquece. `undefined` quando não há. */
export function consumirPreCarga(listId: Id): Promise<RespostaDeFatiaDeTarefas | undefined> | undefined {
  const pedida = pedidas.get(listId);
  pedidas.delete(listId);
  return pedida;
}

/** Só para teste: volta ao estado de página recém-aberta. */
export function reiniciarPreCargaDaLista(): void {
  pedidas.clear();
  jaDecidiu = false;
}
