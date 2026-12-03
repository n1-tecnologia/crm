"use client";

/**
 * O RESUMO DO INÍCIO (2026-09-24: "conforme for rolando, a tela muda e vira
 * uma tela de informações e acesso rápido: minhas tarefas, tasks atuais se
 * tiver, quantas estão em atraso e afins, leads a serem atendidos, se há
 * novas mensagens e um menu de estatística daquele user na semana, mês e
 * afins"). Vem depois do palco e sobe por cima dele, que fica preso no topo
 * enquanto o robô sai (`saida-do-palco.ts`).
 *
 * Só LÊ e LEVA — não altera nada nem inventa conceito (PRD I.1). Cada número
 * vem de UMA derivação que outra tela também usa, para os números nunca
 * discordarem:
 *  - Tarefas abertas, Vencidas e Para hoje: o digesto do servidor
 *    (`useDigestoDoMembro`, 18-17), que calcula com as mesmas funções do domínio
 *    (`tarefasAbertasDoMembro` e os recortes de Minhas Tarefas) — cada atalho
 *    leva ao recorte com o MESMO número. "Para hoje" é a aba "Hoje" de Minhas
 *    Tarefas (WP4, trabalho-28: o que vence hoje, com ou sem hora). A fila
 *    "Suas Tarefas" vem das 50 primeiras abertas dele (`filaDoInicio`); o total
 *    é exato.
 *  - Leads a atender: `GET /crm/inicio/leads-a-atender` (`useLeadsAAtender`) —
 *    Contatos de que sou Proprietário com a Qualificação "Lead" (lead é
 *    Qualificação, não entidade: DO-CON-05) ainda sem contato ou esperando
 *    resposta nossa. As Qualificações "Lead" saem do Catálogo, no store.
 *  - Mensagens novas: `GET /conversas?naoLidas=true&atribuidoId=<eu>` — a mesma
 *    "não lida" da Caixa de Entrada, nas Conversas atribuídas a mim
 *    (`mensagensNovasDasConversas` soma as linhas e diz quando são parciais).
 *  - Estatísticas: `estatisticasComConcluidas` — o que EU fiz no período, contra o
 *    período anterior do mesmo tamanho, no fuso do Espaço de Trabalho. As Tarefas
 *    concluídas chegam de `GET /tarefas/estatisticas` (`useConcluidasDoPeriodo`).
 * Desde o 15-23 nada do CRM sai do store: o Início abre sem Contatos, Negócios
 * e Conversas do modelo antigo (3.4.7, UCR-07).
 * "Vencida", nunca "em atraso" (GLOSSÁRIO). Nada de contagem do que a pessoa
 * não vê (B103). Sem lanterna nos cartões: luz que segue o cursor é só a do
 * palco, atrás do robô.
 *
 * Os números só existem depois da hidratação — a casca já garante (o miolo
 * da tela só monta hidratado) e, nas Tarefas, depois do digesto: até lá os
 * atalhos e a fila mostram só a forma, nunca um 0 inventado. O "agora" é o
 * relógio da tela (`useAgoraDaTela`, Terceira passada · P3-2): o mesmo instante
 * da barra global, das notificações e do robô, que vira com o minuto, com a
 * volta à aba e com o foco da janela. Antes este bloco tinha o relógio próprio,
 * e numa aba aberta de um dia para o outro o card Vencidas já estava no dia
 * novo com o selo da barra e o sino ainda no anterior.
 *
 * Segunda passada (U-016, U-077): o que vem da api tem três estados, e só a
 * leitura boa vira número. Antes, a falha de `GET /conversas` virava "0
 * Mensagens novas · nada novo nas suas Conversas" (`data?.itens ?? []`), e a dos
 * Leads e das estatísticas, zeros: a pessoa concluía que não tinha nada para
 * responder quando a tela não tinha conseguido ler. Agora a falha diz "Não
 * consegui ler agora" com "Tentar de novo" (no atalho, no bloco e nas métricas
 * do CRM), a primeira leitura diz "Carregando…", e "Nenhuma Mensagem nova." só
 * aparece com a leitura boa. E o gráfico sem nada no período diz isso em
 * palavras: sete trilhos iguais pareciam sete barras cheias.
 */

