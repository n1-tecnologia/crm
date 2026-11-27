/**
 * Os sete perfis das consultas de Tarefa da Fase 18 (18-10): Proprietário, Administrador, A, B, Convidado e dois Membros
 * extras que só alcançam UMA Tarefa de uma Lista que a Lista não lhes abre — um por concessão direta e outro nomeado só
 * por Campo `person`. SÓ TESTES, sobre `montarEspacoDeVazamento`.
 *
 * `prepararPerfisExtras` muta o estado em memória ANTES de `semearEspacoDeVazamento`; `appDosPerfis` monta o app com os
 * sete tokens (os dois extras não entram em `TOKENS_DE_VAZAMENTO`, que outras suítes iteram).
 */

import type { DataState, Id, Member } from "@n1/dominio";
import { isTerminalCategory, memberReachesContainer, statusCategory } from "@n1/dominio/derive";
import { CP } from "@n1/dominio/operations";
import { setTaskFieldValue } from "@n1/dominio/operations/tasks";
import { buildApp, type OpcoesDoApp } from "../app";
import { TOKENS_DE_VAZAMENTO, type EspacoDeVazamento } from "./espaco-de-vazamento";

export type Perfil = "proprietario" | "administrador" | "a" | "b" | "convidado" | "concedido" | "nomeado";
export const PERFIS: readonly Perfil[] = ["proprietario", "administrador", "a", "b", "convidado", "concedido", "nomeado"];
export const TOKENS_DOS_PERFIS: Record<Perfil, string> = { ...TOKENS_DE_VAZAMENTO, concedido: "token-concedido", nomeado: "token-nomeado" };

export interface PerfisExtras {
  readonly concedido: Member;
  readonly nomeado: Member;
  /** A Tarefa aberta que o `concedido` alcança só pela concessão direta. */
  readonly tarefaDaConcessao: Id;
  /** A Tarefa de Contas a pagar que o `nomeado` alcança só por estar no Campo Pessoa. */
  readonly tarefaDoCampo: Id;
}

const novoMembro = (base: Member, rotulo: string): Member => ({
  ...structuredClone(base),
  id: `mem_perfil_${rotulo}`,
  userId: `usr_perfil_${rotulo}`,
  displayName: `Membro ${rotulo}`,
  userMemory: { enabled: true, items: [] },
});

export function prepararPerfisExtras(espaco: EspacoDeVazamento): PerfisExtras {
  const e: DataState = espaco.estado;
  const dono = espaco.membros.proprietario.id;
  const concedido = novoMembro(espaco.membros.a, "concedido");
  const nomeado = novoMembro(espaco.membros.a, "nomeado");
  e.members.push(concedido, nomeado);

  const abertaFora = (m: Member) =>
    e.tasks.filter(
      (t) => t.lifecycle === "ativo" && t.parentTaskId === undefined && !isTerminalCategory(statusCategory(e, t)) && !memberReachesContainer(e, m.id, "list", t.listId),
    );
  const daConcessao = abertaFora(concedido).find((t) => t.listId !== CP.listId) ?? abertaFora(concedido)[0];
  if (!daConcessao) throw new Error("o seed precisa de uma Tarefa aberta numa Lista que o Membro extra não alcança");
  e.grants.push({
    id: "gr_perfil_concessao",
    workspaceId: e.workspace.id,
    subjectKind: "member",
    subjectId: concedido.id,
    action: "ver",
    resourceType: "task",
    resourceId: daConcessao.id,
    scope: "subarvore",
    origin: "concessaoDireta",
    grantedBy: dono,
    grantedAt: new Date().toISOString(),
  });

  const doCampo = e.tasks.find(
    (t) => t.listId === CP.listId && t.lifecycle === "ativo" && t.parentTaskId === undefined && !isTerminalCategory(statusCategory(e, t)) && t.id !== daConcessao.id,
  );
  if (!doCampo) throw new Error("o seed precisa de uma conta a pagar aberta");
  const resultado = setTaskFieldValue(e, dono, doCampo.id, CP.fields.pessoa, nomeado.id);
  if (!resultado.ok) throw new Error("o seed do teste não conseguiu nomear o Membro no Campo Pessoa");
  return { concedido, nomeado, tarefaDaConcessao: daConcessao.id, tarefaDoCampo: doCampo.id };
}

export const membroDoPerfil = (espaco: EspacoDeVazamento, extras: PerfisExtras, perfil: Perfil): Member =>
  perfil === "concedido" || perfil === "nomeado" ? extras[perfil] : espaco.membros[perfil];

/** O app Fastify do Espaço com os sete tokens; `extras` entra por cima (por exemplo `tarefas: { consultas }`). */
export function appDosPerfis(
  espaco: EspacoDeVazamento,
  extras: PerfisExtras,
  opcoes: Omit<OpcoesDoApp, "workspaceId" | "verificarToken" | "resolverMembro"> = {},
) {
  const usuarios = new Map<string, string | undefined>([
    ...PERFIS.map((p): [string, string | undefined] => [TOKENS_DOS_PERFIS[p], membroDoPerfil(espaco, extras, p).userId]),
    [TOKENS_DE_VAZAMENTO.suspenso, espaco.membros.suspenso.userId],
  ]);
  return buildApp({
    logger: false,
    ...opcoes,
    workspaceId: espaco.workspaceId,
    verificarToken: async (token) => {
      const sub = usuarios.get(token);
      return sub ? { sub } : null;
    },
    resolverMembro: async (_workspaceId, userId) => espaco.estado.members.find((m) => m.userId === userId),
  });
}
