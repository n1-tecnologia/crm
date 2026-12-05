/**
 * Serviço de recebimento (3.6.2, MSG-01): uma Mensagem que chega do provedor acha ou cria o Contato,
 * reaproveita, reabre ou abre a Conversa e grava a Mensagem, tudo numa transação só. É a regra que o
 * webhook (16-03) e os provedores usam, e a ÚNICA porta da `recebida` (a porta antiga, que só gravava
 * numa Conversa já aberta, saiu de `ServicoDeMensagens`).
 *
 * Ordem dentro da transação:
 *   1. o Canal vem de `(workspaceId, canalId)` de QUEM CHAMA — nunca do evento (T-16-01);
 *   2. o mesmo `idExterno` no mesmo Canal já gravado devolve a existente com `repetida: true` e não
 *      grava Contato, Conversa nem Mensagem (INV-CXE-08); só completa o anexo que estava `baixado: false` quando a
 *      entrada de mídia (16-10) o trouxe pronto numa passada seguinte;
 *   3. o Contato é achado por `detentorDoIdentificador` com o valor NORMALIZADO exato, ou criado com
 *      `modo_criacao = 'automatico_mensagem'`. Nada de casar por semelhança (T-16-03): a conversa de uma pessoa nunca cai
 *      no Contato de outra. A única junção é a do nono dígito do celular brasileiro (4.4.3, `variantesDoNumeroBrasileiro`):
 *      `+551187654321` e `+5511987654321` são o mesmo número, então o Contato que tem uma das duas formas recebe a Mensagem
 *      que chegou pela outra (a forma que chegou é procurada primeiro) e o Contato novo grava a forma com o 9;
 *   4. o Contato arquivado ou na lixeira volta a `ativo` (RN-CON-13); o mesclado é recusado;
 *   5. a Conversa é decidida por `destinoDaRecebida` (RN-CXE-09), com a janela de `inbox` em
 *      `plataforma.registros`. No e-mail (17-06, D-17-14) o fio vem ANTES da regra do par: se `In-Reply-To` ou `References`
 *      apontam para uma Mensagem DESTE Canal e Espaço (`mensagemRespondida`), a Mensagem entra na Conversa dela, com
 *      `em_resposta_a_id`, e `destinoDoFio` decide o estado (aberta usa, pendente volta, resolvida reabre, na lixeira cai
 *      na regra do par). O assunto nunca junta e-mails (EML-04). Se outra pessoa responde no fio (D-17-15), a Mensagem
 *      entra na Conversa do fio com o remetente verdadeiro e o Contato da Conversa não muda;
 *   6. a Mensagem entra pelo `inserirRecebida` de sempre.
 *
 * A Mensagem escrita num Grupo do WhatsApp (`evento.grupo`, Sessão 6, 6.6.5) toma outro caminho depois da repetida: o Grupo vem
 * de `grupoQueRecebe` (o importado deste Canal com aquele identificador, fora da lixeira; sem ele a Mensagem não entra,
 * `GRUPO_NAO_IMPORTADO`), nenhum Contato nasce nem volta à ativa (quem escreve num grupo não escreveu à empresa), o participante
 * fica em `remetente_externo` e, quando um Contato já tem o número, no Identificador, e a Conversa é a do (Grupo, Canal), decidida
 * por `destinoDaMensagemNoGrupo`, sem janela de reabertura.
 *
 * A Mensagem digitada no celular do Canal (`digitadaNoAparelho`, 4.4.2) passa pelo mesmo caminho, com três diferenças: entra
 * `enviada` (Ator: o Canal), não reativa o Contato arquivado ou na lixeira (a pessoa não escreveu: o Contato não voltou) e a
 * Conversa vem de `destinoDaDigitadaNoAparelho`, que nunca reabre uma resolvida nem acorda uma pendente.
 *
 * A corrida (Pitfall 11): dois eventos do mesmo número novo disputam `contato_identificadores_unico`
 * (ou `conversas_nao_resolvida_uq`, ou, no Grupo, `conversas_do_grupo_uq`); quem perde leva `23505`, e a transação inteira é refeita uma vez
 * (agora o detentor ou a aberta já existem). A segunda falha, ou qualquer outro erro, sobe.
 *
 * Não sobe a revisão do Espaço (a função de `repositorios/crm/referencias.ts` que a avança): travaria a linha do Espaço a cada Mensagem
 * e faria toda aba reidratar o Espaço inteiro. O aviso à tela é o `avisarCrm` (16-07, SSE), no mesmo cliente da
 * transação: a Mensagem gravada vira `mensagem.nova`, e a repetida não avisa.
 *
 * Nem `conteudo`, nem `cargaBruta`, nem telefone são escritos em log (T-16-02): este módulo não loga.
 */

