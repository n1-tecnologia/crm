"use client";

/**
 * T21 — the three columns of the Caixa de Entrada: Filas e Canais · Conversas ·
 * a Conversa aberta (the `children`).
 *
 * Attending is queue work: whoever answers spends the day switching between
 * conversations, and one navigation per switch is a tax charged hundreds of
 * times a day. The queue stays on screen and the switch is instant.
 *
 * The filters live in the URL, so switching conversation never loses them and a
 * filtered view is shareable.
 *
 * A coluna da lista é um trilho: fundo rebaixado e cada Conversa é uma peça
 * solta em cima dele — a aberta e as não lidas em destaque.
 *
 * WP3 do pente fino: o cartão diz o Canal UMA vez (o ícone e o nome, na linha de
 * baixo; o disco no rosto saiu), o nome e a prévia cortam com o texto inteiro no
 * `title` (`TextoTruncado`), a situação só aparece quando não é "aberta" e a
 * janela de 24 h fechada se chama "janela expirada", com a regra explicada. A
 * estrela aparece no hover, no foco, quando já está marcada e no toque. Sem a aba
 * "Recentes" (que era "Todos": `?aba=recentes` abre Todos) e sem as caixas de
 * seleção que não faziam nada: a linha diz "Mostrando N de M". Filtros e
 * Configurações são `BotaoDeIcone`; Ordenar é um `ActionMenu` de verdade (Esc e
 * clique fora fecham, setas andam), aceso quando a ordem não é a padrão, e a
 * linha do resumo diz a ordem. Os Filtros valem ao Aplicar; o vazio oferece
 * "Limpar filtros", e limpar devolve o foco ao botão Filtros.
 *
 * Desde a revisão do WP3 a lista mora no layout da Caixa
 * (`app/(shell)/crm/caixa-de-entrada/layout.tsx`): ela não remonta ao trocar de
 * Conversa, e a rolagem, o "Mostrar mais" e a estrela em voo ficam.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowUpDown, Search, Settings, SlidersHorizontal, Star, Users } from "lucide-react";
import { useCanais } from "@/dados/crm/canais";
import {
  chaveDeConversas,
  marcarConversa,
  useConversas,
  useTemRespostaDaChave,
  type FiltroDeConversasNaTela,
} from "@/dados/crm/conversas";
import { useData, useRun, useSession } from "@/dados/store";
import { marcarSeMuda } from "@/features/shell/navegacao";
import { useRecente } from "@/features/shell/recente";
// "Não lida" e a última atividade moram no domínio: o resumo do Início conta as mesmas mensagens novas.
import { naoLidas, ultimaAtividade as lastActivity } from "@n1/dominio/derive-resumo";
import { rotuloDoCanal } from "@n1/dominio/derive-conversacional";
import { toggleConversationStar } from "@n1/dominio/operations";
import { capacidadesDoCanal } from "@n1/dominio/crm/capacidades";
import { PROVEDORES } from "@n1/dominio/provedores-de-canal";
import { AvatarDoContato } from "@/features/crm/avatar-do-contato";
import { COR_DO_CANAL, IconeDoCanal } from "@/features/crm/icone-do-canal";
import { ORDEM_DOS_TIPOS_NAS_TABELAS } from "@n1/dominio/crm/canais-de-resposta";
import { CONVERSATION_STATE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  Abas,
  ActionMenu,
  BotaoDeIcone,
  Button,
  ConditionMarker,
  ConfirmDialog,
  EmptyState,
  Field,
  Icone,
  Pilula,
  Select,
  TextoTruncado,
  cn,
  contagem,
  type ItemDeMenu,
} from "@/features/shell/ui";
import type { Canal } from "@n1/dominio/crm/canais";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type { ConversaNaLista, SituacaoDaConversa } from "@n1/dominio/crm/conversas";
import type { ConversaDeGrupo } from "@n1/dominio/types";
import { NINGUEM_ATRIBUIDO } from "@/features/crm/ninguem-atribuido";

const SCOPES = [
  { value: "todas", label: "Todas" },
  { value: "minhas", label: "Minhas" },
  { value: "semAtribuido", label: NINGUEM_ATRIBUIDO },
  { value: "semFila", label: "Sem Fila" },
  { value: "adiadas", label: "Adiadas" },
] as const;

type Scope = (typeof SCOPES)[number]["value"];

/** WP3: sem "Recentes", que pedia à api exatamente o que "Todos" pede. */
const ABAS = [
  { value: "naoLidos", label: "Não lidos" },
  { value: "todos", label: "Todos" },
  { value: "marcados", label: "Marcados" },
] as const;

type Aba = (typeof ABAS)[number]["value"];

/** A aba do endereço: o link antigo `?aba=recentes` abre Todos; o que não existe abre Não lidos, o padrão. */
export function abaDoEndereco(valor: string | null): Aba {
  if (valor === "recentes") return "todos";
  return ABAS.some((aba) => aba.value === valor) ? (valor as Aba) : "naoLidos";
}

const ORDENS = [
  { value: "recentes", label: "Mais recentes" },
  { value: "antigos", label: "Mais antigas" },
  { value: "naoLidas", label: "Mais não lidas primeiro" },
] as const;

type Ordem = (typeof ORDENS)[number]["value"];

/** A ordem dita na linha do resumo quando não é a padrão: o endereço a guarda, e a tela tem de dizer qual vale. */
const ORDEM_NO_RESUMO: Readonly<Partial<Record<Ordem, string>>> = {
  antigos: "mais antigas primeiro",
  naoLidas: "mais não lidas primeiro",
};

const STATES = [
  { value: "todos", label: "Todos" },
  { value: "aberta", label: "Aberta" },
  { value: "pendente", label: "Pendente" },
  { value: "resolvida", label: "Resolvida" },
] as const;

/** Os filtros do diálogo, com o valor de "sem filtro" de cada um. */
interface FiltrosDaCaixa {
  readonly escopo: string;
  readonly estado: string;
  readonly canal: string;
  readonly fila: string;
}

const SEM_FILTRO: FiltrosDaCaixa = { escopo: "todas", estado: "todos", canal: "todos", fila: "todas" };

/** O par chave do endereço × campo do filtro, na ordem em que o endereço os guarda. */
const CHAVES_DO_FILTRO = [
  ["escopo", "escopo"],
  ["estado", "estado"],
  ["canal", "canal"],
  ["fila", "fila"],
] as const satisfies readonly (readonly [string, keyof FiltrosDaCaixa])[];

/**
 * O motivo de "Maior atraso do prazo" ficar desligado (§10): sem prazo de resposta não há atraso a ordenar. O prazo (o SLA)
 * ainda não existe em lugar nenhum, nem nas Configurações da Caixa: a frase não manda a pessoa procurar um ajuste.
 * U-064: "prazo" em minúscula, como o "fora do prazo" que o pente fino pediu; não é um termo do glossário (o da janela
 * de 24 h é Janela de resposta).
 */
export const MOTIVO_SEM_PRAZO = "Esta Caixa ainda não tem prazo de resposta.";

/** A espera entre a última tecla e a busca ir ao endereço (e à api): uma ida por pausa, não por letra. */
export const ESPERA_DA_BUSCA_DA_CAIXA_MS = 300;

/** O termo da busca no endereço (`?q=`), aparado. */
export function buscaDoEndereco(valor: string | null): string {
  return (valor ?? "").trim();
}

/** Quantos endereços pedidos (e ainda não confirmados pelo roteador) a coluna guarda: só os últimos importam. */
const PEDIDOS_GUARDADOS = 20;

/**
 * O endereço confirmado mudou: é o eco de um pedido desta coluna ou veio de fora? `pedidos` são os endereços que ela
 * pediu e que o roteador ainda não confirmou, na ordem. O App Router descarta a navegação pendente quando outra começa
 * (`dispatchAction` do Next: "navigations take priority over any pending actions"), então só o pedido mais novo chega a
 * ser confirmado: o eco é a ÚLTIMA ocorrência do endereço na fila, e ele leva junto os anteriores (que não voltam mais).
 * O que não está na fila veio de fora (Voltar, um link) e esvazia a fila.
 */
export function conferirEco(pedidos: readonly string[], confirmada: string): { readonly eco: boolean; readonly pedidos: readonly string[] } {
  const posicao = pedidos.lastIndexOf(confirmada);
  return posicao >= 0 ? { eco: true, pedidos: pedidos.slice(posicao + 1) } : { eco: false, pedidos: [] };
}

