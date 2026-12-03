/**
 * A lente financeira sobre as Listas do Financeiro (Contas a pagar, Contas a
 * receber): puro, sem React, para ser testado. Os grupos (a pagar, vencidas,
 * em cobrança, recebidas…) são derivados do Status e do vencimento — nunca
 * gravados na Tarefa. O que difere entre as duas Listas está no
 * `FinanceProfile`; a tabela, o drawer e os filtros são os mesmos.
 */

import { CP, CR, clienteDe } from "@n1/dominio/operations/financeiro";
import { effectiveListConfig, isOverdue } from "@n1/dominio/derive";
import { LISTA_SOLICITACOES_DE_PAGAMENTO_ID } from "@n1/dominio/estruturas-fixas";
import { CAMPOS_SOLICITACAO_DE_PAGAMENTO } from "@n1/dominio/solicitacao-de-pagamento";
import type { DataState } from "@n1/dominio/state";
import type { Id, Task } from "@n1/dominio/types";
import { contagem } from "@/features/shell/contagem";

/** `id do cliente → nome` (Contato ou Empresa do CRM novo), como `useNomesDosClientes` o entrega. */
export type NomesDosClientes = ReadonlyMap<string, string>;

const SEM_NOMES: NomesDosClientes = new Map();

export type FinanceGroup =
  | "autorizacao"
  | "aPagar"
  | "vencidas"
  | "programadas"
  | "pagas"
  | "negadas"
  | "aReceber"
  | "emCobranca"
  | "saque"
  | "recebidas"
  | "descartadas"
  | "arquivadas";

export const GROUP_LABEL: Record<FinanceGroup, string> = {
  autorizacao: "Aguardando autorização",
  aPagar: "A pagar",
  vencidas: "Vencidas",
  programadas: "Programadas",
  pagas: "Pagas",
  negadas: "Negadas",
  aReceber: "A receber",
  emCobranca: "Em cobrança",
  saque: "Disponível para saque",
  recebidas: "Recebidas",
  descartadas: "Descartadas e estornadas",
  arquivadas: "Arquivadas",
};

/**
 * O HISTÓRICO da Lista: o que já saiu do fluxo (pagas, negadas, recebidas,
 * descartadas) e as contas arquivadas. É o que cresce sem parar (2.902 pagas
 * de 3.034 contas em Contas a pagar, U-166): um grupo de histórico grande nasce
 * recolhido, e nenhum grupo desenha mais que `PAGINA_DE_CONTAS` linhas de uma vez.
 */
export const GRUPOS_DE_HISTORICO: ReadonlySet<FinanceGroup> = new Set<FinanceGroup>([
  "pagas",
  "negadas",
  "recebidas",
  "descartadas",
  "arquivadas",
]);

/** Quantas contas um grupo da tabela (e a lista do celular) desenha por vez; "Mostrar mais" acrescenta outra página. */
export const PAGINA_DE_CONTAS = 50;

/**
 * A conta que não está ativa (arquivada) não muda de Status: o motivo diz isso, não o Campo que falta (U-177).
 * Só o fato: nenhuma tela desarquiva uma conta (o domínio não tem a operação), então o motivo não aponta caminho.
 */
export const MOTIVO_DA_CONTA_ARQUIVADA = "Esta conta está arquivada e é somente leitura: o Status não muda enquanto ela estiver arquivada.";

/** "1 conta", "2.902 contas": o número em pt-BR, com o plural certo (a contagem da casca, U-064). */
export function contasPorExtenso(quantas: number): string {
  return contagem(quantas, "conta", "contas");
}

/** Uma ação rápida da linha/drawer: leva a conta a um Status, com confirmação. */
export interface FinanceQuickAction {
  readonly label: string;
  readonly statusId: Id;
  /** Por que não se aplica a ESTA conta (antes das regras da Lista). */
  readonly notApplicable: (task: Task) => string | undefined;
}

/**
 * O que muda entre Contas a pagar e Contas a receber: os grupos, os cartões,
 * as ações rápidas, quem é a contraparte e as palavras. A tabela, o drawer e
 * os filtros são os mesmos.
 */
