"use client";

/**
 * Conversas do CRM, lidas e gravadas só por HTTP (D-04): cada função aqui é uma
 * rota de `apps/api` (`rotas/crm/conversas.ts`) atrás de `chamarCrm`. Nenhum
 * arquivo do web importa o workspace da api — o contrato é o JSON e os tipos de
 * `@n1/dominio/crm/*`.
 *
 * As chaves de SWR começam por `/conversas` para que `invalidarCrm("/conversas")`
 * alcance a lista e a ficha de uma vez depois de cada gravação. A invalidação
 * só acontece no sucesso: numa recusa (a segunda `resolverConversa` de uma
 * Conversa já resolvida, por exemplo) a `ErroDeApi` sobe com `status` e `codigo`
 * e o cache segue como estava.
 *
 * Uma exceção, de propósito: a leitura (`marcarConversa` só com `lidaAte`) roda
 * a cada abertura do fio e NÃO invalida a lista inteira — só a chave da própria
 * Conversa. A lista de não lidas se renova no ritmo dela. `marcarComoLida` (WP3,
 * o fio a chama ao abrir) zera o contador da Conversa nas listas em cache sem
 * relê-las, desconta-a do `total` das listas só de não lidas e relê só as
 * contagens de não lidas (as consultas de uma linha).
 */

import { useCallback } from "react";
import useSWR, { mutate as mutarGlobal, useSWRConfig, type ScopedMutator } from "swr";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type {
  Atribuicao,
  ConversaDetalhada,
  ConversaNaLista,
  EdicaoDeMarcacao,
  EstadoDaConversa,
  MarcacaoDaConversa,
  NovaConversa,
  SituacaoDaConversa,
} from "@n1/dominio/crm/conversas";
import type { Mensagem } from "@n1/dominio/crm/mensagens";
import { chamarCrm, ErroDeApi, invalidarCrm } from "./cliente-crm";

/** O filtro da lista de Conversas; `naoLidas` e `comEstrela` são sempre do Membro da sessão (a api decide). */
export interface FiltroDeConversasNaTela {
  readonly estado?: EstadoDaConversa;
  readonly canalId?: string;
  readonly contatoId?: string;
  /** Sessão 6: a Conversa de um Grupo (uma por Grupo e Canal fora da lixeira). */
  readonly grupoId?: string;
  readonly situacao?: SituacaoDaConversa;
  readonly naoLidas?: boolean;
  readonly comEstrela?: boolean;
  readonly atribuidoId?: string;
  readonly filaId?: string;
  readonly q?: string;
  readonly limite?: number;
  readonly deslocamento?: number;
}

export interface RespostaDaListaDeConversas {
  readonly ok: true;
  readonly itens: ConversaNaLista[];
  readonly total: number;
}

/**
 * `/conversas?estado=…&…&limite=…&deslocamento=…` — a mesma forma para a lista e
 * para a invalidação. A ordem das chaves é fixa (não depende da ordem das
 * propriedades do objeto), então um filtro tem um só item de cache.
 */
export function chaveDeConversas(filtro: FiltroDeConversasNaTela): string {
  const parametros = new URLSearchParams();
  parametros.set("estado", filtro.estado ?? "ativo");
  if (filtro.canalId !== undefined) parametros.set("canalId", filtro.canalId);
  if (filtro.contatoId !== undefined) parametros.set("contatoId", filtro.contatoId);
  if (filtro.grupoId !== undefined) parametros.set("grupoId", filtro.grupoId);
  if (filtro.situacao !== undefined) parametros.set("situacao", filtro.situacao);
  if (filtro.naoLidas !== undefined) parametros.set("naoLidas", String(filtro.naoLidas));
  if (filtro.comEstrela !== undefined) parametros.set("comEstrela", String(filtro.comEstrela));
  if (filtro.atribuidoId !== undefined) parametros.set("atribuidoId", filtro.atribuidoId);
  if (filtro.filaId !== undefined) parametros.set("filaId", filtro.filaId);
  const busca = (filtro.q ?? "").trim();
  if (busca !== "") parametros.set("q", busca);
  parametros.set("limite", String(filtro.limite ?? LIMITES_CRM.paginaPadrao));
  parametros.set("deslocamento", String(filtro.deslocamento ?? 0));
  return `/conversas?${parametros.toString()}`;
}

export function chaveDaConversa(id: string): string {
  return `/conversas/${id}`;
}

/** Recusa 4xx não melhora ao repetir (um 404, por exemplo): só rede e 5xx tentam de novo. */
function valeRepetir(erro: Error): boolean {
  return !(erro instanceof ErroDeApi) || erro.status === 0 || erro.status >= 500;
}

