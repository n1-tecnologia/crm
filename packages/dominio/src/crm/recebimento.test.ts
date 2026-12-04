/**
 * O recebimento de Mensagem (3.6.2, MSG-01): em que Conversa a recebida cai
 * (RN-CXE-09) e o que o Contato que a mandou vira (RN-CON-13).
 */

import { describe, expect, it } from "vitest";
import {
  JANELA_DE_REABERTURA_PADRAO_HORAS,
  contatoDaRecebida,
  destinoDaDigitadaNoAparelho,
  destinoDaRecebida,
  destinoDaMensagemNoGrupo,
  destinoDoFio,
} from "./recebimento";

const AGORA = Date.parse("2026-11-09T12:00:00.000Z");
const horasAtras = (horas: number) => new Date(AGORA - horas * 3_600_000).toISOString();

describe("destinoDaRecebida (RN-CXE-09)", () => {
  it("sem Conversa aberta e sem resolvida, abre uma", () => {
    expect(destinoDaRecebida({ aberta: null, ultimaResolvida: null, janelaDeReaberturaHoras: 72, agora: AGORA })).toEqual({ acao: "abrir" });
  });

  it("reaproveita a Conversa aberta sem mudar a situação", () => {
    expect(
      destinoDaRecebida({ aberta: { id: "c1", situacao: "aberta" }, ultimaResolvida: null, janelaDeReaberturaHoras: 72, agora: AGORA }),
    ).toEqual({ acao: "usar", conversaId: "c1", voltaParaAberta: false });
  });

  it("a Conversa pendente é reaproveitada e volta a aberta", () => {
    expect(
      destinoDaRecebida({ aberta: { id: "c2", situacao: "pendente" }, ultimaResolvida: null, janelaDeReaberturaHoras: 72, agora: AGORA }),
    ).toEqual({ acao: "usar", conversaId: "c2", voltaParaAberta: true });
  });

  it("a aberta vence a resolvida: a resolvida mais nova é ignorada quando há aberta", () => {
    expect(
      destinoDaRecebida({
        aberta: { id: "c3", situacao: "aberta" },
        ultimaResolvida: { id: "c0", resolvidaEm: horasAtras(1), naLixeira: false },
        janelaDeReaberturaHoras: 72,
        agora: AGORA,
      }),
    ).toEqual({ acao: "usar", conversaId: "c3", voltaParaAberta: false });
  });

  it("reabre a resolvida há 10 h quando a janela é de 72 h", () => {
    expect(
      destinoDaRecebida({
        aberta: null,
        ultimaResolvida: { id: "c4", resolvidaEm: horasAtras(10), naLixeira: false },
        janelaDeReaberturaHoras: 72,
        agora: AGORA,
      }),
    ).toEqual({ acao: "reabrir", conversaId: "c4" });
  });

  it("abre outra quando a resolvida passou da janela (80 h contra 72 h)", () => {
    expect(
      destinoDaRecebida({
        aberta: null,
        ultimaResolvida: { id: "c5", resolvidaEm: horasAtras(80), naLixeira: false },
        janelaDeReaberturaHoras: 72,
        agora: AGORA,
      }),
    ).toEqual({ acao: "abrir" });
  });

  it("os dois lados do limite da janela: exatamente na hora ainda reabre, um milissegundo depois não", () => {
    const naHora = new Date(AGORA - 72 * 3_600_000).toISOString();
    const depois = new Date(AGORA - 72 * 3_600_000 - 1).toISOString();
    const base = { aberta: null, janelaDeReaberturaHoras: 72, agora: AGORA } as const;
    expect(destinoDaRecebida({ ...base, ultimaResolvida: { id: "c6", resolvidaEm: naHora, naLixeira: false } })).toEqual({ acao: "reabrir", conversaId: "c6" });
    expect(destinoDaRecebida({ ...base, ultimaResolvida: { id: "c6", resolvidaEm: depois, naLixeira: false } })).toEqual({ acao: "abrir" });
  });

  it("uma resolvida que está na lixeira nunca é reaberta: abre outra", () => {
    expect(
      destinoDaRecebida({
        aberta: null,
        ultimaResolvida: { id: "c7", resolvidaEm: horasAtras(1), naLixeira: true },
        janelaDeReaberturaHoras: 72,
        agora: AGORA,
      }),
    ).toEqual({ acao: "abrir" });
  });

  it("janela menor muda o desfecho: 2 h contra 1 h abre outra", () => {
    expect(
      destinoDaRecebida({
        aberta: null,
        ultimaResolvida: { id: "c8", resolvidaEm: horasAtras(2), naLixeira: false },
        janelaDeReaberturaHoras: 1,
        agora: AGORA,
      }),
    ).toEqual({ acao: "abrir" });
  });
});

