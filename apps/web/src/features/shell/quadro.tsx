"use client";

/**
 * O QUADRO PADRÃO — a coluna e o cartão de TODO quadro do app (fim de
 * 2026-09-23: "tudo que for quadro, a visualização deve ser igual à da segunda
 * imagem; as exibições devem ser padronizadas" — a segunda imagem era o quadro
 * de Negócios).
 *
 * A COLUNA (`ColunaDeQuadro`): um trilho de largura fixa; no alto, a contagem
 * num selo lavado no acento, o nome (Status ou Etapa) numa pílula da cor dele,
 * o "+", e embaixo o subtítulo (a categoria, e o dinheiro quando há); vazia, um
 * tracejado que só diz que está vazia (`VazioDaColuna`). O "+" do cabeçalho é o
 * único gatilho de criação, nomeado pela coluna ("Novo Negócio em Fechamento",
 * "Nova Tarefa em “A fazer”"): o tracejado clicável repetia o gesto e se chamava pelo
 * texto do vazio ("Nenhum Negócio nesta Etapa.", WP5, crm-46). Vazia ou não, a
 * coluna é o alvo do arraste.
 *
 * O CARTÃO (`CartaoDeQuadro`), a anatomia do card de Negócio, em quatro
 * perguntas separadas por linha: QUEM/O QUÊ (o rosto — foto ou ladrilho com o
 * ícone —, o título grande e o subtítulo), COMO ESTÁ (as pílulas), O QUE
 * IMPORTA (o destaque: um ícone num ladrilho, o rótulo e o valor), e COM QUEM
 * (o rodapé em duas colunas rotuladas). Cada quadro só decide o que vai em
 * cada lugar: o Negócio (valor, dono, origem), a Tarefa conversacional (a
 * última mensagem, o responsável, o prazo), a Tarefa (o prazo, o responsável,
 * o progresso) e a Conta (o valor, o vencimento, a contraparte).
 *
 * Só `span`: o cartão é um `<a>` ou um `<button>`, e um botão só aceita
 * conteúdo em linha.
 *
 * Segunda passada (G2, U-049 e U-216), tudo opcional (o cartão de Negócio do
 * CRM segue como era):
 * - `nome`: o nome CURTO do cartão (o título e o código). Sem ele, o nome era
 *   o cartão inteiro ("Fase 4 - OpEx N1-5104 · Tarefa Normal Vencida Prazo…");
 *   com ele, o resto (subtítulo, selos, destaque e rodapé) vai ao
 *   `aria-describedby`.
 * - `menu`: o ⋯ do cartão, IRMÃO do botão (um botão dentro de outro não é
 *   HTML válido), no canto, com o título reservando a largura dele. É o
 *   caminho do teclado para mudar o Status e mover de Lista (o arraste é só do
 *   mouse).
 * - `selos`: as pílulas numa linha só, as que não cabem num "+N" com os nomes
 *   no `title` e no leitor de tela (a conta é a do "Mais" das Abas,
 *   `abasQueCabem`); `pilulas` (o nó livre, que quebra linha) continua valendo.
 * - `alinhado`: o título reserva as duas linhas, o subtítulo a dele e a fila
 *   dos selos a altura de uma pílula, para os cartões de um quadro terem a
 *   mesma altura (a anatomia e a largura do quadro padrão não mudam).
 * - `idDoCartao`: o id do que o cartão mostra, no atributo `data-cartao` do
 *   botão (ou do link). É por ele que o quadro devolve o foco ao cartão que o ⋯
 *   levou para outra coluna: o cartão de origem desmonta, e o foco cairia no
 *   `<body>`.
 *
 * Terceira passada · P3-5:
 * - U-006: o valor do rodapé e o do destaque que são TEXTO cortam com o texto
 *   inteiro no `title` (`TextoTruncado`), não mais com o `truncate` mudo ("Sem
 *   Responsá…" em 1920); o valor que já vem como nó fica como veio.
 * - U-034: `compacto`, opt-in: o título em até duas linhas na letra de nome de
 *   registro, sem o rosto grande, o subtítulo e UMA linha de metadados (o valor,
 *   os selos com o prazo à frente e o avatar do Responsável no fim). Sem o
 *   destaque e sem o rodapé. O cartão de Tarefa o usa; o de Negócio e o
 *   conversacional seguem o quadro padrão.
 */

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { abasQueCabem } from "@/design/transbordo-de-abas";
import { formatarNumero } from "./contagem";
import { cn, Icone, Pilula, TextoTruncado } from "./ui";

