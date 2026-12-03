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

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, Trash2, Undo2 } from "lucide-react";
import { useData, useFatiasCarregadas, useRun, useSession } from "@/dados/store";
import { useInativos } from "@/dados/inativos";
import { useContagensDasListas } from "@/dados/tarefas/contagens";
import { containerAdminRefusal, effectiveLifecycleOfContainer, memberReachesContainer, memberReachesDoc, memberSeesTask } from "@n1/dominio/derive";
import { archiveContainer, restoreContainer, trashContainer, unarchiveContainer } from "@n1/dominio/operations";
import { containerTrashRefusal, type TipoDeConteiner } from "@n1/dominio/operations/structure";
import type { DataState } from "@n1/dominio/state";
import type { ContagemDaLista } from "@n1/dominio/fatias-do-estado";
import type { Folder, Id, Lifecycle, List, Space } from "@n1/dominio/types";
import { ConfirmDialog, contagem, focoCaiu, type AcaoDoCabecalho, type ItemDeMenu } from "@/features/shell/ui";

/**
 * O aviso do gesto. Terceira passada · P3-7 (U-223): o terceiro argumento, opcional, é o "Desfazer" do aviso (hoje só o
 * de Arquivar); quem relata com dois argumentos (a árvore, as páginas) continua valendo.
 */
type Report = (result: { ok: boolean; error?: string }, message: string, desfazer?: () => void) => void;

/**
 * Terceira passada · P3-7 (U-223) — para onde o foco vai quando o gesto tira da tela o botão que o tinha (Arquivar vira
 * Desarquivar, a faixa da Lista arquivada sai): "titulo", o `h1` da tela; ou uma função que devolve o nó a focar.
 */
export type FocoQueCaiu = "titulo" | (() => HTMLElement | null | undefined);

/** O `h1` da tela: o do `<main>` da casca (`#conteudo`) e, fora dela, o primeiro da página. */
function tituloDaTela(): HTMLElement | null {
  return document.getElementById("conteudo")?.querySelector<HTMLElement>("h1") ?? document.querySelector<HTMLElement>("h1");
}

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
  /**
   * Fase 18 × passada de UI: no estado fatiado as Tarefas não estão todas na memória, então o número vem do servidor
   * (`GET /listas/contagens`). `true` enquanto ele não chegou: `tarefas` é 0 e NÃO vale como "não há Tarefa".
   */
  readonly conferindo?: true;
}

