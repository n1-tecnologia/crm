"use client";

/**
 * T15/T17/T19 — configuration of a structural container (Space, Folder, List).
 * One component, three routes: the aspects are the same at every level, and
 * writing three near-identical screens would only let them drift apart.
 *
 * B25 is the whole screen. An aspect is `herdado`, `sobrescrito` or `bloqueado`,
 * and the three do NOT compose the same way:
 *   - statusSet, features and defaultViews SUBSTITUTE — the nearest level that
 *     defines the aspect wins, and nothing from above survives;
 *   - fieldDefinitions, taskTypes and automations ACCUMULATE along the path.
 * So the screen never shows a bare "herdado": it shows FROM WHERE, and what the
 * effective value ends up being.
 *
 * O esqueleto de tela mora aqui, e não nas três page.tsx que o hospedam: elas
 * só passam `kind` e `id`.
 */

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { useState } from "react";
import { useCanais } from "@/dados/crm/canais";
import { useData, useRun, useSession } from "@/dados/store";
import { useContagemDaLista } from "@/dados/tarefas/contagens";
import { FORMULARIOS_ANTES_DO_MODELO, LISTA_SEM_CANAIS, alterarModeloDaLista, definirCanaisDaLista, temFormularioAtivo } from "@n1/dominio/operations";
import type { Canal } from "@n1/dominio/crm/canais";
import type { TipoDeAtendimento } from "@n1/dominio/operations/canais";
import { AdicionarCanalDialog } from "@/features/crm/adicionar-canal-dialog";
import { CabecalhoDoAspecto } from "@/features/estrutura/cabecalho-do-aspecto";
import { CanaisDeAtendimento, motivoDeCanalEmOutraLista } from "@/features/estrutura/canais-de-atendimento";
import { useRecente } from "@/features/shell/recente";
import { FeaturesEditor, FieldDefinitionsEditor, StatusSetEditor, TaskTypesEditor, useMayConfigure } from "@/features/estrutura/configuration-editors";
import { EditorDeVisualizacoesPadrao } from "@/features/estrutura/editor-de-visualizacoes-padrao";
import { FormsEditor } from "@/features/estrutura/forms-editor";
import { CicloDeVidaDoConteiner, IdentidadeDoConteiner } from "@/features/estrutura/identidade-e-ciclo-de-vida";
import { palavraDoConteiner } from "@/features/estrutura/ciclo-de-vida-do-conteiner";
import { NaoEncontrado } from "@/features/estrutura/nao-encontrado";
import { CaixaDeConfiguracoes } from "@/features/ferramentas/caixa-de-configuracoes";
import { CONFIRMAR_DESCARTE, CONTINUAR_EDITANDO, TITULO_DO_DESCARTE } from "@/features/crm/descarte-confirmado";
import { effectiveContainerConfig, memberReachesContainer } from "@n1/dominio/derive";
import {
  Abas,
  AvisosFlutuantes,
  Button,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  PageHeader,
  StateSeal,
  Toast,
  idDaAba,
  idDoPainel,
  useGuardaDeSaida,
  type Aba,
} from "@/features/shell/ui";

/**
 * 2.1.8, D-17 — as Configurações em abas, com a aba na URL (`?aba=`). A tabela
 * didática de "aspectos" saiu: cada aba é UM assunto e diz de onde vem o valor.
 */
type ChaveDaAba = "geral" | "status" | "funcionalidades" | "campos" | "tipos-de-tarefa" | "visualizacoes" | "formularios" | "modelo-e-canais";

const ABAS: ReadonlyArray<{ readonly chave: ChaveDaAba; readonly rotulo: string; readonly soLista?: true }> = [
  { chave: "geral", rotulo: "Geral" },
  { chave: "status", rotulo: "Status" },
  { chave: "funcionalidades", rotulo: "Funcionalidades" },
  { chave: "campos", rotulo: "Campos" },
  { chave: "tipos-de-tarefa", rotulo: "Tipos de Tarefa" },
  { chave: "visualizacoes", rotulo: "Visualizações" },
  { chave: "formularios", rotulo: "Formulários", soLista: true },
  { chave: "modelo-e-canais", rotulo: "Modelo e Canais", soLista: true },
];

