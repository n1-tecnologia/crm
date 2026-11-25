"use client";

/**
 * T04 — Busca global. One field over every family, grouped by entity.
 *
 * The term lives in `?q=` (MAPA-DE-NAVEGACAO) so a search is shareable, comes
 * back on reload and lands in the browser history — three things a term kept in
 * component state loses.
 *
 * B103 — o que a busca hoje garante, e nomeadamente, o que ainda não. Até
 * 2026-09-22 este parágrafo prometia que a busca nunca revelava o que uma
 * permissão esconde; era falso — o arquivo não importava `useSession` e
 * devolvia `state.tasks` e `state.lists` inteiros a qualquer Membro (03-15,
 * T-3-75). Passa a ser verdade só para essas duas famílias:
 * `memberSeesTask` filtra Tarefas, `memberReachesContainer` filtra Listas,
 * de `@n1/dominio/derive`. A hidratação por `GET /estado` **não** é
 * filtrada por visibilidade — o cliente já tem o dado inteiro —, então o
 * filtro é obrigação de cada tela que enumere uma coleção, não uma
 * otimização (T-3-79, achado para o orquestrador, correção durável é
 * `apps/api`).
 *
 * As outras famílias — **Documentos, Agentes, Automações** — continuam sem
 * filtro nesta rodada. Não por serem difíceis: o predicado correto de cada uma
 * (alcance do contêiner de origem? dono do registro? `memberSeesResource`?) não
 * está decidido em nenhum artefato deste projeto, e o requisito que abriu este
 * plano (PAG-06) nomeia só Tarefa e Lista. Dívida conhecida, não descuido —
 * T-3-80, achado para o orquestrador.
 *
 * 15-14 (UCR-07) — **Contatos, Empresas, Negócios e Conversas** não vêm mais do
 * store: são `GET /contatos?q=`, `/empresas?q=`, `/negocios?q=` e `/conversas?q=`
 * (`dados/crm/*`), e quem aplica Papel e Espaço é a api (T-15-36). Só com 2 ou
 * mais caracteres (T-15-37); o `total` da api é o número do grupo. "Incluir
 * arquivados e na lixeira" acrescenta uma consulta por estado, só enquanto a
 * opção está marcada. A busca de Conversa é pelo título (a rota não olha o
 * texto das Mensagens, como a do modelo antigo olhava).
 *
 * O atalho "/" e a pílula da barra global prometem "tecle e busque": chegando
 * sem termo, o campo recebe o foco sozinho (as letras tecladas em seguida caem
 * nele). Chegando com `?q=` (recarga, link compartilhado) o foco fica onde o
 * navegador o pôs — nada rouba a leitura de um resultado.
 *
 * WP2 (a auditoria da busca por "Contas"):
 *  - cada resultado tem uma nota de casamento (`features/shell/busca-global.ts`)
 *    e as famílias do store vêm pela melhor nota: quem tem o termo no NOME vem
 *    antes de quem casou só pela descrição (as Listas "Contas a pagar" antes
 *    das dez Tarefas que só citavam contas). As do CRM chegam depois (a api
 *    responde depois do primeiro desenho) e ficam no fim, na ordem de sempre:
 *    nunca entram acima do que já está à vista;
 *  - o termo acende no nome (CSS Custom Highlight, sem mexer no texto);
 *  - a Tarefa mostra o identificador e o Status;
 *  - "Ver mais" no lugar de "Refine o termo para ver o restante" (no CRM, pede
 *    à api uma página maior, até o teto dela; no store, sem teto). Os que já
 *    estavam à vista ficam onde estavam e os novos entram no fim; o foco vai ao
 *    primeiro novo (o botão some no último lote, e o foco cairia no `<body>`);
 *  - os textos sem "(s)" nem jargão, os números no formato do pt-BR, a opção
 *    dos inativos também no endereço (`?inativos=1`) e um "Limpar a busca" do
 *    sistema no lugar do X nativo.
 *
 * Segunda passada (U-050, U-072):
 *  - o código da Tarefa casa do jeito que a pessoa digita: "N1 6578" e
 *    "N16578" acham a N1-6578 (`codigoDoTermo`, `normalizarCodigo`); com um só
 *    resultado de código exato, Enter no campo abre a Tarefa (o mesmo destino
 *    do cartão), e o campo diz isso;
 *  - o vazio diz o termo entre aspas curvas, numa região viva que existe
 *    sempre (a tela anunciava nada: digitar e não ouvir), sem "Registros" nem
 *    "acima", com um "Limpar a busca"; o termo que é um código (o prefixo do
 *    Espaço e um número; "Sprint 3" não é) lembra o formato ("Códigos têm o
 *    formato N1-1234");
 *  - o nome do cartão separa o título do resto ("Título, N1-6578 · Lista"):
 *    antes o leitor de tela juntava os dois numa palavra só.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { memberReachesContainer, memberSeesTask, statusDefinition } from "@n1/dominio/derive";
import { LIMITES_CRM, type EstadoCrm } from "@n1/dominio/crm/comum";
import type { ContatoResumo } from "@n1/dominio/crm/contatos";
import type { ConversaNaLista } from "@n1/dominio/crm/conversas";
import type { EmpresaResumo } from "@n1/dominio/crm/empresas";
import type { NegocioResumo } from "@n1/dominio/crm/negocios";
import type { Task } from "@n1/dominio/types";
import { useContatos } from "@/dados/crm/contatos";
import { useConversas } from "@/dados/crm/conversas";
import { useEmpresas } from "@/dados/crm/empresas";
import { useNegocios } from "@/dados/crm/negocios";
import {
  NUMERO_DA_BUSCA,
  codigoDoTermo,
  normalizarCodigo,
  notaDoCasamento,
  ocorrencias,
  ordenarPorCasamento,
  resumoDaBusca,
} from "@/features/shell/busca-global";
import { useNavegar } from "@/features/shell/navegacao";
import {
  BarraDeFiltros,
  BotaoDeIcone,
  Button,
  CorpoDeTela,
  EmptyState,
  Icone,
  PageHeader,
  Section,
  StateSeal,
  TextoTruncado,
  Toast,
  type GeneroDoSelo,
} from "@/features/shell/ui";

interface Hit {
  readonly id: string;
  readonly href: string;
  readonly title: string;
  readonly detail: string;
  readonly lifecycle: string;
  /** Quão bem casou com o termo (0 o nome é o termo; 4 só o conteúdo): ordena os resultados e as famílias. */
  readonly nota: number;
  /** A Tarefa do resultado: o Status é lido só para as que aparecem. */
  readonly tarefa?: Task;
}

