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
 *
 * 19-07 acrescenta «Renomear» e «Mover para…» da linha do Documento na árvore, cada um por um parâmetro de URL próprio
 * (`?renomear-documento=<id>`, `?mover-documento=<id>`), montados fora do `<aside>` como o `MoverConteinerDialog`.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useData, useRunConfirmado, useSession } from "@/dados/store";
import { CREATE_CONTAINER_PARAM } from "@/features/estrutura/create-container-dialog";
import { ConfirmDialog, Field, Select, type Option } from "@/features/shell/ui";
import { containerPath, memberReachesContainer, memberReachesDoc } from "@n1/dominio/derive";
import { createDoc, LIMITE_DO_TITULO_DO_DOC, moveDoc, recusaDeEditarDoc, recusaDeMoverDoc, updateDoc, type DestinoDoDoc } from "@n1/dominio/operations";
import type { DataState } from "@n1/dominio/state";
import type { Doc, Id } from "@n1/dominio/types";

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
      modo="formulario"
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

export const RENOMEAR_DOCUMENTO_PARAM = "renomear-documento";
export const MOVER_DOCUMENTO_PARAM = "mover-documento";

/**
 * O Documento que um parâmetro de URL aponta (`?renomear-documento=` ou `?mover-documento=`), com o gesto de abrir e o de
 * fechar. O id é editável na barra de endereço (T-19-30): quem desenha o diálogo confere que o Documento existe e que o
 * Membro o alcança, e um id que não passa não abre nada.
 */
function useParametroDeDocumento(param: string): {
  readonly id: Id | null;
  readonly abrir: (id: Id) => void;
  readonly fechar: () => void;
} {
  const router = useRouter();
  const query = useSearchParams();
  const pathname = typeof window === "undefined" ? "" : window.location.pathname;
  return {
    id: query.get(param) || null,
    abrir: (id) => {
      const proximo = new URLSearchParams(query.toString());
      proximo.set(param, id);
      router.replace(`${pathname}?${proximo}`, { scroll: false });
    },
    fechar: () => {
      const proximo = new URLSearchParams(query.toString());
      proximo.delete(param);
      router.replace(proximo.size > 0 ? `${pathname}?${proximo}` : pathname, { scroll: false });
    },
  };
}

/** O Doc que o Membro alcança, ou `undefined` (id desconhecido, ou de um pai que ele não alcança, não abre nada). */
function acharDocAlcancado(data: DataState, memberId: Id, id: Id | null): Doc | undefined {
  if (!id) return undefined;
  const doc = (data.docs ?? []).find((d) => d.id === id);
  return doc && memberReachesDoc(data, memberId, doc.id) ? doc : undefined;
}

export function useRenomearDocumentoDialog(): { readonly renomeando: Id | null; readonly openRenomear: (id: Id) => void; readonly closeRenomear: () => void } {
  const { id, abrir, fechar } = useParametroDeDocumento(RENOMEAR_DOCUMENTO_PARAM);
  return { renomeando: id, openRenomear: abrir, closeRenomear: fechar };
}

export function useMoverDocumentoDialog(): { readonly movendo: Id | null; readonly openMover: (id: Id) => void; readonly closeMover: () => void } {
  const { id, abrir, fechar } = useParametroDeDocumento(MOVER_DOCUMENTO_PARAM);
  return { movendo: id, openMover: abrir, closeMover: fechar };
}

/** Montado uma vez na casca, fora do `<aside>`. `onDone` recebe a frase do Toast, dita só depois da resposta do servidor. */
export function RenomearDocumentoDialog({ onDone }: { readonly onDone: (mensagem: string) => void }) {
  const { renomeando, closeRenomear } = useRenomearDocumentoDialog();
  const data = useData((atual) => atual);
  const { memberId } = useSession();
  const doc = acharDocAlcancado(data, memberId, renomeando);
  if (!doc) return null;
  // Outro Documento, outro diálogo: o título digitado para um não vale para o outro.
  return <DialogoDeRenomear key={doc.id} docId={doc.id} tituloInicial={doc.title} onClose={closeRenomear} onDone={onDone} />;
}

function DialogoDeRenomear({
  docId,
  tituloInicial,
  onClose,
  onDone,
}: {
  readonly docId: Id;
  readonly tituloInicial: string;
  readonly onClose: () => void;
  readonly onDone: (mensagem: string) => void;
}) {
  const runConfirmado = useRunConfirmado();
  const [titulo, setTitulo] = useState(tituloInicial);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);

  const confirmar = () => {
    if (gravando) return;
    const { local, confirmado } = runConfirmado<Doc>((estado, quem) => updateDoc(estado, quem, docId, { title: titulo }));
    if (!local.ok) {
      setErro(local.error);
      return;
    }
    setErro(null);
    setGravando(true);
    void confirmado.then((resposta) => {
      setGravando(false);
      if (!resposta.ok) {
        // A recusa do servidor (título repetido por uma corrida, ou o que a cópia local não via): o diálogo fica, com o que foi digitado.
        setErro(resposta.error);
        return;
      }
      onClose();
      onDone(`Documento renomeado: ${resposta.value.title}.`);
    });
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title="Renomear Documento"
      description="O título aparece na barra lateral, na página do Documento e na Lixeira."
      confirmLabel="Renomear"
      confirmCarregando={gravando}
      {...(gravando ? { confirmDisabledReason: "Renomeando…" } : {})}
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
            aria-required
            aria-invalid={erro !== null}
            className="campo alvo-toque"
          />
        )}
      </Field>
    </ConfirmDialog>
  );
}