/* ─────────────────────────────── a coluna ─────────────────────────────── */

export function ColunaDeQuadro({
  contagem,
  nome,
  cor,
  mais,
  subtitulo,
  onDrop,
  children,
  rodape,
}: {
  readonly contagem: number;
  /** O Status ou a Etapa. */
  readonly nome: string;
  /** A cor dele (a da pílula); sem cor, a pílula neutra. */
  readonly cor?: string;
  /** O "+" da coluna (`BotaoDeMais`), quando há. */
  readonly mais?: ReactNode;
  /** A categoria, e o dinheiro quando o quadro soma. */
  readonly subtitulo: ReactNode;
  /** Soltar um cartão aqui. */
  readonly onDrop: () => void;
  /** O compositor aberto, o vazio (`VazioDaColuna`) ou os cartões. */
  readonly children: ReactNode;
  /** Uma nota sob a coluna (as exigências da Etapa). */
  readonly rodape?: ReactNode;
}) {
  return (
    <div onDragOver={(event) => event.preventDefault()} onDrop={onDrop} className="trilho flex w-[var(--coluna-quadro-w)] shrink-0 flex-col p-3">
      <div className="mb-3 flex items-start gap-2.5">
        {/*
          A contagem em selo: é o que se lê primeiro ao varrer o quadro. Fechamento · Frente D5 (U-064): o número em
          pt-BR ("2.902", não "2902"), e o selo, quadrado até dois algarismos, cresce para o lado com os milhares (a
          largura fixa deixava o número vazar do fundo).
        */}
        <span
          aria-hidden="true"
          className="app-base app-numero grid shrink-0 place-items-center rounded-[var(--r-controle)]"
          style={{
            minWidth: "var(--controle-h-sm)",
            height: "var(--controle-h-sm)",
            paddingInline: "var(--e-1)",
            background: "var(--acento-lavado)",
            color: "var(--acento)",
            fontWeight: 600,
          }}
        >
          {formatarNumero(contagem)}
        </span>
        <div className="min-w-0 flex-1">
          {/*
            O "+" mora FORA do título (WP5): dentro do `h2` que corta, um nome
            de Etapa longo o empurrava para fora da vista, o corte comia o anel
            de foco dele e o nome do título passava a incluir "Novo Negócio
            em …". Agora o nome encolhe (a pílula com reticências e o nome
            inteiro no `title` só quando corta) e o "+" fica sempre inteiro.
          */}
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="flex min-w-0 items-center">
              <Pilula className="min-w-0 max-w-full" {...(cor ? { cor } : {})}>
                {/* A entrelinha da letra pequena: com a `line-height: 1` da pílula o corte comeria acento e cedilha. */}
                <TextoTruncado style={{ lineHeight: "var(--app-xs-lh)" }}>{nome}</TextoTruncado>
              </Pilula>
              <span className="sr-only">, {formatarNumero(contagem)}</span>
            </h2>
            {mais ? <span className="flex shrink-0 items-center">{mais}</span> : null}
          </div>
          {/* O subtítulo em texto corta com o inteiro na dica (a categoria e o total de uma coluna estreita). */}
          {typeof subtitulo === "string" ? (
            <TextoTruncado className="app-meta app-numero">{subtitulo}</TextoTruncado>
          ) : (
            <span className="app-meta app-numero block truncate">{subtitulo}</span>
          )}
        </div>
      </div>
      <div className="cascata pilha-solta">{children}</div>
      {rodape ? <p className="app-meta mt-2 px-1">{rodape}</p> : null}
    </div>
  );
}

