"use client";

/**
 * O store da interface: o `DataState` do domínio mais a sessão e o resultado
 * da última operação. Continua um store por árvore (via contexto, não
 * singleton — ver o porquê abaixo) e continua revisão em vez de objeto novo.
 *
 * Dois estados (Fase 12, D-13): `confirmado` é o que o servidor já devolveu —
 * o único alvo de `aplicarDiferenca` (D-03) e o dono das `ordens`; `data` é o
 * que a tela mostra, e é o `confirmado` com as gravações ainda a caminho
 * refeitas por cima. Sem nenhuma a caminho, os dois são o MESMO objeto
 * (copy-on-write: nenhuma cópia a mais).
 *
 * `run()` é o híbrido de D-05: clona `data` (`structuredClone`) e roda a
 * operação pura na cópia. Se o domínio recusar, o erro aparece instantâneo e
 * NADA vai à rede — a cópia é descartada. Se aceitar, a cópia vira o `data`
 * na hora (D-13) e os nomes+argumentos das operações chamadas (gravados pelo
 * gravador de `@n1/dominio/operations/registro`, Plan 01-03) são mandados ao
 * `apps/api`. Quando a resposta volta, a diferença entra em `confirmado` e as
 * gravações que ainda esperam são refeitas por cima, pelo registro
 * `OPERACOES` (o mesmo que o servidor roda), para obter o novo `data`.
 * Exceção (D-13): um gesto com qualquer operação de `operacoes-que-esperam.ts`
 * — segredo de link, JID, resolução só do servidor, agendador — NÃO vira `data`
 * na hora; vai ao servidor e só aparece quando a diferença volta, com o valor
 * que o servidor gerou.
 *
 * Recusa do servidor, falha, conflito e erro de corpo tiram a gravação: `data`
 * volta a ser o `confirmado` mais o que sobrou na fila, e o erro aparece pelo
 * canal de sempre (`lastResult`), com a mensagem do servidor (D-14). Se a
 * revisão do cliente estava defasada — outra pessoa gravou no meio — ou o
 * servidor devolver 409, o store re-hidrata por `GET /estado` em vez de
 * aplicar qualquer coisa parcial (D-06): o cliente nunca fica com um estado
 * que o servidor não tem.
 *
 * Por que uma revisão e não um objeto novo: o grafo é grande e todo ligado
 * (60 Tarefas, 25 Negócios, 20 Conversas com as suas Mensagens), e trocar a
 * referência a cada operação custaria mais do que protege. As leituras
 * passam por `useData`, que recomputa quando a revisão muda.
 *
 * Por que um store por árvore, via contexto, e não um singleton de módulo:
 * no servidor, um singleton é compartilhado por todas as requisições — a
 * página da Maryane saía com a sessão de quem entrou antes — e o
 * `useSyncExternalStore` do SSR devolve o estado *inicial* do store, que num
 * singleton é sempre o Proprietário. Com o store nascendo dentro do
 * `StoreProvider`, cada requisição tem o seu, criado já com a sessão E o
 * estado certos, e o HTML do servidor mostra o Membro certo desde o primeiro
 * byte. É o padrão que o zustand documenta para o App Router.
 *
 * A API pública (`useData`, `useSession`, `useCurrentMember`, `useRun`,
 * `useLastResult`) NÃO muda: os cem arquivos que a consomem não sabem de
 * onde o store vem, nem que ele agora fala com uma API.
 */

import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import { createStore, useStore as useZustandStore, type StoreApi } from "zustand";
import type { DataState, OperationResult, Session } from "@n1/dominio/state";
import * as operations from "@n1/dominio/operations";
import { gravarChamadas, syncIdSequence, type ChamadaDeOperacao } from "@n1/dominio/operations";
import { OPERACOES } from "@n1/dominio/operations/registro";
import { aplicarDiferenca, type Ordens } from "@n1/dominio";
import type { Id } from "@n1/dominio/types";
import type { LeituraDaRevisao, PedidoDeGravacao, RespostaDeGravacao, Transporte } from "./transporte";
import { esperaOServidor } from "./operacoes-que-esperam";
import { instalarGuardaDeNavegacao } from "./guarda-de-navegacao";
import { AcompanhanteDoTempoReal } from "./tempo-real";

/**
 * D-11 / Open Question 2 da Fase 12: as implementações reais de `Transporte`
 * devolvem a lista de respostas, uma por chamada; as fakes de teste do store
 * seguem devolvendo uma resposta só. Aqui as duas formas viram a mesma lista.
 */
function respostasDe(retorno: RespostaDeGravacao | readonly RespostaDeGravacao[]): readonly RespostaDeGravacao[] {
  return Array.isArray(retorno) ? retorno : [retorno as RespostaDeGravacao];
}

/**
 * `OPERACOES` é `as const satisfies Record<...>`: indexar por um `NomeDeOperacao`
 * genérico devolve a união das assinaturas, que o TypeScript não deixa chamar.
 * A assinatura comum `(state, actingMemberId, ...args)` é garantida por
 * `registro.ts`; o cast só relaxa o que o compilador não consegue expressar
 * (o mesmo que `apps/api/src/rotas/operacoes.ts` faz).
 */
type OperacaoDoRegistro = (state: DataState, actingMemberId: Id, ...args: unknown[]) => OperationResult<unknown>;

/**
 * Uma gravação que a cópia aceitou e que o servidor ainda não confirmou. As
 * `chamadas` são clonadas ao entrar (o gravador guarda os `args` por
 * referência) e `concluir` resolve a promessa de `runConfirmado`.
 */
interface Pendente {
  readonly chamadas: readonly ChamadaDeOperacao[];
  /**
   * Vira `data` e é refeita sobre o `confirmado`. `false` quando a cópia aceitou
   * sem registrar chamada alguma, ou quando uma chamada está na lista de
   * exceções de D-13 (`operacoes-que-esperam.ts`): o gesto espera o servidor.
   */
  readonly otimista: boolean;
  readonly copia: DataState;
  readonly resultado: OperationResult<unknown>;
  readonly concluir: (resultado: OperationResult<unknown>) => void;
}

