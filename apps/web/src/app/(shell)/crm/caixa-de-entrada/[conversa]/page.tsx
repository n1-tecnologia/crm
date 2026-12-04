"use client";

/**
 * T26 — Conversa.
 *
 * Fase 15 (3.4.1, UCR-05): a Conversa vem de `GET /conversas/:id` (`useConversa`) e
 * cada gesto do cabeçalho — atribuir, resolver, reabrir, mover e mandar para a
 * lixeira — é uma rota de `/conversas/:id/*`. Nada disso passa por `POST /operacoes`
 * nem pelo store, então `plataforma.registros` não muda. Quem decide o que é
 * permitido é a api (`podeNoCrm`); a tela só desliga o item, com a mesma função do
 * domínio, e mostra a recusa dela. O fio está em `ConversationThread` (15-20).
 *
 * Sessão 6 (6.6.5): a Conversa de um Grupo também mora em `plataforma.conversas` e chega
 * pelo mesmo `GET /conversas/:id`; com `grupoId` preenchido (sem Contato) a página abre
 * `ConversaDeGrupoNaCaixa`. Um 404 é "Conversa não encontrada." — sem ponte de id antigo
 * para novo (F14-D-01): o id de uma Conversa de grupo do modelo antigo não abre mais.
 *
 * B67 — uma nota interna é uma Mensagem com `direction: "interna"`; ela nunca chega ao
 * Contato, e a tela precisa tornar impossível confundir as duas.
 *
 * WP3 do pente fino: a lista de Conversas mora no layout da Caixa (`../layout.tsx`) e
 * não remonta; esta página desenha só a terceira coluna. O cabeçalho tem a barra de
 * 44 px de toda tela (o rosto pequeno), o Atribuído como um seletor pequeno, à vista
 * sem abrir o painel, o atalho "Dados do Contato", Resolver (ou Reabrir, à vista desde a
 * terceira passada, U-107) e o ⋯ "Ações da Conversa" (Criar Negócio…, Criar Tarefa…,
 * Criar Tarefa avulsa…, Mover… e, depois de um separador, Enviar à lixeira). Embaixo, UMA linha de detalhes: a
 * Empresa e o Negócio aberto, ou "Sem Negócio aberto · Criar Negócio". Criar Negócio
 * abre o diálogo AQUI, com o Contato preenchido, e o aviso traz "Abrir Negócio": a
 * pessoa não sai da Conversa. Trocar de Canal NAVEGA até a Conversa do Contato
 * naquele Canal (a URL, o cabeçalho e o ⋯ acompanham); o Canal desta Conversa nunca
 * navega; sem Conversa no Canal escolhido, o fio diz "Nenhuma Conversa em …" e pede
 * a primeira Mensagem, e ao enviá-la a página vai para a Conversa que nasceu, com o
 * aviso junto.
 */

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Bot, Briefcase, Building2, ChevronLeft, CircleCheck, ContactRound, MessageSquare, RotateCcw, Users } from "lucide-react";
import { use, useEffect, useRef, useState } from "react";
import { useData } from "@/dados/store";
import { ErroDeApi, invalidarCrm } from "@/dados/crm/cliente-crm";
import { useContato } from "@/dados/crm/contatos";
import {
  atribuirConversa,
  conversaParaLixeira,
  reabrirConversa,
  resolverConversa,
  useConversa,
  useConversas,
} from "@/dados/crm/conversas";
import { useNegocios } from "@/dados/crm/negocios";
import { AGENTE_NAO_ENCONTRADO, MEMBRO_NAO_ENCONTRADO, usePodeNoCrm } from "@/dados/crm/sessao";
import { AvatarDoContato } from "@/features/crm/avatar-do-contato";
import { ColunaDoContato } from "@/features/crm/coluna-do-contato";
import { conversaDoCanal } from "@/features/crm/conversa-do-canal";
import { ConversaDeGrupoNaCaixa } from "@/features/crm/conversa-de-grupo-na-caixa";
import { ConversationThread } from "@/features/crm/conversation-thread";
import { empresaDoContato } from "@/features/crm/empresa-do-contato";
import { NINGUEM_ATRIBUIDO } from "@/features/crm/ninguem-atribuido";
import { DialogoNovoNegocio } from "@/features/crm/formulario-de-negocio";
import { MoveConversationDialog, useMoveConversationDialog } from "@/features/crm/move-conversation-dialog";
import { NovaTarefaAvulsaDialog } from "@/features/crm/nova-tarefa-avulsa-dialog";
import { NotasInternasDaConversa } from "@/features/crm/notas-internas-da-conversa";
import { pedirFocoNoFio } from "@/features/crm/rascunhos-do-fio";
import { TarefasDoContato } from "@/features/crm/tarefas-do-contato";
import { NovaTarefaConversacionalDialog } from "@/features/estrutura/nova-tarefa-conversacional-dialog";
import { CONVERSATION_STATE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  AcoesDoCabecalho,
  BotaoLink,
  Button,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  Icone,
  PageHeader,
  Pilula,
  RecordPanel,
  RecordRow,
  Select,
  StateSeal,
  TextoTruncado,
  Toast,
  type AcaoDoCabecalho,
  type ItemDeMenu,
  type Option,
} from "@/features/shell/ui";
import { actorLabel } from "@n1/dominio/derive";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import { nomeDeExibicaoDoContato } from "@n1/dominio/crm/contatos";
import { ehConversaComContato, type Atribuicao, type ConversaComContato, type ConversaDetalhada } from "@n1/dominio/crm/conversas";
import type { Agent, Id, Member } from "@n1/dominio/types";

