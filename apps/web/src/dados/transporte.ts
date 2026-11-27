/**
 * `Transporte` é a fronteira entre `store.ts` e o resto do mundo: como o
 * híbrido de D-05 grava o que a cópia aceitou, e como a carga inicial
 * re-hidrata quando o servidor avisa que a revisão local ficou para trás
 * (D-06). Existe como interface — não um `fetch` direto dentro de `store.ts`
 * — por dois motivos: o store fica testável sem rede real (`store.test.ts`
 * injeta um transporte falso), e as rotas públicas (`/f/<segredo>`,
 * `/p/<segredo>`) continuam funcionando em memória até que OQ-PF-01 decida
 * em nome de quem uma resposta anônima age (Deferred Ideas, `01-CONTEXT.md`)
 * — hoje `submitForm` não é uma operação registrada, então não há o que
 * mandar ao servidor por essa via.
 *
 * `transporteHttp` é a ÚNICA implementação de produção — o que fala de
 * verdade com o `apps/api` (contrato do Plan 01-04). `transporteEmMemoria`
 * serve só aos testes de tela (as rotas públicas falam com o `apps/api` por
 * `transporte-publico.ts`, sem store).
 */

import type { DataState, OperationResult } from "@n1/dominio/state";
import type { Diferenca, Ordens } from "@n1/dominio";
import type { FatiaDoEstado, ParteInativa } from "@n1/dominio/fatias-do-estado";
import type { Id } from "@n1/dominio/types";
import type { ChamadaDeOperacao } from "@n1/dominio/operations";
import { serializarArgumentos } from "@n1/dominio/operations";

export interface EstadoDoServidor {
  readonly data: DataState;
  readonly revisao: number;
  readonly ordens: Ordens;
  readonly memberId: Id;
  /** PRIV-03 — o contador de ids do estado INTEIRO no servidor; o `data` chega recortado pelo que o Membro alcança. */
  readonly sequencia?: number;
  /** Fase 18 (D-18-01): `GET /estado/estrutura` — o `data` não traz Tarefas além das compartilhadas; as Listas vêm por fatia. */
  readonly fatiado?: true;
}

export type RespostaDeGravacao =
  | {
      readonly tipo: "diferenca";
      readonly resultado: OperationResult<unknown>;
      readonly diferenca: Diferenca;
      readonly revisao: number;
      readonly revisaoAnterior: number;
      readonly sequencia?: number;
    }
  // Caminho do transporte em memória: não há revisão do servidor para
  // divergir dela — a cópia gravada VIRA o estado.
  | { readonly tipo: "estado"; readonly resultado: OperationResult<unknown>; readonly estado: EstadoDoServidor }
  // 409 — revisão defasada esgotou as tentativas da Unidade de Trabalho.
  | { readonly tipo: "conflito"; readonly erro: string }
  // Rede, 401/403/404/500 — falha de transporte, não recusa de domínio. `incerta`:
  // o prazo estourou depois de o pedido sair, então o servidor PODE ter gravado —
  // quem recebe re-hidrata em vez de supor que nada mudou.
  | { readonly tipo: "falha"; readonly erro: string; readonly sessaoExpirada?: boolean; readonly incerta?: boolean };

export interface PedidoDeGravacao {
  readonly chamadas: readonly ChamadaDeOperacao[];
  readonly revisao: number;
  readonly copia: DataState;
  /** O `OperationResult` que a cópia calculou — o transporte em memória o devolve de volta, já que não há servidor para recalculá-lo. */
  readonly resultado: OperationResult<unknown>;
}

/**
 * Fase 18 (D-18-09): o que `GET /estado/inativos` responde. `semRota` é a api de antes do corte (404): ela
 * ainda manda os inativos em `GET /estado`, então "nada a acrescentar" — a carga cai sozinha para o modo inteiro (D-18-11). Só a Busca de Tarefas não tem ramo para a api velha: na publicação a api sobe primeiro.
 */
export type RespostaDeInativos =
  | { readonly tipo: "fatia"; readonly revisao: number; readonly sequencia: number; readonly fatia: FatiaDoEstado }
  | { readonly tipo: "semRota" }
  | { readonly tipo: "falha"; readonly erro: string };