/**
 * D-16: a fila tem dois tipos de item. `gravar` é uma pendente à espera da sua
 * vez (ou em voo, quando é o primeiro); `rehidratar` é um `GET /estado` pedido
 * de fora (`useRehidratar`, `verificarRevisao`) que espera o pedido em voo
 * responder antes de buscar — senão o estado já traria o que a pendente gravou
 * e a reconstrução a faria duas vezes (Pitfall 3).
 */
type ItemDaFila =
  | { readonly tipo: "gravar"; readonly pendente: Pendente }
  | {
      readonly tipo: "rehidratar";
      readonly concluir: () => void;
      readonly falhar: (erro: unknown) => void;
      /** Segunda passada (U-005): a falha não vai a `lastResult` (o "Tentar de novo" da faixa de sincronia, que já a diz). */
      readonly silencioso?: boolean;
    };

/**
 * D-13: a cópia aceita vira `data` na hora quando registrou ao menos uma chamada
 * E nenhuma delas está na lista de exceções (`operacoes-que-esperam.ts`): um
 * gesto com qualquer operação cujo resultado local difere do servidor (segredo
 * de link, JID, resolução do servidor, agendador) espera a resposta inteiro.
 */
function otimistaPara(chamadas: readonly ChamadaDeOperacao[]): boolean {
  return chamadas.length > 0 && !esperaOServidor(chamadas);
}

/** O `id` do registro que o resultado devolve, quando devolve um (as criações devolvem o registro criado). */
function idDoResultado(resultado: OperationResult<unknown>): string | undefined {
  if (!resultado.ok) return undefined;
  const valor = resultado.value;
  if (typeof valor !== "object" || valor === null || !("id" in valor)) return undefined;
  const id = (valor as { readonly id: unknown }).id;
  return typeof id === "string" ? id : undefined;
}

/** A pendente cita `id` em algum argumento? Compara o texto entre aspas, para `tsk_1` não casar com `tsk_10`. */
function citaOId(pendente: Pendente, id: string): boolean {
  try {
    return JSON.stringify(pendente.chamadas.map((chamada) => chamada.args)).includes(JSON.stringify(id));
  } catch {
    return false;
  }
}

/**
 * De onde veio uma recusa em `lastResult` (WP4 do pente fino). Sem a marca, é o
 * resultado da cópia local: o aceite, ou a recusa do domínio, que nada mandou à
 * rede. "recusa": o servidor rodou a gravação e disse não. "falha": a gravação
 * não se confirmou por outro motivo do lado de lá (rede, conflito, corpo, a
 * refeita que caiu depois de uma resposta). Nos dois casos marcados a mudança
 * já saiu da tela; a tela que avisa "o servidor recusou" depois de um aviso
 * verde lê esta marca para nunca acusar o servidor de uma recusa local.
 */
export type OrigemDaRecusa = "recusa" | "falha";

interface StoreShape {
  /** O que a tela mostra: o `confirmado` com as gravações a caminho refeitas por cima (D-13). */
  readonly data: DataState;
  /**
   * O que o servidor já devolveu — leitura. Quando não há gravação otimista a
   * caminho, é o MESMO objeto que `data`.
   */
  readonly confirmado: DataState;
  revision: number;
  session: Session & { readonly userId?: string };
  /** Last operation result, so a screen can render the feedback it produced. */
  lastResult: (OperationResult<unknown> & { readonly at: number; readonly doServidor?: OrigemDaRecusa }) | null;
  /** colecao → id → ordem — o que `aplicarDiferenca` precisa para saber onde inserir um registro gravado. */
  readonly ordens: Ordens;
  /** A revisão do Espaço de Trabalho que o servidor confirmou por último — não a local, que não existe mais (D-05/D-06). */
  revisaoDoServidor: number;
  /**
   * PRIV-03 — o contador de ids do estado INTEIRO no servidor. `data` chega
   * recortado pelo que o Membro alcança, então o maior id visível pode ser
   * menor que o real: sem este piso, a cópia geraria um id que o servidor não
   * gera, e a tela navegaria para um registro que não existe.
   */
  sequenciaDoServidor: number;
  /** Quantos `run()` aceitos pelo domínio ainda esperam a confirmação do servidor. */
  pendentes: number;
  setSession: (memberId: Id, userId?: string) => void;
  run: <T>(operation: (data: DataState, actingMemberId: Id) => OperationResult<T>) => OperationResult<T>;
  /**
   * `run()` com a confirmação do servidor (checklist E1): `local` é o que a
   * cópia calculou, na hora; `confirmado` resolve com o resultado QUE O
   * SERVIDOR deu. O id que a cópia calcula só bate com o do servidor se
   * ninguém gravou desde a última hidratação — a ponte grava sozinha. Quem
   * navega para o registro recém-criado usa o id de `confirmado`.
   */
  runConfirmado: <T>(operation: (data: DataState, actingMemberId: Id) => OperationResult<T>) => {
    readonly local: OperationResult<T>;
    readonly confirmado: Promise<OperationResult<T>>;
  };
  /** Re-hidrata do zero por `GET /estado` — D-06: revisão defasada ou conflito. */
  rehidratar: () => Promise<void>;
  /**
   * Checklist E2 — pergunta só a revisão do Espaço ao servidor e re-hidrata
   * se ele está à frente (a ponte, o `automation/` ou outra pessoa gravou).
   * Nunca com uma gravação desta tela a caminho: o diff dela é que traz a
   * revisão nova. `true` quando re-hidratou.
   */
  verificarRevisao: () => Promise<boolean>;
  /**
   * Segunda passada (U-005) — quantas leituras de fundo SEGUIDAS falharam (a
   * pergunta da revisão do Espaço e a re-hidratação por `GET /estado`). A
   * primeira que dá certo zera. Antes, a falha da revisão valia "sem mudança" e
   * a tela seguia mostrando o estado velho sem aviso nenhum.
   */
  falhasDeLeitura: number;
  /**
   * U-005 — o instante (ms) da última leitura de fundo que deu certo (ou o da
   * carga da tela). Vale para quem o mostra, que só o mostra com falhas: com
   * `falhasDeLeitura` em zero ele não é regravado a cada pergunta (seria um
   * aviso aos assinantes a cada 5 s).
   */
  ultimaLeituraBoaEm: number;
  /**
   * Revisão do U-005 — a última leitura de fundo achou a sessão acabada: sem
   * token (ela venceu, ou a pessoa saiu da conta noutra aba) ou com 401 do
   * servidor. Não conta em `falhasDeLeitura` (o servidor pode estar de pé); a
   * primeira leitura que dá certo, ou que falha COM sessão, desliga.
   */
  sessaoExpirada: boolean;
  /**
   * U-005 — o "Tentar de novo" da faixa de sincronia: re-hidrata por
   * `GET /estado`, na MESMA fila de `rehidratar()`, sem pôr a falha em
   * `lastResult` (quem a diz é a faixa; uma tela que espera a resposta de uma
   * gravação não pode tomá-la pela recusa do gesto dela). `true` quando o
   * servidor respondeu.
   */
  tentarSincronizar: () => Promise<boolean>;
}

