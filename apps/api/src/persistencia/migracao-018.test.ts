/**
 * A `018` (Sessão 6, 6.6.5 escolha A e 6.6.6): a Conversa de grupo em `plataforma.conversas`.
 *
 * Provas contra o Postgres LOCAL (`testes/banco-crm.ts`, nunca o do Supabase), cada caso num banco descartável
 * `m018_<8>` com as migrações 001 a 017 aplicadas e registradas — a 018 é executada pelo TEXTO do arquivo, como
 * `migrar()` faz:
 *
 *  (a) a Conversa de grupo antiga vai inteira para `registros_crm_antigo`; a que tem Canal e Grupo vira linha de
 *      `conversas` (id antigo, `grupo_id`, sem Contato) com as Mensagens em `mensagens`; a sem destino fica só na cópia;
 *      e nenhuma linha `conversations` com `groupIdentifier` sobra em `registros` (o "pronto quando" da 6.6.6);
 *  (b) exatamente um de `contato_id` e `grupo_id` existe;
 *  (c) uma Conversa por (Grupo, Canal) fora da lixeira, em qualquer situação; a da lixeira não conta;
 *  (d) rodar o texto duas vezes não falha nem muda dado (idempotência);
 *  (e) pelo `migrar()`: antes dela a 018 está pendente, depois aplicada e nada pendente.
 */

import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { afterAll, expect, it } from "vitest";
import { describeComBanco, poolDoDono } from "../testes/banco-crm";
import { encerrar } from "./conexao";
import { migracoesPendentes, migrar } from "./migrar";

const PASTA_DE_MIGRACOES = fileURLToPath(new URL("../../migracoes", import.meta.url));
const ARQUIVO_018 = "018-conversas-de-grupo.sql";
const TEXTO_018 = readFileSync(join(PASTA_DE_MIGRACOES, ARQUIVO_018), "utf8");

const ate017 = () =>
  readdirSync(PASTA_DE_MIGRACOES)
    .filter((f) => f.endsWith(".sql") && f < ARQUIVO_018)
    .sort();

function urlDoBanco(nome: string): string {
  const migracao = process.env.DATABASE_URL_MIGRACAO?.trim();
  const local = migracao && ["localhost", "127.0.0.1"].includes(new URL(migracao).hostname);
  const url = new URL(local ? migracao : process.env.DATABASE_URL!);
  url.pathname = `/${nome}`;
  return url.toString();
}

interface BancoDescartavel {
  readonly pool: Pool;
  readonly encerrar: () => Promise<void>;
}

/** Um banco novo no estado de produção antes da 018: 001 a 017 aplicadas e registradas em `plataforma.migracoes`. */
async function bancoAte017(): Promise<BancoDescartavel> {
  const nome = `m018_${randomUUID().slice(0, 8)}`;
  await poolDoDono().query(`create database ${nome}`);
  const pool = new Pool({ connectionString: urlDoBanco(nome), max: 2 });
  await pool.query("create schema if not exists plataforma");
  await pool.query("create table plataforma.migracoes (nome text primary key, aplicada_em timestamptz not null default now())");
  for (const arquivo of ate017()) {
    await pool.query(readFileSync(join(PASTA_DE_MIGRACOES, arquivo), "utf8"));
    await pool.query("insert into plataforma.migracoes (nome) values ($1)", [arquivo]);
  }
  return {
    pool,
    encerrar: async () => {
      await pool.end();
      await poolDoDono().query(`drop database if exists ${nome} with (force)`);
    },
  };
}

const WS = "ws_m018";
const JID_TURMA = "120363000000000001@g.us";
const JID_SEM_GRUPO = "120363000000000002@g.us";

async function recusa(consulta: Promise<unknown>): Promise<{ code?: string; constraint?: string }> {
  try {
    await consulta;
  } catch (erro) {
    return erro as { code?: string; constraint?: string };
  }
  throw new Error("esperava a recusa do banco, mas a consulta passou");
}

async function semearCanal(pool: Pool, identificador = "+5511933370001"): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `insert into plataforma.canais (workspace_id, nome, tipo, provedor, identificador_externo, configurado_por, criado_por)
     values ($1, $2, 'whatsapp', 'whatsapp-nao-oficial', $3, 'mem_a', 'mem_a')
     returning id`,
    [WS, `WhatsApp ${identificador}`, identificador],
  );
  return r.rows[0]!.id;
}

