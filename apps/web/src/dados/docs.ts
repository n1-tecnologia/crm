"use client";

/**
 * Fase 19 (D-19-03, D-19-06, D-19-07): a leitura e a gravação do CORPO de um Documento.
 *
 * O corpo nunca está no estado da tela: ele sai por `GET /docs/:docId/corpo` (uma leitura por id) e volta por
 * `POST /operacoes/updateDoc`. Duas peças:
 *
 *   - `useCorpoDoDoc`: a leitura. A chave do SWR é `[caminho, docId]`, SEM a revisão do servidor e sem o dado da chave
 *     anterior: se a revisão entrasse na chave, a gravação de QUALQUER pessoa releria o corpo por baixo de quem está
 *     digitando e apagaria o rascunho (Anti-Pattern da pesquisa). O editor é montado com `key` pelo Doc, então o texto
 *     lido vale só para a abertura; uma releitura é um gesto explícito ("Recarregar").
 *   - `useAutosaveDoDoc`: a gravação. Espera 2 s depois da última tecla, grava ao sair do campo, ao desmontar e ao fechar
 *     a aba, e mantém UMA gravação em voo (Pitfall 6): enquanto uma não volta, as mudanças só marcam que há outra a fazer,
 *     e a próxima sai com o texto mais novo e com a versão que a primeira confirmou. A versão-base é a que veio da ROTA
 *     (Pitfall 5): o `updatedAt` do estado da tela pode estar atrasado em relação ao corpo que a pessoa está vendo, e usá-lo
 *     faria a gravação sobrescrever uma alteração alheia sem o servidor perceber. Recusada por versão, a tela guarda o
 *     rascunho e avisa (D-19-07); nunca regrava sozinha depois de um conflito. Se a pessoa sai da página com o texto
 *     parado em `erro` ou `conflito`, o rascunho vai para o `sessionStorage` (por Membro e por Documento) e volta, com
 *     aviso, na próxima abertura (WR-03); a tela nunca o aplica sozinha.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { FRASE_DE_CONFLITO_DO_DOC, updateDoc } from "@n1/dominio/operations";
import type { Doc, Id } from "@n1/dominio/types";
import { chamarCrm, ErroDeApi } from "./crm/cliente-crm";
import { useData, useRunConfirmado, useSession } from "./store";

/** Espera depois da última tecla antes de gravar (D-19-06). */
export const ESPERA_DO_AUTOSAVE_MS = 2000;
/** Quantas vezes se reagenda uma gravação recusada porque o estado da tela ainda não alcançou a versão da rota. */
export const TENTATIVAS_COM_ESTADO_ATRASADO = 3;

export const caminhoDoCorpo = (docId: Id): string => `/docs/${encodeURIComponent(docId)}/corpo`;

interface RespostaDoCorpo {
  readonly ok: true;
  readonly revisao: number;
  readonly doc: { readonly id: Id; readonly updatedAt: string; readonly updatedByMemberId: Id };
  readonly texto: string;
}

export interface CorpoLido {
  readonly texto: string;
  /** A versão do corpo que o editor tem; vira o `baseUpdatedAt` da primeira gravação. */
  readonly updatedAt: string;
  readonly updatedByMemberId: Id;
}

export interface CorpoDoDoc {
  /** `undefined` enquanto a leitura não chegou (ou falhou). */
  readonly corpo: CorpoLido | undefined;
  readonly naoEncontrado: boolean;
  readonly erro: string | null;
  /** Relê o corpo (gesto explícito: o editor remonta com o texto novo). */
  readonly recarregar: () => Promise<unknown>;
}

/** Recusa 4xx não melhora ao repetir: só rede e 5xx tentam de novo. */
function valeRepetir(erro: Error): boolean {
  return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500;
}

/**
 * O corpo do Documento por id. Não relê sozinho (nem ao voltar o foco, nem ao reconectar, nem por revisão) e não guarda o
 * dado da chave anterior. A leitura guardada de uma visita anterior NUNCA é entregue: ela trairia a versão-base (o texto
 * voltaria sem o que a pessoa gravou), então a abertura sempre confirma na rede e `corpo` só aparece com a resposta fresca.
 */