/** De onde vêm as Tarefas de dentro no estado fatiado: as contagens do servidor e qual conta delas vale. */
export interface TarefasDoServidor {
  readonly contagens: Readonly<Record<Id, ContagemDaLista>> | undefined;
  readonly campo: "ativas" | "foraDaLixeira";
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
  doServidor?: TarefasDoServidor,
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
  const base = { pastas: pastas.length, subpastas: subpastas.length, listas: kind === "list" ? 0 : listas.length };
  if (doServidor) {
    // Estado fatiado: as Tarefas de dentro vêm do servidor, que as conta pelo mesmo critério de `conta` (`campo`).
    if (doServidor.contagens === undefined) return { ...base, tarefas: 0, conferindo: true };
    const { contagens, campo } = doServidor;
    return { ...base, tarefas: listas.reduce((soma, listId) => soma + (contagens[listId]?.[campo] ?? 0), 0) };
  }
  const dasListas = new Set(listas);
  const tarefas = state.tasks.filter((t) => dasListas.has(t.listId) && conta(t.lifecycle)).length;
  return { ...base, tarefas };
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
 * lixeira, e os de baixo, em qualquer nível (Pastas, Listas, Documentos e Tarefas), cujo estado PRÓPRIO é "na lixeira".
 * É o número do link "Ver na lixeira" da página do Espaço e da Pasta. Só o que quem olha alcança entra na conta.
 *
 * No estado fatiado (`doServidor`) as Tarefas na lixeira não estão na memória: o servidor conta por Lista
 * (`todas - foraDaLixeira`, já recortado pelo que o Membro vê), e enquanto a contagem não chega elas não entram.
 * Os contêineres e os Documentos na lixeira chegam por `useInativos("conteineres")`.
 */
export function itensNaLixeiraSob(
  state: DataState,
  memberId: string,
  id: string,
  doServidor?: { readonly contagens: Readonly<Record<Id, ContagemDaLista>> | undefined },
): number {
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
  // Uma api de antes desta conta (sem `foraDaLixeira` na contagem) não diz quantas estão na lixeira: nenhuma entra, em vez de
  // tomar `todas` por "na lixeira" e inflar o número.
  const naLixeiraDaLista = (listId: Id): number => {
    const conta = doServidor?.contagens?.[listId];
    return conta?.foraDaLixeira === undefined ? 0 : Math.max(0, conta.todas - conta.foraDaLixeira);
  };
  const tarefasNaLixeira = doServidor
    ? [...dasListas].reduce((soma, listId) => soma + naLixeiraDaLista(listId), 0)
    : state.tasks.filter((t) => dasListas.has(t.listId) && t.lifecycle === "naLixeira" && memberSeesTask(state, memberId, t.id)).length;
  // Fase 19: o Documento mora no Espaço ou na Pasta, ao lado das Listas, e vai à Lixeira com o próprio estado.
  const docsNaLixeira = (state.docs ?? []).filter((d) => pais.has(d.parentId) && d.lifecycle === "naLixeira" && memberReachesDoc(state, memberId, d.id)).length;
  return proprio + pastasNaLixeira + listasNaLixeira + tarefasNaLixeira + docsNaLixeira;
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
  aoCairOFoco,
}: {
  readonly kind: TipoDeConteiner;
  readonly container: Conteiner | undefined;
  readonly report: Report;
  /**
   * Terceira passada · P3-7 (U-223): para onde o foco vai depois de um gesto que deu certo (arquivar, desarquivar,
   * restaurar, enviar à lixeira e o Desfazer do aviso), SÓ se ele caiu (`focoCaiu`: no `<body>`, num nó que saiu, sem
   * diálogo por cima). O efeito roda depois de o diálogo e o menu devolverem o foco, então nunca briga com eles (o ⋯ que
   * fica na tela continua com o foco). Sem a prop, nada muda (a árvore, que já foca a linha vizinha).
   */
  readonly aoCairOFoco?: FocoQueCaiu;
}): CicloDeVidaDoConteiner {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const run = useRun();
  const [confirmando, setConfirmando] = useState<"arquivar" | "lixeira" | null>(null);
  // Fase 18 (D-18-06, D-18-09): no estado fatiado as Tarefas (e o que está arquivado) não estão todos na memória. Com uma
  // confirmação aberta, o servidor conta as Tarefas de dentro e traz os contêineres arquivados; sem ela não se pede nada.
  const fatiado = useFatiasCarregadas().modo === "fatiado";
  const contagens = useContagensDasListas({ pausado: !fatiado || confirmando === null });
  const arquivadosDeDentro = useInativos("conteineres", undefined, fatiado && confirmando === "lixeira");
  // Um objeto novo a cada pedido: dois gestos seguidos também focam. O destino é lido no efeito (o mais recente).
  const [pedidoDeFoco, setPedidoDeFoco] = useState<object | null>(null);
  const destinoDoFoco = useRef(aoCairOFoco);
  useEffect(() => {
    destinoDoFoco.current = aoCairOFoco;
  });
  useEffect(() => {
    const destino = destinoDoFoco.current;
    if (!pedidoDeFoco || !destino) return;
    const alvo = destino === "titulo" ? tituloDaTela() : destino();
    if (!alvo || !focoCaiu(alvo)) return;
    if (destino === "titulo" && !alvo.hasAttribute("tabindex")) alvo.setAttribute("tabindex", "-1");
    alvo.focus({ preventScroll: destino === "titulo" });
  }, [pedidoDeFoco]);
  /** Grava, avisa e, se deu certo, pede o foco (só age se ele cair). */
  const gesto = (resultado: { ok: boolean; error?: string }, frase: string, desfazer?: () => void) => {
    if (desfazer && resultado.ok) report(resultado, frase, desfazer);
    else report(resultado, frase);
    if (resultado.ok) setPedidoDeFoco({});
  };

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
  const naOperacao = container ? oQueHaDentro(state, kind, container.id, undefined, fatiado ? { contagens, campo: "ativas" } : undefined) : vazio;
  const foraDaLixeira = container
    ? oQueHaDentro(state, kind, container.id, (l) => l !== "naLixeira", fatiado ? { contagens, campo: "foraDaLixeira" } : undefined)
    : vazio;
  // Com a confirmação aberta e o servidor ainda sem responder, não se afirma o que vai junto: o botão espera.
  const conferindo =
    confirmando === "arquivar" ? naOperacao.conferindo === true : confirmando === "lixeira" ? foraDaLixeira.conferindo === true || arquivadosDeDentro.carregando : false;
  const textoNaOperacao = contagemDoQueHaDentro(naOperacao);
  const textoForaDaLixeira = contagemDoQueHaDentro(foraDaLixeira);

  const desarquivar = () => {
    if (!container) return;
    gesto(run((data, me) => unarchiveContainer(data, me, kind, container.id)), `${nome} ${flexao("desarquivado", "desarquivada")}.`);
  };
  // §13 — o aviso quantifica a cascata, com o número contado ANTES do gesto (o que estava na operação).
  // Terceira passada · P3-7 (U-223): o aviso traz "Desfazer", que desarquiva (a volta é exata: arquivar só muda o estado
  // próprio, e o de baixo volta junto; só o cronômetro que corria numa Tarefa de dentro continua fechado).
  const arquivarAgora = () => {
    if (!container) return;
    const junto = textoNaOperacao === "" ? "" : ` ${textoNaOperacao} ${noPlural(naOperacao) ? "ficaram arquivadas" : "ficou arquivada"}.`;
    gesto(run((data, me) => archiveContainer(data, me, kind, container.id)), `${nome} ${flexao("arquivado", "arquivada")}.${junto}`, desarquivar);
  };
  const arquivar = () => {
    if (!container || motivoDeAdmin) return;
    // Vazio, arquiva no clique: não há nada que saia da operação junto (WP4; o Desfazer do aviso cobre o engano). No estado
    // fatiado, uma Lista não se sabe vazia sem o número do servidor: ela sempre confirma (a Pasta e o Espaço sem nenhuma
    // Lista dentro não têm Tarefa, e seguem no clique).
    if (textoNaOperacao === "" && !(fatiado && kind === "list")) arquivarAgora();
    else setConfirmando("arquivar");
  };
  const restaurar = () => {
    if (!container) return;
    gesto(run((data, me) => restoreContainer(data, me, kind, container.id)), `${nome} ${flexao("restaurado", "restaurada")}.`);
  };
  const pedirLixeira = () => {
    if (container && !motivoDeLixeira) setConfirmando("lixeira");
  };
  const enviarALixeira = () => {
    if (!container) return;
    const junto = textoForaDaLixeira === "" ? "" : ` ${textoForaDaLixeira} ${noPlural(foraDaLixeira) ? "foram" : "foi"} junto.`;
    gesto(run((data, me) => trashContainer(data, me, kind, container.id)), `${nome} ${flexao("enviado", "enviada")} à lixeira.${junto}`);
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
        description={`Arquivar tira ${artigo} ${nome} da operação${textoNaOperacao === "" ? "" : ` junto com ${textoNaOperacao}`}: tudo some das Visualizações e fica só para consulta. Dá para desarquivar quando quiser.`}
        confirmLabel="Arquivar"
        {...(conferindo ? { confirmDisabledReason: "Conferindo o que sai da operação…" } : {})}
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
        {...(conferindo ? { confirmDisabledReason: "Conferindo o que vai junto…" } : {})}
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
