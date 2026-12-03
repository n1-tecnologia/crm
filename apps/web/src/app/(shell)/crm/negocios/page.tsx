"use client";

/**
 * T17 — Negócios, lidos e gravados pela api (D-04, D-05). O quadro é a leitura
 * padrão: uma coluna por Etapa do Funil escolhido, em `ordem`
 * (`QuadroDoFunil`, `features/crm/quadro-do-funil.tsx`).
 *
 * B58 continua valendo — toda Etapa é de progressão, então `ganho` e `perdido`
 * NÃO são colunas: são uma situação que o Negócio carrega na última Etapa, e
 * os encerrados aparecem na faixa própria abaixo do quadro.
 *
 * Esta tela é o quadro das ETAPAS DO FUNIL. O quadro de Status das Listas
 * conversacionais (Tarefas-espelho) é outro arquivo,
 * `features/estrutura/quadro-conversacional.tsx`, e não muda aqui (D-15).
 *
 * "Meus negócios" (F14-D-06) é o botão "Meus" deste quadro: `?meus=1` na URL
 * (sobrevive a recarregar e entra no histórico) pede a lista com
 * `proprietarioId` = Membro da sessão. Não existe mais rota nem árvore de
 * "Meus negócios"; o atalho do menu do CRM leva a `/crm/negocios?meus=1`.
 * Ligado, o botão ganha a marca e o fundo, e uma faixa diz que a lista está
 * filtrada, com "Mostrar todos" (crm-47: desligado parecia ligado, e o quadro
 * filtrado não dizia o filtro).
 *
 * O cabeçalho soma só os abertos: o valor declarado e o ponderado pela
 * probabilidade efetiva (`totaisDoQuadro`). A lista do quadro é lida aqui e no
 * `QuadroDoFunil` com a MESMA chave de SWR — uma ida à api, não duas. Os Funis
 * do `Select` são os ativos; o quadro abre no Funil de `?funil=` e, sem ele, no
 * último que o Membro escolheu neste navegador (U-258) ou, sem lembrança, no
 * Funil padrão do Espaço (D-13). O Funil escolhido vai para a URL (escritor-C-11:
 * sair e voltar caía sempre no padrão), e a ficha do Negócio volta a ele.
 *
 * "Novo Negócio" abre o `DialogoNovoNegocio` por `?criar=negocio` e, ao criar,
 * leva à ficha do Negócio; o "+" de uma coluna leva também `?etapa=`, e o
 * Negócio nasce nela (crm-46).
 *
 * Ativos, Arquivados e Lixeira (`?estado=`, escritor-C-15): o quadro é dos
 * ativos; arquivados e na Lixeira são uma lista do Funil, com Restaurar e, na
 * Lixeira, Excluir permanentemente no ⋯ (o diálogo mora aqui, fora da tabela,
 * Lei 2). Antes, um Negócio excluído por engano só se achava em Configurações.
 * A lista diz o total no cabeçalho e tem "Mostrar mais" contra o servidor (de
 * 50 em 50, §15); entre uma aba e outra mostra o esqueleto, nunca a lista do
 * filtro anterior; o título corta com reticências; na Lixeira, sem Situação.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Briefcase, Check } from "lucide-react";
import { ESTADOS_CRM, LIMITES_CRM, type EstadoCrm, type SituacaoNegocio } from "@n1/dominio/crm/comum";
import type { NegocioResumo } from "@n1/dominio/crm/negocios";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { useFunis } from "@/dados/crm/funis";
import { excluirNegocioPermanentemente, restaurarNegocio, useNegocios } from "@/dados/crm/negocios";
import { useNomeDoMembro, usePodeNoCrm } from "@/dados/crm/sessao";
import { useSession } from "@/dados/store";
import { AbasDeEstado, AcoesDaLinhaDaLixeira, FRASE_DA_LIXEIRA_DO_CRM, MensagemDeRecusa, SemValorNaCelula, useExclusaoNaLista } from "@/features/crm/ciclo-de-vida";
import { CREATE_PARAM, useCreateRecordDialog } from "@/features/crm/create-record-dialog";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { DialogoNovoNegocio, FUNIS_ATIVOS } from "@/features/crm/formulario-de-negocio";
import { negociosDoFunil, QuadroDoFunil, totaisDoQuadro, useNegociosDoQuadro } from "@/features/crm/quadro-do-funil";
import { consumirChegada, lerChegada, marcarChegada } from "@/features/shell/recente";
import { RecordList } from "@/features/shell/record-list";
import { AvisosFlutuantes, Button, CorpoDeTela, EmptyState, EsqueletoDeLinhas, Icone, PageHeader, Pilula, Select, TextoTruncado, Toast } from "@/features/shell/ui";
import type { Formatters } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";

/** Os totais do cabeçalho são somados em BRL, a moeda padrão dos Negócios. */
const MOEDA_DOS_TOTAIS = "BRL";

