/**
 * As consultas de Tarefa que o servidor responde por rota (Fase 18, D-18-05, D-18-06 e D-18-10), como funções
 * puras do domínio: a busca no servidor acha o que a tela achava, a contagem de uso é a conta literal das telas
 * de configuração e a Atividade de Tarefa pagina pelo mesmo cursor composto do CRM.
 *
 * Todas recebem `visivel`: o estado JÁ recortado por `visibilidadePara`, com os inativos (a busca e a conta de
 * uso precisam saber do arquivado). Nunca o estado inteiro: o corte de acesso decide o que a pessoa pode ler, e
 * estas funções só consultam o que sobrou (T-18-23). Nada aqui muta o estado, grava ou muda o formato do `DataState`.
 */

import { LIMITES_DE_ATIVIDADE } from "./crm/atividades";
import { isTerminalCategory, statusCategory } from "./derive";
import { cicloDeVidaIndexado } from "./fatias-do-estado";
import { fail, ok, type DataState, type OperationResult } from "./state";
import type { ActivityRecord, Id, Task } from "./types";

/** Os limites da busca: o termo de 2 a 100 caracteres, a página padrão e o teto que a rota aceita. */
export const LIMITES_DA_BUSCA = { termoMinimo: 2, termoMaximo: 100, paginaPadrao: 10, paginaMaxima: 50 } as const;

export interface FiltroDaBusca {
  /** O termo, sem regex: substring sem distinção de caixa em título, id legível e descrição. Ausente, não filtra por texto. */
  readonly q?: string;
  /** Acrescenta as de ciclo de vida efetivo `arquivado`. A que está na lixeira nunca entra. */
  readonly incluirArquivadas: boolean;
  /** Só as Tarefas em que este Ator (Membro ou Agente) é Responsável. */
  readonly responsavelId?: Id;
  readonly tipoId?: Id;
  /** Só as de fora de categoria terminal. */
  readonly abertas?: boolean;
  readonly limite: number;
}

/** Recusa termo curto ou longo e limite fora de `1..paginaMaxima`; devolve o filtro como veio. */
export function validarFiltroDaBusca(filtro: FiltroDaBusca): OperationResult<FiltroDaBusca> {
  if (filtro.q !== undefined) {
    const tamanho = filtro.q.trim().length;
    if (tamanho < LIMITES_DA_BUSCA.termoMinimo) return fail(`O termo da busca precisa de ao menos ${LIMITES_DA_BUSCA.termoMinimo} caracteres.`, "q");
    if (tamanho > LIMITES_DA_BUSCA.termoMaximo) return fail(`O termo da busca vai até ${LIMITES_DA_BUSCA.termoMaximo} caracteres.`, "q");
  }
  if (!Number.isInteger(filtro.limite) || filtro.limite < 1 || filtro.limite > LIMITES_DA_BUSCA.paginaMaxima) {
    return fail(`O limite vai de 1 a ${LIMITES_DA_BUSCA.paginaMaxima}.`, "limite");
  }
  return ok(filtro);
}

const minusculas = (texto: string): string => texto.toLocaleLowerCase("pt-BR");

/**
 * As Tarefas que casam com o filtro, na ordem do estado. O ciclo de vida é o EFETIVO (uma Subtarefa ativa de
 * Tarefa na lixeira não aparece), e o texto é comparado como `includes` do termo em minúsculas: nenhum caractere
 * (`%`, `_`, `.`, `*`) tem sentido de padrão (T-18-25). `total` conta todas as que casam e `itens` traz as `limite`
 * primeiras. Chame `validarFiltroDaBusca` antes: aqui termo e limite não são conferidos.
 */
export function buscarTarefas(visivel: DataState, filtro: FiltroDaBusca): { readonly itens: Task[]; readonly total: number } {
  const ciclo = cicloDeVidaIndexado(visivel);
  const termo = filtro.q === undefined ? undefined : minusculas(filtro.q.trim());
  const itens: Task[] = [];
  let total = 0;
  for (const t of visivel.tasks) {
    const efetivo = ciclo.daTarefa(t.id);
    if (efetivo !== "ativo" && !(filtro.incluirArquivadas && efetivo === "arquivado")) continue;
    if (filtro.responsavelId !== undefined && !t.assignees.some((a) => a.id === filtro.responsavelId)) continue;
    if (filtro.tipoId !== undefined && t.taskTypeId !== filtro.tipoId) continue;
    if (termo !== undefined) {
      const casa = [t.title, t.readableId, t.description].some((campo) => campo !== undefined && minusculas(campo).includes(termo));
      if (!casa) continue;
    }
    if (filtro.abertas === true && isTerminalCategory(statusCategory(visivel, t))) continue;
    total++;
    if (itens.length < filtro.limite) itens.push(t);
  }
  return { itens, total };
}

/** Quantas Tarefas usam cada item de configuração, em qualquer ciclo de vida (o que as telas de configuração contam). */
export interface UsosDaConfiguracao {
  /** Por Tag: Tarefas com a Tag. */
  readonly tags: Readonly<Record<Id, number>>;
  /** Por Definição de Campo: Tarefas cujo PRIMEIRO valor dela está ativo (`filled`) ou arquivado (`archived`). */
  readonly campos: Readonly<Record<Id, { readonly filled: number; readonly archived: number }>>;
  /** Por Tipo de Tarefa: Tarefas daquele Tipo. */
  readonly tipos: Readonly<Record<Id, number>>;
  /** Por Lista e Status: Tarefas naquele Status (quem soma por Conjunto filtra as Listas que o consomem). */
  readonly statusPorLista: Readonly<Record<Id, Readonly<Record<Id, number>>>>;
  /** Por Agente: Tarefas em que ele é Responsável. */
  readonly agentes: Readonly<Record<Id, number>>;
}