import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { Canal } from "@n1/dominio/crm/canais";
import type { Conversa, ParticipanteDaConversa } from "@n1/dominio/crm/conversas";
import { TIPO_DE_IDENTIFICADOR_DO_CANAL, tituloDaConversa } from "@n1/dominio/crm/conversas";
import type { AnexoDaMensagem, Mensagem } from "@n1/dominio/crm/mensagens";
import { mensagemRespondida } from "@n1/dominio/crm/fio-de-email";
import { normalizarIdentificadorDeContato, variantesDoNumeroBrasileiro } from "@n1/dominio/crm/normalizacao";
import {
  JANELA_DE_REABERTURA_PADRAO_HORAS,
  contatoDaRecebida,
  destinoDaDigitadaNoAparelho,
  destinoDaMensagemNoGrupo,
  destinoDaRecebida,
  destinoDoFio,
  type DestinoDaRecebida,
  type EntradaDoDestino,
  type RecebidaDoProvedor,
} from "@n1/dominio/crm/recebimento";
import { avisarCrm } from "../../mensageria/avisar";
import { criarRepositorioDeCanaisPg } from "../../repositorios/crm/canais";
import { criarRepositorioDeContatosPg } from "../../repositorios/crm/contatos";
import { criarRepositorioDeConversasPg } from "../../repositorios/crm/conversas";
import { criarRepositorioDeMensagensPg } from "../../repositorios/crm/mensagens";
import { recusa, sucesso, type ResultadoCrm } from "./resultado";
import { comTransacao } from "./transacao";

export interface ResultadoDoRecebimento {
  readonly mensagem: Mensagem;
  readonly conversa: Conversa;
  /** O Contato da Conversa; `null` na Conversa de um Grupo (Sessão 6), que não tem Contato. */
  readonly contatoId: string | null;
  readonly contatoNovo: boolean;
  readonly conversaNova: boolean;
  readonly conversaReaberta: boolean;
  readonly repetida: boolean;
}

/** O que a entrada de mídia (16-10) já fez com os anexos do evento, antes da transação. */
export interface OpcoesDoRecebimento {
  /** Um item por anexo do evento, na mesma ordem; sem isto o anexo grava só a referência do provedor (`baixado: false`). */
  readonly anexos?: readonly AnexoDaMensagem[];
}

export interface ServicoDeRecebimento {
  receberMensagem(
    workspaceId: string,
    canalId: string,
    evento: RecebidaDoProvedor,
    opcoes?: OpcoesDoRecebimento,
  ): Promise<ResultadoCrm<ResultadoDoRecebimento>>;
}

/** Os índices únicos que a corrida do número novo pode estourar (Pitfall 11); o terceiro é o da primeira Mensagem de um Grupo (018). */
const CONSTRAINTS_DA_CORRIDA: ReadonlySet<string> = new Set(["contato_identificadores_unico", "conversas_nao_resolvida_uq", "conversas_do_grupo_uq"]);

/** O grupo do WhatsApp não foi importado (ou está na lixeira): a Mensagem dele não entra. O processador de entrada a ignora. */
export const GRUPO_NAO_IMPORTADO = "GRUPO_NAO_IMPORTADO";

/** Sentinela interna: o `idExterno` foi gravado por outra transação entre a checagem e o INSERT. */
const REPETIDA_NA_CORRIDA = "RECEBIMENTO_REPETIDA_NA_CORRIDA";

const TENTATIVAS = 2;

function valorInvalido(falha: { readonly error: string; readonly field: string }) {
  return recusa<never>(400, falha.error, { codigo: "VALOR_INVALIDO", campo: falha.field });
}

