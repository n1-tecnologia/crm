"use client";

/**
 * A barra principal da página da Lista, por lente (Fase 10, 2.1.6). Moveu-se
 * para fora de `page.tsx` sem mudar comportamento:
 *
 * - **comum:** seletor de Tipo, campo «Nova Tarefa», «Criar» e, no fim, o que a
 *   página puser em `fim` (as Visualizações e o botão de seleção em lote). «De
 *   modelo» saiu da barra (WP4): é «Nova Tarefa de modelo», no ⋯ do cabeçalho;
 * - **conversacional:** só «Nova Tarefa» (a Tarefa nasce do Contato, no diálogo)
 *   e o `fim`;
 * - **financeira:** a `FinanceToolbar` sempre visível, com o `fim` no fim dela, e
 *   o campo de nova conta só sob demanda, com «De modelo» (quando a página o
 *   passa: as Listas do Financeiro são de outro pacote e ficam como eram) e
 *   «Cancelar».
 *
 * A recusa de criar (`criacaoRecusada`, a do domínio) chega pronta da página e é
 * aplicada a todo botão de criação daqui; o domínio é a barreira de verdade.
 *
 * Segunda passada (G2, U-191): o campo recebe o foco quando ABRE (o «+ Nova
 * conta» do cabeçalho deixava o foco no botão, e quem já digitava não escrevia
 * nada), e, fechado pelo Esc ou pelo «Cancelar», o foco volta a quem o abriu (o
 * «+ Nova conta», o «+» da árvore) em vez de cair no <body>. Na lente, o motivo
 * do «Criar» desligado é o da conta, o mesmo do compositor de grupo.
 */

import { useEffect, useRef, type ReactNode } from "react";
import { MessageSquare } from "lucide-react";
import { useData } from "@/dados/store";
import { BarraDeFiltros, Button, Icone } from "@/features/shell/ui";
import { SeletorDeTipoDeTarefa } from "@/features/estrutura/seletor-de-tipo";
import { MOTIVO_SEM_TITULO } from "@/features/estrutura/novo-no-grupo";
import {
  FinanceToolbar,
  type FinanceFilters,
} from "@/features/estrutura/financeiro/contas-view";
import type { FinanceProfile } from "@/features/estrutura/financeiro/lens";

export type LenteDaBarra = "comum" | "conversacional" | "financeira";

/** O motivo do «Criar» desligado na lente financeira: o mesmo do compositor de cada grupo (U-191). */
export const MOTIVO_SEM_NOME_DA_CONTA = "Escreva o nome da conta.";

/** O campo de título («Nova Tarefa» / «Nome da nova conta») e o que ele dispara. */
export interface CampoDeCriacao {
  /** Financeira: o campo só existe sob demanda («Nova conta» ou `?nova-tarefa=1`). */
  readonly aberto: boolean;
  readonly titulo: string;
  readonly aoMudarTitulo: (titulo: string) => void;
  readonly tipo: string | undefined;
  readonly aoMudarTipo: (taskTypeId: string) => void;
  readonly aoCriar: () => void;
  /** «De modelo» ao lado do «Criar»: só onde a página o passa (a lente financeira, que mantém o desenho de antes). */
  readonly aoCriarDeModelo?: () => void;
  /** Esc e «Cancelar» (só na financeira). */
  readonly aoCancelar: () => void;
}

/** O que a `FinanceToolbar` precisa da página. */
export interface BarraFinanceira {
  readonly perfil: FinanceProfile;
  readonly filtros: FinanceFilters;
  readonly aoFiltrar: (next: FinanceFilters) => void;
  readonly aoAbrirFiltros: () => void;
  readonly filtrosAvancados: number;
  /** O painel dos filtros está aberto (o «Filtros» da barra diz isso, U-193). */
  readonly filtrosAbertos?: boolean;
  /** O id do painel dos filtros, para o «Filtros» apontar para ele. */
  readonly idDoPainelDeFiltros?: string;
}

