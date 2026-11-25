"use client";

/**
 * O Construtor de Agentes: dois painéis lado a lado, 38% e 62%, cada um com a
 * própria rolagem. Abaixo de 900px viram abas — a configuração nunca some.
 *
 * O rascunho vive aqui; publicar grava um Agente de verdade no Espaço de
 * Trabalho (Versão 1, em rascunho ou já ativo — D1) e, nas vezes seguintes,
 * uma Versão nova do mesmo. O estado do Agente existente muda na ficha.
 */

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useData, useRunConfirmado } from "@/dados/store";
import { ativarAgente, createAgent, publishAgentVersion } from "@n1/dominio/operations";
import { registrarGuardaDeSaida } from "@/features/shell/navegacao";
import { Button, ConfirmDialog } from "@/features/shell/ui";
import { semCodigoDeRegra } from "@/features/shell/sem-codigo";
import { AgentConfigPanel } from "./agent-config-panel";
import { AgentPreview, SegmentedControl, type PreviewMessage, type PreviewTab } from "./agent-preview";
import { acknowledgement, applyAnswer, isSkip, nextStep, questionFor } from "./build-assistant";
import { EMPTY_DRAFT, type BuilderDraft, type KnowledgeEntry } from "./state";

let sequencia = 0;
const novoId = () => `pv_${(sequencia += 1)}`;

/** O que a publicação leva — o avatar fica de fora, é prévia local. */
const publishable = (draft: BuilderDraft) => JSON.stringify({ ...draft, avatarUrl: null });

/**
 * WP6a (U-229) — a recusa de FORMA do servidor (`Entrada inválida para "createAgent"…`)
 * diz o nome interno da operação e não o que fazer. A frase vira o que a pessoa
 * entende; a recusa de regra (nome repetido, sem instruções) passa como veio.
 */
export function fraseDaRecusa(erro: string): string {
  return /^Entrada inválida para "/.test(erro)
    ? "O servidor não aceitou os dados do Agente. Confira o nome e as instruções e tente de novo."
    : semCodigoDeRegra(erro);
}

/** O destino, se ele leva a OUTRA página do app (a mesma página, com outra busca, não descarta o rascunho). */
function outraPagina(href: string): string | null {
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * WP6a (U-229) — sair pelo menu descartava o rascunho em silêncio. Com alteração não
 * salva, pede confirmação quem leva a OUTRA página: um clique num link do app (ouvido
 * aqui, na captura) e todo `navegar` da casca (o trilho, o atalho "/", "Minha conta":
 * `registrarGuardaDeSaida`). O `beforeunload` cuida de recarregar e fechar a aba, e o
 * Voltar do navegador, que não se cancela, encontra o rascunho guardado na aba.
 */
function destinoDoClique(event: MouseEvent): string | null {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const alvo = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(alvo instanceof HTMLAnchorElement) || alvo.target === "_blank" || alvo.hasAttribute("download")) return null;
  return outraPagina(alvo.href);
}

/*
  WP6a (U-229) — o Voltar do navegador é um `popstate` do App Router: não dispara
  `beforeunload` e não se cancela. Enquanto há alteração, o rascunho fica guardado
  NESTA aba (`sessionStorage`, uma chave por Agente aberto, sem o avatar, que é
  prévia local), e o Construtor que volta a abrir o recupera, dizendo que recuperou.
  "Sair sem salvar", "Descartar" e salvar apagam a guarda. Sem armazenamento (janela
  privada, cota), o Voltar perde o rascunho, como antes.
*/
const chaveDoRascunho = (editarId: string | null): string => `n1:construtor-de-agente:${editarId ?? "novo"}`;
const assinarNada = () => () => undefined;

function lerRascunhoGuardado(chave: string): string | null {
  try {
    return window.sessionStorage.getItem(chave);
  } catch {
    return null;
  }
}

function guardarRascunho(chave: string, draft: BuilderDraft | null): void {
  try {
    if (draft) window.sessionStorage.setItem(chave, JSON.stringify({ ...draft, avatarUrl: null }));
    else window.sessionStorage.removeItem(chave);
  } catch {
    // Sem armazenamento: o Voltar perde o rascunho, como antes.
  }
}

/** O guardado de volta ao formato do rascunho; o que não tem a forma (outra versão do app, texto estragado) é ignorado. */
function rascunhoDoTexto(texto: string): BuilderDraft | null {
  try {
    const lido = JSON.parse(texto) as unknown;
    if (lido === null || typeof lido !== "object") return null;
    const rascunho: BuilderDraft = { ...EMPTY_DRAFT, ...(lido as Partial<BuilderDraft>), avatarUrl: null };
    const textos = [rascunho.name, rascunho.description, rascunho.instructions, rascunho.modelId].every((v) => typeof v === "string");
    const listas = [rascunho.toolIds, rascunho.icebreakers, rascunho.knowledge, rascunho.accessPoints].every((v) => Array.isArray(v));
    return textos && listas ? rascunho : null;
  } catch {
    return null;
  }
}