/** A coluna vazia: um tracejado que só diz que ela está vazia. Quem cria ali é o "+" do cabeçalho (`mais`). */
export function VazioDaColuna({ texto }: { readonly texto: string }) {
  return (
    <p className="app-sm grid place-items-center rounded-[var(--r-painel)] border border-dashed border-[var(--linha-forte)] px-2 py-6 text-center text-[var(--texto-3)]">
      {texto}
    </p>
  );
}

/* ─────────────────────────────── o cartão ─────────────────────────────── */

/** Uma coluna do rodapé: o rótulo com o ícone, e o valor (com o avatar, quando é gente). */
export type CampoDoCartao = {
  readonly icone: LucideIcon;
  readonly rotulo: string;
  readonly valor: ReactNode;
  readonly avatar?: ReactNode;
  /** O valor apagado (um "—", um "sem data"). */
  readonly vazio?: boolean;
};

/** O destaque: o que importa no cartão, num ladrilho com ícone. */
export type DestaqueDoCartao = {
  readonly icone: LucideIcon;
  readonly rotulo: string;
  readonly valor: ReactNode;
  /** Ao lado do valor, mais apagado (a probabilidade, há quanto tempo). */
  readonly complemento?: ReactNode;
  /** A cor do ícone (padrão: o acento); um alerta troca a cor. */
  readonly cor?: string;
  /** O valor apagado (sem valor declarado, sem prazo). */
  readonly vazio?: boolean;
};

/**
 * O rosto quando não há foto: o ícone num círculo lavado, do tamanho do avatar grande. `pequeno` (o cartão compacto,
 * U-034): o círculo da altura de um controle pequeno, ao lado do título.
 */
export function RostoDeIcone({
  icone,
  cor,
  lavado,
  pequeno = false,
}: {
  readonly icone: LucideIcon;
  readonly cor: string;
  readonly lavado: string;
  readonly pequeno?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      data-rosto-do-cartao={pequeno ? "pequeno" : "grande"}
      className={cn("grid shrink-0 place-items-center rounded-full", !pequeno && "size-16")}
      style={{ background: lavado, color: cor, ...(pequeno ? { width: "var(--controle-h-sm)", height: "var(--controle-h-sm)" } : {}) }}
    >
      <Icone de={icone} tamanho={pequeno ? "sm" : "md"} />
    </span>
  );
}

/** Terceira passada · P3-5 (U-006): o valor que é texto corta com o texto inteiro no `title`; o que já é nó fica. */
function ValorQueCorta({ valor, className, style }: { readonly valor: ReactNode; readonly className: string; readonly style?: React.CSSProperties }) {
  return typeof valor === "string" ? (
    <TextoTruncado className={className} {...(style ? { style } : {})}>
      {valor}
    </TextoTruncado>
  ) : (
    <span className={cn(className, "truncate")} style={style}>
      {valor}
    </span>
  );
}

/** Um selo do cartão (`selos`): a pílula, o texto dela (o que o "+N" diz) e uma chave estável. */
export type SeloDoCartao = {
  readonly chave: string;
  /** O texto da pílula, para o `title` e o leitor de tela do "+N" quando ela não cabe. */
  readonly texto: string;
  readonly no: ReactNode;
};

/** O corte da fila: quantos selos cabem, medido para UM conjunto de selos. */
interface CorteDosSelos {
  readonly assinatura: string;
  readonly visiveis: number;
}