function registro(pool: Pool, colecao: string, id: string, dados: unknown) {
  return pool.query("insert into plataforma.registros (workspace_id, colecao, id, dados) values ($1, $2, $3, $4::jsonb)", [WS, colecao, id, JSON.stringify(dados)]);
}

/** O Grupo como `plataforma.registros` o guarda: só o que a 018 lê. */
const grupo = (id: string, canalId: string, identificadorExterno: string, extra: Record<string, unknown> = {}) => ({
  id,
  nome: "Turma de verão",
  canalId,
  identificadorExterno,
  lifecycle: "ativo",
  ...extra,
});

/** A Conversa de grupo do modelo antigo, com Mensagens. */
const conversaAntiga = (id: string, canalId: string, identificadorExterno: string, extra: Record<string, unknown> = {}) => ({
  id,
  workspaceId: WS,
  createdBy: { kind: "member", id: "mem_a" },
  createdAt: "2026-10-01T10:00:00.000Z",
  lifecycle: "ativo",
  channelId: canalId,
  state: "aberta",
  queueId: "fila_com",
  assignee: { kind: "member", id: "mem_b" },
  title: "Turma de verão",
  titleEdited: false,
  drafts: [{ id: "rascunho" }],
  starredBy: ["mem_a"],
  tagIds: [],
  fieldValues: [],
  groupIdentifier: { externalId: identificadorExterno, name: "Turma de verão" },
  participants: [],
  reopenCount: 0,
  messages: [
    { id: `${id}_m1`, conversationId: id, direction: "enviada", actor: { kind: "member", id: "mem_a" }, content: "Bem-vindos!", attachments: [], deliveryStatus: "entregue", internalReads: [], reactions: [], externalEdits: [], createdAt: "2026-10-01T10:00:00.000Z" },
    { id: `${id}_m2`, conversationId: id, direction: "recebida", actor: { kind: "integration", id: canalId }, content: "Obrigado!", attachments: [], externalId: `${id}_ext`, internalReads: [], reactions: [], externalEdits: [], createdAt: "2026-10-01T10:05:00.000Z" },
    { id: `${id}_m3`, conversationId: id, direction: "recebida", actor: { kind: "integration", id: canalId }, content: "", attachments: [{ nome: "foto.jpg" }], internalReads: [], reactions: [], externalEdits: [], createdAt: "2026-10-01T10:06:00.000Z" },
    { id: `${id}_m4`, conversationId: id, direction: "enviada", actor: { kind: "member", id: "mem_a" }, content: "Sem status", attachments: [], internalReads: [], reactions: [], externalEdits: [], createdAt: "2026-10-01T10:07:00.000Z" },
  ],
  ...extra,
});

/** Uma Conversa com Contato mínima, para provar as regras de `contato_id` e `grupo_id`. */
async function semearContato(pool: Pool): Promise<string> {
  const r = await pool.query<{ id: string }>(
    `insert into plataforma.contatos (workspace_id, nome, modo_criacao, proprietario_id, criado_por)
     values ($1, 'Ana', 'manual', 'mem_a', 'mem_a') returning id`,
    [WS],
  );
  return r.rows[0]!.id;
}

function inserirConversa(pool: Pool, campos: { canalId: string; contatoId?: string | null; grupoId?: string | null; situacao?: string; estado?: string }) {
  const naLixeira = campos.estado === "na_lixeira";
  return pool.query(
    `insert into plataforma.conversas (workspace_id, canal_id, contato_id, grupo_id, titulo, situacao, estado, na_lixeira_em, criado_por_tipo, criado_por_id)
     values ($1, $2, $3, $4, 'Conversa', $5, $6, $7, 'member', 'mem_a')`,
    [WS, campos.canalId, campos.contatoId ?? null, campos.grupoId ?? null, campos.situacao ?? (naLixeira ? "resolvida" : "aberta"), campos.estado ?? "ativo", naLixeira ? new Date().toISOString() : null],
  );
}