export function BarraDeCriacao({
  lente,
  listId,
  criacaoRecusada,
  fim,
  aoNovaConversacional,
  campo,
  financeiro,
}: {
  readonly lente: LenteDaBarra;
  readonly listId: string;
  readonly criacaoRecusada?: string;
  /** O fim da barra: as Visualizações (U-246, uma barra só) e o botão de seleção em lote. */
  readonly fim?: ReactNode;
  readonly aoNovaConversacional: () => void;
  readonly campo: CampoDeCriacao;
  /** Obrigatório na lente financeira. */
  readonly financeiro?: BarraFinanceira;
}) {
  const state = useData((data) => data);
  const desligada = criacaoRecusada !== undefined;
  const financeira = lente === "financeira";
  const entrada = useRef<HTMLInputElement>(null);
  /** Quem tinha o foco quando o campo abriu: ele o recebe de volta quando o campo fecha sem levá-lo a outro lugar. */
  const origem = useRef<HTMLElement | null>(null);
  // Começa fechado: o campo que já nasce aberto (o "+" da árvore, `?nova-tarefa=1`) também recebe o foco.
  const abertoAntes = useRef(false);
  const aberto = lente !== "conversacional" && campo.aberto;
  useEffect(() => {
    const antes = abertoAntes.current;
    abertoAntes.current = aberto;
    if (aberto && !antes) {
      // O foco é posto aqui, não pelo `autoFocus`: o `autoFocus` o tirava do botão antes de a barra saber quem a abriu.
      const ativo = document.activeElement;
      origem.current = ativo instanceof HTMLElement && ativo !== document.body && ativo !== entrada.current ? ativo : null;
      entrada.current?.focus();
      return;
    }
    if (!aberto && antes) {
      // Só na lente: lá o campo SOME ao fechar. O foco perdido (no <body>) volta ao botão que o abriu, se ele ainda está na tela.
      const ativo = document.activeElement;
      const perdido = ativo === null || ativo === document.body;
      if (financeira && perdido && origem.current?.isConnected) origem.current.focus();
      origem.current = null;
    }
  }, [aberto, financeira]);

  if (lente === "conversacional") {
    // C35 — sem campo de título: a Tarefa nasce do Contato, no diálogo.
    return (
      <BarraDeFiltros>
        <Button
          size="sm"
          variant="primary"
          onClick={aoNovaConversacional}
          icon={<Icone de={MessageSquare} tamanho="xs" />}
          disabled={desligada}
          disabledReason={criacaoRecusada ?? ""}
        >
          Nova Tarefa
        </Button>
        <span className="flex-1" />
        {fim}
      </BarraDeFiltros>
    );
  }

  return (
    <>
      {!financeira || campo.aberto ? (
        <BarraDeFiltros>
          <label className="sr-only" htmlFor="nova-tarefa">
            {financeira ? "Nome da nova conta" : "Título da nova Tarefa"}
          </label>
          <SeletorDeTipoDeTarefa state={state} listId={listId} value={campo.tipo} onChange={campo.aoMudarTipo} />
          <input
            ref={entrada}
            id="nova-tarefa"
            value={campo.titulo}
            onChange={(event) => campo.aoMudarTitulo(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") campo.aoCriar();
              if (event.key === "Escape" && financeira) campo.aoCancelar();
            }}
            placeholder={financeiro ? financeiro.perfil.labels.novaPlaceholder : "Nova Tarefa"}
            // O "+" da árvore chega aqui com `?nova-tarefa=1` e o "+ Nova conta" abre o campo: nos dois o foco
            // vem para cá (o efeito acima), senão o atalho para no meio do caminho.
            className="campo min-w-48 flex-1"
            style={{ height: "var(--controle-h-sm)", maxWidth: "28rem" }}
          />
          <Button
            size="sm"
            variant="primary"
            onClick={campo.aoCriar}
            disabled={!campo.titulo.trim() || desligada}
            disabledReason={criacaoRecusada ?? (financeira ? MOTIVO_SEM_NOME_DA_CONTA : MOTIVO_SEM_TITULO)}
          >
            Criar
          </Button>
          {campo.aoCriarDeModelo ? (
            <Button size="sm" onClick={campo.aoCriarDeModelo} disabled={desligada} disabledReason={criacaoRecusada ?? ""}>
              De modelo
            </Button>
          ) : null}
          {financeira ? (
            <Button size="sm" variant="ghost" onClick={campo.aoCancelar}>
              Cancelar
            </Button>
          ) : (
            <>
              <span className="flex-1" />
              {fim}
            </>
          )}
        </BarraDeFiltros>
      ) : null}

      {financeira && financeiro ? (
        <BarraDeFiltros>
          <FinanceToolbar
            profile={financeiro.perfil}
            filters={financeiro.filtros}
            onFilters={financeiro.aoFiltrar}
            onOpenFilters={financeiro.aoAbrirFiltros}
            filtrosAvancados={financeiro.filtrosAvancados}
            fim={fim}
            {...(financeiro.filtrosAbertos !== undefined ? { filtrosAbertos: financeiro.filtrosAbertos } : {})}
            {...(financeiro.idDoPainelDeFiltros ? { idDoPainelDeFiltros: financeiro.idDoPainelDeFiltros } : {})}
          />
        </BarraDeFiltros>
      ) : null}
    </>
  );
}
