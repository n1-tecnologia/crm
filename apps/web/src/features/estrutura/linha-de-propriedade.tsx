"use client";

import { Check, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn, dentroDaModalDoTopo, Dica, Icone, TextoTruncado } from "@/features/shell/ui";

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
 * As ações de um item das listas da ficha (o Item de Checklist, o Checklist, a Dependência, o Anexo, o
 * Comentário) aparecem no hover e no foco do item, e sempre onde o ponteiro não paira (o toque): numa Tarefa
 * simples eram oito lixeiras e três "Converter em Subtarefa" sempre à vista (U-247). Só opacidade: os botões
 * continuam no lugar e na ordem do Tab, e o foco que chega a eles (ou a outro controle do item) os mostra; com
 * um menu aberto dentro, `controles.css` os segura à vista. O item leva `ITEM_COM_ACOES` (o grupo nomeado do
 * Tailwind) e o invólucro das ações, `ACOES_DO_ITEM`; a destrutiva vem por último, em vermelho.
 */
export const ITEM_COM_ACOES = "group/item";
export const ACOES_DO_ITEM =
  "flex shrink-0 items-center gap-1 opacity-0 focus-within:opacity-100 group-hover/item:opacity-100 group-focus-within/item:opacity-100 [@media(hover:none)]:opacity-100";

