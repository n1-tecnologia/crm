"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, CircleAlert, Plus } from "lucide-react";
import { useRun, useSession } from "@/dados/store";
import {
  effectiveLifecycleOfTask,
  effectiveListConfig,
  isOverdue,
  statusCategory,
  statusDefinition,
  taskWriteRefusal,
} from "@n1/dominio/derive";
import { changeTaskStatus, CP, statusOptionRefusal } from "@n1/dominio/operations";
import { PRIORITY_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import { useRecente } from "@/features/shell/recente";
import { Button, ConditionMarker, ConfirmDialog, Icone, limparMotivoDoDominio, Pilula, StatusPicker, TextoTruncado } from "@/features/shell/ui";
import { TaskAttributeEditors } from "@/features/estrutura/task-editors";
import { nomeDoAgente } from "@/features/estrutura/nome-do-ator";
import {
  contaEncerrada,
  fornecedorDaConta,
  MOTIVO_DA_CONTA_ENCERRADA,
  PAGINA_DE_CONTAS,
  textoDoCampo,
  valorInformado,
  type FinanceProfile,
  type NomesDosClientes,
} from "@/features/estrutura/financeiro/lens";
import { fatiaDaPagina, naOrdemDaLente, primeiraDaProxima } from "@/features/estrutura/financeiro/pagina-de-contas";
import { useContasAVista } from "@/features/estrutura/financeiro/use-contas-a-vista";
import { NO_TETO, type ColunasDaTabela } from "@/features/estrutura/tabela-de-tarefas";
import type { DataState } from "@n1/dominio/state";
import type { Priority, StatusCategory, Task } from "@n1/dominio/types";

/**
 * PARD-01 — a Tabela da Lista: uma linha por Tarefa, com Status, Prioridade e
 * Vencimento editáveis pelos mesmos editores da ficha. O título abre a Tarefa.
 *
 * Segunda passada (G2):
 * - U-022: cada célula é TEXTO e vira editor no clique ou no Enter (era o
 *   StatusPicker e os dois editores já abertos em toda linha: 68 mil nós em
 *   Contas a pagar e 35 campos de data sem nome na Lista do Flow IA). O editor
 *   se chama pela Tarefa ("Vencimento de X"), escolher volta ao texto e o foco
 *   fica na célula; o Esc também. Os cabeçalhos ordenam (botão e `aria-sort`), e
 *   a célula vazia não escreve travessão: fica vazia para os olhos e diz o que
 *   falta ao leitor de tela.
 * - Nas Listas financeiras (`financeiro`), as colunas são as da conta (Valor,
 *   Fornecedor ou Cliente, Empresa), a Tabela abre na ordem da lente (o que pede
 *   ação primeiro, nunca nas pagas de 2025) e a conta que já saiu do fluxo não
 *   muda de Prioridade nem de Vencimento.
 * - U-166: uma página de `PAGINA_DE_CONTAS` linhas e "Mostrar mais N" (o molde da
 *   `FinanceTable`): a recém-mudada, a não confirmada e a aberta no popup ficam à
 *   vista mesmo além do corte (`useContasAVista`).
 * - U-049 (revisão): numa Lista financeira, o Status escolhido no editor pede a
 *   confirmação da tabela da lente ("Mudar o Status de “X” para “Y”?") antes de
 *   gravar, como o ⋯ e o arraste do Quadro: o Status de uma conta põe o
 *   Financeiro para andar. O diálogo mora fora do `@container` (Lei 2), e o foco
 *   volta à célula do Status, confirmando ou não.
 *
 * Terceira passada (P3-4, r2-trabalho-2-1-02): nas Listas financeiras a Tabela
 * segue o contrato da tabela das Listas (`tabela-de-tarefas.tsx`): o título no
 * teto, as outras colunas com a largura mínima da escala do tema e o degrau de
 * cada uma pela conta (`COLUNAS_DA_TABELA_DA_CONTA`). Em 1366 as colunas da conta
 * somavam 1.147 px num contêiner de 1.078, e a Empresa cortava a seco na borda.
 *
 * Terceira passada (P3-7): a célula que edita ocupa a célula inteira, com o "+" no
 * hover e no foco quando está vazia (r2-escritor-a-2-03); o editor aberto mora no
 * teto da coluna e as colunas que editam pedem a largura do editor, então abrir um
 * editor não move as colunas (U-246, `EmEdicao`, `LARGURA_DAS_COLUNAS_QUE_EDITAM`).
 * Onde a coluna fica mais estreita que o editor, ele passa por cima de uma vizinha,
 * nunca para fora da tabela: na Tabela das contas, a Prioridade abre para a esquerda.
 */

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

type Coluna = "titulo" | "status" | "categoria" | "prioridade" | "vencimento" | "valor" | "contraparte" | "empresa" | "responsaveis";
type Ordem = { readonly coluna: Coluna; readonly direcao: "asc" | "desc" };
type CampoEditavel = "status" | "prioridade" | "vencimento";
type Edicao = { readonly taskId: string; readonly campo: CampoEditavel; readonly antes: string };

const ORDEM_DA_PRIORIDADE: Record<Priority, number> = { urgente: 0, alta: 1, normal: 2, baixa: 3, semPrioridade: 4 };
const ORDEM_DA_CATEGORIA: Record<StatusCategory, number> = { naoIniciado: 0, emAndamento: 1, concluido: 2, fechado: 3 };

/** O valor do campo em edição, para saber quando a escolha já gravou (o Status e a Prioridade voltam ao texto sozinhos). */
const valorDoCampo = (task: Task, campo: CampoEditavel): string =>
  campo === "status" ? task.statusId : campo === "prioridade" ? task.priority : JSON.stringify(task.dueDate ?? null);

/**
 * Revisão do P3-7 (U-246): o teto da coluna (`NO_TETO`, a mesma largura e fora da medida) com o editor encostado no FIM
 * dela. O filho com o mínimo do editor, mais largo que a coluna, transborda para o lado do começo (`justify-end`), por
 * cima da vizinha da esquerda, e não para fora da tabela.
 */
const NO_TETO_ABRINDO_PARA_A_ESQUERDA = "flex w-0 min-w-full justify-end";

/**
 * O editor aberto numa célula: foca o controle (e abre a lista, num seletor) e sai pelo Esc, pelo Enter do campo ou ao perder o foco.
 *
 * Terceira passada · P3-7 (U-246): o editor mora NO TETO da coluna (`NO_TETO`, o molde da tabela das Listas): fica
 * com a largura que a coluna já tem e não entra na medida da tabela. Antes o campo de data num `w-44`, a Prioridade num
 * `w-40` e o seletor de Status no lugar da pílula alargavam a coluna, o título encolhia e tudo andava (7 a 68 px na
 * r2). O conteúdo da célula em repouso continua lá, invisível e fora da leitura (`repouso`), segurando a largura: a
 * coluna também não encolhe quando a célula aberta era a mais larga dela. Na coluna mais estreita que o editor (a
 * Tabela das contas; e as outras Listas quando a tabela aperta), o editor passa por cima de uma vizinha (`relative`,
 * desenhado por cima dela), sem mover nada: a da direita, em geral.
 *
 * Revisão do P3-7 (U-246): `abreParaEsquerda` encosta o editor no FIM da coluna (`NO_TETO_ABRINDO_PARA_A_ESQUERDA`), e o
 * mínimo dele transborda para o lado do começo, por cima da vizinha da esquerda. É a Prioridade da Tabela das contas,
 * a última coluna à vista entre 72rem e 82rem (os Responsáveis só entram em 82rem): abrindo para a direita, o seletor
 * saía da tabela (50 px cortados em 1366 com o menu recolhido, 57 px em 1536 com o menu aberto) e o corpo passava a
 * rolar de lado enquanto ele estava aberto.
 */
function EmEdicao({
  children,
  repouso,
  abrirLista,
  aoSair,
  abreParaEsquerda = false,
}: {
  readonly children: ReactNode;
  readonly repouso: ReactNode;
  readonly abrirLista: boolean;
  readonly aoSair: (devolverFoco: boolean) => void;
  /** O editor encosta no fim da coluna e transborda por cima da vizinha da ESQUERDA (a coluna que pode ser a última). */
  readonly abreParaEsquerda?: boolean;
}) {
  const caixa = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const alvo = caixa.current?.querySelector<HTMLElement>("button[role=combobox], input, select");
    if (!alvo) return;
    alvo.focus();
    if (abrirLista && alvo instanceof HTMLButtonElement) alvo.click();
    // Só ao abrir: o editor é montado para um gesto.
  }, [abrirLista]);
  return (
    <span className="grid">
      <span aria-hidden="true" className="invisible col-start-1 row-start-1" data-repouso-da-celula="">
        {repouso}
      </span>
      <span
        ref={caixa}
        className={`relative col-start-1 row-start-1 self-center ${abreParaEsquerda ? NO_TETO_ABRINDO_PARA_A_ESQUERDA : NO_TETO}`}
        data-editor-da-celula=""
        onBlur={(evento) => {
          // A lista do seletor mora dentro do controle (camada do topo, mas na árvore): o foco nela não é sair.
          if (!evento.currentTarget.contains(evento.relatedTarget as Node | null)) aoSair(false);
        }}
        onKeyDown={(evento) => {
          if (evento.key === "Escape" || (evento.key === "Enter" && evento.target instanceof HTMLInputElement)) {
            evento.preventDefault();
            aoSair(true);
          }
        }}
      >
        {children}
      </span>
    </span>
  );
}