/*
  Terceira passada · P3-3 (U-099): a lista no estado de erro (a leitura dela falhou sem resposta própria). O painel da
  direita conta as aguardando com consultas próprias, só com o escopo; com `?estado=` ou `?fila=` que a api recusa, a
  lista caía e as contagens davam certo: "21 Conversas aguardando resposta" ao lado de "Não conseguimos carregar". O
  `InboxColumns` guarda o estado, a `ListaDaCaixa` o informa por efeito e a terceira coluna o lê por este contexto. Fora
  da Caixa (sem o provedor) é `false`: nada muda.
*/
const ListaDaCaixaEmErroContext = createContext(false);

/** A lista da Caixa está no estado de erro: quem conta ao lado dela não afirma número. */
export function useListaDaCaixaEmErro(): boolean {
  return useContext(ListaDaCaixaEmErroContext);
}

/**
 * Terceira passada · P3-3 (U-098): um filtro que vale, já com o nome, para a linha do resumo (a pílula) e para a dica do
 * vazio (a frase). O escopo não entra: o título da barra já o diz (`scopeTitle`). Antes só o ícone Filtros acendia, e
 * a lista recortada por um Canal não dizia qual.
 */
export interface FiltroDaLinha {
  readonly chave: "estado" | "canal" | "fila";
  /** A pílula: "Estado: Pendente", "Canal: Suporte", "Fila: Comercial", "Sem Fila". */
  readonly rotulo: string;
  /** O mesmo filtro numa frase: "Estado Pendente", "Canal Suporte", "Fila Comercial", "Sem Fila". */
  readonly naFrase: string;
  /**
   * O rótulo inteiro com o provedor do Canal ("Canal: Suporte · WhatsApp não oficial"), no `title` da pílula e no do
   * nome que corta. Sem ele, o nome cortado leva o próprio rótulo na dica.
   */
  readonly titulo?: string;
}

/**
 * Os filtros que valem, na ordem do diálogo (Estado, Canal, Fila). O Canal da lista que ainda não chegou diz
 * "carregando…", e o que falhou, "não foi possível ler agora" (a política do vazio); o id que a lista dos ativos não
 * tem é "Canal não encontrado", e o da Fila que o Espaço não tem, "Fila não encontrada".
 */
export function filtrosDaLinha(
  atuais: { readonly estado: string; readonly canal: string; readonly fila: string },
  canais: { readonly itens: readonly Canal[] | undefined; readonly falhou: boolean },
  filas: readonly { readonly id: string; readonly name: string }[],
): readonly FiltroDaLinha[] {
  const filtros: FiltroDaLinha[] = [];
  if (atuais.estado !== SEM_FILTRO.estado) {
    const estado = STATES.find((opcao) => opcao.value === atuais.estado)?.label ?? atuais.estado;
    filtros.push({ chave: "estado", rotulo: `Estado: ${estado}`, naFrase: `Estado ${estado}` });
  }
  if (atuais.canal !== SEM_FILTRO.canal) {
    const canal = canais.itens?.find((c) => c.id === atuais.canal);
    if (canal) {
      filtros.push({
        chave: "canal",
        rotulo: `Canal: ${canal.nome}`,
        naFrase: `Canal ${canal.nome}`,
        titulo: `Canal: ${rotuloDoCanal({ name: canal.nome, channelType: canal.tipo, provider: canal.provedor })}`,
      });
    } else if (canais.itens !== undefined) {
      filtros.push({ chave: "canal", rotulo: "Canal não encontrado", naFrase: "Canal não encontrado" });
    } else {
      filtros.push({ chave: "canal", rotulo: canais.falhou ? "Canal: não foi possível ler agora" : "Canal: carregando…", naFrase: "Canal" });
    }
  }
  if (atuais.fila !== SEM_FILTRO.fila) {
    if (atuais.fila === "semFila") {
      filtros.push({ chave: "fila", rotulo: "Sem Fila", naFrase: "Sem Fila" });
    } else {
      const fila = filas.find((q) => q.id === atuais.fila);
      filtros.push(
        fila
          ? { chave: "fila", rotulo: `Fila: ${fila.name}`, naFrase: `Fila ${fila.name}` }
          : { chave: "fila", rotulo: "Fila não encontrada", naFrase: "Fila não encontrada" },
      );
    }
  }
  return filtros;
}

