/**
 * 12.3.4 — criar a senha, depois do link do e-mail de convite ou de "Esqueci a
 * senha" (`/entrar/confirmar` já trocou o token do link pela sessão).
 *
 * Segunda passada · G5 (U-044): Server Component, para a tela dizer de qual
 * conta é a senha. Lê a conta da sessão no servidor (o e-mail e, quando a conta
 * tem, o nome) e entrega só esses dois textos ao formulário. É o `getUser()` de
 * `usuarioAtual` (que valida o token), lido aqui direto porque o nome mora nos
 * metadados da conta, que o `Usuario` não carrega. Sem sessão a página nem roda:
 * o `proxy.ts` leva a `/entrar` com o aviso do link vencido (U-062).
 */

import { clienteDoServidor } from "@/autenticacao/cliente-servidor";
import { FormularioDeNovaSenha } from "./formulario-de-nova-senha";

/** O nome guardado na conta (o `nome` de quem foi criado pela linha de comando, ou o `name` de um provedor). */
function nomeDaConta(metadados: unknown): string | undefined {
  if (!metadados || typeof metadados !== "object") return undefined;
  for (const chave of ["nome", "name", "full_name"] as const) {
    const valor = (metadados as Record<string, unknown>)[chave];
    if (typeof valor === "string" && valor.trim() !== "") return valor.trim();
  }
  return undefined;
}

export default async function NovaSenhaPage({ searchParams }: { readonly searchParams: Promise<{ readonly tipo?: string | string[] }> }) {
  const { tipo } = await searchParams;
  const supabase = await clienteDoServidor();
  const { data } = await supabase.auth.getUser();
  const email = data.user?.email;
  const nome = nomeDaConta(data.user?.user_metadata);
  return (
    <FormularioDeNovaSenha
      tipo={tipo === "invite" ? "invite" : "recovery"}
      {...(email ? { email } : {})}
      {...(nome ? { nomeAtual: nome } : {})}
    />
  );
}