const MIN_QUERY = 2;
/** Quantos resultados cada grupo lista (e pede à api) de início. */
const POR_GRUPO = 10;
/** Quantos a mais cada "Ver mais" traz. */
const MAIS_POR_VEZ = 20;
/** O parâmetro do endereço da opção "Incluir arquivados e itens da lixeira". */
const PARAMETRO_INATIVOS = "inativos";
/** As famílias que vêm da api (o resto é do store). */
type FamiliaDoCrm = "Contatos" | "Empresas" | "Negócios" | "Conversas";
const FAMILIAS_DO_CRM: ReadonlySet<string> = new Set<FamiliaDoCrm>(["Contatos", "Empresas", "Negócios", "Conversas"]);
/** As do CRM chegam depois do primeiro desenho: no fim, e os resultados por lote (a página de início e cada "Ver mais"). */
const ORDEM_DA_TELA = { chegamDepois: FAMILIAS_DO_CRM, lotes: { primeiro: POR_GRUPO, depois: MAIS_POR_VEZ } } as const;

/** O vocabulário do selo (`StateSeal`) para o `estado` das tabelas do CRM. */
const SELO_DO_ESTADO: Readonly<Record<EstadoCrm, string>> = { ativo: "ativo", arquivado: "arquivado", na_lixeira: "naLixeira" };

