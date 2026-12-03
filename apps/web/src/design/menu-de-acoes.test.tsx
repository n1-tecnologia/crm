// @vitest-environment jsdom
/**
 * Terceira passada · P3-4: o `ActionMenu` (o ⋯ de todo o app).
 *
 * - U-166: os itens podem vir de uma FUNÇÃO, chamada só com o menu aberto. O ⋯ de cada linha da lente financeira e de
 *   cada cartão do Quadro montava a lista (com uma pergunta ao domínio por Status) a cada desenho da página, aberto ou não.
 * - U-026: aberto pelo clique, o foco fica no gatilho; a seta para baixo e o Home nele entram no primeiro item, a seta
 *   para cima e o End no último, sempre com o `preventDefault` (a seta ia ao navegador, que rolava a coluna do popup e
 *   levava o ⋯ para baixo do cabeçalho). Fechado, a seta continua abrindo o menu e entrando nele (o R1 do WP1).
 */

import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ActionMenu, type ItemDeMenu } from "./components";

afterEach(() => cleanup());

const ITENS: ItemDeMenu[] = [
  { label: "Primeiro", onSelect: () => undefined },
  { label: "Do meio", onSelect: () => undefined, disabledReason: "Não agora." },
  { label: "Último", onSelect: () => undefined },
];

const gatilho = () => screen.getByRole("button", { name: "Ações" });
const itens = () => screen.getAllByRole("menuitem");

describe("ActionMenu: os itens numa função, montados só com o menu aberto (U-166)", () => {
  it("fechado, a função não roda; aberto, roda e desenha os itens; fechado de novo, não roda mais", () => {
    const montarItens = vi.fn(() => ITENS);
    render(<ActionMenu items={montarItens} />);
    expect(montarItens).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(gatilho());
    expect(montarItens).toHaveBeenCalled();
    expect(itens()).toHaveLength(3);
    expect(screen.getByRole("menuitem", { name: "Primeiro" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Último" })).toBeTruthy();

    fireEvent.click(gatilho());
    expect(screen.queryByRole("menu")).toBeNull();
    const chamadas = montarItens.mock.calls.length;
    fireEvent.click(document.body);
    expect(montarItens).toHaveBeenCalledTimes(chamadas);
  });

  it("um desenho da tela com o menu fechado não chama a função (o ⋯ de cada linha não pergunta nada ao domínio)", () => {
    const montarItens = vi.fn(() => ITENS);
    function Tela() {
      const [voltas, setVoltas] = useState(0);
      return (
        <>
          <button type="button" onClick={() => setVoltas(voltas + 1)}>
            {`Redesenhar ${voltas}`}
          </button>
          <ActionMenu items={montarItens} />
        </>
      );
    }
    render(<Tela />);
    for (let i = 0; i < 3; i += 1) fireEvent.click(screen.getByRole("button", { name: /^Redesenhar/ }));
    expect(montarItens).not.toHaveBeenCalled();
  });

  it("escolher um item da função faz o mesmo que um item da lista: roda o gesto e fecha", () => {
    const escolhido = vi.fn();
    render(<ActionMenu items={() => [{ label: "Fazer", onSelect: escolhido }]} />);
    fireEvent.click(gatilho());
    fireEvent.click(screen.getByRole("menuitem", { name: "Fazer" }));
    expect(escolhido).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("ActionMenu: as setas no gatilho do menu aberto (U-026)", () => {
  function abrirPeloClique() {
    render(<ActionMenu items={ITENS} />);
    gatilho().focus();
    // `detail: 1`: o clique do ponteiro (o `fireEvent.click` puro tem `detail` 0, que o menu lê como o Enter do teclado).
    fireEvent.click(gatilho(), { detail: 1 });
    expect(screen.getByRole("menu")).toBeTruthy();
    // Aberto pelo ponteiro, o foco fica onde estava: no gatilho.
    expect(document.activeElement).toBe(gatilho());
  }

  it("a seta para baixo leva o foco ao primeiro item, com o `preventDefault` (a tecla não rola a página)", () => {
    abrirPeloClique();
    expect(fireEvent.keyDown(gatilho(), { key: "ArrowDown" })).toBe(false);
    expect(document.activeElement).toBe(itens()[0]);
  });

  it("o Home também vai ao primeiro; a seta para cima e o End, ao último", () => {
    abrirPeloClique();
    expect(fireEvent.keyDown(gatilho(), { key: "ArrowUp" })).toBe(false);
    expect(document.activeElement).toBe(itens().at(-1));
    gatilho().focus();
    expect(fireEvent.keyDown(gatilho(), { key: "Home" })).toBe(false);
    expect(document.activeElement).toBe(itens()[0]);
    gatilho().focus();
    expect(fireEvent.keyDown(gatilho(), { key: "End" })).toBe(false);
    expect(document.activeElement).toBe(itens().at(-1));
    // O menu continua aberto: a tecla entrou nele, não o fechou.
    expect(screen.getByRole("menu")).toBeTruthy();
  });

  it("o item desligado entra na conta (é focável e diz por quê): a seta para cima vai ao último, mesmo com um desligado no meio", () => {
    abrirPeloClique();
    fireEvent.keyDown(gatilho(), { key: "ArrowUp" });
    expect(document.activeElement?.textContent).toBe("Último");
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowUp" });
    expect(document.activeElement?.getAttribute("aria-disabled")).toBe("true");
  });

  it("uma tecla que não é de navegação, no gatilho aberto, segue com o navegador", () => {
    abrirPeloClique();
    expect(fireEvent.keyDown(gatilho(), { key: "a" })).toBe(true);
    expect(document.activeElement).toBe(gatilho());
  });

  it("fechado, a seta continua abrindo o menu e entrando nele (o R1 do WP1): para baixo no primeiro, para cima no último", () => {
    render(<ActionMenu items={ITENS} />);
    gatilho().focus();
    expect(fireEvent.keyDown(gatilho(), { key: "ArrowDown" })).toBe(false);
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(document.activeElement).toBe(itens()[0]);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    gatilho().focus();
    fireEvent.keyDown(gatilho(), { key: "ArrowUp" });
    expect(document.activeElement).toBe(itens().at(-1));
  });

  it("desligado, o gatilho não abre nem pela seta", () => {
    render(<ActionMenu items={ITENS} desligadoPor="Sem permissão." />);
    gatilho().focus();
    fireEvent.keyDown(gatilho(), { key: "ArrowDown" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
