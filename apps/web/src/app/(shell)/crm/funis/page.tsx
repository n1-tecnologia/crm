"use client";

/**
 * Funis, lidos e gravados pela api (D-04).
 *
 * A lista vem de `GET /funis` por `useFunis` (SWR + `chamarCrm` com
 * `Authorization: Bearer`), não mais do store em memória do modelo antigo.
 * Abas Ativos / Arquivados / Lixeira (estado em `?estado=`, D-06), o Funil
 * padrão marcado com a Pílula "Funil padrão" (D-13) e "Mostrar mais" de 50 em
 * 50 contra o servidor. Busca pelo nome (`q` em `GET /funis`, que a api já aceitava), no molde de Empresas: o dono
 * pediu porque os Funis vão crescer; a aba vazia não mostra a busca e a busca sem resultado tem "Limpar a busca".
 *
 * "Novo Funil" só existe para quem configura Funis — Administrador e
 * Proprietário (D-14); a api recusa o resto com 403. Na Lixeira cada linha
 * traz Restaurar (a recusa `FUNIL_NOME_EM_USO` aparece) e, no ⋯, Excluir
 * permanentemente, com o diálogo na página, FORA da tabela (`useExclusaoNaLista`,
 * Lei 2), dizendo quantas Etapas se apagam (escritor-C-14); nos Arquivados,
 * Restaurar. As recusas passam por `MensagemDeRecusa`, num aviso que flutua sobre
 * a lista. Sem a coluna Estado (a aba já diz); os Negócios abertos aparecem a
 * partir de `@3xl` do contêiner da lista.
 *
 * Segunda passada (U-122, U-123): cada aba diz o total dela (Ativos · Arquivados · Lixeira, por `limite=1`) e o
 * cabeçalho diz o recorte ("2 Funis", "1 arquivado", "0 na Lixeira"; dizia "0 Funis" na Lixeira); a Lixeira vazia
 * tem a frase única do CRM.
 */

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { ESTADOS_CRM, LIMITES_CRM, type EstadoCrm } from "@n1/dominio/crm/comum";
import { ErroDeApi } from "@/dados/crm/cliente-crm";
import { excluirFunilPermanentemente, restaurarFunil, useFunis } from "@/dados/crm/funis";
import { usePodeNoCrm } from "@/dados/crm/sessao";
import {
  AbasDeEstado,
  AcoesDaLinhaDaLixeira,
  contagemDoRecorte,
  focarAbaAtiva,
  FRASE_DA_LIXEIRA_DO_CRM,
  MensagemDeRecusa,
  oQueSeApagaDoFunil,
  useExclusaoNaLista,
} from "@/features/crm/ciclo-de-vida";
import { comoErroDeApi } from "@/features/crm/formulario-de-contato";
import { DialogoNovoFunil } from "@/features/crm/formulario-de-funil";
import { consumirChegada, lerChegada } from "@/features/shell/recente";
import {
  AvisosFlutuantes,
  BarraDeFiltros,
  Button,
  CorpoDeTela,
  EmptyState,
  EsqueletoDeLinhas,
  Icone,
  motivoSemCodigo,
  PageHeader,
  Pilula,
  Toast,
} from "@/features/shell/ui";
import { RecordList } from "@/features/shell/record-list";

const ESPERA_DA_BUSCA_MS = 300;

const VAZIO_POR_ESTADO: Record<EstadoCrm, { readonly titulo: string; readonly dica: string }> = {
  ativo: { titulo: "Nenhum Funil ainda.", dica: "Crie o primeiro com “Novo Funil”. Sem Funil, não há onde colocar Negócios." },
  arquivado: { titulo: "Nenhum Funil arquivado.", dica: "Funis arquivados não recebem Negócios novos." },
  na_lixeira: {
    titulo: "Nenhum Funil na Lixeira.",
    dica: FRASE_DA_LIXEIRA_DO_CRM,
  },
};

