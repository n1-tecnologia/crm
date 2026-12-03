"use client";

/**
 * A BARRA GLOBAL — o que é da PESSOA, à vista em qualquer assunto.
 *
 * Uma faixa de 40px no topo da coluna da tela: a busca no centro (atalho "/"),
 * e à direita o que espera por mim — Minhas Tarefas (vencidas), Notificações
 * (o mesmo total da tela T51) — e a conta. A barra de topo tinha saído em
 * 2026-09-14 por carregar marca, busca e conta com um vão no meio; voltou em
 * 2026-09-17 mais baixa e com outro conteúdo: a marca fica no trilho, o
 * Espaço de Trabalho no painel, e aqui só o que é meu. Assim o painel do
 * Trabalho deixa de misturar "minhas coisas" com a estrutura.
 *
 * É casca: fica fora do invólucro de chegada, nunca remonta na troca de rota
 * e não anima — só o número que mudou surge (150ms). As contagens dependem de
 * "hoje" (`isOverdue`) e do seed do processo, por isso só entram depois da
 * hidratação e do digesto do servidor (18-17) — o badge, a Dica e o texto do leitor de tela, todos: a barra
 * vai no HTML do servidor, e um servidor de desenvolvimento que atravessa a
 * meia-noite UTC descreveria ontem ali, contra o hoje do navegador (erro de
 * hidratação em toda tela, porque a barra é casca).
 *
 * WP2 (o pente fino da casca):
 *  - cada item tem a `Dica` do sistema no lugar do `title`, e a da busca mostra
 *    a tecla "/";
 *  - o número de Minhas Tarefas continua sendo o das VENCIDAS, e a Dica diz isso
 *    por extenso ("86 das 135 Tarefas abertas estão vencidas"); o link abre no
 *    recorte "Abertas", vencidas primeiro, e acende ali e no endereço sem
 *    `?recorte=`, que a página também abre em "Abertas" (`ehAPaginaDoItem`);
 *  - o leitor de tela ouve "Notificações, 88 avisos", sem o "item(ns)" e sem o
 *    travessão de antes;
 *  - em `/buscar` a pílula não aparece: a página tem o próprio campo, já com o
 *    foco, e eram dois campos de busca na mesma tela;
 *  - o "/" procura primeiro a busca DA TELA (`[data-atalho-busca]`): a tela que
 *    tem uma a declara no próprio campo, com `aria-keyshortcuts="/"`, e a tecla
 *    a foca em vez de tirar a pessoa dali para a busca global. Hoje declaram
 *    Minhas Tarefas ("Buscar no recorte") e a Lixeira ("Buscar na lixeira"); a
 *    lista da Caixa de Entrada, com que o WP2 contava, não tem campo de busca.
 *    Só a que está à vista e pega o foco; senão, a tecla segue para a busca
 *    global. Com ela à vista, a pílula deixa de anunciar a tecla (na Dica, no
 *    `<kbd>` e no `aria-keyshortcuts`): quem anuncia é o campo da tela;
 *  - as Dicas da barra deixam o ponteiro passar (`atravessavel`): embaixo dela
 *    moram as ações do cabeçalho da tela, e o clique nelas não pode cair num
 *    balão. A de Minhas Tarefas abre à esquerda, no vão da barra; a do sino,
 *    de uma linha só, embaixo;
 *  - o avatar da conta não tem balão: o nome do Membro é o rótulo (o `title`
 *    nativo ao lado das Dicas do sistema eram dois desenhos de dica na barra).
 */

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Bell, ListTodo, Search, type LucideIcon } from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { useDigestoDoMembro } from "@/dados/tarefas/digesto";
import { ActionMenu, ActorAvatar } from "@/design/components";
import { Icone } from "@/design/icone";
import {
  CAMINHO_DE_MINHAS_TAREFAS,
  PARAMETRO_DO_RECORTE,
  RECORTE_INICIAL,
  recorteDoEndereco,
} from "@/features/estrutura/recorte-de-minhas-tarefas";
import { useAgoraDaTela } from "./agora-da-tela";
import { detalheDeMinhasTarefas, plural } from "./assuntos-do-trilho";
import { formatarNumero } from "./contagem";
import { useHidratado } from "./hidratado";
import { marcarSeMuda, useNavegar } from "./navegacao";
import { PendenciaDoLink } from "./pendencia-do-link";
import { sair } from "./sair";
import { Dica } from "./ui";
import { useNotificacoesDoMembro } from "./use-notificacoes";

/**
 * Onde a pílula e o item de Minhas Tarefas levam: as abertas atribuídas a mim, as vencidas primeiro
 * (`/estrutura/tarefas?recorte=abertas`). Todo link que leva a Minhas Tarefas sem pedir outro recorte
 * usa este (a Tarefa não encontrada, o "Ver todas" da Reunião).
 */
