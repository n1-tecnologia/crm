/**
 * WP6a — o CSS do pacote vale SÓ nas telas do pacote. O botão sólido desligado
 * neutro e o anel de foco das abas por dentro (o bloco WP6a, no fim de
 * `controles.css`, fora de camada) mudariam todo botão primário desligado e toda
 * fileira de abas do app, inclusive em telas de outros pacotes, já revisadas com o
 * desenho de antes. A área é marcada pelos layouts de `/ia`, `/ferramentas` e
 * `/paineis`, num invólucro `display: contents` (sem caixa e sem nada que prenda um
 * diálogo fixo, a Lei 2).
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const ler = (caminho: string): string => readFileSync(new URL(caminho, import.meta.url), "utf8");
const semComentarios = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, "");

const ESCOPO = ':is([data-area="ia"], [data-area="ferramentas"], [data-area="paineis"])';

/** O bloco do pacote: do comentário que o abre até o fim do arquivo (ele é acrescentado no fim). */
function blocoDoPacote(): string {
  const css = ler("../../estilos/controles.css");
  const inicio = css.indexOf("── WP6a · IA, Ferramentas e Painéis");
  expect(inicio).toBeGreaterThan(0);
  return semComentarios(css.slice(css.lastIndexOf("/*", inicio)));
}

describe("o CSS do WP6a fica nas telas do pacote", () => {
  it("toda regra do bloco começa pela área do pacote", () => {
    const seletores = [...blocoDoPacote().matchAll(/([^{}]+)\{/g)].map((m) => (m[1] ?? "").trim()).filter(Boolean);
    expect(seletores.length).toBeGreaterThanOrEqual(3);
    for (const seletor of seletores) expect(seletor.startsWith(ESCOPO), seletor).toBe(true);
  });

  it("o botão sólido desligado neutro existe, com a área na frente", () => {
    expect(blocoDoPacote()).toContain(`${ESCOPO} .btn.btn-solido:is(:disabled, [aria-disabled="true"]):not([aria-busy="true"])`);
  });

  it("os três layouts marcam a área num invólucro sem caixa", () => {
    for (const [arquivo, area] of [
      ["../../app/(shell)/ia/layout.tsx", "ia"],
      ["../../app/(shell)/ferramentas/layout.tsx", "ferramentas"],
      ["../../app/(shell)/paineis/layout.tsx", "paineis"],
    ] as const) {
      const fonte = ler(arquivo);
      expect(fonte, arquivo).toContain(`<div className="contents" data-area="${area}">`);
    }
  });
});
