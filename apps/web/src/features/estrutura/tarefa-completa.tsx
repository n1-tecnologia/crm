"use client";

/**
 * T12 — Tarefa. The central document of the domain. Este componente é a Tarefa
 * inteira — a página `/estrutura/tarefas/[tarefa]` o embrulha, e o popup da
 * Lista (TaskPanel, ContaDrawer) o mostra tal qual: nada de "modo leitura".
 *
 * The status selector groups by CATEGORY (A4.3) and disables the terminal ones
 * when the List functionality already reproves the transition — the data is on
 * screen, so the control does not wait for the click to fail (PADROES §10).
 *
 * A composição é a da Tarefa do ClickUp: a barra de 44px com o caminho, o
 * selo e as ações; no centro a FICHA — o tipo, o título grande, a descrição e
 * as propriedades em duas colunas de linhas compactas (ícone · rótulo · valor),
 * cada uma abrindo o seu editor só ao clicar; os Campos numa lista da mesma
 * família; e, abaixo, Checklists, Subtarefas e o resto em seções. À direita,
 * a ATIVIDADE: os comentários como conversa e o registro recolhido.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  MoveTaskDialog,
  useMoveTaskDialog,
} from "@/features/estrutura/move-task-dialog";
import {
  TaskAttributeEditors,
  TaskComments,
  TaskFieldValueEditor,
  TaskTagsEditor,
  TaskTitleDescriptionEditor,
  TaskWatchers,
} from "@/features/estrutura/task-editors";
import {
  BotaoDoCronometro,
  TaskDependencies,
  TaskRecurrence,
  TaskTime,
} from "@/features/estrutura/collaboration-editors";
import { SaveTemplateDialog } from "@/features/estrutura/template-dialogs";
import { ShareTaskDialog } from "@/features/estrutura/share-task-dialog";
import { DialogoFluxoManual, fluxoManualRecusado, fluxoManualSeAplica } from "@/features/tarefa/fluxo-manual-dialog";
import { DialogoLancamentoNoOmie, lancamentoNoOmieRecusado } from "@/features/tarefa/lancamento-no-omie-dialog";
import { PainelDeDecisaoDaTarefa, PilulaDaConferencia } from "@/features/tarefa/painel-conferencia-do-resumo";
import { Timeline } from "@/features/tarefa/timeline";
import { CabecalhoDaAtividade, FeedDeAtividade, type FiltroDaAtividade } from "@/features/tarefa/feed-de-atividade";
import { PainelDeAnexos } from "@/features/tarefa/anexos";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleDot,
  Flag,
  FolderInput,
  Hand,
  Handshake,
  Hash,
  Hourglass,
  LayoutTemplate,
  Link2,
  ListChecks,
  Mail,
  MessageSquare,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  Radio,
  Share2,
  SquareArrowOutUpRight,
  SquareCheck,
  Tag,
  Timer,
  Trash2,
  Type,
  Undo2,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { ACOES_DO_ITEM, ITEM_COM_ACOES, LinhaDeProp } from "@/features/estrutura/linha-de-propriedade";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { corDeTipo, iconeDeTipo } from "@/features/estrutura/icone-de-tipo";
import { SeletorDeTipoDeTarefa } from "@/features/estrutura/seletor-de-tipo";
import { BotaoDeConversao, DialogoDeConversao } from "@/features/estrutura/conversao-de-item";
import { DescricaoDaTarefa } from "@/features/estrutura/descricao-da-tarefa";
import { SEM_TEMPO_LANCADO, valorDaLinhaDeTempo } from "@/features/estrutura/tempo";
import { financeProfileOf, MOTIVO_DA_CONTA_ARQUIVADA, valorDaConta, vencimentoDivergente } from "@/features/estrutura/financeiro/lens";
import { MOTIVO_DA_CONTA_NA_LIXEIRA } from "@/features/estrutura/financeiro/motivos-da-conta";
import { LISTA_SOLICITACOES_DE_PAGAMENTO_ID } from "@n1/dominio/estruturas-fixas";
import { CAMPOS_SOLICITACAO_DE_PAGAMENTO } from "@n1/dominio/solicitacao-de-pagamento";
import { CHANNEL_ICON, ConversationThread } from "@/features/crm/conversation-thread";
import { SeletorDeModelo, useEscolhaDeModelo } from "@/features/crm/seletor-de-modelo";
import { SeloDoProvedor } from "@/features/crm/selo-do-provedor";
import { nomeDoAtribuido, ROTULO_DA_SITUACAO, rotuloDaQualificacao, RostoDoContato } from "@/features/estrutura/cartao-conversacional";
import {
  criarNegocioDaTarefa,
  trocarCanalDaTarefa,
  useConversaAbertaDoPar,
  useResumoDaTarefa,
  vincularNegocioATarefa,
} from "@/dados/crm/tarefas-conversacionais";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useCanais } from "@/dados/crm/canais";
import { useContato } from "@/dados/crm/contatos";
import { useFunis } from "@/dados/crm/funis";
import { useNegocios, valorDigitadoParaDecimal } from "@/dados/crm/negocios";
import { nomeDe, useNomesDoCrm } from "@/dados/crm/nomes";
import { AGENTE_NAO_ENCONTRADO, MEMBRO_NAO_ENCONTRADO } from "@/dados/crm/sessao";
import { NINGUEM_ATRIBUIDO } from "@/features/crm/ninguem-atribuido";
import { marcarSeMuda, useNavegar } from "@/features/shell/navegacao";
import { useData, useIdsNaoConfirmados, useRehidratar, useRun, useSession } from "@/dados/store";
import { useTarefaCompleta } from "@/dados/tarefas/fatias";
import { EsqueletoDeTela } from "@/design/esqueletos";
import {
  checklistProgress,
  containerAdminRefusal,
  effectiveListConfig,
  effectiveLifecycleOfTask,
  isBlocked,
  isOverdue,
  memberReachesContainer,
  memberSeesTask,
  spawnedOccurrenceOf,
  statusDefinition,
  subtaskProgress,
  terminalStatusBlockReason,
  taskLevel,
  taskCommentRefusal,
  taskWriteRefusal,
  tempoRegistrado,
} from "@n1/dominio/derive";
import {
  canaisDaListaQueAlcancamNasTabelas,
  listaConversacional,
  vinculosDoCrmDaTarefa,
} from "@n1/dominio/derive-conversacional";
import {
  addChecklist,
  addChecklistItem,
  assignTask,
  changeTaskStatus,
  createTask,
  removeChecklist,
  removeChecklistItem,
  restoreTask,
  setChecklistItemDone,
  trashTask,
  unassignTask,
  updateTask,
  contaSemCliente,
  contaSemResumo,
  guestFieldWriter,
  lancamentoHumanoDe,
  parcelaDuplicada,
  statusOptionRefusal,
  CP,
} from "@n1/dominio/operations";
import {
  ACTOR_KIND_LABEL,
  CHANNEL_TYPE_LABEL,
  OBJECT_TYPE_LABEL,
  PRIORITY_LABEL,
} from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import type { Formatters } from "@/features/shell/format";
import {
  ActionMenu,
  ActorAvatar,
  atividadesSemCodigo,
  AvisosFlutuantes,
  BotaoDeIcone,
  Button,
  CabecalhoDePainel,
  ConditionMarker,
  ConfirmDialog,
  contagem,
  CorpoDeTela,
  EmptyState,
  Field,
  focoCaiu,
  formatarNumero,
  Icone,
  limparMotivoDoDominio,
  MultiSelect,
  PageHeader,
  Pilula,
  ReguaDeSecao,
  Select,
  StateSeal,
  StatusPicker,
  TextArea,
  TextInput,
  TextoTruncado,
  Toast,
  cn,
} from "@/features/shell/ui";
import type { DataState } from "@n1/dominio/state";
import type { ActorRef, FieldDefinition, Id, Lifecycle, StatusDefinition, Task } from "@n1/dominio/types";
import type { PathNode } from "@n1/dominio/derive";


/** As seções da ficha que, vazias, mostram só a régua e o "+" (WP4). */
type SecaoQueAbre = "checklist" | "subtarefa" | "dependencia" | "recorrencia";

/** Terceira passada · P3-5 (U-167): as seções que, vazias numa conta, recolhem em "Mais seções", na ordem da ficha. */
type SecaoRecolhida = "checklist" | "subtarefa" | "dependencia" | "vinculos";
const NOME_DA_SECAO_RECOLHIDA: Readonly<Record<SecaoRecolhida, string>> = {
  checklist: "Checklists",
  subtarefa: "Subtarefas",
  dependencia: "Dependências",
  vinculos: "Vínculos",
};
const ORDEM_DAS_SECOES_RECOLHIDAS: readonly SecaoRecolhida[] = ["checklist", "subtarefa", "dependencia", "vinculos"];

