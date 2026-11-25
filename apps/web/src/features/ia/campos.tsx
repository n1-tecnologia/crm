"use client";

/**
 * WP6a — dois campos das telas de IA que se repetiam feitos à mão.
 *
 * `CampoQueGrava`: uma linha de texto que grava ao sair (Enter ou blur) e,
 * desligada, diz por quê. Era do editor de Automação; a ficha do Documento
 * passou a usá-lo no Metadado (U-237), onde o editor da `LinhaDeProp` ficava
 * com 91 px e o exemplo cortado.
 *
 * `CampoDeArquivo`: o seletor de arquivo no visual do sistema (U-165): o
 * `input[type=file]` some (`sr-only` + `peer`) e quem se clica é o botão do
 * sistema, com o anel de foco nele; ao lado, o arquivo escolhido em uma linha
 * só (antes: "Escolher arquivo · Nenhum arquivo escolhido" do navegador e, de
 * novo, "nenhum arquivo" embaixo).
 */

import { useRef, useState } from "react";
import { TextInput } from "@/features/shell/ui";

/**
 * O valor gravado pode mudar por fora (a gravação daqui volta normalizada, outra aba
 * grava): o campo o adota SEM remontar. Uma `key` com o valor remontava o campo a cada
 * Enter, e o foco caía no `<body>` (C7). Em edição (com o foco), o texto da pessoa fica,
 * a não ser que seja o que ela acabou de gravar (aí vale a forma que o servidor guardou).
 *
 * Esc desiste da edição (C7, texto que a pessoa quis largar): o texto volta ao gravado
 * e nada se grava no blur seguinte. O Esc fica no campo só quando havia o que desistir;
 * sem edição, segue para quem o espera (o popup que fecha).
 */
export function CampoQueGrava({
  id,
  valor,
  onSave,
  placeholder,
  motivo,
}: {
  readonly id: string;
  readonly valor: string;
  readonly onSave: (valor: string) => void;
  readonly placeholder?: string;
  /** Por que não edita: o campo desliga e diz isso. */
  readonly motivo?: string;
}) {
  const [texto, setTexto] = useState(valor);
  const [valorVisto, setValorVisto] = useState(valor);
  const [focado, setFocado] = useState(false);
  const [gravadoAgora, setGravadoAgora] = useState<string | null>(null);
  // O blur que vem colado num Esc não grava; digitar de novo desfaz a desistência.
  const desistiu = useRef(false);
  if (valor !== valorVisto) {
    // O ajuste de estado na renderização, como o `usePresenca`: sem efeito nem remontagem.
    setValorVisto(valor);
    if (!focado || texto === gravadoAgora) setTexto(valor);
  }
  const gravarSeMudou = () => {
    if (texto.trim() === valor.trim()) return;
    onSave(texto);
    setGravadoAgora(texto);
  };
  return (
    <span
      className="block min-w-0"
      onFocus={() => setFocado(true)}
      onBlur={() => {
        setFocado(false);
        if (desistiu.current) {
          desistiu.current = false;
          return;
        }
        gravarSeMudou();
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          gravarSeMudou();
        } else if (event.key === "Escape" && texto !== valor) {
          event.preventDefault();
          event.stopPropagation();
          desistiu.current = true;
          setTexto(valor);
        }
      }}
    >
      <TextInput
        id={id}
        value={texto}
        onChange={(novo) => {
          desistiu.current = false;
          setTexto(novo);
        }}
        {...(placeholder ? { placeholder } : {})}
        disabled={motivo !== undefined}
        {...(motivo ? { disabledReason: motivo } : {})}
      />
    </span>
  );
}

export function CampoDeArquivo({
  id,
  escolhido,
  aoEscolher,
  accept,
}: {
  /** O id do input (o `Field` aponta o rótulo para ele). */
  readonly id: string;
  /** O que mostrar do arquivo escolhido ("contrato.pdf · 2 MB · PDF"); sem ele, "Nenhum arquivo escolhido.". */
  readonly escolhido: string | undefined;
  readonly aoEscolher: (arquivo: File | null) => void;
  readonly accept?: string;
}) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <input
        id={id}
        type="file"
        className="peer sr-only"
        {...(accept ? { accept } : {})}
        onChange={(event) => {
          aoEscolher(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
      <label
        htmlFor={id}
        className="btn btn-fantasma btn-sm cursor-pointer peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--linha-acento-forte)]"
      >
        {escolhido ? "Trocar arquivo" : "Escolher arquivo"}
      </label>
      <span className="app-meta min-w-0 [overflow-wrap:anywhere]">{escolhido ?? "Nenhum arquivo escolhido."}</span>
    </span>
  );
}
