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
import { TextArea, TextInput } from "@/features/shell/ui";

/**
 * O valor gravado pode mudar por fora (a gravação daqui volta normalizada, outra aba
 * grava): o campo o adota SEM remontar. Uma `key` com o valor remontava o campo a cada
 * Enter, e o foco caía no `<body>` (C7). Em edição (com o foco), o texto da pessoa fica,
 * a não ser que seja o que ela acabou de gravar (aí vale a forma que o servidor guardou).
 *
 * Esc desiste da edição (C7, texto que a pessoa quis largar): o texto volta ao gravado
 * e nada se grava no blur seguinte. O Esc fica no campo só quando havia o que desistir;
 * sem edição, segue para quem o espera (o popup que fecha).
 *
 * Terceira passada · P3-9 (U-237): `multilinha` troca a linha de texto pelo `TextArea` do
 * sistema, de uma linha que cresce com o texto (`autoGrow`, até o teto do componente): o
 * valor longo quebra na largura do cartão e fica à vista sem entrar no campo (o Resumo do
 * Documento tinha 903 px de texto num campo de 292 px, sem quebra e sem `title`). O resto
 * não muda: o Enter grava e não quebra linha (o `preventDefault` do invólucro), o Esc
 * desiste e sair do campo grava. A quebra de linha que chega colada vira espaço, como o
 * campo de uma linha já fazia: o valor continua uma linha só, que a tela só quebra para
 * mostrar. Sem a prop, nada muda (os Atributos da Automação).
 *
 * No celular, o `TextArea` não leva o `.alvo-toque` que o `TextInput` leva, e o de uma
 * linha ficava com uns 37,5 px abaixo de 768 px, sob os 44 px de todo controle. O
 * invólucro marca `data-multilinha`, e o bloco do P3-9 no fim de `componentes.css` dá ao
 * textarea filho dele a altura mínima do `.alvo-toque` (`--controle-h-lg`), no mesmo degrau.
 */
export function CampoQueGrava({
  id,
  valor,
  onSave,
  placeholder,
  motivo,
  multilinha = false,
}: {
  readonly id: string;
  readonly valor: string;
  readonly onSave: (valor: string) => void;
  readonly placeholder?: string;
  /** Por que não edita: o campo desliga e diz isso. */
  readonly motivo?: string;
  /** O texto longo quebra linha na largura do campo, que cresce com ele (U-237). */
  readonly multilinha?: boolean;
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
  const mudar = (novo: string) => {
    desistiu.current = false;
    setTexto(multilinha ? novo.replace(/[ \t]*[\r\n]+[ \t]*/g, " ") : novo);
  };
  const desligado = { disabled: motivo !== undefined, ...(motivo ? { disabledReason: motivo } : {}) };
  return (
    <span
      className="block min-w-0"
      {...(multilinha ? { "data-multilinha": "true" } : {})}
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
      {multilinha ? (
        <TextArea id={id} value={texto} onChange={mudar} rows={1} autoGrow {...(placeholder ? { placeholder } : {})} {...desligado} />
      ) : (
        <TextInput id={id} value={texto} onChange={mudar} {...(placeholder ? { placeholder } : {})} {...desligado} />
      )}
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
