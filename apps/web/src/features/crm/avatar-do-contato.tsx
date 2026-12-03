"use client";

import { nomeDeExibicaoDoContato } from "@n1/dominio/crm/contatos";

/**
 * As iniciais de um nome: a primeira LETRA (ou algarismo) de cada uma das duas
 * primeiras palavras que têm uma. Pontuação não é inicial: "Demo (acesso de
 * teste)" é "DA", nunca "D(" (crm-17).
 */
export function iniciaisDoNome(nome: string): string {
  return nome
    .split(/\s+/)
    .map((parte) => /[\p{L}\p{N}]/u.exec(parte)?.[0]?.toUpperCase() ?? "")
    .filter((inicial) => inicial !== "")
    .slice(0, 2)
    .join("");
}

/**
 * O rosto do Contato no modelo novo (`@n1/dominio/crm/contatos`): as iniciais no
 * gradiente da marca, o mesmo desenho de `ContactAvatar` (que lê o Contato
 * antigo). Recebe só o nome — sem ler o store — para as telas trocarem o avatar
 * sem ler o Contato antigo (o `contact-card.tsx` que o lia saiu na 15-32). Não há arquivo de foto no modelo novo, então
 * as iniciais são sempre o rosto: a mesma pessoa não aparece de dois jeitos.
 *
 * Terceira passada · P3-3 (U-125): `decorativo` é o rosto ao lado do nome já escrito (o cartão da lista da Caixa): ele
 * sai do leitor de tela inteiro (`aria-hidden`, sem o nome em `sr-only` nem o `title`), e o link do cartão deixa de se
 * chamar pelo nome duas vezes ("Ana Souza Ana Souza ontem…"). Sem a prop, nada muda.
 */
export function AvatarDoContato({
  nome,
  sobrenome,
  tamanho = "normal",
  decorativo = false,
}: {
  readonly nome?: string | null;
  readonly sobrenome?: string | null;
  readonly tamanho?: "normal" | "grande";
  readonly decorativo?: boolean;
}) {
  const exibicao = nomeDeExibicaoDoContato({ nome, sobrenome });
  const iniciais = iniciaisDoNome(exibicao);

  // O gradiente da marca é roxo ESCURO: a tinta sobre ele é a mesma do botão sólido.
  return (
    <span
      {...(decorativo ? { "aria-hidden": true } : { title: exibicao })}
      className={`grid shrink-0 place-items-center rounded-full font-semibold ${
        tamanho === "grande" ? "ed-subtitulo size-16" : "app-xs size-7"
      }`}
      style={{ background: "var(--degrade-marca)", color: "var(--sobre-degrade)" }}
    >
      <span aria-hidden="true">{iniciais || "?"}</span>
      {decorativo ? null : <span className="sr-only">{exibicao}</span>}
    </span>
  );
}