/** O parâmetro de URL do filtro "Meus" (F14-D-06). */
const PARAMETRO_MEUS = "meus";
/** O Funil escolhido no quadro (escritor-C-11). */
const PARAMETRO_FUNIL = "funil";
/** A Etapa da coluna cujo "+" abriu o Novo Negócio (crm-46). */
const PARAMETRO_ETAPA = "etapa";

/**
 * O último Funil que o Membro escolheu (U-258): quem entra em Negócios sem `?funil=` (pelo menu, pela barra) cai
 * nele, não no padrão. É conveniência de quem olha, por isso mora no `localStorage` deste navegador, por Membro, e
 * toda leitura e escrita passa por try/catch: sem armazenamento (janela privada, dados bloqueados) vale o padrão.
 * Um Funil lembrado que saiu do ativo não é escolhido.
 */
const chaveDoFunilLembrado = (memberId: string): string => `n1:crm:funil-do-quadro:${memberId}`;

function lerFunilLembrado(memberId: string): string | null {
  try {
    return window.localStorage.getItem(chaveDoFunilLembrado(memberId));
  } catch {
    return null;
  }
}

function lembrarFunil(memberId: string, funilId: string): void {
  try {
    window.localStorage.setItem(chaveDoFunilLembrado(memberId), funilId);
  } catch {
    // Sem armazenamento, a escolha vale só pelo endereço.
  }
}

/** Ninguém de fora muda a lembrança enquanto a tela está aberta: a escolha também vai ao endereço, que manda. */
const semAssinatura = () => () => undefined;

const PILULA_DA_SITUACAO: Record<SituacaoNegocio, { readonly rotulo: string; readonly cor: string }> = {
  aberto: { rotulo: "Aberto", cor: "var(--cor-neg-aberto)" },
  ganho: { rotulo: "Ganho", cor: "var(--cor-neg-ganho)" },
  perdido: { rotulo: "Perdido", cor: "var(--cor-neg-perdido)" },
};

const VAZIO_POR_ESTADO: Record<Exclude<EstadoCrm, "ativo">, { readonly titulo: string; readonly dica: string }> = {
  arquivado: { titulo: "Nenhum Negócio arquivado neste Funil.", dica: "Negócios arquivados saem do quadro, mas continuam consultáveis aqui." },
  na_lixeira: { titulo: "Nenhum Negócio na Lixeira neste Funil.", dica: FRASE_DA_LIXEIRA_DO_CRM },
};

function estadoDaUrl(valor: string | null): EstadoCrm {
  return (ESTADOS_CRM as readonly string[]).includes(valor ?? "") ? (valor as EstadoCrm) : "ativo";
}

/** O total da aba no cabeçalho: "3 arquivados", "1 arquivado", "1.234 na Lixeira" (o milhar do Locale, U-064). */
function contagemDoEstado(estado: Exclude<EstadoCrm, "ativo">, total: number, fmt: Formatters): string {
  if (estado === "na_lixeira") return `${fmt.number(total)} na Lixeira`;
  return fmt.contagem(total, "arquivado", "arquivados");
}

/** A leitura da lista de Arquivados ou da Lixeira, do jeito que a página a entrega à `ListaDoEstado`. */
interface LeituraDoEstado {
  /** Os dados SÓ quando são do filtro pedido (aba, Funil e "Meus"); `undefined` enquanto não são. */
  readonly dados: { readonly itens: readonly NegocioResumo[]; readonly total: number } | undefined;
  readonly carregando: boolean;
  readonly erro: Error | undefined;
}