export const MINHAS_TAREFAS_HREF = `${CAMINHO_DE_MINHAS_TAREFAS}?${PARAMETRO_DO_RECORTE}=${RECORTE_INICIAL}`;

/** O atributo com que uma tela declara a PRÓPRIA busca: o "/" a foca em vez de ir à busca global. */
export const ATALHO_DA_BUSCA_DA_TELA = "data-atalho-busca";

/** Um campo de texto, um seletor ou algo editável: o "/" ali é texto, não atalho. */
function alvoEditavel(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo.isContentEditable) return true;
  const tag = alvo.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * A busca que a tela aberta declara (dentro do `<main>`), ligada e À VISTA: um
 * campo de uma coluna recolhida ou escondido abaixo de um degrau não conta
 * (`checkVisibility`; onde o navegador não a tem, quem decide é o foco pegar,
 * no atalho). Com duas, a primeira à vista.
 */
export function buscaDaTela(): HTMLElement | null {
  // Só dentro do `<main>`, com um seletor simples: roda a cada desenho da barra.
  const main = document.querySelector("main");
  if (!main) return null;
  for (const campo of main.querySelectorAll<HTMLElement>(`[${ATALHO_DA_BUSCA_DA_TELA}]`)) {
    if (campo.hasAttribute("disabled") || campo.getAttribute("aria-disabled") === "true") continue;
    if (typeof campo.checkVisibility === "function" && !campo.checkVisibility({ visibilityProperty: true })) continue;
    return campo;
  }
  return null;
}

/**
 * Avisa quando a tela aberta pode ter ganhado ou perdido a própria busca: o
 * `<main>` ganhou ou perdeu nós, o atributo de um campo mudou, ou a janela mudou
 * de tamanho (um degrau que esconde a coluna). Sem `class` nem `style`: mudam a
 * todo desenho, e o "/" confere de novo na hora da tecla.
 */
function inscreverNaTela(avisar: () => void): () => void {
  const main = document.querySelector("main");
  const mudancas = new MutationObserver(avisar);
  if (main) {
    mudancas.observe(main, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [ATALHO_DA_BUSCA_DA_TELA, "disabled", "aria-disabled", "hidden"],
    });
  }
  window.addEventListener("resize", avisar);
  return () => {
    mudancas.disconnect();
    window.removeEventListener("resize", avisar);
  };
}

/** A tela aberta tem a própria busca à vista? No servidor, não. */
function useTelaTemBusca(): boolean {
  return useSyncExternalStore(
    inscreverNaTela,
    () => buscaDaTela() !== null,
    () => false,
  );
}

/**
 * O valor de um parâmetro do endereço como a tela aberta o lê. Em Minhas Tarefas, o `recorte` ausente
 * ou desconhecido é o inicial, "Abertas" (`recorteDoEndereco`, a mesma leitura da página): o endereço
 * sem parâmetro (um link antigo, um endereço salvo ou digitado) mostra a tela do item e acende como ela.
 *
 * Terceira passada · P3-2 (r2-trabalho-2-2-02, decisão do dono): todo recorte das MINHAS (Vencidas, Hoje,
 * Esta semana, Atribuídas a mim) conta como o do item, "Abertas": trocar de aba na mesma tela não apaga
 * Minhas Tarefas do menu. Só "Todas que eu vejo", que não é das minhas, fica de fora.
 */
function valorNaTela(pathname: string, chave: string, busca: Pick<URLSearchParams, "get"> | null): string | null {
  const valor = busca?.get(chave) ?? null;
  if (pathname !== CAMINHO_DE_MINHAS_TAREFAS || chave !== PARAMETRO_DO_RECORTE) return valor;
  return recorteDoEndereco(valor) === "todas" ? "todas" : RECORTE_INICIAL;
}

/**
 * Cada parâmetro do endereço de um item (a `consulta` do `href`, sem o "?") tem, na tela aberta, o
 * valor dele? Sem parâmetro, sim. A barra (`ehAPaginaDoItem`) e o painel (`telaAtiva`) acendem por esta
 * conta: Minhas Tarefas acende em todo recorte das minhas (pedido ou não pelo endereço) e não em "Todas
 * que eu vejo".
 */
export function parametrosDoItemValem(consulta: string | undefined, pathname: string, busca: Pick<URLSearchParams, "get"> | null): boolean {
  return [...new URLSearchParams(consulta)].every(([chave, valor]) => valorNaTela(pathname, chave, busca) === valor);
}

/** O item é a página aberta? O caminho e cada parâmetro do endereço dele, lidos como a tela os lê (`parametrosDoItemValem`). */
export function ehAPaginaDoItem(href: string, pathname: string, busca: Pick<URLSearchParams, "get"> | null): boolean {
  const [caminho = href, consulta] = href.split("?");
  return pathname === caminho && parametrosDoItemValem(consulta, pathname, busca);
}

