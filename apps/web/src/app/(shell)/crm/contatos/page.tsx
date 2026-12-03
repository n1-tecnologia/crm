"use client";

/**
 * T13 — Contatos, lidos e gravados pela api (D-04).
 *
 * A lista vem de `GET /contatos` por `useContatos` (SWR + `chamarCrm` com
 * `Authorization: Bearer`), não mais do store em memória do modelo antigo.
 * Abas Ativos / Arquivados / Lixeira (estado em `?estado=`, D-06), busca com
 * espera de 300 ms e "Mostrar mais" de 50 em 50 contra o servidor.
 *
 * Na Lixeira cada linha traz Restaurar e, no ⋯, Excluir permanentemente; nos
 * Arquivados, Restaurar. O diálogo da exclusão mora na página, FORA da tabela
 * (`useExclusaoNaLista`, Lei 2), e confere antes o que impede (`ConferenciaDoContato`).
 * As recusas da api (D-09 etc.) aparecem por `MensagemDeRecusa`, com os links do
 * que bloqueia, num aviso que flutua sobre a lista (`AvisosFlutuantes`).
 *
 * Sem a coluna Estado (crm-39, crm-50): o estado já é a aba, e a coluna vinha
 * vazia em Ativos. O Telefone aparece a partir de `@3xl` do contêiner da lista
 * (o `RecordList` agora é `@container`; antes a coluna nunca aparecia).
 *
 * Saíram desta tela, de propósito:
 *   - o painel de Suspeitas de Duplicidade e a mesclagem (D-02): derivam do
 *     modelo antigo e voltam quando a mesclagem for reescrita sobre a 007;
 *   - o botão "Importar Contatos" (D-15): grava no modelo antigo;
 *   - o `CreateRecordDialog` antigo: a criação nova é o `DialogoNovoContato`.
 *
 * Segunda passada (U-122, U-123): cada aba diz o total dela (Ativos · Arquivados · Lixeira, por
 * `limite=1`) e o cabeçalho diz o recorte ("3 Contatos", "0 na Lixeira", "0 de 3 na busca"); a Lixeira vazia
 * tem a frase única do CRM; a busca sem resultado tem "Limpar a busca", e a aba vazia não mostra a busca.
 *
 * Nota de paginação: o `RecordList` do sistema fatia a tabela em 25 linhas com
 * o próprio "Mostrar mais"; o daqui, abaixo dele, busca as próximas 50 no
 * servidor e só aparece enquanto houver mais Contatos do que os carregados.
 */

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ESTADOS_CRM, LIMITES_CRM, type EstadoCrm } from "@n1/dominio/crm/comum";
import { nomeDeExibicaoDoContato } from "@n1/dominio/crm/contatos";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { excluirContatoPermanentemente, restaurarContato, useContatos } from "@/dados/crm/contatos";
import { useNomeDoMembro, usePodeNoCrm } from "@/dados/crm/sessao";
import {
  AbasDeEstado,
  AcoesDaLinhaDaLixeira,
  contagemDoRecorte,
  focarAbaAtiva,
  FRASE_DA_LIXEIRA_DO_CRM,
  MensagemDeRecusa,
  SemValorNaCelula,
  useExclusaoNaLista,
} from "@/features/crm/ciclo-de-vida";
import { ConferenciaDoContato, FRASE_DO_CONTATO_QUE_ABSORVEU, useSobreviventesDaMesclagem } from "@/features/crm/conferencia-de-exclusao";
import { comoErroDeApi, DialogoNovoContato } from "@/features/crm/formulario-de-contato";
import { useCreateRecordDialog } from "@/features/crm/create-record-dialog";
import { consumirChegada, lerChegada } from "@/features/shell/recente";
import { AvisosFlutuantes, BarraDeFiltros, Button, CorpoDeTela, EmptyState, EsqueletoDeLinhas, Icone, PageHeader, Toast } from "@/features/shell/ui";
import { RecordList } from "@/features/shell/record-list";

const ESPERA_DA_BUSCA_MS = 300;

const VAZIO_POR_ESTADO: Record<EstadoCrm, { readonly titulo: string; readonly dica: string }> = {
  ativo: { titulo: "Nenhum Contato ainda.", dica: "Crie o primeiro com “Novo Contato”." },
  arquivado: {
    titulo: "Nenhum Contato arquivado.",
    dica: "Contatos arquivados saem das listas de trabalho, mas continuam consultáveis aqui.",
  },
  na_lixeira: {
    titulo: "Nenhum Contato na Lixeira.",
    dica: FRASE_DA_LIXEIRA_DO_CRM,
  },
};

function estadoDaUrl(valor: string | null): EstadoCrm {
  return (ESTADOS_CRM as readonly string[]).includes(valor ?? "") ? (valor as EstadoCrm) : "ativo";
}