/**
 * Arquivados e Lixeira de um Funil: uma lista, com Restaurar e (na Lixeira)
 * Excluir permanentemente. A leitura é da página (o total vai ao cabeçalho);
 * aqui o "Mostrar mais" pede as próximas contra o servidor enquanto houver mais
 * do que as carregadas (PADRÕES §15: nenhuma lista corta linhas em silêncio).
 */
function ListaDoEstado({
  estado,
  leitura,
  aoMostrarMais,
  avisar,
  recusar,
}: {
  readonly estado: Exclude<EstadoCrm, "ativo">;
  readonly leitura: LeituraDoEstado;
  readonly aoMostrarMais: () => void;
  readonly avisar: (texto: string) => void;
  readonly recusar: (erro: ErroDeApi) => void;
}) {
  const fmt = useFormat();
  const nomeDoMembro = useNomeDoMembro();
  const semRestaurar = usePodeNoCrm("restaurar", "negocio");
  const exclusao = useExclusaoNaLista({
    tipo: "negocio",
    excluir: (id) => excluirNegocioPermanentemente(id),
    aoExcluir: (alvo) => avisar(`${alvo.rotulo} excluído permanentemente.`),
  });

  const restaurar = async (negocio: NegocioResumo) => {
    try {
      await restaurarNegocio(negocio.id);
      avisar(`${negocio.titulo} restaurado.`);
    } catch (falha) {
      recusar(comoErroDeApi(falha, "Não foi possível restaurar o Negócio. Tente de novo."));
    }
  };

  if (leitura.erro && leitura.dados === undefined) {
    return <EmptyState title="Não foi possível carregar os Negócios." hint={comoErroDeApi(leitura.erro, "Tente de novo em instantes.").message} />;
  }
  // Entre uma aba e outra (ou um Funil e outro) a lista é a de antes: o esqueleto, não o vazio falso nem a lista errada.
  if (leitura.carregando || leitura.dados === undefined) return <EsqueletoDeLinhas quantidade={6} />;
  const { itens, total } = leitura.dados;

  return (
    <>
      {exclusao.dialogo}
      <RecordList
        items={itens}
        hrefOf={(negocio) => `/crm/negocios/${negocio.id}`}
        emptyTitle={VAZIO_POR_ESTADO[estado].titulo}
        emptyHint={VAZIO_POR_ESTADO[estado].dica}
        columns={[
          // O título ocupa o que sobra e corta com reticências (o `title` só quando corta); as outras colunas não
          // quebram. Sem a largura, o título longo alargava a tabela e a tela rolava de lado.
          { key: "titulo", label: "Título", className: "w-full max-w-0", render: (negocio) => <TextoTruncado>{negocio.titulo}</TextoTruncado> },
          // Na Lixeira não há Situação: "na Lixeira" e "Aberto" juntos se contradiziam (escritor-C-15, como na ficha).
          ...(estado === "na_lixeira"
            ? []
            : [
                {
                  key: "situacao",
                  label: "Situação",
                  className: "whitespace-nowrap",
                  render: (negocio: NegocioResumo) => (
                    <Pilula cor={PILULA_DA_SITUACAO[negocio.situacao].cor}>{PILULA_DA_SITUACAO[negocio.situacao].rotulo}</Pilula>
                  ),
                },
              ]),
          {
            key: "cliente",
            label: "Cliente",
            className: "hidden whitespace-nowrap @3xl:table-cell",
            render: (negocio) => (negocio.empresa ?? negocio.contato)?.nome ?? <SemValorNaCelula />,
          },
          {
            key: "valor",
            label: "Valor",
            className: "whitespace-nowrap",
            render: (negocio) => (negocio.valor === null ? <SemValorNaCelula /> : fmt.money({ amount: Number(negocio.valor), currency: negocio.moeda })),
          },
          {
            key: "proprietario",
            label: "Proprietário",
            className: "hidden whitespace-nowrap @4xl:table-cell",
            render: (negocio) => nomeDoMembro(negocio.proprietarioId),
          },
          {
            key: "acoes",
            label: "Ações",
            className: "whitespace-nowrap",
            render: (negocio) =>
              estado === "na_lixeira" ? (
                <AcoesDaLinhaDaLixeira
                  rotulo={negocio.titulo}
                  motivoSemPermissao={semRestaurar}
                  onRestaurar={() => void restaurar(negocio)}
                  onExcluirPermanentemente={() => exclusao.pedir({ id: negocio.id, rotulo: negocio.titulo })}
                />
              ) : (
                <Button size="sm" variant="ghost" onClick={() => void restaurar(negocio)} {...(semRestaurar ? { disabled: true, disabledReason: semRestaurar } : {})}>
                  Restaurar
                </Button>
              ),
          },
        ]}
      />
      {itens.length < total ? (
        <div className="flex justify-center px-1 pt-2">
          <Button variant="ghost" size="sm" onClick={aoMostrarMais}>
            Mostrar mais
          </Button>
        </div>
      ) : null}
    </>
  );
}