export function useCorpoDoDoc(docId: Id): CorpoDoDoc {
  const { data, error, isValidating, mutate } = useSWR<RespostaDoCorpo, Error, readonly [string, Id]>(
    [caminhoDoCorpo(docId), docId],
    ([caminho]) => chamarCrm<RespostaDoCorpo>(caminho),
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
      revalidateOnMount: true,
      dedupingInterval: 0,
      shouldRetryOnError: valeRepetir,
    },
  );
  const naoEncontrado = error instanceof ErroDeApi && error.status === 404;
  const corpo: CorpoLido | undefined =
    data && !isValidating && !error ? { texto: data.texto, updatedAt: data.doc.updatedAt, updatedByMemberId: data.doc.updatedByMemberId } : undefined;
  return {
    corpo,
    naoEncontrado,
    erro: error && !naoEncontrado ? error.message : null,
    recarregar: () => mutate(),
  };
}

/** O rascunho que sobrou de uma saída com o texto sem gravar: vale só se a versão-base ainda for a do servidor. */
export interface RascunhoRecuperado {
  readonly texto: string;
  /** `true` quando o Documento no servidor ainda está na versão em que o rascunho nasceu; senão só se copia. */
  readonly aplicavel: boolean;
}

interface RascunhoGuardado {
  readonly texto: string;
  readonly baseUpdatedAt: string;
}

const chaveDoRascunho = (memberId: Id, docId: Id): string => `n1:doc-rascunho:${memberId}:${docId}`;

/** A página tem de funcionar sem armazenamento (modo privado, quota, política): nada aqui lança. */
function lerRascunho(memberId: Id, docId: Id): RascunhoGuardado | null {
  try {
    if (typeof window === "undefined") return null;
    const bruto = window.sessionStorage.getItem(chaveDoRascunho(memberId, docId));
    if (bruto === null) return null;
    const dado: unknown = JSON.parse(bruto);
    if (typeof dado !== "object" || dado === null) return null;
    const { texto, baseUpdatedAt } = dado as Record<string, unknown>;
    return typeof texto === "string" && typeof baseUpdatedAt === "string" ? { texto, baseUpdatedAt } : null;
  } catch {
    return null;
  }
}

function guardarRascunho(memberId: Id, docId: Id, rascunho: RascunhoGuardado): void {
  try {
    window.sessionStorage.setItem(chaveDoRascunho(memberId, docId), JSON.stringify(rascunho));
  } catch {
    // sem armazenamento: o aviso do navegador ao fechar a aba continua valendo.
  }
}

function apagarRascunho(memberId: Id, docId: Id): void {
  try {
    window.sessionStorage.removeItem(chaveDoRascunho(memberId, docId));
  } catch {
    // idem.
  }
}

export type SituacaoDoSalvamento = "salvo" | "alterado" | "salvando" | "conflito" | "erro";

export interface SalvamentoDoDoc {
  readonly situacao: SituacaoDoSalvamento;
  /** A frase da recusa em `conflito` e `erro`; `null` nos outros casos. */
  readonly mensagem: string | null;
  /** O texto mudou: reinicia a espera de 2 s. */
  readonly aoDigitar: (texto: string) => void;
  /** Grava já (sair do campo); cancela a espera pendente. */
  readonly salvarAgora: () => void;
  /** O rascunho da última saída com o texto sem gravar (WR-03); `null` quando não há (ou já foi usado ou descartado). */
  readonly rascunhoRecuperado: RascunhoRecuperado | null;
  /** Apaga o rascunho guardado e tira o aviso (descartar, ou depois de copiar ou aplicar o texto no campo). */
  readonly descartarRascunho: () => void;
}

interface EstadoDoSalvamento {
  readonly situacao: SituacaoDoSalvamento;
  readonly mensagem: string | null;
}

/**
 * O salvamento do corpo (ver o comentário do módulo). `base` é a leitura da rota; só vale na montagem (o editor remonta por
 * Doc e por "Recarregar").
 *
 * As regras do `react-hooks`: o disparo vive em handlers, em `setTimeout` e em `then`; as refs só são lidas ali (nunca no
 * render), e a função mais recente é guardada num efeito para o `then` e a limpeza chamarem a versão atual.
 */