export interface SessaoInicial {
  readonly memberId: Id;
  readonly userId?: string;
}

interface EstadoInicialDoStore {
  readonly data: DataState;
  readonly revisao: number;
  readonly ordens: Ordens;
  readonly sequencia?: number;
}

/**
 * `criarStore` fica exposta (não só `StoreProvider`) para o teste montar um
 * store sem React — `store.test.ts` injeta um `Transporte` falso e chama
 * `run()`/`rehidratar()` direto no `StoreApi`.
 */
export function criarStore(opcoes: {
  readonly sessao: SessaoInicial;
  readonly estadoInicial: EstadoInicialDoStore;
  readonly transporte: Transporte;
}): StoreApi<StoreShape> {
  const { sessao, estadoInicial, transporte } = opcoes;

  return createStore<StoreShape>((set, get) => {
    /**
     * D-16 (e Pitfall 3): os pedidos de um store saem um de cada vez, na ordem
     * do clique. A fila guarda as gravações que o servidor ainda não confirmou
     * (a primeira pode estar em voo) e as re-hidratações pedidas de fora;
     * `emVoo` diz se `processarFila` já está trabalhando.
     */
    const fila: ItemDaFila[] = [];
    let emVoo = false;

    /** As gravações na fila, na ordem do clique (a primeira pode estar em voo). */
    function gravacoesNaFila(): Pendente[] {
      return fila.flatMap((item) => (item.tipo === "gravar" ? [item.pendente] : []));
    }

    /** Tira o item da fila (se ainda estiver nela). */
    function sairDaFila(item: ItemDaFila): void {
      const indice = fila.indexOf(item);
      if (indice !== -1) fila.splice(indice, 1);
    }

    /** Tira a pendente da fila (se ainda estiver nela). */
    function tirar(pendente: Pendente): void {
      const item = fila.find((candidato) => candidato.tipo === "gravar" && candidato.pendente === pendente);
      if (item) sairDaFila(item);
    }

    /**
     * Refaz uma pendente por cima de `copia`, chamada a chamada, pelo registro
     * `OPERACOES` — o mesmo que o servidor roda. Devolve o erro se alguma
     * chamada recusa ou lança.
     */
    function refazer(copia: DataState, memberId: Id, pendente: Pendente): string | null {
      try {
        for (const chamada of pendente.chamadas) {
          const operacao = OPERACOES[chamada.nome] as OperacaoDoRegistro;
          const r = operacao(copia, memberId, ...chamada.args);
          if (!r.ok) return r.error;
        }
        return null;
      } catch {
        return "Não foi possível refazer esta alteração sobre o estado confirmado pelo servidor.";
      }
    }

    /**
     * D-13/D-14: recalcula `data` a partir do `confirmado` e das pendentes
     * otimistas que sobram. Sem nenhuma, `data` é o próprio `confirmado` (zero
     * cópia). Uma pendente que falha ao ser refeita por cima — a Lista que ela
     * renomeava foi recusada — sai da lista com o erro, NUNCA é enviada ao
     * servidor, e a reconstrução recomeça do `confirmado` sem ela.
     * `causaJaMostrada`: quando a causa (a recusa que derrubou a anterior) já
     * está em `lastResult`, o erro da refeita não a encobre; só a promessa dela
     * resolve com o seu.
     */
    function refazerPendentes(causaJaMostrada: boolean): void {
      const { confirmado, session } = get();
      let erroDaRefeita: string | null = null;
      let data = confirmado;

      for (;;) {
        const otimistas = gravacoesNaFila().filter((p) => p.otimista);
        if (otimistas.length === 0) {
          data = confirmado;
          break;
        }
        const copia = structuredClone(confirmado);
        syncIdSequence(copia, get().sequenciaDoServidor);
        const falhou = otimistas.find((p) => {
          const erro = refazer(copia, session.memberId, p);
          if (erro === null) return false;
          tirar(p);
          p.concluir({ ok: false, error: erro });
          erroDaRefeita = erro;
          return true;
        });
        if (!falhou) {
          data = copia;
          break;
        }
      }

      set((estado) => ({
        data,
        pendentes: gravacoesNaFila().length,
        revision: estado.revision + 1,
        ...(erroDaRefeita !== null && !causaJaMostrada
          ? { lastResult: { ok: false as const, error: erroDaRefeita, at: Date.now(), doServidor: "falha" as const } }
          : {}),
      }));
    }

    /**
     * U-005 — a saúde das leituras de fundo. A última leitura boa mora aqui e só
     * vai ao estado quando há falha a contar (ou quando a falha acaba): com tudo
     * em dia, a pergunta de 5 s não avisa assinante nenhum.
     */
    let ultimaLeituraBoa = Date.now();
    /**
     * Revisão do U-005: a leitura sem sessão (`semSessao`) não conta como falha do servidor: liga
     * `sessaoExpirada` e deixa a contagem como estava. A boa desliga as duas coisas; a que falha COM sessão
     * (houve token) conta e também desliga `sessaoExpirada` (a pessoa entrou de novo, noutra aba).
     */
    function anotarLeitura(leitura: "boa" | "falha" | "semSessao"): void {
      if (leitura === "semSessao") {
        if (!get().sessaoExpirada) set({ sessaoExpirada: true });
        return;
      }
      if (leitura === "boa") {
        ultimaLeituraBoa = Date.now();
        if (get().falhasDeLeitura > 0 || get().sessaoExpirada) set({ falhasDeLeitura: 0, sessaoExpirada: false, ultimaLeituraBoaEm: ultimaLeituraBoa });
        return;
      }
      set((estado) => ({ falhasDeLeitura: estado.falhasDeLeitura + 1, sessaoExpirada: false, ultimaLeituraBoaEm: ultimaLeituraBoa }));
    }

    /**
     * Busca `GET /estado` e põe em `confirmado`. A revisão só cresce: uma resposta mais velha não sobrescreve a mais nova.
     * `silencioso` (U-005): a falha é só contada, não vai a `lastResult`.
     */
    async function hidratarAgora(silencioso = false): Promise<void> {
      let r: Awaited<ReturnType<Transporte["hidratar"]>>;
      try {
        r = await transporte.hidratar();
      } catch (erro) {
        anotarLeitura("falha");
        throw erro;
      }
      if ("tipo" in r) {
        anotarLeitura(r.sessaoExpirada === true ? "semSessao" : "falha");
        if (!silencioso) set({ lastResult: { ok: false, error: r.erro, at: Date.now() } });
        return;
      }
      anotarLeitura("boa");
      // Revisão de código: uma re-hidratação que saiu antes e chegou depois traz um estado mais
      // velho — a revisão só cresce, então a menor não sobrescreve a maior.
      if (r.revisao < get().revisaoDoServidor) return;
      set((estado) => ({
        confirmado: r.data,
        ordens: r.ordens,
        revisaoDoServidor: r.revisao,
        sequenciaDoServidor: Math.max(estado.sequenciaDoServidor, r.sequencia ?? 0),
        revision: estado.revision + 1,
      }));
    }

    /** `hidratarAgora()` que nunca lança: para quem já tem outro erro a mostrar (o servidor pode ter gravado antes de a resposta se perder). */
    async function tentarHidratar(): Promise<void> {
      try {
        await hidratarAgora();
      } catch {
        // o erro que quem chamou vai mostrar já avisa que a tela pode estar desatualizada
      }
    }

    /**
     * Re-hidrata até `revisaoDoServidor` alcançar `minima` — a revisão que o
     * servidor devolveu ao gravar. `hidratarAgora()` ignora a resposta em
     * silêncio (rede, ou revisão menor que a de agora); sem esta conferência a
     * gravação confirmada sumia da tela. Tenta duas vezes antes de desistir.
     */
    async function hidratarAteRevisao(minima: number): Promise<boolean> {
      for (let tentativa = 0; tentativa < 2; tentativa += 1) {
        await hidratarAgora();
        if (get().revisaoDoServidor >= minima) return true;
      }
      return false;
    }

    /** Mostra o erro pelo canal de sempre (`lastResult`) e devolve a recusa. Só o envio chama: é uma gravação que não se confirmou. */
    function recusar(erro: string): OperationResult<unknown> {
      set((estado) => ({ lastResult: { ok: false, error: erro, at: Date.now(), doServidor: "falha" }, revision: estado.revision + 1 }));
      return { ok: false, error: erro };
    }

    /**
     * Manda o que `run()` já aceitou localmente para o servidor, e aplica a
     * resposta no `confirmado`. Roda depois de `run()` já ter devolvido o
     * `OperationResult` da cópia para quem chamou — por isso é sempre
     * disparada sem `await`, `await`ada só por `runConfirmado`, que quer o
     * resultado do servidor. Não mexe em `data`: quem reconstrói é
     * `refazerPendentes`, depois de a pendente sair da lista.
     */
    async function enviar(pendente: Pendente): Promise<OperationResult<unknown>> {
      try {
        const pedido: PedidoDeGravacao = {
          chamadas: pendente.chamadas,
          revisao: get().revisaoDoServidor,
          copia: pendente.copia,
          resultado: pendente.resultado,
        };
        const respostas = respostasDe(await transporte.gravar(pedido));
        if (respostas.length === 0) throw new Error("O transporte não devolveu nenhuma resposta.");

        // D-11: as respostas entram em ordem, uma por chamada do `run`. O
        // resultado devolvido é o da última processada (ou o erro do conflito
        // ou da falha que interrompeu a lista).
        let ultimo: OperationResult<unknown> = { ok: true, value: undefined };

        for (const resposta of respostas) {
          switch (resposta.tipo) {
            case "diferenca": {
              if (resposta.revisaoAnterior !== get().revisaoDoServidor) {
                // Alguém gravou no meio (D-06, D-12): o diff foi calculado sobre
                // uma revisão que já não é a de agora — aplicá-lo por cima seria
                // arriscar um furo de ordem (T-12-13). Re-hidrata tudo; o
                // `GET /estado` já traz as chamadas seguintes da lista, e a
                // pendente corrente (que o servidor confirmou) sai antes de
                // `refazerPendentes`, para não ser refeita (Pitfall 3).
                // Uma gravação que o servidor confirmou só pode sair da fila
                // quando o `confirmado` já a traz: se a re-hidratação não
                // chegou lá (rede, ou revisão menor), a mudança sumiria da tela.
                const atualizou = await hidratarAteRevisao(resposta.resultado.ok ? resposta.revisao : 0);
                if (!atualizou) {
                  return recusar("A alteração foi gravada, mas a tela não conseguiu atualizar. Recarregue a página para ver o estado atual.");
                }
                if (!resposta.resultado.ok) {
                  set({ lastResult: { ...resposta.resultado, at: Date.now(), doServidor: "recusa" } });
                }
                return resposta.resultado;
              }

              // Mutação em lugar — o mesmo modelo do store: `aplicarDiferenca`
              // nunca troca a referência das coleções, só o array por dentro.
              // O alvo é sempre o `confirmado` (D-13), nunca o `data` otimista.
              aplicarDiferenca(get().confirmado, get().ordens, resposta.diferenca);
              set((estado) => ({
                revisaoDoServidor: resposta.revisao,
                sequenciaDoServidor: Math.max(estado.sequenciaDoServidor, resposta.sequencia ?? 0),
                revision: estado.revision + 1,
              }));

              if (!resposta.resultado.ok) {
                // O servidor recusou o que a cópia aceitou (D-14): o diff (vazio
                // nesse caso) já aplicou, e o erro do servidor prevalece sobre o
                // `ok:true` que a cópia calculou. A recusa encerra o gesto: uma
                // resposta seguinte `ok` não pode encobri-la.
                set((estado) => ({ lastResult: { ...resposta.resultado, at: Date.now(), doServidor: "recusa" }, revision: estado.revision + 1 }));
                return resposta.resultado;
              }
              ultimo = resposta.resultado;
              break;
            }

            case "estado": {
              // Caminho do transporte em memória (rotas públicas): não há
              // servidor divergindo — a cópia gravada VIRA o estado confirmado.
              set((estado) => ({
                confirmado: resposta.estado.data,
                ordens: resposta.estado.ordens,
                revisaoDoServidor: resposta.estado.revisao,
                revision: estado.revision + 1,
              }));
              return resposta.resultado;
            }

            case "conflito": {
              await hidratarAgora();
              set({ lastResult: { ok: false, error: resposta.erro, at: Date.now(), doServidor: "falha" } });
              return { ok: false, error: resposta.erro };
            }

            case "falha": {
              // Prazo estourado: o servidor pode ter gravado antes de a resposta
              // se perder. Re-hidrata, senão o `confirmado` fica sem o que ele tem.
              if (resposta.incerta) await tentarHidratar();
              return recusar(resposta.erro);
            }
          }
        }

        return ultimo;
      } catch {
        // Revisão de código: um corpo malformado ou um diff que não aplica não pode deixar
        // `runConfirmado` rejeitado — a tela que espera a confirmação ficaria travada.
        // `aplicarDiferenca` muta o `confirmado` em lugar, então o estado pode ter ficado
        // meio aplicado, e o servidor pode ter gravado: re-hidrata antes de avisar.
        await tentarHidratar();
        return recusar("Não foi possível confirmar a gravação. Recarregue a página para ver o estado atual.");
      }
    }

    /**
     * A pendente respondeu: sai da lista ANTES de reconstruir (nunca refeita
     * duas vezes), `data` é refeito e a promessa resolve — mesmo que a
     * reconstrução lance, senão quem espera `runConfirmado` espera para sempre.
     */
    function terminar(pendente: Pendente, resultado: OperationResult<unknown>): void {
      try {
        tirar(pendente);
        descartarSeguintesDeIdDivergente(pendente, resultado);
        refazerPendentes(!resultado.ok);
      } finally {
        pendente.concluir(resultado);
      }
    }

    /**
     * O id que a cópia calculou para um registro criado pode não ser o que o
     * servidor deu (a ponte, o agendador ou outra pessoa consomem ids). Uma
     * pendente já enfileirada que cita o id local agiria em OUTRO registro, nos
     * dois lados, sem erro: sai da fila com o erro e nunca é enviada.
     */
    function descartarSeguintesDeIdDivergente(pendente: Pendente, resultado: OperationResult<unknown>): void {
      const idLocal = idDoResultado(pendente.resultado);
      const idDoServidor = idDoResultado(resultado);
      if (idLocal === undefined || idDoServidor === undefined || idLocal === idDoServidor) return;

      const erro = "O servidor criou o item com outro identificador, então a alteração seguinte sobre ele não foi enviada. Confira o item e refaça a alteração.";
      let descartou = false;
      for (const seguinte of gravacoesNaFila()) {
        if (!citaOId(seguinte, idLocal)) continue;
        tirar(seguinte);
        seguinte.concluir({ ok: false, error: erro });
        descartou = true;
      }
      if (descartou) set((estado) => ({ lastResult: { ok: false, error: erro, at: Date.now(), doServidor: "falha" }, revision: estado.revision + 1 }));
    }

    /**
     * Esvazia a fila, um item de cada vez. O `transporte.gravar` do primeiro
     * item é chamado de forma SÍNCRONA dentro desta função (antes do primeiro
     * `await`): o primeiro `run` sai na hora, como o caso (b) de `store.test.ts`
     * afirma (Pitfall 8). Encadear com um `.then` incondicional adiaria o
     * primeiro envio por uma microtarefa — proibido. Enquanto algo está em voo,
     * quem enfileira só põe o item e deixa o laço pegá-lo na sua vez.
     */
    async function processarFila(): Promise<void> {
      if (emVoo) return;
      emVoo = true;
      try {
        while (fila.length > 0) {
          const item = fila[0];
          if (!item) break;
          if (item.tipo === "gravar") {
            const resposta = await enviar(item.pendente);
            try {
              terminar(item.pendente, resposta);
            } catch {
              // `terminar` já concluiu a promessa; o que importa é a fila seguir.
              sairDaFila(item);
            }
            continue;
          }
          try {
            await hidratarAgora(item.silencioso === true);
            sairDaFila(item);
            refazerPendentes(false);
            item.concluir();
          } catch (erro) {
            // Quem pediu a re-hidratação recebe a rejeição, como antes da fila; a fila segue.
            sairDaFila(item);
            try {
              refazerPendentes(false);
            } catch {
              // se a reconstrução lançou uma vez, não derruba a fila na segunda
            }
            item.falhar(erro);
          }
        }
      } finally {
        emVoo = false;
      }
    }

    let verificando = false;
    // 5.1.6: um aviso que chega com a pergunta em voo (a Mensagem e depois a Tarefa que o servidor criou por ela) não se
    // perde: a pergunta em voo repete uma vez ao terminar, já sabendo da revisão nova.
    let repetirVerificacao = false;

    /**
     * Roda `operation` numa cópia; se a cópia aceita, ela vira o `data` na hora
     * (D-13), dispara o envio e devolve a promessa dele (o resultado do servidor).
     */
    function rodarNaCopia<T>(operation: (data: DataState, actingMemberId: Id) => OperationResult<T>): {
      readonly resultado: OperationResult<T>;
      readonly envio?: Promise<OperationResult<unknown>>;
    } {
      const { data, session } = get();

      // O clone custa sub-ms para ~475 KB / ~900 registros (RESEARCH.md,
      // Pitfall 3) — não é o gargalo, a rede é. Sincronizar o contador de
      // ids faz a cópia gerar os ids que o servidor vai gerar SE ninguém
      // gravou desde a última hidratação (a Unidade de Trabalho faz o mesmo
      // antes de rodar a operação). Não é garantia: a ponte grava sozinha, e
      // aí o id da cópia é de outro registro — quem navega para o registro
      // recém-criado usa `runConfirmado` (checklist E1).
      const copia = structuredClone(data);
      syncIdSequence(copia, get().sequenciaDoServidor);

      const { resultado, chamadas } = gravarChamadas(() => operation(copia, session.memberId));

      if (!resultado.ok) {
        // Recusa do domínio: a cópia é descartada, nada vai à rede (D-05).
        set({ lastResult: { ...resultado, at: Date.now() } });
        return { resultado };
      }

      const otimista = otimistaPara(chamadas);
      let concluir: (r: OperationResult<unknown>) => void = () => undefined;
      const envio = new Promise<OperationResult<unknown>>((resolve) => {
        concluir = resolve;
      });
      const pendente: Pendente = {
        // Os `args` são gravados por referência: clona para a reconstrução não ver o que o chamador mutar depois.
        chamadas: structuredClone(chamadas),
        otimista,
        copia,
        resultado,
        concluir,
      };
      fila.push({ tipo: "gravar", pendente });

      set((estado) => ({
        // D-13: a cópia aceita é o que a tela mostra. Uma cópia sem chamadas nunca vai ao servidor como mudança, e uma com operação da lista de exceções espera a resposta — nenhuma das duas vira `data`.
        ...(otimista ? { data: copia } : {}),
        pendentes: gravacoesNaFila().length,
        lastResult: { ...resultado, at: Date.now() },
        revision: estado.revision + 1,
      }));

      void processarFila();
      return { resultado, envio };
    }

    return {
      data: estadoInicial.data,
      confirmado: estadoInicial.data,
      ordens: estadoInicial.ordens,
      revisaoDoServidor: estadoInicial.revisao,
      sequenciaDoServidor: estadoInicial.sequencia ?? 0,
      revision: 0,
      pendentes: 0,
      session: sessao.userId === undefined ? { memberId: sessao.memberId } : { memberId: sessao.memberId, userId: sessao.userId },
      lastResult: null,
      falhasDeLeitura: 0,
      ultimaLeituraBoaEm: ultimaLeituraBoa,
      sessaoExpirada: false,

      setSession: (memberId, userId) =>
        set({ session: userId === undefined ? { memberId } : { memberId, userId }, revision: get().revision + 1 }),

      // Síncrono para quem chama: devolve o resultado da cópia e o envio segue sem `await`.
      run: (operation) => rodarNaCopia(operation).resultado,

      runConfirmado: (operation) => {
        const { resultado, envio } = rodarNaCopia(operation);
        // O servidor roda a mesma operação do mesmo domínio: o valor que ele devolve tem a forma de `T`.
        return { local: resultado, confirmado: envio ? (envio as Promise<typeof resultado>) : Promise.resolve(resultado) };
      },

      verificarRevisao: async () => {
        // Revisão do U-005: `lerRevisao` diz por que não soube (a sessão que acabou não é queda do servidor);
        // sem ela, a pergunta de sempre, com `undefined` contando como leitura que falhou.
        const { lerRevisao, revisaoAtual } = transporte;
        const perguntar: (() => Promise<LeituraDaRevisao>) | undefined = lerRevisao
          ? () => lerRevisao.call(transporte)
          : revisaoAtual
            ? async () => {
                const revisao = await revisaoAtual.call(transporte);
                return revisao === undefined ? { tipo: "falha" } : { tipo: "revisao", revisao };
              }
            : undefined;
        if (!perguntar || get().pendentes > 0) return false;
        if (verificando) {
          repetirVerificacao = true;
          return false;
        }
        verificando = true;
        try {
          let leitura: LeituraDaRevisao;
          try {
            leitura = await perguntar();
          } catch (erro) {
            anotarLeitura("falha");
            throw erro;
          }
          // U-005: "não deu para saber" (rede, 5xx) é uma leitura que falhou, não "sem mudança"; sem sessão, não é queda.
          anotarLeitura(leitura.tipo === "revisao" ? "boa" : leitura.tipo);
          const noServidor = leitura.tipo === "revisao" ? leitura.revisao : undefined;
          // Uma gravação pode ter saído enquanto a pergunta ia e voltava: o diff dela decide.
          if (noServidor === undefined || noServidor <= get().revisaoDoServidor || get().pendentes > 0) return false;
          await get().rehidratar();
          return true;
        } finally {
          verificando = false;
          if (repetirVerificacao) {
            repetirVerificacao = false;
            void get().verificarRevisao().catch(() => undefined);
          }
        }
      },

      // Pitfall 3: entra na MESMA fila — espera o pedido em voo responder, busca o `GET /estado` e
      // refaz por cima só as pendentes que ainda não saíram. Com a fila vazia, roda na hora.
      rehidratar: () =>
        new Promise<void>((resolve, reject) => {
          fila.push({ tipo: "rehidratar", concluir: resolve, falhar: reject });
          void processarFila();
        }),

      // U-005: a mesma re-hidratação da fila, sem a falha em `lastResult`; nunca rejeita. Sem sessão, não deu certo.
      tentarSincronizar: () =>
        new Promise<boolean>((resolve) => {
          fila.push({
            tipo: "rehidratar",
            silencioso: true,
            concluir: () => resolve(get().falhasDeLeitura === 0 && !get().sessaoExpirada),
            falhar: () => resolve(false),
          });
          void processarFila();
        }),
    };
  });
}

