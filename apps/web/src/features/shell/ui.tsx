"use client";

/**
 * O BARRIL DAS PRIMITIVAS.
 *
 * As telas importam SÓ daqui. Se um componente de tela precisa alcançar um
 * arquivo de `design/` diretamente, ou ele deveria estar exportado aqui, ou não
 * deveria ser usado lá fora.
 *
 * Aqui também moram as peças de TELA — cabeçalho, seção, cartão — que compõem
 * as 61 telas com o mesmo esqueleto do CRM-COMPLETO:
 *
 *   <div className="flex h-full flex-col">
 *     <PageHeader … />          a barra de 44px, parada
 *     <CorpoDeTela>…</>         o único bloco que rola
 *   </div>
 */

import type { ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Painel, Pilula, ReguaDeSecao } from "@/design/basicos";
import { Icone } from "@/design/icone";
import { CabecalhoDeTela } from "@/design/tela";
import { TrilhaDoCabecalho } from "./trilha-do-cabecalho";

export {
  ActionMenu,
  ActivityTimeline,
  ActorAvatar,
  BotaoLink,
  Button,
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  Chip,
  ConditionMarker,
  ConfirmDialog,
  EmptyState,
  Field,
  MultiSelect,
  NoAccessState,
  RecordPanel,
  RecordRow,
  RichText,
  Select,
  SettingRow,
  SidePanel,
  StateSeal,
  StatusPicker,
  TextArea,
  TextInput,
  Toast,
  Toggle,
} from "@/design/components";

export type {
  ActivityEntry,
  ActorKind,
  ButtonVariant,
  ItemDeMenu,
  Option,
  StatusCategory,
  ToastTone,
} from "@/design/components";

// As peças do WP1: a Dica e o botão só de ícone, o texto que corta, as ações do
// cabeçalho e o gancho do flutuante preso ao gatilho (para os popups feitos à mão).
export { BotaoDeIcone, Dica, type PropsDaDica, type PropsDoBotaoDeIcone } from "@/design/dica";
export { TextoTruncado } from "@/design/texto-truncado";
export { AcoesDoCabecalho, type AcaoDoCabecalho, type AtalhoDoCabecalho } from "@/design/acoes-do-cabecalho";
export {
  garantirVisivel,
  useFlutuanteAncorado,
  type AlinhamentoDoFlutuante,
  type LadoDoFlutuante,
  type LarguraDoFlutuante,
  type MotivoDeDispensa,
} from "@/design/posicao-flutuante";

export { Icone, type TamanhoIcone } from "@/design/icone";
export {
  Abas,
  CabecalhoDePainel,
  Divisor,
  Esqueleto,
  EsqueletoDeLinhas,
  idDaAba,
  idDoPainel,
  Painel,
  Pilula,
  ReguaDeSecao,
  RotuloDeSecao,
  Trilha,
  type Aba,
  type TomPilula,
} from "@/design/basicos";
export { BarraDeFiltros, CabecalhoDeTela, CorpoDeTela, RolagemNoTopo } from "@/design/tela";
export { CampoDeLanterna } from "@/design/lanterna";
export { Segmentos, type Segmento } from "@/design/segmentos";
export { cn } from "@/design/cn";
// Os avisos que flutuam no pé do corpo (WP5, na casca desde a fusão): o invólucro dos `Toast` de toda tela,
// filho DIRETO do `CorpoDeTela`.
export { AvisosFlutuantes } from "./avisos-flutuantes";
// A frase do domínio sem o código de regra ("(RN-GRP-04)", "(B87)"), na hora de mostrar (WP6a, na casca desde a fusão
// com o WP6b: a Auditoria mostra os mesmos Registros das fichas da IA).
export { atividadesSemCodigo, motivoSemCodigo, semCodigoDeRegra } from "./sem-codigo";

/**
 * O CABEÇALHO DE TELA das 50 telas que o usam.
 *
 * Virou a barra de 44px do sistema: título, selo, contagem e ações numa linha,
 * a trilha (`path`) miúda antes do título, e `details` numa faixa abaixo. É
 * `sticky` no topo do que rola, com o fundo da página: a tela pode continuar
 * sendo um bloco que rola inteiro, e ainda assim o título fica parado.
 *
 * O `meta` era um parágrafo explicativo. Passa a ser a contagem ao lado do
 * título quando é curto, e some quando é prosa — a tela se explica pelo
 * conteúdo.
 */
