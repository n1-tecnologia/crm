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
 *    "Eliminar agora" mora no ⋯ da linha da Tarefa, a única família que elimina antes do
 *    prazo, em vermelho, com confirmação (nas outras, o ⋯ seria um menu de um item morto);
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
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { useData, useRun } from "@/dados/store";
import {
  restoreAgent,
  restoreAutomation,
  restoreContainer,
  restoreList,
  restoreTask,
  purgeTask,
  trashContainer,
  trashTask,
} from "@n1/dominio/operations";
import { containerPath, effectiveListConfig } from "@n1/dominio/derive";
import { LIMITES_CRM } from "@n1/dominio/crm/comum";
import type { DataState, OperationResult } from "@n1/dominio/state";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { restaurarContato, useContatos } from "@/dados/crm/contatos";
import { restaurarConversa, useConversas } from "@/dados/crm/conversas";
import { restaurarEmpresa, useEmpresas } from "@/dados/crm/empresas";
import { restaurarNegocio, useNegocios } from "@/dados/crm/negocios";
import { normalizar } from "@/features/estrutura/mencoes";
import { useFormat } from "@/features/shell/use-format";
import {
  ActionMenu,
  AvisosFlutuantes,
  BarraDeFiltros,
  Button,
  ConfirmDialog,
  CorpoDeTela,
  Dica,
  EmptyState,
  Icone,
  PageHeader,
  Pilula,
  Section,
  Select,
  TextoTruncado,
  Toast,
} from "@/features/shell/ui";

interface TrashedRow {
  readonly id: string;
  readonly family: string;
  readonly name: string;
  readonly href?: string;
  readonly trashedAt?: string;
  /** De onde veio: o caminho na Estrutura ("Comercial › Prospecção"). */
  readonly origem?: string;
  /** Os ids desse caminho (o Espaço, as Pastas, a Lista): o recorte `?origem=` casa por eles. */
  readonly origemIds?: readonly string[];
  readonly restorable: boolean;
  readonly restoreHint: string;
  /** Só as famílias do CRM: restaura pela rota REST (a api recusa quando não pode). */
  readonly restaurarNoCrm?: () => Promise<unknown>;
}

/** Os resumos do CRM na lixeira pedem a maior página: a Lixeira lista tudo, e diz quando não coube. */
const PAGINA_DA_LIXEIRA = { estado: "na_lixeira", limite: LIMITES_CRM.paginaMaxima } as const;

/** Quantas linhas a tela desenha antes do "Mostrar mais". */
const POR_PAGINA = 50;

/** As famílias que voltam ao estado de antes e podem voltar à lixeira num "Desfazer". */
const DESFAZ_NA_HORA = new Set(["Tarefa", "Espaço", "Pasta", "Lista"]);

const chaveDe = (row: TrashedRow) => `${row.family}-${row.id}`;

