"use client";

/**
 * O BALÃO DO ROBÔ — as respostas em texto, num balão de chat AO LADO DA CABEÇA
 * dele (2026-09-23: "silenciar… as respostas do robô se tornem texto e deve
 * aparecer ao lado da cabeça dele em um balão de chat; as respostas dele devem
 * ficar salvas permitindo o user rolar e ver todas elas da sessão atual").
 *
 * Aparece em modo silenciado ou com legenda, quando há resposta (desde
 * 2026-09-24 a caixa do chat é fixa: não depende mais de ela estar aberta).
 * Cada troca traz a pergunta (ou "pelo microfone") e o texto do robô;
 * a resposta em curso aparece LETRA A LETRA no ritmo da fala dele (a fração
 * vem de `lerFala`: com voz, pelo relógio do som; silenciado, pelo da página),
 * e o leitor de tela recebe o texto inteiro de uma vez (`role=log`). A lista
 * rola: a nova troca leva ao fim; durante a fala, só se a pessoa já estava lá.
 *
 * RECOLHIDO por padrão (2026-09-24: "este chat deve vir por padrão
 * recolhido… quando recolhido deve ser apenas um ícone de balão de mensagem
 * ao lado da cabeça do robô"): recolhido, é só um botão redondo com o ícone
 * de mensagem e a contagem; tocado, abre o balão com todas as respostas, e o
 * "Recolher" do alto volta ao ícone. Cada visita à tela começa recolhida (com
 * as respostas que já havia); uma resposta NOVA abre o balão sozinha — no
 * Silenciar ele é o único lugar da resposta. O botão é o MESMO nó nos dois
 * estados (muda a cara e o rótulo), então o foco fica nele ao alternar.
 *
 * O lugar vem da cena (`--balao-x`, `--balao-y` e `data-balao-lado` na raiz
 * da cena, `CenaSpline` com `balao`): a projeção de um ponto ao lado da cabeça,
 * a cada quadro desenhado — o balão anda com ela.
 *
 * Segunda passada (U-047): dita a resposta, as Tarefas e as telas que ela cita
 * viram links (a Tarefa abre no popup da Lista dela; "Minhas Tarefas", no
 * recorte das vencidas), e as perguntas que o robô sugere viram botões, depois
 * da lista (fora do `log`, que anunciaria os botões como parte da resposta).
 * Tocar uma sugestão pergunta e devolve o foco ao campo do chat. A resposta com
 * os links é o mesmo nó durante e depois da fala: o `log` a anuncia uma vez só.
 *
 * Terceira passada · P3-2:
 *  - r2-trabalho-1-1-03: o `log` é um `div` que rola e, dentro dele, as trocas
 *    são uma lista de verdade (`ol` sem papel). O `ol` com `role="log"` apagava a
 *    lista (cada `li` ficava órfão para o leitor de tela) e `log` nem é papel
 *    permitido em `ol`. O papel, o nome e a região viva não mudaram.
 *  - r2-trabalho-1-1-02: as sugestões entram depois da fala e o balão encolhe ao
 *    seguir a cabeça, e nada levava a lista ao fim: a última linha da resposta
 *    ficava cortada. Quem está no fim (`noFim`, medido na rolagem da caixa) segue
 *    no fim: quando os chips entram (efeito de layout, antes de pintar) e quando a
 *    caixa ou a lista mudam de tamanho (`ResizeObserver`). Quem rolou para reler
 *    uma resposta antiga fica onde está.
 */

import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ChevronUp, MessageSquare } from "lucide-react";
import { Icone } from "@/design/icone";
import { formatarNumero } from "@/features/shell/contagem";
import { useHidratado } from "@/features/shell/hidratado";
import { marcarSeMuda } from "@/features/shell/navegacao";
import type { AssistenteDoRobo, RespostaDoRobo } from "./use-assistente-do-robo";

/**
 * A resposta em partes: os links das Tarefas e das telas citadas, e o texto corrido entre eles. `foraDoTab`:
 * durante a fala ela está só para o leitor de tela (`sr-only`), e um link que não se vê não recebe o Tab.
 */
function RespostaLigada({ resposta, foraDoTab = false }: { readonly resposta: RespostaDoRobo; readonly foraDoTab?: boolean }) {
  return (
    <>
      {(resposta.partes ?? [{ texto: resposta.texto }]).map((parte, indice) =>
        parte.href ? (
          <Link
            key={indice}
            href={parte.href}
            tabIndex={foraDoTab ? -1 : undefined}
            onNavigate={() => marcarSeMuda(parte.href ?? "")}
            className="balao-do-robo-link"
          >
            {parte.texto}
          </Link>
        ) : (
          <span key={indice}>{parte.texto}</span>
        ),
      )}
    </>
  );
}

