"use client";

/**
 * A página do Documento (D-19-12): `/estrutura/documentos/[documento]`.
 *
 * O Documento (título, pai, ciclo) vem do estado da tela; o CORPO vem de `GET /docs/:docId/corpo` (`useCorpoDoDoc`) e
 * nunca entra no estado (D-19-03). Um Documento que não existe ou que a pessoa não alcança mostra a mesma frase
 * ("Documento não encontrado."), como as páginas de Espaço e de Pasta; um Documento arquivado ou na lixeira não está na
 * carga normal, então a página os pede ao servidor antes de concluir que não existe, e os abre só para leitura.
 */

import { useState } from "react";
import { containerPath, effectiveLifecycleOfDoc, memberReachesDoc } from "@n1/dominio/derive";
import { LIMITE_DO_TITULO_DO_DOC, recusaDeEditarDoc, updateDoc } from "@n1/dominio/operations";
import type { Doc, Id } from "@n1/dominio/types";
import { EsqueletoDeTela } from "@/design/esqueletos";
import { useData, useRunConfirmado, useSession } from "@/dados/store";
import { useCorpoDoDoc } from "@/dados/docs";
import { useInativos } from "@/dados/inativos";
import { useFormat } from "@/features/shell/use-format";
import { Button, CorpoDeTela, EmptyState, PageHeader, StateSeal, Toast } from "@/features/shell/ui";
import { EditorDoDocumento } from "./editor-do-documento";

const DICA_DE_NAO_ENCONTRADO = "Ele pode ter sido eliminado, ou você não tem permissão para vê-lo.";

function NaoEncontrado({ dica = DICA_DE_NAO_ENCONTRADO }: { readonly dica?: string }) {
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Registro não encontrado" />
      <CorpoDeTela>
        <EmptyState title="Documento não encontrado." hint={dica} />
      </CorpoDeTela>
    </div>
  );
}

export function PaginaDoDocumento({ docId }: { readonly docId: Id }) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const fmt = useFormat();
  const runConfirmado = useRunConfirmado();
  // Leitura defensiva: uma api sem `docs` (A9) não pode derrubar a página.
  const doc: Doc | undefined = (state.docs ?? []).find((d) => d.id === docId);

  // O Doc arquivado ou na lixeira não vem na carga normal. Quem o pediu uma vez continua pedindo: se o pedido fosse solto
  // assim que o Doc aparece, a próxima re-hidratação o tiraria do estado e a página diria "não encontrado" no meio da leitura.
  const [pediuInativos, setPediuInativos] = useState(false);
  if (doc === undefined && !pediuInativos) setPediuInativos(true);
  const inativos = useInativos("conteineres", undefined, pediuInativos);

  const leitura = useCorpoDoDoc(docId);
  const [geracao, setGeracao] = useState(0);
  const [renomeando, setRenomeando] = useState(false);
  const [rascunhoDoTitulo, setRascunhoDoTitulo] = useState("");
  const [erro, setErro] = useState<string | null>(null);

  if (doc === undefined) {
    if (inativos.carregando) return <EsqueletoDeTela forma="registro" />;
    return <NaoEncontrado {...(inativos.erro ? { dica: inativos.erro } : {})} />;
  }
  // B38 — privado sem concessão: não existe para quem não alcança, nem o nome.
  if (!memberReachesDoc(state, memberId, doc.id) || leitura.naoEncontrado) return <NaoEncontrado />;

  const recusa = recusaDeEditarDoc(state, memberId, doc.id);
  const podeEditar = recusa === undefined;
  const ativo = effectiveLifecycleOfDoc(state, doc.id) === "ativo";
  const motivoDeSoLeitura = ativo ? recusa : "Restaure o Documento para editar.";
  const caminho = containerPath(state, doc.parentType, doc.parentId)
    .map((no) => no.name)
    .join(" / ");

  const abrirRenomear = () => {
    setRascunhoDoTitulo(doc.title);
    setErro(null);
    setRenomeando(true);
  };

  const gravarTitulo = () => {
    setRenomeando(false);
    const novo = rascunhoDoTitulo;
    if (novo.trim() === doc.title) return;
    const { local, confirmado } = runConfirmado((dados, quem) => updateDoc(dados, quem, doc.id, { title: novo }));
    if (!local.ok) {
      setErro(local.error);
      return;
    }
    setErro(null);
    void confirmado.then((resposta) => {
      if (!resposta.ok) setErro(resposta.error);
    });
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={caminho}
        title={doc.title}
        seal={<StateSeal state={effectiveLifecycleOfDoc(state, doc.id)} genero="masculino" />}
        meta={`Atualizado em ${fmt.instant(doc.updatedAt)}`}
        actions={
          podeEditar && !renomeando ? (
            <Button size="sm" onClick={abrirRenomear}>
              Renomear
            </Button>
          ) : undefined
        }
        details={
          renomeando ? (
            <input
              autoFocus
              aria-label="Título do Documento"
              className="campo app-base"
              title={doc.title}
              maxLength={LIMITE_DO_TITULO_DO_DOC}
              value={rascunhoDoTitulo}
              onChange={(evento) => setRascunhoDoTitulo(evento.target.value)}
              onBlur={gravarTitulo}
              onKeyDown={(evento) => {
                if (evento.key === "Enter") {
                  evento.preventDefault();
                  gravarTitulo();
                } else if (evento.key === "Escape") {
                  evento.preventDefault();
                  setRenomeando(false);
                }
              }}
            />
          ) : undefined
        }
      />

      <CorpoDeTela>
        {erro ? (
          <div className="mb-3">
            <Toast tone="error" onDismiss={() => setErro(null)}>
              {erro}
            </Toast>
          </div>
        ) : null}
        {leitura.erro ? (
          <EmptyState title="Não foi possível abrir o Documento." hint={leitura.erro} />
        ) : leitura.corpo === undefined ? (
          <EsqueletoDeTela forma="registro" />
        ) : (
          <EditorDoDocumento
            key={`${doc.id}:${geracao}`}
            docId={doc.id}
            corpo={leitura.corpo}
            podeEditar={podeEditar}
            {...(motivoDeSoLeitura ? { motivoDeSoLeitura } : {})}
            onRecarregar={() => {
              setGeracao((g) => g + 1);
              void leitura.recarregar();
            }}
          />
        )}
      </CorpoDeTela>
    </div>
  );
}