export interface FinanceProfile {
  readonly listId: Id;
  readonly kind: "pagar" | "receber";
  readonly groups: readonly FinanceGroup[];
  readonly groupOf: (state: DataState, task: Task, now: Date) => FinanceGroup;
  /** Os quatro cartões, na ordem; `pagas`/`recebidas` ganha a nota "neste mês". */
  readonly cards: ReadonlyArray<{ readonly grupo: FinanceGroup; readonly label: string }>;
  readonly settledStatusId: Id;
  /** O grupo das contas quitadas (`pagas`/`recebidas`): o cartão dele ganha a nota "neste mês". */
  readonly settledGroup: FinanceGroup;
  readonly quickActions: readonly [FinanceQuickAction, FinanceQuickAction];
  /**
   * Quem é a outra ponta da conta. `nomes` é `id do cliente → nome` (`useNomesDosClientes`, que lê
   * `POST /crm/nomes`): o Vínculo "cliente" só guarda a referência, e o nome vem da api. Sem nome no
   * mapa (ainda carregando, ou o Papel não lê Contato) a lente mostra "Cliente", nunca o id. Sem outra ponta (a conta
   * a receber solta, sem cliente nem saque; a conta a pagar sem fornecedor), o texto VAZIO: cada tela diz o vazio do
   * jeito dela (a célula com "Sem cliente" para o leitor de tela, o cartão com o identificador e o Tipo, a linha do
   * celular só com a data). Era um travessão, a marca interna que as telas comparavam (Fechamento · Frente D, portão).
   */
  readonly counterpart: (state: DataState, task: Task, nomes: NomesDosClientes) => string;
  readonly labels: {
    readonly description: string;
    readonly nova: string;
    readonly novaPlaceholder: string;
    readonly buscar: string;
    readonly contraparte: string;
    readonly semContas: string;
    readonly settledNota: string;
  };
  /** Campos com arquivo que o drawer lista como anexos. */
  readonly attachmentFieldIds: readonly Id[];
  /** Linhas do drawer além de contraparte, Empresa e Centro de custo; `data` é um dia civil que a tela formata. */
  readonly drawerRows: (state: DataState, task: Task) => ReadonlyArray<{ readonly rotulo: string; readonly valor: string; readonly data?: string }>;
}

/*
 * A conta arquivada (o ciclo de vida PRÓPRIO dela, não o herdado da Lista ou da
 * Pasta) sai do fluxo: não abre "A pagar" como se estivesse para pagar nem entra
 * nos cartões (U-177). Fica no grupo "Arquivadas", recolhido, com o selo na linha.
 */
const arquivada = (task: Task): boolean => task.lifecycle !== "ativo";

/*
 * U-166: o grupo sai sem resolver a configuração da Lista para as contas pagas e
 * negadas (o Status basta), e `isOverdue` já ignora a categoria terminal: antes,
 * cada uma das 3.034 contas pedia `effectiveListConfig` duas vezes por render.
 *
 * Terceira passada · P3-4 (r2-fin-2-03): a conta em autorização bancária vai ao
 * grupo dela, vencida ou não, no molde de "Em cobrança" em Contas a receber. Com
 * a vencida testada antes, toda autorização atrasada caía em Vencidas e o cartão
 * "Aguardando autorização" dizia 0 justamente quando elas passavam do prazo (a
 * Visualização salva "Aguardando autorização", pelo Status, as mostrava). O cartão
 * diz quantas estão vencidas, e a data da linha continua vermelha.
 */
const pagarGroupOf = (state: DataState, task: Task, now: Date): FinanceGroup => {
  if (arquivada(task)) return "arquivadas";
  if (task.statusId === CP.status.pago) return "pagas";
  if (task.statusId === CP.status.negado) return "negadas";
  if (task.statusId === CP.status.emAutorizacao) return "autorizacao";
  if (isOverdue(state, task, now)) return "vencidas";
  if (task.statusId === CP.status.paraPagar) return "aPagar";
  return "programadas";
};

const receberGroupOf = (state: DataState, task: Task, now: Date): FinanceGroup => {
  if (arquivada(task)) return "arquivadas";
  if (task.statusId === CR.status.recebido) return "recebidas";
  if (task.statusId === CR.status.descartado || task.statusId === CR.status.estornado) return "descartadas";
  if (task.statusId === CR.status.pendente) return "emCobranca";
  if (task.statusId === CR.status.disponivelSaque) return "saque";
  if (isOverdue(state, task, now)) return "vencidas";
  return "aReceber";
};