describeComBanco("018 — a Conversa de grupo nas tabelas (Sessão 6, 6.6.5 e 6.6.6)", () => {
  afterAll(async () => {
    await encerrar();
  });

  it("(a) copia a Conversa de grupo antiga para a cópia de segurança e para conversas/mensagens, e a tira de registros", async () => {
    const banco = await bancoAte017();
    try {
      const { pool } = banco;
      const canalId = await semearCanal(pool);
      await registro(pool, "grupos", "grp_turma", grupo("grp_turma", canalId, JID_TURMA));
      await registro(pool, "conversations", "cnv_turma", conversaAntiga("cnv_turma", canalId, JID_TURMA));
      // Sem Grupo vivo com este identificador: fica só na cópia.
      await registro(pool, "conversations", "cnv_sem_grupo", conversaAntiga("cnv_sem_grupo", canalId, JID_SEM_GRUPO));
      // Canal que não existe mais na tabela: fica só na cópia.
      await registro(pool, "conversations", "cnv_sem_canal", conversaAntiga("cnv_sem_canal", "chn_que_sumiu", JID_TURMA));
      // A Conversa 1:1 que Flow abriu continua em registros: a 018 só mexe na de grupo.
      await registro(pool, "conversations", "cnv_flow", { id: "cnv_flow", channelId: canalId, contactId: "cnt_1", lifecycle: "ativo", messages: [] });

      await pool.query(TEXTO_018);

      const copia = await pool.query<{ id: string }>("select id from plataforma.registros_crm_antigo where workspace_id = $1 and colecao = 'conversations' order by id", [WS]);
      expect(copia.rows.map((r) => r.id)).toEqual(["cnv_sem_canal", "cnv_sem_grupo", "cnv_turma"]);

      const conversas = await pool.query<{ id: string; contato_id: string | null; grupo_id: string | null; situacao: string; estado: string; fila_id: string | null; atribuido_tipo: string | null; atribuido_id: string | null; titulo: string }>(
        "select id, contato_id, grupo_id, situacao, estado, fila_id, atribuido_tipo, atribuido_id, titulo from plataforma.conversas where workspace_id = $1",
        [WS],
      );
      expect(conversas.rows).toEqual([
        { id: "cnv_turma", contato_id: null, grupo_id: "grp_turma", situacao: "aberta", estado: "ativo", fila_id: "fila_com", atribuido_tipo: "membro", atribuido_id: "mem_b", titulo: "Turma de verão" },
      ]);

      const mensagens = await pool.query<{ id: string; direcao: string; conteudo: string; id_externo: string | null; status_entrega: string | null; ator_tipo: string }>(
        "select id, direcao, conteudo, id_externo, status_entrega, ator_tipo from plataforma.mensagens where workspace_id = $1 order by criado_em",
        [WS],
      );
      expect(mensagens.rows).toEqual([
        { id: "cnv_turma_m1", direcao: "enviada", conteudo: "Bem-vindos!", id_externo: null, status_entrega: "entregue", ator_tipo: "member" },
        { id: "cnv_turma_m2", direcao: "recebida", conteudo: "Obrigado!", id_externo: "cnv_turma_ext", status_entrega: null, ator_tipo: "integration" },
        { id: "cnv_turma_m3", direcao: "recebida", conteudo: "(sem texto)", id_externo: "antigo-cnv_turma_m3", status_entrega: null, ator_tipo: "integration" },
        { id: "cnv_turma_m4", direcao: "enviada", conteudo: "Sem status", id_externo: null, status_entrega: "enviada", ator_tipo: "member" },
      ]);

      // O "pronto quando" da 6.6.6: zero linhas `conversations` com `groupIdentifier` em registros.
      const sobra = await pool.query<{ total: number }>("select count(*)::int as total from plataforma.registros where colecao = 'conversations' and dados ? 'groupIdentifier'");
      expect(sobra.rows[0]?.total).toBe(0);
      const flow = await pool.query<{ id: string }>("select id from plataforma.registros where workspace_id = $1 and colecao = 'conversations'", [WS]);
      expect(flow.rows.map((r) => r.id)).toEqual(["cnv_flow"]);
    } finally {
      await banco.encerrar();
    }
  }, 60_000);

  it("(a) a Conversa de grupo antiga na lixeira chega resolvida, na lixeira e com a data dela", async () => {
    const banco = await bancoAte017();
    try {
      const { pool } = banco;
      const canalId = await semearCanal(pool);
      await registro(pool, "grupos", "grp_turma", grupo("grp_turma", canalId, JID_TURMA));
      await registro(pool, "conversations", "cnv_lixo", conversaAntiga("cnv_lixo", canalId, JID_TURMA, { lifecycle: "naLixeira", state: "aberta", assignee: undefined }));
      await pool.query(TEXTO_018);
      const r = await pool.query<{ situacao: string; estado: string; com_data: boolean; resolvida: boolean }>(
        "select situacao, estado, na_lixeira_em is not null as com_data, resolvida_em is not null as resolvida from plataforma.conversas where workspace_id = $1 and id = 'cnv_lixo'",
        [WS],
      );
      expect(r.rows).toEqual([{ situacao: "resolvida", estado: "na_lixeira", com_data: true, resolvida: true }]);
    } finally {
      await banco.encerrar();
    }
  }, 60_000);

  it("(b) a Conversa tem Contato ou Grupo, nunca os dois e nunca nenhum", async () => {
    const banco = await bancoAte017();
    try {
      const { pool } = banco;
      await pool.query(TEXTO_018);
      const canalId = await semearCanal(pool);
      const contatoId = await semearContato(pool);
      expect((await recusa(inserirConversa(pool, { canalId }))).constraint).toBe("conversas_contato_ou_grupo_ck");
      expect((await recusa(inserirConversa(pool, { canalId, contatoId, grupoId: "grp_1" }))).constraint).toBe("conversas_contato_ou_grupo_ck");
      expect((await recusa(inserirConversa(pool, { canalId, grupoId: "  " }))).constraint).toBe("conversas_grupo_id_ck");
      await inserirConversa(pool, { canalId, contatoId });
      await inserirConversa(pool, { canalId, grupoId: "grp_1" });
    } finally {
      await banco.encerrar();
    }
  }, 60_000);

  it("(c) uma Conversa por (Grupo, Canal) fora da lixeira, em qualquer situação; a da lixeira não conta", async () => {
    const banco = await bancoAte017();
    try {
      const { pool } = banco;
      await pool.query(TEXTO_018);
      const canalId = await semearCanal(pool);
      const outroCanal = await semearCanal(pool, "+5511933370002");
      await inserirConversa(pool, { canalId, grupoId: "grp_1", situacao: "resolvida" });
      const repetida = await recusa(inserirConversa(pool, { canalId, grupoId: "grp_1" }));
      expect(repetida).toMatchObject({ code: "23505", constraint: "conversas_do_grupo_uq" });
      await inserirConversa(pool, { canalId: outroCanal, grupoId: "grp_1" });
      await inserirConversa(pool, { canalId, grupoId: "grp_2", estado: "na_lixeira" });
      await inserirConversa(pool, { canalId, grupoId: "grp_2" });
    } finally {
      await banco.encerrar();
    }
  }, 60_000);

  it("(d) rodar o texto duas vezes não falha nem muda dado", async () => {
    const banco = await bancoAte017();
    try {
      const { pool } = banco;
      const canalId = await semearCanal(pool);
      await registro(pool, "grupos", "grp_turma", grupo("grp_turma", canalId, JID_TURMA));
      await registro(pool, "conversations", "cnv_turma", conversaAntiga("cnv_turma", canalId, JID_TURMA));
      await pool.query(TEXTO_018);
      const contar = async () =>
        (
          await pool.query<{ conversas: number; mensagens: number; copia: number }>(
            `select (select count(*)::int from plataforma.conversas) as conversas,
                    (select count(*)::int from plataforma.mensagens) as mensagens,
                    (select count(*)::int from plataforma.registros_crm_antigo) as copia`,
          )
        ).rows[0];
      const antes = await contar();
      await pool.query(TEXTO_018);
      expect(await contar()).toEqual(antes);
      expect(antes).toEqual({ conversas: 1, mensagens: 4, copia: 1 });
    } finally {
      await banco.encerrar();
    }
  }, 60_000);

  it("(e) pelo migrar(): a 018 está pendente antes, aplicada depois, e depois dela nada pendente", async () => {
    const banco = await bancoAte017();
    try {
      const antes = await migracoesPendentes(banco.pool);
      expect(antes.pendentes[0]).toBe(ARQUIVO_018);
      const aplicadas = await migrar(banco.pool);
      expect(aplicadas.map((a) => a.nome)[0]).toBe(ARQUIVO_018);
      const depois = await migracoesPendentes(banco.pool);
      expect(depois.pendentes).toEqual([]);
      const coluna = await banco.pool.query<{ is_nullable: string }>(
        "select is_nullable from information_schema.columns where table_schema = 'plataforma' and table_name = 'conversas' and column_name = 'contato_id'",
      );
      expect(coluna.rows[0]?.is_nullable).toBe("YES");
    } finally {
      await banco.encerrar();
    }
  }, 60_000);
});
