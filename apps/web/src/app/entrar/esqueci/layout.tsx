import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MARCA } from "@/features/shell/titulo-da-aba";

/**
 * Terceira passada · P3-6 (U-063): o título da aba do "Esqueci a senha". A página é do navegador ("use client") e não
 * exporta `metadata`; sem este layout, valia o "Entrar · N1 Digital" do layout de `/entrar`. Só o título, sem desenho.
 */
export const metadata: Metadata = {
  title: `Esqueci a senha · ${MARCA}`,
};

export default function EsqueciLayout({ children }: { readonly children: ReactNode }) {
  return <>{children}</>;
}