/** O evento vem de terceiro: confere o que o banco recusaria com 500. Sem log do conteúdo. */
function validarEvento(evento: RecebidaDoProvedor): { readonly error: string; readonly field: string } | undefined {
  if (evento.idExterno.trim() === "") return { error: "A Mensagem recebida precisa do identificador do provedor.", field: "idExterno" };
  if (Number.isNaN(Date.parse(evento.criadoEm))) return { error: "O instante da Mensagem recebida é inválido.", field: "criadoEm" };
  const semTexto = (evento.conteudo ?? "").trim() === "";
  // 17-06 (F7): o e-mail só com assunto ou só com HTML também é uma Mensagem; os arquivos já guardados contam como anexo.
  const semAssunto = (evento.assunto ?? "").trim() === "";
  const semAnexo = (evento.anexos ?? []).length === 0 && (evento.anexosGuardados ?? []).length === 0;
  if (semTexto && semAnexo && semAssunto && evento.corpoHtml === undefined) {
    return { error: "A Mensagem recebida precisa de conteúdo ou anexo.", field: "conteudo" };
  }
  return undefined;
}

function ehErroDaCorrida(erro: unknown): boolean {
  if (typeof erro !== "object" || erro === null) return false;
  const { code, constraint } = erro as { code?: unknown; constraint?: unknown };
  return code === "23505" && typeof constraint === "string" && CONSTRAINTS_DA_CORRIDA.has(constraint);
}

/**
 * Os anexos da Mensagem já gravada com o que a passada nova baixou: só entra o anexo que estava `baixado: false` e agora veio
 * `baixado: true`. Um anexo já guardado nunca é trocado (a passada nova subiu outro objeto, que a coleta de órfãos apaga) nem
 * volta atrás. `undefined` quando nada mudou.
 */
function completarComOsNovos(atuais: readonly AnexoDaMensagem[], novos: readonly AnexoDaMensagem[] | undefined): readonly AnexoDaMensagem[] | undefined {
  if (!novos) return undefined;
  let mudou = false;
  const completos = atuais.map((atual, i) => {
    const novo = novos[i];
    if (atual.baixado || !novo?.baixado) return atual;
    mudou = true;
    return novo;
  });
  return mudou ? completos : undefined;
}

/** `inbox.reopenWindowHours` do Espaço (coleção `inbox` de `plataforma.registros`); ausente ou inválido, o padrão do seed. */
async function janelaDeReaberturaHoras(cliente: PoolClient, workspaceId: string): Promise<number> {
  const { rows } = await cliente.query<{ horas: string | null }>(
    "select dados->>'reopenWindowHours' as horas from plataforma.registros where workspace_id = $1 and colecao = 'inbox' limit 1",
    [workspaceId],
  );
  const horas = Number(rows[0]?.horas);
  return Number.isFinite(horas) && horas >= 0 ? horas : JANELA_DE_REABERTURA_PADRAO_HORAS;
}

/** A última Conversa resolvida do par, com a marca de lixeira (a lixeira só guarda resolvidas, `conversas_lixeira_ck`). */
async function ultimaResolvidaDoPar(cliente: PoolClient, workspaceId: string, contatoId: string, canalId: string) {
  const { rows } = await cliente.query<{ id: string; resolvida_em: Date; estado: string }>(
    `select id, resolvida_em, estado
       from plataforma.conversas
      where workspace_id = $1 and contato_id = $2 and canal_id = $3
        and situacao = 'resolvida' and resolvida_em is not null
      order by resolvida_em desc, id
      limit 1`,
    [workspaceId, contatoId, canalId],
  );
  const linha = rows[0];
  return linha ? { id: linha.id, resolvidaEm: linha.resolvida_em.toISOString(), naLixeira: linha.estado === "na_lixeira" } : null;
}

/**
 * Sessão 6 (6.6.5): o Grupo importado deste Canal que tem este identificador no WhatsApp, fora da lixeira (o Grupo mora na coleção
 * `grupos` de `plataforma.registros`, 6.6.4). `undefined` quando o grupo não foi importado: importar é escolher (6.2), e a Mensagem
 * de um grupo que ninguém escolheu não entra. Exportada para o processador de entrada não baixar a mídia de um grupo que não entra.
 */
export async function grupoQueRecebe(
  cliente: Pick<PoolClient, "query">,
  workspaceId: string,
  canalId: string,
  identificadorExterno: string,
): Promise<{ readonly id: string; readonly nome: string } | undefined> {
  const { rows } = await cliente.query<{ id: string; nome: string | null }>(
    `select id, dados->>'nome' as nome
       from plataforma.registros
      where workspace_id = $1 and colecao = 'grupos'
        and dados->>'canalId' = $2 and dados->>'identificadorExterno' = $3
        and coalesce(dados->>'lifecycle', 'ativo') <> 'naLixeira'
      order by id
      limit 1`,
    [workspaceId, canalId, identificadorExterno],
  );
  const linha = rows[0];
  if (!linha) return undefined;
  const nome = (linha.nome ?? "").trim();
  return { id: linha.id, nome: nome === "" ? "Grupo" : nome };
}