/*
 * O AVISO QUE ATRAVESSA A NAVEGAÇÃO. A primeira Mensagem num Canal sem Conversa abre
 * a Conversa, a página navega até ela e o fio remonta: o aviso "Conversa aberta e
 * Mensagem enviada." e o realce da Mensagem iam embora com o fio velho antes de
 * serem lidos. Guardados aqui, fora da árvore chaveada pela Conversa, a página da
 * Conversa nova os lê uma vez, ao montar. Estado de módulo de propósito (é da aba do
 * navegador, não de um componente): escrito só em manipulador e em efeito, lido só
 * na inicialização do estado. Vale por pouco tempo: uma navegação que não aconteceu
 * não deixa o aviso para a próxima visita.
 */
const avisosAoAbrir = new Map<string, { readonly mensagemId: string; readonly em: number }>();
const VALIDADE_DO_AVISO_AO_ABRIR_MS = 10_000;
const AVISO_DA_CONVERSA_ABERTA = "Conversa aberta e Mensagem enviada.";

function lerAvisoAoAbrir(conversaId: string): { readonly texto: string; readonly mensagemId: string } | undefined {
  const guardado = avisosAoAbrir.get(conversaId);
  if (!guardado || Date.now() - guardado.em > VALIDADE_DO_AVISO_AO_ABRIR_MS) return undefined;
  return { texto: AVISO_DA_CONVERSA_ABERTA, mensagemId: guardado.mensagemId };
}

export default function ConversaPage({ params }: { params: Promise<{ conversa: string }> }) {
  const { conversa } = use(params);
  const lida = useConversa(conversa);

  if (lida.data) {
    const { conversa: aberta, canal } = lida.data;
    if (ehConversaComContato(aberta)) return <ConversaAberta key={conversa} detalhe={{ conversa: aberta, canal }} />;
    return <ConversaDeGrupoNaCaixa key={conversa} detalhe={lida.data} />;
  }

  // A lista vem do layout da Caixa: aqui só a terceira coluna.
  if (lida.error === undefined) {
    return (
      <>
        <PageHeader title="Conversa" />
        <CorpoDeTela>
          <p className="app-base" style={{ color: "var(--texto-3)" }}>
            Carregando a Conversa…
          </p>
        </CorpoDeTela>
      </>
    );
  }

  // Só o 404 é "não existe": uma recusa de permissão ou de rede não é.
  const naoExiste = lida.error instanceof ErroDeApi && lida.error.status === 404;

  return (
    <>
      <PageHeader title={naoExiste ? "Conversa não encontrada" : "Conversa"} />
      <CorpoDeTela>
        {naoExiste ? (
          <EmptyState title="Conversa não encontrada." hint="Ela pode ter sido eliminada, ou você não tem permissão para vê-la." />
        ) : (
          <EmptyState
            title="Não foi possível abrir a Conversa."
            hint={lida.error.message}
            action={
              <Button size="sm" onClick={() => void lida.mutate()}>
                Tentar de novo
              </Button>
            }
          />
        )}
      </CorpoDeTela>
    </>
  );
}

/** O Negócio que acabou de nascer aqui: o aviso nomeia e leva a ele (PADRÕES §20, criação derivada). */
interface NegocioCriado {
  readonly id: string;
  readonly titulo: string;
}

/** O que separa o Agente do Membro no Atribuído (B18): uma marca em ícone, e a palavra só para o leitor de tela. */
const MARCA_DE_AGENTE = { icone: Bot, rotulo: "Agente" } as const;

const ESTADO_DO_AGENTE: Readonly<Record<string, string>> = {
  pausado: "pausado",
  arquivado: "arquivado",
  naLixeira: "na lixeira",
  rascunho: "rascunho",
};

