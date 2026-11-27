"use client";

import { use } from "react";
import { PaginaDoDocumento } from "@/features/documento/pagina-do-documento";

/** D-19-12 — a página do Documento: o caminho, o título e o corpo para escrever e ler. */
export default function DocumentoPage({
  params,
}: {
  params: Promise<{ documento: string }>;
}) {
  const { documento } = use(params);
  return <PaginaDoDocumento docId={documento} />;
}
