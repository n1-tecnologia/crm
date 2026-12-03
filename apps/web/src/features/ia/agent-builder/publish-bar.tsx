"use client";

/**
 * A barra fixa do rodapé. Vive DENTRO da área que rola, presa embaixo com
 * `sticky`, para o conteúdo passar por trás dela; o painel dá o recuo final
 * que impede o último card de ficar escondido.
 *
 * Tudo que o botão precisa dizer fica AQUI, ao lado dele: o motivo de estar
 * desligado, o erro da publicação e o caminho para o Agente publicado. Um
 * erro no fim da lista rolável é um erro que ninguém vê.
 *
 * Dois modos (D1): um Agente NOVO nasce em rascunho — [Salvar rascunho] — ou
 * já ativo — [Publicar e ativar]; um Agente EXISTENTE só ganha a Versão
 * seguinte — [Publicar versão N] — e o estado muda na ficha, não aqui.
 *
 * Terceira passada · P3-7 (r2-escritor-b-1-03): o Agente que existe e continua em
 * rascunho (`agenteEmRascunho`) não "publica" nada: o botão é [Salvar Versão N], o
 * texto parado fala do rascunho salvo e o link é "Ativar na ficha" (no ativo,
 * "Abrir a ficha"), com a seta comum (abre na mesma aba; o ícone de link externo
 * prometia outra) e descrito pela frase do que acabou de ser gravado. Quando o gesto
 * tira da barra o botão clicado ("Salvar rascunho" só existe no modo novo), o foco
 * que caía no `<body>` vai ao link.
 */

import { ArrowRight, Check, Info, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef } from "react";
import { focoCaiu, Icone } from "@/features/shell/ui";

