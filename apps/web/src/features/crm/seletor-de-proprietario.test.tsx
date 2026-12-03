// @vitest-environment jsdom
/**
 * Fechamento · Frente B (U-124): no seletor de Proprietário o Membro aparece pelo nome, com o e-mail como detalhe.
 *
 * A auditoria achou um Membro só pelo e-mail entre nomes de pessoas: o convite grava o e-mail como nome, e quem não
 * trocou continua assim. Esse segue pelo e-mail (é o nome dele), sem repetir no detalhe; quem tem nome ganha o e-mail
 * embaixo quando o estado o conhece (`invitedIdentity`: o Membro de serviço e o que ainda não aceitou guardam; quem
 * aceitou perde, B27).
 */

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import type { DataState } from "@n1/dominio/state";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { opcaoDoMembro, SeletorDeProprietario } from "./seletor-de-proprietario";

afterEach(() => cleanup());

const TRANSPORTE: Transporte = {
  gravar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
  hidratar: async () => ({ tipo: "falha", erro: "sem servidor neste teste." }),
};

/** O seed com um Membro de nome que guarda o e-mail do convite e outro que só tem o e-mail. */
function estadoComEmails(): DataState {
  const estado = buildSeed();
  const marcos = estado.members.find((m) => m.id === "mem_marcos");
  if (!marcos) throw new Error("o seed mudou: sem mem_marcos");
  marcos.invitedIdentity = { type: "email", value: "marcos@empresa.exemplo" };
  const base = estado.members.find((m) => m.id === "mem_julia");
  if (!base) throw new Error("o seed mudou: sem mem_julia");
  estado.members.push({ ...base, id: "mem_servico", displayName: "servico@empresa.exemplo", invitedIdentity: { type: "email", value: "servico@empresa.exemplo" } });
  return estado;
}

describe("opcaoDoMembro", () => {
  it("SP1. o nome é o rótulo e o e-mail vai ao detalhe; sem e-mail, só o nome", () => {
    expect(opcaoDoMembro({ id: "m1", nome: "Marcos Lima", email: "marcos@empresa.exemplo" })).toEqual({ value: "m1", label: "Marcos Lima", detail: "marcos@empresa.exemplo" });
    expect(opcaoDoMembro({ id: "m2", nome: "Júlia Prado" })).toEqual({ value: "m2", label: "Júlia Prado" });
  });

  it("SP2. quem não tem nome continua pelo e-mail, sem repeti-lo no detalhe (nem com outra caixa)", () => {
    expect(opcaoDoMembro({ id: "m3", nome: "servico@empresa.exemplo", email: "servico@empresa.exemplo" })).toEqual({ value: "m3", label: "servico@empresa.exemplo" });
    expect(opcaoDoMembro({ id: "m4", nome: "Servico@Empresa.Exemplo", email: "servico@empresa.exemplo" })).toEqual({ value: "m4", label: "Servico@Empresa.Exemplo" });
  });
});

describe("SeletorDeProprietario na tela", () => {
  it("SP3. a lista mostra o nome com o e-mail embaixo, e o Membro sem nome pelo e-mail", () => {
    render(
      <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estadoComEmails(), revisao: 1, ordens: {} }} transporte={TRANSPORTE}>
        <label id="rotulo-dono" htmlFor="dono">
          Proprietário
        </label>
        <SeletorDeProprietario id="dono" valor="mem_julia" onChange={() => {}} rotuloVazio={null} />
      </StoreProvider>,
    );
    fireEvent.click(screen.getByRole("combobox"));
    const lista = screen.getByRole("listbox");
    const marcos = within(lista).getByRole("option", { name: /Marcos Lima/ });
    expect(within(marcos).getByText("marcos@empresa.exemplo")).toBeTruthy();
    const servico = within(lista).getByRole("option", { name: /servico@empresa\.exemplo/ });
    expect(within(servico).getAllByText("servico@empresa.exemplo")).toHaveLength(1);
    // Quem o estado não sabe o e-mail fica só com o nome.
    const julia = within(lista).getByRole("option", { name: /Júlia Prado/ });
    expect(julia.textContent).not.toContain("@");
  });
});
