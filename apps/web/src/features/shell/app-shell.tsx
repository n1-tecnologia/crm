"use client";

/**
 * A CASCA EM DUAS ETAPAS, como o ClickUp — e como o CRM-COMPLETO.
 *
 * Trilho estreito (56px) = ASSUNTO. Painel (232px por padrão; a pessoa alarga arrastando a borda) = as telas daquele assunto.
 * O assunto segue a rota: entrar em /crm/contatos acende "CRM" sozinho, e por
 * isso navegar por link ou por busca nunca deixa o trilho mentindo.
 *
 * HÁ UMA BARRA GLOBAL de 40px no topo da coluna da tela (`barra-global.tsx`).
 * A barra de topo saiu em 2026-09-14 por carregar marca, busca e conta com um
 * vão enorme no meio; voltou em 2026-09-17 mais baixa e com outro conteúdo —
 * não a marca (que é do trilho) nem o Espaço de Trabalho (do painel), mas o
 * que é da PESSOA: busca, minhas Tarefas, Notificações, conta. Esses itens são
 * "o que espera por mim" e ficam à vista em qualquer assunto; e o painel do
 * Trabalho deixa de misturar "minhas coisas" com a estrutura.
 *
 * O ÚNICO ELEMENTO QUE ROLA é o `<main>`. O cabeçalho de cada tela é `sticky`
 * no topo dele, com o fundo da página: o título fica parado enquanto a lista
 * corre por baixo.
 *
 * A árvore reproduz EXATAMENTE a cadeia de contenção aprovada (A3.1): Espaço →
 * Pasta → Subpasta → Lista. Tarefas nunca aparecem nela (A3.2). CRM, IA, Ferramentas e
 * Painéis são pares de ESTRUTURA, nunca aninhados sob ela (A2.2) — por isso
 * cada um é um assunto do trilho.
 */

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Bell,
  BookUser,
  Briefcase,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CloudOff,
  Contact,
  FileText,
  Folder as FolderIcon,
  FolderInput,
  Handshake,
  Home,
  Inbox as InboxIcon,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Layers,
  Link2,
  ListTodo,
  LogIn,
  MessageSquare,
  Plus,
  Settings,
  ShieldOff,
  SlidersHorizontal,
  Sparkles,
  Split,
  Trash2,
  Users,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Toast } from "@/design/components";
import { Icone } from "@/design/icone";
import { Carregador } from "@/design/carregador";
import { EsqueletoDeTela } from "@/design/esqueletos";
import { ASSUNTO_FINANCEIRO, vePastaFinanceiro } from "@/features/financeiro/navegacao-financeiro";
import { moraNasConfiguracoes, RAIZ_DAS_CONFIGURACOES, SECOES_DAS_CONFIGURACOES } from "@/features/configuracoes/secoes-das-configuracoes";
import { aprovacoesPendentes, ehConvidado, plural, veAssuntoIa } from "@/features/shell/assuntos-do-trilho";
import { formatarNumero } from "./contagem";
import { tituloDaRota, type TelaDoTitulo } from "./titulo-da-aba";
import { BotaoDeIcone, Button, Dica, TextoTruncado } from "./ui";
import { lerDuracao } from "@/design/movimento";
import { relogio } from "@n1/dominio/relogio";
import { GuiaDoFinanceiro } from "@/features/financeiro/guia/guia-do-financeiro-dialogo";
import { BarraDeRota } from "./barra-de-rota";
import { CascataDeNavegacao, Chegada } from "./chegada";
import { limpar, marcarSeMuda, useDoAlvo, useNavegando, useNavegar } from "./navegacao";
import { PendenciaDoLink } from "./pendencia-do-link";
import { BarraGlobal, MINHAS_TAREFAS_HREF, parametrosDoItemValem } from "./barra-global";
import { useHidratado } from "./hidratado";
import { RoboFlutuante } from "./robo-flutuante";
import { chaveDeChegada, formaDe } from "./rotas";
import type { KindDeCriacao } from "@/features/estrutura/create-container-dialog";
import { shortcutHref } from "@/features/estrutura/shortcuts";
import { BrandMark } from "./brand";
import { chaveDaVizinha, focarLinhaPelaChave, TreeRow, useFocoUnicoNaArvore } from "./linha-da-arvore";
import { AlcaDoPainel } from "./alca-do-painel";
import { useArrastarNaArvore, type NoDaArvore, type PropsDeArrasto } from "./arrastar-na-arvore";

import { useData, useIdsNaoConfirmados, useRun, useRunConfirmado, useSession, useSincronia } from "@/dados/store";
import { useInativos } from "@/dados/inativos";
import {
  archiveDoc,
  moveChatSessionToFolder,
  recusaDeEditarDoc,
  recusaDeReordenar,
  recusaDeReordenarDocs,
  recusaDoCicloDoDoc,
  reorderContainers,
  reorderDocs,
  restoreDoc,
  trashDoc,
  type PaiDeConteiner,
} from "@n1/dominio/operations";
import { useChatFolderDialogs } from "@/features/ia/chat-folder-dialogs";
import {
  containerAdminRefusal,
  docsOrdenados,
  irmaosOrdenados,
  memberReachesContainer,
  memberReachesDoc,
  memberSeesResource,
} from "@n1/dominio/derive";
import { useSidebarCollapsed } from "./use-sidebar";
import { useNotificacoesDoMembro } from "./use-notificacoes";
import { TarefasCompartilhadas } from "./compartilhadas-comigo";
import {
  CreateContainerDialog,
  useCreateContainerDialog,
} from "@/features/estrutura/create-container-dialog";
import {
  CriarDocumentoDialog,
  MoverDocumentoDialog,
  RenomearDocumentoDialog,
  useMoverDocumentoDialog,
  useRenomearDocumentoDialog,
} from "@/features/estrutura/documento-dialogs";
import { MoverConteinerDialog, useMoverConteinerDialog } from "@/features/estrutura/mover-conteiner-dialog";
import { AcessosDoConteinerDialog } from "@/features/estrutura/acessos-do-conteiner-dialog";
import { useCicloDeVidaDoConteiner } from "@/features/estrutura/ciclo-de-vida-do-conteiner";
import { containerTrashRefusal } from "@n1/dominio/operations/structure";
import type { DataState, OperationResult } from "@n1/dominio/state";
import type { Doc, Folder, Id, Lifecycle, List, Space, SpaceShortcut } from "@n1/dominio/types";

// Mantido aqui pelos chamadores antigos (app/f, app/p); vive em ./hidratado.
export { useHidratado } from "./hidratado";

/* ─────────────────────────────────────────────────────── os assuntos */

type Tela = {
  readonly href: string;
  readonly rotulo: string;
  readonly icone: LucideIcon;
  /** Casa também os descendentes: /crm/contatos/123 acende "Contatos". */
  readonly prefixo?: boolean;
  /** O `href` leva um parâmetro (`?meus=1`): a tela só acende com ele ligado na URL. */
  readonly comParametro?: string;
  /** A tela irmã que leva o parâmetro tira o acendimento desta quando ele está ligado ("Negócios" cede a "Meus negócios"). */
  readonly semParametro?: string;
};

type Assunto = {
  readonly chave: "trabalho" | "crm" | "ia" | "ferramentas" | "paineis" | "financeiro" | "configuracoes";
  readonly rotulo: string;
  readonly icone: LucideIcon;
  /** O assunto "Trabalho" desenha a árvore de Espaços abaixo das telas. */
  readonly comArvore?: boolean;
  /** O assunto "IA" desenha as Sessões de Chat abaixo das telas. */
  readonly comChat?: boolean;
  /** Para onde o botão do trilho leva quando não é a primeira tela do painel. */
  readonly raiz?: string;
  readonly telas: ReadonlyArray<Tela>;
};

const ASSUNTOS: ReadonlyArray<Assunto> = [
  {
    chave: "trabalho",
    rotulo: "Trabalho",
    icone: Home,
    comArvore: true,
    /*
      O menu do Trabalho lista as telas da pessoa — Início, Notificações, Visão
      geral e Minhas Tarefas — e os Espaços abaixo. A barra global repete as
      duas pendências para quem está noutro assunto; aqui elas seguem onde
      sempre estiveram (Metas saiu do produto em 2026-09-17).
    */
    raiz: "/",
    telas: [
      { href: "/", rotulo: "Início", icone: Home },
      { href: "/notificacoes", rotulo: "Notificações", icone: Bell },
      { href: "/estrutura", rotulo: "Visão geral", icone: LayoutGrid },
      /*
        WP2: abre no recorte "Abertas" (as atribuídas a mim fora de categoria
        terminal, vencidas primeiro), o mesmo destino da barra global (o selo
        dela conta as vencidas; a Dica, o total das abertas); antes caía
        em "Atribuídas a mim", com as fechadas de anos atrás no topo. E acende só
        na própria lista, no recorte que abre (em "Todas que eu vejo" não é
        "Minhas Tarefas"; sem `?recorte=`, a página abre em "Abertas" e acende):
        a página cheia de uma Tarefa acende a Lista dela na
        árvore, não "Minhas Tarefas" (de onde a pessoa não veio).
      */
      { href: MINHAS_TAREFAS_HREF, rotulo: "Minhas Tarefas", icone: ListTodo },
    ],
  },
  {
    chave: "crm",
    rotulo: "CRM",
    // WP2: um ícone só do assunto (o cartão de contatos); o `Contact` é o da tela Contatos.
    icone: BookUser,
    telas: [
      { href: "/crm/caixa-de-entrada", rotulo: "Caixa de Entrada", icone: InboxIcon, prefixo: true },
      { href: "/crm/contatos", rotulo: "Contatos", icone: Contact, prefixo: true },
      { href: "/crm/empresas", rotulo: "Empresas", icone: Building2, prefixo: true },
      { href: "/crm/negocios", rotulo: "Negócios", icone: Handshake, prefixo: true, semParametro: "meus" },
      // F14-D-06: "Meus negócios" não é rota nem árvore, é o filtro "Meus" do quadro de Negócios.
      { href: "/crm/negocios?meus=1", rotulo: "Meus negócios", icone: Briefcase, comParametro: "meus" },
      { href: "/crm/funis", rotulo: "Funis", icone: Split, prefixo: true },
    ],
  },
  {
    chave: "ia",
    rotulo: "IA",
    // WP2: o brilho é da IA; o balão (`MessageSquare`) é o de Conversa no resto do app.
    icone: Sparkles,
    comChat: true,
    telas: [
      { href: "/ia/chat", rotulo: "Chat", icone: MessageSquare },
      /*
        Tudo que configura a IA mora em Personalizar, com o próprio submenu:
        Agentes, Habilidades, Automação, Conhecimento, Integrações, Plugins.
      */
      { href: "/ia/personalizar/agente", rotulo: "Personalizar", icone: SlidersHorizontal, prefixo: true },
      /*
        WP2: Aprovações ganha lugar no menu, com o número do selo do trilho (as
        pendentes que o Membro alcança, `aprovacoesPendentes`). Antes só se
        chegava pelo endereço ou pelas Notificações, e a rota acendia
        "Personalizar".
      */
      { href: "/ia/aprovacoes", rotulo: "Aprovações", icone: ClipboardCheck, prefixo: true },
    ],
  },
  {
    // Os Ativos de Canal (docs 23–25): um assunto próprio, abaixo de IA, com uma tela por gerenciador.
    chave: "ferramentas",
    rotulo: "Ferramentas",
    icone: Wrench,
    telas: [
      { href: "/ferramentas/grupos", rotulo: "Grupos", icone: Users, prefixo: true },
      { href: "/ferramentas/comunidades", rotulo: "Comunidades", icone: Layers, prefixo: true },
      { href: "/ferramentas/flows", rotulo: "Flows", icone: Workflow, prefixo: true },
    ],
  },
  {
    chave: "paineis",
    rotulo: "Painéis",
    icone: LayoutDashboard,
    telas: [{ href: "/paineis", rotulo: "Painéis", icone: LayoutDashboard, prefixo: true }],
  },
  ASSUNTO_FINANCEIRO,
];

/**
 * WP2 — Configurações ganha o próprio painel. Antes, em `/configuracoes/*` o
 * painel continuava o do Trabalho (Início, Espaços…) e o trilho dizia
 * "Trabalho" como página atual; ir de Equipes a Papéis pedia voltar à raiz. As
 * seções SÃO as da página `/configuracoes` (`SECOES_DAS_CONFIGURACOES`, a lista
 * dos cartões: o mesmo nome, a mesma ordem), com a raiz na frente e menos a
 * Caixa de Entrada, que mora no CRM. Não é um quadrado do trilho: é o link do
 * pé dele.
 */
