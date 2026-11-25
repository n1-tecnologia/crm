"use client";

/**
 * AS CONFERÊNCIAS DE EXCLUSÃO (escritor-C-13): antes do "Confirmar", o diálogo
 * lê o que impediria a exclusão e diz, com os links, o que fazer antes. Sem
 * elas a pessoa confirmava e só então via a recusa da api, sem caminho.
 *
 * Cada conferência é a MESMA regra que a api aplica, refeita com as rotas de
 * leitura que já existem (nenhuma rota nova):
 *
 * - Contato para a Lixeira (D-09): único admin vigente de uma Empresa fora da
 *   lixeira (sem outro admin vigente fora da lixeira) ou Contato de um Negócio
 *   ativo ou arquivado. A frase é `fraseDeContatoBloqueado`, a do domínio.
 * - Contato de vez: qualquer Negócio (também na lixeira), qualquer Conversa
 *   (também na lixeira) e o único admin. Que ele absorveu outros numa
 *   mesclagem a tela não enxerga (a lista nunca traz `mesclado`): o diálogo diz
 *   a regra numa nota e a recusa da api, se vier, fica dentro dele.
 * - Empresa para a Lixeira (RN-EMP-09): Negócio aberto ativo ou arquivado, ou
 *   filial ativa ou arquivada. A frase é `fraseDeEmpresaBloqueada`.
 * - Empresa de vez (RN-EMP-10): qualquer Negócio e qualquer filial.
 *
 * Montadas só com o diálogo aberto: a ficha não paga leitura nenhuma a mais. Uma
 * leitura que falha não trava o gesto: quem decide, então, é a api. Respondem a
 * cada render (o diálogo ignora a resposta igual) e não desenham nada.
 */

import { useEffect } from "react";
import useSWR from "swr";
import type { BloqueiosCrm, EstadoCrm } from "@n1/dominio/crm/comum";
import { fraseDeContatoBloqueado } from "@n1/dominio/crm/contatos";
import { adminsVigentes, fraseDeEmpresaBloqueada, nomeDeExibicaoDaEmpresa, type EmpresaDetalhada } from "@n1/dominio/crm/empresas";
import { chamarCrm, ErroDeApi } from "@/dados/crm/cliente-crm";
import { useContato } from "@/dados/crm/contatos";
import { useConversas } from "@/dados/crm/conversas";
import { useEmpresa } from "@/dados/crm/empresas";
import { useNegocios } from "@/dados/crm/negocios";
import type { ResultadoDaConferencia } from "@/features/crm/ciclo-de-vida";

/** Quantos itens de cada impedimento viram link no diálogo; o resto é "e outros N". */
const ITENS_DO_IMPEDIMENTO = 5;

/** O código do impedimento que a tela achou (não é da api: nunca vai ao servidor). */
const CODIGO = "CONFERENCIA_DA_EXCLUSAO";

type AcaoDeExclusao = "lixeira" | "permanente";

interface Leitura<T> {
  readonly data?: T | undefined;
  readonly error?: unknown;
}

/** Todas responderam? E alguma falhou? Leitura pausada (chave nula) não entra. */
function estadoDasLeituras(leituras: ReadonlyArray<Leitura<unknown> | null>): "lendo" | "falhou" | "pronto" {
  const ativas = leituras.filter((leitura): leitura is Leitura<unknown> => leitura !== null);
  if (ativas.some((leitura) => leitura.error !== undefined)) return "falhou";
  return ativas.every((leitura) => leitura.data !== undefined) ? "pronto" : "lendo";
}

/**
 * Os itens das listas (até `ITENS_DO_IMPEDIMENTO`) e a soma dos totais.
 * Defensivo: o SWR guarda o que a api devolveu, e só uma lista de verdade conta.
 */
function juntar<T>(listas: ReadonlyArray<{ readonly itens: readonly T[]; readonly total: number } | undefined>): { readonly total: number; readonly itens: readonly T[] } {
  let total = 0;
  const itens: T[] = [];
  for (const lista of listas) {
    if (!lista || !Array.isArray(lista.itens)) continue;
    total += typeof lista.total === "number" ? lista.total : lista.itens.length;
    itens.push(...lista.itens);
  }
  return { total, itens: itens.slice(0, ITENS_DO_IMPEDIMENTO) };
}

