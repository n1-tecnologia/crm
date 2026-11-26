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
 *
 * Terceira passada · P3-6 (U-044, decisão do plano, para o dono vetar): no link
 * de convite (`?tipo=invite`), a página pergunta à api se o convite da conta
 * ainda espera o aceite (`situacaoDoConvite`). Quem já é Membro ativo vê a troca
 * de senha, com a frase de que o convite já foi aceito, sem "Seu nome" nem
 * "Boas-vindas": antes via o aceite, e o envio trocava a senha e depois falhava
 * no aceite, que a api recusa a quem não está pendente. Com o convite pendente,
 * ou sem resposta da api, fica o convite de sempre. A troca de senha comum nem
 * pergunta. U-063: a aba diz a tela ("Nova senha · N1 Digital").
 */

import type { Metadata } from "next";
import { situacaoDoConvite } from "@/autenticacao/api-do-servidor";
import { clienteDoServidor } from "@/autenticacao/cliente-servidor";
import { MARCA } from "@/features/shell/titulo-da-aba";
import { FormularioDeNovaSenha } from "./formulario-de-nova-senha";

export const metadata: Metadata = {
  title: `Nova senha · ${MARCA}`,
};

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
  const convite = tipo === "invite";
  const supabase = await clienteDoServidor();
  const [{ data }, situacao] = await Promise.all([supabase.auth.getUser(), convite ? situacaoDoConvite() : Promise.resolve(undefined)]);
  const jaAceito = situacao === "aceito";
  const email = data.user?.email;
  const nome = nomeDaConta(data.user?.user_metadata);
  return (
    <FormularioDeNovaSenha
      tipo={convite && !jaAceito ? "invite" : "recovery"}
      {...(jaAceito ? { conviteJaAceito: true } : {})}
      {...(email ? { email } : {})}
      {...(nome ? { nomeAtual: nome } : {})}
    />
  );
}
