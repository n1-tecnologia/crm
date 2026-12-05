/**
 * A tradução da Evolution para o `GrupoDoProvedor` do domínio (Sessão 6, 6.4.1), sem rede: o cliente é um objeto de
 * teste. O caminho HTTP inteiro (rotas, cofre, servidor falso) está em `rotas/ferramentas.test.ts`; aqui ficam as bordas
 * do que a Evolution 2.4 devolve: `@lid`, o Papel do número provado pelo convite, a Comunidade fora da lista, o convite que
 * não é do WhatsApp e o participante que já saiu.
 */

import { describe, expect, it } from "vitest";
import { GrupoInacessivelNoProvedor } from "../../../servicos/ferramentas/provedor-de-grupos";
import { enderecoDeConvite, grupoDaEvolutionDe, type ClienteDaEvolution, type GrupoDaEvolution } from "./cliente";
import { configuracoesDe, criarProvedorDeGruposDaEvolution, ehGrupoComum, motivoDoStatus, participanteDoProvedorDe } from "./grupos";

const CANAL = { identificadorExterno: "+5511933340001" };
const CREDENCIAL = { instancia: "n1-teste", apikey: "tok" };
const GRUPO = "120363999000000001@g.us";

function clienteDeTeste(sobre: Partial<ClienteDaEvolution>): ClienteDaEvolution {
  return new Proxy(sobre as ClienteDaEvolution, {
    get(alvo, chave) {
      if (chave in alvo) return alvo[chave as keyof ClienteDaEvolution];
      return () => {
        throw new Error(`chamada inesperada: ${String(chave)}`);
      };
    },
  });
}

describe("o que se lê da resposta", () => {
  it("o participante `@lid` tem o número pelo `phoneNumber`; sem ele, fica só o identificador", () => {
    expect(participanteDoProvedorDe({ id: "201234567890123@lid", phoneNumber: "5511988890001@s.whatsapp.net", admin: "admin" })).toEqual({
      identificador: "201234567890123@lid",
      numero: "+5511988890001",
      papel: "administrador",
    });
    expect(participanteDoProvedorDe({ id: "201234567890123@lid", admin: null })).toEqual({ identificador: "201234567890123@lid", papel: "membro" });
  });

  it("um grupo sem `@g.us` não se lê, e campo com tipo errado fica de fora", () => {
    expect(grupoDaEvolutionDe({ id: "5511988890001@s.whatsapp.net", subject: "x" })).toBeUndefined();
    expect(grupoDaEvolutionDe({ id: GRUPO, subject: 7, announce: "sim", participants: [{ id: 3 }, { id: "a@lid", admin: "dono" }] })).toEqual({
      id: GRUPO,
      subject: "",
      participants: [{ id: "a@lid", admin: null }],
    });
  });

  it("as Configurações: `memberAddMode` verdadeiro é todos adicionam; o que não veio não é inventado", () => {
    expect(configuracoesDe({ id: GRUPO, subject: "", announce: true, restrict: false, memberAddMode: true })).toEqual({
      somenteAdministradoresEnviam: true,
      somenteAdministradoresEditamDados: false,
      somenteAdministradoresAdicionamParticipantes: false,
    });
    expect(configuracoesDe({ id: GRUPO, subject: "" })).toEqual({});
  });

  it("só o convite do WhatsApp vira endereço: qualquer outro texto é descartado", () => {
    expect(enderecoDeConvite("AbCdEf1234567")).toBe("https://chat.whatsapp.com/AbCdEf1234567");
    expect(enderecoDeConvite("https://chat.whatsapp.com/AbCdEf1234567")).toBe("https://chat.whatsapp.com/AbCdEf1234567");
    expect(enderecoDeConvite("https://golpe.exemplo/AbCdEf1234567")).toBeUndefined();
    expect(enderecoDeConvite("https://chat.whatsapp.com/abc?x=<script>")).toBeUndefined();
    expect(enderecoDeConvite(42)).toBeUndefined();
  });

  it("a Comunidade e o Grupo de avisos dela não são grupos comuns; os status têm frase", () => {
    expect(ehGrupoComum({ id: GRUPO, subject: "", isCommunity: true })).toBe(false);
    expect(ehGrupoComum({ id: GRUPO, subject: "", isCommunityAnnounce: true })).toBe(false);
    expect(ehGrupoComum({ id: GRUPO, subject: "" })).toBe(true);
    expect(motivoDoStatus("403")).toMatch(/convite/);
    expect(motivoDoStatus("999")).toBe("O WhatsApp recusou (código 999).");
  });
});

