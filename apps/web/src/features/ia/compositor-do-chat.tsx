"use client";

/**
 * O COMPOSITOR DO CHAT — a caixa de escrever da home e da Sessão, uma peça só
 * para as duas (são o mesmo momento e não podem divergir).
 *
 * 2026-09-25: "quero uma refatoração visual da tela de IA, o componente de chat
 * deve seguir este prompt de exemplo" — o PromptBar: caixa grafite de cantos
 * de destaque com uma luz percorrendo a borda, o campo no alto e, embaixo, uma
 * fileira de botões redondos que abrem menus. O exemplo veio em shadcn; aqui
 * ele é vestido com o sistema (tokens, `ActionMenu`, `Icone`) e cada botão faz
 * uma coisa REAL deste produto — nada de controle falso:
 *
 *  - "+" (anexar): a Âncora da Sessão (B83) e, desligados com o motivo, Anexar
 *    arquivo e Anexar imagem — a Mensagem de Chat prevê Arquivos (A8), mas o
 *    protótipo ainda não os recebe.
 *  - "/" (ferramentas): a HABILIDADE da Sessão — as concedidas ao Agente que
 *    responde primeiro; as outras aparecem desligadas, com o porquê.
 *  - pasta de Sessões (do Membro, um nível só), com "Nova pasta…" que já a
 *    deixa escolhida.
 *  - "layout": a LARGURA DA CONVERSA (estreita ou larga), preferência deste
 *    navegador.
 *  - a paleta de cor do exemplo SAIU: o acento é o roxo único da marca. No
 *    lugar dela, o AGENTE que responde (o Assistente padrão quando nenhum).
 *  - a pílula de "modo" (Rápido/Equilibrado/Refletido) é o MODELO — os nomes
 *    reais, sem prometer "esforço de raciocínio" que não existe; desligada
 *    com o motivo quando o Agente não admite trocar o Modelo (B75).
 *  - microfone: desligado com o motivo — o Chat não recebe voz, e nada é
 *    gravado nem transcrito (pulso vermelho sem captura seria controle falso).
 *  - enviar: a única ação sólida, no degradê; sem o que enviar, o círculo
 *    neutro, com o motivo na dica e no leitor de tela.
 *
 * O que está escolhido fica À VISTA, em fichas acima da fileira (Âncora,
 * Habilidade, pasta, Agente), cada uma com o "tirar" — a escolha não se
 * esconde na dica de um botão. Enter envia; Shift+Enter quebra a linha.
 *
 * WP6a (U-145, U-146) — menos controles e um ícone por conceito: saíram o
 * microfone e o "Anexar arquivo/imagem", que eram sempre desligados; o "+" virou
 * a Âncora (com o ícone dela) e some quando a Âncora já se fixou; a pasta e a
 * largura da conversa foram para um ⋯; o Agente é uma pílula com o NOME de quem
 * responde (antes um robô sozinho); o Modelo usa o chip, não o mesmo robô; a
 * Habilidade usa a peça de quebra-cabeça dos itens dela, não a barra "/", que
 * parecia comando e é o atalho da busca.
 */

import { useId, type ReactNode } from "react";
import {
  Anchor,
  ArrowUp,
  Bot,
  ChevronDown,
  Cpu,
  Ellipsis,
  Folder,
  FolderPlus,
  Info,
  LayoutTemplate,
  List,
  Puzzle,
  Scale,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useData, useSession } from "@/dados/store";
import { agenteEfetivoDaSessao, motivoDeHabilidadeForaDoAgente, recusaDeTrocarModelo, versaoCorrenteDoAgente } from "@n1/dominio/derive-ia";
import type { Model } from "@n1/dominio/types";
import type { ItemDeMenu } from "@/design/components";
import { ActionMenu, contagem, Icone, limparMotivoDoDominio } from "@/features/shell/ui";
import type { LarguraDoChat } from "./largura-do-chat";
import { ENTRADA_DO_MODELO_LABEL } from "./rotulos";

/** Os ajustes que o compositor escolhe. Vazio = o padrão (sem pasta, sem Habilidade, Modelo do Agente, Assistente padrão). */
export interface AjustesDoChat {
  readonly folderId: string;
  readonly skillId: string;
  readonly modelId: string;
  readonly agentId: string;
}


/** O ícone de um Modelo pelo que o nome dele promete (rápido, de base) — os outros, o chip. */
export function iconeDoModelo(nome: string): LucideIcon {
  const n = nome.toLocaleLowerCase("pt-BR");
  return n.includes("rápido") ? Zap : n.includes("base") ? Scale : Cpu;
}

