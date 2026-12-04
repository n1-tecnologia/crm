/**
 * A política de tentativas da saída (16-05, 3.7.2, MSG-02), contra o Postgres LOCAL (Docker, porta 55720):
 *
 *   DATABASE_URL=postgres://postgres:x@localhost:55720/postgres \
 *   DATABASE_URL_MIGRACAO=postgres://postgres:x@localhost:55720/postgres npx vitest run src/mensageria/entregar-mensagem.test.ts
 *
 * O que está em jogo: o cliente nunca receber a mesma Mensagem duas vezes por uma tentativa automática. Só o que
 * certamente não saiu volta à fila; a resposta ambígua vira `falhou` e quem reenvia é a pessoa. Cada caso monta o
 * seu Canal, Contato e Conversa e faz a Mensagem entrar na fila pelo serviço real (o 16-04).
 */

import { randomBytes } from "node:crypto";
import type { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { MembroDaSessao } from "../plugins/autenticacao";
import { encerrar, pool } from "../persistencia/conexao";
import type { LinhaOutbox } from "../persistencia/outbox-worker";
import { criarRepositorioDeContatosPg } from "../repositorios/crm/contatos";
import { criarRepositorioDeConversasPg } from "../repositorios/crm/conversas";
import { criarRepositorioDeMensagensPg } from "../repositorios/crm/mensagens";
import type { ChavesDoCofre } from "../servicos/cofre";
import { criarAcessoAoCrmPg } from "../servicos/crm/acesso";
import { criarServicoDeMensagens, formIdDaConversa } from "../servicos/crm/mensagens";
import { criarArmazenamentoFalso } from "../testes/armazenamento-falso";
import { describeComBanco, limparEspaco, novoEspacoDeTeste, prepararBancoCrm, semearCanal, semearMembro } from "../testes/banco-crm";
import { FRASES_DA_SAIDA, criarEntregadorDeMensagens, criarWorkerDeSaida } from "./entregar-mensagem";
import { CODIGO_DO_CANAL_DESCONECTADO, enfileirarEnvio, reenfileirarPendentesDoCanal } from "./fila-de-saida";
import { criarProvedorDeTeste, provedorDeTeste } from "./provedores/teste";

const chaves: ChavesDoCofre = { atual: { versao: 1, chave: randomBytes(32) } };
const servico = criarServicoDeMensagens({ pool, acesso: criarAcessoAoCrmPg(pool) });

describeComBanco("entregador de mensagens: a política de tentativas que não duplica (16-05)", () => {
  const ws = novoEspacoDeTeste("msgpolitica");
  const membro: MembroDaSessao = { id: "mem_ana", workspaceId: ws, state: "ativo" };
  let sequencia = 0;

  const worker = () => criarWorkerDeSaida({ workerId: "teste-politica", workspaceId: ws, chaves });

  /** Um Canal, um Contato e uma Conversa novos; devolve o necessário para escrever e olhar o desfecho. */
  async function cenario(opcoes: { simulado?: boolean; identificador?: "whatsapp" | "nenhum" } = {}) {
    sequencia += 1;
    const canalId = await semearCanal(ws, {
      nome: `Canal ${sequencia}`,
      tipo: "whatsapp",
      provedor: "whatsapp-nao-oficial",
      identificadorExterno: `+55119777${String(sequencia).padStart(5, "0")}`,
      conexao: "conectada",
      conexaoSimulada: opcoes.simulado ?? true,
      configuradoPor: "mem_ana",
    });
    const contatos = criarRepositorioDeContatosPg(pool());
    const contato = await contatos.inserir(ws, { nome: `Ana ${sequencia}`, proprietarioId: "mem_ana", criadoPor: "mem_ana" });
    const numeroDoPrincipal = `+551198765${String(sequencia).padStart(4, "0")}`;
    let idDoPrincipal: string | undefined;
    if ((opcoes.identificador ?? "whatsapp") === "whatsapp") {
      idDoPrincipal = (await contatos.inserirIdentificador(ws, contato.id, { tipo: "whatsapp", valor: numeroDoPrincipal, principal: true })).id;
    } else {
      await contatos.inserirIdentificador(ws, contato.id, { tipo: "email", valor: `ana${sequencia}@exemplo.com`, principal: true });
    }
    const conversa = await criarRepositorioDeConversasPg(pool()).inserir(ws, {
      canalId,
      contatoId: contato.id,
      titulo: `Ana ${sequencia}`,
      filaId: null,
      atribuido: { tipo: "membro", id: "mem_ana" },
      participantes: [],
      criadoPor: { tipo: "member", id: "mem_ana" },
    });
    const resposta = await servico.enviar(membro, { conversaId: conversa.id, direcao: "enviada", conteudo: "olá" });
    if (!resposta.ok) throw new Error(`esperava sucesso, veio ${resposta.status}: ${resposta.error}`);
    return { canalId, contatoId: contato.id, conversaId: conversa.id, mensagemId: resposta.valor.id, idDoPrincipal, numeroDoPrincipal };
  }

  /** WR-04: um segundo WhatsApp (B, não principal) no Contato do cenário; `escreveuDeB` grava uma `recebida` da Conversa vinda dele. */
  async function comSegundoNumero(c: Awaited<ReturnType<typeof cenario>>, opcoes: { escreveuDeB: boolean }) {
    const numeroDeB = `+551197654${String(sequencia).padStart(4, "0")}`;
    const b = await criarRepositorioDeContatosPg(pool()).inserirIdentificador(ws, c.contatoId, { tipo: "whatsapp", valor: numeroDeB, principal: false });
    if (opcoes.escreveuDeB) {
      const recebida = await criarRepositorioDeMensagensPg(pool()).inserirRecebida(ws, {
        conversaId: c.conversaId,
        canalId: c.canalId,
        idExterno: `wr04-${sequencia}`,
        criadoEm: new Date().toISOString(),
        conteudo: "oi, é a Ana do outro número",
        anexos: [],
        assunto: null,
        enderecosAdicionais: [],
        remetenteExterno: numeroDeB,
        identificadorId: b.id,
        cargaBruta: null,
      });
      expect(recebida).toBeDefined();
    }
    return { idDeB: b.id, numeroDeB };
  }

  const mensagem = async (id: string) =>
    (
      await pool().query<{ status_entrega: string; motivo_falha: string | null; id_externo: string | null }>(
        "select status_entrega, motivo_falha, id_externo from plataforma.mensagens where workspace_id = $1 and id = $2",
        [ws, id],
      )
    ).rows[0]!;

  const linha = async (mensagemId: string) =>
    (
      await pool().query<{ status: string; attempts: number; last_error_code: string | null; last_error_summary: string | null }>(
        "select status, attempts, last_error_code, last_error_summary from plataforma.integration_outbox where workspace_id = $1 and aggregate_id = $2",
        [ws, mensagemId],
      )
    ).rows[0]!;

  const disponivelAgora = (mensagemId: string) =>
    pool().query("update plataforma.integration_outbox set available_at = now() where workspace_id = $1 and aggregate_id = $2", [ws, mensagemId]);

  const transitorio = { ok: false, transitorio: true, codigo: "HTTP_503", motivo: "indisponível" } as const;

  beforeAll(async () => {
    await prepararBancoCrm();
    await semearMembro(ws, { id: "mem_ana", base: "membro", state: "ativo" });
  });

  beforeEach(() => {
    provedorDeTeste.limpar();
  });

  afterAll(async () => {
    await pool().query("delete from plataforma.integration_outbox where workspace_id = $1", [ws]);
    await limparEspaco(ws);
    await encerrar();
  });

  it("recusa permanente: falhou com o motivo do provedor, a linha failed e nenhuma nova tentativa", async () => {
    const c = await cenario();
    provedorDeTeste.programarEnvio({ ok: false, transitorio: false, codigo: "NUMERO_INVALIDO", motivo: "Este número não tem WhatsApp." });

    expect(await worker().processarUm()).toBe(true);

    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: "Este número não tem WhatsApp.", id_externo: null });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", attempts: 1, last_error_code: "NUMERO_INVALIDO" });
    await disponivelAgora(c.mensagemId);
    expect(await worker().processarUm()).toBe(false);
    expect(provedorDeTeste.enviados).toHaveLength(1);
  });

  it("recusa permanente sem motivo: a frase de produto, nunca o código técnico", async () => {
    const c = await cenario();
    provedorDeTeste.programarEnvio({ ok: false, transitorio: false, codigo: "HTTP_400", motivo: "" });
    await worker().processarUm();
    expect((await mensagem(c.mensagemId)).motivo_falha).toBe(FRASES_DA_SAIDA.recusou);
  });

  it("resposta ambígua: falhou com a frase de sem confirmação e o provedor nunca é chamado de novo", async () => {
    const c = await cenario();
    provedorDeTeste.programarEnvio({ ok: false, transitorio: true, ambiguo: true, codigo: "TEMPO_ESGOTADO", motivo: "sem resposta" });

    expect(await worker().processarUm()).toBe(true);

    expect(await mensagem(c.mensagemId)).toMatchObject({
      status_entrega: "falhou",
      motivo_falha: "Sem confirmação do provedor: confira no WhatsApp antes de tentar de novo.",
    });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", last_error_code: "TEMPO_ESGOTADO" });
    await disponivelAgora(c.mensagemId);
    expect(await worker().processarUm()).toBe(false);
    expect(provedorDeTeste.enviados).toHaveLength(1);
  });

  it("cinco transitórios seguidos: na quinta, falhou com a frase de várias tentativas (e cinco envios, nem um a mais)", async () => {
    const c = await cenario();
    provedorDeTeste.programarEnvio(transitorio, transitorio, transitorio, transitorio, transitorio);

    for (let tentativa = 1; tentativa <= 5; tentativa += 1) {
      await disponivelAgora(c.mensagemId);
      expect(await worker().processarUm()).toBe(true);
      if (tentativa < 5) expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "pendente", motivo_falha: null });
    }

    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: FRASES_DA_SAIDA.semResposta });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", attempts: 5 });
    await disponivelAgora(c.mensagemId);
    expect(await worker().processarUm()).toBe(false);
    expect(provedorDeTeste.enviados).toHaveLength(5);
  });

  it("Canal que caiu entre enfileirar e entregar: o provedor não é chamado, a Mensagem segue pendente e a linha vira failed/CANAL_DESCONECTADO", async () => {
    const c = await cenario();
    await pool().query("update plataforma.canais set conexao = 'desconectada', conexao_simulada = false where workspace_id = $1 and id = $2", [ws, c.canalId]);

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(0);
    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "pendente", motivo_falha: null });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", last_error_code: "CANAL_DESCONECTADO" });
  });

  it("Contato sem Identificador do tipo do Canal: falhou com a frase do Contato, sem chamar o provedor", async () => {
    const c = await cenario({ identificador: "nenhum" });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(0);
    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: "O Contato não tem um WhatsApp para esta Conversa." });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed" });
  });

  it("Canal real sem provedor registrado: falhou com 'ainda não está ligado' e nada vai ao provedor de teste (MSG-05)", async () => {
    const c = await cenario({ simulado: false });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(0);
    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: FRASES_DA_SAIDA.provedorNaoLigado });
  });

  it("Mensagem que já não está pendente (corrida com Tentar de novo): a linha encerra sem chamar o provedor", async () => {
    const c = await cenario();
    await pool().query(
      "update plataforma.mensagens set status_entrega = 'enviada', id_externo = 'ja-saiu', status_entrega_em = now() where workspace_id = $1 and id = $2",
      [ws, c.mensagemId],
    );

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(0);
    expect(await linha(c.mensagemId)).toMatchObject({ status: "delivered" });
    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "enviada", id_externo: "ja-saiu" });
  });

  /** Põe a linha do outbox como o worker a deixaria depois de uma queda: `pending`, com tentativas e o código do que a trouxe de volta. */
  const voltouSemDesfecho = (mensagemId: string, codigo: string, tentativas = 1) =>
    pool().query(
      `update plataforma.integration_outbox
          set status = 'pending', attempts = $3, last_error_code = $4, available_at = now() - interval '1 second'
        where workspace_id = $1 and aggregate_id = $2`,
      [ws, mensagemId, tentativas, codigo],
    );

  it("WR-01: linha delivering com trava de 3 min (worker que caiu) volta marcada e fecha como sem confirmação, sem chamar o provedor; trava de 30 s não é tomada", async () => {
    const velha = await cenario();
    const recente = await cenario();
    await pool().query(
      `update plataforma.integration_outbox set status = 'delivering', locked_at = now() - interval '3 minutes', locked_by = 'caiu', attempts = 1
        where workspace_id = $1 and aggregate_id = $2`,
      [ws, velha.mensagemId],
    );
    await pool().query(
      `update plataforma.integration_outbox set status = 'delivering', locked_at = now() - interval '30 seconds', locked_by = 'vivo', attempts = 1
        where workspace_id = $1 and aggregate_id = $2`,
      [ws, recente.mensagemId],
    );

    expect(await worker().processarUm()).toBe(true);
    expect(await worker().processarUm()).toBe(false);

    expect(provedorDeTeste.enviados).toHaveLength(0);
    expect(await mensagem(velha.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: FRASES_DA_SAIDA.semConfirmacao, id_externo: null });
    expect(await linha(velha.mensagemId)).toMatchObject({ status: "failed", last_error_code: "ENVIO_SEM_DESFECHO" });
    expect(await linha(recente.mensagemId)).toMatchObject({ status: "delivering" });
    expect((await mensagem(recente.mensagemId)).status_entrega).toBe("pendente");
  });

  it("WR-01: a exceção que escapou do entregador depois do enviar (ERRO_DO_ENTREGADOR) não reenvia: falhou sem confirmação", async () => {
    const c = await cenario();
    await voltouSemDesfecho(c.mensagemId, "ERRO_DO_ENTREGADOR");

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(0);
    expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: FRASES_DA_SAIDA.semConfirmacao });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", last_error_code: "ENVIO_SEM_DESFECHO" });
    await disponivelAgora(c.mensagemId);
    expect(await worker().processarUm()).toBe(false);
  });

  it("WR-01: a linha que voltou por erro transitório do provedor (HTTP_503) sai normalmente", async () => {
    const c = await cenario();
    await voltouSemDesfecho(c.mensagemId, "HTTP_503");

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect((await mensagem(c.mensagemId)).status_entrega).toBe("enviada");
    expect(await linha(c.mensagemId)).toMatchObject({ status: "delivered" });
  });

  it("WR-01: depois do desfecho ambíguo, Tentar de novo reabre a linha (código nulo, tentativas 0) e a Mensagem sai uma vez", async () => {
    const c = await cenario();
    await voltouSemDesfecho(c.mensagemId, "TRAVA_VENCIDA");
    await worker().processarUm();
    expect(provedorDeTeste.enviados).toHaveLength(0);

    const reenvio = await servico.reenviar(membro, c.mensagemId);
    expect(reenvio.ok).toBe(true);
    expect(await linha(c.mensagemId)).toMatchObject({ status: "pending", attempts: 0, last_error_code: null });

    expect(await worker().processarUm()).toBe(true);
    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect((await mensagem(c.mensagemId)).status_entrega).toBe("enviada");
  });

  it("WR-02: o aceite que não grava (id externo já usado no Canal) tenta 3 vezes com 250 ms e 1 s, fecha a Mensagem como falhou e a linha desiste sem reenviar", async () => {
    const c = await cenario();
    sequencia += 1;
    const idExterno = `dup-${sequencia}`;
    const ocupada = await criarRepositorioDeMensagensPg(pool()).inserirRecebida(ws, {
      conversaId: c.conversaId,
      canalId: c.canalId,
      idExterno,
      criadoEm: new Date().toISOString(),
      conteudo: "oi",
      anexos: [],
      assunto: null,
      enderecosAdicionais: [],
      remetenteExterno: null,
      identificadorId: null,
      cargaBruta: null,
    });
    expect(ocupada).toBeDefined();
    provedorDeTeste.programarEnvio({ ok: true, idExterno });
    const esperas: number[] = [];
    const comEspera = criarWorkerDeSaida({
      workerId: "teste-politica",
      workspaceId: ws,
      chaves,
      esperar: async (ms: number) => {
        esperas.push(ms);
      },
    });

    expect(await comEspera.processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(esperas).toEqual([250, 1000]);
    expect(await mensagem(c.mensagemId)).toMatchObject({
      status_entrega: "falhou",
      motivo_falha: FRASES_DA_SAIDA.aceitaSemRegistro,
      id_externo: null,
    });
    expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", last_error_code: "ENVIADO_SEM_REGISTRO" });
    await disponivelAgora(c.mensagemId);
    expect(await comEspera.processarUm()).toBe(false);
    expect(provedorDeTeste.enviados).toHaveLength(1);
  });

  it("WR-02: a volta do Canal só reabre a linha failed/CANAL_DESCONECTADO e cria a que falta; nunca reabre ENVIADO_SEM_REGISTRO", async () => {
    const a = await cenario();
    const nova = async () => {
      const r = await servico.enviar(membro, { conversaId: a.conversaId, direcao: "enviada", conteudo: "outra" });
      if (!r.ok) throw new Error(`esperava sucesso, veio ${r.status}: ${r.error}`);
      return r.valor.id;
    };
    const b = await nova();
    const c = await nova();
    const marcar = (id: string, codigo: string) =>
      pool().query(
        `update plataforma.integration_outbox set status = 'failed', attempts = 3, last_error_code = $3 where workspace_id = $1 and aggregate_id = $2`,
        [ws, id, codigo],
      );
    await marcar(a.mensagemId, "CANAL_DESCONECTADO");
    await marcar(b, "ENVIADO_SEM_REGISTRO");
    await pool().query("delete from plataforma.integration_outbox where workspace_id = $1 and aggregate_id = $2", [ws, c]);

    const cliente = await pool().connect();
    let reenfileiradas: number;
    try {
      await cliente.query("begin");
      reenfileiradas = await reenfileirarPendentesDoCanal(cliente, ws, a.canalId);
      await cliente.query("commit");
    } finally {
      cliente.release();
    }

    expect(reenfileiradas).toBe(2);
    expect(await linha(a.mensagemId)).toMatchObject({ status: "pending", attempts: 0, last_error_code: null });
    expect(await linha(c)).toMatchObject({ status: "pending", attempts: 0 });
    expect(await linha(b)).toMatchObject({ status: "failed", attempts: 3, last_error_code: "ENVIADO_SEM_REGISTRO" });

    // As linhas reabertas ficariam disponíveis para o `processarUm()` do próximo caso do arquivo.
    await pool().query("delete from plataforma.integration_outbox where workspace_id = $1 and aggregate_id = any($2::text[])", [ws, [a.mensagemId, b, c]]);
  });

  it("WR-04: o Contato que escreveu do segundo número recebe a resposta nesse número, não no principal", async () => {
    const c = await cenario();
    const { numeroDeB } = await comSegundoNumero(c, { escreveuDeB: true });
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `wr04-b-${sequencia}` });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(provedorDeTeste.enviados[0]!.destino.valor).toBe(numeroDeB);
    expect(provedorDeTeste.enviados[0]!.destino.valor).not.toBe(c.numeroDoPrincipal);
    expect((await mensagem(c.mensagemId)).status_entrega).toBe("enviada");
  });

  it("WR-04: sem nenhuma Mensagem recebida na Conversa a resposta sai para o principal, mesmo com dois números", async () => {
    const c = await cenario();
    await comSegundoNumero(c, { escreveuDeB: false });
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `wr04-a-${sequencia}` });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(provedorDeTeste.enviados[0]!.destino.valor).toBe(c.numeroDoPrincipal);
  });

  it("WR-04: o número por onde ele escreveu foi transferido a outro Contato antes da resposta: sai para o principal que sobrou, nunca para ele", async () => {
    const c = await cenario();
    const { idDeB, numeroDeB } = await comSegundoNumero(c, { escreveuDeB: true });
    const contatos = criarRepositorioDeContatosPg(pool());
    const outro = await contatos.inserir(ws, { nome: `Outra pessoa ${sequencia}`, proprietarioId: "mem_ana", criadoPor: "mem_ana" });
    await contatos.moverIdentificador(ws, idDeB, outro.id, true);
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `wr04-t-${sequencia}` });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(provedorDeTeste.enviados[0]!.destino.valor).toBe(c.numeroDoPrincipal);
    expect(provedorDeTeste.enviados[0]!.destino.valor).not.toBe(numeroDeB);
  });

  /** 4.4.3: uma `recebida` do Contato do cenário, pelo Identificador principal, vinda do número `remetenteExterno`. */
  async function escreveuPeloPrincipal(c: Awaited<ReturnType<typeof cenario>>, remetenteExterno: string) {
    const gravada = await criarRepositorioDeMensagensPg(pool()).inserirRecebida(ws, {
      conversaId: c.conversaId,
      canalId: c.canalId,
      idExterno: `nove-${sequencia}`,
      criadoEm: new Date().toISOString(),
      conteudo: "oi",
      anexos: [],
      assunto: null,
      enderecosAdicionais: [],
      remetenteExterno,
      identificadorId: c.idDoPrincipal!,
      cargaBruta: null,
    });
    expect(gravada).toBeDefined();
  }

  it("4.4.3: o Contato escreveu SEM o nono dígito: a resposta sai por esse número, como o WhatsApp o conhece, e não pela forma com o 9 do Identificador", async () => {
    const c = await cenario();
    const semNove = c.numeroDoPrincipal.replace(/^(\+5511)9/, "$1");
    expect(semNove).not.toBe(c.numeroDoPrincipal);
    await escreveuPeloPrincipal(c, semNove);
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `nove-a-${sequencia}` });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(provedorDeTeste.enviados[0]!.destino.valor).toBe(semNove);
  });

  it("4.4.3: o remetente que não é o mesmo celular do Identificador nunca vira o destino: a resposta sai pelo Identificador", async () => {
    const c = await cenario();
    await escreveuPeloPrincipal(c, "+5511911112222");
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `nove-b-${sequencia}` });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(provedorDeTeste.enviados[0]!.destino.valor).toBe(c.numeroDoPrincipal);
  });

  /** Sessão 6 (6.6.5): uma Conversa de Grupo com uma Mensagem `enviada` pendente na fila, sem passar pela regra do Grupo. */
  async function cenarioDeGrupo(opcoes: { readonly lifecycle?: string; readonly doOutroCanal?: boolean } = {}) {
    sequencia += 1;
    const novoCanal = (n: number) =>
      semearCanal(ws, {
        nome: `Canal ${n}`,
        tipo: "whatsapp",
        provedor: "whatsapp-nao-oficial",
        identificadorExterno: `+55119888${String(n).padStart(5, "0")}`,
        conexao: "conectada",
        conexaoSimulada: true,
        configuradoPor: "mem_ana",
      });
    const canalId = await novoCanal(sequencia);
    const canalDoGrupo = opcoes.doOutroCanal ? await novoCanal(sequencia + 1000) : canalId;
    const grupoId = `grp_entrega_${sequencia}`;
    const jid = `1203630000000${String(sequencia).padStart(5, "0")}@g.us`;
    await pool().query("insert into plataforma.registros (workspace_id, colecao, id, dados) values ($1, 'grupos', $2, $3::jsonb)", [
      ws,
      grupoId,
      JSON.stringify({ id: grupoId, nome: "Turma", canalId: canalDoGrupo, identificadorExterno: jid, lifecycle: opcoes.lifecycle ?? "ativo" }),
    ]);
    const conversa = await criarRepositorioDeConversasPg(pool()).inserir(ws, {
      canalId,
      contatoId: null,
      grupoId,
      titulo: "Turma",
      filaId: null,
      atribuido: null,
      participantes: [],
      criadoPor: { tipo: "member", id: "mem_ana" },
    });
    const enviada = await criarRepositorioDeMensagensPg(pool()).inserir(ws, {
      conversaId: conversa.id,
      canalId,
      direcao: "enviada",
      ator: { tipo: "member", id: "mem_ana" },
      conteudo: "bom dia, turma",
      statusEntrega: "pendente",
    });
    const cliente = await pool().connect();
    try {
      await enfileirarEnvio(cliente, ws, enviada, { conexao: "conectada" });
    } finally {
      cliente.release();
    }
    return { canalId, conversaId: conversa.id, mensagemId: enviada.id, jid };
  }

  it("6.6.5: a Mensagem da Conversa de um Grupo sai para o identificador do grupo, nunca para um Contato", async () => {
    const g = await cenarioDeGrupo();
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `grupo-${sequencia}` });

    expect(await worker().processarUm()).toBe(true);

    expect(provedorDeTeste.enviados).toHaveLength(1);
    expect(provedorDeTeste.enviados[0]!.destino).toEqual({ tipo: "grupo", valor: g.jid });
    expect(await mensagem(g.mensagemId)).toMatchObject({ status_entrega: "enviada", id_externo: `grupo-${sequencia}` });
  });

  it("6.6.5: o Grupo na lixeira, ou que agora é de outro Canal, não recebe: falhou com a frase, sem chamar o provedor", async () => {
    for (const opcoes of [{ lifecycle: "naLixeira" }, { doOutroCanal: true }]) {
      provedorDeTeste.limpar();
      const g = await cenarioDeGrupo(opcoes);
      expect(await worker().processarUm()).toBe(true);
      expect(provedorDeTeste.enviados).toHaveLength(0);
      expect(await mensagem(g.mensagemId)).toMatchObject({ status_entrega: "falhou", motivo_falha: FRASES_DA_SAIDA.grupoIndisponivel });
      expect(await linha(g.mensagemId)).toMatchObject({ status: "failed", last_error_code: "GRUPO_INDISPONIVEL" });
    }
  });

  it("6.6.5: POST /mensagens não manda Mensagem à Conversa de um Grupo (vai pela rota do Grupo); a nota interna continua", async () => {
    const g = await cenarioDeGrupo();
    // A Mensagem que o cenário enfileirou sai antes, para a fila ficar limpa.
    provedorDeTeste.programarEnvio({ ok: true, idExterno: `grupo-limpa-${sequencia}` });
    await worker().processarUm();

    const enviada = await servico.enviar(membro, { conversaId: g.conversaId, direcao: "enviada", conteudo: "pelo atalho" });
    expect(enviada).toMatchObject({ ok: false, status: 409, codigo: "CONVERSA_DE_GRUPO" });
    const interna = await servico.enviar(membro, { conversaId: g.conversaId, direcao: "interna", conteudo: "anotação da equipe" });
    expect(interna.ok).toBe(true);
  });

  it("motivo do provedor com apikey: nem a Mensagem nem a linha do outbox a carregam", async () => {
    const c = await cenario();
    provedorDeTeste.programarEnvio({
      ok: false,
      transitorio: false,
      codigo: "HTTP_401",
      motivo: 'rejeitado {"apikey":"chave-secreta-123","instancia":"x"}',
    });

    await worker().processarUm();

    const depois = await mensagem(c.mensagemId);
    const fila = await linha(c.mensagemId);
    expect(depois.motivo_falha).not.toContain("chave-secreta-123");
    expect(fila.last_error_summary ?? "").not.toContain("chave-secreta-123");
  });

  // ---------------------------------------------------------------------------------------------------------------------
  // 17-07 (D-17-16, F1): a entrega de e-mail leva assunto, cópias, o fio e os anexos ao provedor e grava o id antes de enviar.
  // ---------------------------------------------------------------------------------------------------------------------
  describe("e-mail: o envio completo (17-07)", () => {
    const PDF = Buffer.from("%PDF-1.4\n%teste\n");

    /** Um provedor de e-mail de mentira: sabe o `Message-ID` antes de enviar e, ao enviar, lê o que o banco já guardou. */
    function provedorDeEmailDeTeste() {
      const base = criarProvedorDeTeste();
      const vistoNoEnvio: { idExterno: string | null; statusEntrega: string }[] = [];
      return {
        ...base,
        vistoNoEnvio,
        idExternoDoEnvio: (_canal: unknown, envio: { mensagemId: string }) => `n1.${envio.mensagemId}@nossa.com`,
        async enviar(canal: Parameters<typeof base.enviar>[0], envio: Parameters<typeof base.enviar>[1]) {
          const visto = await mensagem(envio.mensagemId);
          vistoNoEnvio.push({ idExterno: visto.id_externo, statusEntrega: visto.status_entrega });
          return base.enviar(canal, envio);
        },
      };
    }

    async function cenarioDeEmail() {
      sequencia += 1;
      const canalId = await semearCanal(ws, {
        nome: `E-mail ${sequencia}`,
        tipo: "email",
        provedor: "email-imap-smtp",
        identificadorExterno: `atendimento${sequencia}@nossa.com`,
        conexao: "conectada",
        conexaoSimulada: true,
        configuradoPor: "mem_ana",
      });
      const contatos = criarRepositorioDeContatosPg(pool());
      const contato = await contatos.inserir(ws, { nome: `Cliente ${sequencia}`, proprietarioId: "mem_ana", criadoPor: "mem_ana" });
      const enderecoDoCliente = `cliente${sequencia}@empresa.com`;
      const idDoCliente = (await contatos.inserirIdentificador(ws, contato.id, { tipo: "email", valor: enderecoDoCliente, principal: true })).id;
      const conversa = await criarRepositorioDeConversasPg(pool()).inserir(ws, {
        canalId,
        contatoId: contato.id,
        titulo: `Cliente ${sequencia}`,
        filaId: null,
        atribuido: { tipo: "membro", id: "mem_ana" },
        participantes: [],
        criadoPor: { tipo: "member", id: "mem_ana" },
      });
      const repositorio = criarRepositorioDeMensagensPg(pool());
      const recebida = (idExterno: string, assunto: string, remetente: string, identificadorId: string) =>
        repositorio.inserirRecebida(ws, {
          conversaId: conversa.id,
          canalId,
          idExterno,
          criadoEm: new Date().toISOString(),
          conteudo: "texto",
          anexos: [],
          assunto,
          enderecosAdicionais: [],
          remetenteExterno: remetente,
          identificadorId,
          cargaBruta: null,
        });
      const enviadaDoCrm = async (idExterno: string) =>
        (
          await pool().query<{ id: string }>(
            `insert into plataforma.mensagens (workspace_id, conversa_id, canal_id, direcao, ator_tipo, ator_id, conteudo, status_entrega, status_entrega_em, id_externo)
             values ($1, $2, $3, 'enviada', 'member', 'mem_ana', 'Segue', 'enviada', now(), $4) returning id`,
            [ws, conversa.id, canalId, idExterno],
          )
        ).rows[0]!.id;
      return { canalId, contatoId: contato.id, conversaId: conversa.id, enderecoDoCliente, idDoCliente, recebida, enviadaDoCrm };
    }

    /** A Conversa A (recebida), B (enviada pelo CRM), C (recebida): o fio que a próxima resposta precisa citar. */
    async function comOFio() {
      const c = await cenarioDeEmail();
      await c.recebida("a@x", "Orçamento", c.enderecoDoCliente, c.idDoCliente);
      const idDeB = await c.enviadaDoCrm("n1.b@nossa.com");
      await c.recebida("c@x", "Re: Orçamento", c.enderecoDoCliente, c.idDoCliente);
      return { ...c, idDeB };
    }

    const enviarEmail = async (c: { conversaId: string }, extras: Record<string, unknown> = {}, servicoDeEnvio = servico) => {
      const r = await servicoDeEnvio.enviar(membro, { conversaId: c.conversaId, direcao: "enviada", conteudo: "Segue a proposta", ...extras });
      if (!r.ok) throw new Error(`esperava sucesso, veio ${r.status}: ${r.error}`);
      return r.valor.id;
    };

    const workerDeEmail = (provedor: ReturnType<typeof provedorDeEmailDeTeste>, armazenamento = criarArmazenamentoFalso()) =>
      criarWorkerDeSaida({ workerId: "teste-email", workspaceId: ws, chaves, registro: { teste: provedor, porProvedor: {} }, armazenamento });

    it("leva assunto, cópias (com a oculta), as referências do fio em ordem e a última recebida como resposta", async () => {
      const c = await comOFio();
      const id = await enviarEmail(c, {
        assunto: "Re: Orçamento",
        enderecosAdicionais: [
          { tipo: "copia", endereco: "socio@empresa.com" },
          { tipo: "copiaOculta", endereco: "diretor@nossa.com" },
        ],
      });
      const provedor = provedorDeEmailDeTeste();

      expect(await workerDeEmail(provedor).processarUm()).toBe(true);

      expect(provedor.enviados).toHaveLength(1);
      const envio = provedor.enviados[0]!;
      expect(envio.mensagemId).toBe(id);
      expect(envio.assunto).toBe("Re: Orçamento");
      expect(envio.enderecosAdicionais).toEqual([
        { tipo: "copia", endereco: "socio@empresa.com" },
        { tipo: "copiaOculta", endereco: "diretor@nossa.com" },
      ]);
      expect(envio.referencias).toEqual(["a@x", "n1.b@nossa.com", "c@x"]);
      expect(envio.emRespostaAIdExterno).toBe("c@x");
      expect(envio.destino).toEqual({ tipo: "email", valor: c.enderecoDoCliente });
    });

    it("a citação explícita vence a última recebida", async () => {
      const c = await comOFio();
      await enviarEmail(c, { emRespostaAId: c.idDeB });
      const provedor = provedorDeEmailDeTeste();

      await workerDeEmail(provedor).processarUm();

      expect(provedor.enviados[0]!.emRespostaAIdExterno).toBe("n1.b@nossa.com");
    });

    it("no WhatsApp, a entrega não manda referências nem assunto", async () => {
      provedorDeTeste.limpar();
      const c = await cenario();
      await worker().processarUm();
      const envio = provedorDeTeste.enviados.find((e) => e.mensagemId === c.mensagemId)!;
      expect(envio.referencias).toBeUndefined();
      expect(envio.assunto).toBeUndefined();
      expect(envio.enderecosAdicionais).toBeUndefined();
    });

    it("cada anexo vai com a chave do bucket e o tamanho, além da URL assinada", async () => {
      const armazenamento = criarArmazenamentoFalso();
      const comArquivos = criarServicoDeMensagens({ pool, acesso: criarAcessoAoCrmPg(pool), armazenamento });
      const c = await cenarioDeEmail();
      const subir = async (nome: string) => {
        const sessao = await armazenamento.abrirSessao({ workspaceId: ws, formId: formIdDaConversa(c.conversaId) });
        const ticket = await armazenamento.emitirTicket({
          submissionId: sessao.submissionId,
          displayName: nome,
          mediaType: "application/pdf",
          tipos: ["application/pdf"],
          prefixoDaChave: `workspace/${ws}/conversas/${c.conversaId}`,
          tetoBytes: armazenamento.tetoDoTipo("application/pdf"),
          tamanhoBytes: PDF.byteLength,
        });
        armazenamento.colocarBytes(ticket.objectId, PDF);
        return { submissionId: sessao.submissionId, objectId: ticket.objectId, objectKey: ticket.objectKey };
      };
      const a = await subir("a.pdf");
      const b = await subir("b.pdf");
      await enviarEmail(c, { anexos: [a, b].map(({ submissionId, objectId }) => ({ submissionId, objectId })) }, comArquivos);
      const provedor = provedorDeEmailDeTeste();

      await workerDeEmail(provedor, armazenamento).processarUm();

      const anexos = provedor.enviados[0]!.anexos!;
      expect(anexos).toHaveLength(2);
      expect(anexos.map((x) => x.objectKey)).toEqual([a.objectKey, b.objectKey]);
      expect(anexos.every((x) => x.tamanhoBytes === PDF.byteLength && x.urlAssinada.startsWith("https://"))).toBe(true);
      expect(anexos.map((x) => x.nome)).toEqual(["a.pdf", "b.pdf"]);
    });

    it("grava o id_externo ANTES de chamar o provedor e o mantém depois do aceite", async () => {
      const c = await comOFio();
      const id = await enviarEmail(c);
      const provedor = provedorDeEmailDeTeste();
      provedor.programarEnvio({ ok: true, idExterno: `n1.${id}@nossa.com` });

      await workerDeEmail(provedor).processarUm();

      // Quando `enviar` rodou, o banco já tinha o id e a Mensagem ainda estava `pendente`.
      expect(provedor.vistoNoEnvio).toEqual([{ idExterno: `n1.${id}@nossa.com`, statusEntrega: "pendente" }]);
      expect(await mensagem(id)).toMatchObject({ status_entrega: "enviada", id_externo: `n1.${id}@nossa.com` });
      expect(await linha(id)).toMatchObject({ status: "delivered" });
    });

    it("resposta ambígua: a Mensagem fica com o id_externo, a frase fala de Enviados e nada é reenviado sozinho", async () => {
      const c = await comOFio();
      const id = await enviarEmail(c);
      const provedor = provedorDeEmailDeTeste();
      provedor.programarEnvio({ ok: false, transitorio: true, ambiguo: true, codigo: "SMTP_TEMPO_ESGOTADO", motivo: "sem resposta" });
      const w = workerDeEmail(provedor);

      expect(await w.processarUm()).toBe(true);

      expect(await mensagem(id)).toMatchObject({
        status_entrega: "falhou",
        id_externo: `n1.${id}@nossa.com`,
        motivo_falha: "Sem confirmação do servidor de e-mail: confira em Enviados antes de tentar de novo.",
      });
      await disponivelAgora(id);
      expect(await w.processarUm()).toBe(false);
      expect(provedor.enviados).toHaveLength(1);
    });

    it("o WhatsApp mantém a frase de sempre", async () => {
      const c = await cenario();
      provedorDeTeste.programarEnvio({ ok: false, transitorio: true, ambiguo: true, codigo: "TEMPO_ESGOTADO", motivo: "x" });
      await worker().processarUm();
      expect((await mensagem(c.mensagemId)).motivo_falha).toBe(FRASES_DA_SAIDA.semConfirmacao);
      expect(FRASES_DA_SAIDA.semConfirmacao).toContain("WhatsApp");
    });

    it("A15 / D-17-15: o colega que escreveu por último no fio não vira o destino; a resposta vai ao Contato da Conversa", async () => {
      const c = await comOFio();
      const contatos = criarRepositorioDeContatosPg(pool());
      const colega = await contatos.inserir(ws, { nome: "Colega", proprietarioId: "mem_ana", criadoPor: "mem_ana" });
      const idDoColega = (await contatos.inserirIdentificador(ws, colega.id, { tipo: "email", valor: "colega@empresa.com", principal: true })).id;
      await c.recebida("d@x", "Re: Orçamento", "colega@empresa.com", idDoColega);
      await enviarEmail(c);
      const provedor = provedorDeEmailDeTeste();

      await workerDeEmail(provedor).processarUm();

      expect(provedor.enviados[0]!.destino.valor).toBe(c.enderecoDoCliente);
      expect(provedor.enviados[0]!.destino.valor).not.toBe("colega@empresa.com");
      // O fio, porém, inclui a mensagem do colega: a resposta cita a última recebida, de quem for.
      expect(provedor.enviados[0]!.referencias).toEqual(["a@x", "n1.b@nossa.com", "c@x", "d@x"]);
      expect(provedor.enviados[0]!.emRespostaAIdExterno).toBe("d@x");
    });

    it("D-17-20: o provedor que devolve Canal desconectado deixa a Mensagem pendente e a linha com o código, até o Canal voltar", async () => {
      const c = await cenario();
      provedorDeTeste.programarEnvio({ ok: false, transitorio: false, codigo: CODIGO_DO_CANAL_DESCONECTADO, motivo: "A caixa recusou a senha." });

      expect(await worker().processarUm()).toBe(true);

      expect(await mensagem(c.mensagemId)).toMatchObject({ status_entrega: "pendente", motivo_falha: null });
      expect(await linha(c.mensagemId)).toMatchObject({ status: "failed", last_error_code: CODIGO_DO_CANAL_DESCONECTADO });

      // Quando o Canal volta, a linha reabre e a Mensagem sai.
      const cliente = await pool().connect();
      try {
        await cliente.query("begin");
        expect(await reenfileirarPendentesDoCanal(cliente, ws, c.canalId)).toBeGreaterThanOrEqual(1);
        await cliente.query("commit");
      } finally {
        cliente.release();
      }
      expect(await worker().processarUm()).toBe(true);
      expect((await mensagem(c.mensagemId)).status_entrega).toBe("enviada");
    });
  });
});