export function useAutosaveDoDoc(docId: Id, base: { readonly texto: string; readonly updatedAt: string }): SalvamentoDoDoc {
  const runConfirmado = useRunConfirmado();
  const doEstado = useData((data) => (data.docs ?? []).find((d) => d.id === docId)?.updatedAt);
  const { memberId } = useSession();
  const [estado, setEstado] = useState<EstadoDoSalvamento>({ situacao: "salvo", mensagem: null });
  // O editor só monta com o corpo já lido no navegador (nunca no servidor), então ler o armazenamento aqui é seguro.
  const [recuperado, setRecuperado] = useState<RascunhoRecuperado | null>(() => {
    const guardado = lerRascunho(memberId, docId);
    if (guardado === null || guardado.texto === base.texto) return null;
    return { texto: guardado.texto, aplicavel: guardado.baseUpdatedAt === base.updatedAt };
  });

  const digitado = useRef(base.texto);
  const salvo = useRef(base.texto);
  const versao = useRef(base.updatedAt);
  const emVoo = useRef(false);
  /** Depois de uma recusa a gravação não sai sozinha: conflito até recarregar; erro até a próxima tecla. */
  const parado = useRef<"conflito" | "erro" | null>(null);
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null);
  const desmontado = useRef(false);
  const tentativasComEstadoAtrasado = useRef(0);
  const versaoDoEstado = useRef<string | undefined>(doEstado);
  const salvarRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    versaoDoEstado.current = doEstado;
  }, [doEstado]);

  const mostrar = useCallback((situacao: SituacaoDoSalvamento, mensagem: string | null = null) => {
    if (desmontado.current) return;
    setEstado((atual) => (atual.situacao === situacao && atual.mensagem === mensagem ? atual : { situacao, mensagem }));
  }, []);

  const limparEspera = useCallback(() => {
    if (espera.current !== null) clearTimeout(espera.current);
    espera.current = null;
  }, []);

  /** O texto que a pessoa digitou e que não saiu, com a versão em que ele nasceu. */
  const guardarOQueFicou = useCallback(() => {
    if (digitado.current === salvo.current) return;
    guardarRascunho(memberId, docId, { texto: digitado.current, baseUpdatedAt: versao.current });
  }, [docId, memberId]);

  const agendar = useCallback(() => {
    limparEspera();
    espera.current = setTimeout(() => {
      espera.current = null;
      salvarRef.current();
    }, ESPERA_DO_AUTOSAVE_MS);
  }, [limparEspera]);

  /** A recusa de uma gravação: conflito (rascunho guardado, sem regravar sozinho) ou erro (a pessoa pode tentar de novo). */
  const recusada = useCallback(
    (erro: string, local: boolean) => {
      if (erro === FRASE_DE_CONFLITO_DO_DOC) {
        // A cópia local recusou porque o estado da tela ainda está ANTES da versão da rota (a estrutura não foi relida):
        // não é conflito de verdade, é questão de esperar a tela alcançar (a releitura da revisão roda a cada 5 s).
        const atrasado = local && versaoDoEstado.current !== undefined && versaoDoEstado.current < versao.current;
        if (atrasado && tentativasComEstadoAtrasado.current < TENTATIVAS_COM_ESTADO_ATRASADO) {
          tentativasComEstadoAtrasado.current += 1;
          mostrar("alterado");
          agendar();
          return;
        }
        parado.current = "conflito";
        mostrar("conflito", erro);
        if (desmontado.current) guardarOQueFicou();
        return;
      }
      parado.current = "erro";
      mostrar("erro", erro);
      // A gravação que a desmontagem disparou voltou recusada: a tela já se foi, então o texto vai para o rascunho.
      if (desmontado.current) guardarOQueFicou();
    },
    [agendar, guardarOQueFicou, mostrar],
  );

  const salvarAgora = useCallback(
    function salvar() {
      limparEspera();
      if (parado.current !== null) return;
      if (emVoo.current) return; // o `then` da gravação em voo olha o texto mais novo e dispara a próxima
      const texto = digitado.current;
      if (texto === salvo.current) {
        mostrar("salvo");
        return;
      }
      const baseUpdatedAt = versao.current;
      emVoo.current = true;
      mostrar("salvando");
      // `runConfirmado` clona o estado e roda a operação: se lançar (clone, operação), a gravação em voo NÃO pode ficar
      // marcada, senão `salvar()` retorna cedo para sempre e a tela fica em "Salvando…" sem gravar nada (WR-02).
      let execucao: ReturnType<typeof runConfirmado<Doc>>;
      try {
        execucao = runConfirmado((dados, quem) => updateDoc(dados, quem, docId, { body: texto, baseUpdatedAt }));
      } catch {
        emVoo.current = false;
        recusada("Não foi possível salvar o Documento. Tente de novo.", true);
        return;
      }
      const { local, confirmado } = execucao;
      if (!local.ok) {
        emVoo.current = false;
        recusada(local.error, true);
        return;
      }
      void confirmado
        .then((resposta) => {
          emVoo.current = false;
          if (!resposta.ok) {
            recusada(resposta.error, false);
            return;
          }
          // O recorte do servidor pode trocar o registro por `null` (Doc que ficou oculto) e uma resposta torta não traz
          // a versão: sem ela a próxima gravação sairia com a base errada, então é erro, não um `TypeError` solto.
          const atualizado = (resposta.value as Doc | null | undefined)?.updatedAt;
          if (typeof atualizado !== "string") {
            recusada("Não foi possível confirmar a gravação do Documento. Recarregue a página.", false);
            return;
          }
          versao.current = atualizado;
          salvo.current = texto;
          tentativasComEstadoAtrasado.current = 0;
          if (digitado.current !== salvo.current) {
            salvar();
            return;
          }
          // Tudo o que a pessoa digitou está no servidor: o rascunho de uma saída anterior não vale mais.
          apagarRascunho(memberId, docId);
          mostrar("salvo");
        })
        .catch(() => {
          emVoo.current = false;
          recusada("Não foi possível confirmar a gravação do Documento. Recarregue a página.", false);
        });
    },
    [docId, limparEspera, memberId, mostrar, recusada, runConfirmado],
  );

  useEffect(() => {
    salvarRef.current = salvarAgora;
  }, [salvarAgora]);

  // Ao desmontar (navegar para outra tela): grava o que ficou, uma vez, sem mexer em estado depois de desmontado. Com o
  // salvamento parado em `erro` ou `conflito` a gravação não sai (WR-03): o texto vai para o rascunho da sessão.
  useEffect(() => {
    desmontado.current = false;
    return () => {
      desmontado.current = true;
      limparEspera();
      if (digitado.current === salvo.current) return;
      if (parado.current !== null) guardarOQueFicou();
      else salvarRef.current();
    };
  }, [guardarOQueFicou, limparEspera]);

  // Ao fechar a aba: com texto não salvo (ou gravação em voo) pede a gravação e o aviso do navegador; sem nada, não faz nada.
  useEffect(() => {
    const aoFechar = (evento: BeforeUnloadEvent) => {
      const naoSalvo = digitado.current !== salvo.current;
      if (!naoSalvo && !emVoo.current) return;
      if (naoSalvo) {
        if (parado.current !== null) guardarOQueFicou();
        else salvarRef.current();
      }
      evento.preventDefault();
    };
    window.addEventListener("beforeunload", aoFechar);
    return () => window.removeEventListener("beforeunload", aoFechar);
  }, [guardarOQueFicou]);

  const aoDigitar = useCallback(
    (texto: string) => {
      digitado.current = texto;
      // Conflito: o rascunho fica e nada regrava sozinho. Erro: digitar de novo é a tentativa de novo.
      if (parado.current === "conflito") return;
      parado.current = null;
      if (texto === salvo.current && !emVoo.current) {
        limparEspera();
        mostrar("salvo");
        return;
      }
      if (!emVoo.current) mostrar("alterado");
      agendar();
    },
    [agendar, limparEspera, mostrar],
  );

  const descartarRascunho = useCallback(() => {
    apagarRascunho(memberId, docId);
    setRecuperado(null);
  }, [docId, memberId]);

  return { situacao: estado.situacao, mensagem: estado.mensagem, aoDigitar, salvarAgora, rascunhoRecuperado: recuperado, descartarRascunho };
}