/** Quão perto do fim a lista tem de estar para seguir a fala sozinha (px). */
const PERTO_DO_FIM = 24;

export function BalaoDoRobo({
  assistente,
  focoAoFechar,
}: {
  readonly assistente: AssistenteDoRobo;
  /** Para onde o foco vai quando o balão some com o foco dentro dele (o campo do chat). */
  readonly focoAoFechar?: () => HTMLElement | null;
}) {
  const { mostrarTexto, respostas, respondendo, lerFala, perguntar } = assistente;
  // As respostas guardadas vêm do armazenamento do navegador: o balão só
  // desenha depois da hidratação, para o HTML do servidor bater.
  const hidratado = useHidratado();
  const lista = useRef<HTMLDivElement>(null);
  // A pessoa está no fim da lista (ou perto dele): o que a lista ganha embaixo, ou o que ela perde de altura, a
  // mantém no fim. Só a rolagem da pessoa a tira de lá (a que os efeitos fazem a deixa verdadeira).
  const noFim = useRef(true);
  const focoDentro = useRef(false);
  const focoAoFecharRef = useRef(focoAoFechar);
  useEffect(() => {
    focoAoFecharRef.current = focoAoFechar;
  });
  // Recolhido (só o ícone) ou aberto: nasce recolhido COM as respostas que já
  // havia; passar de `recolhidoEm` (uma resposta nova) abre sozinho — sem
  // efeito, derivado.
  const [recolhidoEm, setRecolhidoEm] = useState<number | null>(() => respostas.length);
  const expandido = recolhidoEm === null || respostas.length > recolhidoEm;
  const idDaLista = useId();
  // A resposta em curso e quantas letras dela já foram ditas.
  const [revelacao, setRevelacao] = useState<{ readonly id: number; readonly letras: number } | null>(null);
  const visivel = hidratado && mostrarTexto && respostas.length > 0;

  // O laço da legenda: a cada quadro, quantas letras da resposta em curso já
  // saíram — também com movimento reduzido: é a fala, não decoração.
  useEffect(() => {
    if (!visivel || !respondendo) {
      setRevelacao(null);
      return undefined;
    }
    let quadro = requestAnimationFrame(function passo() {
      const fala = lerFala();
      if (fala) {
        const texto = respostas.find((r) => r.id === fala.id)?.texto ?? "";
        const letras = Math.round(fala.fracao * texto.length);
        setRevelacao((antes) => (antes?.id === fala.id && antes.letras === letras ? antes : { id: fala.id, letras }));
      }
      quadro = requestAnimationFrame(passo);
    });
    return () => cancelAnimationFrame(quadro);
  }, [visivel, respondendo, respostas, lerFala]);

  // Uma troca nova leva a lista ao fim.
  const quantas = respostas.length;
  useEffect(() => {
    const alvo = lista.current;
    if (!alvo) return;
    alvo.scrollTop = alvo.scrollHeight;
    noFim.current = true;
  }, [quantas, visivel, expandido]);
  // A fala em curso segue no fim — só se a pessoa já estava lá (rolou para
  // reler uma resposta antiga? fica onde está).
  const letras = revelacao?.letras ?? 0;
  useEffect(() => {
    const alvo = lista.current;
    if (!alvo) return;
    const distancia = alvo.scrollHeight - alvo.scrollTop - alvo.clientHeight;
    if (distancia <= PERTO_DO_FIM) alvo.scrollTop = alvo.scrollHeight;
  }, [letras]);

  // Terceira passada · P3-2 (r2-trabalho-1-1-02): a caixa que encolhe (o balão segue a cabeça, os chips entram) ou a
  // lista que cresce sem trocar de número de trocas levam ao fim quem já estava lá. Sem `ResizeObserver` (jsdom,
  // navegador antigo), vale o efeito de layout dos chips, logo abaixo.
  useEffect(() => {
    const alvo = lista.current;
    if (!visivel || !expandido || !alvo || typeof ResizeObserver === "undefined") return undefined;
    const observador = new ResizeObserver(() => {
      if (noFim.current) alvo.scrollTop = alvo.scrollHeight;
    });
    observador.observe(alvo);
    for (const filho of Array.from(alvo.children)) observador.observe(filho);
    return () => observador.disconnect();
  }, [visivel, expandido]);

  // U-047: as perguntas sugeridas pela última resposta, já dita, em botões (fora do `log`). Calculadas antes do
  // `return null` (o efeito de layout abaixo é um gancho).
  const ultima = respostas.at(-1);
  const sugestoes = visivel && expandido && ultima && revelacao?.id !== ultima.id ? (ultima.sugestoes ?? []) : [];
  const comSugestoes = sugestoes.length > 0;
  // Os chips entram depois da fala e encolhem a lista: no mesmo commit, antes de pintar, quem estava no fim segue lá.
  useLayoutEffect(() => {
    const alvo = lista.current;
    if (alvo && noFim.current) alvo.scrollTop = alvo.scrollHeight;
  }, [comSugestoes]);

  // Sumiu com o foco dentro (a lista rolável tem foco): vai para o campo do chat.
  useEffect(() => {
    if (!visivel) return undefined;
    return () => {
      if (focoDentro.current) focoAoFecharRef.current?.()?.focus();
      focoDentro.current = false;
    };
  }, [visivel]);

  if (!visivel) return null;

  const sugerir = (pergunta: string) => {
    if (perguntar(pergunta)) focoAoFecharRef.current?.()?.focus();
  };

  return (
    <section className="balao-do-robo surgir" aria-label="Respostas do robô" data-expandido={expandido ? "" : undefined}>
      {/* O MESMO botão nos dois estados: recolhido, o ícone de mensagem com a
          contagem; aberto, o "Recolher" do alto do balão. */}
      <button
        type="button"
        className="balao-do-robo-alternar"
        aria-expanded={expandido}
        aria-controls={idDaLista}
        aria-label={expandido ? "Recolher as respostas do robô" : `Mostrar as respostas do robô (${formatarNumero(respostas.length)})`}
        title={expandido ? undefined : `Respostas do robô (${formatarNumero(respostas.length)})`}
        onClick={() => setRecolhidoEm(expandido ? respostas.length : null)}
      >
        {expandido ? (
          <>
            <Icone de={ChevronUp} tamanho="xs" />
            <span className="app-xs">Recolher</span>
          </>
        ) : (
          <>
            <Icone de={MessageSquare} tamanho="sm" />
            <span className="app-xs app-numero balao-do-robo-contagem" aria-hidden="true">
              {formatarNumero(respostas.length)}
            </span>
          </>
        )}
      </button>
      {/* A caixa que rola recebe foco (teclado) e é o `log`: cada troca nova é
          anunciada inteira — o texto revelado letra a letra fica fora da
          leitura. Dentro, as trocas são uma lista sem papel (Terceira passada ·
          P3-2: o `log` num `ol` apagava a lista). */}
      <div
        ref={lista}
        id={idDaLista}
        hidden={!expandido}
        className="balao-do-robo-lista"
        role="log"
        aria-live="polite"
        aria-label="Respostas desta sessão"
        tabIndex={0}
        onFocus={() => {
          focoDentro.current = true;
        }}
        onBlur={() => {
          focoDentro.current = false;
        }}
        onScroll={(evento) => {
          const alvo = evento.currentTarget;
          noFim.current = alvo.scrollHeight - alvo.scrollTop - alvo.clientHeight <= PERTO_DO_FIM;
        }}
      >
        <ol className="balao-do-robo-trocas">
          {respostas.map((resposta) => {
            const emCurso = revelacao?.id === resposta.id;
            const visto = emCurso ? resposta.texto.slice(0, revelacao.letras) : resposta.texto;
            return (
              <li key={resposta.id} className="balao-do-robo-troca" data-em-curso={emCurso ? "" : undefined}>
                <p className="app-xs balao-do-robo-pergunta">
                  {resposta.pergunta === null
                    ? "Você, pelo microfone"
                    : resposta.simulada
                      ? `Fala simulada: ${resposta.pergunta}`
                      : `Você: ${resposta.pergunta}`}
                </p>
                <p className="app-sm balao-do-robo-resposta">
                  {/* Letra a letra no ritmo da fala, só para os olhos. */}
                  {emCurso ? <span aria-hidden="true">{visto}</span> : null}
                  {/* A resposta inteira é o MESMO nó do começo ao fim (revisão do U-047): o `log` a recebe uma vez, quando a
                      troca entra. Durante a fala ela fica só para o leitor de tela, com os links fora do Tab; dita, aparece.
                      Trocar de árvore no começo e no fim da fala punha a resposta de novo na região viva, e ela era lida
                      duas ou três vezes. */}
                  <span className={emCurso ? "sr-only" : undefined}>
                    <RespostaLigada resposta={resposta} foraDoTab={emCurso} />
                  </span>
                </p>
              </li>
            );
          })}
        </ol>
      </div>
      {comSugestoes ? (
        <div className="balao-do-robo-sugestoes" role="group" aria-label="Perguntas sugeridas">
          {sugestoes.map((sugestao) => (
            <button key={sugestao} type="button" className="app-xs balao-do-robo-sugestao" onClick={() => sugerir(sugestao)}>
              {sugestao}
            </button>
          ))}
        </div>
      ) : null}
    </section>
  );
}