/** "Checklists", "Dependências e Vínculos", "Checklists, Subtarefas e Vínculos": os nomes na régua de "Mais seções". */
function emLista(nomes: readonly string[]): string {
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

/** A faixa de aviso entre o cabeçalho e o corpo: arquivada, na lixeira, somente leitura. */
const FAIXA_DE_AVISO = {
  background: "var(--aviso-lavado)",
  color: "var(--aviso)",
  borderBottom: "1px solid var(--linha)",
} as const;

/** O aviso de regra dentro de um Painel: a mesma família da faixa, em caixa. */
/** O que a ficha mostra no lugar do nome de um Vínculo para o qual `POST /crm/nomes` respondeu `null` (T-15-61). */
const NOME_INDISPONIVEL = "Registro indisponível";

const AVISO_EM_CAIXA = {
  background: "var(--aviso-lavado)",
  color: "var(--aviso)",
} as const;

/** O que o Valor do Negócio recusa: a mesma regra do Novo Negócio (`valorDigitadoParaDecimal`), dita com o exemplo da ajuda. */
const MENSAGEM_DO_VALOR_DO_NEGOCIO = "Informe um valor com até 2 casas decimais, como 1.234,50.";

/**
 * U-188 — as duas colunas de propriedades dividem as LINHAS da grade: cada linha da coluna da esquerda e a de mesmo
 * número da direita ficam na mesma faixa, da altura da maior (uma data que quebra, os chips de Tags), e nunca
 * desalinham. Abaixo de @3xl a grade tem uma coluna só e a ordem é a do documento (a esquerda, depois a direita).
 * As classes são escritas por inteiro para o Tailwind as achar.
 */
const COLUNA_DA_GRADE = ["@3xl:col-start-1", "@3xl:col-start-2"] as const;
const LINHA_DA_GRADE = [
  "@3xl:row-start-1",
  "@3xl:row-start-2",
  "@3xl:row-start-3",
  "@3xl:row-start-4",
  "@3xl:row-start-5",
  "@3xl:row-start-6",
  "@3xl:row-start-7",
  "@3xl:row-start-8",
  "@3xl:row-start-9",
  "@3xl:row-start-10",
  "@3xl:row-start-11",
  "@3xl:row-start-12",
] as const;

/** Uma linha da grade de propriedades: a chave estável (a linha guarda se está aberta) e o que desenhar. */
type LinhaDaGrade = readonly [chave: string, no: ReactNode];

function GradeDePropriedades({
  esquerda,
  direita,
  className,
}: {
  readonly esquerda: ReadonlyArray<LinhaDaGrade | null | false>;
  readonly direita: ReadonlyArray<LinhaDaGrade | null | false>;
  readonly className?: string;
}) {
  const linhasDe = (lado: ReadonlyArray<LinhaDaGrade | null | false>) => lado.filter((linha): linha is LinhaDaGrade => Boolean(linha));
  return (
    <div className={cn("grid gap-x-8 gap-y-0.5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]", className)}>
      {linhasDe(esquerda).map(([chave, no], indice) => (
        <div key={`esquerda:${chave}`} className={cn("min-w-0", COLUNA_DA_GRADE[0], LINHA_DA_GRADE[indice])}>
          {no}
        </div>
      ))}
      {linhasDe(direita).map(([chave, no], indice) => (
        <div key={`direita:${chave}`} className={cn("min-w-0", COLUNA_DA_GRADE[1], LINHA_DA_GRADE[indice])}>
          {no}
        </div>
      ))}
    </div>
  );
}

/** O contexto que a ficha entrega à ação da conta que a página desenha (U-205): a Tarefa e o aviso da própria ficha. */
export interface ContextoDaAcaoDaConta {
  readonly task: Task;
  readonly report: (result: { ok: boolean; error?: string }, message: string) => void;
}

export function TarefaCompleta({
  taskId: tarefa,
  modo = "pagina",
  paginaCheiaNoMenu = false,
  acaoDaConta,
  resumoDaConta,
}: {
  readonly taskId: string;
  /** Na página, com a barra de 44px; no popup, o mesmo conteúdo sob o título do popup. */
  readonly modo?: "pagina" | "popup";
  /**
   * "Abrir em página cheia" no ⋯ da ficha: só quando o hospedeiro do popup pede (o da Lista). O popup
   * da Conta do Financeiro tem esse link no rodapé dele, e a mesma ação não aparece duas vezes.
   */
  readonly paginaCheiaNoMenu?: boolean;
  /**
   * U-205 — a ação principal da conta (Autorizar pagamento, Marcar como paga…), que o popup da conta tem no
   * rodapé e a página cheia não tinha. Quem a desenha é a página (`AcaoPrincipalDaConta`, de `conta-drawer.tsx`,
   * que importa este arquivo: por prop, sem ciclo). A ficha a põe na faixa da conta, abaixo do cabeçalho, só na
   * página e só numa Lista do Financeiro (`financeProfileOf`).
   */
  readonly acaoDaConta?: (contexto: ContextoDaAcaoDaConta) => ReactNode;
  /**
   * Terceira passada · P3-5 (U-167, U-169) — o RESUMO DA CONTA (Valor, Vencimento, quem recebe, a forma e a Empresa, e
   * o aviso do vencimento divergente), que o popup da conta tem no alto e a página cheia não tinha: o Valor só aparecia
   * no segundo quadro de rolagem. No molde da `acaoDaConta`: quem o desenha é a página (`ResumoDaContaDaTarefa`, de
   * `conta-drawer.tsx`, que importa este arquivo), e a ficha o põe fora do que rola, junto da faixa da conta, só na
   * página e só numa Lista do Financeiro.
   */
  readonly resumoDaConta?: (task: Task) => ReactNode;
}) {
  const state = useData((data) => data);
  const fmt = useFormat();
  const run = useRun();
  const rehidratar = useRehidratar();
  // D-15: a Subtarefa que o servidor ainda não confirmou aparece sem link.
  const naoConfirmados = useIdsNaoConfirmados();
  const { memberId } = useSession();
  const [error, setError] = useState<string | null>(null);
  // O link "Abrir" (a próxima ocorrência ou a Subtarefa recém-convertida) é parte do aviso:
  // trocar ou limpar o aviso leva o link junto, e um aviso posterior não herda o anterior.
  const [aviso, setAviso] = useState<{ readonly texto: string; readonly abrir?: string; readonly desfazer?: () => void } | null>(null);
  const setNotice = (texto: string | null) => setAviso(texto === null ? null : { texto });
  const router = useRouter();
  const query = useSearchParams();
  const pathname = usePathname();
  /**
   * D13 — a conversão vive no endereço (`?converter-item=<checklist>:<item>`).
   * É terminal e sem inversa, por isso a confirmação de um clique avisa (D-01);
   * o botão só aparece onde a derivada deixa (D-05), então o erro não é fácil.
   */
  const convertingRaw = query.get("converter-item");
  const converting = (() => {
    if (!convertingRaw) return null;
    const [checklistId, itemId] = convertingRaw.split(":");
    return checklistId && itemId ? { checklistId, itemId } : null;
  })();
  const [confirmingTrash, setConfirmingTrash] = useState(false);
  // Numa conta do Financeiro, mudar o Status dispara Automações: pede confirmação
  // aqui como a linha da tabela e o rodapé do popup pedem.
  const [confirmandoStatus, setConfirmandoStatus] = useState<{ readonly id: string; readonly name: string } | null>(null);
  /*
    U-248 — o título e a descrição se editam NO LUGAR (o editor troca o título e a descrição, a Atividade fica à
    vista), não num segundo painel "Editar Tarefa" do tamanho do popup. Fechar o editor (Salvar, Cancelar, Esc)
    devolve o foco ao título, que o abriu; quem abriu pelo ⋯ também volta ao título, o lugar do que mudou.
  */
  const [editing, setEditing] = useState(false);
  const tituloRef = useRef<HTMLButtonElement>(null);
  const focoNoTituloAoFechar = useRef(false);
  const fecharEdicao = () => {
    focoNoTituloAoFechar.current = true;
    setEditing(false);
  };
  useEffect(() => {
    if (editing || !focoNoTituloAoFechar.current) return;
    focoNoTituloAoFechar.current = false;
    tituloRef.current?.focus();
  }, [editing]);
  const idDaDicaDoTitulo = useId();
  // U-204 — os Campos vazios que não se preenchem agora recolhem numa conta a pagar; a pessoa os abre aqui.
  const [mostrarCamposVazios, setMostrarCamposVazios] = useState(false);
  const idDosCamposVazios = useId();
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [compartilhando, setCompartilhando] = useState(false);
  const [fluxoManualAberto, setFluxoManualAberto] = useState(false);
  const [lancamentoNoOmieAberto, setLancamentoNoOmieAberto] = useState(false);
  const [buscaDaAtividade, setBuscaDaAtividade] = useState("");
  const [filtroDaAtividade, setFiltroDaAtividade] = useState<FiltroDaAtividade>("tudo");
  const [newChecklist, setNewChecklist] = useState("");
  const [newItem, setNewItem] = useState<Record<string, string>>({});
  // Remoção de Checklist (sem `itemId`) ou de Item: definitiva, por isso confirma antes.
  const [removendo, setRemovendo] = useState<{ readonly checklistId: string; readonly itemId?: string } | null>(null);
  const [newSubtask, setNewSubtask] = useState("");
  /* WP4 — uma seção vazia mostra só a régua e o "+": o compositor nasce quando a pessoa pede. */
  const [abrindo, setAbrindo] = useState<ReadonlySet<SecaoQueAbre>>(new Set());
  const abrir = (secao: SecaoQueAbre) => setAbrindo((atual) => new Set(atual).add(secao));
  /* O Tipo da próxima Subtarefa. Vazio até o seletor recondu­zi-lo ao padrão da
     Lista — o mesmo com que a Subtarefa nascia quando não havia escolha. */
  const [tipoDaSubtarefa, setTipoDaSubtarefa] = useState<string | undefined>(undefined);
  const { movingTaskId, openMove, closeMove } = useMoveTaskDialog();
  /*
   * C35 — a ficha conversacional. A aba do fio é livre depois de abrir no
   * Canal da Tarefa (`null` = segue a Tarefa); a Atividade nasce recolhida
   * abaixo do fio e só se abre por inteiro na terceira coluna; o Negócio
   * troca por um editor que a própria linha abre e fecha.
   */
  const [canalDoFio, setCanalDoFio] = useState<Id | null>(null);
  const [atividadeAberta, setAtividadeAberta] = useState(false);
  // O toggle "Atividade N" do cabeçalho da Conversa: empilhada, recolher a
  // Atividade pelo chevron do aside esconde o aside inteiro (e o chevron com
  // ele) — o foco de teclado volta para este botão, que continua no DOM.
  // Nas colunas ele é display:none e o focus() é inócuo.
  const botaoAtividade = useRef<HTMLButtonElement>(null);
  // O aside da Atividade, para o botão que a abre (no cabeçalho da Conversa, empilhada) apontar para ele.
  const idDaAtividade = useId();
  const [editandoNegocio, setEditandoNegocio] = useState(false);
  const [criandoNegocio, setCriandoNegocio] = useState(false);
  const [funilDoNegocio, setFunilDoNegocio] = useState("");
  const [tituloDoNegocio, setTituloDoNegocio] = useState("");
  const [valorDoNegocio, setValorDoNegocio] = useState("");
  const [erroDoNegocio, setErroDoNegocio] = useState<string | null>(null);
  // 14-16: os três gestos falam com a api; cada um espera a resposta antes de re-hidratar (A5).
  const [criandoNegocioNaApi, setCriandoNegocioNaApi] = useState(false);
  /** O Canal escolhido no seletor, ainda por confirmar: trocar pode pedir a primeira Mensagem (D-07). */
  const [canalNovo, setCanalNovo] = useState<string | null>(null);
  const [mensagemDoCanal, setMensagemDoCanal] = useState("");
  /** Muda a cada abertura do diálogo de troca: a escolha de modelo de uma abertura anterior não vale na seguinte. */
  const [geracaoDoCanal, setGeracaoDoCanal] = useState(0);
  const [erroDoCanal, setErroDoCanal] = useState<{ readonly texto: string; readonly campo: string | undefined } | null>(null);
  const [trocandoCanal, setTrocandoCanal] = useState(false);
  const [navegar] = useNavegar();
  // Os outros parâmetros ficam: no popup, `?tarefa=` é o que o mantém aberto.
  const openConversion = (checklistId: string, itemId: string) => {
    const next = new URLSearchParams(query.toString());
    next.set("converter-item", `${checklistId}:${itemId}`);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const closeConversion = () => {
    const next = new URLSearchParams(query.toString());
    next.delete("converter-item");
    router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  // 14-15 (3.3.3): o que a ficha MOSTRA do CRM (Contato, Canal, Conversa, Negócio) vem do resumo da
  // api. Dentro do popup da Lista ele sai da resposta única dela; aberta sozinha, a ficha faz a própria
  // chamada. Uma Lista que não é conversacional não pergunta nada. O hook fica antes do retorno antecipado.
  const listaDaTarefa = state.tasks.find((t) => t.id === tarefa)?.listId;
  const resumo = useResumoDaTarefa(tarefa, { pausado: listaDaTarefa === undefined || !listaConversacional(state, listaDaTarefa) });
  // 15-25 (T-15-61): os nomes dos Vínculos para Negócio, Contato e Conversa vêm de `POST /crm/nomes`, numa chamada só;
  // `null` da api é "Registro indisponível" (sem registro ou sem permissão, a resposta não distingue). O hook fica antes do retorno antecipado.
  const alvosDosVinculos = state.links
    .filter((l) => l.fromId === tarefa || l.toId === tarefa)
    .flatMap((l) => {
      const outroTipo = l.fromId === tarefa ? l.toType : l.fromType;
      const outroId = l.fromId === tarefa ? l.toId : l.fromId;
      return outroTipo === "deal" || outroTipo === "contact" || outroTipo === "conversation" ? [{ tipo: outroTipo, id: outroId }] : [];
    });
  const nomesDosVinculos = useNomesDoCrm(alvosDosVinculos);
  // 14-16: o que os gestos de escrita oferecem (Canais, Negócios, Funis) vem das tabelas pela api, pelo Contato
  // do resumo (o sobrevivente, se foi mesclado). Só uma Tarefa conversacional com Contato pergunta; os Funis, só com o diálogo aberto.
  const contatoIdDoResumo = listaDaTarefa !== undefined && listaConversacional(state, listaDaTarefa) ? resumo?.contato?.id : undefined;
  const detalheDoContato = useContato(contatoIdDoResumo);
  const canaisDasTabelas = useCanais({ estado: "ativo", limite: LIMITES_CRM.paginaMaxima }, { pausado: contatoIdDoResumo === undefined });
  const negociosDoContato = useNegocios(
    { contatoId: contatoIdDoResumo ?? "", situacao: "aberto", limite: LIMITES_CRM.paginaMaxima },
    { pausado: contatoIdDoResumo === undefined },
  );
  const funisDasTabelas = useFunis({ estado: "ativo", limite: LIMITES_CRM.paginaMaxima }, { pausado: !criandoNegocio });
  // D-07: trocar para um Canal em que o Contato não tem Conversa aberta pede a primeira Mensagem.
  const conversaDoCanalNovo = useConversaAbertaDoPar(contatoIdDoResumo, canalNovo ?? undefined, { pausado: canalNovo === null });
  // 7.3.5: no WhatsApp oficial a Conversa só nasce com Mensagem de modelo aprovada (7.2.6): no lugar do texto, o seletor.
  const pedeMensagemDoCanal = canalNovo !== null && (conversaDoCanalNovo.conversa === null || conversaDoCanalNovo.erro !== undefined);
  const modeloDoCanal = useEscolhaDeModelo(
    canaisDasTabelas.data?.itens.find((c) => c.id === canalNovo),
    `${contatoIdDoResumo ?? ""}:${canalNovo ?? ""}:${geracaoDoCanal}`,
    { pausado: !pedeMensagemDoCanal },
  );
  // D-18-08 (18-15): a Tarefa por id, COMPLETA (Subtarefas, ancestrais e a Atividade inteira), sem carregar a Lista dela.
  // O hook fica antes do retorno antecipado; no modo inteiro (rotas públicas) o estado já é completo e ele não pede nada.
  const tarefaPorId = useTarefaCompleta(tarefa);
  // B38a — o que o Membro não alcança não existe para ele: a mesma tela de "não encontrada".
  const task = state.tasks.find(
    (t) => t.id === tarefa && memberSeesTask(state, memberId, t.id),
  );
  const config = task ? effectiveListConfig(state, task.listId) : null;
  /*
    Terceira passada · P3-7 (r2-escritor-a-2-04) — restaurar pela faixa (ou pelo "Desfazer" do aviso de lixeira) tira da
    tela o botão clicado: a faixa sai com ele, e o foco caía no `<body>`. Quando a Tarefa sai da lixeira depois de um
    "restaurar" desta ficha, e só se o foco caiu (`focoCaiu`: restaurar pelo ⋯ deixa o foco no ⋯, que fica), ele vai ao
    título: o botão do `h1` ou, sem edição, o próprio `h1`. O molde do `focoNoTituloAoFechar`, antes do retorno de "não
    encontrada", como todo gancho.
  */
  const focoAoRestaurar = useRef(false);
  const tituloSemEdicao = useRef<HTMLHeadingElement>(null);
  const cicloDaTarefa = task?.lifecycle;
  useEffect(() => {
    if (!focoAoRestaurar.current || cicloDaTarefa === undefined || cicloDaTarefa === "naLixeira") return;
    focoAoRestaurar.current = false;
    const alvo = tituloRef.current ?? tituloSemEdicao.current;
    if (!alvo || !focoCaiu(alvo)) return;
    if (alvo === tituloSemEdicao.current && !alvo.hasAttribute("tabindex")) alvo.setAttribute("tabindex", "-1");
    alvo.focus();
  }, [cicloDaTarefa]);

  if (!task || !config) {
    // Enquanto a Tarefa não chega, o esqueleto: decidir "não encontrada" antes da resposta do servidor seria mentira (H1).
    if (tarefaPorId.situacao === "carregando") {
      return (
        <div aria-busy="true" className={modo === "popup" ? "min-h-[24rem]" : "h-full"}>
          <EsqueletoDeTela forma="registro" />
        </div>
      );
    }
    if (tarefaPorId.situacao === "erro") {
      return (
        <div className="p-6">
          <EmptyState title="Não foi possível abrir a Tarefa." hint="Confira a conexão e tente de novo." />
        </div>
      );
    }
    return <NaoEncontrado oQue="Tarefa" popup={modo === "popup"} />;
  }

  const effective = effectiveLifecycleOfTask(state, task.id);
  const escritaRecusada = taskWriteRefusal(state, memberId, task.id);
  // Edita quem pode escrever numa Tarefa ativa; o resto lê, com a razão dita.
  const editavel = effective === "ativo" && escritaRecusada === undefined;
  // A Pessoa da conta: Convidado que preenche só os Campos que a Lista libera e comenta.
  const camposDeConvidado =
    effective === "ativo"
      ? guestFieldWriter(state, memberId, task.id)
      : undefined;
  const comentaComoConvidado = camposDeConvidado !== undefined;
  // Quem chegou por concessão “comentar” (o Comercial nas contas dos seus clientes) comenta sem editar.
  const comenta =
    effective === "ativo" &&
    (comentaComoConvidado || taskCommentRefusal(state, memberId, task.id) === undefined);
  const definition = statusDefinition(state, task.listId, task.statusId);
  const tipoDaTarefa = state.taskTypes.find((t) => t.id === task.taskTypeId);
  const lenteFinanceira = financeProfileOf(task.listId);
  // SOL-04 — a Timeline única só substitui a Atividade nesta Lista. O painel
  // de anexos com envio real é de toda Lista desde FUND-07.
  const ehSolicitacaoDePagamento = task.listId === CP.listId;
  /*
    U-169 — "Rastrear tempo" é da Tarefa de trabalho: numa conta (a lente financeira) e numa Solicitação de
    pagamento ninguém conta horas, e a linha aparecia só porque a Lista herda o registro de tempo ligado.
  */
  const rastreiaTempo =
    config.features.registroDeTempo && lenteFinanceira === undefined && task.listId !== LISTA_SOLICITACOES_DE_PAGAMENTO_ID;
  /*
    Terceira passada · P3-5 (U-169) — o Campo "Data Vencimento" que diz outro dia (ou um dia numa Tarefa sem vencimento),
    lido pela mesma regra do Resumo da conta (`vencimentoDivergente`). Na conta o aviso mora no Resumo (o popup e a
    página cheia); fora da lente (a Solicitação de pagamento, e qualquer Lista com esse Campo), a ficha o diz no bloco de
    avisos, com o substantivo da Lista.
  */
  const divergenteForaDaLente = lenteFinanceira === undefined ? vencimentoDivergente(state, task) : undefined;
  const ehSolicitacao = task.listId === LISTA_SOLICITACOES_DE_PAGAMENTO_ID;
  const substantivoDaTarefa = ehSolicitacao ? "solicitação" : "Tarefa";
  const tempo = tempoRegistrado(state, task.id);
  const valorDoTempo = valorDaLinhaDeTempo(tempo);
  const checklist = checklistProgress(task);
  const subtasks = subtaskProgress(state, task.id);
  const level = taskLevel(state, task);

  /*
   * C35 — o que a Tarefa conversacional lê do CRM, tudo por Vínculo: o
   * Contato, a Conversa (e por ela o Canal) e o Negócio, se houver. Uma
   * Tarefa conversacional SEM Contato cai no layout de sempre com um aviso —
   * o fio não tem com quem ser.
   *
   * 14-15: a seção "CRM" e o aviso leem o RESUMO da api (`resumo`); a Conversa
   * é o id do Vínculo. 15-25 (3.4.2): o fio de Mensagens e o layout de três
   * colunas também: o Contato é o do resumo (o sobrevivente, se foi mesclado) e,
   * enquanto o resumo não chega, o do Vínculo; o Canal do fio é o do resumo. Nada
   * disto olha o CRM antigo do estado (Contatos, Conversas, Canais): os
   * ids são os do CRM novo e quem confere se existem é a api. Os três gestos de
   * escrita (trocar o Canal, ligar o Negócio, criar o Negócio) falam com a api
   * (14-16) e decidem pelo resumo. Nenhuma exibição cai para a leitura antiga
   * quando o resumo vem vazio (D-01).
   */
  const conversacional = listaConversacional(state, task.listId);
  const contatoDoResumo = resumo?.contato ?? undefined;
  const canalDoResumo = resumo?.canal ?? undefined;
  const negocioDoResumo = resumo?.negocio ?? undefined;
  // Fase 15 (D-15-05): a Empresa, a qualificação (rótulo do Catálogo) e a Conversa (estado e Atribuído) vêm do mesmo resumo.
  // A temperatura do Contato não volta (D-15-06).
  const empresaDoResumo = resumo?.empresa ?? undefined;
  const qualificacaoDoResumo = rotuloDaQualificacao(state, resumo?.qualificacaoId ?? null);
  const conversaDoResumo = resumo?.conversa ?? undefined;
  const nomeDoAtribuidoDaConversa = conversaDoResumo?.atribuido ? nomeDoAtribuido(state, conversaDoResumo.atribuido) : undefined;
  const semFunil = funisDasTabelas.data !== undefined && funisDasTabelas.data.itens.length === 0;
  // U-014 — o Valor do Negócio, digitado à brasileira, vai à api como texto decimal: vazio é `undefined` (o campo é
  // opcional) e o que a regra do Novo Negócio recusa é `null` (o erro aparece no campo e o Criar desliga).
  const valorDoNegocioDecimal: string | null | undefined =
    valorDoNegocio.trim() === "" ? undefined : (valorDigitadoParaDecimal(valorDoNegocio) ?? null);
  const vinculosDoCrm = conversacional ? vinculosDoCrmDaTarefa(state, task) : undefined;
  const conversaId = vinculosDoCrm?.conversaId;
  /*
    O Contato do fio. Com o resumo na mão, vale a palavra dele: `contato: null` é
    um Contato que a api não conhece neste Espaço, e a ficha cai no layout de
    sempre com o aviso. Sem o resumo (a chegar, ou a api fora) o fio segue o
    Vínculo e dá a própria resposta.
  */
  const contatoIdDoFio = vinculosDoCrm === undefined ? undefined : resumo !== undefined ? resumo.contato?.id : vinculosDoCrm.contatoId;
  const fichaConversacional = contatoIdDoFio !== undefined;

  const blockReason = terminalStatusBlockReason(state, task);
  // O que impede sair do Status atual, dito na tela e não só no hover dos chips. Terceira passada · P3-5 (U-177): só
  // numa Tarefa ativa. Arquivada ou na lixeira, o Status não muda por motivo nenhum de Campo, e a frase "Para sair de
  // “para pagar” falta…" no corpo da conta arquivada contradizia a faixa e o rodapé.
  const motivoDeSaida = (() => {
    if (effective !== "ativo") return undefined;
    const outra = config.statusSet.definitions.find(
      (d) => d.id !== task.statusId,
    );
    const razao = outra
      ? limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, outra.id))
      : undefined;
    return razao?.startsWith("Para sair") ? razao : undefined;
  })();
  const somenteLeituraBase =
    effective !== "ativo"
      ? "Uma Tarefa arquivada ou na lixeira é somente leitura."
      : escritaRecusada;
  const administraLista = containerAdminRefusal(
    state,
    memberId,
    "list",
    task.listId,
  );
  const revogarRecusado =
    (effective !== "ativo"
      ? "Uma Tarefa arquivada ou na lixeira é somente leitura."
      : undefined) ?? administraLista;
  const compartilharRecusado =
    revogarRecusado ??
    (!config.features.compartilhamentoPublico
      ? "Esta Lista não permite compartilhamento público."
      : undefined);
  // A frase que o menu mostra em vez de deixar o clique descobrir a recusa.
  const somenteLeitura = somenteLeituraBase;

  const report = (result: { ok: boolean; error?: string }, message: string) => {
    if (result.ok) {
      setError(null);
      setNotice(message);
    } else {
      setNotice(null);
      setError(result.error ?? "Não foi possível concluir a operação.");
    }
  };

  const changeStatus = (statusId: string) => {
    const tinhaRecorrencia = task.recurrence !== undefined;
    const result = run((data, memberId) =>
      changeTaskStatus(data, memberId, task.id, statusId),
    );
    if (result.ok) {
      setError(null);
      // A Recorrência foi transferida? A próxima ocorrência é o que a pessoa procura em seguida.
      const proxima =
        tinhaRecorrencia && result.value.recurrence === undefined
          ? spawnedOccurrenceOf(state, task.id)
          : undefined;
      setAviso({
        texto: proxima
          ? `Status alterado. Próxima ocorrência criada: ${proxima.title}.`
          : "Status alterado.",
        ...(proxima ? { abrir: proxima.id } : {}),
      });
    } else {
      setNotice(null);
      setError(result.error);
    }
  };

  // U-064: o Registro traz o texto do domínio como foi gravado ("3 Subtarefa(s) eliminada(s)", o código de regra): a ação e
  // o detalhe saem limpos para o Feed (o antes e o depois ficam crus, são valor do usuário).
  const activity = atividadesSemCodigo(state.activity.filter(
    (record) => record.objectId === task.id,
  ));
  // A contagem do cabeçalho "Atividade" — e do botão que a abre na ficha empilhada.
  const contagemDaAtividade = task.comments.filter((c) => !c.deletedAt).length + activity.length;

  const assign = (ids: readonly string[]) => {
    const current = new Set(task.assignees.map((a) => a.id));
    const added = ids.filter((id) => !current.has(id));
    const removed = task.assignees.filter((a) => !ids.includes(a.id));
    for (const id of added) {
      const result = run((data, memberId) =>
        assignTask(data, memberId, task.id, {
          kind: data.agents.some((agent) => agent.id === id)
            ? "agent"
            : "member",
          id,
        }),
      );
      if (!result.ok) {
        report(result, "");
        return;
      }
    }
    for (const assignee of removed) {
      const result = run((data, memberId) =>
        unassignTask(data, memberId, task.id, assignee),
      );
      if (!result.ok) {
        report(result, "");
        return;
      }
    }
    if (added.length > 0 || removed.length > 0) {
      setError(null);
      setNotice(
        removed.length > 0 && added.length === 0
          ? "Responsável removido."
          : "Responsáveis atualizados.",
      );
    }
  };

  // escritor-A-24 — a lixeira tem volta na própria Tarefa: "Restaurar" na faixa e no ⋯, e "Desfazer" no aviso.
  const restaurar = () => {
    const result = run((data, memberId) => restoreTask(data, memberId, task.id));
    if (result.ok) {
      setError(null);
      setNotice("Tarefa restaurada: voltou ao estado que tinha antes de ir à lixeira.");
      // r2-escritor-a-2-04: o efeito leva o foco ao título quando a Tarefa sai da lixeira (só se ele caiu).
      focoAoRestaurar.current = true;
    } else {
      setNotice(null);
      setError(result.error);
    }
  };
  const confirmTrash = () => {
    const result = run((data, memberId) => trashTask(data, memberId, task.id));
    if (result.ok) {
      setError(null);
      setAviso({ texto: "Tarefa enviada à lixeira. Ela pode ser restaurada enquanto estiver lá.", desfazer: restaurar });
    } else {
      setNotice(null);
      setError(result.error);
    }
    setConfirmingTrash(false);
  };
  // O porquê de não comentar, dito na caixa de comentário (antes: "Você não comenta nesta Tarefa.", sem razão).
  const motivoDeNaoComentar =
    effective === "naLixeira"
      ? "Esta Tarefa está na lixeira: restaure-a para comentar."
      : effective === "arquivado"
        ? "Esta Tarefa está arquivada: os comentários ficam só para leitura."
        : (taskCommentRefusal(state, memberId, task.id) ?? escritaRecusada);

  // B36 — o estado que veio de cima, com QUEM está assim: a Tarefa-mãe, a Lista, a Pasta, a Subpasta ou o Espaço.
  const causa = effective !== task.lifecycle && effective !== "ativo" ? causaDoEstado(state, task, config.path, effective) : undefined;
  const causaDaLixeira = effective === "naLixeira" ? causa : undefined;

  const filhas = state.tasks.filter((t) => t.parentTaskId === task.id);
  const vinculos = state.links.filter(
    (l) => l.fromId === task.id || l.toId === task.id,
  );
  /*
    Terceira passada · P3-5 (U-091): com o bloco CRM à vista, a seção Vínculos não repete o Contato, a Conversa nem o
    Negócio dele: o bloco já leva a cada um, e a Conversa chegava por três caminhos e o Contato por dois, com os mesmos
    endereços. O Contato do bloco é o do resumo (o sobrevivente, se foi mesclado) e o do Vínculo dele; a Conversa, a do
    Vínculo; o Negócio, o do resumo. Sem o bloco (o resumo sem Contato), nada sai: a Conversa segue alcançável por aqui.
  */
  const doBlocoCrm = (link: (typeof vinculos)[number]): boolean => {
    if (!contatoDoResumo) return false;
    const outroTipo = link.fromId === task.id ? link.toType : link.fromType;
    const outroId = link.fromId === task.id ? link.toId : link.fromId;
    if (outroTipo === "contact") return outroId === contatoDoResumo.id || outroId === vinculosDoCrm?.contatoId;
    if (outroTipo === "conversation") return conversaId !== undefined && outroId === conversaId;
    if (outroTipo === "deal") return negocioDoResumo !== undefined && outroId === negocioDoResumo.id;
    return false;
  };
  const vinculosAVista = vinculos.filter((link) => !doBlocoCrm(link));
  const camposArquivados = task.fieldValues.filter(
    (value) => value.state === "arquivado",
  );

  // O menu de ações da Tarefa: na barra da página, ou no alto da ficha no popup. Todo item tem ícone
  // (critério 3: um menu com ícone só em parte dos itens desalinha os rótulos).
  const menuDeAcoes = (
    <ActionMenu
      items={[
        // No popup da Lista, a página cheia é a primeira saída (antes, o rodapé do popup). O ícone não é o
        // do "Ampliar" do popup: as duas ações são diferentes.
        ...(modo === "popup" && paginaCheiaNoMenu
          ? [{ label: "Abrir em página cheia", icone: SquareArrowOutUpRight, onSelect: () => navegar(`/estrutura/tarefas/${task.id}`) }]
          : []),
        {
          label: "Editar título e descrição",
          icone: Pencil,
          onSelect: () => setEditing(true),
          ...(somenteLeitura ? { disabledReason: somenteLeitura } : {}),
        },
        {
          label: "Mover para outra Lista",
          icone: FolderInput,
          onSelect: () => openMove(task.id),
          ...(somenteLeitura
            ? { disabledReason: somenteLeitura }
            : task.parentTaskId !== undefined
              ? {
                  disabledReason:
                    "Uma Subtarefa só muda de Lista depois de promovida a Tarefa raiz.",
                }
              : {}),
        },
        {
          label: "Salvar como modelo",
          icone: LayoutTemplate,
          onSelect: () => setSalvandoModelo(true),
          ...(administraLista ? { disabledReason: administraLista } : {}),
        },
        {
          // Terceira passada · P3-7 (U-274): um nome só, "Link público", antes e depois de gerar (o WP4 tinha dois: o
          // mesmo gesto mudava de nome com o estado). O diálogo diz o que acontece.
          label: "Link público",
          icone: Share2,
          onSelect: () => setCompartilhando(true),
          ...(task.publicShare?.active
            ? {}
            : compartilharRecusado
              ? { disabledReason: compartilharRecusado }
              : {}),
        },
        // C35 — os atos do CRM só existem numa Lista conversacional. Terceira passada · P3-5 (U-091): sem o "Abrir na
        // Caixa de Entrada", que repetia o link à vista na linha Conversa do bloco CRM (a Conversa tinha três caminhos).
        ...(conversacional
          ? [
              {
                label: "Criar Negócio a partir desta Tarefa",
                icone: Handshake,
                onSelect: () => {
                  setFunilDoNegocio("");
                  setTituloDoNegocio(task.title);
                  setValorDoNegocio("");
                  setErroDoNegocio(null);
                  setCriandoNegocio(true);
                },
                ...(somenteLeitura
                  ? { disabledReason: somenteLeitura }
                  : resumo === undefined
                    ? { disabledReason: "Lendo o Contato e o Negócio desta Tarefa…" }
                    : !contatoDoResumo
                      ? { disabledReason: "Esta Tarefa não tem Contato vinculado." }
                      : negocioDoResumo
                        ? { disabledReason: "Esta Tarefa já tem Negócio vinculado." }
                        : {}),
              },
            ]
          : []),
        // escritor-A-32 — o fluxo manual é do pipeline financeiro: só aparece onde o Campo dele vale.
        // U-169 — e diz, numa linha, o que muda (antes o item não explicava nada).
        ...(fluxoManualSeAplica(state, task)
          ? [
              {
                label: "Usar fluxo manual",
                icone: Hand,
                detalhe: "Lança sem a automação: o Financeiro confere à mão.",
                onSelect: () => setFluxoManualAberto(true),
                ...(fluxoManualRecusado(state, memberId, task)
                  ? { disabledReason: fluxoManualRecusado(state, memberId, task) }
                  : {}),
              },
            ]
          : []),
        // §10/§11 — restaurar é escrever na Tarefa: quem não escreve (Convidado, acesso de leitura) vê o motivo antes.
        task.lifecycle === "naLixeira"
          ? { label: "Restaurar da lixeira", icone: Undo2, onSelect: restaurar, separador: true, ...(escritaRecusada ? { disabledReason: escritaRecusada } : {}) }
          : {
              label: "Enviar à lixeira",
              icone: Trash2,
              onSelect: () => setConfirmingTrash(true),
              destructive: true,
              separador: true,
              ...(effective === "naLixeira"
                ? { disabledReason: causaDaLixeira ? `Está na lixeira porque ${causaDaLixeira.quem} está.` : "Já está na lixeira." }
                : escritaRecusada
                  ? { disabledReason: escritaRecusada }
                  : {}),
            },
      ]}
    />
  );

  /*
    Terceira passada · P3-5 (U-167) — numa conta, as seções VAZIAS que ela não usa (Checklists, Subtarefas, Dependências e
    Vínculos) recolhem numa linha só, "Mais seções", fechada, no fim da ficha: abertas, eram réguas com "0" no fim do popup,
    entre o que importa. Recorrência e Anexos ficam à vista (a conta recorrente, o boleto e a nota). Aberta a linha, cada
    seção tem o "+" dela, e a que recebe algo por esse "+" continua lá enquanto a ficha estiver aberta (`abrindo`): mudar
    de lugar no meio do gesto tiraria o foco do campo. Fora de uma conta nada recolhe. A seção cuja Funcionalidade a Lista
    desliga não aparece numa conta, nem à vista nem em "Mais seções": Checklists e Subtarefas já sumiam assim, e as
    Dependências também (Contas a pagar e Contas a receber não as usam), em vez de "Mais seções Dependências e Vínculos"
    anunciar uma seção que só diria "Esta Lista não usa Dependências.".
  */
  const naReserva = new Set<SecaoRecolhida>(
    lenteFinanceira === undefined
      ? []
      : ORDEM_DAS_SECOES_RECOLHIDAS.filter((secao) =>
          secao === "checklist"
            ? config.features.checklists && (task.checklists.length === 0 || abrindo.has("checklist"))
            : secao === "subtarefa"
              ? config.features.subtarefas && (filhas.length === 0 || abrindo.has("subtarefa"))
              : secao === "dependencia"
                ? config.features.dependencias && (task.dependencies.length === 0 || abrindo.has("dependencia"))
                : vinculosAVista.length === 0,
        ),
  );

  const secaoDeChecklists = config.features.checklists ? (
    <section>
      <ReguaDeSecao
        rotulo="Checklists"
        contagem={task.checklists.length}
        {...(task.checklists.length === 0 && !abrindo.has("checklist")
          ? {
              acao: (
                <BotaoDeIcone
                  rotulo="Acrescentar Checklist"
                  icone={Plus}
                  tamanho="xs"
                  onClick={() => abrir("checklist")}
                  {...(!editavel ? { desligadoPor: escritaRecusada ?? "Esta Tarefa não está ativa." } : {})}
                />
              ),
            }
          : {})}
      />
      {task.checklists.length === 0 && !abrindo.has("checklist") ? null : (
      <div>
        {task.checklists.length === 0 ? null : (
          <div className="grid gap-4">
            {task.checklists.map((group) => {
              const countable = group.items.filter(
                (item) => item.converted === undefined,
              );
              const done = countable.filter((item) => item.done).length;
              return (
                <section key={group.id}>
                  {/* U-247 — o "Remover o Checklist" aparece no hover e no foco da régua (e sempre no toque), em vermelho. */}
                  <div className={ITEM_COM_ACOES}>
                    <ReguaDeSecao
                      rotulo={group.name}
                      acao={
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="app-meta app-numero">
                            {countable.length === 0
                              ? "Sem Item contável"
                              : `${fmt.number(done)} de ${fmt.number(countable.length)}`}
                          </span>
                          {editavel ? (
                            <span className={ACOES_DO_ITEM}>
                              <BotaoDeIcone
                                rotulo={`Remover o Checklist ${group.name}`}
                                icone={Trash2}
                                tamanho="xs"
                                perigo
                                onClick={() => setRemovendo({ checklistId: group.id })}
                              />
                            </span>
                          ) : null}
                        </span>
                      }
                    />
                  </div>
                  <ul className="pilha-solta">
                    {group.items
                      .map((item) => (
                        <li
                          key={item.id}
                          className={cn("item-solto", ITEM_COM_ACOES)}
                          data-estatico="true"
                          data-atenuado={
                            item.done || item.converted ? "true" : undefined
                          }
                        >
                          {item.converted ? (
                            <>
                              <span
                                className="app-base min-w-0 line-through [overflow-wrap:anywhere]"
                                style={{ color: "var(--texto-3)" }}
                              >
                                {item.text}
                              </span>
                              <Pilula tom="neutro">convertido</Pilula>
                              <Link
                                href={`/estrutura/tarefas/${item.converted.taskId}`}
                                className="app-sm underline"
                                style={{ color: "var(--texto)" }}
                              >
                                Abrir Subtarefa
                              </Link>
                              {editavel ? (
                                <span className={cn("ml-auto", ACOES_DO_ITEM)}>
                                  <BotaoDeIcone
                                    rotulo={`Remover o Item ${item.text}`}
                                    icone={Trash2}
                                    tamanho="xs"
                                    perigo
                                    onClick={() => setRemovendo({ checklistId: group.id, itemId: item.id })}
                                  />
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <>
                              <input
                                type="checkbox"
                                disabled={!editavel}
                                // O desligado diz por quê, no hover (a faixa da ficha diz o mesmo à vista).
                                title={!editavel ? (somenteLeitura ?? "Esta Tarefa não está ativa.") : undefined}
                                id={`item-${item.id}`}
                                checked={item.done}
                                onChange={(event) =>
                                  report(
                                    run((data, memberId) =>
                                      setChecklistItemDone(
                                        data,
                                        memberId,
                                        task.id,
                                        group.id,
                                        item.id,
                                        event.target.checked,
                                      ),
                                    ),
                                    event.target.checked
                                      ? "Item concluído."
                                      : "Item reaberto.",
                                  )
                                }
                                className="size-4 accent-[var(--acento)]"
                              />
                              <label
                                htmlFor={`item-${item.id}`}
                                className={
                                  item.done
                                    ? "app-base min-w-0 line-through [overflow-wrap:anywhere]"
                                    : "app-base min-w-0 [overflow-wrap:anywhere]"
                                }
                                style={{
                                  color: item.done
                                    ? "var(--texto-3)"
                                    : "var(--texto)",
                                }}
                              >
                                {item.text}
                              </label>
                              {item.assigneeMemberId ? (
                                <span className="app-meta">
                                  {
                                    state.members.find(
                                      (m) =>
                                        m.id === item.assigneeMemberId,
                                    )?.displayName
                                  }
                                </span>
                              ) : null}
                              {/* U-247 — Converter e Remover no hover e no foco do Item (sempre no toque); Remover por último, em vermelho. */}
                              {editavel ? (
                                <span className={cn("ml-auto", ACOES_DO_ITEM)}>
                                  <BotaoDeConversao
                                    task={task}
                                    item={item.text}
                                    onConverter={() => openConversion(group.id, item.id)}
                                  />
                                  <BotaoDeIcone
                                    rotulo={`Remover o Item ${item.text}`}
                                    icone={Trash2}
                                    tamanho="xs"
                                    perigo
                                    onClick={() => setRemovendo({ checklistId: group.id, itemId: item.id })}
                                  />
                                </span>
                              ) : null}
                            </>
                          )}
                        </li>
                      ))}
                  </ul>

                  <form
                    className="mt-2 flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const text = newItem[group.id] ?? "";
                      report(
                        run((data, memberId) =>
                          addChecklistItem(
                            data,
                            memberId,
                            task.id,
                            group.id,
                            text,
                          ),
                        ),
                        "Item acrescentado.",
                      );
                      setNewItem((current) => ({
                        ...current,
                        [group.id]: "",
                      }));
                    }}
                  >
                    <label
                      className="sr-only"
                      htmlFor={`novo-item-${group.id}`}
                    >
                      Novo Item em {group.name}
                    </label>
                    <input
                      id={`novo-item-${group.id}`}
                      value={newItem[group.id] ?? ""}
                      onChange={(event) =>
                        setNewItem((current) => ({
                          ...current,
                          [group.id]: event.target.value,
                        }))
                      }
                      placeholder="Acrescentar Item"
                      className="campo flex-1"
                    />
                    <Button
                      variant="secondary"
                      type="submit"
                      disabled={
                        (newItem[group.id] ?? "").trim() === "" ||
                        !editavel
                      }
                      disabledReason={
                        !editavel
                          ? (escritaRecusada ??
                            "Esta Tarefa não está ativa.")
                          : "Escreva o Item antes de acrescentar."
                      }
                    >
                      Acrescentar
                    </Button>
                  </form>
                </section>
              );
            })}
          </div>
        )}

        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            report(
              run((data, memberId) =>
                addChecklist(data, memberId, task.id, newChecklist),
              ),
              "Checklist acrescentado.",
            );
            setNewChecklist("");
          }}
        >
          <label className="sr-only" htmlFor="novo-checklist">
            Novo Checklist
          </label>
          <input
            id="novo-checklist"
            value={newChecklist}
            onChange={(event) => setNewChecklist(event.target.value)}
            placeholder="Nome do novo Checklist"
            // Aberto pelo "+" da régua, o campo já recebe o foco.
            autoFocus={task.checklists.length === 0}
            className="campo flex-1"
          />
          <Button
            variant="secondary"
            type="submit"
            disabled={newChecklist.trim() === "" || !editavel}
            disabledReason={
              !editavel
                ? (escritaRecusada ?? "Esta Tarefa não está ativa.")
                : "Dê um nome ao Checklist."
            }
          >
            Novo Checklist
          </Button>
        </form>
      </div>
      )}
    </section>
  ) : null;

  const secaoDeSubtarefas = config.features.subtarefas ? (
    <section>
      <ReguaDeSecao
        rotulo="Subtarefas"
        contagem={filhas.length}
        {...(filhas.length === 0 && !abrindo.has("subtarefa") && level < state.workspace.maxSubtaskDepth
          ? {
              acao: (
                <BotaoDeIcone
                  rotulo="Acrescentar Subtarefa"
                  icone={Plus}
                  tamanho="xs"
                  onClick={() => abrir("subtarefa")}
                  {...(!editavel ? { desligadoPor: escritaRecusada ?? "Esta Tarefa não está ativa." } : {})}
                />
              ),
            }
          : {})}
      />
      {filhas.length === 0 && !abrindo.has("subtarefa") && level < state.workspace.maxSubtaskDepth ? null : (
      <div>
        {filhas.length === 0 ? null : (
          <ul className="pilha-solta">
            {filhas.map((child) => {
              const situacao = statusDefinition(
                state,
                child.listId,
                child.statusId,
              );
              const pendente = naoConfirmados.has(child.id);
              const conteudo = (
                <>
                  <TextoTruncado
                    className="app-base min-w-0 flex-1"
                    style={{ color: pendente ? "var(--texto-4)" : "var(--texto)" }}
                  >
                    {child.title}
                  </TextoTruncado>
                  {situacao ? (
                    <Pilula cor={situacao.color} className="shrink-0">
                      {situacao.name}
                    </Pilula>
                  ) : null}
                </>
              );
              return (
                <li key={child.id}>
                  {pendente ? (
                    <span aria-busy="true" title="Salvando…" className="item-solto">
                      {conteudo}
                      <span className="sr-only">Salvando…</span>
                    </span>
                  ) : (
                    <Link href={`/estrutura/tarefas/${child.id}`} className="item-solto">
                      {conteudo}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {level >= state.workspace.maxSubtaskDepth ? (
          <p className="app-meta mt-2">
            Limite de {contagem(state.workspace.maxSubtaskDepth, "nível", "níveis")} de
            Subtarefa, definido no Espaço de Trabalho.
          </p>
        ) : (
          <form
            className="mt-3 flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const result = run((data, memberId) =>
                createTask(data, memberId, {
                  listId: task.listId,
                  title: newSubtask,
                  parentTaskId: task.id,
                  ...(tipoDaSubtarefa ? { taskTypeId: tipoDaSubtarefa } : {}),
                }),
              );
              if (result.ok) {
                setError(null);
                setNotice(`Subtarefa criada: ${result.value.title}.`);
                setNewSubtask("");
              } else {
                setNotice(null);
                setError(result.error);
              }
            }}
          >
            <label className="sr-only" htmlFor="nova-subtarefa">
              Nova Subtarefa
            </label>
            {/* O Tipo da Subtarefa, quando a Lista enxerga mais de um. */}
            {/* escritor-A-36 — a nova Subtarefa nasce com o Tipo da mãe, não com o último Tipo criado na Lista. */}
            <SeletorDeTipoDeTarefa
              id="tipo-da-nova-subtarefa"
              state={state}
              listId={task.listId}
              value={tipoDaSubtarefa}
              onChange={setTipoDaSubtarefa}
              padrao={task.taskTypeId}
              largura="14rem"
            />
            <input
              id="nova-subtarefa"
              value={newSubtask}
              onChange={(event) => setNewSubtask(event.target.value)}
              placeholder="Título da nova Subtarefa"
              autoFocus={filhas.length === 0}
              className="campo flex-1"
            />
            <Button
              variant="secondary"
              type="submit"
              disabled={newSubtask.trim() === "" || !editavel}
              disabledReason={
                !editavel
                  ? (escritaRecusada ?? "Esta Tarefa não está ativa.")
                  : "Escreva o título antes de criar."
              }
            >
              Nova Subtarefa
            </Button>
          </form>
        )}
      </div>
      )}
    </section>
  ) : null;

  // U-167 — numa conta, a Lista que não usa Dependências não as mostra em lugar nenhum (como Checklists e Subtarefas,
  // acima); fora da lente a seção segue dizendo "Esta Lista não usa Dependências.".
  const secaoDeDependencias = lenteFinanceira !== undefined && !config.features.dependencias ? null : (
    <section>
      <ReguaDeSecao
        rotulo="Dependências"
        contagem={task.dependencies.length}
        {...(config.features.dependencias && task.dependencies.length === 0 && !abrindo.has("dependencia") && editavel
          ? { acao: <BotaoDeIcone rotulo="Acrescentar Dependência" icone={Plus} tamanho="xs" onClick={() => abrir("dependencia")} /> }
          : {})}
      />
      {config.features.dependencias ? (
        task.dependencies.length === 0 && !abrindo.has("dependencia") ? null : (
          <TaskDependencies
            task={task}
            report={report}
            readOnly={!editavel}
            semVazio
            // P3-7 (r2-escritor-a-2-04): aberta pelo "+" da régua, o foco vai ao formulário (o "+" sai da tela).
            focarAoMontar={abrindo.has("dependencia")}
          />
        )
      ) : (
        <p className="app-meta px-1">Esta Lista não usa Dependências.</p>
      )}
    </section>
  );

  const secaoDeVinculos = (
    <section>
      <ReguaDeSecao rotulo="Vínculos" contagem={vinculosAVista.length} />
      {/* Sem Vínculo, só a régua com o zero: a seção não tem o que criar aqui. */}
      {vinculosAVista.length === 0 ? null : (
        <ul className="pilha-solta">
          {vinculosAVista.map((link) => {
            const otherType =
              link.fromId === task.id ? link.toType : link.fromType;
            const otherId =
              link.fromId === task.id ? link.toId : link.fromId;
            /*
              O nome vem de `POST /crm/nomes` (15-25). `null` é "Registro
              indisponível": o registro não existe neste Espaço ou o Papel
              não o lê, e a tela não diz qual das duas (T-15-61). Outros
              tipos de Vínculo (Tarefa, Documento…) não têm nome aqui.
            */
            const ehDoCrm = otherType === "deal" || otherType === "contact" || otherType === "conversation";
            const nomeDaApi = ehDoCrm ? nomeDe(nomesDosVinculos, otherType, otherId) : undefined;
            // Com nome há atalho para o registro; "Carregando…" e "Registro indisponível" não o têm.
            const label = !ehDoCrm
              ? undefined
              : (nomeDaApi ?? (nomeDaApi === undefined && nomesDosVinculos.carregando ? "Carregando…" : NOME_INDISPONIVEL));
            const href =
              otherType === "deal"
                ? `/crm/negocios/${otherId}`
                : otherType === "contact"
                  ? `/crm/contatos/${otherId}`
                  : otherType === "conversation"
                    ? `/crm/caixa-de-entrada/${otherId}`
                    : undefined;
            /*
              O alvo pode ter sido eliminado: mostrar o identificador
              interno no lugar do nome não diz nada a ninguém.
            */
            const conteudo = (
              <span
                className="app-base min-w-0 flex-1 truncate"
                style={{ color: "var(--texto)" }}
              >
                <span style={{ color: "var(--texto-3)" }}>
                  {OBJECT_TYPE_LABEL[otherType] ?? otherType} ·{" "}
                </span>
                {label === undefined ? (
                  <span style={{ color: "var(--texto-3)" }}>
                    registro não encontrado
                  </span>
                ) : typeof nomeDaApi === "string" ? (
                  label
                ) : (
                  <span style={{ color: "var(--texto-3)" }}>{label}</span>
                )}
              </span>
            );
            return (
              <li key={link.id}>
                {typeof nomeDaApi === "string" && href ? (
                  <Link href={href} className="item-solto">
                    {conteudo}
                  </Link>
                ) : (
                  <span className="item-solto" data-estatico="true">
                    {conteudo}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  return (
    <div className={modo === "popup" ? "flex min-h-0 flex-1 flex-col" : "flex h-full flex-col"}>
      {modo === "pagina" ? (
      <PageHeader
        path={config.path.map((node, index) => (
          <span key={node.id}>
            {index > 0 ? " › " : ""}
            {memberReachesContainer(state, memberId, node.type, node.id) ? (
              <Link
                href={
                  node.type === "space"
                    ? `/estrutura/espacos/${node.id}`
                    : node.type === "folder"
                      ? `/estrutura/pastas/${node.id}`
                      : `/estrutura/listas/${node.id}`
                }
                className="hover:underline"
              >
                {node.name}
              </Link>
            ) : (
              // A Pessoa da conta chega à Tarefa por concessão direta: o caminho é só rótulo.
              <span>{node.name}</span>
            )}
          </span>
        ))}
        title={task.title}
        seal={<StateSeal state={effective} genero="feminino" />}
        actions={menuDeAcoes}
      />
      ) : null}

      {task.lifecycle === "naLixeira" ? (
        <p role="status" className="app-base flex shrink-0 flex-wrap items-center gap-2 px-4 py-2" style={FAIXA_DE_AVISO}>
          <span className="min-w-0 flex-1">
            Esta Tarefa está na lixeira e é só leitura. Restaurar devolve o estado que ela tinha antes.
          </span>
          {/* §10/§11 — quem não escreve na Tarefa vê o motivo antes do clique, não o erro depois. */}
          <Button
            size="sm"
            icon={<Icone de={Undo2} tamanho="xs" />}
            onClick={restaurar}
            disabled={escritaRecusada !== undefined}
            disabledReason={escritaRecusada ?? ""}
          >
            Restaurar
          </Button>
        </p>
      ) : null}

      {causa ? (
        <p className="app-base shrink-0 px-4 py-2" style={FAIXA_DE_AVISO}>
          {effective === "arquivado" ? "Arquivada" : "Na lixeira"} porque {causa.rotulo}{" "}
          <Link href={causa.href} className="underline">
            <em>{causa.nome}</em>
          </Link>{" "}
          está {effective === "arquivado" ? (causa.feminino ? "arquivada" : "arquivado") : "na lixeira"}.{" "}
          {effective === "naLixeira" ? (
            <Link href={causa.origem ? `/configuracoes/lixeira?origem=${causa.origem}` : "/configuracoes/lixeira"} className="underline">
              Restaurar na Lixeira
            </Link>
          ) : null}
        </p>
      ) : null}

      {escritaRecusada && effective === "ativo" ? (
        <p className="app-base shrink-0 px-4 py-2" style={FAIXA_DE_AVISO}>
          Somente leitura: {escritaRecusada}
          {camposDeConvidado
            ? ` Você pode preencher ${camposDeConvidado.map((id) => state.fieldDefinitions.find((d) => d.id === id)?.name ?? id).join(" e ")} e comentar.`
            : comenta
              ? " Você pode comentar."
              : ""}
        </p>
      ) : null}

      {modo === "pagina" && lenteFinanceira && acaoDaConta && effective !== "naLixeira" ? (
        // U-205 — a página cheia da conta tem a ação principal do rodapé do popup (Autorizar pagamento, Marcar como
        // paga…), com a confirmação e o motivo à vista quando desligada. Fora do cabeçalho (sticky com z-index): a
        // confirmação que ela abre não pode morar lá (Lei 2). Na lixeira (a conta ou o que a contém) a faixa não
        // aparece: a da lixeira, logo acima, já diz que é só leitura e tem a volta (Restaurar), e a ação desligada
        // repetiria a mesma frase.
        <div
          role="group"
          aria-label="Ação da conta"
          className="flex shrink-0 flex-wrap items-center justify-end gap-x-3 gap-y-1 px-4 py-2"
          style={{ borderBottom: "1px solid var(--linha)" }}
        >
          {acaoDaConta({ task, report })}
        </div>
      ) : null}

      {/*
        Terceira passada · P3-5 (U-167, U-169) — a página cheia da conta tem o Resumo do popup (o Valor, o Vencimento, quem
        recebe, a forma e a Empresa, e o aviso do vencimento que diverge do Campo "Data Vencimento"), fora do que rola, logo
        depois da faixa da ação: antes o Valor só aparecia no segundo quadro de rolagem. Também na lixeira e arquivada: é
        só leitura.
      */}
      {modo === "pagina" && lenteFinanceira && resumoDaConta ? resumoDaConta(task) : null}

      {modo === "pagina" ? (
        <MoveTaskDialog
          taskId={movingTaskId}
          onClose={closeMove}
          onDone={(text) => {
            setError(null);
            setNotice(text);
          }}
        />
      ) : null}

      <SaveTemplateDialog
        kind="tarefa"
        sourceId={task.id}
        open={salvandoModelo}
        onClose={() => setSalvandoModelo(false)}
        report={report}
      />
      <ShareTaskDialog
        task={task}
        open={compartilhando}
        onClose={() => setCompartilhando(false)}
        report={report}
        permitido={compartilharRecusado}
        revogarRecusado={revogarRecusado}
      />
      <DialogoFluxoManual
        task={task}
        open={fluxoManualAberto}
        onClose={() => setFluxoManualAberto(false)}
        report={report}
      />
      {task.listId === CP.listId ? (
        <DialogoLancamentoNoOmie
          task={task}
          open={lancamentoNoOmieAberto}
          onClose={() => setLancamentoNoOmieAberto(false)}
          report={report}
        />
      ) : null}
      {lenteFinanceira ? (
        <ConfirmDialog
          open={confirmandoStatus !== null}
          title={`Mover para “${confirmandoStatus?.name ?? ""}”: “${task.title}”?`}
          description={`${fmt.money({ amount: valorDaConta(task), currency: "BRL" })} · ${task.dueDate ? `vence ${fmt.taskDate(task.dueDate)}` : "sem vencimento"}. Passa pelas regras da Lista e fica na Atividade.`}
          confirmLabel="Mover"
          onConfirm={() => {
            if (confirmandoStatus) changeStatus(confirmandoStatus.id);
            setConfirmandoStatus(null);
          }}
          onCancel={() => setConfirmandoStatus(null)}
        />
      ) : null}
      {/* C35 — o Negócio nasce do Contato da Tarefa, na 1ª Etapa do Funil, já vinculado a ela (14-16: `POST .../negocio/novo`). */}
      {contatoDoResumo ? (
        <ConfirmDialog
          modo="formulario"
          open={criandoNegocio}
          title="Criar Negócio a partir desta Tarefa"
          // U-014 — a regra do Funil é dita uma vez só, na ajuda do campo Funil (ou no aviso de quem não tem Funil).
          description={`O Negócio nasce com ${contatoDoResumo.nome} como Contato e fica vinculado a esta Tarefa.`}
          confirmLabel="Criar Negócio"
          wide
          {...(criandoNegocioNaApi
            ? { confirmDisabledReason: "Criando…" }
            : semFunil
              ? { confirmDisabledReason: "Crie um Funil primeiro." }
              : funilDoNegocio === ""
                ? { confirmDisabledReason: "Escolha o Funil." }
                : valorDoNegocioDecimal === null
                  ? { confirmDisabledReason: MENSAGEM_DO_VALOR_DO_NEGOCIO }
                  : {})}
          confirmCarregando={criandoNegocioNaApi}
          onConfirm={() => {
            if (valorDoNegocioDecimal === null) return;
            setErroDoNegocio(null);
            setCriandoNegocioNaApi(true);
            void criarNegocioDaTarefa(task.id, {
              funilId: funilDoNegocio,
              ...(tituloDoNegocio.trim() ? { titulo: tituloDoNegocio.trim() } : {}),
              // O texto decimal da api ("1500.50"), nunca o que a pessoa digitou ("1.500,50").
              ...(valorDoNegocioDecimal !== undefined ? { valor: valorDoNegocioDecimal } : {}),
            })
              // A5: o `GET /estado` traz o Vínculo novo; se ele falhar o Negócio já existe e a revisão do Espaço alcança o store depois.
              .then(async ({ negocio }) => {
                await rehidratar().catch(() => undefined);
                setCriandoNegocio(false);
                report({ ok: true }, `Negócio criado: ${negocio.titulo}.`);
              })
              .catch((falha: unknown) => setErroDoNegocio(falha instanceof ErroDeApi ? falha.message : "Não foi possível criar o Negócio. Tente de novo."))
              .finally(() => setCriandoNegocioNaApi(false));
          }}
          onCancel={() => setCriandoNegocio(false)}
        >
          <div className="grid gap-4">
            {semFunil ? (
              // D-15-13: um Espaço novo nasce sem Funil; o seletor vazio não diz o que fazer.
              <p role="status" className="app-base rounded-[var(--r-controle)] px-3 py-2" style={AVISO_EM_CAIXA}>
                Este Espaço ainda não tem Funil, e o Negócio nasce na primeira Etapa de um.{" "}
                <Link href="/crm/funis" onNavigate={() => marcarSeMuda("/crm/funis")} className="underline">
                  Crie seu primeiro Funil
                </Link>{" "}
                e volte para criar o Negócio.
              </p>
            ) : (
              <Field label="Funil" required hint="O Negócio nasce na primeira Etapa do Funil.">
                {(id) => (
                  <Select
                    id={id}
                    value={funilDoNegocio}
                    onChange={setFunilDoNegocio}
                    placeholder={funisDasTabelas.data === undefined ? "Carregando os Funis…" : "Escolha o Funil"}
                    options={(funisDasTabelas.data?.itens ?? []).map((f) => ({ value: f.funil.id, label: f.funil.nome }))}
                  />
                )}
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Título" hint="Se ficar vazio, usa o título da Tarefa.">
                {(id) => <TextInput id={id} value={tituloDoNegocio} onChange={setTituloDoNegocio} placeholder={task.title} />}
              </Field>
              {/*
                U-014 — texto com teclado decimal, não `type=number`: o campo numérico do navegador lia "1.500" como 1,5
                sem aviso. A regra é a do Novo Negócio (`valorDigitadoParaDecimal`): "1.500" é mil e quinhentos,
                "1.234,50" e "1234.50" também valem; a prévia mostra o valor em reais e o que a regra recusa vira erro.
              */}
              <Field
                label="Valor em reais"
                hint="Opcional. Ex.: 1.234,50"
                {...(valorDoNegocioDecimal === null ? { error: MENSAGEM_DO_VALOR_DO_NEGOCIO } : {})}
              >
                {(id) => (
                  <>
                    <input
                      id={id}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={valorDoNegocio}
                      onChange={(evento) => setValorDoNegocio(evento.target.value)}
                      aria-invalid={valorDoNegocioDecimal === null}
                      {...(valorDoNegocioDecimal ? { "aria-describedby": `${id}-previa` } : {})}
                      className="campo alvo-toque app-numero"
                    />
                    {valorDoNegocioDecimal ? (
                      <p id={`${id}-previa`} data-previa-do-valor="" className="app-sm app-numero mt-1" style={{ color: "var(--texto-2)" }}>
                        {fmt.money({ amount: Number(valorDoNegocioDecimal), currency: "BRL" })}
                      </p>
                    ) : null}
                  </>
                )}
              </Field>
            </div>
            {erroDoNegocio ? (
              <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
                {erroDoNegocio}
              </p>
            ) : null}
          </div>
        </ConfirmDialog>
      ) : null}
      {/* 14-16 (3.3.5): trocar o Canal confirma aqui, porque pode pedir a primeira Mensagem (D-07). */}
      {contatoDoResumo && canalNovo !== null ? (
        <ConfirmDialog
          modo="formulario"
          open
          title="Trocar o Canal da Tarefa"
          description={`A Tarefa passa a conversar com ${contatoDoResumo.nome} por ${canaisDasTabelas.data?.itens.find((c) => c.id === canalNovo)?.nome ?? "outro Canal"}.`}
          confirmLabel="Trocar o Canal"
          wide
          {...(trocandoCanal
            ? { confirmDisabledReason: "Trocando…" }
            : conversaDoCanalNovo.conversa === undefined && conversaDoCanalNovo.erro === undefined
              ? { confirmDisabledReason: "Conferindo a Conversa deste Contato neste Canal…" }
              : pedeMensagemDoCanal && modeloDoCanal.oficial
                ? modeloDoCanal.motivo !== undefined
                  ? { confirmDisabledReason: modeloDoCanal.motivo }
                  : {}
                : pedeMensagemDoCanal && mensagemDoCanal.trim() === ""
                  ? { confirmDisabledReason: "Escreva a primeira Mensagem." }
                  : {})}
          confirmCarregando={trocandoCanal}
          onConfirm={() => {
            const pedeMensagem = conversaDoCanalNovo.conversa === null || conversaDoCanalNovo.erro !== undefined;
            setErroDoCanal(null);
            setTrocandoCanal(true);
            void trocarCanalDaTarefa(task.id, {
              canalId: canalNovo,
              // O campo só aparece sem Conversa aberta no Canal novo; com ela o corpo não leva a Mensagem. No WhatsApp oficial é o modelo escolhido.
              ...(pedeMensagem && modeloDoCanal.oficial && modeloDoCanal.escolha.pedido
                ? { mensagem: { conteudo: "", modeloId: modeloDoCanal.escolha.pedido.modeloId, variaveis: modeloDoCanal.escolha.pedido.variaveis } }
                : pedeMensagem && mensagemDoCanal.trim()
                  ? { mensagem: { conteudo: mensagemDoCanal.trim() } }
                  : {}),
            })
              // A5: o `GET /estado` traz o Vínculo novo; se ele falhar a troca já valeu e a revisão do Espaço alcança o store depois.
              .then(async ({ mudou }) => {
                await rehidratar().catch(() => undefined);
                setCanalNovo(null);
                setMensagemDoCanal(""); setGeracaoDoCanal((g) => g + 1);
                // O fio segue o novo Canal em vez de ficar na aba anterior.
                setCanalDoFio(null);
                report({ ok: true }, mudou ? "Canal alterado." : "A Tarefa já conversava por este Canal.");
              })
              .catch((falha: unknown) => {
                modeloDoCanal.aprenderDaRecusa(falha);
                setErroDoCanal({
                  texto: falha instanceof ErroDeApi ? falha.message : "Não foi possível trocar o Canal. Tente de novo.",
                  campo: falha instanceof ErroDeApi ? falha.campo : undefined,
                });
              })
              .finally(() => setTrocandoCanal(false));
          }}
          onCancel={() => {
            setCanalNovo(null);
            setMensagemDoCanal(""); setGeracaoDoCanal((g) => g + 1);
            setErroDoCanal(null);
          }}
        >
          <div className="grid gap-4">
            {pedeMensagemDoCanal && modeloDoCanal.oficial ? (
              modeloDoCanal.paraEscolher.length > 0 ? (
                <SeletorDeModelo
                  key={`${canalNovo}:${geracaoDoCanal}`}
                  modelos={modeloDoCanal.paraEscolher}
                  primeiroNome={contatoDoResumo.nome.split(" ")[0]}
                  disabled={trocandoCanal}
                  erro={erroDoCanal?.campo === "variaveis" || erroDoCanal?.campo === "modeloId" ? erroDoCanal : null}
                  onChange={modeloDoCanal.aoEscolher}
                />
              ) : (
                <p data-sem-modelo="true" className="app-base" style={{ color: "var(--aviso)" }}>
                  {modeloDoCanal.motivo}
                </p>
              )
            ) : conversaDoCanalNovo.conversa === null || conversaDoCanalNovo.erro !== undefined ? (
              <Field
                label="Primeira Mensagem"
                required
                hint="Este Contato não tem Conversa aberta neste Canal: a Conversa nasce com esta Mensagem."
                {...(erroDoCanal?.campo === "mensagem" ? { error: erroDoCanal.texto } : {})}
              >
                {(id) => <TextArea id={id} value={mensagemDoCanal} onChange={setMensagemDoCanal} rows={3} required placeholder="O que você quer dizer ao Contato" />}
              </Field>
            ) : null}
            {erroDoCanal && !(modeloDoCanal.oficial && (erroDoCanal.campo === "variaveis" || erroDoCanal.campo === "modeloId")) && (erroDoCanal.campo !== "mensagem" || conversaDoCanalNovo.conversa !== null) ? (
              <p role="alert" className="app-base" style={{ color: "var(--erro)" }}>
                {erroDoCanal.texto}
              </p>
            ) : null}
          </div>
        </ConfirmDialog>
      ) : null}
      <ConfirmDialog
        open={confirmingTrash}
        title={`Enviar “${task.title}” à lixeira?`}
        description={`A Tarefa sai das Visualizações e pode ser restaurada por ${contagem(state.workspace.trashPolicy.retentionDays, "dia", "dias")}, voltando ao estado que tinha antes. As Subtarefas vão junto.`}
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={confirmTrash}
        onCancel={() => setConfirmingTrash(false)}
      />

      {converting ? (
        <DialogoDeConversao
          task={task}
          checklistId={converting.checklistId}
          itemId={converting.itemId}
          onFechar={closeConversion}
          onConvertida={({ id, title }) => {
            setError(null);
            setAviso({ texto: `Item convertido em Subtarefa: ${title}.`, abrir: id });
          }}
          onErro={(mensagem) => {
            setNotice(null);
            setError(mensagem);
          }}
        />
      ) : null}

      {removendo ? (() => {
        const grupo = task.checklists.find((c) => c.id === removendo.checklistId);
        const item = removendo.itemId ? grupo?.items.find((i) => i.id === removendo.itemId) : undefined;
        const itensDoGrupo = grupo?.items.length ?? 0;
        if (!grupo || (removendo.itemId && !item)) return null;
        return (
          <ConfirmDialog
            open
            title={item ? `Remover o Item “${item.text}”?` : `Remover o Checklist “${grupo.name}”?`}
            description={
              item
                ? `Não há lixeira de Item: a remoção é definitiva, e o texto fica só no Registro de Atividade.${item.converted ? " A Subtarefa que nasceu dele continua existindo." : ""}`
                : `Não há lixeira de Checklist: a remoção é definitiva, e o conteúdo fica só no Registro de Atividade.${
                    itensDoGrupo > 0 ? ` ${itensDoGrupo === 1 ? "O Item vai" : `Os ${formatarNumero(itensDoGrupo)} Itens vão`} junto.` : ""
                  }`
            }
            confirmLabel="Remover"
            destructive
            onConfirm={() => {
              report(
                run((data, memberId) =>
                  item
                    ? removeChecklistItem(data, memberId, task.id, grupo.id, item.id)
                    : removeChecklist(data, memberId, task.id, grupo.id),
                ),
                item ? "Item removido." : "Checklist removido.",
              );
              setRemovendo(null);
            }}
            onCancel={() => setRemovendo(null)}
          />
        );
      })() : null}

      {/* A ficha no centro, a Atividade à direita — como no ClickUp. Abaixo de xl
          a Atividade fica embaixo, com altura própria. O contêiner tem nome
          (`ficha`) porque o ConversationThread lê a largura dele para saber
          que está empilhado sob a ficha. */}
      <div className="@container/ficha flex min-h-0 flex-1">
      {/*
        Na ficha conversacional empilhada a coluna é quem rola COMO UM TODO
        quando ficha e Conversa não cabem juntas (a Conversa exige o seu
        mínimo; a ficha, o dela): melhor a coluna rolar do que a ficha virar
        uma fresta ou o compositor sumir atrás da Atividade. Nas colunas
        (@4xl) a coluna não rola: cada região rola por si, como sempre.
      */}
      <div
        className={cn(
          "flex min-h-0 flex-1 flex-col @4xl:flex-row",
          fichaConversacional && "overflow-y-auto @4xl:overflow-visible",
        )}
      >
      {/*
        Empilhada, a ficha fica com o que sobra do trilho — mas nunca menos
        que três quartos do mínimo do fio (o Tipo, o título e a descrição):
        abaixo disso é a coluna inteira que rola, não a ficha que some.
      */}
      <CorpoDeTela
        {...(fichaConversacional
          ? { className: "@max-4xl:min-h-[calc(var(--conversa-empilhada-min)*0.75)]" }
          : {})}
      >
        {/* Terceira passada · P3-7 (U-239): os avisos flutuam no pé do corpo (`AvisosFlutuantes`, filho direto do
            `CorpoDeTela`, como nas fichas do CRM, na Lista, na Pasta e no Espaço). No fluxo, o aviso grudava no topo da
            ficha e empurrava a linha Datas uns 58 px enquanto se digitava a data, e o X tinha 14 por 20 px. */}
        <AvisosFlutuantes>
          {aviso ? (
            <Toast
              key={aviso.texto}
              tone="success"
              onDismiss={() => setAviso(null)}
              {...(aviso.desfazer
                ? {
                    acao: (
                      <Button size="sm" variant="ghost" onClick={aviso.desfazer}>
                        Desfazer
                      </Button>
                    ),
                  }
                : {})}
            >
              {aviso.texto}
              {aviso.abrir ? (
                <>
                  {" "}
                  <Link
                    href={`/estrutura/tarefas/${aviso.abrir}`}
                    className="underline"
                  >
                    Abrir
                  </Link>
                </>
              ) : null}
            </Toast>
          ) : null}
          {error ? (
            <Toast tone="error" onDismiss={() => setError(null)}>
              {error}
            </Toast>
          ) : null}
        </AvisosFlutuantes>

        <div className="@container mx-auto w-full max-w-4xl">
          {/* ───────────────────────── o tipo, o identificador, os anexos ─── */}
          <div className="flex flex-wrap items-center gap-2">
            <Pilula cor={corDeTipo(tipoDaTarefa?.icon)} className="gap-1.5">
              <Icone de={iconeDeTipo(tipoDaTarefa?.icon)} tamanho="xs" />
              {tipoDaTarefa?.name ?? "Tarefa"}
            </Pilula>
            {task.readableId ? <span className="identificador">{task.readableId}</span> : null}
            {isOverdue(state, task, new Date()) ? (
              <ConditionMarker tone="danger">Vencida</ConditionMarker>
            ) : null}
            {isBlocked(state, task) ? (
              <ConditionMarker tone="warning">Bloqueada</ConditionMarker>
            ) : null}
            {task.attachments.length > 0 ? (
              <span className="app-meta flex items-center gap-1">
                <Icone de={Paperclip} tamanho="xs" />
                {fmt.number(task.attachments.length)}
              </span>
            ) : null}
            {modo === "popup" ? (
              <span className="ml-auto flex items-center gap-2">
                <StateSeal state={effective} genero="feminino" />
                {menuDeAcoes}
              </span>
            ) : null}
          </div>

          {/* ───────────────────────── o título e a descrição ─────────────── */}
          {editing && editavel ? (
            // U-248 — no lugar: o editor ocupa o título e a descrição, e a Atividade continua à vista ao lado.
            <div className="mt-3 rounded-[var(--r-controle)] px-2 py-2" style={{ background: "var(--superficie-2)" }}>
              <TaskTitleDescriptionEditor task={task} report={report} onClose={fecharEdicao} noLugar />
            </div>
          ) : (
          <>
          {editavel ? (
            /*
              O título é o `<h1>` com o botão DENTRO (um heading não mora num botão). Sem fundo de campo no hover nem no
              foco (U-188: com o ponteiro parado onde o popup abre, o título parecia um campo selecionado): o lápis
              aparece no hover e no foco, e o botão diz o que faz pela descrição.
            */
            <>
              <h1 className="ed-display mt-3 px-2 py-1">
                <button
                  ref={tituloRef}
                  type="button"
                  onClick={() => setEditing(true)}
                  aria-describedby={idDaDicaDoTitulo}
                  className="group/titulo flex w-full items-start gap-2 rounded-[var(--r-controle)] text-left"
                  style={{ cursor: "text" }}
                >
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{task.title}</span>
                  <Icone
                    de={Pencil}
                    tamanho="sm"
                    className="mt-2 opacity-0 group-hover/titulo:opacity-100 group-focus-visible/titulo:opacity-100"
                    style={{ color: "var(--texto-3)" }}
                  />
                </button>
              </h1>
              <span id={idDaDicaDoTitulo} hidden>
                Editar título e descrição
              </span>
            </>
          ) : (
            <h1 ref={tituloSemEdicao} className="ed-display mt-3 px-2 py-1 [overflow-wrap:anywhere]">
              {task.title}
            </h1>
          )}
          {task.description ? (
            editavel ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="app-base mt-1 block w-full whitespace-pre-wrap rounded-[var(--r-controle)] px-2 py-1 text-left transition-colors hover:bg-[var(--superficie-hover)]"
                style={{ color: "var(--texto-1)" }}
                aria-describedby={idDaDicaDoTitulo}
              >
                <DescricaoDaTarefa task={task} />
              </button>
            ) : (
              <p className="app-base mt-1 whitespace-pre-wrap px-2 py-1" style={{ color: "var(--texto-1)" }}>
                <DescricaoDaTarefa task={task} />
              </p>
            )
          ) : editavel ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="app-base mt-1 block rounded-[var(--r-controle)] px-2 py-1 text-left transition-colors hover:bg-[var(--superficie-hover)]"
              style={{ color: "var(--texto-4)" }}
            >
              Adicionar descrição…
            </button>
          ) : null}
          </>
          )}
          <p className="app-meta mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-2">
            <span>
              Criada por {authorLabel(state, task.createdBy)} {fmt.relative(task.createdAt)}
            </span>
            {level > 0 ? <span>Subtarefa · nível {level}</span> : null}
          </p>

          {/* ───────────────────────── as propriedades, em duas colunas ────── */}
          {/* U-188 — uma grade só, com as linhas divididas pelas duas colunas (`GradeDePropriedades`). */}
          <GradeDePropriedades
            className="mt-5"
            esquerda={[
              [
                "status",
                <LinhaDeProp
                  key="status"
                  icone={CircleDot}
                  rotulo="Status"
                  cor={definition?.color}
                  controle={
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <StatusPicker
                        options={[...config.statusSet.definitions]
                          .sort((a, b) => a.order - b.order)
                          .map((option) => ({
                            id: option.id,
                            name: option.name,
                            category: option.category,
                            color: option.color,
                          }))}
                        value={task.statusId}
                        onChange={(statusId) => {
                          const alvo = config.statusSet.definitions.find((d) => d.id === statusId);
                          if (lenteFinanceira && alvo) setConfirmandoStatus({ id: alvo.id, name: alvo.name });
                          else changeStatus(statusId);
                        }}
                        {...(blockReason ? { terminalBlockReason: blockReason } : {})}
                        optionBlockReason={(optionId) => limparMotivoDoDominio(statusOptionRefusal(state, memberId, task, optionId))}
                        readOnly={!editavel}
                        readOnlyReason={
                          effective !== "ativo"
                            ? // Terceira passada · P3-5 (U-177): numa conta, o motivo da conta (o mesmo do rodapé e das
                              // ações da linha), não o da Tarefa.
                              lenteFinanceira
                              ? effective === "arquivado"
                                ? MOTIVO_DA_CONTA_ARQUIVADA
                                : MOTIVO_DA_CONTA_NA_LIXEIRA
                              : `Esta Tarefa está ${effective === "arquivado" ? "arquivada" : "na lixeira"} e é somente leitura.`
                            : (escritaRecusada ?? "")
                        }
                      />
                      {/* Fase 6 — o estado da Conferência do Resumo, lido do domínio (só em conta a pagar). */}
                      <PilulaDaConferencia task={task} />
                    </span>
                  }
                />,
              ],
              [
                "datas",
                <LinhaDeProp
                  key="datas"
                  icone={CalendarDays}
                  rotulo="Datas"
                  // Terceira passada · P3-5 (U-188): a data que quebra em duas linhas não leva o rótulo para o meio do bloco.
                  quebra
                  valor={
                    task.startDate || task.dueDate ? (
                      // U-169 — a ponta que falta diz o que falta ("sem início"), apagada como o vazio: "Início" em branco
                      // parecia uma data. U-188 — as duas pontas quebram dentro da coluna, sem passar por cima da vizinha.
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2">
                        <span className="min-w-0" style={task.startDate ? undefined : { color: "var(--texto-4)" }}>
                          {/* U-064: a ponta que abre a linha começa com maiúscula ("Sem início → 05/12/2026"). */}
                          {task.startDate ? fmt.taskDate(task.startDate) : "Sem início"}
                        </span>
                        <Icone de={ArrowRight} tamanho="xs" style={{ color: "var(--texto-4)" }} />
                        <span
                          className="min-w-0"
                          style={{ color: task.dueDate ? (isOverdue(state, task, new Date()) ? "var(--erro)" : undefined) : "var(--texto-4)" }}
                        >
                          {task.dueDate ? fmt.taskDate(task.dueDate) : "sem vencimento"}
                        </span>
                      </span>
                    ) : (
                      "Vazio"
                    )
                  }
                  vazio={!task.startDate && !task.dueDate}
                  editavel={editavel}
                  motivo={somenteLeitura}
                  editor={
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="w-44 max-w-full">
                        <TaskAttributeEditors task={task} report={report} features={config.features} apenas="inicio" rotulo="Data de início" />
                      </span>
                      <Icone de={ArrowRight} tamanho="xs" style={{ color: "var(--texto-4)" }} />
                      <span className="w-44 max-w-full">
                        <TaskAttributeEditors task={task} report={report} features={config.features} apenas="vencimento" rotulo="Data de vencimento" />
                      </span>
                    </span>
                  }
                />,
              ],
              // Terceira passada · P3-5 (U-167): numa conta ninguém estima minutos (como o Rastrear tempo, U-169).
              config.features.estimativa && lenteFinanceira === undefined
                ? [
                    "estimativa",
                    <LinhaDeProp
                      key="estimativa"
                      icone={Hourglass}
                      rotulo="Estimativa de tempo"
                      valor={task.estimate !== undefined ? `${fmt.number(task.estimate)} min` : "Vazio"}
                      vazio={task.estimate === undefined}
                      editavel={editavel}
                      motivo={somenteLeitura}
                      editor={
                        <span className="block w-40 max-w-full">
                          <TaskAttributeEditors task={task} report={report} features={config.features} apenas="estimativa" rotulo="Estimativa de tempo, em minutos" />
                        </span>
                      }
                    />,
                  ]
                : null,
              [
                "tags",
                // U-035 — um termo só: "Tags", como o Catálogo (Configurações › Tags) e o campo do editor.
                <LinhaDeProp
                  key="tags"
                  icone={Tag}
                  rotulo="Tags"
                  valor={
                    task.tagIds.length === 0 ? (
                      "Vazio"
                    ) : (
                      <span className="flex min-w-0 flex-wrap gap-1">
                        {task.tagIds.map((id) => {
                          const tag = state.tags.find((t) => t.id === id);
                          return (
                            <Pilula key={id} cor={tag?.color}>
                              {tag?.name ?? id}
                            </Pilula>
                          );
                        })}
                      </span>
                    )
                  }
                  vazio={task.tagIds.length === 0}
                  editavel={editavel}
                  motivo={somenteLeitura}
                  editor={<TaskTagsEditor task={task} report={report} id="tags-da-tarefa" />}
                />,
              ],
            ]}
            direita={[
              [
                "responsaveis",
                <LinhaDeProp
                  key="responsaveis"
                  icone={Users}
                  rotulo="Responsáveis"
                  valor={
                    task.assignees.length === 0 ? (
                      "Vazio"
                    ) : (
                      <span className="flex min-w-0 flex-wrap items-center gap-2">
                        {task.assignees.map((assignee) => (
                          <span key={assignee.id} className="flex min-w-0 items-center gap-1.5">
                            <ActorAvatar kind={assignee.kind} name={authorLabel(state, assignee)} />
                            <TextoTruncado className="min-w-0">{authorLabel(state, assignee)}</TextoTruncado>
                          </span>
                        ))}
                      </span>
                    )
                  }
                  vazio={task.assignees.length === 0}
                  editavel={editavel}
                  motivo={somenteLeitura}
                  editor={
                    <MultiSelect
                      id="responsaveis-da-tarefa"
                      values={task.assignees.map((assignee) => assignee.id)}
                      onChange={assign}
                      placeholder="Sem Responsável"
                      options={[
                        ...state.members
                          .filter((member) => member.state === "ativo")
                          .map((member) => ({
                            value: member.id,
                            label: member.displayName,
                            detail: "Membro",
                          })),
                        ...state.agents
                          .filter((agent) => agent.lifecycle === "ativo")
                          .map((agent) => ({
                            value: agent.id,
                            label: agent.name,
                            detail: "Agente",
                          })),
                      ]}
                    />
                  }
                />,
              ],
              config.features.prioridade
                ? [
                    "prioridade",
                    <LinhaDeProp
                      key="prioridade"
                      icone={Flag}
                      rotulo="Prioridade"
                      valor={PRIORITY_LABEL[task.priority] ?? task.priority}
                      // "Sem prioridade" é a ausência dela: apagada, como os outros vazios.
                      vazio={task.priority === "semPrioridade"}
                      editavel={editavel}
                      motivo={somenteLeitura}
                      editor={
                        <span className="block w-44 max-w-full">
                          <TaskAttributeEditors task={task} report={report} features={config.features} apenas="prioridade" rotulo="Prioridade" />
                        </span>
                      }
                    />,
                  ]
                : null,
              [
                "tipo",
                <LinhaDeProp
                  key="tipo"
                  icone={iconeDeTipo(tipoDaTarefa?.icon)}
                  rotulo="Tipo de Tarefa"
                  valor={tipoDaTarefa?.name ?? "Tarefa"}
                  editavel={editavel}
                  motivo={somenteLeitura}
                  editor={
                    <span className="block w-52 max-w-full">
                      <Select
                        id="tipo-da-tarefa"
                        value={task.taskTypeId}
                        onChange={(taskTypeId) =>
                          report(
                            run((data, me) => updateTask(data, me, task.id, { taskTypeId })),
                            "Tipo alterado.",
                          )
                        }
                        options={config.taskTypeIds.map((id) => ({
                          value: id,
                          label: state.taskTypes.find((t) => t.id === id)?.name ?? id,
                        }))}
                      />
                    </span>
                  }
                />,
              ],
              rastreiaTempo
                ? [
                    "tempo",
                    /*
                      U-177/U-035 — o valor diz o fato ("nenhum tempo lançado", apagado) e quem começa a contar é o play
                      ao fim da linha, só onde se escreve. A linha abre para a lista dos lançamentos e o lançamento à mão;
                      numa Tarefa que não se edita, só se houver lançamento para ler.
                    */
                    <LinhaDeProp
                      key="tempo"
                      icone={Timer}
                      rotulo="Rastrear tempo"
                      valor={valorDoTempo}
                      vazio={valorDoTempo === SEM_TEMPO_LANCADO}
                      editavel={editavel || tempo.lancamentos > 0}
                      {...(editavel || tempo.lancamentos > 0 ? { editor: <TaskTime task={task} report={report} readOnly={!editavel} /> } : {})}
                      {...(editavel ? { acao: <BotaoDoCronometro task={task} report={report} /> } : {})}
                    />,
                  ]
                : null,
              // Terceira passada · P3-5 (U-167): numa conta, o Progresso só aparece quando há o que medir (Checklist ou Subtarefa).
              (config.features.checklists || config.features.subtarefas) && (lenteFinanceira === undefined || checklist !== null || subtasks !== null)
                ? [
                    "progresso",
                    // U-025 — não se edita aqui: é texto, fora do Tab (antes, um botão desligado sem motivo).
                    <LinhaDeProp
                      key="progresso"
                      icone={ListChecks}
                      rotulo="Progresso"
                      // Sem travessão: o que não existe se diz com palavra ("sem Checklist"), como nas outras linhas. U-064: a
                      // linha começa com maiúscula ("Sem Checklist · sem Subtarefa"), como o cartão do Quadro diz "Sem Checklist".
                      valor={comMaiuscula(
                        [
                          config.features.checklists ? (checklist ? `Checklists ${fmt.number(checklist.done)} de ${fmt.number(checklist.total)}` : "sem Checklist") : null,
                          config.features.subtarefas ? (subtasks ? `Subtarefas ${fmt.number(subtasks.done)} de ${fmt.number(subtasks.total)}` : "sem Subtarefa") : null,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      )}
                      vazio={!checklist && !subtasks}
                      linhas={2}
                    />,
                  ]
                : null,
            ]}
          />

          {/* ───────────────────────── o CRM: com quem, por onde, sobre o quê ── */}
          {contatoDoResumo ? (
            <section className="mt-5">
              <ReguaDeSecao rotulo="CRM" />
              <GradeDePropriedades
                esquerda={[
                  [
                    "contato",
                    <LinhaDeProp
                      key="contato"
                      icone={UserRound}
                      rotulo="Contato"
                      controle={(() => {
                        const href = `/crm/contatos/${contatoDoResumo.id}`;
                        return (
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            {/* U-069 — o nome corta na coluna, com o inteiro no title (encostava no "Negócio" vizinho). */}
                            <Link
                              href={href}
                              onNavigate={() => marcarSeMuda(href)}
                              className="app-base flex min-w-0 max-w-full items-center gap-2 hover:underline"
                              style={{ color: "var(--texto)" }}
                            >
                              <RostoDoContato nome={contatoDoResumo.nome} tamanho="normal" />
                              <TextoTruncado className="min-w-0">{contatoDoResumo.nome}</TextoTruncado>
                            </Link>
                          </span>
                        );
                      })()}
                    />,
                  ],
                  empresaDoResumo
                    ? [
                        "empresa",
                        <LinhaDeProp
                          key="empresa"
                          icone={Building2}
                          rotulo="Empresa"
                          controle={(() => {
                            const href = `/crm/empresas/${empresaDoResumo.id}`;
                            return (
                              <span className="flex min-w-0 flex-1 items-center gap-2">
                                <Link
                                  href={href}
                                  onNavigate={() => marcarSeMuda(href)}
                                  className="app-base flex min-w-0 max-w-full hover:underline"
                                  style={{ color: "var(--texto)" }}
                                >
                                  <TextoTruncado className="min-w-0">{empresaDoResumo.nome}</TextoTruncado>
                                </Link>
                              </span>
                            );
                          })()}
                        />,
                      ]
                    : null,
                  qualificacaoDoResumo
                    ? ["qualificacao", <LinhaDeProp key="qualificacao" icone={BadgeCheck} rotulo="Qualificação" valor={qualificacaoDoResumo} />]
                    : null,
                  [
                    "canal",
                    <LinhaDeProp
                      key="canal"
                      icone={Radio}
                      rotulo="Canal"
                      valor={
                        canalDoResumo
                          ? (() => {
                              const IconeDoCanal = CHANNEL_ICON[canalDoResumo.tipo];
                              return (
                                /*
                                  Terceira passada · P3-5 (r2-trabalho-2-2-01): o que não cabe DESCE para a linha de baixo,
                                  dentro da coluna (como as Datas e as Tags). Sem quebra, em 1920 o nome encolhia até 0 px e o
                                  selo do provedor passava da caixa e saía cortado a seco ("IMAI"). O nome só corta quando
                                  fica sozinho numa linha, e aí leva o title; o selo nunca corta.
                                */
                                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                  <Pilula tom="neutro" className="shrink-0 gap-1.5">
                                    <IconeDoCanal className="size-[var(--icone-xs)] shrink-0" aria-hidden="true" />
                                    {CHANNEL_TYPE_LABEL[canalDoResumo.tipo]}
                                  </Pilula>
                                  <TextoTruncado className="min-w-0 max-w-full">{canalDoResumo.nome}</TextoTruncado>
                                  <SeloDoProvedor canal={canalDoResumo} />
                                </span>
                              );
                            })()
                          : "Vazio"
                      }
                      vazio={!canalDoResumo}
                      editavel={editavel}
                      motivo={somenteLeitura}
                      editor={
                        <span className="block w-64 max-w-full">
                          <Select
                            id="canal-da-tarefa"
                            value={canalDoResumo?.id ?? ""}
                            onChange={(canalId) => {
                              // O seletor só escolhe: a troca confirma no diálogo, que pede a primeira Mensagem quando precisa (D-07).
                              setErroDoCanal(null);
                              setMensagemDoCanal("");
                              setGeracaoDoCanal((g) => g + 1);
                              setCanalNovo(canalId);
                            }}
                            placeholder={canaisDasTabelas.data === undefined ? "Carregando os Canais…" : "Escolher o Canal"}
                            options={(() => {
                              // C36 — os canais de atendimento da Lista que alcançam o Contato; o atual, se a Lista
                              // deixou de atender por ele, fica à vista mas não se escolhe.
                              const todos = canaisDasTabelas.data?.itens ?? [];
                              const lista = state.lists.find((l) => l.id === task.listId);
                              const daLista = detalheDoContato.data
                                ? canaisDaListaQueAlcancamNasTabelas(lista, todos, detalheDoContato.data.identificadores)
                                : [];
                              const atual = canalDoResumo ? todos.find((c) => c.id === canalDoResumo.id) : undefined;
                              const atualFora = atual && !daLista.some((c) => c.id === atual.id) ? [atual] : [];
                              return [...atualFora, ...daLista].map((c) => ({
                                value: c.id,
                                label: c.nome,
                                detail: CHANNEL_TYPE_LABEL[c.tipo] ?? c.tipo,
                                ...(atualFora.includes(c)
                                  ? { disabledReason: "Esta Lista não atende mais por este Canal." }
                                  : c.conexao === "desconectada"
                                    ? { disabledReason: `O Canal ${c.nome} está desconectado: escolha outro Canal ou reconecte-o.` }
                                    : {}),
                              }));
                            })()}
                          />
                        </span>
                      }
                    />,
                  ],
                  [
                    "conversa",
                    <LinhaDeProp
                      key="conversa"
                      icone={MessageSquare}
                      rotulo="Conversa"
                      {...(conversaId
                        ? {
                            controle: (() => {
                              const href = `/crm/caixa-de-entrada/${conversaId}`;
                              return (
                                <Link
                                  href={href}
                                  onNavigate={() => marcarSeMuda(href)}
                                  className="app-sm shrink-0 underline"
                                  style={{ color: "var(--texto-1)" }}
                                >
                                  Abrir na Caixa de Entrada
                                </Link>
                              );
                            })(),
                          }
                        : { valor: "Sem Conversa", vazio: true })}
                    />,
                  ],
                  conversaDoResumo
                    ? [
                        "estado-da-conversa",
                        // U-025 — o estado e o Atribuído da Conversa mudam na Caixa de Entrada: aqui são texto, fora do Tab.
                        <LinhaDeProp key="estado-da-conversa" icone={CircleDot} rotulo="Estado da Conversa" valor={ROTULO_DA_SITUACAO[conversaDoResumo.situacao]} />,
                      ]
                    : null,
                  conversaDoResumo
                    ? [
                        "atribuido",
                        <LinhaDeProp
                          key="atribuido"
                          icone={UserRound}
                          rotulo="Atribuído"
                          valor={
                            // A frase única do CRM (Frente D, portão): sem Atribuído, "Ninguém atribuído"; com um que o
                            // estado não conhece, "Membro não encontrado" ou "Agente não encontrado", como a lista da
                            // Fila e o cabeçalho da Conversa ("indisponível" é a Disponibilidade, no glossário).
                            conversaDoResumo.atribuido === null
                              ? NINGUEM_ATRIBUIDO
                              : (nomeDoAtribuidoDaConversa ??
                                (conversaDoResumo.atribuido.tipo === "agente" ? AGENTE_NAO_ENCONTRADO : MEMBRO_NAO_ENCONTRADO))
                          }
                          vazio={conversaDoResumo.atribuido === null}
                        />,
                      ]
                    : null,
                  conversaDoResumo
                    ? [
                        "nota-da-conversa",
                        <p key="nota-da-conversa" className="app-meta px-2 pb-1">
                          O estado e o Atribuído mudam na Caixa de Entrada, na Conversa.
                        </p>,
                      ]
                    : null,
                ]}
                direita={[
                  [
                    "negocio",
                    (() => {
                      // Os Negócios abertos do Contato, das tabelas — e o vinculado, mesmo já fechado, para a opção não sumir.
                      const abertos = negociosDoContato.data?.itens ?? [];
                      const opcoes = [
                        { value: "", label: "Sem Negócio" },
                        ...(negocioDoResumo && !abertos.some((n) => n.id === negocioDoResumo.id)
                          ? [{ value: negocioDoResumo.id, label: negocioDoResumo.titulo }]
                          : []),
                        ...abertos.map((n) => ({ value: n.id, label: n.titulo })),
                      ];
                      const seletor = (
                        <Select
                          id="negocio-da-tarefa"
                          value={negocioDoResumo?.id ?? ""}
                          onChange={(negocioId) => {
                            setEditandoNegocio(false);
                            // A5: o `GET /estado` traz o Vínculo novo. A recusa da api (Negócio de outro Contato…) aparece no aviso da ficha.
                            void vincularNegocioATarefa(task.id, negocioId || null)
                              .then(async () => {
                                await rehidratar().catch(() => undefined);
                                report({ ok: true }, negocioId ? "Negócio vinculado." : "Negócio desvinculado.");
                              })
                              .catch((falha: unknown) => report({ ok: false, error: falha instanceof ErroDeApi ? falha.message : "Não foi possível alterar o Negócio. Tente de novo." }, ""));
                          }}
                          placeholder="Sem Negócio"
                          options={opcoes}
                        />
                      );
                      if (!negocioDoResumo) {
                        return (
                          <LinhaDeProp
                            key="negocio"
                            icone={Briefcase}
                            rotulo="Negócio"
                            valor="Vazio"
                            vazio
                            editavel={editavel}
                            motivo={somenteLeitura}
                            editor={<span className="block w-72 max-w-full">{seletor}</span>}
                          />
                        );
                      }
                      const href = `/crm/negocios/${negocioDoResumo.id}`;
                      return (
                        <LinhaDeProp
                          key="negocio"
                          icone={Briefcase}
                          rotulo="Negócio"
                          {...(somenteLeitura ? { motivo: somenteLeitura } : {})}
                          controle={
                            editandoNegocio ? (
                              <>
                                <span className="min-w-0 flex-1">{seletor}</span>
                                <button
                                  type="button"
                                  onClick={() => setEditandoNegocio(false)}
                                  className="btn-icone btn-icone-nu shrink-0"
                                  aria-label="Pronto"
                                  title="Pronto"
                                >
                                  <Icone de={Check} tamanho="xs" style={{ color: "var(--sucesso)" }} />
                                </button>
                              </>
                            ) : (
                              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                                <Link
                                  href={href}
                                  onNavigate={() => marcarSeMuda(href)}
                                  className="app-base flex min-w-0 max-w-full hover:underline"
                                  style={{ color: "var(--texto)" }}
                                >
                                  <TextoTruncado className="min-w-0">{negocioDoResumo.titulo}</TextoTruncado>
                                </Link>
                                {negocioDoResumo.etapa ? <TextoTruncado className="app-meta min-w-0">{negocioDoResumo.etapa}</TextoTruncado> : null}
                                <span className="ml-auto shrink-0">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setEditandoNegocio(true)}
                                    disabled={!editavel}
                                    disabledReason={somenteLeitura ?? "Esta Tarefa não está ativa."}
                                  >
                                    Trocar
                                  </Button>
                                </span>
                              </span>
                            )
                          }
                        />
                      );
                    })(),
                  ],
                ]}
              />
            </section>
          ) : null}

          {/* Os avisos de regra que acompanham o Status. */}
          <div className="mt-2 grid gap-2">
                {conversacional && resumo !== undefined && resumo.contato === null ? (
                  <p
                    role="status"
                    className="app-base mt-2 rounded-[var(--r-controle)] px-3 py-2"
                    style={AVISO_EM_CAIXA}
                  >
                    Tarefa conversacional sem Contato: vincule um Contato ou mova
                    para uma Lista operacional.
                  </p>
                ) : null}
                {divergenteForaDaLente ? (
                  <p role="note" className="app-base mt-2 rounded-[var(--r-controle)] px-3 py-2" style={AVISO_EM_CAIXA}>
                    {task.dueDate
                      ? `O Campo “${divergenteForaDaLente.campo}” diz ${fmt.taskDate({ form: "civilDay", value: divergenteForaDaLente.dia })}, mas o vencimento desta ${substantivoDaTarefa} é ${fmt.taskDate(task.dueDate)}: é este que a Lista usa na coluna Vencimento e nos avisos.`
                      : `O Campo “${divergenteForaDaLente.campo}” diz ${fmt.taskDate({ form: "civilDay", value: divergenteForaDaLente.dia })}, mas esta ${substantivoDaTarefa} não tem vencimento: a Lista usa só o vencimento dela na coluna Vencimento e nos avisos.`}
                  </p>
                ) : null}
                {motivoDeSaida ? (
                  <p className="app-base mt-2" style={{ color: "var(--texto-3)" }}>
                    {motivoDeSaida}
                  </p>
                ) : null}
                {contaSemResumo(state, task) ? (
                  <p
                    role="status"
                    className="app-base mt-2 rounded-[var(--r-controle)] px-3 py-2"
                    style={AVISO_EM_CAIXA}
                  >
                    Conta lançada sem “Resumo de pagamento” e sem Integração manual:
                    peça ao Agente de lançamento, registre o lançamento
                    que você fez no Omie, ou marque a Integração manual.
                    {task.listId === CP.listId && lancamentoHumanoDe(state, task) === undefined
                      ? (() => {
                          const recusado = lancamentoNoOmieRecusado(state, memberId, task);
                          return (
                            <>
                              {" "}
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setLancamentoNoOmieAberto(true)}
                                {...(recusado ? { disabled: true, disabledReason: recusado } : {})}
                              >
                                Registrar o lançamento que você fez no Omie
                              </Button>
                            </>
                          );
                        })()
                      : null}
                  </p>
                ) : null}
                {contaSemCliente(state, task) ? (
                  <p
                    role="status"
                    className="app-base mt-2 rounded-[var(--r-controle)] px-3 py-2"
                    style={AVISO_EM_CAIXA}
                  >
                    Entrada ou parcela sem cliente vinculado: a soma por
                    cliente não a conta. Crie a série por “Nova série de parcelas”
                    para nascer com o Vínculo.
                  </p>
                ) : null}
                {(() => {
                  const outra = parcelaDuplicada(state, task);
                  return outra ? (
                    <p
                      role="status"
                      className="app-base mt-2 rounded-[var(--r-controle)] px-3 py-2"
                      style={AVISO_EM_CAIXA}
                    >
                      Parcela duplicada: já existe{" "}
                      <Link href={`/estrutura/tarefas/${outra.id}`} className="underline">
                        {outra.readableId ?? outra.title}
                      </Link>{" "}
                      para o mesmo cliente e número. Descarte uma das duas.
                    </p>
                  ) : null;
                })()}
                {blockReason ? (
                  <p className="app-base mt-2" style={{ color: "var(--texto-3)" }}>
                    Concluir está indisponível: {blockReason}{" "}
                    <Link
                      href={`/estrutura/listas/${task.listId}/configuracoes`}
                      className="underline"
                    >
                      Ver a exigência nas Configurações da Lista
                    </Link>
                    .
                  </p>
                ) : null}
          </div>

          {/* Conta a pagar: a Conferência do Resumo (Fase 6); qualquer outra Tarefa: a Aprovação de processo. */}
          <PainelDeDecisaoDaTarefa task={task} fmt={fmt} report={report} />

          <hr className="my-6 border-0" style={{ borderTop: "1px solid var(--linha)" }} />

          {/* ───────────────────────── os Campos, em lista compacta ────────── */}
          <details open className="group">
            <summary className="flex cursor-pointer list-none items-center gap-2">
              <Icone de={ChevronRight} tamanho="xs" className="rotacao group-open:rotate-90" style={{ color: "var(--texto-4)" }} />
              <span className="app-md" style={{ color: "var(--texto)" }}>
                Campos
              </span>
              <span className="app-meta app-numero">{fmt.number(config.fieldDefinitionIds.length)}</span>
            </summary>
            <div className="mt-2 min-w-0 pl-6">
              <p className="app-meta mb-1">
                Campos de <span className="app-sm" style={{ color: "var(--texto-1)" }}>{tipoDaTarefa?.name ?? "Tarefa"}</span> e desta Lista
              </p>
              {config.fieldDefinitionIds.length === 0 ? (
                <p className="app-meta px-2 py-1">Nenhum Campo personalizado se aplica a esta Lista.</p>
              ) : (
                (() => {
                  const definicoes = config.fieldDefinitionIds.flatMap((definitionId) => {
                    const fieldDefinition = state.fieldDefinitions.find((d) => d.id === definitionId);
                    return fieldDefinition ? [fieldDefinition] : [];
                  });
                  // U-204 — numa conta a pagar, os Campos que se preenchem agora ficam à vista e os outros vazios recolhem.
                  // O que quem olha preenche como Convidado (a Pessoa da conta: Anexo e Data de Emissão) nunca recolhe: é
                  // o que a faixa da ficha diz que ele pode preencher, e a única ação dele na conta.
                  // Terceira passada · P3-5 (U-169): a Solicitação de pagamento divide do mesmo jeito (eram os 25 Campos à
                  // vista, 12 deles "Vazio"); sem requisito no Conjunto dela, ficam o preenchido, o obrigatório (Centro de
                  // Custo), a Empresa e a Integração manual, e os outros vazios recolhem.
                  const contaAPagar = lenteFinanceira?.kind === "pagar";
                  const divisao = contaAPagar || ehSolicitacao ? camposDaContaAPagar(config.statusSet.definitions, task, definicoes, camposDeConvidado) : undefined;
                  const recolhidos = new Set((divisao?.vazios ?? []).map((d) => d.id));
                  const omitidos = new Set((divisao?.naoSeAplicam ?? []).map((d) => d.id));
                  const aMostrar = definicoes.filter((d) => !omitidos.has(d.id) && (mostrarCamposVazios || !recolhidos.has(d.id)));
                  return (
                    <>
                      {/*
                        trabalho-51 — `grid-cols-1` (minmax(0, 1fr)): sem ele a coluna crescia até o texto inteiro de um
                        Campo longo e o valor passava por baixo da Atividade, cortado seco. U-188 — o botão de cada valor
                        também se limita à coluna (`max-w-full` na `LinhaDeProp`).
                      */}
                      <div id={idDosCamposVazios} className="grid min-w-0 grid-cols-1 gap-0.5">
                        {aMostrar.map((fieldDefinition) => {
                          const definitionId = fieldDefinition.id;
                          const value = task.fieldValues.find((v) => v.definitionId === definitionId);
                          const edita = fieldDefinition.lifecycle === "ativo" && (editavel || (camposDeConvidado?.includes(definitionId) ?? false));
                          const bruto = value && value.state === "ativo" ? value.value : undefined;
                          return (
                            <LinhaDeProp
                              key={definitionId}
                              icone={iconeDeCampo(fieldDefinition.type)}
                              rotulo={fieldDefinition.name}
                              obrigatorio={fieldDefinition.required === true}
                              valor={valorDeCampo(state, fmt, fieldDefinition.type, bruto)}
                              vazio={bruto === undefined || bruto === null || bruto === ""}
                              linhas={fieldDefinition.type === "text" || fieldDefinition.type === "longText" ? 3 : 1}
                              editavel={edita}
                              motivo={edita ? undefined : (somenteLeitura ?? "Este Campo não é editável por você.")}
                              editor={
                                <span className="block min-w-0 max-w-sm">
                                  <TaskFieldValueEditor
                                    key={`${definitionId}-${String(bruto ?? "")}`}
                                    task={task}
                                    definition={fieldDefinition}
                                    report={report}
                                    soControle
                                  />
                                </span>
                              }
                            />
                          );
                        })}
                      </div>
                      {recolhidos.size > 0 ? (
                        <span className="mt-1 block px-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setMostrarCamposVazios((atual) => !atual)}
                            aria-expanded={mostrarCamposVazios}
                            aria-controls={idDosCamposVazios}
                          >
                            {mostrarCamposVazios
                              ? "Esconder os Campos vazios"
                              : `Mostrar ${contagem(recolhidos.size, "Campo vazio", "Campos vazios")}`}
                          </Button>
                        </span>
                      ) : null}
                    </>
                  );
                })()
              )}
              {camposArquivados.length > 0 ? (
                <details className="painel mt-3 px-3 py-2">
                  {/* Segunda passada — sem linguagem de especificação ("caminho", "Definição"): o que a pessoa vê. */}
                  <summary className="app-meta cursor-pointer">
                    {camposArquivados.length === 1 ? "1 Campo que não vale nesta Lista" : `${formatarNumero(camposArquivados.length)} Campos que não valem nesta Lista`}
                  </summary>
                  <dl className="mt-2">
                    {camposArquivados.map((value) => (
                      <Attribute
                        key={value.definitionId}
                        label={
                          state.fieldDefinitions.find(
                            (d) => d.id === value.definitionId,
                          )?.name ?? value.definitionId
                        }
                      >
                        <span style={{ color: "var(--texto-3)" }}>
                          {value.value === undefined || value.value === null || value.value === "" ? "Vazio" : Array.isArray(value.value) ? value.value.map(String).join(", ") : String(value.value)}
                        </span>
                      </Attribute>
                    ))}
                  </dl>
                  <p className="app-meta mt-2">
                    Os valores ficam guardados e voltam se a Tarefa for para uma Lista em que esses Campos valem.
                  </p>
                </details>
              ) : null}
            </div>
          </details>

          <div className="mt-6 grid gap-6">
            {naReserva.has("checklist") ? null : secaoDeChecklists}
            {naReserva.has("subtarefa") ? null : secaoDeSubtarefas}

            {naReserva.has("dependencia") ? null : secaoDeDependencias}

            <section>
              <ReguaDeSecao
                rotulo="Recorrência"
                {...(config.features.recorrencia && task.recurrence === undefined && !abrindo.has("recorrencia") && editavel
                  ? { acao: <BotaoDeIcone rotulo="Definir Recorrência" icone={Plus} tamanho="xs" onClick={() => abrir("recorrencia")} /> }
                  : {})}
              />
              {config.features.recorrencia && task.recurrence === undefined && !abrindo.has("recorrencia") && editavel ? null : config.features.recorrencia ? (
                <TaskRecurrence
                  key={
                    task.recurrence ? JSON.stringify(task.recurrence) : "sem"
                  }
                  task={task}
                  report={report}
                  readOnly={!editavel}
                  // P3-7 (r2-escritor-a-2-04): aberta pelo "+" da régua, o foco vai ao "Repetir" (o "+" sai da tela).
                  focarAoMontar={abrindo.has("recorrencia")}
                />
              ) : (
                <p className="app-meta px-1">Esta Lista não usa Recorrência.</p>
              )}
            </section>

            {naReserva.has("vinculos") ? null : secaoDeVinculos}

            <section>
              <ReguaDeSecao rotulo="Anexos" contagem={task.attachments.length} />
              <PainelDeAnexos task={task} report={report} readOnly={!editavel} />
            </section>

            <section>
              <ReguaDeSecao rotulo="Observadores" contagem={task.observerMemberIds.length} />
                {editavel ? (
                  <TaskWatchers task={task} report={report} />
                ) : task.observerMemberIds.length === 0 ? (
                  <EmptyState compact title="Ninguém observa esta Tarefa." />
                ) : (
                  <p className="app-base" style={{ color: "var(--texto)" }}>
                    {task.observerMemberIds
                      .map(
                        (id) =>
                          state.members.find((m) => m.id === id)?.displayName ??
                          id,
                      )
                      .join(", ")}
                  </p>
                )}
            </section>

            {naReserva.size > 0 ? (
              // U-167 — as seções vazias de uma conta, recolhidas numa linha só (ver `naReserva`).
              <details data-mais-secoes="" className="group/mais-secoes">
                <summary className="flex cursor-pointer list-none items-center gap-2">
                  <Icone de={ChevronRight} tamanho="xs" className="rotacao group-open/mais-secoes:rotate-90" style={{ color: "var(--texto-4)" }} />
                  <span className="app-md" style={{ color: "var(--texto)" }}>
                    Mais seções
                  </span>{" "}
                  {/* O espaço entre os dois é do nome que o leitor de tela ouve ("Mais seções Dependências e Vínculos"). */}
                  <span className="app-meta">{emLista(ORDEM_DAS_SECOES_RECOLHIDAS.filter((secao) => naReserva.has(secao)).map((secao) => NOME_DA_SECAO_RECOLHIDA[secao]))}</span>
                </summary>
                <div className="mt-4 grid gap-6 pl-6">
                  {naReserva.has("checklist") ? secaoDeChecklists : null}
                  {naReserva.has("subtarefa") ? secaoDeSubtarefas : null}
                  {naReserva.has("dependencia") ? secaoDeDependencias : null}
                  {naReserva.has("vinculos") ? secaoDeVinculos : null}
                </div>
              </details>
            ) : null}
          </div>
        </div>
      </CorpoDeTela>

        {/* ───────────────────────── à direita: a conversa e a Atividade ──── */}
        {/*
          Na ficha conversacional o trilho leva as DUAS regiões: abaixo de @4xl
          elas empilham sob a ficha — o trilho tem a altura do seu conteúdo
          (o fio de Mensagens com `--conversa-empilhada-min` e o compositor
          inteiro) e a ficha fica com o
          resto; a Atividade nasce recolhida e, recolhida, nem ocupa faixa: o
          botão que a abre mora no cabeçalho da Conversa. De @4xl o trilho é a
          segunda coluna, conversa em cima e Atividade recolhida embaixo; de
          @6xl (ou o popup ampliado) o trilho se dissolve (`contents`) e
          cada região é uma coluna. Na ficha operacional o trilho não existe:
          a Atividade continua sendo o aside de sempre.
        */}
        <div
          className={cn(
            fichaConversacional
              ? "flex w-full shrink-0 flex-col @4xl:min-h-0 @4xl:w-[28rem] @6xl:contents"
              : "contents",
          )}
        >
        {contatoIdDoFio !== undefined ? (
          <section
            aria-label="Conversa"
            className="flex min-h-0 w-full flex-1 flex-col border-[var(--linha)] border-t @4xl:border-t-0 @4xl:border-l @6xl:w-[24rem] @6xl:flex-none"
            style={{ background: "var(--superficie-1)" }}
          >
            <CabecalhoDePainel
              titulo="Conversa"
              className="shrink-0"
              acao={
                // Empilhada, a Atividade recolhida é só este botão; aberta, ela
                // aparece abaixo da Conversa com o cabeçalho e o botão dela.
                <button
                  ref={botaoAtividade}
                  type="button"
                  onClick={() => setAtividadeAberta((aberta) => !aberta)}
                  aria-expanded={atividadeAberta}
                  aria-controls={idDaAtividade}
                  className="app-sm inline-flex items-center gap-1.5 rounded-[var(--r-controle)] px-1.5 py-0.5 transition-colors hover:bg-[var(--superficie-hover)] @4xl:hidden"
                  style={{ color: "var(--texto-2)" }}
                >
                  Atividade
                  <span className="app-meta app-numero">{fmt.number(contagemDaAtividade)}</span>
                  <Icone de={atividadeAberta ? ChevronUp : ChevronDown} tamanho="xs" />
                </button>
              }
            />
            {/* Nas colunas, rola só se as partes fixas do fio (abas, Rascunho, compositor) não couberem; empilhada, nada aqui rola — só o fio. */}
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto @max-4xl:overflow-visible">
              <ConversationThread
                /*
                  5.2.1: o fio da Tarefa é o da Conversa dela. Preso a ela, o "Responder por" só oferece os Canais da
                  Lista e escolher outro abre o MESMO diálogo do seletor "Canal" da ficha (troca o Canal da Tarefa).
                */
                {...(conversaId
                  ? {
                      conversaFixaId: conversaId,
                      canaisDaListaIds: state.lists.find((l) => l.id === task.listId)?.canaisDeAtendimento ?? [],
                      aoTrocarCanalDaTarefa: (canalId: Id) => {
                        setErroDoCanal(null);
                        setMensagemDoCanal(""); setGeracaoDoCanal((g) => g + 1);
                        setCanalNovo(canalId);
                      },
                    }
                  : {})}
                contatoId={contatoIdDoFio}
                tarefaId={task.id}
                canalSelecionado={canalDoFio ?? canalDoResumo?.id ?? null}
                onCanalChange={setCanalDoFio}
                flush
              />
            </div>
          </section>
        ) : null}
        <aside
          id={idDaAtividade}
          className={cn(
            "min-h-0 w-full shrink-0 flex-col border-[var(--linha)]",
            fichaConversacional
              ? cn(
                  "border-t max-h-[var(--conversa-empilhada-h)] @4xl:max-h-[50%] @4xl:border-l @6xl:w-[20rem] @6xl:max-h-none @6xl:border-t-0",
                  // Empilhada e recolhida, some por inteiro (o botão está no cabeçalho da Conversa).
                  atividadeAberta ? "flex" : "hidden @4xl:flex",
                )
              : "flex border-l max-h-[var(--conversa-empilhada-h)] @4xl:w-[26rem] @4xl:max-h-none",
          )}
          style={{ background: "var(--superficie-rebaixada)" }}
        >
          {ehSolicitacaoDePagamento ? (
            // Terceira passada · P3-5 (U-184): na página cheia, o robô do canto cobria a hora da última entrada (a coluna
            // encosta embaixo e, com poucas entradas, não rola). No popup ele já sai da frente pelo `aria-modal`.
            <Timeline task={task} fmt={fmt} readOnly={!comenta} reservaDoRobo={modo === "pagina"} />
          ) : (
          <>
          <CabecalhoDaAtividade
            observadores={task.observerMemberIds?.length ?? 0}
            busca={buscaDaAtividade}
            onBusca={setBuscaDaAtividade}
            filtro={filtroDaAtividade}
            onFiltro={setFiltroDaAtividade}
            {...(fichaConversacional
              ? {
                  acao: (
                    // Recolhida por padrão sob a conversa; na terceira coluna ela é inteira e o botão some.
                    <button
                      type="button"
                      onClick={() => {
                        setAtividadeAberta((aberta) => !aberta);
                        // Empilhada, este botão some com o aside: o foco vai ao toggle do cabeçalho.
                        botaoAtividade.current?.focus();
                      }}
                      aria-expanded={atividadeAberta}
                      aria-label={atividadeAberta ? "Recolher a Atividade" : "Abrir a Atividade"}
                      title={atividadeAberta ? "Recolher a Atividade" : "Abrir a Atividade"}
                      className="btn-icone btn-icone-nu @6xl:hidden"
                    >
                      <Icone de={atividadeAberta ? ChevronUp : ChevronDown} tamanho="xs" />
                    </button>
                  ),
                }
              : {})}
          />
          <div className={cn("flex min-h-0 flex-1 flex-col", fichaConversacional && !atividadeAberta && "hidden @6xl:flex")}>
          <TaskComments
            task={task}
            report={report}
            authorLabel={(actor) => authorLabel(state, actor)}
            readOnly={!comenta}
            {...(motivoDeNaoComentar ? { motivoDeSoLeitura: motivoDeNaoComentar } : {})}
            busca={buscaDaAtividade}
            ocultarComentarios={filtroDaAtividade === "atividade"}
            antes={
              filtroDaAtividade === "comentarios" ? undefined : (
                <FeedDeAtividade
                  registros={activity}
                  authorLabel={(actor) => authorLabel(state, actor)}
                  timeZone={state.workspace.locale.timezone}
                  busca={buscaDaAtividade}
                />
              )
            }
          />
          </div>
          </>
          )}
        </aside>
        </div>
      </div>
      </div>
    </div>
  );
}

/**
 * Terceira passada · P3-5 (U-169) — o id do Campo do catálogo da Solicitação de pagamento com este rótulo, como o
 * `campoDaSolicitacao` de `financeiro/lens.ts` o acha: um rótulo que sumir do catálogo para a carga do módulo, em vez
 * de deixar o Campo recolher calado.
 */
function campoDoCatalogoDaSolicitacao(rotulo: string): Id {
  const campo = CAMPOS_SOLICITACAO_DE_PAGAMENTO.find((c) => c.rotulo === rotulo);
  if (!campo) throw new Error(`O catálogo da Solicitação de pagamento não tem o Campo "${rotulo}".`);
  return campo.id;
}

/**
 * U-204 — os Campos da conta a pagar que ficam à vista mesmo vazios, fora de qualquer requisito: a Empresa (o resumo
 * da conta a mostra) e a Integração manual, a chave que diz se o Agente lança a conta no ERP. Recolhida, ela sumia
 * para o Financeiro, e a jornada do Financeiro (`scripts/jornada-financeiro.mjs`), que acha cada Campo pela linha,
 * não a achava vazia (nem para marcar, nem depois de desmarcar). Terceira passada · P3-5 (U-169): os dois da
 * Solicitação de pagamento também, achados pelo rótulo no catálogo dela (os ids dela são `fld_sp_*`, não os da conta).
 */
const A_VISTA_NA_CONTA_A_PAGAR: ReadonlySet<Id> = new Set([
  CP.fields.empresa,
  CP.fields.integracaoManual,
  campoDoCatalogoDaSolicitacao("Empresa"),
  campoDoCatalogoDaSolicitacao("Integração manual"),
]);

/**
 * U-204 — a seção Campos de uma conta a pagar, dividida em três:
 *  - à vista: o que está preenchido, o obrigatório, os de `A_VISTA_NA_CONTA_A_PAGAR` (a Empresa e a Integração
 *    manual), os que quem olha preenche como Convidado (`doConvidado`: a Pessoa da conta, com Anexo e Data de Emissão)
 *    e o que algum Status da Lista pede (os requisitos de saída e de entrada); um requisito com condição ("Chave pix
 *    quando a Forma de pagamento é Chave Pix", "CNPJ quando o Fornecedor é CNPJ") só põe à vista o Campo da escolha
 *    feita;
 *  - `naoSeAplicam`: o vazio de OUTRA escolha (com a Forma de pagamento Chave Pix, o Código de barras, o Boleto, o Pix
 *    copia e cola e o QR Code vazios): não aparece nem recolhido, porque não se preenche nesta conta;
 *  - `vazios`: os demais vazios (BU, Pessoa, WhatsApp, os Campos que a importação trouxe), recolhidos em "Mostrar N
 *    campos vazios".
 * Os requisitos são os da própria Lista, a mesma condição de `unmetRequirements` do domínio: a tela só escolhe o que
 * mostrar, a regra continua lá. A ordem dos Campos não muda.
 */
export function camposDaContaAPagar(
  status: readonly StatusDefinition[],
  task: Task,
  definicoes: readonly FieldDefinition[],
  /** Os Campos que quem olha preenche como Convidado (`guestFieldWriter`): nunca recolhem, nem vazios. */
  doConvidado: readonly Id[] = [],
): { readonly visiveis: readonly FieldDefinition[]; readonly vazios: readonly FieldDefinition[]; readonly naoSeAplicam: readonly FieldDefinition[] } {
  const valorDe = (id: Id) => task.fieldValues.find((v) => v.definitionId === id && v.state === "ativo")?.value;
  const preenchido = (valor: unknown) => !(valor === undefined || valor === null || valor === "" || (Array.isArray(valor) && valor.length === 0));
  const requisitos = status.flatMap((s) => [...(s.exitRequirements ?? []), ...(s.entryRequirements ?? [])]);
  const visiveis: FieldDefinition[] = [];
  const vazios: FieldDefinition[] = [];
  const naoSeAplicam: FieldDefinition[] = [];
  for (const definicao of definicoes) {
    if (
      preenchido(valorDe(definicao.id)) ||
      definicao.required === true ||
      A_VISTA_NA_CONTA_A_PAGAR.has(definicao.id) ||
      doConvidado.includes(definicao.id)
    ) {
      visiveis.push(definicao);
      continue;
    }
    const doCampo = requisitos.filter((r) => r.definitionId === definicao.id);
    const valeAgora = doCampo.some((r) => !r.whenDefinitionId || String(valorDe(r.whenDefinitionId) ?? "") === String(r.whenValue ?? ""));
    if (valeAgora) visiveis.push(definicao);
    else if (doCampo.length > 0 && doCampo.every((r) => r.whenDefinitionId !== undefined && preenchido(valorDe(r.whenDefinitionId)))) naoSeAplicam.push(definicao);
    else vazios.push(definicao);
  }
  return { visiveis, vazios, naoSeAplicam };
}

/** A primeira letra em maiúscula: a frase que abre o valor de uma linha ("Sem Checklist · sem Subtarefa"). */
function comMaiuscula(texto: string): string {
  return texto.charAt(0).toLocaleUpperCase("pt-BR") + texto.slice(1);
}

/** O ícone de cada tipo de Campo, na lista compacta. */
function iconeDeCampo(tipo: string): LucideIcon {
  switch (tipo) {
    case "number":
    case "currency":
    case "percent":
      return Hash;
    case "date":
      return CalendarDays;
    case "checkbox":
      return SquareCheck;
    case "singleSelect":
    case "multiSelect":
      return ListChecks;
    case "person":
      return UserRound;
    case "file":
      return Paperclip;
    case "url":
      return Link2;
    case "email":
      return Mail;
    case "phone":
      return Phone;
    default:
      return Type;
  }
}

/**
 * B36 — de onde vem o estado da Tarefa quando ela mesma não está assim: o nível mais próximo de cima no
 * mesmo estado (a Tarefa-mãe e as de cima dela, depois a Lista, a Subpasta, a Pasta e o Espaço).
 * `quem` serve à frase do motivo ("a Lista dela"); `rotulo`, à faixa ("a Lista <nome>"); `origem` é o
 * contêiner que recorta a Lixeira (`?origem=`).
 */
function causaDoEstado(
  state: DataState,
  task: Task,
  caminho: readonly PathNode[],
  estado: Lifecycle,
): { readonly quem: string; readonly rotulo: string; readonly nome: string; readonly href: string; readonly feminino: boolean; readonly origem?: string } | undefined {
  const vistas = new Set<Id>([task.id]);
  let maeId = task.parentTaskId;
  while (maeId !== undefined && !vistas.has(maeId)) {
    vistas.add(maeId);
    const mae = state.tasks.find((t) => t.id === maeId);
    if (!mae) break;
    if (mae.lifecycle === estado) {
      return { quem: "a Tarefa-mãe", rotulo: "a Tarefa-mãe", nome: mae.title, href: `/estrutura/tarefas/${mae.id}`, feminino: true };
    }
    maeId = mae.parentTaskId;
  }
  for (const no of [...caminho].reverse()) {
    if (no.type === "list") {
      if (state.lists.find((l) => l.id === no.id)?.lifecycle === estado) {
        return { quem: "a Lista dela", rotulo: "a Lista", nome: no.name, href: `/estrutura/listas/${no.id}`, feminino: true, origem: no.id };
      }
    } else if (no.type === "folder") {
      const pasta = state.folders.find((f) => f.id === no.id);
      if (pasta?.lifecycle === estado) {
        const palavra = pasta.parentType === "folder" ? "Subpasta" : "Pasta";
        return { quem: `a ${palavra} dela`, rotulo: `a ${palavra}`, nome: no.name, href: `/estrutura/pastas/${no.id}`, feminino: true, origem: no.id };
      }
    } else if (state.spaces.find((s) => s.id === no.id)?.lifecycle === estado) {
      return { quem: "o Espaço dela", rotulo: "o Espaço", nome: no.name, href: `/estrutura/espacos/${no.id}`, feminino: false, origem: no.id };
    }
  }
  return undefined;
}

/** O valor de um Campo como se lê: moeda, porcentagem, data, nome da pessoa, sim/não, lista. */
function valorDeCampo(state: DataState, fmt: Formatters, tipo: string, valor: unknown): ReactNode {
  // O vazio é "Vazio", como nas outras linhas da ficha: a linha o apaga (`vazio`) e o nome acessível fica "<Campo> Vazio".
  if (valor === undefined || valor === null || valor === "") return "Vazio";
  if (tipo === "checkbox") return valor === true ? "Sim" : "Não";
  // Campo de arquivo guarda ids (checklist 7.3): mostra o nome de cada arquivo.
  if (tipo === "file") {
    const brutos = Array.isArray(valor) ? valor.map(String) : [String(valor)];
    return brutos.map((v) => state.files.find((f) => f.id === v)?.name ?? v).join(", ");
  }
  if (tipo === "currency" && typeof valor === "number") return fmt.money({ amount: valor, currency: "BRL" });
  if (tipo === "number" && typeof valor === "number") return fmt.number(valor);
  if (tipo === "percent" && typeof valor === "number") return fmt.number(valor) + "%";
  if (tipo === "date" && typeof valor === "string") return fmt.civilDate(valor);
  if (tipo === "dateTime" && typeof valor === "string") return fmt.instant(valor);
  if (tipo === "person" && typeof valor === "string") {
    return state.members.find((m) => m.id === valor)?.displayName ?? state.agents.find((a) => a.id === valor)?.name ?? valor;
  }
  if (Array.isArray(valor)) return valor.map(String).join(", ");
  return String(valor);
}

/**
 * A linha rótulo→valor da ficha no molde da `RecordRow`, para o que ela não
 * hospeda: rótulo que é `<label>`, editor com menu flutuante (o `truncate`
 * dela cortaria o menu) e valor que precisa quebrar linha.
 */
function Attribute({
  label,
  children,
}: {
  readonly label: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <dt className="app-meta shrink-0">{label}</dt>
      <dd className="app-base min-w-0 text-right" style={{ color: "var(--texto)" }}>
        {children}
      </dd>
    </div>
  );
}

/** A6.2 — every recorded action shows the actor and, when present, the delegate. */
function authorLabel(state: DataState, actor: ActorRef): string {
  if (actor.kind === "member") {
    return (
      state.members.find((m) => m.id === actor.id)?.displayName ??
      "Membro removido"
    );
  }
  // Fase 9, D-03: o Convidado não recebe Agentes nem Automações — sem o registro, só o rótulo (nunca "Agente (Agente)").
  if (actor.kind === "agent") {
    const nome = state.agents.find((a) => a.id === actor.id)?.name;
    return nome === undefined ? "Agente" : `${nome} (Agente)`;
  }
  if (actor.kind === "automation") {
    const nome = state.automations.find((a) => a.id === actor.id)?.name;
    return nome === undefined ? "Automação" : `${nome} (Automação)`;
  }
  return ACTOR_KIND_LABEL[actor.kind] ?? actor.kind;
}
