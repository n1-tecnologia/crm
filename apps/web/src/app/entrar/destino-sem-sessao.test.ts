/**
 * Segunda passada · G5 (U-013, U-062): o destino de quem chega sem sessão.
 */

import { describe, expect, it } from "vitest";
import { destinoSemSessao } from "./destino-sem-sessao";

const busca = (texto = "") => new URLSearchParams(texto);

describe("destinoSemSessao", () => {
  it("/login (o protótipo) vai à entrada de verdade, sem `para`", () => {
    expect(destinoSemSessao("/login", busca())).toBe("/entrar");
  });

  it("a nova senha sem sessão (link vencido ou já usado) chega à entrada com o aviso, não muda", () => {
    expect(destinoSemSessao("/entrar/nova-senha", busca("tipo=recovery"))).toBe("/entrar?aviso=link-usado");
    expect(destinoSemSessao("/entrar/nova-senha", busca())).toBe("/entrar?aviso=link-usado");
  });

  it("o convite vencido diz para pedir outro a quem convidou", () => {
    expect(destinoSemSessao("/entrar/nova-senha", busca("tipo=invite"))).toBe("/entrar?aviso=convite-vencido");
  });

  it("as outras rotas voltam para onde a pessoa ia depois de entrar", () => {
    expect(destinoSemSessao("/", busca())).toBe("/entrar");
    expect(destinoSemSessao("/crm/negocios", busca("meus=1"))).toBe("/entrar?para=%2Fcrm%2Fnegocios");
  });
});
