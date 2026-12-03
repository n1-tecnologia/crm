"use client";

/**
 * FECHAR COM O QUE FOI DIGITADO PERGUNTA ANTES (U-088, segunda passada).
 *
 * O diálogo de formulário do CRM (Editar Empresa, Nova Empresa) fechava no Esc,
 * no X, no clique fora e no Cancelar sem perguntar, e o que a pessoa digitou
 * sumia. O Esc é o caso mais traiçoeiro: quem aperta Esc num seletor quer fechar
 * a lista, e um Esc que chega ao diálogo leva o formulário inteiro junto.
 *
 * `useDescarteConfirmado` devolve o `pedirParaFechar` (o `onCancel` do diálogo:
 * sem alteração, fecha na hora; com alteração, pergunta) e o `dialogo` da
 * pergunta, que a tela desenha DEPOIS do diálogo do formulário, como irmão e
 * nunca dentro dele (o diálogo tem `transform` na entrada e rolagem no corpo, e
 * um `fixed` lá dentro ficaria preso a ele, Lei 2). Sendo o último
 * `aria-modal` do documento, é ele quem recebe o Esc e o Tab enquanto pergunta.
 *
 * "Continuar editando" (e o Esc da pergunta) volta ao formulário com o foco onde
 * estava (pelo clique no véu, que manda o foco ao `<body>`, no primeiro campo
 * dele). "Descartar alterações" fecha a pergunta PRIMEIRO e o formulário no
 * efeito seguinte: assim a pergunta devolve o foco ao campo e, logo depois, o
 * formulário o devolve a quem o abriu (o "Editar", o "Nova Empresa"). Fechar os
 * dois no mesmo gesto deixava a ordem das devoluções ao acaso.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/features/shell/ui";

export const TITULO_DO_DESCARTE = "Descartar as alterações?";
export const CONFIRMAR_DESCARTE = "Descartar alterações";
export const CONTINUAR_EDITANDO = "Continuar editando";

/** O primeiro campo que se edita num formulário (a regra do foco inicial do `useModal`). */
const CAMPO = 'input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [role="combobox"]';

/**
 * "Continuar editando" pelo clique no véu (revisão da segunda passada): o véu não recebe foco, e o clique nele manda o
 * foco ao `<body>` ANTES de o formulário pedir para fechar. A pergunta guardava o `<body>` como quem a abriu e o
 * devolvia a ele, com o formulário ainda aberto; o `useModal` só prende o Tab a partir de um elemento do diálogo, e o
 * Tab seguinte ia ao conteúdo atrás. Se, fechada a pergunta, o foco não está no formulário (o último `aria-modal` que
 * resta), ele volta a quem o tinha quando se pediu para fechar (se for do formulário) ou ao primeiro campo.
 */
function devolverAoFormulario(antes: Element | null): void {
  const modais = document.querySelectorAll<HTMLElement>('[aria-modal="true"]');
  const formulario = modais[modais.length - 1];
  if (!formulario) return;
  const agora = document.activeElement;
  if (agora && agora !== document.body && formulario.contains(agora)) return;
  if (antes instanceof HTMLElement && antes.isConnected && formulario.contains(antes)) {
    antes.focus({ preventScroll: true });
    return;
  }
  (formulario.querySelector<HTMLElement>(CAMPO) ?? formulario).focus({ preventScroll: true });
}

export function useDescarteConfirmado({
  ativo = true,
  sujo,
  fechar,
  oQueSePerde,
}: {
  /** O formulário está aberto (o diálogo que sempre fica montado passa o `open` dele). Fechado, a pergunta some. */
  readonly ativo?: boolean;
  /** Há algo digitado que ainda não foi salvo. */
  readonly sujo: boolean;
  /** Fecha o formulário de vez (descartando o rascunho). */
  readonly fechar: () => void;
  /** A frase da pergunta: "O que você mudou nesta Empresa ainda não foi salvo e se perde ao fechar." */
  readonly oQueSePerde: string;
}): { readonly pedirParaFechar: () => void; readonly dialogo: ReactNode } {
  const [perguntando, setPerguntando] = useState(false);
  // O formulário que fecha por outro caminho (a URL mudou) leva a pergunta junto: reaberto, ele não abre perguntando.
  const [ativoVisto, setAtivoVisto] = useState(ativo);
  if (ativo !== ativoVisto) {
    setAtivoVisto(ativo);
    if (!ativo) setPerguntando(false);
  }
  // O "Descartar" vale para o efeito que roda depois de a pergunta fechar (e devolver o foco).
  const descartar = useRef(false);
  // O "Continuar editando" (e o Esc da pergunta) também: o efeito confere se o foco voltou ao formulário.
  const continuar = useRef(false);
  // Quem tinha o foco quando se pediu para fechar (o campo do Esc, o X; o <body>, no clique no véu).
  const focoAoPedir = useRef<Element | null>(null);
  // `fechar` costuma ser uma arrow nova a cada render: o efeito lê a mais recente.
  const fecharAtual = useRef(fechar);
  useEffect(() => {
    fecharAtual.current = fechar;
  });

  // Roda depois de o `useModal` da pergunta devolver o foco a quem a abriu (as limpezas vêm antes dos efeitos novos).
  useEffect(() => {
    if (perguntando) return;
    if (descartar.current) {
      descartar.current = false;
      fecharAtual.current();
      return;
    }
    if (!continuar.current) return;
    continuar.current = false;
    devolverAoFormulario(focoAoPedir.current);
  }, [perguntando]);

  const pedirParaFechar = () => {
    if (!sujo) {
      fechar();
      return;
    }
    focoAoPedir.current = document.activeElement;
    setPerguntando(true);
  };

  const dialogo = (
    <ConfirmDialog
      open={perguntando && ativo}
      title={TITULO_DO_DESCARTE}
      description={oQueSePerde}
      confirmLabel={CONFIRMAR_DESCARTE}
      cancelLabel={CONTINUAR_EDITANDO}
      destructive
      onConfirm={() => {
        descartar.current = true;
        setPerguntando(false);
      }}
      onCancel={() => {
        continuar.current = true;
        setPerguntando(false);
      }}
    />
  );

  return { pedirParaFechar, dialogo };
}
