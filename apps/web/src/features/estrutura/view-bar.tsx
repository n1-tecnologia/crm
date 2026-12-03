"use client";

/**
 * Fase 4 — filtros, ordenação e Visualizações salvas de uma Lista. O filtro
 * vive no estado da tela; salvar grava uma Visualização (pessoal ou da Lista)
 * que quem abre lê pelas próprias permissões — a Lista já veio filtrada pelo
 * que este Membro alcança antes de chegar aqui.
 *
 * Segunda passada (G2):
 * - U-246: a barra de Visualizações não é mais uma segunda faixa abaixo da de
 *   criação. `useBarraDeVisualizacoes` devolve as PEÇAS: os `controles` (os
 *   chips, "Filtros", "Salvar Visualização" e "Limpar"), que a página põe na
 *   MESMA barra da criação (uma barra, uma altura); o `painel` dos filtros, que
 *   ela põe por cima do corpo; e os `dialogos`, que ela desenha FORA da barra
 *   (a barra sobe na chegada da tela com `transform`, e um diálogo `fixed` dentro
 *   dela ficaria preso, Lei 2). "Salvar Visualização" só aparece quando o filtro
 *   ou a ordem mudaram (e nunca numa Lista fora do ativo, U-263).
 * - U-193: com o painel controlado pela lente financeira (`panelOpen`), o painel
 *   não repete a busca (a barra da lente tem a dela) nem "Só vencidas" (é o
 *   cartão Vencidas). O chip de uma Visualização mostra só o nome, e "padrão"
 *   quando é; o tipo e de quem ela é vão para a dica e o leitor de tela. O painel
 *   aberto flutua sobre a tabela (não a empurra) e fecha pelo Esc ou por um
 *   clique fora dele.
 * - Revisão da segunda passada: o painel que flutua é SÓLIDO (`painelFlutuante`:
 *   o `.painel` comum é quase transparente, e as linhas apareciam através dele);
 *   o Esc o fecha também com o foco no "Filtros" (que fica fora do painel) ou em
 *   lugar nenhum, depois de um seletor aberto e de um diálogo; salvar uma
 *   Visualização leva o foco ao chip dela ("Salvar Visualização" some no mesmo
 *   gesto, e o foco caía no `<body>`); e, na lente, "Só vencidas" e "Buscar"
 *   voltam ao painel quando o filtro deles está ligado (uma Visualização salva
 *   antes, como "Minhas vencidas"), para dar para ver e desligar.
 * - Terceira passada (P3-4): fora da lente, a busca fica à vista nos controles
 *   ("Buscar nesta Lista", U-033) e o painel não a repete; na lente
 *   (`controlesNoPainel`), as Visualizações moram dentro do painel, e a barra
 *   dela não muda ao abrir nem ao filtrar (r2-fin-2-01).
 *
 * `ViewBar` continua: desenha as três peças juntas, como antes.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Bookmark, SlidersHorizontal } from "lucide-react";
import { useData, useRun, useSession } from "@/dados/store";
import {
  deleteView,
  saveView,
  setDefaultView,
  viewsFor,
} from "@n1/dominio/operations";
import { containerAdminRefusal, effectiveListConfig } from "@n1/dominio/derive";
import { PRIORITY_LABEL, STATUS_CATEGORY_LABEL } from "@/features/shell/format";
import {
  ActionMenu,
  Button,
  ConfirmDialog,
  Field,
  Icone,
  Painel,
  Select,
  TextInput,
  Toggle,
} from "@/features/shell/ui";
import type { Priority, StatusCategory, View, ViewFilters } from "@n1/dominio/types";
import { abaDaView, ROTULO_DA_ABA, type TipoDeAba } from "./tipo-de-visualizacao";

type Report = (
  result: { ok: boolean; error?: string },
  message: string,
) => void;

export const FILTRO_VAZIO: ViewFilters = {};

export interface PropsDaBarraDeVisualizacoes {
  readonly listId: string;
  readonly filters: ViewFilters;
  readonly sortBy: View["sortBy"] | undefined;
  /** RELO-05 — o tipo da aba aberta agora: a Visualização salva o lembra. */
  readonly kind: View["kind"];
  /**
   * D-06 — as abas que a Lista mostra agora (as Visualizações padrão herdadas,
   * filtradas pela lente). Uma Visualização salva de tipo fora delas some da
   * barra e volta junto com o tipo; nada é apagado nem migrado.
   */
  readonly abas: readonly TipoDeAba[];
  readonly onFilters: (next: ViewFilters) => void;
  readonly onSort: (next: View["sortBy"] | undefined) => void;
  readonly activeViewId: string | null;
  readonly onOpenView: (view: View | null) => void;
  readonly report: Report;
  /** Quando a tela controla o painel de filtros por fora (barra financeira), o botão próprio some. */
  readonly panelOpen?: boolean;
  /**
   * Onde o foco vai depois do "Limpar" quando o "Filtros" não mora aqui (`panelOpen` vem de fora): a
   * tela aponta o dela. Sem isto, o "Limpar" sumia com o foco e ele caía no <body> (trabalho-40).
   */
  readonly aoFocarFiltros?: () => void;
  /** Com o painel controlado por fora: o Esc e o clique fora dele pedem para fechá-lo. */
  readonly aoFecharPainel?: () => void;
  /** O id do painel, para o "Filtros" de fora apontar para ele (`aria-controls`); sem ele, um id próprio. */
  readonly idDoPainel?: string;
  /** Falso numa Lista fora do ativo (U-263): uma Visualização nova não se salva ali. */
  readonly podeSalvar?: boolean;
  /** O painel flutua sobre o corpo (a página da Lista): o fundo é opaco, para a tabela não aparecer através dele. */
  readonly painelFlutuante?: boolean;
  /**
   * Terceira passada · P3-4 (r2-fin-2-01): as Visualizações moram DENTRO do painel dos filtros, e a barra de quem
   * chama não muda ao abrir, fechar ou filtrar (`controles` volta nulo). Os chips ficam no topo do painel, dentro do
   * grupo "Filtros" (o clique fora já o respeita), e "Salvar Visualização" e "Limpar" numa fileira no fim dele (aparecer
   * não empurra os campos de cima). Só a lente financeira passa: lá os chips entravam no fim da barra da lente ao abrir
   * "Filtros", a barra quebrava em duas linhas, e o clique em "Todo o período" fechava o painel e o seletor saía de baixo
   * do ponteiro antes do clique. Fechado com filtro ligado, quem diz que há filtro é o "Filtros (N)" da barra da lente.
   */
  readonly controlesNoPainel?: boolean;
}