/** Pendente → aberta: o Adiamento acaba (`conversas_adiamento_ck`) e não conta como reabertura. */
async function voltarParaAberta(cliente: PoolClient, workspaceId: string, conversaId: string): Promise<void> {
  await cliente.query(
    `update plataforma.conversas
        set situacao = 'aberta', adiada_ate = null, adiamento_motivo = null
      where workspace_id = $1 and id = $2`,
    [workspaceId, conversaId],
  );
}

/** Com a entrada de mídia (16-10) os anexos chegam prontos (`baixado: true` e a chave); sem ela, só a referência do provedor. */
function anexosDoEvento(evento: RecebidaDoProvedor, opcoes: OpcoesDoRecebimento): readonly AnexoDaMensagem[] {
  return (
    opcoes.anexos ??
    evento.anexosGuardados ??
    (evento.anexos ?? []).map((anexo) => ({ tipoDeMidia: anexo.tipoDeMidia, nome: anexo.nome, referenciaExterna: anexo.referenciaNoProvedor, baixado: false }))
  );
}

/** O destino da Mensagem: a regra da `recebida`, ou a da digitada no celular (que só usa a Conversa que já existe, sem mudar o estado dela). */
function destinoDoEvento(evento: RecebidaDoProvedor, entrada: EntradaDoDestino): DestinoDaRecebida {
  if (evento.digitadaNoAparelho !== true) return destinoDaRecebida(entrada);
  const destino = destinoDaDigitadaNoAparelho(entrada);
  return destino.acao === "usar" ? { acao: "usar", conversaId: destino.conversaId, voltaParaAberta: false } : destino;
}

/** Texto da recebida que só traz HTML (sem texto, sem anexo e sem assunto). */
const CONTEUDO_DA_RECEBIDA_SEM_TEXTO = "(sem texto)";

/**
 * O `conteudo` que a Mensagem grava. `mensagens_conteudo_ck` (008, imutável) exige texto OU anexo: o e-mail só com assunto ou só
 * com HTML (F7) nasce com o assunto no lugar do texto, ou, sem assunto, com uma frase fixa; assim a Mensagem existe e a tela
 * mostra o que chegou (o HTML fica em `corpo_html`).
 */
function conteudoDaMensagem(evento: RecebidaDoProvedor, anexos: readonly AnexoDaMensagem[]): string | null {
  const texto = evento.conteudo ?? "";
  if (texto.trim() !== "" || anexos.length > 0) return evento.conteudo ?? null;
  const assunto = (evento.assunto ?? "").trim();
  return assunto !== "" ? assunto : CONTEUDO_DA_RECEBIDA_SEM_TEXTO;
}

/** A Mensagem que o e-mail responde (`In-Reply-To`, depois `References`), só entre as do Canal; `undefined` sem cabeçalho de fio. */
async function achaOFio(
  evento: RecebidaDoProvedor,
  buscar: (idExterno: string) => Promise<Mensagem | undefined>,
): Promise<{ readonly mensagemId: string; readonly conversaId: string } | undefined> {
  const inReplyTo = evento.emRespostaAIdExterno === undefined ? [] : [evento.emRespostaAIdExterno];
  const references = evento.referencias ?? [];
  if (inReplyTo.length === 0 && references.length === 0) return undefined;
  if (evento.digitadaNoAparelho === true) return undefined;
  const achada = await mensagemRespondida({ inReplyTo, references }, async (id) => {
    const mensagem = await buscar(id);
    return mensagem ? { mensagemId: mensagem.id, conversaId: mensagem.conversaId } : undefined;
  });
  return achada;
}

