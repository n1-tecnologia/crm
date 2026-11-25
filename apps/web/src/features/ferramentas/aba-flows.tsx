"use client";

/**
 * A ABA FLOWS (23): cada Flow com a Categoria, o Canal publicador, a Versão
 * publicada e o rascunho (Pílulas, não selos: são estados da Versão, não do
 * registro), o estado no provedor e as métricas derivadas. Abre no popup por
 * `?flow=`; "Novo Flow" cria e leva ao construtor.
 */

import type { ReactNode } from "react";
import { useData } from "@/dados/store";
import { metricasDoFlow, versaoCorrente, versaoPublicada } from "@n1/dominio/derive-ferramentas";
import { useFormat } from "@/features/shell/use-format";
import { RecordList } from "@/features/shell/record-list";
import { AvisosFlutuantes, BarraDeFiltros, BotaoLink, ConditionMarker, CorpoDeTela, Pilula, Select, StateSeal } from "@/features/shell/ui";
import { ChaveDeFiltro } from "./chave-de-filtro";
import { CriarFlowDialog } from "./criar-flow-dialog";
import { FlowPopup, type FlowNaLixeira } from "./flow-popup";
import { CATEGORIA_DE_FLOW_LABEL, ESTADO_NO_PROVEDOR_LABEL, ESTADO_NO_PROVEDOR_TOM } from "./rotulos";
import { useCanaisDasFerramentas } from "./crm-das-ferramentas";
import { useParametros } from "./url";
import { LIXEIRA_DOS_FLOWS } from "./ver-na-lixeira";

