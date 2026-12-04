/**
 * As rotas de Grupo de `rotas/ferramentas.ts` (Sessão 6, 6.4.1) contra um Postgres LOCAL e uma Evolution FALSA
 * (`testes/servidor-falso.ts`, HTTP de verdade numa porta efêmera): o serviço real de Grupos, o provedor real da
 * Evolution e o cofre real, com a credencial da instância guardada como a conexão do Canal a guarda. Nada fala com uma
 * Evolution de verdade nem com a instância `numeropvmarcos`.
 *
 * O critério da 6.4.1: `POST /ferramentas/grupos` chama `/group/create` e grava o Grupo com o identificador que o
 * WhatsApp devolveu; `POST /operacoes/criarGrupo` responde 404. E as bordas: a regra recusa ANTES de o WhatsApp ser
 * chamado, criar nunca é repetido (500 é ambíguo), a importação relê o grupo e cria o Contato do número desconhecido,
 * remover usa o identificador exato que o grupo mostra (`@lid`), e o 404 da Evolution deixa o Grupo inacessível.
 *
 *   DATABASE_URL=postgres://postgres:x@localhost:55728/postgres \
 *   DATABASE_URL_MIGRACAO=postgres://postgres:x@localhost:55728/postgres npx vitest run src/rotas/ferramentas.test.ts
 */

import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Grupo } from "@n1/dominio";
import { criarClienteDaEvolution } from "../mensageria/provedores/evolution/cliente";
import { criarObterProvedorDeGrupos } from "../mensageria/provedores/evolution/grupos";
import { encerrar, pool } from "../persistencia/conexao";
import { criarRepositorioDeContatosPg } from "../repositorios/crm/contatos";
import { guardarCredencial, type ChavesDoCofre } from "../servicos/cofre";
import { describeComBanco, limparEspaco, novoEspacoDeTeste, prepararBancoCrm, semearCanal } from "../testes/banco-crm";
import { appDoEspaco, limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, TOKENS_DE_VAZAMENTO, type EspacoDeVazamento } from "../testes/espaco-de-vazamento";
import { criarServidorFalso, type RequisicaoRecebida, type ServidorFalso } from "../testes/servidor-falso";

const chaves: ChavesDoCofre = { atual: { versao: 1, chave: randomBytes(32) } };
const INSTANCIA = "n1-teste-grupos";
const TOKEN_DA_INSTANCIA = "tok-da-instancia-de-teste";
const NUMERO_DO_CANAL = "5511933340001";

const NUMEROS = { ana: "5511988890001", bia: "5511988890002", caio: "5511988890003", duda: "5511988890004" } as const;
const DESCONHECIDO = "5511977770001";

const jid = (digitos: string) => `${digitos}@s.whatsapp.net`;
const comGrupo = (rota: string, grupo: string) => `/group/${rota}/${INSTANCIA}?groupJid=${encodeURIComponent(grupo)}`;

interface ParticipanteFalso {
  readonly id: string;
  readonly admin?: "admin" | "superadmin" | null;
  readonly phoneNumber?: string;
}

/** O `groupMetadata` do Baileys como a Evolution 2.4 o devolve. O número do Canal é o dono e superadmin. */
function metadados(grupo: string, nome: string, participantes: readonly ParticipanteFalso[], extra: Record<string, unknown> = {}) {
  return {
    id: grupo,
    subject: nome,
    desc: "",
    owner: jid(NUMERO_DO_CANAL),
    announce: false,
    restrict: true,
    memberAddMode: true,
    joinApprovalMode: false,
    participants: [{ id: jid(NUMERO_DO_CANAL), admin: "superadmin" }, ...participantes.map((p) => ({ admin: null, ...p }))],
    ...extra,
  };
}