export function InboxColumns({ children }: { readonly children: ReactNode }) {
  const filas = useData((data) => data.queues);
  const canais = useCanais({ limite: LIMITES_CRM.paginaMaxima });
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  // U-099: a lista no estado de erro, para a terceira coluna (a página sem Conversa aberta) não afirmar um número.
  const [listaEmErro, setListaEmErro] = useState(false);

  const aba = abaDoEndereco(query.get("aba"));
  const ordem = (ORDENS.some((o) => o.value === query.get("ordem")) ? query.get("ordem") : "recentes") as Ordem;
  const scope = (query.get("escopo") ?? "todas") as Scope;
  const conversationState = query.get("estado") ?? "todos";
  const channelId = query.get("canal") ?? "todos";
  const queueId = query.get("fila") ?? "todas";
  const atuais: FiltrosDaCaixa = { escopo: scope, estado: conversationState, canal: channelId, fila: queueId };
  /** Há recorte além da aba: é o que acende o botão de filtros e oferece "Limpar filtros". */
  const temFiltro =
    query.has("escopo") || query.has("estado") || query.has("canal") || query.has("fila");
  // U-098: o recorte dito pelo nome, na linha do resumo e no vazio (o escopo já está no título da barra).
  const filtrosAtivos = filtrosDaLinha(
    atuais,
    { itens: canais.data?.itens, falhou: canais.data === undefined && canais.error !== undefined },
    filas,
  );
  /*
    O rascunho do diálogo de Filtros (crm-07): o que a pessoa escolhe ali só vale
    ao Aplicar; Cancelar, o X e o Esc descartam. `null` = o diálogo está fechado.
  */
  const [rascunho, setRascunho] = useState<FiltrosDaCaixa | null>(null);
  /** O botão Filtros: é para ele que o foco volta depois de "Limpar filtros", que some com o recorte. */
  const filtrosRef = useRef<HTMLButtonElement>(null);

  /*
    U-102: a busca da lista. O termo vai ao endereço (`?q=`, 300 ms depois da última tecla) e à api como `q`
    (`GET /conversas` busca no título, que nasce como o nome do Contato), mantendo a aba, o escopo e os filtros.
    É a busca da tela do "/" (`data-atalho-busca` e `aria-keyshortcuts` no campo, a regra do WP2): o atalho não
    tira mais a pessoa do CRM para a busca global.

    O App Router só confirma o endereço novo (e só então `useSearchParams` muda) depois da ida ao servidor. Até lá a
    pessoa continua digitando: o `?q=` que volta é o ECO do que o próprio campo gravou e não pode reconduzir o campo
    (apagava a letra digitada na espera). `pedidos` guarda os endereços que esta coluna pediu e o roteador ainda não
    confirmou: o eco sai da fila sem tocar no campo; o que não está nela veio de fora (Voltar, um link) e reconduz o
    campo. E toda gravação (a busca, a aba, a ordem, os filtros) parte do ÚLTIMO endereço pedido, não do confirmado:
    a aba trocada na espera da busca, e a busca gravada na espera da aba, não se desfazem uma à outra.
  */
  const consultaConfirmada = query.toString();
  const busca = buscaDoEndereco(query.get("q"));
  const [texto, setTexto] = useState(busca);
  const [pedidos, setPedidos] = useState<readonly string[]>([]);
  const [consultaVista, setConsultaVista] = useState(consultaConfirmada);
  if (consultaConfirmada !== consultaVista) {
    setConsultaVista(consultaConfirmada);
    const conferido = conferirEco(pedidos, consultaConfirmada);
    setPedidos(conferido.pedidos);
    if (!conferido.eco && busca !== texto.trim()) setTexto(busca);
  }
  /** O endereço de onde a próxima gravação parte: o último pedido daqui que ainda não voltou, ou o confirmado. */
  const consultaPedida = pedidos.at(-1) ?? consultaConfirmada;
  const campoDaBusca = useRef<HTMLInputElement>(null);
  const esperaDaBusca = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (esperaDaBusca.current) clearTimeout(esperaDaBusca.current);
    },
    [],
  );

  /**
   * Pede o endereço ao roteador (sem rolar) e o guarda na fila dos pedidos; o que não muda nada não vai. Voltar ao
   * endereço já confirmado não volta como eco (o endereço não muda): a fila esvazia, e o pedido descarta o que estava
   * a caminho.
   */
  const gravarConsulta = (proxima: URLSearchParams) => {
    const consulta = proxima.toString();
    if (consulta === consultaPedida) return;
    setPedidos((atuais) => (consulta === consultaConfirmada ? [] : [...atuais.slice(-(PEDIDOS_GUARDADOS - 1)), consulta]));
    router.replace(consulta !== "" ? `${pathname}?${consulta}` : pathname, { scroll: false });
  };
  const gravarBusca = (termo: string) => {
    const proxima = new URLSearchParams(consultaPedida);
    if (termo === "") proxima.delete("q");
    else proxima.set("q", termo);
    gravarConsulta(proxima);
  };
  // A espera grava o que o campo tem QUANDO ela vence, a partir do endereço daquele momento (o desenho mais recente).
  const gravarBuscaAoVencer = useRef<() => void>(() => undefined);
  useEffect(() => {
    gravarBuscaAoVencer.current = () => gravarBusca(texto.trim());
  });
  const aoDigitar = (valor: string) => {
    setTexto(valor);
    if (esperaDaBusca.current) clearTimeout(esperaDaBusca.current);
    esperaDaBusca.current = setTimeout(() => {
      esperaDaBusca.current = null;
      gravarBuscaAoVencer.current();
    }, ESPERA_DA_BUSCA_DA_CAIXA_MS);
  };
  /** "Limpar a busca" (no vazio e na linha do resumo): esvazia o campo e o endereço, e o foco volta ao campo. */
  const limparBusca = () => {
    if (esperaDaBusca.current) clearTimeout(esperaDaBusca.current);
    esperaDaBusca.current = null;
    setTexto("");
    gravarBusca("");
    campoDaBusca.current?.focus();
  };

  const setFilter = (key: string, value: string, fallback: string) => {
    const next = new URLSearchParams(consultaPedida);
    if (value === fallback) next.delete(key);
    else next.set(key, value);
    gravarConsulta(next);
  };

  /** Grava os quatro filtros de uma vez (o "sem filtro" sai do endereço). */
  const aplicarFiltros = (filtros: FiltrosDaCaixa) => {
    const next = new URLSearchParams(consultaPedida);
    for (const [chave, campo] of CHAVES_DO_FILTRO) {
      if (filtros[campo] === SEM_FILTRO[campo]) next.delete(chave);
      else next.set(chave, filtros[campo]);
    }
    gravarConsulta(next);
  };

  /*
    "Limpar filtros" (na linha do resumo e no vazio) some assim que o recorte sai
    do endereço: o foco iria para o <body>. Ele vai para o botão Filtros, que fica,
    e que é onde o recorte se refaz.
  */
  const limparFiltros = () => {
    aplicarFiltros(SEM_FILTRO);
    filtrosRef.current?.focus();
  };

  const openId = pathname.split("/").at(-1);
  const noDialogo = rascunho ?? atuais;
  const rascunhoTemFiltro = CHAVES_DO_FILTRO.some(([, campo]) => noDialogo[campo] !== SEM_FILTRO[campo]);
  const mudarRascunho = (parte: Partial<FiltrosDaCaixa>) => setRascunho((atual) => ({ ...(atual ?? atuais), ...parte }));

  const itensDaOrdem: ItemDeMenu[] = [
    ...ORDENS.map((opcao) => ({
      chave: opcao.value,
      label: opcao.label,
      selecionado: ordem === opcao.value,
      onSelect: () => setFilter("ordem", opcao.value, "recentes"),
    })),
    // §10 — a opção que não dá para escolher diz por quê, em vez de sumir.
    { chave: "prazo", label: "Maior atraso do prazo", selecionado: false, disabledReason: MOTIVO_SEM_PRAZO, onSelect: () => undefined },
  ];

  return (
    <div className="caixa-de-entrada flex h-full min-h-0">
      {/*
        A lista e a Conversa aberta. Os filtros que ocupavam uma coluna inteira
        agora moram no painel: a coluna repetia na tela o que o painel já faz, e
        tirava largura justamente de onde se lê a conversa.
      */}
      {/* `.lista-da-caixa`: abaixo de 96rem ela recolhe enquanto o painel do Contato está aberto (controles.css, bloco do WP3). */}
      <div
        className="lista-da-caixa flex min-h-0 shrink-0 flex-col"
        style={{ width: "var(--caixa-lista-w)", background: "var(--superficie-rebaixada)", borderRight: "1px solid var(--linha)" }}
      >
        <div className="shrink-0">
          {/* A mesma barra de 44px do cabeçalho da Conversa ao lado. */}
          <div
            className="barra-da-caixa flex items-center gap-1 px-3"
            style={{ minHeight: "var(--cabecalho-tela-h)", borderBottom: "1px solid var(--linha)" }}
          >
            <h2 className="app-md min-w-0 flex-1" style={{ color: "var(--texto)" }}>
              <TextoTruncado>{scopeTitle(scope)}</TextoTruncado>
            </h2>
            <BotaoDeIcone
              ref={filtrosRef}
              rotulo="Filtros"
              icone={SlidersHorizontal}
              pressionado={temFiltro}
              ladoDaDica="baixo"
              onClick={() => setRascunho(atuais)}
            />
            {/*
              Aceso (o mesmo acento lavado do Filtros) quando a ordem não é a padrão:
              `?ordem=antigos` vem pelo link compartilhado, e nada mais na tela diria
              que a lista está de trás para frente. A linha do resumo diz qual.
            */}
            <ActionMenu
              label="Ordenar"
              dica={ordem === "recentes" ? "Ordenar" : `Ordenar: ${ORDENS.find((o) => o.value === ordem)?.label ?? ""}`}
              trigger={<Icone de={ArrowUpDown} tamanho="sm" />}
              gatilhoClassName={cn("btn-icone btn-icone-nu alvo-toque", ordem !== "recentes" && "ordem-escolhida")}
              items={itensDaOrdem}
              menuClassName="min-w-60"
            />
            {/*
              Fase 8: o único caminho para Canais e Filas é esta página; sem o atalho ela não existe para quem navega.
              Terceira passada · P3-3 (U-095): a engrenagem marca a navegação, como os cartões da lista: a barra de rota
              acende enquanto as Configurações carregam (era o único link da Caixa que deixava a tela parada).
            */}
            <BotaoDeIcone
              rotulo="Configurações da Caixa de Entrada"
              icone={Settings}
              ladoDaDica="baixo"
              href="/crm/caixa-de-entrada/configuracoes"
              aoNavegar={() => marcarSeMuda("/crm/caixa-de-entrada/configuracoes")}
            />
          </div>
          {/* U-102: a busca da lista, logo abaixo da barra. O ícone centra por flex (nada de transform em repouso). */}
          <div className="px-3 py-2" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
            <label htmlFor="busca-da-caixa" className="sr-only">
              Buscar Conversa
            </label>
            <span className="relative block">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center" style={{ color: "var(--texto-4)" }}>
                <Icone de={Search} tamanho="xs" />
              </span>
              <input
                ref={campoDaBusca}
                id="busca-da-caixa"
                type="search"
                data-atalho-busca=""
                aria-keyshortcuts="/"
                value={texto}
                onChange={(evento) => aoDigitar(evento.target.value)}
                placeholder="Buscar pelo nome da Conversa"
                className="campo pl-9"
                style={{ height: "var(--controle-h-sm)" }}
              />
            </span>
          </div>
        </div>

        <ListaDaCaixa
          escopo={scope}
          aba={aba}
          ordem={ordem}
          situacao={conversationState}
          canalId={channelId}
          filaId={queueId}
          abertaId={openId}
          consulta={consultaPedida}
          busca={busca}
          aoLimparBusca={limparBusca}
          temFiltro={temFiltro}
          filtrosAtivos={filtrosAtivos}
          aoLimparFiltros={limparFiltros}
          aoTrocarAba={(chave) => setFilter("aba", chave, "naoLidos")}
          aoMudarErro={setListaEmErro}
        />
      </div>

      {/*
        O painel de filtros. Ele edita os MESMOS filtros que já moravam no
        endereço, em vez de criar um segundo recorte paralelo: o que a pessoa
        aplica aqui continua compartilhável por link e sobrevive à troca de
        Conversa. Escolher só muda o rascunho; o recorte vale ao Aplicar.
      */}
      <ConfirmDialog
        modo="formulario"
        open={rascunho !== null}
        title="Filtros"
        description="O recorte vale ao aplicar e fica no endereço: trocar de Conversa não o perde, e um link já vem filtrado."
        confirmLabel="Aplicar"
        cancelLabel="Cancelar"
        footerStart={
          rascunhoTemFiltro ? (
            <Button variant="ghost" onClick={() => setRascunho(SEM_FILTRO)}>
              Limpar
            </Button>
          ) : undefined
        }
        onConfirm={() => {
          if (rascunho) aplicarFiltros(rascunho);
          setRascunho(null);
        }}
        onCancel={() => setRascunho(null)}
      >
        <div className="grid gap-3">
          <Field label="Escopo">
            {(id) => (
              <Select
                id={id}
                value={noDialogo.escopo}
                onChange={(valor) => mudarRascunho({ escopo: valor })}
                options={SCOPES.map((o) => ({ value: o.value, label: o.label }))}
              />
            )}
          </Field>
          <Field label="Estado da Conversa">
            {(id) => (
              <Select
                id={id}
                value={noDialogo.estado}
                onChange={(valor) => mudarRascunho({ estado: valor })}
                options={STATES.map((o) => ({ value: o.value, label: o.label }))}
              />
            )}
          </Field>
          <Field label="Canal">
            {(id) => (
              <Select
                id={id}
                value={noDialogo.canal}
                onChange={(valor) => mudarRascunho({ canal: valor })}
                options={[
                  { value: "todos", label: "Todos os Canais" },
                  ...(canais.data?.itens ?? []).map((c) => ({
                    value: c.id,
                    label: rotuloDoCanal({ name: c.nome, channelType: c.tipo, provider: c.provedor }),
                  })),
                ]}
              />
            )}
          </Field>
          <Field label="Fila">
            {(id) => (
              <Select
                id={id}
                value={noDialogo.fila}
                onChange={(valor) => mudarRascunho({ fila: valor })}
                options={[
                  { value: "todas", label: "Todas as Filas" },
                  { value: "semFila", label: "Sem Fila" },
                  ...filas.map((q) => ({ value: q.id, label: q.name })),
                ]}
              />
            )}
          </Field>
        </div>
      </ConfirmDialog>

      {/* Coluna 3 — a Conversa aberta (U-099: ela sabe quando a lista está em erro) */}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <ListaDaCaixaEmErroContext value={listaEmErro}>{children}</ListaDaCaixaEmErroContext>
      </div>
    </div>
  );
}

