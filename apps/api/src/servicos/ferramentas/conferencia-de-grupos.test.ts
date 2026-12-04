/**
 * A conferência diária dos Grupos (Sessão 6, 6.6.2) contra um Postgres LOCAL e uma Evolution FALSA: só o Grupo não conferido
 * nas últimas 24 h é relido, o mais antigo primeiro; a Evolution que não responde não muda o Grupo nem para a rodada; e duas
 * instâncias nunca conferem juntas.
 *
 *   DATABASE_URL=postgres://postgres:x@localhost:55728/postgres \
 *   DATABASE_URL_MIGRACAO=postgres://postgres:x@localhost:55728/postgres npx vitest run src/servicos/ferramentas/conferencia-de-grupos.test.ts
 */

import { randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import type { Grupo } from "@n1/dominio";
import { criarClienteDaEvolution } from "../../mensageria/provedores/evolution/cliente";
import { criarObterProvedorDeGrupos } from "../../mensageria/provedores/evolution/grupos";
import { encerrar, pool } from "../../persistencia/conexao";
import { describeComBanco, prepararBancoCrm, semearCanal } from "../../testes/banco-crm";
import { limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, type EspacoDeVazamento } from "../../testes/espaco-de-vazamento";
import { criarServidorFalso, type ServidorFalso } from "../../testes/servidor-falso";
import { guardarCredencial, type ChavesDoCofre } from "../cofre";
import { criarAvisosDeGrupo, type AvisosDeGrupo } from "./avisos-do-whatsapp";
import { criarConferenciaDeGrupos, IDADE_PARA_CONFERIR_MS } from "./conferencia-de-grupos";

const chaves: ChavesDoCofre = { atual: { versao: 1, chave: randomBytes(32) } };
const INSTANCIA = "n1-teste-conferencia-grupos";
const NUMERO_DO_CANAL = "5511933360001";
const GRUPO_A = "120363666000000001@g.us";
const GRUPO_B = "120363666000000002@g.us";

const jid = (digitos: string) => `${digitos}@s.whatsapp.net`;
const metadados = (grupo: string, nome: string) => ({
  id: grupo,
  subject: nome,
  desc: "",
  owner: jid(NUMERO_DO_CANAL),
  participants: [{ id: jid(NUMERO_DO_CANAL), admin: "superadmin" }],
});
const CONVITE = { inviteUrl: "https://chat.whatsapp.com/ConviteDaConferencia1", inviteCode: "ConviteDaConferencia1" };

describeComBanco("conferência diária dos Grupos (Sessão 6, 6.6.2)", () => {
  let espaco: EspacoDeVazamento;
  let falso: ServidorFalso;
  let canalId: string;

  const avisos = (): AvisosDeGrupo =>
    criarAvisosDeGrupo({
      pool,
      provedorDoCanal: criarObterProvedorDeGrupos({
        pool,
        configuracao: () => ({ ok: true, configuracao: { url: falso.url, apikeyGlobal: "chave-global-que-a-conferencia-nao-usa", urlPublica: "https://api.n1.teste" } }),
        chaves: () => chaves,
        cliente: (c) => criarClienteDaEvolution({ url: c.url, timeoutMs: 2_000 }),
      }),
    });

  /** A conferência deste Espaço, sem pausa, como se o relógio estivesse `adiante` ms à frente. */
  const conferencia = (adiante = 0) =>
    criarConferenciaDeGrupos({ pool, avisos: avisos(), somenteDoEspaco: espaco.workspaceId, pausaEntreGruposMs: 0, agora: () => new Date(Date.now() + adiante) });

  const nomeNoBanco = async (identificador: string): Promise<string | undefined> => {
    const { rows } = await pool().query<{ dados: Grupo }>(
      "select dados from plataforma.registros where workspace_id = $1 and colecao = 'grupos' and dados->>'identificadorExterno' = $2",
      [espaco.workspaceId, identificador],
    );
    return rows[0]?.dados.nome;
  };

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("conferenciagrupos");
    await semearEspacoDeVazamento(espaco);
    canalId = await semearCanal(espaco.workspaceId, { nome: "WhatsApp das turmas", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: `+${NUMERO_DO_CANAL}`, conexao: "conectada" });
    await guardarCredencial(pool(), chaves, {
      workspaceId: espaco.workspaceId,
      donoTipo: "canal",
      donoId: canalId,
      tipo: "whatsapp-nao-oficial",
      segredo: JSON.stringify({ instancia: INSTANCIA, apikey: "tok-da-conferencia" }),
    });

    // Dois Grupos criados no celular, importados pelo aviso (A primeiro: é o mais antigo).
    falso = await criarServidorFalso();
    for (const [grupo, nome] of [
      [GRUPO_A, "Turma A"],
      [GRUPO_B, "Turma B"],
    ] as const) {
      falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(grupo, nome) });
      falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });
      expect(await avisos().aplicar({ workspaceId: espaco.workspaceId, canalId, identificadorExterno: grupo, aviso: "entrou" })).toBe("grupo:importado");
    }
    await falso.fechar();
  });

  beforeEach(async () => {
    falso = await criarServidorFalso();
  });

  afterEach(async () => {
    await falso.fechar();
  });

  afterAll(async () => {
    await limparEspacoDeVazamento(espaco);
    await encerrar();
  });

  it("o Grupo conferido nas últimas 24 h não é relido: a rodada roda e não chama o WhatsApp", async () => {
    expect(await conferencia().rodarUmaVez()).toEqual({ rodou: true, conferidos: 0, semResposta: 0, naoGravados: 0 });
    expect(falso.recebidas).toHaveLength(0);
  });

  it("passadas 24 h, cada Grupo é relido (o mais antigo primeiro) e espelhado", async () => {
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(GRUPO_A, "Turma A renomeada") });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(GRUPO_B, "Turma B renomeada") });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });

    expect(await conferencia(IDADE_PARA_CONFERIR_MS + 60_000).rodarUmaVez()).toEqual({ rodou: true, conferidos: 2, semResposta: 0, naoGravados: 0 });
    expect(falso.recebidas.filter((r) => r.caminho.startsWith("/group/findGroupInfos/")).map((r) => r.caminho)).toEqual([
      `/group/findGroupInfos/${INSTANCIA}?groupJid=${encodeURIComponent(GRUPO_A)}`,
      `/group/findGroupInfos/${INSTANCIA}?groupJid=${encodeURIComponent(GRUPO_B)}`,
    ]);
    expect(await nomeNoBanco(GRUPO_A)).toBe("Turma A renomeada");
    expect(await nomeNoBanco(GRUPO_B)).toBe("Turma B renomeada");

    // Acabaram de ser conferidos: a rodada seguinte, no relógio de agora, não relê nenhum.
    expect((await conferencia().rodarUmaVez()).conferidos).toBe(0);
  });

  it("a Evolution que não responde a um Grupo não o muda nem para a rodada: o seguinte é conferido", async () => {
    falso.enfileirar({ kind: "ok", status: 500, corpo: { erro: "falhou" } });
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(GRUPO_B, "Turma B de novo") });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });

    expect(await conferencia(IDADE_PARA_CONFERIR_MS + 60_000).rodarUmaVez()).toEqual({ rodou: true, conferidos: 1, semResposta: 1, naoGravados: 0 });
    expect(await nomeNoBanco(GRUPO_A)).toBe("Turma A renomeada");
    expect(await nomeNoBanco(GRUPO_B)).toBe("Turma B de novo");
  });

  it("com a trava nas mãos de outra instância, a rodada não faz nada", async () => {
    const outra = await pool().connect();
    try {
      await outra.query("select pg_advisory_lock(hashtext('n1:conferencia-de-grupos'))");
      expect(await conferencia(IDADE_PARA_CONFERIR_MS + 60_000).rodarUmaVez()).toEqual({ rodou: false, conferidos: 0, semResposta: 0, naoGravados: 0 });
      expect(falso.recebidas).toHaveLength(0);
    } finally {
      await outra.query("select pg_advisory_unlock(hashtext('n1:conferencia-de-grupos'))");
      outra.release();
    }
  });
});
