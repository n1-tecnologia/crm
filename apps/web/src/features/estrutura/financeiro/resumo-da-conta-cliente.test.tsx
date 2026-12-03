// @vitest-environment jsdom
/**
 * Pedido do dono: no Resumo da conta a receber, o Cliente leva o documento ao lado do nome, depois de um ·, como o "Quem recebe" de Contas a
 * pagar. O cliente é uma Empresa ou um Contato do CRM; só a Empresa tem documento fiscal, lido da ficha que já existe
 * (`GET /empresas/:id` por `useEmpresa`). Sem documento, ou com um Contato, o Resumo fica só com o nome.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { buildSeed } from "@n1/dominio/seed";
import { CR } from "@n1/dominio/operations/financeiro";
import type { EmpresaDetalhada, IdentificadorDeEmpresa } from "@n1/dominio/crm/empresas";
import type { DataState } from "@n1/dominio/state";
import type { Task } from "@n1/dominio/types";
import type { ReactNode } from "react";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { RECEBER_PROFILE } from "./lens";

/** O Resumo formata pelo idioma do Espaço (useFormat): precisa do store de verdade com o seed. */
function comStore(estado: DataState, filhos: ReactNode) {
  const transporte: Transporte = {
    gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
  };
  return (
    <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: estado, revisao: 1, ordens: {} }} transporte={transporte}>
      {filhos}
    </StoreProvider>
  );
}

const { lerEmpresa } = vi.hoisted(() => ({ lerEmpresa: vi.fn() }));

vi.mock("@/dados/crm/empresas", () => ({ useEmpresa: (id: string | undefined) => lerEmpresa(id) }));
// O nome do cliente vem de POST /crm/nomes: aqui, um mapa fixo, sem rede.
vi.mock("./use-nomes-dos-clientes", () => ({ useNomesDosClientes: () => new Map([["emp_1", "Plataforma Alfa"], ["ct_1", "Ana Souza"]]) }));

const { ResumoDaConta, documentoDoCliente } = await import("./conta-drawer");

afterEach(cleanup);
beforeEach(() => lerEmpresa.mockReset());

function identificador(valor: string, principal = false, tipo: IdentificadorDeEmpresa["tipo"] = "documento_fiscal"): IdentificadorDeEmpresa {
  return { id: `idt_${valor}`, empresaId: "emp_1", tipo, valor, pais: null, verificado: false, principal, criadoEm: "2026-10-01T10:00:00.000Z" };
}

function detalhe(identificadores: readonly IdentificadorDeEmpresa[]): EmpresaDetalhada {
  return { identificadores, vinculos: [], matriz: null, filiais: [] } as unknown as EmpresaDetalhada;
}

describe("documentoDoCliente", () => {
  it("o CNPJ só com dígitos ganha a máscara de leitura e o rótulo CNPJ", () => {
    expect(documentoDoCliente(detalhe([identificador("12345678000190")]))).toBe("CNPJ 12.345.678/0001-90");
  });

  it("o principal vem antes, e o documento já escrito com pontuação fica como foi gravado", () => {
    expect(documentoDoCliente(detalhe([identificador("11.111.111/0001-11"), identificador("22.222.222/0001-22", true)]))).toBe("CNPJ 22.222.222/0001-22");
  });

  it("11 dígitos é CPF; outro tamanho é só Documento", () => {
    expect(documentoDoCliente(detalhe([identificador("123.456.789-01")]))).toBe("CPF 123.456.789-01");
    expect(documentoDoCliente(detalhe([identificador("EIN 12-3456789")]))).toBe("Documento EIN 12-3456789");
  });

  it("sem documento fiscal (só domínio ou telefone), ou sem a ficha, nada", () => {
    expect(documentoDoCliente(detalhe([identificador("alfa.com", true, "dominio")]))).toBeUndefined();
    expect(documentoDoCliente(undefined)).toBeUndefined();
  });
});

describe("Resumo da conta a receber: o Cliente com o documento", () => {
  function contaComCliente(tipo: "company" | "contact", id: string) {
    const estado = buildSeed();
    const conta = estado.tasks.find((t) => t.listId === CR.listId && !t.parentTaskId) as Task;
    estado.links = estado.links.filter((l) => !(l.fromType === "task" && l.fromId === conta.id && l.role === CR.linkRole));
    estado.links.push({ id: "lnk_teste", fromType: "task", fromId: conta.id, toType: tipo, toId: id, role: CR.linkRole } as (typeof estado.links)[number]);
    return { estado, conta };
  }

  it("cliente Empresa com CNPJ: o nome e, embaixo, o CNPJ; a ficha lida é a da Empresa do vínculo", () => {
    const { estado, conta } = contaComCliente("company", "emp_1");
    lerEmpresa.mockReturnValue({ data: detalhe([identificador("12345678000190", true)]) });
    render(comStore(estado, <ResumoDaConta state={estado} profile={RECEBER_PROFILE} task={conta} />));
    const resumo = screen.getByRole("region", { name: "Resumo da conta" });
    expect(lerEmpresa).toHaveBeenCalledWith("emp_1");
    const cliente = screen.getByText("Cliente").parentElement as HTMLElement;
    expect(cliente.textContent).toContain("Plataforma Alfa");
    expect(screen.getByText("CNPJ 12.345.678/0001-90")).toBeTruthy();
    expect(resumo.contains(cliente)).toBe(true);
  });

  it("cliente Contato: nenhuma ficha de Empresa é lida e o Cliente fica só com o nome", () => {
    const { estado, conta } = contaComCliente("contact", "ct_1");
    lerEmpresa.mockReturnValue({ data: undefined });
    render(comStore(estado, <ResumoDaConta state={estado} profile={RECEBER_PROFILE} task={conta} />));
    expect(lerEmpresa).toHaveBeenCalledWith(undefined);
    const cliente = screen.getByText("Cliente").parentElement as HTMLElement;
    expect(cliente.textContent).toContain("Ana Souza");
    expect(cliente.textContent).not.toMatch(/CNPJ|CPF|Documento/);
  });

  it("Empresa sem documento cadastrado: o Cliente fica só com o nome, como antes", () => {
    const { estado, conta } = contaComCliente("company", "emp_1");
    lerEmpresa.mockReturnValue({ data: detalhe([identificador("alfa.com", true, "dominio")]) });
    render(comStore(estado, <ResumoDaConta state={estado} profile={RECEBER_PROFILE} task={conta} />));
    const cliente = screen.getByText("Cliente").parentElement as HTMLElement;
    expect(cliente.textContent).toContain("Plataforma Alfa");
    expect(cliente.textContent).not.toMatch(/CNPJ|CPF|Documento/);
  });
});
