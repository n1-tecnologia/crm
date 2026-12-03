"use client";

/**
 * T49 — Lixeira.
 *
 * A4.2 — `naLixeira` is a state of the record, not a place it moved to: what is
 * here still belongs to its container, and restoring returns it to the state it
 * had before (`lifecycleBeforeTrash`), not always to `ativo`.
 *
 * The retention countdown is the only thing that makes this screen urgent, so
 * it is computed per record and shown as days remaining, not as a raw date.
 *
 * 15-14 (UCR-07) — Contatos, Empresas, Negócios e Conversas vêm das rotas REST do
 * CRM (`GET /<recurso>?estado=na_lixeira`) e voltam por `POST /<recurso>/:id/restaurar`
 * (T-15-36: quem decide é a api, não o store). O resto (Tarefas, Espaços, Pastas,
 * Listas, Agentes, Automações) segue do store e das operações de hoje. Os resumos de
 * Contato, Empresa e Negócio não trazem o instante em que foram à lixeira: "Enviado
 * em" e a contagem usam `atualizadoEm`, que não muda depois que o registro está lá.
 *
 * WP4 (escritor-A-25, escritor-B-31, fin-48, escritor-C-15) — com centenas de itens:
 *  - busca pelo nome, filtro por família e "Mostrar mais" (a página não desenha tudo);
 *  - `?origem=<id>` (o link "Ver na lixeira" do Espaço, da Pasta e da faixa da Tarefa)
 *    abre recortada pelo contêiner: ele mesmo e tudo o que veio de dentro dele, com o
 *    recorte à vista e "Ver toda a lixeira" para tirá-lo;
 *  - "Restaurar" é a ação da linha, com o nome do registro no nome acessível, e a frase
 *    de cada família vai na Dica do botão (antes ela se repetia em toda linha);
 *    "Eliminar agora" (desde a P3-8, "Excluir permanentemente") mora no ⋯ da linha da Tarefa, a única
 *    família que sai de vez antes do prazo, em vermelho, com confirmação (nas outras, o ⋯ seria um
 *    menu de um item morto);
 *  - a linha restaurada FICA no lugar ("Restaurado", com "Abrir"): a de baixo não sobe
 *    para debaixo do cursor, e um segundo clique não age em outro registro; as contagens
 *    contam só o que segue na lixeira;
 *  - de onde veio (Espaço › Pasta › Lista) e "30 dias" numa linha só.
 *
 * Na fusão dos pacotes do pente fino: os avisos flutuam no pé do corpo (`AvisosFlutuantes`,
 * a regra do WP5): no fluxo, o aviso de cada "Restaurar" entrava acima da lista e descia as
 * linhas, o contrário da linha que fica no lugar (e restaurar um Contato aqui empurrava a tela,
 * e em /crm/contatos?estado=lixeira não). A busca é a busca DA TELA (`data-atalho-busca`, WP2):
 * o "/" a foca em vez de levar a pessoa para /buscar.
 *
 * Segunda passada · G5:
 *  - U-228: as famílias do estado que têm "Enviar à lixeira" e não apareciam aqui (Flow,
 *    Documento, Grupo, Comunidade e Link de Captação) entram, com o Restaurar pela operação
 *    de cada uma; `?familia=Flow` abre recortada pela família (o "Ver na lixeira" dos Flows);
 *  - U-259: Contato, Empresa e Negócio ganham o ⋯ "Ações de {nome}" com "Excluir
 *    permanentemente", o diálogo da página (`useExclusaoNaLista`, com a conferência do que
 *    impede). O Restaurar dessas linhas ficou como era (não é o do `AcoesDaLinhaDaLixeira`,
 *    que não diz de qual registro é);
 *  - U-264: "Eliminar agora" confirma com o vermelho CHEIO (`irreversivel`) e "Eliminar para
 *    sempre" (desde a P3-8, "Excluir permanentemente"), a frase diz o que fica e onde, e a linha sem
 *    eliminação diz o porquê na Dica;
 *  - o prazo é o do domínio: só a Tarefa sai sozinha depois dele (`purgeExpiredTasks`); as
 *    outras famílias dizem "sem prazo", e não uma contagem que nunca chega a lugar nenhum.
 *
 * Terceira passada · P3-8:
 *  - r2-escritor-a-1-01: um verbo só para apagar sem volta, o do CRM. O "Eliminar agora" da Tarefa
 *    virou "Excluir permanentemente" (o item, a confirmação e o aviso), como Contato, Empresa e
 *    Negócio na mesma tabela; o texto do topo, o vazio e a Dica sem exclusão dizem "excluir de vez".
 *    O gatilho do ⋯ da Tarefa também é o das linhas do CRM, "Ações de {nome}" (era "Mais ações de").
 *    O Registro do domínio continua "Tarefa eliminada" (Auditoria) até o domínio mudar;
 *  - U-235 (d): o Contato que absorveu outro numa mesclagem tem o "Excluir permanentemente"
 *    desligado com a frase (`useSobreviventesDaMesclagem`), e a nota genérica da mesclagem saiu.
 *
 * Fase 18 (D-18-09, D-18-07) — a carga normal do Espaço não traz mais o que está na lixeira: ao abrir,
 * a tela pede `GET /estado/inativos?parte=tudo` (`useInativos`) e mostra o esqueleto enquanto não chega.
 * Restaurar e eliminar só ficam à mão depois da fatia (T-18-18): o gesto local roda sobre o registro, e
 * sem ele a cópia recusaria por falta do registro, uma recusa falsa. O servidor continua a autoridade.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useData, useRun } from "@/dados/store";
import { useInativos } from "@/dados/inativos";
import { EsqueletoDeTela } from "@/design/esqueletos";
import {
  enviarComunidadeALixeira,
  enviarDocumentoALixeira,
  enviarFlowALixeira,
  enviarGrupoALixeira,
  enviarLinkALixeira,
  restaurarComunidadeDaLixeira,
  restaurarDocumento,
  restaurarFlowDaLixeira,
  restaurarGrupoDaLixeira,
  restaurarLinkDaLixeira,
  restoreAgent,
  restoreAutomation,
  restoreContainer,
  restoreDoc,
  restoreList,
  restoreTask,
  purgeTask,
  trashContainer,
  trashDoc,
  trashTask,
} from "@n1/dominio/operations";
import { containerPath, effectiveListConfig } from "@n1/dominio/derive";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type { DataState, OperationResult } from "@n1/dominio/state";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { excluirContatoPermanentemente, restaurarContato, useContatos } from "@/dados/crm/contatos";
import { restaurarConversa, useConversas } from "@/dados/crm/conversas";
import { excluirEmpresaPermanentemente, restaurarEmpresa, useEmpresas } from "@/dados/crm/empresas";
import { excluirNegocioPermanentemente, restaurarNegocio, useNegocios } from "@/dados/crm/negocios";
import { usePodeNoCrm } from "@/dados/crm/sessao";
import { useExclusaoNaLista, type AlvoDaExclusao } from "@/features/crm/ciclo-de-vida";
import {
  ConferenciaDaEmpresa,
  ConferenciaDoContato,
  FRASE_DO_CONTATO_QUE_ABSORVEU,
  useSobreviventesDaMesclagem,
} from "@/features/crm/conferencia-de-exclusao";
import { normalizar } from "@/features/estrutura/mencoes";
import { useFormat } from "@/features/shell/use-format";
import {
  ActionMenu,
  AvisosFlutuantes,
  BarraDeFiltros,
  Button,
  ConfirmDialog,
  concordar,
  contagem,
  CorpoDeTela,
  Dica,
  EmptyState,
  Icone,
  limparMotivoDoDominio,
  PageHeader,
  Pilula,
  Section,
  Select,
  TextoTruncado,
  Toast,
} from "@/features/shell/ui";
import { FAMILIA_DO_FLOW, PARAMETRO_DA_FAMILIA } from "@/features/ferramentas/ver-na-lixeira";

/** As famílias do CRM que se excluem de vez daqui (o ⋯ "Excluir permanentemente"). */
type ExclusaoDoCrm = "contato" | "empresa" | "negocio";

