"use client";

/**
 * O ROBÔ FLUTUANTE (2026-09-24: "quando o user mudar de tela, quero que o robô
 * passe a ser um botão flutuante no canto inferior direito; o robô deve estar
 * dentro de um círculo pequeno e, quando clicar nele, o user volta para a tela
 * de início").
 *
 * Fora do Início, o robô vira um círculo pequeno no canto inferior direito —
 * um link para "/". O rosto é uma IMAGEM tirada da própria cena do Início
 * (`public/inicio/robo.webp`, 256 px, a cabeça de frente sobre o preto do
 * palco), não uma segunda cena 3D: a cena custa ~1,3 MB e um contexto WebGL, e
 * num círculo de 56 px ninguém veria a diferença.
 *
 * Mora na casca (irmão de `<main>`), então fica montado de uma tela para a
 * outra: o "pop" de chegada só toca quando se sai do Início, não a cada troca
 * de tela. No Início ele não existe ENQUANTO o robô de verdade está no palco;
 * desde 2026-09-24 o Início rola, e com o robô do palco fora da vista (ele sai
 * pela rolagem — `features/inicio/saida-do-palco.ts`) o flutuante aparece no
 * canto também ali: tocá-lo não navega, VOLTA ao palco (rola ao topo e leva
 * o foco ao título — `palco-do-inicio.ts`).
 *
 * O CANTO É DELE — e nada que se usa fica por baixo:
 *  - uma DOCA (a barra de escrever colada no pé da tela — a da Conversa, a
 *    dos comentários da Tarefa, a do teste do Agente) declara
 *    `.doca-do-robo`; quando ela chega ao canto, o robô escreve nela
 *    `--robo-flutuante-recuo` e o conteúdo dela termina ANTES dele: o robô
 *    fica ao lado do enviar, não em cima. Subir o robô acima da barra o
 *    poria sobre a última mensagem enviada (que se alinha à direita).
 *    Uma doca ESTREITA (a coluna dos comentários da Tarefa, ~300 px), que o
 *    recuo espremeria, declara `data-robo="acima"`: o robô sobe acima dela
 *    (`--robo-flutuante-elevacao`, nele mesmo), e o que rola sob ele na
 *    nova altura ganha a reserva do item de baixo.
 *  - o que ROLA sob o robô (quase sempre o `.corpo-de-tela`; às vezes o
 *    próprio `<main>`) ganha, no fim, a reserva do robô
 *    (`data-reserva-do-robo`): o último controle da tela (o "Mostrar mais"
 *    de uma tabela) sobe acima dele. Acha-se o rolador pelo que está sob o
 *    centro do robô, subindo pelos ancestrais. O que não rola não ganha nada
 *    — senão uma tela de altura cheia passaria a rolar. O rolador com uma
 *    reserva fixa LIGADA (`ReservaFixaDoRobo`, a tela que cabe e cujo último
 *    texto encosta no canto) também não ganha: o canto já está guardado, e as
 *    duas reservas se somavam (Fechamento · Frente C).
 *  - WP2 — um CONTROLE sob o robô (o "⋯" de uma linha no meio da lista, o
 *    "Mostrar mais" de uma tela que não rola, o "Responder por" da Conversa):
 *    o robô SAI DA FRENTE (`data-sai-da-frente`: esmaece e deixa de receber o
 *    clique) até o canto ficar livre de novo — na rolagem, no fim da lista (a
 *    reserva), numa tela curta. A reserva sozinha só servia ao fim de uma tela
 *    que rola; no meio dela, ou numa tela que não rola, o robô cobria o "⋯" da
 *    linha e o clique levava ao Início. Texto solto sob ele não conta (é o caso
 *    de toda peça flutuante); o que recebe clique ou foco, sim. Com o ponteiro
 *    ou o foco no próprio robô, ele fica (a pessoa quer ele). Voltando, ele só
 *    esmaece: o "pop" de chegada toca uma vez por montagem (`data-chegou`).
 *    Terceira passada · P3-2 (U-001): a linha de tabela e a grade de dados sob ele
 *    contam como controle (`DADO_TABULAR`); nas telas de tabela ele só aparece no
 *    fim da lista, na reserva. Ele continua sendo o link para o Início.
 *  - com um DIÁLOGO aberto (`[aria-modal="true"]` em qualquer lugar), o robô
 *    também sai da frente (WP2): o diálogo que mora dentro de um contexto de
 *    empilhamento mais baixo (o do cabeçalho sticky) não o cobria com o véu, e
 *    um clique nele levava ao Início no meio de uma concessão de acesso. E
 *    nada muda por baixo do diálogo (doca, reserva).
 * A medida roda num quadro de animação quando a página muda (mutação no
 * `<body>`, inclusive o `aria-modal` que liga e desliga), quando o `<main>`,
 * uma doca ou o miolo do rolador mudam de tamanho, na rolagem (de qualquer
 * rolador, na captura) e quando a janela muda.
 *
 * Só depois da hidratação, junto com o miolo da tela (antes, o esqueleto).
 */

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useHidratado } from "./hidratado";
import { marcarSeMuda } from "./navegacao";
import { useRoboForaDoPalco, voltarAoPalco } from "./palco-do-inicio";
import { MARCADOR_DA_RESERVA_FIXA, MARCADOR_DO_ROBO, temReservaFixaLigada } from "./reserva-fixa-do-robo";