describe("destinoDaDigitadaNoAparelho (4.4.2)", () => {
  const entrada = (extras: object) => ({ aberta: null, ultimaResolvida: null, janelaDeReaberturaHoras: 72, agora: AGORA, ...extras });

  it("sem Conversa nenhuma abre uma (a pessoa puxou assunto pelo celular)", () => {
    expect(destinoDaDigitadaNoAparelho(entrada({}))).toEqual({ acao: "abrir" });
  });

  it("usa a Conversa aberta ou a pendente, e nunca pede para acordá-la (não há `voltaParaAberta`)", () => {
    expect(destinoDaDigitadaNoAparelho(entrada({ aberta: { id: "c1", situacao: "aberta" } }))).toEqual({ acao: "usar", conversaId: "c1" });
    expect(destinoDaDigitadaNoAparelho(entrada({ aberta: { id: "c2", situacao: "pendente" } }))).toEqual({ acao: "usar", conversaId: "c2" });
  });

  it("a resolvida dentro da janela recebe a Mensagem SEM reabrir (a resposta 'até logo' não reabre o atendimento)", () => {
    const resolvida = { id: "c3", resolvidaEm: horasAtras(10), naLixeira: false };
    expect(destinoDaDigitadaNoAparelho(entrada({ ultimaResolvida: resolvida }))).toEqual({ acao: "usar", conversaId: "c3" });
    expect(destinoDaRecebida(entrada({ ultimaResolvida: resolvida }))).toEqual({ acao: "reabrir", conversaId: "c3" });
  });

  it("a resolvida fora da janela, ou na lixeira, não recebe: abre outra", () => {
    expect(destinoDaDigitadaNoAparelho(entrada({ ultimaResolvida: { id: "c4", resolvidaEm: horasAtras(80), naLixeira: false } }))).toEqual({ acao: "abrir" });
    expect(destinoDaDigitadaNoAparelho(entrada({ ultimaResolvida: { id: "c5", resolvidaEm: horasAtras(1), naLixeira: true } }))).toEqual({ acao: "abrir" });
  });

  it("os dois lados do limite da janela: exatamente na hora ainda usa, um milissegundo depois não", () => {
    const naHora = { id: "c6", resolvidaEm: horasAtras(72), naLixeira: false };
    expect(destinoDaDigitadaNoAparelho(entrada({ ultimaResolvida: naHora }))).toEqual({ acao: "usar", conversaId: "c6" });
    const passou = { id: "c7", resolvidaEm: new Date(AGORA - 72 * 3_600_000 - 1).toISOString(), naLixeira: false };
    expect(destinoDaDigitadaNoAparelho(entrada({ ultimaResolvida: passou }))).toEqual({ acao: "abrir" });
  });

  it("a aberta vence a resolvida", () => {
    expect(
      destinoDaDigitadaNoAparelho(entrada({ aberta: { id: "ca", situacao: "aberta" }, ultimaResolvida: { id: "cr", resolvidaEm: horasAtras(1), naLixeira: false } })),
    ).toEqual({ acao: "usar", conversaId: "ca" });
  });
});

describe("contatoDaRecebida (RN-CON-13)", () => {
  it("o Contato ativo fica como está", () => {
    expect(contatoDaRecebida("ativo")).toEqual({ acao: "manter" });
  });

  it("o Contato arquivado volta a ativo", () => {
    expect(contatoDaRecebida("arquivado")).toEqual({ acao: "reativar" });
  });

  it("o Contato na lixeira volta a ativo", () => {
    expect(contatoDaRecebida("na_lixeira")).toEqual({ acao: "reativar" });
  });

  it("o Contato mesclado é recusado: o Identificador dele vive no sobrevivente", () => {
    expect(contatoDaRecebida("mesclado")).toEqual({ acao: "recusar" });
  });
});