/**
 * Fase 18 (D-18-01, D-18-08): o que `GET /listas/:listId/tarefas`, `GET /tarefas/:taskId` e `POST /tarefas/por-ids`
 * respondem. `naoEncontrado` é o 404 uniforme: a Lista ou a Tarefa não existe OU o Membro não a pode ver.
 */
export type RespostaDeFatiaDeTarefas =
  | { readonly tipo: "fatia"; readonly revisao: number; readonly sequencia: number; readonly fatia: FatiaDoEstado }
  | { readonly tipo: "naoEncontrado" }
  | { readonly tipo: "falha"; readonly erro: string };

export interface Transporte {
  /**
   * D-11: as duas implementações reais (`transporteHttp`, `transporteEmMemoria`)
   * devolvem SEMPRE a lista de respostas, uma por chamada, na ordem das
   * chamadas. A união com uma resposta só existe para as fakes de teste do
   * store, que devolvem uma resposta e continuam valendo sem edição (decisão da
   * Open Question 2 da Fase 12); `store.ts` normaliza com `Array.isArray`.
   */
  gravar(pedido: PedidoDeGravacao): Promise<RespostaDeGravacao | readonly RespostaDeGravacao[]>;
  hidratar(): Promise<EstadoDoServidor | { readonly tipo: "falha"; readonly erro: string }>;
  /**
   * Checklist E2 — só a revisão do Espaço no servidor (`GET /estado/revisao`),
   * para a tela saber se alguém (a ponte, o `automation/`, outra pessoa)
   * gravou. `undefined` quando não deu para saber. Opcional: as rotas
   * públicas não têm servidor.
   */
  revisaoAtual?(): Promise<number | undefined>;
  /**
   * Fase 18 (D-18-09): os arquivados e a lixeira que a carga normal deixou de levar, por `GET /estado/inativos`.
   * Opcional como `revisaoAtual`: as rotas públicas não têm servidor, e sem ele não há nada a acrescentar.
   */
  inativos?(parte: ParteInativa, lista?: string): Promise<RespostaDeInativos>;
  /**
   * Fase 18 (D-18-01): a estrutura do Espaço (`GET /estado/estrutura`): o `DataState` sem Tarefas além das compartilhadas
   * e sem Atividade de Tarefa. É a carga do modo `fatiado`, no lugar de `hidratar`. Opcional como `inativos`.
   */
  estrutura?(): Promise<(EstadoDoServidor & { readonly fatiado: true }) | { readonly tipo: "falha"; readonly erro: string }>;
  /** `GET /listas/:listId/tarefas`: as Tarefas ativas da Lista, as relacionadas e a Atividade "Status alterado". */
  fatiaDaLista?(listId: Id): Promise<RespostaDeFatiaDeTarefas>;
  /** `GET /tarefas/:taskId`: a Tarefa, as descendentes, os ancestrais, as relacionadas e a Atividade completa. */
  tarefa?(taskId: Id): Promise<RespostaDeFatiaDeTarefas>;
  /** `POST /tarefas/por-ids`: as Tarefas pedidas que o Membro vê (de 1 a 200 ids) e as relacionadas. */
  tarefasPorIds?(ids: readonly Id[]): Promise<RespostaDeFatiaDeTarefas>;
}

/** O teto de ids por `POST /tarefas/por-ids` (a api recusa mais que isso). */
export const MAXIMO_DE_IDS_POR_PEDIDO = 200;

interface CorpoDeOperacao {
  readonly ok: boolean;
  readonly value?: unknown;
  readonly error?: string;
  readonly field?: string;
  readonly diferenca: Diferenca;
  readonly revisao: number;
  readonly revisaoAnterior: number;
  readonly sequencia?: number;
}

async function corpoDeErro(resposta: Response): Promise<string | undefined> {
  try {
    const corpo = (await resposta.json()) as { readonly error?: string };
    return corpo.error;
  } catch {
    return undefined;
  }
}