interface TrashedRow {
  readonly id: string;
  readonly family: string;
  /**
   * A chave INTERNA de quem restaura e desfaz, quando a família que a pessoa lê não basta para distingui-lo: o Documento da
   * Estrutura (Fase 19) e o do Conhecimento (U-228) se chamam «Documento» na tela. Sem ela, vale a família.
   */
  readonly tipo?: string;
  /** O gênero da família, para "Restaurado"/"Restaurada" e "excluído"/"excluída". */
  readonly genero: "m" | "f";
  readonly name: string;
  readonly href?: string;
  readonly trashedAt?: string;
  /** De onde veio: o caminho na Estrutura ("Comercial › Prospecção"). */
  readonly origem?: string;
  /** Os ids desse caminho (o Espaço, as Pastas, a Lista): o recorte `?origem=` casa por eles. */
  readonly origemIds?: readonly string[];
  /** Só a Tarefa tem prazo: passado ele, a agenda da Lista a elimina de vez. As outras famílias ficam até alguém restaurar. */
  readonly prazo?: true;
  readonly restoreHint: string;
  /** Só as famílias do CRM: restaura pela rota REST (a api recusa quando não pode). */
  readonly restaurarNoCrm?: () => Promise<unknown>;
  /** Contato, Empresa e Negócio: o ⋯ da linha exclui de vez. */
  readonly excluirNoCrm?: ExclusaoDoCrm;
}

/** Os resumos do CRM na lixeira pedem a maior página: a Lixeira lista tudo, e diz quando não coube. */
const PAGINA_DA_LIXEIRA = { estado: "na_lixeira", limite: LIMITES_CRM.paginaMaxima } as const;

/** Quantas linhas a tela desenha antes do "Mostrar mais". */
const POR_PAGINA = 50;

/** O `tipo` do Documento da Estrutura (Fase 19, `state.docs`): o «Documento» do Conhecimento (`state.documents`) usa a família. */
const TIPO_DO_DOC = "Doc";

/** A chave de quem restaura e desfaz uma linha: o `tipo`, ou a família quando ela já distingue. */
const tipoDe = (row: Pick<TrashedRow, "family" | "tipo">) => row.tipo ?? row.family;

/** Os tipos que voltam ao estado de antes e podem voltar à lixeira num "Desfazer". */
const DESFAZ_NA_HORA = new Set(["Tarefa", "Espaço", "Pasta", "Lista", TIPO_DO_DOC, FAMILIA_DO_FLOW, "Documento", "Grupo", "Comunidade", "Link de Captação"]);

/**
 * U-264: na linha que não sai de vez daqui, a Dica do Restaurar diz por quê (não há ⋯). Terceira passada · P3-8
 * (r2-escritor-a-1-01): com o verbo único da Lixeira, "excluir" (era "Não se elimina daqui").
 */
const SEM_EXCLUSAO = "Não se exclui daqui: só a Tarefa, o Contato, a Empresa e o Negócio saem de vez pela lixeira.";

const chaveDe = (row: TrashedRow) => `${row.family}-${row.id}`;

/** "1 dia", "30 dias": o número em pt-BR e o plural da contagem da casca (U-064). */
const dias = (n: number) => contagem(n, "dia", "dias");

const restaurado = (row: Pick<TrashedRow, "genero">) => (row.genero === "m" ? "Restaurado" : "Restaurada");

/** "Comercial › Clientes" — os nomes do caminho de um contêiner, sem o próprio. */
function caminhoDe(state: DataState, tipo: "space" | "folder" | "list", id: string, comOProprio = false): string | undefined {
  const caminho = containerPath(state, tipo, id);
  const nos = comOProprio ? caminho : caminho.slice(0, -1);
  return nos.length > 0 ? nos.map((n) => n.name).join(" › ") : undefined;
}

