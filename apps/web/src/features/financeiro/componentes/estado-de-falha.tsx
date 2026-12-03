"use client";

/**
 * O terceiro estado (D4-15) — o que não existe hoje no painel antigo, que
 * cai silenciosamente em lista vazia quando o `automation/` recusa. Ecoa
 * deliberadamente a voz do card "Servidor indisponível" de
 * `app/(shell)/layout.tsx`: mesma frase, escopo menor (uma leitura, não o
 * app inteiro).
 *
 * `EstadoDeFalha` e `EmptyState` NUNCA aparecem juntos: ou a leitura falhou
 * (este componente) ou ela respondeu e a lista está mesmo vazia
 * (`EmptyState`) — `MolduraDeLeitura` é o único lugar que escolhe entre os
 * dois, e escolhe sempre um só.
 *
 * Pente fino de 2026-11-24 (U-186, U-187): a frase é de quem usa o Financeiro
 * (sem "backend", sem travessão) e diz o motivo que a leitura devolveu. A
 * leitura que não está configurada (503) e a que o serviço recusou (4xx) não
 * oferecem "Tentar de novo": tentar nunca resolveria. E tentar de novo mostra que
 * está tentando (o botão fica "Tentando de novo…" até a resposta) e, se falhar
 * outra vez, a hora da tentativa, para o clique nunca parecer sem efeito.
 *
 * Sem `status` não houve resposta, e quem não a recebeu foi o SERVIDOR do Next:
 * `lerDoFinanceiro` é server-only, o fetch sai dele para a api. A internet de
 * quem lê está boa (a página chegou), então a frase não manda conferi-la.
 */

import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Icone, Painel } from "@/features/shell/ui";

/** O que a leitura devolveu ao falhar (`Leitura` do tipo `indisponivel`). */
export interface MotivoDaFalha {
  readonly erro?: string;
  readonly status?: number;
}

/** A frase da falha e se tentar de novo pode resolver. */
export function fraseDaFalha({ erro, status }: MotivoDaFalha): { readonly texto: string; readonly detalhe?: string; readonly tentavel: boolean } {
  if (status === 503 && /não está configurad/i.test(erro ?? "")) {
    return {
      texto: "A leitura do Financeiro não está configurada neste ambiente. Tentar de novo não resolve: avise o time técnico.",
      tentavel: false,
    };
  }
  if (status === undefined) {
    return {
      texto: "O serviço do Financeiro não respondeu: a conexão do servidor com ele caiu ou demorou demais. Tente de novo em instantes; se continuar, avise o time técnico.",
      ...(erro ? { detalhe: `Motivo: ${erro}` } : {}),
      tentavel: true,
    };
  }
  if (status === 502 || status === 504) {
    return { texto: "O serviço do Financeiro não respondeu. Pode ser uma instabilidade passageira: tente de novo em instantes.", tentavel: true };
  }
  if (status >= 400 && status < 500) {
    // 400 de um filtro que a api não aceita (uma ?empresa= que não existe), por exemplo: repetir dá o mesmo.
    return {
      texto: "O serviço do Financeiro recusou esta leitura, e tentar de novo não muda a resposta. Confira os filtros da tela; se estiverem certos, avise o time técnico.",
      ...(erro ? { detalhe: `Resposta: ${erro}` } : {}),
      tentavel: false,
    };
  }
  return {
    texto: "O serviço do Financeiro respondeu com erro. Tente de novo; se continuar, avise o time técnico.",
    ...(erro ? { detalhe: `Resposta: ${erro}` } : {}),
    tentavel: true,
  };
}

const HORA = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function EstadoDeFalha({
  motivo = {},
  aoTentarDeNovo,
  tentando = false,
  ultimaTentativa,
}: {
  readonly motivo?: MotivoDaFalha;
  readonly aoTentarDeNovo: () => void;
  readonly tentando?: boolean;
  /** Quando a pessoa tentou de novo pela última vez (e ainda falhou). */
  readonly ultimaTentativa?: Date | null;
}) {
  const { texto, detalhe, tentavel } = fraseDaFalha(motivo);
  return (
    <Painel solido className="flex flex-col items-center gap-3 p-8 text-center">
      <Icone de={AlertTriangle} tamanho="lg" style={{ color: "var(--erro)" }} />
      <p className="app-md" style={{ color: "var(--texto)" }}>
        Não foi possível carregar o Financeiro agora.
      </p>
      <p className="app-base" style={{ maxWidth: "32rem", color: "var(--texto-3)" }}>
        {texto}
      </p>
      {detalhe ? (
        <p className="app-meta" style={{ maxWidth: "32rem" }}>
          {detalhe}
        </p>
      ) : null}
      {tentavel ? (
        <Button variant="secondary" onClick={aoTentarDeNovo} carregando={tentando} disabledReason="Tentando de novo…">
          {tentando ? "Tentando de novo…" : "Tentar de novo"}
        </Button>
      ) : null}
      {/* A tentativa pode ter tido resposta (um 500 com a frase da api): "sem resposta" desmentiria o detalhe acima. */}
      {!tentando && ultimaTentativa ? (
        <p role="status" className="app-meta app-numero">
          A tentativa das {HORA.format(ultimaTentativa)} também falhou.
        </p>
      ) : null}
    </Painel>
  );
}

/**
 * `MolduraDeLeitura` (Server Component) não pode passar `aoTentarDeNovo` como
 * prop de `EstadoDeFalha`: funções não atravessam o limite servidor/cliente
 * (só Server Actions atravessam, e `router.refresh()` não é uma). Este
 * wrapper client resolve `useRouter()` aqui dentro e repassa para
 * `EstadoDeFalha` como uma chamada cliente→cliente comum — a moldura só
 * renderiza `<TentarDeNovo />` com o motivo, que é dado e atravessa.
 *
 * `router.refresh()` dentro de uma transição: `tentando` fica verdadeiro até a
 * leitura nova chegar. Se ela também falhar, este componente continua montado
 * (a mesma posição na árvore) e mostra a hora da tentativa.
 */
export function TentarDeNovo({ erro, status }: MotivoDaFalha) {
  const router = useRouter();
  const [tentando, iniciar] = useTransition();
  const [ultimaTentativa, setUltimaTentativa] = useState<Date | null>(null);
  return (
    <EstadoDeFalha
      motivo={{ ...(erro !== undefined ? { erro } : {}), ...(status !== undefined ? { status } : {}) }}
      tentando={tentando}
      ultimaTentativa={ultimaTentativa}
      aoTentarDeNovo={() => {
        setUltimaTentativa(new Date());
        iniciar(() => router.refresh());
      }}
    />
  );
}
