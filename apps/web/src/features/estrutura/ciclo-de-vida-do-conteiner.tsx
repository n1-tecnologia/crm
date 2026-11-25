"use client";

/**
 * O CICLO DE VIDA DE UM CONTÊINER (Espaço, Pasta, Subpasta, Lista) num lugar
 * só (WP4 do pente fino): o que o ⋯ do cabeçalho oferece (Arquivar e, no fim,
 * em vermelho, Enviar à lixeira), a primária que substitui a ação da tela
 * quando o estado próprio não é ativo (Desarquivar ou Restaurar, PADRÕES §1),
 * as confirmações e o que o painel "Ciclo de vida" das Configurações desenha.
 * As regras moram no domínio (`archiveContainer`, `trashContainer`…); a tela
 * só repete a recusa como motivo do controle desligado.
 *
 * Arquivar um contêiner com alguma coisa dentro pede confirmação e diz quanto
 * sai da operação (PADRÕES §12: "arquivar contêiner com descendentes"); um
 * contêiner vazio arquiva no clique. Enviar à lixeira sempre confirma. O aviso
 * de sucesso quantifica a cascata (PADRÕES §13: "Pasta arquivada. 3 Listas e
 * 47 Tarefas ficaram arquivadas.").
 *
 * Os diálogos (`dialogos`) são renderizados pela tela FORA do `PageHeader`: o
 * cabeçalho é `sticky` com `z-index` e prenderia o `fixed` sob ele.
 *
 * O contêiner pode chegar indefinido (a página da Lista chama o gancho antes do
 * retorno de "não encontrada", como todo gancho): aí nada é oferecido.
 */

import { useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, Trash2, Undo2 } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import { containerAdminRefusal, effectiveLifecycleOfContainer, memberReachesContainer, memberSeesTask } from "@n1/dominio/derive";
import { archiveContainer, restoreContainer, trashContainer, unarchiveContainer } from "@n1/dominio/operations";
import { containerTrashRefusal, type TipoDeConteiner } from "@n1/dominio/operations/structure";
import type { DataState } from "@n1/dominio/state";
import type { Folder, Lifecycle, List, Space } from "@n1/dominio/types";
import { ConfirmDialog, contagem, type AcaoDoCabecalho, type ItemDeMenu } from "@/features/shell/ui";

type Report = (result: { ok: boolean; error?: string }, message: string) => void;

type Conteiner = Space | Folder | List;

/** O nome do contêiner e o gênero da palavra: "Subpasta" é a Pasta que mora dentro de outra Pasta. */
export function palavraDoConteiner(kind: TipoDeConteiner, container: Conteiner | undefined): { readonly nome: string; readonly feminino: boolean } {
  if (kind === "space") return { nome: "Espaço", feminino: false };
  if (kind === "list") return { nome: "Lista", feminino: true };
  return { nome: container && "parentType" in container && container.parentType === "folder" ? "Subpasta" : "Pasta", feminino: true };
}

/** O que mora abaixo de um contêiner. As Pastas de dentro de outra Pasta são Subpastas, contadas à parte. */
export interface OQueHaDentro {
  readonly pastas: number;
  readonly subpastas: number;
  readonly listas: number;
  readonly tarefas: number;
}

/**
 * Quanto mora abaixo de um contêiner, contando só o que tem o estado pedido (o que ainda está na
 * operação, ou fora da lixeira). A descida para numa Pasta que não conta: o que mora nela já não
 * está no estado pedido.
 */
export function oQueHaDentro(
  state: DataState,
  kind: TipoDeConteiner,
  id: string,
  conta: (lifecycle: Lifecycle) => boolean = (l) => l === "ativo",
): OQueHaDentro {
  const pastas: string[] = [];
  const subpastas: string[] = [];
  const listas: string[] = [];
  if (kind === "list") listas.push(id);
  else {
    const fila = [id];
    while (fila.length > 0) {
      const atual = fila.shift();
      for (const pasta of state.folders) {
        if (pasta.parentId !== atual || !conta(pasta.lifecycle)) continue;
        (pasta.parentType === "folder" ? subpastas : pastas).push(pasta.id);
        fila.push(pasta.id);
      }
      for (const lista of state.lists) if (lista.parentId === atual && conta(lista.lifecycle)) listas.push(lista.id);
    }
  }
  const dasListas = new Set(listas);
  const tarefas = state.tasks.filter((t) => dasListas.has(t.listId) && conta(t.lifecycle)).length;
  return { pastas: pastas.length, subpastas: subpastas.length, listas: kind === "list" ? 0 : listas.length, tarefas };
}

