"use client";

/**
 * T10 — Lista. Four Visualizações over the same collection of Tasks.
 *
 * The Quadro columns ARE the definitions of the effective Status Set, in order,
 * coloured by category (RN-LIS-05, A4.3). Dragging changes the status through
 * the same operation the panel uses, so the List functionalities are enforced.
 */

import Link from "next/link";
import { BookOpen, FileStack, FolderInput, KeyRound, LayoutTemplate, Link2, MessageSquare, Settings } from "lucide-react";
import { use, useState } from "react";
import { useData, useIdsNaoConfirmados, useLastResult, usePendentes, useRunConfirmado, useSession } from "@/dados/store";
import {
  containerAdminRefusal,
  effectiveLifecycleOfList,
  memberReachesContainer,
  effectiveListConfig,
  effectiveLifecycleOfTask,
} from "@n1/dominio/derive";
import {
  applyView,
  createTask,
  listWriteRefusal,
} from "@n1/dominio/operations";
import { listaSemCanaisNasTabelas, vinculosDoCrmDaTarefa } from "@n1/dominio/derive-conversacional";
import { LISTA_SEM_CANAIS } from "@n1/dominio/operations/canais";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import { useCanais } from "@/dados/crm/canais";
import { ProvedorDoResumoDasTarefas } from "@/dados/crm/tarefas-conversacionais";
import { CP } from "@n1/dominio/operations/financeiro";
import { abrirGuiaDoFinanceiro } from "@/features/financeiro/guia/guia-do-financeiro-dialogo";
import { DetalhesDaLista } from "@/features/estrutura/detalhes-da-lista";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { TASK_PANEL_PARAM, useTaskPanel } from "@/features/estrutura/task-panel";
import { useMoveTaskDialog } from "@/features/estrutura/move-task-dialog";
import { useMoverConteinerDialog } from "@/features/estrutura/mover-conteiner-dialog";
import { DialogosDaLista } from "@/features/estrutura/dialogos-da-lista";
import { LinhaDoTempo } from "@/features/estrutura/planning-views";
import {
  NewTaskFromTemplateDialog,
  SaveTemplateDialog,
} from "@/features/estrutura/template-dialogs";
import { FILTRO_VAZIO, ViewBar } from "@/features/estrutura/view-bar";
import { SeletorDeTipoDeTarefa } from "@/features/estrutura/seletor-de-tipo";
import { QuadroDeTarefas } from "@/features/estrutura/quadro-de-tarefas";
import { TabelaPlana } from "@/features/estrutura/tabela-plana";
import { TabelaDeTarefas } from "@/features/estrutura/tabela-de-tarefas";
import { CalendarioMensal } from "@/features/estrutura/calendario-mensal";
import {
  abaDaView,
  abaInicialDaLista,
  abasDaLista,
  kindDaAba,
  ROTULO_DA_ABA,
  type LenteDaLista,
  type TipoDeAba,
} from "@/features/estrutura/tipo-de-visualizacao";
import { BotaoDeSelecao, SelecaoEmLote } from "@/features/estrutura/selecao-em-lote";
import { BarraDeCriacao, type LenteDaBarra } from "@/features/estrutura/barra-de-criacao";
import { ContagemFiltrada } from "@/features/estrutura/contagem-filtrada";
import { RelatorioDeLotePainel } from "@/features/estrutura/relatorio-de-lote";
import {
  applyFinanceFilters,
  FILTROS_INICIAIS,
  FinanceCards,
  FinanceIndicators,
  financeProfileOf,
  FinanceTable,
  type FinanceFilters,
} from "@/features/estrutura/financeiro/contas-view";
import { useNomesDosClientes } from "@/features/estrutura/financeiro/use-nomes-dos-clientes";
import { QuadroConversacional } from "@/features/estrutura/quadro-conversacional";
import { linkVisivel, SEM_LINK_PARA_QUEM_NAO_ADMINISTRA } from "@/features/estrutura/link-publico";
import {
  Abas,
  AcoesDoCabecalho,
  AvisosFlutuantes,
  CorpoDeTela,
  Icone,
  EmptyState,
  PageHeader,
  StateSeal,
  Toast,
  type AcaoDoCabecalho,
  type AtalhoDoCabecalho,
  type ItemDeMenu,
} from "@/features/shell/ui";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { useCicloDeVidaDoConteiner } from "@/features/estrutura/ciclo-de-vida-do-conteiner";
import type { OperationResult } from "@n1/dominio";
import type { Task, View, ViewFilters } from "@n1/dominio/types";
import type { RelatorioDeLote } from "@n1/dominio/operations/lote";
import { AcessosDoConteinerDialog } from "@/features/estrutura/acessos-do-conteiner-dialog";

type ViewKind = TipoDeAba;
const VIEW_LABEL = ROTULO_DA_ABA;

/** O parâmetro da Visualização aberta no endereço (`?visao=quadro`). */
const PARAMETRO_DA_VISAO = "visao";

/**
 * O instante de um aviso da tela. Uma função do módulo, e não `Date.now()` direto no `reportar`: o
 * `reportar` vai como prop `report` aos filhos, e o React Compiler não sabe que ele só roda num gesto
 * (nunca no render), então acusaria a chamada impura.
 */
function agora(): number {
  return Date.now();
}

/**
 * A lente de tipos de Visualização: as Listas do Financeiro não têm restrição;
 * a conversacional não planeja esforço (sem Linha do tempo).
 */
function lenteDaLista(list: { readonly id: string; readonly modeloDeTarefa?: string }): LenteDaLista {
  if (financeProfileOf(list.id) !== undefined) return "financeira";
  return list.modeloDeTarefa === "conversacional" ? "conversacional" : "comum";
}