export interface PecasDaBarraDeVisualizacoes {
  /** Os chips, "Filtros", "Salvar Visualização" e "Limpar": um fragmento, para morar na barra de quem chama. */
  readonly controles: ReactNode;
  /** O painel dos filtros aberto (ou `null`), para quem chama pôr por cima do corpo. */
  readonly painel: ReactNode;
  /** Os diálogos de salvar e excluir, que moram FORA da barra (Lei 2). */
  readonly dialogos: ReactNode;
  /** Há algum controle a desenhar? (Sem chip, sem "Filtros" próprio, sem nada mudado: a barra fica sem eles.) */
  readonly temControles: boolean;
}

export function useBarraDeVisualizacoes({
  listId,
  filters,
  sortBy,
  kind,
  abas,
  onFilters,
  onSort,
  activeViewId,
  onOpenView,
  report,
  panelOpen,
  aoFocarFiltros,
  aoFecharPainel,
  idDoPainel,
  podeSalvar = true,
  painelFlutuante = false,
  controlesNoPainel = false,
}: PropsDaBarraDeVisualizacoes): PecasDaBarraDeVisualizacoes {
  const run = useRun();
  const state = useData((data) => data);
  const { memberId } = useSession();
  const [salvando, setSalvando] = useState(false);
  const [nome, setNome] = useState("");
  const [compartilhada, setCompartilhada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const [abertoLocal, setAbertoLocal] = useState(false);
  const botaoDosFiltros = useRef<HTMLButtonElement>(null);
  const painelRef = useRef<HTMLDivElement>(null);
  /** O nome de cada chip de Visualização, por id: o foco vai ao da recém-salva. */
  const chips = useRef(new Map<string, HTMLButtonElement>());
  /** A Visualização recém-salva cujo chip recebe o foco depois do desenho (o "Salvar Visualização" sumiu com ele). */
  const focarAposSalvar = useRef<string | null>(null);
  const idProprio = useId();
  const idPainel = idDoPainel ?? `${idProprio}-filtros`;
  const controlado = panelOpen !== undefined;
  const aberto = panelOpen ?? abertoLocal;

  const todas = viewsFor(state, memberId, listId);
  // Só leitura (T-10-26): esconder não é apagar — `state.views` segue com todas.
  const views = todas.filter((v) => abas.includes(abaDaView(v.kind)));
  // A salva ativa cujo tipo saiu das abas (outro Membro mudou o Espaço): a seleção limpa, sem aviso.
  const ativaEscondida = activeViewId !== null && todas.some((v) => v.id === activeViewId) && !views.some((v) => v.id === activeViewId);
  useEffect(() => {
    if (!ativaEscondida) return;
    onFilters(FILTRO_VAZIO);
    onSort(undefined);
    onOpenView(null);
  }, [ativaEscondida, onFilters, onSort, onOpenView]);

  /** Fechar o painel: o de fora pede à tela; o daqui fecha sozinho. `devolverFoco`, no Esc: o foco volta ao "Filtros". */
  const fecharPainel = (devolverFoco: boolean) => {
    if (controlado) aoFecharPainel?.();
    else setAbertoLocal(false);
    if (!devolverFoco) return;
    if (botaoDosFiltros.current) botaoDosFiltros.current.focus();
    else aoFocarFiltros?.();
  };
  // O painel flutua sobre a tabela: um clique fora dele (e fora do "Filtros" que o abre) o fecha.
  const fecharPorFora = useRef(fecharPainel);
  useEffect(() => {
    fecharPorFora.current = fecharPainel;
  });
  useEffect(() => {
    if (!aberto) return;
    const aoApertar = (evento: PointerEvent) => {
      const alvo = evento.target;
      if (!(alvo instanceof Node)) return;
      if (painelRef.current?.contains(alvo)) return;
      // O gatilho alterna sozinho; e um diálogo aberto por cima (o de salvar) não é "fora".
      if (alvo instanceof Element && (alvo.closest(`[aria-controls="${idPainel}"]`) || alvo.closest('[aria-modal="true"]'))) return;
      fecharPorFora.current(false);
    };
    /*
     * O Esc com o foco FORA do painel: no "Filtros" que o abriu (o foco fica nele ao abrir) ou em lugar nenhum. Dentro
     * do painel, quem fecha é o `onKeyDown` dele, que já pede o Esc para si (`preventDefault`). O Esc é em camadas: o de
     * um seletor ou de um diálogo é deles, e qualquer outro foco (a tabela, a barra) segue com o seu Esc.
     */
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape" || evento.defaultPrevented) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const alvo = evento.target;
      const noGatilho = alvo instanceof Element && alvo.closest(`[aria-controls="${idPainel}"]`) !== null;
      const semFoco = alvo === document.body || alvo === document.documentElement;
      if (!noGatilho && !semFoco) return;
      evento.preventDefault();
      fecharPorFora.current(true);
    };
    document.addEventListener("pointerdown", aoApertar);
    document.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("pointerdown", aoApertar);
      document.removeEventListener("keydown", aoTeclar);
    };
  }, [aberto, idPainel]);

  // Depois de salvar, o foco vai ao chip da Visualização salva (ou, sem chip à vista, ao "Filtros").
  useEffect(() => {
    const id = focarAposSalvar.current;
    if (id === null) return;
    focarAposSalvar.current = null;
    const chip = chips.current.get(id);
    if (chip) chip.focus();
    else if (botaoDosFiltros.current) botaoDosFiltros.current.focus();
    else aoFocarFiltros?.();
  });

  const administra = containerAdminRefusal(state, memberId, "list", listId);
  const membros = state.members.filter((m) => m.state === "ativo");
  const statusOptions = [
    ...(effectiveListConfig(state, listId)?.statusSet.definitions ?? []),
  ]
    .sort((a, b) => a.order - b.order)
    .map((d) => ({ value: d.id, label: d.name }));
  const tags = state.tags.filter((t) => t.lifecycle === "ativo");
  const ativos = Object.entries(filters).filter(
    ([, v]) => v !== undefined && v !== "" && v !== false,
  ).length;
  /*
   * Na lente (painel controlado por fora), a busca e "Só vencidas" moram na barra dela e no cartão Vencidas. Ligados
   * (uma Visualização salva antes, "Minhas vencidas"), eles voltam ao painel: só o "Filtros (1)" e o "Limpar" diziam que
   * havia um filtro, sem um controle à vista para desligá-lo. Uma vez à vista, ficam até o painel fechar: desligar um
   * deles não o tira debaixo do foco.
   */
  const buscaLigada = (filters.text ?? "") !== "";
  const vencidasLigada = filters.overdue === true;
  const [presosNoPainel, setPresosNoPainel] = useState({ busca: false, vencidas: false });
  if (aberto && ((buscaLigada && !presosNoPainel.busca) || (vencidasLigada && !presosNoPainel.vencidas))) {
    setPresosNoPainel({ busca: presosNoPainel.busca || buscaLigada, vencidas: presosNoPainel.vencidas || vencidasLigada });
  } else if (!aberto && (presosNoPainel.busca || presosNoPainel.vencidas)) {
    setPresosNoPainel({ busca: false, vencidas: false });
  }
  /*
   * Terceira passada · P3-4 (U-033): fora da lente, a busca da Lista fica À VISTA na barra ("Buscar nesta Lista"), e não
   * mais só dentro do painel, que começa fechado: o único campo de texto à vista era o "Nova Tarefa", que cria uma
   * Tarefa no Enter. É o mesmo `filters.text` e o mesmo `set` de antes. No painel, a busca fica só na lente (a dela é a
   * da barra da lente, e ela volta ao painel quando uma Visualização salva a traz ligada), e o "Filtros (N)" deixa de
   * contar o texto quando a busca mora na barra ("Limpar" e "Salvar Visualização" continuam contando todos os filtros).
   */
  const buscaNaBarra = !controlado;
  const mostraBusca = controlado && (buscaLigada || presosNoPainel.busca);
  const mostraSoVencidas = !controlado || vencidasLigada || presosNoPainel.vencidas;
  const ativosNoPainel = buscaNaBarra && buscaLigada ? ativos - 1 : ativos;
  // U-246: salvar só tem sentido quando há o que guardar — um filtro ou uma ordem que não é a de uma Visualização aberta.
  const mudou = activeViewId === null && (ativos > 0 || sortBy !== undefined);
  const mostraSalvar = podeSalvar && mudou;
  const aExcluir = views.find((v) => v.id === excluindo);
  const set = (patch: Partial<ViewFilters>) =>
    onFilters({ ...filters, ...patch });

  const dialogos = (
    <>
      <ConfirmDialog
        modo="formulario"
        open={salvando}
        title="Salvar Visualização"
        description={`Guarda ${ROTULO_DA_ABA[abaDaView(kind)]}, o filtro e a ordenação atuais com um nome. Compartilhada, aparece para quem abre esta Lista, e cada pessoa vê só o que alcança.`}
        confirmLabel="Salvar"
        {...(nome.trim() === ""
          ? { confirmDisabledReason: "Dê um nome à Visualização." }
          : {})}
        onConfirm={() => {
          const result = run((data, me) =>
            saveView(data, me, {
              listId,
              name: nome,
              kind,
              filters,
              ...(sortBy ? { sortBy } : {}),
              shared: compartilhada,
            }),
          );
          if (result.ok) {
            report(result, `Visualização “${nome.trim()}” salva.`);
            // Aberta, ela tira o "Salvar Visualização" da barra (nada mais mudou): o foco vai ao chip dela, não ao <body>.
            focarAposSalvar.current = result.value.id;
            onOpenView(result.value);
            setSalvando(false);
            setNome("");
            setErro(null);
          } else {
            setErro(result.error);
          }
        }}
        onCancel={() => {
          setSalvando(false);
          setErro(null);
        }}
      >
        <div className="grid gap-2">
          {erro ? (
            <p
              role="alert"
              className="app-base rounded-[var(--r-controle)] px-3 py-2"
              style={{ background: "var(--erro-lavado)", color: "var(--erro)" }}
            >
              {erro}
            </p>
          ) : null}
          <Field label="Nome">
            {(id) => (
              <TextInput
                id={id}
                value={nome}
                onChange={setNome}
                placeholder="Ex.: Minhas vencidas"
              />
            )}
          </Field>
          <span className="app-base flex items-center gap-2" style={{ color: "var(--texto)" }}>
            <Toggle
              checked={compartilhada}
              onChange={setCompartilhada}
              labelledBy="visualizacao-compartilhada"
              disabled={administra !== undefined}
            />
            <span id="visualizacao-compartilhada" title={administra ?? ""}>
              Compartilhada com quem abre a Lista
              {administra ? ` (${administra})` : ""}
            </span>
          </span>
        </div>
      </ConfirmDialog>
      <ConfirmDialog
        open={excluindo !== null}
        title={`Excluir a Visualização “${aExcluir?.name ?? ""}”?`}
        description={
          aExcluir?.ownerKind === "container"
            ? "Ela some para todos que abrem esta Lista. As Tarefas não mudam."
            : "Ela é só sua. As Tarefas não mudam."
        }
        confirmLabel="Excluir"
        destructive
        onConfirm={() => {
          if (excluindo) {
            report(
              run((data, me) => deleteView(data, me, excluindo)),
              "Visualização excluída.",
            );
            if (activeViewId === excluindo) onOpenView(null);
          }
          setExcluindo(null);
        }}
        onCancel={() => setExcluindo(null)}
      />
    </>
  );

  // r2-fin-2-01: só com o painel controlado por fora (a lente) as Visualizações vão para dentro dele.
  const visualizacoesNoPainel = controlesNoPainel && controlado;

  const chipsDasVisualizacoes = (
    <>
      {views.map((view) => {
        const podeEditar =
          view.ownerKind === "member"
            ? view.ownerId === memberId
            : administra === undefined;
        const ativa = activeViewId === view.id;
        // U-193: o chip diz só o nome (e "padrão"); o tipo e de quem ela é ficam na dica e no leitor de tela.
        const deQuem = view.ownerKind === "container" ? (view.isDefault ? "padrão da Lista" : "da Lista") : "minha";
        return (
          // A Visualização é um chip de duas partes: o nome (aplica/desaplica) e o menu de ações.
          <span
            key={view.id}
            className="inline-flex items-center rounded-[var(--r-pilula)] pr-0.5"
            style={{
              height: "var(--controle-h-sm)",
              border: `1px solid ${ativa ? "var(--linha-acento)" : "var(--linha-forte)"}`,
              background: ativa ? "var(--acento-lavado)" : undefined,
            }}
          >
            <button
              ref={(no) => {
                if (no) chips.current.set(view.id, no);
                else chips.current.delete(view.id);
              }}
              type="button"
              aria-pressed={ativa}
              onClick={() => onOpenView(ativa ? null : view)}
              title={`${ROTULO_DA_ABA[abaDaView(view.kind)]} · ${deQuem}`}
              className="app-sm flex h-full items-center gap-1 rounded-l-[var(--r-pilula)] pl-3 pr-1 transition-colors hover:bg-[var(--superficie-hover)]"
              style={{ color: "var(--texto)" }}
            >
              {view.name}
              {view.ownerKind === "container" && view.isDefault ? <span className="app-meta">· padrão</span> : null}
              <span className="sr-only">{`, ${ROTULO_DA_ABA[abaDaView(view.kind)]}, ${view.ownerKind === "container" ? "da Lista" : "minha"}`}</span>
            </button>
            <ActionMenu
              label={`Ações de ${view.name}`}
              items={[
                ...(view.ownerKind === "container"
                  ? [
                      {
                        label: view.isDefault
                          ? "Deixar de ser padrão"
                          : "Tornar padrão da Lista",
                        onSelect: () => {
                          // A operação muda o objeto no lugar: a frase é decidida antes de rodar.
                          const eraPadrao = view.isDefault;
                          report(
                            run((data, me) =>
                              setDefaultView(data, me, view.id, !eraPadrao),
                            ),
                            eraPadrao
                              ? "Deixou de ser a padrão."
                              : "Agora é a padrão da Lista: abre aplicada para quem entrar nela.",
                          );
                        },
                        ...(podeEditar
                          ? {}
                          : { disabledReason: administra ?? "" }),
                      },
                    ]
                  : []),
                {
                  label: "Excluir",
                  destructive: true,
                  onSelect: () => setExcluindo(view.id),
                  ...(podeEditar
                    ? {}
                    : {
                        disabledReason:
                          view.ownerKind === "member"
                            ? "Esta Visualização é de outro Membro."
                            : (administra ?? ""),
                      }),
                },
              ]}
            />
          </span>
        );
      })}
    </>
  );
  const salvar = mostraSalvar ? (
    <Button size="sm" icon={<Icone de={Bookmark} tamanho="xs" />} onClick={() => setSalvando(true)}>
      Salvar Visualização
    </Button>
  ) : null;
  const limpar =
    ativos > 0 || sortBy ? (
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          onFilters(FILTRO_VAZIO);
          onSort(undefined);
          onOpenView(null);
          // trabalho-40 — o "Limpar" some ao limpar: o foco vai para os Filtros, não para o <body>. Sem o
          // botão daqui (a barra financeira controla o painel), para o Filtros que a tela apontar.
          if (botaoDosFiltros.current) botaoDosFiltros.current.focus();
          else aoFocarFiltros?.();
        }}
      >
        Limpar
      </Button>
    ) : null;

  const controles = visualizacoesNoPainel ? null : (
    <>
      {/* U-033: a busca à vista, fora da lente. Sem `data-atalho-busca` nem a tecla "/": o "/" da Lista continua sendo o
          da busca global (a regra do WP2 em `features/shell/barra-global.tsx`). O texto à vista é o nome dela (revisão
          do P3-4, WCAG 2.5.3): quem usa comando de voz diz o que vê ("Buscar pelo título" não estava no nome). */}
      {buscaNaBarra ? (
        <div className="w-56">
          <label htmlFor={`${idProprio}-busca`} className="sr-only">
            Buscar nesta Lista
          </label>
          <TextInput
            id={`${idProprio}-busca`}
            size="sm"
            type="search"
            value={filters.text ?? ""}
            onChange={(text) => set({ text: text || undefined })}
            placeholder="Buscar nesta Lista"
          />
        </div>
      ) : null}
      {chipsDasVisualizacoes}
      {/* WP4 (escritor-A-27) — a barra tem uma altura só: todo botão aqui é pequeno. */}
      {!controlado ? (
        <Button
          ref={botaoDosFiltros}
          size="sm"
          icon={<Icone de={SlidersHorizontal} tamanho="xs" />}
          onClick={() => setAbertoLocal((v) => !v)}
          aria-expanded={aberto}
          aria-controls={idPainel}
        >
          {aberto
            ? "Ocultar filtros"
            : `Filtros${ativosNoPainel > 0 ? ` (${ativosNoPainel})` : ""}`}
        </Button>
      ) : null}
      {salvar}
      {limpar}
    </>
  );

  const painel = aberto ? (
    <div
      ref={painelRef}
      id={idPainel}
      role="group"
      aria-label="Filtros"
      onKeyDown={(evento) => {
        if (evento.key !== "Escape") return;
        // Um seletor aberto no painel fecha primeiro a lista dele; o Esc seguinte fecha o painel.
        if (painelRef.current?.querySelector('[aria-expanded="true"]')) return;
        evento.preventDefault();
        fecharPainel(true);
      }}
    >
      <Painel solido={painelFlutuante} className={`grid gap-2 p-3 sm:grid-cols-3 ${mostraBusca ? "lg:grid-cols-7" : "lg:grid-cols-6"}`}>
        {/* r2-fin-2-01: na lente, as Visualizações salvas abrem o painel, numa fileira de toda a largura. */}
        {visualizacoesNoPainel && views.length > 0 ? (
          <div className="col-span-full flex flex-wrap items-center gap-2">
            {chipsDasVisualizacoes}
          </div>
        ) : null}
        {/* U-193: na lente financeira, a busca é a da barra dela ("Buscar conta ou fornecedor"). Ligada por uma
            Visualização salva antes, ela volta aqui, para dar para ver e desligar. Fora da lente, a busca mora na
            barra (U-033), e o painel não a repete. */}
        {mostraBusca ? (
          <Field label="Buscar">
            {(id) => (
              <TextInput
                id={id}
                value={filters.text ?? ""}
                onChange={(text) => set({ text: text || undefined })}
                placeholder="no título"
              />
            )}
          </Field>
        ) : null}
        <Field label="Categoria">
          {(id) => (
            <Select
              id={id}
              value={filters.statusCategory ?? ""}
              onChange={(v) =>
                set({
                  statusCategory: (v || undefined) as
                    StatusCategory | undefined,
                })
              }
              placeholder="todas"
              options={(
                [
                  "naoIniciado",
                  "emAndamento",
                  "concluido",
                  "fechado",
                ] as const
              ).map((c) => ({
                value: c,
                label: STATUS_CATEGORY_LABEL[c] ?? c,
              }))}
            />
          )}
        </Field>
        <Field label="Status">
          {(id) => (
            <Select
              id={id}
              value={filters.statusId ?? ""}
              onChange={(v) => set({ statusId: v || undefined })}
              placeholder="qualquer"
              options={statusOptions}
            />
          )}
        </Field>
        <Field label="Responsável">
          {(id) => (
            <Select
              id={id}
              value={filters.assigneeMemberId ?? ""}
              onChange={(v) => set({ assigneeMemberId: v || undefined })}
              placeholder="qualquer"
              searchable
              options={membros.map((m) => ({
                value: m.id,
                label: m.displayName,
              }))}
            />
          )}
        </Field>
        <Field label="Prioridade">
          {(id) => (
            <Select
              id={id}
              value={filters.priority ?? ""}
              onChange={(v) =>
                set({ priority: (v || undefined) as Priority | undefined })
              }
              placeholder="qualquer"
              options={(Object.keys(PRIORITY_LABEL) as Priority[]).map(
                (p) => ({ value: p, label: PRIORITY_LABEL[p] ?? p }),
              )}
            />
          )}
        </Field>
        <Field label="Tag">
          {(id) => (
            <Select
              id={id}
              value={filters.tagId ?? ""}
              onChange={(v) => set({ tagId: v || undefined })}
              placeholder="qualquer"
              options={tags.map((t) => ({ value: t.id, label: t.name }))}
            />
          )}
        </Field>
        <Field label="Ordenar por">
          {(id) => (
            <Select
              id={id}
              value={sortBy ? `${sortBy.by}:${sortBy.direction}` : ""}
              onChange={(v) => {
                if (!v) return onSort(undefined);
                const [by, direction] = v.split(":") as [
                  NonNullable<View["sortBy"]>["by"],
                  "asc" | "desc",
                ];
                onSort({ by, direction });
              }}
              placeholder="Ordem da Lista"
              options={[
                // trabalho-39 — voltar à ordem da Lista é uma escolha, não só o estado de partida.
                { value: "", label: "Ordem da Lista" },
                { value: "dueDate:asc", label: "Vencimento (mais cedo)" },
                { value: "dueDate:desc", label: "Vencimento (mais tarde)" },
                {
                  value: "priority:asc",
                  label: "Prioridade (urgente primeiro)",
                },
                // U-064: a mesma frase de Minhas Tarefas (era "Título (A–Z)" aqui e "Título (A a Z)" lá).
                { value: "title:asc", label: "Título (A a Z)" },
                { value: "createdAt:desc", label: "Criação (mais recente)" },
              ]}
            />
          )}
        </Field>
        {/* U-193: na lente financeira, "Só vencidas" é o cartão Vencidas, um clique só. Mas o recorte não é o mesmo em
            Contas a receber (a vencida em cobrança ou disponível para saque fica no grupo dela, não em Vencidas), e uma
            Visualização salva antes pode trazê-lo ligado: ligado, ele volta aqui, para dar para ver e desligar. */}
        {mostraSoVencidas ? (
          <label className={`app-base flex items-center gap-2 sm:col-span-3 ${mostraBusca ? "lg:col-span-7" : "lg:col-span-6"}`} style={{ color: "var(--texto)" }}>
            <input
              type="checkbox"
              checked={filters.overdue ?? false}
              onChange={(event) =>
                set({ overdue: event.target.checked || undefined })
              }
              className="size-4 accent-[var(--acento)]"
            />
            Só vencidas
          </label>
        ) : null}
        {/* r2-fin-2-01: "Salvar Visualização" e "Limpar" no fim do painel: aparecer não empurra os campos de cima. */}
        {visualizacoesNoPainel && (salvar || limpar) ? (
          <div className="col-span-full flex flex-wrap items-center justify-end gap-2">
            {salvar}
            {limpar}
          </div>
        ) : null}
      </Painel>
    </div>
  ) : null;

  return {
    controles,
    painel,
    dialogos,
    temControles: !visualizacoesNoPainel && (views.length > 0 || !controlado || mostraSalvar || ativos > 0 || sortBy !== undefined),
  };
}

/** As três peças juntas, como antes da segunda passada: os controles numa faixa e o painel embaixo. */
export function ViewBar(props: PropsDaBarraDeVisualizacoes) {
  const { controles, painel, dialogos } = useBarraDeVisualizacoes(props);
  return (
    <div className="grid gap-2">
      {dialogos}
      <div className="flex flex-wrap items-center gap-2">{controles}</div>
      {painel}
    </div>
  );
}