export function PageHeader({
  path,
  title,
  icon,
  seal,
  meta,
  actions,
  details,
}: {
  readonly path?: ReactNode;
  readonly title: string;
  /** Selo à esquerda do título, para a tela se reconhecer de longe. */
  readonly icon?: ReactNode;
  readonly seal?: ReactNode;
  readonly meta?: ReactNode;
  readonly actions?: ReactNode;
  /** Faixa de atributos abaixo do título, na largura toda do cabeçalho. */
  readonly details?: ReactNode;
}) {
  return (
    <div className="sticky top-0 shrink-0" style={{ zIndex: "var(--z-cabecalho)", background: "var(--page)" }}>
      <CabecalhoDeTela
        antes={
          path || icon ? (
            <span className="flex min-w-0 shrink items-center gap-2">
              {icon ? (
                <span className="shrink-0" style={{ color: "var(--texto-3)" }}>
                  {icon}
                </span>
              ) : null}
              {/* Terceira passada · P3-2 (r2-crm-1-02, U-180): o teto por token, o texto inteiro no `title` só quando corta e o alvo de 24 px. */}
              {path ? <TrilhaDoCabecalho>{path}</TrilhaDoCabecalho> : null}
            </span>
          ) : undefined
        }
        titulo={title}
        selo={seal}
        contagem={typeof meta === "string" || typeof meta === "number" ? meta : undefined}
        acoes={actions}
      />
      {meta !== undefined && typeof meta !== "string" && typeof meta !== "number" ? (
        <div className="app-meta flex items-center gap-2 px-4 py-1.5" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
          {meta}
        </div>
      ) : null}
      {details ? (
        <div className="flex flex-wrap items-center gap-2 px-4 py-2" style={{ borderBottom: "1px solid var(--linha-sutil)" }}>
          {details}
        </div>
      ) : null}
    </div>
  );
}

/**
 * SEÇÃO — a régua com rótulo em caixa-alta, a contagem e o hairline. Seção é
 * régua, não caixa: com uma ou duas peças por grupo, o cartão vira quase só
 * moldura e a página abre buracos.
 */
export function Section({
  title,
  count,
  children,
  action,
}: {
  readonly title: string;
  readonly count?: number;
  readonly children: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <section className="mb-6">
      <ReguaDeSecao rotulo={title} contagem={count} acao={action} />
      {children}
    </section>
  );
}