/** A última Versão de um Agente, de volta ao formato do rascunho. */
function draftFromAgent(agent: {
  readonly name: string;
  readonly description: string;
  readonly versions: ReadonlyArray<{
    readonly instructions: string;
    readonly modelId: string;
    readonly allowedToolIds: readonly string[];
    readonly icebreakers?: readonly string[];
    readonly knowledgeSources?: ReadonlyArray<{ readonly kind: KnowledgeEntry["kind"]; readonly label: string }>;
    readonly responseFormat?: BuilderDraft["responseFormat"];
    readonly accessPoints?: BuilderDraft["accessPoints"];
  }>;
}): BuilderDraft {
  const v = agent.versions.at(-1);
  return {
    ...EMPTY_DRAFT,
    name: agent.name,
    description: agent.description,
    instructions: v?.instructions ?? "",
    modelId: v && v.modelId !== "padraoDaPlataforma" ? v.modelId : "",
    toolIds: v?.allowedToolIds ?? [],
    icebreakers: v?.icebreakers ?? [],
    knowledge: (v?.knowledgeSources ?? []).map((k, i) => ({ id: `ab_carregado_${i}`, kind: k.kind, label: k.label })),
    responseFormat: v?.responseFormat ?? "texto",
    accessPoints: v?.accessPoints ?? ["chat"],
  };
}

