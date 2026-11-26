"use client";

/**
 * 2.1.8, D-16 — a linha de origem no topo de cada aba de aspecto das
 * Configurações. Uma só pergunta respondida em uma linha: DE ONDE vem o valor
 * desta aba, ou QUEM o bloqueia. A tela não decide nada: lê `origemDoAspecto`,
 * `contagemAcumulada` e `bloqueioAcima` do domínio, e a frase de recusa é a que
 * a operação devolveria (`blockedAbove`) — as duas nunca divergem.
 *
 * Aspectos que SUBSTITUEM (Conjunto de Status, Funcionalidades, Visualizações
 * padrão) mostram a origem; os que ACUMULAM (Campos, Tipos de Tarefa) mostram
 * quantos o nível define e quantos herda.
 *
 * 2.6.5 item 7, D-15, D-16 — Espaço e Pasta/Subpasta ganham, na mesma faixa, o
 * interruptor «Bloquear para os níveis abaixo» (`InterruptorDeBloqueio`). A Lista
 * nunca o mostra (D-15: ela não bloqueia). A tela não decide a regra: chama
 * `setContainerBlock` e mostra a frase que o domínio devolver.
 */

import Link from "next/link";
import { Lock } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useData, useRunConfirmado, useSession } from "@/dados/store";
import {
  bloqueioAcima,
  containerAdminRefusal,
  containerPath,
  contagemAcumulada,
  effectiveLifecycleOfContainer,
  origemDoAspecto,
  sobrescritasAbaixo,
} from "@n1/dominio/derive";
import { setContainerBlock } from "@n1/dominio/operations";
import { ASPECTOS_QUE_SUBSTITUEM, blockedAbove } from "@n1/dominio/operations/configuration";
import { CHAVES_DAS_FUNCIONALIDADES, ReadOnlyNote, nesteNivel } from "@/features/estrutura/configuration-editors";
import { Icone, Pilula, TextoTruncado, Toast, Toggle } from "@/features/shell/ui";
import type { DataState } from "@n1/dominio/state";
import { useFormat } from "@/features/shell/use-format";
import type { ConfigurableAspect, Id } from "@n1/dominio/types";

type TipoDeConteiner = "space" | "folder" | "list";

/** Quantos nomes de "Já definido em" aparecem antes do "Ver mais". */
const PRIMEIROS_ABAIXO = 5;

/** "Subpasta" é a Pasta que mora dentro de outra Pasta: o dado é o mesmo, a palavra muda. */
function palavraDoTipo(state: DataState, tipo: "space" | "folder", id: Id): "Espaço" | "Pasta" | "Subpasta" {
  if (tipo === "space") return "Espaço";
  return state.folders.find((f) => f.id === id)?.parentType === "folder" ? "Subpasta" : "Pasta";
}

/** O nome do aspecto no Toast, com a concordância fixada pelo UI-SPEC («Aspecto × frase»). */
const FRASE_DO_BLOQUEIO: Partial<Record<ConfigurableAspect, { readonly bloquear: string; readonly liberar: string }>> = {
  statusSet: {
    bloquear: "Conjunto de Status bloqueado para os níveis abaixo.",
    liberar: "Conjunto de Status liberado para os níveis abaixo.",
  },
  features: {
    bloquear: "Funcionalidades bloqueadas para os níveis abaixo.",
    liberar: "Funcionalidades liberadas para os níveis abaixo.",
  },
  defaultViews: {
    bloquear: "Visualizações padrão bloqueadas para os níveis abaixo.",
    liberar: "Visualizações padrão liberadas para os níveis abaixo.",
  },
  fieldDefinitions: {
    bloquear: "Campos bloqueados para os níveis abaixo.",
    liberar: "Campos liberados para os níveis abaixo.",
  },
  taskTypes: {
    bloquear: "Tipos de Tarefa bloqueados para os níveis abaixo.",
    liberar: "Tipos de Tarefa liberados para os níveis abaixo.",
  },
};

/** A chave de `?aba=` de cada aspecto: o link «Já definido em:» abre o contêiner NA MESMA aba (container-settings.tsx). */
const ABA_DO_ASPECTO: Partial<Record<ConfigurableAspect, string>> = {
  statusSet: "status",
  features: "funcionalidades",
  fieldDefinitions: "campos",
  taskTypes: "tipos-de-tarefa",
  defaultViews: "visualizacoes",
};

