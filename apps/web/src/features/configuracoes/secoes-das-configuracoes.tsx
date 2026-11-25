/**
 * AS SEÇÕES DAS CONFIGURAÇÕES, num lugar só (U-183): os cartões da raiz
 * (`/configuracoes`) leem esta lista, e um título ou uma descrição que muda,
 * muda neles.
 *
 * A NAVEGAÇÃO entre as seções não mora aqui: é o painel do assunto
 * Configurações, na casca (pacote da casca, WP2), com a raiz chamada "Espaço de
 * Trabalho", o mesmo nome do título da raiz e da aba do navegador. Uma faixa de
 * seções acima de cada página (a primeira versão deste pacote) daria dois menus
 * das mesmas seções na mesma tela, e saiu.
 *
 * Os textos são para quem configura, não para quem escreveu a regra (sem
 * "instanciar", "vínculo vivo" nem código de regra).
 */

export interface SecaoDasConfiguracoes {
  readonly href: string;
  readonly titulo: string;
  readonly descricao: string;
}

export const SECOES_DAS_CONFIGURACOES: readonly SecaoDasConfiguracoes[] = [
  { href: "/configuracoes/membros", titulo: "Membros", descricao: "Quem participa do Espaço de Trabalho, com que Papel e em que estado." },
  { href: "/configuracoes/equipes", titulo: "Equipes", descricao: "Grupos de Membros, para dar a mesma permissão a várias pessoas de uma vez." },
  { href: "/configuracoes/papeis", titulo: "Papéis", descricao: "O que cada Papel pode fazer: os quatro do sistema e os criados aqui." },
  { href: "/configuracoes/tags", titulo: "Tags", descricao: "As etiquetas que valem em todo o Espaço de Trabalho." },
  { href: "/configuracoes/campos", titulo: "Campos", descricao: "Os Campos personalizados e onde cada um vale." },
  { href: "/configuracoes/catalogos", titulo: "Catálogos", descricao: "Origens, qualificações, finalidades de consentimento e motivos de ganho e perda." },
  { href: "/configuracoes/templates", titulo: "Templates", descricao: "Modelos de Espaço, Pasta, Lista e Tarefa para começar mais rápido." },
  { href: "/configuracoes/integracoes", titulo: "Integrações", descricao: "As conexões com outros sistemas, como o Omie, e o estado de cada uma." },
  { href: "/crm/caixa-de-entrada/configuracoes", titulo: "Caixa de Entrada", descricao: "Os Canais conectados (WhatsApp, Instagram, E-mail) e as Filas de atendimento." },
  { href: "/configuracoes/lixeira", titulo: "Lixeira", descricao: "O que foi para a lixeira e quanto tempo falta para sair de vez." },
  { href: "/configuracoes/auditoria", titulo: "Auditoria", descricao: "Tudo o que foi feito no Espaço de Trabalho, por quem e quando." },
];
