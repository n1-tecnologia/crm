"use client";

/**
 * WP2 — "SERVIDOR INDISPONÍVEL", o que o `layout.tsx` do grupo `(shell)` mostra
 * quando `GET /estado` não responde.
 *
 * Antes o único botão era "Sair", e o texto pedia para tentar de novo sem um
 * jeito de tentar: quem obedecia ao único botão encerrava a sessão (em todos os
 * aparelhos) por uma falha passageira. A auditoria achou isso em quatro frentes.
 * Agora a ação principal é "Tentar de novo": recarrega a página, e o servidor
 * do Next pede o estado à api outra vez. Enquanto a página recarrega o botão
 * gira (`aria-busy`, "Tentando…" na descrição) e não aceita outro clique; o
 * rótulo fica, para a largura não mudar. "Sair da conta" continua possível,
 * mas discreto, com cara de link, longe do caminho de quem só quer tentar.
 *
 * Terceira passada · P3-2 (U-063): o grupo `(shell)` não tem título no metadata
 * (o da aba é da casca), e esta tela sobe sem a casca: ela traz o `<title>` dela.
 */

import { useState } from "react";
import { RotateCw } from "lucide-react";
import { MARCA } from "./titulo-da-aba";
import { Button, Icone, Painel } from "./ui";

/** O título da aba desta tela. */
export const TITULO_DO_SERVIDOR_INDISPONIVEL = `Servidor indisponível · ${MARCA}`;

/** Recarrega a página inteira: o layout da casca roda de novo no servidor e relê `GET /estado`. */
function recarregar(): void {
  window.location.reload();
}

export function ServidorIndisponivel({ aoTentar = recarregar }: { readonly aoTentar?: () => void }) {
  const [tentando, setTentando] = useState(false);
  return (
    <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
      <title>{TITULO_DO_SERVIDOR_INDISPONIVEL}</title>
      <Painel solido className="w-full max-w-md p-6">
        <h1 className="ed-titulo">Servidor indisponível</h1>
        <p className="app-base mt-2" style={{ color: "var(--texto-2)" }}>
          A interface não conseguiu falar com o servidor da plataforma. Costuma ser passageiro: tente de novo em instantes.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="primary"
            icon={<Icone de={RotateCw} />}
            carregando={tentando}
            {...(tentando ? { disabledReason: "Tentando…" } : {})}
            onClick={() => {
              setTentando(true);
              aoTentar();
            }}
          >
            Tentar de novo
          </Button>
          {/* Sair é POST (encerra a sessão): o formulário de sempre, vestido de link. */}
          <form action="/sair" method="post">
            <Button type="submit" variant="link">
              Sair da conta
            </Button>
          </form>
        </div>
      </Painel>
    </main>
  );
}
