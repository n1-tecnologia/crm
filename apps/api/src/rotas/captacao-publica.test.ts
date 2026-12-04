/**
 * O endereço público do Link de Captação (Sessão 6, 6.6.3) contra um Postgres LOCAL: o Grupo vem do aviso de grupo com uma
 * Evolution FALSA (o convite é o que o WhatsApp devolveu), e a rota pública grava o Clique e redireciona ao convite. Sem
 * `Authorization`; endereço que não existe e Link desativado respondem a mesma página; o Link sem Grupo aberto grava o
 * Clique "sem destino"; e o limite de taxa por IP vale.
 *
 *   DATABASE_URL=postgres://postgres:x@localhost:55728/postgres \
 *   DATABASE_URL_MIGRACAO=postgres://postgres:x@localhost:55728/postgres npx vitest run src/rotas/captacao-publica.test.ts
 */

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { LinkDeCaptacao } from "@n1/dominio";
import { criarLinkDeCaptacao, editarLinkDeCaptacao } from "@n1/dominio/operations/ferramentas/captacao";
import { editarCaptacaoDoGrupo } from "@n1/dominio/operations/ferramentas/grupos";
import { criarClienteDaEvolution } from "../mensageria/provedores/evolution/cliente";
import { criarObterProvedorDeGrupos } from "../mensageria/provedores/evolution/grupos";
import { encerrar, pool } from "../persistencia/conexao";
import { executar } from "../persistencia/unidade-de-trabalho";
import { guardarCredencial, type ChavesDoCofre } from "../servicos/cofre";
import { criarAvisosDeGrupo } from "../servicos/ferramentas/avisos-do-whatsapp";
import { criarLimiteDeTaxa } from "../servicos/limite-de-taxa";
import { describeComBanco, prepararBancoCrm, semearCanal } from "../testes/banco-crm";
import { appDoEspaco, limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, type EspacoDeVazamento } from "../testes/espaco-de-vazamento";
import { criarServidorFalso } from "../testes/servidor-falso";

const chaves: ChavesDoCofre = { atual: { versao: 1, chave: randomBytes(32) } };
const NUMERO_DO_CANAL = "5511933370001";
const CONVITE = "https://chat.whatsapp.com/ConviteDaCaptacao123";
const ABERTO = "120363555000000001@g.us";
const FECHADO = "120363555000000002@g.us";