/** O texto da célula vazia: nada à vista (o travessão era ruído em toda linha) e a frase para o leitor de tela. */
function Vazio({ texto }: { readonly texto: string }) {
  return <span className="sr-only">{texto}</span>;
}

/**
 * Terceira passada · P3-7 (r2-escritor-a-2-03): a célula que vira editor ocupa a célula inteira, com o alvo de 24 px da
 * escala do tema (`min-h-6`): sem Prioridade ou sem Vencimento, o botão media 8 por 4 px e o hover acendia só um risco.
 * Em repouso a célula vazia continua sem marca (a política do vazio da Frente D, e nada de travessão); o "+" aparece no
 * hover e no foco da célula (e sempre onde o ponteiro não paira, o toque), no molde do `ACOES_DO_ITEM`.
 */
const CELULA_QUE_EDITA =
  "group/celula flex w-full min-h-6 items-center gap-1.5 rounded-[var(--r-controle)] px-1 py-0.5 text-left transition-colors hover:bg-[var(--superficie-hover)]";

/** O "+" da célula vazia que edita: só no hover e no foco (e no toque); o nome da célula já diz o que falta. */
function MaisDaCelulaVazia() {
  return (
    <Icone
      de={Plus}
      tamanho="xs"
      data-mais-da-celula=""
      className="opacity-0 group-hover/celula:opacity-100 group-focus-visible/celula:opacity-100 [@media(hover:none)]:opacity-100"
      style={{ color: "var(--texto-4)" }}
    />
  );
}