/** O que a lista recebe da barra e do endereço: os filtros já lidos da URL. */
interface PropsDaLista {
  readonly escopo: string;
  readonly aba: Aba;
  readonly ordem: Ordem;
  readonly situacao: string;
  readonly canalId: string;
  readonly filaId: string;
  readonly abertaId: string | undefined;
  /**
   * A query string sem `?`: ela acompanha o link para trocar de Conversa não perder o recorte. É a do último endereço
   * pedido (U-102): a Conversa aberta na espera da busca ou da aba leva o recorte que a pessoa acabou de escolher.
   */
  readonly consulta: string;
  /** O termo da busca (`?q=`, U-102), aparado; `""` sem busca. */
  readonly busca: string;
  readonly aoLimparBusca: () => void;
  /** Há escopo, estado, Canal ou Fila no endereço (a aba não conta). */
  readonly temFiltro: boolean;
  /** U-098: o Estado, o Canal e a Fila que valem, já com o nome (o escopo está no título da barra). */
  readonly filtrosAtivos: readonly FiltroDaLinha[];
  readonly aoLimparFiltros: () => void;
  readonly aoTrocarAba: (chave: string) => void;
  /** U-099: a lista entrou ou saiu do estado de erro (sem resposta própria da chave dela). */
  readonly aoMudarErro: (emErro: boolean) => void;
}

/**
 * 15-11 — o escopo como filtro da api: "Minhas" é `atribuidoId` do Membro da
 * sessão. Os outros escopos não filtram por atribuição na api (ver
 * `recorteNoCliente`).
 */
export function filtroDoEscopo(escopo: string, membroId: string): FiltroDeConversasNaTela {
  if (escopo === "minhas") return { atribuidoId: membroId };
  return {};
}

/**
 * O que a api ainda não filtra: sem Atribuído, sem Fila e Adiadas. A tela pede a
 * página inteira (`LIMITES_CRM.paginaMaxima`) e recorta ela; o `total` desses
 * recortes é o da página recortada, não o do Espaço (WINDOWS.md, 15-11).
 */
export function recorteNoCliente(escopo: string, filaId: string): ((c: ConversaNaLista) => boolean) | undefined {
  const regras: Array<(c: ConversaNaLista) => boolean> = [];
  if (escopo === "semAtribuido") regras.push((c) => c.atribuido === null);
  if (escopo === "semFila" || filaId === "semFila") regras.push((c) => c.filaId === null);
  if (escopo === "adiadas") regras.push((c) => c.adiadaAte !== null);
  return regras.length === 0 ? undefined : (c) => regras.every((regra) => regra(c));
}

/**
 * Uma consulta da lista: a página da api, recortada na tela quando o filtro não existe na api.
 *
 * `carregada` é a chave DESTA consulta com resposta própria. `useConversas` guarda a
 * lista anterior enquanto a nova chega (`keepPreviousData`: a troca de aba não
 * pisca), então `itens` pode ser, por um instante, o recorte de antes (`comDados`);
 * mas a falha de uma chave nova nunca passa por "carregada": a tela diz que não
 * carregou, em vez de mostrar sob "Não lidos" as Conversas de "Todos".
 *
 * No recorte de não lidas feito na tela, o total conta só as que continuam não
 * lidas: a Conversa aberta há pouco (`marcarComoLida` zera o `naoLidas` dela no
 * cache) fica na página, mas sai da conta, como na contagem que a api relê.
 */
export function useRecorte(filtro: FiltroDeConversasNaTela, noCliente: ((c: ConversaNaLista) => boolean) | undefined) {
  const efetivo = noCliente ? { ...filtro, limite: LIMITES_CRM.paginaMaxima } : filtro;
  const resposta = useConversas(efetivo);
  const daChave = useTemRespostaDaChave(chaveDeConversas(efetivo));
  const itens = resposta.data ? (noCliente ? resposta.data.itens.filter(noCliente) : resposta.data.itens) : [];
  const contados = noCliente && filtro.naoLidas === true ? itens.filter((c) => c.naoLidas > 0) : itens;
  return {
    carregada: daChave,
    /** Há o que mostrar: a resposta desta chave ou, enquanto ela não chega, a da anterior. */
    comDados: resposta.data !== undefined,
    erro: resposta.error,
    itens,
    total: noCliente ? contados.length : (resposta.data?.total ?? 0),
    /** "Tentar de novo" (crm-09): relê esta consulta. */
    tentarDeNovo: () => void resposta.mutate(),
  };
}

/** RN-CXE-19 — a janela de resposta do Canal já fechou: passou do prazo da última Mensagem recebida. */
export function foraDaJanela(
  canal: Pick<Canal, "tipo" | "provedor"> | undefined,
  ultimaRecebidaEm: string | null,
  agora: number,
): boolean {
  if (!canal || ultimaRecebidaEm === null) return false;
  const horas = capacidadesDoCanal({ channelType: canal.tipo, provider: canal.provedor }).responseWindowHours;
  if (horas === undefined) return false;
  return agora > Date.parse(ultimaRecebidaEm) + horas * 3_600_000;
}

/**
 * O que a "janela expirada" quer dizer no Canal da Conversa (crm-27): no
 * WhatsApp oficial só sai Mensagem de modelo; no Instagram, só o Contato a
 * reabre escrevendo de novo. É a janela de resposta do Canal, não o Prazo de
 * atendimento (o Prazo é outra coisa, e esta Caixa ainda não o tem).
 */
export function explicacaoDaJanela(canal: Pick<Canal, "tipo" | "provedor">): string {
  const capacidades = capacidadesDoCanal({ channelType: canal.tipo, provider: canal.provedor });
  const horas = capacidades.responseWindowHours ?? 24;
  const regra =
    capacidades.foraDaJanela === "soModelo"
      ? "só sai Mensagem de modelo aprovada"
      : capacidades.foraDaJanela === "bloqueado"
        ? "só o Contato reabre a Conversa, escrevendo de novo"
        : "a resposta continua livre";
  return `Passaram ${horas} h desde a última Mensagem do Contato: ${regra}.`;
}

