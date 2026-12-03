/**
 * A linha curta sob a barra quando há filtro ativo (Fase 10, 2.1.5):
 * «Mostrando 3 de 12 Tarefas.». O plural segue o total (Y); na lente
 * financeira o substantivo é «conta»/«contas», como o `meta` do cabeçalho.
 * Nada depois do ponto: a explicação de que o filtro vale em todas as
 * Visualizações saiu da tela.
 *
 * Segunda passada (G2): os números em pt-BR («1.234») e, numa Lista que lista
 * outra coisa (as Solicitações de pagamento, U-175), o substantivo dela.
 */

/** O substantivo da contagem, no singular e no plural ("solicitação", "solicitações"). */
export interface SubstantivoDaContagem {
  readonly um: string;
  readonly varios: string;
}

export function textoDaContagem(x: number, y: number, financeira: boolean, substantivo?: SubstantivoDaContagem): string {
  const nome = substantivo ?? (financeira ? { um: "conta", varios: "contas" } : { um: "Tarefa", varios: "Tarefas" });
  return `Mostrando ${x.toLocaleString("pt-BR")} de ${y.toLocaleString("pt-BR")} ${y === 1 ? nome.um : nome.varios}.`;
}

export function ContagemFiltrada({
  x,
  y,
  financeira,
  substantivo,
}: {
  readonly x: number;
  readonly y: number;
  readonly financeira: boolean;
  readonly substantivo?: SubstantivoDaContagem;
}) {
  return <p className="app-meta mb-3">{textoDaContagem(x, y, financeira, substantivo)}</p>;
}
