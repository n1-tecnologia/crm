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
  // Sem sessão, 401, 400, 403, 404, 500, nenhuma chamada, o navegador sem rede: o servidor disse não ao pedido (ou
  // ele nem saiu), e nada foi gravado. Recusa de transporte, não de domínio (essa vem em `diferenca` com `ok: false`).
  | { readonly tipo: "falha"; readonly erro: string; readonly sessaoExpirada?: boolean }
  // Fechamento · Frente A (U-226): o pedido SAIU e não houve resposta (o prazo estourou, a rede caiu depois do
  // envio, 502/503/504 do caminho, o corpo que não chegou inteiro). O servidor PODE ter gravado: quem recebe não
  // supõe nem que gravou nem que não gravou, relê o estado e confere (`store.ts`).
  | { readonly tipo: "incerta"; readonly erro: string };

/**
 * U-226 — os três desfechos de uma gravação. "confirmada": o servidor gravou (ou, em memória, a cópia virou o
 * estado). "recusada": ele respondeu que não, por regra do domínio, validação, conflito ou sessão, e nada mudou
 * lá (D-14: a tela desfaz). "incerta": o pedido saiu e a resposta não veio; só uma releitura diz o que houve.
 */
export type DesfechoDaGravacao = "confirmada" | "recusada" | "incerta";

export function desfechoDaGravacao(resposta: RespostaDeGravacao): DesfechoDaGravacao {
  switch (resposta.tipo) {
    case "diferenca":
    case "estado":
      return resposta.resultado.ok ? "confirmada" : "recusada";
    case "incerta":
      return "incerta";
    case "conflito":
    case "falha":
      return "recusada";
  }
}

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

/**
 * Segunda passada (revisão do U-005) — a pergunta da revisão dizendo POR QUE não
 * deu para saber: `semSessao` quando não há token (a sessão venceu, ou a pessoa
 * saiu da conta, noutra aba inclusive) ou o servidor respondeu 401; `falha` na
 * rede caída, no prazo, em outro erro HTTP e no corpo estranho. A sessão que
 * acabou não é queda do servidor: "Tentar de novo" não a resolve, entrar de novo
 * resolve.
 */
export type LeituraDaRevisao =
  | { readonly tipo: "revisao"; readonly revisao: number }
  | { readonly tipo: "semSessao" }
  | { readonly tipo: "falha" }
  // Fechamento · Frente A (resto do U-005): 403, o Membro suspenso, removido ou fora do Espaço. O servidor está de
  // pé e respondeu; quem perdeu o acesso não volta a ler com "Tentar de novo". `motivo` é a frase da api.
  | { readonly tipo: "semAcesso"; readonly motivo: string }
  // O token não chegou dentro do prazo (o login renovando a sessão sem responder): o pedido nem saiu, então não diz
  // nada do servidor. Não é a sessão que acabou (sem token, 401) nem a queda do servidor.
  | { readonly tipo: "sessaoLenta" };