/**
 * O Atribuído que não é mais opção (o Membro suspenso, o Agente pausado): continua na
 * lista, desligado e dizendo por quê, para o cabeçalho mostrar QUEM atende em vez de
 * "Escolher" (§10). Escolher outro continua possível.
 *
 * U-064: o que o estado não conhece é "Membro não encontrado" ou "Agente não encontrado", a
 * frase do CRM inteiro (`dados/crm/sessao.ts`), sem o detalhe, que só repetiria o rótulo; nunca
 * "indisponível", que é a Disponibilidade de atendimento do Membro e a do Agente.
 */
function opcaoDoAtribuidoFora(
  atribuido: NonNullable<Atribuicao>,
  membros: readonly Member[],
  agentes: readonly Agent[],
): Option {
  if (atribuido.tipo === "agente") {
    const agente = agentes.find((a) => a.id === atribuido.id);
    const estado = agente ? (ESTADO_DO_AGENTE[agente.lifecycle] ?? agente.lifecycle) : undefined;
    return {
      value: atribuido.id,
      label: agente?.name ?? AGENTE_NAO_ENCONTRADO,
      marca: MARCA_DE_AGENTE,
      ...(estado !== undefined ? { detail: estado } : {}),
      disabledReason: `${estado !== undefined ? `Agente ${estado}` : AGENTE_NAO_ENCONTRADO}: não recebe Conversa nova. Esta continua com ele até outra atribuição.`,
    };
  }
  const membro = membros.find((m) => m.id === atribuido.id);
  return {
    value: atribuido.id,
    label: membro?.displayName ?? MEMBRO_NAO_ENCONTRADO,
    ...(membro ? { detail: membro.state } : {}),
    disabledReason: `${membro ? `Membro ${membro.state}` : MEMBRO_NAO_ENCONTRADO}: não recebe Conversa nova. Esta continua com ele até outra atribuição.`,
  };
}

