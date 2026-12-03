"use client";

/**
 * O painel de Atividade da Tarefa no desenho do ClickUp: o cabeçalho com
 * busca, Observadores e filtro; o Registro de Atividade como linhas discretas
 * (bolinha · quem fez o quê · quando, à direita), com o miolo recolhido em
 * "Mostrar mais"; e tudo encostado embaixo, junto do compositor — a conversa
 * cresce de baixo para cima, como um chat.
 *
 * Os Comentários continuam sendo de `TaskComments` (respostas, resolver,
 * menções); este arquivo só desenha o cabeçalho e o feed de Atividade que
 * entra antes deles, e diz a `TaskComments` o que a busca e o filtro escondem.
 */

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { Bell, ChevronRight, ListFilter, Search, X } from "lucide-react";
import { ehAlteracaoDeDescricao } from "@n1/dominio/descricao-da-tarefa";
import type { ActivityRecord, ActorRef } from "@n1/dominio/types";
import { AlteracaoDeDescricao } from "@/features/tarefa/alteracao-de-descricao";
import { PRIORITY_LABEL } from "@/features/shell/format";
import { ActionMenu, contagem, formatarNumero, Icone, LADO_VAZIO, ladoSemValor } from "@/features/shell/ui";

export type FiltroDaAtividade = "tudo" | "comentarios" | "atividade";

const ROTULO_DO_FILTRO: Record<FiltroDaAtividade, string> = {
  tudo: "Tudo",
  comentarios: "Só comentários",
  atividade: "Só atividade",
};

/** Sem acento e em minúsculas, para a busca achar "lançado" por "lancado". */
export function normalizarBusca(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

/** "set 28 às 09:35" — o formato da linha do ClickUp, no fuso do Espaço. */
export function formatarQuando(iso: string, timeZone: string): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).formatToParts(new Date(iso));
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value ?? "";
  const mes = parte("month").replace(".", "").toLocaleLowerCase("pt-BR");
  return `${mes} ${parte("day")} às ${parte("hour")}:${parte("minute")}`;
}

/* ───────────────────────────── Cabeçalho ─────────────────────────────────── */