export function AgentBuilder() {
  const runConfirmado = useRunConfirmado();
  const router = useRouter();
  const agents = useData((data) => data.agents);
  // `?editar=<id>` abre um Agente existente no Construtor, com a última Versão carregada.
  const editarId = useSearchParams().get("editar");
  const editando = editarId ? agents.find((a) => a.id === editarId && a.lifecycle !== "naLixeira") : undefined;
  const [draft, setDraft] = useState<BuilderDraft>(() => (editando ? draftFromAgent(editando) : EMPTY_DRAFT));
  // A referência do que está publicado; `dirty` é o rascunho ter se afastado dela.
  // WP6a (U-153): um Agente novo compara com o formulário em branco, não com
  // "nada": o formulário vazio não tem "Alterações não publicadas".
  const [publicado, setPublicado] = useState<string | null>(() => (editando ? publishable(draftFromAgent(editando)) : null));
  const dirty = publishable(draft) !== (publicado ?? publishable(EMPTY_DRAFT));
  // O destino de um clique num link do app enquanto há alteração não salva (WP6a, U-229).
  const [saindoPara, setSaindoPara] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState<string | null>(null);
  const [agentId, setAgentId] = useState<string | null>(editando?.id ?? null);
  const [pulouQuebraGelo, setPulouQuebraGelo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<PreviewTab>("previsualizar");
  const [messages, setMessages] = useState<readonly PreviewMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [buildMessages, setBuildMessages] = useState<readonly PreviewMessage[]>([]);
  const [building, setBuilding] = useState(false);

  // O rascunho guardado nesta aba (U-229): lido só no navegador, depois da hidratação (no servidor, nada).
  const chave = chaveDoRascunho(agentId ?? editarId);
  const guardado = useSyncExternalStore(assinarNada, () => lerRascunhoGuardado(chave), () => null);
  // A pessoa já mexeu no formulário: o guardado não passa por cima, e cada mudança vai à guarda.
  const [tocado, setTocado] = useState(false);
  // "nenhuma": ainda não olhou; "avisando": recuperou e diz; "feita": nada (mais) a dizer.
  const [recuperacao, setRecuperacao] = useState<"nenhuma" | "avisando" | "feita">("nenhuma");
  const referencia = publicado ?? publishable(EMPTY_DRAFT);
  if (guardado !== null && recuperacao === "nenhuma" && !tocado) {
    // O ajuste de estado durante a renderização, como o `usePresenca`: sem `setState` dentro de efeito.
    const lido = rascunhoDoTexto(guardado);
    const diferente = lido !== null && publishable(lido) !== referencia;
    setRecuperacao(diferente ? "avisando" : "feita");
    if (diferente) setDraft(lido);
  }
  useEffect(() => {
    if (tocado) guardarRascunho(chave, dirty ? draft : null);
  }, [chave, tocado, dirty, draft]);

  const alterar = (patch: Partial<BuilderDraft>) => {
    setDraft((atual) => ({ ...atual, ...patch }));
    setTocado(true);
    if (recuperacao === "avisando") setRecuperacao("feita");
    setError(null);
    if (!Object.keys(patch).every((k) => k === "avatarUrl")) setPublished(null);
  };

  /** "Descartar" o recuperado: o formulário volta ao que está publicado (ou ao branco), e a guarda some. */
  const descartarRecuperado = () => {
    const doAgente = agents.find((a) => a.id === agentId);
    setDraft(doAgente ? draftFromAgent(doAgente) : EMPTY_DRAFT);
    setRecuperacao("feita");
    guardarRascunho(chave, null);
  };

  // Recarregar ou fechar a aba com rascunho pendente pede confirmação do
  // navegador; um link do app (a trilha, a ficha) e todo `navegar` da casca (o
  // trilho, o atalho "/", "Minha conta") pedem a do próprio app.
  useEffect(() => {
    if (!dirty || publishing) return;
    const guarda = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const aoClicar = (event: MouseEvent) => {
      const destino = destinoDoClique(event);
      if (!destino) return;
      event.preventDefault();
      event.stopPropagation();
      setSaindoPara(destino);
    };
    window.addEventListener("beforeunload", guarda);
    document.addEventListener("click", aoClicar, true);
    const soltar = registrarGuardaDeSaida((href) => {
      const destino = outraPagina(href);
      if (!destino) return false;
      setSaindoPara(destino);
      return true;
    });
    return () => {
      window.removeEventListener("beforeunload", guarda);
      document.removeEventListener("click", aoClicar, true);
      soltar();
    };
  }, [dirty, publishing]);

  const motivoDeBloqueio =
    draft.name.trim() === ""
      ? "Dê um nome ao agente."
      : draft.instructions.trim() === ""
        ? "Escreva as instruções: sem elas o agente não sabe o que fazer."
        : draft.accessPoints.length === 0
          ? "Escolha ao menos um ponto de acesso."
          : !dirty
            ? "Nada alterado desde a última publicação."
            : undefined;

  // A Versão que a próxima publicação recebe: o rótulo do botão no modo existente.
  const proximaVersao = (agents.find((a) => a.id === agentId)?.versions.at(-1)?.number ?? 0) + 1;

  /**
   * Agente novo: `ativar` decide entre rascunho e ativo (D1). Existente: só a Versão seguinte.
   *
   * WP6a (U-229): o servidor só aceita `createAgent(rascunho)`, sem o segundo
   * argumento, e recusava TODA criação pela tela. O Agente nasce em rascunho e,
   * quando a pessoa pede "Publicar e ativar", é ativado DEPOIS, pela operação
   * própria (`ativarAgente`), com o id que o servidor deu (checklist E1): o id
   * da cópia local pode ser de outro registro. Sem atraso fabricado: o botão
   * fica em "Publicando…" enquanto o servidor não responde (lei 4).
   */
  const publicar = (ativar: boolean) => {
    if (publishing || motivoDeBloqueio) return;
    setError(null);
    const entrada = {
      name: draft.name,
      description: draft.description,
      instructions: draft.instructions,
      modelId: draft.modelId,
      allowedToolIds: draft.toolIds,
      icebreakers: draft.icebreakers,
      knowledgeSources: draft.knowledge.map((k) => ({ kind: k.kind, label: k.label })),
      responseFormat: draft.responseFormat,
      accessPoints: draft.accessPoints,
    };
    const gravado = publishable(draft);
    const { local, confirmado } = runConfirmado((data, id) =>
      agentId ? publishAgentVersion(data, id, agentId, entrada) : createAgent(data, id, entrada),
    );
    if (!local.ok) {
      setError(fraseDaRecusa(local.error));
      return;
    }
    setPublishing(true);
    void confirmado.then(async (result) => {
      if (!result.ok) {
        setPublishing(false);
        setError(fraseDaRecusa(result.error));
        return;
      }
      const numero = result.value.versions.at(-1)?.number ?? 1;
      // Gravado no servidor: a guarda da aba some (a chave de antes; a de depois é a do Agente criado).
      guardarRascunho(chave, null);
      setAgentId(result.value.id);
      setPublicado(gravado);
      if (agentId) {
        setPublishing(false);
        setPublished(`Publicado: ${result.value.name} · versão ${numero}`);
        return;
      }
      if (!ativar) {
        setPublishing(false);
        setPublished("Agente criado em rascunho · abra a ficha para ativar");
        return;
      }
      const novo = result.value.id;
      const ativacao = runConfirmado((data, id) => ativarAgente(data, id, novo));
      const ativado = ativacao.local.ok ? await ativacao.confirmado : ativacao.local;
      setPublishing(false);
      if (ativado.ok) {
        setPublished(`Agente ativado · versão ${numero}`);
      } else {
        // O Agente já existe: o que falhou foi só a ativação, e a ficha a refaz.
        setPublished("Agente criado em rascunho · abra a ficha para ativar");
        setError(`O Agente foi criado, mas não foi ativado: ${fraseDaRecusa(ativado.error)}`);
      }
    });
  };

  const enviar = (texto: string) => {
    setMessages((atual) => [...atual, { id: novoId(), role: "usuario", text: texto }]);
    setLoading(true);
    window.setTimeout(() => {
      setMessages((atual) => [
        ...atual,
        {
          id: novoId(),
          role: "agente",
          text: `Recebi: “${texto}”. Nesta pré-visualização o agente ainda não responde de verdade: a sua mensagem fica aqui para você ver o caminho da conversa. ${
            draft.instructions.trim() ? "As instruções atuais valeriam para a resposta." : "Sem instruções, ele não teria como responder."
          }`,
        },
      ]);
      setLoading(false);
    }, 900);
  };

  /*
    O assistente de construção: cada resposta vai para o campo que faltava e
    a pergunta seguinte já reflete o rascunho novo. Abrir a aba pela primeira
    vez faz ele perguntar antes de a pessoa escrever.
  */
  const abrirAba = (proxima: PreviewTab) => {
    setTab(proxima);
    if (proxima === "construir" && buildMessages.length === 0) {
      setBuildMessages([{ id: novoId(), role: "agente", text: questionFor(nextStep(draft, pulouQuebraGelo)) }]);
    }
  };

  const construir = (texto: string) => {
    setBuildMessages((atual) => [...atual, { id: novoId(), role: "usuario", text: texto }]);
    setBuilding(true);
    const etapa = nextStep(draft, pulouQuebraGelo);
    const novo = applyAnswer(draft, etapa, texto);
    if (novo !== draft) alterar(novo);
    const pulou = pulouQuebraGelo || (etapa === "quebraGelos" && isSkip(texto));
    if (pulou !== pulouQuebraGelo) setPulouQuebraGelo(pulou);
    window.setTimeout(() => {
      const seguinte = nextStep(novo, pulou);
      const fala = [acknowledgement(etapa, novo), etapa === "pronto" ? "" : questionFor(seguinte)]
        .filter(Boolean)
        .join(" ");
      setBuildMessages((atual) => [...atual, { id: novoId(), role: "agente", text: fala }]);
      setBuilding(false);
    }, 500);
  };

  return (
    <div className="agent-builder flex h-full min-h-0 flex-col gap-2 bg-[var(--ab-fundo)] p-3 text-[var(--ab-texto)]">
      {/* Abaixo de 900px, o controle de abas mora aqui, acima dos dois painéis: só ali "Configurar" troca o painel. */}
      <div className="shrink-0 min-[900px]:hidden">
        <SegmentedControl value={tab} onChange={abrirAba} />
      </div>
      <ConfirmDialog
        open={saindoPara !== null}
        title="Sair sem salvar o agente?"
        description="O que você preencheu neste agente ainda não foi salvo e se perde ao sair."
        confirmLabel="Sair sem salvar"
        cancelLabel="Continuar editando"
        destructive
        onConfirm={() => {
          const destino = saindoPara;
          setSaindoPara(null);
          // Saiu sem salvar de propósito: o Construtor que abrir depois não recupera este rascunho.
          guardarRascunho(chave, null);
          // `router.push` não passa pelo clique nem por `navegar`: a guarda não pergunta de novo no caminho.
          if (destino) router.push(destino);
        }}
        onCancel={() => setSaindoPara(null)}
      />
      {recuperacao === "avisando" ? (
        <p role="status" className="app-sm flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-[var(--r-controle)] px-3 py-1.5" style={{ background: "var(--info-lavado)", color: "var(--info)" }}>
          Recuperamos o que você preencheu neste agente e não salvou.
          <Button size="sm" variant="ghost" onClick={descartarRecuperado}>
            Descartar
          </Button>
        </p>
      ) : null}

      <div className="grid min-h-0 flex-1 gap-2 min-[900px]:grid-cols-[38fr_62fr]">
        <div className={`min-h-0 ${tab === "configurar" ? "" : "hidden"} min-[900px]:block`}>
          <AgentConfigPanel
            draft={draft}
            onChange={alterar}
            dirty={dirty}
            publishing={publishing}
            published={published}
            onPublish={() => publicar(true)}
            onSaveDraft={() => publicar(false)}
            modo={agentId ? "existente" : "novo"}
            proximaVersao={proximaVersao}
            {...(motivoDeBloqueio ? { publishDisabledReason: motivoDeBloqueio } : {})}
            error={error}
            publishedAgentId={agentId}
          />
        </div>
        <div className={`min-h-0 ${tab === "configurar" ? "hidden" : ""} min-[900px]:block`}>
          <AgentPreview
            agentName={draft.name}
            messages={tab === "construir" ? buildMessages : messages}
            loading={tab === "construir" ? building : loading}
            onSend={tab === "construir" ? construir : enviar}
            tab={tab}
            onTab={abrirAba}
            showControl
            mode={tab === "construir" ? "construir" : "previsualizar"}
          />
        </div>
      </div>
    </div>
  );
}