/**
 * "Lê texto, imagem e documento." — as Capacidades do Modelo, em palavras. WP6a (U-146): o Chat
 * hoje só manda texto; a frase diz isso quando o Modelo lê mais, para não prometer o que a caixa recusa.
 */
function oQueLe(model: Model): string {
  const itens = model.capabilities.inputs.map((entrada) => ENTRADA_DO_MODELO_LABEL[entrada]);
  const lista = itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}` : (itens[0] ?? "");
  if (!lista) return "";
  return itens.length > 1 || itens[0] !== "texto" ? `Lê ${lista}. Neste Chat, por enquanto, só texto.` : `Lê ${lista}.`;
}

export function CompositorDoChat({
  id,
  rotulo,
  tamanho,
  valor,
  aoMudar,
  placeholder,
  aoEnviar,
  rotuloDoEnvio,
  bloqueio,
  somenteLeitura,
  ajustes,
  aoAjustar,
  ancora,
  ancoraTravada,
  aoAncorar,
  aoTirarAncora,
  aoNovaPasta,
  largura,
  aoLargura,
}: {
  /** O id do campo (o `label` sr-only aponta para ele). */
  readonly id: string;
  /** O nome do campo para o leitor de tela. */
  readonly rotulo: string;
  /** "palco": no centro da tela, antes da primeira Mensagem; "rodape": colado ao pé, menus para cima. */
  readonly tamanho: "palco" | "rodape";
  readonly valor: string;
  readonly aoMudar: (valor: string) => void;
  readonly placeholder: string;
  readonly aoEnviar: () => void;
  /** "Começar" (a home cria a Sessão) ou "Enviar". */
  readonly rotuloDoEnvio: string;
  /** Por que o enviar está desligado agora (texto vazio, sem permissão…). */
  readonly bloqueio?: string;
  /** A caixa inteira desligada, com o porquê (leitura por compartilhamento, Sessão não ativa). */
  readonly somenteLeitura?: string;
  readonly ajustes: AjustesDoChat;
  readonly aoAjustar: (patch: Partial<AjustesDoChat>) => void;
  /** A Âncora escolhida, pelo nome. */
  readonly ancora?: string;
  /** Por que a Âncora não muda mais (a Sessão já tem Mensagens). */
  readonly ancoraTravada?: string;
  readonly aoAncorar: () => void;
  readonly aoTirarAncora: () => void;
  readonly aoNovaPasta: () => void;
  readonly largura: LarguraDoChat;
  readonly aoLargura: (largura: LarguraDoChat) => void;
}) {
  const { memberId } = useSession();
  const state = useData((data) => data);
  const idDoMotivoDoEnvio = useId();
  const paraCima = tamanho === "rodape";
  const agentId = ajustes.agentId || undefined;

  const agentePadrao = state.agents.find((a) => a.id === state.workspace.defaultAgentId);
  const agenteEfetivo = agenteEfetivoDaSessao(state, agentId);
  const agentes = state.agents
    .filter((a) => a.lifecycle === "ativo")
    // O Assistente padrão primeiro: é quem responde quando ninguém é escolhido.
    .sort((a, b) => Number(b.id === agentePadrao?.id) - Number(a.id === agentePadrao?.id) || a.name.localeCompare(b.name, "pt-BR"));
  const pastas = state.chatFolders.filter((f) => f.ownerMemberId === memberId).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const pasta = pastas.find((f) => f.id === ajustes.folderId);
  const habilidades = state.skills.filter((k) => k.lifecycle === "ativo").sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const habilidade = state.skills.find((k) => k.id === ajustes.skillId);
  const modelos = state.models.filter((m) => !m.discontinued);
  const modelo = state.models.find((m) => m.id === ajustes.modelId);
  const recusaDeModelo = limparMotivoDoDominio(recusaDeTrocarModelo(state, agentId));
  const versao = agenteEfetivo ? versaoCorrenteDoAgente(agenteEfetivo) : undefined;
  const modeloDoAgente =
    versao?.modelId === "padraoDaPlataforma" ? "o Modelo padrão da plataforma" : state.models.find((m) => m.id === versao?.modelId)?.name;

  // ── Os menus ─────────────────────────────────────────────────────────────
  // Só o que funciona: a Âncora fixada (Sessão com Mensagens) não tem o que oferecer, e o botão some.
  const itensDaAncora: ItemDeMenu[] = [
    { icone: Anchor, label: ancora ? "Trocar a Âncora…" : "Ancorar em registro…", onSelect: aoAncorar },
    ...(ancora ? [{ icone: X, label: "Tirar a Âncora", onSelect: aoTirarAncora }] : []),
  ];

  // As concedidas ao Agente que responde, escolhíveis; as com Concessão mas
  // indisponível, desligadas com o motivo de cada uma; as SEM Concessão viram
  // uma linha só (nove itens desligados repetindo a mesma frase eram ruído) —
  // menos a que já estiver escolhida, que aparece marcada para não sumir.
  const motivoDe = (skillId: string) => limparMotivoDoDominio(motivoDeHabilidadeForaDoAgente(state, agentId, skillId));
  const temConcessao = (skillId: string) => state.skillGrants.some((g) => g.agentId === agenteEfetivo?.id && g.skillId === skillId);
  const concedidas = habilidades.filter((k) => temConcessao(k.id));
  const semConcessao = habilidades.filter((k) => !temConcessao(k.id));
  const escolhidaSemConcessao = semConcessao.find((k) => k.id === ajustes.skillId);
  const quantasSem = semConcessao.length - (escolhidaSemConcessao ? 1 : 0);
  const nomeDoAgente = agenteEfetivo?.name ?? "este Agente";
  const itensDaHabilidade: ItemDeMenu[] = [
    { label: "Sem Habilidade", selecionado: ajustes.skillId === "", onSelect: () => aoAjustar({ skillId: "" }) },
    ...concedidas.map((k, i) => {
      const motivo = motivoDe(k.id);
      return {
        ...(i === 0 ? { secao: `Concedidas a ${nomeDoAgente}` } : {}),
        icone: Puzzle,
        label: k.name,
        selecionado: ajustes.skillId === k.id,
        onSelect: () => aoAjustar({ skillId: k.id }),
        ...(motivo ? { disabledReason: motivo } : {}),
      };
    }),
    ...(escolhidaSemConcessao
      ? [
          {
            secao: "",
            icone: Puzzle,
            label: escolhidaSemConcessao.name,
            selecionado: true,
            onSelect: () => undefined,
            disabledReason: motivoDe(escolhidaSemConcessao.id) ?? `${nomeDoAgente} não pode usar esta Habilidade.`,
          },
        ]
      : []),
    ...(quantasSem > 0
      ? [
          {
            secao: "",
            icone: Info,
            label: `${contagem(quantasSem, "Habilidade", "Habilidades")} que ${nomeDoAgente} não pode usar`,
            onSelect: () => undefined,
            disabledReason: quantasSem === 1 ? "Para usá-la, escolha um Agente que tenha esta Habilidade." : "Para usá-las, escolha um Agente que tenha estas Habilidades.",
          },
        ]
      : []),
  ];

  // A pasta e a largura da conversa, juntas no ⋯: escolhas raras, fora do espaço nobre da fileira.
  const itensDoMais: ItemDeMenu[] = [
    { secao: "Pasta de Sessões", icone: Folder, label: "Sem pasta", selecionado: ajustes.folderId === "", onSelect: () => aoAjustar({ folderId: "" }) },
    ...pastas.map((f) => ({ icone: Folder, label: f.name, selecionado: ajustes.folderId === f.id, onSelect: () => aoAjustar({ folderId: f.id }) })),
    { icone: FolderPlus, label: "Nova pasta…", onSelect: aoNovaPasta },
    // Frente D3 (U-064): a largura é do Chat; "Conversa" é a do CRM (o glossário não usa "Conversa" para a Sessão de Chat).
    // O título da seção é `aria-hidden` no menu, então o nome do item se explica sozinho ("Chat estreito", não "Estreita").
    { secao: "Largura do Chat", icone: List, label: "Chat estreito", selecionado: largura === "estreita", onSelect: () => aoLargura("estreita") },
    { icone: LayoutTemplate, label: "Chat largo", selecionado: largura === "larga", onSelect: () => aoLargura("larga") },
  ];

  const itensDoAgente: ItemDeMenu[] = agentes.map((a) => ({
    icone: Bot,
    label: a.name,
    ...(a.id === agentePadrao?.id ? { detalhe: "Assistente padrão do Espaço de Trabalho" } : {}),
    selecionado: (agentId ?? agentePadrao?.id) === a.id,
    onSelect: () => aoAjustar({ agentId: a.id === agentePadrao?.id ? "" : a.id }),
  }));

  const itensDoModelo: ItemDeMenu[] = [
    {
      icone: Cpu,
      label: "Modelo do Agente",
      // Terceira passada · P3-1 (U-138): "Assistente padrão usa …" (era "O que Assistente padrão usa: …", sem o artigo).
      ...(modeloDoAgente ? { detalhe: `${agenteEfetivo?.name ?? "O Agente"} usa ${modeloDoAgente}.` } : {}),
      selecionado: ajustes.modelId === "",
      onSelect: () => aoAjustar({ modelId: "" }),
    },
    ...modelos.map((m) => {
      const le = oQueLe(m);
      return {
        icone: iconeDoModelo(m.name),
        label: m.name,
        ...(le ? { detalhe: le } : {}),
        selecionado: ajustes.modelId === m.id,
        onSelect: () => aoAjustar({ modelId: m.id }),
        ...(recusaDeModelo ? { disabledReason: recusaDeModelo } : {}),
      };
    }),
  ];
  // Sem sobrescrita e sem Modelo escolhido, não há o que abrir: a pílula
  // desliga e diz por quê. Com um Modelo escolhido de antes, abre para voltar
  // ao Modelo do Agente.
  const modeloDesligado = somenteLeitura ?? (recusaDeModelo && !modelo ? recusaDeModelo : undefined);

  // ── As fichas: o que está escolhido, à vista ────────────────────────────
  const livre = somenteLeitura === undefined;
  // O "tirar" desmonta o próprio botão: o foco volta ao campo, e não ao <body>.
  const tirar = (acao: () => void) => () => {
    acao();
    document.getElementById(id)?.focus();
  };
  const fichas: ReactNode[] = [];
  if (ancora) {
    fichas.push(
      <Ficha
        key="ancora"
        icone={Anchor}
        tipo="Âncora"
        rotulo={ancora}
        dica={ancoraTravada ? `${ancora}. ${ancoraTravada}` : "A Âncora guarda o nome que o registro tem agora."}
        {...(livre && !ancoraTravada ? { aoAbrir: aoAncorar, aoTirar: tirar(aoTirarAncora), rotuloDoTirar: "Tirar a Âncora" } : {})}
      />,
    );
  }
  if (habilidade) {
    fichas.push(
      <Ficha
        key="habilidade"
        icone={Puzzle}
        tipo="Habilidade"
        rotulo={habilidade.name}
        {...(livre ? { aoTirar: tirar(() => aoAjustar({ skillId: "" })), rotuloDoTirar: "Tirar a Habilidade" } : {})}
      />,
    );
  }
  if (pasta) {
    fichas.push(
      <Ficha
        key="pasta"
        icone={Folder}
        tipo="Pasta"
        rotulo={pasta.name}
        {...(livre ? { aoTirar: tirar(() => aoAjustar({ folderId: "" })), rotuloDoTirar: "Tirar da pasta" } : {})}
      />,
    );
  }
  // O Agente NÃO vira ficha: a pílula da fileira já diz, pelo nome, quem responde (a ficha repetia o nome no
  // mesmo controle), e voltar ao Assistente padrão é escolhê-lo no menu dela, o primeiro da lista.

  const menu = (props: {
    readonly label: string;
    readonly icone: LucideIcon;
    readonly items: ReadonlyArray<ItemDeMenu>;
    readonly alinhar: "inicio" | "fim";
    readonly dica?: string;
  }) => (
    <ActionMenu
      label={props.label}
      dica={props.dica ?? props.label}
      trigger={<Icone de={props.icone} tamanho="md" />}
      gatilhoClassName="compositor-botao"
      menuClassName="w-72 max-h-80 overflow-y-auto"
      items={props.items}
      alinhar={props.alinhar}
      abrirParaCima={paraCima}
      {...(somenteLeitura ? { desligadoPor: somenteLeitura } : {})}
    />
  );

  return (
    <div className="compositor" data-tamanho={tamanho}>
      {/* A luz que percorre a borda: decoração, fora da árvore de acessibilidade. */}
      <span className="compositor-aro" aria-hidden="true">
        <span className="compositor-luz" />
      </span>
      <div className="compositor-caixa">
        <label className="sr-only" htmlFor={id}>
          {rotulo}
        </label>
        <textarea
          id={id}
          value={valor}
          onChange={(event) => aoMudar(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
            event.preventDefault();
            if (bloqueio === undefined) aoEnviar();
          }}
          rows={1}
          disabled={somenteLeitura !== undefined}
          placeholder={somenteLeitura ?? placeholder}
          className="compositor-campo campo-sem-anel"
        />

        {fichas.length > 0 ? (
          <div className="compositor-fichas" role="group" aria-label="No contexto desta Sessão">
            {fichas}
          </div>
        ) : null}

        <div className="compositor-fileira">
          <div className="compositor-grupo">
            {ancoraTravada ? null : menu({ label: ancora ? `Âncora: ${ancora}` : "Âncora da Sessão", dica: "Âncora da Sessão", icone: Anchor, items: itensDaAncora, alinhar: "inicio" })}
            {menu({
              label: habilidade ? `Habilidade: ${habilidade.name}` : "Habilidade",
              dica: "Habilidade",
              icone: Puzzle,
              items: itensDaHabilidade,
              alinhar: "inicio",
            })}
            {menu({ label: "Mais opções", dica: "Pasta e largura do Chat", icone: Ellipsis, items: itensDoMais, alinhar: "inicio" })}
          </div>

          <div className="compositor-grupo">
            {/* O Agente que responde, pelo NOME: antes um robô sozinho, igual ao do Modelo ao lado. */}
            <ActionMenu
              label={`Agente: ${agenteEfetivo?.name ?? "Assistente padrão"}`}
              dica="Agente que responde"
              gatilhoClassName="compositor-modo app-sm"
              trigger={
                <>
                  <Icone de={Bot} tamanho="xs" />
                  <span className="min-w-0 truncate">{agenteEfetivo?.name ?? "Assistente padrão"}</span>
                  <Icone de={ChevronDown} tamanho="xs" />
                </>
              }
              items={itensDoAgente}
              menuClassName="w-72 max-h-80 overflow-y-auto"
              alinhar="fim"
              abrirParaCima={paraCima}
              {...(somenteLeitura ? { desligadoPor: somenteLeitura } : {})}
            />
            <ActionMenu
              label={`Modelo: ${modelo?.name ?? "Modelo do Agente"}`}
              dica="Modelo que responde"
              gatilhoClassName="compositor-modo app-sm"
              trigger={
                <>
                  <Icone de={modelo ? iconeDoModelo(modelo.name) : Cpu} tamanho="xs" />
                  <span className="min-w-0 truncate">{modelo?.name ?? "Modelo do Agente"}</span>
                  <Icone de={ChevronDown} tamanho="xs" />
                </>
              }
              items={itensDoModelo}
              menuClassName="w-72 max-h-80 overflow-y-auto"
              alinhar="fim"
              abrirParaCima={paraCima}
              {...(modeloDesligado ? { desligadoPor: modeloDesligado } : {})}
            />
            <button
              type="button"
              className="compositor-enviar"
              aria-label={rotuloDoEnvio}
              aria-disabled={bloqueio !== undefined || undefined}
              aria-describedby={bloqueio !== undefined ? idDoMotivoDoEnvio : undefined}
              title={bloqueio ?? rotuloDoEnvio}
              onClick={() => {
                if (bloqueio === undefined) aoEnviar();
              }}
            >
              <Icone de={ArrowUp} tamanho="sm" />
            </button>
            {bloqueio !== undefined ? (
              <span id={idDoMotivoDoEnvio} hidden>
                {bloqueio}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Uma escolha à vista: o ícone, o nome e, quando dá para desfazer, o "tirar". */
function Ficha({
  icone,
  tipo,
  rotulo,
  dica,
  aoAbrir,
  aoTirar,
  rotuloDoTirar,
}: {
  readonly icone: LucideIcon;
  /** O que é, para o leitor de tela ("Âncora", "Habilidade"…). */
  readonly tipo: string;
  readonly rotulo: string;
  readonly dica?: string;
  readonly aoAbrir?: () => void;
  readonly aoTirar?: () => void;
  readonly rotuloDoTirar?: string;
}) {
  const nome = (
    <>
      <span className="sr-only">{tipo}: </span>
      {rotulo}
    </>
  );
  return (
    <span className="compositor-ficha app-sm" title={dica ?? `${tipo}: ${rotulo}`}>
      <Icone de={icone} tamanho="xs" />
      {aoAbrir ? (
        <button type="button" className="compositor-ficha-rotulo" onClick={aoAbrir}>
          {nome}
        </button>
      ) : (
        <span className="compositor-ficha-rotulo">{nome}</span>
      )}
      {aoTirar ? (
        <button type="button" className="compositor-ficha-tirar" aria-label={rotuloDoTirar} title={rotuloDoTirar} onClick={aoTirar}>
          <Icone de={X} tamanho="xs" />
        </button>
      ) : null}
    </span>
  );
}