/** O rosto do robô, tirado da cena do Início. */
const ROSTO_DO_ROBO = "/inicio/robo.webp";
/** O lado da imagem em px CSS (o círculo mede `--robo-flutuante-tam`). */
const LADO = 56;
/** A folga entre o robô e o que ele afasta, em px — o `--e-3` do sistema. */
const FOLGA = 12;
const RECUO = "--robo-flutuante-recuo";
const ELEVACAO = "--robo-flutuante-elevacao";
const RESERVA = MARCADOR_DO_ROBO;
/** O robô fora da frente (um controle por baixo, ou um diálogo aberto): esmaece e não recebe clique. */
export const SAI_DA_FRENTE = "data-sai-da-frente";
/**
 * O "pop" de chegada já tocou nesta montagem (posto no `animationend` dele): as
 * voltas seguintes (o controle saiu de baixo, o diálogo fechou) só esmaecem, sem
 * a escala. Sem isto, tirar o `data-sai-da-frente` devolvia o nome da animação
 * e ela recomeçava do zero a cada rolagem e a cada revisão.
 */
export const CHEGOU = "data-chegou";

/**
 * O que é "usável" sob o robô: o que recebe clique ou foco. Um texto solto não
 * conta; a linha inteira que é um link (Notificações), sim.
 */
export const USAVEL =
  'a[href], button, input, select, textarea, summary, label, [role="button"], [role="link"], [role="menuitem"], [role="menuitemradio"], [role="option"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="combobox"], [role="slider"], [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

/**
 * Terceira passada · P3-2 (U-001, decisão do dono): o DADO TABULAR sob o robô
 * também o tira da frente, como um controle. A linha de uma tabela abre o
 * registro e guarda as ações que só aparecem no hover (o `invisible` da lente
 * financeira não entra em `elementsFromPoint`, e o hover as revelava por baixo
 * dele); na Tabela e na Linha do tempo, sob ele só havia texto (os rótulos ao
 * lado das barras não recebem o ponteiro, e a barra que não se move não tem papel
 * nem Tab). Uma grade que não é tabela declara `data-grade-de-dados` (a área das
 * barras da Linha do tempo). O texto solto fora disso continua não contando.
 */
export const DADO_TABULAR = "tbody tr, [data-grade-de-dados]";

/**
 * Os pontos do círculo do robô em que se procura um controle: o centro, oito no
 * anel de 70% do raio e quatro perto da borda. Um "⋯" de 32 px que entra só pela
 * borda do círculo (500 a 900 px² de sobreposição, medidos na auditoria) cai em
 * algum deles; o canto da caixa, fora do círculo, não conta (o clique ali já
 * passa ao que está embaixo).
 */
export function pontosDoCirculo(centroX: number, centroY: number, raio: number): ReadonlyArray<readonly [number, number]> {
  const pontos: Array<readonly [number, number]> = [[centroX, centroY]];
  for (let i = 0; i < 8; i += 1) {
    const angulo = (i * Math.PI) / 4;
    pontos.push([centroX + Math.cos(angulo) * raio * 0.7, centroY + Math.sin(angulo) * raio * 0.7]);
  }
  for (let i = 0; i < 4; i += 1) {
    const angulo = (i * Math.PI) / 2 + Math.PI / 4;
    pontos.push([centroX + Math.cos(angulo) * raio * 0.92, centroY + Math.sin(angulo) * raio * 0.92]);
  }
  return pontos;
}

/**
 * Há um controle sob o robô? Em cada ponto, o PRIMEIRO elemento que não é do
 * robô (o que está logo abaixo dele na pilha) — ou um ancestral dele — tem de
 * ser usável, ou ser dado tabular (`DADO_TABULAR`: a linha de uma tabela, uma
 * grade de dados). O que é do robô e o que não recebe ponteiro não entram na pilha.
 */
