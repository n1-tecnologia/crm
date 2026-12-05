/**
 * A saída da mensageria (16-05, 3.7.2, MSG-02): o worker que reivindica `mensagem.enviar.v1`, monta o envio,
 * chama `provedorDoCanal(canal).enviar` e grava o desfecho na Mensagem. Nenhuma chamada HTTP ao `automation/`:
 * o worker do `automation/` nem enxerga `mensagem.%` (16-04) e este não usa o `entregar()` dele.
 *
 * A política de tentativas existe para uma coisa: o cliente nunca receber a mesma Mensagem duas vezes por uma
 * tentativa automática. Só o que CERTAMENTE não saiu volta à fila:
 *
 *   - aceito → `gravarEnvio` (`enviada`, `id_externo`) e a linha do outbox `delivered`; se gravar o aceite falha 3 vezes
 *     (250 ms e 1 s de espera), `falhou` com a frase de "aceitou, mas não deu para registrar" e a linha `failed/ENVIADO_SEM_REGISTRO`:
 *     a tela mostra "Tentar de novo" e o Canal que volta a `conectada` nunca a reabre (WR-02, 16-20);
 *   - recusa permanente → `falhou` com o motivo do provedor (ou "O provedor recusou a Mensagem."), sem nova tentativa;
 *   - resposta ambígua (tempo esgotado, resposta perdida: o provedor pode ter enviado) → `falhou` com
 *     a frase de "sem confirmação" (`FRASES_DA_SAIDA.semConfirmacao`) e NUNCA reenvia sozinha: o
 *     reenvio é da pessoa, por "Tentar de novo" (T-16-16);
 *   - transitória (certamente não processada) → volta à fila na escada de `backoff()`, até `maxTentativas`; na
 *     última, `falhou` com "O provedor não respondeu depois de várias tentativas.";
 *   - Canal fora de `conectada` na hora de entregar (B69): não tenta; a Mensagem continua `pendente` e a linha do
 *     outbox vira `failed/CANAL_DESCONECTADO` até o Canal voltar (o 16-06 reenfileira SÓ essa linha);
 *   - Mensagem que já não está `pendente` (uma corrida com "Tentar de novo"): não reenvia, a linha é `entregue`;
 *   - linha que voltou à fila SEM desfecho (trava vencida: o worker caiu; ou exceção do entregador depois do envio) →
 *     `falhou` sem confirmação, e NUNCA reenvia: o processo pode ter morrido depois do aceite do provedor e antes de
 *     gravá-lo (WR-01, 16-20). O sinal é o `last_error_code` da linha (`TRAVA_VENCIDA` / `ERRO_DO_ENTREGADOR`);
 *   - falha ANTES do envio (leituras do banco, recusas que gravam): certamente não saiu, volta à fila na escada de
 *     `backoff()` com `ERRO_ANTES_DO_ENVIO`; por isso `ERRO_DO_ENTREGADOR` só sobra para a exceção depois do `enviar`.
 *
 * O anexo (16-10, 3.9.5): cada anexo `baixado` da Mensagem vai ao provedor por uma URL assinada NOVA do arquivo guardado
 * (`EnvioAoProvedor.anexos`; documento com `download`, para nunca abrir no navegador). Um anexo `baixado: false` numa Mensagem
 * enviada não deveria existir (o envio exige anexo confirmado): se aparecer, a Mensagem `falhou` sem chamar o provedor. Assinar
 * acontece ANTES de a chamada sair, então a falha do bucket é transitória e nada foi enviado.
 *
 * O e-mail (Sessão 9, 17-07): a entrega leva ao provedor o assunto, as cópias (a oculta incluída), as referências do fio (os `id_externo` da
 * Conversa em ordem) e a Mensagem a que responde (a citada ou, sem citação, a última recebida), e cada anexo com a chave do bucket e o
 * tamanho. O provedor que sabe o id antes de enviar (`idExternoDoEnvio`, o `Message-ID`) tem o id gravado ANTES da chamada. Um resultado com
 * o código de Canal desconectado deixa a Mensagem `pendente` (como o Canal que já estava caído na hora). As frases que citam o aplicativo
 * mudam por tipo de Canal (`frasesDaSaida`): no e-mail, "confira em Enviados".
 *
 * `motivo_falha` é sempre uma frase de produto ou o motivo do provedor passado por `sanitizarErro` (sem `apikey`,
 * sem Bearer, sem documento). Nada aqui loga conteúdo, telefone nem segredo.
 */