interface ConsultaDoCrm<T> {
  readonly liga: boolean;
  readonly dados: { readonly itens: T[]; readonly total: number } | undefined;
  readonly carregando: boolean;
  readonly erro: Error | undefined;
}

interface GrupoDoCrm {
  readonly hits: readonly Hit[];
  readonly total: number;
  readonly carregando: boolean;
  readonly erro: Error | undefined;
}

/** Junta as consultas LIGADAS de um grupo (uma por estado); `keepPreviousData` não vaza resultado de consulta desligada. */
function reunir<T>(consultas: readonly ConsultaDoCrm<T>[], paraHit: (item: T) => Hit): GrupoDoCrm {
  const ligadas = consultas.filter((consulta) => consulta.liga);
  return {
    hits: ligadas.flatMap((consulta) => (consulta.dados?.itens ?? []).map(paraHit)),
    total: ligadas.reduce((soma, consulta) => soma + (consulta.dados?.total ?? 0), 0),
    carregando: ligadas.some((consulta) => consulta.carregando),
    erro: ligadas.find((consulta) => consulta.erro !== undefined)?.erro,
  };
}

/** O nome do realce do termo (CSS Custom Highlight API). */
const REALCE = "busca-termo";

/** O `id` da frase que diz que Enter abre a Tarefa do código exato (U-050), a descrição do campo. */
const ID_DO_ENTER = "busca-enter-abre";

/** U-050 — o código da Tarefa É o termo: como foi digitado, ou normalizado ("n1 6578" e "N16578" são a N1-6578). */
function codigoExato(task: Task, termo: string, codigo: string | null): boolean {
  if (!task.readableId) return false;
  if (task.readableId.toLowerCase() === termo) return true;
  return codigo !== null && normalizarCodigo(task.readableId) === codigo;
}

/**
 * O estilo do realce, posto UMA vez no documento. Não mora em `estilos/`: o
 * lightningcss do build ainda não conhece `::highlight()` e avisaria a cada
 * build. Só tokens, como em qualquer folha do app.
 */
function garantirEstiloDoRealce(): void {
  if (document.head.querySelector("style[data-realce-da-busca]")) return;
  const estilo = document.createElement("style");
  estilo.dataset.realceDaBusca = "";
  estilo.textContent = `::highlight(${REALCE}) { background-color: var(--acento-lavado); color: var(--texto); }`;
  document.head.appendChild(estilo);
}

/** Quantos itens cada família do CRM pede à api: o de início, ou o que "Ver mais" pediu. */
interface LimitesDoCrm {
  readonly contatos: number;
  readonly empresas: number;
  readonly negocios: number;
  readonly conversas: number;
}

/**
 * Contatos, Empresas, Negócios e Conversas pelas rotas REST. A consulta de `ativo` liga com o termo
 * pronto; as de `arquivado` e `na_lixeira` só com a opção marcada. Conversa não tem `arquivado`.
 */
