"use client";

/**
 * 12.3.3 — a tela do Membro `pendente` que entrou com a senha que já tinha: a
 * api respondeu 403 `CONVITE_PENDENTE` ao `GET /estado`, e em vez de "Sem
 * acesso" a pessoa aceita o convite aqui, informando o nome. Quem chega pelo
 * link do e-mail aceita em `/entrar/nova-senha`.
 *
 * Segunda passada · G5 (U-044): a tela diz de qual conta é o convite ("Conta:
 * e-mail") e traz o nome que a conta já tem, quando tem; quem não digitou nada
 * aceita com ele. A saída é o "Sair" (o Início, para um convite pendente, é
 * esta mesma tela).
 */

import { useActionState, useState } from "react";
import { Button, Field, Painel } from "@/features/shell/ui";
import { useContaDaSessao } from "@/features/conta/use-conta-da-sessao";
import { aceitarOConvite, type EstadoDoAceite } from "./acoes";

const inicial: EstadoDoAceite = {};

export function AceiteDoConvite() {
  const [estado, acao, pendente] = useActionState(aceitarOConvite, inicial);
  const conta = useContaDaSessao();
  // O nome digitado manda; antes de digitar, o da conta (que chega depois do primeiro desenho).
  const [digitado, setDigitado] = useState<string | null>(null);
  const nome = digitado ?? conta.nome ?? "";
  return (
    <main className="grade-pontos flex min-h-screen items-center justify-center p-6">
      <Painel solido className="w-full max-w-md p-6">
        <h1 className="ed-titulo">Você foi convidado</h1>
        {conta.email ? (
          <p className="app-sm mt-2" style={{ color: "var(--texto-2)" }}>
            Conta: <span style={{ color: "var(--texto)" }}>{conta.email}</span>
          </p>
        ) : null}
        <p className="app-base mt-2" style={{ color: "var(--texto-2)" }}>
          Para entrar no Espaço de Trabalho, aceite o convite. Diga como quer ser chamado.
        </p>
        <form action={acao} className="mt-6 flex flex-col gap-4">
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
                value={nome}
                onChange={(evento) => setDigitado(evento.target.value)}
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
            {pendente ? "Aceitando…" : "Aceitar o convite"}
          </Button>
        </form>
        <form action="/sair" method="post" className="mt-3">
          <button type="submit" className="btn alvo-toque w-full">
            Sair
          </button>
        </form>
      </Painel>
    </main>
  );
}