function estadoDaUrl(valor: string | null): EstadoCrm {
  return (ESTADOS_CRM as readonly string[]).includes(valor ?? "") ? (valor as EstadoCrm) : "ativo";
}

export default function FunisPage() {
  const router = useRouter();
  const pathname = usePathname();
  const parametros = useSearchParams();
  const estado = estadoDaUrl(parametros.get("estado"));
  // Os motivos do Papel sem o código da regra ("(RN-FUN-17)").
  const semPermissaoParaCriar = motivoSemCodigo(usePodeNoCrm("criar", "funil"));
  const semPermissaoParaRestaurar = motivoSemCodigo(usePodeNoCrm("restaurar", "funil"));

  const [criando, setCriando] = useState(false);
  const [busca, setBusca] = useState("");
  const [q, setQ] = useState("");
  const [limite, setLimite] = useState<number>(LIMITES_CRM.paginaPadrao);
  // A ficha excluída de vez volta para cá com o aviso (escritor-C-14): ele viaja com a navegação.
  const [aviso, setAviso] = useState<string | null>(() => lerChegada(pathname));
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

  const { data, error, isLoading, isValidating } = useFunis({ estado, q, limite });
  // U-122: o total de cada aba (sem a busca), um pedido de uma linha por aba.
  const ativos = useFunis({ estado: "ativo", limite: 1 });
  const arquivados = useFunis({ estado: "arquivado", limite: 1 });
  const naLixeira = useFunis({ estado: "na_lixeira", limite: 1 });
  const campoDaBusca = useRef<HTMLInputElement>(null);
  const abas = useRef<HTMLDivElement>(null);

  // `keepPreviousData` mostra a lista anterior enquanto a nova chega; ao trocar de aba ela é de outro estado.
  const dados = data && data.itens.every((item) => item.funil.estado === estado) ? data : undefined;
  const itens = dados?.itens ?? [];
  const total = dados?.total ?? 0;
  const carregando = isLoading || (dados === undefined && !error) || (isValidating && itens.length === 0);
  // A aba que está à vista e sem busca conta pela própria lista (o mesmo número que a tela mostra).
  const daAba = (aba: EstadoCrm, leitura: { readonly data?: { readonly total: number } | undefined }): number | undefined =>
    aba === estado && q === "" && dados ? dados.total : leitura.data?.total;
  const contagens = { ativo: daAba("ativo", ativos), arquivado: daAba("arquivado", arquivados), na_lixeira: daAba("na_lixeira", naLixeira) };
  const totalDaAba = contagens[estado];
  // A aba vazia, sem nada digitado, não tem o que buscar (o mesmo de Empresas, U-123).
  const semBusca = totalDaAba === 0 && busca === "";

  const limparBusca = () => {
    setBusca("");
    setQ("");
    setLimite(LIMITES_CRM.paginaPadrao);
    // Na aba vazia a barra da busca some com o próprio gesto: o foco vai à aba ativa, que fica, em vez do <body>.
    if (totalDaAba === 0) focarAbaAtiva(abas.current);
    else campoDaBusca.current?.focus();
  };

  const vazio =
    q !== ""
      ? { titulo: "Nenhum Funil encontrado.", dica: `Nada corresponde a “${q}” nesta aba. Confira a grafia ou limpe a busca.` }
      : VAZIO_POR_ESTADO[estado];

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
      setAviso(sucesso);
    } catch (falha) {
      setRecusa(comoErroDeApi(falha, "Não foi possível concluir a ação. Tente de novo."));
    }
  };

  // A linha da Lixeira só pede; o diálogo é daqui, fora da tabela (Lei 2), e diz o que se apaga.
  const exclusao = useExclusaoNaLista({
    tipo: "funil",
    excluir: (id) => excluirFunilPermanentemente(id),
    aoExcluir: (alvo) => {
      setRecusa(null);
      setAviso(`${alvo.rotulo} excluído permanentemente.`);
    },
  });

  const colunaDeAcoes =
    estado === "ativo"
      ? []
      : [
          {
            key: "acoes",
            label: "Ações",
            render: (item: (typeof itens)[number]) => {
              const nome = item.funil.nome;
              const restaurar = () => agir(() => restaurarFunil(item.funil.id), `${nome} restaurado.`);
              return estado === "na_lixeira" ? (
                <AcoesDaLinhaDaLixeira
                  rotulo={nome}
                  motivoSemPermissao={semPermissaoParaRestaurar}
                  onRestaurar={() => void restaurar()}
                  onExcluirPermanentemente={() =>
                    exclusao.pedir({ id: item.funil.id, rotulo: nome, oQueSeApaga: oQueSeApagaDoFunil(nome, item.totalEtapas) })
                  }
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
        title="Funis"
        {...(dados ? { meta: contagemDoRecorte(estado, total, { um: "Funil", varios: "Funis" }, { termo: q, totalDaAba }) } : {})}
        actions={
          semPermissaoParaCriar === undefined ? (
            <Button variant="primary" onClick={() => setCriando(true)}>
              Novo Funil
            </Button>
          ) : undefined
        }
      />

      <DialogoNovoFunil
        open={criando}
        onClose={() => setCriando(false)}
        onCriado={(detalhado) => {
          setCriando(false);
          router.push(`/crm/funis/${detalhado.funil.id}`);
        }}
      />

      <div ref={abas} className="contents">
        <AbasDeEstado valor={estado} onChange={trocarEstado} contagens={contagens} />
      </div>
      {semBusca ? null : (
        <BarraDeFiltros>
          <span className="relative min-w-56 flex-1">
            {/* O ícone centra por flex, como na busca de Empresas: nada de `transform` em repouso. */}
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center" style={{ color: "var(--texto-4)" }}>
              <Icone de={Search} tamanho="xs" />
            </span>
            <label htmlFor="busca-funis" className="sr-only">
              Buscar Funil
            </label>
            <input
              ref={campoDaBusca}
              id="busca-funis"
              type="search"
              data-atalho-busca=""
              aria-keyshortcuts="/"
              value={busca}
              onChange={(evento) => setBusca(evento.target.value)}
              placeholder="Buscar pelo nome do Funil"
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
            <Toast tone="success" onDismiss={() => setAviso(null)}>
              {aviso}
            </Toast>
          ) : null}
          <MensagemDeRecusa erro={recusa} onFechar={() => setRecusa(null)} />
        </AvisosFlutuantes>
        {error && dados === undefined ? (
          <EmptyState
            title="Não foi possível carregar os Funis."
            hint={error instanceof ErroDeApi ? error.message : "Tente de novo em instantes."}
          />
        ) : carregando ? (
          <EsqueletoDeLinhas quantidade={6} />
        ) : (
          <>
            <RecordList
              items={itens.map((item) => ({ ...item, id: item.funil.id }))}
              hrefOf={(item) => `/crm/funis/${item.funil.id}`}
              emptyTitle={vazio.titulo}
              emptyHint={vazio.dica}
              {...(q !== "" ? { aoLimparBusca: limparBusca } : {})}
              columns={[
                {
                  key: "nome",
                  label: "Nome",
                  render: (item) => (
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate" title={item.funil.nome}>
                        {item.funil.nome}
                      </span>
                      {item.funil.padrao ? <Pilula tom="info">Funil padrão</Pilula> : null}
                      {item.funil.privado ? <Pilula>Privado</Pilula> : null}
                    </span>
                  ),
                },
                { key: "etapas", label: "Etapas", render: (item) => item.totalEtapas },
                {
                  key: "abertos",
                  label: "Negócios abertos",
                  className: "hidden @3xl:table-cell",
                  render: (item) => item.negociosAbertos,
                },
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
