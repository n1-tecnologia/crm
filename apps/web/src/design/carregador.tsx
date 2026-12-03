import { cn } from "./cn";
import { MONOGRAMA } from "./marca";

/**
 * CARREGADOR — a espera no centro da tela.
 *
 * A área da tela fica no cinza chapado da página, opaca (nada da tela velha
 * nem do esqueleto aparece por baixo), e só o monograma da marca (a mesma
 * forma do Login e do trilho) fica no centro: pequeno, inteiro, no acento,
 * respirando de leve no tamanho. Sem aro, sem brilho, sem ícones trocando,
 * sem transparência e sem texto à vista: o rótulo fica para o leitor de tela,
 * dentro do `role=status`. Tudo CSS (`.carregador*` em componentes.css), sem
 * hooks nem store: o fallback do layout o renderiza no servidor.
 *
 * Onde entra: no carregamento duro (dentro da casca em silhueta), na espera
 * da hidratação (sobre o esqueleto da família) e numa navegação que passa da
 * carência (`tardio`: só aparece depois de `--dur-1`; cobre a área da tela,
 * não a barra global). Movimento reduzido: a marca fica parada.
 */
export function Carregador({
  rotulo = "Carregando…",
  tardio = false,
  className,
}: {
  readonly rotulo?: string;
  /** Espera a carência de `--dur-1` antes de aparecer: uma navegação curta nunca o mostra. */
  readonly tardio?: boolean;
  readonly className?: string;
}) {
  return (
    <div className={cn("carregador", className)} data-tardio={tardio ? "true" : undefined} role="status">
      <svg className="carregador-marca" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        {MONOGRAMA.map((d) => (
          <path key={d} d={d} fill="currentColor" />
        ))}
      </svg>
      <span className="sr-only">{rotulo}</span>
    </div>
  );
}
