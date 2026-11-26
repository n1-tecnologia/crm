// @vitest-environment jsdom
/**
 * Terceira passada · P3-4 (U-166): `useConsultaDeMidia`, a consulta de mídia como estado do React. Sem `matchMedia` (o
 * servidor, o jsdom) vale o retrato `semMedida` (a tela larga, por padrão); com ele, o que a consulta casa agora, e o
 * desenho acompanha quando ela troca de lado.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { CONSULTA_DA_TELA_LARGA, useConsultaDeMidia } from "./consulta-de-midia";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Sonda({ consulta = CONSULTA_DA_TELA_LARGA, semMedida }: { readonly consulta?: string; readonly semMedida?: boolean }) {
  // `undefined` cai no padrão do gancho (a tela larga).
  const casa = useConsultaDeMidia(consulta, semMedida);
  return <output data-testid="sonda">{casa ? "casa" : "não casa"}</output>;
}

/** Um `matchMedia` de mentira: `casa` diz se a consulta casa, e `trocar` muda isso e avisa quem assinou. */
function dubleDoMatchMedia(casaNoComeco: boolean) {
  let casa = casaNoComeco;
  const ouvintes = new Set<() => void>();
  const pedidas: string[] = [];
  vi.stubGlobal("matchMedia", (consulta: string) => {
    pedidas.push(consulta);
    return {
      get matches() {
        return casa;
      },
      media: consulta,
      addEventListener: (_tipo: string, ouvinte: () => void) => ouvintes.add(ouvinte),
      removeEventListener: (_tipo: string, ouvinte: () => void) => ouvintes.delete(ouvinte),
    };
  });
  return {
    pedidas,
    ouvintes,
    trocar(proxima: boolean) {
      casa = proxima;
      for (const ouvinte of [...ouvintes]) ouvinte();
    },
  };
}

describe("useConsultaDeMidia (U-166)", () => {
  it("sem `matchMedia` (o jsdom, como o servidor), vale o retrato da tela larga", () => {
    expect(typeof window.matchMedia).toBe("undefined");
    render(<Sonda />);
    expect(screen.getByTestId("sonda").textContent).toBe("casa");
  });

  it("o retrato sem medida pode ser o outro, quando quem chama pede", () => {
    render(<Sonda semMedida={false} />);
    expect(screen.getByTestId("sonda").textContent).toBe("não casa");
  });

  it("no servidor, o HTML sai com o retrato sem medida, mesmo que o navegador fosse estreito", () => {
    dubleDoMatchMedia(false);
    expect(renderToString(<Sonda />)).toContain("casa");
    expect(renderToString(<Sonda />)).not.toContain("não casa");
  });

  it("com `matchMedia`, diz o que a consulta casa agora e acompanha a troca de lado, e solta o ouvinte ao desmontar", () => {
    const duble = dubleDoMatchMedia(false);
    const { unmount } = render(<Sonda />);
    expect(screen.getByTestId("sonda").textContent).toBe("não casa");
    expect(duble.pedidas).toContain("(min-width: 40rem)");
    act(() => duble.trocar(true));
    expect(screen.getByTestId("sonda").textContent).toBe("casa");
    act(() => duble.trocar(false));
    expect(screen.getByTestId("sonda").textContent).toBe("não casa");
    expect(duble.ouvintes.size).toBeGreaterThan(0);
    unmount();
    expect(duble.ouvintes.size).toBe(0);
  });
});