/** `pausado` não lê nada (a Busca só consulta a lixeira quando a pessoa pede). */
export function useConversas(filtro: FiltroDeConversasNaTela, opcoes: { readonly pausado?: boolean } = {}) {
  const chave = chaveDeConversas(filtro);
  // `keepPreviousData`: "Mostrar mais" e a troca de aba mudam a chave sem piscar o esqueleto.
  return useSWR<RespostaDaListaDeConversas, Error>(opcoes.pausado ? null : chave, (k: string) => chamarCrm<RespostaDaListaDeConversas>(k), {
    keepPreviousData: true,
    shouldRetryOnError: valeRepetir,
  });
}

/**
 * A chave tem resposta PRÓPRIA no cache? Com `keepPreviousData`, enquanto a chave
 * nova não tem dados, o SWR devolve os da chave anterior: a troca de aba não pisca,
 * mas o que está à vista não é a lista pedida. Quem precisa distinguir (a falha da
 * chave nova não pode mostrar a lista da aba de antes como se fosse desta) pergunta
 * aqui. Lido a cada render, e o SWR renderiza de novo quando a chave muda de estado.
 */
export function useTemRespostaDaChave(chave: string): boolean {
  const { cache } = useSWRConfig();
  return cache.get(chave)?.data !== undefined;
}

/** A Conversa com o resumo do Canal. O 404 da api fica em `error` (`ErroDeApi`): a página decide o que mostrar. */
export function useConversa(id: string | undefined) {
  return useSWR<ConversaDetalhada, Error>(
    id === undefined ? null : chaveDaConversa(id),
    async (chave: string) => (await chamarCrm<{ ok: true; dados: ConversaDetalhada }>(chave)).dados,
    { shouldRetryOnError: valeRepetir },
  );
}

type Verbo = "POST" | "PUT";

async function gravar<T>(caminho: string, verbo: Verbo, prefixoInvalidado: string, corpo?: unknown): Promise<T> {
  const resposta = await chamarCrm<{ ok: true; dados: T }>(caminho, {
    method: verbo,
    ...(corpo !== undefined ? { corpo } : {}),
  });
  await invalidarCrm(prefixoInvalidado);
  return resposta.dados;
}

/** Abre a Conversa COM a primeira Mensagem, numa transação (INV-CXE-05). */
export async function abrirConversa(entrada: NovaConversa): Promise<ConversaDetalhada & { readonly primeiraMensagem: Mensagem }> {
  return gravar("/conversas", "POST", "/conversas", entrada);
}

export async function resolverConversa(id: string): Promise<ConversaDetalhada> {
  return gravar(`${chaveDaConversa(id)}/resolver`, "POST", "/conversas");
}

export async function reabrirConversa(id: string): Promise<ConversaDetalhada> {
  return gravar(`${chaveDaConversa(id)}/reabrir`, "POST", "/conversas");
}

/** Atribui a um Membro ou Agente; `null` tira a atribuição. */
export async function atribuirConversa(id: string, atribuido: Atribuicao): Promise<ConversaDetalhada> {
  return gravar(`${chaveDaConversa(id)}/atribuir`, "POST", "/conversas", { atribuido });
}

/** Troca o Contato da Conversa (3.2.5); `resolverExistente` resolve a que já ocupa o par. */
export async function moverConversa(id: string, contatoId: string, resolverExistente?: boolean): Promise<ConversaDetalhada> {
  return gravar(`${chaveDaConversa(id)}/mover`, "POST", "/conversas", {
    contatoId,
    ...(resolverExistente !== undefined ? { resolverExistente } : {}),
  });
}

/**
 * Estrela e leitura do PRÓPRIO Membro. Só `lidaAte` (abrir o fio) invalida a
 * chave da Conversa; com `estrela` a lista muda de composição e é invalidada.
 */
export async function marcarConversa(id: string, edicao: EdicaoDeMarcacao): Promise<MarcacaoDaConversa> {
  const soLeitura = edicao.estrela === undefined;
  return gravar(`${chaveDaConversa(id)}/marcacao`, "PUT", soLeitura ? chaveDaConversa(id) : "/conversas", edicao);
}

const PREFIXO_DA_LISTA = "/conversas?";

/** Uma chave de LISTA (`/conversas?…`), não a de uma Conversa (`/conversas/<id>`). */
function ehChaveDeLista(chave: unknown): chave is string {
  return typeof chave === "string" && chave.startsWith(PREFIXO_DA_LISTA);
}

/** Uma lista só de não lidas (`naoLidas=true`), de qualquer tamanho: a página da aba e o recorte de 200 da tela. */
function ehListaDeNaoLidas(chave: unknown): boolean {
  if (!ehChaveDeLista(chave)) return false;
  return new URLSearchParams(chave.slice(PREFIXO_DA_LISTA.length)).get("naoLidas") === "true";
}