const ASSUNTO_CONFIGURACOES: Assunto = {
  chave: "configuracoes",
  rotulo: "Configurações",
  icone: Settings,
  raiz: RAIZ_DAS_CONFIGURACOES.href,
  telas: [
    { href: RAIZ_DAS_CONFIGURACOES.href, rotulo: RAIZ_DAS_CONFIGURACOES.titulo, icone: RAIZ_DAS_CONFIGURACOES.icone },
    ...SECOES_DAS_CONFIGURACOES.filter(moraNasConfiguracoes).map((secao) => ({
      href: secao.href,
      rotulo: secao.titulo,
      icone: secao.icone,
      prefixo: true,
    })),
  ],
};

/**
 * As telas que dão nome à aba do navegador (`titulo-da-aba.ts`): as do painel
 * de todos os assuntos e as que não têm item no painel.
 */
const TELAS_DO_TITULO: ReadonlyArray<TelaDoTitulo> = [
  ...ASSUNTOS.flatMap((assunto) => assunto.telas),
  ...ASSUNTO_CONFIGURACOES.telas,
  { href: "/buscar", rotulo: "Buscar" },
  { href: "/minha-conta", rotulo: "Minha conta" },
  { href: "/ia/personalizar", rotulo: "Personalizar" },
  { href: "/ia/agentes", rotulo: "Agentes" },
  { href: "/ia/habilidades", rotulo: "Habilidades" },
  { href: "/ia/automacoes", rotulo: "Automações" },
  { href: "/ia/conhecimento", rotulo: "Conhecimento" },
  { href: "/ia/execucoes", rotulo: "Execuções" },
  { href: "/crm/reunioes", rotulo: "Reuniões" },
  { href: "/crm/caixa-de-entrada/configuracoes", rotulo: "Configurações da Caixa de Entrada" },
];

/** O quadrado do trilho que uma rota acende: um assunto, ou o de Configurações. */
function chaveDoTrilho(pathname: string): string {
  return assuntoDe(pathname).chave;
}

/** A rota manda no trilho, nunca o clique: chegar por link acende o certo. */
function assuntoDe(pathname: string): Assunto {
  if (pathname.startsWith("/crm")) return ASSUNTOS[1]!;
  if (pathname.startsWith("/ia")) return ASSUNTOS[2]!;
  if (pathname.startsWith("/ferramentas")) return ASSUNTOS[3]!;
  if (pathname.startsWith("/paineis")) return ASSUNTOS[4]!;
  if (pathname.startsWith("/financeiro")) return ASSUNTOS[5]!;
  if (pathname === "/configuracoes" || pathname.startsWith("/configuracoes/")) return ASSUNTO_CONFIGURACOES;
  return ASSUNTOS[0]!;
}

// WP2: `/ia/aprovacoes` saiu daqui; tem item próprio no painel.
const IA_PERSONALIZAR = ["/ia/agentes", "/ia/habilidades", "/ia/automacoes", "/ia/conhecimento"];

function telaAtiva(pathname: string, tela: Tela, busca: URLSearchParams | null): boolean {
  if (tela.href === "/ia/personalizar/agente") {
    return pathname.startsWith("/ia/personalizar") || IA_PERSONALIZAR.some((p) => pathname.startsWith(p));
  }
  if (tela.comParametro !== undefined && busca?.get(tela.comParametro) !== "1") return false;
  if (tela.semParametro !== undefined && busca?.get(tela.semParametro) === "1") return false;
  const [caminho = tela.href, consulta] = tela.href.split("?");
  // WP2: a tela cujo endereço leva parâmetros só acende com eles na URL (Minhas Tarefas é o recorte "Abertas", não "Todas que eu vejo"),
  // lidos como a tela os lê: sem `?recorte=`, Minhas Tarefas abre em "Abertas" e acende. A mesma conta da barra global.
  if (!parametrosDoItemValem(consulta, pathname, busca)) return false;
  if (tela.prefixo) return pathname === caminho || pathname.startsWith(caminho + "/");
  return pathname === caminho;
}

/* ─────────────────────────────────────────────────────────── a casca */