export const PAGAR_PROFILE: FinanceProfile = {
  listId: CP.listId,
  kind: "pagar",
  groups: ["autorizacao", "aPagar", "vencidas", "programadas", "pagas", "negadas", "arquivadas"],
  groupOf: pagarGroupOf,
  cards: [
    { grupo: "aPagar", label: "A pagar" },
    { grupo: "vencidas", label: "Vencidas" },
    { grupo: "autorizacao", label: "Aguardando autorização" },
    { grupo: "pagas", label: "Pagas" },
  ],
  settledStatusId: CP.status.pago,
  settledGroup: "pagas",
  quickActions: [
    {
      label: "Autorizar pagamento",
      statusId: CP.status.aprovado,
      notApplicable: (task) => (task.statusId !== CP.status.emAutorizacao ? "Só uma conta em autorização bancária se autoriza." : undefined),
    },
    {
      label: "Marcar como paga",
      statusId: CP.status.pago,
      notApplicable: (task) => (task.statusId === CP.status.pago ? "Já está paga." : undefined),
    },
  ],
  counterpart: (state, task) => fornecedorDe(state, task),
  labels: {
    description: "Gerencie autorizações, vencimentos e pagamentos",
    nova: "+ Nova conta",
    novaPlaceholder: "Nome da conta (fornecedor ou despesa)",
    buscar: "Buscar conta ou fornecedor",
    contraparte: "Fornecedor",
    semContas: "Nenhuma conta nesta Lista ainda.",
    settledNota: "neste mês",
  },
  attachmentFieldIds: [CP.fields.anexo, CP.fields.boleto, CP.fields.qrCode],
  drawerRows: (state, task) => {
    const campo = (id: Id) => textoDoCampo(task, id);
    const forma = campo(CP.fields.forma);
    const dado = campo(CP.fields.chavePix) || campo(CP.fields.codigoBarras) || campo(CP.fields.pixCopiaECola);
    // U-064: o vazio diz "não informado", como o resumo da conta (`ResumoDaConta`), e não um travessão.
    return [
      { rotulo: "Categoria", valor: campo(CP.fields.categoria) || "não informada" },
      { rotulo: "Forma de pagamento", valor: forma ? `${forma}${dado ? ` · ${dado}` : ""}` : "não informada" },
      { rotulo: "Data de emissão", valor: "não informada", ...(campo(CP.fields.dataEmissao) ? { data: campo(CP.fields.dataEmissao) } : {}) },
    ];
  },
};

export const RECEBER_PROFILE: FinanceProfile = {
  listId: CR.listId,
  kind: "receber",
  groups: ["emCobranca", "vencidas", "aReceber", "saque", "recebidas", "descartadas", "arquivadas"],
  groupOf: receberGroupOf,
  cards: [
    { grupo: "aReceber", label: "A receber" },
    { grupo: "vencidas", label: "Vencidas" },
    { grupo: "emCobranca", label: "Em cobrança" },
    { grupo: "recebidas", label: "Recebidas" },
  ],
  settledStatusId: CR.status.recebido,
  settledGroup: "recebidas",
  quickActions: [
    {
      label: "Iniciar cobrança",
      statusId: CR.status.pendente,
      notApplicable: (task) => (task.statusId === CR.status.pendente ? "Já está em cobrança." : task.statusId !== CR.status.paraReceber ? "Só uma conta “para receber” entra em cobrança." : undefined),
    },
    {
      label: "Marcar como recebida",
      statusId: CR.status.recebido,
      notApplicable: (task) => (task.statusId === CR.status.recebido ? "Já foi recebida." : undefined),
    },
  ],
  counterpart: (state, task, nomes) => {
    const cliente = clienteDe(state, task);
    if (cliente) return nomes.get(cliente.id) ?? "Cliente";
    return textoDoCampo(task, CR.fields.tipo) === CR.tipos.saque ? "Plataforma" : "";
  },
  labels: {
    description: "Acompanhe vencimentos, recebimentos e cobranças",
    nova: "+ Nova conta a receber",
    novaPlaceholder: "Nome da conta (cliente ou plataforma)",
    buscar: "Buscar conta ou cliente",
    contraparte: "Cliente",
    semContas: "Nenhuma conta a receber nesta Lista ainda.",
    settledNota: "neste mês",
  },
  attachmentFieldIds: [],
  drawerRows: (state, task) => {
    const campo = (id: Id) => textoDoCampo(task, id);
    const numero = campo(CR.fields.numeroParcela);
    const total = campo(CR.fields.totalParcelas);
    // U-064: o vazio diz "não informado" ou "não informada", no gênero do rótulo, como o resumo da conta, e não um travessão.
    return [
      { rotulo: "Tipo", valor: `${campo(CR.fields.tipo) || "não informado"}${numero ? ` ${numero}/${total || "?"}` : ""}` },
      { rotulo: "Situação de cobrança", valor: campo(CR.fields.situacao) || "não informada" },
      { rotulo: "Forma de recebimento", valor: campo(CR.fields.forma) || "não informada" },
      { rotulo: "Data de pagamento", valor: "não informada", ...(campo(CR.fields.dataPagamento) ? { data: campo(CR.fields.dataPagamento) } : {}) },
      { rotulo: "Produto", valor: campo(CR.fields.produto) || "não informado" },
      { rotulo: "Conta de recebimento", valor: campo(CR.fields.contaRecebimento) || "não informada" },
    ];
  },
};

