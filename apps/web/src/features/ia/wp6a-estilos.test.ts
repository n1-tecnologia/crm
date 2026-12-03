/**
 * WP6a — o CSS do pacote que MUDA O DESENHO vale SÓ nas telas do pacote. O botão
 * sólido desligado neutro (o bloco WP6a, no fim de `controles.css`, fora de camada)
 * mudaria todo botão primário desligado do app, inclusive em telas de outros
 * pacotes, já revisadas com o desenho de antes. A área é marcada pelos layouts de
 * `/ia`, `/ferramentas` e `/paineis`, num invólucro `display: contents` (sem caixa e
 * sem nada que prenda um diálogo fixo, a Lei 2).
 *
 * A outra regra do pacote, o anel de foco e o sublinhado das abas da fileira que
 * rola, corrige um corte e não muda o desenho: na fusão dos pacotes ela saiu do
 * escopo e vale em toda tela (a mesma peça `Abas` está na Caixa de Entrada, em
 * Minhas Tarefas, na Lista, nas Configurações dos contêineres e no CRM), no fim de
 * `componentes.css`, também fora de camada.
 *
 * Terceira passada · P3-1 (U-083): a área do CRM entrou no escopo (o Enviar desligado da Caixa de Entrada sem o roxo
 * a 40 %), pelo quarto invólucro, o layout de `/crm`. É decisão aplicada, vetável pelo dono: desfazer é tirar a área
 * do `:is()` da regra e este layout.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (caminho: string): string => readFileSync(new URL(caminho, import.meta.url), "utf8");
const semComentarios = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

const ESCOPO = ':is([data-area="ia"], [data-area="ferramentas"], [data-area="paineis"], [data-area="crm"])';

/** O bloco do pacote: do comentário que o abre até o fim do arquivo (ele é acrescentado no fim). */
function blocoDoPacote(): string {
  const css = ler("../../estilos/controles.css");
  const inicio = css.indexOf("── WP6a · IA, Ferramentas e Painéis");
  expect(inicio).toBeGreaterThan(0);
  return semComentarios(css.slice(css.lastIndexOf("/*", inicio)));
}

/** Quantas chaves seguem abertas até aqui: 0 é fora de qualquer `@layer` (e de qualquer regra). */
const profundidade = (css: string): number => [...css].reduce((n, c) => (c === "{" ? n + 1 : c === "}" ? n - 1 : n), 0);

describe("o CSS do WP6a fica nas telas do pacote", () => {
  it("o bloco tem uma regra só, e ela começa pela área do pacote", () => {
    const seletores = [...blocoDoPacote().matchAll(/([^{}]+)\{/g)].map((m) => (m[1] ?? "").trim()).filter(Boolean);
    expect(seletores).toHaveLength(1);
    for (const seletor of seletores) expect(seletor.startsWith(ESCOPO), seletor).toBe(true);
  });

  it("o botão sólido desligado neutro existe, com a área na frente", () => {
    expect(blocoDoPacote()).toContain(`${ESCOPO} .btn.btn-solido:is(:disabled, [aria-disabled="true"]):not([aria-busy="true"])`);
  });

  it("os quatro layouts marcam a área num invólucro sem caixa", () => {
    for (const [arquivo, area] of [
      ["../../app/(shell)/ia/layout.tsx", "ia"],
      ["../../app/(shell)/ferramentas/layout.tsx", "ferramentas"],
      ["../../app/(shell)/paineis/layout.tsx", "paineis"],
      // Terceira passada · P3-1 (U-083): o CRM inteiro, pelo layout de `/crm`.
      ["../../app/(shell)/crm/layout.tsx", "crm"],
    ] as const) {
      const fonte = ler(arquivo);
      expect(fonte, arquivo).toContain(`<div className="contents" data-area="${area}">`);
    }
  });

  it("Terceira passada · P3-1 (U-083): o invólucro do CRM não prende diálogo fixo (Lei 2) nem é componente cliente", () => {
    const fonte = semComentarios(ler("../../app/(shell)/crm/layout.tsx"));
    // Sem caixa e sem nada que vire bloco de contenção de um `fixed`: só o `contents` e a marca da área.
    expect(fonte).not.toMatch(/transform|overflow|container|filter|contain|will-change/);
    expect(fonte).not.toContain('"use client"');
    expect(fonte.match(/className=/g) ?? []).toHaveLength(1);
  });
});

describe("as abas da fileira que rola valem em toda tela (fusão dos pacotes)", () => {
  it("o anel por dentro e o sublinhado na borda moram em componentes.css, fora de camada e sem a área do pacote", () => {
    const css = semComentarios(ler("../../estilos/componentes.css"));
    for (const seletor of ['[role="tablist"].sem-barra [role="tab"]:focus-visible', '[role="tablist"].sem-barra .sublinhado::after', "[data-abas-mais] .sublinhado::after"]) {
      const onde = css.indexOf(seletor);
      expect(onde, seletor).toBeGreaterThan(0);
      // Fora de camada: o `:focus-visible` global (tokens.css) também é, e venceria uma regra de dentro da camada.
      expect(profundidade(css.slice(0, onde)), seletor).toBe(0);
    }
    expect(css).not.toContain(`${ESCOPO} [role="tablist"]`);
    // O bloco do pacote não repete a regra das abas.
    expect(blocoDoPacote()).not.toContain('[role="tablist"]');
  });
});