import type { Pool, PoolClient } from "pg";
import type { Canal } from "@n1/dominio/crm/canais";
import { identificadorDeResposta } from "@n1/dominio/crm/conversas";
import { capacidadesDoCanal } from "@n1/dominio/crm/capacidades";
import { numeroParaResponderNoWhatsapp } from "@n1/dominio/crm/normalizacao";
import { ehDocumento } from "@n1/dominio/crm/midia";
import { pool as poolPadrao } from "../persistencia/conexao";
import { EVENTOS } from "../persistencia/outbox";
import {
  CODIGO_DA_TRAVA_VENCIDA,
  CODIGO_DO_ERRO_DO_ENTREGADOR,
  criarOutboxWorker,
  sanitizarErro,
  type DesfechoDaEntrega,
  type EntregadorDoOutbox,
  type LinhaOutbox,
  type OutboxWorker,
} from "../persistencia/outbox-worker";
import { criarRepositorioDeCanaisPg } from "../repositorios/crm/canais";
import { criarRepositorioDeContatosPg } from "../repositorios/crm/contatos";
import { criarRepositorioDeConversasPg } from "../repositorios/crm/conversas";
import { criarRepositorioDeMensagensPg } from "../repositorios/crm/mensagens";
import { armazenamentoDeAnexosPadrao, type ArmazenamentoDeAnexos } from "../servicos/armazenamento-de-anexos";
import type { ChavesDoCofre } from "../servicos/cofre";
import { relogioDoSistema, type Relogio } from "../testes/relogio";
import { avisarCrm } from "./avisar";
import { CODIGO_DO_CANAL_DESCONECTADO } from "./fila-de-saida";
import { ErroDeProvedor, type AnexoDoEnvio, type CanalParaProvedor, type EnvioAoProvedor, type ProvedorDeMensageria } from "./provedor";
import { canalParaProvedor, provedorDoCanal, registroPadrao, type RegistroDeProvedores } from "./registro";

export type { DesfechoDaEntrega };

const TIPO_DO_EVENTO = "mensagem.enviar.v1";

export const FRASES_DA_SAIDA = {
  semConfirmacao: "Sem confirmação do provedor: confira no WhatsApp antes de tentar de novo.",
  semResposta: "O provedor não respondeu depois de várias tentativas.",
  aceitaSemRegistro: "O provedor aceitou a Mensagem, mas não deu para registrar o envio: confira no WhatsApp antes de tentar de novo.",
  recusou: "O provedor recusou a Mensagem.",
  provedorNaoLigado: "O provedor deste Canal ainda não está ligado.",
  arquivoIndisponivel: "O arquivo desta Mensagem não está disponível.",
  grupoIndisponivel: "O Grupo desta Conversa não está mais neste Canal.",
} as const;

type FrasesDaSaida = { readonly [K in keyof typeof FRASES_DA_SAIDA]: string };

/** F2 (17-07): no e-mail a pessoa confere em "Enviados", não no WhatsApp. As frases que não citam o aplicativo são as mesmas. */
const FRASES_DA_SAIDA_DE_EMAIL: FrasesDaSaida = {
  ...FRASES_DA_SAIDA,
  semConfirmacao: "Sem confirmação do servidor de e-mail: confira em Enviados antes de tentar de novo.",
  aceitaSemRegistro: "O servidor de e-mail aceitou a Mensagem, mas não deu para registrar o envio: confira em Enviados antes de tentar de novo.",
};