const PROFILES: Readonly<Record<Id, FinanceProfile>> = {
  [CP.listId]: PAGAR_PROFILE,
  [CR.listId]: RECEBER_PROFILE,
};

/** A lente financeira desta Lista, se ela for uma das do processo do Financeiro. */
export function financeProfileOf(listId: Id): FinanceProfile | undefined {
  return PROFILES[listId];
}

/**
 * Onde uma conta nova nasce quando o "+" é o de um grupo — ou por que não
 * nasce ali. Uma conta a pagar só nasce em "para pagar": sair dali exige a
 * forma e o dado de pagamento (RN-CP-02/03), que uma conta recém-criada não
 * tem. Os grupos derivados (vencidas) e os terminais (pagas, negadas,
 * recebidas, descartadas) não são berço: a conta chega lá pelo processo. A
 * receber, "em cobrança" (pendente) e "saque" aceitam nascimento — o
 * createTask passa pelas mesmas regras de mover. Sem `statusId`, nasce no
 * Status inicial da Lista.
 */
export function nascimentoNoGrupo(
  profile: FinanceProfile,
  grupo: FinanceGroup,
): { readonly statusId?: Id; readonly recusa?: string } {
  // Sem caminho a apontar: nenhuma tela arquiva uma conta (o domínio não tem a operação).
  if (grupo === "arquivadas") return { recusa: "Uma conta não nasce arquivada." };
  if (profile.kind === "pagar") {
    switch (grupo) {
      case "aPagar":
        return {};
      case "autorizacao":
      case "programadas":
        return { recusa: "Uma conta a pagar nasce em A pagar: para sair dali ela precisa da forma e do dado de pagamento." };
      case "vencidas":
        return { recusa: "Vencida é a conta que passou do vencimento: lance-a em A pagar, com a data." };
      case "pagas":
        return { recusa: "Uma conta não nasce paga: ela chega a “pago” pelo Aprovador." };
      default:
        return { recusa: "Uma conta não nasce negada." };
    }
  }
  switch (grupo) {
    case "aReceber":
      return {};
    case "emCobranca":
      return { statusId: CR.status.pendente };
    case "saque":
      return { statusId: CR.status.disponivelSaque };
    case "vencidas":
      return { recusa: "Vencida é a conta que passou do vencimento: lance-a em A receber, com a data." };
    case "recebidas":
      return { recusa: "Uma conta não nasce recebida." };
    default:
      return { recusa: "Uma conta não nasce descartada nem estornada." };
  }
}

/** Compatibilidade: o grupo de uma conta pela lente da Lista dela. */
export function financeGroupOf(state: DataState, task: Task, now: Date): FinanceGroup {
  return (financeProfileOf(task.listId) ?? PAGAR_PROFILE).groupOf(state, task, now);
}

/**
 * O Status é de HISTÓRICO (o que já saiu do fluxo: pago e negado; recebido,
 * descartado e estornado)? É a coluna do Quadro que lê do mais recente para o
 * mais antigo, como os grupos de `GRUPOS_DE_HISTORICO` na tabela.
 */
export function statusDeHistorico(profile: FinanceProfile, statusId: Id): boolean {
  return profile.kind === "pagar"
    ? statusId === CP.status.pago || statusId === CP.status.negado
    : statusId === CR.status.recebido || statusId === CR.status.descartado || statusId === CR.status.estornado;
}

export const valorDaConta = (task: Task): number => {
  const v = task.fieldValues.find(
    (x) => x.definitionId === CP.fields.valor && x.state === "ativo",
  )?.value;
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
};

/**
 * O Valor quando a conta o TEM: sem Campo Valor preenchido, `undefined` (o resumo
 * diz "não informado"), nunca um R$ 0,00 que se leria como conta de valor zero. A
 * conta recém-criada abre justamente no popup, ainda sem Valor.
 */
export function valorInformado(task: Task): number | undefined {
  const v = task.fieldValues.find((x) => x.definitionId === CP.fields.valor && x.state === "ativo")?.value;
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) return undefined;
  const numero = typeof v === "number" ? v : Number(v);
  return Number.isFinite(numero) ? numero : undefined;
}

export const textoDoCampo = (task: Task, definitionId: string): string => {
  const v = task.fieldValues.find(
    (x) => x.definitionId === definitionId && x.state === "ativo",
  )?.value;
  return v === undefined || v === null
    ? ""
    : Array.isArray(v)
      ? v.join(", ")
      : String(v);
};