export function AbaFlows({
  onAbrirConstrutor,
  aoEnviarALixeira,
  aoCriarDepoisDeFechar,
  avisos,
}: {
  readonly onAbrirConstrutor: (flowId: string) => void;
  readonly aoEnviarALixeira?: (flow: FlowNaLixeira) => void;
  /** O Flow que o servidor criou depois que a pessoa fechou o Novo Flow (cancelou durante o "Criando…"). */
  readonly aoCriarDepoisDeFechar?: (flowId: string, nome: string) => void;
  /**
   * Os avisos da tela (`TelaDeFerramentas`, com o "foi para a lixeira" e o Desfazer): flutuam no pé do corpo
   * (`AvisosFlutuantes`). No fluxo, entre o cabeçalho e a barra, empurravam a barra e a lista pela altura do aviso.
   */
  readonly avisos?: ReactNode;
}) {
  const state = useData((data) => data);
  const fmt = useFormat();
  const { get, set, hrefCom } = useParametros();
  const canaisDoCrm = useCanaisDasFerramentas();
  const canais = canaisDoCrm.canaisDeWhatsApp;
  const canalFiltro = canais.some((c) => c.id === get("canal")) ? (get("canal") ?? "") : "";
  const marca = get("marca") ?? "";
  const arquivados = get("arquivados") === "1";
  // WP6a (U-262): o Flow na lixeira tem caminho de volta por aqui. Segunda passada · G5: a Lixeira do Espaço também
  // lista os Flows (U-228), e o vazio leva a ela, já recortada ("Ver na lixeira").
  const comLixeira = get("lixeira") === "1";
  const aberto = get("flow");
  const criar = get("criar");
  const naLixeira = state.flows.filter((f) => f.lifecycle === "naLixeira").length;
  const totalArquivados = state.flows.filter((f) => f.lifecycle === "arquivado").length;
  const arquivadosOcultos = arquivados ? 0 : totalArquivados;

  const itens = state.flows
    .filter((f) => (f.lifecycle === "naLixeira" ? comLixeira : f.lifecycle === "ativo" ? true : arquivados))
    .filter((f) => (canalFiltro ? f.canalId === canalFiltro : true))
    .filter((f) => (marca === "publicados" ? versaoPublicada(f) !== undefined : marca === "semPublicar" ? versaoPublicada(f) === undefined : true))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

  // O vazio diz o que ficou de fora: um Flow na lixeira não "nunca existiu".
  const filtrando = canalFiltro !== "" || marca !== "";
  const ocultos = [
    ...(arquivadosOcultos > 0 ? [`${fmt.contagem(arquivadosOcultos, "arquivado", "arquivados")} (“Mostrar arquivados”)`] : []),
    ...(!comLixeira && naLixeira > 0 ? [`${fmt.number(naLixeira)} na lixeira (“Mostrar os da lixeira”)`] : []),
  ];
  const dicaDoVazio =
    state.flows.length === 0
      ? "Um Flow é um formulário que o Contato preenche dentro do WhatsApp. Crie um e monte as Telas no construtor."
      : !filtrando && ocultos.length > 0
        ? `Fora da lista: ${ocultos.join(" e ")}.`
        : "Nenhum Flow passa por estes filtros.";

  return (
    <>
      <BarraDeFiltros>
        {/* WP6a (U-159): os filtros têm nome; o segundo diz o que filtra (antes, só "Todos"). */}
        <label htmlFor="flows-filtro-canal" className="sr-only">
          Canal
        </label>
        <div className="w-44">
          <Select id="flows-filtro-canal" size="sm" value={canalFiltro} onChange={(v) => set({ canal: v || null })} placeholder="Todos os Canais" options={[{ value: "", label: "Todos os Canais" }, ...canais.map((c) => ({ value: c.id, label: c.nome }))]} />
        </div>
        <label htmlFor="flows-filtro-publicacao" className="sr-only">
          Publicação
        </label>
        <div className="w-48">
          <Select
            id="flows-filtro-publicacao"
            size="sm"
            value={marca}
            onChange={(v) => set({ marca: v || null })}
            placeholder="Publicados ou não"
            options={[
              { value: "", label: "Publicados ou não" },
              { value: "publicados", label: "Publicados" },
              { value: "semPublicar", label: "Sem Versão publicada" },
            ]}
          />
        </div>
        {/* WP6a: a chave do sistema com a contagem, como em Personalizar; só aparece quando há o que mostrar. */}
        {totalArquivados > 0 || arquivados ? <ChaveDeFiltro rotulo={`Mostrar arquivados (${fmt.number(totalArquivados)})`} ligada={arquivados} aoMudar={(v) => set({ arquivados: v ? "1" : null })} /> : null}
        {naLixeira > 0 || comLixeira ? <ChaveDeFiltro rotulo={`Mostrar os da lixeira (${fmt.number(naLixeira)})`} ligada={comLixeira} aoMudar={(v) => set({ lixeira: v ? "1" : null })} /> : null}
        <span className="app-meta ml-auto app-numero">{fmt.number(itens.length)} de {fmt.number(state.flows.filter((f) => comLixeira || f.lifecycle !== "naLixeira").length)}</span>
      </BarraDeFiltros>

      <CorpoDeTela semRespiro>
        {/* A camada dos avisos é filha DIRETA do corpo (o bloco de contenção do sticky é o pai). */}
        <AvisosFlutuantes>{avisos}</AvisosFlutuantes>
        <div className="@container">
          <RecordList
            items={itens}
            hrefOf={(f) => hrefCom({ flow: f.id })}
            emptyTitle={state.flows.length === 0 ? "Nenhum Flow ainda." : "Nenhum Flow aqui."}
            emptyHint={dicaDoVazio}
            {...(naLixeira > 0 && !comLixeira
              ? {
                  emptyAction: (
                    <BotaoLink href={LIXEIRA_DOS_FLOWS} variant="link">
                      Ver na lixeira
                    </BotaoLink>
                  ),
                }
              : {})}
            columns={[
              {
                key: "nome",
                label: "Nome",
                className: "max-w-[32ch] whitespace-nowrap",
                render: (f) => (
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 truncate" title={f.nome}>
                      {f.nome}
                    </span>
                    <StateSeal state={f.lifecycle} genero="masculino" />
                    {f.canalId === undefined || (canaisDoCrm.pronto && !canais.some((c) => c.id === f.canalId)) ? <ConditionMarker tone="warning">sem Canal publicador</ConditionMarker> : null}
                  </span>
                ),
              },
              { key: "categoria", label: "Categoria", className: "whitespace-nowrap", render: (f) => CATEGORIA_DE_FLOW_LABEL[f.categoria] },
              {
                key: "canal",
                label: "Canal publicador",
                className: "whitespace-nowrap",
                render: (f) => {
                  const canal = canaisDoCrm.canalPorId(f.canalId);
                  return canal ? (
                    <span className="block max-w-[16ch] truncate" title={canal.nome}>
                      {canal.nome}
                    </span>
                  ) : (
                    <span className="app-meta">sem Canal</span>
                  );
                },
              },
              {
                key: "publicada",
                label: "Publicada",
                render: (f) => {
                  const v = versaoPublicada(f);
                  return v ? <Pilula tom="sucesso">v{v.numero}</Pilula> : <span className="app-meta">nenhuma</span>;
                },
              },
              {
                key: "rascunho",
                label: "Rascunho",
                render: (f) => {
                  const v = versaoCorrente(f);
                  return v ? <Pilula tom="aviso">v{v.numero}</Pilula> : <span className="app-meta">nenhum</span>;
                },
              },
              {
                key: "provedor",
                label: "No provedor",
                className: "hidden whitespace-nowrap @3xl:table-cell",
                render: (f) => (f.estadoNoProvedor ? <Pilula tom={ESTADO_NO_PROVEDOR_TOM[f.estadoNoProvedor]}>{ESTADO_NO_PROVEDOR_LABEL[f.estadoNoProvedor]}</Pilula> : <span className="app-meta">nunca publicado</span>),
              },
              {
                key: "metricas",
                label: "Envios · Respostas · Taxa",
                className: "hidden whitespace-nowrap @3xl:table-cell",
                render: (f) => {
                  const m = metricasDoFlow(state, f.id);
                  return (
                    <span className="app-numero">
                      {fmt.number(m.envios)} · {fmt.number(m.respostas)} · {m.taxa === null ? "sem taxa" : `${Math.round(m.taxa * 100)}%`}
                    </span>
                  );
                },
              },
            ]}
          />
        </div>
      </CorpoDeTela>

      {/* O popup tem os próprios avisos: um Toast da página ficaria atrás do véu. */}
      <FlowPopup flowId={aberto} onClose={() => set({ flow: null })} onAbrirConstrutor={onAbrirConstrutor} {...(aoEnviarALixeira ? { aoEnviarALixeira } : {})} />
      <CriarFlowDialog open={criar === "flow"} onClose={() => set({ criar: null })} onCreated={onAbrirConstrutor} {...(aoCriarDepoisDeFechar ? { aoCriarDepoisDeFechar } : {})} />
    </>
  );
}