/** `Pasta Clientes`, `Subpasta Q3`, `Lista Propostas` — como o domínio nomeia quem sobrescreve. */
function rotuloDoDescendente(state: DataState, item: { readonly tipo: "folder" | "list"; readonly id: Id; readonly nome: string }): string {
  return `${item.tipo === "list" ? "Lista" : palavraDoTipo(state, "folder", item.id)} ${item.nome}`;
}

/**
 * D-16 — Espaço ou Pasta/Subpasta bloqueia o aspecto para os níveis abaixo. A
 * tela desliga o controle onde a operação recusaria (sem permissão, contêiner
 * inativo, ancestral já bloqueando) e deixa a operação decidir o resto: uma
 * recusa vira `Toast tone="error"` com a frase do domínio, e o interruptor fica
 * onde estava. Gravando, ele fica desligado até o servidor responder.
 */
export function InterruptorDeBloqueio({
  tipo,
  id,
  aspecto,
}: {
  readonly tipo: "space" | "folder";
  readonly id: Id;
  readonly aspecto: ConfigurableAspect;
}) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const fmt = useFormat();
  const runConfirmado = useRunConfirmado();
  const rotuloId = useId();
  const motivoId = useId();
  const listaId = useId();
  const dicaId = useId();
  const impedimentoId = useId();
  const [gravando, setGravando] = useState(false);
  // "Já definido em": os primeiros e um "Ver mais", que abre na própria página (WP4, trabalho-34). A caixa
  // de rolagem própria escondia metade dos nomes sem barra à vista.
  const [todosAbaixo, setTodosAbaixo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const container = tipo === "space" ? state.spaces.find((s) => s.id === id) : state.folders.find((f) => f.id === id);
  if (!container) return null;

  const ligado = container.blocks[aspecto] === true;
  const efetivo = effectiveLifecycleOfContainer(state, tipo, id);
  const palavra = palavraDoTipo(state, tipo, id);
  const feminino = tipo === "folder";
  const motivoDePermissao =
    containerAdminRefusal(state, memberId, tipo, id) ??
    (efetivo === "arquivado"
      ? `${palavra} ${feminino ? "arquivada" : "arquivado"}: desarquive antes de editar.`
      : efetivo === "naLixeira"
        ? `${palavra} na lixeira: restaure antes de editar.`
        : undefined);
  const bloqueadoAcima = bloqueioAcima(state, tipo, id, aspecto) !== undefined;

  // Os aspectos que ACUMULAM nunca perguntam quem está abaixo: bloquear vale só para o que vier depois.
  // Ligado, o interruptor sempre pode desligar; "impedido" só vale para quem ainda vai ligar.
  const substitui = ASPECTOS_QUE_SUBSTITUEM.has(aspecto);
  // B38a — `memberId` faz a leitura devolver só o que o Membro alcança: contêiner privado alheio não é nomeado.
  const abaixo = substitui && !ligado ? sobrescritasAbaixo(state, tipo, id, aspecto, memberId) : [];
  const impedidoPorDescendentes = abaixo.length > 0;
  const aba = ABA_DO_ASPECTO[aspecto];
  const mostraDicaDoAcumulado = !substitui && ligado;

  const alternar = (proximo: boolean): void => {
    setAviso(null);
    setErro(null);
    const { local, confirmado } = runConfirmado((data, me) => setContainerBlock(data, me, tipo, id, aspecto, proximo));
    if (!local.ok) {
      setErro(local.error ?? "Não foi possível concluir a operação.");
      return;
    }
    setGravando(true);
    void confirmado.then((resposta) => {
      setGravando(false);
      if (resposta.ok) setAviso(FRASE_DO_BLOQUEIO[aspecto]?.[proximo ? "bloquear" : "liberar"] ?? "Bloqueio alterado.");
      else setErro(resposta.error ?? "Não foi possível concluir a operação.");
    });
  };

  const desligado = gravando || motivoDePermissao !== undefined || bloqueadoAcima || impedidoPorDescendentes;
  /*
   * Terceira passada · P3-6 (U-020): o porquê do interruptor desligado mora JUNTO dele, embaixo do rótulo, e não no fim
   * da lista "Já definido em", que ocupa a largura toda embaixo (a frase ficava uns 230 px abaixo e 700 px ao lado do
   * interruptor, ligada só pelo `aria-describedby`). O número é o dos níveis listados, em pt-BR, e um só diz "no nível
   * abaixo". O interruptor é descrito pelas duas peças: a frase e a lista.
   */
  const fraseDoImpedimento = `Volte a herdar ${abaixo.length === 1 ? "no nível abaixo" : `nos ${fmt.contagem(abaixo.length, "nível", "níveis")} abaixo`} para poder bloquear.`;
  const descricaoId = impedidoPorDescendentes ? `${impedimentoId} ${listaId}` : mostraDicaDoAcumulado ? dicaId : motivoDePermissao ? motivoId : undefined;

  return (
    <>
      <div className="ml-auto flex flex-col items-end gap-1">
        <div className="flex items-center gap-2">
          <span id={rotuloId} className="app-base" style={{ color: "var(--texto-2)" }}>
            Bloquear para os níveis abaixo
          </span>
          <Toggle
            checked={ligado}
            onChange={alternar}
            labelledBy={rotuloId}
            {...(descricaoId ? { describedBy: descricaoId } : {})}
            disabled={desligado}
          />
        </div>
        {impedidoPorDescendentes ? (
          // `data-impedimento`: a linha de origem alinha pelo topo enquanto a frase existe (`CabecalhoDoAspecto`).
          <p id={impedimentoId} data-impedimento="" className="app-meta text-right">
            {fraseDoImpedimento}
          </p>
        ) : null}
      </div>
      {mostraDicaDoAcumulado ? (
        <p id={dicaId} className="app-meta basis-full">
          Os já criados continuam valendo.
        </p>
      ) : null}
      {impedidoPorDescendentes ? (
        <div id={listaId} className="basis-full grid gap-1">
          <p className="app-meta">Já definido em:</p>
          <ul className="pilha-solta">
            {(todosAbaixo ? abaixo : abaixo.slice(0, PRIMEIROS_ABAIXO)).map((item) => {
              const rotulo = rotuloDoDescendente(state, item);
              return (
                <li key={`${item.tipo}:${item.id}`} className="min-w-0">
                  <Link
                    href={`/estrutura/${item.tipo === "list" ? "listas" : "pastas"}/${item.id}/configuracoes${aba ? `?aba=${aba}` : ""}`}
                    aria-label={`Abrir as Configurações de ${rotulo}`}
                    title={rotulo}
                    className="app-base block truncate hover:underline"
                    style={{ color: "var(--texto)" }}
                  >
                    {rotulo}
                  </Link>
                </li>
              );
            })}
          </ul>
          {abaixo.length > PRIMEIROS_ABAIXO ? (
            <span>
              {/* Botão cru: o `Button` do sistema não repassa `aria-expanded`, e o "Ver mais" é um disclosure. */}
              <button type="button" className="btn alvo-toque btn-sutil btn-sm" onClick={() => setTodosAbaixo((v) => !v)} aria-expanded={todosAbaixo}>
                {todosAbaixo ? "Mostrar menos" : `Ver mais ${fmt.number(abaixo.length - PRIMEIROS_ABAIXO)}`}
              </button>
            </span>
          ) : null}
        </div>
      ) : null}
      {motivoDePermissao ? (
        <div id={motivoId} className="basis-full">
          <ReadOnlyNote reason={motivoDePermissao} />
        </div>
      ) : null}
      {aviso ? (
        <div className="basis-full">
          <Toast tone="success" onDismiss={() => setAviso(null)}>
            {aviso}
          </Toast>
        </div>
      ) : null}
      {erro ? (
        <div className="basis-full">
          <Toast tone="error" onDismiss={() => setErro(null)}>
            {erro}
          </Toast>
        </div>
      ) : null}
    </>
  );
}

