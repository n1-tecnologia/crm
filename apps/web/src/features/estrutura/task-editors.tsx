"use client";

/**
 * Os editores da Tarefa (Fase 0 da Gestão de Projetos). Cada um chama UMA
 * operação e devolve o resultado ao chamador, que mostra sucesso ou erro —
 * a tela decide onde avisar; o editor só edita.
 */

import { Check, MessageSquareReply, Pencil, RotateCcw, Send, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useData, useRun, useSession } from "@/dados/store";
import { CampoDeArquivo } from "./campo-de-arquivo";
import { useRecente } from "@/features/shell/recente";
import { containerAdminRefusal } from "@n1/dominio/derive";
import { administraOEspaco } from "@n1/dominio/operations/ia/permissoes-ia";
import { membrosMencionadosNaDescricao } from "@n1/dominio/descricao-da-tarefa";
import {
  addTaskComment,
  deleteTaskComment,
  editTaskComment,
  resolveTaskComment,
  setTaskFieldValue,
  setTaskTags,
  updateTask,
  watchTask,
} from "@n1/dominio/operations";
import { useFormat } from "@/features/shell/use-format";
import { valorDigitadoParaDecimal } from "@/dados/crm/negocios";
import { nomeDoAgente } from "@/features/estrutura/nome-do-ator";
import { normalizar, useMencoes } from "./mencoes";
import { ACOES_DO_ITEM, ITEM_COM_ACOES } from "./linha-de-propriedade";
import {
  ActorAvatar,
  BotaoDeIcone,
  Button,
  ConfirmDialog,
  EmptyState,
  Field,
  Icone,
  MultiSelect,
  Select,
  TextArea,
  TextInput,
  TextoTruncado,
  Toast,
  cn,
  contagem,
  dentroDaModalDoTopo,
  lerDuracao,
} from "@/features/shell/ui";
import type { OperationResult } from "@n1/dominio/state";
import type { ActorRef, FieldDefinition, FieldValue, Task, TaskDate } from "@n1/dominio/types";

type Report = (result: OperationResult<unknown>, message: string) => void;

/** A linha rótulo→valor da ficha, no molde da `RecordRow` — sem o `truncate`, que cortaria o menu do editor. */
const LINHA = "flex items-baseline justify-between gap-3 py-1";
const ROTULO = "app-meta shrink-0";

const civil = (date: TaskDate | undefined): string =>
  date ? (date.form === "civilDay" ? date.value : date.value.slice(0, 10)) : "";

/**
 * O que se digitou num Campo de moeda → o número que se grava, ou `undefined` quando a regra recusa. A regra é a do
 * Valor do Negócio (`valorDigitadoParaDecimal`: "1.500" é mil e quinhentos, "1.234,50" e "1234.50" também valem),
 * mais o sinal: um Campo de moeda de qualquer Lista pode ser um Desconto, um Ajuste ou um Estorno, e o domínio grava
 * o negativo ("-1.500,00", "R$ -150", "-R$ 150"). O zero com sinal é zero.
 */
function moedaDigitada(texto: string): number | undefined {
  const semPrefixo = texto.trim().replace(/^R\$\s*/i, "");
  const negativo = /^[-−]/.test(semPrefixo);
  const decimal = valorDigitadoParaDecimal(negativo ? semPrefixo.slice(1) : semPrefixo);
  if (decimal === undefined) return undefined;
  const numero = Number(decimal);
  return negativo && numero !== 0 ? -numero : numero;
}

/**
 * Título e descrição, editados no lugar. Salva ao confirmar, nunca a cada tecla.
 *
 * `noLugar` (segunda passada, U-248): o editor mora na própria ficha, no lugar do título e da descrição, e não num
 * painel por cima. Abre com o foco no título, e o Esc desiste (como "Cancelar") sem fechar o popup em volta: o Esc é
 * capturado no documento, como o da `LinhaDeProp`, e só quando nenhuma lista de menções está aberta e o editor mora no
 * diálogo do topo (com uma confirmação por cima, o Esc é dela).
 */
export function TaskTitleDescriptionEditor({
  task,
  report,
  onClose,
  noLugar = false,
}: {
  readonly task: Task;
  readonly report: Report;
  readonly onClose: () => void;
  readonly noLugar?: boolean;
}) {
  const run = useRun();
  const state = useData((data) => data);
  const formulario = useRef<HTMLFormElement>(null);
  // O `onClose` de quem chama muda a cada render: o ouvinte do Esc lê o mais recente, sem se recriar.
  const desistir = useRef(onClose);
  useEffect(() => {
    desistir.current = onClose;
  }, [onClose]);
  useEffect(() => {
    if (!noLugar) return;
    formulario.current?.querySelector<HTMLInputElement>("input")?.focus();
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      const el = formulario.current;
      if (!el || el.querySelector("[role=listbox]") || !dentroDaModalDoTopo(el)) return;
      evento.stopPropagation();
      desistir.current();
    };
    document.addEventListener("keydown", aoTeclar, true);
    return () => document.removeEventListener("keydown", aoTeclar, true);
  }, [noLugar]);
  const [title, setTitle] = useState(task.title);
  // D-06: o editor abre com quem a Tarefa já menciona, então salvar só o título mantém a menção.
  const mencoes = useMencoes({
    texto: task.description,
    escolhidos: membrosMencionadosNaDescricao(state, task).flatMap((id) => {
      const membro = state.members.find((m) => m.id === id);
      return membro ? [{ id, nome: membro.displayName }] : [];
    }),
  });
  const [erro, setErro] = useState<string | null>(null);
  const idDoMenu = useId();
  const mudou = title.trim() !== task.title || mencoes.texto !== task.description;

  const salvar = () => {
    const result = run((data, memberId) =>
      updateTask(data, memberId, task.id, { title, description: mencoes.texto, descriptionMentions: mencoes.mencoesEfetivas }),
    );
    if (result.ok) {
      report(result, "Tarefa atualizada.");
      onClose();
    } else {
      // O painel cobre a página: o erro precisa estar AQUI, não atrás dele.
      setErro(result.error);
    }
  };

  return (
    <form
      ref={formulario}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (mudou && title.trim()) salvar();
      }}
    >
      <Field label="Título" {...(erro ? { error: erro } : {})}>
        {(id) => <TextInput id={id} value={title} onChange={setTitle} invalid={title.trim() === ""} />}
      </Field>
      <Field label="Descrição" hint="O que precisa ser feito, e o que conta como feito. @ menciona alguém.">
        {(id) => (
          <div className="relative">
            <TextArea
              id={id}
              value={mencoes.texto}
              onChange={mencoes.aoMudar}
              campoRef={mencoes.campoRef}
              onSelect={(event) => mencoes.aoSelecionar(event.currentTarget.selectionStart ?? 0)}
              onKeyDown={(event) => {
                mencoes.aoTeclar(event);
              }}
              ariaAutocomplete="list"
              {...(mencoes.sugestoes.length > 0 ? { ariaControls: idDoMenu } : {})}
              rows={5}
              autoGrow
            />
            <ListaDeMencoes
              id={idDoMenu}
              sugestoes={mencoes.sugestoes}
              sugestaoAtiva={mencoes.sugestaoAtiva}
              onEscolher={mencoes.mencionar}
              onPassar={mencoes.setSugestaoAtiva}
            />
          </div>
        )}
      </Field>
      <span className="flex justify-end gap-2">
        <Button onClick={onClose}>Cancelar</Button>
        <Button
          type="submit"
          variant="primary"
          disabled={!mudou || title.trim() === ""}
          disabledReason={title.trim() === "" ? "O título não pode ficar vazio." : "Nada mudou."}
        >
          Salvar
        </Button>
      </span>
    </form>
  );
}