async function processar(
  cliente: PoolClient,
  workspaceId: string,
  canalId: string,
  evento: RecebidaDoProvedor,
  opcoes: OpcoesDoRecebimento,
): Promise<ResultadoCrm<ResultadoDoRecebimento>> {
  const canais = criarRepositorioDeCanaisPg(cliente);
  const contatos = criarRepositorioDeContatosPg(cliente);
  const conversas = criarRepositorioDeConversasPg(cliente);
  const mensagens = criarRepositorioDeMensagensPg(cliente);

  const canal = await canais.obter(workspaceId, canalId);
  if (!canal) return recusa<never>(404, "Canal não encontrado.", { codigo: "CANAL_NAO_ENCONTRADO", campo: "canalId" });
  if (canal.estado === "arquivado") {
    return recusa<never>(409, "Um Canal arquivado não recebe Mensagem.", { codigo: "CANAL_ARQUIVADO", campo: "canalId" });
  }

  // RN-CXE-21: o Canal só resolve o Identificador do seu tipo (telefone não é WhatsApp).
  if (TIPO_DE_IDENTIFICADOR_DO_CANAL[canal.tipo] !== evento.remetente.tipo) {
    return valorInvalido({ error: "O remetente não é do tipo que este Canal resolve.", field: "remetente" });
  }
  const normalizado = normalizarIdentificadorDeContato(evento.remetente.tipo, evento.remetente.valor);
  if (!normalizado.ok) return valorInvalido({ error: normalizado.error, field: "remetente" });
  const valor = normalizado.value;
  // 4.4.3: o celular brasileiro tem duas formas no WhatsApp (com e sem o nono dígito); a que chegou é procurada primeiro, e o
  // Contato novo grava a forma com o 9. Qualquer outro número tem uma forma só.
  const formasDoNumero = evento.remetente.tipo === "whatsapp" ? variantesDoNumeroBrasileiro(valor) : [valor];
  const formasParaProcurar = [valor, ...formasDoNumero.filter((forma) => forma !== valor)];
  const valorParaCriar = formasDoNumero[0] ?? valor;

  // INV-CXE-08: a repetida não grava Contato, Conversa nem Mensagem.
  const existente = await mensagens.obterPorIdExterno(workspaceId, canal.id, evento.idExterno);
  if (existente) {
    const daExistente = await conversas.obter(workspaceId, existente.conversaId);
    if (!daExistente) return recusa<never>(404, "Conversa não encontrada.", { codigo: "CONVERSA_NAO_ENCONTRADA" });
    // 16-10: a mídia que não tinha baixado e agora baixou completa o anexo da Mensagem já gravada (nunca grava outra).
    let mensagem = existente;
    const completados = completarComOsNovos(existente.anexos, opcoes.anexos);
    if (completados) {
      const atualizada = await mensagens.completarAnexos(workspaceId, existente.id, completados);
      if (atualizada) {
        mensagem = atualizada;
        await avisarCrm(cliente, { workspaceId, tipo: "mensagem.status", conversaId: existente.conversaId, mensagemId: existente.id });
      }
    }
    return sucesso({
      mensagem,
      conversa: daExistente,
      contatoId: daExistente.contatoId,
      contatoNovo: false,
      conversaNova: false,
      conversaReaberta: false,
      repetida: true,
    });
  }

  // Sessão 6 (6.6.5): a Mensagem escrita num Grupo cai na Conversa do Grupo, nunca na de um Contato.
  if (evento.grupo) return processarNoGrupo(cliente, workspaceId, canal, evento, evento.grupo, opcoes, formasParaProcurar);

  // O Contato: o detentor do valor normalizado exato, ou um novo (T-16-03).
  let detentor: Awaited<ReturnType<typeof contatos.detentorDoIdentificador>> = undefined;
  let valorDoDetentor = valor;
  for (const forma of formasParaProcurar) {
    detentor = await contatos.detentorDoIdentificador(workspaceId, evento.remetente.tipo, forma);
    if (detentor) {
      valorDoDetentor = forma;
      break;
    }
  }
  let contatoId: string;
  let identificadorId: string;
  let nomeDoContato: { readonly nome: string | null; readonly sobrenome: string | null };
  let contatoNovo = false;
  if (detentor) {
    const contato = await contatos.obter(workspaceId, detentor.contatoId, { travar: true });
    if (!contato) return recusa<never>(404, "Contato não encontrado.", { codigo: "CONTATO_NAO_ENCONTRADO" });
    const decisao = contatoDaRecebida(contato.estado);
    if (decisao.acao === "recusar") {
      return recusa<never>(409, "Este Contato foi mesclado e agora é somente leitura.", { codigo: "CONTATO_MESCLADO" });
    }
    // RN-CON-13: quem escreve volta à ativa. A Mensagem digitada no celular é nossa, não do Contato: não o reativa.
    if (decisao.acao === "reativar" && evento.digitadaNoAparelho !== true) await contatos.definirEstado(workspaceId, contato.id, "ativo");
    const doBanco = (await contatos.listarIdentificadores(workspaceId, contato.id)).find((i) => i.tipo === evento.remetente.tipo && i.valor === valorDoDetentor);
    if (!doBanco) return recusa<never>(404, "Identificador não encontrado.", { codigo: "IDENTIFICADOR_NAO_ENCONTRADO" });
    contatoId = contato.id;
    identificadorId = doBanco.id;
    nomeDoContato = { nome: contato.nome, sobrenome: contato.sobrenome };
  } else {
    const proprietarioId = canal.proprietarioPadraoId ?? canal.configuradoPor;
    const nomeExibido = (evento.remetente.nomeExibido ?? "").trim();
    const nome = nomeExibido === "" ? valorParaCriar : nomeExibido;
    const contato = await contatos.inserir(workspaceId, {
      nome,
      modoCriacao: "automatico_mensagem",
      proprietarioId,
      criadoPor: proprietarioId,
      ...(canal.origemPadraoId !== null ? { origem: canal.origemPadraoId } : {}),
    });
    const identificador = await contatos.inserirIdentificador(workspaceId, contato.id, { tipo: evento.remetente.tipo, valor: valorParaCriar, principal: true });
    contatoId = contato.id;
    identificadorId = identificador.id;
    nomeDoContato = { nome: contato.nome, sobrenome: contato.sobrenome };
    contatoNovo = true;
  }

  const valorDoIdentificador = detentor ? valorDoDetentor : valorParaCriar;

  // EML-04, D-17-14: no e-mail o fio (`In-Reply-To`, depois `References`) decide a Conversa ANTES da regra do par. A busca nunca sai
  // de (Espaço, Canal): um `In-Reply-To` forjado com o id de uma Mensagem de outro Canal não acha nada (T-17-15).
  // Só o Canal de e-mail tem fio: a citação do WhatsApp e do Instagram nunca muda a Conversa (regra do par, RN-CXE-09).
  const doFio = canal.tipo === "email" ? await achaOFio(evento, (id) => mensagens.obterPorIdExterno(workspaceId, canal.id, id)) : undefined;
  const conversaAchada = doFio ? await conversas.obter(workspaceId, doFio.conversaId) : undefined;
  const destinoDoFioAchado = conversaAchada ? destinoDoFio(conversaAchada) : undefined;
  const veioDoFio = destinoDoFioAchado !== undefined && destinoDoFioAchado.acao !== "seguir_regra_do_par";

  // A Conversa (RN-CXE-09): reaproveita a aberta/pendente, reabre a resolvida na janela, ou abre outra.
  let destino: DestinoDaRecebida;
  if (destinoDoFioAchado !== undefined && destinoDoFioAchado.acao !== "seguir_regra_do_par") {
    destino = destinoDoFioAchado;
  } else {
    const aberta = await conversas.abertaDoPar(workspaceId, contatoId, canal.id);
    const ultimaResolvida = aberta ? null : await ultimaResolvidaDoPar(cliente, workspaceId, contatoId, canal.id);
    destino = destinoDoEvento(evento, {
      aberta: aberta ? { id: aberta.id, situacao: aberta.situacao === "pendente" ? "pendente" : "aberta" } : null,
      ultimaResolvida,
      janelaDeReaberturaHoras: await janelaDeReaberturaHoras(cliente, workspaceId),
      agora: Date.now(),
    });
  }

  let conversa: Conversa | undefined;
  let conversaNova = false;
  let conversaReaberta = false;
  if (destino.acao === "usar") {
    if (destino.voltaParaAberta) await voltarParaAberta(cliente, workspaceId, destino.conversaId);
    conversa = await conversas.obter(workspaceId, destino.conversaId);
  } else if (destino.acao === "reabrir") {
    conversa = await conversas.definirSituacao(workspaceId, destino.conversaId, "aberta");
    conversaReaberta = true;
  } else {
    const agora = new Date().toISOString();
    const participantes: ParticipanteDaConversa[] = [
      { id: randomUUID(), sujeito: { tipo: "contato", id: contatoId }, papel: "contato", principal: true, entrouEm: agora, saiuEm: null },
    ];
    conversa = await conversas.inserir(workspaceId, {
      canalId: canal.id,
      contatoId,
      titulo: tituloDaConversa(nomeDoContato, valorDoIdentificador),
      filaId: canal.filaPadraoId,
      atribuido: null,
      participantes,
      criadoPor: { tipo: "integration", id: canal.id },
    });
    conversaNova = true;
  }
  if (!conversa) return recusa<never>(404, "Conversa não encontrada.", { codigo: "CONVERSA_NAO_ENCONTRADA" });

  // 4.4.2: a citação (`emRespostaAIdExterno`) só liga a uma Mensagem DESTA Conversa e deste Canal (INV-CXE-10: a FK composta
  // recusa outra). A citada que ainda não existe aqui, ou que é de outra Conversa (já resolvida), deixa a Mensagem sem ligação.
  let emRespostaAId: string | null = null;
  if (veioDoFio && doFio && doFio.conversaId === conversa.id) {
    // O fio decidiu a Conversa: a Mensagem achada é a que este e-mail responde (mesmo Canal e Espaço, mesma Conversa).
    emRespostaAId = doFio.mensagemId;
  } else if (evento.emRespostaAIdExterno !== undefined) {
    const citada = await mensagens.obterPorIdExterno(workspaceId, canal.id, evento.emRespostaAIdExterno);
    if (citada && citada.conversaId === conversa.id) emRespostaAId = citada.id;
  }

  const anexosDaMensagem = anexosDoEvento(evento, opcoes);

  const gravada = await mensagens.inserirRecebida(workspaceId, {
    conversaId: conversa.id,
    canalId: canal.id,
    idExterno: evento.idExterno,
    criadoEm: evento.criadoEm,
    conteudo: conteudoDaMensagem(evento, anexosDaMensagem),
    anexos: anexosDaMensagem,
    assunto: evento.assunto ?? null,
    enderecosAdicionais: evento.enderecosAdicionais ?? [],
    corpoHtml: evento.corpoHtml ?? null,
    emRespostaAId,
    remetenteExterno: evento.remetente.valor,
    identificadorId,
    cargaBruta: evento.cargaBruta,
    ...(evento.digitadaNoAparelho === true ? { digitadaNoAparelho: true } : {}),
  });
  // Outra transação gravou este `idExterno` depois da checagem: desfaz o que esta criou e relê a repetida.
  if (!gravada) return recusa<never>(409, "Mensagem já recebida.", { codigo: REPETIDA_NA_CORRIDA });

  // 16-07 / 3.8.2: a Mensagem recebida avisa as abas do Espaço no mesmo cliente da transação (só chega depois do
  // `commit`). A repetida (acima) não grava nada e por isso não avisa.
  await avisarCrm(cliente, { workspaceId, tipo: "mensagem.nova", conversaId: conversa.id, mensagemId: gravada.id });

  // D-17-15: o `contatoId` devolvido é o da Conversa (a Tarefa conversacional continua presa a ela). Quando outra pessoa responde
  // no fio, o remetente verdadeiro já ficou na Mensagem (`remetente_externo`, Identificador) e virou Contato à parte, mas a
  // Conversa segue do Contato que a começou; a resposta da Caixa sai para o Contato da Conversa (`identificadorDeResposta`).
  return sucesso({
    mensagem: gravada,
    conversa,
    contatoId: veioDoFio ? conversa.contatoId : contatoId,
    contatoNovo,
    conversaNova,
    conversaReaberta,
    repetida: false,
  });
}