/** Os ids do caminho de um contêiner, sem o próprio: o recorte `?origem=` casa por eles. */
function idsDoCaminho(state: DataState, tipo: "folder" | "list", id: string): readonly string[] {
  return containerPath(state, tipo, id)
    .slice(0, -1)
    .map((n) => n.id);
}

/** O parâmetro do recorte por contêiner: `/configuracoes/lixeira?origem=<id do Espaço, da Pasta ou da Lista>`. */
const PARAMETRO_DA_ORIGEM = "origem";

export default function LixeiraPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const run = useRun();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ readonly texto: string; readonly href?: string; readonly desfazer?: () => void } | null>(null);
  const [now] = useState(() => Date.now());
  const contatosNaLixeira = useContatos(PAGINA_DA_LIXEIRA);
  const empresasNaLixeira = useEmpresas(PAGINA_DA_LIXEIRA);
  const negociosNaLixeira = useNegocios(PAGINA_DA_LIXEIRA);
  const conversasNaLixeira = useConversas(PAGINA_DA_LIXEIRA);
  // Restaurações em andamento: o botão espera a resposta, então um segundo clique não manda outra gravação.
  const emAndamento = useRef(new Set<string>());
  const [restaurando, setRestaurando] = useState<ReadonlySet<string>>(new Set());
  // PARD-10: excluir de vez antes do prazo ("Excluir permanentemente", P3-8): só Tarefa, das famílias do store; definitivo, por isso confirma.
  const [eliminando, setEliminando] = useState<TrashedRow | null>(null);
  // As linhas restauradas nesta visita: ficam no lugar, marcadas, até a pessoa sair da tela.
  const [restaurados, setRestaurados] = useState<ReadonlyMap<string, TrashedRow>>(new Map());
  // O foco vai ao "Abrir" da linha restaurada (o botão que tinha o foco sumiu).
  const [focarAbrir, setFocarAbrir] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  // O recorte por contêiner e o por família vêm do endereço (os links "Ver na lixeira"); a família, só na chegada.
  const query = useSearchParams();
  const [familia, setFamilia] = useState(() => query.get(PARAMETRO_DA_FAMILIA) ?? "");
  const [mostradas, setMostradas] = useState(POR_PAGINA);
  const router = useRouter();
  const pathname = usePathname();
  // Um id que não é de Espaço, Pasta ou Lista conhecidos não recorta nada (a Lixeira inteira, como sem o parâmetro).
  const idDaOrigem = query.get(PARAMETRO_DA_ORIGEM);
  const conteinerDaOrigem = idDaOrigem
    ? (state.spaces.find((s) => s.id === idDaOrigem) ?? state.folders.find((f) => f.id === idDaOrigem) ?? state.lists.find((l) => l.id === idDaOrigem))
    : undefined;
  const verTodaALixeira = () => {
    const next = new URLSearchParams(query.toString());
    next.delete(PARAMETRO_DA_ORIGEM);
    router.replace(next.size > 0 ? `${pathname}?${next}` : pathname, { scroll: false });
    setMostradas(POR_PAGINA);
  };

  // U-259: excluir de vez um registro do CRM pela linha. O diálogo é da página (fora da `<tr>`, Lei 2), confere antes o
  // que impede e devolve o foco ao ⋯ da linha vizinha; o Papel desliga o item com o motivo, a recusa de verdade é da api.
  const aoExcluirDoCrm = (genero: "m" | "f") => (alvo: AlvoDaExclusao) => {
    setError(null);
    setNotice({ texto: `${alvo.rotulo} ${genero === "m" ? "excluído" : "excluída"} permanentemente.` });
  };
  const exclusaoDeContato = useExclusaoNaLista({
    tipo: "contato",
    excluir: (id) => excluirContatoPermanentemente(id),
    aoExcluir: aoExcluirDoCrm("m"),
    conferir: (id, aoConferir) => <ConferenciaDoContato contatoId={id} acao="permanente" aoConferir={aoConferir} />,
  });
  const exclusaoDeEmpresa = useExclusaoNaLista({
    tipo: "empresa",
    excluir: (id) => excluirEmpresaPermanentemente(id),
    aoExcluir: aoExcluirDoCrm("f"),
    conferir: (id, aoConferir) => <ConferenciaDaEmpresa empresaId={id} acao="permanente" aoConferir={aoConferir} />,
  });
  const exclusaoDeNegocio = useExclusaoNaLista({
    tipo: "negocio",
    excluir: (id) => excluirNegocioPermanentemente(id),
    aoExcluir: aoExcluirDoCrm("m"),
  });
  const exclusoes = { contato: exclusaoDeContato, empresa: exclusaoDeEmpresa, negocio: exclusaoDeNegocio } as const;
  // A recusa do Papel vem pronta do domínio (`podeNoCrm`): sai sem o código da regra (U-064).
  const semExcluir = {
    contato: limparMotivoDoDominio(usePodeNoCrm("excluir_permanentemente", "contato")),
    empresa: limparMotivoDoDominio(usePodeNoCrm("excluir_permanentemente", "empresa")),
    negocio: limparMotivoDoDominio(usePodeNoCrm("excluir_permanentemente", "negocio")),
  } as const;
  // P3-8 (U-235 d, §10): o Contato que absorveu outro numa mesclagem não sai de vez; o Papel vem antes.
  const sobreviventes = useSobreviventesDaMesclagem();

  useEffect(() => {
    if (!focarAbrir) return;
    document.getElementById(`abrir-restaurado-${focarAbrir}`)?.focus();
  }, [focarAbrir]);

  const inativos = useInativos("tudo", undefined, true);

  const retentionDays = state.workspace.trashPolicy.retentionDays;

  const rows: readonly TrashedRow[] = [
    ...state.tasks
      .filter((task) => task.lifecycle === "naLixeira")
      .map((task) => {
        const caminho = effectiveListConfig(state, task.listId)?.path ?? [];
        const lista = caminho.length > 0 ? caminho.map((n) => n.name).join(" › ") : undefined;
        return {
          id: task.id,
          family: "Tarefa",
          genero: "f" as const,
          name: task.title,
          href: `/estrutura/tarefas/${task.id}`,
          trashedAt: task.trashedAt,
          ...(lista ? { origem: lista } : {}),
          origemIds: caminho.map((n) => n.id),
          prazo: true as const,
          restoreHint: "Volta ao estado que tinha antes de ir à lixeira.",
        };
      }),
    ...state.spaces
      .filter((space) => space.lifecycle === "naLixeira")
      .map((space) => ({
        id: space.id,
        family: "Espaço",
        genero: "m" as const,
        name: space.name,
        href: `/estrutura/espacos/${space.id}`,
        trashedAt: space.trashedAt,
        restoreHint: "Volta com as Pastas, Listas e Tarefas que foram à lixeira junto com ele.",
      })),
    ...state.folders
      .filter((folder) => folder.lifecycle === "naLixeira")
      .map((folder) => {
        const origem = caminhoDe(state, "folder", folder.id);
        return {
          id: folder.id,
          family: "Pasta",
          genero: "f" as const,
          name: folder.name,
          href: `/estrutura/pastas/${folder.id}`,
          trashedAt: folder.trashedAt,
          ...(origem ? { origem } : {}),
          origemIds: idsDoCaminho(state, "folder", folder.id),
          restoreHint: "Volta com as Listas e Tarefas que foram à lixeira junto com ela; o Espaço acima precisa estar fora da lixeira.",
        };
      }),
    ...state.lists
      .filter((list) => list.lifecycle === "naLixeira")
      .map((list) => {
        const origem = caminhoDe(state, "list", list.id);
        return {
          id: list.id,
          family: "Lista",
          genero: "f" as const,
          name: list.name,
          href: `/estrutura/listas/${list.id}`,
          trashedAt: list.trashedAt,
          ...(origem ? { origem } : {}),
          origemIds: idsDoCaminho(state, "list", list.id),
          restoreHint: "Volta com as Tarefas que foram à lixeira junto com ela; as que já estavam lá antes continuam lá.",
        };
      }),
    // Fase 19 (D-19-11): o Documento é folha de Espaço ou Pasta; `docs` ausente (api sem a coleção) é lista vazia. A família que
    // a pessoa lê é «Documento», a mesma do Documento do Conhecimento (U-228, mais abaixo); `tipo` (interno) os separa na hora de
    // restaurar e de desfazer.
    ...(state.docs ?? [])
      .filter((doc) => doc.lifecycle === "naLixeira")
      .map((doc) => {
        const origem = caminhoDe(state, doc.parentType, doc.parentId, true);
        return {
          id: doc.id,
          family: "Documento",
          tipo: TIPO_DO_DOC,
          genero: "m" as const,
          name: doc.title,
          href: `/estrutura/documentos/${doc.id}`,
          trashedAt: doc.trashedAt,
          ...(origem ? { origem } : {}),
          origemIds: containerPath(state, doc.parentType, doc.parentId).map((n) => n.id),
          restoreHint: "Volta para o Espaço ou a Pasta onde estava; se ele também estiver na lixeira, restaure-o antes.",
        };
      }),
    ...(contatosNaLixeira.data?.itens ?? []).map((contato) => ({
      id: contato.id,
      family: "Contato",
      genero: "m" as const,
      name: contato.nomeDeExibicao,
      href: `/crm/contatos/${contato.id}`,
      trashedAt: contato.atualizadoEm,
      restoreHint: "Volta ao estado que tinha antes. Uma Mensagem recebida também o traz de volta automaticamente.",
      restaurarNoCrm: () => restaurarContato(contato.id),
      excluirNoCrm: "contato" as const,
    })),
    ...(empresasNaLixeira.data?.itens ?? []).map((empresa) => ({
      id: empresa.id,
      family: "Empresa",
      genero: "f" as const,
      name: empresa.nomeDeExibicao,
      href: `/crm/empresas/${empresa.id}`,
      trashedAt: empresa.atualizadoEm,
      restoreHint: "Os Vínculos foram encerrados na lixeira e ficam no histórico; ela volta com um Contato admin indicado na ficha.",
      restaurarNoCrm: () => restaurarEmpresa(empresa.id),
      excluirNoCrm: "empresa" as const,
    })),
    ...(negociosNaLixeira.data?.itens ?? []).map((negocio) => ({
      id: negocio.id,
      family: "Negócio",
      genero: "m" as const,
      name: negocio.titulo,
      href: `/crm/negocios/${negocio.id}`,
      trashedAt: negocio.atualizadoEm,
      restoreHint: "Volta ao Funil e à Etapa que ocupava; se a Etapa foi removida, volta à primeira e o Registro diz de onde veio.",
      restaurarNoCrm: () => restaurarNegocio(negocio.id),
      excluirNoCrm: "negocio" as const,
    })),
    ...(conversasNaLixeira.data?.itens ?? []).map((conversa) => ({
      id: conversa.id,
      family: "Conversa",
      genero: "f" as const,
      name: conversa.titulo,
      href: `/crm/caixa-de-entrada/${conversa.id}`,
      trashedAt: conversa.naLixeiraEm ?? conversa.atualizadoEm,
      restoreHint: "Volta resolvida, com as Mensagens que nunca saíram.",
      restaurarNoCrm: () => restaurarConversa(conversa.id),
    })),
    ...state.agents
      .filter((agent) => agent.lifecycle === "naLixeira")
      .map((agent) => ({
        id: agent.id,
        family: "Agente",
        genero: "m" as const,
        name: agent.name,
        href: `/ia/agentes/${agent.id}`,
        trashedAt: agent.trashedAt,
        restoreHint: "As Concessões de Habilidade voltam com ele.",
      })),
    ...state.automations
      .filter((automation) => automation.lifecycle === "naLixeira")
      .map((automation) => ({
        id: automation.id,
        family: "Automação",
        genero: "f" as const,
        name: automation.name,
        href: `/ia/automacoes/${automation.id}`,
        trashedAt: automation.trashedAt,
        restoreHint: "Volta pausada: reativar é um ato separado.",
      })),
    // U-228: as famílias das Ferramentas e do Conhecimento que têm "Enviar à lixeira".
    ...state.flows
      .filter((flow) => flow.lifecycle === "naLixeira")
      .map((flow) => ({
        id: flow.id,
        family: FAMILIA_DO_FLOW,
        genero: "m" as const,
        name: flow.nome,
        href: `/ferramentas/flows?lixeira=1&flow=${flow.id}`,
        trashedAt: flow.trashedAt,
        restoreHint: "Volta ao estado que tinha antes, com as Versões; o que já foi publicado no provedor não muda.",
      })),
    ...state.documents
      .filter((documento) => documento.lifecycle === "naLixeira")
      .map((documento) => {
        const colecao = state.collections.find((c) => c.id === documento.collectionId);
        return {
          id: documento.id,
          family: "Documento",
          genero: "m" as const,
          name: documento.title,
          href: `/ia/conhecimento/documentos/${documento.id}`,
          trashedAt: documento.trashedAt,
          ...(colecao ? { origem: `Coleção ${colecao.name}` } : {}),
          restoreHint: "Volta ao estado que tinha antes; a Coleção dele precisa estar fora da lixeira.",
        };
      }),
    ...state.grupos
      .filter((grupo) => grupo.lifecycle === "naLixeira")
      .map((grupo) => ({
        id: grupo.id,
        family: "Grupo",
        genero: "m" as const,
        name: grupo.nome,
        href: `/ferramentas/grupos/${grupo.id}`,
        trashedAt: grupo.trashedAt,
        restoreHint: "Volta ao estado que tinha antes; sincronize antes de usar uma Ferramenta externa com ele.",
      })),
    ...state.comunidades
      .filter((comunidade) => comunidade.lifecycle === "naLixeira")
      .map((comunidade) => ({
        id: comunidade.id,
        family: "Comunidade",
        genero: "f" as const,
        name: comunidade.nome,
        href: `/ferramentas/comunidades/${comunidade.id}`,
        trashedAt: comunidade.trashedAt,
        restoreHint: "Volta ao estado que tinha antes; sincronize antes de usar uma Ferramenta externa com ela.",
      })),
    ...state.linksDeCaptacao
      .filter((link) => link.lifecycle === "naLixeira")
      .map((link) => ({
        id: link.id,
        family: "Link de Captação",
        genero: "m" as const,
        name: link.nome,
        href: "/ferramentas/grupos",
        trashedAt: link.trashedAt,
        origem: `/l/${link.slug}`,
        // O domínio (`restaurarLinkDaLixeira`) devolve o Link ao estado de antes (o inativo volta inativo) e recusa a
        // restauração inteira enquanto outro Link ocupa o mesmo endereço: a Dica não promete que ele volta a encaminhar.
        restoreHint: `Volta ao estado que tinha antes. Se outro Link passou a usar /l/${link.slug}, a restauração é recusada até o endereço ficar livre.`,
      })),
  ];

  const consultasDoCrm = [contatosNaLixeira, empresasNaLixeira, negociosNaLixeira, conversasNaLixeira];
  const carregandoCrm = consultasDoCrm.some((consulta) => consulta.isLoading);
  const recusaDaLista = consultasDoCrm.find((consulta) => consulta.error !== undefined)?.error;
  // A página do CRM tem teto; se a lixeira passar dele, a tela diz quantos faltam em vez de fingir que é tudo.
  const foraDaPagina = consultasDoCrm.reduce(
    (soma, consulta) => soma + Math.max(0, (consulta.data?.total ?? 0) - (consulta.data?.itens.length ?? 0)),
    0,
  );

  // O que ainda está na lixeira, mais o que foi restaurado nesta visita (no mesmo lugar, pela data).
  const naLixeira = new Set(rows.map(chaveDe));
  const todas = [...rows, ...[...restaurados.values()].filter((row) => !naLixeira.has(chaveDe(row)))];
  const sorted = [...todas].sort((a, b) => (b.trashedAt ?? "").localeCompare(a.trashedAt ?? ""));
  // A família pedida pelo endereço fica no filtro mesmo sem nenhum registro dela (o vazio diz que não há).
  const familias = [...new Set([...rows.map((row) => row.family), ...(familia ? [familia] : [])])].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const termo = normalizar(busca.trim());
  const daOrigem = (row: TrashedRow) => !conteinerDaOrigem || row.id === conteinerDaOrigem.id || (row.origemIds?.includes(conteinerDaOrigem.id) ?? false);
  const filtradas = sorted.filter(
    (row) =>
      daOrigem(row) && (familia === "" || row.family === familia) && (termo === "" || normalizar(`${row.name} ${row.origem ?? ""}`).includes(termo)),
  );
  const visiveis = filtradas.slice(0, mostradas);
  // As contagens contam só o que SEGUE na lixeira: a linha restaurada nesta visita fica no lugar, mas não conta.
  const seguemNaLixeira = (lista: readonly TrashedRow[]) => lista.filter((row) => naLixeira.has(chaveDe(row))).length;
  const filtradasNaLixeira = seguemNaLixeira(filtradas);

  const daysLeft = (trashedAt?: string): number | null => {
    if (!trashedAt) return null;
    const elapsed = (now - Date.parse(trashedAt)) / 86_400_000;
    return Math.max(0, Math.ceil(retentionDays - elapsed));
  };

  const rotuloRestaurado = (row: TrashedRow): string => `${row.family} ${restaurado(row).toLocaleLowerCase("pt-BR")}: ${row.name}.`;

  const marcarRestaurado = (row: TrashedRow) => {
    setRestaurados((atual) => new Map(atual).set(chaveDe(row), row));
    setFocarAbrir(chaveDe(row));
  };

  /** A volta à lixeira de cada família do store que se desfaz na hora (o "Desfazer" do aviso). */
  const voltaALixeira: Record<string, (data: DataState, memberId: string, id: string) => OperationResult<unknown>> = {
    Tarefa: (data, memberId, id) => trashTask(data, memberId, id),
    Espaço: (data, memberId, id) => trashContainer(data, memberId, "space", id),
    Pasta: (data, memberId, id) => trashContainer(data, memberId, "folder", id),
    Lista: (data, memberId, id) => trashContainer(data, memberId, "list", id),
    [FAMILIA_DO_FLOW]: (data, memberId, id) => enviarFlowALixeira(data, memberId, id),
    [TIPO_DO_DOC]: (data, memberId, id) => trashDoc(data, memberId, id),
    Documento: (data, memberId, id) => enviarDocumentoALixeira(data, memberId, id),
    Grupo: (data, memberId, id) => enviarGrupoALixeira(data, memberId, id),
    Comunidade: (data, memberId, id) => enviarComunidadeALixeira(data, memberId, id),
    "Link de Captação": (data, memberId, id) => enviarLinkALixeira(data, memberId, id),
  };

  /** "Desfazer" de uma restauração: a mesma família volta à lixeira. Só as do store, que gravam na hora. */
  const desfazerDe = (row: TrashedRow): (() => void) | undefined => {
    const devolver = voltaALixeira[tipoDe(row)];
    if (!DESFAZ_NA_HORA.has(tipoDe(row)) || !devolver) return undefined;
    return () => {
      const result = run((data, memberId): OperationResult<unknown> => devolver(data, memberId, row.id));
      if (result.ok) {
        setError(null);
        setNotice({ texto: `${row.name} voltou para a lixeira.` });
        setRestaurados((atual) => {
          const proximo = new Map(atual);
          proximo.delete(chaveDe(row));
          return proximo;
        });
      } else {
        setNotice(null);
        setError(result.error);
      }
    };
  };

  /** CRM: a rota decide. Recusa da api (segunda restauração, Empresa sem admin…) vai para o aviso, e a lista não é relida. */
  const restoreNoCrm = async (row: TrashedRow, restaurar: () => Promise<unknown>) => {
    const chave = chaveDe(row);
    if (emAndamento.current.has(chave)) return;
    emAndamento.current.add(chave);
    setRestaurando(new Set(emAndamento.current));
    try {
      await restaurar();
      setError(null);
      setNotice({ texto: rotuloRestaurado(row), ...(row.href ? { href: row.href } : {}) });
      marcarRestaurado(row);
    } catch (erro) {
      setNotice(null);
      const mensagem = erro instanceof Error ? erro.message : "Não foi possível restaurar.";
      setError(erro instanceof ErroDeApi && erro.codigo === "EMPRESA_SEM_ADMIN" ? `${mensagem} Abra a ficha da Empresa para escolher o admin.` : mensagem);
    } finally {
      emAndamento.current.delete(chave);
      setRestaurando(new Set(emAndamento.current));
    }
  };

  const restore = (row: TrashedRow) => {
    if (row.restaurarNoCrm) {
      void restoreNoCrm(row, row.restaurarNoCrm);
      return;
    }
    const restoreOf: Record<string, (data: DataState, memberId: string) => OperationResult<unknown>> = {
      Tarefa: (data, memberId) => restoreTask(data, memberId, row.id),
      Espaço: (data, memberId) => restoreContainer(data, memberId, "space", row.id),
      Pasta: (data, memberId) => restoreContainer(data, memberId, "folder", row.id),
      Lista: (data, memberId) => restoreList(data, memberId, row.id),
      [TIPO_DO_DOC]: (data, memberId) => restoreDoc(data, memberId, row.id),
      Agente: (data, memberId) => restoreAgent(data, memberId, row.id),
      Automação: (data, memberId) => restoreAutomation(data, memberId, row.id),
      [FAMILIA_DO_FLOW]: (data, memberId) => restaurarFlowDaLixeira(data, memberId, row.id),
      Documento: (data, memberId) => restaurarDocumento(data, memberId, row.id),
      Grupo: (data, memberId) => restaurarGrupoDaLixeira(data, memberId, row.id),
      Comunidade: (data, memberId) => restaurarComunidadeDaLixeira(data, memberId, row.id),
      "Link de Captação": (data, memberId) => restaurarLinkDaLixeira(data, memberId, row.id),
    };
    const operation = restoreOf[tipoDe(row)];
    if (!operation) {
      setNotice(null);
      setError(`Não sei restaurar um registro da família ${row.family}.`);
      return;
    }
    const result = run(operation);
    if (result.ok) {
      setError(null);
      const desfazer = desfazerDe(row);
      setNotice({ texto: rotuloRestaurado(row), ...(row.href ? { href: row.href } : {}), ...(desfazer ? { desfazer } : {}) });
      marcarRestaurado(row);
    } else {
      setNotice(null);
      setError(result.error);
    }
  };

  const subtarefasDe = (taskId: string): number => {
    let total = 0;
    const desce = (id: string) => {
      for (const filha of state.tasks.filter((t) => t.parentTaskId === id)) {
        total += 1;
        desce(filha.id);
      }
    };
    desce(taskId);
    return total;
  };

  // Fase 18: restaurar e excluir só ficam à mão depois da fatia; até lá, o esqueleto (os ganchos já rodaram acima).
  if (inativos.carregando) return <EsqueletoDeTela forma="lista" />;

  /** U-264: o que some de vez com a Tarefa, o que fica e onde. */
  const fraseDaEliminacao = (alvo: TrashedRow): string => {
    const subtarefas = subtarefasDe(alvo.id);
    const junto =
      subtarefas === 0 ? "" : `, e ${contagem(subtarefas, "Subtarefa", "Subtarefas")} ${concordar(subtarefas, "vai", "vão")} junto`;
    return (
      `Não tem volta: a Tarefa sai do Espaço de Trabalho com os comentários, os checklists e o tempo registrado${junto}. ` +
      "Os vínculos e as dependências com outras Tarefas são desfeitos. Os arquivos anexados continuam guardados no Espaço de Trabalho, " +
      "mas não aparecem mais no app, e o histórico dela continua na Auditoria, com o título."
    );
  };

  return (
    <div className="flex h-full flex-col">
      {eliminando ? (
        <ConfirmDialog
          open
          // Terceira passada · P3-8 (r2-escritor-a-1-01): o verbo do CRM, o mesmo das linhas de Contato, Empresa e Negócio.
          title={`Excluir “${eliminando.name}” permanentemente?`}
          description={fraseDaEliminacao(eliminando)}
          confirmLabel="Excluir permanentemente"
          destructive
          irreversivel
          onConfirm={() => {
            const alvo = eliminando;
            setEliminando(null);
            const result = run((data, memberId) => purgeTask(data, memberId, alvo.id));
            if (result.ok) {
              setError(null);
              setNotice({ texto: `Tarefa excluída: ${alvo.name}.` });
            } else {
              setNotice(null);
              setError(result.error);
            }
          }}
          onCancel={() => setEliminando(null)}
        />
      ) : null}
      {/* Os diálogos de excluir de vez do CRM moram aqui, fora da tabela (Lei 2). */}
      {exclusaoDeContato.dialogo}
      {exclusaoDeEmpresa.dialogo}
      {exclusaoDeNegocio.dialogo}
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Lixeira"
        meta={`${fmt.number(rows.length)} na lixeira · prazo de ${dias(retentionDays)} para Tarefas`}
      />

      {rows.length > 0 ? (
        <BarraDeFiltros>
          <label className="sr-only" htmlFor="busca-da-lixeira">
            Buscar na lixeira
          </label>
          <span className="relative flex min-w-48 max-w-80 flex-1 items-center">
            <Icone de={Search} tamanho="xs" className="pointer-events-none absolute" style={{ left: "var(--e-2)", color: "var(--texto-4)" }} />
            {/* A busca da tela (WP2): o "/" a foca, e quem a tecla foca é quem a anuncia. */}
            <input
              id="busca-da-lixeira"
              type="search"
              data-atalho-busca=""
              aria-keyshortcuts="/"
              value={busca}
              onChange={(event) => {
                setBusca(event.target.value);
                setMostradas(POR_PAGINA);
              }}
              placeholder="Buscar pelo nome ou pelo lugar"
              className="campo w-full"
              style={{ height: "var(--controle-h-sm)", paddingLeft: "var(--controle-h-sm)" }}
            />
          </span>
          <span className="flex items-center gap-2">
            <label htmlFor="familia-da-lixeira" className="app-meta">
              Família
            </label>
            <span className="w-44">
              <Select
                id="familia-da-lixeira"
                size="sm"
                value={familia}
                onChange={(valor) => {
                  setFamilia(valor);
                  setMostradas(POR_PAGINA);
                }}
                options={[{ value: "", label: "Todas" }, ...familias.map((f) => ({ value: f, label: f }))]}
              />
            </span>
          </span>
          {conteinerDaOrigem ? (
            // O recorte do link "Ver na lixeira", à vista: de onde, e como voltar à lixeira inteira.
            <span className="flex min-w-0 items-center gap-2">
              <Pilula tom="acento" className="max-w-[24ch]">
                <TextoTruncado>{`De “${conteinerDaOrigem.name}”`}</TextoTruncado>
              </Pilula>
              <Button size="sm" variant="ghost" onClick={verTodaALixeira}>
                Ver toda a lixeira
              </Button>
            </span>
          ) : null}
        </BarraDeFiltros>
      ) : null}

      <CorpoDeTela>
        {/* Os avisos flutuam no pé do corpo e não descem as linhas (a camada é filha DIRETA do corpo). */}
        <AvisosFlutuantes>
          {notice ? (
            <Toast
              key={notice.texto}
              tone="success"
              onDismiss={() => setNotice(null)}
              {...(notice.href || notice.desfazer
                ? {
                    acao: (
                      <span className="flex shrink-0 items-center gap-2">
                        {notice.desfazer ? (
                          <Button size="sm" variant="ghost" onClick={notice.desfazer}>
                            Desfazer
                          </Button>
                        ) : null}
                        {notice.href ? (
                          <Link href={notice.href} className="app-base underline">
                            Abrir
                          </Link>
                        ) : null}
                      </span>
                    ),
                  }
                : {})}
            >
              {notice.texto}
            </Toast>
          ) : null}
          {error ? (
            <Toast tone="error" onDismiss={() => setError(null)}>
              {error}
            </Toast>
          ) : null}
          {recusaDaLista ? <Toast tone="error">Não foi possível ler o CRM: {recusaDaLista.message}</Toast> : null}
          {inativos.erro ? <Toast tone="error">Não foi possível ler tudo o que está na lixeira: {inativos.erro}</Toast> : null}
        </AvisosFlutuantes>

        {/* A regra uma vez só, no alto: antes ela se repetia embaixo do nome de cada linha. */}
        <p className="app-meta mb-3">
          Restaurar devolve o registro ao estado que ele tinha antes de ir à lixeira: o que estava arquivado volta arquivado. Só a Tarefa tem
          prazo: passados {dias(retentionDays)}, a agenda da Lista a exclui de vez, com as Subtarefas, e “Excluir permanentemente”, no ⋯ da
          linha, faz o mesmo sem esperar. Contatos, Empresas e Negócios também se excluem de vez pelo ⋯ da linha; o resto fica aqui até alguém
          restaurar.
        </p>

        <Section title="Na lixeira" count={filtradasNaLixeira}>
          {rows.length === 0 && restaurados.size === 0 && carregandoCrm ? (
            <p className="app-meta px-1" role="status">
              Lendo a lixeira…
            </p>
          ) : rows.length === 0 && restaurados.size === 0 ? (
            <EmptyState
              title="A lixeira está vazia."
              hint={`O que for enviado à lixeira aparece aqui. A Tarefa é excluída de vez depois de ${dias(retentionDays)}; o resto espera alguém restaurar.`}
            />
          ) : filtradas.length === 0 ? (
            <EmptyState title="Nada encontrado com estes filtros." hint="A busca olha o nome do registro e o lugar de onde ele veio." />
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th className="app-coluna">Registro</th>
                  <th className="app-coluna">Família</th>
                  <th className="app-coluna">Enviado em</th>
                  <th className="app-coluna">Restam</th>
                  <th className="app-coluna" data-vazia="true">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visiveis.map((row) => {
                  const chave = chaveDe(row);
                  const foiRestaurado = restaurados.has(chave) && !naLixeira.has(chave);
                  const remaining = row.prazo ? daysLeft(row.trashedAt) : null;
                  const excluirDeVez = row.excluirNoCrm;
                  const motivoSemExcluir = excluirDeVez
                    ? (semExcluir[excluirDeVez] ??
                      (excluirDeVez === "contato" && sobreviventes.has(row.id) ? FRASE_DO_CONTATO_QUE_ABSORVEU : undefined))
                    : undefined;
                  const temEliminacao = row.family === "Tarefa" || excluirDeVez !== undefined;
                  return (
                    <tr key={chave} data-atenuado={foiRestaurado ? "true" : undefined}>
                      <td>
                        {row.href && !foiRestaurado ? (
                          <Link href={row.href} className="app-md hover:underline" style={{ color: "var(--texto)" }}>
                            {row.name}
                          </Link>
                        ) : (
                          <span className="app-md" style={{ color: foiRestaurado ? "var(--texto-3)" : "var(--texto)" }}>
                            {row.name}
                          </span>
                        )}
                        {row.origem ? <span className="app-meta block">{row.origem}</span> : null}
                      </td>
                      <td>{row.family}</td>
                      <td className="whitespace-nowrap">
                        <span className="app-meta app-numero">{row.trashedAt ? fmt.instant(row.trashedAt) : "sem data"}</span>
                      </td>
                      <td className="whitespace-nowrap">
                        {/* A linha restaurada não conta mais prazo nenhum: a célula fica vazia, ao lado do selo. */}
                        {foiRestaurado ? null : !row.prazo ? (
                          <span className="app-meta">sem prazo</span>
                        ) : remaining === null ? (
                          <span className="app-meta">sem data</span>
                        ) : (
                          <span
                            className="app-numero"
                            style={remaining <= 3 ? { color: "var(--erro)", fontWeight: 500 } : { color: "var(--texto)" }}
                          >
                            {dias(remaining)}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        {foiRestaurado ? (
                          <span className="flex items-center justify-end gap-2">
                            <Pilula tom="sucesso">{restaurado(row)}</Pilula>
                            {row.href ? (
                              <Link id={`abrir-restaurado-${chave}`} href={row.href} aria-label={`Abrir ${row.name}`} className="app-base underline">
                                Abrir
                              </Link>
                            ) : null}
                          </span>
                        ) : (
                          <span className="flex items-center justify-end gap-1">
                            <Dica texto={row.restoreHint} {...(temEliminacao ? {} : { detalhe: SEM_EXCLUSAO })}>
                              <Button size="sm" onClick={() => restore(row)} carregando={restaurando.has(chave)} disabledReason="Restaurando…">
                                {/* O nome do registro vai no nome acessível: 274 botões chamados só "Restaurar" não diziam de qual. */}
                                Restaurar{" "}
                                <span className="sr-only">“{row.name}”</span>
                              </Button>
                            </Dica>
                            {/* trabalho-38 — só a Tarefa sai de vez antes do prazo, e só Contato, Empresa e Negócio se excluem de
                                vez daqui: nas outras famílias o ⋯ seria um menu com um item morto, e a Dica do Restaurar diz por
                                quê (U-264). O lugar fica reservado, para o Restaurar alinhar em toda linha. O item tem o MESMO
                                nome nas quatro famílias (P3-8, r2-escritor-a-1-01): a consequência é a mesma. E o gatilho
                                também (revisão da P3-8): "Ações de {nome}", como todo ⋯ de linha do app; o "Mais ações de"
                                da Tarefa fazia o leitor de tela e a Dica sugerirem dois menus diferentes. */}
                            {row.family === "Tarefa" ? (
                              <ActionMenu
                                label={`Ações de ${row.name}`}
                                items={[{ label: "Excluir permanentemente", destructive: true, onSelect: () => setEliminando(row) }]}
                              />
                            ) : excluirDeVez ? (
                              <ActionMenu
                                label={`Ações de ${row.name}`}
                                items={[
                                  {
                                    label: "Excluir permanentemente",
                                    destructive: true,
                                    onSelect: () => exclusoes[excluirDeVez].pedir({ id: row.id, rotulo: row.name }),
                                    ...(motivoSemExcluir !== undefined ? { disabledReason: motivoSemExcluir } : {}),
                                  },
                                ]}
                              />
                            ) : (
                              <span aria-hidden="true" className="btn-icone btn-icone-nu" style={{ visibility: "hidden" }} />
                            )}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {filtradas.length > visiveis.length ? (
            <div className="flex items-center justify-between gap-4 px-1 pt-2">
              <span className="app-meta app-numero">
                Mostrando {fmt.number(seguemNaLixeira(visiveis))} de {fmt.number(filtradasNaLixeira)}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setMostradas((n) => n + POR_PAGINA)}>
                Mostrar mais
              </Button>
            </div>
          ) : null}
          {foraDaPagina > 0 ? (
            <p className="app-meta mt-2">
              Há mais {fmt.contagem(foraDaPagina, "registro", "registros")} do CRM na lixeira além dos {fmt.number(LIMITES_CRM.paginaMaxima)} mais
              recentes de cada tipo; restaure alguns para ver o restante.
            </p>
          ) : null}
        </Section>
      </CorpoDeTela>
    </div>
  );
}