function useBuscaNoCrm(termo: string, pronta: boolean, comInativos: boolean, limites: LimitesDoCrm) {
  const q = termo.trim();
  const ligaInativos = pronta && comInativos;
  const pausadoAtivo = { pausado: !pronta };
  const pausadoInativo = { pausado: !ligaInativos };
  const contatos = [
    useContatos({ q, limite: limites.contatos }, pausadoAtivo),
    useContatos({ q, estado: "arquivado", limite: limites.contatos }, pausadoInativo),
    useContatos({ q, estado: "na_lixeira", limite: limites.contatos }, pausadoInativo),
  ];
  const empresas = [
    useEmpresas({ q, limite: limites.empresas }, pausadoAtivo),
    useEmpresas({ q, estado: "arquivado", limite: limites.empresas }, pausadoInativo),
    useEmpresas({ q, estado: "na_lixeira", limite: limites.empresas }, pausadoInativo),
  ];
  const negocios = [
    useNegocios({ q, limite: limites.negocios }, pausadoAtivo),
    useNegocios({ q, estado: "arquivado", limite: limites.negocios }, pausadoInativo),
    useNegocios({ q, estado: "na_lixeira", limite: limites.negocios }, pausadoInativo),
  ];
  const conversas = [
    useConversas({ q, limite: limites.conversas }, pausadoAtivo),
    useConversas({ q, estado: "na_lixeira", limite: limites.conversas }, pausadoInativo),
  ];
  const ligas = (indice: number) => (indice === 0 ? pronta : ligaInativos);
  const consulta = <T,>(resposta: { data: { itens: T[]; total: number } | undefined; isLoading: boolean; error: Error | undefined }, indice: number): ConsultaDoCrm<T> => ({
    liga: ligas(indice),
    dados: resposta.data,
    carregando: resposta.isLoading,
    erro: resposta.error,
  });
  return {
    contatos: reunir(
      contatos.map(consulta),
      (contato: ContatoResumo): Hit => ({
        id: contato.id,
        href: `/crm/contatos/${contato.id}`,
        title: contato.nomeDeExibicao,
        detail: [contato.emailPrincipal, contato.telefonePrincipal].filter(Boolean).join(" · "),
        lifecycle: SELO_DO_ESTADO[contato.estado],
        nota: notaDoCasamento(q, contato.nomeDeExibicao),
      }),
    ),
    empresas: reunir(
      empresas.map(consulta),
      (empresa: EmpresaResumo): Hit => ({
        id: empresa.id,
        href: `/crm/empresas/${empresa.id}`,
        title: empresa.nomeDeExibicao,
        detail: empresa.dominioPrincipal ?? empresa.documentoPrincipal ?? "",
        lifecycle: SELO_DO_ESTADO[empresa.estado],
        nota: notaDoCasamento(q, empresa.nomeDeExibicao),
      }),
    ),
    negocios: reunir(
      negocios.map(consulta),
      (negocio: NegocioResumo): Hit => ({
        id: negocio.id,
        href: `/crm/negocios/${negocio.id}`,
        title: negocio.titulo,
        detail: [negocio.contato?.nome, negocio.empresa?.nome].filter(Boolean).join(" · "),
        lifecycle: SELO_DO_ESTADO[negocio.estado],
        nota: notaDoCasamento(q, negocio.titulo),
      }),
    ),
    conversas: reunir(
      conversas.map(consulta),
      (conversa: ConversaNaLista): Hit => ({
        id: conversa.id,
        href: `/crm/caixa-de-entrada/${conversa.id}`,
        title: conversa.titulo,
        detail: conversa.contatoNome ?? "",
        lifecycle: SELO_DO_ESTADO[conversa.estado],
        nota: notaDoCasamento(q, conversa.titulo),
      }),
    ),
  };
}

