// @vitest-environment jsdom
/**
 * Fechamento · Frente D2 (U-064, revisão): a frase de validação do domínio que a tela lê DIRETO, o `.error` de
 * `validarContato` (o Nome do Novo Contato e do Editar Contato, e o motivo do "Criar Contato" desligado) e o de
 * `validarProbabilidadeDeEtapa` (a linha da Etapa no Novo Funil), passa por `limparTextoDoDominio` antes de chegar
 * ao campo e ao botão, como as outras validações do CRM. Hoje essas frases não trazem código: o dublê põe um
 * ("(INV-CON-01)", "(RN-FUN-07)") e o plural de máquina ("Identificador(es)"), para provar que, se um dia trouxerem,
 * a tela não os mostra. O resto dos dois módulos do domínio é o de verdade.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { buildSeed } from "@n1/dominio/seed";
import { StoreProvider } from "@/dados/store";
import type { Transporte } from "@/dados/transporte";
import { DialogoNovoContato, montarEdicaoDeContato, montarNovoContato, VALORES_VAZIOS } from "./formulario-de-contato";
import { errosDasEtapas } from "./formulario-de-funil";

const FRASES = vi.hoisted(() => ({
  contato: "Um Contato precisa de Nome ou de 1 Identificador(es) (INV-CON-01).",
  etapa: "A probabilidade da Etapa é um número inteiro de 0 a 100 (RN-FUN-07).",
}));

vi.mock("@n1/dominio/crm/contatos", async (original) => {
  const real = await original<typeof import("@n1/dominio/crm/contatos")>();
  return { ...real, validarContato: () => ({ ok: false, error: FRASES.contato, field: "nome" }) };
});

vi.mock("@n1/dominio/crm/funis", async (original) => {
  const real = await original<typeof import("@n1/dominio/crm/funis")>();
  return { ...real, validarProbabilidadeDeEtapa: () => ({ ok: false, error: FRASES.etapa, field: "probabilidadePadrao" }) };
});

const { obterSessao } = vi.hoisted(() => ({ obterSessao: vi.fn() }));

vi.mock("@/autenticacao/cliente-navegador", () => ({
  clienteDoNavegador: () => ({ auth: { getSession: obterSessao } }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/crm/contatos",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const LIMPA_DO_CONTATO = "Um Contato precisa de Nome ou de 1 Identificador.";
const LIMPA_DA_ETAPA = "A probabilidade da Etapa é um número inteiro de 0 a 100.";

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_URL = "http://api";
  vi.stubGlobal("fetch", vi.fn());
  obterSessao.mockReset();
  obterSessao.mockResolvedValue({ data: { session: { access_token: "tok" } } });
});

afterEach(() => {
  cleanup();
});

describe("Fechamento · Frente D2 (U-064): a validação do domínio lida direto sai sem código", () => {
  it("(D2-1) o Nome do Novo Contato e do Editar Contato leva a frase de validarContato limpa", () => {
    const novo = montarNovoContato({ ...VALORES_VAZIOS, nome: "Ana" });
    expect(novo.ok).toBe(false);
    expect(novo.ok ? undefined : novo.erros.nome).toBe(LIMPA_DO_CONTATO);

    const edicao = montarEdicaoDeContato({ ...VALORES_VAZIOS, nome: "Ana" }, 1);
    expect(edicao.ok).toBe(false);
    expect(edicao.ok ? undefined : edicao.erros.nome).toBe(LIMPA_DO_CONTATO);
  });

  it("(D2-2) a probabilidade da Etapa no Novo Funil leva a frase de validarProbabilidadeDeEtapa limpa", () => {
    const erros = errosDasEtapas([{ chave: 7, nome: "Novo", probabilidade: "150" }]);
    expect(erros[7]?.probabilidade).toBe(LIMPA_DA_ETAPA);
    expect(erros[7]?.nome).toBeUndefined();
  });

  it("(D2-3) o motivo do Criar Contato desligado (sem Nome e sem Identificador) é a frase limpa", () => {
    const transporte: Transporte = {
      gravar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
      hidratar: vi.fn(async () => ({ tipo: "falha" as const, erro: "não configurado neste teste." })),
    };
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <StoreProvider sessao={{ memberId: "mem_julia" }} estadoInicial={{ data: buildSeed(), revisao: 1, ordens: {} }} transporte={transporte}>
          <DialogoNovoContato open onClose={vi.fn()} onCriado={vi.fn()} />
        </StoreProvider>
      </SWRConfig>,
    );
    const criar = screen.getByRole("button", { name: "Criar Contato" });
    expect(criar.getAttribute("aria-disabled")).toBe("true");
    expect(criar.getAttribute("title")).toBe(LIMPA_DO_CONTATO);
    expect(document.body.textContent).not.toMatch(/INV-CON-01|\(es\)/);
  });
});