/** O menu de "Pessoas para mencionar", o mesmo na descrição e no Comentário. */
function ListaDeMencoes({
  id,
  sugestoes,
  sugestaoAtiva,
  onEscolher,
  onPassar,
  presoNaBase,
}: {
  readonly id: string;
  readonly sugestoes: ReadonlyArray<{ readonly id: string; readonly displayName: string }>;
  readonly sugestaoAtiva: number;
  readonly onEscolher: (membro: { readonly id: string; readonly displayName: string }) => void;
  readonly onPassar: (indice: number) => void;
  /** Preso à base da coluna: o menu abre para cima. */
  readonly presoNaBase?: boolean;
}) {
  if (sugestoes.length === 0) return null;
  return (
    <ul
      id={id}
      role="listbox"
      aria-label="Pessoas para mencionar"
      className={`flutuante surgir-rapido absolute left-0 z-20 w-full max-w-xs overflow-hidden p-1 ${presoNaBase ? "bottom-full mb-1" : "top-full mt-1"}`}
    >
      {sugestoes.map((membro, index) => (
        <li key={membro.id} role="none">
          <button
            type="button"
            role="option"
            aria-selected={index === sugestaoAtiva}
            data-highlighted={index === sugestaoAtiva ? "" : undefined}
            onMouseEnter={() => onPassar(index)}
            // pointerdown, não click: o click tiraria o foco do campo antes de escolher.
            onPointerDown={(event) => {
              event.preventDefault();
              onEscolher(membro);
            }}
            className="item-menu w-full"
          >
            <ActorAvatar kind="member" name={membro.displayName} />
            <TextoTruncado className="min-w-0 flex-1">{membro.displayName}</TextoTruncado>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Prioridade, datas e estimativa: cada controle grava ao mudar. */
/** Um `datetime-local` lê e escreve no fuso do navegador; o Instante guardado é ISO. */
const localDateTime = (iso: string): string => {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Terceira passada · P3-7 (r2-escritor-a-2-02): a data que o campo pode gravar. O navegador dispara `input` a cada
 * pedaço da data, e cada valor intermediário que já forma data também chega aqui: digitando o ano, 0002, 0020 e 0202
 * antes de 2026. Só vale a data inteira, com o ano de quatro algarismos a partir de 1000 (o `datetime-local` também
 * com a hora).
 */
export function dataCompleta(valor: string, tipo: "date" | "datetime-local"): boolean {
  const forma = tipo === "date" ? /^(\d{4})-\d{2}-\d{2}$/ : /^(\d{4})-\d{2}-\d{2}T\d{2}:\d{2}/;
  const ano = forma.exec(valor)?.[1];
  return ano !== undefined && Number(ano) >= 1000;
}

/**
 * Terceira passada · P3-7 (r2-escritor-a-2-02) — O CAMPO DE DATA que não grava a data pela metade. Era um `input`
 * controlado que gravava em todo `onChange`: o Backspace no dia deixava o valor vazio, e o vazio gravava a Tarefa sem
 * data ("Vencimento alterado.", sem nenhum aviso de que o prazo tinha saído); cada ano intermediário (0002, 0020, 0202)
 * também gravava. Agora:
 *  - com o foco, o campo mostra um RASCUNHO; sem o foco, o valor gravado;
 *  - mudar só mexe no rascunho e reinicia uma espera de `--dur-pausa-da-data`; grava ao fim da espera, no blur e no
 *    Enter, só se a pessoa mudou o valor e só a data inteira (`dataCompleta`). A espera é necessária, não só o blur:
 *    a jornada do Financeiro (`scripts/jornada-financeiro.mjs`, `vencimento`) espera a gravação só com o `fill`;
 *  - o vazio com um pedaço incompleto (`validity.badInput`: o Backspace no dia) nunca grava, e no blur o campo volta ao
 *    gravado; o vazio de verdade (os três pedaços limpos, o "limpar" do navegador) tira a data só no blur ou no Enter,
 *    nunca pela espera (`aoTirar`, com o aviso "Vencimento removido.");
 *  - o Esc descarta o rascunho e a espera; desmontar também, sem gravar (o Esc da `LinhaDeProp` fecha a linha na
 *    captura, e o campo desmontado não recebe blur).
 */
function CampoDeData({
  id,
  tipo,
  gravado,
  aoGravar,
  aoTirar,
}: {
  readonly id: string;
  readonly tipo: "date" | "datetime-local";
  /** O valor gravado no formato do campo ("2026-12-04" ou "2026-12-04T14:30"), ou "" sem data. */
  readonly gravado: string;
  /** Grava a data inteira, no formato do campo. */
  readonly aoGravar: (valor: string) => void;
  /** Tira a data. */
  readonly aoTirar: () => void;
}) {
  const campo = useRef<HTMLInputElement>(null);
  // `null` é "a pessoa não mexeu": o campo mostra o gravado (também o que outro Membro gravou enquanto ele tinha o foco).
  const [rascunho, setRascunho] = useState<string | null>(null);
  // O que a espera e o blur leem: o rascunho de agora, se a pessoa mexeu e o que está gravado.
  const atual = useRef({ rascunho: gravado, mexeu: false, gravado, aoGravar, aoTirar });
  useEffect(() => {
    atual.current.gravado = gravado;
    atual.current.aoGravar = aoGravar;
    atual.current.aoTirar = aoTirar;
  });
  const espera = useRef<number | null>(null);
  const pararEspera = () => {
    if (espera.current !== null) window.clearTimeout(espera.current);
    espera.current = null;
  };
  // Desmontar (a linha que fecha pelo Esc, a célula que sai) não grava o que esperava.
  useEffect(() => pararEspera, []);

  /** Grava o rascunho se a pessoa mexeu e ele é uma data inteira diferente da gravada; o vazio de verdade tira a data. */
  const gravarSeMudou = (podeTirar: boolean) => {
    pararEspera();
    const { rascunho: valor, mexeu, gravado: antes } = atual.current;
    if (!mexeu) return;
    if (dataCompleta(valor, tipo)) {
      atual.current.mexeu = false;
      if (valor !== antes) atual.current.aoGravar(valor);
      return;
    }
    // O vazio com um pedaço incompleto (o Backspace no dia) não é "sem data": nunca grava.
    if (!podeTirar || valor !== "" || campo.current?.validity.badInput === true) return;
    atual.current.mexeu = false;
    if (antes !== "") atual.current.aoTirar();
  };

  return (
    <input
      ref={campo}
      id={id}
      type={tipo}
      value={rascunho ?? gravado}
      onFocus={() => {
        atual.current.rascunho = atual.current.gravado;
        atual.current.mexeu = false;
        setRascunho(null);
      }}
      onChange={(event) => {
        const valor = event.target.value;
        atual.current.rascunho = valor;
        atual.current.mexeu = true;
        setRascunho(valor);
        pararEspera();
        espera.current = window.setTimeout(() => gravarSeMudou(false), lerDuracao("--dur-pausa-da-data", { medidor: true }));
      }}
      onBlur={() => {
        gravarSeMudou(true);
        atual.current.mexeu = false;
        setRascunho(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") gravarSeMudou(true);
        else if (event.key === "Escape") {
          pararEspera();
          atual.current.mexeu = false;
          setRascunho(null);
        }
      }}
      className="campo"
    />
  );
}

export type AtributoEditavel = "prioridade" | "inicio" | "vencimento" | "estimativa";

export function TaskAttributeEditors({
  task,
  report,
  features,
  apenas,
  rotulo,
}: {
  readonly task: Task;
  readonly report: Report;
  readonly features: { readonly prioridade: boolean; readonly estimativa: boolean };
  /** Um controle só, sem rótulo — para a linha compacta da ficha, que já tem o seu. */
  readonly apenas?: AtributoEditavel;
  /**
   * Com `apenas`: o nome do controle, num <label> só para o leitor de tela ("Vencimento de Fase 4").
   * Na Tabela da Lista cada linha tem os seus editores, e sem isto eram 35 campos sem nome (trabalho-47).
   */
  readonly rotulo?: string;
}) {
  const run = useRun();
  const ids = useId();
  const [estimativa, setEstimativa] = useState(task.estimate !== undefined ? String(task.estimate) : "");

  const gravar = (patch: Parameters<typeof updateTask>[3], mensagem: string) => {
    const result = run((data, memberId) => updateTask(data, memberId, task.id, patch));
    report(result, mensagem);
    return result.ok;
  };

  /*
    A data preserva a FORMA que já tinha (6.2): uma Reunião com hora continua
    com hora — reescrevê-la como dia civil apagaria a hora e a tiraria da
    agenda. Data nova, sem forma anterior, nasce como dia civil.
  */
  // Terceira passada · P3-7 (r2-escritor-a-2-02): o `CampoDeData` grava só a data inteira, depois da pausa, no blur ou
  // no Enter; tirar a data é o vazio de verdade, e diz que tirou ("Vencimento removido.", não "alterado").
  const controleDeData = (
    id: string,
    atual: TaskDate | undefined,
    salvar: (date: TaskDate) => void,
    tirar: () => void,
  ) =>
    atual?.form === "instant" ? (
      <CampoDeData
        id={id}
        tipo="datetime-local"
        gravado={localDateTime(atual.value)}
        aoGravar={(valor) => salvar({ form: "instant", value: new Date(valor).toISOString() })}
        aoTirar={tirar}
      />
    ) : (
      <CampoDeData
        id={id}
        tipo="date"
        gravado={civil(atual)}
        aoGravar={(valor) => salvar({ form: "civilDay", value: valor })}
        aoTirar={tirar}
      />
    );

  const controlePrioridade = (
          <Select
            id={`${ids}-prioridade`}
            value={task.priority}
            onChange={(value) => gravar({ priority: value as Task["priority"] }, "Prioridade alterada.")}
            options={[
              { value: "urgente", label: "Urgente" },
              { value: "alta", label: "Alta" },
              { value: "normal", label: "Normal" },
              { value: "baixa", label: "Baixa" },
              { value: "semPrioridade", label: "Sem prioridade" },
            ]}
          />
  );
  const controleInicio = controleDeData(
    `${ids}-inicio`,
    task.startDate,
    (date) => gravar({ startDate: date }, "Início alterado."),
    () => gravar({ startDate: null }, "Início removido."),
  );
  const controleVencimento = controleDeData(
    `${ids}-vencimento`,
    task.dueDate,
    (date) => gravar({ dueDate: date }, "Vencimento alterado."),
    () => gravar({ dueDate: null }, "Vencimento removido."),
  );
  const controleEstimativa = (
          <input
            id={`${ids}-estimativa`}
            type="number"
            min={0}
            step={15}
            value={estimativa}
            onChange={(event) => setEstimativa(event.target.value)}
            onBlur={() => {
              const atual = task.estimate !== undefined ? String(task.estimate) : "";
              const novo = estimativa === "" ? null : Number(estimativa);
              if (novo === (task.estimate ?? null)) {
                setEstimativa(atual);
                return;
              }
              const ok = gravar({ estimate: novo }, "Estimativa alterada.");
              // Recusado: o campo volta ao que está gravado, não fica com o valor negado.
              if (!ok) setEstimativa(atual);
            }}
            placeholder="Ex.: 30"
            className="campo app-numero"
          />
  );

  const sozinho = (sufixo: string, controle: React.ReactNode) =>
    rotulo ? (
      <>
        <label className="sr-only" htmlFor={`${ids}-${sufixo}`}>
          {rotulo}
        </label>
        {controle}
      </>
    ) : (
      controle
    );
  if (apenas === "prioridade") return sozinho("prioridade", controlePrioridade);
  if (apenas === "inicio") return sozinho("inicio", controleInicio);
  if (apenas === "vencimento") return sozinho("vencimento", controleVencimento);
  if (apenas === "estimativa") return sozinho("estimativa", controleEstimativa);

  return (
    <>
      {features.prioridade ? (
        <div className={LINHA}>
          <dt className={ROTULO}>
            <label htmlFor={`${ids}-prioridade`}>Prioridade</label>
          </dt>
          <dd className="w-44">{controlePrioridade}</dd>
        </div>
      ) : null}
      <div className={LINHA}>
        <dt className={ROTULO}>
          <label htmlFor={`${ids}-inicio`}>Data de início</label>
        </dt>
        <dd className="w-52">{controleInicio}</dd>
      </div>
      <div className={LINHA}>
        <dt className={ROTULO}>
          <label htmlFor={`${ids}-vencimento`}>Data de vencimento</label>
        </dt>
        <dd className="w-52">{controleVencimento}</dd>
      </div>
      {features.estimativa ? (
        <div className={LINHA}>
          <dt className={ROTULO}>
            <label htmlFor={`${ids}-estimativa`}>Estimativa (min)</label>
          </dt>
          <dd className="w-44">{controleEstimativa}</dd>
        </div>
      ) : null}
    </>
  );
}

/** Um Valor de Campo, com o controle certo para o tipo da Definição. */
export function TaskFieldValueEditor({
  task,
  definition,
  report,
  soControle = false,
}: {
  readonly task: Task;
  readonly definition: FieldDefinition;
  readonly report: Report;
  /** Só o controle, sem rótulo — para a linha compacta da ficha. */
  readonly soControle?: boolean;
}) {
  const run = useRun();
  const state = useData((data) => data);
  const id = useId();
  const atual = task.fieldValues.find((v) => v.definitionId === definition.id && v.state === "ativo")?.value;
  // A moeda aparece à brasileira no campo ("1.500,00"), o mesmo jeito em que se digita.
  const textoGravado =
    atual === undefined || atual === null || Array.isArray(atual)
      ? ""
      : definition.type === "currency" && typeof atual === "number"
        ? atual.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
        : String(atual);
  const [texto, setTexto] = useState(textoGravado);

  const gravar = (value: FieldValue["value"]): boolean => {
    const result = run((data, memberId) => setTaskFieldValue(data, memberId, task.id, definition.id, value));
    // "Campo “Chave pix” gravado.": o nome do Campo é livre, e o particípio concorda com "Campo", não com ele.
    report(result, `Campo “${definition.name}” gravado.`);
    return result.ok;
  };
  const gravarTextoSeMudou = () => {
    if (texto === textoGravado) return;
    if (definition.type === "currency" && texto.trim() !== "") {
      /*
        Segunda passada (a regra do U-014 no Campo de moeda): "1.500" é mil e quinhentos, não 1,5. O campo é texto com
        teclado decimal e a regra é a do Valor do Negócio (`valorDigitadoParaDecimal`), com o sinal (`moedaDigitada`):
        o que ela recusa não grava, e o campo volta ao valor gravado com o motivo no aviso da ficha.
      */
      const numero = moedaDigitada(texto);
      if (numero === undefined) {
        report({ ok: false, error: `“${definition.name}”: informe um valor em reais com até 2 casas decimais, como 1.234,50.` }, "");
        setTexto(textoGravado);
        return;
      }
      if (typeof atual === "number" && numero === atual) {
        setTexto(textoGravado);
        return;
      }
      if (!gravar(numero)) setTexto(textoGravado);
      return;
    }
    const ok =
      definition.type === "number" || definition.type === "currency" || definition.type === "percent"
        ? gravar(texto.trim() === "" ? null : Number(texto))
        : gravar(texto === "" ? null : texto);
    // Recusado: o campo volta ao valor gravado.
    if (!ok) setTexto(textoGravado);
  };

  const rotulo = (
    <label htmlFor={id}>
      {definition.name}
      {definition.required ? <span aria-hidden="true"> *</span> : null}
    </label>
  );

  let controle: React.ReactNode;
  switch (definition.type) {
    case "singleSelect":
      controle = (
        <Select
          id={id}
          value={typeof atual === "string" ? atual : ""}
          onChange={(value) => gravar(value || null)}
          placeholder="Escolher"
          options={(definition.options ?? []).map((o) => ({ value: o, label: o }))}
        />
      );
      break;
    case "multiSelect":
      controle = (
        <MultiSelect
          id={id}
          values={Array.isArray(atual) ? atual.map(String) : []}
          onChange={(values) => gravar([...values])}
          placeholder="Escolher"
          options={(definition.options ?? []).map((o) => ({ value: o, label: o }))}
        />
      );
      break;
    case "checkbox":
      controle = (
        <input
          id={id}
          type="checkbox"
          checked={atual === true}
          onChange={(event) => gravar(event.target.checked)}
          className="size-4 accent-[var(--acento)]"
        />
      );
      break;
    case "person":
      controle = (
        <Select
          id={id}
          value={typeof atual === "string" ? atual : ""}
          onChange={(value) => gravar(value || null)}
          searchable
          placeholder="Escolher a pessoa"
          options={state.members.filter((m) => m.state === "ativo").map((m) => ({ value: m.id, label: m.displayName }))}
        />
      );
      break;
    case "file":
      // Checklist 7.3 — o arquivo sobe de verdade ao Storage; o Campo guarda os ids.
      controle = (
        <CampoDeArquivo
          id={id}
          task={task}
          definition={definition}
          atual={atual}
          gravar={gravar}
          aoEnviar={(nome) => report({ ok: true, value: nome }, `Arquivo “${nome}” enviado em “${definition.name}”.`)}
        />
      );
      break;
    case "date":
    case "dateTime":
      // Terceira passada · P3-7 (r2-escritor-a-2-02): as mesmas regras do Início e do Vencimento; o aviso continua
      // "Campo “X” gravado.", também quando tira a data.
      controle = (
        <CampoDeData
          id={id}
          tipo={definition.type === "date" ? "date" : "datetime-local"}
          gravado={
            typeof atual === "string"
              ? definition.type === "date"
                ? atual.slice(0, 10)
                : localDateTime(atual)
              : ""
          }
          aoGravar={(valor) => gravar(definition.type === "date" ? valor : new Date(valor).toISOString())}
          aoTirar={() => gravar(null)}
        />
      );
      break;
    case "longText":
      controle = (
        <textarea
          id={id}
          value={texto}
          onChange={(event) => setTexto(event.target.value)}
          onBlur={gravarTextoSeMudou}
          rows={3}
          className="campo"
        />
      );
      break;
    default:
      controle = (
        <input
          id={id}
          type={
            definition.type === "number" || definition.type === "percent"
              ? "number"
              : definition.type === "email"
                ? "email"
                : definition.type === "url"
                  ? "url"
                  : definition.type === "phone"
                    ? "tel"
                    : "text"
          }
          value={texto}
          onChange={(event) => setTexto(event.target.value)}
          onBlur={gravarTextoSeMudou}
          onKeyDown={(event) => {
            if (event.key === "Enter") (event.target as HTMLInputElement).blur();
          }}
          // A moeda é texto com teclado decimal (o "1.500" do número do navegador virava 1,5).
          {...(definition.type === "currency" ? { inputMode: "decimal" as const, autoComplete: "off", placeholder: "Ex.: 1.234,50" } : {})}
          aria-required={definition.required}
          className={definition.type === "currency" ? "campo app-numero" : "campo"}
        />
      );
  }

  // Na linha compacta da ficha o rótulo à vista é da `LinhaDeProp`: o controle ganha o nome do Campo só para o leitor
  // de tela (antes o campo de texto, o seletor e a caixa abriam sem nome nenhum), como os editores de data e Prioridade.
  if (soControle)
    return (
      <>
        <label className="sr-only" htmlFor={id}>
          {definition.name}
        </label>
        {controle}
      </>
    );

  return (
    <div className={LINHA}>
      {/* O nome do Campo é livre e pode ser longo: aqui o rótulo quebra linha em vez de empurrar o controle para fora do painel. */}
      <dt className="app-meta min-w-0">{rotulo}</dt>
      <dd className={definition.type === "checkbox" ? "shrink-0 pt-1.5" : "w-56 max-w-[60%] shrink-0"}>{controle}</dd>
    </div>
  );
}

/** Tags do Catálogo. */
export function TaskTagsEditor({ task, report, id }: { readonly task: Task; readonly report: Report; readonly id?: string }) {
  const run = useRun();
  const tags = useData((data) => data.tags);
  return (
    <MultiSelect
      {...(id ? { id } : {})}
      values={task.tagIds}
      onChange={(values) => report(run((data, memberId) => setTaskTags(data, memberId, task.id, values)), "Tags atualizadas.")}
      placeholder="Sem Tag"
      options={tags.filter((t) => t.lifecycle === "ativo").map((t) => ({ value: t.id, label: t.name }))}
    />
  );
}

/** Acompanhar: quem observa recebe o que acontece sem ser Responsável. */
export function TaskWatchers({ task, report }: { readonly task: Task; readonly report: Report }) {
  const run = useRun();
  const { memberId } = useSession();
  const members = useData((data) => data.members);
  const euObservo = task.observerMemberIds.includes(memberId);
  return (
    <div className="grid gap-2">
      <span>
        <Button
          onClick={() =>
            report(
              run((data, id) => watchTask(data, id, task.id, id, !euObservo)),
              euObservo ? "Você deixou de acompanhar." : "Você passou a acompanhar.",
            )
          }
        >
          {euObservo ? "Deixar de acompanhar" : "Acompanhar"}
        </Button>
      </span>
      <label htmlFor="observadores-da-tarefa" className="sr-only">
        Outros Observadores
      </label>
      <MultiSelect
        id="observadores-da-tarefa"
        values={task.observerMemberIds}
        onChange={(values) => {
          const atual = new Set(task.observerMemberIds);
          const novo = new Set(values);
          for (const id of values) if (!atual.has(id)) report(run((data, me) => watchTask(data, me, task.id, id, true)), "Observador adicionado.");
          for (const id of task.observerMemberIds) if (!novo.has(id)) report(run((data, me) => watchTask(data, me, task.id, id, false)), "Observador removido.");
        }}
        placeholder="Ninguém observa"
        options={members.filter((m) => m.state === "ativo").map((m) => ({ value: m.id, label: m.displayName }))}
      />
    </div>
  );
}

/** O compositor de Comentário: texto, menções e, quando responde, o fio. */
function CommentComposer({
  task,
  report,
  parentCommentId,
  onDone,
  autoFocus,
  presoNaBase,
}: {
  readonly task: Task;
  readonly report: Report;
  readonly parentCommentId?: string;
  readonly onDone?: () => void;
  readonly autoFocus?: boolean;
  /** Preso à base da coluna: o menu de menções abre para cima. */
  readonly presoNaBase?: boolean;
}) {
  const run = useRun();
  const mencoes = useMencoes({ texto: "" });
  const { texto, campoRef: ligarCampo } = mencoes;
  const id = useId();

  const enviar = () => {
    const result = run((data, memberId) =>
      addTaskComment(data, memberId, task.id, {
        content: texto,
        ...(parentCommentId ? { parentCommentId } : {}),
        mentions: mencoes.mencoesEfetivas,
      }),
    );
    report(result, parentCommentId ? "Resposta enviada." : "Comentário enviado.");
    if (result.ok) {
      mencoes.limpar();
      onDone?.();
    }
  };

  return (
    <form
      className="grid gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (texto.trim()) enviar();
      }}
    >
      <label htmlFor={id} className="sr-only">
        {parentCommentId ? "Responder" : "Novo comentário"}
      </label>
      <div className="relative">
        <textarea
          ref={ligarCampo}
          id={id}
          value={texto}
          onChange={(event) => mencoes.aoMudar(event.target.value, event.target.selectionStart ?? event.target.value.length)}
          onSelect={(event) => mencoes.aoSelecionar(event.currentTarget.selectionStart ?? 0)}
          onKeyDown={(event) => {
            // Com o menu de "@" aberto, as setas e o Enter escolhem; Esc fecha só o menu.
            if (mencoes.aoTeclar(event)) return;
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && texto.trim()) {
              event.preventDefault();
              enviar();
            }
          }}
          rows={2}
          autoFocus={autoFocus}
          aria-autocomplete="list"
          aria-controls={mencoes.sugestoes.length > 0 ? `${id}-sugestoes` : undefined}
          // O atalho que o campo atende, para o leitor de tela: o placeholder não o diz mais.
          aria-keyshortcuts="Control+Enter"
          // U-069 — curto o bastante para caber inteiro nas duas linhas do campo; o Ctrl+Enter fica na dica do Enviar
          // (também com o campo vazio) e no `aria-keyshortcuts` do campo.
          placeholder={parentCommentId ? "Responder…" : "Escreva um comentário. @ menciona alguém."}
          // `block`: como inline, a textarea deixa um vão de linha embaixo e o
          // botão ancorado no pé do invólucro escorrega para fora dela.
          className="campo block"
          // O canto inferior direito é do botão de enviar: o texto não passa por baixo dele.
          style={{ height: "auto", paddingBlock: "var(--e-2)", paddingRight: "var(--controle-h)", resize: "none" }}
        />
        <button
          type="submit"
          aria-label={parentCommentId ? "Responder" : "Enviar"}
          title={texto.trim() === "" ? "Escreva o comentário antes de enviar. Ctrl+Enter envia." : `${parentCommentId ? "Responder" : "Enviar"} (Ctrl+Enter)`}
          disabled={texto.trim() === ""}
          className="btn-icone btn-icone-enviar absolute"
          style={{ right: "var(--e-1)", bottom: "var(--e-1)" }}
        >
          <Icone de={Send} tamanho="xs" />
        </button>
        <ListaDeMencoes
          id={`${id}-sugestoes`}
          sugestoes={mencoes.sugestoes}
          sugestaoAtiva={mencoes.sugestaoAtiva}
          onEscolher={mencoes.mencionar}
          onPassar={mencoes.setSugestaoAtiva}
          {...(presoNaBase ? { presoNaBase } : {})}
        />
      </div>
      {onDone ? (
        <div className="flex justify-end">
          <Button size="sm" variant="ghost" onClick={onDone}>
            Cancelar
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/**
 * Os Comentários como CONVERSA: uma coluna de altura fixa em que as mensagens
 * rolam e o compositor fica preso na base — o mesmo desenho da Caixa de
 * Entrada. O que é seu vem à direita no lavado do acento; o dos outros vem à
 * esquerda. Os fios continuam: a resposta recua sob a raiz, "Responder" e
 * "Resolver" ficam sob o último balão do fio, e o fio resolvido recolhe numa
 * linha só.
 */
export function TaskComments({
  task,
  report,
  authorLabel,
  readOnly,
  antes,
  busca = "",
  ocultarComentarios = false,
  motivoDeSoLeitura,
}: {
  readonly task: Task;
  readonly report: Report;
  readonly authorLabel: (actor: ActorRef) => string;
  readonly readOnly: boolean;
  /** Por que não se comenta (a Tarefa na lixeira, o Papel): dito no lugar do compositor. */
  readonly motivoDeSoLeitura?: string;
  /** O que vem antes das mensagens na mesma rolagem — a Atividade recolhida. */
  readonly antes?: React.ReactNode;
  /** A busca do cabeçalho da Atividade: só os fios com o termo ficam à mostra. */
  readonly busca?: string;
  /** O filtro "Só atividade" do cabeçalho esconde os Comentários. */
  readonly ocultarComentarios?: boolean;
}) {
  const run = useRun();
  // O Comentário recém-enviado surge; os outros já estão.
  const recente = useRecente();
  const fmt = useFormat();
  const { memberId } = useSession();
  const members = useData((data) => data.members);
  const state = useData((data) => data);
  const [respondendo, setRespondendo] = useState<string | null>(null);
  // FUND-10 — editar em linha e excluir com confirmação (RN-TAR-13).
  const [editando, setEditando] = useState<string | null>(null);
  const [textoEditado, setTextoEditado] = useState("");
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const administra = administraOEspaco(state, memberId) || containerAdminRefusal(state, memberId, "list", task.listId) === undefined;
  const rolagem = useRef<HTMLDivElement>(null);
  // O feedback das ações da conversa fica NA conversa, acima do compositor —
  // um Toast lá no centro da tela ficaria longe de onde a pessoa está.
  const [aviso, setAviso] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const reportar: Report = (result, message) => {
    setAviso(result.ok ? { tone: "success", text: message } : { tone: "error", text: result.error ?? "Não foi possível concluir a operação." });
  };
  void report;

  const vivos = task.comments.filter((c) => !c.deletedAt);
  const termo = normalizar(busca.trim());
  const casa = (c: (typeof vivos)[number]) => termo === "" || normalizar(c.content).includes(termo);
  // Um Comentário raiz excluído que ainda tem respostas vivas fica como marcador, para o fio não perder o encadeamento.
  const raizes = ocultarComentarios
    ? []
    : task.comments
        .filter((c) => !c.parentCommentId)
        .filter((c) => !c.deletedAt || vivos.some((r) => r.parentCommentId === c.id))
        .filter((c) => casa(c) || vivos.some((r) => r.parentCommentId === c.id && casa(r)))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const respostasDe = (id: string) => vivos.filter((c) => c.parentCommentId === id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const nomeDaMencao = (m: { readonly type: string; readonly id: string }) =>
    m.type === "member" ? (members.find((x) => x.id === m.id)?.displayName ?? m.id) : m.id;
  const minha = (c: (typeof vivos)[number]) => c.author.kind === "member" && c.author.id === memberId;

  // A rolagem tem três casos, e a ordem importa:
  //  · na MONTAGEM com #comentario-<id> na URL (link de Notificações), rola até
  //    o comentário — o Next faz isso no layout, e um scrollTop=scrollHeight
  //    passivo depois desfaria;
  //  · chegou comentário RAIZ novo: desce ao fim, como um chat;
  //  · chegou RESPOSTA: rola até ela, sem pular para o fim de um fio alheio.
  //  Remoções não mexem na rolagem.
  const contagemAnterior = useRef<number | null>(null);
  useEffect(() => {
    const el = rolagem.current;
    if (!el) return;
    const anterior = contagemAnterior.current;
    contagemAnterior.current = vivos.length;
    if (anterior === null) {
      const alvo = window.location.hash.startsWith("#comentario-") ? document.getElementById(window.location.hash.slice(1)) : null;
      if (alvo && el.contains(alvo)) alvo.scrollIntoView({ block: "center" });
      else el.scrollTop = el.scrollHeight;
      return;
    }
    if (vivos.length <= anterior) return;
    const novo = [...vivos].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (novo && novo.parentCommentId) document.getElementById(`comentario-${novo.id}`)?.scrollIntoView({ block: "nearest" });
    else el.scrollTop = el.scrollHeight;
  }, [vivos]);

  const resolver = (id: string, resolved: boolean) =>
    reportar(
      run((data, actor) => resolveTaskComment(data, actor, task.id, id, resolved)),
      resolved ? "Fio resolvido." : "Fio reaberto.",
    );
  const salvarEdicao = (id: string) => {
    const result = run((data, actor) => editTaskComment(data, actor, task.id, id, textoEditado));
    reportar(result, "Comentário editado.");
    if (result.ok) setEditando(null);
  };
  const excluir = (id: string) => {
    const comment = task.comments.find((c) => c.id === id);
    reportar(run((data, actor) => deleteTaskComment(data, actor, task.id, id)), comment?.parentCommentId ? "Resposta excluída." : "Comentário excluído.");
    setExcluindo(null);
  };

  // O balão: o seu à direita no acento, o dos outros à esquerda na superfície.
  const Balao = ({ comment, resposta }: { readonly comment: (typeof vivos)[number]; readonly resposta?: boolean }) => {
    const meu = minha(comment);
    const podeMexer = !readOnly && !comment.deletedAt && (meu || administra);
    const emEdicao = editando === comment.id;
    return (
      <div id={`comentario-${comment.id}`} className={cn("flex scroll-mt-4", ITEM_COM_ACOES, meu ? "justify-end" : "justify-start", resposta && (meu ? "mr-5" : "ml-5"), comment.id === recente && "surgir")}>
        <div
          className={`min-w-0 max-w-[88%] rounded-[var(--r-painel)] px-3 py-2 ${meu ? "rounded-br-md" : "rounded-bl-md"}`}
          style={{
            background: comment.deletedAt ? "transparent" : meu ? "var(--acento-lavado)" : "var(--superficie-2)",
            border: `1px ${comment.deletedAt ? "dashed" : "solid"} ${meu && !comment.deletedAt ? "var(--linha-acento)" : "var(--linha)"}`,
          }}
        >
          {comment.deletedAt ? (
            <p className="app-base italic" style={{ color: "var(--texto-4)" }}>
              Comentário excluído
            </p>
          ) : emEdicao ? (
            <form
              className="grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (textoEditado.trim()) salvarEdicao(comment.id);
              }}
            >
              <label htmlFor={`editar-${comment.id}`} className="sr-only">
                Editar comentário
              </label>
              <TextArea id={`editar-${comment.id}`} value={textoEditado} onChange={setTextoEditado} rows={3} />
              <span className="flex justify-end gap-1">
                <Button size="sm" variant="ghost" onClick={() => setEditando(null)}>
                  Cancelar
                </Button>
                <Button size="sm" variant="primary" type="submit" disabled={textoEditado.trim() === ""} disabledReason="Escreva o comentário antes de salvar.">
                  Salvar
                </Button>
              </span>
            </form>
          ) : (
            <p className="app-base whitespace-pre-wrap break-words" style={{ color: "var(--texto)" }}>
              {comment.content}
            </p>
          )}
          <p className="app-meta mt-1 flex flex-wrap items-center gap-x-1">
            <span>
              {meu ? "Você" : authorLabel(comment.author)}
              {comment.authorDelegate ? ` · em nome de ${authorLabel(comment.authorDelegate)}` : ""} · {fmt.relative(comment.createdAt)}
              {comment.editedAt && !comment.deletedAt ? " · editado" : ""}
              {comment.mentions.length > 0 && !comment.deletedAt ? ` · mencionou ${comment.mentions.map(nomeDaMencao).join(", ")}` : ""}
            </span>
            {podeMexer && !emEdicao ? (
              // U-247 — Editar e Excluir no hover e no foco do balão (sempre no toque); Excluir por último, em vermelho,
              // e os dois dizem de quem é o comentário.
              <span className={cn("ml-auto", ACOES_DO_ITEM)}>
                <BotaoDeIcone
                  rotulo={meu ? "Editar o seu comentário" : `Editar o comentário de ${authorLabel(comment.author)}`}
                  icone={Pencil}
                  tamanho="xs"
                  onClick={() => {
                    setTextoEditado(comment.content);
                    setEditando(comment.id);
                  }}
                />
                <BotaoDeIcone
                  rotulo={meu ? "Excluir o seu comentário" : `Excluir o comentário de ${authorLabel(comment.author)}`}
                  icone={Trash2}
                  tamanho="xs"
                  perigo
                  onClick={() => setExcluindo(comment.id)}
                />
              </span>
            ) : null}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ConfirmDialog
        open={excluindo !== null}
        title="Excluir este comentário?"
        description="Fica o marcador “Comentário excluído” no lugar, para as respostas não perderem o fio. O fato vai ao Registro de Atividade."
        confirmLabel="Excluir"
        destructive
        onConfirm={() => {
          if (excluindo) excluir(excluindo);
        }}
        onCancel={() => setExcluindo(null)}
      />
      <div ref={rolagem} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-3">
        {/* Encostado embaixo, como um chat: o espaço vazio fica em cima. */}
        <div className="flex min-h-full flex-col justify-end gap-4">
        {antes}
        {raizes.length === 0 ? (
          antes ? null : <EmptyState compact title="Nenhum comentário ainda." hint={readOnly ? undefined : "O que você escrever aqui fica na Tarefa, com autor e hora."} />
        ) : (
          <ol className="grid gap-4">
            {raizes.map((raiz) => {
              const respostas = respostasDe(raiz.id);
              const resolvido = raiz.resolved !== undefined;
              return (
                <li key={raiz.id} className="grid gap-2">
                  {resolvido ? (
                    <details className="painel px-3 py-2">
                      <summary className="app-meta flex cursor-pointer flex-wrap items-center gap-2">
                        <Icone de={Check} tamanho="xs" style={{ color: "var(--sucesso)" }} />
                        Fio resolvido por {members.find((m) => m.id === raiz.resolved?.by)?.displayName ?? (raiz.resolved ? nomeDoAgente(state, raiz.resolved.by) : "alguém")} · {raiz.content.slice(0, 48)}
                        {raiz.content.length > 48 ? "…" : ""}
                        {respostas.length > 0 ? ` · ${contagem(respostas.length, "resposta", "respostas")}` : ""}
                      </summary>
                      <div className="mt-2 grid gap-2">
                        <Balao comment={raiz} />
                        {respostas.map((r) => <Balao key={r.id} comment={r} resposta />)}
                        {readOnly ? null : (
                          <span>
                            <Button size="sm" variant="ghost" onClick={() => resolver(raiz.id, false)} icon={<Icone de={RotateCcw} tamanho="xs" />}>
                              Reabrir fio
                            </Button>
                          </span>
                        )}
                      </div>
                    </details>
                  ) : (
                    <>
                      <Balao comment={raiz} />
                      {respostas.map((r) => <Balao key={r.id} comment={r} resposta />)}
                      {readOnly ? null : respondendo === raiz.id ? (
                        <div className="ml-5">
                          <CommentComposer
                            task={task}
                            report={reportar}
                            parentCommentId={raiz.id}
                            onDone={() => {
                              setRespondendo(null);
                              // O foco volta ao botão que abriu o compositor, não para o body.
                              window.setTimeout(() => document.getElementById(`responder-${raiz.id}`)?.querySelector("button")?.focus({ preventScroll: true }), 0);
                            }}
                            autoFocus
                          />
                        </div>
                      ) : (
                        <span className={`flex gap-1 ${minha(respostas.at(-1) ?? raiz) ? "justify-end" : "ml-5"}`}>
                          <span id={`responder-${raiz.id}`} className="contents">
                            <Button size="sm" variant="ghost" onClick={() => setRespondendo(raiz.id)} icon={<Icone de={MessageSquareReply} tamanho="xs" />}>
                              Responder
                            </Button>
                          </span>
                          <Button size="sm" variant="ghost" onClick={() => resolver(raiz.id, true)} icon={<Icone de={Check} tamanho="xs" />}>
                            Resolver
                          </Button>
                        </span>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        )}
        </div>
      </div>
      {readOnly ? (
        <p className="app-meta shrink-0 px-3 py-2" style={{ borderTop: "1px solid var(--linha)" }}>
          {motivoDeSoLeitura ?? "Você não comenta nesta Tarefa."}
        </p>
      ) : (
        // A doca do robô flutuante, no modo "acima": a coluna é estreita (~300 px)
        // e o recuo do robô a espremeria; ele sobe acima da barra, e a lista de
        // comentários, que passa a ficar sob ele, ganha a reserva no fim.
        <div className="doca-do-robo shrink-0 p-3" data-robo="acima" style={{ borderTop: "1px solid var(--linha)" }}>
          {aviso ? (
            <div className="mb-2">
              <Toast tone={aviso.tone} onDismiss={() => setAviso(null)}>
                {aviso.text}
              </Toast>
            </div>
          ) : null}
          <CommentComposer task={task} report={reportar} presoNaBase />
        </div>
      )}
    </div>
  );
}
