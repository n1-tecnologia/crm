"use client";

/**
 * A Lista "Contas a pagar" vista como software financeiro: indicadores,
 * uma barra só, tabela agrupada por situação financeira e ações rápidas por
 * linha. É uma LENTE sobre as mesmas Tarefas e operações da Lista — o Status
 * real continua na pílula; os grupos (a pagar, vencidas, aguardando
 * autorização, programadas, pagas) são derivados do Status e do vencimento,
 * nunca gravados.
 *
 * Composição no sistema do CRM-COMPLETO: os indicadores são peças de bloco que
 * filtram ao clicar; a barra vive na `BarraDeFiltros` da tela; a tabela é a
 * `.tabela` do sistema, com cada conta como peça e cada grupo como faixa.
 *
 * O VOLUME (U-166, pente fino de 2026-11-24): Contas a pagar tem 3.034 contas, e
 * desenhar todas de uma vez dava 158 mil nós: cada clique levava mais de 8 s e o
 * popup herdava a lentidão da Lista atrás dele. Nenhum grupo desenha mais que
 * `PAGINA_DE_CONTAS` linhas por vez ("Mostrar mais" acrescenta outra página), e
 * um grupo de HISTÓRICO grande (as 2.902 pagas) nasce recolhido. A conta
 * arquivada vai para o grupo "Arquivadas", recolhido, fora dos cartões. A ordem
 * vem antes do corte e a página guarda as contas à vista (`pagina-de-contas.ts`,
 * `use-contas-a-vista.ts`); a nota "neste mês" lê o índice das quitações, uma
 * passada pela Atividade por render (`quitacoesDaLista`).
 *
 * Correção de rota (Plan 03-13): o gesto de SELEÇÃO mora neste arquivo
 * (checkbox por linha e por grupo, `onToggleMany`) — mas a AÇÃO de mudar
 * Status em lote não. Ela mora em `../bulk-status-bar.tsx`, e o relato dos
 * quatro resultados que ela produz mora em `../relatorio-de-lote.tsx`. Um
 * esboço anterior desta fase apontou a ação de lote para este arquivo; não é
 * aqui.
 *
 * Segunda passada (G2): os cartões do topo somam as contas que a PÁGINA lhes
 * entrega, já filtradas pela barra e pelo painel, sem o filtro do próprio
 * cartão (U-174): o ponto de encontro `filtros-da-barra.ts` saiu. O "+" de cada
 * grupo se chama "Nova conta em “X”" e o compositor diz "Escreva o nome da
 * conta." (U-049, U-191); "Abrir detalhes" tem o ícone do painel lateral (U-071);
 * e a célula vazia não escreve travessão.
 */

import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  Banknote,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  HandCoins,
  Minus,
  PanelRightOpen,
  Search,
  Send,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useData, useIdsNaoConfirmados, useRun, useSession } from "@/dados/store";
import { useRecente } from "@/features/shell/recente";
import {
  changeTaskStatus,
  CP,
  CR,
  statusOptionRefusal,
} from "@n1/dominio/operations";
import {
  effectiveListConfig,
  isOverdue,
  isTerminalCategory,
  statusCategory,
  taskWriteRefusal,
} from "@n1/dominio/derive";
import {
  type FinanceFilters,
  type FinanceGroup,
  type FinanceProfile,
  type FinanceQuickAction,
  type NomesDosClientes,
  contasPorExtenso,
  ehDocumento,
  FILTROS_INICIAIS,
  fornecedorDaConta,
  GROUP_LABEL,
  GRUPOS_DE_HISTORICO,
  MOTIVO_DA_CONTA_ARQUIVADA,
  nascimentoNoGrupo,
  opcoesDeEmpresa,
  PAGINA_DE_CONTAS,
  pagoEm,
  quitacoesDaLista,
  textoDoCampo as textoDe,
  valorDaConta as valorDe,
} from "./lens";
import { fatiaDaPagina, naOrdemDoEstado, ordenarContas, primeiraDaProxima } from "./pagina-de-contas";
import { useContasAVista } from "./use-contas-a-vista";
import { PRIORITY_LABEL } from "@/features/shell/format";
import { BotaoDeMais, CompositorNoGrupo, SELETOR_DO_MAIS } from "@/features/estrutura/novo-no-grupo";
import { NO_TETO, type ColunasDaTabela } from "@/features/estrutura/tabela-de-tarefas";
import { TASK_PANEL_PARAM } from "@/features/estrutura/task-panel";
import { useFormat } from "@/features/shell/use-format";
import { PilulaDaConferencia } from "@/features/tarefa/painel-conferencia-do-resumo";
import {
  ActionMenu,
  ActorAvatar,
  BotaoDeIcone,
  BotaoLink,
  Button,
  Chip,
  ConfirmDialog,
  Divisor,
  EmptyState,
  Icone,
  limparMotivoDoDominio,
  Pilula,
  Select,
  StateSeal,
  TextoTruncado,
} from "@/features/shell/ui";
import type { LucideIcon } from "lucide-react";
import type { DataState } from "@n1/dominio/state";
import type { Priority, StatusDefinition, Task } from "@n1/dominio/types";

type Report = (
  result: { ok: boolean; error?: string },
  message: string,
) => void;

/* ───────────────────────────── Lente financeira ───────────────────────────── */

export {
  applyFinanceFilters,
  FILTROS_INICIAIS,
  financeProfileOf,
  GROUP_LABEL,
  type FinanceFilters,
  type FinanceGroup,
  type FinanceProfile,
  type NomesDosClientes,
} from "./lens";

/** Cor semântica do grupo — só em pílula, ponto e data, nunca na linha inteira. */
const GROUP_TOKEN: Record<FinanceGroup, string> = {
  autorizacao: "var(--acento)",
  aPagar: "var(--info)",
  vencidas: "var(--erro)",
  programadas: "var(--info)",
  pagas: "var(--sucesso)",
  negadas: "var(--aviso)",
  aReceber: "var(--info)",
  emCobranca: "var(--aviso)",
  saque: "var(--acento)",
  recebidas: "var(--sucesso)",
  descartadas: "var(--texto-4)",
  arquivadas: "var(--texto-4)",
};
const CARD_ICON: Record<FinanceGroup, LucideIcon> = {
  autorizacao: Clock,
  aPagar: Wallet,
  vencidas: AlertTriangle,
  programadas: Clock,
  pagas: CheckCircle2,
  negadas: AlertTriangle,
  aReceber: Wallet,
  emCobranca: Clock,
  saque: Wallet,
  recebidas: CheckCircle2,
  descartadas: Minus,
  arquivadas: Archive,
};

/**
 * As ações rápidas têm desenhos distintos (U-190): autorizar é o escudo, pagar é
 * a cédula; cobrar é o envio, receber é a mão com moedas. O visto e o visto no
 * círculo, lado a lado, só se distinguiam pela dica.
 */
const ICONE_DA_ACAO: Readonly<Record<string, LucideIcon>> = {
  [CP.status.aprovado]: ShieldCheck,
  [CP.status.pago]: Banknote,
  [CR.status.pendente]: Send,
  [CR.status.recebido]: HandCoins,
};

/**
 * A conta como as ações da linha a nomeiam: o título e, quando há, o vencimento.
 * Títulos se repetem todo mês (o aluguel da sala, a consultoria de março e a de
 * abril): só o título deixava várias linhas com a mesma ação (U-185).
 */
export function nomeDaContaNaLinha(task: Task, dataDoVencimento: string | undefined): string {
  return dataDoVencimento ? `${task.title}, vence ${dataDoVencimento}` : task.title;
}

/**
 * O nome da ação rápida DIZ DE QUEM ELA É (U-185): três mil linhas com
 * "Marcar como paga" não dizem em que conta se vai agir. Com o vencimento, entre
 * vírgulas quando a ação continua depois do nome ("Marcar Aluguel, vence
 * 05/12/2026, como paga").
 */
export function rotuloDaAcaoNaLinha(acao: FinanceQuickAction, task: Task, dataDoVencimento: string | undefined): string {
  const conta = nomeDaContaNaLinha(task, dataDoVencimento);
  const noMeio = dataDoVencimento ? `${conta},` : conta;
  switch (acao.statusId) {
    case CP.status.aprovado:
      return `Autorizar o pagamento de ${conta}`;
    case CP.status.pago:
      return `Marcar ${noMeio} como paga`;
    case CR.status.pendente:
      return `Iniciar a cobrança de ${conta}`;
    case CR.status.recebido:
      return `Marcar ${noMeio} como recebida`;
    default:
      return `${acao.label}: ${conta}`;
  }
}

/* ───────────────────────────── Indicadores ───────────────────────────── */

