"use client";

/**
 * WP6a (U-130, U-233) — a Validação dos editores versionados (Automação,
 * Habilidade, Flow) numa peça só. Cada problema é uma frase, sem o código da
 * regra ("RN-AUT-07", "7.5.3") como rótulo, com o "Corrigir" de 32 px que leva
 * ao bloco (o "ir" de 7×16 px saiu). Um AVISO não impede publicar, mas fica à
 * vista antes do clique: a Automação sem nenhuma Ação que rode hoje, o Flow sem
 * Canal publicador.
 */

import { CircleAlert, TriangleAlert } from "lucide-react";
import { Button, contagem, Icone } from "@/features/shell/ui";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";

export interface ItemDaValidacao {
  readonly mensagem: string;
  /** "problema" impede publicar; "aviso" não impede, mas a pessoa precisa saber. */
  readonly tipo: "problema" | "aviso";
  /** Leva ao bloco do problema; sem ele, a linha é só a frase. */
  readonly corrigir?: () => void;
  /** O nome do "Corrigir", para o leitor de tela distinguir as linhas ("Corrigir: Gatilho"). */
  readonly onde?: string;
}

/**
 * Terceira passada · P3-9 (U-233): a manchete só fica verde quando não há item nenhum (nem aviso) e quem chama não
 * pede o tom neutro (`neutra`: a Automação fora de uso, que não publica). Com um aviso logo embaixo, o verde de "tudo
 * certo" desmentia o aviso; nos outros casos ela vai no cinza das linhas.
 */
export function ListaDeProblemas({
  itens,
  semProblema,
  neutra = false,
}: {
  readonly itens: readonly ItemDaValidacao[];
  readonly semProblema: string;
  readonly neutra?: boolean;
}) {
  const problemas = itens.filter((i) => i.tipo === "problema").length;
  const verde = itens.length === 0 && !neutra;
  return (
    <div className="grid gap-2">
      {problemas === 0 ? (
        <p className="app-sm" style={{ color: verde ? "var(--sucesso)" : "var(--texto-2)" }}>
          {semProblema}
        </p>
      ) : null}
      {itens.length > 0 ? (
        <ol className="grid gap-2">
          {itens.map((item, i) => (
            <li key={i} className="app-sm flex items-start gap-2" style={{ color: "var(--texto-2)" }}>
              <span className="mt-0.5 shrink-0" style={{ color: item.tipo === "problema" ? "var(--erro)" : "var(--aviso)" }}>
                <Icone de={item.tipo === "problema" ? CircleAlert : TriangleAlert} tamanho="xs" />
                <span className="sr-only">{item.tipo === "problema" ? "Problema:" : "Aviso:"}</span>
              </span>
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{semCodigoDeRegra(item.mensagem)}</span>
              {item.corrigir ? (
                <span className="-my-1 shrink-0">
                  <Button size="sm" variant="ghost" onClick={item.corrigir}>
                    {item.onde ? <span className="sr-only">Corrigir: {item.onde}</span> : null}
                    <span aria-hidden={item.onde ? true : undefined}>Corrigir</span>
                  </Button>
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** "2 problemas" para a recusa e a dica do contador: nunca "2" solto (Frente D3: o número em pt-BR, pela contagem da Base). */
export const contarProblemas = (n: number): string => contagem(n, "problema", "problemas");
