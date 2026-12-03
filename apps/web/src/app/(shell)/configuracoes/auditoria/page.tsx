"use client";

/**
 * T50 — Auditoria.
 *
 * A6.2 — every recorded action carries the actor and, when there is one, the
 * delegate ("em nome de"). A6.4 / INV-ET-12 — the record survives both the
 * removal of the Member who acted and the elimination of the object, which is
 * why the object NAME is stored on the record instead of being looked up.
 *
 * Pente fino de 2026-11-24: o tipo de objeto e os valores da mudança saem em
 * português (U-197: "approvalRequest", "fieldDefinition" e "naLixeira" eram
 * código), os números com separador de milhar e o plural certo; e o Ato de
 * governança, raro e poderoso, saiu do topo da consulta para um botão do
 * cabeçalho (U-198), que pede o Recurso pelo NOME (os que os Registros citam) e
 * só na falta dele pelo identificador.
 */

import Link from "next/link";
import { useId, useState } from "react";
import { useAtividadesDoCrm } from "@/dados/crm/atividades";
import { useData } from "@/dados/store";
import { useAtividadeDeTarefas } from "@/dados/tarefas/consultas-raras";
import { actorLabel } from "@n1/dominio/derive";
import { ehAlteracaoDeDescricao } from "@n1/dominio/descricao-da-tarefa";
import { FIELD_TYPE_LABEL, OBJECT_TYPE_LABEL } from "@/features/shell/format";
import { useFormat } from "@/features/shell/use-format";
import {
  BarraDeFiltros,
  Button,
  ConfirmDialog,
  CorpoDeTela,
  EmptyState,
  Field,
  ladoSemValor,
  limparPluralDoDominio,
  PageHeader,
  Pilula,
  Select,
  semCodigoDeRegra,
  TextInput,
  Toast,
  type TomPilula,
} from "@/features/shell/ui";
import {
  GovernanceAccessDialog,
  useGovernanceAccessDialog,
} from "@/features/configuracoes/governance-access-dialog";
import type { ActorRef } from "@n1/dominio/types";
import type { ActivityRecord } from "@n1/dominio/types/primitives";

const RESULT_LABEL: Record<string, string> = {
  ok: "concluída",
  denied: "negada",
  failed: "falhou",
};

/** O tom da pílula de resultado: negada pede atenção, falha é erro. */
const RESULT_TONE: Record<string, TomPilula> = {
  ok: "neutro",
  denied: "aviso",
  failed: "erro",
};

const PAGE_SIZE = 50;

/** Os tipos que o rótulo do domínio ainda não nomeia: sem isto, o filtro e a coluna mostravam o código (U-197). */
const ROTULO_DO_TIPO: Readonly<Record<string, string>> = {
  ...OBJECT_TYPE_LABEL,
  // O termo do glossário, o mesmo da ação da própria linha ("Solicitação de Aprovação aprovada").
  approvalRequest: "Solicitação de Aprovação",
  chatFolder: "Pasta do Chat",
  chatSession: "Sessão de Chat",
  fieldDefinition: "Definição de Campo",
  fieldDefinitionOption: "Opção de Campo",
  integration: "Integração",
  tag: "Tag",
  template: "Template",
  form: "Formulário",
  view: "Visualização",
  catalogItem: "Item de catálogo",
  tool: "Ferramenta",
  source: "Fonte de Conhecimento",
  sprint: "Sprint",
  // Terceira passada · P3-6 (U-197): o evolver de Contas a receber grava "criar" sobre a Concessão que ele cria.
  grant: "Concessão",
};

const rotuloDoTipo = (tipo: string): string => ROTULO_DO_TIPO[tipo] ?? tipo;

/**
 * Os estados do ciclo de vida que um Registro grava como antes e depois (`ativo`, `arquivado`, `naLixeira`). Terceira
 * passada · P3-6 (U-197): a Automação e o Agente também têm `rascunho` e `pausado` (`AiLifecycle`), e a Automação
 * enviada à lixeira grava "rascunho" antes: sem eles aqui, a Mudança saía "rascunho → naLixeira", com o código.
 */