const valorDoDestino = (destino: DestinoDoDoc): string => `${destino.parentType}:${destino.parentId}`;

function lerDestino(valor: string): DestinoDoDoc | undefined {
  const [parentType, parentId] = valor.split(":");
  if ((parentType !== "space" && parentType !== "folder") || !parentId) return undefined;
  return { parentType, parentId };
}

/**
 * Os Espaços, Pastas e Subpastas que o Membro alcança e em que `recusaDeMoverDoc` não recusa (o pai atual, os inativos,
 * os que ele não constrói e os que já têm um Documento com o mesmo título saem). Cada um leva o caminho ("Espaço / Pasta").
 */
function destinosPossiveis(data: DataState, memberId: Id, doc: Doc): Option[] {
  const candidatos: DestinoDoDoc[] = [
    ...data.spaces.filter((s) => memberReachesContainer(data, memberId, "space", s.id)).map((s): DestinoDoDoc => ({ parentType: "space", parentId: s.id })),
    ...data.folders.filter((f) => memberReachesContainer(data, memberId, "folder", f.id)).map((f): DestinoDoDoc => ({ parentType: "folder", parentId: f.id })),
  ];
  return candidatos
    .filter((destino) => recusaDeMoverDoc(data, memberId, doc.id, destino) === undefined)
    .map((destino) => ({
      value: valorDoDestino(destino),
      label: containerPath(data, destino.parentType, destino.parentId)
        .map((no) => no.name)
        .join(" / "),
    }));
}

/** Montado uma vez na casca, fora do `<aside>`. `onDone` recebe a frase do Toast, dita só depois da resposta do servidor. */
export function MoverDocumentoDialog({ onDone }: { readonly onDone: (mensagem: string) => void }) {
  const { movendo, closeMover } = useMoverDocumentoDialog();
  const data = useData((atual) => atual);
  const { memberId } = useSession();
  const doc = acharDocAlcancado(data, memberId, movendo);
  if (!doc) return null;
  return <DialogoDeMoverDocumento key={doc.id} doc={doc} onClose={closeMover} onDone={onDone} />;
}

function DialogoDeMoverDocumento({ doc, onClose, onDone }: { readonly doc: Doc; readonly onClose: () => void; readonly onDone: (mensagem: string) => void }) {
  const data = useData((atual) => atual);
  const { memberId } = useSession();
  const runConfirmado = useRunConfirmado();
  const [escolhido, setEscolhido] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  // Quando o servidor responde, a resposta muda o estado ANTES de este diálogo fechar: o Documento já está no destino e
  // qualquer leitura nova perderia as opções. As opções ficam congeladas no instante de gravar.
  const [congeladas, setCongeladas] = useState<Option[] | null>(null);

  const opcoes = congeladas ?? destinosPossiveis(data, memberId, doc);
  const destino = lerDestino(escolhido);
  const semLugar = opcoes.length === 0 ? (recusaDeEditarDoc(data, memberId, doc.id) ?? "Não há outro lugar para onde você possa mover este Documento.") : undefined;

  const confirmar = () => {
    if (!destino || gravando) return;
    const nomeDoDestino = (opcoes.find((o) => o.value === escolhido)?.label ?? "").split(" / ").at(-1) ?? "";
    const { local, confirmado } = runConfirmado<Doc>((estado, quem) => moveDoc(estado, quem, doc.id, destino));
    if (!local.ok) {
      setErro(local.error);
      return;
    }
    setErro(null);
    setCongeladas(opcoes);
    setGravando(true);
    void confirmado.then((resposta) => {
      setGravando(false);
      setCongeladas(null);
      if (!resposta.ok) {
        setErro(resposta.error);
        return;
      }
      onClose();
      onDone(`Documento movido para ${nomeDoDestino}.`);
    });
  };

  const motivoParaNaoMover = gravando ? "Movendo…" : destino === undefined ? "Escolha o destino." : undefined;

  return (
    <ConfirmDialog
      modo="formulario"
      open
      title={`Mover “${doc.title}”`}
      description="O Documento muda de lugar e fica no fim do grupo de Documentos do destino."
      confirmLabel="Mover"
      confirmCarregando={gravando}
      {...(motivoParaNaoMover ? { confirmDisabledReason: motivoParaNaoMover } : {})}
      onConfirm={confirmar}
      onCancel={() => {
        if (gravando) return; // fecha só depois da resposta do servidor
        onClose();
      }}
    >
      <div className="grid gap-3">
        {semLugar ? (
          <p className="app-base" style={{ color: "var(--texto-3)" }}>
            {semLugar}
          </p>
        ) : (
          <Field label="Para onde">
            {(id) => (
              <Select
                id={id}
                value={escolhido}
                onChange={(valor) => {
                  setEscolhido(valor);
                  setErro(null);
                }}
                options={opcoes}
                searchable
                placeholder="Escolher destino"
                semOpcoes="Nenhum destino disponível."
              />
            )}
          </Field>
        )}
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