describeComBanco("endereço público do Link de Captação (Sessão 6, 6.6.3)", () => {
  let espaco: EspacoDeVazamento;
  let app: FastifyInstance;
  let linkAbertoId: string;
  let linkFechadoId: string;
  let linkDesativadoId: string;

  const abrir = (slug: string, aplicativo: FastifyInstance = app) => aplicativo.inject({ method: "GET", url: `/v1/public/captacao/${slug}` });

  const linkNoBanco = async (id: string): Promise<LinkDeCaptacao> => {
    const { rows } = await pool().query<{ dados: LinkDeCaptacao }>("select dados from plataforma.registros where workspace_id = $1 and colecao = 'linksDeCaptacao' and id = $2", [espaco.workspaceId, id]);
    const link = rows[0]?.dados;
    if (!link) throw new Error("O Link não foi gravado.");
    return link;
  };

  /** Grava pela regra do domínio, como uma rota de Membro gravaria, e devolve o valor. */
  async function gravar<T>(operacao: Parameters<typeof executar<T>>[1]): Promise<T> {
    const r = await executar(espaco.workspaceId, operacao);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  }

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("captacaopublica");
    await semearEspacoDeVazamento(espaco);
    const ws = espaco.workspaceId;
    const admin = espaco.membros.administrador.id;
    const canalId = await semearCanal(ws, { nome: "WhatsApp das turmas", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: `+${NUMERO_DO_CANAL}`, conexao: "conectada" });
    await guardarCredencial(pool(), chaves, { workspaceId: ws, donoTipo: "canal", donoId: canalId, tipo: "whatsapp-nao-oficial", segredo: JSON.stringify({ instancia: "n1-teste-captacao", apikey: "tok" }) });

    // Dois Grupos criados no celular, com o convite que o WhatsApp devolveu.
    const falso = await criarServidorFalso();
    const avisos = criarAvisosDeGrupo({
      pool,
      provedorDoCanal: criarObterProvedorDeGrupos({
        pool,
        configuracao: () => ({ ok: true, configuracao: { url: falso.url, apikeyGlobal: "x", urlPublica: "https://api.n1.teste" } }),
        chaves: () => chaves,
        cliente: (c) => criarClienteDaEvolution({ url: c.url, timeoutMs: 2_000 }),
      }),
    });
    const ids: Record<string, string> = {};
    for (const [grupo, nome] of [
      [ABERTO, "Turma aberta"],
      [FECHADO, "Turma fechada"],
    ] as const) {
      falso.enfileirar({ kind: "ok", status: 200, corpo: { id: grupo, subject: nome, owner: `${NUMERO_DO_CANAL}@s.whatsapp.net`, participants: [{ id: `${NUMERO_DO_CANAL}@s.whatsapp.net`, admin: "superadmin" }] } });
      falso.enfileirar({ kind: "ok", status: 200, corpo: { inviteUrl: CONVITE, inviteCode: "ConviteDaCaptacao123" } });
      expect(await avisos.aplicar({ workspaceId: ws, canalId, identificadorExterno: grupo, aviso: "entrou" })).toBe("grupo:importado");
      const { rows } = await pool().query<{ id: string }>("select id from plataforma.registros where workspace_id = $1 and colecao = 'grupos' and dados->>'identificadorExterno' = $2", [ws, grupo]);
      ids[grupo] = rows[0]!.id;
    }
    await falso.fechar();

    // Só a Turma aberta tem a Captação ligada; a fechada continua como a importação a deixa (inativa).
    await gravar((state) => editarCaptacaoDoGrupo(state, admin, ids[ABERTO]!, { estado: "ativa" }));
    linkAbertoId = (await gravar((state) => criarLinkDeCaptacao(state, admin, { nome: "Turma de verão", slug: "turma-de-verao", gruposElegiveisIds: [ids[ABERTO]!] }))).id;
    linkFechadoId = (await gravar((state) => criarLinkDeCaptacao(state, admin, { nome: "Sem vaga", slug: "sem-vaga", gruposElegiveisIds: [ids[FECHADO]!] }))).id;
    linkDesativadoId = (await gravar((state) => criarLinkDeCaptacao(state, admin, { nome: "Desativado", slug: "desativado", gruposElegiveisIds: [ids[ABERTO]!] }))).id;
    await gravar((state) => editarLinkDeCaptacao(state, admin, linkDesativadoId, { ativo: false }));

    app = appDoEspaco(espaco);
  });

  afterAll(async () => {
    await app?.close();
    await limparEspacoDeVazamento(espaco);
    await encerrar();
  });

  it("sem login, o endereço grava o Clique no Grupo aberto e redireciona (302) ao convite do WhatsApp", async () => {
    const resposta = await abrir("turma-de-verao");
    expect(resposta.statusCode).toBe(302);
    expect(resposta.headers.location).toBe(CONVITE);
    expect(resposta.headers["cache-control"]).toBe("no-store");

    const link = await linkNoBanco(linkAbertoId);
    expect(link.cliques).toHaveLength(1);
    expect(link.cliques[0]?.grupoId).toBeTruthy();
    expect(link.cliques[0]?.semDestino).toBeUndefined();
  });

  it("o Link sem Grupo aberto grava o Clique sem destino e mostra a página de tentar mais tarde", async () => {
    const resposta = await abrir("sem-vaga");
    expect(resposta.statusCode).toBe(404);
    expect(resposta.headers["content-type"]).toContain("text/html");
    expect(resposta.body).toContain("O grupo não está recebendo pessoas agora");
    expect(resposta.headers.location).toBeUndefined();
    const link = await linkNoBanco(linkFechadoId);
    expect(link.cliques.map((c) => c.semDestino)).toEqual([true]);
  });

  it("endereço que não existe, Link desativado e o id do Link no lugar do slug respondem a MESMA página, sem gravar nada", async () => {
    const inexistente = await abrir("nao-existe");
    const desativado = await abrir("desativado");
    const peloId = await abrir(linkAbertoId);
    for (const resposta of [inexistente, desativado, peloId]) {
      expect(resposta.statusCode).toBe(404);
      expect(resposta.body).toBe(inexistente.body);
      expect(resposta.headers.location).toBeUndefined();
    }
    expect(inexistente.body).toContain("Este link não está disponível");
    expect((await linkNoBanco(linkDesativadoId)).cliques).toHaveLength(0);
    expect((await linkNoBanco(linkAbertoId)).cliques).toHaveLength(1);
  });

  it("o limite de taxa por IP: passado o teto, 429 com Retry-After e sem gravar o Clique", async () => {
    const limitado = appDoEspaco(espaco, { captacaoPublica: { limitePorIp: criarLimiteDeTaxa({ janelaMs: 60_000, maximo: 1 }) } });
    try {
      expect((await abrir("turma-de-verao", limitado)).statusCode).toBe(302);
      const segunda = await abrir("turma-de-verao", limitado);
      expect(segunda.statusCode).toBe(429);
      expect(Number(segunda.headers["retry-after"])).toBeGreaterThan(0);
      expect((await linkNoBanco(linkAbertoId)).cliques).toHaveLength(2);
    } finally {
      await limitado.close();
    }
  });
});