/** O par `id` da aba / `id` do painel que `Abas` e o painel desta tela combinam (A13). */
const ID_BASE = "configuracoes";

const abasDoNivel = (tipo: "space" | "folder" | "list") => ABAS.filter((aba) => aba.soLista !== true || tipo === "list");

/**
 * T-10-21 — o `?aba=` é entrada de quem abre o link: só as chaves da lista
 * fechada DO NÍVEL valem, o resto cai em `geral`, e o valor nunca é desenhado.
 */
export function abaDasConfiguracoes(valor: string | null, tipo: "space" | "folder" | "list"): ChaveDaAba {
  return abasDoNivel(tipo).find((aba) => aba.chave === valor)?.chave ?? "geral";
}

export function ContainerSettings({
  kind,
  id,
}: {
  readonly kind: "space" | "folder" | "list";
  readonly id: string;
}) {
  const state = useData((data) => data);
  const { memberId } = useSession();
  const run = useRun();
  // Terceira passada · P3-7 (U-223): o aviso pode trazer "Desfazer" (o de Arquivar, no Ciclo de vida).
  const [notice, setNotice] = useState<{ readonly texto: string; readonly desfazer?: () => void } | null>(null);
  const [error, setError] = useState<string | null>(null);
  /*
    Terceira passada · P3-7 (U-225): o Nome, a Descrição, a cor ou a privacidade mudados e não salvos (a aba Geral fica
    montada nas outras abas) seguram a saída da página: um link da árvore ou da trilha, o trilho e o atalho "/" perguntam
    antes de descartar, e o `beforeunload` também. Trocar de aba (`?aba=`) não pergunta: a edição continua lá.
  */
  const [pendente, setPendente] = useState(false);
  const [saindoPara, setSaindoPara] = useState<string | null>(null);
  useGuardaDeSaida(pendente, setSaindoPara);
  // C36 — o tipo cujo popup de "adicionar conta" está no ar.
  const [adicionando, setAdicionando] = useState<TipoDeAtendimento | null>(null);
  const recente = useRecente();
  // 3.3.7 — os Canais ativos das tabelas, só numa Lista conversacional. O servidor DESCARTA este argumento de
  // `definirCanaisDaLista` e lê `plataforma.canais` na transação; ele existe para a execução local não depender
  // da projeção do Canal no estado antigo.
  const canaisDaTabela = useCanais(
    { estado: "ativo", limite: 100 },
    { pausado: kind !== "list" || state.lists.find((l) => l.id === id)?.modeloDeTarefa !== "conversacional" },
  );
  const canaisDosIds = (ids: readonly string[]): readonly Canal[] => (canaisDaTabela.data?.itens ?? []).filter((canal) => ids.includes(canal.id));
  // D-18-06: "a Lista já tem Tarefas?" vem da contagem do servidor (`todas`, a lixeira entra); só a Lista precisa dela.
  const contagemDaLista = useContagemDaLista(id, { pausado: kind !== "list" });
  const router = useRouter();
  const pathname = usePathname();
  const query = useSearchParams();
  const report = (result: { ok: boolean; error?: string }, message: string, desfazer?: () => void) => {
    if (result.ok) {
      setError(null);
      setNotice({ texto: message, ...(desfazer ? { desfazer } : {}) });
    } else {
      setNotice(null);
      setError(result.error ?? "Não foi possível concluir a operação.");
    }
  };

  const useMayConfigureReason = useMayConfigure(kind, id);
  // 2.1.8 — a aba ativa vive em `?aba=` (A14): trocar substitui a entrada, não empilha histórico.
  const aba = abaDasConfiguracoes(query.get("aba"), kind);
  /*
    WP4 (escritor-A-12) — as abas com rascunho (Status, Campos e Tipos de Tarefa: o nome digitado a meio,
    o Campo novo com tipo e opções) ficam MONTADAS, escondidas, depois da primeira visita, como a Geral:
    trocar de aba não apaga o que a pessoa escrevia. Montam só quando visitadas, para a tela não pagar as
    três de uma vez. Antes do retorno de "não encontrado", como todo gancho.
  */
  const [visitadas, setVisitadas] = useState<ReadonlySet<ChaveDaAba>>(() => new Set([aba]));
  if (!visitadas.has(aba)) setVisitadas(new Set([...visitadas, aba]));
  const montada = (chave: ChaveDaAba) => aba === chave || visitadas.has(chave);
  const container =
    kind === "space"
      ? state.spaces.find((s) => s.id === id)
      : kind === "folder"
        ? state.folders.find((f) => f.id === id)
        : state.lists.find((l) => l.id === id);

  // B38 — privado sem concessão: não existe para quem não alcança, nem as configurações.
  if (!container || !memberReachesContainer(state, memberId, kind, id)) {
    return <NaoEncontrado oQue={kind === "space" ? "Espaço" : kind === "folder" ? "Pasta" : "Lista"} />;
  }

  // What a List created right here would consume — resolved from this node,
  // never borrowed from some List below (a List that overrides would lie).
  const config = effectiveContainerConfig(state, kind, id);
  const path = config?.path ?? [];
  const ancestors = path.slice(0, -1);

  const hrefOf = (node: { readonly type: string; readonly id: string }): string =>
    node.type === "space"
      ? `/estrutura/espacos/${node.id}`
      : node.type === "folder"
        ? `/estrutura/pastas/${node.id}`
        : `/estrutura/listas/${node.id}`;

  const backHref = hrefOf({ type: kind, id });

  const abasVisiveis: ReadonlyArray<Aba> = abasDoNivel(kind).map(({ chave, rotulo }) => ({ chave, rotulo }));
  const trocarDeAba = (chave: string): void => {
    const proxima = new URLSearchParams(query.toString());
    proxima.set("aba", chave);
    router.replace(`${pathname}?${proxima}`, { scroll: false });
  };
  const criador = state.members.find((m) => m.id === container.createdBy.id)?.displayName ?? "Sistema";
  // A palavra do nível na pergunta de descartar ("nesta Subpasta", "neste Espaço").
  const palavra = palavraDoConteiner(kind, container);

  // C35 — o modelo de Tarefa é atributo nativo da Lista (irmão de `isPrivate`),
  // não aspecto herdável: muda só enquanto ela está vazia, contando a lixeira.
  const lista = kind === "list" && "modeloDeTarefa" in container ? container : undefined;
  // Sem a contagem não se sabe: o interruptor fica desabilitado, nunca liberado por falta de dado (T-18-43).
  const temTarefas = lista ? (contagemDaLista === undefined ? undefined : contagemDaLista.todas > 0) : false;
  // Virar conversacional com Formulário ativo é recusado pelo domínio: a
  // mesma frase desliga o Toggle antes do clique.
  const formularioSegura = lista !== undefined && lista.modeloDeTarefa !== "conversacional" && temFormularioAtivo(state, lista.id);
  const motivoDoModelo =
    temTarefas === undefined
      ? "Conferindo se a Lista tem Tarefas…"
      : temTarefas
        ? "O modelo de Tarefa não muda numa Lista que já tem Tarefas."
        : (useMayConfigureReason ?? (formularioSegura ? FORMULARIOS_ANTES_DO_MODELO : undefined));

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <>
            {ancestors.map((node) => (
              <span key={node.id}>
                <Link href={hrefOf(node)} className="hover:underline">
                  {node.name}
                </Link>
                {" › "}
              </span>
            ))}
            <Link href={backHref} className="hover:underline">
              {container.name}
            </Link>
          </>
        }
        title={`Configurações de ${container.name}`}
        seal={<StateSeal state={container.lifecycle} genero={kind === "space" ? "masculino" : "feminino"} />}
      />

      <Abas abas={abasVisiveis} ativa={aba} aoTrocar={trocarDeAba} rotulo="Configurações" idBase={ID_BASE} />

      <CorpoDeTela>
        {/* Terceira passada · P3-7 (U-223, U-274, r2-escritor-a-1-02): os avisos flutuam no pé do que se vê
            (`AvisosFlutuantes`, filho direto do corpo, como na Lista, na Pasta e na Lixeira). No fluxo, o aviso grudava
            sob o cabeçalho com a aba rolada até o Ciclo de vida, ou empurrava o cartão; o de Arquivar traz "Desfazer".
            Os editores das abas relatam por aqui (`report`), o das Visualizações também. */}
        <AvisosFlutuantes>
          {notice ? (
            <Toast
              key={notice.texto}
              tone="success"
              onDismiss={() => setNotice(null)}
              {...(notice.desfazer
                ? {
                    acao: (
                      <Button size="sm" variant="ghost" onClick={notice.desfazer}>
                        Desfazer
                      </Button>
                    ),
                  }
                : {})}
            >
              {notice.texto}
            </Toast>
          ) : null}
          {error ? (
            <Toast tone="error" onDismiss={() => setError(null)}>
              {error}
            </Toast>
          ) : null}
        </AvisosFlutuantes>

        <div className="max-w-3xl" role="tabpanel" id={idDoPainel(ID_BASE, aba)} aria-labelledby={idDaAba(ID_BASE, aba)}>
          {/* POSC-09 — nome, descrição, cor, privacidade; e o estado próprio. A aba Geral fica
              MONTADA (escondida) nas outras abas: trocar de aba não perde a edição a meio
              (WP4, escritor-A-12). O formulário segue o registro sozinho enquanto ninguém mexe. */}
          <div className="grid gap-3" hidden={aba !== "geral"}>
            <IdentidadeDoConteiner key={container.id} kind={kind} container={container} report={report} aoMudarPendencia={setPendente} />
            {/* 2.1.9 — quem criou: o Membro, ou "Sistema" quando o registro veio do próprio sistema. */}
            <p className="app-meta">Criado por {criador}</p>
            <CicloDeVidaDoConteiner kind={kind} container={container} report={report} />
          </div>

          {montada("status") ? (
            <div hidden={aba !== "status"}>
              {config === null ? (
                <EmptyState
                  compact
                  title="Este nível ainda não tem Conjunto de Status."
                  hint="O Espaço precisa definir um: sem isso nenhuma Lista abaixo recebe Tarefas."
                />
              ) : (
                <>
                  <CabecalhoDoAspecto tipo={kind} id={id} aspecto="statusSet" />
                  <StatusSetEditor
                    containerType={kind}
                    containerId={id}
                    own={container.statusSet !== undefined}
                    set={config.statusSet}
                    definedAtName={config.statusSetDefinedAt.name}
                    report={report}
                  />
                </>
              )}
            </div>
          ) : null}

          {aba === "funcionalidades" ? (
            config === null ? (
              <EmptyState compact title="Este nível ainda não tem Funcionalidades." hint="Falta um Conjunto de Status no Espaço." />
            ) : (
              <>
                <CabecalhoDoAspecto tipo={kind} id={id} aspecto="features" />
                <FeaturesEditor containerType={kind} containerId={id} features={config.features} own={container.features ?? {}} report={report} />
              </>
            )
          ) : null}

          {/* Campos e Tipos de Tarefa: UMA lista de cada (WP4, escritor-A-13 e trabalho-35). Antes a
              lista acumulada vinha em cima e o editor repetia os do nível embaixo, com dois vazios
              empilhados. Agora o editor mostra os definidos aqui e, numa régua própria, os herdados. */}
          {montada("campos") ? (
            <div className="grid gap-3" hidden={aba !== "campos"}>
              <CabecalhoDoAspecto tipo={kind} id={id} aspecto="fieldDefinitions" />
              <FieldDefinitionsEditor containerType={kind} containerId={id} report={report} />
            </div>
          ) : null}

          {montada("tipos-de-tarefa") ? (
            <div className="grid gap-3" hidden={aba !== "tipos-de-tarefa"}>
              <CabecalhoDoAspecto tipo={kind} id={id} aspecto="taskTypes" />
              <TaskTypesEditor containerType={kind} containerId={id} report={report} />
            </div>
          ) : null}

          {aba === "visualizacoes" ? (
            config === null ? (
              <EmptyState compact title="Este nível ainda não tem Visualizações padrão." hint="Falta um Conjunto de Status no Espaço." />
            ) : (
              <>
                <CabecalhoDoAspecto tipo={kind} id={id} aspecto="defaultViews" />
                {/* Revisão do P3-7 (U-223): o aviso das Visualizações também mora na camada flutuante (o `report` daqui). */}
                <EditorDeVisualizacoesPadrao tipo={kind} id={id} conversacional={lista?.modeloDeTarefa === "conversacional"} report={report} />
              </>
            )
          ) : null}

          {aba === "formularios" && kind === "list" ? <FormsEditor listId={id} bloqueio={useMayConfigureReason} report={report} /> : null}

          {aba === "modelo-e-canais" && lista ? (
            <div className="grid gap-3">
              <CaixaDeConfiguracoes
                rotulo="Modelo de Tarefa"
                linhas={[
                  {
                    chave: "conversacional",
                    titulo: "Tarefas conversacionais",
                    dica: "Cada Tarefa nasce de um Contato e traz a Conversa dele; a Lista tem acesso ao CRM. Desligado: Tarefa operacional, a padrão.",
                    icone: MessageSquare,
                    ligado: lista.modeloDeTarefa === "conversacional",
                    onChange: (ligado) =>
                      report(
                        run((data, me) => alterarModeloDaLista(data, me, lista.id, ligado ? "conversacional" : "operacional")),
                        ligado ? "Agora cada Tarefa desta Lista nasce de um Contato." : "As Tarefas desta Lista voltam ao modelo operacional.",
                      ),
                    ...(motivoDoModelo ? { motivo: motivoDoModelo } : {}),
                  },
                ]}
              />

              {lista.modeloDeTarefa === "conversacional" ? (
                <div className="grid gap-2">
                  {/* C36 — por onde a Lista atende, gravado na hora; a última conta não sai. */}
                  {(lista.canaisDeAtendimento ?? []).length === 0 ? (
                    <p role="status" className="app-sm rounded-[var(--r-controle)] px-3 py-2" style={{ background: "var(--aviso-lavado)", color: "var(--aviso)" }}>
                      {LISTA_SEM_CANAIS} Até lá, nenhuma Tarefa nasce nela.
                    </p>
                  ) : null}
                  <CanaisDeAtendimento
                    valor={lista.canaisDeAtendimento ?? []}
                    onChange={(ids) =>
                      report(
                        run((data, me) => definirCanaisDaLista(data, me, lista.id, ids, canaisDosIds(ids))),
                        "Canais de atendimento atualizados.",
                      )
                    }
                    onAdicionar={setAdicionando}
                    {...(useMayConfigureReason ? { motivo: useMayConfigureReason } : {})}
                    podeFicarVazio={(lista.canaisDeAtendimento ?? []).length === 0}
                    recente={recente}
                    ocupadoEm={(canal) => motivoDeCanalEmOutraLista(state, canal, lista.id)}
                  />
                  <AdicionarCanalDialog
                    {...(adicionando ? { tipo: adicionando } : {})}
                    open={adicionando !== null}
                    onClose={() => setAdicionando(null)}
                    jaLigados={lista.canaisDeAtendimento ?? []}
                    ocupadoEm={(canal) => motivoDeCanalEmOutraLista(state, canal, lista.id)}
                    onEscolher={(canalId) => {
                      setAdicionando(null);
                      const nome = canaisDaTabela.data?.itens.find((canal) => canal.id === canalId)?.nome ?? "O Canal";
                      report(
                        run((data, me) => {
                          const ids = [...(lista.canaisDeAtendimento ?? []).filter((id) => id !== canalId), canalId];
                          return definirCanaisDaLista(data, me, lista.id, ids, canaisDosIds(ids));
                        }),
                        `${nome} marcado nesta Lista.`,
                      );
                    }}
                  />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </CorpoDeTela>

      {/* U-225: a pergunta mora na raiz, fora do painel da aba (a Geral escondida tem `display: none` e esconderia o
          diálogo) e depois do corpo: é o último `aria-modal` e recebe o Esc e o Tab. O mesmo gesto e os mesmos nomes do
          descarte dos formulários do CRM; confirmar navega para onde a pessoa ia. */}
      <ConfirmDialog
        open={saindoPara !== null}
        title={TITULO_DO_DESCARTE}
        description={`O que você mudou ${palavra.feminino ? "nesta" : "neste"} ${palavra.nome} ainda não foi salvo e se perde ao sair.`}
        confirmLabel={CONFIRMAR_DESCARTE}
        cancelLabel={CONTINUAR_EDITANDO}
        destructive
        onConfirm={() => {
          const destino = saindoPara;
          setSaindoPara(null);
          // `router.push` não passa pelo clique nem por `navegar`: a guarda não pergunta de novo no caminho.
          if (destino) router.push(destino);
        }}
        onCancel={() => setSaindoPara(null)}
      />
    </div>
  );
}
