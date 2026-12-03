/**
 * AS SEÇÕES DAS CONFIGURAÇÕES, num lugar só (U-183): os cartões da raiz
 * (`/configuracoes`) e o painel do assunto Configurações, na casca
 * (`ASSUNTO_CONFIGURACOES` em `features/shell/app-shell.tsx`), leem esta lista.
 * Uma seção nova, renomeada ou trocada de lugar muda nos dois de uma vez: antes
 * cada um tinha a sua cópia, e nenhum teste comparava as duas.
 *
 * O painel é a NAVEGAÇÃO entre as seções (pacote da casca, WP2): a raiz vem na
 * frente, com o nome que o título da raiz e a aba do navegador também usam
 * (`RAIZ_DAS_CONFIGURACOES`), e a seção que mora em outro assunto (a Caixa de
 * Entrada, no CRM) fica só nos cartões. Uma faixa de seções acima de cada
 * página (a primeira versão deste pacote) daria dois menus das mesmas seções na
 * mesma tela, e saiu.
 *
 * Os textos são para quem configura, não para quem escreveu a regra (sem
 * "instanciar", "vínculo vivo" nem código de regra).
 */

import {
  Inbox,
  LayoutTemplate,
  Library,
  Plug,
  ScrollText,
  Settings2,
  ShieldCheck,
  Tag,
  TextCursorInput,
  Trash2,
  UserCog,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

export interface SecaoDasConfiguracoes {
  readonly href: string;
  readonly titulo: string;
  readonly descricao: string;
  /** O ícone da seção no painel da casca. */
  readonly icone: LucideIcon;
}

/** A raiz (`/configuracoes`): o título da tela, o primeiro item do painel e o nome da aba do navegador. */
export const RAIZ_DAS_CONFIGURACOES = { href: "/configuracoes", titulo: "Espaço de Trabalho", icone: Settings2 } as const;

export const SECOES_DAS_CONFIGURACOES: readonly SecaoDasConfiguracoes[] = [
  { href: "/configuracoes/membros", titulo: "Membros", icone: UserCog, descricao: "Quem participa do Espaço de Trabalho, com que Papel e em que estado." },
  { href: "/configuracoes/equipes", titulo: "Equipes", icone: UsersRound, descricao: "Grupos de Membros, para dar a mesma permissão a várias pessoas de uma vez." },
  { href: "/configuracoes/papeis", titulo: "Papéis", icone: ShieldCheck, descricao: "O que cada Papel pode fazer: os quatro do sistema e os criados aqui." },
  { href: "/configuracoes/tags", titulo: "Tags", icone: Tag, descricao: "As Tags que valem em todo o Espaço de Trabalho." },
  { href: "/configuracoes/campos", titulo: "Campos", icone: TextCursorInput, descricao: "Os Campos Personalizados e onde cada um vale." },
  { href: "/configuracoes/catalogos", titulo: "Catálogos", icone: Library, descricao: "Origens, Qualificações, Finalidades de Consentimento e Motivos de Ganho e de Perda." },
  { href: "/configuracoes/templates", titulo: "Templates", icone: LayoutTemplate, descricao: "Templates de Espaço, Pasta, Lista e Tarefa, para começar mais rápido." },
  { href: "/configuracoes/integracoes", titulo: "Integrações", icone: Plug, descricao: "As conexões com outros sistemas, como o Omie, e o estado de cada uma." },
  { href: "/crm/caixa-de-entrada/configuracoes", titulo: "Caixa de Entrada", icone: Inbox, descricao: "Os Canais conectados (WhatsApp, Instagram, E-mail) e as Filas de atendimento." },
  { href: "/configuracoes/lixeira", titulo: "Lixeira", icone: Trash2, descricao: "O que foi para a lixeira e, nas Tarefas, quanto tempo falta para sair de vez." },
  { href: "/configuracoes/auditoria", titulo: "Auditoria", icone: ScrollText, descricao: "Tudo o que foi feito no Espaço de Trabalho, por quem e quando." },
];

/** A seção mora sob `/configuracoes` (e vai ao painel do assunto); a que não mora, como a Caixa de Entrada, é de outro assunto. */
export const moraNasConfiguracoes = (secao: SecaoDasConfiguracoes): boolean => secao.href.startsWith(`${RAIZ_DAS_CONFIGURACOES.href}/`);