export function BarraGlobal() {
  const pathname = usePathname();
  const hidratado = useHidratado();
  const [navegar] = useNavegar();
  const state = useData((data) => data);
  const { memberId } = useSession();
  const member = state.members.find((m) => m.id === memberId);
  // Terceira passada · P3-2 (r2-trabalho-1-1-01): "hoje" é o relógio da tela, o mesmo do painel, das notificações, do
  // Início e do robô. Fixado na montagem (a casca nunca remonta), o selo ficava no dia anterior numa aba aberta de um
  // dia para o outro, com o card Vencidas do Início já no dia novo.
  const now = useAgoraDaTela();

  // As Tarefas do Membro em TODAS as Listas não estão no store fatiado: o número vem do digesto do servidor (18-17,
  // D-18-01). `abertas` é o das atribuídas a mim e `vencidas` o das abertas vencidas, como eram sobre `state.tasks`.
  // O relógio da tela vai junto: em modo inteiro (sem rede) o digesto conta "hoje" com ele; em modo fatiado o servidor
  // conta com o dele.
  const digesto = useDigestoDoMembro(now);
  const abertas = digesto?.abertas.total;
  const vencidas = digesto?.grupos.vencidas;
  const notificacoes = useNotificacoesDoMembro();
  const naBusca = pathname === "/buscar";
  // WP2: com a busca da tela à vista, o "/" é dela, e a pílula não anuncia a tecla.
  const telaTemBusca = useTelaTemBusca();

  /*
    O atalho "/": abre a busca de qualquer tela, como no painel antigo prometia
    com um caractere desenhado. Não dispara com modificador, dentro de um campo
    ou com um diálogo aberto. Com uma busca da própria tela à vista (WP2), foca
    ela; se o foco não pegar, segue para a global; em /buscar, só devolve o
    foco ao campo.
  */
  useEffect(() => {
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (alvoEditavel(event.target) || document.querySelector('[aria-modal="true"]')) return;
      event.preventDefault();
      const daTela = buscaDaTela();
      if (daTela) {
        daTela.focus();
        if (document.activeElement === daTela) return;
      }
      if (pathname === "/buscar") {
        document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
        return;
      }
      navegar("/buscar");
    };
    document.addEventListener("keydown", aoTeclar);
    return () => document.removeEventListener("keydown", aoTeclar);
  }, [navegar, pathname]);

  return (
    <header className="barra-global" aria-label="Busca, pendências e conta">
      {/* A primeira coluna fica vazia de propósito: é o contrapeso que centra a busca. */}
      <div className="barra-global-busca">
        {naBusca ? null : (
          <Dica texto="Buscar em tudo" textoEhONome lado="baixo" atravessavel {...(telaTemBusca ? {} : { atalho: "/" })}>
            <Link
              href="/buscar"
              onNavigate={() => marcarSeMuda("/buscar")}
              className="barra-global-pilula flutua"
              aria-label="Buscar em tudo"
              aria-keyshortcuts={telaTemBusca ? undefined : "/"}
            >
              <Icone de={Search} tamanho="xs" />
              <PendenciaDoLink className="app-sm hidden min-w-0 flex-1 truncate md:block">Buscar</PendenciaDoLink>
              {telaTemBusca ? null : (
                <kbd className="barra-global-tecla app-xs hidden lg:inline-flex" aria-hidden="true">
                  /
                </kbd>
              )}
            </Link>
          </Dica>
        )}
      </div>

      <nav className="barra-global-pessoa" aria-label="Minhas pendências">
        {/* Antes da hidratação, nada derivado de "hoje": só o rótulo, sem número em lugar nenhum. */}
        {/* A Dica abre à esquerda, no vão entre a busca e as pendências: embaixo, cobriria as ações do cabeçalho da tela. */}
        <ItemDaBarra
          href={MINHAS_TAREFAS_HREF}
          icone={ListTodo}
          rotulo="Minhas Tarefas"
          ladoDaDica="esquerda"
          contagem={hidratado ? (vencidas ?? 0) : 0}
          {...(hidratado && abertas !== undefined && vencidas !== undefined
            ? {
                oQueConta: plural(vencidas, "vencida", "vencidas"),
                detalhe: detalheDeMinhasTarefas(abertas, vencidas),
              }
            : {})}
          {...(hidratado && vencidas !== undefined && vencidas > 0 ? { tom: "erro" as const } : {})}
        />
        {/*
          O sino: o nome (com o que o número conta) é o rótulo, e a Dica é uma
          linha só, sem detalhe ("88 avisos esperando por você" repetia o nome).
          Não há lado livre (Minhas Tarefas à esquerda, a conta à direita, as
          ações do cabeçalho embaixo): ela deixa o ponteiro passar.
        */}
        <ItemDaBarra
          href="/notificacoes"
          icone={Bell}
          rotulo="Notificações"
          soIcone
          contagem={hidratado ? notificacoes.total : 0}
          {...(hidratado ? { oQueConta: plural(notificacoes.total, "aviso", "avisos") } : {})}
        />
        {/* Avatar e nome, e nada mais: o Papel e a Disponibilidade vivem em /minha-conta. Sem balão (WP2). */}
        <ActionMenu
          // Sem Membro na sessão, "Sua conta" (era "Escolher Membro", do tempo da sessão simulada).
          label={member?.displayName ?? "Sua conta"}
          trigger={
            <span className="grid place-items-center" style={{ width: "var(--controle-h-sm)", height: "var(--controle-h-sm)" }}>
              <ActorAvatar
                kind="member"
                name={member?.displayName ?? "?"}
                size="grande"
                {...(member?.photoFileId ? { photoFileId: member.photoFileId } : {})}
              />
            </span>
          }
          items={[
            { label: "Minha conta", onSelect: () => navegar("/minha-conta") },
            { label: "Sair", onSelect: () => sair() },
          ]}
        />
      </nav>
    </header>
  );
}

