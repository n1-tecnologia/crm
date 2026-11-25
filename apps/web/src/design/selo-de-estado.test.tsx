// @vitest-environment jsdom
/**
 * Fechamento · Frente B (U-272): o selo de estado concorda com o registro.
 *
 * O `StateSeal` escrevia "arquivado" para toda família ("Lista B arquivado", "Habilidade arquivado", "Coleção
 * arquivado"), ao lado de textos da própria tela que já diziam "Lista arquivada". Agora o gênero é obrigatório: cada
 * chamador diz o do substantivo que a tela usa, e o tipo não deixa um chamador novo esquecer (a linha com
 * `@ts-expect-error` abaixo quebra o `typecheck` se a prop virar opcional).
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { rotuloDoSelo, StateSeal } from "./components";

afterEach(() => cleanup());

describe("StateSeal e o gênero (U-272)", () => {
  it("SE1. arquivado concorda: «arquivada» para a Lista, «arquivado» para o Espaço", () => {
    const { unmount } = render(<StateSeal state="arquivado" genero="feminino" />);
    expect(screen.getByText("arquivada")).toBeTruthy();
    expect(screen.queryByText("arquivado")).toBeNull();
    unmount();
    render(<StateSeal state="arquivado" genero="masculino" />);
    expect(screen.getByText("arquivado")).toBeTruthy();
  });

  it("SE2. cada estado que flexiona tem as duas formas; o que não flexiona é igual nos dois", () => {
    const esperado: Record<string, readonly [string, string]> = {
      arquivado: ["arquivado", "arquivada"],
      mesclado: ["mesclado", "mesclada"],
      pausado: ["pausado", "pausada"],
      suspenso: ["suspenso", "suspensa"],
      encerrado: ["encerrado", "encerrada"],
      removido: ["removido", "removida"],
      naLixeira: ["na lixeira", "na lixeira"],
      pendente: ["pendente", "pendente"],
      rascunho: ["rascunho", "rascunho"],
    };
    for (const [estado, [masculino, feminino]] of Object.entries(esperado)) {
      expect(rotuloDoSelo(estado, "masculino"), estado).toBe(masculino);
      expect(rotuloDoSelo(estado, "feminino"), estado).toBe(feminino);
    }
  });

  it("SE3. ativo e o estado sem selo não desenham nada", () => {
    const { container } = render(
      <>
        <StateSeal state="ativo" genero="feminino" />
        <StateSeal state="conectada" genero="masculino" />
      </>,
    );
    expect(container.textContent).toBe("");
    expect(rotuloDoSelo("ativo", "feminino")).toBeUndefined();
    expect(rotuloDoSelo("conectada", "masculino")).toBeUndefined();
  });

  it("SE4. o gênero é obrigatório no tipo", () => {
    // @ts-expect-error U-272: sem o gênero, o selo voltaria a escolher sozinho (e sempre no masculino).
    render(<StateSeal state="arquivado" />);
    // Sem o gênero o rótulo nem existe: nada de "arquivado" por padrão.
    expect(screen.queryByText("arquivado")).toBeNull();
  });
});
