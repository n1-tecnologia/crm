/**
 * `esquemas/grupos.ts` — testes puros, sem banco, sem `buildApp`: só a FORMA
 * dos argumentos, nunca regra de negócio. Provam duas coisas: (1) as formas
 * hostis que motivaram CR-02 caem (chave desconhecida, tipo errado,
 * `Captacao.estado` fora do catálogo); (2) as formas LITERAIS que `apps/web`
 * manda hoje continuam passando. Desde a Sessão 6 só ficam aqui as operações
 * de Grupo que não mexem no WhatsApp (as outras são rotas de `../ferramentas.ts`).
 */

import { describe, expect, it } from "vitest";
import { GRUPOS } from "./grupos";

const viaJson = (args: unknown[]): unknown[] => JSON.parse(JSON.stringify(args)) as unknown[];

describe("esquemas/grupos — a forma dos args de ferramentas/grupos.ts", () => {
  it("(a) cobertura — as 10 chaves de ferramentas/grupos.ts que seguem em registro.ts", () => {
    const esperadas = [
      "definirCanalDoGrupo",
      "editarCaptacaoDoGrupo",
      "ativarCaptacao",
      "inativarCaptacao",
      "zerarCliques",
      "arquivarGrupo",
      "restaurarGrupo",
      "enviarGrupoALixeira",
      "restaurarGrupoDaLixeira",
      "enviarMensagemAoGrupo",
    ].sort();
    expect(Object.keys(GRUPOS).sort()).toEqual(esperadas);
  });

  it("(b) formas literais do web passam", () => {
    expect(GRUPOS.definirCanalDoGrupo.safeParse(viaJson(["grp_1", "cnl_2"])).success).toBe(true);
    expect(GRUPOS.editarCaptacaoDoGrupo.safeParse(viaJson(["grp_1", { estado: "inativa" }])).success).toBe(true);
    expect(GRUPOS.editarCaptacaoDoGrupo.safeParse(viaJson(["grp_1", {}])).success).toBe(true);
    expect(GRUPOS.ativarCaptacao.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.inativarCaptacao.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.zerarCliques.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.arquivarGrupo.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.restaurarGrupo.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.enviarGrupoALixeira.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.restaurarGrupoDaLixeira.safeParse(viaJson(["grp_1"])).success).toBe(true);
    expect(GRUPOS.enviarMensagemAoGrupo.safeParse(viaJson(["grp_1", { content: "oi" }])).success).toBe(true);
    expect(
      GRUPOS.enviarMensagemAoGrupo.safeParse(
        viaJson(["grp_1", { content: "oi", templateProviderId: "tpl_1", actor: { kind: "agent", id: "agt_1" }, delegate: { kind: "member", id: "mem_1" } }]),
      ).success,
    ).toBe(true);
  });

  it("(c) formas hostis caem", () => {
    expect(GRUPOS.editarCaptacaoDoGrupo.safeParse(viaJson(["grp_1"])).success).toBe(false);
    expect(GRUPOS.editarCaptacaoDoGrupo.safeParse(viaJson(["grp_1", { estado: "pendente" }])).success).toBe(false);
    expect(GRUPOS.enviarMensagemAoGrupo.safeParse(viaJson(["grp_1", { content: 1 }])).success).toBe(false);
    expect(GRUPOS.enviarMensagemAoGrupo.safeParse(viaJson(["grp_1", { content: "oi", actor: { kind: "robo", id: "x" } }])).success).toBe(false);
    expect(GRUPOS.definirCanalDoGrupo.safeParse(viaJson(["grp_1"])).success).toBe(false);
  });

  it("(d) Sessão 6 — o que mexe no WhatsApp não tem esquema aqui: `POST /operacoes` não o alcança", () => {
    for (const nome of ["criarGrupo", "importarGruposDoCanal", "sincronizarGrupo", "editarGrupo", "regenerarLinkDeConvite", "enviarLinkDeConvite", "adicionarParticipantes", "removerParticipante", "promoverParticipante", "rebaixarParticipante", "sairDoGrupo", "aprovarPedidoDeEntrada", "recusarPedidoDeEntrada"]) {
      expect(Object.keys(GRUPOS)).not.toContain(nome);
    }
  });
});
