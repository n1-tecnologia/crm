"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icone, TextoTruncado } from "@/features/shell/ui";
import { dentroDaModalDoTopo } from "@/design/components";

/**
 * O que recebe o foco quando o editor abre: o CONTROLE de entrada (o seletor, o campo, o interruptor),
 * na ordem do documento. Botão de ação ou de remoção nunca: no MultiSelect os chips vêm antes do
 * seletor, e o foco no "x" do primeiro fazia o Enter seguinte tirar o Responsável (e gravar na hora);
 * no Rastrear tempo, ligar o cronômetro. Sem controle de entrada (o tempo de uma Tarefa só leitura), o
 * foco vai ao "Pronto" da linha.
 */
const CONTROLE_DE_ENTRADA =
  "[role=combobox]:not([aria-disabled=true]):not([disabled]), input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [role=switch]:not([disabled]), [role=radio]:not([disabled])";

/**
 * A LINHA DE PROPRIEDADE da ficha, no molde do ClickUp: ícone, rótulo e o
 * valor numa linha compacta. Ela não é um cartão nem tem caixa de edição à
 * vista — o editor só aparece quando se clica na linha, no lugar do valor, e
 * fecha com "Pronto", Esc ou um clique fora. Um clique numa linha que não
 * edita não faz nada, e a linha não finge que faria.
 *
 * O editor recebido já grava ao mudar (é o que os editores da Tarefa fazem);
 * a linha só decide QUANDO ele existe.
 *
 * WP4 (escritor-A-30, trabalho-52, trabalho-53, trabalho-51):
 *  - o botão do valor se chama "<rótulo> <valor>" (antes era só "Vazio", "Normal");
 *  - o vazio (`vazio`) é apagado, não branco como um valor de verdade;
 *  - abrir o editor leva o foco ao controle de entrada dele (nunca a um botão de
 *    ação ou de remoção), e fechar por "Pronto" ou Esc o devolve à linha (antes
 *    caía no `<body>`);
 *  - a etiqueta "obrigatório" faz parte do nome da linha;
 *  - um valor em texto corta com o texto inteiro no title, ou quebra em até
 *    `linhas` linhas; a linha nunca passa da coluna (`min-w-0`).
 */