const dias = (n: number) => (n === 1 ? "1 dia" : `${n} dias`);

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
  // PARD-10 — "eliminar agora": só Tarefa, por enquanto; definitivo, por isso confirma.
  const [eliminando, setEliminando] = useState<TrashedRow | null>(null);
  // As linhas restauradas nesta visita: ficam no lugar, marcadas, até a pessoa sair da tela.
  const [restaurados, setRestaurados] = useState<ReadonlyMap<string, TrashedRow>>(new Map());
  // O foco vai ao "Abrir" da linha restaurada (o botão que tinha o foco sumiu).
  const [focarAbrir, setFocarAbrir] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [familia, setFamilia] = useState("");
  const [mostradas, setMostradas] = useState(POR_PAGINA);
  // O recorte por contêiner vem do endereço (o link "Ver na lixeira"): um id que não é de Espaço, Pasta
  // ou Lista conhecidos não recorta nada (a Lixeira inteira, como sem o parâmetro).
  const query = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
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

  useEffect(() => {
    if (!focarAbrir) return;
    document.getElementById(`abrir-restaurado-${focarAbrir}`)?.focus();
  }, [focarAbrir]);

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
          name: task.title,
          href: `/estrutura/tarefas/${task.id}`,
          trashedAt: task.trashedAt,
          ...(lista ? { origem: lista } : {}),
          origemIds: caminho.map((n) => n.id),
          restorable: true,
          restoreHint: "Volta ao estado que tinha antes de ir à lixeira.",
        };
      }),
    ...state.spaces
      .filter((space) => space.lifecycle === "naLixeira")
      .map((space) => ({
        id: space.id,
        family: "Espaço",
        name: space.name,
        href: `/estrutura/espacos/${space.id}`,
        trashedAt: space.trashedAt,
        restorable: true,
        restoreHint: "Volta com as Pastas, Listas e Tarefas que foram à lixeira junto com ele.",
      })),
    ...state.folders
      .filter((folder) => folder.lifecycle === "naLixeira")
      .map((folder) => {
        const origem = caminhoDe(state, "folder", folder.id);
        return {
          id: folder.id,
          family: "Pasta",
          name: folder.name,
          href: `/estrutura/pastas/${folder.id}`,
          trashedAt: folder.trashedAt,
          ...(origem ? { origem } : {}),
          origemIds: idsDoCaminho(state, "folder", folder.id),
          restorable: true,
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
          name: list.name,
          href: `/estrutura/listas/${list.id}`,
          trashedAt: list.trashedAt,
          ...(origem ? { origem } : {}),
          origemIds: idsDoCaminho(state, "list", list.id),
          restorable: true,
          restoreHint: "Volta com as Tarefas que foram à lixeira junto com ela; as que já estavam lá antes continuam lá.",
        };
      }),
    ...(contatosNaLixeira.data?.itens ?? []).map((contato) => ({
      id: contato.id,
      family: "Contato",
      name: contato.nomeDeExibicao,
      href: `/crm/contatos/${contato.id}`,
      trashedAt: contato.atualizadoEm,
      restorable: true,
      restoreHint: "Volta ao estado que tinha antes. Uma Mensagem recebida também o traz de volta automaticamente.",
      restaurarNoCrm: () => restaurarContato(contato.id),
    })),
    ...(empresasNaLixeira.data?.itens ?? []).map((empresa) => ({
      id: empresa.id,
      family: "Empresa",
      name: empresa.nomeDeExibicao,
      href: `/crm/empresas/${empresa.id}`,
      trashedAt: empresa.atualizadoEm,
      restorable: true,
      restoreHint: "Os Vínculos foram encerrados na lixeira e ficam no histórico; ela volta com um Contato admin indicado na ficha.",
      restaurarNoCrm: () => restaurarEmpresa(empresa.id),
    })),
    ...(negociosNaLixeira.data?.itens ?? []).map((negocio) => ({
      id: negocio.id,
      family: "Negócio",
      name: negocio.titulo,
      href: `/crm/negocios/${negocio.id}`,
      trashedAt: negocio.atualizadoEm,
      restorable: true,
      restoreHint: "Volta ao Funil e à Etapa que ocupava; se a Etapa foi removida, volta à primeira e o Registro diz de onde veio.",
      restaurarNoCrm: () => restaurarNegocio(negocio.id),
    })),
    ...(conversasNaLixeira.data?.itens ?? []).map((conversa) => ({
      id: conversa.id,
      family: "Conversa",
      name: conversa.titulo,
      href: `/crm/caixa-de-entrada/${conversa.id}`,
      trashedAt: conversa.naLixeiraEm ?? conversa.atualizadoEm,
      restorable: true,
      restoreHint: "Volta resolvida, com as Mensagens que nunca saíram.",
      restaurarNoCrm: () => restaurarConversa(conversa.id),
    })),
    ...state.agents
      .filter((agent) => agent.lifecycle === "naLixeira")
      .map((agent) => ({
        id: agent.id,
        family: "Agente",
        name: agent.name,
        href: `/ia/agentes/${agent.id}`,
        trashedAt: agent.trashedAt,
        restorable: true,
        restoreHint: "As Concessões de Habilidade voltam com ele.",
      })),
    ...state.automations
      .filter((automation) => automation.lifecycle === "naLixeira")
      .map((automation) => ({
        id: automation.id,
        family: "Automação",
        name: automation.name,
        href: `/ia/automacoes/${automation.id}`,
        trashedAt: automation.trashedAt,
        restorable: true,
        restoreHint: "Volta pausada: reativar é um ato separado.",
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
  const familias = [...new Set(rows.map((row) => row.family))].sort((a, b) => a.localeCompare(b, "pt-BR"));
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

  const rotuloRestaurado = (row: TrashedRow): string =>
    `${row.family} ${row.family === "Espaço" || row.family === "Negócio" || row.family === "Contato" || row.family === "Agente" ? "restaurado" : "restaurada"}: ${row.name}.`;

  const marcarRestaurado = (row: TrashedRow) => {
    setRestaurados((atual) => new Map(atual).set(chaveDe(row), row));
    setFocarAbrir(chaveDe(row));
  };

  /** "Desfazer" de uma restauração: a mesma família volta à lixeira. Só as do store, que gravam na hora. */
  const desfazerDe = (row: TrashedRow): (() => void) | undefined => {
    if (!DESFAZ_NA_HORA.has(row.family)) return undefined;
    return () => {
      const result = run((data, memberId): OperationResult<unknown> =>
        row.family === "Tarefa"
          ? trashTask(data, memberId, row.id)
          : trashContainer(data, memberId, row.family === "Espaço" ? "space" : row.family === "Pasta" ? "folder" : "list", row.id),
      );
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
    const restoreOf: Record<
      string,
      (data: DataState, memberId: string) => OperationResult<unknown>
    > = {
      Tarefa: (data, memberId) => restoreTask(data, memberId, row.id),
      Espaço: (data, memberId) => restoreContainer(data, memberId, "space", row.id),
      Pasta: (data, memberId) => restoreContainer(data, memberId, "folder", row.id),
      Lista: (data, memberId) => restoreList(data, memberId, row.id),
      Agente: (data, memberId) => restoreAgent(data, memberId, row.id),
      Automação: (data, memberId) => restoreAutomation(data, memberId, row.id),
    };
    const operation = restoreOf[row.family];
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

  return (
    <div className="flex h-full flex-col">
      {eliminando ? (
        <ConfirmDialog
          open
          title={`Eliminar “${eliminando.name}” agora?`}
          description={`Não tem volta: a Tarefa sai do Espaço de Trabalho com Comentários, Checklists e Registros de Tempo${
            subtarefasDe(eliminando.id) > 0
              ? `, e ${subtarefasDe(eliminando.id) === 1 ? "1 Subtarefa vai" : `${subtarefasDe(eliminando.id)} Subtarefas vão`} junto`
              : ""
          }. Vínculos e Dependências são desfeitos; os Arquivos e o Registro de Atividade ficam.`}
          confirmLabel="Eliminar agora"
          destructive
          onConfirm={() => {
            const alvo = eliminando;
            setEliminando(null);
            const result = run((data, memberId) => purgeTask(data, memberId, alvo.id));
            if (result.ok) {
              setError(null);
              setNotice({ texto: `Tarefa eliminada: ${alvo.name}.` });
            } else {
              setNotice(null);
              setError(result.error);
            }
          }}
          onCancel={() => setEliminando(null)}
        />
      ) : null}
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Lixeira"
        meta={`${rows.length} na lixeira · retenção de ${retentionDays} dias`}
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
        </AvisosFlutuantes>

        {/* A regra uma vez só, no alto: antes ela se repetia embaixo do nome de cada linha. */}
        <p className="app-meta mb-3">
          Restaurar devolve o registro ao estado que ele tinha antes de ir à lixeira: o que estava arquivado volta arquivado. Passado o prazo,
          a agenda da Lista elimina a Tarefa de vez, com as Subtarefas; “Eliminar agora”, no ⋯ da linha da Tarefa, faz o mesmo sem esperar.
        </p>

        <Section title="Na lixeira" count={filtradasNaLixeira}>
          {rows.length === 0 && restaurados.size === 0 && carregandoCrm ? (
            <p className="app-meta px-1" role="status">
              Lendo a lixeira…
            </p>
          ) : rows.length === 0 && restaurados.size === 0 ? (
            <EmptyState
              title="A lixeira está vazia."
              hint={`Registros enviados à lixeira ficam aqui por ${retentionDays} dias.`}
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
                  const restaurado = restaurados.has(chave) && !naLixeira.has(chave);
                  const remaining = daysLeft(row.trashedAt);
                  return (
                    <tr key={chave} data-atenuado={restaurado ? "true" : undefined}>
                      <td>
                        {row.href && !restaurado ? (
                          <Link href={row.href} className="app-md hover:underline" style={{ color: "var(--texto)" }}>
                            {row.name}
                          </Link>
                        ) : (
                          <span className="app-md" style={{ color: restaurado ? "var(--texto-3)" : "var(--texto)" }}>
                            {row.name}
                          </span>
                        )}
                        {row.origem ? <span className="app-meta block">{row.origem}</span> : null}
                      </td>
                      <td>{row.family}</td>
                      <td className="whitespace-nowrap">
                        <span className="app-meta app-numero">{row.trashedAt ? fmt.instant(row.trashedAt) : "—"}</span>
                      </td>
                      <td className="whitespace-nowrap">
                        {restaurado ? (
                          <span style={{ color: "var(--texto-4)" }}>—</span>
                        ) : remaining === null ? (
                          <span style={{ color: "var(--texto-4)" }}>—</span>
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
                        {restaurado ? (
                          <span className="flex items-center justify-end gap-2">
                            <Pilula tom="sucesso">{row.family === "Espaço" || row.family === "Negócio" || row.family === "Contato" || row.family === "Agente" ? "Restaurado" : "Restaurada"}</Pilula>
                            {row.href ? (
                              <Link id={`abrir-restaurado-${chave}`} href={row.href} aria-label={`Abrir ${row.name}`} className="app-base underline">
                                Abrir
                              </Link>
                            ) : null}
                          </span>
                        ) : (
                          <span className="flex items-center justify-end gap-1">
                            <Dica texto={row.restoreHint}>
                              <Button
                                size="sm"
                                onClick={() => restore(row)}
                                disabled={!row.restorable}
                                carregando={restaurando.has(chave)}
                                disabledReason={
                                  restaurando.has(chave) ? "Restaurando…" : "A restauração desta família ainda não está implementada neste protótipo."
                                }
                              >
                                {/* O nome do registro vai no nome acessível: 274 botões chamados só "Restaurar" não diziam de qual. */}
                                Restaurar{" "}
                                <span className="sr-only">“{row.name}”</span>
                              </Button>
                            </Dica>
                            {/* trabalho-38 — só a Tarefa elimina antes do prazo: nas outras famílias o ⋯ seria um menu
                                com um item morto. O lugar fica reservado, para o Restaurar alinhar em toda linha. */}
                            {row.family === "Tarefa" ? (
                              <ActionMenu
                                label={`Mais ações de ${row.name}`}
                                items={[{ label: "Eliminar agora", destructive: true, onSelect: () => setEliminando(row) }]}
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
                Mostrando {seguemNaLixeira(visiveis)} de {filtradasNaLixeira}
              </span>
              <Button size="sm" variant="ghost" onClick={() => setMostradas((n) => n + POR_PAGINA)}>
                Mostrar mais
              </Button>
            </div>
          ) : null}
          {foraDaPagina > 0 ? (
            <p className="app-meta mt-2">
              {foraDaPagina === 1 ? "Há mais 1 registro" : `Há mais ${foraDaPagina} registros`} do CRM na lixeira além dos {LIMITES_CRM.paginaMaxima} mais
              recentes de cada tipo; restaure alguns para ver o restante.
            </p>
          ) : null}
        </Section>
      </CorpoDeTela>
    </div>
  );
}