export function AppShell({ children }: { readonly children: React.ReactNode }) {
  const hidratado = useHidratado();
  const { collapsed, toggle } = useSidebarCollapsed();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Terceira passada · P3-2 (U-095): a casca não assina a navegação. Quem mostra a espera (o `aria-busy` do `<main>` e o
  // carregador) é o `ConteudoDaTela`, e o painel lê só a chave do trilho pendente: o `marcar` do clique não redesenha
  // mais a casca inteira (trilho, painel, barra, faixa) antes de a barra de rota acender.
  // O endereço mudou: a navegação chegou. Também no voltar/avançar do navegador.
  useEffect(() => {
    limpar();
  }, [pathname, searchParams]);
  useEffect(() => {
    window.addEventListener("popstate", limpar);
    return () => window.removeEventListener("popstate", limpar);
  }, []);
  // Segunda passada (U-004): a cada troca de tela, o foco vai ao título da tela nova.
  useFocoNaTelaNova(pathname);
  return (
    <div className="relative flex h-screen overflow-hidden" style={{ zIndex: "var(--z-conteudo)" }}>
      {/*
        U-004 — o PRIMEIRO focável da casca: some até receber o foco e leva ao
        conteúdo (o título da tela, dentro do <main>), passando o trilho, o
        painel e a barra global. Sem ele, a ação principal de uma tela ficava a
        dezenas ou centenas de Tabs.
      */}
      <a href={`#${ID_DO_CONTEUDO}`} className="pular-para-o-conteudo app-base" onClick={pularParaOConteudo}>
        Pular para o conteúdo
      </a>
      {/* Recolher esconde só a 2ª etapa (o painel do assunto); o trilho de
          assuntos fica sempre à esquerda. */}
      <Navegacao recolhido={collapsed} onRecolher={toggle} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        {/* Irmã de <main>, nunca dentro dele: dentro, rolaria com o conteúdo. */}
        <BarraDeRota />
        <BarraGlobal />
        {/* U-005: o servidor parou de responder às leituras de fundo; some quando ele volta. */}
        <FaixaDeSincronia />
        {/*
          O conteúdo só entra depois da hidratação. O seed é construído em cada
          processo a partir de "hoje", e o servidor de desenvolvimento fica de
          pé por dias: passada a meia-noite UTC, o HTML dele descreve ontem e o
          navegador descreve hoje — cada data da página diverge e o React
          descarta a árvore com erro. Sem servidor nem SEO, o HTML do servidor
          não tinha valor nenhum para estas telas; a casca fica, o miolo espera.
        */}
        {/* Chapado como o trilho e o painel: o degradê do body faria o cabeçalho
            fixo de cada tabela (que pinta --page) aparecer como uma faixa escura. */}
        {/*
          Antes da hidratação, o esqueleto na forma da família da rota (só o
          pathname alimenta isto). Depois, a tela dentro do invólucro de
          chegada, chaveado por rota: a cascata É a transição.
        */}
        <ConteudoDaTela>
          {hidratado ? <Chegada key={chaveDeChegada(pathname)}>{children}</Chegada> : <EsqueletoDeTela forma={formaDe(pathname)} />}
        </ConteudoDaTela>
      </div>
      {/* Fora do Início, o robô vira um círculo no canto inferior direito que
          volta ao Início. Irmão da coluna: fica montado entre as telas. */}
      <RoboFlutuante />
      {/* O Guia do Financeiro abre na entrada (até 3 vezes) e segue montado entre as telas: "Ir para lá" não o perde. */}
      {hidratado ? <GuiaDoFinanceiro /> : null}
      <TituloDaAba pathname={pathname} />
    </div>
  );
}

/**
 * WP2 — o título da aba diz a tela ("Contas a pagar · N1 Digital"). Um filho
 * que só desenha o `<title>`: é ele que lê o estado (o nome do registro), e não
 * a casca inteira, que assim não redesenha a cada revisão.
 *
 * Terceira passada · P3-2 (U-063): o `<title>` tem UM dono. Antes a casca
 * escrevia `document.title` por efeito, e o Next mantinha o "N1 Digital" do
 * metadata da raiz como outro `<title>`, gerido pelo React e montado de novo a
 * cada navegação, na frente do primeiro: a aba voltava a "N1 Digital" e sobrava
 * um título velho no head. Agora o título é um `<title>` do React: ele o leva ao
 * head, troca o texto no lugar a cada tela e o tira quando a casca sai (a página
 * pública fica com o título dela). O metadata do grupo `(shell)` não tem título
 * (`app/(shell)/layout.tsx`), então o Next não põe outro.
 */
function TituloDaAba({ pathname }: { readonly pathname: string }) {
  const titulo = useData((data) => tituloDaRota(pathname, data, TELAS_DO_TITULO, assuntoDe(pathname).rotulo));
  return <title>{titulo}</title>;
}

/**
 * Terceira passada · P3-2 (U-095): o `<main>` da tela e o carregador de navegação
 * num componente pequeno, o único da casca que assina a navegação pendente. A tela
 * chega como `children` (o elemento que a casca já montou): o `aria-busy` e o
 * carregador acendem no clique sem redesenhar a tela, o trilho, o painel e a barra
 * global, e a barra de rota não espera essa conta para aparecer.
 */
function ConteudoDaTela({ children }: { readonly children: React.ReactNode }) {
  const navegando = useNavegando();
  return (
    // O invólucro só dá ao carregador a caixa da área da tela: ele cobre o <main> e não a barra global.
    // Sem transform, overflow nem container-type (Lei 2): os diálogos fixed de dentro do <main> não mudam.
    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <main id={ID_DO_CONTEUDO} aria-busy={navegando || undefined} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto" style={{ background: "var(--page)" }}>
        {children}
      </main>
      {/* Navegação que passa da carência: a área da tela fica no cinza da página, só com a marca no centro. Irmã de <main>: não rola. */}
      {navegando ? <Carregador tardio /> : null}
    </div>
  );
}

/* ── Segunda passada · G4: o foco que chega à tela (U-004) ─────────────────── */

/** O `id` do `<main>`: o alvo do "Pular para o conteúdo". */
export const ID_DO_CONTEUDO = "conteudo";

/**
 * O foco está livre para ir à tela nova: no `<body>`, num nó que saiu da página,
 * ou com quem pediu a navegação, fora do `<main>` (o trilho, o painel, a barra
 * global, o robô). Nunca o tira de um campo da tela que já o pegou (`autoFocus`,
 * a busca de `/buscar`), nem de um diálogo aberto.
 */
export function focoLivreParaATela(): boolean {
  // Com um diálogo modal aberto, o foco é dele (mesmo que ainda não tenha chegado): a tela de trás não o toma.
  if (document.querySelector('[aria-modal="true"]') !== null) return false;
  const ativo = document.activeElement;
  if (!ativo || ativo === document.body || !ativo.isConnected) return true;
  if (ativo.closest('[role="dialog"], [role="alertdialog"]') !== null) return false;
  return !(document.getElementById(ID_DO_CONTEUDO)?.contains(ativo) ?? false);
}

/**
 * Leva o foco ao título da tela (o primeiro `h1` do `<main>`, com `tabindex="-1"`,
 * sem rolar). Sem título, `noMain` o leva ao próprio `<main>`, que só fica focável
 * até perder o foco (um `<main>` focável roubaria o foco de todo clique no vazio).
 */
export function focarTituloDaTela(noMain = false): boolean {
  const main = document.getElementById(ID_DO_CONTEUDO);
  const titulo = main?.querySelector<HTMLElement>("h1") ?? null;
  if (titulo) {
    if (!titulo.hasAttribute("tabindex")) titulo.setAttribute("tabindex", "-1");
    titulo.focus({ preventScroll: true });
    return true;
  }
  if (!noMain || !main) return false;
  if (!main.hasAttribute("tabindex")) {
    main.setAttribute("tabindex", "-1");
    main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
  }
  main.focus({ preventScroll: true });
  return true;
}

/** O "Pular para o conteúdo": o foco vai ao título da tela, sem pôr `#conteudo` no endereço. */
function pularParaOConteudo(evento: React.MouseEvent<HTMLAnchorElement>): void {
  evento.preventDefault();
  focarTituloDaTela(true);
}

/**
 * O foco caiu: está no `<body>`, num nó que saiu da página ou num que ficou
 * inerte (o diálogo que fecha, durante a saída), sem diálogo modal aberto. É o
 * que sobra quando o elemento que tinha o foco sai do DOM.
 */
function focoCaiu(): boolean {
  if (document.querySelector('[aria-modal="true"]') !== null) return false;
  const ativo = document.activeElement;
  return !ativo || ativo === document.body || !ativo.isConnected || ativo.closest("[inert]") !== null;
}

/**
 * U-004 — a navegação suave deixava o foco no item clicado (no trilho, no painel)
 * ou no `<body>`, e o Tab seguinte recomeçava de lá. A cada troca de tela (o
 * caminho; a busca do endereço é a mesma tela), o foco vai ao título da tela
 * nova, se ninguém da tela já o pegou (`focoLivreParaATela`). O título que chega
 * depois (o esqueleto, a leitura da api) é esperado por `--dur-navegacao-max`. A
 * primeira carga não move nada: o Tab começa pelo "Pular para o conteúdo".
 *
 * Revisão: o título focado também pode SAIR. As fichas do CRM abertas sem cache
 * desenham um esqueleto com o próprio `h1` ("Contato") e, quando a api responde,
 * outra árvore: o `h1` que tinha o foco sai, e o foco caía no `<body>` logo
 * depois de chegar. Dentro da mesma janela, o `<main>` segue observado depois do
 * primeiro foco: se o título focado saiu e o foco caiu (`focoCaiu`), ele vai ao
 * `h1` novo. A pessoa que move o foco (um `focusin` em outro nó) ou clica
 * encerra a observação: dali em diante o foco é dela.
 *
 * Terceira passada · P3-2 (U-004, a parte a): a r2 mediu o foco no `<body>` 2,5 s
 * depois de abrir duas fichas de Contato no Chrome, com a mesma troca esqueleto e
 * ficha que o jsdom já cobria. A recuperação só valia para dois casos (nenhum
 * título focado ainda; o título focado SAIU e o foco caiu) e o título contava como
 * focado antes de se saber se o `focus()` pegou. Agora o foco só conta como dado
 * quando `document.activeElement` é o título; senão, tenta de novo no quadro
 * seguinte e na próxima mutação. E, dentro da janela e sem gesto da pessoa, toda
 * mutação que encontra o foco caído o devolve ao `h1` atual, saia o título antigo
 * ou não (o `h1` que fica e perde o foco também).
 */
function useFocoNaTelaNova(pathname: string): void {
  const anterior = useRef(pathname);
  useEffect(() => {
    if (anterior.current === pathname) return undefined;
    anterior.current = pathname;
    // Um campo da tela nova já pegou o foco (`autoFocus`), ou há um diálogo aberto: nada a fazer.
    if (!focoLivreParaATela()) return undefined;
    const main = document.getElementById(ID_DO_CONTEUDO);
    // O título que esta navegação focou e que ficou com o foco (`null` enquanto nenhum pegou).
    let focado: HTMLElement | null = null;
    // A tentativa do quadro seguinte, quando o `focus()` não pegou (0 sem nenhuma).
    let quadro = 0;
    const focar = (deNovoNoQuadro: boolean): void => {
      const titulo = main?.querySelector<HTMLElement>("h1") ?? null;
      if (!titulo) return;
      // Antes do `focus()`: o `focusin` que ele dispara é o deste título, não o da pessoa.
      focado = titulo;
      focarTituloDaTela();
      if (document.activeElement === titulo) return;
      // Não pegou: não conta como dado. Mais uma vez no quadro seguinte (uma só: a mutação seguinte também tenta).
      focado = null;
      if (!deNovoNoQuadro || quadro !== 0 || typeof requestAnimationFrame !== "function") return;
      quadro = requestAnimationFrame(() => {
        quadro = 0;
        if (focoLivreParaATela()) focar(false);
      });
    };
    let prazo = 0;
    const observador =
      main && typeof MutationObserver === "function"
        ? new MutationObserver(() => {
            if (focado === null) {
              // Ainda sem título focado: o primeiro foco, se ninguém da tela o pegou no meio.
              if (focoLivreParaATela()) focar(true);
              else parar();
              return;
            }
            // O foco caiu sem gesto da pessoa (o título saiu, ou ficou e perdeu o foco): vai ao título atual.
            if (focoCaiu()) focar(true);
          })
        : null;
    const aoFocar = (evento: FocusEvent) => {
      if (evento.target !== focado) parar();
    };
    const parar = () => {
      observador?.disconnect();
      window.clearTimeout(prazo);
      if (quadro !== 0) cancelAnimationFrame(quadro);
      quadro = 0;
      document.removeEventListener("focusin", aoFocar, true);
      document.removeEventListener("pointerdown", parar, true);
    };
    focar(true);
    if (!main || !observador) return parar;
    observador.observe(main, { childList: true, subtree: true });
    document.addEventListener("focusin", aoFocar, true);
    document.addEventListener("pointerdown", parar, true);
    prazo = window.setTimeout(parar, lerDuracao("--dur-navegacao-max", { medidor: true }));
    return parar;
  }, [pathname]);
}

/* ── Segunda passada · G4: a faixa de sincronia (U-005) ────────────────────── */

/**
 * U-005 — as leituras de fundo (a revisão do Espaço, a re-hidratação) falhavam
 * em silêncio, e a tela seguia mostrando um estado que podia estar velho como se
 * estivesse em dia. Depois de `LIMIAR_SEM_SINCRONIA` falhas seguidas, uma faixa
 * discreta entre a barra global e a tela diz isso, com a hora da última leitura
 * boa e "Tentar de novo" (`tentarSincronizar`: `GET /estado` pela fila do
 * store); some sozinha quando o servidor volta. As perguntas se espaçam enquanto
 * ele não responde (`intervaloDaRevisao`, no store).
 *
 * A região viva existe sempre (vazia, recolhida pelo CSS): um leitor de tela só
 * anuncia o que muda numa região que já estava lá. Vazia, é só `aria-live` (sem o
 * papel de `status`): não é um aviso, e quem procura os avisos da tela pelo papel
 * não a encontra; com a frase, ganha o papel.
 *
 * Revisão: a sessão que acabou (sem token, a pessoa que saiu da conta noutra aba,
 * o 401) não é queda do servidor, e "Tentar de novo" nunca a resolveria. Ela vem
 * primeiro, sem esperar o limiar: "Sua sessão expirou. Entre de novo.", com o
 * link para `/entrar` que volta a esta tela (`?para=`). É um `<a>` comum, uma
 * carga inteira: o store e os caches da sessão de antes não atravessam o login.
 * E a tentativa manual que falhou é da queda em que aconteceu: quando a faixa sai,
 * ela sai junto (a queda seguinte, horas depois, ainda dizia a hora da anterior).
 *
 * Fechamento · Frente A (resto do U-005): o 403 da leitura de fundo (o Membro
 * suspenso ou removido) não é queda: a faixa diz a frase da api e o que ela quer
 * dizer, sem "Tentar de novo" nem "tentando de novo" (tentar não devolve o acesso).
 * O token que não chega a tempo também não: é a sessão demorando, e a faixa diz
 * isso, com "Tentar de novo" (a pergunta seguinte pede o token outra vez).
 */
function FaixaDeSincronia() {
  const { semConexao, ultimaLeituraBoaEm, tentarDeNovo, sessaoExpirada, semAcesso, sessaoLenta } = useSincronia();
  const fuso = useData((data) => data.workspace.locale.timezone);
  const hidratado = useHidratado();
  const pathname = usePathname();
  const busca = useSearchParams();
  const [tentando, setTentando] = useState(false);
  // A hora da tentativa manual que também falhou; vale enquanto a faixa da queda (ou da sessão lenta) está de pé.
  const [falhouAs, setFalhouAs] = useState<number | null>(null);
  const semSessao = hidratado && sessaoExpirada;
  const acessoPerdido = hidratado && !sessaoExpirada && semAcesso !== null;
  const sessaoDemorando = hidratado && !sessaoExpirada && semAcesso === null && sessaoLenta;
  const queda = hidratado && semConexao && !sessaoExpirada && semAcesso === null && !sessaoLenta;
  const comTentativa = queda || sessaoDemorando;
  const aVista = semSessao || acessoPerdido || comTentativa;
  // A faixa da queda saiu (o servidor voltou numa leitura de fundo, ou a sessão passou à frente): a tentativa
  // que falhou fica com ela. O ajuste é no render, sem efeito.
  if (!comTentativa && falhouAs !== null) setFalhouAs(null);
  const tentar = () => {
    if (tentando) return;
    setTentando(true);
    void tentarDeNovo().then((deuCerto) => {
      setTentando(false);
      setFalhouAs(deuCerto ? null : Date.now());
    });
  };
  const hora = (instante: number) => relogio(new Date(instante), fuso).hora;
  const aqui = `${pathname}${busca.size > 0 ? `?${busca.toString()}` : ""}`;
  // A frase da api (`Seu acesso foi suspenso.`) e o que ela quer dizer aqui; um ponto final, se ela vier sem.
  const motivoDoAcesso = semAcesso === null ? "" : /[.!?]$/.test(semAcesso) ? semAcesso : `${semAcesso}.`;
  return (
    <div className="faixa-de-sincronia" data-vazio={aVista ? undefined : ""}>
      <p aria-live="polite" aria-atomic="true" role={aVista ? "status" : undefined} className="app-sm faixa-de-sincronia-texto">
        {semSessao ? (
          <>
            <Icone de={LogIn} tamanho="xs" className="shrink-0" />
            <span>Sua sessão expirou. Entre de novo.</span>
          </>
        ) : acessoPerdido ? (
          <>
            <Icone de={ShieldOff} tamanho="xs" className="shrink-0" />
            <span>{`${motivoDoAcesso} A tela parou de se atualizar e nada novo é gravado: fale com quem administra o Espaço de Trabalho.`}</span>
          </>
        ) : comTentativa ? (
          <>
            <Icone de={queda ? CloudOff : KeyRound} tamanho="xs" className="shrink-0" />
            <span>
              {`${queda ? "Sem conexão com o servidor" : "A sessão demorou demais para responder"}, tentando de novo · atualizado às ${hora(ultimaLeituraBoaEm)}`}
              {falhouAs !== null ? `. A tentativa das ${hora(falhouAs)} também falhou.` : ""}
            </span>
          </>
        ) : null}
      </p>
      {semSessao ? (
        // A classe do `Button size="sm" variant="ghost"` ao lado: o mesmo desenho do "Tentar de novo".
        <a href={`/entrar?para=${encodeURIComponent(aqui)}`} className="btn alvo-toque btn-sutil btn-sm">
          Entrar
        </a>
      ) : comTentativa ? (
        <Button size="sm" variant="ghost" onClick={tentar} disabled={tentando} disabledReason="Tentando agora…">
          {tentando ? "Tentando…" : "Tentar de novo"}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * O RÓTULO DE GRUPO do painel: uma faixa baixa que divide um grupo de itens do
 * próximo ("Trabalho", "Espaços", "Sessões") — como a etiqueta de um separador,
 * não um título gritado. A ação do grupo (o "+" de Espaços) mora dentro dela.
 *
 * WP2: sem caixa. Com borda, fundo e cantos de controle, o rótulo parecia um
 * campo ou um botão, e não faz nada ao clicar. Agora é texto, alinhado ao
 * ícone das linhas.
 */
function RotuloDeGrupo({ children, acao }: { readonly children: string; readonly acao?: React.ReactNode }) {
  return (
    <div className="mb-1 flex items-center gap-1 pl-3 pr-1" style={{ minHeight: "var(--controle-h-sm)" }}>
      <p className="ed-secao min-w-0 flex-1 truncate">{children}</p>
      {acao}
    </div>
  );
}

function Navegacao({ recolhido, onRecolher }: { readonly recolhido: boolean; readonly onRecolher: () => void }) {
  const pathname = usePathname();
  const busca = useSearchParams();
  const [navegar] = useNavegar();
  /*
    Terceira passada · P3-2 (U-095): do alvo pendente, só a chave do trilho que ele acende, e `null` quando é a do
    assunto aberto. Um clique dentro do mesmo assunto (de Contatos para Negócios) não redesenha o painel: o pulso e a
    luz do trilho só mudam quando o alvo é de outro assunto.
  */
  const chavePendente = useDoAlvo((alvo) => {
    if (alvo === null) return null;
    const chave = chaveDoTrilho(alvo.split("?")[0] ?? alvo);
    return chave === chaveDoTrilho(pathname) ? null : chave;
  });
  const trilho = useRef<HTMLElement>(null);
  const luz = useRef<HTMLSpanElement>(null);
  const painel = useRef<HTMLElement>(null);
  const abrirMenu = useRef<HTMLButtonElement>(null);
  const recolherMenu = useRef<HTMLButtonElement>(null);
  const focarAposAlternar = useRef(false);
  const idDoPainel = useId();
  /*
    A contagem do sino no painel é a MESMA da barra global e da tela: o hook
    `useNotificacoesDoMembro` (derivado filtrado por Membro, com as Conversas
    atribuídas lidas da api). Só entra depois da hidratação, porque depende de
    "hoje" (o que venceu) e o HTML do servidor não pode trazer número nenhum.
  */
  const { memberId } = useSession();
  /*
    Terceira passada · P3-2 (U-019): em `/ia/chat/<id>` de uma Sessão que não é linha da árvore (não existe, foi à
    lixeira ou é de outro Membro, as mesmas condições da `ChatTree`), o painel acende o Chat: antes nada acendia, e
    a Sessão não encontrada deixava a pessoa sem saber onde estava.
  */
  const chatSemLinha = useData((data) => {
    if (!pathname.startsWith("/ia/chat/")) return false;
    const id = pathname.slice("/ia/chat/".length);
    return !data.chatSessions.some((s) => s.id === id && s.ownerMemberId === memberId && s.lifecycle !== "naLixeira");
  });
  /*
    WP2: o selo do assunto IA é o das Aprovações pendentes que o Membro alcança
    (o mesmo número do item "Aprovações" do painel e do cabeçalho da tela), e a
    Dica e o leitor de tela dizem o que ele conta.
  */
  const pendingApprovals = useData((data) => aprovacoesPendentes(data, memberId).length);
  const hidratado = useHidratado();
  const { total: totalDeNotificacoes } = useNotificacoesDoMembro();
  const notificacoes = hidratado ? totalDeNotificacoes : 0;
  const [showArchived, setShowArchived] = useState(false);
  // Fase 18 (D-18-09): a carga normal do Espaço não traz Espaços, Pastas e Listas arquivados; ligar o
  // "Mostrar arquivados" os pede ao servidor, e a árvore os mostra quando a fatia chega.
  useInativos("conteineres", undefined, showArchived);
  const [notice, setNotice] = useState<string | null>(null);
  // O aviso de recusa da árvore: não expira (WCAG 2.2.1), a pessoa dispensa.
  const [noticeErro, setNoticeErro] = useState<string | null>(null);
  const { creating, openCreate, closeCreate } = useCreateContainerDialog();
  const { openMover } = useMoverConteinerDialog();
  const { openRenomear: openRenomearDoc } = useRenomearDocumentoDialog();
  const { openMover: openMoverDoc } = useMoverDocumentoDialog();
  // U-043: os diálogos que o ⋯ da árvore abre moram aqui, fora do painel que rola.
  const [acessosDe, setAcessosDe] = useState<{ readonly tipo: TipoDoGrupo; readonly id: Id } | null>(null);
  const [pedidoDoCiclo, setPedidoDoCiclo] = useState<{ readonly tipo: TipoDoGrupo; readonly id: Id; readonly gesto: GestoDoCiclo; readonly vez: number } | null>(null);
  const relatarDaArvore: Relato = (resultado, mensagem) => {
    if (resultado.ok) {
      setNoticeErro(null);
      setNotice(mensagem);
    } else {
      setNotice(null);
      setNoticeErro(resultado.error ?? "Não foi possível concluir a operação.");
    }
  };
  /*
    Revisão do U-043 — Arquivar e Enviar à lixeira pelo ⋯ tiram a linha da árvore no mesmo gesto (os arquivados
    ficam escondidos sem "Mostrar arquivados", e o que vai à lixeira nunca aparece) com o foco ainda no ⋯ dela: o
    menu e a confirmação o devolvem ao ⋯, que já saiu, e ele caía no <body>. O pedido guarda, ANTES do gesto, a
    linha vizinha à vista (`chaveDaVizinha`); o sucesso leva o foco a ela num efeito, que roda depois de o diálogo
    devolver o foco ao abridor. A linha que fica (a arquivada com "Mostrar arquivados", a desarquivada) já o tem.
  */
  const focoAposCiclo = useRef<{ readonly id: Id; readonly vizinha: string | null } | null>(null);
  const [vezDoFocoAposCiclo, setVezDoFocoAposCiclo] = useState(0);
  useEffect(() => {
    const pedido = focoAposCiclo.current;
    if (vezDoFocoAposCiclo === 0 || !pedido) return;
    focoAposCiclo.current = null;
    if (document.getElementById(`arvore-no-${pedido.id}`) !== null) return;
    if (pedido.vizinha !== null && focoCaiu()) focarLinhaPelaChave(pedido.vizinha);
  }, [vezDoFocoAposCiclo]);
  const relatarDoCiclo: Relato = (resultado, mensagem) => {
    relatarDaArvore(resultado, mensagem);
    if (resultado.ok) setVezDoFocoAposCiclo((vez) => vez + 1);
  };
  const workspace = useData((data) => data.workspace.name);
  const data = useData((current) => current);
  const gestosDaArvore: GestosDaArvore = {
    abrirAcessos: (tipo, id) => setAcessosDe({ tipo, id }),
    pedirCiclo: (tipo, id, gesto) => {
      focoAposCiclo.current = { id, vizinha: chaveDaVizinha(id) };
      setPedidoDoCiclo((antes) => ({ tipo, id, gesto, vez: (antes?.vez ?? 0) + 1 }));
    },
    copiarLink: (href) => void copiarLinkDaArvore(href, relatarDaArvore),
    motivoDeAdmin: (tipo, id) => containerAdminRefusal(data, memberId, tipo, id),
    // Sem recusa de administrar não há a da lixeira: só pergunta a segunda quando a primeira recusa.
    motivoDeLixeira: (tipo, id) => (containerAdminRefusal(data, memberId, tipo, id) === undefined ? undefined : containerTrashRefusal(data, memberId, tipo, id)),
  };
  // As condicionais do trilho (D4-14): o item some, nunca aparece desativado.
  // Quem decide o alcance de verdade é o 403 do `apps/api`. Fase 9, D-03: o
  // assunto IA também some para o Convidado — o servidor já não manda as
  // coleções de IA (D-02); aqui é só a consequência visual.
  const assuntosVisiveis = ASSUNTOS.filter(
    (a) => (a.chave !== "financeiro" || vePastaFinanceiro(data, memberId)) && (a.chave !== "ia" || veAssuntoIa(data, memberId)),
  );

  const assunto = assuntoDe(pathname);

  /*
    A luz do trilho: UMA folha de 2px na borda esquerda, que desliza até o
    quadrado do assunto ativo — ou do alvo pendente, otimista, desde o clique.
    Medida por `offsetTop` e escrita direto no estilo, fora do render. Se a
    navegação não chegar, `limpar()` a devolve ao assunto real.
  */
  const chaveDaLuz = chavePendente ?? assunto.chave;
  useLayoutEffect(() => {
    const botao = trilho.current?.querySelector<HTMLElement>(`[data-trilho="${chaveDaLuz}"]`);
    const el = luz.current;
    if (!botao || !el) return;
    el.style.top = `${botao.offsetTop + (botao.offsetHeight - el.offsetHeight) / 2}px`;
    el.style.opacity = "1";
  }, [chaveDaLuz]);

  /*
    WP2 — recolher e abrir o menu trocam de botão (um mora no cabeçalho do
    painel, o outro na faixa recolhida): o foco segue para o botão que ficou,
    em vez de cair no <body> e mandar quem usa teclado recomeçar do topo. Só
    no gesto do TECLADO (Enter ou Espaço: o clique chega com `detail` 0): o
    foco posto pelo script depois de um clique do mouse abriria a Dica do
    outro botão longe do ponteiro, e ela ficaria aberta até outro clique.
  */
  const alternarMenu = (evento: React.MouseEvent<HTMLButtonElement>) => {
    focarAposAlternar.current = evento.detail === 0;
    onRecolher();
  };
  useEffect(() => {
    if (!focarAposAlternar.current) return;
    focarAposAlternar.current = false;
    (recolhido ? abrirMenu : recolherMenu).current?.focus();
  }, [recolhido]);

  /*
    WP2 — o painel rola com a barra fina do sistema (era `sem-barra`: 1.800 px
    de árvore em 720 sem sinal nenhum de que havia mais), e a linha da tela
    aberta vem para a vista quando o endereço muda: o Espaço recém-criado no fim
    da árvore aparece em vez de ficar escondido lá embaixo.
  */
  useEffect(() => {
    const ativa = painel.current?.querySelector<HTMLElement>('[aria-current="page"], [data-ativo="true"]');
    ativa?.scrollIntoView?.({ block: "nearest" });
  }, [pathname, assunto.chave]);

  return (
    <div className="flex h-full shrink-0">
      {/* ── Etapa 1: o trilho de assuntos ── */}
      <nav
        ref={trilho}
        aria-label="Assuntos"
        className="relative flex shrink-0 flex-col items-center gap-1 py-2"
        style={{ width: "var(--trilha-w)", borderRight: "1px solid var(--linha)", background: "var(--page)" }}
      >
        <span ref={luz} className="trilho-luz" aria-hidden="true" style={{ opacity: 0, top: 0 }} />
        {/*
          WP2 — as Dicas do trilho abrem AO LADO e deixam o ponteiro passar
          (`atravessavel`). Embaixo, a 4 px do quadrado seguinte (o `gap-1` e a
          folga do flutuante medem o mesmo), o balão cobria o vizinho, segurava
          o ponteiro e o clique nele só fechava a dica. Ao lado ele cai sobre o
          painel, e o clique ali chega ao item do painel.
        */}
        <Dica texto="Ir ao Início" textoEhONome lado="direita" atravessavel>
          <Link
            href="/"
            aria-label="N1 Digital, ir ao Início"
            className="mb-1 flex items-center justify-center rounded-[var(--r-painel)]"
            style={{ width: "var(--item-trilha)", height: "var(--item-trilha)" }}
          >
            <BrandMark size={22} />
          </Link>
        </Dica>

        <span className="mb-1 h-px w-7" style={{ background: "var(--linha)" }} aria-hidden />

        {assuntosVisiveis.map((a) => {
          const ativo = a.chave === assunto.chave;
          const contador = a.chave === "ia" ? pendingApprovals : 0;
          // WP2: o número do selo diz o que conta, na Dica e ao leitor de tela (era um "6" mudo). Fechamento · Frente D5
          // (U-064): "Aprovação" com maiúscula, como nas Notificações ("Aprovações para você decidir") e no robô.
          const oQueConta = contador > 0 ? plural(contador, "Aprovação pendente", "Aprovações pendentes") : undefined;
          // O botão clicado pulsa (com a carência de 150ms) até a rota chegar.
          const pendenteAqui = !ativo && chavePendente === a.chave;
          return (
            <Dica key={a.chave} texto={a.rotulo} textoEhONome lado="direita" atravessavel {...(oQueConta ? { detalhe: oQueConta } : {})}>
              <button
                type="button"
                data-trilho={a.chave}
                onClick={() => navegar(a.raiz ?? a.telas[0]!.href)}
                aria-label={a.rotulo}
                aria-current={ativo ? "page" : undefined}
                aria-busy={pendenteAqui || undefined}
                className="flutua relative flex items-center justify-center rounded-[var(--r-painel)]"
                style={{
                  width: "var(--item-trilha)",
                  height: "var(--item-trilha)",
                  background: ativo ? "var(--acento-lavado)" : "transparent",
                  color: ativo ? "var(--acento)" : "var(--texto-3)",
                  border: `1px solid ${ativo ? "var(--linha-acento)" : "transparent"}`,
                }}
              >
                <Icone de={a.icone} className={pendenteAqui ? "pulso" : undefined} style={pendenteAqui ? { animationDelay: "var(--dur-1)" } : undefined} />
                {contador > 0 ? (
                  <span
                    aria-hidden="true"
                    className="app-xs app-numero absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1"
                    style={{ background: "var(--acento)", color: "var(--sobre-acento)" }}
                  >
                    {formatarNumero(contador)}
                  </span>
                ) : null}
              </button>
            </Dica>
          );
        })}

        <span className="flex-1" />

        {/* WP2: Configurações tem painel próprio; aqui é a "página atual" quando a rota é dela (antes o trilho dizia Trabalho). */}
        <Dica texto="Configurações" textoEhONome lado="direita" atravessavel>
          <Link
            href="/configuracoes"
            data-trilho="configuracoes"
            onNavigate={() => marcarSeMuda("/configuracoes")}
            aria-label="Configurações"
            aria-current={assunto.chave === "configuracoes" ? "page" : undefined}
            className="flutua flex items-center justify-center rounded-[var(--r-painel)]"
            style={{
              width: "var(--item-trilha)",
              height: "var(--item-trilha)",
              background: assunto.chave === "configuracoes" ? "var(--acento-lavado)" : "transparent",
              color: assunto.chave === "configuracoes" ? "var(--acento)" : "var(--texto-3)",
              border: `1px solid ${assunto.chave === "configuracoes" ? "var(--linha-acento)" : "transparent"}`,
            }}
          >
            <Icone de={Settings} />
          </Link>
        </Dica>
      </nav>

      {/* ── Etapa 2: o painel do assunto — some quando recolhido ── */}
      {recolhido ? (
        <div className="flex shrink-0 flex-col items-center py-2" style={{ borderRight: "1px solid var(--linha)", background: "var(--page)" }}>
          <BotaoDeIcone ref={abrirMenu} icone={ChevronRight} rotulo="Abrir o menu" ladoDaDica="baixo" expandido={false} onClick={alternarMenu} />
        </div>
      ) : (
      <aside
        id={idDoPainel}
        aria-label="Navegação"
        className="relative flex flex-col"
        style={{ width: "var(--painel-nav-w)", borderRight: "1px solid var(--linha)", background: "var(--page)" }}
      >
        <div className="flex items-center gap-1 px-2 py-2">
          {/* Segunda passada (varredura do G4): o nome do Espaço de Trabalho cortado tem o inteiro na dica. */}
          <TextoTruncado className="app-md min-w-0 flex-1 px-2" style={{ color: "var(--texto)" }}>
            {workspace}
          </TextoTruncado>
          <BotaoDeIcone
            ref={recolherMenu}
            icone={ChevronLeft}
            rotulo="Recolher o menu"
            ladoDaDica="baixo"
            expandido
            controla={idDoPainel}
            onClick={alternarMenu}
          />
        </div>

        {/* Chaveado pelo assunto: o painel esmaece e as telas caem em cascata na troca. A barra é a fina do sistema (WP2). */}
        <CascataDeNavegacao ref={painel} key={assunto.chave} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {/* Terceira passada · P3-2 (U-137): o assunto de uma tela só, com o mesmo nome (Painéis), não repete o nome como rótulo. */}
          {assunto.telas.length === 1 && assunto.telas[0]?.rotulo === assunto.rotulo ? null : <RotuloDeGrupo>{assunto.rotulo}</RotuloDeGrupo>}
          {assunto.telas.map((t) => {
            const ativo = telaAtiva(pathname, t, busca) || (t.href === "/ia/chat" && chatSemLinha);
            const contador = t.href === "/notificacoes" ? notificacoes : t.href === "/ia/aprovacoes" ? pendingApprovals : 0;
            // WP2: o leitor de tela ouve o que o número conta ("88 avisos"), sem o "item(ns)" nem o travessão de antes.
            const oQueConta = t.href === "/notificacoes" ? plural(contador, "aviso", "avisos") : plural(contador, "pendente", "pendentes");
            return (
              <Link
                key={t.href}
                href={t.href}
                onNavigate={() => marcarSeMuda(t.href)}
                aria-current={ativo ? "page" : undefined}
                className="app-base flex items-center gap-2 rounded-[var(--r-controle)] px-3 transition-colors hover:bg-[var(--superficie-hover)]"
                style={{
                  height: "var(--item-nav-h)",
                  background: ativo ? "var(--acento-lavado)" : undefined,
                  color: ativo ? "var(--texto)" : "var(--texto-2)",
                  fontWeight: ativo ? 500 : 400,
                }}
              >
                <Icone de={t.icone} tamanho="xs" style={{ color: ativo ? "var(--acento)" : "var(--texto-3)" }} />
                <PendenciaDoLink className="min-w-0 flex-1 truncate">{t.rotulo}</PendenciaDoLink>
                {contador > 0 ? (
                  <>
                    <span
                      key={contador}
                      aria-hidden="true"
                      className="app-xs app-numero surgir-rapido rounded-full px-1.5"
                      style={{ background: "var(--acento)", color: "var(--sobre-acento)" }}
                    >
                      {/* Fechamento · Frente D5 (U-064): o número em pt-BR ("1.234"), como o nome do link. */}
                      {formatarNumero(contador)}
                    </span>
                    <span className="sr-only">{`, ${oQueConta}`}</span>
                  </>
                ) : null}
              </Link>
            );
          })}

          {assunto.comArvore ? (
            <div className="mt-4 pt-3" style={{ borderTop: "1px solid var(--linha-sutil)" }}>
              <RotuloDeGrupo acao={<BotaoDeIcone tamanho="xs" icone={Plus} rotulo="Novo Espaço" onClick={() => openCreate("espaco")} />}>
                Espaços
              </RotuloDeGrupo>
              <GestosDaArvoreContext.Provider value={gestosDaArvore}>
                <StructureTree
                  showArchived={showArchived}
                  openCreate={openCreate}
                  openMover={openMover}
                  openRenomearDoc={openRenomearDoc}
                  openMoverDoc={openMoverDoc}
                  onErro={setNoticeErro}
                  onAviso={setNotice}
                />
              </GestosDaArvoreContext.Provider>
              <button
                type="button"
                onClick={() => setShowArchived((value) => !value)}
                className="app-meta mt-1 w-full rounded-[var(--r-controle)] px-3 py-1 text-left transition-colors hover:bg-[var(--superficie-hover)]"
              >
                {showArchived ? "Ocultar arquivados" : "Mostrar arquivados"}
              </button>
              <TarefasCompartilhadas />
            </div>
          ) : null}

          {assunto.comChat ? (
            <div className="mt-4 pt-3" style={{ borderTop: "1px solid var(--linha-sutil)" }}>
              <RotuloDeGrupo>Sessões</RotuloDeGrupo>
              <ChatTree pathname={pathname} onNotice={setNotice} />
            </div>
          ) : null}
        </CascataDeNavegacao>

        <CreateContainerDialog
          target={creating}
          onClose={closeCreate}
          onDone={(message, href) => {
            setNotice(message);
            navegar(href);
          }}
        />
        {noticeErro ? (
          <div className="px-2 pb-2">
            <Toast tone="error" onDismiss={() => setNoticeErro(null)}>
              {noticeErro}
            </Toast>
          </div>
        ) : null}
        {notice ? (
          <div className="px-2 pb-2">
            <Toast tone="success" onDismiss={() => setNotice(null)}>
              {notice}
            </Toast>
          </div>
        ) : null}
        {/* A borda direita alarga o painel pelo token `--painel-nav-w` no <html>; a casca não lê a largura, só a alça. */}
        <AlcaDoPainel controla={idDoPainel} />
      </aside>
      )}
      {/* Fora da barra lateral de propósito: "Mover para…" também abre da página da Lista, com o painel recolhido. */}
      <MoverConteinerDialog
        onDone={(message) => {
          setNoticeErro(null);
          setNotice(message);
        }}
      />
      {/* Também fora da barra lateral, como o de mover contêiner: «Renomear» e «Mover para…» do Documento (19-07). */}
      <RenomearDocumentoDialog
        onDone={(message) => {
          setNoticeErro(null);
          setNotice(message);
        }}
      />
      <MoverDocumentoDialog
        onDone={(message) => {
          setNoticeErro(null);
          setNotice(message);
        }}
      />
      {/* Também fora da barra lateral: o «Criar» das páginas abre o mesmo diálogo, com o painel recolhido. */}
      <CriarDocumentoDialog
        onDone={(message, href) => {
          setNoticeErro(null);
          setNotice(message);
          navegar(href);
        }}
      />
      {/* U-043: os do ⋯ da árvore, também fora do painel que rola (Lei 2). */}
      {acessosDe ? <AcessosDoConteinerDialog open type={acessosDe.tipo} id={acessosDe.id} onClose={() => setAcessosDe(null)} /> : null}
      {pedidoDoCiclo ? (
        <CicloNaArvore key={pedidoDoCiclo.vez} tipo={pedidoDoCiclo.tipo} id={pedidoDoCiclo.id} gesto={pedidoDoCiclo.gesto} relatar={relatarDoCiclo} />
      ) : null}
    </div>
  );
}

/**
 * The tree respects privacy: a private container only appears for whoever has a
 * direct grant or a share (B38a). A descendant shared with someone who cannot
 * see the ancestors shows ONLY the ancestor names, inert, for navigation
 * (B38e) — marked with `aria-disabled` and a neutral hint (PADROES §11).
 */
function StructureTree({
  showArchived,
  openCreate,
  openMover,
  openRenomearDoc,
  openMoverDoc,
  onErro,
  onAviso,
}: {
  readonly showArchived: boolean;
  readonly openCreate: (kind: KindDeCriacao, parentType?: "space" | "folder", parentId?: string) => void;
  readonly openMover: (id: Id, destinoId?: Id) => void;
  /** 19-07: os diálogos do Documento, abertos por parâmetro de URL (`?renomear-documento=`, `?mover-documento=`). */
  readonly openRenomearDoc: (id: Id) => void;
  readonly openMoverDoc: (id: Id) => void;
  /** A recusa do domínio ou do servidor ao mover e reordenar vai ao Toast de erro da barra lateral; `null` limpa o aviso anterior. */
  readonly onErro: (frase: string | null) => void;
  /** O sucesso de mover (reordenar não avisa), dito só depois da resposta do servidor. */
  readonly onAviso: (frase: string) => void;
}) {
  const { memberId } = useSession();
  const runConfirmado = useRunConfirmado();
  const data = useData((current) => current);
  const { spaces } = data;
  // A3/A4: enquanto uma reordenação grava, a árvore fica ocupada e nenhum segundo comando de ordem sai.
  const [gravando, setGravando] = useState(false);
  // WP2: na página cheia de uma Tarefa, a árvore acende a Lista dela (a mesma da trilha), uma busca só por render.
  const pathname = usePathname();
  const tarefaAberta = TAREFA_EM_PAGINA_CHEIA.exec(pathname)?.[1];
  // Fase 18 (D-18-01): no store fatiado a Tarefa da página cheia pode não estar no estado (a abertura direta pelo endereço).
  // A árvore só DÁ NOME ao "você está aqui": lê essa Tarefa por id se ela já está no store (a página dela a traz por
  // `useTarefaCompleta`, e a árvore acende a Lista assim que ela chega) e, sem ela, nenhuma Lista acende. Não pede nada e
  // nada varre `state.tasks`.
  const listaDaTarefaAberta = tarefaAberta ? (data.tasks.find((t) => t.id === tarefaAberta)?.listId ?? null) : null;

  const visibleList = (list: List): boolean => {
    if (list.lifecycle === "naLixeira") return false;
    if (list.lifecycle === "arquivado" && !showArchived) return false;
    // A MESMA leitura que os Painéis usam: a barra e o número não podem
    // discordar sobre o que este Membro alcança.
    return memberSeesResource(data, memberId, list.id);
  };

  // F2: cada grupo sai na ordem gravada (`order`, desempate estável), nunca na ordem do array.
  const paiDe = (parentId: Id): PaiDeConteiner => ({ type: spaces.some((s) => s.id === parentId) ? "space" : "folder", id: parentId });

  const listsUnder = (parentId: Id): List[] => (irmaosOrdenados(data, "list", paiDe(parentId)) as readonly List[]).filter(visibleList);

  const foldersUnder = (parentId: Id): Folder[] =>
    (irmaosOrdenados(data, "folder", paiDe(parentId)) as readonly Folder[])
      .filter((f) => f.lifecycle !== "naLixeira")
      .filter((f) => f.lifecycle !== "arquivado" || showArchived);

  // D-19-10: os Documentos vêm depois das Pastas e das Listas, na ordem gravada. A tela repete o alcance do pai como
  // segunda barreira (o servidor já recorta). `docs` ausente (web nova contra uma api sem a coleção) é lista vazia (A9):
  // `data.docs ?? []` não pode quebrar a barra lateral.
  const docsDoEstado: DataState = data.docs ? data : { ...data, docs: [] };
  const visibleDoc = (doc: Doc): boolean => {
    if (doc.lifecycle === "naLixeira") return false;
    if (doc.lifecycle === "arquivado" && !showArchived) return false;
    return memberReachesDoc(docsDoEstado, memberId, doc.id);
  };
  const docsUnder = (parentId: Id): Doc[] =>
    docsOrdenados(docsDoEstado, { type: spaces.some((s) => s.id === parentId) ? "space" : "folder", id: parentId }).filter(visibleDoc);

  const spaceHasVisibleContent = (space: Space): boolean => {
    if (listsUnder(space.id).length > 0 || docsUnder(space.id).length > 0) return true;
    return foldersUnder(space.id).some(
      (folder) =>
        listsUnder(folder.id).length > 0 ||
        docsUnder(folder.id).length > 0 ||
        foldersUnder(folder.id).some((sub) => listsUnder(sub.id).length > 0 || docsUnder(sub.id).length > 0),
    );
  };

  const isGuest = ehConvidado(data, memberId);

  const visibleSpaces = (irmaosOrdenados(data, "space", null) as readonly Space[])
    .filter((s) => s.lifecycle !== "naLixeira")
    .filter((s) => s.lifecycle !== "arquivado" || showArchived)
    // B38a vive em memberSeesResource: o contêiner privado sem concessão não
    // existe aqui, e o Convidado só chega ao que lhe foi concedido.
    .filter((s) => memberSeesResource(data, memberId, s.id))
    .filter((s) => !isGuest || spaceHasVisibleContent(s));

  /**
   * Os irmãos que o menu de ordem conhece: os que a árvore mostra E que o Membro
   * alcança (10-04). Um Espaço privado pode aparecer só porque o caminho de uma
   * Tarefa visível passa por ele; mandá-lo faria o domínio recusar o pedido
   * inteiro. Os escondidos (arquivados, na lixeira, privados) ficam de fora e o
   * domínio os deixa na vaga deles.
   */
  const irmaos = (tipo: TipoDoGrupo, pai: PaiDeConteiner): readonly Id[] => {
    const grupo: ReadonlyArray<Space | Folder | List> =
      tipo === "space" ? visibleSpaces : tipo === "folder" ? foldersUnder(pai?.id ?? "") : listsUnder(pai?.id ?? "");
    return grupo.filter((c) => memberReachesContainer(data, memberId, tipo, c.id)).map((c) => c.id);
  };

  // A4: grava por `runConfirmado`; a recusa local e a do servidor vão ao Toast de erro, e `aoGravar` só roda depois da resposta.
  const gravar = (comando: (estado: DataState, quem: Id) => OperationResult<unknown>, aoGravar?: () => void) => {
    if (gravando) return;
    const { local, confirmado } = runConfirmado(comando);
    if (!local.ok) {
      onErro(local.error);
      return;
    }
    onErro(null);
    setGravando(true);
    void confirmado.then((resposta) => {
      setGravando(false);
      if (!resposta.ok) onErro(resposta.error);
      else aoGravar?.();
    });
  };

  // Sem Toast no sucesso: a linha mudar de lugar é o aviso. Só a falha fala.
  const reordenar = (tipo: TipoDoGrupo, pai: PaiDeConteiner, id: Id, passo: -1 | 1) => {
    const ids = [...irmaos(tipo, pai)];
    const de = ids.indexOf(id);
    const para = de + passo;
    if (de < 0 || para < 0 || para >= ids.length) return;
    [ids[de], ids[para]] = [ids[para]!, ids[de]!];
    gravar((estado, quem) => reorderContainers(estado, quem, tipo, pai, ids));
  };

  // D-19-10: os Documentos são o terceiro grupo de irmãos de um pai; a troca com o vizinho visível sai por `reorderDocs`.
  const irmaosDocs = (pai: { readonly type: "space" | "folder"; readonly id: Id }): readonly Id[] => docsUnder(pai.id).map((d) => d.id);
  const reordenarDocs = (pai: { readonly type: "space" | "folder"; readonly id: Id }, id: Id, passo: -1 | 1) => {
    const ids = [...irmaosDocs(pai)];
    const de = ids.indexOf(id);
    const para = de + passo;
    if (de < 0 || para < 0 || para >= ids.length) return;
    [ids[de], ids[para]] = [ids[para]!, ids[de]!];
    gravar((estado, quem) => reorderDocs(estado, quem, pai, ids));
  };

  // D-10: o gesto de arrastar mora no hook; a árvore só dá o que ele precisa.
  const arrasto = useArrastarNaArvore({ data, memberId, gravando, irmaos, gravar, openMover, onErro, onAviso });
  // Segunda passada (U-004): a árvore tem UM ponto de Tab; as setas andam entre as linhas.
  const focoUnico = useFocoUnicoNaArvore<HTMLUListElement>(pathname);

  if (visibleSpaces.length === 0) {
    return <p className="app-meta px-3 py-1">Nenhum Espaço visível para você.</p>;
  }

  return (
    <OrdemDaArvoreContext.Provider value={{ ocupado: gravando, irmaos, reordenar, arrastar: arrasto.propsDaLinha, gravar, avisar: onAviso, irmaosDocs, reordenarDocs, abrirRenomearDoc: openRenomearDoc, abrirMoverDoc: openMoverDoc }}>
      <ListaDaTarefaAbertaContext.Provider value={listaDaTarefaAberta}>
        <ul aria-busy={gravando || undefined} {...arrasto.propsDaArvore} {...focoUnico}>
          {visibleSpaces.map((space) => (
            <TreeSpace
              key={space.id}
              space={space}
              inert={isGuest}
              foldersUnder={foldersUnder}
              listsUnder={listsUnder}
              docsUnder={docsUnder}
              openCreate={openCreate}
              openMover={openMover}
            />
          ))}
        </ul>
      </ListaDaTarefaAbertaContext.Provider>
    </OrdemDaArvoreContext.Provider>
  );
}

/** A página cheia de uma Tarefa (`/estrutura/tarefas/<id>`), não a lista de Minhas Tarefas. */
const TAREFA_EM_PAGINA_CHEIA = /^\/estrutura\/tarefas\/([^/]+)/;

/**
 * WP2 — a Lista da Tarefa aberta em página cheia, que a árvore acende como "você
 * está aqui" (a trilha da página diz Espaço › Pasta › Lista). `null` fora dela.
 */
const ListaDaTarefaAbertaContext = createContext<Id | null>(null);

type TipoDoGrupo = "space" | "folder" | "list";

/**
 * O que a árvore da Estrutura sabe e as linhas precisam para «Subir»/«Descer»:
 * os irmãos que ela mostra, o comando que grava e se há gravação em curso. Só a
 * `StructureTree` fornece; a árvore sem ela não dá item de ordem a nenhuma linha.
 */
interface OrdemDaArvore {
  readonly ocupado: boolean;
  readonly irmaos: (tipo: TipoDoGrupo, pai: PaiDeConteiner) => readonly Id[];
  readonly reordenar: (tipo: TipoDoGrupo, pai: PaiDeConteiner, id: Id, passo: -1 | 1) => void;
  /** O gesto de arrastar da linha (10-13); `undefined` onde a linha não participa. */
  readonly arrastar: (no: NoDaArvore) => PropsDeArrasto | undefined;
  /** 19-07: o MESMO `gravar` da árvore (uma gravação por vez, `aria-busy`, Toast de erro); as linhas de Documento gravam por ele. */
  readonly gravar: (comando: (estado: DataState, quem: Id) => OperationResult<unknown>, aoGravar?: () => void) => void;
  /** O Toast de sucesso da barra lateral. */
  readonly avisar: (frase: string) => void;
  /** D-19-10: os ids dos Documentos que a árvore mostra sob um pai, na ordem gravada, e a troca com o vizinho. */
  readonly irmaosDocs: (pai: { readonly type: "space" | "folder"; readonly id: Id }) => readonly Id[];
  readonly reordenarDocs: (pai: { readonly type: "space" | "folder"; readonly id: Id }, id: Id, passo: -1 | 1) => void;
  readonly abrirRenomearDoc: (id: Id) => void;
  readonly abrirMoverDoc: (id: Id) => void;
}
const OrdemDaArvoreContext = createContext<OrdemDaArvore | null>(null);

/** O motivo dos itens de comando enquanto uma reordenação grava (T-10-51). */
const MOTIVO_GRAVANDO = "Gravando a ordem…";

type ItemDeLinha = {
  readonly label: string;
  readonly onSelect: () => void;
  readonly disabledReason?: string;
  readonly separador?: boolean;
  readonly destructive?: boolean;
  readonly icone?: LucideIcon;
};

/** O que o ciclo de vida pede pelo ⋯ da árvore (U-043). */
type GestoDoCiclo = "arquivar" | "desarquivar" | "lixeira";

/**
 * Segunda passada (U-043) — os gestos do ⋯ da árvore que moram FORA dela: o
 * diálogo de Acessos e as confirmações do ciclo de vida (o painel rola, e a Lei 2
 * não deixa um `fixed` dentro de um ancestral com `overflow`), e o aviso de
 * "Copiar link". Só a `Navegacao` fornece; sem ela, a linha não os oferece.
 */
interface GestosDaArvore {
  readonly abrirAcessos: (tipo: TipoDoGrupo, id: Id) => void;
  readonly pedirCiclo: (tipo: TipoDoGrupo, id: Id, gesto: GestoDoCiclo) => void;
  readonly copiarLink: (href: string) => void;
  /** Os motivos do ciclo de vida, lidos só com o menu aberto: a linha não assina o store por causa deles. */
  readonly motivoDeAdmin: (tipo: TipoDoGrupo, id: Id) => string | undefined;
  readonly motivoDeLixeira: (tipo: TipoDoGrupo, id: Id) => string | undefined;
}
const GestosDaArvoreContext = createContext<GestosDaArvore | null>(null);

/**
 * WP2 — o menu "⋯" de uma linha da Estrutura: "Configurações" do contêiner
 * primeiro (o ⋯ do Espaço tinha só «Subir» e «Descer», e as configurações só se
 * achavam abrindo a página), depois as ações dele (`acoes`: «Mover para…») e,
 * depois de um separador, a ordem. Vazio para o Convidado e para a linha
 * salvando, como antes (sem "⋯").
 *
 * Segunda passada (U-043): depois de "Configurações", "Acessos" (o mesmo diálogo
 * do cabeçalho) e "Copiar link"; depois das ações, o ciclo de vida do gancho
 * das páginas (`useCicloDeVidaDoConteiner`): "Arquivar" (ou "Desarquivar", na
 * linha arquivada) e, no fim, depois de um separador e em vermelho, "Enviar à
 * lixeira", desligados com a frase do domínio. Todo item tem ícone, como no ⋯ do
 * cabeçalho.
 */
function useMenuDaLinha({
  tipo,
  id,
  href,
  lifecycle,
  acoes,
  ordem,
  inert,
}: {
  readonly tipo: TipoDoGrupo;
  readonly id: Id;
  readonly href: string;
  readonly lifecycle: Lifecycle;
  readonly acoes: ReadonlyArray<ItemDeLinha>;
  readonly ordem: ReadonlyArray<ItemDeLinha>;
  readonly inert: boolean;
}): ReadonlyArray<ItemDeLinha> {
  const [navegar] = useNavegar();
  const gestos = useContext(GestosDaArvoreContext);
  if (inert) return [];
  /*
    Os motivos do ciclo de vida só são lidos com o menu aberto (o `ActionMenu` só desenha os itens aí): são
    getters, e a árvore, que redesenha a cada revisão, não paga duas leituras de permissão por linha (nem duas
    assinaturas do store a mais por linha: quem lê é a `Navegacao`).
  */
  const motivoDeAdmin = () => gestos?.motivoDeAdmin(tipo, id);
  const motivoDeLixeira = () => gestos?.motivoDeLixeira(tipo, id);
  const doGesto: ItemDeLinha[] = gestos
    ? [
        { label: "Acessos", icone: KeyRound, onSelect: () => gestos.abrirAcessos(tipo, id) },
        { label: "Copiar link", icone: Link2, onSelect: () => gestos.copiarLink(href) },
      ]
    : [];
  const ciclo: ItemDeLinha[] = !gestos
    ? []
    : lifecycle === "ativo"
      ? [
          {
            label: "Arquivar",
            icone: Archive,
            onSelect: () => gestos.pedirCiclo(tipo, id, "arquivar"),
            get disabledReason() {
              return motivoDeAdmin();
            },
          },
        ]
      : lifecycle === "arquivado"
        ? [
            {
              label: "Desarquivar",
              icone: ArchiveRestore,
              onSelect: () => gestos.pedirCiclo(tipo, id, "desarquivar"),
              get disabledReason() {
                return motivoDeAdmin();
              },
            },
          ]
        : [];
  const lixeira: ItemDeLinha[] =
    !gestos || lifecycle === "naLixeira"
      ? []
      : [
          {
            label: "Enviar à lixeira",
            icone: Trash2,
            destructive: true,
            separador: true,
            onSelect: () => gestos.pedirCiclo(tipo, id, "lixeira"),
            get disabledReason() {
              return motivoDeLixeira();
            },
          },
        ];
  return [
    { label: "Configurações", icone: Settings, onSelect: () => navegar(`${href}/configuracoes`) },
    ...doGesto,
    ...acoes,
    ...ciclo,
    ...ordem.map((item, indice) => (indice === 0 ? { ...item, separador: true } : item)),
    ...lixeira,
  ];
}

/** O contêiner de uma linha, pelo tipo. */
function conteinerDaArvore(data: DataState, tipo: TipoDoGrupo, id: Id): Space | Folder | List | undefined {
  if (tipo === "space") return data.spaces.find((s) => s.id === id);
  if (tipo === "folder") return data.folders.find((f) => f.id === id);
  return data.lists.find((l) => l.id === id);
}

type Relato = (resultado: { readonly ok: boolean; readonly error?: string }, mensagem: string) => void;

/**
 * U-043 — o gesto do ciclo de vida pedido pelo ⋯ de uma linha: o MESMO gancho do
 * cabeçalho e das Configurações (`useCicloDeVidaDoConteiner`), para um contêiner
 * só, fora da árvore. O pedido é feito uma vez, ao montar (cada pedido é uma
 * montagem nova, pela `key`); as confirmações ficam aqui até a próxima.
 */
function CicloNaArvore({ tipo, id, gesto, relatar }: { readonly tipo: TipoDoGrupo; readonly id: Id; readonly gesto: GestoDoCiclo; readonly relatar: Relato }) {
  const container = useData((data) => conteinerDaArvore(data, tipo, id));
  const ciclo = useCicloDeVidaDoConteiner({ kind: tipo, container, report: relatar });
  const pedido = useRef(false);
  useLayoutEffect(() => {
    if (pedido.current) return;
    pedido.current = true;
    if (gesto === "arquivar") ciclo.arquivar();
    else if (gesto === "desarquivar") ciclo.desarquivar();
    else ciclo.pedirLixeira();
  });
  return <>{ciclo.dialogos}</>;
}

/** U-043 — "Copiar link" da linha: o endereço inteiro da página do contêiner. */
async function copiarLinkDaArvore(href: string, relatar: Relato): Promise<void> {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${href}`);
    relatar({ ok: true }, "Link copiado.");
  } catch {
    relatar({ ok: false, error: "Não foi possível copiar o link: abra a página e copie o endereço do navegador." }, "");
  }
}

/**
 * «Subir» e «Descer» da linha (D-08, D-09, A6): trocam o item com o vizinho
 * VISÍVEL do mesmo grupo por `reorderContainers`. São o caminho por teclado e
 * leitor de tela da reordenação. Desligados pelo topo/fim, pela frase de
 * `recusaDeReordenar` e durante uma gravação. Vazio para o Convidado (árvore
 * inerte) e para a árvore sem `StructureTree`.
 */
function useMenuDeOrdem(tipo: TipoDoGrupo, id: Id, pai: PaiDeConteiner, inert: boolean): ReadonlyArray<ItemDeLinha> {
  const ordem = useContext(OrdemDaArvoreContext);
  const { memberId } = useSession();
  const data = useData((current) => current);
  if (!ordem || inert) return [];
  const irmaos = ordem.irmaos(tipo, pai);
  const posicao = irmaos.indexOf(id);
  if (posicao < 0) return [];
  const recusa = recusaDeReordenar(data, memberId, tipo, pai);
  const motivo = (limite: string | undefined): string | undefined => recusa ?? limite ?? (ordem.ocupado ? MOTIVO_GRAVANDO : undefined);
  const subir = motivo(posicao === 0 ? "Já está no topo." : undefined);
  const descer = motivo(posicao === irmaos.length - 1 ? "Já está no fim." : undefined);
  return [
    { label: "Subir", icone: ArrowUp, onSelect: () => ordem.reordenar(tipo, pai, id, -1), ...(subir ? { disabledReason: subir } : {}) },
    { label: "Descer", icone: ArrowDown, onSelect: () => ordem.reordenar(tipo, pai, id, 1), ...(descer ? { disabledReason: descer } : {}) },
  ];
}

/**
 * O menu "⋯" da linha do Documento (D-19-12). Vazio para o Convidado (árvore inerte) e para a árvore sem `StructureTree`.
 * Cada item vem desligado com a frase do domínio, e todos durante uma gravação; o servidor recusa de novo (T-19-28).
 */
function useMenuDoDoc(doc: Doc, inert: boolean): ReadonlyArray<ItemDeLinha> {
  const ordem = useContext(OrdemDaArvoreContext);
  const { memberId } = useSession();
  const data = useData((current) => current);
  if (!ordem || inert) return [];
  const gravando = ordem.ocupado ? MOTIVO_GRAVANDO : undefined;
  const item = (label: string, onSelect: () => void, motivo: string | undefined): ItemDeLinha => ({ label, onSelect, ...(motivo ? { disabledReason: motivo } : {}) });
  const ciclo = recusaDoCicloDoDoc(data, memberId, doc.id) ?? gravando;
  const gravarCiclo = (operacao: typeof trashDoc, aviso: string) => () =>
    ordem.gravar((estado, quem) => operacao(estado, quem, doc.id), () => ordem.avisar(aviso));
  const lixeira = item("Enviar à Lixeira", gravarCiclo(trashDoc, "Documento enviado à Lixeira."), ciclo);

  // O Documento arquivado só volta ou vai à lixeira: não se renomeia, move nem reordena (o domínio recusa de novo).
  if (doc.lifecycle === "arquivado") return [item("Restaurar", gravarCiclo(restoreDoc, "Documento restaurado."), ciclo), lixeira];

  const pai = { type: doc.parentType, id: doc.parentId } as const;
  const irmaos = ordem.irmaosDocs(pai);
  const posicao = irmaos.indexOf(doc.id);
  const recusaDaOrdem = recusaDeReordenarDocs(data, memberId, pai);
  const daOrdem = (limite: string | undefined): string | undefined => recusaDaOrdem ?? limite ?? gravando;
  const edicao = recusaDeEditarDoc(data, memberId, doc.id) ?? gravando;
  return [
    item("Renomear", () => ordem.abrirRenomearDoc(doc.id), edicao),
    item("Mover para…", () => ordem.abrirMoverDoc(doc.id), edicao),
    item("Subir", () => ordem.reordenarDocs(pai, doc.id, -1), daOrdem(posicao <= 0 ? "Já está no topo." : undefined)),
    item("Descer", () => ordem.reordenarDocs(pai, doc.id, 1), daOrdem(posicao < 0 || posicao === irmaos.length - 1 ? "Já está no fim." : undefined)),
    item("Arquivar", gravarCiclo(archiveDoc, "Documento arquivado."), ciclo),
    lixeira,
  ];
}

/**
 * O menu "⋯" de uma Pasta, Subpasta ou Lista da Estrutura: só "Mover para…"
 * (D-10). Vazio, e então sem "⋯", para o Convidado (árvore inerte, D-09), para
 * a árvore que não passa `openMover`. Sem permissão, o item vem desligado com a frase do domínio.
 */
function useMenuDeMover(tipo: "folder" | "list", id: Id, openMover: ((id: Id) => void) | undefined): ReadonlyArray<ItemDeLinha> {
  const ordem = useContext(OrdemDaArvoreContext);
  const { memberId } = useSession();
  const data = useData((current) => current);
  if (!openMover) return [];
  const recusa = containerAdminRefusal(data, memberId, tipo, id) ?? (ordem?.ocupado ? MOTIVO_GRAVANDO : undefined);
  return [{ label: "Mover para…", icone: FolderInput, onSelect: () => openMover(id), ...(recusa ? { disabledReason: recusa } : {}) }];
}

/** As props de arrastar de uma linha da Estrutura: nenhuma fora da `StructureTree` e nenhuma para o Convidado (D-09). */
function useArrastoDaLinha(no: NoDaArvore, inert: boolean): PropsDeArrasto | undefined {
  const ordem = useContext(OrdemDaArvoreContext);
  return ordem && !inert ? ordem.arrastar(no) : undefined;
}

function TreeSpace({
  space,
  inert,
  foldersUnder,
  listsUnder,
  docsUnder,
  openCreate,
  openMover,
}: {
  readonly space: Space;
  readonly inert: boolean;
  readonly foldersUnder: (parentId: Id) => Folder[];
  readonly listsUnder: (parentId: Id) => List[];
  readonly docsUnder: (parentId: Id) => Doc[];
  readonly openCreate: (kind: KindDeCriacao, parentType?: "space" | "folder", parentId?: string) => void;
  readonly openMover: (id: Id) => void;
}) {
  const [open, setOpen] = useState(true);
  const pathname = usePathname();
  // D-15: o Espaço que o servidor ainda não confirmou aparece, mas não leva a lugar nenhum nem se mexe.
  const salvando = useIdsNaoConfirmados().has(space.id);
  const childFolders = foldersUnder(space.id);
  const directLists = listsUnder(space.id);
  const directDocs = docsUnder(space.id);
  const href = `/estrutura/espacos/${space.id}`;
  const ordem = useMenuDeOrdem("space", space.id, null, inert || salvando);
  const menu = useMenuDaLinha({ tipo: "space", id: space.id, href, lifecycle: space.lifecycle, acoes: [], ordem, inert: inert || salvando });
  const temFilhos = childFolders.length + directLists.length + directDocs.length > 0;
  const arrastar = useArrastoDaLinha({ tipo: "space", id: space.id, aberto: open, temFilhosVisiveis: temFilhos, abrir: () => setOpen(true) }, inert || salvando);

  return (
    <li>
      <TreeRow
        depth={0}
        open={open}
        onToggle={() => setOpen((value) => !value)}
        hasChildren={temFilhos}
        href={inert || salvando ? undefined : href}
        no={space.id}
        salvando={salvando}
        label={space.name}
        icon={<span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: space.color ?? "var(--cor-dom-estrutura)" }} />}
        privateContainer={space.isPrivate}
        rotuloPrivado="Espaço privado"
        active={pathname === href}
        atual={pathname === href}
        {...(space.lifecycle === "arquivado" ? { arquivado: "masculino" as const } : {})}
        creatable={
          inert || salvando
            ? []
            : [
                { label: "Lista", onSelect: () => openCreate("lista", "space", space.id) },
                { label: "Pasta", onSelect: () => openCreate("pasta", "space", space.id) },
                { label: "Documento", onSelect: () => openCreate("documento", "space", space.id) },
              ]
        }
        menu={menu}
        {...(arrastar ? { arrastar } : {})}
      />
      {open ? (
        <ul className="surgir-rapido">
          {/* O atalho abre o Espaço: a Caixa de entrada é o que se olha primeiro. */}
          {(space.shortcuts ?? []).map((shortcut) => (
            <TreeShortcut key={shortcut.id} shortcut={shortcut} depth={1} />
          ))}
          {childFolders.map((folder) => (
            <TreeFolder
              key={folder.id}
              folder={folder}
              depth={1}
              inert={inert}
              foldersUnder={foldersUnder}
              listsUnder={listsUnder}
              docsUnder={docsUnder}
              openCreate={openCreate}
              openMover={openMover}
            />
          ))}
          {directLists.map((list) => (
            <TreeList key={list.id} list={list} depth={1} inert={inert} openMover={openMover} />
          ))}
          {directDocs.map((doc) => (
            <TreeDoc key={doc.id} doc={doc} depth={1} inert={inert} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function TreeShortcut({ shortcut, depth }: { readonly shortcut: SpaceShortcut; readonly depth: number }) {
  const pathname = usePathname();
  const href = shortcutHref(shortcut);
  const active = pathname.startsWith("/crm/caixa-de-entrada");
  return (
    <li>
      <TreeRow
        depth={depth}
        hasChildren={false}
        href={href}
        label={shortcut.name}
        icon={<Icone de={InboxIcon} tamanho="xs" style={{ color: "var(--texto-3)" }} />}
        active={active}
      />
    </li>
  );
}

/**
 * Onde cada nó da árvore leva. A Estrutura é o padrão; a árvore do CRM
 * ("Meus negócios") saiu do painel (F14-D-06) e o parâmetro ficou para quem
 * precisar de outro destino.
 */
type EnderecosDaArvore = {
  readonly pasta: (folder: Folder) => string;
  readonly lista: (list: List) => string;
  /** O "+" de uma Lista: por padrão, a nova Tarefa na própria Lista. */
  readonly novoNaLista?: { readonly rotulo: string; readonly href: (list: List) => string };
};
const ENDERECOS_DA_ESTRUTURA: EnderecosDaArvore = {
  pasta: (folder) => `/estrutura/pastas/${folder.id}`,
  lista: (list) => `/estrutura/listas/${list.id}`,
};

function TreeFolder({
  folder,
  depth,
  inert,
  foldersUnder,
  listsUnder,
  docsUnder,
  openCreate,
  openMover,
  enderecos = ENDERECOS_DA_ESTRUTURA,
}: {
  readonly folder: Folder;
  readonly depth: number;
  readonly inert: boolean;
  readonly foldersUnder: (parentId: Id) => Folder[];
  readonly listsUnder: (parentId: Id) => List[];
  readonly docsUnder: (parentId: Id) => Doc[];
  readonly openCreate: (kind: KindDeCriacao, parentType?: "space" | "folder", parentId?: string) => void;
  /** Só a árvore da Estrutura passa; sem ele a linha não tem «Mover para…». */
  readonly openMover?: (id: Id) => void;
  readonly enderecos?: EnderecosDaArvore;
}) {
  const [open, setOpen] = useState(true);
  const pathname = usePathname();
  // D-15: a Pasta que o servidor ainda não confirmou aparece, mas não leva a lugar nenhum nem se mexe.
  const salvando = useIdsNaoConfirmados().has(folder.id);
  const mover = useMenuDeMover("folder", folder.id, inert || salvando ? undefined : openMover);
  const ordem = useMenuDeOrdem("folder", folder.id, { type: folder.parentType, id: folder.parentId }, inert || salvando);
  const menu = useMenuDaLinha({
    tipo: "folder",
    id: folder.id,
    href: enderecos.pasta(folder),
    lifecycle: folder.lifecycle,
    acoes: mover,
    ordem,
    inert: inert || salvando,
  });
  // A3.4 — a Subfolder never expands into another Subfolder.
  const subfolders = folder.parentType === "space" ? foldersUnder(folder.id) : [];
  const childLists = listsUnder(folder.id);
  const childDocs = docsUnder(folder.id);
  const temFilhos = subfolders.length + childLists.length + childDocs.length > 0;
  const arrastar = useArrastoDaLinha(
    { tipo: "folder", id: folder.id, paiTipo: folder.parentType, paiId: folder.parentId, aberto: open, temFilhosVisiveis: temFilhos, abrir: () => setOpen(true) },
    inert || salvando,
  );

  return (
    <li>
      <TreeRow
        depth={depth}
        open={open}
        onToggle={() => setOpen((value) => !value)}
        hasChildren={temFilhos}
        href={inert || salvando ? undefined : enderecos.pasta(folder)}
        no={folder.id}
        salvando={salvando}
        active={pathname === enderecos.pasta(folder)}
        atual={pathname === enderecos.pasta(folder)}
        label={folder.name}
        icon={<Icone de={FolderIcon} tamanho="xs" style={{ color: "var(--texto-3)" }} />}
        privateContainer={folder.isPrivate}
        rotuloPrivado={folder.parentType === "folder" ? "Subpasta privada" : "Pasta privada"}
        {...(folder.lifecycle === "arquivado" ? { arquivado: "feminino" as const } : {})}
        creatable={
          inert || salvando
            ? []
            : [
                { label: "Lista", onSelect: () => openCreate("lista", "folder", folder.id) },
                // A3.4 — Subpasta não contém Pasta, então aqui não se oferece.
                ...(folder.parentType === "space"
                  ? [
                      {
                        label: "Subpasta",
                        onSelect: () => openCreate("pasta", "folder", folder.id),
                      },
                    ]
                  : []),
                { label: "Documento", onSelect: () => openCreate("documento", "folder", folder.id) },
              ]
        }
        menu={menu}
        {...(arrastar ? { arrastar } : {})}
      />
      {open ? (
        <ul className="surgir-rapido">
          {subfolders.map((sub) => (
            <TreeFolder
              key={sub.id}
              folder={sub}
              depth={depth + 1}
              inert={inert}
              foldersUnder={foldersUnder}
              listsUnder={listsUnder}
              docsUnder={docsUnder}
              openCreate={openCreate}
              openMover={openMover}
              enderecos={enderecos}
            />
          ))}
          {childLists.map((list) => (
            <TreeList key={list.id} list={list} depth={depth + 1} inert={inert} openMover={openMover} enderecos={enderecos} />
          ))}
          {childDocs.map((doc) => (
            <TreeDoc key={doc.id} doc={doc} depth={depth + 1} inert={inert} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function TreeList({
  list,
  depth,
  inert = false,
  openMover,
  enderecos = ENDERECOS_DA_ESTRUTURA,
}: {
  readonly list: List;
  readonly depth: number;
  readonly inert?: boolean;
  /** Só a árvore da Estrutura passa; sem ele a linha não tem «Mover para…». */
  readonly openMover?: (id: Id) => void;
  readonly enderecos?: EnderecosDaArvore;
}) {
  const pathname = usePathname();
  const [navegar] = useNavegar();
  // WP2: a Tarefa aberta em página cheia é desta Lista: a linha acende (sem dizer que é a página atual).
  const daTarefaAberta = useContext(ListaDaTarefaAbertaContext) === list.id;
  // D-15: a Lista que o servidor ainda não confirmou aparece, mas não leva a lugar nenhum nem se mexe.
  const salvando = useIdsNaoConfirmados().has(list.id);
  const href = enderecos.lista(list);
  const mover = useMenuDeMover("list", list.id, inert || salvando ? undefined : openMover);
  const ordem = useMenuDeOrdem("list", list.id, { type: list.parentType, id: list.parentId }, inert || salvando);
  const menu = useMenuDaLinha({ tipo: "list", id: list.id, href, lifecycle: list.lifecycle, acoes: mover, ordem, inert: inert || salvando });
  const arrastar = useArrastoDaLinha({ tipo: "list", id: list.id, paiTipo: list.parentType, paiId: list.parentId, aberto: true, temFilhosVisiveis: false }, inert || salvando);
  const novo = enderecos.novoNaLista ?? {
    // Dentro de uma Lista o que se cria é Tarefa, e o campo dela já vive na
    // tela da Lista: o "+" leva até ele em vez de abrir um segundo.
    rotulo: "Tarefa",
    href: (l: List) => `/estrutura/listas/${l.id}?nova-tarefa=1`,
  };
  return (
    <li>
      <TreeRow
        depth={depth}
        hasChildren={false}
        href={salvando ? undefined : href}
        no={list.id}
        salvando={salvando}
        label={list.name}
        // C35 — a Lista conversacional se lê na árvore: o balão no lugar da lista de tarefas.
        icon={<Icone de={list.modeloDeTarefa === "conversacional" ? MessageSquare : ListTodo} tamanho="xs" style={{ color: "var(--texto-3)" }} />}
        privateContainer={list.isPrivate}
        rotuloPrivado="Lista privada"
        {...(list.lifecycle === "arquivado" ? { arquivado: "feminino" as const } : {})}
        active={pathname === href || daTarefaAberta}
        atual={pathname === href}
        creatable={
          list.lifecycle === "ativo" && !salvando
            ? [{ label: novo.rotulo, onSelect: () => navegar(novo.href(list)) }]
            : []
        }
        menu={menu}
        {...(arrastar ? { arrastar } : {})}
      />
    </li>
  );
}

/**
 * A linha do Documento (19-06, D-19-12): ícone próprio, o nome completo no `title` e o link para a página dele. Enquanto o
 * servidor não devolve o id verdadeiro, a linha é «Salvando…» e não leva a lugar nenhum. O menu da linha é `useMenuDoDoc`
 * (19-07); sem `creatable`, porque dentro de um Documento não se cria nada. A árvore inerte do Convidado não tem menu.
 */
function TreeDoc({ doc, depth, inert }: { readonly doc: Doc; readonly depth: number; readonly inert: boolean }) {
  const pathname = usePathname();
  const salvando = useIdsNaoConfirmados().has(doc.id);
  const href = `/estrutura/documentos/${doc.id}`;
  const menu = useMenuDoDoc(doc, inert || salvando);
  return (
    <li>
      <TreeRow
        depth={depth}
        hasChildren={false}
        href={salvando ? undefined : href}
        no={doc.id}
        salvando={salvando}
        label={doc.title}
        icon={<Icone de={FileText} tamanho="xs" style={{ color: "var(--texto-3)" }} />}
        {...(doc.lifecycle === "arquivado" ? { arquivado: "masculino" as const } : {})}
        active={pathname === href}
        atual={pathname === href}
        menu={menu}
      />
    </li>
  );
}

/**
 * As Sessões de Chat como submenu: pasta → Sessões, e as soltas direto sob
 * "Chat". É a mesma árvore da Estrutura, com a mesma linha, para o menu não
 * ter duas gramáticas. Só as MINHAS: pasta e Sessão são do Membro (DO-CHT-09).
 *
 * Dois GRUPOS com título (2026-09-28: "preciso que haja uma separação entre
 * as pastas e os chats sem pastas"): "Pastas", com o "Nova pasta" no fim (é
 * dele que a pasta nasce), e "Chats", as Sessões soltas, depois de um
 * hairline (o nome pedido em seguida: "troque por chats, coloque um ícone de
 * + para começar um novo chat"). O "+" do título leva à home do Chat, onde a
 * Sessão nasce da primeira mensagem; já estando lá, põe o cursor no campo.
 * O grupo "Chats" aparece sempre, mesmo vazio, por causa do "+"; sem pasta,
 * o primeiro fica só com o "Nova pasta".
 */
function ChatTree({
  pathname,
  onNotice,
}: {
  readonly pathname: string;
  readonly onNotice: (message: string) => void;
}) {
  const { memberId } = useSession();
  const run = useRun();
  const { dialogs, openCreate, openRename, openDelete } = useChatFolderDialogs(onNotice);
  const idDasPastas = useId();
  const idDasSoltas = useId();
  // O seletor devolve o estado inteiro: um seletor que filtra cria um array
  // novo a cada leitura, e o instantâneo do servidor precisa ser estável.
  const state = useData((data) => data);
  const folders = state.chatFolders
    .filter((folder) => folder.ownerMemberId === memberId)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const sessions = state.chatSessions.filter(
    (s) => s.ownerMemberId === memberId && s.lifecycle !== "naLixeira",
  );
  const activeId = pathname.startsWith("/ia/chat/") ? pathname.slice("/ia/chat/".length) : null;
  const activeFolder = sessions.find((s) => s.id === activeId)?.folderId ?? null;
  // Sem escolha explícita, só a pasta da Sessão em que estou fica aberta.
  const [escolhas, setEscolhas] = useState<Readonly<Record<Id, boolean>>>({});
  const aberta = (id: Id) => escolhas[id] ?? id === activeFolder;
  const toggle = (id: Id) => setEscolhas((atual) => ({ ...atual, [id]: !aberta(id) }));

  const loose = sessions.filter((s) => !s.folderId || !folders.some((f) => f.id === s.folderId));

  const mover = (sessionId: Id, folderId: Id | null, message: string) => {
    const result = run((data, id) => moveChatSessionToFolder(data, id, sessionId, folderId));
    onNotice(result.ok ? message : result.error);
  };

  /*
    Todos os títulos na mesma coluna: pasta, Sessão dentro dela, Sessão solta e
    "Nova pasta". A Sessão não tem ícone, mas ocupa o lugar dele em branco, e
    a de dentro da pasta fica no mesmo nível — o que a separa é estar sob a
    pasta aberta, não um recuo a mais.
  */
  const sessionRow = (session: (typeof sessions)[number]) => (
    <TreeRow
      key={session.id}
      depth={1}
      label={session.title}
      icon={null}
      href={`/ia/chat/${session.id}`}
      hasChildren={false}
      active={session.id === activeId}
      atual={session.id === activeId}
      menu={[
        ...folders
          .filter((folder) => folder.id !== session.folderId)
          .map((folder) => ({
            label: `Mover para ${folder.name}`,
            onSelect: () => mover(session.id, folder.id, `Guardada em ${folder.name}.`),
          })),
        ...(session.folderId
          ? [{ label: "Tirar da pasta", onSelect: () => mover(session.id, null, "Sessão fora de pasta.") }]
          : []),
      ]}
    />
  );

  return (
    <div className="mb-1">
      {dialogs}
      <div role="group" aria-labelledby={idDasPastas}>
        <p id={idDasPastas} className="app-coluna chat-arvore-grupo">
          Pastas
        </p>
        {folders.map((folder) => {
          const inside = sessions.filter((s) => s.folderId === folder.id);
          return (
            <div key={folder.id}>
              <TreeRow
                depth={1}
                label={folder.name}
                icon={<Icone de={FolderIcon} tamanho="xs" style={{ color: "var(--texto-3)" }} />}
                open={aberta(folder.id)}
                onToggle={() => toggle(folder.id)}
                // U-243: a pasta do Chat é um rótulo, não o ancestral inerte da Estrutura (a dica era "só navegação").
                nomeSemLink="rotulo"
                hasChildren
                menu={[
                  { label: "Renomear", onSelect: () => openRename(folder) },
                  // §1: a destrutiva no fim, depois do separador, em vermelho.
                  { label: "Excluir pasta", destructive: true, separador: true, onSelect: () => openDelete(folder) },
                ]}
              />
              {aberta(folder.id)
                ? inside.length > 0
                  ? inside.map((session) => sessionRow(session))
                  : (
                      <p
                        className="app-meta truncate py-1"
                        style={{ paddingLeft: `${12 + 24 + 6 + 14 + 6}px` }}
                      >
                        Pasta vazia
                      </p>
                    )
                : null}
            </div>
          );
        })}
        {/* Como o "Novo projeto" do ChatGPT: a pasta nasce onde ela vai morar. WP2: na altura das linhas (era um alvo de 20 px). */}
        <div className="flex items-center">
          <span className="w-6 shrink-0" style={{ marginLeft: "12px" }} />
          <button
            type="button"
            onClick={openCreate}
            className="app-base flex min-w-0 flex-1 items-center gap-2 rounded-[var(--r-controle)] px-2 text-[var(--texto-3)] transition-colors hover:bg-[var(--superficie-hover)] hover:text-[var(--texto)]"
            style={{ minHeight: "var(--item-nav-h)" }}
          >
            <Icone de={Plus} tamanho="xs" />
            <span className="truncate">Nova pasta</span>
          </button>
        </div>
      </div>
      <div role="group" aria-labelledby={idDasSoltas} className="chat-arvore-soltas">
        <div className="chat-arvore-grupo chat-arvore-grupo-com-acao">
          <span id={idDasSoltas} className="app-coluna">
            Chats
          </span>
          {/* À esquerda, sobre o rótulo "Chats" (texto): embaixo, o balão cobria o «⋯» da primeira Sessão (WP2). */}
          <Dica texto="Novo chat" textoEhONome lado="esquerda">
            <Link
              href="/ia/chat"
              aria-label="Novo chat"
              className="chat-arvore-novo"
              onNavigate={() => marcarSeMuda("/ia/chat")}
              onClick={() => {
                // Já na home do Chat, não há para onde ir: o "+" põe o cursor no campo.
                if (pathname === "/ia/chat") document.getElementById("comeco-do-chat")?.focus();
              }}
            >
              <Icone de={Plus} tamanho="xs" />
            </Link>
          </Dica>
        </div>
        {loose.length > 0 ? (
          loose.map((session) => sessionRow(session))
        ) : (
          // WP2: o grupo sem nada solto diz isso, em vez de ficar em branco sob o título.
          <p className="app-meta py-1" style={{ paddingLeft: "calc(var(--e-3) + var(--e-6) + var(--e-2))" }}>
            {sessions.length === 0 ? "Nenhum chat ainda." : "Nenhum chat fora de pasta."}
          </p>
        )}
      </div>
    </div>
  );
}

/** Reserva para quando o navegador não guarda nada: a escolha vale nesta visita. */
