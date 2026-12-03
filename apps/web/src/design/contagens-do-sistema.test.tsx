// @vitest-environment jsdom
/**
 * Fechamento · Frente D5 (U-064): as peças do sistema que mostram uma contagem escrevem o número em pt-BR.
 *
 * O cabeçalho da tela (`CabecalhoDeTela`, e o `PageHeader` que o embrulha), o do painel (`CabecalhoDePainel`), a régua de
 * seção (`ReguaDeSecao`, e o `Section` do barril), o painel de ficha (`RecordPanel`) e o contador da aba (`Abas`) recebem
 * de quem chama o número cru (`lista.length`, o `total` da api) e escrevem "33.835", nunca "33835" (a auditoria leu
 * "33835 Registro(s) de Atividade" nas Configurações). Um texto pronto passa como veio. E o seletor de Status sem Status
 * diz "Sem Status", com maiúscula, como a tabela e a Tarefa pública.
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Abas, CabecalhoDePainel, ReguaDeSecao } from "./basicos";
import { RecordPanel, StatusPicker } from "./components";
import { numeroNaTela } from "./numero";
import { CabecalhoDeTela } from "./tela";

afterEach(() => cleanup());

describe("numeroNaTela", () => {
  it("escreve o número em pt-BR e deixa o texto como veio", () => {
    expect(numeroNaTela(33835)).toBe("33.835");
    expect(numeroNaTela(1234567)).toBe("1.234.567");
    expect(numeroNaTela(-1234.5)).toBe("-1.234,5");
    expect(numeroNaTela(0)).toBe("0");
    expect(numeroNaTela(7)).toBe("7");
    expect(numeroNaTela("23 de 3.034 contas")).toBe("23 de 3.034 contas");
  });
});

describe("as contagens das peças do sistema (U-064)", () => {
  it("CabecalhoDeTela: o número vai com o ponto de milhar; o texto pronto, igual", () => {
    const { unmount } = render(<CabecalhoDeTela titulo="Auditoria" contagem={33835} />);
    expect(screen.getByText("33.835")).toBeTruthy();
    expect(screen.queryByText("33835")).toBeNull();
    unmount();
    render(<CabecalhoDeTela titulo="Auditoria" contagem="33.835 Registros de Atividade" />);
    expect(screen.getByText("33.835 Registros de Atividade")).toBeTruthy();
  });

  it("CabecalhoDePainel e ReguaDeSecao: 11.032 e 3.802, e o 1 fica 1", () => {
    render(
      <>
        <CabecalhoDePainel titulo="Atividade" contagem={11032} />
        <ReguaDeSecao rotulo="Tarefas" contagem={3802} />
        <ReguaDeSecao rotulo="Listas" contagem={1} />
      </>,
    );
    expect(screen.getByRole("heading", { name: /^Atividade/ }).textContent).toBe("Atividade11.032");
    expect(screen.getByText("3.802")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/11032|3802/);
  });

  it("RecordPanel: a contagem do título em pt-BR", () => {
    render(
      <RecordPanel title="Identificadores" count={1234}>
        <p>conteúdo</p>
      </RecordPanel>,
    );
    expect(screen.getByRole("button", { name: /^Identificadores/ }).textContent).toBe("Identificadores 1.234");
  });

  it("Abas: o contador da aba em pt-BR", () => {
    render(
      <Abas
        abas={[
          { chave: "novidades", rotulo: "Novidades", contador: 1234 },
          { chave: "vencidas", rotulo: "Vencidas", contador: 86 },
        ]}
        ativa="novidades"
        aoTrocar={() => undefined}
        rotulo="Notificações"
      />,
    );
    expect(screen.getByRole("tab", { name: /^Novidades/ }).textContent).toBe("Novidades1.234");
    expect(screen.getByRole("tab", { name: /^Vencidas/ }).textContent).toBe("Vencidas86");
  });

  it("StatusPicker sem Status: «Sem Status», com maiúscula, como o valor sozinho no resto da interface", () => {
    render(<StatusPicker options={[]} value="" onChange={() => undefined} />);
    expect(screen.getByText("Sem Status")).toBeTruthy();
    expect(screen.queryByText("sem Status")).toBeNull();
  });
});
