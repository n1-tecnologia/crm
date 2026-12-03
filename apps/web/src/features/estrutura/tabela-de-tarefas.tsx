"use client";

/**
 * A TABELA DE TAREFAS de uma Lista — o mesmo desenho da tabela do Financeiro,
 * porque é o mesmo sistema: só mudam as palavras. Grupos por Status com a
 * régua (chevron, a caixa do Status, a contagem, o "+"), as linhas com as
 * colunas que importam (Tarefa, Responsável, Vencimento, Prioridade, Tipo,
 * Status — e, na Lista conversacional, Contato e Canal), as ações rápidas que
 * aparecem no hover à esquerda do "…", e o menu com "Mover para outra Lista…" e
 * a seção "Mudar Status", um item por Status, com a mesma confirmação.
 *
 * Um grupo sem Tarefa não aparece, a não ser que o filtro o escolha ou que o
 * compositor esteja aberto nele. A linha inteira abre a Tarefa; um clique que
 * nasce num controle continua sendo dele.
 *
 * ARMADILHA (a mesma do Financeiro): sem wrapper com `overflow-x: auto` — ele
 * viraria contêiner de rolagem nos dois eixos e o `thead` fixo deixaria de
 * grudar. Quem rola é o corpo da tela; as colunas menos úteis somem por
 * degrau de largura do contêiner.
 *
 * Segunda passada (G2):
 * - U-246: as colunas têm largura mínima estável (no cabeçalho), e o título,
 *   elástico, fica com tudo o que elas deixam: filtrar ou mudar um Status não
 *   faz as colunas pularem de lugar (o Status ia de x 1081 para 1047 e 625). O
 *   layout é o AUTOMÁTICO: o fixo da primeira versão deixava o título com 0 px
 *   na conversacional em 1366, as colunas escondidas viravam colunas fantasmas e
 *   a data com "Vencida" invadia a Prioridade. As larguras por degrau estão em
 *   `COLUNAS_DA_TABELA`, com a conta que garante 16rem ao título.
 * - U-195: a ação rápida de levar ao Status terminal some na linha que já está
 *   nele (era um botão desligado, "Já está neste Status.", que ainda recebia
 *   foco); a categoria do Status saiu de solta ao lado da contagem e foi para a
 *   dica do nome do grupo.
 * - U-071: "Abrir detalhes" tem o ícone do painel lateral (o do link externo
 *   prometia outra aba) e o nome diz de qual Tarefa é.
 * - U-175: na Lista das Solicitações de pagamento, as colunas Valor e "Quem
 *   recebe", e a Prioridade e o Tipo somem quando são iguais em toda a Lista
 *   (`ocultar`, que a página decide sobre a Lista inteira, para a coluna não
 *   aparecer e sumir com o filtro).
 * - A célula vazia não escreve travessão: fica vazia para os olhos e diz o que
 *   falta ao leitor de tela.
 */

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Minus,
  PanelRightOpen,
  type LucideIcon,
} from "lucide-react";
import { useIdsNaoConfirmados, useNaoConfirmadasPorId, useRun, useSession } from "@/dados/store";
import { motivoDaLinhaNaoConfirmada, TituloAindaNaoGravado } from "@/features/estrutura/titulo-ainda-nao-gravado";
import { useRecente } from "@/features/shell/recente";
import { changeTaskStatus, statusOptionRefusal } from "@n1/dominio/operations";
import {
  effectiveLifecycleOfTask,
  isBlocked,
  isOverdue,
  isTerminalCategory,
  statusCategory,
  taskWriteRefusal,
} from "@n1/dominio/derive";
import { useMoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import type { DataState } from "@n1/dominio/state";
import type { Priority, StatusDefinition, Task, ViewFilters } from "@n1/dominio/types";
import { useResumoDaTarefa } from "@/dados/crm/tarefas-conversacionais";
import { PilulaDaQualificacao, PilulaDoEstadoDaConversa, RostoDoContato } from "@/features/estrutura/cartao-conversacional";
import { SeloDoProvedor } from "@/features/crm/selo-do-provedor";
import { PRIORITY_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  ActionMenu,
  ActorAvatar,
  BotaoDeIcone,
  ConditionMarker,
  ConfirmDialog,
  Dica,
  EmptyState,
  Icone,
  limparMotivoDoDominio,
  Pilula,
  StateSeal,
  TextoTruncado,
} from "@/features/shell/ui";
import { BotaoDeMais, CompositorNoGrupo, SELETOR_DO_MAIS } from "@/features/estrutura/novo-no-grupo";
import { LinhasDoGrupo } from "@/features/estrutura/linhas-do-grupo";
import { iconeDeTipo } from "@/features/estrutura/icone-de-tipo";
import { quemRecebeDaSolicitacao, valorDaSolicitacao } from "@/features/estrutura/financeiro/lens";

/** A célula vazia (segunda passada): nada à vista, o travessão era ruído em toda linha, e a frase para o leitor de tela. */
function Vazio({ texto }: { readonly texto: string }) {
  return <span className="sr-only">{texto}</span>;
}

/** As palavras da tabela pelo que ela lista: o substantivo da coluna dá o "+" ("Nova Tarefa em …") e os vazios. */
function palavrasDe(rotulo: string): { readonly nova: string; readonly nenhuma: string } {
  if (rotulo === "Tarefa") return { nova: "Nova Tarefa", nenhuma: "Nenhuma Tarefa" };
  if (rotulo === "Solicitação") return { nova: "Nova solicitação", nenhuma: "Nenhuma solicitação" };
  return { nova: `Novo ${rotulo}`, nenhuma: `Nenhum ${rotulo}` };
}

/* ─────────────────────────── as colunas e as larguras ─────────────────────────── */

/**
 * O menor contêiner que a conta das larguras garante, em rem: a tela de trabalho mais estreita (1024 px com o menu
 * aberto) deixa uns 44rem à tabela. Abaixo disso, o título fica com o que sobra.
 */
export const CONTEINER_MINIMO_DA_TABELA = 42;
/** O que o título guarda, em rem, no menor contêiner de cada degrau (U-246: chegou a 0 px na conversacional em 1366). */
export const TITULO_MINIMO_DA_TABELA = 16;
/** A escala de espaço do tema (`--spacing` do Tailwind): `w-44` é 44 × 0,25rem = 11rem. */
export const PASSO_DA_ESCALA_EM_REM = 0.25;

export type VarianteDaTabela = "comum" | "conversacional" | "solicitacoes";
export type ChaveDaColuna =
  | "selecao"
  | "contato"
  | "canal"
  | "valor"
  | "quemRecebe"
  | "responsavel"
  | "vencimento"
  | "prioridade"
  | "tipo"
  | "status"
  | "acoes";

/**
 * Uma coluna de largura estável. A tabela tem layout AUTOMÁTICO (segunda passada, U-246): a largura do cabeçalho é o
 * MÍNIMO da coluna, e o título, sem largura e com o conteúdo fora da medida (`NO_TETO`), fica com todo o resto. No
 * layout fixo, o título ficava só com a sobra (0 px quando as fixas passavam do contêiner), cada coluna escondida pelo
 * `@container` que o `colSpan` das faixas contava virava uma coluna fantasma dividindo o resto com ele, e a célula que
 * não cabia invadia a vizinha. No automático, a fantasma fica com 0 e a célula que não cabe alarga a própria coluna.
 * (`width: 100%` no título não serve: o navegador encolhe as outras ao conteúdo para dar os 100% a ele.)
 *
 * As larguras cabem o conteúdo no degrau de base da tipografia (até 1440 px de tela), medidas no Chrome 158 com as
 * fontes do app; nos degraus maiores a letra cresce, a coluna alarga um pouco, e o contêiner já é bem maior.
 */
export interface ColunaDaTabela {
  /** O degrau do contêiner (rem, o do Tailwind: `@3xl` é 48) a partir do qual ela aparece; 0 é sempre. */
  readonly desde: number;
  /** As larguras mínimas em rem a partir de cada degrau (uma vale até a seguinte): as mesmas da classe `largura`. */
  readonly larguras: ReadonlyArray<readonly [number, number]>;
  /** A visibilidade por degrau, no cabeçalho e nas células. Literal, para o Tailwind gerar a classe. */
  readonly visivel: string;
  /** A largura mínima (as classes `w-*` do tema), só no cabeçalho. Literal, para o Tailwind gerar a classe. */
  readonly largura: string;
}

/*
 * As colunas por variante. A conta (`degrausDaTabela`, `sobraDoTitulo`, conferida em `tabela-de-tarefas-larguras.test.ts`):
 * no menor contêiner de cada degrau, a soma das larguras à vista deixa ao título pelo menos `TITULO_MINIMO_DA_TABELA`.
 * Por isso a coluna larga sobe de degrau na variante que tem mais colunas: o Responsável em `@4xl` na comum e em `@7xl`
 * na conversacional e nas Solicitações; o Vencimento em `@4xl` nas duas; o Canal em `@6xl`; Quem recebe em `@5xl`; a
 * Prioridade e o Tipo, nelas, só em contêineres de 96rem e 104rem (nos degraus maiores da letra, o contêiner de 1408 px
 * já não deixava espaço ao título). As ações rápidas da linha (e a largura delas) só a partir de `@5xl`. A largura das
 * colunas de texto livre (Status, Tipo, Canal) é um teto: o texto corta dentro dela, com o inteiro na dica.
 */
const SELECAO: ColunaDaTabela = { desde: 0, larguras: [[0, 2]], visivel: "", largura: "w-8" };
/**
 * Terceira passada · P3-4 (r2-fin-3-01): a largura do Status é o token `--coluna-status-w`, que cresce com os degraus
 * da letra (9rem na base e em 1440, 10rem a partir de 1760, 11rem a partir de 2200, no fim de `estilos/tokens.css`).
 * Com o `w-36` fixo, a partir de 1760 a letra crescia e o `--celula-x` também, e "não aprovado" cortava em toda linha
 * das Solicitações. A conta das larguras é a do degrau de base da letra, então as `larguras` continuam 9rem.
 */
const STATUS: ColunaDaTabela = { desde: 0, larguras: [[0, 9]], visivel: "", largura: "w-[var(--coluna-status-w)]" };
const ACOES: ColunaDaTabela = { desde: 0, larguras: [[0, 2.75], [64, 6.5]], visivel: "", largura: "w-11 @5xl:w-26" };
const CONTATO: ColunaDaTabela = { desde: 0, larguras: [[0, 11]], visivel: "", largura: "w-44" };
/** O Vencimento cabe "05/12/2026, 14:30" e a marca de vencida (o ícone) no degrau de base da letra. */
const VENCIMENTO: ColunaDaTabela = { desde: 0, larguras: [[0, 11]], visivel: "", largura: "w-44" };
const VENCIMENTO_A_PARTIR_DE_4XL: ColunaDaTabela = { ...VENCIMENTO, desde: 56, visivel: "hidden @4xl:table-cell" };
const RESPONSAVEL_A_PARTIR_DE_7XL: ColunaDaTabela = { desde: 80, larguras: [[0, 11]], visivel: "hidden @7xl:table-cell", largura: "w-44" };
/** A Prioridade cabe "Urgente" com o ícone: "Sem prioridade" não se escreve em toda linha (U-212). */
const PRIORIDADE_LARGA: ColunaDaTabela = { desde: 96, larguras: [[0, 6]], visivel: "hidden @min-[96rem]:table-cell", largura: "w-24" };
const TIPO_LARGO: ColunaDaTabela = { desde: 104, larguras: [[0, 9]], visivel: "hidden @min-[104rem]:table-cell", largura: "w-36" };

export const COLUNAS_DA_TABELA: Readonly<Record<VarianteDaTabela, Partial<Record<ChaveDaColuna, ColunaDaTabela>>>> = {
  comum: {
    selecao: SELECAO,
    responsavel: { desde: 56, larguras: [[0, 11]], visivel: "hidden @4xl:table-cell", largura: "w-44" },
    vencimento: VENCIMENTO,
    prioridade: { desde: 64, larguras: [[0, 6]], visivel: "hidden @5xl:table-cell", largura: "w-24" },
    tipo: { desde: 72, larguras: [[0, 9]], visivel: "hidden @6xl:table-cell", largura: "w-36" },
    status: STATUS,
    acoes: ACOES,
  },
  conversacional: {
    selecao: SELECAO,
    contato: CONTATO,
    canal: { desde: 72, larguras: [[0, 12]], visivel: "hidden @6xl:table-cell", largura: "w-48" },
    responsavel: RESPONSAVEL_A_PARTIR_DE_7XL,
    vencimento: VENCIMENTO_A_PARTIR_DE_4XL,
    prioridade: PRIORIDADE_LARGA,
    tipo: TIPO_LARGO,
    status: STATUS,
    acoes: ACOES,
  },
  solicitacoes: {
    selecao: SELECAO,
    valor: { desde: 0, larguras: [[0, 8]], visivel: "", largura: "w-32" },
    quemRecebe: { desde: 64, larguras: [[0, 11]], visivel: "hidden @5xl:table-cell", largura: "w-44" },
    responsavel: RESPONSAVEL_A_PARTIR_DE_7XL,
    vencimento: VENCIMENTO_A_PARTIR_DE_4XL,
    prioridade: PRIORIDADE_LARGA,
    tipo: TIPO_LARGO,
    status: STATUS,
    acoes: ACOES,
  },
};

/**
 * As colunas de uma tabela pela chave: as da tabela das Listas (por variante) e, desde a terceira passada (P3-4,
 * U-007), as da tabela da lente financeira (`COLUNAS_DA_LENTE`, em `financeiro/contas-view.tsx`), que seguem a mesma
 * conta.
 */
export type ColunasDaTabela = Readonly<Partial<Record<string, ColunaDaTabela>>>;

/** Os degraus em que alguma das colunas aparece ou muda de largura, com o menor contêiner de cada um (rem). */
export function degrausDasColunas(colunas: ColunasDaTabela): readonly number[] {
  const degraus = new Set<number>([CONTEINER_MINIMO_DA_TABELA]);
  for (const coluna of Object.values(colunas)) {
    if (!coluna) continue;
    if (coluna.desde > 0) degraus.add(coluna.desde);
    for (const [degrau] of coluna.larguras) if (degrau > 0) degraus.add(degrau);
  }
  return [...degraus].sort((a, b) => a - b);
}

/** Os degraus em que alguma coluna da variante aparece ou muda de largura, com o menor contêiner de cada um (rem). */
export function degrausDaTabela(variante: VarianteDaTabela): readonly number[] {
  return degrausDasColunas(COLUNAS_DA_TABELA[variante]);
}

/**
 * O conteúdo de uma célula cuja largura é TETO (o título, o Status, o Tipo, o Canal): sem largura própria na medida da
 * tabela (`w-0`) e com toda a da célula no desenho (`min-w-full`). O texto longo corta dentro dela, em vez de alargar
 * a coluna (no layout automático, o título longo empurrava a tabela para fora do contêiner).
 */
export const NO_TETO = "block w-0 min-w-full";

/** O que sobra ao título, em rem, num contêiner de `conteiner` rem: o contêiner menos as colunas à vista nele. */
export function sobraDoTituloNasColunas(colunas: ColunasDaTabela, conteiner: number): number {
  let fixas = 0;
  for (const coluna of Object.values(colunas)) {
    if (!coluna || conteiner < coluna.desde) continue;
    const vale = coluna.larguras.filter(([degrau]) => degrau <= conteiner).at(-1);
    fixas += vale ? vale[1] : 0;
  }
  return conteiner - fixas;
}

/** O que sobra ao título da variante, em rem, num contêiner de `conteiner` rem. */
export function sobraDoTitulo(variante: VarianteDaTabela, conteiner: number): number {
  return sobraDoTituloNasColunas(COLUNAS_DA_TABELA[variante], conteiner);
}

/**
 * C35 / 14-15 — o Contato da linha, do resumo da api (a Tarefa guarda só o id). Sem resumo ainda, a célula fica vazia.
 * Fase 15 (D-15-05): a Empresa e a qualificação do Contato voltam junto do nome.
 */
export function CelulaDoContato({ taskId }: { readonly taskId: string }) {
  const resumo = useResumoDaTarefa(taskId);
  const contato = resumo?.contato;
  const empresa = resumo?.empresa;
  return (
    <td className={COLUNAS_DA_TABELA.conversacional.contato?.visivel}>
      {contato ? (
        <span className="grid gap-0.5">
          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--texto)" }}>
            <RostoDoContato nome={contato.nome} tamanho="normal" />
            <TextoTruncado className="max-w-[14ch]">{contato.nome}</TextoTruncado>
          </span>
          {empresa ? <TextoTruncado className="app-meta max-w-[18ch]">{empresa.nome}</TextoTruncado> : null}
          {resumo?.qualificacaoId ? (
            <span className="flex flex-wrap items-center gap-1">
              <PilulaDaQualificacao qualificacaoId={resumo.qualificacaoId} />
            </span>
          ) : null}
        </span>
      ) : (
        <Vazio texto="Sem Contato" />
      )}
    </td>
  );
}