const CICLO_DE_VIDA: ReadonlySet<string> = new Set(["ativo", "arquivado", "naLixeira", "rascunho", "pausado"]);

/**
 * Terceira passada · P3-6 (U-197): os tipos cujo nome é feminino ("Definição de Campo criada", "Lista criada"). Os
 * outros ficam no masculino ("Status criado", "Espaço criado"); um tipo novo sem entrada aqui cai no masculino.
 */
const TIPO_FEMININO: ReadonlySet<string> = new Set([
  "folder",
  "subfolder",
  "list",
  "queue",
  "inbox",
  "task",
  "company",
  "conversation",
  "message",
  "collection",
  "skill",
  "automation",
  "team",
  "comunidade",
  "agentExecution",
  "automationExecution",
  "approval",
  "approvalRequest",
  "stage",
  "participacao",
  "chatFolder",
  "chatSession",
  "fieldDefinition",
  "fieldDefinitionOption",
  "integration",
  "tag",
  "view",
  "tool",
  "source",
  "sprint",
  "grant",
]);

/**
 * Terceira passada · P3-6 (U-197): a ação como a tela a mostra. A importação de 18/11 e os evolvers do domínio
 * (Contas a receber, Solicitação de pagamento, a configuração por Empresa e o Processo de Projetos) gravam o verbo cru
 * "criar"; a operação normal grava a frase pronta ("Definição de Campo criada"). Só o "criar" vira o particípio que
 * concorda com o tipo; qualquer outra ação sai como foi gravada, sem o código de regra. O certo, mais tarde, é o
 * domínio gravar a frase pronta: aqui a tela só corrige na hora de mostrar.
 */
function acaoNaTela(record: ActivityRecord): string {
  if (record.action.trim() === "criar") return `${rotuloDoTipo(record.objectType)} ${TIPO_FEMININO.has(record.objectType) ? "criada" : "criado"}`;
  return semCodigoDeRegra(record.action);
}

/**
 * Terceira passada · P3-6 (U-197): o detalhe como a tela o mostra. A importação grava no Registro de um Campo o código
 * do tipo dele ("longText", "singleSelect"), que sai pelo rótulo da casca ("Tipo: texto longo"); o resto, sem o código de
 * regra, como antes.
 */
function detalheNaTela(record: ActivityRecord): string | undefined {
  if (!record.detail) return undefined;
  if (record.objectType === "fieldDefinition" && Object.hasOwn(FIELD_TYPE_LABEL, record.detail)) return `Tipo: ${FIELD_TYPE_LABEL[record.detail]}`;
  return semCodigoDeRegra(record.detail);
}

/**
 * Os CÓDIGOS que aparecem como antes e depois de uma mudança, em palavras (U-197:
 * "naLixeira"), e só no Registro que os grava: o de ciclo de vida (os dois lados
 * são estados) e o de prioridade. Fora dele, o texto é dado: um Campo que mudou
 * de "ok" para "nok" sai como foi escrito, nunca "concluída → nok".
 */
function rotuloDoCodigo(record: ActivityRecord, valor: string): string | undefined {
  if (valor === "naLixeira") {
    const lados = [record.before, record.after].filter((v): v is string => v !== undefined && !ladoSemValor(v));
    return lados.every((lado) => CICLO_DE_VIDA.has(lado)) ? "na lixeira" : undefined;
  }
  if (valor === "semPrioridade") return /prioridade/i.test(record.action) ? "sem prioridade" : undefined;
  return undefined;
}

/** O Recurso que o ato de governança alcança: os contêineres e as Coleções. */
const TIPOS_DE_RECURSO = new Set(["space", "folder", "list", "collection"]);