/** As frases da saída para o tipo do Canal: só as que mencionam o aplicativo mudam (e-mail cita "Enviados"; o resto, o WhatsApp). */
export function frasesDaSaida(tipoDoCanal: Canal["tipo"]): FrasesDaSaida {
  return tipoDoCanal === "email" ? FRASES_DA_SAIDA_DE_EMAIL : FRASES_DA_SAIDA;
}

/** "O Contato não tem um WhatsApp para esta Conversa." — o rótulo segue o tipo do Canal. */
const rotuloDoCanal: Readonly<Record<string, string>> = { whatsapp: "WhatsApp", instagram: "Instagram", email: "e-mail" };
const semIdentificador = (canal: Pick<Canal, "tipo">) =>
  `O Contato não tem um ${rotuloDoCanal[canal.tipo] ?? "Identificador"} para esta Conversa.`;

export interface DependenciasDoEntregador {
  readonly pool?: () => Pool;
  /** Padrão: a chave mestra do ambiente, lida quando uma linha é entregue (`canalParaProvedor`). */
  readonly chaves?: ChavesDoCofre;
  readonly registro?: RegistroDeProvedores;
  readonly relogio?: Relogio;
  /** O bucket dos anexos. Padrão: o do Supabase (só é tocado quando a Mensagem leva anexo); os testes injetam o falso. */
  readonly armazenamento?: ArmazenamentoDeAnexos;
  /** A espera entre as tentativas de gravar o aceite (`ESPERAS_PARA_GRAVAR_O_ACEITE_MS`). Padrão: um `setTimeout`; os testes injetam um espião. */
  readonly esperar?: (ms: number) => Promise<void>;
}

const permanente = (code: string, summary: string): DesfechoDaEntrega => ({ desfecho: "desistir", erro: { code, summary } });

/**
 * A espera antes da 2ª e da 3ª tentativa de gravar o `enviada` depois de o provedor ter aceitado (ver `gravarOAceite`):
 * uma queda curta do banco passa em 1,25 s, e a Mensagem não fica presa em "Enviando…" por mais que isso a mais.
 */
export const ESPERAS_PARA_GRAVAR_O_ACEITE_MS: readonly number[] = [250, 1_000];