/**
 * OS SELOS NUMA LINHA (U-216). Quebrados em duas linhas, os cartões da mesma
 * altura do quadro ficavam desiguais. A fila não quebra: mede os selos com
 * todos à vista (a passada de medida, no efeito de layout, nunca é pintada),
 * corta pela conta das Abas (`abasQueCabem`, o primeiro selo sempre à vista e
 * cortado com reticências se for largo demais) e junta o resto num "+N".
 * Sem medida (o jsdom), tudo cabe.
 */
function SelosEmLinha({
  selos,
  id,
  reservar,
  className = "mt-3",
}: {
  readonly selos: readonly SeloDoCartao[];
  readonly id?: string;
  readonly reservar: boolean;
  /** Onde a fila mora: no quadro padrão, embaixo do título (`mt-3`); no compacto, no meio da linha de metadados. */
  readonly className?: string;
}) {
  const faixa = useRef<HTMLSpanElement>(null);
  const larguras = useRef<{ readonly selos: readonly number[]; readonly mais: number }>({ selos: [], mais: 0 });
  const assinatura = selos.map((s) => `${s.chave}\u0000${s.texto}`).join("\u0001");
  const [corte, setCorte] = useState<CorteDosSelos | null>(null);
  const medindo = corte?.assinatura !== assinatura;
  const visiveis = medindo || !corte ? selos.length : corte.visiveis;
  const escondidos = selos.slice(visiveis);

  useLayoutEffect(() => {
    const el = faixa.current;
    if (!el) return;
    const cortar = () => {
      const estilo = typeof getComputedStyle === "function" ? getComputedStyle(el) : undefined;
      const vao = Number.parseFloat(estilo?.columnGap ?? "") || 0;
      const { selos: medidas, mais } = larguras.current;
      // Cada selo leva o vão que o separa do seguinte; o "+N" também (o vão antes dele), e o último vão sobra.
      const { visiveis: cabem } = abasQueCabem({
        larguras: medidas.map((l) => l + vao),
        larguraDoMais: mais + vao,
        disponivel: el.clientWidth + vao,
        indiceAtiva: medidas.length > 0 ? 0 : -1,
      });
      setCorte((atual) => (atual && atual.assinatura === assinatura && atual.visiveis === cabem.length ? atual : { assinatura, visiveis: cabem.length }));
    };
    if (medindo) {
      const nos = [...el.children].filter((no): no is HTMLElement => no instanceof HTMLElement);
      larguras.current = {
        selos: nos.filter((no) => no.dataset.selo !== undefined).map((no) => no.offsetWidth),
        mais: nos.find((no) => no.dataset.seloMais !== undefined)?.offsetWidth ?? 0,
      };
    }
    cortar();
    if (typeof ResizeObserver !== "function") return;
    // A coluna mudou de largura: recorta com as larguras guardadas (um selo escondido mede 0).
    const observador = new ResizeObserver(cortar);
    observador.observe(el);
    return () => observador.disconnect();
  }, [assinatura, medindo]);

  if (selos.length === 0 && !reservar) return null;
  return (
    <span
      ref={faixa}
      id={id}
      className={cn("flex min-w-0 flex-nowrap items-center gap-2 overflow-hidden", className)}
      style={reservar ? { minHeight: "var(--pilula-h)" } : undefined}
    >
      {selos.map((selo, i) => (
        <span key={selo.chave} data-selo="" className="flex min-w-0 shrink" hidden={i >= visiveis || undefined}>
          {/* Terceira passada · P3-5: a vírgula entre os selos é do leitor de tela (a descrição do cartão os junta). */}
          {i > 0 ? <span className="sr-only">, </span> : null}
          {selo.no}
        </span>
      ))}
      {/* Na medida, o "+N" ocupa o lugar sem aparecer: a conta reserva a largura dele. */}
      {medindo || escondidos.length > 0 ? (
        <span
          data-selo-mais=""
          className="flex shrink-0"
          style={medindo ? { visibility: "hidden" } : undefined}
          title={escondidos.map((s) => s.texto).join(", ") || undefined}
        >
          <Pilula tom="neutro" contorno>
            {`+${escondidos.length || selos.length}`}
            {escondidos.length > 0 ? <span className="sr-only">{`: ${escondidos.map((s) => s.texto).join(", ")}`}</span> : null}
          </Pilula>
        </span>
      ) : null}
    </span>
  );
}

