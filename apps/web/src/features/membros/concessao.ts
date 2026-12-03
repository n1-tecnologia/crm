/**
 * A Concessão direta de um Membro em linguagem de gente (U-202): "Pode editar o
 * Espaço Gestão e tudo dentro dele", e não "editar em Espaço · escopo subárvore
 * · origem: concessão direta".
 *
 * O Recurso sai pelo TIPO da Concessão (`resourceType`): Espaço, Pasta (ou
 * Subpasta), Lista, Tarefa, Coleção, Agente, Habilidade, Painel, Equipe e Sessão
 * de Chat pelo nome, e o resto (os registros do CRM, que não moram no estado)
 * pelo tipo ("um Negócio"). O nome só aparece para quem o vê (a regra do domínio
 * para cada tipo: o contêiner privado não existe para quem não o alcança, nem a
 * Tarefa, nem a Sessão de Chat de outro Membro); para os outros, "uma Tarefa que
 * você não vê". O alcance "e tudo dentro" só vale para o que contém algo.
 */

import { memberReachesContainer, memberSeesResource, memberSeesTask, membroVeSessaoDeChat } from "@n1/dominio/derive";
import type { DataState } from "@n1/dominio/state";
import type { Grant, Id } from "@n1/dominio/types";
import { PERMISSION_ORIGIN_LABEL, RESOURCE_TYPE_LABEL } from "@/features/shell/format";

/** O verbo e, quando pede, a preposição ("comentar em"), que contrai com o artigo ("no", "na"). */
const VERBO_DA_ACAO: Readonly<Record<string, { readonly verbo: string; readonly em?: true }>> = {
  ver: { verbo: "ver" },
  comentar: { verbo: "comentar", em: true },
  criar: { verbo: "criar", em: true },
  editar: { verbo: "editar" },
  excluir: { verbo: "excluir", em: true },
  administrar: { verbo: "administrar" },
  executar: { verbo: "executar" },
};

type Genero = "o" | "a";

/** O gênero de cada tipo de Recurso, para o artigo ("o Espaço", "a Tarefa"); sem entrada, masculino. */
const GENERO_DO_TIPO: Readonly<Record<string, Genero>> = {
  folder: "a",
  subfolder: "a",
  list: "a",
  queue: "a",
  inbox: "a",
  task: "a",
  company: "a",
  conversation: "a",
  message: "a",
  collection: "a",
  skill: "a",
  automation: "a",
  team: "a",
  chatSession: "a",
};

/**
 * O que fica "dentro" de cada tipo, quando o alcance é a subárvore; os outros não
 * contêm nada. `em` é a forma do verbo que pede a preposição, já contraída
 * ("comentar na Tarefa e nas Subtarefas dela").
 */
const DENTRO_DO_TIPO: Readonly<Record<string, { readonly sem: string; readonly em: string }>> = {
  workspace: { sem: "tudo dentro dele", em: "em tudo dentro dele" },
  space: { sem: "tudo dentro dele", em: "em tudo dentro dele" },
  folder: { sem: "tudo dentro dela", em: "em tudo dentro dela" },
  subfolder: { sem: "tudo dentro dela", em: "em tudo dentro dela" },
  list: { sem: "tudo dentro dela", em: "em tudo dentro dela" },
  task: { sem: "as Subtarefas dela", em: "nas Subtarefas dela" },
  collection: { sem: "os Documentos dela", em: "nos Documentos dela" },
};

/** O Recurso da Concessão: o tipo, o gênero e, quando quem olha o vê, o nome. */
export interface RecursoDaConcessao {
  /** "Espaço", "Subpasta", "Tarefa", "Negócio"… */
  readonly tipo: string;
  readonly genero: Genero;
  /** O nome, para quem o vê; `undefined` quando não há nome para mostrar. */
  readonly nome?: string;
  /** O Recurso existe e quem olha não o vê: a frase diz isso em vez do nome. */
  readonly oculto?: true;
  /** A chave de `DENTRO_DO_TIPO`. */
  readonly chave: string;
}