const StoreContext = createContext<StoreApi<StoreShape> | null>(null);

/**
 * Cria o store uma vez por montagem, já com a sessão E o estado resolvidos
 * no servidor. `useState` com inicializador garante uma criação só, mesmo em
 * Strict Mode.
 */
export function StoreProvider({
  sessao,
  estadoInicial,
  transporte,
  children,
}: {
  readonly sessao: SessaoInicial;
  readonly estadoInicial: EstadoInicialDoStore;
  readonly transporte: Transporte;
  readonly children: ReactNode;
}) {
  const [store] = useState(() => criarStore({ sessao, estadoInicial, transporte }));
  /*
    O SSE de `GET /eventos` (16-08, D-16-01) SOMA à releitura da revisão: o `AcompanhanteDaRevisao` continua perguntando
    a revisão do Espaço a cada 5 s (o que não é CRM só chega por ali), e o `AcompanhanteDoTempoReal` revalida as listas
    e o fio do CRM quando a api avisa, e pede a revisão na hora quando o aviso é de Mensagem ou Conversa (5.1.6: a Tarefa
    que o servidor criou mora em `registros`). Um não substitui o outro.
  */
  return createElement(
    StoreContext.Provider,
    { value: store },
    createElement(AcompanhanteDaRevisao, { store }),
    createElement(AcompanhanteDoTempoReal, { aoPrecisarDaRevisao: () => void store.getState().verificarRevisao().catch(() => undefined) }),
    children,
  );
}