/**
 * O fornecedor que aparece na tabela: Pessoa (Membro), Nome do fornecedor, ou CNPJ/CPF. Sem nenhum, o texto vazio
 * (Fechamento · Frente D, portão: era um travessão, marca interna que cada tela trocava pelo vazio dela).
 */
export function fornecedorDe(state: DataState, task: Task): string {
  const pessoa = textoDoCampo(task, CP.fields.pessoa);
  if (pessoa)
    return state.members.find((m) => m.id === pessoa)?.displayName ?? pessoa;
  return (
    textoDoCampo(task, CP.fields.nomeFornecedor) ||
    textoDoCampo(task, CP.fields.cnpj) ||
    textoDoCampo(task, CP.fields.cpf) ||
    ""
  );
}

/**
 * Um número de CNPJ (14 dígitos) ou CPF (11), com ou sem a pontuação. É número
 * de conferência: a tabela nunca o corta (U-173).
 */
export function ehDocumento(texto: string): boolean {
  const limpo = texto.trim();
  if (!/^[\d.\-/\s]+$/.test(limpo)) return false;
  const digitos = limpo.replace(/\D/g, "").length;
  return digitos === 11 || digitos === 14;
}

/** Quem recebe a conta a pagar, separado do documento (U-168). */
export interface FornecedorDaConta {
  /** A Pessoa (Membro) ou o Nome do fornecedor; vazio quando a conta só tem o documento. */
  readonly nome: string;
  /** O número do CNPJ ou do CPF; vazio quando a conta não tem. */
  readonly documento: string;
  /** "CNPJ" ou "CPF", quando há documento. */
  readonly tipoDoDocumento?: "CNPJ" | "CPF";
}

/**
 * O fornecedor de verdade e o documento dele, cada um no seu lugar. O Campo
 * chamado "Fornecedor" guarda o TIPO do documento (CPF ou CNPJ), não quem
 * recebe (U-168): o nome vem da Pessoa ou do Nome do fornecedor, e o número do
 * Campo CNPJ ou CPF (o do tipo marcado primeiro).
 */
export function fornecedorDaConta(state: DataState, task: Task): FornecedorDaConta {
  const pessoa = textoDoCampo(task, CP.fields.pessoa);
  const nomeDaPessoa = pessoa ? (state.members.find((m) => m.id === pessoa)?.displayName ?? pessoa) : "";
  const nome = nomeDaPessoa || textoDoCampo(task, CP.fields.nomeFornecedor);
  const cnpj = textoDoCampo(task, CP.fields.cnpj);
  const cpf = textoDoCampo(task, CP.fields.cpf);
  const tipoMarcado = textoDoCampo(task, CP.fields.fornecedor);
  const pelaOrdem: ReadonlyArray<readonly ["CNPJ" | "CPF", string]> =
    tipoMarcado === "CPF" ? [["CPF", cpf], ["CNPJ", cnpj]] : [["CNPJ", cnpj], ["CPF", cpf]];
  const achado = pelaOrdem.find(([, numero]) => numero !== "");
  return achado ? { nome, documento: achado[1], tipoDoDocumento: achado[0] } : { nome, documento: "" };
}

/** Como a conta se paga (ou se recebe) e o dado que a forma pede. */
export interface PagamentoDaConta {
  /** "Chave Pix", "Boleto", "QRCode Pix"…; vazio quando não foi escolhida. */
  readonly forma: string;
  /**
   * O dado da forma escolhida (a chave, o código de barras, o copia e cola). `valor` vazio: a forma
   * escolhida pede esse dado e ele não foi preenchido (a tela avisa "não informada").
   */
  readonly dado?: { readonly rotulo: string; readonly valor: string; readonly ausente?: string };
}

/**
 * Só o dado da forma ESCOLHIDA (U-204): com Chave Pix, a chave; com Boleto, o
 * código de barras; com QRCode Pix, o copia e cola. Se a forma escolhida tem dado
 * próprio e ele está vazio, a resposta é esse dado vazio, nunca o de outra forma:
 * "Chave Pix" com o código de barras embaixo levaria a pagar pelo instrumento
 * errado. Só sem forma escolhida (ou com uma forma sem dado próprio) cai no
 * primeiro dado preenchido, para nada que se paga ficar escondido.
 */