describe("JANELA_DE_REABERTURA_PADRAO_HORAS", () => {
  it("é o padrão do seed, 72 h", () => {
    expect(JANELA_DE_REABERTURA_PADRAO_HORAS).toBe(72);
  });
});

describe("destinoDoFio (D-17-15)", () => {
  it("a Conversa aberta recebe o e-mail como está", () => {
    expect(destinoDoFio({ id: "c1", situacao: "aberta", estado: "ativa" })).toEqual({ acao: "usar", conversaId: "c1", voltaParaAberta: false });
  });

  it("a pendente é usada e volta a aberta", () => {
    expect(destinoDoFio({ id: "c1", situacao: "pendente", estado: "ativa" })).toEqual({ acao: "usar", conversaId: "c1", voltaParaAberta: true });
  });

  it("a resolvida reabre, sem olhar a janela de reabertura nem o Contato", () => {
    expect(destinoDoFio({ id: "c1", situacao: "resolvida", estado: "ativa" })).toEqual({ acao: "reabrir", conversaId: "c1" });
  });

  it("a Conversa na lixeira nunca reabre: cai na regra do par", () => {
    expect(destinoDoFio({ id: "c1", situacao: "resolvida", estado: "na_lixeira" })).toEqual({ acao: "seguir_regra_do_par" });
    expect(destinoDoFio({ id: "c1", situacao: "aberta", estado: "na_lixeira" })).toEqual({ acao: "seguir_regra_do_par" });
  });
});

describe("destinoDaMensagemNoGrupo (Sessão 6, 6.6.5: uma Conversa por Grupo e Canal)", () => {
  it("sem Conversa do Grupo, abre uma: aberta quando o Canal atende Grupos, resolvida quando não atende", () => {
    expect(destinoDaMensagemNoGrupo({ conversa: null, gruposHabilitados: true, digitadaNoAparelho: false })).toEqual({ acao: "abrir", situacao: "aberta" });
    expect(destinoDaMensagemNoGrupo({ conversa: null, gruposHabilitados: false, digitadaNoAparelho: false })).toEqual({ acao: "abrir", situacao: "resolvida" });
    expect(destinoDaMensagemNoGrupo({ conversa: null, gruposHabilitados: true, digitadaNoAparelho: true })).toEqual({ acao: "abrir", situacao: "aberta" });
  });

  it("a aberta recebe sem mudar; a pendente volta a aberta, menos pela Mensagem digitada no celular", () => {
    expect(destinoDaMensagemNoGrupo({ conversa: { id: "g1", situacao: "aberta" }, gruposHabilitados: true, digitadaNoAparelho: false })).toEqual({ acao: "usar", conversaId: "g1", voltaParaAberta: false });
    expect(destinoDaMensagemNoGrupo({ conversa: { id: "g1", situacao: "pendente" }, gruposHabilitados: true, digitadaNoAparelho: false })).toEqual({ acao: "usar", conversaId: "g1", voltaParaAberta: true });
    expect(destinoDaMensagemNoGrupo({ conversa: { id: "g1", situacao: "pendente" }, gruposHabilitados: true, digitadaNoAparelho: true })).toEqual({ acao: "usar", conversaId: "g1", voltaParaAberta: false });
  });

  it("a resolvida reabre só quando o Canal atende Grupos e a Mensagem veio de um participante; sem janela de reabertura", () => {
    expect(destinoDaMensagemNoGrupo({ conversa: { id: "g1", situacao: "resolvida" }, gruposHabilitados: true, digitadaNoAparelho: false })).toEqual({ acao: "reabrir", conversaId: "g1" });
    expect(destinoDaMensagemNoGrupo({ conversa: { id: "g1", situacao: "resolvida" }, gruposHabilitados: false, digitadaNoAparelho: false })).toEqual({ acao: "usar", conversaId: "g1", voltaParaAberta: false });
    expect(destinoDaMensagemNoGrupo({ conversa: { id: "g1", situacao: "resolvida" }, gruposHabilitados: true, digitadaNoAparelho: true })).toEqual({ acao: "usar", conversaId: "g1", voltaParaAberta: false });
  });
});