/**
 * Terceira passada · P3-7 (U-246): nas outras Listas (não as do Financeiro), as colunas que viram editor pedem a largura
 * do editor, em todo degrau da letra (os tokens no fim de `estilos/tokens.css`): o Status com a do seletor de Status da
 * tabela das Listas, a Prioridade com o seletor de "Sem prioridade" e o Vencimento com o campo de data. É a largura
 * PREFERIDA do `th`, não um mínimo: com a tabela apertada, o navegador encolhe a coluna (em 1280 com o menu aberto, a
 * Prioridade e o Vencimento ficaram com 148 e 157 px, contra 169,5 e 174,5 px dos tokens), e o editor, com o mínimo
 * dele (`MINIMO_DO_EDITOR`), passa por cima da vizinha da direita, que ali sempre existe (os Responsáveis são a última
 * coluna). A Tabela das contas segue a conta de `COLUNAS_DA_TABELA_DA_CONTA` (P3-4): onde a coluna é mais estreita que
 * o editor, ele passa por cima de uma vizinha enquanto está aberto (`EmEdicao`; a Prioridade, pela esquerda).
 */
export const LARGURA_DAS_COLUNAS_QUE_EDITAM = {
  status: "w-[var(--coluna-status-w)]",
  prioridade: "w-[var(--coluna-prioridade-w)]",
  vencimento: "w-[var(--coluna-data-w)]",
} as const;

/**
 * O mínimo do editor dentro da célula, para ele nunca cortar o texto (a data, "Sem prioridade") numa coluna estreita.
 *
 * Revisão do P3-7 (U-246): é este filho que transborda e passa por cima da vizinha, e o fundo do `.campo`
 * (`--superficie-2`) é translúcido: o texto dela aparecia através do editor ("Tria Compa" sob "Sem prioridade"). O
 * fundo opaco é o dos flutuantes (`--card`, quase a cor da linha: a página com `--superficie-1`), com o raio do campo;
 * a caixa deste filho é a do campo (medida no Chrome, nos três editores), então nada sobra em volta dele.
 */
const OPACO_POR_CIMA_DA_VIZINHA = "rounded-[var(--r-controle)] bg-[var(--card)]";
const MINIMO_DO_EDITOR = {
  prioridade: `block min-w-[var(--editor-de-prioridade-w)] ${OPACO_POR_CIMA_DA_VIZINHA}`,
  data: `block min-w-[var(--editor-de-data-w)] ${OPACO_POR_CIMA_DA_VIZINHA}`,
  dataEHora: `block min-w-[var(--editor-de-data-e-hora-w)] ${OPACO_POR_CIMA_DA_VIZINHA}`,
} as const;

/**
 * Terceira passada · P3-4 (r2-trabalho-2-1-02): as colunas da conta na Tabela, no contrato da tabela das Listas. O
 * layout é AUTOMÁTICO, a largura do cabeçalho é o MÍNIMO da coluna, o título não tem largura e o conteúdo dele fica fora
 * da medida (`NO_TETO`), e o degrau de cada coluna sai da conta: no menor contêiner de cada degrau, e em 42rem, o título
 * fica com 16rem ou mais (`tabela-plana-larguras.test.ts`).
 *
 * - O Status tem teto de 9rem abaixo de `@4xl` (o nome longo corta, com o inteiro na dica) e, dali em diante, 12rem e
 *   cresce com o nome. Revisão do P3-4: o teto ia até `@5xl`, e em 1280 com o menu aberto (contêiner de uns 60 a 62rem)
 *   "em autorização bancária", "em lançamento omie" e "lançado omie" cortavam em toda linha; o Status é o que o
 *   Financeiro lê primeiro na linha, e a conta tem folga para ele inteiro desde `@4xl` (o título fica com 16rem). O
 *   Vencimento cabe a data e a marca de vencida, que é o ícone (como na tabela das Listas: a pílula "Vencida" ao lado
 *   da data alargava a coluna).
 * - O Fornecedor (ou o Cliente) entra em `@4xl` (era `@3xl`), com o nome no teto e o documento inteiro embaixo; a
 *   Empresa, no teto, continua em `@5xl`; a Prioridade continua em `@6xl`, e os Responsáveis, que estavam em `@6xl`
 *   com ela, entram em 82rem: juntos em `@6xl`, o título ficava com 7rem.
 */