/**
 * C35 / 14-15 — o Canal da linha, do resumo da api. WP4 (trabalho-49): numa tabela de largura média o Canal é UM
 * selo (o nome); o selo do provedor só aparece com folga (@6xl). O estado da Conversa (D-15-05) mudou para a célula
 * do Status (`EstadoDaConversaNaLinha`): três selos por linha faziam a Lista conversacional passar da tela em 1366 px,
 * e escondê-lo abaixo de @6xl o tirava da linha justo nessa largura.
 *
 * Segunda passada (U-246): a coluna só aparece a partir de `@6xl` (antes de lá o título ficava sem espaço), e a
 * largura dela é um teto: o nome do Canal corta para o selo do provedor caber.
 */
export function CelulaDoCanal({ taskId }: { readonly taskId: string }) {
  const resumo = useResumoDaTarefa(taskId);
  const canal = resumo?.canal;
  return (
    <td className={COLUNAS_DA_TABELA.conversacional.canal?.visivel}>
      {canal ? (
        <span className={NO_TETO}>
          <span className="inline-flex max-w-full items-center gap-1.5 whitespace-nowrap">
            <Pilula tom="neutro" className="min-w-0 max-w-[16ch]">
              <TextoTruncado>{canal.nome}</TextoTruncado>
            </Pilula>
            <span className="hidden shrink-0 items-center gap-1.5 @6xl:inline-flex">
              <SeloDoProvedor canal={canal} />
            </span>
          </span>
        </span>
      ) : (
        <Vazio texto="Sem Canal" />
      )}
    </td>
  );
}

