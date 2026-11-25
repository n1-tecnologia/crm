"use client";

/**
 * Fechamento · Frente A (U-226) — o aviso da Tarefa criada cuja gravação ficou SEM RESPOSTA.
 *
 * Antes, o prazo estourado ou a rede que caía com o pedido a caminho tiravam a Tarefa da Lista e a tela dizia só
 * "Sem conexão com o servidor. / O servidor demorou demais para responder.", sem dizer qual Tarefa; um minuto
 * depois ela voltava (estava gravada) e o aviso continuava lá. Quem acreditava no erro digitava de novo e criava
 * duplicadas. Agora a linha fica na Lista, "Não confirmada", e o store relê o estado e confere
 * (`dados/store.ts`, `conferirNaoConfirmadas`). Este aviso segue a situação delas, pelo título:
 *
 * - "semResposta" (nenhuma leitura do servidor deu certo desde a falha): "Não deu para confirmar se “X” entrou na
 *   Lista…", com "Conferir agora" (a MESMA releitura do "Tentar de novo" da faixa de sincronia, `useSincronia`).
 *   Some quando a sincronia volta: a primeira leitura boa já confere;
 * - "conferindo" (o servidor voltou sem a Tarefa, mas a gravação a caminho ainda pode confirmar): neutro, sem ação;
 * - "naoGravada" (uma leitura depois da janela veio sem ela): "“X” não entrou na Lista", com "Tentar de novo" (o
 *   store relê antes e só manda de novo se ela continua ausente: nunca duplica) e "Descartar".
 *
 * A Tarefa que a conferência acha vira confirmada sozinha, e o aviso de sucesso da página ("Tarefa “X” entrou na
 * Lista.") é a promessa de `runConfirmado` resolvendo. A troca de frase remonta o aviso (o leitor de tela anuncia a
 * frase nova); o foco que estava nele vai ao primeiro botão do aviso novo ou, sem ele, a `focarDepois`.
 *
 * Revisão do fechamento (poluição visual, medida no Chrome em 1366×768, pilha de 24rem): as frases são curtas e não
 * flexionam pelo título, no molde do "entrou na Lista" (o Tipo pode ser masculino, "Marco"); a causa da falha foi
 * para o `title` do selo da linha, onde não se repete; as criações "semResposta" de uma Lista viram UM aviso, e as
 * "conferindo" outro, listando os títulos (a ação delas não é de uma criação só: "Conferir agora" relê tudo); só a
 * "naoGravada" tem um aviso por criação, porque as ações são dela; e os botões vão para uma linha embaixo da frase
 * (ao lado, dois botões deixavam uns 110 px de texto). Duas criações sem resposta ocupavam 300 px; agora, 126. A
 * tentativa à mão cuja releitura não veio diz a hora dela, no fuso do Espaço como a faixa, em vez de repetir a frase.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { relogio } from "@n1/dominio/relogio";
import { useAcoesDasNaoConfirmadas, useData, useNaoConfirmadas, useSincronia, type CriacaoNaoConfirmada } from "@/dados/store";
import { Button, contagem, formatarNumero, Toast } from "@/features/shell/ui";

/** Quantos avisos de criação ficam à vista de uma vez; o resto vira uma linha só (oito Tarefas cobririam a Lista). */
export const AVISOS_DE_CRIACAO_A_VISTA = 3;

/** Quantos títulos um aviso cita; os outros viram "e mais N". */
const TITULOS_POR_AVISO = 3;

/** Como a página chama os itens da Lista: "Tarefa", ou "conta" e "solicitação" no Financeiro (U-175). */
export interface SubstantivoDaLista {
  readonly um: string;
  readonly varios: string;
}

const TAREFA: SubstantivoDaLista = { um: "Tarefa", varios: "Tarefas" };