export function CabecalhoDaAtividade({
  observadores,
  busca,
  onBusca,
  filtro,
  onFiltro,
  acao,
}: {
  readonly observadores: number;
  readonly busca: string;
  readonly onBusca: (busca: string) => void;
  readonly filtro: FiltroDaAtividade;
  readonly onFiltro: (filtro: FiltroDaAtividade) => void;
  /** O botão de recolher, quando a ficha é conversacional. */
  readonly acao?: ReactNode;
}) {
  const [buscando, setBuscando] = useState(busca !== "");
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (buscando) campo.current?.focus();
  }, [buscando]);

  return (
    <div className="shrink-0" style={{ borderBottom: "1px solid var(--linha)", background: "var(--superficie-1)" }}>
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 className="app-md" style={{ color: "var(--texto)", fontWeight: 600 }}>
          Atividade
        </h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn-icone btn-icone-nu"
            aria-label="Buscar na Atividade"
            title="Buscar na Atividade"
            aria-pressed={buscando}
            onClick={() => {
              if (buscando) onBusca("");
              setBuscando((atual) => !atual);
            }}
          >
            <Icone de={Search} tamanho="sm" />
          </button>
          <span
            className="app-sm app-numero inline-flex items-center gap-1 px-1.5"
            title={`${contagem(observadores, "Observador", "Observadores")} nesta Tarefa`}
            style={{ color: observadores > 0 ? "var(--sucesso)" : "var(--texto-3)" }}
          >
            <Icone de={Bell} tamanho="sm" />
            {formatarNumero(observadores)}
          </span>
          {/* WP4 — o filtro é o `ActionMenu` do sistema (camada do topo, setas, Esc, foco de volta ao
              gatilho), não mais um menu feito à mão que ficava preso no aside e não andava por teclado. */}
          <ActionMenu
            label={`Filtrar a Atividade: ${ROTULO_DO_FILTRO[filtro]}`}
            dica={`Filtrar: ${ROTULO_DO_FILTRO[filtro]}`}
            gatilhoClassName={filtro !== "tudo" ? "btn-icone btn-icone-nu text-[var(--acento)]" : "btn-icone btn-icone-nu"}
            trigger={<Icone de={ListFilter} tamanho="sm" />}
            items={(Object.keys(ROTULO_DO_FILTRO) as FiltroDaAtividade[]).map((opcao) => ({
              label: ROTULO_DO_FILTRO[opcao],
              selecionado: filtro === opcao,
              onSelect: () => onFiltro(opcao),
            }))}
          />
          {acao}
        </div>
      </div>
      {buscando ? (
        <div className="flex items-center gap-2 px-4 pb-3">
          <label htmlFor="busca-da-atividade" className="sr-only">
            Buscar na Atividade
          </label>
          <input
            ref={campo}
            id="busca-da-atividade"
            value={busca}
            onChange={(event) => onBusca(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                onBusca("");
                setBuscando(false);
              }
            }}
            placeholder="Buscar em comentários e atividade"
            className="campo flex-1"
          />
          {busca !== "" ? (
            <button type="button" className="btn-icone btn-icone-nu" aria-label="Limpar a busca" onClick={() => onBusca("")}>
              <Icone de={X} tamanho="xs" />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── Feed ─────────────────────────────────────── */

/** Quantas linhas ficam à mostra no fim quando o miolo está recolhido. */
const VISIVEIS_NO_FIM = 3;

/**
 * Um valor de antes/depois como se lê (WP4, escritor-A-31): o dia civil "2026-11-28" vira "28/11/2026",
 * o instante vira dia e hora no fuso do Espaço, e o ausente é "vazio" (era um travessão solto). O resto
 * passa como veio do registro. Também é "vazio" o travessão que o domínio grava no lugar do nada ("Tags
 * alteradas": `antes || "—"`, `operations/tasks.ts`), pela regra única do lado sem valor
 * (`ladoSemValor`, Frente D, portão): era "Tags alteradas (— → Urgente)" em toda Tarefa.
 */
export function valorDoRegistro(valor: string | undefined, timeZone: string): string {
  if (valor === undefined || ladoSemValor(valor)) return LADO_VAZIO;
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [ano, mes, dia] = valor.split("-");
    return `${dia}/${mes}/${ano}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor) && !Number.isNaN(Date.parse(valor))) {
    return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(valor));
  }
  return valor;
}

/** A Prioridade como a ficha a mostra ("Alta", "Sem prioridade"), pelo que o Registro guarda ("alta", "sem prioridade"). */
const PRIORIDADE_COMO_SE_LE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PRIORITY_LABEL).flatMap(([chave, rotulo]) => [
    [chave, rotulo],
    [rotulo.toLocaleLowerCase("pt-BR"), rotulo],
  ]),
);

/** O sistema de onde uma Tarefa foi importada, pelo prefixo da origem que o Registro guarda ("clickup:901107637383"). */
const SISTEMA_DE_ORIGEM: Readonly<Record<string, string>> = { clickup: "ClickUp" };

/**
 * Terceira passada · P3-5 (U-011) — o que faltou numa importação, em palavras. A "Lacuna de importação" guarda no
 * detalhe a CATEGORIA que a importação grava (`data_de_criacao_ausente`, `campo_sem_destino`, `sem-cliente`): é código,
 * não texto de tela. As categorias são as das importações de hoje: as operações do domínio
 * (`packages/dominio/src/operations/importacao*.ts`), os mapeadores do ClickUp (`apps/api/src/importacao/clickup/`) e a
 * planilha das Solicitações do Financeiro (`apps/api/src/importacao/financeiro/`). A que leva um id legado depois de
 * ":" ("parcela-duplicada:868…") se lê pelo começo, sem o id, que não diz nada a ninguém. Um Map, e não um objeto, para
 * uma categoria com nome de propriedade ("constructor") não achar nada por engano.
 */
export const DETALHE_DA_LACUNA: ReadonlyMap<string, string> = new Map([
  // As operações de importação do domínio.
  ["data_de_criacao_ausente", "sem a data de criação"],
  ["status_final_diverge_do_historico", "Status final diferente do histórico"],
  ["sem-cliente", "sem cliente"],
  // Contas a pagar, do ClickUp.
  ["transicao_sem_instante", "mudança de Status sem data"],
  ["tempo_acumulado_maior_que_o_intervalo", "tempo num Status maior que o intervalo do histórico"],
  ["vencimento_l_diverge_do_nativo", "vencimento do Campo diferente do da conta"],
  ["vencimento_ausente", "sem vencimento"],
  ["campo_sem_destino", "Campo do ClickUp sem lugar aqui"],
  ["anexo_nao_importado", "anexo não importado"],
  ["opcao_fora_do_dominio", "opção de Campo que não existe aqui"],
  ["pessoa_nao_resolvida", "pessoa de um Campo sem Membro correspondente"],
  ["centro_de_custo_ausente", "sem Centro de Custo"],
  ["tag_sem_equivalente", "Tag do ClickUp sem equivalente aqui"],
  ["autoria_nao_resolvida", "criador sem Membro correspondente"],
  ["responsavel_nao_resolvido", "Responsável sem Membro correspondente"],
  ["observador_nao_resolvido", "Observador sem Membro correspondente"],
  ["tarefa_arquivada_na_origem", "arquivada no ClickUp"],
  // Contas a receber, do ClickUp.
  ["tipo-inferido", "Tipo de recebimento deduzido do nome"],
  ["total-de-parcelas-ausente", "sem o total de parcelas"],
  ["saque-sem-valor", "saque sem valor"],
  ["data-de-pagamento-por-date-closed", "data de pagamento tirada do fechamento no ClickUp"],
  ["parcela-duplicada", "parcela duplicada no ClickUp"],
  ["subtarefa-desamarrada", "era Subtarefa no ClickUp"],
  ["cliente-nao-encontrado", "cliente não encontrado no CRM"],
  // As Solicitações de pagamento, da planilha do Financeiro.
  ["empresa_fora_do_dominio", "Empresa fora das opções do Campo"],
  ["data_vencimento_so_previsao", "vencimento só como previsão"],
  ["data_vencimento_formato_inesperado", "vencimento num formato desconhecido"],
  ["valor_ausente", "sem valor"],
  ["valor_nao_numerico", "valor que não é número"],
  ["documento_ausente", "sem documento"],
  ["documento_formato_inesperado", "documento num formato desconhecido"],
  ["anexo_ausente", "anexo não encontrado"],
  ["anexo_hash_divergente", "anexo diferente do original"],
  ["anexo_multiplos_candidatos", "mais de um anexo possível"],
]);

/** O detalhe de uma "Lacuna de importação" em palavras; a categoria desconhecida não vai à tela (U-011). */
export function detalheDaLacuna(categoria: string | undefined): string | undefined {
  if (categoria === undefined) return undefined;
  return DETALHE_DA_LACUNA.get(categoria.trim().split(":")[0] ?? "");
}

/** Uma linha do Registro de Atividade já em palavras de quem usa: a ação, o antes e depois, e o detalhe que ainda diz algo. */
export interface FraseDoRegistro {
  readonly acao: string;
  /** " (antes → depois)" já formatado, ou vazio. */
  readonly antesDepois: string;
  readonly detalhe?: string;
  /** "em nome de" vai à linha: não para o Ator sistema, cujo delegado é a conta técnica que rodou a importação. */
  readonly mostraDelegado: boolean;
}

/**
 * U-184 — o Registro escreve o que o sistema grava; a linha diz o que a pessoa entende:
 *  - "Tarefa importada · clickup:901107637383" vira "Importada do ClickUp" (o número da Lista de origem não identifica
 *    nada, era o mesmo em toda conta importada);
 *  - o primeiro "Status alterado" (sem antes) é "Status definido como para pagar", numa frase só, e o detalhe que só
 *    repetia o Status sai;
 *  - a Prioridade sai como a ficha a mostra ("Alta", não "alta"); as datas, em dd/mm/aaaa (`valorDoRegistro`);
 *  - o Ator sistema não leva o "em nome de" com o e-mail técnico de quem rodou a ferramenta.
 * T-02-10 continua: do Ator de integração, só o rótulo da ação, nunca antes, depois nem detalhe. O alvo da
 * Dependência ("Dependência adicionada" sem dizer a qual Tarefa) depende do domínio gravá-lo no Registro.
 */
export function fraseDoRegistro(record: ActivityRecord, timeZone: string): FraseDoRegistro {
  const deIntegracao = record.actor.kind === "integration";
  const mostraDelegado = record.actor.kind !== "system";
  if (record.action === "Tarefa importada") {
    const origem = record.detail ?? (record.actor.id.startsWith("importacao:") ? record.actor.id.slice("importacao:".length) : "");
    const sistema = SISTEMA_DE_ORIGEM[(origem.split(":")[0] ?? "").toLocaleLowerCase("pt-BR")];
    return { acao: sistema ? `Importada do ${sistema}` : "Importada", antesDepois: "", mostraDelegado };
  }
  // Terceira passada · P3-5 (U-011): "Lacuna de importação" é o nome que a importação grava (o domínio); a linha diz o que
  // ele quer dizer, no molde do "Importada do ClickUp". O detalhe (o que faltou, que a Timeline mostra) é a categoria
  // em palavras (`detalheDaLacuna`), nunca a crua; a categoria desconhecida fica sem detalhe.
  if (record.action === "Lacuna de importação") {
    const detalhe = deIntegracao ? undefined : detalheDaLacuna(record.detail);
    return { acao: "Dados incompletos na importação", antesDepois: "", ...(detalhe ? { detalhe } : {}), mostraDelegado };
  }
  const repeteOStatus = (texto: string | undefined) =>
    texto !== undefined && record.after !== undefined && normalizarBusca(texto.trim()) === normalizarBusca(record.after.trim());
  const detalhe = deIntegracao || (record.action === "Status alterado" && repeteOStatus(record.detail)) ? undefined : record.detail;
  if (record.action === "Status alterado" && !record.before && record.after && !deIntegracao) {
    return { acao: `Status definido como ${record.after}`, antesDepois: "", ...(detalhe ? { detalhe } : {}), mostraDelegado };
  }
  const comoSeLe = (valor: string | undefined) =>
    record.action === "Prioridade alterada" && valor !== undefined && PRIORIDADE_COMO_SE_LE[valor] !== undefined
      ? (PRIORIDADE_COMO_SE_LE[valor] as string)
      : valorDoRegistro(valor, timeZone);
  // D-10: a descrição não derrama no meio da frase; "Ver alteração" a expande.
  const antesDepois =
    !deIntegracao && !ehAlteracaoDeDescricao(record) && (record.before || record.after) ? ` (${comoSeLe(record.before)} → ${comoSeLe(record.after)})` : "";
  return { acao: record.action, antesDepois, ...(detalhe ? { detalhe } : {}), mostraDelegado };
}

/** "Thiago · Status alterado (a fazer → feito)": quem e o quê separados (U-069, era "Sistema Tarefa criada"). */
function textoDaLinha(record: ActivityRecord, nome: string, delegado: string | undefined, timeZone: string): string {
  const frase = fraseDoRegistro(record, timeZone);
  return `${nome}${delegado && frase.mostraDelegado ? ` em nome de ${delegado}` : ""} · ${frase.acao}${frase.antesDepois}`;
}

/**
 * Uma linha do Feed. Vive no escopo do módulo (não dentro de `FeedDeAtividade`)
 * para o estado do "Ver alteração" não ser recriado a cada render (D-11).
 */
function LinhaDoFeed({
  linha,
  timeZone,
}: {
  readonly linha: { readonly record: ActivityRecord; readonly texto: string };
  readonly timeZone: string;
}) {
  return (
    <li className="flex items-start gap-3 py-1.5">
      <span aria-hidden="true" className="app-sm shrink-0 leading-5" style={{ color: "var(--texto-4)" }}>
        •
      </span>
      <span className="app-sm min-w-0 flex-1 leading-5 break-words" style={{ color: "var(--texto-3)" }}>
        {linha.texto} <AlteracaoDeDescricao record={linha.record} />
      </span>
      <time dateTime={linha.record.at} className="app-sm shrink-0 whitespace-nowrap leading-5" style={{ color: "var(--texto-3)" }}>
        {formatarQuando(linha.record.at, timeZone)}
      </time>
    </li>
  );
}

export function FeedDeAtividade({
  registros,
  authorLabel,
  timeZone,
  busca,
}: {
  readonly registros: readonly ActivityRecord[];
  readonly authorLabel: (actor: ActorRef) => string;
  readonly timeZone: string;
  readonly busca: string;
}) {
  const [aberto, setAberto] = useState(false);

  const termo = normalizarBusca(busca.trim());
  const linhas = [...registros]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((record) => {
      // T-02-10 — Ator de integração: só o rótulo da ação, nunca antes/depois.
      const seguro = record.actor.kind === "integration" ? { ...record, before: undefined, after: undefined } : record;
      return {
        record,
        texto: textoDaLinha(seguro, authorLabel(record.actor), record.delegate ? authorLabel(record.delegate) : undefined, timeZone),
      };
    })
    .filter((linha) => termo === "" || normalizarBusca(linha.texto).includes(termo));

  if (linhas.length === 0) return null;

  // O primeiro (quem criou) e os últimos ficam à mostra; o miolo recolhe.
  const recolhe = !aberto && termo === "" && linhas.length > VISIVEIS_NO_FIM + 2;
  const escondidas = recolhe ? linhas.length - 1 - VISIVEIS_NO_FIM : 0;
  const visiveis = recolhe ? [linhas[0]!, ...linhas.slice(-VISIVEIS_NO_FIM)] : linhas;

  return (
    <ol className="grid" aria-label="Registro de Atividade">
      {visiveis.map((linha, indice) => (
        <Fragment key={linha.record.id}>
          <LinhaDoFeed linha={linha} timeZone={timeZone} />
          {recolhe && indice === 0 ? (
            <li>
              <button
                type="button"
                onClick={() => setAberto(true)}
                className="app-sm flex items-center gap-3 py-1.5 transition-colors hover:underline"
                style={{ color: "var(--texto-3)" }}
              >
                <Icone de={ChevronRight} tamanho="xs" />
                Mostrar mais <span className="app-numero">({formatarNumero(escondidas)})</span>
              </button>
            </li>
          ) : null}
        </Fragment>
      ))}
      {aberto && linhas.length > VISIVEIS_NO_FIM + 2 ? (
        <li>
          <button
            type="button"
            onClick={() => setAberto(false)}
            className="app-sm py-1.5 transition-colors hover:underline"
            style={{ color: "var(--texto-3)" }}
          >
            Mostrar menos
          </button>
        </li>
      ) : null}
    </ol>
  );
}