/** O estado da Conversa da linha (aberta, pendente, resolvida), na célula do Status: em toda largura, sob o Status. */
export function EstadoDaConversaNaLinha({ taskId }: { readonly taskId: string }) {
  const resumo = useResumoDaTarefa(taskId);
  return <PilulaDoEstadoDaConversa conversa={resumo?.conversa ?? null} />;
}

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

const PRIORITY_ICON: Record<Priority, { readonly icone: LucideIcon; readonly cor: string }> = {
  urgente: { icone: AlertTriangle, cor: "var(--erro)" },
  alta: { icone: ArrowUp, cor: "var(--aviso)" },
  normal: { icone: Minus, cor: "var(--texto-4)" },
  baixa: { icone: ArrowDown, cor: "var(--texto-4)" },
  semPrioridade: { icone: Minus, cor: "var(--texto-4)" },
};

export function TabelaDeTarefas({
  state,
  tasks,
  definitions,
  filters,
  openTask,
  report,
  onCreateInGroup,
  seletorDeTipo,
  criacaoRecusada,
  selected,
  onToggle,
  onToggleMany,
  selecionando = false,
  rotulo = "Tarefa",
  onMais,
  conversacional = false,
  solicitacoes = false,
  ocultar,
}: {
  readonly state: DataState;
  readonly tasks: readonly Task[];
  readonly definitions: readonly StatusDefinition[];
  /** Um grupo vazio só aparece quando o filtro pede por ele. */
  readonly filters: ViewFilters;
  readonly openTask: (taskId: string) => void;
  readonly report: Report;
  /** O "+" do grupo: a Tarefa nasce naquele Status. Ausente = a Lista não recebe Tarefa. */
  readonly onCreateInGroup?: (title: string, statusId: string, taskTypeId?: string) => boolean;
  /** O seletor de Tipo do compositor de grupo; `undefined` quando não há escolha. */
  readonly seletorDeTipo?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
  readonly criacaoRecusada?: string;
  /** Modo de seleção em lote: presente, cada linha ganha uma caixa. */
  readonly selected?: ReadonlySet<string>;
  readonly onToggle?: (taskId: string) => void;
  readonly onToggleMany?: (ids: readonly string[], on: boolean) => void;
  readonly selecionando?: boolean;
  /** A palavra da coluna e dos vazios: "Tarefa", ou "Negócio" na cópia do Funil. */
  readonly rotulo?: string;
  /** O "+" do grupo faz OUTRA coisa (iniciar uma conversa naquela Etapa) em vez de abrir o compositor. */
  readonly onMais?: (statusId: string) => void;
  /** C35 — a Lista conversacional ganha as colunas Contato e Canal, lidas dos Vínculos da Tarefa. */
  readonly conversacional?: boolean;
  /** U-175 — a Lista das Solicitações de pagamento ganha as colunas Valor e "Quem recebe". */
  readonly solicitacoes?: boolean;
  /** As colunas que a página tira porque são iguais em toda a Lista (decidido sobre a Lista inteira, não sobre o filtro). */
  readonly ocultar?: { readonly prioridade?: boolean; readonly tipo?: boolean };
}) {
  const fmt = useFormat();
  const run = useRun();
  const recente = useRecente();
  const router = useRouter();
  // D-15: a Tarefa que o servidor ainda não confirmou aparece, mas não abre.
  const naoConfirmados = useIdsNaoConfirmados();
  // Fechamento · Frente A (U-226): a criação incerta diz "Não confirmada" ou "Não gravada" no lugar do "Salvando…".
  const naoConfirmadasPorId = useNaoConfirmadasPorId();
  const { memberId } = useSession();
  const now = useMemo(() => new Date(), []);
  const [fechados, setFechados] = useState<ReadonlySet<string>>(new Set());
  const [criandoEm, setCriandoEm] = useState<string | null>(null);
  /** O corpo de cada grupo: o "+" dele recebe o foco quando o compositor fecha. */
  const corpos = useRef(new Map<string, HTMLTableSectionElement>());
  // "Mover para outra Lista…" do ⋯ da linha: o mesmo diálogo da ficha, hospedado pela página da Lista.
  const { openMove } = useMoveTaskDialog();
  const [confirmando, setConfirmando] = useState<{
    taskId: string;
    statusId: string;
    /** O nome do Status de destino. */
    nome: string;
  } | null>(null);

  const alternar = (grupo: string) =>
    setFechados((atual) => {
      const n = new Set(atual);
      if (n.has(grupo)) n.delete(grupo);
      else n.add(grupo);
      return n;
    });

  // Os grupos na ordem do Conjunto de Status.
  const grupos = [...definitions]
    .sort((a, b) => a.order - b.order)
    .map((definition) => ({
      definition,
      itens: tasks.filter((t) => t.statusId === definition.id),
    }))
    .filter(
      ({ definition, itens }) =>
        itens.length > 0 ||
        filters.statusId === definition.id ||
        (filters.statusId === undefined && filters.statusCategory === definition.category) ||
        criandoEm === definition.id,
    );

  // A ação rápida de concluir: o primeiro Status terminal do Conjunto.
  const terminal = [...definitions]
    .sort((a, b) => a.order - b.order)
    .find((d) => isTerminalCategory(d.category));
  const motivoDoMais = onMais ? undefined : onCreateInGroup ? criacaoRecusada : (criacaoRecusada ?? "Esta Lista não recebe Tarefas novas.");

  // Mudar de Status (não de lugar: "Mover para outra Lista…" é outro gesto). O aviso é o mesmo do arraste no Quadro.
  const mudarStatus = (task: Task, statusId: string, nome: string) => {
    const r = run((data, me) => changeTaskStatus(data, me, task.id, statusId));
    report(r, `“${task.title}” foi para ${nome}.`);
  };
  const aConfirmar = confirmando ? tasks.find((t) => t.id === confirmando.taskId) : undefined;
  const escondeControle = "button, a, input, select, textarea, [role=menu], [role=listbox]";
  const palavras = palavrasDe(rotulo);
  const mostraPrioridade = ocultar?.prioridade !== true;
  const mostraTipo = ocultar?.tipo !== true;
  // As colunas da variante (U-246): a largura mínima no cabeçalho e o degrau em que cada uma aparece.
  const daVariante = COLUNAS_DA_TABELA[conversacional ? "conversacional" : solicitacoes ? "solicitacoes" : "comum"];
  const visivel = (chave: ChaveDaColuna) => daVariante[chave]?.visivel ?? "";
  const cabecalho = (chave: ChaveDaColuna, extra = "") => `app-coluna ${extra} ${daVariante[chave]?.visivel ?? ""} ${daVariante[chave]?.largura ?? ""}`;
  /*
   * As faixas (régua do grupo, compositor, vazio) atravessam todas as colunas do HTML, também as que o `@container`
   * esconde: no layout automático a coluna escondida não tem célula nas linhas e fica com 0 de largura (no fixo, ela
   * dividia o resto com o título).
   */
  const colunas = 6 + (conversacional ? 2 : 0) + (solicitacoes ? 2 : 0) + (mostraPrioridade ? 1 : 0) + (mostraTipo ? 1 : 0);

  return (
    <>
      {/* O diálogo mora FORA do `@container` (Lei 2): `container-type` faz do invólucro o bloco de
          contenção do `fixed`, e o diálogo ficaria preso nele em vez de cobrir a tela. */}
      <ConfirmDialog
        open={confirmando !== null}
        title={`Mudar o Status de “${aConfirmar?.title ?? ""}” para “${confirmando?.nome ?? ""}”?`}
        description={`${aConfirmar?.dueDate ? `Vence ${fmt.taskDate(aConfirmar.dueDate)}. ` : ""}A mudança de Status passa pelas regras da Lista e fica na Atividade.`}
        confirmLabel={confirmando ? `Mudar para “${confirmando.nome}”` : "Confirmar"}
        onConfirm={() => {
          if (confirmando && aConfirmar) mudarStatus(aConfirmar, confirmando.statusId, confirmando.nome);
          setConfirmando(null);
        }}
        onCancel={() => setConfirmando(null)}
      />
      <div className="@container">
      {/* U-246: layout automático. As outras colunas têm largura estável no cabeçalho; o título não tem largura
          nem conteúdo que meça (`NO_TETO`), e o navegador dá a ele tudo o que sobra. A conta das larguras por
          degrau está em `COLUNAS_DA_TABELA`. */}
      <table className="tabela">
        <thead>
          <tr>
            <th className={cabecalho("selecao")} data-vazia="true" style={{ paddingInline: "var(--e-2)" }}>
              {selecionando ? <span className="sr-only">Selecionar</span> : null}
            </th>
            <th className="app-coluna">{rotulo}</th>
            {conversacional ? (
              <>
                <th className={cabecalho("contato")}>Contato</th>
                <th className={cabecalho("canal")}>Canal</th>
              </>
            ) : null}
            {solicitacoes ? (
              <>
                <th className={cabecalho("valor", "text-right")}>Valor</th>
                <th className={cabecalho("quemRecebe")}>Quem recebe</th>
              </>
            ) : null}
            <th className={cabecalho("responsavel")}>Responsável</th>
            <th className={cabecalho("vencimento")}>Vencimento</th>
            {mostraPrioridade ? <th className={cabecalho("prioridade")}>Prioridade</th> : null}
            {mostraTipo ? <th className={cabecalho("tipo")}>Tipo</th> : null}
            <th className={cabecalho("status")}>Status</th>
            <th className={cabecalho("acoes")} data-vazia="true">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        {grupos.map(({ definition, itens }) => {
          const fechado = fechados.has(definition.id);
          const todos = itens.length > 0 && itens.every((t) => selected?.has(t.id));
          return (
            <tbody
              key={definition.id}
              className="cascata"
              ref={(no) => {
                if (no) corpos.current.set(definition.id, no);
                else corpos.current.delete(definition.id);
              }}
            >
              <tr data-faixa="true">
                <td colSpan={colunas}>
                  <div className="flex flex-wrap items-center gap-3">
                    {/* U-195: a categoria do Status mora na dica do nome do grupo (solta ao lado da contagem, parecia
                        um segundo rótulo). */}
                    <Dica texto={`Categoria: ${STATUS_CATEGORY_LABEL[definition.category]}`}>
                      <button
                        type="button"
                        onClick={() => alternar(definition.id)}
                        aria-expanded={!fechado}
                        className="app-md inline-flex items-center gap-1.5 rounded-[var(--r-controle)] px-1 py-0.5 transition-colors hover:bg-[var(--superficie-2)]"
                        style={{ color: "var(--texto)" }}
                      >
                        <Icone de={fechado ? ChevronRight : ChevronDown} tamanho="xs" style={{ color: "var(--texto-3)" }} />
                        <Pilula cor={definition.color}>{definition.name}</Pilula>
                      </button>
                    </Dica>
                    <span className="app-meta app-numero">{fmt.number(itens.length)}</span>
                    <BotaoDeMais
                      rotulo={definition.name}
                      oQue={palavras.nova}
                      aberto={criandoEm === definition.id}
                      onClick={() => (onMais ? onMais(definition.id) : setCriandoEm((atual) => (atual === definition.id ? null : definition.id)))}
                      {...(motivoDoMais ? { motivo: motivoDoMais } : {})}
                    />
                    <span className="flex-1" />
                    {selecionando && onToggleMany && itens.length > 0 ? (
                      <label className="app-meta flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={todos}
                          onChange={(e) => onToggleMany(itens.map((t) => t.id), e.target.checked)}
                          className="accent-[var(--acento)]"
                          style={{ width: "var(--caixa-tam)", height: "var(--caixa-tam)" }}
                        />
                        Todas do grupo
                      </label>
                    ) : null}
                    <ActionMenu
                      label={`Ações do grupo ${definition.name}`}
                      items={[
                        { label: fechado ? "Expandir" : "Recolher", onSelect: () => alternar(definition.id) },
                        {
                          label: "Selecionar todas do grupo",
                          onSelect: () => onToggleMany?.(itens.map((t) => t.id), true),
                          ...(selecionando && onToggleMany ? {} : { disabledReason: "Entre em “Selecionar várias” primeiro." }),
                        },
                      ]}
                    />
                  </div>
                </td>
              </tr>
              {criandoEm === definition.id && onCreateInGroup ? (
                <tr data-faixa="true">
                  <td colSpan={colunas}>
                    <CompositorNoGrupo
                      placeholder={`${palavras.nova} em “${definition.name}”`}
                      onCreate={(title, taskTypeId) => onCreateInGroup(title, definition.id, taskTypeId)}
                      seletor={seletorDeTipo}
                      onCancel={() => {
                        // Desistir (ou criar) devolve o foco ao "+" do grupo, não ao <body> (o molde do Financeiro, U-191).
                        corpos.current.get(definition.id)?.querySelector<HTMLButtonElement>(SELETOR_DO_MAIS)?.focus();
                        setCriandoEm(null);
                      }}
                    />
                  </td>
                </tr>
              ) : null}
              {/* Teto de desenho por grupo (D-18-12): `useLinhasPorVez`, via `LinhasDoGrupo`. Contagem, seleção do grupo e filtros seguem sobre `itens`. */}
              {fechado ? null : itens.length === 0 ? (
                <tr data-faixa="true">
                  <td colSpan={colunas} className="app-meta">
                    {palavras.nenhuma} em {definition.name}.
                  </td>
                </tr>
              ) : (
                <LinhasDoGrupo itens={itens} chave={definition.id} colunas={colunas}>
                {(visiveis) => visiveis.map((task) => {
                  const vencida = isOverdue(state, task, now);
                  const proxima =
                    !vencida &&
                    task.dueDate !== undefined &&
                    !isTerminalCategory(statusCategory(state, task)) &&
                    Date.parse(task.dueDate.form === "civilDay" ? `${task.dueDate.value}T23:59:59` : task.dueDate.value) - now.getTime() <
                      3 * 86_400_000;
                  const responsavel = task.assignees.find((a) => a.kind === "member");
                  const membro = responsavel ? state.members.find((m) => m.id === responsavel.id) : undefined;
                  const agente = !membro && task.assignees[0]?.kind === "agent" ? state.agents.find((a) => a.id === task.assignees[0]?.id) : undefined;
                  const tipo = state.taskTypes.find((t) => t.id === task.taskTypeId);
                  const escreve = taskWriteRefusal(state, memberId, task.id) === undefined;
                  // Uma Tarefa ainda "Salvando…" tem o id que a cópia calculou, não o do servidor: um gesto que
                  // grava sobre ela (Status) poderia agir em outro registro se os ids divergirem.
                  const salvando = naoConfirmados.has(task.id);
                  const criacaoNaoConfirmada = naoConfirmadasPorId.get(task.id);
                  const motivoSalvando = motivoDaLinhaNaoConfirmada(criacaoNaoConfirmada?.situacao) ?? MOTIVO_SALVANDO;
                  const motivoDe = (statusId: string | undefined) =>
                    salvando
                      ? motivoSalvando
                      : statusId === undefined
                        ? "Este Conjunto de Status não tem um Status de conclusão."
                        : !escreve
                          ? "Você não altera esta Tarefa."
                          : task.statusId === statusId
                            ? "Já está neste Status."
                            : limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, statusId));
                  const podeConcluir = motivoDe(terminal?.id);
                  const motivoDeMover = salvando
                    ? motivoSalvando
                    : !escreve
                      ? "Você não altera esta Tarefa."
                      : effectiveLifecycleOfTask(state, task.id) !== "ativo"
                        ? "Uma Tarefa arquivada ou na lixeira é somente leitura."
                        : undefined;
                  const selecionada = selected?.has(task.id) ?? false;
                  const prioridade = PRIORITY_ICON[task.priority];
                  return (
                    <tr
                      key={task.id}
                      data-recente={task.id === recente ? "true" : undefined}
                      className={`group ${salvando ? "cursor-default" : "cursor-pointer"}`}
                      data-selecionada={selecionada ? "true" : undefined}
                      // A linha inteira abre a Tarefa; um clique que nasce num
                      // controle (caixa, ação rápida, menu) é dele.
                      onClick={(event) => {
                        if ((event.target as HTMLElement).closest(escondeControle)) return;
                        openTask(task.id);
                      }}
                    >
                      <td style={{ paddingInline: "var(--e-2)" }}>
                        {selecionando && onToggle ? (
                          <input
                            type="checkbox"
                            checked={selecionada}
                            onChange={() => onToggle(task.id)}
                            aria-label={`Selecionar ${task.title}`}
                            className="accent-[var(--acento)]"
                            style={{ width: "var(--caixa-tam)", height: "var(--caixa-tam)" }}
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="block h-5 w-0.5 rounded-full"
                            style={{ background: definition.color }}
                          />
                        )}
                      </td>
                      <td style={{ paddingBlock: "var(--e-1)" }}>
                        {/* O título não alarga a tabela: corta no espaço que as outras colunas deixam (U-246). */}
                        <span className="flex w-0 min-w-full items-center gap-2">
                          {salvando ? (
                            // D-15: o título é só texto até o servidor devolver o id verdadeiro (U-226: ou a conferência achar a Tarefa).
                            <TituloAindaNaoGravado
                              titulo={task.title}
                              situacao={criacaoNaoConfirmada?.situacao}
                              {...(criacaoNaoConfirmada ? { causa: criacaoNaoConfirmada.causa } : {})}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => openTask(task.id)}
                              className="app-md block min-w-0 truncate text-left hover:underline"
                              style={{ color: "var(--texto)" }}
                              title={task.readableId ? `${task.readableId} · ${task.title}` : task.title}
                            >
                              {task.title}
                            </button>
                          )}
                          {task.lifecycle !== "ativo" ? <StateSeal state={task.lifecycle} genero="feminino" /> : null}
                          {isBlocked(state, task) ? <ConditionMarker tone="warning">Bloqueada</ConditionMarker> : null}
                        </span>
                      </td>
                      {conversacional ? (
                        <>
                          <CelulaDoContato taskId={task.id} />
                          <CelulaDoCanal taskId={task.id} />
                        </>
                      ) : null}
                      {solicitacoes ? <CelulasDaSolicitacao state={state} task={task} /> : null}
                      <td className={visivel("responsavel")}>
                        {membro ? (
                          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--texto)" }}>
                            <ActorAvatar kind="member" name={membro.displayName} {...(membro.photoFileId ? { photoFileId: membro.photoFileId } : {})} />
                            <TextoTruncado className="max-w-[12ch]">{membro.displayName}</TextoTruncado>
                            {task.assignees.length > 1 ? <span className="app-meta app-numero">+{task.assignees.length - 1}</span> : null}
                          </span>
                        ) : agente ? (
                          <span className="inline-flex items-center gap-1.5" style={{ color: "var(--texto)" }}>
                            <ActorAvatar kind="agent" name={agente.name} />
                            <TextoTruncado className="max-w-[12ch]">{agente.name}</TextoTruncado>
                          </span>
                        ) : (
                          <Vazio texto="Sem Responsável" />
                        )}
                      </td>
                      <td
                        className={`app-numero whitespace-nowrap ${visivel("vencimento")}`}
                        style={{
                          color: vencida ? "var(--erro)" : proxima ? "var(--aviso)" : "var(--texto)",
                          fontWeight: vencida ? 500 : undefined,
                        }}
                      >
                        {task.dueDate ? fmt.taskDate(task.dueDate) : <Vazio texto="Sem vencimento" />}
                        {vencida ? (
                          // A marca de vencida é o ícone (U-246): a pílula "Vencida" ao lado de "05/12/2026, 14:30" não
                          // cabia na coluna e a alargava. A data já vem em vermelho; o ícone é o sinal que não depende
                          // da cor, e "Vencida" vai ao leitor de tela e à dica.
                          <span className="ml-1 inline-flex align-middle" title="Vencida">
                            <Icone de={CircleAlert} tamanho="xs" />
                            <span className="sr-only">Vencida</span>
                          </span>
                        ) : null}
                      </td>
                      {mostraPrioridade ? (
                        <td className={visivel("prioridade")}>
                          {/* "Sem prioridade" não se escreve em toda linha (U-212, como na lente): a célula fica vazia. */}
                          {task.priority === "semPrioridade" ? (
                            <Vazio texto={PRIORITY_LABEL[task.priority] ?? "Sem prioridade"} />
                          ) : (
                            // Terceira passada · P3-4 (r2-fin-2-06): `flex`, não `inline-flex`. A peça em linha assumia a
                            // linha de base do ícone (o pé do SVG), e "Normal" ficava uns 3 px acima do texto das vizinhas;
                            // em bloco, a célula a centra como centra o texto delas.
                            <span className="app-sm flex items-center gap-1 whitespace-nowrap" style={{ color: "var(--texto-3)" }} title={PRIORITY_LABEL[task.priority]}>
                              <Icone de={prioridade.icone} tamanho="xs" style={{ color: prioridade.cor }} />
                              {PRIORITY_LABEL[task.priority]}
                            </span>
                          )}
                        </td>
                      ) : null}
                      {mostraTipo ? (
                        <td className={visivel("tipo")}>
                          {tipo ? (
                            <span className={NO_TETO}>
                              <span className="app-sm inline-flex max-w-full items-center gap-1" style={{ color: "var(--texto-3)" }}>
                                <Icone de={iconeDeTipo(tipo.icon)} tamanho="xs" />
                                <TextoTruncado>{tipo.name}</TextoTruncado>
                              </span>
                            </span>
                          ) : (
                            <Vazio texto="Sem Tipo" />
                          )}
                        </td>
                      ) : null}
                      <td>
                        {/* A largura do Status é um teto (U-246): o nome longo corta, com o inteiro na dica. */}
                        <span className={NO_TETO}>
                          {conversacional ? (
                            // A Conversa tem estado próprio (D-15-05): vai junto do Status, um embaixo do outro.
                            <span className="inline-flex max-w-full flex-col items-start gap-1">
                              <Pilula cor={definition.color} className="min-w-0 max-w-full">
                                <TextoTruncado style={{ lineHeight: "var(--app-xs-lh)" }}>{definition.name}</TextoTruncado>
                              </Pilula>
                              <EstadoDaConversaNaLinha taskId={task.id} />
                            </span>
                          ) : (
                            <Pilula cor={definition.color} className="min-w-0 max-w-full">
                              <TextoTruncado style={{ lineHeight: "var(--app-xs-lh)" }}>{definition.name}</TextoTruncado>
                            </Pilula>
                          )}
                        </span>
                      </td>
                      <td style={{ paddingInline: "var(--e-1)" }}>
                        <span className="flex items-center justify-end gap-0.5">
                          {/* As ações rápidas têm o seu lugar na linha (à esquerda do "…") e só se
                              mostram no hover/foco — nunca por cima do Status. Onde a largura não
                              cabe (abaixo de @5xl), ficam só no menu. Cada uma diz de qual Tarefa é
                              (U-071), e a de levar ao Status terminal some na linha que já está nele
                              (U-195): desligada, ela ocupava o lugar e ainda recebia o foco. */}
                          <span className="invisible hidden items-center gap-0.5 group-focus-within:visible group-hover:visible @5xl:flex">
                            <BotaoDeIcone
                              tamanho="xs"
                              rotulo={`Abrir detalhes de ${task.title}`}
                              icone={PanelRightOpen}
                              onClick={() => openTask(task.id)}
                              {...(salvando ? { desligadoPor: motivoSalvando } : {})}
                            />
                            {terminal && task.statusId === terminal.id ? null : (
                              <BotaoDeIcone
                                tamanho="xs"
                                rotulo={terminal ? `Mudar ${task.title} para “${terminal.name}”` : `Concluir ${task.title}`}
                                icone={CheckCircle2}
                                onClick={() => {
                                  if (terminal) setConfirmando({ taskId: task.id, statusId: terminal.id, nome: terminal.name });
                                }}
                                {...(podeConcluir ? { desligadoPor: podeConcluir } : {})}
                              />
                            )}
                          </span>
                          {/* trabalho-41 — os Status ficam numa seção "Mudar Status", só com o nome (o motivo do
                              desligado vai na dica, não em bloco); "Mover para outra Lista…" muda de LUGAR, o
                              verbo que a ficha e o cabeçalho usam para isso. */}
                          <ActionMenu
                            label={`Mais opções de ${task.title}`}
                            menuClassName="w-72"
                            items={[
                              { label: "Abrir detalhes", onSelect: () => openTask(task.id), ...(salvando ? { disabledReason: motivoSalvando } : {}) },
                              {
                                label: "Abrir em página cheia",
                                onSelect: () => router.push(`/estrutura/tarefas/${task.id}`),
                                ...(salvando ? { disabledReason: motivoSalvando } : {}),
                              },
                              {
                                label: "Mover para outra Lista…",
                                onSelect: () => openMove(task.id),
                                ...(motivoDeMover ? { disabledReason: motivoDeMover } : {}),
                              },
                              ...definitions
                                .filter((d) => d.id !== task.statusId)
                                .sort((a, b) => a.order - b.order)
                                .map((d, i) => {
                                  const motivo = salvando ? motivoSalvando : escreve ? limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, d.id)) : "Você não altera esta Tarefa.";
                                  return {
                                    label: d.name,
                                    chave: `status-${d.id}`,
                                    onSelect: () => setConfirmando({ taskId: task.id, statusId: d.id, nome: d.name }),
                                    motivoNaDica: true,
                                    ...(i === 0 ? { secao: "Mudar Status" } : {}),
                                    ...(motivo ? { disabledReason: motivo } : {}),
                                  };
                                }),
                            ]}
                          />
                        </span>
                      </td>
                    </tr>
                  );
                })}
                </LinhasDoGrupo>
              )}
            </tbody>
          );
        })}
      </table>
      {tasks.length === 0 ? <EmptyState compact title={`${palavras.nenhuma} passa por este filtro.`} /> : null}
      </div>
    </>
  );
}