export function controleSob(
  robo: Element,
  pontos: ReadonlyArray<readonly [number, number]>,
  pilhaNoPonto: (x: number, y: number) => readonly Element[],
): boolean {
  for (const [x, y] of pontos) {
    const debaixo = pilhaNoPonto(x, y).find((el) => !robo.contains(el));
    const usavel = debaixo?.closest(`${USAVEL}, ${DADO_TABULAR}`);
    if (usavel && usavel !== document.body && !usavel.contains(robo)) return true;
  }
  return false;
}

/** Há um diálogo modal aberto (o robô não é um). */
function haDialogoAberto(robo: Element): boolean {
  return [...document.querySelectorAll('[aria-modal="true"]')].some((dialogo) => !dialogo.contains(robo));
}

/**
 * O rolador sob o robô: o primeiro ancestral (inclusive) que rola na vertical
 * — ou que já tem a reserva (rolava antes dela). Até o `<main>`, nunca acima.
 */
function roladorSob(el: Element | null): HTMLElement | null {
  for (let atual = el; atual instanceof HTMLElement; atual = atual.parentElement) {
    if (atual.hasAttribute(RESERVA)) return atual;
    const rola = /(auto|scroll)/.test(getComputedStyle(atual).overflowY) && atual.scrollHeight > atual.clientHeight + 1;
    if (rola) return atual;
    if (atual.tagName === "MAIN") return null;
  }
  return null;
}