/**
 * A contagem dos Tipos de Tarefa como a aba os mostra: o padrão da plataforma ("Tarefa", que nasce
 * no Espaço) conta onde ele nasce. `contagemAcumulada` o deixa de fora, e a aba dizia "0 herdados"
 * logo acima de um Tipo herdado (WP4, escritor-A-13 e trabalho-35).
 */
function contagemDosTipos(state: DataState, tipo: TipoDeConteiner, id: Id): { readonly aqui: number; readonly herdados: number } {
  const caminho = new Set(containerPath(state, tipo, id).map((n) => n.id));
  const valem = state.taskTypes.filter((t) => caminho.has(t.definedAtId));
  const aqui = valem.filter((t) => t.definedAtId === id).length;
  return { aqui, herdados: valem.length - aqui };
}

/* ── Segunda passada · G4: a origem dita do mesmo jeito em toda aba (U-048) ── */

/** As Funcionalidades que o nó define e de onde vêm as outras (U-265: "1 de 12 definida nesta Pasta"). */
export function origemDasFuncionalidades(
  state: DataState,
  tipo: TipoDeConteiner,
  id: Id,
): { readonly aqui: number; readonly total: number; readonly de: readonly { readonly tipo: "space" | "folder"; readonly id: Id; readonly nome: string }[]; readonly daPlataforma: number } {
  const caminho = containerPath(state, tipo, id);
  const proprias = (no: { readonly type: TipoDeConteiner; readonly id: Id }) =>
    (no.type === "space" ? state.spaces.find((s) => s.id === no.id) : no.type === "folder" ? state.folders.find((f) => f.id === no.id) : state.lists.find((l) => l.id === no.id))
      ?.features ?? {};
  let aqui = 0;
  let daPlataforma = 0;
  const origens = new Map<Id, { readonly tipo: "space" | "folder"; readonly id: Id; readonly nome: string }>();
  for (const chave of CHAVES_DAS_FUNCIONALIDADES) {
    if (proprias({ type: tipo, id })[chave] !== undefined) {
      aqui += 1;
      continue;
    }
    const acima = [...caminho.slice(0, -1)].reverse().find((no) => no.type !== "list" && proprias(no)[chave] !== undefined);
    if (acima && acima.type !== "list") origens.set(acima.id, { tipo: acima.type, id: acima.id, nome: acima.name });
    else daPlataforma += 1;
  }
  return { aqui, total: CHAVES_DAS_FUNCIONALIDADES.length, de: [...origens.values()], daPlataforma };
}