describe("o provedor de Grupos da Evolution", () => {
  const comCanal = (admin: "admin" | "superadmin" | null): GrupoDaEvolution => ({
    id: GRUPO,
    subject: "Turma",
    participants: [
      { id: "5511933340001@s.whatsapp.net", admin },
      { id: "5511988890001@s.whatsapp.net", admin: null },
    ],
  });
  const soLid: GrupoDaEvolution = { id: GRUPO, subject: "Turma", participants: [{ id: "999@lid", admin: "admin" }, { id: "5511988890001@s.whatsapp.net", admin: null }] };

  it("ler: o número administrador traz o link; só participante, nem pede o convite", async () => {
    let convites = 0;
    const cliente = (g: GrupoDaEvolution) =>
      clienteDeTeste({
        lerGrupo: async () => g,
        linkDeConvite: async () => {
          convites += 1;
          return "https://chat.whatsapp.com/Convite1234567";
        },
      });
    const admin = await criarProvedorDeGruposDaEvolution(cliente(comCanal("superadmin")), CREDENCIAL, CANAL).ler(GRUPO);
    expect(admin).toMatchObject({ papelDoCanal: "administrador", linkDeConvite: "https://chat.whatsapp.com/Convite1234567" });
    const membro = await criarProvedorDeGruposDaEvolution(cliente(comCanal(null)), CREDENCIAL, CANAL).ler(GRUPO);
    expect(membro?.papelDoCanal).toBe("participante");
    expect(membro?.linkDeConvite).toBeUndefined();
    expect(convites).toBe(1);
  });

  it("ler: quando o número só aparece como `@lid`, o convite prova o Papel (sem convite, participante)", async () => {
    const com = await criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => soLid, linkDeConvite: async () => "https://chat.whatsapp.com/Convite1234567" }), CREDENCIAL, CANAL).ler(GRUPO);
    expect(com?.papelDoCanal).toBe("administrador");
    const sem = await criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => soLid, linkDeConvite: async () => undefined }), CREDENCIAL, CANAL).ler(GRUPO);
    expect(sem?.papelDoCanal).toBe("participante");
  });

  it("ler: o grupo que o WhatsApp não mostra é `null`, e a Comunidade também (ela não entra, 6.1.2)", async () => {
    expect(await criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => undefined }), CREDENCIAL, CANAL).ler(GRUPO)).toBeNull();
    const comunidade: GrupoDaEvolution = { id: GRUPO, subject: "Comunidade", isCommunity: true, participants: [] };
    expect(await criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => comunidade }), CREDENCIAL, CANAL).ler(GRUPO)).toBeNull();
    const avisos: GrupoDaEvolution = { id: GRUPO, subject: "Avisos", isCommunityAnnounce: true, participants: [] };
    expect(await criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => avisos }), CREDENCIAL, CANAL).ler(GRUPO)).toBeNull();
  });

  it("ler: `criadoPeloCanal` pelo dono quando ele é número; com o dono só `@lid`, pelo número ser o superadministrador (6.6.1)", async () => {
    const ler = (g: GrupoDaEvolution) =>
      criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => g, linkDeConvite: async () => "https://chat.whatsapp.com/Convite1234567" }), CREDENCIAL, CANAL).ler(GRUPO);
    const doCanal = "5511933340001@s.whatsapp.net";
    const deOutro = "5511900000009@s.whatsapp.net";
    // O dono é o número do Canal (pelo `ownerPn` quando o `owner` é `@lid`).
    expect((await ler({ id: GRUPO, subject: "", owner: doCanal, participants: [{ id: doCanal, admin: "superadmin" }] }))?.criadoPeloCanal).toBe(true);
    expect((await ler({ id: GRUPO, subject: "", owner: "123@lid", ownerPn: doCanal, participants: [{ id: doCanal, admin: "admin" }] }))?.criadoPeloCanal).toBe(true);
    // O dono é outra pessoa: mesmo administrando, o número não criou o grupo.
    expect((await ler({ id: GRUPO, subject: "", owner: deOutro, participants: [{ id: doCanal, admin: "admin" }, { id: deOutro, admin: "superadmin" }] }))?.criadoPeloCanal).toBeUndefined();
    // O dono só como `@lid`: vale o número ser o superadministrador.
    expect((await ler({ id: GRUPO, subject: "", owner: "123@lid", participants: [{ id: doCanal, admin: "superadmin" }] }))?.criadoPeloCanal).toBe(true);
    expect((await ler({ id: GRUPO, subject: "", owner: "123@lid", participants: [{ id: doCanal, admin: "admin" }] }))?.criadoPeloCanal).toBeUndefined();
    // Sem dono e sem o número entre os participantes (só `@lid`): não se sabe, então não.
    expect((await ler(soLid))?.criadoPeloCanal).toBeUndefined();
  });

  it("listar deixa a Comunidade de fora e não pede convite a cada grupo", async () => {
    const provedor = criarProvedorDeGruposDaEvolution(
      clienteDeTeste({ listarGrupos: async () => [{ id: "120363999000000009@g.us", subject: "Comunidade", isCommunity: true }, comCanal("admin")] }),
      CREDENCIAL,
      CANAL,
    );
    const lista = await provedor.listar();
    expect(lista.map((g) => [g.identificadorExterno, g.papelDoCanal])).toEqual([[GRUPO, "administrador"]]);
  });

  it("remover quem o grupo já não mostra não chama o WhatsApp e não é erro; o grupo sumido lança", async () => {
    const pedidos: unknown[] = [];
    const provedor = criarProvedorDeGruposDaEvolution(
      clienteDeTeste({
        lerGrupo: async () => comCanal("superadmin"),
        atualizarParticipantes: async (...args) => {
          pedidos.push(args);
          return [];
        },
      }),
      CREDENCIAL,
      CANAL,
    );
    expect(await provedor.participantes(GRUPO, "remover", ["+5511977770001"])).toEqual([{ alvo: "+5511977770001", ok: true, jaNaoEstava: true }]);
    expect(await provedor.participantes(GRUPO, "promover", ["+5511977770001"])).toEqual([{ alvo: "+5511977770001", ok: false, jaNaoEstava: true, motivo: "Não está mais no grupo do WhatsApp." }]);
    expect(pedidos).toEqual([]);

    const sumido = criarProvedorDeGruposDaEvolution(clienteDeTeste({ lerGrupo: async () => undefined }), CREDENCIAL, CANAL);
    await expect(sumido.participantes(GRUPO, "remover", ["+5511988890001"])).rejects.toBeInstanceOf(GrupoInacessivelNoProvedor);
  });

  it("criar com foto que não é imagem em base64 não chama a Evolution para a foto: vira aviso", async () => {
    const criado: GrupoDaEvolution = { ...comCanal("superadmin"), restrict: true, announce: false, memberAddMode: true };
    const provedor = criarProvedorDeGruposDaEvolution(
      clienteDeTeste({
        criarGrupo: async () => criado,
        linkDeConvite: async () => "https://chat.whatsapp.com/Convite1234567",
        lerGrupo: async () => criado,
      }),
      CREDENCIAL,
      CANAL,
    );
    const novo = await provedor.criar({
      nome: "Turma",
      descricao: "",
      participantes: ["+5511988890001"],
      administradores: [],
      configuracoes: { somenteAdministradoresEnviam: false, somenteAdministradoresEditamDados: true, administradoresAprovamEntrada: false, somenteAdministradoresAdicionamParticipantes: false },
      foto: "data:text/html;base64,PHNjcmlwdD4=",
    });
    expect(novo.avisos).toEqual(["A foto não foi aplicada no WhatsApp."]);
    expect(novo.grupo).toMatchObject({ identificadorExterno: GRUPO, papelDoCanal: "administrador", linkDeConvite: "https://chat.whatsapp.com/Convite1234567" });
  });
});