/**
 * A LINHA DE PROPRIEDADE da ficha, no molde do ClickUp: ícone, rótulo e o
 * valor numa linha compacta. Ela não é um cartão nem tem caixa de edição à
 * vista — o editor só aparece quando se clica na linha, no lugar do valor, e
 * fecha com "Pronto", Esc ou um clique fora. Um clique numa linha que não
 * edita não faz nada, e a linha não finge que faria.
 *
 * O editor recebido já grava ao mudar (é o que os editores da Tarefa fazem):
 * o "Pronto" só fecha, em toda linha (segunda passada, U-035). A linha só
 * decide QUANDO ele existe.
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
 *
 * Segunda passada (U-025, U-177, U-188, U-248):
 *  - SEM editor, o valor é texto: nem botão, nem parada de Tab (o Progresso, o
 *    estado da Conversa). Antes era um botão `aria-disabled` sem motivo, igual
 *    aos que editam;
 *  - COM editor e sem permissão, o botão fica `aria-disabled` e o motivo vai à
 *    `Dica` dele: no `aria-describedby` e no balão, à vista no foco e no hover
 *    (antes só no `title` da linha, que o teclado nunca alcança);
 *  - o valor que não é texto (as Datas, as Tags) quebra dentro da coluna em vez
 *    de passar por cima da vizinha, e o rótulo corta com o texto inteiro no title;
 *  - aberta, a linha alinha o ícone e o rótulo à primeira linha do editor, no
 *    topo do bloco (o "Rastrear tempo" ficava no meio do formulário);
 *  - `acao`: um controle ao fim da linha fechada (o cronômetro do Rastrear tempo).
 *
 * Terceira passada · P3-5 (U-188):
 *  - o mínimo da linha é o token `--controle-h` (a faixa que a linha aberta já
 *    usa), não 2,25rem fixos: nos degraus maiores a linha de Responsáveis (com o
 *    avatar) crescia e a de Status não, e os rótulos das duas colunas, centrados
 *    em alturas diferentes, desencontravam 2 px;
 *  - `quebra` (as Datas, e toda linha com `linhas` maior que 1): o valor que
 *    quebra em duas linhas não leva o rótulo para o meio do bloco. A linha alinha
 *    pelo topo, o ícone e o rótulo ficam na faixa de cima (da altura do controle)
 *    e o valor ganha o respiro que centra a PRIMEIRA linha dele nessa faixa, em
 *    qualquer degrau.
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
  quebra = linhas > 1,
  acao,
}: {
  readonly icone: LucideIcon;
  readonly rotulo: string;
  readonly valor?: ReactNode;
  /** Um controle que já é o valor (um menu de Status): fica no lugar dele, sem abrir nada. */
  readonly controle?: ReactNode;
  /** O controle de edição, mostrado no lugar do valor enquanto a linha está aberta. */
  readonly editor?: ReactNode;
  readonly editavel?: boolean;
  /**
   * Por que não edita (§11). Numa linha com editor, vai à Dica do botão (descrição e balão); numa linha de
   * texto ou de `controle`, ao `title` da linha.
   */
  readonly motivo?: string;
  readonly obrigatorio?: boolean;
  readonly cor?: string;
  /** O valor é a ausência ("Vazio", "sem Checklist"): vai apagado. */
  readonly vazio?: boolean;
  /** Um valor em texto pode quebrar em até N linhas (o Campo de texto longo); o padrão corta em uma. */
  readonly linhas?: number;
  /**
   * O valor pode quebrar em mais de uma linha (as Datas): fechada, a linha alinha pelo topo e o rótulo fica na altura
   * da primeira linha do valor (U-188). Toda linha com `linhas` maior que 1 já quebra.
   */
  readonly quebra?: boolean;
  /** Um controle ao fim da linha fechada, fora do botão do valor (o cronômetro do Rastrear tempo). */
  readonly acao?: ReactNode;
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

  const temEditor = editor !== undefined;
  const podeAbrir = editavel && temEditor;
  const corDoValor = vazio ? "var(--texto-4)" : "var(--texto)";
  // U-188 — aberta (o editor) ou com um valor que quebra, o ícone e o rótulo moram na faixa de cima, da altura do controle.
  const naFaixaDeCima = aberta || quebra;
  // O respiro do valor que quebra: a primeira linha (da entrelinha do `app-base`) fica centrada na faixa do rótulo.
  const respiroDoValor = quebra ? "py-[calc((var(--controle-h)-var(--app-base-lh))/2)]" : "py-1";
  // Um valor que não é texto (as Datas, as Tags) quebra DENTRO da coluna: sem `nowrap`, quem quebra são os filhos.
  const conteudo =
    typeof valor === "string" ? (
      <TextoTruncado linhas={linhas} className="min-w-0 flex-1">
        {valor}
      </TextoTruncado>
    ) : (
      <span className="min-w-0 flex-1 overflow-hidden [overflow-wrap:anywhere]">{valor}</span>
    );
  const etiquetaDeObrigatorio = obrigatorio ? (
    <span id={idDoObrigatorio} className="app-coluna shrink-0">
      obrigatório
    </span>
  ) : null;

  const botaoDoValor = (
    <button
      ref={valorRef}
      type="button"
      onClick={() => podeAbrir && setAberta(true)}
      className={cn(
        "app-base flex min-w-0 max-w-full flex-1 items-center gap-2 overflow-hidden rounded-[var(--r-controle)] px-2 text-left",
        respiroDoValor,
        podeAbrir ? "hover:bg-[var(--superficie-hover)]" : "cursor-default",
      )}
      style={{ color: corDoValor }}
      aria-disabled={!podeAbrir}
      // O nome é "<rótulo> <valor>" e, no Campo obrigatório, "obrigatório" no fim (era parte do texto do botão).
      aria-labelledby={obrigatorio ? `${idDoRotulo} ${idDoValor} ${idDoObrigatorio}` : `${idDoRotulo} ${idDoValor}`}
    >
      <span id={idDoValor} className="flex min-w-0 flex-1 items-center">
        {conteudo}
      </span>
      {etiquetaDeObrigatorio}
    </button>
  );

  return (
    <div
      ref={raiz}
      className={cn(
        // U-188 — o mínimo é o token da altura do controle: em cada degrau, toda linha de uma linha só tem a mesma altura.
        "flex min-h-[var(--controle-h)] min-w-0 gap-3 rounded-[var(--r-controle)] px-2 transition-colors",
        aberta ? "items-start py-1" : quebra ? "items-start" : "items-center",
      )}
      style={aberta ? { background: "var(--superficie-2)" } : undefined}
      // O motivo da linha que não abre editor (o texto, o controle) fica no title: o botão desligado o leva na Dica.
      title={!temEditor && motivo ? motivo : undefined}
    >
      <span className={cn("flex shrink-0 items-center", naFaixaDeCima && "min-h-[var(--controle-h)]")}>
        <Icone de={icone} tamanho="xs" style={{ color: cor ?? "var(--texto-4)" }} />
      </span>
      {/*
        O rótulo é filho DIRETO da linha (quem procura a linha pelo rótulo sobe um nível: a jornada do Financeiro e os
        testes). Aberta, a altura da linha do texto é a do controle: o rótulo fica no topo, na altura da 1ª linha do editor.
        Com um valor que quebra (U-188), também: na altura da 1ª linha do valor.
      */}
      <TextoTruncado
        id={idDoRotulo}
        className={cn("app-meta w-40 shrink-0", naFaixaDeCima && "leading-[var(--controle-h)]")}
        style={{ color: "var(--texto-3)" }}
      >
        {rotulo}
      </TextoTruncado>
      {controle !== undefined ? (
        <span className={cn("flex min-w-0 flex-1 items-center gap-2 px-1", quebra && "min-h-[var(--controle-h)]")}>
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
      ) : !temEditor ? (
        // U-025 — sem editor não há o que clicar: o valor é texto, fora do Tab (com o mesmo respiro do botão, U-188).
        <span className={cn("app-base flex min-w-0 flex-1 items-center gap-2 px-2", respiroDoValor)} style={{ color: corDoValor }}>
          {conteudo}
          {obrigatorio ? <span className="app-coluna shrink-0">obrigatório</span> : null}
        </span>
      ) : !podeAbrir && motivo ? (
        /*
          U-177 — o motivo do só-leitura na descrição do botão e à vista no foco e no hover (a Dica: "Somente leitura" e,
          embaixo, o motivo), não só no title da linha. A descrição é a frase inteira ("Somente leitura. <motivo>"): a
          faixa da ficha costuma dizer o mesmo motivo, e o texto da tela não fica repetido palavra por palavra.
        */
        <Dica texto="Somente leitura" detalhe={motivo}>
          {botaoDoValor}
        </Dica>
      ) : (
        botaoDoValor
      )}
      {!aberta && acao !== undefined ? <span className={cn("flex shrink-0 items-center", quebra && "min-h-[var(--controle-h)]")}>{acao}</span> : null}
    </div>
  );
}