/** "2 Pastas, 3 Subpastas, 5 Listas e 1 Tarefa": só as partes que não são zero; vazio quando não há nada. */
export function contagemDoQueHaDentro(dentro: OQueHaDentro): string {
  // U-064: o número em pt-BR ("3.034 Tarefas"), com a palavra que concorda com ele.
  const parte = (n: number, um: string, varios: string) => (n > 0 ? contagem(n, um, varios) : "");
  const partes = [
    parte(dentro.pastas, "Pasta", "Pastas"),
    parte(dentro.subpastas, "Subpasta", "Subpastas"),
    parte(dentro.listas, "Lista", "Listas"),
    parte(dentro.tarefas, "Tarefa", "Tarefas"),
  ].filter(Boolean);
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}`;
}

/**
 * Fechamento · Frente B (o que o G5 deixou ao dono): o que a lixeira faz com um contêiner, na frase da confirmação.
 * O domínio não elimina Espaço, Pasta nem Lista (só `purgeExpiredTasks` elimina, e só Tarefas): o contêiner fica até
 * alguém restaurar. As Tarefas que vão junto entram na lixeira com ele e, essas sim, são eliminadas no prazo.
 * Exportada para o teste: a frase é a regra.
 */
export function fraseDoPrazoDoConteiner(tarefasQueVaoJunto: number, retencao: number): string {
  const dias = contagem(retencao, "dia", "dias");
  if (tarefasQueVaoJunto === 0) return "Fica na lixeira até alguém restaurar.";
  const tarefas = tarefasQueVaoJunto === 1 ? "a Tarefa que vai junto é eliminada" : "as Tarefas que vão junto são eliminadas";
  return `Fica na lixeira até alguém restaurar; ${tarefas} depois de ${dias}.`;
}

/**
 * Fechamento · Frente B (revisão): a descrição inteira da confirmação de "Enviar à lixeira": o que vai junto, o prazo e
 * a volta. A volta não promete "tudo": `restoreContainer` só devolve o que ainda está na lixeira com a marca do envio, e
 * as Tarefas que foram junto saem de vez no prazo (ou antes, pelo "Eliminar agora"). Com o contêiner sem prazo, restaurar
 * depois disso é um caso real. A mesma ideia do painel "Ciclo de vida" ("Restaurar devolve o que ainda estiver lá como
 * estava"). Exportada para o teste.
 */
export function fraseDaLixeiraDoConteiner(oQueVaiJunto: OQueHaDentro, retencao: number): string {
  const vaiJunto = contagemDoQueHaDentro(oQueVaiJunto);
  const prazo = fraseDoPrazoDoConteiner(oQueVaiJunto.tarefas, retencao);
  if (vaiJunto === "") return prazo;
  return `Vai junto: ${vaiJunto}. ${prazo} O que ainda estiver na lixeira volta junto ao restaurar.`;
}

/** A concordância do que vai junto: "1 Tarefa ficou", "3 Listas e 1 Tarefa ficaram" (as quatro palavras são femininas). */
function noPlural(dentro: OQueHaDentro): boolean {
  const partes = [dentro.pastas, dentro.subpastas, dentro.listas, dentro.tarefas].filter((n) => n > 0);
  return !(partes.length === 1 && partes[0] === 1);
}

/**
 * Quantos registros a Lixeira mostra recortada por `?origem=<id>`: o próprio contêiner, se está na
 * lixeira, e os de baixo, em qualquer nível, cujo estado PRÓPRIO é "na lixeira". É o número do link
 * "Ver na lixeira" da página do Espaço e da Pasta. Só o que quem olha alcança entra na conta.
 */
export function itensNaLixeiraSob(state: DataState, memberId: string, id: string): number {
  const proprio = [...state.spaces, ...state.folders].find((c) => c.id === id)?.lifecycle === "naLixeira" ? 1 : 0;
  const pastas = new Set<string>();
  const fila = [id];
  while (fila.length > 0) {
    const atual = fila.shift();
    for (const pasta of state.folders) {
      if (pasta.parentId !== atual || pastas.has(pasta.id)) continue;
      pastas.add(pasta.id);
      fila.push(pasta.id);
    }
  }
  const pais = new Set([id, ...pastas]);
  const listas = state.lists.filter((l) => pais.has(l.parentId));
  const dasListas = new Set(listas.map((l) => l.id));
  const pastasNaLixeira = [...pastas].filter((pastaId) => {
    const pasta = state.folders.find((f) => f.id === pastaId);
    return pasta?.lifecycle === "naLixeira" && memberReachesContainer(state, memberId, "folder", pastaId);
  }).length;
  const listasNaLixeira = listas.filter((l) => l.lifecycle === "naLixeira" && memberReachesContainer(state, memberId, "list", l.id)).length;
  const tarefasNaLixeira = state.tasks.filter((t) => dasListas.has(t.listId) && t.lifecycle === "naLixeira" && memberSeesTask(state, memberId, t.id)).length;
  return proprio + pastasNaLixeira + listasNaLixeira + tarefasNaLixeira;
}

export interface CicloDeVidaDoConteiner {
  /** O estado próprio e o efetivo (que pode vir de um contêiner acima, B36). */
  readonly proprio: Lifecycle;
  readonly efetivo: Lifecycle;
  readonly palavra: { readonly nome: string; readonly feminino: boolean };
  /**
   * PADRÕES §1 — com o estado PRÓPRIO fora de "ativo", a ação primária da tela vira o caminho de volta:
   * Desarquivar (arquivado) ou Restaurar (na lixeira). Ativo, não há.
   */
  readonly primaria: AcaoDoCabecalho | undefined;
  /** Os itens do ⋯ que não destroem: Arquivar, quando o estado próprio é ativo (a volta mora na primária). */
  readonly menu: readonly ItemDeMenu[];
  /** O que vai no fim do ⋯, depois do separador e em vermelho: Enviar à lixeira. */
  readonly destrutivas: readonly Omit<ItemDeMenu, "destructive">[];
  /** As confirmações: a tela as renderiza fora do cabeçalho. */
  readonly dialogos: ReactNode;
  /** Os mesmos gestos, para os botões do painel "Ciclo de vida". */
  readonly arquivar: () => void;
  readonly desarquivar: () => void;
  readonly restaurar: () => void;
  readonly pedirLixeira: () => void;
  readonly motivoDeAdmin: string | undefined;
  readonly motivoDeLixeira: string | undefined;
  readonly retencao: number;
}

export function useCicloDeVidaDoConteiner({
  kind,
  container,
  report,
}: {
  readonly kind: TipoDeConteiner;
  readonly container: Conteiner | undefined;
  readonly report: Report;
}): CicloDeVidaDoConteiner {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const run = useRun();
  const [confirmando, setConfirmando] = useState<"arquivar" | "lixeira" | null>(null);

  const palavra = palavraDoConteiner(kind, container);
  const { nome, feminino } = palavra;
  const artigo = feminino ? "a" : "o";
  const flexao = (masculino: string, femininoTexto: string) => (feminino ? femininoTexto : masculino);
  const proprio: Lifecycle = container?.lifecycle ?? "ativo";
  const efetivo: Lifecycle = container ? effectiveLifecycleOfContainer(state, kind, container.id) : "ativo";
  const motivoDeAdmin = container ? containerAdminRefusal(state, memberId, kind, container.id) : undefined;
  const motivoDeLixeira = container ? containerTrashRefusal(state, memberId, kind, container.id) : undefined;
  const retencao = state.workspace.trashPolicy.retentionDays;

  const vazio: OQueHaDentro = { pastas: 0, subpastas: 0, listas: 0, tarefas: 0 };
  const naOperacao = container ? oQueHaDentro(state, kind, container.id) : vazio;
  const foraDaLixeira = container ? oQueHaDentro(state, kind, container.id, (l) => l !== "naLixeira") : vazio;
  const textoNaOperacao = contagemDoQueHaDentro(naOperacao);
  const textoForaDaLixeira = contagemDoQueHaDentro(foraDaLixeira);

  // §13 — o aviso quantifica a cascata, com o número contado ANTES do gesto (o que estava na operação).
  const arquivarAgora = () => {
    if (!container) return;
    const junto = textoNaOperacao === "" ? "" : ` ${textoNaOperacao} ${noPlural(naOperacao) ? "ficaram arquivadas" : "ficou arquivada"}.`;
    report(run((data, me) => archiveContainer(data, me, kind, container.id)), `${nome} ${flexao("arquivado", "arquivada")}.${junto}`);
  };
  const arquivar = () => {
    if (!container || motivoDeAdmin) return;
    // Vazio, arquiva no clique: não há nada que saia da operação junto.
    if (textoNaOperacao === "") arquivarAgora();
    else setConfirmando("arquivar");
  };
  const desarquivar = () => {
    if (!container) return;
    report(run((data, me) => unarchiveContainer(data, me, kind, container.id)), `${nome} ${flexao("desarquivado", "desarquivada")}.`);
  };
  const restaurar = () => {
    if (!container) return;
    report(run((data, me) => restoreContainer(data, me, kind, container.id)), `${nome} ${flexao("restaurado", "restaurada")}.`);
  };
  const pedirLixeira = () => {
    if (container && !motivoDeLixeira) setConfirmando("lixeira");
  };
  const enviarALixeira = () => {
    if (!container) return;
    const junto = textoForaDaLixeira === "" ? "" : ` ${textoForaDaLixeira} ${noPlural(foraDaLixeira) ? "foram" : "foi"} junto.`;
    report(run((data, me) => trashContainer(data, me, kind, container.id)), `${nome} ${flexao("enviado", "enviada")} à lixeira.${junto}`);
  };

  const primaria: AcaoDoCabecalho | undefined = !container
    ? undefined
    : proprio === "arquivado"
      ? { rotulo: "Desarquivar", icone: ArchiveRestore, onClick: desarquivar, ...(motivoDeAdmin ? { desligadoPor: motivoDeAdmin } : {}) }
      : proprio === "naLixeira"
        ? { rotulo: "Restaurar", icone: Undo2, onClick: restaurar, ...(motivoDeLixeira ? { desligadoPor: motivoDeLixeira } : {}) }
        : undefined;
  const menu: ItemDeMenu[] =
    container && proprio === "ativo"
      ? [{ label: "Arquivar", icone: Archive, onSelect: arquivar, ...(motivoDeAdmin ? { disabledReason: motivoDeAdmin } : {}) }]
      : [];
  const destrutivas: Omit<ItemDeMenu, "destructive">[] =
    !container || proprio === "naLixeira"
      ? []
      : [{ label: "Enviar à lixeira", icone: Trash2, onSelect: pedirLixeira, ...(motivoDeLixeira ? { disabledReason: motivoDeLixeira } : {}) }];

  const dialogos = container ? (
    <>
      <ConfirmDialog
        open={confirmando === "arquivar"}
        title={`Arquivar ${artigo} ${nome} “${container.name}”?`}
        description={`Arquivar tira ${artigo} ${nome} da operação junto com ${textoNaOperacao}: tudo some das Visualizações e fica só para consulta. Dá para desarquivar quando quiser.`}
        confirmLabel="Arquivar"
        focoInicial="confirmar"
        onConfirm={() => {
          setConfirmando(null);
          arquivarAgora();
        }}
        onCancel={() => setConfirmando(null)}
      />
      <ConfirmDialog
        open={confirmando === "lixeira"}
        title={`Enviar ${artigo} ${nome} “${container.name}” à lixeira?`}
        description={fraseDaLixeiraDoConteiner(foraDaLixeira, retencao)}
        confirmLabel="Enviar à lixeira"
        destructive
        onConfirm={() => {
          setConfirmando(null);
          enviarALixeira();
        }}
        onCancel={() => setConfirmando(null)}
      />
    </>
  ) : null;

  return {
    proprio,
    efetivo,
    palavra,
    primaria,
    menu,
    destrutivas,
    dialogos,
    arquivar,
    desarquivar,
    restaurar,
    pedirLixeira,
    motivoDeAdmin,
    motivoDeLixeira,
    retencao,
  };
}