export default function ListaPage({
  params,
}: {
  params: Promise<{ lista: string }>;
}) {
  const { lista } = use(params);
  const state = useData((data) => data);
  const runConfirmado = useRunConfirmado();
  const { memberId } = useSession();
  const [vendoAcessos, setVendoAcessos] = useState(false);
  // B38a — a Lista que o Membro não alcança não existe para ele.
  const list = state.lists.find(
    (l) =>
      l.id === lista && memberReachesContainer(state, memberId, "list", l.id),
  );
  const config = list ? effectiveListConfig(state, list.id) : null;
  // 15-40 (3.4.5): os Canais de atendimento da Lista conversacional vêm das tabelas (`GET /canais`, só os
  // ativos), não do Canal projetado no estado antigo. Hook antes do `return` de "Lista não encontrada";
  // só a Lista conversacional vai à api. Enquanto a resposta não chega (ou se ela falha) a página não
  // afirma "sem canais": o servidor é a barreira de verdade (D-04), a tela só avisa com o dado na mão.
  const canaisDaApi = useCanais({ limite: LIMITES_CRM.paginaMaxima }, { pausado: list?.modeloDeTarefa !== "conversacional" });
  const canais = canaisDaApi.data?.itens;
  // 15-19: o nome do cliente das contas de Contas a receber vem de `POST /crm/nomes`, uma chamada para a
  // Lista inteira (não para o recorte filtrado: digitar na busca não refaz a chamada). Fica antes do
  // `return` de "Lista não encontrada" por ser hook; fora da lente financeira a lista é vazia e não chama a api.
  const nomesDosClientes = useNomesDosClientes(
    state,
    list && financeProfileOf(list.id) ? state.tasks.filter((t) => t.listId === list.id) : [],
  );
  // 2.6.2, D-07 — as abas vêm da configuração efetiva (o Espaço e a Pasta
  // definem), filtradas pela lente; a Lista abre na padrão salva dela quando o
  // tipo está entre as abas, senão na inicial da configuração (D-06).
  const abas: readonly TipoDeAba[] = list && config ? abasDaLista(config.views.disponiveis, lenteDaLista(list)) : ["lista"];
  const padraoSalva = state.views.find(
    (v) => v.listId === lista && v.ownerKind === "container" && v.isDefault,
  );
  const abaInicial: TipoDeAba = config ? abaInicialDaLista(abas, padraoSalva, config.views.inicial) : "lista";
  // A Visualização padrão da Lista abre aplicada; o resto parte do vazio. Uma
  // padrão de tipo que a Lista não mostra fica guardada e não abre (D-06).
  const padrao = padraoSalva && abas.includes(abaDaView(padraoSalva.kind)) ? padraoSalva : undefined;
  const query = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  // trabalho-60 — a Visualização aberta também vai ao endereço (`?visao=`): dá para mandar o link do
  // Quadro e voltar com o navegador. O estado local continua sendo quem desenha (a troca é imediata);
  // o endereço o acompanha, e um `?visao=` que muda por fora (voltar/avançar) o reconduz.
  // `visaoVista` é só o que o endereço tinha no desenho anterior, e a troca de aba NÃO o mexe: o ajuste
  // do render age quando o endereço muda de fato. Gravar nele a aba escolhida (como era) fazia o ajuste
  // ver o `?visao=` antigo como mudança e devolver a aba antiga até a navegação do Next chegar: com um
  // `?visao=` já no endereço, clicar outra Visualização não mudava nada (o mesmo defeito que a fusão tirou
  // de Minhas Tarefas).
  const visaoDaUrl = query.get(PARAMETRO_DA_VISAO);
  const visaoPedida = visaoDaUrl !== null && (abas as readonly string[]).includes(visaoDaUrl) ? (visaoDaUrl as ViewKind) : null;
  const [abaEscolhida, setAbaEscolhida] = useState<ViewKind>(visaoPedida ?? abaInicial);
  const [visaoVista, setVisaoVista] = useState(visaoDaUrl);
  if (visaoDaUrl !== visaoVista) {
    setVisaoVista(visaoDaUrl);
    if (visaoPedida) setAbaEscolhida(visaoPedida);
  }
  const setView = (proxima: ViewKind) => {
    setAbaEscolhida(proxima);
    const next = new URLSearchParams(query.toString());
    next.set(PARAMETRO_DA_VISAO, proxima);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  // Se outro Membro tira o tipo da aba aberta, a Lista volta à inicial: a aba
  // mostrada nunca é uma que a configuração efetiva não oferece.
  const view: ViewKind = abas.includes(abaEscolhida) ? abaEscolhida : abaInicial;
  const [newTitle, setNewTitle] = useState("");
  /* O Tipo da Tarefa que a BARRA DO TOPO vai criar. Nasce indefinido e o
     seletor o reconduz ao padrão da Lista — o mesmo que o domínio usaria se
     ninguém escolhesse. Cada compositor de grupo guarda o dele: uma escolha
     feita aqui não governa o "+" de um grupo, nem o contrário. */
  const [novoTipo, setNovoTipo] = useState<string | undefined>(undefined);
  const [criandoConta, setCriandoConta] = useState(false);
  // "Nova Tarefa" da Lista conversacional (C35): o Status vem do "+" do grupo.
  const [novaConversacional, setNovaConversacional] = useState<{ readonly statusId?: string } | null>(null);
  const [criandoSerie, setCriandoSerie] = useState(false);
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [financeFilters, setFinanceFilters] =
    useState<FinanceFilters>(FILTROS_INICIAIS);
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [criandoDeModelo, setCriandoDeModelo] = useState(false);
  const [filters, setFilters] = useState<ViewFilters>(
    padrao?.filters ?? FILTRO_VAZIO,
  );
  const [sortBy, setSortBy] = useState<View["sortBy"] | undefined>(
    padrao?.sortBy,
  );
  const [activeViewId, setActiveViewId] = useState<string | null>(
    padrao?.id ?? null,
  );
  const [selecao, setSelecionadas] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [selecionando, setSelecionando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    text: string;
    taskId?: string;
  } | null>(null);
  /*
   * escritor-A-18 — o aviso de sucesso sai na hora (a gravação é otimista), e a recusa do servidor
   * chega depois, pelo `lastResult` do store. Sem ler isto, a faixa verde ficava dizendo que deu certo
   * enquanto o valor voltava atrás em silêncio. A faixa vermelha vale só para um gesto DESTA tela que
   * ainda espera o servidor (o molde do `tentativaAtual` de `painel-aprovacao.tsx`): `espera` é o
   * instante do aviso verde desse gesto, e acaba quando o servidor respondeu tudo (`usePendentes` em
   * zero) sem recusar. Uma recusa LOCAL, de qualquer componente (o arrasto do Quadro, o popup da
   * Tarefa, a árvore da casca), nunca a acende: ela não traz a marca `doServidor` do store, e a desta
   * tela já virou o aviso de erro (`mostrarErro` encerra a espera).
   */
  const [espera, setEspera] = useState<number | null>(null);
  const ultimoResultado = useLastResult();
  const pendentes = usePendentes();
  const recusaDoServidor =
    espera !== null && ultimoResultado && !ultimoResultado.ok && ultimoResultado.doServidor !== undefined && ultimoResultado.at > espera
      ? ultimoResultado
      : undefined;
  // O servidor respondeu tudo sem recusar: o gesto desta tela terminou bem, e a espera acaba.
  if (espera !== null && pendentes === 0 && recusaDoServidor === undefined) setEspera(null);
  const mostrarErro = (mensagem: string) => {
    setEspera(null);
    setNotice(null);
    setError(mensagem);
  };
  const reportar = (
    result: { ok: boolean; error?: string },
    message: string,
  ) => {
    if (result.ok) {
      // Depois de um sucesso, o -1 garante que uma recusa do servidor no MESMO milissegundo ainda conte.
      setEspera(agora() - 1);
      setError(null);
      setNotice({ text: message });
    } else {
      mostrarErro(result.error ?? "Não foi possível concluir a operação.");
    }
  };
  // O Quadro (e o conversacional) avisam a recusa do arrasto por `onError`: é local, e encerra a espera.
  const aoErroDoQuadro = (mensagem: string | null) => (mensagem === null ? setError(null) : mostrarErro(mensagem));
  /*
   * O relatório de um lote (Plan 03-13) NÃO pode morar dentro do painel do
   * lote (`SelecaoEmLote`): um lote 100% bem-sucedido esvazia a seleção, e o
   * painel desmonta junto — o relatório sumiria no mesmo instante em que passa
   * a ser a única prova do que aconteceu. Pior no caso `parcial`: as contas
   * parciais mudaram de Status e podem sair do filtro corrente, saindo também
   * de `selecionadas` (a seleção só vale para o que está na tela) — o relato
   * mais importante seria o mais fácil de perder. Por isso a página guarda o
   * relatório à parte, fora de qualquer condicional de seleção.
   */
  const [relatorioDeLote, setRelatorioDeLote] = useState<{
    readonly relatorio: RelatorioDeLote;
    readonly nomeDoStatus: string;
  } | null>(null);
  const { openTaskId, openTask, closeTask } = useTaskPanel();
  // D-15: o `router.push` direto da Reunião no Quadro do Funil não passa pela guarda de âncoras.
  const naoConfirmados = useIdsNaoConfirmados();
  // O popup da Tarefa abre o diálogo de mover pela URL; a Lista só o hospeda.
  const { movingTaskId, closeMove } = useMoveTaskDialog();
  const { openMover } = useMoverConteinerDialog();
  // O ciclo de vida da Lista (o mesmo gancho do Espaço e da Pasta): com o estado PRÓPRIO fora de "ativo",
  // a primária do cabeçalho é a volta (Desarquivar ou Restaurar, PADRÕES §1). Antes do retorno, como todo gancho.
  const ciclo = useCicloDeVidaDoConteiner({ kind: "list", container: list, report: reportar });

  if (!list || !config) return <NaoEncontrado oQue="Lista" />;

  const effective = effectiveLifecycleOfList(state, list.id);
  const restrictedBy =
    effective !== list.lifecycle ? config.path.at(-2) : undefined;
  const administra = containerAdminRefusal(state, memberId, "list", list.id);
  // Quem não cria Tarefa aqui (Convidado) vê o porquê antes do clique.
  const criacaoRecusada =
    canais !== undefined && listaSemCanaisNasTabelas(list, canais) ? LISTA_SEM_CANAIS : listWriteRefusal(state, memberId, list.id);
  // O Formulário da Lista à mão no topo: abrir a página pública e copiar o link
  // para mandar a quem pede (o editor continua em Configurações › Formulários).
  const formulariosAtivos = state.forms.filter((f) => f.listId === list.id && f.lifecycle === "ativo" && f.enabled);
  const copiarLinkDoFormulario = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/f/${secret}`);
      reportar({ ok: true }, "Link do formulário copiado.");
    } catch {
      reportar({ ok: false, error: "Não foi possível copiar: abra o formulário e copie o endereço do navegador." }, "");
    }
  };
  const daPastaFinanceiro = config.path.some((node) => node.type === "folder" && node.id === CP.folderId);

  // As Listas do Financeiro (Contas a pagar, Contas a receber) têm a lente
  // financeira: pelo id da Lista, não pelo nome de um Tipo.
  const lente = financeProfileOf(list.id);
  const financeira = lente !== undefined;
  // C35 — a Lista conversacional: cada Tarefa nasce de um Contato.
  const conversacional = list.modeloDeTarefa === "conversacional";
  // Precedência das lentes da barra principal: financeira > conversacional.
  const lenteDaBarra: LenteDaBarra = financeira ? "financeira" : conversacional ? "conversacional" : "comum";
  const pedidaPelaUrl = query.get("nova-tarefa") !== null;
  const todas = state.tasks
    .filter(
      (task) => task.listId === list.id && task.parentTaskId === undefined,
    )
    .filter((task) => effectiveLifecycleOfTask(state, task.id) !== "naLixeira");
  // No Quadro do Funil, uma Reunião é a call: abre a tela dela, não um painel.
  const abrirNoQuadro = (taskId: string) => {
    if (naoConfirmados.has(taskId)) return;
    const t = todas.find((x) => x.id === taskId);
    if (t && state.taskTypes.find((x) => x.id === t.taskTypeId)?.name === "Reunião") router.push(`/crm/reunioes/${t.id}`);
    else openTask(taskId);
  };
  // A Visualização filtra o que este Membro já alcança — nunca amplia.
  const filtradas = applyView(state, todas, {
    filters,
    ...(sortBy ? { sortBy } : {}),
  });
  const tasks = financeira
    ? applyFinanceFilters(state, filtradas, financeFilters, new Date(), nomesDosClientes)
    : filtradas;
  const filtrando = tasks.length !== todas.length;
  // Quando a tabela é a primeira coisa do corpo, o cabeçalho fixo dela encosta
  // na barra de cima — sem respiro. O que aparecer antes dela traz o seu.
  const tabelaColada = view === "tabela" || (financeira && view === "lista");
  const respiroAntes = tabelaColada ? "pt-3 " : "";
  // A seleção só vale para o que está na tela: mudar um filtro com linhas
  // marcadas não deixa ids invisíveis na barra em lote.
  const selecionadas: ReadonlySet<string> = new Set(
    [...selecao].filter((id) => tasks.some((t) => t.id === id)),
  );
  const filtrosAvancados =
    Object.values(filters).filter(
      (v) => v !== undefined && v !== "" && v !== false,
    ).length + (sortBy ? 1 : 0);

  const definitions = [...config.statusSet.definitions].sort(
    (a, b) => a.order - b.order,
  );
  // O relatório carrega só o `statusId`; o nome é resolvido aqui, uma vez,
  // para `RelatorioDeLotePainel` (que não recebe Tarefa nem Status — T-3-55).
  const aoReceberRelatorio = (relatorio: RelatorioDeLote) => {
    const nomeDoStatus =
      definitions.find((d) => d.id === relatorio.statusId)?.name ?? relatorio.statusId;
    // escritor-A-23 — um lote que só mudou Status já está dito no aviso de uma linha: o painel, com os
    // zeros, repetia o resultado e empurrava a Lista para baixo. Ele fica para o que pede atenção.
    const temOQueMostrar = relatorio.recusadas + relatorio.parciais + relatorio.jaEstavam + relatorio.ocorrenciasCriadas > 0;
    setRelatorioDeLote(temOQueMostrar ? { relatorio, nomeDoStatus } : null);
  };
  // O único gesto de seleção (2.1.4): liga/desliga, limpa as marcadas e, como a
  // seleção só existe na Visualização Lista, leva a pessoa para lá.
  const alternarSelecao = () => {
    setSelecionando((v) => !v);
    setSelecionadas(new Set());
    if (view !== "lista" && abas.includes("lista")) setView("lista");
  };
  const marcarUma = (id: string) =>
    setSelecionadas((atual) => {
      const next = new Set(atual);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const marcarVarias = (ids: readonly string[], on: boolean) =>
    setSelecionadas((atual) => {
      const next = new Set(atual);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  // A seleção em lote só existe na aba Lista (A19): sem ela entre as abas, o botão não liga.
  const motivoDaSelecao = selecionando
    ? undefined
    : !abas.includes("lista")
      ? "A seleção em lote só existe na Visualização Lista."
      : criacaoRecusada;
  const botaoDeSelecao = (
    <BotaoDeSelecao
      selecionando={selecionando}
      aoAlternar={alternarSelecao}
      {...(motivoDaSelecao !== undefined ? { desligadoPor: motivoDaSelecao } : {})}
    />
  );

  /* O aviso nomeia o que NASCEU, não a lente da tela: numa Lista do Financeiro
     quem escolhe "Tarefa" no seletor não criou uma "Conta". */
  const nomeDoTipo = (taskTypeId: string) =>
    state.taskTypes.find((t) => t.id === taskTypeId)?.name ?? (financeira ? "Conta" : "Tarefa");

  /* O aviso e o popup usam o id que o SERVIDOR deu (checklist E1): o da cópia
     local é de outro registro quando a ponte gravou no mesmo instante. */
  const aoConfirmarCriacao = (confirmado: OperationResult<Task>) => {
    // A resposta do servidor já chegou: o aviso daqui é ela, e o `lastResult` dela não se repete.
    if (!confirmado.ok) {
      mostrarErro(confirmado.error);
      return;
    }
    setNotice({
      text: `${nomeDoTipo(confirmado.value.taskTypeId)} criada: ${confirmado.value.title}.`,
      taskId: confirmado.value.id,
    });
    if (financeira) openTask(confirmado.value.id);
  };

  const create = () => {
    if (!newTitle.trim()) return;
    const { local: result, confirmado } = runConfirmado((data, memberId) =>
      createTask(data, memberId, {
        listId: list.id,
        title: newTitle.trim(),
        ...(novoTipo ? { taskTypeId: novoTipo } : {}),
      }),
    );
    if (result.ok) {
      setNewTitle("");
      setError(null);
      setCriandoConta(false);
      // A Tarefa nova pode nascer fora da Visualização em uso (o Calendário só
      // desenha Tarefas com data): o aviso nomeia e dá o caminho para abri-la.
      // Uma conta nasce só com o nome; Valor, Vencimento e Forma se editam no
      // popup (que é a Tarefa completa), sem sair da Lista.
      void confirmado.then(aoConfirmarCriacao);
    } else {
      mostrarErro(result.error);
    }
  };

  // A barra de criação de conta abre por dois caminhos — o botão "Nova conta"
  // (estado) e o "+" da árvore (`?nova-tarefa=1`). Cancelar desfaz os dois:
  // só o estado, e a URL segurava a barra aberta.
  const fecharCriacao = () => {
    setCriandoConta(false);
    setNewTitle("");
    // Desistir apaga a escolha junto com o título: uma escolha viva e sem
    // campo à vista voltaria a valer na próxima criação, sem ninguém pedir.
    setNovoTipo(undefined);
    if (pedidaPelaUrl) {
      const next = new URLSearchParams(query.toString());
      next.delete("nova-tarefa");
      router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false });
    }
  };

  // Na Lista conversacional o "+" da árvore (`?nova-tarefa=1`) abre o diálogo,
  // não um campo de título: o pedido da URL vale como o clique no botão.
  const dialogoConversacional = conversacional && effective === "ativo" && (novaConversacional !== null || pedidaPelaUrl);
  const fecharNovaConversacional = () => {
    setNovaConversacional(null);
    if (pedidaPelaUrl) fecharCriacao();
  };
  // A Tarefa nasceu: o popup dela abre no lugar do diálogo. Uma só troca de
  // URL, porque `openTask` preservaria o `nova-tarefa` e o diálogo voltaria.
  const abrirTarefaCriada = (taskId: string) => {
    const next = new URLSearchParams(query.toString());
    next.delete("nova-tarefa");
    next.set(TASK_PANEL_PARAM, taskId);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  // O "+" de um grupo: a Tarefa nasce já naquele Status. A conta do Financeiro
  // nasce só com o nome e abre no popup, onde Valor, Vencimento e Forma se editam.
  const criarNoGrupo = (title: string, statusId?: string, taskTypeId?: string): boolean => {
    const { local: result, confirmado } = runConfirmado((data, memberId) =>
      createTask(data, memberId, {
        listId: list.id,
        title,
        ...(statusId ? { statusId } : {}),
        ...(taskTypeId ? { taskTypeId } : {}),
      }),
    );
    if (result.ok) {
      setError(null);
      void confirmado.then(aoConfirmarCriacao);
      return true;
    }
    mostrarErro(result.error);
    return false;
  };
  /* O seletor do Tipo, quando a Lista enxerga mais de um: a mesma peça na
     barra do topo e no compositor de cada grupo. Ele se apaga sozinho (devolve
     `null`) onde não há escolha — numa Lista com um Tipo só, a barra fica como
     sempre foi. */
  const seletorDeTipo = (valor: string | undefined, aoEscolher: (taskTypeId: string) => void) => (
    <SeletorDeTipoDeTarefa state={state} listId={list.id} value={valor} onChange={aoEscolher} />
  );
  // Numa Lista conversacional NUNCA há compositor por título: o "+" abre o
  // diálogo com o Status daquele grupo (`onMais`), e a Tarefa nasce do Contato.
  const criaNoGrupo = effective === "ativo" && !conversacional ? criarNoGrupo : undefined;
  const maisConversacional =
    conversacional && effective === "ativo" ? { onMais: (statusId: string) => setNovaConversacional({ statusId }) } : {};

  /* O cabeçalho (WP4). As secundárias e a primária são só as que existem hoje: o formulário à mão
     e, nas Listas do Financeiro, a série de parcelas e a conta nova. O resto mora no ⋯.

     As Listas do Financeiro (a lente) são de outro pacote do pente fino: o cabeçalho delas fica como
     era, com "Configurações" e "Acessos" à vista, "De modelo" na barra da conta e o ⋯ só com o link do
     formulário, o Guia, "Salvar como modelo" e "Mover para…". O vídeo do Financeiro acha tudo pelos
     mesmos nomes: o link "Configurações" e, depois dele, o botão "Ações". */
  const formularioAberto = formulariosAtivos[0] && linkVisivel(formulariosAtivos[0].secret) ? formulariosAtivos[0] : undefined;
  const configuracoesDaLista = `/estrutura/listas/${list.id}/configuracoes`;
  const atalhosDoCabecalho: AtalhoDoCabecalho[] = financeira ? [] : [{ rotulo: "Configurações", icone: Settings, href: configuracoesDaLista }];
  const secundariasDoCabecalho: AcaoDoCabecalho[] = [
    ...(formularioAberto ? [{ rotulo: "Abrir formulário", href: `/f/${formularioAberto.secret}`, externo: true }] : []),
    ...(financeira
      ? [
          { rotulo: "Configurações", href: configuracoesDaLista },
          { rotulo: "Acessos", onClick: () => setVendoAcessos(true) },
        ]
      : []),
    ...(lente?.kind === "receber" && effective === "ativo"
      ? [{ rotulo: "Nova série de parcelas", onClick: () => setCriandoSerie(true), ...(criacaoRecusada ? { desligadoPor: criacaoRecusada } : {}) }]
      : []),
  ];
  // PADRÕES §1 — com a Lista arquivada ou na lixeira (o estado PRÓPRIO dela), a primária é a volta.
  const primariaDoCabecalho: AcaoDoCabecalho | undefined =
    lente && effective === "ativo"
      ? { rotulo: lente.labels.nova, onClick: () => setCriandoConta(true), ...(criacaoRecusada ? { desligadoPor: criacaoRecusada } : {}) }
      : ciclo.primaria;
  // "Nova Tarefa de modelo" saiu da barra de criação (era "De modelo"): na conversacional não existe,
  // porque a Tarefa de lá nasce de um Contato, no diálogo dela.
  const recusaDoModelo = effective !== "ativo" ? "Esta Lista não está ativa: não recebe Tarefas novas." : criacaoRecusada;
  const menuDoCabecalho: ItemDeMenu[] = [
    ...formulariosAtivos.map((form) => ({
      label: "Copiar link do formulário",
      icone: Link2,
      ...(formulariosAtivos.length > 1 ? { detalhe: form.name } : {}),
      onSelect: () => void copiarLinkDoFormulario(form.secret),
      // Fase 9, 1.1.3: sem o segredo (quem não administra a Lista) não há link a copiar.
      ...(linkVisivel(form.secret) ? {} : { disabledReason: SEM_LINK_PARA_QUEM_NAO_ADMINISTRA }),
    })),
    ...(daPastaFinanceiro ? [{ label: "Guia do Financeiro", icone: BookOpen, onSelect: abrirGuiaDoFinanceiro }] : []),
    ...(financeira ? [] : [{ label: "Acessos", icone: KeyRound, onSelect: () => setVendoAcessos(true) }]),
    ...(conversacional || financeira
      ? []
      : [{ label: "Nova Tarefa de modelo", icone: FileStack, onSelect: () => setCriandoDeModelo(true), ...(recusaDoModelo ? { disabledReason: recusaDoModelo } : {}) }]),
    { label: "Salvar como modelo", icone: LayoutTemplate, onSelect: () => setSalvandoModelo(true), ...(administra ? { disabledReason: administra } : {}) },
    // D-10 — por último.
    { label: "Mover para…", icone: FolderInput, onSelect: () => openMover(list.id), ...(administra ? { disabledReason: administra } : {}) },
  ];
  /*
    trabalho-40 — nas Listas do Financeiro o "Filtros" mora na barra da lente (a `FinanceToolbar`), não na
    ViewBar: o "Limpar" devolve o foco a ele (ou, sem ele, à busca da mesma barra), e não ao <body>.
  */
  const focarFiltrosDaLente = () => {
    const busca = document.getElementById("busca-contas");
    const barra = busca?.closest(".barra-de-filtros");
    const filtros = barra ? [...barra.querySelectorAll<HTMLButtonElement>("button")].find((b) => /^Filtros\b/.test(b.textContent?.trim() ?? "")) : undefined;
    (filtros ?? busca)?.focus();
  };
  // A barra de Visualizações: escondida na lente sem filtro aberto, e numa Lista sem Tarefa nenhuma (escritor-A-39).
  const barraEscondida = (financeira && !filtrosAbertos && filtrosAvancados === 0) || (todas.length === 0 && filtrosAvancados === 0 && !financeira);

  return (
    // 14-15 (3.3.3): UMA chamada ao resumo da api por Lista; o cartão, a linha da tabela, o cartão de
    // Reunião e a ficha aberta em popup leem Contato, Canal, última Mensagem e Negócio desta resposta.
    <ProvedorDoResumoDasTarefas tarefas={conversacional ? todas : []}>
    <div className="flex h-full flex-col">
      <PageHeader
        // escritor-A-11 — a trilha para no pai: o último nó era a própria Lista, repetida ao lado no título.
        path={config.path.slice(0, -1).map((node, index) => (
          <span key={node.id}>
            {index > 0 ? " › " : ""}
            <Link
              href={
                node.type === "space"
                  ? `/estrutura/espacos/${node.id}`
                  : `/estrutura/pastas/${node.id}`
              }
              title={node.name}
              className="hover:underline"
            >
              {node.name}
            </Link>
          </span>
        ))}
        title={list.name}
        {...(conversacional
          ? {
              // A conversacional leva o balão da conversa.
              icon: (
                <span
                  aria-hidden="true"
                  className="grid place-items-center rounded-[var(--r-controle)]"
                  style={{ width: "var(--controle-h-sm)", height: "var(--controle-h-sm)", background: "var(--acento-lavado)", color: "var(--acento)" }}
                >
                  <Icone de={MessageSquare} tamanho="sm" />
                </span>
              ),
            }
          : {})}
        seal={<StateSeal state={effective} />}
        meta={
          lente
            ? `${todas.length} ${todas.length === 1 ? "conta" : "contas"}`
            : conversacional
              ? (() => {
                  // Quantas pessoas, não quantos Vínculos: duas Tarefas do mesmo Contato contam um. Pelos ids dos Vínculos, sem chamar a api.
                  const contatos = new Set(todas.map((t) => vinculosDoCrmDaTarefa(state, t).contatoId).filter(Boolean)).size;
                  return `${todas.length} ${todas.length === 1 ? "Tarefa" : "Tarefas"} · ${contatos} ${contatos === 1 ? "Contato" : "Contatos"}`;
                })()
              : `${todas.length} ${todas.length === 1 ? "Tarefa" : "Tarefas"}`
        }
        {...(conversacional || list.plannedPeriod?.start
          ? {
              details: <DetalhesDaLista list={list} conversacional={conversacional} canais={canais} />,
            }
          : {})}
        // WP4 — o cabeçalho de toda Lista é o `AcoesDoCabecalho`: a engrenagem das Configurações como
        // atalho de ícone (o link continua se chamando "Configurações"), a(s) secundária(s), a primária
        // (a da lente financeira, ou a volta da Lista arquivada ou na lixeira) e o ⋯ "Ações" logo depois
        // (o vídeo do Financeiro o acha por esse nome, depois do link "Configurações"). Acessos, Nova
        // Tarefa de modelo, Salvar como modelo e Mover moram no ⋯; na lente, o desenho de antes.
        actions={<AcoesDoCabecalho atalhos={atalhosDoCabecalho} secundarias={secundariasDoCabecalho} {...(primariaDoCabecalho ? { primaria: primariaDoCabecalho } : {})} menu={menuDoCabecalho} />}
      />
      {/* 12.4.4 — quem tem acesso a este contêiner: conceder e revogar. Fora do cabeçalho (sticky com z-index). */}
      <AcessosDoConteinerDialog open={vendoAcessos} type="list" id={list.id} onClose={() => setVendoAcessos(false)} />
      {ciclo.dialogos}
      <SaveTemplateDialog
        kind="lista"
        sourceId={list.id}
        open={salvandoModelo}
        onClose={() => setSalvandoModelo(false)}
        report={reportar}
      />
      <NewTaskFromTemplateDialog
        listId={list.id}
        open={criandoDeModelo}
        onClose={() => setCriandoDeModelo(false)}
        onCreated={(taskId, title) =>
          setNotice({ text: `Tarefa criada: ${title}.`, taskId })
        }
        report={reportar}
      />

      {restrictedBy ? (
        <p
          className="app-base shrink-0 px-4 py-2"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          {effective === "arquivado" ? "Arquivada" : "Na lixeira"} porque{" "}
          {restrictedBy.type === "space" ? "o Espaço" : "a Pasta"}{" "}
          <em>{restrictedBy.name}</em> está{" "}
          {effective === "arquivado" ? "arquivado" : "na lixeira"}.
        </p>
      ) : null}

      {lente ? (
        <div className="shrink-0 px-4 pb-2 pt-3">
          <FinanceIndicators
            state={state}
            profile={lente}
            tasks={todas}
            active={financeFilters.grupo}
            onPick={(grupo) => setFinanceFilters({ ...financeFilters, grupo })}
          />
        </div>
      ) : null}

      {/* Uma única aba não deixa nada a escolher: a barra não é desenhada (A18). */}
      {abas.length > 1 ? (
        <Abas
          rotulo="Visualizações"
          abas={abas.map((kind) => ({ chave: kind, rotulo: VIEW_LABEL[kind] }))}
          ativa={view}
          aoTrocar={(chave) => setView(chave as ViewKind)}
        />
      ) : null}

      {effective === "ativo" ? (
        <BarraDeCriacao
          lente={lenteDaBarra}
          listId={list.id}
          {...(criacaoRecusada ? { criacaoRecusada } : {})}
          fim={botaoDeSelecao}
          aoNovaConversacional={() => setNovaConversacional({})}
          campo={{
            aberto: criandoConta || pedidaPelaUrl,
            titulo: newTitle,
            aoMudarTitulo: setNewTitle,
            tipo: novoTipo,
            aoMudarTipo: setNovoTipo,
            aoCriar: create,
            // Na lente financeira, "De modelo" continua na barra da conta (o desenho de antes).
            ...(financeira ? { aoCriarDeModelo: () => setCriandoDeModelo(true) } : {}),
            aoCancelar: fecharCriacao,
            autoFocar: pedidaPelaUrl || criandoConta,
          }}
          {...(lente
            ? {
                financeiro: {
                  perfil: lente,
                  filtros: financeFilters,
                  aoFiltrar: setFinanceFilters,
                  aoAbrirFiltros: () => setFiltrosAbertos((v) => !v),
                  filtrosAvancados,
                },
              }
            : {})}
        />
      ) : null}

      <SelecaoEmLote
        tasks={tasks}
        definitions={definitions}
        selecionadas={selecionadas}
        onSelecionar={setSelecionadas}
        onRelatorio={aoReceberRelatorio}
        report={reportar}
        selecionando={selecionando}
      />

      <CorpoDeTela semRespiro={tabelaColada}>
        {relatorioDeLote ? (
          <div className={`${respiroAntes}mb-4`}>
            <RelatorioDeLotePainel
              relatorio={relatorioDeLote.relatorio}
              nomeDoStatus={relatorioDeLote.nomeDoStatus}
              onFechar={() => setRelatorioDeLote(null)}
              onAbrirConta={openTask}
            />
          </div>
        ) : null}

        {/* escritor-A-39 — uma Lista sem Tarefa nenhuma não tem o que filtrar: a barra de Visualizações
            espera a primeira (a não ser que um filtro aberto já esteja valendo). */}
        <div className={barraEscondida ? "hidden" : `${respiroAntes}mb-4`}>
          <ViewBar
            listId={list.id}
            filters={filters}
            sortBy={sortBy}
            onFilters={(next) => {
              setFilters(next);
              setActiveViewId(null);
            }}
            onSort={(next) => {
              setSortBy(next);
              setActiveViewId(null);
            }}
            activeViewId={activeViewId}
            kind={kindDaAba(view)}
            abas={abas}
            onOpenView={(aberta) => {
              setActiveViewId(aberta?.id ?? null);
              setFilters(aberta?.filters ?? FILTRO_VAZIO);
              setSortBy(aberta?.sortBy);
              // RELO-05 — a Visualização lembra o tipo em que foi salva: abrir troca a aba.
              if (aberta) setView(abaDaView(aberta.kind));
            }}
            report={reportar}
            {...(financeira ? { panelOpen: filtrosAbertos, aoFocarFiltros: focarFiltrosDaLente } : {})}
          />
          {filtrando ? (
            <ContagemFiltrada x={tasks.length} y={todas.length} financeira={financeira} />
          ) : null}
        </div>

        {/* escritor-A-22 — os avisos são Toast: o de sucesso expira sozinho (não atravessa a troca de
            modo dizendo o que já passou), o de erro fica até a pessoa dispensar. A recusa do servidor
            que chega depois do aviso verde (escritor-A-18) toma o lugar dele, e dispensá-la leva o verde
            junto (ele afirmava um sucesso que não houve). Eles flutuam no pé do corpo (`AvisosFlutuantes`,
            a regra do WP5 para toda tela): no fluxo, o aviso de cada arraste no Quadro empurrava o quadro
            inteiro uns 60 px logo depois de soltar o cartão e o devolvia ao expirar. A camada é filha
            DIRETA do corpo (o bloco de contenção do sticky é o pai: dentro de outro invólucro ela
            rolaria junto com a Lista). */}
        <AvisosFlutuantes>
          {recusaDoServidor ? (
            <Toast
              tone="error"
              onDismiss={() => {
                setEspera(null);
                setNotice(null);
              }}
            >
              {recusaDoServidor.doServidor === "recusa"
                ? `O servidor recusou a última alteração e ela foi desfeita: ${recusaDoServidor.error}`
                : `A última alteração foi desfeita: ${recusaDoServidor.error}`}
            </Toast>
          ) : notice ? (
            <Toast
              key={notice.text}
              tone="success"
              onDismiss={() => setNotice(null)}
              {...(notice.taskId
                ? {
                    acao: (
                      <Link href={`/estrutura/tarefas/${notice.taskId}`} className="app-base shrink-0 underline">
                        Abrir
                      </Link>
                    ),
                  }
                : {})}
            >
              {notice.text}
            </Toast>
          ) : null}
          {error ? (
            <Toast tone="error" onDismiss={() => setError(null)}>
              {error}
            </Toast>
          ) : null}
        </AvisosFlutuantes>

        <div key={view} className="aparecer">
        {/* escritor-A-39 — o Quadro vazio desenha as colunas (cada uma com o "+" do cabeçalho, que cria
            ali; o tracejado só diz que ela está vazia, como no quadro de Negócios): uma Lista nova não
            começa por uma frase solta, e a coluna vazia é o alvo do arraste. */}
        {tasks.length === 0 && (!financeira || todas.length === 0) && !(view === "quadro" && !filtrando && !conversacional && !lente) ? (
          filtrando ? (
            <EmptyState
              title="Nenhuma Tarefa passa por este filtro."
              hint={`${todas.length === 1 ? "A única Tarefa desta Lista fica fora dele" : `As ${todas.length} Tarefas desta Lista ficam fora dele`}. Limpe o filtro para vê-las.`}
            />
          ) : lente ? (
            <EmptyState
              title={lente.labels.semContas}
              hint={`Use “${lente.labels.nova}” para lançar a primeira.`}
            />
          ) : (
            <EmptyState
              title="Nenhuma Tarefa nesta Lista ainda."
              {...(effective === "ativo" && criacaoRecusada === undefined
                ? { hint: conversacional ? "Use “Nova Tarefa”, acima: cada Tarefa nasce de um Contato." : "Escreva o título no campo “Nova Tarefa”, acima, e aperte Enter." }
                : {})}
            />
          )
        ) : view === "quadro" && conversacional ? (
          // O quadro de cartões com rosto da Lista conversacional.
          <QuadroConversacional
            state={state}
            tasks={tasks}
            definitions={definitions}
            onError={aoErroDoQuadro}
            report={reportar}
            openTask={abrirNoQuadro}
            {...(criacaoRecusada ? { criacaoRecusada } : {})}
            {...maisConversacional}
          />
        ) : view === "quadro" ? (
          <QuadroDeTarefas
            state={state}
            tasks={tasks}
            definitions={definitions}
            onError={aoErroDoQuadro}
            report={reportar}
            openTask={openTask}
            {...(lente ? { financeiro: lente } : {})}
            {...(criaNoGrupo ? { onCreateInGroup: criaNoGrupo, seletorDeTipo } : {})}
            {...(criacaoRecusada ? { criacaoRecusada } : {})}
          />
        ) : view === "calendario" ? (
          <CalendarioMensal state={state} tasks={tasks} openTask={openTask} editavel={effective === "ativo"} report={reportar} />
        ) : view === "tabela" ? (
          <TabelaPlana state={state} tasks={tasks} editavel={effective === "ativo"} report={reportar} openTask={openTask} />
        ) : view === "linha" ? (
          <LinhaDoTempo
            state={state}
            tasks={tasks}
            openTask={openTask}
            editavel={effective === "ativo" && criacaoRecusada === undefined}
            report={reportar}
          />
        ) : lente ? (
          <>
            <div className="hidden sm:block">
              <FinanceTable
                state={state}
                profile={lente}
                tasks={tasks}
                nomes={nomesDosClientes}
                grupoFiltrado={financeFilters.grupo}
                {...(criaNoGrupo ? { onCreateInGroup: criaNoGrupo, seletorDeTipo } : {})}
                {...(criacaoRecusada ? { criacaoRecusada } : {})}
                definitions={definitions}
                selected={selecionadas}
                selecionando={selecionando}
                onToggle={marcarUma}
                onToggleMany={marcarVarias}
                openTask={openTask}
                report={reportar}
              />
            </div>
            <div className="sm:hidden">
              <FinanceCards state={state} profile={lente} tasks={tasks} nomes={nomesDosClientes} openTask={openTask} />
            </div>
          </>
        ) : (
          // A Lista de Tarefas é a mesma tabela do Financeiro: grupos por Status,
          // colunas, ações rápidas no hover e o menu de mover — só mudam as palavras.
          <TabelaDeTarefas
            state={state}
            tasks={tasks}
            definitions={definitions}
            openTask={openTask}
            filters={filters}
            report={reportar}
            selecionando={selecionando}
            rotulo="Tarefa"
            conversacional={conversacional}
            {...maisConversacional}
            {...(criaNoGrupo ? { onCreateInGroup: criaNoGrupo, seletorDeTipo } : {})}
            {...(criacaoRecusada ? { criacaoRecusada } : {})}
            {...(selecionando
              ? { selected: selecionadas, onToggle: marcarUma, onToggleMany: marcarVarias }
              : {})}
          />
        )}
        </div>
      </CorpoDeTela>

      <DialogosDaLista
        listId={list.id}
        financeira={financeira}
        conversacional={conversacional}
        {...(lente?.kind === "receber"
          ? {
              serie: {
                aberta: criandoSerie,
                aoFechar: () => setCriandoSerie(false),
                aoCriar: (novas: readonly Task[], cliente: string) => {
                  // As novas nascem "para receber": um filtro de cartão as esconderia.
                  setFinanceFilters(FILTROS_INICIAIS);
                  setError(null);
                  setNotice({
                    text: `${novas.length} conta(s) a receber criada(s) para ${cliente}, em “A receber”.`,
                    ...(novas[0] ? { taskId: novas[0].id } : {}),
                  });
                },
              },
            }
          : {})}
        conversacionalAberto={dialogoConversacional}
        statusDaConversacional={novaConversacional?.statusId}
        aoFecharConversacional={fecharNovaConversacional}
        aoNovaConversacional={(text, taskId) => {
          // A Tarefa nasceu com a conversa: o popup dela abre no lugar do diálogo.
          setNovaConversacional(null);
          setError(null);
          setNotice({ text, taskId });
          abrirTarefaCriada(taskId);
        }}
        openTaskId={openTaskId}
        aoFecharTarefa={closeTask}
        movingTaskId={movingTaskId}
        aoFecharMover={closeMove}
        aoMoverTarefa={(text) => {
          // A Tarefa foi para outra Lista: o popup dela fecha, e o aviso fica à vista. É um gesto desta
          // tela (o diálogo mora aqui): uma recusa do servidor depois dele toma o lugar do aviso.
          closeTask();
          reportar({ ok: true }, text);
        }}
        report={reportar}
      />
    </div>
    </ProvedorDoResumoDasTarefas>
  );
}