/** "Espaço Operações" e "Pasta Contratos": as origens numa frase ("de Espaço X e de Pasta Y"), com o padrão no fim. */
function deOnde(state: DataState, de: readonly { readonly tipo: "space" | "folder"; readonly id: Id; readonly nome: string }[], daPlataforma: number): string {
  const partes = [...de.map((no) => `de ${palavraDoTipo(state, no.tipo, no.id)} ${no.nome}`), ...(daPlataforma > 0 ? ["do padrão da plataforma"] : [])];
  if (partes.length <= 1) return partes.join("");
  return `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}`;
}

export function CabecalhoDoAspecto({
  tipo,
  id,
  aspecto,
  direita,
}: {
  readonly tipo: TipoDeConteiner;
  readonly id: Id;
  readonly aspecto: ConfigurableAspect;
  readonly direita?: ReactNode;
}) {
  const state = useData((data) => data);
  const fmt = useFormat();
  const bloqueio = bloqueioAcima(state, tipo, id, aspecto);
  const frase = bloqueio ? blockedAbove(state, tipo, id, aspecto) : undefined;

  /*
    Segunda passada (U-048): a mesma linha em toda aba, no mesmo selo. O que substitui diz de onde vem
    ("Definido nesta Pasta", "Herdado de Espaço X", "Padrão da plataforma"); as Funcionalidades, chave a
    chave, contam as definidas aqui ("1 de 12 definida nesta Pasta", U-265) e dizem de onde vêm as outras,
    uma vez (cada linha repetia "herdada"); o que acumula conta só o que existe ("21 definidos nesta Pasta ·
    3 herdados", sem "0 definidos"). Antes eram cinco jeitos na mesma tela.
  */
  const nivel = nesteNivel(state, tipo, id);
  // O texto cortado (a origem com vários níveis, o nome longo) tem o inteiro na dica, só quando corta.
  const selo = (texto: string, tom: "info" | "neutro") => (
    <Pilula tom={tom} className="max-w-full">
      <TextoTruncado className="min-w-0">{texto}</TextoTruncado>
    </Pilula>
  );
  let origem: ReactNode = null;
  let defineAqui = false;
  if (aspecto === "features") {
    const lida = origemDasFuncionalidades(state, tipo, id);
    defineAqui = lida.aqui > 0;
    const outras = deOnde(state, lida.de, lida.daPlataforma);
    if (lida.aqui === lida.total) origem = selo(`Definidas ${nivel}`, "info");
    else if (lida.aqui === 0) origem = lida.de.length === 0 ? selo("Padrão da plataforma", "neutro") : selo(`Herdadas ${outras}`, "neutro");
    else {
      const frase = `${fmt.number(lida.aqui)} de ${fmt.number(lida.total)} ${lida.aqui === 1 ? "definida" : "definidas"} ${nivel}`;
      // Terceira passada · P3-6 (U-020): o selo e a frase ao lado num grupo só, centrados entre si, também quando a
      // linha alinha pelo topo (com a frase do impedimento embaixo do interruptor).
      origem = (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {selo(frase, "info")}
          <span className="app-meta">{`as outras, ${lida.de.length === 0 ? "do padrão da plataforma" : `herdadas ${outras}`}`}</span>
        </span>
      );
    }
  } else if (aspecto === "statusSet" || aspecto === "defaultViews") {
    const lida = origemDoAspecto(state, tipo, id, aspecto);
    defineAqui = lida.origem === "aqui";
    const feminino = aspecto === "defaultViews";
    if (lida.origem === "aqui") {
      origem = selo(`${feminino ? "Definidas" : "Definido"} ${nivel}`, "info");
    } else if (lida.origem === "herdado") {
      const texto = `${feminino ? "Herdadas" : "Herdado"} de ${palavraDoTipo(state, lida.de.tipo, lida.de.id)} ${lida.de.nome}`;
      origem = selo(texto, "neutro");
    } else {
      origem = selo("Padrão da plataforma", "neutro");
    }
  } else if (aspecto === "fieldDefinitions" || aspecto === "taskTypes") {
    const { aqui, herdados } = aspecto === "taskTypes" ? contagemDosTipos(state, tipo, id) : contagemAcumulada(state, tipo, id, aspecto);
    const partes = [
      aqui > 0 ? `${fmt.contagem(aqui, "definido", "definidos")} ${nivel}` : "",
      herdados > 0 ? fmt.contagem(herdados, "herdado", "herdados") : "",
    ].filter(Boolean);
    origem = partes.length > 0 ? selo(partes.join(" · "), aqui > 0 ? "info" : "neutro") : null;
    defineAqui = true; // a contagem é informação própria, não uma "origem" que o bloqueio substitui
  }

  // O bloqueio vem NO LUGAR da origem; só convive com ela se o nível também define (dado antigo) ou se é contagem.
  const mostraOrigem = bloqueio === undefined || defineAqui;

  return (
    // Terceira passada · P3-6 (U-020): com a frase do impedimento embaixo do interruptor, a coluna da direita tem duas
    // linhas e a linha alinha pelo topo, para o selo ficar na altura do interruptor (e não no meio das duas linhas).
    <div className="mb-3 flex flex-wrap items-center gap-2 has-[[data-impedimento]]:items-start">
      {bloqueio ? (
        <Pilula tom="aviso" className="max-w-full">
          <Icone de={Lock} tamanho="xs" />
          <TextoTruncado className="min-w-0">{`Bloqueado por ${palavraDoTipo(state, bloqueio.tipo, bloqueio.id)} ${bloqueio.nome}`}</TextoTruncado>
        </Pilula>
      ) : null}
      {mostraOrigem ? origem : null}
      {direita ? <div className="ml-auto">{direita}</div> : null}
      {tipo === "list" ? null : <InterruptorDeBloqueio tipo={tipo} id={id} aspecto={aspecto} />}
      {frase ? (
        <div className="basis-full">
          <ReadOnlyNote reason={frase} />
        </div>
      ) : null}
    </div>
  );
}