const esperaPadrao = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function criarEntregadorDeMensagens(deps: DependenciasDoEntregador = {}): EntregadorDoOutbox {
  const pool = deps.pool ?? poolPadrao;
  const registro = deps.registro ?? registroPadrao();
  const relogio = deps.relogio ?? relogioDoSistema;
  const armazenamento = deps.armazenamento ?? armazenamentoDeAnexosPadrao();
  const esperar = deps.esperar ?? esperaPadrao;

  /**
   * Uma transação no cliente do pool: o desfecho da entrega e o aviso ao tempo real (16-07) saem juntos, e a aba só é
   * avisada de uma gravação que o `commit` confirmou.
   */
  async function emTransacao(fn: (cliente: PoolClient) => Promise<void>): Promise<void> {
    const cliente = await pool().connect();
    try {
      await cliente.query("begin");
      await fn(cliente);
      await cliente.query("commit");
    } catch (erro) {
      await cliente.query("rollback").catch(() => undefined);
      throw erro;
    } finally {
      cliente.release();
    }
  }

  /**
   * O provedor JÁ aceitou: se o banco falhar agora, repetir a linha inteira reenviaria ao cliente. Por isso se tenta
   * gravar de novo aqui (3 vezes, com `ESPERAS_PARA_GRAVAR_O_ACEITE_MS` entre elas). Se nada resolver, a Mensagem fica
   * `falhou` com `FRASES_DA_SAIDA.aceitaSemRegistro` (a tela sai de "Enviando…" e mostra "Tentar de novo") e a linha
   * desiste (`ENVIADO_SEM_REGISTRO`), nunca volta à fila (WR-02, 16-20). Se nem isso grava, a exceção sobe: o worker
   * a trata como `ERRO_DO_ENTREGADOR` (ou a trava vence) e a guarda de linha sem desfecho fecha a linha como ambígua
   * na volta seguinte, sem reenviar (WR-01).
   */
  async function gravarOAceite(workspaceId: string, mensagemId: string, idExterno: string, frases: FrasesDaSaida): Promise<DesfechoDaEntrega> {
    for (let i = 0; i <= ESPERAS_PARA_GRAVAR_O_ACEITE_MS.length; i += 1) {
      try {
        await emTransacao(async (cliente) => {
          // `undefined` = já não estava `pendente` (alguém resolveu antes): nada a gravar nem a avisar, e a linha encerra igual.
          const gravada = await criarRepositorioDeMensagensPg(cliente).gravarEnvio(workspaceId, mensagemId, { idExterno, em: relogio.agora().toISOString() });
          if (gravada) await avisarCrm(cliente, { workspaceId, tipo: "mensagem.status", conversaId: gravada.conversaId, mensagemId: gravada.id });
        });
        return { desfecho: "entregue" };
      } catch {
        const espera = ESPERAS_PARA_GRAVAR_O_ACEITE_MS[i];
        if (espera !== undefined) await esperar(espera);
      }
    }
    return recusarEnvio(workspaceId, mensagemId, frases.aceitaSemRegistro, "ENVIADO_SEM_REGISTRO");
  }

  async function recusarEnvio(workspaceId: string, mensagemId: string, motivo: string, code: string): Promise<DesfechoDaEntrega> {
    await emTransacao(async (cliente) => {
      const marcada = await criarRepositorioDeMensagensPg(cliente).marcarFalha(workspaceId, mensagemId, motivo);
      if (marcada) await avisarCrm(cliente, { workspaceId, tipo: "mensagem.status", conversaId: marcada.conversaId, mensagemId: marcada.id });
    });
    return permanente(code, motivo);
  }

  /** O identificador do Grupo da Conversa no WhatsApp: só o do Espaço, do Canal da Mensagem e fora da lixeira. */
  async function identificadorDoGrupo(workspaceId: string, grupoId: string, canalId: string): Promise<string | undefined> {
    const { rows } = await pool().query<{ identificador: string | null }>(
      `select dados->>'identificadorExterno' as identificador
         from plataforma.registros
        where workspace_id = $1 and colecao = 'grupos' and id = $2
          and dados->>'canalId' = $3
          and coalesce(dados->>'lifecycle', 'ativo') <> 'naLixeira'`,
      [workspaceId, grupoId, canalId],
    );
    const identificador = rows[0]?.identificador ?? "";
    return identificador.trim() === "" ? undefined : identificador;
  }

  /** O que o preparo devolve: ou um desfecho já decidido (nada vai ao provedor), ou tudo que o `enviar` precisa. */
  type Preparo =
    | { readonly pronto: false; readonly desfecho: DesfechoDaEntrega }
    | {
        readonly pronto: true;
        readonly mensagemId: string;
        readonly provedor: ProvedorDeMensageria;
        readonly paraOProvedor: CanalParaProvedor;
        readonly envio: EnvioAoProvedor;
        readonly frases: FrasesDaSaida;
      };
  const encerra = (desfecho: DesfechoDaEntrega): Preparo => ({ pronto: false, desfecho });

  /**
   * Tudo que roda ANTES de `provedor.enviar`: as leituras, as conferências e as recusas que gravam. Uma exceção daqui
   * (o banco que caiu) é de QUEM CERTAMENTE NÃO ENVIOU: quem chama a trata como transitória (`ERRO_ANTES_DO_ENVIO`).
   */
  async function preparar(linha: LinhaOutbox, ultimaTentativa: boolean): Promise<Preparo> {
    const evento = EVENTOS[TIPO_DO_EVENTO].safeParse(linha.payload);
    if (!evento.success) return encerra(permanente("PAYLOAD_INVALIDO", "O evento da fila de saída não tem o formato esperado."));
    const workspaceId = linha.workspace_id;
    const mensagens = criarRepositorioDeMensagensPg(pool());

    const mensagem = await mensagens.obter(workspaceId, evento.data.mensagemId);
    if (!mensagem) return encerra(permanente("MENSAGEM_NAO_ENCONTRADA", "A Mensagem do evento não existe mais."));
    // Uma corrida com "Tentar de novo" (ou com o retorno do provedor): quem a tirou de `pendente` já a resolveu.
    if (mensagem.statusEntrega !== "pendente") return encerra({ desfecho: "entregue" });

    const canal = await criarRepositorioDeCanaisPg(pool()).obter(workspaceId, mensagem.canalId);
    if (!canal) return encerra(permanente("CANAL_NAO_ENCONTRADO", "O Canal da Mensagem não existe mais."));
    // B69: Canal que caiu entre enfileirar e entregar. A Mensagem segue `pendente` (nada é descartado).
    if (canal.conexao !== "conectada") {
      return encerra(permanente(CODIGO_DO_CANAL_DESCONECTADO, "O Canal não estava conectado na hora de entregar; a Mensagem aguarda a reconexão."));
    }

    const conversa = await criarRepositorioDeConversasPg(pool()).obter(workspaceId, mensagem.conversaId);
    if (!conversa) return encerra(permanente("CONVERSA_NAO_ENCONTRADA", "A Conversa da Mensagem não existe mais."));

    let destinoDoEnvio: EnvioAoProvedor["destino"];
    if (conversa.grupoId !== null) {
      // Sessão 6 (6.6.5): a Conversa de um Grupo responde ao grupo. O identificador vem do Grupo DESTE Espaço e DESTE Canal,
      // fora da lixeira (o Grupo mora em `plataforma.registros`, 6.6.4); sem ele, a Mensagem falha sem chamar o provedor.
      const identificador = await identificadorDoGrupo(workspaceId, conversa.grupoId, canal.id);
      if (identificador === undefined) return encerra(await recusarEnvio(workspaceId, mensagem.id, FRASES_DA_SAIDA.grupoIndisponivel, "GRUPO_INDISPONIVEL"));
      destinoDoEnvio = { tipo: "grupo", valor: identificador };
    } else if (conversa.contatoId === null) {
      // `conversas_contato_ou_grupo_ck` (018) impede: uma Conversa tem Contato ou Grupo.
      return encerra(permanente("CONVERSA_SEM_DESTINO", "A Conversa não tem Contato nem Grupo."));
    } else {
      // T-16-19: o destino é sempre um Identificador do Contato DA Conversa, de uma leitura com `workspace_id`. WR-04: a
      // resposta vai por onde o Contato escreveu por último nesta Conversa; o id de quem escreveu só escolhe DENTRO dessa
      // lista (um número que passou a ser de outro Contato some dela e a resposta volta ao principal).
      const contatos = criarRepositorioDeContatosPg(pool());
      const identificadoresDoContato = await contatos.listarIdentificadores(workspaceId, conversa.contatoId);
      const idDeQuemEscreveu = await mensagens.identificadorDaUltimaRecebida(workspaceId, conversa.id);
      const destino = identificadorDeResposta(identificadoresDoContato, canal, idDeQuemEscreveu);
      if (!destino) return encerra(await recusarEnvio(workspaceId, mensagem.id, semIdentificador(canal), "CONTATO_SEM_IDENTIFICADOR_DO_CANAL"));
      // 4.4.3: o WhatsApp antigo entrega o celular sem o nono dígito e o Identificador guarda a forma com ele; a resposta sai pelo
      // número como o WhatsApp o conhece (o da última recebida), só quando é o mesmo celular do Identificador.
      const valorDoDestino =
        destino.tipo === "whatsapp"
          ? numeroParaResponderNoWhatsapp(destino.valor, await mensagens.remetenteExternoDaUltimaRecebida(workspaceId, conversa.id))
          : destino.valor;
      destinoDoEnvio = { tipo: destino.tipo, valor: valorDoDestino };
    }

    // 16-10: o envio exige anexo confirmado e guardado; um `baixado: false` aqui é dado inconsistente, e nada sai.
    if (mensagem.anexos.some((anexo) => !anexo.baixado || !anexo.objectKey)) {
      return encerra(await recusarEnvio(workspaceId, mensagem.id, FRASES_DA_SAIDA.arquivoIndisponivel, "ANEXO_INDISPONIVEL"));
    }

    const respondida = mensagem.emRespostaAId ? await mensagens.obter(workspaceId, mensagem.emRespostaAId) : undefined;
    // F1 (17-07): o e-mail responde no MESMO fio. `referencias` são os ids do fio em ordem; sem citação explícita, a resposta é à
    // última recebida (de quem for: o destino continua sendo o Contato da Conversa, só o cabeçalho cita o colega).
    const ehEmail = capacidadesDoCanal({ channelType: canal.tipo, provider: canal.provedor }).hasSubjectAndCopies;
    const referencias = ehEmail ? await mensagens.idsExternosDoFio(workspaceId, conversa.id, mensagem.id) : [];
    const idDaCitada = respondida?.idExterno ?? undefined;
    const idDaResposta = idDaCitada ?? (ehEmail ? ((await mensagens.idExternoDaUltimaRecebida(workspaceId, conversa.id)) ?? undefined) : undefined);
    const envio: EnvioAoProvedor = {
      mensagemId: mensagem.id,
      destino: destinoDoEnvio,
      ...(mensagem.conteudo === null ? {} : { conteudo: mensagem.conteudo }),
      // Sessão 7 (7.3): a Mensagem de modelo sai pelo nome e idioma do modelo; o texto em `conteudo` é só para o fio do CRM.
      ...(mensagem.modeloUsado?.idioma !== undefined
        ? {
            modelo: {
              idNoProvedor: mensagem.modeloUsado.idNoProvedor,
              nome: mensagem.modeloUsado.nome,
              idioma: mensagem.modeloUsado.idioma,
              variaveis: mensagem.modeloUsado.variaveis ?? [],
            },
          }
        : {}),
      ...(idDaResposta !== undefined ? { emRespostaAIdExterno: idDaResposta } : {}),
      // 4.4.4: o que o WhatsApp mostra na citação. A Mensagem só com anexo não tem texto: vai um marcador.
      ...(respondida && idDaCitada !== undefined
        ? { emRespostaADetalhes: { nossa: respondida.direcao === "enviada", texto: (respondida.conteudo ?? "").trim().slice(0, 500) || "📎 Anexo" } }
        : {}),
      ...(mensagem.assunto !== null && mensagem.assunto !== "" ? { assunto: mensagem.assunto } : {}),
      ...(mensagem.enderecosAdicionais.length > 0 ? { enderecosAdicionais: mensagem.enderecosAdicionais } : {}),
      ...(referencias.length > 0 ? { referencias } : {}),
    };

    // Antes de a chamada sair (cofre, registro): uma exceção aqui é transitória, nada foi enviado.
    let paraOProvedor;
    let provedor;
    try {
      paraOProvedor = await canalParaProvedor(pool(), deps.chaves, workspaceId, canal);
      provedor = provedorDoCanal(canal, registro);
    } catch (erro) {
      if (erro instanceof ErroDeProvedor && erro.codigo === "PROVEDOR_INDISPONIVEL") {
        return encerra(await recusarEnvio(workspaceId, mensagem.id, FRASES_DA_SAIDA.provedorNaoLigado, "PROVEDOR_INDISPONIVEL"));
      }
      return encerra(
        ultimaTentativa
          ? await recusarEnvio(workspaceId, mensagem.id, FRASES_DA_SAIDA.semResposta, "ERRO_DA_ENTREGA")
          : { desfecho: "tentar_de_novo", erro: sanitizarErro(erro, "ERRO_DA_ENTREGA") },
      );
    }

    // 16-10 / 3.9.5: a URL assinada de cada anexo, NOVA a cada tentativa (vale poucos minutos). Antes do `enviar`: uma falha do
    // bucket aqui é transitória e nada foi enviado. A mensagem do erro do bucket pode citar a chave do objeto: não sobe.
    let anexosDoEnvio: AnexoDoEnvio[] = [];
    try {
      anexosDoEnvio = await Promise.all(
        mensagem.anexos.map(async (anexo): Promise<AnexoDoEnvio> => {
          const url = await armazenamento.urlAssinada(anexo.objectKey!, ehDocumento(anexo.tipoDeMidia) ? { download: anexo.nome } : undefined);
          // O e-mail lê os bytes pela chave (SMTP não segue URL) e confere o tamanho antes de montar o MIME; os outros usam a URL.
          return {
            urlAssinada: url.downloadUrl,
            tipoDeMidia: anexo.tipoDeMidia,
            nome: anexo.nome,
            objectKey: anexo.objectKey!,
            ...(anexo.tamanhoBytes !== undefined ? { tamanhoBytes: anexo.tamanhoBytes } : {}),
          };
        }),
      );
    } catch {
      return encerra(
        ultimaTentativa
          ? await recusarEnvio(workspaceId, mensagem.id, FRASES_DA_SAIDA.semResposta, "ARMAZENAMENTO_INDISPONIVEL")
          : { desfecho: "tentar_de_novo", erro: { code: "ARMAZENAMENTO_INDISPONIVEL", summary: "O arquivo não pôde ser preparado para o envio." } },
      );
    }
    const envioComAnexos: EnvioAoProvedor = anexosDoEnvio.length > 0 ? { ...envio, anexos: anexosDoEnvio } : envio;

    // D-17-16: o provedor que sabe o id antes de enviar (o `Message-ID` do e-mail) o tem gravado na Mensagem ANTES da chamada. Uma
    // resposta ambígua do SMTP não deixa a Mensagem sem id, e a resposta do destinatário acha o fio. Ainda é antes do `enviar`:
    // uma exceção aqui (o banco) é de quem certamente não enviou. A linha que volta depois de ambígua não chega aqui de novo.
    if (provedor.idExternoDoEnvio) {
      await mensagens.definirIdExterno(workspaceId, mensagem.id, provedor.idExternoDoEnvio(paraOProvedor, envioComAnexos));
    }

    return { pronto: true, mensagemId: mensagem.id, provedor, paraOProvedor, envio: envioComAnexos, frases: frasesDaSaida(canal.tipo) };
  }

  return async (linha: LinhaOutbox, { ultimaTentativa }): Promise<DesfechoDaEntrega> => {
    const workspaceId = linha.workspace_id;

    let preparo: Preparo;
    try {
      preparo = await preparar(linha, ultimaTentativa);
    } catch (erro) {
      // O que falhou foi ANTES do `enviar` (leitura, recusa que grava): certamente não saiu, então volta à fila como qualquer
      // transitória. `sanitizarErro`: a mensagem do driver pode citar host e usuário do banco.
      const evento = EVENTOS[TIPO_DO_EVENTO].safeParse(linha.payload);
      if (ultimaTentativa && evento.success) {
        return recusarEnvio(workspaceId, evento.data.mensagemId, FRASES_DA_SAIDA.semResposta, "ERRO_ANTES_DO_ENVIO");
      }
      return { desfecho: "tentar_de_novo", erro: sanitizarErro(erro, "ERRO_ANTES_DO_ENVIO") };
    }
    if (!preparo.pronto) return preparo.desfecho;
    const { mensagemId, provedor, paraOProvedor, envio, frases } = preparo;

    // WR-01 (16-20): a linha que voltou à fila SEM desfecho (o worker caiu com ela, ou uma exceção escapou do entregador
    // depois do `enviar`) pode já ter chegado ao cliente. Nunca reenvia sozinha: a pessoa confere e usa "Tentar de novo".
    // Fica depois das conferências, para uma linha que voltou por uma recusa que não gravou receber a frase certa agora.
    if (linha.last_error_code === CODIGO_DA_TRAVA_VENCIDA || linha.last_error_code === CODIGO_DO_ERRO_DO_ENTREGADOR) {
      return recusarEnvio(workspaceId, mensagemId, frases.semConfirmacao, "ENVIO_SEM_DESFECHO");
    }

    // Dentro do `enviar`: os provedores devolvem `ambiguo` quando podem ter enviado. Uma exceção que escapou de lá
    // não diz se saiu, então vale como ambígua: nunca reenvia sozinha (T-16-16).
    let resultado;
    try {
      resultado = await provedor.enviar(paraOProvedor, envio);
    } catch {
      return recusarEnvio(workspaceId, mensagemId, frases.semConfirmacao, "ERRO_NO_ENVIO");
    }

    if (resultado.ok) return gravarOAceite(workspaceId, mensagemId, resultado.idExterno, frases);

    const erro = sanitizarErro(resultado.motivo, resultado.codigo);
    // Primeiro o ambíguo: o provedor pode ter enviado, então nunca volta à fila (T-16-16).
    if (resultado.ambiguo) return recusarEnvio(workspaceId, mensagemId, frases.semConfirmacao, resultado.codigo);
    // D-17-20: o provedor que descobre o Canal caído na hora de enviar (a caixa recusou a senha) NÃO descarta a Mensagem: ela fica
    // `pendente` e a linha encerra com o código de Canal desconectado, que o `reenfileirarPendentesDoCanal` reabre na volta.
    if (resultado.codigo === CODIGO_DO_CANAL_DESCONECTADO) {
      return permanente(CODIGO_DO_CANAL_DESCONECTADO, "O Canal não estava conectado na hora de entregar; a Mensagem aguarda a reconexão.");
    }
    if (!resultado.transitorio) {
      return recusarEnvio(workspaceId, mensagemId, erro.summary.trim() === "" ? FRASES_DA_SAIDA.recusou : erro.summary, resultado.codigo);
    }
    if (ultimaTentativa) return recusarEnvio(workspaceId, mensagemId, FRASES_DA_SAIDA.semResposta, resultado.codigo);
    return { desfecho: "tentar_de_novo", erro };
  };
}