export default function AuditoriaPage() {
  const state = useData((data) => data);
  const fmt = useFormat();
  const [actorKind, setActorKind] = useState<"todos" | ActorRef["kind"]>("todos");
  const [objectType, setObjectType] = useState("todos");
  const [result, setResult] = useState<"todos" | "ok" | "denied" | "failed">("todos");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const { governedResourceId, openGovernance, closeGovernance } = useGovernanceAccessDialog();
  // Três fontes se juntam aqui: a Atividade da estrutura (`state.activity`, tudo menos Tarefa no estado parcial), a de
  // Tarefa (`GET /tarefas/atividade`, 18-18) e a do CRM novo (`GET /atividades`). As duas últimas são paginadas por
  // cursor composto `(at, id)`: a primeira página não tem cursor, "Mostrar mais" põe o da última linha mostrada.
  const [cursor, setCursor] = useState<{ ate: string; ateId: string } | undefined>(undefined);
  const [cursorDasTarefas, setCursorDasTarefas] = useState<{ ate: string; ateId: string } | undefined>(undefined);
  const [doCrm, setDoCrm] = useState<ReadonlyMap<string, ActivityRecord>>(new Map());
  const [dasTarefas, setDasTarefas] = useState<ReadonlyMap<string, ActivityRecord>>(new Map());
  const { data: paginaDoCrm, error: erroDoCrm } = useAtividadesDoCrm({ limite: PAGE_SIZE, ...(cursor ?? {}) });
  // Pede UMA linha a mais que a página: a rota devolve só o array, e a sobra é o aviso de que há mais atrás.
  const { itens: paginaDasTarefas, erro: erroDasTarefas } = useAtividadeDeTarefas({ limite: PAGE_SIZE + 1, ...(cursorDasTarefas ?? {}) });
  const [resourceProbe, setResourceProbe] = useState("");
  const [recursoEscolhido, setRecursoEscolhido] = useState("");
  const [escolhendoRecurso, setEscolhendoRecurso] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const idAtor = useId();
  const idTipo = useId();
  const idResultado = useId();
  const idBusca = useId();

  // As páginas já lidas das fontes novas se acumulam por id; a página que chega soma, nunca troca.
  // Estado derivado durante a renderização (sem efeito): só atualiza quando há id ainda não visto,
  // então a renderização seguinte já não encontra novidade e o laço termina.
  if (paginaDoCrm && !paginaDoCrm.itens.every((item) => doCrm.has(item.id))) {
    const proximas = new Map(doCrm);
    for (const item of paginaDoCrm.itens) proximas.set(item.id, item);
    setDoCrm(proximas);
  }
  const mostradasDasTarefas = paginaDasTarefas?.slice(0, PAGE_SIZE);
  if (mostradasDasTarefas && !mostradasDasTarefas.every((item) => dasTarefas.has(item.id))) {
    const proximas = new Map(dasTarefas);
    for (const item of mostradasDasTarefas) proximas.set(item.id, item);
    setDasTarefas(proximas);
  }

  // A página cheia pode ter mais atrás dela; uma curta (ou nenhuma) é o fim da fonte.
  const ultimaDoCrm = paginaDoCrm?.itens.at(-1);
  const haMaisNoCrm = (paginaDoCrm?.itens.length ?? 0) >= PAGE_SIZE && ultimaDoCrm !== undefined;
  const ultimaDasTarefas = mostradasDasTarefas?.at(-1);
  const haMaisNasTarefas = (paginaDasTarefas?.length ?? 0) > PAGE_SIZE && ultimaDasTarefas !== undefined;

  // Junta por id (no modo inteiro a estrutura já traz a Atividade de Tarefa, e a rota a repete) e mistura por `at`:
  // a ordenação é estável, então o empate fica com a ordem de cada fonte.
  const juntas = new Map<string, ActivityRecord>();
  for (const fonte of [state.activity, dasTarefas.values(), doCrm.values()]) for (const registro of fonte) juntas.set(registro.id, registro);
  const todas = [...juntas.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const objectTypes = [...new Set(todas.map((record) => record.objectType))].sort();

  const term = query.trim().toLowerCase();
  const filtered = todas
    .filter((record) => actorKind === "todos" || record.actor.kind === actorKind)
    .filter((record) => objectType === "todos" || record.objectType === objectType)
    .filter((record) => result === "todos" || record.result === result)
    .filter(
      (record) =>
        term === "" ||
        record.action.toLowerCase().includes(term) ||
        // Terceira passada · P3-6 (U-197): a busca acha também o texto que a tela mostra ("criada", do "criar" cru).
        acaoNaTela(record).toLowerCase().includes(term) ||
        record.objectName.toLowerCase().includes(term),
    );

  const visible = filtered.slice(0, shown);
  const registros = (n: number) => fmt.contagem(n, "registro", "registros");

  /**
   * Uma data (dia civil ou instante) no formato da tela; um código do Registro que o grava, em palavras; o resto, como
   * veio. O lado sem valor diz "vazio" (U-064), como o `ActivityTimeline` (G5): o travessão não se lia, nem o que o
   * domínio grava no lugar do nada (`?? "—"` no "E-mail do convite alterado", nos Canais do Flow, nas Tags), que
   * `ladoSemValor` reconhece. O Registro de Equipe com contagem grava texto do DOMÍNIO nos dois lados ("3 Membro(s)",
   * "4 Membro(s), com Ana"): sai só o plural de máquina (`limparPluralDoDominio`), porque o nome do Membro vem no fim
   * e o da Equipe criada ou alterada é do usuário ("Time (A10)" fica inteiro).
   */
  const textoDoValor = (record: ActivityRecord, valor: string | undefined): string => {
    if (valor === undefined || ladoSemValor(valor)) return "vazio";
    if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return fmt.civilDate(valor);
    if (/^\d{4}-\d{2}-\d{2}T/.test(valor) && !Number.isNaN(Date.parse(valor))) return fmt.instant(valor);
    return rotuloDoCodigo(record, valor) ?? (record.objectType === "team" ? limparPluralDoDominio(valor) : valor);
  };

  // Os Recursos que os Registros citam, pelo nome: é o rastro por onde o ato de governança entra (B38b). `todas` vem
  // do mais novo ao mais velho, e fica a PRIMEIRA ocorrência de cada id: a Lista renomeada aparece pelo nome de agora.
  const porRecurso = new Map<string, { readonly value: string; readonly label: string; readonly detail: string }>();
  for (const record of todas) {
    if (!TIPOS_DE_RECURSO.has(record.objectType) || !record.objectId || porRecurso.has(record.objectId)) continue;
    porRecurso.set(record.objectId, { value: record.objectId, label: record.objectName, detail: rotuloDoTipo(record.objectType) });
  }
  const recursosCitados = [...porRecurso.values()].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  const recursoDoAto = recursoEscolhido || resourceProbe.trim();
  const fecharEscolha = () => {
    setEscolhendoRecurso(false);
    setRecursoEscolhido("");
    setResourceProbe("");
  };

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        path={
          <Link href="/configuracoes" className="hover:underline">
            Configurações
          </Link>
        }
        title="Auditoria"
        meta={registros(todas.length)}
        actions={
          <Button size="sm" onClick={() => setEscolhendoRecurso(true)}>
            Ato de governança…
          </Button>
        }
      />

      <BarraDeFiltros>
        <div className="flex items-center gap-2">
          <label htmlFor={idAtor} className="app-meta">
            Ator
          </label>
          <div className="w-36">
            <Select
              size="sm"
              id={idAtor}
              value={actorKind}
              onChange={(value) => {
                setActorKind(value as "todos" | ActorRef["kind"]);
                setShown(PAGE_SIZE);
              }}
              options={[
                { value: "todos", label: "Todos" },
                { value: "member", label: "Membro" },
                { value: "agent", label: "Agente" },
                { value: "automation", label: "Automação" },
                { value: "integration", label: "Integração" },
                { value: "system", label: "Sistema" },
              ]}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor={idTipo} className="app-meta">
            Tipo de objeto
          </label>
          <div className="w-44">
            <Select
              size="sm"
              id={idTipo}
              value={objectType}
              onChange={(value) => {
                setObjectType(value);
                setShown(PAGE_SIZE);
              }}
              options={[
                { value: "todos", label: "Todos" },
                ...objectTypes
                  .map((type) => ({ value: type, label: rotuloDoTipo(type) }))
                  .sort((a, b) => a.label.localeCompare(b.label, "pt-BR")),
              ]}
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor={idResultado} className="app-meta">
            Resultado
          </label>
          <div className="w-36">
            <Select
              size="sm"
              id={idResultado}
              value={result}
              onChange={(value) => {
                setResult(value as "todos" | "ok" | "denied" | "failed");
                setShown(PAGE_SIZE);
              }}
              options={[
                { value: "todos", label: "Todos" },
                { value: "ok", label: "Concluída" },
                { value: "denied", label: "Negada" },
                { value: "failed", label: "Falhou" },
              ]}
            />
          </div>
        </div>

        <div className="min-w-48 flex-1">
          <label htmlFor={idBusca} className="sr-only">
            Buscar na ação ou no objeto
          </label>
          <TextInput
            size="sm"
            id={idBusca}
            type="search"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setShown(PAGE_SIZE);
            }}
            placeholder="Buscar na ação ou no objeto"
          />
        </div>

        <span className="app-meta app-numero shrink-0">
          {fmt.number(filtered.length)} de {fmt.number(todas.length)}
        </span>
      </BarraDeFiltros>

      <GovernanceAccessDialog
        resourceId={governedResourceId}
        onClose={closeGovernance}
        onDone={setNotice}
      />

      <ConfirmDialog
        modo="formulario"
        open={escolhendoRecurso}
        title="Ato de governança sobre Recurso privado"
        description="Um Espaço, uma Pasta, uma Lista ou uma Coleção privada não aparece para ninguém, nem para o Proprietário do Espaço de Trabalho. Este ato é a única forma de entrar sem ter sido convidado: ele pede um motivo e fica registrado para quem tem acesso ao Recurso."
        confirmLabel="Continuar"
        wide
        {...(recursoDoAto === "" ? { confirmDisabledReason: "Escolha o Recurso ou informe o identificador dele." } : {})}
        onConfirm={() => {
          const id = recursoDoAto;
          fecharEscolha();
          if (id) openGovernance(id);
        }}
        onCancel={fecharEscolha}
      >
        <div className="grid gap-3">
          <Field label="Recurso" hint="Os Espaços, Pastas, Listas e Coleções que aparecem nos Registros desta Auditoria.">
            {(id) => (
              <Select
                id={id}
                value={recursoEscolhido}
                onChange={setRecursoEscolhido}
                searchable
                placeholder={recursosCitados.length === 0 ? "Nenhum Recurso citado nos Registros" : "Escolher pelo nome"}
                semOpcoes="Nenhum Recurso citado nos Registros."
                options={recursosCitados}
              />
            )}
          </Field>
          <Field label="Ou o identificador do Recurso" hint="Para um Recurso que os Registros não citam: o código que aparece no endereço da página dele.">
            {(id) => (
              <TextInput
                id={id}
                value={resourceProbe}
                onChange={(valor) => {
                  setResourceProbe(valor);
                  if (valor.trim()) setRecursoEscolhido("");
                }}
                placeholder="Ex.: spc_com"
              />
            )}
          </Field>
        </div>
      </ConfirmDialog>

      <CorpoDeTela>
        {notice ? (
          <Toast tone="success" onDismiss={() => setNotice(null)}>
            {notice}
          </Toast>
        ) : null}

        {/*
          B38a esconde o contêiner privado de todo mundo, então não existe uma
          listagem navegável dele. A via de B38b entra pelo botão do cabeçalho:
          pelo rastro que o Registro deixa (o nome do Recurso), ou por um
          identificador recebido por fora.
        */}

        {erroDoCrm ? (
          <p className="app-meta mb-2" role="status">
            A linha do tempo do CRM novo não carregou agora; só aparecem os Registros que já estavam no Espaço.
          </p>
        ) : null}
        {erroDasTarefas ? (
          <p className="app-meta mb-2" role="status">
            A Atividade das Tarefas não carregou agora; só aparecem os Registros que já foram lidos.
          </p>
        ) : null}

        {filtered.length === 0 ? (
          <EmptyState
            title="Nenhum Registro de Atividade com estes filtros."
            hint="Ajuste o ator, o tipo de objeto, o resultado ou o termo de busca."
          />
        ) : (
          <>
            <table className="tabela">
              <thead>
                <tr>
                  <th className="app-coluna">Quando</th>
                  <th className="app-coluna">Quem</th>
                  <th className="app-coluna">Ação</th>
                  <th className="app-coluna">Objeto</th>
                  <th className="app-coluna">Mudança</th>
                  <th className="app-coluna">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((record) => (
                  <tr key={record.id}>
                    <td className="whitespace-nowrap">
                      <span className="app-meta app-numero">{fmt.instant(record.at)}</span>
                    </td>
                    <td style={{ color: "var(--texto)" }}>
                      {actorLabel(state, record.actor)}
                      {record.delegate ? (
                        <span className="app-meta block">em nome de {actorLabel(state, record.delegate)}</span>
                      ) : null}
                    </td>
                    <td style={{ color: "var(--texto)" }}>
                      {/* O domínio grava o código da regra no Registro ("… não muda (RN-GRP-04).", "(B87)"): a ficha da IA
                          o tira na hora de mostrar (`atividadesSemCodigo`), e a Auditoria tira igual, para o mesmo
                          Registro não aparecer com o código só aqui. Terceira passada · P3-6 (U-197): o verbo cru
                          "criar" e o código do tipo de Campo saem em palavras (`acaoNaTela`, `detalheNaTela`). */}
                      {acaoNaTela(record)}
                      {record.detail ? <span className="app-meta block">{detalheNaTela(record)}</span> : null}
                    </td>
                    <td style={{ color: "var(--texto)" }}>
                      {record.objectName}
                      <span className="app-meta block">{rotuloDoTipo(record.objectType)}</span>
                    </td>
                    <td>
                      {/* D-10: a Auditoria não tem onde expandir; o texto da descrição continua no registro. Sem o que
                          mostrar, a célula fica vazia para os olhos e a frase vai ao leitor de tela (U-064, o padrão da
                          tabela das Listas): o travessão era ruído em toda linha. A alteração da descrição TEM antes e
                          depois (até 2.000 caracteres de cada lado, `cortarParaHistorico`), a Auditoria só não os mostra:
                          a frase dela diz isso, e não que eles faltam. O lado que só tem o travessão do domínio conta
                          como sem valor: os dois assim não viram "vazio → vazio". */}
                      {ehAlteracaoDeDescricao(record) ? (
                        <span className="sr-only">O texto da descrição não aparece aqui</span>
                      ) : !ladoSemValor(record.before) || !ladoSemValor(record.after) ? (
                        <span className="app-meta">{`${textoDoValor(record, record.before)} → ${textoDoValor(record, record.after)}`}</span>
                      ) : (
                        <span className="sr-only">Sem antes e depois</span>
                      )}
                    </td>
                    <td>
                      <Pilula tom={RESULT_TONE[record.result] ?? "neutro"}>
                        {RESULT_LABEL[record.result] ?? record.result}
                      </Pilula>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex items-center justify-between gap-4 px-1 pt-2">
              <span className="app-meta app-numero">
                Mostrando {fmt.number(visible.length)} de {fmt.number(filtered.length)}
              </span>
              {shown < filtered.length || haMaisNoCrm || haMaisNasTarefas ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShown((value) => value + PAGE_SIZE);
                    // Só busca atrás quando o que já veio não basta para a próxima fatia.
                    if (shown + PAGE_SIZE >= filtered.length) {
                      if (haMaisNoCrm && ultimaDoCrm !== undefined) setCursor({ ate: ultimaDoCrm.at, ateId: ultimaDoCrm.id });
                      if (haMaisNasTarefas && ultimaDasTarefas !== undefined) setCursorDasTarefas({ ate: ultimaDasTarefas.at, ateId: ultimaDasTarefas.id });
                    }
                  }}
                >
                  Mostrar mais
                </Button>
              ) : null}
            </div>
            <p className="app-meta mt-2">
              O nome do objeto fica gravado no próprio Registro: por isso ele continua legível mesmo depois
              de o objeto deixar de existir.
            </p>
          </>
        )}
      </CorpoDeTela>
    </div>
  );
}