/** A Conversa de Grupo (F14-D-05) só existe no estado antigo: não tem linha em `plataforma.conversas`. */
export function ehConversaDeGrupo(conversa: ConversaDeGrupo): boolean {
  return conversa.lifecycle === "ativo" && conversa.groupIdentifier !== undefined;
}

/** Um item da lista, venha de `plataforma.conversas` ou do Grupo do estado antigo. */
interface ItemDaCaixa {
  readonly id: string;
  readonly origem: "crm" | "grupo";
  /** O Contato da Conversa, que junta as Conversas dele num cartão só; a Conversa de Grupo não tem (`null`). */
  readonly contatoId: string | null;
  readonly nome: string;
  readonly rosto: "contato" | "grupo" | "desconhecido";
  readonly previa: string;
  readonly atividadeEm: string;
  readonly naoLidas: number;
  readonly estrela: boolean;
  readonly canalId: string;
  readonly situacao: string;
  readonly adiada: boolean;
  readonly semContatoResolvido: boolean;
  readonly ultimaRecebidaEm: string | null;
}

function itemDoCrm(conversa: ConversaNaLista): ItemDaCaixa {
  return {
    id: conversa.id,
    origem: "crm",
    contatoId: conversa.contatoId,
    nome: conversa.contatoNome ?? "Contato não resolvido",
    rosto: conversa.contatoNome === null ? "desconhecido" : "contato",
    // O título nasce como o nome do Contato: repeti-lo na segunda linha seria ruído.
    previa: conversa.titulo !== conversa.contatoNome ? conversa.titulo : "",
    atividadeEm: conversa.atualizadoEm,
    naoLidas: conversa.naoLidas,
    estrela: conversa.estrela,
    canalId: conversa.canalId,
    situacao: conversa.situacao,
    adiada: conversa.adiadaAte !== null,
    semContatoResolvido: conversa.contatoNome === null,
    ultimaRecebidaEm: conversa.ultimaRecebidaEm,
  };
}

function itemDoGrupo(conversa: ConversaDeGrupo, membroId: string): ItemDaCaixa {
  const ultimaRecebida = [...conversa.messages]
    .filter((m) => m.direction === "recebida")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .at(-1);
  const ultima = [...conversa.messages].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1);
  return {
    id: conversa.id,
    origem: "grupo",
    contatoId: null,
    nome: conversa.groupIdentifier?.name ?? conversa.title,
    rosto: "grupo",
    previa: ultima ? (ultima.deletionMark ? "Mensagem apagada" : ultima.content) : conversa.title,
    atividadeEm: lastActivity(conversa),
    naoLidas: naoLidas(conversa, membroId),
    estrela: conversa.starredBy.includes(membroId),
    canalId: conversa.channelId,
    situacao: conversa.state,
    adiada: conversa.snooze !== undefined,
    semContatoResolvido: false,
    ultimaRecebidaEm: ultimaRecebida?.createdAt ?? null,
  };
}

function ordenarItens(itens: readonly ItemDaCaixa[], ordem: Ordem): ItemDaCaixa[] {
  const maisRecentes = (a: ItemDaCaixa, b: ItemDaCaixa) => b.atividadeEm.localeCompare(a.atividadeEm);
  if (ordem === "antigos") return [...itens].sort((a, b) => maisRecentes(b, a));
  if (ordem === "naoLidas") return [...itens].sort((a, b) => b.naoLidas - a.naoLidas || maisRecentes(a, b));
  return [...itens].sort(maisRecentes);
}

/** O mínimo que o agrupamento lê de uma Conversa da lista. */
export interface ConversaAgrupavel {
  readonly id: string;
  readonly contatoId: string | null;
  readonly naoLidas: number;
  readonly ultimaRecebidaEm: string | null;
}

/** Um cartão da lista: as Conversas de um Contato nesta página e a que o cartão abre. */
export interface CartaoDaCaixa<I extends ConversaAgrupavel> {
  readonly chave: string;
  /** A Conversa que o cartão abre: a que recebeu a Mensagem não lida mais nova; sem não lida, a primeira na ordem. */
  readonly principal: I;
  /** As Conversas do Contato, na ordem da lista. */
  readonly conversas: readonly I[];
}

/**
 * UM cartão por Contato (pedido do dono, 2026-12-04). Antes, o e-mail e o WhatsApp da mesma pessoa viravam dois
 * cartões, e parecia que eram duas conversas soltas; agora o cartão é a pessoa, e os Canais em que ela falou aparecem
 * embaixo do nome, cada um com as suas não lidas.
 *
 * O cartão fica no lugar da PRIMEIRA Conversa do Contato na ordem escolhida (mais recentes, mais antigas, mais não
 * lidas). Só junta o que está NESTA página da lista: a api pagina por Conversa, então a Conversa de outro Canal que
 * ainda não chegou entra no cartão quando a página crescer ("Mostrar mais"). A Conversa de Grupo não tem Contato e é
 * um cartão sozinho.
 */
export function agruparPorContato<I extends ConversaAgrupavel>(itens: readonly I[]): CartaoDaCaixa<I>[] {
  const grupos = new Map<string, { readonly primeira: I; readonly todas: I[] }>();
  for (const item of itens) {
    const chave = item.contatoId === null ? `conversa:${item.id}` : `contato:${item.contatoId}`;
    const grupo = grupos.get(chave);
    if (grupo) grupo.todas.push(item);
    else grupos.set(chave, { primeira: item, todas: [item] });
  }
  return [...grupos.entries()].map(([chave, { primeira, todas }]) => {
    const principal = todas
      .filter((c) => c.naoLidas > 0)
      .reduce<I | undefined>((melhor, c) => (melhor === undefined || (c.ultimaRecebidaEm ?? "") > (melhor.ultimaRecebidaEm ?? "") ? c : melhor), undefined);
    return { chave, principal: principal ?? primeira, conversas: todas };
  });
}

/**
 * Os Canais de um cartão: um por Canal das Conversas do Contato, com as não lidas somadas, na ordem dos tipos da
 * plataforma (WhatsApp, Instagram, E-mail) e, no mesmo tipo, pelo nome. Um Canal que a lista de Canais não trouxe
 * fica de fora, como a linha do Canal fazia antes.
 */
function canaisDoCartao(conversas: readonly ItemDaCaixa[], canais: readonly Canal[]): Array<{ readonly canal: Canal; readonly naoLidas: number }> {
  const porCanal = new Map<string, { readonly canal: Canal; readonly naoLidas: number }>();
  for (const conversa of conversas) {
    const canal = canais.find((c) => c.id === conversa.canalId);
    if (!canal) continue;
    porCanal.set(canal.id, { canal, naoLidas: (porCanal.get(canal.id)?.naoLidas ?? 0) + conversa.naoLidas });
  }
  const posicao = (canal: Canal): number => {
    const indice = ORDEM_DOS_TIPOS_NAS_TABELAS.indexOf(canal.tipo);
    return indice === -1 ? ORDEM_DOS_TIPOS_NAS_TABELAS.length : indice;
  };
  return [...porCanal.values()].sort((a, b) => posicao(a.canal) - posicao(b.canal) || a.canal.nome.localeCompare(b.canal.nome, "pt-BR"));
}

/** O Grupo entra no recorte da Caixa pelas mesmas regras de escopo, estado, Canal, Fila e aba. */
function grupoNoRecorte(
  conversa: ConversaDeGrupo,
  recorte: { readonly escopo: string; readonly situacao: string; readonly canalId: string; readonly filaId: string },
  membroId: string,
): boolean {
  return (
    ehConversaDeGrupo(conversa) &&
    matchesScope(conversa, recorte.escopo, membroId) &&
    (recorte.situacao === "todos" || conversa.state === recorte.situacao) &&
    (recorte.canalId === "todos" || conversa.channelId === recorte.canalId) &&
    (recorte.filaId === "todas" ||
      (recorte.filaId === "semFila" ? conversa.queueId === undefined : conversa.queueId === recorte.filaId))
  );
}

/** "1 Conversa", "18 Conversas", "1.234 Conversas", "0 Conversas": o plural e o milhar da contagem pt-BR, nunca "Conversa(s)". */
export function contagemDeConversas(n: number): string {
  return contagem(n, "Conversa", "Conversas");
}