export default function ContatosPage() {
  const router = useRouter();
  const pathname = usePathname();
  const parametros = useSearchParams();
  const estado = estadoDaUrl(parametros.get("estado"));
  const nomeDoMembro = useNomeDoMembro();
  const semPermissao = usePodeNoCrm("criar", "contato");
  const semPermissaoParaRestaurar = usePodeNoCrm("restaurar", "contato");
  const { creating, openCreate, closeCreate } = useCreateRecordDialog("contato");

  const [busca, setBusca] = useState("");
  const [q, setQ] = useState("");
  const [limite, setLimite] = useState<number>(LIMITES_CRM.paginaPadrao);
  // A ficha excluída de vez volta para cá com o aviso (escritor-C-14): ele viaja com a navegação.
  const [aviso, setAviso] = useState<{ readonly tom: "success" | "error"; readonly texto: string } | null>(() => {
    const chegada = lerChegada(pathname);
    return chegada ? { tom: "success", texto: chegada } : null;
  });
  const [recusa, setRecusa] = useState<ErroDeApi | null>(null);
  useEffect(() => {
    consumirChegada(pathname);
  }, [pathname]);

  // Espera de 300 ms antes de trocar a chave: digitar não dispara uma ida ao servidor por letra.
  useEffect(() => {
    const espera = setTimeout(() => {
      setQ(busca.trim());
      setLimite(LIMITES_CRM.paginaPadrao);
    }, ESPERA_DA_BUSCA_MS);
    return () => clearTimeout(espera);
  }, [busca]);

  const { data, error, isLoading, isValidating } = useContatos({ estado, q, limite });
  // U-122: o total de cada aba (sem a busca), um pedido de uma linha por aba.
  const ativos = useContatos({ estado: "ativo", limite: 1 });
  const arquivados = useContatos({ estado: "arquivado", limite: 1 });
  const naLixeira = useContatos({ estado: "na_lixeira", limite: 1 });
  const campoDaBusca = useRef<HTMLInputElement>(null);
  const abas = useRef<HTMLDivElement>(null);

  // `keepPreviousData` mostra a lista anterior enquanto a nova chega; ao trocar de aba ela é de outro estado.
  const dados = data && data.itens.every((item) => item.estado === estado) ? data : undefined;
  const itens = dados?.itens ?? [];
  const total = dados?.total ?? 0;
  const carregando = isLoading || (dados === undefined && !error) || (isValidating && itens.length === 0);
  // A aba que está à vista e sem busca conta pela própria lista (o mesmo número que a tela mostra).
  const daAba = (aba: EstadoCrm, leitura: { readonly data?: { readonly total: number } | undefined }): number | undefined =>
    aba === estado && q === "" && dados ? dados.total : leitura.data?.total;
  const contagens = { ativo: daAba("ativo", ativos), arquivado: daAba("arquivado", arquivados), na_lixeira: daAba("na_lixeira", naLixeira) };
  const totalDaAba = contagens[estado];
  // U-123: a aba vazia, sem nada digitado, não tem o que buscar.
  const semBusca = totalDaAba === 0 && busca === "";

  const limparBusca = () => {
    setBusca("");
    setQ("");
    setLimite(LIMITES_CRM.paginaPadrao);
    // Na aba vazia a barra da busca some com o próprio gesto (sem nada digitado, não há o que buscar): o foco vai à
    // aba ativa, que fica, em vez de ao campo que sai da tela e o deixaria no <body>.
    if (totalDaAba === 0) focarAbaAtiva(abas.current);
    else campoDaBusca.current?.focus();
  };

  const trocarEstado = (proximo: EstadoCrm) => {
    const seguinte = new URLSearchParams(parametros.toString());
    if (proximo === "ativo") seguinte.delete("estado");
    else seguinte.set("estado", proximo);
    setLimite(LIMITES_CRM.paginaPadrao);
    setAviso(null);
    setRecusa(null);
    router.replace(seguinte.size > 0 ? `${pathname}?${seguinte}` : pathname, { scroll: false });
  };

  const agir = async (acao: () => Promise<unknown>, sucesso: string) => {
    setRecusa(null);
    setAviso(null);
    try {
      await acao();
      setAviso({ tom: "success", texto: sucesso });
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo."));
    }
  };

  const vazio =
    q !== ""
      ? { titulo: "Nenhum Contato encontrado.", dica: `Nada corresponde a “${q}” nesta aba. Confira a grafia ou limpe a busca.` }
      : VAZIO_POR_ESTADO[estado];

  // A linha da Lixeira só pede; o diálogo é daqui, fora da tabela (Lei 2), e confere antes o que impede.
  const exclusao = useExclusaoNaLista({
    tipo: "contato",
    excluir: (id) => excluirContatoPermanentemente(id),
    aoExcluir: (alvo) => {
      setRecusa(null);
      setAviso({ tom: "success", texto: `${alvo.rotulo} excluído permanentemente.` });
    },
    conferir: (id, aoConferir) => <ConferenciaDoContato contatoId={id} acao="permanente" aoConferir={aoConferir} />,
  });
  // Terceira passada · P3-8 (U-235 d, §10): quem absorveu outro numa mesclagem tem o "Excluir permanentemente" da linha
  // desligado com a frase, antes do clique (era uma nota genérica no diálogo, igual para todo Contato).
  const sobreviventes = useSobreviventesDaMesclagem();

  const colunaDeAcoes =
    estado === "ativo"
      ? []
      : [
          {
            key: "acoes",
            label: "Ações",
            render: (item: (typeof itens)[number]) => {
              const nome = item.nomeDeExibicao;
              const restaurar = () => agir(() => restaurarContato(item.id), `${nome} restaurado.`);
              return estado === "na_lixeira" ? (
                <AcoesDaLinhaDaLixeira
                  rotulo={nome}
                  motivoSemPermissao={semPermissaoParaRestaurar}
                  motivoParaNaoExcluir={sobreviventes.has(item.id) ? FRASE_DO_CONTATO_QUE_ABSORVEU : undefined}
                  onRestaurar={() => void restaurar()}
                  onExcluirPermanentemente={() => exclusao.pedir({ id: item.id, rotulo: nome })}
                />
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void restaurar()}
                  {...(semPermissaoParaRestaurar ? { disabled: true, disabledReason: semPermissaoParaRestaurar } : {})}
                >
                  Restaurar
                </Button>
              );
            },
          },
        ];

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Contatos"
        {...(dados ? { meta: contagemDoRecorte(estado, total, { um: "Contato", varios: "Contatos" }, { termo: q, totalDaAba }) } : {})}
        actions={semPermissao === undefined ? <Button variant="primary" onClick={openCreate}>Novo Contato</Button> : undefined}
      />

      <DialogoNovoContato
        open={creating}
        onClose={closeCreate}
        onCriado={(detalhado) => {
          const nome = nomeDeExibicaoDoContato(detalhado.contato);
          closeCreate();
          setAviso({ tom: "success", texto: `${nome} criado.` });
          router.push(`/crm/contatos/${detalhado.contato.id}`);
        }}
      />

      <div ref={abas} className="contents">
        <AbasDeEstado valor={estado} onChange={trocarEstado} contagens={contagens} />
      </div>
      {semBusca ? null : (
        <BarraDeFiltros>
          <span className="relative min-w-56 flex-1">
            {/* O ícone centra por flex, como na busca da Caixa: nada de `transform` em repouso. */}
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center" style={{ color: "var(--texto-4)" }}>
              <Icone de={Search} tamanho="xs" />
            </span>
            <label htmlFor="busca-contatos" className="sr-only">
              Buscar Contato
            </label>
            <input
              ref={campoDaBusca}
              id="busca-contatos"
              type="search"
              data-atalho-busca=""
              aria-keyshortcuts="/"
              value={busca}
              onChange={(evento) => setBusca(evento.target.value)}
              placeholder="Buscar por nome, e-mail ou telefone"
              className="campo pl-9"
              style={{ height: "var(--controle-h-sm)" }}
            />
          </span>
        </BarraDeFiltros>
      )}

      {exclusao.dialogo}

      <CorpoDeTela semRespiro>
        <AvisosFlutuantes>
          {aviso ? (
            <Toast tone={aviso.tom} onDismiss={() => setAviso(null)}>
              {aviso.texto}
            </Toast>
          ) : null}
          <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        </AvisosFlutuantes>
        {error && dados === undefined ? (
          <EmptyState
            title="Não foi possível carregar os Contatos."
            hint={error instanceof ErroDeApi ? error.message : "Tente de novo em instantes."}
          />
        ) : carregando ? (
          <EsqueletoDeLinhas quantidade={6} />
        ) : (
          <>
            <RecordList
              items={itens}
              hrefOf={(item) => `/crm/contatos/${item.id}`}
              emptyTitle={vazio.titulo}
              emptyHint={vazio.dica}
              {...(q !== "" ? { aoLimparBusca: limparBusca } : {})}
              columns={[
                { key: "nome", label: "Nome de exibição", render: (item) => <span className="truncate" title={item.nomeDeExibicao}>{item.nomeDeExibicao}</span> },
                { key: "email", label: "E-mail principal", render: (item) => item.emailPrincipal ?? <SemValorNaCelula /> },
                {
                  key: "telefone",
                  label: "Telefone principal",
                  className: "hidden @3xl:table-cell",
                  render: (item) => item.telefonePrincipal ?? <SemValorNaCelula />,
                },
                { key: "proprietario", label: "Proprietário", render: (item) => nomeDoMembro(item.proprietarioId) },
                ...colunaDeAcoes,
              ]}
            />
            {itens.length < total ? (
              <div className="flex justify-center px-1 pt-2">
                <Button variant="ghost" size="sm" onClick={() => setLimite((atual) => atual + LIMITES_CRM.paginaPadrao)}>
                  Mostrar mais
                </Button>
              </div>
            ) : null}
          </>
        )}
      </CorpoDeTela>
    </div>
  );
}
