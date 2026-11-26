"use client";

/**
 * NOVA VERSÃO (20, 12.3): o Conteúdo de uma Versão é imutável — editar é
 * criar a Versão N+1, que se torna corrente no mesmo ato (RN-CNH-12). Vem
 * de texto próprio ou de Arquivo; a captura de URL é da Fonte, não da
 * edição. A anterior recebe "Superada em" e guarda os Fragmentos para as
 * Referências históricas (RN-CNH-13).
 */

import { useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { novaVersaoDoDocumento, recusaNoDocumento, type EntradaDeVersao } from "@n1/dominio/operations";
import type { Attachment } from "@n1/dominio/types";
import { Abas, ConfirmDialog, contagem, Field, TextArea } from "@/features/shell/ui";
import { CampoDeArquivo } from "../campos";
import { MEDIA_TYPE_LABEL, mediaTypeDoArquivo, motivoSemVersaoNova, tamanhoDoArquivo } from "./rotulos";
import { motivoSemCodigo, semCodigoDeRegra } from "@/features/shell/sem-codigo";

type Entrada = "texto" | "arquivo";

interface ArquivoEscolhido {
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly mediaType: Attachment["mediaType"];
}

const ENTRADAS: ReadonlyArray<{ readonly chave: Entrada; readonly rotulo: string }> = [
  { chave: "texto", rotulo: "Colar texto" },
  { chave: "arquivo", rotulo: "Arquivo" },
];

export function NovaVersaoDialog({
  documentId,
  open,
  onClose,
  onDone,
}: {
  readonly documentId: string;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDone: (message: string, documentId: string) => void;
}) {
  const state = useData((data) => data);
  const run = useRun();
  const { memberId } = useSession();
  const documento = state.documents.find((d) => d.id === documentId);
  const colecao = documento ? state.collections.find((c) => c.id === documento.collectionId) : undefined;
  const corrente = documento?.versions.find((v) => v.number === documento.currentVersion);
  const textoDaCorrente = corrente?.content.text ?? "";

  const [entrada, setEntrada] = useState<Entrada>("texto");
  // WP6a (U-269): a Versão nova parte do texto da corrente, JÁ NO CAMPO (antes era só o exemplo cinza,
  // que sumia ao digitar): corrigir uma palavra não pede colar o documento inteiro de novo.
  const [texto, setTexto] = useState(textoDaCorrente);
  const [arquivo, setArquivo] = useState<ArquivoEscolhido | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  // A cada abertura o campo volta ao texto da corrente (o padrão "abertoAntes": ajuste no render, sem efeito).
  const [abertoAntes, setAbertoAntes] = useState(open);
  if (open !== abertoAntes) {
    setAbertoAntes(open);
    if (open) {
      setEntrada("texto");
      setTexto(textoDaCorrente);
      setArquivo(null);
      setErro(null);
    }
  }

  const conteudo = (): EntradaDeVersao | undefined => {
    if (entrada === "texto") return texto.trim() ? { kind: "texto", text: texto } : undefined;
    return arquivo ? { kind: "arquivo", ...arquivo } : undefined;
  };

  // Terceira passada · P3-9 (r2-escritor-a-2-01): a recusa de estado pelo estado efetivo (na lixeira, restaurar antes).
  const motivo = !documento
    ? "Documento não encontrado."
    : (motivoSemCodigo(recusaNoDocumento(state, memberId, documento, "editar")) ??
      motivoSemVersaoNova(documento, colecao) ??
      (conteudo() === undefined
        ? entrada === "texto"
          ? "Cole ou escreva o texto do Documento."
          : "Escolha o arquivo."
        : entrada === "texto" && texto.trim() === textoDaCorrente.trim()
          ? "Mude o texto antes: ele está igual ao da Versão corrente."
          : undefined));

  const reset = () => {
    setEntrada("texto");
    setTexto(textoDaCorrente);
    setArquivo(null);
    setErro(null);
  };

  const confirmar = () => {
    const c = conteudo();
    if (!c) return;
    const result = run((data, me) => novaVersaoDoDocumento(data, me, documentId, c));
    if (!result.ok) {
      setErro(semCodigoDeRegra(result.error));
      return;
    }
    reset();
    const n = result.value.fragments.length;
    onDone(`Versão ${result.value.number} criada e tornada corrente, com ${contagem(n, "Fragmento", "Fragmentos")}.`, documentId);
  };

  return (
    <ConfirmDialog
      modo="formulario"
      open={open}
      wide
      title={corrente ? `Nova Versão (v${corrente.number + 1})` : "Nova Versão"}
      description="Mudar o conteúdo cria a próxima Versão, que passa a valer na hora. A anterior continua guardada no histórico."
      confirmLabel="Criar Versão"
      {...(motivo ? { confirmDisabledReason: motivo } : {})}
      onConfirm={confirmar}
      onCancel={() => {
        reset();
        onClose();
      }}
    >
      <div className="grid gap-4">
        <div className="painel">
          <Abas rotulo="Origem do conteúdo" abas={ENTRADAS} ativa={entrada} aoTrocar={(chave) => setEntrada(chave as Entrada)} />
          <div key={entrada} className="aparecer min-h-80 p-4">
            {entrada === "texto" ? (
              <Field label="Texto" required hint={textoDaCorrente ? "Começa com o texto da Versão corrente: edite o que mudou. Cada parágrafo vira um Fragmento." : "Cada parágrafo vira um Fragmento."}>
                {(id) => <TextArea id={id} value={texto} onChange={setTexto} rows={10} placeholder="Cole ou escreva o conteúdo da nova Versão" />}
              </Field>
            ) : (
              <Field label="Arquivo" required hint="Até 25 MB. Por enquanto só o nome, o tamanho e o tipo do arquivo são guardados; áudio e vídeo esperam transcrição.">
                {(id) => (
                  <CampoDeArquivo
                    id={id}
                    escolhido={arquivo ? `${arquivo.fileName} · ${tamanhoDoArquivo(arquivo.sizeBytes)} · ${MEDIA_TYPE_LABEL[arquivo.mediaType]}` : undefined}
                    aoEscolher={(file) => setArquivo(file ? { fileName: file.name, sizeBytes: file.size, mediaType: mediaTypeDoArquivo(file) } : null)}
                  />
                )}
              </Field>
            )}
          </div>
        </div>
        {erro ? (
          <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
            {erro}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