/**
 * Prazo do cliente para cada pedido, acima do `query_timeout` de 30 s do
 * servidor. A fila de gravações do store é serial (D-16): sem prazo, uma
 * conexão meio-aberta (TCP sem RST, rede móvel) seguraria todas as gravações,
 * a re-hidratação e o poll, com o item em "Salvando…" para sempre.
 */
const PRAZO_DO_PEDIDO_MS = 45_000;
const FRASE_DO_PRAZO = "O servidor demorou demais para responder.";
const FRASE_DA_SESSAO_LENTA = "A sessão demorou demais para responder. Tente de novo.";
const SEM_TOKEN_A_TEMPO = Symbol("sem-token-a-tempo");

function estourouOPrazo(erro: unknown): boolean {
  return erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError");
}

/** `obterToken()` com o mesmo prazo: ele também pode ir à rede (renovar a sessão). */
async function tokenComPrazo(obterToken: () => Promise<string | undefined>): Promise<string | undefined | typeof SEM_TOKEN_A_TEMPO> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<typeof SEM_TOKEN_A_TEMPO>((resolve) => {
    relogio = setTimeout(() => resolve(SEM_TOKEN_A_TEMPO), PRAZO_DO_PEDIDO_MS);
  });
  try {
    return await Promise.race([obterToken(), prazo]);
  } finally {
    clearTimeout(relogio);
  }
}

/**
 * Uma chamada por `POST /operacoes/:nome`. Nunca loga o token; nunca manda
 * para outra origem que não `apiUrl` — as duas coisas seguram T-1-11 (o
 * header `authorization` só existe dentro desta função, fechado sobre
 * `apiUrl` do `transporteHttp`).
 */
async function gravarUma(
  apiUrl: string,
  obterToken: () => Promise<string | undefined>,
  chamada: ChamadaDeOperacao,
  revisao: number,
): Promise<RespostaDeGravacao> {
  const token = await tokenComPrazo(obterToken);
  if (token === SEM_TOKEN_A_TEMPO) return { tipo: "falha", erro: FRASE_DA_SESSAO_LENTA };
  if (!token) {
    return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true };
  }

  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}/operacoes/${chamada.nome}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ args: serializarArgumentos(chamada.args), revisao }),
      signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS),
    });
  } catch (erro) {
    // O pedido já tinha saído: se o prazo estourou, o servidor pode ter gravado.
    if (estourouOPrazo(erro)) return { tipo: "falha", erro: FRASE_DO_PRAZO, incerta: true };
    return { tipo: "falha", erro: "Sem conexão com o servidor." };
  }

  if (resposta.status === 409) {
    return { tipo: "conflito", erro: (await corpoDeErro(resposta)) ?? "Outra alteração entrou antes desta." };
  }
  if (resposta.status === 401) {
    return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true };
  }
  if (!resposta.ok) {
    return { tipo: "falha", erro: (await corpoDeErro(resposta)) ?? "O servidor não respondeu." };
  }

  let corpo: CorpoDeOperacao;
  try {
    corpo = (await resposta.json()) as CorpoDeOperacao;
  } catch (erro) {
    // O prazo cobre também a leitura do corpo; qualquer outro erro (corpo malformado) o store trata.
    if (estourouOPrazo(erro)) return { tipo: "falha", erro: FRASE_DO_PRAZO, incerta: true };
    throw erro;
  }
  const resultado: OperationResult<unknown> = corpo.ok
    ? { ok: true, value: corpo.value }
    : corpo.field === undefined
      ? { ok: false, error: corpo.error ?? "O servidor recusou a operação." }
      : { ok: false, error: corpo.error ?? "O servidor recusou a operação.", field: corpo.field };

  return {
    tipo: "diferenca",
    resultado,
    diferenca: corpo.diferenca,
    revisao: corpo.revisao,
    revisaoAnterior: corpo.revisaoAnterior,
    ...(typeof corpo.sequencia === "number" ? { sequencia: corpo.sequencia } : {}),
  };
}

/**
 * `GET <caminho>` com o Bearer e o prazo de sempre, devolvendo o estado do Espaço (`GET /estado` e `GET /estado/estrutura`
 * têm a mesma forma). Nunca lança por rede: a falha vira `{ tipo: "falha" }`.
 */
