/**
 * Fase 19 (19-05): um servidor falso de UM Documento, para testar a página e o autosave com o store de verdade.
 *
 * O servidor é o domínio de verdade: `gravar` roda `updateDoc` sobre o estado do servidor (a mesma operação que a api roda),
 * então a recusa por versão, o limite do corpo e o carimbo `updatedAt` são os reais. A diferença que volta traz o registro
 * do Doc E o do corpo, de propósito: a tela nunca pode guardar o corpo (D-19-03), e a defesa do store é o que o teste prova.
 * `fetchFalso` responde `GET /docs/:id/corpo` com o que o servidor tem agora.
 *
 * Só para teste (importa `vitest`).
 */

import type { ReactNode } from "react";
import { vi } from "vitest";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { createDoc, maiorIdDe, updateDoc, type UpdateDocInput } from "@n1/dominio/operations";
import { visibilidadePara } from "@n1/dominio/derive-visibilidade";
import { estruturaDoEstado, semInativos } from "@n1/dominio/fatias-do-estado";
import type { Diferenca, Ordens } from "@n1/dominio";
import type { Doc } from "@n1/dominio/types";
import { StoreProvider } from "@/dados/store";
import type { PedidoDeGravacao, RespostaDeGravacao, Transporte } from "@/dados/transporte";

export const MEMBRO = "mem_thiago";
export const OUTRO_MEMBRO = "mem_maryane";
export const ESPACO = "spc_com";
export const TITULO_DO_DOC = "Ata da reunião de planejamento";
export const REVISAO_INICIAL = 7;

export function criarServidorDeDoc(texto = "# Ata\n\nPauta do dia.") {
  const servidor = buildSeed();
  const criado = createDoc(servidor, MEMBRO, { title: TITULO_DO_DOC, parentType: "space", parentId: ESPACO });
  if (!criado.ok) throw new Error(criado.error);
  const docId = criado.value.id;
  servidor.corposDeDoc.push({ id: docId, text: texto });

  const noServidor = (): Doc => servidor.docs.find((d) => d.id === docId) as Doc;
  const placar = { revisao: REVISAO_INICIAL };
  const gravados: PedidoDeGravacao[] = [];
  /** Enquanto `gravacoes.segurando`, cada `gravar` espera `liberarGravacao()`, na ordem em que chegaram. */
  const gravacoes: { segurando: boolean; portas: Array<() => void> } = { segurando: false, portas: [] };
  /** `GET /docs/:id/corpo`: o status que responde e, se `porta`, só depois de `liberarLeitura()`. */
  const leitura: { status: 200 | 404 | 500; porta: Promise<void> | null; liberar: () => void; chamadas: number } = {
    status: 200,
    porta: null,
    liberar: () => undefined,
    chamadas: 0,
  };

  const estrutura = () => structuredClone(estruturaDoEstado(semInativos(visibilidadePara(servidor, MEMBRO).estado).estado, MEMBRO));

  function diferencaDoDoc(comCorpo: boolean): Diferenca {
    const indice = servidor.docs.findIndex((d) => d.id === docId);
    const corpo = servidor.corposDeDoc.find((c) => c.id === docId);
    return {
      gravados: [
        { colecao: "docs", id: docId, dados: structuredClone(noServidor()), ordem: indice },
        ...(comCorpo && corpo ? [{ colecao: "corposDeDoc", id: docId, dados: structuredClone(corpo), ordem: 0 }] : []),
      ],
      removidos: [],
    };
  }

  const gravar = vi.fn(async (pedido: PedidoDeGravacao): Promise<RespostaDeGravacao[]> => {
    if (gravacoes.segurando) await new Promise<void>((resolver) => gravacoes.portas.push(resolver));
    gravados.push(pedido);
    return pedido.chamadas.map((chamada): RespostaDeGravacao => {
      if (chamada.nome !== "updateDoc") throw new Error(`O servidor de teste só conhece updateDoc, veio ${chamada.nome}.`);
      const [id, entrada] = chamada.args as [string, UpdateDocInput];
      const antes = placar.revisao;
      const resultado = updateDoc(servidor, MEMBRO, id, entrada);
      if (!resultado.ok) return { tipo: "diferenca", resultado, diferenca: { gravados: [], removidos: [] }, revisao: antes, revisaoAnterior: antes };
      placar.revisao += 1;
      return { tipo: "diferenca", resultado: { ok: true, value: structuredClone(resultado.value) }, diferenca: diferencaDoDoc(true), revisao: placar.revisao, revisaoAnterior: antes };
    });
  });

  const transporte: Transporte = {
    gravar,
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    estrutura: vi.fn(async () => ({
      data: estrutura(),
      ordens: {} as Ordens,
      revisao: placar.revisao,
      sequencia: maiorIdDe(servidor),
      memberId: MEMBRO,
      fatiado: true as const,
    })),
  };

  const fetchFalso = vi.fn(async (url: string) => {
    const caminho = new URL(url).pathname;
    leitura.chamadas += 1;
    if (leitura.porta) await leitura.porta;
    if (caminho !== `/docs/${docId}/corpo` || leitura.status === 404) {
      return { ok: false, status: 404, json: async () => ({ ok: false, error: "Documento não encontrado.", codigo: "NAO_ENCONTRADO" }) } as Response;
    }
    if (leitura.status === 500) return { ok: false, status: 500, json: async () => ({ ok: false, error: "Falha no servidor." }) } as Response;
    const doc = noServidor();
    const corpo = servidor.corposDeDoc.find((c) => c.id === docId);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        revisao: placar.revisao,
        doc: { id: doc.id, updatedAt: doc.updatedAt, updatedByMemberId: doc.updatedByMemberId },
        texto: corpo?.text ?? "",
      }),
    } as Response;
  });

  const inicial = estrutura();

  function Raiz({ children }: { readonly children: ReactNode }) {
    return (
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider
          sessao={{ memberId: MEMBRO }}
          estadoInicial={{ data: inicial, revisao: REVISAO_INICIAL, ordens: {}, sequencia: maiorIdDe(servidor), fatiado: true }}
          transporte={transporte}
        >
          {children}
        </StoreProvider>
      </SWRConfig>
    );
  }

  return {
    docId,
    servidor,
    noServidor,
    gravar,
    gravados,
    transporte,
    fetchFalso,
    leitura,
    Raiz,
    /** Outra pessoa grava o corpo no servidor sem a tela saber (a revisão que a tela conhece não sobe). */
    outraPessoaGrava(novoTexto: string): void {
      const r = updateDoc(servidor, OUTRO_MEMBRO, docId, { body: novoTexto, baseUpdatedAt: noServidor().updatedAt });
      if (!r.ok) throw new Error(r.error);
    },
    segurarGravacoes(): void {
      gravacoes.segurando = true;
    },
    /** Libera a gravação mais antiga que está esperando. */
    liberarGravacao(): void {
      gravacoes.portas.shift()?.();
    },
    segurarLeitura(): void {
      leitura.porta = new Promise<void>((resolver) => {
        leitura.liberar = resolver;
      });
    },
    liberarLeitura: () => leitura.liberar(),
  };
}
