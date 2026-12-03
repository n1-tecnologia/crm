"use client";

/**
 * T10 — Lista. Four Visualizações over the same collection of Tasks.
 *
 * The Quadro columns ARE the definitions of the effective Status Set, in order,
 * coloured by category (RN-LIS-05, A4.3). Dragging changes the status through
 * the same operation the panel uses, so the List functionalities are enforced.
 *
 * Segunda passada (G2), o desenho da página:
 * - parados no topo, só o cabeçalho, as abas e UMA barra (a de criação, com as
 *   Visualizações no fim dela, U-246); na lente financeira, os cartões rolam com
 *   a lista (U-194) e o cabeçalho da tabela gruda no topo do corpo;
 * - o painel dos filtros flutua sobre o corpo (não empurra a tabela, U-193), e os
 *   diálogos das Visualizações moram fora da barra (Lei 2);
 * - a aba acende no clique e o corpo diz que está carregando enquanto a
 *   Visualização nova se desenha (`useDeferredValue`, U-166), com a altura da
 *   anterior reservada durante a troca (U-068);
 * - os cartões somam o que a barra e o painel filtram, sem o filtro do próprio
 *   cartão, e o cabeçalho conta as contas da lente sem as arquivadas e segue o
 *   filtro ("23 de 3.034 contas", U-174);
 * - a Lista arquivada ou na lixeira diz que é só leitura, com a volta, e o vazio
 *   diz por quê (U-263); as Solicitações de pagamento contam "solicitações" e
 *   mostram Valor e quem recebe (U-175).
 */

