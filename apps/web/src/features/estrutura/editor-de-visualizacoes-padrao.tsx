"use client";

/**
 * 2.6.2, D-07 — a aba "Visualizações" das Configurações de um Espaço, Pasta ou
 * Lista: quais tipos as Listas abaixo oferecem e qual abre primeiro. Grava na
 * hora, como o `FeaturesEditor`: cada mudança é um `setContainerDefaultViews`.
 *
 * A tela não deixa formar um valor que o domínio recusaria: o tipo que é o
 * INICIAL não se desmarca (a caixa fica desligada, com o motivo à vista), então
 * `disponiveis` nunca esvazia e `inicial` nunca fica fora dele. O que o domínio
 * ainda recusar (permissão, contêiner inativo, ancestral que bloqueia) desliga
 * o editor inteiro com o mesmo motivo.
 *
 * Revisão do P3-7 (U-223): o aviso de cada gravação vai ao `report` das
 * Configurações, como o dos editores de `configuration-editors.tsx`, e mora na
 * camada flutuante delas (`AvisosFlutuantes`, no pé do que se vê). Os Toasts
 * deste editor ficavam no fluxo, acima da tabela: desmarcar e remarcar um tipo
 * mostrava o aviso entre os dois cliques e empurrava a lista uns 60 px, e o
 * segundo clique caía em outra linha; o erro, que não expira, empurrava a tabela
 * até ser dispensado.
 */