async function lerEstadoDaApi(
  apiUrl: string,
  obterToken: () => Promise<string | undefined>,
  caminho: string,
): Promise<EstadoDoServidor | { readonly tipo: "falha"; readonly erro: string }> {
  const token = await tokenComPrazo(obterToken);
  if (token === SEM_TOKEN_A_TEMPO) return { tipo: "falha", erro: FRASE_DA_SESSAO_LENTA };
  if (!token) return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo." };

  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}${caminho}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS) });
  } catch (erro) {
    return { tipo: "falha", erro: estourouOPrazo(erro) ? FRASE_DO_PRAZO : "Sem conexão com o servidor." };
  }
  if (!resposta.ok) {
    return { tipo: "falha", erro: (await corpoDeErro(resposta)) ?? "O servidor não respondeu." };
  }

  let corpo: { data: DataState; revisao: number; ordens: Ordens; sessao: { memberId: Id }; sequencia?: number };
  try {
    corpo = (await resposta.json()) as typeof corpo;
  } catch (erro) {
    if (estourouOPrazo(erro)) return { tipo: "falha", erro: FRASE_DO_PRAZO };
    throw erro;
  }
  return {
    data: corpo.data,
    revisao: corpo.revisao,
    ordens: corpo.ordens,
    memberId: corpo.sessao.memberId,
    ...(typeof corpo.sequencia === "number" ? { sequencia: corpo.sequencia } : {}),
  };
}

/**
 * Uma rota que responde `{ ok, revisao, sequencia, fatia }` (`/estado/inativos`, `/listas/:id/tarefas`, `/tarefas/:id`,
 * `/tarefas/por-ids`). O 404 é `naoEncontrado` e quem chama decide o que ele quer dizer. Um 400 da api sai sem `codigo`
 * (uma consulta estrita demais): a web não depende dele, só da frase.
 */