import Link from "next/link";
import { useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { useSWRConfig } from "swr";
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  CircleAlert,
  ListTodo,
  MessageSquare,
  Minus,
  TrendingDown,
  TrendingUp,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { useConcluidasDoPeriodo, useDigestoDoMembro } from "@/dados/tarefas/digesto";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import { LIMITE_DE_LEADS, type LeadAAtenderDoCrm } from "@n1/dominio/crm/inicio";
import { isOverdue, statusDefinition } from "@n1/dominio/derive";
import type { DigestoDoMembro } from "@n1/dominio/digesto-do-membro";
import {
  METRICAS_DO_RESUMO,
  estatisticasComConcluidas,
  janelaDoResumo,
  janelasDeConsultaDoCrm,
  juntarEstatisticasDoCrm,
  mensagensNovasDasConversas,
  qualificacoesDeLead,
  type MensagensNovasDoMembro,
  type MetricaDoResumo,
  type PeriodoDoResumo,
} from "@n1/dominio/derive-resumo";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import { useConversas } from "@/dados/crm/conversas";
import { useEstatisticasDoCrm, useLeadsAAtender } from "@/dados/crm/inicio";
import { reduzido } from "@/design/movimento";
import { AvatarDoContato } from "@/features/crm/avatar-do-contato";
import { ICONE_DE_OBJETO, Selo, SeloDaTarefa } from "@/features/estrutura/icone-de-tipo";
import { Colunas } from "@/features/paineis/graficos";
import { marcarSeMuda } from "@/features/shell/navegacao";
import { relogio } from "@n1/dominio/relogio";
import { Button, ConditionMarker, EmptyState, Icone, Pilula, Segmentos, TextoTruncado, formatarNumero, useAgoraDaTela, type Segmento } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";
import { filaDoInicio } from "./fila-do-inicio";

/**
 * U-016 — o estado de uma leitura da api: "ok" (a resposta chegou: o número vale,
 * zero inclusive), "carregando" (a primeira resposta ainda não chegou) ou
 * "falhou" (sem resposta boa para mostrar). Só "ok" escreve número ou vazio.
 */
type Leitura = "ok" | "carregando" | "falhou";

/** A frase da leitura que falhou, a mesma no atalho, no bloco e nas métricas. */
const NAO_CONSEGUI_LER = "Não consegui ler agora";
/** As chaves SWR do Início que o "Tentar de novo" relê (os prefixos de `dados/crm/inicio.ts`). */
const CHAVE_DOS_LEADS = "/crm/inicio/leads-a-atender";
const CHAVE_DAS_ESTATISTICAS = "/crm/inicio/estatisticas";

/** As métricas que vêm do CRM (a api); "Tarefas concluídas" vem do servidor das Tarefas (`GET /tarefas/estatisticas`). */
const METRICAS_DO_CRM: ReadonlySet<MetricaDoResumo> = new Set<MetricaDoResumo>(["mensagensEnviadas", "conversasResolvidas", "negociosGanhos"]);

/**
 * U-077 — o gráfico sem nada no período: em palavras, no lugar de sete trilhos
 * iguais. "Nenhuma Tarefa concluída nos últimos 7 dias."
 */
const NADA_NO_PERIODO: Record<MetricaDoResumo, string> = {
  tarefasConcluidas: "Nenhuma Tarefa concluída",
  mensagensEnviadas: "Nenhuma Mensagem enviada",
  conversasResolvidas: "Nenhuma Conversa resolvida",
  negociosGanhos: "Nenhum Negócio ganho",
};
const NO_PERIODO: Record<PeriodoDoResumo, string> = {
  semana: "nos últimos 7 dias",
  mes: "nos últimos 30 dias",
  trimestre: "nas últimas 13 semanas",
  ano: "nos últimos 12 meses",
};
export function fraseDoGraficoVazio(metrica: MetricaDoResumo, periodo: PeriodoDoResumo): string {
  return `${NADA_NO_PERIODO[metrica]} ${NO_PERIODO[periodo]}.`;
}

/** U-016 — a leitura de uma lista do SWR: com dados é "ok" (mesmo que a releitura tenha falhado depois); sem, o erro decide. */
function leituraDe(resposta: { readonly data: unknown; readonly error: unknown }): Leitura {
  if (resposta.data !== undefined) return "ok";
  return resposta.error !== undefined ? "falhou" : "carregando";
}

/** O vazio de quem não conseguiu ler: a frase e o "Tentar de novo", nunca o "nenhum" de quem leu. */
function FalhaDaLeitura({ titulo, aoTentar }: { readonly titulo: string; readonly aoTentar: () => void }) {
  return (
    <EmptyState
      compact
      title={titulo}
      hint="A tela não conseguiu falar com o servidor. Nada foi perdido."
      action={
        <Button size="sm" onClick={aoTentar}>
          Tentar de novo
        </Button>
      }
    />
  );
}

/** O título do resumo: o atalho do palco (e o robô flutuante que some) levam o foco a ele. */
export const ID_DO_TITULO_DO_RESUMO = "inicio-resumo-titulo";
const ID_DO_TITULO = ID_DO_TITULO_DO_RESUMO;
/** A seção dos Leads: o atalho "Leads a atender" rola até ela. */
const ID_DOS_LEADS = "inicio-leads";
/** Quantas linhas cada bloco mostra antes de "Mostrando n de m" (PADROES §15). */
const POR_BLOCO = 5;

/** Rola o corpo do Início até um alvo e leva o foco a ele — sem rolar duas vezes. */
function irPara(origem: HTMLElement, alvo: HTMLElement | null, topo?: number) {
  const corpo = origem.closest<HTMLElement>(".corpo-de-tela");
  if (!corpo || !alvo) return;
  const destino = topo ?? corpo.scrollTop + alvo.getBoundingClientRect().top - corpo.getBoundingClientRect().top;
  alvo.focus({ preventScroll: true });
  corpo.scrollTo({ top: destino, behavior: reduzido() ? "auto" : "smooth" });
}

/**
 * O ATALHO DO PALCO para o resumo: no alto à direita do palco, espelhando a
 * saudação. Rolar também leva — este é o caminho do teclado e de quem não
 * sabe que a tela rola. Some com os outros controles do palco na saída.
 */
export function AtalhoDoResumo() {
  const ir = (evento: MouseEvent<HTMLButtonElement>) => {
    // Até a altura DO PALCO (a do corpo, ou a mínima dele): onde o resumo começa.
    const palco = evento.currentTarget.closest<HTMLElement>(".inicio-capa");
    irPara(evento.currentTarget, document.getElementById(ID_DO_TITULO), palco?.offsetHeight);
  };
  return (
    <button type="button" className="app-sm inicio-atalho-resumo" onClick={ir}>
      Seu resumo
      <Icone de={ChevronDown} tamanho="xs" />
    </button>
  );
}

export function ResumoDoInicio() {
  const { memberId } = useSession();
  const state = useData((dados) => dados);
  const fmt = useFormat();
  // Terceira passada · P3-2 (r2-trabalho-1-1-01): o relógio da tela, o mesmo da barra global e do robô.
  const agora = useAgoraDaTela();
  const fuso = state.workspace.locale.timezone;

  // As Tarefas do Membro em todas as Listas vêm do digesto do servidor (18-17); `undefined` até ele chegar. O relógio da
  // tela vai junto: sem o servidor (o modo inteiro) o digesto conta no mesmo instante do resto do Início.
  const digesto = useDigestoDoMembro(agora);
  // O CRM vem das rotas (15-23): as Qualificações "Lead" são do Catálogo (store), os Leads são do servidor.
  const lidos = useLeadsAAtender(qualificacoesDeLead(state));
  const { leads } = lidos;
  const mensagens = useConversas({ naoLidas: true, atribuidoId: memberId, limite: LIMITES_CRM.paginaMaxima });
  const novas = mensagensNovasDasConversas(mensagens.data?.itens ?? [], mensagens.data?.total ?? 0);
  // U-016: o número só vale com a leitura boa; a falha diz isso e tenta de novo (no cache desta tela).
  const leituraDosLeads: Leitura = lidos.erro ? "falhou" : lidos.carregando ? "carregando" : "ok";
  const leituraDasMensagens = leituraDe(mensagens);
  const { mutate: revalidar } = useSWRConfig();
  const relerLeads = () => void revalidar((chave) => typeof chave === "string" && chave.startsWith(CHAVE_DOS_LEADS));
  const relerMensagens = () => void mensagens.mutate();

  const semContato = leads.filter((lead) => lead.motivo === "semContato").length;
  // A vencida mais antiga, pelo DIA do vencimento no fuso do Espaço de Trabalho, já escolhida pelo digesto.
  const vencidaMaisAntiga = digesto?.vencidaMaisAntiga;
  // "venceu há 9 horas" para um instante; um dia civil não é um instante (à
  // meia-noite UTC daria "anteontem" para ontem): "venceu em 23/09/2026".
  const venceu = vencidaMaisAntiga
    ? vencidaMaisAntiga.form === "civilDay"
      ? `em ${fmt.civilDate(vencidaMaisAntiga.value)}`
      : fmt.relative(vencidaMaisAntiga.value, agora.getTime())
    : null;
  // "Para hoje" é a aba "Hoje" de Minhas Tarefas: o número e a agenda vêm do digesto (o recorte `hoje`, 18-17). O
  // detalhe fala da agenda com hora (o próximo horário, ou quantos já passaram) e, sem ela, do dia inteiro.
  const agendaDeHoje = digesto?.hoje ?? [];
  const comHora = agendaDeHoje.filter((task) => task.dueDate?.form === "instant");
  const proximaDeHoje = comHora.find((task) => !isOverdue(state, task, agora));
  const jaPassaram = comHora.filter((task) => isOverdue(state, task, agora)).length;
  const abertas = digesto?.abertas.total;
  const vencidas = digesto?.contagens.vencidas;
  const paraHoje = digesto?.contagens.hoje;
  const horaDe = (instante: string) => new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: fuso }).format(new Date(instante));
  const dataDeHoje = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: fuso }).format(agora);
  const hoje = dataDeHoje.charAt(0).toLocaleUpperCase("pt-BR") + dataDeHoje.slice(1);

  const atalhos: readonly DadosDoAtalho[] = [
    {
      chave: "abertas",
      // O recorte "Abertas" de Minhas Tarefas: o MESMO número deste atalho.
      href: "/estrutura/tarefas?recorte=abertas",
      icone: ListTodo,
      cor: "var(--acento)",
      lavado: "var(--acento-lavado)",
      rotulo: abertas === 1 ? "Tarefa aberta" : "Tarefas abertas",
      ...(abertas !== undefined ? { valor: abertas } : {}),
      // As de categoria "em andamento" que não venceram (as vencidas ficam em Vencidas).
      detalhe: !digesto ? "" : digesto.grupos.emAndamento > 0 ? `${fmt.number(digesto.grupos.emAndamento)} em andamento` : "nenhuma em andamento",
    },
    {
      chave: "vencidas",
      href: "/estrutura/tarefas?recorte=vencidas",
      icone: CircleAlert,
      cor: vencidas !== undefined && vencidas > 0 ? "var(--erro)" : "var(--texto-3)",
      lavado: vencidas !== undefined && vencidas > 0 ? "var(--erro-lavado)" : "var(--neutro-lavado)",
      rotulo: vencidas === 1 ? "Vencida" : "Vencidas",
      ...(vencidas !== undefined ? { valor: vencidas } : {}),
      detalhe: !digesto ? "" : venceu ? (vencidas === 1 ? `venceu ${venceu}` : `a mais antiga venceu ${venceu}`) : "nada vencido",
      alarme: vencidas !== undefined && vencidas > 0,
    },
    {
      chave: "hoje",
      href: "/estrutura/tarefas?recorte=hoje",
      icone: CalendarClock,
      cor: "var(--aviso)",
      lavado: "var(--aviso-lavado)",
      rotulo: "Para hoje",
      ...(paraHoje !== undefined ? { valor: paraHoje } : {}),
      // O detalhe fala do MESMO conjunto do número: o que vence hoje, com hora ou no dia inteiro.
      detalhe: !digesto
        ? ""
        : proximaDeHoje && proximaDeHoje.dueDate
          ? `próxima às ${horaDe(proximaDeHoje.dueDate.value)}`
          : jaPassaram > 0
            ? `${fmt.number(jaPassaram)} já ${jaPassaram === 1 ? "passou" : "passaram"}`
            : paraHoje !== undefined && paraHoje > 0
              ? "sem hora marcada"
              : "nada vence hoje",
    },
    {
      chave: "leads",
      href: `#${ID_DOS_LEADS}`,
      noResumo: true,
      icone: UserRound,
      cor: "var(--sucesso)",
      lavado: "var(--sucesso-lavado)",
      rotulo: "Leads a atender",
      valor: leads.length,
      leitura: leituraDosLeads,
      tentarDeNovo: relerLeads,
      detalhe:
        leads.length === 0
          ? "nenhum esperando"
          : leads.length >= LIMITE_DE_LEADS
            ? `os ${fmt.number(LIMITE_DE_LEADS)} que esperam há mais tempo`
            : semContato === leads.length
              ? "sem contato ainda"
              : `${fmt.number(leads.length - semContato)} esperando resposta`,
    },
    {
      chave: "mensagens",
      href: "/crm/caixa-de-entrada?escopo=minhas",
      icone: MessageSquare,
      cor: "var(--info)",
      lavado: "var(--info-lavado)",
      rotulo: novas.naoLidas === 1 ? "Mensagem nova" : "Mensagens novas",
      valor: novas.naoLidas,
      leitura: leituraDasMensagens,
      tentarDeNovo: relerMensagens,
      // Passando do que a api devolveu de uma vez, o número é das Conversas lidas e o detalhe diz isso.
      detalhe:
        novas.conversas === 0
          ? "nada novo nas suas Conversas"
          : novas.parcial
            ? `nas primeiras ${fmt.number(novas.linhas.length)} de ${fmt.number(novas.conversas)} Conversas`
            : `em ${fmt.number(novas.conversas)} ${novas.conversas === 1 ? "Conversa" : "Conversas"}`,
    },
  ];

  return (
    <section id="inicio-resumo" className="inicio-resumo" aria-labelledby={ID_DO_TITULO}>
      <header className="inicio-resumo-cabeca">
        {/* Focável por código: o atalho do palco leva o foco até aqui. */}
        <h2 id={ID_DO_TITULO} className="ed-titulo" tabIndex={-1}>
          Seu resumo
        </h2>
        <p className="app-meta">
          <span className="inicio-resumo-data">{hoje}</span> · atualizado às {relogio(agora, fuso).hora}
        </p>
      </header>

      {/* A GRADE DO RESUMO: três faixas no mesmo molde de colunas (o CSS de
          `.inicio-resumo-grade`) — cada bloco embaixo dos atalhos dele. */}
      <div className="inicio-resumo-grade">
        <ul className="inicio-resumo-atalhos" aria-label="Acesso rápido">
          {atalhos.map((atalho) => (
            <Atalho key={atalho.chave} dados={atalho} fmtNumero={fmt.number} />
          ))}
        </ul>

        <div className="inicio-resumo-blocos">
          <BlocoDeTarefas state={state} digesto={digesto} agora={agora} />
          <BlocoDeLeads leads={leads} agora={agora} leitura={leituraDosLeads} aoTentar={relerLeads} />
          <BlocoDeMensagens novas={novas} agora={agora} leitura={leituraDasMensagens} aoTentar={relerMensagens} />
        </div>

        <Estatisticas state={state} agora={agora} />
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────── acesso rápido */

type DadosDoAtalho = {
  readonly chave: string;
  readonly href: string;
  /** O alvo é um bloco do próprio resumo (rola até ele, sem trocar o endereço). */
  readonly noResumo?: boolean;
  readonly icone: LucideIcon;
  readonly cor: string;
  readonly lavado: string;
  readonly rotulo: string;
  /** Sem `valor` (e sem `leitura`) o atalho espera a resposta do servidor: só a forma, nunca um 0 inventado. */
  readonly valor?: number;
  readonly detalhe: string;
  readonly alarme?: boolean;
  /** U-016: o número vem da api; sem a leitura boa, o atalho não o escreve. Sem isto, é do store (sempre "ok"). */
  readonly leitura?: Leitura;
  readonly tentarDeNovo?: () => void;
};

/**
 * Um ATALHO: o número, o que ele conta e uma linha de contexto — um link
 * para onde a leitura continua. Zero fica recolhido (`data-atenuado`) e o
 * número em `--texto-4`; um alarme (Vencidas) recolore o ícone e a linha, e
 * diz em texto — a cor nunca é o único sinal.
 *
 * U-016: o número da api só aparece com a leitura boa. Carregando, o atalho
 * diz "Carregando…" no lugar do número (nunca um zero); sem leitura, deixa de
 * ser link e diz "Não consegui ler agora" com "Tentar de novo".
 */
function Atalho({ dados, fmtNumero }: { readonly dados: DadosDoAtalho; readonly fmtNumero: (n: number) => string }) {
  const leitura = dados.leitura ?? "ok";
  if (leitura === "falhou") {
    return (
      <li>
        <div className="item-solto inicio-atalho" data-bloco="true" data-estatico="true" data-falhou="true">
          <span className="inicio-atalho-topo">
            <span aria-hidden="true" className="inicio-atalho-icone" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
              <Icone de={dados.icone} tamanho="md" />
            </span>
          </span>
          <span className="app-base truncate" style={{ color: "var(--texto-1)" }}>
            {dados.rotulo}
          </span>
          <span className="app-meta flex min-w-0 items-center gap-1" style={{ color: "var(--aviso)" }}>
            <Icone de={CircleAlert} tamanho="xs" />
            <span className="truncate">{NAO_CONSEGUI_LER}</span>
          </span>
          {dados.tentarDeNovo ? (
            <Button size="sm" variant="ghost" onClick={dados.tentarDeNovo}>
              Tentar de novo
            </Button>
          ) : null}
        </div>
      </li>
    );
  }
  const carregando = leitura === "carregando";
  const zero = dados.valor === 0 || carregando;
  const conteudo = (
    <>
      <span className="inicio-atalho-topo">
        <span aria-hidden="true" className="inicio-atalho-icone" style={{ background: dados.lavado, color: dados.cor }}>
          <Icone de={dados.icone} tamanho="md" />
        </span>
        <Icone de={ArrowRight} tamanho="xs" style={{ color: "var(--texto-4)" }} />
      </span>
      {dados.valor === undefined && !carregando ? (
        <span aria-hidden="true" className="esqueleto block" style={{ width: "2.5rem", height: "1.75rem" }} />
      ) : (
        <span className="ed-titulo app-numero" style={{ color: zero ? "var(--texto-4)" : "var(--texto)" }}>
          {carregando || dados.valor === undefined ? <span aria-hidden="true">…</span> : fmtNumero(dados.valor)}
        </span>
      )}
      <span className="app-base truncate" style={{ color: "var(--texto-1)" }}>
        {dados.rotulo}
      </span>
      <span className="app-meta flex min-w-0 items-center gap-1" style={dados.alarme ? { color: "var(--erro)" } : undefined}>
        {dados.alarme ? <Icone de={CircleAlert} tamanho="xs" /> : null}
        <span className="truncate">{carregando ? "Carregando…" : dados.detalhe}</span>
      </span>
    </>
  );
  return (
    <li>
      {dados.noResumo ? (
        <a
          href={dados.href}
          className="item-solto inicio-atalho"
          data-atenuado={zero ? "true" : undefined}
          onClick={(evento) => {
            // Um bloco do próprio resumo: rola até ele e leva o foco ao título,
            // sem pôr o "#" no endereço (o Início não tem estado na URL).
            evento.preventDefault();
            const secao = document.getElementById(dados.href.slice(1));
            irPara(evento.currentTarget, secao?.querySelector<HTMLElement>("h3") ?? null);
          }}
        >
          {conteudo}
        </a>
      ) : (
        <Link
          href={dados.href}
          onNavigate={() => marcarSeMuda(dados.href)}
          className="item-solto inicio-atalho"
          data-atenuado={zero ? "true" : undefined}
        >
          {conteudo}
        </Link>
      )}
    </li>
  );
}

/* ─────────────────────────────────────────────────── os blocos */

/**
 * O cabeçalho de um bloco: a régua de seção do sistema (rótulo em caixa, a
 * contagem, o hairline), mas com um TÍTULO de verdade (`h3`) — a régua não é
 * cabeçalho, e o resumo se navega por eles.
 */
function CabecaDoBloco({
  id,
  titulo,
  contagem,
  acao,
}: {
  readonly id: string;
  readonly titulo: string;
  readonly contagem?: number;
  readonly acao?: ReactNode;
}) {
  return (
    <div className="inicio-bloco-cabeca">
      <h3 id={id} className="app-coluna" tabIndex={-1}>
        {titulo}
      </h3>
      {/* Fechamento · Frente D5 (U-064): o número em pt-BR ("1.234"). */}
      {contagem !== undefined ? <span className="app-meta app-numero">{formatarNumero(contagem)}</span> : null}
      <span className="inicio-bloco-linha" aria-hidden="true" />
      {acao}
    </div>
  );
}

/**
 * "Ver tudo" de um bloco: o destino, com a seta. Numa coluna estreita o CSS
 * deixa só a seta à vista (o nome continua no leitor de tela e na dica).
 */
function AcaoDoBloco({ href, rotulo }: { readonly href: string; readonly rotulo: string }) {
  return (
    <Link href={href} onNavigate={() => marcarSeMuda(href)} className="app-sm inicio-bloco-acao" title={rotulo}>
      <span className="inicio-bloco-acao-rotulo">{rotulo}</span>
      <Icone de={ArrowRight} tamanho="xs" />
    </Link>
  );
}

/** O que foi cortado, dito (PADROES §15): "Mostrando 5 de 8." e o caminho para o resto. */
function Corte({
  mostrando,
  total,
  href,
  rotulo = "Ver todas",
}: {
  readonly mostrando: number;
  readonly total: number;
  readonly href: string;
  /** "Ver todas" (Tarefas, Conversas) ou "Ver todos" (Contatos). */
  readonly rotulo?: string;
}) {
  if (total <= mostrando) return null;
  return (
    <p className="app-meta app-numero inicio-corte">
      {`Mostrando ${formatarNumero(mostrando)} de ${formatarNumero(total)}.`}{" "}
      <Link href={href} onNavigate={() => marcarSeMuda(href)} className="inicio-bloco-acao">
        {rotulo}
        <Icone de={ArrowRight} tamanho="xs" />
      </Link>
    </p>
  );
}

/** O recorte "Abertas" de Minhas Tarefas: o mesmo número do bloco. */
const ABERTAS = "/estrutura/tarefas?recorte=abertas";

/**
 * As TAREFAS abertas da pessoa numa lista só, da mais urgente à mais folgada
 * — a ordem de `gruposDeTarefas` (cada uma num grupo só): as Vencidas (com o
 * marcador), as Em andamento (as "tasks atuais" do pedido: categoria
 * `em andamento`), as dos próximos 7 dias e o resto, cada grupo pelo
 * vencimento. Sem réguas de grupo desde 2026-09-25 ("gostaria de mais
 * alinhamento nos itens"): um subtítulo empurrava a primeira linha para baixo
 * das linhas dos Leads e das Mensagens ao lado; agora as três listas começam
 * na mesma altura e as linhas batem. Quem diz o grupo é a própria linha — o
 * marcador Vencida ou a Pílula do Status — e os atalhos de cima contam.
 *
 * As linhas saem das 50 primeiras abertas do digesto (`filaDoInicio`) e o
 * número da seção é o total exato dele. Até o digesto chegar, só a forma.
 */
function BlocoDeTarefas({ state, digesto, agora }: { readonly state: DataState; readonly digesto: DigestoDoMembro | undefined; readonly agora: Date }) {
  const fila = digesto ? filaDoInicio(state, digesto.abertas.itens, agora) : [];
  const total = digesto?.abertas.total ?? 0;

  return (
    <section aria-labelledby="inicio-tarefas-titulo" className="inicio-bloco-tarefas min-w-0">
      <CabecaDoBloco
        id="inicio-tarefas-titulo"
        titulo="Suas Tarefas"
        {...(digesto ? { contagem: total } : {})}
        acao={<AcaoDoBloco href={ABERTAS} rotulo="Minhas Tarefas" />}
      />
      {!digesto ? (
        <div role="status" aria-label="Carregando as Tarefas" className="pilha-solta">
          {[0, 1, 2].map((k) => (
            <span key={k} aria-hidden="true" className="esqueleto block" style={{ width: "100%", height: "var(--linha-altura)", "--i": k } as CSSProperties} />
          ))}
        </div>
      ) : total === 0 ? (
        <EmptyState compact title="Nenhuma Tarefa aberta com você." hint="As Tarefas atribuídas a você aparecem aqui." />
      ) : (
        <>
          <ul className="pilha-solta">
            {fila.slice(0, POR_BLOCO).map(({ task, vencida }) => (
              <LinhaDeTarefa key={task.id} state={state} task={task} vencida={vencida} />
            ))}
          </ul>
          <Corte mostrando={Math.min(POR_BLOCO, fila.length)} total={total} href={ABERTAS} />
        </>
      )}
    </section>
  );
}

function LinhaDeTarefa({ state, task, vencida }: { readonly state: DataState; readonly task: Task; readonly vencida: boolean }) {
  const fmt = useFormat();
  const lista = state.lists.find((list) => list.id === task.listId);
  const status = statusDefinition(state, task.listId, task.statusId);
  const href = `/estrutura/tarefas/${task.id}`;
  const meta = [task.readableId, lista?.name, task.dueDate ? `vence ${fmt.taskDate(task.dueDate)}` : "sem vencimento"]
    .filter((parte): parte is string => Boolean(parte))
    .join(" · ");
  return (
    <li>
      <Link href={href} onNavigate={() => marcarSeMuda(href)} className="item-solto py-3">
        <SeloDaTarefa state={state} task={task} {...(vencida ? { tom: "erro" as const } : {})} />
        <span className="min-w-0 flex-1">
          <TextoTruncado className="app-base text-[var(--texto)]">{task.title}</TextoTruncado>
          <TextoTruncado className="app-sm text-[var(--texto-3)]">{meta}</TextoTruncado>
        </span>
        {vencida ? (
          <ConditionMarker tone="danger">Vencida</ConditionMarker>
        ) : status ? (
          <Pilula cor={status.color} comPonto className="hidden shrink-0 @md:inline-flex">
            {status.name}
          </Pilula>
        ) : null}
      </Link>
    </li>
  );
}

/**
 * Os LEADS A ATENDER: sem contato ainda leva à ficha do Contato (para abrir a
 * conversa); esperando resposta leva direto à Conversa. A linha tem a mesma
 * anatomia das outras duas listas — a marca num quadrado do tamanho do Selo
 * (`.inicio-linha-marca`: o avatar é menor que o Selo, e o texto começaria em
 * outro lugar), o nome e uma linha de meta — e a espera é dita na meta, em
 * aviso ("Esperando resposta há 2 horas"), sem marcador à direita: numa coluna
 * de um quinto, ele espremia o nome.
 */
function BlocoDeLeads({
  leads,
  agora,
  leitura = "ok",
  aoTentar,
}: {
  readonly leads: readonly LeadAAtenderDoCrm[];
  readonly agora: Date;
  readonly leitura?: Leitura;
  readonly aoTentar?: () => void;
}) {
  const fmt = useFormat();
  return (
    <section id={ID_DOS_LEADS} aria-labelledby="inicio-leads-titulo" className="min-w-0">
      <CabecaDoBloco
        id="inicio-leads-titulo"
        titulo="Leads a atender"
        {...(leitura === "ok" ? { contagem: leads.length } : {})}
        acao={<AcaoDoBloco href="/crm/contatos" rotulo="Contatos" />}
      />
      {leitura === "falhou" ? (
        <FalhaDaLeitura titulo="Não consegui ler os Leads agora." aoTentar={() => aoTentar?.()} />
      ) : leitura === "carregando" ? (
        <p className="app-meta inicio-bloco-carregando">Carregando os Leads…</p>
      ) : leads.length === 0 ? (
        <EmptyState compact title="Nenhum Lead esperando por você." hint="Os Contatos seus com a Qualificação Lead aparecem aqui até serem atendidos." />
      ) : (
        <>
          <ul className="pilha-solta">
            {leads.slice(0, POR_BLOCO).map((lead) => {
              const aguardando = lead.motivo === "aguardandoResposta" && lead.conversaId !== null;
              const href = aguardando && lead.conversaId ? `/crm/caixa-de-entrada/${lead.conversaId}` : `/crm/contatos/${lead.contatoId}`;
              return (
                <li key={lead.contatoId}>
                  <Link href={href} onNavigate={() => marcarSeMuda(href)} className="item-solto py-3">
                    <span className="inicio-linha-marca">
                      <AvatarDoContato nome={lead.nome} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <TextoTruncado className="app-base text-[var(--texto)]">{lead.nome}</TextoTruncado>
                      <TextoTruncado className="app-sm" style={{ color: aguardando ? "var(--aviso)" : "var(--texto-3)" }}>
                        {aguardando
                          ? `Esperando resposta ${fmt.relative(lead.desde, agora.getTime())}`
                          : `Sem contato ${fmt.relative(lead.desde, agora.getTime())}`}
                      </TextoTruncado>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Corte mostrando={Math.min(POR_BLOCO, leads.length)} total={leads.length} href="/crm/contatos" rotulo="Ver todos" />
        </>
      )}
    </section>
  );
}

/**
 * As MENSAGENS NOVAS: as Conversas atribuídas a mim com Mensagem não lida, a
 * mais recente primeiro. Duas linhas, como as Tarefas e os Leads ao lado — o
 * nome com o "há 4 horas"; embaixo, quantas não lidas. O trecho da última
 * Mensagem saiu no 15-23: a lista de Conversas da api não o traz (a Caixa de
 * Entrada abre a Conversa para ler).
 */
function BlocoDeMensagens({
  novas,
  agora,
  leitura = "ok",
  aoTentar,
}: {
  readonly novas: MensagensNovasDoMembro;
  readonly agora: Date;
  readonly leitura?: Leitura;
  readonly aoTentar?: () => void;
}) {
  const fmt = useFormat();
  const caixa = "/crm/caixa-de-entrada?escopo=minhas";
  return (
    <section aria-labelledby="inicio-mensagens-titulo" className="min-w-0">
      <CabecaDoBloco
        id="inicio-mensagens-titulo"
        titulo="Mensagens novas"
        {...(leitura === "ok" ? { contagem: novas.naoLidas } : {})}
        acao={<AcaoDoBloco href={caixa} rotulo="Caixa de Entrada" />}
      />
      {leitura === "falhou" ? (
        <FalhaDaLeitura titulo="Não consegui ler as Mensagens agora." aoTentar={() => aoTentar?.()} />
      ) : leitura === "carregando" ? (
        <p className="app-meta inicio-bloco-carregando">Carregando as Mensagens…</p>
      ) : novas.linhas.length === 0 ? (
        <EmptyState compact title="Nenhuma Mensagem nova." hint="As Conversas atribuídas a você com Mensagem não lida aparecem aqui." />
      ) : (
        <>
          <ul className="pilha-solta">
            {novas.linhas.slice(0, POR_BLOCO).map(({ conversaId, contatoNome, naoLidas: n, ultimaAtividade }) => {
              const href = `/crm/caixa-de-entrada/${conversaId}`;
              return (
                <li key={conversaId}>
                  <Link href={href} onNavigate={() => marcarSeMuda(href)} className="item-solto py-3" data-destacado="true">
                    <Selo icone={ICONE_DE_OBJETO.conversa} cor="var(--info)" lavado="var(--info-lavado)" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <TextoTruncado className="app-base min-w-0 flex-1 text-[var(--texto)]">{contatoNome ?? "Contato não resolvido"}</TextoTruncado>
                        <span className="app-meta shrink-0">{fmt.relative(ultimaAtividade, agora.getTime())}</span>
                      </span>
                      <span className="app-sm block truncate text-[var(--texto-3)]">
                        <span className="app-numero text-[var(--info)]">{n === 1 ? "1 não lida" : `${fmt.number(n)} não lidas`}</span>
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Corte mostrando={Math.min(POR_BLOCO, novas.linhas.length)} total={novas.conversas} href={caixa} />
        </>
      )}
    </section>
  );
}

/* ─────────────────────────────────────────────────── as estatísticas */

const PERIODOS: readonly Segmento<PeriodoDoResumo>[] = [
  { valor: "semana", rotulo: "Semana" },
  { valor: "mes", rotulo: "Mês" },
  { valor: "trimestre", rotulo: "Trimestre" },
  { valor: "ano", rotulo: "Ano" },
];

/** A janela de cada período, em palavras — e o eixo: quantas colunas pulam rótulo. */
const JANELA: Record<
  PeriodoDoResumo,
  { readonly descricao: string; readonly comparacao: string; readonly anterior: string; readonly unidade: string; readonly rotulosACada: number }
> = {
  semana: { descricao: "Últimos 7 dias", comparacao: "comparados ao período anterior, de mesma duração", anterior: "no período anterior", unidade: "por dia", rotulosACada: 1 },
  mes: { descricao: "Últimos 30 dias", comparacao: "comparados ao período anterior, de mesma duração", anterior: "no período anterior", unidade: "por dia", rotulosACada: 5 },
  trimestre: { descricao: "Últimas 13 semanas", comparacao: "comparadas ao período anterior, de mesma duração", anterior: "no período anterior", unidade: "por semana", rotulosACada: 2 },
  ano: { descricao: "Últimos 12 meses", comparacao: "comparados ao período anterior, de mesma duração", anterior: "no período anterior", unidade: "por mês", rotulosACada: 1 },
};

// As cores por nome inteiro: a sentinela de tokens lê cada `var(--…)` literal. O artigo vai na frase da leitura que
// falhou (Fechamento · Frente D5, U-064: "Não consegui ler os Negócios ganhos agora.", com o substantivo do domínio em
// maiúscula, como "Não consegui ler as Mensagens agora." do bloco; antes o rótulo ia todo em minúscula).
const METRICA: Record<MetricaDoResumo, { readonly rotulo: string; readonly artigo: "as" | "os"; readonly cor: string }> = {
  tarefasConcluidas: { rotulo: "Tarefas concluídas", artigo: "as", cor: "var(--serie-1)" },
  mensagensEnviadas: { rotulo: "Mensagens enviadas", artigo: "as", cor: "var(--serie-2)" },
  conversasResolvidas: { rotulo: "Conversas resolvidas", artigo: "as", cor: "var(--serie-3)" },
  negociosGanhos: { rotulo: "Negócios ganhos", artigo: "os", cor: "var(--serie-4)" },
};

/**
 * As ESTATÍSTICAS da pessoa: o período (Semana, Mês, Trimestre, Ano — sempre
 * os últimos N, contra os N anteriores), quatro métricas do que ela FEZ e um
 * gráfico em colunas da métrica escolhida. Cada métrica é um botão que
 * escolhe o gráfico (`aria-pressed`); a primeira escolhida é a que mais tem
 * o que mostrar na semana. Trocar não anima além das colunas mudando de
 * altura.
 */
function Estatisticas({ state, agora }: { readonly state: DataState; readonly agora: Date }) {
  const fmt = useFormat();
  const fuso = state.workspace.locale.timezone;
  const [periodo, setPeriodo] = useState<PeriodoDoResumo>("semana");
  // Mensagens, Conversas resolvidas e Negócios ganhos vêm do servidor, por dia (15-23). Duas consultas: a janela
  // atual e a anterior, porque a api aceita 400 dias por pedido e o "ano" com o anterior passa de 700. As janelas
  // só mudam na virada do dia (chave estável do SWR); o relógio do minuto não pede nada de novo.
  const consultas = janelasDeConsultaDoCrm(janelaDoResumo(periodo, agora, fuso), fuso);
  const atual = useEstatisticasDoCrm(consultas.atual, fuso);
  const anterior = useEstatisticasDoCrm(consultas.anterior, fuso);
  const crm = juntarEstatisticasDoCrm(atual.estatisticas, anterior.estatisticas);
  const recusado = atual.erro !== undefined || anterior.erro !== undefined;
  // As Tarefas concluídas do Membro nas duas janelas vêm do servidor (18-17); até chegarem, a métrica não tem número.
  const concluidas = useConcluidasDoPeriodo(periodo, agora);
  const leitura = estatisticasComConcluidas(concluidas ?? [], fuso, periodo, agora, crm);
  // U-016: a métrica sem leitura boa não escreve zero: as do CRM esperam a api do CRM, as Tarefas concluídas esperam o servidor.
  const leituraDoCrm: Leitura = recusado ? "falhou" : atual.carregando || anterior.carregando ? "carregando" : "ok";
  const leituraDasTarefas: Leitura = concluidas === undefined ? "carregando" : "ok";
  const { mutate: revalidar } = useSWRConfig();
  const relerEstatisticas = () => void revalidar((chave) => typeof chave === "string" && chave.startsWith(CHAVE_DAS_ESTATISTICAS));
  const leituraDaFonte = (chave: MetricaDoResumo): Leitura => (METRICAS_DO_CRM.has(chave) ? leituraDoCrm : leituraDasTarefas);
  // Sem escolha da pessoa, abre a métrica que mais tem o que mostrar no período.
  const [escolhidaPelaPessoa, setMetrica] = useState<MetricaDoResumo | null>(null);
  const metrica =
    escolhidaPelaPessoa ??
    METRICAS_DO_RESUMO.reduce(
      (melhor, chave) => (leitura.metricas[chave].valor > leitura.metricas[melhor].valor ? chave : melhor),
      METRICAS_DO_RESUMO[0] ?? "tarefasConcluidas",
    );
  const janela = JANELA[periodo];
  const escolhida = leitura.metricas[metrica];

  return (
    <section aria-labelledby="inicio-estatisticas-titulo" className="min-w-0">
      <CabecaDoBloco
        id="inicio-estatisticas-titulo"
        titulo="Estatísticas"
        acao={<Segmentos rotulo="Período das estatísticas" opcoes={PERIODOS} valor={periodo} aoTrocar={setPeriodo} />}
      />
      <p className="app-meta inicio-estatisticas-janela">
        {janela.descricao}, {janela.comparacao}.
      </p>
      {recusado ? (
        <div className="inicio-estatisticas-janela flex flex-wrap items-center gap-2">
          <p role="status" className="app-meta" style={{ color: "var(--aviso)" }}>
            Não consegui ler as estatísticas do CRM agora: Mensagens enviadas, Conversas resolvidas e Negócios ganhos ficam sem número até a
            leitura voltar.
          </p>
          <Button size="sm" variant="ghost" onClick={relerEstatisticas}>
            Tentar de novo
          </Button>
        </div>
      ) : null}
      {/* O corpo no molde da grade: largo, o gráfico sob as Tarefas e as
          métricas 2×2 sob Leads e Mensagens; médio, as métricas nas metades
          e o gráfico embaixo, na largura toda. */}
      <div className="inicio-estatisticas-corpo">
        <ul className="inicio-metricas" aria-label="Métricas">
          {METRICAS_DO_RESUMO.map((chave) => {
            const leituraDaMetrica = leitura.metricas[chave];
            const lida = leituraDaFonte(chave);
            const diferenca = leituraDaMetrica.valor - leituraDaMetrica.anterior;
            const escolhidaAgora = chave === metrica;
            const IconeDaVariacao = diferenca > 0 ? TrendingUp : diferenca < 0 ? TrendingDown : Minus;
            const variacao = diferenca > 0 ? `+${fmt.number(diferenca)}` : diferenca < 0 ? `−${fmt.number(-diferenca)}` : "igual";
            const frase =
              diferenca === 0
                ? `o mesmo que ${janela.anterior}`
                : `${fmt.number(Math.abs(diferenca))} a ${diferenca > 0 ? "mais" : "menos"} que ${janela.anterior} (${fmt.number(leituraDaMetrica.anterior)})`;
            return (
              <li key={chave}>
                <button
                  type="button"
                  className="item-solto inicio-metrica"
                  aria-pressed={escolhidaAgora}
                  data-destacado={escolhidaAgora ? "true" : undefined}
                  data-atenuado={(leituraDaMetrica.valor === 0 || lida !== "ok") && !escolhidaAgora ? "true" : undefined}
                  onClick={() => setMetrica(chave)}
                >
                  <span className="app-coluna flex items-center gap-2">
                    <span aria-hidden="true" className="inicio-metrica-ponto" style={{ background: METRICA[chave].cor }} />
                    {METRICA[chave].rotulo}
                  </span>
                  {lida === "ok" ? (
                    <>
                      <span className="ed-subtitulo app-numero" style={{ color: leituraDaMetrica.valor === 0 ? "var(--texto-4)" : "var(--texto)" }}>
                        {fmt.number(leituraDaMetrica.valor)}
                      </span>
                      {leituraDaMetrica.valorMonetario ? (
                        <span className="app-sm app-numero text-[var(--texto-2)]">{fmt.money(leituraDaMetrica.valorMonetario)}</span>
                      ) : null}
                      <span className="app-meta flex items-center gap-1" title={frase}>
                        <Icone de={IconeDaVariacao} tamanho="xs" />
                        <span aria-hidden="true">{variacao} vs. antes</span>
                        <span className="sr-only">{frase}</span>
                      </span>
                    </>
                  ) : (
                    // U-016: sem a leitura da fonte, nem o número nem a variação (o zero seria falso).
                    <span className="app-sm" style={{ color: lida === "falhou" ? "var(--aviso)" : "var(--texto-3)" }}>
                      {lida === "falhou" ? NAO_CONSEGUI_LER : "Carregando…"}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="item-solto inicio-grafico" data-bloco="true" data-estatico="true">
          <p className="app-sm inicio-grafico-titulo">
            {METRICA[metrica].rotulo} {janela.unidade}
            {leituraDaFonte(metrica) === "ok" ? <span className="app-meta"> · {fmt.number(escolhida.valor)} no período</span> : null}
          </p>
          {leituraDaFonte(metrica) === "falhou" ? (
            <div className="inicio-grafico-vazio">
              <p className="app-base" style={{ color: "var(--aviso)" }}>
                {`Não consegui ler ${METRICA[metrica].artigo} ${METRICA[metrica].rotulo} agora.`}
              </p>
              <Button size="sm" onClick={relerEstatisticas}>
                Tentar de novo
              </Button>
            </div>
          ) : leituraDaFonte(metrica) === "carregando" ? (
            <div className="inicio-grafico-vazio">
              <p className="app-meta">Carregando…</p>
            </div>
          ) : escolhida.valor === 0 ? (
            // U-077: nada no período, em palavras; sete trilhos iguais pareciam sete barras cheias.
            <div className="inicio-grafico-vazio">
              <p className="app-base" style={{ color: "var(--texto-2)" }}>
                {fraseDoGraficoVazio(metrica, periodo)}
              </p>
            </div>
          ) : (
            <Colunas
              colunas={leitura.janela.baldes.map((balde, i) => ({
                rotulo: balde.rotulo,
                rotuloLongo: balde.rotuloLongo,
                valor: escolhida.porBalde[i] ?? 0,
              }))}
              formata={fmt.number}
              legenda={`${METRICA[metrica].rotulo} ${janela.unidade}, ${janela.descricao.toLocaleLowerCase("pt-BR")}`}
              cor={METRICA[metrica].cor}
              rotulosACada={janela.rotulosACada}
            />
          )}
        </div>
      </div>
    </section>
  );
}
