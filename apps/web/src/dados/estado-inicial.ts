import "server-only";

/**
 * A carga inicial do store, resolvida no servidor (D-04): `GET /estado/estrutura`
 * (Fase 18, D-18-01) com o token do cookie da sessão. É a estrutura do Espaço
 * (o `DataState` sem as Tarefas, que chegam por Lista); o corpo traz `fatiado`
 * e o store nasce em modo fatiado. A api de antes do corte não conhece a rota
 * (404): aí a carga é `GET /estado`, o Espaço inteiro, e o store nasce inteiro
 * (D-18-11; só a Busca de Tarefas não tem ramo para a api velha, então a api sobe primeiro).
 *
 * O layout NÃO espera esta função (D-18-01): ele a chama sem `await` e entrega a
 * `Promise` ao `SessaoProvider`, que a desembrulha com `use()` dentro da
 * `<Suspense>` da casca — o esqueleto aparece antes do dado.
 *
 * Token do cookie: `usuarioAtual()` (`autenticacao/sessao.ts`) já
 * validou QUEM está autenticado antes de a casca decidir se sobe — esta
 * função só pega o token para o `apps/api` decidir O QUE esse Usuário pode
 * ver. `getSession()` (não `getUser()`) porque aqui não estamos validando
 * identidade de novo, só lendo o `access_token` que o cookie já carrega; a
 * validação de verdade é do `apps/api` (`getClaims()`, Plan 01-02).
 *
 * `cache: "no-store"`: o estado muda a cada operação gravada — uma resposta
 * cacheada pelo Next mostraria uma Conta que já não existe mais daquele
 * jeito depois do primeiro F5.
 */

import { cache } from "react";
import { clienteDoServidor } from "@/autenticacao/cliente-servidor";
import type { EstadoDoServidor } from "./transporte";

export type EstadoInicial =
  | { readonly tipo: "ok"; readonly estado: EstadoDoServidor }
  | { readonly tipo: "semSessao" } // 401 — o token do cookie não serviu ao apps/api
  | { readonly tipo: "semAcesso"; readonly motivo: string; readonly codigo?: string } // 403 — a frase e o `codigo` vêm da API (CONVITE_PENDENTE, SUSPENSO, REMOVIDO)
  | { readonly tipo: "indisponivel"; readonly erro: string }; // rede/500

async function corpoDeErro(resposta: Response): Promise<{ readonly error?: string; readonly codigo?: string }> {
  try {
    return (await resposta.json()) as { readonly error?: string; readonly codigo?: string };
  } catch {
    return {};
  }
}

/** Memoizada por requisição — a mesma disciplina de `usuarioAtual()`. */
export const carregarEstadoInicial = cache(async (): Promise<EstadoInicial> => {
  const supabase = await clienteDoServidor();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { tipo: "semSessao" };

  const apiUrl = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!apiUrl) throw new Error("NEXT_PUBLIC_API_URL não definida");

  const ler = (rota: string): Promise<Response> =>
    fetch(`${apiUrl}${rota}`, {
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
    });

  let resposta: Response;
  try {
    resposta = await ler("/estado/estrutura");
    // A api de antes do corte não tem a estrutura: o Espaço inteiro, como sempre foi.
    if (resposta.status === 404) resposta = await ler("/estado");
  } catch (erro) {
    return { tipo: "indisponivel", erro: erro instanceof Error ? erro.message : "Sem conexão com o servidor." };
  }

  if (resposta.status === 401) return { tipo: "semSessao" };
  if (resposta.status === 403) {
    const { error, codigo } = await corpoDeErro(resposta);
    return { tipo: "semAcesso", motivo: error ?? "Sem acesso.", ...(codigo ? { codigo } : {}) };
  }
  if (!resposta.ok) {
    return { tipo: "indisponivel", erro: (await corpoDeErro(resposta)).error ?? `O servidor respondeu ${resposta.status}.` };
  }

  const corpo = (await resposta.json()) as { data: EstadoDoServidor["data"]; revisao: number; ordens: EstadoDoServidor["ordens"]; sessao: { memberId: EstadoDoServidor["memberId"] }; sequencia?: number; fatiado?: boolean };
  return {
    tipo: "ok",
    estado: {
      data: corpo.data,
      revisao: corpo.revisao,
      ordens: corpo.ordens,
      memberId: corpo.sessao.memberId,
      ...(typeof corpo.sequencia === "number" ? { sequencia: corpo.sequencia } : {}),
      ...(corpo.fatiado === true ? { fatiado: true as const } : {}),
    },
  };
});