function ConversaAberta({ detalhe }: { readonly detalhe: ConversaDetalhada & { readonly conversa: ConversaComContato } }) {
  const { conversa: conversation, canal: channel } = detalhe;
  const router = useRouter();
  const consulta = useSearchParams().toString();
  const members = useData((data) => data.members);
  const agents = useData((data) => data.agents);
  const queues = useData((data) => data.queues);
  const state = useData((data) => data);
  const fmt = useFormat();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [negocioCriado, setNegocioCriado] = useState<NegocioCriado | null>(null);
  const [confirmingTrash, setConfirmingTrash] = useState(false);
  const [showingContact, setShowingContact] = useState(false);
  // C35 — a Tarefa nasce desta Conversa: Contato e Canal já dados, só a Lista é escolha.
  const [criandoTarefa, setCriandoTarefa] = useState(false);
  // WP3 (revisão) — a Tarefa de Lista operacional, sem Contato nem Canal: o caminho que o formulário curto do fio dava.
  const [criandoTarefaAvulsa, setCriandoTarefaAvulsa] = useState(false);
  // WP3 (crm-19) — o Negócio nasce aqui, com o Contato da Conversa: a pessoa não sai do atendimento.
  const [criandoNegocio, setCriandoNegocio] = useState(false);
  /*
    O Canal da aba começa no da Conversa aberta. Trocar para um Canal em que o
    Contato já conversa NAVEGA até aquela Conversa (a página é chaveada pela
    Conversa: a URL, o cabeçalho e o ⋯ acompanham); só um Canal sem Conversa
    fica aqui (`canal`), para o fio pedir a primeira Mensagem.
  */
  const [canal, setCanal] = useState<Id | null>(null);
  /** Cada número novo pede ao fio o foco no campo de escrever (a ação rápida do Canal em que ele já está). */
  const [pedidoDeFoco, setPedidoDeFoco] = useState(0);
  // A primeira Mensagem abriu esta Conversa noutra página: o aviso e o realce vêm junto, lidos uma vez.
  const [avisoAoAbrir] = useState(() => lerAvisoAoAbrir(conversation.id));
  // Um gesto por vez: o segundo clique, antes da resposta do primeiro, não grava de novo.
  const gravando = useRef(false);
  const avisoDoNegocio = useRef<HTMLDivElement>(null);
  const { moving, openMoveConversation, closeMoveConversation } = useMoveConversationDialog();

  useEffect(() => {
    avisosAoAbrir.delete(conversation.id);
  }, [conversation.id]);

  /*
    O Negócio criado aqui: o foco vai para o "Abrir Negócio" do aviso. O diálogo
    devolveria o foco a quem o abriu, e o "Criar Negócio" da linha de detalhes some
    assim que a linha passa a mostrar o Negócio novo (o foco cairia no <body>). O
    aviso não expira com o foco dentro dele.
  */
  useEffect(() => {
    if (negocioCriado) avisoDoNegocio.current?.querySelector<HTMLElement>("a[href]")?.focus();
  }, [negocioCriado]);

  const lidoContato = useContato(conversation.contatoId);
  const contato = lidoContato.data?.contato;
  const nomeDoContato = contato ? nomeDeExibicaoDoContato(contato) : conversation.titulo;
  const empresa = lidoContato.data ? empresaDoContato(lidoContato.data.vinculos) : undefined;
  // As Conversas do Contato: a mesma chave do fio (uma leitura só), para achar a de cada Canal.
  const conversasDoContato = useConversas({ contatoId: conversation.contatoId, estado: "ativo", limite: LIMITES_CRM.paginaMaxima });

  /*
    O que a linha de detalhes diz é o NEGÓCIO, não a ficha inteira do Contato:
    quem abre a Conversa quer saber com quem fala, sobre o quê e quanto vale, e o
    resto entra sob demanda pelo painel do Contato. A api devolve os Negócios por
    última alteração, então o primeiro é o que a pessoa está tratando.
  */
  const negociosAbertos = useNegocios({ contatoId: conversation.contatoId, situacao: "aberto" });
  const resumoDoNegocio = negociosAbertos.data?.itens[0];
  const outrosNegocios = (negociosAbertos.data?.total ?? 0) - 1;
  const negociosLidos = negociosAbertos.data !== undefined;
  const negociosEmErro = !negociosLidos && negociosAbertos.error !== undefined;
  const queue = queues.find((q) => q.id === conversation.filaId);
  const inTrash = conversation.estado === "na_lixeira";

  const semEditar = usePodeNoCrm("editar", "conversa");
  const semResolver = usePodeNoCrm("resolver", "conversa");
  const semReabrir = usePodeNoCrm("reabrir", "conversa");
  const semMover = usePodeNoCrm("mover", "conversa");
  const semLixeira = usePodeNoCrm("enviar_para_lixeira", "conversa");
  const semCriarNegocio = usePodeNoCrm("criar", "negocio");
  const naLixeira = "Esta Conversa está na lixeira.";
  /*
    §10 — UMA regra para a Tarefa da Conversa, nos três gatilhos do mesmo diálogo
    (o botão do fio, o "Criar Tarefa…" do ⋯ e o botão do painel): na lixeira, os
    três ficam desligados com o mesmo motivo.
  */
  const motivoDaTarefa = inTrash ? naLixeira : undefined;
  /*
    O Novo Negócio guarda o dono (o Contato) ao montar: ele só monta, e o "Criar
    Negócio" só liga, quando o Contato chegou da api. Antes disso o nome seria o
    título da Conversa, e o diálogo trocaria de dono aberto.
  */
  const motivoDoNegocio =
    semCriarNegocio ?? (lidoContato.data ? undefined : lidoContato.error ? "Não foi possível ler o Contato desta Conversa." : "Carregando o Contato…");

  /*
    Executa um gesto da api. A recusa dela (ex.: resolver o que outra aba já
    resolveu) vira o aviso de erro e a Conversa é lida de novo, para o menu e o
    Atribuído voltarem a dizer o estado real.
  */
  const agir = async (gesto: () => Promise<unknown>, sucesso: string) => {
    if (gravando.current) return;
    gravando.current = true;
    try {
      await gesto();
      setError(null);
      setNotice(sucesso);
    } catch (falha) {
      setNotice(null);
      setError(falha instanceof Error ? falha.message : "Não foi possível concluir a operação.");
      void invalidarCrm("/conversas");
    } finally {
      gravando.current = false;
    }
  };

  const assignTo = (value: string) => {
    const atribuido: Atribuicao = value === "" ? null : { tipo: members.some((m) => m.id === value) ? "membro" : "agente", id: value };
    void agir(() => atribuirConversa(conversation.id, atribuido), atribuido ? "Conversa atribuída." : "Atribuição removida.");
  };

  /** A Conversa do mesmo Contato noutra URL, levando o recorte da lista junto. */
  const irParaConversa = (id: string) => router.push(`/crm/caixa-de-entrada/${id}${consulta !== "" ? `?${consulta}` : ""}`);

  /** A primeira Mensagem abriu uma Conversa: a página vai até ela, e o aviso vai junto (lido lá, uma vez). */
  const aoAbrirConversa = (id: string, primeiraMensagemId: string) => {
    avisosAoAbrir.set(id, { mensagemId: primeiraMensagemId, em: Date.now() });
    irParaConversa(id);
  };

  const focarCompositor = () => setPedidoDeFoco((pedido) => pedido + 1);

  /*
    WP3 — trocar de Canal sem surpresa, numa ordem que a página e o fio concordam:
    1. o Canal DESTA Conversa (a da URL) volta a ela e nunca navega, mesmo depois de
       um desvio por um Canal sem Conversa (com A resolvida e B aberta no mesmo
       Canal, voltar ao Canal de A mostra A, que é o que o fio segue);
    2. o Canal sem Conversa em que o fio já está fica como está;
    3. outro Canal em que o Contato conversa leva àquela Conversa (a viva do par, ou
       a mais recente);
    4. um Canal sem Conversa fica aqui, e o fio mostra o vazio com a primeira Mensagem.
    `focar`: a ação rápida do painel também leva o foco ao campo de escrever (aqui, ou
    na página para onde navegou); a aba e o "Responder por" cuidam do foco deles.
  */
  const trocarCanal = (canalId: Id, focar: boolean) => {
    if (canalId === channel.id) {
      setCanal(null);
      if (focar) focarCompositor();
      return;
    }
    if (canalId === canal) {
      if (focar) focarCompositor();
      return;
    }
    const destino = conversaDoCanal(conversasDoContato.data?.itens, canalId);
    if (destino && destino.id !== conversation.id) {
      if (focar) pedirFocoNoFio(conversation.contatoId, canalId, "compositor");
      irParaConversa(destino.id);
      return;
    }
    setCanal(canalId);
    if (focar) focarCompositor();
  };

  const abrirNovoNegocio = () => {
    setNegocioCriado(null);
    setCriandoNegocio(true);
  };

  /*
    Terceira passada · P3-3 (U-107): Resolver (ou Reabrir, na resolvida) saiu do ⋯ e é a secundária do cabeçalho:
    encerrar o atendimento é o gesto mais frequente depois de responder, e morava no meio do menu. Os mesmos motivos
    de antes (a lixeira, o Papel) e o mesmo `agir`. Secundária, não primária: o sólido da tela é o Enviar do compositor.
    A `chave` é a mesma nos dois estados: quando a leitura nova chega, o botão que tinha o foco só troca de rótulo (com a
    chave pelo rótulo, ele remontaria e o foco cairia no `<body>`; no ⋯, o menu devolvia o foco ao gatilho).
  */
  const resolverOuReabrir: AcaoDoCabecalho =
    conversation.situacao === "resolvida"
      ? {
          chave: "situacao",
          rotulo: "Reabrir",
          icone: RotateCcw,
          onClick: () => void agir(() => reabrirConversa(conversation.id), "Conversa reaberta."),
          ...(inTrash ? { desligadoPor: naLixeira } : semReabrir ? { desligadoPor: semReabrir } : {}),
        }
      : {
          chave: "situacao",
          rotulo: "Resolver",
          icone: CircleCheck,
          onClick: () => void agir(() => resolverConversa(conversation.id), "Conversa resolvida."),
          ...(inTrash ? { desligadoPor: naLixeira } : semResolver ? { desligadoPor: semResolver } : {}),
        };

  /*
    O ⋯ da Conversa: criar a partir dela, mover e, no fim, separado e em vermelho, a
    lixeira (PADRÕES §1). Cada item desligado diz por quê (§10).
  */
  const acoesDaConversa: ItemDeMenu[] = [
    {
      label: "Criar Negócio…",
      onSelect: abrirNovoNegocio,
      ...(motivoDoNegocio ? { disabledReason: motivoDoNegocio } : {}),
    },
    {
      label: "Criar Tarefa…",
      detalhe: "Com o Contato e o Canal",
      onSelect: () => setCriandoTarefa(true),
      ...(motivoDaTarefa ? { disabledReason: motivoDaTarefa } : {}),
    },
    {
      label: "Criar Tarefa avulsa…",
      detalhe: "Numa Lista operacional",
      onSelect: () => setCriandoTarefaAvulsa(true),
    },
    {
      label: "Mover…",
      detalhe: "Para outro Contato",
      onSelect: openMoveConversation,
      ...(inTrash ? { disabledReason: naLixeira } : semMover ? { disabledReason: semMover } : {}),
    },
  ];
  const lixeiraDaConversa: Omit<ItemDeMenu, "destructive">[] = [
    {
      label: "Enviar à lixeira",
      onSelect: () => setConfirmingTrash(true),
      ...(conversation.situacao !== "resolvida" || inTrash
        ? { disabledReason: inTrash ? "Já está na lixeira." : "Só uma Conversa resolvida pode ir para a lixeira." }
        : semLixeira
          ? { disabledReason: semLixeira }
          : {}),
    },
  ];

  // Membros e Agentes na mesma lista: só o Agente leva a marca, que é o que separa os dois (B18).
  const opcoesAtivas: Option[] = [
    { value: "", label: NINGUEM_ATRIBUIDO },
    ...members.filter((member) => member.state === "ativo").map((member) => ({ value: member.id, label: member.displayName })),
    ...agents.filter((agent) => agent.lifecycle === "ativo").map((agent) => ({ value: agent.id, label: agent.name, marca: MARCA_DE_AGENTE })),
  ];
  const atribuidoAtual = conversation.atribuido;
  const opcoesDoAtribuido =
    atribuidoAtual && !opcoesAtivas.some((opcao) => opcao.value === atribuidoAtual.id)
      ? [...opcoesAtivas, opcaoDoAtribuidoFora(atribuidoAtual, members, agents)]
      : opcoesAtivas;

  /*
    UMA linha (crm-30): a Empresa e o Negócio aberto, com o que vale; sem Negócio,
    o atalho para criar um aqui mesmo. Produto, Proprietário e Origem moram na ficha
    do Negócio, a um clique. O "·" depois da Empresa só existe quando algo vem
    depois dele (o Negócio lido, ou a leitura que falhou).
  */
  const linhaDeDetalhes = (
    // A altura de uma linha desde o primeiro quadro: a faixa não cresce quando o Negócio chega.
    <p className="app-meta flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap" style={{ minHeight: "var(--app-xs-lh)" }} data-detalhes-da-conversa="">
      {empresa ? (
        <>
          <Icone de={Building2} tamanho="xs" />
          <Link href={`/crm/empresas/${empresa.empresaId}`} className="min-w-0 hover:underline" style={{ color: "var(--texto-1)" }}>
            <TextoTruncado>{empresa.empresaNome}</TextoTruncado>
          </Link>
          {negociosLidos || negociosEmErro ? <span aria-hidden="true">·</span> : null}
        </>
      ) : null}
      {resumoDoNegocio ? (
        <>
          <Icone de={Briefcase} tamanho="xs" />
          <span className="sr-only">Negócio aberto:</span>
          <Link href={`/crm/negocios/${resumoDoNegocio.id}`} className="min-w-0 hover:underline" style={{ color: "var(--texto-1)" }}>
            <TextoTruncado>{resumoDoNegocio.titulo}</TextoTruncado>
          </Link>
          <span className="app-numero shrink-0">
            {resumoDoNegocio.valor ? fmt.money({ amount: Number(resumoDoNegocio.valor), currency: resumoDoNegocio.moeda }) : "sem valor declarado"}
          </span>
          {outrosNegocios > 0 ? (
            <span className="shrink-0">{`+${fmt.contagem(outrosNegocios, "aberto", "abertos")}`}</span>
          ) : null}
        </>
      ) : negociosLidos ? (
        <>
          <Icone de={Briefcase} tamanho="xs" />
          <span className="shrink-0">Sem Negócio aberto</span>
          <span aria-hidden="true">·</span>
          <Button
            variant="link"
            size="sm"
            onClick={abrirNovoNegocio}
            disabled={motivoDoNegocio !== undefined}
            {...(motivoDoNegocio ? { disabledReason: motivoDoNegocio } : {})}
          >
            Criar Negócio
          </Button>
        </>
      ) : negociosEmErro ? (
        <>
          <Icone de={Briefcase} tamanho="xs" />
          <span className="shrink-0">Negócios indisponíveis agora</span>
        </>
      ) : null}
    </p>
  );

  return (
    <>
      <PageHeader
        // O rosto pequeno: a barra é a de 44 px de toda tela, alinhada à da lista ao lado (crm-30).
        icon={
          <span className="flex items-center gap-2">
            {/*
              Abaixo de 96rem, com os Dados do Contato abertos, a lista de Conversas
              recolhe (controles.css, bloco do WP3): este botão, que só aparece ali
              (por `display`), fecha o painel e a traz de volta, em vez de a pessoa
              ter de adivinhar que fechar os dados devolve a lista.
            */}
            <span className="voltar-as-conversas">
              <Button variant="ghost" size="sm" icon={<Icone de={ChevronLeft} tamanho="xs" />} onClick={() => setShowingContact(false)}>
                Conversas
              </Button>
            </span>
            <AvatarDoContato nome={contato?.nome} sobrenome={contato?.sobrenome} />
          </span>
        }
        title={nomeDoContato}
        seal={
          <>
            <StateSeal state={inTrash ? "naLixeira" : conversation.estado} genero="feminino" />
            {/* A situação só quando não é "aberta", o normal da Caixa. */}
            {conversation.situacao !== "aberta" ? (
              <Pilula cor={conversation.situacao === "pendente" ? "var(--cor-cxe-pendente)" : "var(--cor-cxe-resolvida)"}>
                {CONVERSATION_STATE_LABEL[conversation.situacao] ?? conversation.situacao}
              </Pilula>
            ) : null}
          </>
        }
        details={linhaDeDetalhes}
        actions={
          <>
            {/* O Atribuído à vista: atribuir é gesto de todo atendimento, não um dado escondido no painel do Contato. */}
            <span className="flex items-center gap-1.5">
              <label className="app-meta shrink-0" htmlFor="atribuido-da-conversa">
                Atribuído
              </label>
              <span className="min-w-0" style={{ width: "var(--caixa-atribuido-w)" }}>
                {/* O gatilho é pequeno; a lista abre mais larga, e o nome que ainda corta leva o inteiro no `title`. */}
                <Select
                  id="atribuido-da-conversa"
                  size="sm"
                  value={conversation.atribuido?.id ?? ""}
                  onChange={assignTo}
                  disabled={inTrash || semEditar !== undefined}
                  disabledReason={inTrash ? naLixeira : semEditar}
                  options={opcoesDoAtribuido}
                  larguraDaLista="var(--caixa-atribuido-lista-w)"
                />
              </span>
            </span>
            <AcoesDoCabecalho
              atalhos={[
                {
                  rotulo: "Dados do Contato",
                  icone: ContactRound,
                  onClick: () => setShowingContact((aberto) => !aberto),
                  pressionado: showingContact,
                },
              ]}
              secundarias={[resolverOuReabrir]}
              menu={acoesDaConversa}
              destrutivas={lixeiraDaConversa}
              rotuloDoMenu="Ações da Conversa"
              // U-107: o motivo do Enviar à lixeira desligado cabe em menos linhas (o ⋯ tinha 192 px), como o Ordenar da lista.
              menuClassName="min-w-60"
            />
          </>
        }
      />

      <MoveConversationDialog
        conversationId={conversation.id}
        contatoAtualId={conversation.contatoId}
        canalNome={channel.nome}
        open={moving}
        onClose={closeMoveConversation}
        onDone={(mensagem) => {
          setError(null);
          setNotice(mensagem);
        }}
      />

      {/* Chaveado pela Conversa: o Contato e o Canal iniciais do diálogo são os dela. */}
      <NovaTarefaConversacionalDialog
        key={conversation.id}
        open={criandoTarefa}
        contactId={conversation.contatoId}
        channelId={conversation.canalId}
        onClose={() => setCriandoTarefa(false)}
        onDone={(mensagem) => {
          setCriandoTarefa(false);
          setError(null);
          setNotice(mensagem);
        }}
      />

      <NovaTarefaAvulsaDialog
        open={criandoTarefaAvulsa}
        onClose={() => setCriandoTarefaAvulsa(false)}
        onDone={(mensagem) => {
          setCriandoTarefaAvulsa(false);
          setError(null);
          setNotice(mensagem);
        }}
      />

      {/*
        O Novo Negócio de sempre, com o dono já escolhido: o Contato desta Conversa.
        Chaveado pelo Contato e montado só quando ele chegou: o diálogo guarda o
        dono ao montar, e nunca remonta aberto (o que digitou fica).
      */}
      {lidoContato.data ? (
        <DialogoNovoNegocio
          key={`novo-negocio:${conversation.contatoId}`}
          open={criandoNegocio}
          onClose={() => setCriandoNegocio(false)}
          onCriado={(detalhado) => {
            setCriandoNegocio(false);
            setError(null);
            setNotice(null);
            setNegocioCriado({ id: detalhado.negocio.id, titulo: detalhado.negocio.titulo });
          }}
          valorInicial={{ contato: { id: conversation.contatoId, nome: nomeDoContato } }}
        />
      ) : null}

      <ConfirmDialog
        open={confirmingTrash}
        title="Enviar esta Conversa à lixeira?"
        description="As Mensagens continuam existindo e a Conversa pode ser restaurada enquanto estiver lá."
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={() => {
          void agir(() => conversaParaLixeira(conversation.id), "Conversa enviada à lixeira.");
          setConfirmingTrash(false);
        }}
        onCancel={() => setConfirmingTrash(false)}
      />

      {/*
        Modelo do WhatsApp: a conversa ocupa o painel inteiro, sem moldura nem
        margem, e o compositor fica colado no rodapé. Os dados do Contato, quando
        pedidos, abrem como coluna à direita — não empurram a conversa para baixo —,
        e abaixo de 96rem (onde a coluna deixava o fio com 342 px, crm-20) a lista
        de Conversas recolhe enquanto o painel está aberto (controles.css). Sem
        transform nem overflow aqui: os diálogos acima são `fixed` sem portal (Lei 2).
      */}
      <div className="relative flex min-h-0 flex-1">
        {/* Chaveado pela Conversa: trocar de Conversa esmaece só este painel (150ms), nunca a coluna. */}
        <div key={conversation.id} className="aparecer flex min-h-0 min-w-0 flex-1 flex-col">
          {negocioCriado ? (
            <div ref={avisoDoNegocio} className="shrink-0 px-4 pt-3">
              <Toast
                tone="success"
                onDismiss={() => setNegocioCriado(null)}
                acao={
                  <BotaoLink href={`/crm/negocios/${negocioCriado.id}`} size="sm">
                    Abrir Negócio
                  </BotaoLink>
                }
              >
                {`Negócio “${negocioCriado.titulo}” criado com ${nomeDoContato}.`}
              </Toast>
            </div>
          ) : null}
          {notice ? (
            <div className="shrink-0 px-4 pt-3">
              <Toast tone="success" onDismiss={() => setNotice(null)}>
                {notice}
              </Toast>
            </div>
          ) : null}
          {error ? (
            <div className="shrink-0 px-4 pt-3">
              <Toast tone="error" onDismiss={() => setError(null)}>
                {error}
              </Toast>
            </div>
          ) : null}

          {/*
            O mesmo thread da ficha do Contato e do Negócio: abas por Canal,
            anexos e janela de resposta. Uma Conversa é UM Canal, então a aba
            dele já abre selecionada.
          */}
          <div className="min-h-0 flex-1">
            <ConversationThread
              conversaId={conversation.id}
              contatoId={conversation.contatoId}
              canalPreferidoId={channel.id}
              canalSelecionado={canal ?? channel.id}
              onCanalChange={(canalId) => trocarCanal(canalId, false)}
              onConversaAberta={aoAbrirConversa}
              aoCriarTarefa={() => setCriandoTarefa(true)}
              {...(motivoDaTarefa ? { motivoSemTarefa: motivoDaTarefa } : {})}
              pedidoDeFoco={pedidoDeFoco}
              {...(avisoAoAbrir ? { avisoAoAbrir } : {})}
              flush
            />
          </div>
        </div>

        {/* A lateral é o CARTÃO DO CONTATO — o mesmo da ficha do Contato e do
            Negócio: identidade, ações rápidas, dados, resumo. O que é só da
            Conversa (Canal, Fila, as notas internas desde a P3-8 e, quando há mais
            gente, os Participantes) vem depois, na mesma família de painéis. O Atribuído e a situação foram
            para o cabeçalho; as Capacidades do Canal (configuração, não
            atendimento) e a ação rápida "Nota" (que levava para fora) saíram. */}
        <aside
          hidden={!showingContact}
          aria-label="Dados do Contato"
          className="painel-do-contato-na-caixa relative shrink-0 overflow-y-auto p-3"
          style={{ width: "var(--coluna-lateral-w)", background: "var(--page)", borderLeft: "1px solid var(--linha)" }}
        >
          <div className="grid content-start gap-3">
            <ColunaDoContato contatoId={conversation.contatoId} somenteLeitura={inTrash} onCanal={(canalId) => trocarCanal(canalId, true)} />
            <TarefasDoContato
              contatoId={conversation.contatoId}
              onCriar={() => setCriandoTarefa(true)}
              rotuloDoBotao="Criar Tarefa"
              {...(motivoDaTarefa ? { criarDesligadoPor: motivoDaTarefa } : {})}
            />

            <RecordPanel title="Conversa" icon={<Icone de={MessageSquare} tamanho="sm" />}>
              <dl>
                {[
                  { rotulo: "Canal", valor: channel.nome },
                  { rotulo: "Fila", valor: queue?.name ?? "Sem Fila" },
                  ...(conversation.reaberturas > 0 ? [{ rotulo: "Reaberturas", valor: `${fmt.number(conversation.reaberturas)}×` }] : []),
                ].map(({ rotulo, valor }) => (
                  <RecordRow key={rotulo} label={rotulo}>
                    {valor}
                  </RecordRow>
                ))}
              </dl>
            </RecordPanel>

            {/* Terceira passada · P3-8 (U-236): as notas internas da Conversa (as do fio), logo depois do painel dela; sem
                nota, nada. São da Conversa, não do Contato: por isso não entram na coluna do Contato. */}
            <NotasInternasDaConversa conversaId={conversation.id} />

            {/* Só quando há mais gente que o próprio Contato: "Participantes 1" repetia o nome dele. */}
            {conversation.participantes.length > 1 ? (
              <RecordPanel title="Participantes" count={conversation.participantes.length} icon={<Icone de={Users} tamanho="sm" />}>
                <ul className="app-base grid gap-1" style={{ color: "var(--texto)" }}>
                  {conversation.participantes.map((participante) => (
                    <li key={participante.id}>
                      {rotuloDoParticipante(state, participante.sujeito, conversation.contatoId, nomeDoContato)}
                      {participante.principal ? " · principal" : ""}
                      {participante.saiuEm ? " · saiu" : ""}
                    </li>
                  ))}
                </ul>
              </RecordPanel>
            ) : null}
          </div>
        </aside>
      </div>
    </>
  );
}

function rotuloDoParticipante(
  state: Parameters<typeof actorLabel>[0],
  sujeito: { readonly tipo: "contato" | "membro" | "agente"; readonly id: string },
  contatoId: string,
  nomeDoContato: string,
): string {
  if (sujeito.tipo === "contato") return sujeito.id === contatoId ? nomeDoContato : "Contato";
  return actorLabel(state, { kind: sujeito.tipo === "membro" ? "member" : "agent", id: sujeito.id });
}
