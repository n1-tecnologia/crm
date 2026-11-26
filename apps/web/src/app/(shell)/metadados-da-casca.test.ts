/**
 * Terceira passada · P3-2 (U-063) — o grupo `(shell)` não tem título no metadata.
 *
 * O título da aba das telas da casca é da casca (`TituloDaAba`, um `<title>` do React que troca o texto a cada tela).
 * Com o "N1 Digital" do metadata da raiz valendo também aqui, o Next punha um segundo `<title>` gerido pelo React,
 * montado de novo a cada navegação NA FRENTE do da casca: a aba voltava a "N1 Digital" e sobrava um título velho no
 * head (a r2 mediu `[N1 Digital, Notificações · N1 Digital]` depois de navegar). O layout é um Server Component com
 * leituras de servidor: elas são dubladas, porque aqui só interessa o que ele exporta.
 */

import { describe, expect, it, vi } from "vitest";
import { resolveTitle } from "next/dist/lib/metadata/resolvers/resolve-title";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/autenticacao/sessao", () => ({ usuarioAtual: vi.fn() }));
vi.mock("@/dados/estado-inicial", () => ({ carregarEstadoInicial: vi.fn() }));
vi.mock("@/dados/sessao-provider", () => ({ SessaoProvider: () => null }));
vi.mock("@/design/esqueletos", () => ({ EsqueletoDaCasca: () => null }));
vi.mock("@/features/shell/app-shell", () => ({ AppShell: () => null }));
vi.mock("@/features/shell/servidor-indisponivel", () => ({ ServidorIndisponivel: () => null }));

import { metadata } from "./layout";

describe("o metadata do grupo (shell) (Terceira passada · P3-2, U-063)", () => {
  it("declara o título nulo, e não herda o «N1 Digital» da raiz", () => {
    expect(Object.hasOwn(metadata, "title")).toBe(true);
    expect(metadata.title).toBeNull();
  });

  it("com o título nulo, o Next resolve um título vazio, que não gera <title> nenhum (o da casca fica sozinho no head)", () => {
    // O mesmo resolvedor que o Next usa ao juntar o metadata dos segmentos; `createMetadataElements` só desenha o
    // `<title>` com `absolute` não vazio. Uma troca de versão do Next que mude isso volta a pôr dois títulos no head.
    expect(resolveTitle(metadata.title, null).absolute).toBe("");
    expect(resolveTitle(metadata.title, "%s · N1 Digital").absolute).toBe("");
    // O contraponto: um título herdado gera texto (e, com ele, o `<title>` do Next na frente do da casca).
    expect(resolveTitle("N1 Digital", null).absolute).toBe("N1 Digital");
  });
});
