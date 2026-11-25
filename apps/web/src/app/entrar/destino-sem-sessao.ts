/**
 * Para onde vai quem chega SEM SESSÃO a uma rota protegida (`proxy.ts`). Só lê
 * a URL: puro, e por isso testado sem o Supabase nem o Next. Mora fora de
 * `proxy.ts` porque o arquivo do proxy exporta uma função só (a convenção do
 * Next 16).
 *
 * Segunda passada · G5:
 *  - `/login` era o protótipo ("qualquer usuário e senha entram", U-013): hoje é
 *    só um endereço antigo. Leva a `/entrar` SEM `para` (voltar para `/login`
 *    depois de entrar não levava a lugar nenhum); com sessão, o proxy leva ao
 *    Início.
 *  - `/entrar/nova-senha` sem sessão é o link de nova senha que venceu ou já foi
 *    usado: a sessão nasce em `/entrar/confirmar`, ao trocar o token do link. Em
 *    vez da entrada comum, sem uma palavra, a pessoa chega a `/entrar` com o
 *    aviso e o "Pedir novo link" (U-062); o convite vencido diz para pedir outro
 *    a quem convidou.
 */

/** O endereço da entrada do protótipo, que hoje só redireciona. */
export const ENDERECO_ANTIGO_DE_ENTRADA = "/login";

/** A tela de criar a senha: só faz sentido com a sessão que o link do e-mail dá. */
export const NOVA_SENHA = "/entrar/nova-senha";

export function destinoSemSessao(caminho: string, busca: URLSearchParams): string {
  if (caminho === ENDERECO_ANTIGO_DE_ENTRADA) return "/entrar";
  if (caminho === NOVA_SENHA) return `/entrar?aviso=${busca.get("tipo") === "invite" ? "convite-vencido" : "link-usado"}`;
  return caminho === "/" ? "/entrar" : `/entrar?para=${encodeURIComponent(caminho)}`;
}