export function pagamentoDaConta(profile: FinanceProfile, task: Task): PagamentoDaConta {
  if (profile.kind === "receber") return { forma: textoDoCampo(task, CR.fields.forma) };
  const forma = textoDoCampo(task, CP.fields.forma);
  const dados = [
    { rotulo: "Chave Pix", valor: textoDoCampo(task, CP.fields.chavePix), casa: /chave/i, ausente: "não informada" },
    { rotulo: "Código de barras", valor: textoDoCampo(task, CP.fields.codigoBarras), casa: /boleto|barras/i, ausente: "não informado" },
    { rotulo: "Pix copia e cola", valor: textoDoCampo(task, CP.fields.pixCopiaECola), casa: /qr|copia/i, ausente: "não informado" },
  ];
  const daForma = forma ? dados.find((d) => d.casa.test(forma)) : undefined;
  if (daForma) {
    return daForma.valor !== ""
      ? { forma, dado: { rotulo: daForma.rotulo, valor: daForma.valor } }
      : { forma, dado: { rotulo: daForma.rotulo, valor: "", ausente: daForma.ausente } };
  }
  const preenchido = dados.find((d) => d.valor !== "");
  return preenchido ? { forma, dado: { rotulo: preenchido.rotulo, valor: preenchido.valor } } : { forma };
}

