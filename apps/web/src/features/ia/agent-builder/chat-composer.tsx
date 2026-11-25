"use client";

/**
 * O campo flutuante da pré-visualização. Enter envia, Shift+Enter quebra a
 * linha. WP6a (U-153): sem o anexo e o microfone, que eram dois botões sempre
 * desligados; e o Enviar desligado é neutro, não o roxo cheio de um ativo.
 */

import { Send } from "lucide-react";
import { useState } from "react";

export function ChatComposer({
  onSend,
  disabled = false,
  placeholder = "Envie uma mensagem para testar o Agente",
}: {
  readonly onSend: (text: string) => void;
  readonly disabled?: boolean;
  readonly placeholder?: string;
}) {
  const [texto, setTexto] = useState("");
  const podeEnviar = texto.trim() !== "" && !disabled;

  const enviar = () => {
    if (!podeEnviar) return;
    onSend(texto.trim());
    setTexto("");
  };

  return (
    <div className="flex h-[70px] w-[90%] items-center gap-2 rounded-[14px] border border-[var(--ab-borda-campo)] bg-[var(--ab-campo)] px-3">
      <label className="sr-only" htmlFor="preview-mensagem">
        Mensagem para testar o Agente
      </label>
      <textarea
        id="preview-mensagem"
        value={texto}
        onChange={(event) => setTexto(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            enviar();
          }
        }}
        rows={1}
        disabled={disabled}
        placeholder={placeholder}
        className="max-h-[52px] min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-[14px] text-[var(--ab-texto)] outline-none [field-sizing:content] placeholder:text-[var(--ab-texto-3)] focus-visible:outline-none disabled:opacity-60"
      />
      <button
        type="button"
        onClick={enviar}
        aria-disabled={!podeEnviar}
        aria-label="Enviar"
        title={podeEnviar ? "Enviar" : disabled ? "Aguarde a resposta." : "Escreva a mensagem antes de enviar."}
        className={`grid size-10 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ab-roxo)] ${
          podeEnviar ? "bg-[var(--ab-roxo-forte)] text-white hover:bg-[#6d31d6]" : "cursor-not-allowed bg-[var(--ab-elevado)] text-[var(--ab-texto-3)]"
        }`}
      >
        <Send className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