export interface Transporte {
  /**
   * D-11: as duas implementações reais (`transporteHttp`, `transporteEmMemoria`)
   * devolvem SEMPRE a lista de respostas, uma por chamada, na ordem das
   * chamadas. A união com uma resposta só existe para as fakes de teste do
   * store, que devolvem uma resposta e continuam valendo sem edição (decisão da
   * Open Question 2 da Fase 12); `store.ts` normaliza com `Array.isArray`.
   */
  gravar(pedido: PedidoDeGravacao): Promise<RespostaDeGravacao | readonly RespostaDeGravacao[]>;
  /**
   * `sessaoExpirada` (revisão do U-005): a falha é a sessão (sem token, ou 401), não o servidor. `semAcesso`
   * (Fechamento · Frente A): 403, e o `erro` é a frase da api. `sessaoLenta`: o token não chegou a tempo.
   */
  hidratar(): Promise<
    | EstadoDoServidor
    | { readonly tipo: "falha"; readonly erro: string; readonly sessaoExpirada?: boolean; readonly semAcesso?: boolean; readonly sessaoLenta?: boolean }
  >;
  /**
   * Checklist E2 — só a revisão do Espaço no servidor (`GET /estado/revisao`),
   * para a tela saber se alguém (a ponte, o `automation/`, outra pessoa)
   * gravou. `undefined` quando não deu para saber. Opcional: as rotas
   * públicas não têm servidor.
   */
  revisaoAtual?(): Promise<number | undefined>;
  /**
   * Revisão do U-005 — a mesma pergunta de `revisaoAtual`, dizendo por que não
   * deu para saber (`LeituraDaRevisao`). Opcional: sem ela, o store pergunta por
   * `revisaoAtual` e conta o `undefined` como leitura que falhou.
   */
  lerRevisao?(): Promise<LeituraDaRevisao>;
  /**
   * Fase 18 (D-18-09): os arquivados e a lixeira que a carga normal deixou de levar, por `GET /estado/inativos`.
   * Opcional como `revisaoAtual`: as rotas públicas não têm servidor, e sem ele não há nada a acrescentar.
   */
  inativos?(parte: ParteInativa, lista?: string): Promise<RespostaDeInativos>;
  /**
   * Fase 18 (D-18-01): a estrutura do Espaço (`GET /estado/estrutura`): o `DataState` sem Tarefas além das compartilhadas
   * e sem Atividade de Tarefa. É a carga do modo `fatiado`, no lugar de `hidratar`. Opcional como `inativos`.
   */
  estrutura?(): Promise<(EstadoDoServidor & { readonly fatiado: true }) | FalhaDaLeituraDoEstado>;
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
export const PRAZO_DO_PEDIDO_MS = 45_000;
const FRASE_DO_PRAZO = "O servidor demorou demais para responder.";
const FRASE_DA_SESSAO_LENTA = "A sessão demorou demais para responder. Tente de novo.";
const SEM_TOKEN_A_TEMPO = Symbol("sem-token-a-tempo");

/*
  Fechamento · Frente A (U-226): as frases da gravação INCERTA. Cada uma diz por que a resposta não veio, nunca
  que nada foi gravado: o pedido já tinha saído.
*/
const FRASE_DA_REDE = "A conexão com o servidor caiu antes da resposta.";
const FRASE_DO_CAMINHO = "O servidor ficou indisponível antes de responder.";
const FRASE_DO_CORPO = "A resposta do servidor chegou incompleta.";
/**
 * Revisão do fechamento (Frente A): o navegador que já se sabe sem rede não manda o pedido. É recusa, não incerta:
 * nada saiu, e a tela pode dizer isso (a criação sai da Lista e pode ser feita de novo sem duplicar).
 */
export const FRASE_SEM_INTERNET = "Sem conexão com a internet: nada foi enviado.";
/** A 403 sem frase no corpo (a api sempre manda uma; isto é só a reserva). */
const FRASE_SEM_ACESSO = "Você não tem mais acesso a este Espaço de Trabalho.";

/**
 * 502, 503 e 504: quem responde é o caminho (o proxy, o balanceador), não a api. O pedido pode ter chegado a ela
 * e ser gravado depois (o 504 é exatamente isso: a api não respondeu a tempo ao proxy). O 500 continua recusa:
 * ele vem da api, que desfaz a transação na exceção.
 */
const DO_CAMINHO: ReadonlySet<number> = new Set([502, 503, 504]);

/**
 * U-226 — quanto tempo, depois de uma gravação ficar INCERTA, uma releitura sem o registro ainda não prova que
 * ele não foi gravado. A api desiste muito antes disso (`query_timeout` de 30 s, `lock_timeout` de 10 s e
 * `statement_timeout` de 24 s por instrução, mais a espera de 10 s por uma conexão), mas a gravação que estava a
 * caminho pode confirmar DEPOIS de a resposta se perder: o proxy da auditoria abortou em 30 s e as Tarefas
 * nasceram mesmo assim. O dobro do prazo do cliente, contado de quando a tela soube que ficou sem resposta.
 */
export const JANELA_DA_GRAVACAO_INCERTA_MS = 2 * PRAZO_DO_PEDIDO_MS;

function estourouOPrazo(erro: unknown): boolean {
  return erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "AbortError");
}

/**
 * O navegador diz que está sem rede (`navigator.onLine === false`): um pedido agora nem sairia. Só vale ANTES do
 * envio: depois dele, o Wi-Fi que caiu não diz se o pedido chegou à api (por isso o `catch` do `fetch` não pergunta
 * isto). `true` não garante rede (o navegador só sabe da placa), e fora do navegador não há o que perguntar.
 */