/** O dia civil (AAAA-MM-DD) de uma data de Tarefa ou de um valor de Campo de data. */
function diaCivil(valor: unknown): string | undefined {
  if (typeof valor !== "string") return undefined;
  const direto = /^(\d{4}-\d{2}-\d{2})$/.exec(valor.trim());
  if (direto) return direto[1];
  const instante = Date.parse(valor);
  if (Number.isNaN(instante)) return undefined;
  const d = new Date(instante);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const NOME_DO_CAMPO_DE_VENCIMENTO = /^data\s+(de\s+)?vencimento$/i;

/** O Campo de data que diz outro vencimento: o dia dele e o nome da Definição, como a ficha o mostra. */
export interface VencimentoDivergente {
  readonly dia: string;
  readonly campo: string;
}

/**
 * U-169: o vencimento de uma conta é UM, o da Tarefa (o que a Lista usa nos
 * grupos e na coluna). Uma conta importada pode trazer também um Campo de data
 * chamado "Data Vencimento" (ou "Data de Vencimento") com outro dia, ou com um
 * dia numa conta sem vencimento. Quando os dois divergem, devolve o dia e o nome
 * do Campo, para a tela avisar qual vale; iguais (ou sem o Campo), nada.
 */
export function vencimentoDivergente(state: DataState, task: Task): VencimentoDivergente | undefined {
  const daTarefa = task.dueDate ? diaCivil(task.dueDate.value) : undefined;
  for (const valor of task.fieldValues) {
    if (valor.state !== "ativo") continue;
    const definicao = state.fieldDefinitions.find((d) => d.id === valor.definitionId);
    if (!definicao || definicao.type !== "date" || !NOME_DO_CAMPO_DE_VENCIMENTO.test(definicao.name.trim())) continue;
    const doCampo = diaCivil(valor.value);
    if (doCampo && doCampo !== daTarefa) return { dia: doCampo, campo: definicao.name.trim() };
  }
  return undefined;
}

/**
 * Quando cada conta da Lista entrou por ÚLTIMO no Status quitado ("pago" em
 * Contas a pagar, "recebido" em Contas a receber), numa passada só por
 * `state.activity`: `id da conta → instante`. A Atividade grava o NOME do Status
 * em `after`, resolvido aqui uma vez por Lista.
 *
 * U-166: a nota "neste mês" do cartão chamava `pagoEm` para cada uma das 2.902
 * pagas, e cada chamada varria a Atividade inteira (133 ms por render com 4.000
 * registros, 298 ms com 10.000). Quem soma ou ordena muitas contas monta este
 * índice uma vez por render e o passa a `pagoEm`. Sem cache entre renders, de
 * propósito: o store aplica a diferença do servidor NO LUGAR (`aplicarDiferenca`),
 * então o mesmo objeto de estado pode ter outra Atividade, e um cache por
 * referência ficaria velho em silêncio.
 */
export function quitacoesDaLista(state: DataState, listId: Id): ReadonlyMap<Id, number> {
  const settled = (financeProfileOf(listId) ?? PAGAR_PROFILE).settledStatusId;
  const nome = effectiveListConfig(state, listId)?.statusSet.definitions.find((d) => d.id === settled)?.name;
  const porConta = new Map<Id, number>();
  if (nome === undefined) return porConta;
  for (const a of state.activity) {
    if (a.objectType !== "task" || a.action !== "Status alterado" || a.result !== "ok" || a.after !== nome) continue;
    const instante = Date.parse(a.at);
    if (Number.isNaN(instante)) continue;
    const antes = porConta.get(a.objectId);
    if (antes === undefined || instante > antes) porConta.set(a.objectId, instante);
  }
  return porConta;
}

/**
 * Quando a conta foi paga. `completedAt` marca a conclusão (já em
 * "aprovado", que é terminal), então o momento do pagamento é a última
 * entrada em "pago" na Atividade; sem registro, cai no `completedAt`.
 * `quitacoes` é o índice de `quitacoesDaLista` da Lista da conta: sem ele, a
 * chamada monta o índice (uma passada pela Atividade, como antes).
 */
export function pagoEm(state: DataState, task: Task, quitacoes?: ReadonlyMap<Id, number>): number | undefined {
  const settled = (financeProfileOf(task.listId) ?? PAGAR_PROFILE).settledStatusId;
  if (task.statusId !== settled) return undefined;
  const entrada = (quitacoes ?? quitacoesDaLista(state, task.listId)).get(task.id);
  if (entrada !== undefined) return entrada;
  return task.completedAt ? Date.parse(task.completedAt) : undefined;
}

export interface FinanceFilters {
  readonly texto: string;
  readonly empresa: string;
  readonly periodo: "mes" | "30dias" | "vencidas" | "todos";
  readonly grupo: FinanceGroup | "";
}

export const FILTROS_INICIAIS: FinanceFilters = {
  texto: "",
  empresa: "",
  periodo: "todos",
  grupo: "",
};

/**
 * As opções do filtro por Empresa nas Listas financeiras (D5-04) — lidas do
 * Campo `Empresa` (`CP.fields.empresa`), nunca de uma lista literal: quando o
 * Campo ganha uma opção nova ("Marcos Paulo", 05-01), o filtro, o chip e a
 * coluna crescem sozinhos porque leem esta função, não uma constante.
 */
export function opcoesDeEmpresa(state: DataState): readonly string[] {
  return state.fieldDefinitions.find((d) => d.id === CP.fields.empresa)?.options ?? [];
}

/** Vencimento como instante local (dia civil ao meio-dia, como o seed). */
export const vencimentoDe = (t: Task): number =>
  t.dueDate
    ? Date.parse(
        t.dueDate.form === "civilDay"
          ? `${t.dueDate.value}T12:00:00`
          : t.dueDate.value,
      )
    : Number.NaN;

export function applyFinanceFilters(
  state: DataState,
  tasks: readonly Task[],
  f: FinanceFilters,
  now: Date,
  /** Os nomes dos clientes (`useNomesDosClientes`): a busca por texto casa o nome do cliente de Contas a receber. */
  nomes: NomesDosClientes = SEM_NOMES,
): Task[] {
  const texto = f.texto.trim().toLocaleLowerCase("pt-BR");
  /*
   * A tabela mostra o CNPJ ou o CPF embaixo do nome do fornecedor (U-168), mas a
   * contraparte da busca é o NOME quando há nome: quem digita o número que está
   * vendo não achava a conta. Uma busca só de dígitos e pontuação casa também o
   * documento, comparando só os dígitos dos dois lados ("30831075" acha
   * "30.831.075/0001-85").
   */
  const digitosDaBusca = /^[\d.\-/\s]+$/.test(texto) ? texto.replace(/\D/g, "") : "";
  const casaODocumento = (t: Task): boolean =>
    digitosDaBusca !== "" &&
    (financeProfileOf(t.listId) ?? PAGAR_PROFILE).kind === "pagar" &&
    fornecedorDaConta(state, t).documento.replace(/\D/g, "").includes(digitosDaBusca);
  const inicioMes = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const fimMes = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
  ).getTime();
  const hoje = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime();
  const em30 = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 30,
  ).getTime();
  return tasks.filter((t) => {
    if (
      texto &&
      !(
        t.title.toLocaleLowerCase("pt-BR").includes(texto) ||
        (financeProfileOf(t.listId) ?? PAGAR_PROFILE).counterpart(state, t, nomes).toLocaleLowerCase("pt-BR").includes(texto) ||
        (t.readableId ?? "").toLocaleLowerCase("pt-BR").includes(texto) ||
        casaODocumento(t)
      )
    )
      return false;
    if (f.empresa && textoDoCampo(t, CP.fields.empresa) !== f.empresa)
      return false;
    const grupo = financeGroupOf(state, t, now);
    if (f.grupo && grupo !== f.grupo) return false;
    const v = vencimentoDe(t);
    if (f.periodo === "mes" && !(v >= inicioMes && v <= fimMes)) return false;
    if (f.periodo === "30dias" && !(v >= hoje && v <= em30)) return false;
    if (f.periodo === "vencidas" && grupo !== "vencidas") return false;
    return true;
  });
}

