// @vitest-environment jsdom
/**
 * Terceira passada · P3-2 — a trilha do cabeçalho de tela (`TrilhaDoCabecalho`, o `path` do `PageHeader`).
 *
 * r2-crm-1-02: a trilha de três níveis dos formulários de conexão cortava em 256 px ("Conectar C…") com o cabeçalho
 * vazio à direita, e nada dizia o resto. Agora o teto é o token `--trilha-max-w` e o `title` traz o texto inteiro só
 * quando corta. U-180 (2): a linha da trilha é a do alvo (`--alvo-minimo`, 24 px) e cada link é um `inline-block` com a
 * linha do `app-meta` e o respiro que a completa até o alvo (o respiro num link inline dava 19 a 21 px: a caixa de um
 * inline tem a altura da letra, não a da linha). A medida de verdade é de um navegador (CONTEXT.md, P3-2); aqui, as
 * regras e a conta em cada degrau.
 *
 * No molde de `design/texto-truncado.test.tsx`: o jsdom não tem layout, as medidas vêm de getters no protótipo e o
 * ResizeObserver é um dublê que guarda o callback.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import Link from "next/link";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TrilhaDoCabecalho } from "./trilha-do-cabecalho";
import { PageHeader } from "./ui";

const MEDIDAS = ["scrollWidth", "clientWidth"] as const;
type Medida = (typeof MEDIDAS)[number];
let medidas: Record<Medida, number>;

function dublarMedidas() {
  for (const nome of MEDIDAS) {
    Object.defineProperty(HTMLElement.prototype, nome, { configurable: true, get: () => medidas[nome] });
  }
}

function soltarMedidas() {
  for (const nome of MEDIDAS) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[nome];
}

class ObservadorDeTamanho {
  static instancias: ObservadorDeTamanho[] = [];
  constructor(readonly avisar: () => void) {
    ObservadorDeTamanho.instancias.push(this);
  }
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** A trilha dos formulários de conexão: três níveis, o último é o link de volta para a escolha do provedor. */
function TrilhaDaConexao({ ultimo = "Conectar Canal" }: { readonly ultimo?: string }) {
  return (
    <>
      <Link href="/crm/caixa-de-entrada">Caixa de Entrada</Link> › <Link href="/crm/caixa-de-entrada/configuracoes">Configurações</Link> ›{" "}
      <Link href="/crm/caixa-de-entrada/configuracoes/canais/conectar">{ultimo}</Link>
    </>
  );
}
const INTEIRA = "Caixa de Entrada › Configurações › Conectar Canal";

const trilha = () => document.querySelector<HTMLElement>(".trilha-do-cabecalho");

afterEach(() => {
  cleanup();
  soltarMedidas();
  vi.unstubAllGlobals();
});

describe("TrilhaDoCabecalho — o texto inteiro só quando corta (r2-crm-1-02)", () => {
  it("no jsdom puro (tudo 0, sem ResizeObserver): sem title, com a classe do teto e sem o max-w-64 de antes", () => {
    render(
      <TrilhaDoCabecalho>
        <TrilhaDaConexao />
      </TrilhaDoCabecalho>,
    );
    const no = trilha();
    expect(no).not.toBeNull();
    expect(no?.hasAttribute("title")).toBe(false);
    expect(no?.classList.contains("max-w-64")).toBe(false);
    expect(no?.classList.contains("truncate")).toBe(true);
    // Abaixo de `md` ela continua escondida, como antes.
    expect(no?.classList.contains("hidden")).toBe(true);
    expect(no?.classList.contains("md:block")).toBe(true);
  });

  describe("com medidas", () => {
    beforeEach(() => {
      medidas = { scrollWidth: 420, clientWidth: 384 };
      dublarMedidas();
      ObservadorDeTamanho.instancias = [];
      vi.stubGlobal("ResizeObserver", ObservadorDeTamanho);
    });

    it("corta: o title tem a trilha inteira, com os separadores e sem as quebras do JSX", () => {
      render(
        <TrilhaDoCabecalho>
          <TrilhaDaConexao />
        </TrilhaDoCabecalho>,
      );
      expect(trilha()?.getAttribute("title")).toBe(INTEIRA);
    });

    it("cabe: sem title; passa a cortar (o ResizeObserver avisa): ganha o title; volta a caber: perde", () => {
      medidas = { scrollWidth: 266, clientWidth: 384 };
      render(
        <TrilhaDoCabecalho>
          <TrilhaDaConexao />
        </TrilhaDoCabecalho>,
      );
      expect(trilha()?.hasAttribute("title")).toBe(false);
      medidas = { scrollWidth: 266, clientWidth: 200 };
      act(() => {
        for (const ro of ObservadorDeTamanho.instancias) ro.avisar();
      });
      expect(trilha()?.getAttribute("title")).toBe(INTEIRA);
      medidas = { scrollWidth: 266, clientWidth: 300 };
      act(() => {
        for (const ro of ObservadorDeTamanho.instancias) ro.avisar();
      });
      expect(trilha()?.hasAttribute("title")).toBe(false);
    });

    it("a trilha que muda de texto no teto (a largura não muda) atualiza o title pelo MutationObserver", async () => {
      const tela = render(
        <TrilhaDoCabecalho>
          <TrilhaDaConexao />
        </TrilhaDoCabecalho>,
      );
      expect(trilha()?.getAttribute("title")).toBe(INTEIRA);
      await act(async () => {
        tela.rerender(
          <TrilhaDoCabecalho>
            <TrilhaDaConexao ultimo="Conectar o WhatsApp oficial" />
          </TrilhaDoCabecalho>,
        );
        await Promise.resolve();
      });
      expect(trilha()?.getAttribute("title")).toBe("Caixa de Entrada › Configurações › Conectar o WhatsApp oficial");
    });
  });
});