export function RoboFlutuante() {
  const pathname = usePathname();
  const hidratado = useHidratado();
  const foraDoPalco = useRoboForaDoPalco();
  const noInicio = pathname === "/";
  const visivel = hidratado && (!noInicio || foraDoPalco);
  const rotulo = noInicio ? "Voltar ao robô" : "Voltar ao Início";
  const robo = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const botao = robo.current;
    const main = document.querySelector("main");
    if (!visivel || !botao || !main) return;
    let quadro = 0;
    const tamanhos = new ResizeObserver(() => agendar());
    const docas = () => Array.from(document.querySelectorAll<HTMLElement>(".doca-do-robo"));
    const sairDaFrente = (sai: boolean) => botao.toggleAttribute(SAI_DA_FRENTE, sai);

    function medir() {
      quadro = 0;
      if (!botao || !main) return;
      // Um diálogo aberto: o robô sai da frente e nada muda por baixo do véu.
      if (haDialogoAberto(botao)) {
        sairDaFrente(true);
        return;
      }
      const raiz = document.documentElement;
      const largura = raiz.clientWidth;
      const altura = raiz.clientHeight;
      const lado = botao.offsetWidth;
      // A margem é a mesma nos dois cantos (`--robo-flutuante-margem`): lida
      // no `right`, porque o `bottom` já traz a elevação.
      const margem = parseFloat(getComputedStyle(botao).right) || 0;
      // O canto EM REPOUSO, com a folga (medir pela posição elevada faria a
      // doca "acima" sair do canto e o robô descer e subir sem parar).
      const esquerda = largura - margem - lado - FOLGA;
      const topo = altura - margem - lado - FOLGA;
      // As docas que chegam ao canto: a comum encolhe (recuo); a "acima" levanta o robô.
      let elevacao = 0;
      const recuos = new Map<HTMLElement, number>();
      for (const doca of docas()) {
        tamanhos.observe(doca);
        const caixa = doca.getBoundingClientRect();
        const alcanca = caixa.width > 0 && caixa.bottom > topo && caixa.top < altura && caixa.right > esquerda;
        if (!alcanca) continue;
        if (doca.dataset.robo === "acima") elevacao = Math.max(elevacao, Math.ceil(altura - caixa.top + FOLGA - margem));
        else recuos.set(doca, Math.ceil(caixa.right - esquerda));
      }
      // O que está sob o centro do robô, onde ele VAI ficar. Um diálogo por
      // cima (o véu antes dele na pilha): a medida não roda, e nada muda por
      // baixo do véu. A caminho da nova altura, o robô ainda não está no
      // ponto: segue.
      const centroX = largura - margem - lado / 2;
      const centroY = altura - margem - elevacao - lado / 2;
      const pilha = document.elementsFromPoint(centroX, centroY);
      if (pilha.findIndex((el) => botao.contains(el)) > 0) return;
      for (const doca of docas()) {
        const recuo = recuos.get(doca);
        if (recuo === undefined) doca.style.removeProperty(RECUO);
        else doca.style.setProperty(RECUO, `${recuo}px`);
      }
      if (elevacao > 0) botao.style.setProperty(ELEVACAO, `${elevacao}px`);
      else botao.style.removeProperty(ELEVACAO);
      // A reserva no fim do que rola sob o robô — só se ele rola SEM ela.
      const rolador = roladorSob(pilha.find((el) => !botao.contains(el)) ?? null);
      for (const antigo of document.querySelectorAll<HTMLElement>(`[${RESERVA}]`)) {
        if (antigo !== rolador) antigo.removeAttribute(RESERVA);
      }
      if (rolador) {
        if (rolador.firstElementChild) tamanhos.observe(rolador.firstElementChild);
        const reservaAtual = rolador.hasAttribute(RESERVA) ? parseFloat(getComputedStyle(rolador, "::after").height) || 0 : 0;
        // Fechamento · Frente C: a tela que declara a reserva fixa LIGADA (`ReservaFixaDoRobo`) já guarda o canto no
        // fim. Somar a do robô dobrava o espaço na faixa estreita: o conteúdo que cabe por menos de uma reserva passa a
        // rolar com a fixa, e a conta abaixo via um rolador que "rola sem a reserva do robô".
        const fixaLigada = temReservaFixaLigada(rolador);
        rolador.toggleAttribute(RESERVA, !fixaLigada && rolador.scrollHeight - reservaAtual > rolador.clientHeight + 1);
      }
      // WP2 — um controle sob o círculo (onde ele vai ficar): o robô sai da frente.
      // Com o ponteiro ou o foco nele, fica: é ele que a pessoa quer.
      const comAPessoa = botao.matches(":hover") || botao === document.activeElement;
      sairDaFrente(!comAPessoa && controleSob(botao, pontosDoCirculo(centroX, centroY, lado / 2), (x, y) => document.elementsFromPoint(x, y)));
    }
    function agendar() {
      if (!quadro) quadro = requestAnimationFrame(medir);
    }

    // A página inteira: o `<main>` muda com a tela, e o diálogo pode morar fora dele (o Guia, o Criar da barra lateral).
    // Fechamento · Frente C: também a reserva fixa que liga ou desliga (o valor do marcador dela), que nada mais avisa.
    const mudancas = new MutationObserver(agendar);
    mudancas.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-modal", MARCADOR_DA_RESERVA_FIXA] });
    tamanhos.observe(main);
    window.addEventListener("resize", agendar);
    document.addEventListener("scroll", agendar, { capture: true, passive: true });
    // O ponteiro ou o foco que saem do robô: ele volta a conferir o que tem por baixo.
    botao.addEventListener("pointerleave", agendar);
    botao.addEventListener("blur", agendar);
    // A chegada tocou até o fim (a do próprio robô, não a de um filho): não toca de novo nesta montagem.
    const aoChegar = (evento: Event) => {
      if (evento.target === botao) botao.setAttribute(CHEGOU, "");
    };
    botao.addEventListener("animationend", aoChegar);
    agendar();
    return () => {
      cancelAnimationFrame(quadro);
      mudancas.disconnect();
      tamanhos.disconnect();
      window.removeEventListener("resize", agendar);
      document.removeEventListener("scroll", agendar, { capture: true });
      botao.removeEventListener("pointerleave", agendar);
      botao.removeEventListener("blur", agendar);
      botao.removeEventListener("animationend", aoChegar);
      botao.removeAttribute(SAI_DA_FRENTE);
      for (const doca of docas()) doca.style.removeProperty(RECUO);
      for (const marcado of document.querySelectorAll(`[${RESERVA}]`)) marcado.removeAttribute(RESERVA);
    };
  }, [visivel]);

  if (!visivel) return null;
  return (
    <Link
      ref={robo}
      href="/"
      onNavigate={() => marcarSeMuda("/")}
      // No Início, o robô volta ao palco em vez de navegar para a mesma rota.
      onClick={(evento) => {
        if (noInicio && voltarAoPalco()) evento.preventDefault();
      }}
      aria-label={rotulo}
      title={rotulo}
      className="robo-flutuante"
    >
      {/* Sem o otimizador: a fonte já é um WebP de 7 KB em 256 px, e o
          navegador reduz melhor que um 64 px recodificado a 75 % (os olhos são
          uma grade de pontos que o reencode borra). */}
      <Image src={ROSTO_DO_ROBO} alt="" width={LADO} height={LADO} unoptimized className="robo-flutuante-rosto" />
    </Link>
  );
}