export function CartaoDeQuadro({
  href,
  onOpen,
  onDragStart,
  onDragEnd,
  recente = false,
  rosto,
  titulo,
  subtitulo,
  selo,
  pilulas,
  selos,
  destaque,
  rodape,
  nome,
  menu,
  alinhado = false,
  idDoCartao,
  compacto = false,
  valor,
  responsavel,
}: {
  /** Com `href`, o cartão é um link (o meio-clique abre noutra aba); sem ele, um botão. */
  readonly href?: string;
  /** O clique abre aqui (o painel); com `href`, só o clique simples. */
  readonly onOpen?: () => void;
  readonly onDragStart: () => void;
  readonly onDragEnd: () => void;
  /** O cartão que acabou de nascer ou mudar de coluna: acende em `--acento-lavado` e apaga (`useRecente`). */
  readonly recente?: boolean;
  /** A foto (o `ContactAvatar` grande) ou o `RostoDeIcone`. */
  readonly rosto?: ReactNode;
  readonly titulo: ReactNode;
  readonly subtitulo?: ReactNode;
  /** O selo do ciclo de vida (`StateSeal`), à direita do título. */
  readonly selo?: ReactNode;
  /** As pílulas (o objeto, a temperatura, o Canal, as Tags, os alertas), livres: quebram linha. */
  readonly pilulas?: ReactNode;
  /** As pílulas numa linha só, com "+N" para as que não cabem (U-216). Com `selos`, `pilulas` não se desenha. */
  readonly selos?: readonly SeloDoCartao[];
  readonly destaque?: DestaqueDoCartao;
  readonly rodape?: readonly [CampoDoCartao, CampoDoCartao];
  /** O nome curto do cartão (o título e o código): o resto vira a descrição (U-049). Sem ele, o nome é o cartão inteiro. */
  readonly nome?: string;
  /** O ⋯ do cartão (um `ActionMenu`), irmão do botão, no canto: o caminho do teclado para o que o arraste faz. */
  readonly menu?: ReactNode;
  /** A mesma altura para todo cartão do quadro: duas linhas de título, a do subtítulo e a dos selos reservadas. */
  readonly alinhado?: boolean;
  /** O id do que o cartão mostra (`data-cartao`): o quadro acha o cartão por ele para devolver o foco. */
  readonly idDoCartao?: string;
  /**
   * Terceira passada · P3-5 (U-034) — o cartão COMPACTO: o título em até duas linhas na letra de nome de registro, o
   * `rosto` só se vier (o cartão de Tarefa o passa pequeno, e só quando o Tipo não é o padrão da Lista), o subtítulo e
   * uma linha de metadados: `valor`, os `selos` (o prazo à frente) e o `responsavel` no fim. O `destaque` e o `rodape`
   * não se desenham nele.
   */
  readonly compacto?: boolean;
  /** No compacto: o valor que abre a linha de metadados (o da conta). */
  readonly valor?: ReactNode;
  /** No compacto: o avatar do Responsável, no fim da linha de metadados. */
  readonly responsavel?: ReactNode;
}) {
  const ids = useId();
  const idDo = (parte: string) => `${ids}-${parte}`;
  // No compacto, a linha de metadados é uma só: o valor, os selos e o Responsável.
  const temMetadados = compacto ? Boolean(valor) || Boolean(selos?.length) || Boolean(responsavel) : Boolean(selos?.length) || Boolean(pilulas);
  // A descrição é o que o nome curto deixou de fora, na ordem da leitura.
  const descricao = nome
    ? [
        subtitulo ? idDo("subtitulo") : null,
        selo ? idDo("selo") : null,
        temMetadados ? idDo("selos") : null,
        destaque && !compacto ? idDo("destaque") : null,
        rodape && !compacto ? idDo("rodape") : null,
      ]
        .filter((id): id is string => id !== null)
        .join(" ") || undefined
    : undefined;
  const conteudoCompacto = (
    <>
      {/* U-034 — o que a coisa é (o título e o subtítulo) e, numa linha, o que importa dela. */}
      <span className="flex items-start gap-2">
        {rosto}
        <span className="min-w-0 flex-1">
          <span data-titulo-do-cartao="" className="app-md block" style={{ color: "var(--texto)", ...(alinhado ? { minHeight: "calc(2 * var(--app-md-lh))" } : {}) }}>
            {titulo}
          </span>
          {subtitulo ? (
            <span id={idDo("subtitulo")} className="app-sm block truncate" style={{ color: "var(--texto-3)" }}>
              {subtitulo}
            </span>
          ) : alinhado ? (
            <span aria-hidden="true" className="app-sm block" style={{ minHeight: "var(--app-sm-lh)" }} />
          ) : null}
        </span>
        {selo ? (
          <span id={idDo("selo")} className="contents">
            {selo}
          </span>
        ) : null}
        {/* O canto do ⋯: o título corta antes dele. */}
        {menu ? <span aria-hidden="true" className="block shrink-0" style={{ width: "var(--controle-h-sm)", height: "var(--controle-h-sm)" }} /> : null}
      </span>
      {temMetadados || alinhado ? (
        // A linha reserva a MAIOR das duas alturas: a da pílula e a do avatar do Responsável (`ActorAvatar`, que mede
        // `--avatar-sm`, sempre um pouco mais alto que a pílula). Só com a pílula, o cartão com Responsável ficava 2 px
        // (4 px a partir de 1760) mais alto que o cartão sem ninguém, na mesma coluna (U-216).
        <span
          id={idDo("selos")}
          data-metadados-do-cartao=""
          className="mt-2 flex min-w-0 items-center gap-2"
          style={alinhado ? { minHeight: "max(var(--pilula-h), var(--avatar-sm))" } : undefined}
        >
          {valor ? (
            <span className="app-md app-numero shrink-0" style={{ color: "var(--texto)" }}>
              {valor}
              {selos?.length || responsavel ? <span className="sr-only">, </span> : null}
            </span>
          ) : null}
          {selos?.length ? <SelosEmLinha selos={selos} reservar={false} className="min-w-0 flex-1" /> : <span aria-hidden="true" className="flex-1" />}
          {responsavel ? (
            <span className="flex shrink-0 items-center gap-1">
              {/* A vírgula antes do Responsável é do leitor de tela, como a dos selos. */}
              {selos?.length ? <span className="sr-only">, </span> : null}
              {responsavel}
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );
  const conteudo = compacto ? conteudoCompacto : (
    <>
      {/*
        O rosto primeiro, depois o que a coisa é, depois o que importa, depois
        com quem. Cada bloco é separado por linha porque são perguntas
        diferentes.
      */}
      <span className="flex items-start gap-2.5">
        {rosto}
        <span className="min-w-0 flex-1">
          <span className="ed-subtitulo block truncate" style={alinhado ? { minHeight: "calc(2 * var(--ed-subtitulo-lh))" } : undefined}>
            {titulo}
          </span>
          {subtitulo ? (
            <span id={idDo("subtitulo")} className="app-base block truncate" style={{ color: "var(--texto-3)" }}>
              {subtitulo}
            </span>
          ) : alinhado ? (
            <span aria-hidden="true" className="app-base block" style={{ minHeight: "var(--app-base-lh)" }} />
          ) : null}
        </span>
        {selo ? (
          <span id={idDo("selo")} className="contents">
            {selo}
          </span>
        ) : null}
        {/* O canto do ⋯: o título corta antes dele. */}
        {menu ? <span aria-hidden="true" className="block shrink-0" style={{ width: "var(--controle-h-sm)", height: "var(--controle-h-sm)" }} /> : null}
      </span>

      {selos ? (
        <SelosEmLinha selos={selos} id={idDo("selos")} reservar={alinhado} />
      ) : pilulas ? (
        <span id={idDo("selos")} className="mt-3 flex flex-wrap items-center gap-2">
          {pilulas}
        </span>
      ) : null}

      {destaque ? (
        <span id={idDo("destaque")} className="mt-3 flex items-center gap-2.5 pt-3" style={{ borderTop: "1px solid var(--linha)" }}>
          <span
            aria-hidden="true"
            className="grid shrink-0 place-items-center rounded-[var(--r-controle)]"
            style={{
              width: "var(--controle-h-sm)",
              height: "var(--controle-h-sm)",
              background: "var(--superficie-2)",
              color: destaque.cor ?? "var(--acento)",
            }}
          >
            <Icone de={destaque.icone} tamanho="sm" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="app-meta block">{destaque.rotulo}</span>
            <span className="app-md app-numero flex min-w-0 items-baseline gap-1.5" style={{ color: destaque.vazio ? "var(--texto-3)" : "var(--texto)" }}>
              <ValorQueCorta valor={destaque.valor} className="min-w-0" />
              {destaque.complemento ? (
                <span className="shrink-0" style={{ fontWeight: 400, color: "var(--texto-3)" }}>
                  {destaque.complemento}
                </span>
              ) : null}
            </span>
          </span>
        </span>
      ) : null}

      {rodape ? (
        <span id={idDo("rodape")} className="mt-3 grid grid-cols-2 gap-2 pt-3" style={{ borderTop: "1px solid var(--linha)" }}>
          {rodape.map((campo, i) => (
            <span key={campo.rotulo} className={i === 0 ? "min-w-0" : "min-w-0 pl-2"} style={i === 0 ? undefined : { borderLeft: "1px solid var(--linha)" }}>
              <span className="app-meta flex items-center gap-1.5">
                <Icone de={campo.icone} tamanho="xs" />
                {campo.rotulo}
              </span>
              <span className="mt-1 flex min-w-0 items-center gap-1.5">
                {campo.avatar}
                <ValorQueCorta valor={campo.valor} className="app-base min-w-0" style={{ color: campo.vazio ? "var(--texto-3)" : "var(--texto)" }} />
              </span>
            </span>
          ))}
        </span>
      ) : null}
    </>
  );

  // `card-negocio`, não `item-solto`: o arraste briga com o lift do hover.
  const classe = "card-negocio block w-full cursor-grab p-3 text-left active:cursor-grabbing";
  const nomeado = {
    ...(nome ? { "aria-label": nome, ...(descricao ? { "aria-describedby": descricao } : {}) } : {}),
    ...(idDoCartao ? { "data-cartao": idDoCartao } : {}),
  };
  const cartao = href ? (
    <Link
      href={href}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      {...(onOpen
        ? {
            onClick: (event: React.MouseEvent) => {
              if (event.metaKey || event.ctrlKey || event.button !== 0) return;
              event.preventDefault();
              onOpen();
            },
          }
        : {})}
      {...nomeado}
      className={classe}
      data-recente={recente ? "true" : undefined}
    >
      {conteudo}
    </Link>
  ) : (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onOpen}
      {...nomeado}
      className={classe}
      data-recente={recente ? "true" : undefined}
    >
      {conteudo}
    </button>
  );
  if (!menu) return cartao;
  // O ⋯ mora FORA do botão (um botão dentro de outro não é HTML válido), sobre o canto que o título reservou.
  return (
    <div className="relative">
      {cartao}
      <div className="absolute right-2 top-2 z-10">{menu}</div>
    </div>
  );
}
