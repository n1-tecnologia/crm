import "server-only";

/**
 * Chamar o `apps/api` de dentro de uma Server Action, com o `access_token` do
 * cookie da sessão — o mesmo transporte de `features/financeiro/dados/acoes.ts`,
 * para as ações da Sessão 12 (aceitar e reenviar convite). Desde a Terceira
 * passada (U-044), também a pergunta do convite já aceito, que a página de nova
 * senha (Server Component) faz antes de desenhar (`situacaoDoConvite`).
 *
 * Nunca lança: uma exceção numa Server Action vira tela de erro inteira. O
 * token só vai no cabeçalho, nunca em log nem na resposta.
 */

import { limparTextoDoDominio } from "@/features/shell/texto-do-dominio";
import { clienteDoServidor } from "./cliente-servidor";

export type RespostaDaApi =
  | { readonly ok: true; readonly corpo: unknown }
  | { readonly ok: false; readonly status: number; readonly erro: string };

export async function postarNaApi(caminho: string, corpo?: unknown): Promise<RespostaDaApi> {
  const supabase = await clienteDoServidor();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, status: 401, erro: "Sua sessão expirou. Entre de novo." };
  const apiUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  // Fechamento · Frente D (portão, U-064): a frase chega ao Toast do "Reenviar convite" e às telas de entrada; diz o
  // que fazer, no molde da gravação do Financeiro, nunca o nome da variável de ambiente.
  if (!apiUrl) return { ok: false, status: 500, erro: "O serviço não está configurado neste ambiente: avise o time técnico." };

  let resposta: Response;
  try {
    resposta = await fetch(`${apiUrl}${caminho}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, ...(corpo === undefined ? {} : { "content-type": "application/json" }) },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, erro: "Sem conexão com o servidor." };
  }

  let json: unknown;
  try {
    json = await resposta.json();
  } catch {
    json = undefined;
  }
  if (resposta.ok) return { ok: true, corpo: json };
  const erro = (json as { readonly error?: unknown } | undefined)?.error;
  // Fechamento · Frente D5 (U-064): a frase da api vai à tela (o aceite do convite, a nova senha, o reenvio) sem o
  // código de regra nem o plural de máquina.
  return { ok: false, status: resposta.status, erro: typeof erro === "string" ? limparTextoDoDominio(erro) : `O servidor respondeu ${resposta.status}.` };
}

/**
 * Terceira passada · P3-6 (U-044): o convite da conta da sessão ainda espera o aceite? `pendente` quando a api responde
 * 403 `CONVITE_PENDENTE` (o gancho de autenticação da api só o dá ao Membro pendente, em qualquer rota fora da do
 * aceite); `aceito` quando responde 200 (o Membro já é ativo); `desconhecida` em todo o resto: sem sessão, sem o
 * endereço da api, a rede que cai, a api que não responde no prazo, o 401, o 403 com outro código (suspenso,
 * encerrado, sem Membro no Espaço), o 5xx. A pergunta é `GET /estado/revisao`, a mais leve que a api já tem (uma
 * linha), e a resposta só importa pelo status.
 *
 * No molde do `postarNaApi`: nunca lança (a página de nova senha é um Server Component, e uma exceção viraria a tela de
 * erro inteira) e o token só vai no cabeçalho.
 */
export type SituacaoDoConvite = "pendente" | "aceito" | "desconhecida";

/** O código do 403 do Membro que ainda não aceitou o convite (`CODIGO_CONVITE_PENDENTE` da api; `sessao-provider` o lê igual). */
const CONVITE_PENDENTE = "CONVITE_PENDENTE";

/**
 * Revisão do P3-6 (U-044): o prazo da pergunta, curto e próprio, porque a página de nova senha espera por ela antes de
 * desenhar (bem abaixo dos 45 s do `PRAZO_DO_PEDIDO_MS` das gravações, que ninguém espera com a tela em branco). Sem
 * ele, a api que aceita a conexão e não responde (o pool do Postgres esgotado na consulta da revisão, um proxy
 * segurando) deixava o link do convite carregando até o prazo do undici (uns 300 s) ou o da hospedagem, e terminava na
 * tela de erro. Vale também para o corpo do 403, lido dentro do mesmo sinal. Estourado, a resposta é `desconhecida`:
 * o convite de sempre, como antes de a página perguntar.
 */
export const PRAZO_DA_SITUACAO_DO_CONVITE_MS = 3_000;

export async function situacaoDoConvite(): Promise<SituacaoDoConvite> {
  try {
    const supabase = await clienteDoServidor();
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return "desconhecida";
    const apiUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
    if (!apiUrl) return "desconhecida";
    const resposta = await fetch(`${apiUrl}/estado/revisao`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(PRAZO_DA_SITUACAO_DO_CONVITE_MS),
    });
    if (resposta.ok) return "aceito";
    if (resposta.status !== 403) return "desconhecida";
    const corpo = (await resposta.json().catch(() => undefined)) as { readonly codigo?: unknown } | undefined;
    return corpo?.codigo === CONVITE_PENDENTE ? "pendente" : "desconhecida";
  } catch {
    return "desconhecida";
  }
}