import Link from "next/link";
import { BookOpen, FileStack, FolderInput, KeyRound, LayoutTemplate, Link2, Loader2, MessageSquare, Settings } from "lucide-react";
import { use, useDeferredValue, useEffect, useId, useRef, useState } from "react";
import {
  CRIACAO_DESCARTADA,
  useAcoesDeFatias,
  useData,
  useIdsNaoConfirmados,
  useLastResult,
  usePendentes,
  useRunConfirmado,
  useSession,
  useSincronia,
} from "@/dados/store";
import { useEstadoDaLista } from "@/dados/tarefas/fatias";
import { useInativos } from "@/dados/inativos";
import { EsqueletoDeTela } from "@/design/esqueletos";
import { PRAZO_DO_PEDIDO_MS } from "@/dados/transporte";
import {
  containerAdminRefusal,
  effectiveLifecycleOfList,
  memberReachesContainer,
  effectiveListConfig,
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
import { FILTRO_VAZIO, useBarraDeVisualizacoes } from "@/features/estrutura/view-bar";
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
import { BarraDeCriacao, focarCampoDeCriacao, type LenteDaBarra } from "@/features/estrutura/barra-de-criacao";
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
import { contasPorExtenso, ehListaDeSolicitacoes, solicitacoesPorExtenso } from "@/features/estrutura/financeiro/lens";
import { useNomesDosClientes } from "@/features/estrutura/financeiro/use-nomes-dos-clientes";
import { QuadroConversacional } from "@/features/estrutura/quadro-conversacional";
import { linkVisivel, SEM_LINK_PARA_QUEM_NAO_ADMINISTRA } from "@/features/estrutura/link-publico";
import {
  Abas,
  AcoesDoCabecalho,
  AvisosFlutuantes,
  BarraDeFiltros,
  Button,
  CONSULTA_DA_TELA_LARGA,
  CorpoDeTela,
  Icone,
  EmptyState,
  limparMotivoDoDominio,
  PageHeader,
  StateSeal,
  Toast,
  useConsultaDeMidia,
  type AcaoDoCabecalho,
  type AtalhoDoCabecalho,
  type ItemDeMenu,
} from "@/features/shell/ui";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { useFormat } from "@/features/shell/use-format";
import { AvisosDeCriacaoNaoConfirmada } from "@/features/estrutura/avisos-de-criacao-incerta";
import { comoContinuacao } from "@/features/estrutura/como-continuacao";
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

/** Contas a pagar não pede nome de cliente nenhum (U-166): a lista vazia, a mesma a cada desenho, deixa o memo valer. */
const SEM_CONTAS: readonly Task[] = [];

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
  const fmt = useFormat();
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
  // Terceira passada · P3-4 (U-166): só Contas a receber tem cliente (o `counterpart` de Contas a pagar ignora os
  // nomes). Passar as 3.034 contas a pagar rodava `clienteDe` (uma busca inteira em `state.links`) para cada uma, a cada
  // desenho, e o memo do gancho nunca acertava, porque o array era novo; a chave do SWR já era o conjunto vazio.
  const nomesDosClientes = useNomesDosClientes(
    state,
    list && financeProfileOf(list.id)?.kind === "receber" ? state.tasks.filter((t) => t.listId === list.id) : SEM_CONTAS,
  );
  // U-166: a lente monta só a tabela (tela larga) ou só a pilha do celular, nunca as duas (ver o corpo, abaixo).
  const telaLarga = useConsultaDeMidia(CONSULTA_DA_TELA_LARGA);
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
  /** O corpo da Visualização à vista: a altura dele fica reservada durante a troca (U-068). */
  const corpoDaVista = useRef<HTMLDivElement>(null);
  const [alturaReservada, setAlturaReservada] = useState<number | null>(null);
  const setView = (proxima: ViewKind) => {
    // U-068: a altura da Visualização que sai segura o corpo até a nova se desenhar (o corpo remonta pela `key`).
    const altura = corpoDaVista.current?.offsetHeight ?? 0;
    setAlturaReservada(altura > 0 ? altura : null);
    setAbaEscolhida(proxima);
    const next = new URLSearchParams(query.toString());
    next.set(PARAMETRO_DA_VISAO, proxima);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  // Se outro Membro tira o tipo da aba aberta, a Lista volta à inicial: a aba
  // mostrada nunca é uma que a configuração efetiva não oferece.
  const view: ViewKind = abas.includes(abaEscolhida) ? abaEscolhida : abaInicial;
  /*
   * U-166 — a aba acende NO CLIQUE: a Visualização nova se desenha como valor adiado (`useDeferredValue`),
   * e enquanto isso a de antes fica à vista, com o "Carregando" ao lado das abas. Antes, o clique ficava 8 s
   * sem resposta na Lista de 3.034 contas, porque a aba só mudava depois de a Visualização inteira montar.
   */
  const vistaMostrada = useDeferredValue(view);
  const trocandoDeVista = vistaMostrada !== view;
  // A Visualização nova já está no corpo: a reserva sai no quadro seguinte (o corpo já mediu a altura dela).
  useEffect(() => {
    if (alturaReservada === null || trocandoDeVista) return;
    const quadro = typeof requestAnimationFrame === "function" ? requestAnimationFrame(() => setAlturaReservada(null)) : undefined;
    const reserva = quadro === undefined ? setTimeout(() => setAlturaReservada(null), 0) : undefined;
    return () => {
      if (quadro !== undefined) cancelAnimationFrame(quadro);
      if (reserva !== undefined) clearTimeout(reserva);
    };
  }, [alturaReservada, trocandoDeVista, vistaMostrada]);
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
  /** A Visualização de onde a pessoa entrou na seleção (r2-trabalho-2-1-04): "Sair da seleção" volta a ela. */
  const [visaoAntesDaSelecao, setVisaoAntesDaSelecao] = useState<ViewKind | null>(null);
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
  // Fechamento · Frente A (U-226): o sinal de sincronia do U-005 (G4). A hora da última leitura boa só anda quando uma
  // queda acaba: a gravação INCERTA cuja releitura falhou deixa de ser aviso quando o servidor volta.
  const { ultimaLeituraBoaEm } = useSincronia();
  const recusaAEspera =
    espera !== null && ultimoResultado && !ultimoResultado.ok && ultimoResultado.doServidor !== undefined && ultimoResultado.at > espera
      ? ultimoResultado
      : undefined;
  // A incerta que a sincronia já resolveu sai como quem a dispensa: leva o verde junto (ele afirmava o que não se sabe).
  const incertaResolvida = recusaAEspera?.doServidor === "incerta" && ultimaLeituraBoaEm > recusaAEspera.at;
  if (incertaResolvida) {
    setEspera(null);
    setNotice(null);
  }
  const recusaDoServidor = incertaResolvida ? undefined : recusaAEspera;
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
  /*
   * Fechamento · Frente A (revisão) — a confirmação de uma criação pode chegar muito depois do clique (a conferência
   * da criação que ficou sem resposta, o "Tentar de novo"). Ela só pede o popup da conta nova; quem decide abrir é
   * este efeito, que só corre com a página montada e lê o endereço de AGORA (o do clique desfaria a Visualização e o
   * filtro escolhidos depois dele). Abre só como resposta ao clique: a confirmação dentro do prazo de um pedido e
   * nenhum popup aberto. A que chega pela conferência, minutos depois, fica no aviso "… entrou na Lista." com o
   * "Abrir": abrir sozinho arrastava de volta para a Lista quem já tinha saído dela, e trocava o popup de outra conta
   * aberta no meio. O id é o do servidor, já confirmado: a guarda D-15 do `openTask` não se aplica.
   */
  const [contaParaAbrir, setContaParaAbrir] = useState<{ readonly id: string; readonly clicadoEm: number } | null>(null);
  const contaJaDecidida = useRef<{ readonly id: string; readonly clicadoEm: number } | null>(null);
  useEffect(() => {
    if (contaParaAbrir === null || contaJaDecidida.current === contaParaAbrir) return;
    contaJaDecidida.current = contaParaAbrir;
    if (agora() - contaParaAbrir.clicadoEm > PRAZO_DO_PEDIDO_MS || query.has(TASK_PANEL_PARAM)) return;
    const next = new URLSearchParams(query.toString());
    next.set(TASK_PANEL_PARAM, contaParaAbrir.id);
    router.replace(`${pathname}?${next}`, { scroll: false });
  }, [contaParaAbrir, pathname, query, router]);
  // D-15: o `router.push` direto da Reunião no Quadro do Funil não passa pela guarda de âncoras.
  const naoConfirmados = useIdsNaoConfirmados();
  // O popup da Tarefa abre o diálogo de mover pela URL; a Lista só o hospeda.
  const { movingTaskId, closeMove } = useMoveTaskDialog();
  const { openMover } = useMoverConteinerDialog();
  // O ciclo de vida da Lista (o mesmo gancho do Espaço e da Pasta): com o estado PRÓPRIO fora de "ativo",
  // a primária do cabeçalho é a volta (Desarquivar ou Restaurar, PADRÕES §1). Antes do retorno, como todo gancho.
  // Terceira passada · P3-7 (U-223): Desarquivar (e Restaurar) pelo cabeçalho ou pela faixa some com o botão; o foco que
  // caía no `<body>` vai ao título da Lista.
  const ciclo = useCicloDeVidaDoConteiner({ kind: "list", container: list, report: reportar, aoCairOFoco: "titulo" });
  /*
    trabalho-40 — nas Listas do Financeiro o "Filtros" mora na barra da lente (a `FinanceToolbar`), não na
    ViewBar: o "Limpar" e o Esc do painel devolvem o foco a ele (ou, sem ele, à busca da mesma barra).
  */
  const focarFiltrosDaLente = () => {
    const busca = document.getElementById("busca-contas");
    const barraDaLente = busca?.closest(".barra-de-filtros");
    // Fechamento · Frente C: aberto, o «Filtros» da lente diz «Ocultar filtros» (como o da `view-bar`).
    const filtros = barraDaLente ? [...barraDaLente.querySelectorAll<HTMLButtonElement>("button")].find((b) => /^(?:Filtros|Ocultar filtros)\b/.test(b.textContent?.trim() ?? "")) : undefined;
    // Revisão do P3-4: fora do ativo a lente não tem a barra dela, e o «Limpar» da barra de reserva some junto com o filtro
    // (a barra inteira sai). O foco vai à aba da Visualização aberta, logo acima, e não ao `<body>`.
    const abaAberta = barraDaLente
      ? null
      : document.querySelector<HTMLElement>('[role="tablist"][aria-label="Visualizações"] [role="tab"][aria-selected="true"]:not([hidden])');
    (filtros ?? busca ?? abaAberta)?.focus();
  };
  const idDaPagina = useId();
  const idDoPainelDeFiltros = `${idDaPagina}-filtros`;
  const lenteDaPagina = list ? financeProfileOf(list.id) : undefined;
  /** A Lista no ativo (o estado efetivo: o dela, o da Pasta e o do Espaço). Antes do retorno: o gancho de baixo a lê. */
  const listaAtiva = list ? effectiveLifecycleOfList(state, list.id) === "ativo" : false;
  /*
   * As Visualizações (filtros, ordem e as salvas) em peças (U-246, U-193): os controles vão para o fim da barra
   * da criação (uma barra só), o painel flutua sobre o corpo e os diálogos moram fora da barra (Lei 2). Numa Lista
   * fora do ativo não se salva Visualização nova (U-263). Antes do retorno, como todo gancho.
   */
  const barra = useBarraDeVisualizacoes({
    listId: list?.id ?? lista,
    filters,
    sortBy,
    kind: kindDaAba(view),
    abas,
    onFilters: (next) => {
      setFilters(next);
      setActiveViewId(null);
    },
    onSort: (next) => {
      setSortBy(next);
      setActiveViewId(null);
    },
    activeViewId,
    onOpenView: (aberta) => {
      setActiveViewId(aberta?.id ?? null);
      setFilters(aberta?.filters ?? FILTRO_VAZIO);
      setSortBy(aberta?.sortBy);
      // RELO-05 — a Visualização lembra o tipo em que foi salva: abrir troca a aba.
      if (aberta) setView(abaDaView(aberta.kind));
    },
    report: reportar,
    podeSalvar: listaAtiva,
    idDoPainel: idDoPainelDeFiltros,
    // O painel flutua sobre a tabela e os cartões: fundo opaco, ou as linhas apareceriam através dos rótulos.
    painelFlutuante: true,
    // Terceira passada · P3-4 (r2-fin-2-01): na lente ativa, as Visualizações moram dentro do painel (`controlesNoPainel`),
    // e a barra dela não muda ao abrir, ao fechar nem ao filtrar. Fora do ativo, não: lá não há a barra da lente (a
    // `FinanceToolbar` mora na barra de criação, que não se desenha) nem como abrir o painel, e as Visualizações voltam à
    // barra de reserva (`barraEscondida`, abaixo), com o chip da aplicada e o "Limpar".
    ...(lenteDaPagina
      ? { panelOpen: filtrosAbertos, aoFocarFiltros: focarFiltrosDaLente, aoFecharPainel: () => setFiltrosAbertos(false), controlesNoPainel: listaAtiva }
      : {}),
  });

  /*
    Fase 18 (D-18-09) — a carga normal do Espaço não traz o que está arquivado ou na lixeira, nem a Lista que é ela
    mesma (ou está numa Pasta ou Espaço) arquivada. Dois pedidos sob demanda, antes do `return` de "Lista não
    encontrada" (regra dos hooks):
      - a Lista não está no estado: pode ser uma arquivada aberta pelo endereço; pede os contêineres inativos e,
        se ela aparecer, continua pedindo (senão a próxima re-hidratação a tiraria de novo);
      - as Tarefas arquivadas dela: só com o interruptor "Mostrar arquivadas" ligado, ou sempre que a própria Lista
        é inativa (todas as Tarefas dela o são, e a página sempre as mostrou).
    A Tarefa na lixeira nunca aparece na Lista, como antes.
  */
  const [mostrarArquivadas, setMostrarArquivadas] = useState(false);
  const listaInativa = list !== undefined && effectiveLifecycleOfList(state, list.id) !== "ativo";
  const procurandoNosInativos = useInativos("conteineres", undefined, list === undefined || listaInativa);
  const arquivadasDaLista = useInativos("lista", lista, mostrarArquivadas || listaInativa);
  /*
    Fase 18 (D-18-01, D-18-02, D-18-03): as Tarefas da Lista não vêm na estrutura do Espaço; `useEstadoDaLista`
    abre a Lista no store e pede a fatia dela. O título, as abas, a barra e os filtros saem da estrutura e
    aparecem na hora; o lugar das linhas mostra o esqueleto enquanto a fatia não chega. Uma Lista já vista volta
    `pronta` (ou `atualizando`, e relê em silêncio) sem esqueleto. No modo inteiro (rotas públicas) é sempre `pronta`.
  */
  const fatia = useEstadoDaLista(lista);
  const { carregarLista } = useAcoesDeFatias();
  const carregandoAsTarefas = fatia.situacao === "carregando";

  if (!list || !config) {
    if (procurandoNosInativos.carregando) return <EsqueletoDeTela forma="lista" />;
    return <NaoEncontrado oQue="Lista" />;
  }

  if (listaInativa && arquivadasDaLista.carregando) return <EsqueletoDeTela forma="lista" />;

  const effective = effectiveLifecycleOfList(state, list.id);
  const restrictedBy =
    effective !== list.lifecycle ? config.path.at(-2) : undefined;
  const administra = containerAdminRefusal(state, memberId, "list", list.id);
  // Quem não cria Tarefa aqui (Convidado) vê o porquê antes do clique. A frase é do domínio, lida direto (não passa pelo
  // store): sai pelo sanitizador da Frente D, como na tabela da lente que recebe o mesmo motivo (U-064).
  const criacaoRecusada =
    canais !== undefined && listaSemCanaisNasTabelas(list, canais)
      ? LISTA_SEM_CANAIS
      : limparMotivoDoDominio(listWriteRefusal(state, memberId, list.id));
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
  /*
   * As Tarefas RAIZ da Lista fora da lixeira. Terceira passada · P3-4 (U-166): sem a busca linear por Tarefa. Era
   * `effectiveLifecycleOfTask(state, task.id) !== "naLixeira"` para cada uma, e a derivação começa com um
   * `state.tasks.find` (O(N²) nas 3.034 contas, a cada desenho). Para uma Tarefa raiz ela é o mais restritivo entre o
   * estado da Tarefa e o da Lista (o laço dos pais não roda), e o da Lista já está em `effective`: é a mesma conta,
   * repetida aqui para Tarefa raiz. `pagina-da-lista-todas.test.tsx` a confere contra a derivação do domínio.
   */
  const todas =
    effective === "naLixeira"
      ? []
      : state.tasks.filter((task) => {
          if (task.listId !== list.id || task.parentTaskId !== undefined || task.lifecycle === "naLixeira") return false;
          // Fase 18 (D-18-09): a arquivada (a própria Tarefa, ou a Lista que a contém) só aparece com o interruptor
          // "Mostrar arquivadas" ligado, ou quando a própria Lista é inativa (todas as Tarefas dela o são).
          // Para uma raiz, é o mesmo resultado de `effectiveLifecycleOfTask` sem a busca linear por Tarefa.
          return (task.lifecycle === "ativo" && effective === "ativo") || mostrarArquivadas || listaInativa;
        });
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
  /*
   * U-174 — os cartões somam as contas que a barra (busca, Empresa, período) e o painel deixam passar, SEM o
   * filtro do próprio cartão: escolher "Vencidas" não zera "A pagar". A tabela recebe as mesmas, recortadas pelo
   * grupo do cartão (uma passada só pelos filtros da barra; o grupo é o da lente, o mesmo de `applyFinanceFilters`).
   */
  const agoraDaPagina = new Date();
  const paraOsCartoes = lente
    ? applyFinanceFilters(state, filtradas, { ...financeFilters, grupo: "" }, agoraDaPagina, nomesDosClientes)
    : filtradas;
  const tasks =
    lente && financeFilters.grupo !== ""
      ? paraOsCartoes.filter((t) => lente.groupOf(state, t, agoraDaPagina) === financeFilters.grupo)
      : paraOsCartoes;
  const filtrando = tasks.length !== todas.length;
  /*
   * O cabeçalho da lente conta as contas da Lista SEM as arquivadas (U-177: elas moram no grupo "Arquivadas",
   * fora do fluxo) e segue o filtro: "23 de 3.034 contas".
   */
  const contasNaLista = lente ? todas.filter((t) => t.lifecycle === "ativo").length : 0;
  const contasNoFiltro = lente && filtrando ? tasks.filter((t) => t.lifecycle === "ativo").length : contasNaLista;
  // U-175 — a Lista das Solicitações de pagamento (a do Guia do Financeiro): conta e nomeia solicitações.
  const solicitacoes = ehListaDeSolicitacoes(list.id);
  // A Prioridade e o Tipo saem da tabela das Solicitações quando são iguais em toda a Lista (não só no filtro: a coluna não pisca).
  const primeiraDaLista = todas[0];
  const ocultarNasSolicitacoes = solicitacoes && primeiraDaLista
    ? {
        prioridade: todas.every((t) => t.priority === primeiraDaLista.priority),
        tipo: todas.every((t) => t.taskTypeId === primeiraDaLista.taskTypeId),
      }
    : undefined;
  // Quando a tabela é a primeira coisa do corpo, o cabeçalho fixo dela encosta
  // na barra de cima — sem respiro. O que aparecer antes dela traz o seu.
  // Na lente, os cartões vêm antes da tabela no corpo (U-194): ela não é mais a primeira coisa dele. Fora dela,
  // a barra de Visualizações saiu do corpo (U-246), e a tabela da Lista também encosta na barra.
  const tabelaColada = !financeira && (vistaMostrada === "tabela" || vistaMostrada === "lista");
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
  // Terceira passada · P3-4 (r2-trabalho-2-1-04): e, ao sair, a devolve à Visualização de onde ela veio (o Calendário
  // no mês que olhava, o Quadro): `setView` regrava o `?visao=`. Só se ela continua na Lista que a seleção abriu (quem
  // trocou de aba no meio fica onde foi) e se a aba de origem ainda é uma das abas.
  const alternarSelecao = () => {
    setSelecionadas(new Set());
    if (selecionando) {
      setSelecionando(false);
      if (visaoAntesDaSelecao !== null && view === "lista" && abas.includes(visaoAntesDaSelecao)) setView(visaoAntesDaSelecao);
      setVisaoAntesDaSelecao(null);
      return;
    }
    setSelecionando(true);
    if (view !== "lista" && abas.includes("lista")) {
      setVisaoAntesDaSelecao(view);
      setView("lista");
    }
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
      // r2-trabalho-2-1-04: fora da Lista, o botão diz para onde leva (a seleção só existe na Visualização Lista).
      {...(view !== "lista" ? { rotulo: "Selecionar na Lista" } : {})}
      {...(motivoDaSelecao !== undefined ? { desligadoPor: motivoDaSelecao } : {})}
    />
  );
  // Fase 18 (D-18-09): as Tarefas arquivadas ficam fora da carga normal; o interruptor as pede ao servidor.
  const interruptorDeArquivadas = (
    <button
      type="button"
      onClick={() => setMostrarArquivadas((ligado) => !ligado)}
      aria-pressed={mostrarArquivadas}
      title={mostrarArquivadas ? "Esconder as Tarefas arquivadas desta Lista" : "Mostrar também as Tarefas arquivadas desta Lista"}
      className="btn btn-contorno btn-sm"
      style={mostrarArquivadas ? { background: "var(--acento-lavado)", color: "var(--acento)" } : undefined}
    >
      Mostrar arquivadas
    </button>
  );
  const fimDaBarra = (
    <>
      {interruptorDeArquivadas}
      {arquivadasDaLista.erro ? (
        <span className="app-meta" role="status" style={{ color: "var(--erro)" }}>
          Não foi possível ler as arquivadas.
        </span>
      ) : null}
      {botaoDeSelecao}
    </>
  );

  /* O aviso nomeia o que NASCEU, não a lente da tela: numa Lista do Financeiro
     quem escolhe "Tarefa" no seletor não criou uma "Conta". */
  const nomeDoTipo = (taskTypeId: string) =>
    state.taskTypes.find((t) => t.id === taskTypeId)?.name ?? (financeira ? "Conta" : "Tarefa");

  /* O aviso e o popup usam o id que o SERVIDOR deu (checklist E1): o da cópia
     local é de outro registro quando a ponte gravou no mesmo instante. */
  const aoConfirmarCriacao = (clicadoEm: number) => (confirmado: OperationResult<Task>) => {
    // A resposta do servidor já chegou: o aviso daqui é ela, e o `lastResult` dela não se repete.
    if (!confirmado.ok) {
      // U-226: a pessoa descartou a criação que não foi confirmada; não há erro a dizer.
      if (confirmado.error === CRIACAO_DESCARTADA) return;
      mostrarErro(confirmado.error);
      return;
    }
    // O Tipo pode ser masculino ("Bug", "Marco"): a frase não flexiona ("Bug criada" saía assim).
    setNotice({
      text: `${nomeDoTipo(confirmado.value.taskTypeId)} “${confirmado.value.title}” entrou na Lista.`,
      taskId: confirmado.value.id,
    });
    // O popup só abre pelo efeito do topo (revisão do fechamento): aqui, só o pedido.
    if (financeira) setContaParaAbrir({ id: confirmado.value.id, clicadoEm });
  };

  const create = () => {
    if (!newTitle.trim()) return;
    const clicadoEm = agora();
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
      void confirmado.then(aoConfirmarCriacao(clicadoEm));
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
    const clicadoEm = agora();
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
      void confirmado.then(aoConfirmarCriacao(clicadoEm));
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

     Terceira passada · P3-4 (U-036, U-180, U-196): as Listas do Financeiro (a lente) usam o cabeçalho das
     outras Listas. "Configurações" é o atalho de ícone (o link continua se chamando "Configurações"), o ⋯
     "Ações" vem logo depois dele e "Acessos" é item do ⋯; "Nova série de parcelas" continua secundária em
     Contas a receber (é a criação própria de lá). Antes, a lente tinha "Configurações" e "Acessos" com texto,
     à vista, ao lado da ação principal: seis controles em Contas a pagar, sete em Contas a receber. O vídeo do
     Financeiro continua achando tudo pelos mesmos nomes: o link "Configurações" e, depois dele, o botão "Ações"
     (`gravar.mjs:178`), "Nova série de parcelas", "Abrir formulário" e "Copiar link do formulário". Só a imagem
     muda (o botão com texto vira ícone): regravar o vídeo é do dono. */
  const formularioAberto = formulariosAtivos[0] && linkVisivel(formulariosAtivos[0].secret) ? formulariosAtivos[0] : undefined;
  const configuracoesDaLista = `/estrutura/listas/${list.id}/configuracoes`;
  const atalhosDoCabecalho: AtalhoDoCabecalho[] = [{ rotulo: "Configurações", icone: Settings, href: configuracoesDaLista }];
  const secundariasDoCabecalho: AcaoDoCabecalho[] = [
    ...(formularioAberto ? [{ rotulo: "Abrir formulário", href: `/f/${formularioAberto.secret}`, externo: true }] : []),
    ...(lente?.kind === "receber" && effective === "ativo"
      ? [{ rotulo: "Nova série de parcelas", onClick: () => setCriandoSerie(true), ...(criacaoRecusada ? { desligadoPor: criacaoRecusada } : {}) }]
      : []),
  ];
  // PADRÕES §1 — com a Lista arquivada ou na lixeira (o estado PRÓPRIO dela), a primária é a volta.
  // U-175 (terceira passada · P3-4): nas Solicitações de pagamento, o campo de criar abre por uma primária, como na lente.
  const primariaDoCabecalho: AcaoDoCabecalho | undefined =
    lente && effective === "ativo"
      ? { rotulo: lente.labels.nova, onClick: () => setCriandoConta(true), ...(criacaoRecusada ? { desligadoPor: criacaoRecusada } : {}) }
      : solicitacoes && effective === "ativo"
        ? { rotulo: "+ Nova solicitação", onClick: () => setCriandoConta(true), ...(criacaoRecusada ? { desligadoPor: criacaoRecusada } : {}) }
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
    // U-036: em toda Lista, também nas do Financeiro (lá ficava à vista, com texto).
    { label: "Acessos", icone: KeyRound, onSelect: () => setVendoAcessos(true) },
    ...(conversacional || financeira
      ? []
      : [{ label: "Nova Tarefa de modelo", icone: FileStack, onSelect: () => setCriandoDeModelo(true), ...(recusaDoModelo ? { disabledReason: recusaDoModelo } : {}) }]),
    { label: "Salvar como modelo", icone: LayoutTemplate, onSelect: () => setSalvandoModelo(true), ...(administra ? { disabledReason: administra } : {}) },
    // D-10 — por último.
    { label: "Mover para…", icone: FolderInput, onSelect: () => openMover(list.id), ...(administra ? { disabledReason: administra } : {}) },
  ];
  /*
   * As Visualizações na barra. Na lente ATIVA, nunca (r2-fin-2-01, terceira passada · P3-4): moram no painel dos Filtros
   * dela, e a regra do G2, que as trazia de volta à barra com o painel aberto ou um filtro dele ligado, saiu. Na lente
   * fora do ativo (pelo estado dela, da Pasta ou do Espaço) não há barra da lente nem painel: com um filtro ligado (a
   * Visualização padrão abre aplicada), a barra de reserva mostra o chip da aplicada e o "Limpar", como antes desta
   * passada; sem ela, a Lista abria filtrada ("23 de 3.034 contas") sem dizer por quê nem como desfazer. Fora da lente,
   * não numa Lista sem Tarefa nenhuma e sem filtro (escritor-A-39).
   */
  // Fase 18: enquanto a fatia não chega a Lista parece vazia; a barra não some para reaparecer (D-18-02).
  const barraEscondida = financeira
    ? effective === "ativo" || filtrosAvancados === 0
    : !carregandoAsTarefas && todas.length === 0 && filtrosAvancados === 0;
  const visualizacoesNaBarra = !barraEscondida && barra.temControles ? barra.controles : null;
  /*
   * U-263 — a Lista arquivada (ou na lixeira) pelo estado PRÓPRIO diz, numa faixa sob o cabeçalho, que é só leitura,
   * com a volta ao lado (a mesma primária do cabeçalho, do gancho do ciclo de vida). O vazio diz por quê.
   */
  const voltaDaLista = ciclo.primaria && ciclo.primaria.onClick ? ciclo.primaria : undefined;
  const somenteLeitura =
    list.lifecycle === "arquivado"
      ? "Lista arquivada: só leitura. Nada se cria nem muda aqui até ela ser desarquivada."
      : list.lifecycle === "naLixeira"
        ? "Lista na lixeira: só leitura. Nada se cria nem muda aqui até ela ser restaurada."
        : undefined;
  // O estado do Espaço ou da Pasta que restringe a Lista, concordando com ele: "o Espaço está arquivado", "a Pasta está
  // arquivada" (saía "A Pasta “Projetos” está arquivado").
  const estadoDoPai =
    effective === "arquivado" ? (restrictedBy?.type === "space" ? "arquivado" : "arquivada") : "na lixeira";
  const porQueVazia =
    effective === "ativo"
      ? undefined
      : restrictedBy
        ? `${restrictedBy.type === "space" ? "O Espaço" : "A Pasta"} “${restrictedBy.name}” está ${estadoDoPai}, e a Lista não recebe Tarefas até ${restrictedBy.type === "space" ? "ele voltar" : "ela voltar"}.`
        : list.lifecycle === "arquivado"
          ? "A Lista está arquivada: desarquive-a para voltar a criar Tarefas."
          : "A Lista está na lixeira: restaure-a para voltar a criar Tarefas.";
  const substantivoDaLista = lente ? { um: "conta", varios: "contas" } : solicitacoes ? { um: "solicitação", varios: "solicitações" } : undefined;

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
        seal={<StateSeal state={effective} genero="feminino" />}
        {...(carregandoAsTarefas
          ? {}
          : {
              // Sem a fatia a contagem seria "0 Tarefas": não se afirma o que ainda não chegou.
              meta:
                lente
                  ? // U-174 — sem as arquivadas, e seguindo o filtro: "23 de 3.034 contas".
                    filtrando
                    ? `${contasNoFiltro.toLocaleString("pt-BR")} de ${contasPorExtenso(contasNaLista)}`
                    : contasPorExtenso(contasNaLista)
                  : solicitacoes
                    ? solicitacoesPorExtenso(todas.length)
                    : conversacional
                      ? (() => {
                          // Quantas pessoas, não quantos Vínculos: duas Tarefas do mesmo Contato contam um. Pelos ids dos Vínculos, sem chamar a api.
                          const contatos = new Set(todas.map((t) => vinculosDoCrmDaTarefa(state, t).contatoId).filter(Boolean)).size;
                          // U-064: o número em pt-BR e a palavra que concorda ("1.234 Tarefas · 1 Contato").
                          return `${fmt.contagem(todas.length, "Tarefa", "Tarefas")} · ${fmt.contagem(contatos, "Contato", "Contatos")}`;
                        })()
                      : fmt.contagem(todas.length, "Tarefa", "Tarefas"),
            })}
        {...(conversacional || list.plannedPeriod?.start
          ? {
              details: <DetalhesDaLista list={list} conversacional={conversacional} canais={canais} />,
            }
          : {})}
        // WP4 — o cabeçalho de toda Lista é o `AcoesDoCabecalho`: a engrenagem das Configurações como
        // atalho de ícone (o link continua se chamando "Configurações"), a(s) secundária(s), a primária
        // (a da lente financeira, ou a volta da Lista arquivada ou na lixeira) e o ⋯ "Ações" logo depois
        // (o vídeo do Financeiro o acha por esse nome, depois do link "Configurações"). Acessos, Nova
        // Tarefa de modelo, Salvar como modelo e Mover moram no ⋯; desde a terceira passada (U-036), também
        // na lente.
        actions={<AcoesDoCabecalho atalhos={atalhosDoCabecalho} secundarias={secundariasDoCabecalho} {...(primariaDoCabecalho ? { primaria: primariaDoCabecalho } : {})} menu={menuDoCabecalho} />}
      />
      {/* 12.4.4 — quem tem acesso a este contêiner: conceder e revogar. Fora do cabeçalho (sticky com z-index). */}
      <AcessosDoConteinerDialog open={vendoAcessos} type="list" id={list.id} onClose={() => setVendoAcessos(false)} />
      {ciclo.dialogos}
      {/* Salvar e excluir Visualização: fora da barra, que sobe com `transform` na chegada da tela (Lei 2). */}
      {barra.dialogos}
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
          {estadoDoPai}.
        </p>
      ) : null}

      {/* U-263 — a Lista arquivada (ou na lixeira) pelo estado próprio: só leitura, e a volta ao lado. */}
      {somenteLeitura ? (
        <div
          role="status"
          className="app-base flex shrink-0 flex-wrap items-center gap-3 px-4 py-2"
          style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
        >
          <span>{somenteLeitura}</span>
          {voltaDaLista && voltaDaLista.onClick ? (
            <Button size="sm" onClick={voltaDaLista.onClick} disabled={voltaDaLista.desligadoPor !== undefined} disabledReason={voltaDaLista.desligadoPor ?? ""}>
              {voltaDaLista.rotulo}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Uma única aba não deixa nada a escolher: a barra não é desenhada (A18). A aba acende no clique e,
          enquanto a Visualização nova se desenha, o lado da fileira diz que está carregando (U-166). */}
      {abas.length > 1 ? (
        <Abas
          rotulo="Visualizações"
          abas={abas.map((kind) => ({ chave: kind, rotulo: VIEW_LABEL[kind] }))}
          ativa={view}
          aoTrocar={(chave) => setView(chave as ViewKind)}
          acao={
            trocandoDeVista ? (
              <span role="status" className="app-meta inline-flex items-center gap-1.5">
                <Icone de={Loader2} tamanho="xs" className="girando" />
                {`Carregando ${VIEW_LABEL[view]}…`}
              </span>
            ) : null
          }
        />
      ) : null}

      {effective === "ativo" ? (
        <BarraDeCriacao
          lente={lenteDaBarra}
          listId={list.id}
          {...(criacaoRecusada ? { criacaoRecusada } : {})}
          // U-246: as Visualizações moram no fim desta barra (uma barra só, uma altura), antes do "Mostrar arquivadas"
          // (Fase 18) e do "Selecionar várias".
          fim={
            <>
              {visualizacoesNaBarra}
              {fimDaBarra}
            </>
          }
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
            // U-175 (terceira passada · P3-4): nas Solicitações o campo só existe aberto, pela primária do cabeçalho.
            ...(solicitacoes ? { sobDemanda: true } : {}),
            // O foco vai ao campo quando ele abre (U-191), e volta a quem o abriu quando ele fecha sem levar o foco.
            aoCancelar: fecharCriacao,
          }}
          // U-175: a barra fala no que a Lista guarda ("Título da nova solicitação", "Nova solicitação").
          {...(solicitacoes && substantivoDaLista ? { substantivo: substantivoDaLista } : {})}
          {...(lente
            ? {
                financeiro: {
                  perfil: lente,
                  filtros: financeFilters,
                  aoFiltrar: setFinanceFilters,
                  aoAbrirFiltros: () => setFiltrosAbertos((v) => !v),
                  filtrosAvancados,
                  filtrosAbertos,
                  idDoPainelDeFiltros,
                },
              }
            : {})}
        />
      ) : visualizacoesNaBarra ? (
        // Fora do ativo não se cria nada: a barra fica só com as Visualizações (sem "Salvar Visualização", U-263).
        <BarraDeFiltros>
          <span className="flex-1" />
          {visualizacoesNaBarra}
        </BarraDeFiltros>
      ) : null}

      {/* U-193 — o painel dos filtros flutua sobre o corpo, logo abaixo da barra: aberto, não empurra a tabela.
          A âncora não tem altura; o painel fica acima do cabeçalho fixo da tabela. Ele é SÓLIDO (`painelFlutuante`,
          o `--card`): o painel comum é quase transparente, e as linhas da tabela e os cartões da lente apareciam
          através dos rótulos e dos seletores dele. A sombra segue o raio do painel. */}
      {barra.painel ? (
        <div className="relative h-0 shrink-0" style={{ zIndex: "var(--z-conteudo)" }}>
          <div className="absolute inset-x-4 top-2" style={{ boxShadow: "var(--sombra-suspensa)", borderRadius: "var(--r-painel)" }}>
            {barra.painel}
          </div>
        </div>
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
        {/* U-194 — os cartões rolam com a lista: parados ficam só a barra e o cabeçalho da tabela (os ~306 px do
            topo fixo deixavam umas 10 contas à vista em 1366×768). Eles somam o que a barra e o painel filtram,
            sem o filtro do próprio cartão (U-174). */}
        {lente && !carregandoAsTarefas ? (
          <div className="mb-3">
            <FinanceIndicators
              state={state}
              profile={lente}
              tasks={paraOsCartoes}
              active={financeFilters.grupo}
              onPick={(grupo) => setFinanceFilters({ ...financeFilters, grupo })}
            />
          </div>
        ) : null}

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

        {/* A contagem do filtro; na lente quem conta é o cabeçalho ("23 de 3.034 contas"). */}
        {filtrando && !lente && !barraEscondida ? (
          <div className={respiroAntes}>
            <ContagemFiltrada x={tasks.length} y={todas.length} financeira={false} {...(substantivoDaLista ? { substantivo: substantivoDaLista } : {})} />
          </div>
        ) : null}

        {/* escritor-A-22 — os avisos são Toast: o de sucesso expira sozinho (não atravessa a troca de
            modo dizendo o que já passou), o de erro fica até a pessoa dispensar. A recusa do servidor
            que chega depois do aviso verde (escritor-A-18) toma o lugar dele, e dispensá-la leva o verde
            junto (ele afirmava um sucesso que não houve). Eles flutuam no pé do corpo (`AvisosFlutuantes`,
            a regra do WP5 para toda tela): no fluxo, o aviso de cada arraste no Quadro empurrava o quadro
            inteiro uns 60 px logo depois de soltar o cartão e o devolvia ao expirar. A camada é filha
            DIRETA do corpo (o bloco de contenção do sticky é o pai: dentro de outro invólucro ela
            rolaria junto com a Lista). */}
        <AvisosFlutuantes>
          {/* U-226: a Tarefa criada que ficou sem resposta, pelo título, com a ação de cada situação. */}
          <AvisosDeCriacaoNaoConfirmada
            listaId={list.id}
            // Revisão do P3-4: o foco volta ao campo de criar (ou à primária que o abre) só com a Lista ativa. Fora dela não
            // há campo, e a primária do cabeçalho é a volta ("Desarquivar", "Restaurar"): a Lista arquivada por outra aba
            // com um aviso na tela levava o foco a ela, e um Enter a mais a desarquivava. Sem a prop, o foco fica onde está.
            {...(effective === "ativo" ? { focarDepois: focarCampoDeCriacao } : {})}
            {...(substantivoDaLista ? { substantivo: substantivoDaLista } : {})}
          />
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
                : recusaDoServidor.doServidor === "incerta"
                  ? // A frase do transporte depois dos dois-pontos, na mesma regra do aviso da criação (`comoContinuacao`).
                    `Não deu para confirmar a última alteração: ${comoContinuacao(recusaDoServidor.error)}. Confira se ela entrou antes de refazer.`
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

        {/* U-068 — o corpo remonta a cada troca (`key`): a altura da Visualização que saiu fica reservada até a nova
            se desenhar, e o corpo diz que está ocupado enquanto a nova é desenhada (U-166). */}
        <div
          key={vistaMostrada}
          ref={corpoDaVista}
          className="aparecer"
          aria-busy={trocandoDeVista || undefined}
          style={alturaReservada !== null ? { minHeight: alturaReservada } : undefined}
        >
        {/* escritor-A-39 — o Quadro vazio desenha as colunas (cada uma com o "+" do cabeçalho, que cria
            ali; o tracejado só diz que ela está vazia, como no quadro de Negócios): uma Lista nova não
            começa por uma frase solta, e a coluna vazia é o alvo do arraste. */}
        {carregandoAsTarefas ? (
          // D-18-02: o lugar das linhas, na forma da Visualização, até a fatia da Lista chegar.
          <EsqueletoDeTela forma={vistaMostrada === "quadro" ? "quadro" : "tabela"} />
        ) : fatia.situacao === "erro" ? (
          <div role="alert" className={`${respiroAntes}app-base flex flex-wrap items-center gap-3 rounded-[var(--r-controle)] px-3 py-2`} style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}>
            <span>{fatia.erro}</span>
            <button type="button" className="btn btn-contorno btn-sm" onClick={() => void carregarLista(lista).catch(() => undefined)}>
              Tentar de novo
            </button>
          </div>
        ) : tasks.length === 0 && (!financeira || todas.length === 0) && !(vistaMostrada === "quadro" && !filtrando && !conversacional && !lente && effective === "ativo") ? (
          filtrando ? (
            <EmptyState
              title={solicitacoes ? "Nenhuma solicitação passa por este filtro." : "Nenhuma Tarefa passa por este filtro."}
              hint={
                solicitacoes
                  ? `${todas.length === 1 ? "A única solicitação desta Lista fica fora dele" : `As ${todas.length.toLocaleString("pt-BR")} solicitações desta Lista ficam fora dele`}. Limpe o filtro para vê-las.`
                  : `${todas.length === 1 ? "A única Tarefa desta Lista fica fora dele" : `As ${todas.length.toLocaleString("pt-BR")} Tarefas desta Lista ficam fora dele`}. Limpe o filtro para vê-las.`
              }
            />
          ) : lente ? (
            <EmptyState
              title={lente.labels.semContas}
              hint={porQueVazia ?? `Use “${lente.labels.nova}” para lançar a primeira.`}
            />
          ) : (
            // U-263 — fora do ativo, o vazio diz por quê (a Lista arquivada não recebe Tarefas novas).
            <EmptyState
              title={solicitacoes ? "Nenhuma solicitação nesta Lista ainda." : "Nenhuma Tarefa nesta Lista ainda."}
              {...(porQueVazia
                ? { hint: porQueVazia }
                : criacaoRecusada === undefined
                  ? {
                      hint: conversacional
                        ? "Use “Nova Tarefa”, acima: cada Tarefa nasce de um Contato."
                        : solicitacoes
                          ? // U-175: nas Solicitações o campo abre pela primária do cabeçalho, como na lente.
                            "Use “+ Nova solicitação”, acima, para criar a primeira."
                          : "Escreva o título no campo “Nova Tarefa”, acima, e aperte Enter.",
                    }
                  : {})}
            />
          )
        ) : vistaMostrada === "quadro" && conversacional ? (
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
        ) : vistaMostrada === "quadro" ? (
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
            // As Solicitações de pagamento: o "+" e o vazio falam em solicitação, como a tabela delas.
            solicitacoes={solicitacoes}
          />
        ) : vistaMostrada === "calendario" ? (
          <CalendarioMensal state={state} tasks={tasks} openTask={openTask} editavel={effective === "ativo"} report={reportar} {...(lente ? { financeiro: lente } : {})} />
        ) : vistaMostrada === "tabela" ? (
          <TabelaPlana
            state={state}
            tasks={tasks}
            editavel={effective === "ativo"}
            report={reportar}
            openTask={openTask}
            ordenadaPelaVisualizacao={sortBy !== undefined}
            {...(lente ? { financeiro: lente, nomes: nomesDosClientes } : {})}
          />
        ) : vistaMostrada === "linha" ? (
          <LinhaDoTempo
            state={state}
            tasks={tasks}
            openTask={openTask}
            editavel={effective === "ativo" && criacaoRecusada === undefined}
            report={reportar}
            // Numa Lista de contas ou de solicitações, a Linha do tempo fala nelas, como o Calendário e a Tabela.
            {...(substantivoDaLista ? { substantivo: substantivoDaLista } : {})}
          />
        ) : lente ? (
          // U-166 (terceira passada · P3-4): monta só a peça que a largura pede (`useConsultaDeMidia`); antes o React
          // montava e reconciliava as duas, e o CSS escondia uma. Os invólucros ficam: o HTML do servidor, que não sabe
          // a largura (o retrato dele é o da tela larga), nunca mostra a peça errada, e o navegador troca na hidratação.
          <>
            <div className="hidden sm:block">
              {telaLarga ? (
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
              ) : null}
            </div>
            <div className="sm:hidden">
              {telaLarga ? null : <FinanceCards state={state} profile={lente} tasks={tasks} nomes={nomesDosClientes} openTask={openTask} />}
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
            rotulo={solicitacoes ? "Solicitação" : "Tarefa"}
            conversacional={conversacional}
            // U-175 — as Solicitações de pagamento: Valor e quem recebe, e sem a Prioridade e o Tipo iguais em todas.
            solicitacoes={solicitacoes}
            {...(ocultarNasSolicitacoes ? { ocultar: ocultarNasSolicitacoes } : {})}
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
                    text: `${novas.length === 1 ? "1 conta a receber criada" : `${novas.length.toLocaleString("pt-BR")} contas a receber criadas`} para ${cliente}, em “A receber”.`,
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