/**
 * Fechar a aba com gravação a caminho a perderia em silêncio: com D-13 a mudança
 * aparece antes de gravada. Com uma ou mais pendentes, o navegador deve pedir
 * confirmação (Claude's Discretion da Fase 12, T-12-20); sem nenhuma, a aba fecha
 * sem perguntar.
 */
export function deveAvisarAoSair(pendentes: number): boolean {
  return pendentes > 0;
}

/** Checklist E2 — de quanto em quanto tempo a tela pergunta a revisão do Espaço. */
export const INTERVALO_DA_REVISAO_MS = 5_000;

/** U-005 — com tantas leituras de fundo seguidas falhando, a casca diz que perdeu o servidor (a faixa de sincronia). */
export const LIMIAR_SEM_SINCRONIA = 3;
/** U-005 — o teto da espera entre as perguntas enquanto o servidor não responde. */
export const ESPERA_MAXIMA_DA_REVISAO_MS = 60_000;

/**
 * U-005 — a espera até a próxima pergunta da revisão: a de sempre até o limiar;
 * dali em diante dobra (10 s, 20 s, 40 s) até `ESPERA_MAXIMA_DA_REVISAO_MS`. Um
 * servidor fora do ar não recebe uma pergunta a cada 5 s de cada aba aberta.
 */