/** A contagem de não lidas (as abas da Caixa, o Início): a consulta de uma linha com `naoLidas=true`. */
function ehContagemDeNaoLidas(chave: unknown): boolean {
  if (!ehListaDeNaoLidas(chave)) return false;
  return new URLSearchParams((chave as string).slice(PREFIXO_DA_LISTA.length)).get("limite") === "1";
}

/**
 * A lista em cache com a Conversa `id` lida: o `naoLidas` dela passa a 0 e, numa
 * lista só de não lidas, o `total` desconta a Conversa que deixou de ser não lida
 * (ela continua na página, sob o cursor de quem a abriu, mas não conta mais). A
 * lista sem a Conversa, ou com ela já lida, volta a MESMA, sem mudança.
 */
function comALida(id: string, soNaoLidas: boolean) {
  return (atual: RespostaDaListaDeConversas | undefined): RespostaDaListaDeConversas | undefined => {
    if (!atual || !atual.itens.some((conversa) => conversa.id === id && conversa.naoLidas > 0)) return atual;
    return {
      ...atual,
      itens: atual.itens.map((conversa) => (conversa.id === id ? { ...conversa, naoLidas: 0 } : conversa)),
      ...(soNaoLidas ? { total: Math.max(0, atual.total - 1) } : {}),
    };
  };
}

/**
 * WP3 — abrir o fio marca a Conversa como lida pelo Membro da sessão até
 * `lidaAte` (o `criadoEm` da recebida mais recente que o fio mostra): é o
 * `marcarConversa` de sempre (`PUT /conversas/:id/marcacao`), e depois dele a
 * tela fica coerente SEM reler tudo:
 *   - nas listas de Conversas em cache, o `naoLidas` desta passa a 0, sem ida à
 *     api (o contador do cartão some na hora);
 *   - nas listas só de não lidas (a página da aba "Não lidos" e o recorte de 200
 *     dos escopos que a tela recorta), o `total` desconta a Conversa: a linha
 *     "N Conversas" e o contador da aba dizem o mesmo número, e a Conversa aberta
 *     não some da lista sob o cursor;
 *   - as contagens de uma linha (`naoLidas=true&limite=1`), que não trazem a
 *     Conversa para descontar, são relidas.
 * `mutar` é o `mutate` do cache que a tela usa (`useSWRConfig()`); sem ele, o
 * global. Uma recusa da api sobe e nada muda no cache.
 */
export async function marcarComoLida(id: string, lidaAte: string, mutar: ScopedMutator = mutarGlobal): Promise<MarcacaoDaConversa> {
  const marcacao = await marcarConversa(id, { lidaAte });
  await mutar((chave) => ehChaveDeLista(chave) && !ehListaDeNaoLidas(chave), comALida(id, false), { revalidate: false });
  await mutar((chave) => ehListaDeNaoLidas(chave) && !ehContagemDeNaoLidas(chave), comALida(id, true), { revalidate: false });
  await mutar(ehContagemDeNaoLidas);
  return marcacao;
}

/** `marcarComoLida` no cache de quem chama (o `SWRConfig` da tela), com identidade estável para um efeito. */
export function useMarcarComoLida(): (id: string, lidaAte: string) => Promise<MarcacaoDaConversa> {
  const { mutate } = useSWRConfig();
  return useCallback((id: string, lidaAte: string) => marcarComoLida(id, lidaAte, mutate), [mutate]);
}

/**
 * WP3 — a Conversa que acabou de nascer (a primeira Mensagem a abriu) vai ao cache
 * de quem chama ANTES de a tela navegar até ela: a página da Conversa nova abre
 * com ela, sem o "Carregando a conversa…" no meio. Sem revalidar: é o que a api
 * acabou de devolver.
 */
export function useGuardarConversaNoCache(): (detalhe: ConversaDetalhada) => void {
  const { mutate } = useSWRConfig();
  return useCallback(
    (detalhe: ConversaDetalhada) => {
      void mutate(chaveDaConversa(detalhe.conversa.id), detalhe, { revalidate: false });
    },
    [mutate],
  );
}

/** Só a Conversa resolvida vai para a lixeira (3.2.6). */
export async function conversaParaLixeira(id: string): Promise<ConversaDetalhada> {
  return gravar(`${chaveDaConversa(id)}/lixeira`, "POST", "/conversas");
}

export async function restaurarConversa(id: string): Promise<ConversaDetalhada> {
  return gravar(`${chaveDaConversa(id)}/restaurar`, "POST", "/conversas");
}