export function FinanceIndicators({
  state,
  profile,
  tasks,
  active,
  onPick,
}: {
  readonly state: DataState;
  readonly profile: FinanceProfile;
  /**
   * U-174 — as contas que a página já filtrou pela barra (busca, Empresa e período) e pelo painel, SEM o filtro
   * do cartão (o grupo): com uma Empresa escolhida, o cartão soma o que o grupo dela mostra na tabela, e escolher um
   * cartão não zera os outros. Antes a página entregava a Lista inteira, e os cartões refaziam a busca, a Empresa e
   * o período por um ponto de encontro com a barra (`filtros-da-barra.ts`, que saiu).
   */
  readonly tasks: readonly Task[];
  readonly active: FinanceGroup | "";
  readonly onPick: (grupo: FinanceGroup | "") => void;
}) {
  const fmt = useFormat();
  const now = new Date();
  const porGrupo = new Map<FinanceGroup, Task[]>();
  for (const t of tasks) {
    const g = profile.groupOf(state, t, now);
    const lista = porGrupo.get(g);
    if (lista) lista.push(t);
    else porGrupo.set(g, [t]);
  }
  const soma = (lista: readonly Task[]) => lista.reduce((s, t) => s + valorDe(t), 0);
  const inicioMes = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  // U-166: o "pago em" das contas quitadas sai de UMA passada pela Atividade
  // (antes, uma varredura inteira por conta paga: centenas de milissegundos por render).
  const quitadas = porGrupo.get(profile.settledGroup) ?? [];
  const quitacoes = quitadas.length > 0 ? quitacoesDaLista(state, profile.listId) : undefined;
  // Cada peça soma exatamente o grupo que o clique filtra — o número da peça
  // e o subtotal do grupo na tabela são o mesmo. A quantidade vem junto (U-196):
  // uma conta vencida sem valor não some do cartão.
  const cards = profile.cards.map((c) => {
    const doGrupo = porGrupo.get(c.grupo) ?? [];
    const nota =
      c.grupo === profile.settledGroup && doGrupo.length > 0
        ? `${fmt.money({ amount: soma(doGrupo.filter((t) => (pagoEm(state, t, quitacoes) ?? Number.NaN) >= inicioMes)), currency: "BRL" })} ${profile.labels.settledNota}`
        : c.grupo === "emCobranca" || c.grupo === "autorizacao"
          ? (() => {
              // Em cobrança (e, desde a terceira passada, em autorização bancária, r2-fin-2-03) com o vencimento
              // passado: a conta fica no grupo dela, a data da linha fica vermelha, e o cartão diz quantas são.
              const vencidas = doGrupo.filter((t) => isOverdue(state, t, now)).length;
              return vencidas > 0 ? fmt.contagem(vencidas, "vencida", "vencidas") : undefined;
            })()
          : undefined;
    return {
      grupo: c.grupo,
      label: c.label,
      quantas: doGrupo.length,
      valor: soma(doGrupo),
      ...(nota ? { nota } : {}),
      icon: CARD_ICON[c.grupo],
      cor: GROUP_TOKEN[c.grupo],
    };
  });
  return (
    <>
      <div className="grade-solta grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => {
          const ativo = active === c.grupo;
          return (
            <button
              key={c.grupo}
              type="button"
              onClick={() => onPick(ativo ? "" : c.grupo)}
              aria-pressed={ativo}
              // O nome dito inteiro, com as pausas: rótulo, quantas, quanto e a nota.
              aria-label={`${c.label}: ${contasPorExtenso(c.quantas)}, ${fmt.money({ amount: c.valor, currency: "BRL" })}${c.nota ? `, ${c.nota}` : ""}`}
              title={ativo ? "Tirar este filtro" : `Ver só “${c.label}”`}
              className="item-solto text-left"
              data-bloco="true"
              data-destacado={ativo ? "true" : undefined}
              data-atenuado={!ativo && c.quantas === 0 ? "true" : undefined}
            >
              {/* O rótulo e a quantidade; o valor; e, quando há, a nota. Os quatro alinham pelo topo (U-213). */}
              <span className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="app-coluna truncate">{c.label}</span>
                  <span className="app-meta app-numero shrink-0">{contasPorExtenso(c.quantas)}</span>
                </span>
                <Icone de={c.icon} tamanho="xs" style={{ color: c.cor }} />
              </span>
              <span className="mt-1 flex min-w-0 items-baseline gap-2">
                <span
                  className="ed-subtitulo app-numero shrink-0"
                  style={{
                    color: c.quantas === 0 ? "var(--texto-4)" : "var(--texto)",
                  }}
                >
                  {fmt.money({ amount: c.valor, currency: "BRL" })}
                </span>
              </span>
              {/* Terceira passada · P3-4 (r2-fin-1-03): a nota mora em linha própria, embaixo do valor, inteira. Ao lado
                  dele, num cartão de uns 260 px, "R$ 252.561,60 neste mês" cortava em "R$ 252..." (valor em reais nunca
                  corta) e o inteiro ficava só no `title`. O cartão é bloco alinhado pelo topo (U-213): o rótulo e o valor
                  ficam na mesma altura nos quatro, e a grade estica os quatro à altura do maior. O `aria-label` do
                  cartão já leva a nota. */}
              {c.nota ? <span className="app-meta app-numero mt-0.5 block [overflow-wrap:anywhere]">{c.nota}</span> : null}
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ───────────────────────────── Barra ───────────────────────────── */

/**
 * O conteúdo da `BarraDeFiltros` da Lista financeira: busca, filtros, os dois
 * seletores e as ações de lote. Quem a hospeda põe a barra; aqui só o miolo.
 */
export function FinanceToolbar({
  profile,
  filters,
  onFilters,
  onOpenFilters,
  filtrosAvancados,
  fim,
  filtrosAbertos,
  idDoPainelDeFiltros,
}: {
  readonly profile: FinanceProfile;
  readonly filters: FinanceFilters;
  readonly onFilters: (next: FinanceFilters) => void;
  readonly onOpenFilters: () => void;
  readonly filtrosAvancados: number;
  /** O encaixe do fim da barra: a página põe o `BotaoDeSelecao` (a seleção em lote é uma peça só). */
  readonly fim?: ReactNode;
  /** O painel dos filtros (o da página, que flutua sobre a tabela) está aberto: o «Filtros» diz isso. */
  readonly filtrosAbertos?: boolean;
  /** O id do painel dos filtros: o «Filtros» aponta para ele (`aria-controls`). */
  readonly idDoPainelDeFiltros?: string;
}) {
  const state = useData((data) => data);
  const empresas = opcoesDeEmpresa(state);
  const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (filters.texto.trim())
    chips.push({
      key: "texto",
      label: `Busca: ${filters.texto.trim()}`,
      onRemove: () => onFilters({ ...filters, texto: "" }),
    });
  if (filters.empresa)
    chips.push({
      key: "empresa",
      label: `Empresa: ${filters.empresa}`,
      onRemove: () => onFilters({ ...filters, empresa: "" }),
    });
  if (filters.periodo !== "todos")
    chips.push({
      key: "periodo",
      label:
        filters.periodo === "mes"
          ? "Este mês"
          : filters.periodo === "30dias"
            ? "Próximos 30 dias"
            : "Só vencidas",
      onRemove: () => onFilters({ ...filters, periodo: "todos" }),
    });
  if (filters.grupo)
    chips.push({
      key: "grupo",
      label: GROUP_LABEL[filters.grupo],
      onRemove: () => onFilters({ ...filters, grupo: "" }),
    });

  return (
    <>
      <span className="relative min-w-56 flex-1">
        <Icone
          de={Search}
          tamanho="xs"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
          style={{ color: "var(--texto-4)" }}
        />
        <label htmlFor="busca-contas" className="sr-only">
          {profile.labels.buscar}
        </label>
        <input
          id="busca-contas"
          type="search"
          value={filters.texto}
          onChange={(event) =>
            onFilters({ ...filters, texto: event.target.value })
          }
          placeholder={profile.labels.buscar}
          className="campo pl-9"
          style={{ height: "var(--controle-h-sm)" }}
        />
      </span>
      {/* Fechamento · Frente C: o «Filtros» da lente é o da barra das Visualizações (`view-bar.tsx`): aberto, diz
          «Ocultar filtros» (e `aria-expanded`), e o Esc em camadas do painel o fecha e devolve o foco a ele. */}
      <Button
        size="sm"
        onClick={onOpenFilters}
        icon={<Icone de={Filter} tamanho="xs" />}
        {...(filtrosAbertos !== undefined ? { "aria-expanded": filtrosAbertos } : {})}
        {...(idDoPainelDeFiltros ? { "aria-controls": idDoPainelDeFiltros } : {})}
      >
        {filtrosAbertos ? "Ocultar filtros" : `Filtros${filtrosAvancados > 0 ? ` (${filtrosAvancados})` : ""}`}
      </Button>
      <span className="w-52">
        <label htmlFor="filtro-empresa" className="sr-only">
          Empresa
        </label>
        {/* "Todas as Empresas" é uma opção de verdade (U-179): aparece como valor, em cor normal, e volta a todas sem "limpar". */}
        <Select
          id="filtro-empresa"
          size="sm"
          value={filters.empresa}
          onChange={(empresa) => onFilters({ ...filters, empresa })}
          placeholder="Todas as Empresas"
          options={[{ value: "", label: "Todas as Empresas" }, ...empresas.map((e) => ({ value: e, label: e }))]}
        />
      </span>
      <span className="w-44">
        <label htmlFor="filtro-periodo" className="sr-only">
          Período
        </label>
        {/* "Só vencidas" saiu daqui (U-193): é o cartão Vencidas, um clique só, com o mesmo recorte. */}
        <Select
          id="filtro-periodo"
          size="sm"
          value={filters.periodo}
          onChange={(periodo) =>
            onFilters({
              ...filters,
              periodo: periodo as FinanceFilters["periodo"],
            })
          }
          options={[
            { value: "todos", label: "Todo o período" },
            { value: "mes", label: "Este mês" },
            { value: "30dias", label: "Próximos 30 dias" },
          ]}
        />
      </span>
      <Divisor vertical className="mx-1" />
      {fim}
      {/* Um link, não um menu de um item só (U-192): leva direto às Automações. */}
      <BotaoLink href="/ia/personalizar/automacao" size="sm" variant="ghost" icon={<Icone de={Zap} tamanho="xs" />}>
        Automações
      </BotaoLink>
      {chips.length > 0 ? (
        <span className="flex basis-full flex-wrap items-center gap-1.5 pb-2">
          <span className="app-meta">Filtros aplicados:</span>
          {chips.map((c) => (
            <Chip key={c.key} onRemove={c.onRemove}>
              {c.label}
            </Chip>
          ))}
          <button
            type="button"
            onClick={() => onFilters(FILTROS_INICIAIS)}
            className="app-meta underline transition-colors hover:text-[var(--texto)]"
          >
            Limpar todos
          </button>
        </span>
      ) : null}
    </>
  );
}

/* ───────────────────────────── Tabela ───────────────────────────── */

const PRIORITY_ICON: Record<
  Priority,
  { readonly icone: LucideIcon; readonly cor: string }
> = {
  urgente: { icone: AlertTriangle, cor: "var(--erro)" },
  alta: { icone: ArrowUp, cor: "var(--aviso)" },
  normal: { icone: Minus, cor: "var(--texto-4)" },
  baixa: { icone: ArrowDown, cor: "var(--texto-4)" },
  semPrioridade: { icone: Minus, cor: "var(--texto-4)" },
};

export function StatusBadge({
  definition,
  grupo,
  corta = false,
}: {
  readonly definition: StatusDefinition | undefined;
  readonly grupo: FinanceGroup;
  /**
   * Terceira passada · P3-4 (U-007): a pílula encolhe com a célula e o nome corta, com o inteiro na dica (a tabela,
   * onde a coluna tem teto nos contêineres estreitos). Sem isto, o nome fica sempre inteiro (os cartões do celular).
   */
  readonly corta?: boolean;
}) {
  // Sem a Definição (um Status que a Lista não conhece mais), a pílula não escreve travessão: diz "Sem Status", com a
  // maiúscula do valor sozinho, como o `StatusPicker`, a tabela das Listas e a Tarefa pública (Frente D, portão).
  const nome = definition?.name ?? "Sem Status";
  if (corta) {
    return (
      <Pilula cor={GROUP_TOKEN[grupo]} className="min-w-0 max-w-full">
        {/* A entrelinha da letra pequena: com a `line-height: 1` da pílula o corte comeria acento e cedilha. */}
        <TextoTruncado style={{ lineHeight: "var(--app-xs-lh)" }}>{nome}</TextoTruncado>
      </Pilula>
    );
  }
  return (
    <Pilula cor={GROUP_TOKEN[grupo]} className="whitespace-nowrap">
      {nome}
    </Pilula>
  );
}

/** A célula vazia (segunda passada): nada à vista, o travessão era ruído em toda linha, e a frase para o leitor de tela. */
function Vazio({ texto }: { readonly texto: string }) {
  return <span className="sr-only">{texto}</span>;
}

/**
 * A outra ponta da conta na tabela. Em Contas a pagar, o fornecedor de verdade
 * (Pessoa ou Nome do fornecedor) com o CNPJ ou CPF embaixo (U-168); o número
 * nunca é cortado (U-173), o nome corta com o texto inteiro no `title`.
 */
function Contraparte({
  state,
  profile,
  task,
  nomes,
}: {
  readonly state: DataState;
  readonly profile: FinanceProfile;
  readonly task: Task;
  readonly nomes: NomesDosClientes;
}) {
  // Terceira passada · P3-4 (U-007): o nome fica no teto da coluna (corta nela, com o inteiro no `title`, em vez de
  // alargar a tabela até 24ch); o documento continua fora do teto, inteiro, e é ele que segura a largura dela.
  if (profile.kind === "pagar") {
    const { nome, documento } = fornecedorDaConta(state, task);
    if (!nome && !documento) return <Vazio texto="Sem fornecedor" />;
    return (
      <span className="block min-w-0">
        {nome ? (
          <span className={NO_TETO}>
            <span className="block truncate" title={nome}>
              {nome}
            </span>
          </span>
        ) : null}
        {documento ? (
          <span className={nome ? "app-meta app-numero block whitespace-nowrap" : "app-numero block whitespace-nowrap"}>{documento}</span>
        ) : null}
      </span>
    );
  }
  const texto = profile.counterpart(state, task, nomes);
  // A conta sem cliente (a lente devolve o texto vazio): a célula fica vazia para os olhos.
  if (texto === "") return <Vazio texto="Sem cliente" />;
  if (ehDocumento(texto)) return <span className="app-numero whitespace-nowrap">{texto}</span>;
  return (
    <span className={NO_TETO}>
      <span className="block truncate" title={texto}>
        {texto}
      </span>
    </span>
  );
}

/* ─────────────────────── as colunas e as larguras (terceira passada · P3-4) ─────────────────────── */

/**
 * U-007: a tabela da lente no molde da tabela das Listas (`tabela-de-tarefas.tsx`, segunda passada G2). Era a única
 * tabela de Lista fora da conta: o título só tinha `max-w-[22ch]`, que o layout automático ignora, e o botão dele media
 * o título inteiro na largura mínima da coluna; em 1366 (contêiner de 1054 px) as colunas somavam 1083 px, e em 1536
 * (com a Empresa) 1368 px em 1184: o ⋯ de cada conta ficava fora da janela, também para o foco. Agora, como lá:
 *
 * - layout AUTOMÁTICO, a largura do cabeçalho (a escala `w-*` do tema) é o MÍNIMO de cada coluna e o conteúdo do título
 *   fica fora da medida (`NO_TETO`): ele fica com o que as outras deixam e corta, com o inteiro no `title`;
 * - o degrau de cada coluna é o da conta (`degrausDasColunas`, `sobraDoTituloNasColunas`, conferida em
 *   `lente-larguras.test.ts`): no menor contêiner de cada degrau, e em 42rem, o título fica com 16rem ou mais;
 * - o Status tem teto de 7rem abaixo de 58rem (o nome longo corta, com o inteiro na dica) e, dali em diante, 12rem, e a
 *   coluna cresce com o nome: o teto se desfaz (`@min-[58rem]:w-auto`), e "em autorização bancária" fica inteiro.
 *   Revisão do P3-4: o teto ia até `@5xl`, e em 1280 com o menu aberto (contêiner de uns 60 a 62rem) o nome cortava em
 *   toda linha. A partir de 58rem o Fornecedor e o Status inteiro cabem juntos (o título fica com 16,25rem em 58); em
 *   56rem, não (14,25rem), e por isso o degrau é arbitrário, como os de 82 e 88rem;
 * - o Fornecedor (ou o Cliente) entra em `@4xl` (era `@3xl`, onde o título ficava com 11rem), com o nome no teto e o
 *   documento inteiro embaixo (U-173); a Empresa, no teto, continua em `@6xl`;
 * - as ações rápidas (e a largura delas) continuam a partir de `@5xl`; o Responsável sai de `@5xl` para 82rem e a
 *   Prioridade de `@7xl` para 88rem: com eles nos degraus de antes, o título ficava abaixo de 16rem (ou a tabela
 *   passava do contêiner).
 *
 * As larguras cabem o conteúdo no degrau de base da letra (a data dd/mm/aaaa, o valor em centenas de milhares, o
 * documento, três botões de 24 px e o ⋯), pela conta das medidas que a G2 fez no Chrome; a medida desta tabela no
 * navegador fica para a r3.
 */
export const COLUNAS_DA_LENTE = {
  selecao: { desde: 0, larguras: [[0, 2]], visivel: "", largura: "w-8" },
  contraparte: { desde: 56, larguras: [[0, 11]], visivel: "hidden @4xl:table-cell", largura: "w-44" },
  empresa: { desde: 72, larguras: [[0, 8]], visivel: "hidden @6xl:table-cell", largura: "w-32" },
  vencimento: { desde: 0, larguras: [[0, 6.5]], visivel: "", largura: "w-26" },
  valor: { desde: 0, larguras: [[0, 7.5]], visivel: "", largura: "w-30" },
  prioridade: { desde: 88, larguras: [[0, 6]], visivel: "hidden @min-[88rem]:table-cell", largura: "w-24" },
  responsavel: { desde: 82, larguras: [[0, 11]], visivel: "hidden @min-[82rem]:table-cell", largura: "w-44" },
  status: { desde: 0, larguras: [[0, 7], [58, 12]], visivel: "", largura: "w-28 @min-[58rem]:w-48" },
  acoes: { desde: 0, larguras: [[0, 2.75], [64, 7.5]], visivel: "", largura: "w-11 @5xl:w-30" },
} as const satisfies ColunasDaTabela;

/** Uma coluna da lente pela chave: a classe do cabeçalho (o degrau e a largura mínima). */
type ColunaDaLente = keyof typeof COLUNAS_DA_LENTE;
const cabecalhoDaLente = (chave: ColunaDaLente, extra = "") => `app-coluna ${extra} ${COLUNAS_DA_LENTE[chave].visivel} ${COLUNAS_DA_LENTE[chave].largura}`;

/**
 * U-007: as ações rápidas da linha saem do Tab. Cada conta custava cinco paradas (o título, "Abrir detalhes", as duas
 * ações e o ⋯), e as três do meio estão no ⋯ da mesma linha, que é o caminho do teclado. Elas seguem no hover, no foco
 * da linha e no leitor de tela, com o nome e o motivo. Por uma ref de função, e não por uma prop nova do `BotaoDeIcone`
 * (`design/dica.tsx` é de outro pacote nesta passada; a variante de botão dele já repassa a `ref`); a função é do módulo,
 * estável, então o React só a chama ao montar e ao desmontar o botão.
 */
function foraDoTab(botao: HTMLButtonElement | null): void {
  if (botao) botao.tabIndex = -1;
}

export function FinanceTable({
  state,
  profile,
  tasks,
  nomes,
  definitions,
  selected,
  onToggle,
  onToggleMany,
  selecionando,
  grupoFiltrado,
  openTask,
  report,
  onCreateInGroup,
  criacaoRecusada,
  seletorDeTipo,
}: {
  readonly state: DataState;
  readonly profile: FinanceProfile;
  readonly tasks: readonly Task[];
  /** `id do cliente → nome` (`useNomesDosClientes`): a página lê uma vez para a Lista inteira, então filtrar não refaz a chamada. */
  readonly nomes: NomesDosClientes;
  readonly definitions: readonly StatusDefinition[];
  readonly selected: ReadonlySet<string>;
  readonly onToggle: (taskId: string) => void;
  readonly onToggleMany: (ids: readonly string[], on: boolean) => void;
  readonly selecionando: boolean;
  /** O grupo escolhido no filtro aparece mesmo vazio (e aberto): é a resposta à pergunta. */
  readonly grupoFiltrado: FinanceGroup | "";
  readonly openTask: (taskId: string) => void;
  readonly report: Report;
  /** O "+" do grupo: a conta nasce no Status daquele grupo. */
  readonly onCreateInGroup?: (title: string, statusId?: string, taskTypeId?: string) => boolean;
  readonly criacaoRecusada?: string;
  /** O seletor de Tipo do compositor; `null` quando a Lista enxerga um Tipo só. */
  readonly seletorDeTipo?: (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => ReactNode;
}) {
  const fmt = useFormat();
  const run = useRun();
  // A conta que acabou de nascer ou mudar acende (`data-recente`); a criada
  // pelo compositor inline já entra acesa, sem cascata.
  const recente = useRecente();
  const router = useRouter();
  const query = useSearchParams();
  // D-15: a Conta que o servidor ainda não confirmou não tem página; o `router.push`
  // direto abaixo não passa pela guarda de âncoras (dados/guarda-de-navegacao.ts).
  const naoConfirmados = useIdsNaoConfirmados();
  const [acao1, acao2] = profile.quickActions;
  const { memberId } = useSession();
  const now = useMemo(() => new Date(), []);
  /** O que a pessoa escolheu abrir (`true`) ou recolher (`false`); sem escolha, vale o padrão do grupo. */
  const [escolhaDoGrupo, setEscolhaDoGrupo] = useState<ReadonlyMap<FinanceGroup, boolean>>(new Map());
  /** Quantas linhas cada grupo desenha: uma página, e mais uma a cada "Mostrar mais". */
  const [limites, setLimites] = useState<ReadonlyMap<FinanceGroup, number>>(new Map());
  const [confirmando, setConfirmando] = useState<{
    taskId: string;
    statusId: string;
    label: string;
    /** Um Status da seção "Mudar Status" do ⋯: a pergunta diz de qual conta e para qual Status, como na tabela das Listas. */
    status?: string;
  } | null>(null);
  /** O botão do título de cada conta desenhada: o foco volta para ele quando o popup dela fecha. */
  const titulos = useRef(new Map<string, HTMLButtonElement>());
  /** O corpo de cada grupo: o "+" dele recebe o foco quando o compositor é cancelado. */
  const corpos = useRef(new Map<FinanceGroup, HTMLTableSectionElement>());
  const tabela = useRef<HTMLTableElement>(null);
  /** A conta que o "Mostrar mais" acabou de trazer: o foco vai para ela (na última página, o botão some). */
  const focarDepois = useRef<string | null>(null);
  useEffect(() => {
    const id = focarDepois.current;
    if (id === null) return;
    focarDepois.current = null;
    titulos.current.get(id)?.focus();
  });

  /*
   * U-206 — o popup fechou: o foco volta à conta que estava aberta, nunca ao
   * <body> (o "Abrir detalhes" que abriu some com o hover) nem à linha de outra
   * conta (a última focada antes de abrir pelo endereço). A conta aberta fica à
   * vista mesmo além da página (`useContasAVista`); num grupo recolhido, o foco
   * vai ao cabeçalho do grupo dela. Se a pessoa já levou o foco para fora da
   * tabela (a barra, o menu), ele fica onde ela pôs.
   */
  const aberta = query.get(TASK_PANEL_PARAM);
  const abertaAntes = useRef(aberta);
  useEffect(() => {
    const antes = abertaAntes.current;
    abertaAntes.current = aberta;
    if (!antes || aberta) return;
    const daConta = tasks.find((t) => t.id === antes);
    const alvo =
      titulos.current.get(antes) ??
      (daConta ? corpos.current.get(profile.groupOf(state, daConta, now))?.querySelector<HTMLElement>("button[aria-expanded]") : null);
    if (!alvo) return;
    const ativo = document.activeElement;
    const naLinhaDoAlvo = alvo.closest("tr")?.contains(ativo) ?? false;
    const perdido = ativo === null || ativo === document.body;
    const emOutraConta = !naLinhaDoAlvo && ativo !== null && (tabela.current?.contains(ativo) ?? false);
    if (perdido || emOutraConta) alvo.focus();
  }, [aberta, tasks, profile, state, now]);

  // O botão de onde a conta é aberta continua visível e focado: o "Abrir detalhes" só aparece no hover.
  const abrirConta = (taskId: string) => {
    titulos.current.get(taskId)?.focus({ preventScroll: true });
    openTask(taskId);
  };

  /* Um grupo de histórico grande nasce recolhido (U-166); "Arquivadas", sempre.
     O grupo que o cartão escolheu nasce aberto: é a resposta à pergunta. */
  const recolhidoPorPadrao = (grupo: FinanceGroup, quantas: number) =>
    grupo !== grupoFiltrado && (grupo === "arquivadas" || (GRUPOS_DE_HISTORICO.has(grupo) && quantas > PAGINA_DE_CONTAS));
  const fechadoDe = (grupo: FinanceGroup, quantas: number) => {
    const escolha = escolhaDoGrupo.get(grupo);
    return escolha === undefined ? recolhidoPorPadrao(grupo, quantas) : !escolha;
  };
  const alternar = (grupo: FinanceGroup, quantas: number) => {
    const abrir = fechadoDe(grupo, quantas);
    setEscolhaDoGrupo((atual) => new Map(atual).set(grupo, abrir));
  };
  const limiteDe = (grupo: FinanceGroup) => limites.get(grupo) ?? PAGINA_DE_CONTAS;
  /** A conta recém-criada, a não confirmada e a aberta: à vista mesmo além da página, no topo do grupo. */
  const aVista = useContasAVista(tasks);
  /** "Mostrar mais": uma página a mais, e o foco na primeira conta que chegou. */
  const mostrarMais = (grupo: FinanceGroup, ordenados: readonly Task[]) => {
    const limite = limiteDe(grupo);
    focarDepois.current = primeiraDaProxima(ordenados, limite, aVista, PAGINA_DE_CONTAS)?.id ?? null;
    setLimites((atual) => new Map(atual).set(grupo, limite + PAGINA_DE_CONTAS));
  };

  const [criandoEm, setCriandoEm] = useState<FinanceGroup | null>(null);
  // Uma passada só: cada conta cai no seu grupo.
  const porGrupo = new Map<FinanceGroup, Task[]>();
  for (const t of tasks) {
    const g = profile.groupOf(state, t, now);
    const lista = porGrupo.get(g);
    if (lista) lista.push(t);
    else porGrupo.set(g, [t]);
  }
  // Um grupo sem conta não aparece — a não ser que o filtro tenha escolhido
  // exatamente esse grupo (aí o vazio, e o "+" dele, são a resposta), ou que
  // o compositor esteja aberto nele.
  const grupos = profile.groups
    .map((g) => ({ grupo: g, itens: porGrupo.get(g) ?? [] }))
    .filter((g) => g.itens.length > 0 || g.grupo === grupoFiltrado || g.grupo === criandoEm);
  /*
   * A ordem antes do corte (PADRÕES §15): a da Visualização, quando ela ordena;
   * senão, a da lente (abertas por vencimento, histórico do mais recente para o
   * mais antigo). Só o grupo aberto se ordena, e o índice das quitações sai uma
   * vez por render, só se um grupo de histórico estiver aberto.
   */
  const ordemDaVisualizacao = !naOrdemDoEstado(state, tasks);
  const historicoAberto = grupos.some((g) => GRUPOS_DE_HISTORICO.has(g.grupo) && g.itens.length > 1 && !fechadoDe(g.grupo, g.itens.length));
  const quitacoes = !ordemDaVisualizacao && historicoAberto ? quitacoesDaLista(state, profile.listId) : undefined;
  const ordenar = (grupo: FinanceGroup, itens: readonly Task[]): readonly Task[] =>
    ordemDaVisualizacao || itens.length < 2 ? itens : ordenarContas(state, itens, GRUPOS_DE_HISTORICO.has(grupo), quitacoes);
  // O "+" de um grupo que não recebe conta nova (vencidas, pagas…) não fica
  // mudo: diz o motivo e abre o compositor no grupo onde a conta nasce.
  const berco = profile.groups.find((g) => nascimentoNoGrupo(profile, g).recusa === undefined);
  const redirecionarCriacao = (motivo: string) => {
    if (berco && onCreateInGroup && criacaoRecusada === undefined) {
      setCriandoEm(berco);
      report({ ok: true }, `${motivo} O campo de criação abriu em ${GROUP_LABEL[berco]}.`);
    } else {
      report({ ok: false, error: motivo }, "");
    }
  };
  const statusDe = (id: string) => definitions.find((d) => d.id === id);
  const mover = (task: Task, statusId: string, label: string) => {
    const r = run((data, me) => changeTaskStatus(data, me, task.id, statusId));
    report(r, `“${task.title}”: ${label}.`);
  };
  const aConfirmar = confirmando
    ? tasks.find((t) => t.id === confirmando.taskId)
    : undefined;

  // ARMADILHA: sem wrapper com `overflow-x: auto` — ele viraria contêiner de
  // rolagem nos dois eixos e o `thead` fixo deixaria de grudar. Quem rola é o
  // corpo da tela; as colunas menos úteis somem por degrau de largura.
  // O diálogo fica FORA do `@container` (Lei 2): `container-type` faz do
  // invólucro o bloco de contenção de um `fixed`, e o diálogo ficaria preso nele.
  return (
    <>
      <ConfirmDialog
        open={confirmando !== null}
        title={
          confirmando?.status !== undefined
            ? `Mudar o Status de “${aConfirmar?.title ?? ""}” para “${confirmando.status}”?`
            : `${confirmando?.label ?? ""}: “${aConfirmar?.title ?? ""}”?`
        }
        description={`${fmt.money({ amount: aConfirmar ? valorDe(aConfirmar) : 0, currency: "BRL" })} · ${aConfirmar?.dueDate ? `vence ${fmt.taskDate(aConfirmar.dueDate)}` : "sem vencimento"}. A mudança de Status passa pelas regras da Lista e fica na Atividade.`}
        confirmLabel={confirmando?.label ?? "Confirmar"}
        onConfirm={() => {
          if (confirmando && aConfirmar)
            mover(
              aConfirmar,
              confirmando.statusId,
              confirmando.label.toLocaleLowerCase("pt-BR"),
            );
          setConfirmando(null);
        }}
        onCancel={() => setConfirmando(null)}
      />
      <div className="@container">
      {/* U-007 (terceira passada · P3-4): layout automático, as larguras mínimas no cabeçalho e o título no teto, pela
          conta de `COLUNAS_DA_LENTE`. */}
      <table ref={tabela} className="tabela">
        <thead>
          <tr>
            <th className={cabecalhoDaLente("selecao")} data-vazia="true" style={{ paddingInline: "var(--e-2)" }}>
              {selecionando ? (
                <span className="sr-only">Selecionar</span>
              ) : null}
            </th>
            <th className="app-coluna">Conta</th>
            <th className={cabecalhoDaLente("contraparte")}>{profile.labels.contraparte}</th>
            <th className={cabecalhoDaLente("empresa")}>Empresa</th>
            <th className={cabecalhoDaLente("vencimento")}>Vencimento</th>
            <th className={cabecalhoDaLente("valor", "text-right")}>Valor</th>
            <th className={cabecalhoDaLente("prioridade")}>Prioridade</th>
            <th className={cabecalhoDaLente("responsavel")}>Responsável</th>
            <th className={cabecalhoDaLente("status")}>Status</th>
            <th className={cabecalhoDaLente("acoes")} data-vazia="true">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        {grupos.map(({ grupo, itens }) => {
          const fechado = fechadoDe(grupo, itens.length);
          const limite = limiteDe(grupo);
          const ordenados = fechado ? itens : ordenar(grupo, itens);
          const fatia = fechado ? undefined : fatiaDaPagina(ordenados, limite, aVista, PAGINA_DE_CONTAS);
          const visiveis = fatia?.visiveis ?? [];
          const subtotal = itens.reduce((s, t) => s + valorDe(t), 0);
          const cor = GROUP_TOKEN[grupo];
          const todos =
            itens.length > 0 && itens.every((t) => selected.has(t.id));
          return (
            <tbody
              key={grupo}
              ref={(no) => {
                if (no) corpos.current.set(grupo, no);
                else corpos.current.delete(grupo);
              }}
            >
              <tr data-faixa="true">
                <td colSpan={10}>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => alternar(grupo, itens.length)}
                      aria-expanded={!fechado}
                      className="app-md inline-flex items-center gap-1.5 rounded-[var(--r-controle)] px-1 py-0.5 transition-colors hover:bg-[var(--superficie-2)]"
                      style={{ color: "var(--texto)" }}
                    >
                      <Icone
                        de={fechado ? ChevronRight : ChevronDown}
                        tamanho="xs"
                        style={{ color: "var(--texto-3)" }}
                      />
                      <Pilula cor={cor}>{GROUP_LABEL[grupo]}</Pilula>
                    </button>
                    <span className="app-meta app-numero">{fmt.number(itens.length)}</span>
                    {(() => {
                      const berco = nascimentoNoGrupo(profile, grupo);
                      // `criacaoRecusada` é a recusa do domínio que a página lê (`listWriteRefusal`): sai sem o código da regra (U-064).
                      const recusa = limparMotivoDoDominio(criacaoRecusada);
                      const motivo = !onCreateInGroup
                        ? (recusa ?? "Esta Lista não recebe contas novas.")
                        : (recusa ?? berco.recusa);
                      return (
                        <BotaoDeMais
                          rotulo={GROUP_LABEL[grupo]}
                          oQue="Nova conta"
                          aberto={criandoEm === grupo}
                          onClick={() => setCriandoEm((atual) => (atual === grupo ? null : grupo))}
                          onBloqueado={redirecionarCriacao}
                          {...(motivo ? { motivo } : {})}
                        />
                      );
                    })()}
                    <span
                      className="app-sm app-numero"
                      style={{ color: "var(--texto-1)" }}
                    >
                      {fmt.money({ amount: subtotal, currency: "BRL" })}
                    </span>
                    {fechado && itens.length > 0 ? (
                      <span className="app-meta">recolhido</span>
                    ) : null}
                    <span className="flex-1" />
                    {selecionando && itens.length > 0 ? (
                      <label className="app-meta flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={todos}
                          onChange={(e) =>
                            onToggleMany(
                              itens.map((t) => t.id),
                              e.target.checked,
                            )
                          }
                          className="accent-[var(--acento)]"
                          style={{
                            width: "var(--caixa-tam)",
                            height: "var(--caixa-tam)",
                          }}
                        />
                        {/* O rótulo do marcador começa com maiúscula, como o da tabela das Listas (Frente D, portão). */}
                        Todas do grupo
                      </label>
                    ) : null}
                    <ActionMenu
                      label={`Ações do grupo ${GROUP_LABEL[grupo]}`}
                      items={[
                        {
                          label: fechado ? "Expandir" : "Recolher",
                          onSelect: () => alternar(grupo, itens.length),
                        },
                        {
                          label: itens.length > 1 ? `Selecionar as ${fmt.number(itens.length)} do grupo` : "Selecionar todas do grupo",
                          onSelect: () =>
                            onToggleMany(
                              itens.map((t) => t.id),
                              true,
                            ),
                          ...(selecionando
                            ? {}
                            : {
                                disabledReason:
                                  "Entre em “Selecionar várias” primeiro.",
                              }),
                        },
                      ]}
                    />
                  </div>
                </td>
              </tr>
              {criandoEm === grupo && onCreateInGroup ? (
                <tr data-faixa="true">
                  <td colSpan={10}>
                    <CompositorNoGrupo
                      placeholder={`${profile.labels.novaPlaceholder} em “${GROUP_LABEL[grupo]}”`}
                      onCreate={(title, taskTypeId) => onCreateInGroup(title, nascimentoNoGrupo(profile, grupo).statusId, taskTypeId)}
                      onCancel={() => {
                        // U-191 — desistir devolve o foco ao "+" do grupo, não ao <body> (achado pelo atributo, não pelo nome).
                        corpos.current.get(grupo)?.querySelector<HTMLButtonElement>(SELETOR_DO_MAIS)?.focus();
                        setCriandoEm(null);
                      }}
                      seletor={seletorDeTipo}
                      motivoSemTitulo="Escreva o nome da conta."
                    />
                  </td>
                </tr>
              ) : null}
              {/* Teto de desenho por grupo (D-18-12 e U-166): `PAGINA_DE_CONTAS` linhas por vez (menos que o teto de 200 do dono), com "Mostrar mais".
                  Subtotal, contagem e seleção do grupo seguem sobre `itens`. */}
              {fechado ? null : itens.length === 0 ? (
                <tr data-faixa="true">
                  <td colSpan={10} className="app-meta">
                    Nenhuma conta em{" "}
                    {GROUP_LABEL[grupo].toLocaleLowerCase("pt-BR")}.
                  </td>
                </tr>
              ) : (
                visiveis.map((task) => {
                  const definition = statusDe(task.statusId);
                  const ativa = task.lifecycle === "ativo";
                  const terminal = isTerminalCategory(statusCategory(state, task));
                  // Vermelho é toda data passada de conta não quitada, inclusive em cobrança (U-196).
                  const vencida = ativa && !terminal && isOverdue(state, task, now);
                  const proxima =
                    !vencida &&
                    ativa &&
                    task.dueDate !== undefined &&
                    !terminal &&
                    Date.parse(
                      task.dueDate.form === "civilDay"
                        ? `${task.dueDate.value}T23:59:59`
                        : task.dueDate.value,
                    ) -
                      now.getTime() <
                      3 * 86_400_000;
                  const responsavel = task.assignees.find(
                    (a) => a.kind === "member",
                  );
                  const membro = responsavel
                    ? state.members.find((m) => m.id === responsavel.id)
                    : undefined;
                  const escreve =
                    taskWriteRefusal(state, memberId, task.id) === undefined;
                  // A recusa de `statusOptionRefusal` vem pronta do domínio: sai sem o código da regra (U-064).
                  const motivoDe = (acao: FinanceQuickAction) =>
                    !ativa
                      ? MOTIVO_DA_CONTA_ARQUIVADA
                      : !escreve
                        ? "Você não altera esta conta."
                        : (acao.notApplicable(task) ??
                          limparMotivoDoDominio(
                            statusOptionRefusal(
                              state,
                              memberId,
                              task,
                              acao.statusId,
                            ),
                          ));
                  const podeAutorizar = motivoDe(acao1);
                  const podePagar = motivoDe(acao2);
                  /*
                    Fechamento · Frente C (U-195, como na tabela das Listas): a ação rápida que leva ao Status em que a
                    conta JÁ está ("Já está paga.", "Já foi recebida.", "Já está em cobrança.") não ocupa a linha nem o
                    Tab, e o ⋯ também não a repete desligada: o Status da linha já diz isso. Na conta em Status FINAL
                    (paga, recebida, negada, descartada), também some a que não se aplica a ela ("Autorizar pagamento"
                    na paga, "Iniciar cobrança" na recebida): desligada para sempre, ela repetia o motivo em cada linha
                    do grupo. Mudar o Status continua no ⋯ ("Mudar Status"). A que fica de fora só pela permissão ou
                    pelo arquivamento segue à vista, desligada e dizendo por quê.
                  */
                  const mostraAcao = (acao: FinanceQuickAction) =>
                    acao.statusId !== task.statusId && !(terminal && acao.notApplicable(task) !== undefined);
                  const mostraAcao1 = mostraAcao(acao1);
                  const mostraAcao2 = mostraAcao(acao2);
                  const selecionada = selected.has(task.id);
                  const prioridade = PRIORITY_ICON[task.priority];
                  const empresa = textoDe(task, CP.fields.empresa);
                  // O nome que as ações da linha dizem: o título e o vencimento (títulos se repetem todo mês, U-185).
                  const vence = task.dueDate ? fmt.taskDate(task.dueDate) : undefined;
                  const conta = nomeDaContaNaLinha(task, vence);
                  return (
                    <tr
                      key={task.id}
                      data-recente={task.id === recente ? "true" : undefined}
                      className="group cursor-pointer"
                      data-selecionada={selecionada ? "true" : undefined}
                      // A linha inteira abre a conta — não só o nome. Um clique
                      // que nasce num controle (caixa, ação rápida, menu, link)
                      // é dele, e não abre nada.
                      onClick={(event) => {
                        const alvo = event.target as HTMLElement;
                        if (alvo.closest("button, a, input, select, textarea, [role=menu], [role=listbox]")) return;
                        abrirConta(task.id);
                      }}
                    >
                      <td style={{ paddingInline: "var(--e-2)" }}>
                        {selecionando ? (
                          <input
                            type="checkbox"
                            checked={selecionada}
                            onChange={() => onToggle(task.id)}
                            aria-label={`Selecionar ${task.title}`}
                            className="block accent-[var(--acento)]"
                            style={{
                              width: "var(--caixa-tam)",
                              height: "var(--caixa-tam)",
                            }}
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="mx-auto block h-6 w-0.5 rounded-full"
                            style={{
                              background: vencida
                                ? "var(--erro)"
                                : proxima
                                  ? "var(--aviso)"
                                  : "transparent",
                            }}
                          />
                        )}
                      </td>
                      <td style={{ paddingBlock: "var(--e-1)" }}>
                        {/* U-007: o título no teto (`NO_TETO`), fora da medida da tabela: fica com o que as outras
                            colunas deixam e corta, com o inteiro no `title` (o `max-w-[22ch]` da célula, que o layout
                            automático ignorava, saiu). */}
                        <span className={NO_TETO}>
                          <span className="flex min-w-0 items-center gap-2">
                            {/* Só o nome: o identificador mora na ficha. */}
                            <button
                              ref={(no) => {
                                if (no) titulos.current.set(task.id, no);
                                else titulos.current.delete(task.id);
                              }}
                              type="button"
                              onClick={() => openTask(task.id)}
                              className="app-md block min-w-0 max-w-full truncate text-left hover:underline"
                              style={{ color: "var(--texto)" }}
                              title={task.readableId ? `${task.readableId} · ${task.title}` : task.title}
                            >
                              {task.title}
                            </button>
                            {/* A arquivada se diz na própria linha, não só ao abrir (U-177). */}
                            {ativa ? null : <StateSeal state={task.lifecycle} genero="feminino" />}
                          </span>
                        </span>
                      </td>
                      <td className={COLUNAS_DA_LENTE.contraparte.visivel}>
                        <Contraparte state={state} profile={profile} task={task} nomes={nomes} />
                      </td>
                      <td
                        className={COLUNAS_DA_LENTE.empresa.visivel}
                        style={{ color: "var(--texto-3)" }}
                      >
                        {empresa ? (
                          <span className={NO_TETO}>
                            <span className="block truncate" title={empresa}>
                              {empresa}
                            </span>
                          </span>
                        ) : (
                          <Vazio texto="Sem Empresa" />
                        )}
                      </td>
                      <td
                        className="app-numero whitespace-nowrap"
                        style={{
                          color: vencida
                            ? "var(--erro)"
                            : proxima
                              ? "var(--aviso)"
                              : "var(--texto)",
                          fontWeight: vencida ? 500 : undefined,
                        }}
                      >
                        {task.dueDate ? fmt.taskDate(task.dueDate) : <Vazio texto="Sem vencimento" />}
                      </td>
                      <td
                        className="app-numero whitespace-nowrap text-right"
                        style={{ color: "var(--texto)" }}
                      >
                        {fmt.money({ amount: valorDe(task), currency: "BRL" })}
                      </td>
                      <td className={`whitespace-nowrap ${COLUNAS_DA_LENTE.prioridade.visivel}`}>
                        {/* Sem prioridade não se escreve em toda linha (U-212): a célula fica vazia para os olhos. */}
                        {task.priority === "semPrioridade" ? (
                          <span className="sr-only">{PRIORITY_LABEL[task.priority]}</span>
                        ) : (
                          // Terceira passada · P3-4 (r2-fin-2-06): `flex`, não `inline-flex`. Em linha, a peça assumia
                          // a linha de base do ícone (o pé do SVG), e "Normal" ficava uns 3 px acima do vencimento e do
                          // valor; em bloco, a célula a centra como centra o texto das vizinhas.
                          <span
                            className="app-sm flex items-center gap-1"
                            style={{ color: "var(--texto-3)" }}
                          >
                            <Icone
                              de={prioridade.icone}
                              tamanho="xs"
                              style={{ color: prioridade.cor }}
                            />
                            {PRIORITY_LABEL[task.priority]}
                          </span>
                        )}
                      </td>
                      <td className={COLUNAS_DA_LENTE.responsavel.visivel}>
                        {membro ? (
                          <span
                            className="inline-flex items-center gap-1.5"
                            style={{ color: "var(--texto)" }}
                          >
                            <ActorAvatar
                              kind="member"
                              name={membro.displayName}
                              {...(membro.photoFileId
                                ? { photoFileId: membro.photoFileId }
                                : {})}
                            />
                            <span className="max-w-[12ch] truncate" title={membro.displayName}>
                              {membro.displayName}
                            </span>
                          </span>
                        ) : (
                          <Vazio texto="Sem Responsável" />
                        )}
                      </td>
                      <td>
                        {/* U-007: abaixo de 58rem o Status tem teto (o nome longo corta, com o inteiro na dica); dali
                            em diante o teto se desfaz e a coluna cresce com o nome, a partir dos 12rem (era `@5xl`, e
                            em 1280 com o menu aberto o nome cortava: revisão do P3-4). */}
                        <span className="block w-0 min-w-full @min-[58rem]:w-auto">
                          <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
                            <StatusBadge definition={definition} grupo={grupo} corta />
                            {/* Fase 6 — Conferência do Resumo; nada fora de Contas a pagar. */}
                            <PilulaDaConferencia task={task} />
                          </span>
                        </span>
                      </td>
                      <td style={{ paddingInline: "var(--e-1)" }}>
                        <span className="flex items-center justify-end gap-0.5">
                          {/* As ações rápidas têm o seu lugar na linha (à esquerda do "…") e só se
                              mostram no hover/foco — nunca por cima do Status. Onde a largura não
                              cabe (abaixo de @5xl), ficam só no menu. Cada uma diz de que conta é
                              (U-185), e a dica mostra o nome e, desligada, o motivo (U-190). Fora do
                              Tab (U-007, `foraDoTab`): o teclado usa o ⋯, que tem as mesmas. */}
                          <span className="invisible hidden items-center gap-0.5 group-focus-within:visible group-hover:visible @5xl:flex">
                            {/* U-071: o painel lateral, não o link externo (que prometia outra aba). */}
                            <BotaoDeIcone
                              ref={foraDoTab}
                              tamanho="xs"
                              rotulo={`Abrir detalhes de ${conta}`}
                              icone={PanelRightOpen}
                              onClick={() => abrirConta(task.id)}
                            />
                            {mostraAcao1 ? (
                              <BotaoDeIcone
                                ref={foraDoTab}
                                tamanho="xs"
                                rotulo={rotuloDaAcaoNaLinha(acao1, task, vence)}
                                icone={ICONE_DA_ACAO[acao1.statusId] ?? CheckCircle2}
                                onClick={() =>
                                  setConfirmando({
                                    taskId: task.id,
                                    statusId: acao1.statusId,
                                    label: acao1.label,
                                  })
                                }
                                {...(podeAutorizar
                                  ? { desligadoPor: podeAutorizar }
                                  : {})}
                              />
                            ) : null}
                            {mostraAcao2 ? (
                              <BotaoDeIcone
                                ref={foraDoTab}
                                tamanho="xs"
                                rotulo={rotuloDaAcaoNaLinha(acao2, task, vence)}
                                icone={ICONE_DA_ACAO[acao2.statusId] ?? CheckCircle2}
                                onClick={() =>
                                  setConfirmando({
                                    taskId: task.id,
                                    statusId: acao2.statusId,
                                    label: acao2.label,
                                  })
                                }
                                {...(podePagar
                                  ? { desligadoPor: podePagar }
                                  : {})}
                              />
                            ) : null}
                          </span>
                          {/* U-166 (terceira passada · P3-4): os itens são uma função, montada só com o ⋯ aberto. A
                              seção "Mudar Status" pergunta ao domínio por Status (`statusOptionRefusal`, que resolve a
                              configuração da Lista), e cada linha à vista fazia isso a cada desenho da página. */}
                          <ActionMenu
                            label={`Mais opções de ${conta}`}
                            items={() => [
                              {
                                label: "Abrir detalhes",
                                onSelect: () => abrirConta(task.id),
                              },
                              {
                                // O mesmo nome do link do popup e do ⋯ da Lista de Tarefas: um destino, um nome.
                                label: "Abrir em página cheia",
                                onSelect: () =>
                                  router.push(`/estrutura/tarefas/${task.id}`),
                                ...(naoConfirmados.has(task.id)
                                  ? { disabledReason: "Salvando…" }
                                  : {}),
                              },
                              ...(mostraAcao1
                                ? [
                                    {
                                      label: acao1.label,
                                      onSelect: () =>
                                        setConfirmando({
                                          taskId: task.id,
                                          statusId: acao1.statusId,
                                          label: acao1.label,
                                        }),
                                      ...(podeAutorizar
                                        ? { disabledReason: podeAutorizar }
                                        : {}),
                                    },
                                  ]
                                : []),
                              ...(mostraAcao2
                                ? [
                                    {
                                      label: acao2.label,
                                      onSelect: () =>
                                        setConfirmando({
                                          taskId: task.id,
                                          statusId: acao2.statusId,
                                          label: acao2.label,
                                        }),
                                      ...(podePagar
                                        ? { disabledReason: podePagar }
                                        : {}),
                                    },
                                  ]
                                : []),
                              // Os outros Status numa seção "Mudar Status", só com o nome, e o motivo do desligado na
                              // dica (o molde da tabela das Listas, `tabela-de-tarefas.tsx`): numa conta arquivada, ou
                              // para quem não escreve, o bloco embaixo de cada um repetia a mesma frase. "Mover para"
                              // é mudar de LUGAR, não de Status.
                              ...definitions
                                .filter(
                                  (d) =>
                                    d.id !== task.statusId &&
                                    d.id !== acao1.statusId &&
                                    d.id !== acao2.statusId,
                                )
                                .map((d, i) => {
                                  const motivo = !ativa
                                    ? MOTIVO_DA_CONTA_ARQUIVADA
                                    : escreve
                                      ? limparMotivoDoDominio(
                                          statusOptionRefusal(
                                            state,
                                            memberId,
                                            task,
                                            d.id,
                                          ),
                                        )
                                      : "Você não altera esta conta.";
                                  return {
                                    label: d.name,
                                    chave: `status-${d.id}`,
                                    onSelect: () =>
                                      setConfirmando({
                                        taskId: task.id,
                                        statusId: d.id,
                                        label: `Mudar para “${d.name}”`,
                                        status: d.name,
                                      }),
                                    motivoNaDica: true,
                                    ...(i === 0 ? { secao: "Mudar Status" } : {}),
                                    ...(motivo
                                      ? { disabledReason: motivo }
                                      : {}),
                                  };
                                }),
                            ]}
                          />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
              {fatia && fatia.faltam > 0 ? (
                <tr data-faixa="true">
                  <td colSpan={10}>
                    {/* Nenhuma lista corta em silêncio (PADRÕES §15): quantas aparecem, de quantas, e o caminho para o
                        resto. O botão diz de que grupo é (o mesmo nome em todo grupo não dizia), e o foco segue para a
                        primeira conta que chegou. */}
                    <span className="flex flex-wrap items-center gap-3">
                      <span className="app-meta app-numero">
                        Mostrando {fmt.number(visiveis.length)} de {fmt.number(itens.length)}
                      </span>
                      <Button size="sm" variant="ghost" onClick={() => mostrarMais(grupo, ordenados)}>
                        {/* O espaço fica no texto, fora do sr-only: o nome acessível é "Mostrar mais 50 em Pagas". */}
                        {`Mostrar mais ${fmt.number(fatia.proximas || Math.min(PAGINA_DE_CONTAS, fatia.faltam))} `}
                        <span className="sr-only">{`em ${GROUP_LABEL[grupo]}`}</span>
                      </Button>
                    </span>
                  </td>
                </tr>
              ) : null}
            </tbody>
          );
        })}
      </table>
      {tasks.length === 0 ? (
        <EmptyState
          compact
          title="Nenhuma conta passa pelos filtros."
          hint="Limpe-os para ver todas."
        />
      ) : null}
      </div>
    </>
  );
}

/* ───────────────────────────── Cartões (mobile) ───────────────────────────── */

/**
 * Uma pilha de cartões com a página da tabela (U-166): no máximo
 * `PAGINA_DE_CONTAS` por vez, as contas à vista no topo, "Mostrar mais" com o
 * nome do que mostra e o foco na primeira conta que chegou.
 */
function PilhaDeCartoes({
  state,
  profile,
  itens,
  grupoDe,
  aVista,
  nomes,
  openTask,
  doQue,
}: {
  readonly state: DataState;
  readonly profile: FinanceProfile;
  /** Já na ordem em que aparecem. */
  readonly itens: readonly Task[];
  readonly grupoDe: ReadonlyMap<string, FinanceGroup>;
  readonly aVista: ReadonlySet<string>;
  readonly nomes: NomesDosClientes;
  readonly openTask: (taskId: string) => void;
  /** O que a pilha é, para o nome do "Mostrar mais": "em aberto", "do histórico". */
  readonly doQue: string;
}) {
  const fmt = useFormat();
  const recente = useRecente();
  const [limite, setLimite] = useState(PAGINA_DE_CONTAS);
  const botoes = useRef(new Map<string, HTMLButtonElement>());
  /** A conta que o "Mostrar mais" acabou de trazer: o foco vai para ela (na última página, o botão some). */
  const focarDepois = useRef<string | null>(null);
  useEffect(() => {
    const id = focarDepois.current;
    if (id === null) return;
    focarDepois.current = null;
    botoes.current.get(id)?.focus();
  });
  const config = effectiveListConfig(state, profile.listId);
  const fatia = fatiaDaPagina(itens, limite, aVista, PAGINA_DE_CONTAS);
  const mostrarMais = () => {
    focarDepois.current = primeiraDaProxima(itens, limite, aVista, PAGINA_DE_CONTAS)?.id ?? null;
    setLimite(limite + PAGINA_DE_CONTAS);
  };
  return (
    <>
      <ul className="cascata pilha-solta">
        {fatia.visiveis.map((task) => {
          const grupo = grupoDe.get(task.id) ?? "aPagar";
          // Sem cliente nem fornecedor (a lente devolve o texto vazio), a linha fica só com a data.
          const contraparte = profile.counterpart(state, task, nomes);
          return (
            <li key={task.id} className="min-w-0">
              <button
                ref={(no) => {
                  if (no) botoes.current.set(task.id, no);
                  else botoes.current.delete(task.id);
                }}
                type="button"
                onClick={() => openTask(task.id)}
                className="item-solto w-full text-left"
                data-recente={task.id === recente ? "true" : undefined}
                data-bloco="true"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className="app-md min-w-0 truncate"
                    style={{ color: "var(--texto)" }}
                  >
                    {task.title}
                  </span>
                  <span
                    className="app-md app-numero shrink-0"
                    style={{ color: "var(--texto)" }}
                  >
                    {fmt.money({ amount: valorDe(task), currency: "BRL" })}
                  </span>
                </span>
                <span className="app-meta mt-0.5 block truncate">
                  <span className="app-numero">
                    {task.dueDate ? fmt.taskDate(task.dueDate) : "sem vencimento"}
                  </span>
                  {contraparte ? ` · ${contraparte}` : null}
                </span>
                <span className="mt-2 flex flex-wrap items-center gap-1.5">
                  <StatusBadge
                    definition={config?.statusSet.definitions.find(
                      (d) => d.id === task.statusId,
                    )}
                    grupo={grupo}
                  />
                  {task.lifecycle === "ativo" ? null : <StateSeal state={task.lifecycle} genero="feminino" />}
                  <PilulaDaConferencia task={task} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {fatia.faltam > 0 ? (
        <p className="mt-3 flex flex-wrap items-center gap-3">
          <span className="app-meta app-numero">
            Mostrando {fmt.number(fatia.visiveis.length)} de {fmt.number(itens.length)}
          </span>
          <Button size="sm" variant="ghost" onClick={mostrarMais}>
            {`Mostrar mais ${fmt.number(fatia.proximas || Math.min(PAGINA_DE_CONTAS, fatia.faltam))} `}
            <span className="sr-only">{doQue}</span>
          </Button>
        </p>
      ) : null}
    </>
  );
}

/**
 * Os cartões do celular (e da tela estreita). Não é mais a Lista na ordem do
 * estado, que punha as pagas antigas na frente (U-166): os grupos vêm na ordem
 * da Lista, os que pedem ação primeiro, cada um na ordem da lente (ou na da
 * Visualização, quando ela ordena), e o HISTÓRICO grande nasce recolhido atrás
 * de "Mostrar o histórico", como os grupos de histórico da tabela.
 */
export function FinanceCards({
  state,
  profile,
  tasks,
  nomes,
  openTask,
}: {
  readonly state: DataState;
  readonly profile: FinanceProfile;
  readonly tasks: readonly Task[];
  readonly nomes: NomesDosClientes;
  readonly openTask: (taskId: string) => void;
}) {
  const fmt = useFormat();
  const aVista = useContasAVista(tasks);
  /** A escolha da pessoa sobre o histórico; sem escolha, vale o padrão (recolhido quando é grande). */
  const [historicoAberto, setHistoricoAberto] = useState<boolean | null>(null);
  if (tasks.length === 0)
    return <EmptyState compact title="Nenhuma conta passa pelos filtros." />;
  const now = new Date();
  const grupoDe = new Map<string, FinanceGroup>();
  const porGrupo = new Map<FinanceGroup, Task[]>();
  for (const t of tasks) {
    const g = profile.groupOf(state, t, now);
    grupoDe.set(t.id, g);
    const lista = porGrupo.get(g);
    if (lista) lista.push(t);
    else porGrupo.set(g, [t]);
  }
  const ordemDaVisualizacao = !naOrdemDoEstado(state, tasks);
  const daOrdem = (grupos: readonly FinanceGroup[], historico: boolean): Task[] => {
    const quitacoes = historico && !ordemDaVisualizacao ? quitacoesDaLista(state, profile.listId) : undefined;
    return grupos.flatMap((g) => {
      const itens = porGrupo.get(g) ?? [];
      return ordemDaVisualizacao || itens.length < 2 ? itens : ordenarContas(state, itens, historico, quitacoes);
    });
  };
  const gruposEmAberto = profile.groups.filter((g) => !GRUPOS_DE_HISTORICO.has(g));
  const gruposDoHistorico = profile.groups.filter((g) => GRUPOS_DE_HISTORICO.has(g));
  const emAberto = daOrdem(gruposEmAberto, false);
  const noHistorico = gruposDoHistorico.reduce((soma, g) => soma + (porGrupo.get(g)?.length ?? 0), 0);
  // O histórico grande recolhe só quando há conta em aberto para ver; filtrado nele (o cartão Pagas), ele é a resposta.
  // Sem conta em aberto não há o botão de recolher, então o histórico aparece sempre.
  const recolhidoPorPadrao = emAberto.length > 0 && noHistorico > PAGINA_DE_CONTAS;
  const mostraHistorico = emAberto.length === 0 || (historicoAberto ?? !recolhidoPorPadrao);
  return (
    <>
      {emAberto.length > 0 ? (
        <PilhaDeCartoes state={state} profile={profile} itens={emAberto} grupoDe={grupoDe} aVista={aVista} nomes={nomes} openTask={openTask} doQue="em aberto" />
      ) : null}
      {noHistorico > 0 ? (
        <div className={emAberto.length > 0 ? "mt-4" : undefined}>
          {emAberto.length > 0 ? (
            <button
              type="button"
              onClick={() => setHistoricoAberto(!mostraHistorico)}
              aria-expanded={mostraHistorico}
              className="app-md mb-2 inline-flex items-center gap-1.5 rounded-[var(--r-controle)] px-1 py-0.5 transition-colors hover:bg-[var(--superficie-2)]"
              style={{ color: "var(--texto)" }}
            >
              <Icone de={mostraHistorico ? ChevronDown : ChevronRight} tamanho="xs" style={{ color: "var(--texto-3)" }} />
              {mostraHistorico ? "Recolher o histórico" : "Mostrar o histórico"}{" "}
              <span className="app-meta app-numero">({fmt.number(noHistorico)})</span>
            </button>
          ) : null}
          {mostraHistorico ? (
            <PilhaDeCartoes
              state={state}
              profile={profile}
              itens={daOrdem(gruposDoHistorico, true)}
              grupoDe={grupoDe}
              aVista={aVista}
              nomes={nomes}
              openTask={openTask}
              doQue="do histórico"
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}
