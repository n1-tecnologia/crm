"use client";

/**
 * D-19-12 — o que as páginas do Espaço, da Pasta e da Subpasta mostram na seção «Documentos»: a lista do pai e a linha de
 * cada um, no mesmo traço das linhas de Lista (`item-solto`). Ficam num arquivo só para as duas páginas não divergirem.
 */

import Link from "next/link";
import { FileText } from "lucide-react";
import { docsOrdenados, effectiveLifecycleOfDoc, memberReachesDoc } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Doc, Id } from "@n1/dominio/types";
import { useFormat } from "@/features/shell/use-format";
import { Icone, StateSeal } from "@/features/shell/ui";

/**
 * Os Documentos de um pai, na ordem gravada (D-19-10), sem os da lixeira e só os que o Membro alcança — a segunda barreira
 * depois do recorte do servidor. `docs` ausente (web nova contra uma api sem a coleção) é lista vazia (A9).
 */
export function documentosDoPai(estado: DataState, memberId: Id, pai: { readonly type: "space" | "folder"; readonly id: Id }): Doc[] {
  if (!estado.docs) return [];
  return docsOrdenados(estado, pai).filter(
    (doc) => effectiveLifecycleOfDoc(estado, doc.id) !== "naLixeira" && memberReachesDoc(estado, memberId, doc.id),
  );
}

export function LinhaDeDocumento({ estado, doc }: { readonly estado: DataState; readonly doc: Doc }) {
  const fmt = useFormat();
  const efetivo = effectiveLifecycleOfDoc(estado, doc.id);
  return (
    <li>
      <Link href={`/estrutura/documentos/${doc.id}`} className="item-solto" data-atenuado={efetivo !== "ativo" ? "true" : undefined}>
        <Icone de={FileText} tamanho="sm" style={{ color: "var(--texto-4)" }} />
        <span className="min-w-0 flex-1">
          <span className="app-md block min-w-0 truncate" title={doc.title} style={{ color: "var(--texto)" }}>
            {doc.title}
          </span>
          <span className="app-meta app-numero block">Atualizado em {fmt.instant(doc.updatedAt)}</span>
        </span>
        {efetivo !== "ativo" ? <StateSeal state={efetivo} genero="masculino" /> : null}
      </Link>
    </li>
  );
}