async function lerFatiaDaApi(
  apiUrl: string,
  obterToken: () => Promise<string | undefined>,
  caminho: string,
  init?: { readonly method: "POST"; readonly headers: Record<string, string>; readonly body: string },
): Promise<RespostaDeFatiaDeTarefas> {
  const token = await tokenComPrazo(obterToken);
  if (token === SEM_TOKEN_A_TEMPO) return { tipo: "falha", erro: FRASE_DA_SESSAO_LENTA };
  if (!token) return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo." };

  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}${caminho}`, {
      ...(init ? { method: init.method, body: init.body } : {}),
      headers: { ...(init?.headers ?? {}), authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS),
    });
  } catch (erro) {
    return { tipo: "falha", erro: estourouOPrazo(erro) ? FRASE_DO_PRAZO : "Sem conexão com o servidor." };
  }
  if (resposta.status === 404) return { tipo: "naoEncontrado" };
  if (!resposta.ok) return { tipo: "falha", erro: (await corpoDeErro(resposta)) ?? "O servidor não respondeu." };

  let corpo: { revisao?: unknown; sequencia?: unknown; fatia?: { colecoes?: unknown; ordens?: unknown } };
  try {
    corpo = (await resposta.json()) as typeof corpo;
  } catch (erro) {
    if (estourouOPrazo(erro)) return { tipo: "falha", erro: FRASE_DO_PRAZO };
    return { tipo: "falha", erro: "O servidor respondeu algo que a tela não entende." };
  }
  const { revisao, sequencia, fatia } = corpo;
  if (typeof revisao !== "number" || !fatia || typeof fatia.colecoes !== "object" || fatia.colecoes === null || typeof fatia.ordens !== "object" || fatia.ordens === null) {
    return { tipo: "falha", erro: "O servidor respondeu algo que a tela não entende." };
  }
  return { tipo: "fatia", revisao, sequencia: typeof sequencia === "number" ? sequencia : 0, fatia: fatia as FatiaDoEstado };
}

/**
 * A implementação de produção: fala com o `apps/api` pelo contrato do
 * Plan 01-04 (`GET /estado`, `POST /operacoes/:nome`).
 */
export function transporteHttp(opcoes: { readonly apiUrl: string; readonly obterToken: () => Promise<string | undefined> }): Transporte {
  const { apiUrl, obterToken } = opcoes;

  return {
    async gravar(pedido) {
      if (pedido.chamadas.length === 0) {
        // Uma tela que muta a cópia sem passar por uma operação do registro
        // (foi o caso da troca de Papel em `configuracoes/membros/[membro]`,
        // hoje `alterarPapelDoMembro`): gravar em silêncio seria mentir para
        // a tela sobre o que persistiu.
        return [{ tipo: "falha", erro: "Esta ação não passa por uma operação do domínio e não foi gravada." }];
      }

      // Mais de uma chamada no mesmo `run` (D-11): cada chamada é uma transação
      // própria no servidor, gravada em sequência, e o cliente aplica as
      // respostas em ordem, encaixando a revisão de uma na seguinte. Hoje
      // nenhuma tela faz duas operações numa closure só (o chat faz dois `run`
      // separados); isto vale como robustez. O `resultado` que a tela usa veio
      // da cópia local; o servidor é a verdade sobre o que persistiu — paramos
      // na primeira resposta que não for `"diferenca"` OU que seja uma recusa de
      // domínio (`diferenca` com `resultado.ok === false`), e a lista termina nela.
      const respostas: RespostaDeGravacao[] = [];
      for (const chamada of pedido.chamadas) {
        const resposta = await gravarUma(apiUrl, obterToken, chamada, pedido.revisao);
        respostas.push(resposta);
        if (resposta.tipo !== "diferenca" || !resposta.resultado.ok) break;
      }
      return respostas;
    },

    hidratar: () => lerEstadoDaApi(apiUrl, obterToken, "/estado"),

    async inativos(parte, lista) {
      const consulta = new URLSearchParams({ parte });
      if (lista !== undefined) consulta.set("lista", lista);
      const r = await lerFatiaDaApi(apiUrl, obterToken, `/estado/inativos?${consulta.toString()}`);
      // A api de antes do corte não conhece a rota (e ainda manda os inativos em `GET /estado`). Uma Lista
      // que o Membro não alcança também responde 404 na api nova: nos dois casos, não há nada a acrescentar.
      if (r.tipo === "naoEncontrado") return { tipo: "semRota" };
      return r;
    },

    async estrutura() {
      const r = await lerEstadoDaApi(apiUrl, obterToken, "/estado/estrutura");
      if ("tipo" in r) return r;
      return { ...r, fatiado: true as const };
    },

    fatiaDaLista: (listId) => lerFatiaDaApi(apiUrl, obterToken, `/listas/${encodeURIComponent(listId)}/tarefas`),

    tarefa: (taskId) => lerFatiaDaApi(apiUrl, obterToken, `/tarefas/${encodeURIComponent(taskId)}`),

    tarefasPorIds: (ids) =>
      lerFatiaDaApi(apiUrl, obterToken, "/tarefas/por-ids", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids }) }),

    async revisaoAtual() {
      const token = await tokenComPrazo(obterToken);
      if (!token || token === SEM_TOKEN_A_TEMPO) return undefined;
      try {
        const resposta = await fetch(`${apiUrl}/estado/revisao`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS) });
        if (!resposta.ok) return undefined;
        const { revisao } = (await resposta.json()) as { revisao?: unknown };
        return typeof revisao === "number" && Number.isFinite(revisao) ? revisao : undefined;
      } catch {
        return undefined;
      }
    },
  };
}

/**
 * O transporte em memória dos testes de tela: sem sessão, sem servidor.
 * `gravar` devolve a própria cópia como o novo estado — não há diff de
 * servidor para aplicar por cima dela. `hidratar` nunca é chamado na prática
 * (o estado inicial vem de quem monta o `StoreProvider`), mas devolve uma
 * falha explícita em vez de lançar, coerente com a interface.
 */
export function transporteEmMemoria(): Transporte {
  return {
    async gravar(pedido) {
      return [
        {
          tipo: "estado",
          resultado: pedido.resultado,
          estado: { data: pedido.copia, revisao: pedido.revisao + 1, ordens: {}, memberId: "" },
        },
      ];
    },
    async hidratar() {
      return { tipo: "falha", erro: "Sem servidor nas rotas públicas." };
    },
  };
}