/** O cartão do sistema: contorno, raio, elevação de repouso. */
export function Card({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <Painel className={className ?? "p-4"}>{children}</Painel>;
}

/** A category always carries a label besides the colour (ui-ptbr.md). */
/** O nome de um Status na cor dele — uma caixa colorida, não um ponto. */
export function CategoryDot({ color, label }: { readonly color: string; readonly label: string }) {
  return <Pilula cor={color}>{label}</Pilula>;
}

/**
 * Uma seta de reordenação que, desligada, diz por quê — sem `disabled`
 * nativo, que não recebe foco nem anuncia. Nasceu no construtor de Flow e
 * subiu para cá quando o editor de Automação precisou da mesma peça.
 */
export function SetaDeOrdem({ direcao, motivo, onClick }: { readonly direcao: "subir" | "descer"; readonly motivo: string | undefined; readonly onClick: () => void }) {
  const rotulo = direcao === "subir" ? "Subir" : "Descer";
  return (
    <button
      type="button"
      className="btn-icone"
      aria-label={rotulo}
      aria-disabled={motivo !== undefined}
      title={motivo ?? rotulo}
      style={motivo ? { opacity: 0.4 } : undefined}
      onClick={motivo ? undefined : onClick}
    >
      <Icone de={direcao === "subir" ? ArrowUp : ArrowDown} tamanho="xs" />
    </button>
  );
}

// ── WP5 (fichas e quadros do CRM) ───────────────────────────────────────────
// O prazo de um token de tempo, para o status que some sozinho numa linha de
// ficha (o "Salvo" da Etapa): `lerDuracao("--dur-aviso", { medidor: true })`,
// o mesmo prazo de leitura do Toast, que o movimento reduzido não zera.
export { lerDuracao } from "@/design/movimento";

// ── Segunda passada · G1 (a ficha da Tarefa) ─────────────────────────────────
// O editor no lugar da ficha (o título e a descrição da Tarefa) segura o Esc só quando mora no diálogo do topo, a
// mesma conta da `LinhaDeProp`: com uma confirmação por cima, o Esc é dela.
export { dentroDaModalDoTopo } from "@/design/components";

// ── Segunda passada · G5 (peças do design system) ───────────────────────────
// O id do rótulo de um `Field` a partir do id do controle (U-038: o botão do
// upload é descrito pelo rótulo da pergunta) e a regra da cor de dado da
// `Pilula` (U-215), para quem precisa saber se uma cor veio do usuário.
export { idDoRotuloDoCampo } from "@/design/components";
export { ehCorDeDado } from "@/design/pilula";

// ── Fechamento · Frente B ────────────────────────────────────────────────────
// U-124: o modo do `ConfirmDialog` ("confirmacao", o alerta de sempre; "formulario" e "informativo", o `dialog`).
// U-272: o gênero do selo de estado (obrigatório no `StateSeal`) e a mesma palavra fora do selo (a linha da árvore).
export { rotuloDoSelo, type GeneroDoSelo, type ModoDoDialogo } from "@/design/components";

// ── Fechamento · Frente C ───────────────────────────────────────────────────
// A reserva fixa do robô no fim de uma tela que não rola (U-118, U-161): nasceu em `features/crm/` e veio para a
// casca, que é dona do robô. A ficha do Canal e o editor de Automação a importam daqui.
export { ReservaFixaDoRobo } from "./reserva-fixa-do-robo";

// ── Fechamento · Frente D (base) ─────────────────────────────────────────────
// U-064, a varredura final de redação. A contagem em pt-BR: o número no formato do idioma e a palavra que concorda
// com ele ("1 Tarefa", "19 Conversas", "33.835 registros", "0 Equipes"; só 1 e -1 são singulares, e o zero vai no
// plural, ao contrário do `Intl.PluralRules`). Dentro de componente, `useFormat().contagem` (de `./use-format`) dá o
// mesmo preso ao Locale do Espaço de Trabalho. E o texto que chega pronto do domínio e da api, sem o código de regra
// nem o plural de máquina ("(RN-NEG-16)", "2 Tarefa(s)"). Os dois módulos não importam nada (este barril chega às
// páginas públicas); fora de componente (um `.ts` puro, um Server Component: este barril é "use client"), importe
// de `@/features/shell/contagem` (ou `format`) e de `@/features/shell/texto-do-dominio`. `limparPluralDoDominio`
// resolve só o plural de máquina, sem tirar código, para o texto do domínio que carrega valor do usuário sem aspas (o
// before/after do Registro de Equipe, o body do Template).
export { concordar, contagem, ehSingular, formatarNumero } from "./contagem";
export { limparMotivoDoDominio, limparPluralDoDominio, limparTextoDoDominio, recusaParaATela } from "./texto-do-dominio";

// ── Fechamento · Frente D (portão) ───────────────────────────────────────────
// O lado sem valor de um Registro de Atividade ("antes → depois"): ausente, vazio ou o travessão que o domínio grava
// no lugar do nada dizem "vazio" (`design/lado-do-registro.ts`, sem imports). A Auditoria o usa como o Registro
// recolhido das fichas e o `ActivityTimeline`.
export { LADO_VAZIO, ladoSemValor, textoDoLado } from "@/design/lado-do-registro";

// ── Terceira passada · P3-2 ──────────────────────────────────────────────────
// O relógio da tela (r2-trabalho-1-1-01): o mesmo "agora" para a barra global, o painel, as notificações, o Resumo do
// Início, o robô e Minhas Tarefas, renovado na virada do minuto, na volta à aba e no foco da janela. O módulo só
// importa o React (este barril chega às páginas públicas).
export { useAgoraDaTela } from "./agora-da-tela";

// ── Terceira passada · P3-4 ─────────────────────────────────────────────────
// U-166: a consulta de mídia como estado do React (`useSyncExternalStore` sobre `matchMedia`). A lente financeira
// monta só a peça que a largura pede (a tabela ou a pilha do celular), em vez de montar as duas e esconder uma pelo
// CSS. Sem `matchMedia` (o servidor, o jsdom) a tela é larga.
export { CONSULTA_DA_TELA_LARGA, useConsultaDeMidia } from "@/design/consulta-de-midia";

// ── Terceira passada · P3-7 ─────────────────────────────────────────────────
// U-225: a guarda de saída de uma tela com edição não salva (o Construtor de Agentes e as Configurações de Espaço,
// Pasta e Lista): o `beforeunload`, o clique num link de outra página do app e todo `navegar` da casca.
export { destinoDoClique, outraPagina, useGuardaDeSaida } from "./guarda-de-saida";

/**
 * Terceira passada · P3-7: o foco CAIU (no `<body>`, num nó que saiu da página ou num que ficou inerte, o diálogo que
 * fecha) e nenhum diálogo está por cima de `perto` (o nó da tela que vai receber o foco). O gesto que tira da tela o
 * botão clicado (Arquivar, Restaurar, Salvar rascunho) leva o foco ao lugar certo só nesse caso, sem brigar com o menu
 * ou com o diálogo que já o devolveram a um nó que ficou. É a regra do `focoCaiu` da casca (`app-shell.tsx`, que importa
 * este barril), com a modal do topo conferida pelo nó da tela: no popup da Tarefa, a modal do topo é o próprio popup.
 */
export function focoCaiu(perto: Element | null): boolean {
  const ativo = document.activeElement;
  if (ativo && ativo !== document.body && ativo.isConnected && ativo.closest("[inert]") === null) return false;
  const modais = document.querySelectorAll('[aria-modal="true"]');
  const topo = modais[modais.length - 1];
  return !topo || (perto !== null && topo.contains(perto));
}
