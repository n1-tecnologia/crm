// @vitest-environment jsdom
/**
 * Terceira passada · P3-5 (U-188) — a `LinhaDeProp` fechada:
 *  - o mínimo da linha é o token da altura do controle (`--controle-h`), não 2,25rem fixos: nos degraus maiores a linha
 *    de Responsáveis (com o avatar) crescia e a de Status não, e os rótulos das duas colunas desencontravam 2 px;
 *  - com `quebra` (as Datas, e toda linha com `linhas` maior que 1), a linha alinha pelo topo, o ícone e o rótulo moram
 *    na faixa de cima (da altura do controle) e o valor ganha o respiro que centra a PRIMEIRA linha dele nessa faixa:
 *    a data que quebra em duas linhas não leva o rótulo "Datas" para o meio do bloco, abaixo do "Prioridade" vizinho.
 * O jsdom não tem layout: o que se prova aqui são as classes, que o Tailwind compila (conferido à parte).
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CalendarDays, Flag, ListChecks } from "lucide-react";
import { LinhaDeProp } from "./linha-de-propriedade";

afterEach(() => cleanup());

const RESPIRO = "py-[calc((var(--controle-h)-var(--app-base-lh))/2)]";

/** A linha é o pai direto do rótulo (o molde da jornada do Financeiro e dos testes da ficha). */
const linhaDe = (rotulo: string) => screen.getByText(rotulo).parentElement as HTMLElement;
const classes = (el: Element) => el.className.split(/\s+/);

describe("a linha de propriedade fechada (U-188)", () => {
  it("o mínimo é a altura do controle do degrau, e a linha de uma linha só alinha pelo centro", () => {
    render(<LinhaDeProp icone={Flag} rotulo="Prioridade" valor="Alta" editavel editor={<input aria-label="Prioridade" />} />);
    const linha = linhaDe("Prioridade");
    expect(classes(linha)).toContain("min-h-[var(--controle-h)]");
    expect(linha.className).not.toContain("2.25rem");
    expect(classes(linha)).toContain("items-center");
    expect(classes(screen.getByText("Prioridade"))).not.toContain("leading-[var(--controle-h)]");
    expect(classes(screen.getByRole("button", { name: "Prioridade Alta" }))).toContain("py-1");
  });

  it("com quebra: pelo topo, o ícone e o rótulo na faixa de cima, e o valor com o respiro que centra a 1ª linha dele", () => {
    render(
      <LinhaDeProp
        icone={CalendarDays}
        rotulo="Datas"
        quebra
        valor={<span>25/02/2025, 09:00 → 25/02/2025</span>}
        editavel
        editor={<input aria-label="Data de início" />}
      />,
    );
    const linha = linhaDe("Datas");
    expect(classes(linha)).toContain("items-start");
    expect(classes(linha)).not.toContain("items-center");
    expect(classes(linha)).toContain("min-h-[var(--controle-h)]");
    // O ícone numa faixa da altura do controle, centrado nela; o rótulo com a entrelinha dessa faixa.
    const faixaDoIcone = linha.firstElementChild as HTMLElement;
    expect(classes(faixaDoIcone)).toEqual(expect.arrayContaining(["min-h-[var(--controle-h)]", "items-center"]));
    expect(classes(screen.getByText("Datas"))).toContain("leading-[var(--controle-h)]");
    const valor = screen.getByRole("button", { name: /^Datas 25\/02\/2025/ });
    expect(classes(valor)).toContain(RESPIRO);
    expect(classes(valor)).not.toContain("py-1");
  });

  it("toda linha com linhas maior que 1 quebra do mesmo jeito, também a que é só texto (sem editor)", () => {
    render(<LinhaDeProp icone={ListChecks} rotulo="Progresso" valor="Checklists 2 de 5 · Subtarefas 1 de 3" linhas={2} />);
    const linha = linhaDe("Progresso");
    expect(classes(linha)).toContain("items-start");
    expect(classes(screen.getByText("Progresso"))).toContain("leading-[var(--controle-h)]");
    // Sem editor o valor é texto (fora do Tab), com o mesmo respiro do botão.
    const texto = screen.getByText("Checklists 2 de 5 · Subtarefas 1 de 3").closest("span.app-base") as HTMLElement;
    expect(texto.closest("button")).toBeNull();
    expect(classes(texto)).toContain(RESPIRO);
  });

  it("quebra={false} numa linha de várias linhas desliga o alinhamento pelo topo", () => {
    render(<LinhaDeProp icone={ListChecks} rotulo="Observação" valor="Texto" linhas={3} quebra={false} editavel editor={<textarea aria-label="Observação" />} />);
    expect(classes(linhaDe("Observação"))).toContain("items-center");
  });
});