/** "“A”", "“A” e “B”", "“A”, “B” e “C”", "“A”, “B”, “C” e mais 2 Tarefas". */
function osTitulos(criacoes: readonly CriacaoNaoConfirmada[], substantivo: SubstantivoDaLista): string {
  const nomes = criacoes.slice(0, TITULOS_POR_AVISO).map((criacao) => `“${criacao.titulo}”`);
  const alem = criacoes.length - nomes.length;
  if (alem > 0) return `${nomes.join(", ")} e mais ${contagem(alem, substantivo.um, substantivo.varios)}`;
  return nomes.length === 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1) ?? ""}`;
}

/** A tentativa à mão mais recente que ficou sem resposta, entre as criações do aviso. */
function ultimaTentativa(criacoes: readonly CriacaoNaoConfirmada[]): number | undefined {
  const horas = criacoes.flatMap((criacao) => (criacao.tentativaSemRespostaEm === undefined ? [] : [criacao.tentativaSemRespostaEm]));
  return horas.length === 0 ? undefined : Math.max(...horas);
}

/**
 * A frase do aviso das criações de uma situação; `hora` escreve um instante no fuso do Espaço. "semResposta" e
 * "conferindo" juntam as criações da Lista; "naoGravada" é sempre uma só (exportada para o teste).
 */
export function fraseDaNaoConfirmada(
  criacoes: readonly CriacaoNaoConfirmada[],
  hora: (instante: number) => string,
  substantivo: SubstantivoDaLista = TAREFA,
): string {
  const [primeira] = criacoes;
  if (primeira === undefined) return "";
  const titulos = osTitulos(criacoes, substantivo);
  const varias = criacoes.length > 1;
  const entrou = varias ? "entraram" : "entrou";
  const tentativa = ultimaTentativa(criacoes);
  switch (primeira.situacao) {
    case "semResposta":
      return tentativa === undefined
        ? `Não deu para confirmar se ${titulos} ${entrou} na Lista. ${varias ? "Podem" : "Pode"} ter entrado: não crie de novo.`
        : `Não deu para confirmar se ${titulos} ${entrou} na Lista. A conferência das ${hora(tentativa)} também ficou sem resposta: não crie de novo.`;
    case "conferindo":
      return `Conferindo se ${titulos} ${entrou} na Lista. Não crie de novo enquanto isso.`;
    case "naoGravada":
      if (primeira.reenviando) return `Conferindo ${titulos} no servidor antes de mandar de novo…`;
      return tentativa === undefined
        ? `${titulos} não entrou na Lista: o servidor não tem esse registro.`
        : `${titulos} não entrou na Lista. A tentativa das ${hora(tentativa)} não saiu: o servidor não respondeu à conferência.`;
  }
}

/**
 * A linha dos avisos que não cabem. Sem o "esperam a confirmação do servidor" de antes: a escondida pode estar "não
 * gravada", esperando a pessoa (as ações dela aparecem quando o aviso dela subir).
 */
export function fraseDoResto(resto: number, substantivo: SubstantivoDaLista = TAREFA): string {
  return resto === 1
    ? `Mais 1 ${substantivo.um} desta Lista sem confirmação: o aviso aparece quando os de cima se resolverem.`
    : `Mais ${formatarNumero(resto)} ${substantivo.varios} desta Lista sem confirmação: os avisos aparecem quando os de cima se resolverem.`;
}

/** Um aviso da pilha: o de uma situação (as criações dela) ou o de uma criação "naoGravada". */
interface Aviso {
  /** `data-aviso-de-criacao`: estável enquanto o aviso existe (o foco volta a ele quando ele remonta). */
  readonly id: string;
  readonly criacoes: readonly CriacaoNaoConfirmada[];
}

/** Os avisos na ordem em que as criações ficaram sem resposta: um por situação sem ação própria, um por "naoGravada". */
function avisosDa(criacoes: readonly CriacaoNaoConfirmada[]): Aviso[] {
  const avisos: Aviso[] = [];
  for (const criacao of criacoes) {
    if (criacao.situacao === "naoGravada") {
      avisos.push({ id: criacao.chave, criacoes: [criacao] });
      continue;
    }
    const id = `grupo-${criacao.situacao}`;
    if (avisos.some((aviso) => aviso.id === id)) continue;
    avisos.push({ id, criacoes: criacoes.filter((outra) => outra.situacao === criacao.situacao) });
  }
  return avisos;
}

/** A frase está na chave: cada frase nova entra como aviso novo (o leitor de tela a anuncia), e só a frase nova. */
function chaveDoAviso(aviso: Aviso): string {
  const [primeira] = aviso.criacoes;
  return [
    aviso.id,
    aviso.criacoes.map((criacao) => criacao.chave).join(","),
    primeira?.reenviando ? "reenviando" : "",
    ultimaTentativa(aviso.criacoes) ?? "",
  ].join(":");
}

export function AvisosDeCriacaoNaoConfirmada({
  listaId,
  focarDepois,
  substantivo = TAREFA,
}: {
  readonly listaId: string;
  /** Para onde vai o foco quando o aviso que o tinha sai sem deixar botão (o campo de criar, de volta ao trabalho). */
  readonly focarDepois?: () => void;
  /** O substantivo da Lista para a linha do resto e o "e mais N" (a página já o calcula: conta, solicitação). */
  readonly substantivo?: SubstantivoDaLista;
}) {
  const todas = useNaoConfirmadas();
  const fuso = useData((data) => data.workspace.locale.timezone);
  const { tentarDeNovo: conferirAgora } = useSincronia();
  const { tentarDeNovo, descartar } = useAcoesDasNaoConfirmadas();
  const [conferindo, setConferindo] = useState(false);
  /** O aviso que tinha o foco: se ele remonta (outra frase) ou sai, o foco não cai no `<body>`. */
  const focoEm = useRef<string | null>(null);
  const avisos = avisosDa(todas.filter((criacao) => criacao.listaId === listaId));
  const aVista = avisos.slice(0, AVISOS_DE_CRIACAO_A_VISTA);
  const resto = avisos.slice(AVISOS_DE_CRIACAO_A_VISTA).reduce((soma, aviso) => soma + aviso.criacoes.length, 0);
  const assinatura = aVista.map(chaveDoAviso).join("|");

  useEffect(() => {
    const id = focoEm.current;
    if (id === null) return;
    const ativo = document.activeElement;
    const caiu = ativo === null || ativo === document.body || !ativo.isConnected;
    if (!caiu) return;
    focoEm.current = null;
    // O id é do store (`nao-confirmada-N`) ou `grupo-<situação>`: cabe num seletor de atributo sem escapar.
    const botao = document.querySelector<HTMLElement>(`[data-aviso-de-criacao="${id}"] button`);
    if (botao) botao.focus();
    else focarDepois?.();
  }, [assinatura, focarDepois]);

  if (avisos.length === 0) return null;

  const hora = (instante: number) => relogio(new Date(instante), fuso).hora;
  const conferir = () => {
    if (conferindo) return;
    setConferindo(true);
    void conferirAgora().finally(() => setConferindo(false));
  };

  return (
    <>
      {aVista.map((aviso) => {
        const [criacao] = aviso.criacoes;
        if (criacao === undefined) return null;
        const titulos = osTitulos(aviso.criacoes, substantivo);
        const acoes: ReactNode =
          criacao.situacao === "semResposta" ? (
            <Button size="sm" onClick={conferir} carregando={conferindo} disabledReason="Conferindo agora…">
              {"Conferir agora "}
              <span className="sr-only">{`se ${titulos} ${aviso.criacoes.length > 1 ? "entraram" : "entrou"} na Lista`}</span>
            </Button>
          ) : criacao.situacao === "naoGravada" ? (
            <>
              <Button
                size="sm"
                onClick={() => void tentarDeNovo(criacao.chave)}
                carregando={criacao.reenviando}
                disabledReason="Conferindo no servidor antes de mandar de novo…"
              >
                {"Tentar de novo "}
                <span className="sr-only">{`a criação de ${titulos}`}</span>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => descartar(criacao.chave)}>
                {"Descartar "}
                <span className="sr-only">{titulos}</span>
              </Button>
            </>
          ) : null;
        // Conferindo (e o "Tentar de novo" relendo antes de mandar) é andamento, não erro: o aviso não interrompe.
        const andamento = criacao.situacao === "conferindo" || criacao.reenviando;
        return (
          <div
            key={chaveDoAviso(aviso)}
            data-aviso-de-criacao={aviso.id}
            onFocus={() => {
              focoEm.current = aviso.id;
            }}
            onBlur={(evento) => {
              // Só a pessoa que leva o foco a OUTRO lugar o solta; o aviso que sai (e o foco que cai no `<body>` com ele)
              // não, senão a volta do foco nunca aconteceria nos navegadores que disparam o `blur` na remoção.
              const destino = evento.relatedTarget;
              if (destino instanceof Node && !evento.currentTarget.contains(destino)) focoEm.current = null;
            }}
          >
            <Toast tone={andamento ? "neutral" : "error"}>
              <span>{fraseDaNaoConfirmada(aviso.criacoes, hora, substantivo)}</span>
              {/* Os botões numa linha embaixo da frase: ao lado dela, na pilha de 24rem, sobravam uns 110 px de texto. */}
              {acoes === null ? null : <span className="mt-2 flex flex-wrap gap-2">{acoes}</span>}
            </Toast>
          </div>
        );
      })}
      {resto > 0 ? <Toast tone="neutral">{fraseDoResto(resto, substantivo)}</Toast> : null}
    </>
  );
}
