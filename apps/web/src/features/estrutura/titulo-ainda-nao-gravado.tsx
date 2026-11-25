"use client";

/**
 * D-15 e Fechamento · Frente A (U-226) — o título da Tarefa que o servidor ainda não confirmou, na linha da tabela
 * da Lista. Sem situação, é o de sempre: "Salvando…", porque o pedido está a caminho (e, na criação que ficou sem
 * resposta, enquanto a releitura logo depois da falha não volta). Com a criação INCERTA (o pedido saiu e a resposta
 * não veio), a linha fica na Lista e diz isso à vista e ao leitor de tela: "Não confirmada" enquanto o store
 * confere, "Não gravada" quando uma releitura provou que ela não existe (o aviso da Lista tem "Tentar de novo" e
 * "Descartar"). Nos dois casos o título é só texto, como no "Salvando…": o id ainda não é o do servidor, e nada leva
 * a ele (D-15).
 *
 * Revisão do fechamento: a causa (por que a resposta não veio) mora no `title` do selo, e não em cada aviso da Lista,
 * onde se repetia; o texto não flexiona pelo título (o Tipo pode ser masculino, "Marco").
 */

import type { SituacaoDaNaoConfirmada } from "@/dados/store";
import { ConditionMarker } from "@/features/shell/ui";

const DO_TITULO = "app-md block min-w-0 truncate text-left";
const COR_DO_TITULO = { color: "var(--texto-4)" } as const;

/** A frase do transporte com o ponto final, para emendar a seguinte. */
function comPonto(frase: string): string {
  const limpa = frase.trim();
  return /[.!?…]$/.test(limpa) ? limpa : `${limpa}.`;
}

export function TituloAindaNaoGravado({
  titulo,
  situacao,
  causa,
}: {
  readonly titulo: string;
  readonly situacao: SituacaoDaNaoConfirmada | undefined;
  /** Por que a resposta não veio (a frase do transporte); vai ao `title` do selo "Não confirmada". */
  readonly causa?: string;
}) {
  if (situacao === undefined) {
    return (
      <span aria-busy="true" title="Salvando…" className={DO_TITULO} style={COR_DO_TITULO}>
        {titulo}
        <span className="sr-only"> (Salvando…)</span>
      </span>
    );
  }
  const naoGravada = situacao === "naoGravada";
  const porQue = causa !== undefined && causa.trim() !== "" ? comPonto(causa) : "A resposta do servidor não veio.";
  return (
    <>
      {/* Conferindo, a linha segue ocupada; não gravada, ela espera a pessoa (tentar de novo ou descartar). */}
      <span aria-busy={naoGravada ? undefined : true} className={DO_TITULO} style={COR_DO_TITULO}>
        {titulo}
      </span>
      <ConditionMarker
        tone={naoGravada ? "danger" : "warning"}
        title={
          naoGravada
            ? "O servidor não tem esta Tarefa: use “Tentar de novo” ou “Descartar”, no aviso da Lista."
            : `${porQue} A tela confere se esta Tarefa entrou na Lista.`
        }
      >
        {naoGravada ? "Não gravada" : "Não confirmada"}
      </ConditionMarker>
    </>
  );
}

/** O motivo dos controles desligados de uma linha cuja criação ficou incerta; `undefined` fora disso. */
export function motivoDaLinhaNaoConfirmada(situacao: SituacaoDaNaoConfirmada | undefined): string | undefined {
  if (situacao === undefined) return undefined;
  return situacao === "naoGravada"
    ? "Esta Tarefa não foi gravada: tente de novo ou descarte no aviso da Lista."
    : "O servidor ainda não confirmou esta Tarefa.";
}
