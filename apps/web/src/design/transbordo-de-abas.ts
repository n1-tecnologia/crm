/**
 * QUANTAS ABAS CABEM: a conta pura do transbordo das `Abas` (o "Mais").
 *
 * Tudo cabe sem o "Mais": todas à vista. Senão, reserva o "Mais" e a ativa,
 * junta, na ordem, as que cabem até a PRIMEIRA que não cabe (um prefixo
 * contíguo: pular uma larga para encaixar uma estreita embaralharia a ordem
 * que a pessoa lê), e a ativa entra sempre, mesmo sem espaço. As outras vão
 * para o "Mais", na ordem. O componente só mede e chama.
 */

export interface PedidoDeTransbordo {
  /** A largura de cada aba, na ordem. */
  readonly larguras: readonly number[];
  readonly larguraDoMais: number;
  /** A largura da faixa (abas + "Mais"). */
  readonly disponivel: number;
  /** -1 se nenhuma. */
  readonly indiceAtiva: number;
}

export function abasQueCabem(p: PedidoDeTransbordo): { readonly visiveis: readonly number[]; readonly escondidas: readonly number[] } {
  const indices = p.larguras.map((_, i) => i);
  const total = p.larguras.reduce((soma, largura) => soma + largura, 0);
  if (total <= p.disponivel) return { visiveis: indices, escondidas: [] };

  const ativa = p.indiceAtiva >= 0 && p.indiceAtiva < p.larguras.length ? p.indiceAtiva : -1;
  const ficam = new Set<number>();
  let resta = p.disponivel - p.larguraDoMais;
  if (ativa >= 0) {
    ficam.add(ativa);
    resta -= p.larguras[ativa] ?? 0;
  }
  for (const i of indices) {
    if (i === ativa) continue;
    const largura = p.larguras[i] ?? 0;
    if (largura > resta) break;
    ficam.add(i);
    resta -= largura;
  }
  return { visiveis: indices.filter((i) => ficam.has(i)), escondidas: indices.filter((i) => !ficam.has(i)) };
}