describeComBanco("rotas de Grupo (/ferramentas) contra a Evolution falsa (Sessão 6, 6.4.1)", () => {
  let espaco: EspacoDeVazamento;
  let outroEspaco: string;
  let falso: ServidorFalso;
  let app: FastifyInstance;
  let canalId: string;
  let canalSemCredencialId: string;
  let canalDesconectadoId: string;
  let canalOficialId: string;
  let canalDeOutroEspacoId: string;
  const contato: Record<keyof typeof NUMEROS, string> = { ana: "", bia: "", caio: "", duda: "" };

  const token = TOKENS_DE_VAZAMENTO.administrador;
  const pedir = (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: unknown, comToken: string = token) =>
    app.inject({ method, url, headers: { authorization: `Bearer ${comToken}` }, ...(payload === undefined ? {} : { payload: payload as object }) });

  type Corpo = { ok: boolean; error?: string; codigo?: string; dados?: Record<string, unknown> & { value?: Record<string, unknown>; avisos?: string[] } };
  const corpo = (resposta: { json: () => unknown }) => resposta.json() as Corpo;

  /** O que a Evolution falsa recebeu a partir de `desde`. */
  const recebidasDesde = (desde: number): RequisicaoRecebida[] => falso.recebidas.slice(desde);

  const grupoNoBanco = async (grupoId: string): Promise<Grupo> => {
    const { rows } = await pool().query<{ dados: Grupo }>("select dados from plataforma.registros where workspace_id = $1 and colecao = 'grupos' and id = $2", [espaco.workspaceId, grupoId]);
    const grupo = rows[0]?.dados;
    if (!grupo) throw new Error("O Grupo não foi gravado.");
    return grupo;
  };

  const gruposNoBanco = async (): Promise<number> => {
    const { rows } = await pool().query<{ n: string }>("select count(*)::text as n from plataforma.registros where workspace_id = $1 and colecao = 'grupos'", [espaco.workspaceId]);
    return Number(rows[0]?.n ?? 0);
  };

  /** Cria um Grupo pela rota com a Evolution falsa respondendo o caminho feliz (sem administrador a promover). */
  async function criarGrupoPelaRota(grupo: string, nome: string, quem: ReadonlyArray<keyof typeof NUMEROS>): Promise<string> {
    const meta = metadados(
      grupo,
      nome,
      quem.map((q) => ({ id: jid(NUMEROS[q]) })),
    );
    falso.enfileirar({ kind: "ok", status: 201, corpo: meta });
    falso.enfileirar({ kind: "ok", status: 200, corpo: { inviteUrl: "https://chat.whatsapp.com/ConviteInicial123", inviteCode: "ConviteInicial123" } });
    falso.enfileirar({ kind: "ok", status: 200, corpo: meta });
    const resposta = await pedir("POST", "/ferramentas/grupos", { canalId, nome, participantesIniciaisContactIds: quem.map((q) => contato[q]) });
    const c = corpo(resposta);
    expect(resposta.statusCode, c.error).toBe(201);
    return (c.dados?.value as { grupo: Grupo }).grupo.id;
  }

  const participacaoDe = (grupo: Grupo, contactId: string) => grupo.participacoes.find((p) => p.contactId === contactId && p.saidaEm === undefined);

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("ferramentasrotas");
    await semearEspacoDeVazamento(espaco);
    outroEspaco = novoEspacoDeTeste("ferramentasrotasb");
    const ws = espaco.workspaceId;

    canalId = await semearCanal(ws, { nome: "WhatsApp das turmas", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: `+${NUMERO_DO_CANAL}`, conexao: "conectada" });
    await guardarCredencial(pool(), chaves, {
      workspaceId: ws,
      donoTipo: "canal",
      donoId: canalId,
      tipo: "whatsapp-nao-oficial",
      segredo: JSON.stringify({ instancia: INSTANCIA, apikey: TOKEN_DA_INSTANCIA }),
    });
    canalSemCredencialId = await semearCanal(ws, { nome: "WhatsApp sem instância", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "+5511933340002", conexao: "conectada" });
    canalDesconectadoId = await semearCanal(ws, { nome: "WhatsApp parado", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "+5511933340003", conexao: "desconectada" });
    canalOficialId = await semearCanal(ws, { nome: "WhatsApp oficial", tipo: "whatsapp", provedor: "whatsapp-cloud", identificadorExterno: "+5511933340004", conexao: "conectada" });
    canalDeOutroEspacoId = await semearCanal(outroEspaco, { nome: "De outro Espaço", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "+5511933340005", conexao: "conectada" });

    const repo = criarRepositorioDeContatosPg(pool());
    for (const [quem, numero] of Object.entries(NUMEROS) as Array<[keyof typeof NUMEROS, string]>) {
      const c = await repo.inserir(ws, { nome: quem[0]!.toUpperCase() + quem.slice(1), modoCriacao: "manual", proprietarioId: "mem_teste", criadoPor: "mem_teste" });
      await repo.inserirIdentificador(ws, c.id, { tipo: "whatsapp", valor: `+${numero}`, principal: true });
      contato[quem] = c.id;
    }

    app = appDoEspaco(espaco, {
      ferramentas: {
        provedorDoCanal: criarObterProvedorDeGrupos({
          pool,
          // Lido a cada chamada: cada teste tem a sua Evolution falsa.
          configuracao: () => ({ ok: true, configuracao: { url: falso.url, apikeyGlobal: "chave-global-que-os-grupos-nao-usam", urlPublica: "https://api.n1.teste" } }),
          chaves: () => chaves,
          cliente: (c) => criarClienteDaEvolution({ url: c.url, timeoutMs: 2_000 }),
        }),
      },
    });
  });

  beforeEach(async () => {
    falso = await criarServidorFalso();
  });

  afterEach(async () => {
    await falso.fechar();
  });

  afterAll(async () => {
    await app?.close();
    await limparEspacoDeVazamento(espaco);
    await limparEspaco(outroEspaco);
    await encerrar();
  });

  describe("criar (6.4.1)", () => {
    it("POST /ferramentas/grupos chama /group/create com o token da instância, promove, aplica a configuração e grava o Grupo com o identificador do WhatsApp", async () => {
      const grupo = "120363999000000001@g.us";
      const criado = metadados(grupo, "Turma de dezembro", [{ id: jid(NUMEROS.ana) }, { id: jid(NUMEROS.bia) }], { desc: "Avisos da turma", restrict: false });
      falso.enfileirar({ kind: "ok", status: 201, corpo: criado });
      falso.enfileirar({ kind: "ok", status: 201, corpo: { updateParticipants: [{ status: "200", jid: jid(NUMEROS.bia) }] } });
      falso.enfileirar({ kind: "ok", status: 201, corpo: { updateSetting: true } });
      falso.enfileirar({ kind: "ok", status: 200, corpo: { inviteUrl: "https://chat.whatsapp.com/TurmaReal123456", inviteCode: "TurmaReal123456" } });
      falso.enfileirar({
        kind: "ok",
        status: 200,
        corpo: metadados(grupo, "Turma de dezembro", [{ id: jid(NUMEROS.ana) }, { id: jid(NUMEROS.bia), admin: "admin" }], { desc: "Avisos da turma" }),
      });

      const resposta = await pedir("POST", "/ferramentas/grupos", {
        canalId,
        nome: "Turma de dezembro",
        descricao: "Avisos da turma",
        participantesIniciaisContactIds: [contato.ana],
        administradoresContactIds: [contato.bia],
      });
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(201);
      expect(c.dados?.avisos).toEqual([]);
      expect(c.dados?.naoAdicionados).toEqual([]);

      const chamadas = recebidasDesde(0);
      expect(chamadas.map((r) => `${r.metodo} ${r.caminho}`)).toEqual([
        `POST /group/create/${INSTANCIA}`,
        `POST ${comGrupo("updateParticipant", grupo)}`,
        `POST ${comGrupo("updateSetting", grupo)}`,
        `GET ${comGrupo("inviteCode", grupo)}`,
        `GET ${comGrupo("findGroupInfos", grupo)}`,
      ]);
      expect(chamadas[0]!.corpo).toEqual({ subject: "Turma de dezembro", participants: [NUMEROS.ana, NUMEROS.bia], description: "Avisos da turma" });
      expect(chamadas[1]!.corpo).toEqual({ action: "promote", participants: [jid(NUMEROS.bia)] });
      expect(chamadas[2]!.corpo).toEqual({ action: "locked" });
      // A chave da INSTÂNCIA, tirada do cofre; a global nunca sai nos Grupos.
      expect(chamadas.every((r) => r.cabecalhos.apikey === TOKEN_DA_INSTANCIA)).toBe(true);

      const gravado = await grupoNoBanco((c.dados?.value as { grupo: Grupo }).grupo.id);
      expect(gravado.identificadorExterno).toBe(grupo);
      expect(gravado.canalId).toBe(canalId);
      expect(gravado.origemDeCriacao).toBe("criadoPelaPlataforma");
      expect(gravado.sincronizacao).toMatchObject({ estado: "sincronizado", papelDoCanal: "administrador" });
      expect(gravado.linkDeConvite?.endereco).toBe("https://chat.whatsapp.com/TurmaReal123456");
      expect(gravado.configuracoes.somenteAdministradoresEditamDados).toBe(true);
      expect(participacaoDe(gravado, contato.ana)?.papel).toBe("membro");
      expect(participacaoDe(gravado, contato.bia)?.papel).toBe("administrador");
      expect(gravado.participacoes.find((p) => p.canalParticipanteId === canalId)?.papel).toBe("administrador");
    });

    it("quem o WhatsApp não promoveu entra como membro, com o aviso", async () => {
      const grupo = "120363999000000002@g.us";
      const criado = metadados(grupo, "Turma sem promoção", [{ id: jid(NUMEROS.ana) }]);
      falso.enfileirar({ kind: "ok", status: 201, corpo: criado });
      falso.enfileirar({ kind: "ok", status: 201, corpo: { updateParticipants: [{ status: "401", jid: jid(NUMEROS.ana) }] } });
      falso.enfileirar({ kind: "ok", status: 200, corpo: { inviteCode: "SemPromocao12345" } });
      falso.enfileirar({ kind: "ok", status: 200, corpo: criado });

      const resposta = await pedir("POST", "/ferramentas/grupos", { canalId, nome: "Turma sem promoção", administradoresContactIds: [contato.ana] });
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(201);
      expect(c.dados?.avisos).toEqual(["Nem todos os administradores escolhidos foram promovidos no WhatsApp."]);
      const gravado = await grupoNoBanco((c.dados?.value as { grupo: Grupo }).grupo.id);
      expect(participacaoDe(gravado, contato.ana)?.papel).toBe("membro");
      expect(gravado.linkDeConvite?.endereco).toBe("https://chat.whatsapp.com/SemPromocao12345");
    });

    it("POST /operacoes/criarGrupo responde 404: criar só pela rota, que fala com o WhatsApp", async () => {
      const antes = await gruposNoBanco();
      const resposta = await pedir("POST", "/operacoes/criarGrupo", { args: [{ nome: "Pela porta antiga", canalId }] });
      expect(resposta.statusCode).toBe(404);
      expect(await gruposNoBanco()).toBe(antes);
      expect(falso.recebidas).toHaveLength(0);
    });

    it("a regra recusa ANTES de o WhatsApp ser chamado: Canal desconectado, oficial, de outro Espaço, sem credencial e sem participante", async () => {
      const antes = await gruposNoBanco();
      const casos: Array<[string, Record<string, unknown>, number, RegExp | string]> = [
        ["desconectado", { canalId: canalDesconectadoId, nome: "X", participantesIniciaisContactIds: [contato.ana] }, 409, /desconectado/],
        ["oficial", { canalId: canalOficialId, nome: "X", participantesIniciaisContactIds: [contato.ana] }, 409, "Este número não administra grupos."],
        ["outro Espaço", { canalId: canalDeOutroEspacoId, nome: "X", participantesIniciaisContactIds: [contato.ana] }, 409, "Canal não encontrado."],
        ["sem credencial", { canalId: canalSemCredencialId, nome: "X", participantesIniciaisContactIds: [contato.ana] }, 409, /conecte-o de novo/],
        ["sem participante", { canalId, nome: "X" }, 409, /Escolha ao menos um participante/],
      ];
      for (const [caso, payload, status, frase] of casos) {
        const resposta = await pedir("POST", "/ferramentas/grupos", payload);
        expect(resposta.statusCode, caso).toBe(status);
        const c = corpo(resposta);
        if (typeof frase === "string") expect(c.error, caso).toBe(frase);
        else expect(c.error, caso).toMatch(frase);
      }
      expect(falso.recebidas).toHaveLength(0);
      expect(await gruposNoBanco()).toBe(antes);
    });

    it("o Membro suspenso não cria (403), e o WhatsApp não é chamado", async () => {
      const resposta = await pedir("POST", "/ferramentas/grupos", { canalId, nome: "Suspenso", participantesIniciaisContactIds: [contato.ana] }, TOKENS_DE_VAZAMENTO.suspenso);
      expect(resposta.statusCode).toBe(403);
      expect(falso.recebidas).toHaveLength(0);
    });

    it.each([
      ["um 500", { kind: "ok", status: 500, corpo: { error: "Internal" } }],
      ["a resposta perdida", { kind: "respostaPerdida" }],
    ] as const)("criar com %s é ambíguo: 502 CRIACAO_AMBIGUA, uma chamada só (nunca repetida) e nada gravado", async (_caso, falha) => {
      const antes = await gruposNoBanco();
      falso.enfileirar(falha);
      const resposta = await pedir("POST", "/ferramentas/grupos", { canalId, nome: "Turma incerta", participantesIniciaisContactIds: [contato.ana] });
      expect(resposta.statusCode).toBe(502);
      const c = corpo(resposta);
      expect(c.codigo).toBe("CRIACAO_AMBIGUA");
      expect(c.error).toMatch(/Importar grupos/);
      expect(falso.recebidas).toHaveLength(1);
      expect(await gruposNoBanco()).toBe(antes);
    });
  });

  describe("importar (6.3.2, escolher os grupos)", () => {
    it("lista os grupos do número sem a Comunidade, importa o escolhido relendo-o e cria o Contato do número desconhecido", async () => {
      const grupoA = "120363999000000101@g.us";
      const grupoB = "120363999000000102@g.us";
      const comunidade = "120363999000000103@g.us";
      const doA = metadados(grupoA, "Alunos 2026", [{ id: jid(NUMEROS.ana) }, { id: jid(DESCONHECIDO) }]);
      const doB = metadados(grupoB, "Bairro", [{ id: jid(NUMEROS.bia), admin: "superadmin" }], { owner: jid(NUMEROS.bia) });
      const doBComCanalMembro = { ...doB, participants: [{ id: jid(NUMERO_DO_CANAL), admin: null }, { id: jid(NUMEROS.bia), admin: "superadmin" }] };
      falso.enfileirar({ kind: "ok", status: 200, corpo: [{ id: comunidade, subject: "Comunidade", isCommunity: true, participants: [] }, doBComCanalMembro, doA] });

      const lista = await pedir("GET", `/ferramentas/canais/${canalId}/grupos-no-whatsapp`);
      const l = corpo(lista);
      expect(lista.statusCode, l.error).toBe(200);
      expect(l.dados?.grupos).toEqual([
        { identificadorExterno: grupoA, nome: "Alunos 2026", participantes: 3, papelDoCanal: "administrador" },
        { identificadorExterno: grupoB, nome: "Bairro", participantes: 2, papelDoCanal: "participante" },
      ]);
      expect(falso.recebidas[0]!.caminho).toBe(`/group/fetchAllGroups/${INSTANCIA}?getParticipants=true`);

      falso.enfileirar({ kind: "ok", status: 200, corpo: doA });
      falso.enfileirar({ kind: "ok", status: 200, corpo: { inviteUrl: "https://chat.whatsapp.com/AlunosConvite2026" } });
      const desde = falso.recebidas.length;
      const importacao = await pedir("POST", `/ferramentas/canais/${canalId}/importar-grupos`, { grupos: [grupoA] });
      const i = corpo(importacao);
      expect(importacao.statusCode, i.error).toBe(200);
      expect(recebidasDesde(desde).map((r) => `${r.metodo} ${r.caminho}`)).toEqual([`GET ${comGrupo("findGroupInfos", grupoA)}`, `GET ${comGrupo("inviteCode", grupoA)}`]);

      const { rows } = await pool().query<{ id: string }>(
        "select id from plataforma.registros where workspace_id = $1 and colecao = 'grupos' and dados->>'identificadorExterno' = $2",
        [espaco.workspaceId, grupoA],
      );
      expect(rows).toHaveLength(1);
      const gravado = await grupoNoBanco(rows[0]!.id);
      expect(gravado.sincronizacao.papelDoCanal).toBe("administrador");
      expect(gravado.linkDeConvite?.endereco).toBe("https://chat.whatsapp.com/AlunosConvite2026");
      expect(participacaoDe(gravado, contato.ana)).toBeDefined();

      const novo = await pool().query<{ contato_id: string; modo_criacao: string }>(
        `select i.contato_id, c.modo_criacao
           from plataforma.contato_identificadores i
           join plataforma.contatos c on c.workspace_id = i.workspace_id and c.id = i.contato_id
          where i.workspace_id = $1 and i.tipo = 'whatsapp' and i.valor = $2`,
        [espaco.workspaceId, `+${DESCONHECIDO}`],
      );
      expect(novo.rows).toHaveLength(1);
      expect(participacaoDe(gravado, novo.rows[0]!.contato_id)).toBeDefined();

      // A lista de novo marca o importado com o Grupo da plataforma, e importar de novo não chama o WhatsApp.
      falso.enfileirar({ kind: "ok", status: 200, corpo: [doA] });
      const deNovo = corpo(await pedir("GET", `/ferramentas/canais/${canalId}/grupos-no-whatsapp`));
      expect((deNovo.dados?.grupos as Array<{ grupoId?: string }>)[0]?.grupoId).toBe(rows[0]!.id);
      const antes = falso.recebidas.length;
      const repetida = await pedir("POST", `/ferramentas/canais/${canalId}/importar-grupos`, { grupos: [grupoA] });
      expect(repetida.statusCode).toBe(409);
      expect(corpo(repetida).codigo).toBe("JA_IMPORTADOS");
      expect(falso.recebidas).toHaveLength(antes);
    });

    it("um identificador que não é de grupo é recusado pelo esquema, sem chamar o WhatsApp", async () => {
      const resposta = await pedir("POST", `/ferramentas/canais/${canalId}/importar-grupos`, { grupos: [jid(NUMEROS.ana)] });
      expect(resposta.statusCode).toBe(400);
      expect(falso.recebidas).toHaveLength(0);
    });
  });

  describe("os gestos sobre um Grupo da plataforma", () => {
    it("adicionar: o que a privacidade recusou volta em naoAdicionados, com o motivo, e não entra", async () => {
      const grupo = "120363999000000201@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma de adição", ["ana"]);
      const desde = falso.recebidas.length;
      falso.enfileirar({
        kind: "ok",
        status: 201,
        corpo: { updateParticipants: [{ status: "200", jid: jid(NUMEROS.caio) }, { status: "403", jid: jid(NUMEROS.duda) }] },
      });
      const resposta = await pedir("POST", `/ferramentas/grupos/${grupoId}/participantes`, { contactIds: [contato.caio, contato.duda] });
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(200);
      const chamadas = recebidasDesde(desde);
      expect(chamadas).toHaveLength(1);
      expect(chamadas[0]!.caminho).toBe(comGrupo("updateParticipant", grupo));
      expect(chamadas[0]!.corpo).toEqual({ action: "add", participants: [NUMEROS.caio, NUMEROS.duda] });
      expect((c.dados?.value as { naoAdicionados: unknown }).naoAdicionados).toEqual([{ contactId: contato.duda, motivo: "A privacidade da pessoa só aceita entrar por convite." }]);

      const gravado = await grupoNoBanco(grupoId);
      expect(participacaoDe(gravado, contato.caio)?.papel).toBe("membro");
      expect(participacaoDe(gravado, contato.duda)).toBeUndefined();
    });

    it("remover relê o grupo e manda o identificador EXATO que ele mostra (o @lid), e encerra a Participação", async () => {
      const grupo = "120363999000000301@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma de remoção", ["ana", "bia"]);
      const participacao = participacaoDe(await grupoNoBanco(grupoId), contato.ana)!;
      const lidDaAna = "201234567890123@lid";
      falso.enfileirar({
        kind: "ok",
        status: 200,
        corpo: metadados(grupo, "Turma de remoção", [{ id: lidDaAna, phoneNumber: jid(NUMEROS.ana) }, { id: jid(NUMEROS.bia) }]),
      });
      falso.enfileirar({ kind: "ok", status: 201, corpo: { updateParticipants: [{ status: "200", jid: lidDaAna }] } });
      const desde = falso.recebidas.length;

      const resposta = await pedir("DELETE", `/ferramentas/grupos/${grupoId}/participantes/${participacao.id}`);
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(200);
      const chamadas = recebidasDesde(desde);
      expect(chamadas.map((r) => `${r.metodo} ${r.caminho}`)).toEqual([`GET ${comGrupo("findGroupInfos", grupo)}`, `POST ${comGrupo("updateParticipant", grupo)}`]);
      expect(chamadas[1]!.corpo).toEqual({ action: "remove", participants: [lidDaAna] });

      const gravado = await grupoNoBanco(grupoId);
      expect(gravado.participacoes.find((p) => p.id === participacao.id)?.saidaEm).toBeDefined();
      expect(participacaoDe(gravado, contato.bia)).toBeDefined();
    });

    it("editar: o nome passa (2xx sem corpo basta), a configuração que o WhatsApp recusou vira aviso e não é gravada", async () => {
      const grupo = "120363999000000401@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma de edição", ["ana"]);
      falso.enfileirar({ kind: "ok", status: 201 });
      falso.enfileirar({ kind: "ok", status: 500, corpo: { error: "Internal" } });
      const desde = falso.recebidas.length;

      const resposta = await pedir("PATCH", `/ferramentas/grupos/${grupoId}`, { nome: "Turma renomeada", configuracoes: { somenteAdministradoresEnviam: true } });
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(200);
      expect(c.dados?.avisos).toEqual(["O WhatsApp não aplicou uma das configurações: o resto foi gravado."]);
      const chamadas = recebidasDesde(desde);
      expect(chamadas.map((r) => [r.caminho, r.corpo])).toEqual([
        [comGrupo("updateGroupSubject", grupo), { subject: "Turma renomeada" }],
        [comGrupo("updateSetting", grupo), { action: "announcement" }],
      ]);
      const gravado = await grupoNoBanco(grupoId);
      expect(gravado.nome).toBe("Turma renomeada");
      expect(gravado.configuracoes.somenteAdministradoresEnviam).toBe(false);
    });

    it("regenerar o link grava o convite novo que o WhatsApp devolveu", async () => {
      const grupo = "120363999000000501@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma do link", ["ana"]);
      falso.enfileirar({ kind: "ok", status: 201, corpo: { revoked: true, inviteCode: "ConviteNovo987654" } });
      const resposta = await pedir("POST", `/ferramentas/grupos/${grupoId}/link/regenerar`);
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(200);
      expect(falso.recebidas.at(-1)!.caminho).toBe(comGrupo("revokeInviteCode", grupo));
      expect((await grupoNoBanco(grupoId)).linkDeConvite?.endereco).toBe("https://chat.whatsapp.com/ConviteNovo987654");
    });

    it("sincronizar com o 404 da Evolution deixa o Grupo inacessível", async () => {
      const grupo = "120363999000000601@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma que sumiu", ["ana"]);
      falso.enfileirar({ kind: "ok", status: 404, corpo: { error: "Group not found" } });
      const resposta = await pedir("POST", `/ferramentas/grupos/${grupoId}/sincronizar`);
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(200);
      expect(falso.recebidas.at(-1)!.caminho).toBe(comGrupo("findGroupInfos", grupo));
      expect((await grupoNoBanco(grupoId)).sincronizacao.estado).toBe("inacessivel");

      // Inacessível, o Grupo não recebe gesto externo: a regra recusa sem chamar o WhatsApp.
      const antes = falso.recebidas.length;
      const regenerar = await pedir("POST", `/ferramentas/grupos/${grupoId}/link/regenerar`);
      expect(regenerar.statusCode).toBe(409);
      expect(falso.recebidas).toHaveLength(antes);
    });

    it("sair pede a confirmação de quem é o único administrador; confirmada, chama leaveGroup", async () => {
      const grupo = "120363999000000701@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma da saída", ["ana"]);
      const antes = falso.recebidas.length;
      const semConfirmar = await pedir("POST", `/ferramentas/grupos/${grupoId}/sair`, {});
      expect(semConfirmar.statusCode).toBe(409);
      expect(falso.recebidas).toHaveLength(antes);

      falso.enfileirar({ kind: "ok", status: 200 });
      const resposta = await pedir("POST", `/ferramentas/grupos/${grupoId}/sair`, { entendiIrreversivel: true });
      const c = corpo(resposta);
      expect(resposta.statusCode, c.error).toBe(200);
      const ultima = falso.recebidas.at(-1)!;
      expect(`${ultima.metodo} ${ultima.caminho}`).toBe(`DELETE ${comGrupo("leaveGroup", grupo)}`);
    });

    it("um Grupo que não existe responde 404 sem chamar o WhatsApp", async () => {
      const resposta = await pedir("POST", "/ferramentas/grupos/grp_inexistente/sincronizar");
      expect(resposta.statusCode).toBe(404);
      expect(corpo(resposta).codigo).toBe("GRUPO_NAO_ENCONTRADO");
      expect(falso.recebidas).toHaveLength(0);
    });
  });

  describe("a Mensagem ao Grupo (6.6.5)", () => {
    type Enviada = { conversa: { id: string; grupoId: string | null; contatoId: string | null; situacao: string; titulo: string }; mensagem: { id: string; direcao: string; statusEntrega: string | null; conteudo: string } };

    it("grava a enviada pendente na Conversa do Grupo e o evento do outbox, sem chamar o WhatsApp na hora; a segunda usa a mesma Conversa", async () => {
      const grupo = "120363999000000611@g.us";
      const grupoId = await criarGrupoPelaRota(grupo, "Turma do aviso", ["ana"]);
      const desde = falso.recebidas.length;

      const primeira = await pedir("POST", `/ferramentas/grupos/${grupoId}/mensagens`, { conteudo: "bom dia, turma" });
      const a = corpo(primeira);
      expect(primeira.statusCode, a.error).toBe(201);
      const enviada = a.dados as unknown as Enviada;
      // O Canal não atende Grupos na Caixa: a Conversa guarda o histórico, resolvida.
      expect(enviada.conversa).toMatchObject({ grupoId, contatoId: null, situacao: "resolvida", titulo: "Turma do aviso" });
      expect(enviada.mensagem).toMatchObject({ direcao: "enviada", statusEntrega: "pendente", conteudo: "bom dia, turma" });
      expect(recebidasDesde(desde)).toHaveLength(0);
      const fila = await pool().query<{ event_type: string }>("select event_type from plataforma.integration_outbox where workspace_id = $1 and aggregate_id = $2", [espaco.workspaceId, enviada.mensagem.id]);
      expect(fila.rows).toEqual([{ event_type: "mensagem.enviar.v1" }]);

      const segunda = await pedir("POST", `/ferramentas/grupos/${grupoId}/mensagens`, { conteudo: "lembrete" });
      expect(segunda.statusCode).toBe(201);
      expect((corpo(segunda).dados as unknown as Enviada).conversa.id).toBe(enviada.conversa.id);

      // A aba de conversa do Grupo acha a Conversa dele por `grupoId`, com o nome atual do Grupo.
      const lista = await pedir("GET", `/conversas?grupoId=${grupoId}&estado=ativo`);
      expect(lista.statusCode).toBe(200);
      const itens = (lista.json() as { itens: Array<{ id: string; grupoNome: string | null; contatoId: string | null }> }).itens;
      expect(itens).toEqual([expect.objectContaining({ id: enviada.conversa.id, grupoNome: "Turma do aviso", contatoId: null })]);

      await pool().query("delete from plataforma.integration_outbox where workspace_id = $1", [espaco.workspaceId]);
    });

    it("a regra do Grupo recusa antes de gravar: texto vazio (409), Grupo que não existe (404) e corpo fora do esquema (400)", async () => {
      const grupoId = await criarGrupoPelaRota("120363999000000602@g.us", "Turma vazia", ["ana"]);
      const vazia = await pedir("POST", `/ferramentas/grupos/${grupoId}/mensagens`, { conteudo: "   " });
      expect(vazia.statusCode).toBe(409);
      expect(corpo(vazia)).toMatchObject({ codigo: "RECUSA_DO_DOMINIO", error: "Escreva a mensagem antes de enviar." });

      const inexistente = await pedir("POST", "/ferramentas/grupos/grp_inexistente/mensagens", { conteudo: "oi" });
      expect(inexistente.statusCode).toBe(404);
      expect(corpo(inexistente).codigo).toBe("GRUPO_NAO_ENCONTRADO");

      const foraDoEsquema = await pedir("POST", `/ferramentas/grupos/${grupoId}/mensagens`, { conteudo: "oi", anexos: [] });
      expect(foraDoEsquema.statusCode).toBe(400);

      const { rows } = await pool().query<{ n: number }>("select count(*)::int as n from plataforma.conversas where workspace_id = $1 and grupo_id = $2", [espaco.workspaceId, grupoId]);
      expect(rows[0]!.n).toBe(0);
    });

    it("a Conversa do Grupo nas rotas da Caixa: reabre e resolve, não muda de Contato, e restaurar com outra viva do mesmo Grupo recusa", async () => {
      const grupoId = await criarGrupoPelaRota("120363999000000621@g.us", "Turma da Caixa", ["ana"]);
      const primeira = corpo(await pedir("POST", `/ferramentas/grupos/${grupoId}/mensagens`, { conteudo: "bom dia" })).dados as unknown as Enviada;
      const id = primeira.conversa.id;
      expect(primeira.conversa.situacao).toBe("resolvida");

      const reaberta = await pedir("POST", `/conversas/${id}/reabrir`);
      expect(reaberta.statusCode, corpo(reaberta).error).toBe(200);
      expect((corpo(reaberta).dados as unknown as { conversa: { situacao: string } }).conversa.situacao).toBe("aberta");

      // Sem Contato, "Mover" não tem o que trocar.
      const mover = await pedir("POST", `/conversas/${id}/mover`, { contatoId: "ctt_qualquer" });
      expect(mover.statusCode).toBe(409);
      expect(corpo(mover).codigo).toBe("MOVER_INVALIDO");

      expect((await pedir("POST", `/conversas/${id}/resolver`)).statusCode).toBe(200);
      expect((await pedir("POST", `/conversas/${id}/lixeira`)).statusCode).toBe(200);

      // A próxima Mensagem ao Grupo abre outra Conversa; a da lixeira não volta por cima dela.
      const segunda = corpo(await pedir("POST", `/ferramentas/grupos/${grupoId}/mensagens`, { conteudo: "nova semana" })).dados as unknown as Enviada;
      expect(segunda.conversa.id).not.toBe(id);
      const restaurar = await pedir("POST", `/conversas/${id}/restaurar`);
      expect(restaurar.statusCode).toBe(409);
      expect(corpo(restaurar)).toMatchObject({ codigo: "CONVERSA_DO_GRUPO_JA_EXISTE", error: "Este Grupo já tem outra Conversa fora da lixeira neste Canal." });

      await pool().query("delete from plataforma.integration_outbox where workspace_id = $1", [espaco.workspaceId]);
    });
  });
});