describe("entregador de mensagens sem banco: a falha antes do envio é certa de não ter saído (WR-01, 16-20)", () => {
  const poolQueCai = {
    query: async () => {
      throw new Error("conexão com o banco caiu");
    },
    connect: async () => {
      throw new Error("conexão com o banco caiu");
    },
  } as unknown as Pool;

  const entregador = () =>
    criarEntregadorDeMensagens({ pool: () => poolQueCai, armazenamento: criarArmazenamentoFalso(), registro: { teste: provedorDeTeste, porProvedor: {} }, chaves });

  const linhaValida = (): LinhaOutbox => ({
    id: "out_1",
    workspace_id: "ws_sem_banco",
    aggregate_type: "mensagem",
    aggregate_id: "msg_1",
    event_type: "mensagem.enviar.v1",
    event_version: 1,
    payload: { mensagemId: "msg_1", conversaId: "cnv_1", canalId: "can_1" },
    status: "delivering",
    attempts: 1,
    available_at: new Date().toISOString(),
    locked_at: new Date().toISOString(),
    locked_by: "teste",
    last_error_code: null,
    last_error_summary: null,
    created_at: new Date().toISOString(),
    delivered_at: null,
  });

  it("WR-01: o banco que cai antes do envio vira tentar_de_novo com ERRO_ANTES_DO_ENVIO e nada é lançado", async () => {
    provedorDeTeste.limpar();

    const resultado = await entregador()(linhaValida(), { ultimaTentativa: false });

    expect(resultado).toMatchObject({ desfecho: "tentar_de_novo", erro: { code: "ERRO_ANTES_DO_ENVIO" } });
    expect(provedorDeTeste.enviados).toHaveLength(0);
  });
});
