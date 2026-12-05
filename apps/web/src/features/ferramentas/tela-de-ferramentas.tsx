"use client";

/**
 * FERRAMENTAS — um assunto do trilho, como CRM e IA, com três telas no
 * painel: Grupos, Comunidades e Flows (os Ativos de Canal, docs 23–25). Cada
 * tela é um gerenciador: lista no padrão das telas-índice, o registro aberto
 * num popup no formato da Tarefa e os diálogos de criação — tudo na URL
 * (`?grupo=`, `?comunidade=`, `?flow=`, `?criar=`).
 *
 * Sessão 6: os Grupos são grupos reais do WhatsApp (pela api, que fala com a
 * Evolution). Comunidades e Flows saíram do menu: a Evolution não tem
 * Comunidades (6.1.2, opção A) e os Flows esperam a Sessão 7.
 *
 * Uma só casca para as três rotas: o cabeçalho, as ações e os avisos mudam
 * com a tela; o corpo é a aba correspondente. Os avisos (os do `report` e o
 * "foi para a lixeira" com Desfazer) são desta tela, mas a aba os desenha na
 * camada que flutua no pé do corpo dela (`AvisosFlutuantes`, a regra de toda
 * tela): no fluxo, entre o cabeçalho e a barra de filtros, cada aviso empurrava
 * a barra e a lista para baixo e as devolvia ao sumir.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Layers, Users, Workflow } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import { sincronizarGrupoNoWhatsapp } from "@/dados/ferramentas";
import { recusaDeMembroAtivo, restaurarFlowDaLixeira } from "@n1/dominio/operations";
import { useAvisosSemCodigo } from "@/features/ia/avisos";
import { marcarChegada } from "@/features/shell/recente";
import { ActionMenu, Button, concordar, Icone, limparMotivoDoDominio, PageHeader, Toast } from "@/features/shell/ui";
import { useFormat } from "@/features/shell/use-format";
import type { FlowNaLixeira } from "./flow-popup";
import { AbaComunidades } from "./aba-comunidades";
import { AbaFlows } from "./aba-flows";
import { AbaGrupos } from "./aba-grupos";
import { ENVIANDO_AO_WHATSAPP, useGestoNoWhatsapp } from "./gesto-no-whatsapp";
import { useParametros, type AbaDeFerramentas } from "./url";
import { LIXEIRA_DOS_FLOWS } from "./ver-na-lixeira";

const TITULO: Record<AbaDeFerramentas, string> = { grupos: "Grupos", comunidades: "Comunidades", flows: "Flows" };
const ICONE = { grupos: Users, comunidades: Layers, flows: Workflow } as const;

export function TelaDeFerramentas({ aba }: { readonly aba: AbaDeFerramentas }) {
  const state = useData((data) => data);
  const run = useRun();
  const fmt = useFormat();
  const router = useRouter();
  const { get, set, pathname } = useParametros();
  const { avisos, report } = useAvisosSemCodigo();
  const { memberId } = useSession();
  const { executar, ocupado } = useGestoNoWhatsapp();
  // A mesma recusa que cada sincronização devolveria: o item já nasce desligado com ela.
  const recusaDeMembro = limparMotivoDoDominio(recusaDeMembroAtivo(state, memberId));

  /*
    WP6a (U-262) — o Flow que acabou de ir para a lixeira. O aviso é da TELA,
    com Desfazer: o do popup morria junto com ele, e a lista dizia "Nenhum Flow
    ainda" como se ele nunca tivesse existido. O foco, que caía no body (a
    linha aberta some da lista), volta ao "Novo Flow" quando o popup fecha.
  */
  const [lixeira, setLixeira] = useState<FlowNaLixeira | null>(null);
  const novoFlow = useRef<HTMLButtonElement>(null);
  const focarNovoFlow = useRef(false);
  const flowAberto = get("flow");
  useEffect(() => {
    if (!focarNovoFlow.current || flowAberto) return;
    focarNovoFlow.current = false;
    novoFlow.current?.focus();
  }, [flowAberto, lixeira]);
  const aoEnviarALixeira = (flow: FlowNaLixeira) => {
    focarNovoFlow.current = true;
    setLixeira(flow);
  };
  const desfazerLixeira = () => {
    if (!lixeira) return;
    const r = run((data, me) => restaurarFlowDaLixeira(data, me, lixeira.id));
    setLixeira(null);
    if (!r.ok) {
      report(r, "");
      return;
    }
    // De volta como estava: a ficha reabre, e o aviso vai nela (o da tela ficaria atrás do véu).
    marcarChegada(pathname, `“${lixeira.nome}” saiu da lixeira.`);
    set({ flow: lixeira.id });
  };

  const grupos = state.grupos.filter((g) => g.lifecycle !== "naLixeira").length;
  // Terceira passada · P3-1 (U-158): um filtro dos Grupos no endereço (o Canal, a Comunidade ou a Situação: um link
  // salvo, ou o último Grupo que foi para a lixeira com o filtro ligado). Sem Grupo, a aba esconde a barra de filtros,
  // mas o filtro continua valendo, e o vazio dela troca o "Importar do Canal" por "Nenhum Grupo passa por estes
  // filtros.": aí o ⋯ do cabeçalho é o único caminho para importar. É a mesma URL que a aba lê (`aba-grupos.tsx`); um
  // id que ela não reconhece também conta aqui, e o pior caso é o ⋯ repetir o botão do vazio, nunca faltar.
  const filtroNaUrl = Boolean(get("canal") || get("com") || get("marca"));
  // A mesma frase do "Novo Link" da seção dos Links (`links-de-captacao.tsx`).
  const semGrupoParaLink = !state.grupos.some((g) => g.lifecycle === "ativo") ? "Crie um Grupo primeiro: o Link manda cada clique para um Grupo." : undefined;
  const comunidades = state.comunidades.filter((c) => c.lifecycle !== "naLixeira").length;
  const flows = state.flows.filter((f) => f.lifecycle !== "naLixeira").length;
  // Frente D3 (U-064): a contagem do cabeçalho pela Base ("1 Grupo", "1.234 Grupos", "0 Flows").
  const contagem = aba === "grupos" ? fmt.contagem(grupos, "Grupo", "Grupos") : aba === "comunidades" ? fmt.contagem(comunidades, "Comunidade", "Comunidades") : fmt.contagem(flows, "Flow", "Flows");

  // Sessão 6: cada Grupo é relido do WhatsApp pela api, um por vez (a Evolution não gosta de rajada).
  const sincronizarTudo = async () => {
    let ok = 0;
    let falhas = 0;
    // As recusas que a api devolveu, sem repetição: é o que a tela mostra, nunca um motivo próprio.
    const erros = new Set<string>();
    for (const g of state.grupos.filter((x) => x.lifecycle !== "naLixeira")) {
      const r = await executar(() => sincronizarGrupoNoWhatsapp(g.id));
      if (r.ok) ok += 1;
      else {
        falhas += 1;
        erros.add(r.error);
      }
    }
    report(
      falhas === 0
        ? { ok: true }
        : { ok: false, error: `${fmt.number(ok)} ${concordar(ok, "sincronizado", "sincronizados")}, ${fmt.number(falhas)} não: ${[...erros].join(" ") || "Não foi possível concluir a operação."}` },
      `${fmt.contagem(ok, "Grupo sincronizado", "Grupos sincronizados")}.`,
    );
  };

  const acoes =
    aba === "grupos" ? (
      <>
        <Button variant="primary" size="sm" onClick={() => set({ criar: "grupo" })}>
          Novo Grupo
        </Button>
        {/* WP6a (U-158): o "Novo Link" da seção dos Links fica no fim da página, depois de todos os Grupos: o ⋯ do
            topo é o atalho, desligado com o mesmo motivo quando nenhum Grupo está ativo para receber o clique.
            Terceira passada · P3-1 (U-158): sem Grupo nenhum fora da lixeira, o ⋯ não existe. Ele só repetiria o que a
            página já mostra (o "Novo Link" desligado da seção dos Links e o "Importar do Canal" do vazio) e um
            "Sincronizar tudo" sem nada a sincronizar; o cabeçalho fica só com "Novo Grupo". Com filtro no endereço
            (`filtroNaUrl`), o vazio perde o "Importar do Canal", e o ⋯ fica: sem ele, a tela não teria como importar. */}
        {grupos === 0 && !filtroNaUrl ? null : (
          <ActionMenu
            items={[
              { label: "Novo Link de Captação…", onSelect: () => set({ criar: "link" }), ...(semGrupoParaLink ? { disabledReason: semGrupoParaLink } : {}) },
              { label: "Importar do Canal…", onSelect: () => set({ criar: "importar" }) },
              {
                label: "Sincronizar tudo",
                onSelect: () => void sincronizarTudo(),
                ...(recusaDeMembro ? { disabledReason: recusaDeMembro } : ocupado ? { disabledReason: ENVIANDO_AO_WHATSAPP } : {}),
              },
            ]}
          />
        )}
      </>
    ) : aba === "comunidades" ? null : (
      <Button ref={novoFlow} variant="primary" size="sm" onClick={() => set({ criar: "flow" })}>
        Novo Flow
      </Button>
    );

  // Os avisos da tela, que a aba põe na camada flutuante do corpo dela.
  const avisosDaTela = (
    <>
      {avisos}
      {lixeira ? (
        <Toast
          key={lixeira.id}
          tone="success"
          onDismiss={() => setLixeira(null)}
          acao={
            // Segunda passada · G5 (U-262): a Lixeira do Espaço lista os Flows (U-228), e o aviso leva a ela, recortada.
            <span className="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="ghost" onClick={desfazerLixeira}>
                Desfazer
              </Button>
              <Link href={LIXEIRA_DOS_FLOWS} className="app-base underline">
                Ver na lixeira
              </Link>
            </span>
          }
        >
          “{lixeira.nome}” foi para a lixeira.
        </Toast>
      ) : null}
    </>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader path="Ferramentas" icon={<Icone de={ICONE[aba]} tamanho="sm" />} title={TITULO[aba]} meta={contagem} actions={acoes} />
      {aba === "grupos" ? (
        <AbaGrupos report={report} avisos={avisosDaTela} />
      ) : aba === "comunidades" ? (
        <AbaComunidades avisos={avisosDaTela} />
      ) : (
        <AbaFlows
          onAbrirConstrutor={(id) => router.push(`/ferramentas/flows/${id}`)}
          aoEnviarALixeira={aoEnviarALixeira}
          aoCriarDepoisDeFechar={(_id, nome) => report({ ok: true }, `Flow “${nome}” criado. Ele está na lista; abra-o para montar as Telas.`)}
          avisos={avisosDaTela}
        />
      )}
    </div>
  );
}
