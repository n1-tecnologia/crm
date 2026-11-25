"use client";

/**
 * WP6a (U-130, U-262) — o valor de uma linha da ficha que NÃO se edita
 * (Pertencimento, Criador, Proveniência, No provedor…) é texto, não um botão
 * desligado: o botão parecia editável e somava paradas de Tab. Vai no
 * `controle` da `LinhaDeProp` (que o põe no lugar do valor, sem abrir nada); o
 * `px-1` soma ao do `controle` e alinha com o valor das linhas que editam.
 * `numero` é a contagem (Membros, Grupos vinculados): algarismos de largura fixa.
 */

import { TextoTruncado } from "@/features/shell/ui";

export function Leitura({ children, numero = false }: { readonly children: string; readonly numero?: boolean }) {
  return (
    <TextoTruncado className={numero ? "app-base app-numero min-w-0 flex-1 px-1" : "app-base min-w-0 flex-1 px-1"} style={{ color: "var(--texto)" }}>
      {children}
    </TextoTruncado>
  );
}