export function intervaloDaRevisao(falhas: number): number {
  if (falhas < LIMIAR_SEM_SINCRONIA) return INTERVALO_DA_REVISAO_MS;
  return Math.min(INTERVALO_DA_REVISAO_MS * 2 ** (falhas - LIMIAR_SEM_SINCRONIA + 1), ESPERA_MAXIMA_DA_REVISAO_MS);
}

/**
 * Checklist E2 — com a aba visível, pergunta a revisão a cada
 * `INTERVALO_DA_REVISAO_MS` e ao voltar à aba; o que a ponte grava aparece
 * sem recarregar a página. Aba escondida não pergunta nada. Desde a segunda
 * passada (U-005), as perguntas se espaçam enquanto falham (`intervaloDaRevisao`).
 */
function AcompanhanteDaRevisao({ store }: { readonly store: StoreApi<StoreShape> }): null {
  useEffect(() => {
    const verificar = () => {
      if (document.visibilityState === "visible") void store.getState().verificarRevisao();
    };
    // Um relógio por vez, reagendado a cada volta com a espera do número de falhas de agora.
    let intervalo = 0;
    const agendar = () => {
      intervalo = window.setTimeout(() => {
        verificar();
        agendar();
      }, intervaloDaRevisao(store.getState().falhasDeLeitura));
    };
    agendar();
    document.addEventListener("visibilitychange", verificar);
    window.addEventListener("focus", verificar);
    /*
      Claude's Discretion (aviso ao fechar a aba, incluído): fecha o furo de a mudança
      mostrada na hora (D-13) se perder em silêncio. Só `beforeunload` de verdade
      (fechar a aba, recarregar, sair para outro site) chega aqui; navegar dentro do
      app pelo App Router não descarrega a página e não dispara o aviso.
    */
    const aoSair = (evento: BeforeUnloadEvent) => {
      if (!deveAvisarAoSair(store.getState().pendentes)) return;
      evento.preventDefault();
      evento.returnValue = "";
    };
    window.addEventListener("beforeunload", aoSair);
    /*
      D-15: nenhuma âncora, em tela nenhuma, leva a um id que o servidor ainda não
      confirmou. "Pendente" é derivado de `data` menos `confirmado`; a guarda não
      guarda lista nenhuma, pergunta a cada clique (guarda-de-navegacao.ts).
    */
    const removerGuarda = instalarGuardaDeNavegacao(
      {
        idsPendentes: () => idsNaoConfirmados(store.getState().data, store.getState().confirmado),
        assinar: (ouvinte) => store.subscribe(ouvinte),
      },
      document,
    );
    return () => {
      window.clearTimeout(intervalo);
      document.removeEventListener("visibilitychange", verificar);
      window.removeEventListener("focus", verificar);
      window.removeEventListener("beforeunload", aoSair);
      removerGuarda();
    };
  }, [store]);
  return null;
}