export interface OpcoesDoWorkerDeSaida extends DependenciasDoEntregador {
  /** Identifica esta instância em `locked_by` — dois processos precisam de valores distintos. */
  readonly workerId: string;
  /**
   * Só as linhas deste Espaço (como no worker do outbox). Em produção fica ausente: um worker global. Os testes o
   * passam para não reivindicar a fila de outro arquivo de teste que rode ao mesmo tempo na mesma tabela.
   */
  readonly workspaceId?: string;
  /** Padrão 5 s: só a reserva; quem acorda o worker é o ouvinte do tempo real (16-07). */
  readonly intervaloMs?: number;
  /** Padrão 5 (5 s, 30 s, 2 min, 10 min: a escada de `backoff()` cortada). */
  readonly maxTentativas?: number;
  readonly registrar?: (nivel: "info" | "warn" | "error", mensagem: string, dados?: Record<string, unknown>) => void;
}

/** Uma linha `delivering` com mais de 2 min é de um worker que caiu. */
const TRAVA_VENCE_EM_MS = 120_000;

/** O worker do outbox só com `mensagem.enviar.v1`, entregando pelo provedor do Canal. */
export function criarWorkerDeSaida(opcoes: OpcoesDoWorkerDeSaida): OutboxWorker {
  const { workerId, workspaceId, intervaloMs, maxTentativas, registrar, ...deps } = opcoes;
  return criarOutboxWorker({
    workerId,
    ...(workspaceId === undefined ? {} : { workspaceId }),
    tiposDeEvento: [TIPO_DO_EVENTO],
    entregador: criarEntregadorDeMensagens(deps),
    recuperarTravasVencidasMs: TRAVA_VENCE_EM_MS,
    maxTentativas: maxTentativas ?? 5,
    intervaloMs: intervaloMs ?? 5_000,
    ...(deps.relogio ? { relogio: deps.relogio } : {}),
    ...(registrar ? { registrar } : {}),
  });
}