/**
 * O ramo do Grupo (Sessão 6, 6.6.5). O Canal já foi conferido, o remetente normalizado e a repetida devolvida por `processar`.
 * Nenhum Contato nasce nem volta à ativa: o participante fica em `remetente_externo` e, quando um Contato já tem o número (em
 * qualquer das formas do nono dígito), no Identificador dele. A Conversa é a do (Grupo, Canal), travada para a decisão.
 */
async function processarNoGrupo(
  cliente: PoolClient,
  workspaceId: string,
  canal: Canal,
  evento: RecebidaDoProvedor,
  doGrupo: { readonly identificadorExterno: string },
  opcoes: OpcoesDoRecebimento,
  formasParaProcurar: readonly string[],
): Promise<ResultadoCrm<ResultadoDoRecebimento>> {
  const contatos = criarRepositorioDeContatosPg(cliente);
  const conversas = criarRepositorioDeConversasPg(cliente);
  const mensagens = criarRepositorioDeMensagensPg(cliente);

  const grupo = await grupoQueRecebe(cliente, workspaceId, canal.id, doGrupo.identificadorExterno);
  if (!grupo) return recusa<never>(404, "Este grupo não foi importado.", { codigo: GRUPO_NAO_IMPORTADO });

  let identificadorId: string | null = null;
  for (const forma of formasParaProcurar) {
    const detentor = await contatos.detentorDoIdentificador(workspaceId, evento.remetente.tipo, forma);
    if (!detentor) continue;
    const doBanco = (await contatos.listarIdentificadores(workspaceId, detentor.contatoId)).find((i) => i.tipo === evento.remetente.tipo && i.valor === forma);
    identificadorId = doBanco?.id ?? null;
    break;
  }

  const atual = await conversas.doGrupo(workspaceId, grupo.id, canal.id, { travar: true });
  const destino = destinoDaMensagemNoGrupo({
    conversa: atual ? { id: atual.id, situacao: atual.situacao } : null,
    gruposHabilitados: canal.gruposHabilitados,
    digitadaNoAparelho: evento.digitadaNoAparelho === true,
  });

  let conversa: Conversa | undefined;
  let conversaNova = false;
  let conversaReaberta = false;
  if (destino.acao === "usar") {
    if (destino.voltaParaAberta) await voltarParaAberta(cliente, workspaceId, destino.conversaId);
    conversa = destino.voltaParaAberta ? await conversas.obter(workspaceId, destino.conversaId) : atual;
  } else if (destino.acao === "reabrir") {
    conversa = await conversas.definirSituacao(workspaceId, destino.conversaId, "aberta");
    conversaReaberta = true;
  } else {
    conversa = await conversas.inserir(workspaceId, {
      canalId: canal.id,
      contatoId: null,
      grupoId: grupo.id,
      situacao: destino.situacao,
      titulo: grupo.nome,
      filaId: canal.filaPadraoId,
      atribuido: null,
      participantes: [],
      criadoPor: { tipo: "integration", id: canal.id },
    });
    conversaNova = true;
  }
  if (!conversa) return recusa<never>(404, "Conversa não encontrada.", { codigo: "CONVERSA_NAO_ENCONTRADA" });

  // A citação só liga a uma Mensagem desta Conversa (INV-CXE-10), como fora do grupo.
  let emRespostaAId: string | null = null;
  if (evento.emRespostaAIdExterno !== undefined) {
    const citada = await mensagens.obterPorIdExterno(workspaceId, canal.id, evento.emRespostaAIdExterno);
    if (citada && citada.conversaId === conversa.id) emRespostaAId = citada.id;
  }

  const anexosDaMensagem = anexosDoEvento(evento, opcoes);
  const gravada = await mensagens.inserirRecebida(workspaceId, {
    conversaId: conversa.id,
    canalId: canal.id,
    idExterno: evento.idExterno,
    criadoEm: evento.criadoEm,
    conteudo: conteudoDaMensagem(evento, anexosDaMensagem),
    anexos: anexosDaMensagem,
    assunto: null,
    enderecosAdicionais: [],
    corpoHtml: null,
    emRespostaAId,
    remetenteExterno: evento.remetente.valor,
    identificadorId,
    cargaBruta: evento.cargaBruta,
    ...(evento.digitadaNoAparelho === true ? { digitadaNoAparelho: true } : {}),
  });
  if (!gravada) return recusa<never>(409, "Mensagem já recebida.", { codigo: REPETIDA_NA_CORRIDA });

  await avisarCrm(cliente, { workspaceId, tipo: "mensagem.nova", conversaId: conversa.id, mensagemId: gravada.id });

  return sucesso({ mensagem: gravada, conversa, contatoId: null, contatoNovo: false, conversaNova, conversaReaberta, repetida: false });
}

export function criarServicoDeRecebimento(deps: { readonly pool: () => Pool }): ServicoDeRecebimento {
  return {
    async receberMensagem(workspaceId, canalId, evento, opcoes = {}) {
      const invalida = validarEvento(evento);
      if (invalida) return valorInvalido(invalida);

      for (let tentativa = 1; ; tentativa += 1) {
        try {
          const resultado = await comTransacao(deps.pool, (cliente) => processar(cliente, workspaceId, canalId, evento, opcoes));
          if (resultado.ok || resultado.codigo !== REPETIDA_NA_CORRIDA) return resultado;
          if (tentativa >= TENTATIVAS) throw new Error("recebimento: a Mensagem recebida disputou o mesmo id externo em todas as tentativas");
        } catch (erro) {
          if (tentativa >= TENTATIVAS || !ehErroDaCorrida(erro)) throw erro;
        }
      }
    },
  };
}