const somar = <K>(mapa: Map<K, number>, chave: K): void => void mapa.set(chave, (mapa.get(chave) ?? 0) + 1);

/** As cinco contas das telas de Tags, Campos, Tipos, Status e Agente, numa passada só sobre as Tarefas (D-18-10). */
export function usosDaConfiguracao(visivel: DataState): UsosDaConfiguracao {
  const tags = new Map<Id, number>();
  const tipos = new Map<Id, number>();
  const agentes = new Map<Id, number>();
  const campos = new Map<Id, { filled: number; archived: number }>();
  const statusPorLista = new Map<Id, Map<Id, number>>();
  for (const t of visivel.tasks) {
    for (const tagId of new Set(t.tagIds)) somar(tags, tagId);
    if (t.taskTypeId !== undefined) somar(tipos, t.taskTypeId);
    for (const agenteId of new Set(t.assignees.filter((a) => a.kind === "agent").map((a) => a.id))) somar(agentes, agenteId);
    const vistas = new Set<Id>();
    for (const v of t.fieldValues) {
      if (vistas.has(v.definitionId)) continue;
      vistas.add(v.definitionId);
      let conta = campos.get(v.definitionId);
      if (!conta) {
        conta = { filled: 0, archived: 0 };
        campos.set(v.definitionId, conta);
      }
      if (v.state === "arquivado") conta.archived += 1;
      else conta.filled += 1;
    }
    let daLista = statusPorLista.get(t.listId);
    if (!daLista) {
      daLista = new Map<Id, number>();
      statusPorLista.set(t.listId, daLista);
    }
    somar(daLista, t.statusId);
  }
  return {
    tags: Object.fromEntries(tags),
    campos: Object.fromEntries(campos),
    tipos: Object.fromEntries(tipos),
    statusPorLista: Object.fromEntries([...statusPorLista].map(([lista, status]) => [lista, Object.fromEntries(status)])),
    agentes: Object.fromEntries(agentes),
  };
}

/**
 * O filtro de uma leitura da Atividade de Tarefa. `ate` sozinho é exclusivo (tudo ANTES daquele instante); com
 * `ateId` é o cursor composto `(at, id)` da última linha recebida, e as gravadas no mesmo instante não somem na fronteira.
 */
export interface FiltroDeAtividadeDeTarefas {
  readonly limite: number;
  readonly ate?: string;
  readonly ateId?: Id;
  /** Só a Atividade em que este Ator (Membro, Agente ou Sistema) é o autor. */
  readonly ator?: Id;
  /** Só a Atividade desta Tarefa. */
  readonly objetoId?: Id;
}

/** Recusa limite fora de `1..200`, `ate` que não é instante e `ateId` sem `ate`; devolve o filtro como veio. */
export function validarFiltroDeAtividadeDeTarefas(filtro: FiltroDeAtividadeDeTarefas): OperationResult<FiltroDeAtividadeDeTarefas> {
  if (!Number.isInteger(filtro.limite) || filtro.limite < 1 || filtro.limite > LIMITES_DE_ATIVIDADE.paginaMaxima) {
    return fail(`O limite vai de 1 a ${LIMITES_DE_ATIVIDADE.paginaMaxima}.`, "limite");
  }
  if (filtro.ate !== undefined && Number.isNaN(Date.parse(filtro.ate))) return fail("A data limite precisa ser um instante válido.", "ate");
  if (filtro.ateId !== undefined && filtro.ate === undefined) return fail("O desempate do cursor (ateId) vem junto da data limite (ate).", "ate");
  return ok(filtro);
}

/**
 * A Atividade de Tarefa (`objectType === "task"`) do estado visível, do instante mais novo para o mais velho,
 * desempatando pelo id (`at` desc, `id` desc), até `limite` linhas depois do cursor. Chame
 * `validarFiltroDeAtividadeDeTarefas` antes: aqui o limite não é conferido.
 */
export function atividadeDeTarefas(visivel: DataState, filtro: FiltroDeAtividadeDeTarefas): ActivityRecord[] {
  const depoisDoCursor = (a: ActivityRecord): boolean => {
    if (filtro.ate === undefined) return true;
    if (a.at < filtro.ate) return true;
    return filtro.ateId !== undefined && a.at === filtro.ate && a.id < filtro.ateId;
  };
  const linhas = visivel.activity.filter(
    (a) =>
      a.objectType === "task" &&
      (filtro.ator === undefined || a.actor.id === filtro.ator) &&
      (filtro.objetoId === undefined || a.objectId === filtro.objetoId) &&
      depoisDoCursor(a),
  );
  linhas.sort((a, b) => (a.at === b.at ? (a.id < b.id ? 1 : a.id > b.id ? -1 : 0) : a.at < b.at ? 1 : -1));
  return linhas.slice(0, filtro.limite);
}
