"use client";

/**
 * A barra de botões do editor do Documento (D-19-05): Título, Negrito, Itálico, Lista, Lista numerada e Link.
 *
 * Ela só avisa qual formato foi pedido (`onFormatar`); quem escreve no texto é `aplicarFormato`. O `mousedown` de cada
 * botão não faz nada por padrão, para o campo de texto não perder o foco nem a seleção (e o salvamento ao sair do
 * campo não disparar). A ordem dos botões é decisão de Discretion do 19-02.
 */

import { Bold, Heading, Italic, Link, List, ListOrdered, type LucideIcon } from "lucide-react";
import { Icone } from "@/features/shell/ui";
import type { FormatoDaBarra } from "./formatar";

const BOTOES: readonly { readonly formato: FormatoDaBarra; readonly rotulo: string; readonly icone: LucideIcon }[] = [
  { formato: "titulo", rotulo: "Título", icone: Heading },
  { formato: "negrito", rotulo: "Negrito", icone: Bold },
  { formato: "italico", rotulo: "Itálico", icone: Italic },
  { formato: "lista", rotulo: "Lista", icone: List },
  { formato: "listaNumerada", rotulo: "Lista numerada", icone: ListOrdered },
  { formato: "link", rotulo: "Link", icone: Link },
];

export function BarraDoEditor({
  onFormatar,
  desabilitada,
}: {
  readonly onFormatar: (formato: FormatoDaBarra) => void;
  readonly desabilitada?: boolean;
}) {
  return (
    <div role="toolbar" aria-label="Formatação" className="flex items-center gap-1">
      {BOTOES.map(({ formato, rotulo, icone }) => (
        <button
          key={formato}
          type="button"
          aria-label={rotulo}
          title={rotulo}
          disabled={desabilitada}
          className="btn-icone btn-icone-nu"
          onMouseDown={(evento) => evento.preventDefault()}
          onClick={() => onFormatar(formato)}
        >
          <Icone de={icone} tamanho="sm" />
        </button>
      ))}
    </div>
  );
}
