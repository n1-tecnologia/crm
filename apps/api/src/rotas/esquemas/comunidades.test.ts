/**
 * `esquemas/comunidades.ts` — testes puros, sem banco, sem `buildApp`: só a
 * FORMA dos argumentos, nunca regra de negócio. Desde a Sessão 6 só o ciclo de
 * vida da Comunidade segue em `OPERACOES`: as externas gravam o que o provedor
 * respondeu e a Evolution 2.4 não tem rota de Comunidade (6.1.2).
 */

import { describe, expect, it } from "vitest";
import { COMUNIDADES } from "./comunidades";

const viaJson = (args: unknown[]): unknown[] => JSON.parse(JSON.stringify(args)) as unknown[];

describe("esquemas/comunidades — a forma dos args de ferramentas/comunidades.ts", () => {
  it("(a) cobertura — as 4 chaves de ferramentas/comunidades.ts que seguem em registro.ts", () => {
    expect(Object.keys(COMUNIDADES).sort()).toEqual(["arquivarComunidade", "enviarComunidadeALixeira", "restaurarComunidade", "restaurarComunidadeDaLixeira"]);
  });

  it("(b) formas literais do web passam", () => {
    expect(COMUNIDADES.arquivarComunidade.safeParse(viaJson(["com_1"])).success).toBe(true);
    expect(COMUNIDADES.restaurarComunidade.safeParse(viaJson(["com_1"])).success).toBe(true);
    expect(COMUNIDADES.enviarComunidadeALixeira.safeParse(viaJson(["com_1"])).success).toBe(true);
    expect(COMUNIDADES.restaurarComunidadeDaLixeira.safeParse(viaJson(["com_1"])).success).toBe(true);
  });

  it("(c) formas hostis caem", () => {
    expect(COMUNIDADES.arquivarComunidade.safeParse(viaJson([])).success).toBe(false);
    expect(COMUNIDADES.arquivarComunidade.safeParse(viaJson([1])).success).toBe(false);
    expect(COMUNIDADES.restaurarComunidade.safeParse(viaJson(["com_1", "extra"])).success).toBe(false);
  });
});
