"use client";

/**
 * O editor do corpo do Documento (D-19-05, D-19-06, D-19-07): um `<textarea>` com a barra de formatação, a leitura do
 * Markdown e a linha de situação do salvamento.
 *
 * Quem monta decide a identidade: `key` pelo Doc (e pela geração do "Recarregar"), porque o texto lido vale só para a
 * abertura e o estado de salvamento (versão-base, rascunho) mora no hook `useAutosaveDoDoc`, que nasce com o editor.
 *
 * Sem permissão de editar, ou com o Documento arquivado ou na lixeira, só existe a leitura, com o motivo.
 */

import { useEffect, useRef, useState } from "react";
import { LIMITE_DO_CORPO_DO_DOC } from "@n1/dominio/operations";
import type { Id } from "@n1/dominio/types";
import { useAutosaveDoDoc, type CorpoLido, type SituacaoDoSalvamento } from "@/dados/docs";
import { Button, Segmentos } from "@/features/shell/ui";
import { BarraDoEditor } from "./barra-do-editor";
import { aplicarFormato, type FormatoDaBarra } from "./formatar";
import { LeituraDoMarkdown } from "./leitura-do-markdown";

type Modo = "escrever" | "ler";

const ROTULO_DA_SITUACAO: Record<SituacaoDoSalvamento, string> = {
  salvo: "Salvo",
  alterado: "Alterações não salvas",
  salvando: "Salvando…",
  conflito: "",
  erro: "",
};

const numero = (valor: number): string => valor.toLocaleString("pt-BR");

export function EditorDoDocumento({
  docId,
  corpo,
  podeEditar,
  motivoDeSoLeitura,
  onRecarregar,
}: {
  readonly docId: Id;
  readonly corpo: CorpoLido;
  readonly podeEditar: boolean;
  /** Por que não se pode editar (mostrado ao lado da leitura); ignorado quando `podeEditar`. */
  readonly motivoDeSoLeitura?: string;
  readonly onRecarregar: () => void;
}) {
  const [texto, setTexto] = useState(corpo.texto);
  const [modo, setModo] = useState<Modo>(() => (podeEditar && corpo.texto === "" ? "escrever" : "ler"));
  const salvamento = useAutosaveDoDoc(docId, { texto: corpo.texto, updatedAt: corpo.updatedAt });
  const campo = useRef<HTMLTextAreaElement>(null);
  /** A seleção que a barra pede depois de escrever no texto: aplicada no efeito, depois que o campo recebe o texto novo. */
  const selecaoPedida = useRef<{ readonly inicio: number; readonly fim: number } | null>(null);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    const pedida = selecaoPedida.current;
    const elemento = campo.current;
    if (!pedida || !elemento) return;
    selecaoPedida.current = null;
    elemento.focus();
    elemento.setSelectionRange(pedida.inicio, pedida.fim);
  }, [texto]);

  const aoMudar = (novo: string) => {
    setTexto(novo);
    salvamento.aoDigitar(novo);
  };

  const aoFormatar = (formato: FormatoDaBarra) => {
    const elemento = campo.current;
    if (!elemento) return;
    const resultado = aplicarFormato(elemento.value, elemento.selectionStart, elemento.selectionEnd, formato);
    selecaoPedida.current = { inicio: resultado.inicio, fim: resultado.fim };
    aoMudar(resultado.texto);
  };

  const copiarRascunho = () => {
    void navigator.clipboard.writeText(texto).then(
      () => setCopiado(true),
      () => setCopiado(false),
    );
  };

  const emConflito = salvamento.situacao === "conflito";
  const passou = texto.length > LIMITE_DO_CORPO_DO_DOC;

  if (!podeEditar) {
    return (
      <div className="grid gap-3">
        {motivoDeSoLeitura ? <p className="app-meta">{motivoDeSoLeitura}</p> : null}
        <LeituraDoMarkdown texto={texto} />
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmentos
          rotulo="Modo do Documento"
          opcoes={[
            { valor: "escrever", rotulo: "Escrever" },
            { valor: "ler", rotulo: "Ler" },
          ]}
          valor={modo}
          aoTrocar={setModo}
        />
        {modo === "escrever" ? <BarraDoEditor onFormatar={aoFormatar} /> : null}
      </div>

      {modo === "escrever" ? (
        <textarea
          ref={campo}
          aria-label="Texto do Documento"
          className="campo app-base"
          style={{ height: "auto", minHeight: "24rem", paddingBlock: "var(--e-3)", resize: "vertical" }}
          value={texto}
          maxLength={LIMITE_DO_CORPO_DO_DOC}
          onChange={(evento) => aoMudar(evento.target.value)}
          onBlur={salvamento.salvarAgora}
        />
      ) : (
        <LeituraDoMarkdown texto={texto} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="app-meta" style={{ color: salvamento.situacao === "erro" ? "var(--erro)" : "var(--texto-3)" }}>
          {salvamento.situacao === "erro" ? salvamento.mensagem : ROTULO_DA_SITUACAO[salvamento.situacao]}
        </p>
        <span className="app-meta app-numero" style={{ color: passou ? "var(--erro)" : "var(--texto-3)" }}>
          {numero(texto.length)} / {numero(LIMITE_DO_CORPO_DO_DOC)}
        </span>
      </div>

      {emConflito ? (
        <div role="alert" className="grid gap-2 app-base" style={{ color: "var(--erro)" }}>
          <p>{salvamento.mensagem}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={copiarRascunho}>
              Copiar meu texto
            </Button>
            <Button size="sm" variant="primary" onClick={onRecarregar}>
              Recarregar
            </Button>
            {copiado ? <span className="app-meta" style={{ color: "var(--texto-3)" }}>Texto copiado.</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
