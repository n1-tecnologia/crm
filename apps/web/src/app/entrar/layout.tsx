import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MARCA } from "@/features/shell/titulo-da-aba";

/**
 * Terceira passada · P3-6 (U-063): o título da aba das telas de entrada. As páginas de `/entrar` são do navegador
 * ("use client") e não exportam `metadata`, e a aba ficava só com o "N1 Digital" da raiz, igual a todas as outras. Este
 * layout é um Server Component que só diz o título; o `/entrar/esqueci` tem o dele, e a nova senha diz o dela na
 * própria página. Sem desenho nenhum: a página é o que aparece.
 */
export const metadata: Metadata = {
  title: `Entrar · ${MARCA}`,
};

export default function EntrarLayout({ children }: { readonly children: ReactNode }) {
  return <>{children}</>;
}
