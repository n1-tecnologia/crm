"use client";

/**
 * WP6a — a chave de um recorte da lista ("Mostrar arquivados (3)", "Mostrar os da
 * lixeira (1)"): o `Toggle` do sistema com o rótulo e a contagem, o mesmo desenho
 * da grade de Personalizar. As Ferramentas usavam a caixa nativa do navegador, sem
 * contagem, para o mesmo filtro.
 */

import { useId } from "react";
import { Toggle } from "@/features/shell/ui";

export function ChaveDeFiltro({ rotulo, ligada, aoMudar }: { readonly rotulo: string; readonly ligada: boolean; readonly aoMudar: (ligada: boolean) => void }) {
  const id = useId();
  return (
    <span className="flex items-center gap-2">
      <Toggle checked={ligada} onChange={aoMudar} labelledBy={id} />
      <span id={id} className="app-sm" style={{ color: "var(--texto-2)" }}>
        {rotulo}
      </span>
    </span>
  );
}