describe("o PageHeader usa a trilha nova (r2-crm-1-02, U-180)", () => {
  it("o `path` vira a TrilhaDoCabecalho, e os links dela moram dentro da classe do alvo de 24 px", () => {
    render(<PageHeader title="Conectar o e-mail" path={<TrilhaDaConexao />} />);
    const no = trilha() as HTMLElement;
    expect(no.closest("header")).not.toBeNull();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    for (const link of links) expect(link.closest(".trilha-do-cabecalho")).toBe(no);
  });

  it("U-063: o selo do PageHeader fica fora do nome do título", () => {
    render(<PageHeader title="Etapa de teste" path={<TrilhaDaConexao />} seal={<span className="selo">Aberto</span>} />);
    const titulo = screen.getByRole("heading", { level: 1, name: "Etapa de teste" });
    expect(titulo.textContent).toBe("Etapa de teste");
    expect(titulo.closest("header")?.textContent).toContain("Aberto");
    // A trilha não entra no título.
    expect(titulo.contains(trilha())).toBe(false);
  });
});

describe("o CSS da trilha: o teto e o alvo por token (r2-crm-1-02, U-180)", () => {
  const ler = (arquivo: string) =>
    readFileSync(join(import.meta.dirname, "..", "..", "estilos", arquivo), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  /** As declarações das regras com este seletor exato (dentro de `@layer` também). */
  const declaracoesDe = (css: string, seletor: string): Map<string, string> => {
    const saida = new Map<string, string>();
    for (const m of css.matchAll(/([^{};]+)\{([^{}]*)\}/g)) {
      if ((m[1] ?? "").replace(/\s+/g, " ").trim() !== seletor) continue;
      for (const parte of (m[2] ?? "").split(";")) {
        const i = parte.indexOf(":");
        if (i > 0) saida.set(parte.slice(0, i).trim(), parte.slice(i + 1).trim());
      }
    }
    return saida;
  };

  it("o teto é o token --trilha-max-w (24rem na raiz, maior nos degraus), não um utilitário de 256 px", () => {
    const componentes = ler("componentes.css");
    expect(declaracoesDe(componentes, ".trilha-do-cabecalho").get("max-width")).toBe("var(--trilha-max-w)");
    const tokens = ler("tokens.css");
    expect(tokens).toMatch(/--trilha-max-w:\s*24rem;/);
    const nosDegraus = [...tokens.matchAll(/--trilha-max-w:\s*([\d.]+)rem;/g)].map((m) => Number(m[1]));
    expect(nosDegraus).toEqual([24, 26, 28.5, 30.5]);
  });

  it("U-180 (2): a linha da trilha é a do alvo, e cada link é um inline-block com a linha do app-meta e o respiro até --alvo-minimo", () => {
    const componentes = ler("componentes.css");
    const daTrilha = declaracoesDe(componentes, ".trilha-do-cabecalho");
    expect(daTrilha.get("line-height")).toBe("var(--alvo-minimo)");
    // A trilha não tem respiro próprio: a altura dela é a linha do alvo, e o cabeçalho continua com 44 px.
    expect(daTrilha.has("padding-block")).toBe(false);
    const doLink = declaracoesDe(componentes, ".trilha-do-cabecalho a");
    // Um link inline tem a caixa da altura da letra (uns 1,21em), não a da linha: só uma caixa de bloco soma linha e respiro.
    expect(doLink.get("display")).toBe("inline-block");
    expect(doLink.get("vertical-align")).toBe("top");
    expect(doLink.get("line-height")).toBe("var(--app-xs-lh)");
    expect(doLink.get("padding-block")).toBe("calc((var(--alvo-minimo) - var(--app-xs-lh)) / 2)");
    // A regra de antes, o respiro dado à trilha e ao link inline juntos, saiu.
    expect(declaracoesDe(componentes, ".trilha-do-cabecalho, .trilha-do-cabecalho a").size).toBe(0);
    expect(ler("tokens.css")).toMatch(/--alvo-minimo:\s*1\.5rem;/);
  });

  it("U-180 (2): em todo degrau a linha do app-meta cabe no alvo, e a caixa do link (linha mais respiro) dá 24 px", () => {
    const tokens = ler("tokens.css");
    const emPx = (rem: string | undefined) => Number(rem) * 16;
    const alvo = emPx(/--alvo-minimo:\s*([\d.]+)rem;/.exec(tokens)?.[1]);
    // A linha do `app-meta` na raiz e nos três degraus (12, 13 e 14 px de letra).
    const linhas = [...tokens.matchAll(/--app-xs-lh:\s*([\d.]+)rem;/g)].map((m) => emPx(m[1]));
    expect(alvo).toBe(24);
    expect(linhas).toEqual([16, 18, 20, 22]);
    for (const linha of linhas) {
      const respiro = (alvo - linha) / 2;
      // Um respiro negativo viraria 0 no navegador, e o link ficaria com a linha só.
      expect(respiro, `linha de ${linha} px`).toBeGreaterThanOrEqual(0);
      expect(linha + 2 * respiro).toBe(24);
    }
  });
});
