"use client";

/**
 * D-19-12 — "Novo Documento": o diálogo mínimo, só o título, aberto por
 * `?criar=documento:<space|folder>:<id>` (o mesmo parâmetro do "+" da árvore e
 * do "Criar" das páginas, que `useCreateContainerDialog` já grava).
 *
 * É um diálogo à parte, e não mais um tipo dentro de `CreateContainerDialog`, de
 * propósito: aquele tem templates, privacidade, cor e Canais, e o Documento não
 * tem nada disso (A8). `useCreateContainerDialog` devolve `creating: null` para
 * `documento`, então os dois nunca abrem juntos.
 *
 * Quem decide é o domínio: `createDoc` confere `mayBuild` no pai, o título e o
 * ciclo de vida do pai. A tela só mostra a recusa e, como a cópia local pode
 * divergir do servidor, só navega para o id que o SERVIDOR devolveu.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useRunConfirmado } from "@/dados/store";
import { CREATE_CONTAINER_PARAM } from "@/features/estrutura/create-container-dialog";
import { ConfirmDialog, Field } from "@/features/shell/ui";
import { createDoc, LIMITE_DO_TITULO_DO_DOC } from "@n1/dominio/operations";
import type { Doc } from "@n1/dominio/types";

type TipoDoPai = "space" | "folder";

export interface AlvoDoDocumento {
  readonly parentType: TipoDoPai;
  readonly parentId: string;
}

/**
 * O que o `?criar=` aponta quando é um Documento: só `documento:<space|folder>:<id>`. Qualquer outra forma (tipo de pai
 * inválido, id ausente, outro tipo de criação) é `null` e não abre nada (T-19-27); o domínio ainda recusa um id que não
 * existe ou que a pessoa não alcança.
 */
export function useCriarDocumentoDialog(): { readonly alvo: AlvoDoDocumento | null; readonly fechar: () => void } {
  const router = useRouter();
  const query = useSearchParams();
  const pathname = typeof window === "undefined" ? "" : window.location.pathname;

  const bruto = query.get(CREATE_CONTAINER_PARAM);
  const alvo = ((): AlvoDoDocumento | null => {
    if (!bruto) return null;
    const [tipo, parentType, parentId] = bruto.split(":");
    if (tipo !== "documento") return null;
    if ((parentType !== "space" && parentType !== "folder") || !parentId) return null;
    return { parentType, parentId };
  })();

  return {
    alvo,
    fechar: () => {
      const proximo = new URLSearchParams(query.toString());
      proximo.delete(CREATE_CONTAINER_PARAM);
      router.replace(proximo.size > 0 ? `${pathname}?${proximo}` : pathname, { scroll: false });
    },
  };
}

/**
 * Montado uma vez na casca, fora do `<aside>`: abre também com o painel recolhido. `onDone` recebe a frase do Toast e o
 * endereço do Documento criado; quem fecha o diálogo é a navegação, como em `CreateContainerDialog` (fechar aqui desfaria o
 * `push`).
 */
export function CriarDocumentoDialog({ onDone }: { readonly onDone: (mensagem: string, href: string) => void }) {
  const { alvo, fechar } = useCriarDocumentoDialog();
  if (!alvo) return null;
  // Outro pai, outro diálogo: o título digitado para um não vale para o outro.
  return <DialogoDeCriarDocumento key={`${alvo.parentType}:${alvo.parentId}`} alvo={alvo} onClose={fechar} onDone={onDone} />;
}

function DialogoDeCriarDocumento({
  alvo,
  onClose,
  onDone,
}: {
  readonly alvo: AlvoDoDocumento;
  readonly onClose: () => void;
  readonly onDone: (mensagem: string, href: string) => void;
}) {
  const runConfirmado = useRunConfirmado();
  const [titulo, setTitulo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  // Confirmado pelo servidor: o diálogo espera a navegação fechá-lo, e o botão não deixa criar um segundo.
  const [aberto, setAberto] = useState(false);

  const confirmar = () => {
    if (gravando || aberto) return;
    const { local, confirmado } = runConfirmado<Doc>((estado, quem) =>
      createDoc(estado, quem, { title: titulo, parentType: alvo.parentType, parentId: alvo.parentId }),
    );
    if (!local.ok) {
      setErro(local.error);
      return;
    }
    setErro(null);
    setGravando(true);
    void confirmado.then((resposta) => {
      setGravando(false);
      if (!resposta.ok) {
        // A recusa do servidor (corrida, ou o que a cópia local não via): o diálogo fica, com o que foi digitado.
        setErro(resposta.error);
        return;
      }
      setAberto(true);
      // O id do SERVIDOR, nunca o da cópia (checklist E1); o título é o que ficou gravado, já aparado.
      onDone(`Documento criado: ${resposta.value.title}.`, `/estrutura/documentos/${resposta.value.id}`);
    });
  };

  const motivoParaNaoCriar = gravando ? "Criando…" : aberto ? "Abrindo o Documento…" : undefined;

  return (
    <ConfirmDialog
      open
      title="Novo Documento"
      description="Dê um título. O texto você escreve na página do Documento."
      confirmLabel="Criar"
      confirmCarregando={gravando}
      {...(motivoParaNaoCriar ? { confirmDisabledReason: motivoParaNaoCriar } : {})}
      onConfirm={confirmar}
      onCancel={() => {
        if (gravando) return; // fecha só depois da resposta do servidor
        onClose();
      }}
    >
      <Field label="Título" required {...(erro ? { error: erro } : {})}>
        {(id) => (
          <input
            id={id}
            type="text"
            value={titulo}
            maxLength={LIMITE_DO_TITULO_DO_DOC}
            onChange={(evento) => setTitulo(evento.target.value)}
            onKeyDown={(evento) => {
              if (evento.key === "Enter") {
                evento.preventDefault();
                confirmar();
              }
            }}
            placeholder="Por exemplo: Ata da reunião"
            aria-required
            aria-invalid={erro !== null}
            className="campo alvo-toque"
          />
        )}
      </Field>
    </ConfirmDialog>
  );
}