export function LinhaDeProp({
  icone,
  rotulo,
  valor,
  controle,
  editor,
  editavel = false,
  motivo,
  obrigatorio = false,
  cor,
  vazio = false,
  linhas = 1,
}: {
  readonly icone: LucideIcon;
  readonly rotulo: string;
  readonly valor?: ReactNode;
  /** Um controle que já é o valor (um menu de Status): fica no lugar dele, sem abrir nada. */
  readonly controle?: ReactNode;
  /** O controle de edição, mostrado no lugar do valor enquanto a linha está aberta. */
  readonly editor?: ReactNode;
  readonly editavel?: boolean;
  /** Por que não edita — vira o `title` da linha (§11). */
  readonly motivo?: string;
  readonly obrigatorio?: boolean;
  readonly cor?: string;
  /** O valor é a ausência ("Vazio", "—"): vai apagado. */
  readonly vazio?: boolean;
  /** Um valor em texto pode quebrar em até N linhas (o Campo de texto longo); o padrão corta em uma. */
  readonly linhas?: number;
}) {
  const [aberta, setAberta] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const editorRef = useRef<HTMLSpanElement>(null);
  const valorRef = useRef<HTMLButtonElement>(null);
  const prontoRef = useRef<HTMLButtonElement>(null);
  // Fechou por "Pronto" ou Esc: o foco volta ao valor quando ele remontar. Por clique fora, fica onde a pessoa clicou.
  const devolverFoco = useRef(false);
  const idDoRotulo = useId();
  const idDoValor = useId();
  const idDoObrigatorio = useId();

  const fechar = (comFoco: boolean) => {
    devolverFoco.current = comFoco;
    setAberta(false);
  };

  // Esc e clique fora fecham. O listener só existe enquanto a linha está aberta.
  // Esc é capturado (fase de captura, no documento) para que, dentro de um
  // popup, feche só a linha — e não o popup, que escuta na fase de borbulha.
  useEffect(() => {
    if (!aberta) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const el = raiz.current;
      // Um menu aberto dentro da linha (Select) fecha primeiro, no seu próprio Esc;
      // e uma modal por cima da linha fica com o Esc dela.
      if (el?.querySelector("[role=listbox]") || !dentroDaModalDoTopo(el)) return;
      e.stopPropagation();
      fechar(true);
    };
    const aoClicar = (e: PointerEvent) => {
      const el = raiz.current;
      // Menus flutuantes dos seletores são filhos da linha: clique neles não fecha.
      if (!el || el.contains(e.target as Node)) return;
      // O campo grava no blur — e um campo desmontado não recebe blur. Então
      // o foco sai ANTES de a linha fechar, e o que foi digitado fica.
      const ativo = document.activeElement;
      if (ativo instanceof HTMLElement && el.contains(ativo)) ativo.blur();
      fechar(false);
    };
    document.addEventListener("keydown", aoTeclar, true);
    document.addEventListener("pointerdown", aoClicar);
    return () => {
      document.removeEventListener("keydown", aoTeclar, true);
      document.removeEventListener("pointerdown", aoClicar);
    };
  }, [aberta]);

  // trabalho-53 — o foco entra no editor ao abrir e volta à linha ao fechar.
  useEffect(() => {
    if (aberta) {
      (editorRef.current?.querySelector<HTMLElement>(CONTROLE_DE_ENTRADA) ?? prontoRef.current)?.focus();
      return;
    }
    if (devolverFoco.current) {
      devolverFoco.current = false;
      valorRef.current?.focus();
    }
  }, [aberta]);

  const podeAbrir = editavel && editor !== undefined;
  const corDoValor = vazio ? "var(--texto-4)" : "var(--texto)";
  const conteudo =
    typeof valor === "string" ? (
      <TextoTruncado linhas={linhas} className="min-w-0 flex-1">
        {valor}
      </TextoTruncado>
    ) : (
      <span className="min-w-0 flex-1 truncate">{valor}</span>
    );

  return (
    <div
      ref={raiz}
      className="flex min-h-[2.25rem] min-w-0 items-center gap-3 rounded-[var(--r-controle)] px-2 transition-colors"
      style={aberta ? { background: "var(--superficie-2)" } : undefined}
      title={!podeAbrir && motivo ? motivo : undefined}
    >
      <Icone de={icone} tamanho="xs" style={{ color: cor ?? "var(--texto-4)" }} />
      <span id={idDoRotulo} className="app-meta w-40 shrink-0 truncate" style={{ color: "var(--texto-3)" }}>
        {rotulo}
      </span>
      {controle !== undefined ? (
        <span className="flex min-w-0 flex-1 items-center gap-2 px-1">
          {controle}
          {obrigatorio ? <span className="app-coluna shrink-0">obrigatório</span> : null}
        </span>
      ) : aberta ? (
        <>
          <span ref={editorRef} className="min-w-0 flex-1">
            {editor}
          </span>
          <button ref={prontoRef} type="button" onClick={() => fechar(true)} className="btn-icone btn-icone-nu shrink-0" aria-label={`Pronto: ${rotulo}`} title="Pronto">
            <Icone de={Check} tamanho="xs" style={{ color: "var(--sucesso)" }} />
          </button>
        </>
      ) : (
        <button
          ref={valorRef}
          type="button"
          onClick={() => podeAbrir && setAberta(true)}
          className={`app-base flex min-w-0 flex-1 items-center gap-2 rounded-[var(--r-controle)] px-2 py-1 text-left ${podeAbrir ? "hover:bg-[var(--superficie-hover)]" : "cursor-default"}`}
          style={{ color: corDoValor }}
          aria-disabled={!podeAbrir}
          // O nome é "<rótulo> <valor>" e, no Campo obrigatório, "obrigatório" no fim (era parte do texto do botão).
          aria-labelledby={obrigatorio ? `${idDoRotulo} ${idDoValor} ${idDoObrigatorio}` : `${idDoRotulo} ${idDoValor}`}
        >
          <span id={idDoValor} className="flex min-w-0 flex-1 items-center">
            {conteudo}
          </span>
          {obrigatorio ? (
            <span id={idDoObrigatorio} className="app-coluna shrink-0">
              obrigatório
            </span>
          ) : null}
        </button>
      )}
    </div>
  );
}
