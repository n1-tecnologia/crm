"use client";

/**
 * O Proprietário de um registro do CRM (D-11): um Membro `ativo` do Espaço.
 * Valor vazio é "Eu (quem cria)" — o backend usa o Membro da sessão quando o
 * corpo não traz `proprietarioId`, então a tela não precisa conhecer o id de
 * quem está logado para o caso comum.
 */

import { useMembrosAtivos } from "@/dados/crm/sessao";
import { Select, type Option } from "@/features/shell/ui";

export const ROTULO_DE_QUEM_CRIA = "Eu (quem cria)";

/**
 * Fechamento · Frente B (U-124): a opção de um Membro. O nome é o rótulo e o e-mail vai ao detalhe (a busca acha pelos
 * dois); quem não tem nome continua pelo e-mail, que já é o nome dele (o convite grava o e-mail como nome), sem
 * repeti-lo no detalhe. O e-mail só aparece quando o estado o conhece (`useMembrosAtivos`).
 */
export function opcaoDoMembro(membro: { readonly id: string; readonly nome: string; readonly email?: string }): Option {
  const email = membro.email?.trim();
  const repete = email !== undefined && email.toLocaleLowerCase("pt-BR") === membro.nome.trim().toLocaleLowerCase("pt-BR");
  return { value: membro.id, label: membro.nome, ...(email && !repete ? { detail: email } : {}) };
}

export function SeletorDeProprietario({
  valor,
  onChange,
  id,
  rotuloVazio = ROTULO_DE_QUEM_CRIA,
  disabled = false,
  disabledReason,
}: {
  /** O id do Membro, ou `""` para "Eu (quem cria)". */
  readonly valor: string;
  readonly onChange: (valor: string) => void;
  readonly id?: string;
  /** Na edição o vazio não existe: o Proprietário atual é sempre um Membro. */
  readonly rotuloVazio?: string | null;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
}) {
  const membros = useMembrosAtivos();
  const opcoes = [
    ...(rotuloVazio === null ? [] : [{ value: "", label: rotuloVazio }]),
    ...membros.map(opcaoDoMembro),
  ];
  return (
    <Select
      {...(id ? { id } : {})}
      value={valor}
      options={opcoes}
      onChange={onChange}
      searchable={membros.length > 8}
      disabled={disabled}
      {...(disabledReason ? { disabledReason } : {})}
    />
  );
}