export default function BuscarPage() {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  // WP2: a opção também mora no endereço (`?inativos=1`), como o termo: recarregar ou compartilhar não a perde.
  const [includeInactive, setIncludeInactive] = useState(() => params.get(PARAMETRO_INATIVOS) === "1");
  // O que "Ver mais" já pediu, por família; vale para o termo em que foi pedido (outro termo volta ao começo).
  const [mais, setMais] = useState<{ readonly termo: string; readonly limites: Readonly<Record<string, number>> }>({ termo: "", limites: {} });
  const campo = useRef<HTMLInputElement>(null);
  const resultados = useRef<HTMLDivElement>(null);
  // Só no navegador (efeito), e só sem termo: quem já está no campo não sente nada.
  useEffect(() => {
    if (query === "") campo.current?.focus();
  }, [query]);

  const trocarEndereco = (mudar: (proximos: URLSearchParams) => void) => {
    const next = new URLSearchParams(params.toString());
    mudar(next);
    router.replace(next.size > 0 ? `/buscar?${next}` : "/buscar", { scroll: false });
  };
  const setQuery = (value: string) =>
    trocarEndereco((next) => {
      if (value) next.set("q", value);
      else next.delete("q");
    });
  const alternarInativos = (marcado: boolean) => {
    setIncludeInactive(marcado);
    trocarEndereco((next) => {
      if (marcado) next.set(PARAMETRO_INATIVOS, "1");
      else next.delete(PARAMETRO_INATIVOS);
    });
  };

  const term = query.trim().toLowerCase();
  const ready = term.length >= MIN_QUERY;
  // U-050: o termo que é um código do Espaço ("N1 6578", "N16578") casa o código normalizado da Tarefa. Só com o
  // prefixo dele (revisão): "Sprint 3" não é código, e o vazio dele não fala do formato do código.
  const codigo = ready ? codigoDoTermo(term, state.workspace.taskReadableId.prefix) : null;
  const [navegar] = useNavegar();

  const limites = mais.termo === term ? mais.limites : {};
  const limiteDe = (familia: string): number => limites[familia] ?? POR_GRUPO;
  /*
    O primeiro resultado que um "Ver mais" pediu, para o foco ir a ele quando
    aparecer (no CRM, só depois da resposta da api). Um ref, não estado: é
    escrito no clique e lido no efeito do desenho seguinte.
  */
  const focoNoNovo = useRef<{ readonly termo: string; readonly familia: string; readonly indice: number } | null>(null);
  const verMais = (familia: string, mostrados: number) => {
    focoNoNovo.current = { termo: term, familia, indice: mostrados };
    // O teto da api (`paginaMaxima`) é só do CRM: o store não tem página, e um teto ali deixava o botão sem efeito.
    const proximo = limiteDe(familia) + MAIS_POR_VEZ;
    setMais({ termo: term, limites: { ...limites, [familia]: FAMILIAS_DO_CRM.has(familia) ? Math.min(proximo, LIMITES_CRM.paginaMaxima) : proximo } });
  };

  const crm = useBuscaNoCrm(query, ready, includeInactive, {
    contatos: limiteDe("Contatos"),
    empresas: limiteDe("Empresas"),
    negocios: limiteDe("Negócios"),
    conversas: limiteDe("Conversas"),
  });

  const keep = (lifecycle: string): boolean => includeInactive || lifecycle === "ativo";
  const matches = (...fields: ReadonlyArray<string | undefined>): boolean =>
    fields.some((field) => field !== undefined && field.toLowerCase().includes(term));

  // Fechamento · Frente B (U-272): cada família diz o gênero do substantivo dela, para o selo concordar ("Lista arquivada").
  const groups: ReadonlyArray<{ readonly label: string; readonly genero: GeneroDoSelo; readonly hits: readonly Hit[]; readonly total?: number }> = !ready
    ? []
    : ordenarPorCasamento(
        [
          {
            label: "Tarefas",
            genero: "feminino" as const,
            hits: state.tasks
              .filter((task) => memberSeesTask(state, memberId, task.id))
              .filter(
                (task) =>
                  keep(task.lifecycle) &&
                  (matches(task.title, task.readableId, task.description) ||
                    (codigo !== null && task.readableId !== undefined && normalizarCodigo(task.readableId).includes(codigo))),
              )
              .map((task) => ({
                id: task.id,
                href: `/estrutura/tarefas/${task.id}`,
                title: task.title,
                detail: [task.readableId, state.lists.find((l) => l.id === task.listId)?.name].filter(Boolean).join(" · "),
                lifecycle: task.lifecycle,
                // O identificador digitado inteiro ("N1-123", "n1 123") é o casamento mais preciso que há.
                nota: codigoExato(task, term, codigo) ? 0 : notaDoCasamento(term, task.title),
                tarefa: task,
              })),
          },
          {
            label: "Listas",
            genero: "feminino" as const,
            hits: state.lists
              .filter((list) => memberReachesContainer(state, memberId, "list", list.id))
              .filter((list) => keep(list.lifecycle) && matches(list.name, list.description))
              .map((list) => ({
                id: list.id,
                href: `/estrutura/listas/${list.id}`,
                title: list.name,
                detail: list.description ?? "",
                lifecycle: list.lifecycle,
                nota: notaDoCasamento(term, list.name),
              })),
          },
          { label: "Contatos", genero: "masculino" as const, hits: crm.contatos.hits, total: crm.contatos.total },
          { label: "Empresas", genero: "feminino" as const, hits: crm.empresas.hits, total: crm.empresas.total },
          { label: "Negócios", genero: "masculino" as const, hits: crm.negocios.hits, total: crm.negocios.total },
          { label: "Conversas", genero: "feminino" as const, hits: crm.conversas.hits, total: crm.conversas.total },
          {
            label: "Documentos",
            genero: "masculino" as const,
            hits: state.documents
              .filter(
                (document) =>
                  keep(document.lifecycle) && matches(document.title, document.metadata.summary),
              )
              .map((document) => ({
                id: document.id,
                href: `/ia/conhecimento/documentos/${document.id}`,
                title: document.title,
                detail: state.collections.find((c) => c.id === document.collectionId)?.name ?? "",
                lifecycle: document.lifecycle,
                nota: notaDoCasamento(term, document.title),
              })),
          },
          {
            label: "Agentes",
            genero: "masculino" as const,
            hits: state.agents
              .filter((agent) => keep(agent.lifecycle) && matches(agent.name, agent.description))
              .map((agent) => ({
                id: agent.id,
                href: `/ia/agentes/${agent.id}`,
                title: agent.name,
                detail: agent.description ?? "",
                lifecycle: agent.lifecycle,
                nota: notaDoCasamento(term, agent.name),
              })),
          },
          {
            label: "Automações",
            genero: "feminino" as const,
            hits: state.automations
              .filter((automation) => keep(automation.lifecycle) && matches(automation.name))
              .map((automation) => ({
                id: automation.id,
                href: `/ia/automacoes/${automation.id}`,
                title: automation.name,
                detail: automation.description ?? "",
                lifecycle: automation.lifecycle,
                nota: notaDoCasamento(term, automation.name),
              })),
          },
        ].filter((group) => group.hits.length > 0),
        ORDEM_DA_TELA,
      );

  const countOf = (group: { readonly hits: readonly Hit[]; readonly total?: number }): number => group.total ?? group.hits.length;
  const total = groups.reduce((sum, group) => sum + countOf(group), 0);
  // U-050: um só resultado com o código exato abre com Enter no campo (o mesmo destino do cartão).
  const exatos =
    codigo === null ? [] : (groups.find((group) => group.label === "Tarefas")?.hits ?? []).filter((hit) => hit.tarefa !== undefined && codigoExato(hit.tarefa, term, codigo));
  const abreComEnter = exatos.length === 1 ? exatos[0] : undefined;
  const limparBusca = () => {
    setQuery("");
    campo.current?.focus();
  };
  // U-072: o termo que tem cara de código e não achou nada lembra o formato.
  const formatoDoCodigo = state.workspace.taskReadableId.enabled ? `${state.workspace.taskReadableId.prefix}-1234` : null;
  const dicaDoVazio = [
    codigo !== null && formatoDoCodigo ? `Códigos têm o formato ${formatoDoCodigo}. Confira o número` : "Confira a grafia",
    includeInactive ? "ou tente outro termo." : "ou marque Incluir arquivados e itens da lixeira.",
  ].join(", ");
  const consultando = ready && [crm.contatos, crm.empresas, crm.negocios, crm.conversas].some((grupo) => grupo.carregando);
  const recusaDoCrm = ready ? [crm.contatos, crm.empresas, crm.negocios, crm.conversas].find((grupo) => grupo.erro !== undefined)?.erro : undefined;

  /*
    O termo aceso nos nomes (CSS Custom Highlight API): a faixa é pintada por
    cima do texto, que fica inteiro no DOM (o leitor de tela e a busca da
    página leem o nome de sempre). Sem a API, nada muda. Roda a cada desenho:
    os nomes mudam com o termo, com "Ver mais" e com a resposta do CRM.
  */
  useEffect(() => {
    const registro = typeof CSS !== "undefined" ? CSS.highlights : undefined;
    if (!registro || typeof Highlight !== "function") return;
    garantirEstiloDoRealce();
    const faixas: Range[] = [];
    if (ready) {
      for (const nome of resultados.current?.querySelectorAll<HTMLElement>("[data-busca-titulo] .texto-truncado") ?? []) {
        const texto = nome.firstChild;
        if (!(texto instanceof Text)) continue;
        // Os índices vêm do próprio texto (não do texto em minúsculas), então nunca passam do fim dele.
        for (const { inicio, fim } of ocorrencias(texto.data, term)) {
          const faixa = document.createRange();
          faixa.setStart(texto, inicio);
          faixa.setEnd(texto, fim);
          faixas.push(faixa);
        }
      }
    }
    registro.set(REALCE, new Highlight(...faixas));
    return () => {
      registro.delete(REALCE);
    };
  });

  /*
    O foco do "Ver mais": quando o primeiro resultado novo aparece, o foco vai
    ao link dele, se ainda estava no rodapé da família (o botão) ou caiu no
    `<body>` (o botão sumiu no último lote). Quem já foi a outro lugar fica lá.
  */
  useEffect(() => {
    const pedido = focoNoNovo.current;
    if (!pedido) return;
    if (pedido.termo !== term) {
      focoNoNovo.current = null;
      return;
    }
    const lista = [...(resultados.current?.querySelectorAll<HTMLElement>("ul[data-familia]") ?? [])].find((ul) => ul.dataset.familia === pedido.familia);
    const link = lista?.children[pedido.indice]?.querySelector<HTMLElement>("a[href]");
    if (!link) return;
    focoNoNovo.current = null;
    const ativo = document.activeElement;
    if (!ativo || ativo === document.body || ativo.closest("[data-rodape-da-familia]") !== null) link.focus();
  });

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Buscar" meta={ready && total > 0 ? resumoDaBusca(total, groups.map((group) => group.label)) : undefined} />

      {/* O termo e o recorte vivem na barra de filtros, onde o sistema põe a busca. */}
      <BarraDeFiltros>
        <div className="relative min-w-0 flex-1" style={{ maxWidth: "32rem" }}>
          <label className="block">
            <span className="sr-only">Termo da busca</span>
            <Icone de={Search} tamanho="xs" className="pointer-events-none absolute inset-y-0 left-3 my-auto" style={{ color: "var(--texto-4)" }} />
            <input
              ref={campo}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                // U-050: o código exato abre a Tarefa sem ir ao mouse.
                if (event.key !== "Enter" || !abreComEnter) return;
                event.preventDefault();
                navegar(abreComEnter.href);
              }}
              {...(abreComEnter ? { "aria-describedby": ID_DO_ENTER } : {})}
              placeholder="Nome, identificador (N1-123) ou conteúdo"
              className="campo campo-de-busca pl-9"
              style={{ height: "var(--controle-h-sm)", paddingRight: query ? "var(--controle-h-sm)" : undefined }}
            />
          </label>
          {/* O X do sistema no lugar do nativo (branco, fora dos ícones): limpa e devolve o foco ao campo. */}
          {query ? (
            <span className="absolute inset-y-0 right-1 flex items-center">
              <BotaoDeIcone
                tamanho="xs"
                icone={X}
                rotulo="Limpar a busca"
                onClick={() => {
                  setQuery("");
                  campo.current?.focus();
                }}
              />
            </span>
          ) : null}
        </div>
        <label className="app-base flex items-center gap-2 text-[var(--texto)]">
          <input
            type="checkbox"
            checked={includeInactive}
            onChange={(event) => alternarInativos(event.target.checked)}
            className="accent-[var(--acento)]"
            style={{ width: "var(--caixa-tam)", height: "var(--caixa-tam)" }}
          />
          Incluir arquivados e itens da lixeira
        </label>
      </BarraDeFiltros>

      <CorpoDeTela>
        {recusaDoCrm ? (
          <Toast tone="error">Não foi possível buscar no CRM: {recusaDoCrm.message}</Toast>
        ) : null}
        {!ready ? (
          <EmptyState
            title="Escreva ao menos duas letras."
            hint="A busca cobre Tarefas, Listas, Contatos, Empresas, Negócios, Conversas, Documentos, Agentes e Automações."
          />
        ) : null}
        {/*
          U-072: a região viva existe SEMPRE (um leitor de tela só anuncia o que muda numa região que já
          estava lá): "Buscando…", o vazio com o termo e, com resultados, quantos (o cabeçalho já os mostra).
          O "Limpar a busca" do vazio mora fora dela, para não entrar no que é anunciado.
        */}
        <div aria-live="polite" aria-atomic="true" role="status">
          {!ready ? null : total === 0 && consultando ? (
            <p className="app-meta px-1">Buscando…</p>
          ) : total === 0 ? (
            <EmptyState title={`Nada encontrado para “${query.trim()}”.`} hint={dicaDoVazio} />
          ) : (
            <p className="sr-only">{`Busca pronta: ${resumoDaBusca(total, groups.map((group) => group.label))}.`}</p>
          )}
        </div>
        {ready && total === 0 && !consultando ? (
          <div className="flex justify-center">
            <Button size="sm" onClick={limparBusca}>
              Limpar a busca
            </Button>
          </div>
        ) : null}
        {ready && total > 0 ? (
          <div ref={resultados}>
            {abreComEnter ? (
              <p id={ID_DO_ENTER} className="app-meta px-1 pb-2">
                {`Enter no campo abre ${abreComEnter.tarefa?.readableId ?? "a Tarefa"}, ${abreComEnter.title}.`}
              </p>
            ) : null}
            {groups.map((group) => {
              const limite = limiteDe(group.label);
              const mostrados = group.hits.slice(0, limite);
              const restantes = countOf(group) - mostrados.length;
              // No CRM, a api já cortou na página pedida; o teto dela é o teto do "Ver mais" (e o número do botão não promete além dele).
              const proximoLote = FAMILIAS_DO_CRM.has(group.label) ? Math.min(MAIS_POR_VEZ, LIMITES_CRM.paginaMaxima - limite) : MAIS_POR_VEZ;
              const podeVerMais = restantes > 0 && proximoLote > 0;
              return (
                <Section key={group.label} title={group.label} count={countOf(group)}>
                  <ul className="cascata pilha-solta" data-familia={group.label}>
                    {mostrados.map((hit) => {
                      const status = hit.tarefa ? statusDefinition(state, hit.tarefa.listId, hit.tarefa.statusId)?.name : undefined;
                      const detalhe = [hit.detail, status].filter(Boolean).join(" · ");
                      return (
                        <li key={hit.id}>
                          <Link href={hit.href} className="item-solto" data-bloco="true">
                            <span className="flex min-w-0 items-center gap-2" data-busca-titulo>
                              <TextoTruncado className="app-md text-[var(--texto)]">{hit.title}</TextoTruncado>
                              <StateSeal state={hit.lifecycle} genero={group.genero} />
                            </span>
                            {/* U-050: o nome do link separa o título do resto ("Título, N1-6578 · Lista"). */}
                            {detalhe ? <span className="sr-only">, </span> : null}
                            {detalhe ? <TextoTruncado className="app-sm text-[var(--texto-3)]">{detalhe}</TextoTruncado> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                  {restantes > 0 ? (
                    <div className="flex flex-wrap items-center gap-3 px-1 pt-2" data-rodape-da-familia={group.label}>
                      <p className="app-meta app-numero">
                        {`Mostrando ${NUMERO_DA_BUSCA.format(mostrados.length)} de ${NUMERO_DA_BUSCA.format(countOf(group))}.`}
                      </p>
                      {podeVerMais ? (
                        <Button size="sm" variant="ghost" onClick={() => verMais(group.label, mostrados.length)}>
                          {`Ver mais ${NUMERO_DA_BUSCA.format(Math.min(proximoLote, restantes))}`}
                        </Button>
                      ) : (
                        <p className="app-meta">Refine o termo para ver o restante.</p>
                      )}
                    </div>
                  ) : null}
                </Section>
              );
            })}
          </div>
        ) : null}
      </CorpoDeTela>
    </div>
  );
}
