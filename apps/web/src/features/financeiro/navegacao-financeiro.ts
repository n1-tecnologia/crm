/**
 * O assunto "Financeiro" do trilho do CRM N1 (D4-08) — módulo de dados puro,
 * sem JSX e sem `"use client"`, para ser testado com Vitest sem jsdom.
 *
 * As oito leituras do financeiro-tria viram sub-rotas de `/financeiro`,
 * espelhando os caminhos de hoje. É assunto de primeiro nível do trilho, não
 * sub-item de outro assunto: quem opera o produto hoje é o Financeiro, e a
 * memória muscular dele é ativo.
 */

import {
  AlertTriangle,
  ClipboardCheck,
  Gauge,
  ListTree,
  Package,
  Receipt,
  Route,
  Upload,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { memberReachesContainer } from "@n1/dominio/derive";
import { CP } from "@n1/dominio/operations/financeiro";
import type { DataState } from "@n1/dominio/state";
import type { Id } from "@n1/dominio/types";

type Tela = {
  readonly href: string;
  readonly rotulo: string;
  readonly icone: LucideIcon;
  /** Casa também os descendentes: /financeiro/notas-fiscais/123 acenderia "Notas fiscais". */
  readonly prefixo?: boolean;
};

/**
 * As oito leituras, na ordem que o Financeiro já conhece. O Resumo (o
 * "Dashboard" do sistema de antes, renomeado no WP2: o resto do produto fala
 * português) é a raiz do assunto (`/financeiro`) e fica SEM `prefixo` — com
 * `prefixo` ele casaria todas as sub-rotas, o mesmo cuidado que o shell já
 * registra para `/ia/personalizar`.
 *
 * Cada tela tem um ícone só dela (WP2): o Resumo é o medidor (a grade de
 * painel é dos Painéis) e os Workflows, a rota (o fluxo é dos Flows das
 * Ferramentas). "Workflows" segue com o nome do sistema de antes, que é o
 * que o Financeiro conhece (D4-13): renomear é decisão do dono (U-211). Os
 * Extratos ganharam o nome completo de quem é dono das contas na Terceira
 * passada (U-189, decisão do plano, para o dono vetar).
 */
/**
 * A raiz do assunto. O mesmo nome no painel, na aba do navegador (`TELAS_DO_TITULO`, na casca) e no título da própria
 * tela (`app/(shell)/financeiro/page.tsx`): antes o painel e a aba diziam "Resumo" e o título, "Financeiro".
 */
export const RESUMO_DO_FINANCEIRO: Tela = { href: "/financeiro", rotulo: "Resumo", icone: Gauge };

/**
 * Terceira passada · P3-6 (U-189): os Extratos de Marcos Paulo. Um nome só no menu, na aba do navegador
 * (`TELAS_DO_TITULO`, na casca) e no título da tela (`app/(shell)/financeiro/extratos/page.tsx`), como o Resumo: era
 * "Extratos do Marcos", o nome do sistema de antes, que não dizia de quem são as contas para quem não sabe quem é o
 * Marcos. A linha que diz o que a tela faz continua embaixo do título.
 */
export const EXTRATOS_DO_FINANCEIRO: Tela = { href: "/financeiro/extratos", rotulo: "Extratos de Marcos Paulo", icone: Upload, prefixo: true };

export const TELAS_DO_FINANCEIRO: ReadonlyArray<Tela> = [
  RESUMO_DO_FINANCEIRO,
  { href: "/financeiro/notas-fiscais", rotulo: "Notas fiscais", icone: Receipt, prefixo: true },
  { href: "/financeiro/produtos", rotulo: "Produtos", icone: Package, prefixo: true },
  { href: "/financeiro/plano-contas", rotulo: "Plano de contas", icone: ListTree, prefixo: true },
  EXTRATOS_DO_FINANCEIRO,
  { href: "/financeiro/workflows", rotulo: "Workflows", icone: Route, prefixo: true },
  { href: "/financeiro/problemas", rotulo: "Problemas", icone: AlertTriangle, prefixo: true },
  { href: "/financeiro/aprovacoes-pendentes", rotulo: "Aprovações pendentes", icone: ClipboardCheck, prefixo: true },
];

/** O sexto assunto do trilho (D4-08) — mesma forma de `Assunto` em `app-shell.tsx`. */
export const ASSUNTO_FINANCEIRO = {
  chave: "financeiro",
  rotulo: "Financeiro",
  icone: Wallet,
  telas: TELAS_DO_FINANCEIRO,
} as const;

/**
 * Decide só o que APARECE no trilho (D4-14): quem alcança a Pasta "Financeiro"
 * vê o assunto, quem não alcança não vê. Quem decide o que pode ser LIDO é o
 * 403 do `apps/api` em cada rota `/financeiro/*` — esconder o link aqui nunca
 * é controle de acesso, é só a consequência visual de um alcance que o
 * servidor já decidiu.
 */
export function vePastaFinanceiro(estado: DataState, memberId: Id | null | undefined): boolean {
  if (!memberId) return false;
  return memberReachesContainer(estado, memberId, "folder", CP.folderId);
}
