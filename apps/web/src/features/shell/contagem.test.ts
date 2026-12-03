/**
 * Fechamento · Frente D (U-064) — a contagem em pt-BR: "1 Tarefa", "19 Conversas", "33.835 registros", "0 Equipes".
 * A regra do singular (só 1 e -1) NÃO é a do `Intl.PluralRules("pt-BR")`, que põe o 0 na categoria "one": o teste
 * prova as duas coisas, para que ninguém troque uma pela outra achando que dá no mesmo.
 */

import { describe, expect, it } from "vitest";
import type { Locale } from "@n1/dominio/types";
import { concordar, contagem, ehSingular, formatarNumero } from "./contagem";
import * as formato from "./format";

const PT_BR: Locale = { language: "pt-BR", currency: "BRL", timezone: "America/Sao_Paulo" };

describe("contagem (pura, pt-BR por padrão)", () => {
  it("os exemplos do achado", () => {
    expect(contagem(1, "Tarefa", "Tarefas")).toBe("1 Tarefa");
    expect(contagem(19, "Conversa", "Conversas")).toBe("19 Conversas");
    expect(contagem(33835, "registro", "registros")).toBe("33.835 registros");
    expect(contagem(0, "Equipe", "Equipes")).toBe("0 Equipes");
  });

  it("só 1 e -1 são singulares: o zero, o decimal e o resto vão no plural", () => {
    expect(contagem(-1, "Tarefa", "Tarefas")).toBe("-1 Tarefa");
    expect(contagem(2, "Tarefa", "Tarefas")).toBe("2 Tarefas");
    expect(contagem(1.5, "hora", "horas")).toBe("1,5 horas");
    expect(contagem(0.5, "hora", "horas")).toBe("0,5 horas");
    expect([0, 1, -1, 2, 1.5].map(ehSingular)).toEqual([false, true, true, false, false]);
  });

  it("NÃO é o Intl.PluralRules: pela CLDR do português, o 0 (e o 1,5) é 'one', e a tela quer o plural", () => {
    const regras = new Intl.PluralRules("pt-BR");
    expect(regras.select(0)).toBe("one");
    expect(regras.select(1.5)).toBe("one");
    expect(contagem(0, "Equipe", "Equipes")).toBe("0 Equipes");
  });

  it("concordar dá só a palavra, pela mesma regra (o verbo, o adjetivo)", () => {
    expect(concordar(1, "está", "estão")).toBe("está");
    expect(concordar(0, "está", "estão")).toBe("estão");
    expect(concordar(86, "Tarefa vencida", "Tarefas vencidas")).toBe("Tarefas vencidas");
  });

  it("o número segue o idioma pedido, e o padrão é o pt-BR", () => {
    expect(formatarNumero(1234)).toBe("1.234");
    expect(formatarNumero(-1234.5)).toBe("-1.234,5");
    expect(formatarNumero(1234, "en-US")).toBe("1,234");
    expect(contagem(33835, "registro", "registros", "en-US")).toBe("33,835 registros");
  });
});

describe("fmt.contagem (presa ao Locale do Espaço de Trabalho)", () => {
  it("formata o número no idioma do Locale e concorda pela mesma regra", () => {
    const fmt = formato.makeFormatters(PT_BR);
    expect(fmt.contagem(1, "Tarefa", "Tarefas")).toBe("1 Tarefa");
    expect(fmt.contagem(33835, "registro", "registros")).toBe("33.835 registros");
    expect(fmt.contagem(0, "Equipe", "Equipes")).toBe("0 Equipes");
    expect(formato.makeFormatters({ ...PT_BR, language: "en-US" }).contagem(33835, "registro", "registros")).toBe("33,835 registros");
  });

  it("format.ts reexporta as funções puras (para quem já o importa fora de componente)", () => {
    expect(formato.contagem).toBe(contagem);
    expect(formato.concordar).toBe(concordar);
    expect(formato.formatarNumero).toBe(formatarNumero);
  });
});