function listaEmFrase(nomes: readonly string[]): string {
  if (nomes.length <= 1) return nomes.join("");
  return `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

const plural = (n: number, singular: string, plurais: string): string => `${n} ${n === 1 ? singular : plurais}`;

/** A Empresa em que o Contato é o único admin vigente: a mesma pergunta de `empresasEmQueEhUnicoAdmin` na api. */
function soEleAdministra(detalhada: EmpresaDetalhada, contatoId: string): boolean {
  if (!detalhada?.empresa || !Array.isArray(detalhada.vinculos) || detalhada.empresa.estado === "na_lixeira") return false;
  const admins = adminsVigentes(detalhada.vinculos);
  return admins.some((vinculo) => vinculo.contatoId === contatoId) && admins.every((vinculo) => vinculo.contatoId === contatoId);
}

/** "Este Contato não pode ser excluído de vez: …. Antes, …." (a ordem das regras da api). */
function fraseDoContatoDeVez(negocios: number, conversas: number, empresas: readonly string[]): string {
  const motivos: string[] = [];
  const acoes: string[] = [];
  if (negocios > 0) {
    motivos.push(`tem ${plural(negocios, "Negócio", "Negócios")}`);
    acoes.push(negocios === 1 ? "troque o Contato do Negócio" : "troque o Contato dos Negócios");
  }
  if (conversas > 0) {
    motivos.push(`tem ${plural(conversas, "Conversa", "Conversas")} na Caixa de Entrada`);
    acoes.push(conversas === 1 ? "mova a Conversa para outro Contato" : "mova as Conversas para outro Contato");
  }
  if (empresas.length > 0) {
    motivos.push(empresas.length === 1 ? `é o único admin da Empresa ${empresas[0]}` : `é o único admin das Empresas ${listaEmFrase(empresas)}`);
    acoes.push("nomeie outro admin");
  }
  return `Este Contato não pode ser excluído de vez: ${listaEmFrase(motivos)}. Antes, ${listaEmFrase(acoes)}.`;
}

/** A nota da regra que a tela não confere: um Contato que absorveu outros nunca sai de vez. */
export const NOTA_DA_MESCLAGEM = "Um Contato que absorveu outros numa mesclagem também não pode ser excluído de vez.";

/** O que impede o Contato de ir para a Lixeira ou de ser excluído de vez. */
export function ConferenciaDoContato({
  contatoId,
  acao,
  aoConferir,
}: {
  readonly contatoId: string;
  readonly acao: AcaoDeExclusao;
  readonly aoConferir: (resultado: ResultadoDaConferencia) => void;
}) {
  const deVez = acao === "permanente";
  const contato = useContato(contatoId);
  const empresasAdmin = (contato.data?.vinculos ?? []).filter((vinculo) => vinculo.admin && vinculo.fim === null).map((vinculo) => vinculo.empresaId);
  // Uma leitura por Empresa administrada, numa chave só (em array: a invalidação por prefixo não a alcança, e o diálogo a lê na abertura).
  const admins = useSWR<readonly EmpresaDetalhada[], Error>(
    contato.data && empresasAdmin.length > 0 ? ["conferencia-dos-admins", contatoId, ...empresasAdmin] : null,
    () => Promise.all(empresasAdmin.map(async (id) => (await chamarCrm<{ ok: true; dados: EmpresaDetalhada }>(`/empresas/${id}`)).dados)),
  );
  const negociosAtivos = useNegocios({ contatoId, estado: "ativo", limite: ITENS_DO_IMPEDIMENTO });
  const negociosArquivados = useNegocios({ contatoId, estado: "arquivado", limite: ITENS_DO_IMPEDIMENTO });
  const negociosNaLixeira = useNegocios({ contatoId, estado: "na_lixeira", limite: ITENS_DO_IMPEDIMENTO }, { pausado: !deVez });
  const conversasAtivas = useConversas({ contatoId, estado: "ativo", limite: ITENS_DO_IMPEDIMENTO }, { pausado: !deVez });
  const conversasNaLixeira = useConversas({ contatoId, estado: "na_lixeira", limite: ITENS_DO_IMPEDIMENTO }, { pausado: !deVez });

  const estado = estadoDasLeituras([
    contato,
    contato.data && empresasAdmin.length > 0 ? admins : null,
    negociosAtivos,
    negociosArquivados,
    deVez ? negociosNaLixeira : null,
    deVez ? conversasAtivas : null,
    deVez ? conversasNaLixeira : null,
  ]);

  let resultado: ResultadoDaConferencia;
  if (estado === "lendo") resultado = { conferindo: true };
  else if (estado === "falhou") resultado = { conferindo: false, impedimento: null };
  else {
    const empresas = (admins.data ?? [])
      .filter((detalhada) => soEleAdministra(detalhada, contatoId))
      .map((detalhada) => ({ id: detalhada.empresa.id, nome: nomeDeExibicaoDaEmpresa(detalhada.empresa) }));
    const negocios = juntar([negociosAtivos.data, negociosArquivados.data, deVez ? negociosNaLixeira.data : undefined]);
    const conversas = juntar(deVez ? [conversasAtivas.data, conversasNaLixeira.data] : []);
    const bloqueios: BloqueiosCrm = {
      ...(empresas.length > 0 ? { empresas } : {}),
      ...(negocios.total > 0 ? { negocios: { total: negocios.total, itens: negocios.itens.map(({ id, titulo }) => ({ id, titulo })) } } : {}),
      ...(conversas.total > 0 ? { conversas: { total: conversas.total, itens: conversas.itens.map(({ id, titulo }) => ({ id, titulo })) } } : {}),
    };
    const impedido = empresas.length > 0 || negocios.total > 0 || conversas.total > 0;
    const frase = deVez ? fraseDoContatoDeVez(negocios.total, conversas.total, empresas.map((empresa) => empresa.nome)) : fraseDeContatoBloqueado(bloqueios);
    resultado = { conferindo: false, impedimento: impedido ? new ErroDeApi(409, frase, { codigo: CODIGO, bloqueios }) : null };
  }

  useEffect(() => {
    aoConferir(resultado);
  });
  return null;
}

/** As filiais que impedem: na Lixeira, só as ativas e arquivadas; de vez, todas. */
function filiaisQueImpedem(detalhada: EmpresaDetalhada, acao: AcaoDeExclusao): readonly { readonly id: string; readonly nome: string }[] {
  const contam: readonly EstadoCrm[] = acao === "lixeira" ? ["ativo", "arquivado"] : ["ativo", "arquivado", "na_lixeira"];
  return detalhada.filiais.filter((filial) => contam.includes(filial.estado)).map(({ id, nome }) => ({ id, nome }));
}

/** "Esta Empresa não pode ser excluída de vez: …. Antes, …." (RN-EMP-10). */
function fraseDaEmpresaDeVez(negocios: number, filiais: readonly string[]): string {
  const motivos: string[] = [];
  const acoes: string[] = [];
  if (negocios > 0) {
    motivos.push(`tem ${plural(negocios, "Negócio", "Negócios")}`);
    acoes.push(negocios === 1 ? "mova ou exclua o Negócio" : "mova ou exclua os Negócios");
  }
  if (filiais.length > 0) {
    motivos.push(filiais.length === 1 ? `é matriz da filial ${filiais[0]}` : `é matriz das filiais ${listaEmFrase(filiais)}`);
    acoes.push(filiais.length === 1 ? "troque a matriz da filial" : "troque a matriz das filiais");
  }
  return `Esta Empresa não pode ser excluída de vez: ${listaEmFrase(motivos)}. Antes, ${listaEmFrase(acoes)}.`;
}

/** O que impede a Empresa de ir para a Lixeira ou de ser excluída de vez. */
export function ConferenciaDaEmpresa({
  empresaId,
  acao,
  aoConferir,
}: {
  readonly empresaId: string;
  readonly acao: AcaoDeExclusao;
  readonly aoConferir: (resultado: ResultadoDaConferencia) => void;
}) {
  const deVez = acao === "permanente";
  const empresa = useEmpresa(empresaId);
  // Na Lixeira só conta o Negócio aberto; de vez, qualquer um.
  const situacao = deVez ? {} : { situacao: "aberto" as const };
  const negociosAtivos = useNegocios({ empresaId, estado: "ativo", limite: ITENS_DO_IMPEDIMENTO, ...situacao });
  const negociosArquivados = useNegocios({ empresaId, estado: "arquivado", limite: ITENS_DO_IMPEDIMENTO, ...situacao });
  const negociosNaLixeira = useNegocios({ empresaId, estado: "na_lixeira", limite: ITENS_DO_IMPEDIMENTO }, { pausado: !deVez });

  const estado = estadoDasLeituras([empresa, negociosAtivos, negociosArquivados, deVez ? negociosNaLixeira : null]);

  let resultado: ResultadoDaConferencia;
  if (estado === "lendo") resultado = { conferindo: true };
  else if (estado === "falhou" || !empresa.data || !Array.isArray(empresa.data.filiais)) resultado = { conferindo: false, impedimento: null };
  else {
    const filiais = filiaisQueImpedem(empresa.data, acao);
    const negocios = juntar([negociosAtivos.data, negociosArquivados.data, deVez ? negociosNaLixeira.data : undefined]);
    const bloqueios: BloqueiosCrm = {
      ...(negocios.total > 0 ? { negocios: { total: negocios.total, itens: negocios.itens.map(({ id, titulo }) => ({ id, titulo })) } } : {}),
      ...(filiais.length > 0 ? { filiais } : {}),
    };
    const impedido = negocios.total > 0 || filiais.length > 0;
    const frase = deVez ? fraseDaEmpresaDeVez(negocios.total, filiais.map((filial) => filial.nome)) : fraseDeEmpresaBloqueada(bloqueios);
    resultado = { conferindo: false, impedimento: impedido ? new ErroDeApi(409, frase, { codigo: CODIGO, bloqueios }) : null };
  }

  useEffect(() => {
    aoConferir(resultado);
  });
  return null;
}