export function PublishBar({
  dirty,
  publishing,
  published,
  publishedAgentId,
  onPublish,
  onSaveDraft,
  modo,
  agenteEmRascunho = false,
  proximaVersao = 1,
  disabledReason,
  error,
  sombra = false,
}: {
  readonly dirty: boolean;
  readonly publishing: boolean;
  /** A confirmação do que acabou de ser gravado. */
  readonly published: string | null;
  readonly publishedAgentId: string | null;
  /** Modo novo: publicar e ativar. Modo existente: publicar a Versão seguinte. */
  readonly onPublish: () => void;
  /** Só no modo novo: gravar o Agente em rascunho, para ativar na ficha. */
  readonly onSaveDraft: () => void;
  readonly modo: "novo" | "existente";
  /** O Agente existe e continua em rascunho: o botão salva a Versão seguinte e o link leva à ficha para ativar. */
  readonly agenteEmRascunho?: boolean;
  /** O número que a próxima publicação recebe (modo existente). */
  readonly proximaVersao?: number;
  readonly disabledReason?: string;
  readonly error: string | null;
  /** WP6a (U-136): há conteúdo por baixo da barra — a sombra no topo é a pista de que a lista continua. */
  readonly sombra?: boolean;
}) {
  const disabled = publishing || disabledReason !== undefined;
  const motivoId = useId();
  const publicadoId = useId();
  const rotuloPrimario = modo === "novo" ? "Publicar e ativar" : agenteEmRascunho ? `Salvar Versão ${proximaVersao}` : `Publicar Versão ${proximaVersao}`;
  const classeDesligado = "cursor-not-allowed opacity-60";
  // O botão clicado saiu com o gesto (o "Salvar rascunho"): o foco que caiu vai ao link da ficha.
  const linkDaFicha = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (!published) return;
    const alvo = linkDaFicha.current;
    if (alvo && focoCaiu(alvo)) alvo.focus();
  }, [published]);
  return (
    <div
      className="sticky bottom-0 z-10 -mx-5 mt-2 grid gap-2 border-t border-[var(--ab-borda)] bg-[var(--ab-painel)] px-5 py-3"
      data-mais-abaixo={sombra || undefined}
      style={sombra ? { boxShadow: "var(--ab-sombra-rodape)" } : undefined}
    >
      <div className="flex flex-wrap items-center gap-3">
        {/* A base mínima faz os botões descerem de linha no painel estreito, em vez de o aviso quebrar em três. */}
        <span className="flex min-w-0 flex-1 basis-48 items-center gap-2 text-[13px]">
          {dirty ? (
            <>
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[var(--ab-alteracao)]" />
              <span className="text-[var(--ab-texto-2)]">{modo === "novo" ? "Alterações não salvas" : "Alterações não publicadas"}</span>
              <span
                tabIndex={0}
                role="note"
                title="O que você mudou só vale para o Agente depois de publicar."
                aria-label="O que você mudou só vale para o Agente depois de publicar."
                className="grid size-5 place-items-center rounded-full text-[var(--ab-texto-3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--ab-roxo)]"
              >
                <Info className="size-4" aria-hidden="true" />
              </span>
            </>
          ) : published ? (
            <>
              <Check className="size-4 shrink-0 text-[var(--ab-roxo)]" aria-hidden="true" />
              {/* Quebra em vez de cortar: "o Agente ainda não está ativo" precisa ser lido inteiro. */}
              <span id={publicadoId} className="min-w-0 text-[var(--ab-texto-2)]">
                {published}
              </span>
              {publishedAgentId ? (
                <Link
                  ref={linkDaFicha}
                  href={`/ia/agentes/${publishedAgentId}`}
                  aria-describedby={publicadoId}
                  className="inline-flex shrink-0 items-center gap-1 text-[var(--ab-roxo)] hover:underline"
                >
                  {agenteEmRascunho ? "Ativar na ficha" : "Abrir a ficha"}
                  <Icone de={ArrowRight} tamanho="xs" />
                </Link>
              ) : null}
            </>
          ) : modo === "existente" ? (
            <span className="text-[var(--ab-texto-3)]">
              {agenteEmRascunho ? "Nada alterado desde o rascunho salvo" : "Nada alterado desde a última publicação"}
            </span>
          ) : null}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {/* Só o Agente novo escolhe entre rascunho e ativo: o existente muda de estado na ficha (D1). */}
          {modo === "novo" ? (
            <button
              type="button"
              onClick={(event) => {
                if (disabled) {
                  event.preventDefault();
                  return;
                }
                onSaveDraft();
              }}
              aria-disabled={disabled}
              aria-describedby={disabledReason || error ? motivoId : undefined}
              title={disabledReason}
              className={`inline-flex h-[48px] items-center justify-center gap-2 rounded-[9px] border border-[var(--ab-borda-campo)] px-5 text-[14px] font-medium text-[var(--ab-texto)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ab-roxo)] ${
                disabled ? classeDesligado : "hover:bg-[var(--ab-elevado)]"
              }`}
            >
              Salvar rascunho
            </button>
          ) : null}
          <button
            type="button"
            onClick={(event) => {
              if (disabled) {
                event.preventDefault();
                return;
              }
              onPublish();
            }}
            aria-disabled={disabled}
            aria-describedby={disabledReason || error ? motivoId : undefined}
            title={disabledReason}
            className={`inline-flex h-[48px] items-center justify-center gap-2 rounded-[9px] px-5 text-[14px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ab-roxo)] ${
              // WP6a (U-130, U-153): desligado não leva o roxo cheio — o destaque é do que dá para fazer.
              publishing
                ? "cursor-not-allowed bg-[var(--ab-roxo-forte)] text-white"
                : disabled
                  ? "cursor-not-allowed bg-[var(--ab-elevado)] text-[var(--ab-texto-3)]"
                  : "bg-[var(--ab-roxo-forte)] text-white hover:bg-[#6d31d6]"
            }`}
            aria-busy={publishing || undefined}
          >
            {publishing ? <Loader2 className="girando size-4" aria-hidden="true" /> : null}
            {publishing ? "Publicando…" : rotuloPrimario}
          </button>
        </span>
      </div>
      {/* O motivo e o erro, visíveis para quem usa mouse, teclado ou leitor de tela. */}
      {error ? (
        <p id={motivoId} role="alert" className="text-[13px] text-[var(--cor-perigo)]">
          {error}
        </p>
      ) : disabledReason && !publishing ? (
        <p id={motivoId} className="text-right text-[12px] text-[var(--ab-texto-3)]">
          {disabledReason}
        </p>
      ) : null}
    </div>
  );
}