import { useEffect, useId, useRef, useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { setContainerDefaultViews } from "@n1/dominio/operations";
import { blockedAbove } from "@n1/dominio/operations/configuration";
import { containerAdminRefusal, effectiveContainerConfig, effectiveListConfig, VISUALIZACOES_DA_PLATAFORMA, type PathNode } from "@n1/dominio/derive";
import type { DataState, OperationResult } from "@n1/dominio/state";
import { ReadOnlyNote, nesteNivel } from "@/features/estrutura/configuration-editors";
import { Button, ConfirmDialog, contagem } from "@/features/shell/ui";
import { ORDEM_DAS_ABAS, ROTULO_DA_ABA, abaDaView, kindDaAba, type TipoDeAba } from "@/features/estrutura/tipo-de-visualizacao";
import type { Id, TipoDeVisualizacao, VisualizacoesPadrao } from "@n1/dominio/types";

type TipoDeConteiner = "space" | "folder" | "list";

/** O aviso de uma gravação, no molde dos editores das Configurações: quem hospeda o editor mostra o sucesso e o erro. */
type Report = (result: OperationResult<unknown>, message: string) => void;

const MOTIVO_DO_INICIAL = "É a Visualização inicial. Escolha outra antes de desmarcar.";
const MOTIVO_CONVERSACIONAL = "Não existe em Listas conversacionais.";

const NOME_DO_NIVEL: Record<TipoDeConteiner, { readonly nome: string; readonly arquivado: string }> = {
  space: { nome: "Espaço", arquivado: "arquivado" },
  folder: { nome: "Pasta", arquivado: "arquivada" },
  list: { nome: "Lista", arquivado: "arquivada" },
};

/**
 * D-06 — quantas Visualizações SALVAS de `kind` ficam escondidas pela mudança:
 * as das Listas abaixo do contêiner (pelo caminho) cuja configuração efetiva,
 * já com a mudança aplicada, deixou de oferecer o tipo. Nada é apagado — o
 * número só avisa o que volta se o tipo voltar.
 */
function salvasGuardadas(data: DataState, tipo: TipoDeConteiner, id: Id, kind: TipoDeVisualizacao): number {
  return data.views.filter((salva) => {
    if (salva.kind !== kind) return false;
    const lista = effectiveListConfig(data, salva.listId);
    if (!lista) return false;
    const abaixo = tipo === "list" ? salva.listId === id : lista.path.some((no) => no.id === id);
    return abaixo && !lista.views.disponiveis.includes(kind);
  }).length;
}

/**
 * Terceira passada · P3-7 (U-265) — o que este nível mostraria se voltasse a herdar: as do primeiro nível ACIMA no
 * caminho que define as dele (o nó mais próximo vence, como em `effectiveContainerConfig`) ou, sem nenhum, o padrão da
 * plataforma. `de` diz quem, com a palavra do nível ("Espaço", "Pasta", "Subpasta").
 */
export function visualizacoesHerdadas(
  data: DataState,
  caminho: readonly PathNode[],
): { readonly views: VisualizacoesPadrao; readonly de?: { readonly palavra: string; readonly nome: string } } {
  for (let i = caminho.length - 2; i >= 0; i -= 1) {
    const no = caminho[i];
    if (!no) continue;
    const registro =
      no.type === "space"
        ? data.spaces.find((s) => s.id === no.id)
        : no.type === "folder"
          ? data.folders.find((f) => f.id === no.id)
          : data.lists.find((l) => l.id === no.id);
    if (!registro?.defaultViews) continue;
    const palavra =
      no.type === "space" ? "Espaço" : no.type === "list" ? "Lista" : data.folders.find((f) => f.id === no.id)?.parentType === "folder" ? "Subpasta" : "Pasta";
    return { views: registro.defaultViews, de: { palavra, nome: no.name } };
  }
  return { views: VISUALIZACOES_DA_PLATAFORMA };
}

/** As mesmas Visualizações padrão: a mesma inicial e o mesmo conjunto de disponíveis, sem olhar a ordem. */
export function mesmasVisualizacoes(a: VisualizacoesPadrao, b: VisualizacoesPadrao): boolean {
  return a.inicial === b.inicial && a.disponiveis.length === b.disponiveis.length && a.disponiveis.every((kind) => b.disponiveis.includes(kind));
}

/** `{n} {Visualização salva|Visualizações salvas} de {Tipo} {fica guardada|ficam guardadas} e {volta|voltam} se o tipo voltar.` */
function fraseDasGuardadas(n: number, kind: TipoDeVisualizacao): string {
  const um = n === 1;
  return `${contagem(n, "Visualização salva", "Visualizações salvas")} de ${ROTULO_DA_ABA[abaDaView(kind)]} ${um ? "fica guardada" : "ficam guardadas"} e ${um ? "volta" : "voltam"} se o tipo voltar.`;
}

export function EditorDeVisualizacoesPadrao({
  tipo,
  id,
  conversacional,
  desligadoPor,
  report,
}: {
  readonly tipo: TipoDeConteiner;
  readonly id: Id;
  /** A Lista conversacional não tem Linha do tempo (a lente da página). No Espaço e na Pasta é sempre `false`. */
  readonly conversacional: boolean;
  /** O motivo de a tela inteira estar desligada, quando o chamador já o conhece. */
  readonly desligadoPor?: string;
  /** O aviso de cada gravação (o sucesso, com a frase das salvas guardadas, e a recusa): o das Configurações. */
  readonly report: Report;
}) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const run = useRun();
  const ids = useId();
  // Segunda passada (U-048): "Voltar a herdar" confirma antes (gravava na hora e descartava a inicial escolhida aqui).
  const [voltando, setVoltando] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  // O botão sai com o foco no mesmo gesto: o foco vai à primeira escolha da tabela (num efeito, depois de o diálogo devolver o dele).
  const focoNaTabela = useRef(false);
  useEffect(() => {
    if (!focoNaTabela.current) return;
    focoNaTabela.current = false;
    raiz.current?.querySelector<HTMLElement>("input:not(:disabled)")?.focus();
  });

  const container =
    tipo === "space"
      ? state.spaces.find((s) => s.id === id)
      : tipo === "folder"
        ? state.folders.find((f) => f.id === id)
        : state.lists.find((l) => l.id === id);
  const config = effectiveContainerConfig(state, tipo, id);
  if (!container || !config) return null;

  const efetivo: VisualizacoesPadrao = config.views;
  const propria = container.defaultViews !== undefined;
  const nivel = NOME_DO_NIVEL[tipo];
  /*
    Terceira passada · P3-7 (U-265): desmarcar e remarcar um tipo grava o valor inteiro, e o nível fica com valor próprio
    igual ao que herdaria ("Definidas nesta Lista" no selo, e "Voltar a herdar" sem dizer que nada mudaria). Nada grava
    sozinho (herdar faz as mudanças de cima passarem a valer aqui, e isso é gesto da pessoa): ao lado do botão, a linha diz
    que o valor é o mesmo.
  */
  const herdadas = propria ? visualizacoesHerdadas(state, config.path) : undefined;
  const iguaisAsHerdadas =
    herdadas && container.defaultViews && mesmasVisualizacoes(container.defaultViews, herdadas.views)
      ? `Iguais às herdadas ${herdadas.de ? `de ${herdadas.de.palavra} ${herdadas.de.nome}` : "do padrão da plataforma"}: voltar a herdar não muda o que ${tipo === "list" ? "esta Lista mostra" : "as Listas abaixo mostram"} agora.`
      : undefined;
  const idDasIguais = `${ids}-iguais-as-herdadas`;
  const bloqueadoAcima = blockedAbove(state, tipo, id, "defaultViews");
  const recusa =
    desligadoPor ??
    containerAdminRefusal(state, memberId, tipo, id) ??
    (container.lifecycle === "arquivado"
      ? `${nivel.nome} ${nivel.arquivado}: desarquive antes de editar.`
      : container.lifecycle === "naLixeira"
        ? `${nivel.nome} na lixeira: restaure antes de editar.`
        : undefined);
  const desligado = recusa ?? bloqueadoAcima;

  const gravar = (valor: VisualizacoesPadrao | null, sucesso: string): void => {
    // Os tipos que saem da configuração efetiva deste contêiner com a mudança; a conta das
    // salvas guardadas é feita na cópia, já com a mudança aplicada.
    const guardadas: Array<{ readonly kind: TipoDeVisualizacao; readonly n: number }> = [];
    const resultado = run((data, me) => {
      const gravado = setContainerDefaultViews(data, me, tipo, id, valor);
      if (gravado.ok) {
        const depois = effectiveContainerConfig(data, tipo, id)?.views.disponiveis ?? [];
        for (const kind of efetivo.disponiveis) {
          if (depois.includes(kind)) continue;
          const n = salvasGuardadas(data, tipo, id, kind);
          if (n > 0) guardadas.push({ kind, n });
        }
      }
      return gravado;
    });
    // O sucesso leva junto a frase das salvas guardadas; a recusa vai com a frase do domínio, e quem hospeda a mostra.
    report(resultado, [sucesso, ...guardadas.map(({ kind, n }) => fraseDasGuardadas(n, kind))].join(" "));
  };

  const disponivel = (aba: TipoDeAba): boolean => efetivo.disponiveis.includes(kindDaAba(aba));
  const ehInicial = (aba: TipoDeAba): boolean => efetivo.inicial === kindDaAba(aba);

  const alternar = (aba: TipoDeAba, ligar: boolean): void => {
    const kind = kindDaAba(aba);
    const disponiveis: TipoDeVisualizacao[] = ORDEM_DAS_ABAS.map(kindDaAba).filter((outro) =>
      outro === kind ? ligar : efetivo.disponiveis.includes(outro),
    );
    gravar({ disponiveis, inicial: efetivo.inicial }, "Visualizações padrão alteradas.");
  };

  const escolherInicial = (aba: TipoDeAba): void => {
    gravar({ disponiveis: [...efetivo.disponiveis], inicial: kindDaAba(aba) }, "Visualizações padrão alteradas.");
  };

  return (
    <div ref={raiz} className="grid gap-2">
      <ConfirmDialog
        open={voltando}
        title="Voltar a herdar as Visualizações padrão?"
        description={`As escolhas ${nesteNivel(state, tipo, id)} saem, inclusive a Visualização inicial, e as Listas abaixo passam a seguir o nível de cima.`}
        confirmLabel="Voltar a herdar"
        onConfirm={() => {
          setVoltando(false);
          focoNaTabela.current = true;
          gravar(null, "Visualizações padrão voltaram a ser herdadas.");
        }}
        onCancel={() => setVoltando(false)}
      />
      {/* O motivo de um ancestral bloquear mora na linha de origem da aba (CabecalhoDoAspecto): repeti-lo aqui seria a mesma frase duas vezes. */}
      <ReadOnlyNote reason={recusa} />

      <div role="radiogroup" aria-label="Visualização inicial">
        <div className="app-sm flex items-center gap-2 px-3 pb-1" style={{ color: "var(--texto-3)" }} aria-hidden="true">
          <span className="min-w-0 flex-1" />
          <span className="w-24 text-center">Disponível</span>
          <span className="w-24 text-center">Inicial</span>
        </div>
        <ul className="pilha-solta">
          {ORDEM_DAS_ABAS.map((aba) => {
            const rotulo = ROTULO_DA_ABA[aba];
            const foraDaLente = conversacional && aba === "linha";
            const inicial = ehInicial(aba);
            const marcada = disponivel(aba);
            const motivo = foraDaLente ? MOTIVO_CONVERSACIONAL : inicial ? MOTIVO_DO_INICIAL : undefined;
            const idCaixa = `${ids}-caixa-${aba}`;
            const idMotivo = `${ids}-motivo-${aba}`;
            return (
              <li key={aba} className="item-solto flex-wrap" data-estatico="true" style={{ paddingBlock: "var(--e-2)" }}>
                <label htmlFor={idCaixa} className="app-base min-w-0 flex-1 truncate" style={{ color: "var(--texto)" }} title={rotulo}>
                  {rotulo}
                </label>
                <span className="flex w-24 justify-center">
                  <input
                    id={idCaixa}
                    type="checkbox"
                    checked={marcada}
                    disabled={desligado !== undefined || foraDaLente || inicial}
                    {...(motivo ? { "aria-describedby": idMotivo } : {})}
                    onChange={(event) => alternar(aba, event.target.checked)}
                    className="size-4 accent-[var(--acento)]"
                  />
                </span>
                <span className="flex w-24 justify-center">
                  {/* U-070: a célula é o rótulo do rádio, com alvo de pelo menos 24 px e o foco à vista (o círculo tinha 16 px, e
                      errar por pouco trocava a Visualização inicial na hora). */}
                  <label className="celula-de-escolha">
                    <input
                      type="radio"
                      name={`${ids}-inicial`}
                      aria-label={`Inicial: ${rotulo}`}
                      checked={inicial}
                      disabled={desligado !== undefined || foraDaLente || !marcada}
                      onChange={() => escolherInicial(aba)}
                      className="size-4 accent-[var(--acento)]"
                    />
                  </label>
                </span>
                {motivo ? (
                  <span id={idMotivo} className="app-sm basis-full" style={{ color: "var(--texto-3)" }}>
                    {motivo}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {propria && desligado === undefined ? (
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          {iguaisAsHerdadas ? (
            <p id={idDasIguais} className="app-meta min-w-0" data-iguais-as-herdadas="">
              {iguaisAsHerdadas}
            </p>
          ) : null}
          <Button size="sm" onClick={() => setVoltando(true)} {...(iguaisAsHerdadas ? { "aria-describedby": idDasIguais } : {})}>
            Voltar a herdar
          </Button>
        </div>
      ) : null}
    </div>
  );
}