/** O motivo dos gestos que abrem uma Tarefa cujo id o servidor ainda não confirmou (D-15). */
const MOTIVO_SALVANDO = "Salvando…";

/**
 * U-175 — o Valor e quem recebe, numa Solicitação de pagamento: os Campos do catálogo dela, pelos helpers da lente
 * (`valorDaSolicitacao`, `quemRecebeDaSolicitacao`). O documento fica embaixo do nome, inteiro (é número de
 * conferência); o nome corta com o texto inteiro na dica.
 */
function CelulasDaSolicitacao({ state, task }: { readonly state: DataState; readonly task: Task }) {
  const fmt = useFormat();
  const valor = valorDaSolicitacao(task);
  const { nome, documento } = quemRecebeDaSolicitacao(state, task);
  return (
    <>
      <td className={`app-numero whitespace-nowrap text-right ${COLUNAS_DA_TABELA.solicitacoes.valor?.visivel ?? ""}`} style={{ color: "var(--texto)" }}>
        {valor !== undefined ? fmt.money({ amount: valor, currency: "BRL" }) : <Vazio texto="Valor não informado" />}
      </td>
      <td className={COLUNAS_DA_TABELA.solicitacoes.quemRecebe?.visivel}>
        {nome || documento ? (
          // O nome tem teto (corta, com o inteiro na dica); o documento fica inteiro, é número de conferência.
          <span className="block min-w-0">
            {nome ? <TextoTruncado className="max-w-[18ch]">{nome}</TextoTruncado> : null}
            {documento ? <span className={nome ? "app-meta app-numero block whitespace-nowrap" : "app-numero block whitespace-nowrap"}>{documento}</span> : null}
          </span>
        ) : (
          <Vazio texto="Sem quem recebe" />
        )}
      </td>
    </>
  );
}