function useStore<T>(selector: (state: StoreShape) => T): T {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useStore fora de <StoreProvider>: a casca não montou o store desta árvore.");
  return useZustandStore(store, selector);
}

/**
 * Reads a slice of the data. The revision is part of the subscription so the
 * selector re-runs after every operation.
 */
export function useData<T>(selector: (data: DataState) => T): T {
  /*
    A revisão é assinada de verdade, não só lida: o selector devolve fatias do
    mesmo grafo mutado no lugar, e o zustand compara com `Object.is` — quem
    devolvia `data` (a mesma referência) nunca re-renderizava por conta da
    operação, só por um `setState` local que viesse junto. Assinando a revisão,
    cada `run` re-renderiza quem lê.
  */
  const revision = useStore((state) => state.revision);
  const data = useStore((state) => state.data);
  void revision;
  return selector(data);
}

/** O Membro da sessão — resolvido do Usuário autenticado, nunca escolhido. */
export function useSession(): { memberId: Id; userId: string | undefined } {
  const memberId = useStore((state) => state.session.memberId);
  const userId = useStore((state) => state.session.userId);
  return { memberId, userId };
}

/** The acting member's record, for headers and permission checks. */
export function useCurrentMember() {
  const memberId = useStore((state) => state.session.memberId);
  return useData((data) => data.members.find((m) => m.id === memberId));
}