/**
 * "Limpar a busca" e "Limpar filtros", cada um só quando vale, e os DOIS quando valem os dois (com a busca e o recorte
 * ao mesmo tempo, o vazio e a linha do resumo ofereciam só a busca, e tirar o recorte voltava a ser um caminho longo).
 */
function SaidasDoRecorte({
  busca,
  aoLimparBusca,
  temFiltro,
  aoLimparFiltros,
  variante,
}: {
  readonly busca: string;
  readonly aoLimparBusca: () => void;
  readonly temFiltro: boolean;
  readonly aoLimparFiltros: () => void;
  /** "link" na linha do resumo; "botao" no vazio. */
  readonly variante: "link" | "botao";
}) {
  if (busca === "" && !temFiltro) return null;
  const estilo = variante === "link" ? ({ variant: "link" } as const) : {};
  return (
    <span className={cn("flex flex-wrap items-center", variante === "link" ? "gap-3" : "justify-center gap-2")}>
      {busca !== "" ? (
        <Button {...estilo} size="sm" onClick={aoLimparBusca}>
          Limpar a busca
        </Button>
      ) : null}
      {temFiltro ? (
        <Button {...estilo} size="sm" onClick={aoLimparFiltros}>
          Limpar filtros
        </Button>
      ) : null}
    </span>
  );
}

/** O vazio diz o que é e o próximo passo (§14): com busca, "Limpar a busca"; com filtro, "Limpar filtros"; sem, o porquê de cada aba. */
function VazioDaCaixa({
  aba,
  busca,
  aoLimparBusca,
  temFiltro,
  filtrosAtivos,
  aoLimparFiltros,
}: {
  readonly aba: Aba;
  readonly busca: string;
  readonly aoLimparBusca: () => void;
  readonly temFiltro: boolean;
  readonly filtrosAtivos: readonly FiltroDaLinha[];
  readonly aoLimparFiltros: () => void;
}) {
  if (busca !== "") {
    return (
      <EmptyState
        title={`Nenhuma Conversa com “${busca}” neste recorte.`}
        hint="A busca olha o nome da Conversa, que nasce como o nome do Contato."
        action={
          <SaidasDoRecorte busca={busca} aoLimparBusca={aoLimparBusca} temFiltro={temFiltro} aoLimparFiltros={aoLimparFiltros} variante="botao" />
        }
      />
    );
  }
  if (temFiltro) {
    return (
      <EmptyState
        title="Nenhuma Conversa com estes filtros."
        // U-098: quais filtros, pelo nome ("Filtros: Canal Suporte · Fila Comercial"); só o escopo já está no título.
        {...(filtrosAtivos.length > 0 ? { hint: `Filtros: ${filtrosAtivos.map((filtro) => filtro.naFrase).join(" · ")}` } : {})}
        action={
          <Button size="sm" onClick={aoLimparFiltros}>
            Limpar filtros
          </Button>
        }
      />
    );
  }
  if (aba === "marcados") {
    return <EmptyState title="Nenhuma Conversa marcada." hint="Marque com a estrela as Conversas que quer achar depressa." />;
  }
  if (aba === "naoLidos") {
    return <EmptyState title="Nenhuma Conversa não lida." hint="Tudo lido. A Conversa com Mensagem nova aparece aqui." />;
  }
  return <EmptyState title="Nenhuma Conversa ainda." hint="As Conversas chegam pelos Canais conectados da Caixa de Entrada." />;
}

/**
 * A lista da Caixa: as Conversas de `plataforma.conversas`, por `GET /conversas`
 * (`useConversas`), mais as de Grupo, que seguem no estado antigo (F14-D-05). O
 * escopo, a aba, a situação, o Canal e a Fila viram filtros da api; a ordem é
 * aplicada à página carregada e os contadores são o `total` da api. O Canal vem
 * de `useCanais` e a janela de resposta do que a lista já traz
 * (`ultimaRecebidaEm`), sem uma ida por linha. O texto da api é renderizado como
 * texto React (T-15-32).
 */