/** O Recurso da Concessão, resolvido pelo `resourceType` e pela visão de `quemVe`. */
export function recursoDaConcessao(state: DataState, grant: Grant, quemVe: Id): RecursoDaConcessao {
  const id = grant.resourceId;
  const comNome = (chave: string, nome: string | undefined, ve: boolean): RecursoDaConcessao => {
    const base = { tipo: RESOURCE_TYPE_LABEL[chave] ?? chave, genero: GENERO_DO_TIPO[chave] ?? "o", chave } as const;
    if (nome === undefined) return base;
    return ve ? { ...base, nome } : { ...base, oculto: true };
  };
  switch (grant.resourceType) {
    case "space": {
      const espaco = state.spaces.find((x) => x.id === id);
      return comNome("space", espaco?.name, espaco !== undefined && memberReachesContainer(state, quemVe, "space", id));
    }
    case "folder":
    case "subfolder": {
      const pasta = state.folders.find((x) => x.id === id);
      const chave = pasta?.parentType === "folder" || grant.resourceType === "subfolder" ? "subfolder" : "folder";
      return comNome(chave, pasta?.name, pasta !== undefined && memberReachesContainer(state, quemVe, "folder", id));
    }
    case "list": {
      const lista = state.lists.find((x) => x.id === id);
      return comNome("list", lista?.name, lista !== undefined && memberReachesContainer(state, quemVe, "list", id));
    }
    case "task": {
      const tarefa = state.tasks.find((x) => x.id === id);
      return comNome("task", tarefa?.title, tarefa !== undefined && memberSeesTask(state, quemVe, id));
    }
    case "chatSession": {
      const sessao = state.chatSessions.find((x) => x.id === id);
      return comNome("chatSession", sessao?.title, sessao !== undefined && membroVeSessaoDeChat(state, quemVe, sessao));
    }
    case "collection":
      return comNome("collection", state.collections.find((x) => x.id === id)?.name, memberSeesResource(state, quemVe, id));
    case "agent":
      return comNome("agent", state.agents.find((x) => x.id === id)?.name, memberSeesResource(state, quemVe, id));
    case "skill":
      return comNome("skill", state.skills.find((x) => x.id === id)?.name, memberSeesResource(state, quemVe, id));
    case "panel":
      return comNome("panel", state.panels.find((x) => x.id === id)?.name, memberSeesResource(state, quemVe, id));
    case "team":
      return comNome("team", state.teams.find((x) => x.id === id)?.name, true);
    default:
      // Os registros do CRM (Contato, Empresa, Negócio, Conversa…) não moram no estado: só o tipo.
      return comNome(grant.resourceType, undefined, false);
  }
}

/** A frase inteira: o verbo, o Recurso, o alcance e, quando não é direta, a origem. */
export function fraseDaConcessao(state: DataState, grant: Grant, quemVe: Id): string {
  const acao = VERBO_DA_ACAO[grant.action] ?? { verbo: grant.action };
  const recurso = recursoDaConcessao(state, grant, quemVe);
  const { genero } = recurso;
  // "a Tarefa X" com nome; sem nome, o indefinido: "uma Tarefa", "um Negócio".
  const definido = recurso.nome !== undefined;
  const artigo = definido ? genero : genero === "a" ? "uma" : "um";
  const ligacao = acao.em ? (definido ? (genero === "a" ? "na" : "no") : `em ${artigo}`) : artigo;
  const alvo = recurso.nome !== undefined ? `${recurso.tipo} ${recurso.nome}` : recurso.oculto ? `${recurso.tipo} que você não vê` : recurso.tipo;
  const dentro = DENTRO_DO_TIPO[recurso.chave];
  // Com o verbo que pede "em", o alcance também leva: "e em tudo dentro dela".
  const alcance = grant.scope === "subarvore" && dentro ? ` e ${acao.em ? dentro.em : dentro.sem}` : "";
  const origem = grant.origin !== "concessaoDireta" ? ` (${PERMISSION_ORIGIN_LABEL[grant.origin] ?? grant.origin})` : "";
  return `Pode ${acao.verbo} ${ligacao} ${alvo}${alcance}${origem}.`;
}