export function useRun() {
  return useStore((state) => state.run);
}

/** `run()` com a confirmação do servidor — ver `StoreShape.runConfirmado`. */
export function useRunConfirmado() {
  return useStore((state) => state.runConfirmado);
}

export function useLastResult() {
  return useStore((state) => state.lastResult);
}

/**
 * Quantas gravações aceitas pela cópia ainda esperam o servidor (D-16). A tela
 * que avisou um gesto seu na hora sabe por aqui quando a resposta já veio: com
 * zero, o servidor respondeu tudo.
 */
export function usePendentes(): number {
  return useStore((state) => state.pendentes);
}

/**
 * Re-hidrata do servidor (`GET /estado`). Para o que gravou por uma rota que
 * não é `run()` — o anexo enviado ao Storage, por exemplo — e precisa ver o
 * resultado na tela.
 */
export function useRehidratar() {
  return useStore((state) => state.rehidratar);
}

/**
 * Segunda passada (U-005) — a sincronia com o servidor, para a faixa da casca:
 * `semConexao` depois de `LIMIAR_SEM_SINCRONIA` leituras de fundo seguidas que
 * falharam (some na primeira que dá certo), a hora da última boa e o "Tentar de
 * novo" (`tentarSincronizar`). Só assina o que a faixa mostra.
 */
export function useSincronia(): {
  readonly semConexao: boolean;
  readonly ultimaLeituraBoaEm: number;
  readonly tentarDeNovo: () => Promise<boolean>;
  /** Revisão do U-005: a leitura de fundo achou a sessão acabada (sem token, ou 401); a faixa pede para entrar de novo. */
  readonly sessaoExpirada: boolean;
} {
  const semConexao = useStore((state) => state.falhasDeLeitura >= LIMIAR_SEM_SINCRONIA);
  const ultimaLeituraBoaEm = useStore((state) => state.ultimaLeituraBoaEm);
  const tentarDeNovo = useStore((state) => state.tentarSincronizar);
  const sessaoExpirada = useStore((state) => state.sessaoExpirada);
  return { semConexao, ultimaLeituraBoaEm, tentarDeNovo, sessaoExpirada };
}

export { operations };

const NENHUM_ID: ReadonlySet<Id> = new Set<Id>();

/**
 * D-15 — "pendente" é DERIVADO, nunca guardado: o id que está em `data` e ainda
 * não está em `confirmado` (o servidor ainda não devolveu o registro). Vale para
 * toda coleção-array do estado, então serve a qualquer registro, não só aos da
 * Estrutura. Sem gravação otimista a caminho, `data` é o MESMO objeto que
 * `confirmado` (copy-on-write, D-13) e o conjunto é vazio sem varrer nada.
 *
 * O id local pode não ser o do servidor (a ponte do Agente e outras gravações
 * consomem ids): por isso a tela não abre nem leva a um registro pendente. Quem
 * guarda a navegação (12-09) recebe `() => idsNaoConfirmados(data, confirmado)`.
 */
export function idsNaoConfirmados(data: DataState, confirmado: DataState): ReadonlySet<Id> {
  if (data === confirmado) return NENHUM_ID;
  const pendentes = new Set<Id>();
  const doConfirmado = confirmado as unknown as Record<string, unknown>;
  for (const [colecao, valor] of Object.entries(data)) {
    if (!Array.isArray(valor)) continue;
    const confirmados = new Set<unknown>();
    const outra = doConfirmado[colecao];
    if (Array.isArray(outra)) {
      for (const registro of outra) {
        if (registro && typeof registro === "object" && "id" in registro) confirmados.add((registro as { readonly id: unknown }).id);
      }
    }
    for (const registro of valor) {
      if (!registro || typeof registro !== "object" || !("id" in registro)) continue;
      const id = (registro as { readonly id: Id }).id;
      if (!confirmados.has(id)) pendentes.add(id);
    }
  }
  return pendentes;
}

/** O último conjunto de cada `data`: a árvore tem um hook por linha e todas leem o mesmo conjunto. */
const conjuntoPorData = new WeakMap<DataState, { readonly confirmado: DataState; readonly revision: number; readonly conjunto: ReadonlySet<Id> }>();

/**
 * Os ids que a tela mostra e o servidor ainda não confirmou (D-15), memorizados
 * pela revisão: `aplicarDiferenca` muta `confirmado` em lugar, então só as
 * referências não bastam para saber que o conjunto envelheceu. Sem gravação a
 * caminho (`data === confirmado`) a varredura nem acontece.
 */
export function useIdsNaoConfirmados(): ReadonlySet<Id> {
  const revision = useStore((state) => state.revision);
  const data = useStore((state) => state.data);
  const confirmado = useStore((state) => state.confirmado);
  if (data === confirmado) return NENHUM_ID;
  const guardado = conjuntoPorData.get(data);
  if (guardado && guardado.confirmado === confirmado && guardado.revision === revision) return guardado.conjunto;
  const conjunto = idsNaoConfirmados(data, confirmado);
  conjuntoPorData.set(data, { confirmado, revision, conjunto });
  return conjunto;
}