function ListaDaCaixa({
  escopo,
  aba,
  ordem,
  situacao,
  canalId,
  filaId,
  abertaId,
  consulta,
  busca,
  aoLimparBusca,
  temFiltro,
  filtrosAtivos,
  aoLimparFiltros,
  aoTrocarAba,
  aoMudarErro,
}: PropsDaLista) {
  const { memberId } = useSession();
  const run = useRun();
  const recente = useRecente();
  const fmt = useFormat();
  const idBase = useId();
  const [agora] = useState(() => Date.now());
  const [paginas, setPaginas] = useState(1);
  /** A estrela mostrada enquanto a gravação não terminou: o 2º clique parte dela, não da lista velha. */
  const [marcadas, setMarcadas] = useState<Readonly<Record<string, boolean>>>({});
  const filaDeGravacao = useRef<Record<string, Promise<unknown>>>({});

  const conversasAntigas = useData((data) => data.conversations);
  const canais = useCanais({ limite: LIMITES_CRM.paginaMaxima });

  const noCliente = recorteNoCliente(escopo, filaId);
  const limite = Math.min(LIMITES_CRM.paginaMaxima, LIMITES_CRM.paginaPadrao * paginas);
  const doRecorte: FiltroDeConversasNaTela = {
    ...filtroDoEscopo(escopo, memberId),
    ...(situacao !== "todos" ? { situacao: situacao as SituacaoDaConversa } : {}),
    ...(canalId !== "todos" ? { canalId } : {}),
    ...(filaId !== "todas" && filaId !== "semFila" ? { filaId } : {}),
    // U-102: a busca vale para a lista e para os contadores das abas (o recorte é um só).
    ...(busca !== "" ? { q: busca } : {}),
  };
  const daAba: FiltroDeConversasNaTela =
    aba === "naoLidos" ? { naoLidas: true } : aba === "marcados" ? { comEstrela: true } : {};

  const lista = useRecorte({ ...doRecorte, ...daAba, limite }, noCliente);
  // Os contadores das abas são `total` da api (uma consulta de uma linha cada), não o tamanho da página.
  const naoLidosNoRecorte = useRecorte({ ...doRecorte, naoLidas: true, limite: 1 }, noCliente);
  const marcadosNoRecorte = useRecorte({ ...doRecorte, comEstrela: true, limite: 1 }, noCliente);

  const recorteDoGrupo = { escopo, situacao, canalId, filaId };
  // O Grupo segue no estado antigo: a busca o recorta aqui, pelo nome, como a api recorta a Conversa pelo título.
  const termo = busca.toLocaleLowerCase("pt-BR");
  const gruposDoRecorte = conversasAntigas.filter(
    (c) =>
      grupoNoRecorte(c, recorteDoGrupo, memberId) &&
      (termo === "" || (c.groupIdentifier?.name ?? c.title).toLocaleLowerCase("pt-BR").includes(termo)),
  );
  const gruposDaAba = gruposDoRecorte.filter((c) =>
    aba === "naoLidos" ? naoLidas(c, memberId) > 0 : aba === "marcados" ? c.starredBy.includes(memberId) : true,
  );

  const itens = ordenarItens(
    [...lista.itens.map(itemDoCrm), ...gruposDaAba.map((c) => itemDoGrupo(c, memberId))],
    ordem,
  );
  const total = lista.total + gruposDaAba.length;
  /*
    crm-09: com a lista em erro, nenhum número dela fica à vista — um contador
    velho ao lado de "não conseguimos carregar" afirma o que a tela não sabe.
  */
  const emErro = lista.erro !== undefined;
  /*
    U-099: o estado de erro (a leitura que falhou sem resposta própria da chave) é o que a lista mostra no lugar das
    Conversas; o painel ao lado fica sabendo, por efeito, e não afirma número enquanto ele durar.
  */
  const mostraOErro = emErro && !lista.carregada;
  useEffect(() => {
    aoMudarErro(mostraOErro);
  }, [mostraOErro, aoMudarErro]);
  const contagemDaAba = (qual: Aba): number | undefined => {
    if (emErro) return undefined;
    const contagem = qual === "naoLidos" ? naoLidosNoRecorte : qual === "marcados" ? marcadosNoRecorte : undefined;
    if (!contagem || contagem.erro !== undefined) return undefined;
    const grupos = qual === "naoLidos" ? gruposDoRecorte.filter((c) => naoLidas(c, memberId) > 0).length : gruposDoRecorte.filter((c) => c.starredBy.includes(memberId)).length;
    return contagem.total + grupos;
  };
  const haMais = !noCliente && lista.itens.length < lista.total && limite < LIMITES_CRM.paginaMaxima;

  /**
   * Estrela do Membro. Conversa do CRM: `PUT /conversas/:id/marcacao`, uma de cada
   * vez por Conversa (a ordem dos cliques é a ordem gravada) e cada clique parte
   * do valor que o anterior deixou; a recusa desfaz o que a tela mostrava. O
   * Grupo não tem Conversa nas tabelas e segue pela operação antiga.
   */
  const alternarEstrela = (item: ItemDaCaixa) => {
    if (item.origem === "grupo") {
      run((data, id) => toggleConversationStar(data, id, item.id));
      return;
    }
    const novo = !(marcadas[item.id] ?? item.estrela);
    const sem = (atual: Readonly<Record<string, boolean>>) =>
      Object.fromEntries(Object.entries(atual).filter(([id]) => id !== item.id));
    setMarcadas((atual) => ({ ...atual, [item.id]: novo }));
    filaDeGravacao.current[item.id] = (filaDeGravacao.current[item.id] ?? Promise.resolve())
      .then(() => marcarConversa(item.id, { estrela: novo }))
      .then(
        () => setMarcadas((atual) => (atual[item.id] === novo ? sem(atual) : atual)),
        () => setMarcadas(sem),
      );
  };

  /*
    "Mostrando 18 de 57" quando a página corta; com tudo à vista, só a contagem; e
    a ordem, quando não é a padrão. Na aba Não lidos a linha conta como a aba, uma
    fonte só para os dois números: o total é a contagem que a api relê ao abrir uma
    Conversa, e o cartão que acabou de ficar lido (continua na lista, sob o cursor)
    não entra na conta.
  */
  const totalDaLinha = aba === "naoLidos" ? (contagemDaAba("naoLidos") ?? total) : total;
  const naLinha = aba === "naoLidos" ? itens.filter((item) => item.naoLidas > 0).length : itens.length;
  const ordemNoResumo = ORDEM_NO_RESUMO[ordem];
  const cartoes = agruparPorContato(itens);
  // Com a mesma pessoa em mais de um Canal, a lista tem menos cartões que Conversas: a linha diz os dois números.
  const pessoas = cartoes.length < itens.length ? ` de ${contagem(cartoes.length, "pessoa", "pessoas")}` : "";
  const resumo = `${naLinha < totalDaLinha ? `Mostrando ${fmt.number(naLinha)} de ${fmt.number(totalDaLinha)}` : contagemDeConversas(totalDaLinha)}${pessoas}${
    ordemNoResumo ? ` · ${ordemNoResumo}` : ""
  }`;

  return (
    <>
      <div className="shrink-0">
        <Abas
          rotulo="Recorte da Caixa"
          transbordo
          abas={ABAS.map(({ value, label }) => {
            const contagem = contagemDaAba(value);
            return {
              chave: value,
              rotulo: label,
              ...(value !== "todos" && contagem !== undefined && contagem > 0 ? { contador: contagem } : {}),
            };
          })}
          ativa={aba}
          aoTrocar={aoTrocarAba}
        />

        {/*
          No lugar das caixas de seleção que não faziam nada (crm-11: não há ação
          em lote), o tamanho do recorte. Com filtro, o atalho para limpar.
        */}
        {lista.comDados && !emErro && itens.length > 0 ? (
          <p
            className="app-meta app-numero flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-1.5"
            style={{ borderBottom: "1px solid var(--linha-sutil)" }}
            data-resumo-da-lista=""
          >
            <span>{resumo}</span>
            {/*
              U-098: os filtros que valem, uma Pilula neutra cada, antes do "Limpar filtros" (sem × por pílula: o
              "Limpar filtros" e o diálogo Filtros são as saídas). Sem filtro, nada muda na linha.
              O nome do Canal e o da Fila vão a 200 caracteres e a coluna tem 24rem: a pílula não passa da linha
              (`min-w-0 max-w-full`, aqui e na fileira) e o nome corta com reticências, com o rótulo inteiro na dica
              (e o provedor, no Canal), como o cartão logo abaixo corta o mesmo nome. A entrelinha da letra pequena:
              com a `line-height: 1` da pílula, o corte comeria acento e cedilha.
            */}
            {filtrosAtivos.length > 0 ? (
              <span className="flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1" data-filtros-da-lista="">
                {filtrosAtivos.map((filtro) => (
                  <Pilula key={filtro.chave} className="min-w-0 max-w-full" {...(filtro.titulo ? { title: filtro.titulo } : {})}>
                    <TextoTruncado {...(filtro.titulo ? { titulo: filtro.titulo } : {})} style={{ lineHeight: "var(--app-xs-lh)" }}>
                      {filtro.rotulo}
                    </TextoTruncado>
                  </Pilula>
                ))}
                <SaidasDoRecorte busca={busca} aoLimparBusca={aoLimparBusca} temFiltro={temFiltro} aoLimparFiltros={aoLimparFiltros} variante="link" />
              </span>
            ) : (
              <SaidasDoRecorte busca={busca} aoLimparBusca={aoLimparBusca} temFiltro={temFiltro} aoLimparFiltros={aoLimparFiltros} variante="link" />
            )}
          </p>
        ) : null}
      </div>
      {/*
        A falha de uma chave SEM resposta própria (a primeira carga, ou a aba e o
        filtro recém-escolhidos) é o estado de erro, com "Tentar de novo": nunca a
        lista do recorte de antes, que `keepPreviousData` ainda segura.
      */}
      {mostraOErro ? (
        <div className="p-3">
          <EmptyState
            title="Não conseguimos carregar as Conversas agora."
            hint="Pode ser o servidor ou a conexão. A lista volta assim que a leitura der certo."
            action={
              <Button size="sm" onClick={lista.tentarDeNovo}>
                Tentar de novo
              </Button>
            }
          />
        </div>
      ) : lista.carregada && !emErro && itens.length === 0 ? (
        <div className="p-3">
          <VazioDaCaixa
            aba={aba}
            busca={busca}
            aoLimparBusca={aoLimparBusca}
            temFiltro={temFiltro}
            filtrosAtivos={filtrosAtivos}
            aoLimparFiltros={aoLimparFiltros}
          />
        </div>
      ) : (
        <>
          {/* crm-03: a releitura que falha NA MESMA chave não some em silêncio; a lista dela fica, dita como não atualizada. */}
          {emErro ? (
            <p
              role="status"
              className="app-sm flex items-center justify-between gap-2 px-3 py-1.5"
              style={{ background: "var(--aviso-lavado)", color: "var(--aviso)", borderBottom: "1px solid var(--linha)" }}
            >
              <span>Não foi possível atualizar a lista agora.</span>
              <Button variant="link" size="sm" onClick={lista.tentarDeNovo}>
                Tentar de novo
              </Button>
            </p>
          ) : null}
          <ul key={aba} className="cascata aparecer pilha-solta relative min-h-0 flex-1 overflow-y-auto p-2">
            {cartoes.map((cartao) => {
              /*
                Um cartão por Contato (agruparPorContato). Ele abre a Conversa que já está aberta, se for deste Contato,
                ou a principal; a prévia, a situação e os marcadores são dessa Conversa. As não lidas, a hora e a estrela
                são do cartão inteiro.
              */
              const item = cartao.conversas.find((c) => c.id === abertaId) ?? cartao.principal;
              const canal = canais.data?.itens.find((c) => c.id === item.canalId);
              const aberta = item.id === abertaId;
              const porLer = cartao.conversas.reduce((soma, c) => soma + c.naoLidas, 0);
              const atividadeEm = cartao.conversas.reduce((maisNova, c) => (c.atividadeEm > maisNova ? c.atividadeEm : maisNova), item.atividadeEm);
              const comEstrela = (c: ItemDaCaixa) => (c.origem === "crm" ? (marcadas[c.id] ?? c.estrela) : c.estrela);
              const marcada = cartao.conversas.some(comEstrela);
              // Marcado: a estrela sai de todas as Conversas do Contato que a têm; desmarcado, entra na que o cartão abre.
              const alternarEstrelaDoCartao = () => {
                if (marcada) for (const c of cartao.conversas.filter(comEstrela)) alternarEstrela(c);
                else alternarEstrela(item);
              };
              const canaisDoContato = canaisDoCartao(cartao.conversas, canais.data?.itens ?? []);
              // A janela fechada só importa a quem ainda vai responder: na Conversa resolvida o marcador seria ruído.
              const janelaExpirada = item.situacao !== "resolvida" && foraDaJanela(canal, item.ultimaRecebidaEm, agora);
              const idDaJanela = `${idBase}-janela-${item.id}`;
              /*
                A peça é o <li>, não o link: a estrela fica fora do link
                (interativo dentro de interativo não existe), mas pertence à
                mesma Conversa.
              */
              return (
                <li
                  key={cartao.chave}
                  className="item-solto relative"
                  data-alinhamento="topo"
                  data-destacado={aberta || porLer > 0 ? "true" : undefined}
                  data-recente={cartao.conversas.some((c) => c.id === recente) ? "true" : undefined}
                  style={{ paddingBlock: "var(--e-2)" }}
                >
                  <Link
                    href={`/crm/caixa-de-entrada/${item.id}${consulta !== "" ? `?${consulta}` : ""}`}
                    // U-095: abrir a Conversa marca a navegação: a barra de rota acende enquanto a próxima tela carrega.
                    onNavigate={() => marcarSeMuda(`/crm/caixa-de-entrada/${item.id}${consulta !== "" ? `?${consulta}` : ""}`)}
                    aria-current={aberta ? "page" : undefined}
                    aria-describedby={janelaExpirada ? idDaJanela : undefined}
                    className="flex min-w-0 flex-1 gap-2"
                  >
                    {/*
                      O rosto, sem selo: o Canal é dito uma vez só, na linha de baixo (crm-04, crm-05). U-125: decorativo,
                      porque o nome vem escrito ao lado (o link se chamava pelo nome duas vezes).
                    */}
                    <span className="shrink-0">
                      {item.rosto === "contato" ? (
                        <AvatarDoContato nome={item.nome} decorativo />
                      ) : item.rosto === "grupo" ? (
                        // Conversa de grupo (INV-GRP-05): quem fala é o Grupo, não um Contato por resolver.
                        <span
                          className="grid size-7 place-items-center rounded-full"
                          style={{ background: "var(--info-lavado)", color: "var(--info)" }}
                          title="Conversa de grupo"
                        >
                          <Icone de={Users} tamanho="xs" />
                        </span>
                      ) : (
                        <span
                          className="app-xs grid size-7 place-items-center rounded-full"
                          style={{ background: "var(--superficie-2)", color: "var(--texto-3)" }}
                        >
                          ?
                        </span>
                      )}
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-baseline gap-2">
                        <TextoTruncado
                          className={`app-base flex-1 ${porLer > 0 ? "font-semibold" : ""}`}
                          style={{ color: "var(--texto)" }}
                        >
                          {item.nome}
                        </TextoTruncado>
                        {/* `--texto-3`, não o do `app-meta`: sobre o cartão destacado (acento lavado) o meta ficava abaixo de 4,5:1 (crm-54). */}
                        <span className="app-meta app-numero shrink-0" style={{ color: "var(--texto-3)" }}>
                          {fmt.relative(atividadeEm)}
                        </span>
                      </span>
                      {item.previa !== "" ? (
                        <TextoTruncado className="app-sm mt-0.5" style={{ color: "var(--texto-3)" }}>
                          {item.previa}
                        </TextoTruncado>
                      ) : null}
                      {/*
                        A linha dos Canais é o ÚNICO lugar que os diz: no contraste de texto, `--texto-3` (crm-54). Um
                        ícone por Canal em que o Contato falou (pedido do dono, 2026-12-04): com Mensagem não lida ele
                        acende na cor do Canal e leva o número; sem nada novo, fica no cinza. Com um Canal só, o nome dele
                        vem escrito (D-16: dois WhatsApps têm o mesmo ícone, o nome é o que os separa); com vários, o nome
                        fica na dica e no texto para o leitor de tela.
                      */}
                      <span
                        className="app-meta mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5"
                        style={{ color: "var(--texto-3)", paddingInlineEnd: "var(--controle-h-sm)" }}
                      >
                        {canaisDoContato.map(({ canal: doContato, naoLidas: novas }) => {
                          const rotulo = rotuloDoCanal({ name: doContato.nome, channelType: doContato.tipo, provider: doContato.provedor });
                          const sozinho = canaisDoContato.length === 1;
                          const cores = COR_DO_CANAL[doContato.tipo];
                          return (
                            <span
                              key={doContato.id}
                              className="canal-do-cartao"
                              title={rotulo}
                              data-canal-do-cartao={doContato.tipo}
                              data-nao-lidas={novas > 0 ? "true" : undefined}
                              style={
                                {
                                  "--canal-cor": cores.cor,
                                  "--canal-lavado": cores.lavado,
                                  "--canal-borda": cores.borda,
                                  "--canal-sobre": cores.sobre,
                                } as CSSProperties
                              }
                            >
                              <IconeDoCanal tipo={doContato.tipo} tamanho="xs" {...(novas > 0 ? { style: { color: cores.cor } } : {})} />
                              {sozinho ? <TextoTruncado titulo={rotulo}>{doContato.nome}</TextoTruncado> : null}
                              <span className="sr-only">{`${sozinho ? "" : ` ${doContato.nome}`}, ${PROVEDORES[doContato.provedor].rotulo}`}</span>
                              {novas > 0 ? (
                                <span className="canal-do-cartao-numero app-numero">
                                  {fmt.number(novas)}
                                  <span className="sr-only">{novas === 1 ? " não lida" : " não lidas"}</span>
                                </span>
                              ) : null}
                            </span>
                          );
                        })}
                        {/* A situação só quando muda o que fazer: "aberta" é o normal da Caixa. */}
                        {item.situacao !== "aberta" ? (
                          <Pilula cor={item.situacao === "pendente" ? "var(--cor-cxe-pendente)" : "var(--cor-cxe-resolvida)"}>
                            {CONVERSATION_STATE_LABEL[item.situacao] ?? item.situacao}
                          </Pilula>
                        ) : null}
                        {item.semContatoResolvido ? (
                          <ConditionMarker tone="warning">sem Contato resolvido</ConditionMarker>
                        ) : null}
                        {item.adiada ? <ConditionMarker>adiada</ConditionMarker> : null}
                        {janelaExpirada && canal ? (
                          <ConditionMarker tone="warning" title={explicacaoDaJanela(canal)}>
                            janela expirada
                          </ConditionMarker>
                        ) : null}
                      </span>
                    </span>
                  </Link>
                  {janelaExpirada && canal ? (
                    <span id={idDaJanela} hidden>
                      {explicacaoDaJanela(canal)}
                    </span>
                  ) : null}

                  {/*
                    A estrela no hover, no foco, marcada e no toque (controles.css, bloco do
                    WP3). É um alternador: o nome é fixo e diz DE QUAL Conversa (a lista tem
                    vinte estrelas fora dos links), e o estado fica só no `aria-pressed`
                    ("Desmarcar, pressionado" era um sinal duplo).
                  */}
                  <span className="estrela-da-conversa" data-no-cartao="">
                    <BotaoDeIcone
                      rotulo={`Marcar a Conversa com ${item.nome}`}
                      icone={Star}
                      pressionado={marcada}
                      onClick={alternarEstrelaDoCartao}
                    />
                  </span>
                </li>
              );
            })}
            {haMais ? (
              <li className="grid place-items-center py-2">
                <Button variant="ghost" onClick={() => setPaginas((atual) => atual + 1)}>
                  Mostrar mais
                </Button>
              </li>
            ) : null}
          </ul>
        </>
      )}
    </>
  );
}

/** O título da coluna diz o recorte: quem chega pelo atalho "Caixa de entrada" do Comercial vê "Minhas Conversas". */
export function scopeTitle(scope: string): string {
  if (scope === "minhas") return "Minhas Conversas";
  if (scope === "semAtribuido") return "Conversas sem ninguém atribuído";
  if (scope === "semFila") return "Conversas sem Fila";
  if (scope === "adiadas") return "Conversas adiadas";
  return "Caixa de Entrada da equipe";
}

export function matchesScope(conversation: ConversaDeGrupo, scope: string, memberId: string): boolean {
  if (scope === "minhas") {
    return conversation.assignee?.kind === "member" && conversation.assignee.id === memberId;
  }
  if (scope === "semAtribuido") return conversation.assignee === undefined;
  if (scope === "semFila") return conversation.queueId === undefined;
  if (scope === "adiadas") return conversation.snooze !== undefined;
  return true;
}
