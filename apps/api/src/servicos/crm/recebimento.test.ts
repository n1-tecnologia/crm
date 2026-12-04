/**
 * Serviço de recebimento (16-01, MSG-01), contra o Postgres LOCAL (Docker, porta 55716):
 *
 *   DATABASE_URL=postgres://postgres:x@localhost:55716/postgres npx vitest run src/servicos/crm/recebimento.test.ts
 *
 * Uma Mensagem do provedor acha ou cria o Contato, reaproveita, reabre ou abre a Conversa e grava
 * a Mensagem numa transação só (3.6.2); a repetida não grava nada.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RecebidaDoProvedor } from "@n1/dominio/crm/recebimento";
import { encerrar, pool } from "../../persistencia/conexao";
import { criarRepositorioDeContatosPg } from "../../repositorios/crm/contatos";
import { criarRepositorioDeMensagensPg } from "../../repositorios/crm/mensagens";
import { describeComBanco, limparEspaco, novoEspacoDeTeste, prepararBancoCrm, semearCanal, semearMembro } from "../../testes/banco-crm";
import { criarServicoDeRecebimento } from "./recebimento";
import type { ResultadoCrm } from "./resultado";

const servico = criarServicoDeRecebimento({ pool });

function valor<T>(resultado: ResultadoCrm<T>): T {
  if (!resultado.ok) throw new Error(`esperava sucesso, veio ${resultado.status} ${resultado.codigo ?? ""}: ${resultado.error}`);
  return resultado.valor;
}

function recusado(resultado: ResultadoCrm<unknown>) {
  if (resultado.ok) throw new Error("esperava recusa, veio sucesso");
  return resultado;
}

const WHATSAPP_DA_ANA = "+5511987654321";

function evento(extras: Partial<RecebidaDoProvedor> = {}): RecebidaDoProvedor {
  return {
    idExterno: "ext-1",
    criadoEm: new Date().toISOString(),
    remetente: { tipo: "whatsapp", valor: WHATSAPP_DA_ANA, nomeExibido: "Ana" },
    conteudo: "oi",
    cargaBruta: { texto: "oi" },
    ...extras,
  };
}

const contar = async (ws: string, tabela: "contatos" | "conversas" | "mensagens") =>
  (await pool().query<{ n: number }>(`select count(*)::int as n from plataforma.${tabela} where workspace_id = $1`, [ws])).rows[0]!.n;

describeComBanco("ServicoDeRecebimento — Postgres local", () => {
  const espacos: string[] = [];

  /** Um Espaço com um Canal conectado que tem Fila e Proprietário padrão (o Membro "mem_dona"). */
  async function espaco(rotulo: string) {
    const ws = novoEspacoDeTeste(rotulo);
    espacos.push(ws);
    await semearMembro(ws, { id: "mem_dona", base: "membro", state: "ativo" });
    const canalId = await semearCanal(ws, {
      nome: "Comercial",
      tipo: "whatsapp",
      provedor: "whatsapp-nao-oficial",
      identificadorExterno: "+5511977770001",
      conexao: "conectada",
      configuradoPor: "mem_dona",
    });
    await pool().query(
      "update plataforma.canais set fila_padrao_id = 'fila_vendas', proprietario_padrao_id = 'mem_dona' where workspace_id = $1 and id = $2",
      [ws, canalId],
    );
    return { ws, canalId };
  }

  beforeAll(async () => {
    await prepararBancoCrm();
  });

  afterAll(async () => {
    for (const ws of espacos) await limparEspaco(ws);
    await encerrar();
  });

  it("um número desconhecido vira Contato, Conversa e Mensagem recebida", async () => {
    const c = await espaco("novo");
    const r = valor(await servico.receberMensagem(c.ws, c.canalId, evento()));

    expect(r).toMatchObject({ contatoNovo: true, conversaNova: true, conversaReaberta: false, repetida: false });
    expect(r.mensagem).toMatchObject({
      direcao: "recebida",
      canalId: c.canalId,
      conteudo: "oi",
      idExterno: "ext-1",
      statusEntrega: null,
      remetenteExterno: WHATSAPP_DA_ANA,
      ator: { tipo: "integration", id: c.canalId },
    });
    expect(r.mensagem.identificadorId).not.toBeNull();
    expect(await contar(c.ws, "contatos")).toBe(1);
    expect(await contar(c.ws, "conversas")).toBe(1);
    expect(await contar(c.ws, "mensagens")).toBe(1);
  });

  it("o Contato novo nasce automatico_mensagem, dono do Canal, com o Identificador whatsapp normalizado", async () => {
    const c = await espaco("contato");
    const r = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ remetente: { tipo: "whatsapp", valor: "+55 (11) 98765-4321", nomeExibido: "Ana" } })));

    const contato = (
      await pool().query<{ nome: string | null; modo_criacao: string; proprietario_id: string; estado: string }>(
        "select nome, modo_criacao, proprietario_id, estado from plataforma.contatos where workspace_id = $1 and id = $2",
        [c.ws, r.contatoId],
      )
    ).rows[0]!;
    expect(contato).toMatchObject({ nome: "Ana", modo_criacao: "automatico_mensagem", proprietario_id: "mem_dona", estado: "ativo" });

    const identificadores = (
      await pool().query<{ tipo: string; valor: string; principal: boolean }>(
        "select tipo, valor, principal from plataforma.contato_identificadores where workspace_id = $1 and contato_id = $2",
        [c.ws, r.contatoId],
      )
    ).rows;
    expect(identificadores).toEqual([{ tipo: "whatsapp", valor: WHATSAPP_DA_ANA, principal: true }]);
  });

  it("a Conversa nova leva a Fila do Canal, nenhum atribuído e o Contato como participante principal", async () => {
    const c = await espaco("conversa");
    const r = valor(await servico.receberMensagem(c.ws, c.canalId, evento()));

    expect(r.conversa).toMatchObject({
      canalId: c.canalId,
      contatoId: r.contatoId,
      situacao: "aberta",
      filaId: "fila_vendas",
      atribuido: null,
      criadoPor: { tipo: "integration", id: c.canalId },
    });
    expect(r.conversa.participantes).toHaveLength(1);
    expect(r.conversa.participantes[0]).toMatchObject({ sujeito: { tipo: "contato", id: r.contatoId }, papel: "contato", principal: true });
    expect(r.conversa.titulo).toBe("Ana");
  });

  it("sem nome do remetente, o Contato e o título usam o próprio valor do Identificador", async () => {
    const c = await espaco("semnome");
    const r = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ remetente: { tipo: "whatsapp", valor: WHATSAPP_DA_ANA } })));
    expect(r.conversa.titulo).toBe(WHATSAPP_DA_ANA);
  });

  it("a mesma Mensagem entregue de novo devolve repetida e não grava Contato, Conversa nem Mensagem", async () => {
    const c = await espaco("repetida");
    const primeira = valor(await servico.receberMensagem(c.ws, c.canalId, evento()));
    const segunda = valor(await servico.receberMensagem(c.ws, c.canalId, evento()));

    expect(segunda.repetida).toBe(true);
    expect(segunda.mensagem.id).toBe(primeira.mensagem.id);
    expect(segunda.conversa.id).toBe(primeira.conversa.id);
    expect(segunda.contatoId).toBe(primeira.contatoId);
    expect(await contar(c.ws, "contatos")).toBe(1);
    expect(await contar(c.ws, "conversas")).toBe(1);
    expect(await contar(c.ws, "mensagens")).toBe(1);
  });

  it("a repetida de um número que ainda não tem Contato (id externo já gravado) também não grava nada", async () => {
    const c = await espaco("repetidaesc");
    valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-7" })));
    const outroRemetente = evento({ idExterno: "ext-7", remetente: { tipo: "whatsapp", valor: "+5511911112222", nomeExibido: "Bia" } });
    const r = valor(await servico.receberMensagem(c.ws, c.canalId, outroRemetente));

    expect(r.repetida).toBe(true);
    expect(await contar(c.ws, "contatos")).toBe(1);
    expect(await contar(c.ws, "mensagens")).toBe(1);
  });

  it("a Mensagem seguinte do mesmo número cai no mesmo Contato e na mesma Conversa", async () => {
    const c = await espaco("seguinte");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b", conteudo: "tudo bem?" })));

    expect(b).toMatchObject({ contatoNovo: false, conversaNova: false, repetida: false });
    expect(b.contatoId).toBe(a.contatoId);
    expect(b.conversa.id).toBe(a.conversa.id);
    expect(await contar(c.ws, "mensagens")).toBe(2);
  });

  it("um Canal de outro Espaço dá 404 e não grava nada (T-16-01)", async () => {
    const c = await espaco("ws1");
    const outro = await espaco("ws2");
    const r = recusado(await servico.receberMensagem(outro.ws, c.canalId, evento()));
    expect(r).toMatchObject({ status: 404, codigo: "CANAL_NAO_ENCONTRADO" });
    expect(await contar(outro.ws, "contatos")).toBe(0);
    expect(await contar(outro.ws, "mensagens")).toBe(0);
  });

  it("um Canal arquivado dá 409 CANAL_ARQUIVADO", async () => {
    const c = await espaco("arquivado");
    await pool().query(
      "update plataforma.canais set estado = 'arquivado', arquivado_em = now(), conexao = 'desconectada', conectada_em = null where workspace_id = $1 and id = $2",
      [c.ws, c.canalId],
    );
    expect(recusado(await servico.receberMensagem(c.ws, c.canalId, evento()))).toMatchObject({ status: 409, codigo: "CANAL_ARQUIVADO" });
    expect(await contar(c.ws, "contatos")).toBe(0);
  });

  it("recusa com 400 o evento que o banco recusaria: id externo vazio, instante inválido, sem conteúdo nem anexo", async () => {
    const c = await espaco("guarda");
    expect(recusado(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: " " })))).toMatchObject({ status: 400, codigo: "VALOR_INVALIDO", campo: "idExterno" });
    expect(recusado(await servico.receberMensagem(c.ws, c.canalId, evento({ criadoEm: "ontem" })))).toMatchObject({ status: 400, campo: "criadoEm" });
    expect(recusado(await servico.receberMensagem(c.ws, c.canalId, evento({ conteudo: "  " })))).toMatchObject({ status: 400, campo: "conteudo" });
    expect(await contar(c.ws, "contatos")).toBe(0);
  });

  it("recusa o remetente cujo tipo o Canal não resolve (RN-CXE-21: telefone não é WhatsApp)", async () => {
    const c = await espaco("tipo");
    const r = recusado(await servico.receberMensagem(c.ws, c.canalId, evento({ remetente: { tipo: "email", valor: "ana@exemplo.com.br" } })));
    expect(r).toMatchObject({ status: 400, campo: "remetente" });
    expect(await contar(c.ws, "contatos")).toBe(0);
  });

  it("o anexo entra na Mensagem com a referência do provedor", async () => {
    const c = await espaco("anexo");
    const soAnexo: RecebidaDoProvedor = {
      idExterno: "ext-audio",
      criadoEm: new Date().toISOString(),
      remetente: { tipo: "whatsapp", valor: WHATSAPP_DA_ANA },
      anexos: [{ referenciaNoProvedor: "midia-9", tipoDeMidia: "audio/ogg", nome: "audio.ogg" }],
      cargaBruta: {},
    };
    const r = valor(await servico.receberMensagem(c.ws, c.canalId, soAnexo));
    expect(r.mensagem.anexos).toEqual([{ tipoDeMidia: "audio/ogg", nome: "audio.ogg", referenciaExterna: "midia-9", baixado: false }]);
  });

  describe("opcoes.anexos: a entrada de mídia (16-10)", () => {
    const guardado = (chave: string) => ({ tipoDeMidia: "audio/ogg", nome: "audio.ogg", objectKey: chave, tamanhoBytes: 2048, baixado: true }) as const;
    const perdido = { tipoDeMidia: "audio/ogg", nome: "audio.ogg", referenciaExterna: "midia-9", baixado: false } as const;
    const eventoDeAudio = (): RecebidaDoProvedor => ({
      idExterno: "ext-audio",
      criadoEm: new Date().toISOString(),
      remetente: { tipo: "whatsapp", valor: WHATSAPP_DA_ANA },
      anexos: [{ referenciaNoProvedor: "midia-9", tipoDeMidia: "audio/ogg", nome: "audio.ogg" }],
      cargaBruta: {},
    });
    const anexosGravados = async (ws: string) =>
      (await pool().query<{ anexos: unknown }>("select anexos from plataforma.mensagens where workspace_id = $1 and id_externo = 'ext-audio'", [ws])).rows[0]!.anexos;

    it("a Mensagem nova grava os anexos que vieram prontos (baixado: true, com a chave), no lugar da referência provisória", async () => {
      const c = await espaco("anexopronto");
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, eventoDeAudio(), { anexos: [guardado("workspace/x/entrada/y/z")] }));
      expect(r.repetida).toBe(false);
      expect(r.mensagem.anexos).toEqual([guardado("workspace/x/entrada/y/z")]);
      expect(await anexosGravados(c.ws)).toEqual([guardado("workspace/x/entrada/y/z")]);
    });

    it("a repetida completa o anexo que estava baixado: false e devolve a Mensagem já completa, sem gravar outra", async () => {
      const c = await espaco("anexocompleta");
      valor(await servico.receberMensagem(c.ws, c.canalId, eventoDeAudio(), { anexos: [perdido] }));
      const segunda = valor(await servico.receberMensagem(c.ws, c.canalId, eventoDeAudio(), { anexos: [guardado("workspace/x/entrada/y/z")] }));
      expect(segunda.repetida).toBe(true);
      expect(segunda.mensagem.anexos).toEqual([guardado("workspace/x/entrada/y/z")]);
      expect(await anexosGravados(c.ws)).toEqual([guardado("workspace/x/entrada/y/z")]);
      expect(await contar(c.ws, "mensagens")).toBe(1);
    });

    it("a repetida nunca troca um anexo que já estava guardado, nem volta atrás para baixado: false", async () => {
      const c = await espaco("anexonaotroca");
      valor(await servico.receberMensagem(c.ws, c.canalId, eventoDeAudio(), { anexos: [guardado("workspace/x/entrada/y/primeiro")] }));
      const duplicada = valor(await servico.receberMensagem(c.ws, c.canalId, eventoDeAudio(), { anexos: [guardado("workspace/x/entrada/y/segundo")] }));
      expect(duplicada.mensagem.anexos).toEqual([guardado("workspace/x/entrada/y/primeiro")]);
      const pior = valor(await servico.receberMensagem(c.ws, c.canalId, eventoDeAudio(), { anexos: [perdido] }));
      expect(pior.mensagem.anexos).toEqual([guardado("workspace/x/entrada/y/primeiro")]);
      expect(await anexosGravados(c.ws)).toEqual([guardado("workspace/x/entrada/y/primeiro")]);
    });
  });
  /** Põe a Conversa no estado de partida de um caso: situação, há quantas horas foi resolvida, lixeira, adiamento. */
  async function prepararConversa(
    ws: string,
    conversaId: string,
    estado: { situacao: "aberta" | "pendente" | "resolvida"; resolvidaHaHoras?: number; naLixeira?: boolean; adiada?: boolean },
  ) {
    await pool().query(
      `update plataforma.conversas
          set situacao = $3,
              resolvida_em = case when $4::numeric is null then null else now() - ($4::numeric * interval '1 hour') end,
              adiada_ate = case when $5::boolean then now() + interval '1 day' else null end,
              estado = case when $6::boolean then 'na_lixeira' else 'ativo' end,
              na_lixeira_em = case when $6::boolean then now() else null end
        where workspace_id = $1 and id = $2`,
      [ws, conversaId, estado.situacao, estado.resolvidaHaHoras ?? null, estado.adiada ?? false, estado.naLixeira ?? false],
    );
  }

  const lerConversa = async (ws: string, id: string) =>
    (
      await pool().query<{ situacao: string; reaberturas: number; adiada_ate: Date | null; estado: string }>(
        "select situacao, reaberturas, adiada_ate, estado from plataforma.conversas where workspace_id = $1 and id = $2",
        [ws, id],
      )
    ).rows[0]!;

  it("a Conversa aberta do par é reaproveitada: mesma Conversa, nenhuma reabertura", async () => {
    const c = await espaco("aberta");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b).toMatchObject({ conversaNova: false, conversaReaberta: false });
    expect(b.conversa.id).toBe(a.conversa.id);
    expect((await lerConversa(c.ws, a.conversa.id)).reaberturas).toBe(0);
  });

  it("a Conversa pendente com Adiamento volta a aberta, sem Adiamento e sem contar reabertura", async () => {
    const c = await espaco("pendente");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "pendente", adiada: true });

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b.conversa.id).toBe(a.conversa.id);
    expect(b).toMatchObject({ conversaNova: false, conversaReaberta: false });
    expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "aberta", adiada_ate: null, reaberturas: 0 });
  });

  it("a Conversa resolvida há 10 h (janela de 72 h) é reaberta: mesma Conversa, reaberturas soma 1", async () => {
    const c = await espaco("reabre");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 10 });

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b).toMatchObject({ conversaNova: false, conversaReaberta: true });
    expect(b.conversa.id).toBe(a.conversa.id);
    expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "aberta", reaberturas: 1 });
    expect(await contar(c.ws, "conversas")).toBe(1);
  });

  it("a Conversa resolvida há 80 h passou da janela: abre outra e a antiga continua resolvida", async () => {
    const c = await espaco("janela80");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 80 });

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b).toMatchObject({ conversaNova: true, conversaReaberta: false, contatoNovo: false });
    expect(b.conversa.id).not.toBe(a.conversa.id);
    expect(b.contatoId).toBe(a.contatoId);
    expect((await lerConversa(c.ws, a.conversa.id)).situacao).toBe("resolvida");
  });

  it("a janela do Espaço vem da linha inbox: 1 h e resolvida há 2 h abre outra", async () => {
    const c = await espaco("inbox");
    await pool().query(
      "insert into plataforma.registros (workspace_id, colecao, id, dados) values ($1, 'inbox', 'inbox_teste', $2::jsonb)",
      [c.ws, JSON.stringify({ id: "inbox_teste", reopenWindowHours: 1 })],
    );
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 2 });

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b.conversaNova).toBe(true);
    expect(b.conversa.id).not.toBe(a.conversa.id);
  });

  it("a janela do Espaço de 1 h reabre a resolvida há 30 minutos (o lado de dentro do limite)", async () => {
    const c = await espaco("inbox30");
    await pool().query(
      "insert into plataforma.registros (workspace_id, colecao, id, dados) values ($1, 'inbox', 'inbox_teste', $2::jsonb)",
      [c.ws, JSON.stringify({ id: "inbox_teste", reopenWindowHours: 1 })],
    );
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 0.5 });

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b).toMatchObject({ conversaNova: false, conversaReaberta: true });
    expect(b.conversa.id).toBe(a.conversa.id);
  });

  it("a Conversa resolvida que está na lixeira não é reaberta: abre outra e a da lixeira fica", async () => {
    const c = await espaco("lixeira");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 1, naLixeira: true });

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b.conversaNova).toBe(true);
    expect(b.conversa.id).not.toBe(a.conversa.id);
    expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "resolvida", estado: "na_lixeira" });
  });

  it.each(["arquivado", "na_lixeira"] as const)("o Contato %s que recebe Mensagem volta a ativo na mesma transação (RN-CON-13)", async (estado) => {
    const c = await espaco(`rn13${estado}`);
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await pool().query("update plataforma.contatos set estado = $3 where workspace_id = $1 and id = $2", [c.ws, a.contatoId, estado]);

    const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(b.contatoNovo).toBe(false);
    expect(b.contatoId).toBe(a.contatoId);
    const contato = (await pool().query<{ estado: string }>("select estado from plataforma.contatos where workspace_id = $1 and id = $2", [c.ws, a.contatoId])).rows[0]!;
    expect(contato.estado).toBe("ativo");
    expect(await contar(c.ws, "mensagens")).toBe(2);
  });

  describe("a Mensagem digitada no celular do Canal (4.4.2)", () => {
    const doCelular = (extras: Partial<RecebidaDoProvedor> = {}) =>
      evento({ idExterno: "cel-1", conteudo: "respondi pelo celular", remetente: { tipo: "whatsapp", valor: WHATSAPP_DA_ANA }, digitadaNoAparelho: true, ...extras });

    it("para um número sem Contato: abre Contato (com o número por nome), Conversa e uma Mensagem `enviada` pelo Canal", async () => {
      const c = await espaco("cel-novo");
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular()));
      expect(r).toMatchObject({ contatoNovo: true, conversaNova: true, conversaReaberta: false, repetida: false });
      expect(r.mensagem).toMatchObject({
        direcao: "enviada",
        ator: { tipo: "integration", id: c.canalId },
        statusEntrega: "enviada",
        conteudo: "respondi pelo celular",
        idExterno: "cel-1",
        remetenteExterno: null,
        identificadorId: null,
      });
      expect(r.conversa.titulo).toBe(WHATSAPP_DA_ANA);
      expect(await contar(c.ws, "mensagens")).toBe(1);
    });

    it("na Conversa aberta do par: entra no mesmo fio, depois da recebida, sem mexer no Contato nem na Conversa", async () => {
      const c = await espaco("cel-aberta");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular({ criadoEm: new Date(Date.now() + 1_000).toISOString() })));
      expect(b).toMatchObject({ contatoNovo: false, conversaNova: false, conversaReaberta: false });
      expect(b.conversa.id).toBe(a.conversa.id);
      expect(b.contatoId).toBe(a.contatoId);
      const contato = (await pool().query<{ nome: string }>("select nome from plataforma.contatos where workspace_id = $1 and id = $2", [c.ws, a.contatoId])).rows[0]!;
      expect(contato.nome).toBe("Ana");
      expect((await lerConversa(c.ws, a.conversa.id)).reaberturas).toBe(0);
      const fio = (await pool().query<{ direcao: string }>("select direcao from plataforma.mensagens where workspace_id = $1 and conversa_id = $2 order by criado_em, seq", [c.ws, a.conversa.id])).rows;
      expect(fio.map((m) => m.direcao)).toEqual(["recebida", "enviada"]);
    });

    it("a Conversa resolvida dentro da janela NÃO é reaberta: a Mensagem entra nela e ela continua resolvida", async () => {
      const c = await espaco("cel-resolvida");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 10 });
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular()));
      expect(b).toMatchObject({ conversaNova: false, conversaReaberta: false });
      expect(b.conversa.id).toBe(a.conversa.id);
      expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "resolvida", reaberturas: 0 });
      expect(await contar(c.ws, "conversas")).toBe(1);
    });

    it("a Conversa pendente continua pendente e adiada (responder pelo celular não a acorda)", async () => {
      const c = await espaco("cel-pendente");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "pendente", adiada: true });
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular()));
      expect(b.conversa.id).toBe(a.conversa.id);
      const depois = await lerConversa(c.ws, a.conversa.id);
      expect(depois).toMatchObject({ situacao: "pendente", reaberturas: 0 });
      expect(depois.adiada_ate).not.toBeNull();
    });

    it("a resolvida há 80 h (fora da janela de 72 h) ou na lixeira não recebe: abre outra Conversa e a antiga fica como está", async () => {
      const c = await espaco("cel-fora");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 80 });
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular({ idExterno: "cel-b" })));
      expect(b).toMatchObject({ conversaNova: true, contatoNovo: false });
      expect(b.conversa.id).not.toBe(a.conversa.id);
      expect((await lerConversa(c.ws, a.conversa.id)).situacao).toBe("resolvida");

      await prepararConversa(c.ws, b.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 1, naLixeira: true });
      await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 100 });
      const d = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular({ idExterno: "cel-d" })));
      expect(d.conversaNova).toBe(true);
      expect(await lerConversa(c.ws, b.conversa.id)).toMatchObject({ situacao: "resolvida", estado: "na_lixeira" });
    });

    it.each(["arquivado", "na_lixeira"] as const)("o Contato %s NÃO volta a ativo por uma Mensagem que a pessoa digitou (quem escreveu foi ela, não o Contato)", async (estado) => {
      const c = await espaco(`cel-${estado}`);
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
      await pool().query("update plataforma.contatos set estado = $3 where workspace_id = $1 and id = $2", [c.ws, a.contatoId, estado]);
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular()));
      expect(b.contatoId).toBe(a.contatoId);
      const contato = (await pool().query<{ estado: string }>("select estado from plataforma.contatos where workspace_id = $1 and id = $2", [c.ws, a.contatoId])).rows[0]!;
      expect(contato.estado).toBe(estado);
      expect(await contar(c.ws, "mensagens")).toBe(2);
    });

    it("o mesmo id externo entregue duas vezes grava uma Mensagem só (repetida)", async () => {
      const c = await espaco("cel-repetida");
      valor(await servico.receberMensagem(c.ws, c.canalId, doCelular()));
      const segunda = valor(await servico.receberMensagem(c.ws, c.canalId, doCelular()));
      expect(segunda.repetida).toBe(true);
      expect(await contar(c.ws, "mensagens")).toBe(1);
      expect(await contar(c.ws, "contatos")).toBe(1);
    });

    it("o Contato mesclado continua recusado (409): a Mensagem não cai num Contato que já não existe", async () => {
      const c = await espaco("cel-mesclado");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
      const sobrevivente = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-s", remetente: { tipo: "whatsapp", valor: "+5511955556666", nomeExibido: "Bia" } })));
      await pool().query(
        "update plataforma.contatos set estado = 'mesclado', mesclado_em_id = $3, mesclado_em = now() where workspace_id = $1 and id = $2",
        [c.ws, a.contatoId, sobrevivente.contatoId],
      );
      expect(recusado(await servico.receberMensagem(c.ws, c.canalId, doCelular()))).toMatchObject({ status: 409, codigo: "CONTATO_MESCLADO" });
    });
  });

  describe("a Mensagem que cita outra (4.4.2)", () => {
    it("liga a Mensagem à citada da MESMA Conversa e do mesmo Canal", async () => {
      const c = await espaco("cita");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "alvo" })));
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "resposta", conteudo: "respondendo", emRespostaAIdExterno: "alvo" })));
      expect(b.conversa.id).toBe(a.conversa.id);
      expect(b.mensagem.emRespostaAId).toBe(a.mensagem.id);
    });

    it("a citada que não existe aqui (anterior à plataforma, ou id desconhecido) deixa a Mensagem sem ligação, sem erro", async () => {
      const c = await espaco("cita-falta");
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ emRespostaAIdExterno: "nao-existe" })));
      expect(r.mensagem.emRespostaAId).toBeNull();
    });

    it("a citada de OUTRA Conversa (a anterior já resolvida e fora da janela) não liga: a chave composta recusaria", async () => {
      const c = await espaco("cita-outra");
      const antiga = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "antiga" })));
      await pool().query(
        "update plataforma.conversas set situacao = 'resolvida', resolvida_em = now() - interval '200 hours' where workspace_id = $1 and id = $2",
        [c.ws, antiga.conversa.id],
      );
      const nova = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "nova", emRespostaAIdExterno: "antiga" })));
      expect(nova.conversaNova).toBe(true);
      expect(nova.mensagem.emRespostaAId).toBeNull();
    });

    it("um id externo de OUTRO Canal do mesmo Espaço não é a citada", async () => {
      const c = await espaco("cita-canal");
      const outroCanal = await semearCanal(c.ws, { nome: "Outro", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "+5511977770002", conexao: "conectada", configuradoPor: "mem_dona" });
      valor(await servico.receberMensagem(c.ws, outroCanal, evento({ idExterno: "so-no-outro" })));
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "aqui", emRespostaAIdExterno: "so-no-outro" })));
      expect(r.mensagem.emRespostaAId).toBeNull();
    });
  });

  describe("o nono dígito do celular brasileiro (4.4.3)", () => {
    const COM_NOVE = "+5511987654321";
    const SEM_NOVE = "+551187654321";
    const de = (numero: string, extras: Partial<RecebidaDoProvedor> = {}) =>
      evento({ remetente: { tipo: "whatsapp", valor: numero, nomeExibido: "Ana" }, ...extras });

    /** Um Contato cadastrado à mão (como o de uma ficha), com o Identificador whatsapp na forma dada. */
    async function cadastrar(ws: string, numero: string, nome = "Ana Cadastrada") {
      const contatos = criarRepositorioDeContatosPg(pool());
      const contato = await contatos.inserir(ws, { nome, modoCriacao: "manual", proprietarioId: "mem_dona", criadoPor: "mem_dona" });
      const identificador = await contatos.inserirIdentificador(ws, contato.id, { tipo: "whatsapp", valor: numero, principal: true });
      return { contatoId: contato.id, identificadorId: identificador.id };
    }

    it("a Mensagem que chega SEM o 9 cai no Contato cadastrado COM o 9, sem criar outro", async () => {
      const c = await espaco("nove-sem");
      const ana = await cadastrar(c.ws, COM_NOVE);
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, de(SEM_NOVE)));

      expect(r).toMatchObject({ contatoNovo: false, contatoId: ana.contatoId, conversaNova: true });
      expect(r.mensagem).toMatchObject({ identificadorId: ana.identificadorId, remetenteExterno: SEM_NOVE });
      expect(await contar(c.ws, "contatos")).toBe(1);
    });

    it("a Mensagem que chega COM o 9 cai no Contato cadastrado SEM o 9", async () => {
      const c = await espaco("nove-com");
      const ana = await cadastrar(c.ws, SEM_NOVE);
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, de(COM_NOVE)));

      expect(r).toMatchObject({ contatoNovo: false, contatoId: ana.contatoId });
      expect(r.mensagem).toMatchObject({ identificadorId: ana.identificadorId, remetenteExterno: COM_NOVE });
      expect(await contar(c.ws, "contatos")).toBe(1);
    });

    it("um número novo que chega sem o 9 vira Contato com o Identificador na forma COM o 9, e a Mensagem guarda como chegou", async () => {
      const c = await espaco("nove-novo");
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, de(SEM_NOVE, { remetente: { tipo: "whatsapp", valor: SEM_NOVE } })));

      expect(r.contatoNovo).toBe(true);
      expect(r.mensagem.remetenteExterno).toBe(SEM_NOVE);
      expect(r.conversa.titulo).toBe(COM_NOVE);
      const identificadores = (
        await pool().query<{ valor: string }>("select valor from plataforma.contato_identificadores where workspace_id = $1 and contato_id = $2", [c.ws, r.contatoId])
      ).rows.map((linha) => linha.valor);
      expect(identificadores).toEqual([COM_NOVE]);
    });

    it("as duas formas do mesmo número, uma depois da outra, são um Contato, uma Conversa e duas Mensagens", async () => {
      const c = await espaco("nove-duas");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, de(SEM_NOVE, { idExterno: "a" })));
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, de(COM_NOVE, { idExterno: "b" })));

      expect(b).toMatchObject({ contatoNovo: false, conversaNova: false, contatoId: a.contatoId });
      expect(b.conversa.id).toBe(a.conversa.id);
      expect(await contar(c.ws, "contatos")).toBe(1);
      expect(await contar(c.ws, "mensagens")).toBe(2);
    });

    it("com um Contato para cada forma (duplicata que já existia), a forma que chegou vence", async () => {
      const c = await espaco("nove-dupla");
      const comNove = await cadastrar(c.ws, COM_NOVE, "Com nove");
      const semNove = await cadastrar(c.ws, SEM_NOVE, "Sem nove");

      expect(valor(await servico.receberMensagem(c.ws, c.canalId, de(SEM_NOVE, { idExterno: "x" }))).contatoId).toBe(semNove.contatoId);
      expect(valor(await servico.receberMensagem(c.ws, c.canalId, de(COM_NOVE, { idExterno: "y" }))).contatoId).toBe(comNove.contatoId);
    });

    it("não casa um número parecido: outro DDD, outro final, ou fixo", async () => {
      const c = await espaco("nove-parecido");
      await cadastrar(c.ws, COM_NOVE);
      const outroDdd = valor(await servico.receberMensagem(c.ws, c.canalId, de("+552187654321", { idExterno: "ddd" })));
      const outroFinal = valor(await servico.receberMensagem(c.ws, c.canalId, de("+551187654322", { idExterno: "fim" })));
      const fixo = valor(await servico.receberMensagem(c.ws, c.canalId, de("+551134567890", { idExterno: "fixo" })));

      expect([outroDdd.contatoNovo, outroFinal.contatoNovo, fixo.contatoNovo]).toEqual([true, true, true]);
      expect(await contar(c.ws, "contatos")).toBe(4);
    });

    it("a Mensagem digitada no celular também acha o Contato pela outra forma", async () => {
      const c = await espaco("nove-celular");
      const ana = await cadastrar(c.ws, COM_NOVE);
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, de(SEM_NOVE, { idExterno: "cel", digitadaNoAparelho: true })));

      expect(r).toMatchObject({ contatoNovo: false, contatoId: ana.contatoId });
      expect(r.mensagem.direcao).toBe("enviada");
      expect(await contar(c.ws, "contatos")).toBe(1);
    });

    it("número de outro país não ganha forma nenhuma", async () => {
      const c = await espaco("nove-eua");
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, de("+14155552671")));
      expect(r.conversa.titulo).toBe("Ana");
      const valores = (await pool().query<{ valor: string }>("select valor from plataforma.contato_identificadores where workspace_id = $1", [c.ws])).rows.map((l) => l.valor);
      expect(valores).toEqual(["+14155552671"]);
    });
  });

  it("o Contato mesclado recusa com 409 CONTATO_MESCLADO e não grava Mensagem", async () => {
    const c = await espaco("mesclado");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    const sobrevivente = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-s", remetente: { tipo: "whatsapp", valor: "+5511955556666", nomeExibido: "Bia" } })));
    await pool().query(
      "update plataforma.contatos set estado = 'mesclado', mesclado_em_id = $3, mesclado_em = now() where workspace_id = $1 and id = $2",
      [c.ws, a.contatoId, sobrevivente.contatoId],
    );

    const r = recusado(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" })));
    expect(r).toMatchObject({ status: 409, codigo: "CONTATO_MESCLADO" });
    expect(await contar(c.ws, "mensagens")).toBe(2);
  });

  it("dois recebimentos simultâneos do mesmo número novo terminam com um Contato, uma Conversa e duas Mensagens (Pitfall 11)", async () => {
    const c = await espaco("corrida");
    const [x, y] = await Promise.all([
      servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-x", conteudo: "primeira" })),
      servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-y", conteudo: "segunda" })),
    ]);
    const a = valor(x);
    const b = valor(y);

    expect(a.contatoId).toBe(b.contatoId);
    expect(a.conversa.id).toBe(b.conversa.id);
    expect([a.contatoNovo, b.contatoNovo].filter(Boolean)).toHaveLength(1);
    expect(await contar(c.ws, "contatos")).toBe(1);
    expect(await contar(c.ws, "conversas")).toBe(1);
    expect(await contar(c.ws, "mensagens")).toBe(2);
  });

  it("dois recebimentos simultâneos do mesmo id externo gravam uma Mensagem só e um deles volta repetida", async () => {
    const c = await espaco("corridamesmoid");
    const [x, y] = await Promise.all([
      servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-igual" })),
      servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-igual" })),
    ]);
    const resultados = [valor(x), valor(y)];

    expect(resultados.filter((r) => r.repetida)).toHaveLength(1);
    expect(await contar(c.ws, "contatos")).toBe(1);
    expect(await contar(c.ws, "conversas")).toBe(1);
    expect(await contar(c.ws, "mensagens")).toBe(1);
  });

  it("dois recebimentos simultâneos de um Contato que já existe, sem Conversa aberta, abrem uma Conversa só", async () => {
    const c = await espaco("corridaconversa");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 200 });

    const [x, y] = await Promise.all([
      servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-x" })),
      servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-y" })),
    ]);
    expect(valor(x).conversa.id).toBe(valor(y).conversa.id);
    expect(await contar(c.ws, "contatos")).toBe(1);
    expect(await contar(c.ws, "conversas")).toBe(2);
    expect(await contar(c.ws, "mensagens")).toBe(3);
  });

  /** Espera até uma consulta estar bloqueada esperando um lock (a corrida foi montada de verdade). */
  async function esperarBloqueio() {
    for (let i = 0; i < 60; i += 1) {
      const { rows } = await pool().query("select 1 from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()");
      if (rows.length > 0) return;
      await new Promise((resolver) => setTimeout(resolver, 50));
    }
    throw new Error("a corrida não bloqueou: o recebimento não chegou ao INSERT");
  }

  it("perder a corrida do Identificador (23505 em contato_identificadores_unico) refaz a transação e cai no Contato que ganhou", async () => {
    const c = await espaco("retryident");
    const rival = await pool().connect();
    try {
      await rival.query("begin");
      const { rows } = await rival.query<{ id: string }>(
        `insert into plataforma.contatos (workspace_id, nome, modo_criacao, proprietario_id, criado_por)
         values ($1, 'Rival', 'automatico_mensagem', 'mem_dona', 'mem_dona') returning id`,
        [c.ws],
      );
      const rivalId = rows[0]!.id;
      await rival.query("insert into plataforma.contato_identificadores (workspace_id, contato_id, tipo, valor, principal) values ($1, $2, 'whatsapp', $3, true)", [
        c.ws,
        rivalId,
        WHATSAPP_DA_ANA,
      ]);

      const pendente = servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-r" }));
      await esperarBloqueio();
      await rival.query("commit");

      const r = valor(await pendente);
      expect(r).toMatchObject({ contatoNovo: false, conversaNova: true, repetida: false });
      expect(r.contatoId).toBe(rivalId);
      expect(await contar(c.ws, "contatos")).toBe(1);
      expect(await contar(c.ws, "mensagens")).toBe(1);
    } finally {
      rival.release();
    }
  });

  // A FK da Conversa nova pega `for key share` no Contato, e o `for update` do recebimento espera por ela:
  // a corrida da Conversa se resolve ali, sem chegar ao 23505 de conversas_nao_resolvida_uq (que fica de rede).
  it("uma Conversa aberta por outra transação no meio do recebimento é usada, não duplicada", async () => {
    const c = await espaco("retryconversa");
    const a = valor(await servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-a" })));
    await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 200 });

    const rival = await pool().connect();
    try {
      await rival.query("begin");
      const { rows } = await rival.query<{ id: string }>(
        `insert into plataforma.conversas (workspace_id, canal_id, contato_id, titulo, criado_por_tipo, criado_por_id)
         values ($1, $2, $3, 'Rival', 'integration', $2) returning id`,
        [c.ws, c.canalId, a.contatoId],
      );
      const rivalId = rows[0]!.id;

      const pendente = servico.receberMensagem(c.ws, c.canalId, evento({ idExterno: "ext-b" }));
      await esperarBloqueio();
      await rival.query("commit");

      const r = valor(await pendente);
      expect(r).toMatchObject({ conversaNova: false, contatoNovo: false });
      expect(r.conversa.id).toBe(rivalId);
      expect(await contar(c.ws, "conversas")).toBe(2);
    } finally {
      rival.release();
    }
  });
  // ---------------------------------------------------------------------------------------------------------------------
  // 17-06 (EML-04, D-17-12, D-17-14, D-17-15): o e-mail acha a Conversa pelo fio, não pelo assunto.
  // ---------------------------------------------------------------------------------------------------------------------
  describe("e-mail: o fio decide a Conversa", () => {
    const CLIENTE = "cliente@empresa.com";

    /** Um Espaço com um Canal de e-mail conectado (Fila e Proprietário padrão como o do WhatsApp). */
    async function espacoDeEmail(rotulo: string) {
      const ws = novoEspacoDeTeste(rotulo);
      espacos.push(ws);
      await semearMembro(ws, { id: "mem_dona", base: "membro", state: "ativo" });
      const canalId = await semearCanal(ws, {
        nome: "Atendimento",
        tipo: "email",
        provedor: "email-imap-smtp",
        identificadorExterno: "atendimento@nossa.com",
        conexao: "conectada",
        configuradoPor: "mem_dona",
      });
      await pool().query(
        "update plataforma.canais set fila_padrao_id = 'fila_vendas', proprietario_padrao_id = 'mem_dona' where workspace_id = $1 and id = $2",
        [ws, canalId],
      );
      return { ws, canalId };
    }

    function email(extras: Partial<RecebidaDoProvedor> = {}): RecebidaDoProvedor {
      return {
        idExterno: "a@x",
        criadoEm: new Date().toISOString(),
        remetente: { tipo: "email", valor: CLIENTE, nomeExibido: "Cliente" },
        conteudo: "Preciso de um orçamento",
        assunto: "Orçamento",
        cargaBruta: { raw: "..." },
        ...extras,
      };
    }

    /** Grava a Mensagem enviada pelo CRM (Message-ID gerado por nós) na Conversa, como o envio da 17-09 deixa. */
    async function gravarEnviada(ws: string, canalId: string, conversaId: string, idExterno: string): Promise<string> {
      const { rows } = await pool().query<{ id: string }>(
        `insert into plataforma.mensagens
           (workspace_id, conversa_id, canal_id, direcao, ator_tipo, ator_id, conteudo, status_entrega, status_entrega_em, id_externo)
         values ($1, $2, $3, 'enviada', 'member', 'mem_dona', 'Segue o orçamento', 'enviada', now(), $4)
         returning id`,
        [ws, conversaId, canalId, idExterno],
      );
      return rows[0]!.id;
    }

    it("a resposta ao e-mail que o CRM enviou entra na Conversa dele, ligada a ele por em_resposta_a_id", async () => {
      const c = await espacoDeEmail("fio-in-reply-to");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email()));
      const b = await gravarEnviada(c.ws, c.canalId, a.conversa.id, "n1.b@nossa.com");

      const r = valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "c@x", conteudo: "Fechado", emRespostaAIdExterno: "n1.b@nossa.com" })));

      expect(r).toMatchObject({ conversaNova: false, conversaReaberta: false, contatoNovo: false, repetida: false });
      expect(r.conversa.id).toBe(a.conversa.id);
      expect(r.mensagem.emRespostaAId).toBe(b);
      expect(await contar(c.ws, "conversas")).toBe(1);
    });

    it("a Conversa resolvida fora da janela do par reabre pelo fio (References), apontando para a Mensagem achada", async () => {
      const c = await espacoDeEmail("fio-references");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email()));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 500 });

      const r = valor(
        await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "d@x", conteudo: "Mais uma dúvida", emRespostaAIdExterno: "desconhecido@x", referencias: ["a@x"] })),
      );

      expect(r).toMatchObject({ conversaNova: false, conversaReaberta: true });
      expect(r.conversa.id).toBe(a.conversa.id);
      expect(r.mensagem.emRespostaAId).toBe(a.mensagem.id);
      expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "aberta", reaberturas: 1 });
      expect(await contar(c.ws, "conversas")).toBe(1);
    });

    it("a Conversa pendente volta a aberta pelo fio, sem Adiamento e sem contar reabertura", async () => {
      const c = await espacoDeEmail("fio-pendente");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email()));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "pendente", adiada: true });

      const r = valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "e@x", emRespostaAIdExterno: "a@x" })));

      expect(r).toMatchObject({ conversaNova: false, conversaReaberta: false });
      expect(r.conversa.id).toBe(a.conversa.id);
      expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "aberta", adiada_ate: null, reaberturas: 0 });
    });

    it("grava as cópias (enderecos_adicionais) e o corpo HTML da recebida, e obter devolve corpoHtml", async () => {
      const c = await espacoDeEmail("html-e-copias");
      const r = valor(
        await servico.receberMensagem(
          c.ws,
          c.canalId,
          email({
            enderecosAdicionais: [
              { tipo: "para", endereco: "atendimento@nossa.com" },
              { tipo: "copia", endereco: "chefe@empresa.com", nomeExibido: "Chefe" },
            ],
            corpoHtml: { objectKey: `workspace/${c.ws}/entrada/abc/corpo.html`, tamanhoBytes: 1234 },
          }),
        ),
      );

      const linha = (
        await pool().query<{ enderecos_adicionais: unknown; corpo_html: unknown }>(
          "select enderecos_adicionais, corpo_html from plataforma.mensagens where workspace_id = $1 and id = $2",
          [c.ws, r.mensagem.id],
        )
      ).rows[0]!;
      expect(linha.enderecos_adicionais).toEqual([
        { tipo: "para", endereco: "atendimento@nossa.com" },
        { tipo: "copia", endereco: "chefe@empresa.com", nomeExibido: "Chefe" },
      ]);
      expect(linha.corpo_html).toEqual({ objectKey: `workspace/${c.ws}/entrada/abc/corpo.html`, tamanhoBytes: 1234 });
      expect(r.mensagem.corpoHtml).toEqual({ objectKey: `workspace/${c.ws}/entrada/abc/corpo.html`, tamanhoBytes: 1234 });
      expect(r.mensagem.enderecosAdicionais).toHaveLength(2);

      const lida = await criarRepositorioDeMensagensPg(pool()).obter(c.ws, r.mensagem.id);
      expect(lida?.corpoHtml).toEqual({ objectKey: `workspace/${c.ws}/entrada/abc/corpo.html`, tamanhoBytes: 1234 });
    });

    it("sem texto e sem anexo, aceita a recebida que tem assunto ou HTML; sem nenhum dos quatro, recusa com 400", async () => {
      const c = await espacoDeEmail("so-assunto");
      const soAssunto = valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "s1@x", conteudo: "", assunto: "Só o assunto" })));
      expect(soAssunto.mensagem.assunto).toBe("Só o assunto");
      // `mensagens_conteudo_ck` exige texto ou anexo: o assunto ocupa o lugar do texto.
      expect(soAssunto.mensagem.conteudo).toBe("Só o assunto");

      const soHtml = valor(
        await servico.receberMensagem(
          c.ws,
          c.canalId,
          email({ idExterno: "s2@x", conteudo: undefined as unknown as string, assunto: undefined as unknown as string, corpoHtml: { objectKey: `workspace/${c.ws}/entrada/h/corpo.html`, tamanhoBytes: 10 } }),
        ),
      );
      expect(soHtml.mensagem.conteudo).toBe("(sem texto)");
      expect(soHtml.mensagem.corpoHtml).not.toBeNull();

      const nada = recusado(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "s3@x", conteudo: "  ", assunto: "   " })));
      expect(nada).toMatchObject({ status: 400, codigo: "VALOR_INVALIDO" });
    });

    it("a resposta de um colega no mesmo fio entra na Conversa do cliente, com o remetente verdadeiro, sem trocar o Contato (D-17-15)", async () => {
      const c = await espacoDeEmail("fio-colega");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email()));
      const enviada = await gravarEnviada(c.ws, c.canalId, a.conversa.id, "n1.resp@nossa.com");

      const r = valor(
        await servico.receberMensagem(
          c.ws,
          c.canalId,
          email({
            idExterno: "colega1@x",
            remetente: { tipo: "email", valor: "Colega@Empresa.com", nomeExibido: "Colega" },
            conteudo: "Concordo com o valor",
            emRespostaAIdExterno: "n1.resp@nossa.com",
          }),
        ),
      );

      expect(r).toMatchObject({ contatoNovo: true, conversaNova: false, repetida: false });
      expect(r.conversa.id).toBe(a.conversa.id);
      expect(r.conversa.contatoId).toBe(a.contatoId);
      expect(r.contatoId).toBe(a.contatoId);
      expect(r.mensagem.emRespostaAId).toBe(enviada);
      expect(r.mensagem.remetenteExterno).toBe("Colega@Empresa.com");
      expect(await contar(c.ws, "conversas")).toBe(1);
      expect(await contar(c.ws, "contatos")).toBe(2);

      // O Identificador da Mensagem é o do colega (Contato à parte), não o do cliente.
      const colega = (
        await pool().query<{ contato_id: string; valor: string; id: string }>(
          "select contato_id, valor, id from plataforma.contato_identificadores where workspace_id = $1 and tipo = 'email' and valor = 'colega@empresa.com'",
          [c.ws],
        )
      ).rows[0]!;
      expect(colega.contato_id).not.toBe(a.contatoId);
      expect(r.mensagem.identificadorId).toBe(colega.id);
    });

    it("um In-Reply-To que aponta para Mensagem de OUTRO Canal do mesmo Espaço não acha nada e segue a regra do par", async () => {
      const c = await espacoDeEmail("fio-outro-canal");
      const outroCanal = await semearCanal(c.ws, {
        nome: "Financeiro",
        tipo: "email",
        provedor: "email-imap-smtp",
        identificadorExterno: "financeiro@nossa.com",
        conexao: "conectada",
        configuradoPor: "mem_dona",
      });
      const doOutro = valor(await servico.receberMensagem(c.ws, outroCanal, email({ idExterno: "o1@x", remetente: { tipo: "email", valor: "outro@empresa.com" } })));
      await gravarEnviada(c.ws, outroCanal, doOutro.conversa.id, "n1.alheia@nossa.com");

      const r = valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "forjada@x", emRespostaAIdExterno: "n1.alheia@nossa.com", referencias: ["o1@x"] })));

      expect(r.conversaNova).toBe(true);
      expect(r.conversa.id).not.toBe(doOutro.conversa.id);
      expect(r.conversa.canalId).toBe(c.canalId);
      expect(r.mensagem.emRespostaAId).toBeNull();
    });

    it("a Conversa do fio na lixeira não reabre: a resposta cai na regra do par e abre outra Conversa", async () => {
      const c = await espacoDeEmail("fio-lixeira");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email()));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 1, naLixeira: true });

      const r = valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "l1@x", emRespostaAIdExterno: "a@x" })));

      expect(r).toMatchObject({ conversaNova: true, conversaReaberta: false });
      expect(r.conversa.id).not.toBe(a.conversa.id);
      expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "resolvida", estado: "na_lixeira", reaberturas: 0 });
    });

    it("o assunto \"Re: ...\" sem cabeçalho de fio nunca junta com a Conversa resolvida de outro Contato", async () => {
      const c = await espacoDeEmail("fio-assunto");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email({ assunto: "Orçamento" })));
      await prepararConversa(c.ws, a.conversa.id, { situacao: "resolvida", resolvidaHaHoras: 1 });

      const r = valor(
        await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "re1@x", remetente: { tipo: "email", valor: "outra@empresa.com" }, assunto: "Re: Orçamento" })),
      );

      expect(r).toMatchObject({ conversaNova: true, contatoNovo: true });
      expect(r.conversa.id).not.toBe(a.conversa.id);
      expect(await lerConversa(c.ws, a.conversa.id)).toMatchObject({ situacao: "resolvida", reaberturas: 0 });
    });

    it("o remetente em maiúsculas acha o Contato que já existe (D-17-12) e o Contato novo nasce automatico_mensagem com o nome do cabeçalho", async () => {
      const c = await espacoDeEmail("remetente-caixa");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email({ remetente: { tipo: "email", valor: CLIENTE, nomeExibido: "Cliente Real" } })));
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "b2@x", remetente: { tipo: "email", valor: "Cliente@Empresa.COM" } })));

      expect(b).toMatchObject({ contatoNovo: false, conversaNova: false });
      expect(b.contatoId).toBe(a.contatoId);

      const contato = (
        await pool().query<{ nome: string | null; modo_criacao: string }>("select nome, modo_criacao from plataforma.contatos where workspace_id = $1 and id = $2", [c.ws, a.contatoId])
      ).rows[0]!;
      expect(contato).toEqual({ nome: "Cliente Real", modo_criacao: "automatico_mensagem" });
    });

    it("o Contato arquivado que escreve por e-mail volta a ativo (D-17-12)", async () => {
      const c = await espacoDeEmail("remetente-arquivado");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, email()));
      await pool().query("update plataforma.contatos set estado = 'arquivado' where workspace_id = $1 and id = $2", [c.ws, a.contatoId]);

      valor(await servico.receberMensagem(c.ws, c.canalId, email({ idExterno: "ar@x", remetente: { tipo: "email", valor: "CLIENTE@empresa.com" } })));

      const { rows } = await pool().query<{ estado: string }>("select estado from plataforma.contatos where workspace_id = $1 and id = $2", [c.ws, a.contatoId]);
      expect(rows[0]!.estado).toBe("ativo");
    });
  });

  describe("a Mensagem escrita num grupo (Sessão 6, 6.6.5)", () => {
    const JID = "120363000000000001@g.us";
    const PARTICIPANTE = "+5511987650001";

    /** O Grupo como `plataforma.registros` o guarda (6.6.4): só o que o recebimento lê. */
    async function semearGrupo(ws: string, dados: { readonly id: string; readonly canalId: string; readonly identificadorExterno?: string; readonly lifecycle?: string; readonly nome?: string }) {
      await pool().query("insert into plataforma.registros (workspace_id, colecao, id, dados) values ($1, 'grupos', $2, $3::jsonb)", [
        ws,
        dados.id,
        JSON.stringify({ id: dados.id, nome: dados.nome ?? "Turma de Março", canalId: dados.canalId, identificadorExterno: dados.identificadorExterno ?? JID, lifecycle: dados.lifecycle ?? "ativo" }),
      ]);
    }

    async function espacoComGrupo(rotulo: string, opcoes: { readonly gruposHabilitados?: boolean } = {}) {
      const c = await espaco(rotulo);
      if (opcoes.gruposHabilitados) await pool().query("update plataforma.canais set grupos_habilitados = true where workspace_id = $1 and id = $2", [c.ws, c.canalId]);
      await semearGrupo(c.ws, { id: "grp_turma", canalId: c.canalId });
      return c;
    }

    const noGrupo = (extras: Partial<RecebidaDoProvedor> = {}) =>
      evento({ idExterno: "grp-1", remetente: { tipo: "whatsapp", valor: PARTICIPANTE, nomeExibido: "Bia" }, grupo: { identificadorExterno: JID }, ...extras });

    it("entra na Conversa do Grupo, sem Contato: nenhum Contato nasce e o participante fica em remetente_externo", async () => {
      const c = await espacoComGrupo("grupo-novo");
      const r = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));

      expect(r).toMatchObject({ contatoId: null, contatoNovo: false, conversaNova: true, repetida: false });
      expect(r.conversa).toMatchObject({ grupoId: "grp_turma", contatoId: null, titulo: "Turma de Março", canalId: c.canalId, filaId: "fila_vendas", participantes: [] });
      expect(r.mensagem).toMatchObject({ direcao: "recebida", remetenteExterno: PARTICIPANTE, identificadorId: null, conteudo: "oi" });
      expect(await contar(c.ws, "contatos")).toBe(0);
    });

    it("o Canal que não atende Grupos na Caixa guarda o histórico numa Conversa resolvida, que não reabre", async () => {
      const c = await espacoComGrupo("grupo-sem-caixa");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));
      expect(a.conversa.situacao).toBe("resolvida");

      const b = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo({ idExterno: "grp-2" })));
      expect(b).toMatchObject({ conversaNova: false, conversaReaberta: false });
      expect(b.conversa).toMatchObject({ id: a.conversa.id, situacao: "resolvida" });
      expect(await contar(c.ws, "conversas")).toBe(1);
    });

    it("o Canal que atende Grupos abre a Conversa, e a resolvida reabre com a Mensagem seguinte (sem janela)", async () => {
      const c = await espacoComGrupo("grupo-com-caixa", { gruposHabilitados: true });
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));
      expect(a.conversa.situacao).toBe("aberta");

      await pool().query("update plataforma.conversas set situacao = 'resolvida', resolvida_em = now() - interval '30 days' where workspace_id = $1 and id = $2", [c.ws, a.conversa.id]);
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo({ idExterno: "grp-2" })));
      expect(b).toMatchObject({ conversaNova: false, conversaReaberta: true });
      expect(b.conversa).toMatchObject({ id: a.conversa.id, situacao: "aberta" });
    });

    it("a digitada no celular do Canal entra enviada e não reabre a Conversa resolvida", async () => {
      const c = await espacoComGrupo("grupo-aparelho", { gruposHabilitados: true });
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));
      await pool().query("update plataforma.conversas set situacao = 'resolvida', resolvida_em = now() where workspace_id = $1 and id = $2", [c.ws, a.conversa.id]);

      const b = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo({ idExterno: "grp-cel", digitadaNoAparelho: true, remetente: { tipo: "whatsapp", valor: "+5511977770001" } })));
      expect(b.mensagem).toMatchObject({ direcao: "enviada", statusEntrega: "enviada", remetenteExterno: null });
      expect(b.conversa).toMatchObject({ id: a.conversa.id, situacao: "resolvida" });
    });

    it("o participante que já é Contato liga a Mensagem ao Identificador dele, e o Contato arquivado continua arquivado", async () => {
      const c = await espacoComGrupo("grupo-contato");
      const contatos = criarRepositorioDeContatosPg(pool());
      const contato = await contatos.inserir(c.ws, { nome: "Bia", modoCriacao: "manual", proprietarioId: "mem_dona", criadoPor: "mem_dona" });
      const identificador = await contatos.inserirIdentificador(c.ws, contato.id, { tipo: "whatsapp", valor: PARTICIPANTE, principal: true });
      await pool().query("update plataforma.contatos set estado = 'arquivado' where workspace_id = $1 and id = $2", [c.ws, contato.id]);

      const r = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));
      expect(r.mensagem.identificadorId).toBe(identificador.id);
      expect(r.contatoId).toBeNull();
      const { rows } = await pool().query<{ estado: string }>("select estado from plataforma.contatos where workspace_id = $1 and id = $2", [c.ws, contato.id]);
      expect(rows[0]!.estado).toBe("arquivado");
    });

    it("o grupo que ninguém importou, o da lixeira e o de outro Canal com o mesmo identificador não recebem: GRUPO_NAO_IMPORTADO, nada gravado", async () => {
      const c = await espaco("grupo-fora");
      const outroCanal = await semearCanal(c.ws, { nome: "Outro", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "+5511977770002", conexao: "conectada", configuradoPor: "mem_dona" });
      await semearGrupo(c.ws, { id: "grp_lixeira", canalId: c.canalId, identificadorExterno: "120363000000000009@g.us", lifecycle: "naLixeira" });
      await semearGrupo(c.ws, { id: "grp_do_outro", canalId: outroCanal });

      for (const identificadorExterno of [JID, "120363000000000009@g.us", "120363000000000404@g.us"]) {
        const r = recusado(await servico.receberMensagem(c.ws, c.canalId, noGrupo({ idExterno: `fora-${identificadorExterno}`, grupo: { identificadorExterno } })));
        expect(r).toMatchObject({ status: 404, codigo: "GRUPO_NAO_IMPORTADO" });
      }
      expect(await contar(c.ws, "conversas")).toBe(0);
      expect(await contar(c.ws, "mensagens")).toBe(0);
      expect(await contar(c.ws, "contatos")).toBe(0);
    });

    it("a repetida devolve a mesma Mensagem, sem Contato", async () => {
      const c = await espacoComGrupo("grupo-repetida");
      const a = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));
      const b = valor(await servico.receberMensagem(c.ws, c.canalId, noGrupo()));
      expect(b).toMatchObject({ repetida: true, contatoId: null });
      expect(b.mensagem.id).toBe(a.mensagem.id);
      expect(await contar(c.ws, "mensagens")).toBe(1);
    });

    it("duas primeiras Mensagens ao mesmo tempo terminam numa Conversa só (a corrida em conversas_do_grupo_uq é refeita)", async () => {
      const c = await espacoComGrupo("grupo-corrida", { gruposHabilitados: true });
      const [a, b] = await Promise.all([
        servico.receberMensagem(c.ws, c.canalId, noGrupo({ idExterno: "corrida-a" })),
        servico.receberMensagem(c.ws, c.canalId, noGrupo({ idExterno: "corrida-b" })),
      ]);
      expect(valor(a).conversa.id).toBe(valor(b).conversa.id);
      expect(await contar(c.ws, "conversas")).toBe(1);
      expect(await contar(c.ws, "mensagens")).toBe(2);
    });
  });
});