/**
 * Um item da barra: ícone, rótulo, e a contagem — que só existe quando é
 * maior que zero e surge quando muda de número (o `key` remonta a peça).
 *
 * O rótulo está SEMPRE na árvore de acessibilidade: visível em `lg+`, e
 * abaixo disso num `sr-only` gêmeo (um `display: none` sairia do nome do
 * link, que ficaria só com o detalhe). Quando o rótulo está escondido a peça
 * vira só-ícone também na geometria: `data-so-icone="abaixo-lg"` é o mesmo
 * ajuste de `"true"`, só que sob a largura (estilos/controles.css).
 *
 * WP2: o número é desenho (`aria-hidden`); o leitor de tela ouve o que ele
 * conta no próprio nome ("Minhas Tarefas, 86 vencidas"), e a Dica explica.
 * Ativo só na própria tela e no recorte dela: a página cheia de uma Tarefa não
 * é "Minhas Tarefas", nem o recorte "Todas que eu vejo". A Dica deixa o
 * ponteiro passar (as ações do cabeçalho moram embaixo).
 */
function ItemDaBarra({
  href,
  icone,
  rotulo,
  contagem,
  oQueConta,
  detalhe,
  soIcone = false,
  ladoDaDica = "baixo",
  tom,
}: {
  readonly href: string;
  readonly icone: LucideIcon;
  readonly rotulo: string;
  readonly contagem: number;
  /** A contagem dita em palavras ("86 vencidas"), no nome do link quando há número. Só depois da hidratação. */
  readonly oQueConta?: string;
  /** O que a contagem quer dizer, por extenso: a segunda linha da Dica e a descrição. Só depois da hidratação. */
  readonly detalhe?: string;
  readonly soIcone?: boolean;
  /** Onde a Dica abre: "baixo" (o padrão, alinhada pelo fim) ou "esquerda", no vão da barra. */
  readonly ladoDaDica?: "baixo" | "esquerda";
  readonly tom?: "erro";
}) {
  const pathname = usePathname();
  const busca = useSearchParams();
  const ativo = ehAPaginaDoItem(href, pathname, busca);
  return (
    <Dica texto={rotulo} textoEhONome lado={ladoDaDica} alinhar={ladoDaDica === "baixo" ? "fim" : "centro"} atravessavel {...(detalhe ? { detalhe } : {})}>
      <Link
        href={href}
        onNavigate={() => marcarSeMuda(href)}
        className="barra-global-item alvo-toque"
        data-so-icone={soIcone ? "true" : "abaixo-lg"}
        aria-current={ativo ? "page" : undefined}
      >
        <Icone de={icone} tamanho="xs" />
        <PendenciaDoLink className={soIcone ? "sr-only" : "app-sm hidden whitespace-nowrap lg:inline"}>{rotulo}</PendenciaDoLink>
        {soIcone ? null : <span className="sr-only lg:hidden">{rotulo}</span>}
        {contagem > 0 ? (
          <span key={contagem} aria-hidden="true" className="barra-global-contagem surgir-rapido app-xs app-numero" data-tom={tom}>
            {/* Fechamento · Frente D5 (U-064): o selo em pt-BR ("1.234"), como o nome do link. */}
            {formatarNumero(contagem)}
          </span>
        ) : null}
        {/* O que o número conta segue o rótulo no nome, depois de uma vírgula: o nome nunca começa por pontuação. */}
        {contagem > 0 && oQueConta ? <span className="sr-only">{`, ${oQueConta}`}</span> : null}
      </Link>
    </Dica>
  );
}
