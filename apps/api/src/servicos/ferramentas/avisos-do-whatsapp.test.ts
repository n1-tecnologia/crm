/**
 * Os avisos de grupo do WhatsApp (Sessão 6, 6.6.1) contra um Postgres LOCAL e uma Evolution FALSA (`testes/servidor-falso.ts`):
 * o serviço real (`criarAvisosDeGrupo`), o provedor real da Evolution e o cofre real. O aviso nunca é dado: o grupo é relido na
 * fonte; só o grupo que o número criou entra sozinho; o aviso de um grupo que não está na plataforma nem chama o WhatsApp; e
 * a lista que o WhatsApp relê a cada "Importar grupos" não relê o grupo conferido há pouco.
 *
 *   DATABASE_URL=postgres://postgres:x@localhost:55728/postgres \
 *   DATABASE_URL_MIGRACAO=postgres://postgres:x@localhost:55728/postgres npx vitest run src/servicos/ferramentas/avisos-do-whatsapp.test.ts
 */

import { randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";
import type { Grupo } from "@n1/dominio";
import { criarClienteDaEvolution, ErroDaEvolution } from "../../mensageria/provedores/evolution/cliente";
import { criarObterProvedorDeGrupos } from "../../mensageria/provedores/evolution/grupos";
import { encerrar, pool } from "../../persistencia/conexao";
import { criarRepositorioDeContatosPg } from "../../repositorios/crm/contatos";
import { describeComBanco, prepararBancoCrm, semearCanal } from "../../testes/banco-crm";
import { limparEspacoDeVazamento, montarEspacoDeVazamento, semearEspacoDeVazamento, type EspacoDeVazamento } from "../../testes/espaco-de-vazamento";
import { criarServidorFalso, type ServidorFalso } from "../../testes/servidor-falso";
import { guardarCredencial, type ChavesDoCofre } from "../cofre";
import { criarAvisosDeGrupo, INTERVALO_MINIMO_DA_LISTA_MS, type AvisosDeGrupo } from "./avisos-do-whatsapp";

const chaves: ChavesDoCofre = { atual: { versao: 1, chave: randomBytes(32) } };
const INSTANCIA = "n1-teste-avisos";
const TOKEN_DA_INSTANCIA = "tok-da-instancia-dos-avisos";
const NUMERO_DO_CANAL = "5511933350001";
const NUMERO_DA_ANA = "5511988850001";
const NUMERO_DA_BIA = "5511988850002";
const DESCONHECIDO = "5511977750001";
const DE_OUTRA_PESSOA = "5511966650001";

const jid = (digitos: string) => `${digitos}@s.whatsapp.net`;

function metadados(grupo: string, nome: string, participantes: readonly { readonly id: string; readonly admin?: "admin" | "superadmin" | null }[], extra: Record<string, unknown> = {}) {
  return {
    id: grupo,
    subject: nome,
    desc: "",
    owner: jid(NUMERO_DO_CANAL),
    announce: false,
    restrict: true,
    participants: [{ id: jid(NUMERO_DO_CANAL), admin: "superadmin" }, ...participantes.map((p) => ({ admin: null, ...p }))],
    ...extra,
  };
}

const CONVITE = { inviteUrl: "https://chat.whatsapp.com/ConviteDoAviso123", inviteCode: "ConviteDoAviso123" };

describeComBanco("avisos de grupo do WhatsApp (Sessão 6, 6.6.1)", () => {
  let espaco: EspacoDeVazamento;
  let falso: ServidorFalso;
  let canalId: string;
  let outroCanalId: string;
  let anaId: string;
  let biaId: string;
  let agora = new Date();

  const avisos = (): AvisosDeGrupo =>
    criarAvisosDeGrupo({
      pool,
      agora: () => agora,
      provedorDoCanal: criarObterProvedorDeGrupos({
        pool,
        configuracao: () => ({ ok: true, configuracao: { url: falso.url, apikeyGlobal: "chave-global-que-os-avisos-nao-usam", urlPublica: "https://api.n1.teste" } }),
        chaves: () => chaves,
        cliente: (c) => criarClienteDaEvolution({ url: c.url, timeoutMs: 2_000 }),
      }),
    });

  const aplicar = (identificadorExterno: string, aviso: "entrou" | "mudou" | "lista", canal: string = canalId) =>
    avisos().aplicar({ workspaceId: espaco.workspaceId, canalId: canal, identificadorExterno, aviso });

  const grupoPeloJid = async (identificador: string): Promise<Grupo | undefined> => {
    const { rows } = await pool().query<{ dados: Grupo }>(
      "select dados from plataforma.registros where workspace_id = $1 and colecao = 'grupos' and dados->>'identificadorExterno' = $2",
      [espaco.workspaceId, identificador],
    );
    return rows[0]?.dados;
  };

  const vigentes = (grupo: Grupo) => grupo.participacoes.filter((p) => p.saidaEm === undefined);

  beforeAll(async () => {
    await prepararBancoCrm();
    espaco = montarEspacoDeVazamento("avisosdegrupo");
    await semearEspacoDeVazamento(espaco);
    const ws = espaco.workspaceId;
    canalId = await semearCanal(ws, { nome: "WhatsApp das turmas", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: `+${NUMERO_DO_CANAL}`, conexao: "conectada" });
    await guardarCredencial(pool(), chaves, {
      workspaceId: ws,
      donoTipo: "canal",
      donoId: canalId,
      tipo: "whatsapp-nao-oficial",
      segredo: JSON.stringify({ instancia: INSTANCIA, apikey: TOKEN_DA_INSTANCIA }),
    });
    outroCanalId = await semearCanal(ws, { nome: "Outro número", tipo: "whatsapp", provedor: "whatsapp-nao-oficial", identificadorExterno: "+5511933350002", conexao: "conectada" });
    const repo = criarRepositorioDeContatosPg(pool());
    const ana = await repo.inserir(ws, { nome: "Ana", modoCriacao: "manual", proprietarioId: "mem_teste", criadoPor: "mem_teste" });
    await repo.inserirIdentificador(ws, ana.id, { tipo: "whatsapp", valor: `+${NUMERO_DA_ANA}`, principal: true });
    anaId = ana.id;
    const bia = await repo.inserir(ws, { nome: "Bia", modoCriacao: "manual", proprietarioId: "mem_teste", criadoPor: "mem_teste" });
    await repo.inserirIdentificador(ws, bia.id, { tipo: "whatsapp", valor: `+${NUMERO_DA_BIA}`, principal: true });
    biaId = bia.id;
  });

  beforeEach(async () => {
    falso = await criarServidorFalso();
    agora = new Date();
  });

  afterEach(async () => {
    await falso.fechar();
  });

  afterAll(async () => {
    await limparEspacoDeVazamento(espaco);
    await encerrar();
  });

  const CRIADO_NO_CELULAR = "120363888000000001@g.us";

  it("entrou: o grupo que o número criou no celular entra sozinho, pelo Sistema, relido na fonte e com o Contato novo do desconhecido", async () => {
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(CRIADO_NO_CELULAR, "Turma do celular", [{ id: jid(NUMERO_DA_ANA) }, { id: jid(DESCONHECIDO) }]) });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });

    expect(await aplicar(CRIADO_NO_CELULAR, "entrou")).toBe("grupo:importado");

    // Relido na fonte com o token da instância: o grupo e o link (o número administra).
    expect(falso.recebidas.map((r) => r.caminho)).toEqual([
      `/group/findGroupInfos/${INSTANCIA}?groupJid=${encodeURIComponent(CRIADO_NO_CELULAR)}`,
      `/group/inviteCode/${INSTANCIA}?groupJid=${encodeURIComponent(CRIADO_NO_CELULAR)}`,
    ]);
    expect(falso.recebidas.every((r) => r.cabecalhos.apikey === TOKEN_DA_INSTANCIA)).toBe(true);

    const grupo = await grupoPeloJid(CRIADO_NO_CELULAR);
    expect(grupo).toMatchObject({ nome: "Turma do celular", canalId, origemDeCriacao: "importado", linkDeConvite: { endereco: "https://chat.whatsapp.com/ConviteDoAviso123", estado: "valido" } });
    expect(grupo?.createdBy.kind).toBe("system");
    expect(grupo?.captacao.estado).toBe("inativa");
    expect(vigentes(grupo!).map((p) => p.contactId)).toContain(anaId);

    // O desconhecido virou Contato, criado com o Proprietário padrão como autor (não há Membro neste caminho).
    const { rows } = await pool().query<{ criado_por: string; proprietario_id: string }>(
      `select c.criado_por, c.proprietario_id from plataforma.contatos c
         join plataforma.contato_identificadores i on i.contato_id = c.id and i.workspace_id = c.workspace_id
        where c.workspace_id = $1 and i.valor = $2`,
      [espaco.workspaceId, `+${DESCONHECIDO}`],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.criado_por).toBe(rows[0]!.proprietario_id);
    expect(rows[0]!.criado_por).not.toBe("");
  });

  it("entrou: o grupo em que outra pessoa pôs o número é relido e NÃO entra (espera alguém escolhê-lo em Importar)", async () => {
    const deOutra = "120363888000000002@g.us";
    falso.enfileirar({
      kind: "ok",
      status: 200,
      corpo: {
        ...metadados(deOutra, "Grupo da vizinhança", [{ id: jid(NUMERO_DA_ANA) }]),
        owner: jid(DE_OUTRA_PESSOA),
        participants: [{ id: jid(DE_OUTRA_PESSOA), admin: "superadmin" }, { id: jid(NUMERO_DO_CANAL), admin: null }],
      },
    });

    expect(await aplicar(deOutra, "entrou")).toBe("ignorado:grupo_de_outra_pessoa");
    expect(falso.recebidas).toHaveLength(1);
    expect(await grupoPeloJid(deOutra)).toBeUndefined();
  });

  it("entrou: com o dono só como @lid, vale o número ser o superadministrador", async () => {
    const comLid = "120363888000000003@g.us";
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(comLid, "Turma com lid", [{ id: jid(NUMERO_DA_BIA) }], { owner: "99887766554433@lid" }) });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });

    expect(await aplicar(comLid, "entrou")).toBe("grupo:importado");
    expect(await grupoPeloJid(comLid)).toMatchObject({ nome: "Turma com lid" });
  });

  it("mudou num grupo que não está na plataforma: nem chama o WhatsApp", async () => {
    expect(await aplicar("120363888000000099@g.us", "mudou")).toBe("ignorado:grupo_nao_importado");
    expect(await aplicar("120363888000000099@g.us", "lista")).toBe("ignorado:grupo_nao_importado");
    expect(falso.recebidas).toHaveLength(0);
  });

  it("mudou: o grupo da plataforma é espelhado pelo que o WhatsApp mostra agora (nome, quem saiu, quem entrou)", async () => {
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(CRIADO_NO_CELULAR, "Turma renomeada no celular", [{ id: jid(NUMERO_DA_BIA) }, { id: jid(DESCONHECIDO) }]) });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });

    expect(await aplicar(CRIADO_NO_CELULAR, "mudou")).toBe("grupo:conferido");
    const grupo = (await grupoPeloJid(CRIADO_NO_CELULAR))!;
    expect(grupo.nome).toBe("Turma renomeada no celular");
    const contatos = vigentes(grupo).map((p) => p.contactId);
    expect(contatos).toContain(biaId);
    expect(contatos).not.toContain(anaId);
    expect(grupo.participacoes.find((p) => p.contactId === anaId)?.saidaEm).toBeTruthy();
    expect(grupo.sincronizacao.estado).toBe("sincronizado");
  });

  it("lista: o grupo conferido na última hora não é relido; depois dela, é", async () => {
    expect(await aplicar(CRIADO_NO_CELULAR, "lista")).toBe("ignorado:grupo_conferido_ha_pouco");
    expect(falso.recebidas).toHaveLength(0);

    agora = new Date(Date.now() + INTERVALO_MINIMO_DA_LISTA_MS + 60_000);
    falso.enfileirar({ kind: "ok", status: 200, corpo: metadados(CRIADO_NO_CELULAR, "Turma renomeada no celular", [{ id: jid(NUMERO_DA_BIA) }, { id: jid(DESCONHECIDO) }]) });
    falso.enfileirar({ kind: "ok", status: 200, corpo: CONVITE });
    expect(await aplicar(CRIADO_NO_CELULAR, "lista")).toBe("grupo:conferido");
    expect(falso.recebidas).toHaveLength(2);
  });

  it("o aviso do OUTRO número do Espaço sobre o mesmo grupo é ignorado: quem o relê é o número que o administra", async () => {
    expect(await aplicar(CRIADO_NO_CELULAR, "mudou", outroCanalId)).toBe("ignorado:grupo_de_outro_numero");
    expect(falso.recebidas).toHaveLength(0);
  });

  it("a Evolution fora do ar: a exceção sobe (a fila tenta de novo) e o grupo fica como estava", async () => {
    const antes = await grupoPeloJid(CRIADO_NO_CELULAR);
    falso.enfileirar({ kind: "ok", status: 500, corpo: { erro: "falhou" } });

    await expect(aplicar(CRIADO_NO_CELULAR, "mudou")).rejects.toBeInstanceOf(ErroDaEvolution);
    expect((await grupoPeloJid(CRIADO_NO_CELULAR))?.nome).toBe(antes?.nome);
  });

  it("404: o número não vê mais o grupo (saiu ou foi removido) e ele fica inacessível", async () => {
    falso.enfileirar({ kind: "ok", status: 404, corpo: { status: 404, error: "Not Found" } });

    expect(await aplicar(CRIADO_NO_CELULAR, "mudou")).toBe("grupo:inacessivel");
    expect((await grupoPeloJid(CRIADO_NO_CELULAR))?.sincronizacao.estado).toBe("inacessivel");
  });
});
