"use client";

/**
 * Fase 18 (D-18-09): arquivados e lixeira sob demanda.
 *
 * A carga normal do Espaço (`GET /estado`) deixou de trazer o que está arquivado ou na lixeira. Quem precisa
 * disso — a Lixeira, o "Mostrar arquivados" da barra lateral, o "Mostrar arquivadas" da Lista — liga este hook:
 * ao ligar, ele pede a parte ao servidor (`GET /estado/inativos`) e a fatia entra no estado confirmado pelo
 * store; ao desligar ou desmontar, solta o pedido, e a re-hidratação deixa de repedir a parte.
 *
 * `carregando` é verdadeiro desde o primeiro render com `ligado` (o servidor ainda não respondeu), então a tela
 * pode mostrar o esqueleto sem piscar o estado vazio. Com o transporte em memória (rotas públicas, sem
 * `inativos`) o pedido resolve na hora e nada muda.
 */

import { useEffect, useState } from "react";
import type { ParteInativa } from "@n1/dominio/fatias-do-estado";
import { useAcoesDeInativos } from "./store";

export interface SituacaoDosInativos {
  /** O servidor ainda não respondeu a parte pedida. */
  readonly carregando: boolean;
  /** A frase do erro quando o servidor não respondeu; `null` quando deu certo ou ainda não terminou. */
  readonly erro: string | null;
}

interface Concluido {
  readonly chave: string;
  readonly erro: string | null;
}

export function useInativos(parte: ParteInativa, lista: string | undefined, ligado: boolean): SituacaoDosInativos {
  const { carregarInativos, observarInativos } = useAcoesDeInativos();
  const chave = `${parte}:${lista ?? ""}`;
  // `carregando` é derivado: ligado e ainda sem desfecho para ESTA chave. Nada é gravado de forma síncrona no efeito.
  const [concluido, setConcluido] = useState<Concluido | null>(null);

  useEffect(() => {
    if (!ligado) return;
    let vivo = true;
    const soltar = observarInativos(parte, lista);
    carregarInativos(parte, lista).then(
      () => {
        if (vivo) setConcluido({ chave, erro: null });
      },
      (erro: unknown) => {
        if (vivo) setConcluido({ chave, erro: erro instanceof Error ? erro.message : "Não foi possível ler os arquivados." });
      },
    );
    return () => {
      vivo = false;
      soltar();
    };
  }, [ligado, parte, lista, chave, carregarInativos, observarInativos]);

  if (!ligado) return { carregando: false, erro: null };
  if (concluido?.chave !== chave) return { carregando: true, erro: null };
  return { carregando: false, erro: concluido.erro };
}