function semRedeNoNavegador(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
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
  // Antes de tudo (o token também pode ir à rede): sem rede no navegador, nada sai, e isso é recusa, não incerta.
  if (semRedeNoNavegador()) return { tipo: "falha", erro: FRASE_SEM_INTERNET };
  const token = await tokenComPrazo(obterToken);
  if (token === SEM_TOKEN_A_TEMPO) return { tipo: "falha", erro: FRASE_DA_SESSAO_LENTA };
  if (!token) {
    return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true };
  }

  // Montado antes do `fetch`: um argumento que não serializa nunca sai, e isso é recusa (nada foi gravado), não incerta.
  let corpoDoPedido: string;
  try {
    corpoDoPedido = JSON.stringify({ args: serializarArgumentos(chamada.args), revisao });
  } catch {
    return { tipo: "falha", erro: "Não deu para montar o pedido desta alteração: nada foi enviado." };
  }
  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}/operacoes/${chamada.nome}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: corpoDoPedido,
      signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS),
    });
  } catch (erro) {
    // U-226: o `fetch` não diz se o pedido chegou à api antes de a rede cair (o proxy que aborta em 30 s, o Wi-Fi
    // que some). Prazo estourado ou rede caída, o servidor PODE ter gravado: incerta, nunca "não gravou".
    return { tipo: "incerta", erro: estourouOPrazo(erro) ? FRASE_DO_PRAZO : FRASE_DA_REDE };
  }

  if (resposta.status === 409) {
    return { tipo: "conflito", erro: (await corpoDeErro(resposta)) ?? "Outra alteração entrou antes desta." };
  }
  if (resposta.status === 401) {
    return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true };
  }
  if (DO_CAMINHO.has(resposta.status)) return { tipo: "incerta", erro: FRASE_DO_CAMINHO };
  if (!resposta.ok) {
    return { tipo: "falha", erro: (await corpoDeErro(resposta)) ?? "O servidor não respondeu." };
  }

  let corpo: CorpoDeOperacao;
  try {
    corpo = (await resposta.json()) as CorpoDeOperacao;
  } catch (erro) {
    // A api respondeu 200: ela rodou a operação, e só o corpo (que diria se gravou ou recusou) não chegou inteiro.
    return { tipo: "incerta", erro: estourouOPrazo(erro) ? FRASE_DO_PRAZO : FRASE_DO_CORPO };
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
 * A falha de uma leitura do estado (`GET /estado`, `GET /estado/estrutura`), com o porquê quando se sabe (U-005):
 * `sessaoExpirada` (sem token, ou 401): a falha é a sessão, não o servidor. `semAcesso` (Fechamento · Frente A): 403,
 * e o `erro` é a frase da api. `sessaoLenta`: o token não chegou a tempo, o pedido nem saiu.
 */
export type FalhaDaLeituraDoEstado = {
  readonly tipo: "falha";
  readonly erro: string;
  readonly sessaoExpirada?: boolean;
  readonly semAcesso?: boolean;
  readonly sessaoLenta?: boolean;
};

/**
 * `GET <caminho>` com o Bearer e o prazo de sempre, devolvendo o estado do Espaço (`GET /estado` e `GET /estado/estrutura`
 * têm a mesma forma). Nunca lança por rede: a falha vira `{ tipo: "falha" }`, com o motivo da sessão quando é ela.
 */
async function lerEstadoDaApi(
  apiUrl: string,
  obterToken: () => Promise<string | undefined>,
  caminho: string,
): Promise<EstadoDoServidor | FalhaDaLeituraDoEstado> {
  const token = await tokenComPrazo(obterToken);
  if (token === SEM_TOKEN_A_TEMPO) return { tipo: "falha", erro: FRASE_DA_SESSAO_LENTA, sessaoLenta: true };
  if (!token) return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true };

  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}${caminho}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS) });
  } catch (erro) {
    return { tipo: "falha", erro: estourouOPrazo(erro) ? FRASE_DO_PRAZO : "Sem conexão com o servidor." };
  }
  if (resposta.status === 401) {
    return { tipo: "falha", erro: "Sua sessão expirou. Entre de novo.", sessaoExpirada: true };
  }
  if (resposta.status === 403) {
    return { tipo: "falha", erro: (await corpoDeErro(resposta)) ?? FRASE_SEM_ACESSO, semAcesso: true };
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

  /** `GET /estado/revisao`, com o porquê de não saber (revisão do U-005). Nunca lança. */
  async function lerRevisao(): Promise<LeituraDaRevisao> {
    const token = await tokenComPrazo(obterToken);
    // Fechamento · Frente A: o token que não chega a tempo é da sessão (o pedido nem saiu), não queda do servidor.
    if (token === SEM_TOKEN_A_TEMPO) return { tipo: "sessaoLenta" };
    if (!token) return { tipo: "semSessao" };
    try {
      const resposta = await fetch(`${apiUrl}/estado/revisao`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(PRAZO_DO_PEDIDO_MS) });
      if (resposta.status === 401) return { tipo: "semSessao" };
      // O 403 é a api de pé dizendo que este Membro não lê mais aqui (suspenso, removido): a frase é a dela.
      if (resposta.status === 403) return { tipo: "semAcesso", motivo: (await corpoDeErro(resposta)) ?? FRASE_SEM_ACESSO };
      if (!resposta.ok) return { tipo: "falha" };
      const { revisao } = (await resposta.json()) as { revisao?: unknown };
      return typeof revisao === "number" && Number.isFinite(revisao) ? { tipo: "revisao", revisao } : { tipo: "falha" };
    } catch {
      return { tipo: "falha" };
    }
  }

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
        // Só a confirmada deixa a próxima sair: depois de uma recusa ou de uma incerta, a seguinte não vai.
        if (desfechoDaGravacao(resposta) !== "confirmada") break;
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

    // Sem saber por quê: `undefined` em toda leitura que não trouxe a revisão (a sessão inclusive), como sempre foi.
    async revisaoAtual() {
      const leitura = await lerRevisao();
      return leitura.tipo === "revisao" ? leitura.revisao : undefined;
    },

    lerRevisao,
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
