/**
 * O cliente HTTP do CRM: `fetch` com o JWT do Supabase contra as rotas REST de
 * `apps/api` (`/contatos`, `/empresas`, `/funis`, `/negocios`). Módulo puro —
 * sem `"use client"`: quem o importa decide onde roda.
 *
 * Duas regras de segurança que o código abaixo segura:
 *   - o token só existe dentro de `chamarCrm`, só vai no cabeçalho
 *     `authorization` e só para `NEXT_PUBLIC_API_URL`; nunca é logado
 *     (T-07-07);
 *   - `content-type: application/json` só sai quando há corpo — um DELETE sem
 *     corpo com esse cabeçalho vira 400 no Fastify 5 (Pitfall 4).
 *
 * Envelope de resposta (ver `apps/api/src/rotas/crm/comum.ts`): sucesso de item
 * `{ ok: true, dados }`, de lista `{ ok: true, itens, total }`, erro
 * `{ ok: false, error, codigo?, campo?, bloqueios?, modelos? }`.
 */

import { mutate } from "swr";
import { clienteDoNavegador } from "@/autenticacao/cliente-navegador";
import { limparTextoDoDominio } from "@/features/shell/texto-do-dominio";
import type { BloqueiosCrm } from "@n1/dominio/crm/comum";
import type { ModeloNaLista } from "@n1/dominio/crm/modelos";

/**
 * Uma recusa da api (ou a falta de sessão/rede) com o que a tela precisa para reagir.
 *
 * Fechamento · Frente D (U-064): a `message` é a frase PARA A TELA, sem o código de regra ("(RN-NEG-16)") nem o
 * plural de máquina ("2 Tarefa(s)"), seja ela da api (`chamarCrm`) ou do domínio que a tela embrulha aqui (a
 * conferência da exclusão, a retirada do último admin). Quem decide pelo motivo lê `codigo` (e `campo`,
 * `bloqueios`), que chegam como a api os mandou.
 */
export class ErroDeApi extends Error {
  readonly status: number;
  readonly codigo: string | undefined;
  readonly campo: string | undefined;
  readonly bloqueios: BloqueiosCrm | undefined;
  /** Sessão 7: na recusa `JANELA_EXPIRADA` do WhatsApp oficial, os modelos aprovados e enviáveis do Canal para escolher no lugar do texto livre. */
  readonly modelos: readonly ModeloNaLista[] | undefined;
  /**
   * A frase como a api a mandou, sem limpar (Fechamento · Frente D, portão): só para achar nela um texto literal antes
   * de limpá-la, como a senha que o painel do e-mail mascara (`semASenha`). O sanitizador mexe no que parece código
   * ("Abc(B12)" vira "Abc"), e a senha deixaria de ser achada. A tela mostra `message`.
   */
  readonly fraseDaApi: string;

  constructor(
    status: number,
    mensagem: string,
    extra: {
      readonly codigo?: string | undefined;
      readonly campo?: string | undefined;
      readonly bloqueios?: BloqueiosCrm | undefined;
      readonly modelos?: readonly ModeloNaLista[] | undefined;
    } = {},
  ) {
    super(limparTextoDoDominio(mensagem));
    this.name = "ErroDeApi";
    this.fraseDaApi = mensagem;
    this.status = status;
    this.codigo = extra.codigo;
    this.campo = extra.campo;
    this.bloqueios = extra.bloqueios;
    this.modelos = extra.modelos;
  }
}

interface CorpoDeErro {
  readonly error?: string;
  readonly codigo?: string;
  readonly campo?: string;
  readonly bloqueios?: BloqueiosCrm;
  readonly modelos?: readonly ModeloNaLista[];
}

export async function chamarCrm<T>(
  caminho: string,
  init: { readonly method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE"; readonly corpo?: unknown } = {},
): Promise<T> {
  const token = (await clienteDoNavegador().auth.getSession()).data.session?.access_token;
  if (!token) throw new ErroDeApi(401, "Sua sessão expirou. Entre de novo.");

  const temCorpo = init.corpo !== undefined;
  const cabecalhos: Record<string, string> = { authorization: `Bearer ${token}` };
  if (temCorpo) cabecalhos["content-type"] = "application/json";

  let resposta: Response;
  try {
    resposta = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${caminho}`, {
      method: init.method ?? "GET",
      headers: cabecalhos,
      ...(temCorpo ? { body: JSON.stringify(init.corpo) } : {}),
    });
  } catch {
    throw new ErroDeApi(0, "Sem conexão com o servidor.");
  }

  if (!resposta.ok) {
    let corpo: CorpoDeErro = {};
    try {
      corpo = (await resposta.json()) as CorpoDeErro;
    } catch {
      // resposta sem JSON: fica a mensagem genérica abaixo
    }
    throw new ErroDeApi(resposta.status, corpo.error ?? "O servidor não respondeu.", {
      codigo: corpo.codigo,
      campo: corpo.campo,
      bloqueios: corpo.bloqueios,
      modelos: corpo.modelos,
    });
  }
  return (await resposta.json()) as T;
}

/** Revalida toda chave SWR de texto que começa com `prefixo` (ex.: `/contatos`). */
export function invalidarCrm(prefixo: string): Promise<unknown> {
  return mutate((chave) => typeof chave === "string" && chave.startsWith(prefixo));
}

/**
 * Como `invalidarCrm`, mas também revalida a chave array cujo primeiro item começa pelo prefixo — as chaves SWR
 * que levam parâmetros em array (`["/tarefas-conversacionais/resumo", ...assinaturas]`). Função à parte, não uma
 * mudança de `invalidarCrm`: os chamadores de hoje não passam a revalidar chave array sem querer. Quem usa é o
 * tempo real (`dados/tempo-real.ts`, 16-08).
 */
export function invalidarCrmComArrays(prefixo: string): Promise<unknown> {
  return mutate(
    (chave) =>
      (typeof chave === "string" && chave.startsWith(prefixo)) ||
      (Array.isArray(chave) && typeof chave[0] === "string" && chave[0].startsWith(prefixo)),
  );
}

/** A chave é a do registro ou mora sob ela (`/contatos/c1`, `/contatos/c1/notas`, `/contatos/c1?…`)? */
export function ehChaveDoRegistro(chave: string, chaveDoRegistro: string): boolean {
  return chave === chaveDoRegistro || chave.startsWith(`${chaveDoRegistro}/`) || chave.startsWith(`${chaveDoRegistro}?`);
}

/**
 * A invalidação depois de EXCLUIR DE VEZ um registro (WP5, escritor-C-14):
 * revalida o prefixo (as listas, as outras fichas) MENOS a chave do próprio
 * registro e as que moram sob ela. Reler o que acabou de ser apagado dá 404, e a
 * ficha ainda aberta trocaria o registro por "não encontrado" antes de a tela
 * navegar para a Lixeira. A entrada fica no cache sem reler; quem voltar ao
 * endereço relê ao montar (e vê o 404).
 */
export function invalidarCrmSemORegistro(prefixo: string, chaveDoRegistro: string): Promise<unknown> {
  return mutate((chave) => typeof chave === "string" && chave.startsWith(prefixo) && !ehChaveDoRegistro(chave, chaveDoRegistro));
}
