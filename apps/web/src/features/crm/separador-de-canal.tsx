/**
 * O separador "via …" (Fase 8, D-13): a marca discreta de que a sequência de
 * Mensagens trocou de Canal. É a única marca de Canal na sequência — as bolhas
 * não levam selo. Cor só por tokens; componente de apresentação puro. O ícone é
 * o do Canal, num lugar só (`icone-do-canal.tsx`, WP3).
 */

import type { Canal } from "@n1/dominio/crm/canais";
import { textoDoSeparadorNasTabelas } from "@n1/dominio/crm/canais-de-resposta";
import { IconeDoCanal } from "@/features/crm/icone-do-canal";

export function SeparadorDeCanal({ canal }: { readonly canal: Pick<Canal, "nome" | "tipo" | "provedor"> }) {
  return (
    <div role="separator" className="app-meta flex items-center gap-2" style={{ color: "var(--texto-3)" }}>
      <span aria-hidden="true" className="h-px flex-1" style={{ background: "var(--linha)" }} />
      <span className="flex items-center gap-1.5">
        <IconeDoCanal tipo={canal.tipo} tamanho="xs" />
        {textoDoSeparadorNasTabelas(canal)}
      </span>
      <span aria-hidden="true" className="h-px flex-1" style={{ background: "var(--linha)" }} />
    </div>
  );
}