export const COLUNAS_DA_TABELA_DA_CONTA = {
  status: { desde: 0, larguras: [[0, 9], [56, 12]], visivel: "", largura: "w-36 @4xl:w-48" },
  vencimento: { desde: 0, larguras: [[0, 8]], visivel: "", largura: "w-32" },
  valor: { desde: 0, larguras: [[0, 8]], visivel: "", largura: "w-32" },
  contraparte: { desde: 56, larguras: [[0, 12]], visivel: "hidden @4xl:table-cell", largura: "w-48" },
  empresa: { desde: 64, larguras: [[0, 8]], visivel: "hidden @5xl:table-cell", largura: "w-32" },
  prioridade: { desde: 72, larguras: [[0, 6]], visivel: "hidden @6xl:table-cell", largura: "w-24" },
  responsaveis: { desde: 82, larguras: [[0, 11]], visivel: "hidden @min-[82rem]:table-cell", largura: "w-44" },
} as const satisfies ColunasDaTabela;

export function TabelaPlana({
  state,
  tasks,
  editavel,
  report,
  openTask,
  financeiro,
  nomes,
  ordenadaPelaVisualizacao = false,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly editavel: boolean;
  readonly report: Report;
  readonly openTask: (taskId: string) => void;
  /** A lente da Lista do Financeiro: as colunas da conta, a ordem da lente e a conta encerrada só leitura. */
  readonly financeiro?: FinanceProfile;
  /** `id do cliente → nome` (Contas a receber), o mesmo que a página lê uma vez para a Lista. */
  readonly nomes?: NomesDosClientes;
  /** A Visualização já ordena (o "Ordenar por" dos filtros): a Tabela respeita a ordem que chegou. */
  readonly ordenadaPelaVisualizacao?: boolean;
}) {
  const fmt = useFormat();
  const run = useRun();
  const { memberId } = useSession();
  const recente = useRecente();
  const agora = useMemo(() => new Date(), []);
  const [ordem, setOrdem] = useState<Ordem | null>(null);
  const [limite, setLimite] = useState(PAGINA_DE_CONTAS);
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  /** Cada célula que abre um editor (e cada título), por `taskId:campo`: o foco volta a ela. */
  const celulas = useRef(new Map<string, HTMLButtonElement>());
  /**
   * A célula que recebe o foco depois do próximo desenho (a que saiu da edição, a primeira linha do "Mostrar
   * mais"). Um objeto novo a cada pedido: o mesmo endereço pedido duas vezes seguidas também foca.
   */
  const [focar, setFocarNoEstado] = useState<{ readonly chave: string } | null>(null);
  const setFocar = (chave: string | null) => setFocarNoEstado(chave === null ? null : { chave });
  useEffect(() => {
    if (focar) celulas.current.get(focar.chave)?.focus();
  }, [focar]);
  const aVista = useContasAVista(tasks);
  const somenteLeitura = editavel ? undefined : "Esta Lista não está ativa: a Tabela é só leitura.";
  const palavra = financeiro ? "conta" : "Tarefa";
  /** O Status de uma conta à espera da confirmação (U-049): na lente, o editor pergunta antes de gravar. */
  const [statusAConfirmar, setStatusAConfirmar] = useState<{ readonly taskId: string; readonly statusId: string } | null>(null);
  const gravarStatus = (task: Task, statusId: string) => {
    const nome = effectiveListConfig(state, task.listId)?.statusSet.definitions.find((d) => d.id === statusId)?.name ?? "outro Status";
    report(
      run((dados, eu) => changeTaskStatus(dados, eu, task.id, statusId)),
      `“${task.title}” foi para ${nome}.`,
    );
  };

  // A escolha já gravou (o Status ou a Prioridade mudou): a célula volta ao texto, com o foco nela.
  const emEdicao = edicao ? tasks.find((t) => t.id === edicao.taskId) : undefined;
  if (edicao && (!emEdicao || (edicao.campo !== "vencimento" && valorDoCampo(emEdicao, edicao.campo) !== edicao.antes))) {
    setFocar(emEdicao ? `${edicao.taskId}:${edicao.campo}` : null);
    setEdicao(null);
  }
  const editar = (task: Task, campo: CampoEditavel) => setEdicao({ taskId: task.id, campo, antes: valorDoCampo(task, campo) });
  const sair = (devolverFoco: boolean) => {
    if (edicao && devolverFoco) setFocar(`${edicao.taskId}:${edicao.campo}`);
    setEdicao(null);
  };

  const config = tasks[0] ? effectiveListConfig(state, tasks[0].listId) : undefined;
  const ordemDoStatus = new Map((config?.statusSet.definitions ?? []).map((d) => [d.id, d.order] as const));
  const nomeDosResponsaveis = (task: Task): string =>
    task.assignees
      .map((a) => (a.kind === "member" ? state.members.find((m) => m.id === a.id)?.displayName : nomeDoAgente(state, a.id)))
      .filter(Boolean)
      .join(", ");
  const contraparteDe = (task: Task): string => {
    if (!financeiro) return "";
    if (financeiro.kind === "pagar") {
      const { nome, documento } = fornecedorDaConta(state, task);
      return nome || documento;
    }
    return financeiro.counterpart(state, task, nomes ?? new Map());
  };

  /* A ordem antes do corte (PADRÕES §15): a do cabeçalho, quando a pessoa escolheu; senão a da Visualização; senão,
     numa Lista financeira, a da lente. */
  const ordenadas = (() => {
    if (ordem) {
      const chave = (t: Task): number | string | undefined => {
        switch (ordem.coluna) {
          case "titulo":
            return t.title;
          case "status":
            return ordemDoStatus.get(t.statusId);
          case "categoria": {
            const c = statusCategory(state, t);
            return c ? ORDEM_DA_CATEGORIA[c] : undefined;
          }
          case "prioridade":
            return ORDEM_DA_PRIORIDADE[t.priority];
          case "vencimento":
            return t.dueDate ? Date.parse(t.dueDate.form === "civilDay" ? `${t.dueDate.value}T12:00:00` : t.dueDate.value) : undefined;
          case "valor":
            return valorInformado(t);
          case "contraparte":
            return contraparteDe(t) || undefined;
          case "empresa":
            return textoDoCampo(t, CP.fields.empresa) || undefined;
          case "responsaveis":
            return nomeDosResponsaveis(t) || undefined;
        }
      };
      const sentido = ordem.direcao === "asc" ? 1 : -1;
      return tasks
        .map((t, i) => ({ t, i, k: chave(t) }))
        .sort((a, b) => {
          // O vazio fica no fim nos dois sentidos; o empate guarda a ordem que veio.
          if (a.k === undefined || b.k === undefined) return a.k === b.k ? a.i - b.i : a.k === undefined ? 1 : -1;
          const diferenca = typeof a.k === "string" && typeof b.k === "string" ? a.k.localeCompare(b.k, "pt-BR") : Number(a.k) - Number(b.k);
          return diferenca !== 0 ? diferenca * sentido : a.i - b.i;
        })
        .map((x) => x.t);
    }
    if (financeiro && !ordenadaPelaVisualizacao) return naOrdemDaLente(state, financeiro, tasks, agora);
    return tasks;
  })();
  const fatia = fatiaDaPagina(ordenadas, limite, aVista, PAGINA_DE_CONTAS);
  const mostrarMais = () => {
    const proxima = primeiraDaProxima(ordenadas, limite, aVista, PAGINA_DE_CONTAS);
    if (proxima) setFocar(`${proxima.id}:titulo`);
    setLimite(limite + PAGINA_DE_CONTAS);
  };

  // `classe` vale no cabeçalho e nas células (a visibilidade por degrau); `largura`, só no cabeçalho (o mínimo da coluna).
  const daConta = (chave: keyof typeof COLUNAS_DA_TABELA_DA_CONTA, extra = "") => ({
    classe: `${extra} ${COLUNAS_DA_TABELA_DA_CONTA[chave].visivel}`.trim(),
    largura: COLUNAS_DA_TABELA_DA_CONTA[chave].largura,
  });
  const colunas: ReadonlyArray<{ readonly coluna: Coluna; readonly rotulo: string; readonly classe?: string; readonly largura?: string }> = financeiro
    ? [
        { coluna: "titulo", rotulo: "Conta" },
        { coluna: "status", rotulo: "Status", ...daConta("status") },
        { coluna: "vencimento", rotulo: "Vencimento", ...daConta("vencimento") },
        { coluna: "valor", rotulo: "Valor", ...daConta("valor", "text-right") },
        { coluna: "contraparte", rotulo: financeiro.labels.contraparte, ...daConta("contraparte") },
        { coluna: "empresa", rotulo: "Empresa", ...daConta("empresa") },
        { coluna: "prioridade", rotulo: "Prioridade", ...daConta("prioridade") },
        { coluna: "responsaveis", rotulo: "Responsáveis", ...daConta("responsaveis") },
      ]
    : [
        { coluna: "titulo", rotulo: "Título" },
        { coluna: "status", rotulo: "Status", largura: LARGURA_DAS_COLUNAS_QUE_EDITAM.status },
        { coluna: "categoria", rotulo: "Categoria" },
        { coluna: "prioridade", rotulo: "Prioridade", largura: LARGURA_DAS_COLUNAS_QUE_EDITAM.prioridade },
        { coluna: "vencimento", rotulo: "Vencimento", largura: LARGURA_DAS_COLUNAS_QUE_EDITAM.vencimento },
        { coluna: "responsaveis", rotulo: "Responsáveis" },
      ];
  const ordenarPor = (coluna: Coluna) =>
    setOrdem((atual) => (atual?.coluna === coluna ? { coluna, direcao: atual.direcao === "asc" ? "desc" : "asc" } : { coluna, direcao: "asc" }));

  /** A célula de texto que abre o editor: o nome diz de que Tarefa é ("Vencimento de X: 05/12/2026"). */
  const celulaQueEdita = (task: Task, campo: CampoEditavel, nome: string, conteudo: ReactNode) => (
    <button
      ref={(no) => {
        if (no) celulas.current.set(`${task.id}:${campo}`, no);
        else celulas.current.delete(`${task.id}:${campo}`);
      }}
      type="button"
      onClick={() => editar(task, campo)}
      aria-label={nome}
      className={CELULA_QUE_EDITA}
    >
      {conteudo}
    </button>
  );
  /** O lugar da célula enquanto o editor está aberto: o mesmo desenho do botão, para a coluna não mudar de largura. */
  const lugarDaCelula = (conteudo: ReactNode) => <span className={CELULA_QUE_EDITA}>{conteudo}</span>;

  const contaAConfirmar = statusAConfirmar ? tasks.find((t) => t.id === statusAConfirmar.taskId) : undefined;
  const statusDeDestino = statusAConfirmar && contaAConfirmar
    ? effectiveListConfig(state, contaAConfirmar.listId)?.statusSet.definitions.find((d) => d.id === statusAConfirmar.statusId)
    : undefined;
  const valorAConfirmar = contaAConfirmar ? valorInformado(contaAConfirmar) : undefined;
  /** Fechar a pergunta, confirmando ou não: o foco volta à célula do Status da conta (o editor já fechou). */
  const fecharPergunta = () => {
    if (statusAConfirmar) setFocar(`${statusAConfirmar.taskId}:status`);
    setStatusAConfirmar(null);
  };

  return (
    <>
      {/* Fora do `@container` (Lei 2): `container-type` prenderia o diálogo `fixed` dentro do invólucro da tabela. */}
      <ConfirmDialog
        open={statusAConfirmar !== null}
        title={`Mudar o Status de “${contaAConfirmar?.title ?? ""}” para “${statusDeDestino?.name ?? ""}”?`}
        description={`${valorAConfirmar !== undefined ? `${fmt.money({ amount: valorAConfirmar, currency: "BRL" })} · ` : ""}${contaAConfirmar?.dueDate ? `vence ${fmt.taskDate(contaAConfirmar.dueDate)}` : "sem vencimento"}. A mudança de Status passa pelas regras da Lista e fica na Atividade.`}
        confirmLabel={statusDeDestino ? `Mudar para “${statusDeDestino.name}”` : "Confirmar"}
        onConfirm={() => {
          if (statusAConfirmar && contaAConfirmar) gravarStatus(contaAConfirmar, statusAConfirmar.statusId);
          fecharPergunta();
        }}
        onCancel={fecharPergunta}
      />
    <div className="@container">
      {somenteLeitura ? <p className="app-meta mb-2">{somenteLeitura}</p> : null}
      <table className="tabela">
        <thead>
          <tr>
            {colunas.map(({ coluna, rotulo, classe, largura }) => {
              const ativa = ordem?.coluna === coluna ? ordem : undefined;
              return (
                <th
                  key={coluna}
                  className={`app-coluna ${classe ?? ""} ${largura ?? ""}`}
                  aria-sort={ativa ? (ativa.direcao === "asc" ? "ascending" : "descending") : undefined}
                >
                  <button
                    type="button"
                    onClick={() => ordenarPor(coluna)}
                    className="inline-flex items-center gap-1 rounded-[var(--r-controle)] transition-colors hover:text-[var(--texto)]"
                  >
                    {rotulo}
                    <Icone de={ativa ? (ativa.direcao === "asc" ? ArrowUp : ArrowDown) : ChevronsUpDown} tamanho="xs" style={{ color: ativa ? "var(--acento)" : "var(--texto-4)" }} />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="cascata">
          {fatia.visiveis.map((task) => {
            const definition = statusDefinition(state, task.listId, task.statusId);
            const category = statusCategory(state, task);
            const configDaTarefa = effectiveListConfig(state, task.listId);
            const recusaDeEscrita = taskWriteRefusal(state, memberId, task.id) === undefined ? undefined : financeiro ? "Você não altera esta conta." : "Você não altera esta Tarefa.";
            const motivo =
              somenteLeitura ??
              (effectiveLifecycleOfTask(state, task.id) !== "ativo" ? (financeiro ? "Esta conta não está ativa." : "Esta Tarefa não está ativa.") : recusaDeEscrita);
            // A conta que já saiu do fluxo não muda de data nem de prioridade (o Status ainda muda, pelas regras da Lista).
            const motivoDoAtributo = motivo ?? (financeiro && contaEncerrada(financeiro, task) ? MOTIVO_DA_CONTA_ENCERRADA : undefined);
            // trabalho-47 — a vencida tem o mesmo realce da Visualização Lista.
            const vencida = isOverdue(state, task, agora);
            const editando = edicao?.taskId === task.id ? edicao.campo : null;
            const data = task.dueDate ? fmt.taskDate(task.dueDate) : undefined;
            const prioridade = task.priority === "semPrioridade" ? undefined : PRIORITY_LABEL[task.priority];
            const responsaveis = nomeDosResponsaveis(task);
            const valor = financeiro ? valorInformado(task) : undefined;
            const contraparte = contraparteDe(task);
            const empresa = financeiro ? textoDoCampo(task, CP.fields.empresa) : "";
            const documento = financeiro?.kind === "pagar" ? fornecedorDaConta(state, task) : undefined;

            // r2-trabalho-2-1-02: na conta, a pílula do Status encolhe e o nome corta no teto da coluna (abaixo de `@4xl`).
            const pilulaDoStatus = definition ? (
              financeiro ? (
                <Pilula cor={definition.color} className="min-w-0 max-w-full">
                  <TextoTruncado style={{ lineHeight: "var(--app-xs-lh)" }}>{definition.name}</TextoTruncado>
                </Pilula>
              ) : (
                <Pilula cor={definition.color} className="whitespace-nowrap">
                  {definition.name}
                </Pilula>
              )
            ) : null;
            const noTetoDoStatus = (conteudo: ReactNode) => (financeiro ? <span className="block w-0 min-w-full @4xl:w-auto">{conteudo}</span> : conteudo);
            const celulaDoStatus =
              configDaTarefa && definition ? (
                editando === "status" ? (
                  <EmEdicao abrirLista aoSair={sair} repouso={noTetoDoStatus(lugarDaCelula(pilulaDoStatus))}>
                    <StatusPicker
                      options={configDaTarefa.statusSet.definitions}
                      value={task.statusId}
                      onChange={(statusId) => {
                        // A conta pergunta antes (U-049); a Tarefa grava na hora, como sempre.
                        if (!financeiro) gravarStatus(task, statusId);
                        else if (statusId !== task.statusId) setStatusAConfirmar({ taskId: task.id, statusId });
                      }}
                      optionBlockReason={(optionId) => limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, optionId))}
                    />
                  </EmEdicao>
                ) : motivo ? (
                  noTetoDoStatus(
                    <span title={motivo} {...(financeiro ? { className: "inline-flex max-w-full" } : {})}>
                      {pilulaDoStatus}
                    </span>,
                  )
                ) : (
                  noTetoDoStatus(celulaQueEdita(task, "status", `Status de ${task.title}: ${definition.name}`, pilulaDoStatus))
                )
              ) : (
                <Vazio texto="Sem Status" />
              );

            const textoDaPrioridade = prioridade ?? <Vazio texto="Sem prioridade" />;
            // r2-escritor-a-2-03: sem Prioridade, o "+" no hover e no foco diz onde clicar (em repouso, nada à vista).
            const prioridadeQueEdita = prioridade ?? (
              <>
                <Vazio texto="Sem prioridade" />
                <MaisDaCelulaVazia />
              </>
            );
            // Revisão do P3-7 (U-246): na conta, a Prioridade é a última coluna à vista entre 72rem e 82rem, e o editor
            // abre para a esquerda, por cima da Empresa (que está à vista desde 64rem); para a direita, saía da tabela.
            const celulaDaPrioridade =
              editando === "prioridade" ? (
                <EmEdicao abrirLista aoSair={sair} repouso={lugarDaCelula(prioridadeQueEdita)} abreParaEsquerda={financeiro !== undefined}>
                  <span className={MINIMO_DO_EDITOR.prioridade}>
                    <TaskAttributeEditors task={task} report={report} features={{ prioridade: true, estimativa: false }} apenas="prioridade" rotulo={`Prioridade de ${task.title}`} />
                  </span>
                </EmEdicao>
              ) : motivoDoAtributo ? (
                <span title={motivoDoAtributo}>{textoDaPrioridade}</span>
              ) : (
                celulaQueEdita(task, "prioridade", `Prioridade de ${task.title}: ${prioridade ?? "sem prioridade"}`, prioridadeQueEdita)
              );

            const textoDoVencimento = (
              <>
                {data ?? <Vazio texto="Sem vencimento" />}
                {vencida ? (
                  financeiro ? (
                    // r2-trabalho-2-1-02: na conta, a marca de vencida é o ícone, como na tabela das Listas (U-246): a
                    // pílula "Vencida" ao lado da data passava da largura da coluna. A data já vem em vermelho; o ícone é
                    // o sinal que não depende da cor, e "Vencida" vai à dica. O leitor de tela a ouve pelo NOME da célula:
                    // na conta que se edita, a célula é o botão de `celulaQueEdita`, e o `aria-label` dele substitui o
                    // conteúdo (por isso o nome leva ", vencida", abaixo); na só leitura, pelo texto escondido daqui.
                    <span className="ml-1 inline-flex align-middle" title="Vencida">
                      <Icone de={CircleAlert} tamanho="xs" />
                      <span className="sr-only">Vencida</span>
                    </span>
                  ) : (
                    <ConditionMarker tone="danger">Vencida</ConditionMarker>
                  )
                ) : null}
              </>
            );
            // r2-escritor-a-2-03: sem Vencimento, o "+" no hover e no foco, como na Prioridade.
            const vencimentoQueEdita = data ? (
              textoDoVencimento
            ) : (
              <>
                {textoDoVencimento}
                <MaisDaCelulaVazia />
              </>
            );
            const celulaDoVencimento =
              editando === "vencimento" ? (
                <EmEdicao abrirLista={false} aoSair={sair} repouso={lugarDaCelula(vencimentoQueEdita)}>
                  <span className={task.dueDate?.form === "instant" ? MINIMO_DO_EDITOR.dataEHora : MINIMO_DO_EDITOR.data}>
                    <TaskAttributeEditors task={task} report={report} features={{ prioridade: true, estimativa: false }} apenas="vencimento" rotulo={`Vencimento de ${task.title}`} />
                  </span>
                </EmEdicao>
              ) : motivoDoAtributo ? (
                <span className="inline-flex items-center gap-1.5" title={motivoDoAtributo}>
                  {textoDoVencimento}
                </span>
              ) : (
                // Revisão do P3-4: o nome diz que a data passou (o `aria-label` do botão substitui o "Vencida" de dentro).
                celulaQueEdita(task, "vencimento", `Vencimento de ${task.title}: ${data ?? "sem vencimento"}${vencida ? ", vencida" : ""}`, vencimentoQueEdita)
              );

            // r2-trabalho-2-1-02: na conta, o texto que não segura a largura da coluna mora no teto dela (corta ali, com o
            // inteiro na dica), em vez do `max-w-[Nch]`, que deixava a coluna crescer até ele.
            const noTeto = (conteudo: ReactNode) => (financeiro ? <span className={NO_TETO}>{conteudo}</span> : conteudo);
            const botaoDoTitulo = (
              <button
                ref={(no) => {
                  if (no) celulas.current.set(`${task.id}:titulo`, no);
                  else celulas.current.delete(`${task.id}:titulo`);
                }}
                type="button"
                onClick={() => openTask(task.id)}
                className={`app-md block ${financeiro ? "max-w-full" : "max-w-[32ch]"} text-left hover:underline`}
                style={{ color: "var(--texto)" }}
              >
                <TextoTruncado>{task.title}</TextoTruncado>
              </button>
            );
            const porColuna: Record<Coluna, ReactNode> = {
              // Na conta, o título fica com o que as outras colunas deixam (o teto, `NO_TETO`).
              titulo: noTeto(botaoDoTitulo),
              status: celulaDoStatus,
              categoria: category ? STATUS_CATEGORY_LABEL[category] : <Vazio texto="Sem categoria" />,
              prioridade: celulaDaPrioridade,
              vencimento: celulaDoVencimento,
              valor: valor !== undefined ? fmt.money({ amount: valor, currency: "BRL" }) : <Vazio texto="Valor não informado" />,
              contraparte:
                documento && (documento.nome || documento.documento) ? (
                  <span className="block min-w-0">
                    {/* O nome no teto; o documento fica inteiro (número de conferência, U-173) e segura a largura. */}
                    {documento.nome ? noTeto(<TextoTruncado>{documento.nome}</TextoTruncado>) : null}
                    {documento.documento ? (
                      <span className={documento.nome ? "app-meta app-numero block whitespace-nowrap" : "app-numero block whitespace-nowrap"}>{documento.documento}</span>
                    ) : null}
                  </span>
                ) : contraparte ? (
                  noTeto(<TextoTruncado>{contraparte}</TextoTruncado>)
                ) : (
                  <Vazio texto={financeiro?.kind === "receber" ? "Sem cliente" : "Sem fornecedor"} />
                ),
              empresa: empresa ? noTeto(<TextoTruncado>{empresa}</TextoTruncado>) : <Vazio texto="Sem Empresa" />,
              responsaveis: responsaveis ? (
                financeiro ? (
                  noTeto(<TextoTruncado>{responsaveis}</TextoTruncado>)
                ) : (
                  <TextoTruncado className="max-w-[20ch]">{responsaveis}</TextoTruncado>
                )
              ) : (
                <Vazio texto="Sem Responsável" />
              ),
            };
            return (
              <tr key={task.id} data-recente={task.id === recente ? "true" : undefined}>
                {colunas.map(({ coluna, classe }) => (
                  <td
                    key={coluna}
                    className={`${classe ?? ""} ${coluna === "titulo" ? "" : "whitespace-nowrap"} ${coluna === "valor" ? "app-numero" : ""}`}
                    style={{
                      color:
                        coluna === "vencimento"
                          ? vencida
                            ? "var(--erro)"
                            : "var(--texto-3)"
                          : coluna === "titulo" || coluna === "status" || coluna === "valor"
                            ? undefined
                            : "var(--texto-3)",
                    }}
                  >
                    {porColuna[coluna]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {fatia.faltam > 0 ? (
        // Nenhuma lista corta em silêncio (PADRÕES §15): quantas aparecem, de quantas, e o caminho para o resto.
        <p className="mt-3 flex flex-wrap items-center gap-3">
          <span className="app-meta app-numero">
            Mostrando {fmt.number(fatia.visiveis.length)} de {fmt.number(ordenadas.length)}
          </span>
          <Button size="sm" variant="ghost" onClick={mostrarMais}>
            {`Mostrar mais ${fmt.number(fatia.proximas || Math.min(PAGINA_DE_CONTAS, fatia.faltam))} `}
            <span className="sr-only">{financeiro ? "contas" : "Tarefas"}</span>
          </Button>
        </p>
      ) : null}
      {tasks.length === 0 ? <p className="app-meta mt-2">{`Nenhuma ${palavra} para mostrar na Tabela.`}</p> : null}
    </div>
    </>
  );
}