/* ── Segunda passada · G2 (acréscimo: nada acima mudou) ─────────────────────
 * As Solicitações de pagamento (U-175). A Lista NÃO é uma lente financeira: o
 * popup continua o da Tarefa (o vídeo do Financeiro depende dele) e a tabela é a
 * das Listas. Mas é uma lista de pedidos de PAGAMENTO, e sem o Valor nem quem
 * recebe era preciso abrir uma por uma. Os Campos dela são os do catálogo da
 * Solicitação (`fld_sp_*`), não os de Contas a pagar: os ids vêm do catálogo pelo
 * rótulo, como `operations/automations.ts` faz, e um rótulo que sumir do
 * catálogo para a carga do módulo em vez de mostrar coluna vazia. */

/** O id do Campo do catálogo da Solicitação com este rótulo. */
function campoDaSolicitacao(rotulo: string): Id {
  const campo = CAMPOS_SOLICITACAO_DE_PAGAMENTO.find((c) => c.rotulo === rotulo);
  if (!campo) throw new Error(`O catálogo da Solicitação de pagamento não tem o Campo "${rotulo}".`);
  return campo.id;
}

const SOLICITACAO = {
  valor: campoDaSolicitacao("Valor"),
  pessoa: campoDaSolicitacao("Pessoa"),
  fornecedor: campoDaSolicitacao("Fornecedor"),
  cnpj: campoDaSolicitacao("CNPJ"),
  cpf: campoDaSolicitacao("CPF"),
  nomeFornecedor: campoDaSolicitacao("Nome do fornecedor"),
} as const;

/** A Lista é a das Solicitações de pagamento (a do Guia do Financeiro)? */
export function ehListaDeSolicitacoes(listId: Id): boolean {
  return listId === LISTA_SOLICITACOES_DE_PAGAMENTO_ID;
}

/** "1 solicitação", "19 solicitações": o número em pt-BR, com o plural certo (a contagem da casca, U-064). */
export function solicitacoesPorExtenso(quantas: number): string {
  return contagem(quantas, "solicitação", "solicitações");
}

/**
 * O Valor pedido, quando a Solicitação o tem; sem o Campo preenchido, `undefined`
 * (a célula fica vazia), nunca um R$ 0,00 que se leria como pedido de valor zero.
 */
export function valorDaSolicitacao(task: Task): number | undefined {
  const v = task.fieldValues.find((x) => x.definitionId === SOLICITACAO.valor && x.state === "ativo")?.value;
  if (v === undefined || v === null || (typeof v === "string" && v.trim() === "")) return undefined;
  const numero = typeof v === "number" ? v : Number(v);
  return Number.isFinite(numero) ? numero : undefined;
}

/**
 * Quem recebe o pagamento pedido, com o documento à parte: a mesma regra de
 * `fornecedorDaConta` (o Campo "Fornecedor" guarda o TIPO do documento, U-168),
 * sobre os Campos da Solicitação.
 */
export function quemRecebeDaSolicitacao(state: DataState, task: Task): FornecedorDaConta {
  const pessoa = textoDoCampo(task, SOLICITACAO.pessoa);
  const nomeDaPessoa = pessoa ? (state.members.find((m) => m.id === pessoa)?.displayName ?? pessoa) : "";
  const nome = nomeDaPessoa || textoDoCampo(task, SOLICITACAO.nomeFornecedor);
  const cnpj = textoDoCampo(task, SOLICITACAO.cnpj);
  const cpf = textoDoCampo(task, SOLICITACAO.cpf);
  const pelaOrdem: ReadonlyArray<readonly ["CNPJ" | "CPF", string]> =
    textoDoCampo(task, SOLICITACAO.fornecedor) === "CPF" ? [["CPF", cpf], ["CNPJ", cnpj]] : [["CNPJ", cnpj], ["CPF", cpf]];
  const achado = pelaOrdem.find(([, numero]) => numero !== "");
  return achado ? { nome, documento: achado[1], tipoDoDocumento: achado[0] } : { nome, documento: "" };
}

/**
 * A conta já saiu do fluxo (paga, negada, recebida, descartada ou estornada)?
 * Na Tabela, a Prioridade e o Vencimento dela não se editam mais (U-022): mudar
 * a data de uma conta paga por engano reescreveria o histórico.
 */
export function contaEncerrada(profile: FinanceProfile, task: Task): boolean {
  return statusDeHistorico(profile, task.statusId);
}

/** O motivo da Tabela para não editar o Vencimento e a Prioridade de uma conta encerrada. */
export const MOTIVO_DA_CONTA_ENCERRADA = "Esta conta já saiu do fluxo: o vencimento e a prioridade ficam como estão.";