export default function NegociosPage() {
  const router = useRouter();
  const pathname = usePathname();
  const busca = useSearchParams();
  const { memberId } = useSession();
  const fmt = useFormat();
  const funis = useFunis(FUNIS_ATIVOS);
  const { creating } = useCreateRecordDialog("negocio");
  const semCriar = usePodeNoCrm("criar", "negocio");
  const estado = estadoDaUrl(busca.get("estado"));
  // A ficha excluída de vez volta para cá com o aviso (escritor-C-14): ele viaja com a navegação.
  const [aviso, setAviso] = useState<string | null>(() => lerChegada(pathname));
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  useEffect(() => {
    consumirChegada(pathname);
  }, [pathname]);

  // `keepPreviousData`: só os Funis ativos entram, venha a lista de onde vier.
  const ativos = (funis.data?.itens ?? []).filter((item) => item.funil.estado === "ativo").map((item) => item.funil);
  // U-258: sem `?funil=`, o último que o Membro escolheu (no servidor não há armazenamento: o desenho é o do padrão).
  const lembrado = useSyncExternalStore(semAssinatura, () => lerFunilLembrado(memberId), () => null);
  const escolhido = busca.get(PARAMETRO_FUNIL) ?? lembrado ?? "";
  const funil = ativos.find((item) => item.id === escolhido) ?? ativos.find((item) => item.padrao) ?? ativos[0];
  // "Meus": a MESMA chave de SWR na página (totais) e no quadro (cartões), com e sem o filtro.
  const meus = busca.get(PARAMETRO_MEUS) === "1";
  const proprietarioId = meus ? memberId : undefined;
  const lista = useNegociosDoQuadro(estado === "ativo" ? funil?.id : undefined, proprietarioId);
  const totais = totaisDoQuadro(funil ? negociosDoFunil(lista.data?.itens, funil.id) : []);

  // Arquivados e Lixeira: a página lê (o total vai ao cabeçalho) e pagina contra o servidor. O limite volta a 50
  // sozinho quando a aba, o Funil ou o "Meus" mudam: ele vale só para o filtro em que a pessoa pediu mais.
  const filtroDoEstado = `${estado}|${funil?.id ?? ""}|${proprietarioId ?? ""}`;
  const [paginaDoEstado, setPaginaDoEstado] = useState<{ readonly filtro: string; readonly limite: number }>({
    filtro: "",
    limite: LIMITES_CRM.paginaPadrao,
  });
  const limiteDoEstado = paginaDoEstado.filtro === filtroDoEstado ? paginaDoEstado.limite : LIMITES_CRM.paginaPadrao;
  const listaDoEstado = useNegocios(
    {
      estado,
      limite: limiteDoEstado,
      ...(funil ? { funilId: funil.id } : {}),
      ...(proprietarioId !== undefined ? { proprietarioId } : {}),
    },
    { pausado: estado === "ativo" || funil === undefined },
  );
  // `keepPreviousData`: com a chave nova ainda sem resposta (`isLoading`), os dados são os da chave ANTERIOR. Se a
  // anterior era deste mesmo filtro (o "Mostrar mais"), a lista fica e cresce; se era de outra aba, outro Funil ou
  // outro "Meus", é esqueleto, nunca o vazio falso ("Nenhum Negócio na Lixeira") nem a lista de outro filtro.
  const [filtroDosDados, setFiltroDosDados] = useState<string | null>(null);
  const dadosDaChave = listaDoEstado.data !== undefined && !listaDoEstado.isLoading;
  if (dadosDaChave && filtroDosDados !== filtroDoEstado) setFiltroDosDados(filtroDoEstado);
  const dadosDoEstado =
    listaDoEstado.data !== undefined &&
    (dadosDaChave || filtroDosDados === filtroDoEstado) &&
    listaDoEstado.data.itens.every(
      (negocio) => negocio.estado === estado && negocio.funilId === funil?.id && (proprietarioId === undefined || negocio.proprietarioId === proprietarioId),
    )
      ? listaDoEstado.data
      : undefined;
  const leituraDoEstado: LeituraDoEstado = {
    dados: dadosDoEstado,
    carregando: dadosDoEstado === undefined && !listaDoEstado.error,
    erro: listaDoEstado.error,
  };
  const mostrarMaisDoEstado = () => setPaginaDoEstado({ filtro: filtroDoEstado, limite: limiteDoEstado + LIMITES_CRM.paginaPadrao });

  /** Troca parâmetros da URL preservando os outros (a tela vive nela). */
  const trocarParametros = (mudancas: Readonly<Record<string, string | null>>) => {
    const proximo = new URLSearchParams(busca.toString());
    for (const [chave, valor] of Object.entries(mudancas)) {
      if (valor === null) proximo.delete(chave);
      else proximo.set(chave, valor);
    }
    router.replace(proximo.size > 0 ? `${pathname}?${proximo}` : pathname, { scroll: false });
  };

  /** Ligar põe `?meus=1`; desligar tira só ele, preservando os outros parâmetros da tela. */
  const alternarMeus = () => trocarParametros({ [PARAMETRO_MEUS]: meus ? null : "1" });
  /*
    Terceira passada · P3-3 (r2-crm-2-03): o "Mostrar todos" da faixa some no mesmo gesto que desliga o filtro (a faixa
    desmonta com ele focado e o foco caía no `<body>`). O foco vai ao botão Meus do cabeçalho, que fica, desligado.
  */
  const botaoMeus = useRef<HTMLButtonElement>(null);
  const mostrarTodos = () => {
    alternarMeus();
    botaoMeus.current?.focus();
  };

  /** "Novo Negócio" (sem Etapa) ou o "+" de uma coluna (com a Etapa dela). */
  const abrirNovo = (etapaId?: string) => trocarParametros({ [CREATE_PARAM]: "negocio", [PARAMETRO_ETAPA]: etapaId ?? null });
  const fecharNovo = () => trocarParametros({ [CREATE_PARAM]: null, [PARAMETRO_ETAPA]: null });

  const avisar = (texto: string) => {
    setRecusa(null);
    setAviso(texto);
  };

  const faixaDosMeus = meus ? (
    <p className="app-meta mb-3 flex flex-wrap items-center gap-2">
      <Icone de={Check} tamanho="xs" />
      Mostrando só os Negócios em que você é o Proprietário.
      <Button variant="link" size="sm" onClick={mostrarTodos}>
        Mostrar todos
      </Button>
    </p>
  ) : null;

  const corpo = () => {
    if (funis.data === undefined) {
      if (funis.error) {
        return (
          <EmptyState
            title="Não foi possível carregar os Funis."
            hint={funis.error instanceof ErroDeApi ? funis.error.message : "Tente de novo em instantes."}
          />
        );
      }
      return <EsqueletoDeLinhas quantidade={6} />;
    }
    if (!funil) {
      return (
        <EmptyState
          title="Nenhum Funil ativo."
          hint="Um Negócio existe sempre dentro de um Funil e de uma Etapa: crie um Funil primeiro."
          action={
            <Link href="/crm/funis" className="btn btn-contorno btn-sm">
              Ir para Funis
            </Link>
          }
        />
      );
    }
    if (estado !== "ativo") {
      return (
        <>
          <AvisosFlutuantes>
            {aviso ? (
              <Toast tone="success" onDismiss={() => setAviso(null)}>
                {aviso}
              </Toast>
            ) : null}
            <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
          </AvisosFlutuantes>
          {faixaDosMeus}
          <ListaDoEstado estado={estado} leitura={leituraDoEstado} aoMostrarMais={mostrarMaisDoEstado} avisar={avisar} recusar={setRecusa} />
        </>
      );
    }
    return (
      <>
        {faixaDosMeus}
        <QuadroDoFunil funilId={funil.id} onNovo={abrirNovo} {...(proprietarioId !== undefined ? { proprietarioId } : {})} />
      </>
    );
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Negócios"
        icon={<Icone de={Briefcase} tamanho="sm" />}
        meta={
          estado === "ativo"
            ? fmt.contagem(totais.abertos, "aberto", "abertos")
            : dadosDoEstado
              ? contagemDoEstado(estado, dadosDoEstado.total, fmt)
              : undefined
        }
        details={
          funil && estado === "ativo" ? (
            <>
              <span className="app-meta app-numero">{fmt.money({ amount: totais.declarado, currency: MOEDA_DOS_TOTAIS })} em valor declarado</span>
              <span className="app-meta app-numero">
                {fmt.money({ amount: totais.ponderado, currency: MOEDA_DOS_TOTAIS })} ponderado pela probabilidade
              </span>
            </>
          ) : undefined
        }
        actions={
          <>
            {funil ? (
              // Desligado é um botão neutro; ligado, a marca e o fundo no acento (crm-47: o contorno roxo lia como ligado).
              <button
                ref={botaoMeus}
                type="button"
                onClick={alternarMeus}
                aria-pressed={meus}
                title={meus ? "Mostrar os Negócios de todos" : "Mostrar só os Negócios em que você é o Proprietário"}
                className="btn btn-fantasma btn-sm"
                style={meus ? { background: "var(--acento-lavado)", color: "var(--texto)", borderColor: "var(--linha-acento)" } : undefined}
              >
                {meus ? <Icone de={Check} tamanho="xs" /> : null}
                Meus
              </button>
            ) : null}
            {funil ? (
              <span className="flex items-center gap-2">
                <label htmlFor="funil-do-quadro" className="app-sm shrink-0" style={{ color: "var(--texto-3)" }}>
                  Funil
                </label>
                <span className="w-48">
                  <Select
                    id="funil-do-quadro"
                    value={funil.id}
                    onChange={(id) => {
                      lembrarFunil(memberId, id);
                      trocarParametros({ [PARAMETRO_FUNIL]: id });
                    }}
                    options={ativos.map((item) => ({ value: item.id, label: item.nome, ...(item.padrao ? { detail: "padrão" } : {}) }))}
                  />
                </span>
              </span>
            ) : null}
            {semCriar === undefined ? (
              <Button variant="primary" onClick={() => abrirNovo()}>
                Novo Negócio
              </Button>
            ) : null}
          </>
        }
      />

      <DialogoNovoNegocio
        open={creating}
        onClose={fecharNovo}
        onCriado={(detalhado) => {
          fecharNovo();
          const href = `/crm/negocios/${detalhado.negocio.id}`;
          // O aviso viaja com a navegação: a ficha que abre o acende (UI-SPEC: Toast + ir para a ficha).
          marcarChegada(href, "Negócio criado.");
          router.push(href);
        }}
        {...(funil
          ? { valorInicial: { funilId: funil.id, ...(busca.get(PARAMETRO_ETAPA) ? { etapaId: busca.get(PARAMETRO_ETAPA) as string } : {}) } }
          : {})}
      />

      {funil ? (
        <AbasDeEstado
          valor={estado}
          onChange={(proximo) => {
            setAviso(null);
            setRecusa(null);
            trocarParametros({ estado: proximo === "ativo" ? null : proximo });
          }}
        />
      ) : null}

      <CorpoDeTela>{corpo()}</CorpoDeTela>
    </div>
  );
}
