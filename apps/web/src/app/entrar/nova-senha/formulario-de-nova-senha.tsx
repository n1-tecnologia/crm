"use client";

/**
 * 12.3.4 — o formulário de criar a senha, depois do link do e-mail de convite ou
 * de "Esqueci a senha". No convite pede também o nome, que vira o nome do
 * Membro. Mesma casca de `/entrar`: cartão sólido sobre a grade de pontos.
 *
 * Segunda passada · G5 (U-044): a tela diz DE QUAL CONTA é a senha ("Conta:
 * e-mail", no topo do cartão), o nome vem preenchido quando a conta já tem um,
 * a regra dos 8 caracteres é sempre a ajuda embaixo da "Senha nova" (no convite
 * ela ficava embaixo do campo; na troca, no subtítulo) e há saída: "Voltar para
 * o Início". Com outra sessão aberta no navegador, a pessoa via "Boas-vindas" e
 * trocava o nome e a senha de uma conta sem saber de quem era.
 *
 * Terceira passada · P3-6 (U-044): `conviteJaAceito` é a troca de senha de quem
 * abriu o link do convite já sendo Membro ativo (a página pergunta à api). A tela
 * diz isso no lugar do subtítulo, sem "Seu nome" nem "Boas-vindas", e grava só a
 * senha: o `tipo` que vai ao servidor é o da troca, e o aceite não é pedido.
 */

import Link from "next/link";
import { useActionState } from "react";
import { Button, Field, Painel } from "@/features/shell/ui";
import { TAMANHO_MINIMO_DA_SENHA } from "@/autenticacao/senha";
import { definirSenha, type EstadoDaNovaSenha } from "./actions";

const inicial: EstadoDaNovaSenha = {};

export function FormularioDeNovaSenha({
  tipo,
  email,
  nomeAtual,
  conviteJaAceito = false,
}: {
  readonly tipo: "invite" | "recovery";
  /** O e-mail da conta da sessão, que o link do e-mail abriu. */
  readonly email?: string;
  /** O nome que a conta já tem, quando tem. */
  readonly nomeAtual?: string;
  /** O link era de convite, e o convite desta conta já foi aceito: a tela é a troca de senha e diz isso. */
  readonly conviteJaAceito?: boolean;
}) {
  // Com o convite já aceito não há o que aceitar: vale a troca de senha, mesmo que o chamador mande `invite`.
  const convite = tipo === "invite" && !conviteJaAceito;
  const tipoEnviado = convite ? "invite" : "recovery";
  const [estado, acao, pendente] = useActionState(definirSenha, inicial);

  return (
    <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <Painel solido className="p-6">
          <h1 className="ed-titulo">{convite ? "Boas-vindas à N1 Digital" : "Crie uma senha nova"}</h1>
          {email ? (
            <p className="app-sm mt-2" style={{ color: "var(--texto-2)" }}>
              Conta: <span style={{ color: "var(--texto)" }}>{email}</span>
            </p>
          ) : null}
          <p className="app-base mt-1" style={{ color: "var(--texto-3)" }}>
            {convite
              ? "Para aceitar o convite, diga o seu nome e crie a senha da sua conta."
              : conviteJaAceito
                ? "O convite desta conta já foi aceito. Aqui você só troca a senha."
                : "Escolha a senha que esta conta vai usar para entrar."}
          </p>

          <form action={acao} className="mt-6 flex flex-col gap-4">
            <input type="hidden" name="tipo" value={tipoEnviado} />

            {convite ? (
              <Field label="Seu nome">
                {(id) => (
                  <input
                    id={id}
                    name="nome"
                    type="text"
                    autoComplete="name"
                    required
                    autoFocus
                    maxLength={80}
                    defaultValue={nomeAtual ?? ""}
                    className="campo alvo-toque"
                  />
                )}
              </Field>
            ) : null}

            <Field label="Senha nova" hint={`Pelo menos ${TAMANHO_MINIMO_DA_SENHA} caracteres.`}>
              {(id) => (
                <input
                  id={id}
                  name="senha"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={TAMANHO_MINIMO_DA_SENHA}
                  autoFocus={!convite}
                  className="campo alvo-toque"
                  aria-invalid={Boolean(estado.erro)}
                />
              )}
            </Field>

            <Field label="Confirme a senha">
              {(id) => (
                <input
                  id={id}
                  name="confirmacao"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={TAMANHO_MINIMO_DA_SENHA}
                  className="campo alvo-toque"
                  aria-invalid={Boolean(estado.erro)}
                />
              )}
            </Field>

            {estado.erro ? (
              <p role="alert" className="app-sm" style={{ color: "var(--erro)" }}>
                {estado.erro}
              </p>
            ) : null}

            <Button type="submit" variant="primary" full disabled={pendente}>
              {pendente ? "Gravando…" : convite ? "Aceitar o convite" : "Gravar a senha"}
            </Button>
          </form>
        </Painel>

        <p className="app-sm mt-4 text-center">
          <Link href="/" className="inline-flex min-h-6 items-center hover:underline">
            Voltar para o Início
          </Link>
        </p>
      </div>
    </main>
  );
}
